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
