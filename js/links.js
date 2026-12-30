/* Links between tasks (O9, S165-S167) as she sees them from either task (S172, her idea 2026-12-28): the Links box on an opened
   task card, copied from the Sides box on Meal Rotation's meal card (serving.js, .serving-sides-box), the same links in Edit
   task, and the Link task window. A row is one link seen from one task:
     { kind, other, otherPart, part, roughly, days, before, from }
     kind 'lead' = this task goes along with other; 'follow' = other goes along with this one; 'apart' = never on the same day.
     otherPart / part = only that step of the other task / of this one (null = the whole task). days and before are the follower's.
     from (apart) = the task that keeps it, when that is the other one.
     fresh (follow) = the other task itself while it is new: typed in the Link task window (S249), made by saveLinkRows.
   The links themselves stay where they were: task.link and task.moreLinks on the follower (a task may follow several, S191), task.apart on one of the two (js/tasks.js). */
function linkRows(data, task) {
  const step = (t, id) => id && t.parts.some(p => p.id === id) ? id : null, timing = l => ({ roughly: !!l.roughly, days: Math.max(0, l.days || 0), before: !!l.before });
  const leads = task.kind === 'turn' ? taskLinks(task).map(l => [l, data.tasks.find(t => t.id === l.taskId && t.id !== task.id)]).filter(x => x[1]) : [];
  return [...leads.map(([l, lead]) => ({ kind: 'lead', other: lead.id, otherPart: step(lead, l.partId), part: null, ...timing(l) })),
    ...data.tasks.filter(t => t.id !== task.id && t.kind === 'turn' && isRepeating(t)).flatMap(t => taskLinks(t).filter(l => l.taskId === task.id).map(l => ({ kind: 'follow', other: t.id, otherPart: null, part: step(task, l.partId), ...timing(l) }))),
    ...apartLines(data, task).map(x => ({ kind: 'apart', other: x.taskId, otherPart: x.partId, part: x.part, from: x.from }))];
}
function linkOf(row, taskId) { const partId = row.kind === 'lead' ? row.otherPart : row.part; return { taskId, ...(partId ? { partId } : {}), roughly: row.roughly, days: row.days, before: row.before }; }
function linkRowName(data, row) { return row.fresh ? row.fresh.name : apartName(data, { taskId: row.other, partId: row.otherPart }); }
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
const linkRowKey = r => JSON.stringify([r.kind, r.other, r.otherPart || null, r.part || null, !!r.roughly, r.days || 0, !!r.before]);
/* How often a task made in the Link task window comes up (S249): as often as the task it goes with, in the same months, so it comes
   every time (S250). Several set days a week, or several weeks of a month, become that many days apart. */
function sameRhythm(t) {
  const often = t.kind === 'pinned' ? (pinnedDays(t).length > 1 ? { every: Math.floor(7 / pinnedDays(t).length), unit: 'day' } : { every: 1, unit: 'week' }) : monthWeeksOf(t)?.weeks.length > 1 ? { every: Math.floor(rhythmDays(t)), unit: 'day' } : { every: t.every, unit: t.unit };
  return { ...often, months: [...t.months] };
}
function linkRowsKey(rows) { return rows.map(linkRowKey).join(); }
/* Puts a task's links as `rows` says, inside a commitChange draft. was: its rows before, so only what changed is written,
   on whichever task keeps it, and only those tasks are planned anew. */
