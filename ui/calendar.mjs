// Crew Themes ui/calendar.mjs - Theme Calendar: themes for festivals, dates and weekdays.
//
// It always asks first. The backend (/calendar) says what to offer today; this file shows it
// (Home card, a card on other pages, the chip's Today row) and does the switch the person picks:
// install the theme if needed, PUT /api/config/theme, tell /calendar, and switch with no reload
// (live.mjs). Only the person's own browser may change the theme, so a switch always needs a click.
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { errText } from "./transport.mjs";
import { applyLiveSoon, noteInstalled } from "./live.mjs";
import { CalendarTour, calTourWanted } from "./caltour.mjs";
import { useModal, roving, onRove } from "./a11y.mjs";
import { isBuiltin, colorOf, slugOfColor, BuiltinIcon } from "./builtins.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
// The page's own time zone, so "today" is the person's day, not the gateway host's (often UTC).
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } })();
export const CAL_URL = `${APP}/calendar${TZ ? `?tz=${encodeURIComponent(TZ)}` : ""}`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const NTH = [[1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [-1, "last"]];

const pd = (s) => { const [y, m, d] = String(s).split("-").map(Number); return { y, m, d }; };
/** "Dec 4 – 12", "Dec 26 – Jan 1", "Mar 3". */
export function fmtRange(a, b) {
  if (!a) return "";
  const x = pd(a), y = pd(b || a);
  if (a === (b || a)) return `${MON[x.m - 1]} ${x.d}`;
  return x.m === y.m ? `${MON[x.m - 1]} ${x.d} – ${y.d}` : `${MON[x.m - 1]} ${x.d} – ${MON[y.m - 1]} ${y.d}`;
}

export function ruleWhen(r) {
  if (r.kind === "weekday") return `Every ${DAYS_LONG[r.weekday]}`;
  if (r.kind === "festival") return r.next ? fmtRange(r.next[0], r.next[1]) + (r.festival_kind === "fixed" ? "" : " · moving dates") : "Dates not known yet";
  const w = r.when || {};
  if (w.from) return `${fmtRange(w.from, w.to)}, ${pd(w.from).y}${r.repeat === "once" ? "" : " · every year"}`;
  if (w.nth) return `${(NTH.find((n) => n[0] === w.nth) || [0, ""])[1]} ${DAYS_LONG[w.weekday]} of ${MONTHS[w.month - 1]}`;
  return `${MON[w.month - 1]} ${w.day} · every year`;
}

function Icon({ slug, name, size = 36 }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [slug]);
  const st = { width: size, height: size, borderRadius: Math.round(size / 4) };
  if (isBuiltin(slug)) return h(BuiltinIcon, { slug, size });
  if (!slug || bad) return h("span", { className: "tc-lt", style: { ...st, fontSize: size * 0.4 }, "aria-hidden": true }, (name || "?").slice(0, 1).toUpperCase());
  return h("img", { src: `${APP}/logo/${encodeURIComponent(slug)}`, alt: "", style: st, loading: "lazy", onError: () => setBad(true) });
}

function Sw({ on, label, onChange, disabled }) {
  return h("button", { className: `st-sw${on ? " on" : ""}`, role: "switch", "aria-checked": !!on, "aria-label": label, disabled, onClick: () => onChange(!on) });
}

export function useCalendar(t) {
  const [cal, setCal] = useState(null);
  // Only a full answer counts: an older backend (before the gateway reloads it) has no /calendar.
  const ok = (r) => r.ok && Array.isArray(r.body?.week);
  const reload = useCallback(async () => { const r = await t.get(CAL_URL); if (ok(r)) setCal(r.body); return r; }, [t]);
  useEffect(() => { reload(); }, [reload]);
  const send = useCallback(async (body) => {
    const r = await t.post(CAL_URL, body);
    if (ok(r)) setCal(r.body);
    return r;
  }, [t]);
  return { cal, setCal, reload, send };
}

/** Do what the person picked on an offer. Returns "" or an error text. Switch and back change the theme. */
export async function actOn(t, off, what, current) {
  const curSlug = slugOfColor(current || "");
  if (what === "not-today" || what === "skip" || what === "keep") {
    const r = await t.post(CAL_URL, { answer: { key: off.key, what } });
    return r.ok ? "" : `Could not save: ${errText(r)}`;
  }
  const theme = off.theme;
  if (what === "switch" && !off.installed && !isBuiltin(theme)) {
    const prep = await t.post(`${APP}/prepare`, { slugs: [theme] });
    const r = prep.ok ? await t.post("/api/themes/install", { source: { type: "local", path: prep.body.paths[theme] } }) : prep;
    if (!r.ok) return `Could not install the theme: ${errText(r)}`;
    noteInstalled(theme);
  }
  const color = colorOf(theme);   // a built-in is picked by its id, like "monokai"
  const r = await t.put("/api/config/theme", { color });
  if (!r.ok) return `Could not switch: ${errText(r)}`;
  await t.post(CAL_URL, { answer: what === "switch" ? { key: off.key, what: "switched", theme, from: curSlug, name: off.name } : { key: off.key, what: "back" } });
  await t.post(`${APP}/history`, { slug: theme, event: "used", calendar: true });
  if (!(await applyLiveSoon(color))) {
    await t.put("/api/config/theme", { color });   // the dashboard may have reset it
    window.location.reload();
  }
  return "";
}

