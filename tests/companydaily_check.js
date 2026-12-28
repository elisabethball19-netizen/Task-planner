/* Logic checks for S176: 'Don’t schedule during company' on Every day tasks, the same setting as the task's switch in 'Keep doing
   while company’s here' (Settings and Add company): each side, Undo, X, See all, hold to edit, older lists. js/calendar.js keepSet /
   syncKeep / saveKeep. Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/companydaily_check.js */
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
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; const T = f => d.tasks.push(makeTask({ minutes: 5, lastDone: '2026-12-01', ...f }));
        T({ id: 'f', name: 'Floss the kids and brush everyone’s teeth before bedtime stories', kind: 'always' }); for (const x of 'ABCDEF') T({ id: x, name: 'Daily ' + x, kind: 'always' }); T({ id: 'w', name: 'Water plants' }); T({ id: 'm', name: 'Mop' });
        d.events.push(touch({ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-14', endDate: '2026-12-15', repeat: 'none', done: {} }));
        // An older list: two tasks picked, one of them daily
        d.prepLists = [touch({ id: 'cl', kind: 'company', prep: [], keep: ['A', 'w'] })]; }); showView('today'); });
    const wait = (n = 160) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), depth = () => p.locator('.form-dialog').count();
    const today = id => p.evaluate(id => todaysDaily(id), id), off = () => p.evaluate(() => appData.tasks.filter(t => t.noCompany).map(t => t.id).join());
    await p.evaluate(() => { window.todaysDaily = id => { showView('today'); renderView(); return document.querySelector('#main, main').innerText.includes(findTask(id).name); }; });
    const save = async () => { await top().locator('.form-dialog-actions [aria-label^=Save]').click(); await wait(); };
    const edit = async id => { await p.evaluate(id => { openTaskDialog(findTask(id)); }, id); await wait(); };
    const sw = () => top().locator('[data-field=noCompany]'), keepSw = id => top().locator(`[data-keep="${id}"]`);
    const list = async () => { await p.evaluate(() => { openPrepListDialog('company'); }); await wait(); await top().locator('[data-prep-fold=keep]').click(); await wait(); };
    ok(await off() === '' && await today('f') && await today('A'), `${N}: daily tasks show during company, picked in an older list or not`);
    await edit('f'); ok(await sw().isVisible() && !(await sw().isChecked()), `${N}: the switch is there, off`);
    await sw().click(); await sw().scrollIntoViewIfNeeded(); await wait(300); await p.screenshot({ path: `${shots}/${N}-cd-edit-360.png` });
    await p.goBack(); await wait(); ok(await off() === '', `${N}: Back keeps it off`);
    await edit('f'); await sw().click(); await save(); ok(await off() === 'f' && !(await today('f')) && await today('B'), `${N}: on: that task leaves Today, the others stay`);
    ok(await p.evaluate(() => everyDayFilter(appData, '2026-12-16')(findTask('f'))), `${N}: it is back the day after the visit`);
    await list(); ok(!(await keepSw('f').isChecked()) && await keepSw('A').isChecked() && await keepSw('B').isChecked() && await keepSw('w').isChecked(), `${N}: Keep doing shows the same: off for it, on for the others and the older pick`);
    ok(await top().locator('.keep-list .switch-option').count() === 5 && (await top().locator('.pack-fold-count').last().textContent()).startsWith('7 of 9'), `${N}: the list stays short (${await top().locator('.pack-fold-count').last().textContent()})`);
    await p.screenshot({ path: `${shots}/${N}-cd-list-360.png` });
    await keepSw('f').click(); await keepSw('A').click(); ok((await top().locator('.pack-fold-count').last().textContent()).startsWith('7 of 9'), `${N}: the count follows`);
    await p.goBack(); await wait(); ok(await off() === 'f', `${N}: Back changes nothing`);
    await list(); await keepSw('f').click(); await keepSw('A').click(); await save(); ok(await off() === 'A' && await today('f') && !(await today('A')), `${N}: switched in the list, the tasks follow (${await off()})`);
    ok(await p.evaluate(() => prepListFor(appData, 'company').keep.join()) === 'w', `${N}: the other task's pick is kept`);
    await edit('A'); ok(await sw().isChecked(), `${N}: Edit task shows it`); await p.goBack(); await wait();
    await p.evaluate(() => undoChange()); ok(await off() === 'f', `${N}: one Undo puts both back`); await p.evaluate(() => redoChange()); ok(await off() === 'A', `${N}: Redo`);
    // See all, and a task edited meanwhile by a hold
    await list(); await top().locator('[data-action=all-keep]').click(); await wait(); ok(await top().locator('[data-keep]').count() === 9, `${N}: See all has every task`);
    await keepSw('C').click();
    const row = await top().locator('.switch-option', { hasText: 'Daily D' }).boundingBox(); await p.mouse.move(row.x + 90, row.y + row.height / 2); await p.mouse.down(); await wait(900); await p.mouse.up(); await wait(400);
    ok(await depth() === 3 && await sw().count() === 1, `${N}: a hold opens Edit task over it`); await sw().click(); await save(); await wait(200);
    ok(await depth() === 2 && !(await keepSw('D').isChecked()) && !(await keepSw('C').isChecked()), `${N}: the list follows Edit task and keeps the open change`);
    await save(); await save(); ok(await off() === 'A,C,D', `${N}: saved together (${await off()})`);
    // From the visit itself
    await p.evaluate(() => { openEventDialog(appData.events[0]); }); await wait(); await keepSw('C').click(); await top().locator('.keep-list').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${N}-cd-event-360.png` }); await save(); ok(await off() === 'A,D', `${N}: Edit company visit changes it too (${await off()})`);
    // Another task: picked in the list wins back over its own switch, and the other way round
    await edit('w'); await sw().click(); await save(); await list(); ok(!(await keepSw('w').count()) || !(await keepSw('w').isChecked()), `${N}: a Roughly task with the switch on isn't in Keep doing`); await p.goBack(); await wait();
    const file = await p.evaluate(() => { const d = normalizeData(clone(appData)); return d.tasks.filter(t => t.noCompany).map(t => t.id).join(); }); ok(file === 'A,D,w', `${N}: kept when saved data is read again (${file})`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= 360) && !errors.length, `${N}: no sideways scroll, no errors ${errors.join('; ')}`);
    await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
