/* Checks for O19 Trips page (js/trips.js): the Trips page (cards, past trips, Copy to a new trip), a trip's page
   (bags, folding sections, a tap packs or counts one, Undo), Trip settings tabs (Trip, Packing with search and folding,
   Before you leave switches, Notes), Add a trip opening Trip settings, Done, Back, Pack on Today, the app icon's
   ?view=trips shortcut, and Undo/Redo while a page is open. Both app files. Fixed clock (Wed 2026-12-16).
   Screenshots at 360px in /tmp/task-planner-shots. Run from the repo root: node tests/trips_check.js */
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
const LONG_TRIP = 'Family reunion at Aunt Margaret’s cabin on the far side of Lake Tahoe';
const LONG_ITEM = 'Waterproof hiking boots with the good insoles and spare laces';

// Seed: a family of three, a master list, a trip Fri-Sun (daily items), a later long-named trip, a past trip.
const seed = ([LONG_TRIP, LONG_ITEM]) => {
  commitChange('seed', d => {
    ensurePackSetup(d);
    d.people = [touch({ id: 'p1', name: 'Elisabeth' }), touch({ id: 'p2', name: 'Austin' }), touch({ id: 'p3', name: 'Robin', birthday: '2020-05-01' })];
    const sec = n => d.packSections.find(s => s.name === n)?.id || null;
    const add = (name, section, extra = {}) => { const it = touch({ id: 'i' + d.packItems.length, name, sectionId: sec(section), daily: guessDaily(name), who: [], ...extra }); d.packItems.push(it); return it.id; };
    const ids = [add('Socks', 'Clothes', { who: ['p1', 'p2', 'p3'] }), add('Pajamas', 'Clothes', { who: ['p1', 'p2', 'p3'] }), add(LONG_ITEM, 'Clothes', { who: ['p1'] }), add('Toothpaste', 'Toiletries'), add('Phone charger', 'Electronics'), add('Tent', 'Gear')];
    d.tripTypes.push(touch({ id: 'k1', name: 'Camping', itemIds: ids, learnedFrom: null, notes: [{ id: 'n1', text: 'We needed more covers', date: '2025-08-01', used: null }] }));
    d.events.push(touch({ id: 'tA', kind: 'trip', name: 'Idaho', date: '2026-12-18', endDate: '2026-12-20', repeat: 'none', done: {}, extraPrep: [],
      packing: { '2026-12-18': { typeId: 'k1', items: ids.map((id, i) => ({ id: 'e' + i, itemId: id, name: '', count: null, got: 0, gotBy: {} })), autoPack: false, daily: 3, dailyDays: 3 } } }));
    d.events.push(touch({ id: 'tB', kind: 'trip', name: LONG_TRIP, date: '2027-01-15', endDate: '2027-01-18', repeat: 'none', done: {}, extraPrep: [] }));
    d.events.push(touch({ id: 'tP', kind: 'trip', name: 'Yellowstone', date: '2026-08-01', endDate: '2026-08-04', repeat: 'none', done: {}, extraPrep: [],
      packing: { '2026-08-01': { typeId: 'k1', people: ['p1', 'p2'], daily: 4, dailyDays: 4, items: [{ id: 'x1', itemId: 'i0', name: '', count: null, got: 4, gotBy: { p1: 4, p2: 4 } }, { id: 'x2', itemId: 'i5', name: '', count: null, got: 1, gotBy: {} }], autoPack: true } } }));
  });
};

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const file of ['test.html', 'index.html']) {
    const tag = file.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
    const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${file}`);
    await p.evaluate(seed, [LONG_TRIP, LONG_ITEM]); await p.evaluate(() => renderView());
    const view = () => p.evaluate(() => [currentView, document.getElementById('view').dataset.view]);
    // The app's choice list (dropdown): open it, pick a line; it closes on a pick (or by Save)
    const choose = async (field, label) => { await p.click(`[data-field=${field}]`); await p.waitForTimeout(120); await p.locator('.choice-option', { hasText: label }).last().click(); await p.waitForTimeout(150); if (await p.locator('.form-dialog .choice-list').count()) { await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(150); } };

    const text = () => p.locator('#view').innerText();

    // Trips page from the suitcase
    await p.click('#packing'); await p.waitForTimeout(150);
    ok((await view())[0] === 'trips', `${tag}: the suitcase opens the Trips page`);
    ok(await p.locator('#bottomNav').isHidden(), `${tag}: no bottom nav on the Trips page`);
    const cards = await p.locator('.trip-card').allInnerTexts();
    ok(cards.length === 2 && cards[0].includes('Idaho') && cards[0].includes('leaves in 2 days') && cards[0].includes('Camping') && cards[1].includes(LONG_TRIP), `${tag}: coming trips as cards, soonest first (${cards.length})`);
    ok(await p.locator('.trip-card.day-4').count() === 2, `${tag}: the cards are in their first day's colour (both start on a Friday)`);
    ok((await text()).includes('Past trips') && !(await text()).includes('Yellowstone'), `${tag}: past trips start folded`);
    await p.click('.trip-past .pack-fold-toggle'); await p.waitForTimeout(100);
    ok((await text()).includes('Yellowstone') && await p.locator('[data-trip-copy]').count() === 1, `${tag}: past trips open, with Copy to a new trip`);
    await p.screenshot({ path: `${shots}/${tag}-o19-1-trips.png`, fullPage: true });

    // A trip's page
    await p.click('.trip-card >> nth=0'); await p.waitForTimeout(150);
    ok((await view())[0] === 'trip' && (await p.locator('.view-page-title').innerText()) === 'Idaho', `${tag}: a card opens the trip's page`);
    const t1 = await text();
    ok(!t1.includes('Prep') && !t1.includes('Before you leave') && !t1.includes('Trip kind') && !t1.includes('Notes'), `${tag}: no setup on the trip page`);
    ok(await p.locator('[data-trip-bag]').count() === 5, `${tag}: bags Everyone, three names, Shared`);
    const socks = p.locator('.trip-row', { hasText: 'Socks' });
    ok((await socks.innerText()).includes('0 of 9'), `${tag}: Everyone's socks: 3 days x 3 people`);
    await socks.click(); await p.waitForTimeout(100);
    ok((await p.locator('.trip-row', { hasText: 'Socks' }).innerText()).includes('1 of 9'), `${tag}: a tap counts one`);
    ok((await p.locator('.undo-toast').innerText()).includes('Socks · 1 of 9'), `${tag}: the toast says what changed`);
    await p.click('.undo-toast button'); await p.waitForTimeout(100);
    ok((await p.locator('.trip-row', { hasText: 'Socks' }).innerText()).includes('0 of 9'), `${tag}: Undo takes it back on the page`);
    // One section open at a time (her ask 12:19 PM): Clothes starts open; opening Tent's section closes it
    const openFor = async item => { if (await p.locator('.trip-row', { hasText: item }).count()) return; const sec = await p.evaluate(n => { const it = appData.packItems.find(i => i.name === n); return it && packSections(appData).find(s => s.id === it.sectionId)?.name || 'Other'; }, item); await p.locator('.pack-fold-toggle', { hasText: sec }).first().click(); await p.waitForTimeout(100); };
    ok(await p.locator('.trip-rows').count() === 1, `${tag}: only one section is open to start`);
    await openFor('Tent');
    ok(await p.locator('.trip-rows').count() === 1 && await p.locator('.trip-row', { hasText: 'Socks' }).count() === 0, `${tag}: opening another section closes Clothes`);
    await p.locator('.trip-row', { hasText: 'Tent' }).click(); await p.waitForTimeout(100);
    ok(await p.locator('.trip-row.done', { hasText: 'Tent' }).count() === 1, `${tag}: a tap packs a single item`);
    await p.locator('.trip-row', { hasText: 'Tent' }).click(); await p.waitForTimeout(100);
    ok(await p.locator('.trip-row.done', { hasText: 'Tent' }).count() === 0, `${tag}: a second tap unpacks it`);
    await openFor('Socks');
    // Press and hold packs all of an item (her ask 12:19 PM), with a closable tip
    ok(await p.locator('[data-longpress-tip] .tip-x').count() === 1, `${tag}: a closable tip says press and hold packs all`);
    { const b = await p.locator('.trip-row', { hasText: 'Socks' }).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up(); await p.waitForTimeout(150); }
    ok((await p.locator('.trip-row', { hasText: 'Socks' }).innerText()).includes('9 of 9') && (await p.locator('.undo-toast').innerText()).includes('all 9 packed'), `${tag}: holding Socks packs all 9 at once (the release adds nothing)`);
    { const b = await p.locator('.trip-row', { hasText: 'Socks' }).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up(); await p.waitForTimeout(150); }
    ok((await p.locator('.trip-row', { hasText: 'Socks' }).innerText()).includes('0 of 9'), `${tag}: holding a full one empties it`);
    await p.click('#undo'); await p.click('#undo'); await p.waitForTimeout(100);
    await p.click('[data-longpress-tip] .tip-x'); await p.waitForTimeout(80);
    ok(await p.locator('[data-longpress-tip].tip-closed').count() === 1, `${tag}: the tip closes`);
    await p.evaluate(() => renderView()); ok(await p.locator('[data-longpress-tip].tip-closed').count() === 1, `${tag}: and stays closed`);
    await p.click('[data-trip-bag=p3]'); await p.waitForTimeout(100);
    ok((await text()).includes('Robin’s bag: 0 of') && !(await text()).includes('Tent') && (await p.locator('.trip-row', { hasText: 'Socks' }).innerText()).includes('0 of 3'), `${tag}: Robin's bag shows only Robin's things`);
    await p.click('[data-trip-bag=all]'); await p.waitForTimeout(100);
    await p.click('[data-trip-fold] >> nth=1'); await p.waitForTimeout(100);
    ok(await p.locator('.trip-row', { hasText: 'Socks' }).count() === 0 && (await text()).includes('Clothes'), `${tag}: a section folds`);
    await p.screenshot({ path: `${shots}/${tag}-o19-2-trip-folded.png`, fullPage: true });
    await p.click('[data-trip-fold] >> nth=1'); await p.waitForTimeout(100);
    ok(await p.locator('.trip-row', { hasText: 'Socks' }).count() === 1, `${tag}: and opens again`);
    await p.locator('.trip-row', { hasText: 'Pajamas' }).click(); await p.waitForTimeout(80);
    await p.screenshot({ path: `${shots}/${tag}-o19-2-trip.png`, fullPage: true });

    // Quick add from a trip's page opens on Packing list for that trip (her ask 2026-12-21 7:55 AM)
    await p.click('#quickAdd'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog .library-tab[data-mode=pack][aria-selected=true]').count() === 1 && (await p.locator('.form-dialog').innerText()).includes('Idaho'), `${tag}: Quick add on a trip page opens on Packing list for it`);
    await p.fill('.form-dialog [data-field=name]', 'Snow boots'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(200);
    ok(await p.locator('.trip-row', { hasText: 'Snow boots' }).count() === 1, `${tag}: the item shows on the trip page at once`);
    await p.click('#undo'); await p.waitForTimeout(100);
    // Trip settings from the gear: tabs
    await p.click('[data-trip-action=settings]'); await p.waitForTimeout(150);
    ok((await view())[0] === 'tripSettings' && await p.locator('[data-trip-tab]').count() === 4, `${tag}: the gear opens Trip settings with 4 tabs`);
    const tabsFit = await p.evaluate(() => { const r = document.querySelector('.trip-tabs').getBoundingClientRect(); return [...document.querySelectorAll('.trip-tabs .library-tab')].every(b => b.getBoundingClientRect().right <= r.right + 1); });
    ok(tabsFit, `${tag}: the four tabs fit at 360px`);
    ok((await text()).includes('Name, dates and repeat') && (await text()).includes('Who’s going') && (await text()).includes('Trip kind'), `${tag}: the Trip tab`);
    await p.screenshot({ path: `${shots}/${tag}-o19-3-settings-trip.png`, fullPage: true });
    await p.click('[data-trip-tab=packing]'); await p.waitForTimeout(100);
    ok(await p.locator('.trip-set-item').count() === 0 && await p.locator('.pack-fold').count() >= 4, `${tag}: the Packing tab's sections start folded`);
    await p.fill('[data-trip-search]', 'sock'); await p.waitForTimeout(100);
    ok(await p.locator('.trip-set-item').count() === 1 && await p.evaluate(() => document.activeElement?.matches('[data-trip-search]')), `${tag}: search finds Socks and keeps the box focused`);
    await p.click('[data-trip-action=clear-search]'); await p.waitForTimeout(100);
    await p.click('[data-trip-setfold] >> nth=1'); await p.waitForTimeout(100);
    ok(await p.locator('.trip-set-item').count() === 3, `${tag}: Clothes opens with its 3 items`);
    await p.screenshot({ path: `${shots}/${tag}-o19-4-settings-packing.png`, fullPage: true });
    const onTrip = () => p.evaluate(() => packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.length);
    await p.click(`[aria-label="On this trip: Pajamas"]`); await p.waitForTimeout(100);
    ok(await onTrip() === 5 && !(await p.isChecked(`[aria-label="On this trip: Pajamas"]`)) && await p.locator('.trip-set-item').count() === 3, `${tag}: unticking takes an item off this trip; it stays listed`);
    await p.click('#undo'); await p.waitForTimeout(100);
    ok(await onTrip() === 6 && await p.isChecked(`[aria-label="On this trip: Pajamas"]`), `${tag}: Undo puts it back (page redraws)`);
    // Add all / Take all off per section, and a master item not on the trip yet
    await p.evaluate(() => commitChange('more', d => { d.packItems.push(touch({ id: 'iX', name: 'Rain jacket', sectionId: d.packSections.find(s => s.name === 'Clothes').id, daily: false, who: [] })); }));
    const secState = () => p.getAttribute('[data-trip-secall] >> nth=0', 'data-state');
    ok(!(await p.isChecked(`[aria-label="On this trip: Rain jacket"]`)) && (await text()).includes('3 of 4 on this trip') && await secState() === 'mixed' && !(await text()).includes('Add all'), `${tag}: a master item not on the trip shows off; the heading counts; its switch shows the middle dot (no Add all)`);
    ok(await p.locator('.pack-fold-head [data-trip-secname]').count() >= 1, `${tag}: an open section has a rename pencil by its switch`);
    await p.screenshot({ path: `${shots}/${tag}-o19-4b-settings-packing-ticks.png`, fullPage: true });
    await p.click(`[aria-label="On this trip: Rain jacket"]`); await p.waitForTimeout(100);
    ok(await onTrip() === 7 && await secState() === 'on', `${tag}: switching on a master item puts it on this trip; section switch on`);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 3 && await secState() === 'off', `${tag}: the section switch takes them all off in one step`);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 7, `${tag}: and puts them all on`);
    await p.click(`[aria-label="On this trip: Rain jacket"]`); await p.waitForTimeout(100);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 7, `${tag}: from the mix, the switch turns all on`);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 6 && !(await p.isChecked(`[aria-label="On this trip: Rain jacket"]`)), `${tag}: off, then back to the mix it had (Rain jacket off again)`);
    await p.click('#undo'); await p.waitForTimeout(100);
    ok(await onTrip() === 3, `${tag}: each switch tap is one Undo step`);
    await p.click('#redo'); await p.waitForTimeout(100);
    await p.fill('[data-trip-search]', 'rain'); await p.waitForTimeout(100);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 7, `${tag}: the switch while searching turns on only the matches`);
    await p.click('#undo'); await p.click('[data-trip-action=clear-search]'); await p.waitForTimeout(100);
    if (!(await p.locator('[data-trip-entry]').count())) { await p.click('[data-trip-setfold] >> nth=1'); await p.waitForTimeout(100); }
    await p.click('[data-trip-entry] >> nth=0'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').count() === 1, `${tag}: an item's name opens its window`);
    // Her ask 2026-12-21 8:48 AM: Who is it for in two columns, Adults and Kids
    ok(await p.locator('.pack-who-col').count() === 2 && (await p.locator('.pack-who-col >> nth=0').innerText()).startsWith('Adults') && (await p.locator('.pack-who-col >> nth=1').innerText()).includes('Robin'), `${tag}: Who is it for has Adults and Kids columns`);
    await p.screenshot({ path: `${shots}/${tag}-o19-9-item-window.png` });
    await p.goBack(); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').count() === 0 && (await view())[0] === 'tripSettings', `${tag}: Back closes the window, stays on Trip settings`);
    // Her ask 2026-12-21 9:09 AM: no pencils; tap a name; a changed item gets the master list button
    ok(await p.locator('.trip-set-items .iconbtn:has(path[d^="M4 20h16"])').count() === 0, `${tag}: no pencils on the Packing tab`);
    const firstOn = p.locator('[data-trip-entry] >> nth=0'), onName = (await firstOn.locator('span').first().innerText()).trim();
    await firstOn.click(); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit for this trip' && await p.locator('[data-field=to-master]').count() === 0, `${tag}: tapping ${onName} opens Edit for this trip, with no Update master list box`);
    await p.fill('.form-dialog [data-field=item-name]', onName + ' (warm)'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(200);
    ok(await p.locator('[data-trip-item-master]').count() === 1 && !(await p.evaluate(n => appData.packItems.some(i => i.name === n), onName + ' (warm)')), `${tag}: a trip-only change; the row gets the master list button`);
    await p.screenshot({ path: `${shots}/${tag}-o19-10-packing-master-btn.png` });
    await p.click('[data-trip-item-master]'); await p.waitForTimeout(150);
    ok(await p.evaluate(n => appData.packItems.some(i => i.name === n) && !appData.events.find(e => e.id === 'tA').packing && true || appData.packItems.some(i => i.name === n), onName + ' (warm)') && await p.locator('[data-trip-item-master]').count() === 0 && (await text()).includes('saved to your master list'), `${tag}: the button saves it to the master list and goes away`);
    await p.click('#undo'); await p.waitForTimeout(150);
    ok(await p.evaluate(n => appData.packItems.some(i => i.name === n), onName) && await p.locator('[data-trip-item-master]').count() === 1, `${tag}: Undo takes the master change back`);
    await p.click('#undo'); await p.waitForTimeout(150);
    const offName = p.locator('[data-trip-master-item] >> nth=0');
    if (await offName.count()) {
      const offId = await offName.getAttribute('data-trip-master-item');
      await offName.click(); await p.waitForTimeout(150); ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit item', `${tag}: tapping an item that's off opens it on the master list`);
      // Her yes 2026-12-21 12:17 PM: 'Not on <trip>' and an On this trip switch, which also switches on the trip's kind
      ok((await p.locator('.form-dialog .pack-from-trip').innerText()).includes('Not on Idaho') && !(await p.isChecked('.form-dialog [data-field=on-this-trip]')), `${tag}: the window says Not on Idaho, with an On this trip switch (off)`);
      await p.screenshot({ path: `${shots}/${tag}-o19-14-not-on-trip.png` });
      await p.click('.form-dialog [data-field=on-this-trip]'); await p.waitForTimeout(100);
      ok(await p.isChecked('.form-dialog [data-kind=k1]'), `${tag}: switching it on turns on Camping (this trip's kind) too`);
      await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
      ok(await p.evaluate(id => packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.some(x => x.itemId === id) && appData.tripTypes.find(t => t.id === 'k1').itemIds.includes(id), offId) && await p.isChecked(`[data-trip-has="${offId}"]`), `${tag}: saved: it's on the trip and on the Camping list`);
      await p.click('#undo'); await p.waitForTimeout(150);
      ok(await p.evaluate(id => !packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.some(x => x.itemId === id), offId), `${tag}: one Undo takes both back`);
    }
    await p.click('[data-trip-tab=before]'); await p.waitForTimeout(100);
    const sw = await p.locator('[data-trip-prep-on]').count();
    ok(sw > 0 && await p.locator('.done-check').count() === 0, `${tag}: Before you leave has switches, no tick boxes (${sw})`);
    const first = p.locator('[data-trip-prep-on] >> nth=0'), id = await first.getAttribute('data-trip-prep-on');
    await first.click(); await p.waitForTimeout(100);
    ok(await p.evaluate(id => eventPrepAll(appData, appData.events.find(e => e.id === 'tA')).find(x => x.prep.id === id).hidden, id), `${tag}: a switch takes a job off the to-do list for this trip`);
    // The master list button (her ask 2026-12-21 7:57 AM): shows on the flipped switch; a tap saves it to Before each trip
    ok(await p.locator('[data-trip-prep-master]').count() === 1 && (await text()).includes('Tap the master list button'), `${tag}: a flipped switch gets the master list button`);
    await p.screenshot({ path: `${shots}/${tag}-o19-5b-before-master.png`, fullPage: true });
    await p.click('[data-trip-prep-master]'); await p.waitForTimeout(100);
    const m = await p.evaluate(id => { const ev = appData.events.find(e => e.id === 'tA'), other = appData.events.find(e => e.id === 'tB'); return { off: !!prepListFor(appData, 'trip').prep.find(x => x.id === id).off, here: eventPrepAll(appData, ev).find(x => x.prep.id === id).hidden, over: !!ev.prepOver?.[id], other: eventPrepAll(appData, other).find(x => x.prep.id === id).hidden, line: prepLineText(prepListFor(appData, 'trip').prep.find(x => x.id === id)) }; }, id);
    const mc = await p.locator('[data-trip-prep-master]').count(), mt = (await text()).includes('is now turned off in your master list');
    ok(m.off && m.here && !m.over && m.other && /off\sfor\snew\strips/.test(m.line) && mc === 0 && mt, `${tag}: saved off in the master list; other trips start off (${JSON.stringify(m)} ${mc} ${mt})`);
    await p.locator(`[data-trip-prep-on="${id}"]`).click(); await p.waitForTimeout(100);
    const m2 = await p.evaluate(id => { const ev = appData.events.find(e => e.id === 'tA'); return [eventPrepAll(appData, ev).find(x => x.prep.id === id).hidden, ev.prepOver?.[id]?.hidden]; }, id);
    ok(m2[0] === false && m2[1] === false && await p.locator('[data-trip-prep-master]').count() === 1, `${tag}: switching it back on for this trip only keeps the master off, with the button again`);
    await p.click('#undo'); await p.click('#undo'); await p.click('#undo'); await p.waitForTimeout(100);
    ok(await p.evaluate(id => !prepListFor(appData, 'trip').prep.find(x => x.id === id).off && !eventPrepAll(appData, appData.events.find(e => e.id === 'tA')).find(x => x.prep.id === id).hidden, id), `${tag}: Undo puts it all back`);
    // v111 (her yes 9:22 AM): a job changed for this trip gets the master list button; the window has no Update master list box
    {
      if (await p.locator('[data-trip-prep]').count() < 2) { await p.click('.pack-fold-toggle[data-trip-beforefold=week]'); await p.waitForTimeout(100); }
      ok(await p.locator('.trip-set-items').count() === 1, `${tag}: Before you leave shows one group open at a time`);
      const job = p.locator('[data-trip-prep] >> nth=1'), jid = await job.getAttribute('data-trip-prep');
      await job.click(); await p.waitForTimeout(150);
      ok(await p.locator('[data-prep=to-master]').count() === 0, `${tag}: the job window has no Update master list box`);
      await p.fill('.form-dialog [data-prep=minutes]', '42'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(200);
      ok(await p.locator(`[data-trip-prep-master="${jid}"]`).count() === 1 && await p.evaluate(id => prepListFor(appData, 'trip').prep.find(x => x.id === id).minutes !== 42, jid), `${tag}: a trip-only change shows the master list button on its row`);
      await p.click(`[data-trip-prep-master="${jid}"]`); await p.waitForTimeout(150);
      ok(await p.evaluate(id => prepListFor(appData, 'trip').prep.find(x => x.id === id).minutes === 42 && !appData.events.find(e => e.id === 'tA').prepOver?.[id]?.minutes, jid) && await p.locator(`[data-trip-prep-master="${jid}"]`).count() === 0 && (await text()).includes('is now saved to your master list'), `${tag}: the button saves the job to Before each trip`);
      await p.click('#undo'); await p.waitForTimeout(100); await p.click('#undo'); await p.waitForTimeout(150);
      ok(await p.evaluate(id => prepListFor(appData, 'trip').prep.find(x => x.id === id).minutes !== 42, jid), `${tag}: Undo takes it back`);
      // A job added just for this trip
      await p.click('[data-trip-action=add-prep]'); await p.waitForTimeout(150);
      await p.fill('.form-dialog [data-prep=name]', 'Charge the camera'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(200);
      const ex = p.locator('.trip-prep', { hasText: 'Charge the camera' }).locator('[data-trip-prep-master]');
      ok(await ex.count() === 1, `${tag}: a job added for this trip has the button`);
      await ex.click(); await p.waitForTimeout(150);
      ok(await p.evaluate(() => prepListFor(appData, 'trip').prep.some(x => x.name === 'Charge the camera') && !(appData.events.find(e => e.id === 'tA').extraPrep || []).some(x => x.name === 'Charge the camera')) && await p.locator('.trip-prep', { hasText: 'Charge the camera' }).count() === 1, `${tag}: it joins Before each trip and stays on this trip once`);
      await p.click('#undo'); await p.waitForTimeout(100); await p.click('#undo'); await p.waitForTimeout(150);
    }
    await p.click('[data-trip-beforefold] >> nth=0'); await p.waitForTimeout(100);
    await p.screenshot({ path: `${shots}/${tag}-o19-5-settings-before.png`, fullPage: true });
    await p.click('#quickAdd'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog .library-tab[data-mode=pack][aria-selected=true]').count() === 1, `${tag}: Quick add in Trip settings opens on Packing list too`);
    await p.goBack(); await p.waitForTimeout(150);
    await p.click('[data-trip-tab=notes]'); await p.waitForTimeout(100);
    ok((await text()).includes('We needed more covers'), `${tag}: Notes shows the kind's notes`);
    // Back from settings returns to the trip page; Back again to Trips
    await p.goBack(); await p.waitForTimeout(150);
    ok((await view())[0] === 'trip', `${tag}: Back from Trip settings returns to the trip page`);
    await p.goBack(); await p.waitForTimeout(150);
    ok((await view())[0] === 'trips', `${tag}: Back again returns to Trips`);
    // Done goes back to the trip page when it came from there
    await p.click('.trip-card >> nth=0'); await p.click('[data-trip-action=settings]'); await p.click('[data-trip-action=done]'); await p.waitForTimeout(150);
    ok((await view())[0] === 'trip', `${tag}: Done goes to the packing list`);
    await p.goBack(); await p.waitForTimeout(150);
    ok((await view())[0] === 'trips', `${tag}: and Back from there goes to Trips (no extra step)`);

    // Long name, empty list
    await p.click('.trip-card >> nth=1'); await p.waitForTimeout(150);
    ok((await text()).includes('Nothing to pack yet') && await p.locator('[data-trip-action=setup-packing]').count() === 1, `${tag}: an empty list offers Set up the packing list`);
    const wrap = await p.evaluate(() => document.documentElement.scrollWidth <= 360);
    ok(wrap, `${tag}: a long trip name wraps (no sideways scroll)`);
    await p.screenshot({ path: `${shots}/${tag}-o19-6-long.png`, fullPage: true });
    await p.goBack(); await p.waitForTimeout(150);

    // Past trip: Add a note; Copy to a new trip
    await p.click('.trip-past .pack-fold-toggle').catch(() => {});
    if (!(await text()).includes('Yellowstone')) { await p.click('.trip-past .pack-fold-toggle'); }
    await p.waitForTimeout(100);
    await p.click('.trip-past-name'); await p.waitForTimeout(150);
    ok(await p.locator('[data-trip-action=note]').count() === 1 && (await text()).includes('back home'), `${tag}: a past trip's page offers Add a note for next time`);
    await p.screenshot({ path: `${shots}/${tag}-o19-7-past.png`, fullPage: true });
    await p.goBack(); await p.waitForTimeout(150);
    const before = await p.evaluate(() => appData.events.length);
    await p.click('[data-trip-copy]'); await p.waitForTimeout(200);
    const nameBox = p.locator('.form-dialog [data-field=name]');
    ok((await nameBox.inputValue()) === 'Yellowstone', `${tag}: Copy opens a new trip with the same name`);
    await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(500);
    if (await p.locator('.form-dialog').count()) { await p.click('.form-dialog [data-dialog-act=cancel]').catch(() => {}); await p.waitForTimeout(300); }
    const copy = await p.evaluate(() => { const e = appData.events.at(-1), l = e.packing?.[e.date]; return { n: appData.events.length, name: e.name, days: tripDays(e), type: l?.typeId, items: l?.items.length, got: l?.items.reduce((s, x) => s + x.got + Object.values(x.gotBy || {}).reduce((a, b) => a + b, 0), 0), people: l?.people }; });
    ok(copy.n === before + 1 && copy.name === 'Yellowstone' && copy.days === 4 && copy.type === 'k1' && copy.items === 2 && copy.got === 0 && String(copy.people) === 'p1,p2', `${tag}: the copy has the kind, list (nothing packed), people and length (${JSON.stringify(copy)})`);
    ok((await view())[0] === 'tripSettings', `${tag}: and Trip settings opens for it`);
    if (await p.locator('.app-message-overlay').count()) { console.log('MSG', await p.locator('.app-message-overlay').innerText()); }

    // Her ask 2026-12-21 11:54 AM: copy any trip (a coming one too) from its Trip tab
    {
      await p.evaluate(() => { commitChange('pack some', d => { const l = packListDraft(d, 'tA', '2026-12-18').list; l.items.forEach(x => { x.got = 1; }); l.weather = 'warm'; }); openTripSettings('tA', '2026-12-18', 'trip'); }); await p.waitForTimeout(150);
      const n0 = await p.evaluate(() => appData.events.length), src = await p.evaluate(() => ({ items: packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.length, type: packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').typeId }));
      ok(await p.locator('.trip-copy-any').count() === 1, `${tag}: a coming trip's Trip tab has Copy to a new trip`);
      await p.click('.trip-copy-any'); await p.waitForTimeout(200);
      ok((await p.locator('.form-dialog [data-field=name]').inputValue()) === 'Idaho', `${tag}: it asks for the new trip's dates, name filled in`);
      await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(500);
      if (await p.locator('.form-dialog').count()) { await p.click('.form-dialog [data-dialog-act=cancel]').catch(() => {}); await p.waitForTimeout(300); }
      const c = await p.evaluate(() => { const e = appData.events.at(-1), l = e.packing?.[e.date]; return { n: appData.events.length, id: e.id, items: l?.items.length, type: l?.typeId, got: l?.items.reduce((s, x) => s + (x.got || 0) + Object.values(x.gotBy || {}).reduce((a, b) => a + b, 0), 0), weather: l?.weather }; });
      ok(c.n === n0 + 1 && c.id !== 'tA' && c.items === src.items && c.type === src.type && c.got === 0 && c.weather === 'warm' && (await view())[0] === 'tripSettings', `${tag}: the copy has the same list (nothing packed), kind and weather pick, and opens its Trip settings (${JSON.stringify(c)})`);
      for (let i = 0; i < 3; i++) { await p.click('#undo'); await p.waitForTimeout(60); }
    }

    // Add a trip opens Trip settings; Done goes to its page
    await p.evaluate(() => showView('trips'));
    await p.click('[data-trip-action=add]'); await p.waitForTimeout(200);
    await p.fill('.form-dialog [data-field=name]', 'Grandma’s'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(500);
    if (await p.locator('.form-dialog').count()) { await p.click('.form-dialog [data-dialog-act=cancel]').catch(() => {}); await p.waitForTimeout(300); }
    ok((await view())[0] === 'tripSettings' && (await text()).includes('Grandma’s'), `${tag}: Add a trip opens its Trip settings`);
    await p.click('[data-trip-action=done]'); await p.waitForTimeout(150);
    ok((await view())[0] === 'trip' && (await p.locator('.view-page-title').innerText()) === 'Grandma’s', `${tag}: Done goes to its page`);
    await p.goBack(); await p.waitForTimeout(150);
    ok((await view())[0] === 'trips', `${tag}: Back goes to Trips`);

    // Her ask 2026-12-21 11:50 AM: Trip kind is a dropdown; Edit <kind> renames it
    {
      await p.evaluate(() => openTripSettings('tA', '2026-12-18', 'trip')); await p.waitForTimeout(150);
      ok(await p.locator('[data-trip-kind]').count() === 0 && (await p.locator('[data-field=trip-kind]').innerText()).includes('Camping'), `${tag}: Trip kind is a dropdown showing Camping`);
      await p.click('[data-field=trip-kind]'); await p.waitForTimeout(120);
      const opts = await p.locator('.choice-option').allInnerTexts();
      ok(opts[0] === 'No kind' && opts.includes('Camping') && !opts.some(o => o.includes('New kind')) && await p.locator('.form-dialog .group-pick-add[aria-label="New trip kind"]').count() === 1, `${tag}: the list has No kind and the kinds, and a + at the top right (${opts.join(' / ')})`);
      await p.screenshot({ path: `${shots}/${tag}-o19-15-kind-list.png` });
      await p.goBack(); await p.waitForTimeout(150);
      await p.screenshot({ path: `${shots}/${tag}-o19-13-kind-dropdown.png`, fullPage: true });
      ok(await p.locator('.cal-section-head [data-trip-action=edit-kind]').count() === 1 && !(await text()).includes('Edit Camping'), `${tag}: a pencil on the Trip kind heading line, no worded Edit row`);
      await p.click('[data-trip-action=edit-kind]'); await p.waitForTimeout(150);
      ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit trip kind', `${tag}: Edit Camping opens Edit trip kind`);
      await p.fill('.form-dialog [data-field=name]', 'Tent camping'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
      ok((await p.locator('[data-field=trip-kind]').innerText()).includes('Tent camping'), `${tag}: renamed; the page shows it`);
      await p.click('#undo'); await p.waitForTimeout(100);
      await p.click('[data-field=trip-kind]'); await p.waitForTimeout(120); await p.click('.group-pick-add'); await p.waitForTimeout(150);
      ok(await p.locator('.form-dialog >> nth=-1').getAttribute('aria-label') === 'New trip kind', `${tag}: the + opens New trip kind`);
      await p.fill('.form-dialog >> nth=-1 >> [data-field=name]', 'Beach'); await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=save]'); await p.waitForTimeout(250);
      ok(await p.locator('.form-dialog').count() === 0 && (await p.locator('[data-field=trip-kind]').innerText()).includes('Beach'), `${tag}: saving picks Beach for this trip and closes the list`);
      await p.click('#undo'); await p.waitForTimeout(80); await p.click('#undo'); await p.waitForTimeout(120);
    }
    // Weather (her go 2026-12-21 9:57 AM): items for cold / warm weather; a trip guesses from its dates
    {
      await p.evaluate(() => { commitChange('weather items', d => { d.packItems.push(touch({ id: 'iW', name: 'Swimsuit', sectionId: null, daily: false, who: [], weather: 'warm' }), touch({ id: 'iC', name: 'Snow pants', sectionId: null, daily: false, who: [], weather: 'cold' })); const k = d.tripTypes.find(t => t.id === 'k1'); k.itemIds = [...k.itemIds, 'iW', 'iC']; touch(k); }); openTripSettings('tA', '2026-12-18', 'trip'); }); await p.waitForTimeout(150);
      const has = id => p.evaluate(id => packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.some(x => x.itemId === id), id);
      ok(await p.locator('[data-trip-weather=cold][aria-pressed=true]').count() === 1 && (await text()).includes('Guessed from the dates'), `${tag}: a December trip guesses Cold`);
      ok(await p.evaluate(() => [weatherGuess('2026-07-04'), weatherGuess('2026-04-10'), weatherGuess('2026-10-31'), weatherGuess('2026-03-31'), weatherGuess('2026-11-01')].join()) === 'warm,both,both,cold,cold', `${tag}: cutoffs Nov-Mar cold, May-Sep warm, Apr/Oct both`);
      await p.click('[data-trip-weather=warm]'); await p.waitForTimeout(150);
      ok(await has('iW') && !(await has('iC')) && (await text()).includes('Your pick'), `${tag}: Warm brings the kind's warm item (Swimsuit), not the cold one`);
      await p.click('[data-trip-weather=cold]'); await p.waitForTimeout(150);
      ok(!(await has('iW')) && await has('iC') && await p.evaluate(() => !packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').weather), `${tag}: back to Cold takes the swimsuit off and brings snow pants (matches the guess, so no pick kept)`);
      await p.screenshot({ path: `${shots}/${tag}-o19-12-weather.png`, fullPage: true });
      await p.evaluate(() => { const ev = appData.events.find(e => e.id === 'tA'); commitChange('fresh', d => { const l = packListDraft(d, 'tA', '2026-12-18').list; l.items = []; l.typeId = null; }); }); await p.waitForTimeout(50);
      await choose('trip-kind', 'Camping');
      ok(await has('iC') && !(await has('iW')), `${tag}: picking the kind on a cold trip leaves the swimsuit off`);
      await p.evaluate(() => openPackItemDialog(appData.packItems.find(i => i.id === 'iW'), null)); await p.waitForTimeout(150);
      ok(await p.locator('.form-dialog [data-weather=warm][aria-pressed=true]').count() === 1 && await p.locator('.form-dialog [data-weather]').count() === 3, `${tag}: the item window has Any / Cold / Warm weather`);
      await p.click('.form-dialog [data-weather=""]'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
      ok(await p.evaluate(() => !appData.packItems.find(i => i.id === 'iW').weather), `${tag}: Any weather clears the tag`);
      for (let i = 0; i < 6; i++) { await p.click('#undo'); await p.waitForTimeout(40); }
    }
    // Her ask 2026-12-21: on the Trips pages the suitcase is a house that goes back to the screen she left
    await p.evaluate(() => showView('week')); await p.waitForTimeout(100);
    ok(await p.getAttribute('#packing', 'aria-label') === 'Trips', `${tag}: suitcase on This Week`);
    await p.click('#packing'); await p.waitForTimeout(150);
    await p.screenshot({ path: `${shots}/${tag}-o19-8-house.png`, clip: { x: 0, y: 0, width: 360, height: 200 } });
    ok(await p.getAttribute('#packing', 'aria-label') === 'Back to tasks', `${tag}: it reads Back to tasks on the Trips page`);
    await p.click('.trip-card >> nth=0'); await p.waitForTimeout(150);
    await p.click('[data-trip-action=settings]').catch(() => {}); await p.waitForTimeout(150);
    const deep = (await view())[0];
    await p.click('#packing'); await p.waitForTimeout(250);
    ok((await view())[0] === 'week' && await p.getAttribute('#packing', 'aria-label') === 'Trips', `${tag}: the house goes straight back to This Week from ${deep}, suitcase back`);
    ok(await p.evaluate(() => history.state?.taskPlannerView === 'week' && !history.state?.pageDepth), `${tag}: it went back through history (the trip pages are behind her, not stacked on top)`);
    await p.evaluate(() => showView('trips')); await p.waitForTimeout(100);
    await p.click('#settings'); await p.waitForTimeout(100); await p.click('#packing'); await p.waitForTimeout(250);
    ok(!['trips','trip','tripSettings'].includes((await view())[0]) && !(await p.evaluate(() => settingsOpen())), `${tag}: house works with Settings open (${(await view())[0]})`);

    // Her ask 2026-12-21 9:29 AM: filter the master packing list by trip kind
    {
      await p.evaluate(() => { showView('today'); openMasterPackList(); }); await p.waitForTimeout(150);
      const all = await p.evaluate(() => appData.packItems.length), k = await p.evaluate(() => { const t = appData.tripTypes[0]; return { id: t.id, name: t.name, n: t.itemIds.filter(id => appData.packItems.some(i => i.id === id)).length }; });
      ok((await p.locator('[data-field=kind-filter]').innerText()).includes('All items'), `${tag}: master list shows All items to start (a dropdown)`);
      await choose('kind-filter', k.name);
      const shown = await p.locator('.form-dialog .pack-fold-items .prep-line').count();
      ok(shown === k.n && shown < all && (await p.locator('[data-field=kind-filter]').innerText()).includes(k.name), `${tag}: ${k.name} shows only its ${k.n} items, sections open (${shown} of ${all})`);
      await p.screenshot({ path: `${shots}/${tag}-o19-11-master-kind-filter.png` });
      await p.click('.form-dialog .cal-head-add >> nth=0'); await p.waitForTimeout(150);
      await p.fill('.form-dialog [data-field=names]', 'Camp stove'); await p.click('.form-dialog[aria-label="Add items"] [data-dialog-act=save]'); await p.waitForTimeout(200);
      ok(await p.evaluate(id => { const it = appData.packItems.find(i => i.name === 'Camp stove'); return !!it && appData.tripTypes.find(t => t.id === id).itemIds.includes(it.id); }, k.id), `${tag}: an item added while filtered joins that kind`);
      // A pasted list for the kind (her camping sheet): items already on the master list join the kind too, coming
      // trips of that kind get them, '## Notes' lines become the kind's notes, all one Undo step.
      {
        const prep = await p.evaluate(id => {
          const other = appData.packItems.find(i => !appData.tripTypes.find(t => t.id === id).itemIds.includes(i.id));
          const trips = appData.events.filter(e => e.kind === 'trip' && Object.values(e.packing || {}).some(l => l.typeId === id)).map(e => e.id);
          return { other: other?.name || null, trips, notes: (appData.tripTypes.find(t => t.id === id).notes || []).length, items: appData.packItems.length };
        }, k.id);
        ok(await p.locator('.form-dialog .add-part[data-action=add-item]').innerText() === `Add or paste items for ${k.name}`, `${tag}: a filtered master list offers Add or paste items for ${k.name} (works with no items on the kind yet)`);
        await p.click('.form-dialog .add-part[data-action=add-item]'); await p.waitForTimeout(150);
        await p.fill('.form-dialog [data-field=names]', `## Camp kitchen\nGriddle\n${prep.other || 'Lantern'}\n## Notes for next time\nBring comfortable shoes for the kids\nUsed four bags of ice`);
        await p.click('.form-dialog[aria-label="Add items"] [data-dialog-act=save]'); await p.waitForTimeout(250);
        const r = await p.evaluate(([id, other]) => {
          const t = appData.tripTypes.find(x => x.id === id), ids = ['Griddle', other].map(n => appData.packItems.find(i => i.name === n)?.id);
          const today = todayString(), trips = appData.events.filter(e => e.kind === 'trip').flatMap(e => Object.entries(e.packing || {}).filter(([s, l]) => l.typeId === id && addDays(s, Math.max(1, tripDays(e)) - 1) >= today).map(([, l]) => l));
          return { kind: ids.every(x => t.itemIds.includes(x)), trips: trips.length, onTrips: trips.every(l => ids.every(x => l.items.some(y => y.itemId === x))), notes: (t.notes || []).map(n => n.text), sec: appData.packSections.some(s => s.name === 'Camp kitchen'), toast: document.querySelector('.undo-toast, .toast')?.textContent || '' };
        }, [k.id, prep.other || 'Lantern']);
        ok(r.kind && r.sec, `${tag}: a pasted list joins the kind, the one already on the master list too, in its new section`);
        ok(r.onTrips, `${tag}: coming ${k.name} trips get the pasted items (${r.trips} trip lists)`);
        ok(r.notes.length === prep.notes + 2 && r.notes.includes('Used four bags of ice'), `${tag}: '## Notes' lines become ${k.name} notes`);
        await p.evaluate(() => undoChange()); await p.waitForTimeout(150);
        const u = await p.evaluate(([id]) => ({ items: appData.packItems.length, notes: (appData.tripTypes.find(t => t.id === id).notes || []).length }), [k.id]);
        ok(u.items === prep.items && u.notes === prep.notes, `${tag}: one Undo takes the whole paste back`);
      }
      await choose('kind-filter', 'All items');
      ok((await p.locator('[data-field=kind-filter]').innerText()).includes('All items') && await p.locator('.form-dialog .pack-fold').count() > await p.locator('.form-dialog .pack-fold-items').count(), `${tag}: All items shows every section again, folded except the one added to`);
      await p.goBack(); await p.waitForTimeout(150);
    }
    // Pack on Today opens the trip page
    await p.evaluate(() => showView('today')); await p.waitForTimeout(100);
    const pack = p.locator('[data-action=open-packing]');
    if (await pack.count()) { await pack.first().click(); await p.waitForTimeout(150); ok((await view())[0] === 'trip', `${tag}: Pack on Today opens the trip page`); }
    else { await p.evaluate(() => handleWeekClick({ target: Object.assign(document.createElement('button'), { dataset: { action: 'open-packing', eventId: 'tA', start: '2026-12-18' } }) })).catch(() => {}); }
    await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<button type="button" id="fakePack" data-action="open-packing" data-event-id="tA" data-start="2026-12-18"></button>'); });
    await p.evaluate(() => { showView('today'); const b = document.getElementById('fakePack'); document.getElementById('view').append(b); b.click(); });
    await p.waitForTimeout(150);
    ok((await view())[0] === 'trip' && (await p.locator('.view-page-title').innerText()) === 'Idaho', `${tag}: the Pack row's action opens the trip page`);
    await ctx.close();
    ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
  }
  // The app icon's Trips shortcut
  {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    await p.goto(`${base}/test.html?view=trips`); await p.waitForTimeout(200);
    ok(await p.evaluate(() => currentView === 'trips' && !location.search), 'shortcut: ?view=trips opens the Trips page');
    await p.goBack(); await p.waitForTimeout(150);
    ok(await p.evaluate(() => currentView) === 'today', 'shortcut: Back lands on Today');
    for (const m of ['manifest.webmanifest', 'manifest-test.webmanifest']) { const j = JSON.parse(fs.readFileSync(path.join(root, m), 'utf8')); ok(j.shortcuts?.[0]?.name === 'Trips' && j.shortcuts[0].url.endsWith('?view=trips'), `${m}: has the Trips shortcut`); }
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
