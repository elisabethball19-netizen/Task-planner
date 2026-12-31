/* S345 (her ask 2026-12-31): on a to-do list only the box ticks; the name opens the task on How often (`openOnHowOften`, `openListSpot` in
   js/tasklist.js). S346: no green check on the steps of a task that is all done, and its line goes by its steps (`stepsBox`, `entryLastDone`
   in js/week.js). Real touches, fixed clock (Wed 2026-12-30), both pages. Run: node tests/listopen_check.js */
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
      commitChange('x', d => { d.settings.setupDone = true; d.settings.showLastDone = true; const add = f => d.tasks.push(makeTask({ kind: 'turn', every: 1, unit: 'week', minutes: 10, lastDone: '2026-12-28', ...f }));
        const ids = []; for (let i = 0; i < 14; i++) { add({ id: `w${i}`, name: i === 3 ? 'Wipe down every shelf of the tall bookshelf in the hallway' : `Weekly job ${i}` }); ids.push(`w${i}`); }
        add({ id: 'mon', name: 'Wash curtains', unit: 'month' }); add({ id: 'pau', name: 'Rake leaves', paused: true }); add({ id: 'fin', name: 'Return library books', repeats: false, lastDone: null }); add({ id: 'day', name: 'Dishes', kind: 'always', unit: 'day' });
        d.todoLists = [touch({ id: 'A', name: 'Avery', taskIds: [...ids, 'mon', 'pau', 'fin', 'day'], ticks: {} }), touch({ id: 'B', name: 'Errands', taskIds: ['w1'], ticks: {} })]; });
      writeSet('ui:openTodoLists', new Set(['A', 'B'])); undoStack = []; noteBackup({ asked: '2026-12-30' }); appStorage.write(LIBRARY_TAB_KEY, 'lists'); showView('tasks'); scrollTo(0, 0);
    }); await wait();
    const row = t => p.locator('[data-list-id=A] .tdl-item', { hasText: t }).first(), y = () => p.evaluate(() => Math.round(scrollY)), tab = () => p.evaluate(() => `${currentView} ${libraryTab()}`), ticks = () => p.evaluate(() => appData.tasks.filter(t => t.lastDone === '2026-12-30').length);
    const open = p.locator('.task-row.open'), seen = () => open.evaluate(e => { const b = e.getBoundingClientRect(), nav = document.getElementById('bottomNav').getBoundingClientRect().top; return b.top >= 0 && b.top < nav - 60; });
    await p.screenshot({ path: `${shots}/${T}-listopen.png` });
    const m = await row('Wipe down').evaluate(e => { const x = q => e.querySelector(q).getBoundingClientRect(), box = x('.done-check'), label = x('label'), name = x('.restock-name'), min = x('.days-task-min'), r = e.getBoundingClientRect(); return { gap: Math.round(name.left - box.right), label: [Math.round(label.width), Math.round(label.height)], row: Math.round(r.height), end: Math.round(r.right - min.right), size: getComputedStyle(e.querySelector('.restock-name')).fontSize, wide: document.documentElement.scrollWidth <= innerWidth }; });
    ok(m.gap >= 8 && m.gap <= 14 && m.label[0] >= 40 && m.label[1] >= 36 && m.end <= 1 && m.size === '16px' && m.wide, `${T}: the row looks as before (${JSON.stringify(m)})`);
    // ---- the name, for each kind of task
    for (const [name, card, search] of [['Weekly job 12', 'bucket:weekly'], ['Wash curtains', 'bucket:monthly', 'nothing like it'], ['Rake leaves', '__paused'], ['Dishes', null]]) {
      if (search) await p.evaluate(q => { groupSearch = q; }, search);
      await row(name).evaluate(e => e.scrollIntoView({ block: 'center' })); await wait(); const was = await y(); await row(name).locator('.tdl-open').tap(); await wait();
      const at = await open.evaluate(e => e.closest('.group-card').dataset.groupId); ok(await tab() === 'tasks groups' && (await open.innerText()).includes(name) && (!card || at === card) && await seen() && await p.locator('.locate-flash').count() === 1, `${T}: ${name} opens on How often, in view, with the shadow (${at})`);
      if (name === 'Weekly job 12') await p.screenshot({ path: `${shots}/${T}-listopen-there.png` });
      await p.goBack(); await wait(); ok(await tab() === 'tasks lists' && await y() === was, `${T}: Back is the same spot (${was}, ${await y()})`); }
    ok(await ticks() === 0 && await p.evaluate(() => undoStack.length) === 0, `${T}: nothing was ticked`);
    // ---- a window closed on the list later stays put
    await p.evaluate(() => scrollTo(0, 0)); await p.locator('[data-list-id=B] [data-action=tdl-edit]').evaluate(e => e.click()); await wait(); await p.goBack(); await wait(200); ok(await tab() === 'tasks lists' && await y() === 0, `${T}: closing a window afterwards does not jump (${await y()})`);
    // ---- only the box ticks; a finished one is under Completed; by another page and back
    await row('Return library').scrollIntoViewIfNeeded(); await row('Return library').locator('.done-check').tap(); await wait(); ok(await ticks() === 1 && await tab() === 'tasks lists', `${T}: the box ticks`);
    await row('Return library').locator('.tdl-open').tap(); await wait(); ok(await open.evaluate(e => e.closest('.group-card').dataset.groupId) === '__completed' && await seen(), `${T}: a finished one opens under Completed`);
    await p.locator('#bottomNav [data-view=week]').tap(); await wait(); await p.goBack(); await wait(); ok(await tab() === 'tasks groups', `${T}: Back from another page`); await p.goBack(); await wait(); ok(await tab() === 'tasks lists', `${T}: and again to the list`);
    await p.locator('[data-action-input=tdl-search]').fill('curtains'); await wait(); await row('Wash curtains').locator('.tdl-open').tap(); await wait(); await p.goBack(); await wait(); ok(await p.locator('.tdl-item').count() === 1 && await p.locator('[data-action-input=tdl-search]').inputValue() === 'curtains', `${T}: a search on the lists is still there`);
    // ---- S346: steps checked off one by one
    await p.evaluate(() => { commitChange('x', d => { d.tasks.push(makeTask({ id: 'st', name: 'Plan the garden', repeats: false, minutes: 20, parts: [{ id: 'a', name: 'Measure the beds', minutes: 5 }, { id: 'b', name: 'Pick seeds', minutes: 5 }, { id: 'c', name: 'Draw a plan', minutes: 10 }] }), makeTask({ id: 'dd', name: 'Evening round', kind: 'always', unit: 'day', parts: [{ id: 'e', name: 'Lights', minutes: 1 }, { id: 'f', name: 'Doors', minutes: 1 }] })); d.week.entries.push(newEntry({ taskId: 'st', day: dayIndex('2026-12-30', firstWeekday(d)), oneTime: true })); }); openEntry = `e:${appData.week.entries.find(e => e.taskId === 'st').id}`; showView('week'); }); await wait();
    const card = p.locator('.plan-task', { hasText: 'Plan the garden' }).first(), marks = l => l.locator('.step-row .plan-task-check').count(), step = id => p.evaluate(id => commitChange('s', d => setStepDone(d, id === 'e' || id === 'f' ? 'dd' : 'st', id, true, todayString())), id);
    ok(/Not done yet/.test(await card.locator('.plan-task-line').innerText()), `${T}: S346 not done yet at first`); await step('a'); await step('b'); await wait(); ok(await marks(card) === 2, `${T}: S346 some steps done: those have the check`);
    await step('c'); await wait(); await p.evaluate(() => { openDone.add('2026-12-30'); renderView(); }); await wait(); const line = await card.locator('.plan-task-line').innerText();
    ok(await card.evaluate(e => !!e.closest('.day-done')) && await marks(card) === 0 && /Last done Dec 30/.test(line), `${T}: S346 all done: no checks, and its line says when (${line.replace(/\s+/g, ' ')})`); await card.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${shots}/${T}-stepsdone.png` });
    await p.evaluate(() => { openEntry = 'd:dd'; renderView(); }); await step('e'); await wait(); const daily = p.locator('.daily-card .plan-task.open'); ok(await marks(daily) === 1, `${T}: S346 a daily task halfway`); await step('f'); await wait(); ok(await marks(daily) === 0 && /Done today/.test(await daily.innerText()), `${T}: S346 and all done`);
    ok(!errors.length, `${T}: no errors ${errors.join(' | ')}`);
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
