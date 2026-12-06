// Gruppenlogik: Familienklassen, Kurse (z. B. Religion über F11/F12) und Anteile.
//
// Eine Stunde referenziert Klassen mit einem Anteil (share, 1 = ganze Klasse,
// 0.5 = halbe Klasse). Ein Kurs ist eine Klasse der Art 'kurs' mit Mitgliedern
// {classId, share}. `expandClasses` löst Kurse in echte Familienklassen auf und
// multipliziert die Anteile – daran messen Konflikte und Auswertungen.

export function expandClasses(state, refs) {
  const byId = new Map(state.classes.map(c => [c.id, c]));
  const acc = new Map();
  const add = (id, share) => acc.set(id, (acc.get(id) ?? 0) + share);
  const walk = (id, share, depth) => {
    const c = byId.get(id);
    if (!c || depth > 5) return;
    if (c.kind === 'kurs') for (const m of c.members || []) walk(m.classId, share * m.share, depth + 1);
    else add(id, share);
  };
  for (const r of refs) walk(r.classId, r.share ?? 1, 0);
  return [...acc].map(([classId, share]) => ({ classId, share: Math.round(share * 1e6) / 1e6 }));
}

export const familien = state => state.classes.filter(c => c.kind !== 'kurs');
export const kurse = state => state.classes.filter(c => c.kind === 'kurs');
export const classesOfStufe = (state, stufe) => familien(state).filter(c => (c.stufen || []).includes(stufe));
export const stufenOf = (state, classId) => state.classes.find(c => c.id === classId)?.stufen ?? [];

/** Alle Stufen, die es in dieser Schule gibt (aufsteigend). */
export function allStufen(state) {
  return [...new Set(familien(state).flatMap(c => c.stufen || []))].sort((a, b) => a - b);
}

/**
 * „Klasse aus Fach + Stufe bilden“: Kurs mit allen Familien, in denen die Stufe vorkommt.
 * Anteil je Familie = 1 / Anzahl der Stufen der Familie (Familie F11 mit Stufe 1+2 → 0.5).
 * Idempotent: gleicher Fach+Stufe-Kurs wird wiederverwendet.
 */
export function findOrCreateKurs(state, { subjectId, stufe }) {
  const existing = kurse(state).find(k => k.subjectId === subjectId && k.stufen.length === 1 && k.stufen[0] === stufe);
  if (existing) return { state, kursId: existing.id };
  const fams = classesOfStufe(state, stufe);
  if (!fams.length) throw new Error(`Keine Familienklasse mit Stufe ${stufe}`);
  const subj = state.subjects.find(s => s.id === subjectId);
  const s = structuredClone(state);
  const id = `kurs_${subjectId}_${stufe}`;
  s.classes.push({
    id, kind: 'kurs', name: `${subj?.name ?? subjectId} Stufe ${stufe}`, stufen: [stufe], size: 0, subjectId, color: subj?.color ?? '#94a3b8',
    members: fams.map(f => ({ classId: f.id, share: 1 / (f.stufen.length || 1) })),
  });
  return { state: s, kursId: id };
}
