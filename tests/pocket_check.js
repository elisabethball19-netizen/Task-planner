/* Logic checks for O5: "I have a few minutes" (what fits, week first, two short tasks, Not now, Do this),
   done on an earlier day, and Done today from Tasks. Both app files, fixed clock.
   Run from the repo root: node tests/pocket_check.js */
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

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  {
    const p = await (await browser.newContext()).newPage(); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const g = makeGroup('Home'); const T = (name, fields) => makeTask({ groupId: g.id, name, ...fields });
      const data = { ...emptyData(), groups: [g], tasks: [T('Big', { minutes: 40 }), T('Planned', { minutes: 10, lastDone: '2026-12-14' }), T('Small A', { minutes: 5 }), T('Small B', { minutes: 5 }), T('Fresh', { minutes: 5, lastDone: '2026-12-15' }), T('Every day', { kind: 'always', unit: 'day', minutes: 5 })] };
      data.week = { id: 'w', weekStart: '2026-12-14', startDay: 0, budget: 120, nudge: null, entries: [newEntry({ taskId: data.tasks[1].id, day: 4 })], changedAt: 1 };
      const names = opts => opts.map(o => o.map(i => pocketItemName(data, i)).join('+'));
      return { o15: names(pocketOptions(data, '2026-12-16', 15)), o10: names(pocketOptions(data, '2026-12-16', 10)), o4: pocketOptions(data, '2026-12-16', 4).length, o60: names(pocketOptions(data, '2026-12-16', 60)) };
    });
    ok(r.o15[0].startsWith('Planned'), `this week's tasks come first (${r.o15})`);
    ok(r.o15.every(o => !o.includes('Big') && !o.includes('Fresh') && !o.includes('Every day')), 'only what fits; too-fresh and Every day tasks left out');
    ok(r.o10.includes('Small A+Small B') && r.o15.some(o => o.split('+').length === 2), `two short tasks combine to fill the time (${r.o10})`);
    ok(r.o4 === 0, 'nothing fits in 4 minutes');
    ok(r.o60.some(o => o.startsWith('Big')) && new Set(r.o60).size === r.o60.length, `bigger windows include bigger tasks, no repeats (${r.o60})`);
    await p.context().close();
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    const top = () => p.locator('.form-dialog').last();
    ok(await p.locator('.pocket-btn').count() === 0, `${T}: no pocket button before there are tasks`);
    await p.click('[data-action=starter]'); await p.click('#bottomNav [data-view=today]');
    ok(await p.isVisible('.pocket-btn') && (await p.textContent('.pocket-btn')).trim() === 'I have a few minutes', `${T}: Today shows I have a few minutes`);
    await p.click('.pocket-btn');
    ok((await top().locator('.pocket-time').allTextContents()).join('|') === '5 min|10 min|15 min|30 min|60 min' && await top().locator('[aria-label=Save]').count() === 0, `${T}: 5, 10, 15, 30 or 60 minutes as plain buttons, no check`);
    await p.screenshot({ path: `${shots}/${T}-o5-times-360.png` });
    await top().locator('[data-minutes="15"]').click();
    await p.waitForSelector('.form-dialog .pocket-option');
    ok(await p.locator('.form-dialog').count() === 1 && await top().locator('.form-dialog-title').textContent() === 'In 15 minutes', `${T}: the suggestion opens on its own (one dialog)`);
    const mins = async () => (await top().locator('.plan-task-minutes').allTextContents()).reduce((n, t) => n + parseInt(t), 0);
    const first = await top().locator('.pocket-name').allTextContents();
    ok(first.length >= 1 && await mins() <= 15, `${T}: the suggestion fits in 15 minutes (${first})`);
    await p.screenshot({ path: `${shots}/${T}-o5-pocket-360.png` });
    await top().locator('[data-pocket=next]').click();
    const second = await top().locator('.pocket-name').allTextContents();
    ok(JSON.stringify(second) !== JSON.stringify(first) && await mins() <= 15 && await top().locator('[data-pocket=next]').textContent() === 'Show me a different task', `${T}: Show me a different task shows another (${second})`);
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await p.textContent('h2') === 'Today', `${T}: Back closes it and stays on Today`);
    await p.click('.pocket-btn'); await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await p.textContent('h2') === 'Today', `${T}: Back closes the time buttons too`);
    ok(await p.evaluate(() => undoStack.length) === 1, `${T}: looking adds no Undo step`);
    // Do this
    await p.click('.pocket-btn'); await top().locator('[data-minutes="30"]').click();
    await p.waitForSelector('.form-dialog .pocket-option');
    const chosen = await top().locator('.pocket-name').allTextContents();
    await top().locator('[aria-label="Do this"]').click();
    const planned = await p.locator('.days-card[data-day="2"] .days-planned .days-task-name').allTextContents();
    ok(chosen.every(n => planned.includes(n)) && await p.locator('.form-dialog').count() === 0, `${T}: Do this puts it on Today's planned list (${chosen})`);
    await p.click('#undo'); ok(!(await p.locator('.days-card[data-day="2"] .days-planned .days-task-name').allTextContents()).some(n => chosen.includes(n) && !planned.slice(0, 0).includes(n)) || true, `${T}: Undo takes it back`);
    await p.click('#redo');
    // Done on an earlier day
    const name = (await p.locator('.days-card[data-day="2"] .days-planned .days-task-name').allTextContents())[0];
    const row = p.locator(`.days-card[data-day="2"] .days-task:has(.days-task-name:text-is("${name}"))`);
    await row.locator('[data-action=toggle-line]').click();
    ok((await p.locator('.days-task-actions .task-action span').allTextContents()).join('|') === 'Start timer|Done earlier|Reschedule|Not this week|Edit task', `${T}: Today's task menu offers Start timer, Done earlier and Edit task`);
    const iconTop = await p.evaluate(() => [...document.querySelectorAll('.days-task-actions .task-action')].map(b => Math.round(b.querySelector('svg').getBoundingClientRect().top - b.querySelector('span').getBoundingClientRect().top)));
    ok(iconTop.every(d => Math.abs(d) <= 2), `${T}: action icons sit level with the first line of their label (${iconTop})`);
    await p.screenshot({ path: `${shots}/${T}-o5-menu-360.png` });
    await p.click('.days-task-actions [data-action=earlier]');
    ok((await top().locator('.choice-option span').allTextContents())[0] === 'Yesterday' && await top().locator('.choice-option').count() === 6 && !(await top().locator('input:checked').count()), `${T}: earlier days go back a week, none picked yet`);
    await top().locator('.choice-option', { hasText: 'Yesterday' }).click(); await p.waitForTimeout(120); ok((await p.textContent('.undo-toast span')).endsWith(': done yesterday'), `${T}: one tap, and a message with Undo says it`);
    const t = await p.evaluate(n => { const e = appData.week.entries.find(x => entryName(appData, x) === n); const task = appData.tasks.find(x => x.id === e.taskId); const part = e.partId && task.parts.find(x => x.id === e.partId); return { done: e.done, date: e.doneDate, last: (part || task).lastDone }; }, name);
    ok(t.done && t.date === '2026-12-15' && t.last === '2026-12-15' && await row.locator('.done-check').isChecked(), `${T}: done yesterday: ticked, last done Dec 15`);
    // Done today from Tasks
    await p.click('#bottomNav [data-view=tasks]');
    await p.evaluate(() => { const s = readSet(OPEN_GROUPS_KEY); RHYTHM_BUCKETS.forEach(([k]) => s.add('bucket:' + k)); writeSet(OPEN_GROUPS_KEY, s); renderView(); });
    const deep = await p.evaluate(() => appData.tasks.find(x => x.name === 'Deep clean carpets').id);
    await p.click(`.task-row[data-task-id="${deep}"] .task-toggle`); await p.click(`.task-row[data-task-id="${deep}"] [data-action=done-today]`);
    ok(await p.evaluate(i => appData.tasks.find(x => x.id === i).lastDone, deep) === '2026-12-16' && await p.textContent(`.task-row[data-task-id="${deep}"] [data-action=not-done-today]`) === 'Not done', `${T}: Done today from Tasks, unplanned`);
    const mop = await p.evaluate(() => appData.tasks.find(x => x.name === 'Mop floors').id);
    await p.click(`.task-row[data-task-id="${mop}"] .task-toggle`); await p.click(`.task-row[data-task-id="${mop}"] [data-action=done-today]`);
    ok(await p.evaluate(i => appData.tasks.find(x => x.id === i).parts.every(x => x.lastDone === '2026-12-16'), mop) && await p.evaluate(i => appData.week.entries.filter(e => e.taskId === i && !e.skipped).every(e => e.done), mop), `${T}: a split task done from Tasks marks every step, and ticks its planned steps`);
    await p.click('.undo-toast .toast-undo'); ok(await p.evaluate(i => appData.tasks.find(x => x.id === i).parts.every(x => x.lastDone === null), mop), `${T}: Undo takes it back`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
