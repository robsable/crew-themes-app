# Crew Themes

A [Kiro Crew](https://github.com/kirodotdev/KiroCrew) app for themes: browse, try and install them
from inside the dashboard, make your own with your agent, or remix any theme's colors and fonts.

## Install

```sh
kirocrew app install https://github.com/robsable/crew-themes-app
```

Crew Themes has a Python backend, so Kiro Crew runs it only once you trust the app. When you enable it
from the App Store, say yes to trusting Crew Themes. Or turn on **Settings → Security → Third-party apps →
Trust every third-party app** (`agent.apps_allow_third_party`). Until then you see `app_execution_denied`.

Then open **Crew Themes** in the dashboard. The themes load from
[crew-themes-catalog](https://github.com/robsable/crew-themes-catalog) the first time; nothing else to set up.

Make your own theme also needs `uv` and Chromium for Playwright:

```sh
uvx --with playwright playwright install chromium
```

## What it does

- **Home and Browse**: the theme in use, new and recent themes, and every collection on shelves.
- **Theme page**: watch the real idle scene and always-on art, dark or light, before you install.
- **Try it**: use a theme for a minute, then keep it or go back.
- **Remix**: new colors and fonts on any theme, with contrast checks.
- **Make your own theme**: your agent builds it with you, one part at a time (the `crew-themes-make` skill).
- **Library**: My Themes, My Remixes, Installed, Imported, Favorites. Export and import any theme as a .zip.
- **Theme Calendar**: offers a festival theme on its day; it always asks first.
- **Theme chip** under the chat box: switch themes without leaving the chat.

## Add-ons

Another app can add theme sources, a Community and a share target. Name it `crew-themes-<something>`
and have it answer `GET /api/apps/<name>/addon`; Crew Themes finds it by itself. See `backend/addon.py`
for the fields. With no add-on, the app
reads the public catalog and has no Community or Share.

## Development

The UI is plain ES modules with no build step: `app.json` points `ui.entry` at `ui/index.mjs`, and the
dashboard loads it as it is. There is no `ui/dist/` bundle and no `npm install`.

## License

Code: Apache License 2.0 (see LICENSE). Each theme carries its own `LICENSE.txt`: fonts are under the
SIL Open Font License 1.1, and the theme art and CSS are Apache 2.0.
