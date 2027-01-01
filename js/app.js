/* App shell: top action bar, settings panel, bottom navigation and the four screens.
   Today and This Week live in js/week.js, Task Groups in js/library.js, Restock in js/restock.js. */
const VIEWS = [
  { id: 'today', nav: 'Today', icon: 'today' },
  { id: 'week', nav: 'This Week', icon: 'week', title: 'This Week’s Tasks', empty: 'Nothing planned yet.' },
  { id: 'tasks', nav: 'Tasks', icon: 'tasks', title: 'Task Groups', empty: 'No tasks yet.' },
  { id: 'restock', nav: 'Restock', icon: 'restock', title: 'Restock List', empty: 'Nothing to restock.' },
  // O19: the packing pages (js/trips.js); their trip and tab are in viewParams (kept in the history state). In the bottom bar only while a trip is near (S108).
  { id: 'trip', nav: 'Pack', icon: 'suitcase', shows: () => !!packTabTrip(appData) },
  { id: 'notes', nav: 'Notes', icon: 'notes', shows: () => false }   // S347: opened by the notebook at the top, never in the bottom bar (js/notes.js)
];
const TOP_ACTIONS = [
  { id: 'undo', label: 'Undo' },
  { id: 'redo', label: 'Redo' },
  { id: 'packing', label: 'Packing', icon: 'suitcase' },   // shows and hides the Pack button (packSuitcase in js/trips.js)
  { id: 'notes', label: 'Notes' },   // js/notes.js
  { id: 'settings', label: 'Settings and backups' },
  { id: 'help', label: 'Help' }   // js/help.js
];
let currentView = 'today', viewParams = null;

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function todayHeading(date = new Date()) {
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

// Shown small at the top right (her ask 2026-12-18). Keep equal to SHELL_VERSION in service-worker.js
// (tests/shell_check.js checks it).
const APP_VERSION = 'v436';
/* Display settings, brought over from Meal Rotation's Settings > Display (her ask 2026-12-19): General > Text Size;
   Task cards (like Meal cards) > Show minutes (like Show cooking times), Show last done dates (like Show last cooked dates),
   Show labels on task actions; Meal to-dos (like Recipe to-dos) > Show meal to-dos. Saved in data.settings (in backups). */
const DISPLAY_DEFAULTS = { textSize: 'normal', showMinutes: true, showLastDone: false, showActionLabels: true, showMealTodos: true, showWho: true, showTimer: true, packTabLead: '2m', aiApp: 'claude' };
function displaySetting(key) { const v = appData.settings[key]; return v === undefined ? DISPLAY_DEFAULTS[key] : v; }
function displaySettingsHtml() {
  const sub = (key, title, inner) => `<details class="settings-subgroup" data-display-section="${key}"><summary><svg class="settings-subarrow" viewBox="0 0 24 24" aria-hidden="true">${ICONS.chevronRight}</svg><span>${title}</span></summary><div class="settings-subgroup-content">${inner}</div></details>`;
  const sw = (key, text) => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-setting="${key}"><span>${text}</span></label>`;
  return sub('general', 'General', `<fieldset class="text-size-options"><legend class="text-size-label">Text Size</legend>${[['normal', 'Normal'], ['large', 'Large'], ['extra', 'Extra Large']].map(([v, t]) => `<label class="radio-row"><input type="radio" name="textSize" value="${v}">${t}</label>`).join('')}</fieldset>
      <fieldset class="text-size-options hold-time-options"><legend class="text-size-label">Hold time</legend>${[['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']].map(([v, t]) => `<label class="radio-row"><input type="radio" name="holdTime" value="${v}">${t}</label>`).join('')}<button type="button" class="hold-try">Hold here to try it</button></fieldset>`)
    + sub('cards', 'Task cards', sw('showMinutes', 'Show minutes') + sw('showLastDone', 'Show last done dates') + sw('showActionLabels', 'Show labels on task actions') + '<p class="field-hint setting-hint">Turn off to show only the icons.</p>' + sw('showTimer', 'Show Start timer') + '<p class="field-hint setting-hint">Turn off once your tasks are timed. You can still tap a task’s minutes on Today to time it.</p>' + sw('showWho', 'Show “Who does it?”') + '<p class="field-hint setting-hint">Turn off if you do all the tasks yourself. Every task then counts toward your time.</p>')
    + sub('meal', 'Meal to-dos', sw('showMealTodos', 'Show meal to-dos from Smorgas Board') + '<p class="field-hint setting-hint">Make-ahead reminders from your meal plan, under Meal prep on Today.</p>')
    + sub('packing', 'Packing', `<fieldset class="text-size-options"><legend class="text-size-label">Show Pack in the bottom bar</legend>${PACK_TAB_LEADS.map(([v, t]) => `<label class="radio-row"><input type="radio" name="packTabLead" value="${v}">${t}</label>`).join('')}</fieldset><p class="field-hint setting-hint pack-tab-hint">Tap the suitcase at the top to show or hide it any time. It goes away 3 days after a trip.</p>`)
    + sub('notes', 'Notes', `<fieldset class="text-size-options"><legend class="text-size-label">App that reads pictures for notes</legend>${Object.entries(AI_APPS).map(([v, a]) => `<label class="radio-row"><input type="radio" name="aiApp" value="${v}">${a.label}</label>`).join('')}</fieldset>`);
}
function applyDisplaySettings() {
  document.body.dataset.textSize = displaySetting('textSize');
  document.body.classList.toggle('icons-only', !displaySetting('showActionLabels'));
}
function renderTopActions() {
  document.getElementById('topActions').innerHTML = TOP_ACTIONS.map(a =>
    `<button type="button" id="${a.id}" class="iconbtn" title="${a.label}" aria-label="${a.label}"${a.id === 'settings' ? ' aria-expanded="false"' : ''}>${icon(a.icon || a.id)}</button>`
  ).join('') + `<span class="app-version" aria-label="Version ${APP_VERSION}">${APP_VERSION}</span><div id="settingsPanel" class="settings-panel" hidden>
    <details class="settings-group" data-settings-group="today"><summary>Today${icon('chevronDown').replace('<svg', '<svg class="settings-chevron"')}</summary>
      <div class="settings-group-content"><label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" id="doneToBottom"><span>Move done tasks to the bottom of the list</span></label></div></details>
    <details class="settings-group" data-settings-group="week"><summary>This Week${icon('chevronDown').replace('<svg', '<svg class="settings-chevron"')}</summary>
      <div class="settings-group-content"><button type="button" class="prep-line" id="hoursLink">Hours you finish each day</button><button type="button" class="prep-line" id="holidaysLink">Holidays with fewer tasks</button><div id="dayTimesSlot"></div></div></details>
    <details class="settings-group" data-settings-group="weather"><summary>Weather${icon('chevronDown').replace('<svg', '<svg class="settings-chevron"')}</summary>
      <div class="settings-group-content"><div id="weatherSlot"></div></div></details>
    <details class="settings-group" data-settings-group="people"><summary>People${icon('chevronDown').replace('<svg', '<svg class="settings-chevron"')}</summary>
      <div class="settings-group-content"><div id="peopleSlot"></div></div></details>
    <details class="settings-group" data-settings-group="lists"><summary>Master lists${icon('chevronDown').replace('<svg', '<svg class="settings-chevron"')}</summary>
      <div class="settings-group-content"><div id="masterListsSlot"></div></div></details>
    <details class="settings-group" data-settings-group="display"><summary>Display${icon('chevronDown').replace('<svg', '<svg class="settings-chevron"')}</summary>
      <div class="settings-group-content">${displaySettingsHtml()}</div></details>
    <details class="settings-group" data-settings-group="backups"><summary>Backups${icon('chevronDown').replace('<svg', '<svg class="settings-chevron"')}</summary>
      <div class="settings-group-content"><p class="muted">Save or restore all your tasks, groups, supplies and settings.</p>
        <div class="settings-backup-controls"><button type="button" id="saveBackup">Save backup</button><button type="button" id="restoreBackup">Restore backup</button></div>
        <p class="muted backup-line" id="backupLine"></p>
      </div></details>
    <div class="settings-footer"><button type="button" id="settingsDone" aria-label="Save settings" title="Save settings">${icon('check')}</button><button type="button" id="settingsCancel" aria-label="Cancel settings" title="Cancel settings">${icon('close')}</button></div>
  </div>`;
  renderBackupLine(); updateTopActions(); syncCopyLink();
}

// Undo/Redo look muted when there is nothing to undo or redo.
function updateTopActions() {
  const sw = document.getElementById('doneToBottom'); if (sw) sw.checked = !!appData.settings.doneToBottom;
  document.querySelectorAll('#settingsPanel [data-setting]').forEach(el => { el.checked = !!displaySetting(el.dataset.setting); });
  document.querySelectorAll('#settingsPanel input[name=textSize]').forEach(el => { el.checked = el.value === displaySetting('textSize'); });
  document.querySelectorAll('#settingsPanel input[name=holdTime]').forEach(el => { el.checked = el.value === holdTime(); });
  document.querySelectorAll('#settingsPanel input[name=packTabLead]').forEach(el => { el.checked = el.value === displaySetting('packTabLead'); });
  document.querySelectorAll('#settingsPanel input[name=aiApp]').forEach(el => { el.checked = el.value === aiAppKey(); });   // js/notes.js
  applyDisplaySettings();
  // Like Meal Rotation: one Display section open at a time.
  document.querySelectorAll('#settingsPanel .settings-subgroup').forEach(d => { if (!d.dataset.wired) { d.dataset.wired = '1'; d.addEventListener('toggle', () => { if (d.open) document.querySelectorAll('#settingsPanel .settings-subgroup[open]').forEach(o => { if (o !== d) o.open = false; }); }); } });
  if (typeof renderPeopleSlot === 'function') renderPeopleSlot();
  renderMasterListsSlot();
  renderDayTimes();
  renderWeatherSlot();   // js/weather.js
  document.getElementById('undo').disabled = !canUndo();
  document.getElementById('redo').disabled = !canRedo();
  syncQuickBar();
}

function renderBackupLine() { const el = document.getElementById('backupLine'); if (el) el.textContent = backupLineText(); }
function settingsOpen() { return !document.getElementById('settingsPanel').hidden; }
function setSettingsShown(shown) {
  document.getElementById('settingsPanel').hidden = !shown;
  const gear = document.getElementById('settings');
  gear.setAttribute('aria-expanded', String(shown));
  gear.classList.toggle('active', shown);
}
/* Settings > Master lists (her ask 2026-12-20: every master list in one place, so she doesn't have to hunt for them).
   Each row opens the same window as its other way in (the master packing list from Plan ahead and the suitcase; the trip
   and company prep lists from a trip or visit); counts follow Undo/Redo because updateTopActions redraws the slot. */
function renderMasterListsSlot() {
  const slot = document.getElementById('masterListsSlot'); if (!slot) return;
  const n = appData.packItems?.length || 0;
  const row = (list, text) => `<button type="button" class="prep-line" data-master-list="${list}">${escapeHtml(text)}</button>`;
  slot.innerHTML = `<div class="prep-lines master-list-lines">${row('packing', `Master packing list · ${n === 1 ? '1 item' : `${n} items`}`)}${row('trip', `${PREP_LIST_TITLE.trip} · ${prepListSummary('trip')}`)}${row('company', `${PREP_LIST_TITLE.company} · ${prepListSummary('company')}`)}${row('birthday', `${PREP_LIST_TITLE.birthday} · ${prepListSummary('birthday')}`)}${weatherTown(appData)?.us ? warnKinds(appData).map(k => row(k.id, `${k.title} · ${warnSummary(k.id)}`)).join('') : ''}${row('tags', `Tags · ${appData.groups.length === 1 ? '1 tag' : `${appData.groups.length} tags`}`)}</div>`;
  // Tags (her ask 2026-12-22 9:48 PM): Edit tags lives here, not as a pencil on Tasks.
}
function openMasterList(list) {
  if (list === 'packing') openMasterPackList();
  else if (list === 'tags') openGroupsList();
  else if (warnKind(list)) openWarnList(list);   // js/weather.js
  else openPrepListDialog(list);
}
// Opening settings is a history step, so Android Back closes it (like a dialog).
function openSettings() {
  if (settingsOpen()) return;
  history.pushState({ taskPlannerView: currentView, params: viewParams, settings: true }, '');
  setSettingsShown(true); updateTopActions(); markSettingsStart();   // the hold time may have changed in Meal Rotation
  window.scrollTo(0, 0);   // the panel sits at the top; the quick bar can open it from further down
}
/* The X in Settings undoes what was changed there since it opened, like Meal Rotation (her pick 2026-12-23). Only the
   panel's own settings: a window opened from Settings (a person, a master list) has its own check and X, and a restored
   backup stays. The check, Back and the gear keep the changes. */
const SETTINGS_STEPS = ['Display setting', 'Text size', 'Today setting', 'Week start day', 'Time for each day', 'Weather'];
let settingsStart = null;
function panelSettings() { return { ...Object.fromEntries([...Object.keys(DISPLAY_DEFAULTS), 'doneToBottom', 'weekStartDay', 'dayTimes', 'weather'].map(k => [k, appData.settings[k]])) }; }
function markSettingsStart() { settingsStart = { depth: undoStack.length, top: undoStack[undoStack.length - 1], settings: panelSettings(), holdTime: holdTime(), packTab: appStorage.read(PACK_TAB_KEY, null) }; }
function cancelSettings() {
  const start = settingsStart, now = panelSettings();
  if (start) { setHoldTime(start.holdTime); if (now.packTabLead !== start.settings.packTabLead) appStorage.write(PACK_TAB_KEY, start.packTab); updateTopActions(); }
  const same = k => JSON.stringify(now[k]) === JSON.stringify(start.settings[k]);
  if (start && Object.keys(now).some(k => !same(k))) {
    const steps = undoStack.slice(start.depth);
    if (steps.length && undoStack[start.depth - 1] === start.top && steps.every(s => SETTINGS_STEPS.includes(s.label))) {
      while (undoStack.length > start.depth) if (undoChange() === null) return;   // nothing else changed: step back (Redo brings it back)
    } else if (!commitChange('Settings', d => {
      for (const [k, v] of Object.entries(start.settings)) if (v === undefined) delete d.settings[k]; else d.settings[k] = v;
      if (now.weekStartDay !== start.settings.weekStartDay) changeWeekStart(d, todayString());
      if (!same('dayTimes')) replanFromToday(d);
    })) return;
  }
  closeSettings();
}
function closeSettings() {
  if (!settingsOpen()) return;
  if (history.state?.settings) history.back(); else setSettingsShown(false);
}

function renderNav() {
  const nav = document.getElementById('bottomNav'), html = VIEWS.filter(v => !v.shows || v.shows()).map(v =>
    `<button type="button" class="nav-btn${v.id === currentView ? ' current-view' : ''}" data-view="${v.id}" aria-label="${v.nav}"${v.id === currentView ? ' aria-current="page"' : ''}>${icon(v.icon)}<span>${v.nav}</span></button>`
  ).join('');
  if (nav._html !== html) { nav._html = html; nav.innerHTML = html; }
  const bag = document.getElementById('packing'), look = packSuitcase();
  if (bag.dataset.look !== look.label) { bag.dataset.look = look.label; bag.title = look.label; bag.setAttribute('aria-label', look.label); bag.innerHTML = icon(look.icon); syncQuickBar(); }
}

function renderView() {
  const view = VIEWS.find(v => v.id === currentView) || VIEWS[0];
  const main = document.getElementById('view');
  if (view.id === 'today') {
    renderToday(main);
  } else if (view.id === 'week') {
    renderWeek(main);
  } else if (view.id === 'restock') {
    renderRestock(main);
  } else if (view.id === 'tasks') {
    renderLibrary(main);
  } else if (view.id === 'trip') {
    renderTripPage(main);
  } else if (view.id === 'notes') {
    renderNotes(main);
  } else {
    main.innerHTML = `<h2 class="view-page-title" tabindex="-1">${escapeHtml(view.title)}</h2>
      <p class="empty-note">${escapeHtml(view.empty)}</p>`;
  }
  main.dataset.view = view.id;
  { const on = view.id === 'notes', book = document.getElementById('notes'), fab = document.getElementById('quickAdd'), name = on ? 'Add note' : 'Quick add a task';
    book.classList.toggle('active', on); if (on) book.setAttribute('aria-current', 'page'); else book.removeAttribute('aria-current');
    if (fab) { fab.title = name; fab.setAttribute('aria-label', name); } }
  syncQuickBar();
  renderNav();   // the Pack button comes and goes with the trips and the day
  // Items ticked on Master list stay ticked there, but only that page swaps the bottom menu for their bar.
  if (view.id !== 'trip') closeTripPop();
  if (!document.querySelector('.trip-sel-bar')) document.body.classList.remove('trip-selecting');
  if (!tripPop()) syncTypeBar(null);
  renderSelectionBar();   // the All tasks selection bar shows only on that tab
  if (typeof renderTimerBar === 'function') renderTimerBar();   // O7: the running timer's bar, on every page
  placePageVideoCard(currentView === 'trip' ? 'packing' : currentView, main);   // only where js/pagevideos.js has card: true
}

function showView(id, { push = true, params, replace = false } = {}) {
  if (!VIEWS.some(v => v.id === id)) id = 'today';
  if (push && settingsOpen()) { setSettingsShown(false); history.replaceState({ taskPlannerView: currentView, params: viewParams }, ''); }
  const from = currentView === 'trip' ? history.state?.from : currentView;   // the page before packing
  const wasPop = currentView === 'trip' && !!TRIP_POPS[viewParams?.tab];
  const changed = id !== currentView || (params !== undefined && JSON.stringify(params) !== JSON.stringify(viewParams));
  currentView = id;
  if (params !== undefined) viewParams = params; else if (id !== 'trip') viewParams = null;
  // Each screen change is a history step, so Android Back returns to the previous screen.
  if (push && changed) history[replace ? 'replaceState' : 'pushState']({ taskPlannerView: id, params: viewParams, ...(id === 'trip' ? { from } : {}) }, '');
  renderView();
  // Master list opens and closes over Pack, which stays where it was.
  if (changed && !wasPop && !(id === 'trip' && TRIP_POPS[viewParams?.tab])) window.scrollTo(0, 0);
}

document.getElementById('bottomNav').addEventListener('click', event => {
  const button = event.target.closest('button[data-view]');
  if (button?.dataset.view === 'trip') openPacking(); else if (button) { if (button.dataset.view === 'week') weekOffset = 0; showView(button.dataset.view); }
});
document.getElementById('view').addEventListener('click', event => { handleNotesClick(event) || handleLinksClick(event) || handleTripsClick(event) || handleTaskListClick(event) || handleLibraryClick(event) || handleWeekClick(event) || handleRestockClick(event); });
document.getElementById('view').addEventListener('input', e => handleNotesInput(e) || handleTripsInput(e) || handleTaskListInput(e) || handleGroupSearchInput(e));
// Quick add: the + at the bottom right on every screen (her ask 2026-12-19).
{
  const fab = document.createElement('button'); fab.type = 'button'; fab.id = 'quickAdd'; fab.className = 'quick-add-fab';
  fab.title = 'Quick add a task'; fab.setAttribute('aria-label', 'Quick add a task'); fab.innerHTML = icon('plus');
  fab.addEventListener('click', () => { if (currentView === 'notes') { openNoteEditor(); return; } const t = currentView === 'trip' && viewParams?.eventId ? { eventId: viewParams.eventId, start: viewParams.start } : null; if (t && ['prep', 'jobs'].includes(viewParams?.tab)) { const tr = viewTrip(); if (tr) { tripAddPrep(tr); return; } }  /* her ask 2026-12-22 2:55 PM: + on Prep adds a job */ openQuickAdd(t ? { mode: 'pack', trip: t, section: tripOpenSection() } : currentView === 'trip' ? { mode: 'pack' } : {}); }); document.body.append(fab);
}
document.getElementById('view').addEventListener('change', event => { handleStepsChange(event) || handleTripsChange(event) || handleTaskListChange(event) || handleWeekChange(event) || handleRestockChange(event); });
document.getElementById('topActions').addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button || button.disabled) return;
  if (button.id === 'undo') undoChange();
  else if (button.id === 'redo') redoChange();
  else if (button.id === 'packing') tapSuitcase();
  else if (button.id === 'notes') tapNotes();
  else if (button.id === 'settings') settingsOpen() ? closeSettings() : openSettings();
  else if (button.id === 'help') openHelp();
  else if (button.id === 'settingsDone') closeSettings();
  else if (button.id === 'settingsCancel') cancelSettings();
  else if (button.id === 'saveBackup') saveBackup();
  else if (button.id === 'restoreBackup') chooseBackupFile();
  else if (button.id === 'suggestDayTimes') setDayTimes(true, dayTimesIdea(appData, todayString()).times);
  else if (button.id === 'hoursLink') openHours();   // js/hours.js
  else if (button.id === 'holidaysLink') openHolidays();   // js/holidays.js
  else if (button.dataset.thisIsMe) setThisIsMe(button.dataset.thisIsMe);
  else if (button.dataset.field === 'dayTime') pickDayTime(Number(button.dataset.weekday));
  else if (button.dataset.field === 'town') openTownDialog();   // js/weather.js
  else if (button.dataset.masterList) openMasterList(button.dataset.masterList);
});
/* Quick bar, copied from Meal Rotation's #topQuickBar (ui.js, v663; her pick 2026-12-23): scrolling back up shows the top
   buttons in a slim bar, so they are never a long scroll away. Each button presses the real one. */
let quickBar = null, quickBarShown = false, lastScrollY = window.scrollY;
function syncQuickBar() {
  if (!quickBar) return;
  for (const b of quickBar.querySelectorAll('[data-quick]')) {
    const real = document.getElementById(b.dataset.quick); b.hidden = !real; if (!real) continue;
    b.innerHTML = real.innerHTML; b.title = real.title; b.setAttribute('aria-label', real.getAttribute('aria-label')); b.disabled = real.disabled; if (b.dataset.quick === 'notes') b.classList.toggle('active', real.classList.contains('active'));
  }
}
function showQuickBar(shown) {
  if (shown && !quickBar) {
    quickBar = document.createElement('div'); quickBar.id = 'topQuickBar'; quickBar.setAttribute('role', 'toolbar'); quickBar.setAttribute('aria-label', 'Quick actions');
    quickBar.innerHTML = [...TOP_ACTIONS.map(a => a.id), 'copyLink'].map(id => `<button type="button" class="iconbtn" data-quick="${id}"></button>`).join('') + `<span class="app-version" aria-label="Version ${APP_VERSION}">${APP_VERSION}</span>`;   // the version as at the top (S231); copyLink: js/copylink.js, hidden unless on
    quickBar.addEventListener('click', event => { const b = event.target.closest('button'); if (b) document.getElementById(b.dataset.quick).click(); });
    document.body.append(quickBar); quickBar.getBoundingClientRect();   // laid out hidden first, so the first time slides in too
  }
  if (shown) syncQuickBar();
  quickBar?.classList.toggle('show', shown); quickBarShown = shown;
}
window.addEventListener('scroll', () => {
  const y = window.scrollY, up = y < lastScrollY - 4, down = y > lastScrollY + 4; if (up || down) lastScrollY = y;
  if (openDialogs.length || document.getElementById('undo').getBoundingClientRect().bottom >= testBannerHeight()) { if (quickBarShown) showQuickBar(false); }
  else if (up && !quickBarShown) showQuickBar(true);
  else if (down && quickBarShown) showQuickBar(false);
}, { passive: true });
// O8: which day the week starts on. The week holding today is re-planned from today in the same step, so one Undo puts
// both back. Picked with the circle beside each day (S147, below).
function setWeekStart(value) {
  if (value === firstWeekday(appData)) return;
  const today = todayString();
  if (!commitChange('Week start day', d => { d.settings.weekStartDay = value; changeWeekStart(d, today); })) renderDayTimes();
}
/* O24 Her own time for each day (her ask 2026-12-27): a row per weekday like Meal Rotation's Weekly schedule settings,
   always Monday to Sunday, with a circle for the day the week starts on (S147; there with or without own times), the
   day's name and its picker. The rules are in js/plan.js (ownTimes). Any change re-plans the days
   left in the same step. The first time it is turned on, the days start at the suggested times (suggestedTimes in js/plan.js), or an even
   share of what she has been doing when no repeating task needs time. */
const DAY_TIME_CHOICES = [0, 15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];
function timeText(minutes) {
  if (minutes < 60) return `${minutes} minutes`;
  const whole = Math.floor(minutes / 60), rest = minutes % 60;
  if (rest % 15) return `${whole} hour${whole > 1 ? 's' : ''} ${rest} minutes`;
  return `${whole}${['', '¼', '½', '¾'][rest / 15]} hour${minutes > 60 ? 's' : ''}`;
}
const minuteText = minutes => minutes === 1 ? '1 minute' : timeText(minutes);
const dayTimeText = minutes => minutes ? timeText(minutes) : 'No tasks';
/* S147: whether the picked times keep up with the repeating tasks (weeklyNeed in js/plan.js), and a button that fills in
   times that do. */
const aboutMinutes = m => Math.max(15, Math.round(m / (m > 120 ? 30 : 15)) * (m > 120 ? 30 : 15));
// What the number counts, said out loud: she read it as including one-time and paused tasks (her note 2026-12-27, S161).
const needText = (need, minutes) => `Your ${need.daily ? 'daily and ' : ''}repeating tasks need about ${timeText(minutes)} a week, not counting ${need.daily ? '' : 'daily, '}one-time or paused tasks.`;
/* Tasks left out because someone else does them, by person. While nobody in People is marked 'This is me', she may have picked
   her own name under Who does it?, which the app can't tell from someone else's: a button by each name says so. */
function othersHtml(others) {
  const known = peopleList(appData).some(p => p.me), by = new Map(); others.forEach(t => by.set(t.who, [...(by.get(t.who) || []), t.name]));
  return [...by].map(([id, names]) => { const who = escapeHtml(findPerson(appData, id).name), list = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
    return `<div class="day-time-others"><p>Not counted, because ${who} does ${names.length === 1 ? 'it' : 'them'}: ${escapeHtml(list.join(', ').replace(/, ([^,]*)$/, ' and $1'))}.</p>${known ? '' : `<button type="button" class="day-time-fill" data-this-is-me="${escapeHtml(id)}">${who} is me</button>`}</div>`; }).join('');
}
function setThisIsMe(id) {
  const name = findPerson(appData, id)?.name;
  if (name && commitChange('This is me', d => { d.people.forEach(p => { if (p.id === id) { p.me = true; touch(p); } }); if (ownTimes(d)) replanFromToday(d); })) showUndoToast(`${name} is you, so those tasks count now`);
}
function keepUpHtml(own) {
  const need = weeklyNeed(appData, todayString()); if (!need.total) return '';
  const needs = aboutMinutes(need.total), goal = suggestedWeek(need), give = dayTimesGive(appData, own, need), short = roundUp(needs - give, 15);
  const says = short > 0 ? `These times are about ${timeText(short)} short, so some tasks will wait longer than you set.`
    : give < goal ? 'These times just cover them, with little room for days you miss.'
    : give >= goal + 60 ? `About ${timeText(goal)} is enough to keep up, so some days may have time left.`
    : 'These times keep up, with some room for days you miss.';
  return `<p class="day-time-need">${needText(need, needs)} ${says}</p>`
    + (give < goal ? `<button type="button" class="day-time-fill" id="suggestDayTimes">Use suggested times (${timeText(dayTimesIdea(appData, todayString()).times.reduce((a, b) => a + b, 0))} a week)</button>` : '');
}
function renderDayTimes() {
  const slot = document.getElementById('dayTimesSlot'); if (!slot) return;
  const dayRows = times => `<p class="field-hint setting-hint week-start-note" id="weekStartNote">Tap a day’s circle to start your week on that day.</p><div class="day-times" role="radiogroup" aria-labelledby="weekStartNote">${WEEKDAYS.map((name, wd) => `<div class="day-time-row"><label class="day-time-name"><input type="radio" name="firstWeekday" value="${wd}" aria-label="Start the week on ${name}"><strong>${name}</strong></label>${times ? pickerButton('dayTime', times[wd], dayTimeText(times[wd]), name).replace('<button', `<button data-weekday="${wd}"`) : ''}</div>`).join('')}</div>`;
  const own = ownTimes(appData), first = firstWeekday(appData), usual = learnedBudget(appData, weekStartOf(todayString(), first));
  const needs = weeklyNeed(appData, todayString()), need = needs.total, withDaily = weeklyNeed(appData, todayString(), true), dailies = withDaily.daily, eachDay = [0, 1, 2, 3, 4, 5, 6].map(wd => appData.tasks.filter(t => isEveryDayTask(t) && isRepeating(t) && !t.paused && !taskHelper(appData, t) && taskDays(t).includes(wd) && inSeason(t, todayString())).reduce((n, t) => n + taskMinutes(t), 0)), sum = own?.reduce((a, b) => a + b, 0), real = own && Math.round(own.reduce((n, m, wd) => n + m * weekdayWeight(appData, wd), 0) / 5) * 5;
  const html = `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" id="ownDayTimes"${own ? ' checked' : ''}><span>Set my own time for each day</span></label>`
    + (own ? `${dayRows(own)}
      ${dailies ? `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" id="countDaily"${countsDaily(appData) ? ' checked' : ''}><span>Count daily tasks toward this time</span></label><p class="field-hint setting-hint">Your daily tasks take ${eachDay.every(m => m === eachDay[0]) ? `${minuteText(eachDay[0])} a day, about ${timeText(aboutMinutes(dailies))} a week` : `about ${timeText(aboutMinutes(dailies))} a week`}. This also decides if they are in the minutes you completed each day.</p>` : ''}
      <p class="day-time-total">${own.some(Boolean) ? `Your times add up to ${timeText(sum)} a week${real !== sum ? `, or ${timeText(real)} with your Busy and Light days` : ''}` : 'No tasks planned by the app'}</p>${keepUpHtml(own)}${othersHtml(needs.others)}
      <p class="field-hint setting-hint">Tasks with a set day or date always show, even when a day is full.</p>`
      : `<p class="field-hint setting-hint">When this is off, the app goes by how much you finished in the last 4 weeks. Busy days you mark, trips, company and holidays don’t lower it. Right now that’s ${lowerFirst(plannedText(usual)).replace(' planned', '')} for the whole week, not each day.${need ? ` ${needText(needs, aboutMinutes(need))}` : ''}</p>${othersHtml(needs.others)}${dayRows(null)}`);
  if (slot._html !== html) { slot._html = html; slot.innerHTML = html; }
  { const daily = document.getElementById('countDaily'); if (daily) daily.checked = countsDaily(appData); }
  slot.querySelectorAll('[name=firstWeekday]').forEach(r => { r.checked = Number(r.value) === first; });
  document.getElementById('ownDayTimes').checked = !!own;   // a save that failed leaves the switch where it was
}
function replanFromToday(d) { if (!d.week) return; const today = todayString(); ensureWeek(d, today); d.week = replanWeek(d, d.week, today); }
function setDayTimes(on, change = null) {
  const saved = appData.settings.dayTimes, { need, times, hours } = dayTimesIdea(appData, todayString()), usual = learnedBudget(appData, weekStartOf(todayString(), firstWeekday(appData)));
  const minutes = ownTimes({ settings: { dayTimes: { ...saved, on: true } } }) || (need.total || hours.ready ? times : Array(7).fill(Math.max(15, Math.round(usual / 7 / 15) * 15)));
  if (!commitChange('Time for each day', d => { d.settings.dayTimes = { ...saved, on, minutes: minutes.map((m, wd) => change?.[wd] ?? m) }; if (change?.length && hours.ready) d.settings.hoursNote = todayString(); replanFromToday(d); })) renderDayTimes();
}
function pickDayTime(wd) {
  const now = ownTimes(appData)[wd], list = [...new Set([...DAY_TIME_CHOICES, now])].sort((a, b) => a - b);
  openChoiceDialog({ title: WEEKDAYS[wd], choices: list.map(value => ({ value, label: dayTimeText(value) })), value: now, onPick: value => { if (Number(value) !== now) setDayTimes(true, { [wd]: Number(value) }); } });
}
document.getElementById('topActions').addEventListener('change', event => {
  const key = event.target.dataset?.setting;
  if (key) { const on = event.target.checked; commitChange('Display setting', d => { d.settings[key] = on; }); return; }
  if (event.target.dataset?.warnKind) { setWarnKind(event.target.dataset.warnKind, event.target.checked); return; }
  if (event.target.dataset?.weather) { setWeather({ [event.target.dataset.weather]: event.target.checked }); return; }   // js/weather.js
  if (event.target.name === 'holdTime' && event.target.checked) { setHoldTime(event.target.value); return; }   // shared with Meal Rotation, not in the data (S95)
  if (event.target.name === 'packTabLead' && event.target.checked) { const v = event.target.value; appStorage.write(PACK_TAB_KEY, null); commitChange('Display setting', d => { d.settings.packTabLead = v; }); return; }   // a new pick starts over: a trip brought in early, or put away, goes back to it
  if (event.target.name === 'aiApp' && event.target.checked) { const v = event.target.value; commitChange('Display setting', d => { d.settings.aiApp = v; }); return; }
  if (event.target.name === 'textSize' && event.target.checked) { const v = event.target.value; commitChange('Text size', d => { d.settings.textSize = v; }); return; }
  if (event.target.name === 'firstWeekday' && event.target.checked) { setWeekStart(Number(event.target.value)); return; }
  if (event.target.id === 'countDaily') { const on = event.target.checked; if (!commitChange('Time for each day', d => { d.settings.dayTimes = { ...d.settings.dayTimes, daily: on }; replanFromToday(d); })) renderDayTimes(); return; }
  if (event.target.id === 'ownDayTimes') { setDayTimes(event.target.checked); return; }
  if (event.target.id === 'doneToBottom') { const on = event.target.checked; commitChange('Today setting', d => { d.settings.doneToBottom = on; }); }
});
window.addEventListener('popstate', event => {
  setSettingsShown(!!event.state?.settings);
  const from = currentView;
  showView(event.state?.taskPlannerView || 'today', { push: false, params: event.state?.params ?? null });
  if (event.state?.spot && from !== 'today' && currentView === 'today') openTodaySpot(event.state.spot);   // back from a task opened on This Week (S276)
  if (event.state?.listSpot !== undefined && currentView === 'tasks') openListSpot(event.state.listSpot);   // back from a task opened on a to-do list (S347)
});
onDataChange(() => { updateTopActions(); renderView(); });
// Coming back to the app on a later day moves undone tasks to today (or plans the new week).
let shownDay = localDateString();
// The Today app (today/) ticks tasks in this same saved data. When it was changed there (or in another tab), the saved
// copy is loaded again on return, and Undo starts fresh, so an Undo here can never take back a tick made in Today.
function reloadIfChangedElsewhere() {
  let saved = null; try { saved = window.localStorage.getItem(STORAGE_PREFIX + DATA_KEY); } catch (_) { return false; }
  // Test version only: Reset Test App was used in Today's test version, so start over too instead of saving the old data back.
  if (saved == null && APP_IS_TEST && appData.changedAt) { window.location.reload(); return true; }
  if (saved == null || saved === JSON.stringify(appData)) return false;
  loadData(); undoStack = []; redoStack = []; updateTopActions(); renderView(); return true;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  shareCalendar();   // O20: a new day moves the window Meal Rotation reads
  setTimeout(refreshWeather, 0);   // js/weather.js, once the saved data below is current
  if (reloadIfChangedElsewhere()) { shownDay = localDateString(); takeBoardEvents(); takeMealTripFood(); takeMealRestockTicks(); takeCookTicks(); return; }
  takeBoardEvents(); takeMealTripFood(); takeMealRestockTicks(); takeCookTicks();
  if (localDateString() !== shownDay) { shownDay = localDateString(); renderView(); }
  else if (currentView === 'today') renderView();   // D10: Meal Rotation may have new to-dos
  maybeRemindBackup();
});
// D10: Meal Rotation open in another tab of the same browser writes its to-dos; show them right away.
window.addEventListener('storage', event => { if (event.key === TRIP_FOOD_ADDS_KEY) takeMealTripFood(); else if (event.key === RESTOCK_TICKS_KEY) takeMealRestockTicks(); else if (event.key === COOK_LIST_KEY) { if (!takeCookTicks() && currentView === 'today') renderView(); } else if (event.key === BOARD_EVENTS_KEY) takeBoardEvents(); else if (event.key === STORAGE_PREFIX + DATA_KEY) reloadIfChangedElsewhere(); else if (event.key === MEAL_TODOS_KEY && currentView === 'today') renderView(); });

// The app always opens on Today (agreed 2026-12-18).
loadData();
shareCalendar();
history.replaceState({ taskPlannerView: 'today' }, '');
renderTopActions();
showView('today', { push: false });
refreshWeather();
// O19: the app icon's Packing shortcut (manifest shortcuts) opens on Today with Pack on top, so Back lands on Today.
if (['trips', 'packing'].includes(new URLSearchParams(location.search).get('view'))) { history.replaceState({ taskPlannerView: 'today' }, '', location.pathname); openPacking(); }
if (dataLoadNote) showAppMessage(dataLoadNote);
else { takeBoardEvents(); takeMealTripFood(); takeMealRestockTicks(); takeCookTicks(); resumeNotePhoto(); maybeRemindBackup(); }   // trip food added and supplies ticked in Meal Rotation since the last visit
