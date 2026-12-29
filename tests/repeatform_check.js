/* The repeat part of Quick add, New task and Edit task (S207, her pick 2026-12-28): Schedule as a drop-down in front of the
   number, and Starting, On, Ends and Active months on one line each. Saving untouched keeps every kind of task as it was,
   changing kinds, Ends, months, keyboard, Undo, and the lines at three widths and every text size.
   Run from the repo root: node tests/repeatform_check.js */
const { chromium } = require('playwright');
const { pickSched, schedOf, tapMonths } = require('./task_form.js');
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
  const seed = () => commitChange('Seed', d => { d.settings.setupDone = true; const T = o => d.tasks.push(makeTask({ name: o.id, ...o }));
    T({ id: 'turn', every: 2, unit: 'week' }); T({ id: 'turnDays', every: 3, unit: 'month', days: [0, 2], months: [3, 4, 5, 9] }); T({ id: 'must', mustDo: true });
    T({ id: 'daily', kind: 'always' }); T({ id: 'sixDays', kind: 'always', days: [0, 1, 2, 3, 4, 5] }); T({ id: 'set', kind: 'pinned', days: [1, 3], pinnedDay: 1 });
    T({ id: 'dates', kind: 'interval', every: 10, unit: 'day', startDate: '2026-12-30' }); T({ id: 'monthly', kind: 'interval', unit: 'month', startDate: '2027-01-01', monthWeeks: { weekday: 4, weeks: [1] }, until: '2028-11-29', months: [1, 2, 11, 12] });
    T({ id: 'yearly', kind: 'interval', unit: 'year', startDate: '2027-01-27', monthWeeks: { weekday: 2, weeks: [4, 5] } }); T({ id: 'once', repeats: false }); });
  for (const page of ['index.html', 'test.html']) {
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errors = []; p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(new Date('2026-12-28T10:00:00')); await p.goto(`${base}/${page}`); await p.evaluate(seed);
    const top = () => p.locator('.form-dialog').last(), f = k => top().locator(`[data-field=${k}]`), text = async k => (await f(k).innerText()).trim(), wait = (n = 150) => p.waitForTimeout(n);
    const edit = async id => { await p.evaluate(id => openTaskDialog(findTask(id)), id); await wait(); }, save = async () => { await top().locator('[data-dialog-act=save]').click(); await wait(200); }, task = id => p.evaluate(id => findTask(id), id);
    const all = () => p.evaluate(() => JSON.stringify(appData.tasks.map(t => Object.keys(t).sort().map(k => [k, t[k]]))));
    // Saved untouched, nothing changes, for every kind
    const before = await all(), kinds = {};
    for (const id of ['turn', 'turnDays', 'must', 'daily', 'sixDays', 'set', 'dates', 'monthly', 'yearly', 'once']) { await edit(id); kinds[id] = await schedOf(p); await save(); }
    ok(await all() === before, `${N}: opening and saving each kind of task changes nothing`);
    ok(JSON.stringify(kinds) === JSON.stringify({ turn: 'turn', turnDays: 'turn', must: 'turn', daily: 'days', sixDays: 'days', set: 'days', dates: 'interval', monthly: 'interval', yearly: 'interval', once: 'turn' }), `${N}: each opens on its own kind`);
    await edit('monthly'); ok(await text('sched') === 'Exactly every' && await text('start') === 'Fri, Jan 1, 2027' && await text('month-day') === 'First Friday' && await text('until') === 'Wed, Nov 29, 2028' && await text('months') === 'Nov–Feb', `${N}: the lines show what is set`);
    await f('until').click(); await wait(); await p.screenshot({ path: `${shots}/repeat-${N}-ends-never.png` }); await top().locator('[data-cal-none]').click(); await wait(200); ok(await text('until') === 'Never' && await p.locator('.form-dialog').count() === 1, `${N}: Never in the calendar takes the date away in one tap`); await save(); let t = await task('monthly'); ok(!t.until && t.monthWeeks.weeks.join() === '1' && t.startDate === '2027-01-01', `${N}: Ends back to Never, the rest stays`);
    await p.evaluate(() => undoChange()); ok((await task('monthly')).until === '2028-11-29', `${N}: Undo`);
    // Ends: opened again it starts from its date; X in the calendar keeps it
    await edit('monthly'); await f('until').click(); await wait(); ok((await top().innerText()).includes('2028'), `${N}: the calendar opens at the last date`); await top().locator('[data-dialog-act=cancel]').click(); await wait(); ok(await text('until') === 'Wed, Nov 29, 2028', `${N}: X keeps it`);
    await p.evaluate(() => commitChange('Old', d => { const t = d.tasks.find(t => t.id === 'dates'); t.startDate = '2026-09-03'; })); await edit('dates'); await f('until').click(); await wait(); ok((await top().innerText()).includes('December 2026') && await top().locator('[data-cal-none]').count() === 0, `${N}: with a start long past it opens on this month`); await p.screenshot({ path: `${shots}/repeat-${N}-ends-new.png` }); await top().locator('[data-dialog-act=cancel]').click(); await wait(); await p.screenshot({ path: `${shots}/repeat-${N}-ends-line.png` }); await p.goBack(); await wait(); await p.evaluate(() => undoChange());
    // From kind to kind and back, the number and days are kept while the window is open
    await pickSched(p, 'turn'); ok(!(await f('until').isVisible()) && !(await f('start').isVisible()) && !(await f('month-day').isVisible()) && await f('full-week').isVisible(), `${N}: About every shows only its own fields`);
    await pickSched(p, 'days'); ok(!(await f('every').isVisible()) && !(await f('unit').isVisible()) && await f('months').isVisible(), `${N}: On set days has no number`);
    await pickSched(p, 'interval'); ok(await text('month-day') === 'First Friday' && await text('until') === 'Wed, Nov 29, 2028', `${N}: back on Exactly every, its settings are still there`); await p.goBack(); await wait(); ok(await p.locator('.form-dialog').count() === 0 && (await task('monthly')).kind === 'interval', `${N}: Back changes nothing`);
    // Months: all twelve again = all year; Back in the window
    await edit('turnDays'); ok(await text('months') === 'Mar–May, Sep', `${N}: months in short`); await tapMonths(p, [3], false); await p.goBack(); await wait(); ok(await text('months') === 'Mar–May, Sep', `${N}: Back in Active months changes nothing`);
    await tapMonths(p, [1, 2, 6, 7, 8, 10, 11, 12]); ok(await text('months') === 'All year', `${N}: all twelve reads All year`); await pickSched(p, 'interval'); await save(); t = await task('turnDays'); ok(!t.months.length && t.kind === 'interval' && t.every === 3 && t.unit === 'month' && !t.days && t.startDate === '2026-12-28', `${N}: saved as Exactly every 3 months`);
    // Keyboard: Enter opens, arrows move, Enter picks
    await edit('turn'); await f('sched').focus(); await p.keyboard.press('Enter'); await wait(); await top().locator('input[name=choice]:checked').focus(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await wait(200); ok(await schedOf(p) === 'interval', `${N}: works from a keyboard`); await p.goBack(); await wait();
    // Quick add: a new one from start to end
    await p.evaluate(() => openQuickAdd({ name: 'Bins', minutes: 5 })); await wait(); await f('repeat').click(); await wait(200); ok(await text('sched') === 'About every' && await text('months') === 'All year', `${N}: Quick add's Repeats opens on About every`);
    await pickSched(p, 'days'); await save(); t = await p.evaluate(() => appData.tasks.find(t => t.name === 'Bins')); ok(t.kind === 'pinned' && t.days.join() === '0', `${N}: Quick add saves set days`);
    ok(await p.evaluate(() => scheduleText(findTask('turn'))) === 'About every 2 weeks', `${N}: the task list uses the same words`);
    // The look: nothing cut off or past the edge, at each width and text size
    const bad = [];
    for (const size of ['normal', 'large', 'extra']) { await p.evaluate(s => commitChange('Size', d => { d.settings.textSize = s; }), size);
      for (const width of [320, 360, 412]) { await p.setViewportSize({ width, height: 760 });
        for (const id of ['turn', 'set', 'monthly', 'yearly']) { await edit(id); if (id === 'monthly') await tapMonths(p, [12, 2, 4, 6, 8]);
          const r = await p.evaluate(() => { const b = [...document.querySelectorAll('.form-dialog-body')].pop(), box = b.getBoundingClientRect(), shown = [...b.querySelectorAll('.sched-row .field-picker, .sched-row input, .setting-line .field-label, .setting-line .field-picker')].filter(e => e.offsetParent);
            return { over: b.scrollWidth > b.clientWidth, out: shown.filter(e => e.getBoundingClientRect().right > box.right + .5 || e.scrollWidth > e.clientWidth + 1 || (e.matches('.field-label') && e.getBoundingClientRect().right > e.nextElementSibling.getBoundingClientRect().left)).map(e => e.dataset.field || e.textContent), oneLine: new Set([...b.querySelectorAll('.sched-row .field-picker, .sched-row input')].filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().top))).size === 1, h: Math.max(...[...b.querySelectorAll('.setting-line .field-picker')].filter(e => e.offsetParent && e.dataset.field !== 'months').map(e => e.offsetHeight), 0) }; });
          if (r.over || r.out.length || (size === 'normal' && width >= 360 && (!r.oneLine || r.h > 46))) bad.push([size, width, id, r]);
          if (N === 'index' && ((size === 'normal' && width === 360) || (size === 'extra' && width === 320))) { await top().locator('.sched-row').evaluate(e => e.closest('.field').scrollIntoView({ block: 'start' })); await wait(80); await p.screenshot({ path: `${shots}/repeat-${size}-${width}-${id}.png` }); }
          await p.goBack(); await wait(80); } } }
    ok(!bad.length, `${N}: everything fits at 320, 360 and 412px in every text size ${JSON.stringify(bad.slice(0, 4))}`);
    ok(!errors.length, `${N}: no errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
