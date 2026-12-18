"""HTTP routes for Crew Themes, served in-process by the gateway at ``/api/apps/crew-themes/``.

Exposure: these routes ride the gateway's own listener and its dashboard auth; they add
no listener of their own. Every route except /health also calls ``ctx.require_owner``,
and a host without that gate is refused (fail closed).

Files are served only by theme slug (looked up in the index), never by a request path.
The install itself is done by the page through the gateway's own /api/themes/install,
with the folder path /prepare returned, so the gateway's validator checks every theme.
When Settings sets an idle-scene delay, that path is a copy in the app's data folder with
the overlay trigger rewritten (see settings.py); installed themes are never edited in place.
"""

from __future__ import annotations

import asyncio
import json
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from aiohttp import web

from . import addon, builtins, community, gallery, history, made, remix, settings, sharecheck, themecal

try:  # pragma: no cover - import shape depends on the installed gateway
    from kiro_crew.apps.route_registry import AppRoute
except ImportError:  # pragma: no cover
    @dataclass
    class AppRoute:  # type: ignore[no-redef]
        method: str
        path: str
        handler: Any

VERSION = "1.2.0"
MAX_BODY = 16 * 1024
MAX_SLUGS = 64
ADDON_MAX = 128 * 1024
COLLECTIONS = Path(__file__).resolve().parent.parent / "collections.json"
SHELVES = Path(__file__).resolve().parent.parent / "shelves.json"   # Home shelves and newest collections, as on the website
_ctx: Any = None


def _err(message: str, code: str, status: int) -> web.Response:
    return web.json_response({"error": message, "code": code}, status=status)


async def _owner(ctx: Any, request: web.Request, op: str) -> web.Response | None:
    gate = getattr(ctx or _ctx, "require_owner", None)
    if gate is None:
        return _err("This Kiro Crew build has no owner check; Crew Themes refuses to serve.", "no_owner_gate", 403)
    return await gate(request, op)


def _collections() -> list[dict[str, Any]]:
    # An add-on with its own themes source brings its own collection list (it may hold more).
    if (a := addon.load().get("collections")) is not None:
        return a
    try:
        return json.loads(COLLECTIONS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def _shelves() -> dict[str, Any]:
    if (a := addon.load().get("shelves")) is not None:
        return {"shelves": list(a.get("shelves") or []), "newest": list(a.get("newest") or []), "featured": list(a.get("featured") or [])}
    try:
        d = json.loads(SHELVES.read_text(encoding="utf-8"))
        return {"shelves": list(d.get("shelves") or []), "newest": list(d.get("newest") or []),
                "featured": list(d.get("featured") or [])}
    except (OSError, ValueError, AttributeError):
        return {"shelves": [], "newest": [], "featured": []}


def _catalog() -> dict[str, Any]:
    packs = gallery.packs()
    info = gallery.details()
    order = {c["title"]: (i, c.get("blurb", "")) for i, c in enumerate(_collections())}
    folder = {c["title"]: c.get("folder", "") for c in _collections()}
    # "internal": a collection for restricted use (only an add-on lists one); the page marks it with a lock badge.
    internal = {c["title"] for c in _collections() if c.get("internal") is True}
    # A collection is matched by its folder (themes/<folder>/<slug>), not by the label in the gallery's index,
    # so a renamed label (Builders and Machines -> Makers) still lands on its shelf whichever side is newer.
    by_folder = {c.get("folder", ""): c["title"] for c in _collections() if c.get("folder")}
    groups: dict[str, list[dict[str, Any]]] = {}
    for p in packs:
        parts = ((p.get("source") or {}).get("subdirectory", "")).split("/")
        title = by_folder.get(parts[1]) if len(parts) == 3 and parts[0] == "themes" else None
        groups.setdefault(title or p.get("group") or "Other", []).append({
            "slug": p["slug"], "name": p.get("name", p["slug"]), "version": p.get("version", ""),
            "tags": p.get("tags", []), "palette": p.get("palette", {}), "overlays": gallery.has_overlays(p),
            **info.get(p["slug"], {}),
        })
    names = sorted(groups, key=lambda g: (order.get(g, (999, ""))[0], g))
    sh = _shelves()
    newest = [g for g in sh["newest"] if g in groups]
    # Home shelves: only collections the gallery has; any collection on no shelf goes on a last "More" shelf.
    shelves = [{"title": s.get("title", ""), "collections": [g for g in s.get("collections", []) if g in groups]} for s in sh["shelves"]]
    shelves = [s for s in shelves if s["collections"]]
    placed = {g for s in shelves for g in s["collections"]}
    if rest := [g for g in names if g not in placed]:
        shelves.append({"title": "More", "collections": rest})
    # Every list (the Browse tree, prev/next, Home) follows the shelf order, as the Themes site does.
    names = [g for s in shelves for g in s["collections"]]
    cols = [{"title": g, "id": folder.get(g, ""), "blurb": order.get(g, (0, ""))[1],
             "internal": g in internal, "new": g in newest, "themes": groups[g]} for g in names]
    # Community: themes and remixes people shared (only with an add-on that names a registry). It is not on a shelf;
    # Home shows it as its own section and the Browse list puts it last. A remix of an internal gallery
    # theme is internal too.
    internal_slugs = {t["slug"] for c in cols if c["internal"] for t in c["themes"]}
    shared = community.packs()
    for t in shared:
        if t["community"].get("basedOn", {}).get("slug") in internal_slugs:
            t["community"]["internal"] = True
    if shared:
        cm = addon.community() or {}
        cols.append({"title": cm.get("name") or "Community", "id": "community", "blurb": cm.get("blurb") or "Made and shared by Kiro Crew users",
                     "internal": False, "new": False, "themes": shared})
    return {"collections": cols,
            "shelves": shelves, "newest": newest, "featured": [g for g in sh["featured"] if g in groups]}


async def handle_health(request: web.Request, ctx=None) -> web.Response:
    return web.json_response({"ok": True, "version": VERSION})


async def handle_status(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "status")) is not None:
        return deny
    # Opening the page is what keeps the copy fresh: no button to press.
    await asyncio.to_thread(gallery.sync_if_needed)
    return web.json_response(await asyncio.to_thread(gallery.status))


