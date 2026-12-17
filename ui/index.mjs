// Crew Themes app UI - hand-written ESM, no build step (the host import map supplies react
// and @kirocrew/app-sdk, and the module default-exports a component).
//
// Layout B: a Browse tree on the left (Home, then every collection and its themes) and
// the chosen view on the right: Home (theme in use, new in the last 7 days,
// favorites, recently used) or one theme (preview, details, Use / Install, Favorite,
// prev/next, the rest of its collection). The very first open shows a loading state
// while the backend downloads the gallery; nothing needs a button press.
//
// Installs go through the gateway's own /api/themes/install with the folder path the
// app's /prepare returns, so the gateway's validator checks every theme. The page never
// sends a file path it made up.

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import * as sdk from "@kirocrew/app-sdk";
import { makeTransport, errText, upload } from "./transport.mjs";
import { roving, onRove } from "./a11y.mjs";
import { RemixView, REMIX_STYLE, guideWanted } from "./remix.mjs";
import { C, BTN, PRIMARY, off, ago, STYLE } from "./look.mjs";
import { MixPic, MINE_STYLE } from "./mine.mjs";
import { Remixes, REMIXES_STYLE } from "./remixes.mjs";
import { Library, MadeByYou, InstalledPage, BuiltinPage, LIBRARY_STYLE } from "./library.mjs";
import { readableBuiltins, builtinBase, builtinOf, colorOf, BuiltinIcon, BUILTIN_STYLE } from "./builtins.mjs";
import { Settings, SETTINGS_STYLE } from "./settings.mjs";
import { Surprise, SURPRISE_STYLE, DiceIcon } from "./surprise.mjs";
import { StarterPicks, STARTER_STYLE, STARTER_GOAL } from "./starter.mjs";
import { applyLive, applyLiveSoon, noteInstalled } from "./live.mjs";
import { Stage, SceneThumb, STAGE_STYLE, dashMode } from "./stage.mjs";
import { CALTOUR_STYLE } from "./caltour.mjs";
import { useCalendar, actOn, CalendarHomeCard, AskCard, CalendarPage, AddToCalendar, CalendarSettings, CALENDAR_STYLE } from "./calendar.mjs";
import { ED, loadEdition } from "./edition.mjs";
import { YourThemesStrip } from "./yours.mjs";
import { CommunityStrip, CommunityPage, KindBadge, ByLine, KindFilter, countKinds, kindOf, isCommunity, ShareDialog, MakeDialog, COMMUNITY_STYLE } from "./community.mjs";

const h = React.createElement;
const VERSION = "1.2.0";
// The last catalog this browser saw, so opening the app tab shows the themes at once instead of the
// loading screen; load() then refreshes it. Kept per app version (the catalog's shape can change).
const BOOT_KEY = "crew-themes:boot";
function readBoot() {
  try { const b = JSON.parse(localStorage.getItem(BOOT_KEY) || "null"); return b && b.v === VERSION && Array.isArray(b.cols) ? b : null; } catch { return null; }
}
function saveBoot(b) {
  try { localStorage.setItem(BOOT_KEY, JSON.stringify({ v: VERSION, ...b })); } catch { /* full or private window: the loading screen shows instead */ }
}
const APP = "/api/apps/crew-themes";
const pic = (slug) => `${APP}/preview/${slug}`;
const logo = (slug) => `${APP}/logo/${slug}`;
// The companion site (Copy link, the welcome page) comes from an add-on; with none there is no site.
const site = () => ED.site;

// The restricted-use badge for an internal collection (only an add-on lists one; its words come from the add-on).
// `tip` adds the styled hover label; inside the scrolling tree the native title is used instead,
// because the label would be cut off at the tree's edge.

