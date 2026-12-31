/* Her picks 2026-12-23: the X in Settings undoes, the quick bar when scrolling back up, and Undo after
   clearing a date. Run from the repo root: node tests/shellbar_check.js */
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
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.install({ time: new Date('2026-12-16T10:00:00') });
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    const wait = ms => p.clock.runFor(ms).then(() => p.waitForTimeout(60));
    const settings = () => p.evaluate(() => JSON.stringify(appData.settings));
    const openGroup = async g => { const d = p.locator(`[data-settings-group=${g}]`); if (!(await d.evaluate(e => e.open))) await d.locator('> summary').click(); };

    // X in Settings undoes; check, Back and gear keep
    const s0 = await settings(), steps0 = await p.evaluate(() => undoStack.length);
    const week0 = await p.evaluate(() => JSON.stringify(appData.week));
    await p.click('#settings'); await openGroup('today'); await p.click('#doneToBottom'); await openGroup('week');
    await p.locator('#dayTimesSlot [name=firstWeekday][value="6"]').click();
    if (await p.locator('.form-dialog').count()) await p.locator('.form-dialog').last().locator('[aria-label=Save]').click(); await wait(200);
    ok(await p.evaluate(() => appData.settings.doneToBottom === true && appData.settings.weekStartDay === 6), `${T}: two settings changed`);
    await p.click('#settingsCancel'); await wait(200);
    ok(await settings() === s0 && !(await p.isVisible('#settingsPanel')), `${T}: X puts every setting back and closes`);
    ok(await p.evaluate(() => JSON.stringify(appData.week)) === week0, `${T}: X puts the week plan back exactly`);
    ok(await p.evaluate(() => undoStack.length) === steps0 && await p.evaluate(() => canRedo()), `${T}: X leaves no extra Undo step, Redo can bring the changes back`);
    await p.reload(); await wait(100); ok(await settings() === s0, `${T}: still back after reopening the app`);
    const n0 = await p.evaluate(() => appData.changedAt); await p.click('#settings'); await p.click('#settingsCancel'); await wait(100);
    ok(await p.evaluate(() => appData.changedAt) === n0, `${T}: X with nothing changed saves nothing`);
    for (const [how, close] of [['check', () => p.click('#settingsDone')], ['Back', () => p.goBack()], ['gear', () => p.click('#settings')]]) {
      const was = await p.evaluate(() => !!appData.settings.doneToBottom);
      await p.click('#settings'); await openGroup('today'); await p.click('#doneToBottom'); await close(); await wait(100);
      ok(await p.evaluate(() => !!appData.settings.doneToBottom) === !was && !(await p.isVisible('#settingsPanel')), `${T}: ${how} keeps the change`);
    }
    // Something else saved while Settings was open stays (a person added from Settings)
    const s1 = await settings();
    await p.click('#settings'); await openGroup('today'); await p.click('#doneToBottom');
    await p.evaluate(() => commitChange('Add person', d => { d.people.push(touch({ id: 'px', name: 'Robin' })); }));
    await p.click('#settingsCancel'); await wait(100);
    ok(JSON.stringify(JSON.parse(await settings())) === s1 && await p.evaluate(() => appData.people.some(x => x.id === 'px')), `${T}: X undoes the setting and keeps the person added there`);
    // Undone by hand first: X must not step back further
    const s2 = await settings(); await p.click('#settings'); await openGroup('today'); await p.click('#doneToBottom'); await p.click('#undo'); await p.click('#undo'); await p.click('#settingsCancel'); await wait(100);
    ok(await p.evaluate(s => { const w = JSON.parse(s); return Object.keys({ ...w, ...appData.settings }).every(k => w[k] === appData.settings[k]); }, s2) && await p.evaluate(() => appData.tasks.length > 0), `${T}: Undo used inside Settings, then X: the settings are as they were`);
    // A failed save keeps Settings open
    await p.click('#settings'); await openGroup('today'); await p.click('#doneToBottom'); const s3 = await settings();
    await p.evaluate(() => { window.realWrite = writeData; writeData = () => false; }); await p.click('#settingsCancel'); await wait(50);
    ok(await settings() === s3 && await p.locator('.app-message-overlay').count() === 1 && await p.isVisible('#settingsPanel'), `${T}: when the phone can't save, a message shows and Settings stays`);
    await p.evaluate(() => { writeData = window.realWrite; document.querySelector('.app-message-overlay').remove(); }); await p.click('#settingsCancel'); await wait(100);

    // Quick bar
    await p.click('#bottomNav [data-view=tasks]'); await p.click('[data-tab=all]'); await wait(50);
    const shown = () => p.evaluate(() => !!document.querySelector('#topQuickBar.show'));
    const to = async y => { await p.evaluate(v => window.scrollTo(0, v), y); await p.waitForTimeout(80); };
    await to(900); ok(!(await shown()), `${T}: scrolling down shows no bar`);
    await to(700); ok(await shown(), `${T}: scrolling back up shows it`);
    await p.waitForTimeout(250); await p.screenshot({ path: `${shots}/${T}-quickbar-360.png` });
    const box = await p.locator('#topQuickBar').boundingBox(); ok(box.y === await p.evaluate(() => testBannerHeight()) && box.width === 360, `${T}: the bar sits at the top (under the test banner on the test version), full width`);
    ok(await p.locator('#topQuickBar button:visible').evaluateAll(b => b.map(x => x.getAttribute('aria-label')).join()) === 'Undo,Redo,Packing,Notes,Settings and backups,Help', `${T}: Undo, Redo, Packing, Notes, Settings, Help`);
    ok(await p.evaluate(() => { const [top, bar] = ['#topActions', '#topQuickBar'].map(s => document.querySelector(s + ' .app-version')), a = top.getBoundingClientRect(), b = bar.getBoundingClientRect(), h = document.querySelector('#topQuickBar [data-quick=help]').getBoundingClientRect(); return bar.textContent === APP_VERSION && a.right === b.right && b.left >= h.right && Math.abs(b.top + b.bottom - h.top - h.bottom) < 2; }), `${T}: the version number at its right, where it is at the top of the page (S231)`);
    ok(await p.locator('#topQuickBar [data-quick=undo]').isEnabled() === await p.locator('#undo').isEnabled(), `${T}: Undo muted like the real one`);
    const c = await p.evaluate(() => undoStack.length); await p.click('#topQuickBar [data-quick=undo]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => undoStack.length) === c - 1 && await p.locator('#topQuickBar [data-quick=redo]').isEnabled(), `${T}: Undo works from the bar and Redo wakes up`);
    await to(900); ok(!(await shown()), `${T}: scrolling down hides it`);
    await to(700); await p.click('#topQuickBar [data-quick=settings]'); await p.waitForTimeout(200);
    ok(await p.isVisible('#settingsPanel') && await p.evaluate(() => scrollY) === 0 && !(await shown()), `${T}: Settings opens at the top and the bar goes away`);
    await p.click('#settingsDone'); await wait(100); await to(900); await to(700);
    await p.locator('[data-action=tl-open], .tl-row button, .task-name').first().waitFor({ timeout: 2000 }).catch(() => {});
    await p.click('#quickAdd'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => { const b = document.querySelector('#topQuickBar').getBoundingClientRect(), e = document.elementFromPoint(20, b.top + 20); return !e.closest('#topQuickBar'); }), `${T}: a window covers the bar`);
    await p.goBack(); await wait(100); await to(0); ok(!(await shown()), `${T}: at the top the bar is gone`);

    // Clearing a last done date and deleting a trip note offer Undo
    await p.evaluate(() => { commitChange('x', d => { d.tasks[0].lastDone = '2026-12-10'; d.tasks[0].parts = []; }); openLastDoneDialog(appData.tasks[0]); });
    await p.click('.form-dialog [aria-label="Clear the date"]'); await wait(50); await p.waitForTimeout(80); await wait(10);
    ok(await p.evaluate(() => appData.tasks[0].lastDone) === null && await p.textContent('.undo-toast span') === 'Last done date cleared', `${T}: clearing a last done date offers Undo`);
    await p.click('.undo-toast .toast-undo'); ok(await p.evaluate(() => appData.tasks[0].lastDone) === '2026-12-10', `${T}: Undo brings the date back`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
