/* Checks for S347 the Notes page (js/notes.js): the notebook at the top, adding, reading, Add a line, pinning, editing, deleting,
   search inside notes, holding, Back, Undo, backups, older data, a failed save, long notes. Both app files. Run: node tests/notes_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    await p.goto(`${base}/${page}`); await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.tasks.push(makeTask({ id: 'a', name: 'Windowsills', kind: 'turn', every: 1, unit: 'week', minutes: 10 })); }); undoStack = []; noteBackup({ asked: localDateString() }); renderView(); });
    const wait = (n = 150) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), dialogs = () => p.locator('.form-dialog').count(), view = () => p.evaluate(() => currentView);
    const rows = () => p.locator('.note-row strong').allTextContents(), notes = () => p.evaluate(() => sortedNotes(appData).map(n => [n.title, n.text, !!n.pinned]));
    const shot = n => p.screenshot({ path: `${shots}/${T}-notes-${n}.png` }), save = () => top().locator('[data-dialog-act=save]').tap();
    const write = async (title, text) => { await p.locator('#quickAdd').tap(); await wait(80); if (title) await top().locator('[data-field=title]').fill(title); if (text) await top().locator('[data-field=text]').fill(text); await save(); await wait(); };
    // ---- opening and leaving
    await p.click('#bottomNav [data-view=restock]'); await p.locator('#notes').tap(); await wait();
    ok(await view() === 'notes' && await p.locator('.view-page-title').textContent() === 'Notes' && await p.locator('#notes.active[aria-current=page]').count() === 1 && await p.locator('#bottomNav .current-view').count() === 0, `${T}: the notebook opens Notes and is lit, nothing below is`);
    ok(await p.locator('#bottomNav button').count() === 4 && await p.locator('.notes-page input').count() === 0 && /No notes yet/.test(await p.locator('.empty-note').textContent()), `${T}: empty page: says how to add one, no search`); await shot('empty');
    await p.locator('#notes').tap(); await wait(); ok(await view() === 'restock' && await p.locator('#notes.active').count() === 0, `${T}: a second tap goes back to the page before`);
    await p.locator('#notes').tap(); await wait(); await p.goBack(); await wait(); ok(await view() === 'restock', `${T}: Back does too`);
    ok(await p.locator('#quickAdd').getAttribute('aria-label') === 'Quick add a task', `${T}: + is Quick add elsewhere`);
    // ---- adding
    await p.locator('#notes').tap(); await wait(); await p.locator('#quickAdd').tap(); await wait(80); await save(); await wait(60);
    ok(await dialogs() === 1 && await p.locator('.form-dialog-error').textContent() === 'Type a title or a note.', `${T}: nothing typed: it says so and stays`); await p.goBack(); await wait(); ok(await dialogs() === 0 && !(await notes()).length, `${T}: Back out saves nothing`);
    await write('What guests can’t eat', 'Priya: no gluten, no shellfish\nMarcus: vegetarian'); ok((await rows()).join() === 'What guests can’t eat' && await p.locator('.note-row small').textContent() === 'Priya: no gluten, no shellfish' && await p.locator('.note-row.locate-flash').count() === 1, `${T}: a note shows with its first line and lights up`);
    await write('', 'Furnace filter 16 x 25 x 1\nArrow points to the furnace'); ok((await rows())[0] === 'Furnace filter 16 x 25 x 1' && await p.locator('.note-row small').first().textContent() === 'Arrow points to the furnace', `${T}: no title: its first line is the name, newest first`);
    await write('Only a title', ''); ok(await p.locator('.note-row').first().locator('small').count() === 0, `${T}: a title alone has no second line`);
    await write('Restaurants <b>we</b> & liked', 'Corner Oven has gluten free pizza, see https://example.com/a?b=1&c=2.'); ok((await rows())[0] === 'Restaurants <b>we</b> & liked', `${T}: < and & show as typed`);
    // ---- search
    const find = async q => { await p.locator('.notes-page input').fill(q); await wait(40); return (await rows()).join('|'); };
    ok(await find('GLUTEN') === 'Restaurants <b>we</b> & liked|What guests can’t eat' && (await p.locator('.note-row mark').allTextContents()).join() === 'gluten,gluten', `${T}: search looks inside, any case, and marks the word`); await shot('search');
    ok(await find("can't") === 'What guests can’t eat' && await find('marcus guests') === 'What guests can’t eat' && await p.locator('.note-row small').textContent() === 'Marcus: vegetarian', `${T}: a straight or curly apostrophe, words in any order; it shows the line that matches`);
    ok(await find('zebra') === '' && await p.locator('.empty-note').textContent() === 'No notes match.', `${T}: nothing found says so`);
    await p.locator('.search-clear').tap(); await wait(60); ok((await rows()).length === 4, `${T}: X clears the search`);
    await find('gluten'); await p.locator('.note-row').last().tap(); await wait(); await p.goBack(); await wait(); ok((await rows()).length === 2, `${T}: a search stays while a note is read`);
    await write('Made while searching', 'x'); ok((await rows())[0] === 'Made while searching' && await p.locator('.notes-page input').inputValue() === '', `${T}: a new note clears the search, so it shows`);
    await p.evaluate(() => undoChange()); await wait(60); await find('gluten'); await p.locator('#notes').tap(); await wait(); await p.locator('#notes').tap(); await wait(); ok((await rows()).length === 4, `${T}: opened again, the search is empty`);
    // ---- reading, adding a line
    const openRow = async name => { await p.locator('.note-row', { hasText: name }).first().tap(); await wait(250); };
    await openRow('Restaurants'); ok(await top().locator('a').getAttribute('href') === 'https://example.com/a?b=1&c=2' && await p.locator('.sheet-header .form-dialog-title').textContent() === 'Restaurants <b>we</b> & liked', `${T}: a web address is a link, without the full stop`); await p.goBack(); await wait();
    await openRow('What guests'); const depth = await p.evaluate(() => undoStack.length), line = top().locator('[data-field=line]');
    ok(await top().locator('.note-add button').isHidden(), `${T}: no check until something is typed`); await line.press('Enter'); await wait(40);
    await line.fill('  Jo: lactose '); await top().locator('.note-add button').tap(); await wait(60); await line.fill('Leo: walnuts'); await line.press('Enter'); await wait(60);
    ok((await notes()).find(n => n[0].startsWith('What'))[1] === 'Priya: no gluten, no shellfish\nMarcus: vegetarian\nJo: lactose\nLeo: walnuts' && (await top().locator('.note-text').textContent()).endsWith('Leo: walnuts') && await line.inputValue() === '' && await line.evaluate(e => e === document.activeElement) && await p.evaluate(() => undoStack.length) === depth + 2, `${T}: Add a line with the check or Enter, shown at once, keyboard stays, one Undo each`); await shot('open');
    // ---- closing it: no X (S359), a line typed but not added asks first
    const gone = async (how, msg) => { await how(); await wait(250); ok(await dialogs() === 0 && await view() === 'notes', `${T}: ${msg} closes a note`); await openRow('What guests'); };
    const outside = () => p.touchscreen.tap(180, 30), swipe = async (dy = 160) => { const h = await top().locator('.sheet-handle').boundingBox(), x = h.x + h.width / 2, y = h.y + 2, t = await ctx.newCDPSession(p), send = (type, q) => t.send('Input.dispatchTouchEvent', { type, touchPoints: q == null ? [] : [{ x, y: q }] }); await send('touchStart', y); for (let i = 1; i <= 8; i++) { await send('touchMove', y + dy * i / 8); await wait(30); } await send('touchEnd'); };
    const back1 = () => p.goBack(), key = async () => { await top().locator('[aria-label="Edit note"]').focus(); await p.keyboard.press('Tab'); ok(await p.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return e.getAttribute('aria-label') === 'Close note' && r.width === 44; }), `${T}: Tab gets to Close note, and it shows`); await p.keyboard.press('Enter'); };
    ok(await top().locator('[aria-label="Close note"]').evaluate(e => { const r = e.getBoundingClientRect(); return r.width <= 1 && r.height <= 1; }) && await p.evaluate(() => { const e = document.querySelector('.sheet-header [aria-label="Edit note"]').getBoundingClientRect(); return Math.abs(innerWidth - e.right - 14) < 8; }), `${T}: no X in sight, the pencil is at the right end`);
    await gone(outside, 'a tap outside'); await gone(swipe, 'a swipe down'); await gone(back1, 'Back'); await gone(key, 'the keyboard');
    await swipe(30); await wait(); ok(await dialogs() === 1 && await p.evaluate(() => !document.querySelector('.form-dialog-panel').style.transform), `${T}: a small pull springs back`);
    const pick = async t => { await top().locator('.sheet-choice', { hasText: t }).first().tap(); await wait(250); }, steps = () => p.evaluate(() => undoStack.length), base0 = await steps();
    for (const [how, msg] of [[outside, 'a tap outside'], [swipe, 'a swipe down'], [back1, 'Back']]) {
      await line.fill('Half a line'); await how(); await wait(250); ok(await dialogs() === 2 && await p.locator('.form-dialog-title').last().textContent() === 'Save your changes?' && await p.evaluate(() => !document.querySelector('.form-dialog-panel').style.transform), `${T}: a line not added yet: ${msg} asks`);
      if (how === outside) await shot('ask');
      await pick('Keep editing'); ok(await dialogs() === 1 && await line.inputValue() === 'Half a line', `${T}: Keep editing keeps it`);
    }
    await outside(); await wait(250); await pick('Don’t save'); ok(await dialogs() === 0 && await steps() === base0, `${T}: Don’t save drops it`);
    await openRow('What guests'); await line.fill('Half a line'); await swipe(); await wait(250); await p.locator('.form-dialog').last().locator('.sheet-choice').first().tap(); await wait(250);
    ok(await dialogs() === 0 && (await notes())[0][1].endsWith('Leo: walnuts\nHalf a line') && await steps() === base0 + 1 && await view() === 'notes', `${T}: Save adds the line and closes`); await p.evaluate(() => undoChange()); await openRow('What guests');
    await line.fill('   '); await p.goBack(); await wait(); ok((await rows())[0] === 'What guests can’t eat' && await dialogs() === 0, `${T}: the note written in last comes first`);
    await p.evaluate(() => undoChange()); await wait(60); ok(!(await notes())[0][1].includes('Leo') , `${T}: Undo takes the last line off`); await p.evaluate(() => redoChange());
    // ---- pin
    await openRow('Only a title'); await top().locator('[aria-label="Pin note"]').tap(); await wait(60); ok(await top().locator('[aria-pressed=true][aria-label="Unpin note"]').count() === 1, `${T}: pinned shows on the button`); await p.goBack(); await wait();
    ok((await rows())[0] === 'Only a title' && await p.locator('.note-pin').count() === 1, `${T}: a pinned note is first`); await shot('list');
    await openRow('Only a title'); await top().locator('[aria-label="Unpin note"]').tap(); await wait(60); await p.goBack(); await wait(); ok((await rows()).indexOf('Only a title') === 2, `${T}: unpinned it goes back to its place (${await rows()})`);
    // ---- edit, over the open note
    await openRow('Only a title'); await top().locator('[aria-label="Edit note"]').tap(); await wait(80); const was = await p.evaluate(() => undoStack.length); await save(); await wait(); ok(await p.evaluate(() => undoStack.length) === was && await dialogs() === 0 && await view() === 'notes', `${T}: saved unchanged adds no Undo step; back at the list`);
    await openRow('Only a title'); await top().locator('[aria-label="Edit note"]').tap(); await wait(80); await top().locator('[data-field=title]').fill('A new title'); await top().locator('[data-field=text]').fill('Line'); await shot('edit'); await save(); await wait(); ok(await dialogs() === 0 && await view() === 'notes' && (await notes())[0][0] === 'A new title', `${T}: the check saves and closes the note too`); await openRow('A new title'); ok(await dialogs() === 1 && await p.locator('.sheet-header .form-dialog-title').textContent() === 'A new title' && await top().locator('.note-text').textContent() === 'Line', `${T}: the open note shows the change`);
    await top().locator('[aria-label="Edit note"]').tap(); await wait(80); await top().locator('[data-field=title]').fill('zzz'); await p.goBack(); await wait(); ok(await dialogs() === 1 && (await notes())[0][0] === 'A new title', `${T}: Back from the editor changes nothing, back at the note`);
    // ---- a line typed in the note under it; the check above the keyboard (S363)
    await line.fill('Waiting'); await top().locator('[aria-label="Edit note"]').tap(); await wait(80); await top().locator('[data-field=text]').fill('Line 2'); await save(); await wait(); ok(await dialogs() === 1 && await line.inputValue() === 'Waiting' && await top().locator('.note-text').textContent() === 'Line 2', `${T}: a line not added yet keeps the note open`); await line.fill('');
    const keys = async up => { await p.evaluate(h => { if (h) Object.defineProperty(visualViewport, 'height', { value: h, configurable: true }); else delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); }, up ? 380 : 0); await wait(400); };
    await top().locator('[aria-label="Edit note"]').tap(); await wait(80); await top().locator('[data-field=text]').tap(); await top().locator('[data-field=text]').fill('Line'); await keys(true); const bar = p.locator('.keyboard-bar [data-bar-act=save]'); ok(await bar.isVisible() && await bar.getAttribute('aria-label') === 'Save', `${T}: the check above the keyboard says Save`); await shot('keyboard');
    await bar.tap(); await wait(250); ok(await dialogs() === 0 && await view() === 'notes' && (await notes())[0][1] === 'Line', `${T}: one tap there saves and goes back to the list`); await keys(false);
    await p.locator('#quickAdd').tap(); await wait(80); await top().locator('[data-field=text]').tap(); await top().locator('[data-field=text]').fill('Quick one'); await keys(true); await bar.tap(); await wait(250); ok(await dialogs() === 0 && (await notes())[0][1] === 'Quick one', `${T}: in New note too`); await keys(false); await p.evaluate(() => undoChange()); await wait(60);
    await openRow('A new title'); await top().locator('[aria-label="Edit note"]').tap(); await wait(80); await top().locator('[data-field=text]').fill('No save'); await p.evaluate(() => { window._w = appStorage.write; appStorage.write = () => false; }); await save(); await wait(60); ok(await dialogs() === 2 && await top().locator('[data-field=text]').inputValue() === 'No save', `${T}: a save the phone refuses keeps both windows`); await p.evaluate(() => { appStorage.write = window._w; document.querySelector('.app-message-overlay').remove(); }); await p.goBack(); await wait();
    // ---- delete
    await top().locator('[aria-label="Edit note"]').tap(); await wait(80); await top().locator('[aria-label="Delete note"]').tap(); await wait(250); ok(await dialogs() === 0 && await view() === 'notes' && !(await rows()).includes('A new title') && /Note deleted/.test(await p.locator('.undo-toast').textContent()), `${T}: Delete closes both windows and offers Undo`);
    await p.locator('.undo-toast button').first().tap(); await wait(); ok((await rows()).includes('A new title'), `${T}: Undo brings it back`); await p.goBack(); await wait(); ok(await view() === 'restock' && await dialogs() === 0, `${T}: one Back after that leaves Notes`);
    // ---- hold
    await p.locator('#notes').tap(); await wait(); const b = await p.locator('.note-row').first().boundingBox(), c = await ctx.newCDPSession(p), pt = [{ x: b.x + 60, y: b.y + 20 }]; await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }); await wait(900); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(200);
    ok(await p.locator('.form-dialog-title').allTextContents().then(x => x.join()) === 'Edit note', `${T}: holding a note opens its editor`); await top().locator('[aria-label="Delete note"]').tap(); await wait(250); ok(await dialogs() === 0 && await view() === 'notes' && (await rows()).length === 3, `${T}: deleting from there works too`); await p.evaluate(() => undoChange());
    // ---- Settings over Notes, Help, the quick bar
    await p.click('#settings'); await wait(80); await p.locator('#notes').tap(); await wait(); ok(await view() === 'notes' && await p.isHidden('#settingsPanel'), `${T}: the notebook closes Settings and stays on Notes`);
    await p.click('#help'); await wait(80); ok(await p.locator('.form-dialog-title').textContent() === 'Notes help', `${T}: ? opens Notes help`); await shot('help'); await p.goBack(); await wait();
    // ---- backups, older data, a save the phone refuses
    const back = await p.evaluate(() => { const text = JSON.stringify(makeBackup()), before = JSON.stringify(appData.notes); commitChange('x', d => { d.notes = []; }); restoreBackupText(text); return JSON.stringify(appData.notes) === before; }); ok(back, `${T}: a backup brings the notes back`);
    ok(await p.evaluate(() => { const b = makeBackup(); delete b.data.notes; return readBackupText(JSON.stringify(b)).notes.length === 0; }), `${T}: an older backup without notes still restores`);
    const kept = await notes(); await p.reload(); await wait(); ok(JSON.stringify(await notes()) === JSON.stringify(kept) && kept.length === 4, `${T}: kept after a reload`);
    await p.locator('#notes').tap(); await wait(); await openRow('What guests'); await p.evaluate(() => { window._w = appStorage.write; appStorage.write = () => false; }); await line.fill('Not saved'); await line.press('Enter'); await wait(60);
    ok(await line.inputValue() === 'Not saved' && await p.locator('.app-message-overlay').count() === 1 && !(await top().locator('.note-text').textContent()).includes('Not saved'), `${T}: a save the phone refuses says so and keeps what was typed`);
    await p.evaluate(() => { appStorage.write = window._w; document.querySelector('.app-message-overlay').remove(); }); await p.goBack(); await wait(); ok(await dialogs() === 2, `${T}: what wasn’t saved isn’t dropped without asking`); await pick('Don’t save');
    // ---- long ones
    await p.evaluate(() => { commitChange('x', d => { for (let i = 0; i < 20; i++) d.notes.push(touch({ id: `n${i}`, title: i ? `Note number ${i}` : 'How to restart the water softener after the power goes out and the clock on it is wrong again, the long way around', text: i ? 'x' : `${'word '.repeat(30)}needle in a long line\n${'Another line\n'.repeat(80)}https://example.com/${'a'.repeat(120)}` })); }); }); await wait(60);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: long titles fit the width`);
    await find('needle'); ok(await p.evaluate(() => { const s = document.querySelector('.note-row small').getBoundingClientRect(), m = document.querySelector('.note-row mark').getBoundingClientRect(); return m.right <= s.right && m.left >= s.left; }), `${T}: a match far into a line is in view`); await shot('long-search');
    await openRow('water softener'); ok(await p.evaluate(() => { const t = document.querySelector('.note-text'), a = document.querySelector('.note-add').getBoundingClientRect(), h = document.querySelector('.sheet-header').getBoundingClientRect(); return t.scrollHeight > t.clientHeight && t.scrollWidth <= t.clientWidth && a.bottom <= innerHeight && h.top >= 0; }), `${T}: a long note scrolls between its title and Add a line`); await shot('long-open');
    await line.fill('The end'); await line.press('Enter'); await wait(60); ok(await p.evaluate(() => { const t = document.querySelector('.note-text'); return t.scrollTop + t.clientHeight >= t.scrollHeight - 2; }), `${T}: a line added there scrolls into view`);
    await p.goBack(); await wait(); await find(''); await p.mouse.wheel(0, 900); await wait(200); await p.mouse.wheel(0, -200); await wait(300); ok(await p.locator('#topQuickBar.show [data-quick=notes].active').count() === 1, `${T}: the bar on scrolling up has the notebook, lit`); await shot('quickbar');
    for (const w of [320, 360, 412]) { await p.setViewportSize({ width: w, height: 740 }); await p.evaluate(() => { document.body.dataset.textSize = 'extra'; }); await wait(60); ok(await p.evaluate(() => { const q = document.getElementById('topQuickBar'); return document.documentElement.scrollWidth <= innerWidth && q.scrollWidth <= q.clientWidth && new Set([...document.querySelectorAll('#topActions>.iconbtn,#topActions>.app-version')].map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); })).size === 1; }), `${T}: Extra Large text and the top icons fit at ${w}px`); }
    ok(!errors.length, `${T}: no errors ${errors.join()}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
