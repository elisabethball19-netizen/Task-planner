/* All tasks and To-do lists (her ask 2026-12-19 07:46): a compact list of every task, not in groups, that she can sort
   and filter, with tick boxes. Ticking brings up a small bar at the bottom (like Meal Rotation's Meal Groups selection
   bar, #recipeBulkToolbar) for doing one thing to all of them (Done, Tags, Pause, Delete). A saved to-do list is, say, a weekly
   list for someone who helps clean. Both are tabs on the Tasks page, next to Groups.

   To-do list shape (data.todoLists): { id, name, taskIds: [ids, in order], ticks: { taskId: { date, logIds } }, changedAt }
   Ticking a task on a list marks it done today (last done and the week plan, like Done today); Reset ticks clears the
   ticks for next time and keeps the dates. The plain functions come first; the screens and dialogs follow. */
const TASK_LIST_SORTS = [['next', 'Up next'], ['last', 'Least recently done'], ['az', 'A to Z'], ['short', 'Shortest first'], ['long', 'Longest first']];   // 'Group' sort dropped with tags (2026-12-22); a saved 'group' falls back to Up next
const TASK_LIST_TIMES = [['any', 'Any time'], [10, '10 min or less'], [15, '15 min or less'], [30, '30 min or less'], [60, '1 hour or less']];
const TASK_LIST_KINDS = [['all', 'All kinds'], ['always', 'Every day'], ['turn', 'About every'], ['interval', 'Exactly every'], ['pinned', 'On set days'], ['after', 'After another task'], ['oneTime', 'One-time']];
const TASK_LIST_STATUS = [['active', 'Active'], ['paused', 'Paused'], ['done', 'Completed'], ['all', 'All tasks']];
const TASK_LIST_DEFAULTS = { sort: 'next', group: 'all', time: 'any', kind: 'all', status: 'active', who: 'all' };   // who: 'all', 'me' or a person's id

function taskKindKey(data, task) { return !isRepeating(task) ? 'oneTime' : afterOf(task) ? 'after' : task.kind; }
// How due a task is for "Up next": Every day tasks not done today count as due; one-time tasks go last.
function upNextRank(data, task, today) {
  const kind = taskKindKey(data, task);
  if (kind === 'oneTime') return -1;
  if (kind === 'after') return afterCount(data, task) / task.after.times;   // S338
  if (kind === 'always') return taskLastDone(task) === today ? 0 : 1;
  const pieces = task.parts.length ? task.parts.map(p => p.lastDone) : [task.lastDone];
  return Math.max(...pieces.map(d => rankOn(task, d, today)));
}
function taskListRows(data, today, view = TASK_LIST_DEFAULTS) {
  // view.group holds the picked tag's id (the key kept its old name so saved views still work).
  const v = { ...TASK_LIST_DEFAULTS, ...view };
  const q = String(v.q || '').trim().toLowerCase();
  const finished = t => isFinished(data, t) && (!v.as || isFinished(data, v.as(t)));   // S221: done one-time tasks only under Completed
  const rows = data.tasks.filter(t => (!q || t.name.toLowerCase().includes(q) || anyTags(data, t).some(g => g.name.toLowerCase().includes(q)) || sectionNameHit(finished(t) ? 'Completed' : t.paused ? 'Paused' : RHYTHM_BUCKETS.find(b => b[0] === rhythmBucket(t))[1], q))
    && (v.status === 'all' || (finished(t) ? 'done' : t.paused ? 'paused' : 'active') === v.status)
    && (v.group === 'all' || !data.groups.some(g => g.id === v.group) || hasTag(t, v.group))
    && (v.time === 'any' || taskMinutes(t) <= Number(v.time))
    && (v.kind === 'all' || taskKindKey(data, t) === v.kind)
    && (v.who === 'all' || (v.who === 'me' ? !taskHelper(data, t) : !data.people.some(p => p.id === v.who && !p.me) || t.who === v.who)));
  const name = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  const seen = new Map(rows.map(t => [t, v.as ? v.as(t) : t])), last = t => taskLastDone(seen.get(t)) || '';
  const sorts = {
    next: (a, b) => upNextRank(data, seen.get(b), today) - upNextRank(data, seen.get(a), today) || name(a, b),
    last: (a, b) => last(a).localeCompare(last(b)) || name(a, b),
    az: name,
    short: (a, b) => taskMinutes(a) - taskMinutes(b) || name(a, b),
    long: (a, b) => taskMinutes(b) - taskMinutes(a) || name(a, b)
  };
  if (v.status === 'done' && (v.sort === 'next' || !sorts[v.sort])) return [...rows].sort((a, b) => last(b).localeCompare(last(a)) || name(a, b));   // Up next says nothing here: latest first
  return [...rows].sort(sorts[v.sort] || sorts.next);
}
// A one-time task on a list is ticked only while it is done; a finished one shows there only while its tick does (S221), and is back on the list when it is brought back.
function listTick(data, list, task) { const tick = list.ticks?.[task.id]; return tick && (isRepeating(task) || taskLastDone(task)) ? tick : null; }
function listTasks(data, list) { return list.taskIds.map(id => data.tasks.find(t => t.id === id)).filter(t => t && (listTick(data, list, t) || !isFinished(data, t))); }

// Done today for one task (every step of a split task), ticking its entry on this week's plan too. Used inside commitChange.
function markTaskDoneToday(d, taskId, today) {
  const t = d.tasks.find(x => x.id === taskId); if (!t) return [];
  const logIds = [];
  const open = (d.week?.entries || []).filter(x => x.taskId === taskId && !x.done && !x.skipped).sort((a, b) => a.day - b.day);
  // A one-time task's line stands for all its steps, and an Every day task is ticked as a whole on Today.
  const whole = !t.parts.length || isEveryDayTask(t) || open.some(x => !x.partId);
  // Steps already ticked (S187) aren't marked a second time.
  const left = t.parts.filter(p => !stepIsDone(t, p, today));
  for (const partId of whole ? [null] : (left.length ? left : t.parts).map(p => p.id)) {
    const e = open.find(x => (x.partId || null) === partId);
    const logId = markDone(d, taskId, partId, isEveryDayTask(t), today, e?.late, e?.forDate); logIds.push(logId);
    if (e) touch(Object.assign(e, { done: true, doneDate: today, doneLogId: logId }));
  }
  return logIds;
}
function unmarkTaskDone(d, logIds) {
  for (const id of logIds || []) {
    const e = d.week?.entries.find(x => x.doneLogId === id);
    if (e) touch(Object.assign(e, { done: false, doneDate: null, doneLogId: null }));
    markUndone(d, id);
  }
}

/* ---------- screens ---------- */
const TASK_LIST_VIEW_KEY = 'ui:taskListView', LIBRARY_TAB_KEY = 'ui:libraryTab';
const taskSelection = new Set();
let taskSearch = '';   // the search box on All tasks (screen state, cleared when the app restarts)
function currentListView() { return { ...taskListView(), q: taskSearch, as: heldTask }; }   // as: rows stay in place while the page is open (S189)
function taskListView() { const v = appStorage.read(TASK_LIST_VIEW_KEY, {}); return { ...TASK_LIST_DEFAULTS, ...(v && typeof v === 'object' ? v : {}), ...(showsWho(appData) ? {} : { who: 'all' }) }; }
function libraryTab() { const t = appStorage.read(LIBRARY_TAB_KEY, 'groups'); return ['groups', 'all', 'lists'].includes(t) ? t : 'groups'; }
function libraryTabs(tab) {
  return `<div class="library-tabs" role="tablist">${[['groups', 'How often'], ['all', 'All tasks'], ['lists', 'To-do lists']].map(([k, t]) =>
    `<button type="button" class="library-tab" role="tab" data-action="library-tab" data-tab="${k}" aria-selected="${tab === k}" aria-pressed="${tab === k}">${t}</button>`).join('')}</div>`;
}
function choiceLabel(list, value) { return (list.find(([v]) => String(v) === String(value)) || list[0])[1]; }

