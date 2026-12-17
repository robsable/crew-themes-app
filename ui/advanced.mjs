// Crew Themes ui/advanced.mjs - Advanced colors for the Remix screen: every color a theme
// sets (about 60 per mode), grouped and searchable, each one set by hand or left to follow
// the four basic colors. Also the Copy / Paste JSON panel. The backend works out what
// "follows" means (/remix/palette); this file only shows it and records hand-set colors.
import React, { useState, useEffect, useRef } from "react";

const h = React.createElement;

// Which basic color each variable follows (the same table as backend/remix.py FOLLOWS).
const FOLLOWS = {
  bg: ["--bg", "--bg-accent", "--panel", "--chrome", "--term-bg"],
  card: ["--card", "--bg-elevated", "--bg-hover", "--panel-strong", "--border", "--border-strong", "--border-hover", "--card-hl"],
  accent: ["--accent", "--accent-hover", "--accent-subtle", "--accent-glow", "--ring", "--term-cursor", "--term-selection"],
  text: ["--text", "--text-strong", "--card-fg", "--muted", "--muted-strong", "--diff-meta-text", "--term-fg"],
};
const BASIC = { bg: "Background", card: "Card", accent: "Accent", text: "Text" };
const OWNER = Object.fromEntries(Object.entries(FOLLOWS).flatMap(([k, vs]) => vs.map((v) => [v, k])));
export const ANCHOR_OF = { "--bg": "bg", "--card": "card", "--accent": "accent", "--text": "text" };

const NAMES = {
  "--bg": "Background", "--bg-accent": "Background tint", "--bg-elevated": "Raised", "--bg-hover": "Hover", "--card": "Card",
  "--card-fg": "Text on card", "--card-hl": "Card highlight", "--panel": "Panel", "--panel-strong": "Strong panel", "--chrome": "Window frame",
  "--text": "Text", "--text-strong": "Strong text", "--muted": "Muted text", "--muted-strong": "Strong muted text", "--muted-fg": "Text on muted",
  "--border": "Border", "--border-strong": "Strong border", "--border-hover": "Border on hover",
  "--accent": "Accent", "--accent-fg": "Text on accent", "--accent-hover": "Accent hover", "--accent-subtle": "Accent tint", "--accent-glow": "Accent glow", "--ring": "Focus ring",
  "--ok": "Success", "--ok-fg": "Text on success", "--ok-subtle": "Success tint", "--warn": "Warning", "--warn-fg": "Text on warning", "--warn-subtle": "Warning tint",
  "--danger": "Error", "--danger-fg": "Text on error", "--danger-subtle": "Error tint", "--info": "Info", "--info-fg": "Text on info",
  "--aim": "Goal", "--aim-fg": "Text on goal", "--aim-subtle": "Goal tint", "--clarify": "Question", "--clarify-subtle": "Question tint",
  "--json-key": "JSON key", "--json-str": "JSON text", "--json-num": "JSON number", "--json-bool": "JSON true/false",
  "--diff-add": "Added line", "--diff-add-text": "Added text", "--diff-del": "Removed line", "--diff-del-text": "Removed text",
  "--diff-hunk": "Change header", "--diff-hunk-text": "Change header text", "--diff-meta-text": "Diff details",
  "--term-bg": "Terminal background", "--term-fg": "Terminal text", "--term-cursor": "Terminal cursor", "--term-selection": "Terminal selection",
  "--term-magenta": "Terminal magenta", "--term-cyan": "Terminal cyan",
};
// Words people search for that are not in the name.
const ALSO = { "--accent": "button link tab send primary", "--bg-elevated": "sidebar top bar menu", "--card": "message bubble", "--chrome": "title bar",
  "--border": "line divider outline", "--ring": "focus outline keyboard", "--accent-fg": "button text", "--muted": "secondary hint grey gray" };
