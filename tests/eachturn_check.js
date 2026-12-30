/* Logic checks for S250: a task linked to an exact day comes with every turn of its main task, when its own How often is under a week;
   weekly or less stays at that. `eachTurn`, `turnGap`, fillWeek, placeLinked in js/plan.js. Run from the repo root: node tests/eachturn_check.js */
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
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(5000); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); /* the Links and Steps bars open (S257; closed at first: tests/todayplain_check.js) */ await p.addInitScript(() => addEventListener('DOMContentLoaded', () => { openBoxes.has = () => true; })); await p.goto(`${base}/${page}`);
    const all = await p.evaluate(() => {
      const out = [], T0 = '2026-12-14', leads = [{ kind: 'pinned', days: [0, 3], pinnedDay: 0 }, { kind: 'pinned', days: [1, 2], pinnedDay: 1 }, { kind: 'pinned', days: [0, 2, 4], pinnedDay: 0 }, { kind: 'pinned', days: [0, 1, 2, 3, 4], pinnedDay: 0 }, { kind: 'pinned', days: [2], pinnedDay: 2 }, { every: 2, unit: 'day' }, { every: 3, unit: 'day' }, { every: 5, unit: 'day' }, { every: 1, unit: 'week' }, { kind: 'interval', every: 3, unit: 'day', startDate: T0 }, { kind: 'interval', every: 2, unit: 'day', startDate: T0 }];
      const make = (lead, link = {}, own = null) => { const d = clone(appData), x = makeTask({ name: 'N', minutes: 3 }); d.tasks = [makeTask({ id: 'L', name: 'L', minutes: 10, ...lead })]; d.week = null; ensureWeek(d, T0); saveLinkRows(d, d.tasks[0], [], [{ kind: 'follow', other: x.id, otherPart: null, part: null, roughly: false, days: 0, before: false, ...link, fresh: x }], T0); if (own) { Object.assign(d.tasks[1], own); d.week = null; ensureWeek(d, T0); } return [d, x.id]; };
      const run = ([d, id], shift = 0, replan = false) => { const A = [], B = []; let twice = 0; for (let i = 0; i < 70; i++) { const day = addDays(T0, i); ensureWeek(d, day); if (replan) d.week = replanWeek(d, d.week, day); const k = daysBetween(d.week.weekStart, day), on = t => d.week.entries.filter(e => e.taskId === t && e.day === k && !e.skipped && !e.done); const a = on('L'), b = on(id); if (b.length > 1) twice++; if (a.length) A.push(i); if (b.length) B.push(i - shift); for (const e of [...a, ...b]) { e.done = true; d.tasks.find(q => q.id === e.taskId).lastDone = day; } } return { A, B, twice }; };
      for (const lead of leads) for (const replan of [false, true]) { const r = run(make(lead), 0, replan); if (r.A.join() !== r.B.join() || r.twice) out.push([lead, 'same day', replan, r]); }
      for (const [days, before] of [[1, false], [1, true]]) for (const lead of leads.slice(0, 3)) { const s = before ? -1 : 1, r = run(make(lead, { days, before }), s), want = r.A.filter(i => i + s >= 0 && i + s < 70); if (want.some(i => !r.B.includes(i)) || r.B.some(i => i >= 0 && i < 69 && !r.A.includes(i)) || r.twice) out.push([lead, days, before, r]); }
      const weekly = run(make(leads[2], {}, { every: 1, unit: 'week' })), five = run(make(leads[3], {}, { every: 3, unit: 'day' }));
      return { out, weekly: weekly.B.length, five: five.B.length, gaps: Math.min(...five.B.slice(1).map((x, i) => x - five.B[i])) };
    });
    ok(!all.out.length, `${N}: ten weeks, on every day of its main task, also planned anew each day ${JSON.stringify(all.out.slice(0, 2)).slice(0, 700)}`);
    ok(all.weekly === 10, `${N}: a weekly one stays weekly (${all.weekly})`); ok(all.gaps >= 2 && all.five >= 15 && all.five <= 28, `${N}: every 3 days on a five-day task keeps about 3 days apart (${all.five}, ${all.gaps})`);
    // On the page: Not this week, Reschedule, Done early, Undo, Next week
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.tasks.push(makeTask({ id: 's', name: 'Feed sourdough', minutes: 10, kind: 'pinned', days: [0, 3], pinnedDay: 0, lastDone: '2026-12-10' })); }); refreshWeek(); const x = makeTask({ id: 'j', name: 'Wash the jar', minutes: 3 }); commitChange('Link task', d => saveLinkRows(d, d.tasks[0], [], [{ kind: 'follow', other: 'j', otherPart: null, part: null, roughly: false, days: 0, before: false, fresh: x }], todayString())); });
    const days = () => p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'j').map(e => e.day + (e.skipped ? 'x' : '') + (e.done ? 'd' : '')).join()), start = await days();
    ok(start === '0,3', `${N}: linked now, on both days at once (${start})`); ok(await p.evaluate(() => previewNextWeek(appData, todayString()).entries.filter(e => e.taskId === 'j').map(e => e.day).join()) === '0,3', `${N}: and next week`);
    await p.evaluate(() => { const e = appData.week.entries.find(e => e.taskId === 's' && e.day === 3); commitChange('m', d => moveEntry(d, e.id, 5, todayString())); }); ok(await days() === '0,5', `${N}: moving Thursday's feeding takes only its own jar along (${await days()})`); await p.evaluate(() => undoChange()); ok(await days() === start, `${N}: Undo`);
    await p.evaluate(() => { const e = appData.week.entries.find(e => e.taskId === 'j' && e.day === 0); commitChange('d', d => { const x = d.week.entries.find(o => o.id === e.id); x.done = true; d.tasks.find(t => t.id === 'j').lastDone = todayString(); d.week = replanWeek(d, d.week, todayString()); }); }); ok(await days() === '0d,3', `${N}: done today, Thursday's stays when the week is planned anew (${await days()})`);
    await p.evaluate(() => commitChange('s', d => { d.week.entries.find(o => o.taskId === 'j' && o.day === 3).skipped = true; d.week = replanWeek(d, d.week, todayString()); })); ok(await days() === '0d,3x', `${N}: left out on Thursday, it isn't put back (${await days()})`);
    await p.evaluate(() => { undoChange(); showView('week'); }); await p.waitForTimeout(150); await p.screenshot({ path: `${shots}/${N}-eachturn-360.png` });
    ok(!errors.length, `${N}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