function listFilters(view) {
  return [view.group !== 'all' && (findGroup(view.group)?.name || ''), view.time !== 'any' && choiceLabel(TASK_LIST_TIMES, view.time),
    view.kind !== 'all' && choiceLabel(TASK_LIST_KINDS, view.kind), view.status !== 'active' && choiceLabel(TASK_LIST_STATUS, view.status),
    view.who === 'me' ? 'Me' : view.who !== 'all' && helperName(appData, { who: view.who })].filter(Boolean);
}
// Count line above the list: how many tasks (and which filters), or how many are ticked; select all / deselect all
// icons on the right (Meal Rotation's grocerySelectionIcon pair, her ask 2026-12-19, S21).
function selectLine(rows, view) {
  // Ticked tasks that a search or filter hides still count: the bar's buttons act on all of them.
  const picked = rows.filter(t => taskSelection.has(t.id)).length, unseen = taskSelection.size - picked, filters = listFilters(view);
  if (!rows.length && !filters.length && !unseen) return '';
  const count = rows.length === 1 ? '1 task' : `${rows.length} tasks`;
  // While filtering: 'Showing 3 tasks: Kitchen, 15 min or less. Clear', as on Meal Groups (her ask 2026-12-23); Clear keeps sort and search.
  const text = taskSelection.size ? escapeHtml(`${picked} of ${rows.length} selected${unseen ? `, plus ${unseen} not shown` : ''}`) : filters.length ? filterLineHtml(`Showing ${count}: ${filters.join(', ')}.`, 'data-action="tl-filter-edit"', 'data-action="tl-clear-filters"') : count;
  return `<div class="tl-select-line"><span class="tl-count" role="status">${text}</span>
    <button type="button" class="iconbtn tick-all" data-action="tl-select-all" title="Select all" aria-label="Select all">${icon('pick')}</button>
    <button type="button" class="iconbtn tick-all" data-action="tl-deselect-all" title="Deselect all" aria-label="Deselect all"${taskSelection.size ? '' : ' disabled'}>${icon('pickClear')}</button></div>`;
}
function renderTaskList(main, tab) {
  const today = todayString(), view = currentListView(), rows = taskListRows(appData, today, view);
  for (const id of [...taskSelection]) if (!appData.tasks.some(t => t.id === id)) taskSelection.delete(id);
  // Sort and Filter are icons beside the + and open bottom sheets (her ask 2026-12-19, S19, like Meal Groups' sort sheet).
  const filtered = listFilters(view).length > 0;
  const head = `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">All Tasks</h2>
    <button type="button" class="iconbtn" data-action="tl-sort" title="Sort" aria-label="Sort: ${escapeHtml(choiceLabel(TASK_LIST_SORTS, view.sort))}">${icon('sort')}</button>
    ${filterButton(filtered, 'data-action="tl-filter"', 'Filter tasks')}
    <button type="button" class="iconbtn" data-action="tl-add" title="Add task" aria-label="Add task">${icon('plus')}</button></div>`;
  const list = rows.map(t => taskListRow(t, today)).join('') || '<p class="empty-note">No tasks match.</p>';
  const search = searchLine('tl-search', taskSearch);
  main.innerHTML = head + libraryTabs(tab) + search + `<div class="tl-results">${selectLine(rows, view)}<div class="tl-list">${list}</div></div>`;
  renderSelectionBar();
}
function taskListRow(task, today) {
  const weekly = isRepeating(task), last = taskLastDone(task);
  // Minutes in brackets after the name (her ask 2026-12-19, S18), not on the line under it.
  const bits = [helperName(appData, task), weekly ? scheduleText(task) : 'One-time',
    weekly ? (last ? `Last done ${friendlyDate(last, parseDate(today))}` : 'Not done yet') : last ? `Done ${friendlyDate(last, parseDate(today))}` : '', mustDo(task) ? 'Must do' : canWait(task) ? 'Can wait' : '', task.pinTop && canPin(appData, task) ? 'Pinned' : '', longNote(appData, task, today), task.paused ? 'Paused' : ''].filter(Boolean);
  const on = taskSelection.has(task.id), safe = escapeHtml(task.name);
  return `<div class="tl-row${on ? ' selected' : ''}" data-task-id="${task.id}"><input type="checkbox" class="pick-check tl-check" data-select="${task.id}"${on ? ' checked' : ''} aria-label="Select ${safe}">
    <button type="button" class="tl-name" data-action="tl-open"><span class="tl-title"><span class="tl-title-text">${safe}${displaySetting('showMinutes') && taskMinutes(task) ? ` <span class="tl-minutes">(${taskMinutes(task)} min)</span>` : ''}</span>${task.paused ? '' : dayPills(task)}</span><span class="tl-meta">${bits.map(b => `<span class="tl-bit">${escapeHtml(b)}</span>`).join(' · ')}</span></button></div>`;
}
function refreshSelectLine() {
  const line = document.querySelector('.tl-select-line'); if (!line) return;
  line.outerHTML = selectLine(taskListRows(appData, todayString(), currentListView()), currentListView());
}

// The floating bar while tasks are ticked, copied from Meal Rotation's #recipeBulkToolbar (her note 2026-12-19, S17):
// a pale green pill above the bottom edge, icons with small labels under them. Close ends it, in the same place
// and order as on Meal Rotation's bar (S400; S32 had taken it out while the bar was cramped); Deselect all does the same.
function renderSelectionBar() {
  let bar = document.getElementById('selectionBar');
  const show = currentView === 'tasks' && libraryTab() === 'all' && taskSelection.size > 0;
  document.body.classList.toggle('has-selection', show);
  if (!show) { bar?.remove(); return; }
  const picked = [...taskSelection].map(findTask).filter(Boolean), allDone = picked.every(t => isFinished(appData, t)), allPaused = picked.every(t => t.paused);
  if (!bar) { bar = document.createElement('section'); bar.id = 'selectionBar'; bar.setAttribute('aria-label', 'Selected tasks'); document.body.append(bar); bar.addEventListener('click', handleTaskListClick); }
  const b = (action, ic, text, label = text) => `<button type="button" class="sel-action" data-action="${action}" aria-label="${label}">${icon(ic)}<span>${text}</span></button>`;
  bar.innerHTML = `${allDone ? b('tl-not-done', 'undo', 'Not done') : b('tl-done', 'check', 'Done', 'Done today')}${b('tl-tags', 'tag', 'Tags')}${allDone ? '' : b(allPaused ? 'tl-resume' : 'tl-pause', allPaused ? 'resume' : 'pause', allPaused ? 'Resume' : 'Pause')}${b('tl-delete', 'trash', 'Delete')}${b('tl-clear', 'close', 'Close')}`;
}

