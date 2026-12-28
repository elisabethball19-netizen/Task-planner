/* Task Groups screen (the task library), modeled on Meal Rotation's Meal Groups:
   group cards with a chevron, one Paused card at the bottom, task rows that open to show actions,
   and form dialogs for groups, tasks and last-done dates. */
const OPEN_GROUPS_KEY = 'ui:openGroups';      // which group cards are open (screen state, not undoable)
const CLOSED_KINDS_KEY = 'ui:closedKinds';   // Weekly / Other group sections the user closed
let openTaskRow = null;                        // the task row showing its actions

function readSet(key) { const v = appStorage.read(key, []); return new Set(Array.isArray(v) ? v : []); }
function writeSet(key, set) { appStorage.write(key, [...set]); }

function welcomeCard() {
  return `<section class="welcome-card" aria-labelledby="welcomeTitle">
    <h1 id="welcomeTitle" class="welcome-title">Housework, planned for you.</h1>
    <p class="welcome-copy">Start with common household tasks and change anything, or build your own list.</p>
    <div class="welcome-actions"><button type="button" class="welcome-primary" data-action="starter">Add starter tasks</button>
    <button type="button" class="welcome-secondary" data-action="start-empty">Start with an empty list</button></div>
    <button type="button" class="welcome-link" data-action="restore">Restore a backup</button></section>`;
}
function needsWelcome() { return !appData.settings.setupDone && !appData.groups.length && !appData.tasks.length; }

function renderLibrary(main) {
  // No pencil here since v151: Edit tags is in Settings > Master lists (her ask 2026-12-22).
  const head = `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">Tasks</h2></div>`;
  if (needsWelcome()) { main.innerHTML = head + welcomeCard(); return; }
  // Her ask 2026-12-19: All tasks and To-do lists sit beside Groups (js/tasklist.js).
  const tab = libraryTab();
  if (tab === 'all') { renderTaskList(main, tab); return; }
  if (tab === 'lists') { renderTodoLists(main, tab); return; }
  // Search box at the top (her ask 2026-12-19, S22), the same box as All tasks.
  const search = searchLine('group-search', groupSearch);
  main.innerHTML = head + libraryTabs(tab) + search + `<div class="lib-results">${groupResults()}</div>`;
}
/* A search bar with a large X beside it that clears the search and keeps the bar, no small x inside the box
   (Meal Rotation v872's Meal Groups search, her ask 2026-12-19). Used on Groups and All tasks. */
