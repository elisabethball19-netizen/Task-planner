/* Logic checks for the week plan (O4): ranking, time budget, Busy/Light, spreading, set days, months,
   steps, undone tasks moving to today, new weeks, and the This Week and Today screens (Done, Not done,
   Move, Not this week, Re-plan, Schedule, Every day tasks, Undo, Back). Both app files, fixed clock.
   Run from the repo root: node tests/week_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
const LONG = 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one';

const removeIt = p => p.evaluate(() => { document.querySelector('.form-dialog input[value=remove]')?.click(); }).then(() => p.waitForTimeout(80));   // Not this week may ask for a replacement first (S232)
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  // Plain planning functions
  {
    const p = await (await browser.newContext()).newPage(); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const g = makeGroup('Home'), other = makeGroup('Trips', false);
      const T = (name, fields) => makeTask({ groupId: g.id, name, ...fields });
      const data = () => ({ ...emptyData(), groups: [g, other], tasks: [] });
      const out = {};
      out.ws = [weekStartOf('2026-12-16'), dayIndex('2026-12-16'), weekStartOf('2026-12-20'), dayIndex('2026-12-20'), weekStartOf('2026-12-14')];
      out.rank = [rankOn({ every: 1, unit: 'week' }, '2026-12-09', '2026-12-16'), rankOn({ every: 1, unit: 'week' }, null, '2026-12-16'), rankOn({ every: 2, unit: 'week' }, '2026-12-13', '2026-12-20')];
      // Floor, months, paused, every day and other-group tasks
      const d1 = data();
      d1.tasks = [T('Weekly', { lastDone: '2026-12-13' }), T('Fresh', { every: 2, lastDone: '2026-12-13' }), T('Summer', { months: [6, 7] }), T('Winter', { months: [12] }),
        T('Paused', { paused: true }), T('Daily', { kind: 'always', every: 1, unit: 'day' }), makeTask({ groupId: other.id, repeats: false, name: 'Pack' })];
      const w1 = makeWeekPlan(d1, '2026-12-14');
      out.names1 = w1.entries.map(e => entryName({ ...d1, week: w1 }, e)).sort();
      // Budget: start value, learned, all-done week counts at least its budget, nudges
      const d2 = data();
      out.b0 = learnedBudget(d2, '2026-12-14');
      d2.doneLog = [{ date: '2026-12-08', minutes: 60, everyDay: false }, { date: '2026-12-01', minutes: 90, everyDay: false }, { date: '2026-12-02', minutes: 500, everyDay: true }];
      out.b1 = learnedBudget(d2, '2026-12-14');
      d2.weekHistory = [{ weekStart: '2026-12-07', budget: 120, allDone: true }];
      out.b2 = learnedBudget(d2, '2026-12-14');
      d2.weekHistory = [{ weekStart: '2026-12-07', startDay: 3, budget: 120, allDone: false }]; d2.doneLog = [{ date: '2026-12-10', minutes: 40, everyDay: false }];
      out.b3 = learnedBudget(d2, '2026-12-14');
      out.busy = makeWeekPlan(data(), '2026-12-14', 'busy').budget; out.light = makeWeekPlan(data(), '2026-12-14', 'light').budget;
      // Budget fills by rank; spread lighter days first; set days; steps; short rhythms
      const d3 = data();
      d3.tasks = Array.from({ length: 12 }, (_, i) => T('Task ' + i, { minutes: 15, lastDone: '2026-12-0' + (1 + (i % 9)) }));
      const w3 = makeWeekPlan(d3, '2026-12-14');
      const load = [0, 1, 2, 3, 4, 5, 6].map(day => w3.entries.filter(e => e.day === day).length);
      out.fill = { n: w3.entries.length, load, oldestFirst: w3.entries.every(e => d3.tasks.find(t => t.id === e.taskId).lastDone <= '2026-12-08') };
      const d4 = data();
      d4.tasks = [T('Saturday job', { kind: 'pinned', pinnedDay: 5, minutes: 20 }), T('Monday job', { kind: 'pinned', pinnedDay: 0 }),
        T('Split', { parts: [{ name: 'A', minutes: 10 }, { name: 'B', minutes: null }], minutes: 30 }), T('Two-daily', { every: 2, unit: 'day', minutes: 5 })];
      const w4 = makeWeekPlan(d4, '2026-12-16');
      const d4w = { ...d4, week: w4 };
      out.pinned = w4.entries.filter(e => entryName(d4w, e) === 'Saturday job').map(e => e.day);
      out.pastPinned = w4.entries.filter(e => entryName(d4w, e) === 'Monday job').length;
      out.steps = w4.entries.filter(e => e.partId).map(e => entryName(d4w, e) + ' ' + entryMinutes(d4w, e)).sort();
      out.twoDaily = w4.entries.filter(e => entryName(d4w, e) === 'Two-daily').map(e => e.day);
      // D14: set days (several days, every week even when just done), exact intervals, old long set-day tasks
      const d8 = data();
      d8.tasks = [T('Tue Thu', { kind: 'pinned', days: [1, 3], pinnedDay: 1, lastDone: '2026-12-15' }), T('Fortnight', { kind: 'interval', every: 2, unit: 'week', startDate: '2026-12-03' }),
        T('Early', { kind: 'interval', every: 2, unit: 'week', startDate: '2026-12-03', lastDone: '2026-12-14' }), T('Monthly 31', { kind: 'interval', every: 1, unit: 'month', startDate: '2026-10-31' })];
      const w8 = makeWeekPlan(d8, '2026-12-14'), d8w = { ...d8, week: w8 }, days8 = n => w8.entries.filter(e => entryName(d8w, e) === n).map(e => e.day).join();
      out.d14 = { tueThu: days8('Tue Thu'), fortnight: days8('Fortnight'), early: days8('Early'), monthly: days8('Monthly 31') };
      out.d14Dates = intervalDates({ every: 1, unit: 'month', startDate: '2026-10-31' }, '2026-11-01', '2027-03-31').join();
      const old = normalizeData({ ...emptyData(), tasks: [{ ...T('Old'), kind: 'pinned', pinnedDay: 4, every: 2, unit: 'week', lastDone: '2026-12-01' }, { ...T('Weekly'), kind: 'pinned', pinnedDay: 4, every: 1, unit: 'week' }] }).tasks;
      out.d14Old = old.map(t => t.kind + ':' + (t.startDate || '')).join();
      out.d14Text = [scheduleText(d8.tasks[0]), scheduleText(d8.tasks[1]), scheduleText({ kind: 'always', days: [0, 1, 2, 3, 4, 5] }), scheduleText({ kind: 'pinned', pinnedDay: 0 })].join('|');
      out.startDay = [w4.startDay, w4.entries.every(e => e.day >= 2)];
      // Undone tasks move to today; a new week starts fresh and remembers the last one
      const d5 = data(); d5.tasks = [T('A'), T('B')];
      d5.week = makeWeekPlan(d5, '2026-12-14');
      d5.week.entries.forEach((e, i) => { e.day = 0; e.done = i === 0; });
      out.moved = [rollForward(d5, d5.week, '2026-12-16'), d5.week.entries.map(e => e.day).join()];
      out.sameWeek = ensureWeek(d5, '2026-12-16');
      ensureWeek(d5, '2026-12-21');
      out.newWeek = [d5.week.weekStart, JSON.stringify(d5.weekHistory), d5.week.entries.length];
      // D20: Set days, Exact date and one-time tasks carry over (across weeks too); Roughly ones go back to the pool
      const d20 = data(), R = T('Roughly'), M = T('Mondays', { kind: 'pinned', pinnedDay: 0, days: [0] }), MW = T('Mon Wed', { kind: 'pinned', pinnedDay: 0, days: [0, 2] }), P = makeTask({ groupId: other.id, repeats: false, name: 'One-time' });
      d20.tasks = [R, M, MW, P];
      d20.week = { id: newId(), weekStart: '2026-12-14', startDay: 0, budget: 120, nudge: null, changedAt: 1, entries: [
        newEntry({ taskId: R.id, day: 0 }), newEntry({ taskId: M.id, day: 0 }), newEntry({ taskId: MW.id, day: 0 }), newEntry({ taskId: MW.id, day: 2 }), newEntry({ taskId: P.id, day: 1, oneTime: true })] };
      ensureWeek(d20, '2026-12-16');
      const at = (d, t) => d.week.entries.filter(e => e.taskId === t.id).map(e => e.day).sort().join();
      out.d20 = [at(d20, R), at(d20, M), at(d20, MW), at(d20, P)].join('|');
      out.d20Stable = ensureWeek(d20, '2026-12-16');
      out.d20Replan = at({ ...d20, week: replanWeek(d20, d20.week, '2026-12-16') }, R);
      ensureWeek(d20, '2026-12-21');
      out.d20Next = [at(d20, M), at(d20, MW), at(d20, P), d20.week.entries.filter(e => e.taskId === P.id && e.oneTime).length].join('|');
      // Re-plan keeps done, Not this week and scheduled one-time tasks
      const d6 = data(); d6.tasks = [T('A', { minutes: 20 }), T('B', { minutes: 20 }), T('C', { minutes: 20 }), makeTask({ groupId: other.id, repeats: false, name: 'Pack' })];
      d6.week = makeWeekPlan(d6, '2026-12-14');
      const [ea, eb] = d6.week.entries; ea.done = true; eb.skipped = true;
      d6.week.entries.push(newEntry({ taskId: d6.tasks[3].id, day: 6, oneTime: true }));
      const w6 = replanWeek(d6, d6.week, '2026-12-16');
      out.replan = { done: w6.entries.some(e => e.id === ea.id && e.done), skipped: w6.entries.filter(e => e.taskId === eb.taskId).every(e => e.skipped), oneTime: w6.entries.some(e => e.oneTime && e.day === 6), noDupes: new Set(w6.entries.map(e => e.taskId + e.partId)).size === w6.entries.length };
      out.text = [0, 10, 45, 60, 85, 100, 240].map(plannedText);
      return out;
    });
    ok(JSON.stringify(r.ws) === JSON.stringify(['2026-12-14', 2, '2026-12-14', 6, '2026-12-14']), `weeks run Monday to Sunday (${r.ws})`);
    ok(r.rank[0] === 1 && r.rank[1] === 1 && r.rank[2] === 0.5, `rank: a week since a weekly task is 1, never done is 1 (${r.rank})`);
    ok(JSON.stringify(r.names1) === JSON.stringify(['Weekly', 'Winter']), `plan skips too-fresh, out-of-season, paused, Every day and one-time tasks (${r.names1})`);
    ok(r.b0 === 120 && r.b1 === 98 && r.b2 === 113, `time budget: 2 hours to start; learned from finished minutes, unused weeks count as 2 hours, an all-done week counts its budget (${r.b0}/${r.b1}/${r.b2})`);
    ok(r.b3 === 108, `a week started on Thursday counts as a full week (${r.b3})`);
    ok(r.busy === 72 && r.light === 168, `Busy week and Light week scale the budget (${r.busy}/${r.light})`);
    ok(r.fill.n === 9 && r.fill.oldestFirst && Math.max(...r.fill.load) - Math.min(...r.fill.load) <= 1, `budget fills most-due first, up to half again for ones that waited a week (S217), and spreads evenly (${JSON.stringify(r.fill)})`);
    ok(r.d14.tueThu === '1,3' && r.d14.fortnight === '3' && r.d14.early === '' && r.d14.monthly === '', `D14: set days land on each picked day every week; an interval lands on its exact date, not when done just before (${JSON.stringify(r.d14)})`);
    ok(r.d14Dates === '2026-11-30,2026-12-31,2027-01-31,2027-02-28,2027-03-31', `a monthly interval on the 31st falls on the last day of shorter months (${r.d14Dates})`);
    ok(r.d14Old === 'interval:2026-12-18,pinned:', `an older every-2-weeks set-day task becomes an interval from its next turn; a weekly one stays (${r.d14Old})`);
    ok(r.d14Text === 'Tue, Thu|Every 2 weeks from Dec 3|Mon–Sat|Mondays', `schedule text (${r.d14Text})`);
    ok(JSON.stringify(r.pinned) === '[5]' && r.pastPinned === 0, `a set-day task goes on its day; a set day already past is skipped`);
    ok(JSON.stringify(r.steps) === JSON.stringify(['Split: A 10', 'Split: B 20']), `steps plan on their own, an untimed step gets the rest of the time (${r.steps})`);
    ok(JSON.stringify(r.twoDaily) === '[2,4]', `an every-2-days task comes up more than once (${r.twoDaily})`);
    ok(r.startDay[0] === 2 && r.startDay[1], 'a week first planned on Wednesday only fills Wednesday on');
    ok(r.moved[0] === false && r.moved[1] === '0,0', `a missed Roughly task stays on its day (D20) (${r.moved})`);
    ok(r.d20 === '0|2|2|2', `D20: Set days and one-time tasks move to today, Roughly stays put, a Set days twin on today merges (${r.d20})`);
    ok(r.d20Stable === false, 'D20: nothing more to move later the same day');
    ok(r.d20Replan.split(',').length === 2 && r.d20Replan.startsWith('0,'), `D20: Re-plan can pick a missed Roughly task again (${r.d20Replan})`);
    ok(r.d20Next === '0|0,2|0|1', `D20: missed carry-over tasks come into the new week on today, merged with its own plan (${r.d20Next})`);
    ok(r.sameWeek === false, 'nothing changes later the same day');
    ok(r.newWeek[0] === '2026-12-21' && r.newWeek[1].includes('"weekStart":"2026-12-14"') && r.newWeek[1].includes('"allDone":false') && r.newWeek[2] === 2, `a new week is planned and the old one remembered (${r.newWeek})`);
    ok(r.replan.done && r.replan.skipped && r.replan.oneTime && r.replan.noDupes, `Re-plan keeps done, Not this week and scheduled tasks (${JSON.stringify(r.replan)})`);
    ok(JSON.stringify(r.text) === JSON.stringify(['Nothing planned', 'About 10 minutes planned', 'About 45 minutes planned', 'About 1 hour planned', 'About 1½ hours planned', 'About 1½ hours planned', 'About 4 hours planned']), `planned wording (${r.text})`);
    await p.context().close();
  }

  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));   // a Wednesday
    await p.goto(`${base}/${page}`);
    await p.evaluate(() => noteBackup({ asked: '2026-12-16' }));   // the backup reminder (S227) stays away on the later days
    const top = () => p.locator('.form-dialog').last();
    const week = () => p.evaluate(() => appData.week);
    const lineOf = name => p.locator(`.plan-task:has(.plan-task-title:text-is("${name}"))`);
    ok(await p.isVisible('.welcome-card') && await p.evaluate(() => appData.week === null), `${T}: no plan before there are tasks`);
    await p.click('#bottomNav [data-view=week]');
    ok(await p.isVisible('.welcome-card'), `${T}: This Week shows the first-run card too`);
    await p.click('[data-action=starter]');
    await p.click('#bottomNav [data-view=week]');
    const w = await week();
    ok(w && w.weekStart === '2026-12-14' && w.startDay === 2 && w.entries.length > 0 && w.entries.every(e => e.day >= 2), `${T}: the week is planned on first open, from today on`);
    ok(await p.locator('.day-card').count() === 7 && await p.locator('.day-card.today-card').getAttribute('data-day') === '2' && await p.locator('.day-card.past-day').count() === 2, `${T}: 7 day cards, today outlined, Monday and Tuesday slim`);
    ok(await p.evaluate(() => !appData.week.entries.some(e => appData.tasks.find(t => t.id === e.taskId).kind === 'always')), `${T}: Every day tasks are not on the cards`);
    ok(await p.textContent('.week-planned') === plannedLabel(await p.evaluate(() => plannedMinutes(appData))), `${T}: planned line shows (${await p.textContent('.week-planned')})`);
    ok(await p.evaluate(() => undoStack.length) === 1, `${T}: planning the week adds no Undo step`);
    await p.screenshot({ path: `${shots}/${T}-o4-week-360.png`, fullPage: true });
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${T}: no sideways scroll`);

    // Done, Undo, Not done
    const first = await p.evaluate(() => { const e = dayEntries(appData, 2)[0]; return { id: e.id, name: entryName(appData, e), taskId: e.taskId }; });
    await lineOf(first.name).locator('.plan-task-toggle').click();
    ok((await lineOf(first.name).locator('.task-action span').allTextContents()).join('|') === 'Edit task|Start timer|Done|Not this week|Reschedule', `${T}: a task opens to Edit task, Start timer, Done, Not this week, Reschedule (S182)`);
    await lineOf(first.name).locator('[data-action=edit-entry]').click(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 1 && await p.locator('.form-dialog [data-field=name]').inputValue() === await p.evaluate(id => appData.tasks.find(t => t.id === id).name, first.taskId), `${T}: Edit task opens that task's editor`);
    await p.locator('.form-dialog [aria-label=Cancel]').click(); await p.waitForTimeout(80);
    ok(await p.locator('.day-cards .done-check').count() === 0, `${T}: This Week has no tick boxes`);
    await lineOf(first.name).locator('[data-action=done]').click();
    const t1 = await p.evaluate(id => appData.tasks.find(t => t.id === id), first.taskId);
    ok(await lineOf(first.name).count() === 0 && (await p.locator('.day-card[data-day="2"] .day-done-head').innerText()).replace(/\s+/g, ' ').trim() === 'Completed 1', `${T}: a done task moves under a closed Completed line on its day (S170)`);
    await p.click('.day-card .day-done-head');
    ok(t1.lastDone === '2026-12-16' && await p.evaluate(() => appData.doneLog.length) === 1 && await lineOf(first.name).locator('.plan-task-check').count() === 1, `${T}: Done sets last done to today, logs it and shows a check`);
    ok(!(await lineOf(first.name).locator('.task-actions').count()), `${T}: the menu closes after Done`);
    await p.click('#undo');
    ok(await p.evaluate(id => appData.tasks.find(t => t.id === id).lastDone, first.taskId) === null && await p.evaluate(() => appData.doneLog.length) === 0, `${T}: Undo takes the done back`);
    await p.click('#redo');
    await lineOf(first.name).locator('.plan-task-toggle').click();
    ok((await lineOf(first.name).locator('.task-action span').allTextContents()).join() === 'Edit task,Not done', `${T}: a done task offers Not done and Edit task`);
    await lineOf(first.name).locator('[data-action=not-done]').click();
    ok(await p.evaluate(id => appData.tasks.find(t => t.id === id).lastDone, first.taskId) === null && !(await p.evaluate(id => appData.week.entries.find(e => e.id === id).done, first.id)), `${T}: Not done restores the earlier last-done date`);
    await lineOf(first.name).locator('.plan-task-toggle').click(); await lineOf(first.name).locator('[data-action=done]').click();

    // Move, with Back and X
    const second = await p.evaluate(() => { const e = appData.week.entries.find(x => !x.done && x.day < 6); return { id: e.id, name: entryName(appData, e), day: e.day }; });
    await lineOf(second.name).locator('.plan-task-toggle').click(); await lineOf(second.name).locator('[data-action=move]').click();
    ok((await top().locator('.choice-option span').allTextContents()).join('|') === 'Today (Wednesday, Dec 16)|Thursday, Dec 17|Friday, Dec 18|Saturday, Dec 19|Sunday, Dec 20|Monday, Dec 21|Tuesday, Dec 22|Pick a date', `${T}: Move offers the next seven days and Pick a date`);
    await top().locator('.choice-option:has(span:text-is("Sunday, Dec 20"))').isVisible(); await p.goBack(); await p.waitForTimeout(50);
    ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(id => appData.week.entries.find(e => e.id === id).day, second.id) === second.day, `${T}: Back closes Move without moving`);
    await lineOf(second.name).locator('[data-action=move]').click();
    await top().locator('.choice-option:has(span:text-is("Sunday, Dec 20"))').click(); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(120);
    ok(await p.evaluate(id => appData.week.entries.find(e => e.id === id).day, second.id) === 6 && await p.locator(`.day-card[data-day="6"] .plan-task-title:text-is("${second.name}")`).count() === 1, `${T}: Move puts it on Sunday's card`);
    await p.click('#undo'); ok(await p.evaluate(id => appData.week.entries.find(e => e.id === id).day, second.id) === second.day, `${T}: Undo moves it back`);

    // Not this week
    const before = await p.evaluate(() => plannedMinutes(appData));
    await lineOf(second.name).locator('.plan-task-toggle').click(); await lineOf(second.name).locator('[data-action=skip]').click(); await removeIt(p);
    ok(await lineOf(second.name).count() === 0 && await p.evaluate(() => plannedMinutes(appData)) < before && await p.locator('.undo-toast').count() === 0, `${T}: Not this week takes it off the cards, with Undo`);
    await p.click('[data-action=replan]');
    ok(await p.evaluate(id => appData.week.entries.find(e => e.id === id)?.skipped, second.id) === true && await p.evaluate(id => appData.week.entries.find(e => e.id === id)?.done, first.id) === true && await p.locator('.undo-toast').count() === 0, `${T}: Re-plan keeps done and Not this week`);
    await p.click('#undo');

    // Busy and Light
    const usual = (await week()).budget;
    await p.click('[data-nudge=busy]');
    ok((await week()).nudge === 'busy' && (await week()).budget === Math.round(usual * 0.6) && await p.getAttribute('[data-nudge=busy]', 'aria-pressed') === 'true', `${T}: Busy week lowers the budget and re-plans`);
    ok(await p.evaluate(id => appData.week.entries.find(e => e.id === id)?.done, first.id) === true, `${T}: done tasks stay through Busy week`);
    await p.click('[data-nudge=light]'); ok((await week()).nudge === 'light' && (await week()).budget === Math.round(usual * 1.4), `${T}: Light week raises it`);
    await p.click('[data-nudge=light]'); ok((await week()).nudge === null && (await week()).budget === usual, `${T}: tapping it again goes back to a usual week`);
    await p.click('[data-nudge=busy]'); await p.screenshot({ path: `${shots}/${T}-o4-week-busy-360.png` }); await p.click('#undo');

    // Today: Every day tasks and today's card
    await p.click('#bottomNav [data-view=today]');
    const dayLine = name => p.locator(`.days-task:has(.days-task-name:text-is("${name}"))`);
    const daily = await p.locator('.days-card[data-day="2"] .days-daily .days-task, .days-card[data-day="2"] .days-meal .days-task').count();
    ok(daily === 3 && (await p.locator('.days-open .days-name').allTextContents()).join() === 'Today' && await p.locator('.coming-square').count() === 6, `${T}: Today shows today's card, 3 Every day tasks and a square for each of the next six days (${daily})`);
    ok(await p.textContent('.days-open .days-chip') === 'Wed16', `${T}: the Today card has a Wednesday chip`);
    const todayPlanned = await p.locator('.days-card[data-day="2"] .days-planned .days-task.planned').count();
    ok(await p.locator('.days-tab').count() === 0 && (await p.locator('.days-card[data-day="2"] .days-group-label').allTextContents()).join('|') === 'Meal prep|Daily tasks|Planned tasks', `${T}: small Meal prep / Daily tasks / Planned tasks headings, no label column`);
    ok(await p.evaluate(() => [...document.querySelectorAll('.days-group, .days-task')].every(el => getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)')), `${T}: no colour behind task rows or groups`);
    ok(todayPlanned === await p.evaluate(() => dayEntries(appData, 2).length), `${T}: Today's Planned row matches the week (${todayPlanned})`);
    await p.click('.coming-square >> nth=1'); ok((await p.locator('.days-open .days-name').allTextContents()).join() === 'Today,Friday, Dec 18', `${T}: a later day opens below the squares`);
    await p.click('.coming-square >> nth=1');
    await dayLine('Dinner prep').locator('.done-check').check();
    ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Dinner prep').lastDone) === '2026-12-16' && await p.evaluate(() => appData.doneLog.some(l => l.everyDay)), `${T}: an Every day task can be marked done (logged as Every day)`);
    await p.screenshot({ path: `${shots}/${T}-o4-today-360.png`, fullPage: true });
    await dayLine('Dinner prep').locator('.done-check').uncheck();
    ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Dinner prep').lastDone) === null, `${T}: Not done on an Every day task`);
    await dayLine('Dinner prep').locator('.done-check').check();
    ok(await dayLine('Dinner prep').locator('.done-check').isChecked(), `${T}: it shows ticked`);
    await dayLine('Laundry load').locator('.days-task-name').click();
    ok(await dayLine('Laundry load').locator('.done-check').isChecked() && await p.evaluate(() => appData.tasks.find(t => t.name === 'Laundry load').lastDone) === '2026-12-16', `${T}: tapping the name ticks the task`);
    await dayLine('Laundry load').locator('.days-task-min').click();
    ok(!(await dayLine('Laundry load').locator('.done-check').isChecked()), `${T}: tapping the minutes unticks it again`);
    // Done to the bottom (setting) and Hide checked
    const order = () => p.locator('.days-card[data-day="2"] .days-meal .days-task-name').allTextContents();
    const last = () => p.locator('.days-card[data-day="2"] .days-group').last().locator('.days-task-name').allTextContents();
    ok((await order())[0] === 'Dinner prep', `${T}: done stays in place by default`);
    await p.click('#settings'); await p.click('[data-settings-group=today] summary'); await p.click('#doneToBottom'); await p.click('#settingsDone');
    const doneNames = await p.evaluate(() => [...everyDayTasks(appData, '2026-12-16').filter(t => t.lastDone === '2026-12-16').map(t => t.name), ...dayEntries(appData, 2).filter(e => e.done).map(e => entryName(appData, e))]);
    ok(await p.evaluate(() => appData.settings.doneToBottom) === true && !(await order()).includes('Dinner prep') && await p.locator('.days-card[data-day="2"] .days-group').last().getAttribute('class') === 'days-group days-done' && JSON.stringify(await last()) === JSON.stringify(doneNames) && await p.locator('.days-card[data-day="2"] .days-done .days-group-label').textContent() === 'Completed tasks', `${T}: the setting moves all done tasks into one Completed group at the very bottom (${await last()})`);
    await p.click('[data-action=show-done]');
    ok(await p.locator('.days-done').count() === 0 && await p.isChecked('[data-action=show-done]'), `${T}: Hide checked hides done tasks`);
    await p.reload(); ok(await p.locator('.days-done').count() === 0, `${T}: hidden stays hidden after reopening`);
    await p.click('[data-action=show-done]'); ok((await last()).includes('Dinner prep'), `${T}: switched off, it shows them again`);
    await p.screenshot({ path: `${shots}/${T}-o4-today-completed-360.png`, fullPage: true });
    await p.click('#settings'); if (!(await p.isVisible('#doneToBottom'))) await p.click('[data-settings-group=today] summary'); await p.click('#doneToBottom'); await p.click('#settingsDone');
    ok(!(await p.evaluate(() => appData.settings.doneToBottom)) && (await order())[0] === 'Dinner prep', `${T}: turning the setting off puts done tasks back in place`);
    await p.click('#undo'); ok(await p.evaluate(() => appData.settings.doneToBottom) === true, `${T}: Undo reaches the setting`); await p.click('#redo');
    // Tick box level with the first line of a wrapped name
    const align = await p.evaluate(() => { const row = [...document.querySelectorAll('.days-task')].find(r => r.querySelector('.days-task-name').getBoundingClientRect().height > 30);
      if (!row) return null; const box = row.querySelector('.done-check').getBoundingClientRect(), name = row.querySelector('.days-task-name').getBoundingClientRect(); return Math.round(box.top - name.top); });
    ok(align !== null && align >= 2 && align <= 8, `${T}: on a wrapped name the tick box sits by the first line (${align}px below its top)`);
    // Reschedule from Today
    const tName = await p.evaluate(() => { const e = dayEntries(appData, 3)[0]; return e && entryName(appData, e); });
    if (tName) { await p.click('.coming-square >> nth=0'); await dayLine(tName).locator('[data-action=toggle-line]').click(); await p.click('.days-task-actions [data-action=move]');
      ok(await top().locator('.form-dialog-title').textContent() === 'Reschedule to', `${T}: Reschedule opens from Today`); await top().locator('[aria-label=Cancel]').click(); }

    // Schedule a one-time task
    await p.click('#bottomNav [data-view=tasks]');
    await p.click('[data-bucket=once] [data-action=toggle-group]'); await p.click('[data-bucket=once] .task-toggle');
    ok(await p.isVisible('[data-bucket=once] [data-action=schedule]') && !(await p.isVisible('.bucket-card:not([data-bucket=once]) [data-action=schedule]')), `${T}: Schedule shows for one-time tasks only`);
    await p.click('[data-bucket=once] [data-action=schedule]');
    await top().locator('.choice-option:has(span:text-is("Saturday, Dec 19"))').click(); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => appData.week.entries.filter(e => e.oneTime && e.day === 5).length) === 1 && await p.locator('.undo-toast').count() === 0, `${T}: Schedule puts the trip packing on Saturday`);
    await p.click('[data-bucket=once] [data-action=schedule]');
    await top().locator('.choice-option:has(span:text-is("Friday, Dec 18"))').click(); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => appData.week.entries.filter(e => e.oneTime).map(e => e.day).join()) === '4', `${T}: scheduling again moves it instead of adding a second`);
    await p.click('#bottomNav [data-view=week]');
    ok(await p.locator('.day-card[data-day="4"] .plan-task-title:text-is("Pack for a trip")').count() === 1, `${T}: it shows on Friday's card`);
    // Long names wrap
    await p.evaluate(n => commitChange('Rename', d => { const e = d.week.entries.find(x => x.day === 4 && !x.oneTime) || d.week.entries[0]; touch(Object.assign(d.tasks.find(t => t.id === e.taskId), { name: n })); }), LONG);
    await p.screenshot({ path: `${shots}/${T}-o4-week-long-360.png`, fullPage: true });
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${T}: a long task name wraps without sideways scroll`);
    // Pausing a task takes it off the cards
    const pausedId = await p.evaluate(() => appData.week.entries.find(e => !e.done && !e.oneTime && !e.skipped).taskId);
    await p.evaluate(id => setTaskPaused(id, true), pausedId);
    ok(await p.evaluate(id => [0,1,2,3,4,5,6].every(d => !dayEntries(appData, d).some(e => e.taskId === id)), pausedId), `${T}: a paused task leaves the cards`);
    await p.click('#undo');

    // The next day: undone tasks from Wednesday move to Thursday; done stays on Wednesday
    const wedUndone = await p.evaluate(() => appData.week.entries.filter(e => e.day === 2 && !e.done && !e.skipped).map(e => e.id));
    await p.clock.setFixedTime(new Date('2026-12-17T09:00:00')); await p.reload();
    await p.click('#bottomNav [data-view=week]');
    ok(await p.evaluate(ids => ids.every(id => appData.week.entries.find(e => e.id === id).day === 3), wedUndone) && await p.evaluate(id => appData.week.entries.find(e => e.id === id).day, first.id) === 2, `${T}: next day, undone tasks move to today and done ones stay (${wedUndone.length} moved)`);
    ok(await p.locator('.day-card[data-day="2"].past-day .past-day-line').textContent().then(t => t.startsWith(`1 of ${1 + wedUndone.length} task`)), `${T}: Wednesday's slim row shows how many were done`);
    ok(await p.locator('.day-card.today-card').getAttribute('data-day') === '3', `${T}: Thursday is outlined now`);
    // Next Monday: a new week
    await p.clock.setFixedTime(new Date('2026-12-21T08:00:00')); await p.reload();
    const nw = await week();
    ok(nw.weekStart === '2026-12-21' && nw.startDay === 0 && await p.evaluate(() => appData.weekHistory.length) === 1 && nw.entries.every(e => !e.done), `${T}: a new week is planned on Monday and last week is remembered`);
    await p.click('#bottomNav [data-view=week]'); await p.screenshot({ path: `${shots}/${T}-o4-new-week-360.png`, fullPage: true });
    // Survives reload and a backup round trip
    const snapshot = await p.evaluate(() => JSON.stringify(appData));
    await p.reload(); ok(await p.evaluate(() => JSON.stringify(appData)) === snapshot, `${T}: the week survives reload`);
    ok(await p.evaluate(() => JSON.stringify(readBackupText(JSON.stringify(makeBackup()))) === JSON.stringify(appData)), `${T}: backup round trip keeps the week and done history`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

function plannedLabel(minutes) {
  if (!minutes) return 'Nothing planned';
  if (minutes < 55) return `About ${Math.max(5, Math.round(minutes / 5) * 5)} minutes planned`;
  const halves = Math.round(minutes / 30) / 2, whole = Math.floor(halves);
  return `About ${halves % 1 ? `${whole || ''}½` : whole} hour${halves > 1 ? 's' : ''} planned`;
}
