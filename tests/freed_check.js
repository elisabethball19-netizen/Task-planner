/* S226 A line ticked before its day gives that day its room back, and Re-plan uses it. S238: the day itself stays as it is and says
   '40 min open · Fill it'; a tap brings in what is due and waiting (`timeDay`, `freedRoom`, `fillFreed` in js/plan.js, `fillLine` in js/week.js).
   Fixed clock: Tuesday Dec 29, her week starts on Tuesday.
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
    await p.click('[data-view="week"]');
    return p;
  };
  const many = (n, x = {}) => Array.from({ length: n }, (_, i) => ({ id: 'm' + String(i).padStart(2, '0'), ...x }));
  const fixed = (id, day, x = {}) => ({ id, kind: 'pinned', days: [day], pinnedDay: day, minutes: 40, ...x });
  const line = (p, day = 1) => p.evaluate(day => { renderView(); return document.querySelector(`.day-card[data-day="${day}"] .day-fill`)?.innerText || ''; }, day);
  const fill = async (p, day = 1) => { const t = await line(p, day); if (t) await p.click(`.day-card[data-day="${day}"] .day-fill`); return t; };
  const wed = 1, load = (p, d) => p.evaluate(d => DAY(d).filter(e => !e.done).reduce((n, e) => n + entryMinutes(appData, e), 0), d);
  {
    // As in her pictures: an hour a day, many tasks waiting. Wednesday's done on Tuesday.
    const p = await page(many(40), { own: 60 }); ok(await p.evaluate(() => appData.week.weekStart) === '2026-12-29', 'the week starts on Tuesday');
    ok(await load(p, wed) === 60, 'Wednesday starts full');
    const was = await p.evaluate(() => [0, 2, 3, 4, 5, 6].map(show).join('|')), one = await p.evaluate(() => { const id = DAY(1)[0].id; entryDone(id); return id; });
    ok(await load(p, wed) === 40, 'one ticked early: nothing comes by itself'); ok(await line(p) === '20 min open · Fill it', `Wednesday says so (${await line(p)})`);
    ok(await p.evaluate(() => document.querySelectorAll('.day-fill').length) === 1, 'no other day has the line'); await p.screenshot({ path: shots + '/fill-line.png', fullPage: true });
    const box = await p.evaluate(() => { const r = document.querySelector('.day-fill').getBoundingClientRect(); return [r.height >= 44, document.documentElement.scrollWidth <= 360].join(); }); ok(box === 'true,true', 'easy to tap, nothing sideways');
    await fill(p); ok(await load(p, wed) === 60 && await line(p) === '', 'Fill it: a waiting one takes the time and the line goes'); ok(!await p.evaluate(() => document.querySelector('.undo-toast')), 'no message');
    await p.evaluate(() => undoChange()); ok(await load(p, wed) === 40 && await line(p) !== '', 'Undo takes it off again'); await fill(p);
    ok(await p.evaluate(() => [0, 2, 3, 4, 5, 6].map(show).join('|')) === was, 'nothing on the other days moved');
    ok(await p.evaluate(id => DAY(1).filter(e => e.fills === id).length, one) === 1, 'the new line knows which one it came for');
    await p.evaluate(id => entryNotDone(id), one); ok(await load(p, wed) === 60 && await p.evaluate(() => !appData.week.entries.some(e => e.fills)), 'unticked: the one that came goes again');
    ok(await line(p) === '', 'and so does the line'); await p.evaluate(id => entryDone(id), one); await p.evaluate(() => undoChange()); ok(await load(p, wed) === 60 && await p.evaluate(() => !appData.week.entries.some(e => e.fills || e.done)), 'Undo takes the tick back');
    await p.evaluate(() => DAY(1).map(e => e.id).forEach(id => entryDone(id))); ok(await load(p, wed) === 0 && await line(p) === '60 min open · Fill it', 'all of Wednesday done early: an empty day that can be filled');
    await p.click('[data-view="today"]'); await p.evaluate(() => { comingDay = '2026-12-30'; renderView(); }); ok(await p.evaluate(() => document.querySelector('.coming-day .day-fill')?.innerText) === '60 min open · Fill it', 'the same line on the day open under Coming up'); await p.screenshot({ path: shots + '/fill-coming.png', fullPage: true });
    await p.click('.coming-day .day-fill'); ok(await load(p, wed) === 60, 'and it fills there too'); await p.evaluate(() => undoChange()); await p.click('[data-view="week"]');
    await p.evaluate(() => { commitChange('x', d => { d.settings.showMinutes = false; }); }); ok(await line(p) === 'Time open · Fill it', 'without minutes on screen: no number'); await p.evaluate(() => undoChange());
    await p.clock.setFixedTime(new Date('2026-12-30T08:00:00')); ok(await line(p) === '60 min open · Fill it', 'still there the next morning, when Wednesday is today'); await p.clock.setFixedTime(new Date('2026-12-31T08:00:00')); ok(await line(p) === '', 'gone once the day is over'); await p.clock.setFixedTime(new Date('2026-12-29T09:00:00'));
    // Re-plan with only what a version before this one left: done lines and no new ones.
    await p.evaluate(() => saveQuietly(d => { d.week.entries = d.week.entries.filter(e => !e.fills); d.week = replanWeek(d, d.week, '2026-12-29'); }));
    ok(await load(p, wed) === 60, 'Re-plan fills Wednesday (her report: 20 minutes on it with 24 tasks waiting)');
    ok(await load(p, 0) === 0, 'Re-plan puts nothing more on today, which took that time');
  }
  {
    // Late ones first, then new ones; nothing that isn't due, no one-time tasks.
    const p = await page([fixed('wed', 2), ...[1, 3, 4, 5, 6, 0].map(d => fixed('x' + d, d, { minutes: 60 })), { id: 'new', minutes: 40 }, { id: 'late', minutes: 40, lastDone: '2026-11-01' }, { id: 'fresh', minutes: 40, lastDone: '2026-12-27' }, { id: 'some', repeats: false, kind: 'once', minutes: 10 }], { own: 60 });
    await p.evaluate(() => saveQuietly(d => { d.week.entries = d.week.entries.filter(e => e.taskId !== 'late' && e.taskId !== 'some'); }));
    await p.evaluate(() => { appData.week.entries.filter(e => e.taskId === 'wed').forEach(e => entryDone(e.id)); }); await fill(p);
    ok(await p.evaluate(() => show(1)) === 'late wed*', `the late one comes, not the new, the fresh or the one-time one (${await p.evaluate(() => show(1))})`);
  }
  {
    const p = await page([fixed('wed', 2), ...[1, 3, 4, 5, 6, 0].map(d => fixed('x' + d, d, { minutes: 60 })), { id: 'fresh', minutes: 40, lastDone: '2026-12-27' }], { own: 60 });
    await p.evaluate(() => entryDone(DAY(1)[0].id)); ok(await fill(p) === '' && await p.evaluate(() => show(1)) === 'wed*', 'nothing waiting, no line: the day just gets lighter');
  }
  {
    // Nothing due waiting: a one-time task without a date, one a tap, the pinned one first; not ones with a date, on a list, or too long.
    const one = (id, x = {}) => ({ id, kind: 'once', repeats: false, minutes: 15, ...x });
    const p = await page([fixed('wed', 2), ...[1, 3, 4, 5, 6, 0].map(d => fixed('x' + d, d, { minutes: 60 })), one('long', { minutes: 70, pinTop: true }), one('box'), one('listed'), one('dated', { dueDate: '2027-01-20' }), one('pin', { pinTop: true }), { id: 'late', minutes: 10, lastDone: '2026-11-01', paused: true }], { own: 60, data: { todoLists: [{ id: 'l', name: 'L', taskIds: ['listed'], changedAt: 1 }] } });
    await p.evaluate(() => saveQuietly(d => { d.week.entries = d.week.entries.filter(e => !e.spare); })); await p.evaluate(() => entryDone(DAY(1).find(e => e.taskId === 'wed').id));
    ok(await fill(p) === '60 min open · Fill it' && await p.evaluate(() => show(1)) === 'pin wed*', `one-time: the pinned one first (${await p.evaluate(() => show(1))})`);
    ok(await p.evaluate(() => { const e = DAY(1).find(e => e.taskId === 'pin'); return e.spare && e.oneTime && document.querySelector('.day-card[data-day="1"]').innerText.includes('If there’s time'); }), 'it says If there’s time, as others do');
    ok(await fill(p) === '45 min open · Fill it' && await p.evaluate(() => show(1)) === 'box pin wed*', 'a second tap brings the next'); ok(await line(p) === '', 'then nothing is left that fits: no line');
    await p.evaluate(() => { commitChange('x', d => { d.week.entries = d.week.entries.filter(e => !e.spare); d.tasks.find(t => t.id === 'late').paused = false; }); });
    await fill(p); ok(await p.evaluate(() => show(1)) === 'late wed*', 'something due goes before the pinned one');
  }
  {
    // S241 (her pictures 2026-12-30 11:07 AM): Not this week opens its time too, with or without an early tick; never the same task again; restoring takes it back.
    const p = await page([fixed('wed', 2, { minutes: 24 }), fixed('sweep', 2, { minutes: 10 }), fixed('sills', 2, { minutes: 20 }), ...[1, 3, 4, 5, 6, 0].map(d => fixed('x' + d, d, { minutes: 60 })), ...many(9, { minutes: 5 })], { own: 60 });
    await p.evaluate(() => saveQuietly(d => { d.week.entries = d.week.entries.filter(e => e.taskId[0] !== 'm'); }));
    const id = t => p.evaluate(t => appData.week.entries.find(e => e.taskId === t).id, t), skip = async t => p.evaluate(i => entrySkip(i), await id(t));
    ok(await line(p) === '', 'nothing ticked or taken off: no line'); await skip('sweep'); ok(await line(p) === '16 min open · Fill it', `Not this week alone: its 10 min and the 6 that were open (${await line(p)})`);
    await p.evaluate(() => undoChange()); ok(await line(p) === '', 'Undo: no line'); await p.evaluate(i => entryDone(i), await id('wed')); ok(await line(p) === '30 min open · Fill it', 'one ticked early'); await skip('sweep'); ok(await line(p) === '40 min open · Fill it', `then one taken off: its time is added (${await line(p)})`);
    ok(await p.evaluate(() => ['.day-fill', '.plan-task + .plan-task'].map(s => getComputedStyle(document.querySelector('.day-card[data-day="1"] ' + s)).borderImageSource).every((x, i, a) => x === a[0] && x !== 'none')), 'the line above it is straight, like the others');
    await p.evaluate(() => document.querySelector('.day-card[data-day="1"]').scrollIntoView()); await p.locator('.day-card[data-day="1"]').screenshot({ path: shots + '/fill-skip.png' });
    await fill(p); ok(await load(p, wed) === 60 && await p.evaluate(() => !DAY(1).some(e => e.taskId === 'sweep')), 'Fill it fills all of it, not with the one she took off');
    await p.evaluate(i => { commitChange('Restore task', d => restoreLines(d, [i], todayString())); }, await id('sweep')); ok(await load(p, wed) <= 60 && await p.evaluate(() => DAY(1).some(e => e.taskId === 'sweep')), `Restore task takes its time back (${await load(p, wed)} min)`);
  }
  {
    // The same without her own day times; a re-plan gives that time away, so it isn't offered twice.
    const p = await page(many(40)); const n = await load(p, wed); await p.evaluate(() => entrySkip(DAY(1)[0].id)); ok(await line(p) === '20 min open · Fill it', `learned time: just what came free (${n}, ${await line(p)})`);
    await fill(p); ok(await load(p, wed) === n && await line(p) === '', 'filled once'); await p.evaluate(() => undoChange()); await p.evaluate(() => replan()); ok(await line(p) === '', 'after Re-plan: no line');
  }
  {
    // Keep apart, picked days, links, long ones.
    const p = await page([fixed('wed', 2, { minutes: 30 }), fixed('stay', 2, { minutes: 20 }), ...[1, 3, 4, 5, 6, 0].map(d => fixed('x' + d, d, { minutes: 60 })), { id: 'apart', apart: [{ taskId: 'stay' }] }, { id: 'thu', days: [3] }, { id: 'long', minutes: 45 }, { id: 'tail', link: { taskId: 'x3', roughly: false, days: 0 } }, { id: 'good', minutes: 30 }], { own: 60 });
    const before = await p.evaluate(() => show(1)); await p.evaluate(() => entryDone(DAY(1).find(e => e.taskId === 'wed').id)); await fill(p);
    const after = await p.evaluate(() => show(1)); ok(after === 'good stay wed*', `kept apart, other days only and too long stay away (${before} -> ${after})`);
  }
  {
    // Without her own day times: no more than the time that came free.
    const p = await page(many(40)); const was = await p.evaluate(() => [plannedMinutes(appData), DAY(1).length]);
    if (was[1]) { await p.evaluate(() => entryDone(DAY(1)[0].id)); await fill(p); ok(await load(p, wed) <= was[1] * 20 && await p.evaluate(() => DAY(1).some(e => e.fills)), 'learned time: the free time is filled, not more'); }
    // One done on its own day or later changes nothing.
    const n = await p.evaluate(() => appData.week.entries.length); await p.evaluate(() => entryDone(DAY(0).find(e => !e.done).id)); ok(await p.evaluate(() => appData.week.entries.length) === n, 'done on its own day: nothing is added'); ok(await line(p, 0) === '', 'and no line there');
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
