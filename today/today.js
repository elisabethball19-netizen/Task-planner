/* Today: a read-only page with today's meal and today's to-dos (her ask 2026-12-19).
   No editing, no scheduling. The only taps: the + at the bottom right, which adds a one-time task for today only
   (her ask 2026-12-21; the same as Task Planner's Quick add with When: Today, through addOneTimeTask in js/plan.js), tick boxes (saved straight into Task Planner, and meal to-dos back to
   Meal Rotation through the same hand-off as Task Planner's Today), and the meal names, which open Meal Rotation.
   It loads Task Planner's own files (../js), so the list is exactly Today's list in Task Planner, built by the same
   functions (js/week.js mealItems, plannedItems, calendarItems, dayList; ticks through handleWeekChange).
   Today's meal comes from Meal Rotation's hand-off (sharedHandoffV1:mealTodos, field meals; read only, never written).
   The test version (test.html) uses Task Planner Test's data and the meal test app's sandboxed hand-off. */
const TODAY_VERSION = 'v142';   // keep equal to SHELL_VERSION in today/service-worker.js
// index.html exactly: the installed meal app's scope is ./index.html, so /meal-rotation/ alone opened inside Today (S31).
const MEAL_APP_URL = APP_IS_TEST ? 'https://elisabethball19-netizen.github.io/meal-rotation/meal-rotation-test.html' : 'https://elisabethball19-netizen.github.io/meal-rotation/index.html';
// Meal Rotation v861 opens a recipe from ?recipe=<id>&plan=<planId>&date=<YYYY-MM-DD> (as that day's meal or side).
function recipeUrl(id, planId, date) {
  if (!id) return MEAL_APP_URL;
  const q = new URLSearchParams({ recipe: id }); if (planId) q.set('plan', planId); if (date) q.set('date', date);
  return `${MEAL_APP_URL}?${q}`;
}
const TASK_APP_URL = APP_IS_TEST ? '../test.html' : '../index.html';

// From js/app.js, which draws Task Planner's screens and is not loaded here. Keep these the same as there.
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
const DISPLAY_DEFAULTS = { textSize: 'normal', showMinutes: true, showLastDone: false, showActionLabels: true, showMealTodos: true };
function displaySetting(key) { const v = appData.settings[key]; return v === undefined ? DISPLAY_DEFAULTS[key] : v; }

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

// The top card: like Saturday's card on Meal Rotation's This Week's Dinners, without the group label and chevron.
function mealCard(today) {
  const date = parseDate(today), weekday = weekdayOf(today), meals = todaysMeals(readMealHandoff(), today);
  const head = `<div class="plan-date" title="${escapeHtml(date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}"><strong>${WEEKDAYS[weekday].slice(0, 3).toUpperCase()}</strong><span>${date.getDate()}</span></div>`;
  // A tap opens that recipe in Meal Rotation; a simple side (no recipe) opens the app.
  const link = (text, cls, m, id) => `<a class="${cls}" href="${escapeHtml(m ? recipeUrl(id, m.planId, m.date) : MEAL_APP_URL)}">${escapeHtml(text)}</a>`;
  // Muted label where Meal Rotation shows the group ('EASY'): 'Today's dinner', once per meal tab (her ask 2026-12-19 12:23).
  const label = m => `Today’s ${m.plan ? m.plan.toLowerCase() : 'meal'}`;
  const body = meals && meals.length
    ? meals.map((m, i) => `<div class="today-meal">${i === 0 || m.plan !== meals[i - 1].plan ? `<span class="plan-task-group">${escapeHtml(label(m))}</span>` : ''}${link(m.name, 'today-meal-name', m, m.id)}${m.sides.map(s => `<span class="today-side">– ${link(s.name, 'today-side-name', m, s.id)}</span>`).join('')}</div>`).join('')
    : `<p class="day-empty">${meals ? 'No meal planned' : link('Open Smorgas Board to see today’s meal', 'today-meal-open')}</p>`;
  return `<section class="day-card today-card today-meal-card day-${weekday}" aria-label="Today’s meal">${head}<div class="today-meals">${body}</div></section>`;
}