// Check for new themes now: a circular arrow, drawn so it sits on the text line (the ↻ glyph sat low).
function RefreshIcon() {
  return h("svg", { viewBox: "0 0 24 24", width: 14, height: 14, fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
    h("path", { d: "M20 11a8 8 0 1 0-2.3 5.7" }), h("path", { d: "M20 4v7h-7" }));
}

// Remix: a palette with a brush (the same idea as the app's Palette page icon).
function RemixIcon() {
  return h("svg", { viewBox: "0 0 24 24", width: 16, height: 16, fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
    h("path", { d: "M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z" }),
    h("circle", { cx: 7.5, cy: 11, r: 1.1, fill: "currentColor", stroke: "none" }),
    h("circle", { cx: 10, cy: 7, r: 1.1, fill: "currentColor", stroke: "none" }),
    h("circle", { cx: 14.5, cy: 7, r: 1.1, fill: "currentColor", stroke: "none" }));
}
function Lock({ tip = true }) {
  const INTERNAL = ED.badge;
  return h("span", { className: "ct-int", role: "img", "aria-label": INTERNAL, title: tip ? undefined : INTERNAL, "data-tip": tip ? INTERNAL : undefined, tabIndex: tip ? 0 : undefined },
    h("svg", { viewBox: "0 0 24 24", width: "1em", height: "1em", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
      h("rect", { x: 5, y: 11, width: 14, height: 10, rx: 2 }), h("path", { d: "M8 11V8a4 4 0 0 1 8 0v3" })));
}

function Chips({ colors }) {
  return h("span", { className: "ct-chips" }, (colors || []).map((c, i) => h("i", { key: i, title: c, style: { background: c } })));
}

// ---------------------------------------------------------------------------
// Left: the Browse tree.
// ---------------------------------------------------------------------------
const SIDE_KEY = "crew-themes:side";
function useNarrow(px) {
  const q = typeof matchMedia === "function" ? matchMedia(`(max-width:${px}px)`) : null;
  const [on, setOn] = useState(!!q?.matches);
  useEffect(() => { if (!q) return undefined; const f = () => setOn(q.matches); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, [px]); // eslint-disable-line react-hooks/exhaustive-deps
  return on;
}
const sideWanted = () => { try { return localStorage.getItem(SIDE_KEY) !== "hidden"; } catch { return true; } };

function Tree({ cols, shelves, view, open, current, installed, favs, updates, q, onPick, onToggle }) {
  const needle = q.trim().toLowerCase();
  const sel = useRef(null);
  useEffect(() => { sel.current?.scrollIntoView({ block: "nearest" }); }, [view.slug]);
  const rows = [h("button", { key: "home", className: `ct-row ct-home${view.kind === "home" ? " on" : ""}`, onClick: () => onPick({ kind: "home" }) }, "⌂  Home")];
  let shown = 0;
  // Community is pinned right under Home; the rest go under Home's shelf names, in Home's order.
  const byTitle = new Map(cols.map((c) => [c.title, c]));
  const order = [...cols.filter(isCommunity).map((c) => ["", c])];
  const placed = new Set(order.map(([, c]) => c.title));
  for (const s of shelves || []) for (const t of s.collections) { const c = byTitle.get(t); if (c && !placed.has(t)) { order.push([s.title, c]); placed.add(t); } }
  for (const c of cols) if (!placed.has(c.title)) order.push([shelves?.length ? "More" : "", c]);
  let lastShelf = "";
  for (const [shelf, c] of order) {
    const themes = needle ? c.themes.filter((x) => `${x.name} ${x.tagline || ""} ${c.title}`.toLowerCase().includes(needle)) : c.themes;
    if (needle && !themes.length) continue;
    if (!c.themes.length) continue;
    if (shelf && shelf !== lastShelf) rows.push(h("div", { key: `s:${shelf}`, className: "ct-shelf-h" }, shelf));
    lastShelf = shelf;
    const isOpen = needle || open.has(c.title);
    const have = c.themes.filter((x) => installed.has(x.slug)).length;
    rows.push(h("button", { key: `g:${c.title}`, className: "ct-group", "aria-expanded": !!isOpen, onClick: () => onToggle(c.title) },
      h("span", { className: "ct-caret" }, isOpen ? "▾" : "▸"), c.title, c.internal && h(Lock, { tip: false }),
      h("small", null, have ? `${have}/${c.themes.length}` : c.themes.length)));
    if (!isOpen) continue;
    const comm = isCommunity(c);
    let lastKind = "";
    for (const x of comm ? [...themes].sort((a, b) => kindOf(a).localeCompare(kindOf(b)) * -1) : themes) {
      shown++;
      if (comm && kindOf(x) !== lastKind) {
        lastKind = kindOf(x);
        rows.push(h("div", { key: `k:${lastKind}`, className: "ct-row ct-sub" }, lastKind === "remix" ? "Remixes" : "Themes", h("small", null, countKinds(themes)[lastKind])));
      }
      const on = view.kind === "theme" && view.slug === x.slug;
      rows.push(h("button", { key: x.slug, ref: on ? sel : undefined, className: `ct-row ct-theme${on ? " on" : ""}`, onClick: () => onPick({ kind: "theme", slug: x.slug }) },
        h("img", { src: logo(x.slug), alt: "", loading: "lazy" }),
        h("span", { className: "ct-name" }, x.name),
        current === `custom-${x.slug}` ? h("span", { className: "ct-pill" }, "In use")
          : updates[x.slug] ? h("span", { className: "ct-mark up", title: `Update to ${updates[x.slug].latest}` }, "↑")
          : favs.includes(x.slug) ? h("span", { className: "ct-mark", title: "Favorite" }, "♥")
          : installed.has(x.slug) ? h("span", { className: "ct-mark ok", title: "Installed" }, "✓") : null));
    }
  }
  if (needle && !shown) rows.push(h("div", { key: "none", className: "ct-muted", style: { padding: "8px 10px" } }, "No themes match."));
  return h("nav", { className: "ct-tree", "aria-label": "Collections and themes" }, rows);
}

function SkeletonTree() {
  return h("div", { className: "ct-tree", "aria-hidden": true },
    Array.from({ length: 22 }, (_, i) => h("div", { key: i, className: "ct-sk", style: i % 7 ? { width: 150 - ((i * 13) % 60), margin: "7px 0 7px 22px" } : { width: 110, height: 18, margin: "16px 0 6px 8px" } })));
}

// ---------------------------------------------------------------------------
// Right: Home.
// ---------------------------------------------------------------------------
function MiniCard({ x, installed, inUse, busy, onOpen, onUse, onInstall, onRemix, sub }) {
  return h("div", { className: "ct-mini" },
    h("button", { className: "ct-mini-pic", onClick: onOpen, "aria-label": `Open ${x.name}` }, h("img", { src: pic(x.slug), alt: "", loading: "lazy" })),
    h("div", { className: "ct-mini-body" },
      h("button", { className: "ct-link", onClick: onOpen }, h("b", null, x.name)),
      h("span", { className: "ct-muted" }, sub, x.internal && h(Lock))),
    h("div", { className: "ct-mini-act" },
      inUse ? h("span", { className: "ct-ok" }, "In use")
        : installed ? h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: () => onUse(x) }, "Use")
        : h("button", { className: "ct-btn sm p", disabled: !!busy, onClick: () => onInstall([x], true) }, busy === x.slug ? "Installing..." : "Install"),
      onRemix && h("button", { className: "ct-btn sm ct-rx ct-rx-ic ct-tip", onClick: onRemix, "data-tip": "Remix this theme", "aria-label": `Remix ${x.name}` }, h(RemixIcon))));
}

function Updates({ updates, bySlug, busy, onInstall, onPick }) {
  const rows = Object.entries(updates).sort((a, b) => `${a[1].group} ${a[1].name}`.localeCompare(`${b[1].group} ${b[1].name}`));
  return h("div", { className: "ct-uplist" }, rows.map(([slug, u]) => h("div", { key: slug, className: "ct-uprow" },
    h("img", { src: logo(slug), alt: "", loading: "lazy" }),
    h("button", { className: "ct-link", onClick: () => onPick({ kind: "theme", slug }) }, h("b", null, u.name)),
    h("span", { className: "ct-muted" }, u.group),
    h("span", { className: "ct-ver" }, `${u.version} → ${u.latest}`),
    h("span", { className: "ct-note" }, u.note || "No notes for this version."),
    bySlug.get(slug) && h("button", { className: "ct-btn sm", disabled: !!busy, onClick: () => onInstall([bySlug.get(slug)], false) }, busy === slug ? "Updating..." : "Update"))));
}

// The theme in use, as a small card that leads Home's first row: a gallery theme, a remix, a
// theme you made, a theme from outside the gallery, or none.
function InUseCard({ cur, bi, mix, base, mine, other, onPick, onEditMix, onRemixes, onMade }) {
  const txt = (k, name, rest) => h("span", { className: "ct-iu-txt" }, h("span", { className: "ct-muted" }, k),
    h("b", { className: "ct-iu-line" }, name), rest && h("span", { className: "ct-muted ct-iu-line" }, rest));
  if (bi) return h("div", { className: "ct-iu" },
    h("div", { className: "ct-iu-main" }, h(BuiltinIcon, { slug: bi.slug, size: 44 }), txt("In use", bi.name, "Comes with Kiro Crew")),
    h("div", { className: "ct-iu-foot" }, h("span", null),
      h("button", { className: "ct-btn sm ct-rx", onClick: () => onPick({ kind: "remix", slug: bi.slug }), title: "Make your own version with new colors and fonts" }, h(RemixIcon), "Remix")));
  if (cur) return h("div", { className: "ct-iu" },
    h("button", { className: "ct-iu-main", onClick: () => onPick({ kind: "theme", slug: cur.slug }), title: `Open ${cur.name}` },
      h("img", { src: logo(cur.slug), alt: "" }), txt("In use", cur.name, cur.group)),
    h("div", { className: "ct-iu-foot" }, h(Chips, { colors: cur.palette?.dark }),
      h("button", { className: "ct-btn sm ct-rx", onClick: () => onPick({ kind: "remix", slug: cur.slug }), title: "Make your own version with new colors and fonts" }, h(RemixIcon), "Remix")));
  if (mix) return h("div", { className: "ct-iu" },
    h("div", { className: "ct-iu-main" }, base?.builtin ? h(BuiltinIcon, { slug: base.slug, size: 44 }) : base ? h("img", { src: logo(base.slug), alt: "" }) : h(MixPic, { mix }),
      txt("In use · your remix", mix.name, `A remix of ${mix.basedOn?.name || "a gallery theme"}`)),
    h("div", { className: "ct-iu-foot" },
      base && h("button", { className: "ct-btn sm p", onClick: () => onEditMix(base, mix) }, "Edit"),
      h("button", { className: "ct-btn sm", onClick: onRemixes }, "All remixes")));
  if (mine) return h("div", { className: "ct-iu" },
    h("button", { className: "ct-iu-main", onClick: onMade, title: "Open My Themes" },
      h("img", { src: logo(mine.slug), alt: "", onError: (e) => { e.currentTarget.style.visibility = "hidden"; } }),
      txt("In use · made by you", mine.name, mine.state === "new" ? "Not installed yet" : mine.state === "changed" ? "Changed: reinstall it" : "Made with your agent")),
    h("div", { className: "ct-iu-foot" }, h("button", { className: "ct-btn sm", onClick: onMade }, "My Themes")));
  return h("div", { className: "ct-iu plain" }, h("div", { className: "ct-iu-main" },
    other ? txt("In use", other, "From outside the gallery") : txt("Nothing picked yet", "Pick a theme", "Choose one below")));
}

// Shortcuts to the Library tabs, in the Library's own order, with how many each holds.
function LibraryCard({ counts, onLib }) {
  const rows = [["made", "✦", "My Themes"], ["remixes", "✎", "My Remixes"], ["installed", "▦", "Installed"], ["favs", "♥", "Favorites"]];
  return h("section", { className: "ct-icard ct-libc" },
    h("h2", { className: "ct-h4" }, "Library"),
    rows.map(([id, ic, label]) => h("button", { key: id, className: "ct-libr", onClick: () => onLib(id), title: `Open ${label} in Library` },
      h("i", { className: `ct-libi ${id}`, "aria-hidden": true }, ic), h("span", null, label), h("b", null, counts[id] ?? 0), h("em", { "aria-hidden": true }, "›"))));
}

// A short row of theme icons (New this week, Recently used, Favorites).
function IconRow({ title, note, slugs, bySlug, onPick, empty, more, area }) {
  const items = slugs.map((s) => bySlug.get(s)).filter(Boolean);
  if (!items.length && !empty) return null;
  return h("section", { className: `ct-icard${area ? ` ${area}` : ""}` },
    h("h2", { className: "ct-h4" }, title, note && h("span", null, note), more && h("button", { className: "ct-link ct-more-link", onClick: more }, "See all ›")),
    h("div", { className: "ct-icons" }, items.map((x) => h("button", { key: x.slug, className: "ct-ic", onClick: () => onPick({ kind: "theme", slug: x.slug }), title: x.name },
      h("img", { src: logo(x.slug), alt: "", loading: "lazy" }), h("b", null, x.name), h("small", null, x.group))),
      !items.length && h("div", { className: "ct-ic-empty" }, empty)));
}

// A newest collection, in its first theme's own dark colors.
function NewBanner({ c, installed, busy, onPick, onInstall }) {
  const [bg = "#222", card = "#333", accent = "#fff", text = "#fff"] = c.themes[0]?.palette?.dark || [];
  const missing = c.themes.filter((x) => !installed.has(x.slug));
  return h("div", { className: "ct-ban", style: { background: `linear-gradient(150deg, ${bg}, ${card} 70%)`, color: text, "--ban-a": accent, "--ban-bg": bg, "--ban-t": text } },
    h("div", { className: "ct-ban-k" }, c.new ? `New · ${c.themes.length} themes` : `${c.themes.length} themes`),
    h("h2", null, c.title, c.internal && h(Lock)),
    c.blurb && h("div", { className: "ct-ban-b" }, c.blurb),
    h("div", { className: "ct-ban-ic" }, c.themes.slice(0, 8).map((x) => h("button", { key: x.slug, onClick: () => onPick({ kind: "theme", slug: x.slug }), title: x.name },
      h("img", { src: logo(x.slug), alt: x.name, loading: "lazy" })))),
    h("div", { className: "ct-ban-btns" },
      missing.length ? h("button", { className: "ct-btn sm ct-ban-p", disabled: !!busy, onClick: () => onInstall(missing, false) },
        busy === "*" ? "Installing..." : missing.length === c.themes.length ? "Install all" : `Install the other ${missing.length}`)
        : h("span", { className: "ct-ban-ok" }, "✓ All installed"),
      h("button", { className: "ct-btn sm ct-ban-s", onClick: () => onPick({ kind: "theme", slug: c.themes[0].slug }) }, "See them")));
}

// One collection on a shelf: four big icons, its name and how many you have.
function ColCard({ c, installed, onPick }) {
  const n = c.themes.length, have = c.themes.filter((x) => installed.has(x.slug)).length;
  return h("button", { className: "ct-cc", onClick: () => onPick({ kind: "theme", slug: c.themes[0].slug }), title: `Open ${c.title}` },
    h("span", { className: "ct-cc-q" }, c.themes.slice(0, 4).map((x) => h("img", { key: x.slug, src: logo(x.slug), alt: "", loading: "lazy" })),
      n > 4 && h("span", { className: "ct-cc-more" }, `+${n - 4}`)),
    h("span", { className: "ct-cc-n" }, h("b", null, c.title), c.internal && h(Lock, { tip: false }), h("small", null, n), c.new && h("span", { className: "ct-new" }, "New")),
    c.blurb && h("span", { className: "ct-cc-b" }, c.blurb),
    have === n ? h("span", { className: "ct-cc-st ok" }, "✓ All installed")
      : have ? [h("span", { key: "b", className: "ct-cc-bar" }, h("i", { style: { width: `${Math.round((have / n) * 100)}%` } })), h("span", { key: "t", className: "ct-cc-st" }, `${have} of ${n} installed`)]
      : h("span", { className: "ct-cc-st" }, "Not installed yet"));
}

// A shelf that scrolls sideways; its arrows show only when it is wider than the page.
function ShelfRow({ title, cols, installed, onPick }) {
  const box = useRef(null);
  const [edge, setEdge] = useState({ over: false, start: true, end: true });
  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const next = { over: el.scrollWidth > el.clientWidth + 2, start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 };
    setEdge((e) => (e.over === next.over && e.start === next.start && e.end === next.end ? e : next));
  }, []);
  useEffect(() => {
    measure();
    if (typeof ResizeObserver !== "function" || !box.current) return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [measure, cols.length]);
  const go = (dir) => box.current?.scrollBy({ left: dir * box.current.clientWidth * 0.8, behavior: "smooth" });
  return h("section", null,
    h("h2", { className: "ct-h4" }, title, h("span", null, `${cols.length} ${cols.length === 1 ? "collection" : "collections"}`),
      edge.over && h("span", { className: "ct-arrows" },
        h("button", { className: "ct-btn sm", disabled: edge.start, onClick: () => go(-1), "aria-label": `Scroll ${title} left` }, "‹"),
        h("button", { className: "ct-btn sm", disabled: edge.end, onClick: () => go(1), "aria-label": `Scroll ${title} right` }, "›"))),
    h("div", { className: `ct-rowwrap${edge.over && !edge.end ? " fade" : ""}` },
      h("div", { className: "ct-row-sc", ref: box, onScroll: measure }, cols.map((c) => h(ColCard, { key: c.title, c, installed, onPick })))));
}

function Home({ home, cols, shelves, featured, bySlug, bases, current, updates, onUpdateAll, mixes, names, made, onMade, onEditMix, onRemixes, onLib, onMake, onCommunity, onCollections, calCard, yours, starter, ...rest }) {
  const nUp = Object.keys(updates || {}).length;
  const [showUp, setShowUp] = useState(false);
  const curSlug = current.startsWith("custom-") ? current.slice(7) : "";
  const byTitle = useMemo(() => new Map((cols || []).map((c) => [c.title, c])), [cols]);
  const cur = bySlug.get(curSlug);
  const mix = !cur && mixes?.get(curSlug);
  const bi = !curSlug ? builtinOf(`builtin-${current}`) : null;   // a theme that comes with Kiro Crew
  return h("div", { className: "ct-home-pane" },
    nUp > 0 && h("div", { className: "ct-banner-wrap" },
      h("div", { className: "ct-banner" }, `${nUp} theme ${nUp === 1 ? "update" : "updates"} available.`,
        h("button", { className: "ct-link ct-muted", style: { textDecoration: "underline" }, "aria-expanded": showUp, onClick: () => setShowUp(!showUp) }, showUp ? "Hide the list" : "See what's new"),
        h("button", { className: "ct-btn sm p", style: { marginLeft: "auto" }, disabled: !!rest.busy, onClick: onUpdateAll }, rest.busy === "*" ? "Updating..." : nUp === 1 ? "Update it" : `Update all ${nUp}`)),
      showUp && h(Updates, { updates, bySlug, busy: rest.busy, onInstall: rest.onInstall, onPick: rest.onPick })),
    h("div", { className: `ct-you${calCard ? " cal" : ""}` },
      h(InUseCard, { cur, bi, mix, base: mix ? (bases || bySlug).get(mix.basedOn?.slug) : null, mine: !cur && !mix ? made?.get(curSlug) : null,
        other: curSlug && !cur && !mix ? names?.[curSlug] || curSlug : "", onPick: rest.onPick, onEditMix, onRemixes, onMade }),
      calCard,
      h(IconRow, { title: "New", area: "new", slugs: (home?.new || []).slice(0, 12), bySlug, onPick: rest.onPick }),
      h(IconRow, { title: "Recently used", area: "rec", slugs: (home?.recent || []).filter((s) => s !== curSlug).slice(0, 12), bySlug, onPick: rest.onPick }),
      h(LibraryCard, { counts: { ...rest.libCounts, favs: (home?.favorites || []).length }, onLib })),
    starter,
    // No Community (no add-on): your own themes and remixes get the row, with the Make card first.
    yours && h(YourThemesStrip, { made, mixes, bySlug, current, onMake, onLib, onUse: rest.onUse, onInstallMade: rest.onInstallMade,
      installed: rest.installed, busy: rest.busy, onPick: rest.onPick }),
    (cols || []).filter(isCommunity).map((c) => h(CommunityStrip, { key: "community", col: c, bySlug, current, onMake, onAll: onCommunity, ...rest })),
    h("h3", { className: "ct-h4 ct-all" }, "All collections",
      h("span", null, `${(cols || []).filter((c) => c.themes.length && !isCommunity(c)).length} collections · ${(cols || []).filter((c) => !isCommunity(c)).reduce((n, c) => n + c.themes.length, 0)} themes`),
      h("button", { className: "ct-btn sm ct-allcols", onClick: onCollections }, "Browse all collections ›")),
    (shelves?.length ? shelves : [{ title: "Collections", collections: (cols || []).map((c) => c.title) }]).map((s) => {
      const list = s.collections.map((t) => byTitle.get(t)).filter((c) => c?.themes.length);
      return list.length ? h(ShelfRow, { key: s.title, title: s.title, cols: list, installed: rest.installed, onPick: rest.onPick }) : null;
    }));
}

// ---------------------------------------------------------------------------
// Right: one theme.
// ---------------------------------------------------------------------------
function ThemeView({ x, col, bySlug, prev, next, installed, current, fav, used, upd, trying, busy, look, onLook, onPick, onUse, onInstall, onFav, onTry, onRemove, onCopy, calAdd }) {
  const inUse = current === `custom-${x.slug}`;
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setConfirm(false), [x.slug]);
  const missing = col.themes.filter((t) => !installed.has(t.slug));
  const comm = isCommunity(col);
  const [kind, setKind] = useState("all");
  const strip = comm && kind !== "all" ? col.themes.filter((t) => kindOf(t) === kind) : col.themes;
  return h("div", { className: "ct-theme-pane" },
    h("div", { className: "ct-stage" },
      // The left column: the preview, then the rest of the collection right under it (the details
      // column on the right is often taller than the preview).
      h("div", { className: "ct-left" }, h(Stage, { x, look, onLook }),
        h("div", { className: "ct-more" },
          h("h3", { className: "ct-h3" }, `More in ${col.title}`, col.internal && h(Lock), col.blurb && h("span", null, col.blurb),
        comm && h(KindFilter, { value: kind, onChange: setKind, counts: countKinds(col.themes) }),
        col.id && site() && h("button", { className: "ct-link ct-muted", style: { fontSize: 12.5, textDecoration: "underline" }, onClick: () => onCopy(`${site()}/g/${col.id}.html`, col.title) }, "Copy link"),
        missing.length > 0 && h("button", { className: "ct-btn sm", style: { marginLeft: "auto" }, disabled: !!busy, onClick: () => onInstall(missing, false) },
          busy === "*" ? "Installing..." : missing.length === col.themes.length ? `Install all ${missing.length}` : `Install the other ${missing.length}`)),
      h("div", { className: "ct-strip" }, strip.map((t) => h("button", { key: t.slug, className: `ct-thumb${t.slug === x.slug ? " on" : ""}`, onClick: () => onPick({ kind: "theme", slug: t.slug }), title: t.name },
        h(SceneThumb, { x: t, mode: look.mode, fallback: pic(t.slug) }), h("span", null, t.name)))))),
      h("div", { className: "ct-info" },
        h("h2", null, x.name, col.internal && h(Lock)),
        x.community && h("div", { className: "cm-info-by" }, h(KindBadge, { x }), h(ByLine, { x, bySlug, onPick })),
        x.tagline && h("div", { className: "ct-tag" }, x.tagline),
        h("div", { className: "ct-muted" }, h("b", null, col.title), x.community?.made ? ` · Shared ${x.community.made}` : "", x.fonts?.length ? ` · ${x.fonts.join(" + ")}` : ""),
        h("div", { className: "ct-chiprow" }, h(Chips, { colors: x.palette?.dark }), h(Chips, { colors: x.palette?.light })),
        h("div", { className: "ct-state" },
          inUse ? h("span", { className: "ct-ok" }, "✓ In use") : installed.has(x.slug) ? h("span", { className: "ct-ok" }, "✓ Installed") : h("span", { className: "ct-muted" }, "Not installed"),
          used ? h("span", { className: "ct-muted" }, ` · Used ${ago(used)}`) : null,
          upd ? h("div", { className: "ct-upd-note" }, `Version ${upd.latest} is out (you have ${upd.version}).`, upd.note ? ` ${upd.note}` : "") : null),
        h("div", { className: "ct-btns" },
          inUse ? null
            : installed.has(x.slug) ? h("button", { className: "ct-btn p", disabled: !!busy, onClick: () => onUse(x) }, "Use this theme")
            : h("button", { className: "ct-btn p", disabled: !!busy, onClick: () => onInstall([x], true) }, busy === x.slug ? "Installing..." : "Install and use"),
          h("button", { className: "ct-btn ct-rx", onClick: () => onPick({ kind: "remix", slug: x.slug }), title: "Make your own version with new colors and fonts" }, h(RemixIcon), "Remix"),
          upd && h("button", { className: "ct-btn", disabled: !!busy, onClick: () => onInstall([x], false) }, busy === x.slug ? "Updating..." : `Update to ${upd.latest}`),
          !inUse && !trying && h("button", { className: "ct-btn", disabled: !!busy, onClick: () => onTry(x), title: "Switch to it for a minute, then keep it or go back" }, "Try it for a minute"),
          !installed.has(x.slug) && h("button", { className: "ct-btn", disabled: !!busy, onClick: () => onInstall([x], false) }, "Install only"),
          h("button", { className: `ct-btn fav${fav ? " on" : ""}`, "aria-pressed": fav, onClick: () => onFav(x.slug, !fav) }, fav ? "♥ Favorite" : "♡ Favorite"),
          calAdd,
          h("div", { className: "ct-nav" },
            h("button", { className: "ct-btn", disabled: !prev, onClick: () => prev && onPick({ kind: "theme", slug: prev.slug }), title: "Previous (←)" }, "‹ ", prev ? prev.name : ""),
            h("button", { className: "ct-btn", disabled: !next, onClick: () => next && onPick({ kind: "theme", slug: next.slug }), title: "Next (→)" }, next ? next.name : "", " ›"))),
        h("div", { className: "ct-tools" },
          site() && h("button", { className: "ct-btn sm", onClick: () => onCopy(`${site()}/t/${x.slug}.html`, x.name), title: `Copy a link to this theme's page on the ${ED.siteLabel || "themes site"}` }, "Copy link"),
          h("a", { className: "ct-btn sm", href: `${APP}/export/${x.slug}`, download: `${x.slug}.zip`, title: "Download a .zip that installs anywhere" }, "Export .zip")),
        h("div", { className: "ct-muted ct-keys" }, "← → to move · Enter to use"),
        installed.has(x.slug) && !inUse && (confirm
          ? h("div", { className: "ct-confirm" }, `Remove ${x.name}? You can install it again any time.`,
              h("div", { className: "ct-nav" }, h("button", { className: "ct-btn sm danger", disabled: !!busy, onClick: () => onRemove(x) }, "Remove"),
                h("button", { className: "ct-btn sm", onClick: () => setConfirm(false) }, "Cancel")))
          : h("button", { className: "ct-link ct-remove", onClick: () => setConfirm(true) }, "Remove this theme")))));
}

