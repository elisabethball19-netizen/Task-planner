/* Logic checks for S187: the Steps box on an opened task card (Tasks, and one-time and daily lines on Today and This Week):
   ticking one step by itself, planned or not, taking it back, Undo, and the whole task after its steps. Fixed clock
   (Mon 2026-12-14). Run from the repo root: node tests/stepsbox_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { tickStepRow } = require('./task_form.js');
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
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(5000); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); /* the Links and Steps bars open (S257; closed at first: tests/todayplain_check.js) */ await p.addInitScript(() => addEventListener('DOMContentLoaded', () => { openBoxes.has = () => true; })); await p.goto(`${base}/${page}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; const T = f => d.tasks.push(makeTask({ minutes: 10, ...f }));
        T({ id: 'k', name: 'Kitchen sink', every: 1, unit: 'month', notes: 'Disposal cleaner pods', parts: [{ id: 'a', name: 'Disposal', minutes: 5 }, { id: 'b', name: 'Scrub the whole kitchen sink, the faucet and the drain with baking soda', minutes: 5 }] });
        T({ id: 'g', name: 'Clear out the garage', repeats: false, dueDate: '2026-12-14', parts: [{ id: 'g1', name: 'Shelves', minutes: 20 }, { id: 'g2', name: 'Floor', minutes: 10 }] });
        T({ id: 'z', name: 'Someday closet', repeats: false, parts: [{ id: 'z1', name: 'Left' }, { id: 'z2', name: 'Right' }] });
        T({ id: 'd', name: 'Bedtime', kind: 'always', every: 1, unit: 'day', parts: [{ id: 'd1', name: 'Trash', minutes: 2 }, { id: 'd2', name: 'Lights', minutes: 3 }] });
        T({ id: 's', name: 'No steps' }); }); refreshWeek(); });
    const wait = () => p.waitForTimeout(120), box = () => p.locator('.steps-box, .days-task-open .days-steps-list'), tick = async n => { await tickStepRow(p, box(), n); await wait(); }, isDone = n => box().locator('.step-row').nth(n).evaluate(e => e.classList.contains('done')), doneCount = () => box().locator('.step-row.done').count();
    const last = id => p.evaluate(id => findTask(id).parts.map(x => x.lastDone ? x.lastDone.slice(8) : '-').join(), id);
    const lines = id => p.evaluate(id => appData.week.entries.filter(e => e.taskId === id).map(e => (e.partId || 'all') + (e.done ? '+' : '')).sort().join(), id);
    const logs = id => p.evaluate(id => appData.doneLog.filter(l => l.taskId === id).map(l => `${l.partId || 'all'}:${l.minutes}`).join(), id);
    const all = () => p.evaluate(() => JSON.stringify([appData.tasks, appData.week, appData.doneLog]));
    const lib = id => p.evaluate(id => { showView('tasks'); document.querySelector('[data-tab=groups]')?.click(); setGroupOpen(`bucket:${rhythmBucket(findTask(id))}`, true); openTaskRow = id; renderView(); }, id);
    const on = kind => p.evaluate(k => { showView('today'); openEntry = k; renderView(); }, kind), line = id => p.evaluate(id => 'e:' + appData.week.entries.find(e => e.taskId === id).id, id);
    // Her case: nothing planned, one step done today
    await p.evaluate(() => { saveQuietly(d => { d.week.entries = d.week.entries.filter(e => e.taskId !== 'k'); }); undoStack = []; }); await lib('k');
    ok(await box().locator('.step-row').count() === 2 && (await box().textContent()).includes('5 min · Not done yet'), `${N}: the steps are on the card`);
    await p.screenshot({ path: `${shots}/${N}-sb-tasks-open-360.png` }); let was = await all();
    await tick(0); ok(await last('k') === '14,-' && await logs('k') === 'a:5' && await lines('k') === '', `${N}: Disposal done by itself, unplanned (${await last('k')} ${await logs('k')})`);
    ok(await isDone(0) && !await isDone(1) && await box().locator('input').count() === 0 && await box().locator('.step-row .plan-task-check').count() === 1 && await box().locator('.step-row-actions [data-action=not-done]').count() === 1 && (await box().textContent()).includes('5 min · Done today'), `${N}: a green check in front and Not done, no boxes (S302); the sink has none`);
    ok(await p.evaluate(() => JSON.stringify(previewNextWeek(appData, todayString()).entries.filter(e => e.taskId === 'k').map(e => e.partId))) === '["b"]', `${N}: only the sink still gets planned`);
    await box().scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${N}-sb-tasks-360.png` });
    await p.evaluate(() => undoChange()); ok(await all() === was, `${N}: Undo`); await p.evaluate(() => redoChange()); ok(await last('k') === '14,-', `${N}: Redo`);
    await p.locator('[data-action=done-today]').click(); await wait(); ok(await logs('k') === 'a:5,b:5', `${N}: Done today marks only what's left (${await logs('k')})`);
    await tick(1); ok(await last('k') === '14,-' && await logs('k') === 'a:5', `${N}: unticking takes one back`); await tick(0); ok(await last('k') === '-,-' && await logs('k') === '', `${N}: and the other`);
    // S188: Done today turns into Not done, no message
    const btn = () => p.locator('.task-row.open .task-action[data-action$="done-today"]', { hasText: /^(Done today|Not done)$/ }), press = async () => { await btn().click(); await wait(); }, toast = () => p.locator('.undo-toast:visible, .app-toast:visible, [class*=toast]:visible').count();
    ok(await btn().textContent() === 'Done today', `${N}: starts as Done today`); await press(); ok(await btn().textContent() === 'Not done' && await toast() === 0 && await last('k') === '14,14', `${N}: then says Not done, no message`); await p.screenshot({ path: `${shots}/${N}-sb-notdone-360.png` });
    await tick(1); ok(await last('k') === '14,-' && await btn().textContent() === 'Done today', `${N}: her fix: whole task done, the sink taken back`); await press(); await press(); ok(await last('k') === '-,-' && await logs('k') === '' && await btn().textContent() === 'Done today', `${N}: Not done brings back Never`);
    await p.evaluate(() => saveQuietly(d => { d.tasks.find(t => t.id === 's').lastDone = '2026-12-05'; })); await lib('s'); const sWas = await lines('s'); await press(); await press(); ok(await p.evaluate(() => findTask('s').lastDone) === '2026-12-05' && await lines('s') === sWas && await logs('s') === '', `${N}: a task without steps gets its date and its line back (${await lines('s')})`);
    await lib('d'); await press(); await press(); ok(await last('d') === '-,-' && await logs('d') === '', `${N}: a daily task`); await lib('g'); const gWas = await lines('g'); await press(); ok(await lines('g') === 'all+', `${N}: a one-time task done`); await press(); ok(await lines('g') === gWas && await last('g') === '-,-', `${N}: and open again`); await lib('k');
    // Planned steps: the step's own line this week is ticked and reopened with it
    await p.evaluate(() => saveQuietly(d => { d.week.entries.push(newEntry({ taskId: 'k', partId: 'a', day: 2 }), newEntry({ taskId: 'k', partId: 'b', day: 3 })); })); await lib('k');
    await tick(0); ok(await lines('k') === 'a+,b', `${N}: its line this week is ticked (${await lines('k')})`); await tick(0); ok(await lines('k') === 'a,b' && await last('k') === '-,-', `${N}: and open again`);
    // A new day: a repeating task's ticks start over
    await tick(0); await p.clock.setFixedTime(new Date('2026-12-15T09:00:00')); await lib('k'); ok(await doneCount() === 0 && /Last done/.test(await box().textContent()), `${N}: next day the box is empty with the date`); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await lib('k'); await tick(0);
    // A one-time task's single line, on Today and This Week
    await on(await line('g')); await p.screenshot({ path: `${shots}/${N}-sb-today-360.png` }); await tick(0); ok(await lines('g') === 'all' && await last('g') === '14,-', `${N}: one step leaves the line open`);
    await tick(1); ok(await lines('g') === 'all+' && await box().count() === 0, `${N}: the last step finishes the line`); ok(await p.evaluate(() => dayResult(appData, 0).minutes) === 30, `${N}: with all its minutes`);
    await on(await line('g')); await tick(0); ok(await lines('g') === 'all' && await last('g') === '-,14', `${N}: unticking a step opens it again (${await lines('g')} ${await last('g')})`);
    await p.evaluate(id => entryDone(id.slice(2)), await line('g')); ok(await lines('g') === 'all+' && await logs('g') === 'g2:10,all:20', `${N}: the line's own tick adds what was left (${await logs('g')})`);
    await p.evaluate(id => entryNotDone(id.slice(2)), await line('g')); ok(await last('g') === '-,14' && await lines('g') === 'all', `${N}: and gives only that back`);
    await p.evaluate(() => { showView('week'); }); await p.evaluate(k => { openEntry = k; renderView(); }, await line('g')); await tick(0); ok(await lines('g') === 'all+', `${N}: from This Week`);
    // Done as a whole, then one step taken back
    await tick(0).catch(() => {}); await p.evaluate(() => { undoStack = []; saveQuietly(d => { for (const p of ['g1', 'g2']) setStepDone(d, 'g', p, false, todayString()); markTaskDoneToday(d, 'g', todayString()); }); });
    ok(await logs('g') === 'all:30', `${N}: done as a whole (${await logs('g')})`); await p.evaluate(() => saveQuietly(d => setStepDone(d, 'g', 'g1', false, todayString()))); ok(await logs('g') === 'g2:10' && await last('g') === '-,14' && await lines('g') === 'all', `${N}: one step taken back, the other stays (${await logs('g')} ${await lines('g')})`);
    // One-time with no date: a step keeps its tick on later days
    await lib('z'); await tick(0); await p.clock.setFixedTime(new Date('2026-12-15T09:00:00')); await lib('z'); ok(await doneCount() === 1, `${N}: a one-time task's step stays ticked`); await p.locator('[data-action=done-today]').click(); await wait(); ok(await last('z') === '14,15' && await p.evaluate(() => taskLastDone(findTask('z'))) === '2026-12-15', `${N}: Done today keeps its date (${await last('z')})`); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00'));
    // Steps done on two days: each day counts its own minutes
    ok(await p.evaluate(() => { const keep = appData; appData = structuredClone(keep); setStepDone(appData, 'g', 'g2', false, '2026-12-14'); setStepDone(appData, 'g', 'g1', false, '2026-12-14'); appData.doneLog = []; setStepDone(appData, 'g', 'g1', true, '2026-12-14'); setStepDone(appData, 'g', 'g2', true, '2026-12-15'); const a = [dayResult(appData, 0).minutes, dayResult(appData, 1).minutes].join(); appData = keep; return a; }) === '20,10', `${N}: steps on two days count on their own day`);
    // A date typed under Last done, with no log
    await p.evaluate(() => { saveQuietly(d => { d.doneLog = []; d.tasks.find(t => t.id === 'k').parts.forEach(x => { x.lastDone = '2026-12-14'; }); }); }); await lib('k'); await tick(1); ok(await last('k') === '14,-', `${N}: a typed date can be unticked`);
    // Every day task on Today
    await on('d:d'); await tick(0); const row = p.locator('.days-task[data-line="d:d"] .done-check'); ok(!await row.isChecked() && await last('d') === '14,-', `${N}: a daily task's step`); await tick(1); ok(await row.isChecked(), `${N}: all steps tick the daily task`);
    await row.click(); await wait(); ok(await last('d') === '-,-' && await logs('d') === '', `${N}: unticking it clears them`); await on('d:d'); await row.click(); await wait(); await on('d:d'); await tick(1); ok(!await row.isChecked() && await last('d') === '14,-', `${N}: ticked whole, one step back`);
    // Not shown: no steps, paused, a step's own line. Hold opens Edit task and ticks nothing.
    ok(await p.evaluate(() => todayStepRows(findTask('s')) === '' && todayStepRows({ ...findTask('k'), paused: true }) === ''), `${N}: none without steps or when paused`);
    await p.evaluate(() => { showView('week'); }); await p.evaluate(() => { openEntry = 'e:' + appData.week.entries.find(e => e.partId === 'b').id; renderView(); }); ok(await box().count() === 1 && await box().locator('[data-action=add-steps]').count() === 1, `${N}: the bar with a + on a step's own line (S262)`);
    await lib('k'); was = await all(); await box().scrollIntoViewIfNeeded(); const r = await box().locator('.step-row').nth(1).boundingBox(); await p.mouse.move(r.x + 60, r.y + 12); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up(); await p.waitForTimeout(250);
    ok((await p.locator('.form-dialog-title').last().textContent().catch(() => '')) === 'Edit step' && await all() === was, `${N}: holding a step edits it and ticks nothing`);
    // S189: a task stays in its place when marked done; the new order comes when the page is opened again
    await p.goBack(); await wait();
    await p.evaluate(() => { saveQuietly(d => { for (const n of ['A', 'B', 'C']) d.tasks.push(makeTask({ id: 'q' + n, name: 'Q ' + n, every: 2, unit: 'week', minutes: 5 })); }); showView('today'); }); await lib('qA');
    const names = sel => p.evaluate(sel => [...document.querySelectorAll(sel)].map(x => x.dataset.taskId).filter(x => /^q/.test(x)).join(), sel);
    const y = () => p.evaluate(() => Math.round(document.querySelector('[data-task-id=qA]').getBoundingClientRect().top)), y0 = await y();
    await press(); ok(await names('.task-row') === 'qA,qB,qC' && await y() === y0, `${N}: done, it stays where it was (${await names('.task-row')})`); await press(); ok(await names('.task-row') === 'qA,qB,qC', `${N}: Not done too`); await press();
    await p.evaluate(() => { showView('today'); showView('tasks'); }); ok(await names('.task-row') === 'qB,qC,qA', `${N}: opened again, it's last`);
    await p.click('[data-tab=all]'); await wait(); const before = await p.evaluate(() => [...document.querySelectorAll('.tl-row')].map(x => x.dataset.taskId).join());
    await p.evaluate(() => { saveQuietly(d => { markTaskDoneToday(d, 'qB', todayString()); }); renderView(); }); ok(await p.evaluate(() => [...document.querySelectorAll('.tl-row')].map(x => x.dataset.taskId).join()) === before, `${N}: All tasks keeps its order too`);
    await p.evaluate(() => { showView('today'); showView('tasks'); }); ok(await p.evaluate(() => [...document.querySelectorAll('.tl-row')].map(x => x.dataset.taskId).join()) !== before, `${N}: until it's opened again`);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth); ok(wide <= 360, `${N}: nothing sticks out at 360px (${wide})`); ok(!errors.length, `${N}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
