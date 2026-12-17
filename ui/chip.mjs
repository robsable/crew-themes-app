// Crew Themes ui/chip.mjs - the Themes chip's panel under the chat box (contributes.sessionControls).
// Kiro Crew draws the chip from app.json ("Themes — <theme in use>", from /chip-status) and only
// loads this file on a click. The panel: the theme in use, favorites, recently used, and a search
// over every installed theme, and a Today row when Theme Calendar has a choice to make. A click
// switches with no reload (live.mjs).
import React, { useState, useEffect } from "react";
import * as sdk from "@kirocrew/app-sdk";
import { rawFetch, errText } from "./transport.mjs";
import { applyLive } from "./live.mjs";
import { actOn, offerText, CAL_URL } from "./calendar.mjs";
import { isBuiltin, builtinOf, colorOf, slugOfColor, BuiltinIcon } from "./builtins.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const ACC = "var(--accent, #5B47D6)", LINE = "var(--border, #8884)";
const CSS = `
.ctc{box-sizing:border-box;width:100%;max-width:340px;min-width:0;padding:10px;display:flex;flex-direction:column;gap:8px;font-size:13px}
.ctc *{box-sizing:border-box}
.ctc .hd{display:flex;align-items:center;gap:6px;min-width:0}
.ctc .hd .nm{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.ctc .lk{margin-left:auto;background:none;border:0;color:${ACC};font:inherit;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;padding:2px 0}
.ctc input{width:100%;border:1px solid ${LINE};border-radius:8px;padding:6px 9px;background:transparent;color:inherit;font:inherit}
.ctc .ls{display:flex;flex-direction:column;max-height:240px;overflow:auto;margin:0 -4px}
.ctc .gp{font-size:10.5px;font-weight:800;letter-spacing:.06em;opacity:.6;padding:6px 8px 2px}
.ctc .it{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:0;background:none;color:inherit;font:inherit;padding:5px 8px;border-radius:6px;cursor:pointer}
.ctc .it:hover{background:color-mix(in srgb, currentColor 8%, transparent)}
.ctc .it.on{font-weight:700;cursor:default}
.ctc .it .ck{margin-left:auto;color:${ACC}}
.ctc .ic{width:22px;height:22px;border-radius:5px;flex:none;object-fit:cover}
.ctc .lt{width:22px;height:22px;border-radius:5px;flex:none;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;background:color-mix(in srgb, currentColor 12%, transparent)}
.ctc .nm2{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ctc .mu{opacity:.7}
.ctc .er{color:var(--danger, #c33)}
.ctc .tdy{display:flex;align-items:center;gap:8px;padding:8px;border-radius:9px;border:1px solid ${ACC};background:color-mix(in srgb, ${ACC} 10%, transparent)}
.ctc .tdy img,.ctc .tdy .lt{width:30px;height:30px;border-radius:7px}
.ctc .tdy b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ctc .tdy small{display:block;opacity:.7;font-size:11.5px}
.ctc .tdy>div{min-width:0;flex:1}
.ctc .tdy button{border:0;border-radius:7px;padding:4px 9px;font:inherit;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.ctc .tdy .p{background:${ACC};color:var(--accent-fg, #fff)}
.ctc .tdy .s{background:none;color:inherit;opacity:.75;padding:4px 2px}`;
// For calendar.mjs's actOn: the same get/post/put shape the app page's transport has.
const T = { get: (p) => rawFetch(p), post: (p, b) => rawFetch(p, "POST", b), put: (p, b) => rawFetch(p, "PUT", b) };

// The theme's icon (gallery, Community or made by you); a letter tile when it has none (remixes, imports).
function Icon({ x }) {
  const [bad, setBad] = useState(false);
  const name = x.name || x.slug || "?";
  if (isBuiltin(x.slug)) return h(BuiltinIcon, { slug: x.slug, size: 22 });
  if (bad) return h("span", { className: "lt", "aria-hidden": true }, name.slice(0, 1).toUpperCase());
  return h("img", { className: "ic", src: `${APP}/logo/${encodeURIComponent(x.slug)}`, alt: "", loading: "lazy", onError: () => setBad(true) });
}

export default function ThemesChip({ onClose }) {
  const nav = typeof sdk.useNavigate === "function" ? sdk.useNavigate() : (p) => { window.location.assign(p); };
  const [themes, setThemes] = useState(null);
  const [home, setHome] = useState({ favorites: [], recent: [] });
  const [cur, setCur] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [off, setOff] = useState(null);   // today's Theme Calendar choice

  useEffect(() => { (async () => {
    const [th, hm, cfg] = await Promise.all([rawFetch("/api/themes"), rawFetch(`${APP}/home`), rawFetch("/api/config/theme")]);
    rawFetch(CAL_URL).then((c) => { if (c.ok) setOff(c.body?.offer || null); });
    if (!th.ok) { setNote(`Could not load your themes: ${errText(th)}`); setThemes([]); return; }
    setThemes([...(th.body?.themes || [])].sort((a, b) => (a.name || a.slug).localeCompare(b.name || b.slug)));
    if (hm.ok) setHome({ favorites: hm.body?.favorites || [], recent: hm.body?.recent || [] });
    if (cfg.ok) setCur(cfg.body?.color || cfg.body?.theme_color || "");
  })(); }, []);

  const go = async (x) => {
    const color = `custom-${x.slug}`;
    setBusy(x.slug); setNote("");
    const r = await rawFetch("/api/config/theme", "PUT", { color });
    if (!r.ok) { setBusy(""); return setNote(`Could not switch: ${errText(r)}`); }
    await rawFetch(`${APP}/history`, "POST", { slug: x.slug, event: "used" });
    setBusy("");
    if (!applyLive(color)) return window.location.reload();
    setCur(color);
  };

  const body = (...kids) => h("div", { className: "ctc" }, h("style", null, CSS), ...kids);
  if (!themes) return body(h("span", { className: "mu" }, "Loading…"));

  const curSlug = slugOfColor(cur);
  const bySlug = new Map(themes.map((x) => [x.slug, x]));
  const curName = bySlug.get(curSlug)?.name || builtinOf(curSlug)?.name || curSlug || "Default";
  const row = (x, k = "") => h("button", { key: k + x.slug, className: `it${x.slug === curSlug ? " on" : ""}`, disabled: x.slug === curSlug || !!busy, onClick: () => go(x) },
    h(Icon, { x }), h("span", { className: "nm2" }, x.name || x.slug), x.slug === curSlug && h("span", { className: "ck" }, "✓"), busy === x.slug && h("span", { className: "ck" }, "…"));
  const nameOf = (s) => bySlug.get(s)?.name || builtinOf(s)?.name || s;
  const today = off && (() => {
    const x = offerText(off, nameOf);
    const act = async (what) => {
      setBusy(`cal:${what}`); setNote("");
      const err = await actOn(T, off, what, cur);
      setBusy("");
      if (err) return setNote(err);
      if (what === "switch" || what === "back") setCur(colorOf(off.theme));
      setOff(null);
    };
    const [mainId, mainLabel] = x.main[0];
    return h("div", { className: "tdy", role: "group", "aria-label": "Theme Calendar" },
      h(Icon, { x: { slug: off.theme, name: nameOf(off.theme) } }),
      h("div", null, h("b", null, off.kind === "back" ? `Back to ${nameOf(off.theme)}?` : off.rule_kind === "weekday" ? nameOf(off.theme) : off.name),
        h("small", null, off.kind === "back" ? `${off.name || "That day"} is over` : off.rule_kind === "weekday" ? `Your ${off.name} theme` : `${off.starts_today ? "Starts today" : "Today"} · Theme Calendar`)),
      h("button", { className: "p", disabled: !!busy, title: mainLabel, onClick: () => act(mainId) }, busy === `cal:${mainId}` ? "…" : off.kind === "back" ? "Switch back" : "Switch"),
      h("button", { className: "s", disabled: !!busy, onClick: () => act(x.more[0][0]) }, x.more[0][1]));
  })();
  const pickList = (slugs) => slugs.map((s) => bySlug.get(s)).filter(Boolean);

  let list;
  if (q) {
    const m = themes.filter((x) => `${x.name} ${x.slug}`.toLowerCase().includes(q.toLowerCase()));
    list = m.length ? m.map((x) => row(x)) : [h("span", { key: "none", className: "mu", style: { padding: "4px 8px" } }, "No match.")];
  } else {
    const favs = pickList(home.favorites);
    const recent = pickList(home.recent).filter((x) => !home.favorites.includes(x.slug)).slice(0, 5);
    list = [
      favs.length > 0 && h("div", { key: "gf", className: "gp" }, "FAVORITES"), ...favs.map((x) => row(x, "f-")),
      recent.length > 0 && h("div", { key: "gr", className: "gp" }, "RECENT"), ...recent.map((x) => row(x, "r-")),
      h("div", { key: "ga", className: "gp" }, `ALL INSTALLED (${themes.length})`), ...themes.map((x) => row(x, "a-")),
    ];
  }

  return body(
    h("div", { className: "hd" }, h("span", { className: "mu" }, "In use"), h("span", { className: "nm" }, curName),
      h("button", { className: "lk", onClick: () => { onClose?.(); nav("/apps/crew-themes"); } }, "Open Crew Themes ›")),
    today,
    h("input", { value: q, onChange: (e) => setQ(e.target.value), placeholder: `Search ${themes.length} installed themes`, "aria-label": "Search installed themes" }),
    h("div", { className: "ls" }, ...list),
    note && h("div", { className: "er" }, note));
}
