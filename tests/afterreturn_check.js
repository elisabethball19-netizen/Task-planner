/* After returning (S154, her ask 2026-12-27 5:51 PM): trip jobs for when she's back, a last section on Trip prep and its Master list; due from the
   trip's last day, on Today for a week until ticked. Older lists get three once. Both app files, 360px, fixed clock.
   Run from the repo root: node tests/afterreturn_check.js */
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
    p.setDefaultTimeout(6000);
    const wait = (n = 200) => p.waitForTimeout(n), go = async day => { await p.clock.setFixedTime(new Date(`${day}T10:00:00`)); await p.goto(`${base}/${tag}.html`); await wait(300); };
    await go('2026-12-20');
    // A list saved before S154: no flag in settings, no After returning jobs
    await p.evaluate(() => { noteBackup({ asked: '2026-12-30' }); commitChange('seed', d => {
      d.settings = { setupDone: true }; d.tasks = [{ ...makeTask({ name: 'Dishes', kind: 'always', unit: 'day' }), id: 'dish' }];
      d.prepLists = [touch({ id: 'pl', kind: 'trip', keep: [], prep: [{ id: 'mail', name: 'Hold the mail', daysBefore: 7, minutes: 10 }, { id: 'car', name: 'Load the car', daysBefore: 0, minutes: 30 }] })];
      d.events.push(touch({ id: 't', kind: 'trip', name: 'Idaho', date: '2026-12-21', endDate: '2026-12-27', repeat: 'year', done: {}, extraPrep: [] }));
      d.events.push(touch({ id: 'old', kind: 'trip', name: 'Lake', date: '2026-12-10', endDate: '2026-12-12', repeat: 'none', done: {}, extraPrep: [] }));
    }); });
    await go('2026-12-20');
    const master = () => p.evaluate(() => prepListFor(appData, 'trip').prep.map(x => x.name).join()), q = () => p.locator('.form-dialog').last(), save = async () => { await q().locator('[data-dialog-act=save]').click(); await wait(250); };
    const open = (tab = 'prep') => p.evaluate(tab => openTripPage('t', '2026-12-21', { tab }), tab).then(() => wait()), undo = async () => { await p.evaluate(() => undoChange()); await wait(); }, main = () => p.locator('#view').innerText();
    const on = (date, today) => p.evaluate(([d, t]) => calendarItemsFor(appData, d, t).filter(x => x.prep).map(x => `${x.event.id}:${x.prep.id}${x.done ? '*' : ''}`).join(), [date, today]);
    const job = name => p.evaluate(n => eventPrepAll(appData, appData.events[0]).find(x => x.prep.name === n)?.prep, name);
    const three = 'Turn on the water heater,Water the plants,Unpack';
    ok(await master() === `Hold the mail,Load the car,${three}`, `${tag}: an older list gets the three jobs, after its own (${await master()})`);
    await p.evaluate(() => deletePrepJobs('t', ['trip-plants'])); await go('2026-12-20'); ok(!(await master()).includes('Water the plants'), `${tag}: one she deletes stays gone after opening the app again`);
    await p.evaluate(() => commitChange('back', d => { d.prepLists[0].prep.splice(3, 0, afterJobs()[1]); }));
    ok(await p.evaluate(() => { const x = emptyData(); x.prepLists = [{ id: 'a', kind: 'trip', prep: [], keep: [], changedAt: 1 }]; return normalizeData(clone(x)).prepLists[0].prep.length; }) === 0, `${tag}: a list made in this version is left alone`);

    // When they are due
    ok(await on('2026-12-27', '2026-12-20') === 't:trip-water-heater,t:trip-plants,t:trip-unpack' && await on('2026-12-21', '2026-12-20') === 't:car', `${tag}: due on the trip's last day, not the first`);
    ok(!(await on('2026-12-26', '2026-12-26')).includes('trip-') && (await on('2026-12-28', '2026-12-28')).split(',').length === 3 && (await on('2026-01-03'.replace('2026', '2027'), '2027-01-03')).split(',').length === 3 && await on('2027-01-04', '2027-01-04') === '', `${tag}: not before; they wait on Today for a week, then stop`);
    ok(!(await on('2026-12-20', '2026-12-20')).includes('old:'), `${tag}: a trip long over puts nothing on Today`);

    // The section
    await open(); ok((await p.locator('#view .pack-fold-name').allInnerTexts()).join() === 'The week before,The day you leave,After returning', `${tag}: After returning is the last section`);
    ok(await p.locator('#view [data-trip-beforefold=after]').getAttribute('aria-expanded') === 'false', `${tag}: before the trip the first section is open`);
    await go('2026-12-27'); await open(); ok(await p.locator('#view [data-trip-beforefold=after]').getAttribute('aria-expanded') === 'true' && await p.locator('#view [data-prep-tick]').count() === 3, `${tag}: on the last day After returning is the open one`);
    await p.screenshot({ path: `${shots}/${tag}-s154-tab.png` });
    await p.locator('#view [data-prep-tick=trip-plants]').click(); await wait(); await p.evaluate(() => showView('today')); await wait();
    ok(/Unpack \(Idaho\)/.test(await main()) && await p.locator('#view [data-check^="q:t|trip-plants|"]').isChecked(), `${tag}: Today shows them, the ticked one crossed off`); await p.screenshot({ path: `${shots}/${tag}-s154-today.png` });
    await p.locator('#view [data-check^="q:t|trip-unpack|"]').click(); await wait(); ok(await on('2026-12-28', '2026-12-28') === 't:trip-water-heater', `${tag}: ticked ones are gone the next day`); await undo(); await undo();
    ok(await p.evaluate(() => !prepItems(appData, appData.events[0], '2027-12-21').some(x => x.done)), `${tag}: next year starts unchecked`);
    if (tag === 'index') { const t = await ctx.newPage(); await t.clock.setFixedTime(new Date('2026-12-28T10:00:00')); await t.goto(`${base}/today/index.html`); await t.waitForTimeout(400); ok((await t.locator('body').innerText()).includes('Turn on the water heater'), `${tag}: the Today app shows them too`); await t.close(); }
    await go('2026-12-27'); await p.evaluate(() => showView('week')); await wait(); ok(/after trip/i.test(await main()) && (await main()).includes('Unpack (Idaho)'), `${tag}: This Week shows them on the last day`); await p.screenshot({ path: `${shots}/${tag}-s154-week.png` }); await go('2026-12-28'); ok(await p.evaluate(() => busyMinutesOn(appData, '2026-12-27') === Infinity), `${tag}: the last day still counts as away`);

    // Adding: the + starts as After returning while that section is open
    await open(); await p.click('#quickAdd'); await wait(); const side = k => q().locator(`[data-prep-side=${k}]`), days = () => q().locator('[data-prep=days]');
    ok(await side('after').getAttribute('aria-pressed') === 'true' && await days().inputValue() === '0' && await q().locator('[data-prep-word]').innerText() === 'days after', `${tag}: + under After returning starts there`);
    await q().locator('[data-prep=name]').fill('Pick up the dog from Grandma and Grandpa’s house'); await days().fill('31'); await q().locator('[data-dialog-act=save]').click(); await wait(); ok((await q().innerText()).includes('0 to 30'), `${tag}: 31 days after is refused`);
    await days().fill('2'); await p.screenshot({ path: `${shots}/${tag}-s154-add.png` }); await save(); const dog = 'Pick up the dog from Grandma and Grandpa’s house';
    ok((await job(dog)).daysAfter === 2 && await on('2026-12-29', '2026-12-28') === `t:${(await job(dog)).id}` && (await main()).includes('Pick up the dog'), `${tag}: it saves 2 days after and its section stays open`);
    await undo(); ok(!(await job(dog)), `${tag}: Undo takes it out`);
    // Before <-> after in the window; X keeps it
    const edit = async id => { await p.evaluate(id => openTripPrepDialog('t', id, renderView, { master: true }), id); await wait(); };
    await edit('car'); ok(await side('before').getAttribute('aria-pressed') === 'true' && await days().inputValue() === '0', `${tag}: an older job opens as Before you leave`); await side('after').click(); await side('before').click(); ok(await days().inputValue() === '1', `${tag}: switching back starts at 1 day before`); await p.goBack(); await wait(); ok((await job('Load the car')).daysBefore === 0 && !(await job('Load the car')).daysAfter, `${tag}: Back changes nothing`);
    await edit('car'); await side('after').click(); await save(); ok((await job('Load the car')).daysAfter === 0, `${tag}: a job moves to After returning`); await undo();
    await edit('trip-unpack'); await q().locator('[data-prep=to-master]').uncheck(); await days().fill('1'); await save(); ok((await job('Unpack')).daysAfter === 1 && await p.evaluate(() => prepListFor(appData, 'trip').prep.find(x => x.id === 'trip-unpack').daysAfter) === 0, `${tag}: a change for this trip only`);
    await edit('trip-unpack'); await q().locator('[data-prep=to-master]').uncheck(); await side('before').click(); await days().fill('3'); await save(); ok(await p.evaluate(() => { const j = prepItems(appData, appData.events[0], '2026-12-21').find(x => x.prep.id === 'trip-unpack'); return j.date === '2026-12-18'; }), `${tag}: for this trip it can be a before job`); await undo(); await undo();

    // Master list: switches, several at once
    await open('jobs'); ok((await p.locator('#tripPop .pack-fold-name').allInnerTexts()).pop() === 'After returning', `${tag}: the Master list has the section`);
    if (await p.locator('#tripPop [data-trip-setfold=after]').getAttribute('aria-expanded') !== 'true') await p.click('#tripPop [data-trip-setfold=after]'); await wait(); await p.screenshot({ path: `${shots}/${tag}-s154-master.png` });
    await p.click('#tripPop [data-trip-prep-on=trip-plants]'); await wait(); ok(!(await on('2026-12-28', '2026-12-28')).includes('plants'), `${tag}: off on this trip, off Today`); await undo();
    const bulk = async (ids, fn) => { await p.evaluate(ids => openPrepBulkEdit('t', ids, renderView), ids); await wait(); await fn(); await save(); };
    await bulk(['car', 'trip-unpack'], async () => { ok(await q().locator('[data-prep-side][aria-pressed=true]').count() === 0 && await q().locator('[data-prep-word]').innerText() === 'days before or after', `${tag}: picking both kinds presses neither`); await days().fill('4'); });
    ok((await job('Load the car')).daysBefore === 4 && !(await job('Load the car')).daysAfter && (await job('Unpack')).daysAfter === 4, `${tag}: each keeps its own side`); await undo();
    await bulk(['car', 'mail'], async () => { await side('after').click(); await p.screenshot({ path: `${shots}/${tag}-s154-bulk.png` }); }); ok((await job('Load the car')).daysAfter === 0 && (await job('Hold the mail')).daysAfter === 0, `${tag}: several move to After returning at once`); await undo();
    await bulk(['car', 'trip-unpack'], async () => { await q().locator('[data-prep=minutes]').fill('7'); }); ok((await job('Load the car')).minutes === 7 && (await job('Unpack')).daysAfter === 0 && (await job('Load the car')).daysBefore === 0, `${tag}: only minutes, the days stay`); await undo();
    // Settings > Master lists, and company
    await p.evaluate(() => openPrepListDialog('trip')); await wait(); ok(/After returning\s*3 tasks/.test(await q().innerText()), `${tag}: Settings > Master lists > Trip prep has it`); await q().locator('[data-prep-fold=after]').click(); await wait(); ok(/the.day.you’re.back/.test(await q().innerText()), `${tag}: and says when`); await p.screenshot({ path: `${shots}/${tag}-s154-settings.png` }); await p.goBack(); await wait();
    await p.evaluate(() => openPrepListDialog('company')); await wait(); await q().locator('[data-action=add-prep]').click(); await wait(); ok(await q().locator('[data-prep-side]').count() === 0, `${tag}: company jobs have no such choice`); await q().locator('[data-prep=name]').fill('Bake'); await save(); await p.goBack(); await wait();
    // Changing the trip's last day moves them
    await p.evaluate(() => commitChange('x', d => { d.events[0].endDate = '2026-12-30'; })); ok((await on('2026-12-30', '2026-12-28')).split(',').length === 3 && await on('2026-12-28', '2026-12-28') === '', `${tag}: staying longer moves them to the new last day`);
    for (const w of [360, 320]) { await p.setViewportSize({ width: w, height: 760 }); await p.evaluate(() => commitChange('x', d => { d.settings.textSize = 'extra'; d.prepLists[0].prep.find(x => x.id === 'trip-unpack').name = 'Unpack everybody’s suitcases and start the first loads of laundry'; })); await open();
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag}: Trip prep fits at ${w}px`); await edit('trip-unpack'); ok(await q().evaluate(e => [...e.querySelectorAll('.form-dialog-panel *')].every(x => x.getBoundingClientRect().right <= innerWidth)), `${tag}: the window fits at ${w}px with extra large text`); if (w === 320) await p.screenshot({ path: `${shots}/${tag}-s154-320.png` }); await p.goBack(); await wait(); }
    ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
