/* Browser checks for the app shell (O1). Run from the repo root: node tests/shell_check.js
   Starts a local server, checks index.html and test.html at phone widths, and saves screenshots
   to /tmp/task-planner-shots. Exits non-zero on any failure. */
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
  // Every file the service worker caches must exist, or installing the app fails.
  const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
  const listed = [...sw.match(/SHELL_FILES = \[([\s\S]*?)\]/)[1].matchAll(/'\.\/([^']*)'/g)].map(m => m[1]).filter(Boolean);
  ok(listed.every(f => fs.existsSync(path.join(root, f))), `all ${listed.length} cached shell files exist`);
  const scripts = [...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/src="\.\/([^"]+)"/g)].map(m => m[1]);
  ok(scripts.every(s => listed.includes(s)), 'every script in index.html is cached offline');
  ok(fs.readFileSync(path.join(root, 'test.html'), 'utf8').replace(/<head>[\s\S]*?<link rel="stylesheet"/, '') === fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<head>[\s\S]*?<link rel="stylesheet"/, ''), 'test.html body and scripts match index.html');
  { const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8').match(/SHELL_VERSION = '([^']+)'/)[1], app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
    ok(sw === app, `the version shown in the app (${app}) matches the service worker (${sw})`); }

  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    for (const width of [320, 360, 412]) {
      const ctx = await browser.newContext({ viewport: { width, height: 760 } }); const p = await ctx.newPage();
      const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      await p.goto(`${base}/${page}`); await p.waitForTimeout(300);
      const tag = `${page} @${width}`;
      ok(await p.textContent('h2') === 'Today', `${tag} opens on Today`);
      ok(await p.locator('#bottomNav .nav-btn').count() === 4, `${tag} 4 nav buttons`);
      ok(await p.locator('#topActions > .iconbtn:disabled').count() === 2 && await p.locator('#help').count() === 0 && !(await p.isDisabled('#settings')), `${tag} undo and redo muted, no Help button; settings usable`);
      // S61: the test banner is on the test version only, and the real app's top bar stays where it was.
      const banner = await p.locator('#test-banner').count(), top = await p.evaluate(() => document.getElementById('topActions').getBoundingClientRect().top);
      ok(page === 'test.html' ? banner === 1 && await p.isVisible('#test-reset') : banner === 0 && top === 16, `${tag} ${page === 'test.html' ? 'shows the test banner' : 'has no test banner'}`);
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      ok(!overflow, `${tag} no sideways scroll`);
      const cut = await p.$$eval('#bottomNav span', s => s.filter(x => x.scrollWidth > x.clientWidth).map(x => x.textContent));
      ok(cut.length === 0, `${tag} nav labels not cut off ${cut.join(',')}`);
      if (width === 360) await p.screenshot({ path: `${shots}/${page.replace('.html', '')}-today-360.png` });
      for (const [view, title] of [['week', 'This Week’s Tasks'], ['tasks', 'Tasks'], ['restock', 'Restock List']]) {
        await p.click(`#bottomNav [data-view=${view}]`);
        ok(await p.textContent('h2') === title, `${tag} ${view} shows ${title}`);
        ok(await p.getAttribute(`#bottomNav [data-view=${view}]`, 'aria-current') === 'page', `${tag} ${view} marked current`);
        if (width === 360) await p.screenshot({ path: `${shots}/${page.replace('.html', '')}-${view}-360.png` });
      }
      // Android Back walks back through the screens.
      await p.goBack(); ok(await p.textContent('h2') === 'Tasks', `${tag} Back returns to Tasks`);
      await p.goBack(); await p.goBack(); ok(await p.textContent('h2') === 'Today', `${tag} Back returns to Today`);
      // Tapping the current tab again adds no extra Back step.
      await p.click('#bottomNav [data-view=today]'); const len = await p.evaluate(() => history.length);
      await p.click('#bottomNav [data-view=today]'); ok(await p.evaluate(() => history.length) === len, `${tag} same tab adds no history`);
      ok(errors.length === 0, `${tag} no console errors ${errors.join(' | ')}`);
      await ctx.close();
    }
  }
  // Storage isolation: the test version never sees the real app's data, and neither touches Meal Rotation keys.
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await p.goto(`${base}/index.html`);
  await p.evaluate(() => { localStorage.setItem('mealRotationExample', 'keep'); appStorage.write('probe', { from: 'real' }); });
  ok(await p.evaluate(() => STORAGE_PREFIX) === 'taskPlanner:', 'real app prefix is taskPlanner:');
  await p.goto(`${base}/test.html`);
  ok(await p.evaluate(() => STORAGE_PREFIX) === 'taskPlannerTest:', 'test app prefix is taskPlannerTest:');
  ok(await p.evaluate(() => appStorage.read('probe')) === null, 'test app cannot see real app data');
  await p.evaluate(() => appStorage.write('probe', { from: 'test' }));
  await p.goto(`${base}/index.html`);
  ok((await p.evaluate(() => appStorage.read('probe')))?.from === 'real', 'real app data unchanged by test app');
  ok(await p.evaluate(() => localStorage.getItem('mealRotationExample')) === 'keep', 'Meal Rotation style keys untouched');
  // S61 Reset Test App: X and Back change nothing; the check empties the test version only.
  await p.goto(`${base}/test.html`); await p.click('[data-action=starter]');
  await p.evaluate(() => { writeMealTicks([{ id: 'x', done: true, at: 1 }]); localStorage.setItem('mealRotationTestSandboxV1:meals', 'keep'); });
  const store = () => p.evaluate(() => JSON.stringify(Object.entries({ ...localStorage }).filter(([k]) => !k.includes('taskCalendar')).sort()));
  const full = await store();
  await p.click('#test-reset'); await p.click('.form-dialog [aria-label=Cancel]'); await p.waitForTimeout(100);
  await p.click('#test-reset'); await p.goBack(); await p.waitForTimeout(100);
  ok(await store() === full && await p.locator('.form-dialog').count() === 0, 'reset: X and Back change nothing');
  await p.click('#test-reset'); await Promise.all([p.waitForNavigation(), p.click('.form-dialog [aria-label="Reset test app"]')]); await p.waitForTimeout(400);
  ok(await p.evaluate(() => appData.tasks.length === 0 && !canUndo()) && await p.isVisible('[data-action=starter]'), 'reset: the test version starts over');
  const kept = JSON.parse(full).filter(([k]) => !k.startsWith('taskPlannerTest:') && !k.includes('mealTodoTicks'));
  const now = JSON.parse(await store());
  ok(kept.length >= 3 && kept.every(([k, v]) => now.some(([a, b]) => a === k && b === v)), 'reset: real app and Meal Rotation data untouched');
  await p.goto(`${base}/index.html`);
  ok(await p.evaluate(() => { const n = localStorage.length; resetTestApp(); return localStorage.length === n; }), 'reset does nothing in the real app');
  // Offline: the service worker installs and serves the shell with the network off.
  await p.goto(`${base}/index.html`); await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await p.reload(); await p.waitForTimeout(500);
  await ctx.setOffline(true); await p.reload(); await p.waitForTimeout(500);
  ok(await p.textContent('h2') === 'Today', 'app opens offline from the service worker cache');
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
