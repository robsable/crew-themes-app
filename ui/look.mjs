// Crew Themes ui/look.mjs - styling from the dashboard's own theme variables, so the page
// follows light, dark and every installed theme. All classes start with "ct-".

export const C = {
  border: "var(--border, #d8d4cc)",
  text: "var(--text, inherit)",
  muted: "var(--muted, #6b6b6b)",
  elevated: "var(--bg-elevated, #fff)",
  hover: "var(--bg-hover, #00000008)",
  accent: "var(--accent, #0a8a8f)",
  accentFg: "var(--accent-fg, #fff)",
  ok: "var(--ok, #2e7d32)",
  radius: "var(--radius-md, 8px)",
  radiusSm: "var(--radius-sm, 4px)",
};
export const BTN = { padding: "5px 12px", borderRadius: C.radiusSm, border: `1px solid ${C.border}`, background: "transparent", color: "inherit", cursor: "pointer", fontSize: 13, whiteSpace: "nowrap" };
export const PRIMARY = { ...BTN, background: C.accent, color: C.accentFg, border: `1px solid ${C.accent}` };
export const off = (d) => (d ? { opacity: 0.5, cursor: "not-allowed" } : {});

export function ago(sec) {
  if (!sec) return "";
  const d = Math.max(0, Date.now() / 1000 - sec);
  if (d < 90) return "just now";
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 86400 * 30) { const n = Math.round(d / 86400); return n === 1 ? "1 day ago" : `${n} days ago`; }
  return new Date(sec * 1000).toLocaleDateString(undefined, { dateStyle: "medium" });
}

