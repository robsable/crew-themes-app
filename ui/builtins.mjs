// Crew Themes ui/builtins.mjs - the themes that come with Kiro Crew (Monokai, Nord, ...).
//
// Kiro Crew selects one by its id as the theme color (PUT /api/config/theme {color: "monokai"}),
// and the dashboard sets data-theme="<id>-<mode>" on the page ("dark"/"light" for Emerald, the
// default). Their colors are only in the dashboard's stylesheet, so they are read here, the way
// the browser sees them: a hidden element with that data-theme, inside one with the default's.
// That is not a documented app API: if nothing can be read, BUILTINS_READY is false and the
// Built-in tab and the calendar's built-in choices stay hidden.
//
// Wherever the app keeps a theme slug (calendar rules, a remix's basedOn) a built-in is
// "builtin-<id>". Keep this list the same as backend/builtins.py (_build/test_builtins.py checks it).
import React from "react";

const h = React.createElement;

export const PREFIX = "builtin-";
export const BUILTINS = [
  ["emerald", "Emerald", "🌿"], ["monokai", "Monokai", "🎨"], ["solarized", "Solarized", "☀️"],
  ["amber", "Amber", "🔥"], ["dracula", "Dracula", "🔮"], ["nord", "Nord", "🌊"],
  ["rosepine", "Rosé Pine", "🌹"], ["catppuccin", "Catppuccin", "🐱"], ["tokyonight", "Tokyo Night", "🌃"],
  ["gruvbox", "Gruvbox", "🍦"], ["ice", "Ice", "🧊"], ["amoled", "AMOLED", "🖤"], ["kiro", "Kiro", "👻"],
  ["intellij", "IntelliJ", "😶‍🌫️"], ["highcontrast", "High Contrast", "🔆"], ["everforest", "Everforest", "🌲"],
  ["amoled-midnight", "AMOLED Midnight", "🌌"], ["amoled-grey-calm", "AMOLED Grey Calm", "🌑"],
  ["nu-disco", "Nu Disco", "🪩"], ["amethyst-oled", "Amethyst OLED", "💜"], ["colorblind", "Color Blind Safe", "👁️"],
].map(([id, name, emoji]) => ({ id, name, emoji, slug: PREFIX + id }));
const BY_SLUG = new Map(BUILTINS.map((b) => [b.slug, b]));

// The variables a theme's variables.json holds (backend/builtins.py VARS).
export const VARS = ["--bg", "--bg-accent", "--bg-elevated", "--bg-hover", "--card", "--card-fg", "--card-hl", "--panel", "--panel-strong",
  "--chrome", "--text", "--text-strong", "--muted", "--muted-strong", "--muted-fg", "--border", "--border-strong",
  "--border-hover", "--accent", "--accent-fg", "--accent-hover", "--accent-subtle", "--accent-glow", "--ring", "--ok",
  "--ok-fg", "--ok-subtle", "--warn", "--warn-fg", "--warn-subtle", "--danger", "--danger-fg", "--danger-subtle",
  "--info", "--info-fg", "--aim", "--aim-fg", "--aim-subtle", "--clarify", "--clarify-subtle", "--json-key",
  "--json-str", "--json-num", "--json-bool", "--diff-add", "--diff-add-text", "--diff-del", "--diff-del-text",
  "--diff-hunk", "--diff-hunk-text", "--diff-meta-text", "--shadow-sm", "--shadow-md", "--shadow-lg", "--term-bg",
  "--term-fg", "--term-cursor", "--term-selection", "--term-magenta", "--term-cyan"];

export const isBuiltin = (slug) => BY_SLUG.has(slug);
export const builtinOf = (slug) => BY_SLUG.get(slug) || null;
/** The theme color Kiro Crew uses for a slug: "monokai" for builtin-monokai, else custom-<slug>. */
export const colorOf = (slug) => (BY_SLUG.has(slug) ? slug.slice(PREFIX.length) : `custom-${slug}`);
/** The slug for a theme color: builtin-<id> for a built-in, <slug> for custom-<slug>, else "". */
export const slugOfColor = (c) => (!c ? "" : c.startsWith("custom-") ? c.slice(7) : BY_SLUG.has(PREFIX + c) ? PREFIX + c : "");

