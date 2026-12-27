/* Checks for S92 (her ask 2026-12-27): Add to master list, on by default, when adding an item from a trip; off keeps it on this
   trip only (entry.tripOnly). Both app files, 360px, fixed clock. Run from the repo root: node tests/packonly_check.js */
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
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/${tag}.html`);
    await p.evaluate(() => { commitChange('seed', d => {
      ensurePackSetup(d); d.settings.packStarters = true; d.settings.packWeatherGuessedV2 = true;
      d.people = [touch({ id: 'p1', name: 'Elisabeth' }), touch({ id: 'p2', name: 'Austin' })];
      d.packItems.push(touch({ id: 'a', name: 'Tent', sectionId: 'pack-gear', daily: false, who: [] }), touch({ id: 'b', name: 'Lantern', sectionId: 'pack-gear', daily: false, who: [], always: true }));
      d.tripTypes.push(...['Winter trip', 'Camping', 'Road trip', 'Snow trip'].map((name, i) => touch({ id: 'k' + i, name, itemIds: i === 2 ? ['a'] : [], learnedFrom: null, notes: [] })));
      d.events.push(touch({ id: 't', kind: 'trip', name: 'Idaho', date: '2026-12-18', endDate: '2026-12-20', repeat: 'none', done: {}, extraPrep: [],
        packing: { '2026-12-18': { typeId: 'k2', daily: 3, dailyDays: 3, items: ['a', 'b'].map(id => ({ id: 'e' + id, itemId: id, name: id, count: null, got: 0, gotBy: {} })) } } }));
    }); openTripPage('t', '2026-12-18', { tab: 'organize' }); });
    await p.waitForTimeout(200);
    const q = () => p.locator('.form-dialog').last(), f = s => q().locator(s), wait = (n = 150) => p.waitForTimeout(n);
    const save = async () => { await f('[data-dialog-act=save]').click(); await wait(200); }, undo = async () => { await p.evaluate(() => undoChange()); await wait(80); };
    const item = n => p.evaluate(n => { const i = appData.packItems.find(i => i.name === n); return i && { daily: i.daily, qty: i.qty ?? null, always: !!i.always, kinds: appData.tripTypes.filter(t => t.itemIds.includes(i.id)).map(t => t.name).join() }; }, n);
    const on = sel => f(sel).evaluateAll(x => x.map(i => +i.checked).join('')), snap = () => p.evaluate(() => JSON.stringify([appData.packItems, appData.tripTypes, appData.events]));
    const mt = () => f('[data-many-field] :is(.cal-section-title,.field-label)').innerText();
    const row = n => p.evaluate(n => { const r = packRows(appData, appData.events[0], '2026-12-18').find(r => r.name === n); return r && `${r.got} of ${r.need}`; }, n);
    const ALL = 'Winter trip,Camping,Road trip,Snow trip';

    const LIST = '2026-12-18', entry = n => p.evaluate(n => packList(appData.events[0], '2026-12-18').items.find(x => x.name === n) || null, n), base0 = await snap();
    const onM = '[data-new-master]', name = async n => { await p.click('#quickAdd'); await wait(); await f('[data-field=name]').fill(n); };
    await p.evaluate(() => { tripScreen.setOpen = new Set(['pack-gear']); tripScreen.subOpen.add('pack-gear:top'); renderView(); }); await wait();
    await name('Rental car papers'); ok(await f(onM).isChecked() && await f(onM).isVisible() && !await f('[data-more]').evaluate(d => d.open), `${tag}: Add to master list shows without opening anything, on`);
    await p.screenshot({ path: `${shots}/${tag}-s92-on.png` }); await save();
    let i = await item('Rental car papers'); ok(i?.kinds === 'Road trip' && !(await entry('Rental car papers')).tripOnly, `${tag}: on, it goes on the master list as before`); await undo();
    // Off
    await name('Rental car papers'); await f('[data-more] summary').click(); await wait(400); await f(onM).uncheck();
    ok(await f('[data-new-kind],[data-new-always],[data-new-weather]').count() === 0 && await f('[data-who-person]').count() === 2 && await f('[data-many-field]').count() === 1, `${tag}: off hides Trip kinds and Weather, keeps Who and How many`);
    await f('.library-tab[data-mode=task]').click(); await f('.library-tab[data-mode=pack]').click(); ok(!await f(onM).isChecked(), `${tag}: switching tabs keeps it off`);
    await f('[data-who-person=p1]').click(); await f('[data-many-step="1"]').click(); await f(onM).scrollIntoViewIfNeeded(); await wait(); await p.screenshot({ path: `${shots}/${tag}-s92-off.png` }); await save();
    let e = await entry('Rental car papers'); ok(!await item('Rental car papers') && e.tripOnly && e.own.sectionId === 'pack-gear' && e.own.who.join() === 'p1' && e.own.qty === 2 && await row('Rental car papers') === '0 of 2', `${tag}: off, only this trip has it, with its section, person and number (${JSON.stringify(e.own)})`);
    ok((await p.locator('.undo-toast').innerText()).includes('on the Idaho list only'), `${tag}: the message says only`);
    await undo(); ok(await snap() === base0, `${tag}: one Undo takes it back`); await p.evaluate(() => redoChange()); await wait();
    await p.evaluate(() => adoptPackOrphansAll()); await p.evaluate(() => packChange('x', 't', '2026-12-18', () => {})); ok(!await item('Rental car papers') && (await entry('Rental car papers')).tripOnly, `${tag}: later changes and the tidy-up leave it off the master list`); await undo();
    ok(await p.evaluate(() => { const d = normalizeData(JSON.parse(JSON.stringify(appData))); validateData(d); return packList(d.events[0], '2026-12-18').items.some(x => x.tripOnly && x.own.qty === 2); }), `${tag}: a backup keeps it`);
    await name('Flashlight'); ok(await f(onM).isChecked(), `${tag}: the next time it is on again`); await p.goBack(); await wait();
    await name('tent'); ok(await f(onM).isHidden(), `${tag}: no switch for an item already on the master list`); await p.goBack(); await wait();
    // Its card, editing, Pack, print
    const open = async n => { await p.evaluate(n => { const x = packList(appData.events[0], '2026-12-18').items.find(x => x.name === n); tripScreen.orgMenu = `entry:${x.id}`; tripScreen.setOpen = new Set(['pack-gear']); tripScreen.subOpen.add('pack-gear:top'); renderView(); }, n); await wait(); };
    await open('Rental car papers'); const card = await p.locator('.org-item.open').innerText(); ok(card.includes('Only this trip') && card.includes('How many: 2') && card.includes('Elisabeth') && card.includes('Save to master list'), `${tag}: its card sits in Gear and says Only this trip`);
    await p.screenshot({ path: `${shots}/${tag}-s92-card.png` });
    await p.click('.org-item.open [data-org-act=org-edit]'); await wait(); ok(await q().getAttribute('aria-label') === 'Edit for this trip' && await f('[data-field=item-name]').inputValue() === 'Rental car papers' && await f('[data-weather]').count() === 0 && await mt() === 'How many for Elisabeth?' && await f('[data-field=trip-count]').inputValue() === '2', `${tag}: Edit opens all of it`);
    await f('[data-field=item-name]').fill('Car rental papers'); await f('[data-field=trip-count]').fill('3'); await f('[data-who-person=p1]').click(); await save(); e = await entry('Car rental papers');
    ok(e?.tripOnly && !e.own.who.length && await row('Car rental papers') === '0 of 3' && !await item('Car rental papers'), `${tag}: and saves for this trip only`);
    ok(await p.evaluate(() => JSON.stringify(printPackData(appData.events[0], '2026-12-18')).includes('Car rental papers × 3')), `${tag}: it prints`);
    // Added again with the switch on: the same line joins the master list, keeping what is packed
    await p.evaluate(() => { const x = packList(appData.events[0], '2026-12-18').items.find(x => x.tripOnly); tickPack('t', '2026-12-18', x.id, 'more', null, false); }); await wait();
    const n0 = await p.evaluate(() => packList(appData.events[0], '2026-12-18').items.length); await name('car rental papers'); await save();
    ok(await p.evaluate(() => packList(appData.events[0], '2026-12-18').items.length) === n0 && !(await p.evaluate(() => packList(appData.events[0], '2026-12-18').items.some(x => x.tripOnly))) && await row('car rental papers') === '1 of 3', `${tag}: added again with the switch on, it becomes a master item, not a second line`); await undo();
    await open('Car rental papers'); await p.click('.org-item.open [data-org-act=org-tomaster]'); await wait(); i = await item('Car rental papers'); e = await entry('Car rental papers');
    ok(i?.kinds === 'Road trip' && e.itemId && !e.tripOnly && !e.own, `${tag}: Save to master list moves it there, with this trip's kind`); await undo();
    await p.evaluate(() => { const x = packList(appData.events[0], '2026-12-18').items.find(x => x.tripOnly); packChange('y', 't', '2026-12-18', (d, ev, l) => addTypedToTrip(d, l, 'Parking pass', 'pack-gear', { ...packNewOptions(), toMaster: false })); commitChange('copy', d => { d.events.push(touch({ id: 't2', kind: 'trip', name: 'Again', date: '2027-02-05', endDate: '2027-02-06', repeat: 'none', done: {}, extraPrep: [], packing: {} })); const { event, list } = packListDraft(d, 't2', '2027-02-05'); applyTripFilters(d, event, '2027-02-05', list, { from: { eventId: 't', start: '2026-12-18' } }); }); });
    ok(await p.evaluate(() => packList(appData.events.find(e => e.id === 't2'), '2027-02-05').items.filter(x => x.tripOnly).length) === 2, `${tag}: Start from another trip brings every trip-only item`); await undo(); await undo();
    // Add an item on Organize
    await p.fill('[data-trip-addq]', 'Ferry tickets'); await p.keyboard.press('Enter'); await wait(200); ok(await f(onM).isChecked(), `${tag}: Add an item has the switch, on`); await f(onM).uncheck(); await wait(); await p.screenshot({ path: `${shots}/${tag}-s92-add.png` }); await save();
    e = await entry('Ferry tickets'); ok(e?.tripOnly && e.own.sectionId === 'pack-gear' && !await item('Ferry tickets'), `${tag}: and off keeps it on this trip only`);
    await p.evaluate(() => openPackItemDialog(null, null, renderView)); await wait(); ok(await f(onM).count() === 0, `${tag}: the master list's own Add items has no such switch`); await p.goBack(); await wait();
    ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
