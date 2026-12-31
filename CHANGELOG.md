# Änderungen


## 1.9.3

- Mahlzeiten: eine Mahlzeit dauert höchstens 60 min ab Beginn (einstellbar), danach beginnt die nächste – Clusterfeeding wird nicht mehr zu einer stundenlangen „Mahlzeit“ verkettet. Gilt auch für die Erinnerung „Mahlzeit fällig“
- Fläschchen: Trinkdauer unter 1 min (z. B. Knopf zweimal schnell getippt) wird nicht gespeichert und „0 min“ nicht mehr angezeigt

## 1.9.2

- Eigenes Icon: Home Assistant zeigt es unter „Geräte & Dienste“ und im Marketplace statt des Platzhalters (ab Home Assistant 2026.3)

## 1.9.1

- Fläschchen-Timer direkt im bestehenden Knopf „🍼 Fläschchen“: er zeigt die laufende Zeit (⏸ bei Pause), kein Zusatzblock mehr. Beim Beenden öffnet sich das gewohnte Fläschchen-Fenster (plus „Verwerfen“); die Trinkdauer wird still mitgespeichert

## 1.9.0

- Fläschchen-Timer: „🍼 Fläschchen“ kurz tippen startet, nochmal kurz tippen = fertig (fragt nach ml, vorausgefüllt mit der letzten Menge), lange drücken = Pause/weiter. Ohne laufenden Timer öffnet langes Drücken das Nachtragen
- Trinkdauer wird beim Fläschchen gespeichert und angezeigt (auch nachträglich eintragbar); Ende zählt für das Zusammenfassen von Mahlzeiten
- Fläschchen starten beendet einen laufenden Schlaf (wie beim Stillen)
- Dialoge schließen nicht mehr versehentlich, wenn der Finger nach langem Drücken losgelassen wird

## 1.8.1

- Verlauf: eine Mahlzeit aus mehreren Einheiten (z. B. Stillen, erneut anlegen, Fläschchen) erscheint als eine Blase mit Zeitraum und Summe, die Einheiten darunter (weiter einzeln bearbeitbar)
- Kachel „Mahlzeiten“: z. B. „8× Stillen (3× mit Flasche) · 2× Flasche · 15 Einheiten“

## 1.8.0

- Mahlzeiten zusammenfassen: beginnt eine Mahlzeit weniger als 30 min nach dem Ende der vorigen (Flasche direkt nach dem Stillen, zweite Seite, erneutes Anlegen), zählt sie als **eine** Mahlzeit – wie in der Stillforschung (Kent et al., Pediatrics 2006). Gilt für Kachel, Ø Abstand, Statistik, Verlauf-Zusammenfassungen und die Erinnerung „Mahlzeit fällig“. Einträge bleiben einzeln; Pause unter *Mehr* einstellbar (0 = nie zusammenfassen)
- Stilldauer Ø jetzt je Stillmahlzeit
- Temperatur: letzte Messung wird immer angezeigt (mit „gestern“, „vorgestern“ oder Datum). Ab 24 h alt gelb mit „nochmal messen?“ – in den ersten 4 Wochen immer, danach nur, wenn die letzte Messung auffällig war

## 1.7.2

- Verlauf: bleibt von einer Kalenderwoche nur ein einzelner Tag übrig, erscheint er als Tageskarte statt als „Woche“

## 1.7.1

- Stillen starten beendet einen laufenden Schlaf automatisch und trägt ihn ein (in der App und per Alexa – Alexa sagt dann z. B. „Schlaf nach 1 Stunde 35 Minuten beendet“)

## 1.7.0

- Verlauf übersichtlicher: die letzten 3 Tage wie bisher, Tag 4–7 als kurze Tageszusammenfassung, ältere Einträge als Wochenzusammenfassung (Ø pro Tag) – jeweils aufklappbar mit allen Einträgen wie bisher
- Zusammenfassung zeigt Mahlzeiten (Brust/Flasche, Ø Stilldauer, ml), Windeln, Schlaf, Temperatur von–bis, Gewicht, Medikamente, Impfungen, Meilensteine und Notizen; auffällige Tage/Wochen farbig mit „x auffällig“
- Filter im Verlauf gelten auch für die Zusammenfassungen


- Richtwerte passen sich dem Alter an (Quellen: CDC „Newborn Breastfeeding Basics“, KidsHealth/Nemours „Breastfeeding FAQs“):
  - Nasse Windeln nach Lebenstag: Tag 1 mind. 1, Tag 2 mind. 2, Tag 3 mind. 5, ab Tag 4 mind. 6
  - Stuhl in der 1. Woche: Tag 1 mind. 1, Tag 2–7 mind. 3 (danach sehr unterschiedlich, keine Bewertung)
  - Mahlzeiten: 1. Monat 8–12, mit 1–2 Monaten 7–9 in 24 h, danach nach Bedarf ohne feste Zahl
  - Ø Abstand nur noch im 1. Monat bewertet (dort meist alle 1,5–3 h)
