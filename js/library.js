/* Task Groups screen (the task library), modeled on Meal Rotation's Meal Groups:
   group cards with a chevron, Active and Paused sections, task rows that open to show actions,
   and form dialogs for groups, tasks and last-done dates. */
const OPEN_GROUPS_KEY = 'ui:openGroups';      // which group cards are open (screen state, not undoable)
const CLOSED_KINDS_KEY = 'ui:closedKinds';   // Weekly / Other group sections the user closed
const OPEN_SECTIONS_KEY = 'ui:sections';      // Active sections closed / Paused sections opened (groupId:key)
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
  const head = `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">Task Groups</h2>
    <button type="button" class="iconbtn" data-action="add-group" title="Add group" aria-label="Add group">${icon('plus')}</button></div>`;
  if (needsWelcome()) { main.innerHTML = head + welcomeCard(); return; }
  // Her ask 2026-12-19: All tasks and To-do lists sit beside Groups (js/tasklist.js).
  const tab = libraryTab();
  if (tab === 'all') { renderTaskList(main, tab); return; }
  if (tab === 'lists') { renderTodoLists(main, tab); return; }
  if (!appData.groups.length) { main.innerHTML = head + libraryTabs(tab) + '<p class="empty-note">No groups yet.</p>'; return; }
  // Search box at the top (her ask 2026-12-19, S22), the same box as All tasks.
  const search = `<input type="search" class="field-input tl-search" data-action-input="group-search" placeholder="Search tasks" aria-label="Search tasks" value="${escapeHtml(groupSearch)}">`;
  main.innerHTML = head + libraryTabs(tab) + search + `<div class="lib-results">${groupResults()}</div>`;
}
let groupSearch = '';   // the search box on Groups (screen state)
// While searching, only groups with a matching task (or a matching group name) show, opened, with just those tasks.
function groupSearchTasks(group, q) {
  const tasks = groupTasks(appData, group.id);
  return group.name.toLowerCase().includes(q) ? tasks : tasks.filter(t => t.name.toLowerCase().includes(q) || t.parts.some(p => p.name.toLowerCase().includes(q)));
}
function groupResults() {
  const q = groupSearch.trim().toLowerCase();
  if (q) {
    const hits = appData.groups.map(g => [g, groupSearchTasks(g, q)]).filter(([, list]) => list.length);
    return hits.map(([g, list]) => groupCard(g, true, list)).join('') || '<p class="empty-note">No tasks match.</p>';
  }
  const open = readSet(OPEN_GROUPS_KEY), closedKinds = readSet(CLOSED_KINDS_KEY);
  // Two sections like Meal Groups: weekly groups (tasks on a rhythm) and other groups (one-time tasks).
  const kind = (key, label, groups) => {
    const shown = !closedKinds.has(key);
    return `<section class="group-kind" data-kind="${key}"><button type="button" class="group-kind-toggle" data-action="toggle-kind" aria-expanded="${shown}">
      ${icon(shown ? 'chevronUp' : 'chevronDown')}<span class="group-kind-name">${label}</span><span class="group-kind-count">${groups.length} group${groups.length === 1 ? '' : 's'}</span></button>
      ${shown ? groups.map(group => groupCard(group, open.has(group.id))).join('') || '<p class="section-empty">No groups yet.</p>' : ''}</section>`;
  };
  return kind('weekly', 'Weekly groups', appData.groups.filter(isWeeklyGroup)) + kind('other', 'Other groups', appData.groups.filter(g => !isWeeklyGroup(g)));
}
// Typing redraws only the results, so the keyboard stays up.
function handleGroupSearchInput(event) {
  if (!event.target.matches('[data-action-input=group-search]')) return false;
  groupSearch = event.target.value;
  const box = document.querySelector('.lib-results'); if (box) box.innerHTML = groupResults();
  return true;
}

