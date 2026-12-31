/* S217 About every tasks stay roughly on time: one that waited a week goes before the others and a bit past the time (`hasWaited`,
   `fillWeek`), and This Week lists what is due but found no room (`leftOver`, `leftOverCard`). Fixed clock.
   Run from the repo root: node tests/ontime_check.js */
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
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/test.html`);
    const r = await p.evaluate(() => {
      const MON = '2026-12-14', out = {}, T = (id, f) => makeTask({ id, name: id, minutes: 60, every: 1, unit: 'month', lastDone: '2026-11-15', ...f });
      const own = m => ({ settings: { ...emptyData().settings, dayTimes: { on: true, minutes: Array(7).fill(m) } } });
      const doc = (tasks, f = {}) => ({ ...emptyData(), tasks, ...f }), plan = d => { d.week = makeWeekPlan(d, MON); return d; };
      const on = (d, k) => d.week.entries.filter(e => !e.skipped && e.taskId.startsWith(k)).length, left = d => leftOver(d).map(c => c.key).sort().join();
      const weekly = n => Array.from({ length: n }, (_, i) => T('w' + i, { unit: 'week', lastDone: '2026-12-07', minutes: 20 }));   // due in this week, not before it
      // The yearly one waited a week; the weekly ones are more overdue by share of their turn, but had no week of their own yet.
      for (const [k, f] of [['learned', {}], ['own', own(20)]]) {
        const d = plan(doc([...weekly(9), T('year', { unit: 'year', lastDone: '2025-12-05', minutes: 20 })], f)); out[k] = [on(d, 'year'), on(d, 'w'), leftOver(d).length].join('|');
        out[k + 'Over'] = plannedMinutes(d) <= (k === 'own' ? 140 : 120);
      }
      // Many that waited: half again past the time at most, marked; the rest listed.
      const many = f => plan(doc(Array.from({ length: 9 }, (_, i) => T('m' + i, { lastDone: '2026-11-0' + (i + 1), minutes: 30 })), f));
      const a = many({}), b = many(own(20)); out.many = [on(a, 'm'), pastTime(a).length, leftOver(a).length].join('|'); out.manyOwn = [on(b, 'm'), pastTime(b).length, leftOver(b).length].join('|');
      // Longer than the whole week's time: gets its turn once it waited, not before.
      out.long = [on(plan(doc([T('x', { minutes: 300 })])), 'x'), on(plan(doc([T('x', { minutes: 300, lastDone: '2026-10-01' })])), 'x')].join('|');
      // S225 everything new, nothing done, more than fits: the monthly one that finds no room is listed only once it has waited a turn.
      const f = plan(doc([T('mo', { lastDone: null, every: 1, unit: 'month', minutes: 60 }), ...Array.from({ length: 12 }, (_, i) => T('w' + i, { lastDone: null, minutes: 45, unit: 'week' }))])); const shown = [], firstWeek = on(f, 'mo') ? 'monthly first' : 'weekly first';
      for (let w = 0; w < 6; w++) { if (w) { f.week.entries = []; ensureWeek(f, addDays(MON, w * 7)); f.week.entries = f.week.entries.filter(e => e.taskId !== 'mo'); f.week.unfit = notPlanned(f, f.week).map(c => c.key); } shown.push(leftOver(f).some(c => c.task.id === 'mo') ? 1 : 0); }
      out.fresh = shown.join(' ') + '|' + firstWeek;
      // Never done: the first week it can wait, then it counts the weeks.
      const n = plan(doc([...Array.from({ length: 4 }, (_, i) => T('o' + i, { lastDone: '2026-10-01', minutes: 45 })), T('new', { lastDone: null, minutes: 60 })])); out.never = [on(n, 'new'), left(n)].join('|');
      n.week.entries.forEach(e => { e.done = true; e.doneDate = MON; e.doneLogId = markDone(n, e.taskId, null, false, MON); }); ensureWeek(n, '2026-12-21'); out.never += '/' + [on(n, 'new'), n.week.waited['new:']].join('|'); n.week.entries = []; ensureWeek(n, '2026-12-28'); out.never += '/' + n.week.waited['new:'];
      // Every 3 days in a full week still comes.
      out.often = on(plan(doc([...Array.from({ length: 3 }, (_, i) => T('d' + i, { lastDone: '2026-11-20', minutes: 40 })), T('often', { every: 3, unit: 'day', lastDone: '2026-12-12', minutes: 10 })])), 'often') > 0;
      // Not listed: on a trip all week, someone else's, not due, paused, strictly linked, added since; steps by themselves.
      const trip = touch({ id: 'trip', kind: 'trip', name: 'Trip', date: MON, endDate: '2026-12-20', repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {} });
      out.trip = left(plan(doc([T('a')], { events: [trip] })));
      const full = [T('big', { minutes: 120, mustDo: true, lastDone: '2026-10-01' })];
      const s = plan(doc([...full, T('due'), T('fresh', { lastDone: '2026-12-10' }), T('off', { paused: true }), T('linked', { link: { taskId: 'fresh', roughly: false, days: 0, before: false } }), T('st', { lastDone: null, parts: [{ id: 'p', name: 'P', lastDone: '2026-11-15' }, { id: 'q', name: 'Q', lastDone: '2026-12-12' }] })]));
      s.tasks.push(T('later')); out.list = left(s);
      // Next week it goes first; Not this week and a later day take it off the list, Re-plan keeps that.
      scheduleTurn(s, 'st', '2026-12-16', MON, ['p']); out.step = s.week.entries.filter(e => e.taskId === 'st').map(e => e.partId + e.day).join() + '|' + left(s);
      s.week = replanWeek(s, s.week, MON); out.replan = left(s); ensureWeek(s, '2026-12-21'); out.next = on(s, 'due');
      const q = plan(doc([...full, T('due')])); scheduleTurn(q, 'due', '2026-12-23', MON, [null]); out.moved = left(q) + '|'; ensureWeek(q, '2026-12-21'); out.moved += q.week.entries.filter(e => e.taskId === 'due').map(e => e.day).join();
      // Can wait (S218): after the others, not listed, and after a whole other turn it goes first like any that waited.
      const cw = (last, f = {}) => plan(doc([...Array.from({ length: 6 }, (_, i) => T('w' + i, { unit: 'week', lastDone: '2026-12-08', minutes: 20 })), T('c', { lastDone: last, minutes: 20, canWait: true, ...f })]));
      const c1 = cw('2026-11-01'), c2 = cw('2026-10-10'), c3 = cw('2026-11-01', { canWait: false }); out.canWait = [on(c1, 'c'), left(c1), on(c2, 'c'), on(c3, 'c')].join('|'); out.room = on(plan(doc([T('c', { lastDone: '2026-11-01', minutes: 20, canWait: true })])), 'c');
      const both = setFullWeek(T('z', { mustDo: true }), 'wait'); out.one = [mustDo(both), canWait(both), fullWeek(setFullWeek(both, 'must')), 'canWait' in both].join();
      out.empty = left(plan(doc([]))) + leftOver(emptyData()).length; return out;
    });
    const is = (k, want, msg) => ok(String(r[k]) === want, `${msg} (${r[k]})`);
    is('learned', '1|5|4', 'one that waited a week goes before the others'); is('own', '1|6|3', 'the same with her own day times'); ok(r.learnedOver && r.ownOver, 'the others never go past the time');
    is('many', '6|2|3', 'many waited: up to half again past the time, the rest listed'); is('manyOwn', '7|7|2', 'the same per day with her own times'); is('long', '0|1', 'longer than the week’s time: once it waited');
    is('never', '0|/1|1/2', 'never done: not on the list its first week, goes the next, and the weeks are counted');
    is('fresh', '0 0 0 0 0 1|weekly first', 'S225 a new list of tasks: a monthly one is listed only after a whole turn of waiting, and the weekly ones go first'); is('often', 'true', 'every 3 days: always comes');
    is('trip', '', 'kept off all week: not listed'); is('list', 'due:,st:p', 'only what is due and unplanned is listed'); is('step', 'p2|due:', 'one step scheduled by itself'); is('replan', 'due:,later:', 'Re-plan looks again'); is('next', '1', 'next week it goes first');
    is('canWait', '0||1|1', 'one that can wait goes last and isn’t listed; after a whole other turn it goes first'); is('room', '1', 'with room it is planned as usual'); is('one', 'false,true,must,false', 'the three choices are one setting');
    is('moved', '|2', 'set for next week: off the list, on that day'); is('empty', '0', 'nothing to list');
  }
  for (const [file, width] of [['index.html', 360], ['test.html', 412]]) {
    const errors = []; const p = await (await browser.newContext({ viewport: { width, height: 760 }, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${file}`);
    await p.evaluate(() => { const names = ['Clean the dishwasher filter and wipe down the door seal', 'Wash the towels', 'Wipe the baseboards', 'Vacuum under the beds', 'Clean the oven', 'Dust the shelves', 'Descale the kettle', 'Wash the shower curtain'];
      commitChange('x', d => { d.settings.setupDone = true; names.forEach((name, i) => d.tasks.push(makeTask({ id: 't' + i, name, minutes: 30, every: 1, unit: 'month', lastDone: '2026-11-0' + (9 - i) }))); }); refreshWeek(); showView('week'); });
    const ids = () => p.evaluate(() => leftOver(appData).map(c => c.key).join()), head = k => p.locator(`.left-over [data-date=${k}]`), row = () => p.locator('.left-over .plan-task[data-line]').first();
    ok(await ids() === 't1:,t0:' && await head('unfit').getAttribute('aria-expanded') === 'false', `${file}: closed at first (${await ids()})`); await p.screenshot({ path: `${shots}/leftover-closed-${width}.png` });
    await head('unfit').click(); await head('past').click(); await row().locator('.plan-task-name').click(); await p.waitForTimeout(200); await p.screenshot({ path: `${shots}/leftover-open-${width}.png` });
    await row().locator('[data-action=move]').click(); await p.waitForTimeout(300); await p.locator('.form-dialog input[value="2026-12-16"]').last().check(); await p.locator('.form-dialog-panel button[aria-label="Save day"]:visible').last().click(); await p.waitForTimeout(400);
    ok(await ids() === 't0:' && await p.evaluate(() => appData.week.entries.some(e => e.taskId === 't1' && e.day === 2)), `${file}: Schedule puts it on Wednesday`);
    await p.evaluate(() => undoChange()); ok(await ids() === 't1:,t0:', `${file}: Undo`);
    await row().locator('.plan-task-name').click(); const wait = async v => { await row().locator('[data-action=skip]').click(); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/leftover-wait-${width}.png` }); await p.locator(`.form-dialog input[value=${v}]`).last().click(); await p.waitForTimeout(300); }, kind = id => p.evaluate(i => fullWeek(findTask(i)), id);
    await wait('always'); ok(await ids() === 't0:' && await kind('t1') === 'wait', `${file}: Let it wait, Always: off the list and remembered`); await p.evaluate(() => undoChange()); ok(await ids() === 't1:,t0:' && await kind('t1') === '', `${file}: one Undo`);
    if (!(await row().locator('[data-action=move]').count())) await row().locator('.plan-task-name').click();
    await row().locator('[data-action=move]').click(); await p.waitForTimeout(300); await p.locator('.form-dialog input[value="2026-12-17"]').last().check(); await p.locator('.form-dialog [data-always="1"]').last().click(); await p.screenshot({ path: `${shots}/leftover-fit-${width}.png` });
    await p.locator('.form-dialog-panel button[aria-label="Save day"]:visible').last().click(); await p.waitForTimeout(400);
    ok(await kind('t1') === 'must' && await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 't1').map(e => e.day).join()) === '3', `${file}: Fit it in, Always: on that day once, and it must get done from now on`); await p.evaluate(() => undoChange()); ok(await ids() === 't1:,t0:' && await kind('t1') === '', `${file}: one Undo`);
    if (!(await row().locator('[data-action=skip]').count())) await row().locator('.plan-task-name').click();
    await wait('once'); ok(await ids() === 't0:' && await kind('t1') === '', `${file}: Let it wait, Just this once: off the list, nothing remembered`);
    await row().locator('.plan-task-name').click(); await row().locator('[data-action=edit-entry]').click(); await p.waitForTimeout(300); await p.locator('.form-dialog [data-field=full-week]').last().scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await p.screenshot({ path: `${shots}/fullweek-edit-${width}.png` }); ok(await p.locator('.form-dialog [data-field=name]').last().inputValue() === await p.evaluate(() => findTask('t0').name), `${file}: Edit task`); await p.goBack(); await p.waitForTimeout(300);
    if (!(await row().locator('[data-action=done]').count())) await row().locator('.plan-task-name').click();
    await row().locator('[data-action=done]').click(); ok(await ids() === '' && await p.evaluate(() => findTask('t0').lastDone === '2026-12-14') && !(await head('unfit').count()), `${file}: Done, and the list goes when it is empty`);
    await p.evaluate(() => undoChange()); ok(await ids() === 't0:', `${file}: Undo of Done`); await p.evaluate(() => { loadData(); refreshWeek(); }); ok(await ids() === 't0:', `${file}: after a reload`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !errors.length, `${file}: no sideways scroll, no errors ${errors}`);
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
