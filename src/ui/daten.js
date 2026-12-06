import { h, field, toast, confirmDialog, download } from './dom.js';
import { exportJSON, importJSON } from '../core/io.js';
import { createEmptyState } from '../core/model.js';
import { createDemoState } from '../core/demo.js';
import { parseTime } from '../core/time.js';
import { APP_VERSION } from '../core/meta.js';

export function renderDaten(root, { store }) {
  const state = store.getState();
  const periods = structuredClone(state.settings.periods);

  const periodRows = () => periods.map((p, i) => h('tr', null,
    h('td', null, h('input', { class: 'tiny', value: p.label, oninput: e => { p.label = e.target.value; } })),
    h('td', null, h('input', { type: 'time', value: p.start, onchange: e => { p.start = e.target.value; } })),
    h('td', null, h('input', { type: 'time', value: p.end, onchange: e => { p.end = e.target.value; } })),
    h('td', null, h('button', { class: 'btn small danger', disabled: periods.length <= 1, onclick: () => { periods.splice(i, 1); redraw(); } }, '×'))));
  const tbody = h('tbody');
  const redraw = () => tbody.replaceChildren(...periodRows());
  redraw();

  const savePeriods = () => {
    for (let i = 0; i < periods.length; i++) {
      const a = parseTime(periods[i].start), b = parseTime(periods[i].end);
      if (!(b > a)) return toast(`Stunde ${periods[i].label}: Ende muss nach Beginn liegen.`, 'bad');
      if (i && a < parseTime(periods[i - 1].end)) return toast(`Stunde ${periods[i].label} überlappt die vorherige.`, 'bad');
    }
    store.commit(s => ({ ...s, settings: { ...s.settings, periods: structuredClone(periods) } })); toast('Stundenraster gespeichert.', 'ok');
  };

  root.replaceChildren(h('div', { class: 'page narrow' },
    h('h2', null, 'Daten & Einstellungen'),
    h('div', { class: 'card' }, h('h3', null, 'Schule'),
      field('Name der Schule', h('input', { value: state.settings.schoolName, onchange: e => store.commit(s => ({ ...s, settings: { ...s.settings, schoolName: e.target.value } })) }))),
    h('div', { class: 'card' }, h('h3', null, 'Stundenraster'),
      h('p', { class: 'muted small' }, 'Zeiten der Unterrichtsstunden (Lücken dazwischen sind Pausen). Der Kalender zeichnet danach seine Zeitachse. Stunden außerhalb des Rasters werden als Konflikt markiert.'),
      h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Std.', 'Beginn', 'Ende', ''].map(x => h('th', null, x)))), tbody),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { const last = periods.at(-1); const end = parseTime(last.end) + 5; const f = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; periods.push({ label: String(periods.length + 1), start: f(end), end: f(end + 45) }); redraw(); } }, '＋ Stunde'), h('button', { class: 'btn primary', onclick: savePeriods }, 'Raster speichern'))),
    h('div', { class: 'card' }, h('h3', null, 'Sichern & Übertragen'),
      h('p', { class: 'muted small' }, 'Alle Daten liegen nur in diesem Browser (localStorage). Für Backup oder Umzug auf einen anderen Rechner: exportieren und dort importieren.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => download(`stundenplan-${new Date().toISOString().slice(0, 10)}.json`, exportJSON(store.getState())) }, '⬇ Exportieren (JSON)'),
        h('label', { class: 'btn' }, '⬆ Importieren …', h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
          const file = e.target.files[0]; if (!file) return;
          try {
            const r = importJSON(await file.text());
            if (r.problems.length && !(await confirmDialog(`Die Datei enthält ${r.problems.length} Unstimmigkeit(en):\n${r.problems.slice(0, 5).join('\n')}\nTrotzdem importieren?`, 'Importieren'))) return;
            if (await confirmDialog('Aktuelle Daten durch die Datei ersetzen? (Mit ↶ rückgängig zu machen)', 'Ersetzen')) { store.commit(() => r.state); toast('Importiert.', 'ok'); }
          } catch (err) { toast(err.message, 'bad'); }
          e.target.value = '';
        } })))),
    h('div', { class: 'card' }, h('h3', null, 'Beispieldaten'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: async () => { if (await confirmDialog('Aktuelle Daten durch Beispieldaten ersetzen? (Mit ↶ rückgängig zu machen)', 'Demo laden')) { store.commit(() => createDemoState()); toast('Demo-Daten geladen.', 'ok'); } } }, 'Demo laden'),
        h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Alle Daten löschen und leer beginnen? (Mit ↶ rückgängig zu machen)', 'Alles löschen')) { store.commit(() => createEmptyState()); } } }, 'Leer beginnen'))),
    h('p', { class: 'muted small' }, `Stundenplaner v${APP_VERSION}`)));
}
