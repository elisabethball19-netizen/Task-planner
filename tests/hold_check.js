/* Hold to edit (S88, js/hold.js), with real touch: a hold and let go opens each item's edit window on every page, saves nothing by itself and
   doesn't tick the item; a tap, a swipe, icons and the trip's Pack page keep what they did. Both pages. Fixed clock (Wed 2026-12-16).
   Run from the repo root: node tests/hold_check.js */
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


const more = () => commitChange('seed 2', d => {
  const g = touch(makeGroup('Kitchen')); d.groups.push(g);
  const T = (id, name, f) => touch({ ...makeTask({ groupId: g.id, tags: [g.id], name, minutes: 10, ...f }), id });
  d.tasks.push(T('t1', 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one', { every: 1, unit: 'week' }), T('t2', 'Mop', { every: 1, unit: 'week' }), T('t3', 'Dishes', { kind: 'always', every: 1, unit: 'day' }));
  d.supplies.push(touch({ id: 's1', name: 'Dish soap', low: true, lowSince: null }), touch({ id: 's2', name: 'Sponges', low: false }));
  d.todoLists = [touch({ id: 'l1', name: 'Saturday helper', taskIds: ['t1', 't2'], ticks: {} })];
  d.events.push(touch({ id: 'b1', kind: 'busy', name: 'Dentist', date: '2026-12-16', endDate: '2026-12-16', repeat: 'none', busy: 60, done: {}, extraPrep: [] }));
});
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const file of process.argv[2] ? [process.argv[2]] : ['index.html', 'test.html']) {
    const T = file.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true }), p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/${file}`);
    await p.evaluate(seed, [LONG_TRIP, LONG_ITEM]); await p.evaluate(more);
    await p.reload(); await p.waitForTimeout(300);
    const cdp = await ctx.newCDPSession(p), wait = ms => p.waitForTimeout(ms);
    const finger = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const hold = async (el, { move = 0, ms = 650, shot = '', dx = 0, drift = 0 } = {}) => {
      await el.evaluate(e => e.scrollIntoView({ block: 'center' })); await wait(80); const b = await el.boundingBox(), x = b.x + (dx || Math.min(b.width / 2, 90)), y = b.y + b.height / 2;
      await finger('touchStart', x, y); if (drift) { await wait(150); for (let i = 1; i <= 4; i++) await finger('touchMove', x + drift * i / 8, y + drift * .86 * i / 4); } await wait(ms); if (shot) await p.screenshot({ path: `${shots}/hold-${T}-${shot}.png` });
      for (let i = 1; move && i <= 6; i++) { await finger('touchMove', x, y + move * i / 6); await wait(25); } await finger('touchEnd'); await wait(300);
    };
    const top = () => p.evaluate(() => { const d = [...document.querySelectorAll('.form-dialog')].pop(); return d ? `${d.getAttribute('aria-label')}|${[...d.querySelectorAll('input[type=text],textarea')].map(e => e.value).join('|')}` : ''; });
    const depth = () => p.locator('.form-dialog').count();
    // an app that plans or shares by itself may save; what the person entered must stay the same
    const data = () => p.evaluate(() => JSON.stringify([appData.tasks, appData.supplies, appData.events, appData.todoLists, appData.packItems, appData.packSections, appData.people, (appData.week?.entries || []).map(e => [e.id, e.done, e.day])]));
    const opens = async (el, want, label, o = {}) => {
      const before = await data(), was = await depth(); if (!await el.count()) { ok(false, `${T}: ${label} is on the page`); return; } await hold(el, o); const got = await top();
      ok(await depth() === was + 1 && want.every(w => got.includes(w)), `${T}: ${label} opens ${want.join(', ')} (${got.slice(0, 90)})`);
      if (await depth() > was) { await p.goBack(); await wait(200); } ok(await depth() === was && await data() === before, `${T}: ${label}: Back closes it, nothing changed`);
    };
    const go = async v => { await p.click(`#bottomNav [data-view=${v}]`); await wait(150); };
    // Today
    await go('today'); const today = n => p.locator('.days-task', { hasText: n }).first();
    await opens(today('Dishes'), ['Edit task', 'Dishes'], 'an Every day task on Today', { shot: 'today' }); await opens(today('Dentist'), ['Dentist'], 'a busy day on Today');
    await hold(today('Dishes'), { ms: 80, move: 60 }); ok(await depth() === 0, `${T}: a swipe opens nothing`);
    await today('Dishes').locator('label').tap(); await wait(200); ok(await today('Dishes').locator('input').isChecked() && await depth() === 0, `${T}: a tap still ticks it`); await today('Dishes').locator('label').tap(); await wait(200);
    // This Week
    await go('week'); const line = p.locator('.plan-task[data-line^="e:"]').first(); if (await line.count()) { const nm = (await line.locator('.plan-task-title').innerText()).trim(); await opens(line, ['Edit task', nm], 'a planned task on This Week', { shot: 'week' }); } else ok(false, `${T}: This Week shows a planned task`);
    await opens(p.locator('.plan-event', { hasText: 'Dentist' }).first(), ['Dentist'], 'a busy day on This Week'); await opens(p.locator('.plan-event', { hasText: 'Idaho' }).first(), ['Idaho'], 'a trip on This Week'); await opens(p.locator('.daily-card-row').first(), ['Edit task', 'Dishes'], 'a Daily tasks row');
    if (await line.count()) { await line.locator('.plan-task-name').tap(); await wait(150); ok(await p.locator('.plan-task.open').count() === 1 && await depth() === 0, `${T}: a tap still opens its actions`); const act = p.locator('.plan-task.open .task-action').first(); await hold(act, { ms: 80, move: 40 }); ok(await depth() === 0, `${T}: actions are left alone`); }
    await opens(p.locator('button.plan-date').first(), [', Dec'], 'a day on This Week');
    await p.evaluate(() => openPocket()); await wait(200); await p.click('[data-minutes="60"]'); await wait(400); await opens(p.locator('.pocket-item').first(), ['Edit task'], 'a task under I have a few minutes', { shot: 'pocket' }); await p.goBack(); await wait(200);
    await p.evaluate(() => { startTimer(appData.week.entries.find(e => e.taskId === 't2').id); }); await wait(200); await opens(p.locator('.timer-bar'), ['Edit task', 'Mop'], 'the timer', { dx: 80, shot: 'timer' }); await p.click('[data-timer=cancel]'); await wait(200);
    // Tasks
    await go('tasks'); await p.click('[data-tab=groups]'); if (!await p.locator('.task-row').count()) await p.locator('[data-action=toggle-group]').first().click(); await wait(150);
    await opens(p.locator('.task-row').first(), ['Edit task'], 'a task under How often', { shot: 'tasks' });
    // S93: a finger that drifts a little, the row's arrow, its last done line and its actions
    await opens(p.locator('.task-row').first(), ['Edit task'], 'a hold whose finger drifts 12px', { drift: 12 }); await opens(p.locator('.task-row .task-toggle').first(), ['Edit task'], 'a hold on the arrow'); ok(await p.locator('.task-row.open').count() === 0, `${T}: and the row stays closed`);
    await p.locator('.task-row .task-toggle').first().tap(); await wait(150); await opens(p.locator('.task-row.open .task-last-done'), ['Edit task'], 'the last done line'); await hold(p.locator('.task-row.open .task-action').nth(0)); ok(await depth() === 1, `${T}: an action does its own job`); await p.goBack(); await wait(200); await p.locator('.task-row.open .task-toggle').tap(); await wait(150);
    await p.click('[data-tab=all]'); await wait(150); await opens(p.locator('.tl-row', { hasText: 'Mop' }), ['Edit task', 'Mop'], 'a task in All tasks', { shot: 'all' }); ok(await p.locator('#selectionBar').count() === 0, `${T}: the hold didn't tick it`);
    await p.click('[data-tab=lists]'); await wait(150); await opens(p.locator('.tdl-head').first(), ['Edit list', 'Saturday helper'], 'a to-do list name', { shot: 'lists' }); await opens(p.locator('.tdl-sub').first(), ['Edit list'], 'the line under it'); await p.locator('[data-action=tdl-edit]').first().click(); await wait(200); await opens(p.locator('.form-dialog .tl-row', { hasText: 'Mop' }), ['Edit task', 'Mop'], 'a task in Edit list'); await p.goBack(); await wait(200); if (!await p.locator('.tdl-item').count()) { await p.locator('.tdl-toggle').first().click(); await wait(150); } await opens(p.locator('.tdl-item', { hasText: 'Mop' }), ['Edit task', 'Mop'], 'a task on a to-do list');
    // Restock
    await go('restock'); await opens(p.locator('.restock-item').first(), ['Dish soap'], 'an item to buy', { shot: 'restock' }); await opens(p.locator('.supply-item', { hasText: 'Sponges' }), ['Sponges'], 'a supply'); ok(await p.evaluate(() => appData.supplies.find(s => s.id === 's2').low) !== true, `${T}: its switch stayed off`);
    // Plan ahead and the master lists: windows on windows
    await p.evaluate(() => { openPlanAhead(); }); await wait(300); { const f = p.locator('.form-dialog [data-coming-fold=trip]'); if (await f.count()) await f.click(); await wait(100); } await opens(p.locator('.form-dialog .cal-event', { hasText: 'Idaho' }).first(), ['Idaho'], 'a trip in Plan ahead', { shot: 'calendar' }); await p.goBack(); await wait(200);
    // names beside switches in a window (S93): they open over it, and a new name shows there
    await p.evaluate(() => { openPrepListDialog('trip'); }); await wait(300); await p.click('[data-prep-fold=keep]'); await wait(100); const keep = p.locator('.form-dialog .keep-list .switch-option', { hasText: 'Dishes' }); await opens(keep, ['Edit task', 'Dishes'], 'a daily task in a prep list', { shot: 'keep', dx: 90 });
    await hold(keep, { dx: 90 }); await p.locator('.form-dialog').last().locator('input[type=text]').first().fill('Dishes and pans'); await p.locator('.form-dialog').last().locator('[aria-label^=Save]').first().click(); await wait(400); ok(await depth() === 1 && await p.locator('.form-dialog .keep-list .switch-option', { hasText: 'Dishes and pans' }).count() === 1, `${T}: a new name shows in the window under it`); await p.goBack(); await wait(200); await p.evaluate(() => { undoChange(); renderView(); });
    await p.evaluate(() => { openPackItemDialog(appData.packItems[0]); }); await wait(300); await opens(p.locator('.form-dialog .switch-option', { hasText: 'Austin' }), ['Edit person', 'Austin'], 'a person in Edit item', { dx: 90 }); await opens(p.locator('.form-dialog .switch-option', { hasText: 'Camping' }), ['Edit trip type', 'Camping'], 'a trip kind in Edit item', { dx: 90 }); await p.goBack(); await wait(200);
    await p.evaluate(() => { openPeopleDialog(); }); await wait(300); await opens(p.locator('.form-dialog [data-person-id]').first(), ['Elisabeth'], 'a person'); await p.goBack(); await wait(200);
    await p.evaluate(() => { openMasterPackList(); }); await wait(300);
    const head = p.locator('.form-dialog .pack-fold-head', { hasText: 'Clothes' });
    if (await head.count()) { await opens(head, ['Clothes'], 'a section of the master packing list', { shot: 'master', dx: 120 }); await head.locator('.pack-fold-toggle').tap(); await wait(200); await opens(p.locator('.form-dialog .pack-sel-row', { hasText: 'Pajamas' }), ['Pajamas'], 'an item on it'); await opens(p.locator('.form-dialog [data-kind-id]').first(), ['Camping'], 'a trip type'); await p.goBack(); await wait(200); } else ok(false, `${T}: master packing list opened`);
    // A trip: Pack keeps pack-all, Organize, Prep and Notes edit
    await p.evaluate(() => openPacking()); await wait(250); const socks = () => p.locator('#view .trip-row', { hasText: 'Socks' }).first(); if (!await socks().count()) { await p.locator('.pack-fold-toggle', { hasText: 'Clothes' }).click(); await wait(150); }
    const sbox = () => socks().locator('.done-check'); await hold(sbox()); ok(await depth() === 0 && (await socks().innerText()).includes('9 of 9'), `${T}: on Pack a hold on the box packs all of it`); await hold(sbox()); ok((await socks().innerText()).includes('0 of 9'), `${T}: and empties it again`);
    await opens(socks().locator('.restock-name'), ['Edit item', 'Socks'], 'an item’s name on Pack (S105)', { shot: 'packname' }); ok((await socks().innerText()).includes('0 of 9'), `${T}: letting go of the name packs nothing`);
    await opens(p.locator('#view .pack-fold-head', { hasText: 'Clothes' }), ['Clothes'], 'a section name on Pack', { dx: 120 });
    await opens(p.locator('#view .trip-title-row h2'), ['Edit trip', 'Idaho'], 'the trip name', { shot: 'trip' });
    await p.click('[data-trip-nav=organize]'); await wait(200); await opens(p.locator('#tripPop .trip-dates'), ['Edit trip', 'Idaho'], 'the trip line on Organize'); await opens(p.locator('.org-card>.pack-fold-head').first(), ['section'], 'a section on Organize'); await p.locator('.org-card .pack-fold-btn').first().click(); await wait(200); await opens(p.locator('.org-item').first(), ['Edit item', 'Pajamas'], 'an item on Organize', { shot: 'organize' }); await opens(p.locator('.org-menu').first(), ['Edit item'], 'an item’s arrow on Organize');
    await p.click('#tripPop [data-dialog-act=cancel]'); await wait(200); await p.click('[data-trip-nav=prep]'); await wait(200); if (!await p.locator('[data-prep-tick]').count()) { await p.locator('[data-trip-beforefold]').first().click(); await wait(200); } await opens(p.locator('.prep-tick-row .restock-name').first(), ['rep'], 'a prep task', { shot: 'prep' });
    await p.click('[data-trip-nav=notes]'); await wait(200); await opens(p.locator('[data-trip-note]').first(), ['We needed more covers'], 'a trip note');
    // S95: the hold time, shared with Meal Rotation; every hold follows it, the trip's Pack page too, and a scroll that starts with a rest does nothing
    const pick = async v => { await p.evaluate(v => { if (!settingsOpen()) openSettings(); document.querySelectorAll('#settingsPanel details').forEach(d => { if (d.dataset.settingsGroup === 'display' || d.dataset.displaySection === 'general') d.open = true; }); }, v); await wait(150); await p.locator(`#settingsPanel input[name=holdTime][value=${v}]`).tap(); await wait(100); };
    const tried = async ms => { await hold(p.locator('.hold-try'), { ms }); return p.locator('.hold-try').innerText(); };
    ok(await p.evaluate(() => { openSettings(); return document.querySelector('#settingsPanel input[name=holdTime]:checked').value; }) === 'medium', `${T}: Medium to start with`);
    await pick('short'); ok(await tried(380) === 'That was a hold' && await tried(120) === 'That was a tap', `${T}: Short: a third of a second is a hold, a tap isn't`); await p.locator('.hold-try').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/hold-${T}-setting.png` });
    await p.click('#settingsCancel'); await wait(300); ok(await p.evaluate(() => holdTime()) === 'medium', `${T}: the X puts the old hold time back`); await pick('short'); await p.click('#settingsDone'); await wait(300);
    await p.evaluate(() => openTripPage('tA', '2026-12-18')); await wait(300); if (!await socks().count()) { await p.locator('.pack-fold-toggle', { hasText: 'Clothes' }).click(); await wait(150); }
    const packed = async () => (await socks().innerText()).match(/\d+ of 9/)[0], was = await packed();
    await hold(socks().locator('.done-check'), { ms: 380, move: 60 }); ok(await packed() === was, `${T}: Short: a rest that turns into a scroll packs nothing`); await hold(socks().locator('.done-check'), { ms: 380 }); ok(await packed() === '9 of 9', `${T}: Short: a hold packs all (${await packed()})`); await hold(socks().locator('.done-check'), { ms: 380 });
    await go('tasks'); await p.click('[data-tab=all]'); await wait(200); const mop = p.locator('.tl-row', { hasText: 'Mop' });
    for (const rest of [0, 100, 250, 380]) { await hold(mop, { ms: rest, move: 70 }); ok(await depth() === 0, `${T}: Short: a scroll after ${rest} ms opens nothing`); }
    await opens(mop, ['Edit task', 'Mop'], 'Short: a task', { ms: 380 });
    await pick('long'); await p.click('#settingsDone'); await wait(200); await p.click('[data-tab=groups]'); await wait(150); if (!await p.locator('.task-row').count()) { await p.locator('[data-action=toggle-group]').first().click(); await wait(150); } await hold(p.locator('.task-row .task-name').first(), { ms: 650 }); ok(await depth() === 0, `${T}: Long: two thirds of a second is not enough`); await opens(p.locator('.task-row .task-name').first(), ['Edit task'], 'Long: a task', { ms: 900 });
    ok(await p.evaluate(t => localStorage.getItem((t ? 'mealRotationTestSandboxV1:' : '') + 'sharedHandoffV1:holdTime') === 'long' && localStorage.getItem((t ? '' : 'mealRotationTestSandboxV1:') + 'sharedHandoffV1:holdTime') === null, T === 'test'), `${T}: kept apart from the ${T === 'test' ? 'real app' : 'test version'}`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