async def handle_addon(request: web.Request, ctx=None) -> web.Response:
    """Which parts are on (Community, Share) and the words and links that go with them."""
    if (deny := await _owner(ctx, request, "addon")) is not None:
        return deny
    return web.json_response(await asyncio.to_thread(addon.view))


async def handle_addon_set(request: web.Request, ctx=None) -> web.Response:
    """The page hands over what the add-on app answered ({} when there is none). A new themes source
    starts a fresh download from it."""
    if (deny := await _owner(ctx, request, "addon_set")) is not None:
        return deny
    raw = await request.content.read(ADDON_MAX + 1)
    if len(raw) > ADDON_MAX:
        return _err("request body too large", "too_large", 413)
    try:
        body = json.loads(raw or b"{}")
    except ValueError:
        return _err("body must be JSON", "bad_json", 400)
    _, moved = await asyncio.to_thread(addon.save, body)
    if moved:
        await asyncio.to_thread(gallery.start_sync)
    return web.json_response(await asyncio.to_thread(addon.view))


def _no_share() -> web.Response | None:
    return None if addon.share() else _err("Sharing is not set up in this edition.", "no_share", 404)


async def handle_sync(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "sync")) is not None:
        return deny
    started = gallery.start_sync()
    return web.json_response({"started": started}, status=202)


async def handle_catalog(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "catalog")) is not None:
        return deny
    return web.json_response(await asyncio.to_thread(_catalog))


async def handle_preview(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "preview")) is not None:
        return deny
    slug = request.match_info.get("slug", "")
    f = await asyncio.to_thread(gallery.preview_path, slug) or await asyncio.to_thread(community.file_path, slug, "branding/preview.png")
    mine = False
    if f is None:
        f = await asyncio.to_thread(made.file_path, slug, "branding/preview.png")
        mine = f is not None
    if f is None:
        return _err("no preview", "not_found", 404)
    # A draft's picture changes while it is being made, so the browser must not keep an old one.
    return web.FileResponse(f, headers={"Content-Type": "image/png", "Cache-Control": "no-cache" if mine else "private, max-age=3600"})


# An SVG opened on its own would run any script inside it on the gateway's origin, so
# logos go out with a CSP that allows no script, and nosniff.
SVG_HEADERS = {"Content-Type": "image/svg+xml", "Cache-Control": "private, max-age=3600",
               "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
               "X-Content-Type-Options": "nosniff"}


