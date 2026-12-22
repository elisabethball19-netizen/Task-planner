/* Logic checks for O20: the calendar Task Planner shares with Meal Rotation (sharedHandoffV1:taskCalendar):
   trips, company with guests, busy days and day kinds; repeats; window; written on save, Undo and open; test
   version writes only into the meal test sandbox; How many guests in the company editor (save, cancel, errors).
   Run from the repo root: node tests/calendar_handoff_check.js */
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
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const ev = (o) => ({ id: o.id, kind: o.kind, name: o.name, date: o.date, endDate: o.endDate || null, repeat: o.repeat || 'none', repeatUntil: null, busy: o.busy ?? null, guests: o.guests ?? null, extraPrep: [], done: {}, changedAt: 1 });
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const own = page === 'index.html' ? 'sharedHandoffV1:taskCalendar' : 'mealRotationTestSandboxV1:sharedHandoffV1:taskCalendar';
    const other = page === 'index.html' ? 'mealRotationTestSandboxV1:sharedHandoffV1:taskCalendar' : 'sharedHandoffV1:taskCalendar';
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    const read = k => p.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), k);
    let h = await read(own);
    ok(h && h.app === 'task-planner' && h.version === 1 && h.today === '2026-12-16' && h.from === '2026-12-09' && h.to === '2027-02-17' && Object.keys(h.days).length === 0, `${T}: written on open, empty with nothing planned (${h && h.from}..${h && h.to})`);
    ok(await read(other) === null, `${T}: the other app version's key is never written`);
    await p.evaluate(list => commitChange('Add plan', d => { for (const e of list) d.events.push(e); }), [
      ev({ id: 'trip1', kind: 'trip', name: 'Lake Tahoe', date: '2026-12-22', endDate: '2026-12-24', repeat: 'year' }),
      ev({ id: 'co1', kind: 'company', name: 'Grandma', date: '2026-12-19', endDate: '2026-12-20', guests: 2 }),
      ev({ id: 'co2', kind: 'company', name: 'Neighbors', date: '2027-01-02', endDate: '2027-01-02' }),
      ev({ id: 'b1', kind: 'busy', name: 'Piano lessons', date: '2026-12-17', repeat: 'week', busy: 60 }),
      ev({ id: 'r1', kind: 'reminder', name: 'Call the park', date: '2026-12-18' })]);
    await p.evaluate(() => commitChange('Day kinds', d => { d.settings.dayKinds = { weekly: { 0: 'light' }, dates: { '2026-12-23': 'busy' } }; }));
    h = await read(own);
    ok(JSON.stringify(h.days['2026-12-22']) === JSON.stringify({ trip: { id: 'trip1@2026-12-22', name: 'Lake Tahoe', start: '2026-12-22', end: '2026-12-24' } }), `${T}: a trip day carries the trip and its occurrence id`);
    ok(h.days['2026-12-24']?.trip?.id === 'trip1@2026-12-22' && !h.days['2026-12-25']?.trip, `${T}: every day of the trip, and not after`);
    ok(!h.days['2026-12-23'].dayKind && !h.days['2026-12-24'].busy, `${T}: no busy or day kind on a day she's away`);
    ok(h.days['2026-12-19'].company.guests === 2 && h.days['2026-12-20'].company.id === 'co1@2026-12-19' && h.days['2027-01-02'].company.guests === null, `${T}: company with guests, or null when not filled in`);
    ok(JSON.stringify(h.days['2026-12-17'].busy) === '["Piano lessons"]' && h.days['2027-01-14']?.busy?.[0] === 'Piano lessons', `${T}: weekly busy days repeat through the window`);
    ok(h.days['2026-12-21'].dayKind === 'light' && h.days['2026-12-28'].dayKind === 'light', `${T}: This Week's day kinds come along (light Mondays)`);
    ok(!h.days['2026-12-18'] , `${T}: reminders are left out`);
    // A yearly trip shows again next year only when inside the window: window ends 2027-02-17
    ok(!Object.values(h.days).some(d => d.trip && d.trip.start !== '2026-12-22'), `${T}: only occurrences inside the window`);
    ok(h.household === 0 && JSON.stringify(h.packingFood) === '[]', `${T}: no people and no food section yet`);
    await p.evaluate(() => commitChange('People and food', d => {
      d.people.push(touch({ id: 'p1', name: 'Elisabeth' }), touch({ id: 'p2', name: 'Austin' }));
      d.packSections.push(touch({ id: 's-food', name: 'Food & snacks' }), touch({ id: 's-gear', name: 'Gear' }));
      d.packItems.push(touch({ id: 'i1', name: 'Pretzels', sectionId: 's-food', daily: false, who: [] }), touch({ id: 'i2', name: 'Tent', sectionId: 's-gear', daily: false, who: [] }), touch({ id: 'i3', name: 'Beef jerky', sectionId: 's-food', daily: false, who: [] }));
    }));
    h = await read(own);
    ok(h.household === 2 && JSON.stringify(h.packingFood) === '["Pretzels","Beef jerky"]', `${T}: household size and the packing list's food items (${h.household} ${JSON.stringify(h.packingFood)})`);
    // tripFood (v135, for Meal Rotation's Add to shopping list): the trip's food switched on, minus what's packed
    ok(JSON.stringify(h.tripFood) === '{"trip1@2026-12-22":[]}', `${T}: tripFood lists each trip in the window, empty with no packing list (${JSON.stringify(h.tripFood)})`);
    await p.evaluate(() => commitChange('Pack', d => { const e = d.events.find(x => x.id === 'trip1'); e.packing = { '2026-12-22': { typeId: null, items: [{ id: 'e1', itemId: 'i1', name: '', count: null, got: 0, gotBy: {} }, { id: 'e2', itemId: 'i2', name: '', count: null, got: 0, gotBy: {} }, { id: 'e3', itemId: 'i3', name: '', count: null, got: 1, gotBy: {} }], autoPack: false } }; touch(e); }));
    h = await read(own);
    ok(JSON.stringify(h.tripFood['trip1@2026-12-22']) === '["Pretzels"]', `${T}: only food that's on and not yet packed (Tent is gear, Beef jerky is packed) (${JSON.stringify(h.tripFood)})`);
    await p.evaluate(() => commitChange('Off', d => { const e = d.events.find(x => x.id === 'trip1'); e.packing['2026-12-22'].items = e.packing['2026-12-22'].items.filter(x => x.itemId !== 'i1'); touch(e); }));
    ok(JSON.stringify((await read(own)).tripFood['trip1@2026-12-22']) === '[]', `${T}: switching Pretzels off updates it on the next save`);
    h = await read(own);
    const stamp = h.writtenAt;
    await p.evaluate(() => saveQuietly(d => { d.settings.someUnrelated = 1; }));
    ok((await read(own)).writtenAt === stamp, `${T}: no rewrite when nothing it shares changed`);
    for (let i = 0; i < 3; i++) { await p.click('#undo'); await p.waitForTimeout(50); }   // Off, Pack, then People and food
    h = await read(own);
    ok(h.household === 0 && h.days['2026-12-22'].trip, `${T}: Undo updates it too`);
    await p.click('#redo'); await p.waitForTimeout(50);
    // Company editor: How many guests
    const top = () => p.locator('.form-dialog').last();
    await p.evaluate(() => openEventDialog(appData.events.find(e => e.id === 'co1')));
    ok(await top().locator('[data-field=guests]').inputValue() === '2', `${T}: the company editor shows How many guests`);
    await top().locator('[data-kind=trip]').click();
    ok(await top().locator('[data-field=guests]').count() === 0, `${T}: not on a trip`);
    await top().locator('[data-kind=company]').click();
    ok(await top().locator('[data-field=guests]').inputValue() === '2', `${T}: kept when switching kind back`);
    await top().locator('[data-field=guests]').fill('0'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(50);
    ok(await p.locator('.form-dialog').count() === 1 && await p.evaluate(() => appData.events.find(e => e.id === 'co1').guests) === 2, `${T}: 0 guests is refused, nothing saved`);
    await top().locator('[data-field=guests]').fill('5'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(50);
    ok(await p.evaluate(() => appData.events.find(e => e.id === 'co1').guests) === 5 && (await read(own)).days['2026-12-19'].company.guests === 5, `${T}: saving 5 guests reaches the hand-off`);
    await p.evaluate(() => openEventDialog(appData.events.find(e => e.id === 'co1')));
    await top().locator('[data-field=guests]').fill(''); await top().locator('[aria-label=Cancel]').click(); await p.waitForTimeout(50);
    ok(await p.evaluate(() => appData.events.find(e => e.id === 'co1').guests) === 5, `${T}: Cancel keeps the guests`);
    await p.evaluate(() => openEventDialog(appData.events.find(e => e.id === 'co1')));
    await top().locator('[data-field=guests]').fill(''); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(50);
    ok(await p.evaluate(() => appData.events.find(e => e.id === 'co1').guests) === null, `${T}: emptying it saves no guest count`);
    await p.click('#undo'); await p.waitForTimeout(50);
    ok(await p.evaluate(() => appData.events.find(e => e.id === 'co1').guests) === 5, `${T}: Undo brings the count back`);
    await p.evaluate(() => openEventDialog(null, '2027-01-09', null, 'company'));
    await top().locator('[data-field=name]').fill('The Robinsons with their three kids and both grandparents visiting from far away');
    await top().locator('[data-field=guests]').fill('7');
    await p.screenshot({ path: `${shots}/${T}-o20-guests-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(50);
    ok((await read(own)).days['2027-01-09']?.company?.guests === 7, `${T}: a new visit with guests is shared`);
    // A new day moves the window (fixed clock moved, app comes back)
    await p.clock.setFixedTime(new Date('2026-12-30T10:00:00'));
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    ok((await read(own)).from === '2026-12-23', `${T}: returning on a later day moves the window`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  // The Today app saves through the same files: a tick there must not break the hand-off
  { const ctx = await browser.newContext(); const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(`${base}/today/index.html`); ok(errors.length === 0 && await p.evaluate(() => typeof calendarHandoff === 'function'), 'Today app: loads the hand-off code without errors'); await ctx.close(); }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
