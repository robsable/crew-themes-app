"""The Community collection: themes and remixes people shared through a community registry.

It is on only when an add-on names the registry (backend/addon.py). With none, there is no Community.

A depth-1 clone of the registry's mainline lives in data/community/. Each themes/<slug>/ folder with a valid
community.json is one theme. Merged code reviews show up at the next check, like the gallery.

A remix in the registry ships only what it changed (colors, fonts, overrides, its preview); everything else
comes from its base theme. So the app builds the folder it installs: the base theme's files, then the remix's
files on top, without the registry's own files (community.json, check-report.json), which Kiro Crew's
installer would refuse.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import threading
import time
from pathlib import Path
from typing import Any

from . import gallery, safecopy

REPO_ENV = os.environ.get("CREW_THEMES_COMMUNITY_REPO", "")
BRANCH_ENV = os.environ.get("CREW_THEMES_COMMUNITY_BRANCH", "")


def source() -> tuple[str, str] | None:
    """The registry's (repo, branch), or None when Community is off."""
    from . import addon
    cm = addon.community()
    if not cm:
        return None
    return REPO_ENV or cm["repo"], BRANCH_ENV or cm["branch"]


def _review_id() -> "re.Pattern[str] | None":
    from . import addon
    sh = addon.share()
    return re.compile(sh["reviewId"]) if sh and sh.get("reviewId") else None


def _review_url(rid: str) -> str:
    from . import addon
    sh = addon.share() or {}
    pat = _review_id()
    return sh["reviewUrl"].replace("{id}", rid) if pat and sh.get("reviewUrl") and pat.fullmatch(rid) else ""
