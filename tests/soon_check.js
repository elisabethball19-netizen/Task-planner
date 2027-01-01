/* S339, S367 Soon: a repeating task with no day coming up goes on the first day with room, this week or next, and nothing makes
   room for it (`placeSoon`, `soonDay`, `appPlaced`, entry.soon in js/plan.js; the first row of Schedule on Tasks).
   Reschedule and one-time tasks have it too since S367: `moveTurnSoon`, `placeOnceSoon`. Fixed clock: Wednesday,
   weeks from Monday. Run from the repo root: node tests/soon_check.js */
require('./no_holidays');   // S341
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
  {
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/test.html`);
    const r = await p.evaluate(() => {
      const MON = '2026-12-14', WED = '2026-12-16', out = {};
      const T = (id, f) => makeTask({ id, name: id, minutes: 60, lastDone: '2026-12-10', every: 3, unit: 'month', ...f });
      const own = (...m) => ({ settings: { ...emptyData().settings, dayTimes: { on: true, minutes: m } } }), five = own(60, 60, 60, 60, 60, 60, 60);
      const ev = (kind, date, endDate) => touch({ id: newId(), kind, name: kind, date, endDate, repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {} });
      const week = (tasks, f = five, lines = []) => { const d = { ...emptyData(), tasks, ...f }; d.week = { ...makeWeekPlan({ ...d, tasks: [] }, MON), nudge: null }; d.week.entries = lines.map(([taskId, day, x]) => newEntry({ taskId, day, ...x })); return d; };
      const X = f => T('x', { minutes: 5, every: 2, ...f }), dates = (d, id = 'x') => d.week.entries.filter(e => e.taskId === id && !(e.skipped && !e.moveTo)).map(e => `${(e.moveTo || addDays(d.week.weekStart, e.day)).slice(5)}${e.partId || ''}${e.soon ? '*' : ''}`).sort().join();
      const soon = (d, on = WED) => { placeSoon(d, 'x', on); settleCounts(d, on); settleTurns(d, on); return dates(d); }, others = d => JSON.stringify(d.week.entries.filter(e => e.taskId !== 'x').map(e => [e.id, e.day, e.skipped]));
      const OLD = { lastDone: '2026-08-01' }, full = ['a', 'b', 'c', 'e', 'g'], busy = (n, x) => week([X(x), ...full.map(id => T(id, OLD))], five, full.slice(0, n).map((id, i) => [id, i + 2]));
      out.empty = soon(week([X()])); out.next = soon(busy(3));
      const f = busy(5), was = others(f); out.full = soon(f) + '|' + (others(f) === was); out.sun = soon(week([X()]), '2026-12-20');
      out.count = (() => { const d = week([X({ after: { taskId: 'a', times: 10, had: 0, each: true, since: 1 } }), T('a')]); return soon(d); })();
      // Next week is full but for its Friday, and what is planned there all stays.
      const due = full.slice(0, 4).map((id, i) => T(`n${i}`, { kind: 'pinned', days: [i], lastDone: null })), n = week([X(), ...full.map(id => T(id, OLD)), ...due], five, full.map((id, i) => [id, i + 2])), keys = d => previewNextWeek(d, WED).entries.filter(e => !e.skipped && e.taskId !== 'x').map(e => `${e.taskId}${e.day}`).sort().join();
      const had = keys(n); out.later = soon(n) + '|' + (keys(n) === had) + had.split(',').length;
      out.allowed = soon(week([X({ days: [6] })])); out.trip = soon(week([X()], { ...five, events: [ev('trip', '2026-12-17', '2026-12-19')] })); out.long = soon(week([X()], { ...five, events: [ev('trip', '2026-12-16', '2026-12-30')] }));
      out.big = soon(week([X({ minutes: 90 })], own(60, 60, 60, 30, 60, 70, 60))); out.zero = soon(busy(5, { minutes: 0 })); out.noTimes = soon(week([X()], {})); out.set = soon(week([X({ kind: 'pinned', days: [1] })])); out.exact = soon(week([X({ kind: 'interval', startDate: '2026-12-10', every: 1, unit: 'year' })]));
      const parts = m => ({ parts: ['p', 'q'].map(id => ({ id, name: id, minutes: m, lastDone: '2026-12-10' })), minutes: 2 * m });
      out.steps = soon(week([X(parts(20))])); out.split = soon(week([X(parts(40))]));
      // With one strictly linked to it, on a day that has room for both.
      const l = busy(1, {}); l.tasks.push(T('y', { minutes: 50, ...OLD, link: { taskId: 'x', days: 0, roughly: false } })); l.week.entries[0].day = 4; l.week.entries.push(newEntry({ taskId: 'b', day: 3 })); l.tasks.find(t => t.id === 'b').minutes = 30; out.linked = soon(l) + '|' + dates(l, 'y');
      // It stays: Re-plan, the next day, the next week, until it is done.
      const d = week([X()]); soon(d); d.week = replanWeek(d, d.week, WED); out.replan = dates(d); ensureWeek(d, '2026-12-19'); out.waits = dates(d); d.week = replanWeek(d, d.week, '2026-12-19'); out.replan2 = dates(d); ensureWeek(d, '2026-12-22'); out.newWeek = d.week.weekStart + ' ' + dates(d); d.week = replanWeek(d, d.week, '2026-12-22'); out.replan3 = dates(d); ensureWeek(d, '2027-01-08'); out.weeks = dates(d);
      const w = busy(5); soon(w); ensureWeek(w, '2026-12-21'); out.lands = dates(w); w.week = replanWeek(w, w.week, '2026-12-21'); ensureWeek(w, '2026-12-24'); out.landsWaits = dates(w); validateData(w);
      // A trip on its day moves it, or it waits for the week after; one she gave a day herself stays there.
      const t = week([X({ noTrips: true })]); soon(t); t.events.push(ev('trip', '2026-12-17', '2026-12-18')); easeBusyDays(t, WED); out.moved = dates(t);
      const t2 = week([X()]); soon(t2); t2.events.push(ev('trip', '2026-12-16', '2026-12-20')); easeBusyDays(t2, WED); out.waited = dates(t2); ensureWeek(t2, '2026-12-23'); out.waited2 = dates(t2);
      const h = week([X()]); soon(h); rescheduleEntry(h, h.week.entries[0].id, '2026-12-18', WED); out.hers = appPlaced(h.week.entries[0]) + dates(h);
      // Missed in the past this week (About every): that line goes along. The plan for next week doesn't have it again.
      const m = week([X()], five, [['x', 0]]); out.missed = soon(m); out.once = String(previewNextWeek(d, '2027-01-08').entries.filter(e => e.taskId === 'x').length);
      [d, l, n, t, t2, h, m].forEach(validateData); return out;
    });
    const is = (k, want, msg) => ok(String(r[k]) === want, `${msg}${String(r[k]) === want ? '' : ` (${k}: ${r[k]}, not ${want})`}`);
    is('empty', '12-17*', 'tomorrow when it has room, not today'); is('next', '12-19*', 'full days are passed over'); is('full', '12-21*|true', 'a full week: next week, nothing moves'); is('sun', '12-21*', 'on the week’s last day: next week'); is('count', '12-17*', 'an After another task one, before its count is reached');
    is('later', '12-25*|true4', 'next week: the first day with room, its plan unchanged'); is('allowed', '12-20*', 'only on its picked weekday'); is('trip', '12-20*', 'after a trip'); is('long', '12-31*', 'after a long trip'); is('big', '12-19*', 'longer than any day: the day with the most time'); is('zero', '12-17*', '0 minutes fits anywhere'); is('noTimes', '12-17*', 'without her own times');
    is('set', '12-17*', 'a set-days task, once in between'); is('exact', '12-17*', 'an exact-date task, once in between'); is('steps', '12-17p*,12-17q*', 'steps stay together'); is('split', '12-17p*,12-18q*', 'or each on a day with room'); is('linked', '12-19*|12-19', 'with room for the one linked to it');
    is('replan', '12-17*', 'a re-plan leaves it'); is('waits', '12-19*', 'not done, it is on today'); is('replan2', '12-19*', 'also after a re-plan'); is('newWeek', '2026-12-21 12-22*', 'and in the next week'); is('replan3', '12-22*', 'and a re-plan there'); is('weeks', '01-08*', 'weeks later too'); is('lands', '12-21*', 'one put on next week lands there'); is('landsWaits', '12-24*', 'and waits when missed');
    is('moved', '12-19*', 'a trip on its day moves it'); is('waited', '12-21*', 'or to next week'); is('waited2', '12-23*', 'where it still waits until done'); is('hers', 'false12-18*', 'a day she picks is hers'); is('missed', '12-17*', 'a missed one goes along'); is('once', '0', 'next week doesn’t have it again');
    // S367: Reschedule.
    const m = await p.evaluate(() => {
      const MON = '2026-12-14', WED = '2026-12-16', out = {}, ALL = ['a', 'b', 'c', 'e', 'g'], OLD = '2026-08-01';
      const T = (id, f) => makeTask({ id, name: id, minutes: 60, lastDone: OLD, every: 3, unit: 'month', ...f });
      const week = (x, line, { full = 0, minutes = 60, events = [], more = [] } = {}) => { const d = { ...emptyData(), tasks: [T('x', { minutes: 20, ...x }), ...ALL.map(id => T(id)), ...more], events }; d.settings = { ...d.settings, dayTimes: { on: true, minutes: Array(7).fill(minutes) } };
        d.week = { ...makeWeekPlan({ ...d, tasks: [] }, MON), nudge: null }; d.week.entries = [...[].concat(line).map(l => newEntry({ taskId: 'x', ...(typeof l === 'number' ? { day: l } : l) })), ...ALL.slice(0, full).map((id, i) => newEntry({ taskId: id, day: i + 2 }))]; return d; };
      const where = (d, id = 'x') => d.week.entries.filter(e => e.taskId === id && !(e.skipped && !e.moveTo)).map(e => `${(e.moveTo || addDays(d.week.weekStart, e.day)).slice(5)}${e.partId || ''}${appPlaced(e) ? '*' : ''}`).sort().join();
      const go = (d, which = 0) => { const e = d.week.entries.filter(e => e.taskId === 'x')[which], was = JSON.stringify(d.week.entries.filter(x => x.taskId !== 'x' && !x.linkedTo)); moveTurnSoon(d, 'x', { ids: [e.id], soon: [], parts: [e.partId || null], date: addDays(MON, e.day) }, WED); settleCounts(d, WED); settleTurns(d, WED); validateData(d); return where(d) + (JSON.stringify(d.week.entries.filter(x => x.taskId !== 'x' && !x.linkedTo)) === was ? '' : ' MOVED OTHERS'); };
      const ev = (kind, date, endDate) => touch({ id: newId(), kind, name: kind, date, endDate, repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {} });
      out.today = go(week({}, 2)); out.own = go(week({}, 3)); out.back = go(week({}, 5)); out.room = go(week({}, 2, { full: 3 })); out.full = go(week({}, 2, { full: 5 }));
      out.must = go(week({ mustDo: true }, 2, { full: 5 })); out.mustRoom = go(week({ mustDo: true }, 2, { full: 4 })); out.mustAway = go(week({ mustDo: true }, 2, { events: [ev('trip', '2026-12-17', '2026-12-20')] }));
      out.gap = go(week({ every: 3, unit: 'day', lastDone: '2026-12-15' }, 5)); out.weekly = go(week({ every: 1, unit: 'week', lastDone: '2026-12-11' }, 5)); out.twice = go(week({ every: 2, unit: 'day', lastDone: '2026-12-14' }, [2, 5]), 1);
      out.set = go(week({ kind: 'pinned', days: [2], pinnedDay: 2 }, 2)); out.once = go(week({ repeats: false, lastDone: null, dueDate: WED }, { day: 2, oneTime: true })); { const d = week({ repeats: false, lastDone: null, dueDate: WED }, { day: 2, oneTime: true }, { full: 5 }); go(d); out.onceFull = d.tasks[0].dueDate + where(d); ensureWeek(d, '2026-12-23'); out.onceWaits = where(d); }
      const steps = { parts: ['p', 'q'].map(id => ({ id, name: id, minutes: 10, lastDone: OLD })) }; out.step = go(week(steps, [{ day: 2, partId: 'p' }, { day: 3, partId: 'q' }]));
      { const d = week({}, 2, { more: [T('y', { minutes: 20, link: { taskId: 'x', days: 1, roughly: false } })] }); d.week.entries.push(newEntry({ taskId: 'y', day: 3, linkedTo: d.week.entries[0].id })); out.along = go(d) + '|' + where(d, 'y'); }
      { const d = week({}, 2); go(d); d.week = replanWeek(d, d.week, WED); out.replan = where(d); ensureWeek(d, '2026-12-19'); out.waits = where(d); ensureWeek(d, '2026-12-22'); out.next = where(d); }
      // Next week's line comes forward when this week has room, else another day there.
      for (const full of [0, 5]) { const d = week({ kind: 'pinned', days: [0], pinnedDay: 0, lastDone: '2026-12-14' }, [], { full }); moveTurnSoon(d, 'x', { ids: [], soon: [null], parts: [null], date: '2026-12-21' }, WED); validateData(d); out['ahead' + full] = where(d) + '|' + previewNextWeek(d, WED).entries.filter(e => e.taskId === 'x' && !e.skipped).map(e => e.day); }
      return out;
    });
    for (const [k, want, msg] of [['today', '12-17*', 'off today: tomorrow'], ['own', '12-18*', 'never the day it is on'], ['back', '12-17*', 'also sooner than it was'], ['room', '12-19*', 'full days are passed over'], ['full', '12-21*', 'a full week: next week, nothing else moves'], ['must', '12-17*', 'a Must do stays in its week, even a full one'], ['mustRoom', '12-20*', 'on the day with room'], ['mustAway', '12-26*', 'away to the end: next week, the first day with room'],
      ['gap', '12-18*', 'every 3 days: not before its full time'], ['weekly', '12-18*', 'weekly: the same'], ['twice', null, ''], ['set', '12-17*', 'a set day, this once'], ['once', '12-17', 'a one-time task'], ['onceFull', '2026-12-21', 'next week when this one is full'], ['onceWaits', '12-23', 'and waits there until done'], ['step', '12-17p*,12-17q', 'one step, beside the other'], ['along', '12-17*|12-18', 'a linked one goes along'],
      ['replan', '12-17*', 'a re-plan leaves it'], ['waits', '12-19*', 'not done, it is on today'], ['next', '12-22*', 'and in the next week'], ['ahead0', '12-17*|', 'from Next week to this one, once'], ['ahead5', '12-22*|1', 'or to another day there']]) if (want !== null) ok(m[k] === want, `Reschedule: ${msg}${m[k] === want ? '' : ` (${k}: ${m[k]}, not ${want})`}`);
    ok(!/12-1[567]\*.*12-1[567]|MOVED/.test(m.twice), `Reschedule: every other day, its turns stay apart (${m.twice})`);
    await p.close();
  }
  for (const [page, width] of [['test.html', 320], ['index.html', 360], ['test.html', 412]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-31T10:40:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => { commitChange('t', d => { d.settings.setupDone = true; d.settings.dayTimes = { on: true, minutes: Array(7).fill(60) }; d.tasks = [makeTask({ id: 'a', name: 'Clean bathrooms', every: 1, unit: 'week', lastDone: '2026-12-30', minutes: 40 }), makeTask({ id: 'x', name: 'Make bathroom cleaner', minutes: 5, after: { taskId: 'a', times: 10, had: 0, each: true, since: Date.now() } }), makeTask({ id: 'o', name: 'Call the plumber', repeats: false })]; d.week = null; }); refreshWeek(); openTaskRow = 'x'; setGroupOpen('bucket:' + rhythmBucket(findTask('x')), true); });
    await p.click('#bottomNav [data-view=tasks]'); const T = `@${width}`, row = p.locator('.task-row[data-task-id="x"]'), top = () => p.locator('.form-dialog').last(), wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    if (!await row.locator('[data-action=schedule]').count()) await row.locator('.task-toggle').click();
    await row.locator('[data-action=schedule]').click(); await p.waitForTimeout(250); const first = top().locator('.choice-option').first();
    ok((await first.innerText()).trim() === 'Soon' && await top().locator('.choice-option').count() === 9 && await wide(), `${T}: first in Schedule for`);
    const h = await top().locator('.choice-option').evaluateAll(els => els.filter((e, i) => i === 0 || i === 2).map(e => Math.round(e.offsetHeight)).join()); ok(h.split(',')[0] === h.split(',')[1], `${T}: as tall as the days (${h})`); await first.click(); await p.screenshot({ path: `${shots}/soon-list-${width}.png` });
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(200); ok(await p.locator('.form-dialog').count() === 0 && await row.locator('.task-day-pill').textContent() === 'Fri' && await row.locator('[data-action=schedule]').textContent() === 'Reschedule', `${T}: its row shows the day`); await p.screenshot({ path: `${shots}/soon-row-${width}.png` });
    await p.click('#undo'); await p.waitForTimeout(80); ok(await row.locator('.task-day-pill').count() === 0, `${T}: Undo`); await p.click('#redo'); await p.reload(); ok(await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'x' && e.soon).length) === 1, `${T}: still there after reopening`);
    // Done early: the count starts over, and it isn't planned again.
    await p.evaluate(() => { const id = appData.week.entries.find(e => e.taskId === 'x').id; entryDone(id); }); ok(await p.evaluate(() => findTask('x').lastDone === '2026-12-31' && !comingTurns(appData, findTask('x'), '2026-12-31').length), `${T}: done early, nothing more is planned`);
    // A one-time task, then the same row in Reschedule (S367)
    await p.evaluate(() => scheduleTask('o')); await p.waitForTimeout(150); const one = () => top().locator('.choice-option').first(), on = () => p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'o' && !e.skipped).map(e => addDays(appData.week.weekStart, e.day)).join() + '|' + findTask('o').dueDate);
    ok((await one().innerText()).trim() === 'Soon' && !(await top().innerText()).includes('Sometime'), `${T}: a one-time task has Soon too`); await one().click(); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(200); const at = await on(); ok(/^(2027-01-0\d)\|\1$|^\|2027-01-0\d$/.test(at) && await p.evaluate(() => findTask('o').dueDate > '2026-12-31'), `${T}: from tomorrow on (${at})`);
    await p.evaluate(() => { commitChange('x', d => setOneTimeDate(d, d.tasks.find(t => t.id === 'o'), '2026-12-31', '2026-12-31')); entryMove(appData.week.entries.find(e => e.taskId === 'o').id); }); await p.waitForTimeout(250); ok((await one().innerText()).trim() === 'Soon' && await wide(), `${T}: and in Reschedule`); await one().click(); await p.screenshot({ path: `${shots}/soon-move-${width}.png` });
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(200); ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => findTask('o').dueDate > '2026-12-31' || !appData.week.entries.some(e => e.taskId === 'o' && !e.skipped && addDays(appData.week.weekStart, e.day) <= '2026-12-31')), `${T}: off today (${await on()})`);
    ok(!errors.length, `${T}: no errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
