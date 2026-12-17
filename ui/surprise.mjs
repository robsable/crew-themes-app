// Crew Themes ui/surprise.mjs - Surprise me: one button picks a theme at random. Try it (the
// app's own 1-minute try, with Keep it / Go back), roll again, or remix it. "Pick from" narrows
// the draw; "Not for me" keeps a theme out of later draws (cleared from Settings).
import React, { useState, useEffect, useMemo, useRef } from "react";
import { useModal, roving, onRove } from "./a11y.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const SKIP_KEY = "crew-themes:surprise-skip";
const POOL_KEY = "crew-themes:surprise-pool";
const MAX_SKIP = 500;

const readSkip = () => { try { const v = JSON.parse(localStorage.getItem(SKIP_KEY) || "[]"); return Array.isArray(v) ? v.filter((s) => typeof s === "string") : []; } catch { return []; } };
export const skipCount = () => readSkip().length;
export const clearSkips = () => { try { localStorage.removeItem(SKIP_KEY); } catch { /* private mode */ } };
const keepSkip = (list) => { try { localStorage.setItem(SKIP_KEY, JSON.stringify(list.slice(0, MAX_SKIP))); } catch { /* private mode */ } };

export function DiceIcon() {
  return h("svg", { viewBox: "0 0 24 24", width: 16, height: 16, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
    h("rect", { x: 3.5, y: 3.5, width: 17, height: 17, rx: 4 }),
    ...[[8.5, 8.5], [15.5, 8.5], [12, 12], [8.5, 15.5], [15.5, 15.5]].map(([cx, cy], i) => h("circle", { key: i, cx, cy, r: 1.25, fill: "currentColor", stroke: "none" })));
}

const POOLS = [["all", "Everything"], ["new", "Not tried yet"], ["favs", "Favorites"], ["installed", "Installed"]];

export function Surprise({ all, cols, installed, used, favs, current, trying, busy, onTry, onRemix, onOpen, onClose }) {
  const [pool, setPool] = useState(() => { try { return localStorage.getItem(POOL_KEY) || "new"; } catch { return "new"; } });
  const [skip, setSkip] = useState(readSkip);
  const [pick, setPick] = useState(null);
  const [rolls, setRolls] = useState([]);        // newest first, this opening only
  const tryBtn = useRef(null);
  const card = useRef(null);
  useModal(card);

  const choices = useMemo(() => {
    const out = new Set(skip);
    const ok = (x) => !out.has(x.slug) && current !== `custom-${x.slug}`;
    if (pool === "new") return all.filter((x) => ok(x) && !used[x.slug]);
    if (pool === "favs") return all.filter((x) => ok(x) && favs.includes(x.slug));
    if (pool === "installed") return all.filter((x) => ok(x) && installed.has(x.slug));
    if (pool.startsWith("col:")) return all.filter((x) => ok(x) && x.group === pool.slice(4));
    return all.filter(ok);
  }, [all, pool, skip, used, favs, installed, current]);

  const roll = (from = choices, not = pick?.slug) => {
    const list = from.length > 1 ? from.filter((x) => x.slug !== not) : from;
    const next = list.length ? list[Math.floor(Math.random() * list.length)] : null;
    if (pick && next) setRolls((r) => [pick, ...r.filter((x) => x.slug !== pick.slug)].slice(0, 6));
    setPick(next);
  };
  // A new draw whenever the pool changes, and on open.
  useEffect(() => { roll(choices, pick?.slug); }, [pool]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { tryBtn.current?.focus(); }, [pick?.slug]);
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const setPoolKept = (p) => { try { localStorage.setItem(POOL_KEY, p); } catch { /* private mode */ } setPool(p); };
  const notForMe = () => {
    if (!pick) return;
    const list = [pick.slug, ...skip.filter((s) => s !== pick.slug)];
    keepSkip(list); setSkip(list);
    roll(choices.filter((x) => x.slug !== pick.slug), pick.slug);
  };

  const groups = cols.map((c) => c.title);
  const status = (x) => (installed.has(x.slug) ? (used[x.slug] ? "installed" : "installed, not used yet") : used[x.slug] ? "tried before" : "you have not tried it yet");
  return h("div", { className: "sp-dim", onClick: (e) => e.target === e.currentTarget && onClose() },
    h("div", { ref: card, className: "sp-card", role: "dialog", "aria-modal": "true", "aria-labelledby": "sp-h" },
      h("button", { className: "sp-x", onClick: onClose, "aria-label": "Close" }, "✕"),
      pick ? h("button", { className: "sp-pv", onClick: () => { onOpen(pick.slug); onClose(); }, title: `Open the ${pick.name} page` },
        h("img", { src: `${APP}/preview/${pick.slug}`, alt: `${pick.name} in dark and light mode` }))
        : h("div", { className: "sp-pv sp-none" }, "No themes left to pick from here."),
      h("div", { className: "sp-b" },
        pick && h("div", { className: "sp-r" },
          h("img", { className: "sp-logo", src: `${APP}/logo/${pick.slug}`, alt: "" }),
          h("div", { className: "sp-name" }, h("div", { className: "ct-muted", style: { fontSize: 12 } }, h(DiceIcon), " Your surprise"),
            h("b", { id: "sp-h" }, pick.name), h("span", { className: "ct-muted" }, ` · ${pick.group} · ${status(pick)}`)),
          h("span", { className: "sp-chips" }, (pick.palette?.dark || []).concat(pick.palette?.light || []).slice(0, 6).map((c, i) => h("i", { key: i, style: { background: c } })))),
        h("div", { className: "sp-r sp-acts" },
          h("button", { ref: tryBtn, className: "ct-btn p", disabled: !pick || !!busy || trying, title: trying ? "Finish the theme you are trying first" : "Switch to it for a minute, then keep it or go back",
            onClick: () => onTry(pick) }, busy && pick && busy === pick.slug ? "Getting it…" : "Try it"),
          h("button", { className: "ct-btn", disabled: choices.length < 2, onClick: () => roll() }, h(DiceIcon), " Roll again"),
          h("button", { className: "ct-btn ct-rx", disabled: !pick, onClick: () => { onRemix(pick.slug); onClose(); } }, "✎ Remix"),
          h("button", { className: "ct-link ct-muted sp-skip", disabled: !pick, onClick: notForMe, title: "Leave it out of later surprises (undo in Settings)" }, "Not for me")),
        h("div", { className: "sp-fl", role: "radiogroup", "aria-label": "Pick from", onKeyDown: onRove },
          h("b", null, "Pick from"),
          POOLS.map(([id, label], i) => h("button", { key: id, role: "radio", "aria-checked": pool === id, tabIndex: roving(i, POOLS.findIndex(([x]) => x === pool)), className: pool === id ? "on" : "", onClick: () => setPoolKept(id) }, label)),
          h("select", { className: `sp-sel${pool.startsWith("col:") ? " on" : ""}`, value: pool.startsWith("col:") ? pool : "", "aria-label": "A collection",
            onChange: (e) => setPoolKept(e.target.value || "all") },
            h("option", { value: "" }, "A collection…"), groups.map((g) => h("option", { key: g, value: `col:${g}` }, g)))),
        h("div", { className: "sp-foot" },
          rolls.length > 0 && h("span", { className: "sp-rolls" }, "Last rolls:",
            rolls.map((x) => h("button", { key: x.slug, title: x.name, "aria-label": `Back to ${x.name}`, onClick: () => { setRolls((r) => [pick, ...r.filter((y) => y.slug !== x.slug && y.slug !== pick.slug)].slice(0, 6)); setPick(x); } },
              h("img", { src: `${APP}/logo/${x.slug}`, alt: "" })))),
          h("span", { className: "ct-muted sp-note" }, `${choices.length} to pick from · Try it gives you a minute to keep it or go back.`)))));
}

export const SURPRISE_STYLE = `
.sp-dim{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}
.sp-card{position:relative;width:min(760px,100%);max-height:calc(100vh - 32px);overflow:auto;background:linear-gradient(var(--ct-e),var(--ct-e)),var(--bg,#fff);color:var(--text,inherit);border:1px solid var(--ct-b);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.4)}
.sp-x{position:absolute;right:10px;top:10px;z-index:1;width:30px;height:30px;border-radius:50%;border:0;background:rgba(0,0,0,.6);color:#fff!important;cursor:pointer}
.sp-pv{display:block;width:100%;border:0;padding:0;background:var(--ct-h);cursor:pointer;line-height:0}
.sp-pv img{width:100%;aspect-ratio:1200/450;object-fit:cover}
.sp-none{aspect-ratio:1200/450;display:flex;align-items:center;justify-content:center;line-height:1.4;color:var(--ct-m);cursor:default}
.sp-b{padding:16px 20px 14px;display:flex;flex-direction:column;gap:12px}
.sp-r{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.sp-logo{width:48px;height:48px;border-radius:12px;flex:none}
.sp-name{flex:1;min-width:180px}.sp-name b{font-size:20px}.sp-name svg{vertical-align:-3px}
.sp-chips{display:flex;border-radius:6px;overflow:hidden;outline:1px solid var(--ct-b)}.sp-chips i{width:18px;height:18px}
.sp-acts .ct-btn{display:inline-flex;align-items:center;gap:6px}
.sp-skip{margin-left:auto;font-size:12.5px;text-decoration:underline;background:none;border:0;cursor:pointer}
.sp-fl{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12.5px}
.sp-fl b{font-size:11.5px;letter-spacing:.05em;text-transform:uppercase;color:var(--ct-m);margin-right:4px}
.sp-fl button,.sp-sel{padding:4px 11px;border-radius:999px;border:1px solid var(--ct-b);background:transparent;color:inherit;font:inherit;font-size:12.5px;cursor:pointer}
.sp-fl button.on,.sp-sel.on{background:var(--ct-a);border-color:var(--ct-a);color:var(--ct-af);font-weight:600}
.sp-sel{background:var(--ct-e)}
.sp-fl button:focus-visible,.sp-sel:focus-visible,.sp-rolls button:focus-visible,.sp-pv:focus-visible{outline:2px solid var(--ct-a);outline-offset:2px}
.sp-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px}
.sp-rolls{display:flex;align-items:center;gap:6px;color:var(--ct-m)}
.sp-rolls button{border:0;padding:0;background:none;cursor:pointer;line-height:0}.sp-rolls img{width:26px;height:26px;border-radius:6px;opacity:.8}.sp-rolls button:hover img{opacity:1}
.sp-note{margin-left:auto}
.ct-sup{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
@media (max-width:1279px){.ct-sup .sp-lbl{display:none}.ct-sup{padding-left:9px;padding-right:9px}}
@media (max-width:560px){.sp-b{padding:12px 14px}.sp-note{margin-left:0}}
`;
