#!/usr/bin/env python3
"""Make a theme step by step with the person: show each part, let them pick, tweak, ask for new
options, and approve it before the next part is built.

    python3 -I design.py status  <slug>
    python3 -I design.py brief   <slug> <brief.json>
    python3 -I design.py round   <slug> colors|icon|layout|thinking <options.json> [--form '<formData>']
    uvx --with playwright python -I design.py round <slug> fonts <options.json> [--form '<formData>']
    uvx --with playwright --with pillow python -I design.py ambient <slug>
    python3 -I design.py review  <slug> [--checks <checks.json>]
    python3 -I design.py widget  <slug> <step>          # print the newest widget for a step again
    python3 -I design.py approve <slug> <step> '<formData>'
    python3 -I design.py reopen  <slug> <step>
    python3 -I design.py apply   <slug> colors|fonts|icon|thinking
    python3 -I design.py readme  <slug> [--about "what the theme shows, in a sentence or two"]
    uvx --with playwright python -I design.py stills <slug> [--label v1]

Steps, in order: brief, colors, fonts, icon, layout, scene, ambient, thinking, review.
Each command that shows something prints one <mcwidget> block: paste it into your reply exactly
as printed. Its buttons fill in a message in the person's chat box:

    [UI] theme-approve: {"slug": ..., "step": ..., "round": N, "formData": {...}}
    [UI] theme-regen:   {... "formData": {"keep": "[ids]", "hint": "...", "choice": ..., "values": ...}}
    [UI] theme-reopen:  {... "formData": {"step": "colors", "hint": "..."}}
    [UI] theme-change:  {... "formData": {"hint": "..."}}

Pass formData to approve (and, for theme-regen, to round with --form) exactly as it arrived.

Progress is kept in ~/.kiro/crew/apps/crew-themes/data/made-notes/<slug>.json, outside the theme
folder (the install refuses files it does not know), so a session restart loses nothing.
Pictures it takes (stills) go next to it, in made-notes/<slug>/.

Options files are JSON, {"options": [...]}, one entry per option, each with a new "id" (letters,
digits and dashes, not used in an earlier round) and a short "name":
    colors    "dark" and "light", each {"bg", "card", "text", "accent"} as #RRGGBB, and an optional
              "second": a second color for info badges, highlights and the terminal (Kiro Crew
              has one main accent; the second shows in small places and in the art)
    fonts     "sans" and "mono": the gallery theme slug to take each font from (add_font.py --list),
              "note": a few words on the feel
    icon      "svg": the 64 x 64 theme icon; "prop": the prop alone, drawn in the ghost's 24 x 24 space
    layout    "svg": a rough sketch, viewBox 0 0 192 108
    thinking  "svg": a 24 x 24 icon with a dark outline
In any svg, write <ghost/> where the Kiro ghost goes, inside an <svg viewBox="0 0 24 24"> that sets
its size and place: it is replaced with the exact ghost. No scripts, event handlers, links or
foreignObject.
"""
from __future__ import annotations

import base64
import html
import json
import os
import re
import subprocess  # nosec B404: runs only this skill's own add_font.py, with a fixed argument list
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
HOME = Path(os.environ.get("KIROCREW_HOME") or Path.home() / ".kiro" / "crew").expanduser()
DATA = HOME / "apps" / "crew-themes" / "data"
MADE, NOTES = DATA / "made", DATA / "made-notes"

STEPS = ["brief", "colors", "fonts", "icon", "layout", "scene", "ambient", "thinking", "review"]
TITLES = {"brief": "1 · The brief", "colors": "2 · Colors", "fonts": "3 · Fonts", "icon": "4 · Theme icon",
          "layout": "5 · Idle scene layout", "scene": "5 · Idle scene", "ambient": "6 · Always-on art",
          "thinking": "7 · Thinking icons", "review": "8 · Review"}
# A step changed after approval asks for a fresh look at the steps built on it.
NEEDS = {"brief": STEPS[1:], "colors": ["icon", "layout", "scene", "ambient", "thinking", "review"],
         "fonts": ["review"], "icon": ["scene", "thinking", "review"], "layout": ["scene", "review"],
         "scene": ["review"], "ambient": ["review"], "thinking": ["review"], "review": []}
SHOWN = {"colors": 3, "fonts": 3, "icon": 3, "layout": 3, "thinking": 8}
KEEP_MAX = {"colors": 1, "fonts": 1, "icon": 1, "layout": 1, "thinking": 8}
PICK = {"thinking": (3, 7)}   # Kiro Crew cycles up to 8 loader files: the ghost and 3 to 7 more
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
UNSAFE = re.compile(r"<\s*(script|foreignObject|iframe|image|a)\b|\son[a-z]+\s*=|javascript:|(?:href|src)\s*=\s*\"(?!#)", re.I)

GHOST = ('<g transform="translate(-6.6 -9.4) scale(0.036)" stroke-linejoin="round"><path d="M316.16 734.63C263.2 '
         '851.91 376 881.35 459.2 812.71C483.68 889.67 575.35 832.23 608.31 772.55C680.79 641.04 651.51 506.96 643.99 '
         '479.28C592.47 290.64 334.88 290.32 290.56 480.24C280.16 513.52 280 551.28 274.24 590.48C271.36 610.32 269.12 '
         '622.96 261.6 643.76C257.12 655.76 251.2 666.32 241.6 684.24C226.88 712.08 233.12 765.67 309.28 737.83L316.48 '
         '734.63H316.16Z" fill="#FFFFFF" stroke="#0B121C" stroke-width="30"/><ellipse cx="470" cy="521" rx="27" ry="42" '
         'fill="#0B121C"/><ellipse cx="557" cy="521" rx="27" ry="42" fill="#0B121C"/></g>')


def die(msg: str) -> None:
    sys.exit(f"design.py: {msg}")


# ---- notes --------------------------------------------------------------------------------------

def notes_path(slug: str) -> Path:
    if not SLUG.fullmatch(slug):
        die(f"not a theme slug: {slug!r}")
    return NOTES / f"{slug}.json"


def load(slug: str) -> dict:
    p = notes_path(slug)
    if p.is_file():
        return json.loads(p.read_text(encoding="utf-8"))
    return {"slug": slug, "steps": {s: {"state": "todo", "rounds": [], "approved": None} for s in STEPS}}


