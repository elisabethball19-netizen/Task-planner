/* Task Groups screen (the task library), modeled on Meal Rotation's Meal Groups:
   group cards with a chevron, a Paused and a Completed card at the bottom, task rows that open to show actions,
   and form dialogs for groups, tasks and last-done dates. */
const OPEN_GROUPS_KEY = 'ui:openGroups';      // which group cards are open (screen state, not undoable)
const CLOSED_KINDS_KEY = 'ui:closedKinds';   // Weekly / Other group sections the user closed
let openTaskRow = null;                        // the task row showing its actions

function readSet(key) { const v = appStorage.read(key, []); return new Set(Array.isArray(v) ? v : []); }
function writeSet(key, set) { appStorage.write(key, [...set]); }

/* S227 (her yes 2026-12-30, after a friend lost everything in Smorgas Board, which has the same note): before the start, in Samsung's own
   browser (installed from it too). That browser is easy to turn off, and turning it off erases what it holds. */
/* S228 (her report 2026-12-30: she set up in the browser, installed the app, and it started over): anywhere else that isn't the installed
   app, it says to install first. Each browser keeps its own data, and an app can be installed from another one. */
function installNote() {
  if (!/SamsungBrowser/i.test(navigator.userAgent)) {
    if (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches) return '';
    return '<div class="install-note"><p>Installing the app? Do that first, from your browser’s menu, and set it up there. What you set up here may not carry over.</p></div>';
  }
  return `<div class="install-note"><p>Your tasks are kept inside this browser. Turning it off or clearing its data can erase them, so keep it on, and save a backup first if you ever must. If you have Chrome, use that instead: copy the link, open it there, and install the app.</p>
    <button type="button" class="welcome-link" data-action="copy-app-link" aria-live="polite">Copy link</button></div>`;
}
function welcomeCard() {
  return `<section class="welcome-card" aria-labelledby="welcomeTitle">
    <h1 id="welcomeTitle" class="welcome-title">Housework, planned for you.</h1>
    <p class="welcome-copy">Start with common household tasks and change anything, or build your own list.</p>${installNote()}
    <div class="welcome-actions"><button type="button" class="welcome-primary" data-action="starter">Add starter tasks</button>
    <button type="button" class="welcome-secondary" data-action="start-empty">Start with an empty list</button></div>
    <button type="button" class="welcome-link" data-action="restore">Restore a backup</button></section>`;
}
function needsWelcome() { return !appData.settings.setupDone && !appData.groups.length && !appData.tasks.length; }

/* S189 (her note 2026-12-28: 'the screen jumps'): a task keeps its place while she looks at the list. The lists sort by the
   last-done dates each task had when the page (or tab) was opened; a new order comes the next time, or when she picks a sort. */
const heldDates = { key: '', byTask: new Map() };
function holdOrder(key) { if (heldDates.key !== key) { heldDates.key = key; heldDates.byTask.clear(); } }
function heldTask(task) {
  if (!heldDates.byTask.has(task.id)) heldDates.byTask.set(task.id, { lastDone: task.lastDone, pinTop: !!task.pinTop && canPin(appData, task), parts: new Map(task.parts.map(p => [p.id, p.lastDone])) });
  const was = heldDates.byTask.get(task.id);
  return { ...task, lastDone: was.lastDone, pinTop: was.pinTop, parts: task.parts.map(p => was.parts.has(p.id) ? { ...p, lastDone: was.parts.get(p.id) } : p) };
}
// S221: in Completed only once the page is opened again (or a section is), so one ticked here stays in its place; one brought back leaves at once.
function showsFinished(task) { return isFinished(appData, task) && isFinished(appData, heldTask(task)); }
function renderLibrary(main) {
  if (main.dataset.view !== 'tasks') heldDates.key = '';
  // No pencil here since v151: Edit tags is in Settings > Master lists (her ask 2026-12-22).
  const head = more => `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">Tasks</h2>${more ? `<button type="button" class="iconbtn" data-action="task-settings" title="Change many tasks" aria-label="Change many tasks">${icon('more')}</button>` : ''}</div>`;
  if (needsWelcome()) { main.innerHTML = head(false) + welcomeCard(); return; }
  // Her ask 2026-12-19: All tasks and To-do lists sit beside Groups (js/tasklist.js).
  const tab = libraryTab();
  holdOrder(`${tab}|${todayString()}|${tab === 'all' ? `${taskListView().sort}|${taskListView().status}` : ''}`);
  if (tab === 'all') { renderTaskList(main, tab); return; }
  if (tab === 'lists') { renderTodoLists(main, tab); return; }
  // Search box at the top (her ask 2026-12-19, S22), the same box as All tasks.
  const search = searchLine('group-search', groupSearch);
  main.innerHTML = head(appData.tasks.length > 0) + libraryTabs(tab) + search + `<div class="lib-results">${groupResults()}</div>`;
}
/* A search bar with a large X beside it that clears the search and keeps the bar, no small x inside the box
   (Meal Rotation v872's Meal Groups search, her ask 2026-12-19). Used on Groups and All tasks. */
