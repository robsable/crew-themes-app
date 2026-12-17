"""The themes that come with Kiro Crew (its own color themes), for the Library's Built-in tab,
the Theme Calendar and Remix.

Kiro Crew selects one by its id as the theme color (PUT /api/config/theme {"color": "monokai"});
the dashboard then sets ``data-theme="<id>-<mode>"`` (``dark``/``light`` for Emerald, the
default). Their colors live only in the dashboard's stylesheet, so the page reads them
(ui/builtins.mjs) and sends them along when a remix starts from one.

Here a built-in is named ``builtin-<id>`` wherever the app keeps a theme slug (calendar rules,
a remix's basedOn), so it never meets a gallery slug. Keep this list the same as ui/builtins.mjs
(_build/test_builtins.py checks it).
"""

from __future__ import annotations

import re
from typing import Any

PREFIX = "builtin-"

BUILTINS: list[tuple[str, str, str]] = [
    ("emerald", "Emerald", "🌿"), ("monokai", "Monokai", "🎨"), ("solarized", "Solarized", "☀️"),
    ("amber", "Amber", "🔥"), ("dracula", "Dracula", "🔮"), ("nord", "Nord", "🌊"),
    ("rosepine", "Rosé Pine", "🌹"), ("catppuccin", "Catppuccin", "🐱"), ("tokyonight", "Tokyo Night", "🌃"),
    ("gruvbox", "Gruvbox", "🍦"), ("ice", "Ice", "🧊"), ("amoled", "AMOLED", "🖤"), ("kiro", "Kiro", "👻"),
    ("intellij", "IntelliJ", "😶‍🌫️"), ("highcontrast", "High Contrast", "🔆"), ("everforest", "Everforest", "🌲"),
    ("amoled-midnight", "AMOLED Midnight", "🌌"), ("amoled-grey-calm", "AMOLED Grey Calm", "🌑"),
    ("nu-disco", "Nu Disco", "🪩"), ("amethyst-oled", "Amethyst OLED", "💜"), ("colorblind", "Color Blind Safe", "👁️"),
]
BY_ID = {i: (n, e) for i, n, e in BUILTINS}

# The variables a theme's variables.json holds (the same 60 a gallery theme has).
VARS = (
    "--bg", "--bg-accent", "--bg-elevated", "--bg-hover", "--card", "--card-fg", "--card-hl", "--panel", "--panel-strong",
    "--chrome", "--text", "--text-strong", "--muted", "--muted-strong", "--muted-fg", "--border", "--border-strong",
    "--border-hover", "--accent", "--accent-fg", "--accent-hover", "--accent-subtle", "--accent-glow", "--ring", "--ok",
    "--ok-fg", "--ok-subtle", "--warn", "--warn-fg", "--warn-subtle", "--danger", "--danger-fg", "--danger-subtle",
    "--info", "--info-fg", "--aim", "--aim-fg", "--aim-subtle", "--clarify", "--clarify-subtle", "--json-key",
    "--json-str", "--json-num", "--json-bool", "--diff-add", "--diff-add-text", "--diff-del", "--diff-del-text",
    "--diff-hunk", "--diff-hunk-text", "--diff-meta-text", "--shadow-sm", "--shadow-md", "--shadow-lg", "--term-bg",
    "--term-fg", "--term-cursor", "--term-selection", "--term-magenta", "--term-cyan",
)
REQUIRED = ("--bg", "--text", "--accent")
# A shadow as the stylesheet writes it: lengths, colors and commas only.
SHADOW = re.compile(r"^[0-9a-zA-Z#().,%\s-]{1,160}$")


def is_key(slug: str) -> bool:
    return isinstance(slug, str) and slug.startswith(PREFIX) and slug[len(PREFIX):] in BY_ID


def name_of(slug_or_id: str) -> str:
    i = slug_or_id.removeprefix(PREFIX)
    return BY_ID.get(i, ("", ""))[0]


def variables(raw: Any, is_color) -> dict[str, dict[str, str]]:
    """The colors the page read for one built-in, checked: known names, plain values, both modes.
    ``is_color`` is remix.parse. Raises ValueError when a mode lacks --bg, --text or --accent."""
    out: dict[str, dict[str, str]] = {}
    src = raw if isinstance(raw, dict) else {}
    for mode in ("dark", "light"):
        m = src.get(mode) if isinstance(src.get(mode), dict) else {}
        vals = {}
        for name in VARS:
            v = " ".join(str(m.get(name, "") or "").split())
            if not v or len(v) > 160:
                continue
            if name.startswith("--shadow"):
                if SHADOW.fullmatch(v):
                    vals[name] = v
            elif is_color(v):
                vals[name] = v
        if not all(k in vals for k in REQUIRED):
            raise ValueError(f"could not read the {mode} colors of that built-in theme")
        out[mode] = vals
    return out