async def handle_logo(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "logo")) is not None:
        return deny
    slug = request.match_info.get("slug", "")
    f = await asyncio.to_thread(gallery.logo_path, slug) or await asyncio.to_thread(community.file_path, slug, "branding/logo.svg")
    mine = False
    if f is None:
        f = await asyncio.to_thread(made.file_path, slug, "branding/logo.svg")
        mine = f is not None
    if f is None:
        f = await asyncio.to_thread(remix.logo_path, slug)
    if f is None:
        return _err("no logo", "not_found", 404)
    return web.FileResponse(f, headers={**SVG_HEADERS, "Cache-Control": "no-cache"} if mine else SVG_HEADERS)


# A theme's scene is a small page with its own inline script. It goes out with a sandbox CSP, so even
# opened on its own it runs in an opaque origin with no access to the gateway, fetches nothing, and
# the page frames it with sandbox="allow-scripts" as well.
OVERLAY_HEADERS = {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, max-age=3600",
                   "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; "
                                              "style-src 'unsafe-inline'; img-src data:; font-src data:",
                   "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"}


# Added to an idle scene the theme page plays, before the scene's own scripts: the scene's animation
# clock reads performance.now(), so this runs the build-up faster (?rate=, 1 to 8; back to normal speed
# once about 45 s of scene time have passed, so the gentle loops keep their pace) and jumps to the
# finished scene on {type: "crew-themes:clock", skip: true}. The theme's own file is not changed.
HEAD_TAG = re.compile(r"<head[^>]*>", re.I)
PREVIEW_CLOCK = """<script>/* Crew Themes preview clock: added by the app, not part of the theme. */
(function(){var P=performance,real=P.now.bind(P),r0=real(),v0=r0,t0=r0,rate=1,BUILD=45000;
function virt(){return v0+(real()-r0)*rate}function set(x){v0=virt();r0=real();rate=x}
var q=+new URLSearchParams(location.search).get('rate');if(q>1)set(Math.min(8,q));
P.now=function(){if(rate!==1&&virt()-t0>=BUILD)set(1);return virt()};
addEventListener('message',function(e){var d=e.data||{};if(d.type!=='crew-themes:clock')return;
if(d.skip){var gap=BUILD-(virt()-t0);if(gap>0)v0+=gap;set(1)}});})();</script>"""


async def handle_overlay(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "overlay")) is not None:
        return deny
    kind = request.match_info.get("kind", "")
    slug = request.match_info.get("slug", "")
    f = await asyncio.to_thread(gallery.overlay_path, slug, kind)
    if f is None and kind in gallery.OVERLAYS:
        f = await asyncio.to_thread(community.file_path, slug, f"overlays/{gallery.OVERLAYS[kind]}")
        if f is not None and f.stat().st_size > gallery.MAX_OVERLAY:
            f = None
    if f is None:
        return _err("no scene", "not_found", 404)
    if kind != "scene":
        return web.FileResponse(f, headers=OVERLAY_HEADERS)
    html = (await asyncio.to_thread(f.read_text, encoding="utf-8", errors="replace"))
    m = HEAD_TAG.search(html)
    at = m.end() if m else 0
    return web.Response(body=(html[:at] + PREVIEW_CLOCK + html[at:]).encode("utf-8"), headers=OVERLAY_HEADERS)


async def handle_loader(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "loader")) is not None:
        return deny
    n = request.match_info.get("n", "")
    slug, i = request.match_info.get("slug", ""), int(n) if n.isdigit() else 0
    f = await asyncio.to_thread(gallery.loader_path, slug, i)
    if f is None and 1 <= i <= 4:
        files = await asyncio.to_thread(community.loader_files, slug)
        f = files[i - 1] if len(files) >= i and files[i - 1].stat().st_size <= 256 * 1024 else None
    if f is None:
        return _err("no icon", "not_found", 404)
    return web.FileResponse(f, headers=SVG_HEADERS)


ICONS = Path(__file__).resolve().parent.parent / "ui"


async def handle_icon(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "icon")) is not None:
        return deny
    mode = "dark" if request.query.get("mode") == "dark" else "light"
    return web.FileResponse(ICONS / f"icon-crew-themes-v3-{mode}.svg", headers=SVG_HEADERS)


def _in_use_color() -> str | None:
    """The theme color in use (``custom-<slug>`` or a built-in name), read the way GET /api/config/theme reads it."""
    try:
        from kiro_crew.config.loader_config import KiroCrewConfig
        return KiroCrewConfig.load().dashboard.theme_color or ""
    except Exception:  # noqa: BLE001 - another gateway build
        return None


