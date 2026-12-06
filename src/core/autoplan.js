// Automatische Planung: fehlende Stunden der Stundentafel greedy einplanen.
import { missingLessons, suggestSlots, chunkLength } from './suggest.js';
import { newId } from './model.js';

/**
 * Verteilt reihum (eine Stunde je Fach/Klasse pro Runde, damit niemand die besten Slots frisst)
 * alle fehlenden Stunden. Knappe Fächer (wenige qualifizierte Lehrkräfte) kommen zuerst.
 * Blockfächer (z. B. Freiarbeit, `blockLength`) werden zuerst und als zusammenhängende Blöcke geplant
 * (Rest kürzer; findet sich kein Platz, fällt die Länge schrittweise bis auf 1 zurück).
 * Hält Deputat und alle harten Regeln ein; Unplanbares landet in `failed`.
 */
export function autoFill(state) {
  let s = structuredClone(state);
  const qualified = id => s.teachers.filter(t => t.subjects.includes(id)).length;
  const subj = id => s.subjects.find(x => x.id === id);
  const isBlock = d => (subj(d.subjectId)?.blockLength > 1 ? 0 : 1);
  const demands = missingLessons(s)
    .map(d => ({ ...d, left: Math.ceil(d.missing) }))
    .sort((a, b) => isBlock(a) - isBlock(b) || qualified(a.subjectId) - qualified(b.subjectId) || b.left - a.left || a.classId.localeCompare(b.classId) || a.subjectId.localeCompare(b.subjectId));
  const failed = new Map();
  let placed = 0, progress = true;
  while (progress) {
    progress = false;
    for (const d of demands) {
      if (d.left <= 0) continue;
      let length = chunkLength(subj(d.subjectId), d.left), slot;
      for (; length >= 1; length--) {
        [slot] = suggestSlots(s, { subjectId: d.subjectId, classes: [{ classId: d.classId, share: 1 }], length, limit: 1, respectDeputat: true });
        if (slot) break;
      }
      if (!slot) {
        const k = `${d.classId}|${d.subjectId}`;
        failed.set(k, { classId: d.classId, subjectId: d.subjectId, count: (failed.get(k)?.count ?? 0) + d.left });
        d.left = 0;
        continue;
      }
      s.lessons.push({ id: newId('l'), day: slot.day, start: slot.start, length, subjectId: d.subjectId, classes: [{ classId: d.classId, share: 1 }], teacherIds: [slot.teacherId], room: '', note: '', locked: false });
      d.left -= length; placed += length; progress = true;
    }
  }
  return { state: s, placed, failed: [...failed.values()] };
}
