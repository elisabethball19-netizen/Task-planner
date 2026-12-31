/* S150: hold and drag a task to another place on its to-do list (js/hold.js installRowDragging, js/tasklist.js installListDragging),
   with real touches: both ways, one Undo, ticks kept, tap, hold and swipe still work, search, long lists, mouse, both pages.
   Run from the repo root: node tests/listdrag_check.js */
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
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), p = await (await browser.newContext({ viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true })).newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message)); const wait = ms => p.waitForTimeout(ms);
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]'); await p.click('[data-tab=lists]');
    const seed = n => p.evaluate(n => {
      commitChange('seed', d => { const ids = d.tasks.slice(0, 30).map(t => t.id); d.tasks[1].name = 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one';
        d.todoLists = [touch({ id: 'A', name: 'Avery', taskIds: ids.slice(0, n), ticks: {} }), touch({ id: 'B', name: 'Errands', taskIds: ids.slice(0, 3), ticks: {} })]; });
      writeSet('ui:openTodoLists', new Set(['A', 'B'])); renderView(); scrollTo(0, 0); return appData.todoLists[0].taskIds;
    }, n);
    let ids = await seed(5);
    const cdp = await p.context().newCDPSession(p), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const rows = (l = 'A') => p.locator(`[data-list-id=${l}] .tdl-item`), order = (l = 0) => p.evaluate(l => appData.todoLists[l].taskIds.join(), l), shown = () => rows().evaluateAll(r => r.map(x => x.dataset.taskId).join());
    const mid = async i => { const b = await rows().nth(i).boundingBox(); return [b.x + 90, b.y + b.height / 2, b.height]; };
    const drag = async (from, dy, { shot, hold = 700, end = true } = {}) => {
      const [x, y] = await mid(from); await touch('touchStart', x, y); await wait(hold);
      for (let i = 1; i <= 10; i++) { await touch('touchMove', x, y + dy * i / 10); await wait(16); } await wait(60);
      if (shot) await p.screenshot({ path: `${shots}/${T}-${shot}.png` }); if (end) { await touch('touchEnd'); await wait(120); }
    };
    // Down past two rows (one with a long name), then up to the top
    const y0 = (await mid(0))[1], y2 = (await mid(2))[1];
    await p.evaluate(() => document.querySelector('.undo-toast')?.remove());
    await drag(0, y2 - y0 + 8, { shot: 'listdrag' });
    const down = [ids[1], ids[2], ids[0], ids[3], ids[4]].join();
    ok(await order() === down && await shown() === down, `${T}: held and moved down two places`);
    ok(await p.locator('.form-dialog,.row-drag-ghost,.row-dragging,.hold-held').count() === 0, `${T}: no window opens and nothing is left behind`);
    ok(await order(1) === ids.slice(0, 3).join(), `${T}: the other list keeps its order`);
    ok(await p.locator('.tdl-item.done').count() === 0, `${T}: letting go doesn't tick it`);
    await p.click('#undo'); await wait(80); ok(await order() === ids.join() && await shown() === ids.join(), `${T}: one Undo puts it back`);
    await p.click('#redo'); await wait(80); ok(await order() === down, `${T}: Redo`); await p.click('#undo'); await wait(80);
    await drag(4, -400); ok(await order() === [ids[4], ...ids.slice(0, 4)].join(), `${T}: dragged far above the list it becomes first`);
    await p.click('#undo'); await wait(80);
    await drag(1, 1500 - 1000); ok(await order() === [ids[0], ids[2], ids[3], ids[4], ids[1]].join() && await order(1) === ids.slice(0, 3).join(), `${T}: dragged over the next list it stops at the end of its own`);
    await p.reload(); await wait(150); await p.click('#bottomNav [data-view=tasks]'); await wait(100); ok(await order() === [ids[0], ids[2], ids[3], ids[4], ids[1]].join(), `${T}: the order survives a reload`);
    ids = await seed(5);
    // Back where it started: nothing saved
    const steps = await p.evaluate(() => appData.todoLists[0].changedAt);
    { const [x, y] = await mid(1); await touch('touchStart', x, y); await wait(700); for (const dy of [30, 90, 40, 0]) { await touch('touchMove', x, y + dy); await wait(60); } await touch('touchEnd'); await wait(100); }
    ok(await order() === ids.join() && await p.evaluate(() => appData.todoLists[0].changedAt) === steps, `${T}: let go where it started saves nothing`);
    // Escape and a second finger cancel
    await drag(0, 150, { end: false }); await p.keyboard.press('Escape'); await wait(80); await touch('touchEnd'); ok(await order() === ids.join() && await shown() === ids.join() && await p.locator('.row-drag-ghost').count() === 0, `${T}: Escape puts it back`);
    // Tap, hold, swipe
    await p.touchscreen.tap(...(await mid(2)).slice(0, 2)); await wait(120); ok(await p.locator('.task-row.open').count() === 1, `${T}: a tap on a name opens it on How often (S345)`); await p.goBack(); await wait(120);
    await rows().nth(2).locator('.done-check').tap(); await wait(120); ok(await rows().nth(2).evaluate(e => e.classList.contains('done')), `${T}: a tap still ticks`);
    await drag(2, -200); ok((await order()).startsWith(ids[2]) && await rows().first().evaluate(e => e.classList.contains('done')), `${T}: a ticked task moves with its tick`);
    { const [x, y] = await mid(1); await touch('touchStart', x, y); await wait(700); await touch('touchEnd'); await wait(200); }
    ok(await p.locator('.form-dialog').last().getAttribute('aria-label') === 'Edit task', `${T}: holding and letting go opens the edit window`); await p.goBack(); await wait(150);
    ids = await seed(25);
    await drag(3, -120, { hold: 0 }); await wait(200); ok(await p.evaluate(() => scrollY) > 40 && await order() === ids.join(), `${T}: a swipe still scrolls`);
    // Long list: scrolls at the edge while dragging
    await p.evaluate(() => scrollTo(0, 0)); await wait(100); const [, ya] = await mid(1); await drag(1, 690 - ya, { end: false }); await wait(900); const y1 = await p.evaluate(() => scrollY); await touch('touchEnd'); await wait(120);
    const at = (await order()).split(',').indexOf(ids[1]); ok(y1 > 100 && at > 12, `${T}: near the bottom edge the page scrolls along (${Math.round(y1)}px, now place ${at + 1})`);
    // Search: rows stay, the hold still edits
    ids = await seed(5); const name = await p.evaluate(() => appData.tasks[0].name); await p.fill('[data-action-input=tdl-search]', name); await wait(80); await p.evaluate(() => document.activeElement.blur());
    await drag(0, 120); ok(await order() === ids.join() && await p.locator('.form-dialog').count() === 0, `${T}: during a search nothing moves`);
    await p.fill('[data-action-input=tdl-search]', ''); await wait(80); await p.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
    // Mouse
    { const [x, y] = await mid(0), [, yb] = await mid(3); await p.mouse.move(x, y); await p.mouse.down(); await wait(700); await p.mouse.move(x, y + 30, { steps: 3 }); await p.mouse.move(x, yb + 8, { steps: 6 }); await wait(80); await p.mouse.up(); await wait(120); }
    ok(await order() === [ids[1], ids[2], ids[3], ids[0], ids[4]].join() && await p.locator('.tdl-item.done').count() === 0, `${T}: works with a mouse too`);
    const odd = await p.evaluate(() => [moveListTask(['gone', 'a', 'b', 'c'], ['b', 'c', 'a'], 'a').join(''), moveListTask(['a', 'gone', 'b'], ['b', 'a'], 'b').join(''), moveListTask(['a'], ['a'], 'a').join('')].join());
    ok(odd === 'gonebca,bagone,a', `${T}: ids of deleted tasks keep their place (${odd})`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
