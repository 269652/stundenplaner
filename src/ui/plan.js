import { h, select, toast, textColor } from './dom.js';
import { renderCalendar } from './calendar.js';
import { openLessonDialog } from './lessonDialog.js';
import { updateItem, addItem } from '../core/model.js';
import { detectConflicts, wouldConflict, CONFLICT_TYPES } from '../core/conflicts.js';
import { missingLessons, suggestSlots, chunkLength } from '../core/suggest.js';
import { autoFill } from '../core/autoplan.js';
import { optimize } from '../core/optimizer.js';
import { familien, kurse } from '../core/groups.js';
import { lessonStatusOn, affectedLessons } from '../core/substitution.js';
import { teacherStats } from '../core/analytics.js';
import { addDays, dateOfDay, mondayOf, isoWeek, formatDateDE, todayISO, dayIndexOf, DAY_SHORT, DAY_NAMES } from '../core/time.js';
import { subjectOf, teacherOf, classOf, lessonClassLabel, lessonTeacherLabel, lessonTouchesClass, slotLabel } from './common.js';

export function defaultPlanUi() {
  const t = todayISO();
  return { mode: 'klasse', entity: null, week: dayIndexOf(t) === null ? addDays(mondayOf(t), 7) : mondayOf(t), day: 0, showAbs: true, panel: 'vorschlaege' };
}

