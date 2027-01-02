/* S362: "See what this page does", the short moving picture of every page (js/pagevideo.js; the words and scenes in js/pagevideos.js).
   Under the ? on each page (Plan ahead's on This Week, Smorgas Today's behind a link at the bottom), Back closes it, a page's card only with
   card: true, and every video itself: names that exist, a finger that taps what is in sight, words clear of the goose, nothing still for long.
   Run from the repo root: node tests/pagevideo_check.js */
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

/* in the page: everything that is wrong with one video */
const problems = key => {
  const bad = [], warn = console.warn; console.warn = m => bad.push(m); const v = pageVideoStage(key); console.warn = warn; document.body.append(v.root); v.root.style.cssText = 'position:fixed;inset:0;z-index:9999';
  const view = v.root.querySelector('.pv-view'), box = () => view.getBoundingClientRect(), S = v.scenes; v.render(.6);
  PAGE_VIDEOS[key].scenes.forEach((scene, i) => {
    const todo = scene.do || [], quiet = [0, ...todo.map(a => a[0]), scene.secs].sort((a, b) => a - b);
    quiet.forEach((q, n) => { if (n && q - quiet[n - 1] > 2.2) bad.push(`still for ${(q - quiet[n - 1]).toFixed(1)} in ${scene.say}`); });
    if (todo.some(a => a[0] > scene.secs)) bad.push(`too late in ${scene.say}`);
    // Elisabeth, 2026-12-31: what opens shows the tap that opens it, with time to see it before a window covers the spot
    for (const a of todo) if (['up', 'go'].includes(a[1]) || a[2] === 'front') { const before = todo.filter(b => ['tap', 'drag'].includes(b[1]) && b[0] < a[0]).at(-1); if (!before || a[0] - before[0] > 1.1) bad.push(`opens without a tap: ${a[2]}`); else if (a[0] - before[0] < .2) bad.push(`opens too soon after the tap: ${a[2]}`); else if (todo.find(b => b[1] === 'tap') === before && before[0] < .75) bad.push(`tap too early: ${before[2]}`); }
    v.render(S[i] + Math.min(1.1, scene.secs - .3));
    for (const line of [...v.root.querySelectorAll('.pv-head')][i].querySelectorAll('i')) { const right = line.getBoundingClientRect().right - v.stage.getBoundingClientRect().left; if (right > 256) bad.push(`too wide: ${line.textContent} ${Math.round(right)}`); }
    for (const a of todo) if (a[1] === 'tap') {
      v.render(S[i] + a[0] - .02); const f = v.root.querySelector('.pv-tap').getBoundingClientRect(), b = box(), x = f.left + f.width / 2, y = f.top + f.height / 2, e = v.root.querySelector('.k-' + a[2]);
      if (x < b.left || x > b.right || y < b.top || y > b.bottom) bad.push(`finger out of sight: ${a[2]}`);
      else if (!e.contains(document.elementsFromPoint(x, y).find(n => !n.closest('.pv-tap') && n !== v.root))) bad.push(`covered: ${a[2]}`);
    }
  });
  for (let t = .8; t < v.length - 2; t += .3) { v.render(t); const b = box(); for (const e of view.querySelectorAll('span,b,strong,em,small')) { const r = e.getBoundingClientRect(); if (getComputedStyle(e).visibility === 'visible' && r.width && !e.closest('.pv-screen') && r.right > b.right + 1) bad.push(`sticks out at ${t.toFixed(1)}: ${e.textContent}`); } }
  v.root.remove(); return [...new Set(bad)];
};
const FIRST = { today: 'Your day', week: 'Your week', plan: '', tasks: '', packing: 'Packing', restock: 'Never', notes: 'Keep it', smorgastoday: 'Just what' };

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 740 } }), p = await ctx.newPage(); p.setDefaultTimeout(5000);
    const errors = []; p.on('pageerror', e => errors.push(e.message)); const wait = (ms = 150) => p.waitForTimeout(ms), back = async () => { await p.goBack(); await wait(250); };
    await ctx.clock.setSystemTime(new Date('2026-12-16T10:00:00'));   // a Wednesday: on a real Saturday there is no Bathrooms task left to open
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]'); await wait();
    await p.evaluate(() => { seedPackStartersIfEmpty(); const start = addDays(todayString(), 3); commitChange('t', d => { d.events.push(touch({ id: 'trip1', kind: 'trip', name: 'Lake', date: start, endDate: addDays(start, 2), prep: [] })); }); });
    const video = p.locator('.page-video-dialog'), card = p.locator('.page-video-card'), row = k => p.locator(`[data-help-video=${k}]`), data = () => p.evaluate(() => JSON.stringify(appData)), help = async () => { await p.click('#help'); await wait(200); };
    const clear = async () => { while (await p.locator('.form-dialog').count()) { await p.locator('[data-dialog-act=save]').last().click(); await wait(); } };   // Daily items asks once
    const go = { today: () => p.click('#bottomNav [data-view=today]'), week: () => p.click('#bottomNav [data-view=week]'), tasks: () => p.click('#bottomNav [data-view=tasks]'), restock: () => p.click('#bottomNav [data-view=restock]'), notes: () => p.evaluate(() => showView('notes')), packing: () => p.evaluate(() => { openPacking(); }) };
    ok(await p.evaluate(() => Object.keys(PAGE_VIDEOS).sort().join()) === Object.keys(FIRST).sort().join(), `${T}: a video for every page`);
    ok(await p.evaluate(() => Object.values(PAGE_VIDEOS).every(v => v.card === false)), `${T}: no card shows by itself`);
    for (const [name, open] of Object.entries(go)) {
      await open(); await wait(250); await clear(); ok(await card.count() === 0, `${T} ${name}: no card`);
      const before = await data(); await help(); const rows = await p.locator('.help-tips-row').allInnerTexts();
      ok(rows.filter(t => t === 'See what this page does').length === 1 && rows.at(name === 'week' ? -2 : -1) === 'See what this page does', `${T} ${name}: its row is under the ? (${rows.join(' | ')})`);
      if (T === 'index' && ['week', 'today'].includes(name)) await p.screenshot({ path: `${shots}/pagevideo-help-${name}.png` });
      await row(name).click(); await wait(450);
      ok(await video.count() === 1 && await p.locator('.help-body').count() === 0 && (await p.locator('.page-video-words').innerText()).startsWith(FIRST[name]), `${T} ${name}: plays its own video in place of the help`);
      if (name === 'restock') await p.screenshot({ path: `${shots}/pagevideo-play-${T}.png` });
      await back(); ok(await video.count() === 0 && await p.evaluate(() => !history.state?.taskPlannerDialog), `${T} ${name}: Back closes it and stays on the page`);
      ok(await data() === before, `${T} ${name}: nothing saved in the tasks`);
      // turned on by hand: once, the text tips wait for it
      const tips = p.locator('#view .tip-line:visible');
      await p.evaluate(k => { appStorage.write(HIDDEN_TIPS_KEY, {}); renderView(); }, name); const had = await tips.count();
      await p.evaluate(k => { PAGE_VIDEOS[k].card = true; renderView(); }, name); await wait(80);
      ok(await card.count() === 1 && await tips.count() === 0, `${T} ${name}: with card: true it shows, and ${had} text tips wait`);
      if (T === 'index') await p.screenshot({ path: `${shots}/pagevideo-card-${name}.png` });
      await card.getByRole('button', { name: 'Hide this' }).click(); await p.evaluate(() => renderView()); ok(await card.count() === 0 && await tips.count() === had, `${T} ${name}: closed for good, the tips are back`);
      await p.evaluate(k => { PAGE_VIDEOS[k].card = false; }, name);
    }
    // Plan ahead's, pause, the end, watch again
    await go.week(); await wait(200); await help(); await row('plan').click(); await wait(500); ok(await video.count() === 1, `${T}: Plan ahead's video from This Week`);
    const pos = () => p.locator('.page-video-line i').evaluateAll(a => a.reduce((s, i) => s + new DOMMatrix(getComputedStyle(i).transform).a, 0));
    let a = await pos(); await wait(400); ok(await pos() > a, `${T}: it plays`); await p.getByRole('button', { name: 'Pause' }).click(); await wait(80); a = await pos(); await wait(300); ok(await pos() === a, `${T}: it pauses`);
    await p.locator('.pv').click({ position: { x: 100, y: 400 } }); await wait(await p.evaluate(() => PAGE_VIDEOS.plan.scenes.reduce((s, x) => s + x.secs, 0) * 1000 + 300));
    ok(await p.getByRole('button', { name: 'Look around' }).isVisible(), `${T}: Look around at the end`); await p.screenshot({ path: `${shots}/pagevideo-end-${T}.png` });
    // S366: the link at the end plays the next page's in the same window; the last one has none
    await p.getByRole('button', { name: 'Next: Packing' }).click(); await wait(400); ok(await video.count() === 1 && (await p.locator('.page-video-words').innerText()).startsWith('Packing'), `${T}: the next video plays in the same window`); await back(); ok(await video.count() === 0, `${T}: one Back closes it`);
    ok(await p.evaluate(() => nextPageVideo('notes') === null && nextPageVideo('smorgastoday') === null && PAGE_VIDEO_ORDER.length === Object.keys(PAGE_VIDEOS).length - 1), `${T}: every page's video is in the row, the last has no link`);
    // S366: after a card's video the ? lights up, once
    await p.evaluate(() => { appStorage.write(HIDDEN_TIPS_KEY, {}); PAGE_VIDEOS.week.card = true; renderView(); }); await card.locator('.page-video-open').click(); await wait(400); ok(await p.locator('.help-again').count() === 0, `${T}: not while it plays`); await p.getByRole('button', { name: 'Close', exact: true }).click(); await p.waitForSelector('.help-again'); await wait(500); await p.screenshot({ path: `${shots}/pagevideo-again-${T}.png` });
    ok(await p.evaluate(() => { const r = document.getElementById('help').getBoundingClientRect(), n = document.querySelector('.help-again').getBoundingClientRect(); return r.top >= 0 && n.top > r.bottom && n.left >= 0 && n.right <= innerWidth; }), `${T}: Find it again here, under the ?`); await wait(4400); ok(await p.locator('.help-again,.help-again-lit').count() === 0, `${T}: and it goes away`);
    await p.evaluate(() => { const m = readHiddenTips(); delete m['week-video']; appStorage.write(HIDDEN_TIPS_KEY, m); renderView(); }); await card.getByRole('button', { name: 'Hide this' }).click(); await wait(500); ok(await p.locator('.help-again').count() === 0, `${T}: only once`); await p.evaluate(() => { PAGE_VIDEOS.week.card = false; });
    await help(); await row('plan').click(); await wait(await p.evaluate(() => PAGE_VIDEOS.plan.scenes.reduce((s, x) => s + x.secs, 0) * 1000 + 1500));
    await p.getByRole('button', { name: 'Watch again' }).click(); await wait(400); a = await pos(); ok(a > 0 && a < 1, `${T}: Watch again starts over`); await p.getByRole('button', { name: 'Close', exact: true }).click(); await wait(250); ok(await video.count() === 0, `${T}: X closes it`);
    for (const [w, h] of [[320, 560], [412, 915], [1200, 800]]) {
      await p.setViewportSize({ width: w, height: h }); await p.evaluate(() => openPageVideo('week')); await wait(250);
      ok(await p.evaluate(() => { const s = document.querySelector('.pv-stage').getBoundingClientRect(), d = document.querySelector('.page-video-dialog .form-dialog-panel').getBoundingClientRect(); return s.left >= d.left - 1 && s.right <= d.right + 1 && s.bottom <= d.bottom + 1 && d.right <= innerWidth && d.bottom <= innerHeight; }), `${T}: the whole picture shows at ${w}px`); await back();
    }
    await p.setViewportSize({ width: 360, height: 740 });
    for (const key of Object.keys(FIRST)) { const bad = await p.evaluate(problems, key); ok(!bad.length, `${T} ${key}: the video itself ${bad.join(' / ')}`); }
    // the drawn buttons still have the pages' own words
    await go.week(); await wait(250); await p.locator('#view .plan-task-toggle[aria-label*="Bathrooms"]').first().click(); await wait(250); const words = await p.locator('#view').innerText();
    for (const word of ['Edit task', 'Not this week', 'Reschedule', 'Change task', 'Start timer', 'Next week']) ok(words.includes(word), `${T}: ${word} is still called that (else change js/pagevideos.js too)`);
    // Smorgas Today: a link at the bottom, no ?
    const t = await ctx.newPage(); t.on('pageerror', e => errors.push(e.message)); await t.goto(`${base}/today/${page}`); const link = t.locator('[data-open-video]');
    ok(await link.count() === 1 && await t.locator('.page-video-card').count() === 0, `${T}: Smorgas Today has the link, no card`); await link.scrollIntoViewIfNeeded(); await t.screenshot({ path: `${shots}/pagevideo-today-link-${T}.png` });
    await link.click(); await t.waitForTimeout(500); ok((await t.locator('.page-video-words').innerText()).startsWith(FIRST.smorgastoday), `${T}: it plays Smorgas Today's own`); await t.screenshot({ path: `${shots}/pagevideo-today-play-${T}.png` });
    await t.goBack(); await t.waitForTimeout(250); ok(await t.locator('.page-video-dialog').count() === 0 && await t.locator('.today-link').count() === 2, `${T}: Back closes it, still in Smorgas Today`);
    const bad = await t.evaluate(problems, 'smorgastoday'); ok(!bad.length, `${T}: Smorgas Today's video drawn there ${bad.join(' / ')}`);
    await t.evaluate(() => { appStorage.write(HIDDEN_TIPS_KEY, {}); PAGE_VIDEOS.smorgastoday.card = true; renderView(); }); ok(await t.locator('.page-video-card').count() === 1, `${T}: its card with card: true`); await t.screenshot({ path: `${shots}/pagevideo-today-card-${T}.png` });
    ok(!errors.length, `${T}: no errors ${errors.join()}`); await ctx.close();
  }));
  console.log(failures ? failures + ' FAILED' : 'ALL PASS'); await browser.close(); server.close(); process.exit(failures ? 1 : 0);
})();
