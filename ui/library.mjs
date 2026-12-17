// Crew Themes ui/library.mjs - Library: everything that is yours, as five sub-tabs.
// Made by you (themes from Make your own), Remixes, Installed (gallery and Community themes: filter, quick
// filters, group by, small tiles so 100+ fit), Imported (themes from a .zip or a folder), and Favorites.
// It opens on the sub-tab used last (Made by you the first time).
import React, { useState, useEffect } from "react";
import { errText } from "./transport.mjs";
import { ago } from "./look.mjs";
import { roving, onRove } from "./a11y.mjs";
import { ShareState } from "./community.mjs";
import { MixPic } from "./mine.mjs";
import { MiniDash, readVars } from "./builtins.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const KEY = "crew-themes:library-tab";
const DAY = 86400;

export function Library({ counts, favorites, madeByYou, remixes, installed, imported, builtin }) {
  const [saved, setSub] = useState(() => { try { return localStorage.getItem(KEY) || "made"; } catch { return "made"; } });
  const go = (id) => { setSub(id); try { localStorage.setItem(KEY, id); } catch { /* private window */ } };
  // Built-in shows only when the built-in themes' colors could be read (counts.builtin > 0).
  const tabs = [["made", "My Themes", counts.made], ["remixes", "My Remixes", counts.remixes], ["installed", "Installed", counts.installed], ["imported", "Imported", counts.imported],
    ...(counts.builtin ? [["builtin", "Built-in", counts.builtin]] : []), ["favs", "Favorites", counts.favs]];
  const sub = tabs.some(([id]) => id === saved) ? saved : "made";
  return h("div", { className: "lb" },
    h("div", { className: "lb-tabs", role: "tablist", "aria-label": "Library", onKeyDown: onRove }, tabs.map(([id, label, n], i) =>
      h("button", { key: id, role: "tab", "aria-selected": sub === id, tabIndex: roving(i, tabs.findIndex(([x]) => x === sub)), className: sub === id ? "on" : "", onClick: () => go(id) },
        label, n != null && h("small", null, n)))),
    h("div", { className: "lb-body" }, sub === "favs" ? favorites : sub === "made" ? madeByYou : sub === "remixes" ? remixes : sub === "imported" ? imported : sub === "builtin" ? builtin : installed));
}

// Made by you: each theme from Make your own, with its state, then a card to make another.
export function MadeByYou({ t, current, busy, onUse, onInstallMade, onShare, onMake }) {
  const [drafts, setDrafts] = useState(null);
  const [shared, setShared] = useState({});
  const [rev, setRev] = useState(0);
  useEffect(() => { (async () => {
    const d = await t.get(`${APP}/made`); setDrafts(d.ok ? d.body.drafts || [] : []);
    const s = await t.get(`${APP}/shared`); if (s.ok) setShared(s.body.shared || {});
  })(); }, [t, rev, busy, current]);
  if (!drafts) return h("div", { className: "ct-muted" }, "Loading...");
  return h("div", { className: "lb-page" },
    h("p", { className: "ct-muted lb-hint" }, onShare ? "Themes you made with Make your own. Shared ones show where their review is." : "Themes you made with Make your own."),
    h("div", { className: "lb-cards" },
      drafts.map((d) => {
        const inUse = current === `custom-${d.slug}`, s = onShare ? shared[d.slug] : null;
        const fresh = d.state === "new";
        const working = busy === `made:${d.slug}`;
        return h("div", { key: d.slug, className: "lb-card" },
          h(MadePic, { d, rev }),
          h("div", { className: "lb-meta" },
            h("b", null, d.name),
            h("span", { className: "ct-muted" }, [d.version, inUse && !fresh ? "in use" : fresh ? "not installed yet" : d.state === "changed" ? "changed since you installed it" : "installed"].filter(Boolean).join(" · ")),
            h("div", { className: "lb-acts" },
              s ? h(ShareState, { s, t, slug: d.slug }) : d.state !== "installed" && h("span", { className: "cm-st changes" }, "In progress"),
              d.state !== "installed" && h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: () => onInstallMade(d, fresh || inUse).then(() => setRev((n) => n + 1)) },
                working ? "Installing..." : fresh ? "Install and use" : "Reinstall"),
              d.state !== "new" && !inUse && h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: () => onUse({ slug: d.slug, name: d.name }) }, "Use"),
              onShare && !s && d.state === "installed" && h("button", { className: "ct-btn sm", onClick: () => onShare({ slug: d.slug, name: d.name }) }, "Share"),
              onShare && s?.state === "live" && h("button", { className: "ct-btn sm", onClick: () => onShare({ slug: d.slug, name: d.name }) }, "Share an update"))));
      }),
      h("button", { className: "lb-card lb-make", onClick: onMake },
        h("b", null, "+ Make another"), h("span", { className: "ct-muted" }, "Describe it to your agent; it builds the theme with you."))));
}