def _in_use_slug() -> str:
    """The slug in use: ``<slug>`` for an installed theme, ``builtin-<id>`` for one that comes with Kiro Crew."""
    c = _in_use_color() or ""
    if c.startswith("custom-"):
        return c[7:]
    return builtins.PREFIX + c if builtins.is_key(builtins.PREFIX + c) else ""


def _in_use() -> str:
    """Name of the theme in use."""
    color = _in_use_color()
    if color is None:    # another gateway build: the chip just says "Themes"
        return ""
    if not color.startswith("custom-"):
        return builtins.name_of(color) or "Default"
    slug = color[7:]
    try:
        meta = json.loads((history._themes_dir() / slug / "theme.json").read_text(encoding="utf-8"))
        return str(meta.get("name") or slug)[:40]
    except (OSError, ValueError, AttributeError):
        return slug[:40]


async def handle_chip_status(request: web.Request, ctx=None) -> web.Response:
    # The Theme chip under the chat box: "Theme — <theme in use>". Kiro Crew asks again when a
    # chat opens, when the panel closes and after each reply.
    if (deny := await _owner(ctx, request, "chip-status")) is not None:
        return deny
    name = await asyncio.to_thread(_in_use)
    # A Theme Calendar choice waiting: the chip turns to its highlight color ("warn"), and the
    # bell rings once a day for it. Kiro Crew asks for this when a chat opens, when the panel
    # closes and after each reply, so this is also where the day's first bell goes out.
    try:
        st = await asyncio.to_thread(themecal.state, await asyncio.to_thread(_in_use_slug))
        off = st.get("offer")
    except Exception:  # noqa: BLE001 - a broken calendar file must not break the chip
        off = None
    if off:
        what = f"{off['name']} today?" if off["kind"] == "switch" else "Switch back?"
        tip = (f"Theme Calendar: {off['name']} — switch to it? Click to choose." if off["kind"] == "switch"
               else f"Theme Calendar: {off.get('name') or 'that day'} is over. Switch back? Click to choose.")
        asyncio.create_task(_bell(off))
        return web.json_response({"state": "warn", "detail": what, "tooltip": tip[:200]})
    # Kiro Crew cuts the chip text at about 140 px with "…"; the full name is in the hover tip.
    tip = f"{name}. Click to switch themes." if name else "Switch themes"
    # "none": plain text color ("ok" draws it green).
    return web.json_response({"state": "none", "detail": name, "tooltip": tip})


def _theme_name(slug: str) -> str:
    try:
        return str(json.loads((history._themes_dir() / slug / "theme.json").read_text(encoding="utf-8")).get("name") or slug)[:40]
    except (OSError, ValueError, AttributeError):
        for c in _catalog_cached().get("collections", []):
            for t in c.get("themes", []):
                if t.get("slug") == slug:
                    return str(t.get("name") or slug)[:40]
        return slug


def _catalog_cached() -> dict[str, Any]:
    try:
        return _catalog()
    except Exception:  # noqa: BLE001
        return {}


_bells_sending: set[str] = set()   # marks whose bell is on its way, so chip checks do not send twice