ALIAS = re.compile(r"^[a-z][a-z0-9]{1,15}$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
REGISTRY_FILES = {"community.json", "check-report.json"}
# How long a share handed to a chat shows as "Sharing in a chat" before Share to Community comes back.
PREPARING_SECS = 6 * 3600
VAR_KEYS = ("--bg", "--card", "--accent", "--text")

_lock = threading.Lock()
_state: dict[str, Any] = {"error": "", "finished_at": 0}
_cache: dict[str, Any] = {"key": None, "data": []}


def clone_dir() -> Path:
    return gallery.data_dir() / "community"


def build_dir() -> Path:
    return gallery.data_dir() / "community-build"


def _inside(path: Path, root: Path) -> Path | None:
    real, top = path.resolve(), root.resolve()
    return real if real.is_relative_to(top) else None


def sync() -> None:
    """Clone or refresh the registry. Errors are kept, never raised: the gallery works without Community."""
    repo = clone_dir()
    src = source()
    if src is None:
        return
    url, branch = src
    with _lock:
        try:
            if not (repo / ".git").is_dir():
                tmp = gallery.data_dir() / "community.partial"
                if tmp.exists():
                    shutil.rmtree(tmp, ignore_errors=True)
                gallery._git("clone", "--depth", "1", "--branch", branch, url, str(tmp))
                tmp.rename(repo)
            else:
                gallery._git("fetch", "--depth", "1", "origin", branch, cwd=repo)
                gallery._git("reset", "--hard", "FETCH_HEAD", cwd=repo)
            _state["error"] = ""
        except Exception as exc:  # noqa: BLE001 - shown as a note, never blocks the gallery
            _state["error"] = str(exc)[:300]
        finally:
            _state["finished_at"] = int(time.time())


def sync_soon() -> bool:
    """First use (or a failed try over a minute ago): clone the registry in the background."""
    if source() is None or (clone_dir() / ".git").is_dir() or _lock.locked() or time.time() - _state["finished_at"] < 60:
        return False
    threading.Thread(target=sync, name="crew-themes-community", daemon=True).start()
    return True


def status() -> dict[str, Any]:
    src = source()
    return {"repo": src[0] if src else "", "synced": (clone_dir() / ".git").is_dir(), "error": _state["error"]}


def _read_json(p: Path) -> Any:
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _meta(d: Path) -> dict[str, Any] | None:
    """community.json, checked the same way the registry's build does (a bad one is skipped, not shown)."""
    c = _read_json(d / "community.json")
    if not isinstance(c, dict) or c.get("slug") != d.name or c.get("kind") not in ("theme", "remix"):
        return None
    if not ALIAS.fullmatch(str(c.get("maker", ""))) or not DATE.fullmatch(str(c.get("made", ""))):
        return None
    out = {"kind": c["kind"], "maker": c["maker"], "made": c["made"], "internal": c.get("internal") is True}
    base = c.get("basedOn")
    if c["kind"] == "remix":
        if not isinstance(base, dict) or not gallery.SLUG.fullmatch(str(base.get("slug", ""))):
            return None
        out["basedOn"] = {"slug": base["slug"], "version": str(base.get("version", ""))[:20]}
    return out


def _palette(d: Path, base_dir: Path | None) -> dict[str, list[str]]:
    v = _read_json(d / "variables.json") or _read_json(d / "styles" / "variables.json")
    if v is None and base_dir:
        v = _read_json(base_dir / "variables.json") or _read_json(base_dir / "styles" / "variables.json")
    out: dict[str, list[str]] = {}
    for mode in ("dark", "light"):
        block = (v or {}).get(mode) if isinstance(v, dict) else None
        if isinstance(block, dict):
            bg, text = block.get("--bg", ""), block.get("--text", "")
            out[mode] = [str(block.get(k) or (bg if k == "--card" else text))[:40] for k in VAR_KEYS]
    return out


def _theme_dir(slug: str) -> Path | None:
    if not gallery.SLUG.fullmatch(slug or ""):
        return None
    d = _inside(clone_dir() / "themes" / slug, clone_dir())
    return d if d and d.is_dir() else None


def packs() -> list[dict[str, Any]]:
    """Every valid Community theme, newest first. Cached per registry commit."""
    if source() is None:
        return []
    head = clone_dir() / ".git" / "FETCH_HEAD"
    key = (head.stat().st_mtime if head.exists() else 0, (clone_dir() / ".git" / "HEAD").exists())
    if _cache["key"] == key:
        return _cache["data"]
    gal = {p["slug"]: p for p in gallery.packs()}
    found: dict[str, tuple[Path, dict[str, Any]]] = {}
    root = clone_dir() / "themes"
    for d in sorted(root.iterdir()) if root.is_dir() else []:
        meta = _meta(d) if d.is_dir() and gallery.SLUG.fullmatch(d.name) else None
        if meta and d.name not in gal:        # a gallery slug always wins
            found[d.name] = (d, meta)
    out = []
    for slug, (d, meta) in found.items():
        t = _read_json(d / "theme.json") or {}
        base_slug = meta.get("basedOn", {}).get("slug")
        base_dir = None
        if meta["kind"] == "remix":
            if base_slug in gal:
                base_name = gal[base_slug].get("name", base_slug)
                base_dir = gallery.clone_dir() / gal[base_slug]["source"]["subdirectory"]
            elif base_slug in found and found[base_slug][1]["kind"] == "theme":
                base_dir = found[base_slug][0]
                base_name = (_read_json(base_dir / "theme.json") or {}).get("name", base_slug)
            else:
                continue                      # its base is gone: nothing to install
            meta["basedOn"]["name"] = str(base_name)[:60]
        art = base_dir or d
        scene = (art / "overlays" / "scene.html").is_file()
        ambient = (art / "overlays" / "ambient.html").is_file()
        faces = t.get("fonts") or ((_read_json(base_dir / "theme.json") or {}).get("fonts") if base_dir else None) or []
        fonts = []
        for f in faces if isinstance(faces, list) else []:
            fam = str(f.get("family", ""))[:40] if isinstance(f, dict) else ""
            if fam and fam not in fonts:
                fonts.append(fam)
        out.append({
            "slug": slug, "name": str(t.get("name") or slug)[:60], "version": str(t.get("version", ""))[:20],
            "tagline": str(t.get("description") or t.get("tagline") or "")[:200],
            "tags": [x for x, on in (("idle", scene), ("always-on", ambient)) if on],
            "overlays": {"scene": scene, "ambient": ambient},
            "palette": _palette(d, base_dir), "fonts": fonts[:3], "community": meta,
        })
    out.sort(key=lambda x: (x["community"]["made"], x["slug"]), reverse=True)
    _cache.update(key=key, data=out)
    return out


def find(slug: str) -> dict[str, Any] | None:
    return next((p for p in packs() if p["slug"] == slug), None)


def _art_dir(slug: str) -> Path | None:
    """Where a Community theme's art lives: its own folder, or its base's for a remix."""
    p = find(slug)
    if not p:
        return None
    if p["community"]["kind"] == "remix":
        base = p["community"]["basedOn"]["slug"]
        g = gallery.find(base)
        if g:
            return gallery.clone_dir() / g["source"]["subdirectory"]
        return _theme_dir(base)
    return _theme_dir(slug)


def file_path(slug: str, rel: str) -> Path | None:
    """branding/preview.png comes from the theme itself; everything else from where its art lives."""
    p = find(slug)
    if not p:
        return None
    own = _theme_dir(slug)
    for d in ([own] if rel == "branding/preview.png" else []) + [_art_dir(slug)]:
        if d is None:
            continue
        root = clone_dir() if d.resolve().is_relative_to(clone_dir().resolve()) else gallery.clone_dir()
        f = _inside(d / rel, root)
        if f and f.is_file():
            return f
    return None


def loader_files(slug: str) -> list[Path]:
    d = _art_dir(slug)
    return sorted(x for x in (d / "loader").glob("*.svg") if x.is_file()) if d and (d / "loader").is_dir() else []


def prepare(slugs: list[str]) -> dict[str, str]:
    """Build the folder Kiro Crew installs for each slug; return slug -> folder path."""
    out = {}
    for slug in slugs:
        p = find(slug)
        own = _theme_dir(slug)
        if not p or not own:
            raise ValueError("unknown theme")
        dst = build_dir() / slug
        if dst.exists():
            shutil.rmtree(dst)
        dst.parent.mkdir(parents=True, exist_ok=True)
        if p["community"]["kind"] == "remix":
            base = p["community"]["basedOn"]["slug"]
            if gallery.find(base):
                src = Path(gallery.prepare([base])[base])   # downloads the base folder if needed
            else:
                src = Path(prepare([base])[base])
            safecopy.copy_tree(src, dst, skip=(".git", *REGISTRY_FILES))
        else:
            dst.mkdir()
        for f in sorted(own.rglob("*")):
            rel = f.relative_to(own)
            if f.is_symlink() or rel.parts[0] in REGISTRY_FILES or rel.name in REGISTRY_FILES:
                continue
            target = dst / rel
            if f.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            elif f.is_file() and not safecopy.linked(f, own):
                target.parent.mkdir(parents=True, exist_ok=True)
                safecopy.copy_file(f, target, own)
        out[slug] = str(dst)
    return out


# ---------------------------------------------------------------------------
# Shared by me: the reviews the crew-themes-share skill opened (data/shared.json).
# ---------------------------------------------------------------------------
def shared() -> dict[str, dict[str, Any]]:
    if _review_id() is None:
        return {}
    d = _read_json(gallery.data_dir() / "shared.json")
    live = {p["slug"] for p in packs()}
    out: dict[str, dict[str, Any]] = {}
    for slug, s in (d.items() if isinstance(d, dict) else []):
        if not gallery.SLUG.fullmatch(slug) or not isinstance(s, dict):
            continue
        cr = str(s.get("cr", ""))
        url = _review_url(cr)
        if slug in live:
            state = "live"
        elif not url and s.get("state") == "preparing":
            # Share to Community handed it to a chat; the skill swaps this for the review id once it posts.
            at = s.get("at") if isinstance(s.get("at"), (int, float)) else 0
            if time.time() - at > PREPARING_SECS:
                continue
            out[slug] = {"state": "preparing", "cr": "", "url": "", "at": int(at)}
            continue
        else:
            state = "changes" if s.get("state") == "changes" else "review"
        out[slug] = {"state": state, "cr": cr if url else "", "url": url}
    return out


def clear_preparing(slug: str) -> bool:
    """The person stopped a share that was handed to a chat (the chat was closed or never ran): bring
    Share to Community back. Leaves a theme that already has a review alone."""
    path = gallery.data_dir() / "shared.json"
    d = _read_json(path)
    if not isinstance(d, dict) or not isinstance(d.get(slug), dict) or d[slug].get("state") != "preparing" \
            or _review_url(str(d[slug].get("cr", ""))):
        return False
    del d[slug]
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(d, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)
    return True


def mark_preparing(slug: str) -> None:
    """Share to Community started a chat for *slug*: show it as being shared, so it is not sent twice.
    Leaves a theme that already has a review alone."""
    path = gallery.data_dir() / "shared.json"
    d = _read_json(path)
    d = d if isinstance(d, dict) else {}
    cur = d.get(slug) if isinstance(d.get(slug), dict) else {}
    if _review_url(str(cur.get("cr", ""))):
        return
    d[slug] = {"state": "preparing", "at": int(time.time())}
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(d, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)
