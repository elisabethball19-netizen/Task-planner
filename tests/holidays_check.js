/* Logic checks for S341 holidays (js/holidays.js): the dates, fewer tasks on a holiday that is on, what she set herself wins, the window from
   Settings, S343 tasks that stay off holidays (task.noHolidays: the third tab of Company, trips and holidays, Edit task), her own holidays, Undo, nothing handed to Meal Rotation. Fixed clock. Run from the repo root: node tests/holidays_check.js */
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
    p.setDefaultTimeout(5000); await p.clock.setFixedTime(new Date('2026-12-21T09:00:00')); await p.goto(`${base}/${page}`);
    const wait = (n = 250) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), shot = n => p.screenshot({ path: `${shots}/${N}-hol-${n}.png` });
    // Dates (checked against published calendars)
    const dates = await p.evaluate(() => Object.fromEntries([2026, 2027, 2028].map(y => [y, HOLIDAYS.map(h => `${h.id}=${h.on(y).slice(5)}`).join(' ')])));
    ok(dates[2026] === 'newyear=01-01 mlk=01-19 valentine=02-14 presidents=02-16 stpatrick=03-17 goodfriday=04-03 easter=04-05 mothers=05-10 memorial=05-25 juneteenth=06-19 fathers=06-21 july4=07-04 labor=09-07 columbus=10-12 halloween=10-31 veterans=11-11 thanksgiving=11-26 blackfriday=11-27 xmaseve=12-24 xmas=12-25 nye=12-31', `${N}: 2026 (${dates[2026]})`);
    ok(/mlk=01-18 .*presidents=02-15 .*goodfriday=03-26 easter=03-28 mothers=05-09 memorial=05-31 .*fathers=06-20 .*labor=09-06 columbus=10-11 .*thanksgiving=11-25/.test(dates[2027]) && /easter=04-16 .*memorial=05-29 .*thanksgiving=11-23/.test(dates[2028]), `${N}: 2027 and 2028`);
    ok(await p.evaluate(() => [[2024, '03-31'], [2025, '04-20'], [2029, '04-01'], [2030, '04-21'], [2038, '04-25']].every(([y, d]) => easterSunday(y).slice(5) === d)), `${N}: Easter in other years`);
    ok(await p.evaluate(() => holidaysOn(emptyData(), '2026-12-25').join() === 'Christmas Day' && !holidaysOn(emptyData(), '2026-12-31').length && HOLIDAYS.filter(h => h.first).length === 6), `${N}: six on at the start`);
    // A holiday plans less, and what she set wins
    const n = await p.evaluate(() => {
      const base = set => ({ ...emptyData(), tasks: Array.from({ length: 60 }, (_, i) => makeTask({ id: 'q' + i, name: 'T' + i, minutes: 5, lastDone: '2026-11-01' })), settings: set });
      const count = set => makeWeekPlan(base(set), '2026-12-21').entries.filter(e => e.day === 4).length, k = x => ({ dayKinds: { weekly: {}, dates: { '2026-12-25': x } } }), off = { holidays: { picks: { xmas: false, xmaseve: false } } };
      const load = (base, off) => {
        const co = touch({ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-25', endDate: '2026-12-25', repeat: 'none', done: {} }), D = '2026-12-25', per = d => JSON.stringify([0, 1, 2, 3, 4, 5, 6].map(x => makeWeekPlan(d, '2026-12-21').entries.filter(e => e.day === x).length)), only = { holidays: { picks: { xmaseve: false } } };
        const times = m => ({ dayTimes: { on: true, minutes: [0, 0, 0, 0, m, 0, 0] }, ...(m > 120 ? { awayWork: { holidays: 30 } } : {}) }), withTimes = m => makeWeekPlan({ ...base({ ...only, ...times(m) }), tasks: [...base({}).tasks, makeTask({ id: 'set', name: 'Set', minutes: 5, kind: 'pinned', days: [4], pinnedDay: 4, lastDone: '2026-12-18' })] }, '2026-12-21').entries.filter(e => e.day === 4).map(e => e.taskId === 'set' ? 'set' : 'x').join();
        return { kind: dayKindOn(base({}), D), mins: awayLeft(base(only), D), both: awayLeft({ ...base(only), events: [co] }, D), none: busyMinutesOn(base(off), D), same: per(base(only)) === per({ ...base(off), events: [co], prepLists: [{ id: 'none', kind: 'company', prep: [], keep: [] }] }), two: withTimes(120), four: withTimes(150).split(',').length };
      };
      return { on: count({}), off: count(off), ...load(base, off), feb: holidaysOn(base({ holidays: { own: [{ id: 'q', name: 'Leap', day: '02-29' }] } }), '2027-02-28').join(), feb28: holidaysOn(base({ holidays: { own: [{ id: 'q', name: 'Leap', day: '02-29' }] } }), '2028-02-28').length };
    });
    ok(n.on < n.off, `${N}: fewer tasks on Christmas, not more (${n.on} instead of ${n.off})`);
    ok(n.kind === 'normal' && n.mins === 0 && n.both === 0 && n.none === 0 && n.same, `${N}: S357 no time for tasks at the start, the same plan as with company (${JSON.stringify(n)})`); ok(n.two === 'set' && n.four === 6, `${N}: with 2 hours of her own time only the set-day task, with half an hour wanted, half an hour`); ok(n.feb === 'Leap' && !n.feb28, `${N}: Feb 29`);
    // An open week isn't changed by itself
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.settings.holidays = { picks: { xmas: false, xmaseve: false } }; for (let i = 0; i < 40; i++) d.tasks.push(makeTask({ id: 't' + i, name: 'Task ' + i, minutes: 5, lastDone: '2026-11-01' })); d.week = replanWeek({ ...d, week: d.week }, d.week || makeWeekPlan(d, '2026-12-21'), '2026-12-21'); }); });
    const on = day => p.evaluate(d => appData.week.entries.filter(e => e.day === d && !e.skipped).map(e => e.taskId).sort().join(), day);
    await p.evaluate(() => { const id = appData.week.entries.find(e => e.day !== 4).id; commitChange('m', d => rescheduleEntry(d, id, '2026-12-25', '2026-12-21')); }); const mine = await p.evaluate(() => appData.week.entries.find(e => e.day === 4 && e.picked).taskId), full = await on(4);
    await p.evaluate(() => { const id = appData.settings; commitChange('y', d => { delete d.settings.holidays; }); refreshWeek(); renderView(); }); ok(await on(4) === full, `${N}: the week already planned stays as it is`);
    await p.evaluate(() => { commitChange('y', d => { d.settings.holidays = { picks: { xmas: false, xmaseve: false } }; }); undoStack = []; showView('week'); });
    // The window
    await p.evaluate(() => openHolidays()); await wait();
    const rows = () => top().locator('.tl-title').allInnerTexts(); ok((await rows()).length === 21 && (await rows()).slice(0, 4).join() === 'Christmas Eve,Christmas Day,New Year’s Eve,New Year’s Day', `${N}: all of them, the next one first (${(await rows()).slice(0, 4)})`);
    const sw = id => top().locator(`[data-holiday=${id}]`); ok(!(await sw('xmas').isChecked()) && await sw('newyear').isChecked() && !(await sw('halloween').isChecked()), `${N}: the switches`); await shot('list');
    await sw('halloween').click(); await p.goBack(); await wait(); await top().locator('[data-ask=drop]').click(); await wait(450); ok(await p.evaluate(() => !undoStack.length && !appData.settings.holidays.picks.halloween), `${N}: Back, then Don’t save, changes nothing`);
    const open = async () => { await p.evaluate(() => openHolidays()); await wait(); }, save = async () => { await top().locator('[aria-label=Save]').click(); await wait(320); };
    await open(); await save(); ok(await p.evaluate(() => !undoStack.length), `${N}: saved without a change makes no step`);
    await open(); await sw('xmas').click(); await save(); const less = await on(4);
    ok(less.split(',').length < full.split(',').length && less.includes(mine) && await p.evaluate(() => undoStack.length === 1 && !('xmas' in appData.settings.holidays.picks)), `${N}: turned on, Friday gets fewer and keeps the one she put there (${full.split(',').length} to ${less.split(',').length})`);
    await p.evaluate(() => undoChange()); ok(await on(4) === full, `${N}: one Undo takes it back`); await p.evaluate(() => redoChange());
    await open(); await sw('halloween').click(); const wk = await p.evaluate(() => JSON.stringify(appData.week)); await save(); ok(await p.evaluate(() => JSON.stringify(appData.week)) === wk, `${N}: a holiday in another week leaves this one alone`);
    // Her own
    await open(); await top().locator('[aria-label="Add a holiday"]').click(); await wait(); await top().locator('[aria-label=Save]').click(); ok(/Type a name/.test(await top().textContent()), `${N}: needs a name`);
    await top().locator('[data-field=name]').fill("Mother's day"); await top().locator('[aria-label=Save]').click(); ok(/Choose a date/.test(await top().textContent()), `${N}: needs a date`);
    const date = async d => { await top().locator('[data-field=holiday-date]').click(); await wait(); await top().locator(`[data-date="${d}"]`).click(); await top().locator('[aria-label="Use this date"]').click(); await wait(); };
    await date('2026-12-23'); ok(/December 23/.test(await top().locator('[data-field=holiday-date]').innerText()), `${N}: shows the date`); await top().locator('[aria-label=Save]').click(); ok(/already on the list/.test(await top().textContent()), `${N}: not twice`);
    await top().locator('[data-field=name]').fill('Family reunion with all the cousins at Grandma’s cabin'); await shot('add'); await top().locator('[aria-label=Save]').click(); await wait(); await shot('own'); await save();
    ok(await p.evaluate(() => holidaysOn(appData, '2027-12-23').length === 1 && awayLeft(appData, '2026-12-23') === 0 && appData.settings.holidays.own[0].changedAt > 0), `${N}: her own comes back every year, on from the start`);
    await open(); await top().locator('[data-own-holiday]').click(); await wait(); await top().locator('[data-field=name]').fill('Reunion'); await top().locator('[aria-label=Save]').click(); await wait(); ok((await rows())[0] === 'Reunion', `${N}: renamed`); await save();
    ok(await p.evaluate(() => holidaysOn(appData, '2026-12-23').join()) === 'Reunion', `${N}: and kept its date`);
    // On the days
    await p.evaluate(() => showView('week')); await wait(); ok(await p.locator('.day-card[data-day="4"] .day-kind-line').innerText().then(t => t.toLowerCase()) === 'christmas day', `${N}: its name on This Week`); await p.locator('.day-card[data-day="4"]').scrollIntoViewIfNeeded(); await shot('week');
    await p.click('[data-action=day-kind][data-day="4"]'); await wait(); ok(await p.isChecked('.form-dialog input[value=normal]') && /Christmas Day: only Must do tasks, daily tasks/.test(await top().innerText()), `${N}: its window says so`); await shot('day');
    await top().locator('.choice-option', { hasText: 'Busy day' }).click(); await top().locator('[aria-label="Save day"]').click(); await wait(); ok(await p.evaluate(() => dayKindOn(appData, '2026-12-25')) === 'busy' && /christmas day · busy day/i.test(await p.locator('.day-card[data-day="4"] .day-kind-line').innerText()), `${N}: she can make it a Busy day on top`);
    ok(await p.evaluate(() => { const d = calendarHandoff(appData, '2026-12-21').days; return !d['2026-12-23']?.dayKind && !d['2026-12-24']?.dayKind; }), `${N}: Smorgas Board doesn't get a holiday as a busy day`);
    await p.evaluate(() => showView('today')); await wait(); await p.click('.coming-square[data-date="2026-12-23"]'); await wait(); ok(/Reunion/.test(await p.locator('.coming-day .days-head').innerText()) && await p.locator('.coming-day [data-nudge=busy]').getAttribute('aria-pressed') === 'false', `${N}: its name under Coming up, Busy day not pressed`); await shot('coming');
    await p.evaluate(() => openPlanAhead('2026-12-25')); await wait(); ok(/Christmas Day/i.test(await top().locator('[data-day-plans]').innerText()), `${N}: its name in Plan ahead`); await shot('plan'); await p.goBack(); await wait();
    // Delete, and Settings
    await open(); await top().locator('[data-own-holiday]').click(); await wait(); await top().locator('[aria-label="Delete holiday"]').click(); await wait(); ok(!(await rows()).includes('Reunion'), `${N}: deleted from the list`); await save(); ok(await p.evaluate(() => !appData.settings.holidays.own.length), `${N}: and saved`);
    await p.evaluate(() => undoChange()); ok(await p.evaluate(() => appData.settings.holidays.own.length === 1), `${N}: Undo brings it back`);
    await p.click('#settings'); await wait(); await p.click('[data-settings-group=week]>summary'); await wait(); await shot('settings'); await p.click('#holidaysLink'); await wait(); ok(await top().locator('[data-holiday]').count() === 22, `${N}: the same window from Settings`); await p.goBack(); await wait();
    // S343: tasks that stay off holidays
    const m = await p.evaluate(() => {
      const T = f => makeTask({ minutes: 5, lastDone: '2026-11-20', noHolidays: true, ...f }), d = { ...emptyData(), tasks: [...Array.from({ length: 30 }, (_, i) => T({ id: 'r' + i, name: 'R' + i })), T({ id: 'w', name: 'W', kind: 'pinned', days: [4], pinnedDay: 4 }), T({ id: 'mo', name: 'M', kind: 'interval', startDate: '2026-11-25', every: 1, unit: 'month' }), T({ id: 'dy', name: 'D', kind: 'always' })] };
      const w = makeWeekPlan(d, '2026-12-21'), has = (id, on) => w.entries.filter(e => e.taskId === id && !e.skipped).map(e => e.day).join(), free = { ...d, tasks: d.tasks.map(t => ({ ...t, noHolidays: undefined })) }, w2 = makeWeekPlan(free, '2026-12-21');
      const none = { ...d, settings: { holidays: { picks: { xmas: false, xmaseve: false } } } }, w3 = makeWeekPlan(none, '2026-12-21');
      return { rough: w.entries.filter(e => [3, 4].includes(e.day) && !e.skipped).length, all: w.entries.length, set: has('w'), month: has('mo'), before: w2.entries.filter(e => e.day === 4).length, off: w3.entries.filter(e => e.taskId === 'w' && e.day === 4).length, daily: everyDayTasks(d, '2026-12-25').filter(everyDayFilter(d, '2026-12-25')).length, dailyNext: everyDayTasks(d, '2026-12-26').filter(everyDayFilter(d, '2026-12-26')).length };
    });
    ok(m.rough === 0 && m.all > 5 && m.before > 0, `${N}: none of them on the holidays (${JSON.stringify(m)})`); ok(m.set === '' && m.month === '5', `${N}: a weekly one waits for its next turn, a monthly one goes on the day after`); ok(m.off === 1, `${N}: only on holidays that are on`); ok(m.daily === 0 && m.dailyNext === 1, `${N}: a daily task skips the holiday only`);
    await p.evaluate(() => { commitChange('z', d => { delete d.settings.dayKinds; d.settings.holidays = { picks: {} }; d.tasks.push(makeTask({ id: 'fri', name: 'Friday mopping', minutes: 5, kind: 'pinned', days: [4], pinnedDay: 4, lastDone: '2026-12-18' })); d.week = replanWeek(d, d.week, '2026-12-21'); }); undoStack = []; showView('tasks'); }); const start = await on(4), un = start.split(',').filter(x => x !== mine);
    await p.locator('[data-action=task-settings]').click(); await wait(); await shot('menu'); ok(await top().locator('[data-task-settings]').count() === 7 && await top().locator('[data-task-settings=off]').innerText() === 'Company, trips and holidays', `${N}: no Holidays row, one name for all three`); await top().locator('[data-task-settings=off]').click(); await wait();
    const tabs = await top().locator('[data-off-tab]').evaluateAll(l => l.map(b => { const r = b.getBoundingClientRect(); return [b.textContent, b.scrollWidth <= b.clientWidth, Math.round(r.top + r.height), Math.round(r.right)]; })); ok(tabs.map(t => t[0]).join() === 'Company,Trips,Holidays' && tabs.every(t => t[1] && t[3] <= 340) && Math.abs(tabs[0][2] - tabs[2][2]) < 3, `${N}: three tabs on one row (${JSON.stringify(tabs)})`);
    await top().locator('[data-off-tab=noHolidays]').click(); await wait(); ok(await top().locator('[data-set-switch]:not(:checked)').count() === 0, `${N}: all on at first`); await shot('tab');
    for (const id of un) await top().locator(`[data-set-switch="${id}"]`).click(); await save(); const left = await on(4);
    ok(un.includes('fri') && left.split(',').every(x => !un.includes(x)) && await p.evaluate(ids => undoStack.length === 1 && ids.every(id => findTask(id).noHolidays), un), `${N}: turned off, they leave Christmas, one Undo step (${start} to ${left})`);
    await p.evaluate(() => openTaskDialog(findTask('fri'))); await wait(); const sw2 = top().locator('[data-field=noHolidays]'); ok(await sw2.isChecked() && /Don’t schedule on holidays/.test(await top().innerText()), `${N}: the same switch in Edit task`); await sw2.scrollIntoViewIfNeeded(); await shot('edit'); await sw2.click(); await save(); ok(await p.evaluate(() => !('noHolidays' in findTask('fri'))) && (await on(4)).split(',').includes('fri'), `${N}: switched off there, it is back on Friday`);
    await p.evaluate(() => { undoChange(); undoChange(); }); ok(await on(4) === start, `${N}: Undo`); await p.evaluate(() => { redoChange(); });
    await open(); await sw('xmas').click(); await save(); ok((await on(4)).split(',').includes('fri'), `${N}: Christmas turned off in Settings: the Friday task is there again`); await open(); await sw('xmas').click(); await save(); ok(!(await on(4)).split(',').includes('fri'), `${N}: and on: gone again`);
    ok(!errors.length, `${N}: no errors ${errors.join('; ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
