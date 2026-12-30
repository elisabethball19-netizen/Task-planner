/* S220 Someday tasks in spare time: a week with time left gets one or two one-time tasks with no date (`placeSpare`, `settleSpare`,
   entry.spare in js/plan.js; 'If there’s time' on Today and This Week). Fixed clock.
   Run from the repo root: node tests/sparetime_check.js */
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
      const MON = '2026-12-14', WED = '2026-12-16', NEXT = '2026-12-21', out = {};
      const S = (id, f) => makeTask({ id, name: id, minutes: 20, repeats: false, ...f }), T = (id, f) => makeTask({ id, name: id, minutes: 20, lastDone: '2026-12-07', ...f });
      const own = (...m) => ({ settings: { ...emptyData().settings, dayTimes: { on: true, minutes: m.length > 1 ? m : Array(7).fill(m[0]) } } });
      const ev = (kind, date, f) => touch({ id: newId(), kind, name: kind, date, endDate: kind === 'busy' ? null : date, repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {}, ...f });
      // A new week starting on Monday, after a week that was already planned.
      const start = (tasks, f = {}, on = MON) => { const d = { ...emptyData(), tasks, ...f }; d.week = { ...makeWeekPlan({ ...d, tasks: [] }, addDays(on, -7)), nudge: null }; ensureWeek(d, on); return d; };
      const sp = d => d.week.entries.filter(e => e.spare && !e.skipped).map(e => e.taskId + e.day + (e.done ? 'x' : '')).join(), minutes = d => [0, 1, 2, 3, 4, 5, 6].map(x => spareLoad(d, d.week, x));
      const some = n => Array.from({ length: n }, (_, i) => S('s' + (i + 1)));
      out.two = sp(start([...some(4), T('a')])); out.first = (d => { d.week = null; ensureWeek(d, MON); return sp(d); })({ ...emptyData(), tasks: some(2) });
      out.left = sp(start([S('dated', { dueDate: '2027-02-01' }), S('paused', { paused: true }), S('zero', { minutes: 0 }), S('done', { lastDone: '2026-12-01' }), S('list'), S('robin', { who: 'px' })], { todoLists: [touch({ id: 'l', name: 'L', taskIds: ['list'], ticks: {} })], people: [touch({ id: 'px', name: 'Robin' })] }));
      // Regular tasks come first: same plan with or without; a week that is full, or where something didn't fit, gets none.
      const reg = [T('a'), T('b'), T('c', { every: 2, unit: 'day' }), T('d', { kind: 'pinned', days: [2], pinnedDay: 2 })], lines = d => d.week.entries.filter(e => !e.spare).map(e => e.taskId + e.day).sort().join();
      out.regular = ['l', 'o'].every(k => lines(start([...reg, ...some(3)], k === 'o' ? own(40) : {})) === lines(start(reg, k === 'o' ? own(40) : {})));
      out.unfit = sp(start([...Array.from({ length: 4 }, (_, i) => T('m' + i, { unit: 'month', lastDone: '2026-11-17', minutes: 50 })), S('s', { minutes: 5 })]));
      out.canWait = sp(start([T('big', { unit: 'month', lastDone: '2026-11-15', minutes: 200, canWait: true }), S('s', { minutes: 5 })]));
      out.full = sp(start([T('a', { minutes: 60 }), T('b', { minutes: 50 }), S('s', { minutes: 15 })])); out.dated = sp(start([S('x', { dueDate: WED, minutes: 110 }), S('s', { minutes: 15 })]));
      const o = start([T('a', { minutes: 30 }), ...some(2)], own(0, 40, 20, 10, 10, 10, 10)); out.own = sp(o) + '|' + minutes(o)[1]; out.ownFit = sp(start([S('big', { minutes: 50 }), S('ok', { minutes: 30 })], own(40)));
      // Days kept free: trip, company, busy, off, a filling appointment. Busy week: none.
      const off = { events: [ev('trip', MON), ev('company', '2026-12-15'), ev('busy', WED, { busy: 180 })], settings: { ...emptyData().settings, dayKinds: { weekly: { 3: 'busy', 4: 'off' }, dates: {} } } };
      out.days = sp(start(some(2), off)); const b = start(some(2)); b.week = replanWeek(b, b.week, MON, 'busy'); out.busy = sp(b) + '|'; b.week = replanWeek(b, b.week, MON, null); out.busy += sp(b);
      // Not done: not carried, not counted on the past day; the next week others go first, and it gets its turn again.
      const n = start(some(5)); const w = [sp(n)]; ensureWeek(n, WED); out.stays = sp(n) + '|' + dayResult(n, 0).total + '|' + (n.week.entries.some(e => e.carried));
      for (const k of [1, 2, 3]) { const pv = previewNextWeek(n, addDays(MON, 7 * k - 1)); ensureWeek(n, addDays(MON, 7 * k)); w.push(sp(n)); if (sp({ week: pv }) !== sp(n)) w.push('preview ' + sp({ week: pv })); } out.turns = w.join('/');
      // The preview counts this week's as done.
      out.preview = sp({ week: previewNextWeek(start(some(4)), MON) });
      // Not this week: gone from this week, back in line, no date; Re-plan gives another the turn.
      appData = start(some(4)); entrySkip(appData.week.entries.find(e => e.taskId === 's1').id); document.querySelector('.form-dialog input[value=remove]')?.click(); out.skip = sp(appData) + '|'; replan(); out.skip += sp(appData) + '|'; { const d = clone(appData); ensureWeek(d, NEXT); out.skip += sp(d) + '|' + oneTimeDate(d, d.tasks[0]); }
      // Reschedule makes it hers: a date, and it stays until done.
      appData = start(some(3)); const id = appData.week.entries.find(e => e.taskId === 's1').id; out.none = String(oneTimeDate(appData, findTask('s1'))) + taskDatesBetween(appData, findTask('s1'), MON, NEXT).length;
      commitChange('m', d => rescheduleEntry(d, id, '2026-12-15', MON)); { const d = clone(appData); ensureWeek(d, WED); out.hers = findTask('s1').dueDate + '|' + d.week.entries.filter(e => e.taskId === 's1').map(e => e.day + (e.carried ? 'c' : '')); }
      // Next week's preview: ticking one keeps the other where it was, unticking brings it back; Not next week gives another the turn.
      appData = start(some(5)); const pv = () => sp({ week: previewNextWeek(appData, MON) }), was = pv(), line = previewNextWeek(appData, MON).entries.find(e => e.spare), on = addDays(NEXT, line.day);
      previewDone(line.taskId, '', on); const ticked = pv(); { const d = clone(appData); ensureWeek(d, NEXT); out.real = sp(d) === ticked; } entryNotDone(appData.week.entries.at(-1).id); out.tick = was === `${line.taskId + line.day},${ticked}` && pv() === was;
      previewSkip(`${line.taskId}::${on}`); out.nextskip = !pv().includes(line.taskId) && !findTask(line.taskId).dueDate && pv().split(',').length === 2;
      // An appointment or a carried task takes the day: it moves, or goes.
      appData = start([S('s1', { minutes: 30 })], own(40)); const mv = clone(appData); mv.events.push(ev('busy', MON, { busy: 60 })); easeBusyDays(mv, MON); out.moved = sp(appData) + '|' + sp(mv);
      const c = start([S('s1', { minutes: 30 }), T('bins', { kind: 'pinned', days: [0], pinnedDay: 0, minutes: 30, lastDone: '2026-12-07' })], own(40, 40, 0, 0, 0, 0, 0)); out.carried = sp(c) + '|'; ensureWeek(c, '2026-12-15'); out.carried += sp(c);
      // I have a few minutes: after what is due; picked, it is hers.
      const q = start([T('a', { minutes: 10 }), S('s', { minutes: 10 })]); out.pocket = pocketOptions(q, MON, 10).map(x => x[0].taskId).join();
      // One it missed, then picked in I have a few minutes and done, is finished (S221) and leaves no open line behind on the lists.
      appData = start([S('s1', {})]); const f = clone(appData); ensureWeek(f, WED); f.week.entries.push(newEntry({ taskId: 's1', day: 2, oneTime: true })); const fe = f.week.entries.at(-1); out.again = pocketOptions({ ...f, week: { ...f.week, entries: f.week.entries.slice(0, -1) } }, WED, 30).length + '|';
      Object.assign(fe, { done: true, doneDate: WED, doneLogId: markDone(f, 's1', null, false, WED) }); out.again += isFinished(f, f.tasks[0]); ensureWeek(f, NEXT); out.again += '|' + sp(f);
      // Ticked, then Not done under Completed: without a date again.
      const u = clone(appData); markTaskDoneToday(u, 's1', MON); out.undone = isFinished(u, u.tasks[0]) + '|'; markOneTimeNotDone(u, 's1', MON); out.undone += taskLastDone(u.tasks[0]) + '|' + oneTimeDate(u, u.tasks[0]);
      // S233 pins: first in line, still first after a week it wasn't done, taking turns when there are three; also from a to-do list or with 0 minutes.
      const L = { todoLists: [touch({ id: 'l', name: 'L', taskIds: ['s4'], ticks: {} })] }, pins = (n, ids, f, x = {}) => some(n).map(t => ids.includes(t.id) ? { ...t, pinTop: true, ...x } : t);
      const names = d => sp(d).replace(/\d+(,|$)/g, m => m.endsWith(',') ? m.slice(0, -2) + ',' : m.slice(0, -1)).split(',').sort().join(), weeks = (d, n) => { const w = [names(d)]; for (let k = 1; k < n; k++) { ensureWeek(d, addDays(MON, 7 * k)); w.push(names(d)); } return w.join('/'); };
      out.pin = weeks(start(pins(5, ['s5'])), 3); out.pin3 = weeks(start(pins(5, ['s3', 's4', 's5'])), 3); out.pinList = names(start(pins(5, ['s4'], 0), L)); out.pinZero = names(start(pins(4, ['s4'], 0, { minutes: 0 })));
      out.pinFull = sp(start([T('a', { minutes: 60 }), T('b', { minutes: 60 }), S('s', { pinTop: true })])); out.pinPaused = names(start(pins(3, ['s3'], 0, { paused: true })));
      { const d = start(pins(5, ['s5'])); const l = d.week.entries.find(e => e.taskId === 's1'), a = clone(d); a.week.entries.find(e => e.id === l.id).skipped = true; a.tasks.find(t => t.id === 's4').pinTop = true;
        out.pinReplace = replaceChoices(d, a, [l.id], l.day, MON).map(c => c.taskId).join(); }
      { const d = { ...emptyData(), tasks: pins(3, ['s3']) }; out.pinPocket = JSON.stringify(pocketOptions(d, MON, 20)).match(/s\d/)[0]; }
      const say = (t, f = {}) => { const d = { ...emptyData(), tasks: [t], ...f }; return pinText(d, t, MON); };
      out.say = [say(S('a', { pinTop: true })), say(S('a', { pinTop: true, minutes: 90 }), own(60)), say(S('a', { pinTop: true, minutes: 300 })), say(S('a', { pinTop: true, who: 'px' }), { people: [touch({ id: 'px', name: 'Robin' })] }), say(S('a', { pinTop: true, dueDate: WED })), say(S('a'))].map(x => x.slice(0, 30)).join('|');
      out.sayReal = [90, 60].map(m => neverFits({ ...emptyData(), ...own(60) }, S('a', { minutes: m }), MON) + '' + !sp(start([S('a', { minutes: m })], own(60)))).join();
      // Not next week still leaves a pinned one out of that week.
      appData = start(pins(5, ['s5'])); { const l5 = appData.week.entries.find(e => e.taskId === 's5'); entrySkip(l5.id); document.querySelector('.form-dialog input[value=remove]')?.click(); const d5 = addDays(NEXT, previewNextWeek(appData, MON).entries.find(e => e.taskId === 's5').day); previewSkip(`s5::${d5}`); out.pinSkip = !pv().includes('s5') && !findTask('s5').dueDate; }
      validateData(q); out.empty = sp(start([])); return out;
    });
    const is = (k, want, msg) => ok(String(r[k]) === want, `${msg} (${r[k]})`);
    ok(r.two.split(',').length === 2 && /^s1\d,s2\d$/.test(r.two) && r.two[2] !== r.two[6], `a week with time left gets two, on different days (${r.two})`); is('first', '', 'none on the very first plan');
    is('left', '', 'not ones with a date, paused, 0 minutes, done, on a to-do list or someone else’s'); is('regular', 'true', 'the regular tasks’ plan is the same with and without them');
    is('unfit', '', 'none when something due didn’t fit'); is('canWait', '', 'nor when one that can wait didn’t'); is('full', '', 'none past the week’s time'); is('dated', '', 'dated one-time tasks count');
    is('own', 's12|30', 'her own times: only on a day it fits beside the rest'); ok(/^ok\d$/.test(r.ownFit), `one longer than any day is passed over (${r.ownFit})`);
    ok(/^s1[56],s2[56]$/.test(r.days), `never on a trip, company, busy, free or filled day (${r.days})`); ok(/^\|s1\d,s2\d$/.test(r.busy), `none in a Busy week, back after (${r.busy})`);
    is('stays', 's10,s21|0|false', 'not done: not carried on, and not counted on the past day'); is('turns', 's10,s21/s30,s41/s50,s11/s20,s31', 'they take turns, and the preview shows the same'); is('preview', 's30,s41', 'next week: the others');
    ok(/^s21\|s2\d,s3\d\|s4\d,s1\d\|null$/.test(r.skip), `Not this week, Re-plan, then next week (${r.skip})`); is('none', 'null0', 'it has no date of its own'); is('hers', '2026-12-15|2c', 'Reschedule gives it a date and it stays until done');
    is('tick', 'true', 'ticked on Next week the other stays, unticked it is back'); is('real', 'true', 'the same when the week starts'); is('nextskip', 'true', 'Not next week: another gets the turn, no date');
    is('moved', 's10|s11', 'an appointment moves it'); is('carried', 's11|', 'a carried task takes its room'); is('pocket', 'a,s', 'I have a few minutes: after what is due'); is('again', '1|true|', 'missed, then done another day: finished'); is('undone', 'true|null|null', 'Not done brings it back without a date'); is('pin', 's1,s5/s2,s5/s3,s5', 'a pinned one goes first, week after week until done'); is('pin3', 's3,s4/s3,s5/s3,s4', 'three pinned take turns, before the rest'); is('pinList', 's1,s4', 'also from a to-do list'); is('pinZero', 's1,s4', 'also with 0 minutes');
    is('pinReplace', 's4,s2,s3', 'Not this week offers a pinned one first'); is('pinPocket', 's3', 'so does I have a few minutes');
    is('pinFull', '', 'a pin never goes past the week’s time'); is('pinPaused', 's1,s2', 'nor when paused'); is('say', 'Pinned: goes first when a week|Pinned, but 90 minutes is more|Pinned, but 300 minutes is mor|Pinned, but the app only fits ||', 'the opened task says what its pin does'); is('sayReal', 'truetrue,falsefalse', 'and it is right about what fits'); is('pinSkip', 'true', 'Not next week leaves a pinned one out too'); is('empty', '', 'nothing to place');
  }
  for (const [file, width] of [['index.html', 360], ['test.html', 412], ['today/index.html', 360]]) {
    const errors = []; const today = file.startsWith('today'); const ctx = await browser.newContext({ viewport: { width, height: 760 }, deviceScaleFactor: 2 }); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${today ? 'index.html' : file}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.tasks.push(makeTask({ id: 's1', name: 'Sort the big box of old family photos in the hall closet', minutes: 20, repeats: false }), makeTask({ id: 's2', name: 'Fix the squeaky gate', minutes: 15, repeats: false }),
      makeTask({ id: 'a', name: 'Wash the towels', minutes: 15, kind: 'pinned', days: [0], pinnedDay: 0 }), makeTask({ id: 'b', name: 'Vacuum', minutes: 30, lastDone: '2026-12-07' })); d.week = makeWeekPlan({ ...d, tasks: [] }, '2026-12-07'); }); refreshWeek();
      commitChange('y', d => { const e = d.week.entries.find(x => x.taskId === 's1'); e.day = 0; }); });
    if (today) {
      await p.goto(`${base}/today/index.html`); await p.waitForSelector('.today-todos'); ok((await p.locator('.today-todos').innerText()).includes('If there’s time'), `${file}: says If there’s time`);
      await p.screenshot({ path: `${shots}/spare-todayapp-${width}.png` }); ok(!errors.length, `${file}: no page errors ${errors}`); await ctx.close(); continue;
    }
    await p.evaluate(() => showView('week')); const card = p.locator('.plan-task[data-line]', { hasText: 'Sort the big box' }).first();
    ok(/20 min · If there’s time/i.test(await card.innerText()), `${file}: This Week says If there’s time`); await card.locator('.plan-task-name').click(); ok((await card.innerText()).includes('This task has no due date. If you don’t get to it, it will be planned again another week.'), `${file}: opened, it says why`);
    await card.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/spare-week-${width}.png` });
    const pinIt = () => card.locator('[data-action=pin]'); await pinIt().click(); ok(await pinIt().innerText() === 'Unpin' && await p.evaluate(() => findTask('s1').pinTop === true) && !(await p.locator('.undo-toast').count()), `${file}: Pin on This Week, no message`); await card.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/pin-week-${width}.png` });
    await p.evaluate(() => { appStorage.write('ui:libraryTab', 'groups'); setGroupOpen('bucket:once', true); showView('tasks'); }); const tr = p.locator('.task-row[data-task-id=s1]');
    // S234: pinned at the top, moving only once the page is opened again; the pin makes no row taller.
    { await p.evaluate(() => { commitChange('t', d => { d.settings.showLastDone = true; for (const k of ['Paint doors', 'Emergency kit', 'Family tapes']) d.tasks.push(touch(makeTask({ name: k, repeats: false, minutes: 60 }))); }); showView('today'); showView('tasks'); });
      const list = () => p.evaluate(() => [...document.querySelectorAll('[data-bucket=once] .task-row')].map(r => r.querySelector('.task-name').textContent.slice(0, 11)).join()), was = await list(), kit = await p.evaluate(() => appData.tasks.find(t => t.name === 'Emergency kit').id);
      await p.evaluate(id => togglePin(id), kit); ok(await list() === was, `${file}: a task just pinned stays in its place`);
      const hs = await p.evaluate(() => ['Emergency kit', 'Family tapes'].map(n => { const r = [...document.querySelectorAll('.task-row')].find(x => x.querySelector('.task-name').textContent === n); return r.getBoundingClientRect().height; })); ok(hs[0] === hs[1] && hs[0] > 40, `${file}: with a pin a row is as tall as without (${hs})`);
      await p.evaluate(() => { showView('today'); showView('tasks'); }); const now = (await list()).split(','); ok(now.slice(0, 2).sort().join() === 'Emergency k,Sort the bi' && now.length === was.split(',').length, `${file}: opened again, pinned ones are at the top (${now})`);
      await p.locator('[data-bucket=once]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/pin-top-${width}.png` });
      await p.evaluate(id => togglePin(id), kit); ok(await list() === now.join(), `${file}: unpinned, it stays until the page is opened again`); }
    ok(await tr.locator('.task-pin-mark').isVisible(), `${file}: a closed pinned task shows its pin`); await tr.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/pin-closed-${width}.png` });
    await tr.locator('.task-pin-mark').click(); ok(!(await tr.locator('.task-pin-mark').count()) && await p.evaluate(() => !('pinTop' in findTask('s1')) && openTaskRow === null), `${file}: a tap on it unpins, the row stays closed`); await p.evaluate(() => undoChange()); ok(await tr.locator('.task-pin-mark').count() === 1, `${file}: Undo pins it again`);
    await tr.locator('.task-toggle').click(); ok((await tr.innerText()).includes('goes first when a week has time left') && await tr.locator('.task-actions [data-action=pin-task]').innerText() === 'Unpin', `${file}: opened, it says what the pin does`); await tr.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/pin-open-${width}.png` });
    ok(!(await p.evaluate(() => canPin(appData, findTask('a')))) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${file}: not on a repeating task, nothing sticks out`);
    await p.evaluate(() => { openEntry = null; openTaskRow = null; showView('today'); }); const row = p.locator('.days-task[data-line]', { hasText: 'Sort the big box' }).first(); ok((await row.innerText()).includes('If there’s time'), `${file}: Today says it too`);
    await row.locator('.days-task-more').click(); await p.screenshot({ path: `${shots}/spare-today-${width}.png` });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${file}: nothing sticks out`);
    await p.locator('.days-task-actions [data-action=skip]').click(); await p.evaluate(() => { document.querySelector('.form-dialog input[value=remove]')?.click(); }); await p.waitForTimeout(80); ok(!(await p.locator('.days-task', { hasText: 'Sort the big box' }).count()) && !(await p.locator('.undo-toast').count()), `${file}: Not this week takes it off, no message`);
    await p.evaluate(() => undoChange()); await p.locator('.days-task', { hasText: 'Sort the big box' }).locator('input').click(); ok(await p.evaluate(() => !!findTask('s1').lastDone && !document.querySelector('.days-task.done .who-note')), `${file}: ticked, it is done and the words go`);
    ok(!errors.length, `${file}: no page errors ${errors}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
