#!/usr/bin/env python3
"""Check a theme folder with Kiro Crew's own validator, and confirm an install worked.

    python3 -I install_check.py check <theme folder>       # before the install: would Kiro Crew take it?
    python3 -I install_check.py installed <theme folder>   # after the install: is it installed, unchanged?

`check` runs `_validate_theme_dir(folder, installing=True)` from kiro_crew.dashboard.theme_validate,
the same check the install runs. It needs Kiro Crew's own Python: run this with any python3 and,
when kiro_crew cannot be imported, it starts itself again with the newest Kiro Crew runtime it finds
(~/.local/state/kirocrew*/runtime/<version>/bin/python3).

`installed` compares the folder with ~/.kiro/crew/themes/<slug>/, where Kiro Crew keeps installed
themes. It passes when every file installed is the same as in the folder. LICENSE files are not
copied by an install (nor a registry copy's community.json and check-report.json), and the Crew Themes app may change when an idle scene starts (an overlay's
"trigger" in theme.json), so those differences are allowed, and so is a newer branding/preview.png.

The install itself is done by the person, not by this script: Kiro Crew lets only its owner install a
theme. See SKILL.md (Settings -> Display -> Install Theme). Prints one JSON line; exits 1 on a failure.
"""
import glob
import hashlib
import json
import os
import sys
from pathlib import Path

LICENSES = {"LICENSE", "LICENSE.md", "LICENSE.txt"}
NOT_INSTALLED = LICENSES | {"community.json", "check-report.json"}   # the last two: registry files, never installed


def _kiro_python():
    pats = ["~/.local/state/kirocrew*/runtime/*/bin/python3", "~/.toolbox/tools/kirocrew/*/bin/python3"]
    found = [p for pat in pats for p in glob.glob(os.path.expanduser(pat)) if os.access(p, os.X_OK)]
    key = lambda p: [int(x) if x.isdigit() else 0 for x in Path(p).parent.parent.name.split(".")]
    return max(found, key=key) if found else None


def check(folder):
    try:
        from kiro_crew.dashboard.theme_validate import _validate_theme_dir
    except ImportError:
        py = _kiro_python()
        if not py or os.environ.get("_CREW_THEMES_REEXEC"):
            return {"ok": False, "error": "Kiro Crew's Python was not found, so the folder could not be checked. "
                                         "Install it from Settings -> Display -> Install Theme: the install runs the same check."}
        os.environ["_CREW_THEMES_REEXEC"] = "1"
        os.execv(py, [py, "-I", os.path.abspath(__file__), "check", str(folder)])
    summary, err = _validate_theme_dir(folder, installing=True)
    return {"ok": not err, "slug": (summary or {}).get("slug"), "level": (summary or {}).get("level"), "error": err}


def files(root):
    return {p.relative_to(root).as_posix(): p for p in sorted(root.rglob("*"))
            if p.is_file() and not any(x.startswith(".") for x in p.relative_to(root).parts)}


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def same_manifest(a_path, b_path):
    """theme.json alike apart from what the app's idle setting changes: overlay triggers, or the idle
    scene left out (setting "Off")."""
    a, b = (json.loads(p.read_text(encoding="utf-8")) for p in (a_path, b_path))
    oa = {o.get("id"): {k: v for k, v in o.items() if k != "trigger"} for o in a.pop("overlays", None) or []}
    ob = {o.get("id"): {k: v for k, v in o.items() if k != "trigger"} for o in b.pop("overlays", None) or []}
    return a == b and all(oa.get(i) == o for i, o in ob.items())


def installed(folder):
    m = json.loads((folder / "theme.json").read_text(encoding="utf-8"))
    slug = m.get("slug", "")
    inst = Path.home() / ".kiro" / "crew" / "themes" / slug
    if not slug or not (inst / "theme.json").is_file():
        return {"ok": False, "slug": slug, "error": f"not installed: {inst} has no theme.json"}
    src, dst = files(folder), files(inst)
    missing = sorted(k for k in src if k not in dst and k not in NOT_INSTALLED)
    # A remix ships only what it changes; the install adds its base's scenes, art and icons.
    remix = isinstance(json.loads(src["theme.json"].read_text(encoding="utf-8")).get("basedOn"), dict)
    extra = [] if remix else sorted(k for k in dst if k not in src)
    # branding/preview.png may be newer than the installed one (share takes a fresh picture); it is only the picker image
    changed = sorted(k for k in src if k in dst and k not in ("theme.json", "branding/preview.png") and sha(src[k]) != sha(dst[k]))
    if not same_manifest(src["theme.json"], dst["theme.json"]):
        changed.insert(0, "theme.json")
    ok = not (missing or extra or changed)
    return {"ok": ok, "slug": slug, "path": str(inst), "missing": missing, "extra": extra, "changed": changed,
            "error": None if ok else "the installed copy is not the same as the folder: install the folder again"}


def main(argv):
    if len(argv) != 2 or argv[0] not in ("check", "installed"):
        sys.exit(__doc__)
    folder = Path(argv[1]).expanduser().resolve()
    if not (folder / "theme.json").is_file():
        sys.exit(f"not a theme folder (no theme.json): {folder}")
    out = check(folder) if argv[0] == "check" else installed(folder)
    print(json.dumps(out))
    return 0 if out["ok"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
