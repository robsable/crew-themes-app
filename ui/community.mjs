// Crew Themes ui/community.mjs - the Community collection (themes and remixes other people shared through
// a community registry an add-on names), the Theme / Remix badges, Share to Community and Make your own.
// Drawn from the catalog's `community: {kind, maker, basedOn, made, internal}` and the `/shared` list;
// see docs/community-plan.md.
import React, { useState, useEffect, useRef } from "react";
import * as sdk from "@kirocrew/app-sdk";
import { useModal } from "./a11y.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const logo = (slug) => `${APP}/logo/${slug}`;
const pic = (slug) => `${APP}/preview/${slug}`;
export const isCommunity = (c) => c?.id === "community";
export const kindOf = (x) => x?.community?.kind === "remix" ? "remix" : "theme";

function Sparkle() {
  return h("svg", { viewBox: "0 0 24 24", width: "1em", height: "1em", fill: "currentColor", "aria-hidden": true },
    h("path", { d: "M12 2l2.2 6.3L20.5 10l-6.3 2.2L12 18.5l-2.2-6.3L3.5 10l6.3-1.7z" }), h("circle", { cx: 19, cy: 19, r: 2 }));
}
function Palette() {
  return h("svg", { viewBox: "0 0 24 24", width: "1em", height: "1em", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
    h("path", { d: "M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z" }));
}

// Theme: filled, with a sparkle. Remix: outlined, with the remix palette.
export function KindBadge({ x, kind = kindOf(x) }) {
  return kind === "remix"
    ? h("span", { className: "cm-badge rx", title: "A remix: a theme someone gave new colors or fonts" }, h(Palette), "Remix")
    : h("span", { className: "cm-badge th", title: "A new theme someone made from scratch" }, h(Sparkle), "Theme");
}

// A small "came from" arrow (↳) for a remix's base on cards.
function FromArrow() {
  return h("svg", { className: "cm-arrow", viewBox: "0 0 16 16", width: 13, height: 13, "aria-hidden": "true" },
    h("path", { d: "M4 2v6.5a2 2 0 0 0 2 2h6.5M10 8l2.5 2.5L10 13", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" }));
}

// "Remix of Kona › · by jdoe" or "by asmith". `stacked` (cards): "by jdoe", then "↳ Kona ›" on its own line.
export function ByLine({ x, bySlug, onPick, stacked }) {
  const c = x.community || {};
  const base = c.basedOn && bySlug?.get(c.basedOn.slug);
  if (stacked) {
    return [h("span", { key: "by", className: "ct-muted cm-by" }, "by ", h("b", null, c.maker)),
      kindOf(x) === "remix" && h("span", { key: "from", className: "ct-muted cm-by cm-root", title: `A remix of ${c.basedOn?.name || "a gallery theme"}` },
        h(FromArrow), h("span", { className: "ct-sr" }, "Remix of "),
        base ? h("button", { className: "ct-link cm-base", onClick: () => onPick({ kind: "theme", slug: base.slug }) }, base.name, " ›") : h("b", null, c.basedOn?.name || "a gallery theme"))];
  }
  return h("span", { className: "cm-by" },
    kindOf(x) === "remix" && h("span", null, "Remix of ",
      base ? h("button", { className: "ct-link cm-base", onClick: () => onPick({ kind: "theme", slug: base.slug }) }, base.name, " ›") : h("b", null, c.basedOn?.name || "a gallery theme"),
      " · "),
    "by ", h("b", null, c.maker));
}

export function KindFilter({ value, onChange, counts }) {
  return h("div", { className: "ct-seg cm-filter", role: "group", "aria-label": "Show" },
    [["all", "All"], ["theme", `Themes ${counts.theme}`], ["remix", `Remixes ${counts.remix}`]].map(([k, label]) =>
      h("button", { key: k, className: value === k ? "on" : "", "aria-pressed": value === k, onClick: () => onChange(k) }, label)));
}
export const countKinds = (themes) => ({ theme: themes.filter((x) => kindOf(x) === "theme").length, remix: themes.filter((x) => kindOf(x) === "remix").length });

// One card on the Community shelf: the picture, the icon, the badge, who made it.
function CommCard({ x, bySlug, installed, busy, onPick, onInstall, onUse, current }) {
  const inUse = current === `custom-${x.slug}`;
  return h("div", { className: `cm-card ${kindOf(x)}` },
    h("button", { className: "cm-pic", onClick: () => onPick({ kind: "theme", slug: x.slug }), "aria-label": `Open ${x.name}, ${kindOf(x) === "remix" ? "Remix" : "Theme"}` },
      h("img", { src: pic(x.slug), alt: "", loading: "lazy" }), h(KindBadge, { x })),
    h("div", { className: "cm-body" },
      // A remix's icon is always its base's, so no second base icon; the badge and "Remix of" say it.
      h("span", { className: "cm-ic" }, h("img", { src: logo(x.slug), alt: "" })),
      h("span", { className: "cm-txt" },
        h("button", { className: "ct-link", onClick: () => onPick({ kind: "theme", slug: x.slug }) }, h("b", null, x.name)),
        h(ByLine, { x, bySlug, onPick, stacked: true })),
      inUse ? h("span", { className: "ct-ok" }, "In use")
        : installed.has(x.slug) ? h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: () => onUse(x) }, "Use")
        : h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: () => onInstall([x], true) }, "Install")));
}

