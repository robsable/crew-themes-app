#!/usr/bin/env python3
"""Use a gallery theme's font in your theme, with its license.

    python3 -I add_font.py <theme folder> <gallery theme slug> sans|mono
    python3 -I add_font.py --license <theme folder>   # rewrite LICENSE.txt for the fonts theme.json lists
    python3 -I add_font.py --list                     # every gallery theme and its text and code fonts

Copies that theme's font files for the role (sans = text, mono = code) into styles/fonts/, puts
their entries in theme.json (replacing the fonts you had for that role), and rewrites LICENSE.txt at
the top of your theme (Kiro Crew needs it there) so it names exactly the fonts theme.json lists: each
font with its files and its own copyright lines, then the SIL Open Font License text once. A font you
replaced leaves the file with its notices. The fonts come from the Crew Themes app's copy of the
gallery (~/.kiro/crew/apps/crew-themes/data/gallery), so they are fonts the gallery already checked:
open licenses only. At most 6 font faces in all.

--license cleans up a LICENSE.txt an older add_font.py wrote by pasting whole gallery license files
(they named the donor theme's other fonts too, and carried the license text twice).
"""
import json
import re
import subprocess  # nosec B404: runs only git on the app's own gallery clone, with a fixed argument list
import sys
from pathlib import Path

GALLERY = Path.home() / ".kiro" / "crew" / "apps" / "crew-themes" / "data" / "gallery"
FILE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*\.(woff2|ttf)$")
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

# The gallery's license layout: a "Fonts" list ("  - Family  (styles/fonts/a.woff2, ...)"), then
# "Copyright notices:" lines, then the OFL text. Copyright lines do not always name their font
# ("IBM Corp.", "Adobe", "The Mozilla Corporation"), so a line goes with a font by a word of its name.
FONT_LINE = re.compile(r"^\s*-\s+(?P<family>[^(]+?)\s+\((?P<files>[^)]*)\)\s*$")
OFL_START = "This Font Software is licensed under the SIL Open Font License"
OFL_END = "OTHER DEALINGS IN THE FONT SOFTWARE."
GENERIC = {"mono", "sans", "serif", "code", "pro", "display", "text", "slab", "one", "new", "libre", "the"}
NOTICE = re.compile(r"^copyright\s+(?:©|\(c\)|\d)", re.I)
LEGACY_HEAD = re.compile(r"^(?P<family>.+?) \((?:sans|mono) font, from the .+ gallery theme\):\s*$")


def blob(path):
    r = subprocess.run(["git", "-C", str(GALLERY), "cat-file", "blob", f"HEAD:{path}"],  # nosec B603 B607
                       capture_output=True, timeout=120, check=False)
    return r.stdout if r.returncode == 0 else None


def packs():
    return json.loads((GALLERY / "theme-index.json").read_text(encoding="utf-8"))["packs"]


def donor(slug):
    p = next((p for p in packs() if p["slug"] == slug), None)
    if not p:
        sys.exit(f"no gallery theme {slug!r}; see --list")
    sub = p["source"]["subdirectory"]
    raw = blob(f"{sub}/theme.json")
    return sub, json.loads(raw) if raw else {}


# ---- the license file ------------------------------------------------------------------------

