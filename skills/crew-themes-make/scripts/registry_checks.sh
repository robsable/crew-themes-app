#!/usr/bin/env bash
# Run a theme registry's own checks on one theme folder, from a fresh clone.
#
#     bash registry_checks.sh [--keep-report] <theme folder>
#     bash registry_checks.sh --start <theme folder>     # start the browser checks in the background
#
# Which registry: the "checks" part of ~/.kiro/crew/apps/crew-themes/data/addon.json, which an add-on
# app supplies ({"repo", "branch", "module", "browser", "signIn"}). With none (the public edition) there
# is no registry: the script prints one skipped row and exits 0.
#
# 1. Clones the registry (depth 1) into ~/.cache/crew-themes/registry, removing any older clone first,
#    so the theme is checked by the exact code that gates a review.
# 2. Static checks: PYTHONPATH=src python3 -m <module> --json <theme folder>
#    (Kiro Crew's own Python is used when found, since the checks import Kiro Crew's validator).
# 3. Browser checks (left edge and power): uvx --with playwright python -I <browser> <theme folder>
#    This writes <theme folder>/check-report.json. Without --keep-report the report is removed again,
#    because Kiro Crew refuses to install a folder with a file it does not know. The share skill keeps it.
#
# Prints the static results as JSON and the browser check output. Exits 1 if any check fails.
#
# While a theme is being made (no --keep-report):
# - the three checks about files the share skill writes later (community_json, kind, check_report)
#   are marked "skipped" instead of failing, so they never show up as errors;
# - the browser checks run with --quick (no 45 s wait for the idle scene to settle).
#
# --start copies the theme to made-notes/<slug>/bg-check/ with its own registry clone and runs the
# browser checks there in the background, so nothing is written into the theme folder. A later plain
# run uses that result when the copy's overlays and theme.json still match the theme.
set -u
KEEP=0
START=0
if [ "${1:-}" = "--keep-report" ]; then KEEP=1; shift; fi
if [ "${1:-}" = "--start" ]; then START=1; shift; fi
THEME="${1:?usage: registry_checks.sh [--keep-report | --start] <theme folder>}"
THEME="$(cd "$THEME" && pwd)" || exit 2
[ -f "$THEME/theme.json" ] || { echo "not a theme folder (no theme.json): $THEME" >&2; exit 2; }
SLUG="$(basename "$THEME")"
CFG="$HOME/.kiro/crew/apps/crew-themes/data/addon.json"
cfg() {
  python3 -I -c 'import json, sys
try:
    c = json.load(open(sys.argv[1])).get("checks") or {}
except Exception:
    c = {}
print(c.get(sys.argv[2], ""))' "$CFG" "$1"
}
REPO="$(cfg repo)"; BRANCH="$(cfg branch)"; MODULE="$(cfg module)"; BROWSER="$(cfg browser)"; SIGNIN="$(cfg signIn)"
if [ -z "$REPO" ] || [ -z "$MODULE" ]; then
  echo '[{"check": "registry", "ok": true, "skipped": true, "note": "no registry checks in this edition"}]'
  exit 0
fi
GIT="git -c protocol.ext.allow=never"
BG="$HOME/.kiro/crew/apps/crew-themes/data/made-notes/$SLUG/bg-check"

# The files the browser checks read. A background result counts only while these still match.
same_art() {  # $1 = copy of the theme
  diff -rq "$THEME/theme.json" "$1/theme.json" >/dev/null 2>&1 || return 1
  if [ -d "$THEME/overlays" ] || [ -d "$1/overlays" ]; then
    diff -rq "$THEME/overlays" "$1/overlays" >/dev/null 2>&1 || return 1
  fi
}

