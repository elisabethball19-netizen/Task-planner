/* Logic checks for S191: a task that follows several others (task.link = the first made, task.moreLinks the rest): a day that fits
   them all, else the first wins and the app says so; the Links box, Edit task, Undo, removing, circles. Fixed clock (Mon
   2026-12-14). Run from the repo root: node tests/multilink_check.js */
const { chromium } = require('playwright');
const { pickSched } = require('./task_form.js');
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
    const plan = await p.evaluate(() => {
      const MON = '2026-12-14', out = {}, T = (id, f = {}) => makeTask({ id, name: id, minutes: 5, lastDone: '2026-12-01', ...f }), P = (id, ...days) => T(id, { kind: 'pinned', days, pinnedDay: days[0] });
      const L = (taskId, days = 0, before = false, roughly = false) => ({ taskId, roughly, days, before }), F = (...links) => setTaskLinks(T('x'), links);
      const run = (name, tasks, id = 'x') => { const d = { ...emptyData(), tasks }; d.week = makeWeekPlan(d, MON); const x = d.tasks.find(t => t.id === id); out[name] = d.week.entries.filter(e => e.taskId === id).map(e => e.day).join() + ' ' + activeLinks(d, x).map(l => linkMissed(d, x, l) ? 'n' : 'y').join(''); return d; };
      run('common', [P('a', 1, 3), P('b', 3), F(L('a'), L('b'))]); run('common, listed first', [F(L('b'), L('a')), P('a', 1, 3), P('b', 3)]);
      run('none fits', [P('a', 1), P('b', 3), F(L('a'), L('b'))]); run('none fits, other order', [P('a', 1), P('b', 3), F(L('b'), L('a'))]);
      run('between', [P('a', 1), P('b', 3), F(L('a', 1), L('b', 1, true))]);
      run('roughly and exact', [P('a', 1), P('b', 3), F(L('a', 0, false, true), L('b'))]); run('exact and roughly', [P('a', 1), P('b', 3), F(L('b'), L('a', 0, false, true))]);
      run('two roughly', [P('a', 1), P('b', 4), F(L('a', 0, false, true), L('b', 0, true, true))]);
      run('third fits first', [P('a', 1, 4), P('b', 2), P('c', 4), F(L('a'), L('b'), L('c'))]);
      run('first one paused', [{ ...P('a', 1), paused: true }, P('b', 3), F(L('a'), L('b'))]); run('first one not due', [T('a', { every: 6, unit: 'month', lastDone: '2026-12-10' }), P('b', 3), F(L('a'), L('b'))]);
      run('neither around', [{ ...P('a', 1), paused: true }, T('b', { every: 6, unit: 'month', lastDone: '2026-12-10' }), F(L('a'), L('b'))]);
      run('chain', [setTaskLinks(T('x'), [L('m', 1), L('a', 2)]), setTaskLinks(T('m'), [L('a', 1)]), P('a', 1)]);
      const c = { ...emptyData(), tasks: [setTaskLinks(T('p'), [L('a'), L('q')]), setTaskLinks(T('q'), [L('r')]), T('r'), P('a', 1)] }; out.circle = [linksBackTo(c, c.tasks[0], 'r'), linksBackTo(c, c.tasks[2], 'p')].join();
      const mv = { ...emptyData(), tasks: [P('a', 1), P('b', 3), F(L('a'), L('b'))] }; mv.week = makeWeekPlan(mv, MON); moveEntry(mv, mv.week.entries.find(e => e.taskId === 'a').id, 4, MON); out.along = mv.week.entries.find(e => e.taskId === 'x').day;
      const bad = normalizeData({ ...emptyData(), tasks: [{ ...T('x'), link: L('a'), moreLinks: 'zz' }] }).tasks[0]; out.bad = taskLinks(bad).length;
      return out;
    });
    const want = { common: '3 yy', 'common, listed first': '3 yy', 'none fits': '1 yn', 'none fits, other order': '3 yn', between: '2 yy', 'roughly and exact': '3 yy', 'exact and roughly': '3 yy', 'two roughly': '2,3 yy', 'third fits first': '4 yny', 'first one paused': '3 yy', 'first one not due': '3 yy', 'neither around': ' yy', chain: '3 yy', circle: 'true,false', along: 4, bad: 1 };
    for (const [k, v] of Object.entries(want)) ok(k === 'two roughly' ? ['2 yy', '3 yy'].includes(plan[k]) : plan[k] === v, `${N}: ${k} (${plan[k]})`);
    // In the app: the mattress goes with the sheets (Thu) and, from Groceries (Mon, Tue), with those too
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; const T = f => d.tasks.push(makeTask({ minutes: 10, lastDone: '2026-12-01', ...f })); T({ id: 'g', name: 'Groceries', kind: 'pinned', days: [0, 1], pinnedDay: 0 }); T({ id: 's', name: 'Change bed sheets in every bedroom upstairs', kind: 'pinned', days: [3], pinnedDay: 3 }); T({ id: 'm', name: 'Flip the mattress', link: { taskId: 's', roughly: false, days: 0, before: false } }); T({ id: 'v', name: 'Vacuum the bedroom', kind: 'pinned', days: [3], pinnedDay: 3 }); }); refreshWeek(); undoStack = []; showView('week'); });
    const wait = (n = 160) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), box = () => p.locator('.links-box'), day = id => p.evaluate(id => appData.week.entries.filter(e => e.taskId === id && !e.skipped).map(e => e.day).join(), id), links = () => p.evaluate(() => taskLinks(findTask('m')).map(l => l.taskId).join());
    const open = id => p.evaluate(id => { showView('week'); openLinkRow = null; openEntry = 'e:' + appData.week.entries.find(e => e.taskId === id && !e.done).id; renderView(); document.querySelector('.links-box').scrollIntoView({ block: 'center' }); }, id);
    const rows = async () => (await box().locator('.link-row-text').evaluateAll(l => l.map(x => [...x.children].map(c => c.textContent).join(' / ')))).join(' | ');
    const link = async (from, to) => { await open(from); await box().locator('[data-link-act=add]').click(); await wait(); await top().locator('[data-field=link]').click(); await wait(); await top().locator('.choice-option', { hasText: to }).first().click(); await wait(); };
    const save = async () => { await top().locator('[aria-label="Save link"]').click(); await wait(300); }, toast = async () => await p.locator('.undo-toast').count() ? (await p.locator('.undo-toast span').first().textContent()) : '';
    await link('g', 'Flip the mattress'); await save();
    ok(await p.locator('.form-dialog').count() === 0 && await links() === 's,g', `${N}: the second link saves, after the first (${await links()})`);
    ok(await day('m') === '3', `${N}: no day fits both, so it stays with the first (${await day('m')})`);
    ok(await toast() === 'No day this week fits all of Flip the mattress’s links, so it stays with Change bed sheets in every bedroom upstairs.', `${N}: and the app says so (${await toast()})`); await p.screenshot({ path: `${shots}/${N}-ml-toast-360.png` });
    ok(await rows() === 'Flip the mattress / The same day · Doesn’t fit this week', `${N}: Groceries' card says it too (${await rows()})`);
    await p.evaluate(() => document.querySelector('.undo-toast')?.remove()); await open('m'); ok(await rows() === 'Change bed sheets in every bedroom upstairs / The same day | Groceries / The same day · Doesn’t fit this week', `${N}: the mattress's card has both (${await rows()})`); await p.screenshot({ path: `${shots}/${N}-ml-card-360.png` });
    await link('m', 'Vacuum'); await save(); ok(await links() === 's,g,v' && await toast() === '' && await day('m') === '3', `${N}: a third one that fits: no message (${await links()} ${await toast()})`);
    await p.evaluate(() => openTaskDialog(findTask('m'))); await wait(); ok(await top().locator('[data-links] .prep-line').count() === 3, `${N}: Edit task lists all three`); await top().locator('[data-links]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${N}-ml-edit-360.png` });
    await top().locator('[data-action=edit-link]').nth(1).click(); await wait(); await top().locator('[data-field=link-days]').fill('2'); await save(); await top().locator('[aria-label=Save]').click(); await wait(300);
    ok(await links() === 's,g,v' && await p.evaluate(() => taskLinks(findTask('m'))[1].days) === 2 && await day('m') === '3' && await p.evaluate(() => !linkMissed(appData, findTask('m'), taskLinks(findTask('m'))[1])), `${N}: edited in place, 2 days after Tuesday's groceries fits Thursday`);
    await open('m'); await box().locator('[data-link-act=toggle]').first().click(); await wait(); await box().locator('[data-link-act=remove]').click(); await wait(); ok(await links() === 'g,v' && await day('m') === '3', `${N}: the first removed, the next one takes its place (${await links()} ${await day('m')})`);
    await p.evaluate(() => undoChange()); ok(await links() === 's,g,v', `${N}: Undo`); await p.evaluate(() => loadData()); ok(await links() === 's,g,v', `${N}: a reload keeps them`);
    await open('m'); await box().locator('[data-link-act=add]').click(); await wait(); await top().locator('[data-field=link]').click(); await wait(); ok(await top().locator('.choice-option').count() === 0 || !(await top().locator('.choice-option').allTextContents()).some(x => /Groceries|Vacuum|sheets/.test(x)), `${N}: a task it already goes with isn't offered again`);
    while (await p.locator('.form-dialog').count()) { await p.goBack(); await wait(); }
    // Set days instead of Roughly: it follows nothing any more, in one Undo step
    await p.evaluate(() => openTaskDialog(findTask('m'))); await wait(); await pickSched(p, 'days'); await top().locator('[data-set-day="4"]').click(); await top().locator('[aria-label=Save]').click(); await wait(300); ok(await links() === '', `${N}: with Set days it follows nothing (${await links()})`); await p.evaluate(() => undoChange()); ok(await links() === 's,g,v', `${N}: Undo brings them back`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360 && !errors.length, `${N}: nothing sticks out, no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
