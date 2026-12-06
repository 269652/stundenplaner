import test from 'node:test';
import assert from 'node:assert/strict';
import { teacherStats, classStats, subjectStats, slotHeatmap, overview } from '../src/core/analytics.js';
import { miniState, les, withLessons } from './fixtures.js';

test('teacherStats: fest vs. variabel, Hohlstunden, Tagesverteilung, Soll-Aufteilung', () => {
  const s = withLessons(miniState(),
    les(0, 0, 1, 'de', ['F11'], ['A']),
    les(0, 3, 1, 'ma', ['F12'], ['A']),
    les(1, 0, 2, 'de', ['F11'], ['A']));
  const a = teacherStats(s).find(t => t.id === 'A');
  assert.equal(a.planned, 4);
  assert.equal(a.fixedHours, 3);
  assert.equal(a.variableHours, 1);
  assert.equal(a.fixedTarget, 5);
  assert.equal(a.variableTarget, 5);
  assert.equal(a.diff, -6);
  assert.deepEqual(a.perDay, [2, 2, 0, 0, 0]);
  assert.equal(a.gaps, 2);
  assert.equal(a.daysWorked, 2);
});

test('teacherStats: Vertretungen und Abwesenheitstage', () => {
  let s = withLessons(miniState(), les(0, 0, 2, 'de', ['F12'], ['C'], { id: 'x' }));
  s.absences.push({ id: 'ab', teacherId: 'A', from: '2026-12-07', to: '2026-12-09', reason: 'krank', note: '' });
  s.substitutions.push({ id: 'v', date: '2026-12-07', lessonId: 'x', substituteId: 'A', type: 'vertretung' });
  const a = teacherStats(s, { from: '2026-12-07', to: '2026-12-11' }).find(t => t.id === 'A');
  assert.equal(a.absentDays, 3);
  assert.equal(a.subsDone, 2, 'Doppelstunde = 2 Vertretungsstunden');
});

test('classStats: Ist/Soll je Fach, Tagesverteilung, Lücken', () => {
  const s = withLessons(miniState(),
    les(0, 0, 1, 'de', ['F11'], ['A']), les(0, 1, 1, 'de', ['F11'], ['A']), les(0, 3, 1, 'ma', ['F11'], ['C']));
  s.curriculum = { F11: { de: 3, ma: 1 } };
  const c = classStats(s).find(x => x.id === 'F11');
  const de = c.perSubject.find(x => x.subjectId === 'de');
  assert.deepEqual([de.planned, de.target, de.diff], [2, 3, -1]);
  assert.equal(c.total, 3);
  assert.equal(c.targetTotal, 4);
  assert.equal(c.missing, 1);
  assert.deepEqual(c.perDay, [3, 0, 0, 0, 0]);
  assert.equal(c.gaps, 1);
  assert.ok(!classStats(s).some(x => x.kind === 'kurs'), 'Kurse sind keine eigenen Auswertungszeilen');
});

test('subjectStats: Stunden gesamt und je Stufe', () => {
  const s = withLessons(miniState(), les(0, 0, 2, 'de', ['F11'], ['A']), les(1, 0, 1, 'de', ['F12'], ['A']));
  const de = subjectStats(s).find(x => x.subjectId === 'de');
  assert.equal(de.lessonHours, 3);
  assert.equal(de.lessons, 2);
  assert.equal(de.byStufe[1], 3);
  assert.equal(de.byStufe[2], 3);
});

test('slotHeatmap: Auslastung je Tag × Stunde', () => {
  const s = withLessons(miniState(), les(0, 0, 1, 'de', ['F11'], ['A']), les(0, 0, 1, 'ma', ['F12'], ['C']));
  const h = slotHeatmap(s);
  assert.equal(h.teachers.length, 5);
  assert.equal(h.teachers[0].length, 6);
  assert.equal(h.teachers[0][0], 2);
  assert.equal(h.classes[0][0], 2);
  assert.equal(h.teachers[1][0], 0);
});

test('overview: Kennzahlen', () => {
  const s = withLessons(miniState(), les(0, 0, 1, 'de', ['F11'], ['A']), les(0, 0, 1, 'de', ['F11'], ['A']));
  s.curriculum = { F11: { de: 4 } };
  const o = overview(s);
  assert.equal(o.teachers, 3);
  assert.equal(o.classes, 2);
  assert.equal(o.lessons, 2);
  assert.ok(o.errors >= 2);
  assert.equal(o.missingHours, 3);
});
