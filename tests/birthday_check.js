/* Birthdays (S248, her ask 2026-12-30): kind 'birthday' in Plan ahead with its own prep tasks, the Birthday prep master list, bringing in
   birthdays from People and yearly tasks, trips, ticks per year, Undo. Both app files, 360px, fixed clock.
   Run from the repo root: node tests/birthday_check.js */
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
const D = (p, fn, a) => p.evaluate(fn, a);
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  await Promise.all(['index', 'test'].map(async tag => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(6000);
    const wait = (n = 200) => p.waitForTimeout(n), go = async day => { await p.clock.setFixedTime(new Date(`${day}T10:00:00`)); await p.goto(`${base}/${tag}.html`); await wait(300); };
    const top = () => p.locator('.form-dialog').last(), save = async () => { await top().locator('[aria-label=Save]').click(); await wait(350); }, shot = n => p.screenshot({ path: `${shots}/${tag}-birthday-${n}.png` });
    const ev = name => D(p, n => appData.events.find(e => e.name === n), name), preps = (name, day) => D(p, ([n, d]) => calendarItemsFor(appData, d, d).filter(x => x.prep && x.event.name === n).map(x => x.prep.name + (x.done ? '*' : '')).join(), [name, day]);
    await go('2027-01-04');
    await D(p, () => { noteBackup({ asked: '2027-01-20' }); commitChange('seed', d => {
      d.settings.setupDone = true;
      d.people = [{ id: 'aus', name: 'Austin', birthday: '2018-01-20' }, { id: 'me', name: 'Beth', me: true }, { id: 'zoe', name: 'Zoe', birthday: '2024-02-29' }].map(touch);
      d.tasks = [makeTask({ id: 'tv', name: 'Vacuum', minutes: 40 }), makeTask({ id: 'ta', name: 'Austin’s birthday', kind: 'interval', every: 1, unit: 'year', startDate: '2027-01-20', minutes: 5, notes: 'Wants a kite' }),
        makeTask({ id: 'tg', name: 'Grandma Josephine’s birthday', kind: 'interval', every: 1, unit: 'year', startDate: '2026-03-02', minutes: 5, parts: [{ id: 's1', name: 'Call her', minutes: 10 }] }),
        makeTask({ id: 'gift', name: 'Austin’s birthday gift', repeats: false }), makeTask({ id: 'yr', name: 'Clean gutters', kind: 'interval', unit: 'year', startDate: '2027-05-05' })];
      d.todoLists = [touch({ id: 'l', name: 'L', taskIds: ['ta', 'tv'], ticks: {} })];
    }); });
    // New window, found birthdays
    if (await p.locator('.app-message-overlay').count()) console.log(await p.locator('.app-message-overlay').innerText(), errors); await D(p, () => openPlanAhead()); await wait(); await top().locator('[data-action=add-event]').click(); await wait(); await top().locator('[data-kind=birthday]').click(); await wait();
    ok(await top().locator('[data-repeat]').count() === 0 && (await top().innerText()).includes('already in the app (3)'), `${tag}: Birthday has no Repeat, and offers the 3 already here`);
    await shot('new');
    await top().locator('[data-action=found-birthdays]').click(); await wait();
    const names = (await top().locator('.switch-option').allInnerTexts()).join('|'); ok(/Austin.*Jan 20.*from People.*Zoe.*Feb 28.*Grandma.*Mar 2.*yearly task/s.test(names) && !/gift|gutters/.test(names), `${tag}: Austin once, the gift task and other yearly tasks left alone (${names})`);
    await shot('found'); await save();
    const st = await D(p, () => ({ t: appData.tasks.map(t => t.id).join(), l: appData.todoLists[0].taskIds.join(), n: appData.events.length })); ok(st.t === 'tv,gift,yr' && st.l === 'tv' && st.n === 3, `${tag}: brought in, the yearly tasks are gone (${JSON.stringify(st)})`);
    const a = await ev('Austin’s birthday'), g = await ev('Grandma Josephine’s birthday'); ok(a.notes === 'Wants a kite' && a.born && g.extraPrep[0].name === 'Call her' && g.extraPrep[0].daysBefore === 0, `${tag}: notes and steps kept`);
    while (await p.locator('.form-dialog').count()) { await p.goBack(); await wait(); }
    await D(p, () => undoChange?.()).catch(() => {}); if (await D(p, () => appData.events.length)) await p.locator('#topActions [aria-label^=Undo]').first().click(); await wait();
    ok(await D(p, () => appData.events.length === 0 && appData.tasks.length === 5), `${tag}: one Undo puts it all back`);
    await p.locator('#topActions [aria-label^=Redo]').first().click(); await wait();
    // S255: prep set up in the window goes to the ones brought in; a typed name keeps the window open
    await p.locator('#topActions [aria-label^=Undo]').first().click(); await wait();
    const start = async () => { await D(p, () => openEventDialog(null, todayString(), null, 'birthday')); await wait(); };
    const addPrep = async (n, master) => { await top().locator('[data-action=add-prep]').click(); await wait(); await top().locator('[data-prep=name]').fill(n); await top().locator('[data-prep=days]').fill('5'); if (master) await top().locator('[data-prep=to-master]').check(); await save(); };
    const bring = async () => { await top().locator('[data-action=found-birthdays]').click(); await wait(); };
    await start(); await addPrep('Mail the card'); await addPrep('Order balloons', true); await top().locator('[data-birthday-on=birthday-wrap]').click(); await top().locator('[data-birthday-prep=birthday-shop]').click(); await wait(); await top().locator('[data-prep=days]').fill('9'); await save();
    await bring(); const hint = await top().locator('.field-hint').first().innerText(); ok(/Shop for a gift, (Mail the card, Order balloons|Order balloons, Mail the card)\./.test(hint), `${tag}: it says what each starts with (${hint})`);
    await top().locator('[aria-label=Cancel]').click(); await wait(); ok(await top().getByText('Mail the card').count() === 1, `${tag}: X there keeps what was added`);
    await bring(); await shot('kept'); await save();
    const got = await D(p, () => appData.events.map(e => prepItems(appData, e, '2027-06-01').map(x => x.prep.name + x.prep.daysBefore).sort().join())); ok(await p.locator('.form-dialog').count() === 0 && got.length === 3 && got.every(x => /Mail the card5/.test(x) && /Order balloons5/.test(x) && /Shop for a gift9/.test(x) && !/Wrap/.test(x)), `${tag}: every birthday has it (${got[0]})`);
    ok(await D(p, () => prepListFor(appData, 'birthday').prep.some(x => x.name === 'Order balloons') && !prepListFor(appData, 'birthday').prep.some(x => x.name === 'Mail the card') && new Set(appData.events.flatMap(e => e.extraPrep.map(x => x.id))).size === appData.events.flatMap(e => e.extraPrep).length), `${tag}: only the ticked one is on the master list`);
    // Added to the master list later: reaches the ones already in, also in their own window
    await D(p, () => openPrepListDialog('birthday')); await wait(); await p.locator('.form-dialog-panel [data-action=add-prep]').last().click(); await wait(); await top().locator('[data-prep=name]').fill('Bake cookies'); await save(); await save();
    ok(await D(p, () => appData.events.every(e => prepItems(appData, e, '2027-06-01').some(x => x.prep.name === 'Bake cookies'))), `${tag}: a task added in Settings reaches every birthday`);
    for (let i = 0; i < 2; i++) { await p.locator('#topActions [aria-label^=Undo]').first().click(); await wait(); }
    ok(await D(p, () => appData.events.length === 0 && appData.tasks.length === 5 && !appData.prepLists.some(l => l.kind === 'birthday' && l.prep.some(x => x.name === 'Order balloons'))), `${tag}: Undo takes it all back`);
    await start(); await top().locator('[data-field=name]').fill('Aunt Lou'); await top().locator('[data-field=notes]').fill('Likes tea'); await addPrep('Buy tea'); await bring(); await save();
    ok(await p.locator('.form-dialog').count() === 1 && await top().locator('[data-field=name]').inputValue() === 'Aunt Lou' && await top().locator('[data-field=notes]').inputValue() === 'Likes tea' && await top().locator('.birthday-found').count() === 0 && await top().getByText('Buy tea').count() === 1, `${tag}: a birthday being typed stays open, nothing lost`);
    await save(); ok(await D(p, () => { const n = appData.events.filter(e => e.extraPrep.some(x => x.name === 'Buy tea')); return appData.events.length === 4 && n.length === 1 && n[0].name === 'Aunt Lou’s birthday' && n[0].notes === 'Likes tea'; }), `${tag}: its own prep stays its own`);
    await p.locator('#topActions [aria-label^=Undo]').first().click(); await wait();
    // Days, waiting, day's time
    ok(await preps('Austin’s birthday', '2027-01-06') === 'Shop for a gift' && await preps('Austin’s birthday', '2027-01-18') === 'Shop for a gift,Wrap the gift' && await preps('Austin’s birthday', '2027-01-21') === '', `${tag}: shop 14 days before, wrap 2, unticked waits until the day`);
    ok(await D(p, () => busyMinutesOn(appData, '2027-01-06')) === 45, `${tag}: its minutes count toward the day`);
    ok(await D(p, () => busyMinutesOn(appData, '2027-01-20')) === 0, `${tag}: the birthday itself takes no time`);
    // Own window: switch on, edit for one, add one
    const open = async n => { await D(p, x => openEventDialog(appData.events.find(e => e.name === x), null), n); await wait(); };
    await open('Austin’s birthday'); await top().locator('[data-birthday-on=birthday-decorate]').click(); await top().locator('[data-birthday-prep=birthday-shop]').click(); await wait();
    await top().locator('[data-prep=days]').fill('10'); await shot('edit-prep'); await save();
    await top().locator('[data-action=add-prep]').click(); await wait(); await top().locator('[data-prep=name]').fill('Send invitations to everybody in his class and both sets of cousins'); await top().locator('[data-prep=days]').fill('21'); await save();
    await shot('austin'); await top().locator('[data-field=notes]').scrollIntoViewIfNeeded(); await shot('austin2'); ok(await D(p, () => document.documentElement.scrollWidth <= innerWidth), `${tag}: nothing runs off the side`); await save();
    let e = await ev('Austin’s birthday'); ok(e.date === '2018-01-20' && e.born && e.personId === 'aus' && e.extraPrep.length === 1, `${tag}: the date of birth stays`);
    ok(await preps('Austin’s birthday', '2027-01-06') === 'Send invitations to everybody in his class and both sets of cousins' && await preps('Austin’s birthday', '2027-01-10') === 'Send invitations to everybody in his class and both sets of cousins,Shop for a gift' && (await preps('Austin’s birthday', '2027-01-19')).includes('Decorate the house') && await preps('Grandma Josephine’s birthday', '2027-02-16') === 'Shop for a gift', `${tag}: changed for Austin only`);
    // Cancel
    await open('Austin’s birthday'); await top().locator('[data-birthday-on=birthday-wrap]').click(); await top().locator('[aria-label=Cancel]').click(); await wait(); ok(JSON.stringify(await ev('Austin’s birthday')) === JSON.stringify(e), `${tag}: X changes nothing`);
    // Update master list: everyone
    await open('Austin’s birthday'); await top().locator('[data-birthday-prep=birthday-wrap]').click(); await wait(); await top().locator('[data-prep=days]').fill('3'); await top().locator('[data-prep=to-master]').check(); await save(); await save();
    ok((await preps('Grandma Josephine’s birthday', '2027-02-27')).includes('Wrap'), `${tag}: Update master list reaches every birthday`);
    // Trip over a prep day
    await D(p, () => commitChange('trip', d => d.events.push(touch({ id: 'tr', kind: 'trip', name: 'Lake', date: '2027-02-14', endDate: '2027-02-18', repeat: 'none', done: {}, extraPrep: [] }))));
    ok((await preps('Grandma Josephine’s birthday', '2027-02-13')).includes('Shop') , `${tag}: a prep task during a trip goes on the day before it`);
    // Tick, next year
    await go('2027-01-10'); await p.click('#bottomNav [data-view=today]'); await wait(); await shot('today');
    await D(p, () => setPrepDone(appData.events[0].id + '|birthday-shop|2027-01-20', true)); await wait();
    ok((await preps('Austin’s birthday', '2027-01-10')).includes('Shop for a gift*') && !(await preps('Austin’s birthday', '2027-01-11')).includes('Shop') && (await preps('Austin’s birthday', '2028-01-10')).includes('Shop for a gift') && !(await preps('Austin’s birthday', '2028-01-10')).includes('gift*'), `${tag}: ticked this year, back next year`);
    // A full week still gets it
    ok(await D(p, () => { const d = JSON.parse(JSON.stringify(appData)); for (let i = 0; i < 30; i++) d.tasks.push(makeTask({ name: 'F' + i, minutes: 60 })); d.week = makeWeekPlan(d, '2027-01-04'); return calendarItemsFor(d, '2027-01-10', '2027-01-04').some(x => x.prep?.name === 'Shop for a gift'); }), `${tag}: a full week still has it`);
    // The birthday's own day
    await go('2027-01-20'); await p.click('#bottomNav [data-view=today]'); await wait(); ok(/Austin’s birthday\s*Turns 9/.test(await p.locator('.days-calendar').first().innerText()), `${tag}: Today says Turns 9`); await shot('day');
    await go('2027-01-19'); await p.click('#bottomNav [data-view=week]'); await wait(); ok(/BIRTHDAY · TURNS 9/i.test(await p.locator('#view').innerText()), `${tag}: This Week too`); await shot('week');
    // New by hand, moving a date, person's date corrected
    await D(p, () => openEventDialog(null, '2027-02-10', null, 'birthday')); await wait(); await save(); ok((await top().innerText()).includes('Say whose birthday'), `${tag}: a name is needed`);
    await top().locator('[data-field=name]').fill('Aunt May'); await save(); e = await ev('Aunt May’s birthday'); ok(e && !e.born && e.date === '2027-02-10' && e.repeat === 'year' && !Object.values(e.prepOver).every(x => x.hidden) , `${tag}: Aunt May becomes Aunt May’s birthday, every year`);
    await D(p, () => openPersonDialog(findPerson(appData, 'aus'))); await wait(); await top().locator('[data-field=birthday]').fill('2018-01-25'); await save(); ok((await ev('Austin’s birthday')).date === '2018-01-25', `${tag}: a corrected date in People moves the birthday`);
    // Appointment to birthday and back; other kinds as before
    await D(p, () => openEventDialog(null, '2027-02-11')); await wait(); await top().locator('[data-kind=birthday]').click(); await top().locator('[data-kind=busy]').click(); await top().locator('[data-field=name]').fill('Dentist'); await top().locator('[data-field=start]').fill('10:00'); await save(); e = await ev('Dentist'); ok(e.kind === 'busy' && e.repeat === 'none' && !e.extraPrep.length && !e.notes, `${tag}: switching kinds leaves an appointment plain`);
    // Master list
    await D(p, () => openPrepListDialog('birthday')); await wait(); for (const f of await top().locator('[data-prep-fold]').all()) await f.click(); await wait(); await shot('master'); await top().locator('[data-birthday-on=birthday-cake]').click(); await save();
    ok(await D(p, () => !prepListFor(appData, 'birthday').prep.find(x => x.id === 'birthday-cake').off && eventPrepAll(appData, appData.events.find(x => x.name.startsWith('Aunt'))).find(x => x.prep.id === 'birthday-cake').hidden), `${tag}: a switch on the master list is for new birthdays only`);
    await D(p, () => openPlanAhead('2027-01-25')); await wait(); await shot('plan');
    // S387: Coming up shows the nearest one; all of them are in their own closed section (tests/plansections_check.js has the rest)
    const cu = () => top().locator('[data-coming]');
    ok(await cu().locator('[data-coming-sec=soon] .cal-event', { hasText: 'Austin' }).count() === 1 && /^Birthdays \(4\)$/i.test((await cu().locator('[data-coming-fold=birthday]').innerText()).trim()) && await cu().locator('[data-coming-sec=birthday] .cal-event').count() === 0, `${tag}: the next birthday is under Coming up, all four in a closed section (${await cu().innerText()})`);
    await cu().locator('[data-coming-fold=birthday]').click(); await wait(); ok(await cu().locator('[data-coming-sec=birthday] .cal-event').count() === 4, `${tag}: a tap opens them all`); await cu().locator('[data-coming-sec=birthday]').scrollIntoViewIfNeeded(); await shot('plan-open');
    await cu().locator('[data-coming-sec=birthday] .cal-event', { hasText: 'Austin' }).click(); await wait(); await save(); ok(await cu().locator('[data-coming-sec=birthday] .cal-event').count() === 4, `${tag}: still open after changing one`);
    await cu().locator('[data-coming-fold=birthday]').click(); await wait(); ok(await cu().locator('[data-coming-sec=birthday] .cal-event').count() === 0, `${tag}: and closes`);
    await p.goBack(); await wait();
    await D(p, () => commitChange('more', d => { for (const [k, n, a, b] of [['trip', 'Beach', '2027-07-01', '2027-07-04'], ['busy', 'Checkup for the whole family at the new clinic downtown', '2027-03-03', null], ['company', 'Grandma', '2027-04-01', '2027-04-02'], ['company', 'Lou', '2027-05-01', '2027-05-02']]) d.events.push(touch({ id: n, kind: k, name: n, date: a, endDate: b, repeat: 'none', done: {}, extraPrep: [], busy: k === 'busy' ? 60 : null })); }));
    await D(p, () => openPlanAhead('2027-01-19')); await wait(); ok((await cu().locator('.pack-fold-name').allTextContents()).join() === 'Coming up,Appointments (2),Birthdays (4),Company (2),Trips (2)', `${tag}: every kind has its section (${(await cu().locator('.pack-fold-name').allInnerTexts()).join()})`); await cu().locator('.coming-fold').last().scrollIntoViewIfNeeded(); await shot('plan-all'); await p.goBack(); await wait();
    ok(await D(p, () => { const h = calendarHandoff(appData, '2027-01-25'); return !h.days['2027-01-25']; }), `${tag}: Smorgas Board's calendar is unchanged`);
    await p.goto(`${base}/today/${tag}.html`); await wait(300); ok(!errors.length, `${tag}: no errors ${errors}`);
    await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
