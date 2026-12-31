/* S243: an opened task scrolls into view (js/week.js showOpened, redrawOpened).
   Run from the repo root: node tests/openscroll_check.js */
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
const NOW = new Date('2026-12-29T10:00:00');   // a Tuesday
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const runs = ['index.html', 'test.html'].flatMap(T => [[T, 360, 640, 'reduce'], [T, 412, 900, 'reduce'], [T, 360, 640, 'no-preference']]);
  await Promise.all(runs.map(async ([T, width, height, motion]) => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: motion }), errors = [];
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(NOW); const N = `${T} ${width}x${height}${motion === 'reduce' ? '' : ' smooth'}`;
    await p.goto(`${base}/${T}`); await p.click('[data-action=starter]');
    // A task with steps on one day, one with a long note, one linked to another, long names, and plenty of lines tomorrow.
    await p.evaluate(() => commitChange('t', d => {
      const t = todayIndex(todayString()), [a, b, c] = d.tasks.filter(x => x.kind === 'turn' && !x.parts.length);
      a.parts = [1, 2, 3].map(i => ({ id: 'st' + i, name: 'Step number ' + i, minutes: 5, lastDone: null, updatedAt: new Date().toISOString() }));
      b.notes = 'A long note. '.repeat(90); c.name = 'Wash laundry: Household laundry and all of the towels'; c.link = { taskId: b.id, partId: null, days: 0 };
      const e = { ...d.week.entries[0], done: false, partId: null };
      const more = d.tasks.filter(x => x.kind === 'turn' && ![a, b].includes(x)).slice(0, 9);
      d.week.entries = [...more.map((x, i) => ({ ...e, id: 'x' + i, taskId: x.id, day: t + 1 })), ...a.parts.map((s, i) => ({ ...e, id: 's' + i, taskId: a.id, partId: s.id, day: t + 1 })), { ...e, id: 'long', taskId: b.id, day: t + 1 }, ...more.slice(0, 5).map((x, i) => ({ ...e, id: 'y' + i, taskId: x.id, day: t })), ...more.slice(5).map((x, i) => ({ ...e, id: 'z' + i, taskId: x.id, day: t + 2 }))];
    }));
    const smooth = motion !== 'reduce';
    const y = () => p.evaluate(() => Math.round(scrollY));
    const still = async () => { let a = -1, b = await y(); while (a !== b) { a = b; await new Promise(r => setTimeout(r, motion === 'reduce' ? 40 : 200)); b = await y(); } await new Promise(r => setTimeout(r, 250)); return b; };
    // Opens every row of a page, one after another, each first put half behind the bottom menu, then half above the top.
    const rowsOn = async (name, sel, tapSel, want = 1) => {
      const all = await p.locator(sel).count(), n = Math.min(all, smooth ? 4 : 12); let bad = [], small = 0, tall = 0, moved = 0, centred = 0; if (all < want) bad.push(`only ${n} rows`);
      for (let i = 0; i < n; i++) for (const edge of ['bottom', 'top']) {
        const row = p.locator(sel).nth(i), tap = row.locator(tapSel).first();
        if (await tap.getAttribute('aria-expanded') === 'true') await tap.evaluate(b => b.click());
        await tap.evaluate((b, edge) => { const r = b.getBoundingClientRect(), nav = document.querySelector('#bottomNav').getBoundingClientRect().top; scrollBy({ top: edge === 'bottom' ? r.top - nav + 20 : r.bottom - testBannerHeight() - 20, behavior: 'instant' }); }, edge); await still();
        const before = await y(); await tap.evaluate(b => b.click()); const after = await still();
        const r = await p.evaluate(({ sel, i }) => {
          const row = document.querySelectorAll(sel)[i]; let last = row; while (last.nextElementSibling?.matches('.days-task-open,.days-task-actions,.days-steps-list')) last = last.nextElementSibling;
          const bar = document.querySelector('#topQuickBar.show'), t = row.getBoundingClientRect().top, b = last.getBoundingClientRect().bottom, floor = document.querySelector('#quickAdd').getBoundingClientRect().top;
          return { open: row.querySelector('[aria-expanded]').getAttribute('aria-expanded'), t, b, h: b - t, ceil: bar ? bar.getBoundingClientRect().bottom : testBannerHeight(), banner: testBannerHeight(), floor, end: scrollY >= document.documentElement.scrollHeight - innerHeight - 2, zero: scrollY < 2 };
        }, { sel, i });
        if (r.open !== 'true') bad.push(`${i} ${edge} did not open`);
        if (after !== before) moved++;
        const room = r.floor - r.ceil; // 57: the bar with the top buttons can be there or not
        if (r.h <= r.floor - r.banner - 57 - 16) { small++; if (r.t < r.ceil - 1 || r.b > r.floor + 1) bad.push(`${i} ${edge} not in view ${JSON.stringify(r)}`); if (after !== before && !r.end && !r.zero) { centred++; const off = (r.t + r.b) / 2 - (r.ceil + r.floor) / 2; if (Math.abs(off) > (r.ceil > r.banner ? 3 : 30)) bad.push(`${i} ${edge} off centre by ${off} ${JSON.stringify(r)}`); } }
        else if (r.h > room) { tall++; if (!r.end && !r.zero && after !== before && (r.t < r.ceil - 1 || r.t > r.ceil + (r.ceil > r.banner ? 12 : 70))) bad.push(`${i} ${edge} tall, top at ${JSON.stringify(r)}`); }
        const at = await y(); await p.locator(sel).nth(i).locator(tapSel).first().evaluate(b => b.click()); const max = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        if (Math.abs(await still() - Math.min(at, max)) > 1) bad.push(`${i} ${edge} closing scrolled`);
      }
      ok(!bad.length, `${N}: ${name}: ${n} rows (${small} short, ${tall} tall, ${moved} moved, ${centred} centred) ${bad.slice(0, 3).join(' | ')}`);
    };
    await p.click('#bottomNav [data-view=week]'); await rowsOn('This Week', '#view .plan-task:not(.plan-task .plan-task)', '.plan-task-toggle', 15);
    // One that already shows doesn't move the page.
    await p.evaluate(() => { openEntry = null; renderView(); scrollBy({ top: document.querySelector('.plan-task').getBoundingClientRect().top - 66 - testBannerHeight(), behavior: 'instant' }); }); const was = await still(); await p.locator('.plan-task-toggle').first().tap(); ok(await still() === was || (T === 'test.html' && await p.evaluate(() => { const b = document.querySelector('.plan-task.open').getBoundingClientRect(); return b.height > document.getElementById('quickAdd').getBoundingClientRect().top - testBannerHeight() - 56; })), `${N}: a task that shows in full stays put`)   /* too tall for a small screen under the test banner */;
    // Opened steps, then a step inside.
    await p.evaluate(() => { openEntry = null; openSteps.clear(); renderView(); }); await p.locator('.plan-steps .plan-task-toggle').first().tap(); await rowsOn('steps', '#view .steps-list .plan-task', '.link-row-toggle', 3);
    if (T === 'index.html' && width === 360 && !smooth) {
      await p.evaluate(() => { openSteps.clear(); renderView(); const b = [...document.querySelectorAll('.plan-task')].find(x => x.textContent.includes('Household')).querySelector('.plan-task-toggle'); scrollBy(0, b.getBoundingClientRect().bottom - document.querySelector('#bottomNav').getBoundingClientRect().top + 4); }); await still();
      await p.screenshot({ path: `${shots}/open-scroll-before.png` }); await p.locator('.plan-task', { hasText: 'Household' }).first().locator('.plan-task-toggle').tap(); await still(); await p.screenshot({ path: `${shots}/open-scroll-after.png` });
    }
    if (!smooth) {
      await p.evaluate(() => showWeek(1)); await rowsOn('Next week', '#view .plan-task:not(.plan-task .plan-task)', '.plan-task-toggle', 5);
      await p.click('#bottomNav [data-view=today]'); await p.locator('.coming-square').first().tap(); await rowsOn('Today', '#view .days-task:has([data-action^=toggle])', '[aria-expanded]', 3);
      await p.click('#bottomNav [data-view=tasks]'); await p.evaluate(() => { const n = b => Number(b.textContent.match(/\((\d+)\)/)[1]); [...document.querySelectorAll('.group-title')].sort((a, b) => n(b) - n(a))[0].click(); });
      await rowsOn('Tasks', '#view .task-row', '.task-toggle', 4);
      // A link inside an opened task.
      await p.fill('[data-action-input=group-search]', 'Household'); await p.locator('.task-toggle').first().evaluate(b => b.click()); await still(); await rowsOn('a link', '#view .link-row', '.link-row-toggle', 1);
      // With a timer's bar over the page.
      await p.evaluate(() => { openTaskRow = null; renderView(); startTimer('x0'); }).catch(e => ok(false, `${N}: timer ${e.message}`)); await p.click('#bottomNav [data-view=week]');
      const bar = await p.locator('.timer-bar').boundingBox(); await p.evaluate(top => { const b = [...document.querySelectorAll('.plan-task-toggle')].at(-3); scrollBy(0, b.getBoundingClientRect().bottom - top); b.click(); }, bar.y); await still();
      const b = await p.locator('.plan-task.open').last().boundingBox(); ok(b.y + b.height <= bar.y || b.height > bar.y - 60, `${N}: clear of the timer's bar (${Math.round(b.y + b.height)} / ${Math.round(bar.y)})`);
    }
    ok(!errors.length, `${N}: no errors ${errors.join('; ')}`);
    // The Today app: a task's steps.
    if (!smooth && T === 'index.html') {
      await p.evaluate(() => commitChange('t', d => { d.timer = null; const t = todayIndex(todayString()); for (const e of d.week.entries) if (e.id[0] === 's') e.day = t; })); await p.goto(`${base}/today/index.html`);
      const f = p.locator('.days-steps .days-task-more').first(); await f.evaluate(b => scrollBy(0, b.getBoundingClientRect().bottom - innerHeight)); await still(); await f.evaluate(b => b.click()); await still();
      const r = await p.evaluate(() => ({ t: document.querySelector('.days-steps').getBoundingClientRect().top, b: document.querySelector('.days-steps-list').getBoundingClientRect().bottom, f: document.querySelector('#quickAdd').getBoundingClientRect().top }));
      ok(r.t >= 0 && r.b <= r.f + 1 && !errors.length, `${N}: Today app: opened steps show in full ${JSON.stringify(r)} ${errors.join('; ')}`);
    }
    await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
