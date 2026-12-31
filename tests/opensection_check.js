/* S318: opening a section that closes a longer one above it (Tasks, a trip's Pack and Trip prep) keeps it in view: js/week.js redrawInPlace,
   redrawOpened. To-do lists too. Run from the repo root: node tests/opensection_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(process.env.ROOT || path.resolve(__dirname, '..'));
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
  const runs = ['index', 'test'].flatMap(T => [[T, 412, 760, 'reduce'], [T, 360, 640, 'reduce'], [T, 412, 760, 'no-preference']]);
  await Promise.all(runs.map(async ([T, width, height, motion]) => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: motion }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    const smooth = motion !== 'reduce', N = `${T} ${width}x${height}${smooth ? ' smooth' : ''}`;
    await p.clock.setFixedTime(new Date('2026-12-30T22:00:00')); await p.goto(`${base}/${T}.html`);
    await p.evaluate(() => { noteBackup({ asked: '2026-12-30' }); commitChange('seed', d => {
      const some = (n, name, unit, more = {}) => [...Array(n)].map((_, i) => ({ ...makeTask({ name: `${name} ${i + 1}${i % 5 ? '' : ' with a long name that goes over two lines'}`, kind: 'turn', unit, minutes: 10, ...more }), id: `${name}${i}` }));
      d.tasks = [...some(3, 'Daily', 'day', { kind: 'always' }), ...some(22, 'Weekly', 'week'), ...some(12, 'Monthly', 'month'), ...some(2, 'Yearly', 'year'), ...some(11, 'Once', 'week', { kind: 'once' }), ...some(11, 'Paused', 'week').map(t => ({ ...t, paused: true }))]; d.settings.setupDone = true; d.settings.packSetup = true;
      d.todoLists = ['a', 'b', 'c'].map((id, i) => touch({ id, name: 'List ' + id, taskIds: d.tasks.slice(3, 3 + (i === 2 ? 3 : 18)).map(t => t.id) }));
      d.packSections = ['Clothes', 'Toiletries', 'Medicine', 'Gear'].map((name, i) => touch({ id: 's' + i, name }));
      d.packItems = d.packSections.flatMap((s, k) => [...Array(k === 3 ? 2 : 16)].map((_, i) => touch({ id: `${s.id}i${i}`, name: `${s.name} item ${i + 1}`, sectionId: s.id, always: true, who: [] })));
      d.prepLists = [touch({ id: 'pl', kind: 'trip', keep: [], prep: [14, 7, 1, 0].flatMap((days, k) => [...Array(k === 3 ? 2 : 14)].map((_, i) => ({ id: `j${k}x${i}`, name: `Job ${k} ${i}`, daysBefore: days, minutes: 5 }))) })];
      d.events.push(touch({ id: 't', kind: 'trip', name: 'Idaho', date: '2027-01-10', endDate: '2027-01-12', repeat: 'none', done: {}, extraPrep: [], packing: { '2027-01-10': { typeId: null, items: d.packItems.map((x, i) => ({ id: 'e' + i, itemId: x.id, name: '', count: null, got: 0, gotBy: {} })), autoPack: false } } }));
    }); });
    const y = () => p.evaluate(() => Math.round(scrollY));
    const still = async () => { let a = -1, b = await y(); while (a !== b) { a = b; await new Promise(r => setTimeout(r, smooth ? 180 : 40)); b = await y(); } await new Promise(r => setTimeout(r, 230)); return b; };
    // Each section opened from each other one: the open one closed by the tap, the tapped heading near the bottom first, as in her pictures.
    const sections = async (name, card, head, want) => {
      const n = await p.locator(card).count(), bad = []; let cases = 0, tall = 0; if (n < want) bad.push(`only ${n} sections`);
      const tap = i => p.locator(card).nth(i).locator(head).first().evaluate(b => b.click());
      const isOpen = i => p.locator(card).nth(i).locator(head).first().getAttribute('aria-expanded').then(v => v === 'true');
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b && (!smooth || (a + b) % 3 === 0)) {
        for (let i = 0; i < n; i++) if (await isOpen(i)) await tap(i);
        await tap(a); await still();
        // Down past it, then back up a little, so the bar with the top buttons shows in half of the cases.
        await p.evaluate(({ card, head, b, up }) => { const r = document.querySelectorAll(card)[b].querySelector(head).getBoundingClientRect(), nav = document.querySelector('#bottomNav').getBoundingClientRect().top; scrollBy({ top: r.bottom - nav * .7 + (up ? 60 : 0), behavior: 'instant' }); }, { card, head, b, up: a % 2 }); await still();
        if (a % 2) { await p.evaluate(() => scrollBy({ top: -60, behavior: 'instant' })); await still(); }
        await tap(b); await still(); cases++;
        const r = await p.evaluate(({ card, head, b }) => { const c = document.querySelectorAll(card)[b], q = c.getBoundingClientRect(), bar = document.querySelector('#topQuickBar.show'), floor = Math.min(...[...document.querySelectorAll('#bottomNav,#quickAdd,.type-bar')].map(x => x.getBoundingClientRect().top)); return { open: c.querySelector(head).getAttribute('aria-expanded'), t: Math.round(q.top), b: Math.round(q.bottom), ceil: Math.round(bar ? bar.getBoundingClientRect().bottom : testBannerHeight()), floor: Math.round(floor), end: scrollY >= document.documentElement.scrollHeight - innerHeight - 2 }; }, { card, head, b });
        if (r.open !== 'true') bad.push(`${a}>${b} not open`);
        else if (r.t < r.ceil - 1) bad.push(`${a}>${b} heading out of view ${JSON.stringify(r)}`);
        else if (r.b > r.floor + 1 && !r.end) { tall++; if (r.t > r.ceil + 70) bad.push(`${a}>${b} tall, heading too low ${JSON.stringify(r)}`); }
        const at = await y(); await tap(b); const end = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight); if (Math.abs(await still() - Math.min(at, end)) > 1) bad.push(`${a}>${b} closing scrolled`);
      }
      ok(!bad.length, `${N}: ${name}: ${cases} times (${tall} tall) ${bad.length ? `${bad.length} bad: ` + bad.slice(0, 3).join(' | ') : ''}`);
    };
    await p.click('#bottomNav [data-view=tasks]'); await still(); await sections('Tasks', '#view .group-card', '.group-title', 5);
    if (T === 'index' && width === 412 && !smooth) {
      const sec = t => p.locator('.group-title', { hasText: t }); await sec('Monthly').evaluate(b => b.click()); await sec('Yearly').evaluate(b => scrollBy(0, b.getBoundingClientRect().top - 400)); await still(); await p.evaluate(() => scrollBy(0, -20)); await still(); await p.screenshot({ path: `${shots}/section-before.png` });
      await sec('Yearly').tap(); await still(); await p.screenshot({ path: `${shots}/section-after.png` });
      // A task opened below a longer open one keeps its place too.
      await sec('Weekly').evaluate(b => b.click()); await still(); const t = i => p.locator('.task-row').nth(i).locator('.task-toggle'); await t(8).evaluate(b => b.click()); await still(); const before = (await t(9).boundingBox()).y; await t(9).evaluate(b => b.click()); await still();
      const r = await p.locator('.task-row').nth(9).boundingBox(); ok(r.y >= 0 && r.y + r.height < 640, `${N}: a task opened under an open one shows (${Math.round(before)} to ${Math.round(r.y)})`);
    }
    await p.evaluate(() => { appStorage.write(LIBRARY_TAB_KEY, 'lists'); renderView(); }); await sections('To-do lists', '#view .tdl-card', '.tdl-toggle', 3);
    for (const [tab, name, card, head] of [['pack', 'Pack', '#view .pack-fold.trip-section', '.pack-fold-toggle'], ['prep', 'Trip prep', '#view .pack-fold[data-prep-card]', '.pack-fold-btn']]) {
      await p.evaluate(tab => openTripPage('t', '2027-01-10', { tab }), tab); await still(); await sections(name, card, head, 3);
    }
    ok(!errors.length, `${N}: no errors ${errors.join('; ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