function MakeCard({ onMake }) {
  return h("button", { className: "cm-card cm-make", onClick: onMake },
    h("span", { className: "cm-make-plus" }, "+"),
    h("b", null, "Make your own theme"),
    h("span", { className: "ct-muted" }, "Describe it to your agent: colors, fonts, the idle scene. Then share it here."));
}

export function CommunityShelf({ col, bySlug, onMake, ...rest }) {
  const [kind, setKind] = useState("all");
  const counts = countKinds(col.themes);
  const list = col.themes.filter((x) => kind === "all" || kindOf(x) === kind);
  return h("section", { className: "cm-shelf" },
    h("h3", { className: "ct-h4" }, "Community", h("span", null, `${counts.theme} ${counts.theme === 1 ? "theme" : "themes"} · ${counts.remix} ${counts.remix === 1 ? "remix" : "remixes"} · made by Kiro Crew users`),
      h("span", { className: "cm-h-right" }, h(KindFilter, { value: kind, onChange: setKind, counts }))),
    h("div", { className: "cm-grid" }, kind !== "remix" && h(MakeCard, { onMake }), list.map((x) => h(CommCard, { key: x.slug, x, bySlug, ...rest }))));
}

const newestFirst = (xs) => [...xs].sort((a, b) => String(b.community?.made || "").localeCompare(String(a.community?.made || "")));

// Home: the newest Community shares in one row, no filter; "See all" opens the Community page.
export function CommunityStrip({ col, bySlug, onAll, onMake, ...rest }) {
  const counts = countKinds(col.themes);
  const list = newestFirst(col.themes).slice(0, 20);
  const box = useRef(null);
  const [edge, setEdge] = useState({ over: false, start: true, end: true });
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
  }, [list.length]);
  const go = (d) => box.current?.scrollBy({ left: d * box.current.clientWidth * 0.8, behavior: "smooth" });
  return h("section", { className: "cm-shelf cm-strip" },
    h("h2", { className: "ct-h4" }, "New in Community", h("span", null, `${counts.theme} ${counts.theme === 1 ? "theme" : "themes"} · ${counts.remix} ${counts.remix === 1 ? "remix" : "remixes"} · made by Kiro Crew users`),
      h("span", { className: "cm-h-right" },
        h("button", { className: "ct-link cm-all", onClick: onAll }, "See all ›"),
        edge.over && h("span", { className: "ct-arrows" },
          h("button", { className: "ct-btn sm", disabled: edge.start, onClick: () => go(-1), "aria-label": "Scroll Community left" }, "‹"),
          h("button", { className: "ct-btn sm", disabled: edge.end, onClick: () => go(1), "aria-label": "Scroll Community right" }, "›")))),
    h("div", { className: `ct-rowwrap${edge.over && !edge.end ? " fade" : ""}` },
      h("div", { className: "cm-scroll", ref: box, onScroll: measure },
        h("button", { className: "cm-mk", onClick: onMake, title: "Make your own theme with your agent" },
          h("span", { className: "cm-mk-plus", "aria-hidden": true }, "+"), h("b", null, "Make your own theme")),
        list.map((x) => h(CommCard, { key: x.slug, x, bySlug, ...rest })))));
}

