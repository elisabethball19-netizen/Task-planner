/* Logic checks for S195-S198: the three dots on Tasks > How often (js/setlists.js): Company and trips, How long tasks take, Must get
   done, All links. Fixed clock (Mon 2026-12-14). Run from the repo root: node tests/setlists_check.js */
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
  for (const page of ['index.html', 'test.html']) {
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(5000); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${page}`);
    const wait = (n = 220) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), dots = () => p.locator('[data-action=task-settings]'), raw = () => p.evaluate(() => JSON.stringify(appData.tasks)), undos = () => p.evaluate(() => undoStack.length);
    await p.evaluate(() => showView('tasks')); ok(await dots().count() === 0, `${N}: no three dots before there are tasks`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; const T = f => d.tasks.push(makeTask({ minutes: 10, lastDone: '2026-12-01', ...f })), P = (id, name, minutes) => ({ id, name, minutes, lastDone: '2026-12-01' });
        T({ id: 'r', name: 'Roughly' }); T({ id: 'r2', name: 'Vacuum every corner of the upstairs homeschool room and the hall', noTrips: false }); T({ id: 'm', name: 'Must', mustDo: true }); T({ id: 's', name: 'Set day', kind: 'pinned', days: [1], pinnedDay: 1 }); T({ id: 'a', name: 'Every day one', kind: 'always' });
        T({ id: 'o', name: 'One-time', repeats: false, lastDone: null }); T({ id: 'od', name: 'Finished one', repeats: false }); T({ id: 'z', name: 'Nothing', minutes: 0, unit: 'month', timedRuns: 3 }); T({ id: 'p', name: 'Paused one', paused: true });
        T({ id: 'st', name: 'Beds', minutes: 25, unit: 'month', parts: [P('b1', 'Strip', 10), P('b2', 'Make', 15)] }); T({ id: 'mx', name: 'Mixed', minutes: 30, unit: 'month', parts: [P('x1', 'One', 10), P('x2', 'Two', null)] });
        d.events.push(touch({ id: 'tr', kind: 'trip', name: 'Lake Tahoe', date: '2026-12-15', endDate: '2026-12-16', repeat: 'none', done: {} }), touch({ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-18', endDate: '2026-12-20', repeat: 'none', done: {} })); }); refreshWeek(); undoStack = []; showView('tasks'); renderView(); });
    const open = async k => { await dots().click(); await wait(); await top().locator(`[data-task-settings=${k}]`).click(); await wait(); }, save = async () => { await top().locator('[aria-label=Save]').click(); await wait(320); }, back = async () => { await p.goBack(); await wait(); };
    const row = id => top().locator(`[data-set-switch=${id}]`), count = k => top().locator(`[data-set-sec=${k}] .pack-fold-count`).textContent(), ids = () => top().locator('[data-set-switch]').evaluateAll(l => l.map(x => x.dataset.setSwitch).sort().join()), shot = async n => p.screenshot({ path: `${shots}/${N}-${n}-360.png` });
    const T = id => p.evaluate(id => findTask(id), id), days = id => p.evaluate(id => appData.week.entries.filter(e => e.taskId === id && !e.skipped).map(e => e.day).join(), id), closed = () => p.evaluate(() => openDialogs.length + (history.state?.taskPlannerDialog || 0)), first = await raw();
    ok(await dots().count() === 1, `${N}: three dots on How often`); await p.click('[data-tab=all]'); ok(await dots().count() === 0, `${N}: not on All tasks`); await p.click('[data-tab=groups]');
    await dots().click(); await wait(); ok(await top().locator('[data-task-settings]').count() === 5, `${N}: five choices`); await shot('sl-menu'); await back(); ok(await closed() === 0, `${N}: Back closes the menu`);
    // Company and trips
    await open('off'); ok(await ids() === 'a,m,mx,p,r,r2,s,st,z', `${N}: every repeating task, no one-time ones (${await ids()})`); ok(await count('weekly') === '4 of 4 on', `${N}: all can be planned with company (${await count('weekly')})`);
    await row('s').click(); await row('a').click(); ok(await count('weekly') === '3 of 4 on' && await undos() === 0, `${N}: the count follows, nothing saved yet`); await shot('sl-company');
    await top().locator('[data-off-tab=noTrips]').click(); ok(!(await row('r').isChecked()) && await row('r2').isChecked() && await row('m').isChecked() && await row('s').isChecked(), `${N}: trips show each task's own setting`);
    await top().locator('[data-set-sec=weekly] .trip-sec-all').click(); ok(await count('weekly') === '4 of 4 on' && await row('r').isChecked(), `${N}: the section switch turns all on`); await top().locator('[data-set-sec=weekly] .trip-sec-all').click(); ok(await count('weekly') === '0 of 4 on', `${N}: and all off`); await shot('sl-trips');
    await top().locator('[data-off-tab=noCompany]').click(); ok(!(await row('s').isChecked()) && await count('weekly') === '3 of 4 on', `${N}: the other tab keeps its changes`);
    await top().locator('input[data-action-input=set-list]').fill('homeschool'); ok(await ids() === 'r2' && await top().locator('.trip-sec-all').count() === 0, `${N}: search, no section switch over part of a section`); await top().locator('input[data-action-input=set-list]').fill('zzz'); ok(/No tasks match/.test(await top().textContent()), `${N}: nothing found`); await top().locator('input[data-action-input=set-list]').fill('');
    await top().locator('[data-set-fold=weekly]').click(); ok(await row('s').count() === 0, `${N}: a section folds`); await top().locator('[data-set-fold=weekly]').click(); ok(!(await row('s').isChecked()), `${N}: and keeps the change`);
    await back(); ok(await raw() === first && await closed() === 0, `${N}: Back changes nothing`);
    await open('off'); await row('s').click(); await row('a').click(); await row('r').click(); await row('r').click(); await top().locator('[data-off-tab=noTrips]').click(); await row('s').click(); await row('r').click(); await row('r2').click(); await save();
    const t = { s: await T('s'), a: await T('a'), r: await T('r'), r2: await T('r2') }; ok(t.s.noCompany && t.s.noTrips && t.a.noCompany && !('noCompany' in t.r) && t.r.noTrips === false && !('noTrips' in t.r2), `${N}: saved on the tasks`);
    ok(await undos() === 1 && await days('s') === '' && await p.locator('.undo-toast').count() === 0, `${N}: one Undo step, the set day on the trip is gone from the week`);
    await p.evaluate(() => openTaskDialog(findTask('s'))); await wait(); ok(await top().locator('[data-field=noTrips]').isChecked() && await top().locator('[data-field=noCompany]').isChecked(), `${N}: Edit task shows the same`); await back();
    await p.evaluate(() => undoChange()); ok(await raw() === first && await days('s') === '1', `${N}: Undo takes it all back`);
    await open('off'); await save(); ok(await undos() === 0 && await closed() === 0, `${N}: saved with no change makes no step`);
    // How long tasks take
    const box = k => top().locator(`[data-set-time="${k}"]`); await open('time'); ok(await top().locator('[data-set-sec]').first().getAttribute('data-set-sec') === 'zero' && await box('z').inputValue() === '0' && await box('od').count() === 0 && await box('o').count() === 1, `${N}: 0 minutes on top, one-time tasks too, not finished ones`);
    ok(await box('st').count() === 0 && await box('st|b1').count() === 1 && await box('mx').count() === 1, `${N}: timed steps have the boxes, a partly timed task its own`);
    await box('st|b1').fill('20'); ok(await top().locator('[data-set-total=st]').textContent() === '35 min', `${N}: the total follows`); await box('z').fill('12'); await box('r').fill(''); await box('o').fill('45'); await shot('sl-time');
    await box('mx').fill('5'); await top().locator('[aria-label=Save]').click(); await wait(); ok(/^Mixed: /.test(await top().locator('.form-dialog-error').textContent()) && await raw() === first, `${N}: a time that can't be names its task, nothing saved`); await box('mx').fill('999'); await top().locator('[aria-label=Save]').click(); await wait(); ok(await raw() === first, `${N}: too long is refused`);
    await box('mx').fill('30'); await save(); const v = { z: await T('z'), st: await T('st'), r: await T('r'), o: await T('o') }; ok(v.z.minutes === 12 && !('timedRuns' in v.z) && v.st.minutes === 35 && v.st.parts[0].minutes === 20 && v.r.minutes === 10 && v.o.minutes === 45, `${N}: minutes saved, an empty box keeps its time`);
    ok(await undos() === 1 && await p.locator('.undo-toast').count() === 0, `${N}: one Undo step`); await p.evaluate(() => undoChange()); ok(await raw() === first, `${N}: Undo`);
    // Full weeks (S218): Must get done and Can wait; a task is on in one at most.
    await open('must'); const means = () => top().locator('[data-full-means]').innerText(), m1 = await means(); await p.locator('[data-full-tab=wait]').click(); ok(m1 === 'It’s always scheduled the week it’s due' && await means() === 'May skip a whole turn before it’s rescheduled', `${N}: S269 each tab says what it means`); await row('m').click(); await row('p').click(); await shot('sl-wait'); await p.locator('[data-full-tab=must]').click(); ok(!(await row('m').isChecked()), `${N}: Can wait takes it off Must get done`); await save(); ok((await T('m')).canWait && !(await T('m')).mustDo && (await T('p')).canWait, `${N}: saved`); await p.evaluate(() => undoChange()); ok((await T('m')).mustDo && !(await T('p')).canWait, `${N}: one Undo`);
    // Must get done
    await open('must'); ok(await ids() === 'm,mx,p,r,r2,st,z' && await row('m').isChecked() && await count('weekly') === '1 of 3 on', `${N}: only Roughly tasks (${await ids()})`); await row('m').click(); await row('r').click(); await shot('sl-must'); await save();
    ok(!(await T('m')).mustDo && (await T('r')).mustDo && await days('r') !== '' , `${N}: saved, and it has a spot this week`); ok(await p.evaluate(() => !appData.week.entries.some(e => e.taskId === 'm' && !e.skipped && (e.day === 1 || e.day === 2))), `${N}: one turned off leaves the trip days`); await p.evaluate(() => undoChange()); ok(await raw() === first, `${N}: Undo`);
    // All links
    await open('links'); ok(/No links yet/.test(await top().textContent()), `${N}: no links yet`); await top().locator('[aria-label="Link tasks"]').click(); await wait(); await top().locator('.choice-option', { hasText: 'Roughly' }).first().click(); await wait(400);
    ok(await top().getAttribute('aria-label') === 'Link task', `${N}: + picks a task, then the Link task window`); await top().locator('[data-field=link]').click(); await wait(); await top().locator('.choice-option', { hasText: 'Set day' }).click(); await wait(300); await top().locator('[data-field=link-days]').fill('1'); await top().locator('[aria-label="Save link"]').click(); await wait(400);
    ok(await top().getAttribute('aria-label') === 'All links' && /Set day.*Roughly.*The day after/s.test(await top().textContent()), `${N}: the new link shows under Set day`);
    await p.evaluate(() => commitChange('l', d => { const f = id => d.tasks.find(t => t.id === id); setTaskLinks(f('r2'), [{ taskId: 's', roughly: true, days: 0, before: false }, { taskId: 'm', roughly: true, days: 1, before: true }]); f('m').apart = [{ taskId: 'st', partId: 'b1', part: null }]; })); await wait();
    ok(await top().locator('[data-set-sec=goes] .link-row').count() === 3 && await top().locator('[data-set-sec=apart] .link-row').count() === 1 && await count('goes') === '3 links' && await count('apart') === '1 link', `${N}: each link once`);
    const rr = top().locator('.link-row', { hasText: 'Roughly' }).first(); await rr.locator('.link-row-toggle').click(); ok(await rr.locator('[data-link-act]').count() === 6 || await rr.locator('.task-action').count() === 4, `${N}: a tap shows the link's buttons`); await rr.locator('[data-link-act=pause]').click(); await wait(); ok((await T('r')).paused && await top().locator('.link-paused').count() === 1, `${N}: Pause, gray in place`); await p.evaluate(() => document.querySelector('.undo-toast')?.remove()); await shot('sl-links');
    await rr.locator('[data-link-act=resume]').click(); await wait(); await rr.locator('[data-link-act=edit]').click(); await wait(); ok(await top().getAttribute('aria-label') === 'Edit link', `${N}: Edit link`); await back(); ok(await top().getAttribute('aria-label') === 'All links', `${N}: Back returns to the list`);
    await p.evaluate(() => document.querySelector('.undo-toast')?.remove()); await rr.locator('[data-link-act=remove]').click(); await wait(); ok(await count('goes') === '2 links' && !(await T('r')).link, `${N}: X removes the link`); await back(); ok(await closed() === 0, `${N}: Back closes it`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360 && !errors.length, `${N}: nothing sticks out, no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
