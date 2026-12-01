/* Baby-Tagebuch – Gast-Ansicht (nur lesen), z. B. für die Hebamme.
   Der Schlüssel steht im #-Teil des Links (#t=…) und wird nur im Header an
   /api/baby_tagebuch/gast geschickt. Kein Home-Assistant-Konto nötig. */
(function () {
  "use strict";
  window.__babyKey = "babyTagebuch.gast.v1";
  window.__babyReadonly = true;
  const TK = "babyTagebuch.gast.token";
  const m = /[#&]t=([A-Za-z0-9_-]{20,200})/.exec(location.hash || "");
  let tok = m ? m[1] : null;
  try {
    const old = localStorage.getItem(TK);
    if (tok && old && old !== tok) localStorage.removeItem(window.__babyKey); // anderer Link → alte Daten weg
    if (tok) localStorage.setItem(TK, tok); else tok = old;
  } catch (e) {}
  window.__babyGast = { name: null, expires: null, error: tok ? null : "Kein Zugangsschlüssel im Link." };

  async function sync() {
    if (!tok) { const e = new Error("kein Schlüssel"); e.gone = true; throw e; }
    const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
    let r;
    try {
      r = await fetch("/api/baby_tagebuch/gast", { headers: { "X-Baby-Gast": tok }, cache: "no-store",
        credentials: "omit", referrerPolicy: "no-referrer", signal: c.signal });
    } finally { clearTimeout(t); }
    if (r.status === 403 || r.status === 404) {
      window.__babyGast.error = r.status === 403 ? "Dieser Link ist abgelaufen oder wurde widerrufen." : "Gast-Zugang ist auf diesem Server nicht verfügbar.";
      try { localStorage.removeItem(TK); } catch (e) {}
      const e = new Error("gone"); e.gone = true; throw e;
    }
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json();
    window.__babyGast.name = d.name; window.__babyGast.expires = d.expires; window.__babyGast.error = null;
    return { rev: 0, records: d.records || {}, full: true, reset: false };
  }
  window.__babyApi = { kind: "gast", ready: () => true, needsLogin: () => false, sync: sync, poll: 60000 };
})();
