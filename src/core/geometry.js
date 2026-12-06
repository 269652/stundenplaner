// Reine Geometrie der Kalenderansicht (ohne DOM, damit testbar).
import { parseTime } from './time.js';

export function dayBounds(periods) {
  return {
    startMin: Math.min(...periods.map(p => parseTime(p.start))),
    endMin: Math.max(...periods.map(p => parseTime(p.end))),
  };
}

export function periodRect(periods, start, length, { dayStartMin, pxPerMin }) {
  const a = parseTime(periods[start].start), b = parseTime(periods[start + length - 1].end);
  return { top: (a - dayStartMin) * pxPerMin, height: (b - a) * pxPerMin };
}

export const minuteAtY = (y, { dayStartMin, pxPerMin }) => dayStartMin + y / pxPerMin;

/** Stunde, die die Minute enthält; in Pausen die zeitlich nächstgelegene (bei Gleichstand die frühere). */
export function periodAtMinute(periods, min) {
  let best = 0, bestD = Infinity;
  periods.forEach((p, i) => {
    const a = parseTime(p.start), b = parseTime(p.end);
    const d = min >= a && min < b ? 0 : Math.min(Math.abs(min - a), Math.abs(min - b));
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

/** Stundenbeginn, der der Minute am nächsten liegt (für das Einrasten der Oberkante beim Ziehen). */
export function nearestPeriodStart(periods, min) {
  let best = 0, bestD = Infinity;
  periods.forEach((p, i) => { const d = Math.abs(min - parseTime(p.start)); if (d < bestD) { bestD = d; best = i; } });
  return best;
}

export const clampStart = (periods, start, length) => Math.max(0, Math.min(start, periods.length - length));

/** Spuren für überlappende Stunden einer Spalte (Outlook-Stil, nebeneinander statt übereinander). */
export function layoutLanes(lessons) {
  const sorted = [...lessons].sort((a, b) => a.start - b.start || b.length - a.length);
  const out = {};
  let cluster = [], clusterEnd = -1;
  const flush = () => {
    const lanesEnd = [];
    for (const l of cluster) {
      let lane = lanesEnd.findIndex(end => end <= l.start);
      if (lane < 0) { lane = lanesEnd.length; lanesEnd.push(0); }
      lanesEnd[lane] = l.start + l.length;
      out[l.id] = { lane, lanes: 0 };
    }
    for (const l of cluster) out[l.id].lanes = lanesEnd.length;
    cluster = [];
  };
  for (const l of sorted) {
    if (cluster.length && l.start >= clusterEnd) flush();
    cluster.push(l);
    clusterEnd = Math.max(clusterEnd, l.start + l.length);
    if (cluster.length === 1) clusterEnd = l.start + l.length;
  }
  if (cluster.length) flush();
  return out;
}
