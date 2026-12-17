// Crew Themes ui/remix.mjs - the Remix screen: pick four colors per mode (or a starting
// idea), fonts from other gallery themes, and which parts of the art to keep; see it live;
// save it as a new theme. The backend builds the folder (/remix); the page installs it
// through the gateway's own /api/themes/install, so the normal validator checks it.

import React, { useState, useEffect, useMemo, useRef } from "react";
import { errText } from "./transport.mjs";
import { useModal, roving, onRove } from "./a11y.mjs";
import { noteInstalled } from "./live.mjs";
import { BuiltinIcon } from "./builtins.mjs";
import { FontPick, faceFor, FONTPICK_STYLE } from "./fontpick.mjs";
import { AdvancedColors, JsonPanel, ADVANCED_STYLE, ANCHOR_OF, nameOf, hexOf } from "./advanced.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const ANCH = [["bg", "Background"], ["card", "Card"], ["accent", "Accent"], ["text", "Text"]];

// Starting ideas: [bg, card, accent, text] for dark, then light.
const IDEAS = [
  ["Sunset", ["#0E1316", "#182126", "#FF8A5B", "#E6EEF0"], ["#FFF7F1", "#FFFFFF", "#C2410C", "#2B1C14"]],
  ["Mint", ["#0D1614", "#16231F", "#5EE6B8", "#E3F2EC"], ["#F3FBF8", "#FFFFFF", "#0F7A5C", "#10241D"]],
  ["Berry", ["#160E17", "#241726", "#E46BC2", "#F2E6F0"], ["#FBF4F9", "#FFFFFF", "#A3247F", "#2A1427"]],
  ["Gold", ["#14110A", "#221D12", "#F2C14E", "#F3EEDF"], ["#FBF8EF", "#FFFFFF", "#8A5D00", "#2A2210"]],
  ["Mono", ["#111214", "#1C1D20", "#D6D8DC", "#ECEDEF"], ["#F6F6F7", "#FFFFFF", "#33363B", "#16171A"]],
  ["High contrast", ["#000000", "#101010", "#FFD400", "#FFFFFF"], ["#FFFFFF", "#FFFFFF", "#0033CC", "#000000"]],
  ["Ocean", ["#0A1420", "#122033", "#4FB3FF", "#E2EEF8"], ["#F2F8FD", "#FFFFFF", "#0B63B0", "#0E1E2E"]],
  ["Forest", ["#0E1410", "#17211A", "#7BC67E", "#E4EEE4"], ["#F4F8F2", "#FFFFFF", "#2E7D32", "#142016"]],
  ["Lavender", ["#13111C", "#1E1B2B", "#B79CFF", "#ECE8F7"], ["#F7F5FD", "#FFFFFF", "#6A4BC4", "#1D1830"]],
  ["Coffee", ["#15100C", "#211913", "#D4A373", "#F1E8DF"], ["#FAF5EF", "#FFFFFF", "#8B5A2B", "#2A1E15"]],
  ["Cherry", ["#160B0D", "#241316", "#FF5C7A", "#F5E4E7"], ["#FDF4F5", "#FFFFFF", "#C0143C", "#2A1016"]],
  ["Slate", ["#0F1217", "#191D24", "#8AA4C8", "#E3E7EE"], ["#F4F6F9", "#FFFFFF", "#3B5578", "#161B24"]],
  ["Neon", ["#07070D", "#111120", "#39FF14", "#E8E8FF"], ["#F7F7FF", "#FFFFFF", "#6A00F4", "#12121F"]],
  ["Sand", ["#16140F", "#221F17", "#E0C48A", "#F2EDE2"], ["#FBF7EE", "#FFFFFF", "#8A6A1F", "#2A241A"]],
];

// --- the first-visit guide: a checklist on the left edge (in place of the Browse tree) ---
// It opens by itself on the first Remix and stays closed once closed; "Guide" reopens it.
// Each step ticks itself off from what the person did; "Show me" scrolls to that control
// and rings it for a moment.
const GUIDE_KEY = "crew-themes:remix-guide";
export const guideWanted = () => { try { return localStorage.getItem(GUIDE_KEY) !== "closed"; } catch { return true; } };
export const rememberGuide = (open) => { try { localStorage.setItem(GUIDE_KEY, open ? "open" : "closed"); } catch { /* private mode: it just opens again */ } };

function showMe(id) {
  const el = document.querySelector(`[data-tour="${id}"]`);
  if (!el) return;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  el.classList.remove("rx-ring");
  void el.offsetWidth;   // restart the ring if it is already showing
  el.classList.add("rx-ring");
  setTimeout(() => el.classList.remove("rx-ring"), 2400);
}

// --- the first-visit tour: a spotlight on one part of the screen at a time, with Next ---
// It runs once, the first time the Remix screen opens; "Take the tour" runs it again.
const TOUR_KEY = "crew-themes:remix-tour";
const tourWanted = () => { try { return localStorage.getItem(TOUR_KEY) !== "done"; } catch { return false; } };
const tourDone = () => { try { localStorage.setItem(TOUR_KEY, "done"); } catch { /* private mode */ } };
const TOUR = [
  { id: "preview", title: "Live preview", text: "Your theme in dark and light mode. It changes as you go, and nothing is saved until you press Save." },
  { id: "idea", title: "Start from an idea", text: "Click a color set for a quick new look. You can fine-tune it next." },
  { id: "colors", title: "Fine-tune colors", text: "Basic: background, card, accent and text, for dark and light; the other colors follow them. Advanced: every color on its own. ◎ Pick finds the color of any part of the preview you point at." },
  { id: "checks", title: "Keep it easy to read", text: "Green dots mean the text is easy to read. A yellow ▲ means some people will find it hard: pick colors further apart." },
  { id: "fonts", title: "Fonts and art", text: "Use a font from any theme in the gallery. Under the preview, choose which of the theme's art, scenes and sounds to keep." },
  { id: "save", title: "Save it", text: "Save and use switches to it now. Your remix goes into Remixes, where you can edit it, export it as a .zip or delete it. The checklist on the left keeps track of where you are." },
];

