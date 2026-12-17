"""Theme Calendar: themes for set days (festivals, dates, weekdays), kept in the app's data folder.

The calendar never switches by itself. On a day with a rule it offers the switch: a card in the
app, the Theme chip turns to its highlight color, and once a day a bell notification. The page
does the switch (only the dashboard owner's own browser may change the theme) and then tells
:func:`answer` what happened.

Which rule wins on a day: a one-time date, then a festival or a yearly date, then a weekday.
Between rules of the same kind, the occurrence that started later wins (Kwanzaa over Christmas on
Dec 26), then the newer rule. Dates are the computer's own local dates.

Moving festival dates come from ``festivals.json`` (shipped with the app, years listed in it).
A festival with no dates for a year is skipped that year, never guessed.

``calendar.json``::

    {"enabled": true, "install": true, "everyday": "niagara-falls",
     "rules": [{"id": "r1", "kind": "festival", "festival": "hanukkah", "theme": "hanukkah", "created": 0}, ...],
     "answers": {"<rule id>@<first day>": "switched" | "skip" | "keep" | "not-today:<date>"},
     "switched": {"key": "...", "theme": "hanukkah", "from": "niagara-falls"} | null,
     "notified": "<date> <key>"}
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import secrets
import threading
import time
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from . import gallery

SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
FESTIVALS = Path(__file__).resolve().parent.parent / "festivals.json"
KINDS = ("festival", "date", "weekday")
DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
MAX_RULES = 200
MAX_NAME = 40
_lock = threading.Lock()
_fest_cache: dict[str, Any] = {}


# ── storage ──────────────────────────────────────────────────────────────

def _file() -> Path:
    return gallery.data_dir() / "calendar.json"


def _blank() -> dict[str, Any]:
    return {"enabled": True, "install": True, "everyday": "", "rules": [], "answers": {}, "switched": None, "notified": "", "tz": ""}


def _load() -> dict[str, Any]:
    try:
        data = json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _blank()
    if not isinstance(data, dict):
        return _blank()
    out = _blank()
    out.update({k: data[k] for k in out if k in data})
    out["rules"] = [r for r in out["rules"] if isinstance(r, dict) and _valid(r)][:MAX_RULES]
    if not isinstance(out["answers"], dict):
        out["answers"] = {}
    if not isinstance(out["switched"], dict):
        out["switched"] = None
    return out


def _save(data: dict[str, Any]) -> None:
    tmp = _file().with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=1, sort_keys=True), encoding="utf-8")
    os.replace(tmp, _file())


# ── today, in the person's own time zone ─────────────────────────────────
# The gateway can run on a host set to UTC (a remote dev box), so its date can be a day
# ahead of the person's evening. The page sends its own time zone; the bell, which the
# gateway asks for with no page, uses the saved one, then Kiro Crew's timezone setting.

def _zone(name: Any) -> ZoneInfo | None:
    if not isinstance(name, str) or not name or name == "local" or len(name) > 64:
        return None
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, OSError):
        return None


def _crew_tz() -> str:
    try:
        return str(json.loads((gallery.crew_home() / "config.json").read_text(encoding="utf-8")).get("timezone") or "")
    except (OSError, ValueError, AttributeError):
        return ""


def today(data: dict[str, Any] | None = None) -> dt.date:
    z = _zone((data or {}).get("tz")) or _zone(_crew_tz())
    return dt.datetime.now(z).date() if z else dt.date.today()


def note_tz(name: str) -> None:
    """Save the page's time zone (an IANA name such as America/New_York) when it changes."""
    if not _zone(name):
        return
    with _lock:
        data = _load()
        if data.get("tz") != name:
            data["tz"] = name
            _save(data)


def festivals() -> list[dict[str, Any]]:
    """The shipped festival table (cached until the file changes)."""
    try:
        st = FESTIVALS.stat()
    except OSError:
        return []
    if _fest_cache.get("mtime") != st.st_mtime:
        try:
            raw = json.loads(FESTIVALS.read_text(encoding="utf-8"))
            items = [f for f in raw.get("festivals", []) if isinstance(f, dict) and SLUG.fullmatch(str(f.get("id", "")))]
        except (OSError, ValueError, AttributeError):
            items = []
        _fest_cache.update(mtime=st.st_mtime, items=items, years=(raw.get("first_year"), raw.get("last_year")) if items else (None, None))
    return _fest_cache["items"]


def _fest(fid: str) -> dict[str, Any] | None:
    return next((f for f in festivals() if f["id"] == fid), None)


# ── rules ────────────────────────────────────────────────────────────────

