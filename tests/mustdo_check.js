/* 'Must get done' on Roughly tasks (S135): always gets a spot in a full week, on a picked light day; a missed one moves to
   the next day and into the new week once; days off, trips, Not this week, links, steps, the switch, Undo. Fixed clock.
   Run from the repo root: node tests/mustdo_check.js */
const { chromium } = require('playwright');
const { pickSched } = require('./task_form.js');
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
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/test.html`);
    const r = await p.evaluate(() => {
      const MON = '2026-12-14', out = {};
      const T = (id, f) => makeTask({ id, name: id, minutes: 10, lastDone: '2026-12-09', ...f });
      const logs = f => T('logs', { mustDo: true, ...f });
      const full = Array.from({ length: 8 }, (_, i) => T('old' + i, { minutes: 60, lastDone: '2026-10-01' }));
      const doc = (tasks, f = {}) => ({ ...emptyData(), tasks, ...f });
      const on = (d, id = 'logs') => (d.entries || d.week.entries).filter(e => e.taskId === id && !e.skipped).map(e => e.day + (e.done ? 'x' : '')).sort().join();
      const trip = (date, endDate) => touch({ id: 'trip', kind: 'trip', name: 'Trip', date, endDate, repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {} });
      out.without = on(makeWeekPlan(doc([...full, logs({ mustDo: false })]), MON));
      out.full = on(makeWeekPlan(doc([...full, logs()]), MON)).length;
      out.busy = on(makeWeekPlan(doc([...full, logs()]), MON, 'busy')).length;
      out.picked = on(makeWeekPlan(doc([...full, logs({ days: [1, 2, 3, 4] })]), MON));
      out.light = on(makeWeekPlan(doc([T('heavy', { kind: 'pinned', days: [0, 1, 2, 3, 5, 6], minutes: 60 }), logs()]), MON));
      out.fresh2w = on(makeWeekPlan(doc([logs({ every: 2, lastDone: '2026-12-13' })]), MON));
      out.due2w = on(makeWeekPlan(doc([...full, logs({ every: 2, lastDone: '2026-12-04' })]), MON)).length;
      const off = { settings: { dayKinds: { weekly: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, 'off'])), dates: {} } } };
      out.off = on(makeWeekPlan(doc([logs({ days: [2] })], off), MON));
      out.offOne = on(makeWeekPlan(doc([logs({ days: [2, 3] })], { settings: { dayKinds: { weekly: { 2: 'off' }, dates: {} } } }), MON));
      // S137 trips: Set days, Exact date and must-do tasks as on any day, plain Roughly never; with 'Don’t schedule during trips' none of them.
      const kinds = [logs({ days: [1] }), T('set', { kind: 'pinned', days: [1], pinnedDay: 1 }), T('date', { kind: 'interval', startDate: '2026-12-16' }), T('plain', {}), T('often', { every: 2, unit: 'day' })];
      const away = (from, to, skipTrips) => { const d = doc(kinds.map(k => ({ ...k, noTrips: skipTrips })), { events: [trip(from, to)] }), w = makeWeekPlan(d, MON); return kinds.map(k => on(w, k.id)).join('|'); };
      out.trip = away('2026-12-14', '2026-12-20'); out.tripSkip = away('2026-12-14', '2026-12-20', true); out.tripPart = away('2026-12-14', '2026-12-18');
      // S146: a plain Roughly task with the switch turned off by hand is planned on a trip like at home, also when a trip is added later.
      const allow = doc([T('plain', { noTrips: false, days: [1, 2] }), T('often', { every: 2, unit: 'day', noTrips: false }), T('home', { days: [1, 2] })], { events: [trip('2026-12-14', '2026-12-20')] }); allow.week = makeWeekPlan(allow, MON);
      out.allow = [on(allow, 'plain') !== '', on(allow, 'often').split(',').length > 1, on(allow, 'home')].join();
      const later = doc([T('plain', { noTrips: false, days: [1] })]); later.week = makeWeekPlan(later, MON); later.events.push(trip('2026-12-14', '2026-12-16')); easeBusyDays(later, MON); out.allow += '|' + on(later, 'plain');
      later.tasks[0].noTrips = undefined; clearKeptOff(later, later.tasks[0], MON); out.allow += '|' + on(later, 'plain');
      const c = doc([T('set', { kind: 'pinned', days: [1], pinnedDay: 1 })], { events: [trip('2026-12-14', '2026-12-22')] }); c.week = makeWeekPlan(c, MON);
      out.carry = ['2026-12-16', '2026-12-20', '2026-12-21', '2026-12-22'].map(x => { ensureWeek(c, x); return on(c, 'set'); }).join('|');
      c.week.entries.forEach(e => { e.skipped = true; }); c.week = replanWeek(c, c.week, '2026-12-22'); out.dismissed = on(c, 'set'); ensureWeek(c, '2026-12-28'); out.next = on(c, 'set');
      // The app stayed closed from one week into the next: a missed set day waits on today once; one done meanwhile doesn't.
      const z = doc([T('set', { kind: 'pinned', days: [0, 1], pinnedDay: 0, lastDone: '2026-12-15' })]); z.week = makeWeekPlan(z, MON); z.week.entries.forEach(e => { e.done = true; });
      const z2 = JSON.parse(JSON.stringify(z)); z2.tasks[0].lastDone = '2026-12-22'; ensureWeek(z, '2026-12-23'); ensureWeek(z2, '2026-12-23'); out.closed = on(z, 'set') + '|' + on(z2, 'set');
      z.week = replanWeek(z, z.week, '2026-12-23'); out.closed += '|' + on(z, 'set');
      // The switches changed on a task: off the trip's (or company's) days, and back again. A must-do one finds another day.
      const G2 = (t, kind) => { const g = doc([t], { events: [{ ...trip('2026-12-14', '2026-12-17'), kind }] }), k = kind === 'trip' ? 'noTrips' : 'noCompany'; g.week = makeWeekPlan(g, MON); g.week.entries.forEach(e => { if (t.kind === 'turn') e.day = 1; }); const flip = v => { g.tasks[0][k] = v; if (t.kind === 'turn') { clearKeptOff(g, g.tasks[0], MON); } else placeSetDates(g, g.tasks[0], MON); return on(g, t.id); }; return [on(g, t.id), flip(true), flip(false)].join('/'); };
      out.toggle = ['trip', 'company'].map(k => [G2(T('set', { kind: 'pinned', days: [1], pinnedDay: 1 }), k), G2(T('date', { kind: 'interval', startDate: '2026-12-16' }), k), G2(logs(), k)].join(' ')).join('|');
      const pl = doc([T('plain', { noCompany: true, days: [1, 2] }), logs({ noCompany: true, days: [1, 5] })], { events: [{ ...trip('2026-12-14', '2026-12-17'), kind: 'company' }] }); out.company = on(makeWeekPlan(pl, MON), 'plain') + '|' + on(makeWeekPlan(pl, MON));
      out.steps = makeWeekPlan(doc([...full, logs({ minutes: 20, parts: [{ name: 'a' }, { name: 'b' }] })]), MON).entries.filter(e => e.taskId === 'logs').length;
      out.often = on(makeWeekPlan(doc([...full, logs({ every: 3, unit: 'day' })]), MON));
      // Missed Friday (Tue to Fri picked): Saturday, Sunday, then the new week has it once, today.
      const m = doc([logs({ days: [1, 2, 3, 4] })]); m.week = makeWeekPlan(m, MON); m.week.entries[0].day = 4;
      ensureWeek(m, '2026-12-19'); out.sat = on(m); m.week = replanWeek(m, m.week, '2026-12-19'); out.satReplan = on(m);
      ensureWeek(m, '2026-12-20'); out.sun = on(m); ensureWeek(m, '2026-12-21'); out.newWeek = on(m);
      m.week = replanWeek(m, m.week, '2026-12-21'); out.newReplan = on(m); ensureWeek(m, '2026-12-22'); out.newTue = on(m);
      // A plain Roughly one stays where it was.
      const q = doc([logs({ mustDo: false, lastDone: '2026-12-01' })]); q.week = makeWeekPlan(q, MON); ensureWeek(q, '2026-12-16'); out.plain = on(q);
      // Every week gets one, whenever last week's was done.
      const y = doc([...full, logs()]); let missed = 0;
      for (let w = 0; w < 12; w++) { const start = addDays(MON, w * 7); ensureWeek(y, start); const e = y.week.entries.find(x => x.taskId === 'logs'); if (!e) { missed++; continue; } const at = addDays(start, w % 2 ? 6 : 0); e.day = w % 2 ? 6 : 0; e.done = true; y.tasks.find(t => t.id === 'logs').lastDone = at; }
      out.missed = missed;
      // Not this week sticks, and the next week has it.
      const s = doc([logs()]); s.week = makeWeekPlan(s, MON); s.week.entries[0].skipped = true; s.week = replanWeek(s, s.week, MON); out.skip = on(s); ensureWeek(s, '2026-12-21'); out.afterSkip = on(s).length;
      // Added trip: moves off it.
      const v = doc([logs()]); v.tasks[0].noTrips = true; v.week = makeWeekPlan(v, MON); v.events.push(trip('2026-12-14', '2026-12-16')); easeBusyDays(v, MON); out.newTrip = on(v);
      // Strict link: with its main task, or a day of its own when that isn't on this week.
      const sweep = T('sweep', { kind: 'pinned', days: [2], pinnedDay: 2 }), mop = logs({ link: { taskId: 'sweep', roughly: false, days: 0, before: false } });
      out.link = on(makeWeekPlan(doc([sweep, mop]), MON)); out.linkAlone = on(makeWeekPlan(doc([{ ...sweep, paused: true }, mop]), MON)).length;
      // S136 links and picked days: main task on Friday / Wednesday, Tue to Fri (or as given) picked.
      const L = (main, days, link, f = {}) => { const d = doc([T('sweep', { kind: 'pinned', days: [main], pinnedDay: main }), T('logs', { days, link: { taskId: 'sweep', roughly: false, days: 1, before: false, ...link }, ...f })]); return on(makeWeekPlan(d, MON)); };
      out.links = [L(4, [1, 2, 3, 4], {}), L(2, [1, 4, 5], {}), L(2, [0, 6], { before: true }), L(2, [4, 5], { days: 0 }), L(2, [4], { days: 3 }), L(2, [2], {}), L(4, [1, 2, 3, 4], { roughly: true, days: 0 }), L(4, [6], { roughly: true, days: 1 }), L(4, [0], { roughly: true, days: 1 })].join('|');
      // Its main task is skipped, or moved past the week's end: it stays; one without the switch goes along.
      const G = f => { const d = doc([sweep, { ...mop, ...f }]); d.week = makeWeekPlan(d, MON); skipLinked(d, d.week.entries.find(e => e.taskId === 'sweep').id); return on(d); };
      out.mainSkipped = [G({}), G({ mustDo: false })].join('|');
      return out;
    });
    ok(r.mainSkipped === '2|', `main task marked Not this week: a must-do one stays, any other goes along (${r.mainSkipped})`);
    ok(r.links === '5|4|0|4|4|3|' + r.links.split('|').slice(6).join('|') && ['2', '3', '4'].includes(r.links.split('|')[6]) && r.links.endsWith('|6|0'), `linked tasks keep to their picked days on the same side of the main task, or the linked day when there is none (${r.links})`);
    ok(r.without === '' && r.full === 1 && r.busy === 1, `full week: left out without the switch, planned with it, also in a Busy week (${r.without}|${r.full}|${r.busy})`);
    ok(['1', '2', '3', '4'].includes(r.picked) && r.light === '4', `on a picked day, the lightest one (${r.picked}, ${r.light})`);
    ok(r.fresh2w === '' && r.due2w === 1, `every 2 weeks: only when it's due, then always (${r.fresh2w}|${r.due2w})`);
    ok(r.off === '2' && r.offOne === '3', `a day off only when no other picked day is left (${r.off}, ${r.offOne})`);
    ok(r.trip === '1|1|2||' && r.tripSkip === '||||', `a week away: must-do, set day and exact date on their days, Roughly not at all; none with the switch on (${r.trip}, ${r.tripSkip})`);
    ok(/^1\|1\|2\|[56]\|[56]/.test(r.tripPart), `part of the week away: Roughly tasks go on the days at home (${r.tripPart})`);
    ok(r.carry === '2|6|0,1|1', `a missed set day carries over through the trip and the new week, and becomes one with the next turn on its day (${r.carry})`);
    ok(r.dismissed === '' && r.next === '1', `Not this week drops only that one: gone after Re-plan, the next comes on its day (${r.dismissed}|${r.next})`);
    ok(r.closed === '2||2', `app closed over a set day: it waits on today once, not when it was done (${r.closed})`);
    ok(/^1\/\/1 2\/\/2 1\/[456]\/[456]\|1\/\/1 2\/\/2 1\/[456]\/[456]$/.test(r.toggle), `the switches take a set day or exact date off trip or company days and put it back; a must-do one goes on another day (${r.toggle})`);
    ok(r.company === '|5', `with company: a Roughly task with the switch stays off those days (${r.company})`);
    ok(r.steps === 2 && r.often === '0,3,6', `each step gets a spot; every 3 days comes every third day (${r.steps}, ${r.often})`);
    ok(r.allow === 'true,true,|1|', `S146: Roughly with the trip switch off is planned on a trip and stays when one is added; on again, it leaves (${r.allow})`);
    ok(r.sat === '5' && r.satReplan === '5' && r.sun === '6', `missed on Friday: Saturday, also after Re-plan, then Sunday (${r.sat}, ${r.satReplan}, ${r.sun})`);
    ok(r.newWeek === '0' && r.newReplan === '0' && r.newTue === '1', `into the new week once, moving on each day (${r.newWeek}, ${r.newReplan}, ${r.newTue})`);
    ok(r.plain !== '2', `without the switch a missed one stays on its day (${r.plain})`);
    ok(r.missed === 0, '12 full weeks in a row, done early or late: every week has one');
    ok(r.skip === '' && r.afterSkip === 1, 'Not this week sticks through Re-plan; the next week has it again');
    ok(['3', '4', '5', '6'].includes(r.newTrip), `a trip added later moves it to a day at home (${r.newTrip})`);
    ok(r.link === '2' && r.linkAlone === 1, `linked: with its main task, or on its own when that isn't planned (${r.link}, ${r.linkAlone})`);
  }
  for (const [file, width] of [['index.html', 360], ['test.html', 412]]) {
    const errors = []; const p = await (await browser.newContext({ viewport: { width, height: 760 }, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/${file}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; for (let i = 0; i < 8; i++) d.tasks.push(makeTask({ id: 'o' + i, name: 'Old job ' + i, minutes: 60, lastDone: '2026-10-01' })); }); refreshWeek(); openQuickAdd({}); });
    const full = p.locator('[data-field=full-week]').last(), pickFull = async v => { await full.click(); await p.waitForTimeout(250); await p.locator(`.form-dialog input[name=choice][value="${v}"]`).last().click(); await p.waitForTimeout(300); };
    const box = { isVisible: () => full.isVisible(), isChecked: async () => await full.getAttribute('data-value') === 'must', click: async () => pickFull(await full.getAttribute('data-value') === 'must' ? '' : 'must'), scrollIntoViewIfNeeded: () => full.scrollIntoViewIfNeeded() }, name = 'Learning logs for the homeschool binder and the state report', text = () => p.locator('[data-sched-note]:not([hidden])>[data-sched-summary]').last().textContent();
    await p.locator('[data-field=name]').last().fill(name); await p.locator('[data-field=repeat]').last().click(); await p.waitForTimeout(400);
    ok(await box.isVisible() && !(await box.isChecked()) && /^About /.test(await text()), `${file}: Quick add > Repeats shows the switch, off at first`);
    const lines = async () => { await p.locator('[data-field=full-week]').last().click(); await p.waitForTimeout(300); const t = (await p.locator('.form-dialog').last().locator('.choice-option small').allInnerTexts()).join('|'); await p.screenshot({ path: '/tmp/task-planner-shots/fullweek-choices.png' }); await p.goBack(); await p.waitForTimeout(300); return t; };
    const every = p.locator('[data-field=every]').last(), was = await every.inputValue(), l1 = await lines(); await every.fill('3'); const l3 = await lines(); await every.fill(was);
    ok(l1 === 'It’s always scheduled the week it’s due|If it doesn’t fit this week, it’s scheduled next week|May skip a whole week before it’s rescheduled' && l3.endsWith('|May skip 3 whole weeks before it’s rescheduled'), `${file}: S269, S273 a line under each choice, the last with the time she picked (${l1} / ${l3})`);
    await box.click(); ok(await box.isChecked(), `${file}: Must get done is picked`);
    await box.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/mustdo-add-${width}.png` });
    await pickSched(p, 'days'); ok(!(await box.isVisible()), `${file}: hidden for Set days`);
    await pickSched(p, 'turn'); ok(await box.isChecked(), `${file}: kept when back on Roughly`);
    await p.locator('.form-dialog-panel button[aria-label^=Save]:visible').last().click(); await p.waitForTimeout(400);
    const st = () => p.evaluate(n => { const t = appData.tasks.find(x => x.name === n); return t ? [!!t.mustDo, appData.week.entries.filter(e => e.taskId === t.id).length].join() : 'none'; }, name);
    ok(await st() === 'true,1', `${file}: saved, and on this week right away (${await st()})`);
    await p.evaluate(() => undoChange()); ok(await st() === 'none', `${file}: Undo takes it back`); await p.evaluate(() => redoChange()); ok(await st() === 'true,1', `${file}: Redo`);
    await p.evaluate(() => { localStorage.removeItem('x'); loadData(); }); ok(await st() === 'true,1', `${file}: still there after a reload`);
    await p.evaluate(n => { setTaskListView({}); showView('tasks'); openTaskDialog(appData.tasks.find(x => x.name === n)); }, name); await p.waitForTimeout(300);
    ok(await box.isChecked(), `${file}: Edit task shows it on`); await p.screenshot({ path: `${shots}/mustdo-edit-${width}.png` });
    await box.click(); await p.goBack(); await p.waitForTimeout(300); ok(await st() === 'true,1', `${file}: Back cancels`);
    ok(await p.evaluate(n => taskSummary(appData.tasks.find(x => x.name === n)).includes('Must do'), name), `${file}: named on the task's line`);
    const row = k => p.locator(`[data-field=${k}]`).last(), task = () => p.evaluate(n => { const t = appData.tasks.find(x => x.name === n); return [t.kind, !!t.mustDo, !!t.noTrips, !!t.noCompany].join(); }, name), save = async () => { await p.locator('.form-dialog-panel button[aria-label^=Save]:visible').last().click(); await p.waitForTimeout(400); };
    const edit = async () => { await p.evaluate(n => openTaskDialog(appData.tasks.find(x => x.name === n)), name); await p.waitForTimeout(300); };
    await edit(); ok(await row('noTrips').isVisible() && await row('noCompany').isVisible() && !(await row('noTrips').isChecked()) && !(await row('noCompany').isChecked()), `${file}: both switches at the bottom, off`);
    await box.click(); ok(await row('noTrips').isVisible() && await row('noTrips').isChecked() && await row('noCompany').isVisible(), `${file}: S146: Roughly without Must get done has it too, on to start`);
    await row('noTrips').scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await p.screenshot({ path: `${shots}/roughly-trips-${width}.png` });
    await box.click(); ok(!(await row('noTrips').isChecked()), `${file}: Must get done turns it off`); await box.click(); ok(await row('noTrips').isChecked(), `${file}: and back on without it`);
    await row('noTrips').click(); await box.click(); await box.click(); ok(!(await row('noTrips').isChecked()), `${file}: set by hand, it stays`);
    await save(); const raw = () => p.evaluate(n => String(appData.tasks.find(x => x.name === n).noTrips), name); ok(await raw() === 'false', `${file}: saved as off (${await raw()})`);
    await p.evaluate(() => loadData()); await edit(); ok(!(await row('noTrips').isChecked()), `${file}: still off when opened again`); await row('noTrips').click(); await save(); ok(await raw() === 'undefined', `${file}: on again is the default (${await raw()})`); await edit();
    await pickSched(p, 'days'); await row('noTrips').click(); await row('noCompany').click(); await row('noCompany').scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/keepoff-${width}.png` });
    await save(); ok(await task() === 'pinned,false,true,true', `${file}: saved for Set days (${await task()})`);
    await edit(); await pickSched(p, 'turn'); await save(); ok(await task() === 'turn,false,true,true', `${file}: back to Roughly keeps both (${await task()})`);
    await p.evaluate(() => { undoChange(); }); ok(await task() === 'pinned,false,true,true', `${file}: Undo`);
    // S144: an Every day task on a trip day: on Today, off with its own switch; the company one is there too since S176.
    await edit(); await pickSched(p, 'days'); for (let i = 0; i < 7; i++) { const b = p.locator('.form-dialog').last().locator(`[data-set-day="${i}"]`); if (await b.getAttribute('aria-pressed') === 'false') await b.click(); }
    ok(await row('noTrips').isVisible() && await row('noCompany').isVisible(), `${file}: every day: both switches (S176)`); if (await row('noCompany').isChecked()) await row('noCompany').click();
    if (await row('noTrips').isChecked()) await row('noTrips').click(); await row('noTrips').scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await p.screenshot({ path: `${shots}/daily-keepoff-${width}.png` }); await save();
    await p.evaluate(() => { commitChange('trip', d => { d.events.push(touch({ id: 'tr', kind: 'trip', name: 'Lake Tahoe', date: '2026-12-15', endDate: '2026-12-17', repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {} })); }); showView('today'); }); await p.waitForTimeout(300);
    const shown = () => p.locator('#main, main').first().innerText().then(t => t.includes(name));
    ok(await task() === 'always,false,false,false' && await shown(), `${file}: a daily task shows on Today on a trip day (${await task()})`); await p.screenshot({ path: `${shots}/daily-trip-${width}.png` });
    await edit(); await row('noTrips').click(); await save(); ok(await task() === 'always,false,true,false' && !(await shown()), `${file}: with Don’t schedule during trips it doesn't (${await task()})`);
    await p.evaluate(() => { undoChange(); renderView(); }); ok(await shown(), `${file}: Undo shows it again`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !errors.length, `${file}: no sideways scroll, no errors ${errors}`);
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
