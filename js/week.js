/* Today and This Week screens: pastel day cards copied from Meal Rotation's This Week's Dinners
   (.plan-meal-card: day column, one colour per weekday, today outlined, past days slim).
   The plan itself comes from js/plan.js; this file only draws it and handles taps. */
// S129: the week This Week shows, 0 = this week, 1 = next week's preview (Meal Rotation's rotationWeekOffset). Leaving the page goes back to this week.
let weekOffset = 0;
let openEntry = null;   // the task line showing its actions ('e:<entryId>'); 'd:<taskId>' marks an Every day task's tick box
let openDone = new Set();   // S170, S260: dates whose Completed section is open ('out|date': Not this week) on This Week; all closed again after another page

let workingDay = null;   // set only while js/listnote.js works out a later day's list (S409)
function todayString() { return workingDay || localDateString(); }

// Plans a new week, or moves undone tasks to today, without an Undo step (see saveQuietly).
function refreshWeek() {
  if (needsWelcome() || !appData.tasks.length) return;
  const today = todayString(), week = appData.week;
  const stale = !week || week.weekStart !== weekStartOf(today, firstWeekday(appData)) || !week.entries.length || week.nudge   // S307: Busy week / Light week are gone; a week still set to one is planned again as usual
    || week.entries.some(e => waitingEntry(appData, e, todayIndex(today))) || comeBack(appData, week, today).length > 0 || settleTurns({ ...appData, week: clone(week) }, today);   // S330: turns too close together, as a plan from before v383 can have
  if (!stale) return;
  saveQuietly(d => {
    if (d.week && d.week.weekStart === weekStartOf(today, firstWeekday(d)) && !d.week.entries.length) d.week = makeWeekPlan(d, today);
    else ensureWeek(d, today);
    if (d.week?.nudge) d.week = replanWeek(d, d.week, today, null);
  });
}

// Week days are counted from the week's first day (O8), so names and colours come from the date.
function todayIndex(today) { return dayIndex(today, firstWeekday(appData)); }
function weekdayAt(day) { return weekdayOf(addDays(appData.week.weekStart, day)); }
function dayLabel(day, short = false) { const name = WEEKDAYS[weekdayAt(day)]; return short ? name.slice(0, 3).toUpperCase() : name; }

// A tick box like Meal Rotation's to-do rows: ticking marks the task done today, unticking takes it back.
function doneBox(key, done, name) {
  return `<input type="checkbox" class="done-check" data-check="${escapeHtml(key)}"${done ? ' checked' : ''} aria-label="${done ? 'Done' : 'Mark done'}: ${escapeHtml(name)}">`;
}

/* ---------- a day's steps under their task (S199, her ask 2026-12-28) ----------
   Two or more steps of one task on the same day are one line with the task's name, closed at first; a tap opens the steps, each
   with its own menu as before. What is done sits with the done ones, so the line counts what is left; a single step stays
   'Task: Step'. rows: week entries or Today's items (both have taskId and partId); a group comes back as { taskId, steps }. */
const openSteps = new Set();   // the opened ones, by foldKey (screen state, cleared on another page)
function groupSteps(rows) {
  const parts = new Map(), groups = new Map(), out = [];
  for (const r of rows) if (r.partId && !r.crossed) parts.set(r.taskId, (parts.get(r.taskId) || new Set()).add(r.partId));
  for (const r of rows) {
    if (r.crossed || !r.partId || parts.get(r.taskId).size < 2) { out.push(r); continue; }
    if (!groups.has(r.taskId)) { groups.set(r.taskId, { taskId: r.taskId, steps: [] }); out.push(groups.get(r.taskId)); }
    groups.get(r.taskId).steps.push(r);
  }
  return out;
}
const foldKey = (group, day) => `${group.taskId}|${day}${group.steps.every(x => x.done) ? '|done' : ''}`;
/* S257 (her drawing 2026-12-30): an opened card on This Week is its icons, then Links, then Steps. Both always show what is in them, with a + on the
   right to add more (S342, her ask 2026-12-31 12:30 PM; closed bars with an arrow before), on Next week and Tasks too. Not on Today. */
const boxHead = (name, count, add = '') => `<div class="links-head"><strong>${name}${count ? ` <span class="box-count">(${count})</span>` : ''}</strong>${add}</div>`;
// The add row at the end of a list in a window (js/weather.js).
const boxAddRow = (attrs, text, label) => `<button type="button" class="box-add" ${attrs} aria-label="${escapeHtml(label)}"><span class="box-add-icon">${icon('plus')}</span><span>${text}</span></button>`;
function toggleSteps(key) {
  if (!openSteps.delete(key)) openSteps.add(key); openEntry = null;
  const button = redrawInPlace(() => [...document.querySelectorAll('[data-steps-fold]')].find(b => b.dataset.stepsFold === key)); button?.focus({ preventScroll: true });
  if (openSteps.has(key)) showOpened(button?.closest('.plan-task, .days-task'));
}
// S243: an opened task that doesn't show in full scrolls to the middle of the screen, or its top to the top when it is taller
// than the screen (her ask 2026-12-30). One that already shows, a closed one and a ticked one don't move the page.
function showOpened(row, behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth') {
  if (!row) return;
  let last = row; while (last.nextElementSibling?.matches('.days-task-open, .days-task-actions, .days-steps-list')) last = last.nextElementSibling;   // on Today the open part comes after the row
  const top = row.getBoundingClientRect().top, bottom = last.getBoundingClientRect().bottom, bar = document.getElementById('topQuickBar'), banner = testBannerHeight();
  // What floats over the page: the bottom menu, the + and the timer's or trip types' bar below, the bar with the top buttons above.
  const floor = Math.min(innerHeight, ...[...document.querySelectorAll('#bottomNav, #quickAdd, .timer-bar, .type-bar')].filter(x => x.offsetHeight).map(x => x.getBoundingClientRect().top));
  if (top >= banner + (bar?.classList.contains('show') ? bar.offsetHeight : 0) && bottom <= floor) return;
  const move = ceiling => top - ceiling - Math.max(8, (floor - ceiling - (bottom - top)) / 2);
  let by = move(banner); if (by < 0) by = Math.min(0, move(banner + (bar?.offsetHeight || 56)));   // scrolling up brings that bar down
  window.scrollBy({ top: by, behavior });
}
// S322: redraws with the tapped row staying where it was. Opening one often closes a longer one above it, and the page then
// moved up under her finger, out of sight (her note 2026-12-30). It isn't her scrolling, so it doesn't bring the top bar down.
function redrawInPlace(find, change = renderView) {
  const was = find()?.getBoundingClientRect().top; change();
  const row = find(), by = row && was !== undefined ? row.getBoundingClientRect().top - was : 0;
  if (Math.abs(by) >= 1) { window.scrollBy({ top: by, behavior: 'instant' }); if (typeof lastScrollY !== 'undefined') lastScrollY = window.scrollY; }
  return row;
}
// Redraws after a tap on a row's or a section's arrow, then shows it if that opened it.
function redrawOpened(selector, same) {
  const row = redrawInPlace(() => [...document.querySelectorAll('#view ' + selector)].find(same));
  if (row?.querySelector('[aria-expanded]')?.getAttribute('aria-expanded') === 'true') showOpened(row);
}
function stepName(entry) { return findTask(entry.taskId)?.parts.find(p => p.id === entry.partId)?.name || ''; }
const entryKey = (e, date) => date ? `p:${e.taskId}:${e.partId || ''}:${date}` : e.logId ? `l:${e.logId}` : `e:${e.id}`;
// On This Week and Next week; date: the day, for next week's preview only (its lines aren't saved yet).
function stepsLine(group, day, date = null) {
  const { steps } = group, task = findTask(group.taskId), who = helperName(appData, task), key = foldKey(group, day), isOpen = openSteps.has(key), done = steps.every(e => e.done), safe = escapeHtml(task.name);
  const minutes = steps.reduce((n, e) => n + entryMinutes(appData, e), 0);
  const toggle = `data-action="toggle-steps" data-steps-fold="${escapeHtml(key)}" aria-expanded="${isOpen}"`;
  const actions = done ? [['not-done', 'undo', 'Not done'], ['edit-entry', 'edit', 'Edit task']] : [['done', 'check', 'Done'], TIMER_ACTION, ...(date ? NEXT_ACTIONS : ENTRY_ACTIONS)];
  return `<div class="plan-task plan-steps${done ? ' done' : ''}${isOpen ? ' open' : ''}" data-line="g:${escapeHtml(steps.map(e => entryKey(e, date)).join(' '))}"><div class="plan-task-line"><div class="plan-task-text">${withNoteMark(`<button type="button" class="plan-task-name" ${toggle}>
    <span class="plan-task-title">${done ? `<span class="plan-task-check" aria-label="Done">${icon('check')}</span>` : ''}${safe}</span></button>`, task)}
    ${metaRow(toggle, minutes, `${steps.length} steps`, who, lastDoneLink(taskLastDone(task), task.name))}</div>
    <button type="button" class="iconbtn plan-task-toggle" ${toggle} title="Steps" aria-label="Steps of ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>${date || done ? '' : outdoorTip(steps.filter(e => !e.done))}
    ${isOpen ? `<div class="task-actions plan-task-actions">${actionButtons(actions)}</div>${linksBox(task)}${cookBox(task, date || addDays(appData.week.weekStart, day), done)}
      <div class="links-box steps-box">${boxHead('Steps', steps.length, done ? '' : addStepsButton(task))}<div class="steps-list">${steps.map(e => date ? previewLine(e, date, true) : entryLine(e, true)).join('')}</div></div>` : ''}</div>`;
}
// S220: what a someday task in spare time says under its name, and why it is there when opened.
const SPARE_TEXT = 'If there’s time';
// A missed step goes on the next day with room instead (S242).
const spareNoteHtml = (task, partId) => `<p class="field-hint spare-note">This task has no due date. If you don’t get to it, it will be planned again another ${partId && inARow(appData, task, appData.week.weekStart) ? 'day' : 'week'}.</p>`;
// A step's own line: the arrow is on its left, like a side dish in Smorgas Board and a row in the Links box (S204, her ask 2026-12-28).
function stepHead(entry, task, isOpen) {
  return `<div class="link-row-head step-head">${withNoteMark(`<button type="button" class="link-row-toggle" data-action="toggle-line" aria-expanded="${isOpen}"><span class="link-row-arrow">${icon(isOpen ? 'chevronDown' : 'chevronRight')}</span><span class="link-row-text"><span class="link-row-name">${escapeHtml(stepName(entry))}</span></span></button>`, task, stepOfTask(task, entry.partId), true)}${metaRow(LINE_TOGGLE, entryMinutes(appData, entry), entryLastDone(entry, task))}</div>`;
}
// A day's lines, steps grouped.
function dayLines(entries, day, date = null) { return groupSteps(entries).map(x => x.prep ? eventLine(x) : x.steps ? stepsLine(x, day, date) : date ? previewLine(x, date) : entryLine(x)); }
// step: the line is inside its task's group, so it shows only the step's name (the note is on the group).
function entryLine(entry, step = false) {
  const key = entryKey(entry), task = entryTask(appData, entry), isOpen = openEntry === key;
  const safe = escapeHtml(entryName(appData, entry));
  // This Week is the task manager: no tick boxes; Done lives in the task's menu (Today keeps the tick boxes).
  let html = `<div class="plan-task${entry.done ? ' done' : ''}${isOpen ? ' open' : ''}" data-line="${key}">
    ${step ? stepHead(entry, task, isOpen) : `<div class="plan-task-line"><div class="plan-task-text">${withNoteMark(`<button type="button" class="plan-task-name" data-action="toggle-line" aria-expanded="${isOpen}">
      <span class="plan-task-title">${entry.done ? `<span class="plan-task-check" aria-label="Done">${icon('check')}</span>` : ''}${safe}</span></button>`, task, stepOfTask(task, lineStepId(appData, entry)))}
      ${entryMeta(entry, task)}</div>
      <button type="button" class="iconbtn plan-task-toggle" data-action="toggle-line" aria-expanded="${isOpen}" title="Task actions" aria-label="Task actions for ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>`}${step ? '' : outdoorTip([entry])}`;
  if (isOpen) html += (step ? '' : (isSpare(entry) ? spareNoteHtml(task, entry.partId) : '') + (longEntryNote(entry, task) ? longHtml(task) : '')) + `<div class="task-actions plan-task-actions">${entry.done ? actionButtons([['not-done', 'undo', 'Not done'], ...stepEdit([['edit-entry', 'edit', 'Edit task']], step)]) : actionButtons([['done', 'check', 'Done'], TIMER_ACTION, ...stepEdit(ENTRY_ACTIONS, step), ...(isSpare(entry) ? pinAction(task) : []), ...(longEntryNote(entry, task) ? splitAction(task) : [])])}</div>`;
  if (isOpen) html += linksBox(task, entry.partId) + (step ? '' : cookBox(task, entry.done ? entry.doneDate : addDays(appData.week.weekStart, entry.day), entry.done)) + (step || (entry.partId && entry.done) ? '' : stepsBox(task, key, !entry.done));
  return html + '</div>';
}
// S129: a task on Next week. Its menu is the one on This Week (her ask 2026-12-28, S185): Done and the timer do it early, for that day's turn.
function previewLine(entry, date, step = false) {
  const task = entryTask(appData, entry);
  const key = entryKey(entry, date), isOpen = openEntry === key, safe = escapeHtml(entryName(appData, entry));
  return `<div class="plan-task${isOpen ? ' open' : ''}" data-line="${escapeHtml(key)}">${step ? stepHead(entry, task, isOpen) : `<div class="plan-task-line"><div class="plan-task-text">${withNoteMark(`<button type="button" class="plan-task-name" data-action="toggle-line" aria-expanded="${isOpen}">
    <span class="plan-task-title">${safe}</span></button>`, task, stepOfTask(task, lineStepId(appData, entry)))}
    ${entryMeta(entry, task)}</div>
    <button type="button" class="iconbtn plan-task-toggle" data-action="toggle-line" aria-expanded="${isOpen}" title="Task actions" aria-label="Task actions for ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>`}
    ${isOpen ? (step ? '' : (isSpare(entry) ? spareNoteHtml(task, entry.partId) : '') + (longEntryNote(entry, task) ? longHtml(task) : '')) + `<div class="task-actions plan-task-actions">${actionButtons([['done', 'check', 'Done'], TIMER_ACTION, ...stepEdit(NEXT_ACTIONS, step), ...(isSpare(entry) ? pinAction(task) : []), ...(longEntryNote(entry, task) ? splitAction(task) : [])])}</div>${linksBox(task, entry.partId)}${step ? '' : cookBox(task, date) + stepsBox(task, key, true)}` : ''}</div>`;
}
// O11: a busy day, trip, visit or prep task on This Week's card; a tap opens it in the Plan ahead editor.
function eventLine(item) {
  const e = item.event, title = item.prep ? `${item.prep.name} (${e.name})` : e.name;
  const note = (e.kind === 'busy' || isBirthday(e)) && !item.prep ? busyText(e, item.date) : '';
  // O6: the trip's Pack task opens its packing list instead of the trip.
  const pack = item.prep && e.kind === 'trip' && typeof openPackingList === 'function' && isPackPrep(item.prep);
  return `<div class="plan-task plan-event${item.done ? ' done' : ''}"><div class="plan-task-line"><button type="button" class="plan-task-name" ${pack ? 'data-action="open-packing"' : 'data-action="edit-event"'}${item.start ? ` data-start="${item.start}"` : ''} data-event-id="${e.id}">
    ${item.prep ? '' : `<span class="plan-task-group">${escapeHtml([KIND_LABEL[e.kind], note].filter(Boolean).join(' · '))}</span>`}<span class="plan-task-title">${item.done ? `<span class="plan-task-check" aria-label="Done">${icon('check')}</span>` : ''}${escapeHtml(title)}</span>
    ${item.prep ? metaLine(item.prep.minutes, isAfterJob(item.prep) ? 'After trip' : 'Prep') : ''}</button><span class="plan-task-toggle-space" aria-hidden="true"></span></div></div>`;
}
// One small line under the name: '10 min · Last done Dec 27' (S224, her ask 2026-12-29; minutes sat over the name before).
// Minutes and the last done date each have a switch (Settings > Display > Task cards); with nothing to say there is no line.
function metaText(minutes, rest) {
  return [displaySetting('showMinutes') && minutes ? minutesText(minutes) : '', ...rest].filter(Boolean).map(x => x.html || escapeHtml(x)).join(' · ');
}
function metaLine(minutes, ...rest) { const text = metaText(minutes, rest); return text ? `<span class="plan-task-minutes">${text}</span>` : ''; }
// The same line under a task that opens: a tap opens the task like its name does, but the last done date (underlined, as on Tasks)
// is its own button for changing it (S254, her ask 2026-12-30). toggle: what the name's button does.
const LINE_TOGGLE = 'data-action="toggle-line"';
function metaRow(toggle, minutes, ...rest) { const text = metaText(minutes, rest); return text ? `<div class="plan-task-minutes" ${toggle.replace(/ aria-expanded="\w+"/, '')}>${text}</div>` : ''; }
function entryMeta(entry, task) {
  return metaRow(LINE_TOGGLE, entryMinutes(appData, entry), helperName(appData, task), isSpare(entry) ? SPARE_TEXT : '', entryLastDone(entry, task), longEntryNote(entry, task));
}
// A line for a whole task with steps goes by its steps, as those may have been checked off one by one (S346); a done one by the last of them.
function entryLastDone(entry, task) {
  const step = stepOfTask(task, lineStepId(appData, entry)), latest = entry.done && task.parts.map(p => p.lastDone).filter(Boolean).sort().at(-1);
  return lastDoneLink(step ? step.lastDone : latest || taskLastDone(task) || task.lastDone, entryName(appData, entry));
}
function lastDoneLink(last, name) {
  const text = lastDoneText(last); if (!text) return '';
  const lead = last ? 'Last done ' : '';
  return { html: `<button type="button" class="line-last-done" data-action="line-last-done" aria-label="${escapeHtml(`${text}. Change the date for ${name}`)}">${lead}<u>${escapeHtml(text.slice(lead.length))}</u></button>` };
}
function lastDoneText(last) { return !displaySetting('showLastDone') ? '' : last ? `Last done ${friendlyDate(last, parseDate(todayString()))}` : 'Not done yet'; }
// Edit opens the task editor from any open task card (her ask 2026-12-19, S23).
// Not this week uses Meal Rotation's Skip meal icon (her note 2026-12-19, S28).
const ENTRY_ACTIONS = [['move', 'move', 'Reschedule'], ['skip', 'skip', 'Not this week'], ['edit-entry', 'edit', 'Edit task'], ['change', 'shuffle', 'Change task']];
/* Every opened card has its icons in the same spots (S182, her asks 2026-12-28), two to a row like on the Tasks page (taskRow):
   Edit task, Done / Notes, Tags / Not this week (or Pause), Reschedule / Change task, then Pin and Split it up, Start timer (S323, her marked picture
   2026-12-30). A step has the same first two rows. Start timer is always last (S301), so turning it off in Settings > Display (showTimer)
   moves no other icon. Notes always starts a row (styles.css). Give the list in any order. */
// A step's line under its task edits the step; Edit task is on the task above it (S287).
const stepEdit = (list, step) => step ? list.map(a => a[0] === 'edit-entry' ? ['edit-step', 'edit', 'Edit step'] : a) : list;
const ACTION_ORDER = ['edit-step', 'edit-entry', 'done', 'not-done', 'restore-task', 'notes', 'tags', 'next-step', 'skip', 'pause', 'move', 'change', 'pin', 'split', 'timer'];
function actionButtons(list) {
  const at = a => ACTION_ORDER.includes(a[0]) ? ACTION_ORDER.indexOf(a[0]) : ACTION_ORDER.length;
  if (list.some(a => a[0] === 'edit-entry')) list = [...list, ['notes', 'note', 'Notes'], ['tags', 'tag', 'Tags']];   // S287: wherever a task can be edited
  else if (list.some(a => a[0] === 'edit-step')) list = [...list, ['notes', 'note', 'Notes'], ['tags', 'tag', 'Tags']];   // S298, S297: a step has its own note and tags
  list = list.filter(a => a[0] !== 'timer' || displaySetting('showTimer')).sort((a, b) => at(a) - at(b));
  return list.map(([action, ic, text]) => `<button type="button" class="task-action" data-action="${action}"${action === 'timer' && appData.timer ? ' disabled' : ''}>${icon(ic)}<span>${text}</span></button>`).join('');
}
const NEXT_ACTIONS = ENTRY_ACTIONS.map(a => a[0] === 'skip' ? ['skip', 'skip', 'Not next week'] : a);
// S233: an If there’s time task can be pinned right here too (on Tasks: taskRow in js/library.js).
const pinAction = task => [['pin', task.pinTop ? 'pinOn' : 'pin', task.pinTop ? 'Unpin' : 'Pin']];
function togglePin(taskId) {
  const task = findTask(taskId); if (!task) return;
  commitChange(task.pinTop ? 'Unpin task' : 'Pin task', d => { const t = d.tasks.find(x => x.id === taskId); if (t.pinTop) delete t.pinTop; else t.pinTop = true; touch(t); });
}
// S235: a task longer than any of her days (on Tasks: taskRow in js/library.js). It opens the steps it made; the Undo arrow takes it back.
const splitAction = task => canSplit(appData, task, todayString()) ? [['split', 'split', 'Split it up']] : [];
// Why it is offered, and which piece it is about: the task or this step.
function longEntryNote(entry, task) { return !entry.done && longPieces(appData, task, todayString()).some(x => x.partId === (entry.partId || null)) ? longWords(appData) : ''; }
const longHtml = task => { const text = longText(appData, task, todayString()); return text ? `<p class="field-hint spare-note">${escapeHtml(text)}</p>` : ''; };
function splitUp(taskId) { const today = todayString(); openEntry = null; commitChange('Split it up', d => splitTask(d, taskId, today)); }
const TIMER_ACTION = ['timer', 'timer', 'Start timer'];   // O7 js/timer.js

// day 7 to 13 is next week, whose tasks come from the preview (S129).
function dayCard(day, today, preview = null) {
  const date = addDays(appData.week.weekStart, day), todayIdx = todayIndex(today);
  const entries = day > 6 ? withCrossed(day - 7, preview) : withCrossed(day), past = day < todayIdx;
  const cls = ['day-card', `day-${weekdayAt(day)}`, day === todayIdx ? 'today-card' : '', past ? 'past-day' : ''].filter(Boolean).join(' ');
  const head = `<div class="plan-date" title="${escapeHtml(parseDate(date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}"><strong>${dayLabel(day, true)}</strong><span>${parseDate(date).getDate()}</span></div>`, sky = past ? '' : dateWeatherWords(date);   // O25, js/weather.js
  // O17: a tap on the date picks Busy day / Light day / Don't schedule anything; the kind shows as a quiet first line.
  // Past days take a tap too (her ask 2026-12-20), e.g. to mark a weekday busy from a day that has gone by.
  const kindText = dayKindText(appData, date), kindLine = kindText ? `<p class="day-kind-line">${escapeHtml(kindText)}</p>` : '';
  const tapHead = head.replace('<div class="plan-date"', `<button type="button" class="plan-date" data-action="day-kind" data-day="${day}" aria-label="${escapeHtml(dayLabel(day, true))}: busy, light or nothing new${sky ? `. ${escapeHtml(sky)}` : ''}"`).replace(/<\/div>$/, '</button>'), wx = past ? '' : dateWeather(date);
  const dateCol = wx ? `<div class="date-col">${tapHead}${wx}</div>` : tapHead;   // S383: the weather is a link of its own, under the date's button
  if (past) {
    const { done, total, minutes, doneList, leftList } = dayResult(appData, day);
    /* Her ask 2026-12-26 10:45 PM: a past day still says it was a trip day (and a visit, the same way), on one short line. */
    const away = calendarItemsFor(appData, date, today).filter(x => x.busy && (x.event.kind === 'trip' || x.event.kind === 'company'))
      .map(x => `<p class="past-day-line past-event-line"><span class="past-event-kind">${escapeHtml(KIND_LABEL[x.event.kind])}</span> ${escapeHtml(x.event.name)}</p>`).join('');
    // S171 (her ask 2026-12-28): the count and time, not the names. A day with nothing done keeps its dash.
    const doneLine = done ? `<p class="past-day-line past-day-count">${done} of ${total} ${total === 1 ? 'task' : 'tasks'} completed${minutes && displaySetting('showMinutes') ? ` in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : ''}</p>` : away ? '' : '<p class="past-day-line"><span class="day-empty">—</span></p>';
    const out = entries.filter(e => e.crossed); if (!total && !out.length) return `<section class="${cls}" data-day="${day}">${tapHead}<div class="day-tasks">${kindLine}${away}${doneLine}</div></section>`;
    // S203 (her ask 2026-12-28 6:01 PM): a tap opens the day to a short list of what was completed and what wasn't.
    const open = openDone.has(date);
    return `<section class="${cls}${open ? ' past-open' : ''}" data-day="${day}">${tapHead}<div class="day-tasks"><button type="button" class="past-day-toggle" data-action="toggle-done" data-date="${date}" aria-expanded="${open}"><span class="past-day-lines">${(kindLine + away + doneLine).replace(/<(\/?)p\b/g, '<$1span')}</span><span class="day-done-arrow">${icon(open ? 'chevronUp' : 'chevronDown')}</span></button>${open ? pastList('Completed', doneList, date, true) + pastList('Not completed', leftList, date) + pastList('Not this week', out, date) : ''}</div></section>`;
  }
  // S170: what is done moves under a closed Completed line at the bottom of its day (next week's preview has nothing done).
  // S184: with everything done that day, also what was planned for another day or not at all; a task done early leaves its own day.
  const isDone = e => day < 7 && e.done, plans = calendarItemsFor(appData, date, today).filter(x => x.date === date);
  // S260: what she left out is under its own closed line too, above Completed.
  const next = day > 6, out = entries.filter(e => e.crossed), outFold = dayFold(`out|${date}`, notText(next), out.map(e => crossedLine(e)), out.length);
  // Trip and visit jobs lead, unless she dragged the day into another order on Today (S277).
  const rows = inDayOrder(appData, date, [...plans.filter(x => x.prep && !x.done), ...entries.filter(e => !e.crossed && !isDone(e))], x => x.prep ? `q:${x.event.id}|${x.prep.id}|${x.start}` : taskOrderKey(x));
  const lines = dayLines(rows, day, next ? date : null).join(''), events = plans.filter(x => !x.prep && !x.done).map(eventLine).join('');
  const jobs = jobsDoneOn(appData, date).map(eventLine), doneEntries = doneOnDate(appData, date), done = [...jobs, ...dayLines(doneEntries, day)];
  return `<section class="${cls}" data-day="${day}">${dateCol}<div class="day-tasks">${kindLine}${events}${lines}${fillLine(day, today)}${outFold}${dayFold(date, 'Completed', done, jobs.length + doneEntries.length)}${events || lines || out.length || done.length || kindLine ? '' : '<p class="day-empty">Nothing planned</p>'}</div></section>`;
}
// Its rows have a box to check or uncheck for that day (S332), also what she left out of the week (S358); only the box takes a tap.
function pastList(title, items, date, done = false) {
  if (!items.length) return '';
  const name = x => x.prep ? `${x.prep.name} (${x.event.name})` : entryName(appData, x);
  const row = x => `<li class="past-item" ${x.prep ? `data-event-id="${escapeHtml(x.event.id)}"${x.start ? ` data-start="${x.start}"` : ''}` : `data-task-id="${escapeHtml(x.taskId)}"`}><label class="past-item-mark"><input type="checkbox" class="done-check" data-past-check="${escapeHtml(x.prep ? `q:${x.event.id}|${x.prep.id}|${x.start}` : x.ids ? crossedKey(x) : x.daily ? x.id : `t:${x.taskId}|${x.partId || ''}${done && entryStep(appData, x) ? `|${entryStep(appData, x).id}` : ''}`)}" data-date="${date}"${done ? ' checked' : ''} aria-label="${done ? 'Done' : 'Mark done'}: ${escapeHtml(name(x))}"></label><span>${escapeHtml(name(x))}</span></li>`;
  return `<div class="past-list"><p class="plan-task-group">${title}</p><ul>${items.map(row).join('')}</ul></div>`;
}
// count: every step counts, as on a past day.
// S238: time that came free on a day by ticking its tasks early, and a tap that brings waiting tasks in (freedRoom in js/plan.js).
function fillLine(day, today) {
  const open = freedRoom(appData, day, today); if (!open) return '';
  return `<button type="button" class="day-fill" data-action="fill-day" data-day="${day}">${displaySetting('showMinutes') ? minutesText(open.minutes) : 'Time'} open · <span>Fill it</span></button>`;
}
// key: what openDone keeps while it is open, the date or 'out|date'.
// The sections under a day's open tasks: a bold name with a down arrow; their tasks smaller, with a side arrow on the left and no X or check, which the name says already (S288).
function dayFold(key, name, rows, count) {
  if (!rows.length) return '';
  const open = openDone.has(key);
  return `<div class="day-done"><button type="button" class="day-done-head" data-action="toggle-done" data-date="${key}" aria-expanded="${open}"><span class="day-done-name">${name} <span class="day-done-count">(${count})</span></span><span class="day-done-arrow">${icon(open ? 'chevronUp' : 'chevronDown')}</span></button>${open ? rows.join('') : ''}</div>`;
}
function toggleDone(date) {
  if (!openDone.delete(date)) openDone.add(date);
  openEntry = null; renderView();
  document.querySelector(`[data-action=toggle-done][data-date="${date}"]`)?.focus({ preventScroll: true });
}

