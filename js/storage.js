/* One door for storage. Every key carries the app prefix, so this app can never read or write
   Meal Rotation's data (mealRotation...) even on the same site. The test version (test.html)
   uses its own prefix, so testing never touches the real app's data. Never clear site data. */
const APP_IS_TEST = window.TASK_PLANNER_TEST === true;
const STORAGE_PREFIX = APP_IS_TEST ? 'taskPlannerTest:' : 'taskPlanner:';

/* D10: Meal Rotation's to-do hand-off (written only by Meal Rotation, read-only here, agreed with the meal
   thread 2026-12-18). The test version reads only the meal test app's sandboxed copy. Never written here. */
const MEAL_TODOS_KEY = APP_IS_TEST ? 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodos' : 'sharedHandoffV1:mealTodos';
function readMealHandoff() {
  try { const raw = window.localStorage.getItem(MEAL_TODOS_KEY); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
}
/* Ticks made here go back to Meal Rotation through a second hand-off key, written only by this app (her choice
   2026-12-18: tick in both apps). { app:'task-planner', version:1, writtenAt, ticks:[{ id, done, at }] }.
   The test version writes only into the meal test app's sandbox. Not part of either backup. */
const MEAL_TICKS_KEY = APP_IS_TEST ? 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodoTicks' : 'sharedHandoffV1:mealTodoTicks';
function readMealTicks() {
  try { const v = JSON.parse(window.localStorage.getItem(MEAL_TICKS_KEY) || 'null'); return v && v.app === 'task-planner' && Array.isArray(v.ticks) ? v.ticks : []; } catch (_) { return []; }
}
function writeMealTicks(ticks) {
  try { window.localStorage.setItem(MEAL_TICKS_KEY, JSON.stringify({ app: 'task-planner', version: 1, writtenAt: new Date().toISOString(), ticks })); return true; } catch (_) { return false; }
}

/* O20 (her answers 2026-12-20 4:32-4:39 PM): Task Planner's calendar for Meal Rotation, written only by this app,
   read only by Meal Rotation (trips, company with guests, busy days). Shape: see calendarHandoff in js/calendar.js.
   The test version writes only into the meal test app's sandbox. Not part of either backup. */
const CALENDAR_HANDOFF_KEY = APP_IS_TEST ? 'mealRotationTestSandboxV1:sharedHandoffV1:taskCalendar' : 'sharedHandoffV1:taskCalendar';
let lastCalendarHandoff = null;
function writeCalendarHandoff(handoff) {
  const body = JSON.stringify(handoff);
  if (body === lastCalendarHandoff) return true;   // unchanged: no write (writtenAt only moves when something changed)
  try { window.localStorage.setItem(CALENDAR_HANDOFF_KEY, JSON.stringify({ ...handoff, writtenAt: new Date().toISOString() })); lastCalendarHandoff = body; return true; } catch (_) { return false; }
}

/* O26 (Elisabeth's ask 2026-12-31): the named events of Smorgas Board. Written only by that app, read only here:
   { app:'meal-rotation', version:1, events:[{ id, task (the event's id here, or null), name, kind ('trip' | 'company' | 'other'), start, end, base }],
   gone:[{ id, task, both, on, at }] }. Taken by takeBoardEvents in js/calendar.js. Not part of either backup. */
const BOARD_EVENTS_KEY = APP_IS_TEST ? 'mealRotationTestSandboxV1:sharedHandoffV1:mealEvents' : 'sharedHandoffV1:mealEvents';
function readBoardEvents() {
  try {
    const v = JSON.parse(window.localStorage.getItem(BOARD_EVENTS_KEY) || 'null'); if (!v || v.app !== 'meal-rotation' || v.version !== 1 || !Array.isArray(v.events)) return null;
    return { events: v.events.filter(e => e && typeof e.id === 'string' && e.id && typeof e.name === 'string' && e.name.trim() && isDateString(e.start) && isDateString(e.end) && e.end >= e.start), gone: Array.isArray(v.gone) ? v.gone.filter(g => g && typeof g.id === 'string') : [] };
  } catch (_) { return null; }
}

/* D9 (her go 2026-12-23): what is on Restock's To buy list, for Meal Rotation's Shopping List. Written only by this app,
   read only by Meal Rotation (one-way). Shape: see restockHandoff in js/restock.js. The test version writes only into
   the meal test app's sandbox. Not part of either backup. */
/* S95 (her ask 2026-12-27 9:31 AM: tap hold times are too long for her): how long a hold takes, for every hold in the app
   (Settings > Display > General > Hold time). Meal Rotation reads and writes the same key, so one choice counts in both apps. It stays
   with the phone and is not in either backup; the test versions share the meal test app's sandbox. */
const HOLD_TIME_KEY = APP_IS_TEST ? 'mealRotationTestSandboxV1:sharedHandoffV1:holdTime' : 'sharedHandoffV1:holdTime';
const HOLD_TIMES = { short: 300, medium: 550, long: 800 };
function holdTime() { try { const v = localStorage.getItem(HOLD_TIME_KEY); return HOLD_TIMES[v] ? v : 'medium'; } catch (_) { return 'medium'; } }
function holdMs() { return HOLD_TIMES[holdTime()]; }
function setHoldTime(v) { try { if (HOLD_TIMES[v]) localStorage.setItem(HOLD_TIME_KEY, v); } catch (_) {} }
const RESTOCK_HANDOFF_KEY = APP_IS_TEST ? 'mealRotationTestSandboxV1:sharedHandoffV1:restock' : 'sharedHandoffV1:restock';
function writeRestockHandoff(handoff) {
  try {
    const old = JSON.parse(window.localStorage.getItem(RESTOCK_HANDOFF_KEY) || 'null');
    if (old ? JSON.stringify(old.items) === JSON.stringify(handoff.items) : !handoff.items.length) return true;   // unchanged: no write
  } catch (_) {}
  try { window.localStorage.setItem(RESTOCK_HANDOFF_KEY, JSON.stringify({ ...handoff, writtenAt: new Date().toISOString() })); return true; } catch (_) { return false; }
}

/* S62 (her pick 2026-12-23 12:18 PM): supplies ticked on Meal Rotation's Shopping List. Written only by Meal Rotation, read
   only here: { app:'meal-rotation', version:1, ticks:[{ id, since, done (false = unticked again), at }] }, the last state of
   each supply. Taken by takeMealRestockTicks in js/restock.js. Not part of either backup. */
const RESTOCK_TICKS_KEY = APP_IS_TEST ? 'mealRotationTestSandboxV1:sharedHandoffV1:restockTicks' : 'sharedHandoffV1:restockTicks';
function readRestockTicks() {
  try { const v = JSON.parse(window.localStorage.getItem(RESTOCK_TICKS_KEY) || 'null'); return v && v.app === 'meal-rotation' && v.version === 1 && Array.isArray(v.ticks) ? v.ticks.filter(t => t && typeof t.id === 'string' && Number.isFinite(t.since) && !Number.isNaN(Date.parse(t.at))) : []; } catch (_) { return []; }
}

/* S369 (her go 2026-12-31 9:06 PM): freezer meals and spice mixes for a task here (js/cook.js). Smorgas Board writes the first, only read here:
   { app:'meal-rotation', version:1, shopDay:''|'Saturday'…, meals:[{ id, ids, name, on, kept, line }], mixes:[{ …, state:'low'|'new'|'ok' }],
   ticks:[{ turn, id, done, at }] }; ids: every copy of that recipe, kept false = there only because it is picked. This app writes the second,
   only read there: cookHandoff in js/cook.js. Not part of either backup. */
const COOK_LIST_KEY = `${APP_IS_TEST ? 'mealRotationTestSandboxV1:' : ''}sharedHandoffV1:freezerAndMixes`, COOK_PICKS_KEY = `${APP_IS_TEST ? 'mealRotationTestSandboxV1:' : ''}sharedHandoffV1:cookPicks`;
let cookListRaw = null, cookListSeen = null;
function readCookList() {
  try {
    const raw = window.localStorage.getItem(COOK_LIST_KEY); if (raw === cookListRaw) return cookListSeen;
    const v = JSON.parse(raw || 'null'), rows = list => (Array.isArray(list) ? list : []).filter(r => r && typeof r.id === 'string' && typeof r.name === 'string').map(r => ({ ...r, ids: Array.isArray(r.ids) ? r.ids : [r.id], line: typeof r.line === 'string' ? r.line : '', kept: r.kept !== false, again: r.again && typeof r.again.at === 'string' ? { at: r.again.at, need: /^\d{4}-\d{2}-\d{2}$/.test(r.again.need) ? r.again.need : '', meal: typeof r.again.meal === 'string' ? r.again.meal : '' } : null }));
    cookListRaw = raw;
    return cookListSeen = v && v.app === 'meal-rotation' && v.version === 1 ? { shopDay: v.shopDay || '', meals: rows(v.meals), mixes: rows(v.mixes), ticks: (Array.isArray(v.ticks) ? v.ticks : []).filter(t => t && typeof t.turn === 'string' && typeof t.id === 'string' && !Number.isNaN(Date.parse(t.at))) } : null;
  } catch (_) { return null; }
}
function writeCookHandoff(handoff) {
  try {
    const old = JSON.parse(window.localStorage.getItem(COOK_PICKS_KEY) || 'null');
    if (old ? JSON.stringify(old.turns) === JSON.stringify(handoff.turns) : !handoff.turns.length) return true;   // unchanged: no write
  } catch (_) {}
  try { window.localStorage.setItem(COOK_PICKS_KEY, JSON.stringify({ ...handoff, writtenAt: new Date().toISOString() })); return true; } catch (_) { return false; }
}

/* Her ask 2026-12-22 2:18 PM: trip food she adds in Meal Rotation's Trip groceries comes back to the trip's packing
   list. Written only by Meal Rotation, read only here (shape agreed with its thread):
   { app:'meal-rotation', version:1, adds:[{ id, name, tripId ('<event id>@<start>', or null = master list only), at }] }.
   Each id is taken once (data.settings.mealFoodTaken). Not part of either backup. */
const TRIP_FOOD_ADDS_KEY = APP_IS_TEST ? 'mealRotationTestSandboxV1:sharedHandoffV1:tripFoodAdds' : 'sharedHandoffV1:tripFoodAdds';
function readTripFoodAdds() {
  try { const v = JSON.parse(window.localStorage.getItem(TRIP_FOOD_ADDS_KEY) || 'null'); return v && v.app === 'meal-rotation' && Array.isArray(v.adds) ? v.adds.filter(a => a && a.id && String(a.name || '').trim()) : []; } catch (_) { return []; }
}

const appStorage = {
  read(key, fallback = null) {
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (_) { return fallback; }
  },
  // Returns false when the browser refuses the write (full or blocked); the old value stays.
  write(key, value) {
    try { window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value)); return true; }
    catch (_) { return false; }
  },
  remove(key) {
    try { window.localStorage.removeItem(STORAGE_PREFIX + key); return true; }
    catch (_) { return false; }
  }
};
