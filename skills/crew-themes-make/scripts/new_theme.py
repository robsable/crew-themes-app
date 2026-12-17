#!/usr/bin/env python3
"""Start a new theme from the Crew Themes starter pack.

    python3 -I new_theme.py <new theme folder> --name "Harbor Dusk" [--slug harbor-dusk]
                            [--bot "HARBOR CREW"] [--emoji "🌊"]

Copies ../starter/ to the new folder (which must not exist yet, or be empty) and gives it the
new name and slug everywhere the starter's own name appears: theme.json (slug, name, branding
name, emoji), the light-mode prefix in styles/overrides.css (custom-<slug>-light), readme.md
and the comments in overlays/. The slug defaults to the name in lower case with dashes.
The old branding/preview.png is left out: take a fresh one with render_preview.py.
Prints the new folder's path.
"""
import argparse
import json
import re
import shutil
import sys
from pathlib import Path

STARTER = Path(__file__).resolve().parent.parent / "starter"
OLD_SLUG, OLD_NAME, OLD_BOT = "crew-starter", "Crew Starter", "STARTER CREW"
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")   # the same rule as the Crew Themes app
TEXT = (".json", ".css", ".md", ".html", ".svg")


def slugify(name):
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", name.lower())).strip("-")[:40].strip("-")


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder")
    ap.add_argument("--name", required=True)
    ap.add_argument("--slug")
    ap.add_argument("--bot", help="the name in the top bar, e.g. HARBOR CREW (at most 48 characters)")
    ap.add_argument("--emoji")
    a = ap.parse_args(argv)
    name = a.name.strip()
    slug = a.slug or slugify(name)
    if not name or len(name) > 60:
        sys.exit("give a name of 1 to 60 characters")
    if not SLUG.fullmatch(slug) or len(slug) > 40:
        sys.exit(f"slug {slug!r} must be lower-case letters, digits and single dashes, at most 40 characters")
    bot = (a.bot or f"{name.upper()} CREW").strip()[:48]
    dest = Path(a.folder).expanduser().resolve()
    if dest.exists() and any(dest.iterdir()):
        sys.exit(f"{dest} already exists and is not empty; pick a new folder")
    if dest.exists():
        dest.rmdir()
    shutil.copytree(STARTER, dest, ignore=shutil.ignore_patterns("preview.png", ".*"))

    for f in sorted(p for p in dest.rglob("*") if p.is_file() and p.suffix in TEXT):
        t = f.read_text(encoding="utf-8")
        n = t.replace(OLD_SLUG, slug).replace(OLD_NAME, name).replace(OLD_BOT, bot)
        if n != t:
            f.write_text(n, encoding="utf-8")
    m = json.loads((dest / "theme.json").read_text(encoding="utf-8"))
    m.update(slug=slug, name=name, version="1.0.0")
    m.setdefault("branding", {})["botName"] = bot
    if a.emoji:
        m["emoji"] = a.emoji
    (dest / "theme.json").write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(dest)


if __name__ == "__main__":
    main(sys.argv[1:])
