/* Pack page rows for several people (her ask 2026-12-21 7:46 PM): names not crossed off, '(0 of 3)' by the name, a chevron opens one row per person. Run: node tests/packunits_check.js */
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 360, height: 760 } })).newPage();
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-21T10:00:00')); await p.goto(`${base}/test.html`);
  await p.evaluate(() => commitChange('seed', d => { ensurePackSetup(d); d.settings.packStarters = true; d.settings.packWeatherGuessedV1 = true;
    d.people = ['Austin', 'Elisabeth', 'Robin', 'Jordan', 'Chloe'].map((n, i) => touch({ id: 'p' + i, name: n }));
    d.packItems.push(touch({ id: 'a', name: 'Belt', sectionId: 'pack-clothes', daily: false, who: ['p0'] }), touch({ id: 'b', name: 'Boots', sectionId: 'pack-clothes', daily: false, who: ['p0', 'p1', 'p2'] }),
      touch({ id: 'c', name: 'Church clothes with the nice shoes and matching socks', sectionId: 'pack-clothes', daily: false, who: ['p0', 'p1', 'p2', 'p3', 'p4'] }), touch({ id: 'e', name: 'Socks', sectionId: 'pack-clothes', daily: true, who: ['p0', 'p1'] }));
    d.events.push(touch({ id: 'tI', kind: 'trip', name: 'Idaho', date: '2026-12-21', endDate: '2026-12-23', repeat: 'none', packing: { '2026-12-21': { typeId: null, items: ['a', 'b', 'c', 'e'].map(id => ({ id: 'x' + id, itemId: id, name: '', count: null, got: 0, gotBy: {} })), autoPack: false, daily: 3, dailyDays: 3 } } }));
  }));
  await p.evaluate(() => openTripPage('tI', '2026-12-21')); await p.waitForTimeout(200);
  await p.locator('.trip-row', { hasText: 'Belt' }).click(); await p.waitForTimeout(100);
  const belt = p.locator('.trip-row', { hasText: 'Belt' });
  ok(await belt.locator('.trip-row-who').evaluate(e => getComputedStyle(e).display) === 'inline-block' && await belt.evaluate(e => e.classList.contains('done')), 'Belt packed; Austin is inline-block (not crossed off)');
  const boots = p.locator('.trip-row-line', { hasText: 'Boots' });
  ok((await boots.locator('.restock-name').innerText()).includes('Boots (0 of 3)') && await boots.locator('[data-trip-units]').count() === 1, 'Boots (0 of 3) by the name, with a chevron');
  await p.screenshot({ path: shots + '/units-1.png' });
  await boots.locator('[data-trip-units]').click(); await p.waitForTimeout(100);
  ok(await p.locator('.trip-units .trip-row').count() === 3 && (await p.locator('.trip-units').first().innerText()).replace(/\s+/g, ' ').includes('Austin Elisabeth Robin'), 'the chevron opens one row per person');
  await p.locator('.trip-units .trip-row', { hasText: 'Elisabeth' }).click(); await p.waitForTimeout(100);
  const r = await p.evaluate(() => appData.events.find(e => e.id === 'tI').packing['2026-12-21'].items.find(x => x.id === 'xb').gotBy);
  ok(JSON.stringify(r) === '{"p1":1}' && (await boots.locator('.restock-name').innerText()).includes('(1 of 3)') && await p.locator('.trip-units .trip-row.done', { hasText: 'Elisabeth' }).count() === 1 && await p.locator('.trip-units').count() === 1, `ticking Elisabeth packs just hers, stays open (${JSON.stringify(r)})`);
  await p.click('[data-trip-units=xe]'); await p.waitForTimeout(100);
  ok((await p.locator('.trip-units').nth(1).innerText()).includes('(0 of 3)'), 'Socks per person shows (0 of 3) each');
  await p.screenshot({ path: shots + '/units-2.png' });
  // Reset (her ask 2026-12-22 10:14 PM): a counted row with any packed gets a reset icon; one tap = 0, Undo brings it back
  ok(await p.locator('.trip-units [data-trip-reset]').count() === 0, 'no reset on per-person rows with nothing packed (Socks, Boots single)');
  ok(await boots.locator('[data-trip-reset]').count() === 1, 'Boots (1 of 3) has a reset icon');
  for (let i = 0; i < 2; i++) { await p.locator('.trip-units').nth(1).locator('.trip-row', { hasText: 'Elisabeth' }).click(); await p.waitForTimeout(80); }
  const rob = p.locator('.trip-units').nth(1).locator('.trip-row-line', { hasText: 'Elisabeth' });
  ok(await rob.locator('[data-trip-reset]').count() === 1 && (await rob.innerText()).includes('(2 of 3)'), "Elisabeth's socks (2 of 3) get a reset icon at the end");
  await p.screenshot({ path: shots + '/units-reset.png' });
  await rob.locator('[data-trip-reset]').click(); await p.waitForTimeout(100);
  const sx = () => p.evaluate(() => appData.events.find(e => e.id === 'tI').packing['2026-12-21'].items.find(x => x.id === 'xe').gotBy || {});
  ok((await sx()).p1 === 0 && (await p.locator('.undo-toast').last().innerText()).includes('Socks for Elisabeth · 0 of 3'), "reset puts Elisabeth's socks to 0, the toast names her");
  await p.click('#undo'); await p.waitForTimeout(100);
  ok((await sx()).p1 === 2, 'Undo brings back 2');
  await p.locator('.trip-units').nth(1).locator('.trip-row', { hasText: 'Elisabeth' }).click(); await p.waitForTimeout(100);
  ok((await sx()).p1 === 3 && await p.locator('.trip-units').nth(1).locator('.trip-row-line', { hasText: 'Elisabeth' }).count() === 0 && await p.locator('.trip-units').nth(1).locator('[data-trip-reset]').count() === 0, 'a full row (3 of 3) has no reset icon (her note 11:38 PM: the tick box empties it)');
  await boots.locator('[data-trip-reset]').click(); await p.waitForTimeout(100);
  ok(Object.values(await p.evaluate(() => appData.events.find(e => e.id === 'tI').packing['2026-12-21'].items.find(x => x.id === 'xb').gotBy)).every(v => v === 0) && (await boots.locator('.restock-name').innerText()).includes('(0 of 3)') && await boots.locator('[data-trip-reset]').count() === 0, 'reset on the Boots row empties every bag and the icon goes');
  ok(await p.locator('.trip-units').count() === 2, 'the person rows stay open after a reset');
  // Pack search (her ask 2026-12-23 8:49 AM): a bar at the top; typing shows only matching rows, sections open; the X clears
  { const sb = p.locator('[data-action-input=trip-pack-search]');
    ok(await sb.count() === 1 && await p.evaluate(() => { const s = document.querySelector('.search-line'), t = document.querySelector('.trip-summary'); return !!s && !!t && (s.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) > 0; }), 'Pack has a search bar above the packed count');
    await sb.click(); await p.keyboard.type('boo'); await p.waitForTimeout(150);
    const names = await p.locator('.trip-rows > .trip-row-line > .trip-row .restock-name, .trip-rows > .trip-row .restock-name').allInnerTexts();
    ok(names.length === 1 && names[0].startsWith('Boots') && await p.evaluate(() => document.activeElement?.matches('[data-action-input=trip-pack-search]')), `typing 'boo' shows only Boots, box keeps focus (${names.join('|')})`);
    await sb.fill('zzqq'); await p.waitForTimeout(120);
    ok((await p.locator('#view').innerText()).includes('No items match.'), 'no match says so');
    await p.locator('.search-line .search-clear').click(); await p.waitForTimeout(150);
    ok(await p.locator('[data-action-input=trip-pack-search]').inputValue() === '' && await p.locator('.trip-row', { hasText: 'Belt' }).count() === 1, 'the X clears it and every row is back');
    ok(await p.locator('[data-longpress-tip] .tip-x').count() === 1 && (await p.locator('[data-longpress-tip]').innerText()).includes('Hold an item’s name to edit it. Hold its box to pack all of it at once.'), 'the closable press-and-hold tip shows'); }
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 360), 'no sideways scroll');
  ok(!errors.length, 'no errors ' + errors.join('|'));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); await b.close(); server.close();
})();
