import { h, openDialog, field, select, toast, confirmDialog, segmented, initials } from './dom.js';
import { addItem, updateItem, removeItem, newId } from '../core/model.js';
import { findOrCreateKurs, allStufen, familien, kurse } from '../core/groups.js';
import { detectConflicts, CONFLICT_TYPES } from '../core/conflicts.js';
import { rankTeachers, suggestSlots } from '../core/suggest.js';
import { classOf, teacherOf, subjectOf, shareLabel, periodOptions, dayOptions, slotLabel } from './common.js';

/** Dialog zum Anlegen/Bearbeiten einer Stunde. defaults: {day,start,length,classes,teacherIds,subjectId} */
export function openLessonDialog(store, { lessonId = null, defaults = {} } = {}) {
  const state0 = store.getState();
  const existing = lessonId ? state0.lessons.find(l => l.id === lessonId) : null;
  const f = existing ? structuredClone(existing) : {
    day: 0, start: 0, length: 1, subjectId: state0.subjects[0]?.id ?? null, classes: [], teacherIds: [], room: '', note: '', locked: false, ...structuredClone(defaults),
  };
  let ws = state0;              // Arbeitszustand (inkl. noch nicht gespeicherter Kurse)
  const pendingKurse = [];
  let autoTeacher = !existing && !f.teacherIds.length; // solange nicht manuell gewählt, automatisch füllen
  let stufePick = allStufen(state0)[0] ?? 1;

  let lengthTouched = !!existing || (defaults.length ?? 1) > 1; // vom Nutzer gewählte Dauer nie überschreiben
  const applyBlock = () => { const b = subjectOf(ws, f.subjectId)?.blockLength; if (!lengthTouched && b > 1) f.length = b; };
  const clampLen = () => { f.length = Math.max(1, Math.min(f.length, ws.settings.periods.length - f.start)); };
  const autoFillTeacher = () => {
    if (!autoTeacher || !f.classes.length) return;
    const best = rankTeachers(ws, { subjectId: f.subjectId, classes: f.classes, day: f.day, start: f.start, length: f.length, ignoreLessonId: lessonId }).find(r => r.eligible && r.qualified);
    f.teacherIds = best ? [best.teacherId] : [];
  };
  applyBlock();
  autoFillTeacher();

  const title = existing ? 'Stunde bearbeiten' : 'Neue Stunde';
  return openDialog({
    title, wide: true,
    build: (close, body) => {
      const redraw = () => { applyBlock(); clampLen(); autoFillTeacher(); body.replaceChildren(content()); };

      const save = () => {
        if (!f.classes.length) return toast('Bitte mindestens eine Klasse oder einen Kurs wählen.', 'bad');
        store.commit(s => {
          let t = s;
          for (const k of pendingKurse) t = findOrCreateKurs(t, k).state;
          const data = { day: f.day, start: f.start, length: f.length, subjectId: f.subjectId, classes: f.classes, teacherIds: f.teacherIds, room: f.room, note: f.note, locked: f.locked };
          return existing ? updateItem(t, 'lessons', existing.id, data) : addItem(t, 'lessons', data).state;
        });
        close();
      };

      const conflictList = () => {
        const tmp = structuredClone(ws);
        const id = existing?.id ?? '__new__';
        if (existing) Object.assign(tmp.lessons.find(l => l.id === id), f); else tmp.lessons.push({ ...structuredClone(f), id });
        const cs = detectConflicts(tmp).filter(c => c.lessonIds.includes(id));
        return h('ul', { class: 'conflicts' }, cs.length
          ? cs.map(c => h('li', { class: c.severity }, h('b', null, c.severity === 'error' ? '⛔ ' : '⚠ '), CONFLICT_TYPES[c.type].label, ': ', c.message))
          : h('li', { class: 'ok' }, '✓ Keine Konflikte'));
      };

      const SHARES = [{ value: 1, label: 'ganz' }, { value: 0.5, label: 'halb' }, { value: 0.25, label: '¼' }];
      const classRows = () => h('div', { class: 'rows' }, f.classes.length ? f.classes.map((c, i) => {
        const cl = classOf(ws, c.classId), isKurs = cl?.kind === 'kurs';
        const detail = isKurs ? (cl.members || []).map(m => `${classOf(ws, m.classId)?.name ?? '?'} ${Math.round(m.share * 100)} %`).join(' · ') : `Stufe ${(cl?.stufen || []).join('+') || '–'}${cl?.size ? ` · ${cl.size} Kinder` : ''}`;
        return h('div', { class: 'mrow' },
          h('span', { class: 'swatch-dot', style: { background: cl?.color || '#94a3b8' } }),
          h('div', { class: 'minfo' }, h('div', { class: 'mname' }, cl?.name ?? c.classId, isKurs ? h('span', { class: 'tag kurs' }, 'Kurs') : null), h('div', { class: 'msub' }, detail)),
          segmented(SHARES, c.share, v => { c.share = +v; redraw(); }),
          h('button', { class: 'icon-btn sm', title: 'Entfernen', onclick: () => { f.classes.splice(i, 1); redraw(); } }, '✕'));
      }) : h('div', { class: 'empty' }, 'Noch keine Klasse gewählt'));

      const teacherSection = () => {
        const ranked = rankTeachers(ws, { subjectId: f.subjectId, classes: f.classes, day: f.day, start: f.start, length: f.length, ignoreLessonId: lessonId });
        const opts = [{ value: '', label: 'Lehrkraft hinzufügen …' }, ...ranked.filter(r => !f.teacherIds.includes(r.teacherId)).map(r => {
          const t = teacherOf(ws, r.teacherId);
          return { value: r.teacherId, label: `${r.eligible ? '✓' : '⛔'} ${t.name}${r.qualified ? '' : ' (anderes Fach)'}${r.reasons.length ? ' · ' + r.reasons.join(', ') : ''}${r.eligible ? '' : ' – nicht frei'}` };
        })];
        const rowOf = id => ranked.find(r => r.teacherId === id);
        return h('div', null,
          h('div', { class: 'rows' }, f.teacherIds.length ? f.teacherIds.map((id, i) => {
            const t = teacherOf(ws, id), r = rowOf(id);
            return h('div', { class: 'mrow' },
              h('span', { class: 'avatar' }, initials(t?.name)),
              h('div', { class: 'minfo' }, h('div', { class: 'mname' }, t?.name ?? id),
                h('div', { class: 'msub' }, [r?.qualified ? 'Fach ✓' : 'anderes Fach', ...(r?.reasons || []).filter(x => x !== 'Fach')].join(' · '))),
              r && !r.eligible ? h('span', { class: 'tag bad' }, 'nicht frei') : r?.qualified === false ? h('span', { class: 'tag warn' }, 'Fach fehlt') : h('span', { class: 'tag ok' }, 'frei'),
              h('button', { class: 'icon-btn sm', title: 'Entfernen', onclick: () => { autoTeacher = false; f.teacherIds.splice(i, 1); redraw(); } }, '✕'));
          }) : h('div', { class: 'empty' }, 'Keine Lehrkraft zugewiesen')),
          h('div', { class: 'row tight' },
            select(opts, '', v => { if (v) { autoTeacher = false; f.teacherIds.push(v); redraw(); } }, { class: 'grow' }),
            h('button', { class: 'btn', title: 'Beste freie, qualifizierte Lehrkraft eintragen', onclick: () => { autoTeacher = true; f.teacherIds = []; redraw(); } }, '✨ Automatisch')));
      };

      const suggestions = () => {
        if (!f.classes.length) return null;
        const sg = suggestSlots(ws, { subjectId: f.subjectId, classes: f.classes, length: f.length, teacherIds: autoTeacher ? null : (f.teacherIds.length ? f.teacherIds : null), ignoreLessonId: lessonId, limit: 6 });
        return h('div', { class: 'suggest' }, h('span', { class: 'lbl' }, 'Vorschläge:'),
          sg.length ? sg.map(x => h('button', { class: 'chip btn-chip', title: `Lehrkraft ${teacherOf(ws, x.teacherId)?.name}`, onclick: () => { f.day = x.day; f.start = x.start; if (autoTeacher) f.teacherIds = [x.teacherId]; redraw(); } }, slotLabel(ws, x.day, x.start, x.length)))
            : h('span', { class: 'muted' }, 'keine freien Slots'));
      };

      const content = () => {
        const classOpts = [{ value: '', label: 'Klasse / Kurs hinzufügen …' },
          ...familien(ws).map(c => ({ value: c.id, label: c.name })), ...kurse(ws).map(c => ({ value: c.id, label: `◧ ${c.name}` }))]
          .filter(o => o.value === '' || !f.classes.some(c => c.classId === o.value));
        return h('div', { class: 'form' },
          h('div', { class: 'grid2' },
            field('Fach', select(ws.subjects.map(s => ({ value: s.id, label: s.name })), f.subjectId, v => { f.subjectId = v; redraw(); }), subjectOf(ws, f.subjectId)?.blockLength > 1 ? `Blockfach: läuft als ${subjectOf(ws, f.subjectId).blockLength}-Std.-Block mit einer Lehrkraft` : null),
            field('Raum', h('input', { value: f.room, oninput: e => { f.room = e.target.value; }, onchange: redraw, placeholder: 'optional' }))),
          field('Klassen / Kurse', h('div', null, classRows(),
            h('div', { class: 'row tight' },
              select(classOpts, '', v => { if (v) { f.classes.push({ classId: v, share: 1 }); redraw(); } }, { class: 'grow' })),
            h('div', { class: 'row tight sub' },
              h('span', { class: 'muted' }, 'Oder Kurs aus Fach + Stufe bilden:'),
              select(allStufen(ws).map(s => ({ value: s, label: `Stufe ${s}` })), stufePick, v => { stufePick = +v; }),
              h('button', { class: 'btn', onclick: () => {
                try {
                  const r = findOrCreateKurs(ws, { subjectId: f.subjectId, stufe: stufePick });
                  if (!ws.classes.some(c => c.id === r.kursId)) pendingKurse.push({ subjectId: f.subjectId, stufe: stufePick });
                  ws = r.state;
                  if (!f.classes.some(c => c.classId === r.kursId)) f.classes.push({ classId: r.kursId, share: 1 });
                  redraw();
                } catch (e) { toast(e.message, 'bad'); }
              } }, `${subjectOf(ws, f.subjectId)?.short ?? 'Fach'} + Stufe bilden`)))),
          field('Lehrkräfte', teacherSection()),
          h('div', { class: 'grid3' },
            field('Tag', select(dayOptions(ws), f.day, v => { f.day = +v; redraw(); })),
            field('Beginn', select(periodOptions(ws), f.start, v => { f.start = +v; redraw(); })),
            field('Dauer (Stunden)', select(Array.from({ length: ws.settings.periods.length - f.start }, (_, i) => ({ value: i + 1, label: `${i + 1}` })), f.length, v => { lengthTouched = true; f.length = +v; redraw(); }))),
          suggestions(),
          field('Notiz', h('input', { value: f.note, oninput: e => { f.note = e.target.value; }, placeholder: 'optional' })),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.locked, onchange: e => { f.locked = e.target.checked; } }), ' Fixiert (bleibt beim Optimieren und Ziehen unverändert)'),
          conflictList(),
          h('div', { class: 'row end foot' },
            existing ? h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Diese Stunde löschen?')) { store.commit(s => removeItem(s, 'lessons', existing.id)); close(); } } }, 'Löschen') : null,
            existing ? h('button', { class: 'btn', onclick: () => { store.commit(s => addItem(s, 'lessons', { ...structuredClone(existing), id: newId('l') }).state); toast('Dupliziert (selber Slot – bitte verschieben)'); close(); } }, 'Duplizieren') : null,
            h('span', { class: 'spacer' }),
            h('button', { class: 'btn', onclick: close }, 'Abbrechen'),
            h('button', { class: 'btn primary', onclick: save }, 'Speichern')));
      };
      return content();
    },
  });
}
