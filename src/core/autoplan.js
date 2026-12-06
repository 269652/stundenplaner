// Automatische Planung: fehlende Stunden der Stundentafel greedy einplanen.
import { missingLessons, suggestSlots } from './suggest.js';
import { newId } from './model.js';

/**
 * Verteilt reihum (eine Stunde je Fach/Klasse pro Runde, damit niemand die besten Slots frisst)
 * alle fehlenden Stunden. Knappe Fächer (wenige qualifizierte Lehrkräfte) kommen zuerst.
 * Hält Deputat und alle harten Regeln ein; Unplanbares landet in `failed`.
 */
export function autoFill(state) {
  let s = structuredClone(state);
  const qualified = id => s.teachers.filter(t => t.subjects.includes(id)).length;
  const demands = missingLessons(s)
    .map(d => ({ ...d, left: Math.ceil(d.missing) }))
    .sort((a, b) => qualified(a.subjectId) - qualified(b.subjectId) || b.left - a.left || a.classId.localeCompare(b.classId) || a.subjectId.localeCompare(b.subjectId));
  const failed = new Map();
  let placed = 0, progress = true;
  while (progress) {
    progress = false;
    for (const d of demands) {
      if (d.left <= 0) continue;
      const [slot] = suggestSlots(s, { subjectId: d.subjectId, classes: [{ classId: d.classId, share: 1 }], length: 1, limit: 1, respectDeputat: true });
      if (!slot) {
        const k = `${d.classId}|${d.subjectId}`;
        failed.set(k, { classId: d.classId, subjectId: d.subjectId, count: (failed.get(k)?.count ?? 0) + d.left });
        d.left = 0;
        continue;
      }
      s.lessons.push({ id: newId('l'), day: slot.day, start: slot.start, length: 1, subjectId: d.subjectId, classes: [{ classId: d.classId, share: 1 }], teacherIds: [slot.teacherId], room: '', note: '', locked: false });
      d.left -= 1; placed += 1; progress = true;
    }
  }
  return { state: s, placed, failed: [...failed.values()] };
}
