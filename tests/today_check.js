/* Checks for the Today app (today/): today's meal from Meal Rotation's hand-off, today's to-dos exactly as on Task
   Planner's Today, ticks saved both ways (Task Planner data, Meal Rotation tick key), links, test-version isolation,
   phone widths, offline file list. Run from the repo root: node tests/today_check.js */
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
const NOW = new Date('2026-12-19T10:00:00');   // a Saturday
const LONG = 'Slow-roasted garlic and citrus pernil with crackling skin and a very long name that wraps';
const H = (over = {}) => ({ app: 'meal-rotation', version: 1, writtenAt: '2026-12-19T09:00:00.000Z', today: '2026-12-19',
  todos: [{ id: 'p1|k1', text: 'Marinate tonight’s dinner', task: 'Marinate the pork', meal: 'Pernil', mealDate: '2026-12-19', due: '2026-12-19', done: false }],
  upcoming: [],
  meals: [{ date: '2026-12-18', planId: 'p1', plan: 'Dinner', name: 'Conchita pibil', sides: [] },
          { date: '2026-12-19', planId: 'p1', plan: 'Dinner', mealId: 'm7', name: 'Pernil', sides: ['Pernil rice ala Moi', 'Pickled onions'], sideIds: ['s9', null] },
          { date: '2026-12-20', planId: 'p1', plan: 'Dinner', name: 'Tacos', sides: [] }], ...over });

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  // Offline files: everything Today's service worker caches exists, and every script and style it loads is cached.
  const sw = fs.readFileSync(path.join(root, 'today/service-worker.js'), 'utf8');
  const listed = [...sw.match(/SHELL_FILES = \[([\s\S]*?)\]/)[1].matchAll(/'(\.\.?\/[^']*)'/g)].map(m => path.normalize(path.join('today', m[1])));
  ok(listed.every(f => fs.existsSync(path.join(root, f))), `all ${listed.length} cached Today files exist`);
  for (const page of ['index.html', 'test.html']) {
    const html = fs.readFileSync(path.join(root, 'today', page), 'utf8');
    const used = [...html.matchAll(/(?:src|href)="(\.\.?\/[^"]+)"/g)].map(m => path.normalize(path.join('today', m[1])));
    ok(used.every(u => listed.includes(u)), `today/${page}: every file it loads is cached offline ${used.filter(u => !listed.includes(u)).join(',')}`);
  }
  ok(sw.match(/SHELL_VERSION = '([^']+)'/)[1] === fs.readFileSync(path.join(root, 'today/today.js'), 'utf8').match(/TODAY_VERSION = '([^']+)'/)[1], 'the version shown in Today matches its service worker');
  const strip = f => fs.readFileSync(path.join(root, 'today', f), 'utf8').replace(/<head>[\s\S]*?<link rel="stylesheet"/, '');
  ok(strip('index.html') === strip('test.html'), 'today/test.html body and scripts match today/index.html');

  const browser = await chromium.launch();
  for (const [page, tp, mealKey, prefix] of [['index.html', 'index.html', 'sharedHandoffV1:mealTodos', 'taskPlanner:'], ['test.html', 'test.html', 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodos', 'taskPlannerTest:']]) {
    const T = `today/${page}`, other = page === 'index.html' ? 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodos' : 'sharedHandoffV1:mealTodos';
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
    const errors = []; ctx.on('page', p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); });
    const p = await ctx.newPage(); await p.clock.setFixedTime(NOW);
    // Nothing saved yet.
    await p.goto(`${base}/today/${page}`);
    ok((await p.textContent('.today-meal-card .plan-date')).replace(/\s/g, '') === 'SAT19' && await p.locator('.today-meal-card.day-5.today-card').count() === 1, `${T}: Saturday's card, in Saturday's colour, outlined like today's card`);
    ok(await p.locator('.today-meal-open').count() === 1 && await p.textContent('.today-todos') === 'Nothing planned', `${T}: before anything is saved: a link to open Meal Rotation, Nothing planned`);
    const hrefs = await p.$$eval('.today-link', a => a.map(x => x.href));
    const mealUrl = page === 'index.html' ? 'https://elisabethball19-netizen.github.io/meal-rotation/index.html' : 'https://elisabethball19-netizen.github.io/meal-rotation/meal-rotation-test.html';
    ok(hrefs[0] === `${base}/${tp}` && hrefs[1] === mealUrl, `${T}: links to Task Planner and Meal Rotation (${hrefs.join(' ')})`);
    // Starter tasks, set up in Task Planner itself.
    const tpPage = await ctx.newPage(); await tpPage.clock.setFixedTime(NOW);
    await tpPage.goto(`${base}/${tp}`); await tpPage.click('[data-action=starter]'); await tpPage.click('#bottomNav [data-view=today]');
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [mealKey, JSON.stringify(H())]);
    await p.reload();
    const tpList = async () => { await tpPage.evaluate(() => renderView()); return tpPage.locator('.days-open').first().locator('.days-group').evaluateAll(gs => gs.map(g => g.querySelector('.days-group-label').textContent + ': ' + [...g.querySelectorAll('.days-task')].map(t => (t.classList.contains('done') ? '[x] ' : '') + t.querySelector('.days-task-name').textContent).join(', '))); };
    const tdList = () => p.locator('.today-todos .days-group').evaluateAll(gs => gs.map(g => g.querySelector('.days-group-label').textContent + ': ' + [...g.querySelectorAll('.days-task')].map(t => (t.classList.contains('done') ? '[x] ' : '') + t.querySelector('.days-task-name').textContent).join(', ')));
    const a = await tpList(), b = await tdList();
    ok(JSON.stringify(a) === JSON.stringify(b) && b.length >= 3, `${T}: the same groups and tasks as Task Planner's Today (${b.join(' | ')})`);
    ok(await p.evaluate(() => [...document.querySelectorAll('.today-todos .days-task')].every(r => { const k = r.dataset.line, t = k[0] === 'd' ? findTask(k.slice(2)) : k[0] === 'e' ? findTask(findEntry(appData, k.slice(2))?.taskId) : null, own = k[0] === 'g' || !!t && (!!t.notes || (k[0] === 'd' || !findEntry(appData, k.slice(2)).partId) && t.parts.length > 0); return !!r.querySelector('.days-task-more') === own; })) && await p.locator('.today-todos .plan-task-toggle, .today-todos details').count() === 0 && await p.locator('.today-todos input:not(.done-check), .today-todos textarea').count() === 0, `${T}: a chevron only where there is a note or steps to open (S317), nothing to edit`);
    ok(await p.locator('.today-todos .days-task-min').count() > 0, `${T}: minutes shown, as in Task Planner`);
    ok((await p.textContent('.today-meal-name')) === 'Pernil' && (await p.locator('.today-side').allTextContents()).join() === '– Pernil rice ala Moi,– Pickled onions' && (await p.textContent('.today-meal-card .plan-task-group')) === 'Today’s dinner', `${T}: today's meal and side under a 'Today’s dinner' label`);
    const mealHrefs = await p.$$eval('.today-meal a', a => a.map(x => x.href));
    ok(mealHrefs.join(' ') === [`${mealUrl}?recipe=m7&plan=p1&date=2026-12-19`, `${mealUrl}?recipe=s9&plan=p1&date=2026-12-19`, mealUrl].join(' '), `${T}: the meal and a recipe side open that recipe as today's; a simple side opens the app (${mealHrefs.join(' ')})`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: no sideways scroll at 360px`);

    // Ticking an Every day task here saves it in Task Planner, and Task Planner shows it.
    const daily = p.locator('.today-todos .days-daily .days-task').first(), dailyName = await daily.locator('.days-task-name').textContent();
    await daily.locator('.days-task-name').click(); await p.waitForTimeout(60);
    const saved = await p.evaluate(([k, n]) => JSON.parse(localStorage.getItem(k + 'data')).tasks.find(t => t.name === n).lastDone, [prefix, dailyName]);
    ok(saved === '2026-12-19' && await p.locator('.today-todos .days-daily .days-task.done').count() === 1, `${T}: ticking ${dailyName} saves it as done today in Task Planner's data`);
    await tpPage.waitForTimeout(60);
    ok((await tpList()).join('|').includes(`[x] ${dailyName}`), `${T}: Task Planner open at the same time shows the tick (storage event)`);
    ok(await tpPage.isDisabled('#undo'), `${T}: Task Planner's Undo starts fresh, so it can't take back Today's tick`);
    // A change in Task Planner afterwards keeps Today's tick.
    const planned = tpPage.locator('.days-open').first().locator('.days-planned .days-task').first(), plannedName = await planned.locator('.days-task-name').textContent();
    await planned.locator('.done-check').click(); await tpPage.waitForTimeout(60);
    await p.waitForTimeout(60);
    const both = await p.evaluate(([k, n]) => { const d = JSON.parse(localStorage.getItem(k + 'data')); return d.tasks.find(t => t.name === n).lastDone; }, [prefix, dailyName]);
    ok(both === '2026-12-19', `${T}: ticking ${plannedName} in Task Planner afterwards keeps Today's tick`);
    ok((await tdList()).join('|').includes(`[x] ${plannedName}`), `${T}: and Today shows Task Planner's tick right away`);
    // Unticking here takes it back in Task Planner.
    await p.locator('.today-todos .days-planned .days-task', { hasText: plannedName }).locator('.days-task-name').click(); await p.waitForTimeout(60);
    ok(!(await tpList()).join('|').includes(`[x] ${plannedName}`) && JSON.stringify(await tpList()) === JSON.stringify(await tdList()), `${T}: unticking ${plannedName} here unticks it in Task Planner`);
    // Ticking a planned task here.
    await p.locator('.today-todos .days-planned .days-task').first().locator('.days-task-name').click(); await p.waitForTimeout(60);
    const entryDone = await p.evaluate(k => JSON.parse(localStorage.getItem(k + 'data')).week.entries.filter(e => e.done).length, prefix);
    ok(entryDone === 1 && JSON.stringify(await tpList()) === JSON.stringify(await tdList()), `${T}: ticking a planned task here marks it done in Task Planner`);
    // Coming back to a page that was hidden: Today reloads (no storage event when it was not running).
    await tpPage.locator('.days-open').first().locator('.days-daily .days-task', { hasText: dailyName }).locator('.done-check').click(); await tpPage.waitForTimeout(60);
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(30);
    ok(!(await tdList()).join('|').includes(`[x] ${dailyName}`), `${T}: unticked in Task Planner, shown unticked here`);

    // Meal to-dos tick back to Meal Rotation through the same key Task Planner writes.
    const meal = p.locator('.today-todos .days-meal .days-task', { hasText: 'Marinate' });
    await meal.locator('.days-task-name').click(); await p.waitForTimeout(60);
    const ticks = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), mealKey.replace('mealTodos', 'mealTodoTicks'));
    ok(ticks?.app === 'task-planner' && ticks.ticks.length === 1 && ticks.ticks[0].id === 'p1|k1' && ticks.ticks[0].done === true && await meal.evaluate(x => x.classList.contains('done')), `${T}: ticking a meal to-do writes it for Meal Rotation`);
    ok((await tpList()).join('|').includes('[x] Marinate tonight’s dinner'), `${T}: Task Planner shows the meal to-do ticked too`);
    ok(await p.evaluate(k => localStorage.getItem(k) === null, other.replace('mealTodos', 'mealTodoTicks')), `${T}: the other version's tick key is never written`);
    ok(await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('mealRotation') && !k.startsWith('mealRotationTestSandboxV1:sharedHandoffV1')).length === 0), `${T}: no Meal Rotation data key is ever written`);

    // Meal hand-off cases.
    const set = async h => { await p.evaluate(([k, v]) => localStorage.setItem(k, v), [mealKey, JSON.stringify(h)]); await p.reload(); };
    await set(H({ meals: [{ date: '2026-12-19', planId: 'b', plan: 'Breakfast', name: 'Oatmeal', sides: [] }, { date: '2026-12-19', planId: 'p1', plan: 'Dinner', name: LONG, sides: ['Pernil rice ala Moi with a long side name that wraps onto two lines', 'Green salad'] }] }));
    ok((await p.locator('.today-meal-card .plan-task-group').allTextContents()).join() === 'Today’s breakfast,Today’s dinner' && await p.locator('.today-side').count() === 2, `${T}: two meal tabs today: each labelled, in tab order, every side listed`);
    await set(H({ meals: [{ date: '2026-12-19', planId: 'p1', plan: 'Dinner', mealId: '1', name: 'Pernil', sides: [] }, { date: '2026-12-19', planId: 'p1', plan: 'Dinner', mealId: '2', name: 'Salad', sides: [] }] }));
    ok(await p.locator('.today-meal-card .plan-task-group').count() === 1 && (await p.locator('.today-meal-name').allTextContents()).join() === 'Pernil,Salad', `${T}: two meals on one tab: both, one label`);
    await set(H({ meals: [{ date: '2026-12-19', planId: 'b', plan: 'Breakfast', name: 'Oatmeal', sides: [] }, { date: '2026-12-19', planId: 'p1', plan: 'Dinner', name: LONG, sides: ['Pernil rice ala Moi with a long side name that wraps onto two lines', 'Green salad'] }] }));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: long names wrap, no sideways scroll`);
    await p.screenshot({ path: `${shots}/today-${page.replace('.html', '')}-long-360.png`, fullPage: true });
    await set(H({ meals: [{ date: '2026-12-20', planId: 'p1', plan: 'Dinner', name: 'Tacos', sides: [] }] }));
    ok(await p.textContent('.today-meal-card .day-empty') === 'No meal planned', `${T}: nothing planned today: No meal planned`);
    await set(H({ today: '2026-12-10', meals: [{ date: '2026-12-19', planId: 'p1', plan: 'Dinner', name: 'Old', sides: [] }] }));
    ok(await p.locator('.today-meal-open').count() === 1, `${T}: a hand-off over 6 days old: link to open Meal Rotation instead`);
    const { meals, ...noMeals } = H(); await set(noMeals);
    ok(await p.locator('.today-meal-open').count() === 1, `${T}: Meal Rotation without meals in its hand-off yet: link to open it`);
    await p.evaluate(([k, v]) => { localStorage.setItem(k, v); }, [mealKey, '{broken']); await p.reload();
    ok(await p.locator('.today-meal-open').count() === 1 && await p.locator('.today-todos .days-task').count() > 0, `${T}: an unreadable hand-off: link, and the task list still shows`);
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [other, JSON.stringify(H({ meals: [{ date: '2026-12-19', planId: 'x', plan: 'Dinner', name: 'From the other version', sides: [] }] }))]); await p.reload();
    ok(!(await p.textContent('.today-meal-card')).includes('From the other version'), `${T}: the other version's hand-off is never read`);

    // Settings from Task Planner: done to the bottom, hidden done tasks, text size.
    await set(H());
    await tpPage.evaluate(() => commitChange('t', d => { d.settings.doneToBottom = true; d.settings.textSize = 'large'; })); await p.reload();
    ok((await tdList()).some(g => g.startsWith('Completed tasks')) && await p.evaluate(() => document.body.dataset.textSize) === 'large', `${T}: Move done tasks to the bottom and text size follow Task Planner's settings`);
    await tpPage.evaluate(() => commitChange('t', d => { d.settings.doneToBottom = false; d.settings.textSize = 'normal'; })); await p.reload();
    await p.screenshot({ path: `${shots}/today-${page.replace('.html', '')}-360.png`, fullPage: true });
    // A planned entry removed in Task Planner while Today showed it: the tap just shows the list as it is now.
    const gone = await p.locator('.today-todos .days-planned .days-task:not(.done) .done-check').first().getAttribute('data-check');
    // (written from this page, so no storage event redraws it first)
    await p.evaluate(([k, id]) => { const d = JSON.parse(localStorage.getItem(k + 'data')); d.week.entries = d.week.entries.filter(e => e.id !== id); d.changedAt++; localStorage.setItem(k + 'data', JSON.stringify(d)); }, [prefix, gone.slice(2)]);
    await p.locator(`[data-check="${gone}"]`).evaluate(el => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
    ok(await p.locator(`[data-check="${gone}"]`).count() === 0, `${T}: a task removed in Task Planner meanwhile disappears instead of erroring`);
    // Phone widths.
    for (const width of [320, 412]) {
      await p.setViewportSize({ width, height: 760 }); await p.reload();
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await p.$$eval('.today-link span', s => s.every(x => x.scrollWidth <= x.clientWidth)), `${T} @${width}: no sideways scroll, link labels not cut off`);
    }
    ok(errors.length === 0, `${T}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  // The + adds a one-time task for today only (her ask 2026-12-21).
  for (const [page, tp, prefix] of [['index.html', 'index.html', 'taskPlanner:'], ['test.html', 'test.html', 'taskPlannerTest:']]) {
    const T = `today/${page}`;
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
    const errors = []; ctx.on('page', p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); });
    const p = await ctx.newPage(); await p.clock.setFixedTime(NOW);
    const saved = () => p.evaluate(k => JSON.parse(localStorage.getItem(k + 'data') || 'null'), prefix);
    const names = () => p.locator('.today-todos .days-task-name').allTextContents();
    // Before anything is set up in Task Planner: the first task makes One-time tasks and shows up.
    await p.goto(`${base}/today/${page}`);
    ok(await p.locator('#quickAdd').isVisible(), `${T}: a + at the bottom right`);
    const box = await p.locator('#quickAdd').boundingBox();
    ok(box.x + box.width <= 360 - 10 && box.y + box.height <= 760 - 10, `${T}: the + sits in the bottom right corner (${Math.round(box.x)},${Math.round(box.y)})`);
    await p.click('#quickAdd');
    ok(await p.textContent('.form-dialog-title') === 'Add a task for today' && await p.locator('.form-dialog [data-field]').count() === 2 && await p.evaluate(() => document.activeElement === document.body || !document.activeElement.matches('input')), `${T}: a window with just Task and How long, nothing focused`);
    ok(!(await p.locator('#quickAdd').isVisible()), `${T}: the + hides while the window is open`);
    await p.click('[data-dialog-act=save]');
    ok(await p.textContent('.form-dialog-error') === 'Give the task a name.' && await saved() === null, `${T}: no name: asks for one, saves nothing`);
    await p.fill('.form-dialog [data-field=minutes]', '601'); await p.fill('.form-dialog [data-field=name]', 'x'); await p.click('[data-dialog-act=save]');
    ok((await p.textContent('.form-dialog-error')).startsWith('How long') && await saved() === null, `${T}: 601 minutes: asks again, saves nothing`);
    await p.click('[data-dialog-act=cancel]'); await p.waitForTimeout(50);
    ok(await p.locator('.form-dialog').count() === 0 && await saved() === null, `${T}: X closes it, nothing saved`);
    await p.click('#quickAdd'); await p.fill('.form-dialog [data-field=name]', 'Back test'); await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await saved() === null && p.url().endsWith(`/today/${page}`), `${T}: Back closes it, nothing saved, still on Today`);
    await p.click('#quickAdd'); await p.fill('.form-dialog [data-field=name]', 'Call the plumber'); await p.click('[data-dialog-act=save]'); await p.waitForTimeout(80);
    let d = await saved(); let t = d && d.tasks.find(x => x.name === 'Call the plumber');
    ok(t && t.dueDate === '2026-12-19' && t.minutes === 15 && t.repeats === false && t.tags.length === 0 && d.groups.length === 0, `${T}: with nothing set up: saved as a one-time task for today, 15 min, no tags (no group made since tags)`);
    ok((await names()).includes('Call the plumber') && await p.locator('.undo-toast').textContent() === 'Call the plumber: todayUndo', `${T}: shows in today's list at once, with an Undo toast`);
    await p.click('.undo-toast .toast-undo'); await p.waitForTimeout(50);
    ok(!(await names()).includes('Call the plumber') && !(await saved()).tasks.some(x => x.name === 'Call the plumber'), `${T}: Undo takes it back`);
    // With Task Planner set up (starter tasks) and open at the same time.
    const tpPage = await ctx.newPage(); await tpPage.clock.setFixedTime(NOW);
    await tpPage.goto(`${base}/${tp}`);
    if (await tpPage.locator('[data-action=starter]').count()) await tpPage.click('[data-action=starter]');
    await tpPage.click('#bottomNav [data-view=today]');
    await p.bringToFront(); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.click('#quickAdd');
    await p.fill('.form-dialog [data-field=name]', 'Return the library books to the branch on the far side of town before they close'); await p.fill('.form-dialog [data-field=minutes]', '25');
    await p.screenshot({ path: `${shots}/today-add-${page.replace('.html', '')}-dialog-360.png` });
    await p.setViewportSize({ width: 360, height: 420 }); await p.waitForTimeout(100);
    await p.screenshot({ path: `${shots}/today-add-${page.replace('.html', '')}-keyboard-360.png` });
    const panel = await p.locator('.form-dialog-panel').boundingBox();
    ok(panel.y >= 0 && panel.y + panel.height <= 420, `${T}: the window fits a keyboard-sized screen`);
    await p.setViewportSize({ width: 360, height: 760 });
    await p.click('[data-dialog-act=save]'); await p.waitForTimeout(80);
    d = await saved(); t = d.tasks.find(x => x.name.startsWith('Return the library'));
    ok(t.dueDate === '2026-12-19' && t.minutes === 25 && t.repeats === false && d.week.entries.some(e => e.taskId === t.id && e.oneTime && e.day === Math.round((new Date('2026-12-19') - new Date(d.week.weekStart)) / 864e5)), `${T}: set up: on today's card as a one-time entry, 25 min`);
    await tpPage.waitForTimeout(80);
    const tpNames = await tpPage.evaluate(() => { renderView(); return [...document.querySelector('.days-open').querySelectorAll('.days-task-name')].map(x => x.textContent); });
    ok(tpNames.some(n => n.startsWith('Return the library')) && JSON.stringify(tpNames) === JSON.stringify(await names()), `${T}: Task Planner's Today shows it too, same list`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: long name wraps, no sideways scroll`);
    // The + never covers the app links at the bottom.
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(50);
    const fab = await p.locator('#quickAdd').boundingBox(), link = await p.locator('.today-link').last().boundingBox();
    ok(fab.y >= link.y + link.height, `${T}: scrolled to the bottom, the + sits below the app links`);
    await p.screenshot({ path: `${shots}/today-add-${page.replace('.html', '')}-list-360.png`, fullPage: true });
    // Ticking it here marks it done in Task Planner.
    await p.locator('.today-todos .days-task', { hasText: 'Return the library' }).locator('.days-task-name').click(); await p.waitForTimeout(60);
    ok((await saved()).week.entries.find(e => e.taskId === t.id).done === true, `${T}: ticking it here marks it done`);
    ok(errors.length === 0, `${T}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  // The test banner (test version only) and Reset Test App: X and Back change nothing; the check empties both test apps only.
  {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage(); const errors = []; ctx.on('page', x => x.on('pageerror', e => errors.push(e.message))); p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(NOW);
    await p.goto(`${base}/index.html`); await p.click('[data-action=starter]');
    await p.goto(`${base}/today/index.html`);
    ok(await p.locator('#test-banner').count() === 0 && await p.evaluate(() => { const n = localStorage.length; resetTestApp(); return localStorage.length === n && document.querySelector('.today-version').getBoundingClientRect().top === 16; }), 'today/index.html: no test banner, page top unchanged, reset does nothing');
    await p.evaluate(() => { localStorage.setItem('mealRotationExample', 'keep'); localStorage.setItem('mealRotationTestSandboxV1:meals', 'keep'); for (const k of ['mealTodos', 'mealTodoTicks', 'restock', 'taskCalendar']) localStorage.setItem('sharedHandoffV1:' + k, '{"keep":1}'); });
    const tpPage = await ctx.newPage(); await tpPage.clock.setFixedTime(NOW); await tpPage.goto(`${base}/test.html`); await tpPage.click('[data-action=starter]');
    await p.goto(`${base}/today/test.html`);
    await p.evaluate(h => { localStorage.setItem(MEAL_TODOS_KEY, h); writeMealTicks([{ id: 'x', done: true, at: 1 }]); localStorage.setItem(RESTOCK_HANDOFF_KEY, '{"items":[{"id":"r"}]}'); }, JSON.stringify(H())); await p.reload();
    ok(await p.isVisible('#test-reset') && await p.locator('.today-todos .days-task').count() > 0, 'today/test.html: shows the test banner above the list');
    for (const width of [320, 360, 412]) { await p.setViewportSize({ width, height: 420 }); await p.evaluate(() => scrollTo(0, 300)); await p.waitForTimeout(50);
      ok(await p.evaluate(() => scrollY > 0 && document.getElementById('test-banner').getBoundingClientRect().top === 0 && document.documentElement.scrollWidth <= innerWidth), `today/test.html @${width}: the banner stays at the top while scrolling, no sideways scroll`); }
    await p.setViewportSize({ width: 360, height: 760 }); await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: `${shots}/today-test-banner-360.png` });
    const store = () => p.evaluate(() => JSON.stringify(Object.entries({ ...localStorage }).sort())), full = await store();
    await p.click('#test-reset'); await p.screenshot({ path: `${shots}/today-test-reset-360.png` }); await p.click('.form-dialog [aria-label=Cancel]'); await p.waitForTimeout(100);
    await p.click('#test-reset'); await p.goBack(); await p.waitForTimeout(100);
    ok(await store() === full && await p.locator('.form-dialog').count() === 0, 'today reset: X and Back change nothing');
    await p.click('#test-reset'); await Promise.all([p.waitForNavigation(), p.click('.form-dialog [aria-label="Reset test app"]')]); await p.waitForTimeout(400);
    const left = JSON.parse(await store()), mine = k => k.startsWith('taskPlannerTest:') || /^mealRotationTestSandboxV1:sharedHandoffV1:(mealTodoTicks|taskCalendar|restock)$/.test(k);
    ok(await p.textContent('.today-todos') === 'Nothing planned' && await p.textContent('.today-meal-name') === 'Pernil', 'today reset: no tasks left, the meal test app\'s dinner still shows');
    ok(JSON.stringify(left.filter(([k]) => !mine(k))) === JSON.stringify(JSON.parse(full).filter(([k]) => !mine(k))) && left.some(([k]) => k === 'taskPlanner:data'), 'today reset: real apps and Meal Rotation test data untouched');
    ok(!left.some(([k]) => /restock|mealTodoTicks/.test(k) && mine(k)), 'today reset: nothing left behind for the meal test app');
    await tpPage.waitForSelector('[data-action=starter]', { timeout: 5000 }).catch(() => {});
    ok(await tpPage.evaluate(() => appData.tasks.length === 0 && !canUndo()), 'today reset: Task Planner Test open at the same time is empty too');
    await tpPage.reload(); ok(await tpPage.isVisible('[data-action=starter]'), 'today reset: Task Planner Test starts over');
    ok(errors.length === 0, `today reset: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  // The real and test versions never see each other's tasks.
  {
    const ctx = await browser.newContext(); const p = await ctx.newPage(); await p.clock.setFixedTime(NOW);
    await p.goto(`${base}/index.html`); await p.click('[data-action=starter]');
    await p.goto(`${base}/today/test.html`);
    ok(await p.textContent('.today-todos') === 'Nothing planned', 'today/test.html never shows the real app\'s tasks');
    await p.goto(`${base}/today/index.html`);
    ok(await p.locator('.today-todos .days-task').count() > 0, 'today/index.html shows the real app\'s tasks');
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
