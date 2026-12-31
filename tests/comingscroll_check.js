/* S216: opening a day under Coming up scrolls down to it (js/week.js showComingDay).
   Run from the repo root: node tests/comingscroll_check.js */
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
const NOW = new Date('2026-12-29T10:00:00');   // a Tuesday
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const T of ['index.html', 'test.html']) for (const [width, height, motion] of [[360, 640, 'no-preference'], [412, 900, 'no-preference'], [360, 640, 'reduce']]) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: motion }), errors = [];
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(NOW); const N = `${T} ${width}x${height} ${motion === 'reduce' ? 'no motion' : ''}`;
    await p.goto(`${base}/${T}`); await p.click('[data-action=starter]'); await p.click('#bottomNav [data-view=today]');
    // Tomorrow is long, the day after is empty.
    await p.evaluate(() => commitChange('t', d => { const e = d.week.entries[0], t = todayIndex(todayString()); d.week.entries = [...Array(14)].map((_, i) => ({ ...e, id: 'x' + i, day: t + 1, done: false })); })); await p.evaluate(() => { renderView(); scrollTo(0, 0); });
    const sq = p.locator('.coming-square'), y = () => p.evaluate(() => Math.round(scrollY));
    const still = async () => { let a = -1, b = await y(); while (a !== b) { a = b; await new Promise(r => setTimeout(r, 200)); b = await y(); } return b; };
    const at = () => p.evaluate(() => { const top = s => document.querySelector(s).getBoundingClientRect().top; return { title: Math.round(top('.coming-title') - testBannerHeight()), card: Math.round(top('.coming-day')), nav: Math.round(top('#bottomNav')) }; });
    ok(await still() === 0, `${N}: nothing scrolls before a tap`);
    // The way she taps: squares just above the bottom bar.
    await p.evaluate(() => scrollBy(0, document.querySelector('.coming-grid').getBoundingClientRect().bottom - document.querySelector('#bottomNav').getBoundingClientRect().top + 6)); await still();
    const before = await y(), title0 = (await at()).title;
    await sq.nth(0).tap(); const opened = await still(); let a = await at();
    ok(title0 > 100 && opened > before && Math.abs(a.title - 12) <= 1 && a.card < a.nav / 2, `${N}: opening a day scrolls down to it, squares above (${title0} to ${a.title}, card at ${a.card}, bottom bar ${a.nav})`);
    if (motion !== 'reduce' && T === 'index.html' && width === 360) await p.screenshot({ path: `${shots}/coming-scroll-long.png` });
    await p.locator('.coming-day .done-check').first().tap(); const day = await still(); a = await at(); ok(Math.abs(a.title - 12) <= 1 && day > opened, `${N}: a tick doesn't move the day, though today's list above got longer (S349; ${a.title})`);
    await sq.nth(1).tap(); ok(await still() === day, `${N}: an empty day: the squares stay put (${await y()} / ${day})`);
    if (motion !== 'reduce' && T === 'index.html' && width === 360) await p.screenshot({ path: `${shots}/coming-scroll-short.png` });
    await p.evaluate(() => renderView()); ok(await still() === day, `${N}: a redraw doesn't move it`);
    await sq.nth(1).tap(); ok(await still() === day && await p.locator('.coming-day .days-card').count() === 0, `${N}: closing the day doesn't scroll`);
    await p.evaluate(() => { scrollTo(0, 0); }); await sq.nth(1).evaluate(b => b.click()); await still(); a = await at();
    ok(Math.abs(a.title - 12) <= 1, `${N}: an empty day opened from the top scrolls as far (${a.title})`);
    await p.evaluate(() => scrollBy(0, 30)); const past = await still(); await sq.nth(0).tap(); ok(await still() === past, `${N}: already past it: never scrolls up`);
    await p.click('#bottomNav [data-view=week]'); await p.click('#bottomNav [data-view=today]'); ok(await still() === 0, `${N}: coming back to Today starts at the top`);
    ok(!errors.length, `${N}: no errors ${errors.join('; ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
