/* S212: the day's meal at the top of Today's card and on the bar of the day open under Coming up, the same as the Today
   app's card (js/week.js dayHead, mealLines). Run from the repo root: node tests/dinnerbar_check.js */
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
const LONG = 'Slow-roasted garlic and citrus pernil with crackling skin and a very long name that wraps';
const M = (date, name, over = {}) => ({ date, planId: 'p1', plan: 'Dinner', mealId: 'm-' + date, name, sides: [], ...over });
const H = (over = {}) => ({ app: 'meal-rotation', version: 1, writtenAt: '2026-12-29T09:00:00.000Z', today: '2026-12-29', upcoming: [],
  todos: [{ id: 'p1|k1', text: 'Marinate pork shoulder for today', task: 'Marinate', meal: 'Thai Garlic Pork', mealDate: '2026-12-29', due: '2026-12-29', done: false }],
  meals: [M('2026-12-29', 'Thai Garlic Pork'), M('2026-12-30', 'Thai Chicken Thukpa', { sides: ['Bread', 'Pickled onions'], sideIds: ['s9', null] }), M('2026-12-31', LONG, { sides: [LONG] }), M('2027-01-03', 'Tacos')], ...over });
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const [T, key] of [['index.html', 'sharedHandoffV1:mealTodos'], ['test.html', 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodos']]) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 });
    const errors = []; ctx.on('page', p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); });
    const p = await ctx.newPage(); await p.clock.setFixedTime(NOW);
    await p.goto(`${base}/${T}`); await p.click('[data-action=starter]'); await p.click('#bottomNav [data-view=today]');
    const top = p.locator('.days-open').first().locator('.days-head'), bar = p.locator('.coming-day .days-head'), text = async l => (await l.innerText()).replace(/\s+/g, ' ').trim();
    const set = async h => { await p.evaluate(([k, v]) => v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v), [key, h && (typeof h === 'string' ? h : JSON.stringify(h))]); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); };
    const open = async date => { if (await p.locator(`.coming-square[data-date="${date}"]`).getAttribute('aria-expanded') !== 'true') await p.click(`.coming-square[data-date="${date}"]`); };
    await open('2026-12-30');
    ok(await text(top) === 'Tue 29 Today' && await text(bar) === 'Tomorrow', `${T}: without Smorgas Board the plain bars stay (${await text(top)} | ${await text(bar)})`);
    await set(H());
    ok(await text(top) === 'TUE 29 TODAY’S DINNER Thai Garlic Pork', `${T}: today's dinner in place of Today (${await text(top)})`);
    ok(await text(bar) === 'WED 30 TOMORROW’S DINNER Thai Chicken Thukpa – Bread – Pickled onions', `${T}: tomorrow's dinner and sides (${await text(bar)})`);
    const url = `https://elisabethball19-netizen.github.io/meal-rotation/${T === 'index.html' ? 'index' : 'meal-rotation-test'}.html`;
    ok((await bar.locator('a').evaluateAll(a => a.map(x => x.href))).join(' ') === `${url}?recipe=m-2026-12-30&plan=p1&date=2026-12-30 ${url}?recipe=s9&plan=p1&date=2026-12-30 ${url}`, `${T}: a tap opens that day's recipe`);
    ok(await bar.evaluate(b => getComputedStyle(b).backgroundColor === getComputedStyle(document.querySelector('.coming-square[aria-expanded=true]')).backgroundColor), `${T}: the bar keeps its square's colour`);
    await p.screenshot({ path: `${shots}/${T}-dinner-360.png`, fullPage: true });
    // The same look as the Today app's card, measured.
    const look = s => [...document.querySelectorAll(s + ' *')].filter(x => !x.children.length || x.matches('.today-meals')).map(x => { const c = getComputedStyle(x), r = x.getBoundingClientRect(), b = document.querySelector(s).getBoundingClientRect(), first = document.querySelector(s + ' .plan-date strong').getBoundingClientRect(); return [x.className || x.tagName, c.fontSize, c.fontWeight, c.color, Math.round(r.left - b.left), Math.round(r.top - first.top)].join(' '); }).concat(getComputedStyle(document.querySelector(s)).backgroundColor);
    const t = await ctx.newPage(); await t.clock.setFixedTime(NOW); await t.goto(`${base}/today/${T}`);
    const a = await t.evaluate(look, '.today-meal-card'), b = await p.evaluate(look, '.days-card:not([data-date]) .days-head');
    ok(JSON.stringify(a) === JSON.stringify(b), `${T}: same sizes, colours and places as the Today app's card\n   ${a.join(' | ')}\n   ${b.join(' | ')}`); await t.close();
    const tall = await p.$$eval('.days-head', hs => hs.map(h => Math.round(h.getBoundingClientRect().height)));
    ok(tall[0] === 60 && tall[1] > 80, `${T}: 60px tall without sides, taller with them (S215: ${tall})`);
    await open('2026-12-31'); ok((await text(bar)).startsWith('THU 31 THURSDAY’S DINNER Slow-roasted'), `${T}: a later day says its weekday`);
    for (const width of [320, 360, 412]) { await p.setViewportSize({ width, height: 760 }); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.days-head')].every(h => h.scrollWidth <= h.clientWidth)), `${T} @${width}: long names wrap`); }
    await p.setViewportSize({ width: 360, height: 760 }); await p.screenshot({ path: `${shots}/${T}-dinner-long-360.png`, fullPage: true });
    await open('2027-01-01'); ok(await text(bar) === 'FRI 1 No meal planned New Year’s Day', `${T}: a day without a meal (${await text(bar)})`);
    await open('2027-01-04'); ok(await text(bar) === 'MON 4 No meal planned Next week’s tasks are not planned yet', `${T}: a day of next week (${await text(bar)})`);
    await p.screenshot({ path: `${shots}/${T}-dinner-none-360.png`, fullPage: true });
    await set(H({ today: '2026-12-27' })); ok(await text(bar) === 'Monday, Jan 4 Next week (not planned yet)' && (await text(top)).includes('Thai Garlic Pork'), `${T}: a day the meal plan doesn't reach yet keeps the plain bar (${await text(bar)})`);
    await set(H({ today: '2026-12-10' })); ok(await text(top) === 'TUE 29 Open Smorgas Board to see today’s meal', `${T}: an old meal plan: a link, as in the Today app`);
    await set(H({ meals: [M('2026-12-29', 'Oatmeal', { plan: 'Breakfast' }), M('2026-12-29', 'Pork')] })); ok(await text(top) === 'TUE 29 TODAY’S BREAKFAST Oatmeal TODAY’S DINNER Pork', `${T}: two meal tabs, both labelled`);
    await set(H({ meals: [M('2026-12-29', '<b>Pork</b> & rice')] })); ok((await text(top)).endsWith('<b>Pork</b> & rice'), `${T}: names are shown as text`);
    await set('{broken'); ok(await text(top) === 'Tue 29 Today', `${T}: an unreadable meal plan: the plain bar`);
    await set(H()); await p.evaluate(() => commitChange('t', d => { d.settings.textSize = 'large'; })); await p.reload();
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && (await text(top)).includes('Thai Garlic Pork'), `${T}: large text fits`);
    ok(!errors.length, `${T}: no errors ${errors.join('; ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
