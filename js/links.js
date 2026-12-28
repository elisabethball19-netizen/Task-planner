/* Links between tasks (O9, S165-S167) as she sees them from either task (S172, her idea 2026-12-28): the Links box on an opened
   task card, copied from the Sides box on Meal Rotation's meal card (serving.js, .serving-sides-box), the same links in Edit
   task, and the Link task window. A row is one link seen from one task:
     { kind, other, otherPart, part, roughly, days, before, from, paused }
     kind 'lead' = this task goes along with other; 'follow' = other goes along with this one; 'apart' = never on the same day.
     otherPart / part = only that step of the other task / of this one (null = the whole task). days and before are the follower's.
     from (apart) = the task that keeps it, when that is the other one. paused (S183) = kept, gray and crossed out, but not planned by.
   The links themselves stay where they were: task.link on the follower, task.apart on one of the two (js/tasks.js). */
function linkRows(data, task) {
  const step = (t, id) => id && t.parts.some(p => p.id === id) ? id : null, timing = l => ({ roughly: !!l.roughly, days: Math.max(0, l.days || 0), before: !!l.before, paused: !!l.paused });
  const lead = task.kind === 'turn' && task.link && data.tasks.find(t => t.id === task.link.taskId && t.id !== task.id);
  return [...(lead ? [{ kind: 'lead', other: lead.id, otherPart: step(lead, task.link.partId), part: null, ...timing(task.link) }] : []),
    ...data.tasks.filter(t => t.id !== task.id && t.link?.taskId === task.id && t.kind === 'turn' && isRepeating(t)).map(t => ({ kind: 'follow', other: t.id, otherPart: null, part: step(task, t.link.partId), ...timing(t.link) })),
    ...apartLines(data, task).map(x => ({ kind: 'apart', other: x.taskId, otherPart: x.partId, part: x.part, from: x.from, paused: x.paused }))];
}
function linkOf(row, taskId) { const partId = row.kind === 'lead' ? row.otherPart : row.part; return { taskId, ...(partId ? { partId } : {}), roughly: row.roughly, days: row.days, before: row.before, ...(row.paused ? { paused: true } : {}) }; }
function linkRowName(data, row) { return apartName(data, { taskId: row.other, partId: row.otherPart }); }
function partName(task, id) { return task.parts.find(p => p.id === id)?.name || ''; }
/* The small line under a link's name: when that task is, seen from the card it is on ('The day after' on washing, 'The day before' on
   folding). A link to one step says so: 'this step' on that step's own card, else the step's name. */
function linkWhen(row, task, cardPart = null) {
  const what = row.part ? (row.part === cardPart ? 'this step' : partName(task, row.part)) : '';
  if (row.kind === 'apart') return what ? `Never the same day as ${what}` : 'Never the same day';
  const n = row.days, side = (row.kind === 'lead') !== row.before ? 'before' : 'after', tail = what ? ` ${what}` : '', same = `The same day${what ? ` as ${what}` : ''}`;
  if (row.roughly) return n ? `About ${n === 1 ? '1 day' : `${n} days`} ${side}${tail}` : `${same} or up to 2 days ${side}`;
  return !n ? same : n === 1 ? `The day ${side}${tail}` : `${n} days ${side}${tail}`;
}
// One plain sentence per link in Edit task.
function linkLine(data, row, task) {
  if (row.kind === 'apart') return apartText(data, { taskId: row.other, partId: row.otherPart, part: row.part }, task);
  return row.kind === 'lead' ? capitalize(linkText(row, linkRowName(data, row))) : `${linkRowName(data, row)} is ${linkText(row, row.part ? partName(task, row.part) : 'this')}`;
}
const linkRowKey = r => JSON.stringify([r.kind, r.other, r.otherPart || null, r.part || null, !!r.roughly, r.days || 0, !!r.before, !!r.paused]);
function linkRowsKey(rows) { return rows.map(linkRowKey).join(); }
/* Puts a task's links as `rows` says, inside a commitChange draft. was: its rows before, so only what changed is written,
   on whichever task keeps it, and only those tasks are planned anew. */