// O24: a day with time open looks unfinished, so a closable tip says why (her note 2026-12-27 3:40 PM).
const timeLeftTip = (week, today) => timeLeftOver(appData, week, today) ? '<p class="field-hint" data-time-left>Some days have time left. The app plans tasks that are due and fit that day, and at most two with no date.</p>' : '';
function wireTimeLeftTip(main) { const el = main.querySelector('[data-time-left]'); if (!el) return; dismissibleTip(main, el, 'week-time-left'); main.querySelector('.tip-restore')?.remove(); }
function renderWeek(main) {
  refreshWeek();
  if (main.dataset.view !== 'week') { weekOffset = 0; openDone.clear(); openSteps.clear(); }   // coming from another page
  const today = todayString(), preview = weekOffset && !needsWelcome() ? previewNextWeek(appData, today) : null;
  const head = `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">${preview ? 'Next' : 'This'} Week’s Tasks</h2>
    ${appData.week ? `${preview ? '' : `<button type="button" class="iconbtn" data-action="replan" title="Re-plan the days left" aria-label="Re-plan the days left">${icon('shuffle')}</button>`}<button type="button" class="iconbtn" data-action="print-week" title="Print" aria-label="Print">${icon('print')}</button>` : ''}
    <button type="button" class="iconbtn" data-action="plan-ahead" title="Plan ahead" aria-label="Plan ahead">${icon('week')}</button></div>`;
  if (!appData.week) { main.innerHTML = head + (needsWelcome() ? welcomeCard() : '<p class="empty-note">Nothing planned yet. Add tasks in Tasks.</p>'); return; }
  // The time planned sits at the right end of the This week / Next week row, on its own line only when it can't fit (S281, her drawing 2026-12-30).
  const top = text => `<div class="week-top">${needsWelcome() ? '' : weekSelector()}<span class="week-planned">${text}</span></div>`;
  if (preview) {
    main.innerHTML = head + top(`Preview: ${lowerFirst(weekPlannedText({ ...appData, week: preview }))}`)
      + '<p class="field-hint" data-next-tip>The app plans next week when it starts, so tasks can still change. A day you pick stays.</p>' + timeLeftTip(preview, today)
      + `<div class="day-cards">${[7, 8, 9, 10, 11, 12, 13].map(d => dayCard(d, today, preview)).join('')}</div>` + dailyTasksCard(today);
    dismissibleTip(main, main.querySelector('[data-next-tip]'), 'week-next-preview'); main.querySelector('.tip-restore')?.remove(); wireTimeLeftTip(main);
    return;
  }
  // Nothing on the cards shows that a date can be tapped, so a closable tip says it (her go 2026-12-23).
  const tip = '<p class="field-hint" data-day-tip>Tap a date to mark that day Busy or Light, or to keep it free.</p>';
  main.innerHTML = head + top(weekPlannedText(appData)) + hoursNoteHtml() + rhythmAskHtml() + leftOverCard() + timeLeftTip(appData.week, today) + tip + `<div class="day-cards">${[0, 1, 2, 3, 4, 5, 6].map(d => dayCard(d, today)).join('')}</div>` + dailyTasksCard(today);
  dismissibleTip(main, main.querySelector('[data-day-tip]'), 'week-day-kind'); main.querySelector('.tip-restore')?.remove(); wireTimeLeftTip(main); wireHoursNote(main);   // js/hours.js
}
const lowerFirst = text => text.charAt(0).toLowerCase() + text.slice(1);
// This week / Next week as tabs (S299, her yes 2026-12-30), like Smorgas Board's Meals page and the tabs on Tasks.
function weekSelector() {
  return `<div class="week-selector library-tabs" role="tablist" aria-label="Displayed week">${['This week', 'Next week'].map((text, i) => `<button type="button" class="library-tab" role="tab" data-action="show-week" data-week-tab="${i}" aria-selected="${weekOffset === i}">${text}</button>`).join('')}</div>`;
}
function showWeek(offset) {
  weekOffset = offset; openEntry = null; renderView();
  document.querySelector(`.week-selector [data-week-tab="${offset}"]`)?.focus({ preventScroll: true });
}
/* Her ask 2026-12-19: the Every day tasks listed under the week, like the Other meals card at the bottom of
   Meal Rotation's week page (.extra-meals-card: soft green card, bold title with +, rows split by thin lines).
   A tap on a row opens the task; + adds a new Every day task. */
/* S217: above the days, closed: what is due but found no room this week, and what goes past her time because it waited already.
   A line opens like any other; nothing here pops up. */
