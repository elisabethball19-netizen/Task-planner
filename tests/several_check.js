/* S223 (her ask 2026-12-29): Add several tasks at once, from Quick add: reading the lines, tasks she already has, errors, Back, Undo.
   Run from the repo root: node tests/several_check.js */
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
  for (const page of ['index.html', 'test.html'].filter(f => fs.existsSync(path.join(root, f)))) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-29T12:44:00'));
    await p.goto(`${base}/${page}`); await p.waitForTimeout(200);
    const wait = () => p.waitForTimeout(150), save = () => p.evaluate(() => [...document.querySelectorAll('.form-dialog-panel')].pop().querySelector('[aria-label="Add tasks"]').click()).then(wait);
    const lines = t => p.fill('[data-field=lines]', t).then(wait), names = () => p.evaluate(() => appData.tasks.map(t => `${t.name}=${t.minutes}`).join('|'));
    await p.evaluate(() => { commitChange('seed', d => { d.settings.setupDone = true; d.groups = []; d.doneLog = []; d.week = null; d.tasks = [makeTask({ name: 'Mop' }), makeTask({ id: 'old', repeats: false, name: 'Old errand' }), makeTask({ repeats: false, name: 'Kid’s shelf', paused: true })]; d.week = makeWeekPlan(d, '2026-12-29'); markTaskDoneToday(d, 'old', '2026-12-12'); }); showView('tasks'); }); await wait();
    const r = await p.evaluate(() => readTaskLines(['- Fix gate, 90 min', '• Photos 2 hours', 'Shed (1.5 h)', 'Call, 20', 'Buy 3 lamps', 'Read chapter 12', '911 drill', '45 min', '', '  ', 'mop', 'fix  GATE', "Kid's shelf, 30", 'Paint, then sand, 1 hr', 'Wipe — 0 min', 'Room 5h'].join('\n'), appData.tasks));
    const got = r.rows.map(x => `${x.name}=${x.minutes}`).join('|');
    ok(got === 'Fix gate=90|Photos=120|Shed=90|Call=20|Buy 3 lamps=15|Read chapter 12=15|911 drill=15|45 min=15|Paint, then sand=60|Wipe=0|Room=300', `lines are read (${got})`);
    ok(r.skipped.join('|') === "mop|fix GATE|Kid's shelf", `ones she has, and repeats, are left out (${r.skipped.join('|')})`);
    const before = await names();
    await p.evaluate(() => openQuickAdd({ when: 'none' })); await wait();
    await p.fill('[data-field=name]', 'Fix gate'); await p.fill('[data-field=minutes]', '90');
    await p.locator('[data-add-several]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/several-link.png` });
    await p.click('[data-add-several]'); await wait();
    ok((await p.inputValue('[data-field=lines]')) === 'Fix gate, 90 min\n', 'what was typed in Quick add comes along');
    await lines('Fix gate, 90 min\nMop\nBring the very old wooden garden furniture in from the far shed, 2 hours\nSort photos'); 
    ok((await p.textContent('[data-several-count]')) === '3 tasks to add. Left out, already there: Mop.', 'the count says what will be added and what is left out');
    await p.screenshot({ path: `${shots}/several-window.png` });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits 360px');
    await p.goBack(); await wait();
    ok((await names()) === before && !(await p.$('[data-field=lines]')), 'Back adds nothing');
    await p.evaluate(() => openAddSeveral()); await wait(); await save();
    ok((await p.evaluate(() => document.body.innerText)).includes('Type at least one task.'), 'empty asks for a task');
    await lines('Fix gate, 900 min\nShed'); await save();
    ok((await p.evaluate(() => document.body.innerText)).includes('Fix gate: ') && (await names()) === before, 'too long a time names its task and adds nothing');
    await lines('Mop'); await save(); ok((await p.evaluate(() => document.body.innerText)).includes('You already have all of these tasks.'), 'all known: says so');
    await lines(Array.from({ length: 60 }, (_, i) => `Job ${i + 1}, ${i + 5} min`).join('\n') + '\nOld errand'); await save();
    const s = await p.evaluate(() => { const n = appData.tasks.filter(t => /^Job /.test(t.name)); return [n.length, n.every(t => t.repeats === false && t.dueDate === null && t.changedAt), n[59].minutes, appData.tasks.filter(t => t.name === 'Old errand').length].join(); });
    ok(s === '60,true,64,2', `61 added as one-time tasks with no date, a finished one can come again (${s})`);
    await p.evaluate(() => undoChange()); await wait(); ok((await names()) === before, 'one Undo takes them all back');
    await p.evaluate(() => redoChange()); await p.reload(); await wait(); ok((await names()).includes('Job 60=64'), 'Redo, and still there after reopening');
    await p.evaluate(() => openQuickAdd({ date: '2026-12-31' })); await wait(); ok(!(await p.$('[data-add-several]')), 'not offered when adding to a picked day');
    ok(!errors.length, `${page}: no page errors ${errors.join(' ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
