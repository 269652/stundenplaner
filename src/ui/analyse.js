import { h, field, select } from './dom.js';
import { teacherStats, classStats, subjectStats, slotHeatmap, overview } from '../core/analytics.js';
import { absenceStats } from '../core/substitution.js';
import { detectConflicts, CONFLICT_TYPES } from '../core/conflicts.js';
import { missingLessons } from '../core/suggest.js';
import { addDays, mondayOf, todayISO, DAY_SHORT, formatDateDE } from '../core/time.js';
import { subjectOf, classOf, teacherOf, slotLabel } from './common.js';

const stat = (label, value, kind = '') => h('div', { class: `stat ${kind}` }, h('div', { class: 'v' }, value), h('div', { class: 'k' }, label));

export function defaultAnalyseUi() { const m = mondayOf(todayISO()); return { from: m, to: addDays(m, 27) }; }

export function renderAnalyse(root, { store, ui }) {
  const state = store.getState(), a = ui.analyse;
  const ov = overview(state), ts = teacherStats(state, { from: a.from, to: a.to }), cs = classStats(state), ss = subjectStats(state), hm = slotHeatmap(state), conf = detectConflicts(state);
  const ab = absenceStats(state, a.from, a.to), miss = missingLessons(state);
  const maxDay = Math.max(1, ...ts.flatMap(t => t.perDay));
  const maxTeach = Math.max(1, ...hm.teachers.flat()), maxCls = Math.max(1, ...hm.classes.flat());

  const heat = (matrix, max, label) => h('div', { class: 'heat-wrap' }, h('h4', null, label),
    h('table', { class: 'heat' }, h('thead', null, h('tr', null, h('th'), DAY_SHORT.slice(0, state.settings.days).map(d => h('th', null, d)))),
      h('tbody', null, state.settings.periods.map((p, pi) => h('tr', null, h('th', null, `${p.label}.`),
        matrix.map((col, d) => { const v = col[pi]; return h('td', { title: `${DAY_SHORT[d]} ${p.label}. Std: ${+v.toFixed(2)}`, style: { background: `rgba(37,99,235,${(v / max) * 0.85})`, color: v / max > 0.5 ? '#fff' : '#111' } }, v ? +v.toFixed(1) : ''); }))))));

  const dualBar = (v, target, label) => h('div', { class: 'dbar wide', title: label }, h('i', { style: { width: `${target ? Math.min(100, v / target * 100) : 0}%` }, class: v > target + 1e-9 ? 'over' : '' }), h('span', null, `${v} / ${+target.toFixed(1)}`));

  root.replaceChildren(h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('h2', null, 'Analysen'), h('span', { class: 'spacer' }),
      h('span', { class: 'row' }, 'Zeitraum für Abwesenheit & Vertretung:',
        h('input', { type: 'date', value: a.from, onchange: e => { a.from = e.target.value; ui.rerender(); } }), '–', h('input', { type: 'date', value: a.to, onchange: e => { a.to = e.target.value; ui.rerender(); } }))),
    h('div', { class: 'stats' },
      stat('Lehrkräfte', ov.teachers), stat('Familienklassen', ov.classes), stat('Kurse', ov.kurse), stat('Stunden im Plan', ov.hours),
      stat('Fehlende Stunden', ov.missingHours, ov.missingHours ? 'warn' : 'ok'), stat('Harte Konflikte', ov.errors, ov.errors ? 'bad' : 'ok'), stat('Hinweise', ov.warnings, ov.warnings ? 'warn' : 'ok')),

    h('h3', null, 'Lehrkräfte – Deputat, Fest/Variabel, Verteilung'),
    h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Lehrkraft', 'Deputat', 'Geplant', 'Fest (Ist/Soll)', 'Variabel (Ist/Soll)', 'Std. pro Tag', 'Hohlstd.', 'Arbeitstage', 'Vertretungen', 'Fehltage'].map(x => h('th', null, x)))),
      h('tbody', null, ts.map(t => h('tr', null, h('td', null, h('b', null, t.short), ' ', t.name), h('td', { class: 'num' }, t.deputat),
        h('td', { class: `num ${t.diff > 0 ? 'bad' : t.diff < -4 ? 'warn' : ''}` }, `${t.planned} (${t.diff >= 0 ? '+' : ''}${t.diff})`),
        h('td', null, dualBar(t.fixedHours, t.fixedTarget, 'feste Klassen')), h('td', null, dualBar(t.variableHours, t.variableTarget, 'variabel')),
        h('td', null, h('div', { class: 'spark' }, t.perDay.map((n, d) => h('i', { title: `${DAY_SHORT[d]}: ${n} h`, style: { height: `${(n / maxDay) * 100}%` } })))),
        h('td', { class: 'num' }, t.gaps), h('td', { class: 'num' }, t.daysWorked), h('td', { class: 'num' }, t.subsDone), h('td', { class: 'num' }, t.absentDays)))))),

    h('h3', null, 'Klassen – Soll/Ist je Fach'),
    h('div', { class: 'scroll-x' }, h('table', { class: 'tbl matrix' }, h('thead', null, h('tr', null, h('th', null, 'Klasse'), state.subjects.map(s => h('th', { style: { borderBottom: `3px solid ${s.color}` } }, s.short)), ['Σ Ist/Soll', 'Std./Tag', 'Hohlstd.'].map(x => h('th', null, x)))),
      h('tbody', null, cs.map(c => h('tr', null, h('th', null, c.name),
        state.subjects.map(s => { const x = c.perSubject.find(y => y.subjectId === s.id); return h('td', { class: x ? (x.diff < 0 ? 'diff bad' : x.diff > 0 ? 'diff warn' : 'ok') : '' }, x ? `${x.planned}/${x.target}` : ''); }),
        h('td', { class: 'num' }, `${c.total}/${c.targetTotal}`), h('td', null, c.perDay.join(' · ')), h('td', { class: 'num' }, c.gaps)))))),

    h('div', { class: 'grid2 top' },
      h('div', null, h('h3', null, 'Fächer – Stunden gesamt'),
        ss.map(s => { const mx = Math.max(1, ...ss.map(x => x.lessonHours)); const sub = subjectOf(state, s.subjectId);
          return h('div', { class: 'hbar' }, h('span', { class: 'lab' }, s.name), h('div', { class: 'track' }, h('i', { style: { width: `${(s.lessonHours / mx) * 100}%`, background: sub.color } })), h('span', { class: 'val' }, `${s.lessonHours} h`), h('small', { class: 'muted' }, Object.entries(s.byStufe).map(([k, n]) => `St.${k}: ${n}`).join(' ')));
        })),
      h('div', null, h('h3', null, 'Abwesenheit & Vertretung'),
        h('div', { class: 'stats small' }, stat('Fehltage gesamt', ab.totalDays), stat('Betroffene Stunden', ab.affectedHours), stat('Vertreten', ab.covered, 'ok'), stat('Entfallen', ab.cancelled, ab.cancelled ? 'warn' : ''), stat('Offen', ab.open, ab.open ? 'bad' : 'ok')),
        h('p', { class: 'muted small' }, `Zeitraum ${formatDateDE(a.from)} – ${formatDateDE(a.to)}`),
        ab.perTeacher.length ? h('table', { class: 'tbl' }, h('tbody', null, ab.perTeacher.map(x => h('tr', null, h('td', null, teacherOf(state, x.teacherId)?.name), h('td', { class: 'num' }, `${x.days} Tage`))))) : null,
        Object.keys(ab.byReason).length ? h('p', null, Object.entries(ab.byReason).map(([k, n]) => `${k}: ${n} Tage`).join(' · ')) : null)),

    h('div', { class: 'grid2 top' }, heat(hm.teachers, maxTeach, 'Auslastung: gleichzeitig unterrichtende Lehrkräfte'), heat(hm.classes, maxCls, 'Auslastung: gleichzeitig belegte Klassen')),

    h('h3', null, `Konflikte & Hinweise (${conf.length})`),
    conf.length ? h('ul', { class: 'conflicts' }, conf.slice(0, 60).map(c => h('li', { class: c.severity }, h('b', null, `${c.severity === 'error' ? '⛔' : '⚠'} ${CONFLICT_TYPES[c.type].label}`), ' – ', c.message, c.day != null && c.period != null ? ` (${slotLabel(state, c.day, c.period)})` : ''))) : h('div', { class: 'okbox' }, '✓ Keine Konflikte'),
    miss.length ? h('div', null, h('h3', null, 'Fehlende Stunden'), h('ul', null, miss.map(m => h('li', null, `${classOf(state, m.classId)?.name}: ${subjectOf(state, m.subjectId)?.name} – ${m.missing} von ${m.target} h fehlen`)))) : null));
}
