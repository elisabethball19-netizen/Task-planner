/* Logic checks for All tasks and To-do lists (her ask 2026-12-19): sorting and filtering, tick boxes and the bottom bar,
   batch edit, Done, Pause, Delete, saved to-do lists with ticks that mark tasks done, Reset ticks, Undo, both pages.
   Run from the repo root: node tests/tasklist_check.js */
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
const LONG = 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  {
    const p = await (await browser.newContext()).newPage(); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const g = makeGroup('Kitchen'), h = makeGroup('Floors'), o = makeGroup('Trips', false);
      const T = (name, f, gr = g) => makeTask({ groupId: gr.id, name, ...f });
      const data = { ...emptyData(), groups: [g, h, o], tasks: [T('b dishes', { minutes: 10, lastDone: '2026-12-10' }), T('A mop', { minutes: 40, lastDone: '2026-12-01' }, h), T('c fresh', { minutes: 5, lastDone: '2026-12-16' }),
        T('Daily', { kind: 'always', every: 1, unit: 'day', minutes: 15 }), T('Pack', { minutes: 60 }, o), T('Paused one', { paused: true, minutes: 5 })] };
      const names = v => taskListRows(data, '2026-12-16', v).map(t => t.name).join();
      return { next: names({ sort: 'next' }), az: names({ sort: 'az' }), short: names({ sort: 'short' }), long: names({ sort: 'long' }), last: names({ sort: 'last' }), group: names({ sort: 'group' }),
        kitchen15: names({ group: g.id, time: 15, sort: 'az' }), oneTime: names({ kind: 'oneTime' }), always: names({ kind: 'always' }), paused: names({ status: 'paused' }), all: taskListRows(data, '2026-12-16', { status: 'all' }).length };
    });
    ok(r.next.startsWith('A mop,Daily,b dishes') && r.next.endsWith('Pack'), `Up next: most due first, one-time last (${r.next})`);
    ok(r.az === 'A mop,b dishes,c fresh,Daily,Pack', `A to Z ignores case (${r.az})`);
    ok(r.short.startsWith('c fresh,b dishes') && r.long.startsWith('Pack,A mop'), `shortest and longest first (${r.short} / ${r.long})`);
    ok(r.last.startsWith('Daily,Pack,A mop'), `least recently done first, never done at the top (${r.last})`);
    ok(r.group.startsWith('b dishes,c fresh,Daily,A mop'), `by group in the library's order (${r.group})`);
    ok(r.kitchen15 === 'b dishes,c fresh,Daily' && r.oneTime === 'Pack' && r.always === 'Daily' && r.paused === 'Paused one' && r.all === 6, `filters: group and time, kind, paused (${r.kitchen15})`);
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    await p.click('[data-action=starter]'); await p.waitForTimeout(100);
    await p.evaluate(long => commitChange('Edit task', d => { d.tasks.find(t => t.name === 'Tidy the entry').name = long; }), LONG);
    const top = () => p.locator('.form-dialog').last();
    ok(await p.locator('.library-tabs [data-tab]').count() === 3 && await p.getAttribute('[data-tab=groups]', 'aria-pressed') === 'true', `${T}: Tasks has Groups, All tasks and To-do lists`);
    await p.click('[data-tab=all]');
    const active = await p.evaluate(() => appData.tasks.filter(t => !t.paused).length);
    ok(await p.locator('.tl-row').count() === active && (await p.textContent('.tl-count')) === `${active} tasks`, `${T}: All tasks lists every active task, not in groups (${active})`);
    await p.screenshot({ path: `${shots}/${T}-tasklist-360.png` });
    // Sort A to Z
    await p.click('[data-action=tl-sort]'); await top().locator('.choice-option', { hasText: 'A to Z' }).click(); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    const az = await p.locator('.tl-title').allTextContents();
    ok(JSON.stringify(az) === JSON.stringify([...az].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))) && (await p.textContent('[data-action=tl-sort]')).includes('A to Z'), `${T}: Sort A to Z`);
    // Filter Kitchen, 15 min or less
    await p.click('[data-action=tl-filter]'); await top().locator('[data-filter=group]', { hasText: 'Kitchen' }).click(); await top().locator('[data-filter=time][data-value="15"]').click();
    await p.screenshot({ path: `${shots}/${T}-tasklist-filter-360.png` });
    await top().locator('[aria-label="Show these"]').click(); await p.waitForTimeout(80);
    const kitchen = await p.evaluate(() => { const g = appData.groups.find(x => x.name === 'Kitchen'); return appData.tasks.filter(t => t.groupId === g.id && !t.paused && taskMinutes(t) <= 15).map(t => t.name).sort().join(); });
    ok((await p.locator('.tl-title').allTextContents()).sort().join() === kitchen && (await p.textContent('[data-action=tl-filter]')).includes('Kitchen · 15 min or less'), `${T}: Filter by group and time (${kitchen})`);
    await p.click('[data-action=tl-filter]'); await top().locator('[aria-label="Clear filters"]').click(); await p.waitForTimeout(80);
    ok(await p.locator('.tl-row').count() === active, `${T}: Clear filters shows everything again`);
    // Tick two: the bar comes up
    ok(await p.locator('#selectionBar').count() === 0, `${T}: no bar until something is ticked`);
    const row = n => p.locator('.tl-row', { hasText: n });
    await row('Clean the microwave').locator('.tl-check').check(); await row('Change towels').locator('.tl-check').check();
    ok((await p.textContent('#selectionBar .sel-count')) === '2 selected' && await p.locator('#selectionBar .sel-action').count() === 5, `${T}: ticking brings up the bottom bar with Edit, To-do list, Done today, Pause, Delete`);
    await p.screenshot({ path: `${shots}/${T}-tasklist-selected-360.png` });
    // Batch edit minutes and kind
    await p.click('[data-action=tl-batch-edit]');
    ok(await top().getAttribute('aria-label') === 'Edit 2 tasks', `${T}: Edit opens one editor for both`);
    await top().locator('[data-field=minutes]').fill('25'); await top().locator('[data-kind=pinned]').click();
    await p.screenshot({ path: `${shots}/${T}-tasklist-batch-360.png` });
    await top().locator('[aria-label=Apply]').click(); await p.waitForTimeout(120);
    const edited = await p.evaluate(() => appData.tasks.filter(t => ['Clean the microwave', 'Change towels'].includes(t.name)).map(t => `${t.minutes}/${t.kind}/${t.pinnedDay}/${t.every}${t.unit}`).join());
    ok(edited === '25/pinned/0/1month,25/pinned/0/1week', `${T}: batch edit changes only what was set (${edited})`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Change towels').minutes) === 5, `${T}: one Undo takes back the whole batch`);
    // Bad value changes nothing
    await p.click('[data-action=tl-batch-edit]'); await top().locator('[data-field=minutes]').fill('900'); await top().locator('[aria-label=Apply]').click();
    ok((await top().locator('.form-dialog-error').textContent()).includes('600') && await p.evaluate(() => appData.tasks.find(t => t.name === 'Change towels').minutes) === 5, `${T}: a bad value is refused for all`);
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await p.locator('#selectionBar').count() === 1, `${T}: Back closes the editor and keeps the selection`);
    // To-do list: new list from the ticked tasks
    await row(LONG).locator('.tl-check').check();
    await p.click('[data-action=tl-to-list]');
    ok(await top().getAttribute('aria-label') === 'New to-do list' && (await top().textContent()).includes('3 tasks'), `${T}: with no lists yet, To-do list starts a new one`);
    await top().locator('[aria-label=Save]').click();
    ok((await top().locator('.form-dialog-error').textContent()).length > 0, `${T}: a list needs a name`);
    await top().locator('[data-field=name]').fill('Saturday helper'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => appData.todoLists.length === 1 && appData.todoLists[0].taskIds.length === 3) && await p.locator('#selectionBar').count() === 0, `${T}: the list saves with the 3 tasks and the ticks clear`);
    // Adding more goes to a picked list, without doubles
    await row('Change towels').locator('.tl-check').check(); await row('Mop floors').locator('.tl-check').check();
    await p.click('[data-action=tl-to-list]'); await top().locator('.choice-option', { hasText: 'Saturday helper' }).click(); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(150);
    ok(await p.evaluate(() => appData.todoLists[0].taskIds.length) === 4 && (await p.textContent('.undo-toast')).includes('1 task added'), `${T}: adding to an existing list skips tasks already on it`);
    // Lists tab
    await p.click('[data-tab=lists]');
    ok(await p.locator('.tdl-card').count() === 1 && await p.locator('.tdl-card .tdl-item').count() === 4 && await p.locator('#selectionBar').count() === 0, `${T}: To-do lists shows the saved list with tick boxes`);
    await p.screenshot({ path: `${shots}/${T}-todolists-360.png` });
    const item = n => p.locator('.tdl-item', { hasText: n });
    await item('Change towels').locator('.restock-name').click(); await p.waitForTimeout(100);
    ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Change towels').lastDone) === '2026-12-16' && await item('Change towels').evaluate(el => el.classList.contains('done')), `${T}: ticking on a list marks the task done today`);
    const planned = await p.evaluate(() => { const t = appData.tasks.find(x => x.name === 'Change towels'); return appData.week?.entries.filter(e => e.taskId === t.id).map(e => e.done).join() || ''; });
    ok(!planned.includes('false'), `${T}: and ticks it on this week's plan if it was planned (${planned || 'not planned'})`);
    await item('Change towels').locator('.restock-name').click(); await p.waitForTimeout(100);
    ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Change towels').lastDone) === null, `${T}: unticking takes the done back`);
    await item('Change towels').locator('.restock-name').click(); await item('Mop floors').locator('.restock-name').click(); await p.waitForTimeout(100);
    await p.reload(); await p.waitForTimeout(100); await p.click('#bottomNav [data-view=tasks]');
    ok(await p.locator('.tdl-item.done').count() === 2, `${T}: ticks survive a reload`);
    await p.click('[data-action=tdl-reset]'); await p.waitForTimeout(80);
    ok(await p.locator('.tdl-item.done').count() === 0 && await p.evaluate(() => appData.tasks.find(t => t.name === 'Change towels').lastDone) === '2026-12-16', `${T}: Reset ticks clears the list for next time and keeps the done dates`);
    // Edit the list: take one off, rename
    await p.click('[data-action=tdl-edit]'); await top().locator('[data-action=tdl-remove]').first().click();
    await top().locator('[data-field=name]').fill('Niece, Saturdays'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.todoLists[0].name === 'Niece, Saturdays' && appData.todoLists[0].taskIds.length === 3), `${T}: the list can be renamed and a task taken off`);
    // Batch Done, Pause, Delete from All tasks
    await p.click('[data-tab=all]');
    await row('Clean the oven').locator('.tl-check').check(); await p.click('[data-action=tl-done]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Clean the oven').lastDone) === '2026-12-16', `${T}: Done today from the bar`);
    await row('Clean the oven').locator('.tl-check').check(); await row('Wash pillows').locator('.tl-check').check(); await p.click('[data-action=tl-pause]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.filter(t => t.paused).length) === 2 && await p.locator('.tl-row', { hasText: 'Wash pillows' }).count() === 0, `${T}: Pause from the bar; paused tasks leave the Active list`);
    await p.click('[data-action=tl-filter]'); await top().locator('[data-filter=status][data-value=paused]').click(); await top().locator('[aria-label="Show these"]').click(); await p.waitForTimeout(80);
    await p.click('[data-action=tl-select-all]');
    ok(await p.locator('#selectionBar [data-action=tl-resume]').count() === 1, `${T}: with only paused tasks ticked the bar offers Resume`);
    await p.click('[data-action=tl-resume]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.filter(t => t.paused).length) === 0, `${T}: Resume from the bar`);
    await p.click('[data-action=tl-filter]'); await top().locator('[aria-label="Clear filters"]').click(); await p.waitForTimeout(80);
    const before = await p.evaluate(() => appData.tasks.length);
    await row(LONG).locator('.tl-check').check(); await p.click('[data-action=tl-delete]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.length) === before - 1 && await p.evaluate(() => appData.todoLists[0].taskIds.length) === 2, `${T}: Delete removes the task and takes it off lists`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.length) === before && await p.evaluate(() => appData.todoLists[0].taskIds.length) === 3, `${T}: Undo brings it back on its list`);
    // Bar goes away on other screens
    await row('Change towels').locator('.tl-check').check(); await p.click('#bottomNav [data-view=today]');
    ok(await p.locator('#selectionBar').count() === 0, `${T}: the bar only shows on All tasks`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: no sideways scroll`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