export function renderPlan(root, { store, ui }) {
  const state = store.getState();
  const p = ui.plan;
  const fams = familien(state), kurs = kurse(state);
  if (p.mode === 'klasse' && !classOf(state, p.entity)) p.entity = fams[0]?.id ?? null;
  if (p.mode === 'lehrer' && !teacherOf(state, p.entity)) p.entity = state.teachers[0]?.id ?? null;

  const conflicts = detectConflicts(state);
  const byLesson = new Map();
  for (const c of conflicts) for (const id of c.lessonIds) { if (!byLesson.has(id)) byLesson.set(id, []); byLesson.get(id).push(c); }

  // ── Toolbar ────────────────────────────────────────────────────────────
  const seg = (label, mode) => h('button', { class: `seg ${p.mode === mode ? 'on' : ''}`, onclick: () => { p.mode = mode; p.entity = mode === 'klasse' ? fams[0]?.id : mode === 'lehrer' ? state.teachers[0]?.id : null; ui.rerender(); } }, label);
  const entitySelect = p.mode === 'klasse'
    ? select([...fams.map(c => ({ value: c.id, label: c.name })), ...kurs.map(c => ({ value: c.id, label: `◧ ${c.name}` }))], p.entity, v => { p.entity = v; ui.rerender(); })
    : p.mode === 'lehrer' ? select(state.teachers.map(t => ({ value: t.id, label: t.name })), p.entity, v => { p.entity = v; ui.rerender(); }) : null;
  const dateLabel = p.mode === 'alle'
    ? `${DAY_NAMES[p.day]}, ${formatDateDE(dateOfDay(p.week, p.day))}`
    : `KW ${isoWeek(p.week)} · ${formatDateDE(p.week).slice(0, 6)}–${formatDateDE(addDays(p.week, 4))}`;
  const step = n => () => { p.week = addDays(p.week, 7 * n); ui.rerender(); };

  const toolbar = h('div', { class: 'toolbar' },
    h('div', { class: 'segs' }, seg('Klasse', 'klasse'), seg('Lehrkraft', 'lehrer'), seg('Alle Klassen', 'alle')),
    entitySelect,
    h('div', { class: 'weeknav' },
      h('button', { class: 'icon-btn', title: 'Vorherige Woche', onclick: step(-1) }, '‹'),
      h('b', null, dateLabel),
      h('button', { class: 'icon-btn', title: 'Nächste Woche', onclick: step(1) }, '›'),
      h('button', { class: 'btn small', onclick: () => { const t = todayISO(); p.week = dayIndexOf(t) === null ? addDays(mondayOf(t), 7) : mondayOf(t); ui.rerender(); } }, 'Heute')),
    p.mode === 'alle' ? h('div', { class: 'segs' }, DAY_SHORT.slice(0, state.settings.days).map((d, i) => h('button', { class: `seg ${p.day === i ? 'on' : ''}`, onclick: () => { p.day = i; ui.rerender(); } }, d))) : null,
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.showAbs, onchange: e => { p.showAbs = e.target.checked; ui.rerender(); } }), ' Abwesenheiten'),
    h('span', { class: 'spacer' }),
    h('button', { class: 'btn', title: 'Alle Stunden der Stundentafel automatisch einplanen', onclick: () => {
      const r = autoFill(state);
      if (!r.placed && !r.failed.length) return toast('Nichts zu planen – die Stundentafel ist erfüllt.');
      store.commit(() => r.state);
      toast(`${r.placed} Stunden eingeplant${r.failed.length ? `, ${r.failed.reduce((n, f) => n + f.count, 0)} nicht planbar` : ''}.`, r.failed.length ? 'warn' : 'ok');
    } }, '🪄 Fehlende planen'),
    h('button', { class: 'btn', title: 'Konflikte und Hohlstunden per Simulated Annealing minimieren (fixierte Stunden bleiben)', onclick: () => {
      const r = optimize(state, { iterations: 8000, seed: Date.now() % 100000, teacherId: p.mode === 'lehrer' ? p.entity : null });
      if (r.after >= r.before) return toast('Bereits optimal – keine Verbesserung gefunden.');
      store.commit(() => r.state);
      toast(`Optimiert: Kosten ${Math.round(r.before)} → ${Math.round(r.after)}`, 'ok');
    } }, p.mode === 'lehrer' ? '⚙ Lehrkraft optimieren' : '⚙ Optimieren'),
    h('button', { class: 'btn', disabled: !store.canUndo(), onclick: () => store.undo(), title: 'Rückgängig (Strg+Z)' }, '↶'),
    h('button', { class: 'btn', disabled: !store.canRedo(), onclick: () => store.redo(), title: 'Wiederholen (Strg+Y)' }, '↷'),
    h('button', { class: 'btn primary', onclick: () => newLesson(0, 0, 1) }, '＋ Stunde'));

  // ── Kalender ───────────────────────────────────────────────────────────
  const dateFor = lesson => dateOfDay(p.week, lesson.day);
  const touches = (l, key) => {
    if (p.mode === 'klasse') return l.day === +key && lessonTouchesClass(state, l, p.entity);
    if (p.mode === 'lehrer') return l.day === +key && l.teacherIds.includes(p.entity);
    return l.day === p.day && lessonTouchesClass(state, l, key);
  };

  function itemFor(l, key) {
    const subj = subjectOf(state, l.subjectId);
    const st = p.showAbs ? lessonStatusOn(state, dateFor(l), l) : { status: 'normal', teacherIds: l.teacherIds, absentIds: [] };
    const color = subj?.color ?? '#94a3b8';
    const teachers = st.status === 'normal' || st.status === 'teilbesetzt' ? l.teacherIds : (st.status === 'vertretung' ? st.teacherIds : l.teacherIds);
    const sub = p.mode === 'lehrer' ? lessonClassLabel(state, l) : `${lessonTeacherLabel(state, st.status === 'vertretung' ? st.teacherIds : l.teacherIds)}${l.room ? ' · ' + l.room : ''}`;
    const badges = [];
    if (st.status === 'offen') badges.push({ text: 'Vertretung nötig', kind: 'bad' });
    if (st.status === 'vertretung') badges.push({ text: `Vertr.: ${lessonTeacherLabel(state, [st.substituteId])}`, kind: 'ok' });
    if (st.status === 'entfall') badges.push({ text: 'Entfällt', kind: 'bad' });
    if (st.status === 'teilbesetzt') badges.push({ text: `${lessonTeacherLabel(state, st.absentIds)} fehlt`, kind: 'warn' });
    const cs = byLesson.get(l.id) ?? [];
    const errs = cs.filter(c => c.severity === 'error').length, warns = cs.length - errs;
    if (errs) badges.push({ text: `⛔ ${errs}`, kind: 'bad' }); else if (warns) badges.push({ text: `⚠ ${warns}`, kind: 'warn' });
    return {
      lesson: l, title: p.mode === 'alle' ? (subj?.short ?? '?') : (subj?.name ?? 'Stunde'), sub, color, fg: textColor(color), status: st.status, badges,
      tooltip: `${subj?.name ?? ''} · ${lessonClassLabel(state, l)} · ${lessonTeacherLabel(state, teachers) || 'keine Lehrkraft'}\n${slotLabel(state, l.day, l.start, l.length)}${cs.length ? '\n' + cs.map(c => c.message).join('\n') : ''}`,
    };
  }

  const columns = p.mode === 'alle'
    ? fams.map(c => ({ key: c.id, label: c.name, sub: `${c.size || ''}${c.size ? ' Kinder' : ''}` }))
    : Array.from({ length: state.settings.days }, (_, d) => ({ key: String(d), label: DAY_NAMES[d], sub: formatDateDE(dateOfDay(p.week, d)).slice(0, 6), highlight: dateOfDay(p.week, d) === todayISO() }));

  const items = key => {
    const out = state.lessons.filter(l => touches(l, key)).map(l => itemFor(l, key));
    if (p.mode === 'lehrer' && p.showAbs) { // Vertretungen, die diese Lehrkraft übernimmt (nicht verschiebbar)
      const date = dateOfDay(p.week, +key);
      for (const x of affectedLessons(state, date)) if (x.substituteId === p.entity && !x.lesson.teacherIds.includes(p.entity)) {
        const it = itemFor(x.lesson, key); out.push({ ...it, ghost: true, sub: `Vertretung für ${lessonTeacherLabel(state, x.absentIds)}`, badges: [{ text: 'Vertretung', kind: 'ok' }] });
      }
    }
    return out;
  };

  const patchFor = (lesson, colKey, start, length) => {
    const patch = { start, length };
    if (p.mode !== 'alle') patch.day = +colKey;
    else if (colKey !== p.entity && lesson.classes.length === 1) { /* Spaltenwechsel = Klassenwechsel (nur bei einer Klasse) */
      const from = lesson.classes[0].classId; const here = lessonTouchesClass(state, lesson, colKey);
      if (!here && from !== colKey) patch.classes = [{ classId: colKey, share: lesson.classes[0].share }];
    }
    return patch;
  };
  function notifyConflicts(id, patch) {
    const cs = wouldConflict(state, id, patch).filter(c => c.severity === 'error');
    if (cs.length) toast(`Konflikt: ${cs.map(c => c.message).slice(0, 2).join(' · ')}`, 'warn');
  }
  let prevKey = '', prevVal = null;
  const cal = renderCalendar({
    periods: state.settings.periods, columns, items,
    focusIds: ui.focusIds,
    onOpen: id => openLessonDialog(store, { lessonId: id }),
    onCreate: (key, start, length) => newLesson(key, start, length),
    onMove: (id, key, start) => { const l = state.lessons.find(x => x.id === id); const patch = patchFor(l, key, start, l.length); notifyConflicts(id, patch); store.commit(s => updateItem(s, 'lessons', id, patch)); },
    onResize: (id, length) => { notifyConflicts(id, { length }); store.commit(s => updateItem(s, 'lessons', id, { length })); },
    preview: (id, key, start, length) => {
      const k = `${id}|${key}|${start}|${length}`; if (k === prevKey) return prevVal;
      const l = state.lessons.find(x => x.id === id);
      const cs = wouldConflict(state, id, patchFor(l, key, start, length)).filter(c => c.severity === 'error');
      prevKey = k; prevVal = { bad: cs.length > 0, msg: cs.map(c => c.message).join(' · ') }; return prevVal;
    },
    onDropTeacher: (id, teacherId, add) => {
      const l = state.lessons.find(x => x.id === id);
      const teacherIds = add ? [...new Set([...l.teacherIds, teacherId])] : [teacherId];
      notifyConflicts(id, { teacherIds });
      store.commit(s => updateItem(s, 'lessons', id, { teacherIds }));
    },
  });

  function newLesson(key, start, length) {
    const defaults = { start, length };
    if (p.mode === 'klasse') { defaults.day = +key; defaults.classes = p.entity ? [{ classId: p.entity, share: 1 }] : []; }
    else if (p.mode === 'lehrer') { defaults.day = +key; defaults.teacherIds = p.entity ? [p.entity] : []; defaults.subjectId = teacherOf(state, p.entity)?.subjects[0]; }
    else { defaults.day = p.day; defaults.classes = [{ classId: key, share: 1 }]; }
    if (!state.subjects.length) return toast('Bitte zuerst Fächer anlegen (Reiter „Fächer & Stundentafel“).', 'warn');
    if (!familien(state).length) return toast('Bitte zuerst Klassen anlegen (Reiter „Klassen & Kurse“).', 'warn');
    openLessonDialog(store, { defaults });
  }

  // ── Seitenleiste ───────────────────────────────────────────────────────
  const tab = (id, label, n) => h('button', { class: `tab ${p.panel === id ? 'on' : ''}`, onclick: () => { p.panel = id; ui.rerender(); } }, label, n != null ? h('span', { class: `count ${n ? '' : 'zero'}` }, n) : null);
  const errCount = conflicts.filter(c => c.severity === 'error').length;
  let panelBody;
  if (p.panel === 'vorschlaege') {
    let miss = missingLessons(state);
    if (p.mode === 'klasse') miss = miss.filter(m => m.classId === p.entity || !fams.some(f => f.id === p.entity));
    const place = (m, slot) => {
      store.commit(s => addItem(s, 'lessons', { day: slot.day, start: slot.start, length: slot.length, subjectId: m.subjectId, classes: [{ classId: m.classId, share: 1 }], teacherIds: [slot.teacherId] }).state);
      toast(`${subjectOf(state, m.subjectId)?.name} für ${classOf(state, m.classId)?.name}: ${slotLabel(state, slot.day, slot.start, slot.length)}`, 'ok');
    };
    panelBody = h('div', null,
      h('p', { class: 'muted small' }, 'Fehlende Stunden laut Stundentafel – Klick auf einen Zeitvorschlag trägt die Stunde samt passender Lehrkraft ein.'),
      miss.length ? miss.slice(0, 24).map(m => {
        const subj = subjectOf(state, m.subjectId);
        const len = chunkLength(subj, m.missing);
        const sg = suggestSlots(state, { subjectId: m.subjectId, classes: [{ classId: m.classId, share: 1 }], length: len, limit: 3 });
        return h('div', { class: 'sug' },
          h('div', { class: 'sug-head' }, h('span', { class: 'dot', style: { background: subj?.color } }), h('b', null, subj?.name), ' · ', classOf(state, m.classId)?.name, h('span', { class: 'pill' }, len > 1 ? `${m.missing} Std. fehlen · Block ${len}` : `${m.missing}× fehlt`)),
          h('div', { class: 'chips' }, sg.length ? sg.map(s => h('button', { class: 'chip btn-chip', title: `mit ${teacherOf(state, s.teacherId)?.name}`, onclick: () => place(m, s) }, `${slotLabel(state, s.day, s.start, s.length)} · ${teacherOf(state, s.teacherId)?.short}`)) : h('span', { class: 'muted small' }, 'kein freier Slot')));
      }) : h('div', { class: 'okbox' }, '✓ Stundentafel erfüllt'));
  } else if (p.panel === 'konflikte') {
    panelBody = conflicts.length ? h('div', null, ['error', 'warn'].map(sev => {
      const cs = conflicts.filter(c => c.severity === sev);
      return cs.length ? h('div', null, h('h4', null, sev === 'error' ? `Fehler (${cs.length})` : `Hinweise (${cs.length})`),
        cs.slice(0, 80).map(c => h('button', { class: `conf ${sev}`, onclick: () => c.lessonIds[0] ? openLessonDialog(store, { lessonId: c.lessonIds[0] }) : null },
          h('b', null, CONFLICT_TYPES[c.type].label), h('small', null, c.message, c.day != null && c.period != null ? ` · ${slotLabel(state, c.day, c.period)}` : '')))) : null;
    })) : h('div', { class: 'okbox' }, '✓ Keine Konflikte');
  } else {
    const stats = new Map(teacherStats(state).map(t => [t.id, t]));
    panelBody = h('div', null,
      h('p', { class: 'muted small' }, 'Lehrkraft auf eine Stunde ziehen = zuweisen (Alt = zusätzlich eintragen, z. B. Teamteaching).'),
      state.teachers.map(t => { const st = stats.get(t.id); const pct = t.deputat ? Math.min(100, (st.planned / t.deputat) * 100) : 0;
        return h('div', { class: 'tchip', draggable: true, ondragstart: e => { e.dataTransfer.setData('text/teacher', t.id); e.dataTransfer.effectAllowed = 'copyMove'; } },
          h('div', null, h('b', null, t.short || t.name), ' ', h('span', { class: 'muted' }, t.name)),
          h('div', { class: 'bar' }, h('i', { class: st.planned > t.deputat ? 'over' : '', style: { width: `${pct}%` } })),
          h('small', null, `${st.planned}/${t.deputat} h · ${t.subjects.map(s => subjectOf(state, s)?.short).join(', ')}`));
      }));
  }
  const side = h('aside', { class: 'side' }, h('div', { class: 'tabs' }, tab('vorschlaege', 'Vorschläge', missingLessons(state).length), tab('konflikte', 'Konflikte', errCount), tab('lehrer', 'Lehrkräfte')), h('div', { class: 'side-body' }, panelBody));

  const scrollEl = root.querySelector?.('.cal-scroll');
  const keepTop = scrollEl?.scrollTop ?? 0;
  const main = h('div', { class: 'cal-scroll' }, cal);
  root.replaceChildren(toolbar, h('div', { class: 'plan-layout' }, main, side));
  main.scrollTop = keepTop;
}
