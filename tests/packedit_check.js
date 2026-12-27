/* Checks for S105-S107 (her asks 2026-12-27 12:18-12:25 PM): hold an item's name on Pack to edit it with Update master list on, hold its
   box to pack all; search finds sections by name on Pack, Master list, the master packing list and the three Tasks tabs. Both app files,
   360px, fixed clock. Run from the repo root: node tests/packedit_check.js */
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
      ensurePackSetup(d); d.packSections.push(touch({ id: 'pack-other2', name: 'Car' }), touch({ id: 'pack-sleep', name: 'Sleep' })); d.packItems.push(touch({ id: 's1', name: 'Pillow', sectionId: 'pack-sleep', daily: false, who: [] })); d.tasks.push(makeTask({ name: 'Mop', repeats: true, every: 1, unit: 'week', minutes: 10, tags: [] }), makeTask({ name: 'Weekly plan', repeats: true, every: 1, unit: 'month', minutes: 10, tags: [] }), makeTask({ name: 'Filters', repeats: true, every: 1, unit: 'year', minutes: 10, tags: [] })); d.todoLists = [touch({ id: 'l1', name: 'Saturday helper', taskIds: d.tasks.slice(0, 2).map(t => t.id), ticks: {} }), touch({ id: 'l2', name: 'Spring', taskIds: [d.tasks[2].id], ticks: {} })]; d.settings.packStarters = true; d.settings.packWeatherGuessedV2 = true;
      d.people = [touch({ id: 'p1', name: 'Elisabeth' }), touch({ id: 'p2', name: 'Austin' })];
      d.packItems.push(touch({ id: 'a', name: 'Tent', sectionId: 'pack-gear', daily: false, who: [] }), touch({ id: 'c', name: 'Sleeping bag', sectionId: 'pack-gear', daily: false, who: ['p1', 'p2'] }), touch({ id: 'd', name: 'Gear oil', sectionId: 'pack-other2', daily: false, who: [] }), touch({ id: 'e', name: 'Socks', sectionId: 'pack-clothes', daily: true, who: ['p1'] }), touch({ id: 'b', name: 'Lantern', sectionId: 'pack-gear', daily: false, who: [], always: true }));
      d.tripTypes.push(...['Winter trip', 'Camping', 'Road trip', 'Snow trip'].map((name, i) => touch({ id: 'k' + i, name, itemIds: i === 2 ? ['a'] : [], learnedFrom: null, notes: [] })));
      d.events.push(touch({ id: 't', kind: 'trip', name: 'Idaho', date: '2026-12-18', endDate: '2026-12-20', repeat: 'none', done: {}, extraPrep: [],
        packing: { '2026-12-18': { typeId: 'k2', daily: 3, dailyDays: 3, items: ['a', 'b', 'c', 'd', 'e'].map(id => ({ id: 'e' + id, itemId: id, name: id, count: null, got: 0, gotBy: {} })) } } }));
    }); openTripPage('t', '2026-12-18', { tab: 'organize' }); });
    await p.waitForTimeout(200);
    const q = () => p.locator('.form-dialog').last(), f = s => q().locator(s), wait = (n = 150) => p.waitForTimeout(n);
    const save = async () => { await f('[data-dialog-act=save]').click(); await wait(200); }, undo = async () => { await p.evaluate(() => undoChange()); await wait(80); };
    const item = n => p.evaluate(n => { const i = appData.packItems.find(i => i.name === n); return i && { daily: i.daily, qty: i.qty ?? null, perDay: i.perDay ?? null, always: !!i.always, kinds: appData.tripTypes.filter(t => t.itemIds.includes(i.id)).map(t => t.name).join() }; }, n);
    const on = sel => f(sel).evaluateAll(x => x.map(i => +i.checked).join('')), snap = () => p.evaluate(() => JSON.stringify([appData.packItems, appData.tripTypes, appData.events]));
    const steps = () => p.evaluate(() => undoStack.length), en = id => p.evaluate(id => { const e = packList(appData.events[0], '2026-12-18').items.find(x => x.itemId === id); return { count: e.count ?? null, over: e.over || null, got: e.got, name: e.name }; }, id);
    const mi = id => p.evaluate(id => { const i = appData.packItems.find(i => i.id === id); return { name: i.name, sec: i.sectionId, daily: !!i.daily, qty: i.qty ?? null, perDay: i.perDay ?? null, who: i.who, weather: i.weather || null }; }, id);
    const need = id => p.evaluate(id => { const e = appData.events[0], l = packList(e, '2026-12-18'); return packNeed(appData, e, l.items.find(x => x.itemId === id), l); }, id);
    const press = async (el, ms = 700) => { const b = await el.boundingBox(); await p.mouse.move(b.x + Math.min(20, b.width / 2), b.y + b.height / 2); await p.mouse.down(); await wait(ms); await p.mouse.up(); await wait(250); };
    const J = JSON.stringify, pack = async sec => { await p.evaluate(sec => { openTripPage('t', '2026-12-18'); tripScreen.packSearch = ''; tripScreen.openSec = sec; renderView(); }, sec); await wait(); }, tr = n => p.locator('#view .trip-row', { hasText: n }).first(), dialogs = () => p.locator('.form-dialog').count();
    // Pack: hold the name, hold the box, short taps
    await pack('pack-gear');
    { const g = await tr('Tent').evaluate(r => r.querySelector('.restock-name').getBoundingClientRect().left - r.querySelector('.done-check').getBoundingClientRect().right); ok(g >= 10, `${tag}: room between the box and the name (${g}px)`); }
    await press(tr('Tent').locator('.restock-name')); ok(await dialogs() === 1 && await q().getAttribute('aria-label') === 'Edit item' && await f('[data-field=item-name]').inputValue() === 'Tent' && await f('[data-field=to-master]').isChecked() && (await en('a')).got === 0, `${tag}: holding the name opens Edit item, Update master list on, nothing ticked`);
    ok(await f('[data-field=to-master]').evaluate(e => { const b = e.closest('.form-dialog-body').getBoundingClientRect(), r = e.getBoundingClientRect(); return r.top > b.top && r.bottom < b.bottom; }), `${tag}: the switch shows without scrolling`);
    await p.screenshot({ path: `${shots}/${tag}-s105-edit.png` });
    const s0 = await snap(), u0 = await steps(); await save(); ok(await snap() === s0 && await steps() === u0, `${tag}: saving with no change does nothing`);
    await press(tr('Tent').locator('.restock-name')); await f('[data-field=item-name]').fill('Big tent'); await f('[data-field=many]').fill('2'); await f('[data-who-person=p1]').click(); await save();
    ok(J(await mi('a')) === J({ name: 'Big tent', sec: 'pack-gear', daily: false, qty: 2, perDay: null, who: ['p1'], weather: null }) && J(await en('a')) === J({ count: null, over: null, got: 0, name: 'Big tent' }) && await need('a') === 2 && await steps() === u0 + 1, `${tag}: on, the master item and this trip both change, one step (${J([await mi('a'), await en('a')])})`);
    await undo(); ok(await snap() === s0, `${tag}: one Undo brings both back`);
    await press(tr('Tent').locator('.restock-name')); await f('[data-field=to-master]').uncheck(); await f('[data-field=item-name]').fill('Old tent'); await f('[data-field=many]').fill('3'); await save();
    ok((await mi('a')).name === 'Tent' && (await mi('a')).qty === null && (await en('a')).over?.name === 'Old tent' && await need('a') === 3, `${tag}: off, only this trip changes`);
    await press(tr('Old tent').locator('.restock-name')); ok(await f('[data-field=to-master]').isChecked(), `${tag}: the next time it is on again`); await f('[data-weather=cold]').click(); await save();
    ok(J(await mi('a')) === J({ name: 'Tent', sec: 'pack-gear', daily: false, qty: null, perDay: null, who: [], weather: 'cold' }) && (await en('a')).over?.name === 'Old tent' && !('weather' in (await en('a')).over) && await need('a') === 3, `${tag}: only the new change reaches the master list; this trip keeps its own name and number (${J([await mi('a'), await en('a')])})`); await undo(); await undo(); ok(await snap() === s0, `${tag}: undone`);
    await press(tr('Tent').locator('.done-check')); ok(await dialogs() === 0 && (await en('a')).got === 1, `${tag}: holding the box packs it, no window`); await undo();
    await tr('Tent').locator('.restock-name').click(); await wait(); ok((await en('a')).got === 1 && await dialogs() === 0, `${tag}: a short tap on the name ticks it like the box`); await undo();
    // For several people, one person's row, and an item for one person
    await p.click('[data-trip-units]'); await wait(); ok(await p.locator('.trip-unit-row').count() === 2, `${tag}: the arrow opens the rows for each person`);
    await press(p.locator('.trip-unit-row .restock-name').first()); ok(await dialogs() === 1 && await f('[data-field=item-name]').inputValue() === 'Sleeping bag' && await f('[data-who-person]:checked').count() === 2, `${tag}: holding a person's row edits the item`); await p.goBack(); await wait();
    await press(p.locator('.trip-unit-row .done-check').first()); ok(await dialogs() === 0 && await p.evaluate(() => Object.keys(packList(appData.events[0], '2026-12-18').items.find(x => x.itemId === 'c').gotBy).length) === 1, `${tag}: holding their box packs only theirs`); await undo();
    await pack('pack-clothes'); await press(tr('Socks').locator('.restock-name')); ok(await f('[data-field=many]').inputValue() === '1' && await f('[data-per=true]').isChecked() && await f('[data-who-person=p1]').isChecked(), `${tag}: an item for one person opens too, 1 Per day`);
    await f('[data-field=many]').fill('2'); await save(); ok((await mi('e')).perDay === 2 && (await mi('e')).daily && (await en('e')).count === null && await need('e') === 6, `${tag}: 2 Per day saves to the master list, 6 here`); await undo();
    await p.evaluate(() => packChange('x', 't', '2026-12-18', (d, ev, l) => { l.daily = 5; })); await press(tr('Socks').locator('.restock-name')); await f('[data-field=item-name]').fill('Warm socks'); await save(); ok(await need('e') === 5 && (await mi('e')).daily && (await mi('e')).qty === null && (await en('e')).count === null && !(await en('e')).over, `${tag}: a rename leaves the trip's own daily number out of the master list (${J([await mi('e'), await en('e')])})`); await undo(); await undo();
    ok(await snap() === s0, `${tag}: all undone`);
    // Search finds sections by name
    const search = async (a, v) => { await p.locator(`[data-action-input=${a}]`).last().fill(v); await wait(); };
    await pack('pack-clothes'); await search('trip-pack-search', 'gear'); const folds = () => p.locator('#view .pack-fold-toggle').evaluateAll(x => x.map(e => `${e.querySelector('.pack-fold-name').textContent}:${e.getAttribute('aria-expanded')}`).join());
    ok(await folds() === 'Gear:true,Car:true' && await p.locator('#view .trip-row:not(.trip-unit-row)').count() === 4, `${tag}: Pack: 'gear' shows all of Gear first, then Gear oil (${await folds()})`); await p.screenshot({ path: `${shots}/${tag}-s107-pack.png` });
    await p.locator('#view .pack-fold-toggle').first().click(); await wait(); ok(await folds() === 'Gear:false,Car:true', `${tag}: a tap folds one during a search`); await search('trip-pack-search', 'gea'); ok(await folds() === 'Gear:true,Car:true', `${tag}: typing on opens it again`);
    await search('trip-pack-search', 'ear'); ok(await folds() === 'Gear:true' || await folds() === 'Car:true', `${tag}: the middle of a word isn't a section match (${await folds()})`); await search('trip-pack-search', 'g'); ok(!(await folds()).startsWith('Gear:true,Car:true') || await p.locator('#view .trip-row:not(.trip-unit-row)').count() < 4, `${tag}: one letter doesn't find sections`); await search('trip-pack-search', '');
    await p.evaluate(() => openTripPage('t', '2026-12-18', { tab: 'organize' })); await wait(); await search('trip-org-search', 'sleep');
    const cards = () => p.locator('#tripPop .org-card').evaluateAll(x => x.map(e => `${e.querySelector('.pack-fold-name').textContent}:${e.querySelectorAll('.org-item').length}:${e.classList.contains('open')}`).join());
    ok(await cards() === 'Sleep:1:true,Gear:1:true', `${tag}: Master list: 'sleep' shows the Sleep section and Sleeping bag (${await cards()})`); await p.screenshot({ path: `${shots}/${tag}-s107-master.png` });
    await p.locator('#tripPop .org-card .pack-fold-btn').first().click(); await wait(); ok(await cards() === 'Sleep:0:false,Gear:1:true', `${tag}: a tap folds it there too`); await search('trip-org-search', '');
    await p.locator('#tripPop [data-master-list=packing]').click(); await wait(200); ok(await p.locator('#tripPop [data-master-list=packing]').innerText() === 'Master packing list for all trips (6)' && await q().getAttribute('aria-label') === 'Master packing list', `${tag}: the link says for all trips`);
    await f('[data-action-input=master-search]').click(); await p.keyboard.type('sleep'); await wait(); const mf = () => f('.pack-fold').evaluateAll(x => x.map(e => `${e.querySelector('.pack-fold-name').textContent}:${e.querySelectorAll('.pack-sel-row').length}`).join());
    ok(await mf() === 'Sleep:1,Gear:1' && await p.evaluate(() => document.activeElement?.matches('[data-action-input=master-search]')), `${tag}: the master packing list searches the same way, the keyboard stays (${await mf()})`); await p.screenshot({ path: `${shots}/${tag}-s107-all.png` });
    await f('.pack-fold').first().waitFor(); await q().locator('[aria-label="Pick several to edit"]').click(); await wait(); await f('[aria-label="Select all items"]').click(); await wait(); ok((await f('.tl-count').innerText()) === '2 of 2 selected' && await f('.pack-sel-bar').count() === 1, `${tag}: Select all picks only what the search shows`);
    await f('[data-action-input=master-search]').fill('zzz'); await wait(); ok((await q().innerText()).includes('No items match.'), `${tag}: no match says so`); await f('.search-clear').click().catch(() => {}); await p.goBack(); await wait(); await p.goBack(); await wait(200);
    // Tasks: the three tabs
    await p.evaluate(() => { showView('today'); }); await wait(300); const tab = async k => { await p.evaluate(k => { showView('tasks'); appStorage.write(LIBRARY_TAB_KEY, k); renderView(); }, k); await wait(); };
    await tab('groups'); await search('group-search', 'weekly'); const gs = () => p.locator('#view .group-card').evaluateAll(x => x.map(e => `${e.querySelector('.group-name').textContent}:${e.classList.contains('open')}:${e.querySelectorAll('.task-row').length}`).join());
    ok(await gs() === 'Weekly:true:1,Monthly:true:1', `${tag}: How often: 'weekly' shows Weekly first, then Weekly plan (${await gs()})`); await p.screenshot({ path: `${shots}/${tag}-s107-often.png` });
    await p.locator('#view .group-title').first().click(); await wait(); ok(await gs() === 'Weekly:false:0,Monthly:true:1', `${tag}: a tap folds it`); await search('group-search', '');
    await tab('all'); await search('tl-search', 'weekly'); const tl = () => p.locator('#view .tl-title-text').evaluateAll(x => x.map(e => e.firstChild.textContent.trim()).sort().join()); ok(await tl() === 'Mop,Weekly plan', `${tag}: All tasks: 'weekly' finds the weekly task too (${await tl()})`); await search('tl-search', '');
    await tab('lists'); await search('tdl-search', 'satur'); const ls = () => p.locator('#view .tdl-card').evaluateAll(x => x.map(e => `${e.querySelector('.tdl-name').textContent}:${e.querySelectorAll('.tdl-item').length}`).join()); ok(await ls() === 'Saturday helper:2', `${tag}: To-do lists: finds a list by name, whole (${await ls()})`);
    await search('tdl-search', 'mop'); ok(await ls() === 'Saturday helper:1' && await p.locator('[data-action=tdl-tick-all]').count() === 0, `${tag}: and a task on it, without the whole-list buttons`); await p.screenshot({ path: `${shots}/${tag}-s107-lists.png` }); await search('tdl-search', 'zzz'); ok((await p.locator('#view').innerText()).includes('No lists or tasks match.'), `${tag}: no match says so`); await search('tdl-search', '');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !errors.length, `${tag}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