const TASK_NAME_HINT = 'What needs doing?'; // same hint in Quick add and the task editor (her note 2026-12-20)
function quickAddTabs(mode) {
  return `<div class="library-tabs" role="tablist">${[['task', 'Task'], ['pack', 'Packing list']].map(([k, t]) => `<button type="button" class="library-tab" role="tab" data-mode="${k}" aria-selected="${mode === k}">${t}</button>`).join('')}</div>`;
}
function repeatSwitch(on, hidden = false) { return `<label class="switch-option"${hidden ? ' hidden' : ''}><input type="checkbox" class="preference-switch" role="switch" data-field="repeat"${on ? ' checked' : ''}><span>Repeats</span></label>`; }
function searchLine(action, value, hint = 'Search tasks') {
  return `<div class="search-line"><input type="search" class="field-input tl-search" data-action-input="${action}" placeholder="${escapeHtml(hint)}" aria-label="${escapeHtml(hint)}" autocomplete="off" value="${escapeHtml(value)}">
    <button type="button" class="iconbtn search-clear" title="Clear search" aria-label="Clear search"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
}
// Keeps the box focused on press, so the X isn't hidden (by the blur) before the tap lands.
document.addEventListener('pointerdown', event => { if (event.target.closest('.search-clear')) event.preventDefault(); });
document.addEventListener('click', event => {
  const clear = event.target.closest('.search-clear'); if (!clear) return;
  const input = clear.parentElement.querySelector('input');
  input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); input.blur();
});
/* Search also finds sections by name (S107, her asks 2026-12-27 12:23 and 12:25 PM, like Meal Rotation's Meal Groups): every typed
   word starts a word of the name, 2 letters or more. A section found by name comes first and shows everything in it; the others show
   only what matches. All open; a tap folds one until the search changes. The same on Tasks, a trip's Pack and Master list pages and
   the master packing list. */
function sectionNameHit(name, query) {
  const words = s => String(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean), q = words(query), own = words(name);
  return q.join('').length > 1 && q.every(w => own.some(o => o.startsWith(w)));
}
// sections: [{ name, items, ... }]; hit(item) = the item itself matches. Adds named to the ones found by name.
function searchSections(sections, query, hit) {
  if (!query.trim()) return sections;
  const found = sections.map(s => { const named = sectionNameHit(s.name, query); return { ...s, named, items: named ? s.items : s.items.filter(hit) }; }).filter(s => s.items.length);
  return [...found.filter(s => s.named), ...found.filter(s => !s.named)];
}
const searchFolds = { q: '', closed: new Set() };
function searchFoldOpen(key, query) { if (searchFolds.q !== query) { searchFolds.q = query; searchFolds.closed.clear(); } return !searchFolds.closed.has(key); }
function toggleSearchFold(key) { searchFolds.closed.has(key) ? searchFolds.closed.delete(key) : searchFolds.closed.add(key); }
let groupSearch = '';   // the search box on Groups (screen state)
function groupResults() {
  const q = groupSearch.trim().toLowerCase(), open = readSet(OPEN_GROUPS_KEY);
  // Search also finds a task by its tags (tags are for filtering and search, never shown; her ask 2026-12-22).
  const hit = t => !q || t.name.toLowerCase().includes(q) || anyTags(appData, t).some(g => g.name.toLowerCase().includes(q)) || stepsOf(t).some(p => p.name.toLowerCase().includes(q));
  const finished = appData.tasks.filter(showsFinished), rest = appData.tasks.filter(t => !finished.includes(t));
  const live = rest.filter(t => !t.paused), paused = rest.filter(t => t.paused);
  const secs = [...RHYTHM_BUCKETS.map(([key, name]) => ({ id: `bucket:${key}`, key, name, items: live.filter(t => rhythmBucket(t) === key) })), { id: PAUSED_CARD, name: 'Paused', items: paused }, { id: COMPLETED_CARD, name: 'Completed', items: finished }].filter(s => s.items.length);
  const html = searchSections(secs, q, hit).map(s => { const on = q ? searchFoldOpen(s.id, q) : open.has(s.id); return s.key ? bucketCard(s.key, s.name, on, s.items) : bottomCard(s.id, s.name, on, s.items); }).join('');
  return html || (q ? '<p class="empty-note">No tasks match.</p>' : '<p class="empty-note">No tasks yet. Tap + to add one.</p>');
}
// Typing redraws only the results, so the keyboard stays up.
function handleGroupSearchInput(event) {
  if (!event.target.matches('[data-action-input=group-search]')) return false;
  groupSearch = event.target.value;
  const box = document.querySelector('.lib-results'); if (box) box.innerHTML = groupResults();
  return true;
}

// Paused tasks from every group sit in one Paused card at the bottom of Groups (her pick 2026-12-20, replacing the
// Active / Paused sections inside each group). It isn't a real section: no add.
// Finished one-time tasks sit in Completed below it, the latest first (S221).
const PAUSED_CARD = '__paused', COMPLETED_CARD = '__completed';
function bottomCard(id, name, isOpen, tasks) {
  const rows = id === COMPLETED_CARD ? sortByLastDone(tasks).reverse() : sortByLastDone(tasks, heldTask);
  let html = `<section class="group-card paused-card${isOpen ? ' open' : ''}" data-group-id="${id}">
    <div class="group-header"><button type="button" class="group-title" data-action="toggle-group" aria-expanded="${isOpen}">
      <strong><span class="group-name">${name}</span><span class="group-count"> (${tasks.length})</span></strong>${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>`;
  if (isOpen) html += `<div class="group-body"><div class="section-tasks">${rows.map(t => taskRow(t, true)).join('')}</div></div>`;
  return html + '</section>';
}
// A how-often section: title and count, a + that starts a task with that rhythm, and its tasks.
function bucketCard(key, label, isOpen, tasks) {
  // Pinned one-time tasks at the top (S234); one pinned here moves up once the page or a section is opened again.
  const rows = sortByLastDone(tasks, heldTask).sort((a, b) => heldTask(b).pinTop - heldTask(a).pinTop);
  let html = `<section class="group-card bucket-card${isOpen ? ' open' : ''}" data-group-id="bucket:${key}" data-bucket="${key}">
    <div class="group-header"><button type="button" class="group-title" data-action="toggle-group" aria-expanded="${isOpen}">
      <strong><span class="group-name">${label}</span><span class="group-count"> (${tasks.length})</span></strong>${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button>`;
  if (isOpen) html += `<button type="button" class="iconbtn group-edit" data-action="add-bucket" title="Add task" aria-label="Add a ${escapeHtml(label.toLowerCase())} task">${icon('plus')}</button>`;
  html += '</div>';
  if (isOpen) html += `<div class="group-body"><div class="section-tasks">${rows.map(t => taskRow(t, true)).join('')}</div></div>`;
  return html + '</section>';
}
// Edit tags (was Edit groups; her ask 2026-12-22: groups became tags). Opened from Settings > Master lists > Tags. Every tag
// as a plain line, 'Kitchen (5)'; a tap opens Edit tag; the + at the top right adds one (layout of Meal Rotation v905's Meal Groups pencil).
function openGroupsList() {
  let host = null;
  const draw = () => {
    if (!host) return;
    const list = [...appData.groups].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    host.innerHTML = '<p class="field-hint">Tap on a tag to edit it.</p>' + (list.length
      ? `<div class="group-pick-list">${list.map(g => `<button type="button" class="group-pick-row" data-group-row="${g.id}">${escapeHtml(`${g.name} (${groupTasks(appData, g.id).length})`)}${g.together ? '<small class="group-pick-note">Planned together</small>' : ''}</button>`).join('')}</div>`
      : '<p class="section-empty">No tags yet. Tap + to add one.</p>');
  };
  const dialog = openFormDialog({
    title: 'Edit tags', noSave: true, refresh: draw,
    build: body => {
      host = body; draw();
      const add = document.createElement('button'); add.type = 'button'; add.className = 'iconbtn group-pick-add'; add.title = 'New tag'; add.setAttribute('aria-label', 'New tag'); add.innerHTML = icon('plus');
      body.closest('.form-dialog-panel').append(add);
      body.closest('.form-dialog-panel').addEventListener('click', e => {
        const row = e.target.closest('[data-group-row]');
        // Edit tag and New tag open over the list, so Back, X, Save or Delete land back in it (her ask 2026-12-21).
        if (row) openGroupDialog(findGroup(row.dataset.groupRow), draw);
        else if (e.target.closest('.group-pick-add')) openGroupDialog(null, draw);
      });
    }
  });
  return dialog;
}

/* Weekday pills (her go 2026-12-21, like the day pills on Meal Groups cards): the days from today through the sixth day after it
   that the task is planned on and not done ('Today' for today), in that day's colour. Days past this week's end come from
   next week's preview, so once a day is over its pill moves on to next week's (her ask 2026-12-27, S141). Every day tasks get none. */
const PILL_DAYS = 7;
let pillPreview;   // next week's preview, worked out once for a whole list of rows
function nextWeekForPills(today) {
  if (pillPreview === undefined) { pillPreview = previewNextWeek(appData, today); queueMicrotask(() => { pillPreview = undefined; }); }
  return pillPreview;
}
function plannedDates(task) {
  const week = appData.week, today = localDateString(); if (!week || task.paused || isEveryDayTask(task)) return [];
  const todayIdx = daysBetween(week.weekStart, today), last = addDays(today, PILL_DAYS - 1);
  if (todayIdx < 0 || todayIdx > 6) return [];
  const datesOf = w => (w?.entries || []).filter(e => e.taskId === task.id && !e.done && !e.skipped).map(e => addDays(w.weekStart, e.day));
  return [...new Set([...datesOf(week), ...(todayIdx ? datesOf(nextWeekForPills(today)) : [])])].filter(d => d >= today && d <= last).sort();
}
function dayPills(task) {
  // A date after those seven days shows as that date, like the planned dates on Meal Rotation's Meal Groups (v1106).
  const today = localDateString(), days = plannedDates(task), set = laterDate(appData, task), later = set > addDays(today, PILL_DAYS - 1) ? set : null; if (!days.length && !later) return '';
  return `<span class="task-day-pills">${days.map(d => `<span class="task-day-pill day-${weekdayOf(d)}">${d === today ? 'Today' : WEEKDAYS[weekdayOf(d)].slice(0, 3)}</span>`).join(' ')}${later ? ` <span class="task-day-pill day-${weekdayOf(later)}">${MONTHS[parseDate(later).getMonth()]} ${parseDate(later).getDate()}</span>` : ''}</span>`;
}
// A task's note, shown wherever the task is open (her go 2026-12-23).
// named: Today, where nothing else says what it is, starts it with Note: (S292, her ask 2026-12-30).
function taskNoteHtml(task, named = false) { return task?.notes ? `<p class="task-note">${named ? '<b>Note:</b> ' : ''}${escapeHtml(task.notes)}</p>` : ''; }
function taskRow(task, showGroup = false) {
  const isOpen = openTaskRow === task.id, name = escapeHtml(task.name), long = longNote(appData, task, todayString());   // S235
  const done = task.parts.length && task.parts.some(p => p.lastDone) && task.parts.some(p => !p.lastDone)
    ? 'In progress' : friendlyDate(taskLastDone(task));
  // A closed row is just its name, like Meal Groups, plus 'Last done: … · N min' when Show last done dates is on (her asks 2026-12-22).
  let html = `<div class="task-row${isOpen ? ' open' : ''}" data-task-id="${task.id}">
    <div class="task-name-line">${withNoteMark(`<button type="button" class="task-name" data-action="toggle-task">${name}</button>`, task)}${task.paused ? '' : dayPills(task)}${task.pinTop && !isOpen && canPin(appData, task) ? `<button type="button" class="iconbtn task-pin-mark" data-action="pin-task" title="Unpin" aria-label="Unpin ${name}">${icon('pinOn')}</button>` : ''}
      <button type="button" class="iconbtn task-toggle" data-action="toggle-task" aria-expanded="${isOpen}" title="Task actions" aria-label="Task actions for ${name}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>
    ${isOpen ? `<div class="task-summary">${[taskSummary(task, isRepeating(task)), long].filter(Boolean).join(' · ').split(' · ').map(b => `<span class="tl-bit">${escapeHtml(b)}</span>`).join(' · ')}</div>
    <button type="button" class="task-last-done" data-action="edit-last-done" aria-label="Edit last done date for ${name}">Last done: <u>${escapeHtml(done)}</u></button>`
      // Closed with Show last done dates on: one line, 'Last done: Never · 30 min' (her ask 2026-12-22 8:12 PM).
      : displaySetting('showLastDone') ? `<div class="task-closed-line"><button type="button" class="task-last-done" data-action="edit-last-done" aria-label="Edit last done date for ${name}">Last done: <u>${escapeHtml(done)}</u></button>${displaySetting('showMinutes') && taskMinutes(task) ? `<span class="task-closed-min"> · ${taskMinutes(task)} min</span>` : ''}${long ? `<span class="task-closed-min"> · ${long}</span>` : ''}</div>` : long ? `<div class="task-closed-line">${[displaySetting('showMinutes') ? minutesText(taskMinutes(task)) : '', long].filter(Boolean).join(' · ')}</div>` : ''}`;
  if (isOpen) {
    const pinned = longText(appData, task, todayString()) || pinText(appData, task, todayString()); if (pinned) html += `<p class="field-hint spare-note">${escapeHtml(pinned)}</p>`;
    const finished = showsFinished(task), isDone = finished || taskLastDone(task) === todayString(), links = linksBox(task), pause = task.paused ? ['resume', 'Resume'] : ['pause', 'Pause'];
    // The same order as on This Week (ACTION_ORDER in js/week.js, S323), Resume in Done's place. Deleting is the trash can in Edit task (S325).
    const pauseButton = `<button type="button" class="task-action" data-action="${pause[0]}">${icon(pause[0])}<span>${pause[1]}</span></button>`;
    html += `<div class="task-actions">
      <button type="button" class="task-action" data-action="edit-task">${icon('edit')}<span>Edit task</span></button>
      ${!task.paused || finished ? `<button type="button" class="task-action" data-action="${isDone ? 'not-done-today' : 'done-today'}">${icon(isDone ? 'undo' : 'check')}<span>${isDone ? 'Not done' : 'Done'}</span></button>` : ''}
      ${task.paused && !finished ? pauseButton : ''}
      <button type="button" class="task-action" data-action="notes">${icon('note')}<span>Notes</span></button><button type="button" class="task-action" data-action="tags">${icon('tag')}<span>Tags</span></button>
      ${task.paused || finished ? '' : pauseButton}
      ${task.paused || (isRepeating(task) && isEveryDayTask(task)) ? '' : isRepeating(task) && (plannedDates(task).length || laterDate(appData, task)) ? `<button type="button" class="task-action" data-action="schedule">${icon('move')}<span>Reschedule</span></button>` : `<button type="button" class="task-action" data-action="schedule">${icon('week')}<span>Schedule</span></button>`}
      ${canPin(appData, task) ? `<button type="button" class="task-action" data-action="pin-task" aria-pressed="${!!task.pinTop}">${icon(task.pinTop ? 'pinOn' : 'pin')}<span>${task.pinTop ? 'Unpin' : 'Pin'}</span></button>` : ''}${canSplit(appData, task, todayString()) ? `<button type="button" class="task-action" data-action="split-task">${icon('split')}<span>Split it up</span></button>` : ''}</div>`;
    html += links + stepsBox(task, `t:${task.id}`, !finished);
  }
  return html + '</div>';
}

/* ---------- changes ---------- */
// Opening a section closes the others, like Meal Groups (her ask 2026-12-21).
function setGroupOpen(id, open) { const s = open ? new Set() : readSet(OPEN_GROUPS_KEY); open ? s.add(id) : s.delete(id); writeSet(OPEN_GROUPS_KEY, s); }

function findTask(id) { return appData.tasks.find(t => t.id === id); }
function findGroup(id) { return appData.groups.find(g => g.id === id); }

function setTaskPaused(id, paused) {
  const task = findTask(id); if (!task) return;
  if (commitChange(paused ? 'Pause task' : 'Resume task', d => { const t = touch(Object.assign(d.tasks.find(x => x.id === id), { paused })); if (!paused) placeResumed(d, t, todayString()); })) {
    showUndoToast(`${task.name} ${paused ? 'paused' : movedToText([task])}`);
  }
}

function deleteTask(id) {
  const task = findTask(id); if (!task) return false;
  if (!commitChange('Delete task', d => { d.tasks = d.tasks.filter(t => t.id !== id); })) return false;
  if (openTaskRow === id) openTaskRow = null;
  showUndoToast(`${task.name} deleted`);
}

// Deleting a tag takes it off its tasks; the tasks stay (since tags, 2026-12-22; deleting a group used to delete its tasks).
function deleteGroup(id) {
  const group = findGroup(id); if (!group) return false;
  if (!commitChange('Delete tag', d => { d.groups = d.groups.filter(g => g.id !== id); for (const t of d.tasks) if (hasTag(t, id)) { for (const x of [t, ...stepsOf(t)]) if ((x.tags || []).includes(id)) touch(x).tags = x.tags.filter(y => y !== id); touch(t); } })) return false;
  showUndoToast(`${group.name} deleted`);
}

/* ---------- dialogs ---------- */
function textField(label, value = '', attrs = '') {
  return `<label class="field"><span class="field-label">${label}</span><input type="text" class="field-input" value="${escapeHtml(value)}" ${attrs}></label>`;
}

const capitalize = t => t.charAt(0).toUpperCase() + t.slice(1);
// A field heading with a + on the right, like Meal Rotation's To-dos heading (her ask 2026-12-19).
function editorHead(title, action, label) {
  return `<div class="field-head"><span class="field-label">${escapeHtml(title)}</span><button type="button" class="iconbtn cal-head-add" data-action="${action}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${icon('plus')}</button></div>`;
}
/* One step in its own small window, like Meal Rotation's Add to-do / Edit to-do (her ask 2026-12-19). Nothing is
   saved here; the task editor saves its steps with the task. */
function openStepDialog(step, onSave, onDelete = null) {
  const dialog = openFormDialog({
    title: step ? 'Edit step' : 'Add step', saveLabel: 'Save step', deleteLabel: 'Delete step',
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<input type="text" class="field-input" data-step="name" aria-label="Step name" placeholder="Step name" value="${escapeHtml(step?.name || '')}">
        <div class="prep-numbers"><input type="number" class="field-input field-number" data-step="minutes" inputmode="numeric" min="0" max="600" aria-label="Minutes (optional)" placeholder="–" value="${step?.minutes ?? ''}"><span class="field-word">minutes (optional)</span></div>`;
    },
    onSave: () => {
      const q = k => dialog.panel.querySelector(`[data-step=${k}]`).value.trim();
      const name = q('name'), m = q('minutes'), minutes = m === '' ? null : Number(m);
      if (!name) throw Error('Give the step a name.');
      if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 0 && minutes <= 600)) throw Error('Minutes go from 0 to 600, or leave them empty.');
      onSave({ name, minutes });
    },
    onDelete: step && onDelete ? () => { onDelete(); return true; } : null
  });
  return dialog;
}
// One tag: its name and Plan together, which puts its tasks on the same day where possible (S132, `togetherKey` in js/tasks.js) (tags have no weekly switch; one-time vs repeating is on each task since 2026-12-22).
function openGroupDialog(group = null, after = null, startOn = false) { // after(tagId) runs once a change is saved; startOn: a new tag with Plan together on (S205)
  const dialog = openFormDialog({
    title: group ? 'Edit tag' : 'New tag', deleteLabel: 'Delete tag',
    build: body => { body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Tag name" placeholder="Tag name" value="${escapeHtml(group?.name || '')}">
      <label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="together"${group?.together || (!group && startOn) ? ' checked' : ''}><span>Plan these tasks together</span></label>
      <p class="field-hint" data-together-hint>Tasks with this tag go on the same day when they can, like everything upstairs. Set days, exact dates and linked tasks still come first. It starts with your next plan, or tap Re-plan on This Week.</p>`;
      dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-together-hint]'), 'tag-together'); },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim().replace(/\s+/g, ' ');
      if (!name) throw Error('Give the tag a name.');
      if (appData.groups.some(g => g.id !== group?.id && tagKey(g.name) === tagKey(name))) throw Error('You already have a tag with that name.');
      const together = dialog.panel.querySelector('[data-field=together]').checked;
      if (group) {
        if (name === group.name && together === !!group.together) return true;
        const ok = commitChange('Edit tag', d => { touch(Object.assign(d.groups.find(g => g.id === group.id), { name, together })); });
        if (ok) after?.(group.id); return ok;
      }
      const created = Object.assign(makeGroup(name), together ? { together } : {});
      if (!commitChange('Add tag', d => { d.groups.push(created); d.settings.setupDone = true; })) return false;
      renderView(); after?.(created.id);
    },
    onDelete: group ? () => { const ok = deleteGroup(group.id); if (ok !== false) after?.(null); return ok; } : null
  });
}