// The Collections page: every collection as a big card, grouped by the Home shelves.
function Collections({ cols, shelves, onHome, ...rest }) {
  const byTitle = new Map((cols || []).map((c) => [c.title, c]));
  const groups = shelves?.length ? shelves : [{ title: "Collections", collections: (cols || []).map((c) => c.title) }];
  const n = (cols || []).filter((c) => c.themes.length && !isCommunity(c)).length;
  return h("div", { className: "cm-page" },
    h("div", { className: "cm-hero" }, h("div", null,
      h("button", { className: "ct-link ct-muted ct-back", onClick: onHome }, "‹ Home"),
      h("h2", null, "Collections"),
      h("div", { className: "ct-muted" }, `${n} collections. Install a whole one at once, or open it to pick.`))),
    groups.map((g) => {
      const list = g.collections.map((t) => byTitle.get(t)).filter((c) => c?.themes.length && !isCommunity(c));
      return list.length ? h("section", { key: g.title }, h("h3", { className: "ct-h4" }, g.title, h("span", null, `${list.length}`)),
        h("div", { className: "ct-bans" }, list.map((c) => h(NewBanner, { key: c.title, c, installed: rest.installed, busy: rest.busy, onPick: rest.onPick, onInstall: rest.onInstall })))) : null;
    }));
}

