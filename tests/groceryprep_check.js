/* S386 prep jobs timed by her grocery day, like freezer meals (js/calendar.js: isShopJob, groceryDayBefore, usualGroceryDays, addShopJobs;
   the choice in prepWhenField). Run from the repo root: node tests/groceryprep_check.js */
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
let failures = 0; const ok = (cond, msg, got) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg + (cond || got === undefined ? '' : ` | got ${JSON.stringify(got)}`)); if (!cond) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), LISTKEY = (page === 'test.html' ? 'mealRotationTestSandboxV1:' : '') + 'sharedHandoffV1:freezerAndMixes';
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.setDefaultTimeout(4000); p.on('pageerror', e => errors.push(e.message));
    const at = async when => { await p.clock.setFixedTime(new Date(when)); await p.goto(`${base}/${page}`); };
    // Weeks start on Tuesday. visit: first day of a visit.
    const setup = (tasks, visit, extra = {}) => p.evaluate(([tasks, visit, extra]) => {
      appData = emptyData(); Object.assign(appData.settings, { setupDone: true, weekStartDay: 1, holidays: { off: [] } }); undoStack = []; redoStack = [];
      commitChange('x', d => { for (const t of tasks) d.tasks.push(makeTask({ minutes: 30, ...t }));
        d.events.push(touch({ id: 'v', kind: 'company', name: 'Grandma and the cousins from Sacramento', date: visit, endDate: visit, repeat: 'none', done: {}, ...extra })); });
      refreshWeek(); const h = readHiddenTips(); ['week-day-kind', 'week-time-left', 'today-taps', 'hours-how'].forEach(k => h[k] = true); appStorage.write(HIDDEN_TIPS_KEY, h); noteBackup({ asked: todayString() }); renderView();
    }, [tasks, visit, extra]);
    const days = () => p.evaluate(() => { const e = appData.events[0]; return prepItems(appData, e).map(x => x.date.slice(5)).join(); });
    const give = shopDay => p.evaluate(([k, v]) => v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify({ app: 'meal-rotation', version: 1, shopDay: v, ticks: [], meals: [], mixes: [] })), [LISTKEY, shopDay]);
    const GR = (over = {}) => ({ id: 'gr', name: 'Groceries', kind: 'pinned', pinnedDay: 1, lastDone: '2026-12-29', ...over });
    await at('2027-01-01T09:00:00'); await give(null); let got;
    // ---- which day (jobs in order: plan, shop, guest room)
    await setup([], '2027-01-16'); got = await days(); ok(got === '01-12,01-14,01-15', `${T}: nobody shops on a known day: days before`, got);
    await setup([GR()], '2027-01-16'); got = await days(); ok(got === '01-11,01-12,01-15', `${T}: Tuesday groceries, company on Saturday: shop Tuesday, plan Monday`, got);
    await setup([GR()], '2027-01-12'); got = await days(); ok(got === '01-04,01-05,01-11', `${T}: company on grocery day itself: the one before`, got);
    await setup([GR({ kind: 'turn', every: 1, unit: 'week' })], '2027-01-23'); got = await days(); ok(got === '01-18,01-19,01-22', `${T}: About every week: counted on from the last turn`, got);
    await setup([GR({ kind: 'interval', every: 2, unit: 'week', startDate: '2026-12-29' })], '2027-01-16'); got = await days(); ok(got === '01-11,01-12,01-15', `${T}: every two weeks, in the week before`, got);
    await setup([GR({ kind: 'interval', every: 2, unit: 'week', startDate: '2026-12-29' })], '2027-01-23'); got = await days(); ok(got === '01-19,01-21,01-22', `${T}: every two weeks, not in the week before: days before`, got);
    await setup([GR({ paused: true })], '2027-01-16'); got = await days(); ok(got === '01-12,01-14,01-15', `${T}: a paused groceries task: days before`, got);
    await setup([GR({ kind: 'pinned', days: [1, 4] })], '2027-01-16'); got = await days(); ok(got === '01-14,01-15,01-15', `${T}: two grocery days a week: the last one`, got);
    // ---- this week: moved, left out, done
    await setup([GR({ pinnedDay: 6 })], '2027-01-04'); got = await days(); ok(got === '01-02,01-03,01-03', `${T}: this week's Sunday`, got);
    await p.evaluate(() => commitChange('Move', d => rescheduleEntry(d, d.week.entries.find(e => e.taskId === 'gr' && !e.done).id, '2027-01-02', todayString()))); got = await days(); ok(got === '01-01,01-02,01-03', `${T}: groceries moved to Saturday: the jobs go along`, got);
    await p.evaluate(() => undoChange()); got = await days(); ok(got === '01-02,01-03,01-03', `${T}: Undo brings them back`, got);
    await p.evaluate(() => commitChange('Out', d => { d.week.entries.find(e => e.taskId === 'gr').skipped = true; })); got = await days(); ok(got === '12-31,01-02,01-03', `${T}: groceries not this week: days before`, got);
    await setup([GR()], '2027-01-04'); await p.evaluate(() => { appData.doneLog.push({ id: 'l', taskId: 'gr', partId: null, date: '2026-12-30', minutes: 30 }); appData.week.entries = appData.week.entries.filter(e => e.taskId !== 'gr'); });
    got = await days(); ok(got === '12-29,12-30,01-03', `${T}: the day it was really done counts`, got);
    got = await p.evaluate(() => calendarItemsFor(appData, todayString(), todayString()).filter(x => x.prep).map(x => x.prep.name).join()); ok(got === 'Plan the meals,Shop for the visit', `${T}: a grocery day already past: both wait on Today`, got);
    // ---- Smorgas Board's shopping day, without a groceries task
    await give('Friday'); await setup([], '2027-01-16'); got = await days(); ok(got === '01-14,01-15,01-15', `${T}: Shopping day Friday in Smorgas Board`, got);
    await give(''); await setup([], '2027-01-16'); got = await days(); ok(got === '01-11,01-12,01-15', `${T}: none picked there: the week's first day`, got);
    await setup([GR({ pinnedDay: 3 })], '2027-01-16'); got = await days(); ok(got === '01-13,01-14,01-15', `${T}: a groceries task wins`, got); await give(null);
    // ---- planning a week with it does not loop, and next week's preview shows them
    await setup([GR()], '2027-01-09'); got = await p.evaluate(() => [busyMinutesOn(appData, '2027-01-05'), !!previewNextWeek(appData, todayString())]); ok(got[0] === 45 && got[1], `${T}: the shopping takes its minutes on grocery day`, got);
    // ---- older lists
    got = await p.evaluate(() => { const d = emptyData(); delete d.settings.shopJobs; d.prepLists = [{ id: 'l', kind: 'company', keep: [], prep: [{ id: 'company-meals', name: 'Plan', daysBefore: 4, minutes: 20 }, { id: 'company-groceries', name: 'Shop', daysBefore: 3, minutes: 45 }, { id: 'own', name: 'Shop for wine', daysBefore: 2, minutes: 5 }] }];
      const n = normalizeData(d), first = n.prepLists[0].prep.map(x => x.shop ?? '-').join(); n.prepLists[0].prep[0].shop = null; return [first, normalizeData(n).prepLists[0].prep[0].shop]; });
    ok(got[0] === '1,-,-' && got[1] === null, `${T}: an older list: starter jobs on their first days change once, ones she timed stay`, got);
    // ---- the windows
    const lines = () => p.$$eval('.form-dialog-panel .prep-line', l => l.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
    const shot = name => page === 'index.html' ? p.screenshot({ path: `${shots}/groceryprep-${name}.png` }) : null;
    const top = () => p.locator('.form-dialog-panel').last(), save = async () => { await top().locator('[data-form=save],[aria-label="Save"]').first().click(); await p.waitForTimeout(150); };
    await setup([GR()], '2027-01-16'); await p.evaluate(() => openEventDialog(appData.events[0])); got = await lines();
    ok(got[0].includes('before grocery day, Mon, Jan 11 · 20 min') && got[1].includes('grocery day, Tue, Jan 12 · 45 min') && got[2].includes('1 day before'), `${T}: the visit's lines name the day`, got);
    await p.locator('.form-dialog-panel .prep-line:visible').nth(1).scrollIntoViewIfNeeded(); await shot('visit');
    await p.locator('.form-dialog-panel .prep-line:visible').nth(1).click(); await p.waitForTimeout(150); await shot('shop');
    ok(await top().locator('[data-prep-side=shop]').getAttribute('aria-pressed') === 'true' && await top().locator('[data-prep=days]').inputValue() === '0', `${T}: grocery day itself is 0 days before grocery day`);
    await top().locator('[data-prep-side=before]').click(); ok(await top().locator('[data-prep=days]').inputValue() === '2' && await top().locator('[data-prep=days]').isVisible(), `${T}: Days before brings its number`); await shot('days');
    await save(); got = await lines(); ok(got[1].includes('2 days before'), `${T}: a job set to days before`, got);
    await p.locator('.form-dialog-panel .prep-line:visible').nth(2).click(); await p.waitForTimeout(150); ok(await top().locator('[data-prep-side]:visible').count() === 0 && (await top().locator('[data-prep-word]').innerText()) === 'days before', `${T}: the guest room has no grocery choice`); await shot('room'); await top().locator('[data-prep=name]').fill('Buy snacks'); ok(await top().locator('[data-prep-side]:visible').count() === 2, `${T}: a name about food brings it`); await top().locator('[data-prep-side=shop]').click(); await top().locator('[data-prep=days]').fill('1'); await save(); got = await lines(); ok(got[2].includes('before grocery day, Mon, Jan 11'), `${T}: a food job can go by groceries`, got);
    await save(); got = await p.evaluate(() => appData.prepLists[0].prep.map(x => [x.daysBefore, x.shop ?? '-'].join(':')).join()); ok(got === '4:1,2:-,1:1', `${T}: saved`, got); got = await days(); ok(got === '01-11,01-14,01-11', `${T}: and the jobs are on those days`, got);
    await p.evaluate(() => undoChange()); ok(await days() === '01-11,01-12,01-15', `${T}: one Undo`);
    await p.evaluate(() => commitChange('x', d => editPrepMaster(d, 'company', l => { l[0].shop = 3; }))); got = await days(); ok(got.startsWith('01-09,') && await p.evaluate(() => prepWhenText(appData.prepLists[0].prep[0])) === '3 days before grocery day', `${T}: three days before grocery day`, got);
    got = await p.evaluate(() => { const w = prepWhenField('company', 'before', { name: 'Meals', daysBefore: 4, shop: 1 }); appData.tasks = []; return [w.read('4', { name: 'Meals', daysBefore: 4, shop: 1 }).shop, w.read('5', { name: 'Meals', daysBefore: 4, shop: 1 }).shop]; }); ok(got[0] === 1 && got[1] === null, `${T}: saved while no grocery day is known, it still goes by it unless the number changed`, got);
    // without a grocery day the window is as before; birthdays never offer it
    await setup([], '2027-01-16'); await p.evaluate(() => openEventDialog(appData.events[0])); await p.locator('.form-dialog-panel .prep-line:visible').nth(1).click(); await p.waitForTimeout(150); ok(!(await top().locator('[data-prep-side]:visible').count()) && await top().locator('[data-prep=days]').inputValue() === '2', `${T}: no grocery day known: only days before`); await save(); got = await lines(); ok(got[1].includes('2 days before'), `${T}: and its line says so`, got);
    await setup([GR()], '2027-01-16'); await p.evaluate(() => openPrepItemDialog(null, 'birthday', () => true)); ok(!(await top().locator('[data-prep-side]').count()), `${T}: birthdays: days before only`);
    // ---- a trip
    await setup([GR()], '2027-01-16', { kind: 'trip', name: 'Lake', endDate: '2027-01-18', prepOver: { 'trip-laundry': { shop: 0 }, 'trip-car': { daysBefore: 6 } } });
    got = await p.evaluate(() => tripJobs({ event: appData.events[0], start: '2027-01-16' }).filter(x => /laundry|car/.test(x.id)).map(x => `${x.id}:${x.date.slice(5)}:${x.days}`).join()); ok(got === 'trip-car:01-10:6,trip-laundry:01-12:4', `${T}: a trip's job on grocery day, in the right section`, got);
    await p.evaluate(() => openTripPrepDialog('v', 'trip-laundry', null, { master: true })); await shot('trip'); ok(await top().locator('[data-prep-side]').count() === 3, `${T}: a trip's job by groceries has all three choices`);
    await top().locator('[data-prep-side=after]').click(); ok(await top().locator('[data-prep=days]').inputValue() === '0', `${T}: After returning starts on the day back`);
    await top().locator('[data-prep-side=shop]').click(); await top().locator('[data-prep=days]').fill('1'); await save(); got = await p.evaluate(() => prepItems(appData, appData.events[0]).find(x => x.prep.id === 'trip-laundry').date); ok(got === '2027-01-11', `${T}: the day before grocery day, for a trip`, got);
    await setup([GR()], '2027-01-16'); await p.evaluate(() => openPrepListDialog('company')); await p.evaluate(() => document.querySelectorAll('[data-prep-fold]').forEach(() => 0)); await p.locator('[data-prep-fold=week]').click(); got = await lines(); await shot('master'); ok(got.some(x => /Shop for the visit grocery day · 45/.test(x)), `${T}: the master list says grocery day without a date`, got);
    ok(!errors.length, `${T}: no errors`, errors); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