def _date(s: Any) -> dt.date | None:
    try:
        return dt.date.fromisoformat(str(s))
    except ValueError:
        return None


def _valid(r: dict[str, Any]) -> bool:
    if r.get("kind") not in KINDS or not SLUG.fullmatch(str(r.get("theme", ""))) or not isinstance(r.get("id"), str):
        return False
    k = r["kind"]
    if k == "festival":
        return bool(SLUG.fullmatch(str(r.get("festival", ""))))
    if k == "weekday":
        return isinstance(r.get("weekday"), int) and 0 <= r["weekday"] <= 6
    w = r.get("when")
    if not isinstance(w, dict):
        return False
    if "from" in w:
        a, b = _date(w.get("from")), _date(w.get("to"))
        return bool(a and b and a <= b and (b - a).days <= 366)
    if "nth" in w:
        return w.get("nth") in (1, 2, 3, 4, -1) and isinstance(w.get("weekday"), int) and 0 <= w["weekday"] <= 6 and isinstance(w.get("month"), int) and 1 <= w["month"] <= 12
    try:
        dt.date(2024, int(w.get("month")), int(w.get("day")))   # a leap year, so Feb 29 is allowed
        return True
    except (TypeError, ValueError):
        return False


def _nth(year: int, month: int, weekday: int, nth: int) -> dt.date:
    if nth == -1:
        last = (dt.date(year + (month == 12), month % 12 + 1, 1) - dt.timedelta(days=1))
        return last - dt.timedelta(days=(last.weekday() - weekday) % 7)
    first = dt.date(year, month, 1)
    return first + dt.timedelta(days=(weekday - first.weekday()) % 7 + 7 * (nth - 1))


def occurrences(r: dict[str, Any], year: int) -> list[tuple[dt.date, dt.date]]:
    """The rule's occurrences that start in ``year`` (weekdays: none; they are matched per day)."""
    k = r["kind"]
    if k == "festival":
        f = _fest(r["festival"])
        out = []
        for a, b in (f or {}).get("dates", []):
            da, db = _date(a), _date(b)
            if da and db and da.year == year:
                out.append((da, db))
        return out
    if k == "date":
        w = r["when"]
        if "from" in w:
            a, b = _date(w["from"]), _date(w["to"])
            return [(a, b)] if a and b and a.year == year else []
        if "nth" in w:
            d = _nth(year, w["month"], w["weekday"], w["nth"])
            return [(d, d)]
        try:
            d = dt.date(year, int(w["month"]), int(w["day"]))
        except ValueError:      # Feb 29 in a year that has none
            return []
        return [(d, d)]
    return []


def _rank(r: dict[str, Any]) -> int:
    if r["kind"] == "weekday":
        return 1
    if r["kind"] == "date" and "from" in r["when"] and r.get("repeat") == "once":
        return 3
    return 2


def active(rules: list[dict[str, Any]], day: dt.date) -> list[dict[str, Any]]:
    """Every rule that covers ``day``, winner first: {rule, first, last, key}."""
    out = []
    for r in rules:
        if r["kind"] == "weekday":
            if day.weekday() == r["weekday"]:
                out.append({"rule": r, "first": day, "last": day})
            continue
        for y in (day.year - 1, day.year):     # an occurrence that started last year (Kwanzaa) still counts
            for a, b in occurrences(r, y):
                if a <= day <= b:
                    out.append({"rule": r, "first": a, "last": b})
    out.sort(key=lambda o: (_rank(o["rule"]), o["first"], o["rule"].get("created", 0)), reverse=True)
    for o in out:
        o["key"] = f"{o['rule']['id']}@{o['first'].isoformat()}"
    return out


def next_up(rules: list[dict[str, Any]], day: dt.date, limit: int = 6) -> list[dict[str, Any]]:
    """The next dated occurrences after ``day`` (not weekdays), soonest first."""
    seen = []
    for r in rules:
        if r["kind"] == "weekday":
            continue
        for y in (day.year, day.year + 1):
            for a, b in occurrences(r, y):
                if a > day:
                    seen.append((a, b, r))
    seen.sort(key=lambda t: t[0])
    return [{"rule": r["id"], "theme": r["theme"], "name": label(r), "first": a.isoformat(), "last": b.isoformat()} for a, b, r in seen[:limit]]


def label(r: dict[str, Any]) -> str:
    if r.get("name"):
        return str(r["name"])[:MAX_NAME]
    if r["kind"] == "festival":
        return (_fest(r["festival"]) or {}).get("name") or r["festival"]
    if r["kind"] == "weekday":
        return DAYS[r["weekday"]]
    return "A date"