def save(n: dict) -> None:
    p = notes_path(n["slug"])
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(n, indent=1, ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


def theme_dir(slug: str) -> Path:
    d = MADE / slug
    if not (d / "theme.json").is_file():
        die(f"no theme folder {d} yet: start it with new_theme.py after the brief is approved")
    return d


def step_of(name: str) -> str:
    if name not in STEPS:
        die(f"unknown step {name!r}; steps: {', '.join(STEPS)}")
    return name


def form(raw: str | None) -> dict:
    if not raw:
        return {}
    try:
        d = json.loads(raw)
    except ValueError:
        try:
            d = json.loads(Path(raw).read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            die(f"formData is neither JSON nor a JSON file: {e}")
    d = d.get("formData", d) if isinstance(d, dict) else {}
    return d if isinstance(d, dict) else {}


def jlist(v) -> list:
    if isinstance(v, list):
        return [str(x) for x in v]
    try:
        x = json.loads(v or "[]")
    except ValueError:
        return [v] if v else []
    return [str(i) for i in x] if isinstance(x, list) else ([str(x)] if x else [])


def all_options(n: dict, step: str) -> dict:
    out = {}
    for r in n["steps"][step]["rounds"]:
        for o in r.get("options", []):
            out.setdefault(o["id"], o)
    return out


# ---- colors -------------------------------------------------------------------------------------

def _rgb(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


def _hex(t):
    return "#%02X%02X%02X" % tuple(max(0, min(255, round(x))) for x in t)


def mix(a, b, t):
    A, B = _rgb(a), _rgb(b)
    return _hex(tuple(A[i] + (B[i] - A[i]) * t for i in range(3)))


def rgba(c, a):
    r, g, b = _rgb(c)
    return f"rgba({r},{g},{b},{a})"


def lum(c):
    v = [x / 255 for x in _rgb(c)]
    v = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in v]
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]


def ratio(a, b):
    x, y = lum(a), lum(b)
    return (max(x, y) + .05) / (min(x, y) + .05)


def on(c):
    return "#FFFFFF" if ratio(c, "#FFFFFF") >= ratio(c, "#000000") else "#000000"


def derive(core: dict, base: dict) -> dict:
    """A full palette block from the four colors the person picked, keeping the theme's own keys."""
    bg, card, text, accent = (core[k].upper() for k in ("bg", "card", "text", "accent"))
    dark = lum(bg) < .2
    lift = "#FFFFFF" if dark else "#000000"
    t = .30
    while t > 0 and (ratio(mix(text, bg, t), bg) < 4.6 or ratio(mix(text, bg, t), card) < 4.6):
        t -= .02
    want = {
        "--bg": bg, "--bg-accent": mix(bg, text, .03), "--bg-elevated": card, "--bg-hover": mix(card, text, .06),
        "--card": card, "--card-fg": text, "--panel": mix(bg, text, .025), "--panel-strong": mix(bg, text, .14),
        "--chrome": rgba(bg, .95), "--text": text, "--text-strong": mix(text, lift, .4),
        "--muted": mix(text, bg, max(t, 0)), "--muted-strong": mix(text, bg, max(t, 0) * .55),
        "--muted-fg": "#000000" if dark else "#FFFFFF",
        "--border": mix(bg, text, .12), "--border-strong": mix(bg, text, .2), "--border-hover": mix(bg, text, .32),
        "--accent": accent, "--accent-fg": on(accent), "--accent-hover": mix(accent, lift, .15),
        "--accent-subtle": rgba(accent, .15 if dark else .12), "--accent-glow": rgba(accent, .25 if dark else .18),
        "--ring": accent, "--diff-meta-text": text,
        "--term-bg": bg, "--term-fg": text, "--term-cursor": accent, "--term-selection": rgba(accent, .28 if dark else .22),
    }
    if core.get("second"):
        s = core["second"].upper()
        want.update({"--info": s, "--info-fg": on(s), "--aim": s, "--aim-fg": on(s), "--aim-subtle": rgba(s, .15 if dark else .12),
                     "--clarify": s, "--clarify-subtle": rgba(s, .15 if dark else .12), "--json-key": s, "--term-magenta": s})
    out = dict(base)
    out.update({k: v for k, v in want.items() if k in base or k in ("--bg", "--text", "--accent")})
    return out


# ---- options ------------------------------------------------------------------------------------

def expand(svg: str) -> str:
    return re.sub(r"<ghost\s*/>", GHOST, svg)


def check_svg(svg: str, where: str) -> str:
    if not isinstance(svg, str) or "<svg" not in svg:
        die(f"{where}: needs an svg")
    if UNSAFE.search(svg):
        die(f"{where}: the svg has a script, event handler, link, image or foreignObject; draw shapes only")
    return expand(svg)


def check_options(step: str, opts: list, used: set) -> list:
    out = []
    for i, o in enumerate(opts):
        where = f"option {i + 1}"
        if not isinstance(o, dict) or not SLUG.fullmatch(str(o.get("id", ""))):
            die(f"{where}: needs an id of letters, digits and dashes")
        if o["id"] in used:
            die(f"{where}: id {o['id']!r} was used in an earlier round; new options need new ids")
        used.add(o["id"])
        o = dict(o, name=str(o.get("name") or o["id"])[:60])
        if step == "colors":
            for m in ("dark", "light"):
                p = o.get(m)
                if not isinstance(p, dict) or not all(HEX.match(str(p.get(k, ""))) for k in ("bg", "card", "text", "accent")):
                    die(f"{where}: {m} needs bg, card, text and accent as #RRGGBB")
                o[m] = {k: p[k].upper() for k in ("bg", "card", "text", "accent")}
                if p.get("second") is not None:
                    if not HEX.match(str(p["second"])):
                        die(f"{where}: {m} second must be #RRGGBB")
                    o[m]["second"] = p["second"].upper()
        elif step == "fonts":
            if not (SLUG.fullmatch(str(o.get("sans", ""))) and SLUG.fullmatch(str(o.get("mono", "")))):
                die(f"{where}: needs sans and mono, each a gallery theme slug")
            o["note"] = str(o.get("note", ""))[:60]
        else:
            o["svg"] = check_svg(o.get("svg"), where)
            if step == "icon" and o.get("prop"):
                o["prop"] = check_svg(f"<svg>{o['prop']}</svg>", where)[5:-6]
        out.append(o)
    return out


def scope(svg: str, prefix: str) -> str:
    for i in set(re.findall(r'\bid="([^"]+)"', svg)):
        svg = (svg.replace(f'id="{i}"', f'id="{prefix}{i}"').replace(f"url(#{i})", f"url(#{prefix}{i})")
               .replace(f'href="#{i}"', f'href="#{prefix}{i}"'))
    return svg


def colors_now(n: dict, slug: str) -> dict:
    """The approved colors, or the theme's own, as {"dark": {...4}, "light": {...4}}."""
    a = n["steps"]["colors"].get("approved") or {}
    if a.get("values"):
        return a["values"]
    vf = MADE / slug / "variables.json"
    v = json.loads(vf.read_text(encoding="utf-8")) if vf.is_file() else {}
    pick = lambda m: {k: (v.get(m) or {}).get(f"--{k}", d) for k, d in
                      (("bg", "#1C1C22" if m == "dark" else "#F6F6F8"), ("card", "#26262E" if m == "dark" else "#FFFFFF"),
                       ("text", "#EEEEF2" if m == "dark" else "#1C1C22"), ("accent", "#8FB8FF" if m == "dark" else "#2F5FB3"))}
    return {"dark": pick("dark"), "light": pick("light")}


def fonts_picture(slug: str, rnd: int, opts: list, colors: dict) -> Path:
    """One picture of every fonts option, in dark and light, saved next to the notes.

    The chat shows it above the card as a plain image. Font pictures inside the card itself
    would make it too big to paste (about 40 KB), and the chat window cannot load fonts."""
    sys.path.insert(0, str(HERE))
    import add_font  # noqa: E402  - this skill's own script
    from playwright.sync_api import sync_playwright  # noqa: E402

    def face(slug, role, alias):
        sub, t = add_font.donor(slug)
        f = next((f for f in t.get("fonts", []) if f.get("role", "sans") == role), None)
        raw = add_font.blob(f"{sub}/styles/fonts/{f['file']}") if f else None
        if not raw:
            die(f"gallery theme {slug} has no {role} font")
        kind = "woff2" if f["file"].endswith(".woff2") else "truetype"
        return (f"@font-face{{font-family:{alias};src:url(data:font/{kind};base64,{base64.b64encode(raw).decode()}) "
                f"format('{kind}')}}"), f["family"]

    css, cols = [], []
    for i, o in enumerate(opts):
        fs, sans = face(o["sans"], "sans", f"s{i}")
        fm, mono = face(o["mono"], "mono", f"m{i}")
        css += [fs, fm]
        o["families"] = f"{sans} + {mono}"
        title = html.escape(o.get("title") or "Crew Theme")
        box = lambda m: (f'<div class="bx" style="background:{colors[m]["bg"]};color:{colors[m]["text"]}">'
                         f'<div class="md">{m}</div><div class="t" style="font-family:s{i}">{title}</div>'
                         f'<div class="b" style="font-family:s{i}">The lockfile drifted. Push again.</div>'
                         f'<div class="m" style="font-family:m{i};color:{colors[m]["accent"]}">const retries = 3;</div></div>')
        cols.append(f'<div class="col"><div class="nm">{html.escape(o["name"])}</div>'
                    f'<div class="fam">{html.escape(o["families"])}</div>{box("dark")}{box("light")}</div>')
    page = (f'<!doctype html><meta charset=utf-8><style>{"".join(css)}'
            'body{margin:0;background:#f4f2ee;font:14px system-ui,sans-serif;color:#222}'
            f'#c{{display:grid;grid-template-columns:repeat({len(opts)},1fr);gap:14px;padding:14px;width:{390 * len(opts)}px;box-sizing:border-box}}'
            '.nm{font-weight:700;font-size:16px}.fam{font-size:12px;color:#666;margin-bottom:6px}'
            '.bx{border-radius:10px;padding:10px 14px;margin-top:8px}.md{font-size:11px;opacity:.7}'
            '.t{font-weight:600;font-size:28px;line-height:1.15}.b{font-size:16px;margin-top:4px}'
            f'.m{{font-size:14px;margin-top:6px}}</style><div id=c>{"".join(cols)}</div>')
    out = NOTES / slug / f"fonts-round{rnd}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        pg = b.new_page(viewport={"width": 390 * len(opts), "height": 400})
        pg.set_content(page, wait_until="load")
        pg.evaluate("document.fonts.ready")
        pg.locator("#c").screenshot(path=str(out))
        b.close()
    return out


def pictures(n: dict, step: str) -> str:
    """Markdown picture lines to show above a step's card (fonts, always-on art, the review's preview)."""
    if step == "review":
        pv = MADE / n["slug"] / "branding" / "preview.png"
        name = (n["steps"]["brief"].get("approved") or {}).get("name") or n["slug"]
        return f"![{name} preview]({pv})\n\n" if pv.is_file() else ""
    rounds = n["steps"][step]["rounds"]
    pic = rounds[-1].get("picture") if rounds else None
    if not pic:
        return ""
    alt = {"fonts": "Font options, dark and light", "ambient": "Always-on art at three strengths, dark and light"}[step]
    return f"![{alt}]({pic})\n\n"


# ---- widgets ------------------------------------------------------------------------------------

CSS = """<style>
.cs{font:13px/1.45 system-ui,sans-serif;color:var(--card-fg);background:var(--card);border:1px solid var(--border);border-radius:12px;padding:14px}
.cs .h{font-weight:700;font-size:15px;margin:0 0 2px}.cs .sub{color:var(--muted);font-size:12px;margin:0 0 10px}
.cs .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
.cs .opt{position:relative;border:2px solid var(--border);border-radius:10px;padding:8px;cursor:pointer;background:var(--bg);color:var(--text)}
.cs .opt.on{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-subtle)}
.cs .opt.kept{outline:2px dashed var(--warn);outline-offset:2px}
.cs .opt b{display:block;margin-bottom:6px;padding-right:64px}
.cs .pin{position:absolute;top:6px;right:6px;font:inherit;font-size:10.5px;padding:1px 8px;border-radius:999px;border:1px solid var(--border);background:var(--card);color:var(--card-fg);cursor:pointer}
.cs .kept .pin{background:var(--warn-subtle);color:var(--text);border-color:var(--warn);font-weight:600}
.cs .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
.cs .btn{font:inherit;font-size:12px;padding:6px 14px;border-radius:7px;border:1px solid var(--border);background:var(--bg);color:var(--text);cursor:pointer}
.cs .btn:disabled{opacity:.5;cursor:default}.cs .btn.p{background:var(--accent);color:var(--bg);border-color:var(--accent);font-weight:600}
.cs .rgbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px;padding:8px;border:1px dashed var(--border);border-radius:8px;background:var(--bg);color:var(--text)}
.cs .lbl{font-size:11px;color:var(--muted)}.cs .fld{display:flex;flex-direction:column;gap:3px}
.cs input[type=text],.cs textarea{font:inherit;font-size:13px;padding:6px 8px;border-radius:6px;border:1px solid var(--border);background:var(--bg);color:var(--text);width:100%;box-sizing:border-box}
.cs textarea{resize:vertical;field-sizing:content;min-height:3.2em;max-height:12em;line-height:1.4}
.cs .badge{font-size:11px;padding:1px 7px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}
.cs .ok{color:var(--ok)}.cs .bad{color:var(--danger)}
.cs .chat{border-radius:8px;padding:7px;font-size:11px;display:flex;flex-direction:column;gap:5px}
.cs .chat .u{align-self:flex-end;padding:4px 8px;border-radius:8px}.cs .chat .a{padding:5px 8px;border-radius:8px}
.cs .chat .s{align-self:flex-end;padding:2px 9px;border-radius:6px;font-weight:700;font-size:10px}
.cs .sw{display:flex;gap:3px;margin-top:6px}.cs .sw i{flex:1;height:10px;border-radius:3px}
.cs .two{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.cs .ft{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:8px}.cs .ft label{display:flex;flex-direction:column;gap:3px}
.cs .ft input{width:100%;height:30px;border:1px solid var(--border);border-radius:6px;background:var(--bg);padding:2px;box-sizing:border-box}
.cs .seg button{font:inherit;font-size:12px;padding:3px 10px;border:1px solid var(--border);background:var(--bg);color:var(--text);cursor:pointer}
.cs .seg button:first-child{border-radius:6px 0 0 6px}.cs .seg button:last-child{border-radius:0 6px 6px 0}
.cs .seg button.on{background:var(--accent);color:var(--bg);border-color:var(--accent)}
.cs .art svg{width:100%;height:auto;display:block;border-radius:6px}
.cs .ic{display:flex;gap:12px;align-items:flex-end}.cs .ic div svg{width:100%;height:auto;display:block}
.cs .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:10px}
.cs .tiles .opt{display:flex;flex-direction:column;align-items:center;gap:3px;padding:24px 4px 8px;font-size:11px}
.cs .tiles .opt b{padding:0;margin:0;font-weight:500}.cs .tiles .pin{top:4px;right:4px;font-size:10px;padding:0 6px}
.cs .tiles svg{width:32px;height:32px}
.cs .tiles .g0{display:flex;flex-direction:column;align-items:center;gap:3px;padding:24px 4px 8px;font-size:11px;border:2px solid var(--border);border-radius:10px;background:var(--card);color:var(--muted);position:relative}
.cs .tiles .g0 .tag,.cs .tiles .pn{position:absolute;top:4px;left:4px;font-size:10px;font-weight:700;padding:0 6px;border-radius:999px}
.cs .tiles .g0 .tag{background:var(--bg);color:var(--muted);border:1px solid var(--border)}
.cs .tiles .pn{background:var(--accent);color:var(--bg);display:none}.cs .tiles .opt.on .pn{display:block}
.cs .tiles .opt.on .pin{display:none}
.cs .help{margin:0 0 10px 28px;padding:0;font-size:12px}.cs .help li{margin:1px 0}
.cs #cs-msg{font-size:12px;color:var(--warn);min-height:1em;margin:6px 0 0 28px}
.cs .chk{padding:0;margin:0 0 8px}.cs .chk li{list-style:none;margin:2px 0}
.cs .num{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--accent);color:var(--bg);font-size:11px;font-weight:700;margin-right:8px;flex:none}
.cs .t{display:flex;align-items:center;font-weight:700;font-size:13.5px;margin:4px 0 8px}
.cs .sec{margin-top:14px}.cs .sec>summary{display:flex;align-items:center;font-weight:700;font-size:13.5px;cursor:pointer;list-style:none}
.cs .sec>summary::-webkit-details-marker{display:none}.cs .sec>summary::after{content:"▸";margin-left:8px;color:var(--muted);font-weight:400}
.cs .sec[open]>summary::after{content:"▾"}.cs .inner{margin:10px 0 0 28px}
.cs .inner input[type=text]{flex:1;min-width:200px;width:auto}
.cs .qbar{margin-top:16px;padding-top:14px;border-top:1px solid var(--border)}.cs .q{font-weight:700;font-size:14.5px;margin-bottom:8px}
.cs .fixbar{display:flex;gap:8px;align-items:center;margin-top:8px}.cs #cs-fix{border-color:var(--warn);background:var(--warn-subtle);color:var(--text);font-weight:600}
.cs .btn.ln{border:none;background:none;color:var(--accent);text-decoration:underline;padding:4px 2px}
</style>"""

JS = r"""<script>
(()=>{const D=JSON.parse(document.getElementById("cs-d").textContent);
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const set=(n,v)=>{const e=document.querySelector(`[name="${n}"]`);if(e)e.value=v};
const S={choice:D.choice||"",keep:new Set(D.kept||[]),multi:D.pickMax?new Set(D.chosen||[]):null};
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const cr=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const fg=a=>cr(a,"#FFFFFF")>=cr(a,"#000000")?"#FFFFFF":"#000000";
const chat=(p,lab)=>`<div class="chat" style="background:${p.bg};color:${p.text}"><span style="font-size:9px;opacity:.75">${lab}</span><div class="u" style="background:${p.accent};color:${fg(p.accent)}">Why does build fail?</div><div class="a" style="background:${p.card};color:${p.text}">The lockfile drifted. Run <code style="font-family:monospace;color:${p.accent}">npm ci</code>.${p.second?`<span style="display:inline-block;margin-left:5px;padding:0 6px;border-radius:999px;border:1px solid ${p.second};color:${p.second};font-size:9.5px">✓ tests pass</span>`:""}</div><div class="s" style="background:${p.accent};color:${fg(p.accent)}">Send</div></div>`;
const byId=id=>(D.options||[]).find(o=>o.id===id);
const kb=$("#cs-keep");if(kb){kb.checked=(D.kept||[]).includes(D.choice);kb.onchange=()=>sync()}
$$("[data-open]").forEach(b=>b.onclick=()=>{const d=$("#"+b.dataset.open);if(d){d.open=true;d.scrollIntoView({block:"nearest",behavior:"smooth"})}});
$$("#cs-str button").forEach(b=>b.onclick=()=>{$$("#cs-str button").forEach(x=>x.classList.toggle("on",x===b));set("strength",b.dataset.str)});
let cur=null,mode="dark";
if(D.step==="colors"){
 $("#cs-opts").innerHTML=D.options.map(o=>`<div class="opt" data-v="${o.id}"><b>${o.name.replace(/[<&]/g,"")}</b><div class="two">${chat(o.dark,"dark")}${chat(o.light,"light")}</div><div class="sw">${[o.dark.bg,o.dark.card,o.dark.accent,o.dark.second,o.light.bg,o.light.accent,o.light.second].filter(Boolean).map(c=>`<i style="background:${c}"></i>`).join("")}</div></div>`).join("");
 const pickC=id=>{const o=byId(id);cur=o?{dark:{...o.dark},light:{...o.light}}:null};pickC(S.choice);
 window.csPick=pickC;
 $$(".ft input").forEach(i=>i.oninput=()=>{if(!cur)return;cur[mode][i.dataset.k]=i.value.toUpperCase();set("edited","yes");sync()});
 $$(".seg button").forEach(b=>b.onclick=()=>{mode=b.dataset.m;$$(".seg button").forEach(x=>x.classList.toggle("on",x===b));sync()});
 $("#cs-reset").onclick=()=>{pickC(S.choice);set("edited","");sync()};
 $("#cs-fix").onclick=()=>{if(!cur)return;fixMode(cur.dark);fixMode(cur.light);set("edited","yes");sync()};
}
const mixH=(a,b,k)=>"#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-k)+parseInt(b.slice(i,i+2),16)*k).toString(16).padStart(2,"0")).join("").toUpperCase();
const fails=p=>{const f=[];if(cr(p.text,p.bg)<4.5||cr(p.text,p.card)<4.5)f.push("text");if(cr(p.accent,p.bg)<4.5||cr(fg(p.accent),p.accent)<4.5)f.push("accent");if(p.second&&cr(p.second,p.bg)<3)f.push("second");return f};
// Move a failing color toward white on a dark page or black on a light one, in small steps, just until it passes.
const nudge=(p,k,ok)=>{const to=lum(p.bg)<.2?"#FFFFFF":"#000000",c0=p[k];for(let s=0;s<=1.0001;s+=.02){const c=mixH(c0,to,s);p[k]=c;if(ok(p))return}};
const fixMode=p=>{nudge(p,"text",q=>cr(q.text,q.bg)>=4.5&&cr(q.text,q.card)>=4.5);
 if(cr(p.accent,p.bg)<4.5||cr(fg(p.accent),p.accent)<4.5)nudge(p,"accent",q=>cr(q.accent,q.bg)>=4.5&&cr(fg(q.accent),q.accent)>=4.5);
 if(p.second&&cr(p.second,p.bg)<3)nudge(p,"second",q=>cr(q.second,q.bg)>=3)};
function tune(){if(!cur)return;$$(".ft input").forEach(i=>i.value=(cur[mode][i.dataset.k]||cur[mode].accent).toLowerCase());$("#cs-fp").innerHTML=chat(cur.dark,"dark")+chat(cur.light,"light");
 const p=cur[mode],pairs=[["Text on background",p.text,p.bg],["Text on card",p.text,p.card],["Accent on background",p.accent,p.bg],["Button text",fg(p.accent),p.accent]];if(p.second)pairs.push(["Second on background",p.second,p.bg,3]);
 $("#cs-fb").innerHTML=pairs.map(([n,a,b,mn])=>{const r=cr(a,b),ok=r>=(mn||4.5);return `<span class="badge ${ok?"ok":"bad"}">${n} ${r.toFixed(1)} ${ok?"✓":"✗ too low"}</span>`}).join("");
 const other=mode==="dark"?"light":"dark",bad=fails(cur[mode]).length||fails(cur[other]).length,fx=$("#cs-fix");
 if(fx){fx.style.display=bad?"":"none";$("#cs-fixn").textContent=bad?(fails(cur[mode]).length?(fails(cur[other]).length?"Dark and light both have colors that are hard to read.":"Some colors are hard to read."):`${other[0].toUpperCase()+other.slice(1)} mode has colors that are hard to read.`):""}
 set("values",JSON.stringify(cur))}
function sync(){
 if(S.multi)set("choice",JSON.stringify([...S.multi]));else set("choice",S.choice);
 const keep=S.multi?[...new Set([...S.keep,...S.multi])]:(kb&&kb.checked&&S.choice?[S.choice]:[]);set("keep",JSON.stringify(keep));
 const nm=(byId(S.choice)||{}).name||"";$$("[data-name]").forEach(e=>e.textContent=nm);
 $$(".opt").forEach(o=>{const id=o.dataset.v,isOn=S.multi?S.multi.has(id):S.choice===id,kp=keep.includes(id);o.classList.toggle("on",isOn);o.classList.toggle("kept",kp&&!(S.multi&&isOn));const p=o.querySelector(".pin");if(p)p.textContent=kp?"📌 Kept":"Keep"});
 const rg=$("#cs-rg");if(rg){const n=keep.length,t=D.shown-n;rg.textContent=t<=0?`All ${D.shown} kept: unpin some first`:`↻ Show ${t} new`;rg.disabled=t<=0}
 const c=$("#cs-n");if(c&&S.multi)c.textContent=S.multi.size;
 if(S.multi){const order=[...S.multi];$$(".opt").forEach(o=>{const pn=o.querySelector(".pn");if(pn)pn.textContent=`✓ ${order.indexOf(o.dataset.v)+1}`});
  const y=$("#cs-yes"),k=S.multi.size,left=D.pickMin-k;if(y){y.disabled=left>0;y.textContent=left>0?`Pick ${left} more`:`Yes, use these ${k} →`}}
 if(D.step==="colors")tune()}
document.addEventListener("click",e=>{const pin=e.target.closest(".pin");if(pin){const id=pin.closest(".opt").dataset.v;if(S.multi&&S.multi.has(id))return;
 if(S.keep.has(id))S.keep.delete(id);else{if(D.keepMax===1)S.keep.clear();S.keep.add(id)}sync();return}
 const o=e.target.closest(".opt");if(!o)return;const id=o.dataset.v;
 if(S.multi){const msg=$("#cs-msg");if(msg)msg.textContent="";if(S.multi.has(id))S.multi.delete(id);else if(S.multi.size>=D.pickMax){if(msg)msg.textContent=`${D.pickMax} is the most. Tap a picked one to take it out first.`}else S.multi.add(id)}
 else if(S.choice!==id){S.choice=id;if(window.csPick){window.csPick(id);set("edited","")}}
 sync()});
sync()})();
</script>"""


def payload(slug, step, rnd):
    return html.escape(json.dumps({"slug": slug, "step": step, "round": rnd}), quote=True)


def wrap(slug: str, step: str, rnd: int, body: str, data: dict, title: str) -> str:
    data = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    return (f'<mcwidget title="{html.escape(title)}">\n<div class="cs">{CSS}\n{body}\n'
            f'<script type="application/json" id="cs-d">{data}</script>\n{JS}\n</div>\n</mcwidget>')


def option_cards(step, opts):
    cards = []
    for i, o in enumerate(opts):
        name = html.escape(o["name"])
        if step == "fonts":
            fam = o.get("families", "")
            fam = f'<div class="lbl">{html.escape(fam)}</div>' if fam and fam != o["name"] else ""
            inner = (f'<b>{name}</b>{fam}'
                     f'<div style="margin-top:4px">{html.escape(o.get("note", ""))}</div>')
        elif step == "icon":
            s = o["svg"]
            inner = (f'<b>{name}</b><div class="ic"><div style="width:64px">{scope(s, f"o{i}a")}</div>'
                     f'<div style="width:32px">{scope(s, f"o{i}b")}</div></div>')
        elif step == "layout":
            inner = f'<b>{name}</b><div class="art">{scope(o["svg"], f"o{i}")}</div>'
        else:
            inner = f'{scope(o["svg"], f"o{i}")}<b>{name}</b>'
        pin = '<button class="pin" type="button">Keep</button><span class="pn"></span>' if KEEP_MAX[step] > 1 else ""
        cards.append(f'<div class="opt" data-v="{o["id"]}">{pin}{inner}</div>')
    return "".join(cards)


def choice_widget(n: dict, step: str) -> str:
    slug = n["slug"]
    rounds = n["steps"][step]["rounds"]
    if not rounds:
        die(f"no {step} options yet: run round first")
    r = rounds[-1]
    rnd = len(rounds)
    opts, kept = r["options"], r.get("kept", [])
    name = (n["steps"]["brief"].get("approved") or {}).get("name") or slug
    multi = step == "thinking"
    data = {"step": step, "options": opts if step == "colors" else [{"id": o["id"], "name": o["name"]} for o in opts],
            "kept": kept if not multi else [k for k in kept if k not in r.get("chosen", [])],
            "shown": SHOWN[step], "keepMax": KEEP_MAX[step]}
    if multi:
        data.update(pickMin=PICK["thinking"][0], pickMax=PICK["thinking"][1], chosen=r.get("chosen") or [o["id"] for o in opts[:3]])
    else:
        data["choice"] = kept[0] if kept else opts[0]["id"]
    sub = {"colors": "Pick a palette. Tweak it if you like.",
           "fonts": "Text and code fonts from the gallery. The picture above shows each one in your colors.",
           "icon": "The Kiro ghost stays the same; only the prop and backdrop change. Shown at 64 px and 32 px.",
           "layout": "Rough sketches. After you pick one, the full scene is built and shown in dark and light.",
           "thinking": "The small icons that play while your agent is thinking."}[step]
    pick = ('Pick 3 to 7 <span class="lbl" style="margin-left:6px">(<span id="cs-n">3</span> picked)</span>' if multi
            else {"colors": "Pick a palette", "fonts": "Pick a pair", "icon": "Pick an icon", "layout": "Pick a layout"}[step])
    grid = "tiles" if multi else "grid"
    help_, first = "", ""
    if multi:
        help_ = ('<ul class="help"><li>Tap an icon to use it. Tap it again to take it out.</li>'
                 f'<li>Use {PICK["thinking"][0]} to {PICK["thinking"][1]}. They play in the order you tap them, after the ghost.</li></ul>')
        g = MADE / slug / "loader" / "1-ghost.svg"
        gsvg = scope(check_svg(g.read_text(encoding="utf-8"), "1-ghost.svg"), "g0") if g.is_file() else ""
        first = f'<div class="g0"><span class="tag">Always first</span>{gsvg}<b style="font-weight:500">Ghost and prop</b></div>'
    body = (f'<p class="h">{TITLES[step]}</p><p class="sub">{sub}</p>'
            f'<div class="t"><span class="num">1</span>{pick}</div>{help_}'
            f'<div class="{grid}" id="cs-opts">{first}{"" if step == "colors" else option_cards(step, opts)}</div>'
            + ('<div id="cs-msg"></div>' if multi else ""))
    num = 2
    if step == "colors":
        body += ('<details class="sec" id="cs-tw"><summary><span class="num">2</span>Tweak it<span class="lbl" style="margin-left:6px">optional</span></summary>'
                 '<div class="inner"><div class="row" style="margin-top:0"><span class="lbl">Tweaking <b data-name></b> in</span>'
                 '<span class="seg"><button type="button" data-m="dark" class="on">Dark</button><button type="button" data-m="light">Light</button></span></div><div class="ft">'
                 + "".join(f'<label><span class="lbl">{lab}</span><input type="color" data-k="{k}"></label>'
                           for k, lab in (("bg", "Background"), ("card", "Card"), ("text", "Text"), ("accent", "Accent"),
                                          ("second", "Second color")))
                 + '</div><div class="two" style="margin-top:10px" id="cs-fp"></div>'
                 '<div class="row" style="margin-top:8px"><span id="cs-fb" class="row" style="margin:0"></span><span style="flex:1"></span>'
                 '<button class="btn ln" type="button" id="cs-reset">↺ Undo my tweaks</button></div>'
                 '<div class="fixbar" id="cs-fix-row"><button class="btn" type="button" id="cs-fix" style="display:none">✨ Fix readability</button>'
                 '<span class="lbl" id="cs-fixn"></span></div></div></details>'
                 '<input type="hidden" name="values"><input type="hidden" name="edited">')
        num = 3
    hints = {"colors": "e.g. more blue, softer, brighter accent", "fonts": "e.g. rounder, more like old posters",
             "icon": "e.g. another prop, gold backdrop", "layout": "e.g. from further away, daytime",
             "thinking": "e.g. food at the fair, more gold"}
    keepbox = ("" if multi else '<label class="lbl" style="font-size:12px"><input type="checkbox" id="cs-keep"> Keep <b data-name></b></label>')
    pinned = ('<div class="lbl" style="margin-top:6px">Your picks always stay. To keep others too, press <b>Keep</b> on them. '
              'Everything else is swapped for new ones.</div>') if multi else ""
    pl = payload(slug, step, rnd)
    body += (f'<details class="sec" id="cs-nw"><summary><span class="num">{num}</span>None of these? Get new ones</summary>'
             f'<div class="inner"><div class="row" style="margin-top:0"><input type="text" name="hint" placeholder="What should change? {html.escape(hints[step])}">'
             f'{keepbox}<button class="btn" id="cs-rg" data-action="theme-regen" data-payload="{pl}"></button>'
             f'<span class="lbl">Round {rnd}</span></div>{pinned}</div></details>'
             '<input type="hidden" name="choice"><input type="hidden" name="keep">')
    q = "Happy with these?" if multi else 'Happy with <span data-name></span>?'
    yes = {"layout": "Yes, build this one →", "thinking": "Yes, use these →"}.get(step, "Yes, use it →")
    tweak = '<button class="btn" type="button" data-open="cs-tw">Almost: let me tweak</button>' if step == "colors" else ""
    body += (f'<div class="qbar"><div class="q">{q}</div><div class="row" style="margin-top:0">'
             f'<button class="btn p" id="cs-yes" data-action="theme-approve" data-payload="{pl}">{yes}</button>{tweak}'
             f'<button class="btn" type="button" data-open="cs-nw">No: show me others</button></div>'
             f'<div class="lbl" style="margin-top:6px">A button writes your answer in the chat box below. <b>Then press Enter to send it.</b></div></div>')
    return wrap(slug, step, rnd, body, data, f"{name} · {TITLES[step]} · round {rnd}")


def brief_widget(n: dict) -> str:
    slug = n["slug"]
    r = n["steps"]["brief"]["rounds"][-1]["brief"]
    def f(k, lab, ph=""):
        v, p = html.escape(str(r.get(k, ""))), html.escape(ph)
        if k == "name":
            return f'<label class="fld"><span class="lbl">{lab}</span><input type="text" name="{k}" value="{v}" placeholder="{p}"></label>'
        # A text area that grows with its words, so a long idea is never cut off.
        return f'<label class="fld"><span class="lbl">{lab}</span><textarea name="{k}" rows="2" placeholder="{p}">{v}</textarea></label>'
    body = (f'<p class="h">{TITLES["brief"]}</p><p class="sub">What it should feel like. Everything after builds on this.</p>'
            f'<div class="grid">{f("name", "Name")}{f("mood", "Mood")}{f("prop", "Ghost prop")}</div>'
            f'<div class="grid" style="margin-top:10px">{f("scene", "Idle scene shows")}{f("ambient", "Always-on art shows")}'
            f'{f("colors", "Colors you like (optional)", "or leave empty: pick for me")}</div>'
            f'<div class="row"><button class="btn p" data-action="theme-approve" data-payload="{payload(slug, "brief", 1)}">Approve brief</button>'
            f'<span class="lbl">Change anything first. A button writes your answer in the chat box below. <b>Then press Enter to send it.</b></span></div>')
    return wrap(slug, "brief", 1, body, {"step": "brief"}, f"{r.get('name') or slug} · {TITLES['brief']}")


def ambient_widget(n: dict) -> str:
    slug = n["slug"]
    rnd = len(n["steps"]["ambient"]["rounds"])
    name = (n["steps"]["brief"].get("approved") or {}).get("name") or slug
    pl = payload(slug, "ambient", rnd)
    seg = "".join(f'<button type="button" data-str="{k:.2f}"{" class=on" if k == 1.0 else ""}>{lab}</button>'
                  for lab, k in STRENGTHS)
    body = (f'<p class="h">{TITLES["ambient"]}</p><p class="sub">The faint art behind your chat, in the picture above: '
            f'three strengths, dark on top, light below. The box in the middle is where your chat goes.</p>'
            f'<div class="t"><span class="num">1</span>Pick a strength</div>'
            f'<span class="seg" id="cs-str" style="margin-left:30px">{seg}</span><input type="hidden" name="strength" value="1.00">'
            f'<details class="sec" id="cs-nw"><summary><span class="num">2</span>Change the art</summary><div class="inner"><div class="row" style="margin-top:0">'
            f'<input type="text" name="hint" placeholder="e.g. lights on the left too, no bunting">'
            f'<button class="btn" data-action="theme-change" data-payload="{pl}">Change it</button></div></div></details>'
            f'<div class="qbar"><div class="q">Happy with the always-on art?</div><div class="row" style="margin-top:0">'
            f'<button class="btn p" data-action="theme-approve" data-payload="{pl}">Yes, use it →</button>'
            f'<button class="btn" type="button" data-open="cs-nw">No: change the art</button></div>'
            f'<div class="lbl" style="margin-top:6px">A button writes your answer in the chat box below. <b>Then press Enter to send it.</b></div></div>')
    return wrap(slug, "ambient", rnd, body, {"step": "ambient"}, f"{name} · {TITLES['ambient']}")


def summary(n: dict) -> list:
    rows = []
    for s in STEPS[1:-1]:
        st = n["steps"][s]
        a = st.get("approved") or {}
        opts = all_options(n, s)
        ch = a.get("choice")
        if s == "thinking":
            val = ", ".join(opts.get(i, {}).get("name", i) for i in jlist(ch)) if ch else ""
        elif s == "ambient":
            val = f"strength × {a.get('strength', '1.00')}" if a else ""
        elif s == "scene":
            # Approved in words with '{}' or '{"about": "..."}': say what it shows, and which version.
            vers = {p.name.split("-scene-")[0] for p in (NOTES / n["slug"] / "stills").glob("*-scene-*.png")}
            ver = f"version {len(vers)}" if vers else ""
            if st["state"] in ("approved", "stale"):
                about = str(a.get("about", "")).strip()[:200]
                val = " · ".join(x for x in (about or "built", ver) if x)
        else:
            val = opts.get(ch, {}).get("name", ch or "") + (" (fine-tuned)" if a.get("edited") else "")
        rows.append((TITLES[s].split(" · ")[1], val or "—", st["state"], len(st["rounds"])))
    return rows


def review_widget(n: dict, checks: list) -> str:
    slug = n["slug"]
    name = (n["steps"]["brief"].get("approved") or {}).get("name") or slug
    li = "".join(f'<li><b>{html.escape(k)}:</b> {html.escape(v)}'
                 f'{" <span class=badge style=color:var(--warn)>needs a look</span>" if st == "stale" else ""}'
                 f'{f" <span class=lbl>· round {r}</span>" if r > 1 else ""}</li>' for k, v, st, r in summary(n))
    ck = "".join(f'<li><span class="badge {"ok" if c.get("ok") else "bad"}">{"pass" if c.get("ok") else "fail"}</span> '
                 f'{html.escape(str(c.get("name", "")))}{(" · " + html.escape(str(c["note"]))) if c.get("note") else ""}</li>' for c in checks)
    pl = payload(slug, "review", 1)
    opts = "".join(f'<option value="{s}">{TITLES[s]}</option>' for s in STEPS[1:-1])
    body = (f'<p class="h">{TITLES["review"]}</p><p class="sub">Everything you approved, and the checks. The preview picture is above.</p>'
            f'<ul style="margin:0 0 8px;padding-left:18px">{li}</ul><ul class="chk">{ck}</ul>'
            f'<div class="rgbar"><select name="step" style="font:inherit;font-size:12px;padding:5px;border-radius:6px;border:1px solid var(--border);'
            f'background:var(--bg);color:var(--text)">{opts}</select><input type="text" name="hint" placeholder="What to change">'
            f'<button class="btn" data-action="theme-reopen" data-payload="{pl}">Change this step</button></div>'
            f'<div class="row"><button class="btn p" data-action="theme-approve" data-payload="{pl}">Looks good: ready to install</button>'
            f'<span class="lbl">A button writes your answer in the chat box below. <b>Then press Enter to send it.</b></span></div>')
    return wrap(slug, "review", 1, body, {"step": "review"}, f"{name} · {TITLES['review']}")


def widget_for(n: dict, step: str) -> str:
    if step == "brief":
        return brief_widget(n)
    if step == "ambient":
        return pictures(n, step) + ambient_widget(n)
    if step == "review":
        return pictures(n, step) + review_widget(n, n["steps"]["review"].get("checks", []))
    if step in SHOWN:
        return pictures(n, step) + choice_widget(n, step)
    die(f"step {step!r} has no widget: show its still pictures (stills) instead")


# ---- commands -----------------------------------------------------------------------------------

def cmd_status(slug):
    n = load(slug)
    nxt = next((s for s in STEPS if n["steps"][s]["state"] != "approved"), None)
    for s in STEPS:
        st = n["steps"][s]
        print(f"{s:9} {st['state']:9} rounds {len(st['rounds'])}")
    print(f"next: {nxt}" if nxt else "every step approved")
    ahead = NOTES / slug / "ahead"
    drafts = sorted(p.name for p in ahead.glob("*")) if ahead.is_dir() else []
    if drafts:
        print(f"drawn ahead (in {ahead}): {', '.join(drafts)}")
    bg = NOTES / slug / "bg-check"
    if (bg / "rc").is_file():
        print(f"background browser checks: done, exit {(bg / 'rc').read_text().strip()}")
    elif bg.is_dir():
        print("background browser checks: started")


def cmd_brief(slug, path):
    n = load(slug)
    b = json.loads(Path(path).read_text(encoding="utf-8"))
    n["steps"]["brief"]["rounds"] = [{"n": 1, "brief": {k: str(b.get(k, ""))[:80 if k == "name" else 600] for k in ("name", "mood", "prop", "scene", "ambient", "colors")}}]
    n["steps"]["brief"]["state"] = n["steps"]["brief"]["state"] if n["steps"]["brief"]["approved"] else "open"
    save(n)
    print(brief_widget(n))


def cmd_round(slug, step, path, raw_form):
    if step not in SHOWN:
        die(f"round is for {', '.join(SHOWN)}")
    n = load(slug)
    st = n["steps"][step]
    f = form(raw_form)
    old = all_options(n, step)
    keep = [k for k in jlist(f.get("keep")) if k in old][:KEEP_MAX[step]] if f else []
    kept = []
    for k in keep:
        o = dict(old[k])
        if step == "colors" and f.get("choice") == k and f.get("values"):
            v = json.loads(f["values"]) if isinstance(f["values"], str) else f["values"]
            o.update({m: {c: v[m][c].upper() for c in ("bg", "card", "text", "accent", "second") if v[m].get(c)}
                      for m in ("dark", "light")})
        kept.append(o)
    new = json.loads(Path(path).read_text(encoding="utf-8")).get("options", [])
    new = check_options(step, new, set(old))
    opts = (kept + new)[:SHOWN[step]]
    if len(opts) < min(2, SHOWN[step]):
        die(f"give at least {min(2, SHOWN[step]) - len(kept)} new option(s)")
    if step == "fonts":
        brief = (n["steps"]["brief"].get("approved") or {})
        for o in opts:
            o.setdefault("title", brief.get("name") or slug)
        for o in opts:
            o.pop("sample", None)
        pic = fonts_picture(slug, len(st["rounds"]) + 1, opts, colors_now(n, slug))
    chosen = [k for k in jlist(f.get("choice")) if k in keep] if step == "thinking" else []
    st["rounds"].append({"n": len(st["rounds"]) + 1, "options": opts, "kept": [o["id"] for o in kept],
                         "hint": str(f.get("hint", ""))[:200], "chosen": chosen})
    if step == "fonts":
        st["rounds"][-1]["picture"] = str(pic)
    if st["state"] == "todo":
        st["state"] = "open"
    save(n)
    print(pictures(n, step) + choice_widget(n, step))


STRENGTHS = (("Fainter", 0.6), ("As drawn", 1.0), ("Stronger", 1.5))


def cmd_ambient(slug):
    from io import BytesIO

    from PIL import Image, ImageDraw, ImageFont
    from playwright.sync_api import sync_playwright
    n = load(slug)
    page = theme_dir(slug) / "overlays" / "ambient.html"
    if not page.is_file():
        die(f"no {page}")
    c = colors_now(n, slug)
    art = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        pg = b.new_page(viewport={"width": 960, "height": 540})
        for m in ("dark", "light"):
            pg.goto(page.as_uri())
            pg.evaluate("m => window.postMessage({type:'theme:state', mode:m, reducedMotion:true}, '*')", m)
            pg.wait_for_timeout(500)
            art[m] = Image.open(BytesIO(pg.screenshot(omit_background=True))).convert("RGBA").resize((480, 270))
        b.close()
    try:
        font = ImageFont.load_default(size=18)
    except TypeError:
        font = ImageFont.load_default()
    W, H, G, TOP = 480, 270, 12, 34
    sheet = Image.new("RGB", (3 * W + 4 * G, 2 * H + 3 * G + TOP), "#f4f2ee")
    d = ImageDraw.Draw(sheet)
    for col, (label, k) in enumerate(STRENGTHS):
        x = G + col * (W + G)
        d.text((x, 8), label, fill="#222222", font=font)
        for row, m in enumerate(("dark", "light")):
            y = TOP + G + row * (H + G)
            tile = Image.new("RGBA", (W, H), c[m]["bg"])
            a = art[m].copy()
            a.putalpha(a.getchannel("A").point(lambda v, k=k: min(255, round(v * k))))
            tile.alpha_composite(a)
            td = ImageDraw.Draw(tile)
            td.rounded_rectangle((W * .28, H * .36, W * .72, H * .64), radius=10, fill=c[m]["card"])
            sheet.paste(tile.convert("RGB"), (x, y))
    out = NOTES / slug / f"ambient-round{len(n['steps']['ambient']['rounds']) + 1}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, optimize=True)
    st = n["steps"]["ambient"]
    st["rounds"].append({"n": len(st["rounds"]) + 1, "picture": str(out)})
    if st["state"] == "todo":
        st["state"] = "open"
    save(n)
    print(pictures(n, "ambient") + ambient_widget(n))


STARTER_TEXT = ("night sky over soft hills", "holding a small star", "# Crew Starter")


def cmd_readme(slug, about=None, quiet=False):
    """Write readme.md from what was approved, so it never ships the starter's words."""
    n = load(slug)
    d = theme_dir(slug)
    b = n["steps"]["brief"].get("approved") or (n["steps"]["brief"]["rounds"][-1]["brief"] if n["steps"]["brief"]["rounds"] else {})
    name = b.get("name") or slug
    if about:
        n["readme_about"] = str(about)[:600]
        save(n)
    about = n.get("readme_about")
    if not about:
        bits = [b.get("mood", "").strip().rstrip(".")]
        if b.get("scene"):
            bits.append("Idle scene: " + b["scene"].strip().rstrip("."))
        if b.get("ambient"):
            bits.append("Behind the chat: " + b["ambient"].strip().rstrip("."))
        if b.get("prop"):
            bits.append("The Kiro ghost holds " + b["prop"].strip().rstrip(".")[:1].lower() + b["prop"].strip().rstrip(".")[1:])
        about = ". ".join(x for x in bits if x) + "."
    lines = [f"# {name}", "", f"A Kiro Crew theme. {about} Made from the Crew Themes starter pack.", ""]
    col = n["steps"]["colors"].get("approved") or {}
    cname = all_options(n, "colors").get(col.get("choice"), {}).get("name")
    lines.append(f"- Colors: `variables.json` (dark and light){f', {cname}' if cname else ''}.")
    lines.append("- Idle scene: `overlays/scene.html`. Always-on art behind the chat: `overlays/ambient.html`.")
    th = n["steps"]["thinking"].get("approved") or {}
    tn = [all_options(n, "thinking").get(i, {}).get("name", i) for i in jlist(th.get("choice"))]
    prop = (b.get("prop") or "").strip().rstrip(".")
    ghost = f"the ghost with {prop[:1].lower() + prop[1:]}" if prop else "the ghost"
    lines.append(f"- Thinking icons: `loader/` ({', '.join([ghost] + tn)})." if tn else "- Thinking icons: `loader/`.")
    lines.append("- Theme icon: `branding/logo.svg` and `branding/favicon.svg`.")
    try:
        tj = json.loads((d / "theme.json").read_text(encoding="utf-8"))
        fonts = {f.get("role", "sans"): f.get("family") for f in tj.get("fonts", []) if f.get("family")}
    except (OSError, ValueError):
        fonts = {}
    if fonts:
        parts = [f"{fonts['sans']} (text)"] if fonts.get("sans") else []
        parts += [f"{fonts['mono']} (code)"] if fonts.get("mono") else []
        lines.append(f"- Fonts: {' and '.join(parts)}, under the SIL Open Font License: see `LICENSE.txt`.")
    lines += ["- All art is drawn as SVG code. No photos, no sounds.", ""]
    (d / "readme.md").write_text("\n".join(lines), encoding="utf-8")
    if not quiet:
        print(f"wrote {d / 'readme.md'}")


def cmd_review(slug, checks_path):
    rd = theme_dir(slug) / "readme.md"
    if not rd.is_file() or any(s in rd.read_text(encoding="utf-8") for s in STARTER_TEXT):
        cmd_readme(slug, quiet=True)     # never let the starter's description ship
    n = load(slug)
    checks = json.loads(Path(checks_path).read_text(encoding="utf-8")) if checks_path else []
    n["steps"]["review"]["checks"] = checks if isinstance(checks, list) else []
    n["steps"]["review"]["state"] = "open"
    save(n)
    print(pictures(n, "review") + review_widget(n, n["steps"]["review"]["checks"]))


def cmd_approve(slug, step, raw):
    n = load(slug)
    st = n["steps"][step]
    f = form(raw)
    a = {k: v for k, v in f.items() if k not in ("keep", "hint")}
    if step == "colors":
        if not f.get("choice"):
            die("colors: no choice in formData")
        v = f.get("values")
        v = json.loads(v) if isinstance(v, str) and v else v
        if not v:
            o = all_options(n, "colors").get(f["choice"]) or die(f"no colors option {f['choice']!r}")
            v = {"dark": o["dark"], "light": o["light"]}
        a["values"] = v
    if step in SHOWN and step != "thinking" and f.get("choice") not in all_options(n, step):
        die(f"{step}: {f.get('choice')!r} is not one of the options shown")
    if step == "thinking":
        a["choice"] = jlist(f.get("choice"))
        lo, hi = PICK["thinking"]
        if not lo <= len(a["choice"]) <= hi:
            die(f"thinking: pick {lo} to {hi} (got {len(a['choice'])})")
    changed = st.get("approved") is not None and st["approved"] != a
    st["approved"], st["state"] = a, "approved"
    stale = []
    if changed:
        for d in NEEDS[step]:
            if n["steps"][d]["state"] == "approved":
                n["steps"][d]["state"] = "stale"
                stale.append(d)
    save(n)
    print(f"approved {step}" + (f"; needs a look again: {', '.join(stale)}" if stale else ""))
    nxt = next((s for s in STEPS if n["steps"][s]["state"] != "approved"), None)
    print(f"next: {nxt}" if nxt else "every step approved")


def cmd_reopen(slug, step):
    n = load(slug)
    n["steps"][step]["state"] = "open"
    save(n)
    print(f"reopened {step}")


def svg_root(svg: str, size: int) -> str:
    svg = svg.strip()
    head = re.match(r"<svg\b[^>]*>", svg)
    if not head:
        die("not an svg")
    tag = head.group(0)
    tag = re.sub(r'\s(width|height)="[^"]*"', "", tag)
    if "xmlns=" not in tag:
        tag = tag.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"', 1)
    tag = tag.replace("<svg", f'<svg width="{size}" height="{size}"', 1)
    return tag + svg[head.end():] + ("\n" if not svg.endswith("\n") else "")


def cmd_apply(slug, step):
    n = load(slug)
    d = theme_dir(slug)
    a = n["steps"][step].get("approved") or die(f"{step} is not approved yet")
    if step == "colors":
        vf = d / "variables.json"
        v = json.loads(vf.read_text(encoding="utf-8"))
        for m in ("dark", "light"):
            v[m] = derive(a["values"][m], v.get(m) or {})
        vf.write_text(json.dumps(v, indent=2) + "\n", encoding="utf-8")
        print(f"wrote {vf}")
        sys.exit(subprocess.run([sys.executable, "-I", str(HERE / "contrast.py"), str(d)], check=False).returncode)  # nosec B603
    if step == "fonts":
        o = all_options(n, "fonts")[a["choice"]]
        for role in ("sans", "mono"):
            r = subprocess.run([sys.executable, "-I", str(HERE / "add_font.py"), str(d), o[role], role], check=False)  # nosec B603
            if r.returncode:
                sys.exit(r.returncode)
        return
    if step == "icon":
        o = all_options(n, "icon")[a["choice"]]
        (d / "branding" / "logo.svg").write_text(svg_root(o["svg"], 64), encoding="utf-8")
        (d / "branding" / "favicon.svg").write_text(svg_root(o["svg"], 32), encoding="utf-8")
        print(f"wrote {d / 'branding' / 'logo.svg'} and favicon.svg")
        if o.get("prop"):
            ghost = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">\n'
                     '<!-- The Kiro ghost with its prop. The ghost stays the Kiro ghost; only the prop changes. -->\n'
                     '<g><animateTransform attributeName="transform" type="translate" values="0 0;0 -1.2;0 0" dur="1.6s" '
                     f'repeatCount="indefinite"/>{GHOST}\n{o["prop"]}</g>\n</svg>\n')
            (d / "loader" / "1-ghost.svg").write_text(ghost, encoding="utf-8")
            print(f"wrote {d / 'loader' / '1-ghost.svg'}")
        return
    if step == "thinking":
        opts = all_options(n, "thinking")
        loader = d / "loader"
        for f in loader.glob("*.svg"):
            if f.name != "1-ghost.svg":
                f.unlink()
        for i, k in enumerate(a["choice"], start=2):
            (loader / f"{i}-{k}.svg").write_text(svg_root(opts[k]["svg"], 24), encoding="utf-8")
        print("wrote " + ", ".join(sorted(f.name for f in loader.glob("*.svg"))))
        return
    die(f"apply is for colors, fonts, icon and thinking; build {step} by hand")


