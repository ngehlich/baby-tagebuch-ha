"""Baby-Tagebuch: speichert die Daten der Baby-Tagebuch-App in Home Assistant.

Die Daten liegen in /config/.storage/baby_tagebuch (nicht öffentlich, Teil jeder
HA-Sicherung). Die App läuft als Menüpunkt in der Seitenleiste und zusätzlich als
Offline-App (/baby_tagebuch_static/app/index.html), die auf dem Handy ohne
Verbindung startet und sich über die Home-Assistant-Anmeldung abgleicht.
Die App-Dateien enthalten keine Daten; Daten gibt es nur über die
angemeldeten Schnittstellen (WebSocket und /api/baby_tagebuch/sync).
"""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Any

import voluptuous as vol

from aiohttp import web

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from homeassistant.components.http.data_validator import RequestDataValidator
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.http import KEY_HASS
from homeassistant.helpers.dispatcher import (
    async_dispatcher_connect,
    async_dispatcher_send,
)
from homeassistant.helpers.network import NoURLAvailableError, get_url
from homeassistant.helpers.storage import Store

from . import gast
from .erinnerungen import Erinnerungen, async_senden, ziele
from .stillen import async_register_services

_LOGGER = logging.getLogger(__name__)

DOMAIN = "baby_tagebuch"
VERSION = "1.6.0"
STORAGE_VERSION = 1
PANEL_URL = "baby-tagebuch"
STATIC_BASE = "/baby_tagebuch_static"
STATIC_DIR = Path(__file__).parent / "www"
PANEL_JS = f"{STATIC_BASE}/baby-tagebuch-panel.js"
APP_PATH = f"{STATIC_BASE}/app/index.html"
SIGNAL = f"{DOMAIN}_changed"
REGISTERED = f"{DOMAIN}_registered"
REMINDER = f"{DOMAIN}_erinnerungen"
MAX_BATCH = 1000
HIST_MAX = 10


class BabyStore:
    """Datensätze mit Revision; pro Schlüssel gewinnt die neueste Änderung."""

    def __init__(self, hass: HomeAssistant) -> None:
        self._store: Store[dict[str, Any]] = Store(
            hass, STORAGE_VERSION, DOMAIN, private=True, atomic_writes=True
        )
        self.lock = asyncio.Lock()
        self.rev = 0
        self.records: dict[str, dict[str, Any]] = {}
        self.sent: dict[str, dict[str, Any]] = {}  # verschickte Erinnerungen (nur Server)
        self.shares: dict[str, dict[str, Any]] = {}  # Gast-Links (nur Server)

    async def async_load(self) -> None:
        data = await self._store.async_load()
        if data:
            self.rev = int(data.get("rev", 0))
            self.records = data.get("records", {})
            self.sent = data.get("sent", {})
            self.shares = data.get("shares", {})

    def _data(self) -> dict[str, Any]:
        return {"rev": self.rev, "records": self.records, "sent": self.sent, "shares": self.shares}

    async def async_save(self) -> None:
        await self._store.async_save(self._data())

    def schedule_save(self) -> None:
        """Speichern gebündelt etwas später (z. B. „zuletzt geöffnet“ eines Gast-Links)."""
        self._store.async_delay_save(self._data, 60)

    def apply(
        self, changes: list[dict[str, Any]], who: dict[str, str] | None = None
    ) -> tuple[bool, set[str]]:
        """Übernimmt Änderungen; liefert (geändert, abgelehnte Schlüssel).

        `who` ({"id", "n"}) wird als Bearbeiter gestempelt: `by`/`bid` bei jeder
        Änderung, `cb`/`ct` (erstellt von/um) beim ersten Anlegen.
        """
        changed = False
        rejected: set[str] = set()
        for ch in changes:
            key = ch["k"]
            cur = self.records.get(key)
            if cur is not None and float(cur.get("u", 0)) > ch["u"]:
                rejected.add(key)
                continue
            self.rev += 1
            rec: dict[str, Any] = {"u": ch["u"], "r": self.rev}
            if who:
                rec["by"], rec["bid"] = who["n"], who["id"]
            if cur is not None and not cur.get("d") and "cb" in cur:
                rec["cb"], rec["ct"] = cur["cb"], cur.get("ct")
            elif (cur is None or cur.get("d")) and who and not ch.get("d"):
                rec["cb"], rec["ct"] = who["n"], ch["u"]
            if cur is not None and not key.startswith("x:"):
                # kurze Änderungshistorie (wer/wann; bei Tagesgaben auch der Stand)
                alt: dict[str, Any] = {"u": cur.get("u")}
                if cur.get("by"):
                    alt["by"] = cur["by"]
                if cur.get("d"):
                    alt["d"] = True
                elif key.startswith("d:"):
                    alt["v"] = cur.get("v")
                rec["h"] = [*cur.get("h", []), alt][-HIST_MAX:]
            if ch.get("d"):
                rec["d"] = True
            else:
                rec["v"] = ch.get("v")
            self.records[key] = rec
            changed = True
        return changed, rejected