function saveLinkRows(d, t, was, rows, today) {
  if (linkRowsKey(was) === linkRowsKey(rows)) return;
  const had = new Set(was.map(linkRowKey)), has = new Set(rows.map(linkRowKey)), gone = was.filter(r => !has.has(linkRowKey(r))), fresh = rows.filter(r => !had.has(linkRowKey(r))), moved = new Set();
  const find = id => d.tasks.find(x => x.id === id);
  for (const r of gone) { const f = r.kind === 'lead' ? t : r.kind === 'follow' ? find(r.other) : null; if (f) { delete f.link; moved.add(f); } }
  for (const r of fresh) { const f = r.kind === 'lead' ? t : r.kind === 'follow' ? find(r.other) : null; if (f) { f.link = linkOf(r, r.kind === 'lead' ? r.other : t.id); moved.add(f); } }
  const apart = [gone, fresh].some(l => l.some(r => r.kind === 'apart'));
  if (apart) {
    const own = rows.filter(r => r.kind === 'apart' && !r.from).map(r => ({ taskId: r.other, partId: r.otherPart || null, part: r.part || null, ...(r.paused ? { paused: true } : {}) }));
    if (own.length) t.apart = own; else delete t.apart;
    for (const o of d.tasks) if (o !== t && (o.apart || []).some(x => x.taskId === t.id)) {
      const rowOf = x => rows.find(r => r.kind === 'apart' && r.from === o.id && (r.otherPart || null) === (x.part || null) && (r.part || null) === (x.partId || null));
      const left = o.apart.filter(x => x.taskId !== t.id || rowOf(x)).map(x => { const r = x.taskId === t.id && rowOf(x); if (!r || !!r.paused === !!x.paused) return x; const { paused, ...rest } = x; return r.paused ? { ...rest, paused: true } : rest; });
      if (left.length !== o.apart.length || left.some((x, i) => x !== o.apart[i])) { if (left.length) o.apart = left; else delete o.apart; touch(o); }
    }
  }
  touch(t); moved.forEach(touch);
  for (const f of moved) placeLinked(d, f, today);
  if (apart) { ensureWeek(d, today); settleApart(d, today, e => e.taskId === t.id); }
}