function renderTodoLists(main, tab) {
  const head = `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">To-do Lists</h2>
    <button type="button" class="iconbtn" data-action="tdl-add" title="New list" aria-label="New list">${icon('plus')}</button></div>`;
  const lists = appData.todoLists || [];
  const body = lists.length ? searchLine('tdl-search', listSearch, 'Search lists') + `<div class="tdl-results">${todoListResults()}</div>`
    : `<p class="empty-note">No lists yet. Make as many as you like, for example one for errands and one for someone who helps clean.</p>`;
  main.innerHTML = head + libraryTabs(tab) + body + `<button type="button" class="add-part" data-action="tdl-add">${icon('plus')}<span>New list</span></button>`;
  installListDragging(main.querySelector('.tdl-results'));
  renderSelectionBar();
}
// With more than one list, each list folds (her ask 2026-12-19, S20): the name row is the toggle, with the
// right-side chevron (UI rule: down, flips up when open). Which lists are open is remembered on this phone.
const OPEN_LISTS_KEY = 'ui:openTodoLists';
let listSearch = '';   // the search box on To-do lists (screen state, S107)
function todoListResults() {
  const q = listSearch.trim().toLowerCase(), lists = appData.todoLists || [];
  if (!q) return lists.map(l => todoListCard(l)).join('');
  // A list found by name shows even when it is empty.
  const secs = lists.map(l => ({ list: l, name: l.name, items: listTasks(appData, l) })), empty = secs.filter(s => !s.items.length && sectionNameHit(s.name, q));
  return [...searchSections(secs, q, t => t.name.toLowerCase().includes(q)), ...empty].map(s => todoListCard(s.list, s.named || !s.items.length ? null : s.items)).join('') || '<p class="empty-note">No lists or tasks match.</p>';
}
// only: just these tasks of it (a search); the buttons for the whole list stay away then.
function todoListCard(list, only = null) {
  const tasks = listTasks(appData, list), ticked = tasks.filter(t => listTick(appData, list, t)).length;
  const folds = (appData.todoLists || []).length > 1, q = listSearch.trim().toLowerCase(), isOpen = !folds || (q ? searchFoldOpen(list.id, q) : readSet(OPEN_LISTS_KEY).has(list.id)), name = escapeHtml(list.name);
  const rows = (only || tasks).map(t => { const tick = listTick(appData, list, t), safe = escapeHtml(t.name);
    return `<div class="restock-item tdl-item${tick ? ' done' : ''}" data-task-id="${t.id}"><label class="days-task-hit days-task-box"><input type="checkbox" class="done-check" data-list-tick="${list.id}|${t.id}"${tick ? ' checked' : ''} aria-label="${tick ? 'Done' : 'Mark done'}: ${safe}"></label><button type="button" class="tdl-open" data-action="tdl-open-task"><span class="restock-name">${safe}</span>${displaySetting('showMinutes') && taskMinutes(t) ? `<span class="days-task-min">${taskMinutes(t)} min</span>` : ''}</button></div>`; }).join('');
  const minutes = tasks.reduce((n, t) => n + taskMinutes(t), 0);
  const sub = tasks.length ? `${ticked ? `${ticked} of ${tasks.length} done` : tasks.length === 1 ? '1 task' : `${tasks.length} tasks`}${displaySetting('showMinutes') && minutes ? ` · ${plannedText(minutes).replace(' planned', '').replace('About', 'about')}` : ''}` : '';
  const title = folds ? `<button type="button" class="tdl-toggle" data-action="tdl-toggle" aria-expanded="${isOpen}"><strong class="tdl-name">${name}</strong>${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button>`
    : `<strong class="tdl-name">${name}</strong>`;
  // Select all / deselect all icons in place of Reset ticks (her ask 2026-12-19, S21).
  const tools = isOpen && !only ? `${tasks.length ? `<button type="button" class="iconbtn tick-all" data-action="tdl-tick-all" title="Select all" aria-label="Select all on ${name}"${ticked === tasks.length ? ' disabled' : ''}>${icon('selectAll')}</button>
      <button type="button" class="iconbtn tick-all" data-action="tdl-reset" title="Deselect all" aria-label="Deselect all on ${name}"${ticked ? '' : ' disabled'}>${icon('deselectAll')}</button>` : ''}
      <button type="button" class="iconbtn" data-action="tdl-edit" title="Edit list" aria-label="Edit list ${name}">${icon('edit')}</button>` : '';
  return `<section class="tdl-card${folds ? ' folds' : ''}${isOpen ? ' open' : ''}" data-list-id="${list.id}"><div class="tdl-head">${title}${folds ? '' : tools}</div>
    ${sub ? `<p class="tdl-sub">${sub}</p>` : ''}
    ${isOpen ? `${folds && tools ? `<div class="tdl-tools">${tools}</div>` : ''}${rows || `<button type="button" class="add-part" data-action="tdl-edit" aria-label="Add tasks to ${name}">${icon('plus')}<span>Add tasks</span></button>`}` : ''}</section>`;
}
/* Hold and drag a task to another place on its list (S150, her ask 2026-12-27 5:18 PM); hold and let go opens its edit window.
   During a search only some of a list shows, so rows stay where they are then. */
function installListDragging(results) {
  if (!results) return;
  const items = card => [...card.querySelectorAll('.tdl-item')];
  installRowDragging(results, {
    pick: target => { const row = target.closest('.tdl-item'), card = row?.closest('.tdl-card'); return row && { row, card, next: row.nextSibling, still: !!listSearch.trim() || items(card).length < 2 }; },
    place: d => {
      // It passes a neighbour once its edge is over that one's middle, so rows of any height go back the way they came.
      const middle = r => { const box = r.getBoundingClientRect(); return box.top + box.height / 2; }, list = items(d.card), from = list.indexOf(d.row);
      let to = from; while (to < list.length - 1 && d.bottom > middle(list[to + 1])) to++;
      if (to === from) while (to > 0 && d.top < middle(list[to - 1])) to--;
      if (to !== from) d.card.insertBefore(d.row, to > from ? list[to].nextSibling : list[to]);
    },
    drop: d => {
      const listId = d.card.dataset.listId, ids = moveListTask(appData.todoLists.find(l => l.id === listId)?.taskIds || [], items(d.card).map(r => r.dataset.taskId), d.row.dataset.taskId);
      if (ids.join() === appData.todoLists.find(l => l.id === listId)?.taskIds.join()) return;
      if (!commitChange('Reorder list', dr => { touch(Object.assign(dr.todoLists.find(l => l.id === listId), { taskIds: ids })); })) renderView();
    },
    cancel: d => { if (d.card.contains(d.next) || !d.next) d.card.insertBefore(d.row, d.next); },
    hold: d => holdTask(d.row.dataset.taskId)?.()
  });
}
// The list's ids with one moved to where it now stands among the shown ones; ids not on screen keep their places.
function moveListTask(ids, shown, moved) {
  const next = ids.filter(id => id !== moved), at = shown.indexOf(moved);
  next.splice(at > 0 ? next.indexOf(shown[at - 1]) + 1 : shown.length > 1 ? next.indexOf(shown[1]) : 0, 0, moved);
  return next;
}
// Select all on a list: every unticked task is marked done today, in one Undo step.
function tickWholeList(listId) {
  const today = todayString(), l = appData.todoLists.find(x => x.id === listId); if (!l) return;
  const todo = listTasks(appData, l).filter(t => !listTick(appData, l, t)); if (!todo.length) return;
  commitChange('Tick all', d => {
    const dl = d.todoLists.find(x => x.id === listId); dl.ticks = { ...(dl.ticks || {}) };
    for (const t of todo) dl.ticks[t.id] = { date: today, logIds: markTaskDoneToday(d, t.id, today) };
    touch(dl);
  });
}

/* ---------- changes and dialogs ---------- */
function setTaskListView(patch) { appStorage.write(TASK_LIST_VIEW_KEY, { ...taskListView(), ...patch }); renderView(); }
// Bottom sheets (her ask 2026-12-19, S19), like Meal Groups' sort sheet: a tap on a row sorts and closes.
function openTaskListSort() {
  const now = taskListView().sort;
  const dialog = openFormDialog({
    title: 'Sort by', sheet: true, noSave: true,
    build: body => {
      body.innerHTML = `<div class="sheet-choices" role="radiogroup" aria-label="Sort by">${TASK_LIST_SORTS.map(([v, t]) =>
        `<label class="sheet-choice"><input type="radio" name="tl-sort" value="${escapeHtml(String(v))}"${String(v) === String(now) ? ' checked' : ''}><span>${escapeHtml(t)}</span></label>`).join('')}</div>`;
      body.addEventListener('change', e => { const r = e.target.closest('input[name=tl-sort]'); if (!r) return; setTaskListView({ sort: TASK_LIST_SORTS.find(([v]) => String(v) === r.value)[0] }); dialog.close(); });
    }
  });
  return dialog;
}
// The filter sheet (openFilterSheet in js/dialogs.js, the same as Meal Rotation's Filter meals).
const TASK_FILTER_DEFAULTS = { group: 'all', time: 'any', kind: 'all', status: 'active', who: 'all' };
function openTaskListFilter() {
  const tags = [...appData.groups].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })).map(g => [g.id, g.name]);
  const real = (list, none) => list.filter(([v]) => v !== none);
  return openFilterSheet({
    title: 'Filter tasks', view: { ...taskListView(), ...(findGroup(taskListView().group) ? {} : { group: 'all' }) }, defaults: TASK_FILTER_DEFAULTS,
    sections: [{ key: 'group', label: 'Tag', options: tags }, { key: 'time', label: 'Time', options: real(TASK_LIST_TIMES, 'any') },
      { key: 'kind', label: 'Schedule', options: real(TASK_LIST_KINDS, 'all') }, { key: 'status', label: 'Show', options: real(TASK_LIST_STATUS, 'active') },
      { key: 'who', label: 'Who does it', options: showsWho(appData) && doerChoices().length > 1 ? doerChoices().map(c => [c.value || 'me', c.label]) : [] }],
    count: draft => { const n = taskListRows(appData, todayString(), { ...currentListView(), ...draft }).length; return n === 1 ? '1 task matches.' : `${n} tasks match.`; },
    onApply: draft => setTaskListView(draft)
  });
}

