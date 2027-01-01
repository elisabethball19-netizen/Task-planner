/* S175: appointments took over from busy days (kind 'busy' with start and end). Times, length, All day, order in the day list,
   older busy days, repeat, cancel, Back, Undo, reload, Smorgas Board's calendar, print, Today app. Fixed clock (Wed 2026-12-16).
   Run from the repo root: node tests/appointment_check.js */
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
const LONG = 'Orthodontist check-up for both kids and pick up the new retainers at the front desk afterwards';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const [T, file] of [['app', 'index.html'], ['test', 'test.html']]) {
    if (!fs.existsSync(path.join(root, file))) { ok(false, `${file} is there`); continue; }
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 }), p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/${file}`);
    const top = () => p.locator('.form-dialog').last(), f = n => top().locator(`[data-field=${n}]`), wait = () => p.waitForTimeout(120);
    const save = async () => { await top().locator('[aria-label=Save]').click(); await wait(); }, ev = name => p.evaluate(n => appData.events.find(e => e.name === n), name);
    const add = async () => { await p.evaluate(() => openEventDialog(null, '2026-12-16')); await wait(); };
    ok(await p.evaluate(() => [timesText('14:00', '15:30'), timesText('11:00', '13:05'), timesText('00:00', '12:00'), timesText('12:15', '12:45'), timesText('09:05', '09:20')].join()) === '2–3:30 PM,11 AM–1:05 PM,12 AM–12 PM,12:15–12:45 PM,9:05–9:20 AM', `${T}: times read well`);
    await p.evaluate(() => { const g = makeGroup('Home'); commitChange('x', d => { d.groups.push(g); for (let i = 0; i < 6; i++) d.tasks.push(makeTask({ groupId: g.id, name: 'Task ' + i, minutes: 20 })); d.week = makeWeekPlan(d, '2026-12-14');
      d.events.push(touch({ id: 'old', kind: 'busy', name: 'CT scan', date: '2026-12-16', endDate: null, repeat: 'none', repeatUntil: null, busy: 120, guests: null, extraPrep: [], done: {} })); }); renderView(); });
    // Errors, then the end follows the start
    await add();
    ok((await top().locator('.radio-picks').first().innerText()).replace(/\s+/g, ' ') === 'Appointment Trip Company Birthday', `${T}: Busy day is now Appointment`);
    await f('name').fill('Dentist'); await save();
    ok(await p.locator('.form-dialog').count() === 1 && (await top().innerText()).includes('Pick when it starts and ends, or turn on All day.') && !await ev('Dentist'), `${T}: no times: it says so and saves nothing`);
    await f('start').fill('14:00'); ok(await f('end').inputValue() === '15:00' && (await top().locator('[data-time-hint]').innerText()) === 'Takes 1 hour.', `${T}: the end starts an hour later`);
    await f('end').fill('15:30'); ok((await top().locator('[data-time-hint]').innerText()) === 'Takes 1 h 30 min.', `${T}: the length is worked out`);
    await f('start').fill('13:00'); ok(await f('end').inputValue() === '14:30', `${T}: a new start keeps the length`);
    await f('end').fill('12:00'); await save(); ok((await top().innerText()).includes('The end has to be after the start') && !await ev('Dentist'), `${T}: an end before the start isn't saved`);
    await f('end').fill('14:30');
    await top().locator('[data-kind=trip]').click(); await top().locator('[data-kind=busy]').click(); ok(await f('start').inputValue() === '13:00' && await f('end').inputValue() === '14:30', `${T}: times stay when the kind is changed and back`);
    await f('allDay').click(); ok(await f('start').isDisabled(), `${T}: All day turns the times off`); await f('allDay').click(); ok(await f('start').inputValue() === '13:00', `${T}: and back on`);
    await p.screenshot({ path: `${shots}/${T}-appointment-new.png` });
    await save(); let e = await ev('Dentist');
    ok(e.busy === 90 && e.start === '13:00' && e.end === '14:30' && await p.evaluate(() => busyMinutesOn(appData, '2026-12-16')) === 210, `${T}: saved, its 90 minutes come off the day`);
    // An earlier long one, and one All day
    await add(); await f('name').fill(LONG); await f('start').fill('09:30'); await f('end').fill('11:15'); await save();
    await add(); await f('name').fill('Kids home'); await f('allDay').click(); await save(); ok((await ev('Kids home')).busy === 'day' && (await ev('Kids home')).start === null, `${T}: All day saves`);
    await add(); await f('name').fill('Midnight'); await f('start').fill('23:30'); ok(await f('end').inputValue() === '23:59', `${T}: the end stays on the same day`); await top().locator('[aria-label=Cancel]').click(); await wait(); ok(!await ev('Midnight'), `${T}: the X adds nothing`);
    await add(); await f('name').fill('Back out'); await p.goBack(); await wait(); ok(!await ev('Back out') && await p.locator('.form-dialog').count() === 0, `${T}: Back adds nothing`);
    // Order on Today, This Week and Plan ahead
    const order = 'CT scan|Kids home|' + LONG + '|Dentist';
    await p.click('#bottomNav [data-view=today]'); await wait();
    ok((await p.locator('.days-calendar .days-task-name').allInnerTexts()).join('|') === order && (await p.locator('.days-calendar .days-task-min').allInnerTexts()).join('|') === 'About 2 hours|All day|9:30–11:15 AM|1–2:30 PM', `${T}: Today lists them by time`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: nothing runs off the side`);
    await p.screenshot({ path: `${shots}/${T}-appointment-today.png` });
    await p.click('#bottomNav [data-view=week]'); await wait();
    ok((await p.locator('.day-card[data-day="2"] .plan-event .plan-task-title').allInnerTexts()).join('|') === order, `${T}: This Week too`);
    await p.locator('.day-card[data-day="2"]').screenshot({ path: `${shots}/${T}-appointment-week.png` });
    await p.click('[data-action=plan-ahead]'); await wait(); await top().locator('.is-today').click(); await wait();
    ok((await top().locator('[data-day-plans] .cal-event-name').allInnerTexts()).slice(0, 4).join('|') === order && (await top().locator('[data-day-plans] .cal-event-tag').allInnerTexts()).includes('1–2:30 PM'), `${T}: Plan ahead too`);
    await p.screenshot({ path: `${shots}/${T}-appointment-planahead.png` }); await p.goBack(); await wait();
    // Smorgas Board and print
    ok(await p.evaluate(() => JSON.stringify(calendarHandoff(appData, todayString()).days['2026-12-16'].plans)) === JSON.stringify(order.split('|')), `${T}: Smorgas Board still gets their names`);
    ok(await p.evaluate(() => [['09:00', '10:00'], ['15:00', '16:00'], ['15:30', '16:15'], ['18:45', '20:00'], ['19:00', '20:00'], ['09:00', '11:59'], ['09:00', '12:00'], [null, null, 60], [null, null, 'day']].map(([start, end, busy]) => +busyForDinner({ kind: 'busy', start, end, busy: busy || clockMinutes(end) - clockMinutes(start) })).join('')) === '001100111', `${T}: only a late afternoon, long, All day or untimed one is busy for dinner`);
    ok(await p.evaluate(() => { const A = (id, start, end) => ({ id, kind: 'busy', name: id, date: '2026-12-20', start, end, busy: 60, repeat: 'none' }), day = l => JSON.stringify(calendarHandoff({ ...appData, events: l }, todayString()).days['2026-12-20']); return day([A('Late', '16:00', '17:00'), A('Early', '09:00', '10:00')]) + day([A('Early', '09:00', '10:00')]) + day([A('Late', '16:00', '17:00')]); }) === '{"busy":["Late"],"plans":["Early","Late"]}{"plans":["Early"]}{"busy":["Late"]}', `${T}: a short morning one goes along as a plan, not as busy`);
    ok(await p.evaluate(() => printWeekData(0).days.find(d => d.events.length).events.join('|')) === `CT scan|Kids home|9:30–11:15 AM ${LONG}|1–2:30 PM Dentist`, `${T}: the printed week has the times`);
    // An older busy day keeps its length until times are picked
    const open = name => p.evaluate(n => openEventDialog(appData.events.find(x => x.name === n), null), name).then(wait);
    await open('CT scan'); ok((await top().locator('[data-time-hint]').innerText()) === 'Takes about 2 hours. Pick the times to show when it is.', `${T}: an older busy day opens with its length`);
    await p.screenshot({ path: `${shots}/${T}-appointment-old.png` });
    await f('name').fill('CT scan 2'); await save(); ok((await ev('CT scan 2')).busy === 120 && (await ev('CT scan 2')).start === null, `${T}: saving it keeps the 2 hours`);
    await open('CT scan 2'); await f('start').fill('10:00'); ok(await f('end').inputValue() === '12:00', `${T}: a start time uses its 2 hours`); await save(); ok((await ev('CT scan 2')).end === '12:00', `${T}: and saves`);
    await p.evaluate(() => undoChange()); ok((await ev('CT scan 2')).start === null, `${T}: Undo`); await p.evaluate(() => redoChange()); ok((await ev('CT scan 2')).start === '10:00', `${T}: Redo`);
    await open('Dentist'); await f('start').fill(''); await f('end').fill(''); await save(); ok(await p.locator('.form-dialog').count() === 1 && (await ev('Dentist')).start === '13:00', `${T}: one with times can't lose them`); await p.goBack(); await wait();
    // Repeat, reload, Today app
    await open('Dentist'); await top().locator('[data-repeat=week]').click(); ok(await f('start').inputValue() === '13:00', `${T}: Repeat keeps the times`); await save();
    await p.reload(); await wait(); e = await ev('Dentist'); ok(e.start === '13:00' && e.repeat === 'week' && await p.evaluate(() => busyMinutesOn(appData, '2026-12-23')) === 90, `${T}: kept after a reload, every week`);
    if (T === 'app') { await p.goto(`${base}/today/index.html`); await wait(); ok((await p.locator('body').innerText()).includes('1–2:30 PM'), 'the Today app shows the times'); await p.screenshot({ path: `${shots}/today-appointment.png` }); }
    ok(!errors.length, `${T}: no page errors ${errors}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
