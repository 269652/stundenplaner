import { h, openDialog, field, toast, confirmDialog } from './dom.js';
import { addItem, updateItem, removeItem } from '../core/model.js';
import { teacherStats } from '../core/analytics.js';
import { familien, allStufen } from '../core/groups.js';
import { DAY_SHORT } from '../core/time.js';
import { subjectOf, classOf } from './common.js';

export function renderKollegium(root, { store }) {
  const state = store.getState();
  const stats = new Map(teacherStats(state).map(t => [t.id, t]));
  const totalDep = state.teachers.reduce((n, t) => n + t.deputat, 0), totalPlan = [...stats.values()].reduce((n, t) => n + t.planned, 0);

  const rows = state.teachers.map(t => {
    const st = stats.get(t.id);
    const bar = (v, target, cls) => h('div', { class: 'dbar', title: `${v} h geplant / ${target.toFixed(1)} h Soll` },
      h('i', { class: `${cls} ${v > target + 1e-9 ? 'over' : ''}`, style: { width: `${target ? Math.min(100, (v / target) * 100) : (v ? 100 : 0)}%` } }), h('span', null, `${v} / ${+target.toFixed(1)}`));
    return h('tr', null,
      h('td', null, h('b', null, t.short), ' ', t.name),
      h('td', null, h('div', { class: 'chips' }, t.subjects.map(id => { const s = subjectOf(state, id); return s ? h('span', { class: 'chip', style: { borderColor: s.color } }, s.short) : null; }))),
      h('td', { class: 'num' }, t.deputat),
      h('td', null, bar(st.fixedHours, st.fixedTarget, 'fix')),
      h('td', null, bar(st.variableHours, st.variableTarget, 'var')),
      h('td', null, t.fixedClassIds.map(id => classOf(state, id)?.name).join(', ') || '–'),
      h('td', { class: 'num' }, st.gaps),
      h('td', { class: 'actions' },
        h('button', { class: 'btn small', onclick: () => editTeacher(t.id) }, 'Bearbeiten'),
        h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog(`${t.name} löschen? Die Lehrkraft wird aus allen Stunden entfernt.`)) store.commit(s => removeItem(s, 'teachers', t.id)); } }, '🗑')));
  });

  root.replaceChildren(
    h('div', { class: 'page' },
      h('div', { class: 'page-head' }, h('h2', null, 'Kollegium'),
        h('span', { class: 'muted' }, `${state.teachers.length} Lehrkräfte · Deputat gesamt ${totalDep} h · geplant ${totalPlan} h`),
        h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => editTeacher(null) }, '＋ Lehrkraft')),
      h('p', { class: 'muted' }, 'Das Deputat teilt sich in feste Klassen (Anteil Klassenlehrkraft) und variable Klassen (Springer, Fachunterricht, Vertretung). Die Balken zeigen geplante gegen Soll-Stunden.'),
      h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, ['Lehrkraft', 'Fächer', 'Deputat (h)', 'Feste Klassen (Ist/Soll)', 'Variabel (Ist/Soll)', 'Klassenlehrkraft für', 'Hohlstd.', ''].map(x => h('th', null, x)))),
        h('tbody', null, rows.length ? rows : h('tr', null, h('td', { colspan: 8, class: 'muted' }, 'Noch keine Lehrkräfte – oben „＋ Lehrkraft“ oder unter „Daten & Einstellungen“ die Demo laden.'))))));

  function editTeacher(id) {
    const t = id ? structuredClone(state.teachers.find(x => x.id === id)) : { name: '', short: '', deputat: 20, fixedShare: 0.5, subjects: [], stufen: [], fixedClassIds: [], blocked: [], maxPerDay: null };
    const toggle = (arr, v) => { const i = arr.indexOf(v); if (i < 0) arr.push(v); else arr.splice(i, 1); };
    openDialog({
      title: id ? `Lehrkraft: ${t.name}` : 'Neue Lehrkraft', wide: true,
      build: (close, body) => {
        const periods = state.settings.periods;
        const splitInfo = h('b', null);
        const upd = () => { splitInfo.textContent = `fest ${(t.deputat * t.fixedShare).toFixed(1)} h · variabel ${(t.deputat * (1 - t.fixedShare)).toFixed(1)} h`; };
        const checks = (items, selected, key) => h('div', { class: 'chips' }, items.map(it => h('label', { class: 'chip check-chip' }, h('input', { type: 'checkbox', checked: selected.includes(it.value), onchange: () => toggle(selected, it.value) }), ' ', it.label)));
        const grid = h('table', { class: 'blocked' }, h('thead', null, h('tr', null, h('th'), DAY_SHORT.slice(0, state.settings.days).map(d => h('th', null, d)))),
          h('tbody', null, periods.map((p, pi) => h('tr', null, h('th', null, p.label), DAY_SHORT.slice(0, state.settings.days).map((_, d) => {
            const on = () => t.blocked.some(b => b.day === d && b.period === pi);
            const cell = h('td', { class: `bcell ${on() ? 'on' : ''}`, onclick: () => { const i = t.blocked.findIndex(b => b.day === d && b.period === pi); if (i < 0) t.blocked.push({ day: d, period: pi }); else t.blocked.splice(i, 1); cell.classList.toggle('on', on()); } }, '');
            return cell; })))));
        const pct = h('span', { class: 'pct' }, `${Math.round(t.fixedShare * 100)} %`);
        const shortInput = h('input', { value: t.short, maxlength: 4, oninput: e => { t.short = e.target.value; t._shortTouched = true; } });
        const el = h('div', { class: 'form' },
          h('div', { class: 'grid3' },
            field('Name', h('input', { value: t.name, oninput: e => { t.name = e.target.value; if (!id && !t._shortTouched) { t.short = e.target.value.split(/\s+/).map(w => w[0] ?? '').join('').toUpperCase().slice(0, 3); shortInput.value = t.short; } } })),
            field('Kürzel', shortInput),
            field('Deputat (Wochenstunden)', h('input', { type: 'number', min: 0, step: 0.5, value: t.deputat, oninput: e => { t.deputat = +e.target.value; upd(); } }))),
          field('Anteil feste Klassen am Deputat', h('div', { class: 'row' }, h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(t.fixedShare * 100), oninput: e => { t.fixedShare = +e.target.value / 100; pct.textContent = `${e.target.value} %`; upd(); } }), pct, splitInfo),
            'Rest = variabler Anteil (Springerstunden, Fachunterricht in wechselnden Klassen, Vertretungen).'),
          field('Fächer (für automatische Zuweisung)', checks(state.subjects.map(s => ({ value: s.id, label: s.name })), t.subjects)),
          h('div', { class: 'grid2' },
            field('Stufen (Präferenz)', checks(allStufen(state).map(s => ({ value: s, label: `Stufe ${s}` })), t.stufen)),
            field('Max. Stunden pro Tag', h('input', { type: 'number', min: 1, placeholder: 'unbegrenzt', value: t.maxPerDay ?? '', oninput: e => { t.maxPerDay = e.target.value ? +e.target.value : null; } }))),
          field('Feste Klassen (Klassenlehrkraft)', checks(familien(state).map(c => ({ value: c.id, label: c.name })), t.fixedClassIds)),
          field('Sperrzeiten (Klick = nicht verfügbar)', grid),
          h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: close }, 'Abbrechen'),
            h('button', { class: 'btn primary', onclick: () => {
              if (!t.name.trim()) return toast('Name fehlt.', 'bad');
              delete t._shortTouched; store.commit(s => id ? updateItem(s, 'teachers', id, t) : addItem(s, 'teachers', t).state); close();
            } }, 'Speichern')));
        upd();
        return el;
      },
    });
  }
}
