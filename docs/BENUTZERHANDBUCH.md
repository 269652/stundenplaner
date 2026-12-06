# Benutzerhandbuch

Der Stundenplaner läuft komplett im Browser; es gibt kein Konto und keinen Server. Deine Daten bleiben im Browser (`localStorage`) – für Backups gibt es Export/Import (Reiter „Daten & Einstellungen“). Beim ersten Öffnen siehst du **Beispieldaten** einer kleinen Montessori-Schule. Fachliche Details der Regeln: [Mechaniken](MECHANIKEN.md).

**Schnellstart**: 1. Fächer anlegen → 2. Klassen anlegen → 3. Kollegium anlegen → 4. Stundentafel eintragen → 5. im Stundenplan „🪄 Fehlende planen“ → 6. per Drag & Drop feinjustieren.

## Stundenplan

Der zentrale Reiter, aufgebaut wie ein Outlook-Kalender.

* **Ansicht** wählen: *Klasse* (ein Wochenplan je Familienklasse oder Kurs), *Lehrkraft* (Wochenplan der Person) oder *Alle Klassen* (ein Tag, alle Familienklassen nebeneinander – der komplette Schulplan).
* **Neue Stunde**: auf leere Fläche klicken, **Zeitraum aufziehen** (Doppelstunden!), am Feld auf „+“ klicken, oder oben „＋ Stunde“.
* **Verschieben**: Block ziehen. Das Zielfeld wird **grün** (frei) oder **rot** (Konflikt), das Raster rastet automatisch ein; Escape bricht ab. Konflikte werden nach dem Ablegen als Hinweis gemeldet – du kannst bewusst trotzdem ablegen.
* **Dauer ändern**: unteren Rand des Blocks ziehen.
* **Bearbeiten**: Block anklicken. Im Dialog:
  * *Klassen / Kurse* mit Anteil (ganz / halb / ¼) – für Religion über F11/F12 z. B. den Kurs wählen oder beide Klassen als „halb“ eintragen.
  * *Fach + Stufe bilden*: erzeugt automatisch einen Kurs aus allen Klassen mit dieser Stufe.
  * *Lehrkräfte*: werden anhand von Fach, Klassenlehrkraft, Stufe und Verfügbarkeit **automatisch vorbelegt** („✨ Automatisch“); jede Option zeigt ✓ frei / ⛔ nicht frei samt Begründung. Mehrere Lehrkräfte = Teamteaching.
  * *Vorschläge*: freie Zeitfenster, bei denen Klasse und Lehrkraft Zeit haben – ein Klick übernimmt Tag/Beginn.
  * *Fixiert*: bleibt beim Optimieren und Ziehen unverändert. Außerdem: Duplizieren, Löschen.
* **Seitenleiste**
  * *Vorschläge*: fehlende Stunden laut Stundentafel mit je 3 Zeitvorschlägen; Klick trägt die Stunde samt Lehrkraft ein.
  * *Konflikte*: alle Fehler und Hinweise; Klick öffnet die betroffene Stunde.
  * *Lehrkräfte*: Lehrkraft **auf eine Stunde ziehen** = zuweisen (Alt gedrückt = zusätzlich, z. B. Teamteaching); die Balken zeigen die Deputat-Auslastung.
* **Werkzeuge** oben: „🪄 Fehlende planen“ (Stundentafel automatisch einplanen), „⚙ Optimieren“ (Konflikte und Hohlstunden minimieren; in der Lehrer-Ansicht nur für diese Lehrkraft), ↶ ↷ (Rückgängig/Wiederholen, auch Strg+Z / Strg+Y), Wochennavigation und Schalter „Abwesenheiten“.
* Blockfarben = Fach. Gestreift = Vertretung nötig, grüner Rand = vertreten, durchgestrichen = entfällt, 🔒 = fixiert, ⛔/⚠ = Konflikt/Hinweis.

## Kollegium

Tabelle aller Lehrkräfte mit **Deputat**, **Anteil feste Klassen** und **variablem Anteil** (Ist gegen Soll als Balken), Fächern und Klassenlehrkraft-Zuordnung. Im Dialog „Bearbeiten“:

