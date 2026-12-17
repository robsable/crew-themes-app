// Crew Themes ui/yours.mjs - Home's "Your themes" row when there is no Community (no add-on): the
// Make card, then the themes you made and your remixes, each with Use (or Install for a made theme
// that is not installed yet). It uses the Community row's look (cm-* styles in community.mjs).
import React, { useState, useEffect, useRef } from "react";
import { KindBadge } from "./community.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const logo = (slug) => `${APP}/logo/${slug}`;
const pic = (slug) => `${APP}/preview/${slug}`;
const hide = (e) => { e.currentTarget.style.visibility = "hidden"; };

export function YourThemesStrip({ made, mixes, bySlug, installed, current, busy, onUse, onInstallMade, onMake, onLib, onPick }) {
  const box = useRef(null);
  const [edge, setEdge] = useState({ over: false, start: true, end: true });
  const mine = [
    ...[...(made?.values() || [])].map((d) => ({ kind: "theme", slug: d.slug, name: d.name, d })),
    ...[...(mixes?.values() || [])].sort((a, b) => (b.saved_at || 0) - (a.saved_at || 0)).map((r) => ({ kind: "remix", slug: r.slug, name: r.name, r })),
  ];
  const measure = () => {
    const el = box.current;
    if (!el) return;
    const n = { over: el.scrollWidth > el.clientWidth + 2, start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 };
    setEdge((e) => (e.over === n.over && e.start === n.start && e.end === n.end ? e : n));
  };
  useEffect(() => {
    measure();
    if (typeof ResizeObserver !== "function" || !box.current) return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [mine.length]);
  const go = (d) => box.current?.scrollBy({ left: d * box.current.clientWidth * 0.8, behavior: "smooth" });
  const nMade = mine.filter((m) => m.kind === "theme").length;
  const nMix = mine.length - nMade;
  const tab = (m) => (m.kind === "remix" ? "remixes" : "made");

  const card = (m) => {
    const inUse = current === `custom-${m.slug}`;
    const base = m.r?.basedOn?.slug;
    const art = m.kind === "remix" ? (base ? pic(base) : "") : pic(m.slug);
    const notIn = m.kind === "theme" && (m.d?.state === "new" || !installed?.has(m.slug));
    return h("div", { key: `${m.kind}:${m.slug}`, className: `cm-card ${m.kind}` },
      h("button", { className: "cm-pic", "aria-label": `Open ${m.name}, ${m.kind === "remix" ? "Remix" : "Theme"}`,
        onClick: () => (base && bySlug?.get(base) ? onPick({ kind: "theme", slug: base }) : onLib(tab(m))) },
        art && h("img", { src: art, alt: "", loading: "lazy", onError: hide }), h(KindBadge, { kind: m.kind })),
      h("div", { className: "cm-body" },
        h("span", { className: "cm-ic" }, h("img", { src: logo(base || m.slug), alt: "", onError: hide })),
        h("span", { className: "cm-txt" }, h("button", { className: "ct-link", onClick: () => onLib(tab(m)) }, h("b", null, m.name))),
        inUse ? h("span", { className: "ct-ok" }, "In use")
          : notIn ? h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: () => onInstallMade(m.d, true) }, "Install")
          : h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: () => onUse({ slug: m.slug, name: m.name }) }, "Use")));
  };

  return h("section", { className: "cm-shelf cm-strip cm-yours" },
    h("h3", { className: "ct-h4" }, "Your themes",
      h("span", null, mine.length ? `My Themes ${nMade} · My Remixes ${nMix}` : "Make one with your agent, or remix any theme"),
      h("span", { className: "cm-h-right" },
        h("button", { className: "ct-link cm-all", onClick: () => onLib("made") }, "Open Library ›"),
        edge.over && h("span", { className: "ct-arrows" },
          h("button", { className: "ct-btn sm", disabled: edge.start, onClick: () => go(-1), "aria-label": "Scroll your themes left" }, "‹"),
          h("button", { className: "ct-btn sm", disabled: edge.end, onClick: () => go(1), "aria-label": "Scroll your themes right" }, "›")))),
    h("div", { className: `ct-rowwrap${edge.over && !edge.end ? " fade" : ""}` },
      h("div", { className: "cm-scroll", ref: box, onScroll: measure },
        h("button", { className: "cm-mk", onClick: onMake, title: "Make your own theme with your agent" },
          h("span", { className: "cm-mk-plus", "aria-hidden": true }, "+"), h("b", null, "Make your own theme")),
        mine.map(card))));
}
