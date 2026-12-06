// Minimale DOM-Helfer (kein Framework).
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') value = v;
    else if (['checked', 'selected', 'disabled', 'draggable', 'open'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = c => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  if (value !== undefined) el.value = value;
  return el;
}

export const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

let toastTimer;
export function toast(msg, kind = 'info') {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg; t.className = `toast show ${kind}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
}

/** Modaler Dialog. `build(close)` liefert den Inhalt; Rückgabe: Promise<void> (schließt bei Escape/Backdrop). */
export function openDialog({ title, build, wide = false }) {
  return new Promise(resolve => {
    const dlg = h('dialog', { class: `dlg ${wide ? 'wide' : ''}` });
    const close = () => { dlg.close(); dlg.remove(); resolve(); };
    dlg.append(h('header', { class: 'dlg-head' }, h('h3', null, title), h('button', { class: 'icon-btn', title: 'Schließen', onclick: close }, '✕')));
    const body = h('div', { class: 'dlg-body' });
    dlg.append(body);
    body.append(build(close, body));
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dlg.addEventListener('mousedown', e => { if (e.target === dlg) close(); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export function confirmDialog(message, okLabel = 'Löschen') {
  return new Promise(resolve => {
    let done = false;
    openDialog({
      title: 'Bitte bestätigen',
      build: close => h('div', null,
        h('p', null, message),
        h('div', { class: 'row end' },
          h('button', { class: 'btn', onclick: close }, 'Abbrechen'),
          h('button', { class: 'btn danger', onclick: () => { done = true; close(); } }, okLabel))),
    }).then(() => resolve(done));
  });
}

export const field = (label, control, hint) => h('label', { class: 'field' }, h('span', { class: 'lbl' }, label), control, hint ? h('small', { class: 'hint' }, hint) : null);

export function select(options, value, onchange, attrs = {}) {
  return h('select', { onchange: e => onchange(e.target.value), ...attrs },
    options.map(o => h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label)));
}

export function download(filename, text, mime = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: filename });
  document.body.append(a); a.click(); a.remove();
}

export const textColor = hex => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#111';
  const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111827' : '#ffffff';
};

/** Segment-Auswahl (z. B. ganz | halb | ¼). */
export function segmented(options, value, onchange) {
  return h('div', { class: 'segs sm', role: 'group' }, options.map(o =>
    h('button', { type: 'button', dataset: { v: o.value }, class: `seg ${String(o.value) === String(value) ? 'on' : ''}`, onclick: () => onchange(o.value) }, o.label)));
}

export const initials = name => (name || '?').split(/\s+/).map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase();
