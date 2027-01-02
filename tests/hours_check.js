/* Logic checks for S219, the hours she finishes on each weekday: `hoursDone`, `dayTimesIdea` in js/plan.js; the window in Settings > This Week
   and the note on This Week after the first month (js/hours.js). Fixed clock. Run from the repo root: node tests/hours_check.js */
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
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage(); p.setDefaultTimeout(5000);
    const errors = []; p.on('pageerror', e => { errors.push(e.message); console.log('ERR ' + e.stack.slice(0, 300)); });
    await p.clock.setFixedTime(new Date('2027-01-18T09:00:00'));   // a Monday; ticking began Monday 2026-12-14
    await p.goto(`${base}/${page}`);
    const openHoursIn = async () => { await p.click('#settings'); if (!(await p.locator('[data-settings-group=week]').evaluate(d => d.open))) await p.click('[data-settings-group=week] > summary'); await p.click('#hoursLink'); await p.waitForTimeout(80); };
    await openHoursIn(); ok((await p.textContent('.hours-body')).startsWith('Nothing here yet'), `${T}: empty app says so`);
    await p.click('.form-dialog [aria-label=Close]'); await p.waitForTimeout(80); await p.click('#settingsDone'); await p.waitForTimeout(80);
    const r = await p.evaluate(() => {
      const out = {}, W = '2026-12-14', at = d => parseDate(d).getTime() + 36e6, log = (date, minutes, x = {}) => ({ id: newId(), taskId: 'a', partId: null, date, minutes, everyDay: false, changedAt: at(date), ...x });
      const mk = (x = {}) => ({ ...emptyData(), tasks: [makeTask({ id: 'a', name: 'A', repeats: true, minutes: 60, every: 1, unit: 'week' }), makeTask({ id: 'b', name: 'B', repeats: true, minutes: 120, every: 1, unit: 'week' })], ...x });
      // Each week: Monday 30, Saturday 90; daily 10 a day; someone else's 500 on Sunday
      const logs = [], put = w => { const s = addDays(W, 7 * w); logs.push(log(s, 30), log(addDays(s, 5), 60), log(addDays(s, 5), 30), log(addDays(s, 6), 500, { who: 'x' })); for (let i = 0; i < 7; i++) logs.push(log(addDays(s, i), 10, { everyDay: true })); };
      [0, 1, 2, 3, 4].forEach(put); const T0 = '2027-01-18', f = h => h.byDay.map(Math.round).join();
      let d = mk({ doneLog: logs }), h = hoursDone(d, T0);
      out.plain = `${h.since} ${h.readyOn} ${h.ready} ${f(h)} ${h.week} ${Math.round(h.otherDaily)}`;
      out.wait = [hoursDone(d, '2027-01-10').ready, hoursDone(d, '2027-01-11').ready].join();
      out.weeks = h.weeks.map(w => w.minutes).join();
      out.today = f(hoursDone({ ...d, doneLog: [...logs, log(T0, 600)] }, T0));
      // A trip week with nothing done leaves the averages alone; its week still shows
      const lazy = logs.filter(l => l.date < '2026-12-21' || l.date > '2026-12-27'), trip = { id: 't', kind: 'trip', name: 'Idaho', date: '2026-12-21', endDate: '2026-12-27', repeat: 'none', done: {}, extraPrep: [], changedAt: 1 };
      out.isTrip = isTripDay({ events: [trip] }, '2026-12-23');
      const some = [...lazy, log('2026-12-22', 20)];
      out.noTrip = f(hoursDone({ ...d, doneLog: some }, T0)); h = hoursDone({ ...d, doneLog: some, events: [trip] }, T0); out.trip = f(h); out.tripWeek = h.weeks[4].trip + ':' + h.weeks.filter(w => w.trip).map(w => w.minutes);
      out.unused = f(hoursDone({ ...d, doneLog: lazy }, T0));
      // A date marked by hand is left out; a weekday that is never usual still counts
      const m = mk({ doneLog: logs.map(l => l.date === '2027-01-09' ? { ...l, minutes: 0 } : l) }); out.unmarked = f(hoursDone(m, T0)); m.settings.dayKinds = { weekly: {}, dates: { '2027-01-09': 'busy' } }; out.marked = f(hoursDone(m, T0));
      m.settings.dayKinds.dates = Object.fromEntries([0, 1, 2, 3, 4].map(w => [addDays(W, 7 * w + 5), 'busy'])); out.never = f(hoursDone(m, T0));
      // A tick put on an earlier day does not start the month sooner; a full log starts where it was cut
      out.back = hoursDone({ ...d, doneLog: [log('2026-09-01', 60, { changedAt: at('2027-01-05'), late: true }), log('2027-01-05', 5)] }, T0).readyOn;
      out.cut = hoursSince({ doneLog: [log('2026-08-01', 5), ...Array.from({ length: 1000 }, (_, i) => log(addDays('2026-12-01', Math.floor(i / 25)), 5))] });
      out.empty = JSON.stringify([hoursDone(mk(), T0).ready, hoursDone(mk(), T0).weeks]);
      // The suggestion: what the tasks need (3 h and a fifth), divided like her days; daily ones only when she counts them
      out.idea = dayTimesIdea(d, T0).times.join(); out.early = dayTimesIdea(d, '2027-01-05').times.join();
      const free = mk({ doneLog: logs }); free.settings.dayTimes = { on: true, minutes: [30, 30, 30, 30, 30, 0, 30] }; out.free = dayTimesIdea(free, T0).times.join();
      const dl = mk({ doneLog: logs }); dl.settings.dayTimes = { on: false, daily: true, minutes: [30, 30, 30, 30, 30, 30, 30] }; out.daily = f(hoursDone(dl, T0));
      out.none = dayTimesIdea({ ...mk({ doneLog: logs }), tasks: [] }, T0).times.join();
      const more = mk({ doneLog: logs.map(l => ({ ...l, minutes: l.minutes * 4 })) }); out.more = dayTimesIdea(more, T0).times.join();
      const pin = mk({ doneLog: logs }); pin.tasks.push(makeTask({ id: 'p', name: 'P', repeats: true, minutes: 40, kind: 'pinned', days: [2], pinnedDay: 2 })); out.pin = dayTimesIdea(pin, T0).times.join();
      // Random histories: always seven quarter-hour times that keep up
      let seed = 5; const rnd = n => { seed = (seed * 16807) % 2147483647; return seed % n; }; out.bad = 0;
      for (let k = 0; k < 300; k++) { const x = mk({ doneLog: Array.from({ length: 20 + rnd(80) }, () => log(addDays(W, rnd(35)), rnd(5) * 15)) }); x.tasks.push(makeTask({ id: 'q', repeats: true, name: 'Q', minutes: rnd(200), kind: 'pinned', days: [rnd(7)], pinnedDay: 0 }));
        x.settings.dayKinds = { weekly: { [rnd(7)]: ['busy', 'light', 'off'][rnd(3)] }, dates: {} };
        const i = dayTimesIdea(x, T0); if (i.times.length !== 7 || i.times.some(t => t % 15 || t < 0) || dayTimesGive(x, i.times, i.need) < suggestedWeek(i.need)) out.bad++; }
      // For the screen
      const s = mk({ doneLog: logs }); s.tasks[0].name = 'Clean the upstairs bathrooms and the very long hallway'; s.tasks[0].lastDone = s.tasks[1].lastDone = '2027-01-16'; commitChange('x', v => { Object.assign(v, { tasks: s.tasks, doneLog: logs, events: [] }); });
      return out;
    });
    const eq = (k, want, msg) => ok(String(r[k]) === want, `${T}: ${msg} (${r[k]})`);
    eq('plain', '2026-12-14 2027-01-11 true 30,0,0,0,0,90,0 120 70', 'the usual day of each weekday; daily and other people’s tasks stay out');
    eq('wait', 'false,true', 'ready after 4 weeks, not a day sooner'); eq('weeks', '0,120,120,120,120,120', 'week by week, this week first'); eq('today', '30,0,0,0,0,90,0', 'today isn’t over, so it doesn’t count yet');
    eq('isTrip', 'true', 'the trip is one'); eq('noTrip', '24,4,0,0,0,72,0', 'a slow week pulls the averages down'); eq('trip', '30,0,0,0,0,90,0', 'but not when she was on a trip'); eq('tripWeek', 'true:20', 'the trip week still shows what was done');
    eq('unused', '30,0,0,0,0,90,0', 'a week without a tick is left out'); eq('unmarked', '30,0,0,0,0,72,0', 'an empty Saturday counts'); eq('marked', '30,0,0,0,0,90,0', 'not when she marked that date Busy'); eq('never', '30,0,0,0,0,72,0', 'a weekday that is never usual still has its hours');
    eq('back', '2027-02-02', 'Done earlier doesn’t start the month sooner'); eq('cut', '2026-12-02', 'a full log starts where it was cut'); eq('empty', '[false,[]]', 'no ticks, nothing');
    eq('idea', '60,0,0,0,0,180,0', 'the suggestion keeps up, divided like her days'); ok(r.early.split(',').every(m => m === '30' || m === '45'), `${T}: before a month it is even (${r.early})`);
    eq('free', '240,0,0,0,0,0,0', 'a No tasks day stays free'); eq('daily', '40,10,10,10,10,100,10', 'daily tasks count when she counts them'); eq('none', '30,0,0,0,0,90,0', 'no repeating tasks: follows what she finishes');
    eq('more', '120,0,0,0,0,360,0', 'never less than she finishes now');
    ok(r.pin.split(',')[2] === '45', `${T}: a set-day task keeps its day’s time (${r.pin})`); ok(r.bad === 0, `${T}: 300 random histories give times that keep up`);
    // The note on This Week
    await p.click('#bottomNav [data-view=week]'); const note = p.locator('[data-hours-note]');
    ok((await note.textContent()).startsWith('You’ve been ticking off tasks for a month. You get the most done on Saturdays, about 1½ hours.'), `${T}: the note after the first month`);
    await p.screenshot({ path: `${shots}/${T}-hours-note-360.png` });
    await p.click('[data-action=see-hours]'); await p.waitForTimeout(100);
    ok(await p.locator('.hours-table').first().locator('tbody tr').count() === 7 && (await p.locator('.hours-table tbody tr').nth(5).innerText()).replace(/\s+/g, ' ').trim() === 'Sat 1½ h 3 h', `${T}: the window has a line for each day (${(await p.locator('.hours-table tbody tr').nth(5).innerText()).replace(/\s+/g, ' ')})`);
    ok(await p.evaluate(() => { const b = document.querySelector('.hours-body'); return b.scrollWidth <= b.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), `${T}: fits at 360px`);
    await p.screenshot({ path: `${shots}/${T}-hours-360.png` }); await p.locator('.hours-body').evaluate(b => { b.scrollTop = 9999; }); await p.screenshot({ path: `${shots}/${T}-hours-end-360.png` });
    await p.click('[data-use-hours]'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => ownTimes(appData).join()) === '60,0,0,0,0,180,0' && await p.isVisible('[data-hours-same]') && !(await p.locator('[data-use-hours]').count()), `${T}: Use suggested times sets them, and the window says so`);
    await p.goBack(); await p.waitForTimeout(100); ok(!(await p.locator('.form-dialog').count()) && await p.isVisible('.week-top') && !(await note.count()), `${T}: Back closes it; the note is gone`);
    await p.click('#undo'); await p.waitForTimeout(80); ok(!(await p.evaluate(() => ownTimes(appData))) && await note.count() === 1, `${T}: one Undo takes the times back, note too`);
    await p.click('[data-hours-note] .tip-x'); await p.click('#bottomNav [data-view=today]'); await p.click('#bottomNav [data-view=week]'); ok(!(await note.isVisible()), `${T}: its x puts it away for good`);
    // From Settings, X there takes the times back; turning own times on starts at the same suggestion
    await openHoursIn(); await p.click('[data-use-hours]'); await p.waitForTimeout(80); await p.click('.form-dialog [aria-label=Close]'); await p.waitForTimeout(100);
    ok(await p.isVisible('#settingsPanel') && await p.isChecked('#ownDayTimes') && await p.locator('.week-need').count() === 1 && !(await p.locator('#suggestDayTimes').count()), `${T}: Settings shows the times and agrees they keep up`);
    await p.screenshot({ path: `${shots}/${T}-hours-settings-360.png`, fullPage: true });
    await p.click('#settingsCancel'); await p.waitForTimeout(100); ok(!(await p.evaluate(() => ownTimes(appData))), `${T}: X in Settings takes them back`);
    await p.click('#settings'); await p.click('#ownDayTimes'); await p.waitForTimeout(80); ok(await p.evaluate(() => ownTimes(appData).join()) === '60,0,0,0,0,180,0', `${T}: the switch starts at the same suggestion`);
    await p.click('#settingsCancel'); await p.waitForTimeout(80);
    // 0 minutes, Extra Large, before the month is over
    await p.evaluate(() => commitChange('x', d => { d.tasks[0].minutes = 0; d.settings.textSize = 'extra'; d.doneLog = d.doneLog.filter(l => l.date > '2027-01-02'); })); await openHoursIn();
    ok((await p.textContent('.hours-body')).includes('1 task you do has 0 minutes') && (await p.textContent('[data-hours-wait]')).includes('on January 31') && !(await p.locator('.hours-idea').count()), `${T}: says a task has 0 minutes, and when the suggestion comes (${await p.textContent('[data-hours-wait]')})`);
    ok(await p.evaluate(() => { const b = document.querySelector('.hours-body'); return b.scrollWidth <= b.clientWidth; }), `${T}: fits in Extra Large`); await p.screenshot({ path: `${shots}/${T}-hours-extra-360.png` });
    await p.click('[data-hours-minutes]'); await p.waitForTimeout(100); ok(await p.locator('.form-dialog').count() === 2 && await p.locator('[data-set-time]').count() > 0, `${T}: Set minutes opens How long tasks take`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
