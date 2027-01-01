/* App data: one document saved under one key, so every save is all-or-nothing.
   Every change goes through commitChange(), which keeps Undo/Redo and never loses the old data
   when the browser refuses a save. Records always have a stable id and a changedAt time. */
const DATA_KEY = 'data';
const DATA_VERSION = 1;
const RECOVERY_KEY = 'unreadableData';   // saved data the app could not read is kept here (and unreadableData-<time>), never deleted
const PRE_RESTORE_KEY = 'beforeLastRestore'; // the data as it was before the last backup restore
const UNDO_LIMIT = 50;

function emptyData() {
  // week: this week's plan (js/plan.js); doneLog: every finished task or step, for learning her time;
  // weekHistory: one line per finished week ({ weekStart, budget, allDone }).
  return { version: DATA_VERSION, groups: [], tasks: [], supplies: [], events: [], prepLists: [], todoLists: [], notes: [], packSections: [], packItems: [], tripTypes: [], people: [], settings: { afterJobs: true, shopJobs: true }, week: null, doneLog: [], weekHistory: [], timer: null, changedAt: 0 };   // oldReminders (only when there were any): js/plan.js remindersToTasks
}

function newId() {
  if (window.crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

const RECORD_LISTS = ['groups', 'tasks', 'supplies', 'events', 'prepLists', 'todoLists', 'notes', 'packSections', 'packItems', 'tripTypes', 'people'];   // packing lists: js/packing.js; people: js/people.js   // todoLists: js/tasklist.js; notes: js/notes.js   // events, prepLists: Plan ahead (js/calendar.js)

// Throws an Error with a plain-language message when the document is not usable.
function validateData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('The data is not in the expected format.');
  if (!Number.isInteger(data.version) || data.version < 1) throw Error('The data has no version.');
  if (data.version > DATA_VERSION) throw Error('This data comes from a newer version of Smorgas Chored. Update the app first.');
  const ids = new Set();
  for (const list of RECORD_LISTS) {
    if (!Array.isArray(data[list])) throw Error(`The data has no ${list} list.`);
    for (const record of data[list]) {
      if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id) throw Error(`A record in ${list} has no id.`);
      if (ids.has(record.id)) throw Error('Two records share the same id.');
      ids.add(record.id);
      if (!Number.isFinite(record.changedAt)) throw Error(`A record in ${list} has no change time.`);
    }
  }
  if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw Error('The data has no settings.');
  if (!Array.isArray(data.doneLog) || !Array.isArray(data.weekHistory)) throw Error('The data has no done history.');
  if (data.week !== null && (typeof data.week !== 'object' || !Array.isArray(data.week.entries) || !isDateString(data.week.weekStart))) throw Error('This week’s plan is not valid.');
}

// A task set to one weekday with a rhythm longer than a week becomes Exact date from its next turn on that weekday.
function pinnedToDates(t) {
  const span = t.kind === 'pinned' ? (t.every || 1) * ({ day: 1, week: 7, month: 30.44, year: 365.25 }[t.unit] || 7) : 0;
  if (span <= 7 || !Number.isInteger(t.pinnedDay)) return t;
  const base = new Date((t.lastDone || localDateString(new Date(t.changedAt || Date.now()))) + 'T12:00:00');
  if (t.lastDone) base.setDate(base.getDate() + Math.round(span));
  while ((base.getDay() + 6) % 7 !== t.pinnedDay) base.setDate(base.getDate() + 1);
  return { ...t, kind: 'interval', startDate: localDateString(base) };
}

// Fills in anything an older document is missing, without changing what is there.
function normalizeData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('The data is not in the expected format.');
  if (Number.isInteger(data.version) && data.version > DATA_VERSION) throw Error('This data comes from a newer version of Smorgas Chored. Update the app first.');
  const base = emptyData();
  const out = { ...base, ...data };
  for (const list of RECORD_LISTS) if (!Array.isArray(out[list])) out[list] = [];
  if (!out.settings || typeof out.settings !== 'object') out.settings = {};
  if (!Array.isArray(out.doneLog)) out.doneLog = [];
  if (!Array.isArray(out.weekHistory)) out.weekHistory = [];
  if (out.week === undefined) out.week = null;
  if (out.timer === undefined) out.timer = null;   // O7 js/timer.js
  // D14 (2026-12-19): set-day tasks now come every week on their days. An older set-day task with a longer rhythm
  // (every 2 weeks on Monday) becomes Schedule intervals from its next turn on that weekday (same result each load).
  out.tasks = out.tasks.map(t => t ? pinnedToDates(t) : t);
  out.tasks = out.tasks.map(weekdayToWeeks);   // S209, js/tasks.js
  // O9 v47: links became { taskId, roughly, days, before } (v46 had mode 'needs' / 'with' and next).
  out.tasks = out.tasks.map(t => !t?.link?.mode ? t : { ...t, link: { taskId: t.link.taskId, roughly: t.link.mode === 'with', days: t.link.next ? 1 : 0, before: false } });
  out.tasks = out.tasks.map(t => { if (!t || t.apart === undefined || Array.isArray(t.apart)) return t; const { apart, ...rest } = t; return rest; });   // S165: only a list is read
  // v276 paused a link instead of its task for an hour (S183): that pauses the task that follows; a paused Keep apart counts again.
  out.tasks = out.tasks.map(t => { if (!t) return t; let n = t; if (t.link?.paused) { const { paused, ...link } = t.link; n = { ...n, link, paused: true }; } if (t.apart?.some(x => x?.paused)) n = { ...n, apart: t.apart.map(({ paused, ...x }) => x) }; return n; });
  out.tasks = out.tasks.map(t => { if (!t || t.moreLinks === undefined || Array.isArray(t.moreLinks)) return t; const { moreLinks, ...rest } = t; return rest; });   // S191, the same
  // Groups became tags (her ask 2026-12-22): each task keeps its group as its first tag, and its group's weekly switch
  // becomes task.repeats. groupId and the groups' weekly switch stay as they were, so the change can be undone.
  const oldGroups = new Map(out.groups.filter(g => g && typeof g === 'object').map(g => [g.id, g]));
  out.tasks = out.tasks.map(t => !t || typeof t !== 'object' || (Array.isArray(t.tags) && typeof t.repeats === 'boolean') ? t
    : { ...t, tags: Array.isArray(t.tags) ? t.tags : oldGroups.has(t.groupId) ? [t.groupId] : [], repeats: typeof t.repeats === 'boolean' ? t.repeats : !!oldGroups.get(t.groupId) && oldGroups.get(t.groupId).weekly !== false });
  addAfterJobs(out);   // S156, js/calendar.js
  addShopJobs(out);   // S386, js/calendar.js
  remindersToTasks(out, localDateString());   // reminders became tasks (2026-12-23), js/plan.js
  try { tidyAheadTicks(out, localDateString()); } catch (_) {}   // S152, js/plan.js
  out.version = DATA_VERSION;
  return out;
}

