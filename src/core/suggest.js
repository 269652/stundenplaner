// Vorschläge: Lehrkräfte-Ranking, freie Slots, Soll/Ist der Stundentafel.
import { slotsOf } from './time.js';
import { expandClasses, familien } from './groups.js';

const EPS = 1e-9;
const key = (...a) => a.join('|');

/** Belegungsindex des aktuellen Plans (optional ohne eine Stunde). */
export function buildOccupancy(state, ignoreLessonId = null) {
  const o = { teacherBusy: new Set(), classLoad: new Map(), teacherHours: new Map(), teacherDay: new Map(), teacherPeriods: new Map(), classPeriods: new Map(), classSubjects: new Map() };
  const nP = state.settings.periods.length;
  for (const l of state.lessons) {
    if (l.id === ignoreLessonId || l.start < 0 || l.start + l.length > nP) continue;
    const exp = expandClasses(state, l.classes);
    for (const p of slotsOf(l)) {
      for (const t of l.teacherIds) {
        if (o.teacherBusy.has(key(t, l.day, p))) continue;
        o.teacherBusy.add(key(t, l.day, p));
        o.teacherHours.set(t, (o.teacherHours.get(t) ?? 0) + 1);
        o.teacherDay.set(key(t, l.day), (o.teacherDay.get(key(t, l.day)) ?? 0) + 1);
        if (!o.teacherPeriods.has(key(t, l.day))) o.teacherPeriods.set(key(t, l.day), new Set());
        o.teacherPeriods.get(key(t, l.day)).add(p);
      }
      for (const c of exp) {
        o.classLoad.set(key(c.classId, l.day, p), (o.classLoad.get(key(c.classId, l.day, p)) ?? 0) + c.share);
        if (!o.classPeriods.has(key(c.classId, l.day))) o.classPeriods.set(key(c.classId, l.day), new Set());
        o.classPeriods.get(key(c.classId, l.day)).add(p);
        if (l.subjectId) {
          if (!o.classSubjects.has(key(c.classId, l.day))) o.classSubjects.set(key(c.classId, l.day), new Map());
          const m = o.classSubjects.get(key(c.classId, l.day));
          m.set(l.subjectId, (m.get(l.subjectId) ?? 0) + 1);
        }
      }
    }
  }
  return o;
}

/**
 * Rangliste aller Lehrkräfte für einen Slot. `eligible` = zeitlich möglich (frei, keine Sperrzeit,
 * Tagesmaximum eingehalten). Der Score gewichtet Qualifikation, Klassenlehrer-Bindung, Stufe,
 * Anschluss an vorhandene Stunden und Deputat-Rest (siehe docs/MECHANIKEN.md).
 */
export function rankTeachers(state, { subjectId, classes, day, start, length = 1, ignoreLessonId = null, _occ = null }) {
  const occ = _occ ?? buildOccupancy(state, ignoreLessonId);
  const exp = expandClasses(state, classes);
  const stufen = new Set(exp.flatMap(c => state.classes.find(x => x.id === c.classId)?.stufen ?? []));
  const periods = Array.from({ length }, (_, i) => start + i);
  return state.teachers.map(t => {
    const busy = periods.some(p => occ.teacherBusy.has(key(t.id, day, p)) || t.blocked.some(b => b.day === day && b.period === p));
    const dayHours = occ.teacherDay.get(key(t.id, day)) ?? 0;
    const overDay = t.maxPerDay != null && dayHours + length > t.maxPerDay;
    const qualified = !subjectId || t.subjects.includes(subjectId);
    const fixed = exp.some(c => t.fixedClassIds.includes(c.classId));
    const hours = occ.teacherHours.get(t.id) ?? 0;
    const remaining = t.deputat > 0 ? t.deputat - hours : Infinity;
    const withinDeputat = t.deputat <= 0 || remaining >= length - EPS;
    const mine = occ.teacherPeriods.get(key(t.id, day));
    const adjacent = mine && (mine.has(start - 1) || mine.has(start + length));
    let score = 0; const reasons = [];
    if (qualified) { score += 50; reasons.push('Fach'); }
    if (fixed) { score += 30; reasons.push('Klassenlehrkraft'); }
    if ([...stufen].some(s => t.stufen.includes(s))) { score += 15; reasons.push('Stufe'); }
    if (adjacent) { score += 4; reasons.push('Anschluss'); }
    if (t.deputat > 0) score += withinDeputat ? Math.min(10, remaining) : -40;
    return { teacherId: t.id, eligible: !busy && !overDay, free: !busy, qualified, withinDeputat, score, reasons };
  }).sort((a, b) => (b.eligible - a.eligible) || (b.score - a.score) || a.teacherId.localeCompare(b.teacherId));
}

