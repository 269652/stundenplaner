import { h } from './dom.js';
import { createStore } from '../core/store.js';
import { createEmptyState } from '../core/model.js';
import { createDemoState } from '../core/demo.js';
import { TABS, APP_VERSION } from '../core/meta.js';
import { defaultPlanUi, renderPlan } from './plan.js';
import { renderKollegium } from './kollegium.js';
import { renderKlassen } from './klassen.js';
import { renderFaecher } from './faecher.js';
import { defaultVertretungUi, renderVertretung } from './vertretung.js';
import { defaultAnalyseUi, renderAnalyse } from './analyse.js';
import { renderDaten } from './daten.js';

const KEY = 'stundenplaner.v1';
let firstVisit = false;
try { firstVisit = !globalThis.localStorage.getItem(KEY); } catch { firstVisit = true; /* privater Modus: kein Speicher */ }
const store = createStore({ initial: firstVisit ? createDemoState() : createEmptyState(), key: KEY });

const ui = { plan: defaultPlanUi(), vertretung: defaultVertretungUi(), analyse: defaultAnalyseUi(), focusIds: null, rerender: () => render() };
const VIEWS = { plan: renderPlan, kollegium: renderKollegium, klassen: renderKlassen, faecher: renderFaecher, vertretung: renderVertretung, analyse: renderAnalyse, daten: renderDaten };

const tabFromHash = () => (TABS.find(t => `#${t.id}` === location.hash) ?? TABS[0]).id;
let current = tabFromHash();

const nav = h('nav', { class: 'tabs-main' });
const main = h('main', { id: 'main' });
const title = h('span', { class: 'school' });
document.body.append(h('header', { class: 'app-head' }, h('div', { class: 'brand' }, h('span', { class: 'logo' }, '▦'), h('b', null, 'Stundenplaner'), title), nav), main);

function render() {
  const s = store.getState();
  title.textContent = s.settings.schoolName;
  nav.replaceChildren(...TABS.map(t => h('a', { href: `#${t.id}`, class: `tab-link ${t.id === current ? 'on' : ''}` }, t.label)));
  try { VIEWS[current](main, { store, ui, state: s }); }
  catch (e) { console.error(e); main.replaceChildren(h('pre', { class: 'crash' }, `Fehler in Ansicht „${current}“:\n${e.stack}`)); }
}
window.addEventListener('hashchange', () => { current = tabFromHash(); render(); });
store.subscribe(render);
window.addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); store.undo(); }
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); store.redo(); }
});
render();
if (firstVisit) setTimeout(() => import('./dom.js').then(m => m.toast('Willkommen! Du siehst Beispieldaten – unter „Daten & Einstellungen“ kannst du leer beginnen.', 'info')), 400);
window.__stundenplaner = { store, version: APP_VERSION };
