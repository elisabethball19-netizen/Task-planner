/* Logic checks for S170: on This Week, what is done sits under a closed Completed line at the bottom of its day; S184: whatever was done that day, planned for it or not.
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
    await p.evaluate(() => noteBackup({ asked: '2026-12-16' }));   // the backup reminder (S227) stays away on the later days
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
    ok((await names(0)).join() === 'Groceries,Tidy the entry' && (await head(0).innerText()).replace(/\s+/g, ' ').trim() === 'Completed (1)' && await head(0).getAttribute('aria-expanded') === 'false', `${T}: a done task goes under a closed Completed line`);
    await act(0, 'Groceries', 'done'); await p.screenshot({ path: `${shots}/${T}-donefold-closed-360.png` });
    await head(0).click(); await wait();
    const at = await card(0).evaluate(c => [...c.querySelectorAll('.plan-task,.day-done-head')].map(x => x.matches('.day-done-head') ? '|' : x.querySelector('.plan-task-title').textContent.trim()));
    ok(at[0] === 'Tidy the entry' && at[1] === '|' && at.length === 4 && await head(0).getAttribute('aria-expanded') === 'true', `${T}: a tap opens it, below what is still to do`);
    const x = await card(0).evaluate(c => [...c.querySelectorAll('.day-tasks>.plan-task .plan-task-toggle svg,.day-done-arrow svg')].map(s => { const r = s.getBoundingClientRect(); return `${Math.round(r.left + r.width / 2)}/${Math.round(r.width)}`; }));
    ok(new Set(x).size === 1, `${T}: its arrow is on the task arrows' line and the same size (${x.join()})`);
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${T}: no sideways scroll`); await p.screenshot({ path: `${shots}/${T}-donefold-open-360.png` });
    await act(0, 'Tidy the entry', 'done'); ok(await card(0).locator('.day-empty').count() === 0 && (await names(0)).length === 3, `${T}: it stays open while more is done; a day all done doesn't say Nothing planned`);
    await p.screenshot({ path: `${shots}/${T}-donefold-all-360.png` });
    await act(0, LONG, 'not-done'); ok((await names(0))[0] === LONG && (await head(0).innerText()).includes('2'), `${T}: Not done brings it back up`);
    await p.click('#undo'); await wait(); ok((await head(0).innerText()).includes('3'), `${T}: Undo puts it under Completed again`);
    await p.click('#redo'); await wait(); ok((await head(0).innerText()).includes('2'), `${T}: Redo works`);
    await head(0).click(); await wait(); ok((await names(0)).join() === LONG, `${T}: a second tap closes it`);
    // S184: planned for Wednesday, done today: under today's Completed, not on Wednesday.
    await act(2, 'Vacuum', 'done'); await head(0).click(); await wait();
    ok((await names(0)).includes('Vacuum') && (await names(2)).length === 0 && (await card(2).innerText()).includes('Nothing planned'), `${T}: a task done early shows on the day it was done only`);
    await act(0, 'Vacuum', 'not-done'); ok((await names(2)).join() === 'Vacuum' && !(await names(0)).includes('Vacuum'), `${T}: Not done puts it back on its own day`);
    await act(2, 'Vacuum', 'done');
    // Not planned at all: Done today on Tasks, a whole task and a task with steps.
    await p.evaluate(() => { commitChange('x', d => { d.tasks.push(makeTask({ id: 'sw', name: 'Sweep floors', minutes: 20, lastDone: '2026-12-13', every: 2, unit: 'month' }), makeTask({ id: 'daily', name: 'Dishes', kind: 'always', every: 1, unit: 'day', minutes: 10 })); }); doneFromLibrary('sw'); doneFromLibrary('daily'); }); await wait();
    ok((await names(0)).filter(x => x === 'Sweep floors').length === 1 && !(await names(0)).includes('Dishes') && !(await p.evaluate(() => appData.week.entries.some(e => e.taskId === 'sw'))), `${T}: a task done from Tasks shows under today's Completed, a daily one doesn't`);
    await p.screenshot({ path: `${shots}/${T}-donefold-unplanned-360.png` });
    await act(0, 'Sweep floors', 'edit-entry'); ok(await p.locator('.form-dialog [data-field=name]').inputValue() === 'Sweep floors', `${T}: its Edit task opens it`); await p.goBack(); await wait();
    await card(0).locator('.plan-task', { hasText: 'Sweep floors' }).locator('[data-action=not-done]').click(); await wait();
    ok(!(await names(0)).includes('Sweep floors') && await p.evaluate(() => findTask('sw').lastDone) === '2026-12-13', `${T}: its Not done takes it back, last done too`);
    await p.click('#undo'); await wait(); ok((await names(0)).includes('Sweep floors'), `${T}: Undo brings it back`);
    ok(await p.evaluate(() => {
      const d = clone(appData), D = '2026-12-14', n = () => doneOnDate(d, D).length, was = n();
      d.tasks.push(makeTask({ id: 'st', name: 'Baths', minutes: 30, parts: [{ id: 's1', name: 'Up' }, { id: 's2', name: 'Down' }] }));
      markDone(d, 'st', 's1', false, D); const step = n() - was; markDone(d, 'sw', null, false, D); const twice = n() - was; markDone(d, 'st', null, false, D); const whole = n() - was;
      d.tasks = d.tasks.filter(t => t.id !== 'st'); return [step, twice, whole, n() - was].join();
    }) === '1,1,1,0', `${T}: one step counts, twice in a day counts once, the whole task covers its steps, a deleted task is left out`);
    await p.click('#bottomNav [data-view=today]'); await p.click('#bottomNav [data-view=week]'); await wait(); ok(await head(0).getAttribute('aria-expanded') === 'false', `${T}: closed again after another page`);
    // A trip or visit's done job folds too; the visit itself stays in view.
    await p.evaluate(() => { commitChange('Company', d => { d.events.push(touch({ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-15', endDate: '2026-12-16', done: {} })); d.prepLists = [touch({ id: 'cl', kind: 'company', prep: [{ id: 'c1', name: 'Make the beds', minutes: 10, daysBefore: 1 }], keep: [] })]; }); renderView(); });
    const before = await card(0).innerText(); await p.evaluate(() => { const x = calendarItems('2026-12-14', '2026-12-14').find(i => !i.busy); setPrepDone(x.key.slice(2), true); }); await wait();
    ok(before.includes('Make the beds') && !(await card(0).innerText()).includes('Make the beds') && (await head(0).innerText()).includes('5') && (await card(1).innerText()).includes('Grandma'), `${T}: a done prep job goes under Completed, the visit stays`);
    // S171: a day gone by shows the count and time of what was done; undone tasks move on but still count for it.
    const past = async (n, date) => { if (date) { await p.clock.setFixedTime(new Date(`${date}T09:00:00`)); await p.reload(); await p.click('#bottomNav [data-view=week]'); await wait(); } return (await card(n).locator('.past-day-line').allInnerTexts()).join('|'); };
    ok(await past(0, '2026-12-15') === '5 of 6 tasks completed in 60 minutes' && await head(0).count() === 0, `${T}: a past day shows count and minutes (${await past(0)})`);
    await p.screenshot({ path: `${shots}/${T}-donefold-past-360.png` });
    // S203: a tap opens a past day to what was completed and what wasn't; closed at first.
    const tog = n => card(n).locator('.past-day-toggle'), lists = async n => (await card(n).locator('.past-list').evaluateAll(l => l.map(x => [x.querySelector('p').textContent, ...[...x.querySelectorAll('li')].map(i => i.textContent.trim())].join('|'))));
    ok(await tog(0).getAttribute('aria-expanded') === 'false' && (await lists(0)).length === 0, `${T}: a past day starts closed`);
    const tall = (await card(0).boundingBox()).height; await tog(0).click(); await wait(); const l0 = await lists(0);
    ok(l0.length === 2 && l0[0].startsWith('Completed|') && l0[0].split('|').length === 6 && l0[0].includes('Make the beds (Grandma)') && l0[0].includes('Sweep floors') && l0[1] === `Not completed|${LONG}`, `${T}: a tap lists what was completed and what wasn't ${JSON.stringify(l0)}`);
    const xs = await p.evaluate(() => [...document.querySelectorAll('.past-day-toggle .day-done-arrow svg,.plan-task-toggle svg')].map(s => { const r = s.getBoundingClientRect(); return `${Math.round(r.left + r.width / 2)}/${Math.round(r.width)}`; }));
    ok(new Set(xs).size === 1 && xs.length > 1 && tall <= 48 && !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${T}: its arrow is on the same line, the closed card stays short (${tall}; ${[...new Set(xs)].join()})`);
    await p.screenshot({ path: `${shots}/${T}-donefold-pastopen-360.png` });
    { const b = await card(0).locator('.past-item', { hasText: 'Groceries' }).boundingBox(); await p.mouse.move(b.x + 40, b.y + 8); await p.mouse.down(); await p.waitForTimeout(1300); await p.mouse.up(); await p.waitForTimeout(150); ok(await p.locator('.form-dialog [data-field=name]').inputValue() === 'Groceries', `${T}: holding a task there edits it`); await p.goBack(); await wait(); }
    await tog(0).click(); await wait(); ok((await lists(0)).length === 0, `${T}: a second tap closes it`);
    ok(await past(0, '2026-12-17') === '5 of 6 tasks completed in 60 minutes' && (await past(1)).split('|').length === 1 && (await past(1)).includes('Grandma'), `${T}: still so after more days, a day with nothing done adds no 0 of (${await past(0)} / ${await past(1)})`);
    ok(await p.evaluate(LONG => { const r = dayResult(appData, 1), e = appData.week.entries.find(x => entryName(appData, x) === LONG); return r.done === 0 && r.total === 1 && e.missed.join() === '2026-12-14,2026-12-15'; }, LONG), `${T}: a task missed two days counts on both`);
    await tog(1).click(); await wait(); ok((await lists(1)).join() === `Not completed|${LONG}`, `${T}: a day with nothing completed opens to what wasn't`); await p.click('#bottomNav [data-view=today]'); await p.click('#bottomNav [data-view=week]'); await wait(); ok((await lists(1)).length === 0 && await card(2).locator('.past-day-toggle').count() === 0, `${T}: closed again after another page; a day with no tasks has no arrow`);
    await p.click('[data-action=replan]'); await wait(); ok(await past(0) === '5 of 6 tasks completed in 60 minutes', `${T}: Re-plan keeps the count`);
    const r2 = await p.evaluate(LONG => {
      const e = appData.week.entries.find(x => entryName(appData, x) === LONG), at = { today: dayResult(appData, 0).done };
      commitChange('Done', d => { const x = findEntry(d, e.id); x.doneLogId = markDone(d, x.taskId, x.partId, false, '2026-12-17'); x.done = true; x.doneDate = '2026-12-17'; }); at.late = dayResult(appData, 0); undoChange();
      commitChange('Done earlier', d => { const x = findEntry(d, e.id); x.doneLogId = markDone(d, x.taskId, x.partId, false, '2026-12-14'); x.done = true; x.doneDate = '2026-12-14'; }); at.early = dayResult(appData, 0); at.day = dayResult(appData, 3); undoChange();
      const old = clone(appData), o = findEntry(old, e.id); delete o.missed; at.old = dayResult(old, 0); return at;
    }, LONG);
    ok(r2.late.done === 5 && r2.late.total === 6, `${T}: done two days later doesn't change that day ${JSON.stringify(r2.late)}`);
    ok(r2.early.done === 6 && r2.early.minutes === 70 && r2.day.total === 0, `${T}: Done earlier counts on the day it was done, not twice ${JSON.stringify([r2.early, r2.day])}`);
    ok(r2.old.total === 6, `${T}: tasks carried by an older version still count ${JSON.stringify(r2.old)}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.showMinutes = false; }); renderView(); }); ok(await past(0) === '5 of 6 tasks completed', `${T}: minutes turned off are left out`); await p.click('#undo'); await wait();
    await p.locator('.week-selector [data-week-tab="1"]').click(); await wait(); ok(await p.locator('.day-done').count() === 0, `${T}: Next week has no Completed line`);
    ok(!errors.length, `${T}: no page errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
