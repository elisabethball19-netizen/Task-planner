/* Logic checks for S62: supplies ticked on Meal Rotation's Shopping List (sharedHandoffV1:restockTicks, read only here): ticked =
   bought, unticked = back with its count, only for the same time of running low, on open, on coming back and live, no Undo step,
   bad data ignored, test isolation. Run from the repo root: node tests/restock_ticks_check.js */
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
    const T = page.replace('.html', ''), box = 'mealRotationTestSandboxV1:', isTest = page === 'test.html', name = 'sharedHandoffV1:restockTicks';
    const own = (isTest ? box : '') + name, other = (isTest ? '' : box) + name;
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}/${page}`);
    await p.evaluate(() => commitChange('seed', d => { d.settings.setupDone = true; d.tasks.push({ ...makeTask({ name: 'Dishes', kind: 'always', unit: 'day' }), id: 'k' });
      d.supplies.push({ ...makeSupply('Soap'), id: 's', low: true, lowSince: 100, boughtOn: '2026-01-01', ask: { taskId: 'k', mode: 'after', days: 7, times: 5, since: 77, askAt: 6, answered: null } }, { ...makeSupply('Bleach'), id: 'b', low: true, lowSince: 200 }); }));
    const t0 = Date.now(), iso = n => new Date(t0 + n * 1000).toISOString(), at = iso(-60), day = await p.evaluate(a => localDateString(new Date(a)), at), put = (ticks, k = own) => p.evaluate(([k, v]) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify({ app: 'meal-rotation', version: 1, ticks: v })), [k, ticks]);
    const back = async () => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(30); }, sup = id => p.evaluate(id => JSON.parse(JSON.stringify(findSupply(id))), id);
    const low = () => p.evaluate(() => restockList(appData).map(s => s.id).join());
    for (const bad of ['{x', '[]', [null, { id: 's' }, { id: 's', since: 100, done: true, at: 'soon' }, { id: 'gone', since: 1, done: true, at }]]) { await put(bad); await back(); }
    await put([{ id: 's', since: 100, done: true, at }], other); await back(); ok(await low() === 's,b', `${T}: bad data, unknown supplies and the other version's ticks change nothing`);
    await p.click('#bottomNav [data-view=restock]'); const undo = await p.evaluate(() => undoStack.length);
    await put([{ id: 's', since: 100, done: true, at }]); await back(); let s = await sup('s');
    ok(await low() === 'b' && s.boughtOn === day && s.ask.since === Date.parse(at) && s.ask.askAt === null, `${T}: ticked: bought on the day it was ticked, new count`);
    ok(await p.locator('.restock-item').count() === 2 && await p.locator('.restock-item.done input:checked').count() === 1 && await p.evaluate(() => undoStack.length) === undo, `${T}: the page redraws, no Undo step`);
    const saved = await p.evaluate(() => JSON.stringify(appData)); await back(); ok(await p.evaluate(() => JSON.stringify(appData)) === saved, `${T}: taken once`);
    await put([{ id: 's', since: 100, done: false, at: iso(-50) }]); await back(); s = await sup('s');
    ok(await low() === 's,b' && s.lowSince === 100 && s.boughtOn === '2026-01-01' && s.ask.since === 77 && s.ask.askAt === 6 && !s.bought, `${T}: unticked: back in its place with its old count`);
    // The latest tap in either app wins.
    await p.locator('[data-bought=s]').click(); await back(); ok(await low() === 'b', `${T}: ticked here: an older untick there does not undo it`);
    await p.locator('[data-bought=s]').click(); await put([{ id: 's', since: 100, done: true, at: iso(-40) }]); await back(); ok(await low() === 's,b', `${T}: unticked here: an older tick there does not tick it`);
    await put([{ id: 's', since: 100, done: true, at: iso(60) }]); await p.reload(); ok(await low() === 'b', `${T}: taken on open`);
    await p.click('#bottomNav [data-view=restock]'); ok(await p.locator('[data-low=s]').isChecked(), `${T}: ticked there: the switch stays on`); await p.locator('[data-low=s]').click(); await p.locator('[data-low=s]').click(); await back(); ok(await low() === 'b,s', `${T}: marked low again: the old tick does not clear it`);
    await p.click('[data-action=all-bought]'); await put([{ id: 's', since: 100, done: false, at: iso(90) }, { id: 'b', since: 200, done: false, at: iso(90) }]); await back(); ok(await low() === '', `${T}: unticking there does not undo a Reset all here`);
    ok(!errors.length, `${T}: no errors ${errors.join('|')}`); await ctx.close();
  }
  console.log(failures ? failures + ' FAILED' : 'ALL PASS'); await browser.close(); server.close(); process.exit(failures ? 1 : 0);
})();