async def _bell(off: dict[str, Any]) -> None:
    """Once a day per choice: a bell notification with buttons that open the app and answer it.
    The day is marked as sent only after Kiro Crew took the note, so a failed send is tried
    again on the next chip check."""
    mark = ""
    try:
        mark = await asyncio.to_thread(themecal.bell_mark, off["key"])
        if not mark or mark in _bells_sending:
            mark = ""
            return
        _bells_sending.add(mark)
        ctx = _ctx
        token = await ctx.app_token() if ctx and hasattr(ctx, "app_token") else ""
        origin = ctx.gateway_origin() if ctx and hasattr(ctx, "gateway_origin") else ""
        if not token or not origin:
            return
        q = f"/apps/{gallery.APP_NAME}?cal={off['key']}&do="
        if off["kind"] == "switch":
            name = await asyncio.to_thread(_theme_name, off["theme"])
            title = f"{off['name']} {'starts today' if off.get('starts_today') else 'today'}"
            body = f"Switch to {name}? Theme Calendar asks before it changes your theme."
            actions = [{"id": "switch", "label": f"Switch to {name}"[:40], "url": q + "switch"},
                       {"id": "not-today", "label": "Not today", "url": q + "not-today"}]
        else:
            name = await asyncio.to_thread(_theme_name, off["theme"])
            title = f"{off.get('name') or 'Your calendar day'} is over"
            body = f"Switch back to {name}?"
            actions = [{"id": "back", "label": f"Back to {name}"[:40], "url": q + "back"},
                       {"id": "keep", "label": "Keep this theme", "url": q + "keep"}]
        import aiohttp  # the gateway's own client library
        async with aiohttp.ClientSession() as s:
            async with s.post(f"{origin}/api/notifications/push", timeout=aiohttp.ClientTimeout(total=10),
                              params={"token": token},   # the gateway reads an app token from ?token=
                              json={"channel": "calendar", "title": title, "body": body, "actions": actions,
                                    "url": f"/apps/{gallery.APP_NAME}",
                                    "group_key": f"calendar-{off['key']}"}) as resp:
                if 200 <= resp.status < 300:
                    await asyncio.to_thread(themecal.mark_notified, mark)
    except Exception:  # noqa: BLE001 - the bell is a nice-to-have; the chip and the app card still ask
        pass
    finally:
        _bells_sending.discard(mark)


async def handle_calendar(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "calendar")) is not None:
        return deny
    await asyncio.to_thread(themecal.note_tz, request.query.get("tz", ""))
    return web.json_response(await asyncio.to_thread(themecal.state, await asyncio.to_thread(_in_use_slug)))


async def handle_calendar_set(request: web.Request, ctx=None) -> web.Response:
    """POST {options:{enabled,install,everyday}} | {rule:{...}} | {delete:id} | {answer:{key,what,theme,from,name}}."""
    if (deny := await _owner(ctx, request, "calendar.set")) is not None:
        return deny
    await asyncio.to_thread(themecal.note_tz, request.query.get("tz", ""))
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    try:
        if isinstance(body.get("options"), dict):
            await asyncio.to_thread(themecal.set_options, body["options"])
        if isinstance(body.get("rule"), dict):
            await asyncio.to_thread(themecal.save_rule, body["rule"])
        if isinstance(body.get("delete"), str):
            await asyncio.to_thread(themecal.delete_rule, body["delete"])
        if isinstance(body.get("answer"), dict):
            a = body["answer"]
            await asyncio.to_thread(themecal.answer, str(a.get("key", "")), str(a.get("what", "")), str(a.get("theme", "")),
                                    str(a.get("from", "")), str(a.get("name", "")))
    except ValueError as exc:
        return _err(str(exc), "bad_calendar", 400)
    return web.json_response(await asyncio.to_thread(themecal.state, await asyncio.to_thread(_in_use_slug)))


async def handle_home(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "home")) is not None:
        return deny
    return web.json_response(await asyncio.to_thread(history.home))


async def handle_favorite(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "favorite")) is not None:
        return deny
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    try:
        favs = await asyncio.to_thread(history.set_favorite, str(body.get("slug", "")), bool(body.get("on")))
    except ValueError as exc:
        return _err(str(exc), "bad_slug", 400)
    return web.json_response({"favorites": favs})


MAX_REMIX_BODY = 32 * 1024


async def handle_remix(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "remix")) is not None:
        return deny
    raw = await request.content.read(MAX_REMIX_BODY + 1)
    if len(raw) > MAX_REMIX_BODY:
        return _err("request body too large", "too_large", 413)
    try:
        body = json.loads(raw or b"{}")
    except ValueError:
        return _err("body must be JSON", "bad_json", 400)
    if not isinstance(body, dict):
        return _err("body must be a JSON object", "bad_json", 400)
    try:
        out = await asyncio.to_thread(remix.build, body)
        if isinstance(out, dict) and out.get("path") and out.get("slug"):
            out = {**out, "path": await asyncio.to_thread(settings.stage, str(out["slug"]), out["path"])}
    except remix.RemixError as exc:
        return _err(str(exc), "bad_remix", 400)
    except (ValueError, RuntimeError, OSError) as exc:
        return _err(f"could not make the remix: {exc}", "remix_failed", 500)
    return web.json_response(out)


async def handle_remix_palette(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "remix.palette")) is not None:
        return deny
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    try:
        return web.json_response(await asyncio.to_thread(remix.palette, body))
    except remix.RemixError as exc:
        return _err(str(exc), "bad_remix", 400)
    except (ValueError, OSError) as exc:
        return _err(f"could not read the theme's colors: {exc}", "palette_failed", 500)


