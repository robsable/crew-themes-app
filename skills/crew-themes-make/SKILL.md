---
name: crew-themes-make
app: crew-themes
description: Make a brand-new Kiro Crew theme with the person, step by step, from the Crew Themes starter pack. Each part (colors, fonts, theme icon, idle scene, always-on art, Thinking icons) is shown in an interactive card with a few options. The person picks, fine-tunes, asks for new options while pinning ones they like, and approves it before the next part is built. Then take the preview picture, run the gallery's checks, have it installed, and switch to it. Builds on Kiro Crew's built-in theme-pack-authoring skill. Use when someone wants to make, design or build their own theme, or fix one they made.
triggers: make a theme, make my own theme, new theme, design a theme, build a theme, custom theme, crew themes make, make your own, theme from scratch, draw a scene, fix my theme
---

# Make a theme (Crew Themes)

You and the person make a new theme together, one part at a time. You do the writing and drawing.
They decide how it looks: nothing goes on to the next part until they approve the one in front of them.

## First: load theme-pack-authoring

Load Kiro Crew's built-in skill **`theme-pack-authoring`** now, and follow it for the pack format:
the files, the palette variables, fonts by role, what `overrides.css` may do, the level caps, and
"install is the validator". This skill does not repeat any of that. It adds the gallery's starter,
house style, checks and the step-by-step flow.

## Where things are

- This skill: `~/.kiro/crew/apps/crew-themes/skills/crew-themes-make/` (called SKILL below).
- Starter pack: `SKILL/starter/`. It installs as is and passes every gallery check.
- Scripts: `SKILL/scripts/`. Each one explains itself with `--help` or no arguments.
- The theme you make lives in `~/.kiro/crew/apps/crew-themes/data/made/<slug>/` (called THEME below).
  Keep it there. It is the source, so edit it there, never the installed copy in `~/.kiro/crew/themes/<slug>/`.
  `crew-themes-share` looks for it there too.
- The step-by-step tool: `SKILL/scripts/design.py` (called DESIGN below). Its progress is kept in
  `~/.kiro/crew/apps/crew-themes/data/made-notes/<slug>.json`, outside THEME (the install refuses
  files it does not know). Run `python3 -I DESIGN status <slug>` at any time, and always first when
  you pick up a theme in a new session: it says which step is next.

## House rules (always)