function Favorites({ favs, bySlug, ...rest }) {
  const items = favs.map((s) => bySlug.get(s)).filter(Boolean);
  if (!items.length) return h("div", { className: "ct-empty" }, "No favorites yet. Press ♡ Favorite on any theme.");
  return h("div", { className: "ct-grid" }, items.map((x) => h(MiniCard, { key: x.slug, x, sub: x.group, installed: rest.installed.has(x.slug),
    inUse: rest.current === `custom-${x.slug}`, busy: rest.busy, onOpen: () => rest.onOpen(x.slug), onRemix: () => rest.onPick({ kind: "remix", slug: x.slug }), onUse: rest.onUse, onInstall: rest.onInstall })));
}

// ---------------------------------------------------------------------------
// The one-time welcome pop-up. Its only button opens the Themes site's welcome page
// in a new tab (the site counts that visit) and the pop-up never shows again.
// ---------------------------------------------------------------------------
const WELCOME_STYLE = `
.ct-wel-dim{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center}
.ct-wel{background:var(--card,var(--bg));color:var(--card-fg,var(--text));border:1px solid var(--border);border-radius:14px;padding:26px 28px 22px;width:min(380px,90vw);text-align:center;box-shadow:0 12px 40px rgba(0,0,0,.35)}
.ct-wel img{width:64px;height:64px}
.ct-wel h2{margin:10px 0 4px;font-size:20px}
.ct-wel p{margin:0 0 18px;opacity:.75}
.ct-wel a{display:block;text-decoration:none;text-align:center;padding:10px 14px;font-weight:600}
`;

