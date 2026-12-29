/* Logic checks for S205: Planned together under the three dots on How often (`openTogetherList`, `openTagTasks` in js/setlists.js).
   Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/togetherlist_check.js */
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
    const wait = (n = 220) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), title = () => top().getAttribute('aria-label'), tag = id => top().locator(`[data-tag-id="${id}"]`), undos = () => p.evaluate(() => undoStack.length), raw = () => p.evaluate(() => JSON.stringify([appData.tasks, appData.groups])), tags = id => p.evaluate(id => findTask(id).tags.join(), id);
    const shot = async n => { await p.evaluate(() => document.querySelector('.undo-toast')?.remove()); await wait(); await p.screenshot({ path: `${shots}/${N}-${n}-360.png` }); }, open = async () => { await p.click('[data-action=task-settings]'); await wait(); await top().locator('[data-task-settings=together]').click(); await wait(); };
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.groups = [touch({ id: 'up', name: 'Upstairs', together: true }), touch({ id: 'ba', name: 'Bathrooms, bedrooms, the landing and the linen closet' }), touch({ id: 'ki', name: 'Kitchen' })];
        const T = f => d.tasks.push(makeTask({ minutes: 10, lastDone: '2026-12-01', ...f })); T({ id: 'u1', name: 'Vacuum upstairs', tags: ['up'] }); T({ id: 'u2', name: 'Clean every upstairs mirror and the tall window in the homeschool room', tags: ['up', 'ba'] }); T({ id: 'k', name: 'Mop kitchen', tags: ['ki'] }); T({ id: 'n', name: 'No tag' }); T({ id: 'p', name: 'Paused one', paused: true, tags: ['up'] }); T({ id: 'o', name: 'One-time', repeats: false, lastDone: null }); T({ id: 'od', name: 'Finished', repeats: false, tags: ['up'] }); }); refreshWeek(); undoStack = []; showView('tasks'); renderView(); });
    const first = await raw(); await open(); ok(await title() === 'Planned together' && await top().locator('.tag-row').evaluateAll(l => l.map(x => x.dataset.tagId).join()) === 'ba,ki,up', `${N}: every tag, A to Z`);
    ok(await tag('up').locator('[data-tag-together]').isChecked() && !(await tag('ki').locator('[data-tag-together]').isChecked()) && /3 tasks/.test(await tag('up').textContent()), `${N}: the switch is Edit tag's; finished one-time tasks don't count`);
    await tag('ki').locator('[data-tag-together]').click(); await wait(); ok(await p.evaluate(() => findGroup('ki').together) && await undos() === 1 && await tag('ki').locator('[data-tag-together]').isChecked(), `${N}: on, saved at once`); await p.evaluate(() => undoChange()); await wait(); ok(await raw() === first && !(await tag('ki').locator('[data-tag-together]').isChecked()), `${N}: Undo shows in the open window`);
    await tag('up').locator('[data-tag-open]').click(); ok(await tag('up').locator('[data-task-id]').count() === 3 && /Paused/.test(await tag('up').textContent()), `${N}: the arrow shows its tasks`); await shot('tg-list');
    await tag('ba').locator('[data-tag-together]').click(); await wait(); await tag('ba').locator('[data-tag-open]').click(); ok(/Planned with Upstairs/.test(await tag('ba').textContent()) && !/Planned with/.test(await tag('up').textContent()), `${N}: a task with two tags says where it goes`); await p.evaluate(() => undoChange()); await wait();
    await tag('up').locator('[data-tag-task]').first().click(); await wait(); ok(await title() === 'Edit task', `${N}: a task opens`); await p.goBack(); await wait(); ok(await title() === 'Planned together', `${N}: Back returns`);
    // The (i) that brings a closed tip back never touches the + or the title, in every window with both (S206)
    const apart = () => p.evaluate(() => { const panel = [...document.querySelectorAll('.form-dialog-panel')].at(-1), r = panel.querySelector(':scope>.tip-restore'), a = panel.querySelector(':scope>.group-pick-add'); if (!r || r.hidden || !a) return 'missing';
      const i = r.getBoundingClientRect(), x = a.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(panel.querySelector('.form-dialog-title')); const t = g.getBoundingClientRect(), mid = b => b.top + b.height / 2; return i.right <= x.left + 2 && t.right <= i.left && Math.abs(mid(i) - mid(x)) < 1 ? 'ok' : JSON.stringify([t.right, i.left, i.right, x.left, mid(i), mid(x)]); });
    await top().locator('.tip-x').click(); await wait(); ok(await apart() === 'ok', `${N}: the i sits beside the + (${await apart()})`); await shot('tg-tip');
    for (const kind of ['trip', 'company']) { await p.evaluate(k => openPrepListDialog(k), kind); await wait(); await top().locator('[data-prep-fold=keep]').click(); await wait(); await top().locator('.tip-x').click(); await wait(); ok(await apart() === 'ok', `${N}: also on the ${kind} prep list (${await apart()})`); await shot(`tg-tip-${kind}`); await p.goBack(); await wait(); }
    await top().locator('.tip-restore').click(); ok(await top().locator('.tip-x').isVisible(), `${N}: a tap brings the tip back`);
    // Choosing tasks
    const pick = id => top().locator(`[data-tag-pick=${id}]`); await tag('up').locator('[data-tag-choose]').click(); await wait(); ok(await title() === 'Tasks in Upstairs' && await pick('u1').isChecked() && !(await pick('n').isChecked()) && await pick('od').count() === 0 && await pick('o').count() === 1, `${N}: its tasks are picked`);
    await pick('n').click(); await pick('u1').click(); ok(/2 of 4 selected/.test(await top().locator('[data-set-sec=weekly]').textContent()), `${N}: the count follows`); await shot('tg-pick'); await p.goBack(); await wait(); ok(await raw() === first && await title() === 'Planned together', `${N}: Back changes nothing`);
    const un = await undos(); await tag('up').locator('[data-tag-choose]').click(); await wait(); await top().locator('[data-set-sec=weekly] [data-tag-pickall]').click(); ok(/4 of 4 selected/.test(await top().locator('[data-set-sec=weekly]').textContent()), `${N}: a section's circle picks all`); await pick('u1').click(); await top().locator('[aria-label=Save]').click(); await wait(350);
    ok(await tags('u1') === '' && await tags('n') === 'up' && await tags('k') === 'ki,up' && await tags('u2') === 'up,ba' && await tags('od') === 'up' && await undos() === un + 1 && /4 tasks/.test(await tag('up').textContent()), `${N}: saved in one step, other tags stay`); await p.evaluate(() => undoChange()); await wait(); ok(await raw() === first, `${N}: Undo`);
    // A new tag, Edit tag, deleting one
    await top().locator('[aria-label="New tag"]').click(); await wait(); ok(await top().locator('[data-field=together]').isChecked(), `${N}: a new tag starts on`); await top().locator('[data-field=name]').fill('Yard'); await top().locator('[aria-label=Save]').click(); await wait(400); ok(await title() === 'Tasks in Yard', `${N}: then picks its tasks`); await pick('o').click(); await top().locator('[aria-label=Save]').click(); await wait(350);
    ok(await p.evaluate(() => { const g = appData.groups.find(g => g.name === 'Yard'); return g.together && findTask('o').tags[0] === g.id; }) && await title() === 'Planned together' && /Yard/.test(await top().textContent()), `${N}: made with its task`);
    await tag('up').locator('[data-tag-edit]').click(); await wait(); ok(await title() === 'Edit tag', `${N}: Edit tag`); await top().locator('[aria-label="Delete tag"]').click(); await wait(350); ok(await tag('up').count() === 0 && await title() === 'Planned together', `${N}: a deleted tag leaves the list`);
    await p.evaluate(() => openGroupDialog()); await wait(); ok(!(await top().locator('[data-field=together]').isChecked()), `${N}: New tag elsewhere still starts off`); await p.goBack(); await wait(); await p.goBack(); await wait(); ok(await p.locator('.form-dialog').count() === 0, `${N}: Back closes it`);
    await p.evaluate(() => { commitChange('none', d => { d.groups = []; }); }); await open(); ok(/No tags yet/.test(await top().textContent()), `${N}: no tags`); await p.goBack(); await wait();
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360 && !errors.length, `${N}: nothing sticks out, no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