// Tags for every ticked task (S327): shows the tags they all have; one added goes on all, an X takes it off all, their other tags stay.
function openBatchTags() {
  const picked = [...taskSelection].map(findTask).filter(Boolean); if (!picked.length) return;
  if (picked.length === 1) return openTagsDialog(picked[0]);
  const names = picked.map(t => taskTags(appData, t).map(g => g.name)), shared = names[0].filter(n => names.every(l => l.includes(n)));
  return openTagPicker(`${picked.length} tasks`, shared, now => {
    const off = shared.filter(n => !now.includes(n)), add = now.filter(n => !shared.includes(n)); if (!off.length && !add.length) return true;
    return commitChange('Edit tags', d => {
      const offIds = tagIdsFor(d, off), addIds = tagIdsFor(d, add);
      for (const { id } of picked) { const t = d.tasks.find(x => x.id === id), has = (t.tags || []).filter(g => !offIds.includes(g)); touch(t).tags = [...has, ...addIds.filter(g => !has.includes(g))]; }
    });
  }, names.some(l => l.length > shared.length) ? 'Some of these tasks have other tags too. Those stay.' : '');
}
/* New list or Edit list, one window (S151, her ask 2026-12-27 5:35 PM: the pencil opens the switches): the name, then every task
   with a switch, on = on this list, as on a trip's Master list (S148); switching one off takes it off. The box over the tasks
   finds them. A name she doesn't have: Enter, the 'as a new task' line or the check opens Quick add with it filled in (S348, her ask
   2026-12-31). Saving there saves this window too, in one Undo step, and lands on the list with the new task shadowed (`goToList`);
   closing it comes back here, nothing lost. on keeps what is switched on, items the list order. */
function openListDialog(list) {
  const today = todayString(), start = list ? listTasks(appData, list).map(t => t.id) : [], away = list ? list.taskIds.filter(id => !start.includes(id)) : [], items = [...start], on = new Set(start), same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  let typed = '', used = false, draw = () => {};   // used: a switch was tapped in this search, so the words left in the box aren't a new task
  // Paused tasks show only in a search, finished one-time tasks not at all, unless they are on the list.
  const rows = () => taskListRows(appData, today, { sort: 'az', status: 'all', q: typed }).filter(t => start.includes(t.id) || ((typed || !t.paused) && (isRepeating(t) || !taskLastDone(t))));
  // What the typed words name already: a new task in this window, one on the list, or one she has.
  const match = () => { const named = rows().filter(t => same(t.name, typed)); return (named.find(t => on.has(t.id)) || named[0])?.id; };
  const set = (item, yes) => { if (yes) { if (!items.includes(item)) items.push(item); on.add(item); } else on.delete(item); };
  const id = list?.id || newId(), nowOn = () => items.filter(i => on.has(i) && findTask(i));
  const listName = () => {
    const name = dialog.panel.querySelector('[data-field=name]').value.trim();
    if (!name) throw Error('Give the list a name.');
    if ((appData.todoLists || []).some(l => l.id !== list?.id && l.name.toLowerCase() === name.toLowerCase())) throw Error(`There is already a list called ${name}.`);
    return name;
  };
  const put = (d, name, now) => {
    if (!Array.isArray(d.todoLists)) d.todoLists = [];
    const ids = [...now, ...away.filter(x => !now.includes(x))];   // away: finished ones the list doesn't show keep their place on it
    if (!list) { d.todoLists.push(touch({ id, name, taskIds: ids, ticks: {} })); return; }
    const l = d.todoLists.find(x => x.id === id), ticks = { ...(l.ticks || {}) }; for (const k of Object.keys(ticks)) if (!ids.includes(k)) delete ticks[k];   // one taken off loses its tick
    touch(Object.assign(l, { name, taskIds: ids, ticks }));
  };
  const addNew = () => {
    const name = listName(), now = nowOn(); dialog.panel.querySelector('[data-action-input=tdl-pick]').blur();   // the keyboard goes down, as for any window
    openQuickAdd({ name: typed, when: 'none', list: { put: (d, ids) => put(d, name, [...now, ...ids]), land: ids => goToList(id, ids) } });
  };
  const dialog = openFormDialog({
    title: list ? 'Edit list' : 'New to-do list', deleteLabel: 'Delete list', refresh: () => draw(),
    build: body => {
      body.innerHTML = `<label class="field"><span class="field-label">Name</span><input type="text" class="field-input" data-field="name" autocomplete="off" placeholder="List name, like Errands" value="${escapeHtml(list?.name || '')}"></label>
        <span class="field-label tdl-pick-label">Tasks</span><div class="tdl-pick-top">${searchLine('tdl-pick', '', 'Type a task, or turn one on')}</div><div class="tdl-pick-list"></div>`;
      const input = body.querySelector('[data-action-input=tdl-pick]'); input.enterKeyHint = 'done';
      const rowsBox = body.querySelector('.tdl-pick-list');
      const row = (t, meta) => `<label class="tl-row" data-task-id="${t.id}"><input type="checkbox" class="preference-switch" role="switch" data-pick="${t.id}"${on.has(t.id) ? ' checked' : ''} aria-label="On this list: ${escapeHtml(t.name)}"><span class="tl-name"><span class="tl-title">${escapeHtml(t.name)}</span><span class="tl-meta">${escapeHtml(meta)}</span></span></label>`;
      draw = () => {
        rowsBox.innerHTML = `${typed && !match() ? `<button type="button" class="add-part tdl-new" data-new>${icon('plus')}<span>Add “${escapeHtml(typed)}” as a new task</span></button>` : ''}
          ${rows().map(t => row(t, [isRepeating(t) ? scheduleText(t) : 'One-time', t.paused ? 'Paused' : ''].filter(Boolean).join(' · '))).join('')}`;
      };
      const takeTyped = () => {
        if (!typed) return;
        const found = match(); if (!found) { try { addNew(); } catch (err) { dialog.showError(err.message); } return; }
        if (on.has(found)) { dialog.showError(`${typed} is already on this list.`); return; }
        set(found, true); typed = ''; input.value = ''; draw();
        // Up to the first rows, with the box still at the top.
        const box = body.querySelector('.tdl-pick-top'); body.scrollTop = Math.min(body.scrollTop, rowsBox.offsetTop - box.offsetHeight - body.offsetTop);
      };
      input.addEventListener('input', () => { typed = input.value.trim().replace(/\s+/g, ' '); used = false; draw(); dialog.showError(''); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (used) input.blur(); else takeTyped(); } });
      // The keyboard goes down only after the tap, so the line doesn't move away from under it.
      rowsBox.addEventListener('pointerdown', e => { if (e.target.closest('[data-new]')) e.preventDefault(); });
      rowsBox.addEventListener('mousedown', e => { if (e.target.closest('[data-new]')) e.preventDefault(); });
      rowsBox.addEventListener('click', e => { if (e.target.closest('[data-new]')) takeTyped(); });
      rowsBox.addEventListener('change', e => { const c = e.target; used = true; set(c.dataset.pick, c.checked); });
      draw();
    },
    onSave: () => {
      const name = listName();
      if (typed && !used) { const found = match(); if (!found) { addNew(); return false; } set(found, true); }
      const now = nowOn();
      if (list && name === list.name && now.every(i => start.includes(i)) && start.every(i => now.includes(i))) return true;
      if (!list) writeSet(OPEN_LISTS_KEY, readSet(OPEN_LISTS_KEY).add(id));   // a new list shows open
      const ok = commitChange(list ? 'Edit list' : 'New list', d => put(d, name, now));
      if (ok && !list) { taskSelection.clear(); renderView(); }
      return ok;
    },
    onDelete: list ? () => { confirmListDelete(list, dialog); return false; } : null
  });
  return dialog;
}
// Deleting a to-do list asks first, and Undo still works (her ask 2026-12-27 5:37 PM; other deletes don't ask, UI rule 76).
function confirmListDelete(list, listDialog) {
  openFormDialog({
    title: `Delete ${list.name}?`, saveLabel: 'Delete list',
    build: body => { body.innerHTML = '<p class="muted">Its tasks stay in the app. Only the list goes.</p>'; },
    onSave: () => { afterDialogClosed(() => {
      if (!commitChange('Delete list', d => { d.todoLists = d.todoLists.filter(l => l.id !== list.id); })) return;
      listDialog.close(); afterDialogClosed(() => showUndoToast(`${list.name} deleted`));
    }); }
  });
}
// S348: tasks just made for a list: closes the windows and shows the list, open, with their shadow, as `goToNewTasks` does elsewhere.
function goToList(listId, ids) {
  leaveDialogsThen(() => {
    writeSet(OPEN_LISTS_KEY, readSet(OPEN_LISTS_KEY).add(listId)); listSearch = ''; taskSelection.clear(); renderView();   // a search left there would hide them
    const rows = ids.map(id => document.querySelector(`#view .tdl-card[data-list-id="${listId}"] .tdl-item[data-task-id="${id}"]`)).filter(Boolean);
    if (rows.length) showOpened(rows[0], 'instant'); rows.forEach(flashRow);
  });
  return true;
}

