/* Master packing list bulk edit (her pick 2026-12-21 4:31 PM): tick boxes, Select all, the bar, Trip kinds, Edit, Delete, Undo. Both app files. Run: node tests/packbulk_check.js */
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
const LONG = 'Waterproof hiking boots with the good insoles and spare laces';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const file of ['test.html', 'index.html']) {
    const T = file.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/${file}`);
    await p.evaluate(LONG => commitChange('seed', d => { ensurePackSetup(d); d.people = [touch({ id: 'p1', name: 'Elisabeth' }), touch({ id: 'p2', name: 'Robin', birthday: '2020-05-01' })];
      for (let i = 0; i < 40; i++) d.packItems.push(touch({ id: 'c' + i, name: i ? `Clothes item ${String(i).padStart(2, '0')}` : LONG, sectionId: 'pack-clothes', daily: false, who: [] }));
      for (let i = 0; i < 5; i++) d.packItems.push(touch({ id: 'g' + i, name: `Gear item ${i}`, sectionId: 'pack-gear', daily: false, who: [] }));
      d.tripTypes.push(touch({ id: 'k1', name: 'Camping', itemIds: ['g0', 'c1'], learnedFrom: null, notes: [] }), touch({ id: 'k2', name: 'Beach', itemIds: [], learnedFrom: null, notes: [] }));
      d.settings.packStarters = true; }), LONG);
    await p.evaluate(() => openMasterPackList()); await p.waitForTimeout(150);
    const top = () => p.locator('.form-dialog').last();
    // S118: the round button turns green; Back ends picking before it closes the list
    { const tg = () => top().locator('.group-pick-add').innerText(); await top().locator('.group-pick-add').click(); await p.waitForTimeout(80); const a = await tg(); await p.goBack(); await p.waitForTimeout(120); const b = await p.locator('.form-dialog').count() && await tg(); await top().locator('.group-pick-add').click(); await p.waitForTimeout(80); await top().locator('.group-pick-add').click(); await p.waitForTimeout(120);
      ok(a === 'Done' && b === 'Select' && await tg() === 'Select' && await p.locator('.form-dialog').count() === 1, `${T}: the button toggles, and Back ends picking first (${a}, ${b})`);
      await top().locator('.group-pick-add').click(); await p.waitForTimeout(80); ok(!(await top().locator('[data-dialog-act=cancel]').isVisible()), `${T}: the X row steps aside while picking (S140)`); await p.mouse.click(4, 4); await p.waitForTimeout(150); ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => !history.state?.taskPlannerDialog), `${T}: a tap outside closes it while picking, leaving no extra Back step`); await p.evaluate(() => openMasterPackList()); await p.waitForTimeout(150); }
    ok(await top().locator('.pack-select-line').count() === 0 && await top().locator('[data-pick]').count() === 0, `${T}: no picking until the tick box by the title`);
    await top().locator('[aria-label="Select items"]').click(); await p.waitForTimeout(80);
    ok((await top().locator('.pack-select-line .tl-count').innerText()) === 'Pick items to change many at once' && await top().locator('.pack-sel-bar').count() === 0, `${T}: a select line, no bar until something is ticked`);
    await top().locator('.pack-fold-toggle', { hasText: 'Clothes' }).click(); await p.waitForTimeout(80);
    ok(await top().locator('.pack-sel-row').count() === 40, `${T}: open section rows have tick boxes`);
    await top().locator('[data-pick=c0]').check(); await top().locator('[data-pick=c2]').check(); await p.waitForTimeout(60);
    ok((await top().locator('.pack-select-line .tl-count').innerText()) === '2 of 45 selected' && await top().locator('.pack-sel-bar .sel-action').count() === 4, `${T}: ticking two shows 2 of 45 and the bar (Kind, People, Edit, Delete)`);
    await top().locator('[aria-label="Select all in Clothes"]').click(); await p.waitForTimeout(60);
    ok((await top().locator('.pack-select-line .tl-count').innerText()) === '40 of 45 selected' && await top().locator('[aria-label="Deselect all in Clothes"]').count() === 1, `${T}: the section's Select all ticks its 40; it turns into Deselect all`);
    // The bar stays in view while scrolling the long list
    await top().locator('.form-dialog-body').evaluate(b => { b.scrollTop = b.scrollHeight / 2; }); await p.waitForTimeout(60);
    const vis = await top().locator('.pack-sel-bar').evaluate(el => { const r = el.getBoundingClientRect(), b = el.closest('.form-dialog-body').getBoundingClientRect(); return r.bottom <= b.bottom + 1 && r.top >= b.top; });
    ok(vis, `${T}: the bar stays in view mid-scroll`);
    await p.screenshot({ path: `/tmp/task-planner-shots/${T}-pack-bulk-bar-360.png` });
    // Kind (renamed from Trip kinds, her ask 5:43 PM): each kind, no Every trip row (5:45 PM); Camping is 'some'
    await top().locator('[data-sel=kinds]').click(); await p.waitForTimeout(120);
    const kd = top();
    ok((await kd.locator('.switch-option').allInnerTexts()).map(t => t.trim()).join('|') === 'Every trip|Beach|Camping (some)' && await kd.locator('[data-bulk-key=k1]').evaluate(e => e.indeterminate) && (await kd.locator('.form-dialog-title').innerText()) === 'Trip type' && (await kd.locator('[data-bulk-all]').getAttribute('data-state')) === 'mixed', `${T}: Kind lists Every trip and the kinds; Camping shows (some); the title switch shows some`);
    // The title switch: some -> all on -> all off -> back to how they were
    await kd.locator('[data-bulk-all]').click(); await p.waitForTimeout(60);
    ok(await kd.locator('[data-bulk-key]:checked').count() === 3 && (await kd.locator('[data-bulk-all]').getAttribute('data-state')) === 'on', `${T}: the title switch turns every kind on`);
    await kd.locator('[data-bulk-all]').click(); await p.waitForTimeout(60);
    ok(await kd.locator('[data-bulk-key]:checked').count() === 0 && (await kd.locator('[data-bulk-all]').getAttribute('data-state')) === 'off', `${T}: then all off`);
    await kd.locator('[data-bulk-all]').click(); await p.waitForTimeout(60);
    ok(await kd.locator('[data-bulk-key=k1]').evaluate(e => e.indeterminate) && (await kd.locator('[data-bulk-all]').getAttribute('data-state')) === 'mixed', `${T}: then back to how they were`);
    await p.screenshot({ path: `/tmp/task-planner-shots/${T}-pack-bulk-kinds-360.png` });
    // Every trip on switches every kind on; one kind off switches Every trip off (her call 5:48 PM)
    await kd.locator('[data-bulk-key=always]').click(); await p.waitForTimeout(60);
    ok(await kd.locator('[data-bulk-key]:checked').count() === 3, `${T}: Every trip on switches every kind on`);
    await kd.locator('[data-bulk-key=k2]').click(); await p.waitForTimeout(60);
    ok(!(await kd.locator('[data-bulk-key=always]').isChecked()) && await kd.locator('[data-bulk-key=k1]').isChecked(), `${T}: a kind off switches Every trip off`);
    await kd.locator('[data-bulk-all]').click(); await p.waitForTimeout(60); await kd.locator('[data-bulk-all]').click(); await p.waitForTimeout(60);
    await kd.locator('[data-bulk-all]').click(); await p.waitForTimeout(60);
    await kd.locator('[data-bulk-key=k2]').click(); await kd.locator('[data-bulk-key=k1]').click(); await p.waitForTimeout(60);
    const u0 = await p.evaluate(() => undoStack.length);
    await kd.locator('[data-dialog-act=save]').click(); await p.waitForTimeout(150);
    let r = await p.evaluate(() => [appData.tripTypes.find(t => t.id === 'k2').itemIds.length, appData.tripTypes.find(t => t.id === 'k1').itemIds.length, undoStack.length]);
    ok(r[0] === 40 && r[1] === 41 && r[2] === u0 + 1, `${T}: one save puts all 40 on Beach and Camping (the one Gear item stays), one Undo step (${r})`);
    ok((await p.locator('.undo-toast').innerText().catch(() => '')).includes('40 items changed') && await top().locator('.pack-sel-bar').count() === 1, `${T}: a toast says 40 items changed; the ticks stay for more changes`);
    // People (her ask 5:43 PM): who the ticked items are for
    await top().locator('.pack-fold-toggle', { hasText: 'Gear' }).click(); await p.waitForTimeout(80); await top().locator('[data-pick=g1]').check(); await p.waitForTimeout(60);
    ok((await top().locator('.pack-sel-bar .sel-action').allInnerTexts()).map(t => t.trim()).join('|') === 'Type|People|Edit|Delete', `${T}: the bar is Kind, People, Edit, Delete`);
    await top().locator('[data-sel=people]').click(); await p.waitForTimeout(120);
    ok((await top().locator('.switch-option').allInnerTexts()).map(t => t.trim()).join('|') === 'Elisabeth|Robin' && await top().locator('[data-bulk-key]:checked').count() === 0, `${T}: People lists the family, all off (shared)`);
    await p.screenshot({ path: `/tmp/task-planner-shots/${T}-pack-bulk-people-360.png` });
    await top().locator('[data-bulk-key=p2]').click(); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(150);
    r = await p.evaluate(() => [appData.packItems.filter(i => i.who?.join() === 'p2').length, appData.packItems.find(i => i.id === 'g2').who.length]);
    ok(r[0] === 41 && r[1] === 0, `${T}: Robin switched on: the 41 ticked items are for Robin, others untouched (${r})`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    // + in Kind makes a new kind, switched on
    await top().locator('[data-sel=kinds]').click(); await p.waitForTimeout(120);
    await top().locator('.group-pick-add').click(); await p.waitForTimeout(100); await top().locator('[data-field=name]').fill('Ski trip'); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(150);
    ok(await top().locator('[data-bulk-key]:checked').count() === 1 && (await top().locator('.switch-option', { hasText: 'Ski trip' }).count()) === 1, `${T}: + makes Ski trip, switched on`);
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(150);
    ok(await p.evaluate(() => appData.tripTypes.find(t => t.name === 'Ski trip').itemIds.length) === 41, `${T}: saving puts the 41 ticked items on Ski trip`);
    // Edit: only what she picks changes
    await top().locator('[data-sel=edit]').click(); await p.waitForTimeout(120);
    ok(await top().locator('.form-dialog-title').innerText() === 'Edit 41 items' && await top().locator('[aria-pressed=true]').count() === 0, `${T}: Edit 41 items opens with nothing picked`);
    await p.screenshot({ path: `/tmp/task-planner-shots/${T}-pack-bulk-edit-360.png` });
    await top().locator('[data-weather=cold]').click(); await top().locator('[data-bulk-field=who][data-v=everyone]').click(); await p.waitForTimeout(60);
    await top().locator('[data-field=bulk-section]').click(); await p.waitForTimeout(100); const noneYet = !(await p.locator('.choice-option input:checked').count()); await p.locator('.choice-option', { hasText: 'Other' }).last().click(); await p.waitForTimeout(120);
    ok(noneYet && (await top().locator('[data-field=bulk-section]').innerText()).trim() === 'Other', `section: nothing picked beforehand, and Other takes one tap`);
    await top().locator('[data-field=bulk-section]').click(); await p.waitForTimeout(100); await p.locator('.choice-option', { hasText: 'Toiletries' }).click(); await p.waitForTimeout(120); await p.waitForTimeout(100);
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(150);
    r = await p.evaluate(() => { const c = appData.packItems.filter(i => i.id.startsWith('c')); return [c.every(i => i.weather === 'cold' && i.sectionId === 'pack-toiletries' && i.who.join() === 'p1,p2' && i.daily === false), appData.packItems.find(i => i.id === 'g2').weather || '', appData.packItems.find(i => i.id === 'g1').sectionId]; });
    ok(r[0] && r[1] === '' && r[2] === 'pack-toiletries', `${T}: weather, who and section change on the 41; unticked Gear items untouched (${r})`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    // Delete
    const n0 = await p.evaluate(() => appData.packItems.length);
    await top().locator('[data-pick-none]').click(); await p.waitForTimeout(60);
    ok(await top().locator('.pack-sel-bar').count() === 0, `${T}: Deselect all closes the bar`);
    await top().locator('[data-pick=c3]').check(); await top().locator('[data-pick=c4]').check(); await top().locator('[data-sel=delete]').click(); await p.waitForTimeout(150);
    r = await p.evaluate(() => [appData.packItems.length, appData.tripTypes.some(t => t.itemIds.includes('c3'))]);
    ok(r[0] === n0 - 2 && !r[1] && await top().locator('.pack-sel-bar').count() === 0, `${T}: Delete takes the two off the list and every kind; the bar goes`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.packItems.length) === n0 && await top().locator('.prep-line[data-item-id=c3]').count() === 1, `${T}: Undo brings them back and redraws`);
    // Show: Camping limits Select all to that kind
    await top().locator('[data-field=kind-filter]').click(); await p.waitForTimeout(100); await p.locator('.choice-option', { hasText: 'Camping' }).click(); await p.waitForTimeout(120); await p.waitForTimeout(100);
    await top().locator('[aria-label="Select all items"]').click(); await p.waitForTimeout(60);
    const nc = await p.evaluate(() => appData.tripTypes.find(t => t.id === 'k1').itemIds.length);
    ok((await top().locator('.pack-select-line .tl-count').innerText()) === `${nc} of ${nc} selected`, `${T}: with Show: Camping, Select all ticks Camping's ${nc}`);
    // A tap on a name still opens the item
    await top().locator('.prep-line[data-item-id=g0]').click(); await p.waitForTimeout(120);
    ok(await top().locator('.form-dialog-title').innerText() === 'Edit item', `${T}: tapping a name still opens Edit item`);
    // Weather from names (her ask 2026-12-21 7:35 PM): once over her list, and on every new item
    await p.goBack(); await p.waitForTimeout(100); await p.goBack(); await p.waitForTimeout(100); if (await p.locator(".form-dialog").count()) await p.goBack(); await p.waitForTimeout(100);
    const wx = () => p.evaluate(() => Object.fromEntries(appData.packItems.filter(i => /^w\d/.test(i.id)).map(i => [i.name, i.weather || ''])));
    await p.evaluate(() => commitChange('wx', d => { delete d.settings.packWeatherGuessedV1; delete d.settings.packWeatherGuessedV2; [['w1', 'Swimsuit'], ['w2', 'Snow pants'], ['w3', 'Work gloves'], ['w4', 'Sunscreen', 'cold'], ['w5', 'Toothbrush']].forEach(([id, name, weather]) => d.packItems.push(touch({ id, name, sectionId: 'pack-gear', daily: false, who: [], ...(weather ? { weather } : {}) }))); }));
    await p.evaluate(() => guessPackWeatherOnce()); await p.waitForTimeout(100);
    ok(JSON.stringify(await wx()) === JSON.stringify({ Swimsuit: 'warm', 'Snow pants': 'cold', 'Work gloves': '', Sunscreen: 'cold', Toothbrush: '' }), `${T}: obvious names get Cold or Warm; work gloves and her own pick are left alone (${JSON.stringify(await wx())})`);
    ok((await p.locator('.undo-toast').innerText()).includes('2 items tagged'), `${T}: a toast says how many`);
    await p.click('#undo'); await p.waitForTimeout(100);
    ok((await wx()).Swimsuit === '' && await p.evaluate(() => appData.settings.packWeatherGuessedV2 === true), `${T}: one Undo takes the tags off, and it doesn't come back`);
    await p.evaluate(() => guessPackWeatherOnce()); await p.waitForTimeout(80);
    ok((await wx()).Swimsuit === '', `${T}: it only runs once`);
    await p.evaluate(() => commitChange('add', d => addPackItems(d, ['Beach towel', 'Mittens', 'Socks'], 'pack-gear')));
    ok(await p.evaluate(() => ['Beach towel', 'Mittens', 'Socks'].map(n => appData.packItems.find(i => i.name === n).weather || '').join('|')) === 'warm|cold|', `${T}: new items get the guess as they're added`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'All bulk edit checks passed'); process.exit(failures ? 1 : 0);
})();
