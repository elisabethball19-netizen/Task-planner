/* S93: right after an update the host can still hand out older copies of some app files, and on a slow connection the page itself used to come from
   the saved copy while its scripts came from the host: the new number showed over an old page without the new script (hold to edit on 2026-12-27).
   A page must open with one update's files, all new or all saved, also offline. Task Planner and Today. Run: node tests/fresh_files_check.js
   (OLD_WORKER=<file> runs Task Planner's part with another service worker, to see it fail.) */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
let live = 9001; const stale = new Set(), slow = new Set(), fail = new Set();
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1); if (!rel || rel.endsWith('/')) rel += 'index.html';
  const file = path.join(root, rel); if (fail.has(rel)) { res.writeHead(503); return res.end(); }
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  const n = live - (stale.has(rel) ? 1 : 0); let body = fs.readFileSync(rel === 'service-worker.js' && process.env.OLD_WORKER || file);
  if (rel.endsWith('service-worker.js')) body = String(body).replace(/SHELL_VERSION = 'v\d+'/, `SHELL_VERSION = 'v${n}'`);
  if (rel === 'js/dialogs.js') body = body + `\n;window.codeVersion=${n};`;
  if (rel === 'styles.css') body = body + `\n/* codeVersion=${n}; */`;
  if (rel.endsWith('.html')) body = String(body).replace('<body', `<body data-page-version="${n}"`);
  const send = () => { res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=600', 'Last-Modified': new Date(1798380000000 + (n - 9000) * 45000).toUTCString() }); res.end(body); };
  slow.has(rel) ? setTimeout(send, 5000) : send();
});
(async () => {
  await new Promise(r => server.listen(0, r)); const browser = await chromium.launch();
  const app = async (dir, T) => {
    const c = await browser.newContext({ viewport: { width: 360, height: 740 } }), url = `http://localhost:${server.address().port}/${dir}index.html`, errors = [];
    const open = async (u = url) => { const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(u); await p.waitForFunction(() => document.querySelector('.app-version')); return [p, await p.evaluate(() => [Number(document.body.dataset.pageVersion), window.codeVersion].join())]; };
    const settle = async (p, n) => { await p.waitForFunction(async n => (await caches.keys()).some(k => k.endsWith('v' + n)) && !(await navigator.serviceWorker.getRegistration()).installing, n, { timeout: 15000 }); await p.close(); await new Promise(r => setTimeout(r, 4000)); };
    live = 9001; let [p, seen] = await open(); await p.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await p.waitForTimeout(400); await p.close();
    [p, seen] = await open(); ok(seen === '9001,9001' && await p.evaluate(() => !!navigator.serviceWorker.controller), `${T}: opens (${seen})`); await p.close();
    for (const [what, set, name] of [['an old page', stale, dir + 'index.html'], ['a slow page', slow, dir + 'index.html'], ['old code', stale, 'js/dialogs.js'], ['a file that fails', fail, 'js/dialogs.js']]) {
      live = 9002; set.add(name); [p, seen] = await open(); set.clear(); ok(new Set(seen.split(',')).size === 1, `${T}: an update with ${what} opens with one version's files (page, code: ${seen})`); await p.close(); if (seen !== '9001,9001') live = 9001;
    }
    live = 9003; [p, seen] = await open(); ok(seen === '9003,9003', `${T}: the update opens the first time once it is all there (${seen})`); await settle(p, 9003);
    [p, seen] = await open(url.replace('index', 'test')); ok(seen === '9003,9003', `${T}: the test version too`); await p.close();
    // S124: the browser put the worker to sleep, or a new one took over, while a page was open: it no longer knows the page
    const woken = async (want, ...old) => {
      [p] = await open(); const cdp = await c.newCDPSession(p); await cdp.send('ServiceWorker.enable'); live = 9004; old.forEach(x => stale.add(x)); await cdp.send('ServiceWorker.stopAllWorkers'); await p.waitForTimeout(500);
      const got = await p.evaluate(async up => { const v = async f => ((await (await fetch(up + f, { cache: 'no-store' })).text()).match(/codeVersion=(\d+)/) || [])[1]; return [await v('js/dialogs.js'), await v('styles.css')].join(); }, dir ? '../' : './');
      ok(got === `${want},${want}`, `${T}: a woken worker${old.length ? ` with an old ${old}` : ''} gives one version's files (${got})`); await p.close(); stale.clear(); live = 9003; };
    await woken(9003, 'js/dialogs.js'); await woken(9003, 'styles.css'); await woken(9004);
    // S124: opened without the worker: it opens again, once, with it
    { const flag = () => p.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('task-planner-reopened')).length);
      [p] = await open(); const cdp = await c.newCDPSession(p); await cdp.send('Network.enable'); await cdp.send('Network.setBypassServiceWorker', { bypass: true }); await p.reload(); await p.waitForTimeout(1500);
      const a = await p.evaluate(() => !!navigator.serviceWorker.controller), f1 = await flag(); await cdp.send('Network.setBypassServiceWorker', { bypass: false }); await p.reload(); await p.waitForTimeout(1000);
      ok(!a && f1 === 1 && await p.evaluate(() => !!navigator.serviceWorker.controller) && await flag() === 0, `${T}: opened without its worker, it tries again once (${a}, ${f1})`); await p.close(); }
    await c.setOffline(true); fail.add('service-worker.js'); [p, seen] = await open(); ok(seen === '9003,9003', `${T}: opens offline (${seen})`); fail.clear();
    // S270: an update opened while its worker still waits (the app stays open behind) is saved too: the app never goes back to an older one
    await c.setOffline(false); live = 9010; [p] = await open(); await settle(p, 9010); const [behind] = await open();
    live = 9012; [p, seen] = await open(url.replace('index', 'test')); ok(seen === '9012,9012', `${T}: the next update opens in the test version while the app is still open behind it (${seen})`); await p.waitForTimeout(1500);
    ok(await p.evaluate(async () => (await (await fetch(navigator.serviceWorker.controller.scriptURL)).text()).length > 0 && !!(await navigator.serviceWorker.getRegistration()).waiting), `${T}: its worker waits`); await p.close();
    live = 9013; stale.add('js/dialogs.js'); [p, seen] = await open(); stale.clear(); ok(seen === '9012,9012', `${T}: a half-arrived update after that keeps the last one opened, in the app itself too (${seen})`); await p.close();
    live = 9011; [p, seen] = await open(url.replace('index', 'test')); ok(seen === '9012,9012', `${T}: a host still handing out the last update does not take it back (${seen})`); await p.close();
    await c.setOffline(true); fail.add('service-worker.js'); [p, seen] = await open(); ok(seen === '9012,9012', `${T}: offline too (${seen})`); fail.clear(); await p.close(); await c.setOffline(false);
    live = 9014; [p, seen] = await open(); ok(seen === '9014,9014', `${T}: the next whole update opens (${seen})`); await behind.close(); await settle(p, 9014);
    [p, seen] = await open(); const kept = await p.evaluate(async d => (await caches.keys()).filter(k => k.startsWith(d ? 'today-shell' : 'task-planner-shell')), dir); ok(seen === '9014,9014' && kept.length <= 2 && kept.some(k => k.endsWith('v9014')), `${T}: only the newest saved copy and the worker's own stay (${seen}, ${kept.length})`); await p.close();
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`); await c.close();
  };
  await Promise.all([app('', 'Task Planner')]); if (!process.env.OLD_WORKER) await app('today/', 'Today');
  await browser.close(); server.close(); console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
