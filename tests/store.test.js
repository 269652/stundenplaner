import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/core/store.js';
import { exportJSON, importJSON } from '../src/core/io.js';
import { miniState, les, withLessons } from './fixtures.js';

const memStorage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), m }; };

test('commit/undo/redo', () => {
  const st = createStore({ initial: miniState(), storage: memStorage() });
  assert.equal(st.canUndo(), false);
  st.commit(s => withLessons(s, les(0, 0, 1, 'de', ['F11'], ['A'])));
  assert.equal(st.getState().lessons.length, 1);
  assert.equal(st.canUndo(), true);
  st.undo();
  assert.equal(st.getState().lessons.length, 0);
  assert.equal(st.canRedo(), true);
  st.redo();
  assert.equal(st.getState().lessons.length, 1);
  st.undo();
  st.commit(s => withLessons(s, les(1, 0, 1, 'de', ['F11'], ['A'])));
  assert.equal(st.canRedo(), false, 'neue Änderung verwirft Redo-Zweig');
});

test('commit ohne Änderung erzeugt keinen History-Eintrag und keine Benachrichtigung', () => {
  const st = createStore({ initial: miniState(), storage: memStorage() });
  let n = 0; st.subscribe(() => n++);
  st.commit(s => s);
  assert.equal(n, 0);
  assert.equal(st.canUndo(), false);
});

test('subscribe/unsubscribe', () => {
  const st = createStore({ initial: miniState(), storage: memStorage() });
  let n = 0; const off = st.subscribe(() => n++);
  st.commit(s => withLessons(s, les(0, 0, 1, 'de', ['F11'], ['A'])));
  off();
  st.commit(s => withLessons(s, les(1, 0, 1, 'de', ['F11'], ['A'])));
  assert.equal(n, 1);
});

test('Persistenz in Storage und Wiederladen', () => {
  const storage = memStorage();
  const a = createStore({ initial: miniState(), storage, key: 'k' });
  a.commit(s => withLessons(s, les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'persist' })));
  const b = createStore({ initial: miniState(), storage, key: 'k' });
  assert.ok(b.getState().lessons.some(l => l.id === 'persist'));
});

test('beschädigter Storage fällt auf Initialzustand zurück', () => {
  const storage = memStorage(); storage.setItem('k', '{kaputt');
  const st = createStore({ initial: miniState(), storage, key: 'k' });
  assert.equal(st.getState().teachers.length, 3);
});

test('History ist begrenzt', () => {
  const st = createStore({ initial: miniState(), storage: memStorage(), limit: 5 });
  for (let i = 0; i < 20; i++) st.commit(s => withLessons(s, les(0, 0, 1, 'de', ['F11'], ['A'])));
  let n = 0; while (st.canUndo()) { st.undo(); n++; }
  assert.equal(n, 5);
});

test('Export/Import Rundlauf; fehlerhafte Datei wird abgelehnt', () => {
  const s = withLessons(miniState(), les(0, 0, 1, 'de', ['F11'], ['A'], { id: 'x' }));
  const r = importJSON(exportJSON(s));
  assert.deepEqual(r.problems, []);
  assert.equal(r.state.lessons[0].id, 'x');
  assert.throws(() => importJSON('nope'), /JSON/);
  const bad = JSON.parse(exportJSON(s)); bad.lessons[0].teacherIds = ['ghost'];
  assert.ok(importJSON(JSON.stringify(bad)).problems.length > 0);
});

test('läuft ohne Absturz, wenn localStorage schon beim Zugriff wirft (privater Modus / Sandbox)', () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  try {
    const st = createStore({ initial: miniState() });
    st.commit(s => withLessons(s, les(0, 0, 1, 'de', ['F11'], ['A'])));
    assert.equal(st.getState().lessons.length, 1);
    st.undo();
    assert.equal(st.getState().lessons.length, 0);
  } finally {
    if (desc) Object.defineProperty(globalThis, 'localStorage', desc); else delete globalThis.localStorage;
  }
});
