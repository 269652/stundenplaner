import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoState } from '../src/core/demo.js';
import { validateState } from '../src/core/model.js';
import { detectConflicts } from '../src/core/conflicts.js';
import { missingLessons } from '../src/core/suggest.js';
import { teacherStats } from '../src/core/analytics.js';

const demo = createDemoState();

test('Demo-Daten sind konsistent und realistisch groß', () => {
  assert.deepEqual(validateState(demo), []);
  assert.ok(demo.classes.filter(c => c.kind === 'familie').length >= 4);
  assert.ok(demo.teachers.length >= 8);
  assert.ok(demo.classes.some(c => c.kind === 'kurs'), 'Religion/Ethik-Kurse über halbe Klassen');
  assert.ok(demo.absences.length >= 1);
});

test('Demo-Plan ist vollständig und frei von harten Konflikten', () => {
  assert.deepEqual(detectConflicts(demo).filter(c => c.severity === 'error'), []);
  assert.deepEqual(missingLessons(demo), []);
});

test('Demo: kein Lehrer über Deputat', () => {
  for (const t of teacherStats(demo)) assert.ok(t.planned <= t.deputat + 1e-9, `${t.name} ${t.planned}/${t.deputat}`);
});