export const nameOf = (v) => NAMES[v] || v.replace(/^--/, "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

const GROUPS = [
  ["Surfaces", (v) => /^--(bg|card$|card-hl|panel|chrome)/.test(v)],
  ["Text", (v) => /^--(text|muted|card-fg)/.test(v)],
  ["Accent", (v) => /^--(accent|ring)/.test(v)],
  ["Borders", (v) => /^--border/.test(v)],
  ["Status", (v) => /^--(ok|warn|danger|info|aim|clarify)/.test(v)],
  ["Code and changes", (v) => /^--(json|diff)-/.test(v)],
  ["Terminal", (v) => /^--term-/.test(v)],
  ["Other", () => true],
];
export const groupOf = (v) => GROUPS.find(([, f]) => f(v))[0];

// --- color text: #RRGGBB, #RRGGBBAA or rgb()/rgba(), the forms themes use ---
const RGBA = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i;
export function isColor(v) { return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(String(v).trim()) || RGBA.test(String(v).trim()); }
/** The #RRGGBB part (for a color picker) of any theme color. */
export function hexOf(v) {
  const s = String(v || "").trim(), m = RGBA.exec(s);
  if (m) return "#" + [m[1], m[2], m[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, "0")).join("").toUpperCase();
  return /^#[0-9a-f]{6}/i.test(s) ? s.slice(0, 7).toUpperCase() : "#000000";
}
/** Put a new #RRGGBB into *old*, keeping its see-through amount. */
export function withHex(old, hex) {
  const s = String(old || "").trim(), m = RGBA.exec(s);
  const n = parseInt(hex.slice(1), 16), [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  if (m && m[4] != null) return `rgba(${r},${g},${b},${m[4]})`;
  if (/^#[0-9a-f]{8}$/i.test(s)) return hex.toUpperCase() + s.slice(7);
  return hex.toUpperCase();
}
const seeThrough = (v) => { const s = String(v || ""), m = RGBA.exec(s); return (m && m[4] != null && +m[4] < 1) || /^#[0-9a-f]{8}$/i.test(s); };

// One row: dark and light swatches, the name, and changed / follows.
function Row({ v, dark, light, mine, lit, onSet, onReset, rowRef }) {
  const own = OWNER[v], set = mine.dark != null || mine.light != null;
  const sw = (m, val) => h("label", { className: "ad-sw", title: `${m === "dark" ? "Dark" : "Light"}: ${val}` },
    h("span", { className: "ad-chip", style: { background: val } }),
    h("input", { type: "color", value: hexOf(val).toLowerCase(), "aria-label": `${nameOf(v)} (${m})`, onChange: (e) => onSet(m, withHex(val, e.target.value)) }));
  return h("div", { ref: rowRef, className: `ad-row${lit ? " lit" : ""}${set ? " set" : ""}`, "data-var": v },
    h("span", { className: "ad-sws" }, sw("dark", dark), sw("light", light)),
    h("span", { className: "ad-nm" }, h("b", null, nameOf(v)), h("code", null, v)),
    h("span", { className: "ad-val" }, h("span", null, dark), h("span", null, light)),
    set ? h("button", { className: "ad-st ad-chg", onClick: onReset, title: "Go back to following the basic colors" }, "changed ↺")
      : h("span", { className: "ad-st" }, ANCHOR_OF[v] ? "basic color" : own ? `follows ${BASIC[own]}` : seeThrough(dark) ? "theme's own · see-through" : "theme's own"));
}

/** The Advanced list. `pal` is what follows from the basic colors; `vars` the hand-set ones. */
export function AdvancedColors({ pal, vars, onSet, onReset, focus, onFocused }) {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState(false);
  const [shut, setShut] = useState(() => new Set());
  const rows = useRef({});
  const names = Object.keys(pal.dark || {});
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (v) => words.every((w) => `${v} ${nameOf(v)} ${ALSO[v] || ""} ${groupOf(v)}`.toLowerCase().includes(w));
  const mineOf = (v) => ({ dark: vars.dark?.[v], light: vars.light?.[v] });
  const isSet = (v) => vars.dark?.[v] != null || vars.light?.[v] != null;
  // A part picked in the preview: clear filters that would hide it, open its group, scroll to it.
  useEffect(() => {
    if (!focus) return;
    setQ(""); setOnly(false);
    setShut((s) => { const n = new Set(s); n.delete(groupOf(focus)); return n; });
    const t = setTimeout(() => { rows.current[focus]?.scrollIntoView({ block: "center", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); onFocused?.(); }, 30);
    return () => clearTimeout(t);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!names.length) return h("div", { className: "ct-muted" }, "Loading the theme's colors…");
  const shown = names.filter((v) => hit(v) && (!only || isSet(v)));
  const nSet = names.filter(isSet).length;
  return h("div", { className: "ad" },
    h("div", { className: "ad-bar" },
      h("input", { className: "ct-search ad-q", type: "search", value: q, onChange: (e) => setQ(e.target.value), placeholder: "Find: button, link, sidebar, diff…", "aria-label": "Find a color" }),
      h("button", { className: `ct-btn sm${only ? " p" : ""}`, "aria-pressed": only, onClick: () => setOnly(!only), disabled: !nSet && !only }, `Changed only${nSet ? ` (${nSet})` : ""}`)),
    h("div", { className: "ct-muted ad-hint" }, "Each swatch: dark first, then light. Click one to change it."),
    !shown.length && h("div", { className: "ct-muted" }, only ? "Nothing changed yet." : "No color matches. Try another word."),
    GROUPS.map(([g]) => {
      const list = shown.filter((v) => groupOf(v) === g);
      if (!list.length) return null;
      const open = !shut.has(g) || words.length > 0;
      const n = list.filter(isSet).length;
      return h("div", { key: g, className: "ad-grp" },
        h("button", { className: "ad-gh", "aria-expanded": open, onClick: () => setShut((s) => { const x = new Set(s); x.has(g) ? x.delete(g) : x.add(g); return x; }) },
          open ? "▾ " : "▸ ", h("b", null, g), h("span", { className: "ct-muted" }, ` ${list.length}${n ? ` · ${n} changed` : ""}`)),
        open && list.map((v) => h(Row, { key: v, v, dark: vars.dark?.[v] ?? pal.dark[v], light: vars.light?.[v] ?? pal.light?.[v] ?? pal.dark[v], mine: mineOf(v), lit: focus === v,
          rowRef: (el) => { rows.current[v] = el; }, onSet: (m, val) => onSet(m, v, val), onReset: () => onReset(v) })));
    }));
}

/** Copy JSON / Paste JSON: the same dark / light block as a theme's variables.json. */
export function JsonPanel({ full, known, onApply, onClose }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const box = useRef(null);
  useEffect(() => { box.current?.focus(); }, []);
  const apply = () => {
    let d;
    try { d = JSON.parse(text); } catch { return setErr("That is not JSON. Paste a block like { \"dark\": { \"--accent\": \"#FF8A5B\" }, \"light\": { … } }."); }
    if (!d || typeof d !== "object" || (!d.dark && !d.light)) return setErr("It needs a \"dark\" or \"light\" part, like a theme's variables.json.");
    const unknown = [], bad = [], out = { dark: {}, light: {} };
    for (const m of ["dark", "light"]) for (const [k, v] of Object.entries(d[m] || {})) {
      if (!known.has(k)) unknown.push(k);
      else if (typeof v !== "string" || !isColor(v)) bad.push(`${k} (${m})`);
      else out[m][k] = v.trim();
    }
    if (bad.length) return setErr(`Not a color: ${bad.slice(0, 6).join(", ")}${bad.length > 6 ? "…" : ""}. Use #RRGGBB or rgba().`);
    onApply(out, unknown);
  };
  return h("div", { className: "ad-json", role: "dialog", "aria-label": "Paste JSON" },
    h("div", { className: "rx-h" }, h("b", null, "Paste JSON"), h("button", { className: "ct-link ct-muted", onClick: onClose }, "Close")),
    h("textarea", { ref: box, value: text, rows: 7, spellCheck: false, onChange: (e) => { setText(e.target.value); setErr(""); },
      placeholder: '{\n  "dark":  { "--accent": "#FF8A5B" },\n  "light": { "--accent": "#C2410C" }\n}' }),
    err && h("div", { className: "ad-err" }, err),
    h("div", { className: "rx-btns" },
      h("button", { className: "ct-btn sm p", disabled: !text.trim(), onClick: apply }, "Use these colors"),
      h("button", { className: "ct-btn sm", onClick: () => { setText(JSON.stringify(full, null, 2)); setErr(""); } }, "Start from this remix")),
    h("div", { className: "ct-muted ad-hint" }, "Only the colors you paste change. Names this theme does not have are left out."));
}

export const ADVANCED_STYLE = `
.rx-mode{display:inline-flex;border:1px solid var(--ct-b);border-radius:999px;overflow:hidden}
.rx-mode button{border:0;background:transparent;color:inherit;font:inherit;font-size:12.5px;padding:3px 11px;cursor:pointer}
.rx-mode button.on{background:var(--ct-a);color:var(--ct-af);font-weight:600}
.rx-mode button:focus-visible{outline:2px solid var(--ct-a);outline-offset:-2px}
.ad{display:flex;flex-direction:column;gap:6px}
.ad-bar{display:flex;gap:6px;align-items:center}
.ad-q{flex:1;min-width:0;margin-left:0!important;width:auto!important}
.ad-hint{font-size:11.5px}
.ad-grp{border-top:1px solid var(--ct-b);padding-top:4px}
.ad-gh{border:0;background:transparent;color:inherit;font:inherit;font-size:12.5px;padding:4px 0;cursor:pointer;width:100%;text-align:left}
.ad-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"sw nm st" "sw val st";column-gap:8px;align-items:center;padding:4px 6px;margin:0 -6px;border-radius:6px}
.ad-row:hover{background:var(--ct-h)}
.ad-row.set{box-shadow:inset 3px 0 0 var(--ct-a)}
.ad-row.lit{background:var(--ct-h);outline:2px solid var(--ct-a);outline-offset:-2px}
.ad-sws{grid-area:sw;display:flex;gap:3px}
.ad-sw{position:relative;width:22px;height:22px;cursor:pointer}
.ad-chip{position:absolute;inset:0;border-radius:5px;border:1px solid var(--ct-b);background-image:none}
.ad-sw input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;padding:0;border:0}
.ad-sw:focus-within .ad-chip{outline:2px solid var(--ct-a);outline-offset:1px}
.ad-nm{grid-area:nm;font-size:12.5px;min-width:0;overflow-wrap:anywhere}.ad-nm code{font:11px ui-monospace,monospace;color:var(--ct-m);margin-left:6px}
.ad-val{grid-area:val;font:10.5px ui-monospace,monospace;color:var(--ct-m);display:flex;flex-wrap:wrap;column-gap:8px;min-width:0;overflow-wrap:anywhere}
.ad-st{grid-area:st;font-size:11px;color:var(--ct-m);white-space:nowrap;text-align:right}
.ad-chg{border:0;background:transparent;color:var(--ct-a);font:inherit;font-size:11px;cursor:pointer;padding:2px 0}
.ad-json{border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e);padding:12px;display:flex;flex-direction:column;gap:8px}
.ad-json textarea{width:100%;box-sizing:border-box;font:12px ui-monospace,monospace;padding:8px;border-radius:8px;border:1px solid var(--ct-b);background:var(--bg,transparent);color:inherit;resize:vertical}
.ad-err{font-size:12.5px;color:var(--danger,#c62828)}
/* Pick from preview: the hovered part is ringed and a small label names its color. */
.rx-prev.picking [data-var]{cursor:crosshair}
.rx-prev.picking [data-var].pk-hot{outline:2px dashed var(--warn,#F2C46D);outline-offset:2px}
.pk-tip{position:fixed;z-index:70;pointer-events:none;background:var(--ct-e);color:var(--text,inherit);border:1px solid var(--ct-b);border-radius:8px;padding:6px 9px;font-size:12px;box-shadow:0 6px 18px rgba(0,0,0,.35);max-width:260px}
.pk-tip b{font-size:12.5px}.pk-tip code{font:11px ui-monospace,monospace;color:var(--ct-m);margin-left:4px}
.pk-tip i{display:inline-block;width:11px;height:11px;border-radius:3px;vertical-align:-1px;margin-right:5px;border:1px solid var(--ct-b)}
@media (max-width:560px){.ad-row{grid-template-columns:auto minmax(0,1fr);grid-template-areas:"sw nm" "sw val" "sw st"}.ad-st{text-align:left}}
.rx-h .ct-tip[data-tip]::after{white-space:normal;width:max-content;max-width:210px;bottom:auto;top:calc(100% + 6px);text-align:left}
.rx-h{gap:8px;flex-wrap:nowrap}.rx-h>*{flex:none}.rx-h .rx-pk{margin-left:auto;white-space:nowrap}
.rx-cap{flex:none;box-sizing:border-box;font-size:12.5px;color:var(--ct-m);min-height:34px;display:flex;align-items:center}
.rx-cap.on{gap:10px;justify-content:space-between;flex-wrap:nowrap;color:var(--text,inherit);background:var(--ct-e);border:1px solid var(--ct-a);border-radius:10px;padding:4px 4px 4px 12px;line-height:1.35}
.rx-cap.on .ct-btn{flex:none;margin:0}.rx-cap.on>span{flex:1 1 auto;min-width:0}
.rx-cap.on b{color:var(--ct-a)}
/* Picking: the preview keeps an accent ring, and glows for a moment when picking starts. */
.rx-prev.picking{outline:2px solid var(--ct-a);outline-offset:0}
.rx-prev.pk-flash{animation:pk-flash 1.8s ease-out}
@keyframes pk-flash{0%,40%{box-shadow:0 0 0 6px color-mix(in srgb,var(--ct-a) 45%,transparent)}100%{box-shadow:0 0 0 0 transparent}}
@media (prefers-reduced-motion: reduce){.rx-prev.pk-flash{animation:none}}
@media (max-width:560px){.rx-h{flex-wrap:wrap;row-gap:6px}.rx-cap.on{flex-wrap:wrap}}
`;
