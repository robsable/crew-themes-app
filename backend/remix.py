"""Remix, export and fonts for Crew Themes.

A remix copies a gallery theme's folder into ``data/remixes/<slug>/``, recolors its
``variables.json`` from four anchor colors per mode (background, card, accent, text),
optionally takes fonts from other gallery themes, and gives it a new name and slug with
``basedOn`` credit. The page then installs that folder through the gateway's own
``/api/themes/install``, so the gateway's validator checks every remix exactly like any
other theme. Art (branding, loader, overlays) is copied unchanged.

Export zips a theme's source folder (a remix, else the gallery copy, else the installed
copy) with only theme files in it.
"""

from __future__ import annotations

import colorsys
import io
import json
import re
import shutil
import threading
import zipfile
from pathlib import Path
from typing import Any

from . import builtins, gallery, licenses, safecopy

HEX = re.compile(r"^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$")
RGBA = re.compile(r"^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$")
ANCHORS = ("bg", "card", "accent", "text")
ANCHOR_VAR = {"bg": "--bg", "card": "--card", "accent": "--accent", "text": "--text"}
# Which variables follow which anchor. Anything else follows an anchor only when its
# color is that anchor's color (say a theme whose --ok is its accent); semantic colors
# (warn, danger, info, json, diff) otherwise keep the original's look.
FOLLOWS = {
    "bg": ["--bg", "--bg-accent", "--panel", "--chrome", "--term-bg"],
    "card": ["--card", "--bg-elevated", "--bg-hover", "--panel-strong", "--border", "--border-strong", "--border-hover", "--card-hl"],
    "accent": ["--accent", "--accent-hover", "--accent-subtle", "--accent-glow", "--ring", "--term-cursor", "--term-selection"],
    "text": ["--text", "--text-strong", "--card-fg", "--muted", "--muted-strong", "--diff-meta-text", "--term-fg"],
}
KEEP_PARTS = {"loader": ["loader"], "overlays": ["overlays", "topbar"], "audio": ["audio"]}
MAX_CREW = 48
COPY_TOP = ("theme.json", "variables.json", "readme.md", "LICENSE.txt", "LICENSE.md", "LICENSE", "persona.md")
COPY_DIRS = ("styles", "branding", "loader", "overlays", "topbar", "audio")
MAX_FACES = 6
_lock = threading.Lock()


class RemixError(ValueError):
    pass


# ---------------------------------------------------------------------------
# Colors
# ---------------------------------------------------------------------------
def parse(value: str) -> tuple[float, float, float, float | None, str] | None:
    """(r, g, b, alpha, kind) in 0..1, or None for anything that is not a plain color."""
    v = str(value).strip()
    m = HEX.match(v)
    if m:
        n = m.group(1)
        a = int(m.group(2), 16) / 255 if m.group(2) else None
        return int(n[0:2], 16) / 255, int(n[2:4], 16) / 255, int(n[4:6], 16) / 255, a, "hex"
    m = RGBA.match(v)
    if m:
        a = float(m.group(4)) if m.group(4) is not None else None
        return int(m.group(1)) / 255, int(m.group(2)) / 255, int(m.group(3)) / 255, a, "rgba"
    return None


def fmt(r: float, g: float, b: float, a: float | None, kind: str) -> str:
    R, G, B = (max(0, min(255, round(x * 255))) for x in (r, g, b))
    if kind == "rgba":
        return f"rgba({R},{G},{B},{a:g})" if a is not None else f"rgb({R},{G},{B})"
    return f"#{R:02X}{G:02X}{B:02X}" + (f"{max(0, min(255, round(a * 255))):02X}" if a is not None else "")


def _shift(value: str, old: tuple, new: tuple) -> str:
    """Move *value* by the HLS step that takes anchor *old* to anchor *new*."""
    p = parse(value)
    if not p:
        return value
    r, g, b, a, kind = p
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    oh, ol, os_ = colorsys.rgb_to_hls(*old[:3])
    nh, nl, ns = colorsys.rgb_to_hls(*new[:3])
    h = (h + (nh - oh)) % 1.0
    l = max(0.0, min(1.0, l + (nl - ol)))
    s = max(0.0, min(1.0, s * (ns / os_) if os_ > 0.04 else ns))
    return fmt(*colorsys.hls_to_rgb(h, l, s), a, kind)


