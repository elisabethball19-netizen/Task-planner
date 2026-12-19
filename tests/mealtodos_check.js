/* Logic checks for D10: Meal Rotation to-dos on Today (read-only hand-off from the meal app): same-day list,
   fallback to upcoming, stale and broken hand-offs, test version reads only the meal test sandbox, live update.
   Run from the repo root: node tests/mealtodos_check.js */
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
  const H = (over = {}) => ({ app: 'meal-rotation', version: 1, writtenAt: '2026-12-16T09:00:00.000Z', today: '2026-12-16',
    todos: [{ id: 'a', text: 'Marinate tonight’s dinner', task: 'Marinate the pork', meal: 'Pernil', mealDate: '2026-12-16', due: '2026-12-16', done: false },
            { id: 'b', text: 'Pickle onions', task: 'Pickle onions', meal: 'Tacos', mealDate: '2026-12-16', due: '2026-12-16', done: true }],
    upcoming: [{ id: 'c', text: 'x', task: 'Defrost the chicken', meal: 'Curry', mealDate: '2026-12-18', due: '2026-12-17', done: false },
               { id: 'd', text: 'x', task: 'Feed the starter', meal: 'Bread', mealDate: '2026-12-20', due: '2026-12-19', done: false },
               { id: 'e', text: 'x', task: 'Old', meal: 'Gone', mealDate: '2026-12-16', due: '2026-12-15', done: false }], ...over });
  {
    const p = await (await browser.newContext()).newPage(); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(h => {
      const t = (x, d) => mealTodoItems(x, d).map(i => i.text).join('|');
      return { same: t(h, '2026-12-16'), next: t(h, '2026-12-17'), later: t(h, '2026-12-19'), stale: t(h, '2026-12-24'), wrongApp: t({ ...h, app: 'x' }, '2026-12-16'),
        doneFlags: mealTodoItems(h, '2026-12-16').map(i => i.done).join('|'),
        tickNew: mealTodoItems(h, '2026-12-16', [{ id: 'a', done: true, at: '2026-12-16T09:30:00.000Z' }]).map(i => i.done).join('|'),
        tickOld: mealTodoItems(h, '2026-12-16', [{ id: 'a', done: true, at: '2026-12-16T08:00:00.000Z' }]).map(i => i.done).join('|'),
        none: t(null, '2026-12-16'), broken: t({ ...h, todos: 'nope', upcoming: [null, 5] }, '2026-12-16'), dup: t({ ...h, todos: [h.todos[0]] , upcoming: [] }, '2026-12-16') + '/' + t({ ...h, todos: [h.todos[0], h.todos[0]] }, '2026-12-16') };
    }, H());
    ok(r.same === 'Marinate tonight’s dinner|Pickle onions', `same day: Meal Rotation's own wording, done ones included (${r.same})`);
    ok(r.doneFlags === 'false|true' && r.tickNew === 'true|true' && r.tickOld === 'false|true', `done follows Meal Rotation, and a newer tick here wins (${r.doneFlags} / ${r.tickNew} / ${r.tickOld})`);
    ok(r.next === 'Defrost the chicken (Curry)', `another day: upcoming tasks due by today for meals today or later (${r.next})`);
    ok(r.later === 'Feed the starter (Bread)', `meals already past are dropped (${r.later})`);
    ok(r.stale === '' && r.wrongApp === '' && r.none === '' && r.broken === '', 'stale (over 7 days), wrong app, missing or broken hand-offs show nothing');
    ok(r.dup === 'Marinate tonight’s dinner/Marinate tonight’s dinner', 'the same to-do never shows twice');
    await p.context().close();
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), own = page === 'index.html' ? 'sharedHandoffV1:mealTodos' : 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodos';
    const other = page === 'index.html' ? 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodos' : 'sharedHandoffV1:mealTodos';
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    await p.click('[data-action=starter]'); await p.click('#bottomNav [data-view=today]');
    ok(await p.locator('.days-meal').count() === 0, `${T}: no meal group when Meal Rotation has written nothing`);
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [other, JSON.stringify(H())]); await p.reload(); await p.click('#bottomNav [data-view=today]').catch(() => {});
    ok(await p.locator('.days-meal').count() === 0, `${T}: the other version's hand-off is never read`);
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [own, JSON.stringify(H())]); await p.reload(); await p.click('#bottomNav [data-view=today]').catch(() => {});
    const first = p.locator('.days-open').first();
    ok((await first.locator('.days-meal .days-task-name').allTextContents()).join('|') === 'Marinate tonight’s dinner|Pickle onions' && (await first.locator('.days-meal .days-group-label').textContent()) === 'Dinner prep', `${T}: Today shows the meal to-dos under Dinner prep`);
    ok(await first.locator('.days-meal .done-check').count() === 2 && await first.locator('.days-meal .days-task.done').count() === 1 && await first.locator('.days-meal .days-task-min').count() === 0 && await p.locator('.days-open').nth(1).locator('.days-meal').count() === 0, `${T}: tick rows (done one ticked), no minutes, Today only`);
    const groups = await first.locator('.days-group-label').allTextContents();
    ok(groups[0] === 'Dinner prep' && groups[1] === 'Daily tasks', `${T}: meal to-dos are listed first (${groups})`);
    await p.screenshot({ path: `${shots}/${T}-d10-today-360.png` });
    const before = await p.evaluate(() => JSON.stringify(appData));
    await first.locator('.days-meal .days-task', { hasText: 'Marinate' }).locator('.days-task-name').click(); await p.waitForTimeout(80);
    const sent = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), own.replace('mealTodos', 'mealTodoTicks'));
    ok(sent && sent.app === 'task-planner' && sent.ticks.length === 1 && sent.ticks[0].id === 'a' && sent.ticks[0].done === true, `${T}: ticking writes the tick for Meal Rotation (${JSON.stringify(sent && sent.ticks)})`);
    ok(await first.locator('.days-meal .days-task.done').count() === 2 && await p.evaluate(b => JSON.stringify(appData) === b, before), `${T}: it shows ticked here, and this app's own data is untouched`);
    ok(await p.evaluate(k => localStorage.getItem(k) === null, other.replace('mealTodos', 'mealTodoTicks')), `${T}: the other version's tick key is never written`);
    await p.locator('.days-open').first().locator('.days-meal .days-task', { hasText: 'Marinate' }).locator('.days-task-name').click(); await p.waitForTimeout(80);
    const sent2 = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), own.replace('mealTodos', 'mealTodoTicks'));
    ok(sent2.ticks.length === 1 && sent2.ticks[0].done === false && await p.locator('.days-open').first().locator('.days-meal .days-task.done').count() === 1, `${T}: tapping again unticks it in both`);
    // Meal Rotation catches up: its newer hand-off decides
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [own, JSON.stringify(H({ writtenAt: new Date(Date.now() + 60000).toISOString(), todos: H().todos.map(x => ({ ...x, done: true })) }))]);
    await p.evaluate(() => renderView());
    ok(await p.locator('.days-open').first().locator('.days-meal .days-task.done').count() === 2, `${T}: once Meal Rotation writes again, its state shows`);
    await p.evaluate(() => commitChange('Today setting', d => { d.settings.doneToBottom = true; }));
    ok(await p.locator('.days-open').first().locator('.days-meal').count() === 0 && (await p.locator('.days-open').first().locator('.days-done .days-task-name').allTextContents()).includes('Pickle onions'), `${T}: with done to the bottom, ticked meal to-dos join Completed tasks`);
    ok(!(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('taskPlanner') && localStorage.getItem(k).includes('Marinate')))), `${T}: meal to-dos and ticks are never saved into this app's data or backup`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: no sideways scroll`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  // Live update: Meal Rotation writing in another tab shows up without a reload
  {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
    const a = await ctx.newPage(), b = await ctx.newPage();
    await a.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await a.goto(`${base}/index.html`); await a.click('[data-action=starter]'); await a.click('#bottomNav [data-view=today]');
    await b.goto(`${base}/index.html`);
    await b.evaluate(v => localStorage.setItem('sharedHandoffV1:mealTodos', v), JSON.stringify(H())); await a.waitForTimeout(150);
    ok(await a.locator('.days-meal .days-task-name').count() === 2, 'a write from another tab shows on Today right away');
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
