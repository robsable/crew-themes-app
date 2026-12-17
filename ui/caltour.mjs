// The Theme Calendar tour: a spotlight on one part of the Calendar page at a time, then a
// picture of the three places it asks (Home, the Theme chip, the bell), which are not on
// this page. It uses the Remix tour's look (the rx-* classes in REMIX_STYLE).
// It runs once, the first time the Calendar opens; "Take the tour" runs it again.
import React, { useState, useEffect, useRef } from "react";
import { useModal } from "./a11y.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
const KEY = "crew-themes:calendar-tour";
export const calTourWanted = () => { try { return localStorage.getItem(KEY) !== "done"; } catch { return false; } };
const calTourDone = () => { try { localStorage.setItem(KEY, "done"); } catch { /* private mode */ } };

// The example festival in the picture.
const EX = { slug: "new-years-eve", name: "New Year's Eve" };

const STEPS = [
  { id: "every", title: "Your everyday theme", text: "Your theme for days with nothing planned. Picking a theme yourself also changes it." },
  { id: "days", title: "A theme for each day", text: "Click a day to give it its own theme. A blank day uses your everyday theme." },
  { id: "dates", title: "Holidays and special dates", text: "Your festivals, birthdays and trips. Holidays that move, like Hanukkah, get the right dates each year." },
  { id: "sug", title: "Add more", text: "Add a suggested festival in one click. For a birthday or a trip, press + Add a rule at the top." },
  { id: "where", title: "Where we ask", text: "On the day, Theme Calendar asks in three places. When the day is over, it offers to switch back to your everyday theme.", picture: true },
];

