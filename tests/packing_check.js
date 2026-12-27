/* Logic checks for O6 packing lists (js/packing.js): amounts, learned kinds of trip, one-at-a-time ticks, the Pack
   prep task ticking itself, repeats, notes, deleting, old data and backups; then the screens on both app files:
   Plan ahead's trip editor, the packing list, adding items, the master list, Today's Pack row, This Week, Quick add,
   Undo and Back. Fixed clock (Wed 2026-12-16). Run from the repo root: node tests/packing_check.js */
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

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  // Plain functions and changes
  {
    const p = await (await browser.newContext()).newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/test.html`);
    const r = await p.evaluate(() => {
      const out = {};
      out.guess = ['Socks', 'T-shirts', 'Underwear', 'Hiking pants', 'Tent', 'Toothbrush', 'Diaper bag for dirty diapers'].map(guessDaily).join();
      out.legacy = [itemDaily({ amount: { per: 'day', n: 1 } }), itemDaily({ amount: { per: 'trip', n: 2 } }), itemDaily({ daily: true }), itemDaily(null)].join();
      const camp = { id: 'camp', kind: 'trip', name: 'Camping', date: '2026-12-18', endDate: '2026-12-20', repeat: 'year', done: {}, changedAt: 1 };
      out.days = tripDays(camp);
      out.startFor = [tripStartFor(camp, '2026-12-16'), tripStartFor(camp, '2026-12-19'), tripStartFor(camp, '2026-12-25')].join();
      out.sectionsBefore = packSections(appData).map(s => s.name).join();
      // Data: a trip that repeats every year
      commitChange('seed', d => { d.events.push(touch({ ...camp })); });
      const before = undoStack.length;
      // A kind of trip, picked on the first trip: it starts learning from it
      commitChange('kind', d => { d.tripTypes.push(touch({ id: 'k-camp', name: 'Camping', itemIds: [], learnedFrom: null, notes: [] })); });
      packChange('Kind', 'camp', '2026-12-18', (d, e, l) => setTripType(d, e, '2026-12-18', l, 'k-camp'));
      out.setup = appData.settings.packSetup === true && appData.packSections.length === 6 && appData.packSections.every(s => Number.isFinite(s.changedAt));
      out.learning = appData.tripTypes[0].learnedFrom;
      packChange('Add', 'camp', '2026-12-18', (d, e, l) => addToTripList(d, l, addPackItems(d, ['Socks', 'Tent', ' socks ', 'Bug spray'], 'pack-gear')));
      out.dedupe = appData.packItems.map(i => i.name).join();
      out.learned = appData.tripTypes[0].itemIds.length;
      // v130: only a move (Add to Camping) changes the kind
      commitChange('Add to Camping', d => { const k = d.tripTypes[0]; k.itemIds = packList(d.events.find(e => e.id === 'camp'), '2026-12-18').items.map(x => x.itemId); touch(k); });
      commitChange('daily', d => { touch(Object.assign(d.packItems.find(i => i.name === 'Socks'), { sectionId: 'pack-clothes', who: 'each' })); });
      out.dailyGuessed = appData.packItems.find(i => i.name === 'Socks').daily === true && appData.packItems.find(i => i.name === 'Tent').daily === false;
      out.ask = packAskDaily(appData, appData.events[0], '2026-12-18');
      packChange('Daily items', 'camp', '2026-12-18', (d, e, l) => { l.daily = 4; l.dailyDays = tripDays(e); });
      out.askAfter = packAskDaily(appData, appData.events[0], '2026-12-18');
      const ev = () => appData.events.find(e => e.id === 'camp'), rows = (s = '2026-12-18') => packRows(appData, ev(), s);
      out.rows = rows().map(x => `${x.name}:${x.got}/${x.need}:${x.sectionId}`).join();
      // Ticking Socks one at a time; a tap on a full row unticks it; Untick one; Tick all
      const socks = rows().find(x => x.name === 'Socks').entry.id;
      for (let i = 0; i < 3; i++) tickPack('camp', '2026-12-18', socks, 'tap');
      out.three = rows().find(x => x.name === 'Socks').got;
      tickPack('camp', '2026-12-18', socks, 'less'); out.less = rows().find(x => x.name === 'Socks').got;
      tickPack('camp', '2026-12-18', socks, 'all'); out.all = rows().find(x => x.name === 'Socks').got;
      tickPack('camp', '2026-12-18', socks, 'tap'); out.wrap = rows().find(x => x.name === 'Socks').got;
      tickPack('camp', '2026-12-18', socks, 'all');
      // Everything packed: the Pack prep task ticks itself; unticking one takes it back
      const packKeyFirst = prepDoneKey(ev(), 'trip-pack', '2026-12-18');
      out.packBefore = !!ev().done[packKeyFirst];
      for (const x of rows()) if (x.got < x.need) tickPack('camp', '2026-12-18', x.entry.id, 'all');
      out.packAfter = ev().done[packKeyFirst];
      tickPack('camp', '2026-12-18', rows().find(x => x.name === 'Tent').entry.id, 'tap');
      out.packUndone = !!ev().done[packKeyFirst];
      // A Pack task she ticked herself stays ticked when something comes off
      setPrepDone(`camp|trip-pack|2026-12-18`, true);
      tickPack('camp', '2026-12-18', rows().find(x => x.name === 'Tent').entry.id, 'tap');
      tickPack('camp', '2026-12-18', rows().find(x => x.name === 'Tent').entry.id, 'tap');
      out.handTick = !!ev().done[packKeyFirst];
      // This trip's own amount
      packChange('count', 'camp', '2026-12-18', (d, e, l) => { l.items.find(x => x.id === socks).count = 7; });
      out.own = rows().find(x => x.name === 'Socks').need + '/' + packList(ev(), '2026-12-18').daily;
      // Next year's trip: a fresh list from the Camping items, nothing ticked, the kind stops learning
      packChange('Kind', 'camp', '2027-12-18', (d, e, l) => setTripType(d, e, '2027-12-18', l, 'k-camp'));
      out.next = rows('2027-12-18').map(x => `${x.name}:${x.got}/${x.need}`).join();
      out.stopped = appData.tripTypes[0].learnedFrom;
      out.differs0 = packTypeDiffers(appData, ev(), '2027-12-18');
      packChange('Add', 'camp', '2027-12-18', (d, e, l) => addToTripList(d, l, addPackItems(d, ['Swimsuit'], 'pack-clothes')));
      out.differs1 = appData.tripTypes[0].itemIds.length === 3 && !appData.tripTypes[0].itemIds.includes(appData.packItems.find(i => i.name === 'Swimsuit').id);
      out.lastYear = rows().length;
      // Deleting a master item: lists keep the name, the kind drops it
      const tentId = appData.packItems.find(i => i.name === 'Tent').id;
      commitChange('Delete packing item', d => { d.packItems = d.packItems.filter(i => i.id !== tentId); d.tripTypes.forEach(t => { t.itemIds = t.itemIds.filter(id => id !== tentId); touch(t); }); });
      out.deleted = rows().some(x => x.name === 'Tent' && x.sectionId === null) && !appData.tripTypes[0].itemIds.includes(tentId);
      // Family: each person, shared, just for one; who's going; one bag at a time; Everyone rows
      commitChange('people', d => { ['Mom', 'Dad', 'Kid'].forEach((n, i) => d.people.push(touch({ id: 'p' + i, name: n }))); });
      const toy = addPackItemsNow('Stuffed bunny', 'pack-gear', 'p2');
      packChange('Add', 'camp', '2026-12-18', (d, e, l) => addToTripList(d, l, [toy]));
      const fam = v => rows().length && packRows(appData, ev(), '2026-12-18', v).map(x => `${x.name}:${x.got}/${x.need}${x.who ? ':' + x.who : ''}`).join();
      out.famAll = fam('all'); out.famKid = fam('p2'); out.famMom = fam('p0'); out.famShared = fam('shared');
      const sk = rows().find(x => x.name === 'Socks').entry.id;
      tickPack('camp', '2026-12-18', sk, 'tap', 'p0'); tickPack('camp', '2026-12-18', sk, 'all', 'p1');
      out.famTick = fam('p0').split(',').find(x => x.startsWith('Socks')) + '|' + fam('all').split(',').find(x => x.startsWith('Socks'));
      const sockAll = () => fam('all').split(',').find(x => x.startsWith('Socks'));
      tickPack('camp', '2026-12-18', sk, 'tap', null, true); out.groupOne = sockAll() + '|' + fam('p0').split(',').find(x => x.startsWith('Socks'));
      tickPack('camp', '2026-12-18', sk, 'less', null, true); out.groupLess = sockAll();
      tickPack('camp', '2026-12-18', sk, 'all', null, true); out.groupFill = sockAll();
      tickPack('camp', '2026-12-18', sk, 'tap', null, true); out.groupEmpty = sockAll();
      packChange('going', 'camp', '2026-12-18', (d, e, l) => { l.people = ['p0', 'p1']; });
      out.notGoing = fam('all');
      commitChange('Delete person', d => { d.people = d.people.filter(p => p.id !== 'p2'); forgetPersonInPacking(d, 'p2'); });
      out.forgot = appData.packItems.find(i => i.id === toy).who + '|' + packList(ev(), '2026-12-18').people.join();
      // Age groups (v76): birthdays put people in Adults / Kids / Little ones (2 and under) on the trip's date
      commitChange('ages', d => { d.people.push(touch({ id: 'pk', name: 'Robin', birthday: '2020-03-01' }), touch({ id: 'pb', name: 'Chloe', birthday: '2024-12-19' })); });
      out.ages = appData.people.map(x => ageOn(x, '2026-12-18')).join();
      out.groups = ['adults', 'kids', 'little'].map(g => groupMembers(appData, g, '2026-12-18').join('+')).join('|') + '|' + groupMembers(appData, 'little', '2027-12-19').join('+');
      const binky = addPackItemsNow('Binky', 'pack-gear', ['@little']), sack = addPackItemsNow('Backpack', 'pack-gear', ['@kids', 'p0']);
      packChange('Add', 'camp', '2026-12-18', (d, e, l) => { l.people = null; addToTripList(d, l, [binky, sack]); });
      out.groupRows = fam('all').split(',').filter(x => /Binky|Backpack/.test(x)).join() + '|' + fam('pb').split(',').filter(x => /Binky|Backpack/.test(x)).join() + '|' + fam('shared').includes('Binky');
      out.groupText = whoText(appData, appData.packItems.find(i => i.id === sack), '2026-12-18') + '|' + whoText(appData, appData.packItems.find(i => i.id === binky), '2026-12-18');
      out.tagGroups = [packTagWho(appData, 'little ones'), packTagWho(appData, 'Kids, Mom'), packTagWho(appData, 'adults')].map(x => x.join('+')).join('|');
      out.grownUp = (() => { const it = { who: ['@little'] }; return itemWho(appData, it, '2027-12-19').length + ':' + itemShared(appData, it); })();
      // Undo walks it all back
      while (undoStack.length > before) undoChange();
      out.undone = appData.packItems.length === 0 && appData.tripTypes.length === 0 && !appData.events[0].packing && !appData.settings.packSetup;
      // Upcoming trips for Quick add
      out.upcoming = upcomingTrips(appData, '2026-12-16').map(x => x.event.name + '@' + x.start).join() + '|' + upcomingTrips(appData, '2026-12-19').length + upcomingTrips(appData, '2026-12-25').length;
      // Old data and backups
      out.old = (d => d.packItems.length === 0 && d.tripTypes.length === 0 && d.packSections.length === 0)(normalizeData({ version: 1, groups: [], tasks: [], supplies: [], settings: {}, week: null, doneLog: [], weekHistory: [], changedAt: 0 }));
      out.pack = [isPackPrep({ id: 'trip-pack', name: 'x' }), isPackPrep({ id: 'z', name: 'Pack the car' }), isPackPrep({ id: 'z', name: 'Backpack repair' })].join();
      return out;
      function addPackItemsNow(name, sec, who) { let id; commitChange('x', d => { ensurePackSetup(d); id = addPackItems(d, [name], sec)[0]; d.packItems.find(i => i.id === id).who = who; }); return id; }
    });
    ok(r.guess === 'true,true,true,true,false,false,false', `daily items guessed from their names (${r.guess})`);
    ok(r.legacy === 'true,false,true,false', 'v62 per-day amounts read as one per day; a set number as just one');
    ok(r.days === 3, 'Fri to Sun counts 3 days (days, not nights)');
    ok(r.startFor === '2026-12-18,2026-12-18,2027-12-18', `the list is for the trip under way or the next one (${r.startFor})`);
    ok(r.sectionsBefore === 'Clothes,Toiletries,Medicine,Electronics,Documents,Gear', 'starter sections');
    ok(r.setup, 'the starter sections become records (with change times) at the first packing change');
    ok(r.learning === null, 'v130: a new kind does not learn from its first trip (switches never change the kind)');
    ok(r.dedupe === 'Socks,Tent,Bug spray', `a name already on the master list is reused, not doubled (${r.dedupe})`);
    ok(r.learned === 0, `new items added on a trip don't join its type by themselves (S98) (${r.learned})`);
    ok(r.dailyGuessed && r.ask && !r.askAfter, 'Socks is guessed as daily; the trip asks about daily items once, until answered');
    ok(r.rows === 'Socks:0/4:pack-clothes,Bug spray:0/1:pack-gear,Tent:0/1:pack-gear', `rows by section then A to Z, Socks 4 daily (${r.rows})`);
    ok(r.three === 3 && r.less === 2 && r.all === 4 && r.wrap === 0, `one-at-a-time ticks: 3 taps = 3, Untick one = 2, Tick all = 4, a tap when full = 0 (${r.three},${r.less},${r.all},${r.wrap})`);
    ok(!r.packBefore && r.packAfter === '2026-12-16' && !r.packUndone, 'everything packed ticks the Pack prep task; unpacking one unticks it');
    ok(r.handTick, 'a Pack task ticked by hand stays ticked');
    ok(r.own === '7/4', 'a trip’s own amount wins and leaves the master amount alone');
    ok(r.next === 'Socks:0/1,Tent:0/1', `next year starts fresh from the Camping items, nothing ticked; Bug spray (Warm from its name, v136) stays off a December trip (${r.next})`);
    ok(r.stopped === null && !r.differs0 && r.differs1, 'a new item added on next year\'s trip leaves Camping as it was (S98)');
    ok(r.famAll === 'Socks:0/21,Bug spray:1/1,Stuffed bunny:0/1:Kid,Tent:0/1', `Everyone: Socks counts all 3 bags' 7 each, shared items, the bunny just for Kid (${r.famAll})`);
    ok(r.famKid === 'Socks:0/7,Stuffed bunny:0/1' && r.famMom === 'Socks:0/7' && r.famShared === 'Bug spray:1/1,Tent:0/1', `one bag at a time: Kid ${r.famKid}; Mom ${r.famMom}; Shared ${r.famShared}`);
    ok(r.famTick === 'Socks:1/7|Socks:8/21', `ticks are per person; Everyone counts every sock (${r.famTick})`);
    ok(r.groupOne === 'Socks:9/21|Socks:2/7' && r.groupLess === 'Socks:8/21', `an Everyone tap packs one more in the first bag not full; Untick one takes one back (${r.groupOne}, ${r.groupLess})`);
    ok(r.groupFill === 'Socks:21/21' && r.groupEmpty === 'Socks:0/21', `Tick all fills every bag; a tap when all are full empties them (${r.groupFill}, ${r.groupEmpty})`);
    ok(r.notGoing === 'Socks:0/14,Bug spray:1/1,Tent:0/1', `only the people going get bags; the bunny stays home (${r.notGoing})`);
    ok(r.ages === ',,6,1', `ages from birthdays on the trip's date; no birthday, no age (${r.ages})`);
    ok(r.groups === 'p0+p1|pk+pb|pb|', `Adults (no birthday counts as adult), Kids, Little ones 2 and under; a year on Chloe is 3 and out (${r.groups})`);
    ok(r.groupRows === 'Backpack:0/3,Binky:0/1:Chloe|Backpack:0/1,Binky:0/1|false', `a Little ones item packs for Chloe only; Kids + Mom packs three bags; neither is shared (${r.groupRows})`);
    ok(r.groupText === 'Kids, Mom|Little ones', `who reads as the group names plus anyone else (${r.groupText})`);
    ok(r.tagGroups === '@little|@kids+p0|@adults', `paste tags [little ones] / [kids, Mom] / [adults] (${r.tagGroups})`);
    ok(r.grownUp === '0:false', 'a Little ones item with nobody that young is for nobody, not shared');
    ok(r.forgot === '|p0,p1', `removing a person: an item just for them becomes shared, trips drop them (${r.forgot})`);
    ok(r.lastYear === 3, 'last year’s list stays as it was');
    ok(r.deleted, 'deleting a master item keeps it by name on trip lists (under Other) and drops it from the kind');
    ok(r.undone, 'Undo takes every packing change back, starter sections included');
    ok(r.upcoming === 'Camping@2026-12-18|10', `upcoming trips for Quick add: a trip under way counts, next year's is too far off (${r.upcoming})`);
    ok(r.old, 'older data without packing lists reads fine');
    ok(r.pack === 'true,true,false', 'the Pack prep task is the starter one or one named Pack …');
    ok(!errors.length, `no page errors (${errors.join(' | ')})`);
  }
  // Screens, both app files
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    await p.click('[data-action=starter]');
    const top = () => p.locator('.form-dialog').last();
    // A trip Thu-Sat: Pack is today (1 day before)
    await p.evaluate(name => commitChange('Add plan', d => { d.events.push(touch({ id: 'trip1', kind: 'trip', name, date: '2026-12-17', endDate: '2026-12-19', repeat: 'none', repeatUntil: null, extraPrep: [], done: {} })); }), LONG_TRIP);
    await p.click('#bottomNav [data-view=today]');
    const packRow = p.locator('.days-open').first().locator('.days-task', { hasText: 'Pack (' });
    ok(await packRow.count() === 1 && await packRow.locator('[data-action=open-packing]').count() === 1, `${T}: Today's Pack task has a suitcase button`);
    await p.screenshot({ path: `${shots}/${T}-o6-today-pack-360.png` });
    // O19 (v101): the Pack button now opens the trip's own page (tests/trips_check.js); the older trip window that the
    // rest of this check covers is opened directly.
    await packRow.locator('[data-action=open-packing]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => currentView) === 'trip', `${T}: Today's Pack button opens the trip page (O19)`);
    await p.goBack(); await p.waitForTimeout(80);
    await p.evaluate(() => openPackingList('trip1', null, renderView)); await p.waitForTimeout(80);
    ok(await top().getAttribute('aria-label') === 'Packing list' && (await top().locator('.pack-trip-dates').textContent()).includes('3 days'), `${T}: it opens the trip's packing list (3 days)`);
    ok(await p.evaluate(() => !document.activeElement || !document.activeElement.matches('input,textarea')), `${T}: nothing focused on open`);
    await p.screenshot({ path: `${shots}/${T}-o6-list-empty-360.png` });
    // New kind of trip
    await top().locator('[data-action=new-kind]').click();
    await top().locator('[data-field=name]').fill('Camping'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await top().locator('[data-pack-type][aria-pressed=true]').textContent() === 'Camping' && await top().locator('[data-learn-tip]').count() === 0, `${T}: a new kind is picked for the trip (no learning tip since v130)`);
    // Add items: new ones typed, into a section
    await top().locator('[data-action=add-items]').click();
    ok(await top().getAttribute('aria-label') === 'Add to packing list', `${T}: + opens Add to packing list`);
    await top().locator('[data-field=name]').fill(LONG_ITEM);
    await top().locator('[data-field=section]').click(); await top().locator('.choice-option', { hasText: 'Clothes' }).click(); await top().locator('[aria-label=Save]').click();
    await top().locator('[aria-label=Add]').click(); await p.waitForTimeout(80);
    ok(await top().locator('.pack-item').count() === 1 && (await top().locator('.pack-section').first().textContent()) === 'Clothes', `${T}: a typed item is added to the trip and the master list, in its section`);
    // Master list: add several at once, set an amount
    await top().locator('[data-action=master]').click();
    ok(await top().getAttribute('aria-label') === 'Master packing list' && await top().locator('[data-master-tip]').count() === 0, `${T}: the master list opens`);
    await top().locator('[data-action=add-item][data-section=pack-clothes]').click();
    await top().locator('[data-field=names]').fill('Socks\nT-shirts\n\nRain jacket');
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await top().locator('.prep-line[data-item-id]').count() === 4, `${T}: several items added at once, one per line`);
    await top().locator('[data-action=add-item][data-section=pack-clothes]').click();
    await top().locator('[data-field=names]').fill('## Kids & baby\nDiapers\n- Pack n play\n\nClothes:\nsocks\nHoodies\n# Other\nMystery thing');
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    const imp = await p.evaluate(() => appData.packItems.slice(-4).map(i => `${i.name}:${packSectionName(appData, i.sectionId)}`).join() + '|' + appData.packSections.map(x => x.name).join());
    ok(imp === 'Diapers:Kids & baby,Pack n play:Kids & baby,Hoodies:Clothes,Mystery thing:Other|Clothes,Toiletries,Medicine,Electronics,Documents,Gear,Kids & baby', `${T}: a pasted list with headings fills its sections, makes new ones, skips repeats (${imp})`);
    await top().locator('[data-action=add-item][data-section=pack-clothes]').click();
    await top().locator('[data-field=names]').fill('## Before each trip\nWater plants (1 day before, 10 min)\nTurn down the water heater (same day, 5 min)\nWithdraw money\nPack (2 days before)\n## Gear\nCamping chairs');
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(120);
    const prep = await p.evaluate(() => prepListFor(appData, 'trip').prep.map(x => `${x.name}:${x.daysBefore}:${x.minutes}`).join());
    ok(prep.endsWith('Pack:1:60,Water plants:1:10,Turn down the water heater:0:5,Withdraw money:1:null') && await p.evaluate(() => appData.packItems.some(i => i.name === 'Camping chairs')) && (await p.textContent('.undo-toast')).includes('3 prep tasks'), `${T}: '## Before each trip' lines join the trip prep list (days and minutes read, repeats skipped) (${prep})`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.packItems.length === 4 && appData.packSections.length === 6), `${T}: one Undo takes the whole paste back`);
    ok((await top().locator('.prep-line[data-item-id]', { hasText: 'Socks' }).first().textContent()) === 'Socks · One per day' && (await top().locator('.prep-line[data-item-id]', { hasText: 'Rain jacket' }).textContent()) === 'Rain jacket', `${T}: Socks is guessed as one per day, Rain jacket as just one`);
    await top().locator('.prep-line[data-item-id]', { hasText: 'Socks' }).click();
    ok(await top().locator('[data-many=day]').isChecked() && await top().locator('[data-who-person]').count() === 0 && (await top().locator('.cal-none', { hasText: 'Settings > People' }).count()) === 1 && await top().locator('[data-field=n]').count() === 0, `${T}: the item window has Just one / One per day (no number boxes); Who is it for points to Settings > People with no family yet`);
    await p.screenshot({ path: `${shots}/${T}-o6-edit-item-360.png` });
    await top().locator('.form-dialog-actions [aria-label=Cancel]').click(); await p.waitForTimeout(80);
    await p.screenshot({ path: `${shots}/${T}-o6-master-360.png`, fullPage: true });
    await top().locator('.form-dialog-actions [aria-label=Cancel]').click(); await p.waitForTimeout(80);
    // Back on the trip: pick Socks and the rest from the master list
    await top().locator('[data-action=add-items]').click();
    ok(await top().locator('[data-pick]').count() === 3, `${T}: Add lists only the master items not on the trip`);
    await top().locator('[data-field=name]').fill('sock');
    ok(await top().locator('[data-pick]').count() === 1 && await top().locator('[data-new-row]').isVisible(), `${T}: typing filters the list`);
    await top().locator('[data-field=name]').fill('');
    // Tapping a name opens it for this trip (v78); the switch alone adds it
    await top().locator('[data-edit-pick]', { hasText: 'Rain jacket' }).click(); await p.waitForTimeout(60);
    ok(await top().getAttribute('aria-label') === 'Edit for this trip' && await top().locator('[data-field=trip-count]').count() === 0, `${T}: tapping an item's name in Add opens Edit for this trip`);
    await top().locator('[data-field=item-name]').fill('Rain shell'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(60);
    const pick = top().locator('.pack-pick', { hasText: 'Rain shell' });
    ok(await pick.count() === 1 && (await pick.textContent()).includes('this trip') && await pick.locator('[data-pick]').isChecked() && await p.evaluate(() => appData.packItems.some(i => i.name === 'Rain jacket')), `${T}: a trip-only edit in Add picks the item and marks it 'this trip'; the master list is unchanged`);
    await p.screenshot({ path: `${shots}/${T}-o6-add-edited-360.png` });
    await pick.locator('[data-edit-pick]').click(); await p.waitForTimeout(60);
    await top().locator('[data-field=item-name]').fill('Rain jacket'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(60);
    ok(!(await top().locator('.pack-pick', { hasText: 'Rain jacket' }).textContent()).includes('this trip'), `${T}: changing it back clears the trip-only change`);
    for (const x of await top().locator('[data-pick]').all()) await x.check();
    await top().locator('[aria-label=Add]').click(); await p.waitForTimeout(200);
    ok(await top().getAttribute('aria-label') === 'Daily items' && (await top().locator('.cover-text').textContent()) === 'This trip is 3 days. How many of each daily item?' && (await top().locator('.field-hint').first().textContent()).includes('Socks'), `${T}: adding a daily item asks once: This trip is 3 days. How many of each daily item?`);
    await p.screenshot({ path: `${shots}/${T}-o6-daily-question-360.png` });
    { const hint = () => top().locator('[data-daily-hint]').textContent(), box = top().locator('[data-field=daily]');
      ok(await box.inputValue() === '1' && await top().locator('[data-per=true]').isChecked() && await hint() === '3 of each on this trip (3 days).' && Math.round((await box.boundingBox()).width) === 48, `${T}: it starts at 1 Per day, 3 of each`);
      await box.fill('2'); ok(await hint() === '6 of each on this trip (3 days).', `${T}: 2 a day is 6`); await box.fill('40'); await top().locator('[data-dialog-act=save]').click(); ok(await top().getAttribute('aria-label') === 'Daily items', `${T}: more than 99 in all is refused`);
      await box.fill('1'); await top().locator('[data-per=false]').check(); ok(await hint() === '1 of each on this trip.', `${T}: 1 Per trip is just one each`); await top().locator('[data-per=true]').check(); }
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(80);
    const socks = top().locator('.pack-item', { hasText: 'Socks' });
    ok(await top().getAttribute('aria-label') === 'Packing list' && await top().locator('.pack-item').count() === 4 && (await socks.locator('.pack-count').textContent()) === '0 of 3' && (await top().locator('[data-action=daily]').textContent()) === 'Daily items: 3 each', `${T}: Yes gives Socks 0 of 3, and the list says Daily items: 3 each`);
    // Numbers set before keep their meaning (S101)
    for (const [daily, dailyDays, want] of [[3, 3, '1:true'], [6, 3, '2:true'], [4, 3, '4:false'], [1, 3, '1:false'], [5, 5, '1:true'], [null, null, '1:true']]) {
      await p.evaluate(([a, b]) => { const e = appData.events.find(x => x.packing && Object.values(x.packing)[0]?.items.length), s = Object.keys(e.packing)[0]; window._keep = JSON.stringify(e.packing); if (a) Object.assign(e.packing[s], { daily: a, dailyDays: b }); else { delete e.packing[s].daily; delete e.packing[s].dailyDays; } openPackDailyDialog(e.id, s); }, [daily, dailyDays]); await p.waitForTimeout(80);
      const got = await top().locator('[data-field=daily]').inputValue() + ':' + await top().locator('[data-per=true]').isChecked(); ok(got === want, `${T}: ${daily} of each set for ${dailyDays} days shows as ${got}`);
      await p.goBack(); await p.waitForTimeout(80); await p.evaluate(() => { appData.events.find(x => x.packing && Object.values(x.packing)[0]?.items.length).packing = JSON.parse(window._keep); }); }
    await socks.locator('.done-check').click(); await socks.locator('.done-check').click();
    ok((await top().locator('.pack-item', { hasText: 'Socks' }).locator('.pack-count').textContent()) === '2 of 3' && !(await top().locator('.pack-item', { hasText: 'Socks' }).locator('.done-check').isChecked()), `${T}: each tap ticks one sock (2 of 3, box not full yet)`);
    await top().locator('.pack-item', { hasText: 'Socks' }).locator('[data-action=pack-row]').click();
    ok(await top().locator('.pack-actions .task-action').count() === 4, `${T}: the row's menu has Untick one, Tick all, Edit, Remove`);
    await top().locator('[data-action=pack-all]').click();
    ok(await top().locator('.pack-item', { hasText: 'Socks' }).evaluate(n => n.classList.contains('done')) && await top().locator('[data-action=pack-all]').isDisabled(), `${T}: Tick all fills it`);
    await top().locator('[data-action=pack-edit]').click(); await p.waitForTimeout(60);
    ok(await top().getAttribute('aria-label') === 'Edit for this trip' && await top().locator('[data-field=to-master]').count() === 0 && await top().locator('[aria-label="Delete item"]').count() === 0, `${T}: Edit opens the item for this trip, no Update master list box (v110: the master list button on the Packing tab), no Delete`);
    // Her ask 2026-12-21: one How many, number prefilled with the guess and Per day / Per trip picked from it
    ok(await top().locator('[data-field=trip-count]').inputValue() === '1' && await top().locator('[data-per=true]').isChecked() && (await top().locator('[data-count-hint]').textContent()).startsWith('3 on this trip (3 days)'), `${T}: How many shows 1, Per day picked, 3 on this trip`);
    ok(await top().locator('.cal-section-title', { hasText: 'How many for this trip' }).count() === 0 && await top().locator('[data-many]').count() === 0, `${T}: no separate How many for this trip or Just one / One per day`);
    await top().locator('[data-field=trip-count]').fill('2');
    ok((await top().locator('[data-count-hint]').textContent()).startsWith('6 on this trip'), `${T}: typing 2 per day says 6 on this trip`);
    await p.screenshot({ path: `${shots}/${T}-o6-howmany-360.png` });
    await top().locator('[data-per=false]').check(); await p.waitForTimeout(40);
    ok(await top().locator('[data-field=trip-count]').inputValue() === '2' && (await top().locator('[data-count-hint]').textContent()).startsWith('2 on this trip'), `${T}: Per trip keeps the number: 2 on this trip`);
    await top().locator('[data-per=true]').check(); await p.waitForTimeout(40);
    // A trip-only change: rename and make it just one; the master list keeps Socks as it was
    await top().locator('[data-field=item-name]').fill('Wool socks'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await top().locator('.pack-item', { hasText: 'Wool socks' }).count() === 1 && await p.evaluate(() => appData.packItems.some(i => i.name === 'Socks') && !appData.packItems.some(i => i.name === 'Wool socks')), `${T}: a trip-only edit renames it on this trip, not on the master list`);
    ok((await top().locator('.pack-item', { hasText: 'Wool socks' }).locator('.pack-count').textContent()) === '3 of 6', `${T}: How many changes this trip's number (3 of 6)`);
    if (!(await top().locator('[data-action=pack-edit]').count())) await top().locator('.pack-item', { hasText: 'Wool socks' }).locator('[data-action=pack-row]').click();
    await top().locator('[data-action=pack-edit]').click(); await p.waitForTimeout(60);
    ok(await top().locator('[data-field=item-name]').inputValue() === 'Wool socks', `${T}: editing again starts from this trip's version`);
    await top().locator('[data-field=item-name]').fill('Socks'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => !Object.values(appData.events.find(e => e.id === 'trip1').packing)[0].items.some(x => x.over)), `${T}: changing it back to the master version leaves no trip-only change`);
    // Saving a trip change to the master list: the Packing tab's master list button (v110, tests/trips_check.js)
    // Notes
    await top().locator('[data-action=add-note]').click();
    await top().locator('[data-field=note]').fill('We needed more covers'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok((await top().locator('.prep-line[data-note-id]').textContent()).includes('We needed more covers'), `${T}: a note is kept for Camping trips`);
    await top().locator('.prep-line[data-note-id]').click();
    await top().locator('[data-action=note-pack]').click(); await p.waitForTimeout(150);
    ok(await top().getAttribute('aria-label') === 'Add to packing list' && (await top().locator('[data-field=name]').inputValue()) === 'We needed more covers', `${T}: Add to packing list opens Add with the note's words`);
    await top().locator('[data-field=name]').fill('Extra blankets'); await top().locator('[aria-label=Add]').click(); await p.waitForTimeout(80);
    ok((await top().locator('.prep-line[data-note-id] .pack-used').textContent()) === 'On the packing list' && await top().locator('.pack-item', { hasText: 'Extra blankets' }).count() === 1, `${T}: the note is marked and the item is on the list`);
    await top().locator('.prep-line[data-note-id]').click();
    await top().locator('[data-action=note-prep]').click(); await p.waitForTimeout(150);
    ok(await top().getAttribute('aria-label') === 'Add prep task', `${T}: Add as a prep task opens the prep task window`);
    await top().locator('[data-prep=name]').fill('Wash the camping blankets'); await top().locator('[data-prep=days]').fill('3'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events[0].extraPrep.some(x => x.name === 'Wash the camping blankets' && x.daysBefore === 3)), `${T}: it becomes a prep task for this trip`);
    await p.screenshot({ path: `${shots}/${T}-o6-list-360.png`, fullPage: true });
    // Pack everything: Today's Pack task ticks itself
    for (let i = 0; i < 20 && await top().locator('.pack-item:not(.done)').count(); i++) {
      const row = top().locator('.pack-item:not(.done)').first();
      if (await row.locator('.pack-count').count()) { if (await row.locator('[data-action=pack-row]').getAttribute('aria-expanded') !== 'true') await row.locator('[data-action=pack-row]').click(); await top().locator('[data-action=pack-all]').click(); }
      else await row.locator('.done-check').click();
    }
    ok(await top().locator('.pack-item:not(.done)').count() === 0, `${T}: everything packed`);
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0, `${T}: Back closes the packing list`);
    ok(await p.locator('.days-open').first().locator('.days-task', { hasText: 'Pack (' }).locator('.done-check').isChecked(), `${T}: Today's Pack task is ticked`);
    // Undo takes back the last tick, and Pack with it
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(!(await p.locator('.days-open').first().locator('.days-task', { hasText: 'Pack (' }).locator('.done-check').isChecked()), `${T}: Undo unpacks the last item and unticks Pack`);
    // This Week: the Pack line opens the list
    await p.click('#bottomNav [data-view=week]');
    await p.locator('.plan-event [data-action=open-packing]').first().click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => currentView) === 'trip', `${T}: This Week's Pack line opens the trip page (O19)`);
    await p.goBack(); await p.waitForTimeout(80);
    // One trip window (v87): Plan ahead's trip opens it: dates (tap to edit the trip), Before you leave, then packing
    // v125 (her design 2026-12-21): the row opens the trip's window; its suitcase opens Pack.
    await p.click('[data-action=plan-ahead]'); await top().locator('[data-pack-trip=trip1]').first().click(); await p.waitForTimeout(150);
    ok(await p.evaluate(() => currentView + ':' + viewParams.eventId) === 'trip:trip1' && await p.locator('.form-dialog').count() === 0, `${T}: Plan ahead's suitcase closes the calendar and opens Pack (O19)`);
    await p.goBack(); await p.waitForTimeout(80);
    await p.evaluate(() => openPackingList('trip1', null, renderView)); await p.waitForTimeout(100);
    if (await top().getAttribute('aria-label') === 'Daily items') { await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(60); }
    ok(await top().getAttribute('aria-label') === 'Packing list' && (await top().locator('.form-dialog-title').textContent()).startsWith('Family reunion') && (await top().locator('.pack-trip-dates').textContent()).includes('3 days') && (await top().locator('[data-action=edit-trip]').textContent()) === 'Edit trip: name, dates, repeat', `${T}: a trip in Plan ahead opens the one trip window, titled with the trip's name`);
    ok(await top().locator('[data-prep-on]').count() === 0 && /^\d+ of \d+ on$/.test(await top().locator('.pack-prep-count').textContent()) && (await top().locator('.cal-section-title', { hasText: 'Trip type' }).count()) === 1, `${T}: Before you leave starts folded, showing how many are on`);
    await top().locator('.pack-prep-toggle').click(); await p.waitForTimeout(60);
    ok(await top().locator('[data-prep-on]').count() >= 1 && await top().locator('.pack-prep-chevron').getAttribute('aria-expanded') === 'true', `${T}: tapping the heading opens it; each task has an on/off switch`);
    await p.screenshot({ path: `${shots}/${T}-o6-trip-window-360.png`, fullPage: true });
    const mail = top().locator('.pack-prep', { hasText: 'Ask someone to take in the mail' });
    await mail.locator('[data-prep-on]').uncheck(); await p.waitForTimeout(80);
    ok(!(await mail.locator('[data-prep-on]').isChecked()) && await p.evaluate(() => { const e = appData.events.find(x => x.id === 'trip1'); return !prepItems(appData, e, Object.keys(e.packing)[0]).some(x => x.prep.name.startsWith('Ask someone')) && prepListFor(appData, 'trip').prep.some(x => x.name.startsWith('Ask someone')); }), `${T}: switching a task off takes it off this trip's to-do list only; the row stays, switched off`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    ok(await mail.locator('[data-prep-on]').isChecked(), `${T}: Undo switches it back on, on the open window`);
    // Prep tasks change right here (v91): this trip only, unless Also save to the master list
    const prepName = n => top().locator('[data-prep-edit]', { hasText: n });
    await prepName('Get the car tuned up').click(); await p.waitForTimeout(60);
    ok(await top().locator('[data-prep=to-master]').count() === 0 && (await top().locator('.cal-section-title', { hasText: 'Prep task' }).count()) === 1, `${T}: tapping a prep task opens it: a Prep task heading, no Update master list box (v111: the row's master list button)`);
    await top().locator('[data-prep=name]').fill('Get the van tuned up'); await top().locator('[data-prep=days]').fill('10'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok((await prepName('Get the van tuned up').textContent()).includes('this trip') && await p.evaluate(() => prepListFor(appData, 'trip').prep.some(x => x.name === 'Get the car tuned up')), `${T}: a trip-only change shows 'this trip'; the master list keeps the old task`);
    await top().locator('[data-action=add-trip-prep]').click(); await p.waitForTimeout(60);
    await top().locator('[data-prep=name]').fill('Pick up the rental car'); await top().locator('[data-prep=days]').fill('0'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await prepName('Pick up the rental car').count() === 1 && await p.evaluate(() => !prepListFor(appData, 'trip').prep.some(x => x.name === 'Pick up the rental car') && appData.events.find(e => e.id === 'trip1').extraPrep.some(x => x.name === 'Pick up the rental car')), `${T}: + adds a prep task to this trip only`);
    await prepName('Ask someone to take in the mail').click(); await p.waitForTimeout(60);
    await top().locator('[aria-label="Delete prep task"]').click(); await p.waitForTimeout(80);
    ok(!(await top().locator('.pack-prep', { hasText: 'Ask someone to take in the mail' }).locator('[data-prep-on]').isChecked()) && await p.evaluate(() => prepListFor(appData, 'trip').prep.some(x => x.name === 'Ask someone to take in the mail')) && (await p.textContent('.undo-toast')).includes('switched off for this trip'), `${T}: deleting a shared prep task here switches it off for this trip only`);
    await prepName('Do the laundry').click(); await p.waitForTimeout(60);
    await top().locator('[data-prep=minutes]').fill('45'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => prepListFor(appData, 'trip').prep.find(x => x.name === 'Do the laundry for the trip').minutes === 30), `${T}: a changed prep task changes this trip only`);
    await p.screenshot({ path: `${shots}/${T}-o6-trip-prep-edits-360.png`, fullPage: true });
    for (let i = 0; i < 4; i++) { await p.evaluate(() => undoChange()); await p.waitForTimeout(60); }
    ok(await prepName('Get the car tuned up').count() === 1 && await prepName('Ask someone to take in the mail').count() === 1 && await prepName('Pick up the rental car').count() === 0 && await p.evaluate(() => prepListFor(appData, 'trip').prep.find(x => x.name === 'Do the laundry for the trip').minutes === 30), `${T}: each change is one Undo step`);
    await top().locator('[data-action=edit-trip]').click(); await p.waitForTimeout(80);
    ok(await top().getAttribute('aria-label') === 'Edit trip' && await top().locator('[data-action=pack-trip], [data-action=pack-master]').count() === 0, `${T}: the dates line opens Edit trip, which has no packing rows`);
    await top().locator('[aria-label=Name]').fill('Reunion at the cabin'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(100);
    ok((await top().locator('.form-dialog-title').textContent()) === 'Reunion at the cabin', `${T}: renaming the trip renames the window`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    await p.goBack(); await p.goBack(); await p.waitForTimeout(100);
    ok(await p.locator('.form-dialog').count() === 0, `${T}: Back closes them one at a time`);
    // Quick add: Packing list
    await p.click('.fab, [data-action=quick-add], .quick-add-fab').catch(() => {});
    if (!(await p.locator('.form-dialog').count())) await p.evaluate(() => openQuickAdd());
    ok(await top().locator('[data-mode=pack]').count() === 1, `${T}: Quick add offers Packing list when a trip is coming up`);
    await top().locator('[data-mode=pack]').click();
    await top().locator('[data-field=name]').fill('socks');
    ok(await top().locator('[data-pack-section]').isHidden(), `${T}: an item already on the master list needs no section`);
    await top().locator('[data-field=name]').fill('Bug spray');
    ok(await top().locator('[data-pack-section]').isVisible() && (await top().locator('.field-hint', { hasText: 'For Family reunion' }).count()) === 1 && await top().locator('[data-trip]').count() === 0, `${T}: a new item asks for its section; one trip is named, not a lone button`);
    await p.screenshot({ path: `${shots}/${T}-o6-quick-add-360.png` });
    await top().locator('[aria-label="Add task"]').click(); await p.waitForTimeout(100);
    ok(await p.evaluate(() => appData.packItems.some(i => i.name === 'Bug spray') && Object.values(appData.events[0].packing)[0].items.some(x => x.name === 'Bug spray')) && (await p.textContent('.undo-toast')).includes('Bug spray'), `${T}: Quick add puts it on the trip and the master list`);
    // Backup keeps it all
    const back = await p.evaluate(() => { const b = JSON.parse(JSON.stringify(appData)); const d = normalizeData(b); validateData(d); return d.packItems.length + ':' + d.tripTypes.length + ':' + d.packSections.length; });
    ok(back === '6:1:6', `${T}: the saved data (and so a backup) holds items, kinds and sections (${back})`);
    // Width: nothing scrolls sideways at 360px
    await p.evaluate(() => openPackingList('trip1')); await p.waitForTimeout(80);
    ok(await top().locator('.form-dialog-body').evaluate(b => b.scrollWidth <= b.clientWidth + 1), `${T}: the packing list fits 360px`);
    // People in Settings, then one bag at a time
    await p.goBack(); await p.waitForTimeout(80);
    await p.click('#settings'); await p.click('[data-settings-group=people] summary');
    ok((await p.locator('#peopleSlot .cal-none').count()) === 1, `${T}: Settings > People starts empty, with Add a person`);
    for (const n of ['Elisabeth', 'Mark', 'Alexandra Rose']) { await p.click('#peopleSlot [data-action=add-person]'); await top().locator('[data-field=name]').fill(n); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(60); }
    ok(await p.locator('#peopleSlot [data-person-id]').count() === 3 && await p.evaluate(() => appData.people.map(x => x.name).join()) === 'Elisabeth,Mark,Alexandra Rose', `${T}: three people added in Settings > People`);
    // A birthday on a person (v76): optional, shows the age beside the name
    await p.click('#peopleSlot [data-person-id]:nth-child(3)'); await p.waitForTimeout(60);
    ok(await top().locator('input[type=date][data-field=birthday]').count() === 1, `${T}: the person window has an optional Birthday`);
    await p.screenshot({ path: `${shots}/${T}-o6-person-birthday-360.png` });
    await top().locator('[data-field=birthday]').fill('2030-01-01'); await top().locator('[aria-label=Save]').click();
    ok((await top().locator('.form-dialog-error').textContent()).includes('future'), `${T}: a birthday in the future is refused`);
    await top().locator('[data-field=birthday]').fill(await p.evaluate(() => addDays(todayString(), -365 * 2 - 10)));
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(60);
    ok((await p.locator('#peopleSlot [data-person-id]').nth(2).textContent()) === 'Alexandra Rose · 2' && await p.evaluate(() => groupMembers(appData, 'little').length === 1), `${T}: Settings > People shows her age, and she is a Little one`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(60);
    await p.click('#peopleSlot [data-action=add-person]'); await top().locator('[data-field=name]').fill('mark'); await top().locator('[aria-label=Save]').click();
    ok((await top().locator('.form-dialog-error').textContent()).includes('already'), `${T}: the same name twice is refused`);
    await top().locator('[aria-label=Cancel]').click(); await p.waitForTimeout(60);
    await p.screenshot({ path: `${shots}/${T}-o6-settings-people-360.png` });
    await p.click('#settingsDone'); await p.waitForTimeout(60);
    // A pasted line can say who it's for, and pasting again updates items already there (v72)
    await p.evaluate(() => openMasterPackList()); await p.waitForTimeout(80);
    await top().locator('[data-action=add-item]').first().click();
    await top().locator('[data-field=names]').fill('## Clothes\nSocks [everyone]\nRain jacket [shared]\nSun hat [Alexandra]\nMystery hat [nobody we know]');
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(100);
    const tags = await p.evaluate(() => ['Socks', 'Rain jacket', 'Sun hat', 'Mystery hat'].map(n => whoText(appData, findPackItemByName(appData, n))).join());
    ok(tags === 'Everyone,Shared,Alexandra Rose,Shared' && (await p.textContent('.undo-toast')).includes('2 items added, 1 item updated'), `${T}: [everyone] / [shared] / [a first name] on pasted lines set who; a name not in People changes nothing (${tags})`);
    await p.evaluate(() => { undoChange(); }); await p.waitForTimeout(60);
    await p.goBack(); await p.waitForTimeout(60);
    await p.evaluate(() => commitChange('t', d => { touch(Object.assign(d.packItems.find(i => i.name === 'Socks'), { who: 'each' })); })); 
    await p.evaluate(() => openPackingList('trip1')); await p.waitForTimeout(150);
    if (await top().getAttribute('aria-label') === 'Daily items') { await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(60); }
    ok((await top().locator('.pack-going').textContent()) === 'Who’s going: Everyone' && await top().locator('[data-pack-view]').count() === 5, `${T}: the list shows Who's going and Everyone / 3 names / Shared`);
    const sock = () => top().locator('.pack-item', { hasText: 'Socks' });
    ok((await sock().locator('.pack-count').textContent()) === '0 of 18', `${T}: Everyone counts Socks for 3 people together (0 of 18)`);
    await sock().locator('.done-check').click(); await p.waitForTimeout(60);
    ok((await sock().locator('.pack-count').textContent()) === '1 of 18', `${T}: a tap in Everyone packs one sock (1 of 18)`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(60);
    await top().locator('[data-pack-view]', { hasText: 'Alexandra Rose' }).click();
    ok(await top().locator('[data-pack-view][aria-pressed=true]').textContent() === 'Alexandra Rose' && (await sock().locator('.pack-count').textContent()) === '0 of 6', `${T}: one person's bag: their own socks (0 of 6)`);
    await top().locator('[data-pack-view=shared]').click();
    ok(await sock().count() === 0 && await top().locator('.pack-item').count() > 0, `${T}: Shared holds the shared items, not anyone's socks`);
    await top().locator('[data-pack-view]', { hasText: 'Alexandra Rose' }).click();
    await sock().locator('.done-check').click();
    ok((await sock().locator('.pack-count').textContent()) === '1 of 6', `${T}: ticking in a person's bag counts for them`);
    await p.screenshot({ path: `${shots}/${T}-o6-person-bag-360.png` });
    await top().locator('.pack-going').click();
    await top().locator('[data-going]').nth(1).uncheck(); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok((await top().locator('.pack-going').textContent()) === 'Who’s going: Elisabeth, Alexandra Rose' && await top().locator('[data-pack-view]').count() === 4, `${T}: Who's going leaves Mark at home`);
    // Item window: Who is it for
    await top().locator('[data-action=master]').click(); await top().locator('.pack-fold-toggle', { hasText: 'Clothes' }).click();   // S40: sections start closed
    await top().locator('.prep-line[data-item-id]', { hasText: 'Rain jacket' }).click();
    ok(await top().locator('[data-who-person]').count() === 3 && await top().locator('[data-who-person]:checked').count() === 0 && (await top().locator('[data-who-tip]').textContent()).includes('leave everyone off'), `${T}: Who is it for is a list of the family's names, none ticked for a shared item, with the shared tip`);
    ok(await top().locator('[data-who-group]').count() === 0 && (await top().locator('.cal-section-title', { hasText: 'Item' }).count()) === 1 && (await top().locator('.cal-section-title', { hasText: 'Section' }).count()) === 1, `${T}: names only (no group switches); Item and Section headings like the others`);
    await top().locator('[data-who-person]').nth(2).check();
    await p.screenshot({ path: `${shots}/${T}-o6-item-who-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok((await top().locator('.prep-line[data-item-id]', { hasText: 'Rain jacket' }).textContent()) === 'Rain jacket · Alexandra Rose' && (await top().locator('[data-action=people]').textContent()) === 'Elisabeth, Mark, Alexandra Rose', `${T}: the master list shows who and the Family line`);
    await p.screenshot({ path: `${shots}/${T}-o6-master-family-360.png` });
    // An age-group item opens with its people switched on and keeps the rule when the names aren't touched
    await p.evaluate(() => commitChange('t', d => touch(Object.assign(d.packItems.find(i => i.name === 'Rain jacket'), { who: ['@adults'] }))));
    await top().locator('.prep-line[data-item-id]', { hasText: 'Rain jacket' }).click(); await p.waitForTimeout(60);
    ok(await top().locator('[data-who-person]:checked').count() === 3, `${T}: an Adults item opens with the adults switched on (no birthdays yet: all three)`);
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(60);
    ok(await p.evaluate(() => JSON.stringify(appData.packItems.find(i => i.name === 'Rain jacket').who)) === '["@adults"]', `${T}: saving without touching the names keeps the age rule`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(40); await p.evaluate(() => undoChange()); await p.waitForTimeout(60);
    // Delete an item, then Undo on the toast: it is back on the master list still open (her report 2026-12-20)
    const rj = () => top().locator('.prep-line[data-item-id]', { hasText: 'Rain jacket' });
    await rj().click(); await top().locator('[aria-label="Delete item"]').click(); await p.waitForTimeout(100);
    ok(await rj().count() === 0 && (await p.textContent('.undo-toast')).includes('Rain jacket deleted'), `${T}: deleting an item takes it off the master list`);
    await p.click('.undo-toast .toast-undo'); await p.waitForTimeout(100);
    ok(await rj().count() === 1 && await p.locator('.form-dialog').count() >= 1, `${T}: Undo brings it back on the open master list`);
    await p.evaluate(() => redoChange()); await p.waitForTimeout(80);
    ok(await rj().count() === 0, `${T}: Redo takes it off again`);
    await p.evaluate(() => undoChange()); await p.waitForTimeout(80);
    await p.goBack(); await p.waitForTimeout(80);
    ok(await top().locator('.form-dialog-body').evaluate(b => b.scrollWidth <= b.clientWidth + 1), `${T}: the family list fits 360px`);
    await p.screenshot({ path: `${shots}/${T}-o6-everyone-360.png` });
    // The suitcase in the top bar opens Packing: the master list, then the trips coming up (v77)
    while (await p.locator('.form-dialog').count()) { await p.goBack(); await p.waitForTimeout(60); }
    await p.click('#packing'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => currentView + ':' + (viewParams.tab || '')) === 'trip:pack', `${T}: the top-bar suitcase opens Pack for the next trip (O19)`);
    await p.goBack(); await p.waitForTimeout(80);
    await p.evaluate(() => openPackingHub()); await p.waitForTimeout(100);
    ok(await top().getAttribute('aria-label') === 'Packing' && (await top().locator('[data-action=hub-master]').textContent()).startsWith('Master packing list ·') && await top().locator('.pack-hub-trip').count() >= 1, `${T}: the top-bar suitcase opens Packing with the master list and the trips coming up`);
    ok(/packed|Nothing on it yet/.test(await top().locator('.pack-hub-trip').first().textContent()), `${T}: each trip row says how much is packed`);
    await p.screenshot({ path: `${shots}/${T}-o6-packing-hub-360.png` });
    await top().locator('.pack-hub-trip').first().click(); await p.waitForTimeout(100);
    if (await top().getAttribute('aria-label') === 'Daily items') { await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(60); }
    ok(await top().getAttribute('aria-label') === 'Packing list', `${T}: a trip row opens that trip's packing list`);
    await p.goBack(); await p.waitForTimeout(80);
    await top().locator('[data-action=hub-master]').click(); await p.waitForTimeout(80);
    ok(await top().getAttribute('aria-label') === 'Master packing list', `${T}: the master row opens the master list`);
    await p.goBack(); await p.waitForTimeout(80);
    await top().locator('[data-action=hub-add-trip]').click(); await p.waitForTimeout(80);
    ok(await top().locator('[data-kind=trip][aria-pressed=true]').count() === 1, `${T}: + Add a trip opens a new trip`);
    await p.goBack(); await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0, `${T}: Back closes Packing`);
    ok(!errors.length, `${T}: no page errors (${errors.join(' | ')})`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `\n${failures} FAILED` : '\nAll packing checks passed');
  process.exit(failures ? 1 : 0);
})();