def _lum(c: tuple) -> float:
    def ch(x: float) -> float:
        return x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4
    return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2])


def contrast(a: tuple, b: tuple) -> float:
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def recolor(palette: dict[str, str], anchors: dict[str, str]) -> dict[str, str]:
    """One mode's 61 variables, moved to the new anchors."""
    old = {k: parse(palette.get(ANCHOR_VAR[k], "")) for k in ANCHORS}
    new = {}
    for k in ANCHORS:
        p = parse(anchors.get(k, "")) if anchors.get(k) else None
        if p and p[4] == "hex" and p[3] is None:
            new[k] = p
    if not new:
        return dict(palette)
    owner = {v: k for k, vs in FOLLOWS.items() for v in vs}
    out = {}
    for name, value in palette.items():
        k = owner.get(name)
        if k is None and not name.startswith(("--diff-", "--json-", "--shadow")):  # a semantic color that is an anchor follows it
            p = parse(value)
            k = next((a for a in ANCHORS if p and old[a] and all(abs(p[i] - old[a][i]) < 0.01 for i in range(3))), None)
        if k in new and old.get(k):
            out[name] = _shift(value, old[k], new[k])
        else:
            out[name] = value
    # Text on the accent must stay readable: pick black or white, whichever reads better.
    if "accent" in new and "--accent-fg" in out:
        acc = new["accent"]
        out["--accent-fg"] = "#000000" if contrast(acc, (0, 0, 0)) >= contrast(acc, (1, 1, 1)) else "#FFFFFF"
    return out


# ---------------------------------------------------------------------------
# Files
# ---------------------------------------------------------------------------
def remixes_dir() -> Path:
    d = gallery.data_dir() / "remixes"
    d.mkdir(parents=True, exist_ok=True)
    return d


def slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s[:48].strip("-")


def _gallery_folder(slug: str) -> Path:
    paths = gallery.prepare([slug])           # downloads the folder if it is not here yet
    return Path(paths[slug])


# A remix can start from a gallery theme or a Community theme (a Community remix counts too:
# its folder is built over its own base, as for an install).
def _find_base(slug: str) -> dict[str, Any] | None:
    from . import community
    return gallery.find(slug) or community.find(slug)


def _base_folder(slug: str) -> Path:
    if gallery.find(slug):
        return _gallery_folder(slug)
    from . import community
    return Path(community.prepare([slug])[slug])


def _base_variables(slug: str) -> dict[str, Any]:
    """The base's variables.json, read in place (the palette call runs on every color change)."""
    if gallery.find(slug):
        return json.loads((_gallery_folder(slug) / "variables.json").read_text(encoding="utf-8"))
    from . import community
    d = community._theme_dir(slug)
    for f in ((d / "variables.json", d / "styles" / "variables.json") if d else ()):
        if f.is_file():
            return json.loads(f.read_text(encoding="utf-8"))
    raise RemixError("that theme has no colors to start from")


def _copy_pack(src: Path, dst: Path, keep: dict[str, bool]) -> None:
    dst.mkdir(parents=True)
    for name in COPY_TOP:
        safecopy.copy_file(src / name, dst / name, src)
    skip = {d for part, dirs in KEEP_PARTS.items() if not keep.get(part, True) for d in dirs}
    for d in COPY_DIRS:
        if d in skip or not (src / d).is_dir() or (src / d).is_symlink():
            continue
        safecopy.copy_tree(src / d, dst / d)


