// Crew Themes ui/settings.mjs - the Settings tab: idle scene delay, layout, history, help.
//
// The idle delay is applied by reinstalling: the backend stages a copy of each installed theme
// with the new trigger (/settings), and this page installs each copy through the gateway's own
// /api/themes/install, so the normal validator checks it. Installed themes are never edited in place.
import React, { useState, useEffect, useCallback, useRef } from "react";
import { errText } from "./transport.mjs";
import { roving, onRove } from "./a11y.mjs";
import { recentColorCount, clearRecentColors } from "./remix.mjs";
import { skipCount, clearSkips } from "./surprise.mjs";

const h = React.createElement;
const APP = "/api/apps/crew-themes";
// 270 -> "4 min 30 s"; 60 -> "1 min"; 45 -> "45 s".
export const secsText = (n) => { const m = Math.floor(n / 60), x = n % 60; return m ? `${m} min${x ? ` ${x} s` : ""}` : `${x} s`; };
const chip = (c) => (c === "off" ? "Off" : secsText(c));

export function Settings({ t, current, side, onSide, onChanged, onWelcome, calendar }) {
  const [s, setS] = useState(null);
  const [err, setErr] = useState("");
  const [work, setWork] = useState("");          // progress text while themes reinstall
  const [note, setNote] = useState(null);        // { tone, text, reload }
  const [colors, setColors] = useState(recentColorCount);
  const [skips, setSkips] = useState(skipCount);
  const [draft, setDraft] = useState(null);      // the slider while it moves, before it is saved
  const lastOn = useRef(120);                     // where the slider goes back to after Off
  const keyWait = useRef(0);                     // arrow keys save once they stop for a moment

  const load = useCallback(async () => {
    const r = await t.get(`${APP}/settings`);
    if (r.ok) { setS(r.body); if (r.body.idle !== "off") lastOn.current = r.body.idle; } else setErr(errText(r));
  }, [t]);
  useEffect(() => { load(); }, [load]);

  const pickIdle = async (choice) => {
    setDraft(null);
    if (work || !s || choice === s.idle) return;
    if (choice !== "off") lastOn.current = choice;
    setNote(null); setWork("Saving…");
    const r = await t.post(`${APP}/settings`, { idle: choice });
    if (!r.ok) { setWork(""); return setNote({ tone: "danger", text: `Could not save: ${errText(r)}` }); }
    setS(r.body);
    const list = r.body.staged || [];
    const failed = [];
    for (const [i, x] of list.entries()) {
      setWork(`Updating ${i + 1} of ${list.length}: ${x.name}…`);
      const inst = await t.post("/api/themes/install", { source: { type: "local", path: x.path } });
      if (!inst.ok) failed.push(`${x.name}: ${errText(inst)}`);
    }
    setWork("");
    await onChanged?.();
    if (failed.length) return setNote({ tone: "danger", text: failed.join("\n") });
    const what = choice === "off" ? "Idle scenes are off." : `Idle scenes show after ${secsText(choice)}.`;
    const inUse = list.some((x) => current === `custom-${x.slug}`);
    setNote({ tone: "ok", text: `${what} ${inUse ? "Refresh the dashboard to see it." : "It shows the next time you use a theme."}`, reload: inUse });
  };

  const act = async (action) => {
    const r = await t.post(`${APP}/settings/action`, { action });
    if (!r.ok) return setNote({ tone: "danger", text: errText(r) });
    setS((o) => ({ ...o, ...r.body }));
    if (action === "show_welcome") onWelcome?.();
  };

  if (err) return h("div", { className: "ct-msg danger" }, err);
  if (!s) return h("div", { className: "ct-muted" }, "Loading...");
  const n = s.idle_themes;
  const off = s.idle === "off";
  const val = draft ?? (off ? lastOn.current : s.idle);
  const commit = () => { clearTimeout(keyWait.current); if (draft != null) pickIdle(draft); };
  const commitSoon = () => { clearTimeout(keyWait.current); keyWait.current = setTimeout(commit, 700); };
  return h("div", { className: "st" },
    h("h2", { className: "st-h" }, "Settings"),
    calendar,
    h("section", { className: "st-sec", "aria-labelledby": "st-idle" },
      h("div", { className: "st-sh", id: "st-idle" }, "Idle scene"),
      h("div", { className: "st-it col" },
        h("div", { className: "st-t" }, h("div", null, "Show idle scene after"),
          h("small", null, `For every installed theme${n ? ` (${n} have an idle scene)` : ""}. Kept after updates.`)),
        h("div", { className: "st-seg", role: "radiogroup", "aria-label": "Show idle scene after", onKeyDown: onRove },
          s.presets.map((c, i) => h("button", { key: c, role: "radio", "aria-checked": s.idle === c && draft == null,
            tabIndex: roving(i, draft == null ? s.presets.indexOf(s.idle) : -1), className: s.idle === c && draft == null ? "on" : "",
            disabled: !!work, onClick: () => pickIdle(c) }, chip(c)))),
        h("div", { className: `st-sl${off ? " off" : ""}` },
          h("input", { type: "range", min: s.min, max: s.max, step: 1, value: val, disabled: !!work || off, "aria-label": "Idle delay in seconds",
            "aria-valuetext": secsText(val), onChange: (e) => setDraft(Number(e.target.value)),
            onPointerUp: commit, onKeyUp: commitSoon, onBlur: commit }),
          h("output", { className: "st-val" }, off ? "Off" : h(React.Fragment, null, h("b", null, secsText(val)), h("span", { className: "ct-muted" }, ` · ${val} s`)))),
        work ? h("div", { role: "status", className: "ct-muted st-note" }, work)
          : note ? h("div", { role: "status", className: `st-note ${note.tone}` }, note.text, " ",
            note.reload && h("button", { className: "ct-btn sm", onClick: () => window.location.reload() }, "Refresh now"))
          : h("div", { className: "ct-muted st-note" }, off ? "Pick a time to turn idle scenes back on." : `Drag for any time from ${s.min} s to ${secsText(s.max)}. The default is 2 min.`))),
    h("section", { className: "st-sec" },
      h("div", { className: "st-sh" }, "Layout"),
      h("div", { className: "st-it" },
        h("div", { className: "st-t" }, h("div", null, "Hide the theme list"), h("small", null, "Start with the left list closed.")),
        h("button", { className: `st-sw${side ? "" : " on"}`, role: "switch", "aria-checked": !side, "aria-label": "Hide the theme list", onClick: () => onSide(!side) }))),
    h("section", { className: "st-sec" },
      h("div", { className: "st-sh" }, "History"),
      h("div", { className: "st-it" },
        h("div", { className: "st-t" }, h("div", null, "Recently used"), h("small", null, s.recent ? `${s.recent} theme${s.recent === 1 ? "" : "s"} on Home.` : "Nothing saved.")),
        h("button", { className: "ct-btn sm", disabled: !s.recent, onClick: () => act("clear_recent") }, s.recent ? "Clear" : "Cleared")),
      h("div", { className: "st-it" },
        h("div", { className: "st-t" }, h("div", null, "Recent colors"), h("small", null, colors ? `${colors} color${colors === 1 ? "" : "s"} in Remix.` : "Nothing saved.")),
        h("button", { className: "ct-btn sm", disabled: !colors, onClick: () => { clearRecentColors(); setColors(0); } }, colors ? "Clear" : "Cleared")),
      h("div", { className: "st-it" },
        h("div", { className: "st-t" }, h("div", null, "Left out of Surprise me"), h("small", null, skips ? `${skips} theme${skips === 1 ? "" : "s"} you marked Not for me.` : "Nothing left out.")),
        h("button", { className: "ct-btn sm", disabled: !skips, onClick: () => { clearSkips(); setSkips(0); } }, skips ? "Clear" : "Cleared"))),
    h("section", { className: "st-sec" },
      h("div", { className: "st-sh" }, "Help"),
      h("div", { className: "st-it" },
        h("div", { className: "st-t" }, h("div", null, "Welcome card"), h("small", null, "See the first-run card again.")),
        h("button", { className: "ct-btn sm", onClick: () => act("show_welcome") }, "Show again"))));
}