// The Schedule choice: a drop-down that starts the sentence, 'About every 2 weeks' (S207, her pick 2026-12-28; three buttons
// since D15), with a plain line below saying what will happen. Only what the picked one needs shows.
const SCHEDULE_CHOICES = [['turn', 'About every'], ['interval', 'Exactly every'], ['days', 'On set days'], ['after', 'After another task']];   // after: S338, task.after
const scheduleWord = mode => SCHEDULE_CHOICES.find(([k]) => k === mode)[1];
// One setting on one line, its value on the right; a tap opens it (S207: nothing hidden, her S160 rule, but calmer).
const settingLine = (label, button, attrs) => `<div class="field" data-weekly-only ${attrs}><div class="field-row setting-line"><span class="field-label">${label}</span>${button}</div></div>`;
const dateButton = (field, value) => `<button type="button" class="field-input field-picker" data-field="${field}" data-value="${value}"><span class="field-picker-text"></span>${icon('week')}</button>`;
const activeMonthsText = months => monthsText(months) || 'All year';
/* The On line of an Exactly every task (S209, her yes 2026-12-28): the same date, or a weekday in the weeks of the month she
   picks. From weeks it offers the months too, so the first Friday can be found there; picking one makes it every 1 month.
   onPick(unit, monthWeeks or null). */
