/* Logic checks for reminders becoming tasks (2026-12-23): older reminders carried over once and the same way each time,
   tasks with a date (one-time date box, Exact date Ends and away days), Plan ahead's task rows, missed weeks.
   Run from the repo root: node tests/reminders_check.js */
const { chromium } = require('playwright');
const { schedOf } = require('./task_form.js');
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
const LONG = 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const R = (id, date, more = {}) => ({ id, kind: 'reminder', name: 'R ' + id, date, repeat: 'none', repeatUntil: null, done: {}, changedAt: 5, ...more });
  const old = [R('soon', '2026-12-18'), R('later', '2027-01-20'), R('waiting', '2026-12-15'), R('lastweek', '2026-12-11'), R('longgone', '2026-12-01'), R('ticked', '2026-12-15', { done: { '2026-12-15': '2026-12-15' } }), R('today', '2026-12-16'),
    R('bills', '2026-10-31', { repeat: 'month', done: { '2026-10-31': '2026-11-02', '2026-11-30': '2026-11-30' } }), R('trash', '2026-12-04', { repeat: 'week', done: { '2026-12-04': '2026-12-07', '2026-12-11': '2026-12-15' } }), R('missedweekly', '2026-12-01', { repeat: 'week' }),
    R('yearly', '2025-12-19', { repeat: undefined, yearly: true }), R('over', '2026-09-01', { repeat: 'week', repeatUntil: '2026-10-01' }), R('ending', '2026-12-03', { repeat: 'week', repeatUntil: '2026-12-24' }),
    { id: 'busy1', kind: 'busy', name: 'Piano', date: '2026-12-17', repeat: 'week', busy: 60, changedAt: 1 }];
  { // ---------- plain functions
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(old => {
      const out = {}, doc = (events, extra = {}) => ({ ...emptyData(), events: clone(events), week: { id: 'w', weekStart: '2026-12-14', startDay: 0, budget: 120, nudge: null, entries: [], changedAt: 1 }, ...extra });
      const a = normalizeData(doc(old)), b = normalizeData(doc(old)), T = id => a.tasks.find(t => t.id === 'task-' + id);
      validateData(a); out.same = JSON.stringify([a.tasks.map(t => t.id), a.week.entries.map(e => [e.id, e.day])]) === JSON.stringify([b.tasks.map(t => t.id), b.week.entries.map(e => [e.id, e.day])]);
      out.again = JSON.stringify(normalizeData(clone(a))) === JSON.stringify(a);
      out.ids = a.tasks.map(t => t.id.slice(5)).join(); out.events = a.events.map(e => e.id).join(); out.kept = a.oldReminders.length;
      rollForward(a, a.week, '2026-12-16');
      out.entries = a.week.entries.map(e => `${e.taskId.slice(5)}:${e.day}`).sort().join();
      out.bills = [T('bills').kind, T('bills').unit, T('bills').startDate, T('bills').lastDone, T('bills').evenAway, T('soon').dueDate, T('soon').repeats, T('ending').until].join();
      out.yearly = intervalDates(T('yearly'), '2026-12-16', '2028-01-01').join(); out.billsNext = intervalDates(T('bills'), '2026-12-16', '2027-03-31').join();
      // the plan made next week: weekly ones come back, also when the last was ticked late; ended ones stop
      a.week.entries.forEach(e => { if (e.day === 2 && !e.done) { markDone(a, e.taskId, null, false, '2026-12-16', e.late); e.done = true; } });
      ensureWeek(a, '2026-12-21'); out.next = a.week.entries.filter(e => !e.oneTime).map(e => `${e.taskId.slice(5)}:${e.day}`).sort().join();
      ensureWeek(a, '2027-01-18'); out.jan = a.week.entries.map(e => `${e.taskId.slice(5)}:${e.day}${e.late ? 'L' : ''}`).sort().join();
      // no plan yet, or a plan from last week: nothing is lost
      const c = normalizeData({ ...doc(old), week: null }); ensureWeek(c, '2026-12-16'); out.noWeek = c.week.entries.map(e => `${e.taskId.slice(5)}:${e.day}`).sort().join();
      const d = doc(old); d.week.weekStart = '2026-12-07'; const d2 = normalizeData(d); ensureWeek(d2, '2026-12-16'); out.oldWeek = d2.week.entries.map(e => `${e.taskId.slice(5)}:${e.day}`).sort().join();
      try { normalizeData({ ...doc(old), week: { entries: 5 } }); out.badWeek = 'ok'; } catch (e) { out.badWeek = e.message; }
      out.none = 'oldReminders' in normalizeData(doc([old[old.length - 1]]));
      // weeks without opening the app
      const mk = f => makeTask({ name: 'x', minutes: 10, ...f }), g = doc([]);
      g.tasks = [mk({ name: 'once', repeats: false, dueDate: '2026-12-30' }), mk({ name: 'oncedone', repeats: false, dueDate: '2026-12-30', lastDone: '2026-12-28' }), mk({ name: 'monthly', kind: 'interval', unit: 'month', startDate: '2026-12-01', lastDone: '2026-12-01' }), mk({ name: 'often', kind: 'interval', every: 3, unit: 'day', startDate: '2026-12-01', lastDone: '2026-12-13' }), mk({ name: 'paused', repeats: false, dueDate: '2026-12-29', paused: true })];
      ensureWeek(g, '2027-01-06'); out.away = g.week.entries.filter(e => e.late).map(e => `${entryName(g, e)}:${e.day}`).sort().join(); const n = g.week.entries.length; ensureWeek(g, '2027-01-06'); out.once = g.week.entries.length === n;
      // trips: away days
      const trip = { id: 'tr', kind: 'trip', name: 'Lake', date: '2026-12-16', endDate: '2026-12-20', repeat: 'none', changedAt: 1 };
      const h = doc([trip]); h.tasks = [mk({ name: 'home', noTrips: true, kind: 'interval', startDate: '2026-12-18' }), mk({ name: 'anywhere', kind: 'interval', startDate: '2026-12-18' })];
      h.week = makeWeekPlan(h, '2026-12-16'); out.trip = h.week.entries.map(e => entryName(h, e)).join(); easeBusyDays(h, '2026-12-16'); out.eased = h.week.entries.some(e => e.skipped);
      out.pocket = pocketOptions(h, '2026-12-14', 60).flat().map(x => pocketItemName(h, x)).join();
      return out;
    }, old);
    ok(r.same && r.again, 'carrying reminders over gives the same result every time, and only once');
    ok(r.ids === 'soon,later,waiting,lastweek,today,bills,trash,missedweekly,yearly,ending' && r.events === 'busy1' && r.kept === 13, `reminders become tasks; ticked, old and ended ones don't; busy days stay; all are kept aside (${r.ids}; ${r.kept})`);
    ok(r.bills === 'interval,month,2026-10-31,2026-11-30,true,2026-12-18,false,2026-12-24' && r.yearly === '2026-12-19,2027-12-19' && r.billsNext === '2026-12-31,2027-01-31,2027-02-28,2027-03-31', `their dates, repeats, ends and last tick carry over (${r.bills}; ${r.yearly}; ${r.billsNext})`);
    ok(r.entries === 'ending:2,ending:3,lastweek:2,missedweekly:2,soon:4,today:2,trash:4,waiting:2,yearly:5', `they are on their days this week; waiting ones are on today (${r.entries})`);
    ok(['ending:3', 'missedweekly:1', 'trash:4'].every(x => r.next.split(',').includes(x)) && !r.next.includes('missedweekly:0'), `next week weekly ones come again, also after a late tick (${r.next})`); ok(r.jan.includes('later:2') && !r.jan.includes('ending:3') && r.jan.includes('bills:0L'), `later ones come when their week does, a series stops at its end, a missed one waits on today (${r.jan})`);
    ok(r.noWeek.includes('waiting:2') && r.noWeek.includes('lastweek:2') && r.noWeek.includes('today:2') && r.noWeek.includes('soon:4') && r.oldWeek.includes('waiting:2') && r.oldWeek.includes('lastweek:2') && r.oldWeek.includes('today:2'), `also with no plan yet or last week's plan (${r.noWeek}; ${r.oldWeek})`);
    ok(r.badWeek === 'ok' && !r.none, 'odd data reads, and data without reminders is left alone');
    ok(r.away === 'monthly:2,once:2' && r.once, `weeks without opening the app: dated tasks wait on today, once (${r.away})`);
    ok(r.trip === 'anywhere' && !r.eased, `on trip days all but tasks set to stay off (${r.trip})`); ok(r.pocket === 'anywhere' || r.pocket === '', `I have a few minutes doesn't offer dated tasks early (${r.pocket})`);
    await p.close();
  }
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    const top = () => p.locator('.form-dialog').last(), box = s => top().locator(s), wait = () => p.waitForTimeout(120);
    const save = async (l = 'Save') => { await box(`[data-dialog-act=save]`).click(); await wait(); };
    const task = n => p.evaluate(n => appData.tasks.find(t => t.name === n), n), days = n => p.evaluate(n => appData.week.entries.filter(e => entryName(appData, e) === n && !e.done && !e.skipped).map(e => e.day).join(), n);
    const pick = async (d, next = 0) => { await box('[data-when-box]').click(); await wait(); for (let i = 0; i < next; i++) await box('[data-cal=next]').click(); await box(`[data-date="${d}"]`).click(); await save(); };
    // ---- Plan ahead
    await p.click('[data-view=week]'); await p.click('[data-action=plan-ahead]'); await box('[data-date="2026-12-18"]').click();
    ok(await box('[data-day-plans] .add-part').count() === 0 && await box('[data-action=add-event]').getAttribute('aria-label') === 'Add to the calendar', `${T}: one + at the top, no buttons under the day (S393)`);
    await box('[data-action=add-event]').click(); await box('[data-kind=task]').click(); await wait(); await pick('2026-12-18');
    ok(await top().getAttribute('aria-label') === 'Add to the calendar' && (await box('[data-when-box]').innerText()).trim() === 'Fri, Dec 18', `${T}: Task has Quick add's fields, on that day`);
    await box('[data-field=name]').fill(LONG); await save();
    ok(await days(LONG) === '4' && !(await top().innerText()).includes(LONG) && !await box('[data-date="2026-12-18"]').evaluate(b => b.classList.contains('has-event')), `${T}: it's on its day, not in Plan ahead, and the date has no mark (S274)`);
    ok((await p.locator('.undo-toast span').first().innerText()) === `${LONG} added for Fri, Dec 18`, `${T}: a message says it was added and for which day`); await p.screenshot({ path: `${shots}/${T}-planahead-added-360.png` });
    // repeating: Repeats switch carries the date
    await box('[data-action=add-event]').click(); await box('[data-kind=task]').click(); await pick('2026-12-17'); await box('[data-field=name]').fill('Pay the water bill'); await box('[data-field=repeat]').click(); await wait();
    ok(await schedOf(p) === 'interval' && (await box('[data-sched-note]:not([hidden])>[data-sched-summary]').innerText()) === 'Every month on the 17th, starting Dec 17', `${T}: Repeats makes it an Exact date task from that day`);
    ok((await box('[data-field=until]').innerText()).trim() === 'Never', `${T}: Ends starts at Never`);
    await box('[data-field=until]').click(); await wait(); ok(await top().locator('.cal-month').isVisible() && await top().locator('[data-cal-none]').count() === 0, `${T}: one tap on Ends opens the calendar`); await save(); ok((await top().innerText()).includes('Tap a date first.'), `${T}: the check without a date asks for one`); await p.goBack(); await wait(); ok((await box('[data-field=until]').innerText()).trim() === 'Never', `${T}: Back out of the calendar keeps Never`); await box('[data-field=until]').click(); await wait(); for (let i = 0; i < 11; i++) await box('[data-cal=next]').click(); await box('[data-date="2027-11-30"]').click(); await save();
    ok((await box('[data-field=until]').innerText()).trim() === 'Tue, Nov 30, 2027', `${T}: a last date can be picked`); await p.screenshot({ path: `${shots}/${T}-ends-360.png` });
    await save(); ok((await p.locator('.undo-toast span').first().innerText()) === 'Pay the water bill added for Thu, Dec 17', `${T}: a repeating one says its first day`); const bill = await task('Pay the water bill'); ok(bill.until === '2027-11-30' && bill.startDate === '2026-12-17' && await days('Pay the water bill') === '3', `${T}: it saves and is on this week at once`);
    await box('[data-cal=next]').click(); ok(!await box('[data-date="2027-01-17"]').evaluate(b => b.classList.contains('has-event')), `${T}: a repeating task marks no dates either`); await box('[data-cal=prev]').click(); await box('[data-date="2026-12-18"]').click();
    await p.screenshot({ path: `${shots}/${T}-planahead-tasks-360.png` });
    // move the one-time task
    await p.evaluate(n => openTaskDialog(appData.tasks.find(t => t.name === n)), LONG); await wait(); ok(await top().getAttribute('aria-label') === 'Edit task' && (await box('[data-field=due]').innerText()).trim() === 'Fri, Dec 18', `${T}: the task opens with its date`);
    await p.screenshot({ path: `${shots}/${T}-onetime-editor-360.png` });
    await box('[data-field=due]').click(); await wait(); await box('[data-date="2026-12-19"]').click(); await save(); await save();
    ok(await days(LONG) === '5' && (await task(LONG)).dueDate === '2026-12-19', `${T}: a new date moves it`);
    await p.evaluate(n => openTaskDialog(appData.tasks.find(t => t.name === n)), LONG); await box('[data-field=due]').click(); await wait(); await box('[data-cal=next]').click(); await box('[data-date="2027-01-08"]').click(); await save(); await save();
    ok(await days(LONG) === '' && !(await box('[data-coming]').innerText()).includes('Jan 8'), `${T}: a date after this week waits for its week`);
    // S274: past next week, a date shows what she put there
    { const see = async (m, d) => { for (let i = 0; i < m; i++) await box('[data-cal=next]').click(); await box(`[data-date="${d}"]`).click(); await wait(); const o = [await box(`[data-date="${d}"]`).evaluate(b => b.classList.contains('has-event')), (await box('[data-day-plans] [data-plan-task]').allInnerTexts()).join('|')]; for (let i = 0; i < m; i++) await box('[data-cal=prev]').click(); return o; };
      let s = await see(1, '2027-01-08'); ok(s[0] && s[1].startsWith(LONG), `${T}: a one-time task's date past next week shows it (${s})`); await p.screenshot({ path: `${shots}/${T}-planahead-later-360.png` });
      s = await see(1, '2027-01-17'); ok(!s[0] && !s[1], `${T}: a turn that comes round by itself doesn't (${s})`);
      await box('[data-action=add-event]').click(); await box('[data-kind=task]').click(); await pick('2027-01-20', 1); await box('[data-field=name]').fill('Renew the car tags'); await save();
      ok(await box('[data-day-plans] [data-plan-task]').count() === 1 && await p.locator('.undo-toast').count() === 0, `${T}: added on a later date, it shows there with no message`);
      await box('[data-day-plans] [data-plan-task]').click(); await wait(); ok(await top().getAttribute('aria-label') === 'Edit task', `${T}: a tap opens it`); await p.goBack(); await wait(); await box('[data-cal=prev]').click();
      const out = await p.evaluate(() => { const W = appData.week.weekStart, d = { ...appData, week: { ...appData.week, entries: [] } }, iv = (startDate, o = {}) => makeTask({ name: 'x', kind: 'interval', every: 1, unit: 'month', startDate, ...o }), one = dueDate => makeTask({ name: 'y', repeats: false, dueDate });
        const go = (t, e = []) => plannedAheadDates({ ...d, tasks: [t], week: { ...d.week, entries: e } }, t).join(), turn = makeTask({ name: 'z', every: 2, unit: 'week' });
        return [go(one(addDays(W, 13))), go(one(addDays(W, 14))) === addDays(W, 14), go(iv(addDays(W, 20))) === addDays(W, 20), go(iv(addDays(W, -40))), go(turn), go(turn, [{ id: 'e', taskId: turn.id, day: 2, skipped: true, moveTo: addDays(W, 25) }]) === addDays(W, 25), go({ ...one(addDays(W, 30)), paused: true })].join(); });
      ok(out === ',true,true,,,true,', `${T}: last day of next week no, the day after yes, first start yes, moved turn yes, paused no (${out})`); await box('[data-date="2026-12-18"]').click(); await wait(); }
    await p.evaluate(n => openTaskDialog(appData.tasks.find(t => t.name === n)), LONG); await box('[data-due-clear]').click(); ok((await box('[data-field=due]').innerText()).trim() === 'No date' && await box('[data-due-clear]').isHidden(), `${T}: the x takes the date off`); await save();
    ok((await task(LONG)).dueDate === null, `${T}: no date saves`); await p.evaluate(() => undoChange()); ok((await task(LONG)).dueDate === '2027-01-08', `${T}: Undo puts it back`);
    // Exact date changed or ended this week
    await p.evaluate(() => openTaskDialog(appData.tasks.find(t => t.name === 'Pay the water bill'))); await box('[data-field=start]').click(); await wait(); await box('[data-date="2026-12-20"]').click(); await save(); await save(); ok(await days('Pay the water bill') === '6', `${T}: a changed first date moves this week's one`);
    await p.evaluate(() => { const t = appData.tasks.find(t => t.name === 'Pay the water bill'); openTaskDialog(t); }); await box('[data-field=minutes]').fill('7'); await save(); ok(await days('Pay the water bill') === '6', `${T}: other changes leave the plan alone`);
    // ---- an older backup with reminders
    await p.evaluate(old => { const d = { ...clone(appData), events: old, tasks: appData.tasks.filter(t => t.repeats), week: null }; window.localStorage.setItem(STORAGE_PREFIX + 'data', JSON.stringify(d)); }, old);
    await p.reload(); await wait(); await p.click('#bottomNav [data-view=today]');
    const names = await p.locator('.days-open >> nth=0 >> .days-planned .days-task-name').allTextContents();
    ok(['R waiting', 'R lastweek', 'R today', 'R missedweekly'].every(n => names.includes(n)) && !names.includes('R ticked'), `${T}: older reminders wait on Today as tasks (${names.join()})`);
    await p.locator('.days-task', { hasText: 'R waiting' }).locator('.done-check').click(); await wait(); await p.reload(); ok(await p.evaluate(() => appData.tasks.find(t => t.id === 'task-waiting').lastDone === '2026-12-16' && !appData.events.some(e => e.kind === 'reminder') && appData.oldReminders.length === 13), `${T}: ticking one saves it all, and it stays that way`);
    await p.goto(`${base}/today/${T === 'test' ? 'test.html' : 'index.html'}`); await wait(); ok(await p.locator('text=R missedweekly').count() === 1, `${T}: the Today app shows them too`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: nothing pokes past the edge`); ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