export const STYLE = `
.ct{--ct-b:var(--border,#d8d4cc);--ct-m:var(--muted,#6b6b6b);--ct-e:var(--bg-elevated,#fff);--ct-h:var(--bg-hover,#00000010);--ct-a:var(--accent,#0a8a8f);--ct-af:var(--accent-fg,#fff);--ct-ok:var(--ok,#2e7d32);--ct-r:var(--radius-md,8px);--ct-rs:var(--radius-sm,4px);
  color:var(--text,inherit);font-size:14px;height:100%;box-sizing:border-box;padding:16px 20px 10px;display:flex;flex-direction:column;gap:12px;min-height:0}
.ct *{box-sizing:border-box}
.ct button{font:inherit;color:inherit}
/* Many themes hang a decoration in the top-right corner (up to 26vw wide), so the header
   stays on the left and the page's own content starts below that corner's first row. */
.ct-top{display:flex;align-items:center;gap:14px;flex-wrap:wrap;flex-shrink:0;min-height:58px;padding-right:clamp(220px,27vw,430px)}
.ct-top h1{font-size:19px;margin:0;font-weight:600}
.ct-allcols{margin-left:6px;text-transform:none;letter-spacing:0;font-size:13px;font-weight:600;color:var(--ct-a);border-color:var(--ct-a)}
.ct-back{font-size:12.5px;margin-bottom:4px;padding:0}
.ct-homebtn{display:flex;align-items:center;gap:14px;border:0;background:none;padding:0;color:inherit;font:inherit;cursor:pointer;flex:none;text-decoration:none}.ct-homebtn h1,.ct-homebtn:hover h1{text-decoration:none}
.ct-logo{width:30px;height:30px;margin-right:-4px}
.ct-tabs{display:flex;gap:2px;margin-left:10px}
.ct-tabs button{border:0;background:transparent;padding:6px 12px;border-radius:var(--ct-rs);color:var(--ct-m);cursor:pointer}
.ct-tabs button.on{background:var(--ct-h);color:var(--text,inherit);font-weight:600}
.ct-search{margin-left:8px;width:220px;padding:7px 12px;border-radius:var(--ct-r);border:1px solid var(--ct-b);background:var(--ct-e);color:inherit;font:inherit;font-size:13px}
.ct-top .ct-search{width:auto;flex:0 1 220px;min-width:130px}
@media (min-width:1100px){.ct-top{flex-wrap:nowrap}}
.ct-top h1,.ct-tabs,.ct-logo{flex:none;white-space:nowrap}
/* Narrow windows: the tabs get their own row, tighter, and wrap rather than run off the edge. */
@media (max-width:560px){.ct-top{padding-right:0}.ct-tabs{flex:1 1 100%;min-width:0;margin-left:-5px;flex-wrap:wrap;gap:0}.ct-tabs button{padding:6px 5px;font-size:12.5px}}
.ct-upd{border:0;background:transparent;color:var(--ct-m);font-size:12px;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px;padding:6px 8px;border-radius:var(--ct-rs);line-height:1.2}.ct-upd:hover{background:var(--ct-h)}
.ct-msg{white-space:pre-wrap;font-size:13px;padding:8px 12px;border-radius:var(--ct-rs);background:var(--ct-h)}
.ct-msg.ok{color:var(--ct-ok)}.ct-msg.danger{color:var(--danger,#c0392b)}
.ct-muted{color:var(--ct-m);font-size:12.5px}
.ct-ok{color:var(--ct-ok);font-weight:600;font-size:13px}
.ct-body{flex:1;display:flex;gap:18px;min-height:0}
.ct-tree{width:250px;flex-shrink:0;overflow-y:auto;display:flex;flex-direction:column;gap:1px;padding-right:4px}
.ct-side{width:250px;flex-shrink:0;display:flex;flex-direction:column;min-height:0;gap:4px}.ct-side .ct-tree{width:auto;flex:1;min-height:0}
.ct-hide{align-self:flex-start;border:0;background:transparent;color:var(--ct-m);font-size:12px;padding:3px 8px;border-radius:var(--ct-rs);cursor:pointer}.ct-hide:hover{background:var(--ct-h);color:var(--text,inherit)}
.ct-rail{flex:none;align-self:flex-start;writing-mode:vertical-rl;border:1px solid var(--ct-b);background:var(--ct-e);color:var(--ct-m);font-size:12px;padding:10px 4px;border-radius:var(--ct-r);cursor:pointer}.ct-rail:hover{color:var(--text,inherit);border-color:var(--ct-a)}
.ct-mixuse{gap:16px;flex-wrap:wrap}.ct-mixuse > div:last-child{flex:1 1 220px;min-width:0}
.ct-inuse{flex-wrap:wrap}.ct-inuse h2{overflow-wrap:anywhere}
.ct-inuse > img{max-width:100%}
@media (max-width:560px){.ct-inuse > img{height:auto;width:100%}}
.ct-row,.ct-group{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:0;background:transparent;cursor:pointer;border-radius:var(--ct-rs)}
.ct-home{padding:6px 10px;font-weight:600}
.ct-group{padding:9px 8px 3px;font-weight:600;font-size:13.5px}
.ct-shelf-h{padding:14px 8px 2px;font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--ct-m)}
.ct-group small{margin-left:auto;color:var(--ct-m);font-weight:400;font-size:11.5px}
.ct-caret{width:10px;color:var(--ct-m);font-size:10px}
.ct-theme{padding:3px 8px 3px 22px;color:var(--ct-m);font-size:13px}
.ct-theme img{width:20px;height:20px;border-radius:5px;flex-shrink:0}
.ct-row:hover{background:var(--ct-h)}
.ct-row.on{background:var(--ct-h);color:var(--text,inherit);box-shadow:inset 3px 0 0 var(--ct-a)}
.ct-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ct-pill{margin-left:auto;font-size:10.5px;padding:1px 7px;border-radius:999px;background:var(--ct-a);color:var(--ct-af);font-weight:600;white-space:nowrap}
.ct-mark{margin-left:auto;font-size:11px;color:#e0607e}.ct-mark.ok{color:var(--ct-ok)}
.ct-sk{height:14px;border-radius:6px;background:var(--ct-h)}
.ct-loading{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;border:1px dashed var(--ct-b);border-radius:12px}
.ct-loading img{width:64px;height:64px}
.ct-big-text{font-size:17px}
.ct-bar{width:300px;height:6px;border-radius:3px;background:var(--ct-h);overflow:hidden}
.ct-bar i{display:block;width:35%;height:100%;background:var(--ct-a);border-radius:3px;animation:ct-slide 1.4s ease-in-out infinite}
@keyframes ct-slide{0%{transform:translateX(-100%)}100%{transform:translateX(290%)}}
@media (prefers-reduced-motion:reduce){.ct-bar i{animation:none;width:100%;opacity:.5}}
.ct-btn{padding:7px 14px;border-radius:var(--ct-r);border:1px solid var(--ct-b);background:transparent;cursor:pointer;font-size:13.5px;white-space:nowrap}
.ct-btn:disabled{opacity:.45;cursor:not-allowed}
.ct-btn.p{background:var(--ct-a);color:var(--ct-af);border-color:var(--ct-a);font-weight:600}
.ct-btn.ct-rx{display:inline-flex;align-items:center;gap:7px}.ct-btn.ct-rx-ic{padding:4px 7px;margin-left:auto}.ct-btn.ct-rx svg{flex:none;color:var(--ct-a)}
.ct-btn.sm{padding:4px 10px;font-size:12.5px;border-radius:var(--ct-rs)}
.ct-btn.fav{border-color:#e0607e;color:color-mix(in srgb,#e0607e 70%,var(--text,#1d1b18))}.ct-btn.fav.on{background:#c2405f;border-color:#c2405f;color:#fff}
.ct-link{border:0;background:transparent;padding:0;cursor:pointer;text-align:left}
.ct-h3{display:flex;align-items:baseline;gap:10px;margin:0 0 8px;font-size:15px}
.ct-h3 span{color:var(--ct-m);font-weight:400;font-size:13px}
/* "More in": on a narrow window the blurb and buttons wrap instead of running off the edge. */
.ct-more .ct-h3{flex-wrap:wrap;row-gap:6px;min-width:0}.ct-more .ct-h3 .ct-btn{white-space:nowrap}
.ct-home-pane,.ct-theme-pane{flex:1;min-width:0;overflow-y:auto;display:flex;flex-direction:column;gap:18px;padding-right:4px}
.ct-inuse{display:flex;gap:16px;align-items:center;text-align:left;width:100%;border:1px solid var(--ct-a);border-radius:12px;padding:12px;background:var(--ct-e);cursor:pointer}
.ct-inuse.plain{cursor:default;border-color:var(--ct-b)}
.ct-inuse img{height:110px;aspect-ratio:1200/450;border-radius:8px;object-fit:contain;background:var(--ct-h)}
.ct-inuse h2{margin:2px 0;font-size:22px}
.ct-tag{color:var(--ct-m);font-size:14.5px}
.ct-shelf{display:flex;gap:12px;overflow-x:auto;padding-bottom:6px;scroll-snap-type:x proximity}
.ct-mini{width:230px;flex-shrink:0;border:1px solid var(--ct-b);border-radius:10px;background:var(--ct-e);overflow:hidden;display:flex;flex-direction:column;scroll-snap-align:start}
.ct-mini-pic{border:0;padding:0;background:var(--ct-h);cursor:pointer;display:block}
.ct-mini-pic img{width:100%;aspect-ratio:1200/450;object-fit:contain;display:block}
.ct-mini-body{padding:8px 10px 2px;display:flex;flex-direction:column}
.ct-mini-act{padding:6px 10px 10px;display:flex;align-items:center;gap:8px}
.ct-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;overflow-y:auto}
.ct-grid .ct-mini{width:auto}
.ct-stage{display:flex;gap:18px;align-items:flex-start}
.ct-big{flex:1;min-width:0;width:100%;max-height:calc(100vh - 260px);aspect-ratio:1200/450;object-fit:contain;border-radius:12px;border:1px solid var(--ct-b);background:var(--ct-h)}
.ct-left{flex:1;min-width:0;display:flex;flex-direction:column;gap:18px}
.ct-left .ct-stagebox{flex:none}
/* Narrow: the collection goes back under both columns, full width. */
@media (max-width:1100px){.ct-stage{flex-wrap:wrap}.ct-left{display:contents}.ct-left .ct-stagebox{flex:1}.ct-left .ct-more{order:3;flex:1 1 100%;min-width:0}.ct-info{order:2}}
.ct-info{width:290px;flex-shrink:0;display:flex;flex-direction:column;gap:10px}
.ct-info h2{margin:0;font-size:26px;line-height:1.15}
.ct-chiprow{display:flex;gap:8px}
.ct-chips{display:inline-flex;border-radius:5px;overflow:hidden;border:1px solid var(--ct-b)}.ct-chips i{width:20px;height:20px}
.ct-btns{display:flex;flex-direction:column;align-items:flex-start;gap:8px;margin-top:4px}
.ct-nav{display:flex;gap:8px;flex-wrap:wrap}
.ct-nav .ct-btn{max-width:140px;overflow:hidden;text-overflow:ellipsis}
.ct-keys{margin-top:4px}
.ct-strip{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.ct-thumb{border:1px solid var(--ct-b);border-radius:8px;padding:0;background:var(--ct-e);cursor:pointer;overflow:hidden;text-align:left}
.ct-thumb.on{border:2px solid var(--ct-a)}
.ct-thumb img{width:100%;aspect-ratio:1200/450;object-fit:contain;display:block;background:var(--ct-h)}
.ct-thumb span{display:block;padding:5px 8px;font-size:12.5px}
.ct-mark.up{color:var(--ct-a);font-weight:700;font-size:13px}
.ct-upd-note{color:var(--ct-a);font-size:12.5px;margin-top:2px}
.ct-banner,.ct-trial{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:var(--ct-r);border:1px solid var(--ct-a);background:var(--ct-e)}
.ct-trial{position:sticky;top:0;z-index:2}
.ct-trial span{flex:1}
.ct-btn.danger{border-color:var(--danger,#c0392b);color:var(--danger,#c0392b);background:var(--ct-e)}
.ct-remove{color:var(--ct-m);font-size:12.5px;text-decoration:underline;margin-top:6px}
.ct-confirm{font-size:12.5px;display:flex;flex-direction:column;gap:6px;margin-top:6px;padding:8px;border:1px solid var(--ct-b);border-radius:var(--ct-rs)}
.ct-tools{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
.ct-tools a{text-decoration:none;color:inherit}
.ct-banner-wrap{display:flex;flex-direction:column;gap:0}
.ct-banner-wrap .ct-banner:has(+ .ct-uplist){border-bottom-left-radius:0;border-bottom-right-radius:0}
.ct-uplist{border:1px solid var(--ct-a);border-top:0;border-radius:0 0 var(--ct-r) var(--ct-r);background:var(--ct-e);max-height:320px;overflow-y:auto}
.ct-uprow{display:grid;grid-template-columns:22px 150px 120px 110px 1fr auto;gap:10px;align-items:center;padding:6px 12px;border-top:1px solid var(--ct-b);font-size:13px}
.ct-uprow img{width:22px;height:22px;border-radius:5px}
.ct-ver{font:12px ui-monospace,monospace;color:var(--ct-a)}
.ct-note{color:var(--ct-m);font-size:12.5px}
.ct-empty{color:var(--ct-m);padding:20px}
.ct-foot{color:var(--ct-m);font-size:11px;text-align:right}
/* Restricted-use badge (an add-on names the words): an orange lock, with a hover / focus label. */
.ct-int,.ct-h3 .ct-int{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;width:1.5em;height:1.5em;margin-left:6px;border-radius:50%;background:#ff9900;color:#161d26;font-size:11px;font-weight:400;vertical-align:middle;cursor:help}
.ct-info h2 .ct-int{font-size:.55em;margin-left:8px}
.ct-int[data-tip]::after{content:attr(data-tip);position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);white-space:nowrap;padding:5px 9px;border-radius:7px;background:#161d26;color:#fff;font:600 12px/1.2 system-ui,sans-serif;letter-spacing:0;text-transform:none;box-shadow:0 4px 14px rgba(0,0,0,.25);opacity:0;pointer-events:none;transition:opacity .12s;z-index:20}
.ct-int[data-tip]:hover::after,.ct-int[data-tip]:focus-visible::after{opacity:1}
.ct-tip{position:relative}.ct-tip[data-tip]::after{content:attr(data-tip);position:absolute;right:0;bottom:calc(100% + 6px);white-space:nowrap;padding:5px 9px;border-radius:7px;background:#161d26;color:#fff;font:600 12px/1.2 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);opacity:0;pointer-events:none;transition:opacity .12s;z-index:20}
.ct-tip[data-tip]:hover::after,.ct-tip[data-tip]:focus-visible::after{opacity:1}
.ct-h4{display:flex;align-items:baseline;gap:10px;margin:0 0 9px;font-size:12.5px;letter-spacing:.07em;text-transform:uppercase;color:var(--ct-m);font-weight:700}
.ct-h4 > span{text-transform:none;letter-spacing:0;font-weight:400;font-size:12.5px;white-space:nowrap}
@media (max-width:560px){.ct-h4 > span:not(.ct-arrows){display:none}.ct-cc{flex-basis:168px;width:168px}}
.ct-you{display:grid;gap:12px;grid-template-columns:250px minmax(0,1fr) minmax(0,1fr) 200px;grid-template-areas:"iu new rec lib"}
@media (max-width:1250px){.ct-you{grid-template-columns:250px minmax(0,1fr);grid-template-areas:"iu new" "lib rec"}}
.ct-you.cal{grid-template-columns:250px 230px minmax(0,1fr) minmax(0,1fr) 200px;grid-template-areas:"iu cal new rec lib"}
@media (max-width:1250px){.ct-you.cal{grid-template-columns:250px minmax(0,1fr) 200px;grid-template-areas:"iu new new" "cal rec lib"}}
@media (max-width:700px){.ct-you{grid-template-columns:minmax(0,1fr);grid-template-areas:"iu" "new" "rec" "lib"}.ct-you.cal{grid-template-columns:minmax(0,1fr);grid-template-areas:"iu" "cal" "new" "rec" "lib"}}
.ct-iu{grid-area:iu;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:10px;padding:10px 12px;border:2px solid var(--ct-a);border-radius:12px;background:var(--ct-e)}
.ct-iu.plain{border:1px solid var(--ct-b)}
.ct-iu-main{min-width:0;display:flex;align-items:center;gap:12px;border:0;background:transparent;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
div.ct-iu-main{cursor:default}
.ct-iu-main > img{width:52px;height:52px;border-radius:12px;flex:none;box-shadow:0 1px 3px rgba(0,0,0,.15)}
.ct-iu-main .mn-mix{width:80px}
.ct-iu-txt{display:flex;flex-direction:column;min-width:0;font-size:15.5px;line-height:1.25}.ct-iu-txt > .ct-muted{font-size:11.5px}
.ct-iu-line{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ct-iu-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.ct-iu-foot > .ct-btn:first-of-type{margin-left:auto}
.ct-icard{min-width:0;padding:10px 12px;border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e)}
.ct-icard .ct-h4{margin-bottom:6px}
.ct-libc{grid-area:lib;padding:10px 12px 8px}.ct-you > .ct-icard.new{grid-area:new}.ct-you > .ct-icard.rec{grid-area:rec}
.ct-libr{display:flex;align-items:center;gap:8px;width:100%;padding:3px 4px;border:0;border-top:1px solid var(--ct-b);background:transparent;color:inherit;font:inherit;font-size:11.5px;line-height:1.25;text-align:left;cursor:pointer;border-radius:6px}
.ct-libr:first-of-type{border-top:0}.ct-libr:hover{background:var(--ct-h)}
.ct-libr b{margin-left:auto;font-weight:700}.ct-libr em{font-style:normal;color:var(--ct-a);font-weight:700}
.ct-libi{width:18px;height:18px;border-radius:5px;display:grid;place-items:center;font-size:10px;font-style:normal;flex:none;background:var(--ct-h);color:var(--ct-a)}
.ct-libi.made{background:rgba(19,138,91,.14);color:#138a5b}.ct-libi.installed{background:rgba(43,98,201,.14);color:#2b62c9}.ct-libi.favs{background:rgba(224,36,94,.13);color:#e0245e}
.ct-more-link{margin-left:auto;color:var(--ct-a);font-size:12.5px;font-weight:600;text-transform:none;letter-spacing:0}
.ct-icons{display:flex;gap:4px;overflow-x:auto;scrollbar-width:thin}
.ct-ic{flex:0 0 84px;display:flex;flex-direction:column;align-items:center;gap:2px;border:0;background:transparent;padding:4px 2px;border-radius:var(--ct-r);color:inherit;font:inherit;cursor:pointer;text-align:center;line-height:1.2}
.ct-ic:hover{background:var(--ct-h)}
.ct-ic img{width:48px;height:48px;border-radius:12px;margin-bottom:3px;box-shadow:0 1px 3px rgba(0,0,0,.15)}
.ct-ic b{font-size:12px;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ct-ic small{font-size:11px;color:var(--ct-m);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ct-ic-empty{color:var(--ct-m);font-size:12.5px;border:1px dashed var(--ct-b);border-radius:10px;padding:14px 12px}
.ct-bans{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
@media (max-width:1000px){.ct-bans{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:560px){.ct-bans{grid-template-columns:1fr}}
.ct-ban{border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:8px;min-width:0}
.ct-ban h2{margin:0;font-size:21px;display:flex;align-items:center;gap:6px}
.ct-ban-k{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--ban-a)}
.ct-ban-b{font-size:12.5px;opacity:.85;min-height:2.6em}
.ct-ban-ic{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.ct-ban-ic button{border:0;padding:0;background:transparent;cursor:pointer;border-radius:10px;display:block}
.ct-ban-ic img{width:100%;aspect-ratio:1;display:block;border-radius:10px;box-shadow:0 2px 6px rgba(0,0,0,.3);transition:transform .12s}
.ct-ban-ic button:hover img{transform:translateY(-2px)}
.ct-ban-btns{display:flex;gap:6px;align-items:center;margin-top:auto;flex-wrap:wrap}
.ct-btn.ct-ban-p{background:var(--ban-a);border-color:var(--ban-a);color:var(--ban-bg);font-weight:600}
.ct-btn.ct-ban-s{color:var(--ban-t);border-color:color-mix(in srgb,var(--ban-t) 35%,transparent)}
.ct-ban-ok{font-size:12.5px;font-weight:700;color:var(--ban-a)}
.ct-arrows{margin-left:auto;display:flex;gap:4px}.ct-arrows .ct-btn{padding:1px 9px;font-size:14px;line-height:1.3}
.ct-arrows .ct-btn:disabled{opacity:.35;cursor:default}
.ct-rowwrap{position:relative}
.ct-rowwrap.fade::after{content:"";position:absolute;top:0;right:0;bottom:8px;width:56px;pointer-events:none;background:linear-gradient(90deg,transparent,var(--bg,#fff))}
.ct-row-sc{display:flex;gap:12px;overflow-x:auto;padding-bottom:8px;scroll-snap-type:x proximity;scrollbar-width:thin}
.ct-cc{flex:0 0 192px;width:192px;min-width:0;box-sizing:border-box;scroll-snap-align:start;display:flex;flex-direction:column;gap:4px;padding:10px;border:1px solid var(--ct-b);border-radius:12px;background:var(--ct-e);color:inherit;font:inherit;text-align:left;cursor:pointer}
.ct-cc:hover{border-color:var(--ct-a)}
.ct-cc-q{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:4px}
.ct-cc-q img{width:100%;aspect-ratio:1;display:block;border-radius:12px}
.ct-cc-more{position:absolute;right:5px;bottom:5px;background:rgba(0,0,0,.65);color:#fff;font-size:11.5px;font-weight:700;padding:1px 7px;border-radius:10px}
.ct-cc-n{max-width:100%;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;row-gap:0;line-height:1.25}
.ct-cc-n b{font-size:14px}.ct-cc-n small{color:var(--ct-m);font-size:12px}
.ct-new{background:#ffe7b8;color:#7a4a00;font-size:10px;font-weight:800;padding:1px 6px;border-radius:5px;letter-spacing:.04em;text-transform:uppercase;align-self:center}
.ct-cc-b{display:block;max-width:100%;font-size:12px;color:var(--ct-m);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ct-cc-st{font-size:11.5px;color:var(--ct-m)}.ct-cc-st.ok{color:var(--ct-ok);font-weight:700}
.ct-all{margin:4px 0 -8px;font-size:13.5px;color:var(--text,inherit)}
.ct-cc-bar{display:block;height:5px;border-radius:3px;background:var(--ct-h);overflow:hidden;margin-top:2px}.ct-cc-bar i{display:block;height:100%;background:var(--ct-a)}
`;