def who_from_user(user: Any) -> dict[str, str] | None:
    if user is None:
        return None
    return {"id": user.id, "n": user.name or "Unbekannt"}


async def async_sync(
    hass: HomeAssistant, since: int, changes: list[dict[str, Any]], who: dict[str, str] | None = None
) -> dict[str, Any] | None:
    """Änderungen annehmen und alles seit `since` zurückgeben (None = nicht geladen)."""
    store: BabyStore | None = hass.data.get(DOMAIN)
    if store is None:
        return None
    async with store.lock:
        changed, rejected = store.apply(changes, who)
        if changed:
            await store.async_save()
        full = False
        if since > store.rev:  # Server-Daten älter als der Client (z. B. Wiederherstellung)
            full = since > 0
            since = 0
        out = {k: r for k, r in store.records.items() if r["r"] > since or k in rejected}
        rev = store.rev
    if changed:
        async_dispatcher_send(hass, SIGNAL, rev)
    return {"rev": rev, "records": out, "reset": full, "me": who}


def app_url(hass: HomeAssistant) -> str | None:
    """HTTPS-Adresse der Offline-App (Nabu Casa oder externe URL), falls vorhanden."""
    try:
        base = get_url(
            hass, allow_internal=False, allow_ip=False, require_ssl=True, prefer_cloud=True
        )
    except NoURLAvailableError:
        return None
    return base.rstrip("/") + APP_PATH


CHANGE_SCHEMA = vol.Schema(
    {
        vol.Required("k"): vol.All(str, vol.Length(min=1, max=200)),
        vol.Required("u"): vol.Coerce(float),
        vol.Optional("d", default=False): bool,
        vol.Optional("v"): object,
    }
)


SYNC_FIELDS = {
    vol.Optional("since", default=0): vol.Coerce(int),
    vol.Optional("changes", default=[]): vol.All([CHANGE_SCHEMA], vol.Length(max=MAX_BATCH)),
}


