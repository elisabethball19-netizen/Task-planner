/* Today: a read-only page with today's meal and today's to-dos (her ask 2026-12-19).
   No editing, no scheduling. The only taps: the + at the bottom right, which adds a one-time task for today only
   (her ask 2026-12-21; the same as Task Planner's Quick add with When: Today, through addOneTimeTask in js/plan.js), tick boxes (saved straight into Task Planner, and meal to-dos back to
   Meal Rotation through the same hand-off as Task Planner's Today), and the meal names, which open Meal Rotation.
   It loads Task Planner's own files (../js), so the list is exactly Today's list in Task Planner, built by the same
   functions (js/week.js mealItems, plannedItems, calendarItems, dayList; ticks through handleWeekChange).
   Today's meal comes from Meal Rotation's hand-off (sharedHandoffV1:mealTodos, field meals; read only, never written).
   The test version (test.html) uses Task Planner Test's data and the meal test app's sandboxed hand-off. */
const TODAY_VERSION = 'v305';   // keep equal to SHELL_VERSION in today/service-worker.js
const TASK_APP_URL = APP_IS_TEST ? '../test.html' : '../index.html';

// From js/app.js, which draws Task Planner's screens and is not loaded here. Keep these the same as there.
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
const DISPLAY_DEFAULTS = { textSize: 'normal', showMinutes: true, showLastDone: false, showActionLabels: true, showMealTodos: true, showTimer: true };
function displaySetting(key) { const v = appData.settings[key]; return v === undefined ? DISPLAY_DEFAULTS[key] : v; }

// The top card: like Saturday's card on Meal Rotation's This Week's Dinners, without the group label and chevron.
function mealCard(today) {
  const weekday = weekdayOf(today), meals = todaysMeals(readMealHandoff(), today);
  return `<section class="day-card today-card today-meal-card day-${weekday}" aria-label="Today’s meal">${mealDate(today)}<div class="today-meals">${mealLines(meals, 'Today')}</div></section>`;
}

// Today's to-dos: the same groups and order as the list under Today in Task Planner (js/week.js renderToday),
// with a chevron only on a task with a note or steps of its own, to read or tick them (S317).
function todoCard(today) {
  if (needsWelcome() || !appData.week) return '<section class="days-card today-todos"><div class="days-group"><span class="days-none">Nothing planned</span></div></section>';
  const todayIdx = todayIndex(today);
  const everyDay = everyDayItems(today);
  const planned = [...cookAskItems(today), ...plannedItems(todayIdx)];   // S369: 'Choose freezer meals for Saturday'
  const calendar = calendarItems(today, today);
  return `<section class="days-card today-todos">${dayList(todayIdx, everyDay.filter(x => !x.mealPrep), planned, [...everyDay.filter(x => x.mealPrep), ...mealItems(today)], calendar, restockAskHtml(today))}</section>`;
}

function links() {
  return `<nav class="today-links" aria-label="Apps">
    <a class="today-link" href="${TASK_APP_URL}" aria-label="Smorgas Chored"><img src="../icons/${APP_IS_TEST ? 'test-' : ''}icon-192.png" alt="" width="28" height="28"><span>Chored</span></a>
    <a class="today-link" href="${MEAL_APP_URL}" aria-label="Smorgas Board"><img src="./icons/meal-icon-192.png" alt="" width="28" height="28"><span>Board</span></a></nav>
    ${listNoteSwitch()}<button type="button" class="text-link today-video" data-open-video>See what this page does</button>`;   // S362: no ? here, so the page's video is a quiet link at the end
}

/* The + (her ask 2026-12-21: 'a simple, one-time, just today task'): Task Planner's Quick add cut down to a name and
   minutes (optional, empty = 15), always for today, in the first one-time group (One-time tasks). Same corner button and window as there. */
function openAddToday() {
  const dialog = openFormDialog({
    title: 'Add a task for today', saveLabel: 'Add task',
    build: body => {
      body.classList.add('task-editor');
      body.innerHTML = `<label class="field"><span class="field-label">Task</span><input type="text" class="field-input" data-field="name" aria-label="Task name" placeholder="${TASK_NAME_HINT}"></label>
        <label class="field"><span class="field-label">How long does it take you?</span><span class="field-row"><input type="number" class="field-input field-number" data-field="minutes" inputmode="numeric" min="0" max="600" aria-label="Minutes (optional)" placeholder="–" value=""><span class="field-word">min <span class="field-note">(optional)</span></span></span></label>`;
    },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim(), typed = dialog.panel.querySelector('[data-field=minutes]').value.trim(), minutes = typed ? Number(typed) : DEFAULT_MINUTES;   // optional, like Quick add (her ask 2026-12-22)
      if (!name) throw Error('Give the task a name.');
      if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600) throw Error('How long must be from 0 to 600 minutes.');
      loadData();   // Task Planner may have saved since this page drew
      if (dataLoadNote) throw Error(dataLoadNote);
      const today = todayString();
      const ok = commitChange('Add a task for today', d => { addOneTimeTask(d, today, { name, minutes, dueDate: today }); });
      if (ok) afterDialogClosed(() => showUndoToast(`${name}: today`));
      return ok;
    }
  });
}

