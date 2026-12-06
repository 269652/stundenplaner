import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyState, normalizeState, validateState, newId, addItem, updateItem, removeItem } from '../src/core/model.js';
import { miniState, les, withLessons } from './fixtures.js';

test('createEmptyState hat Standard-Stundenraster und leere Sammlungen', () => {
  const s = createEmptyState();
  assert.equal(s.version, 1);
  assert.ok(s.settings.periods.length >= 6);
  for (const k of ['subjects', 'classes', 'teachers', 'lessons', 'absences', 'substitutions']) assert.deepEqual(s[k], []);
  assert.deepEqual(s.curriculum, {});
});

test('newId erzeugt eindeutige Ids mit Präfix', () => {
  const ids = new Set(Array.from({ length: 500 }, () => newId('t')));
  assert.equal(ids.size, 500);
  assert.ok([...ids][0].startsWith('t_'));
});

test('normalizeState füllt fehlende Felder und verwirft Nicht-Objekte', () => {
  const s = normalizeState({ teachers: [{ id: 'x', name: 'X' }] });
  assert.deepEqual(s.teachers[0].subjects, []);
  assert.equal(s.teachers[0].fixedShare, 0.5);
  assert.deepEqual(s.lessons, []);
  assert.throws(() => normalizeState(null));
  assert.throws(() => normalizeState('foo'));
});

test('validateState meldet hängende Referenzen', () => {
  const s = withLessons(miniState(), les(0, 0, 1, 'zz', ['nope'], ['ghost']));
  const problems = validateState(s);
  assert.ok(problems.some(p => /Fach/.test(p)));
  assert.ok(problems.some(p => /Klasse/.test(p)));
  assert.ok(problems.some(p => /Lehrer/.test(p)));
  assert.deepEqual(validateState(miniState()), []);
});

test('addItem vergibt Id, setzt Defaults und mutiert den Eingangszustand nicht', () => {
  const s0 = miniState();
  const { state, id } = addItem(s0, 'teachers', { name: 'Neu' });
  assert.equal(s0.teachers.length, 3);
  const t = state.teachers.find(x => x.id === id);
  assert.equal(t.name, 'Neu');
  assert.deepEqual(t.blocked, []);
  assert.equal(t.deputat, 0);
});

test('updateItem patcht flach', () => {
  const s = updateItem(miniState(), 'teachers', 'A', { deputat: 12 });
  assert.equal(s.teachers[0].deputat, 12);
  assert.equal(s.teachers[0].name, 'Anna Adler');
});

test('removeItem(teacher) kaskadiert in Stunden, Abwesenheiten, Vertretungen', () => {
  let s = withLessons(miniState(), les(0, 0, 1, 'de', ['F11'], ['A', 'C'], { id: 'L1' }), les(0, 1, 1, 'de', ['F12'], ['B'], { id: 'L2' }));
  s.absences.push({ id: 'ab', teacherId: 'A', from: '2026-12-07', to: '2026-12-07', reason: 'krank', note: '' });
  s.substitutions.push({ id: 'su', date: '2026-12-07', lessonId: 'L2', substituteId: 'A', type: 'vertretung' });
  s = removeItem(s, 'teachers', 'A');
  assert.deepEqual(s.lessons.find(l => l.id === 'L1').teacherIds, ['C']);
  assert.equal(s.absences.length, 0);
  assert.equal(s.substitutions.length, 0);
});

test('removeItem(class) entfernt Referenzen, Kurs-Mitglieder und leere Stunden', () => {
  let s = miniState();
  s.classes.push({ id: 'K1', name: 'Rel 1', kind: 'kurs', stufen: [1], size: 0, subjectId: 're', members: [{ classId: 'F11', share: 0.5 }, { classId: 'F12', share: 0.5 }], color: null });
  s.curriculum = { F11: { de: 5 }, F12: { de: 5 } };
  s = withLessons(s, les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'solo' }), les(0, 1, 1, 're', [['K1', 1]], ['B'], { id: 'kl' }));
  s.lessons.push(les(0, 2, 1, 'de', ['F11', 'F12'], ['A'], { id: 'two' }));
  s.substitutions.push({ id: 'su', date: '2026-12-07', lessonId: 'solo', substituteId: 'C', type: 'vertretung' });
  s = removeItem(s, 'classes', 'F11');
  assert.ok(!s.lessons.some(l => l.id === 'solo'), 'Stunde ohne Klasse entfällt');
  assert.deepEqual(s.lessons.find(l => l.id === 'two').classes.map(c => c.classId), ['F12']);
  assert.deepEqual(s.classes.find(c => c.id === 'K1').members.map(m => m.classId), ['F12']);
  assert.equal(s.curriculum.F11, undefined);
  assert.equal(s.substitutions.length, 0);
  assert.deepEqual(s.teachers.find(t => t.id === 'A').fixedClassIds, []);
});

test('removeItem(subject) löscht Stunden und Kurse dieses Fachs', () => {
  let s = miniState();
  s.classes.push({ id: 'K1', name: 'Rel 1', kind: 'kurs', stufen: [1], size: 0, subjectId: 're', members: [{ classId: 'F11', share: 0.5 }], color: null });
  s = withLessons(s, les(0, 0, 1, 're', [['K1', 1]], ['B']), les(0, 1, 1, 'de', ['F11'], ['A']));
  s.curriculum = { F11: { re: 2, de: 4 } };
  s = removeItem(s, 'subjects', 're');
  assert.equal(s.lessons.length, 1);
  assert.ok(!s.classes.some(c => c.id === 'K1'));
  assert.deepEqual(s.curriculum.F11, { de: 4 });
  assert.ok(!s.teachers.some(t => t.subjects.includes('re')));
});

test('Fächer haben blockLength (Standard 0 = Einzelstunden)', () => {
  assert.equal(normalizeState({ subjects: [{ id: 'x', name: 'X' }] }).subjects[0].blockLength, 0);
  assert.equal(addItem(miniState(), 'subjects', { name: 'Neu' }).state.subjects.at(-1).blockLength, 0);
});
