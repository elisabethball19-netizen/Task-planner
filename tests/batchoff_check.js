/* Logic checks for S193: During trips / During company in the Edit window for several picked tasks (openBatchEdit, js/tasklist.js):
   the same settings as the switches in Edit task. Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/batchoff_check.js */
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
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; const T = f => d.tasks.push(makeTask({ minutes: 10, lastDone: '2026-12-01', ...f }));
        T({ id: 'r', name: 'Roughly' }); T({ id: 'r2', name: 'Roughly by hand', noTrips: false }); T({ id: 'm', name: 'Must', mustDo: true }); T({ id: 's', name: 'Set day', kind: 'pinned', days: [1], pinnedDay: 1 }); T({ id: 'a', name: 'Every day one', kind: 'always' }); T({ id: 'o', name: 'One-time', repeats: false });
        d.events.push(touch({ id: 'tr', kind: 'trip', name: 'Lake Tahoe', date: '2026-12-15', endDate: '2026-12-16', repeat: 'none', done: {} }), touch({ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-18', endDate: '2026-12-20', repeat: 'none', done: {} })); }); refreshWeek(); undoStack = []; showView('tasks'); });
    const wait = (n = 200) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), open = async (...ids) => { await p.evaluate(ids => { taskSelection.clear(); ids.forEach(i => taskSelection.add(i)); openBatchEdit(); }, ids); await wait(); };
    const radio = (k, t) => top().locator(`[data-keep-off-pick=${k}]`, { hasText: t }).filter({ hasText: new RegExp(`^${t}$`) }), on = async k => (await top().locator(`[data-keep-off-pick=${k}][aria-pressed=true]`).allTextContents()).join(), save = async () => { await top().locator('[aria-label=Apply]').click(); await wait(300); };
    const st = () => p.evaluate(() => appData.tasks.map(t => t.id + (isRepeating(t) ? (offTrips(t) ? 'T' : '-') + (t.noCompany ? 'C' : '-') : JSON.stringify([t.noTrips, t.noCompany]))).join(' ')), raw = () => p.evaluate(() => JSON.stringify(appData.tasks)), days = id => p.evaluate(id => appData.week.entries.filter(e => e.taskId === id && !e.skipped).map(e => e.day).join(), id);
    const all = ['r', 'r2', 'm', 's', 'a', 'o'], first = await st(), was = await raw(); ok(first === 'r T- r2-- m-- s-- a-- o[null,null]'.replace('r T', 'rT'), `${N}: before (${first})`);
    await open(...all); ok(await on('noTrips') === 'Keep as is' && await on('noCompany') === 'Keep as is', `${N}: both start on Keep as is`); await save(); ok(await raw() === was, `${N}: applied like that, nothing changes`);
    await open(...all); await top().locator('[data-field=minutes]').fill('20'); await radio('noTrips', 'Don’t schedule').click(); await radio('noCompany', 'Schedule').click(); ok(await top().locator('[data-field=minutes]').inputValue() === '20' && await on('noTrips') === 'Don’t schedule' && await on('noCompany') === 'Schedule', `${N}: picks show, typed minutes stay`);
    await top().locator('[data-keep-off-pick=noCompany]').last().scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${N}-bo-360.png` }); await p.goBack(); await wait(); ok(await raw() === was, `${N}: Back changes nothing`);
    await open(...all); await radio('noTrips', 'Don’t schedule').click(); await save(); ok(await st() === 'rT- r2T- mT- sT- aT- o[null,null]', `${N}: Don’t schedule during trips on all, not on the one-time one (${await st()})`); ok(await days('s') === '', `${N}: the set day on the trip is left out (${await days('s')})`);
    ok(await p.evaluate(() => !('noTrips' in findTask('r')) && !('noTrips' in findTask('r2')) && findTask('s').noTrips === true), `${N}: kept only where it isn't the default`);
    await p.evaluate(() => undoChange()); ok(await st() === first && await days('s') === '1', `${N}: one Undo takes all back (${await days('s')})`);
    await open(...all); await radio('noTrips', 'Schedule').click(); await radio('noCompany', 'Don’t schedule').click(); await save(); ok(await st() === 'r-C r2-C m-C s-C a-C o[null,null]', `${N}: scheduled on trips, not during company (${await st()})`);
    ok(await p.evaluate(() => !appData.week.entries.some(e => e.day >= 4 && !e.skipped && ['r', 'r2', 'm', 's'].includes(e.taskId)) && !everyDayFilter(appData, '2026-12-19')(findTask('a')) && everyDayFilter(appData, '2026-12-15')(findTask('a'))), `${N}: the week and the daily task follow`);
    await p.evaluate(() => openTaskDialog(findTask('a'))); await wait(); ok(!(await top().locator('[data-field=noTrips]').isChecked()) && await top().locator('[data-field=noCompany]').isChecked(), `${N}: Edit task shows the same`); await p.goBack(); await wait();
    await open('r', 'a'); await radio('noCompany', 'Schedule').click(); await save(); ok(await st() === 'r-- r2-C m-C s-C a-- o[null,null]', `${N}: only the picked ones change (${await st()})`);
    // With another schedule at once: the setting is for the new schedule
    await open('r'); await top().locator('[data-kind=always]').click(); await radio('noTrips', 'Don’t schedule').click(); await save(); ok(await p.evaluate(() => findTask('r').kind === 'always' && offTrips(findTask('r'))), `${N}: together with Every day`);
    await open('o'); ok(await top().locator('[data-keep-off-pick]').count() === 0, `${N}: only one-time tasks picked: neither shows`); await p.goBack(); await wait();
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360 && !errors.length, `${N}: nothing sticks out, no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
