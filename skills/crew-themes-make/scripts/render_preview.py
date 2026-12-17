#!/usr/bin/env python3
"""Take the theme's picker picture, branding/preview.png (exactly 1200 x 450).

    uvx --with playwright python -I render_preview.py <theme dir> [--out <file.png>]

Same layout as the gallery's previews: the theme icon, name and fonts on the left, then a small
chat in dark mode and the same chat in light mode, side by side, with the theme's own
"Thinking..." icons. It reads the theme's real files (theme.json, variables.json, the fonts in
styles/fonts/, loader/*.svg, branding/logo.svg), so the picture always matches the theme.
Run it again after any change to colors, fonts, icons or the name.

Needs a headless Chromium for Playwright. If it is missing, run once:
    uvx --with playwright playwright install chromium
Writes nothing but the PNG (no temporary files in the theme folder: install refuses stray files).
"""
import asyncio
import base64
import html
import json
import struct
import sys
from pathlib import Path

from playwright.async_api import async_playwright

W, H = 1200, 450
# The gallery's own build machines keep a headless shell here; use it when present.
CH = Path.home() / ".cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"


def font_face(pack, fonts, role, alias):
    f = next((f for f in fonts if f.get("role", "sans") == role), None)
    if not f:
        return ""
    data = (pack / "styles" / "fonts" / f["file"]).read_bytes()
    kind = "woff2" if f["file"].endswith(".woff2") else "truetype"
    return (f"@font-face{{font-family:{alias};src:url(data:font/{kind};base64,"
            f"{base64.b64encode(data).decode()}) format('{kind}')}}")


def page(pack):
    t = json.loads((pack / "theme.json").read_text(encoding="utf-8"))
    vf = pack / "variables.json"
    v = json.loads((vf if vf.is_file() else pack / "styles" / "variables.json").read_text(encoding="utf-8"))
    logo = pack / "branding" / "logo.svg"
    art = logo.read_text(encoding="utf-8") if logo.is_file() else ""
    icons = [f.read_text(encoding="utf-8") for f in sorted((pack / "loader").glob("*.svg"))] if (pack / "loader").is_dir() else []
    fonts = t.get("fonts", [])   # a theme with no fonts shows Kiro Crew's own
    fam = lambda r: next((f["family"] for f in fonts if f.get("role", "sans") == r), "Kiro Crew default")
    name = html.escape(t.get("name", pack.name))
    bot = html.escape((t.get("branding") or {}).get("botName") or t.get("name", pack.name).upper())

    def chat(mode):
        p = dict(v.get(mode) or v["dark"])
        g = lambda k, *alt: next((p[x] for x in (k,) + alt if x in p), None)
        bg, text, accent = p["--bg"], p["--text"], p["--accent"]
        card = g("--card") or bg
        border = g("--border") or card
        muted = g("--text-muted", "--muted") or text
        afg = g("--accent-fg") or ("#000000" if mode == "dark" else "#FFFFFF")
        jk, jn, js = g("--json-key") or accent, g("--json-num") or accent, g("--json-str") or text
        think = "".join(f'<span class="li">{i}</span>' for i in icons) + "<span>Thinking…</span>"
        return f"""<div class="win" style="background:{bg};color:{text};border-color:{border}">
  <div class="top" style="border-color:{accent}"><b>{bot}</b><span class="md" style="color:{muted};border-color:{border}">{mode}</span></div>
  <div class="msg u" style="background:{accent};color:{afg}">Why does <code>build</code> fail on main?</div>
  <div class="msg" style="background:{card};border-color:{border}">The lockfile drifted. Run this, then push again:
    <div class="code" style="background:{bg};border-color:{accent}"><span style="color:{jk}">const</span> retries = <span style="color:{jn}">3</span>; log(<span style="color:{js}">"pinned deps"</span>);</div>
    <div class="th" style="color:{muted}">{think}</div></div>
  <div class="in" style="background:{card};border-color:{border};color:{muted}">Message {name}…<span class="send" style="background:{accent};color:{afg}">Send</span></div>
</div>"""

    return f"""<!doctype html><meta charset=utf-8><style>
{font_face(pack, fonts, "sans", "psans")}
{font_face(pack, fonts, "mono", "pmono")}
html,body{{margin:0;background:#141414;width:{W}px;height:{H}px;overflow:hidden}}
.card{{position:absolute;inset:20px;border:1px solid #333;border-radius:14px;background:#1b1b1b;color:#eee;font:14px psans,system-ui,sans-serif;display:flex;align-items:center;gap:22px;padding:22px;box-sizing:border-box}}
.side{{width:220px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px}}
.side>svg{{width:170px;height:170px;display:block}}
h1{{margin:6px 0 0;font-size:22px}} .sub{{font-size:12px;color:#aaa;line-height:1.45}}
.win{{flex:1;border:1px solid;border-radius:12px;overflow:hidden;font-size:13px}}
.top{{display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-bottom:2px solid;letter-spacing:2px;font-size:12px}}
.md{{border:1px solid;border-radius:999px;padding:1px 8px;letter-spacing:0;font-size:11px}}
.msg{{margin:10px 12px;padding:9px 11px;border-radius:12px;border:1px solid transparent;line-height:1.4}}
.msg.u{{margin-left:90px}} code{{font:12px pmono,monospace}}
.code{{font:12px pmono,monospace;margin-top:7px;padding:7px 9px;border-left:3px solid;border-radius:6px}}
.th{{display:flex;align-items:center;gap:6px;margin-top:9px;font:13px pmono,monospace}}
.li>svg{{width:17px;height:17px;display:block}}
.in{{display:flex;justify-content:space-between;align-items:center;margin:10px 12px 12px;padding:7px 8px 7px 11px;border:1px solid;border-radius:12px}}
.send{{padding:4px 12px;border-radius:8px;font-weight:600}}
</style><div class="card"><div class="side">{art}<h1>{name}</h1>
<div class="sub">Text: <b>{html.escape(fam('sans'))}</b><br>Code: <b>{html.escape(fam('mono'))}</b></div></div>{chat('dark')}{chat('light')}</div>"""


def png_size(path):
    head = path.read_bytes()[:24]
    return struct.unpack(">II", head[16:24])


async def main(argv):
    if not argv or argv[0].startswith("-"):
        sys.exit(__doc__)
    pack = Path(argv[0]).expanduser().resolve()
    if not (pack / "theme.json").is_file():
        sys.exit(f"not a theme folder (no theme.json): {pack}")
    out = Path(argv[argv.index("--out") + 1]).resolve() if "--out" in argv else pack / "branding" / "preview.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        kw = {"executable_path": str(CH)} if CH.exists() else {}
        try:
            b = await p.chromium.launch(**kw)
        except Exception as e:   # no browser downloaded yet
            sys.exit(f"could not start Chromium ({e.__class__.__name__}). Run once: uvx --with playwright playwright install chromium")
        pg = await b.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        await pg.set_content(page(pack), wait_until="load")
        await pg.evaluate("document.fonts.ready")
        await pg.screenshot(path=str(out), clip={"x": 0, "y": 0, "width": W, "height": H})
        await b.close()
    size = png_size(out)
    if size != (W, H):
        sys.exit(f"wrote {out} but it is {size[0]}x{size[1]}, not {W}x{H}")
    print(f"wrote {out} ({W}x{H})")


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:]))
