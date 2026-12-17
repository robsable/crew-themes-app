// Crew Themes ui/starter.mjs - Home's Starter picks card ("Pick 3 themes to start"). It shows while
// fewer than 3 custom themes are installed (gallery, Community, remixes, made, imported all count;
// the themes that come with Kiro Crew do not) and Skip was not pressed. Installing 1 or 2 keeps it.
// Tiles: 9 themes from 9 collections, never installed, never Community or a restricted collection.
import React, { useState, useEffect, useMemo } from "react";
import { isCommunity } from "./community.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const logo = (slug) => `${APP}/logo/${slug}`;
export const STARTER_GOAL = 3;
const PER_SET = 9;
// The first set, when these are there and not installed (one per collection).
const FIRST = ["arctic", "laundromat", "forge", "night-market", "golden-gate", "fuji", "campfire", "matcha", "arcade"];

// The collections a tile may come from, in Home's order, each with its themes not installed yet.
function pool(cols, installed) {
  return (cols || [])
    .filter((c) => !isCommunity(c) && !c.internal && c.themes?.length)
    .map((c) => ({ title: c.title, themes: c.themes.filter((x) => !installed.has(x.slug) && !x.community?.internal).map((x) => ({ ...x, group: c.title })) }))
    .filter((c) => c.themes.length);
}

// One set of tiles: the kept picks first, then one theme from each collection not used yet.
// `round` moves on to other collections and, when all have been shown, to their next themes.
function makeSet(cols, installed, keep, round) {
  const p = pool(cols, installed);
  const byCol = new Map(p.map((c) => [c.title, c]));
  const out = [], usedCols = new Set();
  for (const x of keep) if (!installed.has(x.slug)) { out.push(x); usedCols.add(x.group); }
  if (round === 0) {
    for (const slug of FIRST) {
      if (out.length >= PER_SET) break;
      const c = p.find((cc) => cc.themes.some((x) => x.slug === slug));
      if (c && !usedCols.has(c.title)) { out.push(c.themes.find((x) => x.slug === slug)); usedCols.add(c.title); }
    }
  }
  const n = p.length || 1;
  const start = (round * PER_SET) % n;
  const lap = Math.floor((round * PER_SET) / n);
  for (let i = 0; i < n && out.length < PER_SET; i++) {
    const c = p[(start + i) % n];
    if (usedCols.has(c.title) || !byCol.has(c.title)) continue;
    const x = c.themes[lap % c.themes.length];
    if (x && !out.some((o) => o.slug === x.slug)) { out.push(x); usedCols.add(c.title); }
  }
  return out;
}

export function StarterPicks({ cols, installed, have: haveIn, busy, onInstall, onSkip }) {
  // Only the Library's Installed tab counts (gallery and Community themes), not remixes, made or imported ones.
  const have = typeof haveIn === "number" ? haveIn : installed.size;
  const need = Math.max(0, STARTER_GOAL - have);
  const [round, setRound] = useState(0);
  const [picks, setPicks] = useState([]);       // theme objects
  const [note, setNote] = useState("");
  // A pick that is now installed is done: drop it.
  useEffect(() => { setPicks((ps) => ps.filter((x) => !installed.has(x.slug))); }, [installed]);
  const tiles = useMemo(() => makeSet(cols, installed, picks, round), [cols, installed, round]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!need || !tiles.length) return null;
  const on = (x) => picks.some((p) => p.slug === x.slug);
  const toggle = (x) => {
    if (on(x)) { setNote(""); return setPicks(picks.filter((p) => p.slug !== x.slug)); }
    // 3 is only what closes the card: any number up to a full set can be picked.
    if (picks.length >= PER_SET) return setNote(`You can pick up to ${PER_SET} at a time. Unpick one to choose ${x.name}.`);
    setNote("");
    setPicks([...picks, x]);
  };
  const left = Math.max(0, need - picks.length);
  const pill = picks.length ? (left ? `${picks.length} picked · ${left} more to go` : `${picks.length} picked`) : `Pick ${need} more`;
  const title = have ? `Pick ${need} more ${need === 1 ? "theme" : "themes"} to start` : `Pick ${STARTER_GOAL} themes to start`;
  const n = picks.length;
  return h("section", { className: "sk", "aria-labelledby": "sk-h" },
    h("div", { className: "sk-head" },
      h("div", null, h("h2", { id: "sk-h" }, title),
        h("p", null, `We install them for you. This card stays until you have ${STARTER_GOAL} themes.`)),
      h("span", { className: "sk-count", "aria-live": "polite" }, pill)),
    h("div", { className: "sk-grid" }, tiles.map((x) => h("button", { key: x.slug, className: `sk-t${on(x) ? " on" : ""}`, "aria-pressed": on(x), onClick: () => toggle(x), disabled: !!busy },
      h("span", { className: "sk-p" }, h("img", { src: logo(x.slug), alt: "", loading: "lazy" }), h("span", { className: "sk-k", "aria-hidden": "true" }, on(x) ? "✓" : "")),
      h("b", null, x.name), h("span", { className: "sk-sr" }, ", "), h("small", null, x.group)))),
    h("p", { className: "sk-note", "aria-live": "polite" }, note),
    h("div", { className: "sk-foot" },
      h("button", { className: "ct-link", onClick: () => { setNote(""); setRound((r) => r + 1); }, disabled: !!busy }, `Show ${PER_SET} others`),
      h("span", { className: "sk-gap" }),
      h("button", { className: "ct-btn", onClick: onSkip, disabled: !!busy }, "Skip"),
      h("button", { className: "ct-btn p", disabled: !n || !!busy, onClick: () => onInstall(picks) },
        busy === "*" || picks.some((p) => p.slug === busy) ? "Installing…" : `Install ${n || ""} ${n === 1 ? "theme" : "themes"}`.replace("  ", " "))));
}

export const STARTER_STYLE = `
.sk{margin:16px 0 4px;padding:16px 18px;border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e)}
.sk-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.sk h2{margin:0;font-size:16px}
.sk-head p{margin:4px 0 0;color:var(--ct-m);font-size:13px}
.sk-count{font-weight:700;font-size:13px;color:var(--ct-a);border:1px solid var(--ct-a);border-radius:999px;padding:4px 12px;white-space:nowrap}
.sk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px;margin:12px 0 0}
.sk-t{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 4px;border-radius:12px;border:2px solid transparent;text-align:center;min-width:0}
.sk-t:hover{background:var(--ct-h)}
.sk-t:focus-visible{outline:2px solid var(--ct-a);outline-offset:2px}
.sk-t[disabled]{cursor:default;opacity:.7}
.sk-t.on{border-color:var(--ct-a);background:var(--ct-h)}
.sk-p{position:relative;width:60px;height:60px}
.sk-p img{width:60px;height:60px;border-radius:14px}
.sk-k{position:absolute;right:-6px;top:-6px;width:20px;height:20px;box-sizing:border-box;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:800;border:2px solid var(--ct-b);background:var(--ct-e)}
.sk-t.on .sk-k{background:var(--ct-a);border-color:var(--ct-a);color:var(--ct-af)}
.sk-t b{font-size:12.5px;margin-top:5px;max-width:100%;overflow-wrap:anywhere}
.sk-t small{color:var(--ct-m);font-size:11px}
.sk-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.sk-note{min-height:0;margin:6px 0;color:var(--ct-m);font-size:12.5px}
.sk-note:empty{margin:4px 0}
.sk-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sk-gap{flex:1}
`;
