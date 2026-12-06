// Datenmodell: Zustandsform, Defaults, Normalisierung, Validierung und CRUD mit Kaskaden.
// Alle Funktionen sind rein (geben einen neuen Zustand zurück, mutieren die Eingabe nie).
//
// Zustand
//   settings      { schoolName, days, periods:[{label,start,end}] }
//   subjects      { id,name,short,color,preferMorning,blockLength }  (blockLength > 1 = Blockfach, z. B. Freiarbeit)
//   classes       { id,name,kind:'familie'|'kurs',stufen[],size,members[{classId,share}],subjectId,color }
//   teachers      { id,name,short,deputat,fixedShare,subjects[],stufen[],fixedClassIds[],blocked[{day,period}],maxPerDay,color }
//   curriculum    { [familienId]: { [subjectId]: Wochenstunden } }  (Stundentafel / Soll)
//   lessons       { id,day,start,length,subjectId,classes[{classId,share}],teacherIds[],room,note,locked }
//   absences      { id,teacherId,from,to,reason,note }
//   substitutions { id,date,lessonId,substituteId|null,type:'vertretung'|'entfall' }

export const STATE_VERSION = 1;

export const DEFAULT_PERIODS = [
  { label: '1', start: '08:00', end: '08:45' },
  { label: '2', start: '08:50', end: '09:35' },
  { label: '3', start: '09:55', end: '10:40' },
  { label: '4', start: '10:45', end: '11:30' },
  { label: '5', start: '11:50', end: '12:35' },
  { label: '6', start: '12:40', end: '13:25' },
];

export const DEFAULTS = {
  subjects: { name: '', short: '', color: '#6b7280', preferMorning: false, blockLength: 0 },
  classes: { name: '', kind: 'familie', stufen: [], size: 0, members: [], subjectId: null, color: '#94a3b8' },
  teachers: { name: '', short: '', deputat: 0, fixedShare: 0.5, subjects: [], stufen: [], fixedClassIds: [], blocked: [], maxPerDay: null, color: null },
  lessons: { day: 0, start: 0, length: 1, subjectId: null, classes: [], teacherIds: [], room: '', note: '', locked: false },
  absences: { teacherId: null, from: '', to: '', reason: 'krank', note: '' },
  substitutions: { date: '', lessonId: null, substituteId: null, type: 'vertretung' },
};
const PREFIX = { subjects: 's', classes: 'c', teachers: 't', lessons: 'l', absences: 'a', substitutions: 'v' };

