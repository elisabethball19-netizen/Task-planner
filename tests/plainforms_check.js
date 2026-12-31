/* Logic checks for S287 (her ask 2026-12-30): Quick add, New task and Edit task have only the name and the schedule. Steps are changed on the
   card (`openEditStep`, `changeStep` in js/tasklist.js), links there too, notes and tags by two icons (`openNotesDialog`, `openTagsDialog`,
   `withNoteMark` in js/library.js). Fixed clock (Wed 2026-12-30). Run: node tests/plainforms_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { pickSched, tickStepRow } = require('./task_form.js');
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
    await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => {
      commitChange('x', d => { d.settings.setupDone = true; const add = f => d.tasks.push(makeTask({ kind: 'turn', every: 1, unit: 'week', minutes: 10, lastDone: '2026-12-20', ...f }));
        d.groups.push({ id: 'up', name: 'Upstairs', changedAt: 1 });
        const parts = [{ id: 'c1', name: 'Sinks', minutes: 15, lastDone: '2026-12-20' }, { id: 'c2', name: 'Tubs', minutes: 20, lastDone: '2026-12-21' }, { id: 'c3', name: 'Floors', minutes: 5, lastDone: '2026-12-21' }];
        add({ id: 'c', name: 'Clean bathrooms', minutes: 40, parts, notes: 'Blue spray only', tags: ['up'] });
        add({ id: 'long', name: 'Vacuum the couch cushions and under the living room rug', notes: 'Use the brush' });
        add({ id: 'k', name: 'Kegels', kind: 'always', unit: 'day', minutes: 5 });
        add({ id: 'pz', name: 'Pool', paused: true, parts: [{ id: 'z1', name: 'Skim', minutes: null, lastDone: null }] });
        add({ id: 'o', name: 'Sort the garage', repeats: false, minutes: 40, lastDone: null, parts: [{ id: 'o1', name: 'Shelves', minutes: null, lastDone: null }] });
        add({ id: 'f', name: 'Fold towels', link: { taskId: 'c', partId: 'c2', days: 1 } }); });
      refreshWeek(); saveQuietly(d => { const D = dayIndex('2026-12-30', firstWeekday(d)); d.week.entries = ['c:c1', 'c:c2', 'c:c3', 'long', 'f>1', 'o'].map(x => { const [w, o] = x.split('>'), [taskId, partId] = w.split(':'); return newEntry({ taskId, partId: partId || null, day: D + Number(o || 0) }); }); });
      undoStack = []; noteBackup({ asked: '2026-12-30' }); showView('week');
    });
    const wait = () => p.waitForTimeout(90), dlg = () => p.locator('.form-dialog').last(), save = async () => { await dlg().locator('[data-dialog-act=save]').click(); await wait(); }, none = async () => await p.locator('.form-dialog').count() === 0;
    const card = t => p.locator('.plan-task:not(.steps-list .plan-task)', { hasText: t }).first(), open = async t => { await card(t).locator('.plan-task-toggle').first().click(); await wait(); };
    const get = id => p.evaluate(id => findTask(id), id), acts = c => c.locator('.plan-task-actions').first().locator('.task-action').allInnerTexts().then(a => a.map(x => x.trim()).join('|'));
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), undos = () => p.evaluate(() => undoStack.length);
    const fields = () => dlg().locator('.field-label').allInnerTexts().then(a => a.join('|')), gone = async w => { const t = await fields(); ok(!/Steps|Linked|Notes|Tags/.test(t) && await dlg().locator('[data-field=notes],[data-parts],[data-links],[data-tags]').count() === 0, `${T}: ${w} has no steps, links, notes or tags (${t.replace(/\s+/g, ' ')})`); };
    // ---- the icons and the note mark on This Week
    await open('Vacuum'); let c = card('Vacuum');
    ok(await acts(c) === 'Edit task|Done|Change task|Reschedule|Not this week|Tags|Notes|Start timer', `${T}: eight icons (${await acts(c)})`);
    ok(await c.locator('.note-mark').count() === 1 && await c.locator('.task-note').count() === 0, `${T}: the note is an icon beside the name`);
    ok(await c.evaluate(e => { const m = e.querySelector('.note-mark svg').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e.querySelector('.plan-task-title')); const l = r.getClientRects()[0]; return Math.abs((m.top + m.bottom) / 2 - (l.top + l.bottom) / 2) < 4 && m.right <= e.querySelector('.plan-task-toggle').getBoundingClientRect().left; }), `${T}: level with the first line, clear of the arrow`);
    ok(await wide(), `${T}: fits`); await p.screenshot({ path: `${shots}/${T}-plain-week.png` });
    await c.locator('.note-mark').click(); await wait(); ok(await dlg().locator('[data-field=notes]').inputValue() === 'Use the brush' && /Vacuum/.test(await dlg().getAttribute('aria-label')) && !/Vacuum/.test(await dlg().innerText()), `${T}: the icon opens the note`); await p.screenshot({ path: `${shots}/${T}-plain-notes.png` });
    await dlg().locator('[data-field=notes]').fill('Changed'); await p.goBack(); await wait(); ok((await get('long')).notes === 'Use the brush' && await none(), `${T}: Back keeps the old note`);
    let n = await undos(); await c.locator('[data-action=notes]').last().click(); await wait(); await save(); ok(await undos() === n && await none(), `${T}: nothing changed saves nothing`);
    await c.locator('[data-action=notes]').last().click(); await wait(); await dlg().locator('[data-field=notes]').fill('  Short brush <b> '); await save(); ok((await get('long')).notes === 'Short brush <b>' && await undos() === n + 1, `${T}: Notes saves, one Undo`);
    await c.locator('[data-action=notes]').last().click(); await wait(); await dlg().getByLabel('Delete notes').click(); await wait(); ok((await get('long')).notes === undefined && await card('Vacuum').locator('.note-mark').count() === 0, `${T}: deleting the note takes the icon away`);
    await p.evaluate(() => undoChange()); await wait(); ok((await get('long')).notes === 'Short brush <b>', `${T}: Undo brings it back`);
    // ---- tags
    c = card('Vacuum'); await c.locator('[data-action=tags]').click(); await wait(); await dlg().locator('[data-put="Upstairs"]').click(); await dlg().locator('[data-field=tag]').fill('Weekend'); await p.screenshot({ path: `${shots}/${T}-plain-tags.png` });
    n = await undos(); await save(); ok(await p.evaluate(() => taskTags(appData, findTask('long')).map(g => g.name).sort().join()) === 'Upstairs,Weekend' && await undos() === n + 1, `${T}: Tags adds one she has and a new one, one Undo`);
    await c.locator('[data-action=tags]').click(); await wait(); await save(); ok(await undos() === n + 1, `${T}: tags unchanged saves nothing`);
    await p.evaluate(() => undoChange()); await wait(); ok(await p.evaluate(() => !(findTask('long').tags || []).length && !appData.groups.some(g => g.name === 'Weekend')), `${T}: Undo takes both off`);
    // ---- a step on its day: Edit step, delete
    await open('Clean bathrooms'); c = card('Clean bathrooms'); await c.locator('[data-box$="|steps"]').click(); await wait(); await c.locator('.steps-list .link-row-toggle').nth(1).click(); await wait();
    const stepActs = await c.locator('.steps-list .task-action').allInnerTexts(); ok(stepActs.map(x => x.trim())[0] === 'Edit step' && stepActs.at(-1).trim() === 'Start timer' && !stepActs.some(x => /Edit task/.test(x)), `${T}: a step's line has Edit step (${stepActs.map(x => x.trim()).join('|')})`);
    await c.locator('.steps-list [data-action=edit-step]').click(); await wait(); await p.screenshot({ path: `${shots}/${T}-plain-step.png` });
    await dlg().locator('[data-step=name]').fill('Tubs and showers'); await dlg().locator('[data-step=minutes]').fill('30'); await save();
    let t = await get('c'); ok(t.parts[1].name === 'Tubs and showers' && t.parts[1].lastDone === '2026-12-21' && t.minutes === 50, `${T}: name and minutes change, the date stays, the task follows (${t.minutes})`);
    ok((await get('f')).link.partId === 'c2', `${T}: the link to it stays`);
    c = card('Clean bathrooms'); if (!await c.locator('.steps-list [data-action=edit-step]').count()) { await c.locator('.steps-list .link-row-toggle').nth(1).click(); await wait(); }
    n = await undos(); await c.locator('.steps-list [data-action=edit-step]').click(); await wait(); await dlg().getByLabel('Delete step').click(); await wait();
    t = await get('c'); const f = await get('f'); ok(t.parts.map(x => x.id).join() === 'c1,c3' && t.minutes === 20 && f.link.taskId === 'c' && !f.link.partId && await undos() === n + 1, `${T}: Delete step: gone, minutes follow, its link goes to the whole task, one Undo (${t.minutes} ${JSON.stringify(f.link)})`);
    ok(!/Tubs/.test(await p.locator('#view').innerText()), `${T}: and off the week's cards`);
    await p.evaluate(() => undoChange()); await wait(); ok((await get('c')).parts.length === 3 && (await get('f')).link.partId === 'c2' && await p.evaluate(() => appData.week.entries.some(e => e.partId === 'c2')), `${T}: Undo brings the step, link and line back`);
    // deleting every step leaves the whole task planned
    await p.evaluate(() => { commitChange('x', d => { for (const id of ['c1', 'c2', 'c3']) changeStep(d, 'c', id, null); }); }); ok(await p.evaluate(() => !findTask('c').parts.length && appData.week.entries.filter(e => e.taskId === 'c' && !e.partId && !e.skipped).length === 1), `${T}: with no steps left the task keeps one line`); await p.evaluate(() => undoChange());
    // ---- on Tasks: name edits, box ticks; paused too
    await p.evaluate(() => { showView('tasks'); setGroupOpen('bucket:once', true); openTaskRow = 'o'; renderView(); }); await wait();
    const row = id => p.locator(`.task-row[data-task-id="${id}"]`); if (await row('o').count()) {
      await row('o').locator('[data-box$="|steps"]').click(); await wait(); await row('o').locator('.step-name').click(); await wait(); await row('o').locator('[data-action=edit-step]').click(); await wait(); ok(await dlg().locator('[data-step=name]').inputValue() === 'Shelves' && !(await get('o')).parts[0].lastDone, `${T}: a step's name opens its options, no tick (S298)`);
      await dlg().locator('[data-step=minutes]').fill('700'); await save(); ok(/0 to 600/.test(await dlg().innerText()), `${T}: wrong minutes say so`); await p.goBack(); await wait();
      await tickStepRow(p, row('o').locator('.steps-box')); await wait(); ok((await get('o')).parts[0].lastDone === '2026-12-30', `${T}: Done marks it (S302)`); await p.evaluate(() => undoChange()); await wait();
    } else ok(false, `${T}: the one-time task's row is there`);
    await p.evaluate(() => { setGroupOpen(document.querySelector('[data-group-id*=paused],[data-bucket*=paused]')?.dataset.groupId || 'bucket:paused', true); openTaskRow = 'pz'; openBoxes.add('t:pz|steps'); renderView(); }); await wait();
    if (!await row('pz').count()) { await p.getByText(/^Paused/).first().click(); await wait(); }
    ok(await row('pz').locator('.step-name').count() === 1 && await row('pz').locator('.step-row input, .step-row-actions [data-action=done]').count() === 0, `${T}: a paused task shows its steps to edit, not to tick`); await row('pz').screenshot({ path: `${shots}/${T}-plain-paused.png` });
    const la = await row('pz').locator('.task-actions').first().innerText(); ok(/Notes/.test(la) && /Tags/.test(la), `${T}: Notes and Tags on Tasks`);
    // ---- the windows
    await p.evaluate(() => { openTaskDialog(findTask('c')); }); await wait(); await gone('Edit task'); ok(/from the steps/.test(await dlg().innerText()), `${T}: minutes still come from the steps`); await p.screenshot({ path: `${shots}/${T}-plain-edit.png` });
    await dlg().locator('[data-field=name]').fill('Bathrooms'); await save(); t = await get('c'); ok(t.name === 'Bathrooms' && t.parts.length === 3 && t.notes === 'Blue spray only' && t.tags.join() === 'up', `${T}: saving keeps steps, note and tags`);
    await p.evaluate(() => { openTaskDialog(findTask('f')); }); await wait(); ok(await dlg().locator('[data-links-lost]').isHidden(), `${T}: nothing about links yet`);
    await dlg().locator('[data-field=name]').fill('Fold'); await save(); ok((await get('f')).link?.partId === 'c2', `${T}: an edit keeps the link`);
    await p.evaluate(() => { openTaskDialog(findTask('f')); }); await wait(); await pickSched(p, 'days'); ok(/takes off its link to/.test(await dlg().locator('[data-links-lost]').innerText()), `${T}: another schedule says the link goes (${await dlg().locator('[data-links-lost]').innerText()})`); await p.screenshot({ path: `${shots}/${T}-plain-lost.png` });
    await save(); ok(!(await get('f')).link, `${T}: and it does`); await p.evaluate(() => undoChange());
    await p.evaluate(() => { openQuickAdd({}); }); await wait(); await gone('Quick add'); await p.screenshot({ path: `${shots}/${T}-plain-quick.png` });
    await dlg().locator('[data-field=name]').fill('Wipe fans'); await dlg().locator('[data-field=minutes]').fill('12'); await dlg().locator('[data-field=repeat]').click(); await p.waitForTimeout(200); await gone('Quick add with Repeats on');
    ok(await dlg().locator('[data-field=name]').inputValue() === 'Wipe fans' && await dlg().locator('[data-field=minutes]').inputValue() === '12', `${T}: name and minutes carry over`); await p.screenshot({ path: `${shots}/${T}-plain-new.png` });
    await dlg().locator('[data-field=repeat]').click(); await p.waitForTimeout(200); await save(); ok(await p.evaluate(() => { const x = appData.tasks.find(t => t.name === 'Wipe fans'); return x && x.minutes === 12 && !x.repeats && !x.parts.length && !x.notes; }), `${T}: Quick add saves it`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' / ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} check(s) failed` : 'all passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
