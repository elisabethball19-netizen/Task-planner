/* Logic checks for S332: the boxes on an opened past day check a task off for that day, or take it back.
   Fixed clock (Thu 2026-12-17, week of Mon the 14th). Run from the repo root: node tests/pastboxes_check.js */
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
const LONG = 'Wash all of the bedding from every bedroom upstairs, with the pillows and the mattress covers';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(), D = '2026-12-16', NOW = '2026-12-17';
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => noteBackup({ asked: '2026-12-16' }));
    await p.evaluate(LONG => {
      commitChange('Setup', d => {
        const t = (id, name, more) => makeTask({ id, name, minutes: 10, lastDone: '2026-12-09', ...more }), set = (...days) => ({ kind: 'pinned', days, pinnedDay: days[0] });
        d.tasks = [t('trash', 'Take out trash', set(2)), t('vita', 'Vitamins', set(2, 3)), t('coffee', 'Clean coffee maker', set(2)), t('long', LONG, set(2)), t('sills', 'Downstairs windowsills', { kind: 'turn', every: 1, unit: 'week' }),
          t('plants', 'Water plants', { kind: 'turn', every: 3, unit: 'day' }), t('gift', 'Birthday gift', { repeats: false, lastDone: null, dueDate: '2026-12-16' }), t('photos', 'Sort photos', { repeats: false, lastDone: null, dueDate: null }), t('mail', 'Mail the box', { repeats: false, lastDone: null, dueDate: '2026-12-18' }), t('floors', 'Sweep floors', { kind: 'turn', every: 1, unit: 'month' }),
          t('bath', 'Baths', { ...set(2), parts: [{ id: 'up', name: 'Upstairs', lastDone: '2026-12-09' }, { id: 'down', name: 'Downstairs', lastDone: '2026-12-09' }] })];
        d.week = null;
      });
      saveQuietly(d => { d.week = makeWeekPlan(d, '2026-12-14'); const put = (id, day, more = {}) => { d.week.entries = d.week.entries.filter(e => e.taskId !== id); d.week.entries.push(newEntry({ taskId: id, day, ...more })); };
        put('sills', 2); put('plants', 2); put('gift', 2, { oneTime: true }); d.week.entries = d.week.entries.filter(e => e.taskId !== 'floors'); });
      commitChange('Company', d => { d.events.push(touch({ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-19', endDate: '2026-12-19', done: {} })); d.prepLists = [touch({ id: 'cl', kind: 'company', prep: [{ id: 'c1', name: 'Make the beds', minutes: 10, daysBefore: 3 }], keep: [] })]; });
      const line = id => appData.week.entries.find(e => e.taskId === id).id; entryDone(line('coffee')); entryDone(line('long')); doneFromLibrary('floors'); doneFromLibrary('photos'); doneFromLibrary('mail');
      saveQuietly(d => { d.week.entries.push(newEntry({ taskId: 'sills', day: 5 })); });   // planned again later, as Re-plan does
    }, LONG);
    await p.clock.setFixedTime(new Date(`${NOW}T09:00:00`)); await p.reload(); await p.click('#bottomNav [data-view=week]'); const wait = () => p.waitForTimeout(60); await wait();
    const card = p.locator('.day-card[data-day="2"]'), lists = () => card.locator('.past-list').evaluateAll(l => Object.fromEntries(l.map(x => [x.querySelector('p').textContent, [...x.querySelectorAll('li')].map(i => i.textContent.trim())])));
    const box = name => card.locator('.past-item', { hasText: name }).locator('.past-item-mark'), count = () => card.locator('.past-day-count').innerText(), undo = async () => { await p.click('#undo'); await wait(); };
    const raw = () => p.evaluate(() => JSON.stringify({ ...appData, changedAt: 0 })), last = id => p.evaluate(id => findTask(id).lastDone, id), open = id => p.evaluate(id => appData.week.entries.filter(e => e.taskId === id && !e.done && !e.skipped).map(e => e.day).join(), id);
    await card.locator('.past-day-toggle').click(); await wait(); const was = await lists(), n0 = await count();
    ok(was.Completed.length === 5 && was['Not completed'].length === 8 && n0.startsWith('5 of 13'), `${T}: opened, every row is there (${n0}) ${JSON.stringify(was)}`);
    ok(await card.locator('.past-list .done-check').count() === 13 && await card.locator('.past-list .done-check:checked').count() === 5, `${T}: checked boxes under Completed, empty ones under Not completed`);
    await p.screenshot({ path: `${shots}/${T}-pastboxes-360.png`, fullPage: true });
    await p.setViewportSize({ width: 360, height: 1500 }); await card.screenshot({ path: `${shots}/${T}-pastboxes-card.png` }); await p.setViewportSize({ width: 360, height: 800 });
    ok(new Set(await card.locator('.past-item-mark').evaluateAll(l => l.map(x => Math.round(x.getBoundingClientRect().left)))).size === 1 && !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${T}: in one column, no sideways scroll`);
    const w0 = await raw(); await card.locator('.past-item', { hasText: 'Take out trash' }).locator('span').last().click(); await wait(); ok(await raw() === w0, `${T}: a tap on the name changes nothing`);
    // Checked: a task that moved on to today
    await box('Take out trash').click(); await wait();
    ok((await lists()).Completed.includes('Take out trash') && !(await lists())['Not completed'].includes('Take out trash') && (await count()).startsWith('6 of 13') && await last('trash') === D && await open('trash') === '' && await card.locator('.past-day-toggle').getAttribute('aria-expanded') === 'true', `${T}: checked, it is done that day and gone from today; the day stays open`);
    await undo(); ok(await raw() === w0, `${T}: Undo`); await p.click('#redo'); await wait(); await box('Take out trash').click(); await wait();
    ok((await count()) === n0 && await last('trash') === '2026-12-09' && await open('trash') === '3', `${T}: unchecked again, it is back on today with its old date`); await undo(); await undo();
    // Its own turn on Thursday stays
    await box('Vitamins').click(); await wait(); ok(await last('vita') === D && await open('vita') === '3' && (await lists()).Completed.includes('Vitamins'), `${T}: Thursday's own turn stays`);
    await box('Vitamins').click(); await wait(); ok(await last('vita') === '2026-12-09' && await open('vita') === '3' && (await lists())['Not completed'].includes('Vitamins'), `${T}: and unchecked it is missed again`); await undo(); await undo();
    await p.evaluate(() => entryDone(appData.week.entries.find(e => e.taskId === 'vita').id)); await wait(); await box('Vitamins').click(); await wait();
    ok(await last('vita') === NOW && await p.evaluate(() => appData.doneLog.filter(l => l.taskId === 'vita').map(l => l.date).sort().join()) === `${D},${NOW}`, `${T}: both days done, the last date stays the later one`);
    await p.evaluate(() => entryNotDone(appData.week.entries.find(e => e.taskId === 'vita').id)); await wait(); ok(await last('vita') === D, `${T}: Thursday's taken back leads to Wednesday`); await undo();
    await box('Vitamins').click(); await wait(); await p.evaluate(() => entryNotDone(appData.week.entries.find(e => e.taskId === 'vita').id)); ok(await last('vita') === '2026-12-09', `${T}: Wednesday's taken back first leads to the one before`); await undo(); await undo(); await undo(); await undo();
    ok(await raw() === w0, `${T}: all undone`);
    // About every
    await box('windowsills').click(); await wait(); ok(await last('sills') === D && await open('sills') === '', `${T}: an About every task planned again on Saturday for the same turn is gone there`);
    await box('windowsills').click(); await wait(); ok(await last('sills') === '2026-12-09' && await open('sills') === '2,5', `${T}: and back when unchecked`); await undo(); await undo();
    await box('Water plants').click(); await wait(); ok(await last('plants') === D && !['3', '4'].includes(await open('plants')), `${T}: every 3 days, nothing sooner than its time`); await undo();
    // One-time, steps, a job
    await box('Birthday gift').click(); await wait(); ok(await last('gift') === D && await open('gift') === '', `${T}: a one-time task is finished`); await box('Birthday gift').click(); await wait(); ok(await last('gift') === null && await open('gift') === '3', `${T}: and waits on today again`); await undo(); await undo();
    await box('Baths: Upstairs').click(); await wait(); ok(await p.evaluate(D => { const t = findTask('bath'); return t.parts[0].lastDone === D && t.parts[1].lastDone === '2026-12-09'; }, D) && (await lists())['Not completed'].includes('Baths: Downstairs'), `${T}: one step by itself`); await undo();
    await box('Make the beds').click(); await wait(); ok((await lists()).Completed.includes('Make the beds (Grandma)') && await p.evaluate(() => Object.values(appData.events[0].done).join()) === D, `${T}: a visit's job, for that day`); await box('Make the beds').click(); await wait(); ok((await count()) === n0, `${T}: and back`); await undo(); await undo();
    // Unchecked
    await box('Clean coffee maker').click(); await wait(); ok((await lists())['Not completed'].includes('Clean coffee maker') && (await count()).startsWith('4 of 13') && await last('coffee') === '2026-12-09' && await open('coffee') === '3', `${T}: unchecked, it wasn't done and waits on today`); await undo();
    await box('Sweep floors').click(); await wait(); ok((await count()).startsWith('4 of 12') && await last('floors') === '2026-12-09' && await open('floors') === '', `${T}: one never planned for that day goes back to Tasks`); await undo(); ok(await raw() === w0, `${T}: Undo`);
    for (const [name, id] of [['Sort photos', 'photos'], ['Mail the box', 'mail']]) { await box(name).click(); await wait(); ok(await open(id) === '3' && (await lists())['Not completed'].includes(name) && await count() === n0.replace(/^5/, '4').replace(/\d+ minutes/, m => `${parseInt(m) - 10} minutes`) && await last(id) === null && await p.evaluate(([id, NOW]) => findTask(id).dueDate === NOW, [id, NOW]), `${T}: ${id}, a one-time task without a line or planned for later goes on today`); await box(name).click(); await wait(); ok(await open(id) === '' && await last(id) === D && await count() === n0, `${T}: and checked again`); await undo(); await undo(); }
    // Moved on, then checked off or left out today
    await p.evaluate(() => { entryDone(appData.week.entries.find(e => e.taskId === 'trash').id); entrySkip(appData.week.entries.find(e => e.taskId === 'gift').id); }); await wait();
    await box('Take out trash').click(); await wait(); await box('Birthday gift').click(); await wait();
    ok(await p.evaluate(() => appData.doneLog.filter(l => l.taskId === 'trash').map(l => l.date).join()) === D && await last('trash') === D && await last('gift') === D && await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'gift' && !e.moveTo && e.done).length) === 1, `${T}: the same turn is done once, on the day she checks`);
    for (let i = 0; i < 4; i++) await undo(); ok(await raw() === w0, `${T}: all undone`);
    // S335: an About every task unchecked comes back this week; own data, a phone kept as it was after
    const place = opts => p.evaluate(({ D, NOW, opts }) => {
      const d = clone(appData), t = (id, more) => makeTask({ id, name: id, minutes: 30, kind: 'turn', every: 1, unit: 'week', lastDone: '2026-12-06', ...more });
      d.events = []; d.doneLog = []; d.settings.dayTimes = { on: true, minutes: Array(7).fill(30) }; d.settings.dayKinds = {};
      d.tasks = [t('me', { lastDone: D, ...opts.me }), t('fresh', { every: 1, unit: 'month', lastDone: '2026-11-17' }), t('old', { lastDone: '2026-11-20' }), t('set', { kind: 'pinned', days: [4], pinnedDay: 4 }), t('must', { mustDo: true, every: 1, unit: 'month', lastDone: '2026-11-17' }), t('mine', { every: 1, unit: 'month', lastDone: '2026-11-25' })];
      const e = (id, day, more) => newEntry({ taskId: id, day, ...more }), l = { id: 'L', taskId: 'me', partId: null, date: D, minutes: 30, everyDay: false, prevLastDone: opts.last || '2026-12-06' }; d.doneLog.push(l); if (opts.later) { d.doneLog.push({ ...l, id: 'L2', date: NOW, prevLastDone: D }); d.tasks[0].lastDone = NOW; }
      d.week = { ...d.week, unfit: [], madeRoom: [], shifted: [], entries: [...(opts.loose ? [] : [e('me', 2, { done: true, doneDate: D, doneLogId: 'L' })]), e('must', 3), e('set', 4), e('mine', 5, { picked: true }), ...(opts.room ? [] : [e(opts.instead || 'fresh', 6)])] };
      const at = id => d.week.entries.filter(x => x.taskId === id && !x.done && !x.skipped).map(x => x.day).join(), was = JSON.stringify(d.week.entries.map(x => [x.taskId, x.day, x.done]).sort());
      pastUndone(d, 'me', null, D, NOW); settleTurns(d, NOW); validateData(d); const out = { me: at('me'), fresh: at('fresh'), old: at('old'), rest: [at('must'), at('set'), at('mine')].join('|'), listed: leftOver(d).map(c => c.task.id).join() };
      if (!opts.loose) { pastDone(d, 'me', null, D, NOW); settleTurns(d, NOW); out.back = JSON.stringify(d.week.entries.map(x => [x.taskId, x.day, x.done]).sort()) === was && !d.week.madeRoom.length; } return out;
    }, { D, NOW, opts });
    const same = (r, want, msg) => ok(Object.entries(want).every(([k, v]) => r[k] === v) && r.rest === '3|4|5' && r.back !== false, `${T}: ${msg} ${JSON.stringify(r)}`);
    same(await place({ room: true }), { me: '2,6' }, 'on the day with room; checked again, it leaves there');
    same(await place({}), { me: '2,6', fresh: '', listed: 'fresh' }, 'no room: in place of the one more up to date, which is listed; checked again, that one is back');
    same(await place({ instead: 'old' }), { me: '2', old: '6' }, 'nothing more up to date: it waits');
    same(await place({ last: '2026-10-20', instead: 'fresh', me: { every: 2, unit: 'month' } }), { me: '2', fresh: '6' }, 'up to date goes by how often a task comes, not by the date');
    same(await place({ later: true, room: true }), { me: '2' }, 'done again on a later day: nothing planned');
    same(await place({ loose: true, room: true }), { me: '6' }, 'also one that was never planned for that day');
    same(await place({ loose: true, room: true, last: '2026-12-14' }), { me: '' }, 'but not before its time');
    same(await place({ room: true, me: { every: 3, unit: 'day' } }), { me: '2,6' }, 'every 3 days too');
    // Everything at once, and later days
    for (const x of was['Not completed']) { await box(x).click(); await wait(); } ok((await count()).startsWith('13 of 13') && !(await lists())['Not completed'], `${T}: all checked`);
    await p.evaluate(() => validateData(appData)); const full = await count(); await p.clock.setFixedTime(new Date('2026-12-19T09:00:00')); await p.reload(); await p.click('#bottomNav [data-view=week]'); await wait(); await card.locator('.past-day-toggle').click(); await wait(); ok(await count() === full, `${T}: the same after a restart two days on`);
    ok(!errors.length, `${T}: no page errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
