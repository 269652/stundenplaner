// End-to-End-Smoke-Test im echten Browser (Playwright/Chromium).
// Aufruf: node tools/serve.mjs 8123 &  dann  node tools/e2e.mjs [http://localhost:8123] [screenshot-dir]
import { createRequire } from 'node:module';
// CommonJS-Auflösung respektiert NODE_PATH (globale Playwright-Installation).
const { chromium } = createRequire(import.meta.url)('playwright');

const base = process.argv[2] ?? 'http://localhost:8123';
const shots = process.argv[3];
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const errors = [];
page.on('console', m => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', e => errors.push(e.message));
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${name} ${ok ? '' : extra}`); if (!ok) failed++; };
const S = () => page.evaluate(() => structuredClone(window.__stundenplaner.store.getState()));
const rectOf = sel => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
const shot = name => shots && page.screenshot({ path: `${shots}/${name}.png` });

await page.goto(`${base}/#plan`);
await page.waitForSelector('.lesson');
let s = await S();

// 1) Verschieben per Drag & Drop (Klassenansicht F11: Einzelstunde einen Tag nach rechts, gleiche Stunde)
const f11 = s.classes.find(c => c.name === 'F11').id;
const mover = s.lessons.find(l => l.classes.length === 1 && l.classes[0].classId === f11 && l.length === 1 && l.day <= 3 && l.start <= 4 && !l.locked);
const cols = await page.$$eval('.cal-col', els => els.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; }));
const blk = await rectOf(`.lesson[data-id="${mover.id}"]`);
await page.mouse.move(blk.x + blk.w / 2, blk.y + 20);
await page.mouse.down();
await page.mouse.move(cols[mover.day + 1].x + cols[mover.day + 1].w / 2, blk.y + 20, { steps: 12 });
await shot('e2e-dragging');
await page.mouse.up();
let m2 = (await S()).lessons.find(l => l.id === mover.id);
check('Drag verschiebt Stunde einen Tag weiter', m2.day === mover.day + 1 && m2.start === mover.start, JSON.stringify(m2));

// 2) Undo
await page.evaluate(() => window.__stundenplaner.store.undo());
m2 = (await S()).lessons.find(l => l.id === mover.id);
check('Undo stellt Position wieder her', m2.day === mover.day && m2.start === mover.start);

// 3) Dauer ändern per Resize-Griff
await page.waitForSelector(`.lesson[data-id="${mover.id}"] .resize`);
const rb = await page.$eval(`.lesson[data-id="${mover.id}"] .resize`, e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 4 }; });
const nextSlotY = await page.evaluate(([d, p]) => { const r = document.querySelectorAll('.cal-col')[d].querySelectorAll('.slot')[p + 1].getBoundingClientRect(); return r.top + 10; }, [mover.day, mover.start]);
await page.mouse.move(rb.x, rb.y);
await page.mouse.down();
await page.mouse.move(rb.x, nextSlotY, { steps: 8 });
await page.mouse.up();
check('Resize verlängert auf 2 Stunden', (await S()).lessons.find(l => l.id === mover.id).length === 2);
await page.evaluate(() => window.__stundenplaner.store.undo());

// 4) Neue Stunde durch Aufziehen (Freitag 4.–5. Std.)
const before = (await S()).lessons.length;
// freie Doppel-Slots (zwei aufeinanderfolgende Felder ohne Block) aus dem DOM bestimmen
const free = await page.evaluate(() => {
  const overlap = (a, b) => a.top < b.bottom && b.top < a.bottom;
  const out = [];
  document.querySelectorAll('.cal-col').forEach((col, d) => {
    const lessons = [...col.querySelectorAll('.lesson')].map(l => l.getBoundingClientRect());
    const slots = [...col.querySelectorAll('.slot')].map(e => e.getBoundingClientRect());
    for (let p = 0; p + 1 < slots.length; p++) {
      if (![slots[p], slots[p + 1]].some(sl => lessons.some(l => overlap(l, sl)))) out.push({ d, p, x: slots[p].left + slots[p].width / 2, y1: slots[p].top + slots[p].height / 2, y2: slots[p + 1].top + slots[p + 1].height / 2 });
    }
  });
  return out;
});
const spot = free[0];
await page.mouse.move(spot.x, spot.y1);
await page.mouse.down();
await page.mouse.move(spot.x, spot.y2, { steps: 6 });
await page.mouse.up();
await page.waitForSelector('dialog[open]');
check('Aufziehen öffnet Dialog „Neue Stunde“', (await page.textContent('dialog[open] h3')) === 'Neue Stunde');
check('Dialog füllt Lehrkraft automatisch vor', (await page.$$('dialog[open] .mrow')).length >= 2);
await shot('e2e-dialog');
await page.click('dialog[open] .btn.primary');
s = await S();
const created = s.lessons.at(-1);
check('Speichern legt Stunde mit Dauer 2 an (aufgezogener Slot)', s.lessons.length === before + 1 && created.day === spot.d && created.start === spot.p && created.length === 2 && created.teacherIds.length === 1, JSON.stringify(created));

// 5) Lehrkraft per Drag auf Stunde ziehen
await page.click('.tab:has-text("Lehrkräfte")');
await page.dragAndDrop('.tchip:has-text("Gabi Graf")', `.lesson[data-id="${created.id}"]`);
check('Lehrkraft per Drag zugewiesen', (await S()).lessons.find(l => l.id === created.id).teacherIds.join() === 'GG');

// 6) Alle-Klassen-Ansicht & Konflikte-Panel
await page.click('.seg:has-text("Alle Klassen")');
await page.waitForSelector('.col-head:has-text("F22")');
check('„Alle Klassen“ zeigt 4 Spalten', (await page.$$('.col-head')).length === 4);
await shot('e2e-alle');
await page.click('.tab:has-text("Konflikte")');
check('Konflikte-Panel rendert', !!(await page.$('.side-body')));

// 7) Vertretung automatisch
await page.goto(`${base}/#vertretung`);
await page.waitForSelector('.tbl');
await page.click('button:has-text("Offene automatisch besetzen")');
s = await S();
check('Auto-Vertretung erzeugt Vertretungen', s.substitutions.length >= 1);
await shot('e2e-vertretung');

// 8) Persistenz
await page.reload();
await page.waitForSelector('.tbl');
check('Daten überleben Reload (localStorage)', (await S()).substitutions.length >= 1);

check('Keine Konsolenfehler', errors.length === 0, errors.join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