const clone = value => JSON.parse(JSON.stringify(value));

let appData = emptyData();
let undoStack = [], redoStack = [];
let dataLoadNote = '';
const changeListeners = [];
function onDataChange(fn) { changeListeners.push(fn); }
function notifyChange() { for (const fn of changeListeners) fn(); }

function loadData() {
  let raw = null;
  try { raw = window.localStorage.getItem(STORAGE_PREFIX + DATA_KEY); } catch (_) {}
  if (raw == null) { appData = emptyData(); return; }
  try {
    const parsed = normalizeData(JSON.parse(raw));
    validateData(parsed);
    appData = parsed;
  } catch (error) {
    // Keep the unreadable copy safe (never overwrite an earlier one), then start empty.
    // Keep every unreadable copy: the first under RECOVERY_KEY, later different ones with a time added.
    try {
      const first = window.localStorage.getItem(STORAGE_PREFIX + RECOVERY_KEY);
      if (first == null) window.localStorage.setItem(STORAGE_PREFIX + RECOVERY_KEY, raw);
      else if (first !== raw) window.localStorage.setItem(STORAGE_PREFIX + RECOVERY_KEY + '-' + Date.now(), raw);
    } catch (_) {}
    appData = emptyData();
    dataLoadNote = 'Your saved tasks could not be read. A copy is kept safe; restore a backup from Settings.';
  }
}

function writeData(data) {
  if (!appStorage.write(DATA_KEY, data)) return false;
  shareCalendar(data);
  return true;
}
// O20: every save also refreshes the calendar Meal Rotation reads (only when it changed). Never blocks a save.
function shareCalendar(data = appData) {
  try { if (typeof calendarHandoff === 'function') writeCalendarHandoff(calendarHandoff(data, localDateString())); } catch (_) {}
  try { if (typeof restockHandoff === 'function') writeRestockHandoff(restockHandoff(data)); } catch (_) {}   // D9: and the To buy list
  try { if (typeof cookHandoff === 'function') writeCookHandoff(cookHandoff(data, localDateString())); } catch (_) {}   // S369: picked freezer meals and spice mixes
}

// Most changes show no message (S211), so one still up from an earlier change goes: its Undo would take back the wrong step.
function dropOldMessage() { document.querySelector('.undo-toast')?.remove(); }

// change(draft) edits a copy; nothing is saved or shown unless the whole change saves.
// Returns true when saved. Records the change for Undo.
function commitChange(label, change) {
  const before = appData;
  const draft = clone(before);
  try { change(draft); settleFreed(draft); settleCounts(draft, todayString()); settleTurns(draft, todayString()); } catch (error) { showAppMessage(error.message || 'That change could not be made.'); return false; }
  draft.changedAt = Date.now();
  try { validateData(draft); } catch (error) { showAppMessage('That change could not be saved. Nothing was changed.'); return false; }
  if (!writeData(draft)) { showAppMessage('Your phone could not save that change. Nothing was changed.'); return false; }
  appData = draft;
  undoStack.push({ label, data: before });
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  redoStack = []; dropOldMessage();
  notifyChange();
  return true;
}

// A change the app makes by itself (planning a new week, moving undone tasks to today). It saves like any
// change but adds no Undo step: it is not something she did, and it is made again if Undo goes back past it.
function saveQuietly(change) {
  const draft = clone(appData);
  try { change(draft); validateData(draft); } catch (_) { return false; }
  draft.changedAt = Date.now();
  if (!writeData(draft)) return false;
  appData = draft;
  return true;
}

// Marks a record as changed now; use inside commitChange for every record you edit or add.
function touch(record) { record.changedAt = Date.now(); return record; }

function stepHistory(from, to) {
  if (!from.length) return null;
  const step = from[from.length - 1];
  if (typeof trackSharedUndo === 'function') trackSharedUndo(appData, step.data);   // js/calendar.js
  if (!writeData(step.data)) { showAppMessage('Your phone could not save that. Nothing was changed.'); return null; }
  from.pop();
  to.push({ label: step.label, data: appData });
  appData = step.data; dropOldMessage();
  notifyChange();
  return step.label;
}
function undoChange() { return stepHistory(undoStack, redoStack); }
function redoChange() { return stepHistory(redoStack, undoStack); }
function canUndo() { return undoStack.length > 0; }
function canRedo() { return redoStack.length > 0; }
