/* S352 (X, Back and a tap outside ask before dropping changes: `changed`, `askToSave` in js/dialogs.js) and S353, S357 (how much time she wants for
   tasks with company and on holidays: settings.awayWork, `awayWork`, `awayLeft`, `awayMinutes` in js/calendar.js, `awayNote`, `saveAwayTimes` in js/setlists.js).
   Fixed clock (Mon 2026-12-21). Run from the repo root: node tests/awaytime_check.js */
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
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    await p.clock.setFixedTime(new Date('2026-12-21T09:00:00')); await p.goto(`${base}/${page}`);
    const wait = (n = 260) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), title = async () => await p.locator('.form-dialog').count() ? top().locator('.form-dialog-title').innerText() : '', raw = () => p.evaluate(() => JSON.stringify(appData)), shot = n => N === 'index' && p.screenshot({ path: `${shots}/${n}-360.png` });
    const x = async () => { await top().locator('[data-dialog-act=cancel]').click(); await wait(); }, back = async () => { await p.goBack(); await wait(); }, outside = async () => { await p.mouse.click(3, 3); await wait(); }, ask = async a => { await top().locator(`[data-ask=${a}]`).click(); await wait(450); };
    const depth = () => p.evaluate(() => [openDialogs.length, history.state?.taskPlannerDialog || 0].join()), sw = id => top().locator(`[data-set-switch=${id}]`), open = async k => { await p.evaluate(k => k === 'holidays' ? void openHolidays() : void openTaskSettings(k), k); await wait(); };
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; for (let i = 0; i < 14; i++) d.tasks.push(makeTask({ id: 't' + i, name: 'Task ' + i, minutes: 30, lastDone: '2026-12-0' + (1 + i % 9) })); d.tasks.push(makeTask({ id: 'must', name: 'Must', minutes: 30, mustDo: true, lastDone: '2026-12-01' }), makeTask({ id: 'fri', name: 'Friday mopping', minutes: 20, kind: 'pinned', days: [4], pinnedDay: 4, lastDone: '2026-12-01' })); }); undoStack.length = 0; showView('tasks'); });

    // S352
    const first = await raw(); const S = 'Save your changes?', W = 'Company, trips and holidays';
    for (const [name, leave] of [['X', x], ['Back', back], ['outside', outside]]) {
      await open('off'); await leave(); ok(await title() === '' && await depth() === '0,0', `${N}: ${name} with no change just closes`);
      await open('off'); await sw('t1').click(); await sw('t1').click(); await leave(); ok(await title() === '', `${N}: ${name}, a switch put back is no change`);
      await open('off'); await top().locator('[data-off-tab=noTrips]').click(); await sw('t1').click(); await top().locator('[data-off-tab=noCompany]').click(); await leave(); ok(await title() === S && await depth() === '2,2', `${N}: ${name} asks, for a change on another tab too (${await depth()})`); if (name === 'X') await shot('aw-ask');
      await ask('stay'); ok(await title() === W && await depth() === '1,1', `${N}: ${name}, Keep editing goes back`); await top().locator('[data-off-tab=noTrips]').click(); ok(await sw('t1').isChecked(), `${N}: with the change still there`);
      await leave(); await back(); ok(await title() === W && await depth() === '1,1', `${N}: ${name}, Back on the question too`);
      await leave(); await ask('drop'); ok(await title() === '' && await depth() === '0,0' && await raw() === first, `${N}: ${name}, Don’t save drops it`);
      await open('off'); await sw('t1').click(); await leave(); await ask('save'); ok(await title() === '' && await depth() === '0,0' && await p.evaluate(() => findTask('t1').noCompany === true && undoStack.length === 1), `${N}: ${name}, Save saves it as one step`); await p.evaluate(() => undoChange());
      ok(await raw() === first || await p.evaluate(() => !findTask('t1').noCompany), `${N}: and Undo`); await p.evaluate(f => { appData = JSON.parse(f); undoStack.length = 0; renderView(); }, first);
    }
    await open('off'); await sw('t1').click(); await x(); await p.evaluate(() => history.go(-2)); await wait(); ok(await title() === W && await depth() === '1,1', `${N}: two steps back at once never loses the changes (${await depth()})`); await x(); await ask('drop');
    for (const [k, change] of [['must', () => top().locator('[data-full-task=t1] [data-full-pick]').last().click()], ['time', () => top().locator('[data-set-time=t1]').fill('45')], ['outdoor', () => sw('t1').click()], ['holidays', () => top().locator('[data-holiday=mlk]').click()]]) {
      await open(k); await x(); ok(await title() === '', `${N}: ${k}, no change, no question`); await open(k); await change(); await x(); ok(await title() === S, `${N}: ${k} asks`); await ask('drop'); ok(await raw() === first && await depth() === '0,0', `${N}: ${k}, Don’t save`);
      await open(k); await change(); await x(); await ask('save'); ok(await raw() !== first && await depth() === '0,0', `${N}: ${k}, Save`); await p.evaluate(f => { appData = JSON.parse(f); undoStack.length = 0; renderView(); }, first);
    }
    await p.evaluate(() => { commitChange('x', d => { d.settings.showWho = true; d.people.push(touch({ id: 'eva', name: 'Eva', kind: 'adult' })); }); undoStack.length = 0; }); await wait();
    await open('who'); await x(); ok(await title() === '', `${N}: who, no change`); await open('who'); if (await top().locator('[data-who-task=t1] [data-who-pick]').count() > 1) { await top().locator('[data-who-task=t1] [data-who-pick]').last().click(); await x(); ok(await title() === S, `${N}: who asks`); await ask('drop'); } else { ok(false, `${N}: no second person`); await x(); }
    await open('time'); await top().locator('[data-set-time=t1]').fill('9999'); await x(); await ask('save'); ok(await title() === 'How long tasks take' && /\S/.test(await top().locator('.form-dialog-error').innerText()), `${N}: Save with a wrong number stays open and says why`); await x(); await ask('drop');
    await p.evaluate(() => openTaskDialog(findTask('t1'))); await wait(); await top().locator('[data-field=name]').fill('Other'); await x(); ok(await title() === '', `${N}: other windows don't ask`);

    // S353, S357
    await p.evaluate(f => { appData = JSON.parse(f); undoStack.length = 0; }, first);
    const set = (awayWork, minutes, company = false, more = {}) => p.evaluate(([f, a, m, c, s]) => { const d = JSON.parse(f); if (a) d.settings.awayWork = a; Object.assign(d.settings, s); if (m) d.settings.dayTimes = { on: true, minutes: Array.isArray(m) ? m : Array(7).fill(m) }; if (c) d.events.push(touch({ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-22', endDate: '2026-12-22', repeat: 'none', done: {} })); appData = d; replanFromToday(appData); renderView(); undoStack.length = 0; }, [first, awayWork, minutes, company, more]);
    const on = d => p.evaluate(d => appData.week.entries.filter(e => e.day === d && !e.skipped).map(e => e.taskId).sort().join(), d), room = date => p.evaluate(date => { const n = dayRoom(appData, date, appData.week.nudge) - busyMinutesOn(appData, date); return n === -Infinity ? 'none' : n; }, date), work = () => p.evaluate(() => [awayWork(appData, 'company'), awayWork(appData, 'holidays')].join()), mins = d => p.evaluate(d => appData.week.entries.filter(e => e.day === d && !e.skipped).reduce((n, e) => n + entryMinutes(appData, e), 0), d);
    // What was there before carries over
    for (const [m, old, want] of [[null, {}, '0,0'], [90, {}, '0,0'], [120, {}, '0,0'], [180, {}, '60,60'], [[60, 60, 120, 120, 120, 240, 240], {}, '0,0'], [150, { awayTime: { company: 0, holidays: 'day' } }, 'usual,0'], [150, { awayTime: { company: 60, holidays: 90 } }, '90,60'], [150, { awayTime: { company: 'junk' } }, '30,30'], [150, { awayWork: { company: 7 } }, '30,30']]) { await set(null, m, true, old); ok(await work() === want, `${N}: ${JSON.stringify(m)} ${JSON.stringify(old)} starts at ${want} (${await work()})`); }
    await set(null, 120, true); ok(await on(1) === '' && await on(4) === 'fri', `${N}: 2-hour days: nothing with company, the set day on Christmas, as before (${await on(1)}|${await on(4)})`);
    for (const m of [60, null]) for (const w of [30, 0]) { await set({ company: w, holidays: w }, m, true); const n = [await mins(1), await mins(4)]; ok(n[0] <= w && n[1] <= Math.max(20, w) && (w === 0 || !m || n[0] === 30), `${N}: ${w} minutes wanted, own times ${m}: never more (${n})`); }
    await set({ company: 30, holidays: 'usual' }, 60, true); ok(await room('2026-12-22') === 30 && await room('2026-12-25') === 60 && await mins(1) === 30, `${N}: half an hour with company, the usual time on holidays (${await mins(1)})`);
    await set({ company: 240 }, 90, true); ok(await room('2026-12-22') === 90, `${N}: never more than the day's own time`);
    await set({ company: 60 }, 120, true); for (const g of ['busy', 'light']) { await p.evaluate(g => { appData.week = replanWeek(appData, appData.week, todayString(), g); }, g); ok(await room('2026-12-22') === 60 && await mins(1) <= 60, `${N}: an hour in a ${g} week too (${await room('2026-12-22')}, ${await mins(1)})`); }
    await set({ company: 60 }, 150, true); await p.evaluate(() => { appData.events.push(touch({ id: 'ap', kind: 'busy', name: 'Dentist', date: '2026-12-22', start: '09:00', end: '10:00', busy: 60, repeat: 'none' })); }); ok(await room('2026-12-22') === 60, `${N}: an appointment that leaves enough changes nothing`); await p.evaluate(() => { appData.events.at(-1).busy = 120; }); ok(await room('2026-12-22') === 30, `${N}: a long one leaves what is left`);
    await p.evaluate(() => { appData.events = [touch({ id: 'wk', kind: 'company', name: 'All week', date: '2026-12-21', endDate: '2026-12-27', repeat: 'none', done: {} })]; appData.settings.awayWork = { company: 0 }; replanFromToday(appData); });
    ok(await p.evaluate(() => { const l = appData.week.entries.filter(e => !e.skipped).map(e => e.taskId); return l.includes('must') && l.includes('fri') && !l.some(i => /^t\d/.test(i)); }), `${N}: a whole week of none: only the set day and Must do`);
    await set({ company: 90, holidays: 60 }, 150); await p.evaluate(() => appData.events.push(touch({ id: 'x', kind: 'company', name: 'Both', date: '2026-12-25', endDate: '2026-12-25', repeat: 'none', done: {} }))); ok(await room('2026-12-25') === 60, `${N}: both on one day: the shorter time`);
    await set({ company: 'usual' }, 150, true); await p.evaluate(() => { const e = appData.week.entries.find(e => /^t\d/.test(e.taskId)); e.day = 1; findTask(e.taskId).noCompany = true; window.kept = e.id; easeBusyDays(appData, todayString()); }); ok(await p.evaluate(() => { const e = appData.week.entries.find(e => e.id === kept); return !e || e.skipped || e.day !== 1; }), `${N}: at the usual time, a task that stays off company still leaves`);

    // The window
    const field = () => top().locator('[data-field=away-time]'), note = async () => await top().locator('[data-away-note]').count() ? top().locator('[data-away-note]').innerText() : '', pick = async t => { await field().click(); await wait(); await top().getByText(t, { exact: true }).click(); await wait(); }, only = 'Only Must do tasks, daily tasks and ones with a set day or date are planned, even if others are on.';
    await set(null, 120, true); await open('off'); ok(/None/.test(await field().innerText()) && await note() === only && /How much time do you want for tasks while company’s here\?/.test(await top().innerText()), `${N}: asks how much time she wants, and says what None leaves (${await note()})`); await shot('aw-none');
    await top().locator('[data-off-tab=noTrips]').click(); ok(await field().count() === 0, `${N}: not on Trips`); await top().locator('[data-off-tab=noCompany]').click();
    await field().click(); await wait(); ok((await top().locator('.choice-option').allInnerTexts()).map(t => t.trim()).join() === 'None,15 minutes,30 minutes,45 minutes,1 hour,1½ hours,2 hours,3 hours,4 hours,My usual time', `${N}: the choices`); await shot('aw-choices'); await top().getByText('1 hour', { exact: true }).click(); await wait();
    ok(/1 hour/.test(await field().innerText()) && await note() === '', `${N}: no line with an hour`); await shot('aw-hour'); await top().locator('[data-off-tab=noHolidays]').click(); ok(/None/.test(await field().innerText()) && /tasks on holidays\?/.test(await top().innerText()), `${N}: holidays have their own`); await shot('aw-holidays'); await pick('My usual time'); ok(await note() === '', `${N}: nor with the usual time`);
    await x(); ok(await title() === S, `${N}: a new time counts as a change`); await ask('stay'); await top().locator('[aria-label=Save]').click(); await wait(450); ok(await p.evaluate(() => JSON.stringify(appData.settings.awayWork) === '{"company":60,"holidays":"usual"}' && undoStack.length === 1), `${N}: saved, one step`);
    await p.evaluate(() => undoChange()); ok(await p.evaluate(() => !appData.settings.awayWork), `${N}: Undo`);
    await set({ holidays: 'usual' }, 150); const before = await on(4); await open('off'); await top().locator('[data-off-tab=noHolidays]').click(); await pick('None'); await top().locator('[aria-label=Save]').click(); await wait(450); ok(before !== 'fri' && await on(4) === 'fri', `${N}: less time clears Christmas this week right away (${before} to ${await on(4)})`);
    await set({ company: 15 }, 120, false, {}); await p.evaluate(() => { appData.settings.dayTimes.daily = true; appData.tasks.push(makeTask({ id: 'day', name: 'Daily', minutes: 20, kind: 'always', days: [0, 1, 2, 3, 4, 5, 6] })); }); await open('off'); ok(await note() === 'Your daily tasks already take all of that.', `${N}: says when daily tasks use it up (${await note()})`);
    await top().locator('input[data-action-input=set-list]').fill('Task 1'); ok(await field().count() === 0, `${N}: out of the way of a search`); await top().locator('input[data-action-input=set-list]').fill(''); ok(await top().locator('.form-dialog-body').evaluate(e => e.scrollWidth <= e.clientWidth), `${N}: fits at 360px`); await x();
    await set({ holidays: 90 }, 120); await open('holidays'); ok(/They get up to 1½ hours of tasks\./.test(await top().innerText()), `${N}: the holiday list says the time`); await shot('aw-list'); await x();
    const saved = await p.evaluate(() => JSON.stringify(normalizeData(JSON.parse(JSON.stringify(appData))).settings.awayWork)); ok(saved === '{"holidays":90}', `${N}: a backup keeps it`);
    ok(!errors.length, `${N}: no page errors ${errors}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
