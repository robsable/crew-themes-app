"""Themes the person is making with the crew-themes-make skill, in data/made/<slug>/.

An agent cannot install a theme (Kiro Crew lets only its owner do that), so the app's page does it: the
Library tab (Made by you) lists these drafts with Install / Reinstall, and the page sends the folder path prepare()
returns to the gateway's own /api/themes/install, as it does for gallery themes.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any

from . import gallery, safecopy

# Files the skills keep next to a draft that are not part of the pack.
SKIP = {"community.json", "check-report.json", "idle-originals.json"}


def made_dir() -> Path:
    return gallery.data_dir() / "made"


def build_dir() -> Path:
    return gallery.data_dir() / "made-build"


def _draft(slug: str) -> Path | None:
    if not isinstance(slug, str) or not gallery.SLUG.fullmatch(slug):
        return None
    d = made_dir() / slug
    if d.is_symlink() or not d.is_dir() or not (d / "theme.json").is_file():
        return None
    return d


def _files(d: Path):
    for f in sorted(d.rglob("*")):
        rel = f.relative_to(d)
        if safecopy.linked(f, d) or any(p.startswith(".") for p in rel.parts) or rel.name in SKIP:
            continue
        if f.is_file():
            yield f, rel


def _newest(d: Path) -> float:
    return max((f.stat().st_mtime for f, _ in _files(d)), default=0.0)


def source(slug: str) -> Path | None:
    """The draft's folder, for the share checks."""
    return _draft(slug)


def file_path(slug: str, rel: str) -> Path | None:
    """One file from a draft (its picture or icon), only if it is a real file inside the draft."""
    d = _draft(slug)
    if d is None:
        return None
    f = d / rel
    if f.is_symlink() or not f.is_file():
        return None
    try:
        f.resolve().relative_to(d.resolve())
    except ValueError:
        return None
    return f


def drafts() -> list[dict[str, Any]]:
    """Each draft: {slug, name, emoji, state}, state "new" (never installed), "changed" (edited since the
    last install) or "installed"."""
    root = made_dir()
    if not root.is_dir():
        return []
    out = []
    for d in sorted(root.iterdir()):
        if _draft(d.name) is None:
            continue
        try:
            t = json.loads((d / "theme.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            t = {}
        if not isinstance(t, dict):
            t = {}
        inst = gallery.crew_home() / "themes" / d.name / "theme.json"
        if not inst.is_file():
            state = "new"
        else:
            state = "changed" if _newest(d) > inst.stat().st_mtime + 1 else "installed"
        out.append({"slug": d.name, "name": str(t.get("name") or d.name)[:80],
                    "emoji": str(t.get("emoji") or "")[:8], "state": state})
    return out


def prepare(slug: str) -> str | None:
    """Copy the draft's pack files (no symlinks, dotfiles or skill notes) to a fresh install folder."""
    d = _draft(slug)
    if d is None:
        return None
    dst = build_dir() / slug
    if dst.exists():
        shutil.rmtree(dst)
    for f, rel in _files(d):
        (dst / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(f, dst / rel)
    return str(dst)
