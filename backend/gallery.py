"""The local copy of the theme gallery: a shallow, sparse git clone in the app's data folder.

The clone starts with only ``theme-index.json`` and each theme's ``branding/preview.png``.
A theme's own folder is added to the sparse set the first time it is installed, so the
app downloads only what you use. Every git call has fixed arguments (no shell), and every
path handed out is looked up from the index by slug, never taken from a request.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

APP_NAME = "crew-themes"
# Where the gallery comes from: CREW_THEMES_REPO, else an add-on's themes source, else the public
# catalog (backend/addon.py).
REPO_ENV = os.environ.get("CREW_THEMES_REPO", "")
BRANCH_ENV = os.environ.get("CREW_THEMES_BRANCH", "")


def source() -> tuple[str, str]:
    from . import addon
    repo, branch = addon.themes_repo()
    return REPO_ENV or repo, BRANCH_ENV or branch
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
SUBDIR = re.compile(r"^themes/[a-z0-9-]+/[a-z0-9-]+$")
BASE_PATTERNS = ["/theme-index.json", "/theme-changes.json", "/themes/*/*/branding/preview.png", "/themes/*/*/branding/logo.svg",
                 "/themes/*/*/theme.json", "/themes/*/*/readme.md",
                 # The theme page plays the real idle and always-on scenes and shows the Thinking icons
                 # (about 25 MB for every theme, so no fetch is needed when a theme is opened).
                 "/themes/*/*/overlays/scene.html", "/themes/*/*/overlays/ambient.html", "/themes/*/*/loader/*.svg"]
GIT_TIMEOUT = 600
STALE_AFTER = 6 * 3600   # check the source for new themes when the copy is older than this

_lock = threading.Lock()          # one git operation at a time
_state_lock = threading.Lock()
_state: dict[str, Any] = {"syncing": False, "error": "", "finished_at": 0}


def crew_home() -> Path:
    return Path(os.environ.get("KIROCREW_HOME") or Path.home() / ".kiro" / "crew").expanduser()


def app_dir() -> Path:
    return crew_home() / "apps" / APP_NAME


_made_dirs: set[str] = set()


def data_dir() -> Path:
    d = app_dir() / "data"
    if str(d) not in _made_dirs:      # mkdir once per folder, not on every call (thousands per page)
        d.mkdir(parents=True, exist_ok=True)
        _made_dirs.add(str(d))
    return d


def clone_dir() -> Path:
    return data_dir() / "gallery"


NO_GIT = ("Crew Themes needs a system git (on a Mac, the one from the Command Line Tools: "
          "xcode-select --install). Install it, then click Try again.")
NO_SANDBOX = "Kiro Crew could not run git safely on this computer, so the themes were not checked. Try again later."


# Settings git would otherwise take from the clone's own .git/config, which a chat session can write.
SAFE_CONFIG = ["-c", "protocol.ext.allow=never", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false"]


def _env(git: str) -> dict[str, str]:
    # Only the gateway's allowlisted location hints (no tokens or cloud keys), PATH cut to the
    # system folders (so the hook scan and ssh are the system ones too), and never prompt: a
    # prompt would hang the gateway thread until the timeout.
    from kiro_crew.apps.backend_sdk import minimal_env
    path = os.pathsep.join(dict.fromkeys([os.path.dirname(git), "/usr/bin", "/bin"]))
    return minimal_env(PATH=path, GIT_TERMINAL_PROMPT="0", GIT_SSH_COMMAND="ssh -o BatchMode=yes")


def _run_git(args: list[str], cwd: Path | None = None, *, text: bool = True) -> "subprocess.CompletedProcess[Any]":
    """Run one git call inside Kiro Crew's sandbox, the same way chat sessions are sandboxed.

    The gallery folder is in the app's data folder, which a chat session can write, so git
    there must not obey settings a session could plant: the system git only (never PATH),
    run sandboxed, with every config-defined hook turned off and no ext:: transport. If the
    sandbox or the hook scan is unavailable, git does not run at all (no direct fallback).
    """
    from kiro_crew.apps.backend_sdk import (GitHookScanError, SandboxUnavailableError, git_hook_disable_args,
                                            run_sandboxed, trusted_git_bin)
    git = trusted_git_bin()
    if git is None:
        raise RuntimeError(NO_GIT)
    env = _env(git)
    where = cwd or data_dir()     # a clone has no repository yet; it runs in the data folder
    try:
        hooks = git_hook_disable_args(where, env=env)
        return run_sandboxed([git, *SAFE_CONFIG, *hooks, *args], env=env, cwd=where,
                             capture_output=True, text=text, timeout=GIT_TIMEOUT)
    except (SandboxUnavailableError, GitHookScanError) as exc:
        raise RuntimeError(NO_SANDBOX) from exc


def _git(*args: str, cwd: Path | None = None) -> str:
    # No ext:: remotes, whatever the URL says (add-on URLs are ssh:// or https:// only, see addon.py).
    proc = _run_git(list(args), cwd)
    if proc.returncode != 0:
        out = (proc.stderr or proc.stdout).strip()
        if _is_auth_error(out):
            raise RuntimeError(auth_message())
        tail = " ".join(line for line in out.splitlines()[-3:] if line.strip())[:400]
        raise RuntimeError(f"git {args[0]} failed: {tail}")
    return proc.stdout


AUTH_MESSAGE = "Can't reach the themes source to check for new themes. Check your network and sign-in, then click Try again."


def auth_message() -> str:
    from . import addon
    return (addon.load().get("themes") or {}).get("authMessage") or AUTH_MESSAGE
_AUTH_HINTS = ("Permission denied", "publickey", "Could not read from remote repository",
               "Host key verification failed", "certificate")


def _is_auth_error(text: str) -> bool:
    return any(h in text for h in _AUTH_HINTS)


def _extra_patterns_file() -> Path:
    return data_dir() / "installed-dirs.json"


def _extra_patterns() -> list[str]:
    try:
        dirs = json.loads(_extra_patterns_file().read_text())
    except (OSError, ValueError):
        return []
    return [f"/{d}/" for d in dirs if isinstance(d, str) and SUBDIR.fullmatch(d)]


def _set_sparse(repo: Path) -> None:
    _git("sparse-checkout", "set", "--no-cone", *BASE_PATTERNS, *_extra_patterns(), cwd=repo)


def _source_file() -> Path:
    return data_dir() / "gallery-source"


def _sync_locked() -> None:
    repo = clone_dir()
    url, branch = source()
    # A different source (an add-on came or went): start the copy again from that source.
    try:
        was = _source_file().read_text().strip()
    except OSError:
        was = ""
    if (repo / ".git").is_dir() and was and was != url:
        _rmtree(repo)
    if (repo / ".git").is_dir() and not was:
        _source_file().write_text(_git("remote", "get-url", "origin", cwd=repo).strip())
        return _sync_locked()
    if not (repo / ".git").is_dir():
        tmp = data_dir() / "gallery.partial"
        if tmp.exists():
            _rmtree(tmp)
        _git("clone", "--depth", "1", "--filter=blob:none", "--no-checkout",
             "--branch", branch, url, str(tmp))
        _set_sparse(tmp)
        _git("checkout", branch, cwd=tmp)
        tmp.rename(repo)
        _source_file().write_text(url)
        return
    _git("fetch", "--depth", "1", "origin", branch, cwd=repo)
    _set_sparse(repo)
    # The clone belongs to this app alone, so moving it to the fetched commit is safe.
    _git("reset", "--hard", "FETCH_HEAD", cwd=repo)


def _rmtree(p: Path) -> None:
    import shutil
    shutil.rmtree(p, ignore_errors=True)


def _stamp() -> Path:
    return data_dir() / "last-sync"


def checked_at() -> int:
    try:
        return int(_stamp().read_text().strip())
    except (OSError, ValueError):
        return 0


def needs_sync() -> bool:
    """True when there is no copy yet, or it was last checked over STALE_AFTER ago."""
    # No seen.json means a copy made before 0.4.0, without logos and readmes: refresh it once.
    return (not (clone_dir() / "theme-index.json").is_file() or not _seen_file().exists()
            or time.time() - checked_at() > STALE_AFTER)


def sync_if_needed() -> bool:
    # After a failure (say a sign-in ran out), wait a minute before the next automatic try.
    if _state["error"] and time.time() - _state["finished_at"] < 60:
        return False
    if needs_sync():
        return start_sync()
    from . import community
    community.sync_soon()     # the gallery is fresh but Community was never fetched (an update from 1.0.x)
    return False


def start_sync() -> bool:
    """Start a background sync. False when one is already running."""
    with _state_lock:
        if _state["syncing"]:
            return False
        _state.update(syncing=True, error="")

    def run() -> None:
        try:
            with _lock:
                _sync_locked()
        except Exception as exc:  # noqa: BLE001 - surfaced to the page as text
            _state["error"] = str(exc)
        else:
            _stamp().write_text(str(int(time.time())))
            _mark_seen()
            from . import community   # the Community registry is refreshed with the gallery; it never blocks it
            community.sync()
        finally:
            _state.update(syncing=False, finished_at=int(time.time()))

    threading.Thread(target=run, name="crew-themes-sync", daemon=True).start()
    return True


def status() -> dict[str, Any]:
    repo = clone_dir()
    commit = ""
    if (repo / ".git").is_dir():
        try:
            commit = _git("rev-parse", "--short", "HEAD", cwd=repo).strip()
        except RuntimeError:
            commit = ""
    url, branch = source()
    return {"synced": (repo / "theme-index.json").is_file(), "commit": commit, "repo": url,
            "branch": branch, "syncing": _state["syncing"], "error": _state["error"], "checked_at": checked_at()}


def _seen_file() -> Path:
    return data_dir() / "seen.json"


def seen() -> dict[str, int]:
    """slug -> when this machine first saw it in the gallery (0 = in the first download)."""
    try:
        d = json.loads(_seen_file().read_text())
        return {k: int(v) for k, v in d.items() if SLUG.fullmatch(k)} if isinstance(d, dict) else {}
    except (OSError, ValueError, TypeError):
        return {}


def _mark_seen() -> None:
    old = seen()
    now = 0 if not old else int(time.time())
    new = {p["slug"]: now for p in packs() if p["slug"] not in old}
    if new or not _seen_file().exists():
        _seen_file().write_text(json.dumps({**old, **new}, indent=1, sort_keys=True))


_details: dict[str, Any] = {"key": None, "data": {}}


def details() -> dict[str, dict[str, Any]]:
    """slug -> tagline and fonts, read from each theme's readme.md and theme.json (cached per commit)."""
    key = (clone_dir() / ".git" / "HEAD").stat().st_mtime if (clone_dir() / ".git" / "HEAD").exists() else None
    stamp = checked_at()
    if _details["key"] == (key, stamp):
        return _details["data"]
    out: dict[str, dict[str, Any]] = {}
    for p in packs():
        tagline, fonts = "", []
        d = _inside(clone_dir() / p["source"]["subdirectory"])
        if d is None:     # a theme folder that leads outside the gallery copy is not read
            out[p["slug"]] = {"tagline": tagline, "fonts": fonts}
            continue
        try:
            lines = (d / "readme.md").read_text(encoding="utf-8").splitlines()
            tagline = lines[2].strip()[:200] if len(lines) > 2 else ""
        except OSError:
            pass
        try:
            for f in json.loads((d / "theme.json").read_text(encoding="utf-8")).get("fonts", []):
                fam = str(f.get("family", ""))[:40]
                if fam and fam not in fonts:
                    fonts.append(fam)
        except (OSError, ValueError, AttributeError):
            pass
        out[p["slug"]] = {"tagline": tagline, "fonts": fonts[:3]}
    _details.update(key=(key, stamp), data=out)
    return out


