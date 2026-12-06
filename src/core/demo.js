// Beispieldaten: kleine Montessori-Grundschule mit 4 Familienklassen (F11/F12 = Stufe 1+2, F21/F22 = Stufe 3+4).
import { createEmptyState, addItem } from './model.js';
import { findOrCreateKurs } from './groups.js';
import { autoFill } from './autoplan.js';
import { optimize } from './optimizer.js';
import { mondayOf, addDays, todayISO } from './time.js';

export function createDemoState(today = todayISO()) {
  let s = createEmptyState();
  s.settings.schoolName = 'Montessori-Grundschule (Demo)';
  const add = (coll, p) => { const r = addItem(s, coll, p); s = r.state; return r.id; };

  const subj = {};
  for (const [id, name, short, color, preferMorning, blockLength = 0] of [
    ['fa', 'Freiarbeit', 'FA', '#2563eb', true, 3], ['de', 'Deutsch', 'De', '#dc2626', true], ['ma', 'Mathematik', 'Ma', '#7c3aed', true],
    ['su', 'Sachunterricht', 'Su', '#16a34a', false], ['en', 'Englisch', 'En', '#0891b2', false], ['re', 'Religion', 'Rel', '#ca8a04', false],
    ['et', 'Ethik', 'Eth', '#a16207', false], ['ku', 'Kunst', 'Ku', '#db2777', false], ['mu', 'Musik', 'Mu', '#ea580c', false], ['sp', 'Sport', 'Sp', '#0d9488', false],
  ]) subj[id] = add('subjects', { id, name, short, color, preferMorning, blockLength });

  const cls = {};
  for (const [id, stufen, size, color] of [['F11', [1, 2], 24, '#93c5fd'], ['F12', [1, 2], 23, '#86efac'], ['F21', [3, 4], 25, '#fcd34d'], ['F22', [3, 4], 24, '#f9a8d4']])
    cls[id] = add('classes', { id, name: id, kind: 'familie', stufen, size, color });

  const T = (id, name, short, deputat, fixedShare, subjects, stufen, fixedClassIds, extra = {}) =>
    add('teachers', { id, name, short, deputat, fixedShare, subjects, stufen, fixedClassIds, ...extra });
  T('AD', 'Anna Adler', 'AD', 22, 0.8, ['fa', 'de', 'ma', 'su'], [1, 2], ['F11']);
  T('BR', 'Bernd Braun', 'BR', 16, 0.7, ['fa', 'de', 're'], [1, 2], ['F12']);
  T('CO', 'Clara Conrad', 'CO', 22, 0.8, ['fa', 'ma', 'su', 'ku'], [3, 4], ['F21']);
  T('DD', 'David Dietrich', 'DD', 14, 0.2, ['sp', 'mu', 'ma'], [], [], { blocked: [{ day: 4, period: 4 }, { day: 4, period: 5 }] });
  T('EE', 'Eva Engel', 'EE', 16, 0.7, ['fa', 'en', 'de', 'mu'], [3, 4], ['F22']);
  T('FF', 'Frank Fischer', 'FF', 10, 0, ['sp', 'et', 're', 'ku'], [], [], { maxPerDay: 4 });
  T('GG', 'Gabi Graf', 'GG', 10, 0.3, ['ku', 'su', 'fa'], [], []);
  T('HH', 'Hanna Hoppe', 'HH', 8, 0, ['de', 'ma', 'en', 'mu'], [], []);

  // Stundentafel (Soll)
  for (const f of ['F11', 'F12', 'F21', 'F22']) {
    s.curriculum[f] = { fa: 5, de: 4, ma: 4, su: 2, re: 2, et: 2, ku: 1, mu: 1, sp: 3, ...(f.startsWith('F2') ? { en: 2 } : {}) };
  }

  // Religion/Ethik: zwei halbe Gruppen aus F11+F12 bzw. F21+F22 laufen parallel
  const kurs = (id, name, subjectId, stufen, members) =>
    add('classes', { id, name, kind: 'kurs', stufen, members: members.map(c => ({ classId: c, share: 0.5 })), subjectId, color: s.subjects.find(x => x.id === subjectId).color });
  const relA = kurs('K_rel_1', 'Religion F11/F12', 're', [1, 2], ['F11', 'F12']);
  const etA = kurs('K_eth_1', 'Ethik F11/F12', 'et', [1, 2], ['F11', 'F12']);
  const relB = kurs('K_rel_2', 'Religion F21/F22', 're', [3, 4], ['F21', 'F22']);
  const etB = kurs('K_eth_2', 'Ethik F21/F22', 'et', [3, 4], ['F21', 'F22']);
  // Englisch: Klassen aus Fach + Stufe gebildet
  let en3, en4;
  ({ state: s, kursId: en3 } = findOrCreateKurs(s, { subjectId: 'en', stufe: 3 }));
  ({ state: s, kursId: en4 } = findOrCreateKurs(s, { subjectId: 'en', stufe: 4 }));

  const L = (day, start, subjectId, classId, teacherId) => add('lessons', { day, start, length: 1, subjectId, classes: [{ classId, share: 1 }], teacherIds: [teacherId] });
  for (const d of [1, 3]) { L(d, 3, 're', relA, 'BR'); L(d, 3, 'et', etA, 'FF'); }
  for (const d of [0, 2]) { L(d, 4, 're', relB, 'BR'); L(d, 4, 'et', etB, 'FF'); }
  for (const d of [2, 4]) { L(d, 1, 'en', en3, 'EE'); L(d, 1, 'en', en4, 'HH'); }

  s = autoFill(s).state;
  s = optimize(s, { iterations: 6000, seed: 42 }).state;

  // Beispiel-Abwesenheit: Frau Adler krank in der aktuellen/kommenden Schulwoche
  const mon = mondayOf(today);
  const start = today > addDays(mon, 4) ? addDays(mon, 7) : mon;
  add('absences', { teacherId: 'AD', from: start, to: addDays(start, 1), reason: 'krank', note: 'Grippe' });
  return s;
}