if [ -z "$BROWSER" ] && [ "$START" = 1 ]; then echo "no browser checks in this edition"; exit 0; fi
if [ "$START" = 1 ]; then
  rm -rf "$BG"
  mkdir -p "$BG"
  if ! $GIT clone -q --depth 1 --branch "${BRANCH:-mainline}" "$REPO" "$BG/registry"; then
    echo "Could not clone the registry. ${SIGNIN:-Check your sign-in and try again.}" >&2
    rm -rf "$BG"
    exit 2
  fi
  cp -R "$THEME" "$BG/$SLUG"
  rm -f "$BG/$SLUG/check-report.json"
  # setsid + nohup: the run outlives this shell and the agent's turn.
  ( cd "$BG/registry" && setsid nohup bash -c \
      'uvx --with playwright python -I "$3" --quick "$1" > "$2/log" 2>&1; echo $? > "$2/rc.tmp"; mv "$2/rc.tmp" "$2/rc"' \
      _ "$BG/$SLUG" "$BG" "$BROWSER" < /dev/null > /dev/null 2>&1 & echo $! > "$BG/pid" )
  echo "browser checks started in the background ($BG). The review run picks up the result."
  exit 0
fi

CLONE="$HOME/.cache/crew-themes/registry"
rm -rf "$CLONE"
mkdir -p "$(dirname "$CLONE")"
if ! $GIT clone -q --depth 1 --branch "${BRANCH:-mainline}" "$REPO" "$CLONE"; then
  echo "Could not clone the registry. ${SIGNIN:-Check your sign-in and try again.}" >&2
  exit 2
fi

PY="$(ls -d "$HOME"/.local/state/kirocrew*/runtime/*/bin/python3 2>/dev/null | sort -V | tail -1)"
[ -x "${PY:-}" ] || PY=python3

fail=0
echo "== Static checks (registry $(git -C "$CLONE" rev-parse --short HEAD))"
if [ "$KEEP" = 1 ]; then
  (cd "$CLONE" && PYTHONPATH=src "$PY" -m "$MODULE" --json "$THEME") || fail=1
else
  OUT="$(cd "$CLONE" && PYTHONPATH=src "$PY" -m "$MODULE" --json "$THEME")"
  printf '%s' "$OUT" | python3 -I -c '
import json, sys
LATER = {"community_json", "kind", "check_report"}   # written by the share skill, not while making
rows = json.load(sys.stdin)
for r in rows:
    if r.get("check") in LATER and not r.get("ok"):
        r.update(ok=True, skipped=True, note="skipped while making: the share skill writes this file", fix="")
print(json.dumps(rows, indent=2))
sys.exit(0 if all(r.get("ok") for r in rows) else 1)' || fail=1
fi

echo "== Browser checks (left edge, power)"
used_bg=0
if [ "$KEEP" = 0 ] && [ -d "$BG/$SLUG" ] && same_art "$BG/$SLUG"; then
  # Wait (up to 4 minutes) for the background run, as long as it is still alive.
  for _ in $(seq 240); do
    [ -f "$BG/rc" ] && break
    if [ -f "$BG/pid" ] && ! ps -p "$(cat "$BG/pid")" >/dev/null 2>&1 && [ ! -f "$BG/rc" ]; then
      sleep 1; [ -f "$BG/rc" ] || break
    fi
    sleep 1
  done
  if [ -f "$BG/rc" ]; then
    echo "(started in the background earlier; the overlays have not changed since)"
    cat "$BG/log"
    [ "$(cat "$BG/rc")" = 0 ] || fail=1
    used_bg=1
  fi
fi
if [ "$used_bg" = 0 ] && [ -n "$BROWSER" ]; then
  if [ "$KEEP" = 1 ]; then
    (cd "$CLONE" && uvx --with playwright python -I "$BROWSER" "$THEME") || fail=1
  else
    (cd "$CLONE" && uvx --with playwright python -I "$BROWSER" --quick "$THEME") || fail=1
  fi
fi

if [ "$KEEP" = 0 ]; then rm -f "$THEME/check-report.json"; fi
exit "$fail"