def changes() -> dict[str, dict[str, str]]:
    """slug -> {version: what changed}, from the gallery's theme-changes.json (optional)."""
    try:
        d = json.loads((clone_dir() / "theme-changes.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    t = d.get("themes", {}) if isinstance(d, dict) else {}
    return {k: {str(v): str(n)[:200] for v, n in vs.items()} for k, vs in t.items() if SLUG.fullmatch(k) and isinstance(vs, dict)}


def logo_path(slug: str) -> Path | None:
    p = find(slug)
    if not p:
        return None
    f = _inside(clone_dir() / p["source"]["subdirectory"] / "branding" / "logo.svg")
    return f if f and f.is_file() else None


OVERLAYS = {"scene": "scene.html", "ambient": "ambient.html"}
MAX_OVERLAY = 200 * 1024   # Kiro Crew's own cap for a theme's scene


def overlay_path(slug: str, kind: str) -> Path | None:
    """A theme's idle ("scene") or always-on ("ambient") scene, looked up by slug from the index."""
    p = find(slug)
    if not p or kind not in OVERLAYS:
        return None
    f = _inside(clone_dir() / p["source"]["subdirectory"] / "overlays" / OVERLAYS[kind])
    return f if f and f.is_file() and f.stat().st_size <= MAX_OVERLAY else None


def has_overlays(pack: dict[str, Any]) -> dict[str, bool]:
    """Which of the preview scenes (scene.html, ambient.html) a pack really ships. A few older themes split
    their idle scene into several files (Arctic: snow + snowpile); the preview shows their picture instead."""
    sub = (pack.get("source") or {}).get("subdirectory", "")
    memo = _index_now()["overlays"]      # emptied whenever theme-index.json changes (a sync)
    if sub in memo:
        return dict(memo[sub])
    base = clone_dir()
    root = base.resolve()
    out = {}
    for kind, name in OVERLAYS.items():
        f = _inside(base / sub / "overlays" / name, root) if sub else None
        out[kind] = bool(f and f.is_file() and f.stat().st_size <= MAX_OVERLAY)
    memo[sub] = out
    return dict(out)


def loader_path(slug: str, n: int) -> Path | None:
    """The theme's n-th Thinking icon (1 to 4), in file-name order."""
    p = find(slug)
    if not p or not 1 <= n <= 4:
        return None
    d = _inside(clone_dir() / p["source"]["subdirectory"] / "loader")
    files = sorted(x for x in d.glob("*.svg") if x.is_file()) if d and d.is_dir() else []
    f = _inside(files[n - 1]) if len(files) >= n else None
    return f if f and f.stat().st_size <= 256 * 1024 else None


# theme-index.json is about 250 KB. Every picture, logo and scene request looks a theme up in it, so it is
# read once per change of the file (its mtime and size), not once per request. Callers only read the dicts.
_index: dict[str, Any] = {"key": None, "packs": [], "by": {}, "overlays": {}}
_index_lock = threading.Lock()


def _index_now() -> dict[str, Any]:
    f = clone_dir() / "theme-index.json"
    try:
        st = f.stat()
        key = (str(f), st.st_mtime_ns, st.st_size)
    except OSError:
        return {"key": None, "packs": [], "by": {}, "overlays": {}}
    with _index_lock:
        if _index["key"] == key:
            return _index
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
        out = []
        for p in data.get("packs", []) if isinstance(data, dict) else []:
            sub = (p.get("source") or {}).get("subdirectory", "")
            if SLUG.fullmatch(p.get("slug", "")) and SUBDIR.fullmatch(sub):
                out.append(p)
        _index.update(key=key, packs=out, by={p["slug"]: p for p in out}, overlays={})
        return _index


def packs() -> list[dict[str, Any]]:
    return list(_index_now()["packs"])


def find(slug: str) -> dict[str, Any] | None:
    if not SLUG.fullmatch(slug or ""):
        return None
    return _index_now()["by"].get(slug)


def _inside(path: Path, root: Path | None = None) -> Path | None:
    root = root or clone_dir().resolve()
    real = path.resolve()
    return real if real.is_relative_to(root) else None


FONT_FILE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*\.woff2$")
MAX_FONT = 2 * 1024 * 1024


def font_blob(slug: str, filename: str) -> bytes | None:
    """One font file from a gallery theme, read from git without checking out the folder.

    *slug* is looked up in the index and *filename* must be a plain woff2 name, so the
    git path is built only from index data. The partial clone fetches the blob on first
    use; a copy is kept in data/font-cache/ so later reads need no git at all.
    """
    p = find(slug)
    if not p or not FONT_FILE.fullmatch(filename or ""):
        return None
    cache = data_dir() / "font-cache"
    cached = cache / f"{slug}--{filename}"
    if cached.is_file():
        return cached.read_bytes()
    path = f"{p['source']['subdirectory']}/styles/fonts/{filename}"
    with _lock:
        try:
            proc = _run_git(["cat-file", "blob", f"HEAD:{path}"], clone_dir(), text=False)
        except RuntimeError:
            return None
    data = proc.stdout
    if proc.returncode != 0 or not data or len(data) > MAX_FONT or data[:4] != b"wOF2":
        return None
    cache.mkdir(exist_ok=True)
    tmp = cached.with_suffix(".part")
    tmp.write_bytes(data)
    tmp.replace(cached)
    return data


def preview_path(slug: str) -> Path | None:
    p = find(slug)
    if not p:
        return None
    f = _inside(clone_dir() / p["source"]["subdirectory"] / "branding" / "preview.png")
    return f if f and f.is_file() else None


def prepare(slugs: list[str]) -> dict[str, str]:
    """Download the folders for *slugs*; return slug -> absolute folder path."""
    found = [find(s) for s in slugs]
    if any(f is None for f in found):
        raise ValueError("unknown theme")
    subs = sorted({f["source"]["subdirectory"] for f in found})  # type: ignore[index]
    with _lock:
        known = {p.strip("/") for p in _extra_patterns()}
        new = [s for s in subs if s not in known]
        # Trust the files, not the list: a folder can be listed yet missing (the sparse set was
        # reset by hand or by an older build), so re-apply the set whenever one is not here.
        missing = [s for s in subs if not (clone_dir() / s / "variables.json").is_file()]
        if new:
            f = _extra_patterns_file()
            f.write_text(json.dumps(sorted(known | set(new)), indent=1))
        if new or missing:
            _set_sparse(clone_dir())
    out = {}
    for p in found:
        d = _inside(clone_dir() / p["source"]["subdirectory"])  # type: ignore[index]
        if not d or not (d / "theme.json").is_file():
            raise RuntimeError(f"{p['slug']}: theme folder did not download")  # type: ignore[index]
        out[p["slug"]] = str(d)  # type: ignore[index]
    return out
