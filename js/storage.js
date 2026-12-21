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