- No sounds. No photos. No AI-made images. Draw everything as SVG code.
- No product, team or company names or logos, and no real people. No text in the art.
- The ghost is always the Kiro ghost. Keep its shape and eyes exactly as in the starter. Give it a prop
  that fits the theme (the starter's prop is a small star), and change only the prop. In DESIGN's svg,
  write `<ghost/>` and it is replaced with the exact ghost.
- Calm, friendly, never scary. Respectful with festivals and places: objects, plants, lights, food and
  places only, no religious figures or holy text.
- Text must be easy to read in dark and in light mode.

## How the cards work

Each DESIGN command that shows something prints one `<mcwidget>` block, and for fonts and always-on
art a picture line (`![...](/path.png)`) above it. **Paste everything it prints into your reply
exactly as printed**, picture line first, with one or two sentences around it, no more. Do not
rewrite, trim or "slim" it: the card is about 11 KB and holds no pictures, so it pastes whole.

Each card has numbered parts: 1 pick, then (colors only) tweak, then "None of these? Get new ones",
and ends with one question ("Happy with X?") whose answers are Yes, Almost (tweak) and No (new ones).

Its buttons do not act on their own: they fill in a message in the person's chat box, and the card
tells them to press Enter to send it. It arrives as one line:

| Message | What to do |
|---|---|
| `[UI] theme-approve: {"slug", "step", "round", "formData"}` | `python3 -I DESIGN approve <slug> <step> '<formData>'`, then `apply` for that step if it has one, then go on to the next step. |
| `[UI] theme-regen: {... "formData": {"keep", "hint", ...}}` | Write new options (read `hint`; leave out what they pinned in `keep`), then `round <slug> <step> <new.json> --form '<formData>'`. Show the new card. |
| `[UI] theme-reopen: {... "formData": {"step", "hint"}}` | `python3 -I DESIGN reopen <slug> <that step>`, then do that step again with the hint. |
| `[UI] theme-change: {... "formData": {"hint"}}` | Change the scene or always-on art as asked, then show it again (step 5 or 6). |

Pass `formData` exactly as it arrived, as one JSON string in single quotes. If the person writes in
plain words instead ("the second one", "more blue"), do the same thing the button would do.

Rules for options:
- **At most 3 options** for colors, fonts, theme icon and scene layout, 8 for Thinking icons. Make
  them really different from each other, not three shades of one idea.
- Every option gets a **new id** each round (`a1`, `a2`, then `b1`, `b2`...). DESIGN refuses an id
  used before.
- New options must keep what they pinned: a pinned option stays as it is (a fine-tuned color stays
  fine-tuned), and you write only the rest. On colors, fonts, icon and layout they can pin 1; on
  Thinking icons, any number.
- Every option shows dark and light. Do not ask the person to imagine one.

Options files are JSON, `{"options": [...]}`. What each option needs is in `python3 -I DESIGN --help`.
Write them in the made-notes folder (`made-notes/<slug>/`), never in THEME.

If a change to an approved step makes later steps out of date (new colors mean the icon, art and
Thinking icons need another look), `approve` says which ones. Show those again before the review.

## Steps

### 1. Brief

Open with the steps, so the person knows what is coming. Show them as one short numbered line,
above the questions:

> We'll walk through the following steps to build your theme: 1 Brief, 2 Colors, 3 Fonts,
> 4 Theme icon, 5 Idle scene, 6 Always-on art, 7 Thinking icons, 8 Review, 9 Install.

Then ask a few short questions, together in one message. Offer a choice where you can.

1. A name (this gives the slug too, e.g. "Harbor Dusk" -> `harbor-dusk`).
2. The mood, in a few words (e.g. "quiet harbor at dusk").
3. Colors: their own ideas, or "pick for me".
4. The ghost's prop (e.g. a lantern, a teacup, a kite).
5. What the idle scene shows, and what the always-on art behind the chat shows.

Check the name is free: no folder `~/.kiro/crew/themes/<slug>/` yet, not in
`~/.kiro/crew/apps/crew-themes/data/made/`, and not a gallery theme
(`~/.kiro/crew/apps/crew-themes/data/gallery/theme-index.json`).

Write their answers to a brief file (`name`, `mood`, `prop`, `scene`, `ambient`, `colors`) and run
`python3 -I DESIGN brief <slug> <brief.json>`. Show the card. On approve, make THEME:

```
python3 -I SKILL/scripts/new_theme.py ~/.kiro/crew/apps/crew-themes/data/made/<slug> --name "<Name>" --emoji "<one emoji>"
```

This copies the starter and renames it everywhere: theme.json, the `custom-<slug>-light` prefix in
`styles/overrides.css`, readme.md and the overlay comments.

### 2. Colors

Write 3 palettes, each with `dark` and `light` blocks of `bg`, `card`, `text` and `accent`, plus an
optional `second` color, and run `round <slug> colors <file>`. The card shows a small chat in each
palette, and lets the person fine-tune the one they picked with color pickers, with readability
shown live.

Do not make all three one-color palettes:
- **Every round has at least one mixed option** that uses two colors from the brief: one as
  `accent`, the other as `second` (and often a tinted `bg`/`card`). Name both in the option name,
  e.g. "Navy, lime and glove orange". In a new round, a pinned option does not count.
- Kiro Crew has one main accent (your bubble, buttons, links). `second` goes to the small spots:
  info badges, highlights, code keys and the terminal. Say so if they ask why the chat shows mostly
  one color. It must read on `bg` at 3:1 or more (the card checks it).
- Use the approved `second` color in the art too: the scene, the theme icon and the Thinking icons.
  That is where a mix shows best.

On approve: `python3 -I DESIGN apply <slug> colors`. It builds the whole palette in `variables.json`
from those four colors (muted text is mixed until it reads well) and runs `contrast.py`: every line
must say ok. If one does not, tell the person which pair, adjust it, and show the card again.

Then, before you show the fonts card, start the helpers (see "Draw ahead with helpers" below), so
the icons, sketches and art are ready by the time the person gets to them.

Optional, ask once: corners. When you change the bubble's `border-radius` in `styles/overrides.css` to
R px, set its padding to at least `max(8, 0.6 x R)px max(16, R + 2)px !important`, each rounded to
the nearest px (14 px corners: `8px 16px`). Pick a `codeTheme` for dark and light in `theme.json`.

### 3. Fonts

`python3 -I SKILL/scripts/add_font.py --list` lists the gallery fonts. Write 3 pairs (`sans` and `mono`
are gallery theme slugs) and run `uvx --with playwright python -I DESIGN round <slug> fonts <file>`.
It saves one picture of every pair in the approved colors, dark and light, and prints its picture
line above the card.

On approve: `python3 -I DESIGN apply <slug> fonts`. It runs `add_font.py` for both roles, which also
writes theme.json and `LICENSE.txt`. Never edit `LICENSE.txt` by hand. A theme made before this fix may
carry whole gallery license files pasted together; `python3 -I SKILL/scripts/add_font.py --license THEME`
rewrites it.

### 4. Theme icon

Use `ahead/icon.json` if a helper wrote it; otherwise write 3 icons: the ghost with its prop on a rounded square in the theme's colors, 64 x 64, no motion,
no text. Each option has `svg` (the icon) and `prop` (the prop alone, in the ghost's 24 x 24 space).
The card shows each at 64 and 32 px; it must still read at 32.

On approve: `python3 -I DESIGN apply <slug> icon`. It writes `branding/logo.svg`, `branding/favicon.svg`
and `loader/1-ghost.svg` (the ghost with that prop).

### 5. Idle scene: layout, then the scene

First the layout (`ahead/layout.json` if a helper wrote it): 3 rough sketches (`svg`, viewBox 0 0 192 108) of where the big shapes and the
ghost go. Not finished art, just the plan. On approve, draw the full scene in `overlays/scene.html`
following that sketch (see "How to draw the art" below), then take still pictures:

```
uvx --with playwright python -I DESIGN stills <slug> --label v1
```

It prints markdown picture lines for the scene and always-on art in dark and light. Show the two
scene pictures and ask: approve, or what to change. When they ask for a change, make it, take stills
again with the next label (`v2`, `v3`...), and show **before and after** side by side. When they
approve in words, run `approve <slug> scene '{"about": "<a few words: what the scene shows>"}'`
(e.g. "Lab bench with three burners, ghost by the flask"). The review card shows these words and the
version they approved.

### 6. Always-on art

Draw `overlays/ambient.html` (or start from the helper's `ahead/ambient.html`), then run
`uvx --with playwright --with pillow python -I DESIGN ambient <slug>`. It saves one picture of the art at three
strengths (Fainter, As drawn, Stronger) in dark and light, and prints its picture line above the card.

On approve, `formData.strength` is the strength they picked: 0.60, 1.00 (as drawn) or 1.50. If it
is not 1.00, multiply the art's opacities in `ambient.html` by it, keeping them between about .06
and .35, and say if you had to stop at .35.

Both overlays are now final, so start the slow browser checks in the background (about a minute;
the review picks up the result, so nobody waits for it later):

```
bash SKILL/scripts/registry_checks.sh --start THEME
```

It returns in a few seconds and writes nothing into THEME. If the scene or art changes after this,
the review run sees it and runs those checks again itself; you need not start them again.

### 7. Thinking icons

Use `ahead/thinking.json` if a helper wrote it; otherwise write 8 small icons (24 x 24, dark outline so they read on dark and light, a gentle 1.6 s loop is fine,
the first frame must look right on its own). The ghost with its prop is always first and is not one
of the 8. The person picks 3 to 7 (Kiro Crew cycles up to 8 loader files), and can pin any
number when asking for more.

On approve: `python3 -I DESIGN apply <slug> thinking`. It writes the picks as `loader/2-...svg`, `3-...svg` and
on, in the order picked, and removes the others.

### 8. Review, preview picture and checks

First write the readme from what was built (not from the brief, if the scene changed since):

```
python3 -I DESIGN readme <slug> --about "<one or two sentences: what the scene and art show, and the ghost's prop>"
```

It lists the approved colors, fonts and Thinking icons. `review` also rewrites a readme that still
has the starter's words, so it never ships them. Run `readme` again after any later change.

Take the preview picture:

```
uvx --with playwright python -I SKILL/scripts/render_preview.py THEME
```

It writes `branding/preview.png`, exactly 1200 x 450. Open it and look at it yourself first. The
person sees it in the chat: `review` (below) prints its picture line above the card. If Chromium is missing,
run `uvx --with playwright playwright install chromium` once.

Then run the checks:

| Check | Command | Pass |
|---|---|---|
| Kiro Crew's validator | `python3 -I SKILL/scripts/install_check.py check THEME` | `"ok": true` |
| Readable text | `python3 -I SKILL/scripts/contrast.py THEME` | every line ok |
| Registry checks (the code that gates a Community review) | `bash SKILL/scripts/registry_checks.sh THEME` | exit 0 |

The registry checks exist only when an add-on app sets up a Community registry (the `checks` part of
`~/.kiro/crew/apps/crew-themes/data/addon.json`). With none, the script prints one `"skipped"` row and
exits 0: say nothing about it and go on. With one, it makes a fresh clone of the registry every time
(never a copy), then runs the registry's static checks and its browser checks on THEME.

While making, the browser checks run with `--quick` (no 45 s settle); `crew-themes-share` runs the
full ones. When step 6 started them in the background and the overlays have not changed, the review
run uses that result (waiting for it if it is still going), so it takes seconds.

The browser checks cover the left 120 px and power use (idle scene 25 % or less, always-on 12 % or
less, about 0 when hidden or with Reduce motion). The script removes the `check-report.json` they
write, because the install refuses files it does not know. While making a theme, the three checks
about files `crew-themes-share` writes later (`community_json`, `kind`, `check_report`) come back as
`"skipped"`, not failed. Never mention them to the person; they are not errors.
If the clone fails, the script says what to do (usually: sign in again). If the registry is not
reachable at all, say so, run the first two checks, and go on.

On any failure: say in plain words what is wrong and what you will change, fix it, and check again.

Write the results to a checks file, a list of `{"name", "ok", "note"}`, and run
`python3 -I DESIGN review <slug> --checks <file>`. It prints the preview picture line, then the card: paste both. It lists
everything they approved and the checks. "Change this step" sends `theme-reopen`; "Looks good" sends
`theme-approve` for the review.

### 9. Install, then switch to it

Kiro Crew lets only its owner install a theme, so the person does this step (an agent cannot).
Tell them this and nothing more: one line, then ask what they think once it is on.

> **<Name>** is ready. In **Crew Themes**, open **Library -> My Themes** and press **Install and use**.

The button installs it, switches to it and reloads the page. After a later change it says
**Reinstall**. Do not add the fallback, the "if it is refused" text, an offer to check the install,
or the Community offer to this message.

Only if they say something went wrong:
- The install was refused: ask them to paste the message. It names exactly what to change.
- They cannot use the app: **Settings -> Display -> Install Theme**, with the folder path
  `~/.kiro/crew/apps/crew-themes/data/made/<slug>` written out in full.
- To check the installed copy matches THEME, run it yourself (no need to ask):
  `python3 -I SKILL/scripts/install_check.py installed THEME` (`"ok": true` means it matches).

### 10. Changes later

When they want a change after installing: `reopen` that step and do it again (the card keeps every
earlier round). After **any** change to colors, fonts, the name, icons or art, take the preview again
and run the checks (step 8), then ask them to reinstall (step 9). Bump `version` in theme.json
(1.0.0 -> 1.0.1) when a change is kept.

### 11. Offer to share

Only when the `crew-themes-share` skill is available (an add-on app ships it) and
`~/.kiro/crew/apps/crew-themes/data/addon.json` has a `share` part: when they are happy, offer
**Share to Community** and load that skill. It checks the theme again and sends it for review so
everyone can use it. Otherwise skip this step: the theme stays on their computer.

## Draw ahead with helpers

Drawing is the slow part. Once colors are approved, the icon, sketches, Thinking icons and
always-on art need only the brief and the colors, so draw them at the same time as the person
looks at fonts. If you can start helper agents (sub-agents) that run in parallel, start these
four at once, right after `apply colors`, and do not wait for them before showing the fonts card:

| Helper | Writes (in `made-notes/<slug>/ahead/`) | Rules |
|---|---|---|
| Theme icon | `icon.json`: 3 options | Step 4 |
| Scene layout | `layout.json`: 3 sketches | Step 5, sketches only |
| Thinking icons | `thinking.json`: 8 options | Step 7 |
| Always-on art | `ambient.html`: a full draft | Step 6 and "How to draw the art" |

Give each helper: the brief (`python3 -I DESIGN status <slug>` and the notes file), the approved
colors (THEME's `variables.json`), the house rules, the option format (`python3 -I DESIGN --help`),
the starter's `overlays/ambient.html` comments for the art helper, and these limits: write only its
one file in `ahead/`, never edit THEME, never run `round`, `approve` or `apply` (only you do, so
the notes file has one writer).

When you reach each step, use its file: check it, fix anything that breaks the rules, and run
`round` with it (for the art, copy the draft to `overlays/ambient.html`). If a helper is not done
yet, wait for it; if it failed, draw that part yourself. If the person changes colors or the brief
before a draft is used, redraw it or fix its colors. The idle scene is not drawn ahead: it follows
the layout they pick. Without helper agents, draw each part at its step as before.

## How to draw the art (SVG code)

Read the comments at the top of the starter's `overlays/scene.html` and `overlays/ambient.html`. They
explain the layout. Keep everything those files already do:
the `theme:state` listener (dark/light and Reduce motion), the hidden-tab pause, the 44 px gap under the
top bar, and the animation clock script at the end (do not edit or remove it).

- **Idle scene** (`overlays/scene.html`, shown full screen after the person is idle):
  - Redraw the backdrop inside `#cs-art` (viewBox 384 x 216, bottom edge = bottom of the window).
    Give each layer a dark fill (`cs-dk`) and a light fill (`cs-lt`).
  - It builds up over 10 to 40 s with one-shot fades (`cs-in` with `--d` delays), then rests.
  - **At most about 3 moving things**, and the ghost's bob counts as one. Each mover is its own small
    `<svg class="cs-p ...">`, placed with `--x --y --w --h` in the same 384 x 216 units.
  - The ghost with its prop is in the scene, in the right two-thirds.
  - The first frame with Reduce motion is the finished still picture, and it must read as the theme.
- **Always-on art** (`overlays/ambient.html`, behind the chat all the time): faint (opacity about
  .06 to .35), detail only at the edges, the middle empty. At most 1 or 2 slow movers. It must look
  right on the dark and on the light page (`body.light`).

How to keep a scene light on the computer (the gallery measured these):
- No moving parts inside the big backdrop `<svg>`; a mover there redraws the whole screen.
- Move with `transform` and `opacity` only. Never animate `filter`, `clip-path`, `background-position`,
  sizes or positions on a loop. Twinkle with opacity, not scale.
- No masks, filters, blur or blend modes on anything that moves.
- Fade big layers in once, then stop. No full-screen rain, snow or star fields that move.
- No lines across the top bar. A still scene is free; motion is optional.
- **Nothing but wide backdrops in the left 120 px.** Kiro Crew's menu rail covers it. In the idle
  scene, keep small parts at `--x` 100 or more.

## When you are fixing a theme for crew-themes-share

If `crew-themes-share` sent you here with a failed check, fix only what failed, run the checks and take
a new preview (step 8), have it installed again (step 9), and hand back to `crew-themes-share`. Skip
the cards unless the fix changes how the theme looks; then show that one step's card.
