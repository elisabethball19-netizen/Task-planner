/* S409: today's list as a notification (js/listnote.js, and today/note-worker.js): the switch, what it says, both apps keep it current,
   later days from the saved copy when Chrome wakes the worker, swiped away, switched off, not allowed, the test version apart. Run: node tests/listnote_check.js */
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
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch({ channel: 'chromium' });
  for (const page of ['index.html', 'test.html']) {
    const T = page, tag = page === 'index.html' ? 'today-list' : 'today-list-test', errors = [];
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, permissions: ['notifications'] });
    ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
    const chored = await ctx.newPage(); await chored.goto(`${base}/${page}`); await chored.click('[data-action=starter]');
    const p = await ctx.newPage(); await p.goto(`${base}/today/${page}`); await p.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
    const sw = () => ctx.serviceWorkers().find(w => w.url().includes('/today/note-worker.js'));
    const shown = (t = tag) => p.evaluate(async t => (await (await navigator.serviceWorker.getRegistration(LIST_NOTE_SCOPE)).getNotifications({ tag: t })).map(n => ({ title: n.title, lines: n.body.split('\n'), silent: n.silent })), t);
    const until = async (test, ms = 5000) => { const end = Date.now() + ms; let s; do { s = await shown(); if (test(s)) return s; await p.waitForTimeout(150); } while (Date.now() < end); return s; };
    const count = s => s.length ? Number(s[0].title.match(/: (\d+) to do$/)?.[1]) : 0;
    const box = p.locator('[data-list-note]'), boxes = () => p.locator('.today-todos .done-check:not(:checked)').count();

    ok(!await box.isChecked() && !(await shown()).length, `${T}: off at first, nothing shown`);
    await box.click(); let s = await until(x => x.length); const n = await boxes();
    await p.waitForSelector('.app-message'); ok(/Swipe down from the top/.test(await p.textContent('.app-message')), `${T}: it says where to look`); if (page === 'index.html') await p.screenshot({ path: `${shots}/listnote-on.png` }); await p.click('.app-message button');
    // Android matches the worker's scope with the app's own (its manifest): the same address, and it may not take charge of a page.
    const scopes = await p.evaluate(async () => [LIST_NOTE_SCOPE, new URL((await (await fetch(document.querySelector('link[rel=manifest]').href)).json()).scope, document.querySelector('link[rel=manifest]').href).href, navigator.serviceWorker.controller?.scriptURL || '']);
    ok(scopes[0].split('?')[0] === scopes[1] && !scopes[2].includes('note-worker'), `${T}: the notification belongs to this installed app (${scopes.join(' ')})`);
    const names = await p.locator('.today-todos .days-task:not(.done) .days-task-name').allTextContents();
    ok(s.length === 1 && count(s) === n && s[0].silent, `${T}: on: one silent notification, as many to do as the page (${s[0]?.title}; page ${n})`);
    ok(s[0].lines.length === Math.min(9, n) && s[0].lines.slice(0, 8).every((l, i) => l === `• ${names[i]}`), `${T}: the same order as the page (${s[0].lines.join(' ')})`);
    ok(s[0].title.startsWith(new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })), `${T}: its date is in the title`);
    ok(!(await shown(tag === 'today-list' ? 'today-list-test' : 'today-list')).length, `${T}: nothing for the other version`);
    if (page === 'index.html') { await p.locator('.today-video').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/listnote.png` }); ok(await p.evaluate(() => { const a = document.querySelector('.today-list-note').getBoundingClientRect(), b = document.querySelector('.today-list-note input').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && a.height >= 31 && b.width === 32; }), `${T}: the switch fits at 360px`); }

    await p.locator('.today-todos .days-daily .done-check').first().click(); s = await until(x => count(x) === n - 1); ok(count(s) === n - 1, `${T}: a tick in Smorgas Today takes it off`);
    await chored.bringToFront(); await chored.click('#bottomNav [data-view=today]'); await chored.locator('.days-daily .done-check:not(:checked)').first().click(); s = await until(x => count(x) === n - 2); ok(count(s) === n - 2, `${T}: a tick in Smorgas Chored too`);
    await chored.click('#undo'); s = await until(x => count(x) === n - 1); ok(count(s) === n - 1, `${T}: and Undo brings it back`);
    await chored.evaluate(() => commitChange('x', d => { for (let i = 0; i < 12; i++) addOneTimeTask(d, todayString(), { name: `Extra ${i} with a long name that wraps onto the next line`, minutes: 0, dueDate: todayString() }); }));
    s = await until(x => count(x) === n + 11); ok(s[0].lines.length === 9 && s[0].lines[8] === `• and ${n + 11 - 8} more`, `${T}: a long list ends with how many more (${s[0].lines[8]})`);

    // Later days: as Smorgas Chored would show them when opened on that day, and nothing saved by working them out.
    const same = await chored.evaluate(() => { const before = JSON.stringify(appData), t = performance.now(), days = listNoteDays(), ms = performance.now() - t; return { same: JSON.stringify(appData) === before && todayString() === localDateString(), ms: Math.round(ms), titles: Object.values(days).map(d => d?.title || '-') }; });
    ok(same.same && same.titles.length === 4 && new Set(same.titles).size === 4, `${T}: four days worked out in ${same.ms} ms, nothing changed (${same.titles.join(' | ')})`);
    const ahead = await chored.evaluate(() => listNoteDays()[addDays(localDateString(), 1)]), late = await ctx.newPage(), day = new Date(Date.now() + 86400000); await late.clock.setFixedTime(day);
    const real = await chored.evaluate(k => localStorage.getItem(k), (page === 'index.html' ? 'taskPlanner:' : 'taskPlannerTest:') + 'data');
    const other = await browser.newContext({ viewport: { width: 360, height: 760 } }), q = await other.newPage(); await q.clock.setFixedTime(day); await q.addInitScript(([k, v]) => localStorage.setItem(k, v), [(page === 'index.html' ? 'taskPlanner:' : 'taskPlannerTest:') + 'data', real]); await q.goto(`${base}/today/${page}`);
    const qNames = await q.locator('.today-todos .days-task:not(.done) .days-task-name').allTextContents();
    ok(ahead.title.endsWith(`: ${qNames.length} to do`) && ahead.lines.slice(0, 8).every((l, i) => l === qNames[i]), `${T}: tomorrow's list is the one Smorgas Today has when opened tomorrow (${ahead.title}; ${qNames.length})`); await other.close(); await late.close();

    // Chrome wakes the worker on another day: move the saved copy's days instead of the clock.
    const wake = (change) => sw().evaluate(async ([t, change]) => {
      const cache = await caches.open('today-list-note'), at = fileUrl('./' + t), saved = await (await cache.match(at)).json(), today = dayNow();
      if (change === 'next') saved.days[today] = Object.values(saved.days)[1]; if (change === 'gone') saved.days = {}; if (change === 'closed') saved.closed = today;
      await cache.put(at, new Response(JSON.stringify(saved)));
    }, [tag, change]).then(() => cdp.send('ServiceWorker.dispatchPeriodicSyncEvent', { origin: base, registrationId: worker, tag: 'today-list' })).then(() => p.waitForTimeout(700));
    const cdp = await ctx.newCDPSession(p); let worker; cdp.on('ServiceWorker.workerRegistrationUpdated', e => { for (const r of e.registrations) if (r.scopeURL.endsWith(page + '?list-note')) worker = r.registrationId; });
    await cdp.send('ServiceWorker.enable'); await p.waitForTimeout(300);
    await wake('next'); s = await shown(); ok(s.length === 1 && s[0].title === ahead.title, `${T}: woken on the next day it shows that day's list (${s[0]?.title})`);
    await wake('gone'); ok(!(await shown()).length, `${T}: woken with no list for the day: no old list stays`);
    await p.bringToFront(); await p.reload(); s = await until(x => x.length); ok(s.length === 1 && await box.isChecked(), `${T}: opening the app shows it again, the switch still on`);
    await p.evaluate(async t => (await (await navigator.serviceWorker.getRegistration(LIST_NOTE_SCOPE)).getNotifications({ tag: t })).forEach(x => x.close()), tag); await wake('closed'); ok(!(await shown()).length, `${T}: swiped away today: Chrome's wake-up leaves it away`);
    await p.reload(); s = await until(x => x.length); ok(s.length === 1, `${T}: and opening the app brings it back`);

    // All done, then off.
    await chored.evaluate(() => commitChange('x', d => { d.tasks.forEach(t => { t.paused = true; }); })); s = await until(x => !x.length); ok(!s.length, `${T}: nothing left to do: it goes away`);
    await chored.evaluate(() => undoChange()); await until(x => x.length); await p.reload(); await until(x => x.length);
    await box.click(); s = await until(x => !x.length); await chored.evaluate(() => commitChange('x', d => { addOneTimeTask(d, todayString(), { name: 'After', minutes: 5, dueDate: todayString() }); })); await p.waitForTimeout(1200);
    ok(!(await shown()).length && await p.evaluate(async t => !await (await caches.open('today-list-note')).match(TODAY_APP_FOLDER + t), tag), `${T}: off: gone, its copy deleted, and a change doesn't bring it back`);
    ok(!errors.length, `${T}: no errors ${errors.join(' / ')}`); await ctx.close();

    // Allowed at first, but the phone keeps it back: Chrome learns that after handing it over.
    const back = await browser.newContext({ viewport: { width: 360, height: 760 }, permissions: ['notifications'] }), h = await back.newPage(); await h.goto(`${base}/${page}`); await h.click('[data-action=starter]');
    const b = await back.newPage(); await b.goto(`${base}/today/${page}`); await b.evaluate(() => { Notification.requestPermission = async () => 'granted'; const real = ServiceWorkerRegistration.prototype.showNotification; ServiceWorkerRegistration.prototype.showNotification = async function (...a) { await real.apply(this, a); setTimeout(() => Object.defineProperty(Notification, 'permission', { get: () => window.nowAllowed ? 'granted' : 'denied', configurable: true }), 300); }; });
    await b.click('[data-list-note]'); await b.waitForSelector('.app-message'); ok(/is blocking notifications/.test(await b.textContent('.app-message')) && !await b.locator('[data-list-note]').isChecked() && await b.locator('.today-list-note-hint').count() === 1, `${T}: kept back by the phone: it says so, and the switch and a line under it show it`);
    await b.click('.app-message button'); if (page === 'index.html') { await b.locator('.today-video').scrollIntoViewIfNeeded(); await b.screenshot({ path: `${shots}/listnote-blocked.png` }); } await b.evaluate(() => { window.nowAllowed = true; renderView(); }); ok(await b.locator('[data-list-note]').isChecked() && !await b.locator('.today-list-note-hint').count(), `${T}: allowed later: on again by itself`); await back.close();

    // Not allowed.
    const no = await browser.newContext({ viewport: { width: 360, height: 760 } }), r = await no.newPage(); await r.addInitScript(() => { Notification.requestPermission = async () => 'denied'; }); await r.goto(`${base}/today/${page}`); await r.click('[data-list-note]');
    await r.waitForSelector('.app-message'); ok(/is blocking notifications/.test(await r.textContent('.app-message')) && !await r.locator('[data-list-note]').isChecked(), `${T}: not allowed: it says so and the switch goes back`); if (page === 'index.html') await r.screenshot({ path: `${shots}/listnote-no.png` }); await no.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
