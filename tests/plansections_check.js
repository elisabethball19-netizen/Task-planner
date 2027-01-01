/* S387 (Elisabeth's ask and yes 2027-01-01): the sections under Plan ahead's calendar: Coming up (the next 30 days and the next one of each
   kind), then Appointments, Birthdays, Company and Trips, closed, with Coming up and Past inside. `comingSoon`, `pastEvents`,
   `comingFold`, `comingPart` in js/calendar.js. Both app files, fixed clock. Run from the repo root: node tests/plansections_check.js */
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
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, reducedMotion: 'reduce', deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    const wait = (n = 120) => p.waitForTimeout(n); await p.clock.setFixedTime(new Date('2027-01-01T10:00:00')); await p.goto(`${base}/${tag}.html`); await wait(300);
    const set = (list, more = []) => p.evaluate(([list, more]) => commitChange('t', d => { d.events = list.map(([id, kind, name, date, endDate, repeat, x]) => touch({ id, kind, name, date, endDate: endDate || date, repeat: repeat || 'none', done: {}, extraPrep: [], packing: {}, ...(x || {}) })); }), [list, more]);
    const C = p.locator('.form-dialog [data-coming]'), heads = async () => (await C.locator('[data-coming-fold]').allInnerTexts()).map(x => x.trim().replace(/^COMING UP/, 'Coming up').replace(/^[A-Z]{4,}/, w => w[0] + w.slice(1).toLowerCase())).join('|'), sec = k => C.locator(`[data-coming-sec="${k}"]`), names = k => sec(k).locator('.cal-event-name').allInnerTexts().then(x => x.join('|')), tap = async k => { await C.locator(`[data-coming-fold="${k}"]`).click(); await wait(); };
    const open = async () => { await p.evaluate(() => openPlanAhead()); await wait(); }, close = async () => { await p.goBack(); await wait(); }, inside = k => p.evaluate(k => { const s = document.querySelector(`[data-coming-sec="${k}"]`).getBoundingClientRect(), b = document.querySelector('.form-dialog-body').getBoundingClientRect(); return s.top >= b.top - 1 && (s.bottom <= b.bottom + 1 || s.top < b.top + 12); }, k);

    await open(); ok(await heads() === '', `${tag}: nothing on the calendar, no sections`); await close();
    await set([
      ['ball', 'company', 'Ball family', '2027-01-13', '2027-01-16'], ['gran', 'company', 'Grandma', '2027-03-01', '2027-03-03'], ['old', 'company', 'Robin and the cousins from Nebraska with both dogs', '2026-11-20', '2026-11-25'],
      ['aus', 'birthday', 'Austin’s birthday', '2026-01-14', null, 'year'], ['rob', 'birthday', 'Robin’s birthday', '2026-04-02', null, 'year'],
      ['camp', 'trip', 'Barnes Family Campout', '2025-08-19', '2025-08-23', 'year', { packing: { '2025-08-19': { typeId: null, items: [] } } }], ['ida', 'trip', 'Idaho', '2026-12-21', '2026-12-27'], ['now', 'trip', 'Overnight', '2026-12-31', '2027-01-02'],
      ['den', 'busy', 'Dentist', '2027-01-31', null, 'none', { start: '09:00', end: '10:00', busy: 60 }], ['eye', 'busy', 'Eye doctor', '2027-02-20', null, 'none', { start: '09:00', end: '10:00', busy: 60 }], ['pia', 'busy', 'Piano', '2026-10-02', null, 'week', { start: '15:00', end: '15:30', busy: 30 }], ['yest', 'busy', 'Haircut', '2026-12-31', null, 'none', { start: '09:00', end: '10:00', busy: 60 }], ['tod', 'busy', 'Call', '2027-01-01', null, 'none', { start: '08:00', end: '08:15', busy: 15 }]
    ]);
    await open(); ok(await heads() === 'Coming up|Appointments (6)|Birthdays (2)|Company (3)|Trips (4)', `${tag}: the sections and how many (${await heads()})`);
    ok(await names('soon') === 'Overnight|Call|Piano|Ball family|Austin’s birthday|Dentist', `${tag}: Coming up: the next 30 days, in order (${await names('soon')})`);
    ok(await C.locator('[aria-expanded=true]').count() === 1, `${tag}: only Coming up is open`); await C.scrollIntoViewIfNeeded(); await sec('trip').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${tag}-s387-closed.png` });
    ok((await sec('soon').locator('.cal-event-tag').allInnerTexts()).join('|') === 'Thu, Dec 31, 2026 – Sat, Jan 2|Fri, Jan 1 · 8–8:15 AM|Fri, Jan 1 · 3–3:30 PM · every Friday|Wed, Jan 13 – Sat, Jan 16|Thu, Jan 14|Sun, Jan 31 · 9–10 AM', `${tag}: S388: under each name its date, time and how often (${(await sec('soon').locator('.cal-event-tag').allInnerTexts()).join('|')})`);
    await tap('company'); ok(await heads() === 'Coming up|Appointments (6)|Birthdays (2)|Company (3)|Coming up (2)|Past (1)|Trips (4)' && await names('company') === 'Ball family|Grandma', `${tag}: Company: Coming up open, Past closed (${await heads()})`); ok(await inside('company'), `${tag}: an opened section comes into view`);
    ok(await p.evaluate(() => document.activeElement.dataset.comingFold) === 'company', `${tag}: the tapped heading keeps the focus`);
    await tap('company:past'); ok(await names('company:past') === 'Robin and the cousins from Nebraska with both dogs' && /Nov 20, 2026 – Wed, Nov 25, 2026/.test(await sec('company:past').innerText()), `${tag}: Past opens, with the year`); await p.screenshot({ path: `${shots}/${tag}-s387-company.png` });
    await tap('company:next'); ok(await names('company:next') === '' && await names('company:past') !== '', `${tag}: Coming up in there closes by itself`); await tap('company'); ok(await names('company') === '', `${tag}: and the whole section`);
    await tap('trip'); ok(await names('trip:next') === 'Overnight|Barnes Family Campout', `${tag}: a trip under way is coming up, not past (${await names('trip')})`); await tap('trip:past'); ok(await names('trip:past') === 'Idaho|Barnes Family Campout', `${tag}: past trips, newest first, as behind a trip's name`); await p.screenshot({ path: `${shots}/${tag}-s387-trips.png` });
    ok(await p.evaluate(() => { const b = document.querySelector('.form-dialog-body'); return b.scrollWidth <= b.clientWidth; }), `${tag}: nothing sticks out sideways`);
    await tap('birthday'); ok(await sec('birthday').locator('.coming-part').count() === 0 && await names('birthday') === 'Austin’s birthday|Robin’s birthday', `${tag}: birthdays have no Past`);
    await tap('busy'); await tap('busy:past'); ok(await names('busy:past') === 'Haircut|Piano' && await names('busy:next') === 'Call|Piano|Dentist|Eye doctor', `${tag}: appointments: yesterday's and the last turn of a weekly one are past, today's isn't (${await names('busy')})`);
    // A past one opens, a change shows, and the sections stay as they were
    await sec('company').scrollIntoViewIfNeeded(); await tap('company'); await sec('company:past').locator('.cal-event').click(); await wait(); await p.locator('.form-dialog').last().locator('input[type=text]').first().fill('Cousins'); await p.locator('.form-dialog').last().locator('[data-dialog-act=save]').click(); await wait(300); ok(await names('company:past') === 'Cousins', `${tag}: a past visit opens and can be changed (${await names('company')})`);
    await sec('trip:past').locator('[data-pack-trip=ida]').click(); await wait(400); ok(await p.evaluate(() => currentView === 'trip' && viewParams.eventId === 'ida' && viewParams.start === '2026-12-21'), `${tag}: a past trip's suitcase opens its list`); await p.evaluate(() => showView('week')); await wait();
    await open(); ok(await C.locator('[aria-expanded=true]').count() === 1, `${tag}: opened again, only Coming up is open`); await tap('soon'); ok(await names('soon') === '', `${tag}: Coming up closes too`); await close();
    // Further away: the next one of each kind; only past ones; the 30th day and the 31st
    await set([['a', 'company', 'Ann', '2027-06-01'], ['b', 'company', 'Bo', '2027-07-01'], ['c', 'trip', 'Coast', '2027-08-01'], ['d', 'busy', 'Old one', '2026-05-05', null, 'none', { start: '09:00', end: '10:00', busy: 60 }]]);
    await open(); ok(await names('soon') === 'Ann|Coast' && await heads() === 'Coming up|Appointments (1)|Company (2)|Trips (1)', `${tag}: far away: the next of each kind (${await names('soon')}; ${await heads()})`);
    await tap('busy'); ok(await sec('busy').locator('.coming-part').count() === 1 && await names('busy') === '', `${tag}: with only past ones, just Past, closed`); await tap('company'); ok(await sec('company').locator('.coming-part').count() === 0 && await names('company') === 'Ann|Bo', `${tag}: with none past, straight to the list`); await close();
    await set([['a', 'company', 'First', '2027-01-02'], ['b', 'company', 'Day 30', '2027-01-31'], ['c', 'company', 'Day 31', '2027-02-01']]); await open(); ok(await names('soon') === 'First|Day 30', `${tag}: 30 days, not 31`); await close();
    await set([['d', 'company', 'Only past', '2026-05-05']]); await open(); ok(await heads() === 'Company (1)', `${tag}: nothing ahead, no Coming up`);
    await p.setViewportSize({ width: 320, height: 640 }); await p.evaluate(() => commitChange('Text size', d => { d.settings.textSize = 'extra'; })); await tap('company'); await tap('company:past'); ok(await p.evaluate(() => { const b = document.querySelector('.form-dialog-body'); return b.scrollWidth <= b.clientWidth; }), `${tag}: Extra Large at 320px fits`);
    ok(!errors.length, `${tag}: no errors ${errors.join()}`); await ctx.close();
  })); await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
