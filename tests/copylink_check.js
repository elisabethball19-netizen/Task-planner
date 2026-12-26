/* The copy link icon only Elisabeth turns on (S81, js/copylink.js), in all three apps and their test versions.
   Run from the repo root: node tests/copylink_check.js
   Meal Rotation is read from ../meal-rotation (or MEAL_ROOT) when that folder is there. Shots in /tmp/copylink-shots. */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..'), meal = process.env.MEAL_ROOT || path.resolve(root, '../meal-rotation');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// Same folders as on the website, so the copied links can be checked whole.
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), m = p.match(/^\/(Task-planner|meal-rotation)(\/.*)$/);
  let file = m && path.join(m[1] === 'Task-planner' ? root : meal, m[2]);
  if (file && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/copylink-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
const PAGES = [   // opened at, the link it must copy
  ['/Task-planner/?view=today', '/Task-planner/'], ['/Task-planner/index.html', '/Task-planner/'], ['/Task-planner/test.html', '/Task-planner/test.html'],
  ['/Task-planner/today/', '/Task-planner/today/'], ['/Task-planner/today/test.html', '/Task-planner/today/test.html']
];
if (fs.existsSync(meal)) PAGES.push(['/meal-rotation/index.html', '/meal-rotation/index.html'], ['/meal-rotation/', '/meal-rotation/index.html'], ['/meal-rotation/meal-rotation-test.html', '/meal-rotation/meal-rotation-test.html']);
else console.log('SKIP Meal Rotation: no folder at ' + meal);

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  // Meal Rotation hides its top buttons during first-time setup, so its pages start with its example week.
  let sample = {};
  if (fs.existsSync(meal)) {
    const p = await browser.newPage(); await p.goto(base + '/meal-rotation/index.html'); await p.waitForTimeout(700); await p.evaluate(() => quickStartSampleWeek()); await p.waitForTimeout(900);
    sample = await p.evaluate(() => captureBackupStorage()); await p.close();
  }
  const seed = data => { if (localStorage.getItem('checkSeeded')) return; localStorage.setItem('checkSeeded', '1'); for (const [k, v] of Object.entries(data)) for (const pre of ['', 'mealRotationTestSandboxV1:']) localStorage.setItem(pre + k, v); };
  const check = async (width, at, link) => {
    const tag = `${at} @${width}`;
    const ctx = await browser.newContext({ viewport: { width, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.addInitScript(seed, sample);
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
    const open = async () => { await p.goto(base + at); await p.waitForSelector('.app-version:visible', { timeout: 8000 }); await p.waitForTimeout(700); };
    const tap = async (n, pause = 0) => { for (let i = 0; i < n; i++) { await p.locator('.app-version').tap({ force: true }); if (pause) await p.waitForTimeout(pause); } await p.waitForTimeout(150); };
    const shown = () => p.locator('#copyLink').count(), note = () => p.locator('.undo-toast, #aiToast').last().textContent();
    const fits = () => p.evaluate(() => {
      const v = document.querySelector('.app-version').getBoundingClientRect(), l = document.getElementById('copyLink')?.getBoundingClientRect(), h = document.getElementById('help')?.getBoundingClientRect();
      return { side: document.documentElement.scrollWidth > innerWidth, vRight: v.right <= innerWidth, row: !l || (l.right <= v.left && l.top < v.bottom && l.bottom > v.top), help: !l || !h || (Math.abs(h.top - l.top) < 1 && l.left >= h.right && h.width === l.width && h.height === l.height), top: document.querySelector('#view h2, #view .today-meal-card, #list')?.getBoundingClientRect().top };
    });
    await open(); const before = await fits();
    ok(await shown() === 0 && !(await p.content()).includes('Copy app link"'), `${tag} no icon to start with`);
    await tap(6); await p.waitForTimeout(900); await tap(1); ok(await shown() === 0, `${tag} six taps, a pause and one more do nothing`);
    await p.waitForTimeout(900); await tap(7); ok(await shown() === 1 && /icon is on/.test(await note()), `${tag} seven quick taps turn it on`);
    const after = await fits(); ok(!after.side && after.vRight && after.row && after.help, `${tag} it fits after the ?, level with it ${JSON.stringify(after)}`);
    if (!at.includes('/today/')) ok(before.top === after.top, `${tag} nothing below moves`);
    await p.evaluate(() => { navigator.clipboard.writeText = async t => { window.copiedText = t; }; });   // pages checked side by side share one clipboard
    await p.locator('#copyLink').tap(); await p.waitForTimeout(200);
    ok(await p.evaluate(() => window.copiedText) === base + link, `${tag} copies ${link}`);
    ok(/Link copied/.test(await note()), `${tag} says Link copied`);
    if (width === 360) await p.screenshot({ path: `${shots}/${at.replace(/[^\w]+/g, '-')}.png`, clip: { x: 0, y: 0, width, height: 260 } });
    await open(); ok(await shown() === 1, `${tag} still there after reopening`);
    // One switch for every app and test version, in an app already open too.
    for (const [other] of PAGES) if (width === 360 && other !== at) { const q = await ctx.newPage(); await q.goto(base + other); await q.waitForTimeout(900); ok(await q.locator('#copyLink').count() === 1, `${tag} also on in ${other}`); await q.close(); }
    const q = await ctx.newPage(); await q.goto(base + PAGES[0][0]); await q.waitForSelector('#copyLink');
    if (/test\.html$/.test(at)) {
      await p.locator('#test-reset').click(); await p.waitForTimeout(300); const yes = p.locator('[data-dialog-act=save]'); if (await yes.count()) await yes.click();
      await p.waitForTimeout(1500); ok(await p.evaluate(() => localStorage.getItem('ownerCopyLinkV1')) === 'on', `${tag} Reset Test App leaves it on`);
    }
    await open(); await tap(7); ok(await shown() === 0 && /icon is off/.test(await note()), `${tag} seven more turn it off`);
    await q.waitForTimeout(300); ok(await q.locator('#copyLink').count() === 0, `${tag} and off in an app already open`); await q.close();
    ok(await p.evaluate(() => localStorage.getItem('ownerCopyLinkV1')) === null, `${tag} nothing left behind`);
    ok(errors.length === 0, `${tag} no errors ${errors.join(' | ')}`);
    await ctx.close();
  };
  const jobs = [320, 360].flatMap(width => PAGES.map(([at, link]) => [width, at, link]));
  await Promise.all([1, 2, 3, 4].map(async () => { for (let j; (j = jobs.shift());) await check(...j).catch(e => ok(false, `${j[1]} @${j[0]} stopped: ${e.message.split('\n')[0]}`)); }));
  // Task Planner: not in a backup, and in the bar that slides in when scrolling up.
  const ctx = await browser.newContext({ viewport: { width: 320, height: 500 }, permissions: ['clipboard-read', 'clipboard-write'] }); await ctx.addInitScript(seed, sample); const p = await ctx.newPage();
  for (const at of ['/Task-planner/', ...(fs.existsSync(meal) ? ['/meal-rotation/index.html'] : [])]) for (const on of [false, true]) {
    await p.goto(base + at); await p.waitForSelector('.app-version:visible'); await p.evaluate(v => v ? localStorage.setItem('ownerCopyLinkV1', 'on') : localStorage.removeItem('ownerCopyLinkV1'), on);
    await p.reload(); await p.waitForSelector('.app-version:visible'); await p.waitForTimeout(600);
    await p.evaluate(() => { document.body.style.minHeight = '3000px'; window.scrollTo(0, 1500); }); await p.waitForTimeout(150); await p.evaluate(() => window.scrollTo(0, 1200)); await p.waitForTimeout(400);
    const bar = await p.evaluate(() => { const v = [...document.querySelectorAll('#topQuickBar.show button')].filter(b => b.offsetWidth); return { n: v.length, link: v.some(b => b.dataset.quick === 'copyLink'), fits: v.every(b => b.getBoundingClientRect().right <= innerWidth) }; });
    ok(bar.n >= 4 && bar.link === on && bar.fits, `${at} quick bar ${on ? 'has' : 'does not have'} it ${JSON.stringify(bar)}`);
    if (on) ok(!(await p.evaluate(() => JSON.stringify(typeof captureBackupStorage === 'function' ? captureBackupStorage() : makeBackup()))).includes('ownerCopyLink'), `${at} not in a backup`);
    if (on) { await p.evaluate(() => document.getElementById('copyLink').click()); await p.waitForTimeout(200); ok(await p.evaluate(() => navigator.clipboard.readText()) === base + at, `${at} link is really on the clipboard`); }
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
