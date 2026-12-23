/* Logic checks for S1: Restock list (common supplies, add, edit, duplicate names, delete, Running low, ticking bought,
   Undo, order, reload, backup round trip, Back, long names, 360px width). Both app files.
   Run from the repo root: node tests/restock_check.js */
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
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(`${base}/${page}`);
    const top = () => p.locator('.form-dialog').last();
    const toast = async () => (await p.locator('.undo-toast, .toast').last().textContent().catch(() => '')) || '';
    const undo = async () => { await p.click('#topActions [aria-label=Undo]'); await p.waitForTimeout(50); };
    const stored = () => p.evaluate(() => JSON.parse(JSON.stringify(appData.supplies)));
    const toBuy = () => p.locator('.restock-item .restock-name').allTextContents();
    await p.click('#bottomNav [data-view=restock]');
    ok(await p.textContent('h2') === 'Restock List' && await p.isVisible('[data-action=starter-supplies]'), `${T}: empty Restock shows Add common supplies and Add my own`);
    await p.screenshot({ path: `${shots}/${T}-s1-empty-360.png` });
    await p.click('[data-action=starter-supplies]');
    ok((await stored()).length === 13 && await p.locator('.supply-item').count() === 13 && (await p.textContent('.restock-empty')).includes('Nothing to buy'), `${T}: 13 common supplies added, nothing to buy yet`);
    await undo(); ok((await stored()).length === 0, `${T}: Undo removes the common supplies`);
    await p.click('#topActions [aria-label=Redo]'); await p.waitForTimeout(50);
    ok((await stored()).length === 13, `${T}: Redo brings them back`);
    const names = await p.locator('.supply-name').allTextContents();
    ok(JSON.stringify(names) === JSON.stringify([...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))), `${T}: All supplies in A to Z order`);
    // Add, duplicate, empty, long name
    await p.click('[data-action=add-supply]');
    ok(await p.evaluate(() => document.activeElement?.dataset?.field !== 'name'), `${T}: New supply opens with nothing focused`);
    await top().locator('[aria-label=Save]').click();
    ok(await p.locator('.form-dialog').count() === 1 && (await top().textContent()).includes('Give the supply a name'), `${T}: empty name is refused`);
    await top().locator('[data-field=name]').fill('dish SOAP'); await top().locator('[aria-label=Save]').click();
    ok(await p.locator('.form-dialog').count() === 1 && (await top().textContent()).includes('Dish soap is already'), `${T}: duplicate name (any case) is refused`);
    const long = 'Unscented extra-gentle laundry detergent for the sensitive-skin wash, the big blue jug';
    await top().locator('[data-field=name]').fill(long); await top().locator('[aria-label=Save]').click();
    ok(await p.locator('.form-dialog').count() === 0 && (await stored()).some(s => s.name === long && s.id && s.changedAt), `${T}: new supply saved with id and changed time`);
    // Back cancels
    await p.click('[data-action=add-supply]'); await top().locator('[data-field=name]').fill('Never saved');
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && !(await stored()).some(s => s.name === 'Never saved') && await p.textContent('h2') === 'Restock List', `${T}: Back closes the dialog without saving, stays on Restock`);
    // Running low, order
    const press = async n => { await p.locator('.supply-item', { hasText: n }).locator('.preference-switch').click(); await p.waitForTimeout(20); };
    await press('Trash bags'); await press(long); await press('Sponges');
    ok(JSON.stringify(await toBuy()) === JSON.stringify(['Trash bags', long, 'Sponges']), `${T}: Running low puts items on To buy, first marked first`);
    ok(await p.locator('.supply-item', { hasText: 'Sponges' }).locator('.preference-switch').isChecked() && !(await p.locator('.supply-item', { hasText: 'Dish soap' }).locator('.preference-switch').isChecked()), `${T}: the switch shows on for listed supplies, off for the rest`);
    ok(await p.locator('.supply-item button:not(.supply-name)').count() === 0, `${T}: no Running low buttons left`);
    const sw = await p.locator('.supply-item').first().locator('.preference-switch').boundingBox(), nm = await p.locator('.supply-item').first().locator('.supply-name').boundingBox();
    ok(sw.x < nm.x, `${T}: switch sits left of the name`);
    await press('Sponges'); ok(!(await toBuy()).includes('Sponges'), `${T}: switching off takes it off the list`);
    await undo(); ok((await toBuy()).includes('Sponges'), `${T}: Undo puts it back`);
    await p.screenshot({ path: `${shots}/${T}-s1-list-360.png`, fullPage: true });
    // Tick bought (tap the name, the whole row ticks)
    await p.locator('.restock-item', { hasText: 'Trash bags' }).locator('.restock-name').click(); await p.waitForTimeout(50);
    const bags = p.locator('.restock-item', { hasText: 'Trash bags' });
    ok((await toBuy())[0] === 'Trash bags' && await bags.locator('input').isChecked() && await bags.locator('.restock-name').evaluate(e => getComputedStyle(e).textDecorationLine === 'line-through' && getComputedStyle(e).color === 'rgb(154, 163, 160)'), `${T}: a ticked row stays in its place, muted and crossed out`);
    await p.screenshot({ path: `${shots}/${T}-s62-ticked-360.png` });
    ok((await stored()).find(s => s.name === 'Trash bags').low === false && (await stored()).some(s => s.name === 'Trash bags'), `${T}: bought supply stays on All supplies`);
    await p.reload(); await p.click('#bottomNav [data-view=restock]'); ok(await bags.locator('input').isChecked(), `${T}: still ticked after closing the app`);
    await bags.locator('.restock-name').click(); ok(!(await bags.locator('input').isChecked()) && (await stored()).find(s => s.name === 'Trash bags').low, `${T}: a second tap unticks it`);
    await bags.locator('.restock-name').click(); await undo(); ok((await toBuy())[0] === 'Trash bags' && !(await bags.locator('input').isChecked()), `${T}: Undo unticks it too`);
    await bags.locator('.restock-name').click();
    ok(await p.evaluate(() => { const at = d => toBuyList(appData, d).filter(s => s.name === 'Trash bags').length, first = firstWeekday(appData), start = weekStartOf(localDateString(), first); return at(addDays(start, 6)) === 1 && at(addDays(start, 7)) === 0 && toBuyList(appData, addDays(start, 7)).length === 2; }), `${T}: it leaves when the new week starts; what is still to buy stays`);
    const bagSwitch = p.locator('.supply-item', { hasText: 'Trash bags' }).locator('.preference-switch');
    ok(await bagSwitch.isChecked(), `${T}: the switch stays on while the ticked row is on the list`);
    await press('Trash bags'); ok(!(await toBuy()).includes('Trash bags') && !(await bagSwitch.isChecked()), `${T}: switching off takes the ticked row off the list`);
    await undo(); ok((await toBuy())[0] === 'Trash bags' && await bags.locator('input').isChecked() && await bagSwitch.isChecked(), `${T}: Undo puts it back, still ticked`);
    await press('Trash bags'); await press('Trash bags'); ok((await toBuy()).at(-1) === 'Trash bags' && !(await bags.locator('input').isChecked()), `${T}: running low again: unticked`);
    await undo(); await undo(); await undo(); ok((await toBuy())[0] === 'Trash bags' && !(await bags.locator('input').isChecked()), `${T}: back to three to buy`);
    // All bought
    ok(await p.isVisible('[data-action=all-bought]'), `${T}: All bought shows when there is something to buy`);
    await p.screenshot({ path: `${shots}/${T}-s1-switch-360.png` });
    await p.click('[data-action=all-bought]'); await p.waitForTimeout(50);
    ok((await toBuy()).length === 0 && (await stored()).every(s => !s.low) && (await toast()).includes('3 items bought'), `${T}: All bought clears the list in one tap with an Undo toast`);
    ok(await p.locator('[data-action=all-bought]').count() === 0 && await p.locator('#view .preference-switch:checked').count() === 0, `${T}: All bought hides and every switch is off`);
    await undo(); ok((await toBuy()).length === 3 && (await toBuy())[0] === 'Trash bags', `${T}: one Undo brings the whole list back in order`);
    // Keyboard: dialog fits the visible area
    await p.click('[data-action=add-supply]');
    await p.evaluate(() => { Object.defineProperty(visualViewport, 'height', { value: 400, configurable: true }); visualViewport.dispatchEvent(new Event('resize')); });
    const box = await top().locator('.form-dialog-panel').boundingBox(), save = await top().locator('.form-dialog-actions [aria-label=Save]').boundingBox(); // v85: a small window shows whole, with its own Save (no slim bar)
    ok(box.y >= 0 && box.y + box.height <= 400 && save.y + save.height <= 400 && await p.locator('.keyboard-bar').isHidden(), `${T}: with the keyboard up the whole dialog and its own Save stay above it (${Math.round(box.y + box.height)})`);
    await p.evaluate(() => { delete visualViewport.height; Object.defineProperty(visualViewport, 'height', { get: () => innerHeight, configurable: true }); visualViewport.dispatchEvent(new Event('resize')); });
    ok(await top().evaluate(el => el.style.height === '') && await p.locator('.keyboard-bar').isHidden() && await top().locator('.form-dialog-actions [aria-label=Save]').isVisible(), `${T}: dialog returns to full screen with its own check row when the keyboard closes`);
    await p.goBack(); await p.waitForTimeout(80);
    // Edit rename and delete
    await p.locator('.supply-item', { hasText: 'Batteries' }).locator('.supply-name').click();
    ok(await top().locator('[data-field=name]').inputValue() === 'Batteries', `${T}: tapping a name opens Edit supply`);
    await top().locator('[data-field=name]').fill('AA batteries'); await top().locator('[aria-label=Save]').click();
    const renamed = (await stored()).find(s => s.name === 'AA batteries');
    ok(!!renamed && !(await stored()).some(s => s.name === 'Batteries'), `${T}: rename keeps the same supply`);
    await p.locator('.supply-item', { hasText: 'AA batteries' }).locator('.supply-name').click();
    await top().locator('[aria-label="Delete supply"]').click(); await p.waitForTimeout(50);
    ok(!(await stored()).some(s => s.id === renamed.id) && (await toast()).includes('deleted'), `${T}: Delete supply removes it with an Undo toast`);
    await undo(); ok((await stored()).some(s => s.id === renamed.id), `${T}: Undo brings the deleted supply back with its id`);
    // Reload, backup round trip
    const before = await stored();
    await p.reload(); await p.click('#bottomNav [data-view=restock]').catch(() => {});
    ok(JSON.stringify(await stored()) === JSON.stringify(before) && (await toBuy()).length === 3, `${T}: supplies and the list survive a reload`);
    const back = await p.evaluate(() => JSON.stringify(readBackupText(JSON.stringify(makeBackup())).supplies));
    ok(back === JSON.stringify(before), `${T}: backup round trip keeps the supplies exactly`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: no sideways scroll at 360px with a long name`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
