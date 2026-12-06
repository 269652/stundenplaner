// Auswertungen. Alles reine Funktionen über den Zustand (siehe docs/MECHANIKEN.md → Kennzahlen).
import { slotsOf, datesBetween } from './time.js';
import { expandClasses, familien } from './groups.js';
import { detectConflicts } from './conflicts.js';
import { plannedSlots, missingLessons } from './suggest.js';

const gapsOf = set => {
  const byDay = new Map();
  for (const k of set) { const [d, p] = k.split(':').map(Number); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(p); }
  let gaps = 0;
  for (const ps of byDay.values()) gaps += Math.max(...ps) - Math.min(...ps) + 1 - ps.length;
  return gaps;
};
const perDayOf = (set, days) => { const a = Array(days).fill(0); for (const k of set) a[+k.split(':')[0]] += 1; return a; };
const inRange = (d, r) => !r || ((!r.from || d >= r.from) && (!r.to || d <= r.to));

export function teacherStats(state, range = null) {
  const days = state.settings.days;
  return state.teachers.map(t => {
    const fixedSlots = new Set(), allSlots = new Set();
    for (const l of state.lessons) {
      if (!l.teacherIds.includes(t.id)) continue;
      const fixed = expandClasses(state, l.classes).some(c => t.fixedClassIds.includes(c.classId));
      for (const p of slotsOf(l)) { const k = `${l.day}:${p}`; allSlots.add(k); if (fixed) fixedSlots.add(k); }
    }
    const planned = allSlots.size, fixedHours = fixedSlots.size;
    const subsDone = state.substitutions
      .filter(v => v.type === 'vertretung' && v.substituteId === t.id && inRange(v.date, range))
      .reduce((n, v) => n + (state.lessons.find(l => l.id === v.lessonId)?.length ?? 0), 0);
    let absentDays = 0;
    for (const a of state.absences) if (a.teacherId === t.id) {
      const from = range?.from && range.from > a.from ? range.from : a.from;
      const to = range?.to && range.to < a.to ? range.to : a.to;
      absentDays += datesBetween(from, to).length;
    }
    const perDay = perDayOf(allSlots, days);
    return {
      id: t.id, name: t.name, short: t.short, deputat: t.deputat,
      planned, fixedHours, variableHours: planned - fixedHours,
      fixedTarget: t.deputat * t.fixedShare, variableTarget: t.deputat * (1 - t.fixedShare),
      diff: planned - t.deputat, perDay, gaps: gapsOf(allSlots), daysWorked: perDay.filter(n => n > 0).length,
      subsDone, absentDays,
    };
  });
}

export function classStats(state) {
  const days = state.settings.days;
  const planned = plannedSlots(state);
  const subjectOrder = new Map(state.subjects.map((s, i) => [s.id, i]));
  return familien(state).map(f => {
    const target = state.curriculum[f.id] ?? {};
    const ids = new Set([...Object.keys(target), ...state.subjects.map(s => s.id).filter(id => planned.has(`${f.id}|${id}`))]);
    const perSubject = [...ids].sort((a, b) => (subjectOrder.get(a) ?? 99) - (subjectOrder.get(b) ?? 99)).map(subjectId => {
      const p = planned.get(`${f.id}|${subjectId}`)?.size ?? 0, t = target[subjectId] ?? 0;
      return { subjectId, planned: p, target: t, diff: p - t };
    });
    const all = new Set();
    for (const [k, set] of planned) if (k.startsWith(`${f.id}|`)) set.forEach(x => all.add(x));
    return {
      id: f.id, name: f.name, kind: f.kind, perSubject,
      total: all.size, targetTotal: perSubject.reduce((n, x) => n + x.target, 0),
      missing: perSubject.reduce((n, x) => n + Math.max(0, x.target - x.planned), 0),
      perDay: perDayOf(all, days), gaps: gapsOf(all),
    };
  });
}

export function subjectStats(state) {
  return state.subjects.map(s => {
    const ls = state.lessons.filter(l => l.subjectId === s.id);
    const byStufe = {};
    for (const l of ls) {
      const stufen = new Set(expandClasses(state, l.classes).flatMap(c => state.classes.find(x => x.id === c.classId)?.stufen ?? []));
      for (const st of stufen) byStufe[st] = (byStufe[st] ?? 0) + l.length;
    }
    return { subjectId: s.id, name: s.name, lessons: ls.length, lessonHours: ls.reduce((n, l) => n + l.length, 0), byStufe };
  });
}

export function slotHeatmap(state) {
  const D = state.settings.days, P = state.settings.periods.length;
  const teachers = Array.from({ length: D }, () => Array(P).fill(0));
  const classes = Array.from({ length: D }, () => Array(P).fill(0));
  const seen = new Set();
  for (const l of state.lessons) {
    if (l.day < 0 || l.day >= D || l.start < 0 || l.start + l.length > P) continue;
    const exp = expandClasses(state, l.classes);
    for (const p of slotsOf(l)) {
      for (const t of l.teacherIds) if (!seen.has(`${t}|${l.day}|${p}`)) { seen.add(`${t}|${l.day}|${p}`); teachers[l.day][p] += 1; }
      for (const c of exp) classes[l.day][p] += c.share;
    }
  }
  return { teachers, classes };
}

export function overview(state) {
  const conflicts = detectConflicts(state);
  return {
    teachers: state.teachers.length,
    classes: familien(state).length,
    kurse: state.classes.length - familien(state).length,
    lessons: state.lessons.length,
    hours: state.lessons.reduce((n, l) => n + l.length, 0),
    errors: conflicts.filter(c => c.severity === 'error').length,
    warnings: conflicts.filter(c => c.severity === 'warn').length,
    missingHours: missingLessons(state).reduce((n, m) => n + m.missing, 0),
  };
}
