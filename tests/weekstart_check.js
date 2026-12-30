/* Logic checks for O8: the day the week starts on (week start, pinned days, changing it mid-week keeps
   dated entries and re-plans from today, Undo, the setting in Settings > This Week, Back). Both app files, fixed clock.
   Run from the repo root: node tests/weekstart_check.js */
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
  {
    const p = await (await browser.newContext()).newPage(); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const out = {};
      out.sun = weekStartOf('2026-12-16', 6); out.mon = weekStartOf('2026-12-16', 0); out.sat = weekStartOf('2026-12-19', 5);
      out.idx = dayIndex('2026-12-16', 6);
      const g = makeGroup('Home');
      const sunTask = makeTask({ groupId: g.id, name: 'Sunday job', kind: 'pinned', pinnedDay: 6, minutes: 10 });
      const satTask = makeTask({ groupId: g.id, name: 'Saturday job', kind: 'pinned', pinnedDay: 5, minutes: 10 });
      const data = { ...emptyData(), groups: [g], tasks: [sunTask, satTask], settings: { weekStartDay: 6 } };
      const w = makeWeekPlan(data, '2026-12-13');
      out.plan = { weekStart: w.weekStart, sun: w.entries.find(e => e.taskId === sunTask.id)?.day, sat: w.entries.find(e => e.taskId === satTask.id)?.day };
      // Change Monday -> Sunday on Wednesday 16th
      const T = (name, f) => makeTask({ groupId: g.id, name, minutes: 10, ...f });
      const a = T('Done Tue', { lastDone: '2026-12-15' }), b = T('Fri plan', {}), c = T('Sun plan', {}), d2 = T('One-time', {});
      const data2 = { ...emptyData(), groups: [g], tasks: [a, b, c, d2], settings: { weekStartDay: 6 } };
      data2.week = { id: 'w', weekStart: '2026-12-14', startDay: 0, budget: 120, nudge: null, changedAt: 1, entries: [
        newEntry({ taskId: a.id, day: 1, done: true, doneDate: '2026-12-15' }), newEntry({ taskId: b.id, day: 4 }), newEntry({ taskId: c.id, day: 6 }), newEntry({ taskId: d2.id, day: 3, oneTime: true })] };
      out.changed = changeWeekStart(data2, '2026-12-16');
      const day = id => data2.week.entries.filter(e => e.taskId === id).map(e => e.day);
      out.after = { weekStart: data2.week.weekStart, done: day(a.id), oneTime: day(d2.id), sunOld: day(c.id), history: data2.weekHistory.length, all: data2.week.entries.every(e => e.day >= 0 && e.day <= 6) };
      out.again = changeWeekStart(data2, '2026-12-16');
      return out;
    });
    ok(r.sun === '2026-12-13' && r.mon === '2026-12-14' && r.sat === '2026-12-19' && r.idx === 3, `week start follows the chosen day (${r.sun}, ${r.mon}, ${r.sat}, index ${r.idx})`);
    ok(r.plan.weekStart === '2026-12-13' && r.plan.sun === 0 && r.plan.sat === 6, `pinned tasks land on their weekday in a Sunday week (${JSON.stringify(r.plan)})`);
    ok(r.changed && r.after.weekStart === '2026-12-13' && r.after.done[0] === 2 && r.after.oneTime[0] === 4, `changing mid-week keeps done and scheduled tasks on their dates (${JSON.stringify(r.after)})`);
    ok(!r.after.sunOld.includes(7) && r.after.all && r.after.history === 0, 'days past the new week end are dropped and re-planned; no fake history week');
    ok(r.again === false, 'changing to the same start does nothing');
    // S147: made-up weeks, the start day changed several times and back: dated work keeps its dates, done turns stay.
    const lost = await p.evaluate(() => {
      let s = 7; const r = n => (s = (s * 1103515245 + 12345) % 2147483648, (s >> 9) % n); const bad = [], W = '2026-12-14', today = '2026-12-16'; let seen = 0, done = 0;
      for (let i = 0; i < 400; i++) {
        const tasks = Array.from({ length: 5 + r(12) }, (_, k) => { const kind = r(3); return makeTask({ id: 't' + k, name: 'T' + k, minutes: 5 + r(40), ...(kind === 0 ? { repeats: false, dueDate: addDays(today, r(12)) } : kind === 1 ? { repeats: true, kind: 'pinned', days: [r(7)], pinnedDay: 0 } : { repeats: true, every: 1 + r(3), unit: 'week', lastDone: addDays(W, -1 - r(40)) }) }); });
        tasks.forEach(t => { if (t.kind === 'pinned') t.pinnedDay = t.days[0]; });
        const d = { ...emptyData(), tasks, settings: { weekStartDay: 0 } }; d.week = makeWeekPlan(d, W); ensureWeek(d, today);
        for (const e of d.week.entries) if (e.day <= 2 && r(2)) { const date = addDays(W, e.day), log = { id: newId(), taskId: e.taskId, partId: e.partId, date, forDate: e.forDate || date, minutes: 5 }; d.doneLog.push(log); d.tasks.find(t => t.id === e.taskId).lastDone = date; Object.assign(e, { done: true, doneDate: date, doneLogId: log.id }); }
        const shown = () => { const n = previewNextWeek(d, today), all = [...d.week.entries.map(e => [e, d.week.weekStart]), ...n.entries.map(e => [e, n.weekStart])];
          return { end: addDays(d.week.weekStart, 13), open: all.filter(([e]) => { const t = d.tasks.find(x => x.id === e.taskId); return !e.done && !e.skipped && (!t.repeats || t.kind === 'pinned'); }).map(([e, w]) => `${addDays(w, e.day)} ${e.taskId}`).filter(x => x.slice(0, 10) >= today).sort() }; };
        const doneNow = () => d.week.entries.filter(e => e.done).map(e => `${addDays(d.week.weekStart, e.day)} ${e.taskId}`).sort().join();
        const a = shown(), doneBefore = doneNow(); done += doneBefore ? 1 : 0;
        for (const wd of [r(7), r(7), r(7), 0]) {
          d.settings.weekStartDay = wd; changeWeekStart(d, today); const b = shown(), end = a.end < b.end ? a.end : b.end, cut = l => l.filter(x => x.slice(0, 10) <= end).join(); seen += a.open.length;
          if (cut(a.open) !== cut(b.open) && bad.length < 4) bad.push([i, wd, cut(a.open), cut(b.open)]);
        }
        if (doneNow() !== doneBefore && bad.length < 4) bad.push([i, 'done', doneBefore, doneNow()]);
      }
      return { bad, seen, done };
    });
    ok(!lost.bad.length && lost.seen > 1000 && lost.done > 100, `400 made-up weeks: every dated task keeps its day and done turns come back (${JSON.stringify(lost).slice(0, 900)})`);
    await p.context().close();
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    await p.evaluate(() => noteBackup({ asked: '2026-12-16' }));   // the backup reminder (S227) stays away on the later days
    await p.click('[data-action=starter]');
    await p.click('#bottomNav [data-view=week]');
    const firstCard = () => p.locator('.day-cards .day-card').first();
    ok((await firstCard().locator('.plan-date strong').textContent()) === 'MON', `${T}: weeks start on Monday by default`);
    const before = await p.evaluate(() => JSON.stringify(appData.week));
    await p.click('#settings'); await p.click('summary:has-text("This Week")');
    const circle = wd => p.locator(`#dayTimesSlot [name=firstWeekday][value="${wd}"]`), order = async () => (await p.locator('.day-time-name').allTextContents()).map(x => x.trim().slice(0, 3)).join();
    ok(await circle(0).isChecked() && await order() === 'Mon,Tue,Wed,Thu,Fri,Sat,Sun', `${T}: Settings > This Week lists Monday to Sunday with Monday's circle on`);
    await p.screenshot({ path: `${shots}/${T}-o8-settings-360.png` });
    await p.locator('.day-time-name', { hasText: 'Sunday' }).click(); await p.waitForTimeout(80);
    ok(await circle(6).isChecked() && await order() === 'Mon,Tue,Wed,Thu,Fri,Sat,Sun' && await p.isVisible('#settingsPanel') && await p.evaluate(() => appData.settings.weekStartDay === 6 && appData.week.weekStart === '2026-12-13'), `${T}: one tap on Sunday saves it, the list stays put, and the week now starts Sunday 13th`);
    await p.click('#settingsCancel'); await p.waitForTimeout(120);
    ok(await p.evaluate(b => !appData.settings.weekStartDay && JSON.stringify(appData.week) === b, before), `${T}: the X in Settings puts Monday and the week back`);
    await p.click('#settings'); if (!await circle(6).isVisible()) await p.click('summary:has-text("This Week")'); await circle(6).click(); await p.waitForTimeout(80);
    await p.click('#settingsDone'); await p.waitForTimeout(50);
    const labels = await p.locator('.day-cards .plan-date strong').allTextContents();
    ok(labels.join(',') === 'SUN,MON,TUE,WED,THU,FRI,SAT', `${T}: This Week cards run Sunday to Saturday (${labels})`);
    ok(await firstCard().evaluate(el => el.classList.contains('day-6')) && await p.locator('.day-cards .day-card').nth(1).evaluate(el => el.classList.contains('day-0')), `${T}: each day keeps its own colour`);
    ok(await p.locator('.day-cards .today-card .plan-date strong').textContent() === 'WED', `${T}: today is still Wednesday`);
    await p.screenshot({ path: `${shots}/${T}-o8-week-360.png`, fullPage: true });
    await p.click('#topActions #undo'); await p.waitForTimeout(80);
    ok(await p.evaluate(b => !appData.settings.weekStartDay && JSON.stringify(appData.week) === b, before), `${T}: one Undo puts back Monday and the week exactly`);
    await p.click('#topActions #redo'); await p.waitForTimeout(80);
    await p.reload(); await p.click('#bottomNav [data-view=week]');
    ok((await p.locator('.day-cards .plan-date strong').first().textContent()) === 'SUN', `${T}: the setting survives a reload`);
    await p.click('#bottomNav [data-view=today]');
    // O10: Today rolls 7 days (Wed 16 .. Tue 22) whatever the week start; Sun 20 on are next week's preview.
    const chips = await p.locator('.days-card .days-chip b, .coming-square b').allTextContents();
    ok(chips.join(',') === '16,17,18,19,20,21,22' && await p.locator('.coming-square[aria-expanded=true]').count() === 0, `${T}: Today shows 7 rolling days: today and six squares, none open (${chips})`); await p.click('.coming-square >> nth=0');
    const note = p.locator('.coming-day .days-name-note'); ok(await note.count() === 0, `${T}: this week's days have no note`);
    await p.click('.coming-square[data-date="2026-12-20"]'); ok(await note.textContent() === 'Next week (not planned yet)', `${T}: next week's days are labelled as not planned yet`);
    const pv = await p.evaluate(() => { const w = previewNextWeek(appData, todayString()); return { start: w.weekStart, n: w.entries.length, saved: appData.week.weekStart }; });
    ok(pv.start === '2026-12-20' && pv.saved === '2026-12-13', `${T}: the preview is next week (${pv.start}, ${pv.n} tasks) and nothing about it is saved`);
    const card = p.locator('.coming-day .days-card'), withTasks = p.locator('.coming-square:has(.coming-dot)').last();
    if (await withTasks.getAttribute('data-date') > '2026-12-19') {
      if (await withTasks.getAttribute('aria-expanded') !== 'true') await withTasks.click();
      const name = (await card.locator('.days-task-name').first().textContent());
      await card.locator('.days-task-hit').first().click(); await p.waitForTimeout(80);
      const r = await p.evaluate(n => { const e = appData.week.entries.find(x => x.done && entryName(appData, x) === n); return e && { day: e.day, date: e.doneDate }; }, name);
      ok(r && r.date === '2026-12-16' && r.day === 3, `${T}: ticking a preview task (${name}) does it today and puts it on today's list as done`);
      ok((await p.locator('.days-open').first().locator('.days-task.done .days-task-name').allTextContents()).includes(name), `${T}: it shows as done on Today`);
      await p.click('#topActions #undo'); await p.waitForTimeout(80);
      ok(!(await p.evaluate(n => appData.week.entries.some(x => x.done && entryName(appData, x) === n), name)), `${T}: Undo takes it back`);
    } else ok(false, `${T}: preview had no tasks to tick `);
    await p.screenshot({ path: `${shots}/${T}-o10-today-360.png`, fullPage: true });
    // Last day of the week: tomorrow is already next week
    await p.clock.setFixedTime(new Date('2026-12-19T10:00:00')); await p.reload(); await p.click('#bottomNav [data-view=today]').catch(() => {});
    await p.click('.coming-square >> nth=0');
    ok(await note.textContent() === 'Next week (not planned yet)' && await p.locator('.days-open').count() === 2, `${T}: on the week's last day Tomorrow is next week's preview`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
