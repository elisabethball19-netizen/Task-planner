/* Checks for S380 (Elisabeth's ask 2027-01-01: every switch the size of 'Hide checked'): 32 x 19 everywhere, all-on-or-off switches too,
   while the area that takes a tap is no smaller than it was (44 x 30). Both app files, 360px. Run from the repo root: node tests/switchsize_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  await Promise.all(['index', 'test'].map(async tag => {
    const p = await (await browser.newContext({ viewport: { width: 360, height: 760 } })).newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/${tag}.html`); await p.click('[data-action=starter]');
    for (const [what, open] of [['Company, trips and holidays', 'openKeepOffList()'], ['Planned together', 'openTogetherList()'], ['Holidays', 'openHolidays()'], ['a to-do list', 'openListDialog(null)'], ['a birthday', "openEventDialog(null, '2026-12-20', null, 'birthday')"]]) {
      await p.evaluate(open); await p.waitForTimeout(150);
      const r = await p.evaluate(() => {
        const box = document.querySelector('.form-dialog:last-of-type') || document, sw = [...box.querySelectorAll('input.preference-switch')].filter(e => e.getClientRects().length), all = [...box.querySelectorAll('.trip-sec-all')].filter(e => e.getClientRects().length);
        sw[0].scrollIntoView({ block: 'center' }); const b = sw[0].getBoundingClientRect(), hit = (x, y) => document.elementFromPoint(x, y) === sw[0];
        return { n: sw.length, sizes: [...new Set(sw.map(e => e.offsetWidth + 'x' + e.offsetHeight))].join(), tap: hit(b.left - 5, b.top + 9) && hit(b.right + 5, b.top + 9) && hit(b.left + 16, b.top - 5) && hit(b.left + 16, b.bottom + 4),
          all: all.every(e => { const q = e.querySelector('rect').getBBox(); return q.width === 31 && q.height === 18 && e.offsetWidth >= 42 && e.offsetHeight >= 40; }), wide: document.documentElement.scrollWidth > innerWidth };
      });
      ok(r.n && r.sizes === '32x19' && r.all, `${tag}: ${what}: every switch is 32 x 19 (${r.n}: ${r.sizes})`);
      ok(r.tap && !r.wide, `${tag}: ${what}: a tap just outside the switch counts too`);
      await p.goBack(); await p.waitForTimeout(150);
    }
    await p.evaluate('openListDialog(null)'); await p.waitForTimeout(150);
    const row = p.locator('.tdl-pick-list label').first(), input = row.locator('input.preference-switch'), was = await input.isChecked();
    const b = await row.boundingBox(); await p.mouse.click(b.x + 90, b.y + 12); ok(await input.isChecked() !== was, `${tag}: a tap on the words turns the switch`);
    ok(!errors.length, `${tag}: no errors ${errors}`);
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
