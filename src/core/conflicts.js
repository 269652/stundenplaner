// Konflikterkennung. Harte Fehler ('error') verletzen Physik/Planbarkeit,
// Warnungen ('warn') sind Hinweise (siehe docs/MECHANIKEN.md).
import { slotsOf } from './time.js';
import { expandClasses } from './groups.js';

export const CONFLICT_TYPES = {
  TEACHER_DOUBLE: { severity: 'error', label: 'Lehrkraft doppelt gebucht' },
  CLASS_OVERBOOKED: { severity: 'error', label: 'Klasse überbucht (Anteile > 100 %)' },
  TEACHER_BLOCKED: { severity: 'error', label: 'Lehrkraft in Sperrzeit' },
  OUT_OF_RANGE: { severity: 'error', label: 'Stunde außerhalb des Stundenrasters' },
  NO_QUALIFICATION: { severity: 'warn', label: 'Lehrkraft unterrichtet dieses Fach nicht' },
  NO_TEACHER: { severity: 'warn', label: 'Keine Lehrkraft zugewiesen' },
  OVER_DEPUTAT: { severity: 'warn', label: 'Deputat überschritten' },
  OVER_MAX_PER_DAY: { severity: 'warn', label: 'Tagesmaximum überschritten' },
  ROOM_DOUBLE: { severity: 'warn', label: 'Raum doppelt belegt' },
};

const EPS = 1e-9;
const mk = (type, extra) => ({ type, severity: CONFLICT_TYPES[type].severity, lessonIds: [], ...extra });

/** Anzahl belegter (Tag,Stunde)-Slots je Lehrkraft (Teamteaching zählt für jede Lehrkraft). */
export function teacherSlotSets(state) {
  const sets = new Map();
  for (const l of state.lessons) for (const t of l.teacherIds)
    for (const p of slotsOf(l)) { if (!sets.has(t)) sets.set(t, new Set()); sets.get(t).add(`${l.day}:${p}`); }
  return sets;
}

export function detectConflicts(state) {
  const out = [];
  const { days } = state.settings;
  const nP = state.settings.periods.length;
  const tMap = new Map(), cMap = new Map(), rMap = new Map();
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  const teachers = new Map(state.teachers.map(t => [t.id, t]));

  for (const l of state.lessons) {
    if (l.day < 0 || l.day >= days || l.start < 0 || l.start + l.length > nP) {
      out.push(mk('OUT_OF_RANGE', { lessonIds: [l.id], day: l.day, period: l.start, message: 'Stunde liegt außerhalb des Rasters' }));
      continue;
    }
    const expanded = expandClasses(state, l.classes);
    for (const p of slotsOf(l)) {
      for (const t of l.teacherIds) push(tMap, `${t}|${l.day}|${p}`, l.id);
      for (const c of expanded) push(cMap, `${c.classId}|${l.day}|${p}`, { id: l.id, share: c.share });
      if (l.room) push(rMap, `${l.room}|${l.day}|${p}`, l.id);
    }
    if (!l.teacherIds.length) out.push(mk('NO_TEACHER', { lessonIds: [l.id], day: l.day, period: l.start, message: 'Keine Lehrkraft zugewiesen' }));
    for (const tid of l.teacherIds) {
      const t = teachers.get(tid);
      if (!t) continue;
      if (l.subjectId && !t.subjects.includes(l.subjectId))
        out.push(mk('NO_QUALIFICATION', { lessonIds: [l.id], teacherId: tid, day: l.day, period: l.start, message: `${t.name} unterrichtet dieses Fach nicht` }));
      const hit = slotsOf(l).find(p => t.blocked.some(b => b.day === l.day && b.period === p));
      if (hit !== undefined) out.push(mk('TEACHER_BLOCKED', { lessonIds: [l.id], teacherId: tid, day: l.day, period: hit, message: `${t.name} ist hier gesperrt` }));
    }
  }

  for (const [k, ids] of tMap) {
    const uniq = [...new Set(ids)];
    if (uniq.length > 1) { const [t, d, p] = k.split('|'); out.push(mk('TEACHER_DOUBLE', { lessonIds: uniq, teacherId: t, day: +d, period: +p, message: `${teachers.get(t)?.name ?? t} unterrichtet gleichzeitig mehrere Stunden` })); }
  }
  for (const [k, items] of cMap) {
    const sum = items.reduce((a, b) => a + b.share, 0);
    if (sum > 1 + EPS) { const [c, d, p] = k.split('|'); out.push(mk('CLASS_OVERBOOKED', { lessonIds: [...new Set(items.map(i => i.id))], classId: c, day: +d, period: +p, message: `Klasse ${state.classes.find(x => x.id === c)?.name ?? c} zu ${Math.round(sum * 100)} % belegt` })); }
  }
  for (const [k, ids] of rMap) {
    const uniq = [...new Set(ids)];
    if (uniq.length > 1) { const [r, d, p] = k.split('|'); out.push(mk('ROOM_DOUBLE', { lessonIds: uniq, room: r, day: +d, period: +p, message: `Raum „${r}“ doppelt belegt` })); }
  }

  // Deputat & Tagesmaximum (verteilte Slots, Teamteaching zählt je Lehrkraft)
  const slotSets = teacherSlotSets(state);
  for (const t of state.teachers) {
    const set = slotSets.get(t.id) ?? new Set();
    if (t.deputat > 0 && set.size > t.deputat + EPS)
      out.push(mk('OVER_DEPUTAT', { teacherId: t.id, message: `${t.name}: ${set.size} h geplant, Deputat ${t.deputat} h` }));
    if (t.maxPerDay != null) {
      const perDay = {};
      for (const k of set) { const d = k.split(':')[0]; perDay[d] = (perDay[d] ?? 0) + 1; }
      for (const [d, n] of Object.entries(perDay)) if (n > t.maxPerDay)
        out.push(mk('OVER_MAX_PER_DAY', { teacherId: t.id, day: +d, message: `${t.name}: ${n} h am Tag, max. ${t.maxPerDay}` }));
    }
  }
  return out;
}

const keyOf = c => [c.type, c.teacherId, c.classId, c.room, c.day, c.period, [...c.lessonIds].sort().join(',')].join('|');

/**
 * Probe-Änderung an einer Stunde: liefert nur Konflikte, die DURCH die Änderung neu
 * entstehen und diese Stunde betreffen (Grundlage für das Live-Feedback beim Ziehen).
 */
export function wouldConflict(state, lessonId, patch) {
  const before = new Set(detectConflicts(state).map(keyOf));
  const s = structuredClone(state);
  const l = s.lessons.find(x => x.id === lessonId);
  Object.assign(l, structuredClone(patch));
  return detectConflicts(s).filter(c => c.lessonIds.includes(lessonId) && !before.has(keyOf(c)));
}
