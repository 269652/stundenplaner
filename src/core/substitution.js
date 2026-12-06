// Abwesenheiten & Vertretungen. Der Stundenplan ist ein wiederkehrender Wochenplan;
// Abwesenheiten und Vertretungen sind datiert und legen sich als Schicht darüber.
import { dayIndexOf, addDays, mondayOf, slotsOf, datesBetween } from './time.js';
import { expandClasses } from './groups.js';
import { teacherSlotSets } from './conflicts.js';
import { newId } from './model.js';

export function absentTeacherIds(state, date) {
  return new Set(state.absences.filter(a => a.from <= date && date <= a.to).map(a => a.teacherId));
}

const subFor = (state, date, lessonId) => state.substitutions.find(v => v.date === date && v.lessonId === lessonId);
const overlaps = (a, b) => a.start < b.start + b.length && b.start < a.start + a.length;

/**
 * Status einer Stunde an einem Datum:
 * normal | teilbesetzt (Teamteaching, Partner da) | offen (Vertretung nötig) | vertretung | entfall
 */
export function lessonStatusOn(state, date, lesson) {
  const base = { status: 'normal', teacherIds: lesson.teacherIds, absentIds: [], substituteId: null };
  if (dayIndexOf(date) !== lesson.day) return base;
  const absent = absentTeacherIds(state, date);
  const absentIds = lesson.teacherIds.filter(t => absent.has(t));
  if (!absentIds.length) return base;
  const present = lesson.teacherIds.filter(t => !absent.has(t));
  const sub = subFor(state, date, lesson.id);
  if (sub?.type === 'entfall') return { status: 'entfall', teacherIds: [], absentIds, substituteId: null };
  if (sub?.substituteId) return { status: 'vertretung', teacherIds: [...present, sub.substituteId], absentIds, substituteId: sub.substituteId };
  if (present.length) return { status: 'teilbesetzt', teacherIds: present, absentIds, substituteId: null };
  return { status: 'offen', teacherIds: [], absentIds, substituteId: null };
}

/** Stunden eines Tages, an denen mindestens eine Lehrkraft fehlt. */
export function affectedLessons(state, date) {
  const d = dayIndexOf(date);
  if (d === null) return [];
  return state.lessons
    .filter(l => l.day === d)
    .map(l => ({ lesson: l, ...lessonStatusOn(state, date, l) }))
    .filter(x => x.absentIds.length)
    .map(x => ({ ...x, needsCover: x.status === 'offen' || x.status === 'vertretung' || x.status === 'entfall' }))
    .sort((a, b) => a.lesson.start - b.lesson.start);
}

function weekSubHours(state, date, teacherId) {
  const mon = mondayOf(date), fri = addDays(mon, 4);
  return state.substitutions
    .filter(v => v.type === 'vertretung' && v.substituteId === teacherId && v.date >= mon && v.date <= fri)
    .reduce((n, v) => n + (state.lessons.find(l => l.id === v.lessonId)?.length ?? 0), 0);
}

/**
 * Kandidaten für eine Vertretung. Nicht abwesend, nicht Teil der Stunde. `free` = zur Zeit
 * der Stunde tatsächlich verfügbar. Score: frei (100) + Fach (40) + Klassenlehrkraft (35) + Stufe (15)
 * + Deputat-Rest (≤10) − 10 je diese Woche bereits geleisteter Vertretungsstunde (Fairness).
 */