function openMonthDayDialog({ unit, every, start, monthWeeks }, onPick) {
  const day = Number(start.slice(8, 10)), wd = WEEKDAYS[weekdayOf(start)];
  let kind = unit === 'week' ? 'week' : monthWeeks ? 'weeks' : 'date';
  const weeks = { days: monthWeeks ? [...weekdaysOf(monthWeeks)] : [weekdayOf(start)], weeks: [...(monthWeeks?.weeks || [weekOfMonth(start)])] };
  const missing = () => !weeks.days.length ? 'Pick at least one weekday.' : !weeks.weeks.length ? 'Pick at least one week.' : '';
  const rows = [...(unit === 'week' ? [['week', every === 1 ? `Every ${wd}` : `Every ${every} weeks on ${wd}`]] : []),
    ['date', unit === 'year' ? `${MONTHS[Number(start.slice(5, 7)) - 1]} ${day}` : `The ${ordinal(day)} of the month`], ['weeks', 'A weekday, like the first Friday']];
  return openFormDialog({
    title: 'Which day?', saveLabel: 'Use this day',
    build: body => {
      body.classList.add('task-editor');
      const draw = () => {
        const to = unit === 'week' ? 'month' : unit, n = unit === 'week' ? 1 : every;
        body.innerHTML = `<div class="radio-picks stacked" role="group" aria-label="Which day?">${rows.map(([k, t]) => `<button type="button" class="radio-pick" data-day-kind="${k}" aria-pressed="${kind === k}">${t}</button>`).join('')}</div>
          ${kind === 'weeks' ? `<div class="field"><span class="field-label">Weekdays</span>${dayCircles('week-day', weeks.days)}</div>
          <div class="field"><span class="field-label">Weeks of the month</span><div class="week-chips">${Object.entries(WEEK_WORDS).map(([k, t]) => `<button type="button" class="month-chip" data-month-week="${k}" aria-pressed="${weeks.weeks.includes(Number(k))}">${capitalize(t)}</button>`).join('')}</div>
          <p class="sched-summary" role="status">${missing() || `${rhythmText({ every: n, unit: to })} ${monthDayText(start, to, makeMonthWeeks(weeks.days, weeks.weeks))}`}</p></div>` : ''}`;
      };
      body.addEventListener('click', event => {
        const b = event.target.closest('[data-day-kind],[data-week-day],[data-month-week]'); if (!b) return;
        const { dayKind, weekDay, monthWeek } = b.dataset;
        if (dayKind) kind = dayKind;
        else if (weekDay !== undefined) { const n = Number(weekDay); weeks.days = weeks.days.includes(n) ? weeks.days.filter(x => x !== n) : [...weeks.days, n]; }
        else { const n = Number(monthWeek); weeks.weeks = weeks.weeks.includes(n) ? weeks.weeks.filter(x => x !== n) : [...weeks.weeks, n].sort((a, c) => a - c); }
        draw();
        body.querySelector(dayKind ? `[data-day-kind="${dayKind}"]` : weekDay !== undefined ? `[data-week-day="${weekDay}"]` : `[data-month-week="${monthWeek}"]`).focus({ preventScroll: true });
      });
      draw();
    },
    onSave: () => {
      if (kind === 'weeks' && missing()) throw Error(missing());
      onPick(kind === 'week' || unit !== 'week' ? unit : 'month', kind === 'weeks' ? makeMonthWeeks(weeks.days, weeks.weeks) : null);
    }
  });
}
/* Active months: the twelve months as chips; the check keeps them. */
function openMonthsDialog(picked, onPick) {
  const dialog = openFormDialog({
    title: 'Active months',
    build: body => {
      body.innerHTML = `<p class="field-hint">Tap a month to turn it on or off.</p><div class="month-chips">${MONTHS.map((m, i) => `<button type="button" class="month-chip" data-month="${i + 1}" aria-pressed="${picked.includes(i + 1)}">${m}</button>`).join('')}</div>`;
      body.addEventListener('click', event => { const chip = event.target.closest('.month-chip'); if (chip) chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true')); });
    },
    onSave: () => {
      const months = [...dialog.panel.querySelectorAll('.month-chip[aria-pressed=true]')].map(b => Number(b.dataset.month));
      if (!months.length) throw Error('Pick at least one month.');
      onPick(months);
    }
  });
}
function scheduleMode(task) { return afterOf(task) ? 'after' : task.kind === 'always' || task.kind === 'pinned' ? 'days' : task.kind === 'interval' ? 'interval' : 'turn'; }
// Day circles in the day colours, copied from Meal Rotation's onboarding 'Which nights do you cook?' row
// (obDayRow / .onboarding-cook-days): picked days filled, the others struck through with a dashed edge.
function dayCircles(attr, picked) {
  return `<div class="day-circles">${SHORT_DAYS.map((d, i) => `<button type="button" class="day-circle day-circle-${i}" data-${attr}="${i}" aria-label="${WEEKDAYS[i]}" aria-pressed="${picked.includes(i)}">${d}</button>`).join('')}</div>`;
}

// Who does it (her go 2026-12-23): Me, or someone from Settings > People ('' = her). The one marked 'This is me' isn't listed twice.
function doerValue(id) { return taskHelper(appData, { who: id }) ? id : ''; }
function doerText(id) { return helperName(appData, { who: id }) || 'Me'; }
function doerChoices() { return [{ value: '', label: 'Me' }, ...peopleList(appData).filter(p => !p.me).map(p => ({ value: p.id, label: p.name }))]; }
function pickDoer(picker, after) {
  const set = id => { picker.dataset.value = id; picker.querySelector('.field-picker-text').textContent = doerText(id); picker.setAttribute('aria-label', `Who does it?: ${doerText(id)}`); after(); };
  openChoiceDialog({ title: 'Who does it?', choices: [...doerChoices(), { value: '+', label: 'Add a person…' }], value: picker.dataset.value, onPick: id => {
    if (id !== '+') { set(id); return; }
    const had = new Set(peopleList(appData).map(p => p.id));
    afterDialogClosed(() => openPersonDialog(null, () => { const p = peopleList(appData).find(x => !had.has(x.id)); if (p) set(doerValue(p.id)); }));
  } });
}
// Notes and Who does it, in every task window. Every field shows: no More options fold (S155, S160, her asks 2026-12-27).
function whoField(draft) {
  return showsWho(appData) ? `<div class="field"><span class="field-label">Who does it?</span>${pickerButton('who', doerValue(draft.who), doerText(draft.who), 'Who does it?')}<p class="field-hint" data-who-hint>Someone else’s tasks don’t use up your weekly time.</p></div>` : '';
}
// Who is picked in the window; with the field turned off (S127) the task keeps who it had.
function pickedWho(body, draft) { const f = body.querySelector('[data-field=who]'); return f ? f.dataset.value : draft.who || ''; }
/* S287 (her ask 2026-12-30): the windows that add or edit a task have its name and schedule only. Steps, links, notes and tags are on its
   card: two bars and two icons. */
// partId: one step's own note (S298); the task's note is then shown above the box.
function openNotesDialog(task, partId = null) {
  const part = partId && stepsOf(task).find(p => p.id === partId), now = (part || task).notes || ''; if (partId && !part) return;
  // Deleted, by the trash or by clearing the box, it says so with Undo (S300).
  const save = text => { const saved = commitChange(text ? 'Edit notes' : 'Delete notes', d => { const t = d.tasks.find(x => x.id === task.id), on = part ? stepsOf(t).find(p => p.id === partId) : t; if (text) on.notes = text; else delete on.notes; if (part) touch(on); validateTask(touch(t), d.groups); }); if (saved && !text) afterDialogClosed(() => showUndoToast('Note deleted')); return saved; };
  const dialog = openFormDialog({
    title: 'Notes', label: `Notes for ${part ? `${task.name}: ${part.name}` : task.name}`, saveLabel: 'Save notes', deleteLabel: 'Delete notes',
    build: body => {
      body.dataset.barCheck = 'keyboard'; body.classList.add('task-editor');
      body.innerHTML = `${part && task.notes ? `<p class="field-hint whole-note">Note for the whole task: ${escapeHtml(task.notes)}</p>` : ''}<textarea class="field-input field-notes" data-field="notes" rows="4" maxlength="1000" aria-label="Notes" placeholder="Like the filter size or which cleaner to use">${escapeHtml(now)}</textarea>`;
    },
    onSave: () => { const text = dialog.panel.querySelector('[data-field=notes]').value.trim(); return text === now ? true : save(text); },
    onDelete: now ? () => save('') : null
  });
  return dialog;
}
// partId: one step's own tags (S297). A step without any is planned with its task's.
function openTagsDialog(task, partId = null) {
  const part = partId && stepsOf(task).find(p => p.id === partId); if (partId && !part) return;
  const was = taskTags(appData, part || task).map(g => g.name), whole = part ? taskTags(appData, task).map(g => g.name) : [];
  return openTagPicker(part ? `${task.name}: ${part.name}` : task.name, was, names => names.length === was.length && names.every((n, i) => n === was[i]) ? true
    : commitChange('Edit tags', d => { const t = touch(d.tasks.find(x => x.id === task.id)), on = part ? touch(stepsOf(t).find(p => p.id === partId)) : t; on.tags = tagIdsFor(d, names); if (part && !on.tags.length) delete on.tags; }),
    whole.length ? `Tags for the whole task: ${whole.join(', ')}` : '');
}
// A task's row on This Week and How often: a small note icon right after its name when it has a note, like Needs Adjusting in Smorgas Board. A tap opens the note.
// part: the step the row is for. Its own note comes first (S298); only = a step under its task, so the task's note isn't shown again.
function withNoteMark(nameHtml, task, part = null, only = false) {
  const own = part?.notes, on = own || (!only && task?.notes); if (!on) return nameHtml;
  return `<div class="name-with-note">${nameHtml}<button type="button" class="iconbtn note-mark" data-action="notes"${own ? ` data-step="${escapeHtml(part.id)}"` : ''} title="Notes" aria-label="Notes for ${escapeHtml(own ? `${task.name}: ${part.name}` : task.name)}">${icon('note')}</button></div>`;
}
// With steps, the minutes box is the whole task; when every step has minutes it shows their total and can't be typed in.
function showStepMinutes(body, parts, note = '', turns = null) {
  if (turns) { parts = turns.turnSteps.every(p => p.minutes !== null) ? [nextSteps(turns)[0]] : []; note = note || '(one step)'; }   // S340: the time of one turn
  const box = body.querySelector('[data-field=minutes]'), allTimed = parts.length > 0 && parts.every(p => p.minutes !== null);
  if (allTimed) box.value = parts.reduce((sum, p) => sum + p.minutes, 0);
  box.readOnly = allTimed; body.querySelector('[data-minutes-optional]').hidden = allTimed;
  body.querySelector('[data-minutes-note]').textContent = allTimed ? '(from the steps)' : note || (parts.length ? '(whole task)' : '');
}
const stepsText = parts => parts.length ? (parts.length === 1 ? '1 step' : `${parts.length} steps`) : '';
// S235: under How long, while a task is typed in or changed, that it is longer than any of her days (longNote in js/plan.js). task: as the window has it now.
const LONG_FIELD = '<p class="field-hint" data-long-note role="status" hidden></p>';
function showLongNote(body, task) {
  const el = body.querySelector('[data-long-note]'), text = task ? longNote(appData, task, todayString()) : '';
  el.hidden = !text; el.textContent = text && `${text}.${canSplit(appData, task, todayString()) ? ' Once it’s saved, you can split it up on Tasks.' : ''}`;
}
function wireTaskTips(body) {
  const panelEl = body.closest('.form-dialog-panel');
  body.querySelectorAll('[data-sched-note]').forEach(el => dismissibleTip(panelEl, el, `task-sched-${el.dataset.schedNote}`));
  dismissibleTip(panelEl, body.querySelector('[data-who-hint]'), 'task-who');
}
// quick: opened from Quick add's Repeats switch (her notes 2026-12-20): same title, tabs and switch on top, so it feels like one
// window; the switch back off, or the Packing list tab, returns to Quick add with the name and minutes carried over.
// quick: as Quick add's repeat form: { trips, date, list as in openQuickAdd, always: it has to repeat, so no Repeats switch (S354) }.
function openTaskDialog(task = null, groupId = null, preset = {}, quick = null) {
  const draft = clone(task || makeTask({ groupId, ...preset }));
  const linksWas = task ? linkRows(appData, draft) : [], follows = linksWas.filter(r => r.kind === 'lead');   // its links are changed on its card (js/links.js); here only a new schedule can take some off
  const afterWas = afterOf(draft), afterMain = afterWas && findTask(afterWas.taskId), hadWas = afterWas && task ? afterCount(appData, draft) : 0;   // S338
  let readForm = null;
  const dialog = openFormDialog({
    title: quick ? 'Quick add' : task ? 'Edit task' : 'New task', deleteLabel: 'Delete task',
    build: body => {
      body.dataset.barCheck = 'keyboard'; // the check above the keyboard only closes the keyboard here (S139, S158, js/dialogs.js)
      body.classList.add('task-editor'); // headings like Meal Rotation's recipe editor (To-dos, Notes), her note 2026-12-19
      body.innerHTML = `${quick?.trips ? quickAddTabs('task') : ''}
        <label class="field"><span class="field-label">Task</span><input type="text" class="field-input" data-field="name" aria-label="Task name" placeholder="${TASK_NAME_HINT}" value="${escapeHtml(draft.name)}"></label>
        <label class="field" data-minutes-field><span class="field-label">How long does it take you? <span class="field-note" data-minutes-note></span></span><span class="field-row"><input type="number" class="field-input field-number" data-field="minutes" inputmode="numeric" min="0" max="600" aria-label="Minutes (optional)" placeholder="–" value="${task || preset.minutes != null ? draft.minutes : ''}"><span class="field-word">min <span class="field-note" data-minutes-optional>(optional)</span></span></span></label>${LONG_FIELD}
        ${repeatSwitch(quick ? true : isRepeating(draft), !!quick?.always)}
        <div class="field" data-weekly-only><span class="field-label">Schedule</span>
          <div class="field-row sched-row">${pickerButton('sched', scheduleMode(draft), scheduleWord(scheduleMode(draft)), 'Schedule')}
            <span class="sched-often" data-often-field><input type="number" class="field-input field-number" data-field="every" inputmode="numeric" min="1" max="999" aria-label="How many" value="${draft.kind === 'pinned' ? 1 : draft.every}">
            ${pickerButton('unit', draft.kind === 'pinned' ? 'week' : draft.unit, (draft.kind === 'pinned' ? 'week' : draft.unit) + 's', 'Days, weeks, months or years')}</span></div>
          <p class="sched-summary" data-sched-ask role="status" hidden></p>${['turn', 'interval', 'days', 'after'].map(k => `<p class="field-hint sched-summary" data-sched-note="${k}" role="status" hidden><span data-sched-summary></span><span data-sched-how></span></p>`).join('')}</div>
        <p class="field-hint" data-links-lost role="status" hidden>${escapeHtml(follows.length ? `Saving takes off its link to ${orList(follows.map(r => linkRowName(appData, r))).replace(/ or ([^,]*)$/, ' and $1')}. Only “About every” tasks can follow another task.` : '')}</p>
        <div class="field" data-weekly-only data-sched="after"><span class="field-label">Which task to count</span>${pickerButton('after-task', afterWas?.taskId || '', afterMain?.name || 'Pick a task', 'Which task to count')}</div>
        ${settingLine('Times it’s done', `<input type="number" class="field-input field-number" data-field="after-times" inputmode="numeric" min="1" max="500" aria-label="Times it’s done" value="${afterWas?.times ?? 10}">`, 'data-sched="after"')}
        ${settingLine('Done so far', `<input type="number" class="field-input field-number" data-field="after-had" inputmode="numeric" min="0" max="500" aria-label="Done so far" value="${hadWas}">`, 'data-sched="after"')}
        <label class="switch-option" data-weekly-only data-sched="after" data-after-each><input type="checkbox" class="preference-switch" role="switch" data-field="after-each"${!afterWas || afterWas.each ? ' checked' : ''}><span>Count each step as one time</span></label>
        <div class="field" data-weekly-only data-sched="turn after"><span class="field-label">When <span class="field-note" data-turn-note></span></span>
          <p class="field-hint" data-turn-hint>Select which days the app can schedule this task on.</p>${dayCircles('turn-day', draft.kind === 'turn' ? taskDays(draft) : [0, 1, 2, 3, 4, 5, 6])}</div>
        ${settingLine('In a full week', pickerButton('full-week', fullWeek(draft), FULL_WEEK.find(x => x[0] === fullWeek(draft))[1], 'In a full week'), 'data-sched="turn after"')}
        <div class="field" data-weekly-only data-sched="days"><span class="field-label">When <span class="field-note" data-days-note></span></span>${dayCircles('set-day', draft.kind === 'always' ? taskDays(draft) : draft.kind === 'pinned' ? pinnedDays(draft) : [weekdayOf(todayString())])}</div>
        ${settingLine('Starting', dateButton('start', draft.startDate || todayString()), 'data-sched="interval"')}
        ${settingLine('On', pickerButton('month-day', '', '', 'Which day'), 'data-sched="interval" data-month-day-field')}
        ${settingLine('Ends', dateButton('until', draft.until || ''), 'data-sched="interval"')}
        ${settingLine('Active months', pickerButton('months', '', '', 'Active months'), '')}
        <div class="field" data-once-only><span class="field-label">When</span><div class="field-row">
          <button type="button" class="field-input field-picker" data-field="due" data-value="${oneTimeDate(appData, draft) || ''}"><span class="field-picker-text"></span>${icon('week')}</button>
          <button type="button" class="iconbtn when-clear" data-due-clear title="No date" aria-label="No date">${icon('close')}</button></div></div>
        ${whoField(draft)}
        <div class="field" data-weekly-only data-keep-off>${[['noTrips', 'during trips'], ['noCompany', 'during company'], ['noHolidays', 'on holidays']].map(([k, w]) => `<label class="switch-option" data-keep-off-row="${k}"><input type="checkbox" class="preference-switch" role="switch" data-field="${k}"${draft[k] ? ' checked' : ''}><span>Don’t schedule ${w}</span></label>`).join('')}</div>
        ${weatherTown(appData) || draft.outdoor ? `<label class="switch-option" data-outdoor-row><input type="checkbox" class="preference-switch" role="switch" data-field="outdoor"${draft.outdoor ? ' checked' : ''}><span>Outdoor task: plan it on a dry day</span></label>` : ''}${quick?.list?.extra?.() || ''}`;   // O25, js/weather.js
      // Which of the three switches the picked schedule has (S137): both are on every repeating task (S146, her ask
      // 2026-12-27; the company one on Every day tasks too since S176, where Keep doing in the Company list shows it as well). The trip one
      // follows the schedule's default, on for Roughly without Must get done, until she sets it by hand.
      let tripsByHand = draft.noTrips !== undefined;
      let fullByHand = !!afterWas || !!fullWeek(draft);
      const fullPick = () => body.querySelector('[data-field=full-week]').dataset.value;
      const flexible = () => ['turn', 'after'].includes(mode()), tripsStart = () => flexible() && fullPick() !== 'must';
      body.addEventListener('change', event => { if (event.target.matches('[data-field=noTrips]')) tripsByHand = event.target.checked !== tripsStart(); });
      const keepOffShown = () => body.querySelector('[data-field=repeat]').checked;
      const keepOffOn = k => keepOffShown() && body.querySelector(`[data-field=${k}]`).checked;
      let months = draft.months.length ? [...draft.months] : MONTHS.map((m, i) => i + 1);
      const circles = name => [...body.querySelectorAll(`[data-${name}][aria-pressed=true]`)].map(b => Number(b.dataset[name === 'turn-day' ? 'turnDay' : 'setDay']));
      const mode = () => body.querySelector('[data-field=sched]').dataset.value;
      const setPicker = (field, value, text, label) => { const b = body.querySelector(`[data-field=${field}]`); b.dataset.value = value; b.querySelector('.field-picker-text').textContent = text; b.setAttribute('aria-label', `${label}: ${text}`); };
      let monthWeeks = draft.monthWeeks || null;   // kept as picked while the date or the unit changes
      // The On line: 'Saturday' for weeks, 'The 1st' or 'Third and fourth Thursday' for months and years.
      const showMonthDays = () => {
        const unit = body.querySelector('[data-field=unit]').dataset.value, start = body.querySelector('[data-field=start]').dataset.value, day = Number(start.slice(8, 10));
        const shown = mode() === 'interval' && unit !== 'day'; body.querySelector('[data-month-day-field]').hidden = !shown; if (!shown) return;
        setPicker('month-day', unit === 'week' ? 'week' : monthWeeks ? 'weeks' : 'date', unit === 'week' ? WEEKDAYS[weekdayOf(start)] : monthWeeks ? capitalize(weeksText(monthWeeks)) : unit === 'year' ? `${MONTHS[Number(start.slice(5, 7)) - 1]} ${day}` : `The ${ordinal(day)}`, 'Which day');
      };
      // The sentence under the drop-down: 'About every 6 months, any day', 'Every Tue and Thu', 'Every 6 months, starting Jan 1'.
      const summary = () => {
        const every = Number(body.querySelector('[data-field=every]').value) || 1, unit = body.querySelector('[data-field=unit]').dataset.value;
        const often = rhythmText({ every, unit }), list = d => d.length === 7 ? 'any day' : daysText({ days: d }).replace(/, ([^,]*)$/, ' and $1');
        if (mode() === 'days') { const d = circles('set-day'); return !d.length ? 'Pick at least one day.' : d.length === 7 ? 'Every day' : `Every ${list(d)}`; }
        if (mode() === 'interval') { // her wording 2026-12-19; which day of the month since 2026-12-27
          const start = body.querySelector('[data-field=start]').dataset.value;
          return `${often}${['month', 'year'].includes(unit) ? ' ' + monthDayText(start, unit, monthWeeks) : ''}, starting ${friendlyDate(firstTurn({ unit, startDate: start, monthWeeks }))}`;
        }
        const d = circles('turn-day'); if (!d.length) return 'Pick at least one day.';
        if (mode() === 'after') { const main = findTask(afterNow().taskId), n = afterNow().times; return !main ? 'Pick the task to count.' : `After ${main.name} is done ${n} ${n === 1 ? 'time' : 'times'}, ${d.length === 7 ? 'any day' : 'on ' + list(d)}`; }
        return `About ${every === 1 ? `once a ${unit}` : often.replace(/^E/, 'e')}, ${d.length === 7 ? 'any day' : 'on ' + list(d)}`;
      };
      // S272 (her wording 2026-12-30 3:09 PM for About every): how the app plans each kind; every kind's note closes on its own.
      const howPlanned = () => {
        if (mode() === 'after') return 'The app then puts it on your week. Checking it off starts the count over.';
        if (mode() === 'turn') return 'The app plans flexible tasks like this from their last done date. The most overdue ones are scheduled first.';
        const late = 'If you miss it, it stays on your list until it’s done.', n = circles('set-day').length;
        if (mode() === 'interval') return `It always goes on that date, even in a full week. ${late}`;
        return n >= 6 ? 'It shows with your daily tasks. If you miss a day, it isn’t carried over.' : `It always goes on ${n === 1 ? 'that day' : 'those days'}, even in a full week. ${late}`;
      };
      // What is picked for After another task (S338).
      const afterNow = () => ({ taskId: body.querySelector('[data-field=after-task]').dataset.value, times: Number(body.querySelector('[data-field=after-times]').value), had: Number(body.querySelector('[data-field=after-had]').value), each: body.querySelector('[data-field=after-each]').checked });
      const showSummary = () => {
        const text = summary(), ask = text.startsWith('Pick '), line = body.querySelector('[data-sched-ask]'); line.hidden = !ask; line.textContent = ask ? text : '';   // still asked with the note closed
        body.querySelectorAll('[data-sched-note]').forEach(el => {
          el.hidden = ask || el.dataset.schedNote !== mode(); if (el.hidden) return;
          el.querySelector('[data-sched-summary]').textContent = text; el.querySelector('[data-sched-how]').textContent = `. ${howPlanned()}`;
        });
        body.closest('.form-dialog-panel')._syncTips?.();
      };
      const refresh = () => {
        setPicker('months', months.join(), activeMonthsText(months), 'Active months');
        body.querySelector('[data-turn-note]').textContent = circles('turn-day').length === 7 ? '(any day)' : '';
        const set = circles('set-day').length;
        body.querySelector('[data-days-note]').textContent = set >= 6 ? '(a daily task)' : '';
        // O7: minutes kept up by the timer say so until she types her own number.
        const timed = draft.timedRuns?.length && Number(body.querySelector('[data-field=minutes]').value) === task?.minutes;
        showStepMinutes(body, draft.parts, timed ? '(from your timer)' : '', takesTurns(draft) ? draft : null);
        // A one-time task (Repeats off) has no rhythm, day or months.
        const weekly = body.querySelector('[data-field=repeat]').checked;
        body.querySelectorAll('[data-weekly-only]').forEach(el => { el.hidden = !weekly; });
        body.querySelector('[data-links-lost]').hidden = !follows.length || (weekly && flexible());
        // A one-time task has a date instead, or none, like Quick add's When.
        body.querySelector('[data-once-only]').hidden = weekly;
        const due = body.querySelector('[data-field=due]'), dueText = !due.dataset.value ? 'No date' : due.dataset.value === 'week' ? THIS_WEEK : due.dataset.value === todayString() ? 'Today' : due.dataset.value === addDays(todayString(), 1) ? 'Tomorrow' : eventDateText(due.dataset.value);
        due.querySelector('.field-picker-text').textContent = dueText; due.setAttribute('aria-label', `When: ${dueText}`); body.querySelector('[data-due-clear]').hidden = !due.dataset.value;
        const start = body.querySelector('[data-field=start]').dataset.value, until = body.querySelector('[data-field=until]').dataset.value;
        setPicker('start', start, eventDateText(start), 'Starting'); setPicker('until', until, until ? eventDateText(until) : 'Never', 'Ends');
        // Only the parts of the picked Schedule choice show (D14): About every = how often + days it may use,
        // On set days = the days, Exactly every = how often + first date, last date.
        if (weekly) {
          body.querySelectorAll('[data-sched]').forEach(el => { el.hidden = !el.dataset.sched.split(' ').includes(mode()); });
          body.querySelector('[data-often-field]').hidden = ['days', 'after'].includes(mode());
          body.querySelector('[data-after-each]').hidden = mode() !== 'after' || !findTask(afterNow().taskId)?.parts.length;
          showMonthDays();
          showSummary();
        }
        if (!tripsByHand) body.querySelector('[data-field=noTrips]').checked = tripsStart();
        body.querySelector('[data-keep-off]').hidden = !keepOffShown();
        const outdoor = body.querySelector('[data-outdoor-row]'); if (outdoor) outdoor.hidden = weekly && mode() === 'days' && set >= 6;   // a daily task has no other day
        const who = pickedWho(body, draft), days = circles('turn-day');
        showLongNote(body, weekly ? !flexible() ? null : { ...draft, who, repeats: true, kind: 'turn', days, minutes: typedMinutes(body.querySelector('[data-field=minutes]').value, draft.parts) }
          : isDateString(due.dataset.value) ? null : { ...draft, who, repeats: false, minutes: typedMinutes(body.querySelector('[data-field=minutes]').value, draft.parts) });
      };
      // Unit opens the app's own choice list instead of the phone's pop-up list.
      const pickers = {
        sched: { title: 'Schedule', choices: () => SCHEDULE_CHOICES.map(([value, label]) => ({ value, label })) },
        'full-week': { title: 'In a full week', choices: () => FULL_WEEK.map(([value, label, means]) => ({ value, label, html: `<span>${label}<small>${value === 'wait' ? mayWait(Number(body.querySelector('[data-field=every]').value) || 1, body.querySelector('[data-field=unit]').dataset.value) : means}</small></span>` })) },
        unit: { title: 'How often', choices: () => UNITS.map(u => ({ value: u, label: u[0].toUpperCase() + u.slice(1) + 's' })), text: v => v + 's' },
      };
      if (quick) body.addEventListener('click', event => {
        const sw = event.target.closest('[data-field=repeat]'), tab = event.target.closest('[data-mode=pack]');
        if (!sw && !tab) return;
        const name = body.querySelector('[data-field=name]').value.trim(), typed = body.querySelector('[data-field=minutes]').value.trim(), minutes = typed ? Number(typed) : null;
        swapDialog(dialog, () => openQuickAdd({ name, minutes, mode: tab ? 'pack' : 'task', date: quick.date, who: pickedWho(body, draft), ...(quick.list ? { list: quick.list, when: 'none' } : {}) }), { keepHeight: !!tab });
      });
      body.addEventListener('click', event => {
        const dayChip = event.target.closest('[data-turn-day],[data-set-day]');
        if (dayChip) { dayChip.setAttribute('aria-pressed', String(dayChip.getAttribute('aria-pressed') !== 'true')); refresh(); return; }
        const startField = event.target.closest('[data-field=start]');
        if (startField) {
          openDatePicker(startField.dataset.value, picked => { startField.dataset.value = picked; refresh(); });
          return;
        }
        const start = body.querySelector('[data-field=start]').dataset.value, untilBox = body.querySelector('[data-field=until]'), dueBox = body.querySelector('[data-field=due]');
        // Ends: one tap opens the calendar (S208, her idea 2026-12-28); Never in it takes the date away.
        if (event.target.closest('[data-field=until]')) { openDatePicker(untilBox.dataset.value || null, picked => { untilBox.dataset.value = picked; refresh(); }, start, 'Never'); return; }
        if (event.target.closest('[data-field=months]')) { openMonthsDialog(months, picked => { months = picked; refresh(); }); return; }
        if (event.target.closest('[data-due-clear]')) { dueBox.dataset.value = ''; refresh(); return; }
        if (event.target.closest('[data-field=due]')) { openDatePicker(isDateString(dueBox.dataset.value) && dueBox.dataset.value >= todayString() ? dueBox.dataset.value : todayString(), picked => { dueBox.dataset.value = picked; refresh(); }, todayString(), '', true); return; }
        const picker = event.target.closest('.field-picker');
        if (picker?.dataset.field === 'after-task') {
          const tasks = appData.tasks.filter(t => t.id !== draft.id && isRepeating(t) && (!t.paused || t.id === picker.dataset.value) && !afterLeadsTo(appData, t, draft.id)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
          if (!tasks.length) { dialog.showError('Add the task to count first.'); return; }
          openChoiceDialog({ title: 'Which task to count', choices: tasks.map(t => ({ value: t.id, label: t.name })), value: picker.dataset.value, search: true, onPick: id => {
            if (id !== picker.dataset.value) body.querySelector('[data-field=after-had]').value = id === afterWas?.taskId ? hadWas : 0;   // another task: a new count
            setPicker('after-task', id, findTask(id).name, 'Which task to count'); dialog.showError(''); refresh();
          } });
          return;
        }
        if (picker?.dataset.field === 'month-day') {
          const every = body.querySelector('[data-field=every]'), unit = body.querySelector('[data-field=unit]').dataset.value;
          openMonthDayDialog({ unit, every: Number(every.value) || 1, start, monthWeeks: unit === 'week' ? null : monthWeeks }, (to, weeks) => {
            if (to !== unit) { every.value = 1; setPicker('unit', to, to + 's', 'How often'); }
            if (to !== 'week') monthWeeks = weeks;
            refresh();
          });
          return;
        }
        if (picker?.dataset.field === 'who') { pickDoer(picker, refresh); return; }
        if (picker) {
          const spec = pickers[picker.dataset.field], choices = spec.choices();
          openChoiceDialog({ title: spec.title, choices, value: picker.dataset.value, onPick: value => {
            const text = spec.text ? spec.text(value) : choices.find(c => c.value === value).label;
            picker.dataset.value = value; picker.querySelector('.field-picker-text').textContent = text;
            picker.setAttribute('aria-label', `${spec.title}: ${text}`);
            // One that counts another task starts as Must do: it goes on her week as soon as the count is up. Hers once she picks.
            if (picker.dataset.field === 'full-week') fullByHand = true;
            if (picker.dataset.field === 'sched' && !fullByHand) { const f = value === 'after' ? 'must' : fullWeek(draft); setPicker('full-week', f, FULL_WEEK.find(x => x[0] === f)[1], 'In a full week'); }
            refresh();
          } });
          return;
        }
      });
      body.addEventListener('change', refresh);
      body.addEventListener('input', event => { if (event.target.matches('[data-field=every],[data-field=minutes],[data-field=after-times]')) refresh(); });
      refresh();
      wireTaskTips(body);
      dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-turn-hint]'), 'task-when');
      readForm = () => {
        draft.name = body.querySelector('[data-field=name]').value.trim();
        draft.every = Number(body.querySelector('[data-field=every]').value);
        draft.unit = body.querySelector('[data-field=unit]').dataset.value;
        draft.minutes = typedMinutes(body.querySelector('[data-field=minutes]').value, draft.parts);
        if (takesTurns(draft) && draft.turnSteps.every(p => p.minutes !== null)) draft.minutes = task.minutes;   // S340: every step has its own
        if (draft.timedRuns && draft.minutes !== task?.minutes) delete draft.timedRuns; // her own number starts the average over
        draft.repeats = body.querySelector('[data-field=repeat]').checked;
        const weeklyGroup = draft.repeats, m0 = mode();
        delete draft.mealPrep; // v30's switch is gone (v33): Meal prep now goes by the name, see isMealPrepTask
        draft.months = months.length === 12 ? [] : [...months];
        const who = pickedWho(body, draft); if (who) draft.who = who; else delete draft.who;
        setFullWeek(draft, weeklyGroup && flexible() ? body.querySelector('[data-field=full-week]').dataset.value : '');
        if (weeklyGroup && tripsByHand) draft.noTrips = body.querySelector('[data-field=noTrips]').checked; else delete draft.noTrips;
        if (keepOffOn('noCompany')) draft.noCompany = true; else delete draft.noCompany;
        if (keepOffOn('noHolidays')) draft.noHolidays = true; else delete draft.noHolidays;
        const outdoor = body.querySelector('[data-field=outdoor]'); if (outdoor) { if (outdoor.checked && !outdoor.closest('[data-outdoor-row]').hidden) draft.outdoor = true; else delete draft.outdoor; }
        if (!weeklyGroup || !flexible()) setTaskLinks(draft, []);   // only Roughly tasks follow others; the links are saved by saveLinkRows
        if (!weeklyGroup || m0 !== 'after') delete draft.after;
        if (weeklyGroup) {
          delete draft.days; delete draft.startDate; delete draft.until; delete draft.evenAway; delete draft.monthWeeks; draft.pinnedDay = null;
          if (flexible()) {
            const w = circles('turn-day'); if (!w.length) throw Error('Pick at least one day.');
            if (m0 === 'after') {
              const { taskId, times, had, each } = afterNow(), main = findTask(taskId); if (!main) throw Error('Pick the task to count.');
              if (!(Number.isInteger(times) && times >= 1 && times <= 500)) throw Error('Times go from 1 to 500.');
              if (!(Number.isInteger(had) && had >= 0 && had <= 500)) throw Error('Done so far goes from 0 to 500.');
              // The same count goes on; another task, or a number she typed, starts from there.
              const same = task && afterWas && taskId === afterWas.taskId && each === !!afterWas.each && had === hadWas;
              draft.after = { taskId, times, each, had: same ? afterWas.had : had, since: same ? afterWas.since : Date.now() };
              Object.assign(draft, afterRhythm(main, times, each));
            }
            draft.kind = 'turn'; if (w.length < 7) draft.days = w;
          } else if (m0 === 'days') {
            // 6 or 7 days make a daily task (her answer 2026-12-19); fewer, a task on each of those days every week.
            const w = circles('set-day'); if (!w.length) throw Error('Pick the days for this task.');
            if (w.length >= 6) { draft.kind = 'always'; if (w.length < 7) draft.days = w; }
            else { draft.kind = 'pinned'; draft.days = w; draft.pinnedDay = w[0]; draft.every = 1; draft.unit = 'week'; }
          } else { draft.kind = 'interval'; draft.startDate = body.querySelector('[data-field=start]').dataset.value;
            const until = body.querySelector('[data-field=until]').dataset.value; if (until) draft.until = until;
            if (monthWeeks && ['month', 'year'].includes(draft.unit)) draft.monthWeeks = monthWeeks; }
        }
        if (draft.parts.length && draft.parts.every(p => p.minutes !== null)) draft.minutes = taskMinutes(draft);
      };
    },
    onSave: () => {
      readForm();
      validateTask(draft, appData.groups); quick?.list?.check?.(draft);
      // A task that is no longer Roughly follows nothing.
      const links = linksWas.filter(r => r.kind !== 'lead' || (draft.kind === 'turn' && isRepeating(draft))), linksChanged = linkRowsKey(links) !== linkRowsKey(linksWas);
      // A date shows in this week's plan at once: a one-time task's own date, or a Set days or Exact date task's next ones.
      const today = todayString(), due = dialog.panel.querySelector('[data-field=due]').dataset.value || null, dueMoved = !isRepeating(draft) && (due !== oneTimeDate(appData, task || draft) || (!!task && isRepeating(task)));
      const datesChanged = setDatesKey(draft) && setDatesKey(draft) !== (task ? setDatesKey(task) : '');
      const place = (d, t) => { if (dueMoved && due === 'week') placeThisWeek(d, t, today); else if (dueMoved) setOneTimeDate(d, t, due, today); else if (datesChanged) placeSetDates(d, t, today); if (mustDoKey(t) !== mustDoKey(task)) placeMustDo(d, t, today); if (task && (keepOffKey(t) !== keepOffKey(task) || mustDo(t) !== mustDo(task))) clearKeptOff(d, t, today); saveLinkRows(d, t, linksWas, links, today); };
      const before = task ? JSON.stringify(task) : null;
      if (task) {
        if (JSON.stringify(draft) === before && !dueMoved && !linksChanged) return true;
        if (draft.every !== task.every || draft.unit !== task.unit) draft.rhythmSince = todayString();   // her own choice: suggestions start counting over
        return tellMissedLinks(() => commitChange('Edit task', d => { const i = d.tasks.findIndex(t => t.id === task.id); d.tasks[i] = touch(clone(draft)); followTaskEdit(d, task, d.tasks[i]); place(d, d.tasks[i]); }));
      }
      if (!tellMissedLinks(() => commitChange('Add task', d => { const t = touch(clone(draft)); d.tasks.push(t); d.settings.setupDone = true; place(d, t); quick?.list?.put?.(d, [t.id]); }))) return false;
      if (quick?.list) return quick.list.land([draft.id]);   // S348
      setGroupOpen(`bucket:${rhythmBucket(draft)}`, true); return goToNewTasks([draft.id]);
    },
    onDelete: task ? () => deleteTask(task.id) : null
  });
  return dialog;
}

/* Add tags (Meal Rotation v878's recipe tag pop-up, copied 2026-12-22): the task's tags as chips with an x, a box to type
   in, your other tags as '+ Kitchen' buttons that narrow as you type, and '+ Add "…"' for a new one. It stays open for
   several; the check keeps them (with anything still typed) and X drops them. Nothing is saved until the task is. */
function openTagPicker(taskName, current, onDone, more = '') {
  let draft = [...current];
  const addName = v => {   // an existing tag keeps its own spelling
    v = String(v || '').trim().replace(/\s+/g, ' '); if (!v) return;
    const known = appData.groups.find(g => tagKey(g.name) === tagKey(v))?.name || v;
    if (!draft.some(n => tagKey(n) === tagKey(known))) draft.push(known);
  };
  const dialog = openFormDialog({
    title: 'Tags', label: `Tags for ${taskName}`, saveLabel: 'Save tags',   // whose they are is only read aloud (S314)
    build: body => {
      body.innerHTML = `<p class="field-hint" data-tags-tip>Tags help you find, filter, and combine tasks.</p>${more ? `<p class="field-hint whole-tags">${escapeHtml(more)}</p>` : ''}<div class="recipe-tag-chips recipe-tag-dialog-chips" data-have></div>
        <input type="text" class="field-input recipe-tag-dialog-field" data-field="tag" placeholder="Type a tag" aria-label="Type a tag" autocomplete="off">
        <div class="recipe-tag-chips recipe-tag-suggestions" data-suggest aria-label="Your tags"></div>`;
      dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-tags-tip]'), 'task-tags');
      const input = body.querySelector('[data-field=tag]');
      const paint = () => {
        const have = body.querySelector('[data-have]'), list = body.querySelector('[data-suggest]');
        have.innerHTML = draft.map((n, i) => `<span class="recipe-tag-chip">${escapeHtml(n)}<button type="button" class="recipe-tag-remove" data-drop="${i}" aria-label="Remove tag ${escapeHtml(n)}">×</button></span>`).join('');
        have.hidden = !draft.length;
        const typed = input.value.trim().replace(/\s+/g, ' '), q = tagKey(typed), all = appData.groups.map(g => g.name);
        const fresh = typed && !all.some(n => tagKey(n) === q) && !draft.some(n => tagKey(n) === q);
        list.innerHTML = (fresh ? `<button type="button" class="recipe-tag-chip recipe-tag-suggestion recipe-tag-new" data-put="${escapeHtml(typed)}">+ Add “${escapeHtml(typed)}”</button>` : '')
          + all.filter(n => !draft.some(d => tagKey(d) === tagKey(n)) && (!q || tagKey(n).includes(q))).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
            .map(n => `<button type="button" class="recipe-tag-chip recipe-tag-suggestion" data-put="${escapeHtml(n)}" aria-label="Add tag ${escapeHtml(n)}">+ ${escapeHtml(n)}</button>`).join('');
        list.hidden = !list.childElementCount;
      };
      const put = v => { addName(v); input.value = ''; paint(); };
      // Tapping a tag keeps the keyboard up (no blur and refocus), as in Meal Rotation.
      body.addEventListener('pointerdown', e => { if (e.target.closest('[data-put],[data-drop]')) e.preventDefault(); });
      body.addEventListener('click', e => {
        const p = e.target.closest('[data-put]'), x = e.target.closest('[data-drop]');
        if (p) put(p.dataset.put); else if (x) { draft.splice(Number(x.dataset.drop), 1); paint(); }
      });
      input.addEventListener('input', paint);
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); put(input.value); } });
      paint();
    },
    onSave: () => { addName(dialog.panel.querySelector('[data-field=tag]').value); return onDone(draft); }
  });
  return dialog;
}

