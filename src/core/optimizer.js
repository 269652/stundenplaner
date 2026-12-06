// Optimierung per Simulated Annealing über die Kostenfunktion `scheduleCost`.
import { slotsOf } from './time.js';
import { expandClasses } from './groups.js';

export const DEFAULT_WEIGHTS = {
  teacherDouble: 1000, classOverbook: 1000, blocked: 500, outOfRange: 1000,
  overMaxDay: 50, teacherGaps: 8, classGaps: 10, lateCore: 1,
};

/** Blockfächer (Freiarbeit) mit „vormittags“ zählen beim späten Start ×4. */
const BLOCK_MORNING_FACTOR = 4;

function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const gapCount = byDay => { let g = 0; for (const ps of byDay.values()) { if (ps.length) g += Math.max(...ps) - Math.min(...ps) + 1 - new Set(ps).size; } return g; };

/** Baut eine Kostenfunktion; Klassenauflösung wird einmal vorberechnet. */
function makeCost(state, weights) {
  const W = { ...DEFAULT_WEIGHTS, ...weights };
  const nP = state.settings.periods.length, nD = state.settings.days;
  const exp = new Map(state.lessons.map(l => [l.id, expandClasses(state, l.classes)]));
  const tBy = new Map(state.teachers.map(t => [t.id, t]));
  const morning = new Map(state.subjects.filter(s => s.preferMorning).map(s => [s.id, s.blockLength > 1 ? BLOCK_MORNING_FACTOR : 1]));
  return lessons => {
    const parts = { teacherDouble: 0, classOverbook: 0, blocked: 0, outOfRange: 0, overMaxDay: 0, teacherGaps: 0, classGaps: 0, lateCore: 0 };
    const tSlot = new Map(), cSlot = new Map(), tDay = new Map(), cDay = new Map();
    for (const l of lessons) {
      if (l.day < 0 || l.day >= nD || l.start < 0 || l.start + l.length > nP) { parts.outOfRange += 1; continue; }
      for (const p of slotsOf(l)) {
        for (const t of l.teacherIds) {
          const k = `${t}|${l.day}|${p}`;
          tSlot.set(k, (tSlot.get(k) ?? 0) + 1);
          if (tBy.get(t)?.blocked.some(b => b.day === l.day && b.period === p)) parts.blocked += 1;
          const dk = `${t}|${l.day}`; if (!tDay.has(dk)) tDay.set(dk, []); tDay.get(dk).push(p);
        }
        for (const c of exp.get(l.id)) {
          const k = `${c.classId}|${l.day}|${p}`; cSlot.set(k, (cSlot.get(k) ?? 0) + c.share);
          const dk = `${c.classId}|${l.day}`; if (!cDay.has(dk)) cDay.set(dk, new Set()); cDay.get(dk).add(p);
        }
        if (morning.has(l.subjectId)) parts.lateCore += l.start * morning.get(l.subjectId);
      }
    }
    for (const n of tSlot.values()) if (n > 1) parts.teacherDouble += n - 1;
    for (const n of cSlot.values()) if (n > 1 + 1e-9) parts.classOverbook += n - 1;
    const tDayPeriods = new Map();
    for (const [k, ps] of tDay) {
      const uniq = [...new Set(ps)];
      tDayPeriods.set(k, uniq);
      const max = tBy.get(k.split('|')[0])?.maxPerDay;
      if (max != null && uniq.length > max) parts.overMaxDay += uniq.length - max;
    }
    parts.teacherGaps = gapCount(tDayPeriods);
    parts.classGaps = gapCount(new Map([...cDay].map(([k, s]) => [k, [...s]])));
    let total = 0;
    for (const k of Object.keys(parts)) { parts[k] *= W[k]; total += parts[k]; }
    return { total, parts };
  };
}

export function scheduleCost(state, weights = {}) { return makeCost(state, weights)(state.lessons); }

/**
 * Simulated Annealing. Züge: Stunde verschieben (70 %) oder zwei gleichlange Stunden tauschen (30 %).
 * Gesperrte Stunden bleiben stehen; mit `teacherId` werden nur Stunden dieser Lehrkraft bewegt.
 * Seedbar & deterministisch; liefert nie einen schlechteren Plan als den Ausgangsplan.
 */
export function optimize(state, { iterations = 4000, seed = 1, weights = {}, teacherId = null } = {}) {
  const cost = makeCost(state, weights);
  const work = state.lessons.map(l => ({ ...l }));
  const before = cost(work).total;
  if (iterations <= 0) return { state, before, after: before, accepted: 0 };
  const movable = work.filter(l => !l.locked && (!teacherId || l.teacherIds.includes(teacherId)));
  if (!movable.length) return { state, before, after: before, accepted: 0 };
  const rnd = mulberry32(seed), nP = state.settings.periods.length, nD = state.settings.days;
  let cur = before, best = before, bestPos = work.map(l => [l.day, l.start]), accepted = 0;
  for (let i = 0; i < iterations; i++) {
    const T = Math.max(0.05, 30 * (1 - i / iterations));
    const a = movable[Math.floor(rnd() * movable.length)];
    const old = [a.day, a.start];
    let b = null, oldB = null;
    if (rnd() < 0.3) {
      const same = movable.filter(m => m !== a && m.length === a.length);
      if (same.length) { b = same[Math.floor(rnd() * same.length)]; oldB = [b.day, b.start]; [a.day, a.start, b.day, b.start] = [b.day, b.start, a.day, a.start]; }
    }
    if (!b) { a.day = Math.floor(rnd() * nD); a.start = Math.floor(rnd() * (nP - a.length + 1)); }
    const next = cost(work).total, d = next - cur;
    if (d <= 0 || rnd() < Math.exp(-d / T)) {
      cur = next; accepted++;
      if (cur < best) { best = cur; bestPos = work.map(l => [l.day, l.start]); }
    } else { [a.day, a.start] = old; if (b) [b.day, b.start] = oldB; }
  }
  const out = structuredClone(state);
  out.lessons.forEach((l, i) => { [l.day, l.start] = bestPos[i]; });
  return { state: out, before, after: best, accepted };
}
