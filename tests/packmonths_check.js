/* Checks for S111 (her ask 2026-12-27 1:19 PM): Weather sits last in the item windows and has months to pick, like a task's Active
   months. Cold and Warm follow the trip's weather, hand-picked months the trip's dates. Both app files, fixed clock.
   Run from the repo root: node tests/packmonths_check.js */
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
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(6000);
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/${tag}.html`);
    await p.evaluate(() => { commitChange('seed', d => {
      ensurePackSetup(d); d.settings.packStarters = true; d.settings.packWeatherGuessedV2 = true; d.people.push(touch({ id: 'pa', name: 'Ana' }), touch({ id: 'pb', name: 'Ben' }));
      const it = (id, name, more = {}) => d.packItems.push(touch({ id, name, sectionId: 'pack-gear', daily: false, who: [], ...more }));
      it('a', 'Tent'); it('c', 'Heater', { weather: 'cold' }); it('w', 'Sun shade', { weather: 'warm' }); it('m', 'Pumpkin kit', { months: [9, 10] }); it('n', 'Gloves', { weather: 'cold' });
      d.tripTypes.push(touch({ id: 'k1', name: 'Camping', itemIds: ['a', 'c', 'w', 'm'], learnedFrom: null, notes: [] }));
      const trip = (id, date, endDate) => d.events.push(touch({ id, kind: 'trip', name: id, date, endDate, repeat: 'none', done: {}, extraPrep: [] }));
      trip('jan', '2027-01-05', '2027-01-07'); trip('jul', '2027-07-05', '2027-07-07'); trip('aug', '2027-08-30', '2027-09-02'); trip('apr', '2027-04-05', '2027-04-07'); trip('year', '2027-08-20', '2027-10-20');
    }); });
    const wait = (n = 200) => p.waitForTimeout(n), q = () => p.locator('.form-dialog').last(), f = s => q().locator(s), save = async () => { await f('[data-dialog-act=save]').click(); await wait(300); }, item = id => p.evaluate(id => { const i = appData.packItems.find(x => x.id === id); return JSON.stringify([i.weather || '', i.months || []]); }, id);
    const lit = () => f('[data-pack-month][aria-pressed=true]').evaluateAll(b => b.map(x => x.dataset.packMonth).join()), pick = () => f('[data-weather][aria-pressed=true]').evaluateAll(b => b.map(x => x.textContent).join()), hint = () => f('[data-season] .field-hint').innerText();
    // Which trips an item goes on
    const fill = (id, w) => p.evaluate(([id, w]) => { const d = JSON.parse(JSON.stringify(appData)), e = d.events.find(x => x.id === id), l = { items: [] }; e.packing = { [e.date]: l }; if (w) l.weather = w; setTripType(d, e, e.date, l, 'k1'); return l.items.map(x => x.itemId).sort().join(''); }, [id, w]);
    ok(await fill('jan') === 'ac' && await fill('jul') === 'aw' && await fill('apr') === 'acw', `${tag}: Cold and Warm follow the trip, April counts as both`);
    ok(await fill('aug') === 'amw' && await fill('year') === 'amw', `${tag}: hand-picked months count when the trip touches one, from August into September too`);
    ok(await fill('jan', 'warm') === 'aw' && await fill('aug', 'cold') === 'acm', `${tag}: a trip set to the other weather changes Cold and Warm items, not hand-picked months`);
    ok(await p.evaluate(() => { const d = JSON.parse(JSON.stringify(appData)), e = d.events.find(x => x.id === 'aug'), l = { items: [] }; e.packing = { [e.date]: l }; setTripType(d, e, e.date, l, 'k1'); setTripWeather(d, e, e.date, l, 'cold'); return l.items.map(x => x.itemId).sort().join(''); }) === 'acm', `${tag}: changing a trip's weather later leaves the months alone`);

    // The edit window
    const open = id => p.evaluate(id => { openPackItemDialog(appData.packItems.find(i => i.id === id), null); }, id).then(() => wait());
    await open('c'); ok((await f('.cal-section-title').allInnerTexts()).at(-1) === 'Weather', `${tag}: Weather is last (${(await f('.cal-section-title').allInnerTexts()).join()})`);
    ok(await pick() === 'Cold' && await lit() === '1,2,3,4,10,11,12' && (await hint()).includes('cold weather'), `${tag}: a Cold item shows its months`);
    await f('[data-weather=warm]').click(); ok(await pick() === 'Warm' && await lit() === '4,5,6,7,8,9,10', `${tag}: Warm fills in its months`); await f('[data-weather=""]').click(); ok((await lit()).split(',').length === 12 && (await hint()).includes('any time'), `${tag}: Any is all year`);
    await f('[data-weather=warm]').click(); for (const m of [4, 10]) await f(`[data-pack-month="${m}"]`).click(); ok(await pick() === '' && await lit() === '5,6,7,8,9' && await hint() === 'Only on trips in May–Sep, whatever the weather.', `${tag}: a tap on a month changes it, no weather picked (${await hint()})`);
    await f('[data-season]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${tag}-s111-edit.png` });
    await f('[data-pack-month="4"]').click(); await f('[data-pack-month="10"]').click(); ok(await pick() === 'Warm', `${tag}: back to Warm's months is Warm again`);
    for (const m of [4, 10]) await f(`[data-pack-month="${m}"]`).click(); const steps = await p.evaluate(() => undoStack.length); await save(); ok(await item('c') === '["",[5,6,7,8,9]]' && await p.evaluate(() => undoStack.length) === steps + 1, `${tag}: saved as months, one Undo step (${await item('c')})`);
    await p.evaluate(() => undoChange()); ok(await item('c') === '["cold",[]]', `${tag}: Undo brings Cold back`);
    await open('c'); await f('[data-pack-month="1"]').click(); await p.goBack(); await wait(); ok(await item('c') === '["cold",[]]', `${tag}: Back changes nothing`);
    await open('m'); for (const m of [9, 10]) await f(`[data-pack-month="${m}"]`).click(); ok(await pick() === 'Any', `${tag}: the last month off means any time of year`); await f('[data-weather=cold]').click(); await save(); ok(await item('m') === '["cold",[]]', `${tag}: picking a weather clears the months`); await p.evaluate(() => undoChange());
    ok(await p.evaluate(() => { const d = normalizeData(JSON.parse(JSON.stringify(appData))); validateData(d); return JSON.stringify(d.packItems.find(i => i.id === 'm').months); }) === '[9,10]', `${tag}: a backup keeps the months`);

    // Adding, with More options; and several at once
    await p.evaluate(() => openPackItemDialog(null, 'pack-gear')); await wait(); await f('[data-field=names]').fill('Mittens'); await f('[data-more] summary').click(); await wait(400);
    ok(await pick() === 'Cold' && (await f('.field-label').allInnerTexts()).at(-1) === 'Weather', `${tag}: a new item's weather is still guessed from its name, last in More options`); await f('[data-pack-month="4"]').click(); await wait(60); ok(await lit() === '1,2,3,10,11,12' && (await f('[data-more-set]').textContent()).includes('Mar'), `${tag}: one tap is one change (${await f('[data-more-set]').textContent()})`); await f('[data-season]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${tag}-s111-add.png` }); await save();
    ok(await p.evaluate(() => JSON.stringify(appData.packItems.find(i => i.name === 'Mittens').months)) === '[1,2,3,10,11,12]', `${tag}: it saves them`);
    await p.evaluate(() => openPackBulkEdit(['a', 'c', 'w'])); await wait(); ok(await lit() === '' && await pick() === '' && (await f('.cal-section-title').allInnerTexts()).at(-1) === 'Weather', `${tag}: editing several starts with nothing picked, Weather last`);
    await f('[data-pack-month="7"]').click(); await f('[data-pack-month="8"]').click(); await f('[data-season]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${tag}-s111-bulk.png` }); await save(); ok(await item('a') === '["",[7,8]]' && await item('w') === '["",[7,8]]', `${tag}: the months go on all of them`); await p.evaluate(() => undoChange());
    await p.evaluate(() => openPackBulkEdit(['a', 'c'])); await wait(); await f('[data-weather=warm]').click(); await f('[data-weather=warm]').click(); await f('[data-pack-month="7"]').click(); await f('[data-pack-month="7"]').click(); ok(await lit() === '' && (await hint()).includes('keeps its own'), `${tag}: a second tap leaves them as they are`); await f('[data-bulk-field=who]').first().click(); await save(); ok(await item('c') === '["cold",[]]', `${tag}: and nothing about the weather is saved`);

    // From a trip: this trip only, then the master list; the row's card and the filter
    await p.evaluate(() => { packChange('t', 'aug', '2027-08-30', (d, e, l) => { setTripType(d, e, '2027-08-30', l, 'k1'); }); openTripPage('aug', '2027-08-30', { tab: 'organize' }); tripScreen.setOpen = new Set(['pack-gear']); tripScreen.orgMenu = 'm'; renderView(); }); await wait();
    ok((await p.locator('.org-card-body').innerText()).includes('Weather: Sep–Oct'), `${tag}: the item's card names its months`);
    await p.click('[data-org-act=org-edit]'); await wait(); await f('[data-field=to-master]').uncheck(); await f('[data-pack-month="9"]').click(); await save(); const entry = () => p.evaluate(() => JSON.stringify(packList(tripOf('aug'), '2027-08-30').items.find(x => x.itemId === 'm').over || null));
    ok(await entry() === '{"months":[10]}' && await item('m') === '["",[9,10]]', `${tag}: with Update master list off the change stays on this trip (${await entry()})`);
    const ids = v => p.evaluate(v => { const was = orgView.weather; orgView.weather = v; const r = organizeRows(tripOf('aug'), '2027-08-30').rows.map(x => x.id).filter(x => 'acwmn'.includes(x)).sort().join(''); orgView.weather = was; return r; }, v); ok(await ids('cold') === 'acmn' && await ids('warm') === 'amw', `${tag}: the filter finds months by the weather they fall in (${await ids('cold')} ${await ids('warm')})`);
    await p.setViewportSize({ width: 320, height: 640 }); await p.evaluate(() => commitChange('Text size', d => { d.settings.textSize = 'extra'; })); await open('n'); await f('[data-season]').scrollIntoViewIfNeeded(); ok(await p.evaluate(() => { const b = document.querySelector('.form-dialog-body'); return b.scrollWidth <= b.clientWidth && [...b.querySelectorAll('.month-chip')].every(c => c.scrollWidth <= c.clientWidth + 1); }), `${tag}: the months fit at 320px with Extra Large text`); await p.screenshot({ path: `${shots}/${tag}-s111-320.png` });
    ok(!errors.length, `${tag}: no errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
