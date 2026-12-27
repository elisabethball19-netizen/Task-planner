/* Checks for S89 (her ask 2026-12-27): Every trip switches every trip kind on, and a number under How many ('what if I want
   to pack 2?'), in Quick add, Edit item, Edit for this trip, the bulk windows, the card, Pack and the printed list. Both app
   files, 360px, fixed clock. Run from the repo root: node tests/packqty_check.js */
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
    const item = n => p.evaluate(n => { const i = appData.packItems.find(i => i.name === n); return i && { daily: i.daily, qty: i.qty ?? null, perDay: i.perDay ?? null, always: !!i.always, kinds: appData.tripTypes.filter(t => t.itemIds.includes(i.id)).map(t => t.name).join() }; }, n);
    const on = sel => f(sel).evaluateAll(x => x.map(i => +i.checked).join('')), snap = () => p.evaluate(() => JSON.stringify([appData.packItems, appData.tripTypes, appData.events]));
    const mt = () => f('[data-many-field] :is(.cal-section-title,.field-label)').innerText();
    const row = n => p.evaluate(n => { const r = packRows(appData, appData.events[0], '2026-12-18').find(r => r.name === n); return r && `${r.got} of ${r.need}`; }, n);
    const ALL = 'Winter trip,Camping,Road trip,Snow trip';

    // Quick add: Every trip and the kinds
    await p.click('#quickAdd'); await wait(); await f('[data-field=name]').fill('Flashlight'); await f('[data-more] summary').click(); await wait(400);
    ok(await on('[data-new-kind]') === '0000', `${tag}: no trip type is on to start (S98)`);
    await f('[data-new-always]').check(); ok(await on('[data-new-kind]') === '1111', `${tag}: Every trip switches every kind on`);
    await p.screenshot({ path: `${shots}/${tag}-s89-kinds.png` });
    await f('[data-new-always]').uncheck(); ok(await on('[data-new-kind]') === '0000', `${tag}: switched off again, her own picks come back`);
    await f('[data-new-always]').check(); await f('[data-new-kind=k1]').uncheck();
    ok(await on('[data-new-kind]') === '1011' && !await f('[data-new-always]').isChecked(), `${tag}: one kind off takes Every trip off and leaves the others on`);
    await f('[data-new-always]').check(); ok(await f('[data-more-set]').textContent() === 'Every trip', `${tag}: the closed line just says Every trip`);
    // How many: Per trip or Per day with one box (S104)
    const box = '[data-field=many]', per = v => `[data-per=${v}]`, hintT = () => f('[data-many-hint],[data-count-hint]').innerText(), inRow = v => f(`.many-row:has(${per(v)}) ${box}`).count();
    ok(await f(per(false)).isChecked() && await f(box).inputValue() === '1' && await f('.many-row').count() === 2 && (await f('.many-list').innerText()).replace(/\s+/g, ' ').trim() === 'Per trip Per day' && await f('.many-step').count() === 0 && await hintT() === '1 on this trip.', `${tag}: How many is Per trip over Per day, starting at 1 Per trip, no - and + (S104)`);
    { const geo = () => f('.many-list').evaluate(l => { const b = l.querySelector('[data-field=many]').getBoundingClientRect(), r = [...l.querySelectorAll('.many-row')].map(x => x.getBoundingClientRect()), w = l.querySelector('[data-per]:checked').parentElement.getBoundingClientRect(); return { rows: r.map(x => x.height).join(), h: l.getBoundingClientRect().height, after: b.left >= w.right && b.top >= w.top - 1 && b.bottom <= w.bottom + 1, w: Math.round(b.width) }; });
      const g0 = await geo(); await f(box).fill('2'); await f(per(true)).check(); const g1 = await geo();
      ok(await inRow(true) === 1 && await inRow(false) === 0 && await f(box).inputValue() === '2' && await hintT() === '6 on this trip (3 days).', `${tag}: the box moves to Per day with its number (${await hintT()})`);
      ok(g0.rows === g1.rows && g0.h === g1.h && g0.after && g1.after && g0.w === 48, `${tag}: it sits after the words and nothing jumps (${JSON.stringify([g0, g1])})`); 
      await f(box).fill(''); await f(box).blur(); ok(await f(box).inputValue() === '1' && await hintT() === '3 on this trip (3 days).', `${tag}: left empty it is 1`); await f(box).fill('250'); await f(box).blur(); ok(await f(box).inputValue() === '99', `${tag}: and never over 99`);
      await f(per(false)).check(); }
    await f(box).fill('3'); ok(await f(per(false)).isChecked() && await mt() === 'How many to share?', `${tag}: typing changes it, titled How many to share`);
    await f('[data-who-person=p1]').scrollIntoViewIfNeeded(); const at = () => f('.form-dialog-body').evaluate(b => b.scrollTop), s0 = await at();
    await f('[data-who-person=p1]').click(); ok(await mt() === 'How many for Elisabeth?', `${tag}: one person on, the title names them`);
    await f('[data-who-person=p2]').click(); ok(await mt() === 'How many per person?', `${tag}: two people, per person`); ok(await at() === s0, `${tag}: and the page stays put`);
    ok(await q().evaluate(d => { const w = d.querySelector('[data-who-person]'), m = d.querySelector('[data-many-field]'); return !!(w.compareDocumentPosition(m) & 4); }), `${tag}: Who is it for is above How many`);
    await f('.many-list').scrollIntoViewIfNeeded(); await wait(); await p.screenshot({ path: `${shots}/${tag}-s89-number.png` });
    ok(await f('.form-dialog-body').evaluate(b => b.scrollWidth <= b.clientWidth + 1), `${tag}: fits 360px`);
    await f('[data-who-person=p1]').uncheck(); await f('[data-who-person=p2]').uncheck();
    await f('.radio-option:has([data-per=true])').click(); ok(await f(per(true)).isChecked(), `${tag}: a tap on the words picks Per day`); await f(per(false)).click(); await f(box).fill('2');
    const base0 = await snap(); await save(); let i = await item('Flashlight');
    ok(i.qty === 2 && !i.daily && i.always && i.kinds === ALL && await row('Flashlight') === '0 of 2', `${tag}: saved: 2, every trip, every kind, 0 of 2 on this trip (${JSON.stringify(i)})`);
    await undo(); ok(await snap() === base0, `${tag}: one Undo takes it back`); await p.evaluate(() => redoChange()); await wait();
    ok(await p.evaluate(() => { const d = normalizeData(JSON.parse(JSON.stringify(appData))); validateData(d); return d.packItems.find(i => i.name === 'Flashlight').qty; }) === 2, `${tag}: a backup keeps the number`);

    // The card, Pack and print
    await p.evaluate(() => { tripScreen.setOpen = new Set(['pack-clothes']); tripScreen.orgMenu = appData.packItems.find(i => i.name === 'Flashlight').id; renderView(); }); await wait();
    const card = await p.locator('.org-card-body').innerText(); ok(card.includes('How many: 2 per trip') && !card.includes('2 on this trip') && /Trip types: Every trip(\n|$)/.test(card), `${tag}: its card says 2 and Every trip (${card.split('\n').slice(0, 4).join(' / ')})`);
    await p.screenshot({ path: `${shots}/${tag}-s89-card.png` });
    ok(await p.evaluate(() => JSON.stringify(printPackData(appData.events[0], '2026-12-18')).includes('Flashlight × 2')), `${tag}: the printed list says Flashlight × 2`);
    await p.evaluate(() => { tripScreen.openSec = 'pack-clothes'; openTripTab('pack'); }); await wait();
    await p.locator('.trip-row', { hasText: 'Flashlight' }).click(); await wait(); ok(await row('Flashlight') === '1 of 2', `${tag}: one tap packs one`);
    await p.screenshot({ path: `${shots}/${tag}-s89-pack.png` });
    await p.locator('.trip-row', { hasText: 'Flashlight' }).click(); await wait(); ok(await row('Flashlight') === '2 of 2', `${tag}: the second tap finishes it`); await undo(); await undo();

    // Edit item on the master list
    const edit = async n => { await p.evaluate(n => openPackItemDialog(appData.packItems.find(i => i.name === n), null, renderView), n); await wait(); };
    await edit('Flashlight'); ok(await f(per(false)).isChecked() && await f(box).inputValue() === '2' && await hintT() === '2 on each trip.' && await on('[data-kind]') === '1111', `${tag}: Edit item opens with its number and every kind on`);
    await p.screenshot({ path: `${shots}/${tag}-s89-edit.png` });
    await f(box).fill('3'); await f('[data-kind=k3]').uncheck(); ok(!await f('[data-field=always]').isChecked(), `${tag}: a kind off takes Every trip off there too`); await save(); i = await item('Flashlight');
    ok(i.qty === 3 && !i.always && i.kinds === 'Winter trip,Camping,Road trip' && await row('Flashlight') === '0 of 3', `${tag}: and saves (${JSON.stringify(i)})`);
    await edit('Flashlight'); await f(per(true)).click(); ok(await hintT() === '3 for each day of the trip.', `${tag}: on the master list the line says for each day (${await hintT()})`); await f(box).fill('1'); await save(); i = await item('Flashlight'); ok(i.daily && i.qty === null && i.perDay === null && await row('Flashlight') === '0 of 3', `${tag}: 1 Per day replaces the number (${JSON.stringify(i)})`);
    await edit('Flashlight'); await f(box).fill('2'); await save(); i = await item('Flashlight'); ok(i.daily && i.perDay === 2 && i.qty === null && await row('Flashlight') === '0 of 6', `${tag}: 2 Per day is 6 on a 3-day trip (${await row('Flashlight')})`);
    ok(await p.evaluate(() => { const d = normalizeData(JSON.parse(JSON.stringify(appData))); validateData(d); return d.packItems.find(i => i.name === 'Flashlight').perDay; }) === 2 && await p.evaluate(() => !packDailyNames(appData, appData.events[0], '2026-12-18').includes('Flashlight')), `${tag}: a backup keeps it, and Daily items leaves it alone`);
    { const go = () => p.evaluate(() => { const e = packList(appData.events[0], '2026-12-18').items.find(x => appData.packItems.find(i => i.id === x.itemId)?.name === 'Flashlight'); openPackCountDialog('t', '2026-12-18', e.id, renderView); }); await go(); await wait();
      ok(await q().getAttribute('aria-label') === 'Edit item' && await f('[data-field=to-master]').isChecked() && await f(box).inputValue() === '2' && await inRow(true) === 1 && await hintT() === '6 on this trip (3 days).', `${tag}: Edit for this trip shows 2 Per day`); await save();
      ok(await p.evaluate(() => packList(appData.events[0], '2026-12-18').items.every(x => x.count == null && !x.over)), `${tag}: saved unchanged, nothing is marked changed`); }
    await undo(); await undo(); await undo();
    // An older Every trip item with no kinds written down
    await edit('Lantern'); ok(await on('[data-kind]') === '1111', `${tag}: an older Every trip item shows every kind on`); await f('[data-kind=k0]').uncheck(); await save(); i = await item('Lantern'); ok(i.kinds === 'Camping,Road trip,Snow trip' && !i.always, `${tag}: one off keeps it on the rest (${i.kinds})`); await undo();
    await p.evaluate(() => openPackBulkKinds([appData.packItems.find(i => i.name === 'Lantern').id], renderView)); await wait(); ok(await on('[data-bulk-key]') === '11111', `${tag}: the Kind window agrees`);
    await f('[data-bulk-key=k0]').uncheck(); await save(); i = await item('Lantern'); ok(i.kinds === 'Camping,Road trip,Snow trip' && !i.always, `${tag}: and saves the same (${i.kinds})`); await undo();
    await p.evaluate(() => setOnTrip(viewTrip(), ['b'], false)); await wait(); i = await item('Lantern'); ok(i.always && await p.locator('#typeBar').count() === 0, `${tag}: off this trip, it stays an Every trip item and the bar doesn't ask`); await undo();

    // This trip only
    await p.evaluate(() => { const e = packList(appData.events[0], '2026-12-18').items.find(x => appData.packItems.find(i => i.id === x.itemId)?.name === 'Flashlight'); openPackItemDialog(appData.packItems.find(i => i.name === 'Flashlight'), null, renderView, { eventId: 't', start: '2026-12-18', entryId: e.id, over: e.over || null }); }); await wait();
    ok(await mt() === 'How many to share?' && await f('[data-field=many]').inputValue() === '2' && await f('[data-per=false]').isChecked(), `${tag}: Edit for this trip shows 2 per trip`);
    const en = () => p.evaluate(() => { const e = packList(appData.events[0], '2026-12-18').items.find(x => appData.packItems.find(i => i.id === x.itemId)?.name === 'Flashlight'); return JSON.stringify([e.count, e.over || null]); });
    await save(); ok(await en() === '[null,null]', `${tag}: saved unchanged, nothing is marked changed (${await en()})`);
    for (const n of ['1', '5']) { await p.evaluate(() => { const e = packList(appData.events[0], '2026-12-18').items.find(x => appData.packItems.find(i => i.id === x.itemId)?.name === 'Flashlight'); openPackItemDialog(appData.packItems.find(i => i.name === 'Flashlight'), null, renderView, { eventId: 't', start: '2026-12-18', entryId: e.id, over: e.over || null }); }); await wait();
      await f('[data-field=to-master]').uncheck(); await f('[data-field=many]').fill(n); await save(); ok(await row('Flashlight') === `0 of ${n}` && (await item('Flashlight')).qty === 2, `${tag}: ${n} on this trip only, the master list stays 2`); await undo(); }

    // Edit several
    await p.evaluate(() => openPackBulkEdit(['a', 'b'], renderView)); await wait(); ok(await f('.many-list input:checked').count() === 0, `${tag}: Edit 2 items picks nothing to start`); await f('[data-bulk-field=who][data-v=everyone]').click(); ok((await q().innerText()).includes('How many per person?'), `${tag}: its title follows Who too`); await f('[data-bulk-field=who][data-v=everyone]').click(); ok(await f(box).isHidden(), `${tag}: no box until one is picked`); await f(per(false)).click(); await f(box).fill('3'); await p.screenshot({ path: `${shots}/${tag}-s89-bulk.png` }); await save();
    ok((await item('Tent')).qty === 3 && (await item('Lantern')).qty === 3, `${tag}: Edit 2 items sets both to 3`);
    await p.evaluate(() => openPackBulkEdit(['a', 'b'], renderView)); await wait(); await f(per(false)).click(); await f(per(false)).click(); await wait(); ok(await f('.many-list input:checked').count() === 0, `${tag}: a second tap unpicks`); await f(per(false)).click(); await save();
    ok((await item('Tent')).qty === null, `${tag}: and 1 clears it`);
    ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
