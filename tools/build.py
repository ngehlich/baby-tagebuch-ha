"""Baut Panel und Offline-App aus src/.

Aufruf (im Repo-Hauptordner):  python3 tools/build.py
Version kommt aus custom_components/baby_tagebuch/manifest.json.
Quellen:
  src/app.js        App-Logik (REF-Platzhalter __REF__)
  src/ref.json      LMS-Referenzdaten (childsds, GPL-3)
  src/app.css       Stile
  src/body.html     HTML-Grundgerüst (ohne Zurück-Knopf)
  src/auth.js       Anmeldung/Abgleich der Offline-App
  src/sw.js         Service Worker (__VERSION__)
  src/panel_shell.js  Web-Component für das HA-Panel
  src/gast.js       Gast-Ansicht (nur lesen, Link mit Schlüssel)
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
COMP = ROOT / "custom_components" / "baby_tagebuch"
WWW = COMP / "www"
APP = WWW / "app"

version = json.loads((COMP / "manifest.json").read_text())["version"]
read = lambda n: (SRC / n).read_text()

js = read("app.js").replace("__REF__", read("ref.json").strip())
css = read("app.css")
body = read("body.html")
body_panel = body.replace(
    '<h1 id="hTitle">Baby</h1>',
    '<button class="iconbtn" id="backBtn" title="Zurück" onclick="try{window.top.history.back()}catch(e){}">←</button>\n  <h1 id="hTitle">Baby</h1>',
    1,
)
assert body_panel != body

# ---------- Panel ----------
panel = (
    f"// Baby-Tagebuch {version} – Panel für Home Assistant (läuft im iframe, Daten über WebSocket)\n"
    f"const CSS = {json.dumps(css)};\n"
    f"const BODY = {json.dumps(body_panel)};\n"
    f"const APP = {json.dumps(js)};\n" + read("panel_shell.js")
)
(WWW / "baby-tagebuch-panel.js").write_text(panel)

# ---------- Offline-App ----------
index = f"""<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f6f3ee">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Baby-Tagebuch">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="manifest" href="manifest.json">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<title>Baby-Tagebuch</title>
<style>{css}</style>
</head>
<body>{body}<script src="auth.js"></script>
<script src="app.js"></script>
</body>
</html>
"""
(APP / "index.html").write_text(index)
(APP / "auth.js").write_text(read("auth.js"))
(APP / "app.js").write_text(f"/* Baby-Tagebuch {version} – Offline-App */\n" + js)
(APP / "sw.js").write_text(read("sw.js").replace("__VERSION__", version))
# ---------- Gast-Ansicht (nur lesen) ----------
GAST = WWW / "gast"
GAST.mkdir(exist_ok=True)
gast = f"""<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f6f3ee">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta name="apple-mobile-web-app-title" content="Baby-Tagebuch">
<link rel="icon" href="../app/icon-192.png">
<link rel="apple-touch-icon" href="../app/apple-touch-icon.png">
<title>Baby-Tagebuch (Ansicht)</title>
<style>{css}</style>
</head>
<body>{body}<script src="gast.js?v={version}"></script>
<script src="../app/app.js?v={version}"></script>
</body>
</html>
"""
(GAST / "index.html").write_text(gast)
(GAST / "gast.js").write_text(read("gast.js"))
print(f"gebaut: {version} | panel {len(panel)} | app.js {len(js)}")