// Called by js/week.js after a meal to-do tick, and here after every change.
function renderView() {
  const main = document.getElementById('view');
  if (dataLoadNote) { main.innerHTML = `<p class="empty-note">${escapeHtml(dataLoadNote)}</p>` + links(); return; }
  refreshWeek();   // as Task Planner does when it opens: plans a new week or moves undone tasks to today
  const today = todayString();
  document.body.dataset.textSize = displaySetting('textSize');
  main.innerHTML = `<div class="today-version"><span class="app-version">${TODAY_VERSION}</span></div>${needsWelcome() ? '' : warnCards(TASK_APP_URL)}${mealCard(today)}${todoCard(today)}${links()}`;
  placePageVideoCard('smorgastoday', main);
  syncCopyLink();
}

// Always work from what is saved now: Task Planner or Meal Rotation may have changed it while this page was open.
function reload() { undoStack = []; redoStack = []; loadData(); if (!takeCookTicks()) renderView(); refreshWeather(); }

document.getElementById('view').addEventListener('change', event => {
  if (event.target.matches('[data-list-note]')) { setListNote(event.target.checked); return; }   // S409, js/listnote.js
  // One step of an opened task (S317), if it is still there.
  const step = event.target.closest('[data-step-tick]');
  if (step) { const id = step.closest('[data-steps-task]').dataset.stepsTask, part = step.dataset.stepTick, on = step.checked; loadData(); if (findTask(id)?.parts.some(p => p.id === part)) tickStep(id, part, on); else renderView(); return; }
  const cook = event.target.closest('[data-cook-tick]');   // a picked freezer meal or spice mix (S369)
  if (cook) { const on = cook.checked; loadData(); tickCook(cook.dataset.cookTick, on); return; }
  const box = event.target.closest('[data-check]'); if (!box) return;
  const key = box.dataset.check;
  loadData();
  const hasLine = k => k[0] === 'l' ? appData.doneLog.some(l => l.id === k.slice(2)) : !!findEntry(appData, k.slice(2));   // l: a done mark with no line (S349)
  const line = { d: () => appData.tasks.some(t => t.id === key.slice(2)), e: () => !!findEntry(appData, key.slice(2)), l: () => hasLine(key), g: () => key.slice(2).split(' ').every(hasLine) }[key[0]];
  // A task removed or re-planned in Task Planner meanwhile: show the list as it is now instead.
  if (line && !line()) { renderView(); return; }
  handleWeekChange(event);
});
// Busy days and other lines have nothing to open here.
document.getElementById('view').addEventListener('click', event => {
  if (event.target.closest('[data-open-video]')) { openPageVideo('smorgastoday'); return; }
  const button = event.target.closest('button[data-action]'); if (!button) return; event.preventDefault();
  if (button.dataset.action === 'toggle-steps') { toggleSteps(button.dataset.stepsFold); return; }   // a task's steps (S199)
  if (button.dataset.action === 'toggle-today-fold') { toggleTodayFold(button); return; }   // S321
  if (button.dataset.action === 'toggle-line') { const line = button.closest('[data-line]').dataset.line; openEntry = openEntry === line ? null : line; redrawOpened('.days-task', r => r.dataset.line === line); return; }   // its note and steps (S317)
  if (button.dataset.action === 'warn-close') { loadData(); closeWarnCard(button.dataset.kind); return; }   // O25, js/weather.js
  // D11: 'running low?' is answered here too. Work from what is saved now, and only if the question still stands.
  if (!button.dataset.action.startsWith('restock-')) return;
  const id = button.closest('[data-supply-id]').dataset.supplyId; loadData();
  if (supplyQuestions(appData, todayString()).some(x => x.supply.id === id)) handleRestockAsk(button); else renderView();
});
onDataChange(renderView);
document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(); });
window.addEventListener('pageshow', event => { if (event.persisted) reload(); });
window.addEventListener('storage', event => { if (event.key === null || event.key === STORAGE_PREFIX + DATA_KEY || event.key === MEAL_TODOS_KEY || event.key === MEAL_TICKS_KEY || event.key === COOK_LIST_KEY) reload(); });

{
  const fab = document.createElement('button'); fab.type = 'button'; fab.id = 'quickAdd'; fab.className = 'quick-add-fab';
  fab.title = 'Add a task for today'; fab.setAttribute('aria-label', 'Add a task for today'); fab.innerHTML = icon('plus');
  fab.addEventListener('click', openAddToday); document.body.append(fab);
}
loadData();
if (!takeCookTicks()) renderView();
refreshWeather();   // js/weather.js