function openLastDoneDialog(task) {
  const today = localDateString();
  const rows = stepsOf(task).length ? stepsOf(task).map(p => [p.id, p.name, p.lastDone]) : [[null, null, task.lastDone]];
  const dialog = openFormDialog({
    title: 'Edit last done date', deleteLabel: 'Clear the date',
    build: body => {
      body.innerHTML = `<p class="dialog-subtitle">${escapeHtml(task.name)}</p>` + rows.map(([id, name, value], i) =>
        `<label class="field">${name ? `<span class="field-label">${escapeHtml(name)}</span>` : ''}<input type="date" class="field-input" data-row="${i}" max="${today}" value="${value || ''}" aria-label="${escapeHtml(name || task.name)} last done"></label>`).join('');
    },
    onSave: () => {
      const values = [...dialog.panel.querySelectorAll('input[type=date]')].map(input => input.value || null);
      if (values.some(v => v && (!isDateString(v) || v > today))) throw Error('Pick a date that is today or earlier.');
      return commitChange('Edit last done', d => {
        const t = d.tasks.find(x => x.id === task.id);
        const parts = stepsOf(t), turns = takesTurns(t), was = parts.length ? parts.map(p => p.lastDone) : [t.lastDone], same = list => list.every(v => v === list[0]);
        parts.forEach((p, i) => moveDoneMarks(d, t.id, p.id, was[i], values[i]));
        if (!turns && same(was) && same(values)) moveDoneMarks(d, t.id, null, was[0], values[0]);
        if (parts.length) parts.forEach((p, i) => settleEarlier(d, t, p.id, was[i], values[i], today)); else settleEarlier(d, t, null, was[0], values[0], today);
        if (parts.length) parts.forEach((p, i) => { if (p.lastDone !== values[i]) touch(Object.assign(p, { lastDone: values[i] })); });
        else t.lastDone = values[0];
        if (turns) t.lastDone = turnsLastDone(t);
        touch(t);
      });
    },
    onDelete: () => {
      if (!commitChange('Clear last done', d => {
        const t = d.tasks.find(x => x.id === task.id);
        const parts = stepsOf(t), was = parts.map(p => p.lastDone);
        parts.forEach((p, i) => moveDoneMarks(d, t.id, p.id, was[i], null)); for (const from of new Set([t.lastDone, ...was])) moveDoneMarks(d, t.id, null, from, null);
        t.lastDone = null; parts.forEach(p => touch(Object.assign(p, { lastDone: null }))); touch(t);
      })) return false;
      afterDialogClosed(() => showUndoToast('Last done date cleared')); return true;
    }
  });
}