async def handle_remixes(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "remixes")) is not None:
        return deny
    return web.json_response({"remixes": await asyncio.to_thread(remix.list_remixes)})


async def handle_remix_delete(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "remixes.delete")) is not None:
        return deny
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    gone = await asyncio.to_thread(remix.delete_remix, str(body.get("slug", "")))
    return web.json_response({"deleted": gone}) if gone else _err("no such remix", "not_found", 404)


async def handle_fonts(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "fonts")) is not None:
        return deny
    return web.json_response({"fonts": await asyncio.to_thread(remix.font_pairs)})


async def handle_font(request: web.Request, ctx=None) -> web.Response:
    """One gallery font file, picked by role and family name from the index (never a path)."""
    if (deny := await _owner(ctx, request, "font")) is not None:
        return deny
    role, family = request.query.get("role", ""), request.query.get("family", "")
    if role not in ("sans", "mono") or not family or len(family) > 40:
        return _err("role must be sans or mono, with a family name", "bad_font", 400)
    try:
        data = await asyncio.to_thread(remix.font_sample, role, family)
    except (OSError, subprocess.SubprocessError):
        data = None
    if data is None:
        return _err("no such font", "not_found", 404)
    return web.Response(body=data, headers={"Content-Type": "font/woff2", "X-Content-Type-Options": "nosniff",
                                            "Cache-Control": "private, max-age=86400"})


async def handle_export(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "export")) is not None:
        return deny
    slug = request.match_info.get("slug", "")
    try:
        data = await asyncio.to_thread(remix.export_zip, slug)
    except (ValueError, RuntimeError) as exc:
        return _err(str(exc), "export_failed", 500)
    if data is None:
        return _err("no such theme", "not_found", 404)
    return web.Response(body=data, headers={"Content-Type": "application/zip",
                                            "Content-Disposition": f'attachment; filename="{slug}.zip"',
                                            "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"})


async def handle_prepare(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "prepare")) is not None:
        return deny
    raw = await request.content.read(MAX_BODY + 1)
    if len(raw) > MAX_BODY:
        return _err("request body too large", "too_large", 413)
    try:
        body = json.loads(raw or b"{}")
    except ValueError:
        return _err("body must be JSON", "bad_json", 400)
    slugs = body.get("slugs") if isinstance(body, dict) else None
    if not isinstance(slugs, list) or not slugs or len(slugs) > MAX_SLUGS or not all(isinstance(s, str) for s in slugs):
        return _err(f"slugs must be a list of 1-{MAX_SLUGS} theme names", "bad_slugs", 400)
    try:
        gal = [s for s in slugs if gallery.find(s)]
        paths = await asyncio.to_thread(gallery.prepare, gal) if gal else {}
        if rest := [s for s in slugs if s not in paths]:
            paths.update(await asyncio.to_thread(community.prepare, rest))
        # The idle delay from Settings: a staged copy when it differs from the theme's own.
        paths = {s: await asyncio.to_thread(settings.stage, s, pth) for s, pth in paths.items()}
    except ValueError as exc:
        return _err(str(exc), "unknown_theme", 404)
    except RuntimeError as exc:
        return _err(str(exc), "download_failed", 502)
    return web.json_response({"paths": paths})


async def handle_shared(request: web.Request, ctx=None) -> web.Response:
    """The reviews the crew-themes-share skill opened from this computer, and which are now in Community."""
    if (deny := await _owner(ctx, request, "shared")) is not None:
        return deny
    return web.json_response({"shared": await asyncio.to_thread(community.shared)})


async def handle_share_check(request: web.Request, ctx=None) -> web.Response:
    """The quick checks the Share to Community pop-up shows before handing off to the skill."""
    if (deny := await _owner(ctx, request, "share_check")) is not None:
        return deny
    if (off := _no_share()) is not None:
        return off
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    slug = body.get("slug")
    if not isinstance(slug, str) or not gallery.SLUG.fullmatch(slug):
        return _err("slug must be a theme name", "bad_slug", 400)
    out = await asyncio.to_thread(sharecheck.run, slug)
    if out is None:
        return _err("no such theme on this computer", "not_found", 404)
    return web.json_response(out)


