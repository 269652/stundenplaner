import { expandClasses } from '../core/groups.js';
import { DAY_SHORT } from '../core/time.js';

export const subjectOf = (s, id) => s.subjects.find(x => x.id === id);
export const teacherOf = (s, id) => s.teachers.find(x => x.id === id);
export const classOf = (s, id) => s.classes.find(x => x.id === id);

export const shareLabel = sh => (sh >= 1 ? '' : sh === 0.5 ? ' ½' : sh === 0.25 ? ' ¼' : ` ${Math.round(sh * 100)}%`);
export const lessonClassLabel = (s, l) => l.classes.map(c => `${classOf(s, c.classId)?.name ?? '?'}${shareLabel(c.share)}`).join(' + ');
export const lessonTeacherLabel = (s, ids) => ids.map(t => teacherOf(s, t)?.short || teacherOf(s, t)?.name || '?').join(', ');
export const slotLabel = (s, day, start, length = 1) => `${DAY_SHORT[day]} ${s.settings.periods[start]?.label}.${length > 1 ? `–${s.settings.periods[start + length - 1]?.label}.` : ''} Std`;

/** Berührt die Stunde die Klasse? (Kurse werden aufgelöst, Kurs-Auswahl matcht direkt.) */
export function lessonTouchesClass(s, l, classId) {
  if (l.classes.some(c => c.classId === classId)) return true;
  return expandClasses(s, l.classes).some(c => c.classId === classId && c.share > 0);
}

export const periodOptions = s => s.settings.periods.map((p, i) => ({ value: i, label: `${p.label}. Std (${p.start}–${p.end})` }));
export const dayOptions = s => DAY_SHORT.slice(0, s.settings.days).map((d, i) => ({ value: i, label: d }));