def retarget_css(folder: Path, base: str, slug: str) -> bool:
    """Point overrides.css's [data-theme="custom-<base>-dark|light"] prefixes at the remix's own slug.

    Kiro Crew names the page custom-<slug>-<mode>, so a rule still naming the base never matches.
    Returns True when the file changed."""
    css = folder / "styles" / "overrides.css"
    if not css.is_file() or base == slug:
        return False
    old = css.read_text(encoding="utf-8")
    new = re.sub(r"""(\[data-theme=["'])custom-""" + re.escape(base) + r"""-(dark|light)(["']\])""",
                 lambda m: f"{m.group(1)}custom-{slug}-{m.group(2)}{m.group(3)}", old)
    if new == old:
        return False
    css.write_text(new, encoding="utf-8")
    return True


def _faces_from(donor: Path, role: str) -> list[dict[str, Any]]:
    meta = json.loads((donor / "theme.json").read_text(encoding="utf-8"))
    return [dict(f) for f in meta.get("fonts", []) if (f.get("role") or "sans") == role]


def _font_index() -> dict[tuple[str, str], tuple[str, str]]:
    """(role, family) -> (theme slug, the file closest to regular weight) for every gallery font."""
    out: dict[tuple[str, str], tuple[str, str, int]] = {}
    for p in gallery.packs():
        try:
            meta = json.loads((gallery.clone_dir() / p["source"]["subdirectory"] / "theme.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for f in meta.get("fonts", []):
            key = ((f.get("role") or "sans"), str(f.get("family", ""))[:40])
            file = str(f.get("file", ""))
            if not key[1] or not gallery.FONT_FILE.fullmatch(file):
                continue
            try:
                off = abs(int(f.get("weight", 400)) - 400)
            except (TypeError, ValueError):
                off = 999
            have = out.get(key)
            if have is None or (have[0] == p["slug"] and off < have[2]):
                out[key] = (p["slug"], file, off)
    return {k: (s, f) for k, (s, f, _) in out.items()}


def font_pairs() -> list[dict[str, Any]]:
    """Every distinct text and code font in the gallery, with a theme that ships it."""
    return sorted(({"role": r, "family": fam, "from": s} for (r, fam), (s, _f) in _font_index().items()),
                  key=lambda x: (x["role"], x["family"].lower()))


def font_sample(role: str, family: str) -> bytes | None:
    """The regular-weight woff2 for one gallery font, so the picker can draw its name in it."""
    hit = _font_index().get((role, family))
    return gallery.font_blob(*hit) if hit else None


MAX_VAR_VALUE = 64


def _overrides(body: dict[str, Any], mode: str, known: dict[str, str]) -> dict[str, str]:
    """Advanced colors: single variables set by hand. Only names the theme has, only plain colors."""
    raw = (body.get("vars") or {}).get(mode) or {}
    if not isinstance(raw, dict):
        return {}
    out = {}
    for name, value in raw.items():
        v = str(value).strip()
        if name in known and len(v) <= MAX_VAR_VALUE and parse(v) and parse(known[name]):
            out[name] = v
    return out


def _builtin_variables(body: dict[str, Any]) -> dict[str, dict[str, str]]:
    """A built-in base's colors, as the page read them from the dashboard (``body["builtin"]``)."""
    try:
        return builtins.variables((body.get("builtin") or {}).get("variables"), parse)
    except ValueError as exc:
        raise RemixError(str(exc)) from exc


def palette(body: dict[str, Any]) -> dict[str, dict[str, str]]:
    """Every color of *base* after the four anchors move, per mode, for the Advanced colors list."""
    base = str(body.get("base", ""))
    if builtins.is_key(base):
        variables = _builtin_variables(body)
    elif not _find_base(base):
        raise RemixError("pick a theme from the gallery or Community to remix")
    else:
        variables = _base_variables(base)
    out = {}
    for mode in ("dark", "light"):
        anchors = (body.get("colors") or {}).get(mode) or {}
        v = variables.get(mode) or {}
        moved = recolor(v, {k: str(x) for k, x in anchors.items() if k in ANCHORS}) if isinstance(anchors, dict) else dict(v)
        out[mode] = {k: x for k, x in moved.items() if parse(x)}   # colors only: shadows are not edited here
    return out


def _next_version(slug: str, mine: bool) -> str:
    """The version a save writes: a new remix is 1.0.0; a saved one keeps its version, and one
    whose version is already in Community (shared by this person) moves to the next x.y.(z+1)."""
    if not mine:
        return "1.0.0"
    try:
        old = str(json.loads((remixes_dir() / slug / "theme.json").read_text(encoding="utf-8")).get("version", ""))
    except (OSError, ValueError):
        return "1.0.0"
    parts = old.split(".")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        return "1.0.0"
    from . import community
    pub = community.find(slug) if slug in community.shared() else None
    if pub is not None and str(pub.get("version", "")) == old:
        return f"{parts[0]}.{parts[1]}.{int(parts[2]) + 1}"
    return old


def build(body: dict[str, Any]) -> dict[str, Any]:
    """Make (or remake) a remix folder from *body*; return its slug, folder and contrast."""
    base = str(body.get("base", ""))
    builtin = builtins.is_key(base)
    base_pack = {"name": builtins.name_of(base), "version": ""} if builtin else _find_base(base)
    if not base_pack:
        raise RemixError("pick a theme from the gallery or Community to remix")
    name = " ".join(str(body.get("name", "")).split())[:48]
    slug = slugify(name)
    if len(name) < 2 or not gallery.SLUG.fullmatch(slug or ""):
        raise RemixError("give the remix a name of 2 to 48 letters or numbers")
    installed = (gallery.crew_home() / "themes" / slug).exists()
    mine = (remixes_dir() / slug).is_dir()
    # A gallery theme's name is always taken. A Community theme's name is too, unless it is this
    # person's own remix that they shared (data/shared.json): saving it again makes its next version.
    from . import community
    taken_by_gallery = gallery.find(slug) is not None or (
        community.find(slug) is not None and not (mine and slug in community.shared()))
    if taken_by_gallery or (installed and not mine):
        raise RemixError(f"'{name}' is already a theme name here; pick another")
    version = _next_version(slug, mine)
    keep ={k: bool((body.get("keep") or {}).get(k, True)) for k in KEEP_PARTS}
    fonts = body.get("fonts") or {}
    # The crew name in the sidebar: printable text only, one line, or "<NAME> CREW" when blank.
    crew = " ".join("".join(ch for ch in str(body.get("crewName", "") or "") if ch.isprintable()).split())[:MAX_CREW]
    crew = crew or f"{name.upper()} CREW"[:MAX_CREW]
    with _lock:
        stage = remixes_dir() / f".{slug}.new"
        if stage.exists():
            shutil.rmtree(stage)
        if builtin:
            # A built-in has no folder: start from its colors only (level 1, so the crew name shows).
            stage.mkdir(parents=True)
            (stage / "theme.json").write_text(json.dumps({"slug": slug, "name": name, "emoji": builtins.BY_ID[base[len(builtins.PREFIX):]][1],
                                                          "level": 1, "formatVersion": 1, "version": "1.0.0"}) + "\n", encoding="utf-8")
            (stage / "variables.json").write_text(json.dumps(_builtin_variables(body)) + "\n", encoding="utf-8")
        else:
            _copy_pack(_base_folder(base), stage, keep)
        meta = json.loads((stage / "theme.json").read_text(encoding="utf-8"))
        # Colors
        variables = json.loads((stage / "variables.json").read_text(encoding="utf-8"))
        for mode in ("dark", "light"):
            anchors = (body.get("colors") or {}).get(mode) or {}
            if isinstance(anchors, dict) and mode in variables:
                variables[mode] = recolor(variables[mode], {k: str(v) for k, v in anchors.items() if k in ANCHORS})
            if mode in variables:   # Advanced colors set by hand win over what follows the anchors
                variables[mode].update(_overrides(body, mode, variables[mode]))
        (stage / "variables.json").write_text(json.dumps(variables, indent=2) + "\n", encoding="utf-8")
        # Fonts from other gallery themes, with their license text
        license_extra = []
        faces = list(meta.get("fonts", []))
        for role in ("sans", "mono"):
            donor = str(fonts.get(role, "") or "")
            if not donor or donor == base:
                continue
            if not gallery.find(donor):
                raise RemixError("that font is not in the gallery")
            dpath = _gallery_folder(donor)
            new_faces = _faces_from(dpath, role)
            if not new_faces:
                continue
            for f in [f for f in faces if (f.get("role") or "sans") == role]:
                if not any(g.get("file") == f.get("file") for g in faces if (g.get("role") or "sans") != role):
                    (stage / "styles" / "fonts" / str(f.get("file", ""))).unlink(missing_ok=True)
            faces = [f for f in faces if (f.get("role") or "sans") != role] + new_faces
            (stage / "styles" / "fonts").mkdir(parents=True, exist_ok=True)
            for f in new_faces:
                fn = Path(str(f.get("file", ""))).name
                if fn:
                    safecopy.copy_file(dpath / "styles" / "fonts" / fn, stage / "styles" / "fonts" / fn, dpath)
            if (dpath / "LICENSE.txt").is_file():
                license_extra.append((f"\n\n---\n{role.title()} font taken from the {gallery.find(donor)['name']} theme:\n\n",
                                      (dpath / "LICENSE.txt").read_text(encoding="utf-8")))
        if len(faces) > MAX_FACES:
            raise RemixError(f"those fonts need {len(faces)} font files; a theme can have at most {MAX_FACES}. Pick a different font.")
        meta["fonts"] = faces
        # Name, credit, parts left out
        meta.update(slug=slug, name=name, version=version,
                    basedOn={"slug": base, "name": base_pack.get("name", base), "version": base_pack.get("version", "")})
        meta.setdefault("branding", {})["botName"] = crew
        if not keep["overlays"]:
            meta.pop("overlays", None)
            meta.pop("topbar", None)
        if not keep["audio"]:
            meta.pop("audio", None)
        if not keep["loader"]:
            meta.pop("loaderIcons", None)
        if meta.get("level", 0) == 2 and not any(k in meta for k in ("overlays", "topbar", "audio", "persona")) and not (stage / "persona.md").exists():
            meta["level"] = 1
        (stage / "theme.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        lic = stage / "LICENSE.txt"
        if builtin and license_extra:   # no license of its own: only the fonts it took need one
            text = licenses.remix_license(name, faces, [t for _, t in license_extra])
            lic.write_text(text or "".join(h + t for h, t in license_extra).lstrip(), encoding="utf-8")
        elif lic.is_file() and license_extra:
            # Name exactly the fonts the remix ships: a swapped-out font must leave the license too.
            base_text = lic.read_text(encoding="utf-8")
            fresh = licenses.remix_license(name, faces, [t for _, t in license_extra] + [base_text])
            lic.write_text(fresh or base_text + "".join(h + t for h, t in license_extra), encoding="utf-8")
        (stage / "readme.md").write_text(f"# {name}\n\nA remix of {base_pack.get('name', base)}.\n", encoding="utf-8")
        retarget_css(stage, base, slug)
        final = remixes_dir() / slug
        if final.exists():
            shutil.rmtree(final)
        stage.rename(final)
        # What it was made from, so Remixes can reopen it for editing. Kept outside the theme
        # folder, so the installed theme holds only theme files.
        recipe = {"base": base, "name": name, "crewName": crew, "fonts": {r: str(fonts.get(r, "") or "") for r in ("sans", "mono")}, "keep": keep,
                  "colors": {m: {k: str(v) for k, v in ((body.get("colors") or {}).get(m) or {}).items() if k in ANCHORS}
                             for m in ("dark", "light")},
                  "vars": {m: _overrides(body, m, variables.get(m, {})) for m in ("dark", "light")}}
        _recipe_file(slug).write_text(json.dumps(recipe, indent=2) + "\n", encoding="utf-8")
    checks = {}
    for mode in ("dark", "light"):
        v = variables.get(mode, {})
        c = {k: parse(v.get(n, "")) for k, n in (("text", "--text"), ("card", "--card"), ("accent", "--accent"), ("bg", "--bg"), ("afg", "--accent-fg"))}
        if all(c.values()):
            checks[mode] = {"text_on_card": round(contrast(c["text"], c["card"]), 1),
                            "accent_on_bg": round(contrast(c["accent"], c["bg"]), 1),
                            "button_text": round(contrast(c["afg"], c["accent"]), 1)}
    return {"slug": slug, "name": name, "path": str(final), "checks": checks}


def _recipe_file(slug: str) -> Path:
    d = remixes_dir() / ".recipes"
    d.mkdir(exist_ok=True)
    return d / f"{slug}.json"


def list_remixes() -> list[dict[str, Any]]:
    """Every remix made here, newest first: name, base, its four colors per mode, and its recipe."""
    out = []
    for d in remixes_dir().iterdir():
        if d.name.startswith(".") or d.is_symlink() or not (d / "theme.json").is_file():
            continue
        try:
            m = json.loads((d / "theme.json").read_text(encoding="utf-8"))
            v = json.loads((d / "variables.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        palette = {mode: [str((v.get(mode) or {}).get(ANCHOR_VAR[k], "")) for k in ANCHORS] for mode in ("dark", "light")}
        base = (m.get("basedOn") or {}).get("slug") if isinstance(m.get("basedOn"), dict) else None
        if isinstance(base, str) and gallery.SLUG.fullmatch(base):
            retarget_css(d, base, d.name)   # remixes made before 1.1.0 kept their base's light-mode rules
        try:
            recipe = json.loads(_recipe_file(d.name).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            recipe = None   # made before 0.8.0: it can still be used, exported and deleted
        out.append({"slug": d.name, "name": m.get("name", d.name), "basedOn": m.get("basedOn", {}),
                    "palette": palette, "saved_at": int(d.stat().st_mtime), "path": str(d), "recipe": recipe})
    return sorted(out, key=lambda r: -r["saved_at"])


def logo_path(slug: str) -> Path | None:
    """A remix's own logo (its copy of the base's), or None. Links are not followed."""
    if not gallery.SLUG.fullmatch(slug or ""):
        return None
    d = remixes_dir() / slug
    f = d / "branding" / "logo.svg"
    return f if not safecopy.linked(f, remixes_dir()) and f.is_file() else None


def delete_remix(slug: str) -> bool:
    """Delete a remix folder and its recipe. The page removes the installed copy itself first."""
    if not gallery.SLUG.fullmatch(slug or ""):
        return False
    d = remixes_dir() / slug
    _recipe_file(slug).unlink(missing_ok=True)
    if d.is_dir() and not d.is_symlink():
        shutil.rmtree(d)
        return True
    return False


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------
def _export_source(slug: str) -> Path | None:
    if not gallery.SLUG.fullmatch(slug or ""):
        return None
    for d in (remixes_dir() / slug,):
        if d.is_dir():
            return d
    if gallery.find(slug):
        return _gallery_folder(slug)
    from . import community
    if community.find(slug):
        return Path(community.prepare([slug])[slug])
    d = gallery.crew_home() / "themes" / slug
    return d if d.is_dir() and not d.is_symlink() and (d / "theme.json").is_file() else None


def export_zip(slug: str) -> bytes | None:
    src = _export_source(slug)
    if src is None:
        return None
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name in COPY_TOP:
            if (src / name).is_file() and not (src / name).is_symlink():
                z.write(src / name, f"{slug}/{name}")
        for d in COPY_DIRS:
            root = src / d
            if not root.is_dir() or root.is_symlink():
                continue
            for f in sorted(root.rglob("*")):
                if f.is_file() and not safecopy.linked(f, src) and not any(p.startswith(".") for p in f.relative_to(src).parts):
                    z.write(f, f"{slug}/{f.relative_to(src).as_posix()}")
    return buf.getvalue()
