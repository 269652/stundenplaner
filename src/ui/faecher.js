import { h, openDialog, field, toast, confirmDialog, segmented } from './dom.js';
import { addItem, updateItem, removeItem } from '../core/model.js';
import { familien } from '../core/groups.js';
import { classStats } from '../core/analytics.js';

export function renderFaecher(root, { store }) {
  const state = store.getState();
  const fams = familien(state);
  const stats = new Map(classStats(state).map(c => [c.id, c]));

  const setHours = (classId, subjectId, v) => store.commit(s => {
    const n = structuredClone(s); n.curriculum[classId] = { ...(n.curriculum[classId] ?? {}) };
    if (v > 0) n.curriculum[classId][subjectId] = v; else delete n.curriculum[classId][subjectId];
    return n;
  });

  root.replaceChildren(h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('h2', null, 'Fächer & Stundentafel'), h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => editSubject(null) }, '＋ Fach')),
    h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Fach', 'Kürzel', 'Farbe', 'Vormittags', 'Block am Stück', ''].map(x => h('th', null, x)))),
      h('tbody', null, state.subjects.map(s => h('tr', null,
        h('td', null, h('b', null, s.name)), h('td', null, s.short), h('td', null, h('span', { class: 'swatch', style: { background: s.color } })), h('td', null, s.preferMorning ? '✓' : ''), h('td', null, s.blockLength > 1 ? h('span', { class: 'tag kurs' }, `${s.blockLength} Std. Block`) : h('span', { class: 'muted' }, 'Einzelstunden')),
        h('td', { class: 'actions' }, h('button', { class: 'btn small', onclick: () => editSubject(s.id) }, 'Bearbeiten'),
          h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog(`„${s.name}“ löschen? Alle Stunden und Kurse dieses Fachs werden entfernt.`)) store.commit(x => removeItem(x, 'subjects', s.id)); } }, '🗑')))))),
    h('h3', null, 'Stundentafel (Soll-Wochenstunden je Familienklasse)'),
    h('p', { class: 'muted' }, 'Grundlage für „Fehlende Stunden planen“, die Vorschläge im Stundenplan und die Soll/Ist-Auswertung. Bei geteilten Gruppen (z. B. Religion über F11/F12) zählt jede Stunde, an der die Klasse teilnimmt, einmal.'),
    h('div', { class: 'scroll-x' }, h('table', { class: 'tbl matrix' },
      h('thead', null, h('tr', null, h('th', null, 'Klasse'), state.subjects.map(s => h('th', { style: { borderBottom: `3px solid ${s.color}` } }, s.short)), h('th', null, 'Σ Soll'), h('th', null, 'Σ Ist'), h('th', null, 'Aktion'))),
      h('tbody', null, fams.map(f => h('tr', null,
        h('th', null, f.name),
        state.subjects.map(s => { const st = stats.get(f.id).perSubject.find(x => x.subjectId === s.id); const bad = st && st.planned !== st.target;
          return h('td', { class: bad ? 'diff' : '' }, h('input', { class: 'hrs', type: 'number', min: 0, max: 30, step: 1, value: state.curriculum[f.id]?.[s.id] ?? '', placeholder: '–', onchange: e => setHours(f.id, s.id, +e.target.value || 0) }), st ? h('small', { title: 'Ist' }, `Ist ${st.planned}`) : null); }),
        h('td', { class: 'num' }, stats.get(f.id).targetTotal), h('td', { class: 'num' }, stats.get(f.id).total),
        h('td', null, h('button', { class: 'btn small', title: 'Stundentafel dieser Klasse auf alle Klassen mit gleichen Stufen kopieren', onclick: () => {
          store.commit(s => { const n = structuredClone(s); for (const o of familien(n)) if (o.id !== f.id && o.stufen.join() === f.stufen.join()) n.curriculum[o.id] = structuredClone(n.curriculum[f.id] ?? {}); return n; });
          toast('Kopiert auf Klassen mit gleichen Stufen.', 'ok'); } }, '⧉ kopieren')))))))));

  function editSubject(id) {
    const s0 = id ? structuredClone(state.subjects.find(x => x.id === id)) : { name: '', short: '', color: '#2563eb', preferMorning: false, blockLength: 0 };
    openDialog({ title: id ? 'Fach bearbeiten' : 'Neues Fach', build: (close, body) => h('div', { class: 'form' },
      h('div', { class: 'grid2' }, field('Name', h('input', { value: s0.name, oninput: e => { s0.name = e.target.value; } })), field('Kürzel', h('input', { value: s0.short, maxlength: 4, oninput: e => { s0.short = e.target.value; } }))),
      field('Farbe', h('input', { type: 'color', value: s0.color, oninput: e => { s0.color = e.target.value; } })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s0.preferMorning, onchange: e => { s0.preferMorning = e.target.checked; } }), ' Bevorzugt vormittags (Kernfach – Auto-Planung und Optimierer legen es früh)'),
      field('Block am Stück', segmented([{ value: 0, label: 'Einzelstunden' }, { value: 2, label: '2 Std.' }, { value: 3, label: '3 Std.' }, { value: 4, label: '4 Std.' }], s0.blockLength > 1 ? s0.blockLength : 0, v => { s0.blockLength = +v; body.querySelectorAll('.segs.sm .seg').forEach(b => b.classList.toggle('on', b.dataset.v === String(v))); }), 'Für Freiarbeit: wird als zusammenhängender Block mit einer Lehrkraft angelegt und geplant (5 Std. bei Blocklänge 3 = 3 + 2).'),
      h('div', { class: 'row end foot' }, h('button', { class: 'btn', onclick: close }, 'Abbrechen'), h('button', { class: 'btn primary', onclick: () => {
        if (!s0.name.trim()) return toast('Name fehlt.', 'bad');
        s0.short ||= s0.name.slice(0, 2); store.commit(s => id ? updateItem(s, 'subjects', id, s0) : addItem(s, 'subjects', s0).state); close(); } }, 'Speichern'))) });
  }
}