- Push-Erinnerung „wenig nasse Windeln“ nutzt standardmäßig den Richtwert nach Lebenstag (abschaltbar, dann wie bisher feste Zahl ab Tag X)
- Hinweis bei der Mahlzeiten-Erinnerung, was im aktuellen Alter üblich ist


- Hinweis oben auf *Heute*, wenn ein Gast-Link morgen abläuft oder abgelaufen ist (bis 3 Tage danach) – mit „Verlängern“ direkt im Hinweis
- Gast-Links verlängern (+4 Wochen ab jetzt): der Link bleibt gleich, die Hebamme muss nichts Neues bekommen

## 1.4.1

- Behoben: Gast-Links ließen sich im Home-Assistant-Panel nicht erstellen („expected str at 'id'“) – das Feld kollidierte mit der Nachrichtennummer der WebSocket-Verbindung; dadurch luden dort auch die Push-Ziele nicht

## 1.4.0

- Gast-Zugang (z. B. für die Hebamme): unter *Mehr → Gast-Zugang* einen Link erstellen und per WhatsApp o. ä. teilen. Der Gast braucht kein Home-Assistant-Konto und kann nur ansehen (Heute, Verlauf, Wachstum, Statistik, Info mit Kind, Vorsorge, Impfungen, Meilensteinen)
- Gast sieht keine Reaktionen, keine Bearbeiter/Änderungshistorie und keine Erinnerungs-Einstellungen; Notizen je Link wählbar, Meilensteine immer
- Links laufen ab (1 Woche bis 3 Monate), lassen sich jederzeit widerrufen und zeigen „zuletzt geöffnet“; nach dem Widerrufen löscht die Gast-Seite die geladenen Daten

## 1.3.2

- Behoben: Langes Drücken auf „Heute gegeben“ konnte auf Android zusätzlich das Häkchen umschalten (Kontextmenü hob den Klick-Schutz auf)
- Häkchen entfernen nur noch mit Rückfrage (zeigt, wer wann abgehakt hat)
- Änderungshistorie je Eintrag (letzte 10 Änderungen: wer, wann; bei Tagesgaben auch der Stand) im Info-Menü

## 1.3.1

- Neue Erinnerung „Temperatur zu niedrig“: unter 36,5 °C nach 30 min erneut messen (einstellbar)

## 1.3.0

- Jeder Eintrag merkt sich, wer ihn wann angelegt und zuletzt geändert hat; sichtbar per Tooltip (Maus) oder langem Drücken (Handy). Einträge per Sprachbefehl erscheinen als „Sprachbefehl“
- Reaktionen im Verlauf: langes Drücken oder Rechtsklick → Emoji; angezeigt unten rechts am Eintrag wie bei WhatsApp
- Erinnerungen per Push über die Home-Assistant-App, einstellbar unter *Mehr*: Mahlzeit fällig (3 h), Still-Timer vergessen (45 min), tägliche Gaben (10:00), wenig nasse Windeln (< 6 ab Tag 5, Prüfung 20:00), Temperatur nachmessen (ab 37,6 °C nach 60 min); mit Test-Push
- Auffällige Werte farbig (gelb/orange/rot) mit Begründung: Temperatur, Gewichtsverlust, Perzentilen, Mahlzeiten und nasse Windeln in 24 h, Stuhlfarbe, sehr lange Mahlzeiten
- App-Quellen liegen jetzt unter `src/`, gebaut wird mit `python3 tools/build.py`

## 1.2.0

- Still-Timer per Sprachassistent/Automation steuerbar: neue Aktionen `baby_tagebuch.stillen_starten` (Seite links/rechts/nächste), `stillen_wechseln`, `stillen_beenden` und `stillen_umschalten`
- Die Aktionen liefern einen Antwortsatz (z. B. „Stillen beendet nach 17 Minuten: links 6 Minuten, rechts 11 Minuten. Nächstes Mal links.“) für Sprachausgaben
- Änderungen erscheinen sofort in Panel und Offline-App

## 1.1.0

- Neue Offline-App fürs Handy: startet ohne Verbindung (Service Worker), speichert Einträge auf dem Gerät und gleicht sie mit Home Assistant ab, sobald wieder Netz da ist
- Anmeldung der Offline-App über den normalen Home-Assistant-Login, alternativ per Langzeit-Token
- Neuer Knopf im Panel unter *Mehr*: „Offline-App öffnen“ mit der https-Adresse (Nabu Casa)
- Neuer Abgleich-Endpunkt `/api/baby_tagebuch/sync` (nur mit Anmeldung)

## 1.0.1

Erste veröffentlichte Version.

- Stillen mit Timer links/rechts, Fläschchen, Abpumpen, Windeln, Schlaf
- Wachstum mit Perzentilen (Voigt, Kromeyer-Hauschild, WHO-Kopfumfang)
- U1–U9, Impfliste, tägliche Häkchen, Notizen, Meilensteine, 7-Tage-Statistik
- Rückgängig, Nachtmodus, Export als JSON/CSV, Offline-Puffer
- README: nur GPL-lizenzierte Referenzwerte enthalten