@websocket_api.websocket_command({vol.Required("type"): "baby_tagebuch/sync", **SYNC_FIELDS})
@websocket_api.async_response
async def ws_sync(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Abgleich über die WebSocket-Verbindung des Panels."""
    result = await async_sync(hass, msg["since"], msg["changes"], who_from_user(connection.user))
    if result is None:
        connection.send_error(msg["id"], "not_loaded", "Baby-Tagebuch ist nicht eingerichtet")
        return
    connection.send_result(msg["id"], result)


async def async_cmd(
    hass: HomeAssistant, cmd: str, data: dict[str, Any], who: dict[str, str] | None = None
) -> dict[str, Any]:
    """Befehle für die Einstellungen (Push-Ziele, Test-Push, Gast-Links)."""
    store: BabyStore | None = hass.data.get(DOMAIN)
    if cmd in ("shares", "share_create", "share_revoke", "share_extend"):
        if store is None:
            raise ValueError("nicht geladen")
        base = (app_url(hass) or "").removesuffix(APP_PATH) or None
        neu = None
        async with store.lock:
            if cmd == "share_create":
                neu = gast.anlegen(store, data.get("name", ""), data.get("days", 28), data.get("notes", True), who)
            elif cmd == "share_extend":
                gast.verlaengern(store, data.get("share", ""), data.get("days", 28))
            elif cmd == "share_revoke":
                gast.widerrufen(store, data.get("share", ""))
            if cmd != "shares":
                await store.async_save()
        return {"shares": gast.liste(store, base), "new": neu}
    if cmd == "targets":
        sent = sorted(((k, v) for k, v in (store.sent if store else {}).items()), key=lambda kv: -kv[1].get("t", 0))[:5]
        return {"targets": ziele(hass), "sent": [{"k": k, "t": v.get("t"), "msg": v.get("msg"), "n": v.get("n")} for k, v in sent]}
    if cmd == "test_push":
        n = await async_senden(hass, data.get("targets") or [], "test:0",
                               "Test: So sehen die Erinnerungen vom Baby-Tagebuch aus.")
        return {"sent": n}
    raise ValueError(cmd)


CMD_SCHEMA = {
    vol.Required("cmd"): vol.In(["targets", "test_push", "shares", "share_create", "share_revoke", "share_extend"]),
    vol.Optional("targets", default=[]): vol.All([str], vol.Length(max=20)),
    vol.Optional("name"): vol.All(str, vol.Length(max=60)),
    vol.Optional("days", default=28): vol.All(vol.Coerce(int), vol.Range(min=1, max=365)),
    vol.Optional("notes", default=True): bool,
    vol.Optional("share"): vol.All(str, vol.Length(max=40)),
}


@websocket_api.websocket_command({vol.Required("type"): "baby_tagebuch/cmd", **CMD_SCHEMA})
@websocket_api.async_response
async def ws_cmd(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    try:
        result = await async_cmd(hass, msg["cmd"], msg, who_from_user(connection.user))
    except ValueError as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "baby_tagebuch/info"})
@callback
def ws_info(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Adresse der Offline-App für den Knopf im Panel."""
    connection.send_result(msg["id"], {"app_url": app_url(hass), "version": VERSION})


class SyncView(HomeAssistantView):
    """Abgleich für die Offline-App (Anmeldung per Home-Assistant-Token)."""

    url = "/api/baby_tagebuch/sync"
    name = "api:baby_tagebuch:sync"
    requires_auth = True

    @RequestDataValidator(vol.Schema(SYNC_FIELDS))
    async def post(self, request: web.Request, data: dict[str, Any]) -> web.Response:
        hass: HomeAssistant = request.app[KEY_HASS]
        result = await async_sync(hass, data["since"], data["changes"], who_from_user(request.get("hass_user")))
        if result is None:
            return self.json_message("Baby-Tagebuch ist nicht eingerichtet", status_code=503)
        return self.json(result)


class CmdView(HomeAssistantView):
    """Befehle für die Offline-App (Push-Ziele, Test-Push)."""

    url = "/api/baby_tagebuch/cmd"
    name = "api:baby_tagebuch:cmd"
    requires_auth = True

    @RequestDataValidator(vol.Schema(CMD_SCHEMA))
    async def post(self, request: web.Request, data: dict[str, Any]) -> web.Response:
        try:
            result = await async_cmd(request.app[KEY_HASS], data["cmd"], data, who_from_user(request.get("hass_user")))
        except ValueError as err:
            return self.json_message(str(err), status_code=400)
        return self.json(result)


@websocket_api.websocket_command({vol.Required("type"): "baby_tagebuch/subscribe"})
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Meldet neue Revisionen, damit andere Geräte sofort nachladen."""

    @callback
    def forward(rev: int) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], {"rev": rev}))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL, forward)
    connection.send_result(msg["id"])


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    store = BabyStore(hass)
    await store.async_load()
    hass.data[DOMAIN] = store

    if not hass.data.get(REGISTERED):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_BASE, str(STATIC_DIR), False)]
        )
        hass.http.register_view(SyncView())
        hass.http.register_view(CmdView())
        hass.http.register_view(gast.GastView(DOMAIN))
        websocket_api.async_register_command(hass, ws_cmd)
        websocket_api.async_register_command(hass, ws_sync)
        websocket_api.async_register_command(hass, ws_subscribe)
        websocket_api.async_register_command(hass, ws_info)
        async_register_services(hass, DOMAIN, SIGNAL)
        hass.data[REGISTERED] = True

    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="baby-tagebuch-panel",
        frontend_url_path=PANEL_URL,
        module_url=f"{PANEL_JS}?v={VERSION}",
        sidebar_title="Baby-Tagebuch",
        sidebar_icon="mdi:baby-bottle-outline",
        embed_iframe=True,
        require_admin=False,
        config={},
    )
    erinnerungen = Erinnerungen(hass, store)
    erinnerungen.start()
    hass.data[REMINDER] = erinnerungen
    _LOGGER.debug("Baby-Tagebuch geladen: %s Datensätze", len(store.records))
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    frontend.async_remove_panel(hass, PANEL_URL)
    if (erinnerungen := hass.data.pop(REMINDER, None)) is not None:
        erinnerungen.stop()
    hass.data.pop(DOMAIN, None)
    return True
