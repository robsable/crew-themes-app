// Crew Themes ui/fontpick.mjs - the Remix font picker: a list where each font's name and a
// sample line are drawn in that font. Font files come from the app's /font route, one per
// family, loaded the first time they are needed.

import React, { useState, useEffect, useRef, useLayoutEffect, useId } from "react";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const FALLBACK = { sans: "system-ui, sans-serif", mono: "ui-monospace, monospace" };
export const SAMPLE = { sans: "Done. I split it into three steps.", mono: 'const steps = 3; log("tidy");' };

const faces = new Map();
const alias = (role, family) => `ctf-${role}-${family.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** A CSS font-family for a gallery font, loading its file once; falls back while it loads. */
export function faceFor(role, family) {
  if (!family) return FALLBACK[role];
  const name = alias(role, family);
  if (!faces.has(name) && typeof FontFace !== "undefined") {
    const f = new FontFace(name, `url(${APP}/font?role=${role}&family=${encodeURIComponent(family)})`);
    faces.set(name, f.load().then((x) => { document.fonts.add(x); return true; }).catch(() => false));
  }
  return `"${name}", ${FALLBACK[role]}`;
}

/** value is the donor theme slug ("" keeps the theme's own font), as the remix recipe stores it. */
export function FontPick({ role, label, list, own, value, onChange }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [pos, setPos] = useState(null);
  const btn = useRef(null), pop = useRef(null), listEl = useRef(null);
  const chosen = value ? list.find((f) => f.from === value) : null;
  const shown = chosen ? chosen.family : own;
  const rows = [{ from: "", family: own || "", keep: true }, ...list.filter((f) => f.family !== own)]
    .filter((r) => !q || (r.family || "").toLowerCase().includes(q.toLowerCase()) || (r.keep && "keep".includes(q.toLowerCase())));

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const w = Math.max(r.width, 330), hgt = Math.min(360, window.innerHeight - 24);
    const below = window.innerHeight - r.bottom - 8;
    const top = below >= Math.min(hgt, 260) ? r.bottom + 4 : Math.max(8, r.top - 4 - hgt);
    setPos({ top, left: Math.min(r.left, window.innerWidth - w - 8), width: w, maxHeight: hgt });
  };
  useLayoutEffect(() => { if (open) place(); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const move = (e) => { if (!pop.current?.contains(e.target)) place(); };
    document.addEventListener("mousedown", away);
    window.addEventListener("resize", place);
    document.addEventListener("scroll", move, true);
    return () => { document.removeEventListener("mousedown", away); window.removeEventListener("resize", place); document.removeEventListener("scroll", move, true); };
  }, [open]);
  useEffect(() => { setAt(0); }, [q]);
  useEffect(() => { listEl.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [at]);

  const choose = (r) => { onChange(r.from); setOpen(false); setQ(""); btn.current?.focus(); };
  const start = () => { const i = rows.findIndex((r) => r.from === (value || "")); setAt(Math.max(0, i)); setOpen(true); };
  const keys = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setAt((i) => Math.min(rows.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (rows[at]) choose(rows[at]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); }
  };

  return h("div", { className: "rx-row fp" },
    h("span", { className: "rx-nm", id: `${id}l` }, label),
    h("button", { ref: btn, id: `${id}b`, type: "button", className: `fp-btn${open ? " on" : ""}`, "aria-haspopup": "listbox", "aria-expanded": open,
      // Named by what shows: the row label, then the font and "keep" ("Text Lexend keep").
      "aria-labelledby": `${id}l ${id}b`, onClick: () => (open ? setOpen(false) : start()),
      onKeyDown: (e) => { if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) { e.preventDefault(); start(); } } },
      h("span", { className: "fp-cur", style: { fontFamily: faceFor(role, shown) } }, shown || "The theme's font"),
      !value && h("span", { className: "fp-keep" }, "keep"),
      h("span", { className: "fp-car", "aria-hidden": true }, "▾")),
    open && pos && h("div", { ref: pop, className: "fp-pop", style: { top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight } },
      h("input", { className: "fp-q", autoFocus: true, placeholder: "Search fonts…", value: q, onChange: (e) => setQ(e.target.value), onKeyDown: keys, "aria-label": "Search fonts" }),
      h("div", { ref: listEl, className: "fp-list", role: "listbox", "aria-label": `${label} fonts` },
        rows.length ? rows.map((r, i) => h("button", {
          key: r.from || "keep", type: "button", role: "option", "aria-selected": r.from === (value || ""),
          className: `fp-opt${i === at ? " at" : ""}${r.from === (value || "") ? " on" : ""}`,
          onMouseEnter: () => setAt(i), onClick: () => choose(r) },
          h("span", { className: "fp-name" },
            h("span", { style: { fontFamily: faceFor(role, r.family) } }, r.family || "The theme's font"),
            r.keep && h("small", null, "keep the theme's")),
          h("span", { className: "fp-sample", style: { fontFamily: faceFor(role, r.family) } }, SAMPLE[role])))
          : h("div", { className: "fp-none" }, "No font matches."))));
}

export const FONTPICK_STYLE = `
.fp-btn{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:8px;border:1px solid var(--ct-b);background:var(--ct-e);color:inherit;font-size:14px;cursor:pointer;text-align:left}
.fp-btn:hover{border-color:var(--ct-m)}.fp-btn.on,.fp-btn:focus-visible{outline:2px solid var(--ct-a);outline-offset:-1px;border-color:var(--ct-a)}
.fp-cur{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fp-keep{font-size:11px;color:var(--ct-m)}.fp-car{font-size:11px;color:var(--ct-m)}
.fp-pop{position:fixed;z-index:60;display:flex;flex-direction:column;border:1px solid var(--ct-b);border-radius:10px;background:var(--ct-e);box-shadow:0 10px 30px rgba(0,0,0,.22);overflow:hidden}
.fp-q{margin:8px;padding:7px 10px;border-radius:8px;border:1px solid var(--ct-b);background:var(--bg,transparent);color:inherit;font:inherit;font-size:13px}
.fp-list{overflow-y:auto;border-top:1px solid var(--ct-b)}
.fp-opt{display:flex;flex-direction:column;gap:2px;width:100%;text-align:left;border:0;border-bottom:1px solid var(--ct-b);background:transparent;color:inherit;padding:8px 12px;cursor:pointer;position:relative}
.fp-opt:last-child{border-bottom:0}
.fp-opt.at{background:var(--ct-h)}
.fp-opt.on{box-shadow:inset 3px 0 0 var(--ct-a)}.fp-opt.on::after{content:"✓";position:absolute;right:12px;top:10px;color:var(--ct-a);font-weight:700}
.fp-name{display:flex;align-items:baseline;gap:8px;font-size:16px;padding-right:18px}
.fp-name small{font:12px system-ui,sans-serif;color:var(--ct-m)}
.fp-sample{font-size:13px;color:var(--ct-m);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fp-none{padding:14px 12px;color:var(--ct-m);font-size:13px}
`;
