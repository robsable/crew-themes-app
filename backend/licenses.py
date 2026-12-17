"""Font license text for a remix that takes fonts from other gallery themes.

A gallery LICENSE.txt lists its fonts ("  - Family  (styles/fonts/a.woff2)"), then copyright lines,
then the SIL OFL text. A remix that swaps a font must name exactly the fonts it ships (the Community
registry's `fonts` check refuses a license that names a file the theme does not ship), so the remix's
license is written fresh from the fonts its theme.json lists: each with its own copyright lines, then
the OFL text once. Same layout and rules as crew-themes-make's add_font.py.
"""

from __future__ import annotations

import re

FONT_LINE = re.compile(r"^\s*-\s+(?P<family>[^(]+?)\s+\((?P<files>[^)]*)\)\s*$")
OFL_START = "This Font Software is licensed under the SIL Open Font License"
OFL_END = "OTHER DEALINGS IN THE FONT SOFTWARE."
GENERIC = {"mono", "sans", "serif", "code", "pro", "display", "text", "slab", "one", "new", "libre", "the"}
NOTICE = re.compile(r"^copyright\s+(?:©|\(c\)|\d)", re.I)


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def _owns(family: str, line: str) -> bool:
    n = _norm(line)
    words = [w for w in re.findall(r"[a-z0-9]+", family.lower()) if len(w) >= 3 and w not in GENERIC]
    return _norm(family) in n or any(w in n for w in words)


def listed_families(text: str) -> list[str]:
    return [m.group("family").strip() for m in map(FONT_LINE.match, text.splitlines()) if m]


def notices_for(text: str, family: str, others: list[str]) -> list[str]:
    """Copyright lines of one font: a line stays unless it names another listed font and not this one."""
    head = text.split(OFL_START, 1)[0]
    lines = [ln.strip() for ln in head.splitlines() if NOTICE.match(ln.strip())]
    keep = [ln for ln in lines
            if _owns(family, ln) or not any(_owns(o, ln) for o in others if _norm(o) != _norm(family))]
    return keep or lines


def ofl_text(text: str) -> str | None:
    start, end = text.find(OFL_START), text.find(OFL_END)
    if start < 0 or end < start:
        return None
    return text[start:end + len(OFL_END)].rstrip() + "\n"


def remix_license(name: str, fonts: list[dict], sources: list[str]) -> str | None:
    """LICENSE.txt naming exactly `fonts`, with notices taken from the `sources` license texts.

    None when a font's notices or the OFL text cannot be found, so the caller keeps the old text.
    """
    fonts = [f for f in fonts if isinstance(f, dict) and f.get("family") and f.get("file")]
    if not fonts:
        return None
    notices: dict[str, list[str]] = {}
    ofl = None
    for text in sources:
        fams = listed_families(text)
        ofl = ofl or ofl_text(text)
        for f in fonts:
            fam = f["family"]
            if fam not in notices and any(_norm(fam) == _norm(x) for x in fams):
                found = notices_for(text, fam, fams)
                if found:
                    notices[fam] = found
    order: list[str] = []
    files: dict[str, list[str]] = {}
    for f in fonts:
        fam = f["family"]
        if fam not in files:
            order.append(fam)
            files[fam] = []
        path = f"styles/fonts/{f['file']}"
        if path not in files[fam]:
            files[fam].append(path)
    if not ofl or any(fam not in notices for fam in order):
        return None
    width = max(len(fam) for fam in order)
    lines = [f"{name} theme pack — licenses", "", "Fonts (all SIL Open Font License 1.1):"]
    for fam in order:
        lines.append(f"  - {fam.ljust(width)}  ({', '.join(files[fam])})")
        lines += [f"    {c}" for c in notices[fam]]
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
