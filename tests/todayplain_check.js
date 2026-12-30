/* Logic checks for S257-S260 (her asks 2026-12-30): This Week's opened cards are icons, a closed Links bar, a closed Steps bar
   (`boxHead`, `toggleBox`, `stepsLine`, `stepsBox` in js/week.js, `linksBox` in js/links.js); Today has no icons, a tap on the minutes
   starts the timer (`todayMinutes`; `startStepsTimer`, `startDailyTimer`, `shareMinutes` in js/timer.js) with a closable tip; a later
   last done date finishes the line that waits on today (`settleEarlier`); Not this week is its own section on Today and its own
   closed line on This Week and Next week (`dayFold`). Fixed clock (Wed 2026-12-30). Run: node tests/todayplain_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
const LONG = 'Downstairs, with the kids’ bathroom and the whole long hallway';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, serviceWorkers: 'block' }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(LONG => {
      commitChange('x', d => { d.settings.setupDone = true; d.settings.doneToBottom = true; const add = f => d.tasks.push(makeTask({ kind: 'turn', every: 1, unit: 'week', minutes: 10, lastDone: '2026-12-01', ...f }));
        add({ id: 'k', name: 'Kegels', kind: 'always', unit: 'day', minutes: 5 }); add({ id: 'gift', name: 'Birthday gift', minutes: 15 }); add({ id: 'trash', name: 'Take out trash', minutes: 0, notes: 'Blue bin' });
        add({ id: 'sills', name: 'Windowsills' }); add({ id: 'sweep', name: 'Sweep floors' }); add({ id: 'thu', name: 'Thursday task' }); add({ id: 'mop', name: 'Mop', link: { taskId: 'c', roughly: false, days: 1, before: false } });
        add({ id: 'c', name: 'Clean bathrooms', minutes: 35, parts: [{ id: 'c1', name: 'Upstairs', minutes: 15, lastDone: '2026-12-01' }, { id: 'c2', name: LONG, minutes: 20, lastDone: '2026-12-01' }] });
        add({ id: 'o', name: 'Sort the garage', repeats: false, minutes: 40, lastDone: null, parts: [{ id: 'o1', name: 'Shelves', minutes: 20, lastDone: null }, { id: 'o2', name: 'Tools', minutes: 20, lastDone: null }] }); });
      refreshWeek(); saveQuietly(d => { const D = dayIndex(todayString(), firstWeekday(d)); d.week.entries = ['gift', 'sills', 'sweep', 'c:c1', 'c:c2', 'trash', 'o', 'thu>1', 'mop>1'].map(x => { const [a, n] = x.split('>'), [t, s] = a.split(':'); return newEntry({ taskId: t, partId: s || null, day: D + (Number(n) || 0) }); }); });
      undoStack = []; noteBackup({ asked: '2026-12-30' }); showView('today');
    }, LONG);
    const wait = () => p.waitForTimeout(80), fresh = await p.evaluate(() => JSON.stringify(appData)), reset = async v => { await p.evaluate(([j, v]) => { saveQuietly(d => { for (const k in d) delete d[k]; Object.assign(d, JSON.parse(j)); }); undoStack = []; openEntry = null; openSteps.clear(); openBoxes.clear(); openDone.clear(); showView(v); }, [fresh, v]); await wait(); };
    const row = t => p.locator('#view .days-task', { hasText: t }).first(), time = async (t, min) => { await row(t).locator('.days-min-timer').click(); await wait(); await p.evaluate(m => saveQuietly(d => { d.timer.startedAt -= m * 60000; }), min); await p.click('[data-timer=stop]'); await wait(); };
    const line = t => p.locator('.plan-task:not(.steps-list .plan-task)', { hasText: t }).first(), same = () => p.evaluate(j => JSON.stringify([appData.tasks, appData.week, appData.doneLog]) === JSON.stringify((d => [d.tasks, d.week, d.doneLog])(JSON.parse(j))), fresh);

    // ---- Today: no icons; the tip
    ok(await p.locator('#view .task-action').count() === 0 && await p.locator('#view .days-task-more').count() === 3, `${T}: arrows only on a task with steps or a note (${await p.locator('#view .days-task-more').count()})`);
    ok(await p.locator('[data-timer-tip]').innerText() === 'Tap a task’s minutes to start a timer.', `${T}: the tip`); await p.screenshot({ path: `${shots}/${T}-plain-today.png`, fullPage: true });
    await p.click('[data-timer-tip] .tip-x'); await p.evaluate(() => { showView('week'); showView('today'); }); ok(!await p.locator('[data-timer-tip]').isVisible(), `${T}: closed, it stays closed`);
    await p.click('#help'); await p.click('[data-help-tips]'); await wait(); ok(await p.locator('[data-timer-tip]').isVisible(), `${T}: Show tips for this page brings it back`); await p.click('[data-timer-tip] .tip-x');
    await row('Take out trash').locator('.days-task-more').click(); await wait(); ok(await p.locator('.days-task-open').innerText() === 'Blue bin', `${T}: the arrow shows the note only`);
    await row('Sort the garage').locator('.days-task-more').click(); await wait(); await p.locator('.days-task-open .step-row').first().click(); await wait(); ok(await p.evaluate(() => findTask('o').parts[0].lastDone === '2026-12-30' && !findTask('o').parts[1].lastDone), `${T}: steps of a one-time task are ticked there`);
    // ---- the timer from the minutes
    await reset('today'); await row('Birthday gift').locator('.days-min-timer').click(); await wait();
    ok(await p.evaluate(() => appData.timer?.taskId) === 'gift' && await same() && await p.locator('.days-min-timer:not(:disabled)').count() === 0, `${T}: a tap on the minutes starts the timer, ticks nothing, and no second one starts`);
    await row('Clean bathrooms').locator('.days-min-timer').click({ force: true }); await wait(); ok(await same() && await p.evaluate(() => appData.timer.taskId) === 'gift', `${T}: other minutes do nothing meanwhile`); await p.screenshot({ path: `${shots}/${T}-plain-timer.png` });
    await p.click('[data-timer=cancel]'); await wait(); ok(await same(), `${T}: Cancel leaves everything as it was`);
    await reset('today'); await time('Birthday gift', 22); ok(await p.evaluate(() => findTask('gift').minutes === 22 && findTask('gift').lastDone === '2026-12-30' && appData.week.entries.find(e => e.taskId === 'gift').done), `${T}: Stop marks it done with its minutes`);
    ok(await row('Birthday gift').locator('.days-min-timer').count() === 0, `${T}: a done task's minutes are plain`);
    await reset('today'); await time('Clean bathrooms', 70); let r = await p.evaluate(() => ({ m: findTask('c').parts.map(x => x.minutes).join(), done: appData.week.entries.filter(e => e.taskId === 'c').every(e => e.done), log: appData.doneLog.map(l => l.minutes).join() }));
    ok(r.m === '30,40' && r.done && r.log === '30,40', `${T}: both steps timed together share the time (${JSON.stringify(r)})`); await p.click('#undo'); await wait(); ok(await p.evaluate(() => !!appData.timer && !appData.week.entries.some(e => e.done)), `${T}: one Undo`);
    await reset('today'); await p.evaluate(() => { const e = appData.week.entries.find(e => e.partId === 'c1'); entryDone(e.id); }); await wait(); await reset('today'); await row('Clean bathrooms').locator('.days-steps-open').click(); await wait(); await p.locator('.days-steps-list .days-min-timer').nth(1).click(); await wait(); ok(await p.evaluate(() => appData.timer.partId) === 'c2', `${T}: a step's minutes time that step`);
    await reset('today'); await time('Kegels', 8); r = await p.evaluate(() => ({ min: findTask('k').minutes, last: findTask('k').lastDone, log: appData.doneLog.map(l => [l.everyDay, l.minutes]).join('|'), n: appData.week.entries.filter(e => e.taskId === 'k').length }));
    ok(r.min === 8 && r.last === '2026-12-30' && r.log === 'true,8' && r.n === 0, `${T}: a daily task is timed too (${JSON.stringify(r)})`); await row('Kegels').locator('.days-task-name').click(); await wait(); ok(await p.evaluate(() => findTask('k').lastDone) === '2026-12-01', `${T}: and can be unticked`);
    await reset('today'); await p.locator('.coming-square').first().click(); await wait(); await p.locator('.coming-day .days-min-timer').first().click(); await wait(); ok(['thu', 'mop'].includes(await p.evaluate(() => appData.timer?.taskId)), `${T}: also under Coming up`);
    ok(await p.evaluate(() => JSON.stringify([shareMinutes(1, [15, 20]), shareMinutes(7, [0, 0]), shareMinutes(10, [1, 1, 1])])) === '[[1,1],[4,3],[3,4,3]]', `${T}: minutes shared out ${await p.evaluate(() => JSON.stringify([shareMinutes(1, [15, 20]), shareMinutes(7, [0, 0]), shareMinutes(10, [1, 1, 1])]))}`);
    await reset('today'); await p.evaluate(() => { saveQuietly(d => { d.settings.showMinutes = false; }); renderView(); }); ok(await p.locator('.days-min-timer, [data-timer-tip]').count() === 0, `${T}: minutes off in Settings: none to tap and no tip`);
    // ---- Today: Not this week
    await reset('today'); await p.evaluate(() => { for (const t of ['sills', 'sweep']) entrySkip(appData.week.entries.find(e => e.taskId === t).id); entryDone(appData.week.entries.find(e => e.taskId === 'gift').id); }); await wait();
    const heads = () => p.locator('.days-card').first().locator('.days-group-label').allInnerTexts(); ok((await heads()).join('|').toUpperCase() === 'DAILY TASKS|PLANNED TASKS|NOT THIS WEEK|COMPLETED TASKS' && await p.locator('.days-out .days-task').count() === 2 && await p.locator('.days-planned .crossed').count() === 0, `${T}: Not this week sits above Completed (${await heads()})`);
    await p.screenshot({ path: `${shots}/${T}-plain-out.png`, fullPage: true }); await p.locator('.days-out .done-check').first().click(); await wait(); ok(await p.locator('.days-out .days-task').count() === 1 && await p.locator('.days-planned .days-task', { hasText: 'Windowsills' }).count() === 1, `${T}: the X puts it back`);
    await p.locator('.hide-checked input').click(); await wait(); ok(!(await heads()).join('|').toUpperCase().includes('NOT THIS'), `${T}: Hide checked hides the section`); await p.locator('.hide-checked input').click();
    // ---- This Week: Not this week
    await p.evaluate(() => showView('week')); const out = p.locator('.day-card.today-card [data-date^="out|"]'); ok(/Not this week\s*1/.test(await out.innerText()) && await p.locator('.plan-task.crossed').count() === 0 && await p.evaluate(() => [...document.querySelectorAll('.today-card .day-done-head')].map(x => x.innerText.replace(/\s*\d+$/, '')).join()) === 'Not this week,Completed', `${T}: closed, above Completed`);
    await out.click(); await wait(); ok(await p.locator('.plan-task.crossed').innerText() === 'Sweep floors' && await out.getAttribute('aria-expanded') === 'true', `${T}: it opens to the name alone`); await p.locator('.plan-task.crossed .plan-task-name').click(); await wait(); await p.screenshot({ path: `${shots}/${T}-plain-week-out.png`, fullPage: true }); await p.click('[data-action=restore-task]'); await wait(); ok(await out.count() === 0 && await line('Sweep floors').count() === 1, `${T}: Restore task`);
    // ---- This Week: Links and Steps
    await reset('week'); await line('Clean bathrooms').locator('.plan-task-name').first().click(); await wait(); const c = line('Clean bathrooms'), bar = n => c.locator(`:scope > .links-box [data-box$="|${n}"]`);
    ok((await c.locator('.task-action').allInnerTexts()).join('|') === 'Edit task|Start timer|Done|Not this week|Reschedule|Change task' && (await c.locator('.links-head').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim()).join('|') === 'Links 1|Steps 2' && await c.locator('.steps-list, .link-row').count() === 0, `${T}: icons, then Links, then Steps, both closed`);
    const order = await c.evaluate(e => [...e.children].map(x => x.className).join('|')); ok(/plan-task-actions\|links-box\|links-box steps-box$/.test(order), `${T}: in that order (${order})`);
    ok(await line('Birthday gift').locator('.plan-task-name').click().then(wait).then(() => line('Birthday gift').locator('.task-action').allInnerTexts()).then(x => x.join('|')) === 'Edit task|Start timer|Done|Not this week|Reschedule|Change task' && await line('Birthday gift').locator('.links-head').innerText().then(x => x.trim()) === 'Links' && await line('Birthday gift').locator('[data-box]').count() === 0, `${T}: the same places on a task without steps; no links, nothing to open`);
    await bar('steps').click(); await wait(); ok(await c.locator('.steps-list>.plan-task').count() === 2 && await c.locator('.link-row').count() === 0, `${T}: Steps opens by itself`); await bar('links').click(); await wait(); ok(/Mop/.test(await c.locator('.link-row').innerText()), `${T}: Links lists the whole task's links`);
    await c.locator('.steps-list .link-row-toggle').nth(1).click(); await wait(); ok(await c.locator('.steps-list .task-action').count() === 6 && await c.locator('.steps-list>.plan-task').count() === 2, `${T}: a step opens inside, the bars stay open`); await p.screenshot({ path: `${shots}/${T}-plain-steps.png`, fullPage: true });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: nothing sticks out`);
    await c.locator('.plan-task-name').first().click(); await wait(); await c.locator('.plan-task-name').first().click(); await wait(); ok(await c.locator('.steps-list, .link-row').count() === 0, `${T}: opened again, both are closed`);
    await line('Birthday gift').locator('.plan-task-name').click(); await wait(); await line('Birthday gift').locator('[data-link-act=add]').click(); await wait(); await p.locator('.form-dialog [data-field=link]').click(); await wait(); await p.locator('.form-dialog').last().locator('.choice-option', { hasText: 'Windowsills' }).click(); await wait(); await p.locator('.form-dialog').last().locator('[aria-label="Save link"]').click(); await wait(); ok(/Windowsills/.test(await line('Birthday gift').locator('.link-row').innerText()), `${T}: a new link shows at once`);
    await reset('week'); await line('Clean bathrooms').locator('.plan-task-name').first().click(); await wait(); await c.locator('[data-action=timer]').click(); await wait(); ok(await p.evaluate(() => appData.timer.steps.length) === 2, `${T}: Start timer times both steps`);
    await reset('week'); await line('Sort the garage').locator('.plan-task-name').click(); await wait(); ok(await line('Sort the garage').locator('.step-row').count() === 0, `${T}: a one-time task's Steps are closed too`); await line('Sort the garage').locator('[data-box$="|steps"]').click(); await wait(); ok(await line('Sort the garage').locator('.step-row').count() === 2, `${T}: and open to tick`);
    // ---- Did it yesterday: the last done date finishes the line that waits
    const setLast = async (t, dates) => { await p.evaluate(t => openLastDoneDialog(findTask(t)), t); await wait(); for (const [i, v] of dates.entries()) await p.locator('.form-dialog input[type=date]').nth(i).fill(v); await p.locator('.form-dialog [aria-label=Save]').click(); await wait(); };
    const st = t => p.evaluate(t => appData.week.entries.filter(e => e.taskId === t).map(e => `${e.done ? e.doneDate : '-'}`).join() + ' ' + taskLastDone(findTask(t)), t);
    await reset('week'); await setLast('gift', ['2026-12-29']); ok(await st('gift') === '2026-12-29 2026-12-29', `${T}: yesterday picked: done yesterday (${await st('gift')})`); await p.click('#undo'); await wait(); ok(await same(), `${T}: one Undo`);
    await setLast('gift', ['2026-12-29']); await p.evaluate(() => entryNotDone(appData.week.entries.find(e => e.taskId === 'gift').id)); ok(await same() || await st('gift') === '- 2026-12-01', `${T}: Not done takes it back (${await st('gift')})`);
    await reset('week'); await setLast('gift', ['2026-12-20']); ok(await st('gift') === '- 2026-12-20', `${T}: 10 days ago only changes the date (${await st('gift')})`);
    await reset('week'); await setLast('thu', ['2026-12-29']); ok(await st('thu') === '- 2026-12-29', `${T}: a later day's line stays (${await st('thu')})`);
    await reset('week'); await setLast('c', ['2026-12-29', '2026-12-01']); ok(await st('c') === '2026-12-29,- 2026-12-29' || await st('c') === '2026-12-29,- 2026-12-01', `${T}: only the step picked (${await st('c')})`);
    await reset('week'); await setLast('o', ['2026-12-29', '2026-12-28']); ok(/^2026-12-2[89] /.test(await st('o')) && await p.evaluate(() => isFinished(appData, findTask('o')) && findTask('o').parts.map(x => x.lastDone).join()) === '2026-12-29,2026-12-28', `${T}: a one-time task with every step dated is finished (${await st('o')})`);
    ok(await p.evaluate(() => { validateData(appData); return true; }).catch(e => e.message) === true, `${T}: the data is sound`);
    // ---- Next week
    await reset('week'); await p.evaluate(() => { saveQuietly(d => { d.week.entries.forEach(e => { e.done = true; e.doneDate = '2026-12-30'; }); d.tasks.forEach(t => { if (t.id !== 'o') { t.lastDone = '2026-12-30'; t.parts.forEach(x => { x.lastDone = '2026-12-30'; }); } }); }); showWeek(1); }); await wait();
    const nx = p.locator('.plan-task:not(.plan-steps):not(.steps-list .plan-task)').first(), nm = await nx.locator('.plan-task-title').innerText(); await nx.locator('.plan-task-toggle').click(); await wait(); ok(await nx.locator('.links-head').count() === 1 && await nx.locator('.link-row').count() === 0, `${T}: Next week has the closed Links bar`); await nx.locator('[data-action=skip]').click(); await wait();
    const nout = p.locator('[data-date^="out|"]').first(); ok(/Not next week\s*1/.test(await nout.innerText()), `${T}: and Not next week as a closed line`); await nout.click(); await wait(); await p.locator('.plan-task.crossed .plan-task-name').first().click(); await wait(); await p.click('[data-action=restore-task]'); await wait(); ok(await p.locator('[data-date^="out|"]').count() === 0 && await p.locator('.plan-task-title', { hasText: nm }).count() > 0, `${T}: Restore task there (${nm})`);
    // ---- Smorgas Today
    await reset('today'); await p.evaluate(() => { entrySkip(appData.week.entries.find(e => e.taskId === 'sweep').id); }); await wait(); const q = await ctx.newPage(); q.on('pageerror', e => errors.push(e.message)); await q.clock.setFixedTime(new Date('2026-12-30T09:00:00')); await q.goto(`${base}/today/${page}`);
    ok(await q.locator('.days-min-timer, .task-action, [data-timer-tip]').count() === 0 && await q.locator('.days-out .days-task').count() === 1, `${T}: Smorgas Today: plain minutes, the same Not this week section`); await q.screenshot({ path: `${shots}/${T}-plain-app.png`, fullPage: true });
    await q.locator('.days-out .done-check').click(); await q.waitForTimeout(100); ok(await q.locator('.days-out').count() === 0 && await q.locator('.days-planned .days-task', { hasText: 'Sweep floors' }).count() === 1, `${T}: the X brings it back there`);
    await q.locator('.days-task', { hasText: 'Birthday gift' }).locator('.days-task-min').click(); await q.waitForTimeout(100); ok(await q.evaluate(() => findTask('gift').lastDone) === '2026-12-30', `${T}: a tap on the minutes there still ticks the row`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
