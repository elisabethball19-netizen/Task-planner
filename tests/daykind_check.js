/* Logic checks for O17 day kinds: tap a day's date on This Week -> Busy day / Light day / Don't schedule anything,
   Every <weekday> or This week only; planning follows it (set-day tasks stay on an off day); Undo; next week carries
   the weekday kind. Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/daykind_check.js */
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
const LONG = 'Call the state park office to reserve our two summer camping spots by the lake before they sell out';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00'));
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    await p.click('#bottomNav [data-view=week]'); await p.waitForTimeout(150);
    const per = () => p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(d => appData.week.entries.filter(e => e.day === d && !e.skipped).reduce((n, e) => n + entryMinutes(appData, e), 0)));
    const pick = async (day, text, repeat) => {
      await p.click(`[data-action=day-kind][data-day="${day}"]`); await p.locator('.form-dialog .choice-option', { hasText: text }).click();
      if (repeat) await p.click(`[data-day-repeat=${repeat}]`);
      await p.click('.form-dialog [aria-label="Save day"]'); await p.waitForTimeout(120);
    };
    // A set-day task on Wednesday stays on an off day
    await p.evaluate(() => commitChange('t', d => { const t = d.tasks.find(x => x.kind === 'turn'); Object.assign(t, { kind: 'pinned', days: [2], pinnedDay: 2, every: 1, unit: 'week', name: 'Pinned Wed' }); d.week = replanWeek(d, d.week, '2026-12-14'); }));
    const before = await per();
    await p.click('[data-action=day-kind][data-day="2"]');
    ok(await p.locator('.form-dialog .choice-option').count() === 4 && await p.isChecked('.form-dialog input[value=normal]') && (await p.getAttribute('[data-day-repeat=date]', 'aria-pressed')) === 'true' && (await p.locator('[data-day-repeat]').allTextContents()).join() === 'This week only,Every Wednesday', `${T}: tapping the date opens the four kinds, This week only first and picked (S389)`);
    await p.click('.form-dialog [aria-label=Cancel]'); await p.waitForTimeout(80);
    await pick(2, "Don't schedule anything", 'weekly');
    const wedNames = await p.evaluate(() => appData.week.entries.filter(e => e.day === 2 && !e.skipped).map(e => entryTask(appData, e).name));
    ok(wedNames.join() === 'Pinned Wed' && await p.locator('.day-card[data-day="2"] .day-kind-line').textContent() === "Don't schedule anything", `${T}: an off day keeps only its set-day task and shows its kind (${wedNames})`);
    ok(await p.evaluate(() => appData.settings.dayKinds.weekly[2]) === 'off', `${T}: Every Wednesday saves on the weekday`);
    await pick(3, 'Busy day', 'date'); await pick(4, 'Light day', 'weekly');
    ok(await p.evaluate(() => appData.settings.dayKinds.dates['2026-12-17']) === 'busy' && await p.evaluate(() => appData.settings.dayKinds.weekly[4]) === 'light', `${T}: This week only saves the date, Every Friday the weekday`);
    // Same tasks, Friday as busy / normal / light: the plan gives it less / more (plain function, many small tasks)
    const fri = await p.evaluate(() => {
      const g = makeGroup('Home'), tasks = Array.from({ length: 40 }, (_, i) => makeTask({ groupId: g.id, name: 'T' + i, minutes: 5, lastDone: '2026-11-01' }));
      const base = { ...emptyData(), groups: [g], tasks };
      return ['busy', 'normal', 'light'].map(k => { const d = { ...base, settings: { dayKinds: { weekly: { 4: k }, dates: {} } } };
        return makeWeekPlan(d, '2026-12-14').entries.filter(e => e.day === 4).length; });
    });
    ok(fri[0] < fri[1] && fri[1] < fri[2], `${T}: a busy Friday gets fewer tasks, a light one more (${fri.join(' < ')})`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => !appData.settings.dayKinds.weekly[4]), `${T}: Undo takes the light day back`);
    await p.click('#redo'); await p.waitForTimeout(80);
    // Next week: the weekday kind carries, the This week only date does not
    const next = await p.evaluate(() => { const w = makeWeekPlan(appData, '2026-12-21'); return [dayKindOn(appData, '2026-12-23'), dayKindOn(appData, '2026-12-24'), dayKindOn(appData, '2026-12-25'), w.entries.filter(e => e.day === 2).map(e => entryTask(appData, e).name).join()]; });
    ok(next.join('|') === 'off|normal|light|Pinned Wed', `${T}: next week keeps Wednesday off and Friday light; Thursday's this-week-only busy is gone (${next.join('|')})`);
    // Back to normal
    // S389: a day set for every week says so; the check with nothing picked changes nothing; This week only leaves the weekday alone, and back again leaves no mark
    const kinds = () => p.evaluate(() => JSON.stringify(appData.settings.dayKinds)), was = await kinds(), undos = await p.evaluate(() => undoStack.length);
    await p.click('[data-action=day-kind][data-day="2"]'); ok((await p.locator('.day-repeat .field-hint').innerText()) === "Every Wednesday is set to Don't schedule anything." && (await p.getAttribute('[data-day-repeat=date]', 'aria-pressed')) === 'true', `${T}: S389: says what every Wednesday is`); await p.screenshot({ path: '/tmp/task-planner-shots/daykind-weekly.png' });
    await p.click('.form-dialog [aria-label="Save day"]'); await p.waitForTimeout(100); ok(await kinds() === was && await p.evaluate(() => undoStack.length) === undos && !await p.locator('.form-dialog').count(), `${T}: S389: the check with nothing picked changes nothing`);
    await pick(2, 'Busy day'); ok(await p.evaluate(() => appData.settings.dayKinds.dates['2026-12-16'] === 'busy' && appData.settings.dayKinds.weekly[2] === 'off'), `${T}: S389: Busy this week only, every Wednesday stays off`);
    await pick(2, "Don't schedule anything"); ok(await p.evaluate(() => !('2026-12-16' in appData.settings.dayKinds.dates)), `${T}: S389: the usual kind again leaves no mark on the date`);
    await pick(2, 'Normal day', 'weekly');
    ok(await p.evaluate(() => appData.settings.dayKinds.weekly[2] === undefined) && !(await p.locator('.day-card[data-day="2"] .day-kind-line').count()), `${T}: Normal day clears it`);
    // Back closes the pop-up without saving
    await p.click('[data-action=day-kind][data-day="5"]'); await p.locator('.form-dialog .choice-option', { hasText: 'Busy day' }).click(); await p.goBack(); await p.waitForTimeout(100);
    ok(!(await p.isVisible('.form-dialog')) && await p.evaluate(() => dayKindOn(appData, '2026-12-19')) === 'normal', `${T}: Back cancels`);
    // Backup carries it
    ok(await p.evaluate(() => JSON.stringify(appData).includes('dayKinds')), `${T}: day kinds are in the saved data (and so in backups)`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
