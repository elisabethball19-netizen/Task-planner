/* Logic checks for S199: two or more steps of one task on the same day are one line, closed at first (This Week, Next week, Today,
   Coming up, Smorgas Today): ticking and moving one step or all, Completed, Undo. `groupSteps`, `stepsLine`, `todaySteps`,
   `stepsAct` in js/week.js. Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/stepgroup_check.js */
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
  for (const page of ['index.html', 'test.html']) {
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(5000); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.settings.doneToBottom = true; const T = f => d.tasks.push(makeTask({ minutes: 10, lastDone: '2026-12-14', ...f }));
        T({ id: 'w', name: 'Wipe baseboards', kind: 'turn', every: 1, unit: 'month', notes: 'Use the blue cloth', parts: [['a', 'Dining', 5], ['b', 'Upstairs hallway, landing and the kids’ bathroom', 15], ['c', 'Bedrooms', 10], ['d', 'Living room', 5], ['e', 'Kitchen', 5]].map(([id, name, minutes]) => ({ id, name, minutes, lastDone: '2026-12-14' })) });
        T({ id: 'g', name: 'Groceries' }); T({ id: 'k', name: 'Kegels', kind: 'always', every: 1, unit: 'day' });
        T({ id: 'v', name: 'Vacuum', kind: 'pinned', days: [2], pinnedDay: 2, parts: [{ id: 'v1', name: 'Up', minutes: 5, lastDone: '2026-12-14' }, { id: 'v2', name: 'Down', minutes: 5, lastDone: '2026-12-14' }] }); });
      refreshWeek(); saveQuietly(d => { d.week.entries = ['g:', 'w:a', 'w:b', 'w:c', 'w:d', 'w:e'].map(x => x.split(':')).map(([t, s]) => newEntry({ taskId: t, partId: s || null, day: 0 })); }); undoStack = []; showView('week'); });
    const wait = () => p.waitForTimeout(120), card = d => p.locator(`.day-card[data-day="${d}"]`), grp = d => card(d).locator('.plan-steps').first(), act = async (l, t) => { await l.locator('.task-action', { hasText: t }).last().click(); await wait(); };
    const st = () => p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'w').map(e => `${e.partId}${e.moveTo ? '>' + e.moveTo.slice(8) : e.day}${e.done ? '+' : e.skipped ? 'x' : ''}`).sort().join()), all = () => p.evaluate(() => JSON.stringify([appData.week, appData.tasks, appData.doneLog])), undo = async () => { await p.evaluate(() => undoChange()); await wait(); };
    const top = () => p.locator('.form-dialog').last(), pick = async t => { await top().locator('.choice-option', { hasText: t }).first().click(); await wait(); }, toast = () => p.locator('.undo-toast span').first().textContent().catch(() => '');
    const start = await all(), s0 = await st();
    // This Week: one closed line
    ok(await card(0).locator('.plan-task').count() === 2 && /40 min · 5 steps/.test(await grp(0).textContent()) && !(await card(0).textContent()).includes('Dining'), `${N}: five steps are one closed line`);
    await p.screenshot({ path: `${shots}/${N}-sg-week-closed-360.png` }); await grp(0).locator('.plan-task-name').first().click(); await wait();
    ok(await grp(0).locator('.steps-list>.step-row').count() === 5 && await grp(0).locator('.steps-list button').count() === 0 && (await grp(0).textContent()).split('Use the blue cloth').length === 2 && !(await grp(0).locator('.steps-list').textContent()).includes('Wipe baseboards'), `${N}: open, each step has a box, a short name and no arrow; the note shows once`);
    await p.screenshot({ path: `${shots}/${N}-sg-week-open-360.png`, fullPage: true }); const step = (l, n) => l.locator('.steps-list>.step-row').nth(n), which = async names => { await top().locator('.choice-option').evaluateAll((l, names) => l.forEach(o => { if (!names.includes(o.textContent)) o.click(); }), names); await wait(); }, save = async () => { await top().locator('[data-dialog-act=save]').click(); await wait(); };
    await step(grp(0), 1).locator('.link-row-name').click(); await wait(); ok(/25 min · 4 steps/.test(await grp(0).textContent()) && (await st()).includes('b0+') && await card(0).locator('.day-done-count').textContent() === '1', `${N}: one step ticked, the line counts what's left and stays open`);
    await card(0).locator('.day-done-head').click(); await wait(); ok((await card(0).locator('.day-done').textContent()).includes('Wipe baseboards: Upstairs'), `${N}: a single done step keeps its full name`);
    await step(grp(0), 0).locator('.done-check').click(); await wait(); ok(await card(0).locator('.day-done .plan-steps').count() === 1 && await card(0).locator('.day-done-count').textContent() === '2', `${N}: two done steps are one line too`);
    const done = card(0).locator('.day-done .plan-steps'); await done.locator('.plan-task-name').first().click(); await wait(); await step(done, 0).click(); await wait(); ok((await st()).split('+').length === 2, `${N}: unticking one under Completed brings it back (${await st()})`); await undo();
    await act(card(0).locator('.day-done .plan-steps'), 'Not done'); ok(await st() === s0, `${N}: Not done takes back both (${await st()})`);
    // The whole line
    await act(grp(0), /^Done$/); ok(await st() === 'a0+,b0+,c0+,d0+,e0+' && await toast() === 'Wipe baseboards: 5 steps done', `${N}: Done marks all five, with Undo (${await toast()})`); await undo(); ok(await st() === s0, `${N}: one Undo`);
    await act(grp(0), 'Reschedule'); await save(); await pick('Thursday'); ok(await st() === 'a3,b3,c3,d3,e3' && await grp(3).count() === 1, `${N}: Reschedule moves all (${await st()})`); await undo();
    await act(grp(0), 'Reschedule'); await save(); await pick('Pick a date'); await p.goBack(); await wait(); ok(await st() === s0, `${N}: Back changes nothing`);
    await act(grp(0), 'Not this week'); await p.screenshot({ path: `${shots}/${N}-sg-which-360.png` }); await p.goBack(); await wait(); ok(await st() === s0, `${N}: Back out of which steps`); await act(grp(0), 'Not this week'); await which([]); await save(); ok(/at least one/.test(await top().textContent()), `${N}: none picked is refused`); await p.goBack(); await wait(); await act(grp(0), 'Not this week'); await save(); ok(await st() === 'a0x,b0x,c0x,d0x,e0x' && await toast() === 'Wipe baseboards: not this week', `${N}: Not this week, all`); await undo(); ok(await st() === s0, `${N}: one Undo there too`);
    await act(grp(0), 'Reschedule'); await which(['Bedrooms']); await save(); await pick('Wednesday'); ok(/^Wipe baseboards: Bedrooms: Wed/.test(await toast()), `${N}: the message names the step (${await toast()})`); ok(await st() === 'a0,b0,c2,d0,e0' && (await card(2).textContent()).includes('Wipe baseboards: Bedrooms'), `${N}: one step moves alone and reads Task: Step (${await st()})`); await undo();
    // Four done: the last one is an ordinary line again
    await p.evaluate(() => { saveQuietly(d => { for (const x of d.tasks.find(t => t.id === 'w').parts) x.lastDone = '2026-11-14'; for (const s of ['a', 'b', 'c', 'd']) setStepDone(d, 'w', s, true, todayString()); }); renderView(); }); ok((await card(0).textContent()).includes('Wipe baseboards: Kitchen') && await card(0).locator('.plan-steps').count() === 1, `${N}: one left is an ordinary line`);
    await p.evaluate(() => { saveQuietly(d => { for (const s of ['a', 'b', 'c', 'd']) setStepDone(d, 'w', s, false, todayString()); }); showView('today'); }); ok(await st() === s0, `${N}: back at the start`);
    // Today
    const row = () => p.locator('.days-steps').first(), list = () => p.locator('.days-steps-list').first();
    ok(await p.locator('.days-steps').count() === 1 && /Wipe baseboards 5 steps/.test(await row().textContent()) && /40 min/.test(await row().textContent()) && await p.locator('.days-steps-list').count() === 0, `${N}: Today, one closed row (${await row().textContent()})`); await p.screenshot({ path: `${shots}/${N}-sg-today-closed-360.png` });
    const before = await all(); await row().locator('.days-steps-open').click(); await wait(); ok(await list().locator('.days-task').count() === 5 && await all() === before, `${N}: tapping the name opens it and ticks nothing`);
    await list().locator('.days-task-more').nth(0).click(); await wait(); await p.screenshot({ path: `${shots}/${N}-sg-today-open-360.png`, fullPage: true }); await list().locator('.days-task-more').nth(0).click(); await wait();
    await list().locator('.done-check').nth(0).click(); await wait(); ok(/4 steps/.test(await row().textContent()) && (await p.locator('.days-done').textContent()).includes('Wipe baseboards: Dining'), `${N}: a ticked step goes to Completed`);
    await list().locator('.done-check').nth(0).click(); await wait(); ok(await p.locator('.days-done .days-steps').count() === 1, `${N}: two of them share a line there`);
    await p.locator('.days-done .days-steps .done-check').click(); await wait(); ok(await st() === s0, `${N}: unticking that line takes back both`);
    await row().locator('.done-check').first().click(); await wait(); ok(await st() === 'a0+,b0+,c0+,d0+,e0+' && await toast() === 'Wipe baseboards: 5 steps done', `${N}: the box ticks all`); await undo();
    await act(list(), 'Done earlier'); await pick('Yesterday'); ok(await p.evaluate(() => findTask('w').parts.every(x => x.lastDone === '2026-12-13' || x.lastDone === '2026-12-14')) && (await st()).split('+').length === 6 && /done yesterday/.test(await toast()), `${N}: Done earlier, all (${await toast()})`); await undo(); ok(await st() === s0, `${N}: undone`);
    // Done tasks staying in place: the row counts what is left, and its menu is only for those
    await p.evaluate(() => { saveQuietly(d => { d.settings.doneToBottom = false; setStepDone(d, 'w', 'a', true, todayString()); setStepDone(d, 'w', 'b', true, todayString()); }); renderView(); }); ok(/3 of 5 steps left/.test(await row().textContent()) && /20 min/.test(await row().textContent()) && !await row().locator('.done-check').isChecked(), `${N}: 3 of 5 steps left`);
    await act(list(), 'Not this week'); ok(await st() === 'a0+,b0+,c0x,d0x,e0x', `${N}: only the ones left are taken out (${await st()})`); await undo(); await row().locator('.done-check').first().click(); await wait(); ok(await row().locator('.done-check').isChecked() && (await st()).split('+').length === 6, `${N}: the box ticks the rest`); await row().locator('.done-check').first().click(); await wait(); ok(await st() === s0, `${N}: and unticks all`);
    // Coming up (next week's preview) and Next week
    await p.evaluate(() => { saveQuietly(d => { d.settings.doneToBottom = true; d.tasks.find(t => t.id === 'v').parts.forEach(x => { x.lastDone = '2026-12-14'; }); }); showView('week'); showWeek(1); }); const pv = () => p.evaluate(() => previewNextWeek(appData, todayString()).entries.filter(e => e.taskId === 'v' && !e.skipped).map(e => e.partId + e.day).join());
    ok(await pv() === 'v12,v22' && await grp(9).count() === 1, `${N}: grouped on Next week (${await pv()})`); await grp(9).locator('.plan-task-name').first().click(); await wait(); ok(await grp(9).locator('.steps-list>.step-row').count() === 2, `${N}: opens there`); await p.screenshot({ path: `${shots}/${N}-sg-next-360.png`, fullPage: true });
    await step(grp(9), 0).click(); await wait(); ok(await pv() === 'v22' && /Vacuum: Up: done/.test(await toast()), `${N}: ticking one on Next week (${await pv()}, ${await toast()})`); await undo(); await act(grp(9), 'Not next week'); await which(['Up']); await save(); ok(await pv() === 'v22', `${N}: Not next week, one`); await undo();
    await act(grp(9), 'Not next week'); await save(); ok(await pv() === '', `${N}: Not next week, both (${await pv()})`); await undo(); await act(grp(9), 'Reschedule'); await save(); await pick('Sunday'); ok(!(await pv()).includes('v12') && (await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'v').map(e => e.day).join())) === '6,6', `${N}: Reschedule, both`); await undo();
    await act(grp(9), /^Done$/); ok(await p.evaluate(() => findTask('v').parts.every(x => x.lastDone === todayString())) && await pv() === '', `${N}: Done, both (${await pv()})`); await undo(); ok(await pv() === 'v12,v22', `${N}: Undo`);
    // Closed again after another page; hold edits the task
    await p.evaluate(() => { showView('tasks'); showView('week'); }); ok(await p.locator('.steps-list').count() === 0, `${N}: closed again after another page`);
    const b = await grp(0).locator('.plan-task-title').boundingBox(); await p.mouse.move(b.x + 20, b.y + 8); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up(); await p.waitForTimeout(250); ok(await top().locator('.form-dialog-title').textContent().catch(() => '') === 'Edit task' && await p.locator('.steps-list').count() === 0, `${N}: holding the line edits the task`); await p.goBack(); await wait();
    for (const v of ['week', 'today']) { await p.evaluate(v => { showView(v); openSteps.add('w|0'); renderView(); }, v); const wide = await p.evaluate(() => document.documentElement.scrollWidth); ok(wide <= 360, `${N}: nothing sticks out on ${v} (${wide})`); }
    // Smorgas Today, on the same data
    const t = await ctx.newPage(); t.on('pageerror', e => errors.push(e.message)); await t.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await t.goto(`${base}/today/${page}`); const tr = t.locator('.days-steps');
    ok(await tr.count() === 1 && /5 steps/.test(await tr.textContent()), `${N}: Smorgas Today, one closed row`); await t.screenshot({ path: `${shots}/${N}-sg-app-closed-360.png` });
    await tr.locator('.days-steps-open').click(); await t.waitForTimeout(100); ok(await t.locator('.days-steps-list .days-task').count() === 5 && await t.locator('.days-steps-list .task-action').count() === 0, `${N}: opens to the steps`); await t.screenshot({ path: `${shots}/${N}-sg-app-open-360.png` });
    await t.locator('.days-steps-list .done-check').nth(4).click(); await t.waitForTimeout(100); ok(/4 steps/.test(await tr.first().textContent()) && await t.evaluate(() => findTask('w').parts[4].lastDone) === '2026-12-14', `${N}: one ticked`); await tr.first().locator('.done-check').first().click(); await t.waitForTimeout(100); ok(await t.evaluate(() => appData.week.entries.filter(e => e.taskId === 'w').every(e => e.done)), `${N}: the box ticks the rest`);
    const mins = await t.evaluate(() => [...new Set([...document.querySelectorAll('.days-task-min')].map(x => Math.round(x.getBoundingClientRect().right)))].length); ok(mins <= 1, `${N}: minutes line up (${mins})`);
    ok(!errors.length, `${N}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
