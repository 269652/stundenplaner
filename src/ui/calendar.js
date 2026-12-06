// Outlook-artige Kalenderkomponente: Zeitachse, Spalten, Stunden als Blöcke.
// Interaktionen (Pointer Events): Klick/Aufziehen auf leere Fläche = neue Stunde,
// Block ziehen = verschieben (rastet auf Stundenraster ein, Live-Konfliktfarbe),
// unterer Griff = Dauer ändern, Klick auf Block = bearbeiten.
import { h } from './dom.js';
import { dayBounds, periodRect, minuteAtY, periodAtMinute, nearestPeriodStart, clampStart, layoutLanes } from '../core/geometry.js';
import { parseTime } from '../core/time.js';

const PX = 1.55; // Pixel pro Minute

/**
 * opts: { periods, columns:[{key,label,sub,highlight}], items(colKey)→[{lesson, title, sub, color, fg, badges[], status, ghost}],
 *         onOpen(id), onCreate(colKey,start,length), onMove(id,colKey,start), onResize(id,length),
 *         preview(id,colKey,start,length)→{bad:boolean,msg}, onDropTeacher(id,teacherId,add), focusIds:Set }
 */
export function renderCalendar(opts) {
  const { periods, columns } = opts;
  const { startMin, endMin } = dayBounds(periods);
  const geo = { dayStartMin: startMin, pxPerMin: PX };
  const height = (endMin - startMin) * PX;
  const root = h('div', { class: 'cal' });

  root.append(h('div', { class: 'cal-head' },
    h('div', { class: 'gutter-head' }),
    columns.map(c => h('div', { class: `col-head ${c.highlight ? 'hl' : ''}` }, h('b', null, c.label), c.sub ? h('small', null, c.sub) : null))));

  const body = h('div', { class: 'cal-body' });
  const gutter = h('div', { class: 'gutter', style: { height: `${height}px` } },
    periods.map((p, i) => h('div', { class: 'tick', style: { top: `${(parseTime(p.start) - startMin) * PX}px`, height: `${(parseTime(p.end) - parseTime(p.start)) * PX}px` } },
      h('b', null, p.label), h('span', null, p.start))));
  body.append(gutter);

  const colEls = new Map();
  for (const col of columns) {
    const el = h('div', { class: 'cal-col', dataset: { key: col.key }, style: { height: `${height}px` } });
    colEls.set(col.key, el);
    periods.forEach((p, i) => {
      const r = periodRect(periods, i, 1, geo);
      el.append(h('div', { class: 'slot', dataset: { p: i }, style: { top: `${r.top}px`, height: `${r.height}px` } },
        h('button', { class: 'plus', title: 'Stunde hinzufügen', tabindex: -1, onpointerdown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); opts.onCreate(col.key, i, 1); } }, '+')));
    });
    const items = opts.items(col.key);
    const lanes = layoutLanes(items.map(i => i.lesson));
    for (const it of items) {
      const l = it.lesson, r = periodRect(periods, l.start, l.length, geo), ln = lanes[l.id] ?? { lane: 0, lanes: 1 };
      const draggable = !it.ghost && !l.locked;
      const blk = h('div', {
        class: `lesson ${it.status || ''} ${it.ghost ? 'ghost' : ''} ${l.locked ? 'locked' : ''} ${opts.focusIds?.has(l.id) ? 'focus' : ''}`,
        dataset: { id: l.id },
        title: it.tooltip || '',
        style: { top: `${r.top + 1}px`, height: `${r.height - 2}px`, left: `calc(${(ln.lane / ln.lanes) * 100}% + 2px)`, width: `calc(${100 / ln.lanes}% - 4px)`, background: it.color, color: it.fg },
      },
      h('div', { class: 'l-title' }, it.title, l.locked ? ' 🔒' : ''),
      h('div', { class: 'l-sub' }, it.sub),
      it.badges?.length ? h('div', { class: 'l-badges' }, it.badges.map(b => h('span', { class: `badge ${b.kind || ''}` }, b.text))) : null,
      draggable ? h('div', { class: 'resize', title: 'Dauer ändern' }) : null);
      if (!it.ghost) {
        blk.addEventListener('pointerdown', e => startDrag(e, blk, l, col.key, draggable));
        blk.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/teacher')) { e.preventDefault(); blk.classList.add('drop-target'); } });
        blk.addEventListener('dragleave', () => blk.classList.remove('drop-target'));
        blk.addEventListener('drop', e => { blk.classList.remove('drop-target'); const t = e.dataTransfer.getData('text/teacher'); if (t) { e.preventDefault(); opts.onDropTeacher?.(l.id, t, e.altKey); } });
      }
      el.append(blk);
    }
    el.addEventListener('pointerdown', e => { if (e.target.closest('.lesson')) return; startSelect(e, el, col.key); });
    body.append(el);
  }
  root.append(body);

  const pointerMinute = (el, clientY) => minuteAtY(clientY - el.getBoundingClientRect().top, geo);
  const colAt = x => {
    let best = null, bd = Infinity;
    for (const [key, el] of colEls) { const r = el.getBoundingClientRect(); const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0; if (d < bd) { bd = d; best = key; } }
    return best;
  };

  // ── Aufziehen = neue Stunde ────────────────────────────────────────────────
  function startSelect(e, el, key) {
    if (e.button !== 0) return;
    const from = periodAtMinute(periods, pointerMinute(el, e.clientY));
    let to = from, moved = false;
    const sel = h('div', { class: 'selection' }); el.append(sel);
    const draw = () => { const a = Math.min(from, to), b = Math.max(from, to), r = periodRect(periods, a, b - a + 1, geo); sel.style.top = `${r.top}px`; sel.style.height = `${r.height}px`; };
    draw();
    const move = ev => { const p = periodAtMinute(periods, pointerMinute(el, ev.clientY)); if (p !== to) { to = p; moved = true; draw(); } };
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', cancel);
      sel.remove(); const a = Math.min(from, to), b = Math.max(from, to);
      opts.onCreate(key, a, b - a + 1);
    };
    const cancel = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); sel.remove(); };
    el.setPointerCapture(e.pointerId);
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', cancel);
  }

  // ── Block: Klick / Ziehen / Größe ──────────────────────────────────────────
  function startDrag(e, blk, lesson, fromKey, draggable) {
    if (e.button !== 0) return;
    e.preventDefault();
    const isResize = !!e.target.closest('.resize') && draggable;
    const x0 = e.clientX, y0 = e.clientY;
    const rect = blk.getBoundingClientRect();
    const grabY = y0 - rect.top;
    let dragging = false, target = null, drop = null, ghost = null;
    blk.setPointerCapture(e.pointerId);

    const showDrop = (key, start, length) => {
      const colEl = colEls.get(key);
      if (!drop) drop = h('div', { class: 'drop' });
      if (drop.parentNode !== colEl) colEl.append(drop);
      const r = periodRect(periods, start, length, geo);
      drop.style.top = `${r.top}px`; drop.style.height = `${r.height}px`;
      const pv = opts.preview?.(lesson.id, key, start, length);
      drop.classList.toggle('bad', !!pv?.bad);
      drop.dataset.msg = pv?.msg || '';
    };

    const move = ev => {
      if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      if (!dragging) {
        dragging = true;
        if (!isResize) { ghost = blk.cloneNode(true); ghost.classList.add('dragging'); ghost.style.cssText += `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;pointer-events:none;z-index:50;`; document.body.append(ghost); blk.classList.add('moving'); }
      }
      if (isResize) {
        const colEl = colEls.get(fromKey);
        const last = periodAtMinute(periods, pointerMinute(colEl, ev.clientY));
        const len = Math.max(1, Math.min(periods.length - lesson.start, last - lesson.start + 1));
        target = { key: fromKey, start: lesson.start, length: len }; showDrop(fromKey, lesson.start, len);
      } else {
        ghost.style.left = `${rect.left + ev.clientX - x0}px`; ghost.style.top = `${rect.top + ev.clientY - y0}px`;
        const key = colAt(ev.clientX), colEl = colEls.get(key);
        const topMin = pointerMinute(colEl, ev.clientY - grabY);
        const start = clampStart(periods, nearestPeriodStart(periods, topMin), lesson.length);
        target = { key, start, length: lesson.length }; showDrop(key, start, lesson.length);
      }
    };
    const end = () => {
      blk.removeEventListener('pointermove', move); blk.removeEventListener('pointerup', up); blk.removeEventListener('pointercancel', end);
      ghost?.remove(); drop?.remove(); blk.classList.remove('moving');
    };
    const up = () => {
      end();
      if (!dragging) { opts.onOpen(lesson.id); return; }
      if (isResize) { if (target.length !== lesson.length) opts.onResize(lesson.id, target.length); }
      else if (target.key !== fromKey || target.start !== lesson.start) opts.onMove(lesson.id, target.key, target.start);
    };
    const esc = ev => { if (ev.key === 'Escape') { end(); document.removeEventListener('keydown', esc); } };
    document.addEventListener('keydown', esc, { once: true });
    blk.addEventListener('pointermove', move); blk.addEventListener('pointerup', up); blk.addEventListener('pointercancel', end);
  }

  // „Jetzt“-Linie
  return root;
}
