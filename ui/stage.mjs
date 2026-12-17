// Crew Themes ui/stage.mjs - the big preview on a theme's page, and the scene thumbnails under it.
//
// Chat: a sample chat drawn in the theme's own colors, fonts and Thinking icons, with the theme's
// always-on art behind it. Scene: the theme's real idle scene, playing and building up as it will
// after install. Both are the gallery's own files (the app's /overlay route), framed with
// sandbox="allow-scripts" so a scene cannot reach the page; the mode goes in by postMessage, the way
// Kiro Crew tells an installed scene. The thumbnails show each scene as one still frame
// (reducedMotion), so a strip of them costs no animation.

import React, { useState, useEffect, useRef } from "react";
import { faceFor } from "./fontpick.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const overlay = (slug, kind) => `${APP}/overlay/${slug}/${kind}`;
const W = 1530, H = 574;   // the window the preview stands for; the box keeps this shape (as the old 1200x450 picture)
const TOP = 44;            // scenes leave room for the dashboard's top bar; the preview has none

/** The dashboard's own mode right now: its class on <html>, else its saved choice, else the computer's. */
export function dashMode() {
  const c = document.documentElement.classList;
  if (c.contains("dark")) return "dark";
  if (c.contains("light")) return "light";
  let saved = "";
  try { saved = localStorage.getItem("mc-theme") || ""; } catch { /* private mode */ }
  if (saved === "dark" || saved === "light") return saved;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

// The catalog says which preview files a theme really has; an older catalog only has the tags.
export const hasScene = (x) => x?.overlays ? !!x.overlays.scene : (x?.tags || []).includes("idle");
const hasAmbient = (x) => x?.overlays ? !!x.overlays.ambient : (x?.tags || []).includes("always-on");

function useWidth(ref) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return w;
}

// One scene frame. `still` asks for the finished still frame (Reduce motion) instead of the build-up.
function SceneFrame({ slug, kind, mode, still, title, style, query = "", frameRef }) {
  const own = useRef(null);
  const ref = frameRef || own;
  const tell = () => {
    try { ref.current?.contentWindow?.postMessage({ type: "theme:state", mode, muted: true, reducedMotion: !!still }, "*"); } catch { /* gone */ }
  };
  useEffect(tell, [mode, still]); // eslint-disable-line react-hooks/exhaustive-deps
  return h("iframe", {
    ref, src: overlay(slug, kind) + query, title, sandbox: "allow-scripts", referrerPolicy: "no-referrer", loading: "lazy",
    tabIndex: -1, "aria-hidden": true, onLoad: () => { tell(); setTimeout(tell, 250); },
    style: { position: "absolute", border: 0, background: "transparent", pointerEvents: "none", colorScheme: "normal", ...style },
  });
}

const fg = (hex) => {   // black or white text on a color, whichever reads better
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#fff";
  const n = parseInt(m[1], 16), lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.4 ? "#111" : "#fff";
};

// The sample chat, laid out at the full window size and scaled down with the box.
function LiveChat({ x, mode }) {
  const [bg, card, acc, text] = x.palette?.[mode] || (mode === "dark" ? ["#111", "#1c1c1c", "#7aa2ff", "#eee"] : ["#f6f6f6", "#fff", "#3355cc", "#111"]);
  const line = `color-mix(in srgb, ${text} 14%, ${bg})`, mute = `color-mix(in srgb, ${text} 72%, ${bg})`;   // 72%: muted text still reads (4.5:1) on light themes
  const sans = faceFor("sans", x.fonts?.[0]), mono = faceFor("mono", x.fonts?.[1]);
  const name = (x.name || "").toUpperCase();
  const box = (s) => ({ position: "absolute", boxSizing: "border-box", ...s });
  const icons = [1, 2, 3, 4].map((n) => h("img", { key: n, src: `${APP}/loader/${x.slug}/${n}`, alt: "", width: 22, height: 22, onError: (e) => { e.currentTarget.style.display = "none"; } }));
  return h("div", { style: { position: "absolute", inset: 0, fontFamily: sans, color: text } },
    h("div", { style: box({ left: 0, top: 0, width: 250, height: H, background: `color-mix(in srgb, ${card} 70%, ${bg})`, borderRight: `1px solid ${line}`, opacity: 0.96, padding: "20px 12px" }) },
      h("div", { style: { color: mute, fontWeight: 700, fontSize: 14, margin: "0 8px 14px" } }, "Chats"),
      ["Build fix", "Release notes", "Theme ideas"].map((t, i) => h("div", { key: t, style: { padding: "10px 12px", borderRadius: 8, fontSize: 15, background: i ? "transparent" : card } }, t))),
    h("div", { style: box({ left: 250, top: 0, right: 0, height: 50, borderBottom: `1px solid ${line}`, color: acc, fontWeight: 800, fontSize: 15, letterSpacing: ".14em", padding: "16px 26px", whiteSpace: "nowrap", overflow: "hidden" }) }, name.endsWith("CREW") ? name : `${name} CREW`),
    h("div", { style: box({ right: 240, top: 84, padding: "13px 20px", borderRadius: 16, background: acc, color: fg(acc), fontSize: 17 }) }, "Why does build fail on main?"),
    h("div", { style: box({ left: 300, top: 150, width: 620, padding: "16px 20px", borderRadius: 16, background: card, border: `1px solid ${line}`, fontSize: 17, lineHeight: 1.5 }) },
      "The lockfile drifted. Run this, then push again:",
      h("code", { style: { display: "block", marginTop: 10, padding: "10px 14px", borderRadius: 10, background: `color-mix(in srgb, ${text} 7%, ${card})`, fontFamily: mono, fontSize: 15, borderLeft: `3px solid ${acc}` } }, 'const retries = 3; log("pinned deps");')),
    h("div", { style: box({ left: 300, top: 330, display: "flex", gap: 10, alignItems: "center", color: mute, fontSize: 16 }) }, ...icons, "Thinking…"),
    h("div", { style: box({ left: 300, bottom: 28, width: 960, height: 60, borderRadius: 16, background: card, border: `1px solid ${line}`, color: mute, fontSize: 16, padding: "19px 22px" }) },
      `Message ${x.name}…`,
      h("span", { style: { position: "absolute", right: 12, top: 11, padding: "8px 16px", borderRadius: 10, background: acc, color: fg(acc), fontWeight: 700 } }, "Send")));
}