// The Community page: every shared theme, then every shared remix, newest first.
export function CommunityPage({ col, bySlug, onMake, onShare, ...rest }) {
  const all = col?.themes || [];
  const themes = newestFirst(all.filter((x) => kindOf(x) === "theme"));
  const mixes = newestFirst(all.filter((x) => kindOf(x) === "remix"));
  return h("div", { className: "cm-page" },
    h("div", { className: "cm-hero" },
      h("div", null, h("h2", null, "Community"),
        h("div", { className: "ct-muted" }, `${themes.length} ${themes.length === 1 ? "theme" : "themes"} and ${mixes.length} ${mixes.length === 1 ? "remix" : "remixes"}, made and shared by Kiro Crew users.`)),
      h("div", { className: "cm-btns" },
        h("button", { className: "ct-btn p", onClick: onMake }, "+ Make your own theme"),
        h("button", { className: "ct-btn", onClick: onShare }, "Share one of mine"))),
    h("section", null, h("h3", { className: "ct-h4" }, "Themes", h("span", null, `${themes.length} · made from scratch`)),
      h("div", { className: "cm-grid" }, themes.map((x) => h(CommCard, { key: x.slug, x, bySlug, ...rest })), h(MakeCard, { onMake }))),
    h("section", null, h("h3", { className: "ct-h4" }, "Remixes", h("span", null, `${mixes.length} · gallery themes with new colors and fonts`)),
      mixes.length ? h("div", { className: "cm-grid" }, mixes.map((x) => h(CommCard, { key: x.slug, x, bySlug, ...rest })))
        : h("div", { className: "ct-muted" }, "No remixes yet.")));
}

