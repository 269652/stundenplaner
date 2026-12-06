# Mechaniken – wie der Stundenplaner rechnet

Dieses Dokument beschreibt jede fachliche Regel der Anwendung so, wie sie im Code umgesetzt ist
(`src/core/*`). Jede Aussage hat dort einen automatisierten Test (`tests/*.test.js`).
Änderungen an einer Regel bedeuten: **Test zuerst (rot) → Code → dieses Dokument anpassen**;
`tests/docs.test.js` verhindert, dass Doku und Code auseinanderlaufen.

## 1. Zeitmodell

* Der Stundenplan ist ein **wiederkehrender Wochenplan**: Tag `0…4` (Mo–Fr) × Stundenraster-Index `0…n-1`.
* Das **Stundenraster** (`settings.periods`) enthält Beginn/Ende jeder Unterrichtsstunde. Lücken zwischen den Stunden sind Pausen; der Kalender zeichnet eine maßstabsgetreue Zeitachse (`core/geometry.js`).
* Eine Stunde hat `day`, `start` (Raster-Index) und `length` (Anzahl Raster-Stunden, Doppelstunde = 2). Sie belegt die Slots `start … start+length-1`.
* **Abwesenheiten und Vertretungen sind datiert** (`YYYY-MM-DD`) und legen sich als Schicht über den Wochenplan; der Wochenplan selbst wird dadurch nie verändert.
* Alle Datumsrechnungen laufen in UTC (`core/time.js`), Wochen sind ISO-8601 (Montag = Wochenbeginn, KW 1 = Woche mit dem ersten Donnerstag).

## 2. Klassen, Anteile und Kurse

* **Familienklasse** (`kind: 'familie'`, z. B. F11): hat einen eigenen Plan, `stufen` (z. B. `[1, 2]` für jahrgangsübergreifend) und eine Kinderzahl.
* **Kurs** (`kind: 'kurs'`): eine Gruppe aus **Anteilen** von Familienklassen, z. B. „Religion F11/F12“ = `F11 × 0,5 + F12 × 0,5`.
* Eine Stunde verweist auf Klassen **mit Anteil** (`share`): `1` = ganze Klasse, `0,5` = halbe, `0,25` = Viertel.
* `expandClasses` löst Kurse in echte Familienklassen auf und **multipliziert die Anteile** (Kurs-Anteil × Mitglieds-Anteil), mehrfach genannte Klassen werden aufsummiert.
* **Parallele Gruppen**: Religion (halbe F11 + halbe F12) und Ethik (die anderen Hälften) dürfen gleichzeitig liegen, weil die Summe der Anteile je Klasse ≤ 1 bleibt (siehe `CLASS_OVERBOOKED`).

### Klasse aus Fach + Stufe bilden

`findOrCreateKurs({subjectId, stufe})` erzeugt den Kurs „*Fach* Stufe *n*“ mit **allen Familienklassen, in denen die Stufe vorkommt**. Der Anteil je Familie ist `1 / Anzahl der Stufen der Familie` (F11 mit Stufe 1+2 → 0,5; Familie mit nur einer Stufe → 1). Die Funktion ist **idempotent** (zweiter Aufruf liefert denselben Kurs, Id `kurs_<fach>_<stufe>`); ohne passende Familie wirft sie einen Fehler. Im Stunden-Dialog heißt der Button „*Fach* + Stufe bilden“.

## 3. Konflikte

`detectConflicts` liefert harte **Fehler** (`error`) und **Hinweise** (`warn`). Beim Ziehen im Kalender berechnet `wouldConflict` eine Probe-Änderung und meldet **nur neu entstehende** Konflikte der bewegten Stunde (Zielfeld grün/rot).

