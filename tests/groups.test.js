import test from 'node:test';
import assert from 'node:assert/strict';
import { expandClasses, classesOfStufe, findOrCreateKurs, stufenOf } from '../src/core/groups.js';
import { miniState } from './fixtures.js';

const share = (arr, id) => arr.find(x => x.classId === id)?.share;

test('Familienklasse expandiert zu sich selbst', () => {
  const r = expandClasses(miniState(), [{ classId: 'F11', share: 1 }]);
  assert.deepEqual(r, [{ classId: 'F11', share: 1 }]);
});

test('Kurs expandiert in Mitglieder, Anteile multiplizieren sich', () => {
  const s = miniState();
  s.classes.push({ id: 'K', name: 'Rel', kind: 'kurs', stufen: [1], members: [{ classId: 'F11', share: 0.5 }, { classId: 'F12', share: 0.5 }], subjectId: 're' });
  const r = expandClasses(s, [{ classId: 'K', share: 1 }]);
  assert.equal(share(r, 'F11'), 0.5);
  assert.equal(share(r, 'F12'), 0.5);
  const half = expandClasses(s, [{ classId: 'K', share: 0.5 }]);
  assert.equal(share(half, 'F11'), 0.25);
});

test('expandClasses aggregiert doppelte Nennungen und ignoriert unbekannte Ids', () => {
  const r = expandClasses(miniState(), [{ classId: 'F11', share: 0.5 }, { classId: 'F11', share: 0.5 }, { classId: 'nope', share: 1 }]);
  assert.deepEqual(r, [{ classId: 'F11', share: 1 }]);
});

test('classesOfStufe / stufenOf', () => {
  const s = miniState();
  assert.deepEqual(classesOfStufe(s, 1).map(c => c.id), ['F11', 'F12']);
  assert.deepEqual(classesOfStufe(s, 3), []);
  assert.deepEqual(stufenOf(s, 'F11'), [1, 2]);
});

test('findOrCreateKurs bildet aus Fach + Stufe einen Kurs mit Anteil 1/#Stufen je Familie', () => {
  const { state, kursId } = findOrCreateKurs(miniState(), { subjectId: 're', stufe: 1 });
  const k = state.classes.find(c => c.id === kursId);
  assert.equal(k.kind, 'kurs');
  assert.equal(k.subjectId, 're');
  assert.deepEqual(k.stufen, [1]);
  assert.equal(k.name, 'Religion Stufe 1');
  assert.deepEqual(k.members, [{ classId: 'F11', share: 0.5 }, { classId: 'F12', share: 0.5 }]);
});

test('findOrCreateKurs ist idempotent', () => {
  const a = findOrCreateKurs(miniState(), { subjectId: 're', stufe: 1 });
  const b = findOrCreateKurs(a.state, { subjectId: 're', stufe: 1 });
  assert.equal(b.kursId, a.kursId);
  assert.equal(b.state.classes.length, a.state.classes.length);
});

test('Familie mit nur einer Stufe → Anteil 1', () => {
  const s = miniState();
  s.classes.push({ id: 'F31', name: 'F31', kind: 'familie', stufen: [3], size: 20, members: [] });
  const { state, kursId } = findOrCreateKurs(s, { subjectId: 'de', stufe: 3 });
  assert.deepEqual(state.classes.find(c => c.id === kursId).members, [{ classId: 'F31', share: 1 }]);
});

test('findOrCreateKurs ohne passende Familie wirft', () => {
  assert.throws(() => findOrCreateKurs(miniState(), { subjectId: 're', stufe: 4 }), /Stufe 4/);
});
