/* Logic checks for S378: a new task stands on top of Company, Trips and Holidays under New until the check confirms it there
   (js/setlists.js: isNewIn, confirmNew; task.newIn, set in js/library.js), and of Outdoor tasks (S379). Fixed clock. Run from the repo root: node tests/newtop_check.js */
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
    p.setDefaultTimeout(5000); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${page}`);
    const wait = (n = 250) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), shot = n => p.screenshot({ path: `${shots}/${N}-newtop-${n}-360.png` });
    const secs = () => top().locator('[data-set-sec]').evaluateAll(l => l.map(s => s.dataset.setSec + ':' + [...s.querySelectorAll('.tl-title')].map(x => x.textContent.slice(0, 6)).join('+')).join(' '));
    const open = async () => { await p.evaluate(() => openKeepOffList()); await wait(); }, tab = async k => { await top().locator(`[data-off-tab=${k}]`).click(); await wait(80); }, on = () => top().locator('[data-off-tab][aria-selected=true]').getAttribute('data-off-tab');
    const save = async () => { await top().locator('[data-dialog-act=save]').click(); await wait(400); }, newIn = n => p.evaluate(n => (appData.tasks.find(t => t.name.startsWith(n)).newIn || []).join(), n), undos = () => p.evaluate(() => undoStack.length);
    await p.evaluate(() => { commitChange('x', d => { addStarterTasks(d); d.tasks = d.tasks.filter((t, i) => i % 6 === 0); d.tasks.push(makeTask({ name: 'Zebra old', lastDone: '2026-12-01' })); }); showView('tasks'); renderView(); });
    await open(); ok(!/new:/.test(await secs()) && await on() === 'noCompany', `${N}: starter and older tasks are not new`); await save();
    // Added through the window, as she does
    const add = async (name, repeat = true) => { await p.evaluate(() => openQuickAdd()); await wait(); await top().locator('[data-field=name]').fill(name); const r = top().locator('[data-field=repeat]'); if (await r.isChecked() !== repeat) { await r.click(); await wait(); } await save(); };
    const LONG = 'Vacuum every corner of the upstairs homeschool room and the hall'; await add(LONG); await add('Once only', false); await add('Wipe shelves');
    ok(await newIn('Vacuum') === 'outdoor,noCompany,noTrips,noHolidays' && await newIn('Once') === 'outdoor', `${N}: a new repeating task is new on all three, a one-time one not`);
    await open(); ok((await secs()).startsWith('new:Vacuum+Wipe s ') && (await secs()).split('Vacuum').length === 2, `${N}: on top under New, only there (${await secs()})`);
    ok(await top().locator('[data-set-sec=new] .pack-fold-count').textContent() === '2 of 2 on' && /until you tap the check/.test(await top().locator('[data-set-sec=new]').textContent()), `${N}: its count and note`); await shot('company');
    await tab('noTrips'); ok(/^new:Vacuum\+Wipe s /.test(await secs()), `${N}: on Trips too`); await shot('trips'); await tab('noHolidays'); ok(/^new:Vacuum\+Wipe s /.test(await secs()), `${N}: and Holidays`); await shot('holidays');
    await p.goBack(); await wait(400); ok(await newIn('Wipe') === 'outdoor,noCompany,noTrips,noHolidays' && await p.locator('.form-dialog').count() === 0, `${N}: Back confirms nothing and doesn't ask`);
    // Outdoor tasks (S379): one-time tasks too, its own confirming
    const outdoors = async () => { await p.evaluate(() => openOutdoorList()); await wait(); }, u0 = await undos();
    await outdoors(); ok((await secs()).startsWith('new:Once o+Vacuum+Wipe s ') && /until you tap the check/.test(await top().textContent()) && await top().locator('[data-set-sec=new] .tl-meta').first().textContent() === 'One-time', `${N}: on top of Outdoor tasks (${await secs()})`); await shot('outdoor');
    await p.goBack(); await wait(400); ok(await newIn('Once') === 'outdoor' && await p.locator('.form-dialog').count() === 0, `${N}: Back leaves them new there`);
    await outdoors(); await top().locator('[data-set-sec=new] [data-set-switch]').nth(1).click(); await save(); ok(await newIn('Once') === '' && await newIn('Vacuum') === 'noCompany,noTrips,noHolidays' && await p.evaluate(() => appData.tasks.filter(t => t.outdoor).length) === 1 && await undos() === u0 + 1, `${N}: the check saves and confirms Outdoor tasks only`);
    await p.evaluate(() => undoChange()); ok(await newIn('Once') === 'outdoor', `${N}: Undo brings New back there`); await outdoors(); await save(); ok(await newIn('Once') === '' && await undos() === u0, `${N}: only looked at, no Undo step`);
    await outdoors(); ok(!/new:/.test(await secs()), `${N}: nothing new any more`); await save();
    const made = await p.evaluate(() => { const d = clone(appData), a = addOneTimeTask(d, todayString(), { name: 'A', minutes: 5, dueDate: null }), b = addOneTimeTask(d, todayString(), { name: 'B', minutes: 5, dueDate: null, isNew: false }); return JSON.stringify([a.newIn, b.newIn || null]); }); ok(made === '[["outdoor"],null]', `${N}: weather prep the app adds is not new`);
    // Only the tabs she looked at are confirmed; no change = no Undo step
    const u = await undos(); await open(); await save(); ok(await newIn('Wipe') === 'noTrips,noHolidays' && await undos() === u, `${N}: the check confirms Company only, no Undo step`);
    await open(); ok(await on() === 'noTrips' && /^new:/.test(await secs()), `${N}: opens on the next list with something new`); await tab('noCompany'); ok(!/new:/.test(await secs()) && /Vacuum/.test(await secs()), `${N}: on Company back in its own section`);
    // A switch under New, kept over the tabs, saved as one Undo step
    await tab('noTrips'); const sw = id => top().locator('[data-set-sec=new] [data-set-switch]').nth(id), was = await sw(0).isChecked(); await sw(0).click(); ok(/^(1|2) of 2 on|^0 of 2 on/.test(await top().locator('[data-set-sec=new] .pack-fold-count').textContent()) && /^new:Vacuum/.test(await secs()), `${N}: a switch leaves it on top`);
    await top().locator('[data-action-input=set-list]').fill('homeschool'); ok(await secs() === 'new:Vacuum', `${N}: search finds it`); await top().locator('[data-action-input=set-list]').fill('');
    await save(); ok(await newIn('Vacuum') === 'noHolidays' && await newIn('Wipe') === 'noHolidays' && await p.evaluate(() => offTrips(appData.tasks.find(t => t.name.startsWith('Vacuum')))) === was && await undos() === u + 1, `${N}: saved and confirmed in one Undo step`);
    await p.evaluate(() => undoChange()); ok(await newIn('Vacuum') === 'noTrips,noHolidays', `${N}: Undo brings New back`); await p.evaluate(() => redoChange()); ok(await newIn('Vacuum') === 'noHolidays', `${N}: Redo`);
    await p.reload(); await wait(); ok(await newIn('Vacuum') === 'noHolidays' && await p.evaluate(() => JSON.stringify(normalizeData(JSON.parse(JSON.stringify(appData))).tasks) === JSON.stringify(appData.tasks)), `${N}: kept after reopening and in a backup`);
    await open(); ok(await on() === 'noHolidays', `${N}: Holidays is left`); await save(); ok(await p.evaluate(() => appData.tasks.every(t => !('newIn' in t))), `${N}: all confirmed, nothing left on the tasks`);
    await open(); ok(await on() === 'noCompany' && !/new:/.test(await secs()), `${N}: nothing new, opens on Company`); await save();
    // A one-time task that starts repeating; a plain edit doesn't make it new; paused stays under Paused
    await p.evaluate(() => openTaskDialog(appData.tasks.find(t => t.name === 'Once only'))); await wait(); await top().locator('[data-field=repeat]').click(); await wait(); await save(); ok(await newIn('Once') === 'noCompany,noTrips,noHolidays', `${N}: one-time turned repeating is new`);
    await p.evaluate(() => openTaskDialog(appData.tasks.find(t => t.name === 'Wipe shelves'))); await wait(); await top().locator('[data-field=name]').fill('Wipe shelf'); await save(); ok(await newIn('Wipe') === '', `${N}: editing doesn't make a task new`);
    await p.evaluate(() => saveQuietly(d => { d.tasks.find(t => t.name === 'Once only').paused = true; })); await open(); ok(!/new:/.test(await secs()) && /paused:.*Once o/.test(await secs()), `${N}: paused goes under Paused`); await save();
    ok(!errors.length, `${N}: no page errors ${errors}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