function leftOverCard() {
  const out = leftOver(appData), past = pastTime(appData); if (!out.length && !past.length) return '';
  const fold = (key, name, n, hint, rows) => { const open = openDone.has(key); return `<div class="day-done"><button type="button" class="day-done-head" data-action="toggle-done" data-date="${key}" aria-expanded="${open}"><span class="day-done-name">${name} <span class="day-done-count">(${n})</span></span><span class="day-done-arrow">${icon(open ? 'chevronUp' : 'chevronDown')}</span></button>${open ? `<p class="field-hint left-over-hint">${hint}</p>${rows()}` : ''}</div>`; };
  return `<section class="left-over" aria-label="Tasks and your time">${out.length ? fold('unfit', 'Didn’t fit this week', out.length, 'These are due, but there was no room. Fit one in on a day you pick, or let it wait. If you leave it, it goes first next week.', () => out.map(leftOverLine).join('')) : ''}${past.length
    ? fold('past', ownTimes(appData) ? 'Past your time this week' : 'Past your usual time', past.length, ownTimes(appData) ? 'These are longer than the time you set for any day, so they go past it. You can move them on their day.' : 'These waited a week already, so they are planned even though the week is full. You can move them on their day.', () => past.map(e => `<div class="plan-task"><div class="plan-task-line"><span class="plan-task-name"><span class="plan-task-title">${escapeHtml(entryName(appData, e))}</span>${metaLine(entryMinutes(appData, e), dayLabel(e.day))}</span></div></div>`).join('')) : ''}</section>`;
}
function leftOverLine(c) {
  const key = `u:${c.key}`, isOpen = openEntry === key, e = { taskId: c.task.id, partId: c.partId }, safe = escapeHtml(entryName(appData, e));
  return `<div class="plan-task${isOpen ? ' open' : ''}" data-line="${escapeHtml(key)}"><div class="plan-task-line"><div class="plan-task-text">${withNoteMark(`<button type="button" class="plan-task-name" data-action="toggle-line" aria-expanded="${isOpen}">
    <span class="plan-task-title">${safe}</span></button>`, c.task, stepOfTask(c.task, c.partId))}${metaRow(LINE_TOGGLE, c.minutes, entryLastDone(e, c.task), longEntryNote(e, c.task))}</div>
    <button type="button" class="iconbtn plan-task-toggle" data-action="toggle-line" aria-expanded="${isOpen}" title="Task actions" aria-label="Task actions for ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>
    ${isOpen ? (longEntryNote(e, c.task) ? longHtml(c.task) : '') + `<div class="task-actions plan-task-actions">${actionButtons([['done', 'check', 'Done'], ['move', 'move', 'Fit it in'], ['skip', 'skip', 'Let it wait'], ['edit-entry', 'edit', 'Edit task'], ...(longEntryNote(e, c.task) ? splitAction(c.task) : [])])}</div>` : ''}</div>`;
}
// Its actions; line = '<taskId>:<partId>'.
function leftOverAct(action, line) {
  const [taskId, part] = line.split(':'), partId = part || null, today = todayString();
  const keep = (d, value) => touch(setFullWeek(d.tasks.find(t => t.id === taskId), value));   // Always: remembered on the task (S218)
  if (action === 'move') {
    pickDay('Fit it in on', null, (date, rule, soon) => { openEntry = null; return commitChange('Fit it in', d => { ensureWeek(d, today); scheduleTurn(d, taskId, soon ? soonDay(d, d.tasks.find(t => t.id === taskId), [partId], today).date : date, today, [partId], soon); if (rule) { placeMustDo(d, keep(d, 'must'), today); } }); },
      () => ({ text: 'it becomes a Must do, so it gets a spot even in a full week' }), 'Only this time.');
    return;
  }
  if (action === 'skip') {
    openChoiceDialog({ title: 'Let it wait', value: null, choices: [{ value: 'once', label: 'Just this once' }, { value: 'always', label: 'Always, when a week is full' }], onPick: value => {
      openEntry = null; commitChange('Let it wait', d => { ensureWeek(d, today); if (value === 'always') keep(d, 'wait'); d.week.entries.push(newEntry({ taskId, partId, day: daysBetween(d.week.weekStart, today), skipped: true })); });
    } });
    return;
  }
  openEntry = null;
  commitChange('Done', d => {
    ensureWeek(d, today); const e = newEntry({ taskId, partId, day: daysBetween(d.week.weekStart, today) }); d.week.entries.push(e);
    e.doneLogId = markDone(d, taskId, partId, false, today); e.done = true; e.doneDate = today;
  });
}
/* S261 (her ask 2026-12-30): a daily task opens like the others, with the icons that make sense every day: no Reschedule, Not this week or
   Change task. A done one keeps its place, with a check. */
function dailyLine(task) {
  const key = `d:${task.id}`, isOpen = openEntry === key, done = taskLastDone(task) === todayString(), step = stepToday(task, todayString()), safe = escapeHtml(step ? `${task.name}: ${step.name}` : task.name);
  return `<div class="plan-task daily-card-row${done ? ' done' : ''}${isOpen ? ' open' : ''}" data-line="${escapeHtml(key)}" data-task-id="${escapeHtml(task.id)}"><div class="plan-task-line"><div class="plan-task-text">${withNoteMark(`<button type="button" class="plan-task-name" data-action="toggle-line" aria-expanded="${isOpen}">
    <span class="plan-task-title daily-card-name">${done ? `<span class="plan-task-check" aria-label="Done">${icon('check')}</span>` : ''}${safe}</span></button>`, task, step)}
    ${metaRow(LINE_TOGGLE, step ? partMinutes(task, step) : taskMinutes(task), helperName(appData, task), lastDoneLink(taskLastDone(task), task.name))}</div>
    <button type="button" class="iconbtn plan-task-toggle" data-action="toggle-line" aria-expanded="${isOpen}" title="Task actions" aria-label="Task actions for ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>
    ${isOpen ? `<div class="task-actions plan-task-actions">${actionButtons([['edit-entry', 'edit', 'Edit task'], ...(done ? [['not-done', 'undo', 'Not done']] : [TIMER_ACTION, ['done', 'check', 'Done']]), ['pause', 'pause', 'Pause']])}</div>${stepsBox(task, key, !done)}` : ''}</div>`;
}
function dailyTasksCard(today) {
  const tasks = everyDayTasks(appData, today);
  const rows = tasks.map(dailyLine).join('');
  return `<section class="daily-card" aria-label="Daily tasks"><div class="daily-card-head"><strong>Daily tasks</strong>
    <button type="button" class="iconbtn" data-action="add-daily" title="Add a daily task" aria-label="Add a daily task">${icon('plus')}</button></div>
    ${rows || '<p class="daily-card-empty">No daily tasks yet.</p>'}</section>`;
}

/* Today, laid out like Meal Rotation's Menu page (.days-card): a Today card with a
   weekday chip, rows with a label column (like Breakfast / Lunch / Dinner). The days after it are in Coming up. */
function dayChip(date) {
  const d = parseDate(date), day = (d.getDay() + 6) % 7;
  return `<div class="days-chip day-chip-${day}"><span>${WEEKDAYS[day].slice(0, 3)}</span><b>${d.getDate()}</b></div>`;
}

// index.html exactly: the installed meal app's scope is ./index.html, so /meal-rotation/ alone opened inside Today (S31).
const MEAL_APP_URL = APP_IS_TEST ? 'https://elisabethball19-netizen.github.io/meal-rotation/meal-rotation-test.html' : 'https://elisabethball19-netizen.github.io/meal-rotation/index.html';
// Meal Rotation v861 opens a recipe from ?recipe=<id>&plan=<planId>&date=<YYYY-MM-DD> (as that day's meal or side).
function recipeUrl(id, planId, date) {
  if (!id) return MEAL_APP_URL;
  const q = new URLSearchParams({ recipe: id }); if (planId) q.set('plan', planId); if (date) q.set('date', date);
  return `${MEAL_APP_URL}?${q}`;
}

/* Today's meals from the hand-off: [{ date, planId, plan, name, sides:[] }], every meal tab, in tab order.
   Only rows for today's date count, so an old hand-off never shows yesterday's dinner. */
function todaysMeals(handoff, today) {
  if (!handoff || handoff.app !== 'meal-rotation' || handoff.version !== 1 || !Array.isArray(handoff.meals)) return null;
  // A hand-off written more than 6 days ago does not reach today: say so instead of 'No meal planned'.
  if (typeof handoff.today !== 'string' || !isDateString(handoff.today) || handoff.today > today || daysBetween(handoff.today, today) > 6) return null;
  return handoff.meals.filter(m => m && m.date === today && typeof m.name === 'string' && m.name.trim())
    .map(m => {
      const str = v => typeof v === 'string' || typeof v === 'number' ? String(v) : '';
      const ids = Array.isArray(m.sideIds) ? m.sideIds : [];   // parallel to sides; null for a simple side (no recipe)
      const sides = (Array.isArray(m.sides) ? m.sides : []).map((s, i) => ({ name: typeof s === 'string' ? s.trim() : '', id: str(ids[i]) })).filter(s => s.name);
      return { plan: typeof m.plan === 'string' ? m.plan.trim() : '', planId: str(m.planId), date: m.date, id: str(m.mealId), name: m.name.trim(), sides };
    });
}
// The date column and the meals, shared by the Today app's top card and Today here (S212).
function mealDate(date) {
  const d = parseDate(date);
  return `<div class="plan-date" title="${escapeHtml(d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}"><strong>${WEEKDAYS[weekdayOf(date)].slice(0, 3).toUpperCase()}</strong><span>${d.getDate()}</span></div>`;
}
// dayName: 'Today', 'Tomorrow' or a weekday, for the label ('Tomorrow’s dinner'). meals null: the hand-off doesn't reach that day.
function mealLines(meals, dayName) {
  // A tap opens that recipe in Meal Rotation; a simple side (no recipe) opens the app.
  const link = (text, cls, m, id) => `<a class="${cls}" href="${escapeHtml(m ? recipeUrl(id, m.planId, m.date) : MEAL_APP_URL)}">${escapeHtml(text)}</a>`;
  if (!meals || !meals.length) return `<p class="day-empty">${meals ? 'No meal planned' : link('Open Smorgas Board to see today’s meal', 'today-meal-open')}</p>`;
  // Muted label where Meal Rotation shows the group ('EASY'): 'Today's dinner', once per meal tab (her ask 2026-12-19 12:23).
  const label = m => `${dayName}’s ${m.plan ? m.plan.toLowerCase() : 'meal'}`;
  return meals.map((m, i) => `<div class="today-meal">${i === 0 || m.plan !== meals[i - 1].plan ? `<span class="plan-task-group">${escapeHtml(label(m))}</span>` : ''}${link(m.name, 'today-meal-name', m, m.id)}${m.sides.map(s => `<span class="today-side">– ${link(s.name, 'today-side-name', m, s.id)}</span>`).join('')}</div>`).join('');
}
/* S212 (her ask 2026-12-29): the top of Today's card, and the bar of the day open under Coming up, show that day's meal like the
   Today app's card. Without a hand-off (no Smorgas Board on this phone), or for a day it doesn't reach yet, the plain bar with the day's name stays. */
function dayHead(date, today, handoff, ahead = false) {
  const isToday = date === today, name = isToday ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : '', color = isToday ? `day-${weekdayOf(date)}` : `day-chip-${weekdayOf(date)}`;
  const meals = todaysMeals(handoff, date), names = holidaysOn(appData, date).join(' · '), note = text => (names ? `<span class="days-name-note">${escapeHtml(names)}</span>` : '') + (ahead ? `<span class="days-name-note">${text}</span>` : '');   // ahead: a day of next week; names: its holiday (S341)
  if (meals || (isToday && handoff && handoff.app === 'meal-rotation')) return `<div class="days-head days-meal-head ${color}">${mealDate(date)}<div class="today-meals">${mealLines(meals, name || WEEKDAYS[weekdayOf(date)])}${note('Next week’s tasks are not planned yet')}</div></div>`;
  return `<div class="days-head${isToday ? '' : ` ${color}`}">${isToday ? dayChip(date) : ''}<div class="days-name">${escapeHtml(name || parseDate(date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))}${note('Next week (not planned yet)')}</div></div>`;
}

/* S258 (her yes 2026-12-30): Today is for ticking off, This Week for changing tasks, so its rows have no icons. A tap on the minutes
   starts the timer (js/timer.js; the Today app has none, there and on done tasks they are plain). They don't tick the row. */
function todayMinutes(text, canTime, name) {
  if (!text) return '';
  return canTime ? `<button type="button" class="days-task-min days-min-timer" data-action="timer" aria-label="${escapeHtml(`${text}. Start timer for ${name}`)}"${appData.timer ? ' disabled' : ''}><u>${text}</u></button>` : `<span class="days-task-min">${text}</span>`;
}
const canTimeRow = item => typeof startTimer === 'function' && !item.done && !!item.taskId;
// Closable (her ask 2026-12-30); the minutes only while there are some to tap.
const todayTip = timer => `<p class="field-hint" data-today-tip>Tap a box to check off a task. Tap a task’s name to open it on This Week${timer ? ', or its minutes to start a timer' : ''}.</p>`;
/* S276 (her ask and yes 2026-12-30): on Today only the box ticks; the name opens the task on This Week with its icons showing (openOnWeek).
   A trip's or visit's job opens like on This Week (its event, or the packing list), a to-do from Smorgas Board opens that app. */
const nameOpens = () => typeof showView === 'function';   // not in the Today app
function nameButton(item, words) {
  if (item.key.startsWith('m:')) return `<a class="days-task-name" href="${escapeHtml(MEAL_APP_URL)}" draggable="false">${words}</a>`;
  if (!item.job) return `<button type="button" class="days-task-name" data-action="${item.choose ? 'cook-choose' : 'on-week'}">${words}</button>`;
  return `<button type="button" class="days-task-name" data-action="${item.pack ? 'open-packing' : 'edit-event'}" data-event-id="${escapeHtml(item.job.eventId)}" data-start="${escapeHtml(item.job.start || '')}">${words}</button>`;
}
// key: the row's line key; day: its card's day, counted from the week's start (7 to 13 is next week).
function openOnWeek(key, day) {
  const keys = key.startsWith('g:') ? key.slice(2).split(' ') : [key], entry = k => k.startsWith('e:') ? findEntry(appData, k.slice(2)) : null;
  const first = keys.find(k => !entry(k)?.done) || keys[0], done = first.startsWith('l:') ? todayString() : entry(first)?.done && entry(first).doneDate;
  // Back returns to the same spot on Today (openTodaySpot).
  history.replaceState({ ...history.state, spot: { y: scrollY, room: comingHeight, day: comingDay, steps: [...openSteps], entry: openEntry } }, '');
  showView('week'); weekOffset = day > 6 ? 1 : 0;
  if (first.startsWith('x:')) openDone.add(`out|${addDays(appData.week.weekStart, day)}`); if (done) openDone.add(done);
  openEntry = first; renderView();
  const rows = () => [...document.querySelectorAll('#view .plan-task[data-line]')], single = () => rows().find(r => r.dataset.line === first);
  // Several steps of a task on one day share a line there: that opens, and for one step its Steps bar too.
  const group = !single() && rows().find(r => r.dataset.line.startsWith('g:') && r.dataset.line.slice(2).split(' ').includes(first));
  if (group) {
    const fold = group.querySelector('[data-steps-fold]').dataset.stepsFold;
    openSteps.add(fold); if (keys.length > 1) openEntry = null;
    renderView();
  }
  const row = keys.length === 1 && single() || (group && rows().find(r => r.dataset.line === group.dataset.line)) || single() || document.querySelector(`.day-card[data-day="${done ? daysBetween(appData.week.weekStart, done) : day}"]`);
  showOpened(row, 'instant'); row?.querySelector('[aria-expanded]')?.focus({ preventScroll: true });
  flashRow(keys.length === 1 && single() || row);
}
// S284: the task she was just taken to gets a shadow that fades, like a meal a to-do leads to in Meal Rotation (S289; first it was a soft blue).
function flashRow(row) {
  if (!row?.matches('.plan-task,.task-row,.tl-row,.tdl-item,.note-row')) return;
  // What is behind the row, a see-through box over its card too.
  const layers = []; for (let el = row.parentElement; el; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor, clear = c.match(/^rgba\(.*, ([\d.]+)\)$/); if (clear?.[1] === '0') continue; layers.push(`linear-gradient(${c},${c})`); if (!clear) break; }
  row.style.setProperty('--flash-surface', layers.join()); row.classList.add('locate-flash');
  setTimeout(() => { row.classList.remove('locate-flash'); row.style.removeProperty('--flash-surface'); }, 2300);
}
// S285: tasks that just came to a day of the week shown get the same shadow, all of them; list: [{ taskId, partId, day }], day as on its card.
function flashTasks(list, behavior) {
  const lines = row => { const k = row.dataset.line; return (k.startsWith('g:') ? k.slice(2).split(' ') : [k]).map(x => { if (x.startsWith('e:')) return findEntry(appData, x.slice(2)); const [taskId, partId] = x.slice(2).split(':'); return { taskId, partId }; }); };
  const rows = [...document.querySelectorAll('#view .day-card .plan-task[data-line]')].filter(row => list.some(x => x.day === Number(row.closest('.day-card').dataset.day) && lines(row).some(e => e?.taskId === x.taskId && (!x.partId || x.partId === e.partId))));
  rows.forEach(flashRow);
  const nav = document.getElementById('bottomNav').getBoundingClientRect().top, seen = row => { const b = row.getBoundingClientRect(); return b.bottom > testBannerHeight() + 20 && b.top < nav - 20; };
  if (rows.length && !rows.some(seen)) showOpened(rows[0], behavior);   // it went to a day out of sight
  return rows.length;
}
/* S291 (her ask 2026-12-30): a task she just made takes her to where it was put, with the shadow: its day on This Week or Next week, a daily one's
   line in Daily tasks, else its section on Tasks (All tasks when that tab is open). Several made at once: the page of the first, all of them there light up.
   Made over another window (a day in Plan ahead), she stays in that window. Called once they are saved, from their window's onSave. */
function goToNewTasks(ids) {
  if (openDialogs.length > 1) return true;
  leaveDialogsThen(() => {
    const week = appData.week, first = findTask(ids[0]); if (!first) return;
    const daily = isRepeating(first) && isEveryDayTask(first), spots = (w, add) => (w?.entries || []).filter(e => ids.includes(e.taskId) && !e.done && !e.skipped && !e.drop && !e.spare).map(e => ({ taskId: e.taskId, partId: e.partId, day: e.day + add }));
    const here = spots(week, 0), next = here.some(x => x.taskId === first.id) || daily ? [] : spots(previewNextWeek(appData, todayString()), 7), list = next.some(x => x.taskId === first.id) ? next : here;
    if (daily || list.some(x => x.taskId === first.id)) {
      openEntry = null; showView('week'); weekOffset = !daily && list === next ? 1 : 0; renderView(); window.scrollTo(0, 0);
      if (daily) { const row = document.querySelector(`#view .daily-card [data-line="d:${first.id}"]`); if (row) { showOpened(row, 'instant'); flashRow(row); return; } }
      else if (flashTasks(list, 'instant')) return;
    }
    // Its section opens; a search left there would hide it.
    const rows = () => ids.map(id => document.querySelector(`#view :is(.task-row,.tl-row)[data-task-id="${id}"]`)).filter(Boolean);
    openTaskRow = null; showView('tasks');
    if (libraryTab() !== 'all' || !rows().length) { appStorage.write(LIBRARY_TAB_KEY, 'groups'); groupSearch = ''; setGroupOpen(first.paused ? PAUSED_CARD : `bucket:${rhythmBucket(first)}`, true); renderView(); }
    const found = rows(); if (found.length) showOpened(found[0], 'instant'); found.forEach(flashRow);
  });
  return true;
}
function openTodaySpot(spot) {
  comingDay = spot.day; comingHeight = spot.room; openEntry = spot.entry; spot.steps.forEach(x => openSteps.add(x)); renderView();
  window.scrollTo({ top: spot.y, behavior: 'instant' });
}
/* S316 (her ask and two pictures 2026-12-30): on Today a task's steps are plain rows right under it, a box each, no heading and no colored
   box; the number of steps still left stands after the task's name. A tap anywhere ticks, on the minutes it starts the step's timer. */