/** Words and buttons for an offer, shared by the Home card, the floating card and the chip. */
export function offerText(off, nameOf) {
  const nm = nameOf(off.theme);
  if (off.kind === "back") return { k: "Theme Calendar · it's over", title: `${off.name || "That day"} is over`,
    sub: `Switch back to ${nm}?`, main: [["back", `Back to ${nm}`]], more: [["keep", "Keep this theme"]] };
  const when = off.rule_kind === "weekday" ? `Your ${off.name} theme` : fmtRange(off.first, off.last);
  const beats = off.beats?.length ? ` It wins over ${off.beats.join(" and ")} today.` : "";
  const moon = off.moon ? " The start can differ by a day where you are." : "";
  return { k: `Theme Calendar · ${off.rule_kind === "weekday" ? off.name : off.starts_today ? "starts today" : "today"}`,
    title: off.rule_kind === "weekday" ? nm : off.starts_today ? `${off.name} starts today` : `${off.name} today`,
    sub: `${when}.${beats}${moon}${off.rule_kind === "weekday" ? "" : ` Switch to ${nm}?`}`,
    main: [["switch", `Switch to ${nm}`]], more: [["not-today", "Not today"], ...(off.rule_kind === "weekday" ? [] : [["skip", "Skip it this year"]])] };
}

// The next day the theme changes, within a week; else the next date or festival.
function nextSwitch(cal) {
  const today = cal.now?.theme || cal.everyday;
  const t0 = new Date(`${cal.today}T12:00:00`);
  for (let i = 1; i <= 7; i++) {
    const d = new Date(t0.getTime() + i * 864e5);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const wd = (d.getDay() + 6) % 7;
    const run = cal.now && cal.now.kind !== "weekday" && iso <= cal.now.last ? cal.now : null;   // today's festival or date keeps going
    const dated = run || cal.next.find((n) => n.first <= iso && iso <= n.last);
    const theme = dated?.theme || cal.week.find((w) => w.weekday === wd)?.theme || cal.everyday;
    if (theme && theme !== today) return { theme, when: i === 1 ? "Tomorrow" : DAYS_LONG[wd], name: dated?.name };
  }
  const n = cal.next.find((x) => x.first > cal.today && x.theme !== today);
  return n ? { theme: n.theme, when: fmtRange(n.first, n.last), name: n.name } : null;
}

// The small Home card, right of In use: today and the next switch, or today's choice.
export function CalendarHomeCard({ cal, nameOf, busy, onAct, onOpen }) {
  if (!cal) return null;
  const off = cal.offer;
  if (!cal.enabled && !off) return null;
  const has = cal.rules.length || cal.week.some((w) => w.theme);
  const top = (k) => h("div", { className: "tc-mh" }, h("span", { className: "tc-k" }, k),
    h("button", { className: "ct-link tc-open", onClick: onOpen, title: "Open Theme Calendar" }, has ? "Open ›" : "Set it up ›"));
  const line = (key, slug, small, big) => h("button", { key, className: "tc-ml", onClick: onOpen },
    h(Icon, { slug, name: nameOf(slug), size: 34 }), h("span", null, h("small", null, small), h("b", null, big)));
  if (off) {
    const x = offerText(off, nameOf);
    return h("section", { className: "tc-mini ask" }, top("Theme Calendar"),
      h("div", { className: "tc-ml st" }, h(Icon, { slug: off.theme, name: nameOf(off.theme), size: 34 }), h("span", null, h("b", null, x.title))),
      h("div", { className: "tc-btns" }, x.main.concat(x.more.slice(0, 1)).map(([id, lab], i) =>
        h("button", { key: id, className: `ct-btn sm${i === 0 ? " p" : ""}`, disabled: !!busy, onClick: () => onAct(off, id), title: id === "switch" ? x.sub : undefined },
          busy === id ? "Working…" : i === 0 && id === "switch" ? "Switch" : lab))));
  }
  const nx = has && nextSwitch(cal);
  const now = cal.now?.theme || cal.everyday;
  return h("section", { className: "tc-mini" }, top("Theme Calendar"),
    has ? [line("t", now, cal.now && cal.now.kind !== "weekday" && cal.now.name !== nameOf(now) ? `Today · ${cal.now.name}` : "Today", nameOf(now)),
      nx ? line("n", nx.theme, `Next · ${nx.when}`, nx.name || nameOf(nx.theme)) : h("div", { key: "n", className: "ct-muted" }, "Nothing else planned.")]
      : h("div", { className: "ct-muted" }, "Pick themes for holidays, special dates or days of the week."));
}

