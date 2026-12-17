#!/usr/bin/env python3
"""Check that text is easy to read in both modes (WCAG contrast 4.5 or more).

    python3 -I contrast.py <theme folder>

Pairs, in dark and in light: text on the page and on cards, muted text on the page and on cards,
the accent on the page, and button text (--accent-fg) on the accent. A color the theme leaves out
is skipped (Kiro Crew derives it). Exits 1 if any pair is under 4.5.
"""
import json
import re
import sys
from pathlib import Path

PAIRS = [("--text", "--bg"), ("--text", "--card"), ("--muted", "--bg"), ("--muted", "--card"),
         ("--accent", "--bg"), ("--accent-fg", "--accent")]
HEX = re.compile(r"^#([0-9a-fA-F]{6})$")


def lum(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in c]
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]


def ratio(a, b):
    a, b = lum(a), lum(b)
    return (max(a, b) + .05) / (min(a, b) + .05)


def main(folder):
    folder = Path(folder)
    vf = folder / "variables.json"
    v = json.loads((vf if vf.is_file() else folder / "styles" / "variables.json").read_text(encoding="utf-8"))
    bad = 0
    for mode in ("dark", "light"):
        p = v.get(mode) or {}
        for fg, bg in PAIRS:
            a, b = p.get(fg), p.get(bg)
            if not (a and b and HEX.match(a) and HEX.match(b)):
                continue
            r = ratio(a, b)
            ok = r >= 4.5
            bad += not ok
            print(f"{'ok  ' if ok else 'FAIL'} {mode:5} {fg} on {bg}: {r:.1f}" + ("" if ok else "  (needs 4.5: make one lighter or darker)"))
    return 1 if bad else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