/** Trägt für eine Stunde ohne Lehrkraft die beste qualifizierte, freie Lehrkraft ein. */
export function autoAssignTeachers(state, lessonId) {
  const l = state.lessons.find(x => x.id === lessonId);
  if (!l || l.teacherIds.length) return state;
  const best = rankTeachers(state, { subjectId: l.subjectId, classes: l.classes, day: l.day, start: l.start, length: l.length, ignoreLessonId: l.id })
    .find(r => r.eligible && r.qualified);
  if (!best) return state;
  const s = structuredClone(state);
  s.lessons.find(x => x.id === lessonId).teacherIds = [best.teacherId];
  return s;
}

/** Beste freie Zeitfenster für eine neue Stunde (Klasse frei + passende Lehrkraft frei). */
export function suggestSlots(state, { subjectId, classes, length = 1, teacherIds = null, ignoreLessonId = null, limit = 8, respectDeputat = false }) {
  const occ = buildOccupancy(state, ignoreLessonId);
  const exp = expandClasses(state, classes);
  const subj = state.subjects.find(s => s.id === subjectId);
  const nP = state.settings.periods.length;
  const out = [];
  for (let day = 0; day < state.settings.days; day++) {
    for (let start = 0; start + length <= nP; start++) {
      const periods = Array.from({ length }, (_, i) => start + i);
      if (exp.some(c => periods.some(p => (occ.classLoad.get(key(c.classId, day, p)) ?? 0) + c.share > 1 + EPS))) continue;
      const ranked = rankTeachers(state, { subjectId, classes, day, start, length, _occ: occ });
      let pick;
      if (teacherIds?.length) {
        const rs = teacherIds.map(id => ranked.find(r => r.teacherId === id));
        if (rs.some(r => !r || !r.eligible || (respectDeputat && !r.withinDeputat))) continue;
        pick = rs[0];
      } else {
        pick = ranked.find(r => r.eligible && r.qualified && (!respectDeputat || r.withinDeputat));
        if (!pick) continue;
      }
      let score = 100 + pick.score * 0.1;
      score += subj?.preferMorning ? (nP - start) * 3 : start;
      for (const c of exp) {
        const mine = occ.classPeriods.get(key(c.classId, day));
        if (mine?.size) {
          const adj = mine.has(start - 1) || mine.has(start + length);
          score += adj ? 8 : -15;
          score -= 2 * mine.size;
          if (subjectId && occ.classSubjects.get(key(c.classId, day))?.has(subjectId)) score -= 12;
        }
      }
      out.push({ day, start, length, teacherId: pick.teacherId, score: Math.round(score * 100) / 100 });
    }
  }
  out.sort((a, b) => b.score - a.score || a.day - b.day || a.start - b.start);
  return out.slice(0, limit);
}

/** Soll/Ist je Familienklasse und Fach (Ist = Anzahl verschiedener Slots mit Teilnahme). */
export function plannedSlots(state) {
  const map = new Map(); // `${classId}|${subjectId}` → Set(slot)
  const nP = state.settings.periods.length;
  for (const l of state.lessons) {
    if (!l.subjectId || l.start < 0 || l.start + l.length > nP) continue;
    for (const c of expandClasses(state, l.classes)) {
      if (c.share <= 0) continue;
      const k = key(c.classId, l.subjectId);
      if (!map.has(k)) map.set(k, new Set());
      for (const p of slotsOf(l)) map.get(k).add(`${l.day}:${p}`);
    }
  }
  return map;
}

export function missingLessons(state) {
  const planned = plannedSlots(state);
  const out = [];
  for (const f of familien(state)) {
    for (const [subjectId, target] of Object.entries(state.curriculum[f.id] ?? {})) {
      const n = planned.get(key(f.id, subjectId))?.size ?? 0;
      if (n < target) out.push({ classId: f.id, subjectId, target, planned: n, missing: target - n });
    }
  }
  return out;
}

/** Länge der nächsten zu planenden Einheit: Blockfach (z. B. Freiarbeit) am Stück, sonst Einzelstunde. */
export const chunkLength = (subject, missing) => (subject?.blockLength > 1 ? Math.max(1, Math.min(subject.blockLength, missing)) : 1);