function saveLinkRows(d, t, was, rows, today) {
  if (linkRowsKey(was) === linkRowsKey(rows)) return;
  for (const { fresh: x } of rows) if (x && !d.tasks.some(o => o.id === x.id)) { const { typed, ...task } = clone(x); d.tasks.push(touch({ ...task, ...sameRhythm(t) })); }
  const had = new Set(was.map(linkRowKey)), has = new Set(rows.map(linkRowKey)), gone = was.filter(r => !has.has(linkRowKey(r))), fresh = rows.filter(r => !had.has(linkRowKey(r))), moved = new Set();
  const find = id => d.tasks.find(x => x.id === id);
  if ([...gone, ...fresh].some(r => r.kind === 'lead')) { setTaskLinks(t, rows.filter(r => r.kind === 'lead').map(r => linkOf(r, r.other))); moved.add(t); }
  // On a task that follows this one: a changed link keeps its place among that task's links, a new one goes last.
  for (const id of new Set([...gone, ...fresh].filter(r => r.kind === 'follow').map(r => r.other))) {
    const f = find(id); if (!f) continue;
    const r = rows.find(x => x.kind === 'follow' && x.other === id), links = taskLinks(f), i = links.findIndex(l => l.taskId === t.id);
    links.splice(i < 0 ? links.length : i, i < 0 ? 0 : 1, ...(r ? [linkOf(r, t.id)] : [])); setTaskLinks(f, links); moved.add(f);
  }
  const apart = [gone, fresh].some(l => l.some(r => r.kind === 'apart'));
  if (apart) {
    const own = rows.filter(r => r.kind === 'apart' && !r.from).map(r => ({ taskId: r.other, partId: r.otherPart || null, part: r.part || null }));
    if (own.length) t.apart = own; else delete t.apart;
    for (const o of d.tasks) if (o !== t && (o.apart || []).some(x => x.taskId === t.id)) {
      const left = o.apart.filter(x => x.taskId !== t.id || rows.some(r => r.kind === 'apart' && r.from === o.id && (r.otherPart || null) === (x.part || null) && (r.part || null) === (x.partId || null)));
      if (left.length !== o.apart.length) { if (left.length) o.apart = left; else delete o.apart; touch(o); }
    }
  }
  touch(t); moved.forEach(touch);
  for (const f of moved) placeLinked(d, f, today);
  if (moved.size && d.week) { ensureWeek(d, today); easeBusyDays(d, today, new Set([...moved].map(f => f.id))); }   // a task let go by its link doesn't stay on a day an appointment filled (S194)
  if (apart) { ensureWeek(d, today); settleApart(d, today, e => e.taskId === t.id); }
}

