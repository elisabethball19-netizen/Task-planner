/* Logic checks for S341 holidays (js/holidays.js): the dates, fewer tasks on a holiday that is on, what she set herself wins, the window from
   Settings and the three dots, her own holidays, Undo, nothing handed to Meal Rotation. Fixed clock. Run from the repo root: node tests/holidays_check.js */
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
      const base = set => ({ ...emptyData(), tasks: Array.from({ length: 60 }, (_, i) => makeTask({ name: 'T' + i, minutes: 5, lastDone: '2026-11-01' })), settings: set });
      const count = set => makeWeekPlan(base(set), '2026-12-21').entries.filter(e => e.day === 4).length, k = x => ({ dayKinds: { weekly: {}, dates: { '2026-12-25': x } } }), off = { holidays: { picks: { xmas: false, xmaseve: false } } };
      return { on: count({}), off: count(off), normal: dayKindOn(base(k('normal')), '2026-12-25'), light: dayKindOn(base(k('light')), '2026-12-25'), weekOff: dayKindOn(base({ dayKinds: { weekly: { 4: 'off' } } }), '2026-12-25'), weekLight: dayKindOn(base({ dayKinds: { weekly: { 4: 'light' } } }), '2026-12-25'), feb: holidaysOn(base({ holidays: { own: [{ id: 'q', name: 'Leap', day: '02-29' }] } }), '2027-02-28').join(), feb28: holidaysOn(base({ holidays: { own: [{ id: 'q', name: 'Leap', day: '02-29' }] } }), '2028-02-28').length };
    });
    ok(n.on < n.off && n.on > 0, `${N}: fewer tasks on Christmas, not more (${n.on} instead of ${n.off})`);
    ok(n.normal === 'normal' && n.light === 'light' && n.weekOff === 'off' && n.weekLight === 'busy', `${N}: her own day wins, a weekday without tasks stays without`); ok(n.feb === 'Leap' && !n.feb28, `${N}: Feb 29`);
    // An open week isn't changed by itself
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.settings.holidays = { picks: { xmas: false, xmaseve: false } }; for (let i = 0; i < 40; i++) d.tasks.push(makeTask({ id: 't' + i, name: 'Task ' + i, minutes: 5, lastDone: '2026-11-01' })); d.week = replanWeek({ ...d, week: d.week }, d.week || makeWeekPlan(d, '2026-12-21'), '2026-12-21'); }); });
    const on = day => p.evaluate(d => appData.week.entries.filter(e => e.day === d && !e.skipped).map(e => e.taskId).sort().join(), day);
    await p.evaluate(() => { const id = appData.week.entries.find(e => e.day !== 4).id; commitChange('m', d => rescheduleEntry(d, id, '2026-12-25', '2026-12-21')); }); const mine = await p.evaluate(() => appData.week.entries.find(e => e.day === 4 && e.picked).taskId), full = await on(4);
    await p.evaluate(() => { const id = appData.settings; commitChange('y', d => { delete d.settings.holidays; }); refreshWeek(); renderView(); }); ok(await on(4) === full, `${N}: the week already planned stays as it is`);
    await p.evaluate(() => { commitChange('y', d => { d.settings.holidays = { picks: { xmas: false, xmaseve: false } }; }); undoStack = []; showView('week'); });
    // The window, from the three dots
    await p.evaluate(() => showView('tasks')); await p.locator('[data-action=task-settings]').click(); await wait(); await shot('menu'); await top().locator('[data-task-settings=holidays]').click(); await wait();
    const rows = () => top().locator('.tl-title').allInnerTexts(); ok((await rows()).length === 21 && (await rows()).slice(0, 4).join() === 'Christmas Eve,Christmas Day,New Year’s Eve,New Year’s Day', `${N}: all of them, the next one first (${(await rows()).slice(0, 4)})`);
    const sw = id => top().locator(`[data-holiday=${id}]`); ok(!(await sw('xmas').isChecked()) && await sw('newyear').isChecked() && !(await sw('halloween').isChecked()), `${N}: the switches`); await shot('list');
    await sw('halloween').click(); await p.goBack(); await wait(); ok(await p.evaluate(() => !undoStack.length && !appData.settings.holidays.picks.halloween), `${N}: Back changes nothing`);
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
    ok(await p.evaluate(() => holidaysOn(appData, '2027-12-23').length === 1 && dayKindOn(appData, '2026-12-23') === 'busy' && appData.settings.holidays.own[0].changedAt > 0), `${N}: her own comes back every year, on from the start`);
    await open(); await top().locator('[data-own-holiday]').click(); await wait(); await top().locator('[data-field=name]').fill('Reunion'); await top().locator('[aria-label=Save]').click(); await wait(); ok((await rows())[0] === 'Reunion', `${N}: renamed`); await save();
    ok(await p.evaluate(() => holidaysOn(appData, '2026-12-23').join()) === 'Reunion', `${N}: and kept its date`);
    // On the days
    await p.evaluate(() => showView('week')); await wait(); ok(await p.locator('.day-card[data-day="4"] .day-kind-line').innerText().then(t => t.toLowerCase()) === 'christmas day', `${N}: its name on This Week`); await p.locator('.day-card[data-day="4"]').scrollIntoViewIfNeeded(); await shot('week');
    await p.click('[data-action=day-kind][data-day="4"]'); await wait(); ok(await p.isChecked('.form-dialog input[value=busy]') && await p.getAttribute('[data-day-repeat=date]', 'aria-pressed') === 'true', `${N}: its window has Busy day and this week only`); await shot('day');
    await top().locator('.choice-option', { hasText: 'Normal day' }).click(); await top().locator('[aria-label="Save day"]').click(); await wait(); ok(await p.evaluate(() => dayKindOn(appData, '2026-12-25')) === 'normal' && /normal day/i.test(await p.locator('.day-card[data-day="4"] .day-kind-line').innerText()), `${N}: she makes it a normal day`);
    ok(await p.evaluate(() => { const d = calendarHandoff(appData, '2026-12-21').days; return !d['2026-12-23']?.dayKind && !d['2026-12-24']?.dayKind; }), `${N}: Smorgas Board doesn't get a holiday as a busy day`);
    await p.evaluate(() => showView('today')); await wait(); await p.click('.coming-square[data-date="2026-12-23"]'); await wait(); ok(/Reunion/.test(await p.locator('.coming-day .days-head').innerText()) && await p.locator('.coming-day [data-nudge=busy]').getAttribute('aria-pressed') === 'true', `${N}: its name under Coming up`); await shot('coming');
    await p.click('.coming-day [data-nudge=busy]'); await wait(); ok(await p.evaluate(() => dayKindOn(appData, '2026-12-23')) === 'normal', `${N}: Busy day tapped off makes it normal`); await p.click('.coming-day [data-nudge=busy]'); await wait(); ok(await p.evaluate(() => dayKindOn(appData, '2026-12-23') === 'busy' && !appData.settings.dayKinds.dates['2026-12-23']), `${N}: and on again`);
    await p.evaluate(() => openPlanAhead('2026-12-25')); await wait(); ok(/Christmas Day/i.test(await top().locator('[data-day-plans]').innerText()), `${N}: its name in Plan ahead`); await shot('plan'); await p.goBack(); await wait();
    // Delete, and Settings
    await open(); await top().locator('[data-own-holiday]').click(); await wait(); await top().locator('[aria-label="Delete holiday"]').click(); await wait(); ok(!(await rows()).includes('Reunion'), `${N}: deleted from the list`); await save(); ok(await p.evaluate(() => !appData.settings.holidays.own.length), `${N}: and saved`);
    await p.evaluate(() => undoChange()); ok(await p.evaluate(() => appData.settings.holidays.own.length === 1), `${N}: Undo brings it back`);
    await p.click('#settings'); await wait(); await p.click('[data-settings-group=week]>summary'); await wait(); await shot('settings'); await p.click('#holidaysLink'); await wait(); ok(await top().locator('[data-holiday]').count() === 22, `${N}: the same window from Settings`); await p.goBack(); await wait();
    ok(!errors.length, `${N}: no errors ${errors.join('; ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
