/* O26 events shared with Smorgas Board (js/calendar.js takeBoardEvents, sharedEventsOut; js/storage.js readBoardEvents), its side alone with a made-up
   list from Smorgas Board: adding, no doubles, weekly, yearly (S375) and past ones, bad lists, tasks leaving those days, an open window, deleting, restore.
   Both real apps together: tests/v1202_shared_events_browser.py in the meal-rotation repository.
   Run from the repo root: node tests/sharedevents_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), test = page === 'test.html', key = (test ? 'mealRotationTestSandboxV1:' : '') + 'sharedHandoffV1:mealEvents', other = (test ? '' : 'mealRotationTestSandboxV1:') + 'sharedHandoffV1:mealEvents';
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2027-01-04T10:00:00'));   // a Monday
    await p.goto(`${base}/${page}`);
    const item = (id, name, kind, start, end, o = {}) => ({ id, task: null, name, kind, start, end, ...o });
    const give = (events, gone = [], k = key) => p.evaluate(([k, h]) => { localStorage.setItem(k, typeof h === 'string' ? h : JSON.stringify({ app: 'meal-rotation', version: 1, ...h })); takeBoardEvents(); }, [k, typeof events === 'string' ? events : { events, gone }]);
    const mine = () => p.evaluate(() => appData.events.map(e => `${e.name} ${e.kind} ${e.date} ${e.endDate}`));
    await give([item('x', 'Wrong app', 'trip', '2027-02-01', '2027-02-02')], [], other); ok((await mine()).length === 0, `${T}: the other version's list is never read`);
    for (const bad of ['nope', '{}', '{"app":"meal-rotation","version":2,"events":[]}', '{"app":"meal-rotation","version":1,"events":[null,{"id":"a"},{"id":"b","name":"B","start":"2027-02-31x","end":"2027-02-02","kind":"trip"}]}']) await give(bad);
    ok((await mine()).length === 0 && !errors.length, `${T}: a broken list changes nothing`);
    await p.evaluate(() => commitChange('x', d => {
      for (let i = 0; i < 4; i++) d.tasks.push(touch({ id: 't' + i, name: 'Task ' + i, tags: [], repeats: true, kind: 'turn', every: 2, unit: 'week', minutes: 30, parts: [], months: [], paused: false, lastDone: '2026-12-01' }));
      d.events.push(touch({ id: 'w', kind: 'company', name: 'Book club', date: '2027-01-07', endDate: '2027-01-07', repeat: 'week', repeatUntil: null, extraPrep: [], done: {} }));
    }));
    await p.evaluate(() => { ensureWeek && saveQuietly(d => ensureWeek(d, todayString())); });
    await p.evaluate(() => saveQuietly(d => { d.week.entries.filter(e => !e.done).forEach(e => { e.day = 1; }); }));
    const before = await p.evaluate(() => appData.week.entries.filter(e => e.day === 1 && !e.skipped).length);
    await give([item('b1', 'Cabin', 'trip', '2027-01-05', '2027-01-06'), item('b2', 'Book club friends', 'company', '2027-01-14', '2027-01-14'), item('b3', 'Sick day', 'other', '2027-01-20', '2027-01-20'), item('b4', 'Over', 'trip', '2026-12-20', '2026-12-22')]);
    ok(JSON.stringify(await mine()) === JSON.stringify(['Book club company 2027-01-07 2027-01-07', 'Cabin trip 2027-01-05 2027-01-06']), `${T}: a trip arrives; a repeating visit already covers its day; 'other' and past ones stay out (${await mine()})`);
    const left = await p.evaluate(() => appData.week.entries.filter(e => e.day === 1 && !e.skipped).length), note = await p.evaluate(() => document.querySelector('.undo-toast')?.textContent || '');
    ok(before > 0 && left === 0 && /^Cabin from Smorgas Board\. \d tasks? moved off those days\.$/.test(note), `${T}: tasks leave its days, and only that is said (${before} to ${left}; ${note})`);
    ok(await p.evaluate(() => !canUndo() && !canRedo()), `${T}: no Undo step that would put the old plan back`);
    const stamp = await p.evaluate(() => appData.changedAt); await p.evaluate(() => takeBoardEvents()); ok(await p.evaluate(() => appData.changedAt) === stamp, `${T}: reading the same list again saves nothing`);
    ok(await p.evaluate(() => { const h = calendarHandoff(appData, todayString()); return h.events.length === 1 && h.events[0].board === 'b1' && h.events[0].base.name === 'Cabin'; }), `${T}: shared back with both ids, the weekly one left out`);
    // S375: a yearly one goes with its next turn, and the turn after it starts afresh
    ok(await p.evaluate(() => { const e = { id: 'y', kind: 'trip', name: 'Campout', date: '2025-08-19', endDate: '2025-08-23', repeat: 'year' }, d = { ...appData, events: [e] }, one = day => sharedEventsOut(d, day).events.map(x => [x.id, x.board, x.start, x.end, x.repeat].join(' ')).join();
      const a = one('2027-01-04'); e.board = { id: 'b7', on: '2027-08-19' }; return a === 'y@2027  2027-08-19 2027-08-23 year' && one('2027-08-23') === 'y@2027 b7 2027-08-19 2027-08-23 year' && one('2027-08-24') === 'y@2028  2028-08-19 2028-08-23 year' && ((e.date = '2025-09-01', e.endDate = '2025-09-02'), one('2027-01-04')) === 'y@2027 b7 2027-09-01 2027-09-02 year'; }), `${T}: a yearly trip goes with its next turn`);
    // an open window waits
    await p.evaluate(() => openEventDialog(appData.events.find(e => e.name === 'Cabin'), null)); await p.waitForTimeout(100);
    await give([item('b1', 'Cabin', 'trip', '2027-01-05', '2027-01-08')]); ok((await mine())[1] === 'Cabin trip 2027-01-05 2027-01-06', `${T}: nothing changes under an open window`);
    await p.goBack(); await p.waitForTimeout(150); await p.evaluate(() => takeBoardEvents()); ok((await mine())[1] === 'Cabin trip 2027-01-05 2027-01-08', `${T}: taken over once it is closed`);
    // deleting: Cancel, only here, both
    const ask = async () => { await p.evaluate(() => openEventDialog(appData.events.find(e => e.name === 'Cabin'), null)); await p.waitForTimeout(100); await p.locator('.form-dialog').last().getByLabel('Delete', { exact: true }).click(); await p.waitForTimeout(150); };
    await ask(); ok(await p.locator('.choice-option').count() === 2, `${T}: deleting asks where`); await p.goBack(); await p.waitForTimeout(150); ok(await p.locator('.form-dialog').count() === 1 && (await mine()).length === 2, `${T}: Back keeps it and its window`); await p.goBack(); await p.waitForTimeout(150);
    await ask(); await p.locator('.choice-option', { hasText: 'only here' }).click(); await p.waitForTimeout(400);
    ok((await mine()).length === 1 && await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => appData.settings.sharedGone[0].both === false), `${T}: deleted only here`);
    await p.evaluate(() => takeBoardEvents()); ok((await mine()).length === 1, `${T}: and it stays away`);
    await p.click('#undo'); await p.waitForTimeout(100); ok((await mine()).length === 2 && await p.evaluate(() => !appData.settings.sharedGone?.length), `${T}: Undo brings it back`);
    await give([], [{ id: 'b1', task: null, both: true, on: '2027-01-08', at: 5 }]); ok((await mine()).length === 1 && /Cabin deleted/.test(await p.evaluate(() => document.querySelector('.undo-toast')?.textContent)), `${T}: deleted in both from Smorgas Board`);
    await p.click('#undo'); await p.waitForTimeout(100); await p.evaluate(() => takeBoardEvents()); ok((await mine()).length === 2, `${T}: Undo keeps it, the same deletion isn't done twice`);
    // one not in Smorgas Board goes at once, without a question
    await ask(); ok(await p.locator('.form-dialog').count() === 0 && (await mine()).length === 1, `${T}: no question for one that isn't there any more`);
    // a backup from before brings the ones from Smorgas Board back
    await give([item('b9', 'Lake', 'trip', '2027-03-01', '2027-03-02')]); const had = await p.evaluate(() => JSON.stringify({ app: 'task-planner', version: 1, data: { ...appData, events: [] } }));
    await p.evaluate(t => { restoreBackupText(t); takeBoardEvents(); }, had); ok(JSON.stringify(await mine()) === '["Lake trip 2027-03-01 2027-03-02"]', `${T}: back after an older backup (${await mine()})`);
    ok(!errors.length, `${T}: no errors (${errors.join('; ')})`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
