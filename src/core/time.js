// Zeit- und Datumshilfen. Alle Datumsrechnungen laufen in UTC, damit Sommerzeit
// und Zeitzone des Browsers keine Rolle spielen. Daten sind ISO-Strings 'YYYY-MM-DD'.

export function parseTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
export function formatTime(min) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Zeitspanne (Minuten) einer Stunde, die bei Raster-Index `start` beginnt und `length` Stunden dauert. */
export function periodSpan(periods, start, length) {
  return { startMin: parseTime(periods[start].start), endMin: parseTime(periods[start + length - 1].end) };
}

/** Belegte Raster-Indizes einer Stunde. */
export function slotsOf(lesson) {
  return Array.from({ length: lesson.length }, (_, i) => lesson.start + i);
}

const toUTC = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = ms => new Date(ms).toISOString().slice(0, 10);
const DAY = 86400000;

export function addDays(iso, n) { return fromUTC(toUTC(iso) + n * DAY); }

function weekdayIdx(iso) { return (new Date(toUTC(iso)).getUTCDay() + 6) % 7; } // Mo=0 … So=6

export function mondayOf(iso) { return addDays(iso, -weekdayIdx(iso)); }

/** 0=Mo … 4=Fr, null am Wochenende. */
export function dayIndexOf(iso) { const i = weekdayIdx(iso); return i > 4 ? null : i; }

export function dateOfDay(mondayIso, day) { return addDays(mondayIso, day); }

/** Alle Schultage (Mo–Fr) von..bis inklusive. */
export function datesBetween(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (dayIndexOf(d) !== null) out.push(d);
  return out;
}

export const DAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
export const DAY_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];

export function formatDateDE(iso) { const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}`; }
export function todayISO() { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; }

/** ISO-8601-Kalenderwoche (Woche mit dem ersten Donnerstag des Jahres = KW 1). */
export function isoWeek(iso) {
  const thursday = addDays(iso, 3 - weekdayIdx(iso));
  const jan1 = `${thursday.slice(0, 4)}-01-01`;
  return Math.floor((toUTC(thursday) - toUTC(jan1)) / DAY / 7) + 1;
}

/** Nächster Schultag (Mo–Fr) strikt nach `iso`. */
export function nextSchoolDay(iso) { let d = addDays(iso, 1); while (dayIndexOf(d) === null) d = addDays(d, 1); return d; }
export function prevSchoolDay(iso) { let d = addDays(iso, -1); while (dayIndexOf(d) === null) d = addDays(d, -1); return d; }
