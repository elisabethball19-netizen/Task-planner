/* S401 a mix to make, told by Smorgas Board after a yes there (js/cook.js planMixes): the day (after shopping, before the meal that needs it), a task that
   is there takes it along, Undo in Smorgas Board, two mixes, late, deleted here, Today still asks for the others, Smorgas Today.
   Run from the repo root: node tests/mixagain_check.js */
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
const M = (id, name, over = {}) => ({ id, ids: [id, id + '-copy'], name, on: true, kept: true, line: '', ...over });
const LIST = (over = {}) => ({ app: 'meal-rotation', version: 1, writtenAt: 'x', shopDay: '', ticks: [],
  meals: [M('m1', 'Bean chili'), M('m2', 'Beef stew with potatoes and carrots and quite a long name', { line: 'Add the potatoes on the day' }), M('m3', 'Lemon garlic chicken thighs', { on: false, line: 'Freeze the raw meat in its marinade' }), M('m4', 'Untagged soup', { kept: false })],
  mixes: [M('x1', 'Taco seasoning', { state: 'low', line: 'About 1 tbsp left' }), M('x2', 'Blackened mix', { state: 'new' }), M('x3', 'Ranch mix', { state: 'ok', line: 'Made Dec 12' })], ...over });
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), pre = page === 'test.html' ? 'mealRotationTestSandboxV1:' : '', LISTKEY = pre + 'sharedHandoffV1:freezerAndMixes', PICKKEY = pre + 'sharedHandoffV1:cookPicks';
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    const at = async (when, path = page) => { await p.clock.setFixedTime(new Date(when)); await p.goto(`${base}/${path}`); };
    const give = list => p.evaluate(([k, v]) => v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k), [LISTKEY, list]);
    const names = () => p.$$eval('#view .days-open .days-task[data-line^="c:"] .days-task-name', l => l.map(x => x.textContent.trim()));
    const shared = () => p.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), PICKKEY), cook = id => p.evaluate(id => findTask(id)?.cook || null, id);
    const row = text => p.locator('.cook-rows .step-row', { hasText: text }), isDone = id => p.evaluate(id => taskLastDone(findTask(id)) === todayString(), id);
    const setup = (tasks = [], extra = {}) => p.evaluate(([tasks, extra]) => {
      appData = emptyData(); appData.settings.setupDone = true; appData.settings.weekStartDay = 1; undoStack = []; redoStack = [];
      commitChange('x', d => { for (const t of tasks) d.tasks.push(makeTask({ minutes: 10, lastDone: '2026-12-22', ...t })); Object.assign(d.settings, extra); });
      refreshWeek(); const h = readHiddenTips(); ['week-day-kind', 'week-time-left', 'today-taps', 'hours-how'].forEach(k => h[k] = true); appStorage.write(HIDDEN_TIPS_KEY, h); noteBackup({ asked: todayString() }); renderView();
    }, [tasks, extra]);
    const AT = '2027-01-06T17:00:00.000Z', X = (id, name, need, over = {}) => M(id, name, { state: 'low', again: { at: AT, need, meal: 'Birria tacos' }, ...over });
    const board = async (...mixes) => { await give(LIST({ shopDay: 'Friday', mixes })); await p.evaluate(() => { takeCookTicks(); renderView(); }); };
    const all = () => p.evaluate(() => appData.tasks.filter(t => cookKind(t) === 'mixes').map(t => ({ id: t.id, date: cookDate(appData, t, todayString()), picks: (t.cook?.picks || []).map(x => x.name).join(), auto: !!t.cook?.auto, notes: t.notes || '', minutes: t.minutes, once: !isRepeating(t) })));
    // Wednesday January 6 2027; the week starts on Monday; shopping on Friday the 8th.
    await at('2027-01-06T10:00:00'); await setup(); await board(X('b1', 'Birria mix', '2027-01-12')); let got = await all();
    ok(got.length === 1 && got[0].date === '2027-01-09' && got[0].picks === 'Birria mix' && !got[0].auto && got[0].once && got[0].minutes === 15, `${T}: a task for it on the first day after shopping`, got);
    ok(got[0].notes === 'Birria mix is running low. Needed for Birria tacos on January 12.' || got[0].notes === 'Birria mix is running low. Needed for Birria tacos on Jan 12.', `${T}: its note says why`, got[0].notes);
    ok((await shared()).turns.length === 1 && (await shared()).turns[0].date === '2027-01-09', `${T}: Smorgas Board hears the day`); ok(!(await names()).length, `${T}: Today doesn't ask what to choose for it`);
    await p.evaluate(() => takeCookTicks()); await p.reload(); got = await all(); ok(got.length === 1 && got[0].picks === 'Birria mix', `${T}: taken once, kept over a reload`, got);
    await p.evaluate(() => showView('week')); await p.waitForTimeout(150); await p.evaluate(() => document.querySelector('.modal-overlay')?.remove()); await p.screenshot({ path: `${shots}/${T}-mix-again-week.png`, fullPage: true });
    await board(M('b1', 'Birria mix', { state: 'low' })); ok(!(await all()).length && !await p.evaluate(() => appData.settings.mixesPlanned || appData.week.entries.length), `${T}: Undo in Smorgas Board takes it off again`, await all());
    // two at once, then a third one later: one task
    await board(X('b1', 'Birria mix', '2027-01-12'), X('b2', 'Fajita mix', '2027-01-11', { state: 'new' })); got = await all(); ok(got.length === 1 && got[0].picks === 'Fajita mix,Birria mix', `${T}: two mixes go in one task`, got);
    await board(X('b1', 'Birria mix', '2027-01-12'), X('b2', 'Fajita mix', '2027-01-11', { state: 'new' }), X('b3', 'Gyro mix', '')); got = await all(); ok(got.length === 1 && got[0].picks.split(',').length === 3, `${T}: one with no meal planned joins it`, got);
    await board(X('b1', 'Birria mix', '2027-01-12'), M('b2', 'Fajita mix', { state: 'new' }), X('b3', 'Gyro mix', '')); got = await all(); ok(got[0].picks === 'Birria mix,Gyro mix', `${T}: Undo takes off only that one`, got);
    // S408 chosen together (the same moment), meals on different days: one task, for the first meal, whatever the order
    const notes = async () => (await all())[0]?.notes || '', both = [X('b1', 'Birria mix', '2027-01-19'), X('b2', 'Fajita mix', '2027-01-11', { state: 'new' })];
    for (const list of [both, [...both].reverse()]) { await setup(); await board(...list); got = await all(); ok(got.length === 1 && got[0].date === '2027-01-09' && got[0].picks.split(',').length === 2, `${T}: chosen together for two weeks: one task`, got); ok((await notes()).split('\n').length === 2 && /Birria mix is running low/.test(await notes()) && /Fajita mix isn’t made yet/.test(await notes()), `${T}: its note names both`, await notes()); }
    await board(X('b1', 'Birria mix', '2027-01-19'), M('b2', 'Fajita mix', { state: 'new' })); ok((await all())[0].picks === 'Birria mix' && !/Fajita/.test(await notes()), `${T}: Undo of one takes its note line off too`, await notes());
    await board(M('b1', 'Birria mix', { state: 'low' }), M('b2', 'Fajita mix', { state: 'new' })); ok(!(await all()).length, `${T}: Undo of both takes the task off`, await all());
    for (const first of ['2027-01-07', '2027-01-08', '2027-01-09']) { await setup(); await board(X('b1', 'Birria mix', '2027-01-12'), X('b2', 'Fajita mix', first), X('b3', 'Gyro mix', '')); got = await all(); ok(got.length === 1 && got[0].picks.split(',').length === 3 && got[0].date === (first === '2027-01-07' ? '2027-01-09' : '2027-01-08'), `${T}: with one needed ${first}: still one task, from the shopping day on`, got); }
    await setup(); await board(X('b1', 'Birria mix', '2027-01-12'), X('b3', 'Gyro mix', ''));
    // made: the jar is full, the pick stays as it is
    await board(M('b1', 'Birria mix', { state: 'ok' }), X('b3', 'Gyro mix', '')); got = await all(); ok(got[0].picks === 'Birria mix,Gyro mix', `${T}: made in Smorgas Board leaves the task alone`, got);
    // deleted here stays away; a later yes counts again
    await setup(); await board(X('b1', 'Birria mix', '2027-01-12')); await p.evaluate(() => commitChange('Delete task', d => { const id = d.tasks[0].id; d.tasks = []; d.week.entries = d.week.entries.filter(e => e.taskId !== id); })); await board(X('b1', 'Birria mix', '2027-01-12')); ok(!(await all()).length, `${T}: deleted here stays away`);
    await board(X('b1', 'Birria mix', '2027-01-12', { again: { at: '2027-01-06T17:30:00.000Z', need: '2027-01-12', meal: '' } })); ok((await all()).length === 1, `${T}: a new yes counts again`);
    // the meal is on the shopping day, the day after, or before it
    for (const [need, date] of [['2027-01-08', '2027-01-08'], ['2027-01-09', '2027-01-08'], ['2027-01-07', '2027-01-09']]) { await setup(); await board(X('b1', 'Birria mix', need)); got = await all(); ok(got[0]?.date === date && (need !== '2027-01-07' || !got[0].notes.includes('Needed')), `${T}: needed ${need}: on ${date}`, got); }
    // no free time on Saturday: Sunday
    await setup([{ id: 'big', name: 'Paint', repeats: false, kind: 'turn', minutes: 300, dueDate: '2027-01-09', lastDone: null }]); await p.evaluate(() => { commitChange('x', d => setOneTimeDate(d, d.tasks[0], '2027-01-09', todayString())); }); await board(X('b1', 'Birria mix', '2027-01-12')); got = await all(); ok(got[0].date > '2027-01-09' && got[0].date < '2027-01-12', `${T}: a full Saturday is passed over`, got);
    // groceries done this morning, yes afterwards: the next shopping day counts
    await setup([{ id: 'gr', name: 'Groceries', kind: 'pinned', pinnedDay: 2 }]); await p.evaluate(() => commitChange('Done', d => { const e = d.week.entries.find(x => x.taskId === 'gr'); e.doneLogId = markDone(d, 'gr', null, false, todayString()); e.done = true; e.doneDate = todayString(); d.doneLog.at(-1).changedAt = Date.parse('2027-01-06T12:00:00Z'); }));
    await board(X('b1', 'Birria mix', '2027-01-20')); got = await all(); ok(got[0].date === '2027-01-14', `${T}: shopped before the yes: after the next groceries day`, got);
    // a repeating task in time takes it along, and Today still asks for the others, with this one picked
    const MX = { id: 'mx', name: 'Make spice mixes', kind: 'pinned', pinnedDay: 6 };   // Sunday the 10th
    await setup([MX]); await board(X('b1', 'Birria mix', '2027-01-12'), M('b9', 'Taco mix', { state: 'new' })); got = await all(); ok(got.length === 1 && got[0].id === 'mx' && got[0].auto && got[0].picks === 'Birria mix', `${T}: the task that is there takes it along`, got);
    await p.clock.setFixedTime(new Date('2027-01-07T10:00:00')); await p.reload(); ok((await names()).join() === 'Choose spice mixes for Sunday', `${T}: Today still asks for the others`, await names());
    await p.locator('[data-line="c:mx"] .days-task-name').click(); ok(await p.locator('.form-dialog .choice-option.selected', { hasText: 'Birria mix' }).count() === 1, `${T}: with this one picked`); await p.screenshot({ path: `${shots}/${T}-mix-again-choose.png` });
    await p.locator('.form-dialog .choice-option', { hasText: 'Taco mix' }).click(); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150); got = await all(); ok(got[0].picks.split(',').length === 2 && !got[0].auto && await p.evaluate(() => cookAsk(appData, findTask('mx'), todayString())?.done) === true, `${T}: then it is answered`, got);
    await at('2027-01-06T10:00:00'); await setup([MX]); await board(X('b1', 'Birria mix', '2027-01-12')); await board(M('b1', 'Birria mix', { state: 'low' })); got = await all(); ok(got.length === 1 && !got[0].picks && !await p.evaluate(() => findTask('mx').cook), `${T}: Undo leaves the repeating task as it was`, got);
    await setup([{ ...MX, pinnedDay: 3 }]); await board(X('b1', 'Birria mix', '2027-01-12')); got = await all(); ok(got.length === 2 && got.find(t => t.once).date === '2027-01-09', `${T}: a repeating one that comes too late or before shopping: a task of its own`, got);
    // not set up yet: nothing; older lists without again: nothing
    await p.evaluate(() => { appData = emptyData(); }); await give(LIST({ mixes: [X('b1', 'Birria mix', '')] })); ok(!await p.evaluate(() => { takeCookTicks(); return appData.tasks.length; }), `${T}: nothing before setup`);
    await setup(); await board(M('b1', 'Birria mix', { state: 'low' }), { ...M('b2', 'Odd'), again: { at: 'never' } }); ok(!(await all()).length, `${T}: no yes, nothing planned`);
    ok(await p.evaluate(() => { const d = clone(appData); d.settings.mixesPlanned = [{ id: 'a', at: 'x', taskId: 't' }]; return JSON.stringify(normalizeData(d).settings.mixesPlanned).includes('"a"'); }), `${T}: kept in saves and backups`);
    // Smorgas Today takes it too
    if (page === 'index.html') { await setup(); await give(LIST({ shopDay: 'Friday', mixes: [X('b1', 'Birria mix', '2027-01-07')] })); await p.clock.setFixedTime(new Date('2027-01-09T10:00:00')); await p.goto(`${base}/today/`); await p.waitForTimeout(300); ok((await p.locator('body').innerText()).includes('Birria mix'), `${T}: Smorgas Today plans it as well`); await p.screenshot({ path: `${shots}/${T}-mix-again-today.png` }); }
    ok(!errors.length, `${T}: no errors`, errors); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