const TASK_NAME_HINT = 'What needs doing?'; // same hint in Quick add and the task editor (her note 2026-12-20)
function quickAddTabs(mode) {
  return `<div class="library-tabs" role="tablist">${[['task', 'Task'], ['pack', 'Packing list']].map(([k, t]) => `<button type="button" class="library-tab" role="tab" data-mode="${k}" aria-selected="${mode === k}">${t}</button>`).join('')}</div>`;
}
function repeatSwitch(on) { return `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="repeat"${on ? ' checked' : ''}><span>Repeats</span></label>`; }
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
  const hit = t => !q || t.name.toLowerCase().includes(q) || taskTags(appData, t).some(g => g.name.toLowerCase().includes(q)) || t.parts.some(p => p.name.toLowerCase().includes(q));
  const live = appData.tasks.filter(t => !t.paused), paused = appData.tasks.filter(t => t.paused);
  const secs = [...RHYTHM_BUCKETS.map(([key, name]) => ({ id: `bucket:${key}`, key, name, items: live.filter(t => rhythmBucket(t) === key) })), { id: PAUSED_CARD, name: 'Paused', items: paused }].filter(s => s.items.length);
  const html = searchSections(secs, q, hit).map(s => { const on = q ? searchFoldOpen(s.id, q) : open.has(s.id); return s.key ? bucketCard(s.key, s.name, on, s.items) : pausedCard(on, s.items); }).join('');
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
const PAUSED_CARD = '__paused';
function pausedCard(isOpen, tasks) {
  let html = `<section class="group-card paused-card${isOpen ? ' open' : ''}" data-group-id="${PAUSED_CARD}">
    <div class="group-header"><button type="button" class="group-title" data-action="toggle-group" aria-expanded="${isOpen}">
      <strong><span class="group-name">Paused</span><span class="group-count"> (${tasks.length})</span></strong>${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>`;
  if (isOpen) html += `<div class="group-body"><div class="section-tasks">${sortByLastDone(tasks).map(t => taskRow(t, true)).join('')}</div></div>`;
  return html + '</section>';
}
// A how-often section: title and count, a + that starts a task with that rhythm, and its tasks.
function bucketCard(key, label, isOpen, tasks) {
  let html = `<section class="group-card bucket-card${isOpen ? ' open' : ''}" data-group-id="bucket:${key}" data-bucket="${key}">
    <div class="group-header"><button type="button" class="group-title" data-action="toggle-group" aria-expanded="${isOpen}">
      <strong><span class="group-name">${label}</span><span class="group-count"> (${tasks.length})</span></strong>${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button>`;
  if (isOpen) html += `<button type="button" class="iconbtn group-edit" data-action="add-bucket" title="Add task" aria-label="Add a ${escapeHtml(label.toLowerCase())} task">${icon('plus')}</button>`;
  html += '</div>';
  if (isOpen) html += `<div class="group-body"><div class="section-tasks">${sortByLastDone(tasks).map(t => taskRow(t, true)).join('')}</div></div>`;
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

// 'The same day as Sweep floors' / 'The day after Wash laundry' / 'Within a day or two of Wash laundry' on the task's line (O9).
function linkNote(task) {
  const l = linkLeader(appData, task); if (!l) return '';
  const t = linkText(task.link, linkName(appData, task.link));
  return ` · <span class="tl-bit">${escapeHtml(t[0].toUpperCase() + t.slice(1))}</span>`;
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
function taskNoteHtml(task) { return task?.notes ? `<p class="task-note">${escapeHtml(task.notes)}</p>` : ''; }
function taskRow(task, showGroup = false) {
  const isOpen = openTaskRow === task.id, name = escapeHtml(task.name);
  const done = task.parts.length && task.parts.some(p => p.lastDone) && task.parts.some(p => !p.lastDone)
    ? 'In progress' : friendlyDate(taskLastDone(task));
  // A closed row is just its name, like Meal Groups, plus 'Last done: … · N min' when Show last done dates is on (her asks 2026-12-22).
  let html = `<div class="task-row${isOpen ? ' open' : ''}" data-task-id="${task.id}">
    <div class="task-name-line"><button type="button" class="task-name" data-action="toggle-task">${name}</button>${task.paused ? '' : dayPills(task)}
      <button type="button" class="iconbtn task-toggle" data-action="toggle-task" aria-expanded="${isOpen}" title="Task actions" aria-label="Task actions for ${name}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>
    ${isOpen ? `<div class="task-summary">${taskSummary(task, isRepeating(task)).split(' · ').map(b => `<span class="tl-bit">${escapeHtml(b)}</span>`).join(' · ')}${linkNote(task)}</div>
    <button type="button" class="task-last-done" data-action="edit-last-done" aria-label="Edit last done date for ${name}">Last done: <u>${escapeHtml(done)}</u></button>`
      // Closed with Show last done dates on: one line, 'Last done: Never · 30 min' (her ask 2026-12-22 8:12 PM).
      : displaySetting('showLastDone') ? `<div class="task-closed-line"><button type="button" class="task-last-done" data-action="edit-last-done" aria-label="Edit last done date for ${name}">Last done: <u>${escapeHtml(done)}</u></button>${displaySetting('showMinutes') && taskMinutes(task) ? `<span class="task-closed-min"> · ${taskMinutes(task)} min</span>` : ''}</div>` : ''}`;
  if (isOpen) {
    html += taskNoteHtml(task);
    const pause = task.paused ? ['resume', 'Resume'] : ['pause', 'Pause'];
    html += `<div class="task-actions">
      <button type="button" class="task-action" data-action="edit-task">${icon('edit')}<span>Edit task</span></button>
      <button type="button" class="task-action" data-action="${pause[0]}">${icon(pause[0])}<span>${pause[1]}</span></button>
      ${!task.paused ? `<button type="button" class="task-action" data-action="done-today">${icon('check')}<span>Done today</span></button>` : ''}
      ${!task.paused && !isRepeating(task) ? `<button type="button" class="task-action" data-action="schedule">${icon('week')}<span>Schedule</span></button>` : !task.paused && laterDate(appData, task) ? `<button type="button" class="task-action" data-action="schedule">${icon('move')}<span>Reschedule</span></button>` : ''}</div>`;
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
  if (!commitChange('Delete tag', d => { d.groups = d.groups.filter(g => g.id !== id); for (const t of d.tasks) if ((t.tags || []).includes(id)) touch(Object.assign(t, { tags: t.tags.filter(x => x !== id) })); })) return false;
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
/* The link in its own small window (her ask 2026-12-19, like Add to-do): the main task, Roughly, [N] days after/before
   (at 0 the sentence reads 'the same day as') and one sentence. Nothing is saved here; the task editor saves it with the task.
   Keep apart (S165, her ask 2026-12-28) names tasks, or single steps, that never share a day with this one: as many as she
   ticks (S166, her note the same day). taken: values ('task' or 'task|step') kept apart already, muted in that list.
   goes: whether Goes with can be picked (a task has one, and only a Roughly task follows another).
   onSave gets { apart: true, picks: [{ taskId, partId }] } or the link. */
function openLinkDialog(link, selfId, onSave, onDelete = null, goes = true, taken = []) {
  let dialog_read = null, picks = link?.apart ? [link.taskId + (link.partId ? `|${link.partId}` : '')] : [];
  const names = values => values.map(v => apartName(appData, asPick(v))), asPick = v => { const [taskId, partId] = v.split('|'); return { taskId, partId: partId || null }; };
  const others = () => appData.tasks.filter(t => t.id !== selfId && !t.paused && t.kind !== 'always' && isRepeating(t));
  // Whole tasks and their steps, for both kinds (Goes with since S167).
  const choices = apart => others().filter(t => apart || !linksBackTo(appData, t, selfId)).flatMap(t => [{ value: t.id, label: t.name }, ...t.parts.map(p => ({ value: `${t.id}|${p.id}`, label: `${t.name}: ${p.name}` }))]);
  const dialog = openFormDialog({
    title: link ? 'Edit link' : 'Link task', saveLabel: 'Save link', deleteLabel: 'Remove link',
    build: body => {
      body.classList.add('cal-dialog');
      const leader = link && findTask(link.taskId), startApart = link ? !!link.apart : !goes;
      body.innerHTML = `<div class="quick-choices link-choices" role="group" aria-label="Kind of link">${[['goes', 'Goes with'], ['apart', 'Keep apart']].map(([k, t]) => `<button type="button" class="week-nudge" data-link-kind="${k}" aria-pressed="${(k === 'apart') === startApart}"${k === 'goes' && !goes ? ' disabled' : ''}>${t}</button>`).join('')}</div>
        ${pickerButton('link', leader && !link.apart ? leader.id + (linkStep(appData, link) ? `|${link.partId}` : '') : '', leader ? linkName(appData, link) : 'Pick a task', 'Linked task')}
        <div data-goes-only><label class="switch-option"><input type="checkbox" class="preference-switch" data-field="link-roughly"${link?.roughly ? ' checked' : ''}><span>Roughly</span></label></div>
        <div class="field-row link-days-row" data-goes-only><input type="number" class="field-input field-number" data-field="link-days" inputmode="numeric" min="0" max="60" aria-label="Days" value="${Math.max(0, link?.days || 0)}">
          <span class="field-word" data-link-word>days</span><div class="quick-choices link-choices" data-link-side>${[['0', 'after'], ['1', 'before']].map(([k, t]) => `<button type="button" class="week-nudge" data-link-before="${k}" aria-pressed="${String(link?.before ? 1 : 0) === k}">${t}</button>`).join('')}</div></div>
        <p class="sched-summary" data-link-summary role="status"></p>`;
      const picker = body.querySelector('[data-field=link]'), isApart = () => body.querySelector('[data-link-kind=apart]').getAttribute('aria-pressed') === 'true';
      const setTask = (value, text) => { picker.dataset.value = value; picker.querySelector('.field-picker-text').textContent = text; picker.classList.toggle('picker-empty', !value); picker.setAttribute('aria-label', value ? `Linked task: ${text}` : 'Linked task'); };
      if (!leader) picker.classList.add('picker-empty'); // 'Pick a task' muted like a placeholder (her note 2026-12-19)
      const goesPick = () => { const { taskId, partId } = asPick(picker.dataset.value); return partId ? { taskId, partId } : { taskId }; };
      const showPicks = () => { setTask('', picks.length ? names(picks).join(', ') : 'Pick tasks'); picker.classList.toggle('picker-empty', !picks.length); picker.setAttribute('aria-label', picks.length ? `Keep apart from: ${names(picks).join(', ')}` : 'Keep apart from'); };
      const read = () => { return isApart() ? { apart: true, picks: picks.map(asPick) }
        : { ...goesPick(), roughly: body.querySelector('[data-field=link-roughly]').checked,
          days: Math.max(0, Math.floor(Number(body.querySelector('[data-field=link-days]').value) || 0)), before: body.querySelector('[data-link-before="1"]').getAttribute('aria-pressed') === 'true' }; };
      const refresh = () => {
        const l = read(), leader = l.taskId && findTask(l.taskId);
        body.querySelectorAll('[data-goes-only]').forEach(el => { el.hidden = !!l.apart; });
        // 'days after / before' always shows, also at 0 or empty; the sentence says 'the same day as' (her note 2026-12-19, 15:40).
        body.querySelector('[data-link-word]').textContent = l.days === 1 ? 'day' : 'days';
        // Her wording (2026-12-19): one short sentence, 'Scheduled the day after Wash laundry'.
        body.querySelector('[data-link-summary]').textContent = l.apart ? (picks.length ? `Never on the same day as ${orList(names(picks))}` : '') : !leader ? '' : `Scheduled ${linkText(l, linkName(appData, l))}`;
      };
      body.addEventListener('click', event => {
        const kind = event.target.closest('[data-link-kind]');
        if (kind) {
          body.querySelectorAll('[data-link-kind]').forEach(b => b.setAttribute('aria-pressed', String(b === kind)));
          // Goes with takes one task or step: several, or one that can't be followed, are taken off.
          if (isApart()) { if (picker.dataset.value && !picks.length && !taken.includes(picker.dataset.value)) picks = [picker.dataset.value]; showPicks(); }
          else { const c = picks.length === 1 && choices(false).find(c => c.value === picks[0]); setTask(c ? c.value : '', c ? c.label : 'Pick a task'); }
          dialog.showError(''); refresh(); return;
        }
        const side = event.target.closest('[data-link-before]');
        if (side) { body.querySelectorAll('[data-link-before]').forEach(b => b.setAttribute('aria-pressed', String(b === side))); refresh(); return; }
        if (event.target.closest('[data-field=link]')) {
          const list = choices(isApart());
          if (!list.length) { dialog.showError('There are no other weekly tasks to link to yet.'); return; }
          if (isApart()) { openApartPicker(list, picks, taken, values => { picks = values; showPicks(); dialog.showError(''); refresh(); }); return; }
          openChoiceDialog({ title: 'Link to a task', choices: list, value: picker.dataset.value, search: true, onPick: value => { setTask(value, list.find(c => c.value === value).label); dialog.showError(''); refresh(); } });
        }
      });
      body.addEventListener('input', refresh); body.addEventListener('change', refresh);
      dialog_read = read; if (isApart()) showPicks(); refresh();
    },
    onSave: () => {
      const l = dialog_read();
      if (l.apart) { if (!l.picks.length) throw Error('Pick the tasks to keep apart.'); onSave(l); return; }
      if (!l.taskId || !findTask(l.taskId)) throw Error('Pick the task to link to.');
      const n = Number(dialog.panel.querySelector('[data-field=link-days]').value);
      if (!Number.isInteger(n) || n < 0 || n > 60) throw Error('Days must be a whole number from 0 to 60.');
      onSave({ ...l, before: (n > 0 || l.roughly) && l.before });
    },
    onDelete: link && onDelete ? () => { onDelete(); return true; } : null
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

// One tag: its name and Plan together, which puts its tasks on the same day where possible (S132, `togetherKey` in js/tasks.js) (tags have no weekly switch; one-time vs repeating is on each task since 2026-12-22).
function openGroupDialog(group = null, after = null) { // after(tagId) runs once a change is saved
  const dialog = openFormDialog({
    title: group ? 'Edit tag' : 'New tag', deleteLabel: 'Delete tag',
    build: body => { body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Tag name" placeholder="Tag name" value="${escapeHtml(group?.name || '')}">
      <label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="together"${group?.together ? ' checked' : ''}><span>Plan these tasks together</span></label>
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

// The Schedule choice (D15, her pick 2026-12-19: option B): three one-tap buttons, each showing only what it needs,
// with a plain sentence above them saying what will happen.
const SCHEDULE_CHOICES = [['turn', 'Roughly'], ['days', 'Set days'], ['interval', 'Exact date']];
function scheduleMode(task) { return task.kind === 'always' || task.kind === 'pinned' ? 'days' : task.kind === 'interval' ? 'interval' : 'turn'; }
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
function moreNotesWho(draft) {
  return `<label class="field"><span class="field-label">Notes</span><textarea class="field-input field-notes" data-field="notes" rows="2" maxlength="1000" aria-label="Notes" placeholder="Like the filter size or which cleaner to use">${escapeHtml(draft.notes || '')}</textarea></label>
        ${showsWho(appData) ? `<div class="field"><span class="field-label">Who does it?</span>${pickerButton('who', doerValue(draft.who), doerText(draft.who), 'Who does it?')}<p class="field-hint" data-who-hint>Someone else’s tasks don’t use up your weekly time.</p></div>` : ''}`;
}
// Who is picked in the window; with the field turned off (S127) the task keeps who it had.
function pickedWho(body, draft) { const f = body.querySelector('[data-field=who]'); return f ? f.dataset.value : draft.who || ''; }
// Steps and Tags, the same in both windows (Quick add since 2026-12-27, S126).
const MORE_STEPS_TAGS = () => `<div class="field">${editorHead('Steps', 'add-part', 'Add step')}<p class="field-hint" data-steps-hint>Split a big task into steps. Each step can be done on its own when you have a few minutes.</p><div class="prep-lines" data-parts></div></div>
        <div class="field" data-tags-field>${editorHead('Tags', 'add-tag', 'Add tags')}<p class="field-hint" data-tags-hint>Tags help you find tasks with search and the filter on All tasks.</p><div class="recipe-tag-chips" data-tags></div></div>`;
/* Their lists and taps. draft.parts and tagNames (an array changed in place) hold what's picked; after() runs on every change.
   The taps are wired once; render() fills the lists, again after a redraw. */
function wireStepsTags(body, draft, tagNames, after) {
  const render = () => {
    body.querySelector('[data-parts]').innerHTML = draft.parts.map((p, i) =>
      `<button type="button" class="prep-line" data-action="edit-part" data-index="${i}">${escapeHtml(p.name + (p.minutes !== null ? ` · ${p.minutes} min` : ''))}</button>`).join('');
    body.querySelector('[data-steps-hint]').hidden = draft.parts.length > 0;
    // Chips with an x, like Meal Rotation's recipe tags; the + on the heading opens Add tags.
    body.querySelector('[data-tags]').innerHTML = tagNames.map((n, i) => `<span class="recipe-tag-chip">${escapeHtml(n)}<button type="button" class="recipe-tag-remove" data-action="remove-tag" data-index="${i}" aria-label="Remove tag ${escapeHtml(n)}">×</button></span>`).join('');
    body.querySelector('[data-tags]').hidden = !tagNames.length;
    body.querySelector('[data-tags-hint]').hidden = tagNames.length > 0;
    after();
  };
  body.addEventListener('click', event => {
    const button = event.target.closest('[data-action]'); if (!button) return;
    const act = button.dataset.action, i = Number(button.dataset.index);
    if (act === 'add-tag') openTagPicker(tagNames, names => { tagNames.splice(0, tagNames.length, ...names); render(); });
    else if (act === 'remove-tag') { tagNames.splice(i, 1); render(); }
    else if (act === 'add-part') openStepDialog(null, step => { draft.parts.push({ id: newId(), ...step, lastDone: null, changedAt: Date.now() }); render(); });
    else if (act === 'edit-part') {
      const part = draft.parts[i];
      openStepDialog(part, step => { Object.assign(part, step, { changedAt: Date.now() }); render(); }, () => { draft.parts.splice(i, 1); render(); });
    }
  });
  return render;
}
// With steps, the minutes box is the whole task; when every step has minutes it shows their total and can't be typed in.
function showStepMinutes(body, parts, note = '') {
  const box = body.querySelector('[data-field=minutes]'), allTimed = parts.length > 0 && parts.every(p => p.minutes !== null);
  if (allTimed) box.value = parts.reduce((sum, p) => sum + p.minutes, 0);
  box.readOnly = allTimed; body.querySelector('[data-minutes-optional]').hidden = allTimed;
  body.querySelector('[data-minutes-note]').textContent = allTimed ? '(from the steps)' : note || (parts.length ? '(whole task)' : '');
}
const stepsText = parts => parts.length ? (parts.length === 1 ? '1 step' : `${parts.length} steps`) : '';
function wireTaskTips(body) {
  const panelEl = body.closest('.form-dialog-panel');
  dismissibleTip(panelEl, body.querySelector('[data-who-hint]'), 'task-who');
  dismissibleTip(panelEl, body.querySelector('[data-tags-hint]'), 'task-tags');
  dismissibleTip(panelEl, body.querySelector('[data-steps-hint]'), 'task-steps');
}
// quick: opened from Quick add's Repeats switch (her notes 2026-12-20): same title, tabs and switch on top, so it feels like one
// window; the switch back off, or the Packing list tab, returns to Quick add with the name and minutes carried over.
function openTaskDialog(task = null, groupId = null, preset = {}, quick = null) {
  const draft = clone(task || makeTask({ groupId, ...preset }));
  let linkDraft = draft.link && findTask(draft.link.taskId) ? { ...draft.link } : null; // edited in its own window (openLinkDialog)
  let apartDraft = apartLines(appData, draft);   // Keep apart lines, also the ones kept on the other task
  const apartKey = list => JSON.stringify(list.map(x => [x.taskId, x.partId, x.part])), apartWas = apartKey(apartDraft);
  let readForm = null;
  // Tags by name while the window is open (her ask 2026-12-22, like Meal Rotation's recipe Tags); new names become tags on save.
  const tagNames = quick?.tagNames ? [...quick.tagNames] : taskTags(appData, draft).map(g => g.name);
  const dialog = openFormDialog({
    title: quick ? 'Quick add' : task ? 'Edit task' : 'New task', deleteLabel: 'Delete task',
    build: body => {
      body.dataset.barCheck = 'keyboard'; // the check above the keyboard only closes the keyboard here (S139, S158, js/dialogs.js)
      body.classList.add('task-editor'); // headings like Meal Rotation's recipe editor (To-dos, Notes), her note 2026-12-19
      body.innerHTML = `${quick?.trips ? quickAddTabs('task') : ''}
        <label class="field"><span class="field-label">Task</span><input type="text" class="field-input" data-field="name" aria-label="Task name" placeholder="${TASK_NAME_HINT}" value="${escapeHtml(draft.name)}"></label>
        <label class="field" data-minutes-field><span class="field-label">How long does it take you? <span class="field-note" data-minutes-note></span></span><span class="field-row"><input type="number" class="field-input field-number" data-field="minutes" inputmode="numeric" min="0" max="600" aria-label="Minutes (optional)" placeholder="–" value="${task || preset.minutes != null ? draft.minutes : ''}"><span class="field-word">min <span class="field-note" data-minutes-optional>(optional)</span></span></span></label>
        ${repeatSwitch(quick ? true : isRepeating(draft))}
        <div class="field" data-weekly-only><span class="field-label">Schedule</span>
          <div class="quick-choices sched-choices" role="group" aria-label="Schedule">${SCHEDULE_CHOICES.map(([k, text]) => `<button type="button" class="week-nudge" data-sched-mode="${k}" aria-pressed="${scheduleMode(draft) === k}">${text}</button>`).join('')}</div>
          <p class="sched-summary" data-sched-summary role="status"></p></div>
        <div class="field" data-weekly-only data-often-field><span class="field-label" data-often-label>How often</span><div class="field-row"><span class="field-word">Every</span>
          <input type="number" class="field-input field-number" data-field="every" inputmode="numeric" min="1" max="999" aria-label="How many" value="${draft.kind === 'pinned' ? 1 : draft.every}">
          ${pickerButton('unit', draft.kind === 'pinned' ? 'week' : draft.unit, (draft.kind === 'pinned' ? 'week' : draft.unit) + 's', 'Days, weeks, months or years')}</div></div>
        <div class="field" data-weekly-only data-sched="turn"><span class="field-label">When <span class="field-note" data-turn-note></span></span>
          <p class="field-hint" data-turn-hint>Select which days the app can schedule this task on.</p>${dayCircles('turn-day', draft.kind === 'turn' ? taskDays(draft) : [0, 1, 2, 3, 4, 5, 6])}</div>
        <div class="field" data-weekly-only data-sched="turn"><label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="must-do"${draft.mustDo ? ' checked' : ''}><span>Must get done</span></label></div>
        <div class="field" data-weekly-only data-sched="days"><span class="field-label">When <span class="field-note" data-days-note></span></span>${dayCircles('set-day', draft.kind === 'always' ? taskDays(draft) : draft.kind === 'pinned' ? pinnedDays(draft) : [weekdayOf(todayString())])}</div>
        <div class="field" data-weekly-only data-sched="interval" data-date-field><span class="field-label">Date</span><button type="button" class="field-input field-picker" data-field="start" data-value="${draft.startDate || todayString()}" aria-label="Date"><span class="field-picker-text">${escapeHtml(eventDateText(draft.startDate || todayString()))}</span>${icon('week')}</button></div>
        <div class="field" data-weekly-only data-sched="interval" data-month-day-field><span class="field-label">Which day?</span><div class="quick-choices month-day-choices" role="group" aria-label="Which day?" data-month-days></div></div>
        <div class="field" data-once-only><span class="field-label">When</span><div class="field-row">
          <button type="button" class="field-input field-picker" data-field="due" data-value="${oneTimeDate(appData, draft) || ''}"><span class="field-picker-text"></span>${icon('week')}</button>
          <button type="button" class="iconbtn when-clear" data-due-clear title="No date" aria-label="No date">${icon('close')}</button></div></div>
        <div class="field" data-weekly-only data-sched="interval"><span class="field-label">Ends</span><div class="quick-choices">${[['never', 'Never'], ['date', 'On a date']].map(([k, t]) => `<button type="button" class="week-nudge" data-task-ends="${k}" aria-pressed="${(k === 'date') === !!draft.until}">${t}</button>`).join('')}</div>
          <button type="button" class="field-input field-picker" data-field="until" data-value="${draft.until || ''}"><span class="field-picker-text"></span>${icon('week')}</button></div>
        <div class="field" data-weekly-only><span class="field-label">Active months <span class="field-note" data-months-note></span></span>
          <div class="month-chips">${MONTHS.map((m, i) => `<button type="button" class="month-chip" data-month="${i + 1}" aria-pressed="${!draft.months.length || draft.months.includes(i + 1)}">${m}</button>`).join('')}</div></div>
        ${moreNotesWho(draft)}
        <div class="field" data-weekly-only data-link-field>${editorHead('Linked tasks', 'add-link', 'Link task')}<div class="prep-lines" data-links></div></div>
        ${MORE_STEPS_TAGS()}
        <div class="field" data-weekly-only data-keep-off>${[['noTrips', 'trips'], ['noCompany', 'company']].map(([k, w]) => `<label class="switch-option" data-keep-off-row="${k}"><input type="checkbox" class="preference-switch" role="switch" data-field="${k}"${draft[k] ? ' checked' : ''}><span>Don’t schedule during ${w}</span></label>`).join('')}</div>`;
      // Which of the two switches the picked schedule has (S137): an Every day task has only the trip one (company has its own
      // rule, the Company list's Keep doing). The trip switch is on every repeating task (S146, her ask 2026-12-27) and
      // follows the schedule's default, on for Roughly without Must get done, until she sets it by hand.
      let tripsByHand = draft.noTrips !== undefined;
      const tripsStart = () => mode() === 'turn' && !body.querySelector('[data-field=must-do]').checked;
      body.addEventListener('change', event => { if (event.target.matches('[data-field=noTrips]')) tripsByHand = event.target.checked !== tripsStart(); });
      const keepOffShown = k => body.querySelector('[data-field=repeat]').checked && (k === 'noTrips' || !(mode() === 'days' && circles('set-day').length >= 6));
      const keepOffOn = k => keepOffShown(k) && body.querySelector(`[data-field=${k}]`).checked;
      const months = () => [...body.querySelectorAll('.month-chip[data-month][aria-pressed=true]')].map(b => Number(b.dataset.month));
      const circles = name => [...body.querySelectorAll(`[data-${name}][aria-pressed=true]`)].map(b => Number(b.dataset[name === 'turn-day' ? 'turnDay' : 'setDay']));
      const mode = () => body.querySelector('[data-sched-mode][aria-pressed=true]')?.dataset.schedMode || 'turn';
      let onWeekday = draft.onWeekday;   // kept as picked while the date changes; each date shows the choices it has
      // In months or years: the same date or the same weekday, named from the picked date ('The 1st', 'First Friday').
      const showMonthDays = () => {
        const unit = body.querySelector('[data-field=unit]').dataset.value, start = body.querySelector('[data-field=start]').dataset.value;
        const shown = mode() === 'interval' && ['month', 'year'].includes(unit); body.querySelector('[data-month-day-field]').hidden = !shown; if (!shown) return;
        const on = onWeekdayOf({ onWeekday, unit, startDate: start }) || '';
        const choices = [['', unit === 'year' ? `${MONTHS[Number(start.slice(5, 7)) - 1]} ${Number(start.slice(8, 10))}` : `The ${ordinal(Number(start.slice(8, 10)))}`], ...weekdayChoices(start).map(k => [k, capitalize(onWeekdayText(start, k))])];
        body.querySelector('[data-month-days]').innerHTML = choices.map(([k, text]) => `<button type="button" class="week-nudge" data-month-day="${k}" aria-pressed="${on === k}">${text}</button>`).join('');
      };
      // The sentence above the fields: 'Roughly every 6 months, any day', 'Every Tue and Thu', 'Every 6 months, starting Jan 1'.
      const summary = () => {
        const every = Number(body.querySelector('[data-field=every]').value) || 1, unit = body.querySelector('[data-field=unit]').dataset.value;
        const often = rhythmText({ every, unit }), list = d => d.length === 7 ? 'any day' : daysText({ days: d }).replace(/, ([^,]*)$/, ' and $1');
        if (mode() === 'days') { const d = circles('set-day'); return !d.length ? 'Pick at least one day.' : d.length === 7 ? 'Every day' : `Every ${list(d)}`; }
        if (mode() === 'interval') { // her wording 2026-12-19; which day of the month since 2026-12-27
          const start = body.querySelector('[data-field=start]').dataset.value;
          return `${often}${['month', 'year'].includes(unit) ? ' ' + monthDayText(start, unit, onWeekdayOf({ onWeekday, unit, startDate: start })) : ''}, starting ${friendlyDate(start)}`;
        }
        const d = circles('turn-day');
        return `Roughly ${often.replace(/^E/, 'e')}, ${d.length === 7 ? 'any day' : d.length ? 'on ' + list(d) : 'pick a day'}. ${body.querySelector('[data-field=must-do]').checked ? 'It always gets a spot, even in a full week. If you miss it, it moves to the next day until it’s done.' : 'The app picks a light day near when it\'s due.'}`;
      };
      const refresh = () => {
        const m = months(); body.querySelector('[data-months-note]').textContent = m.length === 12 ? '(all year)' : '';
        body.querySelector('[data-turn-note]').textContent = circles('turn-day').length === 7 ? '(any day)' : '';
        const set = circles('set-day').length;
        body.querySelector('[data-days-note]').textContent = set >= 6 ? '(a daily task)' : '';
        // O7: minutes kept up by the timer say so until she types her own number.
        const timed = draft.timedRuns?.length && Number(body.querySelector('[data-field=minutes]').value) === task?.minutes;
        showStepMinutes(body, draft.parts, timed ? '(from your timer)' : '');
        // A one-time task (Repeats off) has no rhythm, day or months.
        const weekly = body.querySelector('[data-field=repeat]').checked;
        body.querySelectorAll('[data-weekly-only]').forEach(el => { el.hidden = !weekly; });
        // A one-time task has a date instead, or none, like Quick add's When.
        body.querySelector('[data-once-only]').hidden = weekly;
        const due = body.querySelector('[data-field=due]'), dueText = !due.dataset.value ? 'No date' : due.dataset.value === todayString() ? 'Today' : due.dataset.value === addDays(todayString(), 1) ? 'Tomorrow' : eventDateText(due.dataset.value);
        due.querySelector('.field-picker-text').textContent = dueText; due.setAttribute('aria-label', `When: ${dueText}`); body.querySelector('[data-due-clear]').hidden = !due.dataset.value;
        const until = body.querySelector('[data-field=until]'); until.hidden = !until.dataset.value;
        if (until.dataset.value) { until.querySelector('.field-picker-text').textContent = eventDateText(until.dataset.value); until.setAttribute('aria-label', `Last date: ${eventDateText(until.dataset.value)}`); }
        body.querySelectorAll('[data-task-ends]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.taskEnds === 'date') === !!until.dataset.value)));
        // Only the parts of the picked Schedule choice show (D14): app decides = how often + days it may use,
        // schedule days = the days, schedule intervals = how often + first date.
        if (weekly) {
          body.querySelectorAll('[data-sched]').forEach(el => { el.hidden = el.dataset.sched !== mode(); });
          body.querySelector('[data-often-field]').hidden = mode() === 'days';
          // Exact date (her note 2026-12-19): Date first, then Repeat (Roughly keeps 'How often').
          const often = body.querySelector('[data-often-field]'), dateField = body.querySelector('[data-date-field]');
          body.querySelector('[data-often-label]').textContent = mode() === 'interval' ? 'Repeat' : 'How often';
          if (mode() === 'interval' && dateField.nextElementSibling !== often) dateField.after(often);
          if (mode() !== 'interval' && often.nextElementSibling !== body.querySelector('[data-sched="turn"]')) body.querySelector('[data-sched="turn"]').before(often);
          showMonthDays();
          body.querySelector('[data-sched-summary]').textContent = summary();
          // O9: Goes with is for Roughly tasks, Keep apart (S165) for any that isn't daily. Shown like Meal Rotation's To-dos (her ask 2026-12-19): a + by the heading,
          // one line per link in the sentence's words ('A few days after Clean the microwave', her note 2026-12-19); a tap opens it in its own small window.
          body.querySelector('[data-link-field]').hidden = mode() === 'days' && circles('set-day').length >= 6;
          const leader = mode() === 'turn' && linkDraft && findTask(linkDraft.taskId);
          body.querySelector('[data-links]').innerHTML = (leader ? `<button type="button" class="prep-line" data-action="edit-link">${escapeHtml(capitalize(linkText(linkDraft, linkName(appData, linkDraft))))}</button>` : '')
            + apartDraft.map((x, i) => `<button type="button" class="prep-line" data-action="edit-apart" data-index="${i}">${escapeHtml(apartText(appData, x, draft))}</button>`).join('');
        }
        if (!tripsByHand) body.querySelector('[data-field=noTrips]').checked = tripsStart();
        body.querySelectorAll('[data-keep-off-row]').forEach(el => { el.hidden = !keepOffShown(el.dataset.keepOffRow); });
        body.querySelector('[data-keep-off]').hidden = !keepOffShown('noTrips') && !keepOffShown('noCompany');
      };
      // Unit opens the app's own choice list instead of the phone's pop-up list.
      const pickers = {
        unit: { title: 'How often', choices: () => UNITS.map(u => ({ value: u, label: u[0].toUpperCase() + u.slice(1) + 's' })), text: v => v + 's' },
      };
      if (quick) body.addEventListener('click', event => {
        const sw = event.target.closest('[data-field=repeat]'), tab = event.target.closest('[data-mode=pack]');
        if (!sw && !tab) return;
        const name = body.querySelector('[data-field=name]').value.trim(), typed = body.querySelector('[data-field=minutes]').value.trim(), minutes = typed ? Number(typed) : null;
        swapDialog(dialog, () => openQuickAdd({ name, minutes, mode: tab ? 'pack' : 'task', date: quick.date, notes: body.querySelector('[data-field=notes]').value.trim(), who: pickedWho(body, draft), parts: draft.parts, tagNames }), { keepHeight: !!tab });
      });
      body.addEventListener('click', event => {
        const sched = event.target.closest('[data-sched-mode]');
        if (sched) { body.querySelectorAll('[data-sched-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === sched))); refresh(); return; }
        const monthDay = event.target.closest('[data-month-day]');
        if (monthDay) { onWeekday = monthDay.dataset.monthDay || undefined; refresh(); body.querySelector(`[data-month-day="${monthDay.dataset.monthDay}"]`).focus({ preventScroll: true }); return; }
        const dayChip = event.target.closest('[data-turn-day],[data-set-day]');
        if (dayChip) { dayChip.setAttribute('aria-pressed', String(dayChip.getAttribute('aria-pressed') !== 'true')); refresh(); return; }
        const chip = event.target.closest('.month-chip');
        if (chip) { chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true')); refresh(); return; }
        const startField = event.target.closest('[data-field=start]');
        if (startField) {
          openDatePicker(startField.dataset.value, picked => { startField.dataset.value = picked; startField.querySelector('.field-picker-text').textContent = eventDateText(picked); refresh(); });
          return;
        }
        const ends = event.target.closest('[data-task-ends]'), start = body.querySelector('[data-field=start]').dataset.value, untilBox = body.querySelector('[data-field=until]'), dueBox = body.querySelector('[data-field=due]');
        if (ends) { untilBox.dataset.value = ends.dataset.taskEnds === 'never' ? '' : untilBox.dataset.value || addDays(start > todayString() ? start : todayString(), 365); refresh(); return; }
        if (event.target.closest('[data-field=until]')) { openDatePicker(untilBox.dataset.value, picked => { untilBox.dataset.value = picked; refresh(); }, start); return; }
        if (event.target.closest('[data-due-clear]')) { dueBox.dataset.value = ''; refresh(); return; }
        if (event.target.closest('[data-field=due]')) { openDatePicker(dueBox.dataset.value >= todayString() ? dueBox.dataset.value : todayString(), picked => { dueBox.dataset.value = picked; refresh(); }, todayString()); return; }
        const picker = event.target.closest('.field-picker');
        if (picker?.dataset.field === 'who') { pickDoer(picker, refresh); return; }
        if (picker) {
          const spec = pickers[picker.dataset.field], choices = spec.choices();
          openChoiceDialog({ title: spec.title, choices, value: picker.dataset.value, onPick: value => {
            const text = spec.text ? spec.text(value) : choices.find(c => c.value === value).label;
            picker.dataset.value = value; picker.querySelector('.field-picker-text').textContent = text;
            picker.setAttribute('aria-label', `${spec.title}: ${text}`); refresh();
          } });
          return;
        }
        const button = event.target.closest('[data-action]'); if (!button) return;
        const act = button.dataset.action;
        if (act === 'add-link' || act === 'edit-link' || act === 'edit-apart') {
          const old = act === 'edit-apart' ? apartDraft[Number(button.dataset.index)] : null, hasLink = !!(linkDraft && findTask(linkDraft.taskId));
          const drop = () => { if (old) apartDraft = apartDraft.filter(x => x !== old); else if (act === 'edit-link') linkDraft = null; };
          openLinkDialog(old ? { ...old, apart: true } : act === 'edit-link' ? linkDraft : null, draft.id, link => {
            const goesWith = link.apart ? act !== 'edit-link' && mode() === 'turn' && hasLink && linkDraft : link, rest = apartDraft.filter(x => x !== old);
            const next = link.apart ? link.picks.map(x => old && x.taskId === old.taskId && x.partId === old.partId ? old : { ...x, part: old?.part || null, from: null }) : [];
            if (goesWith && !goesWith.roughly && !goesWith.days && (link.apart ? next : rest).some(x => x.taskId === goesWith.taskId && (!x.partId || !goesWith.partId || x.partId === goesWith.partId))) throw Error(`It can’t be both on the same day as ${linkName(appData, goesWith)} and kept apart from it.`);
            const at = old ? apartDraft.indexOf(old) : apartDraft.length; drop(); if (link.apart) apartDraft.splice(at, 0, ...next); else linkDraft = link;
            refresh();
          }, () => { drop(); refresh(); }, mode() === 'turn' && (act === 'edit-link' || !hasLink),
          apartDraft.filter(x => x !== old && (x.part || null) === (old?.part || null)).map(x => x.taskId + (x.partId ? `|${x.partId}` : '')));
        }
      });
      body.addEventListener('change', refresh);
      body.addEventListener('input', event => { if (event.target.matches('[data-field=every],[data-field=minutes],[data-field=notes]')) refresh(); });
      wireStepsTags(body, draft, tagNames, refresh)();
      wireTaskTips(body);
      dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-turn-hint]'), 'task-when');
      readForm = () => {
        draft.name = body.querySelector('[data-field=name]').value.trim();
        draft.every = Number(body.querySelector('[data-field=every]').value);
        draft.unit = body.querySelector('[data-field=unit]').dataset.value;
        draft.minutes = typedMinutes(body.querySelector('[data-field=minutes]').value, draft.parts);
        if (draft.timedRuns && draft.minutes !== task?.minutes) delete draft.timedRuns; // her own number starts the average over
        draft.repeats = body.querySelector('[data-field=repeat]').checked;
        const weeklyGroup = draft.repeats, m0 = mode();
        delete draft.mealPrep; // v30's switch is gone (v33): Meal prep now goes by the name, see isMealPrepTask
        const m = months(); draft.months = m.length === 12 ? [] : m;
        const notes = body.querySelector('[data-field=notes]').value.trim(); if (notes) draft.notes = notes; else delete draft.notes;
        const who = pickedWho(body, draft); if (who) draft.who = who; else delete draft.who;
        if (weeklyGroup && m0 === 'turn' && body.querySelector('[data-field=must-do]').checked) draft.mustDo = true; else delete draft.mustDo;
        if (weeklyGroup && tripsByHand) draft.noTrips = body.querySelector('[data-field=noTrips]').checked; else delete draft.noTrips;
        if (keepOffOn('noCompany')) draft.noCompany = true; else delete draft.noCompany;
        delete draft.link;
        if (weeklyGroup && m0 === 'turn') {
          if (linkDraft && findTask(linkDraft.taskId)) draft.link = { ...linkDraft };
        }
        if (weeklyGroup) {
          delete draft.days; delete draft.startDate; delete draft.until; delete draft.evenAway; delete draft.onWeekday; draft.pinnedDay = null;
          if (m0 === 'turn') {
            const w = circles('turn-day'); if (!w.length) throw Error('Pick at least one day.');
            draft.kind = 'turn'; if (w.length < 7) draft.days = w;
          } else if (m0 === 'days') {
            // 6 or 7 days make a daily task (her answer 2026-12-19); fewer, a task on each of those days every week.
            const w = circles('set-day'); if (!w.length) throw Error('Pick the days for this task.');
            if (w.length >= 6) { draft.kind = 'always'; if (w.length < 7) draft.days = w; }
            else { draft.kind = 'pinned'; draft.days = w; draft.pinnedDay = w[0]; draft.every = 1; draft.unit = 'week'; }
          } else { draft.kind = 'interval'; draft.startDate = body.querySelector('[data-field=start]').dataset.value;
            const until = body.querySelector('[data-field=until]').dataset.value; if (until) draft.until = until;
            const on = onWeekdayOf({ ...draft, onWeekday }); if (on) draft.onWeekday = on; }
        }
        if (!m.length && weeklyGroup) { body.querySelector('.month-chips').scrollIntoView({ block: 'center' }); throw Error('Pick at least one month.'); }
        draft.parts = draft.parts.map(p => ({ ...p, name: p.name.trim() }));
        if (draft.parts.length && draft.parts.every(p => p.minutes !== null)) draft.minutes = taskMinutes(draft);
      };
    },
    onSave: () => {
      readForm();
      validateTask(draft, appData.groups);
      // Tag names to ids; a new name makes a tag inside the same Undo step.
      const known = tagNames.map(n => appData.groups.find(g => tagKey(g.name) === tagKey(n))?.id);
      if (known.every(Boolean)) draft.tags = known;
      apartDraft = apartDraft.filter(x => !x.part || draft.parts.some(p => p.id === x.part));
      const mineApart = apartDraft.filter(x => !x.from).map(({ taskId, partId, part }) => ({ taskId, partId, part })), apartChanged = apartKey(apartDraft) !== apartWas;
      if (mineApart.length) draft.apart = mineApart; else delete draft.apart;
      const withTags = d => { const t = touch(clone(draft)); t.tags = tagIdsFor(d, tagNames); return t; };
      // A date shows in this week's plan at once: a one-time task's own date, or a Set days or Exact date task's next ones.
      const today = todayString(), due = dialog.panel.querySelector('[data-field=due]').dataset.value || null, dueMoved = !isRepeating(draft) && (due !== oneTimeDate(appData, task || draft) || (!!task && isRepeating(task)));
      const datesChanged = setDatesKey(draft) && setDatesKey(draft) !== (task ? setDatesKey(task) : '');
      // Keep apart lines kept on another task that were taken off or changed here leave that task too.
      const saveApart = (d, t) => {
        if (!apartChanged) return;
        for (const o of d.tasks) if (o.id !== t.id && (o.apart || []).some(x => x.taskId === t.id)) { const left = o.apart.filter(x => x.taskId !== t.id || apartDraft.some(k => k.from === o.id && k.partId === (x.part || null) && k.part === (x.partId || null))); if (left.length !== o.apart.length) { if (left.length) o.apart = left; else delete o.apart; touch(o); } }
        ensureWeek(d, today); settleApart(d, today, e => e.taskId === t.id);
      };
      const place = (d, t) => { if (dueMoved) setOneTimeDate(d, t, due, today); else if (datesChanged) placeSetDates(d, t, today); if (mustDoKey(t) !== mustDoKey(task)) placeMustDo(d, t, today); if (JSON.stringify(t.link || null) !== JSON.stringify(task?.link || null)) placeLinked(d, t, today); if (task && (offTrips(t) !== offTrips(task) || !!t.noCompany !== !!task.noCompany || mustDo(t) !== mustDo(task))) clearKeptOff(d, t, today); saveApart(d, t); };
      const before = task ? JSON.stringify(task) : null;
      if (task) {
        // Parts that are new or edited get a fresh change time; untouched ones keep theirs.
        const old = new Map(task.parts.map(p => [p.id, JSON.stringify(p)]));
        draft.parts.forEach(p => { if (old.get(p.id) !== JSON.stringify(p)) touch(p); });
        if (JSON.stringify(draft) === before && !dueMoved && !apartChanged) return true;
        if (draft.every !== task.every || draft.unit !== task.unit) draft.rhythmSince = todayString();   // her own choice: suggestions start counting over
        return commitChange('Edit task', d => { const i = d.tasks.findIndex(t => t.id === task.id); d.tasks[i] = withTags(d); followTaskEdit(d, task, d.tasks[i]); place(d, d.tasks[i]); });
      }
      if (!commitChange('Add task', d => { const t = withTags(d); d.tasks.push(t); d.settings.setupDone = true; place(d, t); })) return false;
      setGroupOpen(`bucket:${rhythmBucket(draft)}`, true); renderView();
    },
    onDelete: task ? () => deleteTask(task.id) : null
  });
  return dialog;
}

/* Add tags (Meal Rotation v878's recipe tag pop-up, copied 2026-12-22): the task's tags as chips with an x, a box to type
   in, your other tags as '+ Kitchen' buttons that narrow as you type, and '+ Add "…"' for a new one. It stays open for
   several; the check keeps them (with anything still typed) and X drops them. Nothing is saved until the task is. */
function openTagPicker(current, onDone) {
  let draft = [...current];
  const addName = v => {   // an existing tag keeps its own spelling
    v = String(v || '').trim().replace(/\s+/g, ' '); if (!v) return;
    const known = appData.groups.find(g => tagKey(g.name) === tagKey(v))?.name || v;
    if (!draft.some(n => tagKey(n) === tagKey(known))) draft.push(known);
  };
  const dialog = openFormDialog({
    title: 'Add tags',
    build: body => {
      body.innerHTML = `<div class="recipe-tag-chips recipe-tag-dialog-chips" data-have></div>
        <input type="text" class="field-input recipe-tag-dialog-field" data-field="tag" placeholder="Type a tag" aria-label="Type a tag" autocomplete="off">
        <div class="recipe-tag-chips recipe-tag-suggestions" data-suggest aria-label="Your tags"></div>`;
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
    onSave: () => { addName(dialog.panel.querySelector('[data-field=tag]').value); onDone(draft); return true; }
  });
  return dialog;
}

function openLastDoneDialog(task) {
  const today = localDateString();
  const rows = task.parts.length ? task.parts.map(p => [p.id, p.name, p.lastDone]) : [[null, null, task.lastDone]];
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
        if (t.parts.length) t.parts.forEach((p, i) => { if (p.lastDone !== values[i]) touch(Object.assign(p, { lastDone: values[i] })); });
        else t.lastDone = values[0];
        touch(t);
      });
    },
    onDelete: () => {
      if (!commitChange('Clear last done', d => {
        const t = d.tasks.find(x => x.id === task.id);
        t.lastDone = null; t.parts.forEach(p => touch(Object.assign(p, { lastDone: null }))); touch(t);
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
    case 'starter': if (commitChange('Add starter tasks', addStarterTasks)) { showView('tasks'); showUndoToast('Starter tasks added'); } break;
    case 'start-empty': if (commitChange('Start empty', d => { d.settings.setupDone = true; })) showView('tasks'); break;
    case 'restore': chooseBackupFile(); break;
    case 'add-group': openGroupDialog(); break;
    case 'edit-groups': openGroupsList(); break;
    case 'add-bucket': {
      const key = button.closest('[data-bucket]').dataset.bucket;
      if (key === 'once') openQuickAdd({ when: 'none' });
      else openTaskDialog(null, null, BUCKET_PRESETS[key] || {});
      break;
    }
    case 'toggle-kind': { const s = readSet(CLOSED_KINDS_KEY), key = button.closest('[data-kind]').dataset.kind; s.has(key) ? s.delete(key) : s.add(key); writeSet(CLOSED_KINDS_KEY, s); renderView(); break; }
    case 'toggle-group': if (groupSearch.trim()) { toggleSearchFold(groupId); renderView(); break; } setGroupOpen(groupId, !readSet(OPEN_GROUPS_KEY).has(groupId)); renderView(); break;
    case 'edit-group': openGroupDialog(findGroup(groupId)); break;
    case 'add-task': openTaskDialog(null); break;
    case 'toggle-task': openTaskRow = openTaskRow === taskId ? null : taskId; renderView(); break;
    case 'edit-task': if (task) openTaskDialog(task); break;
    case 'edit-last-done': if (task) openLastDoneDialog(task); break;
    case 'pause': setTaskPaused(taskId, true); break;
    case 'resume': setTaskPaused(taskId, false); break;
    case 'schedule': if (task) scheduleTask(taskId); break;
    case 'done-today': if (task) doneFromLibrary(taskId); break;
    default: return false;
  }
  return true;
}
