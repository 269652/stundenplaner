import test from 'node:test';
import assert from 'node:assert/strict';
import {
  absentTeacherIds, affectedLessons, substituteCandidates, setSubstitution, clearSubstitution,
  lessonStatusOn, autoAssignSubstitutes, absenceStats,
} from '../src/core/substitution.js';
import { miniState, les, withLessons } from './fixtures.js';

const MON = '2026-12-07', TUE = '2026-12-08';
const sick = (s, teacherId, from = MON, to = from) => { s.absences.push({ id: `ab${s.absences.length}`, teacherId, from, to, reason: 'krank', note: '' }); return s; };

test('absentTeacherIds berücksichtigt den Zeitraum inklusiv', () => {
  const s = sick(miniState(), 'A', MON, TUE);
  assert.ok(absentTeacherIds(s, MON).has('A'));
  assert.ok(absentTeacherIds(s, TUE).has('A'));
  assert.ok(!absentTeacherIds(s, '2026-12-09').has('A'));
});

test('affectedLessons: nur Stunden des richtigen Wochentags mit abwesender Lehrkraft', () => {
  const s = sick(withLessons(miniState(),
    les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'L1' }),
    les(1, 0, 1, 'de', ['F11'], ['A'], { id: 'L2' }),
    les(0, 1, 1, 'ma', ['F12'], ['C'], { id: 'L3' }),
    les(0, 2, 1, 'de', ['F12'], ['A', 'C'], { id: 'L4' })), 'A', MON, TUE);
  const a = affectedLessons(s, MON);
  assert.deepEqual(a.map(x => x.lesson.id).sort(), ['L1', 'L4']);
  assert.equal(a.find(x => x.lesson.id === 'L1').needsCover, true);
  assert.equal(a.find(x => x.lesson.id === 'L4').needsCover, false, 'Teamteaching: Partnerin bleibt');
  assert.deepEqual(affectedLessons(s, TUE).map(x => x.lesson.id), ['L2']);
  assert.deepEqual(affectedLessons(s, '2026-12-12'), []);
});

test('substituteCandidates: Abwesende raus, Belegte nicht frei, Qualifizierte vorn', () => {
  const s = sick(withLessons(miniState(),
    les(0, 0, 1, 'ma', ['F11'], ['A'], { id: 'L1' }),
    les(0, 0, 1, 'sp', ['F12'], ['C'], { id: 'busyC' })), 'A');
  const c = substituteCandidates(s, MON, 'L1');
  assert.ok(!c.some(x => x.teacherId === 'A'));
  assert.equal(c.find(x => x.teacherId === 'C').free, false);
  assert.equal(c[0].teacherId, 'B', 'freie Lehrkraft vor belegter, auch wenn B nicht qualifiziert ist');
  const s2 = withLessons(miniState(), les(0, 0, 1, 'ma', ['F11'], ['A'], { id: 'L1' }));
  sick(s2, 'A');
  assert.equal(substituteCandidates(s2, MON, 'L1')[0].teacherId, 'C', 'qualifiziert (Mathe) schlägt unqualifiziert');
});

test('substituteCandidates: bereits vergebene Vertretung belegt die Lehrkraft', () => {
  const s = sick(withLessons(miniState(),
    les(0, 0, 1, 'ma', ['F11'], ['A'], { id: 'L1' }),
    les(0, 0, 1, 'de', ['F12'], ['B'], { id: 'L2' })), 'A');
  sick(s, 'B');
  const s2 = setSubstitution(s, { date: MON, lessonId: 'L1', substituteId: 'C' });
  assert.equal(substituteCandidates(s2, MON, 'L2').find(x => x.teacherId === 'C').free, false);
});

