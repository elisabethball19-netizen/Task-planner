/* S390 Deleting, moving or shortening plans fills the time they took on a day of this week again, in the same step (`planTimes`,
   `fillAfterPlans`, `waitingLines` in js/plan.js, entry.easedFrom). Fixed clock: Tuesday Dec 29, the week starts on Tuesday; Saturday = day 4.
   Run from the repo root: node tests/planfill_check.js */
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
    await p.click('[data-view="week"]');
    return p;
  };
  const many = (n, x = {}) => Array.from({ length: n }, (_, i) => ({ id: 'm' + String(i).padStart(2, '0'), ...x }));
  const sat = 4, load = (p, d = sat) => p.evaluate(d => DAY(d).reduce((n, e) => n + entryMinutes(appData, e), 0), d), all = p => p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(show).join('|'));
  const visit = (x = {}) => ({ id: 'ball', kind: 'company', name: 'Ball family', date: '2027-01-02', endDate: '2027-01-02', repeat: 'none', guests: 5, done: {}, extraPrep: [{ id: 'snacks', name: 'Shop for snacks', minutes: 30, daysBefore: 0 }], changedAt: 1, ...x });
  const gone = p => p.evaluate(() => commitChange('Delete plan', d => removeEvents(d, d.events.map(e => e.id))));
  const noTwins = p => p.evaluate(() => { const k = appData.week.entries.filter(e => !e.skipped).map(e => `${e.day}:${e.taskId}:${e.partId}`); return new Set(k).size === k.length; });
  {
    const p = await page(many(40), { own: 60, data: { events: [visit()] } }); const before = await load(p), others = await p.evaluate(() => [0, 1, 2, 3, 5, 6].map(show).join('|'));
    ok(before < 60, `the visit takes time on Saturday (${before} min of tasks)`); await gone(p);
    ok(await load(p) === 60, `deleted: Saturday fills up again (${await load(p)} min)`); ok(await p.evaluate(w => w.split('|').every((t, i) => t.split(' ').every(x => !x || show([0, 1, 2, 3, 5, 6][i]).includes(x))), others), 'nothing already on another day moved (days its prep was on fill too)'); ok(await noTwins(p), 'nothing twice on a day');
    await p.evaluate(() => undoChange()); ok(await load(p) === before && await p.evaluate(() => appData.events.length) === 1, 'one Undo brings the visit back and takes the new tasks off'); await p.evaluate(() => redoChange()); ok(await load(p) === 60, 'Redo');
  }
  {
    // Made while the week was already planned: what left the day for it comes back.
    const p = await page(many(40), { own: 60 }), was = await all(p), add = x => p.evaluate(x => commitChange('Add plan', d => { const t = planTimes(d); d.events = [x]; easeBusyDays(d, todayString()); fillAfterPlans(d, t, todayString()); }), x);
    await add({ id: 'a', kind: 'busy', name: 'Dentist', date: '2027-01-02', endDate: null, repeat: 'none', busy: 'day', done: {}, changedAt: 1 });
    ok(await load(p) === 0, 'an all day appointment empties Saturday'); await gone(p); ok(await load(p) === 60, 'deleted: full again'); ok(await all(p) === was, 'with the same tasks as before');
    ok(await p.evaluate(() => !appData.week.entries.some(e => e.day === 4 && (e.picked || e.moveTo || e.easedFrom))), 'and they are the app’s own lines again');
    await add({ id: 'a', kind: 'busy', name: 'Dentist', date: '2027-01-02', endDate: null, repeat: 'none', busy: 'day', done: {}, changedAt: 1 });
    await p.evaluate(() => commitChange('Edit plan', d => { const t = planTimes(d); d.events[0].date = '2027-01-10'; easeBusyDays(d, todayString()); fillAfterPlans(d, t, todayString()); })); ok(await load(p) === 60, 'moved to a later week: Saturday fills too');
  }
  {
    // The window itself: shorter, then deleted with the trash.
    const p = await page(many(40), { own: 60, data: { events: [{ id: 'a', kind: 'busy', name: 'Dentist', date: '2027-01-02', endDate: null, repeat: 'none', busy: 30, start: '10:00', end: '10:30', done: {}, changedAt: 1 }] } });
    const was = await load(p); ok(was <= 40, `30 minutes taken (${was})`); await p.evaluate(() => openEventDialog(findEvent('a'))); await p.waitForTimeout(150); await p.click('button[aria-label="Delete"]'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => appData.events.length) === 0 && await load(p) === 60, 'deleted in its window: filled');
  }
  {
    // Ticking a prep task frees nothing; a day off and a day gone by stay empty; nothing due waiting = nothing comes.
    const p = await page(many(40), { own: 60, data: { events: [visit()] } }), was = await all(p); await p.evaluate(() => commitChange('tick', d => { d.events[0].done['snacks@2027-01-02'] = '2026-12-29'; })); ok(await all(p) === was, 'a ticked prep task brings nothing in');
    const q = await page(many(40), { own: 60, data: { events: [visit()] } }); await q.evaluate(() => commitChange('off', d => { d.settings.dayKinds = { dates: { '2027-01-02': 'off' } }; d.week.entries = d.week.entries.filter(e => e.day !== 4); })); await gone(q); ok(await load(q) === 0, 'Don’t schedule anything: stays empty');
    const r = await page(many(2), { own: 60, data: { events: [visit()] } }), w = await all(r); await gone(r); ok(await all(r) === w, 'nothing waiting: nothing comes, nothing moves');
    const s = await page(many(40), { data: { events: [visit()] } }), x = await load(s); await gone(s); ok(await load(s) >= x && await load(s) <= 60 && await noTwins(s), `without own day times: up to the time that came free (${x} to ${await load(s)})`);
  }
  await browser.close(); server.close(); console.log(failures ? failures + ' FAILED' : 'All passed'); process.exit(failures ? 1 : 0);
})();