// The week. With onEvery, an Everyday card comes first: the theme for days with no rule.
function Week({ cal, nameOf, mini, onDay, onEvery }) {
  const sz = mini ? 28 : 44;
  return h("div", { className: `tc-week${mini ? " mini" : ""}${onEvery ? " ev" : ""}` },
    onEvery && h("button", { key: "ev", className: "tc-day tc-every", "data-tour": "every", onClick: onEvery, title: `Everyday: ${nameOf(cal.everyday)}. Your theme for days with nothing else planned.` },
      h("b", null, "Everyday"), h(Icon, { slug: cal.everyday, name: nameOf(cal.everyday), size: sz }), h("small", null, nameOf(cal.everyday))),
    cal.week.map((w) => h("button", { key: w.weekday, className: `tc-day${w.weekday === cal.weekday ? " today" : ""}`, "data-tour": onEvery ? "days" : undefined, onClick: () => onDay(w), title: w.theme ? `${DAYS_LONG[w.weekday]}: ${nameOf(w.theme)}` : `Pick a theme for ${DAYS_LONG[w.weekday]}` },
      h("b", null, DAYS[w.weekday]), w.theme ? h(Icon, { slug: w.theme, name: nameOf(w.theme), size: sz }) : h("span", { className: "tc-none" }, "+"),
      h("small", null, w.theme ? nameOf(w.theme) : "Everyday"))));
}