function batchDone() {
  const ids = [...taskSelection].filter(id => findTask(id) && !findTask(id).paused && !isFinished(appData, findTask(id))), today = todayString(); if (!ids.length) return;
  if (commitChange(ids.length === 1 ? 'Done' : `Done ${ids.length} tasks`, d => { ids.forEach(id => markTaskDoneToday(d, id, today)); })) {
    taskSelection.clear(); renderView();
  }
}
function batchNotDone() {
  const ids = [...taskSelection].filter(id => findTask(id)), today = todayString();
  if (commitChange('Not done', d => { ids.forEach(id => markOneTimeNotDone(d, id, today)); })) {
    taskSelection.clear(); renderView(); showUndoToast(`${ids.length === 1 ? '1 task' : `${ids.length} tasks`} ${movedToText(ids.map(findTask))}`);
  }
}
function batchPause(paused) {
  const ids = [...taskSelection].filter(id => findTask(id));
  if (commitChange(paused ? 'Pause tasks' : 'Resume tasks', d => { d.tasks.filter(t => ids.includes(t.id) && !!t.paused !== paused && !isFinished(d, t)).forEach(t => { touch(Object.assign(t, { paused })); if (!paused) placeResumed(d, t, todayString()); }); })) {
    taskSelection.clear(); renderView(); showUndoToast(`${ids.length === 1 ? '1 task' : `${ids.length} tasks`} ${paused ? 'paused' : movedToText(ids.map(findTask))}`);
  }
}
function batchDelete() {
  const ids = [...taskSelection].filter(id => findTask(id));
  if (commitChange(ids.length === 1 ? 'Delete task' : `Delete ${ids.length} tasks`, d => {
    d.tasks = d.tasks.filter(t => !ids.includes(t.id));
    (d.todoLists || []).forEach(l => { if (l.taskIds.some(id => ids.includes(id))) touch(Object.assign(l, { taskIds: l.taskIds.filter(id => !ids.includes(id)) })); });
  })) { taskSelection.clear(); renderView(); showUndoToast(`${ids.length === 1 ? '1 task' : `${ids.length} tasks`} deleted`); }
}
function setListTick(listId, taskId, on) {
  const today = todayString();
  commitChange(on ? 'Done' : 'Not done', d => {
    const l = d.todoLists.find(x => x.id === listId); if (!l) return;
    l.ticks = { ...(l.ticks || {}) };
    if (on) l.ticks[taskId] = { date: today, logIds: markTaskDoneToday(d, taskId, today) };
    else { const tick = l.ticks[taskId]; if (tick?.date === today) unmarkTaskDone(d, tick.logIds); if (!isRepeating(d.tasks.find(x => x.id === taskId))) markOneTimeNotDone(d, taskId, today); delete l.ticks[taskId]; }
    touch(l);
  });
}

/* S345 (her ask 2026-12-31): only the box ticks; the name opens the task on How often, like a name on Today does on This Week (openOnWeek).
   Back returns to the same spot on the lists (openListSpot, from popstate in js/app.js). */
function openOnHowOften(id) {
  const task = findTask(id); if (!task) return;
  history.replaceState({ ...history.state, listSpot: scrollY }, ''); history.pushState({ taskPlannerView: 'tasks', params: null }, '');
  appStorage.write(LIBRARY_TAB_KEY, 'groups'); groupSearch = '';   // a search left there would hide it
  setGroupOpen(isFinished(appData, task) ? COMPLETED_CARD : task.paused ? PAUSED_CARD : `bucket:${rhythmBucket(task)}`, true);
  openTaskRow = id; openStepRow = null; renderView(); window.scrollTo(0, 0);
  const row = document.querySelector(`#view .task-row[data-task-id="${id}"]`); if (!row) return;
  showOpened(row, 'instant'); row.querySelector('.task-toggle')?.focus({ preventScroll: true }); flashRow(row);
}
function openListSpot(y) {
  const { listSpot, ...state } = history.state || {}; history.replaceState(state, '');   // once: a window closed there later must not jump to it
  openTaskRow = null; appStorage.write(LIBRARY_TAB_KEY, 'lists'); renderView(); window.scrollTo({ top: y, behavior: 'instant' });
}

/* ---------- taps ---------- */
function handleTaskListClick(event) {
  const button = event.target.closest('[data-action]'); if (!button) return false;
  const taskId = button.closest('[data-task-id]')?.dataset.taskId, listId = button.closest('[data-list-id]')?.dataset.listId;
  switch (button.dataset.action) {
    case 'library-tab': appStorage.write(LIBRARY_TAB_KEY, button.dataset.tab); renderView(); window.scrollTo(0, 0); break;
    case 'tl-add': openTaskDialog(null); break;
    case 'tl-open': { const t = findTask(taskId); if (t) openTaskDialog(t); break; }
    case 'tl-sort': openTaskListSort(); break;
    case 'tl-filter': if (listFilters(taskListView()).length) setTaskListView(TASK_FILTER_DEFAULTS); else openTaskListFilter(); break;   // struck funnel: one tap turns it off
    case 'tl-filter-edit': openTaskListFilter(); break;
    case 'tl-clear-filters': setTaskListView(TASK_FILTER_DEFAULTS); break;
    case 'tl-select-all': taskListRows(appData, todayString(), currentListView()).forEach(t => taskSelection.add(t.id)); renderView(); break;
    case 'tl-deselect-all': taskSelection.clear(); renderView(); break;
    case 'tl-clear': taskSelection.clear(); renderView(); break;
    case 'tl-tags': openBatchTags(); break;
    case 'tl-done': batchDone(); break;
    case 'tl-not-done': batchNotDone(); break;
    case 'tl-pause': batchPause(true); break;
    case 'tl-resume': batchPause(false); break;
    case 'tl-delete': batchDelete(); break;
    case 'tdl-open-task': openOnHowOften(taskId); break;
    case 'tdl-add': openListDialog(null); break;
    case 'tdl-edit': { const l = appData.todoLists.find(x => x.id === listId); if (l) openListDialog(l); break; }
    case 'tdl-toggle': { const show = () => redrawOpened('.tdl-card', c => c.dataset.listId === listId); if (listSearch.trim()) { toggleSearchFold(listId); show(); break; } const open = readSet(OPEN_LISTS_KEY); open.has(listId) ? open.delete(listId) : open.add(listId); writeSet(OPEN_LISTS_KEY, open); show(); break; }
    case 'tdl-tick-all': tickWholeList(listId); break;
    case 'tdl-reset': {
      const l = appData.todoLists.find(x => x.id === listId);
      if (l) commitChange('Clear ticks', d => { touch(Object.assign(d.todoLists.find(x => x.id === listId), { ticks: {} })); });
      break;
    }
    default: return false;
  }
  return true;
}
// Typing in the search box redraws only the results, so the keyboard stays up.
function handleTaskListInput(event) {
  if (event.target.matches('[data-action-input=tdl-search]')) { listSearch = event.target.value; const at = document.querySelector('.tdl-results'); if (at) at.innerHTML = todoListResults(); return true; }
  if (!event.target.matches('[data-action-input=tl-search]')) return false;
  taskSearch = event.target.value;
  const today = todayString(), rows = taskListRows(appData, today, currentListView()), box = document.querySelector('.tl-results');
  if (box) box.innerHTML = selectLine(rows, currentListView())
    + `<div class="tl-list">${rows.map(t => taskListRow(t, today)).join('') || '<p class="empty-note">No tasks match.</p>'}</div>`;
  return true;
}

/* Quick add (her ask 2026-12-19): a one-time task from any page, by the + at the bottom right (like Meal Rotation's
   corner button). Name, minutes, and when: Today, Tomorrow, a picked date, or no date. It is a one-time task
   (repeats: false). It has who does it too; steps, links, notes and tags are on the task's card (S287). A date in this week puts it on that
   day's card; a later date is planned when that week comes (task.dueDate).
   preset.list: opened from a to-do list's window (S348): { put(draft, ids) saves the list with the new tasks on it, land(ids) shows it }.
   Other windows use the same way back (Link task, S354): put is optional, check(task) may throw to refuse it. A line or a
   note made into a task (S356, js/notes.js) has extra() = what shows under Who does it; it is one task, so Add several isn't offered. */
