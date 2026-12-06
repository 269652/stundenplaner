import test from 'node:test';
import assert from 'node:assert/strict';
import { detectConflicts, wouldConflict, CONFLICT_TYPES } from '../src/core/conflicts.js';
import { miniState, les, withLessons } from './fixtures.js';

const types = cs => cs.map(c => c.type).sort();
const errors = cs => cs.filter(c => c.severity === 'error');

test('leerer Plan → keine Konflikte', () => assert.deepEqual(detectConflicts(miniState()), []));

test('Lehrer doppelt gebucht (auch bei überlappenden Doppelstunden)', () => {
  const s = withLessons(miniState(),
    les(0, 0, 2, 'de', ['F11'], ['A'], { id: 'x' }),
    les(0, 1, 2, 'ma', ['F12'], ['A'], { id: 'y' }));
  const c = detectConflicts(s).filter(c => c.type === 'TEACHER_DOUBLE');
  assert.equal(c.length, 1);
  assert.deepEqual(c[0].lessonIds.sort(), ['x', 'y']);
  assert.equal(c[0].period, 1);
  assert.equal(c[0].teacherId, 'A');
});

test('zwei Lehrer in derselben Stunde (Teamteaching) sind kein Konflikt', () => {
  const s = withLessons(miniState(), les(0, 0, 1, 'de', ['F11'], ['A', 'C']));
  assert.deepEqual(errors(detectConflicts(s)), []);
});

test('Klasse überbucht: 2 ganze Stunden gleichzeitig', () => {
  const s = withLessons(miniState(), les(1, 2, 1, 'de', ['F11'], ['A']), les(1, 2, 1, 'ma', ['F11'], ['C']));
  assert.deepEqual(types(errors(detectConflicts(s))), ['CLASS_OVERBOOKED']);
});

test('zwei halbe Gruppen parallel (Religion/Ethik über F11/F12) sind erlaubt', () => {
  const s = withLessons(miniState(),
    les(1, 2, 1, 're', [['F11', 0.5], ['F12', 0.5]], ['B']),
    les(1, 2, 1, 'et', [['F11', 0.5], ['F12', 0.5]], ['A']));
  assert.deepEqual(errors(detectConflicts(s)), []);
});

test('halbe + ganze Gruppe = 1.5 → überbucht; Kurs wird expandiert', () => {
  const s = miniState();
  s.classes.push({ id: 'K', name: 'Rel 1', kind: 'kurs', stufen: [1], subjectId: 're', members: [{ classId: 'F11', share: 0.5 }, { classId: 'F12', share: 0.5 }] });
  const s2 = withLessons(s, les(0, 3, 1, 're', ['K'], ['B']), les(0, 3, 1, 'ma', ['F11'], ['C']));
  const c = detectConflicts(s2).filter(c => c.type === 'CLASS_OVERBOOKED');
  assert.equal(c.length, 1);
  assert.equal(c[0].classId, 'F11');
});

test('Sperrzeit des Lehrers', () => {
  const s = miniState();
  s.teachers[0].blocked = [{ day: 2, period: 1 }];
  const ok = withLessons(s, les(2, 0, 1, 'de', ['F11'], ['A']));
  assert.deepEqual(detectConflicts(ok), []);
  const bad = withLessons(s, les(2, 0, 2, 'de', ['F11'], ['A']));
  assert.ok(types(detectConflicts(bad)).includes('TEACHER_BLOCKED'));
});

test('Stunde außerhalb des Rasters', () => {
  const s = withLessons(miniState(), les(0, 5, 2, 'de', ['F11'], ['A']), les(7, 0, 1, 'de', ['F12'], ['A']));
  assert.equal(detectConflicts(s).filter(c => c.type === 'OUT_OF_RANGE').length, 2);
});

test('Warnungen: fehlende Qualifikation, kein Lehrer, Deputat überschritten, Tagesmaximum, Raum', () => {
  let s = miniState();
  s.teachers[1].deputat = 1;
  s.teachers[1].maxPerDay = 1;
  s = withLessons(s,
    les(0, 0, 1, 'sp', ['F11'], ['B'], { room: 'Turnhalle' }),      // B kann kein Sport
    les(0, 0, 1, 'sp', ['F12'], ['C'], { room: 'Turnhalle' }),      // Raumdoppelung
    les(0, 1, 1, 'de', ['F11'], []),                                // kein Lehrer
    les(0, 2, 1, 're', ['F12'], ['B']));                            // B: 2 h, Deputat 1, max/Tag 1
  const t = types(detectConflicts(s));
  for (const x of ['NO_QUALIFICATION', 'NO_TEACHER', 'OVER_DEPUTAT', 'OVER_MAX_PER_DAY', 'ROOM_DOUBLE']) assert.ok(t.includes(x), x);
  assert.ok(detectConflicts(s).filter(c => ['NO_QUALIFICATION', 'NO_TEACHER', 'OVER_DEPUTAT', 'OVER_MAX_PER_DAY'].includes(c.type)).every(c => c.severity === 'warn'));
});

test('jede Konfliktart ist dokumentiert (CONFLICT_TYPES)', () => {
  for (const k of ['TEACHER_DOUBLE', 'CLASS_OVERBOOKED', 'TEACHER_BLOCKED', 'OUT_OF_RANGE', 'NO_QUALIFICATION', 'NO_TEACHER', 'OVER_DEPUTAT', 'OVER_MAX_PER_DAY', 'ROOM_DOUBLE'])
    assert.ok(CONFLICT_TYPES[k]?.label && CONFLICT_TYPES[k]?.severity, k);
});

test('wouldConflict: Probe-Verschiebung meldet nur NEUE Fehler der Stunde', () => {
  const s = withLessons(miniState(),
    les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'a' }),
    les(0, 1, 1, 'ma', ['F12'], ['C'], { id: 'b' }));
  assert.deepEqual(wouldConflict(s, 'a', { start: 2 }), []);
  const bad = wouldConflict(s, 'a', { start: 1, classes: [{ classId: 'F12', share: 1 }] });
  assert.deepEqual(types(bad), ['CLASS_OVERBOOKED']);
  const bad2 = wouldConflict(s, 'a', { teacherIds: ['C'], start: 1 });
  assert.ok(types(bad2).includes('TEACHER_DOUBLE'));
});
