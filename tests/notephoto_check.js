/* Checks for S361, a note from a picture (js/notes.js): the photo icon in New note and Edit note, the request, the box for the answer, reading
   the answer, the app closed in between, the AI app in Settings. The AI sites are never opened. Both app files. Run: node tests/notephoto_check.js */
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
    const notes = () => p.evaluate(() => sortedNotes(appData).map(n => [n.title, n.text])), shot = n => p.screenshot({ path: `${shots}/${T}-notephoto-${n}.png` });
    const stub = () => p.evaluate(() => { window.opened = []; window.copied = []; window.open = u => { opened.push(u); return null; }; window.copyText = async t => { copied.push(t); return true; }; });
    const field = f => top().locator(`[data-field=${f}]`), save = () => top().locator('[data-dialog-act=save]').tap(), photo = async () => { await top().locator('[aria-label="Read a picture"]').tap(); await wait(80); };
    const paste = text => field('answer').evaluate((e, t) => { e.focus(); e.value = t; e.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true })); }, text), boxes = () => p.locator('.note-paste').count(), saved = () => p.evaluate(() => appStorage.read('notePhoto')), hide = () => p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; });
    const error = () => top().locator('.form-dialog-error').textContent(), fresh = async () => { await p.locator('#quickAdd').tap(); await wait(80); };
    await stub(); await p.locator('#notes').tap(); await wait(); await fresh(); await shot('new');
    ok(/have Claude read a picture/.test(await top().locator('.tip-line').textContent()) && await boxes() === 0, `${T}: New note has the photo icon and its tip, no box yet`);
    await photo(); const url = await p.evaluate(() => opened[0]); await shot('box');
    ok(url.startsWith('https://claude.ai/new?q=') && /short title/.test(decodeURIComponent(url)) && /crossed out/.test(decodeURIComponent(url)) && await boxes() === 1 && await top().locator('.tip-line').isHidden(), `${T}: it opens Claude with the request, and the box waits here`);
    await paste(await p.evaluate(() => copied[0])); await wait(40); ok(/the request, not the answer/.test(await error()) && await field('answer').inputValue() === '' && await field('text').inputValue() === '', `${T}: the request pasted back says so`);
    await paste('Here is the text:\n\n**Paint colors**\n\n- Hall: Sea Salt SW 6204\n* Kitchen: White Dove (?)\n\n\n\n1. Prime first\n'); await wait(40);
    ok(await field('title').inputValue() === 'Paint colors' && await field('text').inputValue() === 'Hall: Sea Salt SW 6204\nKitchen: White Dove (?)\n\n1. Prime first' && await boxes() === 0 && await error() === '' && !(await notes()).length, `${T}: the answer fills in title and note, without its marks; nothing saved yet`); await shot('filled');
    await save(); await wait(); ok(JSON.stringify((await notes())[0]) === JSON.stringify(['Paint colors', 'Hall: Sea Salt SW 6204\nKitchen: White Dove (?)\n\n1. Prime first']) && await dialogs() === 0, `${T}: the check saves it`);
    await hide(); ok(await saved() === null, `${T}: nothing is kept after that`); await p.evaluate(() => undoChange()); ok(!(await notes()).length, `${T}: one Undo`); await p.evaluate(() => redoChange()); await wait();
    // ---- typed words stay; pasted words the keyboard doesn't announce
    await fresh(); await field('title').fill('My own title'); await field('text').fill('Typed first'); await photo(); ok(!/title/.test(await p.evaluate(() => copied.at(-1))), `${T}: with words there already it asks for no title`);
    await field('answer').fill('Short one'); await wait(40); ok(await boxes() === 1, `${T}: a few words typed wait`); await save(); await wait(); ok(await dialogs() === 1 && await field('text').inputValue() === 'Typed first\nShort one' && await field('title').inputValue() === 'My own title', `${T}: the check fills them in first, under what was typed`);
    await p.goBack(); await wait(); await fresh(); await photo(); await field('answer').fill('Title: Filters\nFurnace 16x25x1'); await wait(40); ok(await boxes() === 0 && await field('title').inputValue() === 'Filters', `${T}: several lines at once count as pasted`); await p.goBack(); await wait();
    await fresh(); await photo(); await field('text').fill('Wrote it myself'); await save(); await wait(); ok(await dialogs() === 0 && (await notes())[0][1] === 'Wrote it myself', `${T}: an empty box is no trouble`); await p.evaluate(() => undoChange()); await wait();
    // ---- an existing note
    await p.locator('.note-row').first().tap(); await wait(200); await top().locator('[aria-label="Edit note"]').tap(); await wait(80); await photo(); await paste('Bath: Rainwashed'); await wait(40); await shot('edit'); await save(); await wait();
    ok((await notes())[0][1].endsWith('1. Prime first\nBath: Rainwashed') && (await notes()).length === 1 && (await notes())[0][0] === 'Paint colors' && await dialogs() === 0, `${T}: in Edit note it goes under what is there`);
    await p.locator('.note-row').first().tap(); await wait(200); await top().locator('[aria-label="Edit note"]').tap(); await wait(80); await photo(); await paste('word '.repeat(4100)); await wait(40); ok(/too long/.test(await error()) && await boxes() === 1, `${T}: too long for a note says so and keeps it`); await p.goBack(); await wait(); await p.goBack(); await wait();
    // ---- the phone closed the app meanwhile
    await fresh(); await field('title').fill('Half done'); await photo(); await field('text').fill('More typed after'); await p.reload(); await wait(300);
    ok(await view() === 'notes' && await dialogs() === 1 && await field('title').inputValue() === 'Half done' && await field('text').inputValue() === 'More typed after' && await boxes() === 1, `${T}: opened again, the note and its box are back`); await stub();
    await paste('From the picture\nLine two'); await wait(40); ok(await field('text').inputValue() === 'More typed after\nFrom the picture\nLine two', `${T}: and take the answer`); await p.goBack(); await wait(); ok(await view() === 'notes' && await dialogs() === 0, `${T}: Back closes only the note`); await p.goBack(); await wait(); ok(await view() === 'today', `${T}: Back again is Today`);
    await p.reload(); await wait(300); ok(await dialogs() === 0 && await view() === 'today', `${T}: left unsaved, it does not come back`);
    await p.evaluate(() => appStorage.write('notePhoto', { at: Date.now() - 4 * 36e5, title: 'Old', text: '', withTitle: true })); await p.evaluate(() => resumeNotePhoto()); ok(await dialogs() === 0 && await saved() === null, `${T}: after 3 hours it is dropped`);
    await p.evaluate(() => { const n = appData.notes[0]; appStorage.write('notePhoto', { at: Date.now(), id: n.id, title: n.title, text: 'Draft', withTitle: false }); resumeNotePhoto(); }); await wait(); ok(await p.locator('.form-dialog-title').textContent() === 'Edit note' && await field('text').inputValue() === 'Draft', `${T}: a note that was being edited comes back too`); await p.goBack(); await wait();
    // ---- another AI app
    await stub(); await p.click('#settings'); await wait(80); await p.evaluate(() => { document.querySelector('[data-settings-group=display]').open = true; document.querySelector('[data-display-section=notes]').open = true; }); await wait(80); ok(await p.locator('input[name=aiApp][value=claude]').isChecked(), `${T}: Settings starts on Claude`); await p.locator('input[name=aiApp][value=chatgpt]').check(); await p.locator('[data-display-section=notes]').scrollIntoViewIfNeeded(); await shot('settings');
    await p.locator('#settingsCancel').click(); await wait(); ok(await p.evaluate(() => aiAppKey()) === 'claude', `${T}: X in Settings undoes the pick`);
    await p.evaluate(() => commitChange('x', d => { d.settings.aiApp = 'chatgpt'; })); if (await view() !== 'notes') { await p.locator('#notes').tap(); await wait(); }
    await fresh(); ok(/have ChatGPT read/.test(await top().locator('.tip-line').textContent()), `${T}: the tip names it`); await photo(); ok(await p.evaluate(() => opened[0] === 'https://chatgpt.com/' && copied.length === 1) && /The request is copied. In ChatGPT, paste it/.test(await p.locator('.note-paste').textContent()), `${T}: ChatGPT opens with the request copied`); await shot('chatgpt'); await p.goBack(); await wait();
    await p.evaluate(() => commitChange('x', d => { d.settings.aiApp = 'copy'; })); await fresh(); await photo(); ok(await p.evaluate(() => opened.length === 1 && copied.length === 2), `${T}: another app: only copied`);
    await p.setViewportSize({ width: 320, height: 640 }); await p.evaluate(() => { document.body.dataset.textSize = 'extra'; }); await wait(60); await shot('small'); ok(await p.evaluate(() => { const b = document.querySelector('.form-dialog-body'); return b.scrollWidth <= b.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), `${T}: Extra Large text fits at 320px`);
    ok(!errors.length, `${T}: no errors ${errors.join()}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