// ---------------------------------------------------------------------------
// Pop-ups: Share to Community, and Make your own theme. Both end on a prompt: "Start in a new chat" opens
// a new chat with it typed in (the SDK's openChat, autoSend off, so the person presses Send); Copy is
// the fallback on a host without openChat.
// ---------------------------------------------------------------------------
function Dialog({ title, onClose, children, wide }) {
  const box = useRef(null);
  useModal(box);
  useEffect(() => { box.current?.focus(); const k = (e) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  // No close on a click outside the box: a stray click, or a text selection dragged past its edge,
  // must not throw away what the person typed. Only ✕ and Escape close it.
  return h("div", { className: "cm-dim" },
    h("div", { className: `cm-dlg${wide ? " wide" : ""}`, role: "dialog", "aria-modal": true, "aria-label": title, tabIndex: -1, ref: box },
      h("div", { className: "cm-dlg-h" }, h("h2", null, title), h("button", { className: "ct-btn sm", onClick: onClose, "aria-label": "Close" }, "✕")),
      children));
}

const useLauncher = typeof sdk.useChatLauncher === "function" ? sdk.useChatLauncher : () => null;

function PromptBox({ text, onCopy, copied, onStart, fold }) {
  const open = useLauncher()?.openChat;
  return h("div", { className: "cm-prompt" },
    fold ? h("details", { className: "cm-see" }, h("summary", null, "See the prompt"), h("pre", null, text)) : h("pre", null, text),
    h("div", { className: "cm-btns" },
      open
        ? h("button", { className: "ct-btn p", onClick: () => { onStart?.(); open({ message: text, autoSend: false }); } }, "Start in a new chat ›")
        : h("button", { className: "ct-btn p", onClick: () => { onStart?.(); onCopy(); } }, copied ? "✓ Copied" : "Copy the prompt"),
      h("span", { className: "ct-muted" }, open ? "The prompt is typed in for you; press Send." : "Paste it into a new chat.")));
}

// The quick checks, as the backend would answer them: [{name, ok, note, fix}].
export function ShareDialog({ r, checks, onClose, onEdit, onStart, target = "", reviewName = "review" }) {
  const [copied, setCopied] = useState(false);
  const bad = checks.filter((c) => !c.ok);
  const remixOf = r.kind === "remix";
  const text = `Use the crew-themes-share skill to share my ${remixOf ? "remix" : "theme"} "${r.name}" (${r.slug}) with the Community.`;
  return h(Dialog, { title: `Share ${r.name} with everyone`, onClose },
    h("div", { className: "cm-share-top" },
      h("img", { src: logo(r.basedOn?.slug || r.slug), alt: "", onError: (e) => { e.currentTarget.style.visibility = "hidden"; } }),
      h("div", null, h(KindBadge, { kind: remixOf ? "remix" : "theme" }),
        h("div", { className: "ct-muted" }, remixOf ? ["Remix of ", h("b", { key: "b" }, r.basedOn?.name || "a gallery theme"), " · by you"] : "A new theme · by you"))),
    h("h3", { className: "ct-h4" }, "1 · Quick checks", h("span", null, bad.length ? `${bad.length} to fix` : "all passed")),
    h("ul", { className: "cm-checks" }, checks.map((c) => h("li", { key: c.name, className: c.ok ? "ok" : "bad" },
      h("span", { className: "cm-tick" }, c.ok ? "✓" : "✕"), h("span", null, h("b", null, c.name), c.note && h("span", { className: "ct-muted" }, ` · ${c.note}`),
        !c.ok && c.fix && h("span", { className: "cm-fix" }, c.fix))))),
    bad.length
      ? h("div", { className: "cm-btns" },
          remixOf && onEdit ? h("button", { className: "ct-btn p", onClick: onEdit }, "Edit the remix")
            : h("span", { className: "ct-muted" }, "Ask your agent to fix it with the crew-themes-make skill."),
          h("span", { className: "ct-muted" }, "Fix it, save, and press Share again."))
      : [h("h3", { key: "h", className: "ct-h4" }, "2 · Send it for review"),
         h("ol", { key: "o", className: "cm-steps" },
           h("li", null, "Your agent runs the full checks (the same ones the registry build runs, plus the scene's power and left-edge checks)", remixOf ? "." : " and takes the screenshots."),
           h("li", null, "It shows you every file and the review text, and waits for your yes."),
           h("li", null, `It opens a ${reviewName} on `, h("b", null, target), " with your own sign-in. When its automated checks pass, it merges and everyone sees it under Community.")),
         h(PromptBox, { key: "p", text, copied, onStart, onCopy: () => { navigator.clipboard?.writeText(text).catch(() => {}); setCopied(true); } })]);
}

const SAMPLE_NAME = "Harbor Fog";
const SAMPLE_MOOD ="A quiet harbor at dawn: grey-blue water, a lighthouse blinking far off, gulls now and then. Calm, low contrast, easy on the eyes.";

export function MakeDialog({ onClose, share = false }) {
  const [name, setName] = useState("");
  const [mood, setMood] = useState("");
  const [copied, setCopied] = useState(false);
  // Empty fields are left out; the agent asks for them.
  const text = `Use the crew-themes-make skill to make a new theme${name.trim() ? ` called "${name.trim()}"` : ""}.${mood.trim() ? ` ${mood.trim()}` : ""}`;
  return h(Dialog, { title: "Make your own theme", onClose, wide: true },
    h("div", { className: "cm-make-grid" },
      h("div", { className: "cm-form" },
        h("label", null, h("span", null, "Name"), h("input", { value: name, placeholder: SAMPLE_NAME, onChange: (e) => setName(e.target.value) })),
        h("label", null, h("span", null, "What should it feel like? What does the idle scene show?"),
          h("textarea", { rows: 4, value: mood, placeholder: SAMPLE_MOOD, onChange: (e) => setMood(e.target.value) }))),
      h("div", { className: "cm-what" },
        h("h3", { className: "ct-h4" }, "Your agent will"),
        h("ol", { className: "cm-steps" },
          h("li", null, "Ask a few questions: the mood, the ghost's prop, what the scenes show."),
          h("li", null, "Show you each part in the chat, one at a time: colors, fonts, theme icon, idle scene, always-on art, Thinking icons."),
          h("li", null, "You pick one, tweak it or ask for new options, then approve it."),
          h("li", null, "Check it and show you everything once more. Then you install it in ", h("b", null, "Library, My Themes"), "."),
          share && h("li", null, "Offer to share it with the Community.")),
        h("div", { className: "ct-muted" }, share ? "About 20 to 40 minutes. Nothing is shared until you say yes." : "About 20 to 40 minutes. It stays on this computer."))),
    h(PromptBox, { text, copied, fold: true, onCopy: () => { navigator.clipboard?.writeText(text).catch(() => {}); setCopied(true); } }));
}

// A shared remix's review state, from /shared: in review (with its review id), changes, live.
export function ShareState({ s, t, slug }) {
  if (!s) return null;
  if (s.state === "live") return h("span", { className: "cm-st live" }, "✓ In Community");
  if (s.state === "preparing") {
    // A chat that was closed or never ran would leave this up for hours; ✕ stops it.
    const stop = () => t?.post(`${APP}/share/cancel`, { slug }).then(() => window.dispatchEvent(new Event("ct-shared")));
    return h("span", { className: "cm-st review", title: "Your agent is checking it and getting the code review ready in a chat. The review link shows here once it is posted." },
      "Sharing in a chat…",
      t && slug && h("button", { className: "cm-st-x", title: "Stop sharing (the chat was closed or did not start)", "aria-label": "Stop sharing", onClick: stop }, "✕"));
  }
  if (s.state === "changes") return h("a", { className: "cm-st changes", href: s.url, target: "_blank", rel: "noreferrer" }, "Changes asked · ", s.cr);
  return h("a", { className: "cm-st review", href: s.url, target: "_blank", rel: "noreferrer" }, "In review · ", s.cr);
}

export const COMMUNITY_STYLE = `
.cm-badge{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:2px 7px;border-radius:999px;line-height:1.5;white-space:nowrap}
.cm-badge svg{flex:none;display:inline-block}.cm-badge.th{background:var(--ct-a);color:var(--ct-af,#fff);border:1px solid var(--ct-a)}
.cm-badge.rx{background:var(--ct-e);color:var(--ct-a);border:1.5px dashed var(--ct-a)}
.cm-by{font-size:12.5px}.cm-base{font-weight:600;text-decoration:underline}
.cm-shelf .ct-h4{flex-wrap:wrap}.cm-h-right{margin-left:auto;text-transform:none;letter-spacing:0;font-weight:400}
.cm-filter button{font-size:12.5px;padding:4px 11px}
.cm-h-right{display:flex;gap:10px;align-items:center}.cm-all{font-size:13px;font-weight:600;text-transform:none;letter-spacing:0}
.cm-strip{min-width:0}
.cm-scroll>.cm-mk{flex:0 0 112px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:12px 10px;border-radius:12px;border:1.5px solid var(--ct-a);background:color-mix(in srgb,var(--ct-a) 10%,transparent);color:inherit;font:inherit;text-align:center;cursor:pointer}
.cm-mk:hover{background:color-mix(in srgb,var(--ct-a) 18%,transparent)}.cm-mk b{font-size:13px;line-height:1.25}
.cm-mk-plus{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font-size:24px;background:var(--ct-a);color:var(--ct-af,#fff)}.cm-card{position:relative}
.cm-scroll{display:flex;gap:12px;overflow-x:auto;padding-bottom:8px;scroll-snap-type:x proximity;scrollbar-width:thin}
.cm-scroll>*{flex:0 0 max(250px,calc((100% - 36px) / 4));scroll-snap-align:start}
@media (max-width:1000px){.cm-scroll>*{flex-basis:max(240px,calc((100% - 12px) / 2))}}
.cm-page{display:flex;flex-direction:column;gap:22px;padding:6px 0 20px}
.cm-page .ct-h4{align-items:center}.cm-page .ct-h4 > span:last-child{text-transform:none;letter-spacing:0;font-weight:400}
.cm-hero{display:flex;gap:16px;align-items:flex-end;flex-wrap:wrap;justify-content:space-between}.cm-hero h2{margin:0 0 2px;font-size:22px}
.cm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.cm-card{border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e);overflow:hidden;display:flex;flex-direction:column;min-width:0}
.cm-txt .cm-by{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cm-txt .cm-root{display:flex;gap:4px;align-items:center}.cm-arrow{flex:none;opacity:.8}.ct-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.cm-root .cm-base{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.cm-pic{position:relative;border:0;padding:0;background:var(--ct-h);cursor:pointer;display:block}
.cm-pic img{width:100%;aspect-ratio:1200/450;object-fit:cover;display:block}
.cm-pic .cm-badge{position:absolute;right:8px;top:8px;width:max-content;flex-direction:row;box-shadow:0 1px 4px rgba(0,0,0,.25)}
.cm-body{display:flex;align-items:center;gap:10px;padding:9px 10px}
.cm-ic{position:relative;flex:none;width:36px;height:36px}.cm-ic img{width:36px;height:36px;border-radius:9px}
.cm-txt{display:flex;flex-direction:column;min-width:0;flex:1}.cm-txt b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cm-make{align-items:flex-start;justify-content:center;gap:6px;padding:16px;border:1.5px dashed var(--ct-b);background:none;cursor:pointer;text-align:left;font:inherit;color:inherit;min-height:150px}
.cm-make:hover{border-color:var(--ct-a)}
.cm-make-plus{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:22px;background:var(--ct-a);color:var(--ct-af,#fff)}
.cm-make .ct-muted{font-size:12.5px}
.ct-row.ct-sub{font-size:11.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--ct-m);font-weight:700;padding:6px 10px 2px 26px;cursor:default;display:flex;gap:6px;align-items:center}
.ct-row.ct-sub:hover{background:none}
.cm-info-by{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:2px 0 4px}.cm-info-by .cm-badge{flex:none;width:auto}
.cm-dim{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}
.cm-dlg{background:var(--card,var(--ct-e));color:inherit;border:1px solid var(--ct-b);border-radius:14px;padding:18px 20px;width:min(560px,100%);max-height:calc(100vh - 32px);overflow:auto;box-shadow:0 12px 40px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:12px;outline:none}
.cm-dlg.wide{width:min(860px,100%)}
.cm-dlg-h{display:flex;align-items:center;gap:10px}.cm-dlg-h h2{margin:0;font-size:19px;flex:1}
.cm-dlg .ct-h4{margin:4px 0 0}
.cm-share-top{display:flex;gap:12px;align-items:center}.cm-share-top img{width:44px;height:44px;border-radius:10px}
.cm-checks{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.cm-checks li{display:flex;gap:9px;align-items:flex-start;font-size:13.5px}
.cm-tick{flex:none;width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}
.cm-checks .ok .cm-tick{background:color-mix(in srgb,var(--ct-ok) 18%,transparent);color:var(--ct-ok)}
.cm-checks .bad .cm-tick{background:color-mix(in srgb,var(--danger,#c0392b) 18%,transparent);color:var(--danger,#c0392b)}
.cm-fix{display:block;font-size:12.5px;margin-top:2px;color:var(--danger,#c0392b)}
.cm-steps{margin:0;padding-left:22px;list-style:decimal outside;font-size:13.5px}.cm-steps li{display:list-item;list-style:inherit}.cm-steps li+li{margin-top:5px}
.cm-prompt pre{margin:0 0 10px;padding:10px 12px;border:1px solid var(--ct-b);border-radius:8px;background:var(--ct-h);white-space:pre-wrap;font-size:12.5px}
.cm-btns{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.cm-btns a{text-decoration:none;color:inherit}
.cm-make-grid{display:grid;grid-template-columns:1.2fr 1fr;gap:18px}
@media (max-width:760px){.cm-make-grid{grid-template-columns:1fr}}
.cm-form{display:flex;flex-direction:column;gap:10px}
.cm-form label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600}
.cm-form input,.cm-form textarea{font:inherit;font-weight:400;padding:7px 9px;border:1px solid var(--ct-b);border-radius:8px;background:var(--ct-e);color:inherit;resize:vertical}
.cm-form input::placeholder,.cm-form textarea::placeholder{color:inherit;opacity:.45}
.cm-see{margin:0 0 10px;font-size:12.5px}.cm-see summary{cursor:pointer;margin-bottom:6px}
.cm-st{font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;text-decoration:none;white-space:nowrap}
.cm-st.review{color:var(--ct-a);border:1px solid var(--ct-a)}
.cm-st-x{margin-left:6px;padding:0 2px;border:0;background:none;color:inherit;font:inherit;cursor:pointer;opacity:.7}.cm-st-x:hover{opacity:1}
.cm-st.changes{color:color-mix(in srgb,#b26a00 75%,var(--text,#1d1b18));border:1px solid #b26a00}
.cm-st.live{color:var(--ct-ok);border:1px solid var(--ct-ok)}
`;
