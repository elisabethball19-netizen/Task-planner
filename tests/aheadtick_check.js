/* Logic checks for S152: a task of next week ticked under Coming up on Today leaves its day at once, for every kind of task,
   stays off the real week, can be unticked, and the double ticks made before the fix are tidied once.
   Both app files, fixed clock. Run from the repo root: node tests/aheadtick_check.js */
const { chromium } = require('playwright'); require('./no_holidays');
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
    const T = page.replace('.html', ''), p = await (await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, serviceWorkers: 'block' })).newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-27T17:19:00'));   // a Sunday, the last day of the week
    await p.goto(`${base}/${page}`);
    // Every kind of task, each last done at four times, with the learned total and with her own day times.
    const bad = await p.evaluate(() => {
      const T0 = '2026-12-27', out = [], step = last => ({ parts: [{ id: 'a', name: 'Hall', minutes: 5, lastDone: last }, { id: 'b', name: 'Bath', minutes: 5, lastDone: last }] });
      const kinds = { every2: { every: 2, unit: 'day' }, every3: { every: 3, unit: 'day' }, every5: { every: 5, unit: 'day' }, weekly: {}, days10: { every: 10, unit: 'day' }, monthly: { unit: 'month' }, weekdays: { every: 3, unit: 'day', days: [1, 3, 5] }, tuesday: { days: [1] },
        must: { mustDo: true }, must3: { every: 3, unit: 'day', mustDo: true }, helper: { who: 'px' }, noMinutes: { minutes: 0 }, pinned: { kind: 'pinned', days: [1, 3], pinnedDay: 1 }, dated: { kind: 'interval', every: 2, startDate: '2026-12-29' }, dated3: { kind: 'interval', every: 3, unit: 'day', startDate: '2026-12-29' },
        once: { repeats: false, dueDate: '2026-12-29' }, steps: 'weekly', steps3: { every: 3, unit: 'day' } };
      let ticks = 0;
      for (const own of [false, true]) for (const last of ['2026-12-01', null, '2026-12-24', T0]) for (const [name, k] of Object.entries(kinds)) {
        const d = { ...emptyData(), people: [touch({ id: 'px', name: 'Robin' })], settings: { setupDone: true, ...(own ? { dayTimes: { on: true, minutes: [60, 60, 60, 60, 60, 60, 60], daily: false } } : {}) } };
        d.tasks = [makeTask({ id: 'x', name, minutes: 10, kind: 'turn', every: 1, unit: 'week', lastDone: name === 'once' ? null : last, ...(name.startsWith('steps') ? step(last) : {}), ...(typeof k === 'object' ? k : {}) }),
          makeTask({ id: 'mop', name: 'After it', minutes: 5, every: 1, unit: 'week', lastDone: null, link: { taskId: 'x', roughly: false, days: 0, before: false } }), ...['p', 'q', 'r'].map((id, i) => makeTask({ id, name: id, minutes: 15 + 5 * i, every: 1, unit: 'week', lastDone: '2026-12-10' }))];
        appData = d; undoStack = []; saveQuietly(d => ensureWeek(d, T0));
        const lines = w => w.entries.filter(e => !e.skipped && !e.done).map(e => `${e.taskId}:${e.partId || ''}@${e.day}`).sort(), show = () => lines(previewNextWeek(appData, T0)), tag = `${own ? 'own times, ' : ''}${name}, last ${last}`;
        // Tick every turn next week has, one after the other: only the ticked line goes each time.
        for (let n = 0; n < 12; n++) {
          const was = show(), e = previewNextWeek(appData, T0).entries.filter(e => e.taskId === 'x').sort((a, b) => a.day - b.day)[0]; if (!e) break;
          const line = `x:${e.partId || ''}@${e.day}`, before = JSON.stringify(appData), on = addDays('2026-12-28', e.day); ticks++;
          previewDone('x', e.partId || '', on);
          if (show().join() !== was.filter(x => x !== line).join()) out.push(`${tag}: ${was} minus ${line} -> ${show()}`);
          const id = appData.week.entries[appData.week.entries.length - 1].id; entryNotDone(id); if (show().join() !== was.join()) out.push(`${tag}: untick ${line} -> ${show()}`);
          previewDone('x', e.partId || '', on); undoChange(); if (show().join() !== was.join()) out.push(`${tag}: Undo ${line}`);
          redoChange(); if (show().join() === was.join()) out.push(`${tag}: Redo ${line}`);
        }
        if (show().some(x => x.startsWith('x:'))) out.push(`${tag}: still ${show()}`);
        // The real week is what Coming up showed, on Monday, after Re-plan and after the app is closed and opened.
        const want = show(), wk = clone(appData); wk.week.entries.forEach(e => { if (!e.done && !e.skipped) { e.doneLogId = markDone(wk, e.taskId, e.partId, false, T0); e.done = true; } });
        ensureWeek(wk, '2026-12-28'); if (lines(wk.week).some(x => x.startsWith('x:'))) out.push(`${tag}: back in the real week ${lines(wk.week)} (${want})`);
        wk.week = replanWeek(wk, wk.week, '2026-12-28'); if (lines(wk.week).some(x => x.startsWith('x:'))) out.push(`${tag}: back after Re-plan ${lines(wk.week)}`);
        // It does come back the week after when it comes every week or more often.
        if (['every2', 'every3', 'every5', 'weekly', 'must', 'pinned', 'tuesday'].includes(name)) { const nx = clone(wk); ensureWeek(nx, '2027-01-04'); if (!lines(nx.week).some(x => x.startsWith('x:'))) out.push(`${tag}: not back the week after`); }
      }
      if (ticks < 150) out.push(`only ${ticks} ticks`); return out;
    });
    ok(!bad.length, `${T}: 18 kinds of task leave Coming up when ticked, nothing else moves; untick, Undo, Redo, the real week and Re-plan agree${bad.slice(0, 8).map(x => '\n   ' + x).join('')}`);
    // A line moved to a day in next week, then ticked there.
    const moved = await p.evaluate(() => { const out = [];
      for (const k of [{ kind: 'pinned', days: [1, 3], pinnedDay: 1 }, { every: 1, unit: 'week' }, { every: 1, unit: 'month' }, { kind: 'interval', every: 2, unit: 'week', startDate: '2026-12-29' }]) {
        appData = { ...emptyData(), settings: { setupDone: true }, tasks: [makeTask({ id: 'x', name: 'x', minutes: 10, lastDone: '2026-11-20', ...k })] }; saveQuietly(d => ensureWeek(d, '2026-12-27'));
        const days = () => previewNextWeek(appData, '2026-12-27').entries.filter(e => !e.skipped).map(e => e.day).sort().join(), was = days(), first = Number(was[0]);
        commitChange('Move', d => reschedulePreview(d, 'x', null, addDays('2026-12-28', first), '2027-01-02', '2026-12-27')); const at = days(); previewDone('x', '', '2027-01-02');
        const want = at.split(',').filter(x => x !== '5').join(); if (days() !== want) out.push(`${JSON.stringify(k)}: ${was} moved ${at} ticked ${days()}`);
        entryNotDone(appData.week.entries[appData.week.entries.length - 1].id); if (days() !== at) out.push(`${JSON.stringify(k)}: untick ${days()} not ${at}`); }
      return out; });
    ok(!moved.length, `${T}: a line moved within next week can be ticked and unticked there ${moved.join('\n   ')}`);

    // Her week on Dec 27: ticks saved by the older version (no forDate), several for the same task on the same day.
    const seed = await p.evaluate(() => {
      const d = { ...emptyData(), settings: { setupDone: true } }, week = (id, name, minutes, o = {}) => makeTask({ id, name, minutes, every: 1, unit: 'week', lastDone: '2026-12-18', ...o });
      d.tasks = [week('pics', 'Delete pictures', 5, { days: [1] }), week('plants', 'Water plants', 10, { days: [1, 4], every: 3, unit: 'day' }), week('groc', 'Groceries', 15, { days: [1] }), week('bath', 'Clean downstairs bathroom', 20, { days: [1] }), week('today', 'Done for real today', 10)];
      ensureWeek(d, '2026-12-27');
      const tap = id => { const logId = markDone(d, id, null, false, '2026-12-27'); d.week.entries.push(newEntry({ ahead: true, taskId: id, day: 6, done: true, doneDate: '2026-12-27', doneLogId: logId })); };
      ['pics', 'plants', 'pics', 'pics', 'plants', 'groc'].forEach(tap); d.week.entries.push(newEntry({ taskId: 'today', day: 6, done: true, doneDate: '2026-12-27', doneLogId: markDone(d, 'today', null, false, '2026-12-27') }));
      window.localStorage.setItem(STORAGE_PREFIX + DATA_KEY, JSON.stringify(d)); return JSON.stringify(d);
    });
    await p.reload();
    const state = () => p.evaluate(() => ({ log: appData.doneLog.map(l => l.taskId + (l.forDate || '')).sort().join(), done: appData.week.entries.filter(e => e.done).map(e => e.taskId).sort().join(), last: appData.tasks.map(t => t.lastDone).join(), prev: appData.doneLog.map(l => l.prevLastDone).join(), next: previewNextWeek(appData, todayString()).entries.map(e => `${e.taskId}@${e.day}`).sort().join() }));
    const s = await state();
    ok(s.done === 'groc,pics,plants,today' && s.log === 'groc2026-12-29,pics2026-12-29,plants2026-12-29,today', `${T}: repeated taps become one done each, for their turn (${s.log})`);
    ok(s.prev === Array(4).fill('2026-12-18').join() && s.last.startsWith('2026-12-27,2026-12-27,2026-12-27,2026-12-18'), `${T}: last done stays, and the day before it is remembered`);
    ok(!/pics|groc/.test(s.next) && !/plants@1/.test(s.next) && /plants@4/.test(s.next) && /bath@1/.test(s.next), `${T}: they are off Tuesday, later turns and other tasks stay (${s.next})`);
    ok(await p.evaluate(raw => { const a = normalizeData(JSON.parse(raw)), b = normalizeData(clone(a)), f = x => JSON.stringify(x, (k, v) => k === 'changedAt' ? undefined : v); return f(a) === f(b) && a.doneLog.length === 4; }, seed), `${T}: tidying again, or restoring a backup from before, gives the same`);
    // S153: one of several ticks unticked by the older version: checked, but 'Not done yet'. Saved before v249, or already tidied by it.
    const torn = await p.evaluate(raw => { const out = [], today = todayString(), was = localStorage.getItem(STORAGE_PREFIX + DATA_KEY);
      for (const v249 of [false, true]) for (const count of [2, 3]) {
        const d = { ...emptyData(), settings: { setupDone: true } }; d.tasks = [makeTask({ id: 'plants', name: 'Water plants', minutes: 10, every: 3, unit: 'day', days: [1, 4], lastDone: null })]; ensureWeek(d, today);
        for (let i = 0; i < count; i++) { const logId = markDone(d, 'plants', null, false, today); d.week.entries.push(newEntry({ ahead: true, taskId: 'plants', day: 6, done: true, doneDate: today, doneLogId: logId })); }
        const gone = d.week.entries.find(e => e.doneLogId === d.doneLog[0].id); d.week.entries = d.week.entries.filter(e => e !== gone); d.doneLog.shift(); d.tasks[0].lastDone = null;   // the old untick
        if (v249) { const e = d.week.entries.find(x => x.ahead); d.week.entries = [e, ...d.week.entries.filter(x => !x.ahead)]; d.doneLog = d.doneLog.slice(0, 1); e.forDate = d.doneLog[0].forDate = '2026-12-29'; }
        appData = normalizeData(d); const e = appData.week.entries.filter(x => x.ahead), next = () => previewNextWeek(appData, today).entries.map(x => x.day).join();
        if (e.length !== 1 || appData.doneLog.length !== 1 || findTask('plants').lastDone !== today || appData.doneLog[0].prevLastDone !== null || next() !== '4') out.push([v249, count, e.length, findTask('plants').lastDone, next()].join(' '));
        entryNotDone(e[0].id); if (findTask('plants').lastDone !== null || next() !== '1,4') out.push('untick ' + findTask('plants').lastDone + ' ' + next());
      }
      // Now: two dones on one day, unticked in either order.
      for (const order of [[0, 1], [1, 0]]) { const d = { ...emptyData(), tasks: [makeTask({ id: 'x', name: 'x', lastDone: '2026-12-01' })] }, ids = [0, 1].map(() => markDone(d, 'x', null, false, today));
        markUndone(d, ids[order[0]]); if (d.tasks[0].lastDone !== today) out.push('first untick'); markUndone(d, ids[order[1]]); if (d.tasks[0].lastDone !== '2026-12-01') out.push('second untick ' + d.tasks[0].lastDone); }
      localStorage.setItem(STORAGE_PREFIX + DATA_KEY, was); loadData(); undoStack = []; renderView(); return out; });
    ok(!torn.length, `${T}: a checked task always has its last-done date, also after unticking one of two ticks ${torn.join(' | ')}`);
    // S157: opening the app never changes a date or a plan she set herself, also for a task done twice that day.
    const kept = await p.evaluate(raw => { const out = [], today = todayString(), was = localStorage.getItem(STORAGE_PREFIX + DATA_KEY), f = x => JSON.stringify(x, (k, v) => k === 'changedAt' ? undefined : v);
      const sets = { 'one-time, to do again': [{ repeats: false }, d => setOneTimeDate(d, d.tasks[0], '2026-12-29', today)], 'one-time, no date': [{ repeats: false }, d => { d.tasks[0].lastDone = null; }],
        'last done set earlier': [{}, d => { d.tasks[0].lastDone = '2026-12-20'; }], 'last done cleared': [{}, d => { d.tasks[0].lastDone = null; }], 'set day, earlier': [{ kind: 'pinned', days: [1], pinnedDay: 1 }, d => { d.tasks[0].lastDone = '2026-12-20'; }] };
      for (const [name, [o, change]] of Object.entries(sets)) for (const ahead of [false, true]) {
        const d = { ...emptyData(), settings: { setupDone: true } }; d.tasks = [makeTask({ id: 'x', name: 'x', minutes: 10, every: 1, unit: 'week', lastDone: '2026-12-10', ...o })]; ensureWeek(d, today);
        for (let i = 0; i < 2; i++) { const id = markDone(d, 'x', null, false, today); d.week.entries.push(newEntry({ taskId: 'x', day: 6, done: true, doneDate: today, doneLogId: id, ...(ahead && isRepeating(d.tasks[0]) ? { ahead: true, forDate: '2026-12-29' } : {}) })); }
        change(d); d.tasks[0].changedAt = Date.UTC(2026, 11, 28, 4); appData = normalizeData(clone(d)); appData.tasks = clone(d.tasks); appData.doneLog = clone(d.doneLog); writeData(appData); const next = f(previewNextWeek(appData, today).entries.map(e => [e.taskId, e.day])), a = f(appData); loadData();
        if (f(appData) !== a || f(previewNextWeek(appData, today).entries.map(e => [e.taskId, e.day])) !== next) out.push(`${name}, ahead ${ahead}: last done ${findTask('x').lastDone}`);
      }
      localStorage.setItem(STORAGE_PREFIX + DATA_KEY, was); loadData(); renderView(); return out; });
    ok(!kept.length, `${T}: opening the app again changes no date or plan she set ${kept.join(' | ')}`);
    // The taps themselves on the page.
    await p.click('#bottomNav [data-view=today]');
    ok(await p.locator('.days-open').first().locator('.days-task', { hasText: 'Delete pictures' }).count() === 1, `${T}: Today shows Delete pictures once, crossed off`);
    await p.click('.coming-square[data-date="2026-12-29"]');
    const names = () => p.locator('.coming-day .days-task').allTextContents().then(l => l.map(x => x.replace(/\s+/g, ' ').trim()));
    ok((await names()).length === 1 && /bathroom/.test((await names())[0]), `${T}: Tuesday lists only what is left (${await names()})`);
    await p.screenshot({ path: `${shots}/${T}-s152.png`, fullPage: true });
    await p.locator('.coming-day .days-task input, .coming-day .days-task [role=checkbox], .coming-day .days-task button').first().click();
    ok(!(await names()).some(x => /bathroom/.test(x)) && await p.evaluate(() => findTask('bath').lastDone) === '2026-12-27', `${T}: a tap takes it off Tuesday at once`);
    await p.reload(); await p.click('.coming-square[data-date="2026-12-29"]'); ok(!(await names()).some(x => /bathroom/.test(x)), `${T}: still off after opening the app again`);
    // Updated only after the new week began: the plan of that Monday leaves them out too.
    await p.evaluate(raw => localStorage.setItem(STORAGE_PREFIX + DATA_KEY, raw), seed); await p.clock.setFixedTime(new Date('2026-12-28T08:00:00')); await p.reload();
    const mon = await p.evaluate(() => { refreshWeek(); return appData.week.weekStart + ' ' + appData.week.entries.filter(e => !e.done).map(e => `${e.taskId}@${e.day}`).sort().join(); });
    ok(mon.startsWith('2026-12-28') && !/pics|groc|plants@1/.test(mon) && /plants@4/.test(mon), `${T}: first opened on Monday, the new week leaves them out (${mon})`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await p.context().close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
