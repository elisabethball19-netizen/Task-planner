/* S211: only messages that say something she can't see show up; the Undo arrow takes the rest back, and an older message
   never stays up over a newer change. The Today app has no Undo arrow, so its messages stay. Run: node tests/fewermessages_check.js */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
let failures = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }), p = await ctx.newPage(), errors = []; p.setDefaultTimeout(6000); p.on('pageerror', e => errors.push(e.message));
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]'); await p.waitForTimeout(100);
    const said = () => p.evaluate(() => document.querySelector('.undo-toast span')?.textContent || ''), raw = () => p.evaluate(() => JSON.stringify({ ...appData, changedAt: 0 }));
    const quiet = async (name, run) => {
      const was = await raw(), n = await p.evaluate(() => undoStack.length); await p.evaluate(run); await p.waitForTimeout(120);
      ok(await said() === '' && await raw() !== was && await p.evaluate(() => undoStack.length) === n + 1, `${T}: ${name}: no message, one Undo step`);
      await p.click('#undo'); await p.waitForTimeout(60); ok(await raw() === was, `${T}: ${name}: the Undo arrow puts it all back`);
    };
    await p.click('#bottomNav [data-view=week]');
    await quiet('Not this week', () => { entrySkip(appData.week.entries.find(e => !e.done && !e.skipped).id); document.querySelector('.form-dialog input[value=remove]')?.click(); });
    await quiet('Week start day', () => setWeekStart((firstWeekday(appData) + 2) % 7));
    await quiet('Mark several done', () => { const t = appData.tasks.filter(t => !t.paused).slice(0, 2); taskSelection.clear(); t.forEach(x => taskSelection.add(x.id)); batchDone(); });
    // Kept: the section a task moves to, a delete, and an older message goes when something else changes
    const id = await p.evaluate(() => appData.tasks.find(t => t.name === 'Mop floors').id);
    await p.evaluate(i => setTaskPaused(i, true), id); ok(/paused$/.test(await said()), `${T}: Pause still says so`);
    await p.evaluate(i => setTaskPaused(i, false), id); ok(/moved to /.test(await said()), `${T}: Resume still says the section (${await said()})`);
    await p.evaluate(i => deleteTask(i), id); ok(await said() === 'Mop floors deleted', `${T}: a delete still says so`);
    await p.evaluate(() => { entrySkip(appData.week.entries.find(e => !e.done && !e.skipped).id); document.querySelector('.form-dialog input[value=remove]')?.click(); }); ok(await said() === '', `${T}: the next change takes the older message away`);
    await p.click('#undo'); await p.waitForTimeout(50); ok(await p.evaluate(i => !findTask(i), id), `${T}: Undo takes back only that change`);
    await p.click('#undo'); await p.waitForTimeout(50); ok(await p.evaluate(i => !!findTask(i), id), `${T}: and the next Undo brings the task back`);
    await p.evaluate(i => deleteTask(i), id); await p.click('#undo'); await p.waitForTimeout(50); ok(await said() === '' && await p.evaluate(i => !!findTask(i), id), `${T}: the Undo arrow takes its message away too`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