| Code | Schwere | Regel |
|---|---|---|
| `TEACHER_DOUBLE` | Fehler | Dieselbe Lehrkraft hat in einem Slot mehr als eine *verschiedene* Stunde. Teamteaching (mehrere Lehrkräfte in *einer* Stunde) ist erlaubt. Überlappende Doppelstunden werden je Slot erkannt. |
| `CLASS_OVERBOOKED` | Fehler | Summe der Anteile einer (aufgelösten) Familienklasse in einem Slot > 100 %. |
| `TEACHER_BLOCKED` | Fehler | Stunde liegt in einer Sperrzeit der Lehrkraft. |
| `OUT_OF_RANGE` | Fehler | Tag oder Stundenindex außerhalb des Rasters (z. B. nach Verkleinern des Rasters). |
| `NO_QUALIFICATION` | Hinweis | Lehrkraft hat das Fach nicht in ihrer Fächerliste. |
| `NO_TEACHER` | Hinweis | Stunde ohne Lehrkraft. |
| `OVER_DEPUTAT` | Hinweis | Geplante Stunden (verschiedene Slots) > Deputat; bei Deputat 0 nicht geprüft. |
| `OVER_MAX_PER_DAY` | Hinweis | Mehr Stunden an einem Tag als `maxPerDay`. |
| `ROOM_DOUBLE` | Hinweis | Gleicher Raumname in einem Slot in mehreren Stunden. |

## 4. Stundentafel (Soll) und Ist

* `curriculum[familienId][fachId]` = Soll-Wochenstunden.
* **Ist** = Anzahl *verschiedener Slots*, in denen die Klasse (auch nur mit einem Anteil > 0) am Fach teilnimmt. Zwei parallele Halbgruppen-Stunden desselben Fachs zählen als **eine** Stunde; Religion für die halbe F11 zählt als Religionsstunde der F11.
* `missingLessons` = alle (Klasse, Fach) mit Ist < Soll.

## 5. Deputat: fester und variabler Anteil

* Jede Lehrkraft hat ein **Deputat** (Wochenstunden) und einen **Anteil feste Klassen** `fixedShare ∈ [0,1]`.
  *Soll fest* = Deputat × `fixedShare`, *Soll variabel* = Deputat × (1 − `fixedShare`).
* Eine Stunde zählt für eine Lehrkraft als **fest**, wenn mindestens eine (aufgelöste) Klasse der Stunde zu ihren *festen Klassen* (Klassenlehrkraft) gehört, sonst als **variabel** (Fachunterricht in wechselnden Klassen, Springer).
* Gezählt werden verschiedene Slots; Teamteaching zählt für jede beteiligte Lehrkraft voll.
* **Vertretungsstunden** (`subsDone`) werden separat ausgewiesen und nicht in das Wochen-Ist eingerechnet.

## 6. Vorschläge & Auto-Planung

### Lehrkräfte-Ranking (`rankTeachers`)

Für einen Slot werden alle Lehrkräfte bewertet. `eligible` heißt: frei, keine Sperrzeit, Tagesmaximum eingehalten. Sortierung: erst `eligible`, dann Score:

| Beitrag | Punkte |
|---|---|
| unterrichtet das Fach | +50 |
| Klassenlehrkraft einer beteiligten Klasse | +30 |
| passende Stufe | +15 |
| Anschluss an eine eigene Stunde am selben Tag | +4 |
| Deputat-Rest (nur wenn Deputat > 0) | `min(10, Rest)`; reicht der Rest nicht: −40 |

Im Stunden-Dialog füllt „✨ Automatisch“ (und das Anlegen einer neuen Stunde) die beste Lehrkraft vor, die `eligible` **und** qualifiziert ist – solange man die Lehrkräfte nicht manuell ändert.

### Zeitvorschläge (`suggestSlots`)

Ein Slot ist möglich, wenn alle beteiligten Klassen frei sind (Anteil-Summe ≤ 1) und eine passende Lehrkraft `eligible` ist. Score: `100 + 0,1 × Lehrkraft-Score`, dazu

* Kernfach (`preferMorning`): `+(Stunden − Start) × 3`, sonst `+Start` (Kernfächer früh, Musik/Sport später),
* pro beteiligter Klasse mit bereits vorhandenen Stunden am Tag: Anschluss **+8**, sonst (neue Hohlstunde) **−15**, `−2` je vorhandener Tagesstunde (gleichmäßige Verteilung), `−12` wenn das Fach dort schon liegt.

### Blockfächer (Freiarbeit)

Ein Fach mit `blockLength > 1` ist ein **Blockfach** – typisch die Freiarbeit der Montessori-Schule: sie läuft als *eine* zusammenhängende Stunde mit *einer* Lehrkraft statt als verstreute Einzelstunden.