function openQuickAdd(preset = {}) {
  const cook = preset.cook || newCookState(); let cookField = null;   // S376, js/cook.js
  const today = todayString();
  // Repeats (her asks 2026-12-20): the switch swaps Quick add for the full New task window, name and minutes carried over.
  // date: opened from a day in Plan ahead; Repeats then starts as an Exact date task from that day.
  const onDay = isDateString(preset.date) && preset.date >= today ? preset.date : null;
  const draft = { when: onDay ? (onDay === today ? 'today' : onDay === addDays(today, 1) ? 'tomorrow' : 'date') : ['today', 'tomorrow', 'none'].includes(preset.when) ? preset.when : 'today', date: onDay || today, mode: preset.mode === 'pack' ? 'pack' : 'task', who: preset.who || '' };
  // O6 (her ask 2026-12-19: she adds to a trip's list for weeks as things occur to her): when a trip is coming up,
  // Quick add can put an item on its packing list (and the master list) instead of adding a task.
  let trips = typeof upcomingTrips === 'function' ? upcomingTrips(appData, today).slice(0, 4) : [];
  if (preset.list || preset.add) trips = [];   // a task for a to-do list, never something to pack; add: from Plan ahead's + (kindField in js/calendar.js), where Kind stands in place of the tabs
  // O19 (her ask 2026-12-21 7:55 AM): from a trip's page or its settings, Quick add opens on Packing list for that trip.
  const here = preset.trip && appData.events.find(e => e.id === preset.trip.eventId);
  if (here) { const pick = trips.find(x => x.event.id === here.id && x.start === preset.trip.start); trips = pick ? [pick, ...trips.filter(x => x !== pick)] : [{ event: here, start: preset.trip.start }, ...trips].slice(0, 4); }
  draft.trip = trips[0] || null; draft.sectionId = preset.section !== undefined ? preset.section : trips.length ? packSections(appData)[0]?.id || null : null;   // section: the one open on the trip's page (S85)
  const packOpts = trips.length ? packNewOptions() : null; let redrawPack = null;   // S87: the options for a new packing item
  // One date box (her yes 2026-12-22, replacing the Today / Tomorrow / Pick a date / No date radios): starts on Today,
  // a tap opens the calendar, the x beside it means No date. Today and Tomorrow are said in words.
  const whenText = () => ({ today: 'Today', tomorrow: 'Tomorrow', date: eventDateText(draft.date), week: THIS_WEEK, none: 'No date' })[draft.when];
  const dialog = openFormDialog({
    title: preset.add ? 'Add to the calendar' : 'Quick add', saveLabel: 'Add task',
    build: body => {
      body.dataset.barCheck = 'keyboard'; // the check above the keyboard only closes the keyboard, both tabs (S158)
      body.classList.add('task-editor'); // headings and spacing like the task editor (her note 2026-12-20)
      const readMore = () => { draft.who = pickedWho(body, draft); };
      const showMore = () => { readMore(); showLongNote(body, ['none', 'week'].includes(draft.when) ? makeTask({ repeats: false, who: draft.who, minutes: typedMinutes(body.querySelector('[data-field=minutes]').value) }) : null); };
      const draw = () => {
        readMore();
        const name = body.querySelector('[data-field=name]')?.value ?? preset.name ?? '', minutes = body.querySelector('[data-field=minutes]')?.value ?? (Number.isInteger(preset.minutes) && preset.minutes >= 0 ? String(preset.minutes) : '');   // optional (her ask 2026-12-22): empty counts as 15 min
        // Task / Packing list as folder tabs like the Tasks page (her ask 2026-12-20); only while a trip is coming up.
        const modes = trips.length ? quickAddTabs(draft.mode) : '';
        cookField = null;
        if (draft.mode === 'pack') {
          const known = findPackItemByName(appData, name);
          body.innerHTML = modes + `<label class="field"><span class="field-label">Item</span><input type="text" class="field-input" data-field="name" aria-label="What to pack" placeholder="What to pack, like Bug spray" value="${escapeHtml(name)}"></label>
            ${trips.length === 1 ? `<p class="field-hint">${escapeHtml(`For ${trips[0].event.name}, ${eventDateText(trips[0].start)}`)}</p>` : `<div class="field"><span class="field-label">Which trip?</span><div class="radio-picks">${trips.map(x => `<button type="button" class="radio-pick" data-trip="${x.event.id}|${x.start}" aria-pressed="${draft.trip.event.id === x.event.id && draft.trip.start === x.start}">${escapeHtml(`${x.event.name} · ${eventDateText(x.start)}`)}</button>`).join('')}</div></div>`}
            <div class="field" data-pack-section${known ? ' hidden' : ''}><span class="field-label">Section</span>${pickerButton('section', draft.sectionId || '', packSectionName(appData, draft.sectionId), 'Section')}</div><div data-new-more${known ? ' hidden' : ''}></div>`;
          redrawPack = wirePackNewOptions(body.querySelector('[data-new-more]'), packOpts, () => ({ names: [body.querySelector('[data-field=name]').value.trim()], date: draft.trip.start, trip: { eventId: draft.trip.event.id, start: draft.trip.start } }), true);
          return;
        }
        body.innerHTML = modes + `<label class="field">${preset.add ? '' : '<span class="field-label">Task</span>'}<input type="text" class="field-input" data-field="name" aria-label="Task name" placeholder="${TASK_NAME_HINT}" value="${escapeHtml(name)}"></label>${preset.add ? kindField('task', true) : ''}
          <label class="field"><span class="field-label">How long does it take you?</span><span class="field-row"><input type="number" class="field-input field-number" data-field="minutes" inputmode="numeric" min="0" max="600" aria-label="Minutes (optional)" placeholder="–" value="${escapeHtml(minutes)}"><span class="field-word">min <span class="field-note" data-minutes-optional>(optional)</span></span></span></label>${LONG_FIELD}
          ${repeatSwitch(false)}
          <div class="field"><span class="field-label">When</span><div class="field-row">
            <button type="button" class="field-input field-picker" data-when-box aria-label="When: ${escapeHtml(whenText())}"><span class="field-picker-text">${escapeHtml(whenText())}</span>${icon('week')}</button>
            ${draft.when !== 'none' ? `<button type="button" class="iconbtn when-clear" data-when-clear title="No date" aria-label="No date">${icon('close')}</button>` : ''}</div></div>
          ${whoField(draft)}${preset.list?.extra?.() || ''}${onDay || preset.list?.extra ? '' : `<button type="button" class="add-part" data-add-several>${icon('plus')}<span>Add several tasks at once</span></button>`}`;
        wireTaskTips(body); wireCookIdeas(body); cookField = wireCookField(body, cook); showMore();   // js/cook.js
      };
      body.addEventListener('input', e => {
        if (e.target.matches('[data-field=minutes]')) showMore();
        const row = draft.mode === 'pack' && e.target.matches('[data-field=name]') && body.querySelector('[data-pack-section]');
        if (row) { row.hidden = body.querySelector('[data-new-more]').hidden = !!findPackItemByName(appData, e.target.value); redrawPack(); }
      });
      body.addEventListener('click', e => {
        const rp = e.target.closest('[data-field=repeat]');
        // To the full repeat form (Repeats switch), name and minutes carried over.
        const toRepeat = () => {
          readMore();
          const name = body.querySelector('[data-field=name]').value.trim(), typed = body.querySelector('[data-field=minutes]').value.trim(), minutes = typed ? Number(typed) : null;
          const fields = { ...(name ? { name } : {}), ...(Number.isInteger(minutes) && minutes >= 0 && minutes <= 600 ? { minutes } : {}), ...(draft.who ? { who: draft.who } : {}) };
          const day = onDay && { today, tomorrow: addDays(today, 1), date: draft.date, week: onDay, none: onDay }[draft.when];
          if (day) Object.assign(fields, { kind: 'interval', every: 1, unit: 'month', startDate: day });
          swapDialog(dialog, () => openTaskDialog(null, null, fields, { trips: trips.length > 0, date: day, list: preset.list, cook, add: preset.add }));
        };
        const kind = e.target.closest('[data-kind]')?.dataset.kind;
        if (kind) { if (kind === 'task') return; readMore();
          const typed = body.querySelector('[data-field=minutes]').value.trim(), day = { today, tomorrow: addDays(today, 1), date: draft.date }[draft.when] || onDay || today;
          taskToEvent(dialog, preset.add, kind, day, { name: body.querySelector('[data-field=name]').value.trim(), ...(typed ? { minutes: Number(typed) } : {}), who: draft.who, cook }); return; }
        if (rp) { toRepeat(); return; }
        if (e.target.closest('[data-add-several]')) {
          const name = body.querySelector('[data-field=name]').value.trim(), typed = body.querySelector('[data-field=minutes]').value.trim();
          swapDialog(dialog, () => openAddSeveral(name ? `${name}${typed ? `, ${typed} min` : ''}\n` : '', preset.list)); return;
        }
        const who = e.target.closest('[data-field=who]'); if (who) { pickDoer(who, showMore); return; }
        const w = e.target.closest('[data-when-box],[data-when-clear]'), m = e.target.closest('[data-mode]'), tr = e.target.closest('[data-trip]'), sec = e.target.closest('[data-field=section]');
        // The window keeps its height when switching tabs (her note 2026-12-20: no jumping smaller).
        if (m) {
          const panel = body.closest('.form-dialog-panel'), h = Math.max(panel.offsetHeight, Number(panel.dataset.keepHeight) || 0);
          panel.dataset.keepHeight = h; panel.style.minHeight = `min(${h}px, 100%)`; body.style.flex = '1 1 auto';
          draft.mode = m.dataset.mode; draw(); return;
        }
        if (tr) { const [id, start] = tr.dataset.trip.split('|'); draft.trip = trips.find(x => x.event.id === id && x.start === start) || draft.trip; draw(); return; }
        if (sec) { openChoiceDialog({ title: 'Section', choices: [...packSections(appData).map(x => ({ value: x.id, label: x.name })), { value: '', label: 'Other' }], value: draft.sectionId || '', onPick: v => { draft.sectionId = v || null; draw(); } }); return; }
        if (w) {
          if (w.matches('[data-when-clear]')) { draft.when = 'none'; draw(); return; }
          const current = { today, tomorrow: addDays(today, 1), date: draft.date, week: today, none: today }[draft.when];
          openDatePicker(current, picked => { if (picked === 'week') { draft.when = 'week'; draw(); return; } draft.when = picked === today ? 'today' : picked === addDays(today, 1) ? 'tomorrow' : 'date'; draft.date = picked; draw(); }, today, '', true);
        }
      });
      draw();
    },
    onSave: () => {
      if (draft.mode === 'pack') {
        const name = dialog.panel.querySelector('[data-field=name]').value.trim(), trip = draft.trip;
        if (!name) throw Error('Type what to pack.');
        const ok = packChange('Add to packing list', trip.event.id, trip.start, (d, event, list) => { addTypedToTrip(d, list, name, draft.sectionId, packOpts); });
        return ok;
      }
      // How long is optional (her ask 2026-12-22 11:35 PM): left empty, the task counts as 15 min for planning.
      const name = dialog.panel.querySelector('[data-field=name]').value.trim(), minutes = cookField.minutes();
      validateTask(makeTask({ repeats: false, name, minutes }), appData.groups);
      const dueDate = { today, tomorrow: addDays(today, 1), date: draft.date, week: null, none: null }[draft.when];
      let id = null;
      return commitChange('Quick add', d => {
        id = addOneTimeTask(d, today, { name, minutes, dueDate, thisWeek: draft.when === 'week', who: pickedWho(dialog.panel, draft) }).id;   // js/plan.js, shared with the Today app
        cookField.save(d, id, today); preset.list?.put?.(d, [id]);
      }) && (preset.list ? preset.list.land([id]) : goToNewTasks([id]));
    }
  });
  return dialog;
}

