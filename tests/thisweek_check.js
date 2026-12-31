/* S306 Sometime this week: a one-time task she wants done this week, on the day the app finds (`placeThisWeek`, `laterSpot` with open in
   js/plan.js; the button under the calendar of Quick add's and Edit task's When, a row in Schedule). Fixed clock.
   Run from the repo root: node tests/thisweek_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  {
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/test.html`);
    const r = await p.evaluate(() => {
      const MON = '2026-12-14', WED = '2026-12-16', SUN = '2026-12-20', out = {};
      const S = (id, f) => makeTask({ id, name: id, minutes: 20, repeats: false, ...f }), T = (id, f) => makeTask({ id, name: id, minutes: 20, lastDone: '2026-12-07', ...f });
      const own = (...m) => ({ settings: { ...emptyData().settings, dayTimes: { on: true, minutes: m } } });
      const ev = (kind, date, endDate, f) => touch({ id: newId(), kind, name: kind, date, endDate, repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {}, ...f });
      const week = (tasks, f = {}, lines = [], on = WED) => { const d = { ...emptyData(), tasks, ...f }; d.week = { ...makeWeekPlan({ ...d, tasks: [] }, MON), nudge: null }; d.week.entries = lines.map(([taskId, day, x]) => newEntry({ taskId, day, ...x })); return d; };
      const put = (d, f = {}, on = WED) => { const t = addOneTimeTask(d, on, { name: 'new', minutes: 20, thisWeek: true, ...f }); return d.week.entries.filter(e => e.taskId === t.id).map(e => `${e.day}${e.spare ? 's' : ''}${e.oneTime ? '' : '!'}`).join() + (t.dueDate === addDays(MON, d.week.entries.find(e => e.taskId === t.id)?.day) ? '' : ` due ${t.dueDate}`); };
      const five = own(60, 60, 60, 60, 60, 60, 60);
      out.empty = put(week([], five)); out.most = put(week([T('a'), T('b')], own(60, 60, 60, 60, 60, 90, 60), [['a', 3], ['b', 4]]));
      out.today = put(week([], own(0, 0, 60, 10, 10, 10, 10))); out.last = put(week([], five, [], SUN), {}, SUN);
      const f = week([T('a', { minutes: 60 }), S('s', { minutes: 30 }), T('b', { minutes: 60 }), T('c', { minutes: 60 }), T('e', { minutes: 60 }), T('g', { minutes: 60 })], own(60, 60, 60, 60, 60, 60, 60), [['a', 2], ['b', 3], ['s', 4, { oneTime: true, spare: true }], ['c', 5], ['e', 6]]);
      out.fits = put(f); const g = week([T('a', { minutes: 60 }), S('s', { minutes: 50 }), T('b', { minutes: 60 }), T('c', { minutes: 60 }), T('e', { minutes: 60 })], own(60, 60, 60, 60, 60, 60, 60), [['a', 2], ['b', 3], ['s', 4, { oneTime: true, spare: true }], ['c', 5], ['e', 6]]);
      out.room = put(g) + '|' + g.week.entries.some(e => e.taskId === 's');   // an If there's time one gives way
      const h = week([S('a', { minutes: 60, dueDate: WED }), S('b', { minutes: 60 }), S('c', { minutes: 60 }), S('e', { minutes: 60 }), S('g', { minutes: 60 })], own(60, 60, 60, 60, 60, 60, 60), ['a', 'b', 'c', 'e', 'g'].map((x, i) => [x, i + 2, { oneTime: true }]));
      out.full = /^\d$/.test(put(h)) + '|' + h.week.entries.length;   // all her own tasks: it still gets a day, and nothing goes
      out.trip = put(week([], { events: [ev('trip', '2026-12-17', '2026-12-19')], ...five })); out.away = put(week([], { events: [ev('trip', WED, '2026-12-22')], ...five }));
      out.free = put(week([], { settings: { ...five.settings, dayKinds: { weekly: { 3: 'off', 4: 'off' }, dates: {} } } })); out.zero = put(week([], five), { minutes: 0 }); out.noTimes = put(week([T('a')], {}, [['a', 3]]));
      // Stays through a re-plan; not done it is on today's list, also in the next week; next week's preview has it only until it is done.
      const d = week([], five); put(d); d.week = replanWeek(d, d.week, WED); out.replan = d.week.entries.map(e => e.day).join();
      ensureWeek(d, '2026-12-18'); out.waits = d.week.entries.map(e => e.day + (e.carried ? 'c' : '')).join(); ensureWeek(d, '2026-12-22'); out.next = d.week.weekStart + d.week.entries.map(e => e.day).join();
      // One with no date, a date next week, or split into steps.
      const s = week([S('x'), S('y', { dueDate: '2026-12-24' }), S('z', { bySteps: true, minutes: 40, parts: [{ id: 'z1', name: 'Part 1', minutes: 20 }, { id: 'z2', name: 'Part 2', minutes: 20 }] })], five, [['x', 5, { oneTime: true, spare: true }]]);
      for (const id of ['x', 'y', 'z']) placeThisWeek(s, s.tasks.find(t => t.id === id), WED); out.old = s.week.entries.map(e => `${e.taskId}${e.partId || ''}${e.day}${e.spare ? 's' : ''}`).join() + '|' + s.tasks[1].dueDate;
      validateData(s); validateData(d); validateData(g); return out;
    });
    const is = (k, want, msg) => ok(String(r[k]) === want, `${msg}${String(r[k]) === want ? '' : ` (${k}: ${r[k]}, not ${want})`}`);
    is('empty', '3', 'an empty week: tomorrow'); is('most', '5', 'the day with the most room'); is('today', '2', 'today when only today has room'); is('last', '6', 'on the last day: today');
    is('fits', '4', 'a day with room goes first'); is('room', '4|false', 'a full week: an If there’s time task gives way'); is('full', 'true|6', 'full of her own tasks: it still gets a day, nothing goes');
    is('trip', '6', 'not on a trip'); is('away', '6', 'away to the end: the last day of the week'); is('free', '5', 'not on a day kept free'); is('zero', '3', '0 minutes too'); is('noTimes', '4', 'without her own times');
    is('replan', '3', 'a re-plan leaves it'); is('waits', '4c', 'not done, it is on today'); is('next', '2026-12-211', 'and still there next week'); is('old', 'x3,y4,zz15|2026-12-18', 'also for tasks she has: no date, next week, in steps');
  }
  for (const width of [320, 360, 412]) {
    const ctx = await browser.newContext({ viewport: { width, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/test.html`);
    await p.evaluate(() => { commitChange('t', d => { d.settings.setupDone = true; d.settings.dayTimes = { on: true, minutes: Array(7).fill(60) }; d.tasks = [makeTask({ id: 'a', name: 'Vacuum', lastDone: '2026-12-08' }), makeTask({ id: 'x', name: 'Sort the big box of old family photos in the hall closet', repeats: false, minutes: 20 })]; d.week = null; }); refreshWeek(); renderView(); });
    const T = `@${width}`, wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), dayOf = n => p.evaluate(n => { const t = appData.tasks.find(x => x.name === n); return appData.week.entries.filter(e => e.taskId === t.id && !e.skipped).map(e => e.day + (e.spare ? 's' : '')).join(); }, n), dialogs = () => p.locator('.form-dialog').count(), top = () => p.locator('.form-dialog').last();
    await p.evaluate(() => { openQuickAdd(); }); await top().locator('[data-field=name]').fill('Return the library books'); await top().locator('[data-field=minutes]').fill('15');
    await top().locator('[data-when-box]').click(); const b = top().locator('[data-cal-week]'); ok(await b.innerText() === 'Sometime this week' && await wide(), `${T}: under the calendar`); await p.waitForTimeout(150); await p.screenshot({ path: `${shots}/week-cal-${width}.png` });
    const box = await b.boundingBox(); ok(box.height >= 40 && box.x >= 0 && box.x + box.width <= width, `${T}: a full tap size`);
    await b.click(); await p.waitForTimeout(80); ok(await dialogs() === 1 && await top().locator('[data-when-box]').innerText() === 'Sometime this week' && await top().locator('[data-field=name]').inputValue() === 'Return the library books', `${T}: one tap, back in Quick add with the name kept`); await p.screenshot({ path: `${shots}/week-quick-${width}.png` });
    await top().locator('[data-when-clear]').click(); ok(await top().locator('[data-when-box]').innerText() === 'No date', `${T}: the x takes it off`);
    await top().locator('[data-when-box]').click(); await top().locator('[data-cal-week]').click(); await p.waitForTimeout(80); await p.locator('.form-dialog [data-dialog-act=save]').last().click(); await p.waitForTimeout(400);
    const at = await dayOf('Return the library books'); ok(/^[3-6]$/.test(at) && await dialogs() === 0 && (await p.locator('#view').innerText()).includes('Return the library books'), `${T}: on a day of this week, shown there (${at})`); await p.screenshot({ path: `${shots}/week-placed-${width}.png` });
    await p.evaluate(() => undoChange()); ok(await p.evaluate(() => !appData.tasks.some(t => t.name.startsWith('Return'))), `${T}: one Undo takes it back`);
    // Edit task
    await p.evaluate(() => openTaskDialog(findTask('x'))); await top().locator('[data-field=due]').click(); await top().locator('[data-cal-week]').click(); await p.waitForTimeout(80); ok((await top().locator('[data-field=due]').innerText()).trim() === 'Sometime this week', `${T}: Edit task too`);
    await top().locator('[data-field=due]').click(); await p.waitForTimeout(80); await top().locator('[data-dialog-act=cancel]').click(); await p.waitForTimeout(80); await p.locator('.form-dialog [data-dialog-act=save]').last().click(); await p.waitForTimeout(300);
    const x = 'Sort the big box of old family photos in the hall closet'; ok(/^[3-6]$/.test(await dayOf(x)), `${T}: saved, it has a day`);
    await p.evaluate(() => openTaskDialog(findTask('x'))); ok(!/Sometime|No date/.test(await top().locator('[data-field=due]').innerText()), `${T}: opened again, it shows that day`); await top().locator('[data-dialog-act=cancel]').click(); await p.waitForTimeout(80);
    // Schedule on Tasks
    await p.evaluate(() => { undoChange(); scheduleTask('x'); }); await p.waitForTimeout(100); const row = top().locator('.choice-option', { hasText: 'Sometime this week' }); ok(await row.count() === 1, `${T}: Schedule offers it`); await row.click(); await p.screenshot({ path: `${shots}/week-schedule-${width}.png` });
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(200); ok(/^[3-6]$/.test(await dayOf(x)) && await dialogs() === 0, `${T}: and puts it on a day`);
    await p.evaluate(() => scheduleTask('x')); ok(await top().locator('.choice-option', { hasText: 'Sometime this week' }).count() === 0, `${T}: not once it is on this week`); await top().locator('[data-dialog-act=cancel]').click();
    // Dates elsewhere don't have it
    await p.waitForTimeout(80); await p.evaluate(() => { openDatePicker(null, () => {}); }); ok(await p.locator('[data-cal-week]').count() === 0, `${T}: other calendars don’t have it`); ok(!errors.length && await wide(), `${T}: no errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
