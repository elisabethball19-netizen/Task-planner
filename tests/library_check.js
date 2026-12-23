/* Logic checks for the task library (O3): starter tasks, groups, tasks, parts, months, pause,
   delete with Undo, last-done dates, dialogs with save, cancel and Back. Both app files.
   Run from the repo root: node tests/library_check.js */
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
const LONG = 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one';

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  // Pure helpers
  {
    const p = await (await browser.newContext()).newPage(); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => ({
      a: rhythmText({ every: 1, unit: 'day' }), b: rhythmText({ every: 2, unit: 'week' }), c: rhythmText({ every: 1, unit: 'year' }),
      m1: monthsText([4, 5, 10, 11]), m2: monthsText([11, 12, 1, 2]), m3: monthsText([]), m4: monthsText([3]), m5: monthsText([1,2,3,4,5,6,7,8,9,10,11,12]),
      l1: taskLastDone({ parts: [{ lastDone: '2026-12-01' }, { lastDone: '2026-11-20' }] }), l2: taskLastDone({ parts: [{ lastDone: '2026-12-01' }, { lastDone: null }] }),
      mins: taskMinutes({ minutes: 99, parts: [{ minutes: 10 }, { minutes: 15 }] }),
      d1: friendlyDate('2026-12-03', new Date(2026, 11, 18)), d2: friendlyDate('2025-06-01', new Date(2026, 11, 18)), d3: friendlyDate(null),
      v: isDateString('2026-02-30'), v2: isDateString('2026-02-28')
    }));
    ok(r.a === 'Every day' && r.b === 'Every 2 weeks' && r.c === 'Every year', 'rhythm wording');
    ok(r.m1 === 'Apr–May, Oct–Nov' && r.m2 === 'Nov–Feb' && r.m3 === '' && r.m4 === 'Mar' && r.m5 === '', `month wording (${r.m1} / ${r.m2})`);
    ok(r.l1 === '2026-11-20' && r.l2 === null, 'split task is as fresh as its stalest part');
    ok(r.mins === 25, 'split task minutes are the sum of its parts');
    ok(r.d1 === 'Dec 3' && r.d2 === 'Jun 1, 2025' && r.d3 === 'Never', 'date wording');
    ok(!r.v && r.v2, 'impossible dates refused');
    await p.context().close();
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(`${base}/${page}`);
    const count = () => p.evaluate(() => ({ g: appData.groups.length, t: appData.tasks.length }));
    // The app's own choice list replaces the phone's pop-up lists: open it, tap a row, check.
    const top = () => p.locator('.form-dialog').last();
    const pick = async (field, label) => { await p.click(`.form-dialog [data-field=${field}]`); await top().locator(`.choice-option:has(span:text-is("${label}"))`).click(); await top().locator('[aria-label=Save]').click(); };
    // First run
    ok(await p.isVisible('.welcome-card'), `${T}: Today shows the first-run card`);
    await p.click('[data-action=start-empty]');
    ok(await p.textContent('h2') === 'Tasks' && await p.locator('#bottomNav [data-view=tasks][aria-current=page]').count() === 1, `${T}: Start empty on Today goes to Task Groups`);
    await p.click('#undo'); await p.click('#bottomNav [data-view=today]');
    await p.click('[data-action=starter]');
    ok(await p.textContent('h2') === 'Tasks' && (await count()).t === 27 && await p.isVisible('.undo-toast'), `${T}: Add starter tasks on Today goes to Task Groups with an Undo toast`);
    await p.click('#undo'); await p.goBack(); await p.waitForTimeout(50);
    ok(await p.textContent('h2') === 'Today', `${T}: Back from there returns to Today`);
    await p.click('#bottomNav [data-view=tasks]');
    ok(await p.isVisible('.welcome-card'), `${T}: Task Groups shows the first-run card`);
    await p.click('[data-action=start-empty]');
    ok(!(await p.isVisible('.welcome-card')) && await p.textContent('.empty-note') === 'No groups yet.', `${T}: Start empty hides the card`);
    await p.click('#undo'); ok(await p.isVisible('.welcome-card'), `${T}: Undo brings the card back`);
    await p.click('[data-action=starter]');
    const c1 = await count();
    ok(c1.g === 9 && c1.t === 27, `${T}: starter tasks add 9 groups and 27 tasks (${c1.g}/${c1.t})`);
    ok(await p.evaluate(() => appData.tasks.every(t => t.id && t.changedAt && t.groupId && appData.groups.some(g => g.id === t.groupId))), `${T}: every starter task has an id, change time and group`);
    ok(await p.evaluate(() => { try { appData.tasks.forEach(t => validateTask(t, appData.groups)); return true; } catch (e) { return e.message; } }) === true, `${T}: every starter task passes the editor's rules`);
    ok(await p.evaluate(() => new Set(appData.tasks.flatMap(t => [t.id, ...t.parts.map(x => x.id)])).size === appData.tasks.length + appData.tasks.reduce((n, t) => n + t.parts.length, 0)), `${T}: all ids unique, parts included`);
    await p.click('.undo-toast button'); ok((await count()).t === 0 && await p.isVisible('.welcome-card'), `${T}: Undo on the toast removes the starter tasks`);
    await p.click('#redo'); ok((await count()).t === 27, `${T}: Redo adds them back`);
    // Show last done dates off (the default): a closed row shows only its name; an open one shows its lines (her ask 2026-12-22)
    await p.click('[data-bucket=weekly] [data-action=toggle-group]');
    ok(await p.locator('[data-bucket=weekly] .task-row').count() > 0 && await p.locator('[data-bucket=weekly] .task-summary, [data-bucket=weekly] .task-last-done').count() === 0, `${T}: with last done dates off, closed rows show just the name`);
    await p.locator('[data-bucket=weekly] .task-toggle').first().click();
    ok(await p.locator('[data-bucket=weekly] .task-row.open .task-summary').count() === 1 && await p.locator('[data-bucket=weekly] .task-row.open .task-last-done').count() === 1 && await p.locator('[data-bucket=weekly] .task-summary').count() === 1, `${T}: opening a row shows its summary and last done line`);
    await p.locator('[data-bucket=weekly] .task-toggle').first().click(); await p.click('[data-bucket=weekly] [data-action=toggle-group]');
    await p.evaluate(() => { appData.settings.showLastDone = true; renderView(); });   // the rest of this test reads the lines on closed rows
    // S22: search on Tasks (sections by how often since v101)
    await p.fill('.tl-search', 'towel'); await p.waitForTimeout(60);
    ok(await p.locator('.group-card').count() === 1 && await p.locator('.group-card .task-row').count() === 1 && (await p.textContent('.group-card .task-name')).includes('towels') && await p.evaluate(() => document.activeElement?.classList.contains('tl-search')), `${T}: search shows only the matching section, opened, with just that task; keyboard stays`);
    await p.screenshot({ path: `${shots}/${T}-groups-search-360.png` });
    await p.fill('.tl-search', 'kitchen'); await p.waitForTimeout(60);
    ok(await p.locator('.group-card .task-row').count() === await p.evaluate(() => appData.tasks.filter(t => t.groupId === appData.groups.find(g => g.name === 'Kitchen').id || [t.name, ...t.parts.map(x => x.name)].some(n => n.toLowerCase().includes('kitchen'))).length), `${T}: a group name shows all its tasks`);
    await p.fill('.tl-search', 'zzzz'); ok((await p.textContent('.lib-results')).includes('No tasks match'), `${T}: no match says so`);
    await p.fill('.tl-search', ''); await p.waitForTimeout(60); ok(await p.locator('.bucket-card').count() === 7 && await p.locator('.group-card.open').count() === 0, `${T}: clearing the search brings the closed sections back`);
    await p.click('#bottomNav [data-view=today]'); ok(!(await p.isVisible('.welcome-card')), `${T}: Today card gone after setup`);
    await p.click('#bottomNav [data-view=tasks]');
    const buckets = await p.locator('.bucket-card .group-name').allTextContents();
    ok(buckets.join('|') === 'Every day|Weekly|Every few weeks|Monthly|A few times a year|Yearly|One-time', `${T}: sections by how often, in order (${buckets.join('|')})`);
    ok((await p.locator('.bucket-card .group-count').allTextContents()).reduce((n, c) => n + Number(c.replace(/\D/g, '')), 0) === 27 && await p.locator('.paused-card').count() === 0, `${T}: section counts add up to every task, no Paused card`);
    ok(await p.evaluate(() => appData.tasks.every(t => { const k = rhythmBucket(t, findGroup(t.groupId)); return (k === 'once') === !isWeeklyGroup(findGroup(t.groupId)) && (t.kind !== 'always' || k === 'daily'); })), `${T}: one-time groups' tasks go to One-time, daily tasks to Every day`);
    ok(await p.evaluate(() => { const b = (kind, every, unit, days) => rhythmBucket({ kind, every, unit, days, pinnedDay: days ? days[0] : null }, { weekly: true });
      return b('turn', 3, 'day') === 'fewweek' && b('turn', 2, 'week') === 'fewweeks' && b('turn', 1, 'month') === 'monthly' && b('turn', 6, 'month') === 'fewyear' && b('turn', 1, 'year') === 'yearly' && b('pinned', 1, 'week', [1, 3]) === 'fewweek' && b('pinned', 1, 'week', [0,1,2,3,4,5]) === 'daily'; }), `${T}: rhythms sort into the right sections`);
    await p.screenshot({ path: `${shots}/${T}-o3-groups-360.png` });
    await p.click('[data-bucket=once] [data-action=toggle-group]');
    ok(await p.locator('[data-bucket=once] .task-summary').count() === 0 && (await p.locator('[data-bucket=once] .task-closed-line').textContent()) === 'Last done: Never · 60 min', `${T}: a closed row shows one line, 'Last done: Never · 60 min' (her ask 2026-12-22)`);
    await p.click('[data-bucket=once] .task-toggle');
    ok(await p.locator('[data-bucket=once] .task-summary').textContent() === 'Trips and projects · 60 min' && await p.locator('[data-bucket=once] .task-closed-line').count() === 0, `${T}: opened, a one-time task shows its group and minutes`);
    await p.click('[data-bucket=once] [data-action=edit-task]');
    ok(!(await p.isVisible('.form-dialog [data-field=every]')) && !(await p.isVisible('.form-dialog .month-chips')) && !(await p.isVisible('.form-dialog [data-sched-mode]')) && await p.isVisible('.form-dialog [data-field=minutes]'), `${T}: one-time task editor hides how often, when and months`);
    ok(await p.evaluate(() => document.activeElement === document.body || !document.activeElement.closest('.form-dialog')), `${T}: the editor opens with nothing focused (no keyboard)`);
    await p.click('.form-dialog [data-field=group]');
    ok(await p.locator('.form-dialog').count() === 2 && await top().locator('.choice-option input:checked + span').textContent() === 'Trips and projects', `${T}: group opens the app's choice list with the current group selected`);
    await top().locator('.choice-option:has(span:text-is("Kitchen"))').click(); await p.goBack(); await p.waitForTimeout(50);
    ok(await p.locator('.form-dialog').count() === 1 && await p.textContent('.form-dialog [data-field=group] .field-picker-text') === 'Trips and projects', `${T}: Back closes only the choice list and keeps the group`);
    await pick('group', 'Kitchen');
    ok(await p.isVisible('.form-dialog [data-field=every]'), `${T}: picking a weekly group shows how often again`);
    await p.click('.form-dialog [aria-label=Cancel]');
    await p.click('[data-bucket=once] [data-action=toggle-group]');
    ok(await p.locator('.group-card.open').count() === 0, `${T}: tapping a section heading closes it`);

    // Pencil and + at the top, like Meal Groups (her ask 2026-12-21; replaced the ⋯ menu)
    // The pencil at the top opens 'Edit which group?' (her ask 2026-12-21, like Meal Rotation v905): + at its top right, folding headings, tap a name
    const pencil = async () => { await p.click('[data-action=edit-groups]'); await p.waitForTimeout(150); };
    ok(await p.locator('[data-action=tasks-menu], .page-title-row [data-action=add-group]').count() === 0 && (await p.locator('.page-title-row .iconbtn').evaluateAll(b => b.map(x => x.getAttribute('aria-label')))).join('|') === 'Edit groups', `${T}: the top of Tasks has only the pencil`);
    await p.click('.bucket-card[data-bucket=weekly] [data-action=toggle-group]'); await p.click('.bucket-card[data-bucket=monthly] [data-action=toggle-group]');
    ok((await p.locator('.group-card.open').evaluateAll(c => c.map(x => x.dataset.bucket))).join() === 'monthly', `${T}: opening a section closes the one that was open`);
    await p.click('.bucket-card[data-bucket=monthly] [data-action=toggle-group]');
    ok(await p.locator('.group-card.open').count() === 0, `${T}: tapping the open section closes it`);
    await pencil();
    ok(await p.textContent('.form-dialog-title') === 'Edit groups' && (await p.textContent('.form-dialog .field-hint')) === 'Tap on a group to edit it.' && (await p.locator('.group-pick-kind span').allTextContents()).join('|') === 'Weekly groups|One-time groups' && await p.locator('.group-pick-row').count() === 9 && await p.locator('.form-dialog input[type=radio]').count() === 0, `${T}: Edit which group? lists every group under Weekly / One-time headings, no radio circles`);
    const tall = async () => Math.round((await p.locator('.form-dialog-panel').boundingBox()).height);
    const h0 = await tall();
    await p.click('[data-kind-toggle=weekly]'); ok(await p.locator('.group-pick-row').count() === 1 && await p.getAttribute('[data-kind-toggle=weekly]', 'aria-expanded') === 'false' && await tall() === h0, `${T}: a heading folds its groups and the window keeps its height (${h0})`);
    await p.click('[data-kind-toggle=weekly]'); ok(await p.locator('.group-pick-row').count() === 9, `${T}: and unfolds them`);
    // New group and Edit group open over the list; Back, X, Save and Delete land back in it (her ask 2026-12-21)
    const n = () => p.locator('.form-dialog').count();
    await p.click('.group-pick-add'); await p.waitForTimeout(150);
    ok(await n() === 2 && await top().locator('.form-dialog-title').textContent() === 'New group', `${T}: + in the window opens New group over the list`);
    await p.goBack(); await p.waitForTimeout(120);
    ok(await n() === 1 && await p.textContent('.form-dialog-title') === 'Edit groups', `${T}: Back from New group lands in Edit groups`);
    await p.click('.group-pick-add'); await p.waitForTimeout(150);
    await top().locator('[aria-label=Save]').click();
    ok(await top().locator('.form-dialog-error').textContent() === 'Give the group a name.', `${T}: empty group name refused`);
    await top().locator('[data-field=name]').fill(LONG); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(120);
    ok(await n() === 1 && (await count()).g === 10, `${T}: new group saved, back in Edit groups`);
    const gid = await p.evaluate(n => appData.groups.find(g => g.name === n).id, LONG), grow = `.form-dialog [data-group-row="${gid}"]`;
    ok(await p.textContent(grow) === `${LONG} (0)` && (await p.locator('.group-pick-row').first().textContent()) === `Kitchen (${await p.evaluate(() => groupTasks(appData, appData.groups[0].id).length)})`, `${T}: the new group is in the list; each name shows its task count`);
    await p.screenshot({ path: `${shots}/${T}-o3-long-group-360.png` });
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${T}: long group name does not scroll sideways`);
    // Tap a name: Edit group opens over the list; X and Back leave things alone and land back in the list
    await p.click(grow); await p.waitForTimeout(150);
    ok(await n() === 2 && await top().locator('.form-dialog-title').textContent() === 'Edit group', `${T}: tapping a name opens Edit group`);
    await top().locator('[data-field=name]').fill('Changed'); await top().locator('[aria-label=Cancel]').click(); await p.waitForTimeout(100);
    ok(await p.evaluate(i => findGroup(i).name, gid) === LONG && await n() === 1 && await p.textContent('.form-dialog-title') === 'Edit groups', `${T}: X cancels the rename and lands in Edit groups`);
    await p.click(grow); await p.waitForTimeout(150); await top().locator('[data-field=name]').fill('Changed'); await p.goBack(); await p.waitForTimeout(120);
    ok(await p.evaluate(i => findGroup(i).name, gid) === LONG && await n() === 1 && await p.textContent('.form-dialog-title') === 'Edit groups', `${T}: Back cancels the rename and lands in Edit groups`);
    await p.click(grow); await p.waitForTimeout(150); await top().locator('[data-field=name]').fill('Garage'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(120);
    ok(await p.evaluate(i => findGroup(i).name, gid) === 'Garage' && await p.textContent(grow) === 'Garage (0)', `${T}: rename saved and the list redraws`);
    await p.click(grow); await p.waitForTimeout(150); await top().locator('[data-field=weekly]').click(); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(120);
    ok(await p.locator('.group-pick-list').nth(1).locator(grow.replace('.form-dialog ', '')).count() === 1, `${T}: switching off weekly moves the group under One-time groups`);
    await p.click('.form-dialog [aria-label=Cancel]'); await p.waitForTimeout(100);
    ok(await n() === 0, `${T}: X on Edit groups closes it`);
    await p.click('#undo'); ok(await p.evaluate(i => isWeeklyGroup(findGroup(i)), gid), `${T}: Undo makes it weekly again`);
    await p.goBack(); ok(await p.textContent('h2') === 'Today', `${T}: Back after a closed dialog goes to the previous screen, not the dialog`);
    await p.goForward().catch(() => {}); await p.click('#bottomNav [data-view=tasks]');

    // Tasks: add with validation; a section's + starts with its rhythm
    await p.click('[data-bucket=monthly] [data-action=toggle-group]'); await p.click('[data-bucket=monthly] [data-action=add-bucket]');
    ok(await p.inputValue('[data-field=every]') === '1' && await p.textContent('[data-field=unit] .field-picker-text') === 'months' && await p.getAttribute('[data-sched-mode=turn]', 'aria-pressed') === 'true', `${T}: + on Monthly starts with Roughly every 1 month`);
    await p.click('.form-dialog [data-field=group]'); await top().locator('.choice-option:has(span:text-is("New group"))').click(); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(150);
    ok(await top().locator('.form-dialog-title').textContent() === 'New group', `${T}: the Group list offers New group`);
    await top().locator('[data-field=name]').fill('Appliances'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').count() === 1 && await p.textContent('.form-dialog [data-field=group] .field-picker-text') === 'Appliances', `${T}: the new group is picked in the task window`);
    await p.click('.form-dialog [aria-label=Cancel]'); await p.click('#undo');
    ok(!(await p.evaluate(() => appData.groups.some(g => g.name === 'Appliances'))), `${T}: Undo removes the new group`);
    await p.click('[data-bucket=monthly] [data-action=toggle-group]');
    await p.click('[data-bucket=weekly] [data-action=toggle-group]'); await p.click('[data-bucket=weekly] [data-action=add-bucket]');
    ok(await p.textContent('.form-dialog-title') === 'New task' && await p.locator('.form-dialog [aria-label="Delete task"]').count() === 0, `${T}: New task has no trash`);
    const save = () => p.click('.form-dialog [aria-label=Save]'), err = () => p.textContent('.form-dialog-error');
    await save(); ok(await err() === 'Give the task a name.', `${T}: empty task name refused`);
    await p.fill('[data-field=name]', LONG); await p.fill('[data-field=every]', '0'); await save();
    ok(await err() === 'How often must be a whole number from 1 to 999.', `${T}: every 0 refused`);
    await p.fill('[data-field=every]', '1.5'); await save(); ok(await err() === 'How often must be a whole number from 1 to 999.', `${T}: every 1.5 refused`);
    ok((await p.locator('.month-chip[data-month][aria-pressed=true]').count()) === 12 && await p.textContent('[data-months-note]') === '(all year)', `${T}: a new task starts with all 12 months selected`);
    await p.fill('[data-field=every]', '3'); await pick('unit', 'Months');
    ok(await p.textContent('[data-field=unit] .field-picker-text') === 'months', `${T}: unit shows the pick`); await p.fill('[data-field=minutes]', '0'); await save();
    ok(await err() === 'How long must be from 1 to 600 minutes.', `${T}: 0 minutes refused`);
    ok((await p.locator('[data-sched-mode]').allTextContents()).join('|') === 'Roughly|Set days|Exact date' && await p.getAttribute('[data-sched-mode=turn]', 'aria-pressed') === 'true', `${T}: Schedule offers three one-tap buttons: Roughly, Set days, Exact date (D15)`);
    ok((await p.textContent('[data-sched-summary]')).startsWith('Roughly every 3 months, any day') && !(await p.locator('[data-action=turn-days]').count()), `${T}: Roughly says what happens in a sentence (${await p.textContent('[data-sched-summary]')})`);
    ok(await p.isVisible('[data-turn-day="0"]') && await p.locator('[data-turn-day][aria-pressed=true]').count() === 7 && await p.textContent('[data-turn-note]') === '(any day)'
      && (await p.locator('[data-sched="turn"] .field-label').textContent()).startsWith('When') && (await p.textContent('[data-turn-hint]')).includes('Select which days the app can schedule this task on.'), `${T}: Roughly's When section is always open: seven day circles, all on, with its closable note`);
    const circle = await p.locator('[data-turn-day="0"]').boundingBox();
    ok(Math.abs(circle.width - circle.height) < 1, `${T}: day circles are round (${Math.round(circle.width)}x${Math.round(circle.height)})`);
    await p.click('[data-turn-day="5"]'); await p.click('[data-turn-day="6"]');
    ok((await p.textContent('[data-sched-summary]')).startsWith('Roughly every 3 months, on Mon–Fri'), `${T}: the sentence follows the days (${await p.textContent('[data-sched-summary]')})`);
    await p.click('[data-turn-day="5"]'); await p.click('[data-turn-day="6"]');
    await p.click('[data-sched-mode=days]');
    const wd = await p.evaluate(() => weekdayOf(todayString()));
    ok(await p.locator('[data-set-day][aria-pressed=true]').count() === 1 && await p.getAttribute(`[data-set-day="${wd}"]`, 'aria-pressed') === 'true' && (await p.textContent('[data-sched-summary]')).startsWith('Every '), `${T}: Set days starts with today's day picked (${await p.textContent('[data-sched-summary]')})`);
    await p.screenshot({ path: `${shots}/${T}-schedule-setdays-360.png` });
    await p.click(`[data-set-day="${wd}"]`); await p.click('[data-set-day="1"]'); await p.click('[data-set-day="3"]');
    ok(await p.textContent('[data-sched-summary]') === 'Every Tue and Thu', `${T}: Set days sentence (${await p.textContent('[data-sched-summary]')})`);
    await p.click('[data-set-day="1"]'); await p.click('[data-set-day="3"]');
    ok(await p.textContent('[data-sched-summary]') === 'Pick at least one day.', `${T}: with no day the sentence asks for one`);
    await p.click('[data-sched-mode=interval]');
    ok(/^Every \d* ?\w+, starting \w{3} \d+$/.test(await p.textContent('[data-sched-summary]')) && await p.isVisible('[data-field=start]')
      && await p.evaluate(() => { const d = document.querySelector('[data-date-field]'), o = document.querySelector('[data-often-field]'); return d.nextElementSibling === o && d.querySelector('.field-label').textContent === 'Date' && o.querySelector('.field-label').textContent === 'Repeat'; }), `${T}: Exact date shows Date, then Repeat, and its sentence`);
    await p.click('[data-sched-mode=turn]'); ok(await p.evaluate(() => document.querySelector('[data-often-field]').nextElementSibling === document.querySelector('[data-sched="turn"]') && document.querySelector('[data-often-label]').textContent === 'How often'), `${T}: back on Roughly, How often goes back above When`);
    await p.click('[data-sched-mode=interval]');
    await p.screenshot({ path: `${shots}/${T}-schedule-exact-360.png` });
    await p.click('[data-sched-mode=days]');
    ok(!(await p.isVisible('[data-field=every]')) && await p.isVisible('[data-set-day="0"]') && !(await p.isVisible('[data-turn-day="0"]')), `${T}: Schedule days hides How often and shows its own day circles`);
    ok((await p.locator('[data-sched="days"] .field-label').textContent()).startsWith('When') && (await p.locator('.task-editor .field-label').first().textContent()) === 'Task', `${T}: Set days heading reads When; a Task heading sits above the name`);
    ok(await p.isVisible('[data-steps-hint]') && !(await p.isVisible('.tip-restore')), `${T}: the steps tip shows, no (i) yet`);
    await p.click('[data-steps-hint] .tip-x');
    ok(!(await p.isVisible('[data-steps-hint]')) && await p.isVisible('.tip-restore'), `${T}: X hides the tip and shows the (i)`);
    await p.click('.tip-restore'); ok(await p.isVisible('[data-steps-hint]') && !(await p.isVisible('.tip-restore')), `${T}: (i) brings the tip back`);
    await p.click('[data-steps-hint] .tip-x');
    ok(await p.evaluate(() => readHiddenTips()['task-steps'] === true), `${T}: a closed tip is remembered`);
    await p.fill('[data-field=minutes]', '25');
    await save(); ok(await err() === 'Pick the days for this task.', `${T}: Schedule days needs a day`);
    await p.click('[data-set-day="5"]');
    for (let m = 2; m <= 10; m++) await p.click(`.month-chip[data-month="${m}"]`);
    ok(await p.textContent('[data-months-note]') === '', `${T}: picking months drops the all-year note`);
    await p.screenshot({ path: `${shots}/${T}-o3-new-task-360.png` });
    await save();
    ok(!(await p.isVisible('.form-dialog')), `${T}: valid task saves`);
    const t1 = await p.evaluate(n => appData.tasks.find(t => t.name === n), LONG);
    ok(t1 && t1.every === 1 && t1.unit === 'week' && t1.minutes === 25 && t1.kind === 'pinned' && t1.pinnedDay === 5 && JSON.stringify(t1.days) === '[5]' && JSON.stringify(t1.months) === '[1,11,12]' && t1.lastDone === null && !t1.paused, `${T}: task fields saved exactly (Saturdays, every week)`);
    await p.click(`.task-row[data-task-id="${t1.id}"] .task-toggle`);
    const sum1 = await p.textContent(`.group-card.open .task-row[data-task-id="${t1.id}"] .task-summary`), g1 = await p.evaluate(i => findGroup(i).name, t1.groupId);
    ok(sum1 === `${g1} · Saturdays · 25 min · Nov–Jan`, `${T}: row summary with its group (${sum1})`);
    await p.click(`.task-row[data-task-id="${t1.id}"] .task-toggle`);
    await p.screenshot({ path: `${shots}/${T}-o3-long-task-360.png` });
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${T}: long task name does not scroll sideways`);
    // Edit: parts; split keeps total; unchanged save adds no Undo step
    const id = t1.id, row = `.task-row[data-task-id="${id}"]`;
    await p.click(`${row} .task-toggle`); ok(await p.isVisible(`${row} [data-action=edit-task]`), `${T}: row opens to show actions`);
    await p.click(`${row} [data-action=edit-task]`);
    const undoBefore = await p.evaluate(() => undoStack.length);
    await save(); ok(await p.evaluate(() => undoStack.length) === undoBefore, `${T}: saving without changes adds no Undo step`);
    await p.click(`${row} [data-action=edit-task]`);
    const topD = () => p.locator('.form-dialog').last();
    const stepWin = async (name, minutes) => { await topD().locator('[data-step=name]').fill(name); await topD().locator('[data-step=minutes]').fill(minutes); await topD().locator('[aria-label="Save step"]').click(); await p.waitForTimeout(60); };
    const lines = () => p.locator('[data-parts] .prep-line').allTextContents();
    await p.click('[data-action=add-part]');
    ok(await p.locator('.form-dialog').count() === 2 && await topD().locator('.form-dialog-title').textContent() === 'Add step' && !(await topD().locator('[aria-label="Delete step"]').count()), `${T}: + opens the Add step window (no delete)`);
    ok(await p.evaluate(() => !document.activeElement || !document.activeElement.matches('input')), `${T}: the step window opens with nothing focused`);
    await topD().locator('[aria-label="Save step"]').click(); ok((await topD().locator('.form-dialog-error').textContent()) === 'Give the step a name.', `${T}: unnamed step refused`);
    await stepWin('Upstairs', '');
    ok(JSON.stringify(await lines()) === '["Upstairs"]' && await p.isVisible('[data-minutes-field]') && await p.textContent('[data-minutes-note]') === '(whole task)' && !(await p.isVisible('[data-steps-hint]')), `${T}: a step without minutes shows as one line; task minutes stay as the whole task; hint hides`);
    await p.click('[data-action=add-part]'); await stepWin('Downstairs', '25');
    ok(JSON.stringify(await lines()) === '["Upstairs","Downstairs · 25 min"]', `${T}: lines read 'name · N min' (${await lines()})`);
    await save();
    ok((await err()).startsWith('The steps with minutes use up the whole task.'), `${T}: timed steps that use up the task's minutes are refused`);
    await p.locator('[data-parts] .prep-line').nth(1).click();
    ok(await topD().locator('.form-dialog-title').textContent() === 'Edit step' && await topD().locator('[data-step=minutes]').inputValue() === '25', `${T}: tapping a line opens Edit step with its values`);
    await topD().locator('[data-step=minutes]').fill('10'); await topD().locator('[aria-label="Save step"]').click(); await p.waitForTimeout(60); await save();
    const tU = await p.evaluate(i => appData.tasks.find(t => t.id === i), id);
    const shares = await p.evaluate(t => t.parts.map(x => partMinutes(t, x)), tU);
    ok(!(await p.isVisible('.form-dialog')) && tU.minutes === 25 && tU.parts[0].minutes === null && tU.parts[1].minutes === 10 && shares.join() === '15,10', `${T}: a step without minutes saves and gets the rest of the task's time (${shares})`);
    await p.click('#undo'); await p.click(`${row} [data-action=edit-task]`);
    await p.click('[data-action=add-part]'); await stepWin('Upstairs', '15');
    await p.click('[data-action=add-part]'); await stepWin('Downstairs', '20');
    await p.click('[data-action=add-part]'); await stepWin('Remove me', '');
    await p.locator('[data-parts] .prep-line').nth(2).click(); await topD().locator('[aria-label="Delete step"]').click(); await p.waitForTimeout(60);
    await p.locator('[data-parts] .prep-line').nth(0).click(); await topD().locator('[data-step=name]').fill('Changed'); await topD().locator('[aria-label=Cancel]').click(); await p.waitForTimeout(60);
    ok(JSON.stringify(await lines()) === '["Upstairs · 15 min","Downstairs · 20 min"]' && await p.locator('.form-dialog').count() === 1, `${T}: Delete step removes it, X in the step window keeps the old step (${await lines()})`);
    await p.locator('[data-parts] .prep-line').nth(0).click(); await p.goBack(); await p.waitForTimeout(100);
    ok(await p.locator('.form-dialog').count() === 1, `${T}: Back closes only the step window`);
    ok(await p.inputValue('[data-field=minutes]') === '35' && await p.textContent('[data-minutes-note]') === '(from the steps)', `${T}: with every step timed, minutes show their total`);
    await p.screenshot({ path: `${shots}/${T}-o3-steps-360.png` });
    await p.click('[data-sched-mode=turn]'); ok(!(await p.isVisible('[data-set-day="0"]')) && await p.isVisible('[data-field=every]'), `${T}: back to Roughly: How often shows`);
    await save();
    const t2 = await p.evaluate(i => appData.tasks.find(t => t.id === i), id);
    ok(t2.parts.length === 2 && t2.minutes === 35 && t2.kind === 'turn' && t2.pinnedDay === null && t2.parts.every(x => x.id && x.changedAt), `${T}: parts saved, minutes 35, kind back to its turn`);
    await p.click('#undo'); ok((await p.evaluate(i => appData.tasks.find(t => t.id === i).parts.length, id)) === 0, `${T}: Undo removes the parts edit`);
    await p.click('#redo');
    // Cancel discards edits, Back too
    await p.click(`${row} [data-action=edit-task]`); await p.fill('[data-field=name]', 'Nope'); await p.click('.form-dialog [aria-label=Cancel]');
    ok(await p.evaluate(i => appData.tasks.find(t => t.id === i).name, id) === LONG, `${T}: X discards task edits`);
    await p.click(`${row} [data-action=edit-task]`); await p.fill('[data-field=name]', 'Nope'); await p.goBack(); await p.waitForTimeout(100);
    ok(await p.evaluate(i => appData.tasks.find(t => t.id === i).name, id) === LONG && !(await p.isVisible('.form-dialog')), `${T}: Back discards task edits`);
    // Move to another group
    await p.click(`${row} [data-action=edit-task]`);
    const kitchen = await p.evaluate(() => appData.groups.find(g => g.name === 'Floors').id);
    ok(await p.evaluate(i => findGroup(appData.tasks.find(t => t.id === i).groupId).name, id) === 'Kitchen', `${T}: a section's + puts the task in the first weekly group`);
    await pick('group', 'Floors'); await save();
    ok(await p.evaluate(([i, k]) => appData.tasks.find(t => t.id === i).groupId === k, [id, kitchen]), `${T}: task moves to another group`);
    await p.click('#undo');

    // Last done
    await p.click(`${row} [data-action=edit-last-done]`);
    ok(await p.locator('.form-dialog input[type=date]').count() === 2, `${T}: split task shows one date per part`);
    const today = await p.evaluate(() => localDateString());
    await p.fill('.form-dialog input[type=date] >> nth=0', today); await save();
    ok(await p.locator(`${row} .task-last-done u`).textContent() === 'In progress', `${T}: one part done shows In progress`);
    await p.click(`${row} [data-action=edit-last-done]`);
    await p.fill('.form-dialog input[type=date] >> nth=1', '2099-01-01'); await save();
    ok(await err() === 'Pick a date that is today or earlier.', `${T}: future date refused`);
    await p.fill('.form-dialog input[type=date] >> nth=1', '2026-12-01'); await save();
    ok(await p.locator(`${row} .task-last-done u`).textContent() === 'Dec 1' || (await p.locator(`${row} .task-last-done u`).textContent()).startsWith('Dec 1'), `${T}: both parts done shows the older date`);
    await p.click(`${row} [data-action=edit-last-done]`); await p.click('.form-dialog [aria-label="Clear the date"]');
    ok(await p.locator(`${row} .task-last-done u`).textContent() === 'Never', `${T}: trash clears the date`);
    await p.click('#undo');
    // Plain task last done
    const vac = await p.evaluate(() => appData.tasks.find(t => t.name === 'Vacuum the main floor').id);
    const vb = await p.evaluate(v => { const t = appData.tasks.find(x => x.id === v); return rhythmBucket(t, findGroup(t.groupId)); }, vac), floors = `.group-card[data-bucket=${vb}]`;
    await p.evaluate(k => { const s = readSet(OPEN_GROUPS_KEY); s.add('bucket:' + k); writeSet(OPEN_GROUPS_KEY, s); renderView(); }, vb);
    const inBucket = await p.locator(`${floors} .task-row`).count();
    await p.click(`.task-row[data-task-id="${vac}"] [data-action=edit-last-done]`);
    ok(await p.locator('.form-dialog input[type=date]').count() === 1, `${T}: plain task shows one date`);
    await p.screenshot({ path: `${shots}/${T}-o3-last-done-360.png` });
    await p.fill('.form-dialog input[type=date]', '2026-12-14'); await save();
    ok(await p.evaluate(v => appData.tasks.find(t => t.id === v).lastDone, vac) === '2026-12-14', `${T}: plain last done saved`);
    const floorsRows = () => p.locator(`${floors} .task-row`).evaluateAll(rows => rows.map(r => r.dataset.taskId));
    ok((await floorsRows()).at(-1) === vac, `${T}: a task given a date moves to the bottom of Active`);

    // Pause, Resume, sections
    await p.click(`.task-row[data-task-id="${vac}"] .task-toggle`); await p.click(`.task-row[data-task-id="${vac}"] [data-action=pause]`);
    ok(await p.evaluate(v => appData.tasks.find(t => t.id === v).paused, vac) && await p.isVisible('.undo-toast'), `${T}: Pause moves the task to Paused with an Undo toast`);
    ok(await p.locator(`${floors} .group-count`).textContent() === ` (${inBucket - 1})` && await p.locator(`${floors} .task-row[data-task-id="${vac}"]`).count() === 0, `${T}: the section count and list drop the paused task`);
    ok(await p.locator('.paused-card .group-count').textContent() === ' (1)' && await p.locator('.paused-card [data-action=add-task], .paused-card [data-action=edit-group]').count() === 0, `${T}: a Paused card at the bottom holds it (no add or edit there)`);
    await p.click('.paused-card [data-action=toggle-group]'); ok(await p.isVisible(`.paused-card .task-row[data-task-id="${vac}"]`) && (await p.textContent(`.paused-card .task-row[data-task-id="${vac}"] .task-summary`)).startsWith('Floors · '), `${T}: the Paused card opens to show it with its own group`);
    await p.screenshot({ path: `${shots}/${T}-o3-paused-360.png` });
    ok(await p.locator(`.task-row[data-task-id="${vac}"].open`).count() === 1, `${T}: the paused task stays open where it moved`);
    ok(await p.textContent(`.task-row[data-task-id="${vac}"] [data-action=resume]`) === 'Resume', `${T}: a paused task offers Resume`);
    await p.click(`.task-row[data-task-id="${vac}"] [data-action=resume]`);
    ok(!(await p.evaluate(v => appData.tasks.find(t => t.id === v).paused, vac)) && await p.locator('.paused-card').count() === 0 && await p.locator('.group-card.open').count() === 0 && await p.locator(`${floors} .group-count`).textContent() === ` (${inBucket})`, `${T}: Resume puts it back in its section and the Paused card goes (opening Paused had closed the others)`);
    await p.click(`${floors} [data-action=toggle-group]`);
    await p.reload(); await p.click('#bottomNav [data-view=tasks]').catch(() => {});
    ok(await p.locator(`${floors} .task-row`).count() === inBucket && await p.locator(`${floors}.open`).count() === 1, `${T}: an open section stays open after a reload`);

    // Delete task and group with Undo
    const before = await count();
    await p.click(`.task-row[data-task-id="${vac}"] .task-toggle`).catch(() => {});
    await p.click(`.task-row[data-task-id="${vac}"] [data-action=edit-task]`); await p.click('.form-dialog [aria-label="Delete task"]');
    ok((await count()).t === before.t - 1 && await p.textContent('.undo-toast span') === 'Vacuum the main floor deleted', `${T}: task deleted with Undo toast`);
    await p.click('.undo-toast button'); ok((await count()).t === before.t, `${T}: Undo restores the task`);
    await p.click('[data-action=edit-groups]'); await p.waitForTimeout(120);
    await p.click(`.form-dialog [data-group-row="${await p.evaluate(() => appData.groups.find(g => g.name === 'Floors').id)}"]`); await top().locator('[aria-label="Delete group"]').click(); await p.waitForTimeout(120);
    ok(await p.locator('.form-dialog').count() === 1 && await p.textContent('.form-dialog-title') === 'Edit groups', `${T}: deleting lands back in Edit groups`);
    await p.click('.form-dialog [aria-label=Cancel]'); await p.waitForTimeout(100);
    ok((await count()).g === before.g - 1 && (await count()).t === before.t - 4 && await p.textContent('.undo-toast span') === 'Floors and 4 tasks deleted', `${T}: group and its tasks deleted with Undo toast`);
    await p.click('.undo-toast button'); ok((await count()).g === before.g && (await count()).t === before.t, `${T}: Undo restores the group and its tasks`);

    // Everything survives reload and a backup round trip
    const snapshot = await p.evaluate(() => JSON.stringify(appData));
    await p.reload(); ok(await p.evaluate(() => JSON.stringify(appData)) === snapshot, `${T}: library survives reload`);
    const roundTrip = await p.evaluate(() => { const text = JSON.stringify(makeBackup()); return JSON.stringify(readBackupText(text)) === JSON.stringify(appData); });
    ok(roundTrip, `${T}: backup round trip keeps the library exactly`);
    // Weekday pills (her go 2026-12-21): days still ahead this week the task is planned on and not done
    await p.click('#bottomNav [data-view=week]'); await p.click('#bottomNav [data-view=tasks]'); await p.click('[data-tab=groups]').catch(() => {});
    const pill = await p.evaluate(() => {
      const ti = daysBetween(appData.week.weekStart, localDateString());
      const e = appData.week.entries.find(x => !x.done && !x.skipped && x.day >= ti && !isEveryDayTask(appData.tasks.find(t => t.id === x.taskId)));
      if (!e) return 'no entry';
      const t = appData.tasks.find(x => x.id === e.taskId), want = e.day === ti ? 'Today' : WEEKDAYS[weekdayOf(addDays(appData.week.weekStart, e.day))].slice(0, 3);
      const before = plannedDays(t).length, html = dayPills(t);
      e.done = true; const after = plannedDays(t).length - before; e.done = false;
      const daily = appData.tasks.filter(isEveryDayTask).every(x => dayPills(x) === '');
      return html.includes(`>${want}</span>`) && after === -1 && daily ? 'ok' : `${html} ${after} ${daily}`;
    });
    ok(pill === 'ok', `${T}: a planned task shows its day pill, a done one drops it, Every day tasks have none (${pill})`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
