import { normalizeState, validateState } from './model.js';

export const exportJSON = state => JSON.stringify(state, null, 2);

/** Liest eine exportierte Datei. `problems` listet hängende Referenzen (leer = sauber). */
export function importJSON(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('Keine gültige JSON-Datei'); }
  const state = normalizeState(raw);
  return { state, problems: validateState(state) };
}
