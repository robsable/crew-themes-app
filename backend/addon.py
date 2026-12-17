"""An optional add-on app that adds theme sources and a share target to Crew Themes.

With no add-on, Crew Themes reads the public themes catalog and has no Community and no Share.
An add-on is any installed, enabled app named ``crew-themes-<something>`` that answers
``GET /api/apps/<name>/addon`` with the JSON below (ui/edition.mjs finds it). The page, not this backend, asks for it (an app's backend may not call another app's
backend), then hands the answer to ``POST /api/apps/crew-themes/addon``, which checks it and keeps it
in data/addon.json. ``{}`` clears it. Every field is optional:

    themes:      {"repo", "branch", "authMessage", "checkLabel"}   where the gallery is cloned from
    collections: [{"title", "folder", "blurb", "internal"}]      replaces collections.json
    shelves:     {"shelves", "newest", "featured"}                 replaces shelves.json
    community:   {"repo", "branch", "name", "blurb"}               turns Community on
    share:       {"target", "reviewName", "reviewUrl", "reviewId"}  turns Share on (needs community)
    checks:      {"repo", "branch", "module", "browser", "signIn"} the make skill's registry checks
    site:        {"url", "label"}                                   the companion site (Copy link, welcome)
    badge:       "label for restricted collections"
    setup:       ["extra setup lines shown in Settings"]

Repos must be ssh:// or https:// URLs; git also runs with the ext:: transport refused.
"""

from __future__ import annotations

import json
import re
from typing import Any

from . import gallery

# The public defaults. One constant for the catalog, so a move of the GitHub home is one edit.
PUBLIC_CATALOG = "https://github.com/robsable/crew-themes-catalog.git"
PUBLIC_BRANCH = "main"
PUBLIC_README = "https://github.com/robsable/crew-themes-app#readme"

REPO_URL = re.compile(r"^(ssh|https)://[A-Za-z0-9.-]+(:\d{1,5})?/[A-Za-z0-9._/~-]+$")
WEB_URL = re.compile(r"^https://[A-Za-z0-9.-]+(:\d{1,5})?(/[A-Za-z0-9._/~#?=&%+-]*)?$")
BRANCH = re.compile(r"^[A-Za-z0-9._/-]{1,100}$")
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
MODULE = re.compile(r"^[A-Za-z_][A-Za-z0-9_.]{0,100}$")
REL = re.compile(r"^[A-Za-z0-9_./-]{1,200}$")
TEXT_MAX = 400

_cache: dict[str, Any] = {"mtime": None, "data": {}}


def _file():
    return gallery.data_dir() / "addon.json"


def _text(v: Any, n: int = TEXT_MAX) -> str:
    return v.strip()[:n] if isinstance(v, str) else ""


def _repo(d: Any) -> dict[str, str] | None:
    if not isinstance(d, dict) or not isinstance(d.get("repo"), str) or not REPO_URL.fullmatch(d["repo"]):
        return None
    out = {"repo": d["repo"], "branch": d["branch"] if isinstance(d.get("branch"), str) and BRANCH.fullmatch(d["branch"]) else "mainline"}
    return out