/* ---------- the Links box on an opened card ---------- */
let openLinkRow = null;   // the link showing its actions: 'task|step|its key'
// partId: the step this card is for; links of the task's other steps are left off it.
// fold: on This Week and Tasks it is a bar that opens (S257, boxHead in js/week.js); its id in openBoxes.
// only: just these rows, under the task's own name (All links, js/setlists.js).
function linksBox(task, partId = null, only = null, fold = null) {
  if (!task || !isRepeating(task) || (task.kind === 'always' && !only)) return '';
  const rows = only || linkRows(appData, task).filter(r => !partId || !r.part || r.part === partId);
  const add = `<button type="button" class="iconbtn links-add" data-link-act="add" title="Link task" aria-label="Link a task to ${escapeHtml(task.name)}">${icon('plus')}</button>`;
  return `<div class="links-box"${fold ? ` data-links-fold="${escapeHtml(fold)}"` : ''} data-links-task="${escapeHtml(task.id)}" data-links-part="${escapeHtml(partId || '')}">${fold ? boxHead('Links', rows.length, fold, add) : `<div class="links-head"><strong${only && task.paused ? ' class="links-paused"' : ''}>${only ? escapeHtml(task.name) : 'Links'}</strong>${add}</div>`}${fold && !openBoxes.has(fold) ? '' : rows.map(r => {
    const key = linkRowKey(r), isOpen = openLinkRow === `${task.id}|${partId || ''}|${key}`, name = escapeHtml(linkRowName(appData, r)), other = findTask(r.other);
    return `<div class="link-row${isOpen ? ' open' : ''}${other.paused ? ' link-paused' : ''}" data-link-row="${escapeHtml(key)}"><div class="link-row-head"><button type="button" class="link-row-toggle" data-link-act="toggle" aria-expanded="${isOpen}"><span class="link-row-arrow">${icon(isOpen ? 'chevronDown' : 'chevronRight')}</span><span class="link-row-text"><span class="link-row-name">${name}</span><small>${escapeHtml(linkWhen(r, task, partId))}${other.paused ? ' · Paused' : rowMissed(appData, r, task) ? ' · Doesn’t fit this week' : ''}</small></span></button>${isOpen ? `<button type="button" class="iconbtn link-row-remove" data-link-act="remove" title="Remove link" aria-label="Remove link to ${name}">${icon('close')}</button>` : ''}</div>
      ${isOpen ? `<div class="task-actions link-row-actions">${linkButtons(r, other)}</div>` : ''}</div>`;
  }).join('') + (fold && rows.length ? boxAddRow('data-link-act="add"', 'Add link', `Link a task to ${task.name}`) : '')}</div>`;
}
// The same places as on a task card: Edit task and Pause on top, Done today under them (her asks 2026-12-28 1:31 PM).
// Pause is the linked task's own, like on its card (her note 1:52 PM); a paused task's links are gray and crossed out.
// Whether the linked task, or the one step the link names, is done today.
function linkedDone(r, other) { const today = todayString(), part = r.otherPart && other.parts.find(p => p.id === r.otherPart); return part ? stepIsDone(other, part, today) : taskLastDone(other) === today; }
function setLinkedDone(r, done) {
  if (r.otherPart) commitChange(done ? 'Done' : 'Not done', d => setStepDone(d, r.other, r.otherPart, done, todayString()));
  else if (done) doneFromLibrary(r.other); else notDoneFromLibrary(r.other);
}
function linkButtons(r, other) {
  const b = (act, ic, text) => `<button type="button" class="task-action" data-link-act="${act}">${icon(ic)}<span>${text}</span></button>`;
  return b('open', 'edit', 'Edit task') + (other.paused ? b('resume', 'resume', 'Resume') : b('pause', 'pause', 'Pause'))
    + (linkedDone(r, other) ? b('not-done', 'undo', 'Not done') : other.paused ? '' : b('done', 'check', 'Done today')) + b('edit', 'link', 'Edit link');
}
// S191: whether a row's link is one this week couldn't keep, because the task that follows keeps to an earlier link.
function rowMissed(data, r, task) {
  if (r.kind === 'apart') return false;
  const f = r.kind === 'lead' ? task : data.tasks.find(t => t.id === r.other), l = taskLinks(f).find(l => l.taskId === (r.kind === 'lead' ? r.other : task.id));
  return !!l && linkMissed(data, f, l);
}
// Runs a save and says so when it left a task with a link that doesn't fit this week (the first made wins).
function tellMissedLinks(save) {
  const list = () => appData.tasks.flatMap(t => taskLinks(t).length < 2 ? [] : activeLinks(appData, t).filter(l => linkMissed(appData, t, l)).map(l => ({ t, key: `${t.id}|${l.taskId}` })));
  const was = new Set(list().map(x => x.key)), done = save(); if (!done) return done;
  const miss = list().find(x => !was.has(x.key));
  if (miss) { const kept = activeLinks(appData, miss.t).find(l => !linkMissed(appData, miss.t, l) && !linkMain(appData, miss.t, l).paused); afterDialogClosed(() => showUndoToast(`No day this week fits all of ${miss.t.name}’s links${kept ? `, so it stays with ${linkName(appData, kept)}` : ''}.`)); }
  return done;
}
function commitLinks(label, taskId, was, rows) { return tellMissedLinks(() => commitChange(label, d => saveLinkRows(d, d.tasks.find(t => t.id === taskId), was, rows, todayString()))); }
function linkInBox(el) {
  const box = el.closest('.links-box'), task = findTask(box?.dataset.linksTask); if (!task) return null;
  const rows = linkRows(appData, task), key = el.closest('.link-row')?.dataset.linkRow;
  return { task, part: box.dataset.linksPart || null, rows, key, row: rows.find(r => linkRowKey(r) === key) || null };
}
function editBoxLink(el) {
  const x = linkInBox(el), fold = el.closest('.links-box')?.dataset.linksFold; if (!x) return;
  openLinkDialog({ me: x.task, rows: x.rows, row: x.row, part: x.part, canFollow: x.task.kind === 'turn', onSave: rows => { openLinkRow = null; if (fold) openBoxes.add(fold); return commitLinks(x.row ? 'Edit link' : 'Link task', x.task.id, x.rows, rows); } });
}
function handleLinksClick(event) {
  const button = event.target.closest('[data-link-act]'); if (!button || !button.closest('.links-box')) return false;
  const x = linkInBox(button); if (!x) return true;
  switch (button.dataset.linkAct) {
    case 'toggle': { const id = `${x.task.id}|${x.part || ''}|${x.key}`; openLinkRow = openLinkRow === id ? null : id; const boxOf = r => { const d = r.closest('.links-box').dataset; return `${d.linksTask}|${d.linksPart}|${r.dataset.linkRow}`; }; redrawOpened('.link-row', r => boxOf(r) === id); break; }
    case 'add': case 'edit': editBoxLink(button); break;
    case 'pause': case 'resume': if (x.row) setTaskPaused(x.row.other, button.dataset.linkAct === 'pause'); break;
    case 'done': case 'not-done': if (x.row) setLinkedDone(x.row, button.dataset.linkAct === 'done'); break;   // no message, like on a task card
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
   from; canFollow: only a Roughly task can follow others. */
function openLinkDialog({ me, rows, row = null, part = null, canFollow = true, onSave }) {
  const rest = rows.filter(r => r !== row), asPick = v => { const [other, otherPart] = v.split('|'); return { other, otherPart: otherPart || null }; };
  const valueOf = r => r.other + (r.otherPart ? `|${r.otherPart}` : ''), nameOf = v => isFresh(v) ? fresh.name : linkRowName(appData, asPick(v)), isFresh = v => !!fresh && v === fresh.id;
  let fresh = row?.fresh ? clone(row.fresh) : null;   // a task typed here, made when the link is saved (S249)
  let goes = row && row.kind !== 'apart' ? valueOf(row) : '', picks = row?.kind === 'apart' ? [valueOf(row)] : [], myPart = (row ? row.part : part) || '';
  const meNow = setTaskLinks({ ...me }, rest.filter(r => r.kind === 'lead').map(r => linkOf(r, r.other)));
  const others = () => appData.tasks.filter(t => t.id !== me.id && (!t.paused || t.id === row?.other) && t.kind !== 'always' && isRepeating(t));
  const withSteps = list => list.flatMap(t => [{ value: t.id, label: t.name }, ...t.parts.map(p => ({ value: `${t.id}|${p.id}`, label: `${t.name}: ${p.name}` }))]);
  const taken = () => rest.filter(r => r.kind === 'apart' && (r.part || '') === myPart).map(valueOf);
  // Whole tasks and their steps (S167); a task that follows is always the whole task. None that would go round in a circle.
  const free = t => !rest.some(r => r.kind !== 'apart' && r.other === t.id), taskOf = v => isFresh(v) ? fresh : findTask(asPick(v).other);
  const meFollows = v => canFollow && !linksBackTo(appData, taskOf(v), me.id) && free(taskOf(v));
  const otherFollows = v => !asPick(v).otherPart && taskOf(v).kind === 'turn' && !linksBackTo(appData, meNow, taskOf(v).id) && free(taskOf(v));
  const choices = apart => [...(fresh && !apart ? [{ value: fresh.id, label: fresh.name }] : []), ...withSteps(others())].filter(c => apart || meFollows(c.value) || otherFollows(c.value));
  /* Which of the two the link is saved on, the one that follows (S186: 'Which one follows the other?' is gone, her note 2026-12-28).
     after / before is this task's side, and the earlier task sets the date: 'after' = this one follows, 'before' = the other does.
     A saved link stays on the task that has it. The step of this task is only for the other one following it; a task with set
     days, can't follow, so then the other way round. */
  const follower = l => {
    if (!goes || !taskOf(goes)) return 'this';
    if (isFresh(goes)) return 'other';   // a new task always goes along with this one
    const mine = meFollows(goes), theirs = otherFollows(goes), o = taskOf(goes);
    if (myPart && theirs) return 'other';
    if (row?.other === o.id && (row.kind === 'lead' ? mine : row.kind === 'follow' && theirs)) return row.kind === 'lead' ? 'this' : 'other';
    if (!mine || !theirs) return mine ? 'this' : 'other';
    return l.before && (l.days || l.roughly) ? 'other' : 'this';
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
        <label class="field-row link-new-row" data-link-new hidden><span class="field-word">Takes</span><input type="number" class="field-input field-number" data-field="link-minutes" inputmode="numeric" min="0" max="600" aria-label="Minutes (optional)" placeholder="–" value="${row?.fresh?.typed ?? ''}"><span class="field-word">min <span class="field-note">(optional)</span></span></label>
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
        $('[data-link-new]').hidden = !!l.apart || !isFresh(goes);
        $('[data-my-step]').hidden = !me.parts.length || (!l.apart && !(goes && otherFollows(goes)));
        const p = $('[data-field=link-part]'); p.querySelector('.field-picker-text').textContent = step || 'All steps'; p.setAttribute('aria-label', `Which step: ${step || 'All steps'}`);
        // 'days after / before' always shows, also at 0 or empty; the sentence says 'the same day as' (her note 2026-12-19, 15:40).
        $('[data-link-word]').textContent = l.days === 1 ? 'day' : 'days';
        // Her wording (2026-12-19): one short sentence, 'Scheduled the day after Wash laundry'.
        $('[data-link-summary]').textContent = !list.length ? '' : l.apart ? `${step ? `${step} is never` : 'Never'} on the same day as ${orList(picks.map(nameOf))}`
          : `${step && follower(l) === 'other' ? `${step} is scheduled` : 'Scheduled'} ${linkText(l, nameOf(goes))}${isFresh(goes) ? `. It’s a new task that comes with ${me.name.trim() || 'this one'}, every time.` : ''}`;
      };
      // Goes with takes one task or step: several, or one that doesn't fit there, are taken off.
      const keepGoes = () => { if (goes && !choices(false).some(c => c.value === goes)) { const whole = asPick(goes).other; goes = choices(false).some(c => c.value === whole) ? whole : ''; } };
      body.addEventListener('click', event => {
        const kind = event.target.closest('[data-link-kind]'), side = event.target.closest('[data-link-before]');
        if (kind) {
          const was = isApart(); press('data-link-kind', kind);
          if (isApart() && !was) { if (goes && !isFresh(goes) && !picks.length && !taken().includes(goes)) picks = [goes]; } else if (!isApart() && was) { goes = picks.length === 1 ? picks[0] : fresh && !picks.length ? fresh.id : ''; keepGoes(); }
          dialog.showError(''); refresh(); return;
        }
        if (side) { press('data-link-before', side); refresh(); return; }
        if (event.target.closest('[data-field=link-part]')) { openChoiceDialog({ title: 'Which step', choices: [{ value: '', label: 'All steps' }, ...me.parts.map(p => ({ value: p.id, label: p.name }))], value: myPart, onPick: v => { myPart = v; picks = picks.filter(x => !taken().includes(x)); dialog.showError(''); refresh(); } }); return; }
        if (event.target.closest('[data-field=link]')) {
          const list = choices(isApart());
          if (!list.length && isApart()) { dialog.showError('There are no other weekly tasks to link to yet.'); return; }
          if (isApart()) { openApartPicker(list, picks, taken(), values => { picks = values; dialog.showError(''); refresh(); }); return; }
          openChoiceDialog({ title: 'Link to a task', choices: list, value: goes, search: true, addNew: { note: 'as a new task', onAdd: name => { fresh = makeTask({ name }); goes = fresh.id; dialog.showError(''); refresh(); } }, onPick: value => { goes = value; dialog.showError(''); refresh(); } });
        }
      });
      body.addEventListener('input', refresh); body.addEventListener('change', refresh); refresh();
    },
    onSave: () => {
      const l = read(), at = row ? rows.indexOf(row) : rows.length, put = list => { const next = [...rest]; next.splice(at, 0, ...list); return onSave(next); };
      const overlap = (a, b) => !a || !b || a === b, sameDay = (g, x) => !g.roughly && !g.days && g.other === x.other && overlap(g.otherPart, x.otherPart) && overlap(g.kind === 'lead' ? null : g.part, x.part);
      const clash = g => Error(`It can’t be both on the same day as ${linkRowName(appData, g)} and kept apart from it.`);
      if (l.apart) {
        if (!picks.length) throw Error('Pick the tasks to keep apart.');
        // One left as it was stays on the task that keeps it.
        const list = picks.map(v => ({ kind: 'apart', ...asPick(v), part: myPart || null, from: null })).map(r => row && linkRowKey(r) === linkRowKey(row) ? row : r);
        const bad = rest.find(g => g.kind !== 'apart' && list.some(x => sameDay(g, x))); if (bad) throw clash(bad);
        return put(list);
      }
      if (!goes || !taskOf(goes)) throw Error('Pick the task to link to.');
      const n = Number(dialog.panel.querySelector('[data-field=link-days]').value);
      if (!Number.isInteger(n) || n < 0 || n > 60) throw Error('Days must be a whole number from 0 to 60.');
      if (isFresh(goes)) {
        fresh.typed = dialog.panel.querySelector('[data-field=link-minutes]').value.trim(); fresh.minutes = typedMinutes(fresh.typed);
        validateTask(fresh, appData.groups);
      }
      const who = follower(l), before = who === 'this' ? l.before : !l.before;   // the link keeps the follower's side
      const next = { kind: who === 'this' ? 'lead' : 'follow', other: l.other, otherPart: l.otherPart, part: who === 'this' ? null : myPart || null, roughly: l.roughly, days: n, before: (n > 0 || l.roughly) && before, ...(isFresh(goes) ? { fresh } : {}) };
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