// A theme you made: its own picture, read from the draft, or its emoji while it has none yet.
function MadePic({ d, rev }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [rev, d.state]);
  return h("div", { className: "lb-pic" }, bad ? h("span", { className: "mn-none" }, d.emoji || (d.name || "?")[0])
    : h("img", { src: `${APP}/preview/${d.slug}?v=${rev}`, alt: "", loading: "lazy", onError: () => setBad(true) }));
}

// Built-in: the themes that come with Kiro Crew, drawn from their own colors (they have no art).
// Use switches to one; Remix opens the Remix screen with its colors.
export function BuiltinPage({ list, current, busy, onUse, onRemix }) {
  const [q, setQ] = useState("");
  const shown = q ? list.filter((b) => b.name.toLowerCase().includes(q.toLowerCase())) : list;
  return h("div", { className: "lb-page" },
    h("div", { className: "lb-bar" },
      h("input", { className: "ct-search lb-q", type: "search", value: q, onChange: (e) => setQ(e.target.value), placeholder: `Filter ${list.length} built-in themes…`, "aria-label": "Filter built-in themes" })),
    h("p", { className: "ct-muted lb-hint" }, "These come with Kiro Crew. Remix one to change its colors and fonts; your copy goes to My Remixes."),
    shown.length ? h("div", { className: "lb-cards bi-cards" }, shown.map((b) => {
      const v = readVars(b.id), inUse = current === b.id;
      return h("div", { key: b.id, className: `lb-card bi-card${inUse ? " on" : ""}` },
        h("div", { className: "bi-pic" }, h(MiniDash, { v: v.dark }), h(MiniDash, { v: v.light })),
        h("div", { className: "lb-meta" },
          h("div", { className: "bi-name" }, h("span", { "aria-hidden": true }, b.emoji), h("b", null, b.name),
            inUse && h("span", { className: "bi-inuse" }, "In use"), h("span", { className: "bi-gap" }),
            h("span", { className: "bi-sw", role: "img", "aria-label": `${b.name} colors` },
              ["--bg", "--accent", "--info", "--warn", "--danger"].map((k) => h("i", { key: k, style: { background: v.dark[k] } })))),
          h("div", { className: "lb-acts bi-acts" },
            !inUse && h("button", { className: "ct-btn sm", disabled: !!busy, onClick: () => onUse(b), "aria-label": `Use ${b.name}` }, busy === b.slug ? "Switching..." : "Use"),
            h("button", { className: "ct-btn sm p", onClick: () => onRemix(b), "aria-label": `Remix ${b.name}` }, "✦ Remix"))));
    })) : h("div", { className: "ct-muted" }, "No built-in theme has that name."));
}

