// Gemeinsame, handgebaute Test-Daten (bewusst klein & deterministisch).
export const PERIODS = [
  { label: '1', start: '08:00', end: '08:45' },
  { label: '2', start: '08:50', end: '09:35' },
  { label: '3', start: '09:55', end: '10:40' },
  { label: '4', start: '10:45', end: '11:30' },
  { label: '5', start: '11:50', end: '12:35' },
  { label: '6', start: '12:40', end: '13:25' },
];

export function miniState() {
  return {
    version: 1,
    settings: { schoolName: 'Test', days: 5, periods: structuredClone(PERIODS) },
    subjects: [
      { id: 'de', name: 'Deutsch', short: 'De', color: '#e11', preferMorning: true },
      { id: 'ma', name: 'Mathematik', short: 'Ma', color: '#11e', preferMorning: true },
      { id: 're', name: 'Religion', short: 'Rel', color: '#1a1', preferMorning: false },
      { id: 'et', name: 'Ethik', short: 'Eth', color: '#aa1', preferMorning: false },
      { id: 'sp', name: 'Sport', short: 'Sp', color: '#1aa', preferMorning: false },
    ],
    classes: [
      { id: 'F11', name: 'F11', kind: 'familie', stufen: [1, 2], size: 24, members: [], subjectId: null, color: '#ccd' },
      { id: 'F12', name: 'F12', kind: 'familie', stufen: [1, 2], size: 24, members: [], subjectId: null, color: '#cdc' },
    ],
    teachers: [
      { id: 'A', name: 'Anna Adler', short: 'AD', deputat: 10, fixedShare: 0.5, subjects: ['de', 'ma'], stufen: [1, 2], fixedClassIds: ['F11'], blocked: [], maxPerDay: null, color: null },
      { id: 'B', name: 'Bernd Braun', short: 'BR', deputat: 6, fixedShare: 0, subjects: ['re', 'et'], stufen: [], fixedClassIds: [], blocked: [], maxPerDay: null, color: null },
      { id: 'C', name: 'Clara Conrad', short: 'CO', deputat: 8, fixedShare: 0.25, subjects: ['ma', 'sp'], stufen: [], fixedClassIds: ['F12'], blocked: [], maxPerDay: null, color: null },
    ],
    curriculum: {},
    lessons: [],
    absences: [],
    substitutions: [],
  };
}

let n = 0;
/** Roh-Unterrichtsstunde bauen. classes: ['F11'] oder [['F11',0.5]] */
export function les(day, start, length, subjectId, classes, teacherIds = [], extra = {}) {
  return {
    id: extra.id ?? `L${++n}`,
    day, start, length, subjectId,
    classes: classes.map(c => (Array.isArray(c) ? { classId: c[0], share: c[1] } : { classId: c, share: 1 })),
    teacherIds, room: '', note: '', locked: false, ...extra,
  };
}

export function withLessons(state, ...lessons) {
  const s = structuredClone(state);
  s.lessons.push(...lessons);
  return s;
}
