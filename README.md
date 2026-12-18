# Task Planner
A calm household task app, companion to Meal Rotation. Tasks come up by rhythm and last-done date and fit the time you actually have.

Status: app shell (O1) and data layer (O2). Start with [CLAUDE.md](CLAUDE.md) and [docs/handoff/01-app-vision.txt](docs/handoff/01-app-vision.txt).

## Files
- `index.html` the app; `test.html` the test version: same files, its own storage (`taskPlannerTest:` keys) and its own install icon.
- `styles.css` all styling; named colors at the top, copied from Meal Rotation.
- `js/storage.js` the one door for saved data (`taskPlanner:` keys). `js/state.js` the data document, safe saves and Undo/Redo. `js/backup.js` backup save and restore. `js/dialogs.js` message dialog and Undo toast. `js/icons.js` line icons copied from Meal Rotation. `js/app.js` top bar, settings, bottom nav and screens.
- `pwa.js`, `service-worker.js`, `manifest*.webmanifest`, `icons/` installable app and offline support. Bump `SHELL_VERSION` in `service-worker.js` on every change to app files.

## Checks
No build. Serve the folder (`python3 -m http.server`) and open `index.html` or `test.html`. Browser checks: `node tests/shell_check.js` and `node tests/data_check.js` (needs Playwright, which is preinstalled in Claude cloud sessions).