# ── what to offer today ──────────────────────────────────────────────────

def _installed(slug: str) -> bool:
    from . import builtins
    return builtins.is_key(slug) or (gallery.crew_home() / "themes" / slug / "theme.json").is_file()


def offer(data: dict[str, Any], current: str, day: dt.date) -> dict[str, Any] | None:
    """The one choice to put in front of the person today, or None.

    ``current`` is the theme slug in use (``builtin-<id>`` for a theme that comes with Kiro Crew)."""
    if not data["enabled"]:
        return None
    sw = data.get("switched")
    if sw and sw.get("theme") != current:
        sw = None           # they picked a theme themselves since: their pick wins
    act = active(data["rules"], day)
    if not data["install"]:     # "Install a festival theme when it is needed" is off: leave those out
        act = [o for o in act if _installed(o["rule"]["theme"])]
    win = act[0] if act else None
    today = day.isoformat()
    if win:
        r, key = win["rule"], win["key"]
        ans = data["answers"].get(key, "")
        if r["theme"] == current or ans in ("switched", "skip") or ans == f"not-today:{today}":
            win = None
        else:
            return {"kind": "switch", "key": key, "rule": r["id"], "rule_kind": r["kind"], "theme": r["theme"], "name": label(r),
                    "first": win["first"].isoformat(), "last": win["last"].isoformat(), "starts_today": win["first"] == day,
                    "beats": [label(o["rule"]) for o in act[1:] if o["rule"]["theme"] != r["theme"]][:2],
                    "installed": _installed(r["theme"]), "back_to": (sw or {}).get("from") or data["everyday"] or current,
                    "moon": r["kind"] == "festival" and (_fest(r["festival"]) or {}).get("kind") == "moon"}
    if sw and not any(o["key"] == sw.get("key") for o in act):
        back = sw.get("from") or data["everyday"]
        if back and back != current and data["answers"].get(sw["key"]) != "keep":
            return {"kind": "back", "key": sw["key"], "theme": back, "from_theme": current, "name": sw.get("name", "")}
    return None


def _now(rules: list[dict[str, Any]], day: dt.date) -> dict[str, Any] | None:
    """The rule whose theme today is (the winner), asked about or not."""
    act = active(rules, day)
    if not act:
        return None
    r = act[0]["rule"]
    return {"theme": r["theme"], "name": label(r), "kind": r["kind"], "first": act[0]["first"].isoformat(), "last": act[0]["last"].isoformat()}


def state(current: str, day: dt.date | None = None) -> dict[str, Any]:
    with _lock:
        data = _load()
    day = day or today(data)
    rules = data["rules"]
    week = []
    for i in range(7):
        r = next((x for x in rules if x["kind"] == "weekday" and x["weekday"] == i), None)
        week.append({"weekday": i, "day": DAYS[i], "rule": r["id"] if r else "", "theme": r["theme"] if r else ""})
    listed = []
    for r in rules:
        if r["kind"] == "weekday":
            continue
        occ = [o for y in (day.year, day.year + 1) for o in occurrences(r, y) if o[1] >= day]
        listed.append({**r, "label": label(r), "next": [occ[0][0].isoformat(), occ[0][1].isoformat()] if occ else None,
                       "festival_kind": (_fest(r["festival"]) or {}).get("kind", "") if r["kind"] == "festival" else ""})
    listed.sort(key=lambda r: (r["next"] is None, r["next"] or ["9999"]))
    used = {r.get("festival") for r in rules if r["kind"] == "festival"}
    fests = []
    for f in festivals():
        occ = [(_date(a), _date(b)) for a, b in f.get("dates", [])]
        nxt = next(((a, b) for a, b in occ if a and b and b >= day), None)
        fests.append({"id": f["id"], "name": f.get("name", f["id"]), "theme": f.get("theme", f["id"]), "kind": f.get("kind", ""),
                      "added": f["id"] in used, "next": [nxt[0].isoformat(), nxt[1].isoformat()] if nxt else None})
    return {"enabled": data["enabled"], "install": data["install"], "everyday": data["everyday"] or current,
            "today": day.isoformat(), "weekday": day.weekday(), "week": week, "rules": listed, "festivals": fests,
            "offer": offer(data, current, day), "next": next_up(rules, day), "now": _now(rules, day),
            "years": list(_fest_cache.get("years") or (None, None))}


# ── changes ──────────────────────────────────────────────────────────────

