# Architektur

Reine statische Webanwendung: **ES-Module ohne Build-Schritt**, keine Laufzeit-Abhängigkeiten. Dadurch läuft derselbe Quelltext lokal, in den Tests und auf GitHub Pages.

```
index.html, css/app.css
src/core/            Fachlogik – reine Funktionen, kein DOM (vollständig getestet)
  time.js            Zeit/Datum (UTC), ISO-Wochen
  model.js           Zustandsform, Defaults, Normalisierung, Validierung, CRUD + Kaskaden
  groups.js          Anteile, Kurse, „Fach + Stufe“
  conflicts.js       Konflikterkennung, Probe-Änderung (wouldConflict)
  suggest.js         Lehrkräfte-Ranking, Zeitvorschläge, Soll/Ist
  autoplan.js        automatische Planung
  substitution.js    Abwesenheit, Vertretung
  analytics.js       Kennzahlen
  optimizer.js       Kostenfunktion + Simulated Annealing
  geometry.js        Kalender-Geometrie (Raster, Spuren)
  store.js, io.js    Zustandscontainer mit Undo/Redo + Persistenz, Export/Import
  demo.js, meta.js   Beispieldaten, App-Version, Reiter
src/ui/              DOM-Schicht (je Reiter eine Datei), Kalenderkomponente
tests/               node:test – Unit-Tests der Fachlogik + Doku-Abgleich
tools/               serve.mjs (Dev-Server), e2e.mjs (Browser-Test mit Playwright)
docs/                MECHANIKEN.md, BENUTZERHANDBUCH.md, ARCHITEKTUR.md
.github/workflows/   CI + Deployment auf GitHub Pages
```

## Prinzipien

* **Unveränderlicher Zustand**: Alle Funktionen in `core` geben einen neuen Zustand zurück. `store.commit(fn)` legt den alten Zustand in den Undo-Verlauf.
* **UI rendert neu bei jeder Änderung** (Zustand ist klein, Scroll-Position wird erhalten). Ansichtszustand (Filter, Datum, Tab) liegt getrennt vom Fachzustand in `ui`.
* **Kalender per Pointer Events** (`src/ui/calendar.js`) statt HTML5-Drag&Drop: einheitlich für Verschieben, Größe ändern und Aufziehen; die Geometrie (`geometry.js`) ist DOM-frei und getestet. Nur das Zuweisen einer Lehrkraft aus der Seitenleiste nutzt natives Drag&Drop.
* **Deterministisch**: Auto-Planung und Optimierer (seedbar) liefern bei gleicher Eingabe gleiche Ergebnisse.

## Entwicklung

```bash
npm test                      # alle Unit-Tests (Node ≥ 20)
node tools/serve.mjs 8123     # lokal unter http://localhost:8123
node tools/e2e.mjs            # Browser-Test (benötigt Playwright)
```

**Arbeitsweise (TDD)**: Jede neue Mechanik beginnt mit einem fehlschlagenden Test (rot), dann die Umsetzung (grün), dann Doku in [MECHANIKEN.md](MECHANIKEN.md) und [BENUTZERHANDBUCH.md](BENUTZERHANDBUCH.md). `tests/docs.test.js` prüft u. a., dass jede Konfliktart und jeder Reiter dokumentiert ist und die README die aktuelle Version nennt.

## Deployment

`.github/workflows/pages.yml` führt bei jedem Push die Tests aus und veröffentlicht danach `index.html`, `css/` und `src/` auf GitHub Pages (Quelle: *GitHub Actions*).
