/* Logic checks for S249: a new task typed in Link to a task, 'Add “name”' as in Meal Rotation's Add a side. From an opened card and
   from Edit task / New task: made only when the link (and the task) is saved, one Undo, how often it comes up, Back and X.
   js/links.js, addNew in openChoiceDialog. Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/linkadd_check.js */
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
    p.setDefaultTimeout(5000); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); /* the Links and Steps bars open (S257; closed at first: tests/todayplain_check.js) */ await p.addInitScript(() => addEventListener('DOMContentLoaded', () => { openBoxes.has = () => true; })); await p.goto(`${base}/${page}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; const T = f => d.tasks.push(makeTask({ minutes: 10, lastDone: '2026-12-01', ...f }));
      T({ id: 's', name: 'Feed the sourdough starter and the backup jar in the fridge', kind: 'pinned', days: [0, 3], pinnedDay: 0, parts: [] });
      T({ id: 'w', name: 'Wash laundry', kind: 'pinned', days: [2], pinnedDay: 2, parts: [{ id: 'h', name: 'Household laundry', lastDone: '2026-12-01' }, { id: 'k', name: 'Kids laundry', lastDone: '2026-12-01' }] });
      T({ id: 'r', name: 'Sweep floors', every: 2, unit: 'week', months: [11, 12, 1] }); T({ id: 'm', name: 'Test smoke detectors', every: 6, unit: 'month' });
      T({ id: 'i', name: 'Pay bills', kind: 'interval', unit: 'month', startDate: '2026-12-16', every: 1 }); T({ id: 'd', name: 'Dishes', kind: 'always' }); }); refreshWeek(); undoStack = []; showView('week'); });
    const wait = () => p.waitForTimeout(140), top = () => p.locator('.form-dialog').last(), count = () => p.evaluate(() => appData.tasks.length), dialogs = () => p.locator('.form-dialog').count();
    const byName = n => p.evaluate(n => { const t = appData.tasks.find(t => t.name === n); return t && { ...t, days: appData.week.entries.filter(e => e.taskId === t.id && !e.skipped).map(e => e.day).join() }; }, n);
    const openLink = async (id, part = '') => { await p.evaluate(([id, part]) => { showView('week'); const e = appData.week.entries.find(e => e.taskId === id && (e.partId || '') === part); openEntry = 'e:' + e.id; if (e.partId) openSteps.add(`${id}|${e.day}`); renderView(); document.querySelector('.links-box').scrollIntoView({ block: 'center' }); }, [id, part]); await p.locator('.links-box[data-links-task]:not(.plan-steps>.links-box) [data-link-act=add]').click(); await wait(); };
    const type = async t => { await top().locator('[data-field=link]').click(); await wait(); await top().locator('.tl-search').fill(t); await wait(); }, add = () => top().locator('.choice-new'), summary = () => top().locator('[data-link-summary]').textContent();
    const save = async (l = 'Save link') => { await top().locator(`[aria-label="${l}"]`).click(); await wait(); }, shot = n => p.screenshot({ path: `${shots}/${N}-la-${n}-360.png` });
    // The row in Link to a task
    await openLink('s'); await top().locator('[data-field=link]').click(); await wait(); ok(!await add().isVisible(), `${N}: no Add row until something is typed`);
    await top().locator('.tl-search').fill('  Test '); await wait(); ok((await add().innerText()).replace(/\n+/g, ' / ') === 'Add “Test” / as a new task' && await top().locator('.choice-list .choice-option:visible').count() === 1, `${N}: Add “Test” over the match (${(await add().innerText()).replace(/\n+/g, ' / ')})`); await shot('typed');
    await top().locator('.tl-search').press('Enter'); await wait(); ok(await dialogs() === 2, `${N}: Enter does nothing while a task matches`);
    await top().locator('.tl-search').fill('test smoke DETECTORS'); await wait(); ok(!await add().isVisible(), `${N}: a name she already has isn't offered again`);
    await top().locator('.search-clear').click(); await wait(); ok(!await add().isVisible() && await top().locator('.choice-list .choice-option:visible').count() === 2, `${N}: clearing the search takes it away`);
    await top().locator('.tl-search').fill('<b>Wipe</b> the counter & the shelf over the sink where the starter lives'); await wait(); ok(!await top().locator('.choice-none').isVisible(), `${N}: no 'No tasks match' next to Add`); await shot('long');
    await p.goBack(); await wait(); ok(await dialogs() === 1 && await summary() === '', `${N}: Back from the list picks nothing`);
    // Picked, then left without saving
    await type('Wash the jar'); await add().click(); await wait(); ok(await dialogs() === 1 && await top().locator('[data-field=link]').innerText() === 'Wash the jar' && await summary() === 'Scheduled the same day as Wash the jar. It’s a new task that comes with Feed the sourdough starter and the backup jar in the fridge, once a week at most.', `${N}: Add picks it (${await summary()})`);
    ok(await top().locator('[data-field=link-minutes]').isVisible() && await count() === 6, `${N}: its minutes can be typed; nothing is made yet`); await shot('picked');
    await top().locator('[data-field=link]').click(); await wait(); ok(await top().locator('.choice-option:has(input:checked)').innerText() === 'Wash the jar', `${N}: it is in the list, picked`); await p.goBack(); await wait();
    await top().locator('[data-link-kind=apart]').click(); ok(await top().locator('[data-field=link]').innerText() === 'Pick tasks' && !await top().locator('[data-field=link-minutes]').isVisible(), `${N}: Keep apart takes tasks she has`); await top().locator('[data-link-kind=goes]').click(); ok(await top().locator('[data-field=link]').innerText() === 'Wash the jar', `${N}: back on Goes with it is still there`);
    await p.goBack(); await wait(); ok(await count() === 6 && await dialogs() === 0, `${N}: Back makes no task`);
    // Saved
    await openLink('s'); await type('Wash the jar'); await top().locator('.tl-search').press('Enter'); await wait(); await top().locator('[data-field=link-minutes]').fill('700'); await save(); ok(await dialogs() === 1 && await count() === 6, `${N}: 700 minutes is refused, nothing made (${await top().locator('.form-dialog-error').textContent()})`);
    await top().locator('[data-field=link-minutes]').fill('3'); await save(); let t = await byName('Wash the jar');
    ok(t && t.minutes === 3 && t.kind === 'turn' && t.every === 1 && t.unit === 'week' && !('typed' in t) && t.link.taskId === 's' && t.days, `${N}: saved with its link, planned with the starter (${JSON.stringify(t)})`);
    const lead = await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 's').map(e => e.day).join()); ok(t.days.split(',').every(x => lead.split(',').includes(x)), `${N}: on its days (${t.days} of ${lead})`);
    ok((await p.locator('.link-row-text').innerText()).startsWith('Wash the jar'), `${N}: it shows in the Links box`); await shot('box');
    await p.evaluate(() => undoChange()); ok(await count() === 6 && await p.evaluate(() => !appData.week.entries.some(e => !findTask(e.taskId) && e.taskId)), `${N}: one Undo takes task, link and its line away`); await p.evaluate(() => redoChange()); ok(!!await byName('Wash the jar'), `${N}: Redo`);
    // From one step's card, the day after, no minutes
    await openLink('w', 'h'); await type('Fold'); await add().click(); await wait(); await top().locator('[data-field=link-days]').fill('1'); await top().locator('[data-link-before="1"]').click(); await save(); t = await byName('Fold');
    ok(t.link.partId === 'h' && t.link.days === 1 && !t.link.before && t.days === '3' && t.minutes === 15 && t.every === 1 && t.unit === 'week', `${N}: after one step, the next day (${JSON.stringify(t)})`);
    await openLink('w', 'h'); await type('Sort'); await add().click(); await wait(); await top().locator('[data-field=link-days]').fill('1'); await save(); t = await byName('Sort'); ok(t.link.days === 1 && t.link.before && t.days === '1', `${N}: and the day before (${JSON.stringify(t)})`);
    // Edit task: made with the task's own save, with the schedule it has then
    let n = await count(); await p.evaluate(() => openTaskDialog(findTask('r'))); await wait(); const link = async name => { await top().locator('[data-action=add-link]').click(); await wait(); await type(name); await add().click(); await wait(); await top().locator('[data-field=link-minutes]').fill('4'); await save(); };
    await link('Shake the rug'); await link('Empty the dustpan'); const lines = () => top().locator('[data-links] .prep-line').allTextContents(); ok((await lines()).join() === 'Shake the rug is the same day as this,Empty the dustpan is the same day as this' && await count() === n, `${N}: two in Edit task, not made yet (${await lines()})`); await top().locator('[data-links]').scrollIntoViewIfNeeded(); await shot('edit');
    await top().locator('[data-links] .prep-line').first().click(); await wait(); ok(await top().locator('[data-field=link]').innerText() === 'Shake the rug' && await top().locator('[data-field=link-minutes]').inputValue() === '4', `${N}: its line opens again with name and minutes`); await top().locator('[data-field=link-minutes]').fill('6'); await save();
    await top().locator('[data-links] .prep-line').nth(1).click(); await wait(); await save('Remove link'); ok((await lines()).length === 1, `${N}: Remove link drops the other one`);
    await p.goBack(); await wait(); ok(await count() === n, `${N}: Back from Edit task makes nothing`);
    await p.evaluate(() => openTaskDialog(findTask('r'))); await wait(); await link('Shake the rug'); await top().locator('[data-field=every]').fill('3'); await save('Save'); t = await byName('Shake the rug'); ok(t && await count() === n + 1 && t.every === 3 && t.unit === 'week' && t.months.join() === '11,12,1' && t.link.taskId === 'r' && t.minutes === 4, `${N}: saved with the task, as often as it is now (${JSON.stringify(t)})`);
    // New task with a new linked one: one Undo for both
    n = await count(); await p.evaluate(() => openTaskDialog(null)); await wait(); await top().locator('[data-field=name]').fill('Iron shirts'); await link('Hang shirts'); await save('Save'); t = await byName('Hang shirts'); ok(await count() === n + 2 && t.link.taskId === (await byName('Iron shirts')).id, `${N}: a new task with a new linked task`); await p.evaluate(() => undoChange()); ok(await count() === n, `${N}: one Undo for both`);
    // Changing her mind to a task she has
    await openLink('s'); await type('Oops'); await add().click(); await wait(); await top().locator('[data-field=link]').click(); await wait(); await top().locator('.choice-list .choice-option', { hasText: 'Test smoke' }).click(); await wait(); ok(!await top().locator('[data-field=link-minutes]').isVisible(), `${N}: another pick hides the minutes`); await save(); ok(!await byName('Oops') && await count() === n, `${N}: and the typed one isn't made`); await p.evaluate(() => undoChange());
    // Over ten weeks each new task keeps its main task's days
    const off = await p.evaluate(() => {
      const out = []; for (const lead of ['s', 'w', 'r', 'i', 'm']) { let d = clone(appData); d.tasks = d.tasks.filter(t => t.id === lead).map(t => ({ ...t, lastDone: null, link: undefined, apart: undefined, months: [] })); d.dayLog = d.dayLog || []; const t = d.tasks[0], x = makeTask({ name: 'New', minutes: 3 }), row = { kind: 'follow', other: x.id, otherPart: null, part: null, roughly: false, days: 0, before: false, fresh: x };
        d.week = null; ensureWeek(d, '2026-12-14'); saveLinkRows(d, t, [], [row], '2026-12-14'); let led = 0, came = 0, alone = 0, weeks = new Set();
        for (let i = 0; i < 70; i++) { const day = addDays('2026-12-14', i); ensureWeek(d, day); const k = daysBetween(d.week.weekStart, day), on = id => d.week.entries.filter(e => e.taskId === id && e.day === k && !e.skipped); const a = on(lead), b = on(x.id); if (a.length) weeks.add(d.week.weekStart); led = weeks.size; came += a.length && b.length ? 1 : 0; alone += b.length && !a.length ? 1 : 0; for (const e of [...a, ...b]) { e.done = true; const o = d.tasks.find(q => q.id === e.taskId); if (e.partId) o.parts.find(q => q.id === e.partId).lastDone = day; else o.lastDone = day; } }
        out.push([lead, led, came, alone]); } return out; });
    ok(off.every(([, led, came, alone]) => led && came === led && !alone), `${N}: ten weeks, [task, weeks it came, together, alone] ${JSON.stringify(off)}`);
    ok(await p.evaluate(() => { openChoiceDialog({ title: 'x', choices: [{ value: 1, label: 'a' }], value: null, search: true, onPick: () => {} }); return !document.querySelector('.choice-new'); }), `${N}: other searches have no Add row`); await p.goBack(); await wait();
    const wide = await p.evaluate(() => document.documentElement.scrollWidth); ok(wide <= 360, `${N}: nothing sticks out at 360px (${wide})`); ok(!errors.length, `${N}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
