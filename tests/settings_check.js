/* Logic checks for the Display settings brought over from Meal Rotation (her ask 2026-12-19): text size, minutes,
   last done dates, action labels, meal to-dos; saved in data.settings with Undo; one subgroup open at a time.
   Run from the repo root: node tests/settings_check.js */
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
const LONG = 'Call the state park office to reserve our two summer camping spots by the lake before they sell out';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    await p.click('[data-action=starter]'); await p.click('#bottomNav [data-view=week]');
    const fs0 = await p.locator('.plan-task-title').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    const nav0 = await p.locator('#bottomNav .nav-btn').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    await p.click('#settings');
    await p.locator('[data-settings-group=display] > summary').click();
    ok(await p.locator('.settings-subgroup').count() === 5, `${T}: Display has General, Task cards, Meal to-dos, Packing and Notes`);
    await p.locator('[data-display-section=general] > summary').click();
    ok(await p.locator('input[name=textSize][value=normal]').isChecked(), `${T}: text size starts at Normal`);
    await p.locator('[data-display-section=cards] > summary').click(); await p.waitForTimeout(100);
    ok(!(await p.locator('[data-display-section=general]').evaluate(d => d.open)), `${T}: one section open at a time`);
    ok(await p.locator('[data-setting=showMinutes]').isChecked() && !(await p.locator('[data-setting=showLastDone]').isChecked()) && await p.locator('[data-setting=showActionLabels]').isChecked(), `${T}: defaults: minutes on, last done off, labels on`);
    await p.locator('[data-setting=showLastDone]').check(); await p.locator('[data-setting=showMinutes]').uncheck(); await p.locator('[data-setting=showActionLabels]').uncheck();
    await p.waitForTimeout(250); await p.screenshot({ path: `${shots}/${T}-settings-display-360.png` });
    await p.locator('[data-display-section=general] > summary').click(); await p.locator('input[name=textSize][value=extra]').check();
    await p.waitForTimeout(100); await p.screenshot({ path: `${shots}/${T}-settings-extra-360.png` });
    await p.click('#settingsDone'); await p.waitForTimeout(100);
    const s = await p.evaluate(() => appData.settings);
    ok(s.textSize === 'extra' && s.showLastDone === true && s.showMinutes === false && s.showActionLabels === false, `${T}: settings save in the app's data (so backups carry them)`);
    const fs1 = await p.locator('.plan-task-title').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    const nav1 = await p.locator('#bottomNav .nav-btn').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    ok(Math.abs(fs1 / fs0 - 1.27) < 0.02 && nav1 === nav0, `${T}: Extra Large grows the screen's text by 1.27 and leaves the nav alone (${fs0} → ${fs1})`);
    const meta = await p.locator('.plan-task-minutes').first().textContent();
    ok(/^(Not done yet|Last done \w+ \d+)$/.test(meta), `${T}: minutes hidden, last done shown (${meta})`);
    await p.locator('.plan-task [data-action=toggle-line]').first().click();
    ok(await p.locator('.task-action > span').first().isHidden() && await p.locator('.task-action svg').first().isVisible(), `${T}: labels off shows icons only`);
    await p.screenshot({ path: `${shots}/${T}-settings-week-360.png` });
    await p.click('#undo'); await p.waitForTimeout(80);
    const after = await p.evaluate(() => appData.settings.textSize);
    ok(after === 'normal' || after === undefined, `${T}: Undo takes a setting back (${after})`);
    // Meal to-dos switch
    await p.evaluate(k => localStorage.setItem(k, JSON.stringify({ app: 'meal-rotation', version: 1, writtenAt: '2026-12-16T09:00:00.000Z', today: '2026-12-16', todos: [{ id: 'a', text: 'Marinate the pork', task: 'Marinate', meal: 'Pernil', mealDate: '2026-12-16', due: '2026-12-16', done: false }], upcoming: [] })), page === 'index.html' ? 'sharedHandoffV1:mealTodos' : 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodos');
    await p.click('#bottomNav [data-view=today]');
    ok(await p.locator('.days-meal .days-task', { hasText: 'Marinate' }).count() === 1, `${T}: meal to-dos show by default`);
    await p.evaluate(() => commitChange('Display setting', d => { d.settings.showMealTodos = false; }));
    ok(await p.locator('.days-meal .days-task', { hasText: 'Marinate' }).count() === 0 && await p.locator('.days-meal .days-task', { hasText: 'Dinner prep' }).count() === 1, `${T}: turning meal to-dos off hides them, Dinner prep stays`);
    ok(await p.locator('.days-task-min').count() === 0, `${T}: minutes hidden on Today too`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