async def handle_share_start(request: web.Request, ctx=None) -> web.Response:
    """The Share pop-up handed the share to a chat: mark it, so the button does not offer it twice."""
    if (deny := await _owner(ctx, request, "share_start")) is not None:
        return deny
    if (off := _no_share()) is not None:
        return off
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    slug = body.get("slug")
    if not isinstance(slug, str) or not gallery.SLUG.fullmatch(slug):
        return _err("slug must be a theme name", "bad_slug", 400)
    await asyncio.to_thread(community.mark_preparing, slug)
    return web.json_response({"ok": True})


async def handle_share_cancel(request: web.Request, ctx=None) -> web.Response:
    """Stop a share that was handed to a chat, so Share to Community shows again."""
    if (deny := await _owner(ctx, request, "share_cancel")) is not None:
        return deny
    if (off := _no_share()) is not None:
        return off
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    slug = body.get("slug")
    if not isinstance(slug, str) or not gallery.SLUG.fullmatch(slug):
        return _err("slug must be a theme name", "bad_slug", 400)
    return web.json_response({"ok": await asyncio.to_thread(community.clear_preparing, slug)})


async def handle_made(request: web.Request, ctx=None) -> web.Response:
    """Themes in progress from the crew-themes-make skill, for Library, Made by you."""
    if (deny := await _owner(ctx, request, "made")) is not None:
        return deny
    return web.json_response({"drafts": await asyncio.to_thread(made.drafts)})


def made_name_taken(slug: str) -> bool:
    """A gallery theme's name is always taken. A Community theme's name is too, unless it is this
    person's own share (data/shared.json): then the draft is its next version, and Reinstall must work."""
    if gallery.find(slug) is not None:
        return True
    return community.find(slug) is not None and slug not in community.shared()


async def handle_made_prepare(request: web.Request, ctx=None) -> web.Response:
    """An install folder for one draft; the page installs it through /api/themes/install."""
    if (deny := await _owner(ctx, request, "made_prepare")) is not None:
        return deny
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    slug = body.get("slug")
    if not isinstance(slug, str) or not gallery.SLUG.fullmatch(slug):
        return _err("slug must be a theme name", "bad_slug", 400)
    if await asyncio.to_thread(made_name_taken, slug):
        return _err("that name belongs to a gallery or Community theme; rename the draft", "taken", 409)
    path = await asyncio.to_thread(made.prepare, slug)
    if path is None:
        return _err("no such theme in progress", "not_found", 404)
    return web.json_response({"path": path})


async def _json_body(request: web.Request) -> dict[str, Any] | web.Response:
    raw = await request.content.read(MAX_BODY + 1)
    if len(raw) > MAX_BODY:
        return _err("request body too large", "too_large", 413)
    try:
        body = json.loads(raw or b"{}")
    except ValueError:
        return _err("body must be JSON", "bad_json", 400)
    return body if isinstance(body, dict) else _err("body must be a JSON object", "bad_json", 400)


async def handle_history(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "history")) is not None:
        return deny
    return web.json_response({"themes": await asyncio.to_thread(history.listing)})


async def handle_history_record(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "history.record")) is not None:
        return deny
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    slug = str(body.get("slug", ""))
    if builtins.is_key(slug):   # a theme that comes with Kiro Crew: not in Recently used, but it still counts as their pick
        if body.get("event") != "used":
            return _err("a built-in theme is not installed or removed", "bad_event", 400)
        entry = {}
    else:
        try:
            entry = await asyncio.to_thread(history.record, slug, str(body.get("event", "")))
        except ValueError as exc:
            return _err(str(exc), "bad_event", 400)
    if body.get("event") == "used" and not body.get("calendar"):
        await asyncio.to_thread(themecal.picked, str(body.get("slug", "")))   # their own pick: the everyday theme now
    return web.json_response({"entry": entry})


async def handle_welcomed(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "welcomed")) is not None:
        return deny
    await asyncio.to_thread(history.set_welcomed)
    return web.json_response({"welcomed": True})


async def handle_starter_skip(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "starter-skip")) is not None:
        return deny
    await asyncio.to_thread(history.skip_starter)
    return web.json_response({"starterSkipped": True})


def _settings_view() -> dict[str, Any]:
    return {**settings.summary(), "recent": history.recent_count()}


async def handle_settings(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "settings")) is not None:
        return deny
    return web.json_response(await asyncio.to_thread(_settings_view))