/* ---------- taps ---------- */
function handleLibraryClick(event) {
  const button = event.target.closest('[data-action]'); if (!button) return false;
  const action = button.dataset.action;
  const groupId = button.closest('[data-group-id]')?.dataset.groupId, taskId = button.closest('[data-task-id]')?.dataset.taskId;
  const task = taskId && findTask(taskId);
  switch (action) {
    // From Today, both choices go straight to Task Groups (her wish 2026-12-18).
    case 'starter': if (commitChange('Add starter tasks', addStarterTasks)) { showView('tasks'); } break;
    case 'start-empty': if (commitChange('Start empty', d => { d.settings.setupDone = true; })) showView('tasks'); break;
    case 'restore': chooseBackupFile(); break;
    case 'copy-app-link': copyText(appLink()).then(ok => { button.textContent = ok ? 'Link copied' : 'Could not copy the link'; }); break;
    case 'add-group': openGroupDialog(); break;
    case 'edit-groups': openGroupsList(); break;
    case 'task-settings': openTaskSettingsMenu(); break;   // S195-S198, js/setlists.js
    case 'add-bucket': {
      const key = button.closest('[data-bucket]').dataset.bucket;
      if (key === 'once') openQuickAdd({ when: 'none' });
      else openTaskDialog(null, null, BUCKET_PRESETS[key] || {});
      break;
    }
    case 'toggle-kind': { const s = readSet(CLOSED_KINDS_KEY), key = button.closest('[data-kind]').dataset.kind; s.has(key) ? s.delete(key) : s.add(key); writeSet(CLOSED_KINDS_KEY, s); renderView(); break; }
    case 'toggle-group': if (groupSearch.trim()) toggleSearchFold(groupId); else { heldDates.key = ''; setGroupOpen(groupId, !readSet(OPEN_GROUPS_KEY).has(groupId)); } redrawOpened('.group-card', c => c.dataset.groupId === groupId); break;
    case 'edit-group': openGroupDialog(findGroup(groupId)); break;
    case 'add-task': openTaskDialog(null); break;
    case 'toggle-task': openStepRow = null; openTaskRow = openTaskRow === taskId ? null : taskId; redrawOpened('.task-row', r => r.dataset.taskId === taskId); break;
    case 'edit-task': if (task) openTaskDialog(task); break;
    case 'notes': if (!task || button.closest('[data-step],.steps-list')) return false; openNotesDialog(task); break;   // no row of Tasks: This Week's (js/week.js)
    case 'tags': if (!task || button.closest('[data-step],.steps-list')) return false; openTagsDialog(task); break;
    case 'edit-last-done': if (task) openLastDoneDialog(task); break;
    case 'pin-task': togglePin(taskId); break;
    case 'split-task': splitUp(taskId); break;
    case 'pause': setTaskPaused(taskId, true); break;
    case 'resume': setTaskPaused(taskId, false); break;
    case 'schedule': if (task) scheduleTask(taskId); break;
    case 'done-today': if (task) doneFromLibrary(taskId); break;
    case 'not-done-today': if (task) notDoneFromLibrary(taskId); break;
    default: return false;
  }
  return true;
}
