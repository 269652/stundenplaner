import { h, select, field, toast, confirmDialog } from './dom.js';
import { addItem, removeItem } from '../core/model.js';
import { affectedLessons, substituteCandidates, setSubstitution, clearSubstitution, autoAssignSubstitutes, absentTeacherIds } from '../core/substitution.js';
import { addDays, mondayOf, formatDateDE, todayISO, dayIndexOf, nextSchoolDay, prevSchoolDay, DAY_NAMES, DAY_SHORT } from '../core/time.js';
import { subjectOf, teacherOf, lessonClassLabel, lessonTeacherLabel } from './common.js';

const REASONS = [{ value: 'krank', label: 'Krank' }, { value: 'fortbildung', label: 'Fortbildung' }, { value: 'urlaub', label: 'Urlaub / Sonderurlaub' }, { value: 'sonstiges', label: 'Sonstiges' }];
const STATUS = { offen: ['Offen', 'bad'], vertretung: ['Vertreten', 'ok'], entfall: ['Entfällt', 'warn'], teilbesetzt: ['Teambesetzung', 'info'] };

export function defaultVertretungUi() { const t = todayISO(); return { date: dayIndexOf(t) === null ? nextSchoolDay(t) : t, form: null }; }

export function renderVertretung(root, { store, ui }) {
  const state = store.getState(), v = ui.vertretung;
  v.form ??= { teacherId: state.teachers[0]?.id, from: v.date, to: v.date, reason: 'krank', note: '' };
  const aff = affectedLessons(state, v.date);
  const open = aff.filter(x => x.status === 'offen').length;
  const week = Array.from({ length: 5 }, (_, i) => addDays(mondayOf(v.date), i));

  const absRows = [...state.absences].sort((a, b) => b.from.localeCompare(a.from)).map(a => h('tr', null,
    h('td', null, teacherOf(state, a.teacherId)?.name ?? '?'), h('td', null, `${formatDateDE(a.from)}${a.to !== a.from ? ' – ' + formatDateDE(a.to) : ''}`),
    h('td', null, REASONS.find(r => r.value === a.reason)?.label ?? a.reason, a.note ? h('small', { class: 'muted' }, ` · ${a.note}`) : null),
    h('td', { class: 'actions' }, h('button', { class: 'btn small', title: 'Plan für diesen Zeitraum ansehen', onclick: () => { v.date = a.from >= todayISO() || dayIndexOf(a.from) !== null ? a.from : nextSchoolDay(a.from); ui.rerender(); } }, '→'),
      h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog('Abwesenheit löschen?')) store.commit(s => removeItem(s, 'absences', a.id)); } }, '🗑'))));

  const rows = aff.map(x => {
    const l = x.lesson, subj = subjectOf(state, l.subjectId), [stLabel, stKind] = STATUS[x.status];
    const cands = x.status === 'teilbesetzt' ? [] : substituteCandidates(state, v.date, l.id);
    const opts = [{ value: '', label: '– Vertretung wählen –' }, ...cands.map(c => ({ value: c.teacherId, label: `${c.free ? '✓' : '⛔'} ${teacherOf(state, c.teacherId).name}${c.reasons.length ? ' · ' + c.reasons.join(', ') : ''}` }))];
    const p = state.settings.periods[l.start], pe = state.settings.periods[l.start + l.length - 1];
    return h('tr', { class: `st-${x.status}` },
      h('td', null, h('b', null, `${p.label}${l.length > 1 ? '–' + pe.label : ''}.`), h('small', { class: 'muted' }, ` ${p.start}–${pe.end}`)),
      h('td', null, lessonClassLabel(state, l)),
      h('td', null, h('span', { class: 'dot', style: { background: subj?.color } }), ' ', subj?.name ?? '–'),
      h('td', null, lessonTeacherLabel(state, x.absentIds)),
      h('td', null, h('span', { class: `pill ${stKind}` }, stLabel)),
      h('td', null, x.status === 'teilbesetzt' ? h('span', { class: 'muted' }, `Unterricht mit ${lessonTeacherLabel(state, x.teacherIds)}`)
        : h('div', { class: 'row' },
          select(opts, x.substituteId ?? '', val => store.commit(s => val ? setSubstitution(s, { date: v.date, lessonId: l.id, substituteId: val }) : clearSubstitution(s, v.date, l.id))),
          h('button', { class: `btn small ${x.status === 'entfall' ? 'on' : ''}`, title: 'Stunde entfällt', onclick: () => store.commit(s => setSubstitution(s, { date: v.date, lessonId: l.id, substituteId: null, type: 'entfall' })) }, 'Entfällt'),
          x.status !== 'offen' ? h('button', { class: 'btn small', title: 'Zurücksetzen', onclick: () => store.commit(s => clearSubstitution(s, v.date, l.id)) }, '↺') : null)));
  });

  root.replaceChildren(h('div', { class: 'page two-col' },
    h('section', { class: 'col-left' },
      h('h2', null, 'Abwesenheiten'),
      h('div', { class: 'card form' },
        h('div', { class: 'grid2' }, field('Lehrkraft', select(state.teachers.map(t => ({ value: t.id, label: t.name })), v.form.teacherId, x => { v.form.teacherId = x; })), field('Grund', select(REASONS, v.form.reason, x => { v.form.reason = x; }))),
        h('div', { class: 'grid2' }, field('Von', h('input', { type: 'date', value: v.form.from, onchange: e => { v.form.from = e.target.value; if (v.form.to < v.form.from) v.form.to = v.form.from; } })), field('Bis (inkl.)', h('input', { type: 'date', value: v.form.to, onchange: e => { v.form.to = e.target.value; } }))),
        field('Notiz', h('input', { value: v.form.note, oninput: e => { v.form.note = e.target.value; }, placeholder: 'optional' })),
        h('button', { class: 'btn primary', onclick: () => {
          const f = v.form; if (!f.teacherId || !f.from || !f.to || f.to < f.from) return toast('Bitte Lehrkraft und gültigen Zeitraum angeben.', 'bad');
          store.commit(s => addItem(s, 'absences', { ...f }).state); v.date = dayIndexOf(f.from) === null ? nextSchoolDay(f.from) : f.from; toast('Abwesenheit eingetragen.', 'ok');
        } }, '＋ Abwesenheit eintragen')),
      h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Lehrkraft', 'Zeitraum', 'Grund', ''].map(x => h('th', null, x)))), h('tbody', null, absRows.length ? absRows : h('tr', null, h('td', { colspan: 4, class: 'muted' }, 'Keine Abwesenheiten.'))))),
    h('section', { class: 'col-right' },
      h('div', { class: 'page-head' }, h('h2', null, 'Vertretungsplan'),
        h('div', { class: 'weeknav' }, h('button', { class: 'icon-btn', onclick: () => { v.date = prevSchoolDay(v.date); ui.rerender(); } }, '‹'),
          h('input', { type: 'date', value: v.date, onchange: e => { if (e.target.value) { v.date = dayIndexOf(e.target.value) === null ? nextSchoolDay(e.target.value) : e.target.value; ui.rerender(); } } }),
          h('b', null, DAY_NAMES[dayIndexOf(v.date)]),
          h('button', { class: 'icon-btn', onclick: () => { v.date = nextSchoolDay(v.date); ui.rerender(); } }, '›'))),
      h('div', { class: 'segs wide' }, week.map(d => { const n = affectedLessons(state, d).filter(x => x.status === 'offen').length;
        return h('button', { class: `seg ${d === v.date ? 'on' : ''}`, onclick: () => { v.date = d; ui.rerender(); } }, `${DAY_SHORT[dayIndexOf(d)]} ${formatDateDE(d).slice(0, 6)}`, n ? h('span', { class: 'count' }, n) : null); })),
      h('div', { class: 'row' },
        h('span', { class: 'muted' }, `${[...absentTeacherIds(state, v.date)].map(id => teacherOf(state, id)?.name).join(', ') || 'Niemand abwesend'}`), h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary', disabled: !open, onclick: () => {
          const r = autoAssignSubstitutes(state, v.date); store.commit(() => r.state);
          toast(`${r.assigned} Vertretung(en) zugewiesen${r.unresolved.length ? `, ${r.unresolved.length} ohne freie Lehrkraft` : ''}.`, r.unresolved.length ? 'warn' : 'ok');
        } }, `🪄 Offene automatisch besetzen (${open})`)),
      aff.length ? h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Std.', 'Klasse', 'Fach', 'Fehlt', 'Status', 'Vertretung'].map(x => h('th', null, x)))), h('tbody', null, rows))
        : h('div', { class: 'okbox' }, '✓ An diesem Tag fällt kein Unterricht aus.'),
      h('p', { class: 'muted small' }, 'Vorschläge: ✓ = frei zur Stunde, danach nach Fach, Klassenlehrkraft, Stufe, Deputat-Rest; wer diese Woche schon vertreten hat, rutscht ab (Fairness).'))));
}
