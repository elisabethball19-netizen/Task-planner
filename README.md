# Task Planner
A calm household task app, companion to Meal Rotation. Tasks come up by rhythm and last-done date and fit the time you actually have.

Status: app shell (O1), data layer (O2) and task library (O3). Start with [CLAUDE.md](CLAUDE.md) and [docs/handoff/01-app-vision.txt](docs/handoff/01-app-vision.txt).

## Files
- `index.html` the app; `test.html` the test version: same files, its own storage (`taskPlannerTest:` keys) and its own install icon.
- `styles.css` all styling; named colors at the top, copied from Meal Rotation.
- `js/storage.js` the one door for saved data (`taskPlanner:` keys). `js/state.js` the data document, safe saves and Undo/Redo. `js/backup.js` backup save and restore. `js/dialogs.js` message dialog, form dialog and Undo toast. `js/tasks.js` task and group data, wording and starter tasks. `js/library.js` the Task Groups screen and its dialogs. `js/plan.js` week planning (ranking, time budget, spreading; plain functions). `js/week.js` the Today and This Week day cards. `js/restock.js` supplies and the Restock List. `js/icons.js` line icons copied from Meal Rotation. `js/app.js` top bar, settings, bottom nav and screens.
- `today/` the Today app (her ask 2026-12-19): a separate installable read-only page with today's meal (from Meal Rotation's hand-off) and Today's to-dos with tick boxes. It loads this app's `js/` files and `styles.css`; its own `today.js`, `today.css`, manifests, icons and service worker. `today/test.html` uses the test data.
- `pwa.js`, `service-worker.js`, `manifest*.webmanifest`, `icons/` installable app and offline support. Bump `SHELL_VERSION` in `service-worker.js` on every change to app files.

## Checks
No build. Serve the folder (`python3 -m http.server`) and open `index.html` or `test.html`. Browser checks: `node tests/shell_check.js`, `node tests/data_check.js` and `node tests/library_check.js`, `node tests/week_check.js`, `node tests/pocket_check.js`, `node tests/restock_check.js`, `node tests/weekstart_check.js`, `node tests/mealtodos_check.js`, `node tests/calendar_check.js`, `node tests/today_check.js` (needs Playwright, which is preinstalled in Claude cloud sessions).
