/* Logic checks for O24, her own time for each day (Settings > This Week): the switch, the rows and their picker, X, check,
   Undo and backups; the plan keeps each day within its time (Busy / Light days and weeks, busy plans, company, trips,
   done tasks, dated tasks, long tasks, linked tasks), random weeks, and nothing changes while it is off.
   Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/daytimes_check.js */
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
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00'));
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]'); await p.click('#bottomNav [data-view=week]');
    const times = () => p.evaluate(() => appData.settings.dayTimes), plan = () => p.evaluate(() => JSON.stringify(appData.week.entries.map(e => [e.taskId, e.partId, e.day])));
    const open = async () => { if (!(await p.isVisible('#settingsPanel'))) await p.click('#settings'); if (!(await p.locator('[data-settings-group=week]').evaluate(d => d.open))) await p.click('[data-settings-group=week] > summary'); };
    const pick = async (day, text) => { await p.click(`.day-time-row [data-weekday="${day}"]`); await p.locator('.form-dialog .choice-option', { hasText: new RegExp(`^${text}$`) }).click(); await p.waitForTimeout(100); };
    const before = await plan(); await open();
    ok(!(await p.isChecked('#ownDayTimes')) && !(await p.locator('.day-time-row .field-picker').count()) && await p.locator('.day-time-row [name=firstWeekday]').count() === 7 && (await p.textContent('#dayTimesSlot')).includes('You usually finish2 hours'), `${T}: off at first (the days and their circles, no times), and says what the app goes by`);
    await p.screenshot({ path: `${shots}/${T}-daytimes-off-360.png` });
    await p.click('#ownDayTimes'); await p.waitForTimeout(100);
    ok((await times()).on && (await times()).minutes.join() === '30,30,30,30,30,15,15' && await p.locator('.day-time-row .field-picker').count() === 7 && !(await p.locator('#dayTimesSlot .task-day-pill').count()), `${T}: turning it on starts at times that keep up`);
    await pick(5, '1½ hours'); await pick(2, 'No tasks'); await pick(0, '1 hour');
    ok((await times()).minutes.join() === '60,30,0,30,30,90,15' && (await p.textContent('.week-number')) === 'Your times4¼ hours', `${T}: each day's time is picked and the week adds up (${await p.textContent('.week-number')})`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: nothing pokes out at 360px`);
    await p.locator('#dayTimesSlot').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-daytimes-on-360.png`, fullPage: true });
    ok(await p.evaluate(() => !appData.week.entries.some(e => e.day === 2 && !e.skipped && !FIXED_KINDS.includes(entryTask(appData, e).kind) && !e.linkedTo)), `${T}: the days left are planned again, with nothing on a No tasks day`);
    await p.click('#settingsCancel'); await p.waitForTimeout(150);
    ok(!(await times())?.on && await plan() === before, `${T}: the X takes it all back, the plan too`);
    await open(); await p.click('#ownDayTimes'); await pick(0, '2 hours'); await p.click('#settingsDone'); await p.waitForTimeout(150);
    ok((await times()).minutes[0] === 120, `${T}: the check keeps it`);
    await p.click('#undo'); await p.waitForTimeout(80); ok((await times()).minutes[0] === 30, `${T}: Undo takes back one day`); await p.click('#redo'); await p.waitForTimeout(80);
    await open(); await p.click('#ownDayTimes'); await p.waitForTimeout(80); ok(!(await times()).on && (await times()).minutes[0] === 120, `${T}: off goes back to learning`);
    await p.click('#ownDayTimes'); await p.waitForTimeout(80); ok((await times()).on && (await times()).minutes[0] === 120, `${T}: on again remembers the times`);
    await p.click('.day-time-row [data-weekday="3"]'); await p.locator('.form-dialog .choice-option', { hasText: '30 minutes' }).click(); await p.waitForTimeout(120); const same = !(await p.locator('.form-dialog').count()) && (await times()).minutes[3] === 30;
    await p.click('.day-time-row [data-weekday="3"]'); const noCheck = !(await p.locator('.form-dialog [data-dialog-act=save]').count()); await p.click('.form-dialog [aria-label=Cancel]'); await p.waitForTimeout(120);
    ok(same && noCheck && (await times()).minutes[3] === 30 && await p.isVisible('#settingsPanel'), `${T}: one tap picks a time (no check); a tap on the same one, or the X, closes without a change`);
    await p.click('.day-time-row [data-weekday="3"]'); await p.goBack(); await p.waitForTimeout(120);
    ok((await times()).minutes[3] === 30 && await p.isVisible('#settingsPanel'), `${T}: Back closes the picker without a change`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.weekStartDay = 6; d.settings.textSize = 'extra'; }); }); await p.waitForTimeout(80);
    ok((await p.locator('.day-time-row').first().textContent()).startsWith('Monday') && await p.isChecked('[name=firstWeekday][value="6"]') && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: rows stay Monday to Sunday with her first day's circle on; Extra Large fits`);
    await p.screenshot({ path: `${shots}/${T}-daytimes-extra-360.png`, fullPage: true });
    // Next week's preview goes by the same times, and says why a day isn't full
    await p.click('#settingsDone'); await p.waitForTimeout(100);
    await p.evaluate(() => { commitChange('x', d => { d.settings = { ...d.settings, textSize: 'normal', weekStartDay: 0, dayTimes: { on: true, minutes: [120, 120, 0, 120, 120, 120, 120] } }; replanFromToday(d); }); });
    ok(await p.locator('[data-time-left]').count() === 1, `${T}: This Week says why days have time left`);
    await p.click('.week-selector [data-week-tab="1"]'); await p.waitForTimeout(150);
    ok(await p.locator('[data-time-left]').count() === 1 && await p.evaluate(() => { const n = previewNextWeek(appData, '2026-12-14'); return n.budget === 720 && !n.entries.some(e => e.day === 2 && entryTask(appData, e).kind === 'turn' && !e.linkedTo); }), `${T}: Next week goes by the set times and says so too`);
    await p.screenshot({ path: `${shots}/${T}-daytimes-next-360.png` });
    await p.evaluate(() => { commitChange('x', d => { d.settings.dayTimes.on = false; }); }); await p.waitForTimeout(80);
    ok(!(await p.locator('[data-time-left]').count()), `${T}: no such note while it is off`);
    await p.evaluate(() => { commitChange("x", d => { d.settings.dayTimes = { on: true, minutes: [120, 15, 15, 15, 15, 15, 15] }; }); });
    // S147: what the week needs, the suggested times, and counting daily tasks
    await p.evaluate(() => { commitChange('x', d => { d.settings.dayTimes = { on: true, minutes: [15, 15, 0, 15, 15, 15, 15] }; }); });
    await open();
    const says = async () => (await p.locator('.week-number').allTextContents()).join('|');
    ok((await says()) === 'Your times1½ hours|Repeating tasks need2½ hours' && (await p.textContent('#suggestDayTimes')).startsWith('Use suggested times ('), `${T}: says how much the repeating tasks need and how far short the times are`);
    await p.click('#suggestDayTimes'); await p.waitForTimeout(80);
    ok((await times()).minutes.join() === '30,30,0,30,30,30,30' && (await says()) === 'Your times3 hours|Repeating tasks need2½ hours' && !(await p.locator('#suggestDayTimes').count()), `${T}: Use suggested times fills the days and keeps the No tasks day`);
    await p.click('#countDaily'); await p.waitForTimeout(80);
    ok((await times()).daily === true && (await says()) === 'Your times3 hours|Repeating tasks need2½ hours|Daily tasks need7 hours' && await p.isVisible('#suggestDayTimes'), `${T}: daily tasks counted: the need grows and the times fall short (${await says()})`);
    await p.click('#suggestDayTimes'); await p.waitForTimeout(80);
    ok(!(await p.locator('#suggestDayTimes').count()) && (await times()).daily === true && (await p.textContent('.week-planned')).endsWith('with daily tasks'), `${T}: suggested times with daily tasks (${(await times()).minutes.join()}; ${await p.textContent('.week-planned')})`);
    // S161: paused, one-time and finished one-time tasks never move a number; whose task it is does, and says so
    const block = () => p.evaluate(() => { const s = document.getElementById('dayTimesSlot'); return s.textContent; }), was = await block();
    await p.evaluate(() => commitChange('x', d => d.tasks.push(makeTask({ id: 'x1', name: 'Paused weekly', repeats: true, minutes: 300, paused: true }), makeTask({ id: 'x2', name: 'Paused daily', repeats: true, kind: 'always', every: 1, unit: 'day', minutes: 90, paused: true }),
      makeTask({ id: 'x3', name: 'Paint', repeats: false, minutes: 400 }), makeTask({ id: 'x4', name: 'Dated', repeats: false, minutes: 200, dueDate: todayString() }), makeTask({ id: 'x5', name: 'Finished', repeats: false, minutes: 200, lastDone: todayString() }), makeTask({ id: 'x6', name: 'Paused one-time', repeats: false, minutes: 200, paused: true })))); await p.waitForTimeout(80);
    ok(await block() === was, `${T}: paused, one-time and finished one-time tasks change nothing here, daily tasks counted`); await p.click('#countDaily'); await p.waitForTimeout(80); const wasOff = await block();
    await p.evaluate(() => commitChange('x', d => { d.tasks = d.tasks.filter(t => !/^x\d$/.test(t.id)); })); await p.waitForTimeout(80); ok(await block() === wasOff && !wasOff.includes('Daily tasks need'), `${T}: nor with daily tasks not counted`);
    ok(wasOff.includes('1 hour a day'), `${T}: daily tasks are given a day and a week`);
    const own = await p.evaluate(() => appData.tasks.filter(t => t.kind === 'always').map(t => t.name)), dinner = own.find(n => n.startsWith('Dinner'));
    await p.evaluate(n => commitChange('x', d => { d.people = [{ id: 'eli', name: 'Elisabeth', changedAt: 1 }]; d.tasks.filter(t => t.name === n || t.name === 'Mop floors').forEach(t => { t.who = 'eli'; }); }), dinner); await p.waitForTimeout(80);
    const low = await block(); await p.locator('.day-time-others').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-daytimes-others-360.png` });
    ok(low.includes('30 minutes a day') && low.includes('Are these yours?') && low.includes(dinner) && low.includes('Mop floors'), `${T}: tasks set to a person are left out, and named`);
    ok((await p.textContent('[data-this-is-me=eli]')).trim() === 'I am Elisabeth', `${T}: the button says I am Elisabeth`); await p.click('[data-this-is-me=eli]'); await p.waitForTimeout(100); ok(await block() === wasOff && await p.evaluate(() => appData.people[0].me === true) && await p.isVisible('.undo-toast'), `${T}: 'I am Elisabeth' counts them again, everywhere`);
    await p.click('#undo'); await p.waitForTimeout(80); ok(await block() === low, `${T}: Undo puts it back`);
    await p.evaluate(() => commitChange('x', d => { d.people.push({ id: 'aus', name: 'Austin', me: true, changedAt: 1 }); })); await p.waitForTimeout(80); ok(!(await p.locator('.day-time-others').count()), `${T}: no such question once someone is marked as you`);
    await p.evaluate(() => commitChange('x', d => { d.people.pop(); })); await p.waitForTimeout(80); await p.click('[data-not-mine=eli]'); await p.waitForTimeout(80); ok(!(await p.locator('.day-time-others').count()) && await p.isVisible('#settingsPanel') && await p.evaluate(() => !appData.people[0].me), `${T}: Not mine puts the question away and changes nothing`);
    await p.evaluate(() => commitChange('x', d => { d.settings.showWho = false; })); await p.waitForTimeout(80); ok(await block() === wasOff, `${T}: with 'Who does it?' hidden in Settings every task counts`);
    await p.evaluate(() => commitChange('x', d => { d.people = []; d.tasks.forEach(t => { delete t.who; }); delete d.settings.showWho; })); await p.click('#countDaily'); await p.waitForTimeout(80);
    await pick(0, '8 hours'); ok(!(await p.locator('#suggestDayTimes').count()), `${T}: more than enough needs no button`);
    await p.click('#countDaily'); await p.waitForTimeout(80); ok(!(await times()).daily, `${T}: and off again`);
    await p.click('#settingsDone'); await p.waitForTimeout(80);
    // The plan itself
    const r = await p.evaluate(() => {
      const out = {}, W = '2026-12-14', mk = (n, more) => Array.from({ length: n }, (_, i) => makeTask({ id: 't' + i, repeats: true, name: 'T' + i, minutes: 10, kind: 'turn', every: 1, unit: 'week', lastDone: '2026-11-01', ...more }));
      const data = (minutes, tasks, more = {}) => ({ ...emptyData(), tasks, ...more, settings: { dayTimes: { on: true, minutes }, ...(more.settings || {}) } });
      const per = (d, w) => [0, 1, 2, 3, 4, 5, 6].map(day => w.entries.filter(e => e.day === day && !e.skipped).reduce((n, e) => n + entryMinutes(d, e), 0)).join();
      const M = [30, 30, 30, 0, 30, 120, 60];
      let d = data(M, mk(60)); out.full = per(d, makeWeekPlan(d, W)); out.busyWeek = per(d, makeWeekPlan(d, W, 'busy')); out.lightWeek = per(d, makeWeekPlan(d, W, 'light')); out.budget = makeWeekPlan(d, W).budget;
      out.midweek = per(d, makeWeekPlan(d, '2026-12-18'));
      d = data(M, mk(60), { settings: { dayKinds: { weekly: { 5: 'busy', 6: 'light' }, dates: { [W]: 'off' } } } }); out.kinds = per(d, makeWeekPlan(d, W));
      d = data(M, mk(60), { events: [{ id: 'e', kind: 'busy', name: 'B', date: '2026-12-19', busy: 60, changedAt: 1 }, { id: 'e2', kind: 'busy', name: 'C', date: '2026-12-14', busy: 'day', changedAt: 1 }] }); out.events = per(d, makeWeekPlan(d, W));
      d = data(M, mk(3)); out.few = per(d, makeWeekPlan(d, W));
      const pinned = mk(1, { id: 'p', kind: 'pinned', days: [3], pinnedDay: 3, minutes: 45 }), pin2 = mk(1, { id: 'p2', kind: 'pinned', days: [0], pinnedDay: 0, minutes: 20, lastDone: '2026-12-10' });
      const due = makeTask({ id: 'due', repeats: false, name: 'Due', minutes: 20, dueDate: '2026-12-15' });
      d = data(M, [...mk(60), ...pinned, ...pin2, due]); out.fixed = per(d, makeWeekPlan(d, W));
      d = data([30, 30, 30, 30, 30, 45, 30], [makeTask({ id: 'long', repeats: true, name: 'L', minutes: 90, kind: 'turn', every: 1, unit: 'week', lastDone: '2026-10-01' }), ...mk(60)]); out.long = per(d, makeWeekPlan(d, W));
      const must = (id, more) => makeTask({ id, repeats: true, name: id, minutes: 40, kind: 'turn', every: 1, unit: 'week', lastDone: '2026-12-07', mustDo: true, ...more });
      d = data([30, 30, 30, 30, 30, 30, 30], [...mk(60), must('m1'), must('m2', { days: [3] }), must('m3', { minutes: 20, days: [1] })]); let w = makeWeekPlan(d, W);
      out.must = ['m1', 'm2', 'm3'].map(id => w.entries.filter(e => e.taskId === id).map(e => e.day).join('+')).join() + '|' + per(d, w);
      d = data([0, 0, 0, 0, 0, 0, 0], [must('m1'), ...mk(5)]); out.mustOff = makeWeekPlan(d, W).entries.map(e => e.taskId).join();
      d = data([10, 10, 0, 10, 10, 10, 10], [...mk(60), ...Array.from({ length: 6 }, (_, i) => makeTask({ id: 'z' + i, repeats: true, name: 'z' + i, minutes: 0, kind: 'turn', every: 1, unit: 'week', lastDone: '2026-12-01' }))]); w = makeWeekPlan(d, W);
      out.zero = w.entries.filter(e => e.taskId[0] === 'z').length + ':' + w.entries.filter(e => e.day === 2).length;
      // Plan together: a bunch fills one day, and what doesn't fit gathers on a second one, even among many other tasks
      const up = { ...makeGroup('Upstairs'), id: 'up', together: true }, bunch = n => Array.from({ length: n }, (_, i) => makeTask({ id: 'u' + i, tags: ['up'], repeats: true, name: 'U' + i, minutes: 10, kind: 'turn', every: 1, unit: 'week', lastDone: '2026-10-25' }));
      const where = x => [0, 1, 2, 3, 4, 5, 6].map(day => x.entries.filter(e => e.day === day && e.taskId[0] === 'u').length).join('');
      d = data([30, 30, 30, 30, 30, 60, 30], [...mk(30), ...bunch(5)], { groups: [up] }); w = makeWeekPlan(d, W); out.together = where(w) + '|' + per(d, w);
      d = data([30, 30, 30, 30, 30, 60, 30], [...mk(30), ...bunch(9)], { groups: [up] }); w = makeWeekPlan(d, W); out.spill = where(w) + '|' + per(d, w);
      d = data([30, 30, 30, 30, 30, 60, 30], [...mk(30).map((t, i) => i < 12 ? { ...t, lastDone: '2026-10-01' } : t), ...bunch(5)], { groups: [up] }); w = makeWeekPlan(d, W); out.after = where(w) + '|' + per(d, w);
      d = data([0, 0, 0, 0, 0, 0, 0], mk(5)); out.none = per(d, makeWeekPlan(d, W));
      d = data(M, mk(1, { every: 2, unit: 'day', lastDone: '2026-12-12' })); out.often = per(d, makeWeekPlan(d, W));
      // Re-plan on Wednesday with Monday's work done and one done today
      d = data(M, mk(60)); d.week = makeWeekPlan(d, W); const done = d.week.entries.filter(e => e.day === 0 || e.day === 2).slice(0, 4); done.forEach(e => Object.assign(e, { done: true, doneDate: addDays(W, e.day) }));
      d.week = replanWeek(d, d.week, '2026-12-16'); out.replan = per(d, d.week);
      // An undone dated task carried into a new week takes its time there
      d = data(M, [...mk(60), makeTask({ id: 'c', repeats: false, name: 'C', minutes: 20, dueDate: '2026-12-10' })]); d.week = { id: 'w', weekStart: '2026-12-07', startDay: 0, budget: 1, nudge: null, entries: [newEntry({ taskId: 'c', day: 3, oneTime: true })], changedAt: 1 };
      ensureWeek(d, W); out.carried = per(d, d.week);
      // Adding a busy day moves only what other days have time for
      d = data([30, 30, 60, 0, 0, 0, 0], mk(6)); d.week = makeWeekPlan(d, W); d.events = [{ id: 'e', kind: 'busy', name: 'B', date: W, busy: 'day', changedAt: 1 }]; easeBusyDays(d, W); out.ease = per(d, d.week);
      d = data([30, 30, 0, 0, 0, 0, 0], mk(6)); d.week = makeWeekPlan(d, W); d.events = [{ id: 'e', kind: 'trip', name: 'T', date: W, endDate: W, changedAt: 1 }]; const wasTrip = isTripDay(d, W); easeBusyDays(d, W); out.trip = wasTrip + ':' + per(d, d.week);
      // Random weeks: the app's own picks never push a day past its time, except a task longer than any day has left beside its set-day tasks
      let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n; out.bad = []; out.odd = 0;
      for (let i = 0; i < 400; i++) {
        const mins = Array.from({ length: 7 }, () => [0, 15, 30, 60, 90][rnd(5)]), tasks = Array.from({ length: 5 + rnd(25) }, (_, k) => makeTask({ id: 'r' + k, repeats: true, name: 'R' + k, minutes: [5, 10, 20, 45, 120][rnd(5)], kind: 'turn', every: 1 + rnd(3), unit: ['day', 'week', 'month'][rnd(3)], lastDone: addDays(W, -1 - rnd(60)), ...(rnd(4) ? {} : { kind: 'pinned', days: [rnd(7)], every: 1, unit: 'week' }) }));
        tasks.forEach(t => { if (t.kind === 'pinned') t.pinnedDay = t.days[0]; });
        const x = data(mins, tasks), w = makeWeekPlan(x, W);
        for (let day = 0; day < 7; day++) {
          const on = w.entries.filter(e => e.day === day), mine = on.filter(e => entryTask(x, e).kind === 'turn'), sum = l => l.reduce((n, e) => n + entryMinutes(x, e), 0);
          if (new Set(on.map(e => e.taskId)).size < on.length) out.bad.push('twice');
          if (!mine.length || sum(on) <= mins[day]) continue;
          if (mins[day] && mine.length >= 1 && mine.some(e => entryMinutes(x, e) > Math.max(...mins.map((m, i) => m ? m - w.entries.filter(z => z.day === i && entryTask(x, z).kind === 'pinned').reduce((n, z) => n + entryMinutes(x, z), 0) : -1e9)))) out.odd++; else out.bad.push([i, day, mins[day], sum(on)].join('/'));
        }
      }
      // S147 what a week needs: rhythm, steps, seasons, set days, and what doesn't count
      const N = (tasks, more = {}) => Math.round(weeklyNeed({ ...emptyData(), tasks, ...more }, '2026-12-14').total);
      const one = more => makeTask({ id: 'n', repeats: true, name: 'n', minutes: 60, kind: 'turn', every: 1, unit: 'week', lastDone: '2026-12-01', ...more });
      out.need = [N([one()]), N([one({ every: 2 })]), N([one({ unit: 'month' })]), N([one({ every: 1, unit: 'year', months: [12, 1] })]), N([one({ months: [6] })]), N([one({ kind: 'pinned', days: [1, 3] })]), N([one({ every: 2, unit: 'day', days: [5] })]),
        N([one({ paused: true })]), N([one({ kind: 'always' })]), N([one({ repeats: false })]), N([one({ who: 'sam' })], { people: [{ id: 'sam', name: 'Sam', changedAt: 1 }] }), N([])].join();
      // Counting daily tasks: they come off their own weekdays, and a day they fill takes nothing else
      const daily = makeTask({ id: 'daily', repeats: true, name: 'D', minutes: 20, kind: 'always', days: [0, 1, 2] });
      d = data([30, 20, 60, 30, 30, 30, 30], [...mk(60), daily]); d.settings.dayTimes.daily = true; out.daily = per(d, makeWeekPlan(d, W)); d.settings.dayTimes.daily = false; out.dailyOff = per(d, makeWeekPlan(d, W));
      // A task whose only day is filled by a set-day task still gets its turn
      d = data([30, 30, 30, 30, 30, 30, 30], [...mk(1, { id: 'pp', kind: 'pinned', days: [1], pinnedDay: 1, minutes: 20 }), ...mk(1, { id: 'only', days: [1], minutes: 25 })]); out.only = makeWeekPlan(d, W).entries.filter(e => e.taskId === 'only').map(e => e.day).join();
      // Months of random weeks at the suggested times: nothing falls behind (with everything done on its day)
      out.behind = 0;
      for (let k = 0; k < 8; k++) {
        const start = '2026-01-05', tasks = Array.from({ length: 12 + rnd(20) }, (_, i) => { const t = makeTask({ id: 'q' + i, repeats: true, name: 'Q' + i, minutes: [5, 10, 20, 30, 60][rnd(5)], kind: rnd(6) ? 'turn' : 'pinned', days: [rnd(7)], every: 1 + rnd(3), unit: ['week', 'month'][rnd(2)], lastDone: addDays(start, -1 - rnd(30)) }); if (t.kind === 'turn' && rnd(5)) t.days = []; return t; });
        const x = { ...emptyData(), tasks }; x.settings.dayTimes = { on: true, minutes: suggestedTimes(x, weeklyNeed(x, start)) };
        for (let week = 0; week < 26; week++) { const ws = addDays(start, 7 * week); x.week = null; for (const e of makeWeekPlan(x, ws).entries) x.tasks.find(t => t.id === e.taskId).lastDone = addDays(ws, e.day); if (week > 10) out.behind = Math.max(out.behind, ...x.tasks.map(t => rankOn(t, t.lastDone, addDays(ws, 6)))); }
      }
      return out;
    });
    const eq = (k, want, msg) => ok(String(r[k]) === String(want), `${T}: ${msg} (${r[k]})`);
    eq('full', '30,30,30,0,30,120,60', 'plenty to do fills each day to its time'); eq('budget', 300, 'the week is the days added up');
    eq('busyWeek', '10,10,10,0,10,70,30', 'Busy week gives each day less'); eq('lightWeek', '40,40,40,0,40,160,80', 'Light week gives each day more');
    eq('midweek', '0,0,0,0,30,120,60', 'a week first planned on Friday fills only the days left');
    eq('kinds', '0,30,30,0,30,60,90', 'Busy, Light and no-tasks days change that day only'); eq('events', '0,30,30,0,30,60,60', 'busy plans come off that day');
    eq('few', r.few, 'a few tasks'); ok(r.few.split(',').reduce((a, b) => a + Number(b), 0) === 30, `${T}: with little to do, days aren't filled up`);
    eq('fixed', '30,30,30,45,30,120,60', 'set-day and dated tasks count toward the day and still go on a day with no time');
    ok(r.long.split(',').filter(x => x === '90').length === 1 && r.long.split(',')[5] === '90', `${T}: a task longer than any day goes on the longest one, by itself (${r.long})`);
    eq('must', r.must, 'Must get done'); ok(/^\d,3,1\|/.test(r.must) && r.must.split('|')[1].split(',').filter(x => x === '40').length === 2 && r.must.split('|')[1].split(',').every(x => x === '40' || x === '30'), `${T}: Must get done tasks always get a day, a picked one too, and the rest make room`);
    eq('mustOff', 'm1', 'a Must get done task is planned even with no time anywhere'); eq('zero', '6:0', 'tasks of 0 minutes are planned on full days, never on a No tasks day');
    eq('together', '0000050|30,30,30,30,30,60,30', 'Plan together keeps a bunch on one day, and the rest fill in around it');
    eq('after', '0000050|30,30,30,30,30,60,30', 'more due tasks leave the bunch its day when there is room elsewhere');
    ok(/^[0-9]{5}6[0-9]\|/.test(r.spill) && r.spill.split('|')[0].replace(/0/g, '').length === 2 && r.spill.endsWith('|30,30,30,30,30,60,30'), `${T}: a bunch bigger than one day's time spills onto one more day (${r.spill})`);
    eq('need', '60,30,14,7,0,120,60,0,0,0,0,0', 'what a week needs: every week, 2 weeks, month, in season, out of season, two set days, one allowed day; paused, daily, one-time and other people are left out');
    eq('daily', '10,0,40,30,30,30,30', 'daily tasks counted come off the days they are on'); eq('dailyOff', '30,20,60,30,30,30,30', 'and not when it is off');
    eq('only', '1', 'a task whose one day is mostly taken by a set-day task is not left out forever'); ok(r.behind < 2.5, `${T}: half a year of random weeks at the suggested times keeps up (worst ${r.behind.toFixed(1)} times its rhythm)`);
    eq('none', '0,0,0,0,0,0,0', 'no time anywhere plans nothing'); ok(r.often.split(',')[3] === '0' && r.often === '10,0,10,0,10,0,10', `${T}: every 2 days skips a day with no time (${r.often})`);
    ok(r.replan.split(',').slice(2).join() === '30,0,30,120,60', `${T}: Re-plan counts what is done today (${r.replan})`); eq('carried', '30,30,30,0,30,120,60', 'a task carried over from last week takes its time today');
    ok(r.ease.startsWith('0,'), `${T}: a new busy day moves its tasks to days with time (${r.ease})`); ok(/^true:0,60/.test(r.trip), `${T}: a trip still clears its day (${r.trip})`);
    ok(!r.bad.length, `${T}: 400 random weeks stay within each day's time (${r.odd} long tasks) ${r.bad.slice(0, 5).join(' ')}`);
    // Backup, unreadable setting
    const b = await p.evaluate(() => { const bad = { ...emptyData(), settings: { dayTimes: { on: true, minutes: [1, 'x'] } } }; return [ownTimes(normalizeData(JSON.parse(JSON.stringify(appData)))).join(), ownTimes(bad), dayLimit(bad, '2026-12-14')]; });
    ok(b[0].startsWith('480,') && b[1] === null && b[2] === Infinity, `${T}: kept in the saved data and backups; a broken setting counts as off`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
