/* A task that comes up once another one was done a number of times (S338, her ask 2026-12-31: bathroom cleaner after 10 cleanings):
   task.after, `afterUses`, `afterDue`, `settleCounts` in js/plan.js, After another task in the task window. Counting steps, unticking,
   also on a past day, starting over, the week it is reached in and the next, Undo, deleting the counted task, backups, the window's looks.
   Run from the repo root: node tests/aftercount_check.js */
const { chromium } = require('playwright');
const { pickSched, pickField, schedOf } = require('./task_form.js');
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
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errors = []; p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(new Date('2026-12-28T10:00:00')); await p.goto(`${base}/${page}`);   // a Monday
    const day = async d => { await p.clock.setFixedTime(new Date(`${d}T10:00:00`)); await p.evaluate(() => { saveQuietly(x => { ensureWeek(x, todayString()); }); }); };
    const top = () => p.locator('.form-dialog').last(), f = k => top().locator(`[data-field=${k}]`), wait = (n = 150) => p.waitForTimeout(n), save = async () => { await top().locator('[data-dialog-act=save]').click(); await wait(200); };
    const cleaner = () => p.evaluate(() => { const t = appData.tasks.find(t => t.name.startsWith('Make bathroom')); return t && { ...t, count: afterOf(t) && afterCount(appData, t), text: taskSummary(t), lines: appData.week.entries.filter(e => e.taskId === t.id).map(e => ({ on: addDays(appData.week.weekStart, e.day), done: e.done, skipped: e.skipped })) }; });
    const open = c => c.lines.filter(l => !l.done && !l.skipped);
    let clockTick = 0; const clean = async (partId = null, date = null) => { clockTick += 1000; const now = await p.evaluate(() => todayString()); await p.clock.setFixedTime(new Date(new Date(`${now}T10:00:00`).getTime() + clockTick)); await p.evaluate(([partId, date]) => commitChange('Clean', d => { markDone(d, 'bath', partId, false, date || todayString()); }), [partId, date]); };
    const unclean = () => p.evaluate(() => commitChange('Unclean', d => { markUndone(d, d.doneLog.filter(l => l.taskId === 'bath').at(-1).id); }));
    await p.evaluate(() => commitChange('Seed', d => { d.settings.setupDone = true; d.tasks.push(makeTask({ id: 'bath', name: 'Clean bathrooms', minutes: 40, parts: [{ id: 'up', name: 'Upstairs' }, { id: 'down', name: 'Downstairs' }] }), makeTask({ id: 'dish', name: 'Run the dishwasher and put everything away after dinner', kind: 'always' }), makeTask({ id: 'dust', name: 'Dust', lastDone: '2026-12-27' })); ensureWeek(d, todayString()); }));
    // Made in the window
    await p.evaluate(() => openTaskDialog()); await wait(); await f('name').fill('Make bathroom cleaner'); await f('minutes').fill('5'); await pickSched(p, 'after');
    ok(!(await f('every').isVisible()) && await f('after-task').isVisible() && !(await f('after-each').isVisible()) && await f('full-week').getAttribute('data-value') === 'must', `${N}: After another task shows its own fields, and starts as Must do`);
    await save(); ok(await p.locator('.form-dialog').count() === 1 && (await top().innerText()).includes('Pick the task to count'), `${N}: no task picked: it asks`);
    await pickField(p, 'after-task', 'bath'); ok(await f('after-each').isVisible() && await f('after-each').isChecked(), `${N}: a task with steps offers to count each step`);
    ok((await top().innerText()).includes('After Clean bathrooms is done 10 times, any day'), `${N}: the sentence`);
    await top().locator('[data-field=sched]').evaluate(e => e.closest('.field').scrollIntoView({ block: 'start' })); await wait(); await p.screenshot({ path: `${shots}/after-${N}-window.png` });
    await f('after-had').fill('7'); await save();
    let c = await cleaner(); ok(c && c.count === 7 && c.after.times === 10 && c.mustDo && !c.lines.length && c.text.includes('After Clean bathrooms is done 10 times · 7 so far · 5 min'), `${N}: saved partway at 7, not planned yet: ${c?.text}`);
    ok(c.every === 1 && c.unit === 'month', `${N}: its rhythm is guessed from the other task (${c.every} ${c.unit})`);
    // Untouched saving, and the number again
    const was = JSON.stringify(c.after); await p.evaluate(id => openTaskDialog(findTask(id)), c.id); await wait(); ok(await schedOf(p) === 'after' && await f('after-had').inputValue() === '7', `${N}: opens as it was set`); await save(); ok(JSON.stringify((await cleaner()).after) === was, `${N}: saved untouched, nothing changes`);
    // Each step is one time
    await clean('up'); ok((await cleaner()).count === 8, `${N}: one bathroom, one more`); await clean('down'); c = await cleaner(); ok(c.count === 9 && !c.lines.length, `${N}: the other, another one`);
    await day('2026-12-30'); await clean('up'); c = await cleaner(); ok(c.count === 10 && open(c).length === 1 && open(c)[0].on >= '2026-12-30', `${N}: the tenth puts it on this week (${JSON.stringify(c.lines)})`);
    await p.evaluate(() => undoChange()); c = await cleaner(); ok(c.count === 9 && !c.lines.length, `${N}: Undo takes both back`); await p.evaluate(() => redoChange()); ok(open(await cleaner()).length === 1, `${N}: Redo`);
    await unclean(); c = await cleaner(); ok(c.count === 9 && !c.lines.length, `${N}: unticked, it goes off the week`);
    await clean('up', '2026-12-29'); c = await cleaner(); ok(c.count === 10 && open(c).length === 1, `${N}: ticked on a past day counts too`); await p.evaluate(() => { showView('week'); }); await wait(200); await p.screenshot({ path: `${shots}/after-${N}-week.png`, fullPage: true });
    // Missed, it stays until done; into the next week as well
    await day('2027-01-05'); c = await cleaner(); ok(open(c).length === 1 && open(c)[0].on === '2027-01-05', `${N}: missed, it waits on today in the new week`);
    // Done: the count starts over
    await p.evaluate(id => commitChange('Made', d => { const e = d.week.entries.find(e => e.taskId === id && !e.done); e.doneLogId = markDone(d, id, null, false, todayString()); e.done = true; e.doneDate = todayString(); touch(e); }), c.id);
    c = await cleaner(); ok(c.count === 0 && !open(c).length, `${N}: done, the count starts over`); await clean('down'); ok((await cleaner()).count === 1, `${N}: cleaned later that day counts for the new batch`);
    // Reached again in the same week
    for (const d of ['2027-01-06', '2027-01-07', '2027-01-08']) { await day(d); await clean('up'); await clean('down'); } ok((await cleaner()).count === 7, `${N}: seven`);
    await p.evaluate(id => commitChange('Five', d => { d.tasks.find(t => t.id === id).after.times = 7; }), c.id); c = await cleaner(); ok(open(c).length === 1, `${N}: reached twice in one week, planned twice`);
    await p.evaluate(id => { const e = appData.week.entries.find(e => e.taskId === id && !e.done); commitChange('Not this week', d => { leaveOut(d, e.id, todayString()); }); }, c.id); await clean('up', '2027-01-08'); ok(!open(await cleaner()).length, `${N}: Not this week stays`);
    await day('2027-01-12'); ok(open(await cleaner()).length === 1, `${N}: and it is back next week`);
    // Whole task instead of each step
    const whole = await p.evaluate(id => { const d = clone(appData), t = d.tasks.find(t => t.id === id); t.after.each = false; d.doneLog = d.doneLog.filter(l => !(l.taskId === 'bath' && l.partId === 'down' && l.date === '2027-01-08')); return afterCount(d, t); }, c.id); ok(whole === 3, `${N}: counted as a whole, as often as its least done step (${whole})`);
    const once = await p.evaluate(id => { const d = clone(appData), t = d.tasks.find(t => t.id === id); d.doneLog = d.doneLog.filter(l => l.taskId !== 'bath'); markDone(d, 'bath', null, false, todayString()); return afterCount(d, t); }, c.id); ok(once === 2, `${N}: ticked as a whole, both steps count (${once})`);
    // Full days: no room still says so, unless it is a Must do; next week's preview; a backup
    ok(await p.evaluate(() => { const d = normalizeData(clone(appData)); validateData(d); return JSON.stringify(d.tasks) === JSON.stringify(appData.tasks); }), `${N}: a backup keeps it`);
    const slip = await p.evaluate(id => { const d = clone(appData), t = d.tasks.find(t => t.id === id); setFullWeek(t, ''); t.after = { ...t.after, had: 6, times: 7, since: Date.now() - 1 }; d.week.entries = d.week.entries.filter(e => e.taskId !== id); delete d.week.counted; d.week.unfit = [];
      d.settings.dayTimes = { on: true, minutes: Array(7).fill(10) }; for (let k = 0; k < 7; k++) { d.tasks.push(makeTask({ id: `fill${k}`, name: 'Fill', minutes: 10 })); d.week.entries.push(newEntry({ taskId: `fill${k}`, day: k, picked: true })); } t.lastDone = null; markDone(d, 'bath', 'up', false, todayString()); const c1 = afterCount(d, t); settleCounts(d, todayString()); const lines = d.week.entries.filter(e => e.taskId === id && !e.done).length; return { c1, lines, left: leftOver(d).some(c => c.task.id === id) }; }, c.id);
    ok(slip.c1 === 7 && !slip.lines && slip.left, `${N}: set to Can slip with no room left, it is under Didn't fit this week ${JSON.stringify(slip)}`);
    // The daily task counts by day; two tasks can't count each other
    await p.evaluate(id => commitChange('Loop', d => { d.tasks.push(makeTask({ id: 'pods', name: 'Order pods', after: { taskId: 'dish', times: 3, each: true, had: 0, since: Date.now() - 1 } })); }), c.id);
    await p.evaluate(() => commitChange('D', d => { markDone(d, 'dish', null, true, todayString()); markDone(d, 'dish', null, true, addDays(todayString(), -1)); })); ok(await p.evaluate(() => afterCount(appData, findTask('pods')) === 2 && !appData.week.entries.some(e => e.taskId === 'pods')), `${N}: a daily task counts once a day`);
    await p.evaluate(() => openTaskDialog(findTask('dish'))); await wait(); await pickSched(p, 'after'); await f('after-task').click(); await wait(); const names = await top().locator('.choice-option').allInnerTexts(); ok(!names.includes('Order pods') && names.includes('Make bathroom cleaner'), `${N}: a task that counts this one isn't offered`); await p.goBack(); await wait(); await p.goBack(); await wait();
    // Changing kind takes the count off; from About every to it
    await p.evaluate(() => openTaskDialog(findTask('pods'))); await wait(); await pickSched(p, 'turn'); await save(); ok(await p.evaluate(() => !findTask('pods').after && scheduleText(findTask('pods')) === 'About every week'), `${N}: back to About every`);
    await p.evaluate(() => openTaskDialog(findTask('dust'))); await wait(); await pickSched(p, 'after'); await pickField(p, 'after-task', 'dish'); await f('after-times').fill('0'); await save(); ok((await top().innerText()).includes('Times go from 1 to 500'), `${N}: 0 times isn't taken`); await f('after-times').fill('3'); await f('after-had').fill('3'); await save(); ok(await p.evaluate(() => appData.week.entries.some(e => e.taskId === 'dust' && !e.done && !e.skipped)), `${N}: already reached when set, it is planned at once`);
    // On its card, in the lists and the filter
    await p.evaluate(id => { showView('tasks'); setGroupOpen(`bucket:${rhythmBucket(findTask(id))}`, true); openTaskRow = id; renderView(); }, c.id); await wait(); await p.screenshot({ path: `${shots}/after-${N}-card.png` }); ok((await p.locator('.task-row.open .task-summary').innerText()).includes('so far'), `${N}: its card says how far it is`);
    // The counted task deleted: it goes on by itself; Undo brings the count back
    await p.evaluate(() => deleteTask('bath')); c = await cleaner(); ok(!c.after && c.text.startsWith('About every 4 weeks'), `${N}: the counted task deleted, it goes on as ${c.text}`); await p.evaluate(() => undoChange()); ok((await cleaner()).after?.taskId === 'bath', `${N}: Undo`);
    // The done log keeps what is counted
    ok(await p.evaluate(id => { const d = clone(appData), n = afterCount(d, d.tasks.find(t => t.id === id)); for (let i = 0; i < 1200; i++) d.doneLog.push({ id: newId(), taskId: 'x', date: todayString(), changedAt: Date.now() }); trimDoneLog(d); return d.doneLog.length < 1100 && afterCount(d, d.tasks.find(t => t.id === id)) === n; }, c.id), `${N}: a long log keeps the count`);
    // Nothing cut off
    const bad = [];
    for (const size of ['normal', 'large', 'extra']) { await p.evaluate(s => commitChange('Size', d => { d.settings.textSize = s; }), size);
      for (const width of [320, 360, 412]) { await p.setViewportSize({ width, height: 760 }); await p.evaluate(() => openTaskDialog(findTask('dust'))); await wait(100);
        const r = await p.evaluate(() => { const b = [...document.querySelectorAll('.form-dialog-body')].pop(), box = b.getBoundingClientRect(); return b.scrollWidth > b.clientWidth || [...b.querySelectorAll('.field-picker, input, .field-label')].filter(e => e.offsetParent && e.getBoundingClientRect().right > box.right + .5).length > 0; }); if (r) bad.push([size, width]);
        if (size === 'normal' && width === 360) { await top().locator('[data-field=sched]').evaluate(e => e.closest('.field').scrollIntoView({ block: 'start' })); await wait(80); await p.screenshot({ path: `${shots}/after-${N}-long.png` }); } await p.goBack(); await wait(80); } }
    ok(!bad.length, `${N}: fits at every width and text size ${JSON.stringify(bad)}`);
    ok(!errors.length, `${N}: no errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
