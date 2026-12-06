import { h, openDialog, field, select, toast, confirmDialog, segmented } from './dom.js';
import { addItem, updateItem, removeItem } from '../core/model.js';
import { familien, kurse, findOrCreateKurs, allStufen } from '../core/groups.js';
import { classOf, subjectOf } from './common.js';

const PALETTE = ['#93c5fd', '#86efac', '#fcd34d', '#f9a8d4', '#c4b5fd', '#fdba74', '#5eead4'];

export function renderKlassen(root, { store }) {
  const state = store.getState();
  const fams = familien(state), ks = kurse(state);
  let stufePick = allStufen(state)[0] ?? 1, subjPick = state.subjects[0]?.id;

  root.replaceChildren(h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('h2', null, 'Klassen & Kurse'), h('span', { class: 'spacer' }),
      h('button', { class: 'btn primary', onclick: () => editFamilie(null) }, '＋ Familienklasse'),
      h('button', { class: 'btn', onclick: () => editKurs(null) }, '＋ Kurs / Gruppe')),
    h('p', { class: 'muted' }, 'Familienklassen (z. B. F11, F12) haben einen eigenen Stundenplan. Ein Kurs ist eine Gruppe aus Anteilen mehrerer Familienklassen – z. B. Religion für halbe F11 + halbe F12.'),
    h('h3', null, 'Familienklassen'),
    h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Klasse', 'Stufen', 'Kinder', 'Klassenlehrkräfte', ''].map(x => h('th', null, x)))),
      h('tbody', null, fams.map(c => h('tr', null,
        h('td', null, h('span', { class: 'dot', style: { background: c.color } }), ' ', h('b', null, c.name)),
        h('td', null, c.stufen.join(', ') || '–'), h('td', { class: 'num' }, c.size || '–'),
        h('td', null, state.teachers.filter(t => t.fixedClassIds.includes(c.id)).map(t => t.short || t.name).join(', ') || '–'),
        h('td', { class: 'actions' }, h('button', { class: 'btn small', onclick: () => editFamilie(c.id) }, 'Bearbeiten'),
          h('button', { class: 'btn small danger', onclick: () => del(c) }, '🗑')))))),
    h('h3', null, 'Kurse & Gruppen'),
    h('div', { class: 'card row' }, h('b', null, 'Klasse aus Fach + Stufe bilden:'),
      select(state.subjects.map(s => ({ value: s.id, label: s.name })), subjPick, v => { subjPick = v; }),
      select(allStufen(state).map(s => ({ value: s, label: `Stufe ${s}` })), stufePick, v => { stufePick = +v; }),
      h('button', { class: 'btn', onclick: () => { try { const r = findOrCreateKurs(state, { subjectId: subjPick, stufe: stufePick }); if (r.state === state) toast('Diesen Kurs gibt es bereits.'); else { store.commit(() => r.state); toast(`Kurs „${classOf(r.state, r.kursId).name}“ angelegt.`, 'ok'); } } catch (e) { toast(e.message, 'bad'); } } }, 'Bilden')),
    h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Kurs', 'Fach', 'Zusammensetzung', ''].map(x => h('th', null, x)))),
      h('tbody', null, ks.length ? ks.map(c => h('tr', null,
        h('td', null, h('b', null, c.name)), h('td', null, subjectOf(state, c.subjectId)?.name ?? '–'),
        h('td', null, c.members.map(m => `${classOf(state, m.classId)?.name ?? '?'} (${Math.round(m.share * 100)} %)`).join(' + ')),
        h('td', { class: 'actions' }, h('button', { class: 'btn small', onclick: () => editKurs(c.id) }, 'Bearbeiten'), h('button', { class: 'btn small danger', onclick: () => del(c) }, '🗑'))))
        : h('tr', null, h('td', { colspan: 4, class: 'muted' }, 'Noch keine Kurse.'))))));

  async function del(c) { if (await confirmDialog(`„${c.name}“ löschen? Zugehörige Stunden werden angepasst bzw. entfernt.`)) store.commit(s => removeItem(s, 'classes', c.id)); }

  function editFamilie(id) {
    const c = id ? structuredClone(classOf(state, id)) : { name: '', kind: 'familie', stufen: [], size: 24, color: PALETTE[fams.length % PALETTE.length], members: [] };
    openDialog({ title: id ? `Klasse ${c.name}` : 'Neue Familienklasse', build: close => h('div', { class: 'form' },
      h('div', { class: 'grid2' }, field('Name', h('input', { value: c.name, oninput: e => { c.name = e.target.value; }, placeholder: 'z. B. F13' })), field('Kinder', h('input', { type: 'number', min: 0, value: c.size, oninput: e => { c.size = +e.target.value; } }))),
      field('Stufen in dieser Familie', h('div', { class: 'chips' }, [1, 2, 3, 4, 5, 6].map(n => h('label', { class: 'chip check-chip' }, h('input', { type: 'checkbox', checked: c.stufen.includes(n), onchange: e => { if (e.target.checked) c.stufen.push(n); else c.stufen.splice(c.stufen.indexOf(n), 1); c.stufen.sort(); } }), ` ${n}`))), 'Bestimmt, welche Klassen „Fach + Stufe“-Kurse enthalten und mit welchem Anteil.'),
      field('Farbe', h('input', { type: 'color', value: c.color, oninput: e => { c.color = e.target.value; } })),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: close }, 'Abbrechen'), h('button', { class: 'btn primary', onclick: () => {
        if (!c.name.trim()) return toast('Name fehlt.', 'bad');
        if (state.classes.some(x => x.name === c.name.trim() && x.id !== id)) return toast('Name existiert bereits.', 'bad');
        c.name = c.name.trim(); c.stufen.sort(); store.commit(s => id ? updateItem(s, 'classes', id, c) : addItem(s, 'classes', c).state); close();
      } }, 'Speichern'))) });
  }

  function editKurs(id) {
    const c = id ? structuredClone(classOf(state, id)) : { name: '', kind: 'kurs', stufen: [], size: 0, subjectId: state.subjects[0]?.id ?? null, members: [], color: '#94a3b8' };
    openDialog({ title: id ? `Kurs ${c.name}` : 'Neuer Kurs / Gruppe', wide: true, build: (close, body) => {
      const draw = () => body.replaceChildren(content());
      const content = () => h('div', { class: 'form' },
        h('div', { class: 'grid2' }, field('Name', h('input', { value: c.name, oninput: e => { c.name = e.target.value; }, placeholder: 'z. B. Religion F11/F12' })),
          field('Fach', select(state.subjects.map(s => ({ value: s.id, label: s.name })), c.subjectId, v => { c.subjectId = v; }))),
        field('Zusammensetzung (Anteile der Familienklassen)', h('div', null,
          h('div', { class: 'rows' }, c.members.length ? c.members.map((m, i) => {
            const f = classOf(state, m.classId);
            return h('div', { class: 'mrow' },
              h('span', { class: 'swatch-dot', style: { background: f?.color || '#94a3b8' } }),
              h('div', { class: 'minfo' }, select(fams.map(x => ({ value: x.id, label: x.name })), m.classId, v => { m.classId = v; draw(); }, { class: 'plain' }),
                h('div', { class: 'msub' }, `Stufe ${(f?.stufen || []).join('+') || '–'}${f?.size ? ` · ca. ${Math.round(f.size * m.share)} von ${f.size} Kindern` : ''}`)),
              segmented([{ value: 1, label: 'ganz' }, { value: 0.5, label: 'halb' }, { value: 0.25, label: '¼' }], m.share, v => { m.share = +v; draw(); }),
              h('button', { class: 'icon-btn sm', title: 'Entfernen', onclick: () => { c.members.splice(i, 1); draw(); } }, '✕'));
          }) : h('div', { class: 'empty' }, 'Noch keine Klasse in diesem Kurs')),
          h('button', { class: 'btn small', onclick: () => { const used = new Set(c.members.map(m => m.classId)); const f = fams.find(x => !used.has(x.id)) ?? fams[0]; if (f) { c.members.push({ classId: f.id, share: 0.5 }); draw(); } } }, '＋ Klasse hinzufügen'))),
        h('div', { class: 'row end foot' }, h('button', { class: 'btn', onclick: close }, 'Abbrechen'), h('button', { class: 'btn primary', onclick: () => {
          if (!c.name.trim() || !c.members.length) return toast('Name und mindestens eine Klasse nötig.', 'bad');
          c.stufen = [...new Set(c.members.flatMap(m => classOf(state, m.classId)?.stufen ?? []))].sort();
          c.color = subjectOf(state, c.subjectId)?.color ?? c.color;
          store.commit(s => id ? updateItem(s, 'classes', id, c) : addItem(s, 'classes', c).state); close();
        } }, 'Speichern')));
      return content();
    } });
  }
}
