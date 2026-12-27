/* Checks for S98 (her asks 2026-12-27 10:36-10:50 AM): Organize shows one list per section with switches (on = on this trip),
   the eye, and the bar (or its small pill) that asks to update or save the trip type. S100 (her marked picture 11:38 AM): no Master list row, and the bar only offers to add. Both app files, 360px, fixed clock.
   Run from the repo root: node tests/organize_check.js */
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
      const it = (id, name, more = {}) => d.packItems.push(touch({ id, name, sectionId: 'pack-gear', daily: false, who: [], ...more }));
      it('a', 'Tent'); it('b', 'Lantern', { always: true }); it('c', 'Stove'); it('e', 'Chairs'); it('w', 'Sun shade', { weather: 'warm' }); it('x', 'Kayak');
      d.tripTypes.push(touch({ id: 'k1', name: 'Road trip', itemIds: ['a', 'c', 'e', 'w'], learnedFrom: null, notes: [] }), touch({ id: 'k2', name: 'Beach', itemIds: ['w'], learnedFrom: null, notes: [] }));
      const en = (id, more = {}) => ({ id: 'e' + id, itemId: id, name: d.packItems.find(i => i.id === id).name, count: null, got: 0, gotBy: {}, ...more });
      // Tent is packed and changed for this trip; Chairs is off it from before (an old difference); Sun shade is off for the weather
      const trip = (id, name, date, typeId, items) => d.events.push(touch({ id, kind: 'trip', name, date, endDate: date, repeat: 'none', done: {}, extraPrep: [], packing: { [date]: { typeId, daily: 1, dailyDays: 1, items } } }));
      trip('t', 'Idaho', '2026-12-18', 'k1', [en('a', { count: 3, got: 2, over: { name: 'Big tent' } }), en('b'), en('c'), { id: 'only', itemId: null, name: 'Gift', tripOnly: true, own: { sectionId: 'pack-gear', daily: false, who: [] }, count: null, got: 1, gotBy: {} }]);
      trip('t2', 'Later', '2027-01-18', 'k1', [en('a')]); trip('t3', 'One-off', '2027-02-18', null, [en('b')]);
    }); openTripPage('t', '2026-12-18', { tab: 'organize' }); });
    await p.waitForTimeout(200);
    const q = () => p.locator('.form-dialog').last(), f = s => q().locator(s), wait = (n = 150) => p.waitForTimeout(n), bar = p.locator('#typeBar');
    const save = async () => { await f('[data-dialog-act=save]').click(); await wait(200); }, undo = async () => { await p.evaluate(() => undoChange()); await wait(); }, steps = () => p.evaluate(() => undoStack.length);
    const sw = id => p.locator(`[data-trip-has="${id}"]`), tap = async id => { await sw(id).click(); await wait(); }, type = (id = 'k1') => p.evaluate(id => [...appData.tripTypes.find(t => t.id === id).itemIds].sort().join(''), id);
    const list = (id = 't', s = '2026-12-18') => p.evaluate(([id, s]) => packList(appData.events.find(e => e.id === id), s), [id, s]), say = async () => await bar.count() ? (await bar.innerText()).replace(/\s+/g, ' ').trim() : '';
    const rest = await p.evaluate(() => JSON.stringify([appData.tripTypes, appData.events.slice(1)]));

    // The list, the note and the eye
    ok((await p.locator('.view-page-title').last().innerText()) === 'Master list' && (await p.locator('[data-organize-tip]').innerText()).includes('Select which items you want to see in your Idaho packing list.'), `${tag}: the note uses her words`);
    ok((await p.locator('.org-card .pack-fold-count').innerText()).trim() === '4 of 7 on', `${tag}: a closed section counts what is on the trip`);
    ok(await say() === '', `${tag}: old differences don't bring up the bar by themselves`);
    await p.click('[data-trip-setfold=pack-gear]'); await wait();
    ok((await p.locator('.org-sub .section-label').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).join() === 'Only this trip (1 of 1)' && await p.locator('.org-card.open .pack-fold-head .trip-sec-all').count() === 1 && await p.locator('[data-trip-has][role=switch]').count() === 7, `${tag}: items right under the section, then Only this trip; the all switch is in the heading`);
    await p.click('[data-organize-tip] .tip-x'); await wait(); ok(await p.locator('.trip-title-row .tip-restore').isVisible(), `${tag}: closing the note leaves the i by the title`);
    await p.click('.trip-title-row .tip-restore'); await wait(); ok(await p.locator('[data-organize-tip]').isVisible(), `${tag}: and the i brings it back`);
    const names = () => p.locator('.org-item .trip-set-name span').allInnerTexts().then(a => a.join()), order = await names();
    await p.click('[data-trip-action=org-hide]'); await wait(); ok(await names() === 'Chairs,Kayak,Sun shade' && await p.locator('.org-card .trip-sec-all').count() === 0, `${tag}: the eye hides what is on the trip (${await names()})`);
    await p.fill('[data-action-input=trip-org-search]', 'tent'); await wait(); ok(await names() === 'Big tent', `${tag}: a search still finds a hidden item`); await p.fill('[data-action-input=trip-org-search]', ''); await wait();
    await p.reload(); await wait(300); await p.evaluate(() => { openTripPage('t', '2026-12-18', { tab: 'organize' }); }); await wait(); await p.click('[data-trip-setfold=pack-gear]'); await wait();
    ok(await names() === 'Chairs,Kayak,Sun shade' && await p.locator('[data-trip-action=org-hide]').getAttribute('aria-pressed') === 'true', `${tag}: the eye is remembered after a reload`);
    await p.click('[data-trip-action=org-hide]'); await wait(); ok(await names() === order, `${tag}: and shows them again`);

    // S114: picking several. The tick box on the open section picks only there; picks stay through a search, a filter and other sections
    { const title = () => p.locator('#tripPop .view-page-title').innerText(), pick = id => p.locator(`[data-org-pick="${id}"]`), picks = () => p.evaluate(() => [...tripScreen.picked].sort().join());
      await p.evaluate(() => commitChange('two', d => { d.packItems.push(touch({ id: 'z', name: 'Socks', sectionId: 'pack-clothes', daily: false, who: [] })); })); await wait();
      ok(await p.locator('.org-card:not(.open) [data-org-pickhere]').count() === 0, `${tag}: only the open section has its own tick box`);
      await p.click('[data-org-pickhere=pack-gear]'); await wait(); ok(await pick('a').count() === 1 && await title() === '0 selected', `${tag}: it starts picking there`);
      ok(await pick('a').evaluate(e => getComputedStyle(e).borderRadius) === '50%', `${tag}: picking circles are round`);
      await pick('a').check(); await wait(); await p.click('[data-trip-setfold=pack-clothes]'); await wait();
      ok(await p.locator('[data-trip-has=z]').count() === 1 && await p.locator('[data-org-pick]').count() === 0 && await title() === '1 selected', `${tag}: another section keeps its switches; the pick stays`);
      await p.click('[data-org-pickhere=pack-clothes]'); await wait(); await pick('z').check(); await wait(); ok(await picks() === 'a,z', `${tag}: its own tick box adds it to the picking`);
      await p.fill('[data-action-input=trip-org-search]', 'stove'); await wait(); await pick('c').check(); await wait(); ok(await picks() === 'a,c,z' && await title() === '3 selected', `${tag}: a search keeps what's picked`);
      await p.fill('[data-action-input=trip-org-search]', ''); await wait(); await p.evaluate(() => { orgView.weather = 'warm'; renderView(); }); await wait(); await p.evaluate(() => { Object.assign(orgView, ORG_FILTER_DEFAULTS); renderView(); }); await wait(); ok(await picks() === 'a,c,z', `${tag}: and so does a filter`);
      await p.click('[data-trip-setfold=pack-gear]'); await wait(); await p.locator('.org-item').last().scrollIntoViewIfNeeded(); await p.evaluate(() => { const b = document.querySelector('.trip-pop-body'); b.scrollTop = b.scrollHeight; }); await wait();
      ok(await p.evaluate(() => document.querySelector('.trip-pop-body').lastElementChild.previousElementSibling.getBoundingClientRect().bottom <= document.querySelector('.trip-sel-bar').getBoundingClientRect().top), `${tag}: the bar never covers the end of the list`);
      await p.click('.trip-sel-bar [data-trip-action=org-bulk-kinds]'); await wait(200); ok((await q().innerText()).includes('3 items'), `${tag}: the bar changes all three, also from closed sections`); await p.goBack(); await wait();
      await p.click('[data-trip-action=org-sections]'); await wait(200); ok(await q().getAttribute('aria-label') === 'Edit sections', `${tag}: Edit sections is there while picking`); await p.goBack(); await wait();
      await p.click('[data-trip-action=org-select]'); await wait(); ok(await picks() === '' && await p.locator('[data-org-pick]').count() === 0 && await title() === 'Master list', `${tag}: the X ends it`);
      for (const w of [360, 320]) { await p.setViewportSize({ width: w, height: 760 }); await p.evaluate(() => commitChange('x', d => { d.settings.textSize = 'extra'; })); await wait();
        ok(await p.locator('.org-card.open .pack-fold-head').evaluate(h => { const t = h.querySelector('.pack-fold-name'), k = [...h.children].map(c => c.getBoundingClientRect()); return t.getBoundingClientRect().height < 32 && k.every(r => Math.abs(r.top + r.height / 2 - k[0].top - k[0].height / 2) < 2) && k.at(-1).right <= innerWidth - 10; }), `${tag}: name, tick box, switch and arrow on one line at ${w}px with extra large text`); await undo(); }
      await p.setViewportSize({ width: 360, height: 760 }); await undo(); }

    // Off and on keeps what was packed, counted and changed; the row never moves
    const tent = JSON.stringify((await list()).items.find(x => x.itemId === 'a'));
    await tap('a'); ok(await names() === order && !(await list()).items.some(x => x.itemId === 'a') && await type() === 'acew', `${tag}: off, it stays in its place and on Road trip`);
    ok(await say() === '', `${tag}: taking something off asks nothing, it is for this trip only`);
    await tap('a'); ok(JSON.stringify((await list()).items.find(x => x.itemId === 'a')) === tent && await say() === '', `${tag}: on again brings back its 2 of 3 packed and its name, and the bar goes`);
    await tap('entry:only'); ok((await list()).off.some(x => x.id === 'only') && await say() === '', `${tag}: an item only on this trip never counts for the type`); await tap('entry:only'); ok((await list()).items.find(x => x.id === 'only').got === 1, `${tag}: and it comes back packed`);
    await tap('b'); ok(await say() === '', `${tag}: nor does an Every trip item`); await tap('b');
    await tap('w'); await tap('w'); ok(await say() === '', `${tag}: nor one the weather leaves off`);
    await tap('e'); ok(await say() === '', `${tag}: switching on something Road trip already has asks nothing`); await tap('e'); ok(await say() === '', `${tag}: and back off is no change`);

    const add = async (n, pick) => { await p.click('#quickAdd'); await wait(); await f('[data-field=name]').fill(n); if (pick) { await f('[data-more] summary').click(); await wait(400); await f(`[data-new-kind=${pick}]`).check(); } await save(); };
    // The bar and its pill
    await tap('c'); await tap('x'); ok(await say() === 'Update Road trip? 1 item added', `${tag}: only what was added counts`); await add('Hammock');
    const box = async s => p.locator(s).boundingBox(), clear = async () => { const b = await box('#typeBar'), plus = await box('#quickAdd'), nav = await box('#tripPop .form-dialog-actions'); return b.x + b.width <= plus.x && b.y + b.height <= nav.y && b.x >= 0; };
    ok(await clear(), `${tag}: it is clear of the + and the bottom bar`); await p.screenshot({ path: `${shots}/${tag}-s98-bar.png` });
    const u = await steps(); await p.click('[data-type-bar=small]'); await wait(300); ok(await say() === '2 items added' && await clear() && await steps() === u, `${tag}: X makes it a small pill, no Undo step`); await p.screenshot({ path: `${shots}/${tag}-s98-pill.png` });
    await p.reload(); await wait(300); await p.evaluate(() => openTripPage('t', '2026-12-18', { tab: 'organize' })); await wait(); await p.click('[data-trip-setfold=pack-gear]'); await wait(); ok(await say() === '2 items added', `${tag}: still a pill after a reload`);
    await p.evaluate(() => openTripTab('pack')); await wait(); ok(await bar.count() === 0, `${tag}: only on Organize, not on Pack`); await p.click('[data-trip-nav=prep]'); await wait(); ok(await bar.count() === 0, `${tag}: nor on Trip prep`); await p.click('#view .library-tab[data-trip-nav=pack]'); await wait(); await p.click('[data-trip-nav=organize]'); await wait();
    await p.evaluate(() => { document.querySelector('.org-card.open') || document.querySelector('[data-trip-setfold=pack-gear]').click(); }); await wait();
    await p.click('[data-type-bar=big]'); await wait(300); ok(await say() === 'Update Road trip? 2 items added', `${tag}: tapping the pill opens the bar again`);
    await p.click('.trip-title-row [data-trip-action=org-select]'); await wait(); await p.click('[data-org-pick=a]'); await wait(); ok(await bar.count() === 0, `${tag}: it makes room for the bar for picked items`); await p.click('[data-org-pick=a]'); await p.click('[data-trip-action=org-select]'); await wait();
    const open = async () => { await p.click('[data-type-bar=open]'); await wait(250); };
    await open(); ok(await q().getAttribute('aria-label') === 'Update Road trip?' && (await f('.cal-section-title').allInnerTexts()).join() === 'Add to Road trip' && (await f('.switch-option').allInnerTexts()).map(t => t.trim()).join() === 'Hammock,Kayak' && await f('[data-ask-item]:checked').count() === 2, `${tag}: it lists what was added, not what was taken off, all on`);
    await p.screenshot({ path: `${shots}/${tag}-s98-ask.png` });
    await p.goBack(); await wait(); ok(await say() === 'Update Road trip? 2 items added' && await type() === 'acew', `${tag}: Back changes nothing`);
    await open(); await f('.switch-option', ).filter({ hasText: 'Hammock' }).locator('input').uncheck(); const u2 = await steps(); await save();
    ok(await type() === 'acewx' && await steps() === u2 + 1 && await say() === '' && (await p.locator('.undo-toast').innerText()).includes('Road trip updated'), `${tag}: saved: Kayak joins, Hammock stays for this trip, Stove stays on Road trip, one Undo step`);
    ok(!(await list()).items.some(x => x.itemId === 'c') && await p.evaluate(() => JSON.stringify(appData.events.slice(1))) === JSON.stringify(JSON.parse(rest)[1]), `${tag}: this trip and other trips keep their lists`);
    await undo(); ok(await type() === 'acew' && await say() === 'Update Road trip? 2 items added', `${tag}: Undo takes the update back and asks again`);
    await open(); await f('[data-ask-skip]').click(); await wait(250); ok(await say() === '' && await type() === 'acew' && await p.locator('.form-dialog').count() === 0, `${tag}: Skip these changes puts it away`);
    await tap('x'); await tap('x'); ok(await say() === '', `${tag}: switching a skipped one off and on doesn't ask again`);

    // New items: this trip and the master list, not the type; the type when picked

    await add('Cooler'); const h = await p.evaluate(() => appData.packItems.find(i => i.name === 'Cooler')?.id); ok(h && (await list()).items.some(x => x.itemId === h) && await type() === 'acew' && (await say()).startsWith('Update Road trip?'), `${tag}: a new item goes on the trip and the master list; the bar offers the type`); await undo();
    await add('Cooler', 'k1'); ok(await p.evaluate(() => { const i = appData.packItems.find(i => i.name === 'Cooler').id; return appData.tripTypes[0].itemIds.includes(i); }) && !(await say()).includes('Cooler') && await say() === '', `${tag}: with Road trip picked under More options it joins at once, nothing to ask`); await undo();
    ok(await p.evaluate(() => JSON.stringify([appData.tripTypes, appData.events.slice(1)])) === rest, `${tag}: other trips and types are exactly as they were`);

    // The trip type's own list is one tap away
    await p.click('[data-trip-action=type-list]'); await wait(); ok(await q().getAttribute('aria-label') === 'Master packing list' && (await f('[data-field=kind-filter]').innerText()).includes('Road trip'), `${tag}: What goes on Road trips opens the master list showing Road trip`); await p.goBack(); await wait();

    // No type: save the trip as one
    // S103: the link on Pack's packed line; it opens as a pop-up over Pack (S109); its X, a tap beside it and the phone's Back leave Pack where it was
    {
      await p.evaluate(() => { openTripPage('t', '2026-12-18'); tripScreen.openSec = 'pack-gear'; renderView(); }); await wait();
      const link = p.locator('.trip-summary-row [data-trip-nav=organize]'), spot = () => p.evaluate(() => scrollY), tab = () => p.evaluate(() => viewParams.tab);
      ok(await link.innerText() === 'Master list' && !(await p.locator('#bottomNav').innerText()).includes('Organize'), `${tag}: Pack has the Master list link and the bar has no Organize`);
      await p.setViewportSize({ width: 360, height: 420 }); await p.evaluate(() => scrollTo(0, 30)); await wait(); const y = await spot(), depth = await p.evaluate(() => history.length);
      for (const [how, go] of [['the X', () => p.click('#tripPop [data-dialog-act=cancel]')], ['a tap beside it', () => p.mouse.click(4, 200)], ['the phone Back', () => p.goBack()]]) {
        await p.evaluate(() => document.querySelector('.trip-summary-row [data-trip-nav=organize]').click()); await wait(); ok(await tab() === 'organize' && await spot() === y && await p.locator('#tripPop').count() === 1, `${tag}: the link opens Master list over Pack`);
        await go(); await wait(250); ok(y > 0 && await tab() === 'pack' && await spot() === y, `${tag}: ${how} returns to the same spot on Pack (${y}, ${await spot()})`);
      }
      ok(await p.evaluate(() => history.length) <= depth + 1, `${tag}: going back and forth leaves no extra steps`);
      await p.setViewportSize({ width: 360, height: 780 });
      await p.evaluate(() => { tripScreen.packSearch = 'zzz'; renderView(); }); ok(await link.count() === 1, `${tag}: the link stays with a search on`);
      await p.evaluate(() => { tripScreen.packSearch = ''; tripScreen.bag = 'shared'; renderView(); }); ok(await link.count() === 1, `${tag}: and with one bag shown`);
      const was = await p.evaluate(() => { tripScreen.bag = 'all'; const k = JSON.stringify(appData); packRows(appData, tripOf('t'), '2026-12-18').forEach(r => { r.entry.got = r.need; r.entry.gotBy = Object.fromEntries((r.units || []).map(u => [u, r.per])); }); renderView(); return k; });
      ok(await link.count() === 1, `${tag}: and with things packed (${await p.locator('.trip-summary').innerText()})`); await p.evaluate(k => { appData = JSON.parse(k); renderView(); }, was);
    }
    await p.evaluate(() => openTripPage('t3', '2027-02-18', { tab: 'organize' })); await wait(); await p.click('[data-trip-setfold=pack-gear]'); await wait(); ok(await say() === '' && await p.locator('[data-trip-action=type-list]').count() === 0, `${tag}: a trip without a type asks nothing at first`);
    await tap('a'); await tap('x'); ok(await say() === 'Save as a trip type? 2 items added', `${tag}: without a type it offers to save one`);
    await open(); await f('[data-dialog-act=save]').click(); await wait(); ok(await p.locator('.form-dialog').count() === 1, `${tag}: it needs a name`); await f('[data-field=type-name]').fill('road TRIP'); await f('[data-dialog-act=save]').click(); await wait(); ok(await p.locator('.form-dialog').count() === 1 && await p.evaluate(() => appData.tripTypes.length) === 2, `${tag}: and not one that is taken`);
    await f('[data-field=type-name]').fill('Lake weekend with the whole family and the dogs'); await f('[data-ask-item=x]').uncheck(); ok((await f('[data-ask-hint]').innerText()).includes('the 2 items'), `${tag}: the count follows the switches`); await p.screenshot({ path: `${shots}/${tag}-s98-new.png` }); await save();
    const made = await p.evaluate(() => { const k = appData.tripTypes.find(t => t.name.startsWith('Lake weekend')); return k && [k.itemIds.slice().sort().join(''), packList(appData.events.find(e => e.id === 't3'), '2027-02-18').typeId === k.id]; });
    ok(made && made[0] === 'ab' && made[1] && await say() === '', `${tag}: it holds the trip's items without the one left out, and the trip has it (${JSON.stringify(made)})`);
    await tap('c'); ok(await clear() && (await say()).includes('Update Lake weekend'), `${tag}: a long type name wraps in the bar`); await p.screenshot({ path: `${shots}/${tag}-s98-long.png` });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag}: no sideways scroll`); await undo();
    await undo(); ok(await p.evaluate(() => appData.tripTypes.length) === 2 && await say() === 'Save as a trip type? 2 items added', `${tag}: one Undo takes the new type back`);

    // Changing the trip's type or weather is not a change of hers; a backup keeps the question; deleted items leave it
    await p.evaluate(() => { packChange('t', 't2', '2027-01-18', (d, e, l) => { setTripType(d, e, '2027-01-18', l, 'k2'); }); packChange('w', 't2', '2027-01-18', (d, e, l) => setTripWeather(d, e, '2027-01-18', l, 'warm')); }); ok(!(await list('t2', '2027-01-18')).typeAsk, `${tag}: picking a type or the weather doesn't bring up the bar`);
    ok(await p.evaluate(() => { const d = normalizeData(JSON.parse(JSON.stringify(appData))); validateData(d); return !!typeAskChanges(d, d.events.find(e => e.id === 't3'), '2027-02-18'); }), `${tag}: a backup keeps it`);
    await p.evaluate(() => packBulkDelete(['x'])); await wait(); ok(await say() === 'Save as a trip type? 1 item added', `${tag}: a deleted item leaves the list`);
    await p.evaluate(() => showView('today')); await wait(300); ok(await bar.count() === 0, `${tag}: leaving the page takes the bar away`);
    ok(!errors.length, `${tag}: no errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
