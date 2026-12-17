// Crew Themes ui/edition.mjs - what an optional add-on app turns on (Community, Share, a companion
// site, a restricted-collection badge). With no add-on: the public catalog, no Community, no Share.
//
// The page asks the add-on (GET /api/apps/<ADDON>/addon) with a plain same-origin fetch: an app's
// backend may not call another app's backend, but the dashboard page may. It hands the answer to
// this app's backend (POST /addon), which checks it, keeps it and answers with the view below.
import { rawFetch } from "./transport.mjs";

const APP = "/api/apps/crew-themes";
export const ADDON = "crew-themes-amazon";
const KEY = "crew-themes:edition";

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

// 404 (not installed) or 403 (switched off) means no add-on. Any other failure keeps what was kept.
export async function loadEdition(t) {
  const a = await rawFetch(`/api/apps/${ADDON}/addon`);
  let r;
  if (a.ok && a.body && typeof a.body === "object") r = await t.post(`${APP}/addon`, a.body);
  else if ([403, 404, 409, 410].includes(a.status)) r = await t.post(`${APP}/addon`, {});
  else r = await t.get(`${APP}/addon`);
  return r.ok ? keep(r.body) : { ...ED };
}