function Welcome({ icon, onOk }) {
  const ok = useRef(null);
  useEffect(() => { ok.current?.focus(); }, []);
  return h("div", { className: "ct-wel-dim" },
    h("div", { className: "ct-wel", role: "dialog", "aria-modal": "true", "aria-labelledby": "ct-wel-h" },
      h("img", { src: icon, alt: "" }),
      h("h2", { id: "ct-wel-h" }, "Welcome to Crew Themes!"),
      h("p", null, site() ? "Visit the companion site to get started." : "Read the short guide to get started."),
      h("a", { ref: ok, className: "ct-btn p", href: site() ? `${site()}/welcome.html?from=app&v=${VERSION}` : ED.readme, target: "_blank", rel: "noopener", onClick: onOk }, "OK")));
}

// ---------------------------------------------------------------------------
function Page({ t }) {
  const boot = useMemo(readBoot, []);
  const [status, setStatus] = useState(boot ? { synced: true, syncing: false, error: "", checked_at: boot.checked_at || 0 } : null);
  const [cols, setCols] = useState(boot ? boot.cols : null);
  const [shelves, setShelves] = useState(boot ? boot.shelves || [] : []);
  const [featured, setFeatured] = useState(boot ? boot.featured || [] : []);
  const [installed, setInstalled] = useState(new Set());
  const [mineLoaded, setMineLoaded] = useState(false);   // the installed list was read once (Starter picks waits for it)
  const [current, setCurrent] = useState("");
  const [home, setHome] = useState(boot ? boot.home || null : null);
  const [favs, setFavs] = useState(boot ? boot.home?.favorites || [] : []);
  const [used, setUsed] = useState({});
  const [updates, setUpdates] = useState({});
  const [trial, setTrial] = useState(() => { try { return JSON.parse(sessionStorage.getItem("ct-trial") || "null"); } catch { return null; } });
  const [left, setLeft] = useState(0);
  const [tab, setTab] = useState("browse");
  const [ed, setEd] = useState(() => ({ ...ED }));   // what the add-on turns on (edition.mjs)
  const [view, setView] = useState(() => {
    try { const s = new URLSearchParams(window.location.search).get("theme"); return s ? { kind: "theme", slug: s } : { kind: "home" }; } catch { return { kind: "home" }; }
  });
  const [open, setOpen] = useState(new Set());
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const [surprise, setSurprise] = useState(false);   // the Surprise me card
  const [making, setMaking] = useState(false);       // the Make your own theme pop-up
  const [sharing, setSharing] = useState(null);      // the remix in the Share to Community pop-up
  const [q, setQ] = useState("");
  const [guide, setGuide] = useState(guideWanted);   // the Remix guide takes the tree's place while open
  const [mixes, setMixes] = useState(new Map());     // slug -> remix, so a remix in use shows on Home
  const [names, setNames] = useState({});            // slug -> name for themes not in the gallery
  const [made, setMade] = useState(new Map());       // slug -> draft, for the themes you made
  const [have, setHave] = useState([]);              // installed rows [slug, in_gallery], for the Library counts
  const [side, setSide] = useState(sideWanted);      // the list on the left: shown or hidden
  // The theme page's preview: Chat or Scene, dark or light. Starts in the dashboard's own mode; once
  // changed it stays as you go to the previous or next theme.
  const [look, setLook] = useState(() => ({ tab: "chat", mode: dashMode() }));
  // A narrow window starts with the list hidden; opening it there is not remembered.
  const narrow = useNarrow(760);
  const [narrowSide, setNarrowSide] = useState(false);
  const showSide = narrow ? narrowSide : side;
  const keepSide = (v) => { try { localStorage.setItem(SIDE_KEY, v ? "shown" : "hidden"); } catch { /* private mode */ } setSide(v); };
  const toggleSide = () => (narrow ? setNarrowSide((v) => !v) : keepSide(!side));
  // Search results show in the list, so typing a search opens it. Not remembered: the next visit
  // starts the way the person left it.
  const openSideForSearch = () => (narrow ? setNarrowSide(true) : setSide(true));
  const poll = useRef(null);
  const opened = useRef(false);

  const loadMine = useCallback(async () => {
    const [th, cfg, hist, mx, md] = await Promise.all([t.get("/api/themes"), t.get("/api/config/theme"), t.get(`${APP}/history`), t.get(`${APP}/remixes`), t.get(`${APP}/made`)]);
    if (mx.ok) setMixes(new Map((mx.body.remixes || []).map((r) => [r.slug, r])));
    if (md.ok) setMade(new Map((md.body.drafts || []).map((d) => [d.slug, d])));
    if (th.ok) { setInstalled(new Set((th.body?.themes || []).map((x) => x.slug))); setMineLoaded(true); }
    if (cfg.ok) setCurrent(cfg.body?.color || cfg.body?.theme_color || "");
    if (hist.ok) {
      const rows = hist.body.themes || [];
      setNames(Object.fromEntries(rows.filter((r) => !r.in_gallery).map((r) => [r.slug, r.name])));
      setHave(rows.filter((r) => r.installed).map((r) => [r.slug, !!r.in_gallery]));
      setUsed(Object.fromEntries(rows.filter((r) => r.used_at).map((r) => [r.slug, r.used_at])));
      setUpdates(Object.fromEntries(rows.filter((r) => r.update).map((r) => [r.slug, { version: r.version, latest: r.latest, note: r.note || "", name: r.name, group: r.group || "" }])));
    }
  }, [t]);

  const load = useCallback(async () => {
    const s = await t.get(`${APP}/status`);
    setStatus(s.ok ? s.body : { error: errText(s) });
    if (s.ok && s.body.syncing) {
      clearTimeout(poll.current);
      poll.current = setTimeout(load, 1500);
      if (!s.body.synced) return;
    }
    if (s.ok && s.body.synced) {
      const [c, hm] = await Promise.all([t.get(`${APP}/catalog`), opened.current ? Promise.resolve(null) : t.get(`${APP}/home`)]);
      if (c.ok) { setCols(c.body.collections || []); setShelves(c.body.shelves || []); setFeatured(c.body.featured || []); }
      if (hm?.ok) { opened.current = true; setHome(hm.body); setFavs(hm.body.favorites || []); }
      if (c.ok && hm?.ok) saveBoot({ cols: c.body.collections || [], shelves: c.body.shelves || [], featured: c.body.featured || [], home: hm.body, checked_at: s.body.checked_at || 0 });
    }
    loadMine();
  }, [t, loadMine]);

  // The add-on first: it decides where the themes come from, so /status must not sync before it.
  useEffect(() => { (async () => { setEd(await loadEdition(t)); load(); })(); return () => clearTimeout(poll.current); }, [load, t]);

  const all = useMemo(() => (cols || []).flatMap((c) => c.themes.map((x) => ({ ...x, group: c.title, internal: !!c.internal || !!x.community?.internal }))), [cols]);
  const bySlug = useMemo(() => new Map(all.map((x) => [x.slug, x])), [all]);
  // Installed counts gallery and Community themes; remixes, themes you made and imports have their own tabs.
  // The themes that come with Kiro Crew whose colors could be read here (none: no Built-in tab).
  const builtins = useMemo(() => readableBuiltins(), []);
  // Remix bases: gallery and Community themes, plus the built-ins.
  const bases = useMemo(() => { const m = new Map(bySlug); for (const b of builtins) m.set(b.slug, builtinBase(b.slug)); return m; }, [bySlug, builtins]);
  // Starter picks counts what the Library's Installed tab lists: installed themes from the catalog (gallery or Community).
  const nFromCatalog = useMemo(() => [...installed].filter((s) => bySlug.has(s)).length, [installed, bySlug]);
  const libCounts = useMemo(() => ({ remixes: mixes.size, made: made.size, builtin: builtins.length,
    installed: have.filter(([s, g]) => g || bySlug.has(s)).length,
    imported: have.filter(([s, g]) => !g && !bySlug.has(s) && !mixes.has(s) && !made.has(s)).length }), [have, bySlug, mixes, made, builtins]);
  const colOf = useMemo(() => new Map((cols || []).flatMap((c) => c.themes.map((x) => [x.slug, c]))), [cols]);

  // Open the collection of the theme on screen (and of the one in use) in the tree.
  useEffect(() => {
    if (!cols) return;
    const keep = new Set(open);
    // Community stays shut for the theme in use; it opens only when one of its themes is on screen.
    for (const [s, inUse] of [[view.slug, false], [current.startsWith("custom-") ? current.slice(7) : "", true]]) {
      const c = s && colOf.get(s);
      if (c && !(inUse && isCommunity(c))) keep.add(c.title);
    }
    if (keep.size !== open.size) setOpen(keep);
  }, [cols, view.slug, current]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = useCallback((v) => { setView(v); setTab("browse"); setMsg(null); }, []);
  // Library opens on its last sub-tab; a link from elsewhere (Home's Favorites "See all") picks one.
  const [libKey, setLibKey] = useState(0);
  const openLib = useCallback((sub) => { try { localStorage.setItem("crew-themes:library-tab", sub); } catch { /* private window */ } setLibKey((k) => k + 1); setTab("library"); }, []);
  const nNeed = Object.keys(updates).length;
  const toggle = (title) => setOpen((o) => { const n = new Set(o); n.has(title) ? n.delete(title) : n.add(title); return n; });

  const use = async (theme) => {
    setBusy(theme.slug);
    const color = colorOf(theme.slug);   // custom-<slug>, or the id of a theme that comes with Kiro Crew
    const r = await t.put("/api/config/theme", { color });
    if (!r.ok) { setBusy(""); return setMsg({ tone: "danger", text: `Could not switch: ${errText(r)}` }); }
    await t.post(`${APP}/history`, { slug: theme.slug, event: "used" });
    const live = await applyLiveSoon(color);   // a just-installed theme waits for the dashboard
    setBusy("");
    if (!live) {
      await t.put("/api/config/theme", { color });   // the dashboard may have reset it
      setMsg({ tone: "ok", text: `Switched to ${theme.name}. Reloading...` });
      return setTimeout(() => window.location.reload(), 700);
    }
    setCurrent(color);
    setMsg({ tone: "ok", text: `Switched to ${theme.name}.` });
  };

  const install = async (themes, thenUse, doneText) => {
    setMsg(null);
    setBusy(themes.length === 1 ? themes[0].slug : "*");
    const prep = await t.post(`${APP}/prepare`, { slugs: themes.map((x) => x.slug) });
    if (!prep.ok) { setBusy(""); return setMsg({ tone: "danger", text: `Download failed: ${errText(prep)}` }); }
    const failed = [];
    for (const theme of themes) {
      const r = await t.post("/api/themes/install", { source: { type: "local", path: prep.body.paths[theme.slug] } });
      if (!r.ok) failed.push(`${theme.name}: ${errText(r)}`);
      else { noteInstalled(theme.slug); await t.post(`${APP}/history`, { slug: theme.slug, event: "installed" }); }
    }
    setBusy("");
    await loadMine();
    if (failed.length) return setMsg({ tone: "danger", text: failed.join("\n") });
    if (thenUse) return use(themes[0]);
    if (doneText) return setMsg({ tone: "ok", text: doneText });
    setMsg({ tone: "ok", text: themes.length === 1 ? `Installed ${themes[0].name}.` : `Installed ${themes.length} themes.` });
  };

  const fav = async (slug, on) => {
    setFavs((f) => (on ? [slug, ...f.filter((s) => s !== slug)] : f.filter((s) => s !== slug)));
    const r = await t.post(`${APP}/favorites`, { slug, on });
    if (r.ok) setFavs(r.body.favorites || []); else setMsg({ tone: "danger", text: `Could not save the favorite: ${errText(r)}` });
  };

  const remove = async (theme) => {
    if (current === `custom-${theme.slug}`) return setMsg({ tone: "danger", text: "Switch to another theme before removing this one." });
    setBusy(theme.slug);
    const r = await t.del(`/api/themes/${encodeURIComponent(theme.slug)}`);
    setBusy("");
    if (!r.ok) return setMsg({ tone: "danger", text: `Could not remove ${theme.name}: ${errText(r)}` });
    await t.post(`${APP}/history`, { slug: theme.slug, event: "removed" });
    await loadMine();
    setMsg({ tone: "ok", text: `Removed ${theme.name}.` });
  };

  const copy = async (url, what) => {
    try { await navigator.clipboard.writeText(url); setMsg({ tone: "ok", text: `Copied the link to ${what}: ${url}` }); }
    catch { setMsg({ tone: "ok", text: `Link to ${what}: ${url}` }); }
  };

  // A theme in progress from the crew-themes-make skill: the agent cannot install it, this page can.
  // With thenUse it also switches to it. A theme that ends up in use reloads the page: a live switch
  // to a just-installed theme leaves its fonts and scenes half loaded.
  const installMade = async (d, thenUse) => {
    setMsg(null); setBusy(`made:${d.slug}`);
    const prep = await t.post(`${APP}/made/prepare`, { slug: d.slug });
    const r = prep.ok ? await t.post("/api/themes/install", { source: { type: "local", path: prep.body.path } }) : prep;
    if (!r.ok) { setBusy(""); return setMsg({ tone: "danger", text: `Kiro Crew did not accept ${d.name}: ${errText(r)}\nPaste this message to your agent; it says what to change.` }); }
    noteInstalled(d.slug);
    await t.post(`${APP}/history`, { slug: d.slug, event: "installed" });
    const color = `custom-${d.slug}`;
    if (thenUse && current !== color) {
      const u = await t.put("/api/config/theme", { color });
      if (!u.ok) { setBusy(""); await loadMine(); return setMsg({ tone: "danger", text: `Installed ${d.name}, but could not switch to it: ${errText(u)}` }); }
      await t.post(`${APP}/history`, { slug: d.slug, event: "used" });
      try { localStorage.setItem("mc-color-theme", color); } catch { /* private window */ }
    }
    if (thenUse || current === color) {
      setMsg({ tone: "ok", text: `Installed ${d.name}. Reloading...` });
      return setTimeout(() => window.location.reload(), 500);
    }
    setBusy("");
    await loadMine();
    setMsg({ tone: "ok", text: `Installed ${d.name}. Press Use to switch to it.` });
  };

  const importZip = async (file) => {
    if (!file) return;
    setMsg(null); setBusy("import");
    const r = await upload("/api/themes/install-zip", file);
    setBusy("");
    if (!r.ok) return setMsg({ tone: "danger", text: `Kiro Crew did not accept ${file.name}: ${errText(r)}` });
    const slug = r.body?.theme?.slug || r.body?.slug;
    noteInstalled(slug);
    if (slug) await t.post(`${APP}/history`, { slug, event: "installed" });
    await loadMine();
    setMsg({ tone: "ok", text: `Installed ${r.body?.theme?.name || file.name}.` });
  };

  const updateAll = async () => {
    const list = Object.keys(updates).map((s) => bySlug.get(s)).filter(Boolean);
    if (list.length) await install(list, false);
  };

  // Try it: switch now, remember how to go back, and keep the offer on screen for a
  // minute (kept in sessionStorage, so it also survives a reload when the live switch fails).
  const TRY_SECS = 60;
  const tryIt = async (theme) => {
    const wasInstalled = installed.has(theme.slug);
    if (!wasInstalled) {
      setBusy(theme.slug);
      const prep = await t.post(`${APP}/prepare`, { slugs: [theme.slug] });
      const r = prep.ok ? await t.post("/api/themes/install", { source: { type: "local", path: prep.body.paths[theme.slug] } }) : prep;
      setBusy("");
      if (!r.ok) return setMsg({ tone: "danger", text: `Could not try ${theme.name}: ${errText(r)}` });
      noteInstalled(theme.slug);
    }
    const r = await t.put("/api/config/theme", { color: `custom-${theme.slug}` });
    if (!r.ok) return setMsg({ tone: "danger", text: `Could not switch: ${errText(r)}` });
    await t.post(`${APP}/history`, { slug: theme.slug, event: "tried" });   // leaves the New row
    const tr = { slug: theme.slug, name: theme.name, prev: current, wasInstalled, until: Date.now() + TRY_SECS * 1000 };
    sessionStorage.setItem("ct-trial", JSON.stringify(tr));
    if (!(await applyLiveSoon(`custom-${theme.slug}`))) {
      await t.put("/api/config/theme", { color: `custom-${theme.slug}` });   // the dashboard may have reset it
      return window.location.reload();
    }
    setCurrent(`custom-${theme.slug}`);
    setTrial(tr);
    if (!wasInstalled) await loadMine();
  };
  const endTrial = async (keep) => {
    const tr = trial;
    sessionStorage.removeItem("ct-trial");
    setTrial(null);
    if (!tr) return;
    if (keep) {
      if (!tr.wasInstalled) await t.post(`${APP}/history`, { slug: tr.slug, event: "installed" });
      await t.post(`${APP}/history`, { slug: tr.slug, event: "used" });
      return setMsg({ tone: "ok", text: `Kept ${tr.name}.` });
    }
    await t.put("/api/config/theme", { color: tr.prev || "" });
    const live = applyLive(tr.prev || "");   // back first, so the theme is not in use when it is removed
    if (!tr.wasInstalled) await t.del(`/api/themes/${encodeURIComponent(tr.slug)}`);
    if (!live) return window.location.reload();
    if (!tr.wasInstalled) window.dispatchEvent(new Event("mc-custom-themes-changed"));   // it is gone now
    setCurrent(tr.prev || "");
    await loadMine();
    setMsg({ tone: "ok", text: `Back to your theme.` });
  };
  useEffect(() => {
    if (!trial) return;
    const tick = () => {
      const s = Math.round((trial.until - Date.now()) / 1000);
      setLeft(s);
      if (s <= 0 && s > -3) endTrial(false);   // only when the minute runs out on this page
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [trial]); // eslint-disable-line react-hooks/exhaustive-deps

  // Share to Community: the quick checks first; the pop-up then hands off to the crew-themes-share skill.
  const share = async (r) => {
    setBusy(r.slug);
    const c = await t.post(`${APP}/share/check`, { slug: r.slug });
    setBusy("");
    if (!c.ok) return setMsg({ tone: "danger", text: `Could not check ${r.name}: ${errText(c)}` });
    setSharing({ r: { ...r, ...c.body }, checks: c.body.checks || [] });
  };

  const shareFn = ed.share ? (r) => share(r) : undefined;

  const sync = async () => { setMsg(null); await t.post(`${APP}/sync`, {}); setTimeout(load, 400); };

  // Theme view neighbors and keys.
  const x = view.kind === "theme" ? bySlug.get(view.slug) : null;
  const rxBase = view.kind === "remix" ? bases.get(view.slug) || null : null;
  const i = x ? all.findIndex((a) => a.slug === x.slug) : -1;
  const prev = i > 0 ? all[i - 1] : null, next = i >= 0 && i < all.length - 1 ? all[i + 1] : null;
  useEffect(() => {
    const k = (e) => {
      if (tab !== "browse" || !x || e.target?.closest?.("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowLeft" && prev) { e.preventDefault(); pick({ kind: "theme", slug: prev.slug }); }
      else if (e.key === "ArrowRight" && next) { e.preventDefault(); pick({ kind: "theme", slug: next.slug }); }
      else if (e.key === "Enter" && !busy && current !== `custom-${x.slug}` && !e.target?.closest?.("button")) { e.preventDefault(); installed.has(x.slug) ? use(x) : install([x], true); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const first = !status || (!status.synced && !status.error);
  // Pick the icon ink for the page behind us: dark ink on light pages, light ink on dark.
  const dark = useMemo(() => {
    try {
      const m = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g) || [];
      const [r, g, b] = m.map(Number);
      return (0.299 * r + 0.587 * g + 0.114 * b) < 128;
    } catch { return false; }
  }, [current]);
  const shared = { installed, current, busy, onPick: pick, onUse: use, onInstall: install };

  // Theme Calendar. It always asks: the switch happens only on a click here (or on a bell button,
  // which opens this page with ?cal=<key>&do=<what>).
  const { cal, reload: reloadCal, send: sendCal } = useCalendar(t);
  const [calBusy, setCalBusy] = useState("");
  const nameOf = useCallback((s) => bySlug.get(s)?.name || builtinOf(s)?.name || mixes.get(s)?.name || made.get(s)?.name || names[s]
    || String(s || "").split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "), [bySlug, mixes, made, names]);
  const calThemes = useMemo(() => [...installed].map((s) => {
    const tabs = [];
    if (favs.includes(s)) tabs.push("fav");
    if (mixes.has(s)) tabs.push("remix");
    if (made.has(s)) tabs.push("made");
    return { slug: s, name: nameOf(s), tabs, kind: mixes.has(s) ? "Remix" : made.has(s) ? "My Themes" : colOf.get(s)?.title || "Imported" };
  }).sort((a, b) => a.name.localeCompare(b.name))
    // Then the themes that come with Kiro Crew: nothing to install.
    .concat(builtins.map((b) => ({ slug: b.slug, name: b.name, tabs: ["builtin"], kind: "Built-in" }))), [installed, favs, mixes, made, colOf, nameOf, builtins]);
  const calAct = useCallback(async (off, what) => {
    setCalBusy(what); setMsg(null);
    const err = await actOn(t, off, what, current);
    setCalBusy("");
    if (err) return setMsg({ tone: "danger", text: err });
    const nm = nameOf(off.theme);
    if (what === "switch" || what === "back") { setCurrent(`custom-${off.theme}`); loadMine(); }
    setMsg({ tone: "ok", text: what === "switch" ? `Switched to ${nm}.` : what === "back" ? `Back to ${nm}.`
      : what === "skip" ? `Skipped ${off.name} this year.` : what === "keep" ? "Kept this theme." : "Not today. It asks again next time." });
    reloadCal();
  }, [t, current, nameOf, loadMine, reloadCal]);
  // A bell button: act once on the offer it names, if it still stands.
  const bellDone = useRef(false);
  useEffect(() => {
    if (bellDone.current || !cal) return;
    let p; try { p = new URLSearchParams(window.location.search); } catch { return; }
    const key = p.get("cal"), what = p.get("do");
    if (!key) return;
    bellDone.current = true;
    try { p.delete("cal"); p.delete("do"); window.history.replaceState(null, "", `${window.location.pathname}${p.toString() ? `?${p}` : ""}`); } catch { /* old browser */ }
    const off = cal.offer;
    if (!off || off.key !== key) return setMsg({ tone: "ok", text: "That Theme Calendar choice is already made." });
    if (!["switch", "not-today", "back", "keep", "skip"].includes(what)) return;
    calAct(off, what);
  }, [cal, calAct]);
  const openCal = () => { setTab("calendar"); setMsg(null); };
  const onHome = tab === "browse" && !x && !rxBase && view.kind !== "theme";

  return h("div", { className: "ct" },
    h("style", null, STYLE + REMIX_STYLE + REMIXES_STYLE + LIBRARY_STYLE + MINE_STYLE + WELCOME_STYLE + SETTINGS_STYLE + SURPRISE_STYLE + STAGE_STYLE + COMMUNITY_STYLE + CALENDAR_STYLE + CALTOUR_STYLE + BUILTIN_STYLE + STARTER_STYLE),
    home && !home.welcomed && cols && h(Welcome, { icon: `${APP}/icon?mode=${dark ? "dark" : "light"}`,
      onOk: () => { setHome((hm) => ({ ...hm, welcomed: true })); t.post(`${APP}/welcomed`, {}); } }),
    h("div", { className: "ct-top" },
      h("button", { className: "ct-homebtn", onClick: () => { pick({ kind: "home" }); setQ(""); }, title: "Crew Themes home" },
        h("img", { className: "ct-logo", src: `${APP}/icon?mode=${dark ? "dark" : "light"}`, alt: "" }),
        h("h1", null, "Crew Themes")),
      h("div", { className: "ct-tabs", role: "tablist", "aria-label": "Crew Themes", onKeyDown: onRove },
        // Collections open from Home, so Browse stays lit on them.
        [["browse", "Browse"], ...(ed.community ? [["community", ed.communityName || "Community"]] : []), ["library", "Library"], ["calendar", "Calendar"], ["settings", "Settings"]].map(([id, label], i, all) => {
          const on = tab === id || (id === "browse" && tab === "cols");
          const sel = all.findIndex(([x]) => tab === x || (x === "browse" && tab === "cols"));
          return h("button", { key: id, role: "tab", "aria-selected": on, tabIndex: roving(i, sel), className: on ? "on" : "", onClick: () => setTab(id),
            title: id === "library" && nNeed ? `${nNeed} need you: theme updates` : undefined },
            label, id === "library" && nNeed > 0 && h("small", null, nNeed));
        })),
      h("button", { className: "ct-btn sm p ct-sup ct-tip", disabled: !cols, onClick: () => setSurprise(true), "data-tip": "Surprise me: a theme at random", "aria-label": "Surprise me" },
        h(DiceIcon), h("span", { className: "sp-lbl" }, "Surprise me")),
      h("input", { className: "ct-search", value: q, onChange: (e) => { setQ(e.target.value); setTab("browse"); if (e.target.value.trim()) openSideForSearch(); }, placeholder: "Search themes…", "aria-label": "Search themes by name, color or collection", disabled: !cols }),
      status?.synced && h("button", { className: "ct-upd", title: ed.checkLabel || "Check for new themes now", disabled: !!status.syncing, onClick: sync },
        status.syncing ? "Checking…" : status.checked_at ? `Updated ${ago(status.checked_at)}` : "Check now",
        !status.syncing && h(RefreshIcon))),
    surprise && cols && h(Surprise, { all, cols, installed, used, favs, current, trying: !!trial, busy,
      onTry: tryIt, onRemix: (slug) => pick({ kind: "remix", slug }), onOpen: (slug) => pick({ kind: "theme", slug }), onClose: () => setSurprise(false) }),
    making && h(MakeDialog, { share: ed.share, onClose: () => setMaking(false) }),
    sharing && ed.share && h(ShareDialog, { target: ed.shareTarget, reviewName: ed.reviewName, r: sharing.r, checks: sharing.checks, onClose: () => setSharing(null),
      onEdit: () => { const base = bySlug.get(sharing.r.basedOn?.slug); setSharing(null); if (base) pick({ kind: "remix", slug: base.slug, edit: sharing.r }); },
      // Handed to a chat: mark it, so Remixes and Installed show "Sharing in a chat" instead of the button.
      onStart: () => { t.post(`${APP}/share/start`, { slug: sharing.r.slug }).then(() => window.dispatchEvent(new Event("ct-shared"))); } }),
    trial && h("div", { role: "status", className: "ct-trial" },
      h("span", null, `Trying ${trial.name}.`, left > 0 ? ` Going back in ${left} s.` : " Keep it?"),
      h("button", { className: "ct-btn sm p", onClick: () => endTrial(true) }, "Keep it"),
      h("button", { className: "ct-btn sm", onClick: () => endTrial(false) }, "Go back")),
    msg && h("div", { role: "status", className: `ct-msg ${msg.tone}` }, msg.text),
    // Today's Theme Calendar choice, on every page but Home and the Calendar (they show it in place).
    cal?.offer && !onHome && tab !== "calendar" && h(AskCard, { off: cal.offer, nameOf, busy: calBusy, onAct: calAct, onOpen: openCal }),
    status?.error && !status.syncing && h("div", { role: "status", className: "ct-msg danger" }, status.error, " ", h("button", { className: "ct-btn sm", onClick: sync }, "Try again")),
    tab === "library" ? h(Library, { key: libKey,
        // Installed lists gallery and Community themes; remixes, themes you made and imports have their own tabs.
        counts: { ...libCounts, favs: favs.length },
        favorites: h("div", { className: "lb-page" }, h("p", { className: "ct-muted lb-hint" }, "Themes you starred, from the gallery and Community. Press ♡ Favorite on any theme to add it."),
          h(Favorites, { favs, bySlug, ...shared, onOpen: (s) => pick({ kind: "theme", slug: s }) })),
        madeByYou: h(MadeByYou, { t, current, busy, onUse: use, onInstallMade: installMade, onShare: shareFn, onMake: () => setMaking(true) }),
        remixes: h(Remixes, { t, current, installed, busy, setBusy, setMsg, onUse: use, bySlug: bases, onChanged: loadMine, onShare: shareFn,
          onBrowse: () => pick({ kind: "home" }), onEdit: (base, r) => pick({ kind: "remix", slug: base.slug, edit: r }) }),
        installed: h(InstalledPage, { t, current, busy, catalog: cols || [], onUse: use, onInstall: install, onRemove: remove, onUpdateAll: updateAll, onImport: importZip, onOpen: (s) => pick({ kind: "theme", slug: s }), onShare: shareFn }),
        builtin: h(BuiltinPage, { list: builtins, current, busy, onUse: use, onRemix: (b) => pick({ kind: "remix", slug: b.slug }) }),
        imported: h(InstalledPage, { key: "imp", imported: true, t, current, busy, catalog: cols || [], onUse: use, onInstall: install, onRemove: remove, onUpdateAll: updateAll, onImport: importZip, onOpen: (s) => pick({ kind: "theme", slug: s }), onShare: shareFn }) })
    : tab === "settings" ? h(Settings, { t, current, side, onSide: keepSide, onChanged: loadMine,
        onWelcome: () => setHome((hm) => (hm ? { ...hm, welcomed: false } : hm)),
        calendar: h(CalendarSettings, { cal, send: sendCal, onOpen: openCal }) })
    : tab === "calendar" ? h(CalendarPage, { cal, send: sendCal, themes: calThemes, nameOf, setMsg, busy: calBusy, onAct: calAct })
    : tab === "cols" ? h(Collections, { cols, shelves, onHome: () => pick({ kind: "home" }), ...shared })
    : tab === "community" && ed.community ? h(CommunityPage, { col: (cols || []).find(isCommunity), bySlug, onMake: () => setMaking(true), onShare: () => openLib("remixes"), ...shared })
    : first || !cols ? h("div", { className: "ct-body" }, h(SkeletonTree),
        h("div", { className: "ct-loading" },
          h("img", { src: `${APP}/icon?mode=${dark ? "dark" : "light"}`, alt: "" }),
          h("div", { className: "ct-big-text" }, status?.error ? "Could not get the themes" : "Getting the themes…"),
          !status?.error && h("div", { className: "ct-bar" }, h("i")),
          h("div", { className: "ct-muted" }, status?.error ? "Check the message above." : "This takes a few seconds.")))
    : h("div", { className: "ct-body" },
        !(rxBase && guide) && (showSide
          ? h("div", { className: "ct-side" },
              h("button", { className: "ct-hide", onClick: toggleSide, title: "Hide the list for more room" }, "‹ Hide list"),
              h(Tree, { cols, shelves, view, open, current, installed, favs, updates, q, onPick: pick, onToggle: toggle }))
          : h("button", { className: "ct-rail", onClick: toggleSide, title: "Show the list of collections and themes", "aria-label": "Show list" }, "Show list ›")),
        rxBase ? h(RemixView, { key: `${rxBase.slug}:${view.edit?.slug || ""}`, t, base: rxBase, edit: view.edit, installed, busy, setBusy, setMsg, onUse: use, guide, setGuide,
            onDone: () => { loadMine(); }, onCancel: () => { const back = !!view.edit; if (rxBase.builtin) return openLib(back ? "remixes" : "builtin"); pick({ kind: "theme", slug: rxBase.slug }); if (back) openLib("remixes"); } })
        : x ? h(ThemeView, { x, col: colOf.get(x.slug), bySlug, prev, next, fav: favs.includes(x.slug), used: used[x.slug], upd: updates[x.slug], trying: !!trial, look, onLook: setLook, onFav: fav, onTry: tryIt, onRemove: remove, onCopy: copy,
            calAdd: h(AddToCalendar, { x, cal, send: sendCal, themes: calThemes, nameOf, setMsg }), ...shared })
          : view.kind === "theme" ? h("div", { className: "ct-empty" }, "That theme is not in the gallery.")
          : h(Home, { yours: !ed.community, onInstallMade: installMade, libCounts, home: { ...home, favorites: favs }, cols, shelves, featured, bySlug, bases, onLib: openLib, updates, onUpdateAll: updateAll, mixes, names, made, onMade: () => openLib("made"),
              onEditMix: (base, r) => pick({ kind: "remix", slug: base.slug, edit: r }), onRemixes: () => openLib("remixes"), onMake: () => setMaking(true), onCommunity: () => setTab("community"), onCollections: () => setTab("cols"),
              calCard: cal && (cal.enabled || cal.offer) ? h(CalendarHomeCard, { cal, nameOf, busy: calBusy, onAct: calAct, onOpen: openCal }) : null,
              starter: mineLoaded && home && !home.starterSkipped && nFromCatalog < STARTER_GOAL ? h(StarterPicks, { cols, installed, have: nFromCatalog, busy,
                onInstall: (picks) => install(picks, false, "Installed. Use one from Library → Installed or pick it on Home."),
                onSkip: () => { setHome((hm) => ({ ...hm, starterSkipped: true })); t.post(`${APP}/starter-skip`, {}).then((r) => { if (!r.ok) setMsg({ tone: "danger", text: `Could not save Skip: ${errText(r)}` }); }); } }) : null,
              ...shared })),
    h("div", { className: "ct-foot" }, `Crew Themes ${VERSION}`));
}

function SdkPage() {
  const api = sdk.useAppApi();
  const latest = useRef(api);
  latest.current = api;
  const t = useMemo(() => makeTransport({ get: (p) => latest.current.get(p), post: (p, b) => latest.current.post(p, b) }), []);
  return h(Page, { t });
}

class ApiBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? h(Page, { t: makeTransport(null) }) : this.props.children; }
}

const FALLBACK = makeTransport(null);

export default function CrewThemesApp() {
  if (typeof sdk.useAppApi !== "function") return h(Page, { t: FALLBACK });
  return h(ApiBoundary, null, h(SdkPage, null));
}