/* ---------- the Links box on an opened card ---------- */
let openLinkRow = null;   // the link showing its actions: 'task|step|its key'
// partId: the step this card is for; links of the task's other steps are left off it.
function linksBox(task, partId = null) {
  if (!task || !isRepeating(task) || task.kind === 'always') return '';
  const rows = linkRows(appData, task).filter(r => !partId || !r.part || r.part === partId);
  return `<div class="links-box" data-links-task="${escapeHtml(task.id)}" data-links-part="${escapeHtml(partId || '')}"><div class="links-head"><strong>Links</strong><button type="button" class="iconbtn links-add" data-link-act="add" title="Link task" aria-label="Link a task to ${escapeHtml(task.name)}">${icon('plus')}</button></div>${rows.map(r => {
    const key = linkRowKey(r), isOpen = openLinkRow === `${task.id}|${partId || ''}|${key}`, name = escapeHtml(linkRowName(appData, r)), other = findTask(r.other);
    return `<div class="link-row${isOpen ? ' open' : ''}${r.paused ? ' link-paused' : ''}" data-link-row="${escapeHtml(key)}"><div class="link-row-head"><button type="button" class="link-row-toggle" data-link-act="toggle" aria-expanded="${isOpen}"><span class="link-row-arrow">${icon(isOpen ? 'chevronDown' : 'chevronRight')}</span><span class="link-row-text"><span class="link-row-name">${name}</span><small>${escapeHtml(linkWhen(r, task, partId))}${r.paused ? ' · Paused' : ''}${other.paused ? ' · Task paused' : ''}</small></span></button>${isOpen ? `<button type="button" class="iconbtn link-row-remove" data-link-act="remove" title="Remove link" aria-label="Remove link to ${name}">${icon('close')}</button>` : ''}</div>
      ${isOpen ? `<div class="task-actions link-row-actions">${linkButtons(r, other)}</div>` : ''}</div>`;
  }).join('')}</div>`;
}
// The same places as on a task card: Edit task and Pause on top, Done today under them (her asks 2026-12-28 1:31 PM).
function linkButtons(r, other) {
  const b = (act, ic, text) => `<button type="button" class="task-action" data-link-act="${act}">${icon(ic)}<span>${text}</span></button>`;
  return b('open', 'edit', 'Edit task') + (r.paused ? b('resume', 'resume', 'Resume link') : b('pause', 'pause', 'Pause link')) + b('edit', 'link', 'Edit link');
}
function setLinkPaused(x, paused) {
  const next = { ...x.row, paused };
  openLinkRow = `${x.task.id}|${x.part || ''}|${linkRowKey(next)}`;   // stays open
  commitLinks(paused ? 'Pause link' : 'Resume link', x.task.id, x.rows, x.rows.map(r => r === x.row ? next : r));
}
function commitLinks(label, taskId, was, rows) { return commitChange(label, d => saveLinkRows(d, d.tasks.find(t => t.id === taskId), was, rows, todayString())); }
function linkInBox(el) {
  const box = el.closest('.links-box'), task = findTask(box?.dataset.linksTask); if (!task) return null;
  const rows = linkRows(appData, task), key = el.closest('.link-row')?.dataset.linkRow;
  return { task, part: box.dataset.linksPart || null, rows, key, row: rows.find(r => linkRowKey(r) === key) || null };
}
function editBoxLink(el) {
  const x = linkInBox(el); if (!x) return;
  openLinkDialog({ me: x.task, rows: x.rows, row: x.row, part: x.part, canFollow: x.task.kind === 'turn', onSave: rows => { openLinkRow = null; return commitLinks(x.row ? 'Edit link' : 'Link task', x.task.id, x.rows, rows); } });
}
function handleLinksClick(event) {
  const button = event.target.closest('[data-link-act]'); if (!button || !button.closest('.links-box')) return false;
  const x = linkInBox(button); if (!x) return true;
  switch (button.dataset.linkAct) {
    case 'toggle': { const id = `${x.task.id}|${x.part || ''}|${x.key}`; openLinkRow = openLinkRow === id ? null : id; renderView(); break; }
    case 'add': case 'edit': editBoxLink(button); break;
    case 'pause': case 'resume': if (x.row) setLinkPaused(x, button.dataset.linkAct === 'pause'); break;
    case 'open': if (x.row) openTaskDialog(findTask(x.row.other)); break;
    case 'remove': if (x.row) { openLinkRow = null; commitLinks('Remove link', x.task.id, x.rows, x.rows.filter(r => r !== x.row)); } break;   // no message, her note 2026-12-28; the Undo arrow takes it back
  }
  return true;
}

/* ---------- Link task ---------- */
/* The link in its own small window (her ask 2026-12-19, like Add to-do). Goes with: the other task,
   Roughly, [N] days after/before (at 0 the sentence reads 'the same day as') and one sentence. Keep apart (S165)
   names tasks, or single steps, that never share a day with this one: as many as she ticks (S166). When this task has steps, a
   last field picks which one the link is for. Nothing is saved here: onSave gets the task's new rows.
   me: the task, or its draft in Edit task; rows: all its links; row: the one being edited; part: the step whose card it was opened
   from; canFollow: only a Roughly task can follow another, and only one. */
