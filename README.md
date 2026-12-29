# Smorgas Chored and Smorgas Today (task-planner)
A calm household task app and its small companion page. Tasks come up by rhythm and last-done date and fit the time you actually have. Both go with [Smorgas Board](https://github.com/elisabethball19-netizen/meal-rotation), a meal planner.

On screen the apps are **Smorgas Chored** and **Smorgas Today** (since 2026-12-27). This repository, the web addresses, storage and backups keep the names Task Planner and Today.

- Smorgas Chored: https://elisabethball19-netizen.github.io/Task-planner/ (capital T)
- Smorgas Today: https://elisabethball19-netizen.github.io/Task-planner/today/

Status: built and in daily use. The live version is `SHELL_VERSION` in `service-worker.js`.

## What it does
- **Today**: today's tasks with tick boxes, meal prep to-dos from Smorgas Board, the next six days, and "I have a few minutes".
- **This Week**: the app plans the week by what is most due and the time there is; busy, light and free days, or your own time for each weekday; next week ahead of time; printing.
- **Tasks**: every task by how often, one sortable list, reusable to-do lists, tags, linked tasks, tasks kept apart, steps and a timer.
- **Plan ahead**: trips, company, appointments and tasks with a date.
- **Pack**: packing lists and trip prep, in the bottom bar while a trip is near.
- **Restock**: household supplies to buy, shared with Smorgas Board's Shopping List.

## Documents
Start with [CLAUDE.md](CLAUDE.md) (working rules and where the code is).
- [What the app does now](docs/handoff/03-app-experience.txt)
- [Open work, by number](docs/handoff/04-remaining-work.txt)
- [Goals and agreed design](docs/handoff/01-app-vision.txt), [look-and-feel rules](docs/handoff/06-ui-rules.txt), [decisions](docs/handoff/07-decisions.txt)
- [App store release plan](https://github.com/elisabethball19-netizen/meal-rotation/blob/main/docs/handoff/10-release-plan.txt) for all three apps, in the meal-rotation repository

## Files
- `index.html` the app; `test.html` the test version: the same files with its own storage (`taskPlannerTest:` keys), a test banner and its own install icon.
- `today/` Smorgas Today, a separate installable app that loads this app's `js/` files; `today/test.html` uses the test data.
- `js/` one file per subject; each says at the top what it holds. `js/storage.js` is the one door for saved data, `js/state.js` holds the data, safe saves and Undo/Redo.
- `styles.css` all styling, with named colors at the top.
- `pwa.js`, `service-worker.js`, `manifest*.webmanifest`, `icons/` installing and offline use. Bump `SHELL_VERSION` in `service-worker.js` and `APP_VERSION` in `js/app.js` together on every change to app files.
- `scripts/make_icons.py` makes the icons of all three apps.

## Checks
No build. Serve the folder (`python3 -m http.server`) and open `index.html` or `test.html`. The browser checks are `tests/*_check.js`, each run on its own, for example `node tests/shell_check.js`; CLAUDE.md says what each one covers. They need Playwright, which is preinstalled in Claude cloud sessions.
