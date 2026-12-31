/* Logic checks for S298 (her ask 2026-12-30 4:37 PM): a step has its own notes and can be timed by itself, also from a Steps bar and on Today.
   `stepOf`, `openStepRow`, `stepsBox` in js/week.js, `openNotesDialog(task, partId)`, `withNoteMark` in js/library.js, `startStepTimer`,
   `finishStep` in js/timer.js. Fixed clock (Wed 2026-12-30). Run: node tests/stepnotes_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { openTaskCard } = require('./task_form.js');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, serviceWorkers: 'block' }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    let now = new Date('2026-12-30T09:00:00'); await p.clock.setFixedTime(now); await p.goto(`${base}/${page}`);
    await p.evaluate(() => {
      commitChange('x', d => { d.settings.setupDone = true; const add = f => d.tasks.push(makeTask({ kind: 'turn', every: 1, unit: 'week', minutes: 10, lastDone: '2026-12-20', ...f }));
        const two = (a, n, m) => n.map((x, i) => ({ id: a + (i + 1), name: x, minutes: m, lastDone: '2026-12-20' }));
        add({ id: 'c', name: 'Clean bathrooms', minutes: 40, parts: two('c', ['Sinks and the counter around them, with the mirrors', 'Tubs'], 20), notes: 'Blue spray only' });
        add({ id: 'k', name: 'Kegels', kind: 'always', unit: 'day', minutes: 10, parts: two('k', ['Morning', 'Evening'], 5) });
        add({ id: 'z', name: 'Pool', paused: true, parts: two('z', ['Skim'], 5) });
        add({ id: 's', name: 'Wash windows', minutes: 40, parts: two('s', ['Inside', 'Outside'], 20) });
        add({ id: 'o', name: 'Sort the garage', repeats: false, minutes: 40, lastDone: null, parts: [{ id: 'o1', name: 'Shelves', minutes: 20, lastDone: null }, { id: 'o2', name: 'Tools', minutes: 20, lastDone: null }] }); });
      refreshWeek(); saveQuietly(d => { const D = dayIndex('2026-12-30', firstWeekday(d)); d.week.entries = ['c:c1', 'c:c2', 's:s1', 'o'].map(x => { const [taskId, partId] = x.split(':'); return newEntry({ taskId, partId: partId || null, day: D }); }); });
      undoStack = []; noteBackup({ asked: '2026-12-30' }); showView('week');
    });
    const wait = () => p.waitForTimeout(90), dlg = () => p.locator('.form-dialog').last(), save = async () => { await dlg().locator('[data-dialog-act=save]').click(); await wait(); };
    const part = id => p.evaluate(id => { for (const t of appData.tasks) { const x = t.parts.find(x => x.id === id); if (x) return x; } }, id), note = async text => { await dlg().locator('[data-field=notes]').fill(text); await save(); };
    const card = t => p.locator('.plan-task:not(.steps-list .plan-task)', { hasText: t }).first(), open = async t => { await card(t).locator('.plan-task-toggle').first().click(); await wait(); }, bar = async c => { await c.locator('[data-box$="|steps"]').click(); await wait(); };
    const tick = async min => { now = new Date(now.getTime() + min * 60000); await p.clock.setFixedTime(now); }, timer = () => p.evaluate(() => appData.timer && [appData.timer.taskId, appData.timer.partId, !!appData.timer.tick].join()), stop = async () => { await p.click('[data-timer=stop]'); await wait(); }, undo = async () => { await p.evaluate(() => undoChange()); await wait(); };
    const log = id => p.evaluate(id => appData.doneLog.filter(l => l.partId === id).map(l => `${l.date}:${l.minutes}`).join(), id), wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), acts = l => l.allInnerTexts().then(a => a.map(x => x.trim()).join('|'));
    // ---- a step's line under its task
    await open('Clean bathrooms'); let c = card('Clean bathrooms'); await bar(c); const sinks = () => c.locator('.steps-list>.plan-task').first(); await sinks().locator('.link-row-toggle').click(); await wait();
    ok(/^Edit step\|Done\|.*\|Start timer\|Notes\|Tags$/.test(await acts(sinks().locator('.task-action'))), `${T}: a step's line has Start timer and Notes (${await acts(sinks().locator('.task-action'))})`); ok(await c.locator('.steps-list .note-mark').count() === 0, `${T}: the task's note isn't repeated on its steps`);
    await sinks().locator('.task-action[data-action=notes]').click(); await wait(); ok(/Clean bathrooms: Sinks/.test(await dlg().innerText()) && /whole task: Blue spray only/.test(await dlg().innerText()) && await dlg().locator('[data-field=notes]').inputValue() === '', `${T}: it opens the step's own note and shows the task's`); await p.screenshot({ path: `${shots}/${T}-stepnote-window.png` });
    await note(' Glass cleaner '); ok((await part('c1')).notes === 'Glass cleaner' && await p.evaluate(() => findTask('c').notes === 'Blue spray only'), `${T}: saved on the step, the task's note stays`);
    ok(await sinks().locator('.note-mark').count() === 1 && await c.locator('.note-mark').count() === 2 && await wide(), `${T}: the icon is beside the step's name`); await p.screenshot({ path: `${shots}/${T}-stepnote-week.png` });
    await sinks().locator('.note-mark').click(); await wait(); ok(await dlg().locator('[data-field=notes]').inputValue() === 'Glass cleaner', `${T}: a tap opens it`); await dlg().locator('[data-field=notes]').fill('x'); await p.goBack(); await wait(); ok((await part('c1')).notes === 'Glass cleaner', `${T}: Back keeps it`);
    await c.locator('.note-mark').first().click(); await wait(); ok(await dlg().locator('[data-field=notes]').inputValue() === 'Blue spray only', `${T}: the task's icon opens the task's`); await p.goBack(); await wait();
    await undo(); ok(!(await part('c1')).notes, `${T}: Undo`); await p.evaluate(() => redoChange()); await wait();
    await sinks().locator('.task-action[data-action=edit-step]').click(); await wait(); await dlg().locator('[data-step=name]').fill('Sinks'); await save(); ok((await part('c1')).notes === 'Glass cleaner', `${T}: Edit step keeps the note`);
    ok(await p.evaluate(() => { const t = clone(findTask('c')); validateTask(t, appData.groups); loadData(); return findTask('c').parts[0].notes; }) === 'Glass cleaner', `${T}: a reload keeps it`);
    // ---- a single step on its day: its note first
    await p.evaluate(() => commitChange('n', d => { d.tasks.find(t => t.id === 's').parts[0].notes = 'Ladder'; })); await wait(); await card('Wash windows').locator('.note-mark').click(); await wait(); ok(/Wash windows: Inside/.test(await dlg().innerText()), `${T}: one step alone on its day shows its own note`); await p.goBack(); await wait();
    // ---- a Steps bar: one-time, daily, Tasks, paused
    await open('Sort the garage'); c = card('Sort the garage'); await bar(c); await c.locator('.step-name').first().click(); await wait(); ok(await acts(c.locator('.step-row-actions .task-action')) === 'Edit step|Start timer|Notes|Tags' && !(await part('o1')).lastDone, `${T}: a step in the bar opens to its options`);
    await c.locator('.step-row-actions [data-action=notes]').click(); await wait(); await note('Label the bins'); ok((await part('o1')).notes === 'Label the bins' && await c.locator('.step-row .note-mark').count() === 1, `${T}: notes there`); await c.locator('.step-row .note-mark').click(); await wait(); ok(await dlg().locator('[data-field=notes]').inputValue() === 'Label the bins', `${T}: and its icon`); await p.goBack(); await wait(); await c.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-stepnote-bar.png` });
    await c.locator('.step-row-actions [data-action=timer]').click(); await wait(); ok(await timer() === 'o,o1,true' && /Sort the garage: Shelves/.test(await p.locator('#timerBar').innerText()), `${T}: Start timer times that step`);
    await tick(7); await stop(); ok(await log('o1') === '2026-12-30:7' && (await part('o1')).minutes === 7 && !(await part('o2')).lastDone && await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'o').length === 1 && !appData.week.entries.find(e => e.taskId === 'o').done), `${T}: Stop ticks the step with its minutes, the task stays open (${await log('o1')})`);
    ok(await c.locator('.step-row').first().locator('input').isChecked(), `${T}: ticked there`); await c.locator('.step-name').first().click(); await wait(); ok(await acts(c.locator('.step-row-actions .task-action')) === 'Edit step|Notes|Tags', `${T}: a done step has no timer`);
    await p.evaluate(() => startStepTimer('o', 'o2')); await tick(3); await stop(); ok(await p.evaluate(() => { const e = appData.week.entries.filter(e => e.taskId === 'o'); return e.length === 1 && e[0].done; }), `${T}: the last step finishes the task`); await undo(); ok(!(await part('o2')).lastDone && await timer() === 'o,o2,true', `${T}: Undo gives the timer back`); await p.click('[data-timer=cancel]'); await wait();
    c = p.locator('.daily-card .plan-task', { hasText: 'Kegels' }); if (!await c.count()) { await p.locator('.daily-card [aria-expanded=false]').first().click(); await wait(); } await c.locator('.plan-task-toggle').click(); await wait(); await bar(c); await c.locator('.step-name').first().click(); await wait(); await c.locator('.step-row-actions [data-action=notes]').click(); await wait(); await note('Before coffee'); ok((await part('k1')).notes === 'Before coffee', `${T}: a daily task's step`);
    await c.locator('.step-row-actions [data-action=timer]').click(); await wait(); await tick(4); await stop(); ok(await log('k1') === '2026-12-30:4' && !(await log('k2')), `${T}: timed too (${await log('k1')})`);
    await openTaskCard(p, 'c'); c = p.locator('.task-row.open'); await c.locator('.step-name').nth(1).click(); await wait(); await c.locator('.step-row-actions [data-action=notes]').click(); await wait(); ok(/Clean bathrooms: Tubs/.test(await dlg().innerText()), `${T}: on Tasks it is the step's note`); await note('Scrub'); await p.screenshot({ path: `${shots}/${T}-stepnote-tasks.png` });
    await c.locator('.step-row-actions [data-action=timer]').click(); await wait(); await tick(9); await stop(); ok(await p.evaluate(() => { const e = appData.week.entries.filter(e => e.partId === 'c2'); return e.length === 1 && e[0].done; }) && await log('c2') === '2026-12-30:9', `${T}: timed from Tasks, its planned line is the one done`);
    await openTaskCard(p, 'z'); if (!await p.locator('.task-row.open').count()) { await p.getByText(/^Paused/).first().click(); await wait(); } c = p.locator('.task-row.open'); await c.locator('.step-name').click(); await wait(); ok(await acts(c.locator('.step-row-actions .task-action')) === 'Edit step|Notes|Tags', `${T}: a paused task's step has no timer`);
    // ---- S297: tags on a step
    await p.evaluate(() => commitChange('t', d => { d.groups.push(touch({ id: 'up', name: 'Upstairs', together: true }), touch({ id: 'kt', name: 'Kitchen' })); d.tasks.find(t => t.id === 'c').tags = ['kt']; }));
    await openTaskCard(p, 'c'); c = p.locator('.task-row.open'); await c.locator('.step-name').nth(1).click(); await wait(); await c.locator('.step-row-actions [data-action=tags]').click(); await wait(); ok(/Clean bathrooms: Tubs/.test(await dlg().innerText()) && /whole task: Kitchen/.test(await dlg().innerText()) && !await dlg().locator('[data-drop]').count(), `${T}: a step's own tags, the task's named above`); await p.screenshot({ path: `${shots}/${T}-steptags-window.png` });
    await dlg().locator('[data-put=Upstairs]').click(); await save(); ok((await part('c2')).tags.join() === 'up' && await p.evaluate(() => findTask('c').tags.join() === 'kt'), `${T}: saved on the step only`);
    ok(await p.evaluate(() => togetherKey(appData, findTask('c'), 'c2') === 'up:' && togetherKey(appData, findTask('c'), 'c1') === null), `${T}: the step is planned with its tag`);
    ok(await p.evaluate(() => ['up', 'kt'].map(g => taskListRows(appData, todayString(), { ...TASK_LIST_DEFAULTS, group: g }).map(t => t.id).join()).join('/') === 'c/c' && taskListRows(appData, todayString(), { ...TASK_LIST_DEFAULTS, q: 'upst' }).map(t => t.id).join() === 'c'), `${T}: filter and search find its task`);
    await p.evaluate(() => { groupSearch = 'upst'; renderView(); }); await wait(); ok(await p.locator('.lib-results .task-row').count() === 1, `${T}: also the search on How often`); await p.evaluate(() => { groupSearch = ''; renderView(); });
    await p.evaluate(() => openTogetherList()); await wait(); const row = dlg().locator('.tag-row', { hasText: 'Upstairs' }); await row.locator('[data-tag-open]').click(); await wait(); ok(/1 task/.test(await row.innerText()) && /Only Tubs/.test(await row.innerText()), `${T}: Planned together lists it as Only Tubs (${(await row.innerText()).replace(/\n/g, '|')})`); await p.screenshot({ path: `${shots}/${T}-steptags-together.png` }); await p.goBack(); await wait();
    await p.evaluate(() => deleteGroup('up')); await wait(); ok(!((await part('c2')).tags || []).length, `${T}: deleting the tag takes it off the step`); await undo(); ok((await part('c2')).tags.join() === 'up', `${T}: Undo brings it back`);
    await p.evaluate(() => openTagsDialog(findTask('c'), 'c2')); await wait(); await dlg().locator('[data-drop]').click(); await save(); ok(!('tags' in await part('c2')), `${T}: taken off`);
    await p.evaluate(() => { showView('week'); }); await wait();
    // ---- Today: the notes are read there, a step's minutes start its timer
    await p.evaluate(() => { commitChange('n', d => { d.tasks.find(t => t.id === 'k').parts[1].notes = 'Lying down'; d.week.entries.filter(e => e.partId === 'c2').forEach(e => { e.done = false; e.doneDate = null; e.doneLogId = null; }); }); showView('today'); }); await wait();
    const today = t => p.locator('.days-task', { hasText: t }).first(); await today('Clean bathrooms').locator('.days-task-more').click(); await wait(); ok(await p.locator('.days-steps-list>.step-note').allInnerTexts().then(a => a.join()) === 'Note: Glass cleaner,Note: Scrub', `${T}: Today shows each step's note under it`); await p.screenshot({ path: `${shots}/${T}-stepnote-today.png` });
    await today('Wash windows').locator('.days-task-more').click(); await wait(); ok(/Ladder/.test(await p.locator('.days-task-open').innerText()), `${T}: also when one step is alone`);
    await today('Kegels').locator('.days-task-more').click(); await wait(); ok(/Lying down/.test(await p.locator('.days-task-open').innerText()) && await p.locator('.days-task-open .step-min').count() === 1, `${T}: and in a daily task's steps, minutes to tap on the one left`); await p.screenshot({ path: `${shots}/${T}-stepnote-today2.png` });
    await p.locator('.days-task-open .step-min').click(); await wait(); ok(await timer() === 'k,k2,true' && !(await log('k2')), `${T}: the minutes start its timer, nothing is ticked`); await tick(6); await stop(); ok(await log('k2') === '2026-12-30:6' && await p.evaluate(() => taskLastDone(findTask('k'))) === '2026-12-30', `${T}: Stop finishes the daily task`);
    // ---- deleted, backup
    await p.evaluate(() => openNotesDialog(findTask('c'), 'c1')); await wait(); await dlg().getByLabel('Delete notes').click(); await wait(); ok(!('notes' in await part('c1')) && (await part('c2')).notes === 'Scrub', `${T}: Delete notes takes only that step's`);
    ok(await wide(), `${T}: fits`); ok(!errors.length, `${T}: no page errors ${errors.join(' / ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} check(s) failed` : 'all passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
