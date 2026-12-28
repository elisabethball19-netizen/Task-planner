/* Logic checks for Schedule and Reschedule on any date (S130, 2026-12-27): the date holds through week changes, comes once,
   and other turns stay. Plain functions first, then both pages at 360px. Run from the repo root: node tests/scheduleany_check.js */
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
const LONG = 'Call the piano tuner about the old upright in the homeschool room and ask what a visit costs';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  { // ---------- plain functions. Week Mon Dec 14 - Sun Dec 20, today Wed Dec 16
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const out = {}, W = '2026-12-16', T = (name, f = {}) => makeTask({ name, minutes: 20, lastDone: '2026-12-01', ...f });
      const mk = (tasks, today = W, extra = {}) => { const d = { ...emptyData(), tasks, ...extra }; ensureWeek(d, today); return d; };
      const on = (d, t, date) => d.week.entries.filter(e => e.taskId === t.id && !e.skipped && addDays(d.week.weekStart, e.day) === date).length;
      const open = (d, t) => d.week.entries.filter(e => e.taskId === t.id && !e.done && !e.skipped).map(e => addDays(d.week.weekStart, e.day)).sort().join();
      const waits = (d, t) => d.week.entries.filter(e => e.taskId === t.id && e.moveTo).map(e => e.moveTo).join();
      const live = (d, t) => d.week.entries.find(e => e.taskId === t.id && !e.done && !e.skipped);
      const done = (d, e, date) => { e.doneLogId = markDone(d, e.taskId, e.partId, false, date, e.late); e.done = true; e.doneDate = date; };
      const seen = (d, t, from, to) => { const all = []; for (let x = from; x <= to; x = addDays(x, 1)) { ensureWeek(d, x); if (on(d, t, x)) { all.push(x.slice(5)); done(d, d.week.entries.find(e => e.taskId === t.id && !e.skipped && !e.done && addDays(d.week.weekStart, e.day) === x) || {}, x); } } return all.join(); };
      const guard = fn => { try { return fn(); } catch (e) { return 'ERR ' + e.message; } };
      // one-time, far away
      { const t = T('Once', { repeats: false, dueDate: null, lastDone: null }), d = mk([t]); setOneTimeDate(d, t, W, W); rescheduleEntry(d, live(d, t).id, '2027-01-20', W);
        out.once = `${open(d, t)}|${t.dueDate}|${laterDate(d, t)}|${taskDatesBetween(d, t, W, '2027-03-01')}|${guard(() => seen(d, t, '2026-12-17', '2027-02-10'))}`; }
      // Roughly weekly, moved two weeks on: not planned before it, not twice in its week, then its rhythm goes on from there
      { const t = T('Weekly'), d = mk([t]); rescheduleEntry(d, live(d, t).id, '2026-12-31', W); out.rough0 = `${open(d, t)}|${waits(d, t)}|${laterDate(d, t)}|${taskDatesBetween(d, t, W, '2027-03-01')}`;
        d.week = replanWeek(d, d.week, W); out.roughReplan = open(d, t); ensureWeek(d, '2026-12-22'); d.week = replanWeek(d, d.week, '2026-12-22'); out.roughMid = `${open(d, t)}|${waits(d, t)}`;
        out.preview = previewNextWeek(d, '2026-12-22').entries.filter(e => e.taskId === t.id && !e.skipped).map(e => e.day).join();
        ensureWeek(d, '2026-12-28'); d.week = replanWeek(d, d.week, '2026-12-28', 'busy'); out.roughLand = `${open(d, t)}|${waits(d, t)}`; done(d, live(d, t), '2026-12-31'); ensureWeek(d, '2027-01-04'); out.roughNext = d.week.entries.filter(e => e.taskId === t.id).length; }
      // Roughly with steps: one step moved, the other stays
      { const t = T('Steps', { minutes: 20, parts: [{ name: 'a', lastDone: '2026-12-01' }, { name: 'b', lastDone: '2026-12-01' }] }), d = mk([t]); const n = d.week.entries.length; rescheduleEntry(d, d.week.entries[0].id, '2026-12-29', W); ensureWeek(d, '2026-12-21'); out.steps = `${n}|${d.week.entries.filter(e => !e.skipped).map(e => e.partId === t.parts[1].id).join()}`; ensureWeek(d, '2026-12-28'); out.steps += `|${d.week.entries.filter(e => e.partId === t.parts[0].id).map(e => e.day).join()}`; }
      // set days: Thursday's turn goes to Tue Jan 5; every other turn stays
      { const t = T('Set', { kind: 'pinned', days: [0, 3], lastDone: '2026-12-14' }), d = mk([t]); rescheduleEntry(d, live(d, t).id, '2027-01-05', W); d.week = replanWeek(d, d.week, W); out.setNow = open(d, t); const c = clone(d); ensureWeek(c, '2026-12-21'); c.week = replanWeek(c, c.week, '2026-12-21'); out.setReplan = open(c, c.tasks[0]);
        out.set = guard(() => seen(d, t, W, '2027-01-12')); }
      // exact date monthly on the 17th, moved to Jan 7 (over half a month late): Jan 17 still comes
      { const t = T('Bill', { kind: 'interval', every: 1, unit: 'month', startDate: '2026-10-17', lastDone: '2026-11-17' }), d = mk([t]); rescheduleEntry(d, live(d, t).id, '2027-01-07', W); out.bill = `${taskDatesBetween(d, t, W, '2027-01-31')}|${guard(() => seen(d, t, W, '2027-01-31'))}`; }
      // done in the meantime: it doesn't come again
      { const t = T('Early', { every: 1, unit: 'month', lastDone: '2026-11-01' }), d = mk([t]); rescheduleEntry(d, live(d, t).id, '2026-12-30', W); markDone(d, t.id, null, false, '2026-12-22'); out.early = `${laterDate(d, t)}|${taskDatesBetween(d, t, W, '2027-02-01')}`; ensureWeek(d, '2026-12-23'); ensureWeek(d, '2026-12-28'); out.early += `|${open(d, t)}`; }
      // app not opened until after the date
      { const t = T('Away', { kind: 'pinned', days: [3] }), d = mk([t]); rescheduleEntry(d, live(d, t).id, '2026-12-29', W); ensureWeek(d, '2027-01-12'); out.away = open(d, t); }
      // a strictly linked task goes along; brought back this week together
      { const a = T('Sweep'), b = T('Mop', { link: { taskId: a.id, roughly: false, days: 1, before: false } }), d = mk([a, b]); const ea = live(d, a), eb = live(d, b); out.linkOk = !!eb; rescheduleEntry(d, ea.id, '2026-12-28', W); out.link = `${waits(d, a)}|${waits(d, b)}`; ensureWeek(d, '2026-12-21'); out.link += `|${open(d, a)}${open(d, b)}`; ensureWeek(d, '2026-12-28'); out.link += `|${open(d, a)}|${open(d, b)}`; }
      { const t = T('Back'), d = mk([t]); const id = live(d, t).id; rescheduleEntry(d, id, '2027-01-20', W); ensureWeek(d, '2026-12-22'); const e = d.week.entries.find(x => x.moveTo); rescheduleEntry(d, e.id, '2026-12-23', '2026-12-22'); out.back = `${open(d, t)}|${waits(d, t)}`; }
      // the picked day holds in this week too, through Re-plan and Busy week
      { const t = T('Hold'), d = mk([t, ...[1, 2, 3, 4].map(i => T('x' + i))]); rescheduleEntry(d, live(d, t).id, '2026-12-19', W); d.week = replanWeek(d, d.week, W, 'busy'); out.hold = open(d, t); }
      { const t = T('Start'), d = mk([t]); rescheduleEntry(d, live(d, t).id, '2027-01-14', W); d.settings.weekStartDay = 6; changeWeekStart(d, W); out.start = `${open(d, t)}|${waits(d, t)}`; }
      { const t = T('Pause'), d = mk([t]); rescheduleEntry(d, live(d, t).id, '2026-12-23', W); d.tasks = []; ensureWeek(d, '2026-12-21'); out.gone = d.week.entries.length; }
      { const t = T('Few', { minutes: 5 }), d = mk([t]); rescheduleEntry(d, live(d, t).id, '2027-01-14', W); out.pocket = pocketOptions(d, W, 15).length; }
      { const t = T('Often', { every: 2, unit: 'day' }), d = mk([t]); const n = d.week.entries.length; rescheduleEntry(d, live(d, t).id, '2026-12-30', W); ensureWeek(d, '2026-12-21'); const m = d.week.entries.filter(e => !e.skipped).length; ensureWeek(d, '2026-12-28'); out.often = [n > 1, m > 1, on(d, t, '2026-12-30')].join(); }
      return out;
    });
    const eq = (k, want, msg) => ok(r[k] === want, `${msg} (${r[k]})`);
    eq('once', '|2027-01-20|2027-01-20|2027-01-20|01-20', 'a one-time task moved weeks on comes on that day, once');
    eq('rough0', '|2026-12-31|2026-12-31|2026-12-31', 'a Roughly task leaves this week, and Plan ahead knows its date'); eq('roughReplan', '', 'Re-plan does not bring it back early');
    eq('roughMid', '|2026-12-31', 'the week between leaves it out and keeps waiting, also after Re-plan'); eq('preview', '3', "next week's preview has it on its day, once");
    eq('roughLand', '2026-12-31|', 'it lands on its day, once, and stays through Busy week'); eq('roughNext', 1, 'its rhythm goes on afterwards');
    eq('steps', '2|true|1', 'one step moves, the other goes on as usual');
    eq('setNow', '', "Set days: this week's turn is gone"); eq('setReplan', '2026-12-21,2026-12-24', 'Set days: other turns survive Re-plan'); eq('set', '12-21,12-24,12-28,12-31,01-04,01-05,01-07,01-11', 'Set days: every other turn comes, plus the moved one');
    eq('bill', '2027-01-07,2027-01-17|01-07,01-17', 'Exact date: the moved one and the next one both come');
    eq('early', 'null||', 'done in the meantime, it does not come again'); eq('away', '2027-01-12,2027-01-14', 'opened after the date, it waits on today');
    ok(r.linkOk, 'linked tasks planned'); eq('link', '2026-12-28|2026-12-29||2026-12-28|2026-12-29', 'a strictly linked task goes along, gap kept');
    eq('back', '2026-12-23|', 'it can be brought back to an earlier day'); eq('hold', '2026-12-19', 'a day picked this week stays through Re-plan'); eq('start', '|2027-01-14', 'changing the week start keeps it waiting');
    eq('gone', 0, 'a deleted task leaves nothing'); eq('pocket', 0, 'not offered by I have a few minutes before its date'); eq('often', 'true,true,1', 'every 2 days: only that turn moves');
    await p.close();
  }
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(new Date('2026-12-27T10:00:00')); await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    const top = () => p.locator('.form-dialog').last(), save = async () => { await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(150); }, wait = (n = 120) => p.waitForTimeout(n);
    const task = n => p.evaluate(x => appData.tasks.find(t => t.name === x), n), toast = () => p.textContent('.undo-toast span');
    await p.evaluate(n => { commitChange('x', d => { d.settings.weekStartDay = 1; ensureWeek(d, '2026-12-27'); changeWeekStart(d, '2026-12-27'); addOneTimeTask(d, '2026-12-27', { name: n, minutes: 20, dueDate: null }); }); }, LONG);
    await p.click('#bottomNav [data-view=tasks]'); await p.click('[data-bucket=once] [data-action=toggle-group]');
    const row = p.locator('.task-row', { hasText: LONG }); await row.locator('.task-toggle').click(); await row.locator('[data-action=schedule]').click(); await wait();
    ok((await top().locator('.choice-option span').allTextContents()).join('|') === 'Today (Sunday, Dec 27)|Monday, Dec 28|Tuesday, Dec 29|Wednesday, Dec 30|Thursday, Dec 31|Friday, Jan 1|Saturday, Jan 2|Pick a date', `${T}: her picture's case (the week ends Monday) offers seven days and Pick a date`);
    await p.screenshot({ path: `${shots}/${T}-any-1-list.png` });
    const align = await top().evaluate(el => { const a = el.querySelector('.choice-option input').getBoundingClientRect(), b = el.querySelector('.choice-more svg').getBoundingClientRect(), c = el.querySelector('.choice-option span').getBoundingClientRect(), d = el.querySelector('.choice-more span').getBoundingClientRect(); return [a.left - b.left, c.left - d.left, el.querySelector('.choice-option').offsetHeight - el.querySelector('.choice-more').offsetHeight].map(Math.round).join(); });
    ok(align === '0,0,0', `${T}: Pick a date lines up with the days (${align})`);
    await top().locator('[data-pick-date]').click(); await wait(); ok(await p.locator('.form-dialog').count() === 1 && await p.locator('.cal-day').count() > 20, `${T}: Pick a date opens the calendar in its place`);
    await p.goBack(); await wait(); ok(await p.locator('.form-dialog').count() === 0 && (await task(LONG)).dueDate === null && await p.locator('[data-bucket=once]').count() === 1, `${T}: Back leaves without scheduling, still on Tasks`);
    await row.locator('[data-action=schedule]').click(); await wait(); await top().locator('[data-pick-date]').click(); await wait(); await p.click('[data-cal=next]');
    await p.click('[data-date="2027-01-14"]'); await p.screenshot({ path: `${shots}/${T}-any-2-calendar.png` }); await save();
    ok((await task(LONG)).dueDate === '2027-01-14' && await toast() === `${LONG}: Thursday, Jan 14`, `${T}: a day weeks away is saved, and the message says it`);
    ok(await row.locator('.task-day-pill').textContent() === 'Jan 14', `${T}: the task's row shows the date`); await p.waitForTimeout(100); await p.screenshot({ path: `${shots}/${T}-any-3-row.png` });
    await row.locator('[data-action=schedule]').click(); await wait(); ok(await top().locator('.choice-option:has(input:checked)').textContent() === 'Thursday, Jan 14', `${T}: opened again, that date is there and picked`); await p.goBack(); await wait();
    await p.click('#undo'); ok((await task(LONG)).dueDate === null, `${T}: Undo takes it back`); await p.click('#redo'); await p.reload();
    ok((await task(LONG)).dueDate === '2027-01-14' && !(await p.evaluate(() => document.body.textContent.includes('recovery'))), `${T}: still there after reopening`);
    // Reschedule a repeating task from This Week to next week and to a far date
    await p.click('#bottomNav [data-view=week]'); const e = await p.evaluate(() => { const x = appData.week.entries.find(y => !y.done && !y.skipped && isRepeating(entryTask(appData, y)) && !y.partId); return x && { name: entryName(appData, x), id: x.id }; });
    const line = p.locator('.day-cards .plan-task', { has: p.locator(`.plan-task-title:text-is("${e.name}")`) }).first();
    await line.locator('.plan-task-toggle').click(); await line.locator('[data-action=move]').click(); await wait(); await top().locator('.choice-option', { hasText: 'Friday, Jan 1' }).click(); await p.waitForTimeout(120);
    ok(await p.evaluate(id => appData.week.entries.find(x => x.id === id).moveTo, e.id) === '2027-01-01' && await toast() === `${e.name}: Friday, Jan 1`, `${T}: Reschedule reaches next week`);
    await p.click('#bottomNav [data-view=today]'); await p.click('.coming-square[data-date="2027-01-01"]'); ok((await p.locator('.coming-day .days-task-name').allTextContents()).some(x => x.trim() === e.name), `${T}: Coming up shows it on that day`);
    ok(await p.evaluate(id => { const w = previewNextWeek(appData, todayString()), x = appData.week.entries.find(y => y.id === id); return w.entries.filter(y => y.taskId === x.taskId && !y.skipped).map(y => addDays(w.weekStart, y.day)).join(); }, e.id) === '2027-01-01', `${T}: next week's plan has it once, on that day`);
    await p.click('#bottomNav [data-view=tasks]'); await p.evaluate(n => { openTaskRow = appData.tasks.find(t => t.name === n).id; const b = rhythmBucket(appData.tasks.find(t => t.name === n)); setGroupOpen('bucket:' + b, true); renderView(); }, e.name).catch(x => ok(false, x.message)); await wait();
    const r2 = p.locator('.task-row.open'); ok(await r2.locator('[data-action=schedule]').textContent() === 'Reschedule' && await r2.locator('.task-day-pill').last().textContent() === 'Fri', `${T}: on Tasks it shows its day (Fri, within seven days) and can be rescheduled (${await r2.locator(".task-day-pill").allTextContents()})`);
    await r2.locator('[data-action=schedule]').click(); await wait(); await top().locator('.choice-option', { hasText: 'Monday, Dec 28' }).click(); await p.waitForTimeout(120);
    ok(await p.evaluate(id => { const x = appData.week.entries.find(y => y.id === id); return !x.skipped && !x.moveTo && addDays(appData.week.weekStart, x.day); }, e.id) === '2026-12-28', `${T}: and brought back to this week`);
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && !errors.length, `${T}: no sideways scroll, no errors (${errors.join()})`);
    await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