// The card on other pages (Home shows its own).
export function AskCard({ off, nameOf, busy, onAct, onOpen, inline }) {
  const [hide, setHide] = useState(false);
  useEffect(() => setHide(false), [off?.key, off?.kind]);
  const notToday = () => { setHide(true); if (off.kind === "switch") onAct(off, "not-today"); };
  // The floating card does not take focus, so Escape (when no pop-up is open) is its "Not today".
  useEffect(() => {
    if (!off || hide || inline) return undefined;
    const k = (e) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog][aria-modal=true]")) notToday(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  if (!off || hide) return null;
  const x = offerText(off, nameOf);
  // A region, not a dialog: it does not block the page. Floating, it is a polite live region, so a
  // screen reader says it when it shows up.
  return h("div", { className: `tc-ask${inline ? " in" : ""}`, role: "region", "aria-label": x.title, "aria-live": inline ? undefined : "polite" },
    h("div", { className: "tc-ask-top" }, h(Icon, { slug: off.theme, name: nameOf(off.theme), size: 48 }),
      h("div", null, h("div", { className: "tc-k" }, x.k), h("h2", null, x.title), h("div", { className: "ct-muted" }, x.sub)),
      h("button", { className: "tc-x", "aria-label": "Close (not today)", onClick: notToday }, "×")),
    h("div", { className: "tc-btns" }, x.main.concat(x.more).map(([id, lab], i) =>
      h("button", { key: id, className: `ct-btn sm${i === 0 ? " p" : ""}`, disabled: !!busy, onClick: () => onAct(off, id) }, busy === id ? "Working…" : lab)),
      !inline && h("button", { className: "ct-link tc-open", onClick: onOpen }, "Calendar ›")));
}

// The Calendar page.
export function CalendarPage({ cal, send, themes, nameOf, setMsg, busy, onAct }) {
  const [dlg, setDlg] = useState(null);       // a rule being added or edited
  const [allF, setAllF] = useState(false);
  const [tour, setTour] = useState(() => (calTourWanted() ? "first" : null));   // runs once; "Take the tour" brings it back
  if (!cal) return h("div", { className: "ct-muted", style: { padding: 20 } }, "Loading…");
  const save = async (body, ok) => { const r = await send(body); if (!r.ok) setMsg({ tone: "danger", text: errText(r) }); else if (ok) setMsg({ tone: "ok", text: ok }); return r.ok; };
  const sug = cal.festivals.filter((f) => !f.added && f.next);
  const shown = allF ? sug : sug.slice(0, 8);
  return h("div", { className: "tc-page" },
    h("div", { className: "cm-hero" },
      h("div", null, h("h2", null, "Theme Calendar"),
        h("div", { className: "ct-muted" }, cal.enabled ? "Pick themes for holidays, special dates or days of the week. On those days, we'll ask if you want to switch."
          : "Theme Calendar is turned off. Your days are saved. Turn it on to get asked again.",
          cal.enabled && " ", cal.enabled && h("button", { className: "ct-link tc-take", onClick: () => setTour("again") }, "Take the tour"))),
      h("div", { className: "cm-btns" },
        !cal.enabled && h("button", { className: "ct-btn", onClick: () => save({ options: { enabled: true } }, "Theme Calendar is on.") }, "Turn it on"),
        h("button", { className: "ct-btn p", onClick: () => setDlg({ kind: "date" }) }, "+ Add a rule"))),
    cal.offer && h(AskCard, { off: cal.offer, nameOf, busy, onAct, inline: true }),
    h("section", { className: "tc-sec" }, h("h3", null, "Every day", h("span", null, "Click a card to pick its theme.")),
      h(Week, { cal, nameOf, onEvery: () => setDlg({ kind: "everyday", theme: cal.everyday }),
        onDay: (w) => setDlg(w.rule ? { kind: "weekday", id: w.rule, weekday: w.weekday, theme: w.theme } : { kind: "weekday", weekday: w.weekday }) })),
    h("section", { className: "tc-sec", "data-tour": "dates" }, h("h3", null, "Dates and festivals", h("span", null, cal.rules.length ? `${cal.rules.length} ${cal.rules.length === 1 ? "rule" : "rules"} · next first` : "None yet. Add one, or a festival below.")),
      cal.rules.length > 0 && h("div", { className: "tc-list" }, cal.rules.map((r) => h("div", { key: r.id, className: "tc-r" },
        h(Icon, { slug: r.theme, name: nameOf(r.theme) }),
        h("div", { className: "tc-r-n" }, h("b", null, r.label), nameOf(r.theme) !== r.label && h("small", null, `Theme: ${nameOf(r.theme)}`)),
        h("div", { className: "ct-muted" }, ruleWhen(r)),
        h("span", { className: `tc-tag${r.kind === "festival" ? " f" : ""}` }, r.kind === "festival" ? "Festival" : r.repeat === "once" ? "Once" : "Every year"),
        h("div", { className: "tc-r-b" }, h("button", { className: "ct-btn sm", onClick: () => setDlg(r) }, "Edit"),
          h("button", { className: "ct-btn sm", "aria-label": `Remove ${r.label}`, onClick: () => save({ delete: r.id }, `Removed ${r.label}.`) }, "Remove")))))),
    sug.length > 0 && h("section", { className: "tc-sec", "data-tour": "sug" }, h("h3", null, "Suggested festivals", h("span", null, "Add one to use its festival theme. You can change the theme later."),
        sug.length > 8 && h("button", { className: "ct-link tc-open", onClick: () => setAllF(!allF) }, allF ? "Show fewer" : `See all ${sug.length} ›`)),
      h("div", { className: "tc-sug" }, shown.map((f) => h("div", { key: f.id, className: "tc-s" }, h(Icon, { slug: f.theme, name: f.name, size: 30 }),
        h("div", null, h("b", null, f.name), h("small", null, fmtRange(f.next[0], f.next[1]))),
        h("button", { className: "ct-btn sm", onClick: () => save({ rule: { kind: "festival", festival: f.id, theme: f.theme } }, `Added ${f.name}.`) }, "Add"))))),
    h("div", { className: "ct-muted tc-foot" }, "If two land on the same day, a date or festival beats a weekday.",
      cal.years?.[1] ? ` Festival dates go up to ${cal.years[1]}.` : ""),
    tour && cal.enabled && h(CalendarTour, { welcome: tour === "first", everyday: nameOf(cal.everyday), onEnd: () => setTour(null) }),
    dlg && h(RuleDialog, { init: dlg, cal, themes, nameOf, onClose: () => setDlg(null),
      onSave: async (rule) => { if (await save(rule.kind === "everyday" ? { options: { everyday: rule.theme } } : { rule }, "Saved.")) setDlg(null); },
      onDelete: dlg.id ? async () => { if (await save({ delete: dlg.id }, "Removed.")) setDlg(null); } : null }));
}

const KINDS = [["festival", "Festival"], ["date", "Date"], ["weekday", "Weekday"]];

// Add or edit one rule. Closes only with × or Escape.
export function RuleDialog({ init, cal, themes, nameOf, onClose, onSave, onDelete }) {
  const dlg = useRef(null);
  useModal(dlg, ".tc-page");
  const [kind, setKind] = useState(init.kind || "date");
  const [festival, setFestival] = useState(init.festival || "");
  const [weekday, setWeekday] = useState(init.weekday ?? cal.weekday ?? 0);
  const w0 = init.when || {};
  const [mode, setMode] = useState(w0.from ? "range" : w0.nth ? "nth" : "day");
  const [month, setMonth] = useState(w0.month || pd(cal.today).m);
  const [day, setDay] = useState(w0.day || pd(cal.today).d);
  const [nth, setNth] = useState(w0.nth || 1);
  const [nwd, setNwd] = useState(w0.weekday ?? 6);
  const [from, setFrom] = useState(w0.from || cal.today);
  const [to, setTo] = useState(w0.to || cal.today);
  const [repeat, setRepeat] = useState(init.repeat || "yearly");
  const [name, setName] = useState(init.name || "");
  const [theme, setTheme] = useState(init.theme || "");
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { const k = (e) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const fest = cal.festivals.find((f) => f.id === festival);
  useEffect(() => { if (kind === "festival" && fest && !init.theme) setTheme(fest.theme); }, [kind, festival]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    let l = themes;
    if (kind === "festival" && fest && !l.some((x) => x.slug === fest.theme)) l = [{ slug: fest.theme, name: nameOf(fest.theme), kind: "Not installed yet" }, ...l];
    if (tab !== "all") l = l.filter((x) => (x.tabs || []).includes(tab));
    if (q) l = l.filter((x) => `${x.name} ${x.kind}`.toLowerCase().includes(q.toLowerCase()));
    return l;
  }, [themes, tab, q, kind, fest, nameOf]);
  const go = () => {
    if (!theme) return setErr("Pick a theme.");
    if (kind === "everyday") return onSave({ kind, theme });
    if (kind === "festival") { if (!festival) return setErr("Pick a festival."); return onSave({ id: init.id, kind, festival, theme }); }
    if (kind === "weekday") return onSave({ id: init.id, kind, weekday: Number(weekday), theme });
    if (mode === "range" && to < from) return setErr("The end date is before the start.");
    const when = mode === "day" ? { month: Number(month), day: Number(day) } : mode === "nth" ? { nth: Number(nth), weekday: Number(nwd), month: Number(month) } : { from, to };
    return onSave({ id: init.id, kind: "date", when, repeat: mode === "range" ? repeat : "yearly", name, theme });
  };
  const sel = (v, set, opts) => h("select", { value: v, onChange: (e) => set(e.target.value) }, opts.map(([a, b]) => h("option", { key: a, value: a }, b)));
  const radio = (id, kids) => h("label", { className: "tc-opt" }, h("input", { type: "radio", name: "tc-when", checked: mode === id, onChange: () => setMode(id) }), ...kids);
  const tabs = [["all", "All installed"], ["fav", "Favorites"], ["remix", "Remixes"], ["made", "Made by you"]];
  if (themes.some((x) => (x.tabs || []).includes("builtin"))) tabs.push(["builtin", "Built-in"]);
  const ev = kind === "everyday";
  const title = ev ? "Everyday theme" : init.id ? "Edit rule" : "Add a rule";
  return h("div", { className: "tc-shade" }, h("div", { ref: dlg, className: "tc-dlg", role: "dialog", "aria-modal": true, "aria-label": title },
    h("div", { className: "tc-dlg-h" }, h("h2", null, title), h("button", { className: "tc-x", "aria-label": "Close", onClick: onClose }, "×")),
    ev && h("div", { className: "ct-muted tc-lede" }, "Your theme for days with nothing else planned. When a holiday ends, we'll offer to switch back to it."),
    !init.id && !ev && h("div", { className: "tc-seg", role: "radiogroup", "aria-label": "Kind of rule", onKeyDown: onRove }, KINDS.map(([k, l], i) =>
      h("button", { key: k, role: "radio", "aria-checked": kind === k, tabIndex: roving(i, KINDS.findIndex(([x]) => x === kind)), className: kind === k ? "on" : "", onClick: () => setKind(k) }, l))),
    h("div", { className: "tc-f" },
      kind === "festival" && [h("span", { key: "l" }, "Festival"),
        h("div", { key: "v" }, sel(festival, setFestival, [["", "Pick a festival…"], ...cal.festivals.map((f) => [f.id, `${f.name}${f.next ? ` · ${fmtRange(f.next[0], f.next[1])}` : ""}`])]))],
      kind === "weekday" && [h("span", { key: "l" }, "Day"), h("div", { key: "v" }, sel(weekday, setWeekday, DAYS_LONG.map((d, i) => [i, d])))],
      kind === "date" && [h("span", { key: "nl" }, "Name"),
        h("div", { key: "nv" }, h("input", { value: name, maxLength: 40, placeholder: "My birthday", onChange: (e) => setName(e.target.value) }), h("span", { className: "ct-muted" }, " optional")),
        h("span", { key: "wl", className: "tc-top" }, "When"),
        h("div", { key: "wv", className: "tc-opts" },
          radio("day", ["On ", sel(month, setMonth, MONTHS.map((m, i) => [i + 1, m])), sel(day, setDay, Array.from({ length: 31 }, (_, i) => [i + 1, i + 1]))]),
          radio("nth", ["On the ", sel(nth, setNth, NTH), sel(nwd, setNwd, DAYS_LONG.map((d, i) => [i, d])), " of ", sel(month, setMonth, MONTHS.map((m, i) => [i + 1, m]))]),
          radio("range", ["From ", h("input", { type: "date", value: from, onChange: (e) => setFrom(e.target.value) }), " to ", h("input", { type: "date", value: to, onChange: (e) => setTo(e.target.value) })])),
        mode === "range" && [h("span", { key: "rl" }, "Repeat"), h("div", { key: "rv", className: "tc-seg" }, [["yearly", "Every year"], ["once", "Just once"]].map(([k, l]) =>
          h("button", { key: k, className: repeat === k ? "on" : "", onClick: () => setRepeat(k) }, l)))]],
      h("span", { className: "tc-top" }, "Theme"),
      h("div", { className: "tc-th" },
        h("div", { className: "tc-th-top" }, tabs.map(([k, l]) => h("button", { key: k, className: tab === k ? "on" : "", onClick: () => setTab(k) }, l)),
          h("input", { value: q, placeholder: "Search", "aria-label": "Search themes", onChange: (e) => setQ(e.target.value) })),
        h("div", { className: "tc-th-ls" }, list.length ? list.map((x) => h("button", { key: x.slug, className: `tc-th-r${x.slug === theme ? " on" : ""}`, onClick: () => setTheme(x.slug) },
          h(Icon, { slug: x.slug, name: x.name, size: 26 }), h("span", null, x.name), h("small", null, x.kind))) : h("div", { className: "ct-muted", style: { padding: 8 } }, "No themes here.")))),
    err && h("div", { role: "alert", className: "ct-msg danger" }, err),
    h("div", { className: "tc-dlg-f" }, h("span", { className: "ct-muted" }, ev ? "Picking a theme yourself also sets it." : "It asks first, like every rule."),
      onDelete && h("button", { className: "ct-btn", onClick: onDelete }, "Remove"),
      h("button", { className: "ct-btn", onClick: onClose }, "Cancel"),
      h("button", { className: "ct-btn p", onClick: go }, init.id || ev ? "Save" : "Add rule"))));
}

// "Add to calendar" on a theme page.
export function AddToCalendar({ x, cal, send, themes, nameOf, setMsg }) {
  const [open, setOpen] = useState(false);
  const [dlg, setDlg] = useState(null);
  const box = useRef(null);
  useEffect(() => { setOpen(false); }, [x.slug]);
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => { if (e.key === "Escape") setOpen(false); };
    const c = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    window.addEventListener("keydown", k); window.addEventListener("mousedown", c);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("mousedown", c); };
  }, [open]);
  if (!cal) return null;
  const fest = cal.festivals.find((f) => f.theme === x.slug);
  const on = cal.rules.some((r) => r.theme === x.slug) || cal.week.some((w) => w.theme === x.slug);
  const save = async (body, ok) => { const r = await send(body); setMsg(r.ok ? { tone: "ok", text: ok } : { tone: "danger", text: errText(r) }); return r.ok; };
  const opt = (title, sub, label, act, p) => h("div", { className: "tc-pop-o" }, h("div", null, h("b", null, title), h("small", null, sub)),
    h("button", { className: `ct-btn sm${p ? " p" : ""}`, onClick: act }, label));
  return h("span", { className: "tc-atc", ref: box },
    h("button", { className: "ct-btn", "aria-expanded": open, onClick: () => setOpen(!open) }, on ? "✓ On your calendar" : "Add to calendar"),
    open && h("div", { className: "tc-pop" }, h("b", null, `Use ${x.name} on…`),
      fest && fest.next && !fest.added && opt(`${fest.name}'s days`, `${fmtRange(fest.next[0], fest.next[1])}${fest.kind === "fixed" ? " every year" : ". Moving dates, kept up to date."}`, "Add",
        async () => { if (await save({ rule: { kind: "festival", festival: fest.id, theme: x.slug } }, `${x.name} is on your calendar for ${fest.name}.`)) setOpen(false); }, true),
      fest && fest.added && h("div", { className: "tc-pop-o" }, h("small", null, `${fest.name} is already on your calendar.`)),
      opt("A weekday", "Monday to Sunday", "Pick ›", () => { setOpen(false); setDlg({ kind: "weekday", theme: x.slug }); }),
      opt("A date or a range", "Every year, or just once", "Pick ›", () => { setOpen(false); setDlg({ kind: "date", theme: x.slug, name: "" }); })),
    dlg && h(RuleDialog, { init: dlg, cal, themes, nameOf, onClose: () => setDlg(null),
      onSave: async (rule) => { if (await save({ rule }, `${x.name} is on your calendar.`)) setDlg(null); } }));
}

