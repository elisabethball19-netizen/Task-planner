/* Logic checks for S129: This week / Next week on the This Week page (preview only, nothing saved by looking, taps, dates,
   trips, print, leaving the page). Both app files, fixed clock. Run from the repo root: node tests/nextweek_check.js */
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
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, serviceWorkers: 'block' }), p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));   // a Wednesday
    await p.goto(`${base}/${page}`);
    await p.click('#bottomNav [data-view=week]');
    ok(await p.locator('.week-selector').count() === 0, `${T}: no week choice before there are tasks`);
    await p.click('#bottomNav [data-view=today]'); await p.click('[data-action=starter]');
    await p.evaluate(() => commitChange('Set up', d => {
      d.tasks.push(makeTask({ id: 'bins', name: 'Take the recycling and the garden bins out to the curb', kind: 'pinned', days: [2], pinnedDay: 2, minutes: 10 }),
        makeTask({ id: 'parcel', name: 'Mail the parcel', repeats: false, dueDate: '2026-12-24', minutes: 15 }));
      d.events.push({ id: 'trip1', kind: 'trip', name: 'Boise', date: '2026-12-26', endDate: '2026-12-27', prep: [], changedAt: 1 });
    }));
    await p.click('#bottomNav [data-view=week]');
    const pick = name => p.locator('.week-selector label', { hasText: name }).click(), title = () => p.textContent('.view-page-title');
    const saved = () => p.evaluate(() => JSON.stringify(appData)), start = await saved(), undo = await p.evaluate(() => undoStack.length);
    await p.screenshot({ path: `${shots}/${T}-s129-this.png` });
    await pick('Next week');
    ok(await title() === 'Next Week’s Tasks' && await p.isChecked('.week-selector input[value="1"]'), `${T}: Next week shows its own title and stays picked`);
    const cards = await p.locator('.day-cards .plan-date').evaluateAll(l => l.map(x => x.textContent.trim().replace(/\s+/g, '')));
    ok(cards.join() === 'MON21,TUE22,WED23,THU24,FRI25,SAT26,SUN27', `${T}: seven days with next week's dates (${cards})`);
    const same = await p.evaluate(() => { const w = previewNextWeek(appData, todayString()), want = [0, 1, 2, 3, 4, 5, 6].map(d => w.entries.filter(e => e.day === d && !e.skipped).map(e => entryName(appData, e)).join('|')).join('/');
      const got = [...document.querySelectorAll('.day-card')].map(c => [...c.querySelectorAll('.plan-task:not(.plan-event) .plan-task-title')].map(x => x.textContent.trim()).join('|')).join('/'); return [want === got, got]; });
    ok(same[0] && same[1].length > 10, `${T}: the cards show exactly the preview plan`);
    const card = n => p.locator('.day-card').nth(n);
    ok((await card(2).textContent()).includes('recycling') && (await card(3).textContent()).includes('Mail the parcel'), `${T}: a Set days task and a dated one-time task are on their days`);
    ok((await card(5).textContent()).includes('Boise') && (await card(6).textContent()).includes('Boise'), `${T}: a trip shows on its days`);
    ok((await p.textContent('.week-planned')).startsWith('Preview: ') && await p.isVisible('[data-next-tip]'), `${T}: it says it is a preview (${await p.textContent('.week-planned')})`);
    ok(await p.locator('[data-action=replan],[data-action=nudge],.today-card,.past-day,.plan-task-toggle').count() === 0, `${T}: no Re-plan, Busy week or task menus on a preview`);
    ok(await saved() === start && await p.evaluate(() => undoStack.length) === undo, `${T}: looking changes nothing and adds no Undo step`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: nothing pokes past the edge at 360px`);
    await p.screenshot({ path: `${shots}/${T}-s129-next.png`, fullPage: true });
    // Edit from next week
    await card(2).locator('.plan-task-name', { hasText: 'recycling' }).click();
    ok(await p.locator('.form-dialog').count() === 1 && await p.locator('.form-dialog input').first().inputValue() === 'Take the recycling and the garden bins out to the curb', `${T}: a tap opens Edit task`);
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await title() === 'Next Week’s Tasks', `${T}: Back closes it and stays on Next week`);
    // A date in next week
    const week = await p.evaluate(() => JSON.stringify(appData.week));
    await card(2).locator('.plan-date').click();
    ok(await p.locator('[data-day-repeat=date]').textContent() === 'Next week only', `${T}: a date offers Next week only`);
    await p.click('.form-dialog input[value=off], .form-dialog .choice-option:last-child input'); await p.click('[data-day-repeat=date]'); await p.click('[data-dialog-act=save]'); await p.waitForTimeout(80);
    ok(await card(2).locator('.day-kind-line').count() === 1 && await p.evaluate(() => !!appData.settings.dayKinds.dates['2026-12-23']), `${T}: marking the 23rd shows on its card`);
    ok(await p.evaluate(() => JSON.stringify(appData.week)) === week, `${T}: this week's plan stays as it was`);
    ok(await title() === 'Next Week’s Tasks', `${T}: still on Next week after a change`);
    await p.click('#undo'); await p.waitForTimeout(50);
    ok(await card(2).locator('.day-kind-line').count() === 0, `${T}: Undo takes it back`);
    await card(1).locator('.plan-date').click(); await p.click('.form-dialog .choice-option:last-child input'); await p.click('[data-dialog-act=save]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => !!appData.settings.dayKinds.weekly[1]) && await card(1).locator('.day-kind-line').count() === 1, `${T}: Every Tuesday works from next week too`);
    await p.click('#undo');
    // Print
    await p.click('[data-action=print-week]');
    ok(await p.isChecked('input[name=printWeek][value="1"]'), `${T}: Print starts on Next week`);
    await p.goBack(); await p.waitForTimeout(80);
    // Tip, and leaving the page
    await p.click('[data-next-tip] .tip-x'); await pick('This week');
    ok(await title() === 'This Week’s Tasks' && await p.locator('[data-action=replan]').count() === 1 && await p.isVisible('[data-day-tip]'), `${T}: This week is back as before, its own tip still there`);
    await pick('Next week');
    ok(!await p.isVisible('[data-next-tip]') && (await p.textContent('.week-planned')).startsWith('Preview'), `${T}: a closed tip stays closed, the word Preview stays`);
    await p.click('#bottomNav [data-view=today]'); await p.click('#bottomNav [data-view=week]');
    ok(await title() === 'This Week’s Tasks', `${T}: the page opens on this week again`);
    await pick('Next week'); await p.click('#bottomNav [data-view=week]');
    ok(await title() === 'This Week’s Tasks', `${T}: tapping This Week below goes back to this week`);
    await pick('Next week'); await p.click('#bottomNav [data-view=today]'); await p.goBack(); await p.waitForTimeout(80);
    ok(await title() === 'This Week’s Tasks', `${T}: Back to the page shows this week`);
    // The preview becomes the plan when the week starts
    await p.evaluate(() => { const w = previewNextWeek(appData, todayString()); window.name = w.weekStart; });
    await pick('Next week'); await p.clock.setFixedTime(new Date('2026-12-21T09:00:00')); await p.evaluate(() => renderView());
    ok(await p.evaluate(() => appData.week.weekStart) === '2026-12-21' && (await p.locator('.plan-date span').first().textContent()) === '28', `${T}: after the week turns, Next week moves on to the 28th`);
    await p.evaluate(() => commitChange('Large', d => { d.settings.textSize = 'xlarge'; }));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: fits at the largest text size`);
    ok(!errors.length, `${T}: no script errors ${errors.join('; ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'All next week checks passed'); process.exit(failures ? 1 : 0);
})();
