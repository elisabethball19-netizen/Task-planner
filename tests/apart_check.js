/* Logic checks for S165 Keep apart: tasks, or single steps, that never share a day: planning, next week, Re-plan, days going
   by, busy days, spreading, tasks with set days, Must get done, links; the Link task window from both sides, cancel, Back, Undo, reload.
   Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/apart_check.js */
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
  const browser = await chromium.launch();
  {
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/test.html`);
    const r = await p.evaluate(() => {
      const out = {}, MON = '2026-12-14', T = (id, f) => makeTask({ id, name: id, minutes: 10, lastDone: '2026-12-01', ...f });
      const D = (tasks, f = {}) => clone({ ...emptyData(), tasks, ...f }), show = w => w.entries.filter(e => !e.skipped).map(e => e.taskId + (e.partId ? ':' + e.partId : '') + '@' + e.day).sort().join();
      const day = (w, id) => w.entries.filter(e => e.taskId === id && !e.skipped).map(e => e.day).join();
      const apart = (taskId, partId = null, part = null) => [{ taskId, partId, part }];
      const laundry = f => T('wash', { kind: 'pinned', days: [2], pinnedDay: 2, ...f }), steps = { parts: [{ id: 'house', name: 'Household laundry', lastDone: '2026-12-01' }, { id: 'kids', name: 'Kids laundry', lastDone: '2026-12-01' }] };
      // Every other day is full, so without the rule bedding goes on Wednesday.
      const full = [0, 1, 3, 4, 5, 6].map(d => T('big' + d, { kind: 'pinned', days: [d], pinnedDay: d, minutes: 90 }));
      const plan = (a, w = {}, b = {}) => makeWeekPlan(D([laundry(w), T('bed', { ...b, ...(a ? { apart: a } : {}) }), ...full]), MON);
      out.without = day(plan(null, {}, { days: [2] }), 'bed'); out.whole = day(plan(apart('wash')), 'bed');
      out.reverse = day(makeWeekPlan(D([laundry({ apart: apart('bed') }), T('bed', {}), ...full]), MON), 'bed');
      out.step = day(plan(apart('wash', 'house'), steps), 'bed');
      out.wholeCoversSteps = day(plan(apart('wash'), steps), 'bed');
      // Two steps on two days: only the named step's day is closed.
      const two = D([T('wash', { parts: steps.parts }), T('bed', { days: [2, 3], apart: apart('wash', 'house') })]);
      two.week = { ...makeWeekPlan(two, MON), entries: [newEntry({ taskId: 'wash', partId: 'house', day: 2 }), newEntry({ taskId: 'wash', partId: 'kids', day: 3 }), newEntry({ taskId: 'bed', day: 2 })] };
      settleApart(two, MON); out.otherStepOk = show(two.week);
      const mine = D([laundry(), T('bed', { parts: [{ id: 'sheets', name: 'Sheets' }, { id: 'pillows', name: 'Pillows' }], apart: apart('wash', null, 'sheets') })]);
      mine.week = { ...makeWeekPlan(mine, MON), entries: [newEntry({ taskId: 'wash', day: 2 }), newEntry({ taskId: 'bed', partId: 'sheets', day: 2 }), newEntry({ taskId: 'bed', partId: 'pillows', day: 2 })] };
      settleApart(mine, MON); out.myStep = [mine.week.entries.find(e => e.partId === 'sheets').day !== 2, mine.week.entries.find(e => e.partId === 'pillows').day === 2].join();
      out.fixedBoth = day(plan(apart('wash'), {}, { kind: 'pinned', days: [2], pinnedDay: 2 }), 'bed');
      out.noDay = day(plan(apart('wash'), {}, { days: [2] }), 'bed');
      out.mustOther = ['0', '1', '3', '4', '5', '6'].includes(day(plan(apart('wash'), {}, { days: [2], mustDo: true }), 'bed'));
      out.gone = day(plan(apart('nothing'), {}, { days: [2] }), 'bed') + day(plan(apart('wash', 'nostep'), {}, { days: [2] }), 'bed');
      out.paused = day(plan(apart('wash'), { paused: true }, { days: [2] }), 'bed');
      // Linked: folding (the day after) goes along when washing makes room.
      const link = D([T('bed', { kind: 'pinned', days: [2], pinnedDay: 2 }), T('wash', { apart: apart('bed') }), T('fold', { link: { taskId: 'wash', roughly: false, days: 1, before: false } })]);
      link.week = { ...makeWeekPlan(link, MON) }; const we = newEntry({ taskId: 'wash', day: 2 }); link.week.entries = [newEntry({ taskId: 'bed', day: 2 }), we, newEntry({ taskId: 'fold', day: 3, linkedTo: we.id })];
      settleApart(link, MON); out.fold = +day(link.week, 'wash') !== 2 && +day(link.week, 'fold') === +day(link.week, 'wash') + 1;
      // Roughly linked: stays on its side of its main task.
      const near = D([T('bed', { kind: 'pinned', days: [3], pinnedDay: 3 }), T('wash', { kind: 'pinned', days: [2], pinnedDay: 2 }), T('fold', { apart: apart('bed'), link: { taskId: 'wash', roughly: true, days: 1, before: false } })]);
      near.week = makeWeekPlan(near, MON); out.near = day(near.week, 'fold');
      // Next week, Re-plan, and a day going by.
      const nx = D([laundry(), T('bed', { apart: apart('wash') }), ...full]); nx.week = makeWeekPlan(nx, MON); const n = previewNextWeek(nx, MON); out.next = day(n, 'bed') !== '' && day(n, 'bed') !== '2';
      const rp = replanWeek(nx, nx.week, MON); out.replan = day(rp, 'bed') !== '' && day(rp, 'bed') !== '2';
      const late = D([T('wash', { kind: 'pinned', days: [0], pinnedDay: 0 }), T('bed', { apart: apart('wash') }), T('x', {})]); late.week = { ...makeWeekPlan(late, MON), entries: [newEntry({ taskId: 'wash', day: 0 }), newEntry({ taskId: 'bed', day: 1 }), newEntry({ taskId: 'x', day: 1 })] };
      ensureWeek(late, '2026-12-15'); out.carried = [day(late.week, 'wash'), day(late.week, 'bed') > 1, day(late.week, 'x')].join();
      // A day she picked by hand stays through a day going by.
      const hand = D([laundry(), T('bed', { apart: apart('wash') })]); hand.week = { ...makeWeekPlan(hand, MON), entries: [newEntry({ taskId: 'wash', day: 2 }), newEntry({ taskId: 'bed', day: 2 })] };
      ensureWeek(hand, '2026-12-15'); easeBusyDays(hand, '2026-12-15'); out.hand = day(hand.week, 'bed');
      // Spread these out never suggests the closed day.
      const sp = D([laundry(), ...[1, 2, 3, 4, 5, 6].map(i => T('s' + i, { minutes: 30, apart: apart('wash') }))]); sp.week = { ...makeWeekPlan(sp, MON), entries: [newEntry({ taskId: 'wash', day: 2 }), ...[1, 2, 3, 4, 5, 6].map(i => newEntry({ taskId: 's' + i, day: 0, carried: true }))] };
      const spread = spreadPlan(sp, MON, spreadChoices(sp, MON).map(e => e.id)); out.spread = JSON.stringify(spread).includes('2026-12-15') && !JSON.stringify(spread).includes('2026-12-16');
      // Unreadable apart lists do no harm; a backup keeps good ones.
      out.bad = JSON.stringify(normalizeData(D([{ ...T('a'), apart: 'x' }, { ...T('b'), apart: apart('a') }])).tasks.map(t => t.apart));
      return out;
    });
    const w = { without: '2', noDay: '', gone: '22', paused: '2', fixedBoth: '2', otherStepOk: 'bed@3,wash:house@2,wash:kids@3', myStep: 'true,true', carried: '1,true,1', hand: '2', bad: '[null,[{"taskId":"a","partId":null,"part":null}]]' };
    for (const k in w) ok(r[k] === w[k], `${k} (${r[k]})`);
    for (const k of ['whole', 'reverse', 'step', 'wholeCoversSteps']) ok(r[k] !== '' && r[k] !== '2', `${k}: bedding is planned, not on the laundry day (${r[k]})`);
    for (const k of ['mustOther', 'fold', 'next', 'replan', 'spread']) ok(r[k] === true, k);
    ok(r.near === '4' || r.near === '2', `a Roughly linked task stays after its main task, off the closed day (${r.near})`);
  }
  for (const page of ['index.html', 'test.html']) {
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(LONG => { commitChange('x', d => { d.settings.setupDone = true; d.tasks.push(makeTask({ id: 'w', name: 'Wash laundry', kind: 'pinned', days: [3], pinnedDay: 3, minutes: 30, lastDone: '2026-12-10', parts: [{ id: 'house', name: 'Household laundry', lastDone: '2026-12-10' }, { id: 'kids', name: 'Kids laundry', lastDone: '2026-12-10' }] }), makeTask({ id: 'b', name: LONG, lastDone: '2026-12-01' }), makeTask({ id: 'd', name: 'Brush teeth', kind: 'always' })); }); refreshWeek();
      commitChange('y', d => { d.week.entries = d.week.entries.filter(e => e.taskId !== 'b'); d.week.entries.push(newEntry({ taskId: 'b', day: 3 })); }); undoStack = []; showView('tasks'); }, LONG);
    const top = () => p.locator('.form-dialog').last(), wait = () => p.waitForTimeout(150), edit = async id => { await p.evaluate(id => openTaskDialog(findTask(id)), id); await wait(); };
    const lines = () => top().locator('[data-links] .prep-line').allTextContents(), st = () => p.evaluate(() => JSON.stringify([findTask('b').apart || null, findTask('w').apart || null, appData.week.entries.filter(e => e.taskId === 'b').map(e => e.day)]));
    const pick = async (...names) => { for (const n of names) await top().locator('.choice-option', { hasText: n }).click(); await top().locator('[aria-label="Use these"]').click(); await wait(); };
    const start = await st(); await edit('b'); await top().locator('[data-action=add-link]').click(); await wait();
    ok(await top().locator('[data-link-kind=goes]').getAttribute('aria-pressed') === 'true' && await top().locator('[data-field=link-days]').isVisible(), `${N}: Link task opens on Goes with`);
    await p.screenshot({ path: `${shots}/${N}-apart-goes-360.png` });
    await top().locator('[data-link-kind=apart]').click(); ok(!(await top().locator('[data-field=link-days]').isVisible()) && !(await top().locator('[data-field=link-roughly]').isVisible()), `${N}: Keep apart hides Roughly and the days`);
    await top().locator('[aria-label="Save link"]').click(); await wait(); ok((await top().textContent()).includes('Pick the tasks to keep apart.'), `${N}: a task has to be picked`);
    await top().locator('[data-field=link]').click(); await wait(); const opts = await top().locator('.choice-option').allTextContents();
    ok(opts.join('|') === 'Wash laundry|Wash laundry: Household laundry|Wash laundry: Kids laundry', `${N}: whole tasks and their steps, no daily ones (${opts.join('|')})`);
    await p.screenshot({ path: `${shots}/${N}-apart-pick-360.png` });
    await pick('Household');
    const say = 'Never on the same day as Wash laundry: Household laundry'; ok(await top().locator('[data-link-summary]').textContent() === say, `${N}: ${say}`);
    ok(await top().locator('.form-dialog-error').textContent() === '', `${N}: picking a task clears the message`);
    await p.screenshot({ path: `${shots}/${N}-apart-link-360.png` });
    await top().locator('[data-link-kind=goes]').click(); ok((await top().locator('[data-field=link]').textContent()).trim() === 'Wash laundry: Household laundry', `${N}: back on Goes with, the step stays picked (S167)`);
    await top().locator('[data-link-kind=apart]').click();
    await top().locator('[aria-label="Save link"]').click(); await wait(); ok((await lines()).join() === say && await top().locator('[data-action=add-link]').isVisible(), `${N}: the line shows in the editor, + stays`);
    await top().locator('[data-links]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${N}-apart-editor-360.png` });
    // Kept apart already: muted in the list.
    await top().locator('[data-action=add-link]').click(); await wait(); await top().locator('[data-link-kind=apart]').click(); await top().locator('[data-field=link]').click(); await wait();
    ok((await top().locator('.pick-check:disabled').evaluateAll(l => l.map(i => i.value))).join() === 'w|house', `${N}: what is kept apart already is muted`); await p.goBack(); await wait();
    await p.goBack(); await wait(); ok(await st() === start, `${N}: nothing changes until the task is saved`);
    ok((await lines()).length === 1, `${N}: Back closes only the link window`);
    // A second one, strict same day with the same task clashes.
    await top().locator('[data-action=add-link]').click(); await wait(); await top().locator('[data-field=link]').click(); await wait(); await top().locator('.choice-option').first().click(); await wait(); await top().locator('[aria-label="Save link"]').click(); await wait();
    ok((await top().textContent()).includes('both on the same day as'), `${N}: the same day as and kept apart from one task is refused`); await p.goBack(); await wait();
    await top().locator('[aria-label=Save]').click(); await wait(); const saved = JSON.parse(await st());
    ok(JSON.stringify(saved[0]) === '[{"taskId":"w","partId":"house","part":null}]' && saved[2].length === 1 && saved[2][0] !== 3, `${N}: saved, and bedding left Thursday at once (${JSON.stringify(saved)})`);
    await p.evaluate(() => undoChange()); ok(await st() === start, `${N}: one Undo takes the rule and the day back`);
    await p.evaluate(() => { redoChange(); loadData(); }); ok(await st() === JSON.stringify(saved), `${N}: Redo and a reload keep both`);
    // From the other side
    await edit('w'); const other = await lines(); ok(other.join() === `Household laundry is never on the same day as ${LONG}`, `${N}: the laundry's editor shows it too (${other})`);
    await top().locator('[data-links]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${N}-apart-other-360.png` });
    await top().locator('[data-action=edit-link]').click(); await wait(); ok(await top().locator('[data-link-who=this]').isDisabled() && await top().locator('[data-link-kind=apart]').getAttribute('aria-pressed') === 'true', `${N}: a Set days task can't be the one that follows (S172)`);
    await p.screenshot({ path: `${shots}/${N}-apart-edit-360.png` });
    await top().locator('[aria-label="Save link"]').click(); await wait(); await top().locator('[aria-label=Save]').click(); await wait(); ok(await st() === JSON.stringify(saved), `${N}: saving it unchanged changes nothing`);
    await edit('w'); await top().locator('[data-action=edit-link]').click(); await wait(); await top().locator('[aria-label="Remove link"]').click(); await wait();
    if ((await p.locator('.form-dialog').count()) > 1) ok(false, `${N}: Remove link closes the window`);
    ok(!(await lines()).length, `${N}: Remove link takes the line off`); await top().locator('[aria-label=Save]').click(); await wait(); ok(JSON.parse(await st()).slice(0, 2).join() === ',', `${N}: removed from here, it's off both tasks`);
    await p.evaluate(() => undoChange()); ok(await st() === JSON.stringify(saved), `${N}: Undo brings it back`);
    // S166: several at once
    await p.evaluate(() => { commitChange('more', d => { d.tasks.push(makeTask({ id: 'm', name: 'Mop floors', lastDone: '2026-12-14' }), makeTask({ id: 'v', name: 'Vacuum the whole upstairs hallway and all of the stairs', lastDone: '2026-12-14' })); }); });
    await edit('b'); await top().locator('[data-action=add-link]').click(); await wait(); await top().locator('[data-link-kind=apart]').click(); ok((await top().locator('[data-field=link]').textContent()).trim() === 'Pick tasks', `${N}: Keep apart asks for tasks`);
    await top().locator('[data-field=link]').click(); await wait(); for (const n of ['Mop', 'Vacuum', 'Kids']) await top().locator('.choice-option', { hasText: n }).click();
    await p.screenshot({ path: `${shots}/${N}-apart-many-pick-360.png` });
    await top().locator('.choice-option').first().click(); ok(await top().locator('.choice-option', { hasText: 'Kids' }).locator('input').isDisabled(), `${N}: a picked task covers its steps`); await top().locator('.choice-option').first().click();
    ok(!(await top().locator('.choice-option', { hasText: 'Kids' }).locator('input').isDisabled()), `${N}: taken off, its steps can be picked again`);
    await top().locator('[data-action-input=choice-search]').fill('mop'); ok(await top().locator('.choice-option:visible').count() === 1, `${N}: search narrows the list`); await top().locator('[data-action-input=choice-search]').fill('');
    await p.goBack(); await wait(); ok((await top().locator('[data-field=link]').textContent()).trim() === 'Pick tasks', `${N}: Back drops the ticks`);
    await top().locator('[data-field=link]').click(); await wait(); await pick('Mop', 'Vacuum', 'Kids');
    const many = 'Never on the same day as Wash laundry: Kids laundry, Mop floors or Vacuum the whole upstairs hallway and all of the stairs';
    ok(await top().locator('[data-link-summary]').textContent() === many, `${N}: the sentence names them all (${await top().locator('[data-link-summary]').textContent()})`); ok(!(await top().locator('[data-field=link].picker-empty').count()), `${N}: picked tasks aren't muted`); await p.screenshot({ path: `${shots}/${N}-apart-many-link-360.png` });
    await top().locator('[data-link-kind=goes]').click(); ok((await top().locator('[data-field=link]').textContent()).trim() === 'Pick a task', `${N}: Goes with takes one task`); await top().locator('[data-link-kind=apart]').click(); ok(await top().locator('[data-link-summary]').textContent() === many, `${N}: back on Keep apart, all three are still there`);
    await top().locator('[aria-label="Save link"]').click(); await wait(); ok((await lines()).length === 4, `${N}: one line each (${(await lines()).length})`); await top().locator('[data-links]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${N}-apart-many-editor-360.png` });
    // Editing one line can add more; the line itself stays.
    await top().locator('[data-action=edit-link]', { hasText: 'Mop' }).click(); await wait(); await top().locator('[data-field=link]').click(); await wait(); ok(await top().locator('.choice-option', { hasText: 'Mop' }).locator('input').isChecked() && await top().locator('.pick-check:disabled').count() === 3, `${N}: its own is ticked, the other three are muted`); await pick('Mop'); 
    ok((await top().textContent()).includes('Pick tasks'), `${N}: nothing ticked shows Pick tasks`); await p.goBack(); await wait();
    await top().locator('[aria-label=Save]').click(); await wait(); const four = await p.evaluate(() => findTask('b').apart.map(x => x.taskId + (x.partId || '')).join()); ok(four === 'whouse,wkids,m,v', `${N}: all saved together (${four})`);
    await p.evaluate(() => { undoChange(); }); ok(await st() === JSON.stringify(saved), `${N}: one Undo takes all three back`);
    // Set days and daily
    await edit('b'); await top().locator('[data-sched-mode=days]').click(); await wait(); ok(await top().locator('[data-link-field]').isVisible(), `${N}: Set days tasks can be kept apart`);
    await p.evaluate(() => document.querySelectorAll('[data-set-day][aria-pressed=false]').forEach(b => b.click())); ok(!(await top().locator('[data-link-field]').isVisible()), `${N}: a task on every day has no links`);
    await p.goBack(); await wait();
    // The other task deleted: the line is gone, nothing breaks; Undo brings it back.
    await p.evaluate(() => commitChange('Delete', d => { d.tasks = d.tasks.filter(t => t.id !== 'w'); })); await edit('b'); ok(!(await lines()).length, `${N}: a deleted task's line isn't shown`); await p.goBack(); await wait();
    await p.evaluate(() => undoChange()); await edit('b'); ok((await lines()).length === 1, `${N}: Undo of the delete shows it again`);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth); ok(wide <= 360, `${N}: nothing sticks out at 360px (${wide})`);
    ok(!errors.length, `${N}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
