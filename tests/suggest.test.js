import test from 'node:test';
import assert from 'node:assert/strict';
import { rankTeachers, autoAssignTeachers, suggestSlots, missingLessons } from '../src/core/suggest.js';
import { miniState, les, withLessons } from './fixtures.js';

const F11 = [{ classId: 'F11', share: 1 }];

test('rankTeachers: gesperrte/belegte Lehrkräfte sind nicht verfügbar, feste Klassenlehrkraft führt', () => {
  const s = withLessons(miniState(), les(0, 0, 1, 'de', ['F12'], ['A']));
  const busy = rankTeachers(s, { subjectId: 'ma', classes: F11, day: 0, start: 0, length: 1 });
  assert.equal(busy.find(r => r.teacherId === 'A').eligible, false);
  assert.equal(busy[0].teacherId, 'C');
  const free = rankTeachers(s, { subjectId: 'ma', classes: F11, day: 0, start: 1, length: 1 });
  assert.equal(free[0].teacherId, 'A', 'A ist Klassenlehrerin von F11 und qualifiziert');
  assert.equal(free.find(r => r.teacherId === 'B').qualified, false);
  assert.ok(free[0].score > free[1].score);
});

test('rankTeachers: Sperrzeit macht nicht verfügbar; ignoreLessonId blendet die eigene Stunde aus', () => {
  const s = miniState();
  s.teachers[0].blocked = [{ day: 0, period: 2 }];
  assert.equal(rankTeachers(s, { subjectId: 'de', classes: F11, day: 0, start: 2, length: 1 }).find(r => r.teacherId === 'A').eligible, false);
  const s2 = withLessons(miniState(), les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'mine' }));
  assert.equal(rankTeachers(s2, { subjectId: 'de', classes: F11, day: 0, start: 0, length: 1, ignoreLessonId: 'mine' }).find(r => r.teacherId === 'A').eligible, true);
});

test('rankTeachers: Deputat-Rest fließt ein (ausgelastete Lehrkraft rutscht ab)', () => {
  const s = miniState();
  s.teachers[0].deputat = 1; s.teachers[2].fixedClassIds = ['F11'];
  const s2 = withLessons(s, les(1, 0, 1, 'de', ['F12'], ['A']));
  const r = rankTeachers(s2, { subjectId: 'ma', classes: F11, day: 0, start: 0, length: 1 });
  assert.equal(r[0].teacherId, 'C');
});

test('autoAssignTeachers füllt nur Stunden ohne Lehrkraft', () => {
  const s = withLessons(miniState(), les(0, 0, 1, 'sp', ['F11'], [], { id: 'x' }), les(0, 1, 1, 'sp', ['F11'], ['B'], { id: 'y' }));
  const r = autoAssignTeachers(s, 'x');
  assert.deepEqual(r.lessons.find(l => l.id === 'x').teacherIds, ['C']);
  assert.deepEqual(autoAssignTeachers(s, 'y').lessons.find(l => l.id === 'y').teacherIds, ['B']);
});

test('suggestSlots: nur Slots mit freier Klasse und freier qualifizierter Lehrkraft', () => {
  const s = withLessons(miniState(), les(0, 0, 1, 'ma', ['F11'], ['C']));
  const r = suggestSlots(s, { subjectId: 'de', classes: F11, length: 1, limit: 100 });
  assert.ok(r.length > 0);
  assert.ok(!r.some(x => x.day === 0 && x.start === 0), 'Klasse belegt');
  assert.ok(r.every(x => x.teacherId === 'A'));
  assert.equal(r.length, 29);
});

test('suggestSlots bevorzugt lückenlosen Anschluss und Vormittag für Kernfächer', () => {
  const s = withLessons(miniState(), les(1, 0, 1, 'ma', ['F11'], ['C']));
  const [best] = suggestSlots(s, { subjectId: 'de', classes: F11, length: 1 });
  assert.deepEqual([best.day, best.start], [1, 1]);
});

test('suggestSlots berücksichtigt Doppelstunden', () => {
  const s = withLessons(miniState(), les(0, 1, 1, 'ma', ['F11'], ['C']));
  const r = suggestSlots(s, { subjectId: 'de', classes: F11, length: 2, limit: 100 });
  assert.ok(!r.some(x => x.day === 0 && x.start <= 1 && x.start + 2 > 1));
  assert.ok(!r.some(x => x.start + 2 > 6));
});

test('missingLessons: Soll vs. Ist über verschiedene Slots; halbe Gruppen zählen als Teilnahme', () => {
  const s = miniState();
  s.classes.push({ id: 'K', name: 'Rel 1', kind: 'kurs', stufen: [1], subjectId: 're', members: [{ classId: 'F11', share: 0.5 }, { classId: 'F12', share: 0.5 }] });
  s.curriculum = { F11: { re: 2, de: 4, ma: 2 }, F12: { re: 2 } };
  const s2 = withLessons(s,
    les(0, 0, 1, 're', ['K'], ['B']), les(1, 0, 1, 're', ['K'], ['B']),
    les(0, 1, 1, 'de', ['F11'], ['A']),
    les(0, 2, 1, 'ma', [['F11', 0.5]], ['A']), les(0, 2, 1, 'ma', [['F11', 0.5]], ['C']));
  const m = missingLessons(s2);
  const get = (c, su) => m.find(x => x.classId === c && x.subjectId === su);
  assert.equal(get('F11', 're'), undefined);
  assert.equal(get('F11', 'de').missing, 3);
  assert.equal(get('F11', 'ma').planned, 1, 'zwei parallele Hälften = 1 Stunde');
  assert.equal(get('F11', 'ma').missing, 1);
  assert.equal(get('F12', 're'), undefined);
});
