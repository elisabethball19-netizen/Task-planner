/* Trip prep like Pack (S116, S117, her asks 2026-12-27 1:26 PM): jobs are checked off on the trip however early, the same tick as on Today,
   This Week and the Today app; its Master list pop-up has the switches, search, eye, picking and Update master list. Both app files, 360px, fixed clock.
   Run from the repo root: node tests/tripjobs_check.js */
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
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  await Promise.all(['index', 'test'].map(async tag => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    const wait = (n = 150) => p.waitForTimeout(n), go = async day => { await p.clock.setFixedTime(new Date(`${day}T10:00:00`)); await p.goto(`${base}/${tag}.html`); await wait(300); };
    await go('2026-12-05');
    await p.evaluate(() => { noteBackup({ asked: '2026-12-17' }); commitChange('seed', d => {
      d.tasks = [{ ...makeTask({ name: 'Dishes', kind: 'always', unit: 'day' }), id: 'dish' }]; d.settings.setupDone = true;
      const job = (id, name, daysBefore, minutes = 30, more = {}) => ({ id, name, daysBefore, minutes, ...more });
      d.prepLists = [touch({ id: 'pl', kind: 'trip', keep: [], prep: [job('trash', 'Get a person for the trash', 14), job('mail', 'Hold the mail', 7), job('late', 'Clean the fridge', 1), job('gone', 'Set the lights', 1, 5, { off: true }), job('car', 'Load the car', 0)] })];
      d.events.push(touch({ id: 't', kind: 'trip', name: 'Idaho', date: '2026-12-24', endDate: '2026-12-26', repeat: 'year', done: { 'prep:car': '2026-12-05' }, extraPrep: [{ id: 'x1', name: 'Wrap the gift', daysBefore: 7, minutes: 15 }] }));
    }); });
    const open = (tab = 'prep') => p.evaluate(tab => openTripPage('t', '2026-12-24', { tab }), tab).then(() => wait()), undo = async () => { await p.evaluate(() => undoChange()); await wait(); }, q = () => p.locator('.form-dialog').last();
    const sum = () => p.locator('#view .trip-summary').innerText(), tick = id => p.locator(`#view [data-prep-tick="${id}"]`), fold = async k => { if (await p.locator(`#view [data-trip-beforefold=${k}]`).getAttribute('aria-expanded') !== 'true') await p.click(`#view [data-trip-beforefold=${k}]`); await wait(); };
    const on = (date, today) => p.evaluate(([d, t]) => calendarItemsFor(appData, d, t).filter(x => x.prep).map(x => `${x.prep.id}${x.done ? '*' : ''}`).join(), [date, today]), done = () => p.evaluate(() => JSON.stringify(appData.events[0].done)), steps = () => p.evaluate(() => undoStack.length);

    await open();
    ok(await sum() === '1 of 5 done' && await p.locator('#view .pack-fold-name').allInnerTexts().then(x => x.join()) === 'More than a week before,The week before,The day before,The day you leave', `${tag}: the jobs that are on, in four sections, one done before stays done (${await sum()})`);
    await fold('before'); ok(await tick('gone').count() === 0 && await tick('late').count() === 1, `${tag}: a job that is off isn't listed`);
    await fold('week'); ok(await on('2026-12-17', '2026-12-05') === 'mail,x1' && await p.evaluate(() => busyMinutesOn(appData, '2026-12-17')) === 45, `${tag}: the week-before jobs are due Dec 17 and take 45 minutes`);
    const n0 = await steps(); await tick('mail').click(); await wait(); ok(await sum() === '2 of 5 done' && await steps() === n0 + 1 && await tick('mail').isChecked(), `${tag}: checked 12 days early`);
    ok(await p.evaluate(() => busyMinutesOn(appData, '2026-12-17')) === 15, `${tag}: its minutes no longer count that day`);
    ok(await p.locator('#view .prep-tick-row.done small').first().evaluate(e => { const r = document.createRange(); return getComputedStyle(e).display === 'inline-block'; }), `${tag}: the day under a done job isn't crossed off`);
    await p.screenshot({ path: `${shots}/${tag}-s116-tab.png` });
    ok(await on('2026-12-17', '2026-12-06') === 'x1' && !/mail/.test(await on('2026-12-17', '2026-12-17') + await on('2026-12-18', '2026-12-18')), `${tag}: from the next day it's off that day everywhere, also when the day comes and after`);
    await undo(); ok(!(await tick('mail').isChecked()) && /mail,x1/.test(await on('2026-12-17', '2026-12-17')), `${tag}: Undo brings it back in both places`); await tick('mail').click(); await wait();
    ok(await p.evaluate(() => !appData.events[0].done['prep:mail@2027-12-24'] && !prepItems(appData, appData.events[0], '2027-12-24').some(x => x.done)), `${tag}: next year's trip starts unchecked`);

    const main0 = () => p.locator('#view').innerText();
    // S119: the eye by the Master list link, on both tabs, only once something is done; a new trip starts with everything showing
    { const eye = () => p.locator('#view [data-trip-hide-done]'), h = () => p.locator('#view .trip-summary-row').evaluate(e => e.offsetHeight);
      const h1 = await h(); await eye().click(); await wait(); ok(await eye().getAttribute('aria-label') === 'Show done jobs' && await tick('mail').count() === 0 && await tick('x1').count() === 1, `${tag}: the eye hides done jobs`);
      await tick('x1').click(); await wait(); ok((await main0()).includes('Everything here is done.'), `${tag}: a section with nothing left says so`); await undo(); await eye().click(); await wait(); ok(await tick('mail').count() === 1, `${tag}: and brings them back`);
      const d0 = await p.evaluate(() => { const x = appData.events[0].done, k = JSON.stringify(x); commitChange('x', d => { d.events[0].done = {}; }); return k; }); await wait(); ok(await eye().count() === 0 && Math.abs(await h() - h1) <= 1, `${tag}: nothing done, no eye, and the line keeps its height`); await undo();
      await p.evaluate(() => commitChange('pk', d => { d.packItems = ['Boots', 'Belt', 'Bag'].map((name, i) => touch({ id: `z${i}`, name, sectionId: 'pack-clothes', who: [], daily: false })); d.events[0].packing = { '2026-12-24': { typeId: '', items: d.packItems.map((x, i) => ({ id: `e${i}`, itemId: x.id, name: x.name, count: i ? null : 3, got: 0, gotBy: {} })) } }; touch(d.events[0]); }));
      await open('pack'); const rows = () => p.locator('#view .trip-row').count(); ok(await rows() === 3 && await eye().count() === 0, `${tag}: Pack: nothing packed, no eye`);
      await p.locator('#view [data-trip-tick^="e0|"]').click(); await wait(); ok(await eye().count() === 0, `${tag}: 1 of 3 boots isn't packed yet`);
      await p.locator('#view [data-trip-tick^="e1|"]').click(); await wait(); await eye().click(); await wait(); ok(await rows() === 2 && await p.locator('#view [data-trip-tick^="e1|"]').count() === 0, `${tag}: the eye hides packed items only`);
      await p.locator('#view [data-trip-tick^="e2|"]').click(); await wait(); ok(await rows() === 1, `${tag}: the next packed item goes too`); await undo(); ok(await rows() === 2, `${tag}: Undo brings it back`);
      await p.fill('#view [data-action-input=trip-pack-search]', 'belt'); await wait(); ok(await rows() === 1, `${tag}: a search still finds a packed item`); await p.fill('#view [data-action-input=trip-pack-search]', ''); await wait();
      await p.screenshot({ path: `${shots}/${tag}-s119-pack.png` }); await p.reload(); await wait(300); await open('pack'); ok(await rows() === 2, `${tag}: still hidden after opening the app again`);
      await p.evaluate(() => openTripPage('t', '2027-12-24', { tab: 'pack' })); await wait(); ok(await p.evaluate(() => !doneHidden('pack')), `${tag}: another trip starts with everything showing`); await open(); }

    // The day it is due: gone from Today and the Today app; ticking on Today checks it on Trip prep and back
    await go('2026-12-17'); await p.evaluate(() => showView('today')); await wait();
    const main = () => p.locator('#view').innerText();
    ok(!(await main()).includes('Hold the mail') && (await main()).includes('Wrap the gift') && (await main()).includes('Get a person for the trash'), `${tag}: Today doesn't show it; what isn't done still waits there`);
    if (tag === 'index') { const t = await ctx.newPage(); await t.clock.setFixedTime(new Date('2026-12-17T10:00:00')); await t.goto(`${base}/today/index.html`); await t.waitForTimeout(400); const x = await t.locator('body').innerText(); ok(!x.includes('Hold the mail') && x.includes('Wrap the gift'), `${tag}: nor does the Today app`); await t.close(); }
    await p.locator('#view [data-check^="q:t|x1|"]').click(); await wait(); await open(); await fold('week'); ok(await tick('x1').isChecked(), `${tag}: ticked on Today, checked on Trip prep`);
    await tick('x1').click(); await wait(); await p.evaluate(() => showView('today')); await wait(); ok(!(await p.locator('#view [data-check^="q:t|x1|"]').isChecked()), `${tag}: unchecked there, open again on Today`);
    await p.locator('#view [data-check^="q:t|x1|"]').click(); await wait(); ok(await on('2026-12-17', '2026-12-17') === 'trash,x1*', `${tag}: a job done on its day stays crossed off there (${await on('2026-12-17', '2026-12-17')})`); await undo();
    await p.evaluate(() => showView('week')); await wait(); ok(!(await main()).includes('Hold the mail'), `${tag}: This Week doesn't show it`);

    // Hold a name: edit, with Update master list
    await open(); await fold('week');
    const hold = async l => { const b = await l.boundingBox(); await p.mouse.move(b.x + 20, b.y + 10); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up(); await wait(250); };
    // the page clock is fixed, so the hold timer needs it to run
    await p.clock.resume(); await hold(tick('mail').locator('xpath=..').locator('.restock-name')); ok(await p.locator('.form-dialog').count() === 1 && await q().locator('[data-prep=to-master]').isChecked() && await tick('mail').isChecked(), `${tag}: holding the name opens it with Update master list on, and doesn't uncheck it`);
    await p.clock.setFixedTime(new Date('2026-12-17T10:00:00'));
    await q().locator('[data-prep=to-master]').uncheck(); await q().locator('[data-prep=minutes]').fill('5'); await q().locator('[data-dialog-act=save]').click(); await wait(250);
    const master = id => p.evaluate(id => prepListFor(appData, 'trip').prep.find(x => x.id === id), id), here = id => p.evaluate(id => eventPrepAll(appData, appData.events[0]).find(x => x.prep.id === id), id);
    ok((await master('mail')).minutes === 30 && (await here('mail')).prep.minutes === 5, `${tag}: off, the change is for this trip only`); await undo();

    // Its Master list
    await p.click('#view [data-trip-nav=jobs]'); await wait(200); const pop = s => p.locator(`#tripPop ${s}`), title = () => pop('.view-page-title').innerText();
    ok(await title() === 'Master list' && await pop('[data-trip-prep-on]').count() === 0 && await pop('.pack-fold-count').allInnerTexts().then(x => x.join()) === '1 of 1 on,2 of 2 on,1 of 2 on,1 of 1 on', `${tag}: the pop-up lists every job, sections closed`);
    await p.click('#tripPop [data-trip-setfold=before]'); await wait(); await pop('[data-trip-prep-on=gone]').click(); await wait();
    ok(!(await here('gone')).hidden && (await master('gone')).off, `${tag}: a switch is for this trip only`);
    ok(await p.locator('#tripPop [data-master-list]').count() === 0, `${tag}: no Before each trip link here (S143); it is in Settings > Master lists`);
    ok(await p.locator('#tripPop .trip-title-row [aria-label^="Hide "]').count() === 0, `${tag}: no eye on the Master list (S120)`);
    await p.fill('#tripPop [data-action-input=trip-org-search]', 'mail'); await wait(); ok(await pop('.org-item').count() === 1 && (await pop('.org-item').innerText()).includes('Hold the mail'), `${tag}: search finds a job`); await p.fill('#tripPop [data-action-input=trip-org-search]', ''); await wait();
    await p.click('[data-trip-action=org-select]'); await wait(); await pop('[data-org-pick=late]').check(); await wait(); await p.click('#tripPop [data-trip-setfold=week]'); await wait(); 
    await pop('[data-org-pick=mail]').check(); await pop('[data-org-pick=x1]').check(); await wait(); ok(await title() === '3 selected', `${tag}: picks from two sections`);
    await p.screenshot({ path: `${shots}/${tag}-s117-pick.png` });
    const n1 = await steps(); await p.click('[data-trip-action=job-bulk-edit]'); await wait(200); await q().locator('[data-prep=days]').fill('3'); await q().locator('[data-dialog-act=save]').click(); await wait(250);
    ok((await master('mail')).daysBefore === 3 && (await master('late')).daysBefore === 3 && (await master('mail')).minutes === 30 && (await here('x1')).prep.daysBefore === 3 && (await here('mail')).prep.daysBefore === 3 && await steps() === n1 + 1, `${tag}: Edit changes all three, only what was filled in, in one step`); await undo();
    ok((await p.locator('.trip-sel-bar .sel-action').allInnerTexts()).map(t => t.trim()).join('|') === 'Edit|Delete', `${tag}: the bar is Edit and Delete (S118)`);
    for (const id of await p.evaluate(() => [...tripScreen.picked])) if (await pop(`[data-org-pick=${id}]`).count()) await pop(`[data-org-pick=${id}]`).uncheck(); await wait();
    await p.click('#tripPop [data-trip-setfold=before]'); await wait(); await pop('[data-org-pick=late]').check(); await pop('[data-org-pick=gone]').check(); await wait(); await p.click('[data-trip-action=job-bulk-delete]'); await wait(200); ok(!(await master('late')) && !(await master('gone')) && await steps() === n1 + 1, `${tag}: Delete takes them out of the master list in one step`); await undo(); ok(!!(await master('late')), `${tag}: Undo brings them back`);
    await p.click('[data-trip-action=org-select]'); await wait();
    // A job off for this trip stays off when its master is edited
    await p.evaluate(() => setTripPrepOn('t', 'late', false)); await wait(); await pop('[data-trip-prep=late]').click(); await wait(200); await q().locator('[data-prep=minutes]').fill('44'); await q().locator('[data-dialog-act=save]').click(); await wait(250);
    ok((await master('late')).minutes === 44 && (await here('late')).hidden, `${tag}: editing a job that's off for this trip leaves it off`);
    // + adds a job; the box off keeps it on this trip
    await p.click('#quickAdd'); await wait(200); await q().locator('[data-prep=name]').fill('Water the plants'); await q().locator('[data-prep=to-master]').uncheck(); await q().locator('[data-dialog-act=save]').click(); await wait(250);
    ok(await p.evaluate(() => appData.events[0].extraPrep.some(x => x.name === 'Water the plants') && !prepListFor(appData, 'trip').prep.some(x => x.name === 'Water the plants')), `${tag}: + with Add to master list off adds it to this trip only`);
    await p.goBack(); await wait(250); ok(await p.locator('#tripPop').count() === 0 && await p.locator('#view [data-prep-tick]').count() > 0, `${tag}: Back closes the pop-up over Trip prep`);
    // Nothing on: a way to choose
    await p.evaluate(() => { setTripPrepOn('t', eventPrepAll(appData, appData.events[0]).map(x => x.prep.id), false); }); await wait(); ok((await main()).includes('No jobs for this trip yet') && await p.locator('#view .welcome-primary[data-trip-nav=jobs]').count() === 1, `${tag}: no jobs: a button to choose some`);
    for (const w of [360, 320]) { await p.setViewportSize({ width: w, height: 760 }); await p.evaluate(() => { setTripPrepOn('t', eventPrepAll(appData, appData.events[0]).map(x => x.prep.id), true); commitChange('x', d => { d.settings.textSize = 'extra'; d.prepLists[0].prep[0].name = 'Ask the neighbors whether anybody would take the trash and recycling out'; }); }); await wait();
      for (const tab of ['prep', 'jobs']) { await open(tab); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.prep-tick-row,.org-item,.trip-pop-body')].every(e => e.scrollWidth <= e.clientWidth + 1)), `${tag}: ${tab} fits at ${w}px with extra large text and a long name`); } }
    ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
