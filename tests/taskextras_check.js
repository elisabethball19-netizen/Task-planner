/* Logic checks for the 2026-12-23 simplify batch: every field in view in the task windows, notes on a task, the backup reminder and
   the tap-a-date tip on This Week. Both pages, 360px. Run from the repo root: node tests/taskextras_check.js */
const { chromium } = require('playwright');
const { pickSched, tapMonths } = require('./task_form.js');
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
const LONG = 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, acceptDownloads: true }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));   // a Wednesday
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]'); await p.waitForTimeout(80);
    const top = () => p.locator('.form-dialog').last(), box = sel => top().locator(sel);
    const task = name => p.evaluate(n => appData.tasks.find(t => t.name === n), name);
    const edit = name => p.evaluate(n => { openTaskDialog(appData.tasks.find(t => t.name === n)); }, name);
    const save = async () => { await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(120); };

    // ---- Everything in view (S155, her ask 2026-12-27): no More options fold; Active months above Notes
    const order = () => top().evaluate(d => [...d.querySelectorAll('.field-label')].filter(e => e.offsetParent).map(e => e.firstChild.textContent.trim()).join('|'));
    await edit('Mop floors'); await p.waitForTimeout(80);
    ok(await box('[data-more]').count() === 0 && !(await top().innerText()).includes('More options') && await order() === 'Task|How long does it take you?|Schedule|When|In a full week|Active months|Notes|Who does it?|Linked tasks|Steps|Tags', `${T}: Edit task shows everything, Active months above Notes (${await order()})`);
    await p.screenshot({ path: `${shots}/${T}-edit-flat-360.png` }); await box('[data-field=months]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-edit-flat-2-360.png` }); await box('[data-keep-off]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-edit-flat-3-360.png` });
    await pickSched(p, 'interval'); ok(await order() === 'Task|How long does it take you?|Schedule|Starting|On|Ends|Active months|Notes|Who does it?|Linked tasks|Steps|Tags', `${T}: Exact date: Starting, On and Ends after Schedule (${await order()})`); await pickSched(p, 'turn');
    await box('[data-field=notes]').fill('  Blue bottle under the sink\nOnly on tile  ');
    await save();
    ok((await task('Mop floors')).notes === 'Blue bottle under the sink\nOnly on tile', `${T}: the note saves, trimmed`);
    await p.click('#undo'); ok(!('notes' in await task('Mop floors')), `${T}: Undo takes it away`);
    await p.click('#redo'); ok(!!(await task('Mop floors')).notes, `${T}: Redo brings it back`);
    await edit('Mop floors'); await box('[data-field=notes]').fill('changed'); await p.goBack(); await p.waitForTimeout(100);
    ok((await task('Mop floors')).notes.startsWith('Blue'), `${T}: Back leaves the note as it was`);
    await edit('Mop floors'); await save(); ok(!(await p.locator('.form-dialog').count()) && (await task('Mop floors')).parts.length === 3, `${T}: saving untouched keeps steps and note`);
    // No month picked: the months window says why
    await edit('Clean the gutters');
    await tapMonths(p, [4, 5, 10, 11]);
    ok((await top().locator('.form-dialog-error').textContent()).includes('month') && await top().locator('.month-chips').isVisible(), `${T}: no month picked: the months window says so and stays open`);
    await p.goBack(); await p.waitForTimeout(140); ok((await box('[data-field=months]').innerText()).trim() === 'Apr–May, Oct–Nov', `${T}: Back out of it keeps the months (${await box('[data-field=months]').innerText()})`);
    await p.goBack(); await p.waitForTimeout(80);
    // One-time task: no months or links in it
    await edit('Pack for a trip');
    ok(!(await box('[data-field=months]').isVisible()) && await box('[data-field=notes]').isVisible() && await box('[data-parts]').count() === 1, `${T}: a one-time task has notes, steps and tags only`);
    await p.goBack(); await p.waitForTimeout(80);

    // ---- Notes where a task is open; text is safe
    await p.evaluate(l => commitChange('x', d => { for (const n of ['Vacuum the main floor', 'Dishes and kitchen reset']) { const t = d.tasks.find(x => x.name === n); t.notes = `<b>Bag type C</b> ${l}`; touch(t); } d.week = makeWeekPlan(d, '2026-12-16'); const e = d.week.entries.find(x => d.tasks.find(t => t.id === x.taskId).name === 'Vacuum the main floor'); e.day = 2; }), LONG);
    await p.click('[data-view=today]');
    ok(await p.locator('.task-note').count() === 0, `${T}: Today shows no note on a closed task`);
    await p.locator('.days-planned [data-action=toggle-line][aria-label*=Vacuum]').first().click();
    ok((await p.locator('.task-note').textContent()).startsWith('<b>Bag type C</b>') && await p.locator('.days-task-actions .task-action').count() === 5, `${T}: opening it on Today shows the note above its actions`);
    await p.screenshot({ path: `${shots}/${T}-note-today-360.png` });
    await p.locator('.days-daily [data-action=toggle-line]').click();
    ok(await p.locator('.task-note').count() === 1 && await p.locator('.days-task-actions .task-action').allTextContents().then(x => x.join()) === 'Edit task', `${T}: a daily task with a note opens to the note and Edit task`);
    await p.locator('.days-task-actions [data-action=edit-entry]').click(); await p.waitForTimeout(60);
    ok((await box('[data-field=name]').inputValue()) === 'Dishes and kitchen reset', `${T}: Edit task opens that daily task`);
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.days-daily [data-action=toggle-line]').count() === 1, `${T}: daily tasks without a note keep no menu`);
    await p.click('[data-view=week]'); await p.locator('.plan-task [data-action=toggle-line]', { hasText: 'Vacuum' }).first().click();
    ok(await p.locator('.plan-task .task-note').count() === 1, `${T}: This Week shows the note on the open task`);

    // ---- Tap-a-date tip
    ok(await p.locator('[data-day-tip]').isVisible(), `${T}: This Week says a date can be tapped`);
    await p.screenshot({ path: `${shots}/${T}-week-tip-360.png` });
    await p.locator('[data-day-tip] .tip-x').click(); await p.click('[data-view=today]'); await p.click('[data-view=week]');
    ok(!(await p.locator('[data-day-tip]').isVisible()), `${T}: its X hides it for good`);

    // ---- Backup reminder
    const due = await p.evaluate(() => [[{}, '2026-12-23'], [{ first: '2026-12-16' }, '2026-12-17'], [{ first: '2026-12-16' }, '2026-12-18'], [{ first: '2026-01-01', saved: '2026-12-16' }, '2027-01-14'], [{ first: '2026-01-01', saved: '2026-12-16' }, '2027-01-15'], [{ first: '2026-01-01', saved: '2026-12-01', asked: '2026-12-20' }, '2027-01-10'], [{ first: 'x', saved: 5 }, '2027-01-10']].map(([n, t]) => backupDue(n, t)).join());
    ok(due === 'false,false,true,false,true,false,false', `${T}: asks after 2 days (S227), then 30 days after the last backup or reminder (${due})`);
    const at = async d => { await p.clock.setFixedTime(new Date(`${d}T10:00:00`)); await p.reload(); await p.waitForTimeout(150); };
    await at('2026-12-16'); ok(!(await p.locator('.form-dialog').count()), `${T}: nothing on the first day`);
    await at('2026-12-17'); ok(!(await p.locator('.form-dialog').count()), `${T}: nor on the second`);
    await at('2026-12-18'); ok((await top().getAttribute('aria-label')) === 'Save a backup?', `${T}: after two days it asks`);
    await p.screenshot({ path: `${shots}/${T}-backup-reminder-360.png` });
    await p.goBack(); await p.waitForTimeout(80); ok(!(await p.locator('.form-dialog').count()) && await p.locator('.days-card').count() > 0, `${T}: Back closes it, still on Today`);
    await at('2026-12-19'); ok(!(await p.locator('.form-dialog').count()), `${T}: not again the next day`);
    await at('2027-01-22'); ok((await top().innerText()).includes('Clearing the browser’s data'), `${T}: the reminder says what erases the data`);
    const [dl] = await Promise.all([p.waitForEvent('download'), top().locator('[data-backup-now]').click()]);
    ok(dl.suggestedFilename().startsWith('task-planner-backup 2027-01-22') && (await p.evaluate(() => backupNote().saved)) === '2027-01-22', `${T}: Save backup saves the file and remembers the day`);
    await p.waitForTimeout(100); await p.click('#settings'); await p.locator('[data-settings-group=backups] summary').click();
    ok((await p.textContent('#backupLine')).includes('Jan 22'), `${T}: Settings > Backups shows the last backup (${await p.textContent('#backupLine')})`);
    await at('2027-02-20'); ok(!(await p.locator('.form-dialog').count()), `${T}: quiet for 30 days after a backup`);
    ok(!(await p.evaluate(() => JSON.stringify(makeBackup()).includes('backupReminder'))), `${T}: the reminder's dates stay out of the backup`);
    // S227, S228: before the start, Samsung's browser suggests Chrome, other browsers say to install first, the installed app says neither
    { const link = `${base}/${T === 'index' ? '' : 'test.html'}`, samsung = 'Mozilla/5.0 (Linux; Android 15; SM-S921U) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36';
    for (const [ua, installed, want] of [[undefined, false, 'Installing the app?'], [undefined, true, ''], [samsung, false, 'Your tasks are kept inside this browser'], [samsung, true, 'Your tasks are kept inside this browser']]) {
      const c2 = await browser.newContext({ viewport: { width: 360, height: 760 }, userAgent: ua }), q = await c2.newPage();
      await q.addInitScript(on => { if (on) { const real = window.matchMedia.bind(window); window.matchMedia = x => x === '(display-mode: standalone)' ? { matches: true, addEventListener() {} } : real(x); } navigator.clipboard.writeText = async t => { window.copied = t; }; }, installed);
      await q.goto(`${base}/${page}`); await q.waitForSelector('.welcome-card');
      const text = await q.locator('.install-note').count() ? await q.locator('.install-note').innerText() : '';
      ok(want ? text.startsWith(want) : text === '', `${T}: before the start, ${ua ? 'Samsung' : 'another browser'}${installed ? ', installed' : ''}: ${want || 'no note'}`);
      if (!installed) await q.screenshot({ path: `${shots}/${T}-${ua ? 'samsung' : 'install'}-360.png` });
      if (ua) { await q.click('.install-note button'); await q.waitForTimeout(100); ok(await q.locator('.install-note button').innerText() === 'Link copied' && await q.evaluate(() => window.copied) === link, `${T}: Copy link copies this app's link`); }
      await q.click('[data-action=starter]'); await q.waitForTimeout(100); ok(!(await q.locator('.install-note').count()), `${T}: gone once started`);
      await c2.close(); } }
    // Quick add has the same line (S73)
    { const q = p.locator('.form-dialog').last(), f = x => q.locator(x), last = () => p.evaluate(() => { const t = appData.tasks[appData.tasks.length - 1]; return { name: t.name, notes: t.notes, who: t.who, kind: t.kind, repeats: t.repeats }; }), saveQ = async () => { await f('[data-dialog-act=save]').click(); await p.waitForTimeout(150); };
    await p.evaluate(() => { commitChange('x', d => { d.people.push(touch({ id: 'kid', name: 'Bartholomew-Alexander' })); d.events.push(touch({ id: 'tq', kind: 'trip', name: 'Lake', date: addDays(todayString(), 5), endDate: addDays(todayString(), 6), repeat: 'none' })); }); openQuickAdd(); });
    ok(!(await q.innerText()).includes('More options') && await f('details').count() === 0 && await f('[data-field=notes]').isVisible() && await f('[data-field=who]').isVisible() && await f('[data-steps]').count() + await f('[data-parts]').count() > 0 && await f('[data-tags-field]').isVisible(), `${T}: Quick add shows notes, who, steps and tags, with no fold (S160)`);
    await p.screenshot({ path: `${shots}/${T}-quickadd-360.png` });
    await f('[data-field=name]').fill('Take out the recycling'); await f('[data-field=notes]').fill('Blue bin'); await f('[data-field=who]').click(); await p.locator('.form-dialog').last().locator('text=Bartholomew').click(); await p.waitForTimeout(120);
    await p.waitForTimeout(350); await p.screenshot({ path: `${shots}/${T}-quickadd-more-360.png` });
    await f('[data-when-clear]').click(); ok(await f('[data-field=notes]').inputValue() === 'Blue bin' && await f('[data-field=who]').getAttribute('data-value') === 'kid', `${T}: changing the date keeps both`);
    await f('[data-mode=pack]').click(); ok(await f('[data-field=notes]').count() === 0 && await f('[data-new-kind], [data-new-always]').count() > 0, `${T}: the Packing list tab has its own options (S87), not the task's`); await f('[data-mode=task]').click(); ok(await f('[data-field=notes]').inputValue() === 'Blue bin' && await f('[data-field=who]').getAttribute('data-value') === 'kid', `${T}: and back again keeps them`);
    await f('[data-field=repeat]').click(); await p.waitForTimeout(100); ok(await f('[data-field=notes]').inputValue() === 'Blue bin' && await f('[data-field=who]').getAttribute('data-value') === 'kid', `${T}: Repeats carries them over`);
    await f('[data-field=repeat]').click(); await p.waitForTimeout(100); ok(await f('[data-field=notes]').inputValue() === 'Blue bin' && await f('[data-field=who]').getAttribute('data-value') === 'kid', `${T}: and back`); await saveQ();
    ok(JSON.stringify(await last()) === JSON.stringify({ name: 'Take out the recycling', notes: 'Blue bin', who: 'kid', kind: 'turn', repeats: false }), `${T}: they save with the task`);
    await p.evaluate(() => openQuickAdd()); ok(await f('[data-field=notes]').inputValue() === '' && !(await f('[data-field=who]').getAttribute('data-value')), `${T}: empty the next time`); await f('[data-field=name]').fill('Plain one'); await saveQ();
    const plain = await last(); ok(plain.name === 'Plain one' && !('notes' in plain && plain.notes) && !plain.who, `${T}: a plain task saves without them`); }
    // S126: Steps and Tags too, kept through a new date, the Packing list tab and Repeats on and off
    { const f = x => p.locator('.form-dialog').last().locator(x), w = () => p.waitForTimeout(150), sum = async () => (await f('[data-tags] .recipe-tag-chip').allInnerTexts()).map(x => x.replace('×', '').trim()).join(', '), tap = async x => { await f(x).click(); await w(); };
    const step = async (n, m) => { await tap('[data-action=add-part]'); await f('[data-step=name]').fill(n); if (m) await f('[data-step=minutes]').fill(m); await tap('[data-dialog-act=save]'); };
    const kept = async s => (await sum()) === s && (await f('[data-parts] .prep-line').count()) === 2 && (await f('[data-tags] .recipe-tag-chip').count()) === 2;
    const count = () => p.evaluate(() => appData.tasks.length), tags0 = await p.evaluate(() => appData.groups.length), n0 = await count();
    await p.evaluate(() => openQuickAdd()); await w(); await f('[data-field=name]').fill('Paint outside doors');
    await step('Sand the doors', '30'); ok(await f('[data-field=minutes]').inputValue() === '30' && await f('[data-field=minutes]').evaluate(e => e.readOnly) && !(await f('[data-minutes-optional]').isVisible()), `${T}: Quick add, timed steps fill in the minutes`);
    await step(LONG); ok(!(await f('[data-field=minutes]').evaluate(e => e.readOnly)) && await f('[data-minutes-optional]').isVisible(), `${T}: Quick add, a step without minutes frees the box again`);
    await tap('[data-action=add-tag]'); await tap('[data-suggest] [data-put="Floors"]'); await f('[data-field=tag]').fill('Outside jobs'); await tap('[data-dialog-act=save]');
    const line = 'Floors, Outside jobs'; ok(await kept(line), `${T}: Quick add takes steps and tags (${await sum()})`);
    ok((await count()) === n0 && (await p.evaluate(() => appData.groups.length)) === tags0, `${T}: nothing is saved before the check`);
    await f('[data-tags-field]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-quickadd-steps-360.png` });
    await tap('[data-when-clear]'); ok(await kept(line), `${T}: a new date keeps them`);
    await tap('[data-mode=pack]'); await tap('[data-mode=task]'); ok(await kept(line), `${T}: the Packing list tab and back keeps them`);
    await tap('[data-field=repeat]'); ok(await kept(line), `${T}: Repeats on keeps them`); await tap('[data-field=repeat]'); ok(await kept(line), `${T}: Repeats off keeps them`);
    await tap('[data-action=edit-part][data-index="1"]'); await f('[data-step=minutes]').fill('45'); await tap('[data-dialog-act=save]'); ok(await f('[data-field=minutes]').inputValue() === '75', `${T}: an edited step updates the total`);
    await tap('[data-action=edit-part][data-index="0"]'); await tap('[data-dialog-act=cancel]'); ok(await kept(line), `${T}: X on a step leaves it`);
    await tap('[data-dialog-act=save]');
    const got = () => p.evaluate(() => { const t = appData.tasks.find(t => t.name === 'Paint outside doors'); return t && { m: t.minutes, r: t.repeats, parts: t.parts.map(p => [p.minutes, p.lastDone, !!p.id]), tags: taskTags(appData, t).map(g => g.name) }; });
    ok(JSON.stringify(await got()) === JSON.stringify({ m: 75, r: false, parts: [[30, null, true], [45, null, true]], tags: ['Floors', 'Outside jobs'] }), `${T}: they save with the task (${JSON.stringify(await got())})`);
    await p.evaluate(() => undoChange()); await w(); ok(!(await got()) && (await p.evaluate(() => appData.groups.length)) === tags0, `${T}: one Undo takes back the task and its new tag`); await p.evaluate(() => redoChange()); await w(); ok((await got())?.tags.length === 2, `${T}: Redo brings both back`);
    await edit('Paint outside doors'); await w(); ok(await f('[data-parts] .prep-line').count() === 2 && await f('[data-tags] .recipe-tag-chip').count() === 2, `${T}: Edit task shows the same`); await tap('[data-dialog-act=cancel]');
    await p.evaluate(() => openQuickAdd()); await w(); ok(await sum() === '' && await f('[data-parts] .prep-line').count() === 0, `${T}: the next Quick add starts empty`); await tap('[data-action=add-part]'); await p.goBack(); await w(); ok(await f('[data-tags-field]').count() === 1, `${T}: Back closes only the step window`); await p.goBack(); await w(); ok(!(await p.locator('.form-dialog').count()), `${T}: and again closes Quick add`); }
    // S128: How long is optional for every task; a number outside 0 to 600 is still refused
    { const f = x => p.locator('.form-dialog').last().locator(x), w = () => p.waitForTimeout(150), m = n => p.evaluate(n => appData.tasks.find(t => t.name === n)?.minutes, n), saveIt = async () => { await f('[data-dialog-act=save]').click(); await w(); }, err = () => f('.form-dialog-error').textContent();
    await p.evaluate(() => openTaskDialog(null)); await w(); ok(await f('[data-field=minutes]').inputValue() === '' && await f('[data-minutes-optional]').isVisible(), `${T}: New task starts with empty, optional minutes`);
    await f('[data-field=name]').fill('Empty trash'); await pickSched(p, 'days'); await f('[data-field=minutes]').fill('601'); await saveIt(); ok((await err()).includes('0 to 600'), `${T}: 601 is still refused`);
    await f('[data-field=minutes]').fill(''); await saveIt(); ok(await m('Empty trash') === 15, `${T}: a repeating task saves without minutes, as 15`);
    await p.evaluate(() => { commitChange('x', d => { Object.assign(d.tasks.find(t => t.name === 'Empty trash'), { minutes: 9, timedRuns: [9, 9] }); }); }); await edit('Empty trash'); await w(); await f('[data-field=minutes]').fill(''); await p.screenshot({ path: `${shots}/${T}-edit-nominutes-360.png` }); await saveIt();
    ok(await m('Empty trash') === 15 && !(await task('Empty trash')).timedRuns, `${T}: clearing them in Edit task works, and the timer's average starts over`);
    await p.evaluate(() => openQuickAdd()); await w(); await f('[data-field=repeat]').click(); await w(); ok(await f('[data-field=minutes]').inputValue() === '', `${T}: Quick add's empty minutes stay empty with Repeats on`); await f('[data-dialog-act=cancel]').click(); await w();
    await p.evaluate(() => openQuickAdd({ name: 'Half timed', parts: [{ id: 'a', name: 'One', minutes: 30, lastDone: null }, { id: 'b', name: 'Two', minutes: null, lastDone: null }] })); await w(); await f('[data-field=minutes]').fill('20'); await saveIt(); ok((await err()).includes('use up the whole task'), `${T}: Quick add refuses a total smaller than its steps, like Edit task`);
    await f('[data-field=minutes]').fill(''); await saveIt(); ok(await m('Half timed') === 35, `${T}: left empty, there is room for the steps`); await edit('Half timed'); await w(); await saveIt(); ok(!(await p.locator('.form-dialog').count()), `${T}: and Edit task takes it as it is`); }
    // S133: 0 minutes, in Quick add, Edit task and steps; no minutes show on its rows
    { const f = x => p.locator('.form-dialog').last().locator(x), w = () => p.waitForTimeout(150), saveIt = async () => { await f('[data-dialog-act=save]').click(); await w(); }, m = n => p.evaluate(n => appData.tasks.find(t => t.name === n)?.minutes, n);
    const milk = 'Remind my husband to pick up milk on the way home from work'; await p.evaluate(() => showView('today')); await p.evaluate(() => openQuickAdd()); await w(); await f('[data-field=name]').fill(milk); await f('[data-field=minutes]').fill('0');
    await f('[data-field=repeat]').click(); await w(); ok(await f('[data-field=minutes]').inputValue() === '0', `${T}: 0 stays with Repeats on`); await f('[data-field=repeat]').click(); await w(); ok(await f('[data-field=minutes]').inputValue() === '0', `${T}: and off again`); await saveIt(); ok(await m(milk) === 0, `${T}: Quick add saves 0 minutes`);
    const row = p.locator('.days-task', { hasText: milk }).first(); ok(await row.count() === 1 && await row.locator('.days-task-min').count() === 0, `${T}: on Today without minutes`); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${T}-zero-today-360.png` });
    await p.evaluate(() => showView('week')); await w(); ok(!(await p.locator('.plan-task').allInnerTexts()).some(t => /(^|\D)0 min/.test(t)), `${T}: nor on This Week`); await p.screenshot({ path: `${shots}/${T}-zero-week-360.png`, fullPage: true });
    await edit(milk); await w(); ok(await f('[data-field=minutes]').inputValue() === '0', `${T}: Edit task shows the 0`);
    for (const n of ['Text', 'Call']) { await f('[data-action=add-part]').click(); await w(); await f('[data-step=name]').fill(n); await f('[data-step=minutes]').fill('0'); await saveIt(); } ok(await f('[data-field=minutes]').inputValue() === '0', `${T}: steps of 0 add up to 0`); await saveIt(); ok(await m(milk) === 0 && !(await p.locator('.form-dialog').count()), `${T}: and save`);
    await p.evaluate(n => { taskSelection.add(appData.tasks.find(t => t.name === n).id); openBatchEdit(); }, 'Plain one'); await w(); await f('[data-field=minutes]').fill('0'); await saveIt(); ok(await m('Plain one') === 0, `${T}: 0 works when editing several`); await p.evaluate(() => { taskSelection.clear(); showView('today'); }); await w(); }
    // S127: 'Who does it?' turned off in Settings > Display: gone everywhere, names kept, every task counts as hers
    { const f = x => p.locator('.form-dialog').last().locator(x), w = () => p.waitForTimeout(150), id = await p.evaluate(() => appData.tasks.find(t => t.who === 'kid').id);
    const st = () => p.evaluate(id => { const t = appData.tasks.find(x => x.id === id); return { who: t.who, helper: helperName(appData, t), rows: taskListRows(appData, todayString(), currentListView()).length }; }, id);
    await p.evaluate(() => { showView('tasks'); setTaskListView({ who: 'kid' }); }); const on = await st(); ok(on.helper === 'Bartholomew-Alexander', `${T}: who does it shows by default`);
    const flip = async v => { await p.click('#settings'); if (!(await p.locator('[data-setting=showWho]').isVisible())) { if (!(await p.locator('[data-settings-group=display]').evaluate(d => d.open))) await p.locator('[data-settings-group=display] > summary').click(); if (!(await p.locator('[data-display-section=cards]').evaluate(d => d.open))) await p.locator('[data-display-section=cards] > summary').click(); } await p.locator('[data-setting=showWho]').setChecked(v); await w(); };
    await flip(false); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${T}-settings-who-360.png` }); await p.click('#settingsCancel'); await w(); ok((await st()).helper === on.helper, `${T}: X in Settings puts it back on`);
    await flip(false); await p.click('#settingsDone'); await w();
    const off = await st(); ok(off.who === 'kid' && off.helper === '' && off.rows > on.rows, `${T}: off hides the name but keeps it, and a Who filter lets go`);
    await p.evaluate(() => openTaskListFilter()); await w(); ok(!(await p.locator('.form-dialog').last().innerText()).includes('Who does it'), `${T}: not in the filter`); await p.goBack(); await w();
    await p.evaluate(id => { taskSelection.add(id); openBatchEdit(); }, id); await w(); ok(await f('[data-field=who]').count() === 0 && await f('[data-field=minutes]').count() === 1, `${T}: not in editing several tasks`); await f('[data-field=minutes]').fill('22'); await f('[data-dialog-act=save]').click(); await w(); await p.evaluate(() => { taskSelection.clear(); renderView(); });
    await p.evaluate(id => openTaskDialog(findTask(id)), id); await w(); ok(await f('[data-field=who]').count() === 0 && !(await f('.form-dialog-body').innerText()).includes('Barth'), `${T}: not in Edit task`); await f('[data-field=notes]').fill('Green bin'); await f('[data-dialog-act=save]').click(); await w();
    ok(await p.evaluate(id => { const t = findTask(id); return t.who === 'kid' && t.notes === 'Green bin' && t.minutes === 22; }, id), `${T}: editing keeps the hidden name`);
    await p.evaluate(() => openQuickAdd()); await w(); await f('[data-field=name]').fill('Sweep the porch'); ok(await f('[data-field=who]').count() === 0 && await f('[data-field=notes]').isVisible(), `${T}: not in Quick add`); await p.screenshot({ path: `${shots}/${T}-quickadd-nowho-360.png` });
    await f('[data-field=repeat]').click(); await w(); ok(await f('[data-field=who]').count() === 0, `${T}: nor with Repeats on`); await f('[data-field=repeat]').click(); await w(); await f('[data-dialog-act=save]').click(); await w(); ok(await p.evaluate(() => { const t = appData.tasks.at(-1); return t.name === 'Sweep the porch' && !t.who; }), `${T}: Quick add saves without it`);
    const mins = () => p.evaluate(id => { const old = appData.week; appData.week = { ...old, entries: [newEntry({ taskId: id, day: 0 })] }; const n = plannedMinutes(appData); appData.week = old; return n; }, id);
    ok(await mins() === 22, `${T}: its minutes count while off`); await flip(true); await p.click('#settingsDone'); await w(); ok(await mins() === 0 && (await st()).helper === 'Bartholomew-Alexander', `${T}: on again: the name is back and its minutes don't count`); await p.evaluate(() => { setTaskListView({ who: 'all' }); showView('today'); }); await w(); }
    /* v177: Notes with the keyboard up stops above the check / X bar, heading in view (her note 2026-12-23), short or long, both windows */
    for (const [where, open] of [['Quick add', () => openQuickAdd()], ['Edit task', () => openTaskDialog(appData.tasks.find(t => t.name === 'Plain one'))]]) for (const [size, text] of [['empty', ''], ['long', 'Filter size 16 by 25. '.repeat(9).trim()]]) {
      await p.evaluate(open); await p.waitForTimeout(80);
      if (!(await top().locator('[data-field=notes]').isVisible())) await top().locator('details:has([data-field=notes]) > summary').click();
      await box('[data-field=notes]').fill(text); await box('[data-field=notes]').evaluate(e => e.blur());
      await p.evaluate(() => Object.defineProperty(visualViewport, 'height', { value: 440, configurable: true }));
      await box('[data-field=notes]').evaluate(e => { const b = e.closest('.form-dialog-body'); e.focus({ preventScroll: true }); visualViewport.dispatchEvent(new Event('resize')); b.scrollTop = 0; b.scrollTop = e.getBoundingClientRect().bottom - document.querySelector('.keyboard-bar').getBoundingClientRect().top; }); // as Android leaves it: the box against the bar
      await p.waitForTimeout(500);
      const m = await box('[data-field=notes]').evaluate(e => { const r = e.getBoundingClientRect(), b = e.closest('.form-dialog-body').getBoundingClientRect(), bar = document.querySelector('.keyboard-bar'), h = [...e.closest('.form-dialog-body').querySelectorAll('*')].filter(x => !x.children.length && x.textContent.trim() === 'Notes').at(-1).getBoundingClientRect(); return { bar: !bar.hidden, gap: Math.round(bar.getBoundingClientRect().top - r.bottom), heading: Math.round(h.top - b.top) }; });
      ok(m.bar && m.gap >= 76 && m.heading >= 0, `${T}: ${where}, ${size} Notes with the keyboard up: room below it, heading in view (${JSON.stringify(m)})`);
      await p.screenshot({ path: `${shots}/${T}-notes-keyboard-${where.replace(' ', '-')}-${size}-360.png`, clip: { x: 0, y: 0, width: 360, height: 440 } });
      await p.evaluate(() => { Object.defineProperty(visualViewport, 'height', { get: () => innerHeight, configurable: true }); document.activeElement.blur(); visualViewport.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(100);
      await box('[data-dialog-act=cancel]').click(); await p.waitForTimeout(100);
    }
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