function groupCard(group, isOpen, matches = null) {
  const tasks = sortByLastDone(matches || groupTasks(appData, group.id)), active = tasks.filter(t => !t.paused), paused = tasks.filter(t => t.paused);
  const name = escapeHtml(group.name);
  let html = `<section class="group-card${isOpen ? ' open' : ''}" data-group-id="${group.id}">
    <div class="group-header"><button type="button" class="group-title" data-action="toggle-group" aria-expanded="${isOpen}">
      <strong><span class="group-name">${name}</span><span class="group-count"> (${active.length})</span></strong>${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button>`;
  if (isOpen) html += `<button type="button" class="iconbtn group-edit" data-action="edit-group" title="Edit group" aria-label="Edit group ${name}">${icon('edit')}</button>`;
  html += '</div>';
  if (!isOpen) return html + '</section>';
  const sections = readSet(OPEN_SECTIONS_KEY);
  const section = (key, label, list, openByDefault, withAdd) => {
    const marker = `${group.id}:${key}`, isOpenSection = matches ? list.length > 0 : openByDefault ? !sections.has(marker) : sections.has(marker);
    return `<div class="task-section"><div class="section-head"><button type="button" class="section-label" data-action="toggle-section" data-section="${key}" aria-expanded="${isOpenSection}" aria-label="${name}: ${label} (${list.length} task${list.length === 1 ? '' : 's'})">
      <span class="section-arrow${isOpenSection ? ' open' : ''}">${icon('chevronRight')}</span><span class="section-name">${label}</span><span class="section-count">(${list.length})</span></button>
      ${withAdd ? `<button type="button" class="iconbtn section-add" data-action="add-task" title="Add task" aria-label="Add task to ${name}">${icon('plus')}</button>` : ''}</div>
      ${isOpenSection ? `<div class="section-tasks">${list.map(taskRow).join('')}</div>` : ''}</div>`;
  };
  html += `<div class="group-body">${section('active', 'Active', active, true, true)}${section('paused', 'Paused', paused, false, false)}</div>`;
  return html + '</section>';
}

// 'The same day as Sweep floors' / 'The day after Wash laundry' / 'Within a day or two of Wash laundry' on the task's line (O9).
function linkNote(task) {
  const l = linkLeader(appData, task); if (!l) return '';
  const t = linkText(task.link, l.name);
  return ` · <span class="tl-bit">${escapeHtml(t[0].toUpperCase() + t.slice(1))}</span>`;
}
function taskRow(task) {
  const isOpen = openTaskRow === task.id, name = escapeHtml(task.name);
  const done = task.parts.length && task.parts.some(p => p.lastDone) && task.parts.some(p => !p.lastDone)
    ? 'In progress' : friendlyDate(taskLastDone(task));
  let html = `<div class="task-row${isOpen ? ' open' : ''}" data-task-id="${task.id}">
    <div class="task-name-line"><button type="button" class="task-name" data-action="toggle-task">${name}</button>
      <button type="button" class="iconbtn task-toggle" data-action="toggle-task" aria-expanded="${isOpen}" title="Task actions" aria-label="Task actions for ${name}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>
    <div class="task-summary">${taskSummary(task, isWeeklyGroup(findGroup(task.groupId))).split(' · ').map(b => `<span class="tl-bit">${escapeHtml(b)}</span>`).join(' · ')}${linkNote(task)}</div>
    <button type="button" class="task-last-done" data-action="edit-last-done" aria-label="Edit last done date for ${name}">Last done: <u>${escapeHtml(done)}</u></button>`;
  if (isOpen) {
    const pause = task.paused ? ['resume', 'Resume'] : ['pause', 'Pause'];
    html += `<div class="task-actions">
      <button type="button" class="task-action" data-action="edit-task">${icon('edit')}<span>Edit task</span></button>
      <button type="button" class="task-action" data-action="${pause[0]}">${icon(pause[0])}<span>${pause[1]}</span></button>
      ${!task.paused ? `<button type="button" class="task-action" data-action="done-today">${icon('check')}<span>Done today</span></button>` : ''}
      ${!task.paused && !isWeeklyGroup(findGroup(task.groupId)) ? `<button type="button" class="task-action" data-action="schedule">${icon('week')}<span>Schedule</span></button>` : ''}</div>`;
  }
  return html + '</div>';
}

/* ---------- changes ---------- */
function setGroupOpen(id, open) { const s = readSet(OPEN_GROUPS_KEY); open ? s.add(id) : s.delete(id); writeSet(OPEN_GROUPS_KEY, s); }

function findTask(id) { return appData.tasks.find(t => t.id === id); }
function findGroup(id) { return appData.groups.find(g => g.id === id); }

