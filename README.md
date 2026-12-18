# Crew Themes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshot-home-dark.png">
  <img src="assets/screenshot-home-light.png" alt="The Crew Themes Home page in Kiro Crew: the theme in use, the Theme Calendar card, New and Recently used themes, and the collections on shelves, with the list of collections on the left">
</picture>

**Browse, try and make Kiro Crew themes, right inside the dashboard.**

Crew Themes is an app for [Kiro Crew](https://github.com/kirodotdev/KiroCrew),
the open-source personal AI agent.

## What it is

Crew Themes adds a **Crew Themes** page to Kiro Crew. It shows hundreds of
themes in collections, plays each theme's real idle scene before you install it,
and lets you try one for a minute. You can remix any theme's colors and fonts,
or make a brand-new theme with your agent, one part at a time. A Theme Calendar
can suggest themes for holidays and days of the week, and a chip under the chat
box switches themes without leaving the chat.

**Get started:** install it from GitHub (see [Install](#install)), trust it when
Kiro Crew asks, and open **Crew Themes** in the sidebar.

## The problem it solves

Kiro Crew can wear a theme, but finding one means hunting for theme folders,
copying them into place and switching by hand, with no way to see a theme
before it is on your screen.

Crew Themes puts the whole catalog in the dashboard. You see every theme, dark
and light, with its scene and art, before you choose. Installing and switching
is one button, and going back is one more.

## Top 3 use cases

### 1. Make a theme

You have an idea, like a theme for your hobby or your team. Press **Make your
own theme**, give it a name and describe it. Your agent builds it with you in a
chat, one card at a time: colors, fonts, theme icon, idle scene, always-on art
and Thinking icons. Each card shows a few options in dark and light. You pick,
tweak or ask for new ones. It takes about 20 to 40 minutes.

![A colors card in a Kiro Crew chat: several color options for a new theme, each shown in dark and light, with readability checks](assets/screenshot-make-light.png)

### 2. Remix a theme

You like a theme but want other colors or a different font. Open it and press
**Remix**. Start from an idea (Warmer, Softer, Bolder and more), then fine-tune
the colors and fonts with a live preview beside you; readability checks tell
you when text gets hard to read. **Save and use** puts it in use and keeps it
in **Library → My Remixes**.

![The Remix page: colors and ideas on the left, a live preview of the remixed theme in dark and light on the right](assets/screenshot-remix-light.png)

### 3. Schedule themes with the Theme Calendar

Pick a theme for each day of the week, for holidays and festivals, or for your
own dates, like a birthday or a trip. On the day, Crew Themes asks if you want
to switch; it never switches by itself. One press and the theme is in use.

![The Theme Calendar: a theme for each weekday, a list of dates and festivals, and a card asking whether to switch to today's holiday theme](assets/screenshot-calendar-light.png)

## Watch it

![A short walkthrough: making a theme with your agent, remixing High Tide, and adding a Theme Calendar rule, then switching to the holiday theme](assets/walkthrough.gif)

[Watch the walkthrough as a video (MP4 with music, 54 s)](assets/walkthrough.mp4)

<sub>Recorded from the app's real interface with made-up sample data. No AI model ran; the chat card is a still. The music was made for this video.</sub>

## Install

**From GitHub**, today:

1. On the Kiro Crew computer, run:
   ```bash
   kirocrew app install https://github.com/robsable/crew-themes-app
   ```
2. In Kiro Crew, open **Apps → Library** and choose **Enable** on **Crew Themes**.
3. Kiro Crew asks **Trust "Crew Themes" to run its own code?** Crew Themes has
   a small Python backend that downloads the theme catalog and installs themes.
   Trusting it gives that program the same access Kiro Crew has, as the dialog
   says. If you are happy with that, choose **Trust this app**. You can take it
   back later in **Settings → Security → Third-party apps**.
4. **Crew Themes** now appears under **Apps** in the sidebar.

**From the Kiro Crew App Store**, once it is listed there: open **Apps →
Discover**, search for **Crew Themes** and choose **Install**, then trust and
enable it as above.

`kirocrew app enable crew-themes` is refused with `app_execution_denied` until
the app is trusted, because there is no command-line trust step. Enable it from
**Apps → Library** instead. Or turn on **Trust every third-party app**
(`agent.apps_allow_third_party`) under **Settings → Security → Third-party apps**.

What you need: Kiro Crew 0.14.0 or later on a Mac or Linux computer, and a
system **git** (on a Mac, the one from the Command Line Tools:
`xcode-select --install`). No account or
key is needed. **Make your own theme** also needs `uv` and Chromium for
Playwright, which you install once:

```bash
uvx --with playwright playwright install chromium
```

## First run

Open **Crew Themes** from the sidebar. The first time, it downloads the themes
from [crew-themes-catalog](https://github.com/robsable/crew-themes-catalog);
that takes a few seconds. Home then shows **Pick 3 themes to start**: choose
any themes you like and install them in one go, or choose **Skip**.

## How to use it

1. **Browse.** Home shows the theme in use, new and recent themes, and every
   collection on shelves. The list on the left has every collection; **Hide
   list** gives the page more room. The search box at the top finds a theme by
   name.
2. **Look before you install.** Open a theme to see its scene, art and colors
   in dark and light. **Try it** uses it for a minute. **Install** adds it;
   **Install and use** adds it and switches to it.
3. **Remix.** Press **Remix** on any theme, including the themes that come with
   Kiro Crew (**Library → Built-in**).
4. **Make your own.** Press **Make your own theme**. It opens a chat where your
   agent builds the theme with you (the `crew-themes-make` skill).
5. **Library.** **My Themes**, **My Remixes**, **Installed**, **Imported**,
   **Built-in** and **Favorites**. Here you update, use or remove themes, and
   **Export .zip** or **Import .zip** any theme.
6. **Theme Calendar.** Open **Calendar** and choose **+ Add a rule** to give a
   holiday, a date or a day of the week its own theme. On that day it asks
   before it switches; it never switches on its own.
7. **Theme chip.** The chip under the chat box switches to a favorite, a recent
   theme or any installed theme without leaving the chat.
8. **Settings.** Choose when idle scenes appear (10 seconds to 16 minutes, or
   off).

## Settings & data

- **Where your data lives:** in the app's folder,
  `~/.kiro/crew/apps/crew-themes/data/`: the downloaded catalog, your history,
  favorites, remixes, themes you made and your Theme Calendar. Installed themes
  go into Kiro Crew's own theme list.
- **What leaves your computer:** Crew Themes downloads the catalog from GitHub
  when you enable it. After that it checks for new themes when Kiro Crew starts
  or you open the page, once the copy is more than 6 hours old. It sends nothing
  about you. **Make your own theme** runs in a Kiro Crew chat, so it uses your
  agent and its model like any other chat.
- **Turn it off:** **Apps → Library**, open the **⋯** menu on Crew Themes,
  choose **Disable**.
- **Remove it:** the same menu, **Uninstall**. Themes you installed stay in Kiro
  Crew. To remove them too, do it first in **Library → Installed** (the **✕** on
  each theme). The data folder above (about 140 MB with the downloaded themes)
  stays after you uninstall; delete it by hand if you want the space back.

## Troubleshooting / FAQ

**It says `app_execution_denied`.**
Crew Themes is not trusted yet. Enable it from **Apps → Library** and choose
**Trust this app**.

**The themes do not load.**
Crew Themes needs a system **git** (in `/usr/bin` or the like; one only on your
`PATH` is not used) and a connection to GitHub. Check both, then press
**Try again** on the message at the top of the page.

**Make your own theme stops at the pictures.**
It needs `uv` and Chromium for Playwright. Run
`uvx --with playwright playwright install chromium` once, then ask your agent
to carry on.

**A theme I installed does not show in Kiro Crew's theme list.**
Reload the dashboard page. Kiro Crew reads its theme list when the page opens.

**Will the Theme Calendar change my theme by itself?**
No. On a day with a rule it asks first, with **Not today** and **Skip it this
year** beside the switch button.

**Can I add my own theme sources?**
Yes, with an add-on: another app named `crew-themes-<something>` that answers
`GET /api/apps/<name>/addon`. Crew Themes finds it by itself. See
`backend/addon.py` for the fields.

## Development

The app has two parts: `backend/`, the Python route hooks Kiro Crew runs inside
its gateway, and `ui/`, the page. The UI is plain ES modules with no build step:
`app.json` points `ui.entry` at `ui/index.mjs`, and the dashboard loads it as it
is. There is no `ui/dist/` bundle and no `npm install`. The `crew-themes-make`
skill is in `skills/`.

### Install from a clone

```bash
git clone https://github.com/robsable/crew-themes-app
kirocrew app install ./crew-themes-app
```

Then enable and trust it from **Apps → Library**, as in [Install](#install).
`kirocrew app disable crew-themes` turns it off;
`kirocrew app uninstall crew-themes` removes it.

## License

Code: Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Each
theme carries its own `LICENSE.txt`: fonts are under the SIL Open Font License
1.1, and the theme art and CSS are Apache 2.0.
