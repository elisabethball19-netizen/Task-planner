/* Today and This Week screens: pastel day cards copied from Meal Rotation's This Week's Dinners
   (.plan-meal-card: day column, one colour per weekday, today outlined, past days slim).
   The plan itself comes from js/plan.js; this file only draws it and handles taps. */
let openEntry = null;   // the task line showing its actions ('e:<entryId>' or 'd:<taskId>' for Every day tasks)

function todayString() { return localDateString(); }

// Plans a new week, or moves undone tasks to today, without an Undo step (see saveQuietly).
function refreshWeek() {
  if (needsWelcome() || !appData.tasks.length) return;
  const today = todayString(), week = appData.week;
  const stale = !week || week.weekStart !== weekStartOf(today) || !week.entries.length
    || week.entries.some(e => !e.done && !e.skipped && e.day < dayIndex(today));
  if (!stale) return;
  saveQuietly(d => {
    if (d.week && d.week.weekStart === weekStartOf(today) && !d.week.entries.length) d.week = makeWeekPlan(d, today, d.week.nudge);
    else ensureWeek(d, today);
  });
}

function dayLabel(day, short = false) { const name = WEEKDAYS[day]; return short ? name.slice(0, 3).toUpperCase() : name; }

function entryLine(entry, today) {
  const key = `e:${entry.id}`, task = entryTask(appData, entry), isOpen = openEntry === key;
  const group = appData.groups.find(g => g.id === task.groupId);
  return taskLine({ key, name: entryName(appData, entry), group: group?.name || '', minutes: entryMinutes(appData, entry), done: entry.done, isOpen,
    actions: entry.done ? [['not-done', 'undo', 'Not done']]
      : [['done', 'check', 'Done'], ['move', 'move', 'Move to another day'], ['skip', 'hide', 'Not this week']] });
}
function everyDayLine(task, today) {
  const key = `d:${task.id}`, done = task.lastDone === today, group = appData.groups.find(g => g.id === task.groupId);
  return taskLine({ key, name: task.name, group: group?.name || '', minutes: taskMinutes(task), done, isOpen: openEntry === key, everyDay: true,
    actions: done ? [['not-done', 'undo', 'Not done']] : [['done', 'check', 'Done']] });
}
function taskLine({ key, name, group, minutes, done, isOpen, everyDay = false, actions }) {
  const safe = escapeHtml(name);
  let html = `<div class="plan-task${done ? ' done' : ''}${isOpen ? ' open' : ''}" data-line="${escapeHtml(key)}">
    <div class="plan-task-line"><button type="button" class="plan-task-name" data-action="toggle-line" aria-expanded="${isOpen}">
      <span class="plan-task-group">${escapeHtml(group)}${everyDay ? ' · every day' : ''}</span>
      <span class="plan-task-title">${done ? `<span class="plan-task-check" aria-label="Done">${icon('check')}</span>` : ''}${safe}</span>
      <span class="plan-task-minutes">${minutes} min</span></button>
      <button type="button" class="iconbtn plan-task-toggle" data-action="toggle-line" aria-expanded="${isOpen}" title="Task actions" aria-label="Task actions for ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>`;
  if (isOpen) html += `<div class="task-actions plan-task-actions">${actions.map(([action, ic, text]) =>
    `<button type="button" class="task-action" data-action="${action}">${icon(ic)}<span>${text}</span></button>`).join('')}</div>`;
  return html + '</div>';
}

function dayCard(day, today, { extra = '', todayOnly = false } = {}) {
  const date = addDays(appData.week.weekStart, day), todayIdx = dayIndex(today);
  const entries = dayEntries(appData, day), past = day < todayIdx && !todayOnly;
  const cls = ['day-card', `day-${day}`, day === todayIdx ? 'today-card' : '', past ? 'past-day' : ''].filter(Boolean).join(' ');
  const head = `<div class="plan-date" title="${escapeHtml(parseDate(date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}"><strong>${dayLabel(day, true)}</strong><span>${parseDate(date).getDate()}</span></div>`;
  if (past) {
    const done = entries.filter(e => e.done).map(e => entryName(appData, e));
    return `<section class="${cls}" data-day="${day}">${head}<div class="day-tasks"><p class="past-day-line">${done.length ? `${icon('check')}${escapeHtml(done.join(', '))}` : '<span class="day-empty">—</span>'}</p></div></section>`;
  }
  const lines = extra + entries.map(e => entryLine(e, today)).join('');
  return `<section class="${cls}" data-day="${day}">${head}<div class="day-tasks">${lines || '<p class="day-empty">Nothing planned</p>'}</div></section>`;
}

