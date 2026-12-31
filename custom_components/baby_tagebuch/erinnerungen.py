"""Erinnerungen per Push über die Home-Assistant-App.

Die Einstellungen liegen im Datensatz `rem` (von der App aus bearbeitet und
abgeglichen). Jede Minute wird geprüft, ob eine Erinnerung fällig ist; jede
Erinnerung geht pro Anlass nur einmal raus (gemerkt in `store.sent`).

Startwerte nach gängigen Empfehlungen (AAP, DGKJ, WHO), in der App änderbar:
- Mahlzeit: 3 h nach Beginn der letzten (Neugeborene 8–12 Mahlzeiten in 24 h)
- Still-Timer: läuft länger als 45 min (vermutlich vergessen)
- Tägliche Gaben (z. B. Vitamin D): um 10:00, falls noch nicht abgehakt
- Nasse Windeln: ab Lebenstag 5 weniger als 6 in 24 h, geprüft um 20:00
- Temperatur: ab 37,6 °C nach 60 min erneut messen
- Temperatur zu niedrig: unter 36,5 °C nach 30 min erneut messen
"""
from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util import dt as dt_util, slugify

_LOGGER = logging.getLogger(__name__)

DEFAULTS: dict[str, Any] = {
    "targets": [],
    "mealGap": {"min": 30, "max": 60},
    "meal": {"on": True, "h": 3},
    "feedlong": {"on": True, "min": 45},
    "daily": {"on": True, "time": "10:00"},
    "wet": {"on": True, "auto": True, "min": 6, "fromDay": 5, "time": "20:00"},
    "temp": {"on": True, "from": 37.6, "min": 60},
    "templow": {"on": True, "below": 36.5, "min": 30},
}
MAX_LATE_MS = 6 * 3600 * 1000  # ältere Anlässe nicht mehr nachträglich melden


# Mindestzahl nasser Windeln je Lebenstag (CDC „Newborn Breastfeeding Basics“): Tag 1: 1, Tag 2: 2, Tag 3: 5, ab Tag 4: 6
WET_MIN = (1, 2, 5, 6)


def nass_soll(lebenstag: int) -> int:
    return WET_MIN[min(max(lebenstag, 1), 4) - 1]


def mahlzeit_start(evs: list[dict[str, Any]], gap_min: float, max_min: float = 60) -> float | None:
    """Beginn der letzten Mahlzeit. Folgt ein Eintrag weniger als gap_min nach dem Ende des vorigen
    (Flasche nach dem Stillen, zweite Seite …), gehört er zur selben Mahlzeit (Kent et al., Pediatrics 2006)."""
    l = sorted((e for e in evs if e.get("type") in ("feed", "bottle")), key=lambda e: e.get("start", 0))
    if not l:
        return None
    gap = gap_min * 60000
    mx = max_min * 60000  # eine Mahlzeit dauert höchstens so lange ab Beginn (Clusterfeeding)
    start = end = None
    for e in l:
        s0 = e.get("start", 0)
        e0 = e.get("end") or s0
        if start is None or s0 - end >= gap or s0 - start >= mx:
            start, end = s0, e0
        else:
            end = max(end, e0)
    return start


def settings(records: dict[str, Any]) -> dict[str, Any]:
    rec = records.get("rem")
    v = rec.get("v") if rec and not rec.get("d") and isinstance(rec.get("v"), dict) else {}
    out: dict[str, Any] = {}
    for k, d in DEFAULTS.items():
        if isinstance(d, dict):
            out[k] = {**d, **(v.get(k) if isinstance(v.get(k), dict) else {})}
        else:
            out[k] = v.get(k, d)
    return out


def _num(x: Any, default: float) -> float:
    try:
        return float(str(x).replace(",", "."))
    except (TypeError, ValueError):
        return default


def _events(records: dict[str, Any]) -> list[dict[str, Any]]:
    return [r["v"] for k, r in records.items()
            if k.startswith("e:") and not r.get("d") and isinstance(r.get("v"), dict)]


