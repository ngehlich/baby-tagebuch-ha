"""Gast-Links: Nur-Lese-Zugang zum Baby-Tagebuch ohne Home-Assistant-Konto (z. B. für die Hebamme).

- Ein Link enthält ein langes Zufalls-Token (256 Bit) im #-Teil der Adresse,
  dieser Teil wird nie an einen Server übertragen und landet in keinem Log.
- Die Gast-Seite holt die Daten über /api/baby_tagebuch/gast mit dem Token im
  Header. Ohne gültiges, nicht abgelaufenes Token gibt es nichts.
- Ausgeliefert wird nur das Baby-Tagebuch, nur lesend und gefiltert:
  keine Reaktionen, keine Bearbeiter/Änderungshistorie, keine Erinnerungs-
  einstellungen; Notizen je Link wählbar (Meilensteine immer).
- Links laufen ab und lassen sich jederzeit widerrufen.
"""
from __future__ import annotations

import hashlib
import secrets
import time
from typing import Any

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.http import KEY_HASS

GAST_PATH = "/baby_tagebuch_static/gast/index.html"
HEADER = "X-Baby-Gast"
MAX_LINKS = 20
SICHTBAR = ("child", "dailyItems", "uDone", "active")


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def liste(store: Any, base: str | None) -> list[dict[str, Any]]:
    now = time.time() * 1000
    out = []
    for sid, s in sorted(store.shares.items(), key=lambda kv: -kv[1].get("created", 0)):
        out.append({
            "id": sid, "name": s.get("name"), "created": s.get("created"), "by": s.get("by"),
            "expires": s.get("expires"), "notes": s.get("notes", True), "seen": s.get("seen"),
            "views": s.get("views", 0), "active": s.get("expires", 0) > now,
            "url": (base.rstrip("/") + GAST_PATH + "#t=" + s["token"]) if base else None,
            "path": GAST_PATH + "#t=" + s["token"],
        })
    return out


def anlegen(store: Any, name: str, days: int, notes: bool, who: dict[str, str] | None) -> str:
    # abgelaufene aufräumen, Obergrenze einhalten
    now = time.time() * 1000
    for sid in [k for k, s in store.shares.items() if s.get("expires", 0) < now - 30 * 864e5]:
        del store.shares[sid]
    if len(store.shares) >= MAX_LINKS:
        raise ValueError("Zu viele Gast-Links – bitte alte widerrufen")
    token = secrets.token_urlsafe(32)
    sid = _hash(token)[:16]
    store.shares[sid] = {
        "token": token, "hash": _hash(token), "name": (name or "Gast").strip()[:60],
        "created": now, "expires": now + max(1, min(days, 365)) * 864e5,
        "notes": bool(notes), "by": who["n"] if who else None, "views": 0,
    }
    return sid


def verlaengern(store: Any, sid: str, days: int) -> bool:
    """Gleicher Link, neue Laufzeit ab jetzt."""
    s = store.shares.get(sid)
    if s is None:
        return False
    s["expires"] = time.time() * 1000 + max(1, min(days, 365)) * 864e5
    return True


def widerrufen(store: Any, sid: str) -> bool:
    return store.shares.pop(sid, None) is not None


def finden(store: Any, token: str) -> dict[str, Any] | None:
    if not token or len(token) > 200:
        return None
    h = _hash(token)
    for s in store.shares.values():
        if secrets.compare_digest(s.get("hash", ""), h):
            return s if s.get("expires", 0) > time.time() * 1000 else None
    return None


def daten(store: Any, share: dict[str, Any]) -> dict[str, Any]:
    """Gefilterte, metadatenfreie Sicht auf die Datensätze."""
    out: dict[str, Any] = {}
    for k, r in store.records.items():
        if r.get("d"):
            continue
        if k in SICHTBAR or k.startswith("d:"):
            out[k] = {"v": r.get("v")}
        elif k.startswith("e:"):
            v = r.get("v") or {}
            if v.get("type") == "note" and not v.get("milestone") and not share.get("notes", True):
                continue
            out[k] = {"v": v}
    return out


class GastView(HomeAssistantView):
    """Lese-Endpunkt für Gast-Links (ohne Home-Assistant-Anmeldung, mit Token)."""

    url = "/api/baby_tagebuch/gast"
    name = "api:baby_tagebuch:gast"
    requires_auth = False

    def __init__(self, domain: str) -> None:
        self._domain = domain

    async def get(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app[KEY_HASS]
        store = hass.data.get(self._domain)
        share = finden(store, request.headers.get(HEADER, "")) if store else None
        if share is None:
            return self.json_message("Link ungültig oder abgelaufen", status_code=403)
        share["seen"] = time.time() * 1000
        share["views"] = share.get("views", 0) + 1
        store.schedule_save()
        resp = self.json({
            "name": share.get("name"), "expires": share.get("expires"),
            "records": daten(store, share), "now": time.time() * 1000,
        })
        resp.headers["Cache-Control"] = "no-store"
        resp.headers["Referrer-Policy"] = "no-referrer"
        return resp
