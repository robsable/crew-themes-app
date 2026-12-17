// Keyboard helpers shared by every pop-up and every tab or radio row.
//
// useModal(ref): while a pop-up is open, Tab and Shift+Tab stay inside it, and when it closes, focus goes
// back to what had it before (the button that opened it), as the font picker does. If that button is gone,
// focus goes to `fallback` (a selector) so it never drops to the top of the page.
// roving(i, sel) and onRove(e): a tab or radio row is one Tab stop; the arrow keys, Home and End move along
// it and pick, as screen reader users expect.

import { useEffect } from "react";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);

// Keep Tab inside the element `get()` returns. Returns a function that stops it.
export function trapFocus(get) {
  const k = (e) => {
    if (e.key !== "Tab") return;
    const el = typeof get === "function" ? get() : get;
    if (!el) return;
    const items = [...el.querySelectorAll(FOCUSABLE)].filter(visible);
    if (!items.length) { e.preventDefault(); el.focus?.(); return; }
    const first = items[0], last = items[items.length - 1], at = document.activeElement;
    if (!el.contains(at)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener("keydown", k, true);
  return () => document.removeEventListener("keydown", k, true);
}

// Focus `opener` again if it is still on the page, else the first match of `fallback`.
export function restoreFocus(opener, fallback) {
  if (opener && opener !== document.body && opener.isConnected && typeof opener.focus === "function") { opener.focus(); return; }
  const f = fallback && document.querySelector(fallback);
  if (!f) return;
  if (!f.matches(FOCUSABLE) && !f.hasAttribute("tabindex")) f.setAttribute("tabindex", "-1");
  f.focus({ preventScroll: true });
}

// For a pop-up component: call it first, before any hook that moves focus into the pop-up.
// `ref` points at the pop-up, or at a wrapper whose [role=dialog] changes from step to step.
export function useModal(ref, fallback) {
  useEffect(() => {
    const opener = document.activeElement;
    const stop = trapFocus(() => {
      const el = ref.current;
      return el && (el.matches?.("[role=dialog]") ? el : el.querySelector("[role=dialog]") || el);
    });
    return () => { stop(); setTimeout(() => restoreFocus(opener, fallback), 0); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

// Roving tabindex: only the picked item (or the first, when none is picked) is a Tab stop.
export const roving = (i, sel) => ((sel < 0 ? i === 0 : i === sel) ? 0 : -1);

// onKeyDown for a [role=tablist] or [role=radiogroup]: arrows, Home and End move and pick.
export function onRove(e) {
  const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: "first", End: "last" };
  const step = keys[e.key];
  if (step === undefined) return;
  const items = [...e.currentTarget.querySelectorAll("[role=tab],[role=radio]")].filter((x) => !x.disabled && visible(x));
  const i = items.indexOf(document.activeElement);
  if (i < 0 || !items.length) return;
  e.preventDefault();
  const n = step === "first" ? 0 : step === "last" ? items.length - 1 : (i + step + items.length) % items.length;
  items[n].focus();
  items[n].click();
}
