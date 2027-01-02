/* Logic checks for All tasks and To-do lists (her ask 2026-12-19): sorting and filtering, tick boxes and the bottom bar,
   batch edit, Done, Pause, Delete, saved to-do lists with ticks that mark tasks done, select / deselect all, folding lists, sort and filter sheets, Undo, both pages.
   Run from the repo root: node tests/tasklist_check.js */
const { chromium } = require('playwright');
const { pickSched, schedOf } = require('./task_form.js');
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
  {
    const p = await (await browser.newContext()).newPage(); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const g = makeGroup('Kitchen'), h = makeGroup('Floors'), o = makeGroup('Trips', false);
      const T = (name, f, gr = g) => makeTask({ groupId: gr.id, tags: [gr.id], repeats: gr.weekly !== false, name, ...f });
      const data = { ...emptyData(), groups: [g, h, o], tasks: [T('b dishes', { minutes: 10, lastDone: '2026-12-10' }), T('A mop', { minutes: 40, lastDone: '2026-12-01' }, h), T('c fresh', { minutes: 5, lastDone: '2026-12-16' }),
        T('Daily', { kind: 'always', every: 1, unit: 'day', minutes: 15 }), T('Pack', { minutes: 60 }, o), T('Paused one', { paused: true, minutes: 5 })] };
      const names = v => taskListRows(data, '2026-12-16', v).map(t => t.name).join();
      return { next: names({ sort: 'next' }), az: names({ sort: 'az' }), short: names({ sort: 'short' }), long: names({ sort: 'long' }), last: names({ sort: 'last' }), group: names({ sort: 'group' }), byTag: names({ q: 'floor' }), gone: names({ group: 'no-such-tag' }).split(',').length,
        kitchen15: names({ group: g.id, time: 15, sort: 'az' }), oneTime: names({ kind: 'oneTime' }), always: names({ kind: 'always' }), paused: names({ status: 'paused' }), all: taskListRows(data, '2026-12-16', { status: 'all' }).length };
    });
    ok(r.next.startsWith('A mop,Daily,b dishes') && r.next.endsWith('Pack'), `Up next: most due first, one-time last (${r.next})`);
    ok(r.az === 'A mop,b dishes,c fresh,Daily,Pack', `A to Z ignores case (${r.az})`);
    ok(r.short.startsWith('c fresh,b dishes') && r.long.startsWith('Pack,A mop'), `shortest and longest first (${r.short} / ${r.long})`);
    ok(r.last.startsWith('Daily,Pack,A mop'), `least recently done first, never done at the top (${r.last})`);
    ok(r.group === r.next, `the old Group sort falls back to Up next (tags, 2026-12-22) (${r.group})`);
    ok(r.byTag === 'A mop' && r.gone === 5, `search finds a task by its tag; a deleted tag in the filter shows everything (${r.byTag} / ${r.gone})`);
    ok(r.kitchen15 === 'b dishes,c fresh,Daily' && r.oneTime === 'Pack' && r.always === 'Daily' && r.paused === 'Paused one' && r.all === 6, `filters: tag and time, kind, paused (${r.kitchen15})`);
    // Weekdays (her ask 2026-12-19)
    const w = await p.evaluate(() => {
      const g = makeGroup('Home'), T = (name, f) => makeTask({ groupId: g.id, name, minutes: 20, ...f });
      const d = { ...emptyData(), groups: [g], tasks: [T('Daily not Sun', { kind: 'always', every: 1, unit: 'day', days: [0, 1, 2, 3, 4, 5] }), ...Array.from({ length: 8 }, (_, i) => T('Weekend only ' + i, { days: [5, 6] })), T('Two-daily weekdays', { every: 2, unit: 'day', minutes: 5, days: [0, 1, 2, 3, 4] })] };
      const plan = makeWeekPlan(d, '2026-12-14'), dw = { ...d, week: plan };
      return { sun: everyDayTasks(d, '2026-12-20').length, sat: everyDayTasks(d, '2026-12-19').length,
        weekend: plan.entries.filter(e => entryName(dw, e).startsWith('Weekend')).every(e => e.day >= 5),
        often: plan.entries.filter(e => entryName(dw, e) === 'Two-daily weekdays').map(e => e.day).join(),
        text: [daysText(d.tasks[0]), daysText(d.tasks[1]), daysText({ days: [0, 2, 4] }), daysText({})].join('|') };
    });
    ok(w.sun === 0 && w.sat === 1, 'an Every day task set to Mon–Sat is off on Sunday');
    ok(w.weekend, 'tasks limited to weekend days are only planned on Saturday and Sunday');
    ok(w.often.split(',').every(x => Number(x) <= 4) && new Set(w.often.split(',')).size === w.often.split(',').length, `frequent tasks keep to their days, never twice on one day (${w.often})`);
    ok(w.text === 'Mon–Sat|Sat, Sun|Mon, Wed, Fri|', `days read as short text (${w.text})`);
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    await p.click('[data-action=starter]'); await p.waitForTimeout(100);
    await p.evaluate(long => commitChange('Edit task', d => { d.tasks.find(t => t.name === 'Tidy the entry').name = long; }), LONG);
    const top = () => p.locator('.form-dialog').last();
    await p.click('[data-tab=lists]'); await p.screenshot({ path: `${shots}/${T}-nolists-360.png` });
    ok(await p.locator('main > .add-part[data-action=tdl-add]').isVisible(), `${T}: with no lists there is a New list button`); await p.click('[data-tab=groups]');
    ok(await p.locator('.library-tabs [data-tab]').count() === 3 && await p.getAttribute('[data-tab=groups]', 'aria-pressed') === 'true', `${T}: Tasks has Groups, All tasks and To-do lists`);
    await p.click('[data-tab=all]');
    const active = await p.evaluate(() => appData.tasks.filter(t => !t.paused).length);
    ok(await p.locator('.tl-row').count() === active && (await p.textContent('.tl-count')) === `${active} tasks`, `${T}: All tasks lists every active task, not in groups (${active})`);
    await p.screenshot({ path: `${shots}/${T}-tasklist-360.png` });
    // Sort A to Z
    ok(await p.locator('.page-title-row [data-action=tl-sort] svg').count() === 1 && await p.locator('.page-title-row [data-action=tl-filter] svg').count() === 1 && await p.locator('.tl-controls').count() === 0, `${T}: Sort and Filter are icons beside the +`);
    await p.click('[data-action=tl-sort]');
    ok(await top().evaluate(el => el.classList.contains('bottom-sheet')) && await top().locator('.sheet-handle').count() === 1 && await top().locator('.form-dialog-actions').count() === 0, `${T}: Sort opens a bottom sheet with a handle and no check row`);
    await p.waitForTimeout(300);
    const sheetBox = await top().locator('.form-dialog-panel').boundingBox(), vh = p.viewportSize().height;
    ok(Math.abs(sheetBox.y + sheetBox.height - vh) < 2, `${T}: the sheet sits on the bottom edge (${Math.round(sheetBox.y + sheetBox.height)} of ${vh})`);
    await p.screenshot({ path: `${shots}/${T}-tasklist-sort-sheet-360.png` });
    await top().locator('.sheet-choice', { hasText: 'A to Z' }).click(); await p.waitForTimeout(120);
    ok(await p.locator('.form-dialog').count() === 0, `${T}: a tap on a sort row sorts and closes`);
    const az = (await p.locator('.tl-title').allTextContents()).map(x => x.replace(/ \(\d+ min\)$/, ''));
    ok(JSON.stringify(az) === JSON.stringify([...az].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))) && (await p.getAttribute('[data-action=tl-sort]', 'aria-label')).includes('A to Z'), `${T}: Sort A to Z`);
    // Filter Kitchen, 15 min or less
    await p.click('[data-action=tl-filter]'); await top().locator('[data-filter=group]', { hasText: 'Kitchen' }).click(); await top().locator('[data-filter=time][data-value="15"]').click();
    await p.waitForTimeout(250); await p.screenshot({ path: `${shots}/${T}-tasklist-filter-360.png` });
    ok(await top().evaluate(el => el.classList.contains('bottom-sheet')) && await p.locator('.tl-row').count() === active && /^\d+ tasks? match(es)?\.$/.test(await top().locator('.filter-count').textContent()), `${T}: Filter is a bottom sheet; choices are a draft with a count`);
    await top().locator('[aria-label="Close without filtering"]').click(); await p.waitForTimeout(80);
    ok(await p.locator('.tl-row').count() === active && await p.getAttribute('[data-action=tl-filter]', 'aria-pressed') === 'false', `${T}: the X closes without filtering`);
    await p.click('[data-action=tl-filter]'); await top().locator('[data-filter=group]', { hasText: 'Kitchen' }).click(); await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await p.locator('.tl-row').count() === active, `${T}: Back closes without filtering`);
    await p.click('[data-action=tl-filter]'); await top().locator('[data-filter=time][data-value="15"]').click(); await top().locator('[data-filter=time][data-value="15"]').click();
    ok(await top().locator('.filter-chip[aria-pressed=true]').count() === 0 && !(await top().locator('.filter-clear-all').isVisible()), `${T}: a second tap takes a pick off; Clear all shows only with a pick`);
    await top().locator('[data-filter=group]', { hasText: 'Kitchen' }).click(); await top().locator('[data-filter=time][data-value="15"]').click(); await top().locator('[aria-label="Apply filter"]').click(); await p.waitForTimeout(80);
    const kitchen = await p.evaluate(() => { const g = appData.groups.find(x => x.name === 'Kitchen'); return appData.tasks.filter(t => t.groupId === g.id && !t.paused && taskMinutes(t) <= 15).map(t => t.name).sort().join(); });
    ok((await p.locator('.tl-title').evaluateAll(t => t.map(x => { const c = x.cloneNode(true); c.querySelector('.task-day-pills')?.remove(); return c.textContent.trim(); }))).map(x => x.replace(/ \(\d+ min\)$/, '')).sort().join() === kitchen && /^Showing \d+ tasks?: Kitchen, 15 min or less\. Clear$/.test(await p.textContent('.tl-count')) && await p.getAttribute('[data-action=tl-filter]', 'aria-pressed') === 'true', `${T}: Filter by group and time (${kitchen})`);
    await p.click('.filter-line-edit'); ok(await top().locator('.filter-chip[aria-pressed=true]').count() === 2, `${T}: tapping the Showing line reopens the choices`);
    await top().locator('.filter-clear-all').click(); await top().locator('[aria-label="Apply filter"]').click(); await p.waitForTimeout(80);
    ok(await p.locator('.tl-row').count() === active, `${T}: Clear all and the check show everything again`);
    await p.click('[data-action=tl-filter]'); await top().locator('[data-filter=group]', { hasText: 'Kitchen' }).click(); await top().locator('[aria-label="Apply filter"]').click(); await p.waitForTimeout(80);
    ok((await p.getAttribute('[data-action=tl-filter]', 'aria-label')) === 'Turn off filter' && await p.locator('[data-action=tl-filter] mask').count() === 1, `${T}: the funnel is struck while a filter is on`);
    await p.click('[data-action=tl-filter]'); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await p.locator('.tl-row').count() === active, `${T}: one tap on it turns the filter off`);
    await p.click('[data-action=tl-filter]'); await top().locator('[data-filter=group]', { hasText: 'Kitchen' }).click(); await top().locator('[aria-label="Apply filter"]').click(); await p.waitForTimeout(80);
    await p.click('[data-action=tl-clear-filters]'); await p.waitForTimeout(80);
    ok(await p.locator('.tl-row').count() === active, `${T}: Clear on the line turns it off too`);
    // Tick two: the bar comes up
    ok(await p.locator('#selectionBar').count() === 0, `${T}: no bar until something is ticked`);
    const row = n => p.locator('.tl-row', { hasText: n });
    await row('Clean the microwave').locator('.tl-check').check(); await row('Change towels').locator('.tl-check').check();
    ok((await p.textContent('.tl-count')) === `2 of ${active} selected` && (await p.locator('#selectionBar .sel-action span').allTextContents()).join('|') === 'Done|Tags|Pause|Delete|Close', `${T}: ticking brings up the bar with Done, Tags, Pause, Delete, Close (S326, S327, S400)`);
    const bar = await p.locator('#selectionBar').boundingBox();
    ok(bar.x >= 11 && bar.x + bar.width <= 360 - 11 && await p.evaluate(() => getComputedStyle(document.getElementById('selectionBar')).borderRadius) === '999px' && !(await p.locator('#bottomNav').isVisible()), `${T}: the bar is a floating pill that fits at 360px (${Math.round(bar.x)}-${Math.round(bar.x + bar.width)}), nav steps aside`);
    await p.screenshot({ path: `${shots}/${T}-tasklist-selected-360.png` });
    await p.click('[data-action=tl-select-all]'); ok(await p.locator('.tl-check:checked').count() === active, `${T}: select all ticks every task shown`);
    await p.click('[data-action=tl-deselect-all]'); ok(await p.locator('.tl-check:checked').count() === 0 && await p.locator('#selectionBar').count() === 0 && await p.locator('[data-action=tl-deselect-all][disabled]').count() === 1, `${T}: deselect all clears them and the bar goes`);
    await row('Clean the microwave').locator('.tl-check').check(); await row('Change towels').locator('.tl-check').check();
    for (const [w, text] of [[320, 1], [320, 1.27], [360, 1.27]]) { await p.setViewportSize({ width: w, height: 780 }); await p.evaluate(f => document.documentElement.style.setProperty('--text-factor', f), text);
      const fit = await p.evaluate(() => { const bar = document.getElementById('selectionBar'), r = [...bar.children].map(b => b.getBoundingClientRect()), box = bar.getBoundingClientRect(); return { in: r[0].left >= box.left && r[4].right <= box.right && box.left >= 11, size: r.every(x => x.width >= 38 && x.height >= 44), words: [...bar.querySelectorAll('span')].every((s, i, all) => !i || s.getBoundingClientRect().left >= all[i - 1].getBoundingClientRect().right + 3) }; });
      ok(fit.in && fit.size && fit.words, `${T}: S400 five buttons fit at ${w}px, text ${text} (${JSON.stringify(fit)})`); await p.screenshot({ path: `${shots}/${T}-bar-${w}-${text}.png` }); }
    await p.setViewportSize({ width: 360, height: 780 }); await p.evaluate(() => document.documentElement.style.removeProperty('--text-factor'));
    const beforeClose = await p.evaluate(() => JSON.stringify(appData)); await p.click('[data-action=tl-clear]'); ok(await p.locator('#selectionBar').count() === 0 && await p.locator('.tl-check:checked').count() === 0 && await p.locator('#bottomNav').isVisible() && await p.evaluate(() => JSON.stringify(appData)) === beforeClose, `${T}: S400 Close ends selecting, brings the nav back and changes no task`);
    await row('Clean the microwave').locator('.tl-check').check(); await row('Change towels').locator('.tl-check').check();
    // S327: Tags for all of them at once
    const tagsOf = () => p.evaluate(() => ['Clean the microwave', 'Change towels'].map(n => taskTags(appData, appData.tasks.find(t => t.name === n)).map(g => g.name).join('+')).join(' | '));
    await p.evaluate(() => commitChange('t', d => { const has = (n, ...tags) => { d.tasks.find(t => t.name === n).tags = tagIdsFor(d, tags); }; has('Clean the microwave', 'Kitchen', 'Quick'); has('Change towels', 'Quick'); })); await p.waitForTimeout(80);
    const chips = () => top().locator('[data-have] .recipe-tag-chip').allInnerTexts().then(a => a.map(x => x.replace(/\s*×/, '').trim()).join()), tags0 = await tagsOf(), saveTags = async () => { await top().locator('[aria-label="Save tags"]').click(); await p.waitForTimeout(120); };
    await p.click('[data-action=tl-tags]'); ok(await top().getAttribute('aria-label') === 'Tags for 2 tasks' && await chips() === 'Quick' && /other tags too/.test(await top().innerText()), `${T}: S327 Tags shows the ones both have (${await chips()})`); await p.screenshot({ path: `${shots}/${T}-batchtags.png` });
    await saveTags(); ok(await tagsOf() === tags0, `${T}: saved as it was, nothing changes`);
    await p.click('[data-action=tl-tags]'); await top().locator('[data-field=tag]').fill('Spring'); await top().locator('[data-field=tag]').press('Enter'); await top().locator('[data-put=Kitchen]').click(); await p.goBack(); await p.waitForTimeout(80); ok(await tagsOf() === tags0 && await p.locator('#selectionBar').count() === 1, `${T}: Back changes nothing and keeps the selection`);
    await p.click('[data-action=tl-tags]'); await top().locator('[data-field=tag]').fill('Spring'); await top().locator('[data-field=tag]').press('Enter'); await top().locator('[data-put=Kitchen]').click(); await saveTags();
    ok(await tagsOf() === 'Kitchen+Quick+Spring | Quick+Spring+Kitchen' || (await tagsOf()).split(' | ').every(x => x.split('+').sort().join() === 'Kitchen,Quick,Spring'), `${T}: a tag goes on all, once each, the others stay (${await tagsOf()})`);
    await p.click('#undo'); await p.waitForTimeout(80); ok(await tagsOf() === tags0 && await p.evaluate(() => !appData.groups.some(g => g.name === 'Spring')), `${T}: one Undo takes it all back`);
    await p.click('[data-action=tl-tags]'); await top().locator('[aria-label="Remove tag Quick"]').click(); await saveTags(); ok(await tagsOf() === 'Kitchen | ', `${T}: the X takes it off all, not their other tags (${await tagsOf()})`); await p.click('#undo'); await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    // A list from tasks she has: New list, then their switches (S326: no To-do list button on the bar)
    await p.click('[data-action=tl-deselect-all]'); await p.click('[data-tab=lists]'); await p.click('[data-action=tdl-add]');
    const turnOn = n => top().locator('.tl-row', { hasText: n }).locator('[role=switch]').check();
    await turnOn('Clean the microwave'); await turnOn('Change towels'); await turnOn(LONG);
    await top().locator('[aria-label=Save]').click();
    ok((await top().locator('.form-dialog-error').textContent()).length > 0, `${T}: a list needs a name`);
    await top().locator('[data-field=name]').fill('Saturday helper'); await turnOn('Mop floors'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => appData.todoLists.length === 1 && appData.todoLists[0].taskIds.length === 4), `${T}: the list saves with the 4 tasks`);
    // Lists tab
    await p.click('[data-tab=lists]');
    ok(await p.locator('.tdl-card').count() === 1 && await p.locator('.tdl-card .tdl-item').count() === 4 && await p.locator('#selectionBar').count() === 0, `${T}: To-do lists shows the saved list with tick boxes`);
    await p.screenshot({ path: `${shots}/${T}-todolists-360.png` });
    const item = n => p.locator('.tdl-item', { hasText: n });
    await item('Change towels').locator('.done-check').click(); await p.waitForTimeout(100);
    ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Change towels').lastDone) === '2026-12-16' && await item('Change towels').evaluate(el => el.classList.contains('done')), `${T}: ticking on a list marks the task done today`);
    const planned = await p.evaluate(() => { const t = appData.tasks.find(x => x.name === 'Change towels'); return appData.week?.entries.filter(e => e.taskId === t.id).map(e => e.done).join() || ''; });
    ok(!planned.includes('false'), `${T}: and ticks it on this week's plan if it was planned (${planned || 'not planned'})`);
    await item('Change towels').locator('.done-check').click(); await p.waitForTimeout(100);
    ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Change towels').lastDone) === null, `${T}: unticking takes the done back`);
    await item('Change towels').locator('.done-check').click(); await item('Mop floors').locator('.done-check').click(); await p.waitForTimeout(100);
    await p.reload(); await p.waitForTimeout(100); await p.click('#bottomNav [data-view=tasks]');
    ok(await p.locator('.tdl-item.done').count() === 2, `${T}: ticks survive a reload`);
    await p.click('[data-action=tdl-reset]'); await p.waitForTimeout(80);  // Deselect all icon
    ok(await p.locator('.tdl-item.done').count() === 0 && await p.evaluate(() => appData.tasks.find(t => t.name === 'Change towels').lastDone) === '2026-12-16', `${T}: Deselect all clears the list for next time and keeps the done dates`);
    await p.click('[data-action=tdl-tick-all]'); await p.waitForTimeout(80);
    ok(await p.locator('.tdl-item.done').count() === 4 && await p.evaluate(() => taskLastDone(appData.tasks.find(t => t.name === 'Mop floors'))) === '2026-12-16', `${T}: Select all on a list ticks every task and marks them done today`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(await p.locator('.tdl-item.done').count() === 0, `${T}: one Undo takes the whole Select all back`);
    // S145: Add tasks on the list: type new ones (Enter), pick ones she has, all in one Undo step
    {
      const pick = () => top().locator('[data-action-input=tdl-pick]'), n = () => p.evaluate(() => [appData.tasks.length, appData.todoLists[0].taskIds.length].join());
      const was = await n(), [tasks0, list0] = was.split(',').map(Number), save = () => top().locator('[data-dialog-act=save]').click();
      await p.click('[data-action=tdl-edit]'); await p.waitForTimeout(60);
      ok(await top().locator('.tl-row', { hasText: 'Mop floors' }).locator('[role=switch]').isChecked() && await top().locator('[role=switch]:checked').count() === list0 && await top().locator('.pick-check').count() === 0 && await top().locator('.tl-row').count() > 5, `${T}: Add tasks shows her tasks with switches, on for the ones on the list`);
      const gap = await top().locator('.form-dialog-body').evaluate(b => { b.scrollTop = 130; const i = b.querySelector('[data-action-input=tdl-pick]').getBoundingClientRect(), y0 = b.getBoundingClientRect().top; const bad = []; for (let y = y0 + .5; y < i.top; y++) for (const x of [i.left + 4, i.left + 60, i.right - 4]) if (document.elementFromPoint(x, y)?.closest('.tl-row')) bad.push(y); const r = { bad: bad.length, top: i.top - y0, scrolled: b.scrollTop }; b.scrollTop = 300; r.rest = b.querySelector('[data-action-input=tdl-pick]').getBoundingClientRect().top - y0; b.scrollTop = 0; return r; });
      ok(gap.bad === 0 && gap.scrolled === 130 && gap.top === gap.rest, `${T}: no row shows above the box while scrolling, and the box stays put (${JSON.stringify(gap)})`);
      await p.screenshot({ path: `${shots}/${T}-listpick-360.png` });
      await save(); await p.waitForTimeout(80); ok(await p.locator('.form-dialog').count() === 0 && await n() === was, `${T}: the check with nothing changed just closes`); await p.click('[data-action=tdl-edit]'); await p.waitForTimeout(60);
      const h = () => top().locator('.form-dialog-panel').evaluate(e => e.offsetHeight), h0 = await h();
      await pick().fill('Call the <b>plumber</b>'); ok(await top().locator('[data-new]').textContent() === 'Add “Call the <b>plumber</b>” as a new task' && await h() === h0, `${T}: typing offers a new task, text kept as typed, window keeps its height`);
      await pick().fill('mop floors'); await pick().press('Enter'); ok((await top().locator('.form-dialog-error').textContent()).includes('already on this list') && await top().locator('[data-new]').count() === 0, `${T}: one already on the list is refused`);
      await pick().fill('oven'); await top().locator('.tl-row', { hasText: 'Clean the oven' }).click();
      await p.screenshot({ path: `${shots}/${T}-listpick-typed-360.png` });
      await pick().fill('Post office'); await top().locator('[data-new]').click(); await p.waitForTimeout(80); await save(); await p.waitForTimeout(200);   // S348: through Quick add, tests/listadd_check.js
      const made = await p.evaluate(() => { const t = appData.tasks.find(x => x.name === 'Post office'); return [t.repeats, t.dueDate, appData.week?.entries.some(e => e.taskId === t.id) || false].join(); });
      ok(await n() === `${tasks0 + 1},${list0 + 2}` && made === 'false,,false', `${T}: one new and one picked are on the list; the search word isn't added; new ones have no date (${await n()} / ${made})`);
      ok(await p.locator('.undo-toast').count() === 0, `${T}: no message (S211)`);
      await p.screenshot({ path: `${shots}/${T}-list-added-360.png` });
      await p.click('#undo'); await p.waitForTimeout(80); ok(await n() === was, `${T}: one Undo takes them all back`);
      // Typed and saved straight away; an exact name picks the task she has
      await p.click('[data-action=tdl-edit]'); await pick().fill('Library books'); await save(); await p.waitForTimeout(100); await save(); await p.waitForTimeout(200);
      ok(await n() === `${tasks0 + 1},${list0 + 1}`, `${T}: words left in the box are added by the check, through Quick add`);
      await p.click('[data-action=tdl-edit]'); await pick().fill('clean the OVEN'); await save(); await p.waitForTimeout(150);
      ok(await n() === `${tasks0 + 1},${list0 + 2}`, `${T}: a name she already has uses that task, not a copy`);
      await p.locator('.tdl-item', { hasText: 'Mop floors' }).locator('.done-check').click(); await p.click('[data-action=tdl-edit]');
      await top().locator('.tl-row', { hasText: 'Mop floors' }).click(); await save(); await p.waitForTimeout(150);
      ok(await n() === `${tasks0 + 1},${list0 + 1}` && await p.locator('.undo-toast').count() === 0 && await p.evaluate(() => { const l = appData.todoLists[0], t = appData.tasks.find(x => x.name === 'Mop floors'); return !l.taskIds.includes(t.id) && !l.ticks[t.id] && !!taskLastDone(t); }), `${T}: switching one off takes it and its tick off the list, the task and its done date stay`);
      await p.click('#undo'); await p.click('#undo'); await p.waitForTimeout(80); ok(await n() === `${tasks0 + 1},${list0 + 2}`, `${T}: Undo puts it back`);
      const order = () => p.evaluate(() => appData.todoLists[0].taskIds.join()), o0 = await order();
      await p.click('[data-action=tdl-edit]'); const mop = top().locator('.tl-row', { hasText: 'Mop floors' }); await mop.click(); await mop.click(); await save(); await p.waitForTimeout(80);
      ok(await order() === o0, `${T}: off and on again keeps its place`);
      await p.click('[data-action=tdl-edit]'); await pick().fill('Nope'); await p.goBack(); await p.waitForTimeout(100);
      ok(await p.locator('.form-dialog').count() === 0 && await n() === `${tasks0 + 1},${list0 + 2}`, `${T}: Back adds nothing`);
      await p.click('#undo'); await p.click('#undo'); await p.waitForTimeout(80);
      // The same window renames and deletes; a task held there opens its editor
      await p.click('[data-action=tdl-edit]'); ok(await top().getAttribute('aria-label') === 'Edit list' && await top().locator('[data-field=name]').inputValue() === 'Saturday helper' && await top().locator('[aria-label="Delete list"]').count() === 1 && await p.locator('.tdl-card .add-part').count() === 0, `${T}: the pencil opens one window with the name, trash and switches; no Add tasks row on the list`);
      await top().locator('[data-field=name]').fill(' '); await pick().fill('Kept words'); await save(); ok((await top().locator('.form-dialog-error').textContent()).includes('name') && await n() === `${tasks0},${list0}`, `${T}: an empty name is refused and nothing is saved`);
      await pick().fill(''); await top().locator('[data-field=name]').fill('Helper'); await save(); await p.waitForTimeout(120);
      ok(await p.evaluate(() => appData.todoLists[0].name) === 'Helper' && await n() === `${tasks0},${list0}` && await p.locator('.undo-toast').count() === 0, `${T}: renamed`); await p.click('#undo'); await p.waitForTimeout(80);
      await p.click('[data-action=tdl-edit]'); { const b = await top().locator('.tl-row', { hasText: 'Mop floors' }).locator('.tl-title').boundingBox(); await top().locator('.tl-row', { hasText: 'Mop floors' }).scrollIntoViewIfNeeded(); const c = await top().locator('.tl-row', { hasText: 'Mop floors' }).locator('.tl-title').boundingBox(); await p.mouse.move(c.x + 20, c.y + 8); await p.mouse.down(); await p.clock.runFor?.(0); await p.waitForTimeout(750); await p.mouse.up(); await p.waitForTimeout(200); }
      ok(await top().getAttribute('aria-label') === 'Edit task', `${T}: holding a task there edits it`); await top().locator('[data-field=name]').fill('Mop all floors'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(200);
      ok(await top().getAttribute('aria-label') === 'Edit list' && await top().locator('.tl-row', { hasText: 'Mop all floors' }).locator('[role=switch]').isChecked(), `${T}: back in the list window it shows the new name, still on`); await p.goBack(); await p.waitForTimeout(80); await p.click('#undo'); await p.waitForTimeout(80);
      // New list: the same window; an empty list has a way to add its first tasks
      await p.click('main > .add-part[data-action=tdl-add]'); await top().locator('[data-field=name]').fill('Errands'); await save(); await p.waitForTimeout(150);
      const empty = p.locator('.tdl-card', { hasText: 'Errands' }).locator('.add-part'); ok(await empty.isVisible(), `${T}: an empty list offers Add tasks`); await p.screenshot({ path: `${shots}/${T}-emptylist-360.png` });
      await empty.click(); await pick().fill('Bank');
      const seen = await top().locator('.form-dialog-body').evaluate(b => { b.scrollTop = 0; return b.querySelector('[data-field=name]').getBoundingClientRect().height > 30; }); ok(seen, `${T}: the name box shows`);
      await p.screenshot({ path: `${shots}/${T}-newlist-360.png` });
      await save(); await p.waitForTimeout(100); await save(); await p.waitForTimeout(200);
      const errands = p.locator('.tdl-card', { hasText: 'Errands' });
      ok(await errands.locator('.tdl-item').count() === 1 && await p.evaluate(() => appData.tasks.filter(t => t.name === 'Bank').length) === 1, `${T}: the new list is saved and shows open`);
      await errands.locator('.tdl-item .done-check').click(); await p.waitForTimeout(80);
      ok(await errands.locator('.tdl-item.done').count() === 1, `${T}: its new task ticks off`);
      await p.screenshot({ path: `${shots}/${T}-twolists-360.png` });
      for (let i = 0; i < 3; i++) await p.click('#undo'); await p.waitForTimeout(80);
      ok(await n() === was && await p.locator('.tdl-card').count() === 1, `${T}: Undo takes the new list and its task away together`);
    }
    // A second list: both fold, the open one is remembered
    await p.click('[data-action=tdl-add]'); await top().locator('[data-field=name]').fill('Second list'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(120);
    ok(await p.locator('.tdl-card').count() === 2 && await p.locator('.tdl-toggle').count() === 2 && await p.locator('.tdl-card').nth(1).locator('[data-action=tdl-edit]').count() === 2, `${T}: with two lists each one folds`);
    await p.locator('.tdl-toggle').first().click(); await p.waitForTimeout(80); ok(await p.locator('.tdl-card').first().locator('.tdl-item').count() === 0, `${T}: new lists start open; a tap on the name closes one`);
    await p.locator('.tdl-toggle').first().click(); await p.waitForTimeout(80);
    ok(await p.locator('.tdl-card').first().locator('.tdl-item').count() === 4 && await p.getAttribute('.tdl-toggle >> nth=0', 'aria-expanded') === 'true', `${T}: tapping a list's name opens it`);
    await p.screenshot({ path: `${shots}/${T}-todolists-folded-360.png` });
    await p.reload(); await p.waitForTimeout(100); await p.click('#bottomNav [data-view=tasks]');
    ok(await p.locator('.tdl-card').first().locator('.tdl-item').count() === 4, `${T}: the open list stays open after a reload`);
    await p.click('.tdl-card >> nth=1 >> [data-action=tdl-edit]'); await top().locator('[aria-label="Delete list"]').click(); await p.waitForTimeout(120);
    ok(await top().getAttribute('aria-label') === 'Delete Second list?' && (await top().textContent()).includes('tasks stay') && await p.evaluate(() => appData.todoLists.length) === 2, `${T}: deleting a list asks first`); await p.screenshot({ path: `${shots}/${T}-deletelist-360.png` });
    await top().locator('[aria-label=Cancel]').click(); await p.waitForTimeout(120); ok(await top().getAttribute('aria-label') === 'Edit list' && await p.evaluate(() => appData.todoLists.length) === 2, `${T}: the X keeps the list and its window`);
    await top().locator('[aria-label="Delete list"]').click(); await p.goBack(); await p.waitForTimeout(120); ok(await p.locator('.form-dialog').count() === 1 && await p.evaluate(() => appData.todoLists.length) === 2, `${T}: so does Back`);
    { const tasks = await p.evaluate(() => appData.tasks.length); await top().locator('[aria-label="Delete list"]').click(); await top().locator('[aria-label="Delete list"]').click(); await p.waitForTimeout(250);
      ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => appData.tasks.length) === tasks && !(await p.evaluate(() => history.state?.taskPlannerDialog)) && (await p.textContent('.undo-toast')).includes('Second list deleted'), `${T}: the check deletes it, closes both windows and keeps its tasks`);
      await p.click('.undo-toast .toast-undo'); await p.waitForTimeout(80); ok(await p.evaluate(() => appData.todoLists.length) === 2, `${T}: Undo brings it back`); await p.click('#redo'); await p.waitForTimeout(80); }
    ok(await p.evaluate(() => appData.todoLists.length) === 1 && await p.locator('.tdl-toggle').count() === 0, `${T}: back to one list, it no longer folds`);
    // Edit the list: take one off, rename
    await p.click('[data-action=tdl-edit]'); await top().locator('[role=switch]:checked').first().evaluate(e => e.click());
    await top().locator('[data-field=name]').fill('Niece, Saturdays'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.todoLists[0].name === 'Niece, Saturdays' && appData.todoLists[0].taskIds.length === 3), `${T}: the list can be renamed and a task taken off`);
    // Batch Done, Pause, Delete from All tasks
    await p.click('[data-tab=all]');
    await row('Clean the oven').locator('.tl-check').check(); await p.click('[data-action=tl-done]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Clean the oven').lastDone) === '2026-12-16', `${T}: Done today from the bar`);
    await row('Clean the oven').locator('.tl-check').check(); await row('Wash pillows').locator('.tl-check').check(); await p.click('[data-action=tl-pause]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.filter(t => t.paused).length) === 2 && await p.locator('.tl-row', { hasText: 'Wash pillows' }).count() === 0, `${T}: Pause from the bar; paused tasks leave the Active list`);
    await p.click('[data-action=tl-filter]'); await top().locator('[data-filter=status][data-value=paused]').click(); await top().locator('[aria-label="Apply filter"]').click(); await p.waitForTimeout(80);
    await p.click('[data-action=tl-select-all]');
    ok(await p.locator('#selectionBar [data-action=tl-resume]').count() === 1, `${T}: with only paused tasks ticked the bar offers Resume`);
    await p.click('[data-action=tl-resume]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.filter(t => t.paused).length) === 0, `${T}: Resume from the bar`);
    ok(await p.textContent('.undo-toast span') === await p.evaluate(() => `2 tasks ${movedToText(appData.tasks.filter(t => ['Clean the oven', 'Wash pillows'].includes(t.name)))}`), `${T}: its message says where they went (S163)`);
    ok(await p.evaluate(() => { const w = { every: 1, unit: 'week' }, m = { every: 1, unit: 'month' }, t = f => makeTask({ id: 'x', name: 'X', repeats: true, ...f });
      return movedToText([t(w), t(w)]) === 'moved to Weekly' && movedToText([t(m), t(w), t(w)]) === 'moved: 2 to Weekly, 1 to Monthly' && movedToText([t({ repeats: false })]) === 'moved to One-time' && movedToText([t({ every: 2, unit: 'week' })]) === 'moved to Every few weeks'; }), `${T}: one section, several, one-time and every 2 weeks read right`);
    await p.click('[data-action=tl-filter]'); await p.waitForTimeout(80);
    const before = await p.evaluate(() => appData.tasks.length);
    await row(LONG).locator('.tl-check').check(); await p.click('[data-action=tl-delete]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.length) === before - 1 && await p.evaluate(() => appData.todoLists[0].taskIds.length) === 2, `${T}: Delete removes the task and takes it off lists`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.length) === before && await p.evaluate(() => appData.todoLists[0].taskIds.length) === 3, `${T}: Undo brings it back on its list`);
    // Search
    await p.click('#bottomNav [data-view=tasks]'); await p.click('[data-tab=all]');
    await p.fill('.tl-search', 'towel');
    ok((await p.locator('.tl-title').evaluateAll(t => t.map(x => { const c = x.cloneNode(true); c.querySelector('.task-day-pills')?.remove(); return c.textContent.trim(); }))).map(x => x.replace(/ \(\d+ min\)$/, '')).join() === 'Change towels' && await p.evaluate(() => document.activeElement?.classList.contains('tl-search')), `${T}: search narrows the list as she types, keyboard stays`);
    await p.fill('.tl-search', 'kitchen');
    ok(await p.locator('.tl-row').count() > 1, `${T}: search also matches the group name`);
    const allRows = await p.evaluate(() => appData.tasks.length);
    ok(await p.isVisible('.search-line .search-clear') && await p.evaluate(() => { const x = document.querySelector('.search-clear').getBoundingClientRect(), box = document.querySelector('.tl-search').getBoundingClientRect(); return x.left > box.left && x.right <= box.right && x.top >= box.top && x.bottom <= box.bottom && x.width === 36; }) && await p.evaluate(() => [...document.styleSheets].some(sh => [...sh.cssRules].some(r => r.selectorText === '.tl-search::-webkit-search-cancel-button' && r.style.display === 'none'))), `${T}: the clear X sits inside the search bar (the phone's own small x hidden)`);
    await p.click('.search-clear'); await p.waitForTimeout(60);
    ok(!(await p.isVisible('.search-clear')), `${T}: closed and empty: no X`);
    await p.focus('.tl-search'); ok(await p.isVisible('.search-clear'), `${T}: the X shows as soon as the box is open, before typing`);
    await p.click('.search-clear'); await p.waitForTimeout(60);
    ok(await p.inputValue('.tl-search') === '' && await p.isVisible('.tl-search') && await p.locator('.tl-row').count() === allRows && !(await p.evaluate(() => document.activeElement?.classList.contains('tl-search'))), `${T}: the X clears the search and keeps the bar`);
    await p.click('[data-tab=groups]'); await p.fill('.tl-search', 'towel'); await p.waitForTimeout(60);
    const hit = await p.locator('.task-row').count(); await p.click('.search-clear'); await p.waitForTimeout(60);
    ok(hit >= 1 && await p.inputValue('.tl-search') === '' && await p.locator('.bucket-card').count() >= 2, `${T}: the X on Tasks clears the search and brings the how-often sections back`);
    await p.click('[data-tab=all]');
    // Schedule in the editor (D14): days, daily with 6+ days, set days, intervals
    const dishes = () => p.evaluate(() => { const t = appData.tasks.find(x => x.name === 'Dishes and kitchen reset'); return `${t.kind}/${JSON.stringify(t.days || null)}/${t.startDate || ''}/${t.every}${t.unit}`; });
    await p.locator('.tl-row', { hasText: 'Dishes and kitchen reset' }).locator('.tl-name').click();
    ok(await schedOf(p) === 'days' && await top().locator('[data-set-day][aria-pressed=true]').count() === 7 && (await top().locator('[data-days-note]').textContent()) === '(a daily task)', `${T}: a daily task opens as Schedule days with all seven circles on`);
    await top().locator('[data-set-day="6"]').click();
    await p.screenshot({ path: `${shots}/${T}-editor-schedule-days-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await dishes() === 'always/[0,1,2,3,4,5]//1day' && (await p.locator('.tl-row', { hasText: 'Dishes and kitchen reset' }).textContent()).includes('Mon–Sat'), `${T}: Mon–Sat stays a daily task (${await dishes()})`);
    await p.locator('.tl-row', { hasText: 'Dishes and kitchen reset' }).locator('.tl-name').click();
    for (let i = 0; i < 4; i++) await top().locator(`[data-set-day="${i}"]`).click();
    ok((await top().locator('[data-days-note]').textContent()) === '', `${T}: under six days it is no longer daily`);
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await dishes() === 'pinned/[4,5]//1week' && (await p.locator('.tl-row', { hasText: 'Dishes and kitchen reset' }).textContent()).includes('Fri, Sat'), `${T}: Fri and Sat make a set-days task (${await dishes()})`);
    await p.locator('.tl-row', { hasText: 'Dishes and kitchen reset' }).locator('.tl-name').click();
    await top().locator('[data-set-day="4"]').click(); await top().locator('[data-set-day="5"]').click();
    await top().locator('[aria-label=Save]').click();
    ok((await top().locator('.form-dialog-error').textContent()) === 'Pick the days for this task.', `${T}: at least one day is needed`);
    await pickSched(p, 'interval');
    ok(await top().locator('[data-field=start]').isVisible() && await top().locator('[data-field=every]').isVisible() && !(await top().locator('[data-set-day="0"]').isVisible()), `${T}: Schedule intervals shows How often and a first date`);
    await top().locator('[data-field=every]').fill('2'); await top().locator('[data-field=unit]').click(); await top().locator('.choice-option', { hasText: 'Weeks' }).click(); await p.waitForTimeout(120);
    await top().locator('[data-field=start]').click(); await top().locator('.cal-day[data-date="2026-12-18"]').click(); await top().locator('[aria-label="Use this date"]').click(); await p.waitForTimeout(80);
    ok((await top().locator('[data-field=start] .field-picker-text').textContent()) === 'Fri, Dec 18', `${T}: the first date can be picked`);
    await p.screenshot({ path: `${shots}/${T}-editor-schedule-interval-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await dishes() === 'interval/null/2026-12-18/2week' && (await p.locator('.tl-row', { hasText: 'Dishes and kitchen reset' }).textContent()).includes('Every 2 weeks from Dec 18'), `${T}: an interval task saves its rhythm and first date (${await dishes()})`);
    await p.locator('.tl-row', { hasText: 'Dishes and kitchen reset' }).locator('.tl-name').click();
    await pickSched(p, 'turn'); await top().locator('[data-turn-day="6"]').click();
    await p.screenshot({ path: `${shots}/${T}-editor-schedule-turn-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await dishes() === 'turn/[0,1,2,3,4,5]//2week', `${T}: Let the app decide keeps the days left on (${await dishes()})`);
    // Quick add from any page
    await p.click('#bottomNav [data-view=today]');
    ok(await p.locator('#quickAdd').isVisible(), `${T}: Quick add shows on Today`);
    await p.click('#quickAdd');
    ok(await top().getAttribute('aria-label') === 'Quick add' && await top().locator('[data-when-box] .field-picker-text').textContent() === 'Today' && await top().locator('[data-when-clear]').count() === 1 && await top().locator('.library-tabs').count() === 0, `${T}: Quick add opens with its date box on Today`);
    ok(await top().evaluate(el => [...el.querySelectorAll('.field-label, .switch-option span')].map(x => x.textContent.trim()).join('|')) === 'Task|How long does it take you?|Repeats|When|Who does it?', `${T}: order is Task, How long, Repeats, When, then the rest with nothing folded away (S160)`);
    ok(!(await p.locator('#quickAdd').isVisible()), `${T}: the + hides behind the dialog`);
    await top().locator('[aria-label="Add task"]').click();
    ok((await top().locator('.form-dialog-error').textContent()).length > 0, `${T}: a name is needed`);
    await top().locator('[data-field=name]').fill('Return the library books');
    await p.screenshot({ path: `${shots}/${T}-quickadd-360.png` });
    await top().locator('[aria-label="Add task"]').click(); await p.waitForTimeout(120);
    await p.evaluate(() => showView('today'));   // it opens on This Week (S291)
    ok(await p.locator('.days-open').first().locator('.days-task', { hasText: 'Return the library books' }).count() === 1 && await p.locator('.undo-toast').count() === 0, `${T}: a quick task for today lands on Today`);
    const qa = await p.evaluate(() => { const t = appData.tasks.find(x => x.name === 'Return the library books'); return `${t.tags.length}/${t.repeats}/${t.dueDate}`; });
    ok(await p.evaluate(() => appData.tasks.find(x => x.name === 'Return the library books').minutes) === 15, `${T}: How long is optional: left empty it counts as 15 min`);
    ok(qa === '0/false/2026-12-16', `${T}: it is a one-time task with no tags, with its date (${qa})`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => !appData.tasks.some(x => x.name === 'Return the library books')), `${T}: one Undo takes it back`);
    // A later date: planned when that week comes
    await p.click('#bottomNav [data-view=week]'); await p.click('#quickAdd');
    await top().locator('[data-field=name]').fill('Renew passports'); await top().locator('[data-when-box]').click();
    await top().locator('[data-cal=next]').click(); await top().locator('.cal-day[data-date="2027-01-06"]').click(); await top().locator('[aria-label="Use this date"]').click(); await p.waitForTimeout(80);
    ok((await top().locator('[data-when-box] .field-picker-text').textContent()) === 'Wed, Jan 6, 2027', `${T}: a picked date shows in the box`);
    await top().locator('[aria-label="Add task"]').click(); await p.waitForTimeout(120);
    const later = await p.evaluate(() => { const t = appData.tasks.find(x => x.name === 'Renew passports'); const w = makeWeekPlan(appData, '2027-01-04'); return [appData.week.entries.some(e => e.taskId === t.id), w.entries.filter(e => e.taskId === t.id).map(e => e.day + ':' + e.oneTime).join()]; });
    ok(later[0] === false && later[1] === '2:true', `${T}: a later date isn't on this week, and lands on its day when that week is planned (${later})`);
    // Date box: Tomorrow in words, x = No date, the calendar starts on the box's date
    await p.click('#quickAdd'); await top().locator('[data-field=name]').fill('Someday: sort old photos');
    await top().locator('[data-when-box]').click(); await top().locator('.cal-day[data-date="2026-12-17"]').click(); await top().locator('[aria-label="Use this date"]').click(); await p.waitForTimeout(80);
    ok(await top().locator('[data-when-box] .field-picker-text').textContent() === 'Tomorrow', `${T}: tomorrow's date reads Tomorrow`);
    await top().locator('[data-when-clear]').click();
    ok(await top().locator('[data-when-box] .field-picker-text').textContent() === 'No date' && await top().locator('[data-when-clear]').count() === 0, `${T}: the x makes it No date and hides itself`);
    await p.screenshot({ path: `${shots}/${T}-quickadd-nodate-360.png` });
    await top().locator('[aria-label="Add task"]').click(); await p.waitForTimeout(120);
    const someday = await p.evaluate(() => { const t = appData.tasks.find(x => x.name === 'Someday: sort old photos'); return [String(t.dueDate), appData.week.entries.some(e => e.taskId === t.id), pocketOptions(appData, todayString(), 600).some(o => o.some(i => i.taskId === t.id)), makeWeekPlan(appData, '2026-12-21').entries.some(e => e.taskId === t.id)].join(); });
    ok(someday === 'null,false,true,false', `${T}: a No date task is on no day, I have a few minutes offers it, the week plan never picks it (${someday})`);
    const last = await p.evaluate(() => { const t = appData.tasks.find(x => x.name === 'Someday: sort old photos'); const o = pocketOptions(appData, todayString(), 600); const i = o.findIndex(x => x.some(y => y.taskId === t.id)); return i === o.length - 1 || o.slice(i).every(x => x.some(y => appData.tasks.find(z => z.id === y.taskId).repeats === false)); });
    ok(last, `${T}: it comes after everything that's due`);
    await p.click('#undo');
    // Repeats switch (2026-12-20): opens the full New task window with the name and minutes carried over
    await p.click('#quickAdd'); await top().locator('[data-field=name]').fill('Descale the kettle'); await top().locator('[data-field=minutes]').fill('20');
    await top().locator('.switch-option', { hasText: 'Repeats' }).click(); await p.waitForTimeout(150);
    const full = await p.evaluate(() => { const d = [...document.querySelectorAll('.form-dialog')]; const t = d[d.length - 1]; return `${d.length}/${t.getAttribute('aria-label')}/${t.querySelector('[data-field=name]').value}/${t.querySelector('[data-field=minutes]').value}/${!!t.querySelector('[data-field=sched]')}`; });
    ok(full === '1/Quick add/Descale the kettle/20/true', `${T}: Repeats swaps Quick add for the full task form, same title (${full})`);
    ok(await top().locator('[data-field=repeat]').isChecked() && await top().locator('[data-field=name]').getAttribute('placeholder') === 'What needs doing?', `${T}: the full form keeps the Repeats switch and the same hint`);
    await top().locator('.switch-option', { hasText: 'Repeats' }).click(); await p.waitForTimeout(150);
    ok(await top().locator('[data-field=sched]').count() === 0 && await top().locator('[data-field=name]').inputValue() === 'Descale the kettle' && !(await top().locator('[data-field=repeat]').isChecked()), `${T}: switching Repeats off goes back to the short Quick add, name kept`);
    await top().locator('.switch-option', { hasText: 'Repeats' }).click(); await p.waitForTimeout(150);
    ok(await p.evaluate(() => history.state?.taskPlannerDialog) === 1, `${T}: swapping views keeps one history step`);
    await p.goBack(); await p.waitForTimeout(120);
    ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => !appData.tasks.some(x => x.name === 'Descale the kettle')), `${T}: Back from it adds nothing`);
    // The One-time section's + opens Quick add (v101; was a one-time group's +)
    await p.click('#bottomNav [data-view=tasks]'); await p.click('[data-tab=groups]');
    if (!(await p.locator('.group-card.open[data-bucket=once]').count())) await p.click('.group-card[data-bucket=once] [data-action=toggle-group]');
    await p.click('.group-card[data-bucket=once] [data-action=add-bucket]');
    await p.waitForTimeout(80);
    ok(await top().getAttribute('aria-label') === 'Quick add' && await top().locator('[data-field=sched]').count() === 0, `${T}: the One-time section's + opens Quick add`);
    await p.goBack(); await p.waitForTimeout(100);
    await p.click('[data-tab=all]').catch(() => {});
    // Bar goes away on other screens
    await p.click('#bottomNav [data-view=tasks]'); await p.click('[data-tab=all]'); await row('Change towels').locator('.tl-check').check();
    ok(!(await p.locator('#quickAdd').isVisible()), `${T}: the + steps aside while the bar is up`);
    await p.click('[data-tab=groups]');
    ok(await p.locator('#selectionBar').count() === 0 && await p.locator('#bottomNav').isVisible(), `${T}: the bar only shows on All tasks (nav back on Groups)`);
    await p.click('[data-tab=all]'); await p.click('[data-action=tl-deselect-all]'); await p.click('#bottomNav [data-view=today]');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: no sideways scroll`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