// Today's to-dos: the same groups and order as the list under Today in Task Planner (js/week.js renderToday),
// with no chevrons and nothing to open.
function todoCard(today) {
  if (needsWelcome() || !appData.week) return '<section class="days-card today-todos"><div class="days-group"><span class="days-none">Nothing planned</span></div></section>';
  const todayIdx = todayIndex(today);
  const everyDay = everyDayItems(today).map(x => ({ ...x, actions: false }));
  const planned = plannedItems(todayIdx).map(x => ({ ...x, actions: false }));
  const calendar = calendarItems(today, today);
  return `<section class="days-card today-todos">${dayList(todayIdx, everyDay.filter(x => !x.mealPrep), planned, [...everyDay.filter(x => x.mealPrep), ...mealItems(today)], calendar, restockAskHtml(today))}</section>`;
}

function links() {
  return `<nav class="today-links" aria-label="Apps">
    <a class="today-link" href="${TASK_APP_URL}" aria-label="Smorgas Chored"><img src="../icons/${APP_IS_TEST ? 'test-' : ''}icon-192.png" alt="" width="28" height="28"><span>Chored</span></a>
    <a class="today-link" href="${MEAL_APP_URL}" aria-label="Smorgas Board"><img src="./icons/meal-icon-192.png" alt="" width="28" height="28"><span>Board</span></a></nav>`;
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
  main.innerHTML = `<div class="today-version"><span class="app-version">${TODAY_VERSION}</span></div>${mealCard(today)}${todoCard(today)}${links()}`;
  syncCopyLink();
}

// Always work from what is saved now: Task Planner or Meal Rotation may have changed it while this page was open.
function reload() { undoStack = []; redoStack = []; loadData(); renderView(); }

document.getElementById('view').addEventListener('change', event => {
  const box = event.target.closest('[data-check]'); if (!box) return;
  const key = box.dataset.check;
  loadData();
  const line = { d: () => appData.tasks.some(t => t.id === key.slice(2)), e: () => !!findEntry(appData, key.slice(2)), g: () => key.slice(2).split(' ').every(k => findEntry(appData, k.slice(2))) }[key[0]];
  // A task removed or re-planned in Task Planner meanwhile: show the list as it is now instead.
  if (line && !line()) { renderView(); return; }
  handleWeekChange(event);
});
// Busy days and other lines have nothing to open here.
document.getElementById('view').addEventListener('click', event => {
  const button = event.target.closest('button[data-action]'); if (!button) return; event.preventDefault();
  if (button.dataset.action === 'toggle-steps') { toggleSteps(button.dataset.stepsFold); return; }   // a task's steps (S199)
  // D11: 'running low?' is answered here too. Work from what is saved now, and only if the question still stands.
  if (!button.dataset.action.startsWith('restock-')) return;
  const id = button.closest('[data-supply-id]').dataset.supplyId; loadData();
  if (supplyQuestions(appData, todayString()).some(x => x.supply.id === id)) handleRestockAsk(button); else renderView();
});
onDataChange(renderView);
document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(); });
window.addEventListener('pageshow', event => { if (event.persisted) reload(); });
window.addEventListener('storage', event => { if (event.key === null || event.key === STORAGE_PREFIX + DATA_KEY || event.key === MEAL_TODOS_KEY || event.key === MEAL_TICKS_KEY) reload(); });

{
  const fab = document.createElement('button'); fab.type = 'button'; fab.id = 'quickAdd'; fab.className = 'quick-add-fab';
  fab.title = 'Add a task for today'; fab.setAttribute('aria-label', 'Add a task for today'); fab.innerHTML = icon('plus');
  fab.addEventListener('click', openAddToday); document.body.append(fab);
}
loadData();
renderView();