function openLinkDialog({ me, rows, row = null, part = null, canFollow = true, onSave }) {
  const rest = rows.filter(r => r !== row), thisOk = canFollow && !rest.some(r => r.kind === 'lead'), asPick = v => { const [other, otherPart] = v.split('|'); return { other, otherPart: otherPart || null }; };
  const valueOf = r => r.other + (r.otherPart ? `|${r.otherPart}` : ''), nameOf = v => linkRowName(appData, asPick(v));
  let goes = row && row.kind !== 'apart' ? valueOf(row) : '', picks = row?.kind === 'apart' ? [valueOf(row)] : [], myPart = (row ? row.part : part) || '';
  const lead = rest.find(r => r.kind === 'lead'), meNow = { ...me, link: lead ? linkOf(lead, lead.other) : undefined };
  const others = () => appData.tasks.filter(t => t.id !== me.id && (!t.paused || t.id === row?.other) && t.kind !== 'always' && isRepeating(t));
  const withSteps = list => list.flatMap(t => [{ value: t.id, label: t.name }, ...t.parts.map(p => ({ value: `${t.id}|${p.id}`, label: `${t.name}: ${p.name}` }))]);
  const taken = () => rest.filter(r => r.kind === 'apart' && (r.part || '') === myPart).map(valueOf);
  // Whole tasks and their steps (S167); a task that follows is always the whole task. None that would go round in a circle.
  const free = t => !rest.some(r => r.kind === 'follow' && r.other === t.id), taskOf = v => findTask(asPick(v).other);
  const meFollows = v => thisOk && !linksBackTo(appData, taskOf(v), me.id) && free(taskOf(v));
  const otherFollows = v => !asPick(v).otherPart && taskOf(v).kind === 'turn' && !linksBackTo(appData, meNow, taskOf(v).id) && free(taskOf(v));
  const choices = apart => withSteps(others()).filter(c => apart || meFollows(c.value) || otherFollows(c.value));
  /* Which of the two the link is saved on, the one that follows (S184: 'Which one follows the other?' is gone, her note 2026-12-28).
     after / before is this task's side, and the earlier task sets the date: 'after' = this one follows, 'before' = the other does.
     A saved link stays on the task that has it. The step of this task is only for the other one following it; a task with set
     days, or one that already follows another, can't follow, so then the other way round. */
  const follower = l => {
    if (!goes || !findTask(asPick(goes).other)) return 'this';
    const mine = meFollows(goes), theirs = otherFollows(goes), o = taskOf(goes), led = theirs && !(row?.kind === 'follow' && row.other === o.id) && linkMain(appData, o);
    if (myPart && theirs) return 'other';
    if (row?.other === o.id && (row.kind === 'lead' ? mine : row.kind === 'follow' && theirs)) return row.kind === 'lead' ? 'this' : 'other';
    if (!mine || !theirs) return mine ? 'this' : 'other';
    return l.before && (l.days || l.roughly) && !(led && led.id !== me.id) ? 'other' : 'this';
  };
  // At 'the same day' a link has no side: it opens on after.
  const isBefore = row && row.kind !== 'apart' && (row.days > 0 || row.roughly) && (row.kind === 'lead') === !!row.before;
  let read = null;
  const dialog = openFormDialog({
    title: row ? 'Edit link' : 'Link task', saveLabel: 'Save link', deleteLabel: 'Remove link',
    build: body => {
      body.classList.add('cal-dialog');
      const two = (cls, attr, list, on) => list.map(([k, t]) => `<button type="button" class="${cls}" ${attr}="${k}" aria-pressed="${k === on}">${t}</button>`).join('');
      body.innerHTML = `<div class="radio-picks two-up" role="group" aria-label="Kind of link">${two('radio-pick', 'data-link-kind', [['goes', 'Goes with'], ['apart', 'Keep apart']], row?.kind === 'apart' ? 'apart' : 'goes')}</div>
        ${pickerButton('link', '', '', 'Linked task')}
        <div data-goes-only><label class="switch-option"><input type="checkbox" class="preference-switch" data-field="link-roughly"${row?.roughly ? ' checked' : ''}><span>Roughly</span></label></div>
        <div class="field-row link-days-row" data-goes-only><input type="number" class="field-input field-number" data-field="link-days" inputmode="numeric" min="0" max="60" aria-label="Days" value="${row?.days || 0}">
          <span class="field-word" data-link-word>days</span><div class="quick-choices link-choices" data-link-side>${two('week-nudge', 'data-link-before', [['0', 'after'], ['1', 'before']], isBefore ? '1' : '0')}</div></div>
        <div class="field" data-my-step><span class="field-label">Which step of ${escapeHtml(me.name || 'this task')}?</span>${pickerButton('link-part', '', '', 'Which step')}</div>
        <p class="sched-summary" data-link-summary role="status"></p>`;
      const $ = sel => body.querySelector(sel), picker = $('[data-field=link]'), on = sel => $(sel).getAttribute('aria-pressed') === 'true', isApart = () => on('[data-link-kind=apart]');
      const press = (attr, b) => body.querySelectorAll(`[${attr}]`).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      read = () => isApart() ? { apart: true } : { ...asPick(goes), roughly: $('[data-field=link-roughly]').checked, days: Math.max(0, Math.floor(Number($('[data-field=link-days]').value) || 0)), before: on('[data-link-before="1"]') };
      const refresh = () => {
        const l = read(), step = myPart ? partName(me, myPart) : '', list = l.apart ? picks : goes ? [goes] : [];
        const text = list.length ? list.map(nameOf).join(', ') : l.apart ? 'Pick tasks' : 'Pick a task';
        picker.querySelector('.field-picker-text').textContent = text; picker.classList.toggle('picker-empty', !list.length); // muted like a placeholder (her note 2026-12-19)
        picker.setAttribute('aria-label', `${l.apart ? 'Keep apart from' : 'Linked task'}${list.length ? `: ${text}` : ''}`);
        body.querySelectorAll('[data-goes-only]').forEach(el => { el.hidden = !!l.apart; });
        $('[data-my-step]').hidden = !me.parts.length || (!l.apart && !(goes && otherFollows(goes)));
        const p = $('[data-field=link-part]'); p.querySelector('.field-picker-text').textContent = step || 'All steps'; p.setAttribute('aria-label', `Which step: ${step || 'All steps'}`);
        // 'days after / before' always shows, also at 0 or empty; the sentence says 'the same day as' (her note 2026-12-19, 15:40).
        $('[data-link-word]').textContent = l.days === 1 ? 'day' : 'days';
        // Her wording (2026-12-19): one short sentence, 'Scheduled the day after Wash laundry'.
        $('[data-link-summary]').textContent = !list.length ? '' : l.apart ? `${step ? `${step} is never` : 'Never'} on the same day as ${orList(picks.map(nameOf))}`
          : `${step && follower(l) === 'other' ? `${step} is scheduled` : 'Scheduled'} ${linkText(l, nameOf(goes))}`;
      };
      // Goes with takes one task or step: several, or one that doesn't fit there, are taken off.
      const keepGoes = () => { if (goes && !choices(false).some(c => c.value === goes)) { const whole = asPick(goes).other; goes = choices(false).some(c => c.value === whole) ? whole : ''; } };
      body.addEventListener('click', event => {
        const kind = event.target.closest('[data-link-kind]'), side = event.target.closest('[data-link-before]');
        if (kind) {
          const was = isApart(); press('data-link-kind', kind);
          if (isApart() && !was) { if (goes && !picks.length && !taken().includes(goes)) picks = [goes]; } else if (!isApart() && was) { goes = picks.length === 1 ? picks[0] : ''; keepGoes(); }
          dialog.showError(''); refresh(); return;
        }
        if (side) { press('data-link-before', side); refresh(); return; }
        if (event.target.closest('[data-field=link-part]')) { openChoiceDialog({ title: 'Which step', choices: [{ value: '', label: 'All steps' }, ...me.parts.map(p => ({ value: p.id, label: p.name }))], value: myPart, onPick: v => { myPart = v; picks = picks.filter(x => !taken().includes(x)); dialog.showError(''); refresh(); } }); return; }
        if (event.target.closest('[data-field=link]')) {
          const list = choices(isApart());
          if (!list.length) { dialog.showError('There are no other weekly tasks to link to yet.'); return; }
          if (isApart()) { openApartPicker(list, picks, taken(), values => { picks = values; dialog.showError(''); refresh(); }); return; }
          openChoiceDialog({ title: 'Link to a task', choices: list, value: goes, search: true, onPick: value => { goes = value; dialog.showError(''); refresh(); } });
        }
      });
      body.addEventListener('input', refresh); body.addEventListener('change', refresh); refresh();
    },
    onSave: () => {
      const l = read(), at = row ? rows.indexOf(row) : rows.length, keep = r => row?.paused ? { ...r, paused: true } : r, put = list => { const next = [...rest]; next.splice(at, 0, ...list.map(keep)); return onSave(next); };
      const overlap = (a, b) => !a || !b || a === b, sameDay = (g, x) => !g.roughly && !g.days && g.other === x.other && overlap(g.otherPart, x.otherPart) && overlap(g.kind === 'lead' ? null : g.part, x.part);
      const clash = g => Error(`It can’t be both on the same day as ${linkRowName(appData, g)} and kept apart from it.`);
      if (l.apart) {
        if (!picks.length) throw Error('Pick the tasks to keep apart.');
        // One left as it was stays on the task that keeps it.
        const list = picks.map(v => ({ kind: 'apart', ...asPick(v), part: myPart || null, from: null })).map(keep).map(r => row && linkRowKey(r) === linkRowKey(row) ? row : r);
        const bad = rest.find(g => g.kind !== 'apart' && list.some(x => sameDay(g, x))); if (bad) throw clash(bad);
        return put(list);
      }
      if (!goes || !findTask(l.other)) throw Error('Pick the task to link to.');
      const n = Number(dialog.panel.querySelector('[data-field=link-days]').value);
      if (!Number.isInteger(n) || n < 0 || n > 60) throw Error('Days must be a whole number from 0 to 60.');
      const who = follower(l), before = who === 'this' ? l.before : !l.before;   // the link keeps the follower's side
      const next = { kind: who === 'this' ? 'lead' : 'follow', other: l.other, otherPart: l.otherPart, part: who === 'this' ? null : myPart || null, roughly: l.roughly, days: n, before: (n > 0 || l.roughly) && before };
      const o = findTask(l.other), theirs = who === 'other' && !(row?.kind === 'follow' && row.other === o.id) && linkMain(appData, o);
      if (theirs && theirs.id !== me.id) throw Error(`${o.name} already goes with ${linkName(appData, o.link)}. Change that link first.`);
      if (rest.some(x => x.kind === 'apart' && sameDay(next, x))) throw clash(next);
      return put([next]);
    },
    onDelete: row ? () => onSave(rest) !== false : null
  });
  return dialog;
}