/* Several one-time tasks at once (S223, her ask 2026-12-29 to import a list from her notebook): one per line, typed or
   pasted, all with no date. A line may end in its time: 'Fix the gate, 90 min', 'Fix the gate 1.5 hours', 'Fix the gate, 90'.
   A number with neither a comma nor a unit is part of the name. Names she already has, or that are in the list twice, are left out. */
function readTaskLines(text, tasks, noTime = typedMinutes('')) {   // noTime: the minutes of a line without a time
  const key = n => n.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim(), have = new Set(tasks.map(t => key(t.name))), rows = [], skipped = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.trim().replace(/^(?:[-*•·]\s*)+/, '').trim(); if (!line) continue;
    const m = line.match(/^(.*?\S)\s*[,(]?\s*\b(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?|h)\.?\)?$/i) || line.match(/^(.*?\S)\s*,\s*(\d+)$/);
    const name = (m ? m[1].replace(/[\s,(–—-]+$/, '') : line).replace(/\s+/g, ' ');
    const minutes = m && name ? Math.round(Number(m[2]) * (/^h/i.test(m[3] || '') ? 60 : 1)) : noTime;
    if (have.has(key(name || line))) { skipped.push(name || line); continue; }
    have.add(key(name || line)); rows.push({ name: name || line, minutes });
  }
  return { rows, skipped };
}
function openAddSeveral(text = '', list = null) {   // list: as in openQuickAdd
  const read = () => readTaskLines(dialog.panel.querySelector('[data-field=lines]').value, appData.tasks.filter(t => !isFinished(appData, t)));
  const dialog = openFormDialog({
    title: 'Add several tasks', saveLabel: 'Add tasks',
    build: body => {
      body.dataset.barCheck = 'keyboard'; body.classList.add('task-editor');
      body.innerHTML = `<label class="field"><span class="field-label">Tasks, one per line</span><textarea class="field-input pack-names several-lines" data-field="lines" rows="10" aria-label="Tasks, one per line" placeholder="Fix the gate, 90 min&#10;Sort photos, 2 hours&#10;Call the plumber">${escapeHtml(text)}</textarea></label>
        <p class="field-hint">One-time tasks with no date. Put the time after a comma, or leave it off for ${DEFAULT_MINUTES} min.</p><p class="field-hint" data-several-count aria-live="polite" hidden></p>`;
      const box = body.querySelector('[data-field=lines]'), count = body.querySelector('[data-several-count]');
      const draw = () => {
        const { rows, skipped } = readTaskLines(box.value, appData.tasks.filter(t => !isFinished(appData, t)));
        count.hidden = !rows.length && !skipped.length;
        count.textContent = `${rows.length === 1 ? '1 task' : `${rows.length} tasks`} to add.${skipped.length ? ` Left out, already there: ${skipped.join(', ')}.` : ''}`;
      };
      box.addEventListener('input', draw); draw();
    },
    onSave: () => {
      const { rows, skipped } = read(), today = todayString();
      if (!rows.length) throw Error(skipped.length ? 'You already have all of these tasks.' : 'Type at least one task.');
      for (const r of rows) { try { validateTask(makeTask({ repeats: false, ...r }), appData.groups); } catch (err) { throw Error(`${r.name}: ${err.message}`); } }
      let ids = [];
      return commitChange('Add several tasks', d => { ids = rows.map(r => addOneTimeTask(d, today, { ...r, dueDate: null }).id); list?.put?.(d, ids); }) && (list ? list.land(ids) : goToNewTasks(ids));
    }
  });
  return dialog;
}

/* S262 (her ask 2026-12-30): the + on the Steps bar of an opened card adds steps to the task, one per line like Add several tasks.
   from: the + itself; the card stays open afterwards with its steps showing. */
/* S287: a step's name and minutes, and deleting it, from its row or its line (it was in Edit task). fields null = delete; what followed
   the step then follows the whole task, and its Keep apart lines go. The task's minutes follow the steps like in addSteps. */
