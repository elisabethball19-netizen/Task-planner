/* Logic checks for O7 task timer: Start timer in a task's menu (This Week and Today), the bar on every page and after
   a reload, Pause/Resume, Stop = done today with the minutes taken (Undo), Cancel (Undo), one timer at a time,
   minutes = average of the last 3 timed runs, a step timed on its own, '(from your timer)' in the editor.
   Run from the repo root: node tests/timer_check.js */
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
const LONG = 'Call the state park office to reserve our two summer camping spots by the lake before they sell out';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  // Plain function: average of the last 3 runs; a step's run sets the step's minutes
  {
    const p = await (await browser.newContext()).newPage(); await p.goto(`${base}/test.html`);
    const r = await p.evaluate(() => {
      const t = makeTask({ groupId: 'g', name: 'Bathrooms', minutes: 30 });
      const a = [recordTimedRun(t, null, 20), recordTimedRun(t, null, 40), recordTimedRun(t, null, 30), recordTimedRun(t, null, 50)];
      const s = makeTask({ groupId: 'g', name: 'Mop', minutes: 20 }); s.parts = [{ id: 'k', name: 'Kitchen', minutes: null }, { id: 'b', name: 'Bath', minutes: null }];
      recordTimedRun(s, s.parts[0], 25);
      return { a: a.join(), runs: t.timedRuns.join(), min: t.minutes, step: s.parts[0].minutes, stepTask: s.minutes, clock: [timerClock(65000), timerClock(3725000)].join() };
    });
    ok(r.a === '20,30,30,40' && r.runs === '40,30,50' && r.min === 40, `minutes = average of the last 3 runs (${r.a}; runs ${r.runs})`);
    ok(r.step === 25 && r.stepTask === 30, `a step's run sets only that step's minutes; the task keeps room for the other step (${r.step}, task ${r.stepTask})`);
    ok(r.clock === '1:05,1:02:05', `clock text (${r.clock})`);
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.install({ time: new Date('2026-12-14T09:00:00') });
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    await p.click('#bottomNav [data-view=week]'); await p.waitForTimeout(100);
    const first = p.locator('.day-card[data-day="0"] .plan-task').first();
    const taskName = await first.locator('.plan-task-title').textContent();
    await first.locator('.plan-task-toggle').click();
    ok(await p.isVisible('.plan-task-actions [data-action=timer]'), `${T}: Start timer is in the task's menu on This Week`);
    await p.click('.plan-task-actions [data-action=timer]');
    ok(await p.isVisible('#timerBar') && (await p.textContent('.timer-name')) === taskName && (await p.textContent('.timer-clock')) === '0:00', `${T}: the bar shows the task and 0:00`);
    await p.clock.runFor(10 * 60 * 1000 + 2000);
    ok((await p.textContent('.timer-clock')).startsWith('10:0'), `${T}: the clock counts up (${await p.textContent('.timer-clock')})`);
    await p.click('#bottomNav [data-view=tasks]'); ok(await p.isVisible('#timerBar'), `${T}: the bar stays on other pages`);
    await p.reload(); await p.waitForTimeout(150);
    ok(await p.isVisible('#timerBar') && (await p.textContent('.timer-clock')).startsWith('10:'), `${T}: the timer carries on after the app is closed and opened`);
    await p.click('[data-timer=pause]'); await p.clock.runFor(5 * 60 * 1000);
    ok((await p.textContent('.timer-clock')).includes('Paused') && (await p.textContent('.timer-clock')).startsWith('10:'), `${T}: Pause stops the clock`);
    await p.click('[data-timer=pause]'); await p.clock.runFor(4 * 60 * 1000);
    // Only one timer at a time
    await p.click('#bottomNav [data-view=today]'); await p.waitForTimeout(80);
    await p.locator('.days-task.planned:not(.done) [data-action=toggle-line]').first().click();
    ok(await p.locator('.days-task-actions [data-action=timer]').isDisabled(), `${T}: while one runs, Start timer is muted on other tasks`);
    await p.locator('.days-task.planned [data-action=toggle-line][aria-expanded=true]').click();
    await p.click('[data-timer=stop]'); await p.waitForTimeout(100);
    const s = await p.evaluate(n => { const t = appData.tasks.find(x => x.name === n), e = appData.week.entries.find(x => x.taskId === t.id); return { done: e.done, date: e.doneDate, runs: (t.timedRuns || []).join(), min: t.minutes, log: appData.doneLog.find(l => l.id === e.doneLogId)?.minutes, timer: appData.timer }; }, taskName);
    ok(s.done && s.date === '2026-12-14' && s.runs === '14' && s.min === 14 && s.log === 14 && s.timer === null && !(await p.isVisible('#timerBar')), `${T}: Stop marks it done today with the 14 minutes taken (${JSON.stringify(s)})`);
    await p.click('#undo'); await p.waitForTimeout(100);
    ok(await p.isVisible('#timerBar') && await p.evaluate(n => !appData.week.entries.find(x => x.taskId === appData.tasks.find(t => t.name === n).id).done, taskName), `${T}: Undo brings the running timer back and the task undone`);
    await p.click('[data-timer=cancel]'); await p.waitForTimeout(100);
    ok(!(await p.isVisible('#timerBar')) && await p.evaluate(() => appData.timer === null), `${T}: Cancel throws the time away`);
    await p.click('#undo'); await p.waitForTimeout(100); ok(await p.isVisible('#timerBar'), `${T}: Undo after Cancel brings the timer back`);
    await p.click('[data-timer=stop]'); await p.waitForTimeout(100);
    // Editor note
    await p.evaluate(n => openTaskDialog(appData.tasks.find(t => t.name === n)), taskName); await p.waitForTimeout(80);
    ok((await p.textContent('[data-minutes-note]')) === '(from your timer)', `${T}: the editor says the minutes come from the timer`);
    await p.fill('[data-field=minutes]', '25'); await p.waitForTimeout(40);
    ok((await p.textContent('[data-minutes-note]')) === '', `${T}: typing her own number drops the note`);
    await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(80);
    ok(await p.evaluate(n => { const t = appData.tasks.find(x => x.name === n); return t.minutes === 25 && !t.timedRuns; }, taskName), `${T}: her own number starts the average over`);
    // A step line times only that step
    const stepLine = await p.evaluate(() => { const e = appData.week.entries.find(x => x.partId && !x.done); return e ? { id: e.id, taskId: e.taskId, partId: e.partId } : null; });
    if (stepLine) {
      await p.evaluate(id => startTimer(id), stepLine.id); await p.clock.runFor(7 * 60 * 1000); await p.click('[data-timer=stop]'); await p.waitForTimeout(80);
      const st = await p.evaluate(l => { const t = findTask(l.taskId), part = t.parts.find(x => x.id === l.partId); return { part: part.minutes, runs: (part.timedRuns || []).join(), taskRuns: t.timedRuns || null }; }, stepLine);
      ok(st.part === 7 && st.runs === '7' && st.taskRuns === null, `${T}: a step line times just that step (${JSON.stringify(st)})`);
    } else ok(false, `${T}: no step line in the starter week`);
    await p.screenshot({ path: `${shots}/${T}-timer-360.png` });
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
