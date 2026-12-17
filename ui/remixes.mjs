// Crew Themes ui/remixes.mjs - Remixes: every remix made on this computer, newest first,
// with its colors, what it is based on, and Use / Edit / Export .zip / Delete.
import React, { useState, useEffect } from "react";
import { errText } from "./transport.mjs";
import { noteInstalled } from "./live.mjs";
import { ago } from "./look.mjs";
import { ShareState } from "./community.mjs";
import { isBuiltin, BuiltinIcon } from "./builtins.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";

function Strip({ colors, label }) {
  return h("span", { className: "rm-sw", role: "img", title: label, "aria-label": `${label} colors` },
    colors.map((c, i) => h("i", { key: i, style: { background: c || "transparent" } })));
}

export function Remixes({ t, current, installed, busy, setBusy, setMsg, onUse, onEdit, onBrowse, bySlug, onChanged, onShare }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState("");
  const [rev, setRev] = useState(0);
  const [shared, setShared] = useState({});   // slug -> {state, cr, url}: Share to Community reviews
  const [sharedRev, setSharedRev] = useState(0);
  useEffect(() => { const f = () => setSharedRev((n) => n + 1); addEventListener("ct-shared", f); return () => removeEventListener("ct-shared", f); }, []);
  useEffect(() => { (async () => { const s = await t.get(`${APP}/shared`); if (s.ok) setShared(s.body.shared || {}); })(); }, [t, rev, sharedRev]);
  useEffect(() => {
    (async () => {
      const r = await t.get(`${APP}/remixes`);
      if (r.ok) setRows(r.body.remixes || []); else setErr(errText(r));
    })();
  }, [t, rev, current]);

  if (err) return h("div", { className: "ct-msg danger" }, err);
  if (!rows) return h("div", { className: "ct-muted" }, "Loading...");
  if (!rows.length) return h("div", { className: "ct-empty rm-empty" },
    h("b", null, "No remixes yet."),
    h("span", null, "Open any theme and press ", h("b", null, "Remix"), " to give it your own colors and fonts."),
    h("button", { className: "ct-btn sm p", onClick: onBrowse }, "Browse themes"));

  const installAndUse = async (r) => {
    setMsg(null); setBusy(r.slug);
    const inst = await t.post("/api/themes/install", { source: { type: "local", path: r.path } });
    setBusy("");
    if (!inst.ok) return setMsg({ tone: "danger", text: `Kiro Crew did not accept ${r.name}: ${errText(inst)}` });
    noteInstalled(r.slug);
    await t.post(`${APP}/history`, { slug: r.slug, event: "installed" });
    onUse({ slug: r.slug, name: r.name });
  };

  const del = async (r) => {
    if (current === `custom-${r.slug}`) { setAsk(""); return setMsg({ tone: "danger", text: "Switch to another theme before deleting this remix." }); }
    setMsg(null); setBusy(r.slug);
    if (installed.has(r.slug)) {
      const x = await t.del(`/api/themes/${encodeURIComponent(r.slug)}`);
      if (!x.ok) { setBusy(""); return setMsg({ tone: "danger", text: `Could not remove ${r.name}: ${errText(x)}` }); }
      await t.post(`${APP}/history`, { slug: r.slug, event: "removed" });
    }
    const d = await t.post(`${APP}/remixes/delete`, { slug: r.slug });
    setBusy(""); setAsk("");
    if (!d.ok) return setMsg({ tone: "danger", text: `Could not delete ${r.name}: ${errText(d)}` });
    setMsg({ tone: "ok", text: `Deleted ${r.name}.` });
    setRev((n) => n + 1);
    onChanged();
  };

  return h("div", { className: "rm" },
    h("div", { className: "rm-head" },
      h("span", { className: "ct-muted" }, rows.length === 1 ? "1 remix" : `${rows.length} remixes`, " · made on this computer"),
      h("span", { className: "ct-muted rm-tip" }, onShare ? "Share one with everyone, or press Export .zip and send the file." : "To give one to someone, press Export .zip and send the file.")),
    h("div", { className: "rm-grid" }, rows.map((r) => {
      const inUse = current === `custom-${r.slug}`;
      const have = installed.has(r.slug);
      const base = bySlug.get(r.basedOn?.slug);
      return h("div", { key: r.slug, className: `rm-card${inUse ? " on" : ""}` },
        h("div", { className: "rm-top" },
          isBuiltin(r.basedOn?.slug) ? h(BuiltinIcon, { slug: r.basedOn.slug, size: 40 }) : h("img", { className: "rm-logo", src: `${APP}/logo/${r.basedOn?.slug || r.slug}`, alt: "" }),
          h("div", { className: "rm-txt" },
            h("b", null, r.name),
            h("span", { className: "ct-muted" }, "Based on ", r.basedOn?.name || "a gallery theme", ` · Saved ${ago(r.saved_at)}`)),
          onShare && h(ShareState, { s: shared[r.slug], t, slug: r.slug }),
          inUse ? h("span", { className: "rm-state ok" }, "In use") : have ? h("span", { className: "rm-state" }, "Installed") : null),
        h("div", { className: "rm-strips" }, h(Strip, { colors: r.palette?.dark || [], label: "Dark" }), h(Strip, { colors: r.palette?.light || [], label: "Light" })),
        ask === r.slug
          ? h("div", { className: "rm-btns" },
              h("span", { className: "rm-ask" }, `Delete ${r.name}? This removes it from Kiro Crew too.`),
              h("button", { className: "ct-btn sm danger", disabled: !!busy, onClick: () => del(r) }, busy === r.slug ? "Deleting..." : "Delete"),
              h("button", { className: "ct-btn sm", onClick: () => setAsk("") }, "Cancel"))
          : h("div", { className: "rm-btns" },
              !inUse && h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: () => (have ? onUse({ slug: r.slug, name: r.name }) : installAndUse(r)) },
                busy === r.slug ? "Working..." : have ? "Use" : "Install and use"),
              h("button", { className: "ct-btn sm", disabled: !!busy || !base,
                title: !base ? "Its base theme is not in the gallery any more" : r.recipe ? "Change its colors, fonts or art" : "Made before Crew Themes 0.8.0: opens with the base theme's colors",
                onClick: () => onEdit(base, r) }, "Edit"),
              onShare && !shared[r.slug] && h("button", { className: "ct-btn sm", disabled: !!busy, onClick: () => onShare(r), title: "Send it for review; once merged, everyone sees it under Community" }, "Share to Community"),
              h("a", { className: "ct-btn sm", href: `${APP}/export/${r.slug}`, download: `${r.slug}.zip` }, "Export .zip"),
              h("button", { className: "ct-btn sm rm-x", title: `Delete ${r.name}`, "aria-label": `Delete ${r.name}`, disabled: !!busy, onClick: () => setAsk(r.slug) }, "✕")));
    })));
}

export const REMIXES_STYLE = `
.rm{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:12px;min-height:0}
.rm-head{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.rm-tip{margin-left:auto}
.rm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(340px,100%),1fr));gap:12px}
.rm-card{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e)}
.rm-card.on{border-color:var(--ct-a);box-shadow:0 0 0 1px var(--ct-a) inset}
.rm-top{display:flex;gap:10px;align-items:center}
.rm-logo{width:40px;height:40px;border-radius:10px;flex:none}
.rm-txt{display:flex;flex-direction:column;min-width:0;flex:1}.rm-txt b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rm-txt span{font-size:12px}
.rm-state{font-size:12px;font-weight:600;color:var(--ct-m)}.rm-state.ok{color:var(--ct-ok)}
.rm-strips{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.rm-sw{display:flex;height:22px;border-radius:6px;overflow:hidden;border:1px solid var(--ct-b)}.rm-sw i{flex:1}
.rm-btns{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.rm-btns a{text-decoration:none;display:inline-block;color:inherit}
.rm-x{margin-left:auto}.rm-ask{font-size:12.5px;flex-basis:100%}
.rm-empty{display:flex;flex-direction:column;gap:8px;align-items:flex-start}
`;
