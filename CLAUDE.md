# Task Planner — Claude Entry Point

A standalone household task app, companion to Meal Rotation (https://github.com/elisabethball19-netizen/meal-rotation). Same principles, look and working style; separate app, separate repo, separate storage. Pure vanilla HTML, CSS and JavaScript, installable PWA, no build tools or frameworks.

STATUS (2026-12-18): O1 app shell phone-confirmed. O2 data layer phone-confirmed (v3: one saved document, Undo/Redo, backup save/restore in Settings). O3 task library phone-tested; fixes v5 passed; wording and closable tip built (v6), awaiting her look. Closable tips: `dismissibleTip` in js/dialogs.js. O4 week plan, day cards and Today (v14) phone-confirmed. O5 pocket of time phone-confirmed (v17). S1 Restock phone-confirmed (v22: supply switches, Reset all, dialogs above the keyboard). O8 week start day built (v23), item 1 passed. O10 rolling Today (7 days, next-week preview via `previewNextWeek` in js/plan.js) phone-tested (v24, 2 of 2); header fix v25 phone-confirmed. D10 meal to-dos on Today (read-only hand-off key `sharedHandoffV1:mealTodos`, read in js/storage.js `readMealHandoff`, shaped by `mealTodoItems` in js/plan.js) built v26; ticking back to Meal Rotation via `sharedHandoffV1:mealTodoTicks` (`writeMealTicks`) v28; to-dos on their due day, 'Meal prep' section and Every day tasks named for a meal go first in Meal prep (`isMealPrepTask` in js/tasks.js, no setting, v33, phone-confirmed). O11 Plan ahead (D12 step one: reminders and busy days, data.events, js/calendar.js; busy days shape `fillWeek` and `easeBusyDays`) built v34; O12 trips and company (Trip/Company lists in data.prepLists, `prepItems`, `everyDayFilter`, trip days skipped in `fillWeek`) built v35; Daily tasks card v36; Settings > Display v37; All tasks and To-do lists (O13, js/tasklist.js) v38; Quick add (+ bottom right, `openQuickAdd`, task.dueDate), search, weekdays (task.days, `allowedOn` in js/tasks.js) and folder tabs v39. Her Plan ahead feedback (S9-S14, O15 repeats: `repeatOf`, `occurrenceOn`, `startsBetween` in js/calendar.js; prep ticks keyed per occurrence by `prepDoneKey`) v40. O16 Schedule (turn / always / pinned with days / interval with startDate, `scheduleText`, `pinnedDays`, `intervalDates` in js/tasks.js; `FIXED_KINDS` in js/plan.js) and S16 minutes on the group line v41. All await her phone check. Next: O6 packing lists (needs D6). Build each further batch only on her go.

Checks: `node tests/shell_check.js` (both pages at 320/360/412px, Back, storage isolation, offline) `node tests/data_check.js` (saves, Undo/Redo, failed saves, unreadable data, backups, settings and Back) `node tests/library_check.js` (starter tasks, groups, task editor, parts, months, pause, delete, last done, dialogs and Back) `node tests/week_check.js` (ranking, budget, Busy/Light, spreading, set days, steps, new day and new week, Done/Not done/Move/Not this week/Re-plan/Schedule, Today; fixed clock) `node tests/pocket_check.js` (I have a few minutes, Done on an earlier day, Done today from Task Groups) `node tests/restock_check.js` (supplies, Running low, ticking bought, Undo, backup) `node tests/weekstart_check.js` (week start day, pinned days, changing it mid-week, Undo) `node tests/mealtodos_check.js` (meal to-dos hand-off) `node tests/calendar_check.js` (Plan ahead: reminders, busy days, trips, company, Daily tasks card) `node tests/settings_check.js` (Settings > Display) and `node tests/tasklist_check.js` (All tasks, selection bar, batch edit, To-do lists; js/tasklist.js, data.todoLists). Display settings: `displaySetting(key)` in js/app.js (defaults in DISPLAY_DEFAULTS); font sizes use `calc(Npx * var(--text-factor,1))`, keep that for new CSS. Entry `day` counts from `week.weekStart`, not a weekday: use `weekdayOf(date)` for names and colours. Supply shape: top of js/restock.js.

Data: every change goes through `commitChange(label, draft => ...)` in js/state.js and calls `touch(record)` on each record it adds or edits. Task and group shapes: top of js/tasks.js; week plan, done log and week history shapes: top of js/plan.js (plain functions; js/week.js draws Today and This Week). Changes the app makes by itself (planning a week, moving undone tasks to today) use `saveQuietly` (no Undo step). Dialogs: `openFormDialog` in js/dialogs.js (Back cancels; stacked dialogs keep a depth in history state). Choices use `openChoiceDialog` / `pickerButton`, never a native select. Backup format: `{app:'task-planner', version, exportedAt, data}`. Bump `SHELL_VERSION` in service-worker.js on every app-file change, and `APP_VERSION` in js/app.js to the same value (shown top right; shell_check enforces it).

## Never change Meal Rotation
Never modify the meal-rotation repo from this project (her rule, 2026-12-18). Reading it to borrow code, icons, colors or docs is fine: copy into this repo's own files and note the source. No shared code between the two apps.

## Read selectively
Read only what the task names. Open a handoff file only for the rule you need.
- [Concept note](docs/concept-note.txt): her original concept, as handed off 2026-12-18 (history; agreed changes live in 01).
- [Vision and agreed design](docs/handoff/01-app-vision.txt): goals, scheduling rules, screens, starter tasks.
- [Development preferences](docs/handoff/02-development-preferences.txt): how she works, data rules, testing.
- [App experience](docs/handoff/03-app-experience.txt): accepted behavior once built (empty for now).
- [Open work](docs/handoff/04-remaining-work.txt): numbered backlog, one line per item.
- [UI rules](docs/handoff/06-ui-rules.txt): read before ANY UI change. Includes the borrowed look (icons, colors).
- [Decisions](docs/handoff/07-decisions.txt): dated decisions with reasons.

The latest explicit instruction from her wins. Discussion and opinion questions get discussion only; build only on an explicit go. When she has several things, collect them all before building.

## Implementation essentials (carried over from Meal Rotation)
- Efficiency and quality first; spend what a polished result needs. Targeted edits, reuse existing components, no unrelated refactors.
- Data safety: stable IDs (never match by name), atomic saves, Undo/Redo, versioned JSON backup and import, a last-changed time on every record. NEVER clear site data. All storage goes through one state layer; every key starts with the `taskPlanner` prefix so it can never collide with Meal Rotation (two shared hand-off keys are the only exceptions: Meal Rotation's `sharedHandoffV1:mealTodos`, read only, and `sharedHandoffV1:mealTodoTicks`, written only by this app; neither is in a backup).
- One set of app files. The test version loads the same files with its own isolated storage; never hand-maintain a second copy of the app.
- Outputs are computable: today's tasks, the week's shortlist, pocket-of-time suggestions and the restock list come from plain functions, not screen code (keeps a future shared "today" view possible).
- Do NOT add accounts, a server, a hub or speculative abstraction layers.
- Testing split: Claude runs all logic checks itself (ranking, saves, cancel, Back, Undo, empty and long data, edge cases) before handoff and reports what it ran. Her phone checklist holds only what she must see or feel.
- Similar parts: when changing one part, check the parts that work the same way and say which you changed and why.
- Before handing off any UI change: reuse an existing component, screenshot every changed screen at 360px with long names, compare it with the matching screen (and with Meal Rotation where one matches), measure where it matters.
- After every batch, run the phone test ONE item at a time in plain text, labelled "k of N". Log failures in 04 under the batch and fix them together after the checklist, unless one blocks the rest.
- Every new idea or note in 04 gets a number (S = Sonnet-sized, O = Opus-sized, D = discussion only).
- When she corrects a look-and-feel detail that teaches something new, add one rule line to 06 with its source. Add a dated line to 07 whenever she decides something.
- Collaboration: weigh her proposals on their merits, give constructive criticism, offer your own ideas. Suggestions are discussion only until she says go.

## UI conventions
- Toggles on the right use a down chevron (flips up when open); left-side nested toggles use a small right arrow (turns down when open). Switches sit to the left of their label.
- Full rule list: docs/handoff/06-ui-rules.txt.

## Git
Commit and push straight to `main`, no pull request unless she asks (her decision 2026-12-18, same as Meal Rotation, so the installed app can update from GitHub Pages). Documentation-only updates do not authorize app changes.