function renderWeek(main) {
  refreshWeek();
  const head = `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">This Week’s Tasks</h2>
    ${appData.week ? `<button type="button" class="iconbtn" data-action="replan" title="Re-plan the days left" aria-label="Re-plan the days left">${icon('shuffle')}</button>` : ''}</div>`;
  if (!appData.week) { main.innerHTML = head + (needsWelcome() ? welcomeCard() : '<p class="empty-note">Nothing planned yet. Add tasks in Tasks.</p>'); return; }
  const today = todayString(), nudge = appData.week.nudge;
  const bar = `<div class="week-bar"><span class="week-planned">${plannedText(plannedMinutes(appData))}</span>
    <span class="week-nudges">${['busy', 'light'].map(n => `<button type="button" class="week-nudge" data-action="nudge" data-nudge="${n}" aria-pressed="${nudge === n}">${n === 'busy' ? 'Busy week' : 'Light week'}</button>`).join('')}</span></div>`;
  main.innerHTML = head + bar + `<div class="day-cards">${[0, 1, 2, 3, 4, 5, 6].map(d => dayCard(d, today)).join('')}</div>`;
}

function renderToday(main) {
  refreshWeek();
  const head = `<h2 class="view-page-title" tabindex="-1">Today</h2><p class="view-subtitle">${escapeHtml(todayHeading())}</p>`;
  if (needsWelcome()) { main.innerHTML = head + welcomeCard(); return; }
  if (!appData.week) { main.innerHTML = head + '<p class="empty-note">Nothing planned yet.</p>'; return; }
  const today = todayString();
  const daily = everyDayTasks(appData, today).map(t => everyDayLine(t, today)).join('');
  main.innerHTML = head + `<div class="day-cards">${dayCard(dayIndex(today), today, { extra: daily, todayOnly: true })}</div>`;
}

/* ---------- changes ---------- */
// Marks a task or step done today; returns the done-log id. Used inside commitChange.
function markDone(d, taskId, partId, everyDay, today) {
  const task = d.tasks.find(t => t.id === taskId), part = partId && task.parts.find(p => p.id === partId), target = part || task;
  const log = touch({ id: newId(), taskId, partId: partId || null, date: today, minutes: part ? partMinutes(task, part) : taskMinutes(task), everyDay, prevLastDone: target.lastDone });
  target.lastDone = today; touch(target); if (part) touch(task);
  d.doneLog.push(log); d.doneLog = d.doneLog.slice(-1000);
  return log.id;
}
// Takes a done mark back: the task or step gets its earlier last-done date again.
function markUndone(d, logId) {
  const log = d.doneLog.find(l => l.id === logId); if (!log) return;
  const task = d.tasks.find(t => t.id === log.taskId), part = task && log.partId && task.parts.find(p => p.id === log.partId), target = part || task;
  if (target && target.lastDone === log.date) { target.lastDone = log.prevLastDone; touch(target); touch(task); }
  d.doneLog = d.doneLog.filter(l => l.id !== logId);
}

function findEntry(d, id) { return d.week?.entries.find(e => e.id === id); }