test('Fairness: wer diese Woche schon vertreten hat, rutscht ab', () => {
  let s = sick(withLessons(miniState(),
    les(0, 0, 1, 'ma', ['F11'], ['A'], { id: 'L1' }),
    les(2, 4, 1, 'sp', ['F12'], ['B'], { id: 'earlier' })), 'A');
  s.teachers[0].subjects.push('ma');
  s.teachers[1].subjects.push('ma'); // B und C beide qualifiziert für Mathe
  s = setSubstitution(s, { date: '2026-12-09', lessonId: 'earlier', substituteId: 'C' });
  const c = substituteCandidates(s, MON, 'L1');
  assert.equal(c[0].teacherId, 'B');
});

test('setSubstitution ersetzt je (Datum, Stunde); clearSubstitution löscht', () => {
  let s = withLessons(miniState(), les(0, 0, 1, 'ma', ['F11'], ['A'], { id: 'L1' }));
  s = setSubstitution(s, { date: MON, lessonId: 'L1', substituteId: 'C' });
  s = setSubstitution(s, { date: MON, lessonId: 'L1', substituteId: 'B' });
  assert.equal(s.substitutions.length, 1);
  assert.equal(s.substitutions[0].substituteId, 'B');
  s = clearSubstitution(s, MON, 'L1');
  assert.equal(s.substitutions.length, 0);
});

test('lessonStatusOn: normal / offen / vertretung / entfall', () => {
  let s = sick(withLessons(miniState(),
    les(0, 0, 1, 'ma', ['F11'], ['A'], { id: 'L1' }),
    les(0, 1, 1, 'ma', ['F12'], ['C'], { id: 'L2' })), 'A');
  const st = (id, d = MON) => lessonStatusOn(s, d, s.lessons.find(l => l.id === id));
  assert.equal(st('L2').status, 'normal');
  assert.equal(st('L1').status, 'offen');
  assert.equal(st('L1', TUE).status, 'normal');
  s = setSubstitution(s, { date: MON, lessonId: 'L1', substituteId: 'C' });
  assert.deepEqual([st('L1').status, st('L1').teacherIds], ['vertretung', ['C']]);
  s = setSubstitution(s, { date: MON, lessonId: 'L1', substituteId: null, type: 'entfall' });
  assert.deepEqual([st('L1').status, st('L1').teacherIds], ['entfall', []]);
});

test('autoAssignSubstitutes: zwei Ausfälle, eine freie Lehrkraft → 1 zugewiesen, 1 offen', () => {
  const s = withLessons(miniState(),
    les(0, 0, 1, 'ma', ['F11'], ['A'], { id: 'L1' }),
    les(0, 0, 1, 'de', ['F12'], ['B'], { id: 'L2' }));
  sick(s, 'A'); sick(s, 'B');
  const r = autoAssignSubstitutes(s, MON);
  assert.equal(r.assigned, 1);
  assert.equal(r.unresolved.length, 1);
  assert.equal(r.state.substitutions[0].substituteId, 'C');
});

test('absenceStats zählt Tage, betroffene und gedeckte Stunden', () => {
  let s = sick(withLessons(miniState(),
    les(0, 0, 1, 'ma', ['F11'], ['A'], { id: 'L1' }),
    les(0, 1, 1, 'de', ['F11'], ['A'], { id: 'L2' }),
    les(0, 2, 1, 'de', ['F11'], ['A'], { id: 'L3' })), 'A', MON, TUE);
  s = setSubstitution(s, { date: MON, lessonId: 'L1', substituteId: 'C' });
  s = setSubstitution(s, { date: MON, lessonId: 'L2', substituteId: null, type: 'entfall' });
  const st = absenceStats(s, MON, '2026-12-11');
  assert.equal(st.totalDays, 2);
  assert.equal(st.affectedHours, 3);
  assert.equal(st.covered, 1);
  assert.equal(st.cancelled, 1);
  assert.equal(st.open, 1);
  assert.equal(st.perTeacher.find(x => x.teacherId === 'A').days, 2);
  assert.equal(st.byReason.krank, 2);
});