const countText = left => left ? ` <span class="step-count" aria-label="${left} ${left === 1 ? 'step' : 'steps'} left">(${left})</span>` : '';
const stepCount = task => countText(task ? task.parts.filter(p => !stepIsDone(task, p, todayString())).length : 0);
function todayStepRows(task) {
  if (!task || task.paused || !task.parts.length) return '';
  return `<div class="days-steps-list" data-steps-task="${escapeHtml(task.id)}">${task.parts.map(p => {
    const done = stepIsDone(task, p, todayString()), name = escapeHtml(p.name), id = escapeHtml(p.id), n = displaySetting('showMinutes') ? partMinutes(task, p) : 0;
    return `<div class="step-row days-step${done ? ' done' : ''}" data-step="${id}"><label class="days-task-hit"><input type="checkbox" class="done-check" data-step-tick="${id}"${done ? ' checked' : ''} aria-label="${done ? 'Done' : 'Mark done'}: ${name}"><span class="days-task-name">${name}</span></label>${n ? `${todayMinutes(`${n} min`, canTimeRow({ done, taskId: task.id }), p.name)}` : ''}</div>${taskNoteHtml(p, true).replace('task-note', 'task-note step-note')}`;
  }).join('')}</div>`;
}
const rowDate = day => addDays(appData.week.weekStart, day);
// step: one of the rows under todaySteps.
function todayRow(item, day, step = false) {
  // Not this week (S237): under its own heading, regular letters and an X in the box (S259); a tap on the X brings it back, as a tap takes a done mark back.
  const label = nameOpens() ? 'days-task-hit days-task-box' : 'days-task-hit';
  if (item.crossed) return `<div class="days-task planned crossed" data-line="${escapeHtml(item.key)}"><label class="${label}"><input type="checkbox" class="done-check crossed-check" data-check="${escapeHtml(item.key)}" checked aria-label="${notText(item.next)}: ${escapeHtml(item.name)}. Untick to restore it">${nameOpens() ? `</label>${nameButton(item, escapeHtml(item.name))}` : `<span class="days-task-name">${escapeHtml(item.name)}</span></label>`}</div>`;
  const { key, name, done, minutes, actions: withActions, planned } = item;
  // O11: a busy day is a plain line (nothing to tick); a tap opens it.
  if (item.busy) return `<div class="days-task days-busy" data-line="${escapeHtml(key)}"><button type="button" class="days-task-hit days-busy-hit" data-action="edit-event" data-event-id="${item.eventId}"><span class="days-busy-icon">${icon('week')}</span><span class="days-task-name">${escapeHtml(name)}</span><span class="days-task-min">${escapeHtml(item.busyText)}</span></button></div>`;
  const isOpen = withActions && openEntry === key, safe = escapeHtml(name);
  // Planned tasks sit on a lighter tint of the day's colour (like the sides on Meal Rotation's week page).
  // The box ticks the task, its name opens it on This Week (S276, her yes 2026-12-30). In the Today app, which has no other pages,
  // the whole row is the tick box's label, so a tap anywhere on it marks the task done (her ask 2026-12-18);
  // only a task with a note or steps of its own has a small chevron on the right, to read or tick them (S258).
  const mins = todayMinutes(minutes && displaySetting('showMinutes') ? `${minutes} min` : '', canTimeRow(item), name);
  let html = `<div class="days-task${done ? ' done' : ''}${planned ? ' planned' : ''}" data-line="${escapeHtml(key)}"><label class="${label}">${doneBox(key, done, name)}`;
  const words = `${safe}${item.who ? ` <span class="who-note">${escapeHtml(item.who)}</span>` : ''}${item.spare ? ` <span class="who-note">${SPARE_TEXT}</span>` : ''}${withActions && !item.partId && !done ? stepCount(findTask(item.taskId)) : ''}${item.taskId && !item.partId ? cookLeft(item.taskId, rowDate(day), done) : ''}`;
  html += nameOpens() ? `</label>${nameButton(item, words)}${mins}` : `<span class="days-task-name">${words}</span>${canTimeRow(item) ? '' : mins}</label>${canTimeRow(item) ? mins : ''}`;
  // O6: the trip's Pack task opens its packing list (the Today app has no packing list, so it keeps the space).
  const packBtn = item.pack && typeof openPackingList === 'function' ? `<button type="button" class="iconbtn days-task-more" data-action="open-packing" data-event-id="${item.pack.eventId}" data-start="${item.pack.start}" title="Packing list" aria-label="Packing list for ${safe}">${icon('suitcase')}</button>` : '';
  // A row with no button keeps no space for one, so its minutes stand at the edge and names wrap later, as in Smorgas Today (S320).
  const what = item.notes ? 'Note' : 'Steps';
  html += withActions ? `<button type="button" class="iconbtn days-task-more" data-action="toggle-line" aria-expanded="${isOpen}" title="${what}" aria-label="${what} for ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button>` : packBtn;
  html += '</div>';
  if (isOpen) html += `<div class="days-task-open" data-line="${escapeHtml(key)}">${item.notes ? taskNoteHtml(item, true) : ''}${item.partId ? '' : todayStepRows(findTask(item.taskId))}</div>`;
  if (item.taskId && !step) html += cookRows(item.taskId, rowDate(day), done);   // S369
  return html;
}
// A task's steps for the day as one row on Today (S199). The box ticks them all; the arrow opens the steps, the name the task on This Week (in the Today app the steps too).
function todaySteps(group, day) {
  const { steps } = group, task = findTask(group.taskId), left = steps.filter(x => !x.done), done = !left.length, key = foldKey(group, day), isOpen = openSteps.has(key), safe = escapeHtml(task.name), who = helperName(appData, task);
  const minutes = displaySetting('showMinutes') ? minutesText((done ? steps : left).reduce((n, x) => n + (x.minutes || 0), 0)) : '', line = `g:${steps.map(x => x.key).join(' ')}`;
  const toggle = `data-action="toggle-steps" data-steps-fold="${escapeHtml(key)}" aria-expanded="${isOpen}"`;
  const canTime = canTimeRow({ done, taskId: task.id }), mins = todayMinutes(minutes, canTime, task.name);
  const open = nameOpens() ? 'data-action="on-week"' : toggle;   // S276
  let html = `<div class="days-task planned days-steps${done ? ' done' : ''}" data-line="${escapeHtml(line)}"><label class="days-steps-box">${doneBox(line, done, `all steps of ${task.name}`)}</label>
    <button type="button" class="days-steps-open" ${open}><span class="days-task-name">${safe}${who ? ` <span class="who-note">${escapeHtml(who)}</span>` : ''}${countText(left.length)}</span>${canTime ? '' : mins}</button>${canTime ? mins : ''}
    <button type="button" class="iconbtn days-task-more" ${toggle} title="Steps" aria-label="Steps of ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>`;
  if (isOpen) html += `<div class="days-steps-list">${steps.some(x => x.actions) ? taskNoteHtml(task, true) : ''}${steps.map(x => todayRow({ ...x, name: stepName(x), notes: '', who: '', actions: false }, day, true) + (x.crossed ? '' : taskNoteHtml(stepOfTask(task, x.partId), true).replace('task-note', 'task-note step-note'))).join('')}</div>`;
  return html + cookRows(group.taskId, rowDate(day), done);
}
const HIDE_DONE_KEY = 'ui:hideDone';   // the Hide checked switch on Today (screen state, not undoable)
// S200: the Hide checked switch, on Today, Pack and Trip prep; `attr` is what its tap is handled by.
const hideCheckedSwitch = (attr, on) => `<label class="hide-checked"><input type="checkbox" class="preference-switch" ${attr}${on ? ' checked' : ''}><span>Hide checked</span></label>`;
/* A day's list in groups: Every day, Planned, what she left out (Not this week, S259), and, when
   Settings > Today > done to the bottom is on, one Completed group at the very bottom. A thin line
   separates the groups. Hide checked hides done tasks wherever they are. */
// D10: Meal Rotation's to-dos for today, as tick rows; a tick goes back to Meal Rotation (her choice 2026-12-18).
function mealItems(today, date = today, handoff = readMealHandoff(), ticks = readMealTicks()) {
  if (!displaySetting('showMealTodos')) return [];   // Settings > Display > Meal to-dos
  return mealTodoItems(handoff, today, ticks, date).map(x => ({ key: `m:${x.id}`, name: x.text, done: x.done, minutes: null, actions: false, planned: false }));
}
function setMealTick(id, done) {
  const cutoff = Date.now() - 14 * 86400000;
  const ticks = readMealTicks().filter(t => t.id !== id && new Date(t.at).getTime() > cutoff);
  ticks.push({ id, done, at: new Date().toISOString() });
  if (!writeMealTicks(ticks)) showAppMessage('That tick could not be saved.');
  renderView(); queueListNote();
}
// O11: prep tasks (tick rows) and busy days, trips and company (plain lines) for one day card.
function calendarItems(date, today) {
  return calendarItemsFor(appData, date, today).map(x => x.prep
    ? { key: `q:${x.event.id}|${x.prep.id}|${x.start}`, name: `${x.prep.name} (${x.event.name})`, done: x.done, minutes: Number(x.prep.minutes) || null, actions: false, planned: false, job: { eventId: x.event.id, start: x.start },
      pack: x.event.kind === 'trip' && typeof isPackPrep === 'function' && isPackPrep(x.prep) ? { eventId: x.event.id, start: x.start } : null }
    : { key: `b:${x.event.id}`, name: x.event.name, busy: true, busyText: busyText(x.event, x.date), eventId: x.event.id, done: false, minutes: null, actions: false, planned: false });
}
// ask: D11's 'running low?' questions (ready HTML, js/restock.js), after the tasks and before Not this week and Completed.
// spread: the 'Spread these out' button, by the Planned tasks heading.
// Prep tasks for a trip or visit come in with the calendar's items but are things to tick, so they lead Planned tasks
// (her yes 2026-12-23); Calendar keeps the trip, visit or busy day itself.
const todayOrder = {};   // each day's sections as last drawn, with the rows Hide checked leaves out: what a drag starts from (S277)
// A row's order key (see dayOrder in js/plan.js) from its line key.
function rowOrderKey(key) {
  if (key.startsWith('e:')) { const e = findEntry(appData, key.slice(2)); return e ? taskOrderKey(e) : key; }
  if (key.startsWith('l:')) { const l = appData.doneLog.find(x => x.id === key.slice(2)); return l ? taskOrderKey(l) : key; }
  if (key.startsWith('p:')) { const [taskId, partId] = key.slice(2).split(':'); return taskOrderKey({ taskId, partId }); }
  return key;
}
const rowOrderKeys = line => line.startsWith('g:') ? line.slice(2).split(' ').map(rowOrderKey) : [rowOrderKey(line)];
/* S277 (her ask 2026-12-30): hold and drag a task to another place in its own section, the same way as on a to-do list
   (js/tasklist.js installListDragging); holding and letting go still opens its edit window. An opened note or steps list moves along. */
