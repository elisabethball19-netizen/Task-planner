/* Trip food added in Meal Rotation comes back to the packing list (her ask 2026-12-22 2:18 PM): sharedHandoffV1:tripFoodAdds. Run: node tests/tripfoodadds_check.js */
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const b = await chromium.launch();
  for (const page of ['test.html', 'index.html']) {
    const key = page === 'test.html' ? 'mealRotationTestSandboxV1:sharedHandoffV1:tripFoodAdds' : 'sharedHandoffV1:tripFoodAdds', T = page.replace('.html', '');
    const ctx = await b.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-22T10:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => commitChange('seed', d => { ensurePackSetup(d); d.settings.packStarters = true; d.settings.packWeatherGuessedV2 = true;
      d.packSections.push(touch({ id: 's-food', name: 'Food & snacks' }));
      d.packItems.push(touch({ id: 'jerky', name: 'Beef jerky', sectionId: 's-food', daily: false, who: [] }));
      d.tripTypes.push(touch({ id: 'k-road', name: 'Road trip', itemIds: [], learnedFrom: null, notes: [] }));
      d.events.push(touch({ id: 'tI', kind: 'trip', name: 'Idaho', date: '2026-12-21', endDate: '2026-12-27', repeat: 'none', packing: { '2026-12-21': { typeId: 'k-road', items: [], autoPack: false } } }),
        touch({ id: 'tOld', kind: 'trip', name: 'Old trip', date: '2026-11-01', endDate: '2026-11-03', repeat: 'none' })); }));
    const write = adds => p.evaluate(([k, adds]) => localStorage.setItem(k, JSON.stringify({ app: 'meal-rotation', version: 1, writtenAt: new Date().toISOString(), adds })), [key, adds]);
    await write([{ id: 'a1', tripId: 'tI@2026-12-21', name: 'Trail mix', addedAt: 'x' }, { id: 'a2', tripId: 'tI@2026-12-21', name: ' beef  JERKY ', addedAt: 'x' }, { id: 'a3', tripId: null, name: 'Granola bars', addedAt: 'x' }, { id: 'a4', tripId: 'tOld@2026-11-01', name: 'Old snack', addedAt: 'x' }, { id: 'a5', tripId: 'gone@2026-12-21', name: 'Ghost', addedAt: 'x' }]);
    await p.reload(); await p.waitForTimeout(250);
    const st = () => p.evaluate(() => { const l = packList(appData.events.find(e => e.id === 'tI'), '2026-12-21'); const nm = id => appData.packItems.find(i => i.id === id)?.name;
      return { trip: l.items.map(x => nm(x.itemId)).sort().join(','), master: appData.packItems.map(i => i.name).sort().join(','), kind: appData.tripTypes.find(t => t.id === 'k-road').itemIds.map(nm).sort().join(','), sec: appData.packItems.find(i => i.name === 'Trail mix')?.sectionId, taken: (appData.settings.mealFoodTaken || []).join(',') }; });
    let s = await st();
    ok(s.trip === 'Beef jerky,Trail mix' && s.kind === 'Beef jerky,Trail mix' && s.sec === 's-food', `${T}: on open, new and existing food go on the Idaho trip and into Road trip (${JSON.stringify(s)})`);
    ok(s.master === 'Beef jerky,Granola bars,Trail mix', `${T}: one master item per name; null trip = master list only; past and unknown trips skipped (${s.master})`);
    ok(s.taken === 'a1,a2,a3,a4,a5' && (await p.locator('.undo-toast').innerText()).includes('from Meal Rotation'), `${T}: each id is taken once, with a toast`);
    await p.evaluate(() => commitChange('off', d => { const e = d.events.find(x => x.id === 'tI'); e.packing['2026-12-21'].items = e.packing['2026-12-21'].items.filter(x => appData.packItems.find(i => i.id === x.itemId)?.name !== 'Trail mix'); touch(e); }));
    await p.reload(); await p.waitForTimeout(250);
    ok((await st()).trip === 'Beef jerky', `${T}: something she takes off doesn't come back`);
    await p.click('#undo').catch(() => {}); 
    await write([{ id: 'a1', tripId: 'tI@2026-12-21', name: 'Trail mix' }, { id: 'a6', tripId: 'tI@2026-12-21', name: 'Apples' }]);
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(200);
    s = await st();
    ok(s.trip === 'Apples,Beef jerky', `${T}: coming back to the app takes new adds only (${s.trip})`);
    await p.click('#undo'); await p.waitForTimeout(100);
    ok((await st()).trip === 'Beef jerky' && (await st()).taken.includes('a6'), `${T}: Undo takes Apples back off and it doesn't return`);
    ok(!errors.length, `${T}: no errors ${errors.join('|')}`);
    await ctx.close();
  }
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); await b.close(); server.close();
})();