// The section at the top of Settings.
export function CalendarSettings({ cal, send, onOpen }) {
  if (!cal) return null;
  const n = cal.rules.length, wk = cal.week.filter((w) => w.theme).length;
  return h("section", { className: "st-sec", "aria-labelledby": "st-cal" },
    h("div", { className: "st-sh", id: "st-cal" }, "Theme Calendar"),
    h("div", { className: "st-it" }, h("div", { className: "st-t" }, h("div", null, "Theme Calendar"),
      h("small", null, "Themes for holidays, special dates or days of the week. We'll ask before switching.")),
      h(Sw, { on: cal.enabled, label: "Theme Calendar", onChange: (v) => send({ options: { enabled: v } }) })),
    h("div", { className: "st-it" }, h("div", { className: "st-t" }, h("div", null, "Rules"),
      h("small", null, `${wk} ${wk === 1 ? "weekday" : "weekdays"} · ${n} ${n === 1 ? "date or festival" : "dates and festivals"}.`)),
      h("button", { className: "ct-btn sm", onClick: onOpen }, "Open calendar ›")),
    h("div", { className: "st-it" }, h("div", { className: "st-t" }, h("div", null, "Install a festival theme when it is needed"),
      h("small", null, "Off: a festival whose theme you have not installed is left out.")),
      h(Sw, { on: cal.install, label: "Install a festival theme when it is needed", onChange: (v) => send({ options: { install: v } }) })));
}

