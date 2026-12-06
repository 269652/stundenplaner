# Stundenplaner für Montessori-Grundschulen

Version **1.0.0** · Webanwendung ohne Server, läuft im Browser.

**Funktionen**

* Kompletter Stundenplan für alle Klassen – Outlook-artiger Kalender mit Drag & Drop, Aufziehen, „+“ und Vorschlägen
* Familienklassen (F11, F12 …), Kurse aus **halben Klassen** (z. B. Religion F11/F12) und Klassen aus **Fach + Stufe**
* Kollegium mit **Deputat**, Anteil **fester** und **variabler** Klassen, Fächern, Sperrzeiten; automatische Lehrkraft-Zuweisung
* Krankheit/Abwesenheit, Vertretungsplan mit Ranking und Automatik
* Analysen: Auslastung, Soll/Ist, Hohlstunden, Heatmaps, Konflikte
* Automatische Planung und Optimierung (Simulated Annealing), Undo/Redo, Export/Import

**Dokumentation**

* [Benutzerhandbuch](docs/BENUTZERHANDBUCH.md)
* [Mechaniken – wie gerechnet wird](docs/MECHANIKEN.md)
* [Architektur & Entwicklung](docs/ARCHITEKTUR.md)

**Entwickeln**

```bash
npm test
node tools/serve.mjs 8123
```