async def handle_settings_set(request: web.Request, ctx=None) -> web.Response:
    """Save the idle delay and stage every installed theme that needs it; the page installs those."""
    if (deny := await _owner(ctx, request, "settings.set")) is not None:
        return deny
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    try:
        await asyncio.to_thread(settings.set_idle, body.get("idle"))
        staged = await asyncio.to_thread(settings.reapply)
    except ValueError as exc:
        return _err(str(exc), "bad_setting", 400)
    except OSError as exc:
        return _err(f"could not copy a theme: {exc}", "stage_failed", 500)
    return web.json_response({**await asyncio.to_thread(_settings_view), "staged": staged})


async def handle_settings_action(request: web.Request, ctx=None) -> web.Response:
    if (deny := await _owner(ctx, request, "settings.action")) is not None:
        return deny
    body = await _json_body(request)
    if isinstance(body, web.Response):
        return body
    do = {"clear_recent": history.clear_recent, "show_welcome": history.reset_welcome}.get(str(body.get("action", "")))
    if do is None:
        return _err("action must be clear_recent or show_welcome", "bad_action", 400)
    await asyncio.to_thread(do)
    return web.json_response(await asyncio.to_thread(_settings_view))


def register_routes(ctx) -> list[AppRoute]:
    global _ctx
    _ctx = ctx
    # First use and every gateway start: fetch or refresh the gallery in the background.
    try:
        gallery.sync_if_needed()
    except Exception:  # noqa: BLE001 - a failed start-up check must not stop the routes
        pass
    return [
        AppRoute(method="GET", path="/health", handler=handle_health),
        AppRoute(method="GET", path="/addon", handler=handle_addon),
        AppRoute(method="POST", path="/addon", handler=handle_addon_set),
        AppRoute(method="GET", path="/status", handler=handle_status),
        AppRoute(method="POST", path="/sync", handler=handle_sync),
        AppRoute(method="GET", path="/catalog", handler=handle_catalog),
        AppRoute(method="GET", path="/preview/{slug}", handler=handle_preview),
        AppRoute(method="POST", path="/prepare", handler=handle_prepare),
        AppRoute(method="GET", path="/history", handler=handle_history),
        AppRoute(method="GET", path="/logo/{slug}", handler=handle_logo),
        AppRoute(method="GET", path="/overlay/{slug}/{kind}", handler=handle_overlay),
        AppRoute(method="GET", path="/loader/{slug}/{n}", handler=handle_loader),
        AppRoute(method="GET", path="/home", handler=handle_home),
        AppRoute(method="GET", path="/chip-status", handler=handle_chip_status),
        AppRoute(method="GET", path="/calendar", handler=handle_calendar),
        AppRoute(method="POST", path="/calendar", handler=handle_calendar_set),
        AppRoute(method="GET", path="/icon", handler=handle_icon),
        AppRoute(method="POST", path="/remix", handler=handle_remix),
        AppRoute(method="POST", path="/remix/palette", handler=handle_remix_palette),
        AppRoute(method="GET", path="/remixes", handler=handle_remixes),
        AppRoute(method="POST", path="/remixes/delete", handler=handle_remix_delete),
        AppRoute(method="GET", path="/fonts", handler=handle_fonts),
        AppRoute(method="GET", path="/font", handler=handle_font),
        AppRoute(method="GET", path="/export/{slug}", handler=handle_export),
        AppRoute(method="POST", path="/favorites", handler=handle_favorite),
        AppRoute(method="POST", path="/history", handler=handle_history_record),
        AppRoute(method="POST", path="/welcomed", handler=handle_welcomed),
        AppRoute(method="POST", path="/starter-skip", handler=handle_starter_skip),
        AppRoute(method="GET", path="/settings", handler=handle_settings),
        AppRoute(method="POST", path="/settings", handler=handle_settings_set),
        AppRoute(method="POST", path="/settings/action", handler=handle_settings_action),
        AppRoute(method="GET", path="/shared", handler=handle_shared),
        AppRoute(method="POST", path="/share/check", handler=handle_share_check),
        AppRoute(method="POST", path="/share/start", handler=handle_share_start),
        AppRoute(method="POST", path="/share/cancel", handler=handle_share_cancel),
        AppRoute(method="GET", path="/made", handler=handle_made),
        AppRoute(method="POST", path="/made/prepare", handler=handle_made_prepare),
    ]