def cmd_stills(slug, label):
    from playwright.sync_api import sync_playwright
    d = theme_dir(slug)
    out = NOTES / slug / "stills"
    out.mkdir(parents=True, exist_ok=True)
    v = json.loads((d / "variables.json").read_text(encoding="utf-8"))
    shots = []
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        pg = b.new_page(viewport={"width": 1280, "height": 800})
        for page in ("scene", "ambient"):
            f = d / "overlays" / f"{page}.html"
            if not f.is_file():
                continue
            for m in ("dark", "light"):
                pg.goto(f.as_uri())
                pg.add_style_tag(content=f"html{{background:{(v.get(m) or {}).get('--bg', '#000')}!important}}")
                pg.evaluate("m => window.postMessage({type:'theme:state', mode:m, reducedMotion:true}, '*')", m)
                pg.wait_for_timeout(600)
                p = out / f"{label}-{page}-{m}.png"
                pg.screenshot(path=str(p))
                shots.append((page, m, p))
        b.close()
    for page, m, p in shots:
        print(f"![{page}, {m} ({label})]({p})")


def main(argv):
    if len(argv) < 2 or argv[0] in ("-h", "--help"):
        sys.exit(__doc__)
    cmd, slug, rest = argv[0], argv[1], argv[2:]
    opt = lambda k: rest[rest.index(k) + 1] if k in rest else None
    if cmd == "status":
        cmd_status(slug)
    elif cmd == "brief" and rest:
        cmd_brief(slug, rest[0])
    elif cmd == "round" and len(rest) >= 2:
        cmd_round(slug, step_of(rest[0]), rest[1], opt("--form"))
    elif cmd == "ambient":
        cmd_ambient(slug)
    elif cmd == "review":
        cmd_review(slug, opt("--checks"))
    elif cmd == "widget" and rest:
        print(widget_for(load(slug), step_of(rest[0])))
    elif cmd == "approve" and len(rest) >= 1:
        cmd_approve(slug, step_of(rest[0]), rest[1] if len(rest) > 1 else "{}")
    elif cmd == "reopen" and rest:
        cmd_reopen(slug, step_of(rest[0]))
    elif cmd == "readme":
        cmd_readme(slug, opt("--about"))
    elif cmd == "apply" and rest:
        cmd_apply(slug, step_of(rest[0]))
    elif cmd == "stills":
        cmd_stills(slug, opt("--label") or "v1")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