function changeStep(data, taskId, partId, fields, today = todayString()) {
  const task = data.tasks.find(t => t.id === taskId), old = clone(task), was = linkRows(data, task);
  if (takesTurns(task) && !fields) {   // S340
    task.turnSteps = task.turnSteps.filter(p => p.id !== partId); if (task.nextStep === partId) delete task.nextStep;
    if (!task.turnSteps.length) delete task.turnSteps;
  } else if (fields) touch(Object.assign(stepsOf(task).find(p => p.id === partId), fields)); else task.parts = task.parts.filter(p => p.id !== partId);
  touch(task); fitStepMinutes(task); if (task.minutes !== old.minutes) delete task.timedRuns;   // her own number starts the average over
  if (fields) return;
  followTaskEdit(data, old, task);
  saveLinkRows(data, task, was, was.filter(r => !(r.kind === 'apart' && r.part === partId)).map(r => r.part === partId ? { ...r, part: null } : r), today);
}
function openEditStep(taskId, partId) {
  const part = findTask(taskId) && stepsOf(findTask(taskId)).find(p => p.id === partId); if (!part) return;
  const save = (label, fields) => tellMissedLinks(() => commitChange(label, d => { changeStep(d, taskId, partId, fields); validateTask(d.tasks.find(t => t.id === taskId), d.groups); }));
  return openStepDialog(part, fields => fields.name === part.name && fields.minutes === part.minutes ? true : save('Edit step', fields),
    () => { if (save('Delete step', null)) afterDialogClosed(() => showUndoToast(`${part.name} deleted`)); });
}
/* S340 (her asks 2026-12-31 1:34 and 1:35 PM): the window behind the + beside Steps holds the steps the task has, one per line, and for a repeating
   task the switch Steps take turns. What each line is: the same text or name = that step, wherever it stands; a name much like a missing one, or a new
   name in a missing one's place = that step renamed, so its last done date, notes, tags and links stay; else a new step. A step whose line is gone and
   whose place nothing took is deleted, and a message says so with Undo. */
const stepLine = p => p.minutes === null ? p.name : `${p.name}, ${p.minutes} min`;
function nameLikeness(a, b) {
  a = a.toLowerCase(); b = b.toLowerCase(); let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}
// { rows: [{ name, minutes, id (null = new) }] in the order typed, gone: the steps without a line, skipped: names there twice }
function matchStepLines(text, steps) {
  const key = n => n.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim(), left = new Set(steps), skipped = [];
  const take = (row, p) => { left.delete(p); row.step = p; };
  let rows = String(text).split('\n').map(x => x.trim()).filter(Boolean).map(raw => ({ raw, ...readTaskLines(raw, [], null).rows[0], step: null })).filter(r => r.name);
  for (const r of rows) { const p = steps.find(p => left.has(p) && stepLine(p) === r.raw); if (p) { take(r, p); r.name = p.name; r.minutes = p.minutes; } }
  for (const r of rows) if (!r.step) { const p = steps.find(p => left.has(p) && key(p.name) === key(r.name)); if (p) take(r, p); }
  const seen = new Set(rows.filter(r => r.step).map(r => key(r.name)));
  rows = rows.filter(r => { if (r.step) return true; if (seen.has(key(r.name))) { skipped.push(r.name); return false; } seen.add(key(r.name)); return true; });
  const alike = rows.filter(r => !r.step).flatMap(r => [...left].map(p => ({ r, p, n: nameLikeness(r.name, p.name) }))).filter(x => x.n >= .6).sort((x, y) => y.n - x.n);
  for (const { r, p } of alike) if (!r.step && left.has(p)) take(r, p);
  const spot = (r, p) => { if (!r.step && p && left.has(p)) take(r, p); };
  rows.forEach((r, i) => spot(r, i ? rows[i - 1].step && steps[steps.indexOf(rows[i - 1].step) + 1] : steps[0]));
  [...rows].reverse().forEach((r, i, back) => spot(r, i ? back[i - 1].step && steps[steps.indexOf(back[i - 1].step) - 1] : steps[steps.length - 1]));
  return { rows: rows.map(r => ({ name: r.name, minutes: r.minutes, id: r.step?.id || null })), gone: [...left], skipped };
}
// Used inside commitChange.
function saveStepLines(d, taskId, { rows, gone }, day) {
  const task = d.tasks.find(t => t.id === taskId), same = (p, r) => p.name === r.name && p.minutes === r.minutes, fresh = rows.filter(r => !r.id);
  for (const r of rows) if (r.id && !same(stepsOf(task).find(p => p.id === r.id), r)) changeStep(d, taskId, r.id, { name: r.name, minutes: r.minutes });
  if (fresh.length) { addSteps(d, taskId, fresh, day); stepsOf(task).slice(-fresh.length).forEach((p, i) => { fresh[i].id = p.id; }); }
  for (const p of gone) changeStep(d, taskId, p.id, null);
  const order = new Map(rows.map((r, i) => [r.id, i])), list = stepsOf(task), was = list.map(p => p.id).join(); list.sort((a, b) => order.get(a.id) - order.get(b.id));
  if (list.map(p => p.id).join() === was) return;
  touch(task); if (!d.week) return;
  // Its lines this week follow the new order; each keeps its day.
  const at = d.week.entries.flatMap((e, i) => e.taskId === taskId && e.partId ? [i] : []), lines = at.map(i => d.week.entries[i]).sort((a, b) => order.get(a.partId) - order.get(b.partId)); at.forEach((i, k) => { d.week.entries[i] = lines[k]; });
}
function openAddSteps(taskId, from) {
  const day = Number(from.closest('.day-card, [data-day]')?.dataset.day ?? NaN), has = () => findTask(taskId) ? stepsOf(findTask(taskId)) : [];
  const dialog = openFormDialog({
    title: 'Steps', saveLabel: 'Save steps',
    build: body => {
      const task = findTask(taskId), steps = has();
      body.dataset.barCheck = 'keyboard'; body.classList.add('task-editor');
      body.innerHTML = `<p class="field-hint add-steps-task">${escapeHtml(task.name)}</p><label class="field"><span class="field-label">Steps, one per line</span><textarea class="field-input pack-names" data-field="lines" rows="${Math.min(10, Math.max(4, steps.length + 1))}" aria-label="Steps, one per line" placeholder="Sweep, 10 min&#10;Mop"></textarea></label>
        <p class="field-hint">You can put a time after a comma: Sweep, 10 min.</p><p class="field-hint" data-several-count aria-live="polite" hidden></p>${isRepeating(task) ? `
        <label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="turns"${takesTurns(task) ? ' checked' : ''}><span>Steps take turns</span></label><p class="field-hint">Only one step comes up each time, in order.</p>` : ''}`;
      const box = body.querySelector('[data-field=lines]'), note = body.querySelector('[data-several-count]');
      box.value = steps.map(p => `${stepLine(p)}\n`).join('');   // ends on an empty line, ready for one more
      box.addEventListener('input', () => { const { skipped } = matchStepLines(box.value, has()); note.hidden = !skipped.length; note.textContent = `Left out, already there: ${skipped.join(', ')}.`; });
    },
    onSave: () => {
      const steps = has(), plan = matchStepLines(dialog.panel.querySelector('[data-field=lines]').value, steps), { rows, gone } = plan;
      const was = takesTurns(findTask(taskId)), turns = dialog.panel.querySelector('[data-field=turns]')?.checked ?? was;
      const changed = gone.length > 0 || rows.length !== steps.length || rows.some((r, i) => r.id !== steps[i].id || r.name !== steps[i].name || r.minutes !== steps[i].minutes);
      if (!steps.length && !rows.length) throw Error('Type at least one step.');
      if (!changed && turns === was) return true;
      const long = rows.find(r => r.minutes > 600); if (long) throw Error(`${long.name} must be from 0 to 600 minutes.`);
      if (turns && rows.length < 2) throw Error('Steps take turns needs at least two steps.');
      const label = !changed ? (turns ? 'Steps take turns' : 'Steps take turns off') : steps.length ? 'Edit steps' : 'Add steps';
      const ok = tellMissedLinks(() => commitChange(label, d => {
        const t = d.tasks.find(t => t.id === taskId), set = () => turns ? startTurns(d, t) : stopTurns(d, t), first = turns !== was && steps.length > 0;
        if (first) set();   // the steps it has change over first, with their done marks; new ones join them
        if (changed) saveStepLines(d, taskId, structuredClone(plan), Number.isNaN(day) ? null : day);
        if (turns !== was && !first) set();
        validateTask(t, d.groups);
      }));
      if (!ok) return ok;
      openStepRow = null; showStepsAdded(taskId, day);
      if (gone.length) afterDialogClosed(() => showUndoToast(gone.length === 1 ? `${gone[0].name} deleted` : `${gone.length} steps deleted`));
      return ok;
    }
  });
  return dialog;
}

function handleTaskListChange(event) {
  const sel = event.target.closest('[data-select]');
  if (sel) { sel.checked ? taskSelection.add(sel.dataset.select) : taskSelection.delete(sel.dataset.select); sel.closest('.tl-row')?.classList.toggle('selected', sel.checked); renderSelectionBar(); refreshSelectLine(); return true; }
  const tick = event.target.closest('[data-list-tick]');
  if (tick) { const [listId, taskId] = tick.dataset.listTick.split('|'); setListTick(listId, taskId, tick.checked); return true; }
  return false;
}
