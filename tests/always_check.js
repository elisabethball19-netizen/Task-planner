/* Logic checks for 'Just this once' / 'Always' in the Reschedule window (S210, 2026-12-28). Plain functions first, then both
   pages at 360px. Run from the repo root: node tests/always_check.js */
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
const LONG = 'Weekend reset of the whole upstairs, including the homeschool room and the big bookshelf';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  { // ---------- plain functions. Week Mon Dec 14 - Sun Dec 20, today Mon Dec 14
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const out = {}, W = '2026-12-14', T = (name, f = {}) => makeTask({ name, minutes: 20, lastDone: '2026-12-01', ...f });
      const mk = (tasks, today = W) => { const d = { ...emptyData(), tasks }; ensureWeek(d, today); return d; };
      const open = (d, t) => d.week.entries.filter(e => e.taskId === t.id && !e.done && !e.skipped).map(e => addDays(d.week.weekStart, e.day).slice(5)).sort().join();
      const weeks = (d, t, ...on) => on.map(x => { ensureWeek(d, x); d.week.entries.forEach(e => { if (e.taskId === t.id && !e.skipped && !e.done) { e.doneLogId = markDone(d, t.id, e.partId, false, addDays(d.week.weekStart, e.day), e.late, e.forDate); e.done = true; } }); return d.week.entries.filter(e => e.taskId === t.id && !e.skipped).map(e => addDays(d.week.weekStart, e.day).slice(5)).sort().join(); }).join('/');
      const go = (d, t, from, to, today = W) => { const e = d.week.entries.find(x => x.taskId === t.id && !x.done && !x.skipped && addDays(d.week.weekStart, x.day) === from), was = turnDate(t, e, from), rule = alwaysRule(d, t, was, to), parts = d.week.entries.filter(x => x.taskId === t.id && x.day === e.day).map(x => x.partId || null), ids = d.week.entries.filter(x => x.taskId === t.id && x.day === e.day).map(x => x.id);
        if (from !== to) ids.forEach(id => rescheduleEntry(d, id, to, today)); rescheduleAlways(d, t.id, rule, was, parts, to, today); return rule.text; };
      { const t = T('One', { kind: 'pinned', days: [0], pinnedDay: 0 }), d = mk([t]); const x = go(d, t, W, '2026-12-15'); const now = open(d, t); d.week = replanWeek(d, d.week, W); out.one = `${x}|${t.days}|${t.pinnedDay}|${now}|${open(d, t)}|${weeks(d, t, W, '2026-12-21', '2026-12-28')}`; }
      { const t = T('Two', { kind: 'pinned', days: [0, 3] }), d = mk([t]); out.clash = alwaysRule(d, t, W, '2026-12-17').error; const x = go(d, t, W, '2026-12-16'); out.two = `${x}|${open(d, t)}|${weeks(d, t, W, '2026-12-21')}`; }
      { const t = T('Later', { kind: 'pinned', days: [0] }), d = mk([t]); go(d, t, W, '2026-12-23'); out.later = `${open(d, t)}|${laterDate(d, t)}|${weeks(d, t, '2026-12-21', '2026-12-28')}`; }
      { const t = T('Missed', { kind: 'pinned', days: [0] }), d = mk([t]); ensureWeek(d, '2026-12-16'); const a = open(d, t); go(d, t, '2026-12-16', '2026-12-18', '2026-12-16'); out.missed = `${a}|${t.days}|${open(d, t)}|${weeks(d, t, '2026-12-18', '2026-12-21')}`; }
      { const t = T('Already moved', { kind: 'pinned', days: [0] }), d = mk([t]); rescheduleEntry(d, d.week.entries[0].id, '2026-12-16', W); go(d, t, '2026-12-16', '2026-12-16'); out.moved = `${t.days}|${open(d, t)}|${weeks(d, t, W, '2026-12-21')}`; }
      { const t = T('Every other week', { kind: 'interval', every: 2, unit: 'week', startDate: W }), d = mk([t]); const x = go(d, t, W, '2026-12-16'); out.biweek = `${x}|${t.startDate}|${open(d, t)}|${weeks(d, t, W, '2026-12-21', '2026-12-28')}`; }
      { const t = T('Every 3 days', { kind: 'interval', every: 3, unit: 'day', startDate: W }), d = mk([t]); const a = open(d, t); go(d, t, '2026-12-17', '2026-12-18'); out.days3 = `${a}|${open(d, t)}|${weeks(d, t, W, '2026-12-21')}`; }
      { const t = T('Bill', { kind: 'interval', every: 1, unit: 'month', startDate: '2026-10-17', lastDone: '2026-11-17' }), d = mk([t]); const x = go(d, t, '2026-12-17', '2026-12-20'); out.bill = `${x}|${open(d, t)}|${intervalDates(t, '2027-01-01', '2027-02-28')}`; t.until = '2026-12-31'; out.until = alwaysRule(d, t, '2026-12-20', '2027-01-02').error; }
      { const t = T('Club', { kind: 'interval', every: 1, unit: 'month', startDate: '2026-10-01', monthWeeks: { weekday: 3, weeks: [3, 4] }, lastDone: '2026-11-26' }), d = mk([t]); const x = go(d, t, '2026-12-17', '2026-12-18'); out.club = `${x}|${open(d, t)}|${intervalDates(t, '2026-12-19', '2027-01-31')}`; }
      { const t = T('Last', { kind: 'interval', every: 1, unit: 'month', startDate: '2026-10-01', monthWeeks: { weekday: 0, weeks: [5] } }), rule = alwaysRule(mk([t]), t, '2026-12-28', '2026-12-25'); out.last = `${JSON.stringify(rule.set.monthWeeks)}|${rule.text}`; }
      { const t = T('Rough', { every: 1, unit: 'week' }), d = mk([t]), from = addDays(W, d.week.entries[0].day), x = go(d, t, from, '2026-12-18'); out.rough = `${x}|${t.days}|${open(d, t)}|${weeks(d, t, W, '2026-12-21', '2026-12-28')}`; }
      { const m = T('Sweep'), f = T('Mop', { link: { taskId: m.id, roughly: false, days: 0 } }), d = mk([m, f]), n = t => alwaysRule(d, t, W, W); out.none = [T('o', { repeats: false }), T('d', { kind: 'always' }), T('f', { every: 3, unit: 'day' }), f].map(n).join(); }
      { const t = T('Steps', { kind: 'pinned', days: [0], parts: [{ name: 'a', lastDone: '2026-12-07' }, { name: 'b', lastDone: '2026-12-07' }] }), d = mk([t]), ids = t.parts.map(p => p.id); out.whole = [movesWhole(t, d.week.entries, [ids[0]], 0), movesWhole(t, d.week.entries, ids, 0)].join(); go(d, t, W, '2026-12-16'); out.steps = `${open(d, t)}|${weeks(d, t, W, '2026-12-21')}`; }
      { const m = T('Lead', { kind: 'pinned', days: [0] }), f = T('Follow', { link: { taskId: m.id, roughly: false, days: 1 } }), d = mk([m, f]); go(d, m, W, '2026-12-16'); const now = open(d, f); out.link = `${now}|${open(d, m)}`; weeks(d, m, W); weeks(d, f, W); ensureWeek(d, '2026-12-21'); out.link += `|${open(d, m)}|${open(d, f)}`; }
      return out;
    });
    const eq = (k, want, msg) => ok(r[k] === want, `${msg} (${r[k]})`);
    eq('one', 'every Tuesday|1|1|12-15|12-15|12-15/12-22/12-29', 'one set day: from now on Tuesdays, once this week, also after Re-plan');
    eq('two', 'every Wed, Thu|12-16,12-17|12-16,12-17/12-23,12-24', 'two set days: only the moved one changes'); eq('clash', 'It’s already on Thursdays. Pick another day.', 'a day it already has is refused');
    eq('later', '|2026-12-23|12-23/12-30', 'to a day next week: there once, then every week'); eq('missed', '12-16|4|12-18|12-18/12-25', 'a missed one waiting on today');
    eq('moved', '2|12-16|12-16/12-23', 'one already moved, then Always on the day it shows'); eq('biweek', 'every 2 weeks on Wednesday, starting Dec 16|2026-12-16|12-16|12-16//12-30', 'every 2 weeks counts from the new date');
    eq('days3', '12-14,12-17,12-20|12-14,12-18|12-14,12-18/12-21,12-24,12-27', 'every 3 days: the earlier one stays, later ones follow');
    eq('bill', 'every month on the 20th, starting Dec 20|12-20|2027-01-20,2027-02-20', 'monthly by date'); eq('until', 'The task ends before that day. Pick an earlier one, or Just this once.', 'past its end date is refused');
    eq('club', 'every month on the third and fourth Friday, starting Dec 18|12-18|2026-12-25,2027-01-15,2027-01-22', 'monthly by weekday keeps both weeks'); eq('last', '{"weekday":4,"weeks":[5]}|every month on the last Friday, starting Dec 25', 'the last one stays the last');
    eq('rough', 'about every week, on a Friday|4|12-18|12-18/12-25/01-01', 'About every: only on that weekday'); eq('none', ',,,', 'no Always for one-time, daily, every few days, or a task that follows another');
    eq('whole', 'false,true', 'steps: only when all of them move'); eq('steps', '12-16,12-16|12-16,12-16/12-23,12-23', 'steps move together for good'); eq('link', '12-17|12-16|12-23|12-24', 'a linked task goes along, now and later');
    await p.close();
  }
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), wait = (n = 130) => p.waitForTimeout(n);
    const errors = []; p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(new Date('2026-12-28T10:00:00')); await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    await p.evaluate(n => commitChange('x', d => { d.tasks = [makeTask({ id: 'w', name: n, minutes: 30, kind: 'pinned', days: [0], pinnedDay: 0, parts: [{ name: 'Beds' }, { name: 'Bins' }] }), makeTask({ id: 'm', name: 'Water plants', minutes: 5, kind: 'interval', every: 2, unit: 'month', startDate: '2026-12-28', monthWeeks: { weekday: 0, weeks: [5] } })]; d.week = makeWeekPlan(d, '2026-12-28'); }), LONG);
    const top = () => p.locator('.form-dialog').last(), row = t => top().locator('.choice-option', { hasText: t === 'Tuesday' ? /Tuesday, \w/ : t }), save = async () => { await top().locator('[data-dialog-act=save]').click(); await wait(); }, says = () => top().locator('.always-text').textContent(), box = () => top().locator('.form-dialog-panel').boundingBox().then(b => `${b.y},${b.height}`);
    const days = id => p.evaluate(i => findTask(i).days?.join(), id), steps = () => p.evaluate(() => undoStack.length);
    await p.click('#bottomNav [data-view=week]');
    const open = async id => { await p.evaluate(i => entriesMove(appData.week.entries.filter(e => e.taskId === i && !e.skipped && !e.done).map(e => e.id)), id); await wait(); };
    await open('w'); ok((await top().locator('[data-always]').allTextContents()).join('|') === 'Just this once|Always' && await top().locator('[data-always=""]').getAttribute('aria-pressed') === 'true' && await top().locator('[data-dialog-act=save]').count() === 1, `${T}: the choice is there, starts on Just this once, with a check at the bottom`);
    const size = await box(); await p.screenshot({ path: `${shots}/${T}-always-1.png` });
    await row('Tuesday').click(); await top().locator('[data-always="1"]').click(); await wait(); ok(await says() === 'From now on: every Tuesday.' && await top().locator('input:checked').getAttribute('value') === '2026-12-29' && await box() === size, `${T}: Always says what will happen; the pick and the window stay put`); await p.screenshot({ path: `${shots}/${T}-always-2.png` });
    ok(await top().evaluate(el => { const b = el.querySelector('.form-dialog-panel').getBoundingClientRect(), f = el.querySelector('.form-dialog-body'); return b.top >= 0 && b.bottom <= innerHeight && f.scrollHeight <= f.clientHeight + 1; }), `${T}: the whole window fits at 360 x 760`);
    const n = await steps(); await p.goBack(); await wait(); ok(await days('w') === '0' && await steps() === n, `${T}: Back changes nothing`);
    await open('w'); await row('Tuesday').click(); await save(); ok(await days('w') === '0' && await steps() === n + 1 && await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'w').every(e => e.day === 1)), `${T}: Just this once moves only this one`); await p.click('#undo'); await wait();
    await open('w'); await row('Tuesday').click(); await top().locator('[data-always="1"]').click(); await save();
    ok(await days('w') === '1' && await steps() === n + 1 && await p.locator('.undo-toast').count() === 0 && await p.locator('.day-card[data-day="1"]', { hasText: 'Weekend reset' }).count() === 1 && await p.locator('.day-card[data-day="0"]', { hasText: 'Weekend reset' }).count() === 0, `${T}: Always moves it and changes its day, one step, no message`); await p.screenshot({ path: `${shots}/${T}-always-3.png` });
    await p.click('#undo'); await wait(); ok(await days('w') === '0' && await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'w').every(e => e.day === 0)), `${T}: Undo puts back both the day and the task`); await p.click('#redo'); await wait();
    await p.reload(); await wait(); ok(await days('w') === '1' && await p.evaluate(() => previewNextWeek(appData, todayString()).entries.filter(e => e.taskId === 'w').map(e => e.day).join()) === '1,1', `${T}: saved; next week is on Tuesday too`);
    await p.evaluate(() => { commitChange('back', d => { const t = d.tasks.find(x => x.id === 'w'); t.days = [0]; d.week = makeWeekPlan(d, '2026-12-28'); }); }); await wait();
    await p.evaluate(() => entryMove(appData.week.entries.find(e => e.taskId === 'w').id)); await wait(); ok(await top().locator('[data-always]').count() === 0, `${T}: one step of several has no Always`); await p.goBack(); await wait();
    await open('m'); await top().locator('[data-always="1"]').click(); await top().locator('[data-pick-date]').click(); await wait(); await p.click('[data-cal=next]'); await p.click('[data-date="2027-01-27"]'); await save();
    ok(await says() === 'From now on: every 2 months on the last Wednesday, starting Jan 27, 2027.' || (await says()).startsWith('From now on: every 2 months on the last Wednesday, starting Jan 27'), `${T}: a picked date comes back with Always still on (${await says()})`); await p.screenshot({ path: `${shots}/${T}-always-4.png` }); await p.goBack(); await wait();
    // Next week and the Tasks page
    await p.evaluate(() => { const w = previewNextWeek(appData, todayString()), e = w.entries.filter(x => x.taskId === 'w'); previewsMove('w', e.map(x => x.partId), addDays(w.weekStart, e[0].day)); }); await wait();
    await row('Friday, Jan 1').click(); await top().locator('[data-always="1"]').click(); await save(); ok(await days('w') === '4' && await p.evaluate(() => comingTurns(appData, findTask('w'), todayString()).map(t => t.date).join()) === '2026-12-28,2027-01-01', `${T}: from Next week: this week's own day stays, then Fridays (${await p.evaluate(() => comingTurns(appData, findTask('w'), todayString()).map(t => t.date).join())})`); await p.click('#undo'); await wait();
    await p.evaluate(() => scheduleTask('m')); await wait(); await row('Wednesday').click(); await top().locator('[data-always="1"]').click(); await save(); ok(await p.evaluate(() => JSON.stringify(findTask('m').monthWeeks) + findTask('m').startDate) === '{"weekday":2,"weeks":[5]}2026-12-30', `${T}: from the Tasks page too`);
    const k = await steps(); await p.evaluate(() => scheduleTask('m')); await wait(); await top().locator('[data-always="1"]').click(); await save(); ok(await steps() === k, `${T}: Always on the day it already has changes nothing`);
    ok(!errors.length, `${T}: no errors (${errors.join()})`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