def _norm(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


def _owns(family, line):
    """True when a copyright line names this font, by its whole name or a word of it ("Plex", "Red")."""
    n = _norm(line)
    words = [w for w in re.findall(r"[a-z0-9]+", family.lower()) if len(w) >= 3 and w not in GENERIC]
    return _norm(family) in n or any(w in n for w in words)


def _copyrights(text):
    """Copyright notices ("Copyright 2014 ...", "Copyright © ...", "Copyright (c) ..."), read only
    before the license text, whose own lines start with "Copyright Holder"."""
    head = text.split(OFL_START, 1)[0]
    return [ln.strip() for ln in head.splitlines() if NOTICE.match(ln.strip())]


def listed_families(text):
    """The font families a gallery-style license lists under its "Fonts" heading."""
    return [m.group("family").strip() for m in map(FONT_LINE.match, text.splitlines()) if m]


def notices_for(text, family, others):
    """The copyright lines in a license text that belong to one font.

    A line stays unless it clearly names one of the other fonts and not this one, so a line that
    names neither (a foundry such as "The Mozilla Corporation") stays with the font. If nothing is
    left, every line stays: a notice too many is better than a missing one.
    """
    lines = _copyrights(text)
    keep = [ln for ln in lines
            if _owns(family, ln) or not any(_owns(o, ln) for o in others if _norm(o) != _norm(family))]
    return keep or lines


def ofl_text(text):
    """The SIL OFL 1.1 text (its short intro through the disclaimer), or None."""
    start, end = text.find(OFL_START), text.find(OFL_END)
    if start < 0 or end < start:
        return None
    return text[start:end + len(OFL_END)].rstrip() + "\n"


def read_notices(text):
    """{family: [copyright lines]} from a LICENSE.txt this script wrote, old style or new.

    New style: each "  - Family  (files)" line is followed by its "    Copyright ..." lines.
    Old style: whole gallery license files pasted one after another, each under a
    "Family (sans font, from the X gallery theme):" line; that block's own font list says which of
    its copyright lines belong to the font that was taken.
    """
    out = {}
    current = None
    for ln in text.splitlines():
        m = FONT_LINE.match(ln)
        if m:
            current = m.group("family").strip()
            continue
        if current and ln.startswith("    ") and NOTICE.match(ln.strip()):
            out.setdefault(current, []).append(ln.strip())
        elif ln.strip():
            current = None
    if out:
        return out
    for block in re.split(r"\n---\n", text):
        first = block.lstrip("\n").splitlines()[:1]
        m = LEGACY_HEAD.match(first[0]) if first else None
        if m:
            fam = m.group("family").strip()
            out[fam] = notices_for(block, fam, listed_families(block))
    return out


def render_license(name, fonts, notices, ofl):
    """The whole LICENSE.txt: the fonts theme.json lists, their notices, the OFL text once."""
    order, files = [], {}
    for f in fonts:
        fam = f["family"]
        if fam not in files:
            order.append(fam)
            files[fam] = []
        path = f"styles/fonts/{f['file']}"
        if path not in files[fam]:
            files[fam].append(path)
    width = max(len(fam) for fam in order)
    lines = [f"{name} theme pack — licenses", "", "Fonts (all SIL Open Font License 1.1):"]
    for fam in order:
        lines.append(f"  - {fam.ljust(width)}  ({', '.join(files[fam])})")
        lines += [f"    {c}" for c in notices.get(fam, [])]
    lines += [
        "",
        "The ghost character is the Kiro Crew mark, used here to theme Kiro Crew.",
        "Colors, art, scenes and text in this pack: Apache License, Version 2.0",
        "(http://www.apache.org/licenses/LICENSE-2.0). Fonts: SIL OFL 1.1, below.",
        "",
        "-" * 74,
        "",
    ]
    return "\n".join(lines) + "\n" + ofl


def write_license(dest, manifest, notices, ofl):
    fonts = [f for f in manifest.get("fonts", []) if isinstance(f, dict) and f.get("family") and f.get("file")]
    missing = sorted({f["family"] for f in fonts} - {k for k, v in notices.items() if v})
    if missing:
        sys.exit(f"no copyright notice found for {', '.join(missing)}: add that font again with add_font.py")
    if not ofl:
        sys.exit("could not find the SIL Open Font License text to put in LICENSE.txt")
    keep = {f["family"]: notices[f["family"]] for f in fonts}
    (dest / "LICENSE.txt").write_text(render_license(manifest.get("name", dest.name), fonts, keep, ofl),
                                      encoding="utf-8")


def relicense(dest):
    m = json.loads((dest / "theme.json").read_text(encoding="utf-8"))
    f = dest / "LICENSE.txt"
    old = f.read_text(encoding="utf-8") if f.is_file() else ""
    if not m.get("fonts"):
        sys.exit("theme.json lists no fonts, so the theme needs no font license")
    write_license(dest, m, read_notices(old), ofl_text(old))
    print(f"LICENSE.txt: {', '.join(dict.fromkeys(x['family'] for x in m['fonts']))}")


# ---- main ------------------------------------------------------------------------------------

def main(argv):
    if len(argv) == 2 and argv[0] == "--license":
        relicense(Path(argv[1]).expanduser().resolve())
        return
    if not GALLERY.is_dir():
        sys.exit("the Crew Themes gallery is not on this computer yet: open the Crew Themes app once, then try again")
    if argv == ["--list"]:
        for p in sorted(packs(), key=lambda p: p["slug"]):
            _, m = donor(p["slug"])
            fam = lambda r: next((f["family"] for f in m.get("fonts", []) if f.get("role", "sans") == r), "-")
            print(f"{p['slug']:28} text: {fam('sans'):24} code: {fam('mono')}")
        return
    if len(argv) != 3 or argv[2] not in ("sans", "mono") or not SLUG.fullmatch(argv[1]):
        sys.exit(__doc__)
    dest, slug, role = Path(argv[0]).expanduser().resolve(), argv[1], argv[2]
    m = json.loads((dest / "theme.json").read_text(encoding="utf-8"))
    sub, d = donor(slug)
    faces = [f for f in d.get("fonts", []) if f.get("role", "sans") == role and FILE.fullmatch(f.get("file", ""))]
    if not faces:
        sys.exit(f"{slug} has no {role} font")
    keep = [f for f in m.get("fonts", []) if f.get("role", "sans") != role]
    if len(keep) + len(faces) > 6:
        sys.exit(f"that makes {len(keep) + len(faces)} font faces; Kiro Crew takes at most 6")
    lic = blob(f"{sub}/LICENSE.txt")
    if not lic:
        sys.exit(f"could not read {slug}'s LICENSE.txt from the gallery")
    lic = lic.decode("utf-8")
    family = faces[0]["family"]
    lic_file = dest / "LICENSE.txt"
    old = lic_file.read_text(encoding="utf-8") if lic_file.is_file() else ""
    notices = read_notices(old)
    donor_fams = list(dict.fromkeys([f.get("family", "") for f in d.get("fonts", [])] + listed_families(lic)))
    notices[family] = notices_for(lic, family, donor_fams)
    # Check the license can be written before anything in the theme changes.
    m["fonts"] = keep + [{k: f[k] for k in ("family", "file", "weight", "role") if k in f} | {"role": role} for f in faces]
    ofl = ofl_text(lic) or ofl_text(old)
    if not ofl:
        sys.exit(f"{slug}'s LICENSE.txt has no SIL Open Font License text")
    if any(not notices.get(f["family"]) for f in m["fonts"]):
        missing = sorted({f["family"] for f in m["fonts"] if not notices.get(f["family"])})
        sys.exit(f"no copyright notice found for {', '.join(missing)}: add that font again with add_font.py")
    (dest / "styles" / "fonts").mkdir(parents=True, exist_ok=True)
    for name in sorted({f["file"] for f in faces}):
        data = blob(f"{sub}/styles/fonts/{name}")
        if not data:
            sys.exit(f"could not read {name} from the gallery")
        (dest / "styles" / "fonts" / name).write_bytes(data)
    m["level"] = max(int(m.get("level", 0)), 1)
    (dest / "theme.json").write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    write_license(dest, m, notices, ofl)
    used = {f["file"] for f in m["fonts"]}
    for gone in (dest / "styles" / "fonts").glob("*"):
        if gone.name not in used:
            gone.unlink()   # a font no longer named in theme.json would only take room
    print(f"{role}: {family} ({len(faces)} faces) from {slug}")


if __name__ == "__main__":
    main(sys.argv[1:])
