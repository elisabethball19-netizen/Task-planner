/* S202: 'Show tips for this page' is the first thing in the help of the page she is on: brings back only that page's closed tips,
   muted while none is closed, left out on pages without tips, in Settings and in the other pages' help; no (i) on a page.
   Run from the repo root: node tests/showtips_check.js */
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
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 }), p = await ctx.newPage(); p.setDefaultTimeout(5000);
    await p.addInitScript(() => addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '.undo-toast{pointer-events:none}'; document.head.append(st); }));   // messages show over the top bar
    const errors = []; p.on('pageerror', e => errors.push(e.message)); const wait = (ms = 120) => p.waitForTimeout(ms);
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]'); await wait();
    await p.evaluate(() => { seedPackStartersIfEmpty(); const start = addDays(todayString(), 3); commitChange('t', d => { d.events.push(touch({ id: 'trip1', kind: 'trip', name: 'Lake', date: start, endDate: addDays(start, 2), prep: [touch({ id: 'j1', name: 'Hold mail', daysBefore: 1 })] })); });
      commitChange('t', d => { d.events[0].packing = { [start]: touch({ people: [], daily: 1, items: d.packItems.slice(0, 3).map(i => ({ id: 'e' + i.id, itemId: i.id, name: i.name })) }) }; }); });
    const row = p.locator('.help-tips-row'), help = async () => { await p.click('#help'); await wait(); }, back = async () => { await p.goBack(); await wait(); };
    const shown = () => p.locator('#view .tip-line:visible').count(), corner = () => p.locator('#view .tip-restore').count();
    const pages = { week: () => p.click('[data-view=week]'), restock: () => p.click('[data-view=restock]'), pack: () => p.evaluate(() => { openPacking(); }), prep: () => p.evaluate(() => openTripTab('prep')) };
    for (const [name, go] of Object.entries(pages)) {
      await go(); await wait(200); while (await p.locator('.form-dialog').count()) { await p.locator('[data-dialog-act=save]').last().click(); await wait(); }   // Daily items asks once
      if (name === 'restock' && await p.locator('[data-action=starter-supplies]').count()) { await p.click('[data-action=starter-supplies]'); await wait(); }
      const n = await shown(); ok(n > 0, `${T} ${name}: ${n} tips show`);
      await help(); ok(await row.count() === 1 && await row.isDisabled() && await p.evaluate(() => document.querySelector('.help-body').firstElementChild.matches('.help-tips-row')), `${T} ${name}: the row is first, muted while every tip shows`); await back();
      while (await shown()) { await p.locator('#view .tip-line:visible .tip-x').first().click(); await wait(40); }
      ok(await corner() === 0, `${T} ${name}: no (i) on the page`);
      await help(); ok(await row.isEnabled(), `${T} ${name}: ready once a tip is closed`);
      if (name === 'week') { await p.screenshot({ path: `${shots}/${T}-showtips-week.png` });
        await p.click('.help-more [data-help=restock]'); await wait(); ok(await row.count() === 0, `${T}: not in another page's help`); await p.click('.help-more [data-help=week]'); await wait(); ok(await row.isEnabled(), `${T}: back again in this page's help`); }
      await back();
    }
    await pages.week(); await wait(200); await p.evaluate(() => scrollTo(0, 400)); await help(); const depth = await p.evaluate(() => history.state?.taskPlannerDialog || 0); await row.click(); await wait(300);
    ok(depth === 1 && await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => !history.state?.taskPlannerDialog && scrollY === 0), `${T}: a tap closes the help and its Back step, and goes to the top`);
    ok(await shown() > 0 && await corner() === 0, `${T}: This Week's tips are back`); await p.screenshot({ path: `${shots}/${T}-showtips-back.png` });
    await pages.restock(); await wait(200); ok(await shown() === 0, `${T}: Restock's tip stays closed`); await help(); await row.click(); await wait(300); ok(await shown() === 1, `${T}: until asked for there`);
    await p.reload(); await wait(300); await pages.restock(); await wait(200); ok(await shown() === 1, `${T}: still there after a reload`);
    for (const [name, go] of [['Today', () => p.click('[data-view=today]')], ['Tasks', () => p.click('[data-view=tasks]')], ['Settings', async () => { await pages.week(); await wait(); await p.click('#settings'); }]]) { await go(); await wait(200); await help(); ok(await row.count() === 0, `${T}: ${name} has no page tips, so no row`); await back(); }
    ok(!errors.length, `${T}: no errors ${errors.join()}`); await ctx.close();
  }));
  console.log(failures ? failures + ' FAILED' : 'ALL PASS'); await browser.close(); server.close(); process.exit(failures ? 1 : 0);
})();
