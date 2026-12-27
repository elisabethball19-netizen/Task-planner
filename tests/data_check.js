/* Logic checks for the data layer (O2): saves, Undo/Redo, failed saves, unreadable data,
   backup save and restore, settings panel and Back. Run from the repo root: node tests/data_check.js */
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
const tmp = fs.mkdtempSync('/tmp/tp-backup-');
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
const addGroup = (p, name, id) => p.evaluate(([name, id]) => commitChange('Add group', d => { d.groups.push(touch({ id: id || newId(), name })); }), [name, id]);
const groups = p => p.evaluate(() => appData.groups.map(g => g.name));
const stored = (p, key = 'data') => p.evaluate(k => localStorage.getItem(STORAGE_PREFIX + k), key);
const dismiss = async p => { const b = p.locator('.app-message button'); if (await b.count()) await b.click(); };

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, acceptDownloads: true }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(`${base}/${page}`);
    // Fresh start
    ok(await stored(p) === null, `${T}: nothing saved before the first change`);
    ok(await p.isDisabled('#undo') && await p.isDisabled('#redo'), `${T}: Undo and Redo muted when empty`);
    // Save, reload, stable ids and change times
    ok(await addGroup(p, 'Kitchen', 'g1'), `${T}: change saves`);
    ok(await p.evaluate(() => appData.groups[0].id === 'g1' && appData.groups[0].changedAt > 0 && appData.changedAt > 0), `${T}: record keeps its id and gets change times`);
    await p.reload();
    ok(JSON.stringify(await groups(p)) === '["Kitchen"]', `${T}: change survives reload`);
    // Undo history is per session (like Meal Rotation); after reload Undo is muted
    ok(await p.isDisabled('#undo'), `${T}: Undo muted after reload`);
    await addGroup(p, 'Bathrooms'); await addGroup(p, 'Outdoors');
    ok(!(await p.isDisabled('#undo')), `${T}: Undo usable after a change`);
    await p.click('#undo');
    ok(JSON.stringify(await groups(p)) === '["Kitchen","Bathrooms"]', `${T}: Undo button removes the last change`);
    ok(JSON.parse(await stored(p)).groups.length === 2, `${T}: Undo is saved`);
    ok(!(await p.isDisabled('#redo')), `${T}: Redo usable after Undo`);
    await p.click('#redo');
    ok(JSON.stringify(await groups(p)) === '["Kitchen","Bathrooms","Outdoors"]', `${T}: Redo puts it back`);
    await p.click('#undo'); await addGroup(p, 'Laundry');
    ok(await p.isDisabled('#redo'), `${T}: a new change clears Redo`);
    await p.click('#undo'); await p.click('#undo');
    ok(JSON.stringify(await groups(p)) === '["Kitchen"]', `${T}: Undo walks back to where this session started`);
    ok(await p.isDisabled('#undo'), `${T}: Undo muted at the start`);
    await p.click('#redo');
    ok(JSON.stringify(await groups(p)) === '["Kitchen","Bathrooms"]', `${T}: Redo walks forward`);
    // Undo limit
    await p.evaluate(() => { for (let i = 0; i < 60; i++) commitChange('n', d => { d.settings.n = i; }); });
    ok(await p.evaluate(() => undoStack.length) === 50, `${T}: Undo keeps the last 50 changes`);
    await p.reload();
    // A change that throws, or breaks the rules, changes nothing
    const before = await stored(p);
    ok(!(await p.evaluate(() => commitChange('bad', () => { throw Error('Nope'); }))), `${T}: a failing change is refused`);
    await dismiss(p);
    ok(!(await p.evaluate(() => commitChange('dup', d => { d.groups.push(touch({ id: d.groups[0].id, name: 'Copy' })); }))), `${T}: duplicate id refused`);
    await dismiss(p);
    ok(!(await p.evaluate(() => commitChange('noid', d => { d.tasks.push({ name: 'x' }); }))), `${T}: record without id refused`);
    await dismiss(p);
    ok(await stored(p) === before && JSON.stringify(await groups(p)) === '["Kitchen","Bathrooms"]', `${T}: refused changes left data as it was`);
    // The phone refuses the save (storage full)
    await p.evaluate(() => { window._realSet = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
    ok(!(await addGroup(p, 'Garage')), `${T}: save refused by the phone returns false`);
    ok(await p.locator('.app-message').textContent() === 'Your phone could not save that change. Nothing was changed.OK', `${T}: says the change was not saved`);
    await p.screenshot({ path: `${shots}/${T}-save-failed-360.png` });
    await dismiss(p);
    ok(JSON.stringify(await groups(p)) === '["Kitchen","Bathrooms"]', `${T}: screen data unchanged after failed save`);
    ok(await p.evaluate(() => undoStack.length) === 0, `${T}: failed save adds no Undo step`);
    await p.evaluate(() => { Storage.prototype.setItem = window._realSet; });
    ok(await stored(p) === before, `${T}: saved data unchanged after failed save`);
    // Undo when the save is refused keeps the current state
    await addGroup(p, 'Garage');
    await p.evaluate(() => { window._realSet = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
    await p.click('#undo'); await dismiss(p);
    ok(JSON.stringify(await groups(p)) === '["Kitchen","Bathrooms","Garage"]' && await p.evaluate(() => undoStack.length) === 1, `${T}: refused Undo keeps data and the Undo step`);
    await p.evaluate(() => { Storage.prototype.setItem = window._realSet; });
    await p.click('#undo');
    // Long and unusual text round trip
    const long = 'Wipe down the very tall bookshelf in the homeschool room, every shelf, including the top one 🧹 “quotes” & <tags> '.repeat(10);
    await addGroup(p, long); await p.reload();
    ok((await groups(p))[2] === long, `${T}: long text with emoji and symbols saves exactly`);

    // Backup save
    const [download] = await Promise.all([p.waitForEvent('download'), (async () => { await p.click('#settings'); await p.click('summary:has-text("Backups")'); await p.screenshot({ path: `${shots}/${T}-settings-backups-360.png` }); await p.click('#saveBackup'); })()]);
    const name = download.suggestedFilename();
    ok(/^task-planner-backup \d{4}-\d\d-\d\d \d{1,2}-\d\d(am|pm)( test)?\.json$/.test(name) && (page === 'test.html') === name.includes(' test'), `${T}: backup file name ${name}`);
    const file = path.join(tmp, T + '.json'); await download.saveAs(file);
    const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
    ok(backup.app === 'task-planner' && backup.version === 1 && JSON.stringify(backup.data) === JSON.stringify(await p.evaluate(() => appData)), `${T}: backup holds exactly the saved data`);

    // Restore: change the data, then restore the backup through the file picker
    await p.evaluate(() => commitChange('clear', d => { d.groups = []; d.settings.after = true; }));
    const restore = async (contents) => {
      const f = path.join(tmp, 'in.json'); fs.writeFileSync(f, contents);
      const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#restoreBackup')]);
      await chooser.setFiles(f); await p.waitForTimeout(300);
    };
    await restore(fs.readFileSync(file, 'utf8'));
    ok(JSON.stringify(await groups(p)) === JSON.stringify(backup.data.groups.map(g => g.name)), `${T}: restore brings the backup back`);
    ok(await p.locator('.undo-toast').isVisible(), `${T}: restore shows an Undo toast`);
    await p.screenshot({ path: `${shots}/${T}-restored-toast-360.png` });
    ok(JSON.parse(await stored(p, 'beforeLastRestore')).settings.after === true, `${T}: data before the restore is kept as a safety copy`);
    await p.click('.undo-toast .toast-undo');
    ok((await groups(p)).length === 0 && await p.evaluate(() => appData.settings.after === true), `${T}: Undo on the toast reverses the restore`);
    await p.click('#redo');
    await p.reload();
    ok(JSON.stringify(await groups(p)) === JSON.stringify(backup.data.groups.map(g => g.name)), `${T}: restored data survives reload`);
    const now = await stored(p);
    await p.click('#settings'); await p.click('summary:has-text("Backups")');
    for (const [label, text, msg] of [
      ['Meal Rotation backup', JSON.stringify({ version: 2, cats: ['Pasta'], meals: [] }), 'This is a Smorgas Board backup. Restore it in Smorgas Board.'],
      ['not JSON', 'hello', 'This file is not a Smorgas Chored backup.'],
      ['other JSON', JSON.stringify({ hello: 1 }), 'This file is not a Smorgas Chored backup.'],
      ['newer version', JSON.stringify({ app: 'task-planner', version: 99, data: { version: 99, groups: [], tasks: [], supplies: [], settings: {} } }), 'This backup comes from a newer version of Smorgas Chored. Update the app first.'],
      ['broken records', JSON.stringify({ app: 'task-planner', version: 1, data: { version: 1, groups: [{ name: 'x' }], tasks: [], supplies: [], settings: {} } }), 'A record in groups has no id.']]) {
      await restore(text);
      const shown = (await p.locator('.app-message-text').textContent().catch(() => '')) || '';
      ok(shown === msg, `${T}: ${label} refused: "${shown}"`);
      if (label === 'Meal Rotation backup') await p.screenshot({ path: `${shots}/${T}-meal-backup-refused-360.png` });
      await dismiss(p);
      ok(await stored(p) === now, `${T}: ${label} left data unchanged`);
    }
    // An older backup missing newer lists still restores
    await restore(JSON.stringify({ app: 'task-planner', version: 1, data: { version: 1, groups: [{ id: 'old', name: 'Old', changedAt: 1 }], tasks: [], settings: {} } }));
    ok(JSON.stringify(await groups(p)) === '["Old"]' && await p.evaluate(() => Array.isArray(appData.supplies)), `${T}: backup missing a list fills it in`);
    await p.click('.undo-toast .toast-undo');

    // Unreadable saved data is kept, never deleted
    await p.evaluate(() => localStorage.setItem(STORAGE_PREFIX + 'data', '{broken'));
    await p.reload();
    ok(((await p.locator('.app-message-text').textContent()) || '').startsWith('Your saved tasks could not be read'), `${T}: unreadable data gives a calm message`);
    await p.screenshot({ path: `${shots}/${T}-unreadable-360.png` });
    await dismiss(p);
    ok(await stored(p, 'unreadableData') === '{broken', `${T}: unreadable data kept in a safe copy`);
    await addGroup(p, 'Fresh start');
    await p.evaluate(() => localStorage.setItem(STORAGE_PREFIX + 'data', '{broken again'));
    await p.reload(); await dismiss(p);
    ok(await stored(p, 'unreadableData') === '{broken', `${T}: an earlier safe copy is never overwritten`);
    ok(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith(STORAGE_PREFIX + 'unreadableData-') && localStorage.getItem(k) === '{broken again')), `${T}: a second unreadable copy is kept too`);
    await p.evaluate(() => localStorage.setItem(STORAGE_PREFIX + 'data', JSON.stringify({ version: 7, groups: [], tasks: [], supplies: [], settings: {}, changedAt: 1 })));
    await p.reload(); await dismiss(p); await addGroup(p, 'After newer');
    ok(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith(STORAGE_PREFIX + 'unreadableData') && localStorage.getItem(k).includes('"version":7'))), `${T}: data from a newer version is kept after the next save`);

    // Settings panel and Back
    await p.goto(`${base}/${page}`); await dismiss(p);
    await p.click('#settings');
    ok(await p.isVisible('#settingsPanel') && await p.getAttribute('#settings', 'aria-expanded') === 'true', `${T}: gear opens settings`);
    ok(await p.evaluate(() => getComputedStyle(document.getElementById('settings')).color) === 'rgb(50, 116, 83)', `${T}: gear turns green while open`);
    await p.screenshot({ path: `${shots}/${T}-settings-360.png` });
    await p.goBack(); ok(!(await p.isVisible('#settingsPanel')), `${T}: Back closes settings`);
    ok(await p.textContent('h2') === 'Today', `${T}: Back from settings stays on Today`);
    await p.click('#settings'); await p.click('#settingsCancel'); await p.waitForTimeout(100);
    ok(!(await p.isVisible('#settingsPanel')), `${T}: X closes settings`);
    await p.click('#settings'); await p.click('#settingsDone'); await p.waitForTimeout(100);
    ok(!(await p.isVisible('#settingsPanel')), `${T}: check closes settings`);
    await p.click('#settings'); await p.click('#settings'); await p.waitForTimeout(100);
    ok(!(await p.isVisible('#settingsPanel')), `${T}: gear again closes settings`);
    await p.click('#settings'); await p.click('#bottomNav [data-view=tasks]');
    ok(!(await p.isVisible('#settingsPanel')) && await p.textContent('h2') === 'Tasks', `${T}: nav closes settings and moves`);
    await p.goBack(); ok(!(await p.isVisible('#settingsPanel')) && await p.textContent('h2') === 'Today', `${T}: Back after that goes to Today, settings stays closed`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  // The two versions never share data
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await p.goto(`${base}/index.html`); await addGroup(p, 'Real only');
  await p.goto(`${base}/test.html`); ok(!(await groups(p)).includes('Real only'), 'test version does not see real data');
  await addGroup(p, 'Test only');
  await p.goto(`${base}/index.html`); ok(!(await groups(p)).includes('Test only') && (await groups(p)).includes('Real only'), 'real version does not see test data');
  // The shared hand-off keys are the only exceptions (O20 added the calendar for Meal Rotation).
  const shared = ['sharedHandoffV1:taskCalendar', 'mealRotationTestSandboxV1:sharedHandoffV1:taskCalendar', 'sharedHandoffV1:mealTodoTicks', 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodoTicks'];
  ok(await p.evaluate(shared => Object.keys(localStorage).every(k => k.startsWith('taskPlanner:') || k.startsWith('taskPlannerTest:') || shared.includes(k)), shared), 'every saved key has the app prefix (or is a shared hand-off key)');
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