// #abc -> #AABBCC, #abcd -> #AABBCCDD, so the backend's plain-color check takes them.
const longHex = (v) => {
  const m = /^#([0-9a-f]{3,4})$/i.exec(v);
  return (m ? `#${[...m[1]].map((c) => c + c).join("")}` : v).toUpperCase().replace(/^RGB/, "rgb");
};
const norm = (v) => { const s = String(v || "").trim(); return /^#[0-9a-f]+$/i.test(s) ? longHex(s) : s; };

const cache = new Map();   // id -> {dark, light} (every VARS value), or null
/** Every variable of one built-in, dark and light, as the dashboard draws it. */
export function readVars(id) {
  if (cache.has(id)) return cache.get(id);
  let out = null;
  try {
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none";
    document.body.appendChild(host);
    out = {};
    for (const mode of ["dark", "light"]) {
      const outer = document.createElement("div"); outer.dataset.theme = mode;           // Emerald, the default
      const el = document.createElement("div"); el.dataset.theme = id === "emerald" ? mode : `${id}-${mode}`;
      outer.appendChild(el); host.appendChild(outer);
      const s = getComputedStyle(el);
      out[mode] = Object.fromEntries(VARS.map((v) => [v, norm(s.getPropertyValue(v))]).filter(([, x]) => x));
    }
    host.remove();
    if (!["dark", "light"].every((m) => out[m]["--bg"] && out[m]["--text"] && out[m]["--accent"])) out = null;
  } catch { out = null; }
  cache.set(id, out);
  return out;
}

/** The built-ins whose colors could be read (all of them, on a Kiro Crew with its stylesheet). */
export function readableBuiltins() {
  return BUILTINS.filter((b) => readVars(b.id));
}

/** A remix base for RemixView, like a gallery pack: name, slug, palette [bg, card, accent, text]. */
export function builtinBase(slug) {
  const b = builtinOf(slug);
  const v = b && readVars(b.id);
  if (!v) return null;
  const four = (m) => ["--bg", "--card", "--accent", "--text"].map((k) => (/^#[0-9A-F]{6}$/i.test(v[m][k]) ? v[m][k] : v[m][k].slice(0, 7)));
  return { slug, name: b.name, emoji: b.emoji, version: "", builtin: { id: b.id, variables: v }, palette: { dark: four("dark"), light: four("light") } };
}

// A small dashboard in one mode of the theme: side list, two messages, a box.
export function MiniDash({ v }) {
  const c = (k, d = "#888") => v[k] || d;
  const bar = (bg, w, extra) => h("b", { style: { background: bg, width: w, ...extra } });
  return h("div", { className: "bi-mini", style: { background: c("--bg"), borderColor: c("--border") } },
    h("i", { className: "bi-side", style: { background: c("--panel", c("--bg")), borderColor: c("--border") } }, bar(c("--accent")), bar(c("--muted")), bar(c("--muted"))),
    h("i", { className: "bi-msg", style: { background: c("--card"), borderColor: c("--border") } }, bar(c("--text"), "70%"), bar(c("--muted"), "45%")),
    h("i", { className: "bi-msg me", style: { background: c("--accent") } }, bar(c("--accent-fg", "#000"), "60%")),
    h("i", { className: "bi-box", style: { background: c("--card"), borderColor: c("--border") } }, bar(c("--accent"), 16, { marginLeft: "auto" })));
}

/** A square icon for a built-in, where gallery themes show their logo. */
export function BuiltinIcon({ slug, size = 36, mode = "dark" }) {
  const b = builtinOf(slug), v = b && readVars(b.id);
  const st = { width: size, height: size, borderRadius: Math.round(size / 4), flex: "none", display: "inline-grid", placeItems: "center", fontSize: size * 0.5 };
  if (!v) return h("span", { className: "tc-lt", style: st, "aria-hidden": true }, (b?.name || "?").slice(0, 1));
  const m = v[mode];
  return h("span", { "aria-hidden": true, style: { ...st, background: m["--bg"], border: `2px solid ${m["--accent"]}`, boxSizing: "border-box" } }, b.emoji);
}

export const BUILTIN_STYLE = `
.bi-mini{position:relative;height:74px;border-radius:7px;border:1px solid;overflow:hidden}
.bi-mini i{position:absolute;display:block;border:1px solid transparent;border-radius:4px}
.bi-mini b{display:block;height:4px;border-radius:2px;margin:4px 5px}
.bi-side{left:0;top:0;bottom:0;width:24%;border-radius:0!important}
.bi-side b{margin:6px 4px}
.bi-msg{left:30%;right:8%;top:8px;height:22px}
.bi-msg.me{left:46%;right:6%;top:34px;height:14px;border:none!important}
.bi-box{left:30%;right:6%;bottom:6px;height:14px}
.bi-box b{margin-top:4px}
`;
