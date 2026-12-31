/* S224 Minutes and the last done date share one line under a task's name ('10 min · Last done Dec 12'): This Week, Next week,
   Completed, steps together, Didn't fit this week, prep jobs (`metaLine`, `entryMeta` in js/week.js). Fixed clock.
   Run from the repo root: node tests/oneline_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const p = await (await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 })).newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => {
      const MON = '2026-12-14', T = (id, name, day, f) => makeTask({ id, name, minutes: 10, kind: 'pinned', days: [day], pinnedDay: day, lastDone: '2026-12-08', ...f });
      const tasks = [T('plants', 'Water plants', 1), T('trash', 'Empty trash', 1, { minutes: 0 }), T('log', 'Learning log', 1, { lastDone: null }), T('robin', 'Wash the big windows upstairs and downstairs, inside and out', 1, { who: 'px', minutes: 120 }),
        T('steps', 'Clean bathrooms', 2, { parts: [{ id: 'a', name: 'Upstairs', minutes: 15, lastDone: '2026-12-09' }, { id: 'b', name: 'Downstairs', minutes: 20, lastDone: '2026-12-10' }] }), T('dishes', 'Dishes', 0),
        makeTask({ id: 'big', name: 'Sort the garage', minutes: 300, every: 1, unit: 'week', lastDone: '2026-12-01' }),
        ...[1, 2, 3, 4].map(i => makeTask({ id: 'm' + i, name: 'Monthly ' + i, minutes: 50, unit: 'month', lastDone: '2026-11-17' }))];
      saveQuietly(d => { Object.assign(d, { tasks, people: [touch({ id: 'px', name: 'Bartholomew' })] }); d.settings.showWho = d.settings.showLastDone = true;
        d.events.push(touch({ id: 'tr', kind: 'trip', name: 'Lake', date: '2026-12-19', endDate: '2026-12-20', repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [{ id: 'pj', name: 'Fill the tank', minutes: 15, days: 3 }], done: {} }));
        d.week = null; ensureWeek(d, MON); });
      entryDone(appData.week.entries.find(e => e.taskId === 'dishes').id); });
    await p.click('#bottomNav [data-view=week]'); await p.waitForTimeout(100);
    const rows = async () => (await p.locator('.day-card .plan-task').evaluateAll(l => l.map(x => [...x.querySelectorAll('.plan-task-title, .plan-task-minutes, .plan-task-group')].map(s => s.textContent.trim()).join(' / '))));
    const has = (l, t) => ok(l.includes(t), `${page}: ${t}`);
    await p.locator('.day-done-head').first().evaluate(b => b.click()); for (const b of await p.locator('.day-card .day-done-head[aria-expanded=false]').all()) await b.click();
    let l = await rows(); console.log(l);
    has(l, 'Water plants / 10 min · Last done Dec 8'); has(l, 'Empty trash / Last done Dec 8'); has(l, 'Learning log / 10 min · Not done yet'); has(l, 'Clean bathrooms / 35 min · 2 steps · Last done Dec 9');
    ok(l.some(x => /inside and out \/ 120 min · Bartholomew · Last done Dec 8/.test(x)), `${page}: who does it sits between them`);
    ok(l.some(x => /^Dishes \/ 10 min · Last done Dec 14$|^Dishes \/ 10 min · Last done today$/i.test(x)), `${page}: the Completed section the same`); ok(l.some(x => /^Fill the tank \(Lake\) \/ 15 min · Prep$/.test(x)), `${page}: a prep job the same`);
    const over = p.locator('.left-over'); ok(await over.count() === 1, `${page}: the left over card shows`);
    for (const b of await over.locator('.day-done-head[aria-expanded=false]').all()) await b.click();
    const lefts = await over.locator('.plan-task-minutes').allTextContents(); ok(lefts.includes('50 min · Last done Nov 17') && await over.locator('.plan-task-group').count() === 0, `${page}: Didn’t fit this week the same (${lefts.join(' | ')})`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${page}: nothing sideways`);
    await p.screenshot({ path: `${shots}/oneline-${page}.png`, fullPage: true });
    await p.evaluate(() => { appData.settings.textSize = 'extra'; applyDisplay?.(); renderView(); }).catch(() => {}); await p.setViewportSize({ width: 320, height: 780 });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${page}: nor at 320px`); await p.screenshot({ path: `${shots}/oneline-320-${page}.png`, fullPage: true }); await p.setViewportSize({ width: 360, height: 780 });
    await p.evaluate(() => { appData.settings.textSize = 'normal'; appData.settings.showLastDone = false; renderView(); }); has(await rows(), 'Water plants / 10 min');
    await p.evaluate(() => { appData.settings.showMinutes = false; renderView(); }); l = await rows(); has(l, 'Water plants'); has(l, 'Clean bathrooms / 2 steps');
    await p.evaluate(() => { appData.settings.showLastDone = true; renderView(); }); has(await rows(), 'Water plants / Last done Dec 8'); await p.evaluate(() => { appData.settings.showMinutes = true; renderView(); });
    await p.locator('.week-selector [data-week-tab="1"]').click(); await p.waitForTimeout(100); has(await rows(), 'Water plants / 10 min · Last done Dec 8'); await p.screenshot({ path: `${shots}/oneline-next-${page}.png`, fullPage: true });
    ok(!errors.length, `${page}: no errors ${errors}`);
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
