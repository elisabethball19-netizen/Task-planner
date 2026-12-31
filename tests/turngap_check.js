// S328 (her note 2026-12-30 9:43 PM): a flexible (About every) task is done less often, never more often. When one turn moves, or is done on another day, the turns
// the app planned after it keep the full time: they move later or wait for next week, in the same Undo. Set days, exact dates and the day she picked last stay (S330).
require('./no_holidays');
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
let failures = 0; const eq = (name, got, want) => { const good = JSON.stringify(got) === JSON.stringify(want); console.log(`${good ? 'PASS' : 'FAIL'} ${name}${good ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); if (!good) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const p = await (await browser.newContext({ serviceWorkers: 'block' })).newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-30T21:43:00')); await p.goto(`http://localhost:${server.address().port}/${page}`);   // a Wednesday
    const r = await p.evaluate(() => {
      const MON = '2026-12-28', NOW = '2026-12-30', out = {}, day = d => addDays(MON, d);
      const T = (id, f) => makeTask({ id, name: id, minutes: 10, kind: 'turn', every: 1, unit: 'week', lastDone: '2026-12-27', ...f }), plants = f => T('plants', { every: 3, unit: 'day', ...f });
      // The week as it was, by hand: [task, day, more]. today: Wednesday.
      const set = (tasks, lines, f = {}) => { appData = { ...emptyData(), settings: { setupDone: true }, tasks, ...f }; appData.week = { ...makeWeekPlan({ ...appData, tasks: [] }, MON), entries: lines.map(([id, d, x]) => newEntry({ taskId: id, day: d, ...x })) }; undoStack = []; redoStack = []; };
      const on = (id = 'plants') => appData.week.entries.filter(e => e.taskId === id && !e.skipped).map(e => e.day + (e.done ? 'x' : '')).sort().join(), next = (id = 'plants') => previewNextWeek(appData, NOW).entries.filter(e => e.taskId === id && !e.skipped).map(e => addDays('2027-01-04', e.day)).sort().join();
      const line = (d, id = 'plants') => appData.week.entries.find(e => e.taskId === id && e.day === d && !e.skipped).id;
      const move = (d, to, id = 'plants') => commitChange('Reschedule', x => rescheduleEntry(x, line(d, id), day(to), NOW));
      const tick = (d, id = 'plants') => commitChange('Done', x => { const e = findEntry(x, line(d, id)); e.doneLogId = markDone(x, id, null, false, NOW); e.done = true; e.doneDate = NOW; });
      // Her week: swapped to Friday, Saturday's goes (its time is up on Monday the 4th), in one Undo.
      const bills = T('bills', { minutes: 10, lastDone: '2026-12-20' });
      set([plants(), bills], [['plants', 2], ['plants', 5], ['bills', 4]]); const plain = JSON.stringify(appData.week.entries);
      commitChange('Swap days', x => { rescheduleEntry(x, line(2), day(4), NOW); rescheduleEntry(x, line(4, 'bills'), day(2), NOW); }); out.swap = [on(), on('bills'), next(), undoStack.length];
      undoChange(); out.undo = [on(), JSON.stringify(appData.week.entries) === plain]; redoChange(); out.redo = on();
      // Swap day: Sunday has a turn of it too, and its tasks can still be picked; that turn makes room (S331). A set-day task keeps its other day.
      set([plants(), bills, T('fix', { kind: 'pinned', days: [3, 6], pinnedDay: 3 })], [['plants', 3], ['fix', 3], ['plants', 6], ['bills', 6], ['fix', 6]]);
      const sw = id => swapDays(appData, [line(3, id)], NOW).find(x => x.day === 6), off = x => [x.twin, x.lines.filter(l => !l.off).map(l => l.taskId + (l.double ? '+' : '')).join()];
      out.canSwap = [off(sw('plants')), off(sw('fix'))]; commitChange('Swap days', x => swapLines(x, [line(3)], [line(6, 'bills')], 6, NOW)); out.swapped = [on(), on('bills')]; undoChange(); out.swapUndo = on();
      // Left as it was by the version before: opening the app puts it right.
      set([plants(), bills], [['plants', 4, { picked: true }], ['plants', 5]]); refreshWeek(); out.opened = on();
      // Both planned by the app, as in her picture of Thursday and Saturday.
      set([plants()], [['plants', 3], ['plants', 5]]); refreshWeek(); out.both = on();
      // Saturday put there by hand (or by Later this week) before Thursday was: what she did last counts, and Undo brings it back.
      set([plants()], [['plants', 2], ['plants', 5, { picked: true, pickedAt: 1 }]]); move(2, 3); out.last = on(); undoChange(); out.lastUndo = on();
      set([plants()], [['plants', 3, { picked: true, pickedAt: 1 }], ['plants', 6]]); move(6, 5); out.meant = on();
      // S334: a swap onto a day that has the task already makes the two one: set days, both ways, the twin itself picked, steps, done there already; a re-plan brings neither back.
      const fix = f => T('fix', { kind: 'pinned', days: [3, 6], pinnedDay: 3, ...f }), swap = (from, to, id, ...others) => commitChange('Swap days', x => swapLines(x, [line(from, id)], others.map(o => line(to, o)), to, NOW));
      const two = () => set([fix(), bills], [['fix', 3], ['fix', 6], ['bills', 6]]), replan = () => { commitChange('Re-plan', x => { x.week = replanWeek(x, x.week, NOW); }); return on('fix'); };
      out.merge = []; two(); const before = JSON.stringify(appData.week.entries); swap(3, 6, 'fix'); out.merge.push(on('fix'), replan()); undoChange(); undoChange(); out.merge.push(JSON.stringify(appData.week.entries) === before);
      two(); swap(3, 6, 'fix', 'fix'); out.merge.push(on('fix')); two(); swap(6, 3, 'fix'); out.merge.push(on('fix'), replan());
      set([fix(), bills], [['fix', 3], ['fix', 6], ['bills', 6]]); swap(6, 3, 'bills', 'fix'); out.merge.push(on('fix'), on('bills'));
      set([fix({ days: [2, 6], pinnedDay: 2 })], [['fix', 2], ['fix', 6]]); tick(2, 'fix'); swap(6, 2, 'fix'); out.merge.push(on('fix'), replan());
      set([fix({ parts: [{ id: 'a', name: 'a', minutes: 5 }, { id: 'b', name: 'b', minutes: 5 }] })], [['fix', 3, { partId: 'a' }], ['fix', 3, { partId: 'b' }], ['fix', 6, { partId: 'b' }]]);
      commitChange('Swap days', x => swapLines(x, x.week.entries.filter(e => e.day === 3).map(e => e.id), [], 6, NOW)); out.merge.push(on('fix'), appData.week.entries.map(e => e.partId).sort().join());
      // On Next week the same: its two set days become one, also once that week has started; the twin itself picked too.
      for (const others of [[], [{ taskId: 'fix', parts: [null] }], [{ taskId: 'bills', parts: [null] }]]) { set([fix(), T('bills', { kind: 'pinned', days: [3, 6], pinnedDay: 3 })], [['fix', 3], ['fix', 6]]); commitChange('Swap days', x => swapNext(x, 'fix', [null], '2027-01-07', others, '2027-01-10', NOW)); const w = clone(appData); ensureWeek(w, '2027-01-04'); out.merge.push(next('fix').slice(5) + '/' + w.week.entries.filter(e => e.taskId === 'fix' && !e.skipped && !e.carried).map(e => e.day) + (others[0]?.taskId === 'bills' ? ' ' + next('bills').slice(5) : '')); }
      // S333 (her words 2026-12-31 8:12 AM): every 4 days becomes every 8, last done the 27th. The lines: planned by the app, or a day she picked.
      const less = (lines, f = { every: 8 }, from = { every: 4 }) => { set([plants(from)], lines.map(([d, x]) => ['plants', d, x])); commitChange('Edit task', x => { const i = x.tasks.findIndex(t => t.id === 'plants'), old = x.tasks[i]; x.tasks[i] = touch({ ...clone(old), ...f }); followTaskEdit(x, old, x.tasks[i]); }); return on(); };
      const hand = { picked: true, pickedAt: 1 };
      out.less = [less([[3], [5]]), less([[3, hand], [5]]), less([[3], [5, hand]]), less([[3, hand], [5, hand]])]; undoChange(); out.less.push(on()); redoChange(); out.less.push(on(), next());
      out.month = [less([[3, hand]], { every: 1, unit: 'month' }), less([[6, hand]], { every: 1, unit: 'week' }), less([[3, hand]], { every: 1, unit: 'week' }), less([[5, hand]], { every: 5 })];
      commitChange('Edit task', x => { const i = x.tasks.findIndex(t => t.id === 'plants'), old = x.tasks[i]; x.tasks[i] = touch({ ...clone(old), every: 4 }); followTaskEdit(x, old, x.tasks[i]); }); out.month.push(on());
      out.newer = [less([[3, hand]], { every: 8 }, { every: 4, lastDone: null }), less([[2, hand], [5, hand]], { every: 8 }, { every: 4, lastDone: null }), less([[3, hand], [5]], { every: 3 })];
      less([[3], [5]]); commitChange('Schedule', x => scheduleTurn(x, 'plants', day(4), NOW, [null])); out.newer.push(on());   // a day picked after the change stays
      // Her week as v385 left it: changed already, on Thursday (picked) and Monday the 4th or none; put right on opening. A week that starts on Tuesday.
      out.phone = [];
      for (const extra of [[], [6]]) for (const touched of [false, true]) {
        const t = plants({ every: 8 }); t.changedAt = touched ? 5 : 100; set([t], []); appData.settings.weekStartDay = 1; appData.week = { ...appData.week, weekStart: '2026-12-29', entries: [2, ...extra].map(d => ({ ...newEntry({ taskId: 'plants', day: d, picked: true }), changedAt: 50 })) }; delete appData.week.turnsKept;
        refreshWeek(); out.phone.push(appData.week.weekStart.slice(8) + ':' + on());
      }
      // Room later in the week: it moves along, and goes back when the first one goes back.
      set([plants()], [['plants', 2], ['plants', 5]]); move(2, 3); out.along = on(); move(3, 2); out.back = on();
      // Moved to an earlier day: the next one isn't pulled forward.
      set([plants({ lastDone: '2026-12-24' })], [['plants', 3], ['plants', 6]]); move(3, 2); out.earlier = on();
      // Tuesday's done a day late, and not done after all; done early.
      set([plants({ lastDone: '2026-12-25' })], [['plants', 1], ['plants', 4]]); tick(1); out.late = on(); entryNotDone(appData.week.entries.find(e => e.done).id); out.notDone = on();
      set([plants({ every: 2 })], [['plants', 3], ['plants', 5]]); tick(3); out.early2 = on();
      set([plants({ every: 4 })], [['plants', 4]]); commitChange('Done today', x => markDone(x, 'plants', null, false, NOW)); out.doneOnTasks = [on(), next()];
      // Set days, exact dates and strictly linked tasks stay.
      for (const [k, f] of Object.entries({ pinned: { kind: 'pinned', days: [2, 4], pinnedDay: 2 }, exact: { kind: 'interval', every: 2, unit: 'day', startDate: NOW } })) { set([T('fix', f)], [['fix', 2], ['fix', 4]]); move(2, 3, 'fix'); out[k] = on('fix'); }
      // What is linked to the later turn goes along with it.
      set([plants(), T('wipe', { link: { taskId: 'plants', roughly: false, days: 0, before: false } })], [['plants', 2], ['plants', 5, { id: 'lead' }], ['wipe', 5, { linkedTo: 'lead' }]]); move(2, 3); out.linked = [on(), on('wipe')];
      // Her own times: a day without room is passed over.
      set([plants()], [['plants', 2], ['plants', 5]], { settings: { setupDone: true, dayTimes: { on: true, minutes: [60, 60, 60, 60, 60, 60, 0], daily: false } } }); move(2, 3); out.full = on();
      // To next week: this week's Sunday one, right before it, gives way.
      set([plants()], [['plants', 3], ['plants', 6]]); commitChange('Reschedule', x => rescheduleEntry(x, line(3), day(7), NOW)); out.toNext = [on(), next()];
      // Swapped on Next week: the ones after it there keep the full time too, and still do when that week starts.
      set([plants()], [['plants', 2], ['plants', 5]]); const nw = next(); commitChange('Reschedule', x => reschedulePreview(x, 'plants', null, '2027-01-05', '2027-01-07', NOW)); out.nextWeek = [nw, next()]; const x = clone(appData); x.week.entries.forEach(e => { if (!e.skipped) { e.doneLogId = markDone(x, 'plants', null, false, addDays(MON, e.day)); e.done = true; e.doneDate = addDays(MON, e.day); } }); ensureWeek(x, '2027-01-04'); out.starts = x.week.entries.filter(e => !e.skipped).map(e => e.day).sort().join();
      // Planning and Re-plan: never sooner than the full time, for every rhythm and last done date; picked weekdays take the nearest one.
      out.sooner = []; for (const [every, unit] of [[2, 'day'], [3, 'day'], [5, 'day'], [1, 'week'], [10, 'day'], [2, 'week'], [1, 'month']]) for (let ago = 0; ago < 40; ago += 1) for (const own of [0, 1]) for (const mustDo of [false, true]) {
        const last = addDays(MON, -1 - ago), t = T('t', { every, unit, lastDone: last, mustDo }), d = { ...emptyData(), settings: own ? { dayTimes: { on: true, minutes: Array(7).fill(60), daily: false } } : {}, tasks: [t] }; d.week = makeWeekPlan(d, MON);
        for (const w of [d.week, replanWeek(d, clone(d.week), MON), previewNextWeek(d, MON)]) { const days = w.entries.map(e => addDays(w.weekStart, e.day)).sort(); [last, ...days].forEach((x, i, l) => { if (i && daysBetween(l[i - 1], x) < Math.round(rhythmDays(t))) out.sooner.push(`${every}${unit} ${l[i - 1]} ${x}`); }); }
      }
      out.picked = makeWeekPlan({ ...emptyData(), tasks: [plants({ days: [1, 4], lastDone: '2026-12-25' })] }, MON).entries.map(e => e.day).join();
      return out;
    });
    const T = page.replace('.html', '');
    eq(`${T}: swapped to Friday, Saturday's waits for next week, one Undo`, r.swap, ['4', '2', '2027-01-04,2027-01-07,2027-01-10', 1]);
    eq(`${T}: Swap day with a day it is on already`, r.canSwap, [[true, 'plants,bills,fix+'], [true, 'plants+,bills,fix']]); eq(`${T}: that turn makes room`, r.swapped, ['6', '3']); eq(`${T}: Undo of that swap`, r.swapUndo, '3,6');
    eq(`${T}: Undo`, r.undo, ['2,5', true]); eq(`${T}: Redo`, r.redo, '4'); eq(`${T}: a week left like that is put right when the app opens`, r.opened, '4');
    eq(`${T}: Thursday and Saturday, both planned by the app`, r.both, '3,6'); eq(`${T}: Thursday picked after Saturday was`, r.last, '3,6'); eq(`${T}: Undo of that`, r.lastUndo, '2,5'); eq(`${T}: Saturday picked after Thursday stays`, r.meant, '3,5');
    eq(`${T}: swapped onto a day it is on already, they become one`, r.merge, ['6', '6', true, '6', '3', '3', '6', '3', '2x', '2x', '6,6', 'a,b', '01-10/6', '01-10/6', '01-10/6 01-07']);
    eq(`${T}: every 4 days becomes every 8`, r.less, ['', '', '', '', '3,5', '', '2027-01-04']); eq(`${T}: monthly, weekly, every 5, and back`, r.month, ['', '6', '6', '5', '5']); eq(`${T}: never done, shorter, picked after`, r.newer, ['3', '2', '3,6', '4']);
    eq(`${T}: a change made before this version`, r.phone, ['29:6', '29:2', '29:6', '29:6']);
    eq(`${T}: a later turn moves along`, r.along, '3,6'); eq(`${T}: and back`, r.back, '2,5'); eq(`${T}: never pulled forward`, r.earlier, '2,6');
    eq(`${T}: done a day late, the next one moves a day too`, r.late, '1x,5'); eq(`${T}: Not done brings it back`, r.notDone, '1,4'); eq(`${T}: done early, the next is far enough`, r.early2, '3x,5'); eq(`${T}: Done today on Tasks`, r.doneOnTasks, ['6', '2027-01-07']);
    eq(`${T}: set days stay`, r.pinned, '3,4'); eq(`${T}: exact dates stay`, r.exact, '3,4'); eq(`${T}: linked tasks go along`, r.linked, ['3,6', '6']); eq(`${T}: no time that day: next week`, r.full, '3');
    eq(`${T}: moved to next week`, r.toNext, ['', '2027-01-04,2027-01-07,2027-01-10']); eq(`${T}: on Next week`, r.nextWeek, ['2027-01-05,2027-01-08', '2027-01-07,2027-01-10']); eq(`${T}: when that week starts`, r.starts, '3,6');
    eq(`${T}: no plan is ever sooner than the full time`, r.sooner, []); eq(`${T}: picked weekdays`, r.picked, '1,4'); eq(`${T}: no errors`, errors, []);
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} failed` : 'all passed'); process.exit(failures ? 1 : 0);
})();