function installTodayDragging(root) {
  if (!root || typeof installRowDragging !== 'function') return;
  const units = group => [...group.children].filter(r => r.matches('.days-task')), rest = row => { const out = []; let n = row.nextElementSibling; while (n?.matches('.days-task-open, .days-steps-list')) { out.push(n); n = n.nextElementSibling; } return out; };
  const middle = r => { const last = rest(r).at(-1) || r, top = r.getBoundingClientRect().top; return (top + last.getBoundingClientRect().bottom) / 2; };
  const put = (d, before) => { for (const el of [d.row, ...d.rest]) d.group.insertBefore(el, before); };
  installRowDragging(root, {
    pick: target => {
      const row = target.closest('.days-task[data-line]'); if (!row || target.closest('.iconbtn:not([aria-expanded])')) return null;
      const group = row.parentElement, kind = ['daily', 'planned', 'meal'].find(k => group.classList.contains(`days-${k}`)), more = rest(row);
      return { row, group, kind, rest: more, next: (more.at(-1) || row).nextElementSibling, still: !kind || units(group).length < 2 };
    },
    place: d => {
      const list = units(d.group), from = list.indexOf(d.row); let to = from;
      while (to < list.length - 1 && d.bottom > middle(list[to + 1])) to++;
      if (to === from) while (to > 0 && d.top < middle(list[to - 1])) to--;
      if (to > from) put(d, (rest(list[to]).at(-1) || list[to]).nextElementSibling); else if (to < from) put(d, list[to]);
    },
    drop: d => {
      const day = Number(d.group.closest('[data-day]').dataset.day), shown = units(d.group).map(r => rowOrderKeys(r.dataset.line)), moved = shown[units(d.group).indexOf(d.row)];
      if ((d.rest.at(-1) || d.row).nextElementSibling === d.next) return;   // back where it was
      const all = todayOrder[day][d.kind].map(x => rowOrderKey(x.key)), date = addDays(appData.week.weekStart, day);
      if (!commitChange('Reorder tasks', dr => setDayOrder(dr, date, all, shown, moved, todayString()))) renderView();
    },
    cancel: d => put(d, d.next && d.group.contains(d.next) ? d.next : null),
    hold: d => holdLine(d.row)?.()
  });
}
const TODAY_CLOSED_KEY = 'ui:todayClosed';   // S321: which of 'out' (Not this week) and 'done' are closed on Today (screen state, not undoable)
function toggleTodayFold(button) {
  const kind = button.dataset.fold, card = button.closest('.days-card').dataset.date || '', closed = appStorage.read(TODAY_CLOSED_KEY, []);
  appStorage.write(TODAY_CLOSED_KEY, closed.includes(kind) ? closed.filter(k => k !== kind) : [...closed, kind]); renderView();
  [...document.querySelectorAll(`.days-fold[data-fold="${kind}"]`)].find(b => (b.closest('.days-card').dataset.date || '') === card)?.focus({ preventScroll: true });
}
function dayList(day, daily, planned, meal = [], calendar = [], ask = '', spread = '') {
  const out = planned.filter(x => x.crossed);
  const order = list => inDayOrder(appData, addDays(appData.week.weekStart, day), list, x => rowOrderKey(x.key));   // S277
  planned = order([...calendar.filter(x => !x.busy), ...planned.filter(x => !x.crossed)]); meal = order(meal); todayOrder[day] = { daily, planned, meal };
  calendar = calendar.filter(x => x.busy);
  const hide = appStorage.read(HIDE_DONE_KEY, false), bottom = appData.settings.doneToBottom;
  const keep = list => list.filter(x => !(hide && (x.done || x.crossed)) && !(bottom && x.done));
  const groups = [['calendar', keep(calendar)], ['meal', keep(meal)], ['daily', keep(daily)], ['planned', keep(planned)], ['out', keep(out)], ['done', bottom && !hide ? [...calendar, ...meal, ...daily, ...planned].filter(x => x.done) : []]]
    .filter(([, list]) => list.length);
  if (!groups.length && ask) return ask;
  if (!groups.length) return `<div class="days-group"><span class="days-none">${daily.length || planned.length || meal.length || calendar.length ? 'All done' : 'Nothing planned'}</span></div>`;
  const labels = { calendar: 'Calendar', daily: 'Daily tasks', meal: 'Meal prep', planned: 'Planned tasks', out: notText(out[0]?.next), done: 'Completed tasks' };
  // S321: Not this week and Completed tasks close with the arrow on their heading, and stay that way (both apps, every day).
  const closed = appStorage.read(TODAY_CLOSED_KEY, []);
  // S344: beside Completed tasks, the minutes of the tasks listed there. Daily tasks are in it when they count toward her time (S350, Settings), as on
  // a past day; else '+ daily' says that the ones in the list aren't.
  const foldMinutes = (kind, list) => {
    if (kind !== 'done' || !displaySetting('showMinutes')) return '';
    const sum = l => l.reduce((n, x) => n + (Number(x.minutes) || 0), 0), all = countsDaily(appData), n = sum(all ? list : list.filter(x => !x.daily));
    return n ? ` · ${minutesText(n)}${!all && sum(list) > n ? ' + daily' : ''}` : '';
  };
  const foldHead = (kind, list) => `<button type="button" class="days-fold" data-action="toggle-today-fold" data-fold="${kind}" aria-expanded="${!closed.includes(kind)}"><span><span class="days-group-label">${labels[kind]}</span> <span class="days-fold-count">(${list.length})${foldMinutes(kind, list)}</span></span><span class="days-task-more">${icon(closed.includes(kind) ? 'chevronDown' : 'chevronUp')}</span></button>`;
  const parts = groups.map(([kind, list]) => kind === 'out' || kind === 'done' ? `<div class="days-group days-${kind}">${foldHead(kind, list)}${closed.includes(kind) ? '' : groupSteps(list).map(x => x.steps ? todaySteps(x, day) : todayRow(x, day)).join('')}</div>` : `<div class="days-group days-${kind}${kind === 'planned' ? ` day-tint-${day}` : ''}">${kind === 'planned' && spread ? `<div class="days-group-head"><p class="days-group-label">${labels[kind]}</p>${spread}</div>` : `<p class="days-group-label">${labels[kind]}</p>`}${groupSteps(list).map(x => x.steps ? todaySteps(x, day) : todayRow(x, day)).join('')}</div>`);
  const end = groups.findIndex(([kind]) => kind === 'out' || kind === 'done');
  if (ask) parts.splice(end < 0 ? parts.length : end, 0, ask);
  return parts.join('');
}
// A row on Today opens only for its note and, when it stands for the whole task, its steps to tick.
const stepOfTask = (task, partId) => partId && stepsOf(task).find(p => p.id === partId) || null;
const hasMore = (task, partId = null) => !!task.notes || !!stepOfTask(task, partId)?.notes || (!partId && task.parts.length > 0);
// S349 (her ask 2026-12-31): a done task shows on the day it was done, not the day it was planned for, as on This Week: one done early leaves
// its day, and Today also lists what was done today from another day or with no line. A step done today of a task still open here stays in that task.
function plannedItems(day) {
  const today = todayString(), date = addDays(appData.week.weekStart, day), elsewhere = e => e.done && !e.crossed && e.doneDate && e.doneDate !== date;
  const here = withCrossed(day).filter(e => !elsewhere(e)), has = new Set(here.map(e => e.id)), whole = new Set(here.filter(e => !e.crossed && !e.partId && !e.done).map(e => e.taskId));
  const more = date === today ? doneOnDate(appData, date).filter(e => !has.has(e.id) && !(e.logId && e.partId && whole.has(e.taskId))) : [];
  return [...here, ...more].map(e => e.crossed ? crossedItem(e) : ({ key: entryKey(e), name: entryName(appData, e), done: e.done, minutes: e.done ? entryDoneMinutes(appData, e) : entryMinutes(appData, e), actions: hasMore(entryTask(appData, e), lineStepId(appData, e)), planned: true, taskId: e.taskId, partId: e.partId || null, notes: [stepOfTask(entryTask(appData, e), lineStepId(appData, e))?.notes, entryTask(appData, e).notes].filter(Boolean).join('\n'), spare: isSpare(e), who: helperName(appData, entryTask(appData, e)) }));
}
// Every day tasks as rows, for Today here and in the Today app.
function everyDayItems(today) {
  const did = new Map(dailyDoneOn(appData, today).map(x => [x.taskId, x.minutes]));
  return everyDayTasks(appData, today).filter(everyDayFilter(appData, today)).map(t => ({ t, step: stepToday(t, today) })).map(({ t, step }) => ({ key: `d:${t.id}`, daily: true, name: step ? `${t.name}: ${step.name}` : t.name, done: taskLastDone(t) === today, minutes: did.get(t.id) ?? (step ? partMinutes(t, step) : taskMinutes(t)), actions: hasMore(t, step?.id), taskId: t.id, notes: [step?.notes, t.notes].filter(Boolean).join('\n'), who: helperName(appData, t), planned: false, mealPrep: isMealPrepTask(t) }));
}
let comingDay = null;       // the day open below the Coming up squares (none each time the app opens, her yes 2026-12-23)
let comingHeight = 0;       // room kept below the squares so they stay put when a shorter day opens or the day closes
// A day's square: its colour, a small dot when it holds tasks (or meal to-dos) and a small calendar for a trip, company or busy day.
// Each mark has its own spot, kept empty when it isn't there, so neither ever shifts (her ask 2026-12-23).
function comingSquare({ date, items, meals, cal }, hideDone, tomorrow) {
  const tasks = [...items, ...meals, ...cal.filter(x => !x.busy)].filter(x => !x.crossed && !(hideDone && x.done)).length, plans = cal.some(x => x.busy), open = date === comingDay;
  const says = [date === tomorrow ? 'Tomorrow' : parseDate(date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), tasks && (tasks === 1 ? '1 task' : `${tasks} tasks`), plans && cal.filter(x => x.busy).map(x => x.name).join(', '), !tasks && !plans && 'nothing planned'].filter(Boolean).join(', ');
  return `<button type="button" class="coming-square day-chip-${weekdayOf(date)}" data-action="coming-day" data-date="${date}" aria-expanded="${open}" aria-label="${escapeHtml(says)}"><span>${SHORT_DAYS[weekdayOf(date)]}</span><b>${parseDate(date).getDate()}</b>
    <span class="coming-marks"><span class="coming-spot">${tasks ? '<i class="coming-dot"></i>' : ''}</span><span class="coming-spot coming-spot-plan">${plans ? icon('week') : ''}</span></span></button>`;
}
// Only as much room as the scroll position needs, so nothing is left over at the top of the page.
function keepComingRoom() {
  const room = document.querySelector('.coming-day'), below = document.documentElement.scrollHeight - innerHeight - scrollY;
  comingHeight = scrollY > 0 && room ? Math.max(0, Math.ceil(room.offsetHeight - below)) : 0;
}
function openComingDay(date) {
  keepComingRoom();
  comingDay = comingDay === date ? null : date; openEntry = null; renderView();
  document.querySelector(`.coming-square[data-date="${date}"]`)?.focus({ preventScroll: true });
  if (comingDay) showComingDay();
}
// Opening a day scrolls down until Coming up is at the top of the screen, so the day shows and the squares stay in reach (S216).
// Never up. A short day gets room below it, kept in comingHeight so a tick doesn't make the page jump.
function showComingDay() {
  const day = document.querySelector('.coming-day'), by = document.querySelector('.coming-title').getBoundingClientRect().top - testBannerHeight() - 12;
  if (by <= 0) return;
  const spare = () => Math.floor(document.documentElement.scrollHeight - innerHeight - scrollY - by);
  if (spare() < 0) {   // measured with too much room, as a page shorter than the screen doesn't tell its own height
    const tall = Math.ceil(day.offsetHeight + innerHeight + by); day.style.minHeight = `${tall}px`;
    comingHeight = tall - spare(); day.style.minHeight = `${comingHeight}px`;
  }
  window.scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function renderToday(main) {
  refreshWeek();
  if (main.dataset.view !== 'today') { comingHeight = 0; openSteps.clear(); }   // coming from another page
  const hidden = appStorage.read(HIDE_DONE_KEY, false);
  const hideSwitch = hideCheckedSwitch('data-action="show-done"', hidden);
  const head = `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">Today</h2>${appData.week && !needsWelcome() ? hideSwitch : ''}</div>`
    + (appData.week && !needsWelcome() ? `<button type="button" class="pocket-btn" data-action="pocket">${icon('resume')}<span>I have a few minutes</span></button>` : '');
  if (needsWelcome()) { main.innerHTML = head + `<p class="view-subtitle">${escapeHtml(todayHeading())}</p>` + welcomeCard(); return; }
  if (!appData.week) { main.innerHTML = head + '<p class="empty-note">Nothing planned yet.</p>'; return; }
  const today = todayString(), todayIdx = todayIndex(today);
  const everyDay = everyDayItems(today);
  const dailyItems = everyDay.filter(x => !x.mealPrep), prepItems = everyDay.filter(x => x.mealPrep);
  // O10: always 7 days, rolling (her ask 2026-12-18, like Meal Rotation's Menu). Since 2026-12-23 (her go: Today is only about
  // today) everything after today is under Coming up: a square for each day, always showing (her yes 2026-12-23 7:07 PM), one opens at a time. Days in next week show the preview plan (js/plan.js previewNextWeek).
  let preview;
  const handoff = readMealHandoff(), ticks = readMealTicks(), meals = date => mealItems(today, date, handoff, ticks);
  const itemsFor = date => {
    const day = daysBetween(appData.week.weekStart, date);
    if (day <= 6) return plannedItems(day);
    preview = preview === undefined ? previewNextWeek(appData, today) : preview;
    return withCrossed(day - 7, preview).map(e => e.crossed ? crossedItem(e, true) : ({ key: `p:${e.taskId}:${e.partId || ''}:${date}`, name: entryName(appData, e), done: false, minutes: entryMinutes(appData, e), actions: false, planned: true, taskId: e.taskId, partId: e.partId || null, spare: isSpare(e), who: helperName(appData, entryTask(appData, e)) }));
  };
  const nextWeek = date => daysBetween(appData.week.weekStart, date) > 6;
  let html = `<section class="days-card days-open" data-day="${todayIdx}">${dayHead(today, today, handoff)}${dayList(todayIdx, dailyItems, [...cookAskItems(today), ...itemsFor(today)], [...prepItems, ...meals(today)], calendarItems(today, today), restockAskHtml(today), canSpread(appData, today) ? '<button type="button" class="week-nudge spread-btn" data-action="spread">Spread these out</button>' : '')}</section>`;
  const tomorrow = addDays(today, 1);
  html += '<h3 class="view-page-title coming-title">Coming up</h3>';
  // One square per day, never moving; the tapped day opens below them, one at a time (her yes 2026-12-23).
  const days = [1, 2, 3, 4, 5, 6].map(k => addDays(today, k)).map(date => ({ date, items: itemsFor(date), meals: meals(date), cal: calendarItems(date, today) }));
  if (!days.some(x => x.date === comingDay)) comingDay = null;
  html += `<div class="coming-grid" role="group" aria-label="Days coming up">${days.map(x => comingSquare(x, hidden, tomorrow)).join('')}</div><div class="coming-day"${comingHeight ? ` style="min-height:${comingHeight}px"` : ''}>`;
  const shown = days.find(x => x.date === comingDay);
  if (shown) {
    const { date } = shown, day = daysBetween(appData.week.weekStart, date);
    html += `<section class="days-card days-open" data-day="${day}" data-date="${date}">${dayHead(date, today, handoff, nextWeek(date))}${dayNudges(date)}${dayList(day, [], shown.items, shown.meals, shown.cal)}${fillLine(day, today)}</section>`;
  }
  html += '</div>';
  main.innerHTML = head + (html.includes('data-action="on-week"') ? todayTip(html.includes('data-action="timer"')) : '') + `${warnCards()}<div class="days-view">${html}</div>`;   // warnCards: js/weather.js
  installTodayDragging(main.querySelector('.days-view'));
  dismissibleTip(main, main.querySelector('[data-today-tip]'), 'today-taps'); main.querySelector('.tip-restore')?.remove();
}

/* ---------- changes ---------- */
// Marks a task or step done today; returns the done-log id. Used inside commitChange.
// turn: the date of the turn it was done for; kept only for one of next week's, so next week doesn't plan it again (S142).
// step: for a task whose steps take turns (S340), the step it was; else the next one.
function markDone(d, taskId, partId, everyDay, today, late = false, turn = null, step = null) {
  const task = d.tasks.find(t => t.id === taskId), own = takesTurns(task) ? task.turnSteps.find(p => p.id === (step || partId)) || nextSteps(task)[0] : null; if (own) partId = null;
  const part = partId && task.parts.find(p => p.id === partId), target = part || task;
  // A task with steps done as a whole (a one-time task's line, an Every day task) marks every step.
  const steps = part ? [] : task.parts, prevParts = steps.length ? Object.fromEntries(steps.map(p => [p.id, p.lastDone])) : null;
  const stepsLeft = steps.filter(p => !stepIsDone(task, p, today));   // steps ticked before (S187) have their minutes in their own logs
  const log = touch({ id: newId(), taskId, partId: partId || null, date: today, minutes: part || own ? partMinutes(task, part || own) : stepsLeft.length && stepsLeft.length < steps.length ? stepsLeft.reduce((n, p) => n + partMinutes(task, p), 0) : taskMinutes(task), everyDay, prevLastDone: target.lastDone, ...(taskHelper(d, task) ? { who: task.who } : {}), ...(late ? { late: true } : {}), ...(turn && d.week && turn > addDays(d.week.weekStart, 6) ? { forDate: turn } : {}), ...(prevParts ? { prevParts } : {}), ...(own ? { turnStep: own.id, stepPrev: own.lastDone } : {}), ...(own && task.nextStep === own.id ? { nextWas: own.id } : {}) });
  // A backdated done never makes the last-done date older.
  if (!target.lastDone || today >= target.lastDone) { target.lastDone = today; touch(target); if (part) touch(task); }
  steps.forEach(p => { if (!p.lastDone || today >= p.lastDone) { p.lastDone = today; touch(p); } });
  if (own) { if (!own.lastDone || today >= own.lastDone) touch(own).lastDone = today; if (task.nextStep === own.id) delete task.nextStep; }
  closeCook(task, log, today);   // js/cook.js
  d.doneLog.push(log); trimDoneLog(d);   // js/restock.js
  return log.id;
}
// Takes a done mark back: the task or step gets its earlier last-done date again.
function markUndone(d, logId) {
  const log = d.doneLog.find(l => l.id === logId); if (!log) return;
  const task = d.tasks.find(t => t.id === log.taskId), part = task && log.partId && task.parts.find(p => p.id === log.partId), target = part || task;
  reopenCook(task, log);   // js/cook.js
  if (log.turnStep && takesTurns(task)) {   // S340: that step has its earlier date again, and its turn
    const p = task.turnSteps.find(x => x.id === log.turnStep), others = d.doneLog.filter(l => l !== log && l.taskId === log.taskId && l.turnStep === log.turnStep);
    others.forEach(l => { if (l.stepPrev === log.date) touch(l).stepPrev = log.stepPrev ?? null; });
    if (p?.lastDone === log.date && !others.some(l => l.date === log.date)) touch(p).lastDone = log.stepPrev ?? null;
    if (p && log.nextWas && !task.nextStep) task.nextStep = log.nextWas;
    touch(task);
  }
  // Done twice that day: the other done still counts, and takes over the date from before (S153).
  const twin = d.doneLog.filter(l => l !== log && l.taskId === log.taskId && (l.partId || null) === (log.partId || null) && l.date === log.date);
  if (twin.length) {
    const heir = twin.find(l => l.prevLastDone === log.date);
    if (heir && log.prevLastDone !== log.date) { heir.prevLastDone = log.prevLastDone; if (log.prevParts) heir.prevParts = log.prevParts; touch(heir); }
    d.doneLog = d.doneLog.filter(l => l !== log); return;
  }
  if (target && target.lastDone === log.date) { target.lastDone = log.prevLastDone; touch(target); touch(task); }
  if (task && log.prevParts) stepsOf(task).forEach(p => { if (p.id in log.prevParts && p.lastDone === log.date) { p.lastDone = log.prevParts[p.id]; touch(p); } });
  d.doneLog = d.doneLog.filter(l => l.id !== logId);
}

/* All the steps of a grouped line at once (S199), one Undo step. keys: its lines ('e:' on this week, 'p:' next week's
   preview, 'l:' a done mark with no line). */
function stepsAct(action, keys) {
  const today = todayString(), ids = keys.map(k => k.slice(2)), ahead = keys[0][0] === 'p', task = findTask(lineTaskId(keys[0])); if (!task) return;
  if (action === 'timer') { startStepsTimer(keys); return; }   // js/timer.js
  const [, , shown] = ahead ? ids[0].split(':') : [], parts = ahead && ids.map(x => x.split(':')[1] || null);
  const tick = (d, date) => { let n = 0; keys.forEach((k, i) => {
    if (ahead) { markAhead(d, task.id, parts[i], shown, date); n++; return; }
    const e = k[0] === 'e' && findEntry(d, ids[i]); if (!e || e.done) return;
    e.doneLogId = markDone(d, e.taskId, e.partId, false, date, e.late, e.forDate); e.done = true; e.doneDate = date; touch(e); n++; }); return n; };
  if (action === 'done') commitChange('Done', d => { tick(d, today); });
  else if (action === 'not-done') commitChange('Not done', d => { keys.forEach((k, i) => {
    if (k[0] === 'l') { markUndone(d, ids[i]); return; }
    const e = findEntry(d, ids[i]); if (e?.done) { markUndone(d, e.doneLogId); reopenEntry(d, e); } }); });
  else if (action === 'skip') { if (ahead) commitChange('Not next week', d => skipPreview(d, task.id, parts, shown, today)); else commitChange('Not this week', d => ids.forEach(id => skipEntry(d, id))); }
  else if (action === 'change') { if (ahead) openChangeNext(task.id, parts, shown); else openChangeTask(ids); }
  else if (action === 'move') { if (ahead) previewsMove(task.id, parts, shown); else entriesMove(ids); }
}
// The task a line on Today or This Week belongs to, by its key.
// [task id, step id] of one step's line.
function lineStep(key) {
  const kind = key.slice(0, 1), id = key.slice(2), x = kind === 'l' ? appData.doneLog.find(l => l.id === id) : kind === 'e' ? findEntry(appData, id) : { taskId: id.split(':')[0], partId: id.split(':')[1] };
  return [x?.taskId, x?.partId || null];
}
// The step a button is for: a row of a Steps bar, a note icon that says so, or a step's line under its task. null = the task.
function stepOf(el, line) {
  const own = el.closest('[data-step]'), box = own?.closest('[data-steps-task]');
  return own ? [box ? box.dataset.stepsTask : lineTaskId(line), own.dataset.step] : el.closest('.steps-list') ? lineStep(line) : null;
}
function lineTaskId(key) {
  const kind = key.slice(0, 1), id = key.slice(2);
  if (kind === 'g') return lineTaskId(id.split(' ')[0]);
  if (kind === 'x') return findEntry(appData, id.split(' ')[0])?.taskId;
  return kind === 'l' ? appData.doneLog.find(l => l.id === id)?.taskId : kind === 'e' ? findEntry(appData, id)?.taskId : id.split(':')[0];
}

function findEntry(d, id) { return d.week?.entries.find(e => e.id === id); }

function entryDone(id) {
  const name = entryName(appData, findEntry(appData, id)), today = todayString();
  openEntry = null;
  commitChange('Done', d => { const e = findEntry(d, id); e.doneLogId = markDone(d, e.taskId, e.partId, false, today, e.late, e.forDate, entryStep(d, e)?.id); e.done = true; e.doneDate = today; touch(e); });
}
// O10: ticking a task from next week's preview does it today: it joins today's list as done.
// date: the day it was planned for, so that turn isn't planned again (every kind of task since S152).
function previewDone(taskId, partId, date) {
  if (findTask(taskId)) return commitChange('Done', d => { markAhead(d, taskId, partId || null, date, todayString()); });
}
// Marks next week's turn on `date` done today, with a done line on today; returns the done-log id. Used inside commitChange.
function markAhead(d, taskId, partId, date, today) {
  ensureWeek(d, today);
  // A line moved to that day stands for its own turn (forDate) and is settled by this tick.
  const mine = e => e.taskId === taskId && (e.partId || null) === partId, next = date && previewNextWeek(d, today);
  const line = next && next.entries.find(e => mine(e) && !e.skipped && addDays(next.weekStart, e.day) === date), moved = d.week.entries.filter(e => mine(e) && e.moveTo && e.moveTo === date);
  const logId = markDone(d, taskId, partId, false, today, !!line?.late, null, line?.step), ahead = date ? { forDate: line?.forDate || date, ...(line?.spare ? { spare: true } : {}) } : {};
  Object.assign(d.doneLog.find(l => l.id === logId), ahead);
  moved.forEach(e => { touch(e).doneBy = logId; });
  d.week.entries.push(newEntry({ ...ahead, ahead: true, taskId, partId, day: dayIndex(today, firstWeekday(d)), done: true, doneDate: today, doneLogId: logId }));
  return logId;
}
// S184: a done mark with no line on the week (Done today on Tasks).
/* The last done date changed by hand (S254): when it moves back or is cleared, the done mark of this week goes along, so Completed
   and the day's count agree with it. A later date leaves the mark: it was done that day too. partId null: the task as a whole. */
function moveDoneMarks(d, taskId, partId, from, to) {
  if (!from || !d.week || from < d.week.weekStart || (to && to >= from)) return;
  const turns = takesTurns(d.tasks.find(t => t.id === taskId));   // S340: partId is then the step whose turn it was
  for (const log of d.doneLog.filter(l => l.taskId === taskId && (turns ? l.turnStep || null : l.partId || null) === partId && l.date === from)) {
    const line = d.week.entries.find(e => e.doneLogId === log.id);
    if (to) { touch(log).date = to; if (line) touch(line).doneDate = to; }
    else { markUndone(d, log.id); if (line) reopenEntry(d, line); }
  }
}
/* She did it a day or more ago and forgot to tick it (Done earlier on Today until S258): a later last done date, up to 6 days back,
   also finishes the task's line that waits on today. A line planned for a later day stays. Used inside commitChange. */
function settleEarlier(d, task, partId, from, to, today) {
  if (!d.week || !to || (from && to <= from) || to < addDays(today, -6)) return;
  const step = takesTurns(task) ? partId : null; if (step) partId = null;   // S340
  const waits = e => e.taskId === task.id && !e.done && !e.skipped && e.day <= dayIndex(today, firstWeekday(d));
  const own = d.week.entries.find(e => waits(e) && (e.partId || null) === partId), whole = !own && partId && d.week.entries.find(e => waits(e) && !e.partId);
  if (!own && !whole) return;
  const logId = markDone(d, task.id, partId, false, to, (own || whole).late, own?.forDate, step), line = own || (task.parts.every(p => stepIsDone(task, p, to)) ? whole : null);
  if (line) touch(Object.assign(line, { done: true, doneDate: to, doneLogId: logId }));
}
function logNotDone(id) { openEntry = null; commitChange('Not done', d => markUndone(d, id)); }
function entryNotDone(id) {
  openEntry = null;
  commitChange('Not done', d => { const e = findEntry(d, id); markUndone(d, e.doneLogId); reopenEntry(d, e); });
}
// A done line is open again. Used inside commitChange, after its done mark was taken back.
function reopenEntry(d, e) {
  // It was under Not this week when she checked it on a past day: it is left out again, as it was.
  if (e.wasOut) { const was = e.wasOut; for (const k in e) delete e[k]; touch(Object.assign(e, was)); return; }
  const task = d.tasks.find(t => t.id === e.taskId);
  // Ticked from Coming up: it goes back to its own day there. An Every day task has no line on the week's plan,
  // and a re-plan may already have put the same task on that day.
  const twin = d.week.entries.some(x => x !== e && x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && x.day === e.day && !x.done && !x.skipped);
  if (e.ahead || twin || (task && isRepeating(task) && isEveryDayTask(task))) { d.week.entries = d.week.entries.filter(x => x !== e); if (task && (!isRepeating(task) || (mustDo(task) && !d.week.entries.some(x => x.taskId === e.taskId && (x.partId || null) === (e.partId || null))))) placeResumed(d, task, todayString()); return; }
  Object.assign(e, { done: false, doneDate: null, doneLogId: null }); touch(e);
}
/* ---------- the Steps box on an opened card (S187, her ask 2026-12-28) ----------
   Each step of a split task is ticked by itself, planned or not. On Tasks, and on lines that stand for the whole task
   (one-time and Every day tasks); a repeating task's steps have their own lines on Today and This Week. */
// add: with the + for more steps, and then also shown for a task without any (S262, her ask 2026-12-30); not on Today, nor on a finished line.
const addStepsButton = task => `<button type="button" class="iconbtn links-add" data-action="add-steps" data-steps-for="${escapeHtml(task.id)}" title="Add or change steps" aria-label="Add or change steps of ${escapeHtml(task.name)}">${icon('plus')}</button>`;
// After steps were added the card is open with its steps showing: the task's line on that day may have become several.
function showStepsAdded(taskId, day) {
  if (document.getElementById('view').dataset.view !== 'week') { renderView(); return; }   // on Tasks (S265)
  const mine = root => [...root.querySelectorAll('.plan-task[data-line]:not(.steps-list .plan-task):not(.done):not(.crossed)')].filter(r => lineTaskId(r.dataset.line) === taskId);
  const row = [...document.querySelectorAll('.day-tasks')].filter(x => Number(x.closest('[data-day]')?.dataset.day) === day).flatMap(mine)[0] || mine(document)[0]; if (!row) return;
  const fold = row.querySelector('[data-steps-fold]')?.dataset.stepsFold, key = fold || row.dataset.line;
  if (fold) { openSteps.add(fold); openEntry = null; } else openEntry = key;
  renderView();
}
// card: the line's key, or 't:id' for a card on Tasks.
let openStepRow = null;   // the step of a Steps bar showing its options (S298): 'task|step'
function stepsBox(task, card, add = false) {
  const steps = task && stepsOf(task), turns = takesTurns(task), next = turns && nextSteps(task)[0]; if (!task || !(add || steps.length)) return '';
  const today = todayString(), allDone = steps.every(p => stepIsDone(task, p, today));   // the check says which steps are done; with all of them done it says nothing (S346)
  return `<div class="links-box steps-box" data-steps-task="${escapeHtml(task.id)}">${boxHead('Steps', steps.length, add ? addStepsButton(task) : '')}${steps.map(p => {
    const done = stepIsDone(task, p, today), upNext = p === next, when = !p.lastDone ? 'Not done yet' : p.lastDone === today ? 'Done today' : `Last done ${friendlyDate(p.lastDone, parseDate(today))}`;
    const name = escapeHtml(p.name), id = escapeHtml(p.id);
    // On a card there is no box (S302): the name opens the step's options (S298), Done among them, and a done step has a green check in front, as a task there.
    const key = `${task.id}|${p.id}`, isOpen = openStepRow === key, toggle = `data-action="toggle-step" aria-expanded="${isOpen}"`;
    const actions = [['edit-step', 'edit', 'Edit step'], ...(task.paused ? [] : done ? [['not-done', 'undo', 'Not done']] : [['done', 'check', 'Done'], ...(turns && !upNext ? [['next-step', 'doNext', 'Do next']] : []), ...(card.startsWith('t:') ? [] : [TIMER_ACTION])])];   // no timer on Tasks, as on the task there (S324)
    return `<div class="step-row${done ? ' done' : ''}${isOpen ? ' open' : ''}" data-step="${id}"><div class="link-row-head step-head">${withNoteMark(`<button type="button" class="link-row-toggle step-name" ${toggle}><span class="link-row-arrow">${icon(isOpen ? 'chevronDown' : 'chevronRight')}</span><span class="link-row-text"><span class="link-row-name">${done && !allDone ? `<span class="plan-task-check" aria-label="Done">${icon('check')}</span>` : ''}${name}</span></span></button>`, task, p, true)}${metaRow(toggle, displaySetting('showMinutes') ? partMinutes(task, p) : 0, ...(upNext ? [{ html: '<b class="step-next">Up next</b>' }] : []), when)}</div></div>${isOpen ? `<div class="task-actions step-row-actions" data-step="${id}">${actionButtons(actions)}</div>` : ''}`;
  }).join('')}</div>`;
}
// The step that goes next, picked by hand; after it the others follow as usual.
function doNext(taskId, stepId) { commitChange('Do next', d => { Object.assign(touch(d.tasks.find(t => t.id === taskId)), { nextStep: stepId, turnFrom: stepId }); }); }
// Ticks or unticks one step. Used inside commitChange.
function setStepDone(d, taskId, partId, on, today) {
  const t = d.tasks.find(x => x.id === taskId), p = t && stepsOf(t).find(x => x.id === partId); if (!p || stepIsDone(t, p, today) === on) return;
  const lines = () => (d.week?.entries || []).filter(e => e.taskId === taskId), daily = isEveryDayTask(t);
  // S340: a step done, also out of turn, is that turn of the task; the others keep their order.
  if (takesTurns(t)) {
    if (on) {
      const e = lines().filter(e => !e.done && !e.skipped).sort((a, b) => a.day - b.day)[0], logId = markDone(d, taskId, null, daily, today, e?.late, e?.forDate, partId);
      if (e) touch(Object.assign(e, { done: true, doneDate: today, doneLogId: logId })); return;
    }
    while (stepIsDone(t, p, today)) {
      const log = d.doneLog.findLast(l => l.taskId === taskId && l.turnStep === partId && l.date === today);
      if (!log) { touch(p).lastDone = null; touch(t).lastDone = turnsLastDone(t); break; }   // a date typed under Last done
      const line = lines().find(e => e.doneLogId === log.id); markUndone(d, log.id); if (line) reopenEntry(d, line);
    }
    return;
  }
  if (on) {
    const open = lines().filter(e => !e.done && !e.skipped).sort((a, b) => a.day - b.day), own = open.find(e => e.partId === partId), whole = open.find(e => !e.partId);
    const logId = markDone(d, taskId, partId, daily, today, (own || whole)?.late, own?.forDate);
    // The last step finishes a line that stands for the whole task.
    const e = own || (t.parts.every(x => stepIsDone(t, x, today)) ? whole : null);
    if (e) touch(Object.assign(e, { done: true, doneDate: today, doneLogId: logId }));
    return;
  }
  while (stepIsDone(t, p, today)) {
    const log = [...d.doneLog].reverse().find(l => l.taskId === taskId && l.date === p.lastDone && (l.partId ? l.partId === partId : l.prevParts));
    if (!log) { touch(p).lastDone = null; touch(t); break; }   // a date typed under Last done
    // Done as a whole: the other steps stay done, each with its own mark.
    const line = lines().find(e => e.doneLogId === log.id), were = t.parts.filter(x => x !== p && x.lastDone === log.date);
    markUndone(d, log.id); if (line) reopenEntry(d, line);
    for (const x of were) if (x.lastDone !== log.date) markDone(d, taskId, x.id, daily, log.date);
  }
  lines().filter(e => !e.partId && e.done).forEach(e => reopenEntry(d, e));
}
function handleStepsChange(event) {
  const box = event.target.closest('[data-step-tick]'); if (!box) return false;
  tickStep(box.closest('[data-steps-task]').dataset.stepsTask, box.dataset.stepTick, box.checked); return true;
}
function tickStep(taskId, stepId, on) {
  const today = todayString();
  if (on && findTask(taskId)?.parts.every(p => p.id === stepId || stepIsDone(findTask(taskId), p, today))) openEntry = null;   // the whole line is done, so it closes like any other
  if (!commitChange(on ? 'Done' : 'Not done', d => setStepDone(d, taskId, stepId, on, today))) renderView();
}
function everyDayDone(taskId) {
  const task = findTask(taskId), today = todayString();
  commitChange('Done', d => { markDone(d, taskId, null, true, today); });
}
function everyDayNotDone(taskId) {
  const today = todayString(), logs = appData.doneLog.filter(l => l.taskId === taskId && l.everyDay && l.date === today).reverse();   // steps ticked one by one have a log each
  openEntry = null;
  if (logs.length) commitChange('Not done', d => logs.forEach(l => markUndone(d, l.id)));
}
// Not this week: the line stays on its day crossed out (S237), with the tasks strictly linked to it (mop with sweep, O9); leaving out a linked task leaves the main one.
function skipEntry(d, id) { leaveOut(d, id, todayString(), true); }
function entrySkip(id) { if (commitChange('Not this week', d => skipEntry(d, id))) { openEntry = null; renderView(); } }
function restoreCrossed(ids) { openEntry = null; if (!commitChange('Restore task', d => restoreLines(d, ids, todayString()))) renderView(); }
// A day's lines with the crossed-out ones in their places; several steps of one task are one row: { crossed: true, ids, taskId, partId }.
// next: next week's preview, for its days (0 to 6, S244).
function withCrossed(day, next = null) {
  const out = [], byTask = new Map();
  let lines = appData.week.entries;
  if (next) {
    lines = dayEntries({ ...appData, week: next }, day);
    droppedNext(appData, next).filter(e => e.moveTo === addDays(next.weekStart, day)).sort((a, b) => (a.at ?? 99) - (b.at ?? 99)).forEach(e => lines.splice(e.at ?? 99, 0, e));
  }
  for (const e of lines) {
    if (!entryTask(appData, e) || (!next && (e.day !== day || e.drop))) continue;
    if (!e.skipped) { out.push(e.crossed ? { ...e, crossed: false } : e); continue; }   // an old mark left on a line that is back (S307)
    if (!next && !isCrossed(appData, e)) continue;
    const row = byTask.get(e.taskId); if (row) { row.ids.push(e.id); row.minutes += entryMinutes(appData, e); if (row.partId !== (e.partId || null)) row.partId = null; continue; }
    const made = { crossed: true, ids: [e.id], taskId: e.taskId, partId: e.partId || null, minutes: entryMinutes(appData, e) }; byTask.set(e.taskId, made); out.push(made);
  }
  return out;
}
const crossedItem = (e, next = false) => ({ key: crossedKey(e), name: entryName(appData, e), crossed: true, next, planned: true, taskId: e.taskId, partId: e.partId });   // on Today and Coming up
const crossedKey = row => `x:${row.ids.join(' ')}`;
const notText = next => next ? 'Not next week' : 'Not this week';
// Under its day's Not this week line, whose name says why it is gray (S260).
function crossedLine(row) {
  const key = crossedKey(row), isOpen = openEntry === key, safe = escapeHtml(entryName(appData, row)), task = entryTask(appData, row), steps = row.ids.length > 1;
  // The same line as in Completed (S286); steps left out together count as one, like stepsLine.
  const meta = metaRow(LINE_TOGGLE, row.minutes, steps ? `${row.ids.length} steps` : '', helperName(appData, task), steps ? lastDoneLink(taskLastDone(task), task.name) : entryLastDone(row, task));
  return `<div class="plan-task crossed${isOpen ? ' open' : ''}" data-line="${escapeHtml(key)}"><div class="plan-task-line"><div class="plan-task-text">${withNoteMark(`<button type="button" class="plan-task-name" data-action="toggle-line" aria-expanded="${isOpen}">
    <span class="plan-task-title">${safe}</span></button>`, task, stepOfTask(task, row.partId))}
    ${meta}</div>
    <button type="button" class="iconbtn plan-task-toggle" data-action="toggle-line" aria-expanded="${isOpen}" title="Task actions" aria-label="Task actions for ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>
    ${isOpen ? `<div class="task-actions plan-task-actions">${actionButtons([['restore-task', 'restoreTask', 'Restore task'], ['edit-entry', 'edit', 'Edit task']])}</div>` : ''}</div>`;
}
// Done and Not next week on Next week (S185); line as in previewMove. The Undo arrow takes it back.
function previewFinish(line) {
  const [taskId, partId, date] = line.split(':');
  openEntry = null; previewDone(taskId, partId, date);
}
function previewSkip(line) {
  const [taskId, partId, date] = line.split(':');
  openEntry = null; commitChange('Not next week', d => skipPreview(d, taskId, partId || null, date, todayString()));
}
/* The day list of Schedule and Reschedule: today and the next six days, then Pick a date for any later day (her ask
   2026-12-27; it used to stop at the end of the week). A date further off that is already set shows as its own row. */
function longDateText(date) { const d = parseDate(date), y = date.slice(0, 4); return `${WEEKDAYS[weekdayOf(date)]}, ${MONTHS[d.getMonth()]} ${d.getDate()}${y !== todayString().slice(0, 4) && date > addDays(todayString(), 300) ? `, ${y}` : ''}`; }
// A weekday in a list of days to pick: its name on a pill in its color, as in Meal Rotation's Schedule window (.schedule-day-pill; S263). The comma is only for screen readers.
const weekdayPill = (wd, comma = '') => `<b class="weekday-pill day-${wd}">${WEEKDAYS[wd]}${comma && `<i class="sr-only">${comma}</i>`}</b>`;
const dayRowHtml = (date, more = '') => `${weekdayPill(weekdayOf(date), ', ')}<span class="day-row-date">${longDateText(date).replace(/^\w+, /, '')}${date === todayString() ? ' (today)' : ''}${escapeHtml(more)}</span>`;
// Unlike other choice lists it has a check (her ask 2026-12-28, S210), and Pick a date comes back here with the date as its own row.
// always(date): what Always would change (alwaysRule in js/plan.js), only passed on when there is something to change for good. onPick(date, rule): rule is null for Just this once.
// once: the line under Just this once, when there are no other days to speak of.
// The first row, Soon, is in every Schedule and Reschedule window (S367): the app finds the day; Always has no say in it. withSoon off: Spread these out, where the app has a day for each task already.
function pickDay(title, value, onPick, always = null, once = 'Its other days stay the same.', withSoon = true) {
  const today = todayString(), dates = [0, 1, 2, 3, 4, 5, 6].map(k => addDays(today, k)); let at = value && value >= today ? value : null, forever = false;
  const dialog = openFormDialog({
    title, saveLabel: 'Save day',
    build: body => {
      const draw = () => {
        const rows = at && at !== 'soon' && !dates.includes(at) ? [...dates, at] : dates, rule = forever && at && always(at), forGood = always && at !== 'soon';
        body.innerHTML = `<div class="choice-list" role="radiogroup" aria-label="${escapeHtml(title)}">${withSoon ? `<label class="choice-option"><input type="radio" name="choice" value="soon"${at === 'soon' ? ' checked' : ''}><span>${SOON}</span></label>` : ''}${rows.map(d => `<label class="choice-option"><input type="radio" name="choice" value="${d}"${d === at ? ' checked' : ''}>${dayRowHtml(d)}</label>`).join('')}
          <button type="button" class="choice-option choice-more" data-pick-date>${icon('week')}<span>Pick a date</span></button></div>
          ${forGood ? `<div class="radio-picks two-up day-repeat" role="group" aria-label="How often">${[['', 'Just this once'], ['1', 'Always']].map(([k, t]) => `<button type="button" class="radio-pick" data-always="${k}" aria-pressed="${forever === !!k}">${t}</button>`).join('')}</div>
          <p class="field-hint always-text" role="status">${escapeHtml(rule ? rule.error || `From now on: ${rule.text}.` : forever ? '' : once)}</p>` : ''}`;
      };
      body.addEventListener('change', e => { if (e.target.name === 'choice') { at = e.target.value; if (at === 'soon') forever = false; dialog.showError(''); if (always) { draw(); body.querySelector('input[name=choice]:checked').focus({ preventScroll: true }); } } });
      body.addEventListener('click', e => {
        const b = e.target.closest('[data-always]'); if (b) { forever = !!b.dataset.always; dialog.showError(''); draw(); body.querySelector(`[data-always="${b.dataset.always}"]`).focus({ preventScroll: true }); return; }
        if (e.target.closest('[data-pick-date]')) openDatePicker(at && at !== 'soon' ? at : today, date => { at = date; dialog.showError(''); draw(); }, today);
      });
      draw();
    },
    onSave: () => {
      if (!at) throw Error('Pick a day.');
      const rule = forever ? always(at) : null; if (rule?.error) throw Error(rule.error);
      return at === 'soon' ? onPick(null, null, true) : onPick(at, rule, false);
    }
  });
  return dialog;
}
// Whether Always has something to change for this turn; then the function pickDay asks. lines: the plan the turn is in, day: its place there.
function alwaysFor(task, was, lines, parts, day) { return alwaysRule(appData, task, was, was) && movesWhole(task, lines, parts, day) ? date => alwaysRule(appData, task, was, date) : null; }
// Saves a pick: move(d) puts this turn on the date, and with Always the task itself changes too, in one Undo step. No message: the
// task shows on its new day, and the Undo arrow takes it back (her ask 2026-12-28, S210).
function saveMove(taskId, from, was, parts, date, rule, move) {
  const today = todayString(), task = findTask(taskId);
  if (date === from && !(rule && Object.keys(rule.set).some(k => JSON.stringify(rule.set[k]) !== JSON.stringify(task[k])))) return true;   // nothing changed
  return commitChange(rule ? 'Change its day' : 'Move task', d => { if (date !== from) move(d); if (rule) rescheduleAlways(d, taskId, rule, was, parts, date, today); });
}
// Soon in a Reschedule window (S367): the app finds the day (moveTurnSoon in js/plan.js).
function saveSoon(taskId, turn) { return commitChange('Move task', d => { moveTurnSoon(d, taskId, turn, todayString()); }); }
function entryMove(id) { entriesMove([id]); }
function entriesMove(ids) {
  const today = todayString(), lines = ids.map(id => findEntry(appData, id)), entry = lines[0], task = findTask(entry.taskId), parts = lines.map(e => e.partId || null);
  const from = addDays(appData.week.weekStart, entry.day), was = turnDate(task, entry, from);
  pickDay('Reschedule to', from, (date, rule, soon) => {
    openEntry = null; if (soon) return saveSoon(task.id, { ids, soon: [], parts, date: from });
    // Tasks strictly linked to this one move with it, keeping their gap in days (O9).
    return saveMove(task.id, from, was, parts, date, rule, d => { ids.forEach(id => rescheduleEntry(d, id, date, today)); });
  }, alwaysFor(task, was, appData.week.entries, parts, entry.day));
}
// Reschedule on Next week: line = 'taskId:partId:shown date'; several steps of one task move together.
function previewMove(line) { const [taskId, partId, shown] = line.split(':'); previewsMove(taskId, [partId || null], shown); }
function previewsMove(taskId, parts, shown) {
  const today = todayString(), task = findTask(taskId), sim = previewData(appData, today), next = sim.week, day = daysBetween(next.weekStart, shown);
  const was = turnDate(task, next.entries.find(e => e.taskId === taskId && parts.includes(e.partId || null) && e.day === day && !e.skipped), shown);
  pickDay('Reschedule to', shown, (date, rule, soon) => {
    openEntry = null; if (soon) return saveSoon(taskId, { ids: [], soon: parts, parts, date: shown });
    return saveMove(taskId, shown, was, parts, date, rule, d => { reschedulePreview(d, taskId, parts, shown, date, today); });
  }, alwaysFor(task, was, next.entries, parts, day));
}
// She picks what leaves today (S168). Beside each picked task is the day it would go to; a tap on it chooses another (S169).
function spreadOut() {
  const today = todayString(), rows = spreadChoices(appData, today), picked = new Set(); openEntry = null;
  let chosen = {};   // the days that stay put: { entry id: date }
  const plan = () => new Map(spreadPlan(appData, today, [...picked], chosen).map(x => [x.id, x.date]));
  const nameOf = id => entryName(appData, rows.find(e => e.id === id));
  const small = e => {
    const along = linkedEntries(appData.week, e.id).filter(x => !x.skipped).map(x => entryName(appData, x)), m = entryMinutes(appData, e);
    return [!spreadPlan(appData, today, [e.id])[0].date && 'No free day in the next three', m && displaySetting('showMinutes') && minutesText(m), helperName(appData, entryTask(appData, e)), along.length && `Goes with it: ${along.join(', ')}`].filter(Boolean).join(' · ');
  };
  const dayText = date => date <= addDays(today, 6) ? SHORT_DAYS[weekdayOf(date)] : parseDate(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  let dialog = null; dialog = openFormDialog({
    title: 'Which tasks should move?', label: 'Spread these out', saveLabel: 'Move these',
    build: body => {
      body.innerHTML = `<div class="choice-list spread-list" role="group" aria-label="Which tasks should move?">${rows.map(e =>
        `<label class="choice-option"><input type="checkbox" class="pick-check" value="${escapeHtml(e.id)}"><span>${escapeHtml(entryName(appData, e))}<small>${escapeHtml(small(e))}</small></span><span class="spread-spot"><button type="button" class="spread-day" data-spread-day="${escapeHtml(e.id)}" hidden></button></span></label>`).join('')}</div>`;
      const paint = () => {
        const days = plan();
        body.querySelectorAll('.pick-check').forEach(i => {
          const row = i.closest('label'), day = row.querySelector('.spread-day'), date = days.get(i.value);
          i.checked = picked.has(i.value); row.classList.toggle('selected', i.checked); day.hidden = !i.checked;
          day.className = `spread-day${date ? ` day-${weekdayOf(date)}` : ''}`; day.textContent = date ? dayText(date) : 'Day?'; day.setAttribute('aria-label', `${nameOf(i.value)}: ${date ? `${longDateText(date)}, change day` : 'choose a day'}`);
        });
        dialog?.showError('');
      };
      body.addEventListener('change', event => {
        const box = event.target; if (!box.matches('.pick-check')) return;
        if (box.checked) picked.add(box.value); else { picked.delete(box.value); delete chosen[box.value]; }
        paint();
      });
      body.addEventListener('click', event => {
        const id = event.target.closest('[data-spread-day]')?.dataset.spreadDay; if (!id) return;
        event.preventDefault();
        const now = plan();
        pickDay('Move to', now.get(id), date => {
          // The days already showing stay as they are; only later picks are placed around this one.
          if (date !== now.get(id)) chosen = { ...Object.fromEntries([...now].filter(([, d]) => d)), [id]: date };
          if (date === today) { picked.delete(id); delete chosen[id]; }
          paint();
        }, null, undefined, false);
      });
    },
    onSave: () => {
      if (!picked.size) throw Error('Pick the tasks to move.');
      const days = plan(), none = [...days].find(([, date]) => !date); 
      if (none) throw Error(`Choose a day for ${nameOf(none[0])}.`);
      return commitChange('Spread out', d => { spreadToday(d, today, [...picked], chosen); });
    }
  });
}
// The 'How often' suggestion (js/plan.js rhythmSuggestion), one at a time, above This Week's cards.
function rhythmAskHtml() {
  const s = rhythmSuggestion(appData, todayString()); if (!s) return '';
  const often = t => rhythmText(t).replace(/^E/, 'e');
  return `<section class="days-card rhythm-ask" data-rhythm-task="${s.task.id}" aria-label="How often suggestion"><p class="restock-ask-name">${escapeHtml(s.task.name)}: ${often(s.next)}?</p>
    <p class="restock-ask-why">That’s about how often you do it. It’s set to ${often(s.task)}.</p>
    <div class="restock-ask-actions"><button type="button" class="week-nudge" data-action="rhythm-yes">Change it</button><button type="button" class="week-nudge" data-action="rhythm-no">Keep ${often(s.task)}</button></div></section>`;
}
function answerRhythm(taskId, change) {
  const today = todayString(), s = rhythmSuggestion(appData, today); if (!s || s.task.id !== taskId) { renderView(); return; }
  commitChange(change ? 'Change how often' : 'Keep how often', d => { touch(Object.assign(d.tasks.find(t => t.id === taskId), change ? s.next : {}, { rhythmSince: today })); });
}
// The saved kinds, ready to change inside commitChange.
function editDayKinds(d) {
  const k = d.settings.dayKinds = { weekly: { ...(d.settings.dayKinds?.weekly || {}) }, dates: { ...(d.settings.dayKinds?.dates || {}) } };
  // Dates older than the hours window looks back (S219) are no longer needed.
  for (const old of Object.keys(k.dates)) if (old < addDays(d.week.weekStart, -7 * (HOURS_WEEKS + 1))) delete k.dates[old];
  return k;
}
/* S222 (her ask 2026-12-29): Busy day / Light day on the day open under Coming up, on one tap; a second
   tap makes it a normal day. Only that date: every week is set on This Week (openDayKind). Muted on a trip day, which gets no tasks anyway. */
function dayNudges(date) {
  const kind = dayKindOn(appData, date), away = isTripDay(appData, date) ? ' disabled' : '';
  return `<div class="day-nudges">${kind === 'off' ? `<span class="day-kind-line">${escapeHtml(DAY_KINDS.find(k => k[0] === kind)[1])}</span>` : ''}<span class="week-nudges">${['busy', 'light'].map(k =>
    `<button type="button" class="week-nudge" data-action="day-nudge" data-date="${date}" data-nudge="${k}" aria-pressed="${kind === k}"${away}>${DAY_KINDS.find(x => x[0] === k)[1]}</button>`).join('')}</span></div>`;
}
function setDayNudge(date, value) {
  const kind = dayKindOn(appData, date) === value ? 'normal' : value, today = todayString(); openEntry = null; keepComingRoom();
  commitChange(DAY_KINDS.find(k => k[0] === kind)[1], d => {
    const k = editDayKinds(d);
    if (kind === (k.weekly[weekdayOf(date)] || 'normal')) delete k.dates[date]; else k.dates[date] = kind;
    if (daysBetween(d.week.weekStart, date) <= 6) d.week = replanWeek(d, d.week, today);   // next week's preview follows by itself
  });
  document.querySelector(`[data-action=day-nudge][data-nudge="${value}"]`)?.focus({ preventScroll: true });
}
/* O17 (her ask 2026-12-19): tap a day's date to mark it. This week only (that date; first and picked to start, S389, Elisabeth
   2027-01-01) or every week (that weekday from now on, said in a line while it is set); the days left are then re-planned. */
function openDayKind(day) {
  const week = appData.week, date = addDays(week.weekStart, day), wd = weekdayOf(date), today = todayString();
  const weekly = appData.settings.dayKinds?.weekly?.[wd], current = dayKindOn(appData, date);
  const holiday = holidaysOn(appData, date).join(' and ');   // S341
  let repeat = 'date', touched = false;
  const dialog = openFormDialog({
    title: parseDate(date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }), saveLabel: 'Save day',
    build: body => {
      const sky = date < today ? '' : dateWeatherWords(date);   // O25
      body.innerHTML = `${sky ? `<p class="field-hint day-sky">${escapeHtml(sky)}</p>` : ''}${holiday && awayWork(appData, 'holidays') !== 'usual' ? `<p class="field-hint">${escapeHtml(holiday)}: ${awayWork(appData, 'holidays') ? `up to ${timeText(awayWork(appData, 'holidays'))} of tasks` : 'only Must do tasks, daily tasks and ones with a set day or date'}.</p>` : ''}<div class="choice-list" role="radiogroup" aria-label="Kind of day">${DAY_KINDS.map(([k, text]) =>
        `<label class="choice-option"><input type="radio" name="day-kind" value="${k}"${k === current ? ' checked' : ''}><span>${escapeHtml(text)}</span></label>`).join('')}</div>
        <div class="radio-picks day-repeat" role="group" aria-label="Repeat">${weekly ? `<p class="field-hint">${escapeHtml(`Every ${WEEKDAYS[wd]} is set to ${DAY_KINDS.find(k => k[0] === weekly)[1]}.`)}</p>` : ''}${[['date', day > 6 ? 'Next week only' : 'This week only'], ['weekly', `Every ${WEEKDAYS[wd]}`]].map(([k, t]) =>
          `<button type="button" class="radio-pick" data-day-repeat="${k}" aria-pressed="${repeat === k}">${escapeHtml(t)}</button>`).join('')}</div>`;
      body.addEventListener('click', e => { const b = e.target.closest('[data-day-repeat]'); if (!b) return; touched = true; repeat = b.dataset.dayRepeat; body.querySelectorAll('[data-day-repeat]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
    },
    onSave: () => {
      const kind = dialog.panel.querySelector('input[name=day-kind]:checked')?.value || 'normal';
      if (kind === current && !touched) return true;   // nothing picked, nothing changes
      const label = DAY_KINDS.find(k => k[0] === kind)[1];
      commitChange(label, d => {
        const k = editDayKinds(d);
        if (repeat === 'weekly') { delete k.dates[date]; if (kind === 'normal') delete k.weekly[wd]; else k.weekly[wd] = kind; }
        else if (kind === (k.weekly[wd] || 'normal')) delete k.dates[date]; else k.dates[date] = kind;
        // One day of next week leaves this week's plan alone; next week's preview follows by itself (S129).
        if (day <= 6 || repeat === 'weekly') d.week = replanWeek(d, d.week, today);
      });
      openEntry = null;
    }
  });
}
function replan() {
  const today = todayString(); openEntry = null;
  commitChange('Re-plan', d => { d.week = replanWeek(d, d.week, today); });
}
/* Schedule / Reschedule on the Tasks page. A one-time task goes on any day. A repeating one (S179, her asks 2026-12-28) moves
   the day it's coming up on, and only that one; with several (the pills on its row) it asks which. With none it is put on the day she picks. */
function scheduleTask(taskId) {
  const today = todayString(); refreshWeek();
  const task = findTask(taskId), save = change => commitChange('Schedule task', d => { ensureWeek(d, today); change(d); });
  if (!isRepeating(task)) {
    const now = isFinished(appData, task) ? null : oneTimeDate(appData, task);   // a finished one can go on the same day again
    pickDay('Schedule for', now, (date, rule, soon) => (!soon && date === now) || save(d => { const t = touch(d.tasks.find(x => x.id === taskId)); if (soon) placeOnceSoon(d, t, today); else setOneTimeDate(d, t, date, today); }));
    return;
  }
  const turns = comingTurns(appData, task, today);
  if (!turns.length) { pickDay('Schedule for', null, (date, rule, soon) => save(d => soon ? placeSoon(d, taskId, today) : scheduleTurn(d, taskId, date, today))); return; }
  const move = turn => {
    const was = turnDate(task, appData.week.entries.find(e => e.id === turn.ids[0]), turn.date), whole = task.kind !== 'turn' || turns.length === 1;
    pickDay('Reschedule to', turn.date, (date, rule, soon) => {
      if (soon) return saveSoon(taskId, turn);
      if (date !== turn.date && turns.some(t => t.date === date && t.parts.some(p => turn.parts.includes(p)))) throw Error('It’s already on that day. Pick another day.');
      return saveMove(taskId, turn.date, was, turn.parts, date, rule, d => { ensureWeek(d, today); moveTurn(d, taskId, turn, date, today); });
    }, whole && alwaysRule(appData, task, was, was) ? date => alwaysRule(appData, task, was, date) : null);
  };
  if (turns.length === 1) { move(turns[0]); return; }
  const stepsOf = t => task.parts.length ? `: ${task.parts.filter(p => t.parts.includes(p.id)).map(p => p.name).join(', ')}` : '';
  const dialog = openChoiceDialog({ title: 'Which day should move?', value: null, choices: turns.map(t => ({ value: t.date, label: longDateText(t.date) + stepsOf(t), html: dayRowHtml(t.date, stepsOf(t)) })),
    onPick: date => { swapDialog(dialog, () => move(turns.find(t => t.date === date))); } });
}

/* "I have a few minutes": pick 10/15/30/60, then see what fits (js/plan.js pocketOptions).
   Do this puts it on Today's list, where she ticks it when done; Not now shows the next fit. */
const POCKET_MINUTES = [5, 10, 15, 30, 60];
// One tap on a time goes straight to the suggestion (her ask 2026-12-18): plain buttons, no radio and check.
function openPocket() {
  const dialog = openFormDialog({
    title: 'How much time do you have?', noSave: true,
    build: body => {
      body.innerHTML = `<div class="pocket-times">${POCKET_MINUTES.map(m => `<button type="button" class="pocket-time" data-minutes="${m}">${m} min</button>`).join('')}</div>`;
      body.addEventListener('click', event => {
        const b = event.target.closest('[data-minutes]'); if (!b) return;
        const minutes = Number(b.dataset.minutes);
        afterDialogClosed(() => showPocket(minutes)); dialog.close();
      });
    },
    onSave: () => true
  });
}
function showPocket(minutes) {
  const today = todayString(), options = pocketOptions(appData, today, minutes);
  let index = 0;
  const dialog = openFormDialog({
    title: `In ${minutes} minutes`, saveLabel: 'Do this',
    build: body => {
      const draw = () => {
        if (!options.length) { body.innerHTML = '<p class="pocket-empty">Nothing else fits in that time right now. Enjoy the break.</p>'; return; }
        const option = options[index];
        body.innerHTML = `<div class="pocket-option">${option.map(item => {
          // No tag line since tags (2026-12-22): tags are for filtering only.
          return `<div class="pocket-item" data-task-id="${item.taskId}"><span class="pocket-name">${escapeHtml(pocketItemName(appData, item))}</span><span class="plan-task-minutes">${item.minutes} min</span></div>`;
        }).join('')}</div>${options.length > 1 ? '<button type="button" class="pocket-next" data-pocket="next">Show me a different task</button>' : ''}`;
      };
      body.addEventListener('click', event => { if (event.target.closest('[data-pocket=next]')) { index = (index + 1) % options.length; draw(); } });
      draw();
    },
    onSave: () => {
      if (!options.length) return true;
      const option = options[index];
      return commitChange('Plan for today', d => {
        ensureWeek(d, today);
        const todayIdx = todayIndex(today);
        for (const item of option) {
          const e = item.entryId && findEntry(d, item.entryId);
          if (e) { moveEntry(d, e.id, todayIdx, today); delete e.spare; if (isRepeating(d.tasks.find(t => t.id === e.taskId))) Object.assign(e, { picked: true, pickedAt: Date.now() }); }   // picked for today, so it stays until done (S220), and later turns keep their distance (S328)
          else d.week.entries.push(newEntry({ taskId: item.taskId, partId: item.partId, day: todayIdx, ...(isRepeating(d.tasks.find(t => t.id === item.taskId)) ? { picked: true } : { oneTime: true }) }));
        }
      });
    }
  });
  return dialog;
}

// Done today from Task Groups, planned or not; a planned entry this week is ticked too.
function doneFromLibrary(taskId) {
  const task = findTask(taskId), today = todayString();
  if (task) commitChange('Done', d => { markTaskDoneToday(d, taskId, today); });   // no message: the button turns into Not done (S188)
}
// Not done on an opened card on Tasks (S188): every done mark of today goes, and the last-done date from before comes back.
function notDoneFromLibrary(taskId) {
  const today = todayString(), back = showsFinished(findTask(taskId));
  if (commitChange('Not done', d => { if (!isRepeating(findTask(taskId))) { markOneTimeNotDone(d, taskId, today); return; }
    const t = d.tasks.find(x => x.id === taskId);
    for (const p of t.parts) if (p.lastDone === today) setStepDone(d, taskId, p.id, false, today);
    while (!t.parts.length && t.lastDone === today) {
      const log = [...d.doneLog].reverse().find(l => l.taskId === taskId && !l.partId && l.date === today);
      if (!log) { stepsOf(t).forEach(p => { if (p.lastDone === today) touch(p).lastDone = null; }); touch(t).lastDone = takesTurns(t) ? turnsLastDone(t) : null; break; }   // a date typed under Last done
      const line = d.week?.entries.find(e => e.doneLogId === log.id);
      markUndone(d, log.id); if (line) reopenEntry(d, line);
    }
  }) && back) { const t = findTask(taskId); showUndoToast(`${t.name} ${t.paused ? 'moved to Paused' : movedToText([t])}`); }   // out of sight otherwise, like Resume (S221)
}
// A one-time task done on any day is open again: its done marks go and its line this week comes back (S221, inside a commitChange draft).
function markOneTimeNotDone(d, taskId, today) {
  const t = d.tasks.find(x => x.id === taskId);
  for (const p of t.parts) if (p.lastDone) setStepDone(d, taskId, p.id, false, today);
  while (!t.parts.length && t.lastDone) {
    const log = [...d.doneLog].reverse().find(l => l.taskId === taskId && !l.partId && l.date === t.lastDone);
    if (!log) { touch(t).lastDone = null; break; }   // a date typed under Last done
    const line = d.week?.entries.find(e => e.doneLogId === log.id);
    markUndone(d, log.id); if (line) reopenEntry(d, line);
  }
  // A date that went by in an earlier week would never be planned again: it waits without one.
  if (t.dueDate && t.dueDate < today && !(d.week?.entries || []).some(e => e.taskId === taskId && !e.done)) touch(t).dueDate = null;
}

/* ---------- the boxes on an opened past day (S332, her asks 2026-12-31 8:18 and 8:19 AM) ----------
   Checked: done on that day, not today. A task that moved on is the same turn, so its line goes back to that day with it (also when it was
   checked off or left out since). When a later day has the task's own next turn, that one stays and the day gets a done mark of its own.
   Unchecked: as if it was never checked. Every done mark of that day goes, the last done date is the one before, and the line opens again under
   the rules for any missed task (carriesOver in js/plan.js); an About every one comes back this week if it can (placeAgain there). A task done that day without being planned for it goes back to where it was. */
const sameTask = (x, taskId, partId) => x.taskId === taskId && (x.partId || null) === partId;
// out: its line under Not this week, when it was left out (S358). It keeps how it was, so unchecking puts it back there (reopenEntry).
function pastDone(d, taskId, partId, date, today, out = null) {
  const task = d.tasks.find(t => t.id === taskId), start = d.week.weekStart, day = daysBetween(start, date);
  const e = out || dayResult(d, day).leftList.find(x => !x.prep && sameTask(x, taskId, partId)); if (!task || !e) return;
  const wasOut = out && { ...out };
  const turn = e.forDate || addDays(start, e.day), own = !isRepeating(task) || e.day === day || turn <= date;
  let minutes = null; const step = entryStep(d, e)?.id;   // S340
  if (own && e.done) { minutes = d.doneLog.find(l => l.id === e.doneLogId)?.minutes ?? null; markUndone(d, e.doneLogId); }
  const id = markDone(d, taskId, partId, false, date, own && turn < date, null, step), log = d.doneLog.find(l => l.id === id); if (minutes !== null) log.minutes = minutes;
  // Done again on a later day: taking that one back must lead to this day.
  const next = d.doneLog.filter(l => sameTask(l, taskId, partId) && l.date > date && (!l.prevLastDone || l.prevLastDone < date)).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (next) { log.prevLastDone = next.prevLastDone; touch(next).prevLastDone = date; if (next.prevParts) next.prevParts = Object.fromEntries(Object.keys(next.prevParts).map(k => [k, date])); }
  if (own) {
    keepTurn(d.week, e); ['crossed', 'emptied', 'moveTo', 'movedOn', 'away', 'carried', 'late'].forEach(f => { delete e[f]; });
    touch(Object.assign(e, { day, skipped: false, done: true, doneDate: date, doneLogId: id }, wasOut ? { wasOut } : {}));
  } else if (!e.done) delete touch(e).late;
  // An About every task planned again later this week was planned for the turn now done (settleTurns has the ones that come every few days).
  forgetAgain(d, task, partId, date, today);
  if (task.kind !== 'turn' || !isRepeating(task) || rhythmDays(task) < 7) return;
  const extra = d.week.entries.filter(x => x !== e && sameTask(x, taskId, partId) && !x.done && !x.skipped && !x.picked && x.day > day); if (!extra.length || !own) return;
  e.tookOff = extra; d.week.entries = d.week.entries.filter(x => !extra.includes(x));
  d.week.entries.forEach(x => { if (extra.some(y => y.id === x.linkedTo)) x.linkedTo = null; });
}
// Takes back a past day's done marks of a task, the last first; a later mark then remembers the date before that day.
function takeBackMarks(d, taskId, logs, date) {
  for (const l of logs) {
    markUndone(d, l.id);
    if (d.doneLog.some(x => x !== l && sameTask(x, taskId, l.partId || null) && x.date === date)) continue;
    d.doneLog.filter(x => sameTask(x, taskId, l.partId || null) && x.date > date).forEach(x => { if (x.prevLastDone === date) touch(x).prevLastDone = l.prevLastDone; for (const k in x.prevParts || {}) if (x.prevParts[k] === date) x.prevParts[k] = l.prevParts?.[k] ?? null; });
  }
}
// step: of a task whose steps take turns (S340), the one that was unchecked; another step done that day stays.
function pastUndone(d, taskId, partId, date, today, step = null) {
  const task = d.tasks.find(t => t.id === taskId); if (!task) return;
  const logs = d.doneLog.filter(l => l.taskId === taskId && l.date === date && !l.everyDay && (!partId || (l.partId || null) === partId) && (!step || l.turnStep === step)).reverse(), ids = new Set(logs.map(l => l.id));
  const lines = d.week.entries.filter(e => e.taskId === taskId && e.done && (ids.has(e.doneLogId) || (!step && e.doneDate === date && (!partId || (e.partId || null) === partId))));
  takeBackMarks(d, taskId, logs, date);
  const wasOut = new Set();
  for (const e of lines) {
    const back = e.tookOff || []; delete e.tookOff; if (e.wasOut) wasOut.add(e); reopenEntry(d, e);
    back.forEach(x => { if (addDays(d.week.weekStart, x.day) >= today && !d.week.entries.some(y => sameTask(y, taskId, x.partId || null) && y.day === x.day && !y.skipped)) d.week.entries.push(touch({ ...x })); });
  }
  if (isRepeating(task)) { for (const id of new Set([...logs, ...lines].flatMap(x => x.partId ? [x.partId] : task.parts.length ? task.parts.map(p => p.id) : [null]))) placeAgain(d, task, id, date, today); return; }
  if (task.paused || (lines.length && lines.every(e => wasOut.has(e)))) return;   // back under Not this week (S358)
  // A one-time task goes on today, however full it is (her answer 2026-12-31 8:21 AM), and shows as not completed on the day it was unchecked.
  const now = dayIndex(today, firstWeekday(d)), open = d.week.entries.filter(e => e.taskId === taskId && !e.done && !e.skipped), mine = open.filter(e => lines.includes(e));
  const here = mine.length ? mine : open.filter(e => !e.partId || (e.partId || null) === partId); if (!here.length) { const e = newEntry({ taskId, partId, day: now, oneTime: true }); d.week.entries.push(e); here.push(e); }
  for (const e of here) { if (e.day !== now) keepTurn(d.week, e); delete e.spare; delete e.afterAway; touch(Object.assign(e, { day: now, oneTime: true, linkedTo: null, missed: [...new Set([...(e.missed || []), date])] })); }
  if (!task.dueDate || task.dueDate > today) touch(task).dueDate = today;
}
function checkPast(box) {
  const { pastCheck: key, date } = box.dataset, on = box.checked;
  if (key.startsWith('q:')) { setPrepDone(key.slice(2), on, date); return; }
  if (key.startsWith('x:')) { const ids = key.slice(2).split(' '); if (!commitChange('Done', d => { for (const id of ids) { const e = findEntry(d, id); if (e?.skipped) pastDone(d, e.taskId, e.partId || null, date, todayString(), e); } })) renderView(); return; }   // left out of the week, done after all (S358)
  if (key.startsWith('d:')) { const id = key.slice(2); if (!commitChange('Not done', d => takeBackMarks(d, id, d.doneLog.filter(l => l.everyDay && l.taskId === id && l.date === date).reverse(), date))) renderView(); return; }   // a daily task (S350)
  const [taskId, partId, step] = key.slice(2).split('|');
  if (!commitChange(on ? 'Done' : 'Not done', d => (on ? pastDone : pastUndone)(d, taskId, partId || null, date, todayString(), step || null))) renderView();
}

/* ---------- taps ---------- */
function handleWeekChange(event) {
  const past = event.target.closest('[data-past-check]'); if (past) { checkPast(past); return true; }
  const cook = event.target.closest('[data-cook-tick]');   // S369, js/cook.js
  if (cook) { const go = () => tickCook(cook.dataset.cookTick, cook.checked); if (cook.closest('.coming-day')) redrawInPlace(() => document.querySelector('.coming-title'), go); else go(); return true; }
  const box = event.target.closest('[data-check]'); if (!box) return false;
  if (box.dataset.check.startsWith('c:')) { box.checked = !box.checked; openCookPicks(box.dataset.check.slice(2)); return true; }   // the question: its box opens the window too, and is checked once she saves there
  const [kind, id] = [box.dataset.check.slice(0, 1), box.dataset.check.slice(2)];
  // A tick under Coming up puts the task in today's list above (S349): the day she is looking at stays where it is on the screen.
  if (box.closest('.coming-day')) { redrawInPlace(() => document.querySelector('.coming-title'), () => tickLine(kind, id, box.checked)); return true; }
  tickLine(kind, id, box.checked); return true;
}
function tickLine(kind, id, on) {
  if (kind === 'g') return stepsAct(on ? 'done' : 'not-done', id.split(' '));
  if (kind === 'x') return restoreCrossed(id.split(' '));
  if (kind === 'p') { if (on) previewDone(...id.split(':')); return; }
  if (kind === 'm') return setMealTick(id, on);
  if (kind === 'q') return setPrepDone(id, on);
  if (kind === 'l') { if (!on) logNotDone(id); return; }
  if (on) kind === 'd' ? everyDayDone(id) : entryDone(id);
  else kind === 'd' ? everyDayNotDone(id) : entryNotDone(id);
}
function handleWeekClick(event) {
  const button = event.target.closest('[data-action]'); if (!button) return false;
  if (handleRestockAsk(button)) return true;   // D11: Add to list / Still have some
  const action = button.dataset.action, line = button.closest('[data-line]')?.dataset.line || '';
  const [kind, id] = [line.slice(0, 1), line.slice(2)];
  if (kind === 'g' && ['done', 'not-done', 'timer', 'skip', 'move', 'change'].includes(action)) { stepsAct(action, id.split(' ')); return true; }
  if (kind === 'u' && ['done', 'skip', 'move'].includes(action)) { leftOverAct(action, id); return true; }
  if ((action === 'done' || action === 'not-done') && button.closest('.step-row-actions')) { tickStep(...stepOf(button, line), action === 'done'); return true; }   // S302
  switch (action) {
    case 'cook-choose': openCookPicks(button.dataset.cookFor || id); break;   // js/cook.js
    case 'toggle-steps': toggleSteps(button.dataset.stepsFold); break;
    case 'edit-step': openEditStep(...stepOf(button, line)); break;   // js/tasklist.js
    case 'next-step': doNext(...stepOf(button, line)); break;   // S340
    case 'toggle-step': { const key = stepOf(button, line).join('|'); openStepRow = openStepRow === key ? null : key; redrawOpened('.step-row', r => r.dataset.step && stepOf(r, line).join('|') === key); break; }
    case 'notes': case 'tags': { const own = stepOf(button, line), t = findTask(own?.[0] || lineTaskId(line)); if (t) action === 'notes' ? openNotesDialog(t, own?.[1]) : openTagsDialog(t, own?.[1]); break; }   // js/library.js
    case 'add-steps': openAddSteps(button.dataset.stepsFor, button); break;   // js/tasklist.js
    case 'on-week': openOnWeek(line, Number(button.closest('[data-day]').dataset.day)); break;
    case 'toggle-line': openStepRow = null; openEntry = openEntry === line ? null : line; redrawOpened(':is(.plan-task, .days-task)', r => r.dataset.line === line); break;
    case 'line-last-done': { const t = findTask(lineTaskId(line)); if (t) openLastDoneDialog(t); break; }   // js/library.js
    case 'toggle-done': toggleDone(button.dataset.date); break;
    case 'move': kind === 'p' ? previewMove(id) : entryMove(id); break;
    case 'pocket': openPocket(); break;
    case 'pin': togglePin(lineTaskId(line)); break;
    case 'split': splitUp(lineTaskId(line)); break;
    case 'skip': kind === 'p' ? previewSkip(id) : entrySkip(id); break;
    case 'change': if (kind === 'p') { const [t, part, date] = id.split(':'); openChangeNext(t, [part || null], date); } else openChangeTask([id]); break;   // js/changetask.js
    case 'restore-task': restoreCrossed(id.split(' ')); break;
    case 'done': kind === 'p' ? previewFinish(id) : kind === 'd' ? doneFromLibrary(id) : entryDone(id); break;
    case 'timer': if (button.closest('[data-step]')) { startStepTimer(...stepOf(button, line)); break; } kind === 'p' ? startAheadTimer(id) : kind === 'd' ? startDailyTimer(id) : startTimer(id); break;
    case 'edit-entry': { if (kind === 'g' || kind === 'x') { const t = findTask(lineTaskId(line)); if (t) openTaskDialog(t); break; } if (kind === 'l') { const t = findTask(appData.doneLog.find(l => l.id === id)?.taskId); if (t) openTaskDialog(t); break; } if (kind === 'd' || kind === 'p' || kind === 'u') { const t = findTask(id.split(':')[0]); if (t) openTaskDialog(t); break; } const e = appData.week?.entries.find(x => x.id === id), t = e && entryTask(appData, e); if (t?.id && findTask(t.id)) openTaskDialog(findTask(t.id)); break; }
    case 'not-done': kind === 'l' ? logNotDone(id) : kind === 'd' ? notDoneFromLibrary(id) : entryNotDone(id); break;
    case 'toggle-today-fold': toggleTodayFold(button); break;
    case 'show-done': { const hide = !appStorage.read(HIDE_DONE_KEY, false); appStorage.write(HIDE_DONE_KEY, hide); renderView(); break; }
    case 'show-week': if (weekOffset !== Number(button.dataset.weekTab)) showWeek(Number(button.dataset.weekTab)); break;
    case 'replan': replan(); break;
    case 'print-week': openPrintWeek(); break;
    case 'spread': spreadOut(); break;
    case 'see-hours': openHours(); break;   // S219, js/hours.js
    case 'rhythm-yes': case 'rhythm-no': answerRhythm(button.closest('[data-rhythm-task]').dataset.rhythmTask, action === 'rhythm-yes'); break;
    case 'fill-day': if (commitChange('Fill it', d => fillFreed(d, Number(button.dataset.day), todayString()))) renderView(); break;
    case 'day-nudge': setDayNudge(button.dataset.date, button.dataset.nudge); break;
    case 'dry-move': case 'dry-keep': answerOutdoor(button); break;   // js/weather.js
    case 'warn-prep': openWarnPrep(button.dataset.kind); break;
    case 'warn-close': closeWarnCard(button.dataset.kind); break;
    case 'day-kind': openDayKind(Number(button.dataset.day)); break;
    case 'coming-day': openComingDay(button.dataset.date); break;
    case 'plan-ahead': openPlanAhead(); break;
    case 'add-daily': openTaskDialog(null, null, { kind: 'always', every: 1, unit: 'day' }); break;
    // O19: Pack (and a trip's line) opens the trip's own page, straight to its packing list (her ask 2026-12-20 10:37 PM).
    case 'open-packing': if (typeof openTripPage === 'function') openTripPage(button.dataset.eventId, button.dataset.start || null); break;
    // Her rule 2026-12-21 2:44 PM: a trip opened from a calendar opens its trip details (packing is under the suitcase).
    case 'edit-event': { const e = appData.events.find(x => x.id === button.dataset.eventId); if (e) openEventDialog(e, e.kind === 'trip' ? button.dataset.start || null : null); break; }
    default: return false;
  }
  return true;
}