// Installed: the full page, sized for 100+ themes: gallery and Community themes only.
// With imported: the themes that came from a .zip or a folder (not a remix, not one you made).
export function InstalledPage({ imported = false, t, current, busy, catalog, onUse, onInstall, onRemove, onUpdateAll, onImport, onOpen, onShare }) {
  const [allRows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [rev, setRev] = useState(0);
  const [q, setQ] = useState("");
  const [show, setShow] = useState("all");      // all | updates | community | stale | removed
  const [by, setBy] = useState(imported ? "recent" : "col");   // col | recent | az
  const [shut, setShut] = useState(new Set());  // folded collections
  const [ask, setAsk] = useState("");
  const [mixes, setMixes] = useState(new Map());  // slug -> remix: a remix has no gallery picture
  const [made, setMade] = useState(new Set());    // slugs of themes you made
  useEffect(() => { (async () => {
    const r = await t.get(`${APP}/history`); if (r.ok) setRows(r.body.themes || []); else setErr(errText(r));
    const m = await t.get(`${APP}/remixes`); if (m.ok) setMixes(new Map((m.body.remixes || []).map((x) => [x.slug, x])));
    const d = await t.get(`${APP}/made`); if (d.ok) setMade(new Set((d.body.drafts || []).map((x) => x.slug)));
  })(); }, [t, current, rev, busy]);
  if (err) return h("div", { role: "alert", className: "ct-msg danger" }, err);
  if (!allRows) return h("div", { className: "ct-muted" }, "Loading...");
  const bySlug = new Map(catalog.flatMap((c) => c.themes).map((x) => [x.slug, x]));
  const own = (r) => !r.in_gallery && !bySlug.has(r.slug);
  const rows = allRows.filter((r) => (imported ? own(r) && !mixes.has(r.slug) && !made.has(r.slug) : !own(r)));
  const now = Date.now() / 1000;
  const comm = (r) => !!bySlug.get(r.slug)?.community;
  const stale = (r) => r.installed && (!r.used_at || now - r.used_at > 90 * DAY);
  const have = rows.filter((r) => r.installed);
  const n = { all: have.length, updates: rows.filter((r) => r.update).length, community: have.filter(comm).length, stale: have.filter(stale).length, removed: rows.filter((r) => !r.installed).length };
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => {
    if (show === "removed" ? r.installed : !r.installed) return false;
    if (show === "updates" && !r.update) return false;
    if (show === "community" && !comm(r)) return false;
    if (show === "stale" && !stale(r)) return false;
    const hay = `${r.name} ${r.slug} ${r.group || ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const tile = (r) => {
    const inUse = current === `custom-${r.slug}`, x = bySlug.get(r.slug);
    return h("div", { key: r.slug, className: `lb-tile${inUse ? " on" : ""}${r.installed ? "" : " gone"}` },
      r.in_gallery || x
        ? h("button", { className: "lb-tile-pic", onClick: () => onOpen(r.slug), title: `Open ${r.name}` },
            h("img", { src: `${APP}/preview/${r.slug}`, alt: "", loading: "lazy", onError: (e) => { e.currentTarget.style.visibility = "hidden"; } }))
        : mixes.get(r.slug) ? h("div", { className: "lb-tile-pic lb-tile-mix" }, h(MixPic, { mix: mixes.get(r.slug) }))
        : h("div", { className: "lb-tile-pic lb-tile-none", title: "Imported theme" }, (r.name || "?").slice(0, 1).toUpperCase()),
      h("div", { className: "lb-tile-n" }, h("span", null, r.name),
        inUse ? h("i", { className: "lb-pill ok" }, "In use") : r.update ? h("i", { className: "lb-pill up" }, "Update") : null),
      h("div", { className: "lb-tile-act" },
        ask === r.slug
          ? [h("button", { key: "y", className: "ct-btn sm danger", disabled: !!busy, onClick: async () => { await onRemove({ slug: r.slug, name: r.name }); setAsk(""); setRev((k) => k + 1); } }, "Remove"),
             h("button", { key: "n", className: "ct-btn sm", onClick: () => setAsk("") }, "Cancel")]
          : [r.update && x && h("button", { key: "u", className: "ct-btn sm", disabled: !!busy, onClick: () => onInstall([x], false) }, "Update"),
             !inUse && (r.installed ? h("button", { key: "use", className: "ct-btn sm p", disabled: !!busy, onClick: () => onUse({ slug: r.slug, name: r.name }) }, "Use")
               : x && h("button", { key: "re", className: "ct-btn sm p", disabled: !!busy, onClick: () => onInstall([x], true) }, "Reinstall")),
             onShare && r.installed && !r.in_gallery && !x && !mixes.get(r.slug) && h("button", { key: "sh", className: "ct-btn sm", title: "Share to Community", onClick: () => onShare({ slug: r.slug, name: r.name }) }, "Share"),
             r.installed && !inUse && h("button", { key: "x", className: "ct-btn sm", "aria-label": `Remove ${r.name}`, title: "Remove", onClick: () => setAsk(r.slug) }, "✕")]));
  };
  let body;
  if (by === "col" && !imported) {
    const groups = new Map();
    for (const r of shown) { const g = comm(r) ? "Community" : r.group || "Other"; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
    body = [...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([g, list]) => {
      const ups = list.filter((r) => r.update).length;
      const open = !shut.has(g);
      return h("section", { key: g, className: "lb-grp" },
        h("button", { className: "lb-grp-h", "aria-expanded": open, onClick: () => setShut((s) => { const n2 = new Set(s); open ? n2.add(g) : n2.delete(g); return n2; }) },
          h("span", { className: "lb-car" }, open ? "▾" : "▸"), h("b", null, g), h("small", null, `${list.length} ${show === "removed" ? "removed" : "installed"}${ups ? ` · ${ups} ${ups === 1 ? "update" : "updates"}` : ""}`)),
        open && h("div", { className: "lb-tiles" }, list.map(tile)));
    });
  } else {
    const list = [...shown].sort(by === "az" ? (a, b) => a.name.localeCompare(b.name) : (a, b) => (b.used_at || 0) - (a.used_at || 0));
    body = h("div", { className: "lb-tiles" }, list.map(tile));
  }
  const chips = [["all", "All", n.all], ["updates", "Updates", n.updates], ["community", "Community", n.community], ["stale", "Not used in 90 days", n.stale], ["removed", "Removed", n.removed]];
  return h("div", { className: "lb-page" },
    h("div", { className: "lb-bar" },
      h("input", { className: "ct-search lb-q", type: "search", value: q, onChange: (e) => setQ(e.target.value), placeholder: `Filter ${n.all} ${imported ? "imported" : "installed"}…`, "aria-label": imported ? "Filter imported themes" : "Filter installed themes" }),
      !imported && h("div", { className: "ct-seg lb-seg", role: "group", "aria-label": "Show" }, chips.map(([id, label, k]) =>
        h("button", { key: id, className: show === id ? "on" : "", "aria-pressed": show === id, onClick: () => setShow(id) }, label, id !== "removed" || k ? ` ${k}` : ""))),
      h("div", { className: "ct-seg lb-seg", role: "group", "aria-label": "Group by" }, (imported ? [["recent", "Recently used"], ["az", "A–Z"]] : [["col", "By collection"], ["recent", "Recently used"], ["az", "A–Z"]]).map(([id, label]) =>
        h("button", { key: id, className: by === id ? "on" : "", "aria-pressed": by === id, onClick: () => setBy(id) }, label))),
      h("span", { className: "lb-right" },
        n.updates > 0 && h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: onUpdateAll }, busy === "*" ? "Updating..." : `Update all (${n.updates})`),
        h("label", { className: "ct-btn sm", style: { cursor: "pointer" }, title: "Install a theme .zip someone sent you, or one you exported" }, busy === "import" ? "Importing..." : "Import .zip",
          h("input", { type: "file", accept: ".zip,application/zip", style: { display: "none" }, disabled: !!busy, onChange: (e) => { const f = e.target.files?.[0]; e.target.value = ""; onImport(f).then(() => setRev((k) => k + 1)); } })))),
    imported && h("p", { className: "ct-muted lb-hint" }, "Themes you installed from a .zip or a folder."),
    shown.length ? body : h("div", { className: "ct-empty" }, imported && !n.all ? "No imported themes. Press Import .zip to install one someone sent you." : "No themes match. Try fewer words or another filter."));
}

export const LIBRARY_STYLE = `
.ct-tabs button small{margin-left:6px;font-size:11px;font-weight:700;padding:0 6px;border-radius:9px;background:var(--ct-a);color:var(--ct-af,#fff)}
.lb{display:flex;flex-direction:column;gap:12px;min-height:0;min-width:0;flex:1}
.lb-tabs{display:flex;gap:4px;border-bottom:1px solid var(--ct-b);overflow-x:auto;scrollbar-width:none}
.lb-tabs button{white-space:nowrap;flex:0 0 auto;border:0;background:none;color:var(--ct-m);font:inherit;padding:7px 14px;border-bottom:2px solid transparent;margin-bottom:-1px;cursor:pointer}
.lb-tabs button.on{color:var(--text,inherit);border-color:var(--ct-a);font-weight:600}
.lb-tabs small{margin-left:5px;color:var(--ct-m);font-weight:400}
.lb-body{overflow-y:auto;flex:1;min-height:0}
.lb-page{display:flex;flex-direction:column;gap:12px}
.lb-hint{margin:0;font-size:13px}
.lb-bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.lb-q{width:240px;margin-left:0}
.lb-seg button{font-size:12.5px;padding:4px 11px;white-space:nowrap}
/* On a narrow screen the buttons wrap into rows; 1px gaps over the border color draw the lines between them. */
.lb-seg{flex-wrap:wrap;max-width:100%;gap:1px;background:var(--ct-b)}.lb-seg button{flex:1 0 auto;background:var(--ct-e)}.lb-seg button+button{border-left:0}
@media (max-width:560px){.lb-q{width:100%}}.lb-right{margin-left:auto;display:flex;gap:8px}
.lb-grp{display:flex;flex-direction:column;gap:8px;margin-bottom:6px}
.lb-grp-h{display:flex;gap:8px;align-items:baseline;border:0;background:none;color:inherit;font:inherit;padding:0;cursor:pointer;text-align:left}
.lb-grp-h small{color:var(--ct-m);font-size:12px}.lb-car{width:10px;color:var(--ct-m)}
.lb-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.lb-tile{position:relative;border:1px solid var(--ct-b);border-radius:9px;background:var(--ct-e);overflow:hidden;min-width:0}
.lb-tile.on{border-color:var(--ct-a)}.lb-tile.gone{opacity:.6}
.lb-tile-pic{display:block;width:100%;border:0;padding:0;background:var(--ct-h);cursor:pointer}
.lb-tile-pic img{display:block;width:100%;aspect-ratio:1200/450;object-fit:cover}
.lb-tile-mix .mn-mix{width:100%;border-radius:0}
.lb-tile-none{aspect-ratio:1200/450;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;color:var(--ct-m);cursor:default}
.lb-pic .mn-none{font-size:28px}
.lb-tile-n{display:flex;gap:6px;align-items:center;padding:6px 8px;font-size:12.5px;min-width:0}
.lb-tile-n span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lb-pill{font-style:normal;font-size:10.5px;padding:0 6px;border-radius:9px;border:1px solid currentColor;white-space:nowrap}
.lb-pill.ok{color:var(--ct-ok)}.lb-pill.up{color:var(--ct-a)}
.lb-tile-act{position:absolute;inset:0 0 auto 0;aspect-ratio:1200/450;display:flex;gap:5px;align-items:flex-end;justify-content:flex-end;padding:6px;box-sizing:border-box;background:linear-gradient(transparent 35%,rgba(0,0,0,.6));opacity:0;transition:opacity .12s;pointer-events:none}
.lb-tile:hover .lb-tile-act,.lb-tile:focus-within .lb-tile-act{opacity:1}
.lb-tile-act .ct-btn:not(.p):not(.danger){background:var(--ct-e);color:var(--text,inherit);opacity:1}
.lb-tile:has(.lb-tile-none) .lb-tile-act{background:rgba(0,0,0,.45)}
.lb-tile:hover .lb-tile-act button,.lb-tile:focus-within .lb-tile-act button{pointer-events:auto}
.lb-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.lb-card{border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e);overflow:hidden;display:flex;flex-direction:column;min-width:0}
.lb-pic{background:var(--ct-h);aspect-ratio:1200/450;display:flex;align-items:center;justify-content:center}.lb-pic img{width:100%;height:100%;object-fit:cover;display:block}
.lb-pic .mn-none{width:auto;background:none}
.lb-meta{display:flex;flex-direction:column;gap:4px;padding:9px 10px 11px}.lb-meta .ct-muted{font-size:12.5px}
.lb-acts{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:4px}
.bi-cards{grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}.bi-card.on{border:2px solid var(--ct-a)}
.bi-pic{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:8px;background:var(--ct-h)}
.bi-name{display:flex;align-items:center;gap:8px;min-width:0}.bi-name b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bi-gap{flex:1}
.bi-inuse{font-size:12px;color:var(--ct-ok);border:1px solid var(--ct-ok);border-radius:999px;padding:1px 8px;white-space:nowrap}
.bi-sw{display:flex;flex:none}.bi-sw i{width:12px;height:12px;border-radius:50%;margin-left:-3px;border:2px solid var(--ct-e)}
.bi-acts{justify-content:flex-end}
.lb-make{border-style:dashed;background:none;cursor:pointer;color:inherit;font:inherit;text-align:left;justify-content:center;gap:6px;padding:16px;min-height:150px}
.lb-make:hover{border-color:var(--ct-a)}.lb-make .ct-muted{font-size:12.5px}
`;
