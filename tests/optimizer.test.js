import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleCost, optimize } from '../src/core/optimizer.js';
import { detectConflicts } from '../src/core/conflicts.js';
import { miniState, les, withLessons } from './fixtures.js';

const hard = s => detectConflicts(s).filter(c => c.severity === 'error');

test('scheduleCost: Konflikte teuer, Hohlstunden günstiger, leerer Plan = 0', () => {
  assert.equal(scheduleCost(miniState()).total, 0);
  const dbl = withLessons(miniState(), les(0, 0, 1, 'de', ['F11'], ['A']), les(0, 0, 1, 'ma', ['F12'], ['A']));
  const gap = withLessons(miniState(), les(0, 0, 1, 'de', ['F11'], ['A']), les(0, 2, 1, 'ma', ['F12'], ['A']));
  assert.ok(scheduleCost(dbl).parts.teacherDouble > 0);
  assert.ok(scheduleCost(gap).parts.teacherGaps > 0);
  assert.ok(scheduleCost(dbl).total > scheduleCost(gap).total);
});

test('optimize löst Lehrer- und Klassenkonflikte auf', () => {
  const s = withLessons(miniState(),
    les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'a' }),
    les(0, 0, 1, 'ma', ['F12'], ['A'], { id: 'b' }),
    les(0, 0, 1, 'ma', ['F11'], ['C'], { id: 'c' }));
  assert.ok(hard(s).length >= 2);
  const r = optimize(s, { iterations: 3000, seed: 7 });
  assert.deepEqual(hard(r.state), []);
  assert.ok(r.after < r.before);
});

test('optimize schließt Lücken im Lehrertag', () => {
  const s = withLessons(miniState(),
    les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'a' }),
    les(0, 4, 1, 'de', ['F12'], ['A'], { id: 'b' }));
  const r = optimize(s, { iterations: 4000, seed: 3 });
  assert.equal(scheduleCost(r.state).parts.teacherGaps, 0);
});

test('optimize fasst gesperrte Stunden nicht an und ist deterministisch', () => {
  const s = withLessons(miniState(),
    les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'a', locked: true }),
    les(0, 0, 1, 'ma', ['F12'], ['A'], { id: 'b' }));
  const r1 = optimize(s, { iterations: 1500, seed: 11 });
  const r2 = optimize(s, { iterations: 1500, seed: 11 });
  const a = r1.state.lessons.find(l => l.id === 'a');
  assert.deepEqual([a.day, a.start], [0, 0]);
  assert.deepEqual(r1.state.lessons, r2.state.lessons);
  assert.equal(s.lessons.find(l => l.id === 'b').start, 0, 'Eingabe unverändert');
});

test('optimize mit iterations=0 ändert nichts; nie schlechter als vorher', () => {
  const s = withLessons(miniState(), les(0, 0, 1, 'de', ['F11'], ['A']), les(2, 3, 1, 'ma', ['F12'], ['C']));
  assert.deepEqual(optimize(s, { iterations: 0 }).state, s);
  const r = optimize(s, { iterations: 500, seed: 5 });
  assert.ok(r.after <= r.before);
});

test('optimize mit teacherId bewegt nur Stunden dieser Lehrkraft', () => {
  const s = withLessons(miniState(),
    les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'a' }),
    les(0, 4, 1, 'de', ['F12'], ['A'], { id: 'a2' }),
    les(0, 0, 1, 'ma', ['F12'], ['C'], { id: 'c' }),
    les(0, 5, 1, 'ma', ['F11'], ['C'], { id: 'c2' }));
  const r = optimize(s, { iterations: 2000, seed: 2, teacherId: 'A' });
  for (const id of ['c', 'c2']) {
    const o = s.lessons.find(l => l.id === id), n = r.state.lessons.find(l => l.id === id);
    assert.deepEqual([n.day, n.start], [o.day, o.start]);
  }
});
