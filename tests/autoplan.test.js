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
