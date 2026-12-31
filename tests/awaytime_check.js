/* S350 (X, Back and a tap outside ask before dropping changes: `changed`, `askToSave` in js/dialogs.js) and S351 (how much time company and
   holidays take up: settings.awayTime, `awayTime`, `awayMinutes` in js/calendar.js, `awayNote`, `saveAwayTimes` in js/setlists.js).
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

    // S350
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

    // S351
    await p.evaluate(f => { appData = JSON.parse(f); undoStack.length = 0; }, first);
    const set = (awayTime, minutes, company = false) => p.evaluate(([f, a, m, c]) => { const d = JSON.parse(f); if (a) d.settings.awayTime = a; if (m) d.settings.dayTimes = { on: true, minutes: Array.isArray(m) ? m : Array(7).fill(m) }; if (c) d.events.push(touch({ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-22', endDate: '2026-12-22', repeat: 'none', done: {} })); appData = d; replanFromToday(appData); renderView(); undoStack.length = 0; }, [first, awayTime, minutes, company]);
    const on = d => p.evaluate(d => appData.week.entries.filter(e => e.day === d && !e.skipped).map(e => e.taskId).sort().join(), d), busy = date => p.evaluate(date => { const n = busyMinutesOn(appData, date); return n === Infinity ? 'all' : n; }, date);
    await set(null, 150, true); const usual = [await on(1), await on(4)]; ok(await busy('2026-12-22') === 120 && await busy('2026-12-25') === 120, `${N}: 2 hours at first`);
    await set({ company: 120, holidays: 120 }, 150, true); ok([await on(1), await on(4)].join('|') === usual.join('|'), `${N}: picking 2 hours is the same plan`);
    await set({ company: 0 }, 150, true); const none = await on(1); ok(await busy('2026-12-22') === 0 && await busy('2026-12-25') === 120 && none.split(',').length > usual[0].split(',').length, `${N}: company takes nothing, holidays still do: more on that day (${none})`);
    await set({ holidays: 'day' }, 150); ok(await on(4) === 'fri' && await busy('2026-12-25') === 'all', `${N}: a holiday that takes the whole day keeps only the set day (${await on(4)})`);
    await set({ holidays: 'day' }, null); ok(await on(4) === 'fri', `${N}: the same without her own times (${await on(4)})`);
    await p.evaluate(() => { const c = appData.events.find(e => e.id === 'co'); if (c) appData.events = []; appData.events.push(touch({ id: 'wk', kind: 'company', name: 'All week', date: '2026-12-21', endDate: '2026-12-27', repeat: 'none', done: {} })); appData.settings.awayTime = { company: 'day' }; replanFromToday(appData); });
    ok(await p.evaluate(() => { const l = appData.week.entries.filter(e => !e.skipped).map(e => e.taskId); return l.includes('must') && l.includes('fri') && !l.some(i => /^t\d/.test(i)); }), `${N}: a whole week of it: only the set day and Must do`);
    await set({ company: 60, holidays: 90 }, 150); await p.evaluate(() => appData.events.push(touch({ id: 'x', kind: 'company', name: 'Both', date: '2026-12-25', endDate: '2026-12-25', repeat: 'none', done: {} }))); ok(await busy('2026-12-25') === 90, `${N}: both on one day: the longer one, once`);
    await p.evaluate(() => { appData.settings.awayTime = { company: 'junk' }; }); ok(await busy('2026-12-25') === 120, `${N}: anything odd counts as 2 hours`);
    await p.evaluate(() => { appData.settings.awayTime = { company: 0 }; appData.events = [touch({ id: 'co', kind: 'company', name: 'G', date: '2026-12-22', endDate: '2026-12-22', repeat: 'none', done: {} })]; const e = appData.week.entries.find(e => /^t\d/.test(e.taskId)); e.day = 1; findTask(e.taskId).noCompany = true; window.kept = e.id; easeBusyDays(appData, todayString()); }); ok(await p.evaluate(() => { const e = appData.week.entries.find(e => e.id === kept); return !e || e.skipped || e.day !== 1; }), `${N}: with none taken, a task that stays off company still leaves`);

    // The window
    const field = () => top().locator('[data-field=away-time]'), note = async () => await top().locator('[data-away-note]').count() ? top().locator('[data-away-note]').innerText() : '', pick = async t => { await field().click(); await wait(); await top().locator('.choice-option', { hasText: t }).first().click(); await wait(); };
    await set(null, null, true); await open('off'); ok(/2 hours/.test(await field().innerText()) && await note() === '', `${N}: 2 hours, no line without her own times`); await top().locator('[data-off-tab=noTrips]').click(); ok(await field().count() === 0, `${N}: not on Trips`); await x();
    await set(null, 90, true); await open('off'); ok(/no time/.test(await note()), `${N}: says the switches do nothing (${await note()})`); await shot('aw-none');
    await field().click(); await wait(); ok((await top().locator('.choice-option').allInnerTexts()).map(t => t.trim()).join() === 'None,30 minutes,1 hour,1½ hours,2 hours,3 hours,4 hours,The whole day', `${N}: the choices`); await shot('aw-choices'); await top().locator('.choice-option', { hasText: '1 hour' }).first().click(); await wait();
    ok(/1 hour/.test(await field().innerText()) && await note() === '', `${N}: with an hour there is time left`); await top().locator('[data-off-tab=noHolidays]').click(); ok(/2 hours/.test(await field().innerText()) && /no time/.test(await note()), `${N}: holidays have their own`); await pick('The whole day'); await shot('aw-holidays');
    await x(); ok(await title() === S, `${N}: a new time counts as a change`); await ask('stay'); await top().locator('[aria-label=Save]').click(); await wait(450); ok(await p.evaluate(() => JSON.stringify(appData.settings.awayTime) === '{"company":60,"holidays":"day"}' && undoStack.length === 1), `${N}: saved, one step`);
    ok(await on(4) === 'fri', `${N}: Christmas cleared this week right away (${await on(4)})`); await p.evaluate(() => undoChange()); ok(await p.evaluate(() => !appData.settings.awayTime), `${N}: Undo`);
    await set(null, [0, 60, 60, 60, 60, 240, 240]); await open('off'); ok(await note() === '“About every” tasks only fit on Saturday and Sunday. Your other days have no time left for them.', `${N}: some weekdays (${await note()})`); await shot('aw-some'); await top().locator('input[data-action-input=set-list]').fill('Task 1'); ok(await field().count() === 0, `${N}: out of the way of a search`); await top().locator('input[data-action-input=set-list]').fill(''); await pick('None'); ok(await top().locator('.form-dialog-body').evaluate(e => e.scrollWidth <= e.clientWidth), `${N}: fits at 360px`); await x(); await ask('drop');
    await set({ holidays: 90 }, 90); await open('holidays'); ok(/counts as 1½ hours taken/.test(await top().innerText()), `${N}: the holiday list says the time`); await shot('aw-list'); await x();
    const saved = await p.evaluate(() => JSON.stringify(normalizeData(JSON.parse(JSON.stringify(appData))).settings.awayTime)); ok(saved === '{"holidays":90}', `${N}: a backup keeps it`);
    ok(!errors.length, `${N}: no page errors ${errors}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
