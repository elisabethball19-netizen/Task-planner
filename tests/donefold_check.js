/* Logic checks for S170: on This Week, what is done sits under a closed Completed line at the bottom of its day.
   Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/donefold_check.js */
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
const LONG = 'Wash all of the bedding from every bedroom upstairs, with the pillows and the mattress covers';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(LONG => {
      commitChange('Setup', d => {
        d.tasks = [['a', 'Groceries'], ['b', LONG], ['c', 'Tidy the entry'], ['d', 'Vacuum']].map(([id, name]) => makeTask({ id, name, minutes: 10, lastDone: '2026-12-01', kind: 'pinned', days: [id === 'd' ? 2 : 0], pinnedDay: id === 'd' ? 2 : 0 }));
        d.week = null;
      });
      saveQuietly(d => { d.week = makeWeekPlan(d, '2026-12-14'); }); showView('week');
    }, LONG);
    const card = n => p.locator(`.day-card[data-day="${n}"]`), head = n => card(n).locator('.day-done-head'), wait = () => p.waitForTimeout(80);
    const names = async n => (await card(n).locator('.plan-task-title').allTextContents()).map(x => x.trim());
    const act = async (n, name, action) => { const line = card(n).locator('.plan-task', { hasText: name }); await line.locator('.plan-task-toggle').click(); await line.locator(`[data-action=${action}]`).click(); await wait(); };
    ok((await names(0)).length === 3 && await p.locator('.day-done').count() === 0, `${T}: nothing done, no Completed line`);
    await act(0, LONG, 'done');
    ok((await names(0)).join() === 'Groceries,Tidy the entry' && (await head(0).innerText()).replace(/\s+/g, ' ').trim() === 'Completed 1' && await head(0).getAttribute('aria-expanded') === 'false', `${T}: a done task goes under a closed Completed line`);
    await act(0, 'Groceries', 'done'); await p.screenshot({ path: `${shots}/${T}-donefold-closed-360.png` });
    await head(0).click(); await wait();
    const at = await card(0).evaluate(c => [...c.querySelectorAll('.plan-task,.day-done-head')].map(x => x.matches('.day-done-head') ? '|' : x.querySelector('.plan-task-title').textContent.trim()));
    ok(at[0] === 'Tidy the entry' && at[1] === '|' && at.length === 4 && await head(0).getAttribute('aria-expanded') === 'true', `${T}: a tap opens it, below what is still to do`);
    const x = await card(0).evaluate(c => [...c.querySelectorAll('.plan-task-toggle svg,.day-done-arrow svg')].map(s => { const r = s.getBoundingClientRect(); return `${Math.round(r.left + r.width / 2)}/${Math.round(r.width)}`; }));
    ok(new Set(x).size === 1, `${T}: its arrow is on the task arrows' line and the same size (${x.join()})`);
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${T}: no sideways scroll`); await p.screenshot({ path: `${shots}/${T}-donefold-open-360.png` });
    await act(0, 'Tidy the entry', 'done'); ok(await card(0).locator('.day-empty').count() === 0 && (await names(0)).length === 3, `${T}: it stays open while more is done; a day all done doesn't say Nothing planned`);
    await p.screenshot({ path: `${shots}/${T}-donefold-all-360.png` });
    await act(0, LONG, 'not-done'); ok((await names(0))[0] === LONG && (await head(0).innerText()).includes('2'), `${T}: Not done brings it back up`);
    await p.click('#undo'); await wait(); ok((await head(0).innerText()).includes('3'), `${T}: Undo puts it under Completed again`);
    await p.click('#redo'); await wait(); ok((await head(0).innerText()).includes('2'), `${T}: Redo works`);
    await head(0).click(); await wait(); ok((await names(0)).join() === LONG, `${T}: a second tap closes it`);
    await act(2, 'Vacuum', 'done'); await head(2).click(); await wait();
    ok(await head(0).getAttribute('aria-expanded') === 'false' && await head(2).getAttribute('aria-expanded') === 'true', `${T}: each day opens on its own`);
    await p.click('#bottomNav [data-view=today]'); await p.click('#bottomNav [data-view=week]'); await wait(); ok(await head(2).getAttribute('aria-expanded') === 'false', `${T}: closed again after another page`);
    // A trip or visit's done job folds too; the visit itself stays in view.
    await p.evaluate(() => { commitChange('Company', d => { d.events.push(touch({ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-15', endDate: '2026-12-16', done: {} })); d.prepLists = [touch({ id: 'cl', kind: 'company', prep: [{ id: 'c1', name: 'Make the beds', minutes: 10, daysBefore: 1 }], keep: [] })]; }); renderView(); });
    const before = await card(0).innerText(); await p.evaluate(() => { const x = calendarItems('2026-12-14', '2026-12-14').find(i => !i.busy); setPrepDone(x.key.slice(2), true); }); await wait();
    ok(before.includes('Make the beds') && !(await card(0).innerText()).includes('Make the beds') && (await head(0).innerText()).includes('3') && (await card(1).innerText()).includes('Grandma'), `${T}: a done prep job goes under Completed, the visit stays`);
    // S171: a day gone by shows the count and time of what was done; undone tasks move on but still count for it.
    const past = async (n, date) => { if (date) { await p.clock.setFixedTime(new Date(`${date}T09:00:00`)); await p.reload(); await p.click('#bottomNav [data-view=week]'); await wait(); } return (await card(n).locator('.past-day-line').allInnerTexts()).join('|'); };
    ok(await past(0, '2026-12-15') === '3 of 4 tasks completed • 30 minutes' && await head(0).count() === 0, `${T}: a past day shows count and minutes (${await past(0)})`);
    await p.screenshot({ path: `${shots}/${T}-donefold-past-360.png` });
    ok(await past(0, '2026-12-17') === '3 of 4 tasks completed • 30 minutes' && (await past(1)).split('|').length === 1 && (await past(1)).includes('Grandma'), `${T}: still so after more days, a day with nothing done adds no 0 of (${await past(0)} / ${await past(1)})`);
    ok(await p.evaluate(LONG => { const r = dayResult(appData, 1), e = appData.week.entries.find(x => entryName(appData, x) === LONG); return r.done === 0 && r.total === 1 && e.missed.join() === '2026-12-14,2026-12-15'; }, LONG), `${T}: a task missed two days counts on both`);
    await p.click('[data-action=replan]'); await wait(); ok(await past(0) === '3 of 4 tasks completed • 30 minutes', `${T}: Re-plan keeps the count`);
    const r2 = await p.evaluate(LONG => {
      const e = appData.week.entries.find(x => entryName(appData, x) === LONG), at = { today: dayResult(appData, 0).done };
      commitChange('Done', d => { const x = findEntry(d, e.id); x.doneLogId = markDone(d, x.taskId, x.partId, false, '2026-12-17'); x.done = true; x.doneDate = '2026-12-17'; }); at.late = dayResult(appData, 0); undoChange();
      commitChange('Done earlier', d => { const x = findEntry(d, e.id); x.doneLogId = markDone(d, x.taskId, x.partId, false, '2026-12-14'); x.done = true; x.doneDate = '2026-12-14'; }); at.early = dayResult(appData, 0); at.day = dayResult(appData, 3); undoChange();
      const old = clone(appData), o = findEntry(old, e.id); delete o.missed; at.old = dayResult(old, 0); return at;
    }, LONG);
    ok(r2.late.done === 3 && r2.late.total === 4, `${T}: done two days later doesn't change that day ${JSON.stringify(r2.late)}`);
    ok(r2.early.done === 4 && r2.early.minutes === 40 && r2.day.total === 0, `${T}: Done earlier counts on the day it was done, not twice ${JSON.stringify([r2.early, r2.day])}`);
    ok(r2.old.total === 4, `${T}: tasks carried by an older version still count ${JSON.stringify(r2.old)}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.showMinutes = false; }); renderView(); }); ok(await past(0) === '3 of 4 tasks completed', `${T}: minutes turned off are left out`); await p.click('#undo'); await wait();
    await p.locator('.week-selector input[value="1"]').check(); await wait(); ok(await p.locator('.day-done').count() === 0, `${T}: Next week has no Completed line`);
    ok(!errors.length, `${T}: no page errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
