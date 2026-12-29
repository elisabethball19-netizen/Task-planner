/* S194: an appointment lightens its day. Tasks that can wait go to a lighter day this week, else next week; set days, picked days,
   one-time and Must get done tasks stay; Re-plan and a removed link put nothing new on a day it filled. Fixed clock.
   Run from the repo root: node tests/apptroom_check.js */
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
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  for (const T of ['index.html', 'test.html']) {
    const p = await (await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 })).newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    // Her week: it runs Tuesday to Monday, and it is Monday, its last day.
    await p.clock.setFixedTime(new Date('2026-12-28T13:00:00')); await p.goto(`${base}/${T}`);
    const r = await p.evaluate(() => {
      const M = '2026-12-28', out = {}, base = (over = {}) => { const g = makeGroup('Home'), t = (id, f) => makeTask({ id, name: id, tags: [g.id], every: 1, unit: 'month', minutes: 15, ...f });
        const d = { ...emptyData(), groups: [g], tasks: [t('Groceries', { kind: 'pinned', days: [0], pinnedDay: 0, unit: 'week' }), t('Baseboards', { parts: ['Dining', 'Upstairs', 'Bedrooms', 'Living', 'Kitchen'].map((n, i) => ({ id: 'p' + i, name: n, minutes: [5, 15, 10, 5, 5][i], lastDone: null })) }), t('Picked'), t('Must', { mustDo: true, unit: 'week' }), t('Once', { repeats: false }), t('Done')] };
        Object.assign(d.settings, { weekStartDay: 1 }, over); const e = (taskId, f) => newEntry({ taskId, day: 6, ...f });
        d.week = { id: 'w', weekStart: '2026-12-22', startDay: 0, budget: 120, nudge: null, changedAt: 1, entries: [e('Groceries'), ...d.tasks[1].parts.map(x => e('Baseboards', { partId: x.id })), e('Picked', { picked: true }), e('Must'), e('Once', { oneTime: true }), e('Done', { done: true, doneDate: M })] }; return d; };
      const appt = (d, start, end, date = M) => { d.events.push(touch({ id: 'a' + start + date, kind: 'busy', name: 'CT', date, start, end, busy: end ? clockMinutes(end) - clockMinutes(start) : 'day', repeat: 'none', done: {} })); return d; };
      const on = d => d.week.entries.filter(e => e.day === 6 && !e.skipped).map(e => e.taskId + (e.partId || '')).join(), waits = d => d.week.entries.filter(e => e.moveTo).map(e => e.moveTo);
      let d = appt(base(), '15:10', '18:00'); out.n = easeBusyDays(d, M); out.on = on(d); out.waits = waits(d); out.free = d.week.entries.every(e => !e.moveTo || !e.picked);
      const nw = previewNextWeek(d, M); out.next = nw.entries.filter(e => e.taskId === 'Baseboards').length; out.replan = on({ ...d, week: replanWeek(d, d.week, M) });
      const later = JSON.parse(JSON.stringify(d)); ensureWeek(later, '2026-12-29'); out.lands = later.week.entries.filter(e => e.taskId === 'Baseboards' && !e.skipped).length + '/' + new Set(later.week.entries.filter(e => e.taskId === 'Baseboards').map(e => e.partId)).size;
      d = appt(base(), '09:00', '09:30'); d.tasks = d.tasks.filter(t => t.id === 'Baseboards'); out.half = easeBusyDays(d, M) + ':' + d.week.entries.filter(e => entryTask(d, e) && e.day === 6 && !e.skipped).reduce((n, e) => n + entryMinutes(d, e), 0);
      d = appt(base(), '09:00', null); d.events[0].start = null; easeBusyDays(d, M); out.allDay = on(d);
      d = base(); out.none = easeBusyDays(d, M) + ':' + waits(d).length;
      d = appt(base({ dayTimes: { on: true, minutes: [120, 0, 0, 0, 0, 0, 0] } }), '15:10', '18:00'); easeBusyDays(d, M); out.own = on(d) + '|' + waits(d);
      d = appt(base(), '15:10', '18:00'); for (let i = 0; i < 6; i++) appt(d, '09:00', '12:00', addDays('2026-12-29', i)); easeBusyDays(d, M); out.oneFree = [...new Set(waits(d))].join();
      appt(d = appt(base(), '15:10', '18:00'), '09:00', '12:00', '2026-12-29'); for (let i = 1; i < 7; i++) appt(d, '09:00', '12:00', addDays('2026-12-29', i)); out.noFree = easeBusyDays(d, M) + ':' + waits(d).length;
      // A fresh plan and Re-plan on the filled last day pull nothing in; Wednesday still takes them when there are days left.
      d = appt(base(), '15:10', '18:00'); d.week.entries = []; out.pull = on({ ...d, week: replanWeek(d, d.week, M) });
      d = appt(base(), '09:00', '12:00', '2026-12-30'); const w = makeWeekPlan(d, '2026-12-29'); out.wed = w.entries.filter(e => e.day === 1 && e.taskId === 'Baseboards').length + '/' + w.entries.filter(e => e.taskId === 'Baseboards').length;
      d = base(); d.tasks.forEach(t => { delete t.mustDo; }); for (let i = 0; i < 7; i++) appt(d, '09:00', '12:00', addDays('2026-12-29', i)); out.every = makeWeekPlan(d, '2026-12-29').entries.filter(e => e.taskId === 'Baseboards').length;
      // Her steps on Dec 28: a same-day link pulls the steps onto today; removing it lets them go again.
      d = appt(base(), '15:10', '18:00'); d.week.entries = d.week.entries.filter(e => e.taskId !== 'Baseboards'); const g = d.tasks[0];
      saveLinkRows(d, g, [], [{ kind: 'follow', other: 'Baseboards', roughly: false, days: 0, before: false }], M); out.linked = d.week.entries.filter(e => e.taskId === 'Baseboards' && e.day === 6 && !e.skipped).length;
      saveLinkRows(d, g, linkRows(d, g), [], M); out.unlinked = d.week.entries.filter(e => e.taskId === 'Baseboards' && e.day === 6 && !e.skipped).length + ':' + waits(d).length;
      return out;
    });
    const eq = (k, want, msg) => ok(JSON.stringify(r[k]) === JSON.stringify(want), `${T}: ${msg} (${JSON.stringify(r[k])})`), stay = 'Groceries,Picked,Must,Once,Done';
    eq('n', 5, 'a 3-hour appointment on the last day of the week sends the 5 steps on'); eq('on', stay, 'set days, picked, Must get done, one-time and done ones stay'); ok(r.waits.length === 5 && r.waits.every(x => x >= '2026-12-29' && x <= '2027-01-04') && r.free, `${T}: they wait for days next week, not as days she picked (${r.waits})`);
    eq('next', 5, 'Next week shows each once'); eq('lands', '5/5', 'and the new week has each once'); eq('replan', 'Picked,Once,Done,Must,Groceries', 'Re-plan brings nothing back'); eq('half', '1:25', '30 minutes leaves room for about 30 minutes of tasks');
    eq('allDay', stay, 'All day does the same'); eq('none', '0:0', 'no appointment, nothing moves'); eq('own', `${stay}|${Array(5).fill('2027-01-04')}`, 'with her own day times they wait for the one day that has time') ; eq('oneFree', '2027-01-04', 'days next week filled by appointments are passed over'); eq('noFree', '0:0', 'with no day free they stay');
    ok(!/Baseboards/.test(r.pull), `${T}: Re-plan pulls nothing that can wait onto the filled day (${r.pull})`); eq('wed', '0/5', 'a new week keeps them off a filled Wednesday'); ok(r.every > 0, `${T}: a week with an appointment every day still gets tasks (${r.every})`);
    eq('linked', 5, 'a same-day link she makes still counts'); eq('unlinked', '0:5', 'removing it lets the steps go');
    // On screen: saving the appointment, the message, one Undo
    await p.evaluate(() => { commitChange('x', d => { const g = makeGroup('Home'); d.groups.push(g); d.settings.weekStartDay = 1; d.tasks.push(makeTask({ id: 'b', name: 'Wipe baseboards', tags: [g.id], every: 1, unit: 'month', minutes: 40 })); d.week = { id: 'w', weekStart: '2026-12-22', startDay: 0, budget: 120, nudge: null, changedAt: 1, entries: [newEntry({ taskId: 'b', day: 6 })] }; }); openEventDialog(null, '2026-12-28'); }); await p.waitForTimeout(150);
    const top = p.locator('.form-dialog').last(); await top.locator('[data-field=name]').fill('CT scan'); await top.locator('[data-field=start]').fill('15:10'); await top.locator('[data-field=end]').fill('18:00'); await top.locator('[aria-label=Save]').click(); await p.waitForTimeout(250);
    const toast = await p.textContent('.undo-toast'), state = () => p.evaluate(() => { const e = appData.week.entries.find(x => x.taskId === 'b'); return e.day + ':' + e.skipped + ':' + !!e.moveTo + ':' + appData.events.length; });
    ok(toast.includes('1 task moved to next week'), `${T}: the message says where it went (${toast.trim()})`); ok(await state() === '6:true:true:1', `${T}: saved`);
    await p.click('#undo'); ok(await state() === '6:false:false:0', `${T}: one Undo takes back both`); await p.click('#redo'); ok(await state() === '6:true:true:1', `${T}: Redo`);
    await p.click('#bottomNav [data-view=week]'); await p.waitForTimeout(100); await p.screenshot({ path: `${shots}/${T}-apptroom.png` });
    ok(!errors.length, `${T}: no page errors ${errors}`);
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
