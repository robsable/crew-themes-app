"""Which themes this person installed or used, kept in the app's data folder.

``history.json`` holds one entry per theme slug: when it was first installed through the
app, when it was last used, and how many times. Themes installed before the app existed
have no entry; :func:`listing` dates those by their folder's change time in Kiro Crew's
themes folder, so Library, Installed still lists everything, newest first.
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
from pathlib import Path
from typing import Any

from . import gallery

SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
EVENTS = ("installed", "used", "removed", "tried")
NEW_FOR = 7 * 24 * 3600   # a theme stays in the New row this long after it arrives, unless tried first
MAX_ENTRIES = 2000
_lock = threading.Lock()


def _file() -> Path:
    return gallery.data_dir() / "history.json"


def _themes_dir() -> Path:
    return gallery.crew_home() / "themes"


def _load() -> dict[str, dict[str, Any]]:
    try:
        data = json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {k: v for k, v in data.items() if SLUG.fullmatch(k) and isinstance(v, dict)} if isinstance(data, dict) else {}


def _save(data: dict[str, dict[str, Any]]) -> None:
    tmp = _file().with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=1, sort_keys=True), encoding="utf-8")
    os.replace(tmp, _file())


def record(slug: str, event: str) -> dict[str, Any]:
    if not SLUG.fullmatch(slug or "") or event not in EVENTS:
        raise ValueError("bad slug or event")
    now = int(time.time())
    with _lock:
        data = _load()
        e = data.get(slug) or {}
        if event == "installed":
            e.setdefault("installed_at", now)
            e["installs"] = int(e.get("installs", 0)) + 1
        elif event == "removed":
            e["removed_at"] = now
        elif event == "tried":
            e["tried_at"] = now
        else:
            e["used_at"] = now
            e["uses"] = int(e.get("uses", 0)) + 1
        data[slug] = e
        if len(data) > MAX_ENTRIES:  # keep the newest
            keep = sorted(data, key=lambda k: max(data[k].get("used_at", 0), data[k].get("installed_at", 0)), reverse=True)
            data = {k: data[k] for k in keep[:MAX_ENTRIES]}
        _save(data)
        return e


def _ver(v: str) -> tuple[int, ...]:
    try:
        return tuple(int(x) for x in str(v).split("."))
    except ValueError:
        return ()


def _newer(latest: str, have: str) -> bool:
    """True when the gallery's version is higher than the installed one.

    A theme installed without a version is left alone: it may be a hand-made theme that
    happens to share a slug, and reinstalling it would replace that person's work."""
    a, b = _ver(latest), _ver(have)
    return bool(a) and bool(b) and a > b


def listing() -> list[dict[str, Any]]:
    """Every installed theme plus anything in the history, newest activity first."""
    data = _load()
    out: dict[str, dict[str, Any]] = {}
    root = _themes_dir()
    if root.is_dir():
        for d in root.iterdir():
            if d.name.startswith(".") or not SLUG.fullmatch(d.name) or d.is_symlink() or not (d / "theme.json").is_file():
                continue
            try:
                meta = json.loads((d / "theme.json").read_text(encoding="utf-8"))
                name, version = meta.get("name", d.name), str(meta.get("version", ""))[:20]
                mtime = int(d.stat().st_mtime)
            except (OSError, ValueError, AttributeError):
                continue
            out[d.name] = {"slug": d.name, "name": str(name)[:80], "installed": True, "folder_time": mtime, "version": version}
    for slug, e in data.items():
        row = out.setdefault(slug, {"slug": slug, "name": slug, "installed": False})
        row.update({k: e[k] for k in ("installed_at", "used_at", "removed_at", "tried_at", "installs", "uses") if k in e})
    by_slug = {p["slug"]: p for p in gallery.packs()}
    from . import community   # Community themes open and update like gallery ones
    for p in community.packs():
        by_slug.setdefault(p["slug"], {**p, "group": "Community"})
    notes = gallery.changes()
    for row in out.values():
        p = by_slug.get(row["slug"])
        if p:
            row["group"] = p.get("group", "")
            row["palette"] = p.get("palette", {})
            row["in_gallery"] = True
            if row["name"] == row["slug"]:
                row["name"] = p.get("name", row["slug"])
            row["latest"] = p.get("version", "")
            row["update"] = bool(row.get("installed") and _newer(row["latest"], row.get("version", "")))
            if row["update"]:
                row["note"] = notes.get(row["slug"], {}).get(row["latest"], "")
        row["last"] = max(row.get("used_at", 0), row.get("installed_at", 0) or row.get("folder_time", 0))
    return sorted(out.values(), key=lambda r: r["last"], reverse=True)