def clean(raw: Any) -> dict[str, Any]:
    """The parts of an add-on answer this app uses, checked. Anything else is dropped."""
    if not isinstance(raw, dict):
        return {}
    out: dict[str, Any] = {}
    if th := _repo(raw.get("themes")):
        th["authMessage"] = _text(raw["themes"].get("authMessage"))
        th["checkLabel"] = _text(raw["themes"].get("checkLabel"), 80)
        out["themes"] = th
    cols = raw.get("collections")
    if isinstance(cols, list):
        out["collections"] = [{"title": _text(c.get("title"), 80), "folder": c["folder"], "blurb": _text(c.get("blurb"), 200),
                               **({"internal": True} if c.get("internal") is True else {})}
                              for c in cols[:200] if isinstance(c, dict) and _text(c.get("title"), 80)
                              and isinstance(c.get("folder"), str) and SLUG.fullmatch(c["folder"])]
    sh = raw.get("shelves")
    if isinstance(sh, dict):
        def names(xs: Any) -> list[str]:
            return [_text(x, 80) for x in (xs if isinstance(xs, list) else [])[:200] if _text(x, 80)]
        out["shelves"] = {"shelves": [{"title": _text(s.get("title"), 80), "collections": names(s.get("collections"))}
                                      for s in (sh.get("shelves") if isinstance(sh.get("shelves"), list) else [])[:50] if isinstance(s, dict)],
                          "newest": names(sh.get("newest")), "featured": names(sh.get("featured"))}
    if cm := _repo(raw.get("community")):
        cm["name"] = _text(raw["community"].get("name"), 80) or "Community"
        cm["blurb"] = _text(raw["community"].get("blurb"), 200)
        out["community"] = cm
        sh2 = raw.get("share")
        if isinstance(sh2, dict) and _text(sh2.get("target"), 120):
            url = _text(sh2.get("reviewUrl"), 200)
            rid = sh2.get("reviewId") if isinstance(sh2.get("reviewId"), str) and len(sh2["reviewId"]) <= 80 else ""
            try:
                re.compile(rid)
            except re.error:
                rid = ""
            out["share"] = {"target": _text(sh2.get("target"), 120), "reviewName": _text(sh2.get("reviewName"), 40) or "review",
                            "reviewUrl": url if "{id}" in url and WEB_URL.fullmatch(url.replace("{id}", "x")) else "",
                            "reviewId": rid}
    if ck := _repo(raw.get("checks")):
        d = raw["checks"]
        if isinstance(d.get("module"), str) and MODULE.fullmatch(d["module"]):
            ck["module"] = d["module"]
            ck["browser"] = d["browser"] if isinstance(d.get("browser"), str) and REL.fullmatch(d["browser"]) and ".." not in d["browser"] else ""
            ck["signIn"] = _text(d.get("signIn"), 200)
            out["checks"] = ck
    site = raw.get("site")
    if isinstance(site, dict) and isinstance(site.get("url"), str) and WEB_URL.fullmatch(site["url"].rstrip("/")):
        out["site"] = {"url": site["url"].rstrip("/"), "label": _text(site.get("label"), 80) or "Themes site"}
    if b := _text(raw.get("badge"), 80):
        out["badge"] = b
    if isinstance(raw.get("setup"), list):
        out["setup"] = [_text(s) for s in raw["setup"][:10] if _text(s)]
    return out


def load() -> dict[str, Any]:
    f = _file()
    try:
        m = f.stat().st_mtime_ns
    except OSError:
        return {}
    if _cache["mtime"] != m:
        try:
            _cache["data"] = clean(json.loads(f.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            _cache["data"] = {}
        _cache["mtime"] = m
    return _cache["data"]


def save(raw: Any) -> tuple[dict[str, Any], bool]:
    """Keep a checked add-on answer. Returns it, and whether the themes source changed."""
    new = clean(raw)
    old = load()
    if new == old and _file().exists() == bool(new):
        return new, False
    f = _file()
    if new:
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(new, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        tmp.replace(f)
    else:
        f.unlink(missing_ok=True)
    _cache["mtime"] = None
    return new, old.get("themes") != new.get("themes")


def themes_repo() -> tuple[str, str]:
    th = load().get("themes")
    return (th["repo"], th["branch"]) if th else (PUBLIC_CATALOG, PUBLIC_BRANCH)


def community() -> dict[str, Any] | None:
    return load().get("community")


def share() -> dict[str, Any] | None:
    return load().get("share") if community() else None


def view() -> dict[str, Any]:
    """What the page needs: which parts are on, and the words and links that go with them."""
    a = load()
    sh = share()
    return {"present": bool(a), "community": bool(community()), "communityName": (community() or {}).get("name", "Community"),
            "share": bool(sh), "shareTarget": (sh or {}).get("target", ""), "reviewName": (sh or {}).get("reviewName", ""),
            "site": a.get("site", {}).get("url", ""), "siteLabel": a.get("site", {}).get("label", ""),
            "readme": PUBLIC_README, "badge": a.get("badge", "Restricted use"),
            "checkLabel": (a.get("themes") or {}).get("checkLabel", "") or "Check for new themes now",
            "setup": a.get("setup", [])}