function entryDone(id) {
  const name = entryName(appData, findEntry(appData, id)), today = todayString();
  if (commitChange('Done', d => { const e = findEntry(d, id); e.doneLogId = markDone(d, e.taskId, e.partId, false, today); e.done = true; e.doneDate = today; touch(e); })) {
    openEntry = null; renderView(); showUndoToast(`${name} done`);
  }
}
function entryNotDone(id) {
  openEntry = null;
  commitChange('Not done', d => { const e = findEntry(d, id); markUndone(d, e.doneLogId); Object.assign(e, { done: false, doneDate: null, doneLogId: null }); touch(e); });
}
function everyDayDone(taskId) {
  const task = findTask(taskId), today = todayString();
  if (commitChange('Done', d => { markDone(d, taskId, null, true, today); })) { openEntry = null; renderView(); showUndoToast(`${task.name} done`); }
}
function everyDayNotDone(taskId) {
  const today = todayString(), log = [...appData.doneLog].reverse().find(l => l.taskId === taskId && l.everyDay && l.date === today);
  openEntry = null;
  if (log) commitChange('Not done', d => markUndone(d, log.id));
}
function entrySkip(id) {
  const name = entryName(appData, findEntry(appData, id));
  if (commitChange('Not this week', d => { touch(Object.assign(findEntry(d, id), { skipped: true })); })) { openEntry = null; renderView(); showUndoToast(`${name}: not this week`); }
}
// Days she can still move to or schedule on: today through Sunday.
function dayChoices() {
  const todayIdx = dayIndex(todayString());
  return [0, 1, 2, 3, 4, 5, 6].filter(d => d >= todayIdx).map(d => ({ value: d, label: d === todayIdx ? `Today (${WEEKDAYS[d]})` : WEEKDAYS[d] }));
}
function entryMove(id) {
  const entry = findEntry(appData, id);
  openChoiceDialog({ title: 'Move to', choices: dayChoices(), value: entry.day, onPick: day => {
    openEntry = null;
    if (day !== entry.day) commitChange('Move task', d => { touch(Object.assign(findEntry(d, id), { day })); });
  } });
}
function setNudge(value) {
  const nudge = appData.week.nudge === value ? null : value, today = todayString(); openEntry = null;
  commitChange(nudge ? (nudge === 'busy' ? 'Busy week' : 'Light week') : 'Usual week', d => { d.week = replanWeek(d, d.week, today, nudge); });
}
function replan() {
  const today = todayString(); openEntry = null;
  if (commitChange('Re-plan', d => { d.week = replanWeek(d, d.week, today); })) showUndoToast('Days left re-planned');
}
// One-time tasks (Other groups): put on a day this week, or move it if already there.
function scheduleTask(taskId) {
  const today = todayString(); refreshWeek();
  const existing = appData.week?.entries.find(e => e.taskId === taskId && e.oneTime && !e.done && !e.skipped);
  openChoiceDialog({ title: 'Schedule for', choices: dayChoices(), value: existing ? existing.day : dayIndex(today), onPick: day => {
    const task = findTask(taskId);
    if (commitChange('Schedule task', d => {
      if (!d.week || d.week.weekStart !== weekStartOf(today)) ensureWeek(d, today);
      const e = d.week.entries.find(x => x.taskId === taskId && x.oneTime && !x.done && !x.skipped);
      if (e) touch(Object.assign(e, { day })); else d.week.entries.push(newEntry({ taskId, day, oneTime: true }));
    })) showUndoToast(`${task.name}: ${day === dayIndex(today) ? 'today' : WEEKDAYS[day]}`);
  } });
}

/* ---------- taps ---------- */
function handleWeekClick(event) {
  const button = event.target.closest('[data-action]'); if (!button) return false;
  const action = button.dataset.action, line = button.closest('[data-line]')?.dataset.line || '';
  const [kind, id] = [line.slice(0, 1), line.slice(2)];
  switch (action) {
    case 'toggle-line': openEntry = openEntry === line ? null : line; renderView(); break;
    case 'done': kind === 'd' ? everyDayDone(id) : entryDone(id); break;
    case 'not-done': kind === 'd' ? everyDayNotDone(id) : entryNotDone(id); break;
    case 'move': entryMove(id); break;
    case 'skip': entrySkip(id); break;
    case 'nudge': setNudge(button.dataset.nudge); break;
    case 'replan': replan(); break;
    default: return false;
  }
  return true;
}
