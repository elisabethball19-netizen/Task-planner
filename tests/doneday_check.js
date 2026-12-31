/* S348 (her report 2026-12-31): a done task shows and counts only on the day it was done: on Today in both apps with its minutes, under Coming up,
   on This Week's cards and past days (`plannedItems` in js/week.js, `doneOnDate`, `dayResult` in js/plan.js). Fixed clock (Thu 2026-12-31),
   both pages. Run: node tests/doneday_check.js */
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
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000); const wait = (n = 100) => p.waitForTimeout(n);
    await p.clock.setFixedTime(new Date('2026-12-31T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => {
      commitChange('x', d => { d.settings.setupDone = true; d.settings.doneToBottom = true; const add = f => d.tasks.push(makeTask({ kind: 'turn', every: 1, unit: 'week', minutes: 10, lastDone: '2026-12-20', ...f }));
        add({ id: 'early', name: 'Wash towels', minutes: 5 }); add({ id: 'now', name: 'Water the ferns', minutes: 10 }); add({ id: 'miss', name: 'Sweep the porch', minutes: 7 }); add({ id: 'ahead', name: 'Change the sheets', minutes: 20 }); add({ id: 'twice', name: 'Wipe the fridge', minutes: 3 }); add({ id: 'loose', name: 'Clean the oven', minutes: 40 });
        add({ id: 'plan', name: 'Plan the garden', repeats: false, minutes: 15, lastDone: null, parts: [{ id: 'a', name: 'Measure the beds', minutes: 5 }, { id: 'b', name: 'Pick seeds', minutes: 10 }] }); });
      refreshWeek(); saveQuietly(d => { const D = x => dayIndex(x, firstWeekday(d)), line = (taskId, day, done, f = {}) => { const e = newEntry({ taskId, day: D(day), ...f }); if (done) { e.doneLogId = markDone(d, taskId, null, false, done); e.done = true; e.doneDate = done; } d.week.entries.push(e); return e; }; d.week.entries = [];
        line('early', '2026-12-31', '2026-12-29'); line('now', '2026-12-31', '2026-12-31'); line('twice', '2026-12-29', '2026-12-29'); line('ahead', '2027-01-02'); line('plan', '2026-12-31', null, { oneTime: true });
        line('miss', '2026-12-31', null, { missed: ['2026-12-30'] }); });
      undoStack = []; noteBackup({ asked: '2026-12-31' }); showView('today');
    }); await wait();
    const done = q => q.locator('.days-card').first().locator('.days-done .days-task .days-task-name').evaluateAll(l => l.map(x => x.textContent.trim()).sort().join()), head = async q => (await q.locator('.days-card').first().locator('.days-fold[data-fold=done]').innerText()).replace(/\s+/g, ' ').toUpperCase();
    const past = date => p.evaluate(date => { const r = dayResult(appData, daysBetween(appData.week.weekStart, date)); return `${r.done}/${r.total} ${r.minutes} ${r.doneList.map(e => e.taskId).sort().join()}`; }, date), open = q => q.locator('.days-card').first().locator('.days-planned .days-task .days-task-name').evaluateAll(l => l.map(x => x.textContent.trim()).sort().join());
    ok(await done(p) === 'Water the ferns' && await head(p) === 'COMPLETED TASKS (1) · 10 MIN', `${T}: one done Tuesday is not in today's list or total (${await done(p)}; ${await head(p)})`);
    ok(!/towels/.test(await p.locator('.days-card').first().innerText()), `${T}: nor open there`); ok(await past('2026-12-29') === '2/2 8 early,twice', `${T}: it counts on Tuesday (${await past('2026-12-29')})`);
    // ---- done today: a missed one, one planned for Saturday, one with no line, one for the second time, one step
    await p.locator('.days-task', { hasText: 'Sweep the porch' }).locator('.done-check').first().tap(); await wait(); await p.locator('.coming-square[data-date="2027-01-02"]').tap(); await wait(300);
    const sat = p.locator('.days-card[data-date="2027-01-02"]'); await sat.locator('.days-task', { hasText: 'Change the sheets' }).locator('.done-check').tap(); await wait(); ok(!/sheets/.test(await sat.innerText()), `${T}: ticked early it leaves Saturday`);
    await p.evaluate(() => { for (const id of ['loose', 'twice']) commitChange('Done', d => { markDone(d, id, null, false, todayString()); }); }); await wait();
    ok(await done(p) === 'Change the sheets,Clean the oven,Sweep the porch,Water the ferns,Wipe the fridge' && await head(p) === 'COMPLETED TASKS (5) · 80 MIN', `${T}: all that was done today is there (${await done(p)}; ${await head(p)})`); await p.locator('.days-card').first().screenshot({ path: `${shots}/${T}-doneday.png` });
    ok(await past('2026-12-30') === '0/1 0 ', `${T}: the missed one is not counted as done on Wednesday (${await past('2026-12-30')})`); ok(await past('2026-12-29') === '2/2 8 early,twice', `${T}: the one done twice counts on both days`); ok(await past('2026-12-31') === '5/6 80 ahead,loose,miss,now,twice', `${T}: today's count tomorrow is the same (${await past('2026-12-31')})`);
    await p.evaluate(() => commitChange('s', d => setStepDone(d, 'plan', 'a', true, todayString()))); await wait(); ok(!/garden/.test(await done(p)) && /garden/.test(await open(p)), `${T}: a step done of a task still open stays in that task`);
    await p.evaluate(() => commitChange('s', d => setStepDone(d, 'plan', 'b', true, todayString()))); await wait(); ok(/Plan the garden/.test(await done(p)) && await head(p) === 'COMPLETED TASKS (6) · 95 MIN', `${T}: finished, it is there once (${await head(p)})`);
    // ---- This Week, and a name there and back
    await p.locator('.days-done .days-task', { hasText: 'Clean the oven' }).locator('.days-task-name').tap(); await wait(); ok(await p.locator('.today-card .plan-task.open').innerText().then(x => /Clean the oven/.test(x)), `${T}: the name of one without a line opens it on This Week`);
    ok(await p.locator('.today-card .day-done-name').last().innerText().then(x => x.replace(/\s+/g, ' ') === 'Completed (6)'), `${T}: the same number on This Week`); await p.goBack(); await wait();
    // ---- unticking, here and in Smorgas Today
    await p.locator('.days-done .days-task', { hasText: 'Clean the oven' }).locator('.done-check').tap(); await wait(); ok(await head(p) === 'COMPLETED TASKS (5) · 55 MIN' && await p.evaluate(() => findTask('loose').lastDone) === '2026-12-20', `${T}: unticking takes that back`);
    const q = await ctx.newPage(); q.on('pageerror', e => errors.push(e.message)); q.setDefaultTimeout(5000); await q.clock.setFixedTime(new Date('2026-12-31T09:00:00')); await q.goto(`${base}/today/${page}`); await q.waitForTimeout(150);
    ok(await head(q) === 'COMPLETED TASKS (5) · 55 MIN' && await done(q) === await done(p), `${T}: Smorgas Today is the same (${await head(q)})`); await q.locator('.days-done .days-task', { hasText: 'Wipe the fridge' }).locator('.done-check').tap(); await q.waitForTimeout(150); ok(await head(q) === 'COMPLETED TASKS (4) · 52 MIN' && await q.evaluate(() => findTask('twice').lastDone) === '2026-12-29', `${T}: unticking there too, Tuesday's stays`);
    await q.locator('.days-done .days-task', { hasText: 'Change the sheets' }).locator('.done-check').tap(); await q.waitForTimeout(150); ok(await q.evaluate(() => appData.week.entries.some(e => e.taskId === 'ahead' && !e.done && addDays(appData.week.weekStart, e.day) === '2027-01-02')), `${T}: unticked, the early one is back on Saturday`); await q.close();
    await p.evaluate(() => { loadData(); commitChange('Not done', d => pastUndone(d, 'early', null, '2026-12-29', todayString())); showView('today'); }); await wait(); ok(await past('2026-12-29') === '1/1 3 twice' && await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'early' && !e.done && !e.skipped).length) === 1, `${T}: unticked on Tuesday, it comes back once (${await past('2026-12-29')})`);
    // ---- S349: daily tasks in the total and on past days only when they count toward her time
    await p.evaluate(() => { saveQuietly(d => { d.week.entries = d.week.entries.filter(e => e.taskId === 'now' || e.taskId === 'twice'); d.doneLog = d.doneLog.filter(l => l.taskId === 'now' || (l.taskId === 'twice' && l.date === '2026-12-29')); const add = (id, name, f) => d.tasks.push(makeTask({ id, name, kind: 'always', unit: 'day', minutes: 4, ...f })); add('dish', 'Dishes'); add('floss', 'Floss'); add('round', 'Evening round', { parts: [{ id: 'r1', name: 'Lights', minutes: 1 }, { id: 'r2', name: 'Doors', minutes: 2 }] });
      for (const date of ['2026-12-29', '2026-12-30', '2026-12-31']) markDone(d, 'dish', null, true, date); markDone(d, 'round', 'r1', true, '2026-12-29'); markDone(d, 'round', 'r2', true, '2026-12-29'); markDone(d, 'round', 'r1', true, '2026-12-30'); d.settings.dayTimes = { on: true, minutes: [60, 60, 60, 60, 60, 60, 60], daily: false }; }); showView('today'); }); await wait();
    const count = on => p.evaluate(on => { saveQuietly(d => { d.settings.dayTimes.daily = on; }); renderView(); }, on);
    ok(await head(p) === 'COMPLETED TASKS (2) · 10 MIN + DAILY' && await past('2026-12-29') === '1/1 3 twice' && await past('2026-12-30') === '0/0 0 ', `${T}: S349 off: not in the minutes, and it says so (${await head(p)})`); await p.locator('.days-card').first().screenshot({ path: `${shots}/${T}-doneday-off.png` });
    ok(await p.locator('.days-card').first().locator('[data-fold=done]').evaluate(e => e.offsetHeight <= 40), `${T}: S349 on one line`);
    await count(true); await wait(); ok(await head(p) === 'COMPLETED TASKS (2) · 14 MIN', `${T}: S349 on: in the total (${await head(p)})`); ok(await past('2026-12-29') === '3/3 10 dish,round,twice' && await past('2026-12-30') === '1/1 4 dish' && await past('2026-12-31') === '2/2 14 dish,now', `${T}: S349 and on past days, one half done isn't (${await past('2026-12-29')}, ${await past('2026-12-30')}, ${await past('2026-12-31')})`);
    await p.evaluate(() => { showView('week'); openDone.add('2026-12-29'); renderView(); }); await wait(); const tue = p.locator('.day-card', { hasText: 'Evening round' }).first(); ok(/3 of 3 tasks completed in 10 minutes/.test((await tue.innerText()).replace(/\s+/g, ' ')), `${T}: S349 they are in its list`); await tue.screenshot({ path: `${shots}/${T}-doneday-past.png` });
    { const b = tue.locator('.past-item', { hasText: 'Dishes' }).locator('.past-item-mark'); await b.evaluate(e => e.scrollIntoView({ block: 'center' })); await b.tap(); } await wait(); ok(await past('2026-12-29') === '2/2 6 round,twice' && await p.evaluate(() => findTask('dish').lastDone === '2026-12-31' && appData.doneLog.find(l => l.taskId === 'dish' && l.date === '2026-12-30').prevLastDone) === null, `${T}: S349 one can be unchecked there`); await p.evaluate(() => undoChange()); await wait(); ok(await past('2026-12-29') === '3/3 10 dish,round,twice', `${T}: S349 and Undo`);
    // ---- a meal to-do checked off here on an earlier day
    ok(await p.evaluate(() => { const h = { app: 'meal-rotation', version: 1, writtenAt: '2026-12-31T08:00:00', today: '2026-12-31', todos: [{ id: 'm1', text: 'Thaw the fish', due: '2026-12-31', done: true }, { id: 'm2', text: 'Soak the beans', due: '2026-12-31', done: true }, { id: 'm3', text: 'Bake', due: '2026-12-31', done: false }] }, t = [{ id: 'm1', done: true, at: '2026-12-29T10:00:00' }, { id: 'm2', done: true, at: '2026-12-31T07:00:00' }, { id: 'm3', done: true, at: '2026-12-29T10:00:00' }]; return mealTodoItems(h, '2026-12-31', t).map(x => x.id).join(); }) === 'm2,m3', `${T}: a meal to-do checked off Tuesday isn't in today's list`);
    ok(!errors.length, `${T}: no errors ${errors.join(' | ')}`);
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