* Einstellung im Reiter „Fächer & Stundentafel“ (*Block am Stück*: Einzelstunden, 2, 3 oder 4 Stunden).
* **Neue Stunde**: Wählt man ein Blockfach, ist die Dauer automatisch die Blocklänge (änderbar).
* **Chunk-Regel** (`chunkLength`): Die nächste zu planende Einheit hat `min(Blocklänge, fehlende Stunden)`; Freiarbeit 5 h bei Blocklänge 3 ergibt also **3 + 2**.
* **Auto-Planung und Vorschläge** planen Blockfächer zuerst, als zusammenhängenden Block mit einer Lehrkraft; findet sich keine freie Folge dieser Länge, wird schrittweise kürzer (bis 1) geplant. Blöcke desselben Fachs verteilen sich über verschiedene Tage (Abzug −12 für „Fach liegt dort schon“).
* **Optimierer**: Der Malus „Kernfach spät“ wird für Blockfächer mit `preferMorning` mit Faktor **4** gewichtet, damit die Freiarbeit am Vormittag bleibt.
* Die Stundentafel bleibt in Stunden (Freiarbeit 5 = ein 3er- plus ein 2er-Block).

### Automatische Planung (`autoFill`, „🪄 Fehlende planen“)

1. Fehlende Stunden aus der Stundentafel bestimmen.
2. Blockfächer zuerst, dann knappe Fächer (wenige qualifizierte Lehrkräfte), dann die größte Lücke.
3. **Reihum**: pro Runde nur *eine* Stunde je (Klasse, Fach), damit keine Klasse die besten Slots belegt.
4. Je Stunde der beste Zeitvorschlag unter Einhaltung des **Deputats** (hart in der Auto-Planung).
5. Nicht Platzierbares landet in `failed` (Klasse, Fach, Anzahl). Das Verfahren ist **deterministisch** und verändert den Eingangszustand nie.

## 7. Abwesenheit und Vertretung

Eine Abwesenheit (`from … to` inklusive, Grund: Krank/Fortbildung/Urlaub/Sonstiges) betrifft alle Stunden der Lehrkraft an den passenden Wochentagen.

**Status einer Stunde an einem Datum** (`lessonStatusOn`):

| Status | Bedeutung |
|---|---|
| `normal` | keine Lehrkraft fehlt |
| `teilbesetzt` | Teamteaching: mindestens eine Lehrkraft ist da, Unterricht findet statt |
| `offen` | alle Lehrkräfte fehlen, noch keine Entscheidung |
| `vertretung` | Vertretungslehrkraft eingetragen |
| `entfall` | Stunde entfällt (bewusst) |

**Kandidaten** (`substituteCandidates`): nicht abwesend und nicht schon Teil der Stunde. `free` = zur Zeit der Stunde nicht in eigenem Unterricht (außer dieser entfällt), nicht als Vertretung gebunden, nicht gesperrt. Score:

| Beitrag | Punkte |
|---|---|
| frei | +100 |
| Fach | +40 |
| Klassenlehrkraft der Klasse | +35 |
| Stufe | +15 |
| Deputat-Rest | `max(0, min(10, Deputat − geplant))` |
| **Fairness**: je Vertretungsstunde dieser Woche (Mo–Fr des Datums) | −10 |

**Automatisch besetzen** (`autoAssignSubstitutes`): Greedy – die Stunde mit den *wenigsten freien Kandidaten* zuerst, dann der beste freie Kandidat; jede Zuweisung bindet die Lehrkraft für überlappende Stunden. Nicht deckbare Stunden werden als `unresolved` gemeldet und bleiben `offen`.

Der Kalender zeigt Abwesenheiten (Schalter „Abwesenheiten“): gestreift = Vertretung nötig, grüner Rand = vertreten, durchgestrichen = entfällt; in der Lehrer-Ansicht erscheinen übernommene Vertretungen als gestrichelte Blöcke.

## 8. Optimierer (Simulated Annealing)

`scheduleCost` bewertet einen Plan als gewichtete Summe (kleiner = besser):

| Teil | Gewicht | Zählung |
|---|---|---|
| Lehrkraft doppelt | 1000 | je zusätzlicher gleichzeitiger Stunde |
| Klasse überbucht | 1000 | Überschuss über 100 % je Slot |
| Sperrzeit | 500 | je Slot |
| außerhalb Raster | 1000 | je Stunde |
| Tagesmaximum | 50 | je Stunde über Maximum |
| **Hohlstunde** Lehrkraft | 8 | freie Raster-Stunden zwischen erster und letzter Stunde des Tages |
| Hohlstunde Klasse | 10 | analog je Familienklasse |
| Kernfach spät | 1 (Blockfach ×4) | Start-Index je Stunde eines `preferMorning`-Fachs |