// Step -1 is the welcome card: what Remix is and how long the tour takes, before any spotlight.
function Tour({ onEnd, base, welcome = true }) {
  const root = useRef(null);
  useModal(root, ".rx");
  const [i, setI] = useState(welcome ? -1 : 0);
  const [box, setBox] = useState(null);
  const next = useRef(null);
  const step = TOUR[i];
  const last = i === TOUR.length - 1;
  const end = () => { tourDone(); onEnd(); };
  useEffect(() => {
    if (!step) { next.current?.focus(); return undefined; }
    const el = document.querySelector(`[data-tour="${step.id}"]`);
    if (!el) { setBox(null); return undefined; }
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    const measure = () => { const r = el.getBoundingClientRect(); setBox({ top: r.top, left: r.left, width: r.width, height: r.height }); };
    measure();
    const later = setTimeout(measure, still ? 0 : 450);   // after the smooth scroll settles
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    next.current?.focus();
    return () => { clearTimeout(later); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") { e.preventDefault(); end(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); last ? end() : setI(i + 1); }
      else if (e.key === "ArrowLeft" && i > (welcome ? -1 : 0)) { e.preventDefault(); setI(i - 1); }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  });
  if (!step) {
    return h("div", { ref: root, className: "rx-tour" }, h("div", { className: "rx-dim" }),
      h("div", { className: "rx-wel", role: "dialog", "aria-modal": "true", "aria-labelledby": "rx-wel-h" },
        base.builtin ? h(BuiltinIcon, { slug: base.slug, size: 56 }) : h("img", { src: `${APP}/logo/${base.slug}`, alt: "" }),
        h("h2", { id: "rx-wel-h" }, "Welcome to Remix"),
        h("p", null, base.builtin ? `Make ${base.name} your own: new colors and new fonts. Nothing changes until you press Save.` : `Make ${base.name} your own: new colors, new fonts, keep the art you like. Nothing changes until you press Save.`),
        h("p", { className: "rx-wm" }, `A quick look around · ${TOUR.length} stops · about a minute`),
        h("div", { className: "rx-wb" },
          h("button", { className: "ct-link ct-muted", onClick: end }, "Skip, I'll explore"),
          h("button", { ref: next, className: "ct-btn p", onClick: () => setI(0) }, "Show me around"))));
  }
  const W = 320, pad = 6, vw = window.innerWidth, vh = window.innerHeight;
  const hole = box && { top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 };
  let tip = { top: vh / 2 - 90, left: vw / 2 - W / 2 };
  if (hole) {
    const left = Math.max(12, Math.min(hole.left, vw - W - 12));
    if (vh - (hole.top + hole.height) > 200) tip = { top: hole.top + hole.height + 12, left };
    else if (hole.top > 200) tip = { bottom: vh - hole.top + 12, left };
    else if (vw - (hole.left + hole.width) > W + 24) tip = { top: Math.max(12, hole.top), left: hole.left + hole.width + 12 };
    else tip = { top: Math.max(12, hole.top), left: Math.max(12, hole.left - W - 12) };
  }
  return h("div", { ref: root, className: "rx-tour" },
    hole ? h("div", { className: "rx-hole", style: hole }) : h("div", { className: "rx-dim" }),
    h("div", { className: "rx-tip", role: "dialog", "aria-modal": "true", "aria-labelledby": "rx-tip-h", style: { ...tip, width: W } },
      h("div", { className: "rx-tn" }, `${i + 1} of ${TOUR.length}`,
        h("span", { className: "rx-dots", "aria-hidden": true }, TOUR.map((s, k) => h("i", { key: s.id, className: k === i ? "on" : k < i ? "past" : "" })))),
      h("h3", { id: "rx-tip-h" }, step.title),
      h("p", null, step.text),
      h("div", { className: "rx-tb" },
        !last && h("button", { className: "ct-link ct-muted", onClick: end }, "Skip the tour"),
        h("span", { style: { flex: 1 } }),
        i > (welcome ? -1 : 0) && h("button", { className: "ct-btn sm", onClick: () => setI(i - 1) }, "Back"),
        h("button", { ref: next, className: "ct-btn sm p", onClick: () => (last ? end() : setI(i + 1)) }, last ? "Start remixing" : "Next"))));
}

function Guide({ steps, onClose }) {
  const now = steps.findIndex((s) => !s.done);
  const [open, setOpen] = useState(null);
  const shown = open ?? now;
  const left = steps.filter((s) => !s.done && !s.optional).length;
  return h("aside", { className: "rx-guide", "aria-label": "Remix guide" },
    h("div", { className: "rx-gh" }, h("b", null, `Remix in ${steps.length} steps`),
      h("button", { className: "rx-gx", onClick: onClose, "aria-label": "Close the guide", title: "Close the guide" }, "×")),
    h("ol", null, steps.map((s, i) => h("li", { key: s.id, className: `${s.done ? "done" : ""}${i === shown ? " now" : ""}`, "aria-current": i === now ? "step" : undefined },
      h("button", { className: "rx-gs", onClick: () => setOpen(i), "aria-expanded": i === shown },
        h("span", { className: "rx-gn", "aria-hidden": true }, s.done ? "✓" : i + 1),
        h("span", { className: "rx-gt" }, h("b", null, s.title, s.optional && h("em", null, " optional")),
          h("small", null, s.done && s.doneText ? s.doneText : s.short))),
      i === shown && h("div", { className: "rx-gd" }, h("p", null, s.hint),
        h("button", { className: "ct-btn sm p", onClick: () => showMe(s.id) }, "Show me"))))),
    h("div", { className: "rx-gf" }, left ? `${left} to go. Nothing is saved until step ${steps.length}.` : "All done. Your remix is in Remixes."));
}

// --- color helpers (match backend/remix.py's contrast rule) ---
const toRgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255); };
const lum = (c) => { const f = (x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a, b) => { const A = toRgb(a), B = toRgb(b); if (!A || !B) return 0; const [x, y] = [lum(A), lum(B)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const fgOn = (hex) => (ratio(hex, "#000000") >= ratio(hex, "#FFFFFF") ? "#000000" : "#FFFFFF");
const RECENT_KEY = "crew-themes:recent-colors";
const RECENT_MAX = 12;
export const recentColorCount = () => loadRecent().length;
export const clearRecentColors = () => { try { localStorage.removeItem(RECENT_KEY); } catch { /* private mode */ } };
function loadRecent() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((c) => /^#[0-9A-F]{6}$/.test(c)).slice(0, RECENT_MAX) : [];
  } catch { return []; }
}

// HSL in, HSL out: h 0-360, s and l 0-1.
function toHsl(hex) {
  const c = toRgb(hex) || [0, 0, 0];
  const [r, g, b] = c, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hh * 60, s, l];
}
function fromHsl(hh, s, l) {
  hh = (((hh % 360) + 360) % 360) / 360; s = Math.min(1, Math.max(0, s)); l = Math.min(1, Math.max(0, l));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const t = (x) => { x = (x + 1) % 1; return x < 1 / 6 ? p + (q - p) * 6 * x : x < 0.5 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p; };
  return "#" + [t(hh + 1 / 3), t(hh), t(hh - 1 / 3)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}
// Nudge a color lighter or darker, keeping its hue, until it reads on the other one.
function readable(fg, bg, min = 4.6) {
  if (ratio(fg, bg) >= min) return fg;
  const [hh, s, l0] = toHsl(fg);
  const up = lum(toRgb(bg) || [0, 0, 0]) < 0.18;
  let l = l0;
  for (let i = 0; i < 70 && ratio(fromHsl(hh, s, l), bg) < min; i++) l += up ? 0.015 : -0.015;
  return fromHsl(hh, s, l);
}
// Every idea passes the two checks under the preview before it is offered.
const fix = ([bg, card, accent, text]) => [bg, card, readable(accent, bg), readable(text, card)];
const towards = (from, to, amt) => from + ((((to - from) % 360) + 540) % 360 - 180) * amt;

/** Six looks worked out from the theme's own four colors per mode: [name, dark, light]. */
function variations(start) {
  const hx = (c) => fromHsl(...c);
  const look = (bgFn, accFn, txtFn = (c) => c) => ["dark", "light"].map((m) => {
    const dark = m === "dark";
    const [bg, card, ac, tx] = ["bg", "card", "accent", "text"].map((k) => toHsl(start[m][k]));
    return fix([hx(bgFn(bg, dark, 0)), hx(bgFn(card, dark, 1)), hx(accFn(ac, dark)), hx(txtFn(tx, dark))]);
  });
  // Set the hue outright: halfway from blue to orange runs through pink, which reads neither.
  const tint = (target) => (c, dark) => [target, Math.max(c[1], dark ? 0.2 : 0.4), c[2]];
  // An accent already on that side of the wheel only leans a little further.
  const near = (a, b, span) => Math.abs(towards(a, b, 1) - a) <= span;
  const hue = (target) => (c) => [near(c[0], target, 60) ? towards(c[0], target, 0.5) : target, Math.max(c[1], 0.7), c[2]];
  const textTo = (target) => (c) => [target, Math.min(c[1] + 0.1, 0.3), c[2]];
  // A split step (150, not 180) so Opposite is not the same as Warmer for blue themes.
  const flip = (c) => [c[0] + 150, c[1], c[2]];
  const own = [["bg", "card", "accent", "text"].map((k) => start.dark[k]), ["bg", "card", "accent", "text"].map((k) => start.light[k])];
  const far = (a, b) => [0, 1].reduce((sum, m) => sum + a[m].reduce((s2, c, i) => {
    const x = toRgb(c), y = toRgb(b[m][i]);
    return s2 + Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * (i === 2 ? 2 : 1);   // the accent counts double
  }, 0), 0);
  // Skip a look that is nearly the theme itself or another look already offered.
  const keep = [];
  for (const v of all()) if (far([v[1], v[2]], own) > 0.45 && keep.every((k) => far([v[1], v[2]], [k[1], k[2]]) > 0.45)) keep.push(v);
  return keep;
  function all() { return [
    ["Warmer", ...look(tint(28), hue(22), textTo(28))],
    ["Cooler", ...look(tint(212), hue(205), textTo(212))],
    ["Softer", ...look((c, dark) => [c[0], c[1] * 0.5, dark ? c[2] + 0.04 : c[2]], (c) => [c[0], c[1] * 0.5, c[2]],
      (c, dark) => [c[0], c[1] * 0.5, dark ? Math.min(c[2], 0.84) : Math.max(c[2], 0.2)])],
    ["Bolder", ...look((c, dark, i) => [c[0], c[1], dark ? c[2] * (i ? 0.75 : 0.55) : c[2]], (c) => [c[0], Math.min(1, c[1] * 1.3 + 0.2), c[2]],
      (c, dark) => [c[0], c[1], dark ? Math.max(c[2], 0.95) : Math.min(c[2], 0.08)])],
    ["Deeper", ...look((c, dark, i) => (dark ? [c[0], Math.min(c[1] + 0.1, 0.5), i ? 0.09 : 0.04] : [c[0], Math.max(c[1], 0.35), i ? 1 : 0.93]), (c) => c)],
    ["Opposite", ...look(flip, flip, flip)],
  ]; }
}

/** A fresh random set: one base hue, and an accent beside it or across from it. */
function surprise() {
  const base = Math.random() * 360, acc = base + [0, 30, 150, 180, 210, -30][Math.floor(Math.random() * 6)];
  const as = 0.6 + Math.random() * 0.35;
  return [fix([fromHsl(base, 0.28, 0.07), fromHsl(base, 0.26, 0.11), fromHsl(acc, as, 0.64), fromHsl(base, 0.15, 0.92)]),
          fix([fromHsl(base, 0.5, 0.97), "#FFFFFF", fromHsl(acc, as, 0.38), fromHsl(base, 0.3, 0.12)])];
}

function rotate(hex, deg) {
  const c = toRgb(hex); if (!c || !deg) return hex;
  const [r, g, b] = c, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return hex;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hh = ((hh / 6) * 360 + deg + 360) % 360 / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const t = (x) => { x = (x + 1) % 1; return x < 1 / 6 ? p + (q - p) * 6 * x : x < 0.5 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p; };
  return "#" + [t(hh + 1 / 3), t(hh), t(hh - 1 / 3)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}

// The preview draws real chat parts from the full palette `p`; each part is tagged with the
// color it shows (data-var), so Pick from preview can name it without guessing.
function Mock({ name, crew, a, p, mode, sansF, monoF }) {
  const c = (v, fb) => p?.[v] || fb;
  const afg = c("--accent-fg", fgOn(a.accent));
  const line = `1px solid ${c("--border", mode === "dark" ? "#ffffff1f" : "#0000001a")}`;
  // The app's own stand-ins for colors a theme leaves out: made readable on the card, like the theme's own.
  const card = c("--card", a.card), green = readable("#33AA33", card), red = readable("#CC3333", card);
  return h("div", { className: "rx-mock", "data-mode": mode, "data-var": "--bg", style: { background: c("--bg", a.bg), color: c("--text", a.text), fontFamily: sansF } },
    h("div", { className: "rx-bar", "data-var": "--bg-elevated", style: { borderBottom: `2px solid ${c("--accent", a.accent)}`, background: c("--bg-elevated", mode === "light" ? a.card : "transparent") } },
      h("span", { "data-var": "--text-strong", style: { color: c("--text-strong", a.text) } }, crew), h("span", { "data-var": "--muted", style: { color: c("--muted", a.text), opacity: p ? 1 : 0.75 } }, mode)),
    h("div", { className: "rx-pad" },
      h("div", { className: "rx-me", "data-var": "--accent", style: { background: c("--accent", a.accent), color: afg } }, h("span", { "data-var": "--accent-fg" }, "Can you tidy up the build script?")),
      h("div", { className: "rx-bot", "data-var": "--card", style: { background: c("--card", a.card), color: c("--card-fg", a.text), border: line } },
        h("span", { "data-var": "--card-fg" }, "Done. I split it into three steps. "), h("span", { "data-var": "--accent", style: { color: c("--accent", a.accent), textDecoration: "underline" } }, "See the diff"),
        h("code", { "data-var": "--panel", style: { background: c("--panel", a.bg), borderLeft: `3px solid ${c("--accent", a.accent)}`, fontFamily: monoF } },
          h("span", { "data-var": "--json-key", style: { color: c("--json-key") } }, "const"), " steps = ", h("span", { "data-var": "--json-num", style: { color: c("--json-num") } }, "3"),
          "; log(", h("span", { "data-var": "--json-str", style: { color: c("--json-str") } }, '"tidy"'), ");"),
        h("div", { className: "rx-diff" },
          h("span", { "data-var": "--diff-add-text", style: { color: c("--diff-add-text", green), background: c("--diff-add") } }, "+ 3 steps"),
          h("span", { "data-var": "--diff-del-text", style: { color: c("--diff-del-text", red), background: c("--diff-del") } }, "− 1 script"),
          h("span", { "data-var": "--ok", style: { color: c("--ok", green) } }, "✓ Tests pass"))),
      h("div", { "data-var": "--muted", style: { color: c("--muted", a.text), opacity: p ? 1 : 0.65, fontSize: 12 } }, "Thinking…")),
    h("div", { className: "rx-in", "data-var": "--card", style: { background: c("--card", a.card), border: line } },
      h("span", { "data-var": "--muted", style: { color: c("--muted", a.text), opacity: p ? 1 : 0.75 } }, `Message ${name || "Remix"}…`),
      h("span", { className: "rx-send", "data-var": "--accent", style: { background: c("--accent", a.accent), color: afg } }, "Send")));
}

function Check({ label, value, mode }) {
  const ok = value >= 4.5;
  return h("span", { className: "rx-chk", title: ok ? "Easy to read (4.5 : 1 or more)" : "Hard to read for some people (under 4.5 : 1)" },
    h("span", { className: ok ? "rx-ok" : "rx-warn" }, ok ? "●" : "▲"), h("b", null, label), ` ${value.toFixed(1)} : 1 · ${mode}`);
}

export function RemixView({ t, base, edit, installed, busy, setBusy, onDone, onCancel, onUse, setMsg, guide, setGuide }) {
  const start = { dark: Object.fromEntries(ANCH.map(([k], i) => [k, base.palette?.dark?.[i] || "#000000"])),
                  light: Object.fromEntries(ANCH.map(([k], i) => [k, base.palette?.light?.[i] || "#FFFFFF"])) };
  // Edit: open a saved remix with what it was made from (Remixes keeps that recipe).
  const rc = edit?.recipe || null;
  const [name, setName] = useState(edit ? edit.name : `${base.name} Remix`);
  // Crew name: "" follows the Name ("<NAME> CREW") until the person types their own.
  const autoCrew = (n) => `${(n || "Remix").trim().toUpperCase()} CREW`;
  const [crewName, setCrewName] = useState(() => (rc?.crewName && rc.crewName !== autoCrew(rc.name) ? rc.crewName : ""));
  const crew = crewName.trim() || autoCrew(name);
  const [cols, setCols] = useState(() => (rc ? { dark: { ...start.dark, ...(rc.colors?.dark || {}) }, light: { ...start.light, ...(rc.colors?.light || {}) } } : start));
  const [hue, setHue] = useState(0);
  const [fonts, setFonts] = useState({ sans: rc?.fonts?.sans || "", mono: rc?.fonts?.mono || "" });
  const [fontList, setFontList] = useState([]);
  const [keep, setKeep] = useState({ loader: true, overlays: true, audio: true, ...(rc?.keep || {}) });
  const [tour, setTour] = useState(() => !edit && tourWanted());
  const [idea, setIdea] = useState("");
  const [saved, setSaved] = useState(null);
  const [tuned, setTuned] = useState(false);     // a color or the shift was changed by hand
  const [everSaved, setEverSaved] = useState(null);
  // Advanced colors: single colors set by hand, on top of what follows the four basic ones.
  const [vars, setVars] = useState(() => ({ dark: { ...(rc?.vars?.dark || {}) }, light: { ...(rc?.vars?.light || {}) } }));
  const [cmode, setCmode] = useState(() => (rc?.vars && (Object.keys(rc.vars.dark || {}).length || Object.keys(rc.vars.light || {}).length) ? "advanced" : "basic"));
  const [pal, setPal] = useState({ dark: {}, light: {} });   // every color as it follows the basic ones (from /remix/palette)
  const [picking, setPicking] = useState(false);
  const [tip, setTip] = useState(null);
  const [focus, setFocus] = useState("");
  const [jsonOpen, setJsonOpen] = useState(false);
  const hot = useRef(null);
  useEffect(() => { (async () => { const r = await t.get(`${APP}/fonts`); if (r.ok) setFontList(r.body.fonts || []); })(); }, [t]);

  const shown = useMemo(() => ({
    dark: Object.fromEntries(Object.entries(cols.dark).map(([k, v]) => [k, rotate(v, hue)])),
    light: Object.fromEntries(Object.entries(cols.light).map(([k, v]) => [k, rotate(v, hue)])),
  }), [cols, hue]);
  useEffect(() => {
    const id = setTimeout(async () => {
      const r = await t.post(`${APP}/remix/palette`, { base: base.slug, builtin: base.builtin, colors: shown });
      if (r.ok && r.body?.dark) setPal(r.body);
      else if (!r.ok) setMsg({ tone: "danger", text: `Could not load the theme's colors: ${errText(r)}` });
    }, 200);
    return () => clearTimeout(id);
  }, [t, base.slug, shown]);
  // The full palette the preview and the checks use: what follows, plus the colors set by hand.
  const full = useMemo(() => Object.fromEntries(["dark", "light"].map((m) => [m, Object.keys(pal[m] || {}).length
    ? { ...pal[m], "--bg": shown[m].bg, "--card": shown[m].card, "--accent": shown[m].accent, "--text": shown[m].text, ...vars[m] } : null])), [pal, vars, shown]);
  const nVars = Object.keys(vars.dark).length + Object.keys(vars.light).length;
  const setVar = (m, v, val) => {
    setSaved(null); setTuned(true);
    if (ANCHOR_OF[v]) { setHue(0); return set(m, ANCHOR_OF[v], hexOf(val)); }   // a basic color: the colors that follow it move too
    setVars((x) => ({ ...x, [m]: { ...x[m], [v]: val } }));
  };
  const resetVar = (v) => {
    setSaved(null);
    if (ANCHOR_OF[v]) { const k = ANCHOR_OF[v]; return setCols((c) => ({ dark: { ...c.dark, [k]: start.dark[k] }, light: { ...c.light, [k]: start.light[k] } })); }
    setVars((x) => { const d = { ...x.dark }, l = { ...x.light }; delete d[v]; delete l[v]; return { dark: d, light: l }; });
  };
  // Pick from preview: hover names the color of the part under the pointer; click opens it in Advanced.
  const unHot = () => { hot.current?.classList.remove("pk-hot"); hot.current = null; };
  const pickMove = (e) => {
    if (!picking) return;
    const el = e.target.closest?.("[data-var]");
    if (el !== hot.current) { unHot(); if (el) { el.classList.add("pk-hot"); hot.current = el; } }
    if (!el) return setTip(null);
    const m = el.closest("[data-mode]")?.dataset.mode || "dark", v = el.dataset.var;
    setTip({ v, m, x: e.clientX, y: e.clientY, val: full[m]?.[v] || "" });
  };
  const pickClick = (e) => {
    if (!picking) return;
    const el = e.target.closest?.("[data-var]");
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    setCmode("advanced"); setFocus(el.dataset.var);
  };
  const prevRef = useRef(null);
  const [flash, setFlash] = useState(false);   // a short glow round the preview when picking starts
  useEffect(() => {
    if (!picking) { unHot(); setTip(null); setFlash(false); return undefined; }
    const k = (e) => { if (e.key === "Escape") { e.preventDefault(); setPicking(false); } };
    window.addEventListener("keydown", k);
    // Bring the preview into view (it sits below the controls on narrow screens) and make it glow.
    const r = prevRef.current?.getBoundingClientRect();
    if (r && (r.top < 0 || r.bottom > window.innerHeight)) prevRef.current.scrollIntoView({ block: "center", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setFlash(true);
    const f = setTimeout(() => setFlash(false), 1800);
    return () => { window.removeEventListener("keydown", k); clearTimeout(f); };
  }, [picking]);
  const copyJson = async () => {
    const out = JSON.stringify({ dark: full.dark || {}, light: full.light || {} }, null, 2);
    try { await navigator.clipboard.writeText(out); setMsg({ tone: "ok", text: "Copied every color as JSON (dark and light), the same shape as a theme's variables.json." }); }
    catch { setJsonOpen(true); setMsg({ tone: "danger", text: "Could not reach the clipboard here. Use Paste JSON → Start from this remix to see the JSON." }); }
  };
  const pasteJson = (got, unknown) => {
    setSaved(null); setTuned(true); setHue(0);
    const nv = { dark: { ...vars.dark }, light: { ...vars.light } }, nc = { dark: { ...cols.dark }, light: { ...cols.light } };
    let n = 0;
    for (const m of ["dark", "light"]) for (const [v, val] of Object.entries(got[m])) {
      if (ANCHOR_OF[v]) { nc[m][ANCHOR_OF[v]] = hexOf(val); n++; }
      else if (val !== pal[m]?.[v]) { nv[m][v] = val; n++; }
    }
    setCols(nc); setVars(nv); setJsonOpen(false); setCmode("advanced");
    setMsg({ tone: unknown.length ? "danger" : "ok", text: `Used ${n} color${n === 1 ? "" : "s"}.${unknown.length ? ` Left out ${unknown.length} this theme does not have: ${unknown.slice(0, 5).join(", ")}${unknown.length > 5 ? "…" : ""}.` : ""}` });
  };
  // The row a recent color goes to, and the recent colors themselves.
  const [target, setTarget] = useState({ m: "dark", k: "accent" });
  const [recent, setRecent] = useState(loadRecent);
  const settle = useRef(null);
  // The color picker reports every step of a drag, so keep a color once it has settled.
  const remember = (v) => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => setRecent((r) => {
      const next = [v.toUpperCase(), ...r.filter((x) => x !== v.toUpperCase())].slice(0, RECENT_MAX);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private mode: kept for this visit only */ }
      return next;
    }), 700);
  };
  useEffect(() => () => clearTimeout(settle.current), []);
  const set = (m, k, v) => { setSaved(null); setIdea(""); setTuned(true); setCols((c) => ({ ...c, [m]: { ...c[m], [k]: v.toUpperCase() } })); };
  const modes = ["dark", "light"];
  // Ideas: six worked out from this theme, a random one, and the ready-made sets.
  const derived = useMemo(() => variations(start), [base.slug]);   // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = useMemo(() => IDEAS.map(([n, d, l]) => [n, fix(d), fix(l)]), []);
  const [lucky, setLucky] = useState(null);
  // Two strips per idea: its dark colors on top, its light colors below.
  const swatch = (d, l) => h("span", { className: "rx-sw2" }, [d, l].map((set, j) =>
    h("span", { key: j, className: "rx-sw" }, set.map((c, i) => h("i", { key: i, style: { background: c } })))));
  const card = ([n, d, l]) => h("button", { key: n, className: `rx-idea${idea === n ? " on" : ""}`, onClick: () => pick(n, d, l) }, swatch(d, l), n);
  const pick = (n, d, l) => { setSaved(null); setIdea(n); setHue(0); setCols({ dark: Object.fromEntries(ANCH.map(([k], i) => [k, d[i]])), light: Object.fromEntries(ANCH.map(([k], i) => [k, l[i]])) }); };
  const changed = (m, k) => shown[m][k] !== start[m][k];

  const save = async (andUse) => {
    setMsg(null); setBusy("remix");
    const r = await t.post(`${APP}/remix`, { base: base.slug, builtin: base.builtin, name, crewName: crew, colors: shown, vars, fonts, keep });
    if (!r.ok) { setBusy(""); return setMsg({ tone: "danger", text: errText(r) }); }
    const inst = await t.post("/api/themes/install", { source: { type: "local", path: r.body.path } });
    setBusy("");
    if (!inst.ok) return setMsg({ tone: "danger", text: `Kiro Crew did not accept the remix: ${errText(inst)}` });
    noteInstalled(r.body.slug);
    await t.post(`${APP}/history`, { slug: r.body.slug, event: "installed" });
    setSaved(r.body);
    setEverSaved(r.body);
    if (andUse) return onUse({ slug: r.body.slug, name: r.body.name });
    setMsg({ tone: "ok", text: `Saved ${r.body.name}. It is in Remixes.` });
    onDone();
  };

  const sans = fontList.filter((f) => f.role === "sans"), mono = fontList.filter((f) => f.role === "mono");
  const famOf = (role, list, own) => (fonts[role] && list.find((f) => f.from === fonts[role])?.family) || own || "";
  const sansF = faceFor("sans", famOf("sans", sans, base.fonts?.[0])), monoF = faceFor("mono", famOf("mono", mono, base.fonts?.[1]));
  const extras = !!(fonts.sans || fonts.mono || !keep.loader || !keep.overlays || !keep.audio);
  const named = name.trim() !== `${base.name} Remix` && name.trim().length >= 2;
  const steps = [
    { id: "name", title: "Name it", short: "Give your theme its own name.", doneText: name.trim(), done: named || !!everSaved,
      hint: "Type a name in the Name box, at the top of the controls. It shows in Remixes and Installed." },
    { id: "idea", title: "Pick an idea", short: "Sunset, Mint, Berry and more.", done: !!idea || tuned || !!everSaved,
      hint: "Click a color set under the preview. It is the quickest way to a new look, and you can change it next." },
    { id: "colors", title: "Fine-tune colors", short: nVars ? `Basic colors, plus ${nVars} advanced.` : "Four colors; the rest follow.", done: tuned || !!everSaved,
      hint: "Basic: change the background, card, accent and text; Shift all colors turns every color at once. Advanced: change any single color. Press ◎ Pick, then point at a part of the preview to find its color. Keep the dots under the preview green so text is easy to read." },
    { id: "fonts", title: "Fonts and art", short: "Fonts, scenes, sounds.", optional: true, done: extras || !!everSaved,
      hint: "Use a font from any theme in the gallery. Under the preview, choose which of the theme's art, scenes and sounds to keep." },
    { id: "save", title: "Save and use", short: "It goes into Remixes.", done: !!everSaved, doneText: everSaved ? "Saved. Export .zip to share it." : "",
      hint: "Save and use switches to it now. It goes into Remixes, where you can edit it later. To share it, press Export .zip and send the file; they add it with Installed → Import .zip." },
  ];
  const closeGuide = () => { rememberGuide(false); setGuide(false); };
  const remix = h("div", { className: "rx" },
    h("div", { className: "rx-left" },
      picking ? h("div", { className: "rx-cap on", role: "status" },
        h("span", null, h("b", null, "◎ Picking a color."), " Point at any part to see its color. Click to edit it."),
        h("button", { className: "ct-btn sm", onClick: () => setPicking(false) }, "Done (Esc)"))
        : h("div", { className: "rx-cap" }, "Live preview. Nothing is saved until you press Save."),
      h("div", { ref: prevRef, className: `rx-prev${picking ? " picking" : ""}${flash ? " pk-flash" : ""}`, "data-tour": "preview", onMouseMove: pickMove, onMouseLeave: () => { unHot(); setTip(null); }, onClickCapture: pickClick },
        h(Mock, { name, crew, a: shown.dark, p: full.dark, mode: "dark", sansF, monoF }), h(Mock, { name, crew, a: shown.light, p: full.light, mode: "light", sansF, monoF })),
      picking && tip && h("div", { className: "pk-tip", style: { left: Math.min(tip.x + 14, window.innerWidth - 270), top: tip.y + 16 } },
        h("i", { style: { background: tip.val } }), h("b", null, nameOf(tip.v)), h("code", null, tip.v),
        h("div", { className: "ct-muted" }, `${tip.m} · ${tip.val}`, vars[tip.m]?.[tip.v] ? " · changed" : ""), h("div", null, "Click to edit ›")),
      h("div", { className: "rx-checks", "data-tour": "checks" },
        ["dark", "light"].flatMap((m) => [
          h(Check, { key: `${m}1`, label: "Text on card", value: ratio(shown[m].text, shown[m].card), mode: m }),
          h(Check, { key: `${m}2`, label: "Accent on background", value: ratio(shown[m].accent, shown[m].bg), mode: m }),
          ...(cmode === "advanced" && full[m] ? [
            h(Check, { key: `${m}3`, label: "Muted on card", value: ratio(hexOf(full[m]["--muted"]), hexOf(full[m]["--card"])), mode: m }),
            h(Check, { key: `${m}4`, label: "Button text", value: ratio(hexOf(full[m]["--accent-fg"]), hexOf(full[m]["--accent"])), mode: m }),
          ] : []),
        ])),
      !base.builtin && h("div", null,
        h("div", { className: "ct-muted", style: { marginBottom: 6 } }, `Keep from ${base.name}`),
        h("div", { className: "rx-keep" },
          h("label", { className: "rx-k on" }, h("input", { type: "checkbox", checked: true, disabled: true }), h("img", { src: `${APP}/logo/${base.slug}`, alt: "" }), "Ghost art and logo"),
          [["loader", "Thinking icons"], ["overlays", "Scenes and top bar"], ["audio", "Sounds"]].map(([k, label]) =>
            h("label", { key: k, className: `rx-k${keep[k] ? " on" : ""}` }, h("input", { type: "checkbox", checked: keep[k], onChange: (e) => { setSaved(null); setKeep({ ...keep, [k]: e.target.checked }); } }), label))),
        h("div", { className: "ct-muted", style: { marginTop: 6 } }, "Art keeps its own colors. Your colors change the dashboard around it.")),
      h("div", null,
        h("div", { className: "ct-muted", style: { marginBottom: 6 } }, "Start from an idea, then fine-tune it with the controls"),
        h("div", { className: "rx-idwrap", "data-tour": "idea" },
          h("div", { className: "rx-idh" }, `From ${base.name}`),
          h("div", { className: "rx-ideas" }, derived.map(card),
            h("button", { key: "surprise", className: `rx-idea rx-lucky${idea === "Surprise" ? " on" : ""}`, title: "A new random set each time",
              onClick: () => { const [d, l] = surprise(); setLucky([d, l]); pick("Surprise", d, l); } },
              lucky ? swatch(lucky[0], lucky[1]) : h("span", { className: "rx-sw rx-rainbow" }), "Surprise me")),
          h("div", { className: "rx-idh" }, "Fresh looks"),
          h("div", { className: "rx-ideas" }, fresh.map(card))))),
    h("div", { className: "rx-right" },
      // Always in view at the top, so the tour and the checklist are easy to bring back.
      h("div", { className: "rx-top" },
        h("b", null, edit ? `Edit ${edit.name}` : `Remix ${base.name}`),
        h("span", { className: "rx-again" },
          h("button", { className: "ct-link ct-muted", onClick: () => setTour("again") }, "Take the tour"),
          !guide && h("button", { className: "ct-link ct-muted", onClick: () => { rememberGuide(true); setGuide(true); } }, "Show the guide"))),
      h("label", { className: "rx-field", "data-tour": "name" }, h("span", null, "Name"),
        h("input", { className: "ct-search", style: { width: "100%", marginLeft: 0 }, value: name, maxLength: 48, onChange: (e) => { setSaved(null); setName(e.target.value); } }),
        edit && name.trim() !== edit.name && h("span", { className: "rx-note" }, `A new name saves a new remix. ${edit.name} stays as it is.`)),
      h("label", { className: "rx-field" }, h("span", null, "Crew name"),
        h("input", { className: "ct-search", style: { width: "100%", marginLeft: 0 }, value: crewName, placeholder: autoCrew(name), maxLength: 48,
          onChange: (e) => { setSaved(null); setCrewName(e.target.value); } }),
        h("span", { className: "rx-note" }, crew.length > 15 ? `Shown at the top of the sidebar. Long names get cut off there (${crew.length} letters; about 15 fit).` : "Shown at the top of the sidebar.")),
      h("div", { className: "rx-box", "data-tour": "colors" },
        h("div", { className: "rx-h" }, h("b", null, "Colors"),
          h("span", { className: "rx-mode", role: "radiogroup", "aria-label": "Color settings", onKeyDown: onRove },
            [["basic", "Basic"], ["advanced", "Advanced"]].map(([id, label], i) => h("button", { key: id, role: "radio", "aria-checked": cmode === id, tabIndex: roving(i, cmode === "advanced" ? 1 : 0), className: cmode === id ? "on" : "", onClick: () => setCmode(id) }, label))),
          h("button", { className: `ct-btn sm rx-pk ct-tip${picking ? " p" : ""}`, "aria-pressed": picking, onClick: () => setPicking(!picking),
            "data-tip": picking ? "Stop picking (Esc)" : "Point at any part of the preview to find and edit its color" }, "◎ Pick"),
          h("button", { className: "ct-link ct-muted ct-tip", "data-tip": "Put every color back to the start", onClick: () => { setCols(start); setHue(0); setIdea(""); setVars({ dark: {}, light: {} }); } }, "Reset")),
        cmode === "advanced" ? h(AdvancedColors, { pal: full.dark ? { dark: full.dark, light: full.light } : { dark: {}, light: {} }, vars, onSet: setVar, onReset: resetVar, focus, onFocused: () => setTimeout(() => setFocus(""), 1800) })
        : h(React.Fragment, null,
        modes.map((m) => h("div", { key: m },
          h("div", { className: "ct-muted", style: { margin: "6px 0 2px" } }, m === "dark" ? "Dark" : "Light"),
          ANCH.map(([k, label]) => h("div", { key: k, className: `rx-row rx-slot${target.m === m && target.k === k ? " pick" : ""}`, onClick: () => setTarget({ m, k }) },
            h("span", { className: "rx-nm" }, label),
            h("input", { type: "color", value: shown[m][k].toLowerCase(), onFocus: () => setTarget({ m, k }),
              onChange: (e) => { setHue(0); setTarget({ m, k }); set(m, k, e.target.value); remember(e.target.value); },
              // Tabbing to the color marks its row, as a click on the row does.
              "aria-label": `${label} (${m})` }),
            h("span", { className: "rx-hex" }, shown[m][k]),
            h("span", { className: "rx-was" }, changed(m, k) ? `was ${start[m][k]}` : "same"))))),
        // Recent colors: the last ones picked by hand, kept on this computer. Click one to put it
        // on the row that is marked (the last one clicked or changed).
        recent.length > 0 && h("div", { className: "rx-recent" },
          h("div", { className: "ct-muted" }, "Recent colors · click one to use it for ",
            h("b", null, `${ANCH.find(([k]) => k === target.k)?.[1] || ""} (${target.m})`)),
          h("div", { className: "rx-chips" }, recent.map((c) => h("button", {
            key: c, className: "rx-chip", title: c, "aria-label": `Use ${c}`, style: { background: c },
            onClick: () => { setHue(0); set(target.m, target.k, c); } })))),
        h("label", { className: "rx-row", style: { marginTop: 8 } }, h("span", { className: "rx-nm" }, "Shift all colors"),
          h("input", { type: "range", min: -180, max: 180, step: 5, value: hue, onChange: (e) => { setSaved(null); setIdea(""); setTuned(true); setHue(Number(e.target.value)); }, style: { flex: 1 } })),
        h("div", { className: "ct-muted" }, nVars ? `The other colors follow these four, except the ${nVars} you set in Advanced.` : "The other colors follow these four."))),
      h("div", { className: "rx-box", "data-tour": "fonts" },
        h("div", { className: "rx-h" }, h("b", null, "Fonts")),
        [["sans", "Text", sans, base.fonts?.[0]], ["mono", "Code", mono, base.fonts?.[1]]].map(([role, label, list, own]) =>
          h(FontPick, { key: role, role, label, list, own, value: fonts[role], onChange: (v) => { setSaved(null); setFonts({ ...fonts, [role]: v }); } })),
        h("div", { className: "ct-muted" }, "Fonts from any theme in the gallery. Their license comes along.")),
      h("div", { className: "ct-muted" }, "Based on ", h("b", null, base.name), ` ${base.version || ""} ${base.builtin ? "built into Kiro Crew. The credit stays with your copy." : `${base.community ? `from Community${base.community.maker ? `, by ${base.community.maker}` : ""}` : "from Kiro Crew Themes"}. The credit and license stay with your copy.`}`),
      h("div", { className: "rx-btns", "data-tour": "save" },
        h("button", { className: "ct-btn p", disabled: !!busy || name.trim().length < 2, onClick: () => save(true) }, busy === "remix" ? "Saving..." : "Save and use"),
        h("button", { className: "ct-btn", disabled: !!busy || name.trim().length < 2, onClick: () => save(false) }, "Save only"),
        saved ? h("a", { className: "ct-btn", href: `${APP}/export/${saved.slug}`, download: `${saved.slug}.zip` }, "Export .zip")
          : h("button", { className: "ct-btn", disabled: true, title: "Save first" }, "Export .zip"),
        h("button", { className: "ct-btn", disabled: !full.dark, onClick: copyJson, title: "Copy every color, dark and light, as JSON" }, "Copy JSON"),
        h("button", { className: "ct-btn", disabled: !full.dark, onClick: () => setJsonOpen(true), title: "Paste colors as JSON, like a theme's variables.json" }, "Paste JSON"),
        h("button", { className: "ct-btn", onClick: onCancel }, "Cancel")),
      jsonOpen && h(JsonPanel, { full: { dark: full.dark || {}, light: full.light || {} }, known: new Set(Object.keys(pal.dark || {})), onApply: pasteJson, onClose: () => setJsonOpen(false) })));
  const screen = guide ? h("div", { className: "rx-wrap" }, h(Guide, { steps, onClose: closeGuide }), remix) : remix;
  return tour ? h(React.Fragment, null, screen, h(Tour, { base, welcome: tour !== "again", onEnd: () => setTour(false) })) : screen;
}

export const REMIX_STYLE = FONTPICK_STYLE + ADVANCED_STYLE + `
.rx{flex:1;display:flex;gap:18px;min-width:0;overflow-y:auto;padding:9px 4px 4px 9px}
.rx-left{flex:1;display:flex;flex-direction:column;gap:12px;min-width:0}
.rx-right{width:360px;flex-shrink:0;display:flex;flex-direction:column;gap:12px;order:-1}  /* controls first: guide, controls, then the preview */
.rx-prev{display:flex;gap:12px;padding:12px;border-radius:12px;border:1px solid var(--ct-b);background:#1a1410}
.rx-mock{flex:1;border-radius:10px;overflow:hidden;font-size:12.5px;display:flex;flex-direction:column;min-width:0}
.rx-bar{display:flex;justify-content:space-between;padding:7px 10px;font-weight:700;letter-spacing:.1em;font-size:10.5px}
.rx-pad{padding:10px;display:flex;flex-direction:column;gap:8px;flex:1}
.rx-me{align-self:flex-end;padding:6px 10px;border-radius:9px;font-weight:600}
.rx-bot{padding:8px 10px;border-radius:9px}
.rx-bot code{display:block;margin-top:6px;padding:5px 8px;border-radius:6px;font:11.5px ui-monospace,monospace}
.rx-in{margin:0 10px 10px;padding:7px 10px;border-radius:8px;display:flex;justify-content:space-between;align-items:center}
.rx-send{padding:3px 10px;border-radius:6px;font-weight:600}
.rx-diff{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;font-size:11.5px}.rx-diff span{padding:1px 5px;border-radius:4px}
.rx-checks{display:flex;gap:8px;flex-wrap:wrap}
.rx-chk{display:flex;gap:6px;align-items:center;padding:4px 10px;border-radius:999px;border:1px solid var(--ct-b);background:var(--ct-e);font-size:12px}
.rx-ok{color:var(--ct-ok)}.rx-warn{color:var(--warn,#B45309)}
.rx-keep{display:flex;gap:10px;flex-wrap:wrap}
.rx-k{display:flex;gap:8px;align-items:center;padding:7px 12px;border:1px solid var(--ct-b);border-radius:10px;background:var(--ct-e);font-size:13px;cursor:pointer}
.rx-k img{width:24px;height:24px;border-radius:6px}
.rx-idwrap{display:flex;flex-direction:column;gap:6px}
.rx-idh{font-size:11.5px;font-weight:600;letter-spacing:.04em;color:var(--ct-m);margin-top:4px}
.rx-ideas{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px}
.rx-sw{outline:1px solid var(--ct-b);outline-offset:-1px}
.rx-rainbow{background:linear-gradient(90deg,#FF6B6B,#FFC24B,#5EE6B8,#4FB3FF,#B79CFF)}
.rx-lucky{border-style:dashed}
.rx-idea{border:1px solid var(--ct-b);border-radius:10px;background:var(--ct-e);padding:8px;font-size:12.5px;text-align:left;cursor:pointer;white-space:nowrap;min-width:0}
.rx-idea.on{border:2px solid var(--ct-a)}
.rx-sw{display:flex;height:24px;border-radius:6px;overflow:hidden;margin-bottom:6px}.rx-sw i{flex:1}
.rx-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--ct-m)}
.rx-box{border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e);padding:12px}
.rx-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:13px}
.rx-sw2{display:flex;flex-direction:column;gap:3px;margin-bottom:6px}.rx-sw2 .rx-sw{height:15px;margin:0}
.rx-row{display:flex;align-items:center;gap:10px;padding:3px 0;font-size:13px}
.rx-slot{margin:0 -6px;padding:3px 6px;border-radius:6px;cursor:pointer}.rx-slot:hover{background:var(--ct-h)}
.rx-slot.pick{background:var(--ct-h);box-shadow:inset 3px 0 0 var(--ct-a)}
.rx-recent{margin-top:8px;display:flex;flex-direction:column;gap:6px}.rx-recent b{color:var(--text,inherit)}
.rx-chips{display:flex;flex-wrap:wrap;gap:6px}
.rx-chip{width:24px;height:24px;border-radius:6px;border:1px solid var(--ct-b);padding:0;cursor:pointer;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
.rx-chip:hover,.rx-chip:focus-visible{outline:2px solid var(--ct-a);outline-offset:1px}
.rx-nm{width:110px;flex-shrink:0}
.rx-row input[type=color]{width:34px;height:24px;border:1px solid var(--ct-b);border-radius:6px;padding:0;background:transparent;cursor:pointer}
.rx-hex{font:12.5px ui-monospace,monospace;color:var(--ct-m);width:70px}
.rx-was{font-size:11.5px;color:var(--ct-m)}
.rx-sel{flex:1;padding:6px 8px;border-radius:8px;border:1px solid var(--ct-b);background:var(--ct-e);color:inherit;font:inherit;font-size:13px}
.rx-btns{display:flex;gap:8px;flex-wrap:wrap}
.rx-btns a{text-decoration:none;display:inline-block}
.rx-top{display:flex;align-items:baseline;gap:10px;font-size:14px}.rx-again{display:flex;gap:12px;margin-left:auto}.rx-again button{font-size:12.5px;text-decoration:underline}
.rx-note{font-size:11.5px;color:var(--ct-m)}
/* The tour: everything dims except the part being explained; the tip sits beside it. */
.rx-tour{position:fixed;inset:0;z-index:60}
.rx-dim{position:absolute;inset:0;background:rgba(0,0,0,.55)}
.rx-hole{position:fixed;border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.55);outline:2px solid var(--ct-a);transition:top .25s,left .25s,width .25s,height .25s;pointer-events:none}
.rx-tip{position:fixed;background:var(--ct-e);color:inherit;border:1px solid var(--ct-b);border-radius:12px;padding:14px 16px 12px;box-shadow:0 12px 36px rgba(0,0,0,.35);box-sizing:border-box}
.rx-tn{display:flex;align-items:center;gap:10px;font-size:11.5px;color:var(--ct-m);font-weight:600;letter-spacing:.04em}
.rx-dots{display:flex;gap:5px}.rx-dots i{width:7px;height:7px;border-radius:4px;background:var(--ct-b)}
.rx-dots i.past{background:var(--ct-a);opacity:.45}.rx-dots i.on{background:var(--ct-a);width:18px}
.rx-wel{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(430px,90vw);box-sizing:border-box;text-align:center;
background:var(--ct-e);color:inherit;border:1px solid var(--ct-b);border-radius:16px;padding:26px 28px 20px;box-shadow:0 18px 50px rgba(0,0,0,.4)}
.rx-wel img{width:56px;height:56px;border-radius:14px}
.rx-wel h2{margin:10px 0 6px;font-size:21px}.rx-wel p{margin:0 0 10px;line-height:1.5}
.rx-wm{font-size:12.5px;color:var(--ct-m)}
.rx-wb{display:flex;gap:18px;justify-content:center;align-items:center;margin-top:16px}.rx-wb .ct-link{font-size:13px;text-decoration:underline}
.rx-tip h3{margin:4px 0 6px;font-size:15.5px}.rx-tip p{margin:0 0 12px;font-size:13px;line-height:1.5}
.rx-tb{display:flex;gap:8px;align-items:center}.rx-tb .ct-link{font-size:12.5px;text-decoration:underline}
@media (prefers-reduced-motion: reduce){.rx-hole{transition:none}}
/* The guide: sits where the Browse tree is, so every Remix control stays in view. */
.rx-wrap{flex:1;display:flex;gap:18px;min-width:0;min-height:0}
.rx-guide{width:250px;flex-shrink:0;align-self:flex-start;border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e);overflow:hidden;font-size:13px}
.rx-gh{display:flex;align-items:center;padding:10px 12px;background:var(--ct-a);color:var(--ct-af)}.rx-gh b{flex:1}
.rx-gx{border:0;background:transparent;color:inherit;font-size:18px;line-height:1;cursor:pointer;padding:0 2px}
.rx-guide ol{list-style:none;margin:0;padding:6px}
.rx-guide li{border-radius:8px}.rx-guide li.now{background:var(--ct-h)}
.rx-gs{display:flex;gap:10px;width:100%;text-align:left;border:0;background:transparent;color:inherit;font:inherit;padding:8px 6px;cursor:pointer;border-radius:8px}
.rx-gn{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11.5px;font-weight:700;border:1.5px solid var(--ct-a);color:var(--ct-a)}
.rx-guide li.done .rx-gn{background:var(--ct-ok);border-color:var(--ct-ok);color:#fff}
.rx-gt{display:flex;flex-direction:column;min-width:0}.rx-gt em{font-style:normal;font-weight:400;color:var(--ct-m);font-size:11.5px}
.rx-gt small{color:var(--ct-m);font-size:12px;margin-top:1px;overflow-wrap:anywhere}
.rx-gd{padding:0 8px 10px 38px}.rx-gd p{margin:0 0 8px;font-size:12.5px;line-height:1.45}
.rx-gf{padding:8px 12px 10px;border-top:1px solid var(--ct-b);color:var(--ct-m);font-size:12px}
.rx-ring{outline:2px solid var(--ct-a);outline-offset:6px;border-radius:6px;animation:rx-ring 1.2s ease-out 2}
@keyframes rx-ring{0%{box-shadow:0 0 0 4px color-mix(in srgb,var(--ct-a) 40%,transparent)}100%{box-shadow:0 0 0 16px transparent}}
@media (prefers-reduced-motion: reduce){.rx-ring{animation:none}}
/* Narrow windows: guide, controls and preview stack instead of squeezing side by side. */
@media (max-width:900px){.rx-wrap{flex-direction:column}.rx-guide{width:auto;align-self:stretch}.rx{flex-direction:column;overflow:visible}.rx-right{width:auto;order:0}.rx-left{order:1}}
@media (max-width:560px){.rx-prev{flex-direction:column}}
`;
