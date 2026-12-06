// Doku-Abgleich: Dokumentation und Code dürfen nicht auseinanderlaufen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CONFLICT_TYPES } from '../src/core/conflicts.js';
import { TABS, APP_VERSION } from '../src/core/meta.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('alle Markdown-Links in README und docs/ zeigen auf existierende Dateien', () => {
  for (const f of ['README.md', 'docs/MECHANIKEN.md', 'docs/BENUTZERHANDBUCH.md', 'docs/ARCHITEKTUR.md']) {
    const md = read(f);
    for (const m of md.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) {
      const target = resolve(dirname(new URL(`../${f}`, import.meta.url).pathname), m[1]);
      assert.ok(existsSync(target), `${f} verweist auf fehlende Datei ${m[1]}`);
    }
  }
});

test('MECHANIKEN.md beschreibt jede Konfliktart und jede Kernmechanik', () => {
  const md = read('docs/MECHANIKEN.md');
  for (const k of Object.keys(CONFLICT_TYPES)) assert.ok(md.includes(`\`${k}\``), `Konfliktart ${k} fehlt in MECHANIKEN.md`);
  for (const term of ['Anteil', 'Kurs', 'Fach + Stufe', 'Deputat', 'Vertretung', 'Hohlstunde', 'Simulated Annealing', 'Stundentafel', 'Undo', 'Fairness', 'Blockfach'])
    assert.ok(md.includes(term), `Begriff „${term}“ fehlt in MECHANIKEN.md`);
});

test('Benutzerhandbuch hat zu jedem Reiter einen Abschnitt', () => {
  const md = read('docs/BENUTZERHANDBUCH.md');
  for (const t of TABS) assert.ok(md.includes(`## ${t.label}`), `Abschnitt „${t.label}“ fehlt im Handbuch`);
});

test('README nennt die aktuelle App-Version und verlinkt alle Dokumente', () => {
  const md = read('README.md');
  assert.ok(md.includes(APP_VERSION), 'Version im README fehlt');
  for (const d of ['MECHANIKEN', 'BENUTZERHANDBUCH', 'ARCHITEKTUR']) assert.ok(md.includes(`docs/${d}.md`), d);
});
