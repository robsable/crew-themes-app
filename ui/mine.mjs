// Crew Themes ui/mine.mjs - MixPic (a remix's picture: its base's logo beside its own colors) and the
// styles the Library pages share. The Library itself is ui/library.mjs.
import React from "react";
import { isBuiltin, BuiltinIcon } from "./builtins.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";

// A remix has no gallery picture: show its base theme's logo beside its own dark and light colors.
export function MixPic({ mix, big }) {
  const strip = (cols) => h("span", { className: "mn-strip" }, cols.map((c, i) => h("i", { key: i, style: { background: c } })));
  return h("div", { className: `mn-mix${big ? " big" : ""}`, title: `Remix of ${mix.basedOn?.name || "a gallery theme"}` },
    isBuiltin(mix.basedOn?.slug) ? h(BuiltinIcon, { slug: mix.basedOn.slug, size: big ? 94 : 32 }) : mix.basedOn?.slug ? h("img", { src: `${APP}/logo/${mix.basedOn.slug}`, alt: "" }) : h("span", { className: "mn-ph" }),
    h("span", { className: "mn-strips" }, strip(mix.palette?.dark || []), strip(mix.palette?.light || [])));
}

export const MINE_STYLE = `
.mn-mix,.mn-none{flex:none;width:110px;aspect-ratio:1200/450;border-radius:var(--ct-rs);background:var(--ct-h);display:flex;align-items:center;gap:6px;padding:4px;box-sizing:border-box}
.mn-mix img,.mn-ph{height:100%;aspect-ratio:1;border-radius:6px;flex:none}
.mn-strips{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;gap:3px}
.mn-strip{flex:1;display:flex;border-radius:4px;overflow:hidden;outline:1px solid var(--ct-b);outline-offset:-1px}.mn-strip i{flex:1}
.mn-mix.big{width:auto;max-width:100%;height:110px;padding:8px;gap:10px;border-radius:8px;flex:0 1 auto}.mn-mix.big .mn-strips{width:180px;min-width:90px;flex:0 1 180px;gap:6px}
.mn-made{border:1px solid var(--ct-b);border-radius:var(--ct-r);padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.mn-made h3{margin:0;font-size:14px}.mn-made p{margin:0;font-size:12.5px}
.mn-made-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,410px),1fr));gap:8px}
.mn-made-row{display:flex;gap:10px;align-items:center;min-width:0}
.mn-none{justify-content:center;font-weight:700;font-size:18px;color:var(--ct-m)}
.mn-pic{flex:none;border:0;padding:0;background:transparent;cursor:pointer;border-radius:var(--ct-rs);line-height:0}
.mn-pic:hover img{outline:2px solid var(--ct-a);outline-offset:1px}.mn-pic:focus-visible{outline:2px solid var(--ct-a);outline-offset:2px}
.mn-bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.mn-q{width:260px;margin-left:0}
.mn-chips{display:flex;gap:4px;flex-wrap:wrap}
.mn-chips button{padding:4px 12px;border-radius:999px;border:1px solid var(--ct-b);background:transparent;color:inherit;font:inherit;font-size:12.5px;cursor:pointer}
.mn-chips button.on{background:var(--ct-a);color:var(--ct-af);border-color:var(--ct-a)}
.mn-sel{padding:5px 8px;border-radius:8px;border:1px solid var(--ct-b);background:var(--ct-e);color:inherit;font:inherit;font-size:12.5px}
`;