# ---------------------------------------------------------------------------
# Favorites.
# ---------------------------------------------------------------------------


def _read(name: str, default: Any) -> Any:
    try:
        return json.loads((gallery.data_dir() / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write(name: str, value: Any) -> None:
    f = gallery.data_dir() / name
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, indent=1), encoding="utf-8")
    os.replace(tmp, f)


def favorites() -> list[str]:
    v = _read("favorites.json", [])
    return [s for s in v if isinstance(s, str) and SLUG.fullmatch(s)] if isinstance(v, list) else []


def set_favorite(slug: str, on: bool) -> list[str]:
    if not SLUG.fullmatch(slug or ""):
        raise ValueError("bad slug")
    with _lock:
        favs = [s for s in favorites() if s != slug]
        if on:
            favs.insert(0, slug)
        _write("favorites.json", favs[:MAX_ENTRIES])
        return favs


def home() -> dict[str, Any]:
    # New: arrived in the last NEW_FOR seconds and not yet tried, installed or used.
    seen = gallery.seen()
    rows = listing()
    done = {r["slug"] for r in rows if r.get("installed") or r.get("used_at") or r.get("tried_at")}
    since = int(time.time()) - NEW_FOR
    new = sorted((s for s, t in seen.items() if t and t > since and s not in done), key=lambda s: -seen[s])
    # Used through the app first, then other installed themes by date.
    cut = cleared_at()
    fresh = (lambda r: r.get("installed_at", 0) > cut) if cut else (lambda r: True)  # noqa: E731
    recent = [r["slug"] for r in rows if r.get("used_at", 0) > cut] + [r["slug"] for r in rows if r.get("installed") and not r.get("used_at", 0) > cut and fresh(r)]
    return {"new": new[:24], "recent": recent[:12], "favorites": favorites(), "welcomed": welcomed(), "starterSkipped": starter_skipped()}


# ---------------------------------------------------------------------------
# Settings tab: clear Recently used, show the welcome card again.
# ---------------------------------------------------------------------------
def cleared_at() -> int:
    v = _read("recent-cleared.json", {})
    return int(v.get("at", 0) or 0) if isinstance(v, dict) else 0


def recent_count() -> int:
    """How many themes Home's Recently used row shows now."""
    rows, cut = listing(), cleared_at()
    return min(12, sum(1 for r in rows if r.get("used_at", 0) > cut or (r.get("installed") and (r.get("installed_at", 0) > cut if cut else True))))


def clear_recent() -> None:
    """Empty Home's Recently used row. History stays (Library, Installed still sorts by it)."""
    with _lock:
        _write("recent-cleared.json", {"at": int(time.time())})


def reset_welcome() -> None:
    with _lock:
        try:
            (gallery.data_dir() / "welcome.json").unlink()
        except FileNotFoundError:
            pass


# ---------------------------------------------------------------------------
# The one-time welcome pop-up (its OK opens the Themes site's welcome page).
# ---------------------------------------------------------------------------
def welcomed() -> bool:
    v = _read("welcome.json", {})
    return bool(isinstance(v, dict) and v.get("at"))


def set_welcomed() -> None:
    with _lock:
        if not welcomed():
            _write("welcome.json", {"at": int(time.time())})


# ---------------------------------------------------------------------------
# Home's Starter picks card ("Pick 3 themes to start"): Skip hides it for good.
# ---------------------------------------------------------------------------
def starter_skipped() -> bool:
    v = _read("starter.json", {})
    return bool(isinstance(v, dict) and v.get("skipped_at"))


def skip_starter() -> None:
    with _lock:
        if not starter_skipped():
            _write("starter.json", {"skipped_at": int(time.time())})
