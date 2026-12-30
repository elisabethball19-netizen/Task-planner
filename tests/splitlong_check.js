/* S235 A task longer than any of her days: 'Too long for your days' on its row and while it is typed in, and Split it up on the opened card
   (`longestDay`, `longPieces`, `splitTask`, `somedayPiece`, `setStepDate` in js/plan.js; S242, S250 all parts in a row, pinned or not: `inARow`, `placeSteps`, `missedSteps`, `followStep`; `splitUp` in js/week.js; `showLongNote` in js/library.js). Fixed clock.
   Run from the repo root: node tests/splitlong_check.js */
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
      const MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', NEXT = '2026-12-21', out = {};
      const S = (id, f) => makeTask({ id, name: id, minutes: 120, repeats: false, ...f }), T = (id, f) => makeTask({ id, name: id, minutes: 120, lastDone: '2026-12-01', ...f });
      const own = (m, x = {}) => ({ settings: { ...emptyData().settings, dayTimes: { on: true, minutes: Array.isArray(m) ? m : Array(7).fill(m), ...x } } });
      const D = (tasks, f = own(60)) => ({ ...emptyData(), tasks, ...f }), note = (t, f) => longNote(D([t], f), t, MON);
      const start = (tasks, f, on = MON) => { const d = D(tasks, f); d.week = { ...makeWeekPlan({ ...d, tasks: [] }, addDays(on, -7)), nudge: null }; ensureWeek(d, on); return d; };
      const nm = (d, e) => e.taskId + (e.partId ? '.' + (findIn(d, e.taskId).parts.findIndex(p => p.id === e.partId) + 1) : ''), findIn = (d, id) => d.tasks.find(t => t.id === id);
      const lines = (d, w = d.week) => w.entries.filter(e => !e.skipped).map(e => nm(d, e) + '@' + e.day + (e.done ? 'x' : '')).sort().join();
      // Which tasks say so.
      out.which = [S('a'), S('a', { minutes: 60 }), T('a'), S('a', { dueDate: WED }), T('a', { kind: 'pinned', days: [1], pinnedDay: 1 }), T('a', { kind: 'interval', startDate: WED }), T('a', { kind: 'always' }), S('a', { paused: true }), S('a', { lastDone: MON }), S('a', { minutes: 0 })].map(t => note(t) ? 1 : 0).join('');
      out.list = [false, true].map(pin => note(S('a', pin ? { pinTop: true } : {}), { ...own(60), todoLists: [touch({ id: 'l', name: 'L', taskIds: ['a'], ticks: {} })] }) ? 1 : 0).join(''); out.robin = note(S('a', { who: 'px' }), { ...own(60), people: [touch({ id: 'px', name: 'Robin' })] });
      { const d = D([T('m', { kind: 'pinned', days: [1], pinnedDay: 1 }), T('a', { link: { taskId: 'm', roughly: false, days: 0 } })]); out.linked = longNote(d, d.tasks[1], MON); }
      // Her usual week: the longest of its days, light days, daily tasks she counts; not one busy or free date, or a trip.
      const most = (t, f) => longestDay(D([t], f), t, MON), kinds = k => { const o = own([30, 60, 90, 60, 60, 60, 60]); o.settings.dayKinds = k; return o; };
      out.most = [most(T('a'), kinds({ weekly: {}, dates: {} })), most(T('a', { days: [0, 1] }), kinds({ weekly: {}, dates: {} })), most(T('a'), kinds({ weekly: { 2: 'busy', 1: 'light' }, dates: {} })), most(T('a'), kinds({ weekly: {}, dates: { [WED]: 'off' } })), most(S('a'), kinds({ weekly: { 2: 'busy', 1: 'busy' }, dates: {} })), most(T('a'), own(0))].join();
      { const d = D([S('a'), T('dish', { kind: 'always', minutes: 20 })], own(60, { daily: true })); out.daily = longestDay(d, d.tasks[0], MON); }
      out.zero = note(S('a'), own(0)) + '|' + pinText(D([S('a', { pinTop: true })], own(0)), S('a', { pinTop: true }), MON);
      out.week = [S('a'), S('a', { minutes: 130 })].map(t => note(t, {})).join('|'); out.text = longText(D([S('a')]), S('a'), MON) + '|' + longText(D([T('a')]), T('a'), MON) + '|' + longText(D([S('a')], own(10)), S('a'), MON);
      out.minutes = [[120, 60], [130, 60], [61, 60], [100, 44], [90, 22], [600, 15], [120, 90], [31, 30]].map(([t, m]) => { const x = splitMinutes(t, m); return x.reduce((a, b) => a + b, 0) === t && x.every(v => v > 0 && v <= Math.min(60, m)) ? x.length > 6 ? x.length : x.join('+') : 'BAD ' + x; }).join();
      // One-time, with room for one part a week: until all are done; the week, the preview and Tasks agree.
      appData = start([S('a')], own([60, 0, 0, 0, 0, 0, 0])); out.before = lines(appData); splitUp('a'); const a = () => findTask('a'); out.split = a().parts.map(x => x.name + ' ' + x.minutes).join() + '|' + taskMinutes(a()) + '|' + a().bySteps + '|' + note(a());
      out.says = pinText(appData, a(), MON); out.sameweek = lines(appData); replan(); out.replan = lines(appData);
      { const d = clone(appData), w = []; for (const k of [1, 2, 3]) { const pv = previewNextWeek(d, addDays(MON, 7 * k - 1)), s = lines(d, pv); ensureWeek(d, addDays(MON, 7 * k)); w.push(s === lines(d) ? s : `${s}<>${lines(d)}`); if (k !== 1) { const e = d.week.entries.find(e => !e.done); if (e) { markStep(d, e, addDays(MON, 7 * k)); } } } out.weeks = w.join('/') + '|' + isFinished(d, findIn(d, 'a')) + '|' + previewNextWeek(d, addDays(MON, 21)).entries.length; }
      function markStep(d, e, on) { e.doneLogId = markDone(d, e.taskId, e.partId, false, on); e.done = true; e.doneDate = on; }
      // Ticked: the next one waits for the week after; ticked ahead on Next week, the same.
      { const e = appData.week.entries[0]; entryDone(e.id); out.ticked = lines(appData) + '|' + lines(appData, previewNextWeek(appData, MON)) + '|' + isFinished(appData, a()); const n = previewNextWeek(appData, MON).entries[0]; previewDone('a', n.partId, addDays(NEXT, n.day)); out.ahead = lines(appData, previewNextWeek(appData, MON)) + '|' + isFinished(appData, a()); undoChange(); undoChange(); }
      // Reschedule and Schedule: only that part gets the day, the rest stays without a date. A later week too, also in the preview.
      { const e = appData.week.entries[0], d = clone(appData); rescheduleEntry(d, e.id, WED, MON); out.move = lines(d) + '|' + d.tasks[0].dueDate + '|' + oneTimeDate(d, d.tasks[0]); ensureWeek(d, '2026-12-18'); out.carried = lines(d); markStep(d, d.week.entries[0], '2026-12-18'); out.then = lines(d, previewNextWeek(d, '2026-12-18'));
        const f = clone(appData); rescheduleEntry(f, e.id, '2027-01-06', MON); out.far = lines(f) + '|' + oneTimeDate(f, f.tasks[0]) + '|' + lines(f, previewNextWeek(f, MON)) + '|' + laterDate(f, f.tasks[0]); ensureWeek(f, NEXT); out.far += '|' + lines(f); ensureWeek(f, '2026-12-28'); ensureWeek(f, '2027-01-04'); out.far += '|' + lines(f);
        const g = clone(appData); markStep(g, g.week.entries[0], MON); setOneTimeDate(g, g.tasks[0], TUE, MON); out.schedule = lines(g) + '|' + g.tasks[0].dueDate + '|' + g.tasks[0].parts.map(x => !!x.lastDone).join(); setOneTimeDate(g, g.tasks[0], null, MON); out.schedule += '|' + lines(g);
        const h = clone(appData), n = (markStep(h, h.week.entries[0], MON), previewNextWeek(h, MON).entries[0]); reschedulePreview(h, 'a', n.partId, addDays(NEXT, n.day), TUE, MON); out.nextmove = lines(h) + '|' + lines(h, previewNextWeek(h, MON));
        const s = clone(appData); s.week.entries[0].skipped = true; ensureWeek(s, NEXT); out.skip = lines(s); const x = clone(appData); skipPreview(x, 'a', x.tasks[0].parts[1].id, addDays(NEXT, previewNextWeek(x, MON).entries[0].day), MON); out.nextskip = lines(x, previewNextWeek(x, MON)); }
      // Whole again: finished, done today, Not done; a deleted step takes its line along; all steps gone.
      { const d = clone(appData); markTaskDoneToday(d, 'a', MON); out.all = isFinished(d, d.tasks[0]) + '|' + lines(d); markOneTimeNotDone(d, 'a', MON); out.all += '|' + isFinished(d, d.tasks[0]) + '|' + lines(d);
        const q = clone(appData); rescheduleEntry(q, q.week.entries[0].id, WED, MON); const old = clone(q.tasks[0]); q.tasks[0].parts.shift(); followTaskEdit(q, old, q.tasks[0]); out.gone = q.week.entries.length + '|' + oneTimeDate(q, q.tasks[0]); const o2 = clone(q.tasks[0]); q.tasks[0].parts = []; followTaskEdit(q, o2, q.tasks[0]); out.gone += '|' + ('bySteps' in q.tasks[0]); }
      validateData(appData); out.undo = (undoChange(), undoChange(), JSON.stringify([a().parts, a().minutes, a().bySteps]));
      // Her own steps: planned one at a time only when all of them together never fit; in I have a few minutes and Replace it with too.
      const P = (...m) => m.map((x, i) => ({ id: 'p' + i, name: 'S' + i, minutes: x }));
      out.own = lines(start([S('a', { parts: P(20, 20) })])) + '|' + lines(start([S('a', { parts: P(50, 40) })])) + '|' + note(S('a', { parts: P(50, 40) }));
      { const d = D([S('a', { parts: P(50, 40) })]); out.pocket = JSON.stringify(pocketOptions(d, MON, 60).map(o => [o[0].partId, o[0].minutes])); }
      { const d = start([T('r', { minutes: 60, lastDone: '2026-12-07' }), S('a', { parts: P(50, 40) })], own([60, 0, 0, 0, 0, 0, 0])), l = d.week.entries.find(e => e.taskId === 'r'), z = clone(d); z.week.entries.find(e => e.id === l.id).skipped = true; const c = replaceChoices(d, z, [l.id], l.day, MON)[0]; placeReplacement(z, c, l.day, MON); out.replace = c.partId + c.minutes + '|' + lines(z); }
      // One of her steps is too long: only that one is split, its first part keeps its id, the others keep their minutes.
      appData = start([S('a', { parts: [...P(20), { id: 'big', name: 'Sort', minutes: 100 }, { id: 'u', name: 'Rest', minutes: null }], minutes: 140 })]); out.step = note(a()) + '|'; splitUp('a'); out.step += a().parts.map(x => x.name + ' ' + x.minutes).join() + '|' + (a().parts[1].id === 'big') + '|' + taskMinutes(a());
      // Repeating: the parts come every time, each on its own day, now in this week.
      appData = start([T('a', { unit: 'month', lastDone: '2026-11-10' }), T('b', { minutes: 60, lastDone: '2026-12-07' })]); out.rep = lines(appData); splitUp('a'); out.rep += '|' + lines(appData) + '|' + a().parts.map(x => x.lastDone).join() + '|' + ('bySteps' in a()) + '|' + pastTime(appData).length;
      appData = start([T('a', { unit: 'month', lastDone: '2026-11-10' })], own([60, 0, 0, 0, 0, 0, 0])); splitUp('a'); out.unfit = lines(appData) + '|' + leftOver(appData).length;
      // S242, S250 it gets its parts one after another, a day each, before any other one-time task goes on.
      const PN = (ms, f) => S('a', { bySteps: true, pinTop: true, minutes: ms.reduce((x, y) => x + y, 0), parts: P(...ms), ...f }), names = (d, w) => lines(d, w).replace(/@\d/g, ''), D3 = [60, 60, 60], D9 = Array(9).fill(60), R = (id, day, m = 60) => T(id, { kind: 'pinned', days: [day], pinnedDay: day, minutes: m });
      out.pinfirst = [{ id: 'x', parts: [{ lastDone: MON }] }, { id: 'y', pinTop: true, parts: [{ lastDone: MON }] }].sort(somedayOrder)[0].id;
      const seq = (d, w = d.week) => w.entries.filter(e => e.taskId === 'a' && !e.skipped && !(e.day < daysBetween(d.week.weekStart, d.on || MON) && !e.done && w === d.week)).map(e => +e.partId.slice(1) + 1 + '@' + e.day + (e.done ? 'x' : '')).sort().join();
      const go = (d, on) => { d.on = on; ensureWeek(d, on); return d; }, part = (d, p) => d.week.entries.filter(e => e.partId === p && !e.skipped).at(-1);
      out.row = seq(start([PN(D3)])); out.full = seq(start([PN(D3), R('r', 2), R('q', 4)])); out.late = seq(start([PN(D3), R('r', 2)], own(60), '2026-12-17'));
      { const d = start([PN(D9), S('u', { minutes: 20 }), S('q', { minutes: 20, pinTop: true, offered: '2026-12-07' })]), pv = previewNextWeek(d, MON); out.nine = lines(d) + '|' + lines(d, pv); for (let k = 0; k < 7; k++) { go(d, addDays(MON, k)); markStep(d, part(d, 'p' + k), addDays(MON, k)); } go(d, NEXT); out.nine += '|' + (lines(d) === lines({ ...d, week: pv })); validateData(d); }
      out.finish = lines(start([PN(D3), S('u', { minutes: 20 }), S('v', { minutes: 20 })])) + '|' + lines(start([PN(D3), S('b', { bySteps: true, pinTop: true, parts: P(60, 60).map(p => ({ ...p, id: 'b' + p.id })) })]));
      { const free = { pinTop: undefined }, half = PN(D3, free), nine = PN(D9, free); half.parts.slice(0, 2).forEach(p => { p.lastDone = '2026-12-10'; }); nine.parts.slice(0, 7).forEach(p => { p.lastDone = '2026-12-10'; }); nine.offered = '2026-12-07';
        out.off = lines(start([PN(D3, free), S('u', { minutes: 20 })])) + '|' + lines(start([S('u', { minutes: 20 }), nine])) + '|' + lines(start([half, S('u', { minutes: 20 }), S('q', { minutes: 20, pinTop: true })])).split(',').sort((x, y) => x.slice(-1) - y.slice(-1)).join(); }
      out.sat = seq(start([PN(D3)], own([0, 0, 0, 0, 0, 180, 0]))) + '|' + seq(start([PN(D3)], own([0, 0, 0, 0, 0, 120, 0]))) + '|' + seq(start([PN(D3)], {}));
      { const none = start([PN([60, 60]), S('u', { minutes: 10 })], own([60, 0, 0, 0, 0, 0, 0])); none.tasks[0].parts[0].lastDone = MON; none.settings.dayTimes.minutes = Array(7).fill(20); none.week = replanWeek(none, none.week, MON); out.never = names(none); }
      // Missed: it goes on the next day with room and the ones after it move along; once a day; ticking the old line counts for the new one.
      { const d = go(start([PN(D3), R('r', 2)]), TUE); out.miss = seq(d); go(d, WED); out.miss += '|' + seq(d) + '|' + ensureWeek(d, WED); markStep(d, part(d, 'p0'), WED); go(d, '2026-12-17'); out.miss += '|' + seq(d); validateData(d); }
      { const d = go(start([PN(D3)]), WED), own1 = go(start([PN(D3)]), MON); out.skipdays = seq(d); rescheduleEntry(own1, part(own1, 'p0').id, '2026-12-18', MON); out.hers = seq(own1); go(own1, TUE); out.hers += '|' + seq(own1); own1.week = replanWeek(own1, own1.week, TUE); out.hers += '|' + seq(own1); }
      { appData = go(start([PN(D3)]), TUE); const old = appData.week.entries.find(e => e.partId === 'p0' && e.day === 0); entryDone(old.id); refreshWeek(); out.oldline = appData.week.entries.filter(e => e.partId === 'p0' && !e.done && e.day >= 1).length + '|' + appData.tasks[0].parts.map(p => !!p.lastDone).join(); }
      { const d = start([PN(D3)]); d.tasks[0].pinTop = undefined; d.week.entries = d.week.entries.filter(e => e.partId === 'p0'); go(d, TUE); out.plain = seq(d); }
      { const d = start([PN(D3)]); markStep(d, part(d, 'p0'), MON); d.week = replanWeek(d, d.week, MON); out.halfway = seq(d); d.events = [touch({ id: 'ev', kind: 'trip', name: 'T', date: TUE, endDate: WED, repeat: 'none', done: {}, extraPrep: [] })]; easeBusyDays(d, MON); out.halfway += '|' + seq(d); }
      appData = start([PN(D9)]); appData.on = MON; { const pv = () => seq(appData, previewNextWeek(appData, MON)), was = pv(), n = previewNextWeek(appData, MON).entries, on = e => addDays(NEXT, e.day), p8 = n.find(e => e.partId === 'p7'), p9 = n.find(e => e.partId === 'p8'), now = seq(appData);
        out.pv = now + '|' + was; previewDone('a', 'p8', on(p9)); out.tick2 = pv(); undoChange(); previewDone('a', 'p7', on(p8)); out.tick1 = pv(); undoChange(); out.same = String(pv() === was);
        previewSkip(`a:p8:${on(p9)}`); out.drop = pv() + '|' + (seq(appData) === now); replan(); out.drop += '|' + (seq(appData) === now); { const d = clone(appData); d.week.entries.filter(e => !e.skipped).forEach(e => markStep(d, e, MON)); go(d, NEXT); out.drop += '|' + seq(d); validateData(d); } undoChange(); undoChange();
        const d = clone(appData); reschedulePreview(d, 'a', 'p8', on(p9), '2027-01-01', MON); out.keep = (seq(d) === now) + '|' + seq(d, previewNextWeek(d, MON)); }
      // With Not this week, Restore task and Change task (S236, S237): one part at a time, the others keep their days.
      { const base = start([PN(D3)]), id = (d, p) => part(d, p).id, c = clone(base); leaveOut(c, id(c, 'p0'), MON, true); out.crossed = seq(c) + '|' + isCrossed(c, c.week.entries.find(e => e.partId === 'p0')); c.week = replanWeek(c, c.week, MON); out.crossed += '|' + seq(c); restoreLines(c, [c.week.entries.find(e => e.partId === 'p0').id], MON); out.crossed += '|' + names(c); validateData(c);
        const b = clone(base); b.week.entries.reverse(); b.week.entries.find(e => e.partId === 'p1').day = 4; const x = pickChoices(b, 3, MON).find(o => o.taskId === 'a'); placeReplacement(b, x, 3, MON); out.pick = x.partId + ' ' + x.on + '|' + seq(b);
        const s = clone(base); swapLines(s, [id(s, 'p0')], [id(s, 'p1')], 1, MON); out.swap = seq(s); }
      out.words = [true, false].map(k => pinText(D([PN(D3, { pinTop: k })]), PN(D3, { pinTop: k }), MON) + longText(D([S('a')]), S('a', { pinTop: k }), MON).split('. ')[1]).join('|');
      return out;
    });
    const is = (k, want, msg) => ok(String(r[k]) === want, `${msg} (${r[k]})`);
    is('which', '1010000000', 'only tasks the app picks the day for: no date, set days, exact dates, daily, paused, done or 0 minutes'); is('list', '01', 'on a to-do list only when pinned'); is('robin', '', 'not someone else’s'); is('linked', '', 'not one that goes along with another');
    is('most', '90,60,90,90,60,0', 'the longest day by her usual week and the days it may go on'); is('daily', '40', 'daily tasks she counts come off'); is('zero', '|Pinned, but none of your days has time for it. Tap Schedule to pick a day yourself.', 'no time set at all'); is('week', '|Too long for your week', 'without her own day times it goes by the week');
    is('text', 'Your longest day has time for 60 minutes. Split it up, and the app plans its parts one after another. Or tap Schedule to pick a day yourself.|Your longest day has time for 60 minutes. Split it up, and the app plans each part on its own.|Your longest day has time for 10 minutes. Tap Schedule to pick a day yourself.', 'what the card says');
    is('minutes', '60+60,45+45+40,35+26,35+35+30,20+20+20+20+10,40,60+60,20+11', 'even parts that fit and add up');
    is('before', '', 'too long: never planned'); is('split', 'Part 1 60,Part 2 60|120|true|', 'split into two hours'); is('says', '', 'no extra note on the card'); is('sameweek', '', 'it waits for a plan'); ok(/^a\.1@\d$/.test(r.replan), `Re-plan puts the first part in (${r.replan})`);
    ok(/^a\.2@0\/a\.1@0\/a\.2@0\|true\|0$/.test(r.weeks) || /^a\.1@0\/a\.1@0\/a\.2@0\|true\|0$/.test(r.weeks), `week after week until done, the preview the same (${r.weeks})`);
    ok(/^a\.1@\dx\|a\.2@0\|false$/.test(r.ticked), `ticked: the next part comes next week (${r.ticked})`); is('ahead', '|true', 'both ticked: finished');
    ok(/^a\.1@2\|(null|undefined)\|2026-12-16$/.test(r.move), `Reschedule moves that part only (${r.move})`); is('carried', 'a.1@4', 'it stays until done'); is('then', 'a.2@0', 'then the next one'); is('far', '|2027-01-06||2027-01-06||a.1@2', 'a later week: it waits for its day and nothing else comes before it');
    is('schedule', 'a.1@0x,a.2@1|null|true,false|a.1@0x', 'Schedule puts the next part on that day and keeps what is done'); is('nextmove', 'a.1@0x,a.2@1|', 'Reschedule on Next week'); ok(/^a\.1@\d$/.test(r.skip), `Not this week: its turn comes again (${r.skip})`); is('nextskip', '', 'Not next week');
    ok(/^true\|a\.1@\dx\|false\|a\.1@\d$/.test(r.all), `Done today does all parts, Not done opens them (${r.all})`); is('gone', '0|null|false', 'a deleted part takes its line along'); is('undo', '[[],120,null]', 'Undo makes it one task again');
    ok(/^a@\d\|a\.1@0,a\.2@1\|$/.test(r.own), `her own steps: whole when it fits, else one after another (${r.own})`); is('pocket', '[["p0",50]]', 'I have a few minutes offers the next step'); is('replace', 'p050|a.1@0', 'so does Replace it with');
    is('row', '1@0,2@1,3@2', 'all parts in a row, a day each'); is('full', '1@0,2@1,3@3', 'a full day is passed over'); is('late', '1@4,2@5,3@6', 'started late in the week');
    is('nine', 'a.1@0,a.2@1,a.3@2,a.4@3,a.5@4,a.6@5,a.7@6|a.8@0,a.9@1,q@2|true', 'more than a week: goes on in the next one, nothing else in between');
    is('finish', 'a.1@0,a.2@1,a.3@2,u@3|a.1@0,a.2@1,a.3@2,b.1@3,b.2@4', 'finished in the week: then the next one'); is('pinfirst', 'y', 'both begun: the pinned one first'); is('off', 'a.1@0,a.2@1,a.3@2,u@3|a.8@0,a.9@1,u@2|q@0,a.3@1', 'not pinned (S250): the same, finished before the next one; a pinned one goes before it'); is('sat', '1@5,2@5,3@5|1@5,2@5|1@0,2@1', 'only one day with room: as many as fit there'); is('never', 'u', 'a part that fits nowhere doesn’t block the others');
    is('miss', '1@1,2@3,3@4|1@3,2@4,3@5|false|1@3x,2@4,3@5', 'missed: next day with room, the others move along'); is('skipdays', '1@2,2@3,3@4', 'also after two days away'); is('hers', '1@4,2@5,3@6|1@4,2@5,3@6|1@4,2@5,3@6', 'a day she picked stays'); is('oldline', '0|true,false,false', 'Done on the missed line settles the new one'); is('plain', '1@1,2@2,3@3', 'not pinned: a missed part moves on too');
    is('halfway', '1@0x,2@1,3@2|1@0x,2@3,3@4', 'Re-plan and a trip keep them in a row');
    is('pv', '1@0,2@1,3@2,4@3,5@4,6@5,7@6|8@0,9@1', 'Next week shows the rest'); is('tick1', '9@1', 'ticked ahead, the other stays'); is('tick2', '8@0', 'either way round'); is('same', 'true', 'unticked: as before'); is('drop', '8@0|true|true|8@0', 'Not next week leaves out only that part, also when the week starts'); is('keep', 'true|8@0', 'moving a part of next week leaves this week alone');
    is('words', 'Pinned: goes first when a week has time left.Split it up, and the app plans its parts one after another|Split it up, and the app plans its parts one after another', 'the card says so, pinned or not');
    is('crossed', '2@1,3@2|true|2@0,3@1|a.1,a.2,a.3', 'Not this week on one part, Re-plan, Restore task'); is('pick', 'p0 2026-12-14|1@3,2@4,3@5', 'Change task moves the next part and says its own day'); is('swap', '1@1,2@0,3@2', 'Swap day trades two parts');
    is('step', 'Too long for your days|S0 20,Sort, part 1 50,Sort, part 2 50,Rest 20|true|140', 'a step that is too long is split by itself');
    ok(/^a@\d,b@\d\|a\.1@\d,a\.2@\d,b@\d\|2026-11-10,2026-11-10\|false\|0$/.test(r.rep) && new Set(r.rep.split('|')[1].match(/@\d/g)).size === 3, `a repeating one: parts on different days this week (${r.rep})`); ok(/^a\.[12]@0\|1$/.test(r.unfit), `a part without room is under Didn’t fit this week (${r.unfit})`);
  }
  for (const [file, width] of [['index.html', 360], ['test.html', 320], ['index.html', 412]]) {
    const errors = []; const ctx = await browser.newContext({ viewport: { width, height: 760 }, deviceScaleFactor: 2 }); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); const w = `${file} ${width}`;
    await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/${file}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.settings.dayTimes = { on: true, minutes: Array(7).fill(60) }; d.settings.display = { ...(d.settings.display || {}), showLastDone: true };
      d.tasks.push(makeTask({ id: 's1', name: 'Transfer the old family tapes in the hall closet to the computer', minutes: 120, repeats: false, pinTop: true }), makeTask({ id: 's2', name: 'Fix the squeaky gate', minutes: 15, repeats: false }), makeTask({ id: 'r1', name: 'Deep clean the carpets', minutes: 90, unit: 'month', lastDone: '2026-11-10' })); d.week = makeWeekPlan(d, '2026-12-16'); }); appStorage.write('ui:libraryTab', 'groups'); setGroupOpen('bucket:once', true); showView('tasks'); });
    const row = p.locator('.task-row[data-task-id=s1]'), fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), shot = n => p.screenshot({ path: `${shots}/split-${n}-${width}.png` });
    ok(/120 min · Too long for your days/.test(await row.innerText()) && !/Too long/.test(await p.locator('.task-row[data-task-id=s2]').innerText()), `${w}: the closed row says so, others don’t`); await shot('closed');
    await row.locator('.task-toggle').click(); const text = await row.innerText(); ok(text.split('Too long').length === 2 && text.includes('Your longest day has time for 60 minutes.') && !text.includes('Pinned'), `${w}: opened, said once`); ok(await fits(), `${w}: nothing sticks out`); await shot('open');
    await row.locator('[data-action=split-task]').click(); ok(await row.locator('.step-row').count() === 2 && !(await row.innerText()).includes('Too long') && !(await row.locator('[data-action=split-task]').count()) && !(await p.locator('.undo-toast,.form-dialog').count()), `${w}: split on one tap, the parts show, no message`); await row.scrollIntoViewIfNeeded(); await shot('done');
    await p.evaluate(() => undoChange()); ok(!(await row.locator('.step-row').count()) && (await row.innerText()).includes('Too long'), `${w}: Undo`);
    await p.evaluate(() => { appStorage.write('ui:libraryTab', 'all'); showView('tasks'); }); ok(/Pinned · Too long for your days/.test(await p.locator('.tl-row[data-task-id=s1]').innerText()), `${w}: All tasks says it too`); await shot('all');
    await p.evaluate(() => { openTaskDialog(findTask('s1')); }); const n = p.locator('[data-long-note]').last(), box = p.locator('.form-dialog [data-field=minutes]').last(); ok(await n.isVisible() && /^Too long for your days\. Once/.test(await n.innerText()), `${w}: Edit task says it under the minutes`); await p.waitForTimeout(200); await shot('edit');
    await box.fill('45'); ok(!(await n.isVisible()), `${w}: gone at 45`); await box.fill('75'); ok(await n.isVisible(), `${w}: back at 75`); await p.locator('.form-dialog [data-field=repeat]').last().click(); ok(await n.isVisible(), `${w}: also when it repeats`); await p.goBack(); await p.waitForTimeout(150);
    await p.evaluate(() => { openQuickAdd({ when: 'none' }); }); await box.fill('75'); ok(await n.isVisible(), `${w}: Quick add with no date`); await shot('quick'); await box.fill('20'); ok(!(await n.isVisible()), `${w}: not at 20`); await p.goBack(); await p.waitForTimeout(150);
    await p.evaluate(() => { openQuickAdd({ when: 'today' }); }); await box.fill('75'); ok(!(await n.isVisible()), `${w}: not with a date`); await p.goBack(); await p.waitForTimeout(150);
    await p.evaluate(() => showView('week')); const card = p.locator('.plan-task[data-line]', { hasText: 'Deep clean' }).first(); if (!(await card.count())) await p.locator('[data-date=unfit]').click();
    ok(/90 min.*Too long for your days/.test(await card.innerText()), `${w}: This Week says it`); await card.locator('.plan-task-name').click(); await card.scrollIntoViewIfNeeded(); await shot('week'); ok(await fits(), `${w}: This Week fits`);
    await card.locator('[data-action=split]').click(); ok(await p.evaluate(() => { const e = appData.week.entries.filter(e => e.taskId === 'r1' && !e.skipped); return e.length === 2 && e[0].day !== e[1].day && !document.querySelector('.undo-toast'); }), `${w}: split there, the parts are on two days`); await shot('weeksplit');
    ok(!errors.length, `${w}: no page errors ${errors}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
