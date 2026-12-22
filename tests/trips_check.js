/* Checks for the packing pages (js/trips.js, v125 redesign 2026-12-21): the suitcase opens Pack for the next trip, the
   packing bottom bar (Pack / Organize / Prep / Notes) and the house, Pack (bags, folding sections, a tap packs or counts
   one, press and hold, Undo), Organize (switches, section switch, master list button to the kind, Add an item, Daily
   items), Prep (switches, master list button), Notes, the trip's window in Plan ahead with Create packing list (Start
   from another trip, kind, weather, who's going), the suitcase on Plan ahead rows, the master list's kind filter, the
   app icon's ?view=packing shortcut. Both app files. Fixed clock (Wed 2026-12-16).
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

    // The suitcase opens Pack for the next trip; the bottom bar becomes Pack / Organize / Prep / Notes; the suitcase a house
    ok(await p.getAttribute('#packing', 'aria-label') === 'Packing', `${tag}: the top-bar suitcase reads Packing`);
    await p.click('#packing'); await p.waitForTimeout(150);
    ok((await view())[0] === 'trip' && await p.evaluate(() => viewParams.eventId + ':' + viewParams.start + ':' + viewParams.tab) === 'tA:2026-12-18:pack' && (await p.locator('.view-page-title').innerText()) === 'Idaho', `${tag}: the suitcase opens Pack for the next trip (Idaho)`);
    ok((await p.locator('#bottomNav .nav-btn').allInnerTexts()).map(x => x.trim()).join() === 'Pack,Organize,Prep,Notes' && await p.locator('#bottomNav [data-trip-nav=pack].current-view').count() === 1 && await p.locator('#bottomNav').isVisible(), `${tag}: the bottom bar is Pack / Organize / Prep / Notes, Pack picked`);
    ok(await p.getAttribute('#packing', 'aria-label') === 'Back to tasks' && await p.locator('.trip-back').count() === 0, `${tag}: the suitcase is a house (Back to tasks); no back chevron on the page`);
    ok(await p.evaluate(() => [...document.querySelectorAll('#bottomNav .nav-btn')].every(b => b.getBoundingClientRect().right <= 360)), `${tag}: the four tabs fit at 360px`);
    // Pack
    const t1 = await text();
    ok(!t1.includes('Before you leave') && !t1.includes('Trip kind') && !t1.includes('Fri, Dec 18') && !t1.includes('Switch to') && await p.locator('[data-trip-action=settings]').count() === 0, `${tag}: no setup, dates line, Switch to box or gear on Pack`);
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
    // Organize (like Edit groceries): the kind's items and this trip's, switches, one section open, a master list button to the kind
    await p.click('#bottomNav [data-trip-nav=organize]'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => viewParams.tab) === 'organize' && (await p.locator('.view-page-title').innerText()) === 'Organize' && (await text()).includes('Idaho · Camping'), `${tag}: Organize opens from the bottom bar, titled with the trip and kind`);
    ok((await text()).includes('Daily items') && (await text()).includes('3 of each'), `${tag}: Daily items is at the top of Organize`);
    ok(await p.locator('[data-organize-tip] .tip-x').count() === 1 && (await text()).includes('keep a change for every Camping trip'), `${tag}: a closable tip says what the switches and the master list button do`);
    ok(await p.locator('.trip-set-item').count() === 0 && await p.locator('.pack-fold').count() >= 4 && await p.locator('[data-trip-search]').count() === 0, `${tag}: Organize's sections start folded (no search box)`);
    await p.click('[data-trip-setfold] >> nth=1'); await p.waitForTimeout(100);
    ok(await p.locator('.trip-set-item').count() === 3, `${tag}: Clothes opens with its 3 items`);
    await p.click('[data-trip-setfold] >> nth=3'); await p.waitForTimeout(100);
    ok(await p.locator('.trip-set-items').count() === 1 && await p.locator('.trip-set-item', { hasText: 'Socks' }).count() === 0, `${tag}: opening another section closes Clothes`);
    await p.click('[data-trip-setfold] >> nth=1'); await p.waitForTimeout(100);
    const onTrip = () => p.evaluate(() => packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.length);
    await p.click(`[aria-label="On this trip: Pajamas"]`); await p.waitForTimeout(100);
    ok(await onTrip() === 5 && !(await p.isChecked(`[aria-label="On this trip: Pajamas"]`)) && await p.locator('.trip-set-item').count() === 3, `${tag}: switching off takes an item off this trip; it stays listed`);
    ok(await p.locator('.trip-set-item', { hasText: 'Pajamas' }).locator('[data-trip-item-master]').count() === 1, `${tag}: a Camping item switched off gets the master list button`);
    await p.screenshot({ path: `${shots}/${tag}-o19-4-organize.png`, fullPage: true });
    await p.locator('.trip-set-item', { hasText: 'Pajamas' }).locator('[data-trip-item-master]').click(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => !appData.tripTypes.find(t => t.id === 'k1').itemIds.includes('i1')) && (await text()).includes('Pajamas is off your Camping items now') && await p.locator('[data-trip-item-master]').count() === 0, `${tag}: the button takes it off the Camping items, and goes away`);
    await p.click('#undo'); await p.waitForTimeout(80); await p.click('#undo'); await p.waitForTimeout(100);
    ok(await onTrip() === 6 && await p.isChecked(`[aria-label="On this trip: Pajamas"]`) && await p.evaluate(() => appData.tripTypes.find(t => t.id === 'k1').itemIds.includes('i1')), `${tag}: Undo puts both back (page redraws)`);
    // A master item that isn't a Camping item doesn't show; Add an item finds it as she types
    await p.evaluate(() => commitChange('more', d => { d.packItems.push(touch({ id: 'iX', name: 'Rain jacket', sectionId: d.packSections.find(s => s.name === 'Clothes').id, daily: false, who: [] })); }));
    ok(await p.locator(`[aria-label="On this trip: Rain jacket"]`).count() === 0, `${tag}: master items that aren't Camping items or on the trip stay out of Organize`);
    await p.click('[data-trip-addq]'); await p.keyboard.type('rain'); await p.waitForTimeout(120);
    ok(await p.locator('[data-trip-suggest=iX]').count() === 1 && await p.evaluate(() => document.activeElement?.matches('[data-trip-addq]')), `${tag}: typing shows Rain jacket and keeps the box focused`);
    await p.click('[data-trip-suggest=iX]'); await p.waitForTimeout(120);
    ok(await onTrip() === 7 && await p.isChecked(`[aria-label="On this trip: Rain jacket"]`) && (await p.inputValue('[data-trip-addq]')) === '', `${tag}: a tap puts it on this trip; it shows switched on`);
    const rj = p.locator('.trip-set-item', { hasText: 'Rain jacket' }).locator('[data-trip-item-master]');
    ok(await rj.count() === 1 && (await rj.getAttribute('aria-label')).includes('every Camping trip'), `${tag}: an item that isn't a Camping item gets the master list button`);
    await rj.click(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => appData.tripTypes.find(t => t.id === 'k1').itemIds.includes('iX')) && (await text()).includes('Rain jacket is now on every Camping trip'), `${tag}: a tap makes it a Camping item`);
    await p.click('#undo'); await p.waitForTimeout(100);
    // The section switch (three states) over the rows shown
    const secState = () => p.getAttribute('[data-trip-secall] >> nth=0', 'data-state');
    await p.click(`[aria-label="On this trip: Rain jacket"]`); await p.waitForTimeout(100);
    ok(await onTrip() === 6 && (await text()).includes('3 of 4 on') && await secState() === 'mixed', `${tag}: the heading counts and its switch shows the middle dot`);
    ok(await p.locator('.pack-fold-head [data-trip-secname]').count() >= 1, `${tag}: an open section has a rename pencil by its switch`);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 7 && await secState() === 'on', `${tag}: from the mix, the switch turns all on`);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 3 && await secState() === 'off' && await p.locator('.trip-set-item').count() === 4, `${tag}: on -> all off in one step (all still listed)`);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 6 && !(await p.isChecked(`[aria-label="On this trip: Rain jacket"]`)), `${tag}: off -> back to the mix it had`);
    await p.click('#undo'); await p.waitForTimeout(100);
    ok(await onTrip() === 3, `${tag}: each switch tap is one Undo step`);
    for (let i = 0; i < 3; i++) { await p.click('#undo'); await p.waitForTimeout(60); }
    ok(await onTrip() === 7, `${tag}: Undo back to Rain jacket on`);
    await p.click('#undo'); await p.waitForTimeout(80);
    // Add an item that isn't on the master list: Add opens the add window with the name
    await p.click('[data-trip-addq]'); await p.keyboard.type('Bear spray'); await p.waitForTimeout(80); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
    ok(await p.locator('.form-dialog').count() === 1 && (await p.locator('.form-dialog [data-field=name]').inputValue()) === 'Bear spray', `${tag}: Enter (or Add) on a new name opens the add window with it`);
    await p.goBack(); await p.waitForTimeout(150);
    // Tap a name to edit; a change for this trip gets the master list button
    await p.click('[data-trip-entry] >> nth=0'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit for this trip' && await p.locator('.pack-who-col').count() === 2, `${tag}: an item's name opens Edit for this trip (Who is it for: Adults and Kids)`);
    const onName = (await p.locator('.form-dialog [data-field=item-name]').inputValue()).trim();
    await p.fill('.form-dialog [data-field=item-name]', onName + ' (warm)'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(200);
    ok(await p.locator('[data-trip-item-master]').count() === 1 && !(await p.evaluate(n => appData.packItems.some(i => i.name === n), onName + ' (warm)')), `${tag}: a trip-only change; the row gets the master list button`);
    await p.click('[data-trip-item-master]'); await p.waitForTimeout(150);
    ok(await p.evaluate(n => appData.packItems.some(i => i.name === n), onName + ' (warm)') && await p.locator('[data-trip-item-master]').count() === 0 && (await text()).includes('saved to your master list'), `${tag}: the button saves it to the master list`);
    await p.click('#undo'); await p.waitForTimeout(80); await p.click('#undo'); await p.waitForTimeout(120);
    await p.click('[data-trip-action=daily]'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Daily items', `${tag}: Daily items opens the daily question`);
    await p.goBack(); await p.waitForTimeout(150);
    await p.click('#quickAdd'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog .library-tab[data-mode=pack][aria-selected=true]').count() === 1, `${tag}: Quick add on Organize opens on Packing list too`);
    await p.goBack(); await p.waitForTimeout(150);

    // Prep: switches; a flipped one gets the master list button
    await p.click('#bottomNav [data-trip-nav=prep]'); await p.waitForTimeout(150);
    ok((await p.locator('.view-page-title').innerText()) === 'Prep' && await p.locator('[data-trip-prep-on]').count() > 0 && await p.locator('.done-check').count() === 0, `${tag}: Prep has switches, no tick boxes`);
    const first = p.locator('[data-trip-prep-on] >> nth=0'), id = await first.getAttribute('data-trip-prep-on');
    await first.click(); await p.waitForTimeout(100);
    ok(await p.evaluate(id => eventPrepAll(appData, appData.events.find(e => e.id === 'tA')).find(x => x.prep.id === id).hidden, id) && await p.locator('[data-trip-prep-master]').count() === 1, `${tag}: a switch takes a job off this trip; the master list button shows`);
    await p.click('[data-trip-prep-master]'); await p.waitForTimeout(100);
    ok(await p.evaluate(id => !!prepListFor(appData, 'trip').prep.find(x => x.id === id).off, id) && (await text()).includes('is now turned off in your master list'), `${tag}: the button saves it off in Before each trip`);
    await p.screenshot({ path: `${shots}/${tag}-o19-5-prep.png`, fullPage: true });
    await p.click('#undo'); await p.click('#undo'); await p.waitForTimeout(100);
    await p.click('[data-trip-action=add-prep]'); await p.waitForTimeout(150);
    await p.fill('.form-dialog [data-prep=name]', 'Charge the camera'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(200);
    ok(await p.locator('.trip-prep', { hasText: 'Charge the camera' }).count() === 1, `${tag}: a job added for this trip shows`);
    await p.click('#undo'); await p.waitForTimeout(100);

    // Notes: the kind's notes
    await p.click('#bottomNav [data-trip-nav=notes]'); await p.waitForTimeout(150);
    ok((await text()).includes('For every Camping trip') && (await text()).includes('We needed more covers'), `${tag}: Notes shows the Camping notes`);
    await p.screenshot({ path: `${shots}/${tag}-o19-6-notes.png`, fullPage: true });
    // Back walks back through the tabs, then out of packing
    await p.goBack(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => viewParams.tab) === 'prep', `${tag}: Back goes to the tab before`);
    await p.click('#packing'); await p.waitForTimeout(250);
    ok((await view())[0] === 'today' && await p.getAttribute('#packing', 'aria-label') === 'Packing' && (await p.locator('#bottomNav .nav-btn').allInnerTexts()).map(x => x.trim()).join() === 'Today,This Week,Tasks,Restock', `${tag}: the house goes straight back to Today; the bottom bar is back`);
    ok(await p.evaluate(() => history.state?.taskPlannerView === 'today' && !history.state?.pageDepth), `${tag}: back through history (the pages are behind her, not stacked on top)`);

    // A trip with nothing on it; a trip with no kind
    await p.evaluate(() => openTripPage('tB')); await p.waitForTimeout(150);
    ok((await text()).includes('Nothing to pack yet') && await p.locator('#view [data-trip-nav=organize]').count() === 1, `${tag}: an empty list offers Choose what to pack`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= 360), `${tag}: a long trip name wraps (no sideways scroll)`);
    await p.screenshot({ path: `${shots}/${tag}-o19-7-long.png`, fullPage: true });
    await p.click('#view [data-trip-nav=organize]'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => viewParams.tab) === 'organize' && (await text()).includes('pick a trip kind'), `${tag}: Organize on a trip with nothing says how to start`);
    await p.click('#bottomNav [data-trip-nav=notes]'); await p.waitForTimeout(150);
    ok((await text()).includes('Pick a trip kind to keep notes') && await p.locator('[data-trip-action=edit-trip]').count() === 1, `${tag}: Notes on a trip with no kind says to pick one`);
    await p.click('[data-trip-action=edit-trip]'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit trip' && await p.locator('.form-dialog .trip-filters').count() === 1, `${tag}: it opens the trip's window, with Create packing list`);
    await p.goBack(); await p.waitForTimeout(150);
    await p.click('#packing'); await p.waitForTimeout(250);

    // Plan ahead: a trip row opens the trip's window; its suitcase opens Pack
    await p.click('#bottomNav [data-view=week]'); await p.waitForTimeout(100);
    await p.click('[data-action=plan-ahead]'); await p.waitForTimeout(150);
    const ta = p.locator('.form-dialog [data-coming] .cal-event-wrap', { hasText: 'Idaho' });
    ok(await ta.locator('[data-pack-trip=tA]').count() === 1, `${tag}: a trip row in Plan ahead has a suitcase`);
    await p.screenshot({ path: `${shots}/${tag}-o19-8-plan-ahead.png` });
    await ta.locator('.cal-event').click(); await p.waitForTimeout(200);
    const dlg = p.locator('.form-dialog >> nth=-1');
    ok(await dlg.getAttribute('aria-label') === 'Edit trip' && (await dlg.locator('.trip-filters-title').innerText()) === 'Create packing list', `${tag}: tapping the trip opens its window with Create packing list`);
    ok((await dlg.locator('.trip-filters .cal-section-title').allInnerTexts()).join() === 'Start from another trip,Trip kind (optional),Weather,Who’s going' && (await dlg.locator('[data-field=pack-kind]').innerText()).includes('Camping') && (await dlg.locator('[data-field=pack-weather]').innerText()).includes('Cold (guessed from the dates)') && (await dlg.locator('[data-field=pack-who]').innerText()).includes('Everyone'), `${tag}: the four choices, Start from another trip first, showing this trip's`);
    ok(await dlg.locator('.prep-lines .prep-line').count() === 0, `${tag}: no prep lines in a trip's window (Prep is under the suitcase)`);
    await dlg.locator('.trip-filters').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${tag}-o19-9-trip-window.png` });
    const fits = await dlg.evaluate(d => d.querySelector('.form-dialog-body').scrollWidth <= d.querySelector('.form-dialog-body').clientWidth + 1);
    ok(fits, `${tag}: the trip window fits 360px`);
    // Weather and who's going save with the trip, in one Undo step
    await p.evaluate(() => commitChange('weather items', d => { d.packItems.push(touch({ id: 'iW', name: 'Swimsuit', sectionId: null, daily: false, who: [], weather: 'warm' }), touch({ id: 'iC', name: 'Snow pants', sectionId: null, daily: false, who: [], weather: 'cold' })); const k = d.tripTypes.find(t => t.id === 'k1'); k.itemIds = [...k.itemIds, 'iW', 'iC']; touch(k); const l = packListDraft(d, 'tA', '2026-12-18').list; l.items.push({ id: 'eC', itemId: 'iC', name: '', count: null, got: 0, gotBy: {} }); }));
    const has = id => p.evaluate(id => packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.some(x => x.itemId === id), id);
    await p.click('.form-dialog >> nth=-1 >> [data-field=pack-weather]'); await p.waitForTimeout(120);
    ok((await p.locator('.choice-option').allInnerTexts()).join('|') === 'Cold (guessed from the dates)|Warm|Cold and warm', `${tag}: Weather is a dropdown: Cold (guessed), Warm, Cold and warm`);
    await p.locator('.choice-option', { hasText: 'Warm' }).first().click(); await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(150);
    ok((await p.locator('.form-dialog >> nth=-1 >> [data-field=pack-weather]').innerText()).trim() === 'Warm' && !(await has('iW')), `${tag}: the pick shows; nothing changes until the trip is saved`);
    await p.click('.form-dialog >> nth=-1 >> [data-field=pack-who]'); await p.waitForTimeout(150);
    await p.click('.form-dialog >> nth=-1 >> [data-going=p3]'); await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=save]'); await p.waitForTimeout(150);
    ok((await p.locator('.form-dialog >> nth=-1 >> [data-field=pack-who]').innerText()).includes('Elisabeth, Austin'), `${tag}: Who's going shows who's picked`);
    const u0 = await p.evaluate(() => undoStack.length);
    await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=save]'); await p.waitForTimeout(250);
    const after = await p.evaluate(() => { const l = packList(appData.events.find(e => e.id === 'tA'), '2026-12-18'); return { w: l.weather, people: String(l.people), sw: l.items.some(x => x.itemId === 'iW'), sp: l.items.some(x => x.itemId === 'iC'), u: undoStack.length }; });
    ok(after.w === 'warm' && after.people === 'p1,p2' && after.sw && !after.sp && after.u === u0 + 1, `${tag}: saved together: warm brings Swimsuit, takes Snow pants off, Robin not going, one Undo step (${JSON.stringify(after)})`);
    ok((await p.locator('.undo-toast').innerText()).includes('1 item added, 1 item taken off'), `${tag}: the toast says what came and went`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(120);
    ok(!(await has('iW')) && await has('iC'), `${tag}: Undo puts the list back`);
    // A packed item stays when its weather no longer fits
    await p.evaluate(() => commitChange('pack snow pants', d => { const l = packListDraft(d, 'tA', '2026-12-18').list; l.items.find(x => x.itemId === 'iC').got = 1; }));
    await p.locator('.form-dialog [data-coming] .cal-event', { hasText: 'Idaho' }).click(); await p.waitForTimeout(200);
    await p.click('.form-dialog >> nth=-1 >> [data-field=pack-weather]'); await p.waitForTimeout(120); await p.locator('.choice-option', { hasText: 'Warm' }).first().click(); await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(150);
    await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=save]'); await p.waitForTimeout(250);
    ok(await has('iC') && await has('iW'), `${tag}: packed Snow pants stay on when the weather turns warm`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80); await p.evaluate(() => undoChange()); await p.waitForTimeout(80); await p.evaluate(() => undoChange()); await p.waitForTimeout(120);
    // Trip kind (optional): a dropdown with the kinds (no 'No kind' row, her ask 2026-12-21 4:28 PM) and a + at the top right; the pencil edits the kind
    await p.locator('.form-dialog [data-coming] .cal-event', { hasText: 'Idaho' }).click(); await p.waitForTimeout(200);
    await p.click('.form-dialog >> nth=-1 >> [data-field=pack-kind]'); await p.waitForTimeout(150);
    const opts = await p.locator('.choice-option').allInnerTexts();
    ok(!opts.includes('No kind') && opts.includes('Camping') && (await p.locator('.form-dialog >> nth=-2 >> .trip-filters .cal-section-title').nth(1).innerText()) === 'Trip kind (optional)' && await p.locator('.form-dialog .group-pick-add[aria-label="New trip kind"]').count() === 1, `${tag}: Trip kind (optional) lists the kinds, no 'No kind' row, with a + (${opts.join(' / ')})`);
    await p.click('.group-pick-add'); await p.waitForTimeout(150);
    await p.fill('.form-dialog >> nth=-1 >> [data-field=name]', 'Ski trip'); await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=save]'); await p.waitForTimeout(300);
    ok(await p.locator('.form-dialog').count() === 2 && (await p.locator('.form-dialog >> nth=-1 >> [data-field=pack-kind]').innerText()).includes('Ski trip'), `${tag}: the + makes a kind, picks it and closes the list`);
    const k0 = await p.evaluate(() => packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.length);
    await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=save]'); await p.waitForTimeout(250);
    const k1 = await p.evaluate(() => { const l = packList(appData.events.find(e => e.id === 'tA'), '2026-12-18'); return [l.typeId === appData.tripTypes.find(t => t.name === 'Ski trip').id, l.items.length]; });
    ok(k1[0] && k1[1] < k0, `${tag}: a new kind with no items: the unpacked Camping items come off (${k0} -> ${k1[1]})`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80); await p.evaluate(() => undoChange()); await p.waitForTimeout(120);
    await p.locator('.form-dialog [data-coming] .cal-event', { hasText: 'Idaho' }).click(); await p.waitForTimeout(200);
    await p.click('.form-dialog >> nth=-1 >> [data-pack-filter=edit-kind]'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog >> nth=-1').getAttribute('aria-label') === 'Edit trip kind', `${tag}: the pencil on Trip kind opens Edit trip kind`);
    await p.fill('.form-dialog >> nth=-1 >> [data-field=name]', 'Tent camping'); await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=save]'); await p.waitForTimeout(200);
    ok((await p.locator('.form-dialog >> nth=-1 >> [data-field=pack-kind]').innerText()).includes('Tent camping'), `${tag}: renamed; the window shows it`);
    await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=cancel]'); await p.waitForTimeout(150); await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    // Start from another trip, on a new trip: the list (nothing packed), kind, weather and people come along
    await p.locator('.form-dialog .cal-day[data-date="2026-12-30"]').click(); await p.locator('.form-dialog [data-action=add-event]').click(); await p.waitForTimeout(150);
    await p.click('.form-dialog >> nth=-1 >> [data-kind=trip]'); await p.fill('.form-dialog >> nth=-1 >> [data-field=name]', 'Yellowstone again');
    await p.click('.form-dialog >> nth=-1 >> [data-field=pack-from]'); await p.waitForTimeout(150);
    const froms = await p.locator('.choice-option').allInnerTexts();
    ok(froms[0] === 'Don’t copy' && froms.some(x => x.startsWith('Yellowstone · ') && x.includes('2026')) && froms.some(x => x.startsWith('Idaho')), `${tag}: Start from lists past and coming trips that have a list (${froms.join(' / ')})`);
    await p.locator('.choice-option', { hasText: 'Yellowstone' }).first().click(); await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(150);
    ok((await p.locator('.form-dialog >> nth=-1 >> [data-field=pack-kind]').innerText()).includes('Camping') && (await p.locator('.form-dialog >> nth=-1 >> [data-field=pack-who]').innerText()).includes('Elisabeth, Austin'), `${tag}: its choices fill in the ones below`);
    await p.screenshot({ path: `${shots}/${tag}-o19-10-new-trip-from.png` });
    const n0 = await p.evaluate(() => appData.events.length);
    await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=save]'); await p.waitForTimeout(400);
    while (await p.locator('.form-dialog[aria-label="While you’re away"]').count()) { await p.click('.form-dialog[aria-label="While you’re away"] [data-dialog-act=cancel]'); await p.waitForTimeout(200); }
    const cp = await p.evaluate(() => { const e = appData.events.at(-1), l = e.packing?.[e.date]; return { n: appData.events.length, name: e.name, type: l?.typeId, items: l?.items.map(x => x.itemId).sort().join(), got: l?.items.reduce((s, x) => s + x.got + Object.values(x.gotBy || {}).reduce((a, b) => a + b, 0), 0), people: String(l?.people), daily: l?.daily }; });
    ok(cp.n === n0 + 1 && cp.name === 'Yellowstone again' && cp.type === 'k1' && cp.got === 0 && cp.people === 'p1,p2' && cp.daily === 4 && cp.items.includes('i0') && cp.items.includes('i5'), `${tag}: the new trip starts from Yellowstone's list (nothing packed), with its kind, people and daily number, plus the Camping items (${JSON.stringify(cp)})`);
    while (await p.locator('.form-dialog').count()) { await p.goBack(); await p.waitForTimeout(100); }
    // A one-time trip's list moves with its dates
    await p.evaluate(() => { const e = appData.events.find(x => x.id === 'tA'); openEventDialog(e, '2026-12-18'); }); await p.waitForTimeout(150);
    await p.click('.form-dialog >> nth=-1 >> [data-field=date]'); await p.waitForTimeout(120); await p.click('.form-dialog >> nth=-1 >> .cal-day[data-date="2026-12-19"]'); await p.click('.form-dialog >> nth=-1 >> [aria-label="Use this date"]'); await p.waitForTimeout(100);
    await p.click('.form-dialog >> nth=-1 >> [data-dialog-act=save]'); await p.waitForTimeout(250);
    ok(await p.evaluate(() => { const e = appData.events.find(x => x.id === 'tA'); return !!e.packing['2026-12-19']?.items.length && !e.packing['2026-12-18']; }), `${tag}: moving a one-time trip's dates moves its packing list too`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    // Today's calendar row opens the trip's window too
    await p.evaluate(() => showView('today')); await p.waitForTimeout(100);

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
    // Pack on Today (and This Week) opens Pack for that trip
    await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<button type="button" id="fakePack" data-action="open-packing" data-event-id="tA" data-start="2026-12-18"></button>'); });
    await p.evaluate(() => { showView('today'); const b = document.getElementById('fakePack'); document.getElementById('view').append(b); b.click(); });
    await p.waitForTimeout(150);
    ok((await view())[0] === 'trip' && (await p.locator('.view-page-title').innerText()) === 'Idaho', `${tag}: the Pack row's suitcase opens Pack`);
    await p.evaluate(() => { const b = Object.assign(document.createElement('button'), { type: 'button' }); b.dataset.action = 'edit-event'; b.dataset.eventId = 'tA'; b.dataset.start = '2026-12-18'; showView('today'); document.getElementById('view').append(b); b.click(); }); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit trip', `${tag}: a trip on Today's calendar opens the trip's window`);
    await p.goBack(); await p.waitForTimeout(100);
    // No trip coming: the suitcase says to add one in Plan ahead
    await p.evaluate(() => commitChange('no trips', d => { d.events = d.events.filter(e => e.kind !== 'trip' || tripEndOf(e, e.date) < '2026-12-16'); }));
    await p.click('#packing'); await p.waitForTimeout(150);
    ok((await text()).includes('No trips coming up') && await p.locator('[data-trip-action=plan-ahead]').count() === 1, `${tag}: with no trip coming, Pack says to add one in Plan ahead`);
    await p.click('[data-trip-action=plan-ahead]'); await p.waitForTimeout(300);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Plan ahead' && (await view())[0] !== 'trip', `${tag}: and its button opens Plan ahead`);
    await ctx.close();
    ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
  }
  // v126 starter kinds and items (her pick A, 2026-12-21 3:07 PM) and the Every trip tag
  for (const file of ['test.html', 'index.html']) {
    const tag = file.replace('.html', '') + ' starters';
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/${file}`);
    await p.click('#packing'); await p.waitForTimeout(150);
    const st = await p.evaluate(() => [appData.packItems.length, appData.tripTypes.length, undoStack.length, appData.packItems.filter(i => i.always).map(i => i.name)]);
    ok(st[0] > 80 && st[1] === 8 && st[2] === 0 && st[3].includes('Toothbrush') && !st[3].includes('Tent'), `${tag}: the suitcase fills a new master list (${st[0]} items, 8 kinds), no Undo step; Toothbrush is Every trip, Tent isn't`);
    ok(await p.evaluate(() => new Set(appData.packItems.map(i => packNameKey(i.name))).size === appData.packItems.length && appData.packItems.every(i => !i.sectionId || packSections(appData).some(s => s.id === i.sectionId))), `${tag}: no doubles, every item in a real section`);
    await p.evaluate(() => commitChange('t', d => d.events.push(touch({ id: 'tt', kind: 'trip', name: 'Beach week', date: '2027-07-10', endDate: '2027-07-14', repeat: 'none', done: {}, extraPrep: [] }), touch({ id: 'tn', kind: 'trip', name: 'Overnight', date: '2027-01-10', endDate: '2027-01-11', repeat: 'none', done: {}, extraPrep: [] }))));
    await p.evaluate(() => openEventDialog(appData.events.find(e => e.id === 'tt'), '2027-07-10')); await p.waitForTimeout(120);
    await p.click('.form-dialog [data-field=pack-kind]'); await p.waitForTimeout(120); await p.locator('.choice-option', { hasText: 'Beach' }).click(); await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(120);
    ok((await p.locator('.form-dialog [data-field=pack-weather]').innerText()).includes('Warm (guessed'), `${tag}: a July trip guesses Warm`);
    await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(300);
    const bw = await p.evaluate(() => packList(appData.events.find(e => e.id === 'tt'), '2027-07-10').items.map(x => x.name));
    ok(bw.includes('Swimsuit') && bw.includes('Toothbrush') && bw.includes('Shorts') && !bw.includes('Warm coat') && !bw.includes('Tent'), `${tag}: Beach brings its items and the Every trip ones that fit warm weather (${bw.length})`);
    // A one-off trip with no kind still gets the Every trip items; Every trip is a switch at the top of an item's Trip kinds
    await p.evaluate(() => openEventDialog(appData.events.find(e => e.id === 'tn'), '2027-01-10')); await p.waitForTimeout(120);
    await p.click('.form-dialog [data-field=pack-who]').catch(() => {});
    if (await p.locator('.form-dialog').count() > 1) await p.goBack(); await p.waitForTimeout(100);
    await p.click('.form-dialog [data-field=pack-weather]'); await p.waitForTimeout(120); await p.locator('.choice-option', { hasText: 'Cold (guessed' }).click(); await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(120);
    await p.click('.form-dialog [data-field=pack-weather]'); await p.waitForTimeout(120); await p.locator('.choice-option', { hasText: 'Cold and warm' }).click(); await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(120);
    await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(300);
    const ov = await p.evaluate(() => packList(appData.events.find(e => e.id === 'tn'), '2027-01-10')?.items.map(x => x.name) || []);
    ok(ov.includes('Toothbrush') && ov.includes('Warm coat') && ov.includes('Shorts') && !ov.includes('Swimsuit'), `${tag}: a trip with no kind gets the Every trip items (${ov.length})`);
    await p.evaluate(() => openPackItemDialog(appData.packItems.find(i => i.name === 'Tent'), null)); await p.waitForTimeout(150);
    ok((await p.locator('.form-dialog .keep-list .switch-option').first().innerText()).trim() === 'Every trip' && !(await p.isChecked('.form-dialog [data-field=always]')), `${tag}: an item's Trip kinds start with an Every trip switch`);
    await p.click('.form-dialog [data-field=always]'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => appData.packItems.find(i => i.name === 'Tent').always === true), `${tag}: switching it on saves Every trip`);
    await p.evaluate(() => openTripPage('tt', '2027-07-10', { tab: 'organize' })); await p.waitForTimeout(150);
    await p.evaluate(() => { tripScreen.setOpen = new Set(['pack-gear']); renderView(); }); await p.waitForTimeout(100);
    ok(await p.locator('[aria-label="On this trip: Tent"]').count() === 1 && await p.locator('.trip-set-item', { hasText: 'Tent' }).locator('small').innerText().then(t => t.includes('Every trip')), `${tag}: an Every trip item shows in Organize, marked Every trip`);
    await p.goBack(); await p.waitForTimeout(100);
    ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  // A list she already has: starter kinds wait in the Trip kind list; picking one brings its items, hers join it
  {
    const tag = 'existing list';
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/test.html`);
    await p.evaluate(() => commitChange('mine', d => { ensurePackSetup(d); d.packItems.push(touch({ id: 'm1', name: 'Swimsuit', sectionId: 'pack-clothes', daily: false, who: [] })); d.tripTypes.push(touch({ id: 'k', name: 'Visiting Nelsons', itemIds: ['m1'], learnedFrom: null, notes: [] }), touch({ id: 'k2', name: 'camping', itemIds: [], learnedFrom: null, notes: [] })); d.events.push(touch({ id: 'tt', kind: 'trip', name: 'Beach week', date: '2027-07-10', endDate: '2027-07-14', repeat: 'none', done: {}, extraPrep: [] })); }));
    await p.click('#packing'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => appData.packItems.length === 1 && appData.tripTypes.length === 2), `${tag}: her list isn't filled with starters`);
    await p.evaluate(() => openEventDialog(appData.events.find(e => e.id === 'tt'), '2027-07-10')); await p.waitForTimeout(120);
    await p.click('.form-dialog [data-field=pack-kind]'); await p.waitForTimeout(150);
    const opts = await p.locator('.choice-option').allInnerTexts();
    ok(opts.join() === 'Beach,Business,camping,International,Road trip,Snow trip,Visiting family,Visiting Nelsons,Weekend away', `${tag}: the Trip kind list has her kinds and the starter kinds she hasn't got, A to Z (${opts.join(' / ')})`);
    await p.locator('.choice-option', { hasText: 'Beach' }).click(); await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(120);
    // Tapping the picked kind again clears it
    await p.click('.form-dialog [data-field=pack-kind]'); await p.waitForTimeout(150);
    await p.locator('.choice-option', { hasText: 'Beach' }).click();
    const cleared = !(await p.locator('.choice-option', { hasText: 'Beach' }).locator('input').isChecked());
    await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(120);
    ok(cleared && await p.locator('.form-dialog').count() === 1 && (await p.locator('.form-dialog [data-field=pack-kind]').innerText()).trim() === 'Choose a kind', `${tag}: tapping the picked kind again clears it; the box says Choose a kind`);
    await p.click('.form-dialog [data-field=pack-kind]'); await p.waitForTimeout(150);
    await p.locator('.choice-option', { hasText: 'Beach' }).click(); await p.click('.form-dialog:has(.choice-list) [data-dialog-act=save]'); await p.waitForTimeout(120);
    ok((await p.locator('.form-dialog [data-field=pack-kind]').innerText()).includes('Beach') && await p.locator('.form-dialog [data-pack-filter=edit-kind]').count() === 0, `${tag}: Beach shows as picked (no pencil until it's saved)`);
    const u0 = await p.evaluate(() => undoStack.length);
    await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const k = appData.tripTypes.find(t => t.name === 'Beach'), l = packList(appData.events.find(e => e.id === 'tt'), '2027-07-10'); return { swims: appData.packItems.filter(i => packNameKey(i.name) === 'swimsuit').length, joined: k.itemIds.includes('m1'), n: k.itemIds.length, onTrip: l.items.length, always: appData.packItems.filter(i => i.always).length, u: undoStack.length }; });
    ok(r.swims === 1 && r.joined && r.n === 10 && r.onTrip === 10 && r.always === 0 && r.u === u0 + 1, `${tag}: saving makes Beach with its 10 starter items; her Swimsuit joins it (no double); no Every trip items added to her list; one Undo step (${JSON.stringify(r)})`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.packItems.length === 1 && !appData.tripTypes.some(t => t.name === 'Beach')), `${tag}: Undo takes Beach and its items back`);
    await ctx.close();
  }
  // The app icon's Packing shortcut (the old ?view=trips still works)
  for (const q of ['packing', 'trips']) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    await p.goto(`${base}/test.html?view=${q}`); await p.waitForTimeout(200);
    ok(await p.evaluate(() => currentView === 'trip' && !location.search), `shortcut: ?view=${q} opens Pack`);
    await p.goBack(); await p.waitForTimeout(150);
    ok(await p.evaluate(() => currentView) === 'today', `shortcut: Back lands on Today`);
    await ctx.close();
  }
  for (const m of ['manifest.webmanifest', 'manifest-test.webmanifest']) { const j = JSON.parse(fs.readFileSync(path.join(root, m), 'utf8')); ok(j.shortcuts?.[0]?.name === 'Packing' && j.shortcuts[0].url.endsWith('?view=packing'), `${m}: has the Packing shortcut`); }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