function setTaskPaused(id, paused) {
  const task = findTask(id); if (!task) return;
  if (commitChange(paused ? 'Pause task' : 'Resume task', d => { touch(Object.assign(d.tasks.find(t => t.id === id), { paused })); })) {
    showUndoToast(`${task.name} ${paused ? 'paused' : 'resumed'}`);
  }
}

function deleteTask(id) {
  const task = findTask(id); if (!task) return false;
  if (!commitChange('Delete task', d => { d.tasks = d.tasks.filter(t => t.id !== id); })) return false;
  if (openTaskRow === id) openTaskRow = null;
  showUndoToast(`${task.name} deleted`);
}

function deleteGroup(id) {
  const group = findGroup(id); if (!group) return false;
  const count = groupTasks(appData, id).length;
  if (!commitChange('Delete group', d => { d.groups = d.groups.filter(g => g.id !== id); d.tasks = d.tasks.filter(t => t.groupId !== id); })) return false;
  showUndoToast(count ? `${group.name} and ${count} task${count === 1 ? '' : 's'} deleted` : `${group.name} deleted`);
}

/* ---------- dialogs ---------- */
function textField(label, value = '', attrs = '') {
  return `<label class="field"><span class="field-label">${label}</span><input type="text" class="field-input" value="${escapeHtml(value)}" ${attrs}></label>`;
}

