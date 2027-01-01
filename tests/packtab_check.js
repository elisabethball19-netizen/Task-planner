/* Checks for S108 and S109 (her asks 2026-12-27 12:38 and 12:59 PM): Pack as a fifth button while a trip is near (the setting,
   the suitcase bringing it in early, 3 days after), the list of trips behind the trip's name, past trips with their notes, and
   Master list as a pop-up over Pack. Both app files, fixed clock. Run from the repo root: node tests/packtab_check.js */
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
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(6000);
    const day = d => p.clock.setFixedTime(new Date(`${d}T10:00:00`)), wait = (n = 200) => p.waitForTimeout(n), redraw = () => p.evaluate(() => renderView());
    await day('2026-12-16'); await p.goto(`${base}/${tag}.html`);
    const bar = async () => (await p.locator('#bottomNav .nav-btn').allInnerTexts()).map(t => t.trim()).join(), has = async () => (await bar()).endsWith(',Pack'), title = () => p.locator('#view .view-page-title').innerText(), text = () => p.locator('#view').innerText();
    const at = () => p.evaluate(() => [currentView, viewParams?.eventId || '', viewParams?.start || '', viewParams?.tab || ''].join());
    ok(await bar() === 'Today,This Week,Tasks,Restock', `${tag}: no trip, no Pack button`);
    await p.click('#packing'); await wait(); ok((await text()).includes('No trips coming up') && !await has(), `${tag}: with no trip the suitcase opens the page to add one, without a Pack button`);

    // Add a trip from there: it opens on its Pack page, and the button comes in at once although it is far off
    await p.click('[data-trip-action=add-trip]'); await wait(); await p.locator('.form-dialog input[type=text]').first().fill('Lake week');
    await p.click('.form-dialog [data-dialog-act=save]'); await wait(500);
    ok(await title() === 'Lake week' && await has() && (await at()).startsWith('trip'), `${tag}: a trip added there opens on Pack (${await at()})`);
    while (await p.locator('.form-dialog').count()) { await p.goBack(); await wait(); }
    await p.goBack(); await wait(); ok((await at()).startsWith('today'), `${tag}: one Back leaves packing (${await at()})`);

    // When the button shows
    await p.evaluate(() => { commitChange('seed', d => { ensurePackSetup(d); d.settings.packStarters = true; d.settings.packWeatherGuessedV2 = true;
      d.packItems.push(...['Tent', 'Lantern', 'Stove'].map((name, i) => touch({ id: 'i' + i, name, sectionId: 'pack-gear', daily: false, who: [] })));
      d.people.push(touch({ id: 'pa', name: 'Ana' }), touch({ id: 'pb', name: 'Ben' }));
      d.tripTypes.push(touch({ id: 'k1', name: 'Our camp', itemIds: ['i0', 'i1'], learnedFrom: null, notes: [] }));
      const en = id => ({ id: 'e' + id, itemId: id, name: 'x', count: null, got: 0, gotBy: {} }), list = (typeId, ids) => ({ typeId, daily: 1, dailyDays: 3, items: ids.map(en) });
      const trip = (id, name, date, endDate, repeat, packing) => touch({ id, kind: 'trip', name, date, endDate, repeat, done: {}, extraPrep: [], packing });
      d.events = [trip('sum', 'Summer camp with the whole family and both dogs', '2025-07-10', '2025-07-12', 'year', { '2025-07-10': list('k1', ['i0']), '2027-07-10': list('k1', ['i0', 'i1']) }), trip('old', 'Nelsons', '2026-08-01', '2026-08-03', 'none', { '2026-08-01': list(null, ['i2']) })]; }); showView('today'); });
    await wait(); ok(!await has(), `${tag}: a yearly trip in July doesn't show Pack in December`);
    await day('2027-05-09'); await redraw(); ok(!await has(), `${tag}: nor two months and a day before`);
    await day('2027-05-10'); await redraw(); ok(await has(), `${tag}: it shows two months before`);
    for (const [v, off, on] of [['1m', '2027-06-09', '2027-06-10'], ['2w', '2027-06-25', '2027-06-26'], ['1w', '2027-07-02', '2027-07-03']]) {
      await p.evaluate(v => commitChange('Display setting', d => { d.settings.packTabLead = v; }), v);
      await day(off); await redraw(); const a = await has(); await day(on); await redraw(); ok(!a && await has(), `${tag}: ${v}: from ${on}`);
    }
    await day('2027-07-15'); await redraw(); ok(await has(), `${tag}: it stays 3 days after the trip`);
    await p.click('#bottomNav [data-view=trip]'); await wait(); ok(await at() === 'trip,sum,2027-07-10,pack' && (await text()).includes('Past trip · ') && await p.locator('.form-dialog').count() === 0, `${tag}: and opens the trip that just ended (${await at()})`);
    await p.click('[data-trip-action=note]'); await wait(); await p.fill('.form-dialog [data-field=note]', 'More covers'); await p.click('.form-dialog [data-dialog-act=save]'); await wait(300); ok(await p.evaluate(() => appData.tripTypes.find(t => t.id === 'k1').notes[0]?.text) === 'More covers', `${tag}: a note can be written there`);
    await p.goBack(); await wait(); await day('2027-07-16'); await redraw(); ok(!await has(), `${tag}: then it goes`);
    await p.evaluate(() => commitChange('Display setting', d => { d.settings.packTabLead = 'added'; })); ok(await has(), `${tag}: As soon as I add a trip: there for next year's already`);

    // The suitcase brings it in for that trip only
    await p.evaluate(() => commitChange('Display setting', d => { delete d.settings.packTabLead; })); await day('2026-12-16'); await redraw(); const steps = await p.evaluate(() => undoStack.length);
    ok(!await has() && await p.getAttribute('#packing', 'aria-label') === 'Show the Pack tab', `${tag}: gone again, the suitcase is there`);
    await p.click('#packing'); await wait(); ok(await has() && await at() === 'trip,sum,2027-07-10,pack' && await p.evaluate(() => undoStack.length) === steps, `${tag}: the suitcase opens Pack and brings the button in, no Undo step`);
    await p.reload(); await wait(300); ok(await has(), `${tag}: still there after a reload`);
    await day('2027-07-15'); await redraw(); const a1 = await has(); await day('2027-07-16'); await redraw(); ok(a1 && !await has(), `${tag}: until that trip is over, not for next year's`);
    await day('2026-12-16'); await redraw(); await p.evaluate(() => { openSettings(); document.querySelectorAll('#settingsPanel details').forEach(d => { d.open = d.dataset.settingsGroup === 'display' || d.dataset.displaySection === 'packing'; }); }); await wait();
    ok(await p.locator('input[name=packTabLead]:checked').getAttribute('value') === '2m' && await p.locator('input[name=packTabLead]').count() === 5, `${tag}: Settings > Display > Packing starts on 2 months`); await p.screenshot({ path: `${shots}/${tag}-s108-setting.png` });
    await p.check('input[name=packTabLead][value="1m"]'); await wait(); ok(!await has(), `${tag}: a new pick there puts a trip brought in early away`);
    await p.click('#settingsCancel'); await wait(300); ok(await p.evaluate(() => appData.settings.packTabLead) === undefined, `${tag}: the X in Settings takes the pick back`);

    // S110: the suitcase puts it away again, for that trip only
    const label = () => p.getAttribute('#packing', 'aria-label'), slash = () => p.locator('#packing svg mask').count(), tapBag = async () => { await p.click('#packing'); await wait(300); };
    await p.evaluate(() => { showView('week'); }); await day('2027-06-20'); await redraw(); const kept = await p.evaluate(() => JSON.stringify(appData.events));
    ok(await has() && await label() === 'Hide the Pack tab' && await slash() === 1, `${tag}: while the button shows, the suitcase has a slash`);
    await tapBag(); ok(!await has() && (await at()).startsWith('week') && await label() === 'Show the Pack tab' && await slash() === 0, `${tag}: a tap hides it, she stays where she is`);
    await p.reload(); await wait(300); await day('2027-07-09'); await redraw(); ok(!await has(), `${tag}: it stays hidden after a reload and closer to the trip`);
    await p.goto(`${base}/${tag}.html?view=packing`); await wait(400); ok(await at() === 'trip,sum,2027-07-10,pack' && !await has(), `${tag}: the home screen shortcut opens Pack all the same, still hidden`);
    await tapBag(); ok(await has() && await at() === 'trip,sum,2027-07-10,pack', `${tag}: a tap there brings the button in, on the same page`);
    await tapBag(); ok(!await has() && (await at()).startsWith('today'), `${tag}: hiding it on Pack goes back to Today`);
    await p.click('#bottomNav [data-view=restock]'); await wait(); await tapBag(); ok(await has() && (await at()).startsWith('trip,sum'), `${tag}: a tap opens Pack again`); await p.click('.library-tab[data-trip-nav=notes]'); await wait(); await tapBag(); ok(!await has() && (await at()).startsWith('restock'), `${tag}: hiding it goes back to the page before (${await at()})`);
    await p.evaluate(() => commitChange('t', d => d.events.push(touch({ id: 'nw', kind: 'trip', name: 'New', date: '2027-08-01', endDate: '2027-08-02', repeat: 'none', done: {}, extraPrep: [], packing: {} })))); ok(await has(), `${tag}: a new trip starts fresh`);
    await tapBag(); ok(!await has(), `${tag}: with two trips near, one tap hides it for both`); await tapBag(); await p.goBack(); await wait(); ok(await has(), `${tag}: and one brings it back`);
    await p.evaluate(() => { commitChange('t', d => { d.events = d.events.filter(e => e.id !== 'nw'); }); openSettings(); }); await wait(); await tapBag(); ok(!await has() && await p.isVisible('#settingsPanel'), `${tag}: with Settings open it hides and Settings stays`); await p.click('#settingsCancel'); await wait(300);
    ok(await p.evaluate(() => JSON.stringify(appData.events)) === kept, `${tag}: hiding never touches a trip or its list`);
    await day('2026-12-16'); await redraw(); await tapBag(); await p.goBack(); await wait();

    // The list of trips
    await p.click('#bottomNav [data-view=trip]'); await wait(); await p.screenshot({ path: `${shots}/${tag}-s108-pack.png` });
    ok(await p.locator('#view [data-trip-action=bag-filter]').count() === 1, `${tag}: Whose bag is still by the name`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag}: a long name wraps`);
    await p.click('.library-tab[data-trip-nav=prep]'); await wait(); await p.click('.library-tab[data-trip-nav=notes]'); await wait(); ok((await text()).includes('More covers') && (await at()).endsWith('notes'), `${tag}: the tabs`);
    await p.click('.trip-pick'); await wait(); const rows = () => p.locator('.form-dialog .trip-list-row').allInnerTexts(), past = () => p.locator('.form-dialog [data-trip-past]');
    // S385: the top of Pack and the Trips list count the same way: items, one of several pieces once all are packed
    { const r = await p.evaluate(() => { const was = JSON.stringify(appData), e = tripOf('sum'), x = packList(e, '2027-07-10').items, out = []; const say = () => { viewParams.tab = 'pack'; renderView(); out.push(document.querySelector('#view .trip-summary').innerText === packedText(appData, e, '2027-07-10') ? packedText(appData, e, '2027-07-10') : `differs: ${document.querySelector('#view .trip-summary').innerText}`); };
      const tab = viewParams.tab; x[0].count = 6; say(); x[0].got = 2; say(); x[0].got = 6; say(); x[1].got = 1; say(); appData = JSON.parse(was); viewParams.tab = tab; renderView(); return out.join(); }); ok(r === '0 of 2 packed,0 of 2 packed,1 of 2 packed,All packed', `${tag}: S385: one packed count (${r})`); }
    // S384: past trips are closed each time the list opens, with how many there are
    ok((await rows()).length === 1 && await past().innerText() === 'Past trips (2)' && await past().getAttribute('aria-expanded') === 'false', `${tag}: S384: past trips are closed, counted (${await past().innerText()})`); await p.screenshot({ path: `${shots}/${tag}-s384-closed.png` });
    await past().click(); await wait(); ok(await past().getAttribute('aria-expanded') === 'true' && await p.evaluate(() => document.activeElement.matches('[data-trip-past]')), `${tag}: S384: a tap opens them`);
    { const m = await p.evaluate(() => { const d = document.querySelector('.form-dialog'), t = [...d.querySelectorAll('.cal-section-title')].map(x => { const r = x.getBoundingClientRect(), s = getComputedStyle(x); return [r.left, s.fontSize, s.fontWeight, s.color].join(); }), b = d.querySelector('[data-trip-past]').getBoundingClientRect(); return { same: t[0] === t[1], h: b.height, w: b.width, list: d.querySelector('.trip-list').getBoundingClientRect().width }; }); ok(m.same && m.h >= 44 && m.w === m.list, `${tag}: S384: the heading looks like Coming up, easy to tap (${JSON.stringify(m)})`); }
    ok((await rows()).length === 3 && (await rows())[1].startsWith('Nelsons') && await p.locator('.form-dialog .trip-list-row[aria-current]').count() === 1, `${tag}: the name lists what is coming up, then past trips, newest first (${JSON.stringify(await rows())})`); await p.screenshot({ path: `${shots}/${tag}-s108-trips.png` });
    await p.goBack(); await wait(); ok(await p.locator('.form-dialog').count() === 0 && (await at()).endsWith('notes'), `${tag}: Back closes the list`);
    await p.click('.trip-pick'); await wait(); ok((await rows()).length === 1, `${tag}: S384: closed again the next time`); await past().click(); await wait(); await p.locator('.form-dialog .trip-list-row', { hasText: 'Nelsons' }).click(); await wait(300);
    ok(await at() === 'trip,old,2026-08-01,notes' && await title() === 'Nelsons' && await has(), `${tag}: a past trip opens on the same tab`); await p.screenshot({ path: `${shots}/${tag}-s108-past.png` });
    // A past trip without a type: picking one keeps its list and makes room for notes
    await p.click('[data-trip-action=edit-trip]'); await wait(); await p.click('.form-dialog [data-field=pack-kind]'); await wait(); await p.locator('.choice-option', { hasText: 'Our camp' }).click(); await p.waitForTimeout(120); await wait(); await p.click('.form-dialog [data-dialog-act=save]'); await wait(300);
    while (await p.locator('.form-dialog').count()) { await p.locator('.form-dialog').last().locator('[data-dialog-act=cancel]').click(); await wait(); }
    await p.click('[data-trip-action=add-note]'); await wait(); await p.fill('.form-dialog [data-field=note]', 'Bring the big stove'); await p.click('.form-dialog [data-dialog-act=save]'); await wait(300); ok((await text()).includes('Bring the big stove'), `${tag}: once it has a type, a note can be added months later`);
    ok(await p.evaluate(() => packList(tripOf('old'), '2026-08-01').items.some(x => x.itemId === 'i2')), `${tag}: its list is still there (${await p.evaluate(() => packList(tripOf('old'), '2026-08-01').items.map(x => x.itemId).join())})`);
    await p.click('#bottomNav [data-view=today]'); await wait(); await p.click('#bottomNav [data-view=trip]'); await wait(); ok(await at() === 'trip,sum,2027-07-10,pack', `${tag}: the Pack button goes back to the next trip after a past one`);
    await p.evaluate(() => commitChange('t', d => d.events.push(touch({ id: 'win', kind: 'trip', name: 'Snow', date: '2027-01-05', endDate: '2027-01-06', repeat: 'none', done: {}, extraPrep: [], packing: {} })))); await p.click('#bottomNav [data-view=today]'); await wait();
    await p.click('#bottomNav [data-view=trip]'); await wait(); ok((await at()).startsWith('trip,win'), `${tag}: with two trips it opens the next one`);
    await p.click('.trip-pick'); await wait(); await p.locator('.form-dialog .trip-list-row', { hasText: 'Summer' }).first().click(); await wait(300); await p.click('#bottomNav [data-view=today]'); await wait(); await p.click('#bottomNav [data-view=trip]'); await wait(); ok((await at()).startsWith('trip,sum'), `${tag}: a trip coming up, picked there, stays picked while the app is open`);

    // The pop-up: Undo of the trip closes it, a window opens over it, Back closes the window first, Today takes it away
    await p.click('#view .trip-summary-row [data-trip-nav=organize]'); await wait(); await p.click('#tripPop [data-trip-setfold=pack-gear]'); await wait(); await p.screenshot({ path: `${shots}/${tag}-s109-pop.png` });
    for (const size of ['normal', 'large', 'extra']) { await p.evaluate(v => commitChange('Text size', d => { d.settings.textSize = v; }), size); await wait(80);
      ok(await p.evaluate(() => { const b = document.querySelector('.trip-pop-body'); b.scrollTop = 0; const t = b.querySelector('.trip-title-row').getBoundingClientRect(), l = b.querySelector('.trip-dates').getBoundingClientRect(); return l.height > 10 && l.top >= t.bottom && document.elementFromPoint(l.left + 4, l.top + 1)?.closest('.trip-dates') != null; }), `${tag}: the line under the title is whole (${size} text)`); }
    await p.evaluate(() => commitChange('Text size', d => { delete d.settings.textSize; })); await wait(80);
    const vis = await p.evaluate(() => { const b = document.getElementById('quickAdd').getBoundingClientRect(); return document.elementFromPoint(b.x + 20, b.y + 20)?.closest('#quickAdd') != null; }); ok(vis, `${tag}: the + is on the pop-up`);
    await p.click('#tripPop [data-trip-has=i2]'); await wait(); ok(await p.locator('#tripPop #typeBar, #typeBar').isVisible() && await p.isChecked('#tripPop [data-trip-has=i2]'), `${tag}: a switch works there and brings up the type bar`); await p.screenshot({ path: `${shots}/${tag}-s109-bar.png` });
    await p.click('#quickAdd'); await wait(); ok(await p.locator('.form-dialog').count() === 1 && await p.evaluate(() => { const r = document.querySelector('.form-dialog-title, .form-dialog .library-tabs').getBoundingClientRect(); return !!document.elementFromPoint(180, 380)?.closest('.form-dialog'); }), `${tag}: + opens its window over it`);
    await p.goBack(); await wait(); ok(await p.locator('#tripPop').count() === 1 && await p.locator('.form-dialog').count() === 0, `${tag}: Back closes that window first`);
    await p.goBack(); await wait(); ok(await p.locator('#tripPop').count() === 0 && (await at()).endsWith('pack') && (await text()).includes('of 3 packed'), `${tag}: then the pop-up, with the change on Pack`);
    await p.goForward(); await wait(); ok(await p.locator('#tripPop').count() === 1, `${tag}: Forward opens it again`); await p.evaluate(() => commitChange('gone', d => { d.events = d.events.filter(e => e.id !== 'sum'); })); await wait(); ok(await p.locator('#tripPop').count() === 0 && (await text()).includes('This trip is gone.') && await p.locator('#view .trip-list-row').count() >= 1, `${tag}: a deleted trip closes it and offers the others`); { const n = await p.locator('#view .trip-list-row').count(); await p.click('#view [data-trip-past]'); await wait(); ok(await p.locator('#view .trip-list-row').count() > n, `${tag}: S384: past trips open on the page too`); await p.screenshot({ path: `${shots}/${tag}-s384-page.png` }); await p.click('#view [data-trip-past]'); await wait(); ok(await p.locator('#view .trip-list-row').count() === n, `${tag}: S384: and close`); } await p.screenshot({ path: `${shots}/${tag}-s108-gone.png` });
    await p.locator('#view .trip-list-row', { hasText: 'Snow' }).click(); await wait(); ok(await title() === 'Snow', `${tag}: a tap there opens one`);
    // The home screen shortcut, and Extra Large text at 320px
    await p.goto(`${base}/${tag}.html?view=packing`); await wait(400); ok((await at()).startsWith('trip,win'), `${tag}: the Packing shortcut opens Pack`); await p.goBack(); await wait(); ok((await at()).startsWith('today'), `${tag}: Back lands on Today`);
    await p.setViewportSize({ width: 320, height: 640 }); await p.evaluate(() => commitChange('Text size', d => { d.settings.textSize = 'extra'; })); await p.click('#bottomNav [data-view=trip]'); await wait();
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#bottomNav .nav-btn span')].every(s => s.scrollWidth <= s.clientWidth) && [...document.querySelectorAll('.trip-tabs .library-tab')].every(s => s.getBoundingClientRect().right <= innerWidth)), `${tag}: five labels and three tabs fit at 320px with Extra Large text`); await p.screenshot({ path: `${shots}/${tag}-s108-320.png` });
    await p.click('#view [data-trip-nav=organize]'); await wait(); await p.screenshot({ path: `${shots}/${tag}-s109-320.png` });
    // The keyboard: the pop-up shrinks to what is left above it, with the slim bar's X
    await p.setViewportSize({ width: 360, height: 760 }); await p.evaluate(() => commitChange('Text size', d => { d.settings.textSize = 'normal'; }));
    await p.click('#tripPop [data-action-input=trip-org-search]'); await p.keyboard.type('sun'); await p.evaluate(() => { for (const [k, v] of [['height', 420], ['offsetTop', 0]]) Object.defineProperty(visualViewport, k, { configurable: true, get: () => v }); visualViewport.dispatchEvent(new Event('resize')); visualViewport.dispatchEvent(new Event('resize')); }); await wait(400);
    ok(await p.evaluate(() => { const r = document.querySelector('#tripPop .form-dialog-panel').getBoundingClientRect(), b = document.querySelector('.keyboard-bar'); return r.bottom <= 381 && !b.hidden && b.getBoundingClientRect().bottom <= 421 && document.activeElement.matches('[data-action-input=trip-org-search]') && document.activeElement.value === 'sun'; }), `${tag}: with the keyboard up the pop-up sits above it and typing goes on`); await p.screenshot({ path: `${shots}/${tag}-s109-keys.png` });
    await p.click('.keyboard-bar [data-bar-act=cancel]'); await wait(300); ok(await p.locator('#tripPop').count() === 0 && await p.evaluate(() => document.querySelector('.keyboard-bar').hidden || !document.querySelector('.keyboard-bar')._overlay?.isConnected), `${tag}: the X there closes it`);
    ok(!errors.length, `${tag}: no errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