export function substituteCandidates(state, date, lessonId) {
  const lesson = state.lessons.find(l => l.id === lessonId);
  const d = dayIndexOf(date);
  const absent = absentTeacherIds(state, date);
  const exp = expandClasses(state, lesson.classes);
  const stufen = new Set(exp.flatMap(c => state.classes.find(x => x.id === c.classId)?.stufen ?? []));
  const slotSets = teacherSlotSets(state);
  const dayLessons = state.lessons.filter(l => l.day === d && l.id !== lesson.id);
  const dayCover = state.substitutions.filter(v => v.date === date && v.type === 'vertretung' && v.substituteId && v.lessonId !== lesson.id)
    .map(v => ({ v, l: state.lessons.find(x => x.id === v.lessonId) })).filter(x => x.l);

  return state.teachers
    .filter(t => !absent.has(t.id) && !lesson.teacherIds.includes(t.id))
    .map(t => {
      const busyRegular = dayLessons.some(l => l.teacherIds.includes(t.id) && overlaps(l, lesson) && lessonStatusOn(state, date, l).status !== 'entfall');
      const busyCover = dayCover.some(x => x.v.substituteId === t.id && overlaps(x.l, lesson));
      const blocked = slotsOf(lesson).some(p => t.blocked.some(b => b.day === d && b.period === p));
      const free = !busyRegular && !busyCover && !blocked;
      const qualified = !lesson.subjectId || t.subjects.includes(lesson.subjectId);
      const fixed = exp.some(c => t.fixedClassIds.includes(c.classId));
      const reasons = [];
      let score = free ? 100 : 0;
      if (qualified) { score += 40; reasons.push('Fach'); }
      if (fixed) { score += 35; reasons.push('Klassenlehrkraft'); }
      if ([...stufen].some(s => t.stufen.includes(s))) { score += 15; reasons.push('Stufe'); }
      if (t.deputat > 0) score += Math.max(0, Math.min(10, t.deputat - (slotSets.get(t.id)?.size ?? 0)));
      const subs = weekSubHours(state, date, t.id);
      score -= 10 * subs;
      if (subs) reasons.push(`${subs} h Vertretung diese Woche`);
      if (!free) reasons.push(blocked ? 'gesperrt' : 'belegt');
      return { teacherId: t.id, free, qualified, fixed, score, reasons };
    })
    .sort((a, b) => (b.free - a.free) || (b.score - a.score) || a.teacherId.localeCompare(b.teacherId));
}

export function setSubstitution(state, { date, lessonId, substituteId = null, type = 'vertretung' }) {
  const s = structuredClone(state);
  s.substitutions = s.substitutions.filter(v => !(v.date === date && v.lessonId === lessonId));
  s.substitutions.push({ id: newId('v'), date, lessonId, substituteId, type });
  return s;
}

export function clearSubstitution(state, date, lessonId) {
  const s = structuredClone(state);
  s.substitutions = s.substitutions.filter(v => !(v.date === date && v.lessonId === lessonId));
  return s;
}

/**
 * Greedy: erst die Stunde mit den wenigsten freien Kandidaten (am schwersten zu decken),
 * dann der beste Kandidat; jede Zuweisung blockiert die Lehrkraft für überlappende Stunden.
 */
export function autoAssignSubstitutes(state, date) {
  let s = state, assigned = 0;
  const unresolved = new Set();
  for (;;) {
    const open = affectedLessons(s, date).filter(x => x.status === 'offen' && !unresolved.has(x.lesson.id));
    if (!open.length) break;
    const withC = open.map(x => ({ x, free: substituteCandidates(s, date, x.lesson.id).filter(c => c.free) }))
      .sort((a, b) => a.free.length - b.free.length || a.x.lesson.start - b.x.lesson.start);
    const { x, free } = withC[0];
    if (!free.length) { unresolved.add(x.lesson.id); continue; }
    s = setSubstitution(s, { date, lessonId: x.lesson.id, substituteId: free[0].teacherId });
    assigned += 1;
  }
  return { state: s, assigned, unresolved: [...unresolved] };
}

/** Kennzahlen für einen Zeitraum (Schultage von..bis). */
export function absenceStats(state, from, to) {
  const dates = datesBetween(from, to);
  const perTeacher = new Map(), byReason = {};
  let totalDays = 0, affectedHours = 0, covered = 0, cancelled = 0, open = 0;
  for (const date of dates) {
    for (const a of state.absences) {
      if (a.from <= date && date <= a.to) {
        totalDays += 1;
        perTeacher.set(a.teacherId, (perTeacher.get(a.teacherId) ?? 0) + 1);
        byReason[a.reason] = (byReason[a.reason] ?? 0) + 1;
      }
    }
    for (const x of affectedLessons(state, date)) {
      if (x.status === 'teilbesetzt') continue;
      affectedHours += x.lesson.length;
      if (x.status === 'vertretung') covered += x.lesson.length;
      else if (x.status === 'entfall') cancelled += x.lesson.length;
      else open += x.lesson.length;
    }
  }
  return { totalDays, affectedHours, covered, cancelled, open, byReason, perTeacher: [...perTeacher].map(([teacherId, days]) => ({ teacherId, days })).sort((a, b) => b.days - a.days) };
}
