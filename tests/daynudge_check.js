/* S222: Busy day / Light day on the day open under Coming up (dayNudges, setDayNudge in js/week.js): one tap, a second tap is normal,
   that date only; over a weekday set every week; next week's days; Undo; trip days muted; the page stays put; 320 to 412px.
   Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/daynudge_check.js */
require('./no_holidays');   // S341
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
  for (const [page, now, width] of [['index.html', '2026-12-14', 360], ['test.html', '2026-12-14', 360], ['index.html', '2026-12-14', 320], ['index.html', '2026-12-14', 412], ['index.html', '2026-12-18', 360]]) {
    const T = `${page.replace('.html', '')} ${width} ${now.slice(8)}`, late = now.endsWith('18');
    const ctx = await browser.newContext({ viewport: { width, height: 700 }, deviceScaleFactor: 2, hasTouch: true }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date(`${now}T09:00:00`));
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    await p.evaluate(() => commitChange('t', d => { const g = d.groups[0]; for (let i = 0; i < 40; i++) d.tasks.push(makeTask({ groupId: g.id, name: i % 3 ? `Small job ${i}` : `Call the state park office about our summer camping spots number ${i}`, minutes: 5, lastDone: '2026-11-01' })); d.week = makeWeekPlan(d, todayString()); }));
    const D = await p.evaluate(() => addDays(todayString(), 3)), wd = await p.evaluate(d => weekdayOf(d), D);   // Thursday this week, or Monday of next week
    await p.click('#bottomNav [data-view=today]');
    ok(await p.locator('.day-nudges').count() === 0, `${T}: no buttons until a day is open`);
    await p.click(`.coming-square[data-date="${D}"]`); await p.waitForTimeout(700);
    const btn = k => p.locator(`.coming-day [data-nudge=${k}]`), pressed = async k => await btn(k).getAttribute('aria-pressed') === 'true';
    const count = () => p.locator('.coming-day .days-planned [data-check]').count(), kinds = () => p.evaluate(() => JSON.stringify(appData.settings.dayKinds || {}));
    const top = () => btn('busy').evaluate(b => Math.round(b.getBoundingClientRect().top)), tap = async k => { await btn(k).tap(); await p.waitForTimeout(150); };
    ok(await p.locator('.day-nudges .week-nudge').allTextContents().then(x => x.join()) === 'Busy day,Light day' && !(await pressed('busy')) && !(await pressed('light')), `${T}: Busy day and Light day, neither picked`);
    const n0 = await count(), y0 = await top(); if (width === 360) await p.screenshot({ path: `${shots}/daynudge-${page[0]}-${late ? 'next' : 'normal'}.png` });
    await tap('busy'); const n1 = await count();
    if (width === 360) await p.screenshot({ path: `${shots}/daynudge-${page[0]}-${late ? 'next-' : ''}busy.png` });
    ok(await pressed('busy') && n1 < n0 && !(await p.locator('.form-dialog').isVisible().catch(() => false)), `${T}: one tap makes it busy, fewer tasks (${n0} to ${n1}), no window`);
    ok(await top() === y0, `${T}: the button stays under the finger (${y0}, ${await top()})`);
    ok(await kinds() === `{"weekly":{},"dates":{"${D}":"busy"}}`, `${T}: saved on that date only`);
    await tap('light'); const n2 = await count(); ok(await pressed('light') && !(await pressed('busy')) && n2 > n0, `${T}: Light day takes over, more tasks (${n2})`);
    await tap('light'); ok(!(await pressed('light')) && await kinds() === '{"weekly":{},"dates":{}}', `${T}: a second tap: a normal day, nothing left behind`);
    await tap('busy'); await p.click('#undo'); await p.waitForTimeout(150); ok(!(await pressed('busy')) && await count() === n0, `${T}: Undo brings the day back`);
    await p.click('#redo'); await p.waitForTimeout(150); ok(await pressed('busy'), `${T}: Redo`);
    await p.reload(); await p.click(`.coming-square[data-date="${D}"]`); await p.waitForTimeout(500); ok(await pressed('busy'), `${T}: kept after opening the app again`);
    if (!late) { await p.click('#bottomNav [data-view=week]'); ok(await p.locator('.day-card[data-day="3"] .day-kind-line').textContent() === 'Busy day', `${T}: This Week shows it too`); await p.click('#bottomNav [data-view=today]'); }
    // A weekday that is busy every week: a tap frees this date, a second one follows the weekday again.
    await p.evaluate(w => commitChange('t', d => { d.settings.dayKinds = { weekly: { [w]: 'busy' }, dates: {} }; }), wd);
    if (!await btn('busy').count()) await p.click(`.coming-square[data-date="${D}"]`);
    ok(await pressed('busy'), `${T}: busy every week shows as busy`);
    await tap('busy'); ok(!(await pressed('busy')) && await p.evaluate(d => dayKindOn(appData, d) === 'normal' && dayKindOn(appData, addDays(d, 7)) === 'busy', D), `${T}: turned off for this date only`);
    await tap('busy'); ok(await kinds() === `{"weekly":{"${wd}":"busy"},"dates":{}}`, `${T}: on again follows the weekday`);
    // Don't schedule anything says so.
    await p.evaluate(d => commitChange('t', x => { x.settings.dayKinds = { weekly: {}, dates: { [d]: 'off' } }; }), D); await p.waitForTimeout(100);
    ok(await p.locator('.day-nudges .day-kind-line').textContent() === "Don't schedule anything", `${T}: a day kept free says so`);
    const fits = await p.evaluate(() => { const c = document.querySelector('.coming-day .days-card').getBoundingClientRect(), b = [...document.querySelectorAll('.day-nudges .week-nudge')].map(x => x.getBoundingClientRect()); return b[0].top === b[1].top && b[1].right <= c.right && document.documentElement.scrollWidth <= innerWidth; });
    ok(fits, `${T}: both fit on one line beside it`); if (width === 360 && !late) await p.screenshot({ path: `${shots}/daynudge-${page[0]}-off.png` });
    await tap('busy'); ok(await pressed('busy') && !(await p.locator('.day-nudges .day-kind-line').count()), `${T}: Busy day replaces it`);
    // A trip day
    await p.evaluate(d => commitChange('t', x => { x.events.push(touch({ id: 'trip1', kind: 'trip', name: 'Idaho', date: d, endDate: addDays(d, 1), repeat: 'none', done: {}, extraPrep: [] })); }), D); await p.waitForTimeout(100);
    ok(await btn('busy').isDisabled() && await btn('light').isDisabled(), `${T}: muted on a trip day`);
    ok(!errors.length, `${T}: no errors ${errors.join('; ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