/** The big preview. look = { tab: "chat" | "scene", mode: "dark" | "light" }; onLook keeps it for the next theme. */
const FAST = 4;   // the build-up plays this many times faster; the app's clock goes back to normal speed after it

export function Stage({ x, look, onLook }) {
  const ref = useRef(null);
  const frame = useRef(null);
  const [run, setRun] = useState(0);   // a new number plays the scene again from the start
  const skip = () => { try { frame.current?.contentWindow?.postMessage({ type: "crew-themes:clock", skip: true }, "*"); } catch { /* gone */ } };
  const w = useWidth(ref);
  const s = w ? w / W : 0;
  const scene = hasScene(x);
  const tab = look.tab === "scene" && scene ? "scene" : "chat";
  const bg = x.palette?.[look.mode]?.[0] || (look.mode === "dark" ? "#111" : "#f6f6f6");
  const seg = (items, on, pick) => h("div", { className: "ct-seg", role: "group" },
    items.map(([v, label]) => h("button", { key: v, className: on === v ? "on" : "", "aria-pressed": on === v, onClick: () => pick(v) }, label)));
  return h("div", { className: "ct-stagebox" },
    h("div", { ref, className: "ct-big ct-live", style: { background: bg }, role: "img", "aria-label": `${x.name}: ${tab === "scene" ? "idle scene" : "sample chat"}, ${look.mode} mode` },
      s > 0 && h("div", { style: { position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${s})`, transformOrigin: "0 0" } },
        tab === "scene"
          ? h(SceneFrame, { key: `s-${x.slug}-${run}`, slug: x.slug, kind: "scene", mode: look.mode, title: `${x.name} idle scene`, query: `?rate=${FAST}`, frameRef: frame, style: { left: 0, top: -TOP, width: W, height: H + TOP } })
          : [hasAmbient(x) && h(SceneFrame, { key: `a-${x.slug}`, slug: x.slug, kind: "ambient", mode: look.mode, title: `${x.name} always-on art`, style: { left: 0, top: 0, width: W, height: H } }),
             h(LiveChat, { key: "chat", x, mode: look.mode })]),
      tab === "scene" && h("div", { className: "ct-scenectl" },
        h("button", { onClick: skip, title: "Show the finished scene now" }, "⏭ Skip to the end"),
        h("button", { onClick: () => setRun((n) => n + 1), title: "Play the build-up again" }, "↻ Replay"))),
    h("div", { className: "ct-stagebar" },
      scene && seg([["chat", "Chat"], ["scene", "Scene"]], tab, (v) => onLook({ ...look, tab: v })),
      seg([["dark", "Dark"], ["light", "Light"]], look.mode, (v) => onLook({ ...look, mode: v })),
      h("span", { className: "ct-muted" }, tab === "scene" ? `The idle scene, building up ${FAST}× faster than it does after you step away` : hasAmbient(x) ? "A sample chat, with the theme's always-on art behind it" : "A sample chat in this theme")));
}

/** A thumbnail of a theme's idle scene as one still frame (falls back to its preview picture). */
export function SceneThumb({ x, mode, fallback }) {
  const ref = useRef(null);
  const w = useWidth(ref);
  const s = w ? w / 1200 : 0;
  if (!hasScene(x)) return h("img", { src: fallback, alt: "", loading: "lazy" });
  return h("div", { ref, className: "ct-thumbscene", style: { background: x.palette?.[mode]?.[0] || "transparent" } },
    s > 0 && h("div", { style: { position: "absolute", left: 0, top: 0, width: 1200, height: 450, transform: `scale(${s})`, transformOrigin: "0 0" } },
      h(SceneFrame, { slug: x.slug, kind: "scene", mode, still: true, title: `${x.name} scene`, style: { left: 0, top: -TOP, width: 1200, height: 450 + TOP } })));
}

export const STAGE_STYLE = `
.ct-stagebox{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px}
.ct-live{position:relative;overflow:hidden;aspect-ratio:${W}/${H};max-height:none}
.ct-stagebar{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.ct-seg{display:inline-flex;border:1px solid var(--ct-b);border-radius:8px;overflow:hidden;background:var(--ct-e)}
.ct-seg button{font:inherit;font-size:13.5px;border:0;background:none;padding:6px 13px;color:inherit;cursor:pointer}
.ct-seg button+button{border-left:1px solid var(--ct-b)}
.ct-seg button.on{background:var(--ct-a);color:var(--ct-af,#fff)}
.ct-stagebar .ct-muted{font-size:12.5px}
.ct-scenectl{position:absolute;right:10px;bottom:10px;display:flex;gap:6px}
.ct-scenectl button{font:inherit;font-size:12.5px;border:0;border-radius:999px;padding:5px 11px;background:rgba(0,0,0,.55);color:#fff;cursor:pointer}
.ct-scenectl button:hover{background:rgba(0,0,0,.75)}
.ct-thumbscene{position:relative;overflow:hidden;width:100%;aspect-ratio:1200/450}
`;