let counter = 0;
export function newId(prefix = 'x') {
  counter += 1;
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${counter.toString(36)}`;
}

export function createEmptyState() {
  return {
    version: STATE_VERSION,
    settings: { schoolName: 'Meine Grundschule', days: 5, periods: structuredClone(DEFAULT_PERIODS) },
    subjects: [], classes: [], teachers: [], curriculum: {},
    lessons: [], absences: [], substitutions: [],
  };
}

/** Rohdaten (Import / localStorage) in eine vollständige, gültige Zustandsform bringen. */
export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Ungültige Daten: Objekt erwartet');
  const base = createEmptyState();
  const s = {
    version: STATE_VERSION,
    settings: { ...base.settings, ...(raw.settings || {}) },
    curriculum: raw.curriculum && typeof raw.curriculum === 'object' ? structuredClone(raw.curriculum) : {},
  };
  if (!Array.isArray(s.settings.periods) || !s.settings.periods.length) s.settings.periods = base.settings.periods;
  for (const k of Object.keys(DEFAULTS)) {
    s[k] = (Array.isArray(raw[k]) ? raw[k] : []).map(item => ({
      ...structuredClone(DEFAULTS[k]), ...structuredClone(item), id: item.id ?? newId(PREFIX[k]),
    }));
  }
  return s;
}

/** Findet hängende Referenzen. Leere Liste = konsistent. */
export function validateState(s) {
  const out = [];
  const subj = new Set(s.subjects.map(x => x.id));
  const cls = new Set(s.classes.map(x => x.id));
  const tea = new Set(s.teachers.map(x => x.id));
  const les = new Set(s.lessons.map(x => x.id));
  for (const l of s.lessons) {
    if (l.subjectId && !subj.has(l.subjectId)) out.push(`Stunde ${l.id}: unbekanntes Fach ${l.subjectId}`);
    for (const c of l.classes) if (!cls.has(c.classId)) out.push(`Stunde ${l.id}: unbekannte Klasse ${c.classId}`);
    for (const t of l.teacherIds) if (!tea.has(t)) out.push(`Stunde ${l.id}: unbekannter Lehrer ${t}`);
  }
  for (const c of s.classes) for (const m of c.members || []) if (!cls.has(m.classId)) out.push(`Kurs ${c.id}: unbekannte Klasse ${m.classId}`);
  for (const a of s.absences) if (!tea.has(a.teacherId)) out.push(`Abwesenheit ${a.id}: unbekannter Lehrer ${a.teacherId}`);
  for (const v of s.substitutions) {
    if (!les.has(v.lessonId)) out.push(`Vertretung ${v.id}: unbekannte Stunde ${v.lessonId}`);
    if (v.substituteId && !tea.has(v.substituteId)) out.push(`Vertretung ${v.id}: unbekannter Lehrer ${v.substituteId}`);
  }
  return out;
}

export function addItem(state, coll, partial = {}) {
  const s = structuredClone(state);
  const id = partial.id ?? newId(PREFIX[coll]);
  s[coll].push({ ...structuredClone(DEFAULTS[coll]), ...structuredClone(partial), id });
  return { state: s, id };
}

export function updateItem(state, coll, id, patch) {
  const s = structuredClone(state);
  const i = s[coll].findIndex(x => x.id === id);
  if (i < 0) throw new Error(`${coll}: ${id} nicht gefunden`);
  s[coll][i] = { ...s[coll][i], ...structuredClone(patch), id };
  return s;
}

function dropLessons(s, pred) {
  const gone = new Set(s.lessons.filter(pred).map(l => l.id));
  s.lessons = s.lessons.filter(l => !gone.has(l.id));
  s.substitutions = s.substitutions.filter(v => !gone.has(v.lessonId));
}

/** Löschen mit Kaskade (siehe docs/MECHANIKEN.md, „Löschen & Kaskaden“). */
export function removeItem(state, coll, id) {
  let s = structuredClone(state);
  if (coll === 'lessons') {
    dropLessons(s, l => l.id === id);
  } else if (coll === 'teachers') {
    s.teachers = s.teachers.filter(t => t.id !== id);
    for (const l of s.lessons) l.teacherIds = l.teacherIds.filter(t => t !== id);
    s.absences = s.absences.filter(a => a.teacherId !== id);
    s.substitutions = s.substitutions.filter(v => v.substituteId !== id);
  } else if (coll === 'classes') {
    s.classes = s.classes.filter(c => c.id !== id);
    for (const c of s.classes) c.members = (c.members || []).filter(m => m.classId !== id);
    for (const l of s.lessons) l.classes = l.classes.filter(c => c.classId !== id);
    dropLessons(s, l => l.classes.length === 0);
    for (const t of s.teachers) t.fixedClassIds = t.fixedClassIds.filter(c => c !== id);
    delete s.curriculum[id];
  } else if (coll === 'subjects') {
    const kurse = s.classes.filter(c => c.kind === 'kurs' && c.subjectId === id).map(c => c.id);
    dropLessons(s, l => l.subjectId === id);
    s.subjects = s.subjects.filter(x => x.id !== id);
    for (const t of s.teachers) t.subjects = t.subjects.filter(x => x !== id);
    for (const k of Object.keys(s.curriculum)) delete s.curriculum[k][id];
    for (const k of kurse) s = removeItem(s, 'classes', k);
  } else {
    s[coll] = s[coll].filter(x => x.id !== id);
  }
  return s;
}
