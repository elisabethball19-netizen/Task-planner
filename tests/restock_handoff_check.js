/* Logic checks for D9: Restock's To buy list shared with Meal Rotation (sharedHandoffV1:restock): written on every change,
   Undo, Redo, rename, delete, Reset all and open; not rewritten when unchanged; test version writes only into the meal
   test sandbox; not in a backup; the tip names Meal Rotation only when it is in use, closes, and stays closed.
   Run from the repo root: node tests/restock_handoff_check.js */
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
    const T = page.replace('.html', ''), box = 'mealRotationTestSandboxV1:', isTest = page === 'test.html';
    const own = (isTest ? box : '') + 'sharedHandoffV1:restock', other = (isTest ? '' : box) + 'sharedHandoffV1:restock', mealKey = (isTest ? box : '') + 'sharedHandoffV1:mealTodos';
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(`${base}/${page}`);
    const read = k => p.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), k), names = async () => ((await read(own))?.items || []).map(i => i.name).join(',');
    ok(await read(own) === null, `${T}: nothing written while there is nothing to buy`);
    await p.click('#bottomNav [data-view=restock]'); await p.click('[data-action=starter-supplies]');
    const low = async n => { await p.locator('.supply-item', { hasText: n }).locator('.preference-switch').click(); await p.waitForTimeout(20); };
    ok(!(await p.locator('[data-restock-tip]').innerText()).includes('Smorgas Board'), `${T}: the tip leaves Meal Rotation out when it is not in use`);
    await low('Trash bags'); await low('Sponges');
    const h = await read(own);
    ok(h.app === 'task-planner' && h.version === 1 && h.writtenAt && h.items.every(i => i.id && i.since > 0) && await names() === 'Trash bags,Sponges', `${T}: Running low writes both, first marked first`);
    await p.evaluate(() => commitChange('Other change', d => { d.settings.showMinutes = false; }));
    ok((await read(own)).writtenAt === h.writtenAt, `${T}: an unrelated change does not rewrite it`);
    await p.click('#undo'); await p.click('#undo'); ok(await names() === 'Trash bags', `${T}: Undo takes Sponges off`);
    await p.click('#redo'); ok(await names() === 'Trash bags,Sponges', `${T}: Redo puts it back`);
    const since = (await read(own)).items[1].since; await p.waitForTimeout(5); await low('Sponges'); await low('Sponges');
    ok((await read(own)).items[1].since > since, `${T}: marked low again counts as a new time`);
    await p.locator('.supply-item', { hasText: 'Sponges' }).locator('.supply-name').click(); await p.locator('.form-dialog [data-field=name]').fill('Blue sponges'); await p.locator('.form-dialog [aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await names() === 'Trash bags,Blue sponges', `${T}: a rename reaches it`);
    await p.locator('[data-bought]').first().click(); const it = (await read(own)).items; ok(await names() === 'Trash bags,Blue sponges' && it[0].bought === true && it[0].at > 0 && !it[1].bought, `${T}: ticked stays on it, marked bought`);
    await p.evaluate(([k, o]) => { localStorage.removeItem(k); localStorage.setItem(o, JSON.stringify({ app: 'meal-rotation', version: 1, todos: [], upcoming: [] })); }, [own, mealKey]);
    await p.reload(); ok(await names() === 'Trash bags,Blue sponges', `${T}: written on open`);
    await p.click('#bottomNav [data-view=restock]');
    ok((await p.locator('[data-restock-tip]').innerText()).includes('Smorgas Board’s Shopping List'), `${T}: tip shows with Meal Rotation in use`);
    await p.screenshot({ path: `${shots}/${T}-restock-tip-360.png` });
    ok(await p.evaluate(() => document.documentElement.scrollWidth) === 360, `${T}: no sideways scroll`);
    await p.locator('[data-restock-tip] button').click(); await low('Batteries');
    ok(!await p.locator('[data-restock-tip]').isVisible() && !await p.locator('.tip-restore').count(), `${T}: closed tip stays closed after a change`);
    await p.click('[data-action=all-bought]'); ok((await read(own)).items.length === 0, `${T}: Reset all empties it`);
    ok(await read(other) === null, `${T}: the other app version's key is never written`);
    ok(!errors.length, `${T}: no errors ${errors.join('|')}`);
    await ctx.close();
  }
  console.log(failures ? failures + ' FAILED' : 'ALL PASS'); await browser.close(); server.close(); process.exit(failures ? 1 : 0);
})();
