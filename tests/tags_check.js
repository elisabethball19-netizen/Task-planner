/* Logic checks for groups becoming tags (her ask 2026-12-22): older saved data and backups (tasks with only a
   groupId, groups with the weekly switch) load with each task's group as its first tag and repeats from the group,
   keeping groupId and the weekly switch for older versions; tags never show on rows or day cards; the Repeats switch
   in Edit task; Quick add has no Group; All tasks filters and searches by tag; batch edit adds a tag; Edit tags;
   deleting a tag keeps its tasks. Both app files, fixed clock (Wed 2026-12-16).
   Run from the repo root: node tests/tags_check.js */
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
const LONG = 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one';

// Data in the shape saved before tags (v149 and older): no task.tags, no task.repeats.
function oldData() {
  const g = (id, name, weekly = true) => ({ id, name, weekly, changedAt: 1 });
  const t = (id, groupId, name, f = {}) => ({ id, groupId, name, every: 1, unit: 'week', minutes: 15, kind: 'turn', pinnedDay: null, months: [], parts: [], lastDone: null, paused: false, changedAt: 1, ...f });
  return {
    version: 1, groups: [g('gk', 'Kitchen'), g('gf', 'Floors'), g('go', 'Trips and projects', false)],
    tasks: [t('t1', 'gk', 'Wipe counters', { lastDone: '2026-12-01' }), t('t2', 'gf', LONG, { minutes: 40, lastDone: '2026-11-20' }), t('t3', 'gk', 'Dishes', { kind: 'always', every: 1, unit: 'day' }),
      t('t4', 'go', 'Return library books', { dueDate: '2026-12-16' }), t('t5', 'gone', 'Lost group task')],
    supplies: [], events: [], prepLists: [], todoLists: [], packSections: [], packItems: [], tripTypes: [], people: [], settings: { setupDone: true },
    week: { id: 'w1', weekStart: '2026-12-14', startDay: 0, budget: 120, nudge: null, changedAt: 1, entries: [
      { id: 'e1', taskId: 't1', partId: null, day: 2, done: false, changedAt: 1 }, { id: 'e2', taskId: 't2', partId: null, day: 2, done: false, changedAt: 1 }, { id: 'e3', taskId: 't4', partId: null, day: 2, done: false, oneTime: true, changedAt: 1 }] },
    doneLog: [], weekHistory: [], timer: null, changedAt: 1
  };
}

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    await p.clock.setFixedTime(new Date('2026-12-16T09:00:00'));
    await p.goto(`${base}/${page}`);
    await p.evaluate(d => { localStorage.setItem(STORAGE_PREFIX + 'data', JSON.stringify(d)); }, oldData()); await p.reload();
    const top = () => p.locator('.form-dialog').last();
    // Older saved data
    const m = await p.evaluate(() => appData.tasks.map(t => `${t.id}:${t.tags.join('+')}:${t.repeats}:${t.groupId}`).join(' '));
    ok(m === 't1:gk:true:gk t2:gf:true:gf t3:gk:true:gk t4:go:false:go t5::false:gone', `${T}: older saved data: the group becomes the first tag, repeats from its group, groupId kept (${m})`);
    ok(await p.evaluate(() => appData.groups.map(g => g.weekly).join() === 'true,true,false'), `${T}: the old groups keep their weekly switch (so an older version still reads them)`);
    ok(await p.evaluate(() => appData.week.entries.length === 3 && appData.week.entries.every(e => e.day === 2)), `${T}: the week plan is untouched`);
    const once = await p.evaluate(() => JSON.stringify(normalizeData(clone(appData))) === JSON.stringify(appData));
    ok(once, `${T}: loading it again changes nothing`);
    // An older backup file
    const rb = await p.evaluate(d => { const data = readBackupText(JSON.stringify({ app: 'task-planner', version: 1, exportedAt: '2026-12-01T00:00:00Z', data: d })); return data.tasks.map(t => `${t.tags.join('+')}:${t.repeats}`).join(' '); }, oldData());
    ok(rb === 'gk:true gf:true gk:true go:false :false', `${T}: an older backup reads the same way (${rb})`);
    // This Week: day cards show minutes only, no room
    await p.click('#bottomNav [data-view=week]'); await p.waitForTimeout(100);
    const lines = await p.locator('.day-card .plan-task-minutes').allTextContents();
    ok(lines.length >= 3 && lines.every(l => /^\d+ min$/.test(l)) && await p.locator('.plan-task-group').count() === 0, `${T}: This Week: the line under the name is just the minutes (${lines.slice(0, 3)})`);
    await p.screenshot({ path: `${shots}/${T}-tags-week-360.png` });
    await p.evaluate(() => { appData.settings.showMinutes = false; renderView(); });
    ok((await p.locator('.day-card .plan-task-minutes').allTextContents()).every(l => /^(Not done yet|Last done \w+ \d+)$/.test(l)), `${T}: with minutes off the line has no stray dot`);
    await p.evaluate(() => { delete appData.settings.showMinutes; renderView(); });
    // Tasks page: no tag on an opened row
    await p.click('#bottomNav [data-view=tasks]'); await p.waitForTimeout(100);
    await p.click('[data-bucket=weekly] [data-action=toggle-group]'); await p.click('.task-row[data-task-id=t1] .task-toggle');
    ok(!(await p.textContent('.task-row[data-task-id=t1] .task-summary')).includes('Kitchen'), `${T}: an opened task doesn't show its tag`);
    ok(await p.locator('[data-bucket=once] .group-count').textContent() === ' (2)', `${T}: one-time tasks, also one whose group was lost, are under One-time`);
    // Search finds by tag
    await p.fill('[data-action-input=group-search]', 'floors'); await p.waitForTimeout(80);
    ok((await p.locator('.task-row .task-name').allTextContents()).join() === LONG, `${T}: search on Tasks finds a task by its tag`);
    await p.click('.search-clear'); await p.waitForTimeout(80);
    // Edit task: Repeats switch both ways
    await p.click('.task-row[data-task-id=t1] [data-action=edit-task]'); await p.waitForTimeout(100);
    ok(await p.isChecked('.form-dialog [data-field=repeat]') && await p.locator('.form-dialog [data-field=group]').count() === 0 && (await p.locator('.form-dialog [data-tags] .recipe-tag-chip').allTextContents()).join() === 'Kitchen×', `${T}: Edit task: Repeats on, no Group field, Kitchen as a tag chip`);
    await p.click('.form-dialog [data-field=repeat]');
    ok(!(await p.isVisible('.form-dialog [data-field=sched]')) && !(await p.isVisible('.form-dialog [data-field=months]')), `${T}: Repeats off hides the schedule and months`);
    await p.screenshot({ path: `${shots}/${T}-tags-edit-onetime-360.png` });
    await p.click('.form-dialog [aria-label=Cancel]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.tasks.find(t => t.id === 't1').repeats === true), `${T}: X keeps it repeating`);
    await p.click('.task-row[data-task-id=t1] [data-action=edit-task]'); await p.click('.form-dialog [data-field=repeat]'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => { const t = appData.tasks.find(x => x.id === 't1'); return t.repeats === false && t.groupId === 'gk' && rhythmBucket(t) === 'once'; }), `${T}: saved one-time: it moves to One-time, groupId kept`);
    ok(await p.evaluate(() => carriesOver(appData, appData.week.entries.find(e => e.taskId === 't1'))), `${T}: a one-time task now carries over to the next day (D20)`);
    await p.click('#undo'); ok(await p.evaluate(() => appData.tasks.find(t => t.id === 't1').repeats === true), `${T}: Undo makes it repeat again`);
    await p.click('[data-bucket=once] [data-action=toggle-group]'); await p.click('.task-row[data-task-id=t4] .task-toggle'); await p.click('.task-row[data-task-id=t4] [data-action=edit-task]'); await p.waitForTimeout(100);
    ok(!(await p.isChecked('.form-dialog [data-field=repeat]')), `${T}: a one-time task opens with Repeats off`);
    await p.click('.form-dialog [data-field=repeat]'); await pickSched(p, 'turn'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => { const t = appData.tasks.find(x => x.id === 't4'); return t.repeats === true && t.kind === 'turn'; }), `${T}: switching Repeats on saves a repeating task`);
    await p.click('#undo');
    // Many tags, long names, wrap in the editor
    await p.evaluate(l => commitChange('t', d => { d.tasks.find(t => t.id === 't2').tags.push(...tagIdsFor(d, [l, 'Weekend', 'Kids can help'])); }), LONG);
    await p.click('[data-bucket=fewweeks] [data-action=toggle-group], [data-bucket=weekly] [data-action=toggle-group]');
    await p.evaluate(() => { openTaskDialog(appData.tasks.find(t => t.id === 't2')); }); await p.waitForTimeout(150);
    await p.evaluate(() => document.querySelector('.form-dialog [data-tags-field]').scrollIntoView());
    await p.screenshot({ path: `${shots}/${T}-tags-edit-chips-360.png` });
    ok(await p.evaluate(() => { const b = document.querySelector('.form-dialog-body'); return b.scrollWidth <= b.clientWidth + 1; }), `${T}: long tags wrap inside the window`);
    await p.click('.form-dialog [data-action=add-tag]'); await p.waitForTimeout(120);
    await p.screenshot({ path: `${shots}/${T}-tags-add-360.png` });
    await top().locator('[aria-label=Cancel]').click(); await p.click('.form-dialog [aria-label=Cancel]'); await p.waitForTimeout(80);
    await p.click('#undo');
    // Quick add: no Group field; makes a one-time task with no tags
    await p.click('#quickAdd'); await p.waitForTimeout(100);
    ok(await top().locator('[data-field=group]').count() === 0 && await top().locator('.field-label').evaluateAll(l => !l.some(x => x.textContent === 'Group')), `${T}: Quick add has no Group field`);
    await p.screenshot({ path: `${shots}/${T}-tags-quickadd-360.png` });
    await top().locator('[data-field=name]').fill('Call the dentist'); await top().locator('[aria-label="Add task"]').click(); await p.waitForTimeout(100);
    ok(await p.evaluate(() => { const t = appData.tasks.find(x => x.name === 'Call the dentist'); return t.repeats === false && t.tags.length === 0 && t.groupId === null && appData.groups.length === 3; }), `${T}: it is one-time, no tags, and no group is made`);
    await p.click('#undo');
    // All tasks: no tag on rows; filter and search by tag; batch edit adds a tag
    await p.click('[data-tab=all]'); await p.waitForTimeout(80);
    ok(!(await p.locator('.tl-meta').allTextContents()).some(t => /Kitchen|Floors|Trips/.test(t)), `${T}: All tasks rows don't show tags`);
    await p.click('[data-action=tl-filter]').catch(() => p.click('[aria-label*="Filter"]')); await p.waitForTimeout(100);
    ok((await top().locator('.filter-heading').first().textContent()) === 'Tag' && (await top().locator('[data-filter=group]').allTextContents()).join('|') === 'Floors|Kitchen|Trips and projects', `${T}: the filter sheet has Tag first, A to Z`);
    await top().locator('[data-filter=group][data-value=gk]').click(); await p.waitForTimeout(80);
    await top().locator('[aria-label="Apply filter"]').click(); await p.waitForTimeout(80);
    const rows = await p.locator('.tl-row .tl-title-text').allTextContents();
    ok(rows.length === 2 && rows.every(r => /Wipe counters|Dishes/.test(r)), `${T}: filtering by Kitchen shows its two tasks (${rows})`);
    await p.evaluate(() => setTaskListView({ group: 'all' })); await p.evaluate(() => renderView());
    await p.evaluate(() => { taskSelection.clear(); taskSelection.add('t2'); taskSelection.add('t3'); openBatchEdit(); }); await p.waitForTimeout(100);
    ok((await top().locator('.field-label').first().textContent()) === 'Add a tag', `${T}: batch edit offers Add a tag`);
    await p.click('.form-dialog [data-field=group]'); await top().locator('.choice-option:has(span:text-is("Floors"))').click(); await p.waitForTimeout(120);
    await p.click('.form-dialog [aria-label=Apply]'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => ['t2', 't3'].map(i => appData.tasks.find(t => t.id === i).tags.join('+')).join() === 'gf,gk+gf'), `${T}: batch edit adds the tag once, keeping the others`);
    await p.click('#undo'); await p.evaluate(() => { taskSelection.clear(); renderView(); });
    // Edit tags: delete a tag, its tasks stay
    await p.click('[data-tab=groups]');
    ok(await p.locator('[data-action=edit-groups]').count() === 0, `${T}: no pencil on Tasks (v151)`);
    await p.click('#settings'); await p.click('#settingsPanel > details[data-settings-group=lists] > summary');
    ok((await p.locator('#masterListsSlot [data-master-list]').allTextContents()).at(-1) === 'Tags · 3 tags', `${T}: Settings > Master lists has a Tags row with its count`);
    await p.screenshot({ path: `${shots}/${T}-tags-settings-360.png` });
    await p.click('[data-master-list=tags]'); await p.waitForTimeout(120);
    ok((await p.locator('.group-pick-row').allTextContents()).join('|') === 'Floors (1)|Kitchen (2)|Trips and projects (1)', `${T}: Edit tags lists every tag A to Z with counts`);
    await p.screenshot({ path: `${shots}/${T}-tags-edit-tags-360.png` });
    await p.click('[data-group-row=gk]'); await top().locator('[aria-label="Delete tag"]').click(); await p.waitForTimeout(100);
    ok(await p.evaluate(() => appData.tasks.length === 5 && !appData.groups.some(g => g.id === 'gk') && appData.tasks.every(t => !t.tags.includes('gk'))), `${T}: deleting Kitchen keeps its tasks and takes the tag off them`);
    await p.$eval('.form-dialog [aria-label=Cancel]', b => b.click()); await p.waitForTimeout(80);
    ok(await p.isVisible('#settingsPanel') && (await p.locator('#masterListsSlot [data-master-list]').allTextContents()).at(-1) === 'Tags · 2 tags', `${T}: X lands back in Settings, the count follows`);
    await p.goBack(); await p.waitForTimeout(80);
    await p.click('#undo'); ok(await p.evaluate(() => groupTasks(appData, 'gk').length === 2), `${T}: Undo puts it back`);
    // Reload keeps it all
    const snap = await p.evaluate(() => JSON.stringify(appData.tasks));
    await p.reload(); ok(await p.evaluate(() => JSON.stringify(appData.tasks)) === snap, `${T}: survives reload`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