def _hm(ms: float) -> str:
    m = int(ms // 60000)
    return f"{m} min" if m < 60 else f"{m // 60} h {m % 60:02d} min"


def _uhr(ms: float) -> str:
    return dt_util.as_local(dt_util.utc_from_timestamp(ms / 1000)).strftime("%H:%M")


def _after(now: datetime, hhmm: str) -> bool:
    try:
        h, m = (int(x) for x in str(hhmm).split(":")[:2])
    except ValueError:
        return False
    return (now.hour, now.minute) >= (h, m)


def faellig(records: dict[str, Any], now_ms: float, now: datetime) -> list[tuple[str, str]]:
    """Liste (Schlüssel, Text) aller gerade fälligen Erinnerungen."""
    cfg = settings(records)
    evs = _events(records)
    act = (records.get("active") or {}).get("v") or {}
    feed = act.get("feed") if isinstance(act, dict) else None
    out: list[tuple[str, str]] = []
    day = now.strftime("%Y-%m-%d")

    # 1) Mahlzeit fällig
    c = cfg["meal"]
    if c.get("on") and not feed:
        last = mahlzeit_start(evs, _num(cfg["mealGap"].get("min"), 30), _num(cfg["mealGap"].get("max"), 60))
        if last is not None:
            due = last + _num(c.get("h"), 3) * 3600e3
            if due <= now_ms < due + MAX_LATE_MS:
                out.append((f"meal:{int(last)}", f"Nächste Mahlzeit fällig – die letzte hat vor {_hm(now_ms - last)} begonnen ({_uhr(last)} Uhr)."))

    # 2) Still-Timer vergessen
    c = cfg["feedlong"]
    if c.get("on") and isinstance(feed, dict) and feed.get("segs"):
        start = feed["segs"][0].get("start", now_ms)
        if now_ms - start >= _num(c.get("min"), 45) * 60e3 and now_ms - start < MAX_LATE_MS * 2:
            out.append((f"feedlong:{int(start)}", f"Der Still-Timer läuft seit {_hm(now_ms - start)} – vergessen zu beenden?"))

    # 3) Tägliche Gaben
    c = cfg["daily"]
    if c.get("on") and _after(now, c.get("time", "10:00")):
        items = (records.get("dailyItems") or {}).get("v") or []
        done = (records.get("d:" + day) or {}).get("v") or {}
        if (records.get("d:" + day) or {}).get("d"):
            done = {}
        fehlt = [i for i in items if not done.get(i)]
        if fehlt:
            out.append((f"daily:{day}", "Heute noch nicht abgehakt: " + ", ".join(fehlt) + "."))

    # 4) Nasse Windeln
    c = cfg["wet"]
    child = (records.get("child") or {}).get("v") or {}
    birth = None
    if child.get("birth"):
        try:
            birth = dt_util.as_local(datetime.fromisoformat(child["birth"]).replace(tzinfo=now.tzinfo))
        except ValueError:
            birth = None
    if c.get("on") and birth and _after(now, c.get("time", "20:00")):
        alter = (now - birth).total_seconds() / 86400
        if c.get("auto", True):
            soll = nass_soll(int(alter) + 1) if alter >= 0 else None
        else:
            soll = int(_num(c.get("min"), 6)) if alter >= _num(c.get("fromDay"), 5) else None
        if soll:
            wet = sum(1 for e in evs if e.get("type") == "diaper" and e.get("wet") and e.get("start", 0) >= now_ms - 864e5)
            if wet < soll:
                out.append((f"wet:{day}", f"Erst {wet} nasse Windel{'n' if wet != 1 else ''} in 24 h (Richtwert mind. {soll}). Auf ausreichendes Trinken achten – bei Sorge Hebamme oder Kinderarzt fragen."))

    # 5) Temperatur nachmessen
    temps = sorted((e for e in evs if e.get("type") == "temp" and e.get("c") is not None), key=lambda e: e.get("start", 0))
    if temps:
        t = temps[-1]
        wert = _num(t.get("c"), 0)
        seit = now_ms - t.get("start", now_ms)
        txt = f"{str(wert).replace('.', ',')} °C um {_uhr(t['start'])} Uhr"
        c = cfg["temp"]
        if c.get("on") and wert >= _num(c.get("from"), 37.6) and _num(c.get("min"), 60) * 60e3 <= seit < MAX_LATE_MS:
            out.append((f"temp:{t.get('id')}", f"Temperatur war {txt} – bitte erneut messen."))
        c = cfg["templow"]
        if c.get("on") and 0 < wert < _num(c.get("below"), 36.5) and _num(c.get("min"), 30) * 60e3 <= seit < MAX_LATE_MS:
            out.append((f"templow:{t.get('id')}", f"Temperatur war zu niedrig ({txt}) – Baby warm halten und erneut messen."))
    return out


def ziele(hass: HomeAssistant) -> list[dict[str, str]]:
    """Handys mit Home-Assistant-App (notify.mobile_app_*)."""
    names = {}
    for entry in hass.config_entries.async_entries("mobile_app"):
        dn = entry.data.get("device_name")
        if dn:
            names["mobile_app_" + slugify(dn)] = dn
    services = hass.services.async_services().get("notify", {})
    return [{"id": s, "name": names.get(s, s.removeprefix("mobile_app_").replace("_", " "))}
            for s in sorted(services) if s.startswith("mobile_app_")]


async def async_senden(hass: HomeAssistant, targets: list[str], key: str, text: str) -> int:
    gueltig = {z["id"] for z in ziele(hass)}
    n = 0
    typ = key.split(":", 1)[0]
    for t in targets:
        if t not in gueltig:
            continue
        try:
            await hass.services.async_call("notify", t, {
                "title": "Baby-Tagebuch",
                "message": text,
                "data": {
                    "url": "/baby-tagebuch", "clickAction": "/baby-tagebuch",
                    "tag": f"baby_{typ}", "group": "baby_tagebuch",
                    "push": {"sound": "default", "interruption-level": "time-sensitive"},
                    "ttl": 0, "priority": "high", "channel": "Baby-Tagebuch",
                },
            }, blocking=True)
            n += 1
        except Exception as err:  # noqa: BLE001 – ein Handy darf die anderen nicht blockieren
            _LOGGER.warning("Baby-Tagebuch: Push an %s fehlgeschlagen: %s", t, err)
    return n


class Erinnerungen:
    """Prüft jede Minute und schickt fällige Erinnerungen."""

    def __init__(self, hass: HomeAssistant, store: Any) -> None:
        self.hass = hass
        self.store = store
        self._unsub = None

    @callback
    def start(self) -> None:
        self._unsub = async_track_time_interval(self.hass, self._tick, timedelta(minutes=1))

    @callback
    def stop(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None

    async def _tick(self, _now: datetime | None = None) -> None:
        try:
            await self.pruefen()
        except Exception:  # noqa: BLE001
            _LOGGER.exception("Baby-Tagebuch: Fehler bei den Erinnerungen")

    async def pruefen(self, now_ms: float | None = None, now: datetime | None = None) -> list[str]:
        now_ms = now_ms if now_ms is not None else time.time() * 1000
        now = now or dt_util.now()
        store = self.store
        cfg = settings(store.records)
        neu: list[tuple[str, str]] = []
        async with store.lock:
            for key, text in faellig(store.records, now_ms, now):
                if key not in store.sent:
                    store.sent[key] = {"t": now_ms, "msg": text}
                    neu.append((key, text))
            # Alte Einträge vergessen (älter als 3 Tage)
            for k in [k for k, v in store.sent.items() if now_ms - v.get("t", 0) > 3 * 864e5]:
                del store.sent[k]
            if neu:
                await store.async_save()
        for key, text in neu:
            n = await async_senden(self.hass, cfg.get("targets") or [], key, text)
            store.sent[key]["n"] = n
            _LOGGER.debug("Baby-Tagebuch: Erinnerung %s an %s Geräte", key, n)
        return [k for k, _ in neu]
