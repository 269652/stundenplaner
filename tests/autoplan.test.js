import test from 'node:test';
import assert from 'node:assert/strict';
import { autoFill } from '../src/core/autoplan.js';
import { detectConflicts } from '../src/core/conflicts.js';
import { missingLessons } from '../src/core/suggest.js';
import { miniState } from './fixtures.js';

test('autoFill plant alle fehlenden Stunden ohne harte Konflikte', () => {
  const s = miniState();
  s.curriculum = { F11: { de: 3, ma: 2 }, F12: { de: 3, ma: 2 } };
  const r = autoFill(s);
  assert.equal(r.failed.length, 0);
  assert.equal(r.placed, 10);
  assert.equal(r.state.lessons.length, 10);
  assert.deepEqual(detectConflicts(r.state).filter(c => c.severity === 'error'), []);
  assert.deepEqual(missingLessons(r.state), []);
  assert.equal(s.lessons.length, 0, 'Eingabe bleibt unverändert');
});

test('autoFill respektiert das Deputat und meldet Unplanbares', () => {
  const s = miniState();
  s.curriculum = { F11: { sp: 20 } }; // nur C kann Sport, Deputat 8
  const r = autoFill(s);
  assert.equal(r.placed, 8);
  assert.equal(r.failed.reduce((a, f) => a + f.count, 0), 12);
  assert.deepEqual(detectConflicts(r.state).filter(c => c.severity === 'error'), []);
});

test('autoFill ist deterministisch', () => {
  const s = miniState();
  s.curriculum = { F11: { de: 3, ma: 2 }, F12: { de: 3, ma: 2 } };
  const sig = st => st.lessons.map(l => `${l.day}.${l.start}.${l.subjectId}.${l.classes[0].classId}.${l.teacherIds}`).join('|');
  assert.equal(sig(autoFill(s).state), sig(autoFill(s).state));
});

import { chunkLength } from '../src/core/suggest.js';

const withBlock = (n, subject = 'de') => { const s = miniState(); s.subjects.find(x => x.id === subject).blockLength = n; return s; };

test('chunkLength: Blockfach liefert Blocklänge, Rest kürzer, normales Fach 1', () => {
  assert.equal(chunkLength({ blockLength: 3 }, 5), 3);
  assert.equal(chunkLength({ blockLength: 3 }, 2), 2);
  assert.equal(chunkLength({ blockLength: 0 }, 5), 1);
  assert.equal(chunkLength({}, 5), 1);
  assert.equal(chunkLength(undefined, 5), 1);
});

test('autoFill plant Blockfächer als zusammenhängende Blöcke mit einer Lehrkraft', () => {
  const s = withBlock(2); s.curriculum = { F11: { de: 4 } };
  const r = autoFill(s);
  assert.deepEqual(r.state.lessons.map(l => l.length), [2, 2]);
  assert.equal(new Set(r.state.lessons.map(l => l.day)).size, 2, 'Blöcke auf verschiedenen Tagen');
  assert.ok(r.state.lessons.every(l => l.teacherIds.length === 1));
  assert.deepEqual(detectConflicts(r.state).filter(c => c.severity === 'error'), []);
  assert.deepEqual(missingLessons(r.state), []);
  assert.equal(r.placed, 4, 'placed zählt Stunden');
});

test('autoFill: Rest eines Blockfachs wird kürzer (5 h bei Block 2 → 2+2+1)', () => {
  const s = withBlock(2); s.curriculum = { F11: { de: 5 } };
  const r = autoFill(s);
  assert.deepEqual(r.state.lessons.map(l => l.length).sort(), [1, 2, 2]);
  assert.deepEqual(missingLessons(r.state), []);
});

test('autoFill fällt auf kürzere Blöcke zurück, wenn kein Platz für die volle Länge ist', () => {
  const s = withBlock(3); s.curriculum = { F11: { de: 3 } };
  s.teachers[0].blocked = [0, 1, 2, 3, 4].flatMap(d => [1, 3, 4, 5].map(p => ({ day: d, period: p }))); // nur Std. 1 und 3 frei → nie 3 am Stück
  const r = autoFill(s);
  assert.ok(r.state.lessons.every(l => l.length < 3));
  assert.deepEqual(missingLessons(r.state), []);
});
