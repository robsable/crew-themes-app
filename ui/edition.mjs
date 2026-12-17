// Crew Themes ui/edition.mjs - what an optional add-on app turns on (Community, Share, a companion
// site, a restricted-collection badge). With no add-on: the public catalog, no Community, no Share.
//
// The page finds the add-on by itself: it lists the installed apps (GET /api/apps) and asks each
// crew-themes-<name> app for GET /api/apps/<name>/addon, with a plain same-origin fetch: an app's
// backend may not call another app's backend, but the dashboard page may. It hands the answer to
// this app's backend (POST /addon), which checks it, keeps it and answers with the view below.
import { rawFetch } from "./transport.mjs";

const APP = "/api/apps/crew-themes";
// Any installed, enabled app named crew-themes-<something> may be an add-on (see candidates()).
const SELF = "crew-themes";
const PREFIX = "crew-themes-";
const KEY = "crew-themes:edition";
const KEY_ADDON = "crew-themes:addon-app";

const PUBLIC = { present: false, community: false, communityName: "Community", share: false, shareTarget: "", reviewName: "",
  site: "", siteLabel: "", readme: "https://github.com/robsable/crew-themes-app#readme", badge: "Restricted use",
  checkLabel: "Check for new themes now", setup: [] };

// The last answer, so the first paint already matches (no Community tab flashing in or out).
export const ED = (() => { try { return { ...PUBLIC, ...(JSON.parse(localStorage.getItem(KEY) || "null") || {}) }; } catch { return { ...PUBLIC }; } })();

function keep(v) {
  Object.assign(ED, PUBLIC, v || {});
  try { localStorage.setItem(KEY, JSON.stringify(ED)); } catch { /* private window */ }
  return { ...ED };
}

// Which installed apps may be an add-on: enabled, named crew-themes-<something>. The one that answered
// last time is asked first. If the app list cannot be read, only that one is asked.
async function candidates() {
  let last = "";
  try { last = localStorage.getItem(KEY_ADDON) || ""; } catch { /* private window */ }
  const list = await rawFetch("/api/apps");
  if (!list.ok || !Array.isArray(list.body)) return { names: last ? [last] : [], listed: false };
  const names = list.body
    .filter((a) => a && typeof a.name === "string" && a.name.startsWith(PREFIX) && a.name !== SELF && a.enabled !== false)
    .map((a) => a.name)
    .sort();
  if (last && names.includes(last)) names.splice(names.indexOf(last), 1), names.unshift(last);
  return { names, listed: true };
}

// The first candidate that answers GET /addon with an object is the add-on. None answering (404 not
// installed, 403 off) means no add-on. Any other failure keeps what was kept.
export async function loadEdition(t) {
  const { names, listed } = await candidates();
  let found = null, failed = false;
  for (const name of names) {
    const a = await rawFetch(`/api/apps/${encodeURIComponent(name)}/addon`);
    if (a.ok && a.body && typeof a.body === "object" && !Array.isArray(a.body)) { found = { name, body: a.body }; break; }
    if (![403, 404, 409, 410].includes(a.status)) failed = true;
  }
  let r;
  if (found) {
    try { localStorage.setItem(KEY_ADDON, found.name); } catch { /* private window */ }
    r = await t.post(`${APP}/addon`, found.body);
  } else if (listed && !failed) {
    try { localStorage.removeItem(KEY_ADDON); } catch { /* private window */ }
    r = await t.post(`${APP}/addon`, {});
  } else r = await t.get(`${APP}/addon`);
  return r.ok ? keep(r.body) : { ...ED };
}
