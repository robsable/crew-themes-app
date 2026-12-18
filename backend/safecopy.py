"""Copy theme folders without following links.

Kiro Crew's theme installer refuses a theme that holds a link. A copy that follows links
would hand the installer the file a link points to instead, and its check would never see
the link. So every theme copy here leaves links out: a link, and anything reached through
one, is skipped (the same rule the public export uses).
"""

from __future__ import annotations

import fnmatch
import os
import shutil
from pathlib import Path
from typing import Iterable


def linked(path: Path, root: Path) -> bool:
    """True when *path*, or any folder between *root* and it, is a link (or it is not under *root*)."""
    try:
        rel = path.relative_to(root)
    except ValueError:
        return True
    cur = root
    if cur.is_symlink():
        return True
    for part in rel.parts:
        cur = cur / part
        if cur.is_symlink():
            return True
    return False


def copy_tree(src: Path, dst: Path, skip: Iterable[str] = ()) -> None:
    """Copy the folder *src* to *dst*, leaving out links and names matching *skip* patterns."""
    if src.is_symlink() or not src.is_dir():
        raise ValueError(f"{src.name}: not a plain folder")
    pats = tuple(skip)

    def ignore(folder: str, names: list[str]) -> set[str]:
        return {n for n in names if os.path.islink(os.path.join(folder, n)) or any(fnmatch.fnmatch(n, p) for p in pats)}

    shutil.copytree(src, dst, symlinks=True, ignore=ignore)


def copy_file(src: Path, dst: Path, root: Path) -> bool:
    """Copy one file from inside the theme folder *root*; False (nothing copied) if a link is on the way."""
    if linked(src, root) or not src.is_file():
        return False
    shutil.copy2(src, dst, follow_symlinks=False)
    return True
