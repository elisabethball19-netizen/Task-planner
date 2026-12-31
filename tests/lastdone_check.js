/* S254 Tapping the last done date under a task on This Week or Next week changes it: `lastDoneLink`, `metaRow`, `moveDoneMarks` in
   js/week.js, `openLastDoneDialog` in js/library.js. Fixed clock. Run from the repo root: node tests/lastdone_check.js */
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
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.addInitScript(() => addEventListener('DOMContentLoaded', () => { openBoxes.has = () => true; })); await p.goto(`${base}/${page}`);
    await p.evaluate(() => {
      const MON = '2026-12-14', T = (id, name, day, f) => makeTask({ id, name, minutes: 10, kind: 'pinned', days: [day], pinnedDay: day, lastDone: '2026-12-08', ...f });
      const tasks = [T('plants', 'Water plants', 3), T('trash', 'Empty trash', 3, { minutes: 0 }), T('log', 'Learning log', 3, { lastDone: null }), T('robin', 'Wash the big windows upstairs and downstairs, inside and out', 3, { who: 'px', minutes: 120 }),
        T('steps', 'Clean bathrooms', 3, { parts: [{ id: 'a', name: 'Upstairs', minutes: 15, lastDone: '2026-12-09' }, { id: 'b', name: 'Downstairs', minutes: 20, lastDone: '2026-12-10' }] }), T('dishes', 'Dishes', 2), T('floor', 'Mop', 2)];
      saveQuietly(d => { Object.assign(d, { tasks, people: [touch({ id: 'px', name: 'Bartholomew' })] }); d.settings.showWho = d.settings.showLastDone = true; d.week = null; ensureWeek(d, MON); });
      for (const id of ['dishes', 'floor']) entryDone(appData.week.entries.find(e => e.taskId === id).id); });
    const wait = () => p.waitForTimeout(120), row = t => p.locator('.day-card .plan-task', { hasText: t }).first(), date = t => row(t).locator('.line-last-done').first(), top = () => p.locator('.form-dialog').last();
    const last = id => p.evaluate(i => findTask(i).lastDone, id), save = async () => { await top().locator('[aria-label="Save"]').click(); await wait(); }, set = async (t, v) => { await date(t).click(); await wait(); await top().locator('input[type=date]').first().fill(v); await save(); };
    const say = (c, m) => ok(c, `${page}: ${m}`), open = t => row(t).evaluate(r => r.classList.contains('open')), dialogs = () => p.locator('.form-dialog').count();
    await p.click('#bottomNav [data-view=week]'); await wait();
    // The date opens the window, the rest of the row opens the task
    await date('Water plants').click(); await wait(); say(await dialogs() === 1 && /Edit last done date/.test(await top().textContent()) && /Water plants/.test(await top().textContent()) && !await open('Water plants'), 'a tap on the date opens its window, not the task');
    await p.goBack(); await wait(); say(await dialogs() === 0 && await last('plants') === '2026-12-08', 'Back changes nothing');
    await row('Water plants').locator('.plan-task-title').click(); await wait(); say(await open('Water plants') && await dialogs() === 0, 'a tap on the name opens the task');
    await p.screenshot({ path: `${shots}/lastdone-open-${page}.png` });
    await row('Water plants').locator('.plan-task-minutes').first().click({ position: { x: 5, y: 7 } }); await wait(); say(!await open('Water plants') && await dialogs() === 0, 'a tap on the minutes closes it again');
    await row('Water plants').locator('.plan-task-title').click({ position: { x: 90, y: 14 } }); await wait(); say(await open('Water plants'), 'the lower part of the name is still the name'); await row('Water plants').locator('.plan-task-toggle').click(); await wait();
    await set('Water plants', '2026-12-13'); say(await last('plants') === '2026-12-13' && (await date('Water plants').textContent()) === 'Last done Dec 13', 'the new date is saved and shows'); await p.click('#undo'); await wait(); say(await last('plants') === '2026-12-08', 'Undo'); await p.click('#redo'); await wait(); say(await last('plants') === '2026-12-13', 'Redo');
    await set('Learning log', '2026-12-12'); say(await last('log') === '2026-12-12', 'Not done yet can be tapped too');
    await date('Learning log').click(); await wait(); await top().locator('[aria-label="Clear the date"]').click(); await wait(); say(await last('log') === null && (await date('Learning log').textContent()) === 'Not done yet', 'Clear the date');
    // Hold still edits the task
    const b = await date('Empty trash').boundingBox(); await p.mouse.move(b.x + 20, b.y + 8); await p.mouse.down(); await p.clock.runFor?.(1500).catch(() => {}); await p.waitForTimeout(900); await p.mouse.up(); await p.waitForTimeout(300); say(await dialogs() === 1 && await p.locator('.task-editor').count() === 1, 'holding there edits the task'); await p.goBack(); await wait();
    // Steps
    await date('Clean bathrooms').click(); await wait(); say(await top().locator('input[type=date]').count() === 2, 'a task with steps shows a date for each'); await p.goBack(); await wait();
    await row('Clean bathrooms').locator('.plan-task-title').click(); await wait(); await p.locator('.step-head .line-last-done').nth(1).click(); await wait(); say(await top().locator('input[type=date]').count() === 2, 'also from the step'); await p.goBack(); await wait();
    await p.locator('.step-head .plan-task-minutes').first().click({ position: { x: 4, y: 6 } }); await wait(); say(await p.locator('.steps-list .plan-task.open').count() === 1, 'a step opens from its minutes'); await p.screenshot({ path: `${shots}/lastdone-steps-${page}.png`, fullPage: true });
    await row('Clean bathrooms').locator('.plan-task-title').first().click(); await wait();
    // Completed: the done mark goes along with an earlier date
    const done = () => p.evaluate(() => ['2026-12-10', '2026-12-13', '2026-12-14'].map(x => doneOnDate(appData, x).map(e => e.taskId).sort().join('+')).join('|'));
    for (const h of await p.locator('.day-card .day-done-head[aria-expanded=false]').all()) await h.click(); await wait();
    say(await done() === '||dishes+floor', `two done today (${await done()})`);
    await set('Dishes', '2026-12-13'); say(await done() === '|dishes|floor' && await last('dishes') === '2026-12-13', `an earlier date takes it out of today's Completed (${await done()})`);
    await p.click('#undo'); await wait(); say(await done() === '||dishes+floor' && await last('dishes') === '2026-12-14', 'Undo brings it back');
    await date('Mop').click(); await wait(); await top().locator('[aria-label="Clear the date"]').click(); await wait(); say(await done() === '||dishes' && await last('floor') === null && await p.evaluate(() => appData.week.entries.some(e => e.taskId === 'floor' && !e.done)), 'cleared: open again on its day');
    await p.evaluate(() => { const e = appData.week.entries.filter(x => x.taskId === 'steps'); stepsAct('done', e.map(x => 'e:' + x.id)); saveQuietly(d => { const t = d.tasks.find(x => x.id === 'steps'); moveDoneMarks(d, 'steps', 'a', '2026-12-14', '2026-12-13'); t.parts[0].lastDone = '2026-12-13'; }); });
    say(await done() === '|steps|dishes+steps', `one step's date moves only that step (${await done()})`);
    // Next week, 320px, minutes only
    await p.locator('.week-selector [data-week-tab="1"]').click(); await wait(); await date('Water plants').click(); await wait(); say(await dialogs() === 1, 'Next week the same'); await p.goBack(); await wait(); await p.screenshot({ path: `${shots}/lastdone-next-${page}.png`, fullPage: true });
    await p.locator('.week-selector [data-week-tab="0"]').click(); await p.setViewportSize({ width: 320, height: 780 }); await wait(); say(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sideways at 320px');
    await p.evaluate(() => { appData.settings.showLastDone = false; renderView(); }); say(await p.locator('.line-last-done').count() === 0 && (await row('Water plants').locator('.plan-task-minutes').textContent()) === '10 min', 'dates off: just the minutes');
    say(!errors.length, `no errors ${errors}`);
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
