/* S78: messages show at the top of the screen and go away with the X or a swipe; Undo still works. In Task Planner, its test
   version and the Today app. Run from the repo root: node tests/toast_check.js */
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
  for (const page of ['index.html', 'test.html', 'today/index.html']) for (const width of [320, 360]) {
    const T = `${page.replace('.html', '')} ${width}`, today = page.startsWith('today');
    const ctx = await browser.newContext({ viewport: { width, height: 740 }, hasTouch: true, isMobile: true }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(`${base}/index.html`); await p.click('[data-action=starter]');
    if (page !== 'index.html') { await p.goto(`${base}/${page}`); if (page === 'test.html') await p.click('[data-action=starter]'); }
    await p.waitForTimeout(150);
    const toast = p.locator('.undo-toast'), cdp = await ctx.newCDPSession(p);
    const swipe = async (from, dx, dy) => {
      const r = await from.boundingBox(), x = r.x + Math.min(30, r.width / 2), y = r.y + r.height / 2;
      const send = (type, k) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.max(1, x + dx * k), y: Math.max(1, y + dy * k) }] });
      await send('touchStart', 0); for (let k = 1; k <= 8; k++) await send('touchMove', k / 8); await send('touchEnd', 1); await p.waitForTimeout(250);
    };
    const show = async text => { await p.evaluate(t => showUndoToast(t), text); await p.waitForTimeout(250); };
    for (const size of ['normal', 'extra']) {
      await p.evaluate(s => { document.body.dataset.textSize = s; }, size);
      await show('Clean the upstairs bathroom and the hallway closet moved to the next few days');
      const r = await toast.boundingBox(); ok(r.y === 10 && r.x >= 15 && r.x + r.width <= width - 15, `${T} ${size}: at the top, inside the screen (${Math.round(r.y)}, ${Math.round(r.height)}px tall)`);
      ok(await toast.locator('.toast-dismiss').evaluate(e => { const q = e.getBoundingClientRect(); return q.height >= 44 && e.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)); }), `${T} ${size}: the X can be tapped`);
      await p.screenshot({ path: `${shots}/toast-${T.replace(/[ /]/g, '-')}-${size}.png` });
    }
    await p.evaluate(() => { delete document.body.dataset.textSize; });
    // a real change: the X keeps it, Undo takes it back
    const paused = () => p.evaluate(() => appData.tasks[0].paused === true), pause = v => p.evaluate(x => { commitChange('Pause', d => { touch(Object.assign(d.tasks[0], { paused: x })); }); showUndoToast(`${appData.tasks[0].name} ${x ? 'paused' : 'resumed'}`); }, v);
    await pause(true); await p.waitForTimeout(250); await toast.locator('.toast-dismiss').tap(); ok(await toast.count() === 0 && await paused(), `${T}: X sends it away and keeps the change`);
    for (const [name, dx, dy] of [['up', 0, -45], ['right', 110, 0], ['left', -110, 0]]) { await show('Saved for later on'); await swipe(toast.locator('span'), dx, dy); ok(await toast.count() === 0 && await paused(), `${T}: swipe ${name} sends it away`); }
    await show('Saved for later on'); await swipe(toast.locator('span'), 25, 0); await p.waitForTimeout(200); const back = await toast.boundingBox(); ok(Math.abs(back.x + back.width / 2 - width / 2) < 1, `${T}: a small nudge springs back`);
    await swipe(toast.locator('.toast-undo'), -20, 0); ok(await toast.count() === 1 && await paused(), `${T}: a swipe that starts on Undo is not a tap on it`);
    await toast.locator('.toast-undo').tap(); await p.waitForTimeout(150); ok(await toast.count() === 0 && !(await paused()), `${T}: Undo takes the change back`);
    if (!today) {
      await show('Saved'); await p.evaluate(() => { document.body.classList.add('trip-selecting'); }); ok((await toast.boundingBox()).y === 10, `${T}: also at the top while picking packing items`); await p.evaluate(() => document.body.classList.remove('trip-selecting'));
    }
    await show('Saved'); await p.waitForTimeout(5100); ok(await toast.count() === 0, `${T}: still goes away by itself`);
    ok(errors.length === 0, `${T}: no errors ${errors.join('; ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