function openGroupDialog(group = null) {
  const dialog = openFormDialog({
    title: group ? 'Edit group' : 'New group', deleteLabel: 'Delete group',
    build: body => { body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Group name" placeholder="Group name" value="${escapeHtml(group?.name || '')}">
      <label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="weekly"${!group || isWeeklyGroup(group) ? ' checked' : ''}><span>Use for weekly tasks</span></label>`; },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      const weekly = dialog.panel.querySelector('[data-field=weekly]').checked;
      if (!name) throw Error('Give the group a name.');
      if (group) {
        if (name === group.name && weekly === isWeeklyGroup(group)) return true;
        return commitChange('Edit group', d => { touch(Object.assign(d.groups.find(g => g.id === group.id), { name, weekly })); });
      }
      const created = makeGroup(name, weekly);
      if (!commitChange('Add group', d => { d.groups.push(created); d.settings.setupDone = true; })) return false;
      setGroupOpen(created.id, true); renderView();
    },
    onDelete: group ? () => deleteGroup(group.id) : null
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

function openTaskDialog(task = null, groupId = null, preset = {}) {
  const draft = clone(task || makeTask({ groupId, ...preset }));
  let readForm = null;
  const dialog = openFormDialog({
    title: task ? 'Edit task' : 'New task', deleteLabel: 'Delete task',
    build: body => {
      body.innerHTML = `
        <input type="text" class="field-input" data-field="name" aria-label="Task name" placeholder="Task name" value="${escapeHtml(draft.name)}">
        <div class="field"><span class="field-label">Group</span>${pickerButton('group', draft.groupId, findGroup(draft.groupId)?.name || 'Pick a group', 'Group')}</div>
        <label class="field" data-minutes-field><span class="field-label">How long does it take you? <span class="field-note" data-minutes-note></span></span><span class="field-row"><input type="number" class="field-input field-number" data-field="minutes" inputmode="numeric" min="1" max="600" aria-label="Minutes" value="${draft.minutes}"><span class="field-word">min</span></span></label>
        <div class="field" data-weekly-only><span class="field-label">Schedule</span>
          <div class="quick-choices sched-choices" role="group" aria-label="Schedule">${SCHEDULE_CHOICES.map(([k, text]) => `<button type="button" class="week-nudge" data-sched-mode="${k}" aria-pressed="${scheduleMode(draft) === k}">${text}</button>`).join('')}</div>
          <p class="sched-summary" data-sched-summary role="status"></p></div>
        <div class="field" data-weekly-only data-often-field><span class="field-label">How often</span><div class="field-row"><span class="field-word">Every</span>
          <input type="number" class="field-input field-number" data-field="every" inputmode="numeric" min="1" max="999" aria-label="How many" value="${draft.kind === 'pinned' ? 1 : draft.every}">
          ${pickerButton('unit', draft.kind === 'pinned' ? 'week' : draft.unit, (draft.kind === 'pinned' ? 'week' : draft.unit) + 's', 'Days, weeks, months or years')}</div></div>
        <div class="field" data-weekly-only data-sched="turn"><button type="button" class="text-link" data-action="turn-days"${draft.kind === 'turn' && taskDays(draft).length < 7 ? ' hidden' : ''}>Only on certain days</button>
          <div data-turn-days${draft.kind === 'turn' && taskDays(draft).length < 7 ? '' : ' hidden'}><span class="field-label">On these days <span class="field-note" data-turn-note></span></span>${dayCircles('turn-day', draft.kind === 'turn' ? taskDays(draft) : [0, 1, 2, 3, 4, 5, 6])}</div></div>
        <div class="field" data-weekly-only data-sched="days"><span class="field-label">Days <span class="field-note" data-days-note></span></span>${dayCircles('set-day', draft.kind === 'always' ? taskDays(draft) : draft.kind === 'pinned' ? pinnedDays(draft) : [weekdayOf(todayString())])}</div>
        <div class="field" data-weekly-only data-sched="interval"><span class="field-label">From</span><button type="button" class="field-input field-picker" data-field="start" data-value="${draft.startDate || todayString()}" aria-label="From"><span class="field-picker-text">${escapeHtml(eventDateText(draft.startDate || todayString()))}</span>${icon('week')}</button></div>
        <div class="field" data-weekly-only data-link-field><span class="field-label">Linked to</span>
          <div class="parts-list" data-link-row><div class="part-row">${pickerButton('link', draft.link?.taskId && findTask(draft.link.taskId) ? draft.link.taskId : '', (draft.link?.taskId && findTask(draft.link.taskId)?.name) || '', 'Linked to')}
            <button type="button" class="iconbtn" data-action="remove-link" title="Remove link" aria-label="Remove link">${icon('close')}</button></div></div>
          <div class="link-opts" data-link-opts>
            <label class="switch-option"><input type="checkbox" class="preference-switch" data-field="link-roughly"${draft.link?.roughly ? ' checked' : ''}><span>Roughly</span></label>
            <div class="field-row link-days-row"><input type="number" class="field-input field-number" data-field="link-days" inputmode="numeric" min="0" max="60" aria-label="Days" value="${Math.max(0, draft.link?.days || 0)}">
              <span class="field-word" data-link-same>the same day as</span>
              <span class="field-word" data-link-word>days</span><div class="quick-choices link-choices" data-link-side>${[['0', 'after'], ['1', 'before']].map(([k, t]) => `<button type="button" class="week-nudge" data-link-before="${k}" aria-pressed="${String(draft.link?.before ? 1 : 0) === k}">${t}</button>`).join('')}</div></div>
            <p class="sched-summary" data-link-summary role="status"></p></div>
          <button type="button" class="add-part" data-action="add-link">${icon('plus')}<span>Link task</span></button></div>
        <div class="field" data-weekly-only><span class="field-label">Active months <span class="field-note" data-months-note></span></span>
          <div class="month-chips">${MONTHS.map((m, i) => `<button type="button" class="month-chip" data-month="${i + 1}" aria-pressed="${!draft.months.length || draft.months.includes(i + 1)}">${m}</button>`).join('')}</div></div>
        <div class="field"><span class="field-label">Steps</span><p class="field-hint" data-steps-hint>Split a big task into steps. Each step can be done on its own when you have a few minutes.</p><div class="parts-list" data-parts></div>
          <button type="button" class="add-part" data-action="add-part">${icon('plus')}<span>Add step</span></button></div>`;
      const months = () => [...body.querySelectorAll('.month-chip[data-month][aria-pressed=true]')].map(b => Number(b.dataset.month));
      const circles = name => [...body.querySelectorAll(`[data-${name}][aria-pressed=true]`)].map(b => Number(b.dataset[name === 'turn-day' ? 'turnDay' : 'setDay']));
      const mode = () => body.querySelector('[data-sched-mode][aria-pressed=true]')?.dataset.schedMode || 'turn';
      // The sentence above the fields: 'Roughly every 6 months, any day', 'Every Tue and Thu', 'Every 6 months from Jan 1'.
      const summary = () => {
        const every = Number(body.querySelector('[data-field=every]').value) || 1, unit = body.querySelector('[data-field=unit]').dataset.value;
        const often = rhythmText({ every, unit }), list = d => d.length === 7 ? 'any day' : daysText({ days: d }).replace(/, ([^,]*)$/, ' and $1');
        if (mode() === 'days') { const d = circles('set-day'); return !d.length ? 'Pick at least one day.' : d.length === 7 ? 'Every day' : `Every ${list(d)}`; }
        if (mode() === 'interval') return `${often} from ${friendlyDate(body.querySelector('[data-field=start]').dataset.value)}, on that date`;
        const d = circles('turn-day');
        return `Roughly ${often.replace(/^E/, 'e')}, ${d.length === 7 ? 'any day' : d.length ? 'on ' + list(d) : 'pick a day'}. The app picks a light day near when it's due.`;
      };
      const refresh = () => {
        const m = months(); body.querySelector('[data-months-note]').textContent = m.length === 12 ? '(all year)' : '';
        body.querySelector('[data-turn-note]').textContent = circles('turn-day').length === 7 ? '(any day)' : '';
        const set = circles('set-day').length;
        body.querySelector('[data-days-note]').textContent = set >= 6 ? '(a daily task)' : '';
        // With steps, the minutes box is the whole task; when every step has minutes it shows their total.
        readParts();
        const minutesBox = body.querySelector('[data-field=minutes]'), allTimed = draft.parts.length && draft.parts.every(p => p.minutes !== null);
        if (allTimed) minutesBox.value = draft.parts.reduce((sum, p) => sum + p.minutes, 0) || '';
        minutesBox.readOnly = !!allTimed;
        body.querySelector('[data-minutes-note]').textContent = allTimed ? '(from the steps)' : draft.parts.length ? '(whole task)' : '';
        body.querySelector('[data-steps-hint]').hidden = draft.parts.length > 0;
        // Tasks in other groups are one-time: no rhythm, day or months.
        const weekly = isWeeklyGroup(findGroup(body.querySelector('[data-field=group]').dataset.value));
        body.querySelectorAll('[data-weekly-only]').forEach(el => { el.hidden = !weekly; });
        // Only the parts of the picked Schedule choice show (D14): app decides = how often + days it may use,
        // schedule days = the days, schedule intervals = how often + first date.
        if (weekly) {
          body.querySelectorAll('[data-sched]').forEach(el => { el.hidden = el.dataset.sched !== mode(); });
          body.querySelector('[data-often-field]').hidden = mode() === 'days';
          body.querySelector('[data-sched-summary]').textContent = summary();
          // O9: links are for Roughly tasks; the sentence says what the link does.
          const lf = body.querySelector('[data-link-field]'); lf.hidden = mode() !== 'turn';
          const leaderId = body.querySelector('[data-field=link]').dataset.value, leader = leaderId && findTask(leaderId);
          // Shown like Steps (her ask 2026-12-19): '+ Link task' when nothing is linked, else a row with an X.
          body.querySelector('[data-link-opts]').hidden = !leader; body.querySelector('[data-link-row]').hidden = !leader;
          body.querySelector('[data-action=add-link]').hidden = !!leader;
          if (leader) {
            const roughly = body.querySelector('[data-field=link-roughly]').checked, n = Math.max(0, Math.floor(Number(body.querySelector('[data-field=link-days]').value) || 0));
            const before = body.querySelector('[data-link-before="1"]').getAttribute('aria-pressed') === 'true';
            // 0 reads 'the same day as' in place of 'days before / after' (her note 2026-12-19).
            body.querySelector('[data-link-same]').hidden = n !== 0; body.querySelector('[data-link-word]').hidden = n === 0; body.querySelector('[data-link-side]').hidden = n === 0;
            body.querySelector('[data-link-word]').textContent = n === 1 ? 'day' : 'days';
            // Her wording (2026-12-19): one short sentence, 'Scheduled the day after Wash laundry'.
            body.querySelector('[data-link-summary]').textContent = `Scheduled ${linkText({ days: n, before, roughly }, leader.name)}`;
          }
        }
      };
      const renderParts = () => {
        body.querySelector('[data-parts]').innerHTML = draft.parts.map((p, i) => `<div class="part-row" data-index="${i}">
          <input type="text" class="field-input" data-part="name" aria-label="Step ${i + 1} name" placeholder="Step name" value="${escapeHtml(p.name)}">
          <input type="number" class="field-input field-number" data-part="minutes" inputmode="numeric" min="1" max="600" aria-label="Step ${i + 1} minutes (optional)" placeholder="–" value="${p.minutes ?? ''}"><span class="field-word">min</span>
          <button type="button" class="iconbtn" data-action="remove-part" title="Remove step" aria-label="Remove step ${i + 1}">${icon('close')}</button></div>`).join('');
        refresh();
      };
      const readParts = () => body.querySelectorAll('[data-parts] .part-row').forEach(row => {
        const p = draft.parts[Number(row.dataset.index)];
        const minutes = row.querySelector('[data-part=minutes]').value.trim();
        p.name = row.querySelector('[data-part=name]').value; p.minutes = minutes === '' ? null : Number(minutes);
      });
      // Group, unit and day open the app's own choice list instead of the phone's pop-up list.
      const pickers = {
        group: { title: 'Group', choices: () => appData.groups.map(g => ({ value: g.id, label: g.name })) },
        link: { title: 'Link to a task', choices: () => [...appData.tasks.filter(t => t.id !== draft.id && !t.paused && t.kind !== 'always' && t.link?.taskId !== draft.id && isWeeklyGroup(findGroup(t.groupId))).map(t => ({ value: t.id, label: t.name }))] },
        unit: { title: 'How often', choices: () => UNITS.map(u => ({ value: u, label: u[0].toUpperCase() + u.slice(1) + 's' })), text: v => v + 's' },
      };
      body.addEventListener('click', event => {
        const side = event.target.closest('[data-link-before]');
        if (side) { body.querySelectorAll('[data-link-before]').forEach(b => b.setAttribute('aria-pressed', String(b === side))); refresh(); return; }
        const sched = event.target.closest('[data-sched-mode]');
        if (sched) { body.querySelectorAll('[data-sched-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === sched))); refresh(); return; }
        if (event.target.closest('[data-action=turn-days]')) { event.target.closest('[data-action=turn-days]').hidden = true; body.querySelector('[data-turn-days]').hidden = false; return; }
        const dayChip = event.target.closest('[data-turn-day],[data-set-day]');
        if (dayChip) { dayChip.setAttribute('aria-pressed', String(dayChip.getAttribute('aria-pressed') !== 'true')); refresh(); return; }
        const chip = event.target.closest('.month-chip');
        if (chip) { chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true')); refresh(); return; }
        const startField = event.target.closest('[data-field=start]');
        if (startField) {
          openDatePicker(startField.dataset.value, picked => { startField.dataset.value = picked; startField.querySelector('.field-picker-text').textContent = eventDateText(picked); refresh(); });
          return;
        }
        const linkPicker = body.querySelector('[data-field=link]');
        if (event.target.closest('[data-action=remove-link]')) { linkPicker.dataset.value = ''; refresh(); return; }
        const picker = event.target.closest('[data-action=add-link]') ? linkPicker : event.target.closest('.field-picker');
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
        readParts();
        if (button.dataset.action === 'add-part') {
          // Step minutes are optional: steps without them share the task's minutes evenly.
          draft.parts.push({ id: newId(), name: '', minutes: null, lastDone: null, changedAt: Date.now() });
          renderParts(); body.querySelector(`.part-row[data-index="${draft.parts.length - 1}"] [data-part=name]`).focus();
        } else if (button.dataset.action === 'remove-part') {
          draft.parts.splice(Number(button.closest('.part-row').dataset.index), 1); renderParts();
        }
      });
      body.addEventListener('change', refresh);
      body.addEventListener('input', event => { if (event.target.matches('[data-part=minutes],[data-field=every],[data-field=link-days]')) refresh(); });
      renderParts();
      dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-steps-hint]'), 'task-steps');
      readForm = () => {
        readParts();
        draft.name = body.querySelector('[data-field=name]').value.trim();
        draft.groupId = body.querySelector('[data-field=group]').dataset.value;
        draft.every = Number(body.querySelector('[data-field=every]').value);
        draft.unit = body.querySelector('[data-field=unit]').dataset.value;
        draft.minutes = Number(body.querySelector('[data-field=minutes]').value);
        const weeklyGroup = isWeeklyGroup(findGroup(draft.groupId)), m0 = mode();
        delete draft.mealPrep; // v30's switch is gone (v33): Meal prep now goes by the name, see isMealPrepTask
        const m = months(); draft.months = m.length === 12 ? [] : m;
        delete draft.link;
        if (weeklyGroup && m0 === 'turn') {
          const leaderId = body.querySelector('[data-field=link]').dataset.value;
          if (leaderId && findTask(leaderId)) {
            const n = Number(body.querySelector('[data-field=link-days]').value);
            if (!Number.isInteger(n) || n < 0 || n > 60) throw Error('Linked days must be a whole number from 0 to 60.');
            draft.link = { taskId: leaderId, roughly: body.querySelector('[data-field=link-roughly]').checked, days: n, before: n > 0 && body.querySelector('[data-link-before="1"]').getAttribute('aria-pressed') === 'true' };
          }
        }
        if (weeklyGroup) {
          delete draft.days; delete draft.startDate; draft.pinnedDay = null;
          if (m0 === 'turn') {
            const w = circles('turn-day'); if (!w.length) throw Error('Pick at least one day.');
            draft.kind = 'turn'; if (w.length < 7) draft.days = w;
          } else if (m0 === 'days') {
            // 6 or 7 days make a daily task (her answer 2026-12-19); fewer, a task on each of those days every week.
            const w = circles('set-day'); if (!w.length) throw Error('Pick the days for this task.');
            if (w.length >= 6) { draft.kind = 'always'; if (w.length < 7) draft.days = w; }
            else { draft.kind = 'pinned'; draft.days = w; draft.pinnedDay = w[0]; draft.every = 1; draft.unit = 'week'; }
          } else { draft.kind = 'interval'; draft.startDate = body.querySelector('[data-field=start]').dataset.value; }
        }
        if (!m.length && weeklyGroup) throw Error('Pick at least one month.');
        draft.parts = draft.parts.map(p => ({ ...p, name: p.name.trim() }));
        if (draft.parts.length && draft.parts.every(p => p.minutes !== null)) draft.minutes = taskMinutes(draft);
      };
    },
    onSave: () => {
      readForm();
      validateTask(draft, appData.groups);
      const before = task ? JSON.stringify(task) : null;
      if (task) {
        // Parts that are new or edited get a fresh change time; untouched ones keep theirs.
        const old = new Map(task.parts.map(p => [p.id, JSON.stringify(p)]));
        draft.parts.forEach(p => { if (old.get(p.id) !== JSON.stringify(p)) touch(p); });
        if (JSON.stringify(draft) === before) return true;
        return commitChange('Edit task', d => { const i = d.tasks.findIndex(t => t.id === task.id); d.tasks[i] = touch(clone(draft)); });
      }
      if (!commitChange('Add task', d => { d.tasks.push(touch(clone(draft))); d.settings.setupDone = true; })) return false;
      setGroupOpen(draft.groupId, true); renderView();
    },
    onDelete: task ? () => deleteTask(task.id) : null
  });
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
    onDelete: () => commitChange('Clear last done', d => {
      const t = d.tasks.find(x => x.id === task.id);
      t.lastDone = null; t.parts.forEach(p => touch(Object.assign(p, { lastDone: null }))); touch(t);
    })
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
    case 'toggle-kind': { const s = readSet(CLOSED_KINDS_KEY), key = button.closest('[data-kind]').dataset.kind; s.has(key) ? s.delete(key) : s.add(key); writeSet(CLOSED_KINDS_KEY, s); renderView(); break; }
    case 'toggle-group': setGroupOpen(groupId, !readSet(OPEN_GROUPS_KEY).has(groupId)); renderView(); break;
    case 'edit-group': openGroupDialog(findGroup(groupId)); break;
    case 'toggle-section': { const s = readSet(OPEN_SECTIONS_KEY), key = `${groupId}:${button.dataset.section}`; s.has(key) ? s.delete(key) : s.add(key); writeSet(OPEN_SECTIONS_KEY, s); renderView(); break; }
    case 'add-task': openTaskDialog(null, groupId); break;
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