export const CALENDAR_STYLE = `
.tc-k{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--ct-a)}
.tc-lt{display:inline-flex;align-items:center;justify-content:center;font-weight:700;flex:none;background:var(--ct-h);color:var(--ct-m)}
.tc-btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center}
.tc-open{margin-left:auto;font-size:12.5px;font-weight:600;color:var(--ct-a)}
.tc-head{display:flex;align-items:center;gap:10px;margin-bottom:8px;font-size:13px;min-width:0}
.tc-head .ct-muted{font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}
.tc-week.mini{gap:6px}
.tc-day{border:1px solid var(--ct-b);border-radius:10px;padding:8px 4px;display:flex;flex-direction:column;align-items:center;gap:4px;font:inherit;font-size:12px;text-align:center;background:var(--ct-e);color:inherit;cursor:pointer;min-width:0}
.tc-day:hover{background:var(--ct-h)}
.tc-week.mini .tc-day{padding:4px 3px;gap:2px;font-size:11.5px;flex-direction:row;justify-content:center;gap:6px}
.tc-week.mini .tc-day small{display:none}
.tc-week.ev{grid-template-columns:minmax(0,1.15fr) repeat(7,minmax(0,1fr))}
.tc-every{border-style:dashed;margin-right:8px}
.tc-day.today{border:2px solid var(--ct-a)}
.tc-day small{color:var(--ct-m);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.tc-none{width:44px;height:44px;border-radius:10px;border:1.5px dashed var(--ct-b);display:flex;align-items:center;justify-content:center;color:var(--ct-m);font-size:18px}
.tc-week.mini .tc-none{width:28px;height:28px;font-size:13px}
.tc-ask{position:fixed;right:22px;bottom:22px;width:min(440px,calc(100vw - 44px));z-index:40;background:var(--ct-e);border:1px solid var(--ct-b);border-radius:14px;box-shadow:0 14px 48px rgba(0,0,0,.28);padding:14px 16px}
.tc-ask.in{position:static;width:auto;max-width:640px;margin-top:14px;box-shadow:none;border-color:var(--ct-a)}
.tc-ask-top{display:flex;gap:12px;align-items:flex-start}
.tc-ask-top h2{margin:2px 0;font-size:18px}
.tc-ask-top .ct-muted{font-size:12.5px;line-height:1.4}
.tc-x{margin-left:auto;flex:none;width:28px;height:28px;border-radius:50%;border:1px solid var(--ct-b);background:transparent;color:inherit;font-size:15px;cursor:pointer}
.tc-page{padding:4px 4px 30px;max-width:1180px}
.tc-dlg select,.tc-dlg input:not([type=radio]){font:inherit;font-size:13px;color:inherit;background:var(--ct-e);border:1px solid var(--ct-b);border-radius:7px;padding:4px 7px}
.tc-lede{font-size:13px;margin:4px 0 0}
.tc-sec{margin-top:18px}
.tc-sec h3{display:flex;align-items:center;gap:10px;margin:0 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;flex-wrap:wrap}
.tc-sec h3 span{font-weight:400;text-transform:none;letter-spacing:0;color:var(--ct-m);font-size:12.5px}
.tc-list{border:1px solid var(--ct-b);border-radius:10px;background:var(--ct-e);overflow:hidden}
.tc-r{display:grid;grid-template-columns:36px minmax(140px,220px) minmax(0,1fr) 92px auto;gap:12px;align-items:center;padding:7px 12px;border-top:1px solid var(--ct-b);font-size:13px}
.tc-r:first-child{border-top:0}
.tc-r-n{min-width:0}.tc-r-n b,.tc-r-n small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tc-r small{color:var(--ct-m);font-size:11.5px}
.tc-r-b{display:flex;gap:6px}
.tc-tag{justify-self:start;font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;border:1px solid var(--ct-b);color:var(--ct-m);white-space:nowrap}
.tc-tag.f{color:var(--ct-a);border-color:var(--ct-a)}
.tc-sug{display:flex;gap:10px;flex-wrap:wrap}
.tc-s{display:flex;align-items:center;gap:8px;border:1px solid var(--ct-b);border-radius:10px;padding:6px 8px 6px 6px;font-size:12.5px;background:var(--ct-e)}
.tc-s small{display:block;color:var(--ct-m);font-size:11px}
.tc-foot{font-size:12px;margin-top:16px}
.tc-shade{position:fixed;inset:0;background:rgba(10,10,14,.45);z-index:60;display:flex;align-items:center;justify-content:center;padding:16px}
.tc-dlg{width:min(720px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--ct-e);color:var(--text,inherit);border-radius:14px;padding:18px 20px;box-shadow:0 18px 60px rgba(0,0,0,.35)}
.tc-dlg-h{display:flex;align-items:center;gap:12px}.tc-dlg-h h2{margin:0;font-size:19px}
.tc-seg{display:inline-flex;border:1px solid var(--ct-b);border-radius:9px;overflow:hidden;margin-top:8px}
.tc-seg button{border:0;background:transparent;color:inherit;font:inherit;font-size:13px;padding:6px 14px;cursor:pointer}
.tc-seg button.on{background:var(--ct-a);color:var(--ct-af);font-weight:600}
.tc-f{display:grid;grid-template-columns:80px minmax(0,1fr);gap:10px 14px;align-items:center;margin:14px 0;font-size:13px}
.tc-f>span{color:var(--ct-m)}.tc-f .tc-top{align-self:start;padding-top:6px}
.tc-f .tc-seg{margin:0;justify-self:start}
.tc-opts{display:flex;flex-direction:column;gap:8px}
.tc-opt{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.tc-th{border:1px solid var(--ct-b);border-radius:10px;padding:8px}
.tc-th-top{display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;align-items:center}
.tc-th-top button{font:inherit;font-size:12px;padding:2px 9px;border-radius:999px;border:1px solid var(--ct-b);background:transparent;color:inherit;cursor:pointer}
.tc-th-top button.on{background:var(--ct-a);color:var(--ct-af);border-color:var(--ct-a)}
.tc-th-top input{margin-left:auto;width:140px}
.tc-th-ls{max-height:220px;overflow:auto}
.tc-th-r{display:flex;gap:8px;align-items:center;width:100%;padding:5px 6px;border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer;text-align:left}
.tc-th-r:hover{background:var(--ct-h)}
.tc-th-r.on{background:color-mix(in srgb,var(--ct-a) 15%,transparent);font-weight:600}
.tc-th-r small{margin-left:auto;color:var(--ct-m);font-size:11.5px;font-weight:400}
.tc-dlg-f{display:flex;gap:8px;align-items:center;justify-content:flex-end}
.tc-dlg-f .ct-muted{margin-right:auto;font-size:12px}
.tc-atc{position:relative;display:inline-block}
.tc-pop{position:absolute;right:0;top:calc(100% + 8px);z-index:50;width:330px;background:var(--ct-e);border:1px solid var(--ct-b);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.22);padding:12px 14px;font-size:13px}
.tc-pop-o{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--ct-b)}
.tc-pop>b+.tc-pop-o{margin-top:8px}
.tc-pop-o .ct-btn{margin-left:auto}
.tc-pop-o small{color:var(--ct-m);font-size:11.5px;display:block}
@media (max-width:900px){
  .tc-r{grid-template-columns:36px minmax(0,1fr) auto;}.tc-r>.ct-muted,.tc-r .tc-tag{grid-column:2}.tc-r-b{grid-column:3;grid-row:1/4}}
@media (max-width:700px){.tc-pop{left:0;right:auto;width:min(330px,calc(100vw - 130px))}}
@media (max-width:560px){.tc-day img,.tc-day .tc-lt,.tc-day .tc-none{width:28px!important;height:28px!important}.tc-head .ct-muted{display:none}.tc-week{gap:4px}.tc-day small{display:none}.tc-f{grid-template-columns:1fr}}
@media (max-width:560px){.tc-week.ev{grid-template-columns:repeat(7,minmax(0,1fr))}.tc-every{grid-column:1/-1;flex-direction:row;justify-content:center;gap:8px;margin:0 0 2px}.tc-every small{display:inline!important}}
.tc-mini{grid-area:cal;min-width:0;display:flex;flex-direction:column;gap:6px;padding:10px 12px;border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e)}
.tc-mini.ask{border:2px solid var(--ct-a)}
.tc-mh{display:flex;align-items:center;gap:8px}.tc-mh .tc-open{font-size:12px;white-space:nowrap}
.tc-ml{display:flex;align-items:center;gap:9px;min-width:0;border:0;background:transparent;padding:0;text-align:left;color:inherit;font:inherit;cursor:pointer}.tc-ml.st{cursor:default}
.tc-ml>span{min-width:0;display:flex;flex-direction:column}
.tc-ml small{font-size:11px;color:var(--ct-m);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-ml b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-mini .tc-btns{margin-top:2px;gap:6px}
.tc-take{color:var(--ct-a);font-weight:600;font-size:inherit;text-decoration:underline;padding:0}
`;
