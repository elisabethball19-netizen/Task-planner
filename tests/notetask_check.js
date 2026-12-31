/* Checks for S356, notes into tasks (js/notes.js): holding a line of an opened note (Make a task, Copy line, Edit note), Make a task in Edit note,
   the switch that removes it from the note, Repeats, Back, Undo, long lines and notes. Both app files. Run: node tests/notetask_check.js */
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
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    await p.goto(`${base}/${page}`); await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true;
      const add = (id, title, text) => d.notes.push(touch({ id, title, text }));
      add('c', 'Costco ideas', 'Paper towels\n- Look at the patio chairs\n\nBatteries, 48'); add('f', '', 'Call about the furnace\nModel 80-A\nAsk about the filter'); add('one', '', 'Just this line');
      add('long', 'Long one', `${'word '.repeat(60).trim()}\n${'x'.repeat(1200)}`); }); undoStack = []; noteBackup({ asked: localDateString() }); showView('notes'); });
    const wait = (n = 180) => p.waitForTimeout(n), top = () => p.locator('.form-dialog').last(), titles = () => p.locator('.form-dialog-title').allTextContents().then(x => x.join('|')), save = async () => { await top().locator('[data-dialog-act=save]').tap(); await wait(300); };
    const text = id => p.evaluate(id => appData.notes.find(n => n.id === id)?.text, id), task = name => p.evaluate(name => { const t = appData.tasks.find(x => x.name === name); return t && { repeats: isRepeating(t), notes: t.notes || '', due: t.dueDate || null }; }, name), undos = () => p.evaluate(() => undoStack.length), shot = n => p.screenshot({ path: `${shots}/${T}-notetask-${n}.png` });
    const cdp = await ctx.newCDPSession(p), hold = async loc => { const b = await loc.boundingBox(), at = [{ x: b.x + 30, y: b.y + 10 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at }); await wait(900); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(300); };
    const openRow = async id => { await p.locator(`.note-row[data-note-id=${id}]`).tap(); await wait(280); }, line = i => p.locator(`.note-line[data-line-at="${i}"]`), pick = async key => { await top().locator(`[data-note-line=${key}]`).tap(); await wait(); };
    const toast = () => p.locator('.undo-toast').textContent().catch(() => '');
    // ---- a line
    await openRow('c'); await line(1).tap(); await wait(); ok(await titles() === 'Costco ideas', `${T}: a tap on a line does nothing`);
    await hold(line(1)); ok(await titles() === 'Costco ideas|- Look at the patio chairs' && (await top().locator('.sheet-action').allTextContents()).join() === 'Make a task,Copy line,Edit note', `${T}: a hold offers Make a task, Copy line, Edit note (${await titles()})`); await shot('line');
    await pick('task'); ok(await titles() === 'Costco ideas|Quick add' && await top().locator('[data-field=name]').inputValue() === 'Look at the patio chairs' && /No date/.test(await top().locator('[data-when-box]').textContent()) && !await top().locator('[data-note-remove]').isChecked() && await top().locator('[data-add-several]').count() === 0, `${T}: Quick add has the line without its dash, no date, the switch off`); await shot('quick');
    await p.goBack(); await wait(300); ok(await titles() === 'Costco ideas' && await undos() === 0, `${T}: Back returns to the note, nothing made`);
    await hold(line(1)); await pick('task'); await save(); ok(await titles() === 'Costco ideas' && (await task('Look at the patio chairs'))?.repeats === false && (await text('c')).includes('patio') && await undos() === 1 && /patio chairs” is in your tasks/.test(await toast()), `${T}: saved: back at the note, the line stays, it says so (${await toast()})`); await shot('saved');
    await p.locator('.undo-toast button').first().tap(); await wait(); ok(!await task('Look at the patio chairs') && await titles() === 'Costco ideas', `${T}: Undo takes the task back, the note stays open`);
    await hold(line(3)); await pick('task'); ok(await top().locator('[data-field=name]').inputValue() === 'Batteries, 48', `${T}: a number in the line isn't taken for minutes`); await top().locator('[data-note-remove]').tap({ force: true }); await save();
    ok(await text('c') === 'Paper towels\n- Look at the patio chairs' && !!await task('Batteries, 48') && await line(3).count() === 0 && await undos() === 1, `${T}: with the switch on the line leaves the note, one Undo step`);
    await p.evaluate(() => undoChange()); await wait(60); ok((await text('c')).endsWith('Batteries, 48') && !await task('Batteries, 48') && await line(3).count() === 1, `${T}: that Undo brings both back`);
    // ---- Repeats keeps the switch and the way back
    await hold(line(0)); await pick('task'); await top().locator('[data-note-remove]').tap({ force: true }); await top().locator('[data-field=repeat]').tap({ force: true }); await wait(); ok(await top().locator('[data-field=name]').inputValue() === 'Paper towels' && await top().locator('[data-note-remove]').isChecked(), `${T}: Repeats keeps the name and the switch`); await shot('repeats');
    await save(); ok((await task('Paper towels'))?.repeats && !(await text('c')).includes('Paper') && await titles() === 'Costco ideas', `${T}: a repeating task works the same`);
    // ---- copy, edit
    await hold(line(0)); await pick('copy'); ok(await p.evaluate(() => navigator.clipboard.readText()) === '- Look at the patio chairs' && await titles() === 'Costco ideas', `${T}: Copy line copies it`);
    await hold(line(0)); await pick('edit'); ok(await titles() === 'Costco ideas|Edit note', `${T}: Edit note opens the editor`); await p.goBack(); await wait(); await p.goBack(); await wait(); ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => currentView) === 'notes', `${T}: Back steps out in order`);
    // ---- the only line of a note without a title
    await openRow('one'); await hold(line(0)); await pick('task'); await top().locator('[data-note-remove]').tap({ force: true }); await save(); await wait(); ok(await p.locator('.form-dialog').count() === 0 && await text('one') === undefined && !!await task('Just this line') && await p.evaluate(() => currentView) === 'notes' && /in your tasks/.test(await toast()), `${T}: an empty note goes away and its window closes`);
    // ---- the whole note
    await openRow('f'); await top().locator('[aria-label="Edit note"]').tap(); await wait(); await shot('edit'); await top().locator('[data-field=text]').fill('Call about the furnace\nModel 80-B'); const n0 = await undos(); await top().locator('[data-note-task]').tap(); await wait();
    ok(await titles() === 'Note|Edit note|Quick add' && await top().locator('[data-field=name]').inputValue() === 'Call about the furnace' && /rest of your note goes in the task/.test(await top().locator('.form-dialog-body').textContent()) && /Delete this note/.test(await top().locator('.form-dialog-body').textContent()), `${T}: the first line is the name, the rest the notes`); await shot('whole');
    await p.goBack(); await wait(); ok(await titles() === 'Note|Edit note' && (await top().locator('[data-field=text]').inputValue()).endsWith('80-B'), `${T}: Back keeps what was typed`);
    await top().locator('[data-note-task]').tap(); await wait(); await save(); await wait(); ok(await titles() === 'Note' && (await task('Call about the furnace'))?.notes === 'Model 80-B' && await text('f') === 'Call about the furnace\nModel 80-B' && await undos() === n0 + 1 && /in your tasks/.test(await toast()), `${T}: saved with the change to the note, one Undo, back at the note`);
    await p.goBack(); await wait(); await hold(p.locator('.note-row[data-note-id=c]')); await top().locator('[data-note-task]').tap(); await wait(); ok(await top().locator('[data-field=name]').inputValue() === 'Costco ideas', `${T}: a title is the name`); await top().locator('[data-note-remove]').tap({ force: true }); await save(); await wait();
    ok(await p.locator('.form-dialog').count() === 0 && await text('c') === undefined && (await task('Costco ideas'))?.notes.startsWith('- Look at') && await p.evaluate(() => currentView) === 'notes', `${T}: Delete this note does, from a hold on the page`); await p.evaluate(() => undoChange()); await wait(60); ok(!!await text('c') && !await task('Costco ideas'), `${T}: one Undo brings the note back`);
    // ---- too long
    await openRow('long'); await hold(line(0)); await pick('task'); const nm = await top().locator('[data-field=name]').inputValue(); ok(nm.length <= 120 && nm.endsWith('word…') && await top().locator('[data-note-remove]').count() === 1, `${T}: a long line is cut at a word`); await save(); ok((await task(nm))?.notes === 'word '.repeat(60).trim(), `${T}: and stands whole in the task's notes`);
    await top().locator('[aria-label="Edit note"]').tap(); await wait(); await top().locator('[data-note-task]').tap(); await wait(); ok(await top().locator('[data-note-remove]').count() === 0 && /Only the first part/.test(await top().locator('.form-dialog-body').textContent()), `${T}: a note too long for a task can't be deleted along`); await save(); await wait(); ok((await task('Long one'))?.notes.length <= 1000 && (await text('long')).length > 1400, `${T}: it stays whole`);
    // ---- Quick add elsewhere is as it was
    await p.goBack(); await wait(); await p.evaluate(() => showView('today')); await p.locator('#quickAdd').tap(); await wait(); ok(await top().locator('[data-note-remove]').count() === 0 && await top().locator('[data-add-several]').count() === 1, `${T}: Quick add from the + has no switch`);
    ok(!errors.length, `${T}: no errors ${errors.join()}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
