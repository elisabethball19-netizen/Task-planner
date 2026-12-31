/* S348 (her ask 2026-12-31): 'Add “…” as a new task' in a to-do list's window opens Quick add with the name filled in; saving lands on the
   list with the new task shadowed, closing it goes back to the list's window as it was (`openListDialog`, `goToList` in js/tasklist.js,
   preset.list of `openQuickAdd`). Real touches, fixed clock (Wed 2026-12-30), both pages. Run: node tests/listadd_check.js */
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
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), p = await (await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' })).newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000); const wait = (n = 100) => p.waitForTimeout(n);
    await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => {
      commitChange('x', d => { d.settings.setupDone = true; const add = f => d.tasks.push(makeTask({ kind: 'turn', every: 1, unit: 'week', minutes: 10, lastDone: '2026-12-28', ...f }));
        const ids = []; for (let i = 0; i < 16; i++) { add({ id: `w${i}`, name: `Weekly job ${i}` }); ids.push(`w${i}`); }
        add({ id: 'smoke', name: 'Test smoke detectors', every: 6, unit: 'month' });
        d.events.push(touch({ id: 'tq', kind: 'trip', name: 'Lake', date: '2027-01-10', endDate: '2027-01-12', repeat: 'none' }));
        d.todoLists = [touch({ id: 'A', name: 'Avery', taskIds: ids, ticks: {} }), touch({ id: 'B', name: 'Errands', taskIds: ['w1'], ticks: {} })]; });
      writeSet('ui:openTodoLists', new Set(['A', 'B'])); noteBackup({ asked: '2026-12-30' }); appStorage.write(LIBRARY_TAB_KEY, 'lists'); showView('tasks'); undoStack = []; scrollTo(0, 0);
    }); await wait();
    const top = () => p.locator('.form-dialog').last(), f = n => top().locator(`[data-field=${n}]`), pick = () => top().locator('[data-action-input=tdl-pick]'), title = () => top().getAttribute('aria-label'), save = async () => { await top().locator('[data-dialog-act=save]').tap(); await wait(200); };
    const n = () => p.evaluate(() => [appData.tasks.length, ...appData.todoLists.map(l => l.taskIds.length)].join()), undos = () => p.evaluate(() => undoStack.length), edit = async id => { await p.locator(`[data-list-id=${id}] [data-action=tdl-edit]`).evaluate(e => e.click()); await wait(); };
    // Landed: on the lists, no window, no window left in history, these rows lit up and in view on that list.
    const landed = (list, names) => p.evaluate(([list, names]) => { const lit = [...document.querySelectorAll('.locate-flash')], nav = document.getElementById('bottomNav').getBoundingClientRect().top, b = lit[0]?.getBoundingClientRect(); return currentView === 'tasks' && libraryTab() === 'lists' && !document.querySelector('.form-dialog') && !history.state?.taskPlannerDialog && lit.map(e => e.querySelector('.restock-name').textContent).join() === names && lit.every(e => e.closest('.tdl-card').dataset.listId === list) && b.top >= 0 && b.bottom <= nav; }, [list, names]);
    ok(await n() === '17,16,1', `${T}: start (${await n()})`);
    // ---- her case: Test on Avery, with other changes made in the window first
    await edit('A'); await f('name').fill('Avery H'); await top().locator('.tl-row', { hasText: 'Weekly job 3' }).tap(); await pick().fill('  Test '); await wait(); await p.screenshot({ path: `${shots}/${T}-listadd-1.png` });
    await top().locator('[data-new]').tap(); await wait();
    ok(await title() === 'Quick add' && await f('name').inputValue() === 'Test' && await top().locator('[data-when-box]').innerText() === 'No date' && await top().locator('[data-mode]').count() === 0 && await p.evaluate(() => !document.activeElement.matches('input')), `${T}: Quick add opens with the name, no date, no Packing list tab, keyboard down`); await p.screenshot({ path: `${shots}/${T}-listadd-2.png` });
    for (const how of ['Back', 'X']) { if (how === 'Back') await p.goBack(); else await top().locator('[data-dialog-act=cancel]').tap(); await wait(200);
      ok(await title() === 'Edit list' && await p.locator('.form-dialog').count() === 1 && await f('name').inputValue() === 'Avery H' && await pick().inputValue() === '  Test ' && await n() === '17,16,1', `${T}: ${how} is the list's window as it was, nothing saved`); await top().locator('[data-new]').tap(); await wait(); }
    await f('name').fill('Test the new vacuum cleaner on the upstairs carpet'); await f('minutes').fill('25'); await save(); await p.screenshot({ path: `${shots}/${T}-listadd-3.png` });
    ok(await landed('A', 'Test the new vacuum cleaner on the upstairs carpet'), `${T}: saving lands on the list, the new task shadowed and in view`);
    ok(await p.evaluate(() => { const l = appData.todoLists[0], t = findTask(l.taskIds.at(-1)); return l.name === 'Avery H' && !l.taskIds.includes('w3') && l.taskIds.length === 16 && t.minutes === 25 && !t.repeats && !t.dueDate; }) && await undos() === 1, `${T}: the list's other changes are saved with it, one step`);
    await p.locator('#undo').evaluate(e => e.click()); await wait(); ok(await n() === '17,16,1' && await p.evaluate(() => appData.todoLists[0].name) === 'Avery', `${T}: one Undo takes all of it back`);
    // ---- Enter, a date, a search on the page
    await p.locator('[data-action-input=tdl-search]').fill('Errands'); await wait(); await p.evaluate(() => openListDialog(appData.todoLists[1])); await pick().fill('Post office'); await pick().press('Enter'); await wait(); ok(await title() === 'Quick add', `${T}: Enter does the same`);
    await top().locator('[data-when-box]').tap(); await wait(); await top().locator('button', { hasText: /^31$/ }).first().tap(); await wait(); if (await title() !== 'Quick add') await save(); const when = await top().locator('[data-when-box]').innerText(); await save();
    ok(when === 'Tomorrow' && await landed('B', 'Post office') && await p.evaluate(() => { const t = appData.tasks.at(-1); return appData.week.entries.some(e => e.taskId === t.id) && listSearch === ''; }), `${T}: with a date it is on the list and on its day (${when})`);
    // ---- Repeats: there and back, saved from the full form
    await edit('B'); await pick().fill('Water ferns'); await top().locator('[data-new]').tap(); await wait(); await f('repeat').tap(); await wait(); ok(await f('sched').isVisible() && await f('name').inputValue() === 'Water ferns' && await top().locator('[data-mode]').count() === 0, `${T}: Repeats opens the full form`);
    await f('repeat').evaluate(e => e.click()); await wait(); ok(await top().locator('[data-when-box]').innerText() === 'No date', `${T}: and back, still no date`); await f('repeat').evaluate(e => e.click()); await wait(); await save();
    ok(await landed('B', 'Water ferns') && await p.evaluate(() => appData.tasks.at(-1).repeats !== false), `${T}: a repeating task lands on the list too`);
    // ---- several at once
    await edit('B'); await pick().fill('Bank'); await top().locator('[data-new]').tap(); await wait(); await top().locator('[data-add-several]').tap(); await wait(); await f('lines').fill('Bank\nPharmacy, 5 min'); await save();
    ok(await landed('B', 'Bank,Pharmacy') && await n() === '21,16,5', `${T}: Add several puts them all on the list (${await n()})`);
    // ---- the check with a new name left in the box; a name she has; after a switch the words are only a search
    await edit('B'); await pick().fill('Library'); await save(); ok(await title() === 'Quick add' && await f('name').inputValue() === 'Library' && await n() === '21,16,5', `${T}: the check with a new name typed asks the same way`); await p.goBack(); await wait(); await pick().fill('test SMOKE detectors'); await wait(); ok(await top().locator('[data-new]').count() === 0, `${T}: a name she has is no new task`); await save(); ok(await n() === '21,16,6' && await p.locator('.form-dialog').count() === 0, `${T}: it goes on the list`);
    await edit('B'); await pick().fill('job 5'); await wait(); await top().locator('.tl-row', { hasText: 'Weekly job 5' }).tap(); await save(); ok(await n() === '21,16,7' && await p.locator('.form-dialog').count() === 0, `${T}: search words after a switch are no task`);
    // ---- a new list: its name first
    await p.locator('main > .add-part[data-action=tdl-add]').tap(); await wait(); await pick().fill('Buy stamps'); await top().locator('[data-new]').tap(); await wait(); ok(await title() === 'New to-do list' && /name/.test(await top().locator('.form-dialog-error').innerText()), `${T}: a new list asks for its name first`);
    await f('name').fill('errands'); await top().locator('[data-new]').tap(); await wait(); ok(/already a list/.test(await top().locator('.form-dialog-error').innerText()), `${T}: not a name another list has`);
    await f('name').fill('Mail'); await top().locator('.tl-row', { hasText: 'Weekly job 2' }).count(); await top().locator('[data-new]').tap(); await wait(); await f('name').fill(' '); await save(); ok(await title() === 'Quick add' && await n() === '21,16,7', `${T}: a task with no name is refused`); await f('name').fill('Buy stamps'); await save();
    ok(await n() === '22,16,7,1' && await landed(await p.evaluate(() => appData.todoLists[2].id), 'Buy stamps'), `${T}: the new list is made with it (${await n()})`);
    // ---- the + is as before
    await p.locator('#quickAdd').tap(); await wait(); await f('name').fill('Plain one'); await save(); ok(await p.evaluate(() => currentView) === 'week' && await n() === '23,16,7,1', `${T}: the + still goes to the day`);
    ok(!errors.length, `${T}: no errors ${errors.join(' | ')}`);
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
