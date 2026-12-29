/* S226 A line ticked before its day gives that day its room back: Re-plan uses it, and what is due and waiting fills it right away
   (`doneBefore`, `timeDay`, `settleFreed` in js/plan.js, run by commitChange). Fixed clock: Tuesday Dec 29, her week starts on Tuesday.
   Run from the repo root: node tests/freed_check.js */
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
  const page = async (tasks, f = {}) => {
    const p = await (await browser.newContext({ viewport: { width: 360, height: 760 } })).newPage(); p.on('pageerror', e => ok(false, 'page error: ' + e.message));
    await p.clock.setFixedTime(new Date('2026-12-29T09:00:00')); await p.goto(`${base}/test.html`);
    await p.evaluate(({ tasks, f }) => {
      const T = x => makeTask({ name: x.id, minutes: 20, every: 1, unit: 'month', lastDone: null, ...x });
      const s = { ...emptyData().settings, weekStartDay: 1, ...(f.own ? { dayTimes: { on: true, minutes: Array(7).fill(f.own) } } : {}) };
      window.DAY = d => appData.week.entries.filter(e => e.day === d && !e.skipped);
      window.show = d => DAY(d).map(e => e.taskId + (e.done ? '*' : '')).sort().join(' ');
      commitChange('seed', d => { Object.assign(d, { tasks: tasks.map(T), settings: s, week: null, ...(f.data || {}) }); ensureWeek(d, '2026-12-29'); });
    }, { tasks, f });
    return p;
  };
  const many = (n, x = {}) => Array.from({ length: n }, (_, i) => ({ id: 'm' + String(i).padStart(2, '0'), ...x }));
  const fixed = (id, day, x = {}) => ({ id, kind: 'pinned', days: [day], pinnedDay: day, minutes: 40, ...x });
  const wed = 1, load = (p, d) => p.evaluate(d => DAY(d).filter(e => !e.done).reduce((n, e) => n + entryMinutes(appData, e), 0), d);
  {
    // As in her pictures: an hour a day, many tasks waiting. Wednesday's done on Tuesday.
    const p = await page(many(40), { own: 60 }); ok(await p.evaluate(() => appData.week.weekStart) === '2026-12-29', 'the week starts on Tuesday');
    ok(await load(p, wed) === 60, 'Wednesday starts full');
    const was = await p.evaluate(() => [0, 2, 3, 4, 5, 6].map(show).join('|')), one = await p.evaluate(() => { const id = DAY(1)[0].id; entryDone(id); return id; });
    ok(await load(p, wed) === 60, 'one ticked early: another takes its time');
    ok(await p.evaluate(() => [0, 2, 3, 4, 5, 6].map(show).join('|')) === was, 'nothing on the other days moved');
    ok(await p.evaluate(id => DAY(1).filter(e => e.fills === id).length, one) === 1, 'the new line knows which one it came for');
    await p.evaluate(id => entryNotDone(id), one); ok(await load(p, wed) === 60 && await p.evaluate(() => !appData.week.entries.some(e => e.fills)), 'unticked: the one that came goes again');
    await p.evaluate(id => entryDone(id), one); await p.evaluate(() => undoChange()); ok(await load(p, wed) === 60 && await p.evaluate(() => !appData.week.entries.some(e => e.fills || e.done)), 'Undo takes both back in one step');
    await p.evaluate(() => DAY(1).map(e => e.id).forEach(id => entryDone(id))); ok(await load(p, wed) === 60 && await p.evaluate(() => DAY(1).filter(e => e.done).length) === 3, 'all of Wednesday done early: Wednesday is filled again');
    // Re-plan with only what a version before this one left: done lines and no new ones.
    await p.evaluate(() => saveQuietly(d => { d.week.entries = d.week.entries.filter(e => !e.fills); d.week = replanWeek(d, d.week, '2026-12-29'); }));
    ok(await load(p, wed) === 60, 'Re-plan fills Wednesday (her report: 20 minutes on it with 24 tasks waiting)');
    ok(await load(p, 0) === 0, 'Re-plan puts nothing more on today, which took that time');
  }
  {
    // Late ones first, then new ones; nothing that isn't due, no one-time tasks.
    const p = await page([fixed('wed', 2), ...[1, 3, 4, 5, 6, 0].map(d => fixed('x' + d, d, { minutes: 60 })), { id: 'new', minutes: 40 }, { id: 'late', minutes: 40, lastDone: '2026-11-01' }, { id: 'fresh', minutes: 40, lastDone: '2026-12-27' }, { id: 'some', repeats: false, kind: 'once', minutes: 10 }], { own: 60 });
    await p.evaluate(() => { appData.week.entries.filter(e => e.taskId === 'wed').forEach(e => entryDone(e.id)); });
    ok(await p.evaluate(() => show(1)) === 'late wed*', `the late one comes, not the new, the fresh or the one-time one (${await p.evaluate(() => show(1))})`);
  }
  {
    const p = await page([fixed('wed', 2), ...[1, 3, 4, 5, 6, 0].map(d => fixed('x' + d, d, { minutes: 60 })), { id: 'fresh', minutes: 40, lastDone: '2026-12-27' }], { own: 60 });
    await p.evaluate(() => entryDone(DAY(1)[0].id)); ok(await p.evaluate(() => show(1)) === 'wed*', 'nothing waiting: the day just gets lighter');
  }
  {
    // Keep apart, picked days, links, long ones.
    const p = await page([fixed('wed', 2, { minutes: 30 }), fixed('stay', 2, { minutes: 20 }), ...[1, 3, 4, 5, 6, 0].map(d => fixed('x' + d, d, { minutes: 60 })), { id: 'apart', apart: [{ taskId: 'stay' }] }, { id: 'thu', days: [3] }, { id: 'long', minutes: 45 }, { id: 'tail', link: { taskId: 'x3', roughly: false, days: 0 } }, { id: 'good', minutes: 30 }], { own: 60 });
    const before = await p.evaluate(() => show(1)); await p.evaluate(() => entryDone(DAY(1).find(e => e.taskId === 'wed').id));
    const after = await p.evaluate(() => show(1)); ok(after === 'good stay wed*', `kept apart, other days only and too long stay away (${before} -> ${after})`);
  }
  {
    // Without her own day times: no more than the time that came free.
    const p = await page(many(40)); const was = await p.evaluate(() => [plannedMinutes(appData), DAY(1).length]);
    if (was[1]) { await p.evaluate(() => entryDone(DAY(1)[0].id)); ok(await load(p, wed) <= was[1] * 20 && await p.evaluate(() => DAY(1).some(e => e.fills)), 'learned time: the free time is filled, not more'); }
    // One done on its own day or later changes nothing.
    const n = await p.evaluate(() => appData.week.entries.length); await p.evaluate(() => entryDone(DAY(0).find(e => !e.done).id)); ok(await p.evaluate(() => appData.week.entries.length) === n, 'done on its own day: nothing is added');
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