def set_options(body: dict[str, Any]) -> None:
    with _lock:
        data = _load()
        if "enabled" in body:
            data["enabled"] = bool(body["enabled"])
        if "install" in body:
            data["install"] = bool(body["install"])
        if "everyday" in body:
            e = str(body["everyday"] or "")
            if e and not SLUG.fullmatch(e):
                raise ValueError("bad theme")
            data["everyday"] = e
        _save(data)


def save_rule(body: dict[str, Any]) -> dict[str, Any]:
    r = {k: body[k] for k in ("id", "kind", "festival", "theme", "weekday", "when", "repeat", "name") if k in body}
    r["id"] = r.get("id") or f"r{secrets.token_hex(4)}"
    if r.get("name") is not None:
        r["name"] = str(r["name"]).strip()[:MAX_NAME]
    if r.get("kind") == "date":
        r["repeat"] = "once" if "from" in (r.get("when") or {}) and r.get("repeat") == "once" else "yearly"
    if not _valid(r) or not re.fullmatch(r"r[0-9a-f]{1,16}", r["id"]):
        raise ValueError("That rule is not complete.")
    if r["kind"] == "festival" and not _fest(r["festival"]):
        raise ValueError("Unknown festival.")
    with _lock:
        data = _load()
        old = next((x for x in data["rules"] if x["id"] == r["id"]), None)
        r["created"] = (old or {}).get("created") or time.time()
        rules = [x for x in data["rules"] if x["id"] != r["id"]]
        if r["kind"] == "weekday":       # one theme per weekday: the new one replaces it
            rules = [x for x in rules if not (x["kind"] == "weekday" and x["weekday"] == r["weekday"])]
        if r["kind"] == "festival":
            rules = [x for x in rules if not (x["kind"] == "festival" and x["festival"] == r["festival"])]
        if len(rules) >= MAX_RULES:
            raise ValueError("Too many rules.")
        data["rules"] = rules + [r]
        _save(data)
    return r


def delete_rule(rid: str) -> None:
    with _lock:
        data = _load()
        data["rules"] = [x for x in data["rules"] if x["id"] != rid]
        _save(data)


def answer(key: str, what: str, theme: str = "", came_from: str = "", name: str = "", day: dt.date | None = None) -> None:
    """Record the person's answer. ``switched`` (with theme/from), ``not-today``, ``skip``, ``back``, ``keep``."""
    if not re.fullmatch(r"r[0-9a-f]{1,16}@\d{4}-\d\d-\d\d", key or ""):
        raise ValueError("bad key")
    with _lock:
        data = _load()
        day = day or today(data)
        a = data["answers"]
        if what == "switched":
            if not SLUG.fullmatch(theme or ""):
                raise ValueError("bad theme")
            a[key] = "switched"
            prev = data.get("switched") or {}
            # Back to the theme they had before the calendar first switched them, not to another calendar theme.
            orig = prev.get("from") if prev.get("theme") == came_from else came_from
            data["switched"] = {"key": key, "theme": theme, "from": orig if orig and SLUG.fullmatch(orig) else "", "name": str(name)[:MAX_NAME]}
            if orig and SLUG.fullmatch(orig) and not data["everyday"]:
                data["everyday"] = orig
        elif what == "not-today":
            a[key] = f"not-today:{day.isoformat()}"
        elif what == "skip":
            a[key] = "skip"
        elif what in ("back", "keep"):
            a[key] = what
            data["switched"] = None
        else:
            raise ValueError("bad answer")
        # Forget answers for occurrences that ended long ago.
        cutoff = (day - dt.timedelta(days=400)).isoformat()
        data["answers"] = {k: v for k, v in a.items() if k.split("@")[-1] >= cutoff}
        _save(data)


def picked(slug: str) -> None:
    """The person chose a theme themselves (not from the calendar): it is their everyday theme now."""
    if not SLUG.fullmatch(slug or ""):
        return
    with _lock:
        data = _load()
        sw = data.get("switched")
        if sw and sw.get("theme") == slug:
            return
        data["everyday"], data["switched"] = slug, None
        _save(data)


def bell_mark(key: str, day: dt.date | None = None) -> str:
    """The day's mark for an offer's bell, or "" when that bell already went out today.
    This only checks; call mark_notified with the mark once the bell really went out,
    so a failed send is tried again on the next chip check."""
    with _lock:
        data = _load()
        mark = f"{(day or today(data)).isoformat()} {key}"
        return "" if data.get("notified") == mark else mark


def mark_notified(mark: str) -> None:
    """Remember that the bell for this mark went out."""
    with _lock:
        data = _load()
        data["notified"] = mark
        _save(data)
