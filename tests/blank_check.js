/* S364: the app opened blank (2026-12-31): while an older worker was still in charge, an update with a script that worker's list did not know came with the browser's own, older copy of it.
   The worker now gives every file the page names from one update, and a page that draws nothing opens again by itself, then says so. Smorgas Chored and Today. Run: node tests/blank_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..'), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
const run = async (browser, dir, T) => {
  let live = 9001; const fail = new Set(), needed = dir ? 'js/plan.js' : 'js/notes.js', main = dir ? 'today/today.js' : 'js/app.js';
  // js/extra.js comes with 9002 and no worker's list has it; from 9003 the app needs its newer version, as js/app.js needed AI_APPS of js/notes.js.
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1); if (!rel || rel.endsWith('/')) rel += 'index.html';
    const extra = rel === 'js/extra.js' && live >= 9002, file = path.join(root, rel);
    if (fail.has(rel) || (!extra && !fs.existsSync(file))) { res.writeHead(404); return res.end(); }
    let body = extra ? `window.extraVersion=${live};` : fs.readFileSync(file);
    if (rel.endsWith('service-worker.js')) body = String(body).replace(/SHELL_VERSION = 'v\d+'/, `SHELL_VERSION = 'v${live}'`);
    if (rel === main && live >= 9003) body = `if(window.extraVersion!==${live})throw Error('old extra '+window.extraVersion);` + body;
    if (rel.endsWith('.html')) body = String(body).replace('<body', `<body data-page-version="${live}"`).replace('<script', () => live >= 9002 ? `<script src="${dir ? '../' : './'}js/extra.js"></script><script` : '<script');
    res.writeHead(200, { 'Content-Type': types[path.extname(rel)] || 'application/octet-stream', 'Cache-Control': 'max-age=600', 'Last-Modified': new Date(1798380000000 + (live - 9000) * 45000).toUTCString() }); res.end(body);
  });
  await new Promise(r => server.listen(0, r)); const url = `http://localhost:${server.address().port}/${dir}index.html`;
  const c = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const drawn = p => p.waitForFunction(() => document.getElementById('view')?.childElementCount && !document.getElementById('view').innerText.includes('open all the way'), null, { timeout: 12000 }).then(() => true, () => false);
  const open = async () => { const p = await c.newPage(); let loads = 0; p.on('load', () => loads++); await p.goto(url); const good = await drawn(p); return { p, good, loads: () => loads, seen: await p.evaluate(() => [document.body.dataset.pageVersion, window.extraVersion].join()) }; };
  const behind = (await open()).p; await behind.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await behind.reload(); await drawn(behind);   // stays open: the first worker keeps charge
  await behind.evaluate(() => localStorage.setItem('blankCheck', 'kept'));
  for (live of [9002, 9003, 9004]) { const o = await open(); ok(o.good && o.loads() === 1 && o.seen === `${live},${live}`, `${T}: update ${live} opens whole the first time with an older worker in charge (${o.seen}, ${o.loads()})`); await o.p.waitForTimeout(600); await o.p.close(); }
  await c.setOffline(true); { const o = await open(); ok(o.good && o.seen === '9004,9004', `${T}: and offline after that (${o.seen})`); await o.p.close(); } await c.setOffline(false);
  live = 9005; fail.add('js/extra.js'); { const o = await open(); ok(o.good && o.seen === '9004,9004', `${T}: a new script that is not there yet keeps the last update (${o.seen})`); await o.p.close(); } fail.clear();
  await behind.close(); await c.close();
  // Without a worker nothing keeps the files together: the page has to help itself.
  const c2 = await browser.newContext({ viewport: { width: 360, height: 740 } }); await c2.addInitScript(() => { if (!localStorage.blankCheck) localStorage.setItem('blankCheck', 'kept'); });
  const p = await c2.newPage(); let loads = 0, bad = 1; p.on('load', () => loads++); await p.route('**/' + needed + '*', r => bad > 0 ? (bad--, r.fulfill({ status: 404, body: '' })) : r.continue());
  await c2.route('**/service-worker.js*', r => r.fulfill({ status: 404, body: '' }));
  await p.goto(url); ok(await drawn(p) && loads === 2, `${T}: a page that drew nothing opens again by itself (${loads})`);
  bad = 1e9; loads = 0; await p.reload(); await p.waitForFunction(() => document.body.innerText.includes('open all the way'), null, { timeout: 15000 }); await p.waitForTimeout(1500);
  ok(loads === 2, `${T}: once only, then it says so (${loads})`); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-${T}.png` });
  bad = 0; await p.click('#view button'); ok(await drawn(p) && await p.evaluate(() => localStorage.blankCheck === 'kept' && !Object.keys(sessionStorage).some(k => k.startsWith('task-planner-blank'))), `${T}: Try again opens it, saved data still there`);
  await c2.close(); server.close();
};
(async () => {
  const browser = await chromium.launch(); await Promise.all([run(browser, '', 'Chored'), run(browser, 'today/', 'Today')]);
  await browser.close(); console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
