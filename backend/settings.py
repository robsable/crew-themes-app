"""App settings, kept in the app's data folder: for now, when idle scenes appear.

A theme's ``theme.json`` sets its idle scene with an overlay ``"trigger": "idle-<N>s"``. Kiro Crew
treats an installed theme as read-only ("reinstall to update"), so the app never edits one in place.
Instead it copies the theme to ``data/staged/<slug>``, rewrites the trigger there, and the page
installs that copy through the gateway's own ``/api/themes/install``, so the normal validator still
checks every file.

The setting is re-applied on every install, update and remix the app does, so an update does not undo
it. The default is 2 minutes (gallery themes ship with 1). Each theme's own overlay list is remembered
(``idle-originals.json``) so "Off" can drop the idle scene and still bring it back later.
"""

from __future__ import annotations

import copy
import json
import os
import re
import shutil
import threading
from pathlib import Path
from typing import Any

from . import gallery

SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
IDLE = re.compile(r"^idle-[0-9]{1,3}s$")          # the same rule as Kiro Crew's validator
PRESETS: tuple[Any, ...] = (60, 120, 300, 600, 900, "off")   # the chips; the slider takes any whole second
MIN_SECS, MAX_SECS = 10, 999   # 999: the most Kiro Crew's trigger allows; under 10 the scene covers the page at once
DEFAULT = 120                  # 2 min; gallery themes ship with 1 min, so installs get a copy
_lock = threading.Lock()


def _read(name: str, default: Any) -> Any:
    try:
        return json.loads((gallery.data_dir() / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write(name: str, value: Any) -> None:
    f = gallery.data_dir() / name
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, indent=1, sort_keys=True), encoding="utf-8")
    os.replace(tmp, f)


def _valid(choice: Any) -> bool:
    return choice == "off" or (isinstance(choice, int) and not isinstance(choice, bool) and MIN_SECS <= choice <= MAX_SECS)


def idle() -> Any:
    v = _read("settings.json", {})
    choice = v.get("idle", DEFAULT) if isinstance(v, dict) else DEFAULT
    return choice if _valid(choice) else DEFAULT


def set_idle(choice: Any) -> Any:
    if not _valid(choice):
        raise ValueError(f"idle must be off or a whole number of seconds from {MIN_SECS} to {MAX_SECS}")
    with _lock:
        v = _read("settings.json", {})
        v = v if isinstance(v, dict) else {}
        v["idle"] = choice
        _write("settings.json", v)
    return choice


def _manifest(d: Path) -> dict[str, Any] | None:
    try:
        m = json.loads((d / "theme.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return m if isinstance(m, dict) else None


def _overlays(m: dict[str, Any]) -> list[Any]:
    o = m.get("overlays")
    return o if isinstance(o, list) else []


def _has_idle(overlays: list[Any]) -> bool:
    return any(isinstance(e, dict) and IDLE.fullmatch(str(e.get("trigger", ""))) for e in overlays)


def overlays_for(original: list[Any], choice: Any) -> list[Any]:
    """The overlay list a theme gets under *choice*, from its own *original* list."""
    out = []
    for e in original:
        if isinstance(e, dict) and IDLE.fullmatch(str(e.get("trigger", ""))):
            if choice == "off":
                continue
            e = {**e, "trigger": f"idle-{int(choice)}s"}
        out.append(copy.deepcopy(e))
    return out


def _original(slug: str, m: dict[str, Any], pristine: bool) -> list[Any]:
    """The theme's own overlays. A fresh source (gallery folder, new remix) is recorded as the
    original; an installed copy uses the record, unless its version moved on without the app."""
    with _lock:
        rec = _read("idle-originals.json", {})
        rec = rec if isinstance(rec, dict) else {}
        mine = rec.get(slug) if isinstance(rec.get(slug), dict) else None
        version = str(m.get("version", ""))
        if pristine or mine is None or (mine.get("version") != version and _has_idle(_overlays(m))):
            if _has_idle(_overlays(m)):
                rec[slug] = {"version": version, "overlays": _overlays(m)}
                _write("idle-originals.json", rec)
            return _overlays(m)
        return mine.get("overlays") if isinstance(mine.get("overlays"), list) else _overlays(m)


def _staged_root() -> Path:
    d = gallery.data_dir() / "staged"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _copy(slug: str, src: Path, overlays: list[Any], m: dict[str, Any]) -> Path:
    dst = _staged_root() / slug
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst, symlinks=False, ignore=shutil.ignore_patterns(".git"))
    out = {**m, "overlays": overlays}
    if not overlays:
        out.pop("overlays", None)
    (dst / "theme.json").write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    return dst


def stage(slug: str, src: str | Path, pristine: bool = True) -> str:
    """Return the folder to install for *slug*: *src* itself, or a copy with the idle delay set."""
    src = Path(src)
    if not SLUG.fullmatch(slug or ""):
        raise ValueError("bad slug")
    m = _manifest(src)
    if m is None:
        return str(src)
    original = _original(slug, m, pristine)
    want = overlays_for(original, idle())
    if want == _overlays(m):
        return str(src)
    return str(_copy(slug, src, want, m))


def _themes_dir() -> Path:
    return gallery.crew_home() / "themes"


def reapply() -> list[dict[str, str]]:
    """Stage every installed theme whose idle scene does not match the setting yet.

    Returns ``[{slug, name, path}]`` for the page to install, one by one."""
    root, choice, out = _themes_dir(), idle(), []
    if not root.is_dir():
        return out
    for d in sorted(root.iterdir()):
        if d.name.startswith(".") or not SLUG.fullmatch(d.name) or d.is_symlink() or not d.is_dir():
            continue
        m = _manifest(d)
        if m is None:
            continue
        original = _original(d.name, m, pristine=False)
        if not _has_idle(original):
            continue
        want = overlays_for(original, choice)
        if want == _overlays(m):
            continue
        out.append({"slug": d.name, "name": str(m.get("name", d.name))[:80],
                    "path": str(_copy(d.name, d, want, m))})
    return out


def summary() -> dict[str, Any]:
    """What the Settings tab shows."""
    root = _themes_dir()
    n = 0
    if root.is_dir():
        for d in root.iterdir():
            if SLUG.fullmatch(d.name) and not d.is_symlink() and (m := _manifest(d)) is not None:
                n += _has_idle(_original(d.name, m, pristine=False))
    return {"idle": idle(), "presets": list(PRESETS), "min": MIN_SECS, "max": MAX_SECS, "idle_themes": n}