export const SETTINGS_STYLE = `
.st{max-width:760px;display:grid;gap:14px}
.st-h{margin:0;font-size:18px}
.st-sec{border:1px solid var(--ct-b);border-radius:var(--ct-r);overflow:hidden}
.st-sh{padding:8px 12px;font-weight:700;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--ct-m);background:var(--ct-e);border-bottom:1px solid var(--ct-b)}
.st-it{display:flex;align-items:center;gap:12px;padding:11px 12px;border-top:1px solid var(--ct-b)}
.st-sh+.st-it{border-top:0}
.st-it.col{flex-direction:column;align-items:stretch;gap:10px}
.st-t{flex:1;min-width:0}.st-t div{font-weight:600}.st-t small{color:var(--ct-m);font-size:12.5px}
.st-seg{display:flex;flex-wrap:wrap;gap:6px}
.st-seg button{padding:5px 12px;border-radius:999px;border:1px solid var(--ct-b);background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
.st-seg button:hover:not(:disabled){background:var(--ct-h)}
.st-seg button.on{background:var(--ct-a);color:var(--ct-af);border-color:var(--ct-a);font-weight:600}
.st-seg button:disabled{cursor:default;opacity:.6}
.st-seg button:focus-visible,.st-sw:focus-visible{outline:2px solid var(--ct-a);outline-offset:2px}
.st-sl{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.st-sl input{flex:1 1 220px;min-width:160px;accent-color:var(--ct-a)}
.st-sl.off input{opacity:.45}
.st-val{min-width:130px;font-size:13px;white-space:nowrap}
.st-note{font-size:12.5px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;white-space:pre-line}
.st-note.ok{color:var(--ct-ok)}.st-note.danger{color:var(--danger,#c62828)}
.st-sw{flex:none;width:38px;height:22px;border-radius:999px;border:0;background:var(--ct-b);position:relative;cursor:pointer;padding:0}
.st-sw::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:var(--ct-e);transition:left .15s}
.st-sw.on{background:var(--ct-a)}.st-sw.on::after{left:19px}
@media (prefers-reduced-motion: reduce){.st-sw::after{transition:none}}
`;