* Name, Kürzel, Deputat (Wochenstunden), Regler *Anteil feste Klassen* (der Rest ist variabel: Springer, Fachunterricht, Vertretung).
* *Fächer*, die die Lehrkraft unterrichtet – Grundlage der automatischen Zuweisung. *Stufen* als Präferenz, *Feste Klassen* (Klassenlehrkraft).
* *Max. Stunden pro Tag* und **Sperrzeiten** (Raster anklicken = nicht verfügbar).

## Klassen & Kurse

* **Familienklassen** (F11, F12, …) mit Stufen (jahrgangsübergreifend, z. B. 1+2), Kinderzahl und Farbe.
* **Kurse / Gruppen**: Zusammensetzung aus Anteilen mehrerer Klassen – z. B. „Religion F11/F12“ = halbe F11 + halbe F12.
* **Klasse aus Fach + Stufe bilden**: Fach und Stufe wählen, „Bilden“ – der Kurs enthält alle Klassen mit dieser Stufe.
* Löschen entfernt die Klasse aus allen Stunden (Stunden ohne Klasse entfallen).

## Fächer & Stundentafel

* **Fächer** mit Kürzel, Farbe und „bevorzugt vormittags“ (Kernfächer legen Auto-Planung und Optimierer früh).
* **Block am Stück** (z. B. für die **Freiarbeit**): Stellt man 2, 3 oder 4 Stunden ein, wird das Fach als zusammenhängender Block mit einer Lehrkraft geplant – beim Anlegen einer Stunde ist die Dauer vorbelegt, „Fehlende planen“ und die Vorschläge bilden Blöcke (5 h Freiarbeit = 3 + 2).
* **Stundentafel**: Soll-Wochenstunden je Familienklasse und Fach (Zahl eintragen, darunter steht das aktuelle Ist). Abweichungen sind gelb/rot hinterlegt. „⧉ kopieren“ überträgt die Tafel auf Klassen mit gleichen Stufen.

## Abwesenheit & Vertretung

1. Links eine **Abwesenheit** eintragen (Lehrkraft, Zeitraum, Grund).
2. Rechts im **Vertretungsplan** den Tag wählen (Wochenleiste zeigt offene Stunden je Tag). Alle ausfallenden Stunden stehen in der Liste.
3. Je Stunde eine Vertretung aus der **sortierten Liste** wählen (✓ frei, nach Fach/Klassenlehrkraft/Stufe/Deputat-Rest/Fairness) oder „Entfällt“; „↺“ setzt zurück. „🪄 Offene automatisch besetzen“ erledigt alle in einem Schritt, ohne Lehrkräfte doppelt zu buchen.

Im Stundenplan erscheinen Vertretungen direkt am Block (Schalter „Abwesenheiten“).

## Analysen

Kennzahlen auf einen Blick: Übersicht, **Lehrkräfte** (Deputat, Ist, fest/variabel, Verteilung auf Wochentage, Hohlstunden, Arbeitstage, Vertretungen, Fehltage), **Klassen** (Soll/Ist je Fach, Stunden pro Tag, Hohlstunden), **Fächer** (Stunden gesamt und je Stufe), **Abwesenheit & Vertretung** (Zeitraum oben rechts wählbar), **Heatmaps** der Auslastung sowie alle Konflikte und fehlenden Stunden.

## Daten & Einstellungen

* Name der Schule und **Stundenraster** (Beginn/Ende jeder Stunde; Pausen sind die Lücken). Stunden außerhalb eines verkleinerten Rasters werden als Fehler markiert.
* **Export** (JSON) / **Import** – für Backups und den Wechsel des Rechners. Der Import ist per ↶ rückgängig zu machen.
* **Demo laden** und **Leer beginnen**.

> **Wichtig:** Die Daten liegen nur in diesem Browser. Wer den Browserverlauf/Websitedaten löscht, verliert sie – bitte regelmäßig exportieren.