`optimize` verbessert den Plan mit **Simulated Annealing**: Zug = Stunde auf zufälligen Tag/Start verschieben (70 %) oder zwei gleich lange Stunden tauschen (30 %); Annahme bei Verbesserung, sonst mit Wahrscheinlichkeit `exp(−Δ/T)`, `T = max(0,05; 30 × (1 − i/N))`. Standard: 8000 Iterationen im UI. Eigenschaften (alle getestet): **fixierte Stunden** (`locked`) bleiben stehen, mit `teacherId` werden nur Stunden dieser Lehrkraft bewegt, gleicher `seed` ⇒ gleiches Ergebnis, nie schlechter als der Ausgangsplan, Eingangszustand bleibt unverändert.

## 9. Kennzahlen (Analysen)

* **Hohlstunde** (Lehrkraft/Klasse): Summe über Tage von `(letzter − erster Slot + 1) − Anzahl belegter Slots`.
* **Heatmaps**: je Tag × Stunde die Zahl gleichzeitig unterrichtender Lehrkräfte bzw. die Summe belegter Klassenanteile.
* **Fächer**: Stundenzahl gesamt und je Stufe (jede Stunde zählt je Stufe der beteiligten Klassen einmal).
* **Abwesenheit** (Zeitraum frei wählbar): Fehltage (Schultage × Lehrkräfte), betroffene Stunden (nur wenn alle Lehrkräfte fehlen), davon *vertreten / entfallen / offen*, nach Grund aufgeschlüsselt.
* **Übersicht**: Anzahl Lehrkräfte/Klassen/Kurse/Stunden, fehlende Stunden, Fehler und Hinweise.

## 10. Daten, Undo, Import

* **Undo/Redo**: Jede Änderung ist ein `commit` einer reinen Funktion `alt → neu` auf einem unveränderlichen Zustand; Verlauf bis 100 Schritte (Strg+Z / Strg+Y bzw. ↶ ↷). Eine Änderung, die denselben Zustand liefert, erzeugt keinen Verlauf. Eine neue Änderung verwirft den Redo-Zweig.
* **Persistenz**: automatisch im `localStorage` des Browsers (Schlüssel `stundenplaner.v1`); beschädigte Daten fallen auf den Ausgangszustand zurück. Beim allerersten Besuch werden Demo-Daten geladen.
* **Export/Import**: JSON-Datei; beim Import werden fehlende Felder mit Defaults ergänzt (`normalizeState`) und hängende Referenzen gemeldet (`validateState`), der Import ist per Undo rücknehmbar.
* **Löschen & Kaskaden**:
  * Lehrkraft löschen → aus allen Stunden entfernt, ihre Abwesenheiten und Vertretungen gelöscht.
  * Klasse/Kurs löschen → aus Stunden und Kurs-Mitgliedern entfernt; Stunden ohne Klasse entfallen (samt Vertretungen); Stundentafel und Klassenlehrer-Zuordnung bereinigt.
  * Fach löschen → alle Stunden und Kurse des Fachs, Stundentafel-Einträge und Lehrer-Fächer entfernt.
  * Stunde löschen → zugehörige Vertretungen entfernt.

## 11. Kalender-Interaktion

* Block ziehen = verschieben (rastet mit der **Oberkante** auf den nächsten Stundenbeginn ein, `nearestPeriodStart`); in der Ansicht „Alle Klassen“ wechselt das Ablegen in einer anderen Klassenspalte die Klasse (nur bei Stunden mit genau einer Klasse).
* Unterer Griff = Dauer ändern; Aufziehen auf leerer Fläche oder „+“ = neue Stunde; Klick = bearbeiten; Escape bricht das Ziehen ab.
* Überlappende Stunden einer Spalte (parallele Halbgruppen) liegen **nebeneinander** (`layoutLanes`, Spaltenzuteilung je zusammenhängendem Überlappungs-Cluster).
* Fixierte Stunden (🔒) lassen sich nicht ziehen oder in der Dauer ändern; Klick öffnet sie weiterhin.
