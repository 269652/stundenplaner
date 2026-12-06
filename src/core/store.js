// Zustandscontainer mit Undo/Redo und Persistenz. Zustände sind unveränderlich:
// `commit` bekommt eine reine Funktion (alt → neu); gleicher Verweis = keine Änderung.
import { normalizeState } from './model.js';

/** localStorage kann schon beim Zugriff werfen (privater Modus, Sandbox) → dann ohne Persistenz weiterarbeiten. */
const defaultStorage = () => { try { return globalThis.localStorage; } catch { return undefined; } };

export function createStore({ initial, storage = defaultStorage(), key = 'stundenplaner.v1', limit = 100 }) {
  let state = initial;
  try {
    const saved = storage?.getItem(key);
    if (saved) state = normalizeState(JSON.parse(saved));
  } catch { /* beschädigt → Initialzustand */ }

  let past = [], future = [];
  const subs = new Set();
  const persist = () => { try { storage?.setItem(key, JSON.stringify(state)); } catch { /* Quota */ } };
  const notify = () => subs.forEach(fn => fn(state));

  return {
    getState: () => state,
    commit(fn) {
      const next = fn(state);
      if (next === state) return;
      past.push(state);
      if (past.length > limit) past = past.slice(-limit);
      future = [];
      state = next; persist(); notify();
    },
    undo() { if (!past.length) return; future.push(state); state = past.pop(); persist(); notify(); },
    redo() { if (!future.length) return; past.push(state); state = future.pop(); persist(); notify(); },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