function orList(names) { return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`; }
/* The tasks and steps to keep apart (S166): round circles, several at once, until the check. A picked task covers its steps,
   so those are muted, and so is what is kept apart already. */
function openApartPicker(choices, current, taken, onDone) {
  const picked = new Set(current);
  return openFormDialog({
    title: 'Keep apart from', saveLabel: 'Use these',
    build: body => {
      body.innerHTML = `${searchLine('choice-search', '')}<div class="choice-list" role="group" aria-label="Keep apart from">${choices.map(c =>
        `<label class="choice-option"><input type="checkbox" class="pick-check" value="${escapeHtml(c.value)}"><span>${escapeHtml(c.label)}</span></label>`).join('')}</div><p class="field-hint choice-none" hidden>No tasks match.</p>`;
      const paint = () => body.querySelectorAll('.pick-check').forEach(i => {
        const task = i.value.split('|')[0], covered = i.value !== task && (picked.has(task) || taken.includes(task));
        if (covered) picked.delete(i.value);
        i.disabled = covered || taken.includes(i.value); i.checked = i.disabled || picked.has(i.value);
        i.closest('label').classList.toggle('selected', i.checked && !i.disabled); i.closest('label').classList.toggle('is-off', i.disabled);
      });
      body.addEventListener('change', e => { if (!e.target.matches('.pick-check')) return; if (e.target.checked) picked.add(e.target.value); else picked.delete(e.target.value); paint(); });
      body.querySelector('[data-action-input=choice-search]').addEventListener('input', e => {
        const q = e.target.value.trim().toLowerCase(); let shown = 0;
        body.querySelectorAll('.choice-option').forEach(o => { const hit = !q || o.textContent.toLowerCase().includes(q); o.hidden = !hit; shown += hit; });
        body.querySelector('.choice-none').hidden = shown > 0;
      });
      paint();
    },
    onSave: () => { onDone(choices.map(c => c.value).filter(v => picked.has(v))); }
  });
}
