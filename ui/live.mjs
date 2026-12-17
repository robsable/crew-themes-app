// Crew Themes ui/live.mjs - show a theme in this tab with no reload.
// A reload draws Kiro Crew's default dark theme first, so the screen flashed. This takes the
// path the dashboard's own picker takes: its saved copy (localStorage "mc-color-theme") and its
// "mc-theme-sync" event, after "mc-custom-themes-changed". Not a documented app API: returns
// false if it throws, and the caller reloads instead.
//
// A theme installed since this page loaded: "mc-custom-themes-changed" only starts the
// dashboard's refetch of its theme list (the list, then one request per theme). Until it
// finishes the dashboard does not know the theme, and on "mc-theme-sync" with an unknown custom
// theme it switches to its default and saves that, undoing the switch. So noteInstalled also
// watches those requests (PerformanceObserver), and applyLiveSoon waits for them to end before
// it switches. If they do not end in time, applyLiveSoon returns false and the caller saves the
// choice again and reloads, as before. Every install calls noteInstalled.
const fresh = new Map();   // "custom-<slug>" -> Promise<boolean>: the dashboard now has it

const QUIET_MS = 300;      // no theme requests for this long after ours: the refetch is done
const WAIT_MS = 10000;

function pathOf(url) { try { return new URL(url, location.href).pathname; } catch { return ""; } }

function watchRefetch(slug) {
  return new Promise((resolve) => {
    if (typeof PerformanceObserver !== "function") return resolve(false);
    const mine = `/api/themes/${encodeURIComponent(slug)}`;
    let list = false, seen = false, quiet = 0, obs = null;
    const done = (ok) => { clearTimeout(quiet); clearTimeout(cap); try { obs?.disconnect(); } catch { /* gone */ } resolve(ok); };
    const cap = setTimeout(() => done(false), WAIT_MS);
    try {
      obs = new PerformanceObserver((entries) => {
        for (const e of entries.getEntries()) {
          const p = pathOf(e.name);
          if (p === "/api/themes") list = true;
          else if (!p.startsWith("/api/themes/") || p.startsWith("/api/themes/install")) continue;
          else if (list && p === mine) seen = true;
          if (seen) { clearTimeout(quiet); quiet = setTimeout(() => done(true), QUIET_MS); }
        }
      });
      obs.observe({ type: "resource" });
    } catch { done(false); }
  });
}

export function noteInstalled(slug) {
  if (slug) fresh.set(`custom-${slug}`, watchRefetch(slug));
  try { window.dispatchEvent(new Event("mc-custom-themes-changed")); } catch { /* no window */ }
}

function sync(c, refetch) {
  if (refetch) window.dispatchEvent(new Event("mc-custom-themes-changed"));
  const mode = localStorage.getItem("mc-theme") || "system";
  window.dispatchEvent(new CustomEvent("mc-theme-sync", { detail: { mode, colorTheme: c } }));
}

/** Switch now. A theme installed since this page loaded returns false (see applyLiveSoon). */
export function applyLive(color) {
  try {
    const c = color || "kiro";
    localStorage.setItem("mc-color-theme", c);
    if (fresh.has(c)) return false;
    sync(c, true);
    return true;
  } catch { return false; }
}

/** Like applyLive, but a just-installed theme waits until the dashboard has it, then switches
 *  with no reload. Resolves false when the caller should save the choice again and reload. */
export async function applyLiveSoon(color) {
  const c = color || "kiro";
  const wait = fresh.get(c);
  if (!wait) return applyLive(c);
  try {
    localStorage.setItem("mc-color-theme", c);
    if (!(await wait)) return false;
    fresh.delete(c);
    sync(c, false);
    await new Promise((r) => setTimeout(r, 400));
    return localStorage.getItem("mc-color-theme") === c;   // the dashboard did not reset it
  } catch { return false; }
}
