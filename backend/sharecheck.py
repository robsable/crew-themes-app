"""The quick checks the Share to Community pop-up runs (about a second, no browser).

They catch the common problems early, in plain words. The crew-themes-share skill then runs the registry's
full checks, which are the ones that decide.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from . import community, gallery, made, remix

MAX_SCENE = 200 * 1024
LICENSES = ("SIL OPEN FONT LICENSE", "Apache License", "MIT License", "Permission is hereby granted")


def _source(slug: str) -> tuple[Path, str] | None:
    """The theme's own folder on this computer: a theme in progress (crew-themes-make), a remix made in
    this app, or an installed theme."""
    d = made.source(slug)
    if d is not None:
        return d, "made"
    d = remix.remixes_dir() / slug
    if d.is_dir() and not d.is_symlink() and (d / "theme.json").is_file():
        return d, "app-remix"
    d = gallery.crew_home() / "themes" / slug
    if d.is_dir() and not d.is_symlink() and (d / "theme.json").is_file():
        return d, "installed"
    return None


def _read(p: Path) -> Any:
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _ratio(fg: str, bg: str) -> float | None:
    a, b = remix.parse(fg or ""), remix.parse(bg or "")
    return round(remix.contrast(a, b), 1) if a and b else None


def _contrast(d: Path) -> dict[str, Any]:
    v = _read(d / "variables.json") or _read(d / "styles" / "variables.json") or {}
    worst: tuple[float, str, str] | None = None
    notes = []
    for mode in ("dark", "light"):
        b = v.get(mode) if isinstance(v, dict) else None
        if not isinstance(b, dict):
            continue
        bg, text = b.get("--bg", ""), b.get("--text", "")
        pairs = [("text", text, bg), ("text on cards", text, b.get("--card") or bg)]
        if b.get("--accent"):
            fg = b.get("--accent-fg")
            if fg:
                pairs.append(("buttons", fg, b["--accent"]))
            else:   # Kiro Crew picks black or white, whichever reads better
                best = max(_ratio("#000000", b["--accent"]) or 0, _ratio("#FFFFFF", b["--accent"]) or 0)
                pairs.append(("buttons", "#000000" if (_ratio("#000000", b["--accent"]) or 0) == best else "#FFFFFF", b["--accent"]))
            pairs.append(("links", b["--accent"], b.get("--card") or bg))
        low = []
        for what, fg, back in pairs:
            r = _ratio(fg, back)
            if r is None:
                continue
            if worst is None or r < worst[0]:
                worst = (r, mode, f"{what}: {fg} on {back}")
            low.append(r)
        if low:
            notes.append(f"{mode} {min(low)}")
    note = " · ".join(notes) + " (needs 4.5)" if notes else "no colors found"
    if worst is None:
        return {"name": "Text contrast", "ok": False, "note": note, "fix": "variables.json needs --bg and --text for dark and light."}
    if worst[0] < 4.5:
        return {"name": "Text contrast", "ok": False, "note": note,
                "fix": f"{worst[1].title()} mode, {worst[2]} is {worst[0]}. Make one of them lighter or darker until it reaches 4.5."}
    return {"name": "Text contrast", "ok": True, "note": note, "fix": ""}


def _scene(d: Path, kind: str) -> dict[str, Any]:
    f = d / "overlays" / "scene.html"
    if not f.is_file():
        return {"name": "Scene", "ok": kind == "remix", "note": "uses its base theme's" if kind == "remix" else "none",
                "fix": "" if kind == "remix" else "A new theme needs an idle scene (overlays/scene.html). The crew-themes-make skill can draw one."}
    size = f.stat().st_size
    html = f.read_text(encoding="utf-8", errors="replace")
    if size > MAX_SCENE:
        return {"name": "Scene", "ok": False, "note": f"{size // 1024} KB", "fix": "The scene is over 200 KB, so Kiro Crew refuses it. Make it smaller."}
    if "theme:state" not in html:
        return {"name": "Scene", "ok": False, "note": f"{size // 1024} KB",
                "fix": "The scene does not listen for dark/light and Reduce motion (the theme:state message). Start from the crew-themes-make starter."}
    return {"name": "Scene", "ok": True, "note": f"{size // 1024} KB", "fix": ""}


def _fonts(d: Path) -> dict[str, Any]:
    faces = [f for f in (d / "styles" / "fonts").glob("*") if f.is_file()] if (d / "styles" / "fonts").is_dir() else []
    t = _read(d / "theme.json") or {}
    fams = sorted({str(f.get("family")) for f in t.get("fonts", []) if isinstance(f, dict) and f.get("family")})
    if not faces:
        return {"name": "Fonts", "ok": True, "note": "Kiro Crew's own", "fix": ""}
    text = ""
    for name in ("LICENSE", "LICENSE.md", "LICENSE.txt"):
        if (d / name).is_file():
            text += (d / name).read_text(encoding="utf-8", errors="replace")
    if not any(k.lower() in text.lower() for k in LICENSES):
        return {"name": "Fonts", "ok": False, "note": ", ".join(fams),
                "fix": "The fonts need their open license (OFL, Apache or MIT) in a LICENSE.txt at the top of the theme."}
    return {"name": "Fonts", "ok": True, "note": ", ".join(fams) + " (open license)", "fix": ""}


def _name(slug: str, name: str) -> dict[str, Any]:
    if gallery.find(slug):
        return {"name": "Name", "ok": False, "note": slug, "fix": "A gallery theme already uses this name. Pick another one."}
    mine = community.shared().get(slug)
    if community.find(slug) and not mine:
        return {"name": "Name", "ok": False, "note": slug, "fix": "A Community theme already uses this name. Pick another one."}
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
        return {"name": "Name", "ok": False, "note": slug, "fix": "Use lowercase letters, numbers and dashes."}
    return {"name": "Name", "ok": True, "note": "not taken" if not mine else "an update of your shared theme", "fix": ""}


def run(slug: str) -> dict[str, Any] | None:
    found = _source(slug)
    if found is None:
        return None
    d, where = found
    t = _read(d / "theme.json") or {}
    base = t.get("basedOn") if isinstance(t.get("basedOn"), dict) else None
    kind = "remix" if base and base.get("slug") else "theme"
    installed = (gallery.crew_home() / "themes" / slug / "theme.json").is_file()
    checks = [
        {"name": "Kiro Crew's own install check", "ok": installed or where == "app-remix",
         "note": "installed on this computer" if installed else "made in this app" if where == "app-remix" else "not installed yet",
         "fix": "" if installed or where == "app-remix" else
                 "Install it first: Library, My Themes, Install (Kiro Crew checks every file when it installs)."
                 if where == "made" else "Install it first (Kiro Crew checks every file when it installs)."},
        _contrast(d), _scene(d, kind), _fonts(d), _name(slug, str(t.get("name", slug))),
    ]
    if kind == "theme":
        logo = d / "branding" / "logo.svg"
        checks.append({"name": "Theme icon", "ok": logo.is_file(), "note": "branding/logo.svg" if logo.is_file() else "missing",
                       "fix": "" if logo.is_file() else "A new theme needs an icon (branding/logo.svg). The crew-themes-make skill draws one."})
    out: dict[str, Any] = {"slug": slug, "name": str(t.get("name", slug))[:60], "kind": kind, "checks": checks}
    if base:
        g = gallery.find(str(base.get("slug", "")))
        out["basedOn"] = {"slug": str(base.get("slug")), "name": str(base.get("name") or (g or {}).get("name") or base.get("slug"))}
    return out
