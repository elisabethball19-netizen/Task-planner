/* S214 a Set days or Exact date turn that a trip or company takes goes on the first free day after, unless its next turn is within a week
   (`makeUps`, `placeMakeUps` in js/plan.js): planning, trips added or changed, the switch, done, left out, preview, Undo. Fixed clock.
   Run from the repo root: node tests/aftertrip_check.js */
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
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/test.html`);
    const r = await p.evaluate(() => {
      const MON = '2026-12-14', out = {}, T = (id, f) => makeTask({ id, name: id, minutes: 10, lastDone: '2026-11-20', noTrips: true, ...f });
      const ev = (date, endDate, kind = 'trip', id = kind) => touch({ id, kind, name: 'Away', date, endDate, repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {} });
      const month = f => T('m', { kind: 'interval', every: 1, unit: 'month', startDate: '2026-10-16', ...f }), wed = f => T('w', { kind: 'pinned', days: [2], pinnedDay: 2, ...f });
      const doc = (tasks, events = [], f = {}) => ({ ...emptyData(), tasks, events, ...f });
      const on = (w, all) => (w.entries || w.week.entries).filter(e => all || !e.skipped).map(e => `${e.taskId}${e.day}${e.skipped ? 's' : ''}${e.done ? 'x' : ''}${e.afterAway ? '*' : ''}`).sort().join();
      const plan = (tasks, events, day = MON, f) => on(makeWeekPlan(doc(tasks, events, f), day));
      const trip = [ev('2026-12-15', '2026-12-17')];
      // The rule itself.
      out.month = plan([month()], trip); out.stay = plan([month({ noTrips: false })], trip);
      out.week = plan([wed()], trip); out.weekNext = plan([wed()], trip, '2026-12-21');
      out.year = plan([T('y', { kind: 'interval', every: 1, unit: 'year', startDate: '2024-12-16', lastDone: '2025-12-16' })], trip);
      out.company = plan([month({ noTrips: false, noCompany: true })], [ev('2026-12-15', '2026-12-17', 'company')]);
      out.both = plan([month({ noCompany: true })], [...trip, ev('2026-12-18', '2026-12-19', 'company')]);
      // every 9 / 16 days: the next turn 7 or 14 days after the free day.
      out.nine = plan([T('n', { kind: 'interval', every: 9, unit: 'day', startDate: '2026-12-16', lastDone: null })], trip); out.ten = plan([T('n', { kind: 'interval', every: 10, unit: 'day', startDate: '2026-12-16', lastDone: null })], trip);
      // Two turns in one long trip: once. A weekly one whose next day is taken as well.
      out.long = [MON, '2026-12-21', '2026-12-28', '2027-01-04'].map(d => plan([T('n', { kind: 'interval', every: 12, unit: 'day', startDate: '2026-12-08' })], [ev('2026-12-07', '2026-12-22')], d)).join('/');
      out.gap = plan([wed()], [...trip, ev('2026-12-21', '2026-12-26', 'trip', 't2')]);
      // Into the next week, a day without tasks, out of season, steps, done meanwhile, done early.
      const over = [ev('2026-12-15', '2026-12-20')];
      out.over = plan([month()], over) + '/' + plan([month()], over, '2026-12-21') + '/' + plan([month()], over, '2026-12-28');
      out.off = plan([month()], trip, MON, { settings: { ...emptyData().settings, dayKinds: { weekly: {}, dates: { '2026-12-18': 'off' } } } });
      out.season = plan([month({ months: [12] })], [ev('2026-12-15', '2027-01-01')], '2026-12-28');
      out.steps = makeWeekPlan(doc([month({ parts: [{ id: 'a', name: 'A', lastDone: '2026-12-16' }, { id: 'b', name: 'B', lastDone: null }] })], trip), MON).entries.map(e => e.partId + e.day).join();
      out.doneOn = plan([month({ lastDone: '2026-12-16' })], trip); out.early = plan([month({ lastDone: '2026-12-10' })], trip); out.paused = plan([month({ paused: true })], trip);
      // A trip added, extended, shortened, deleted during the week; a line keeps its id, and what is strictly linked goes along.
      const v = doc([month(), T('f', { noTrips: undefined, link: { taskId: 'm', roughly: false, days: 0, before: false } })]); v.week = makeWeekPlan(v, MON); const id = v.week.entries.find(e => e.taskId === 'm').id; out.live = [on(v)];
      v.events = trip; easeBusyDays(v, MON); out.live.push(on(v)); const same = JSON.stringify(v.week.entries); placeMakeUps(v, MON); ensureWeek(v, MON); out.twice = JSON.stringify(v.week.entries) === same;
      v.events = [ev('2026-12-15', '2026-12-18')]; easeBusyDays(v, MON); out.live.push(on(v)); out.sameId = v.week.entries.some(e => e.id === id && e.day === 5);
      v.events = [ev('2026-12-15', '2026-12-20')]; easeBusyDays(v, MON); out.live.push(on(v)); out.next = on(previewNextWeek(v, MON));
      v.events = trip; easeBusyDays(v, MON); out.live.push(on(v)); v.week = replanWeek(v, v.week, MON); out.live.push(on(v));
      v.events = []; bringBackFromTrips(v, MON); placeMakeUps(v, MON); out.live.push(on(v)); v.week = replanWeek(v, v.week, MON); out.live.push(on(v));
      out.live = out.live.join(' '); 
      // Weekly: left out for the trip, back when it goes.
      const w = doc([wed()]); w.week = makeWeekPlan(w, MON); w.events = trip; easeBusyDays(w, MON); out.weekly = on(w, true); w.events = []; bringBackFromTrips(w, MON); placeMakeUps(w, MON); out.weekly += '/' + on(w, true);
      const lf = doc([wed(), T('f', { noTrips: false, link: { taskId: 'w', roughly: false, days: 0, before: false } })]); lf.week = makeWeekPlan(lf, MON); lf.events = trip; easeBusyDays(lf, MON); out.follow = on(lf); ensureWeek(lf, MON); out.follow += '/' + on(lf);
      // The switch on and off.
      const s = doc([month({ noTrips: false })], trip); s.week = makeWeekPlan(s, MON); out.sw = [on(s)]; s.tasks[0].noTrips = true; placeSetDates(s, s.tasks[0], MON); out.sw.push(on(s)); s.tasks[0].noTrips = false; placeSetDates(s, s.tasks[0], MON); out.sw.push(on(s)); out.sw = out.sw.join('/');
      // Done or Not this week on its new day; not done, it carries on. Its next turn still comes, also when it was done late.
      const d = doc([month()], trip); d.week = makeWeekPlan(d, MON); const e = d.week.entries[0]; e.skipped = true; d.week = replanWeek(d, d.week, MON); placeMakeUps(d, MON); out.dismissed = on(d); ensureWeek(d, '2026-12-21'); out.dismissed += '/' + on(d);
      const g = doc([T('m', { kind: 'interval', every: 18, unit: 'day', startDate: '2026-12-16' })], trip); g.week = makeWeekPlan(g, MON); const h = g.week.entries[0]; h.doneLogId = markDone(g, 'm', null, false, '2026-12-20', h.late, h.forDate); h.done = true; h.doneDate = '2026-12-20'; g.week = replanWeek(g, g.week, '2026-12-20'); placeMakeUps(g, '2026-12-20'); out.done = on(g); ensureWeek(g, '2026-12-28'); out.done += '/' + on(g);
      const c = doc([month()], trip); c.week = makeWeekPlan(c, MON); ensureWeek(c, '2026-12-19'); out.carry = on(c); ensureWeek(c, '2026-12-22'); out.carry += '/' + on(c);
      // The app closed over the new day.
      const q = doc([month()], over); q.week = makeWeekPlan(q, '2026-12-07'); ensureWeek(q, '2026-12-23'); out.closed = on(q); ensureWeek(q, '2026-12-23'); q.week = replanWeek(q, q.week, '2026-12-23'); out.closed += '/' + on(q);
      // Next week's preview: ticked, left out or moved there, it doesn't come again.
      const ahead = f => { const x = doc([month()], over); x.week = makeWeekPlan(x, MON); f(x); const seen = on(previewNextWeek(x, MON)); placeMakeUps(x, MON); ensureWeek(x, '2026-12-21'); placeMakeUps(x, '2026-12-21'); x.week = replanWeek(x, x.week, '2026-12-21'); return seen + '>' + on(x); };
      out.ahead = [ahead(() => {}), ahead(x => skipPreview(x, 'm', null, '2026-12-21', MON)), ahead(x => reschedulePreview(x, 'm', null, '2026-12-21', '2026-12-24', MON)), ahead(x => markAhead(x, 'm', null, '2026-12-21', MON))].join(' ');
      const z = doc([month()], trip); z.week = makeWeekPlan(z, MON); rescheduleEntry(z, z.week.entries[0].id, '2026-12-23', MON); out.moved = on(z) + '>' ; ensureWeek(z, '2026-12-21'); out.moved += on(z);
      // Plan ahead and the next date.
      const far = doc([month()], [ev('2027-02-15', '2027-02-17')]); far.week = makeWeekPlan(far, MON); out.cal = taskDatesBetween(far, far.tasks[0], '2027-01-01', '2027-03-31').join();
      const k = doc([month({ lastDone: '2026-12-16' })], [ev('2027-01-15', '2027-01-17')]); k.week = makeWeekPlan(k, MON); out.nextTurn = nextTurn(k, k.tasks[0], MON);
      return out;
    });
    const is = (k, want, msg) => ok(r[k] === want, `${msg} (${r[k]})`);
    is('month', 'm4*', 'monthly, its day on a trip: the first free day after'); is('stay', 'm2', 'without the switch it stays on its day');
    is('week', '', 'weekly: waits for its next turn'); is('weekNext', 'w2', 'which comes on its day'); is('year', 'y4*', 'yearly moves too'); is('company', 'm4*', 'company the same');
    is('both', 'm6*', 'company right after the trip: after both'); is('nine', '', 'next turn 7 days after the free day: waits'); is('ten', 'n4*', 'next turn 8 days after: moves');
    is('long', '/n2*/n4/', 'two turns in one long trip: once, then the next one on its day'); is('gap', 'w4*', 'weekly, with its next day on a trip too: moves');
    is('over', '/m0*/', 'trip over the week end: on the first day of the next week, once'); is('off', 'm5*', 'not on a day without tasks'); is('season', '', 'not in a month it is off');
    is('steps', 'b4', 'only the step that wasn’t done'); is('doneOn', '', 'done during the trip: not again'); is('early', '', 'done early: not again'); is('paused', '', 'paused: nothing');
    is('live', 'f2,m2 f4,m4* f5,m5*  f4,m4* f4,m4* f2,m2 f2,m2', 'trip added, longer, past the week, shorter, Re-plan, deleted, Re-plan: it follows, with its linked task'); ok(r.sameId && r.twice, 'the same line moves, and a second look changes nothing');
    is('next', 'f0,m0*', 'and shows on next week'); is('weekly', 'w2s/w2', 'weekly: left out, back when the trip is deleted'); is('follow', '/', 'its linked task stays left out with it'); is('sw', 'm2/m4*/m2', 'the switch on and off');
    is('dismissed', '/', 'Not this week sticks'); is('done', 'm4x*/m6', 'done late: not again, the next turn still comes'); is('carry', 'm5*/m1*', 'not done: it waits on today'); is('closed', 'm2/m2', 'app closed over its new day: on today, once');
    is('ahead', 'm0*>m0* > m3>m3 >', 'next week: planned; left out; moved; ticked'); is('moved', '>m2*', 'moved by hand to a later week: once, there');
    is('cal', '2027-01-16,2027-02-18,2027-03-16', 'Plan ahead shows it on its new day'); is('nextTurn', '2027-01-18', 'the next date on the Tasks page');
  }
  for (const [file, width] of [['index.html', 360], ['test.html', 412]]) {
    const errors = []; const p = await (await browser.newContext({ viewport: { width, height: 760 }, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${file}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.tasks.push(makeTask({ id: 'm', name: 'Change the filters in the furnace and the kitchen hood', kind: 'interval', every: 1, unit: 'month', startDate: '2026-10-16', lastDone: '2026-11-16', noTrips: true })); }); refreshWeek(); showView('week'); });
    const at = () => p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'm' && !e.skipped).map(e => e.day).join());
    ok(await at() === '2', `${file}: on its day at first`);
    await p.evaluate(() => { commitChange('Trip', d => { d.events.push(touch({ id: 'tr', kind: 'trip', name: 'Lake', date: '2026-12-15', endDate: '2026-12-17', repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {} })); easeBusyDays(d, todayString()); }); renderView(); });
    ok(await at() === '4', `${file}: a trip added: Friday`); await p.screenshot({ path: `${shots}/aftertrip-week-${width}.png`, fullPage: true });
    await p.evaluate(() => undoChange()); ok(await at() === '2', `${file}: Undo`); await p.evaluate(() => redoChange()); ok(await at() === '4', `${file}: Redo`);
    await p.evaluate(() => { loadData(); refreshWeek(); }); ok(await at() === '4', `${file}: after a reload`);
    await p.evaluate(() => { showView('tasks'); openKeepOffList(); }); await p.waitForTimeout(400);
    for (const [k, w] of [['noCompany', 'company'], ['noTrips', 'trips']]) { await p.locator(`[data-off-tab=${k}]`).click(); await p.waitForTimeout(300); ok(/set days or dates go on the first free day after/.test(await p.locator('.form-dialog').last().innerText()), `${file}: the note on ${w} says it`); await p.screenshot({ path: `${shots}/aftertrip-note-${w}-${width}.png` }); }
    ok(!errors.length, `${file}: no errors ${errors}`);
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