const CalIcon = () => h("svg", { width: 48, height: 48, viewBox: "0 0 24 24", fill: "none", stroke: "var(--ct-a)", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
  h("rect", { x: 3, y: 4, width: 18, height: 18, rx: 2 }), h("path", { d: "M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" }));
const BellIcon = () => h("svg", { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, "aria-hidden": true },
  h("path", { d: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" }), h("path", { d: "M10.3 21a1.94 1.94 0 0 0 3.4 0" }));
const Logo = ({ size }) => h("img", { src: `${APP}/logo/${EX.slug}`, alt: "", style: { width: size, height: size, borderRadius: Math.round(size / 4), flex: "none" } });
const Btns = () => h("div", { className: "tc-btns" }, h("span", { className: "ct-btn sm p" }, "Switch"), h("span", { className: "ct-btn sm" }, "Not today"));

// Look-alikes, not the real controls: nothing in the picture can be clicked.
function Where({ everyday }) {
  return h("div", { className: "ctt-3", "aria-hidden": true },
    h("figure", null, h("figcaption", null, "1 · Home"),
      h("div", { className: "tc-mini ask" }, h("div", { className: "tc-mh" }, h("span", { className: "tc-k" }, "Theme Calendar"), h("span", { className: "tc-open" }, "Open ›")),
        h("div", { className: "tc-ml" }, h(Logo, { size: 34 }), h("span", null, h("b", null, `${EX.name} starts today`))), h(Btns))),
    h("figure", null, h("figcaption", null, "2 · Theme chip, under the chat box"),
      h("div", { className: "ctt-chip" }, h("div", { className: "ctt-ch" }, h("span", null, "In use"), h("b", null, everyday)),
        h("div", { className: "ctt-row" }, h(Logo, { size: 30 }), h("span", null, h("b", null, EX.name), h("small", null, "Starts today · Theme Calendar")), h(Btns)))),
    h("figure", null, h("figcaption", null, "3 · The bell"),
      h("div", { className: "ctt-bell" }, h("b", null, h(BellIcon), `${EX.name} starts today`), h("span", null, `Switch to the ${EX.name} theme?`), h(Btns))),
    h("p", { className: "rx-wm ctt-note" }, "Answer in any one of them. That answers all three."));
}

export function CalendarTour({ welcome, everyday, onEnd }) {
  const root = useRef(null);
  useModal(root, ".tc-page");
  const steps = STEPS;
  const [i, setI] = useState(welcome ? -1 : 0);
  const [box, setBox] = useState(null);
  const next = useRef(null);
  const step = steps[i];
  const last = i === steps.length - 1;
  const first = welcome ? -1 : 0;
  const end = () => { calTourDone(); onEnd(); };
  useEffect(() => {
    if (!step || step.picture) { setBox(null); next.current?.focus(); return undefined; }
    const els = [...document.querySelectorAll(`[data-tour="${step.id}"]`)];
    if (!els.length) { setBox(null); return undefined; }
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    els[0].scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    // One spotlight around all of them (the seven day cards).
    const measure = () => {
      const rs = els.map((e) => e.getBoundingClientRect());
      const top = Math.min(...rs.map((r) => r.top)), left = Math.min(...rs.map((r) => r.left));
      setBox({ top, left, width: Math.max(...rs.map((r) => r.right)) - left, height: Math.max(...rs.map((r) => r.bottom)) - top });
    };
    measure();
    const later = setTimeout(measure, still ? 0 : 450);   // after the smooth scroll settles
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    next.current?.focus();
    return () => { clearTimeout(later); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); last ? end() : setI(i + 1); }
      else if (e.key === "ArrowLeft" && i > first) { e.preventDefault(); setI(i - 1); }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  });
  if (!step) {
    return h("div", { ref: root, className: "rx-tour" }, h("div", { className: "rx-dim" }),
      h("div", { className: "rx-wel", role: "dialog", "aria-modal": "true", "aria-labelledby": "ctt-wel-h" },
        h(CalIcon),
        h("h2", { id: "ctt-wel-h" }, "Welcome to Theme Calendar"),
        h("p", null, "Give holidays, special dates and days of the week their own theme. We always ask before switching."),
        h("p", { className: "rx-wm" }, `A quick look around · ${steps.length} stops · under a minute`),
        h("div", { className: "rx-wb" },
          h("button", { className: "ct-link ct-muted", onClick: end }, "Skip, I'll explore"),
          h("button", { ref: next, className: "ct-btn p", onClick: () => setI(0) }, "Show me around"))));
  }
  const head = [
    h("div", { key: "n", className: "rx-tn" }, `${i + 1} of ${steps.length}`,
      h("span", { className: "rx-dots", "aria-hidden": true }, steps.map((s, k) => h("i", { key: s.id, className: k === i ? "on" : k < i ? "past" : "" })))),
    h("h3", { key: "h", id: "ctt-tip-h" }, step.title),
    h("p", { key: "p" }, step.text)];
  const foot = h("div", { className: "rx-tb" },
    !last && h("button", { className: "ct-link ct-muted", onClick: end }, "Skip the tour"),
    h("span", { style: { flex: 1 } }),
    i > first && h("button", { className: "ct-btn sm", onClick: () => setI(i - 1) }, "Back"),
    h("button", { ref: next, className: "ct-btn sm p", onClick: () => (last ? end() : setI(i + 1)) }, last ? "Got it" : "Next"));
  if (step.picture) {
    return h("div", { ref: root, className: "rx-tour" }, h("div", { className: "rx-dim" }),
      h("div", { className: "rx-wel ctt-pic", role: "dialog", "aria-modal": "true", "aria-labelledby": "ctt-tip-h" }, head, h(Where, { everyday }), foot));
  }
  const vw = window.innerWidth, vh = window.innerHeight, W = Math.min(320, vw - 24), pad = 6;
  const hole = box && { top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 };
  let tip = { top: vh / 2 - 90, left: vw / 2 - W / 2 };
  if (hole) {
    const left = Math.max(12, Math.min(hole.left, vw - W - 12));
    if (vh - (hole.top + hole.height) > 200) tip = { top: hole.top + hole.height + 12, left };
    else if (hole.top > 200) tip = { bottom: vh - hole.top + 12, left };
    else if (vw - (hole.left + hole.width) > W + 24) tip = { top: Math.max(12, hole.top), left: hole.left + hole.width + 12 };
    else tip = { top: Math.max(12, hole.top), left: Math.max(12, hole.left - W - 12) };
  }
  return h("div", { ref: root, className: "rx-tour" },
    hole ? h("div", { className: "rx-hole", style: hole }) : h("div", { className: "rx-dim" }),
    h("div", { className: "rx-tip", role: "dialog", "aria-modal": "true", "aria-labelledby": "ctt-tip-h", style: { ...tip, width: W } }, head, foot));
}

export const CALTOUR_STYLE = `
.ctt-pic{width:min(740px,94vw);text-align:left;max-height:calc(100vh - 32px);overflow:auto}
.ctt-pic h3{margin:4px 0 6px;font-size:15.5px}.ctt-pic>p{margin:0 0 12px;font-size:13px;line-height:1.5}
.ctt-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;align-items:start;margin:4px 0 14px;pointer-events:none}
.ctt-3 figure{margin:0;min-width:0}.ctt-3 figcaption{font-size:11.5px;font-weight:700;color:var(--ct-m);margin-bottom:6px}
.ctt-3 .tc-mini{text-align:left}.ctt-3 .tc-ml b{white-space:normal}
.ctt-chip{border:1px solid var(--ct-b);border-radius:10px;padding:8px;background:var(--ct-e);font-size:12px}
.ctt-ch{display:flex;gap:6px;margin:0 2px 6px}.ctt-ch span{color:var(--ct-m)}
.ctt-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:7px;border:1px solid var(--ct-a);border-radius:8px;background:color-mix(in srgb,var(--ct-a) 10%,transparent)}
.ctt-row>span{display:flex;flex-direction:column;min-width:0;flex:1}.ctt-row small{color:var(--ct-m);font-size:11px}
.ctt-row .tc-btns{margin:0;width:100%;gap:6px}
.ctt-bell{border:1px solid var(--ct-b);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:4px;font-size:12.5px;background:var(--ct-e)}
.ctt-bell b{display:flex;align-items:center;gap:6px}.ctt-bell span{color:var(--ct-m)}.ctt-bell .tc-btns{margin-top:6px;gap:6px}
.ctt-note{grid-column:1/-1;margin:0}
@media (max-width:700px){.ctt-3{grid-template-columns:1fr}}
`;
