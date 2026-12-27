/* Checks for the packing pages (js/trips.js, v125 redesign 2026-12-21): the suitcase opens Pack for the next trip, the
   packing bottom bar (Pack / Trip prep / Notes) and the house, Pack (bags, folding sections, a tap packs or counts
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

    const text = () => p.locator('#tripPop, #view').last().innerText();   // the Master list pop-up while it is open

    // The suitcase opens Pack for the next trip; Pack is the fifth button in the bottom bar, with Pack / Trip prep / Notes as tabs at the top (S108)
    ok(await p.getAttribute('#packing', 'aria-label') === 'Hide the Pack tab', `${tag}: with a trip near, the suitcase hides the Pack tab`);
    await p.evaluate(() => openPacking()); await p.waitForTimeout(150);
    ok((await view())[0] === 'trip' && await p.evaluate(() => viewParams.eventId + ':' + viewParams.start + ':' + viewParams.tab) === 'tA:2026-12-18:pack' && (await p.locator('.view-page-title').last().innerText()) === 'Idaho', `${tag}: the suitcase opens Pack for the next trip (Idaho)`);
    ok((await p.locator('#bottomNav .nav-btn').allInnerTexts()).map(x => x.trim()).join() === 'Today,This Week,Tasks,Restock,Pack' && await p.locator('#bottomNav [data-view=trip].current-view').count() === 1 && (await p.locator('#view .library-tab').allInnerTexts()).join() === 'Pack,Trip prep,Notes' && await p.locator('#view .library-tab[data-trip-nav=pack][aria-selected=true]').count() === 1, `${tag}: Pack is the fifth button; Pack / Trip prep / Notes are tabs, Pack picked`);
    ok(await p.locator('#packing svg').count() === 1, `${tag}: the suitcase stays at the top`);
    ok(await p.evaluate(() => [...document.querySelectorAll('#bottomNav .nav-btn')].every(b => b.getBoundingClientRect().right <= 360)), `${tag}: the tabs fit at 360px`);
    // Pack
    const t1 = await text();
    ok(!t1.includes('Before you leave') && !t1.includes('Trip type') && !t1.includes('Fri, Dec 18') && !t1.includes('Switch to') && await p.locator('[data-trip-action=settings]').count() === 0, `${tag}: no setup, dates line, Switch to box or gear on Pack`);
    ok(await p.locator('[data-trip-bag]').count() === 0 && await p.locator('[data-trip-action=bag-filter]').count() === 1, `${tag}: the bag buttons sit behind a filter icon by the name`);
    await p.click('[data-trip-action=bag-filter]'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog [data-bag-pick]').count() === 5, `${tag}: its sheet has Everyone, three names, Shared`);
    await p.screenshot({ path: `${shots}/${tag}-o19-1b-bags.png` });
    await p.goBack(); await p.waitForTimeout(150);
    const socks = p.locator('.trip-row', { hasText: 'Socks' });
    ok((await socks.innerText()).includes('0 of 9'), `${tag}: Everyone's socks: 3 days x 3 people`);
    await socks.click(); await p.waitForTimeout(100);
    ok((await p.locator('.trip-row', { hasText: 'Socks' }).innerText()).includes('1 of 9'), `${tag}: a tap counts one`);
    ok(await p.locator('.undo-toast').count() === 0, `${tag}: one check shows no message (S121)`);
    await p.click('#undo'); await p.waitForTimeout(100);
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
    { const b = await p.locator('.trip-row', { hasText: 'Socks' }).locator('.done-check').boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up(); await p.waitForTimeout(150); }
    ok((await p.locator('.trip-row', { hasText: 'Socks' }).innerText()).includes('9 of 9') && (await p.locator('.undo-toast').innerText()).includes('all 9 packed'), `${tag}: holding the box packs all 9 at once (the release adds nothing)`);
    { const b = await p.locator('.trip-row', { hasText: 'Socks' }).locator('.done-check').boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up(); await p.waitForTimeout(150); }
    ok((await p.locator('.trip-row', { hasText: 'Socks' }).innerText()).includes('0 of 9'), `${tag}: holding a full one empties it`);
    await p.evaluate(() => undoChange()); await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    await p.click('[data-longpress-tip] .tip-x'); await p.waitForTimeout(80);
    ok(await p.locator('[data-longpress-tip].tip-closed').count() === 1, `${tag}: the tip closes`);
    await p.evaluate(() => renderView()); ok(await p.locator('[data-longpress-tip].tip-closed').count() === 1, `${tag}: and stays closed`);
    await p.click('[data-trip-action=bag-filter]'); await p.waitForTimeout(150); await p.click('.form-dialog [data-bag-pick=p3]'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').count() === 0 && await p.locator('.trip-title-row [aria-label="Show every bag"]').count() === 1 && (await p.locator('.org-filter-line').innerText()).includes('’s bag'), `${tag}: a pick closes the sheet; the icon shows it's on and a line says whose bag`);
    ok((await text()).includes('Robin’s bag: 0 of') && !(await text()).includes('Tent') && (await p.locator('.trip-row', { hasText: 'Socks' }).innerText()).includes('0 of 3'), `${tag}: Robin's bag shows only Robin's things`);
    await p.click('[data-trip-bag=all]'); await p.waitForTimeout(100);
    await p.click('[data-trip-fold] >> nth=1'); await p.waitForTimeout(100);
    ok(await p.locator('.trip-row', { hasText: 'Socks' }).count() === 0 && (await text()).includes('Clothes'), `${tag}: a section folds`);
    await p.screenshot({ path: `${shots}/${tag}-o19-2-trip-folded.png`, fullPage: true });
    await p.click('[data-trip-fold] >> nth=1'); await p.waitForTimeout(100);
    ok(await p.locator('.trip-row', { hasText: 'Socks' }).count() === 1, `${tag}: and opens again`);
    await p.locator('.trip-row', { hasText: 'Pajamas' }).click(); await p.waitForTimeout(80);
    await p.screenshot({ path: `${shots}/${tag}-o19-2-trip.png`, fullPage: true });
    ok(await p.evaluate(() => packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.find(x => x.itemId === 'i1').gotBy.p1) === 1, `${tag}: a tap soon after a hold still counts (S95; it was swallowed)`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(100);

    // Quick add from a trip's page opens on Packing list for that trip (her ask 2026-12-21 7:55 AM)
    await p.click('#quickAdd'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog .library-tab[data-mode=pack][aria-selected=true]').count() === 1 && (await p.locator('.form-dialog').innerText()).includes('Idaho'), `${tag}: Quick add on a trip page opens on Packing list for it`);
    await p.fill('.form-dialog [data-field=name]', 'Snow boots'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(200);
    ok(await p.locator('.trip-row', { hasText: 'Snow boots' }).count() === 1, `${tag}: the item shows on the trip page at once`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    // Organize (like Edit groceries): the kind's items and this trip's, switches, one section open, a master list button to the kind
    await p.click('#view [data-trip-nav=organize]'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => viewParams.tab) === 'organize' && (await p.locator('.view-page-title').last().innerText()) === 'Master list' && (await text()).includes('Idaho · Camping'), `${tag}: Master list opens from the link on Pack, titled with the trip and kind`);
    ok(!(await text()).includes('of each'), `${tag}: Daily items is not on Master list (S112)`);
    // v130 (her design 2026-12-21 4:43-4:51 PM): Meal-Groups-style cards; '<Kind> packing list' (switches) and 'Not this trip' (tick boxes)
    ok(await p.locator('[data-organize-tip] .tip-x').count() === 1 && (await text()).includes('Select which items you want to see in your Idaho packing list.'), `${tag}: a closable tip says what the switches do`);
    ok(await p.locator('.org-card').count() === 4 && await p.locator('.org-item').count() === 0 && await p.locator('[data-trip-search]').count() === 0, `${tag}: Organize's category cards start closed (no search box)`);
    // Search bar always at the top (her ask 2026-12-22 11:39 PM, like Meal Groups'): typing shows matches with their cards open, the X clears
    { const sb = p.locator('[data-action-input=trip-org-search]');
      ok(await sb.count() === 1 && await sb.getAttribute('placeholder') === 'Search items', `${tag}: Organize has a search bar at the top`);
      await sb.click(); await p.keyboard.type('sock'); await p.waitForTimeout(150);
      const shown = await p.locator('.org-item').allInnerTexts();
      ok(shown.length > 0 && shown.every(x => /sock/i.test(x)) && await p.locator('.org-card').count() === 1 && await p.evaluate(() => document.activeElement?.matches('[data-action-input=trip-org-search]')), `${tag}: typing 'sock' shows only matching items in an open card and keeps the box focused (${shown.length})`);
      await sb.fill('zzqq'); await p.waitForTimeout(120);
      ok((await text()).includes('No items match.'), `${tag}: no match says so`);
      await p.locator('.search-line .search-clear').last().click(); await p.waitForTimeout(150);
      ok(await p.locator('[data-action-input=trip-org-search]').inputValue() === '' && await p.locator('.org-card').count() === 4 && await p.locator('.org-card.open').count() === 0, `${tag}: the X clears the search and the cards close again`); }
    const card = n => p.locator(`.org-card:has(.pack-fold-name:text-is("${n}")) [data-trip-setfold]`);
    await card('Clothes').click(); await p.waitForTimeout(100);
    ok(await p.locator('.org-item').count() === 3 && await p.locator('.org-sub').count() === 0 && await p.locator('.org-card.open .pack-fold-head .trip-sec-all').count() === 1, `${tag}: Clothes opens straight on its items, with the all switch in its heading`);
    await card('Gear').click(); await p.waitForTimeout(100);
    ok(await p.locator('.org-card.open').count() === 1 && await p.locator('.org-item', { hasText: 'Socks' }).count() === 0, `${tag}: opening another card closes Clothes`);
    // Opening a card below a long open one keeps it in view (her note 2026-12-21 7:10 PM)
    await p.evaluate(() => commitChange('long', d => { const c = d.packSections.find(s => s.name === 'Clothes').id; for (let i = 0; i < 30; i++) d.packItems.push(touch({ id: 'L' + i, name: `Long ${i}`, sectionId: c, daily: false, who: [] })); d.tripTypes.find(t => t.id === 'k1').itemIds.push(...Array.from({ length: 30 }, (_, i) => 'L' + i)); }));
    await card('Clothes').click(); await p.waitForTimeout(100);
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(80);
    await card('Gear').click(); await p.waitForTimeout(150);
    const gy = await p.locator('.org-card.open').evaluate(e => e.getBoundingClientRect().top);
    ok(gy >= 0 && gy < 450, `${tag}: opening Gear under a long open Clothes keeps Gear's heading on screen (top ${Math.round(gy)})`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    await card('Clothes').click(); await p.waitForTimeout(100);
    const onTrip = () => p.evaluate(() => packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.length);
    const kindHas = id => p.evaluate(id => appData.tripTypes.find(t => t.id === 'k1').itemIds.includes(id), id);
    await p.click(`[aria-label="On this trip: Pajamas"]`); await p.waitForTimeout(100);
    ok(await onTrip() === 5 && !(await p.isChecked(`[aria-label="On this trip: Pajamas"]`)) && await p.locator('.org-item').count() === 3 && await kindHas('i1'), `${tag}: switching off takes it off this trip only; it stays on Camping and in the list`);
    await p.screenshot({ path: `${shots}/${tag}-o19-4-organize.png`, fullPage: true });
    // The name opens a fold-down card (her ask 4:51 PM): details and actions, no pop-up
    await p.locator('.org-item', { hasText: 'Pajamas' }).locator('.trip-set-name').click(); await p.waitForTimeout(100);
    const body = p.locator('.org-card-body');
    ok(await p.locator('.form-dialog').count() === 0 && await body.count() === 1 && (await body.innerText()).includes('How many:') && (await body.innerText()).includes('Trip types: Camping') && await body.locator('[data-org-act=org-edit]').count() === 1 && await body.locator('[data-org-act=org-down]').count() === 0, `${tag}: tapping the name folds down its card: details and Edit item; the switch is what takes it off`);
    await p.screenshot({ path: `${shots}/${tag}-o19-4b-item-card.png` });
    await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    ok(await onTrip() === 6 && await p.isChecked(`[aria-label="On this trip: Pajamas"]`) && await kindHas('i1'), `${tag}: Undo puts it back (page redraws)`);
    if (await body.count()) { await p.locator('.org-item', { hasText: 'Pajamas' }).locator('.trip-set-name').click(); await p.waitForTimeout(80); }
    // A master item that isn't on this trip waits in the same list, switched off (S98)
    await p.evaluate(() => commitChange('more', d => { const c = d.packSections.find(s => s.name === 'Clothes').id; d.packItems.push(touch({ id: 'iX', name: 'Rain jacket', sectionId: c, daily: false, who: [], weather: 'cold' }), touch({ id: 'iY', name: 'Sun hat', sectionId: c, daily: false, who: [], weather: 'warm' })); }));
    ok(await p.locator('[data-trip-has=iX]:not(:checked)').count() === 1 && await p.locator('.org-item').count() === 5 && (await p.locator('.org-card.open .pack-fold-count').innerText()).includes('3 of 5 on'), `${tag}: items that aren't on this trip are in the same list, switched off`);
    await p.locator('[data-trip-has=iX]').click(); await p.waitForTimeout(100);
    ok(await onTrip() === 7 && !(await kindHas('iX')), `${tag}: switching one on puts it on this trip only, not on Camping`);
    await p.locator('.org-item', { hasText: 'Rain jacket' }).locator('[data-org-menu]').last().click(); await p.waitForTimeout(100);
    ok((await p.locator('[data-org-act=org-up]').innerText()).trim() === 'Keep for Camping trips', `${tag}: its card offers Keep for Camping trips`);
    await p.locator('[data-org-act=org-up]').click(); await p.waitForTimeout(120);
    ok(await kindHas('iX') && await onTrip() === 7 && await p.locator('#typeBar').count() === 0, `${tag}: that puts it on Camping, and the bar has nothing left to ask`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(60); await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    // Filter: Weather Cold leaves Sun hat out
    await p.click('[data-trip-action=org-filter]'); await p.waitForTimeout(150);
    ok((await p.locator('.form-dialog .filter-heading').allTextContents()).join() === 'Trip type,Weather,Who it’s for', `${tag}: the filter sheet has Trip type, Weather and Who it's for`);
    await p.click('.form-dialog [data-filter=weather][data-value=cold]'); await p.waitForTimeout(100);
    await p.click('.form-dialog [aria-label="Apply filter"]'); await p.waitForTimeout(150);
    ok(await p.locator('[data-trip-has=iX]').count() === 1 && await p.locator('[data-trip-has=iY]').count() === 0 && (await text()).includes(': Cold.') && await p.locator('.trip-title-row [aria-label="Turn off filter"]').count() === 1, `${tag}: Cold weather hides Sun hat; a line says what's showing; the filter icon shows it's on`);
    await p.click('[data-trip-action=org-clear]'); await p.waitForTimeout(100);
    ok(await p.locator('[data-trip-has=iY]').count() === 1, `${tag}: Clear brings it back`);
    // Bulk: the round button swaps the switches for circles
    await p.click('.trip-title-row [data-trip-action=org-select]'); await p.waitForTimeout(150);
    ok(await p.locator('[data-trip-has]').count() === 0 && await p.locator('[data-org-pick=iX]').count() === 1, `${tag}: the pencil swaps switches for boxes`);
    await p.check('[data-org-pick=iX]'); await p.check('[data-org-pick=iY]'); await p.waitForTimeout(100);
    ok((await p.locator('.trip-sel-bar .sel-action').allInnerTexts()).map(t => t.trim()).join('|') === 'Type|People|Edit|Delete' && await p.evaluate(() => { const b = document.querySelector('.trip-sel-bar').getBoundingClientRect(), x = document.querySelector('#tripPop .form-dialog-panel').getBoundingClientRect(), last = [...document.querySelectorAll('.trip-sel-bar span')].at(-1).getBoundingClientRect(); return b.left >= x.left && b.right <= x.right && x.bottom - b.bottom >= 6 && x.bottom - b.bottom <= 14 && last.right <= b.right - 6 && getComputedStyle(document.querySelector('#tripPop .form-dialog-actions')).display === 'none'; }), `${tag}: picking shows the bar (Add, Type, People, Edit, Delete) above the pop-up's X`);
    { const c = p.locator('[data-org-pickall]').first(), st = () => c.getAttribute('aria-checked'); const a = await st(); await c.click(); await p.waitForTimeout(80); const b = await st(); await c.click(); await p.waitForTimeout(80); const d = await st();
      ok([a, b, d].join() === 'mixed,true,false' && await p.locator('.trip-sel-bar').count() === 0, `${tag}: a section's circle: some, then a tap picks all, another clears (${[a, b, d]})`); await p.check('[data-org-pick=iX]'); await p.check('[data-org-pick=iY]'); await p.waitForTimeout(80); }
    await p.screenshot({ path: `${shots}/${tag}-o19-4c-bulk.png` });
    ok(await p.locator('.trip-sel-bar').boundingBox().then(b => b.width <= 344) && !(await p.locator('.org-item').allInnerTexts()).join().includes('On this trip'), `${tag}: the bar fits, and no row says On this trip (S118)`);
    ok(await p.locator('.trip-title-row .pick-toggle').innerText() === 'Done', `${tag}: Select became Done in the same spot (S120)`);
    await p.goBack(); await p.waitForTimeout(150); ok(await p.locator('#tripPop').count() === 1 && await p.locator('[data-org-pick]').count() === 0 && await p.locator('.pick-toggle').innerText() === 'Select', `${tag}: Back ends picking first, the pop-up stays`);
    await p.click('.trip-title-row [data-trip-action=org-select]'); await p.waitForTimeout(120);
    await p.click('[data-trip-action=org-select] >> nth=0'); await p.waitForTimeout(100);
    ok(await p.locator('[data-trip-has]').count() > 0, `${tag}: tapping it again brings the switches back`);
    // Items only on this trip (her 7:31 PM screenshot: Delete did nothing, no Remove): Delete takes them off
    await p.evaluate(() => commitChange('only', d => { const e = d.events.find(x => x.id === 'tA'); e.packing['2026-12-18'].items.push({ id: 'eOnly', itemId: null, name: 'Credit cards', count: null, got: 0, gotBy: {} }); touch(e); })); await p.waitForTimeout(100);
    const tripHasOnly = () => p.evaluate(() => appData.events.find(x => x.id === 'tA').packing['2026-12-18'].items.some(x => x.id === 'eOnly'));
    const prevOpen = await p.evaluate(() => [...tripScreen.setOpen][0]);
    await p.click('[data-trip-setfold]:has-text("Other")'); await p.waitForTimeout(100);
    await p.click('.trip-title-row [data-trip-action=org-select]'); await p.waitForTimeout(150);
    await p.check('[data-org-pick="entry:eOnly"]'); await p.waitForTimeout(80);
    ok((await p.locator('.trip-sel-bar .sel-action').allInnerTexts()).map(t => t.trim()).join('|') === 'Delete', `${tag}: a trip-only item ticked: the bar reads Remove, Delete (${(await p.locator('.trip-sel-bar .sel-action').allInnerTexts()).join('|')})`);
    await p.click('.trip-sel-bar [data-trip-action=org-bulk-delete]'); await p.waitForTimeout(120);
    ok(!(await tripHasOnly()) && await p.locator('.trip-sel-bar').count() === 0 && (await p.locator('.undo-toast').innerText()).includes('deleted'), `${tag}: Delete takes it off the trip`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    ok(await tripHasOnly(), `${tag}: Undo brings it back`);
    await p.evaluate(() => { const t = viewTrip(); deleteTripOnly(t, ['eOnly']); }); await p.click('[data-trip-action=org-select]'); await p.waitForTimeout(150);
    await p.evaluate(k => { tripScreen.setOpen = new Set([k]); renderView(); }, prevOpen); await p.waitForTimeout(100);
    // Her rule 2026-12-22 8:08-8:09 AM: everything on a trip is in the master list (not its type by itself any more, S98)
    { await p.evaluate(() => commitChange('orphan', d => { const e = d.events.find(x => x.id === 'tA'); e.packing['2026-12-18'].items.push({ id: 'eO2', itemId: null, name: 'Passport wallet', count: null, got: 0, gotBy: {} }); touch(e); }));
      const u0 = await p.evaluate(() => undoStack.length);
      await p.evaluate(() => adoptPackOrphansAll());
      const r = await p.evaluate(() => { const it = appData.packItems.find(i => i.name === 'Passport wallet'), x = packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.find(y => y.id === 'eO2'); return { it: !!it, linked: x?.itemId === it?.id, kind: appData.tripTypes.find(t => t.id === 'k1').itemIds.includes(it?.id), u: undoStack.length }; });
      ok(r.it && r.linked && !r.kind && r.u === u0, `${tag}: an item only on the trip moves into the master list by itself, not onto the trip type (${JSON.stringify(r)})`);
      await p.evaluate(() => packBulkDelete([appData.packItems.find(i => i.name === 'Passport wallet').id]));
      ok(await p.evaluate(() => !packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.some(y => y.id === 'eO2')), `${tag}: deleting a master item takes it off trips that aren't over`);
      ok(await p.locator('[data-trip-addq],[data-trip-action=add-typed]').count() === 0, `${tag}: no Add an item row on Master list (S106)`);
      await p.click('#quickAdd'); await p.waitForTimeout(150); await p.fill('.form-dialog [data-field=name]', 'Travel pillow');
      await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
      const r2 = await p.evaluate(() => { const it = appData.packItems.find(i => i.name === 'Travel pillow'); return { it: !!it, kind: !!it && appData.tripTypes.find(t => t.id === 'k1').itemIds.includes(it.id), on: !!it && packList(appData.events.find(e => e.id === 'tA'), '2026-12-18').items.some(y => y.itemId === it.id) }; });
      ok(r2.it && !r2.kind && r2.on, `${tag}: the + on Master list makes a master item, on this trip and not on its type (${JSON.stringify(r2)})`);
      await p.evaluate(() => undoChange()); await p.waitForTimeout(100); }
    // Edit from the bar on a trip: Weather Warm takes a not-yet-packed item off this cold trip
    const n7 = await onTrip();
    await p.evaluate(() => openPackBulkEdit(['i1'], renderView, { eventId: 'tA', start: '2026-12-18' })); await p.waitForTimeout(120);
    await p.click('.form-dialog [data-weather=warm]'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
    ok(await onTrip() === n7 - 1 && !(await p.isChecked(`[aria-label="On this trip: Pajamas"]`)), `${tag}: Edit > Weather Warm switches Pajamas off this December trip`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    ok(await onTrip() === n7, `${tag}: one Undo puts it back`);
    await p.click(`[aria-label="On this trip: Rain jacket"]`); await p.waitForTimeout(120); ok(await onTrip() === 7, `${tag}: Rain jacket switched on`);
    // The section switch (three states) over the top part
    const secState = () => p.getAttribute('[data-trip-secall] >> nth=0', 'data-state');
    await p.click(`[aria-label="On this trip: Pajamas"]`); await p.waitForTimeout(100);
    ok(await onTrip() === 6 && await secState() === 'mixed', `${tag}: its switch shows the middle dot`);
    ok(await p.locator('.org-card [data-trip-secname]').count() === 0 && await p.locator('.trip-title-row [data-trip-action=org-select]').count() === 1, `${tag}: the tick box sits by the title; no pencil on the sections`);
    await p.click('.trip-title-row [data-trip-action=org-select]'); await p.waitForTimeout(80); await p.click('[data-trip-action=org-sections]'); await p.waitForTimeout(150);
    ok((await p.locator('.form-dialog').getAttribute('aria-label')) === 'Edit sections' && await p.locator('.form-dialog .group-pick-add[aria-label="New section"]').count() === 1 && (await p.locator('.form-dialog [data-section-row]').first().innerText()).startsWith('Clothes ('), `${tag}: it opens Edit sections: each section with its count, a + for a new one`);
    await p.locator('.form-dialog [data-section-row]').first().click(); await p.waitForTimeout(120);
    ok((await p.locator('.form-dialog').last().getAttribute('aria-label')) === 'Edit section', `${tag}: tapping one opens Edit section`);
    await p.goBack(); await p.waitForTimeout(100); await p.goBack(); await p.waitForTimeout(120);
    await p.click('[data-trip-action=org-select]'); await p.waitForTimeout(80); await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 8 && await secState() === 'on', `${tag}: from the mix, the switch turns all on`);
    await p.click('[data-trip-secall] >> nth=0'); await p.waitForTimeout(100);
    ok(await onTrip() === 3 && await secState() === 'off' && await p.locator('[data-trip-has=i1]').count() === 1, `${tag}: on -> all off in one step (Camping items still listed)`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    ok(await onTrip() === 8, `${tag}: each switch tap is one Undo step`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(60); await p.evaluate(() => undoChange()); await p.waitForTimeout(60); await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    // S85: what is added starts in the section open on the page (Organize and Pack); none open, or a search over several, keeps the first
    { const picked = () => p.locator('.form-dialog [data-field=section]').innerText().then(s => s.trim());
      const first = await p.evaluate(() => packSections(appData)[0].name);
      const quick = async () => { await p.click('#quickAdd'); await p.waitForTimeout(150); const s = await picked(); await p.goBack(); await p.waitForTimeout(150); return s; };
      const was = await p.locator('.org-card.open').getAttribute('data-org-card');
      const card = async key => { await p.click(`[data-trip-setfold="${key}"]`); await p.waitForTimeout(100); };
      const keys = await p.locator('.org-card').evaluateAll(c => c.map(x => [x.dataset.orgCard, x.querySelector('.pack-fold-name').textContent]));
      for (const [key, name] of keys) { if (!await p.locator(`.org-card.open[data-org-card="${key}"]`).count()) await card(key); ok(await quick() === name, `${tag}: Quick add on Organize starts in the open section (${name})`); }
      const [lastKey, lastName] = keys.at(-1);
      await p.click('#quickAdd'); await p.waitForTimeout(150); await p.fill('.form-dialog [data-field=name]', 'Bear spray'); await p.screenshot({ path: `${shots}/${tag}-s85-quick-add.png` });
      await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(200);
      ok(await p.evaluate(k => (appData.packItems.find(i => i.name === 'Bear spray').sectionId || 'other') === k, lastKey) && await p.locator('.org-card.open .org-item', { hasText: 'Bear spray' }).count() === 1, `${tag}: it saves there and shows in the open card`);
      await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
      await card(lastKey); ok(await p.locator('.org-card.open').count() === 0 && await quick() === first, `${tag}: with every section closed, Quick add starts on ${first} as before`);
      await p.click('#tripPop [data-dialog-act=cancel]'); await p.waitForTimeout(200); 
      const packKeys = await p.locator('.pack-fold-toggle[data-trip-fold]').evaluateAll(b => b.map(x => [x.dataset.tripFold, x.querySelector('.pack-fold-name').textContent]));
      for (const [key, name] of packKeys) { const b = p.locator(`.pack-fold-toggle[data-trip-fold="${key}"]`); if (await b.getAttribute('aria-expanded') !== 'true') await b.click(); await p.waitForTimeout(80); ok(await quick() === name, `${tag}: Quick add on Pack starts in the open section (${name})`); }
      await p.click('#view [data-trip-nav=organize]'); await p.waitForTimeout(150);
      if (was && !await p.locator(`.org-card.open[data-org-card="${was}"]`).count()) await card(was); }
    // S87: More options when adding: trip kinds (this trip's on), how many, who, weather; closed to start, guesses until she picks
    { const q = p.locator('.form-dialog').last(), f = s => q.locator(s), set = () => f('[data-more-set]').textContent(), item = n => p.evaluate(n => { const i = appData.packItems.find(i => i.name === n); return i && { daily: i.daily, who: i.who, weather: i.weather || '', always: !!i.always, kinds: appData.tripTypes.filter(t => t.itemIds.includes(i.id)).map(t => t.name).join() }; }, n);
      const save = async () => { await f('[data-dialog-act=save]').click(); await p.waitForTimeout(200); }, undo = async () => { await p.evaluate(() => undoChange()); await p.waitForTimeout(100); };
      await p.evaluate(long => commitChange('kind', d => { d.tripTypes.push(touch({ id: 'k9', name: long, itemIds: [], learnedFrom: null, notes: [] })); }), LONG_TRIP);
      const base = await p.evaluate(() => JSON.stringify([appData.packItems, appData.tripTypes, appData.events]));
      await p.click('#quickAdd'); await p.waitForTimeout(150);
      ok(!await f('[data-more]').evaluate(d => d.open) && await set() === '', `${tag}: More options starts closed with no trip type picked (S98)`);
      await f('[data-field=name]').fill('Wool socks'); ok((await set()).includes('1 per day'), `${tag}: the guess follows the name (${await set()})`);
      await f('[data-field=name]').fill('Bear spray'); await p.screenshot({ path: `${shots}/${tag}-s87-closed.png` });
      await f('[data-more] summary').click(); await p.waitForTimeout(500);
      ok(!await f('[data-new-kind=k1]').isChecked() && !await f('[data-new-kind=k9]').isChecked() && await f('[data-per=false]').isChecked(), `${tag}: no trip type is on, Per trip`);
      await p.screenshot({ path: `${shots}/${tag}-s87-open.png` });
      await f('[data-new-kind=k9]').check(); await f('[data-per=true]').click(); await f('[data-who-person=p2]').check(); await f('[data-weather=warm]').click();
      await p.waitForTimeout(100); await p.screenshot({ path: `${shots}/${tag}-s87-open2.png` });
      ok(await q.locator('.form-dialog-body').evaluate(b => b.scrollWidth <= b.clientWidth + 1), `${tag}: nothing pokes out sideways with a long kind name`);
      await f('.library-tab[data-mode=task]').click(); await f('.library-tab[data-mode=pack]').click(); await p.waitForTimeout(80);
      ok(await f('[data-more]').evaluate(d => d.open) && await f('[data-new-kind=k9]').isChecked() && await f('[data-who-person=p2]').isChecked(), `${tag}: switching tabs keeps the picks`);
      await save();
      const b = await item('Bear spray');
      ok(b && b.daily && b.who.join() === 'p2' && b.weather === 'warm' && b.kinds === LONG_TRIP, `${tag}: all four save with the item, and the trip's kind stays off (${JSON.stringify(b)})`);
      ok(await p.evaluate(() => { const i = appData.packItems.find(i => i.name === 'Bear spray').id; return Object.values(appData.events.find(e => e.id === 'tA').packing)[0].items.some(x => x.itemId === i); }), `${tag}: and it is on this trip`);
      await undo(); ok(await p.evaluate(() => JSON.stringify([appData.packItems, appData.tripTypes, appData.events])) === base, `${tag}: one Undo takes it all back`);
      await p.click('#quickAdd'); await p.waitForTimeout(150); await f('[data-field=name]').fill('Bear spray'); await f('[data-more] summary').click(); await f('[data-new-always]').check(); await p.goBack(); await p.waitForTimeout(150);
      ok(await p.evaluate(() => JSON.stringify([appData.packItems, appData.tripTypes, appData.events])) === base, `${tag}: Back saves nothing`);
      await p.click('#quickAdd'); await p.waitForTimeout(150); await f('[data-field=name]').fill('Bear spray'); await save();
      const u = await item('Bear spray'); ok(u.kinds === '' && !u.daily && !u.who.length && !u.weather && !u.always, `${tag}: untouched, an item is added just as before (${JSON.stringify(u)})`); await undo();
      await p.click('#quickAdd'); await p.waitForTimeout(150); await f('[data-field=name]').fill('socks'); ok(await f('[data-new-more]').isHidden(), `${tag}: an item already on the master list has no More options`); await p.goBack(); await p.waitForTimeout(150);
      await p.click('#quickAdd'); await p.waitForTimeout(150); await p.fill('.form-dialog [data-field=name]', 'Bear spray');
      await f('[data-more] summary').click(); await f('[data-new-always]').check(); await f('[data-weather=cold]').click(); await save();
      { const c = await item('Bear spray'); ok(c?.always && c.weather === 'cold' && c.kinds === `Camping,${LONG_TRIP}`, `${tag}: Every trip and Cold save too (${JSON.stringify(c)})`); await undo(); }
      // The master list's Add items: for each new line; its Weather buttons did nothing before
      await p.evaluate(() => openPackItemDialog(null, null, renderView, null, 'k1')); await p.waitForTimeout(150);
      await f('[data-field=names]').fill('Flip flops\nLantern\nSocks'); await f('[data-more] summary').click(); await p.waitForTimeout(400); await p.screenshot({ path: `${shots}/${tag}-s87-master.png` });
      await f('[data-weather=warm]').click(); await f('[data-new-kind=k9]').check(); const socks = await item('Socks'); await save();
      const l = await item('Lantern'), fl = await item('Flip flops');
      ok(l.weather === 'warm' && fl.weather === 'warm' && l.kinds.includes('Camping') && l.kinds.includes(LONG_TRIP) && JSON.stringify(await item('Socks')) === JSON.stringify(socks), `${tag}: Add items gives every new line the picks and leaves Socks alone`); await undo();
      ok(await p.evaluate(() => JSON.stringify([appData.packItems, appData.tripTypes, appData.events])) === base, `${tag}: and undoes in one step`); await undo(); }
    // Edit item from the card; a change for this trip offers Save to master list
    await p.locator('.org-item', { hasText: 'Socks' }).locator('.trip-set-name').click(); await p.waitForTimeout(100);
    await p.click('[data-org-act=org-edit]'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit item' && await p.isChecked('.form-dialog [data-field=to-master]') && await p.locator('.pack-who-col').count() === 2, `${tag}: Edit item opens with Update master list on (Who is it for: Adults and Kids)`);
    await p.uncheck('.form-dialog [data-field=to-master]'); await p.fill('.form-dialog [data-field=item-name]', 'Wool socks'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(200);
    ok((await p.locator('.org-item', { hasText: 'Wool socks' }).innerText()).includes('Changed for this trip') && !(await p.evaluate(() => appData.packItems.some(i => i.name === 'Wool socks'))), `${tag}: a trip-only change, marked Changed for this trip`);
    if (!(await p.locator('[data-org-act=org-saveover]').count())) { await p.locator('.org-item', { hasText: 'Wool socks' }).locator('.trip-set-name').click(); await p.waitForTimeout(100); }
    await p.click('[data-org-act=org-saveover]'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => appData.packItems.some(i => i.name === 'Wool socks')) && (await text()).includes('saved to your master list'), `${tag}: Save to master list saves it`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80); await p.evaluate(() => undoChange()); await p.waitForTimeout(120);
    // Daily items is in the trip's own window, not on Master list (S112)
    { const daily = () => p.evaluate(() => { const l = packList(appData.events.find(e => e.id === 'tA'), appData.events.find(e => e.id === 'tA').date); return [l.daily, l.dailyDays].join(); }), was = await daily(), days = await p.evaluate(() => tripDays(appData.events.find(e => e.id === 'tA')));
      const line = () => p.locator('.form-dialog [data-field=pack-daily]').innerText(), steps = () => p.evaluate(() => undoStack.length), n0 = await steps();
      ok(!(await p.locator('#tripPop .trip-title-row, #tripPop .trip-dates').allInnerTexts()).join(' ').includes('of each'), `${tag}: Master list's top line has no Daily items`);
      await p.evaluate(() => { const e = appData.events.find(e => e.id === 'tA'); openEventDialog(e, e.date, renderView); }); await p.waitForTimeout(200);
      await p.click('.form-dialog [data-field=pack-daily]'); await p.waitForTimeout(150); const top = p.locator('.form-dialog').last();
      ok(await top.getAttribute('aria-label') === 'Daily items', `${tag}: Daily items in the trip's window opens the question`);
      await top.locator('[data-per=true]').check(); await top.locator('[data-field=many]').fill('2'); await top.locator('[data-dialog-act=save]').click(); await p.waitForTimeout(200);
      ok((await line()).includes(`${days * 2} of each`) && (await line()).includes('2 per day') && await daily() === was, `${tag}: the window shows ${await line()}; nothing is saved yet`);
      await p.locator('.form-dialog').last().locator('.trip-filters').screenshot({ path: `${shots}/${tag}-s112-trip-window.png` });
      await p.locator('.form-dialog [data-dialog-act=save]').click(); await p.waitForTimeout(250);
      ok(await daily() === `${days * 2},${days}` && await steps() === n0 + 1, `${tag}: the check saves it with the trip in one step`);
      await p.evaluate(() => undoChange()); await p.waitForTimeout(100); ok(await daily() === was, `${tag}: and Undo brings the old number back`);
      const longer = await p.evaluate(() => { const e = JSON.parse(JSON.stringify(appData.events.find(e => e.id === 'tA'))), d = { ...e, endDate: addDays(e.endDate, 2), pack: tripPackDraft(e, e.date) }; const x = tripDailyDraft(d, e); return dailyTotal(x.pick, x.days) === x.pick.qty * (x.pick.perDay ? x.days : 1) && x.days === rangeDays(e) + 2; });
      ok(longer, `${tag}: a longer trip counts by its new length`); }
    await p.click('#quickAdd'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog .library-tab[data-mode=pack][aria-selected=true]').count() === 1, `${tag}: Quick add on Organize opens on Packing list too`);
    await p.goBack(); await p.waitForTimeout(150);

    // Prep: switches; a flipped one gets the master list button
    await p.click('#tripPop [data-dialog-act=cancel]'); await p.waitForTimeout(200); await p.click('#view .library-tab[data-trip-nav=prep]'); await p.waitForTimeout(150);
    ok(await p.locator('#view [data-prep-tick]').count() > 0 && await p.locator('#view [data-trip-prep-on]').count() === 0, `${tag}: Trip prep has boxes to check off (S116)`);
    await p.click('#view [data-trip-nav=jobs]'); await p.waitForTimeout(200);
    await p.locator('#tripPop [data-trip-setfold]').first().click(); await p.waitForTimeout(120);
    ok((await p.locator('.view-page-title').last().innerText()) === 'Master list' && await p.locator('[data-trip-prep-on]').count() > 0 && await p.locator('#tripPop .done-check').count() === 0, `${tag}: its Master list has switches, no tick boxes`);
    const first = p.locator('[data-trip-prep-on] >> nth=0'), id = await first.getAttribute('data-trip-prep-on');
    await first.click(); await p.waitForTimeout(100);
    ok(await p.locator('#tripPop .org-card').count() >= 1 && await p.locator('#tripPop .org-card.open').count() === 1 && await p.locator('#tripPop .org-card.open .trip-sec-all').count() === ((await p.locator('#tripPop .org-card.open [data-trip-prep-on]').count()) > 1 ? 1 : 0), `${tag}: Prep looks like Organize: a card per when, one open, an all on / off switch only over two or more jobs`);
    ok(await p.evaluate(id => eventPrepAll(appData, appData.events.find(e => e.id === 'tA')).find(x => x.prep.id === id).hidden, id), `${tag}: a switch takes a job off this trip`);
    ok(await p.locator('[data-prep-menu], #tripPop .org-menu').count() === 0 && await p.locator('[data-trip-prepq]').count() === 0 && await p.locator('#view [data-master-list]').count() === 0, `${tag}: no chevrons, no Add a job box, no master list link (her note 2:55 PM)`);
    { const withMin = await p.evaluate(() => eventPrepAll(appData, appData.events.find(e => e.id === 'tA')).find(x => x.prep.minutes)?.prep);
      if (withMin) ok((await p.locator(`[data-trip-prep="${withMin.id}"]`).count() === 0) || (await p.locator(`[data-trip-prep="${withMin.id}"] .plan-task-minutes`).innerText()) === `${withMin.minutes} min`, `${tag}: minutes show beside the job's name`); }
    await p.screenshot({ path: `${shots}/${tag}-o19-5-prep.png`, fullPage: true });
    await p.evaluate(() => undoChange()); await p.waitForTimeout(100);
    // The + adds a job, saved to the master list (her note: this page is essentially the master list)
    await p.click('#quickAdd'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Add prep task', `${tag}: the + on Prep opens Add prep task`);
    await p.fill('.form-dialog [data-prep=name]', 'Charge the camera'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(200);
    const cam = await p.evaluate(() => prepListFor(appData, 'trip').prep.find(x => x.name === 'Charge the camera')?.id);
    ok(!!cam && await p.locator('.trip-prep', { hasText: 'Charge the camera' }).count() === 1, `${tag}: the new job goes into Before each trip and shows here`);
    // A tap on a job's name opens it; Delete takes it out of the master list
    await p.click(`[data-trip-prep="${cam}"]`); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit prep task', `${tag}: tapping a job opens Edit prep task`);
    await p.fill('.form-dialog [data-prep=minutes]', '12'); await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(200);
    ok(await p.evaluate(id => prepListFor(appData, 'trip').prep.find(x => x.id === id).minutes === 12, cam) && (await p.locator(`[data-trip-prep="${cam}"]`).innerText()).includes('12 min'), `${tag}: an edit saves to the master list and the minutes show`);
    await p.click(`[data-trip-prep="${cam}"]`); await p.waitForTimeout(150);
    await p.click('.form-dialog [data-dialog-act=delete], .form-dialog [aria-label="Delete prep task"]'); await p.waitForTimeout(200);
    if (await p.locator('.form-dialog').count()) { await p.locator('.form-dialog').last().getByRole('button', { name: /delete/i }).last().click(); await p.waitForTimeout(200); }
    ok(await p.evaluate(id => !prepListFor(appData, 'trip').prep.some(x => x.id === id), cam) && await p.locator('.trip-prep', { hasText: 'Charge the camera' }).count() === 0, `${tag}: Delete takes it out of the master list`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80); await p.evaluate(() => undoChange()); await p.waitForTimeout(80); await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    // Open the group with the most jobs, so its all on / off switch shows
    await p.evaluate(() => { const ev = appData.events.find(e => e.id === 'tA'), all = eventPrepAll(appData, ev).map(x => ({ days: Math.max(0, Number(x.prep.daysBefore) || 0) }));
      const best = PREP_GROUPS.map(g => [g[0], all.filter(g[2]).length]).sort((a, b) => b[1] - a[1])[0][0]; tripScreen.setOpen = new Set([best]); renderView(); });
    await p.waitForTimeout(100);
    { const card = p.locator('#tripPop .org-card.open'), n = await card.locator('[data-trip-prep-on]').count(); ok(n > 1, `${tag}: a group with ${n} jobs`); {
      await card.locator('.trip-sec-all').click(); await p.waitForTimeout(100);
      const st = await card.locator('.trip-sec-all').getAttribute('data-state'), on = await card.locator('[data-trip-prep-on]:checked').count();
      await card.locator('.trip-sec-all').click(); await p.waitForTimeout(100);
      const on2 = await card.locator('[data-trip-prep-on]:checked').count();
      ok((st === 'on' && on === n && on2 === 0) || (st === 'off' && on === 0), `${tag}: the card's switch turns all its jobs on, then off (${st} ${on}/${n} ${on2})`);
      await p.evaluate(() => undoChange()); await p.waitForTimeout(80); if (st === 'on') { await p.evaluate(() => undoChange()); await p.waitForTimeout(80); } } }

    await p.click('#tripPop [data-dialog-act=cancel]'); await p.waitForTimeout(200);
    // Notes: the kind's notes
    await p.click('#view .library-tab[data-trip-nav=notes]'); await p.waitForTimeout(150);
    ok((await text()).includes('For every Camping trip') && (await text()).includes('We needed more covers'), `${tag}: Notes shows the Camping notes`);
    await p.screenshot({ path: `${shots}/${tag}-o19-6-notes.png`, fullPage: true });
    // The tabs share one step, so Back leaves packing
    await p.goBack(); await p.waitForTimeout(120);
        ok((await view())[0] === 'today' && (await p.locator('#bottomNav .nav-btn').allInnerTexts()).map(x => x.trim()).join() === 'Today,This Week,Tasks,Restock,Pack', `${tag}: Back goes from Notes straight to Today; Pack stays in the bar`);
    ok(await p.evaluate(() => history.state?.taskPlannerView === 'today'), `${tag}: back through history`);

    // A trip with nothing on it; a trip with no kind
    await p.evaluate(() => openTripPage('tB')); await p.waitForTimeout(150);
    ok((await text()).includes('Nothing to pack yet') && await p.locator('#view [data-trip-nav=organize]').count() === 1, `${tag}: an empty list offers Choose items from your master list`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= 360), `${tag}: a long trip name wraps (no sideways scroll)`);
    await p.screenshot({ path: `${shots}/${tag}-o19-7-long.png`, fullPage: true });
    await p.click('#view [data-trip-nav=organize]'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => viewParams.tab) === 'organize' && (await text()).includes('packing list.') && await p.locator('.org-card').count() > 0, `${tag}: Organize on a trip with nothing shows the note and the master list`);
    ok(await p.locator('.org-card').count() >= 4 && await p.locator('.org-item').count() === 0, `${tag}: a trip with no type shows the whole master list in cards`);
    await p.locator('.org-card:has(.pack-fold-name:text-is("Clothes")) [data-trip-setfold]').click(); await p.waitForTimeout(100);
    ok(await p.locator('.org-card.open [data-trip-has]').count() >= 3 && await p.locator('.org-card.open [data-trip-has]:checked').count() === 0 && await p.locator('.trip-title-row [data-trip-action=org-select]').count() === 1 && await p.locator('.org-card.open .pack-pick-here').count() === 0, `${tag}: its items have switches (all off), and Select is at the top`);
    await p.screenshot({ path: `${shots}/${tag}-o19-8-nokind.png` });
    await p.click('#tripPop [data-dialog-act=cancel]'); await p.waitForTimeout(200); await p.click('#view .library-tab[data-trip-nav=notes]'); await p.waitForTimeout(150);
    ok((await text()).includes('Pick a trip type to keep notes') && await p.locator('[data-trip-action=edit-trip]').count() === 1, `${tag}: Notes on a trip with no kind says to pick one`);
    await p.click('[data-trip-action=edit-trip]'); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit trip' && await p.locator('.form-dialog .trip-filters').count() === 1, `${tag}: it opens the trip's window, with Create packing list`);
    await p.goBack(); await p.waitForTimeout(150);
    await p.evaluate(() => openPacking()); await p.waitForTimeout(250);

    // Plan ahead: a trip row opens the trip's window; its suitcase opens Pack
    await p.click('#bottomNav [data-view=week]'); await p.waitForTimeout(100);
    await p.click('[data-action=plan-ahead]'); await p.waitForTimeout(150);
    const ta = p.locator('.form-dialog [data-coming] .cal-event-wrap', { hasText: 'Idaho' });
    ok(await ta.locator('[data-pack-trip=tA]').count() === 1, `${tag}: a trip row in Plan ahead has a suitcase`);
    await p.screenshot({ path: `${shots}/${tag}-o19-8-plan-ahead.png` });
    await ta.locator('.cal-event').click(); await p.waitForTimeout(200);
    const dlg = p.locator('.form-dialog >> nth=-1');
    ok(await dlg.getAttribute('aria-label') === 'Edit trip' && (await dlg.locator('.trip-filters-title').innerText()) === 'Create packing list', `${tag}: tapping the trip opens its window with Create packing list`);
    ok((await dlg.locator('.trip-filters .cal-section-title').allInnerTexts()).join() === 'Start from another trip,Trip type (optional),Weather,Who’s going,Daily items' && (await dlg.locator('[data-field=pack-kind]').innerText()).includes('Camping') && (await dlg.locator('[data-field=pack-weather]').innerText()).includes('Cold (guessed from the dates)') && (await dlg.locator('[data-field=pack-who]').innerText()).includes('Everyone'), `${tag}: the choices, Start from another trip first and Daily items last, showing this trip's`);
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
    // Trip type (optional): a dropdown with the kinds (no 'No kind' row, her ask 2026-12-21 4:28 PM) and a + at the top right; the pencil edits the kind
    await p.locator('.form-dialog [data-coming] .cal-event', { hasText: 'Idaho' }).click(); await p.waitForTimeout(200);
    await p.click('.form-dialog >> nth=-1 >> [data-field=pack-kind]'); await p.waitForTimeout(150);
    const opts = await p.locator('.choice-option').allInnerTexts();
    ok(!opts.includes('No kind') && opts.includes('Camping') && (await p.locator('.form-dialog >> nth=-2 >> .trip-filters .cal-section-title').nth(1).innerText()) === 'Trip type (optional)' && await p.locator('.form-dialog .group-pick-add[aria-label="New trip type"]').count() === 1, `${tag}: Trip type (optional) lists the kinds, no 'No kind' row, with a + (${opts.join(' / ')})`);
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
    ok(await p.locator('.form-dialog >> nth=-1').getAttribute('aria-label') === 'Edit trip type', `${tag}: the pencil on Trip kind opens Edit trip kind`);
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
    await p.click('.form-dialog >> nth=-1 >> [data-field=dates]'); await p.waitForTimeout(120); await p.click('.form-dialog >> nth=-1 >> .cal-day[data-date="2026-12-19"]'); await p.click('.form-dialog >> nth=-1 >> [aria-label="Use these dates"]'); await p.waitForTimeout(100);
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
    ok((await view())[0] === 'trip' && (await p.locator('.view-page-title').last().innerText()) === 'Idaho', `${tag}: the Pack row's suitcase opens Pack`);
    await p.evaluate(() => { const b = Object.assign(document.createElement('button'), { type: 'button' }); b.dataset.action = 'edit-event'; b.dataset.eventId = 'tA'; b.dataset.start = '2026-12-18'; showView('today'); document.getElementById('view').append(b); b.click(); }); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Edit trip', `${tag}: a trip on Today's calendar opens the trip's window`);
    await p.goBack(); await p.waitForTimeout(100);
    // No trip coming: the suitcase offers to add one, and the Pack button goes
    await p.evaluate(() => commitChange('no trips', d => { d.events = d.events.filter(e => e.kind !== 'trip' || tripEndOf(e, e.date) < '2026-12-16'); }));
    await p.evaluate(() => openPacking()); await p.waitForTimeout(150);
    ok((await text()).includes('No trips coming up') && await p.locator('[data-trip-action=add-trip]').count() === 1 && await p.locator('#bottomNav [data-view=trip]').count() === 0, `${tag}: with no trip coming, the page offers Add a trip and the bar has no Pack`);
    await p.click('[data-trip-action=add-trip]'); await p.waitForTimeout(300);
    ok(await p.locator('.form-dialog').getAttribute('aria-label') === 'Add to the calendar' && await p.locator('.form-dialog .trip-filters').count() === 1, `${tag}: and its button opens a new trip`);
    await ctx.close();
    ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
  }
  // v126 starter kinds and items (her pick A, 2026-12-21 3:07 PM) and the Every trip tag
  for (const file of ['test.html', 'index.html']) {
    const tag = file.replace('.html', '') + ' starters';
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/${file}`);
    await p.evaluate(() => openPacking()); await p.waitForTimeout(150);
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
    await p.evaluate(() => { tripScreen.setOpen = new Set(['pack-gear']); tripScreen.orgMenu = appData.packItems.find(i => i.name === 'Tent').id; renderView(); }); await p.waitForTimeout(100);
    ok(await p.locator('[aria-label="On this trip: Tent"]').count() === 1 && (await p.locator('.org-card-body').innerText()).includes('Every trip'), `${tag}: an Every trip item shows in the Beach packing list; its card says Every trip`);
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
    await p.evaluate(() => openPacking()); await p.waitForTimeout(150);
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
    ok(cleared && await p.locator('.form-dialog').count() === 1 && (await p.locator('.form-dialog [data-field=pack-kind]').innerText()).trim() === 'Choose a type', `${tag}: tapping the picked kind again clears it; the box says Choose a kind`);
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
  for (const m of ['manifest.webmanifest', 'manifest-test.webmanifest']) { const j = JSON.parse(fs.readFileSync(path.join(root, m), 'utf8')); ok(j.shortcuts?.[0]?.name === 'Packing' && j.shortcuts[0].url.endsWith('?view=packing'), `${m}: has the Packing shortcut`); ok(j.shortcuts[0].icons.every(i => fs.existsSync(path.join(root, i.src)) && !j.icons.some(a => a.src === i.src)), `${m}: the shortcut has its own icon file (Chrome blanks a shared one)`); }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
