/* S232 Not this week asks whether another task takes its place (`entriesSkip` in js/week.js, `replaceChoices`, `placeReplacement` in js/plan.js).
   Fixed clock: Wednesday Dec 30, her week starts on Tuesday. Run from the repo root: node tests/replace_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  // Lines go exactly where a case puts them (on: day), so what waits is known. on 1 = today.
  const page = async (tasks, f = {}, file = 'test.html') => {
    const p = await (await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', e => ok(false, 'page error: ' + e.message));
    await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); await p.goto(`${base}/${file}`);
    await p.evaluate(({ tasks, f }) => {
      const T = ({ on, ...x }) => makeTask({ name: x.id, minutes: 20, every: 1, unit: 'month', lastDone: null, ...x });
      window.show = d => appData.week.entries.filter(e => e.day === d && !e.skipped).map(e => e.taskId + (e.partId ? '/' + e.partId : '') + (e.done ? '*' : '')).sort().join(' ');
      window.idOf = t => appData.week.entries.find(e => e.taskId === t && !e.skipped).id;
      commitChange('seed', d => {
        Object.assign(d, { tasks: tasks.map(T), week: null, settings: { ...d.settings, weekStartDay: 1, showLastDone: true, dayTimes: { on: true, minutes: Array(7).fill(f.own || 60) } }, ...(f.data || {}) });
        ensureWeek(d, '2026-12-30'); d.week.entries = tasks.filter(t => t.on !== undefined).flatMap(t => (t.parts || [{ id: null }]).map(s => newEntry({ taskId: t.id, partId: s.id, day: t.on, oneTime: t.repeats === false, ...(t.link ? { linkedTo: 'L' } : {}) })));
        d.week.entries.forEach(e => { if (e.linkedTo === 'L') e.linkedTo = d.week.entries.find(x => x.taskId === tasks.find(t => t.id === e.taskId).link.taskId).id; });
      });
      showView('week');
    }, { tasks, f });
    return p;
  };
  const late = { lastDone: '2026-11-01' }, full = { id: 'full', on: 1, minutes: 40 };
  const line = (p, name) => p.locator('.plan-task', { hasText: name }).first();
  const skip = async (p, name) => { await line(p, name).locator('.plan-task-toggle').click(); await line(p, name).locator('[data-action=skip]').click(); };
  const rows = p => p.locator('.form-dialog .choice-option').allInnerTexts(), pick = (p, t) => p.locator('.form-dialog .choice-option', { hasText: t }).click();
  const undo = p => p.evaluate(() => undoChange()), dialogs = p => p.locator('.form-dialog').count(), show = (p, d = 1) => p.evaluate(d => show(d), d);
  for (const file of ['index.html', 'test.html']) {
    const p = await page([full, { id: 'Sweep floors', on: 1, minutes: 20, ...late }, { id: 'Wipe down the upstairs bathroom cabinets and mirrors', minutes: 15, ...late }, { id: 'new', minutes: 20 }, { id: 'toolong', minutes: 30, ...late }], {}, file);
    const s0 = await show(p);
    await skip(p, 'Sweep floors'); const r = await rows(p); await p.waitForTimeout(150); if (file === 'index.html') await p.screenshot({ path: `${shots}/replace-ask.png` });
    ok(r.length === 2 && /^Replace it with Wipe down/.test(r[0]) && /15 min · Last done Nov 1/.test(r[0]) && r[1] === 'Just remove it', `${file}: asks, with the late one first (${r.join(' | ')})`);
    ok(await show(p) === s0, `${file}: nothing changes while it asks`);
    await p.locator('.form-dialog [data-dialog-act=cancel]').click(); ok(!await dialogs(p) && await show(p) === s0, `${file}: X leaves everything`);
    await line(p, 'Sweep floors').locator('[data-action=skip]').click(); await p.goBack(); await p.waitForTimeout(80); ok(!await dialogs(p) && await show(p) === s0, `${file}: Back too`);
    await line(p, 'Sweep floors').locator('[data-action=skip]').click();
    const seen = [(await rows(p))[0]]; for (let i = 0; i < 2; i++) { await p.locator('[data-choice-next]').click(); seen.push((await rows(p))[0]); }
    ok(/Replace it with new/.test(seen[1]) && /Not done yet/.test(seen[1]) && seen[2] === seen[0], `${file}: a different task, then round again; the one too long never (${seen.map(x => x.slice(0, 26)).join(' | ')})`);
    await p.locator('[data-choice-next]').click(); await pick(p, 'Replace it with'); await p.waitForTimeout(80);
    ok(await show(p) === 'full new' && !await dialogs(p) && !await p.locator('.undo-toast').count(), `${file}: the shown one takes its place, no message (${await show(p)})`);
    if (file === 'index.html') await p.screenshot({ path: `${shots}/replace-done.png` });
    await p.evaluate(() => replan()); ok(/new/.test(await show(p)) && !/Sweep/.test(await p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(show).join())), `${file}: Re-plan keeps both choices`);
    await undo(p); await undo(p); ok(await show(p) === s0, `${file}: one Undo takes the swap back`);
    await skip(p, 'Sweep floors'); await pick(p, 'Just remove it'); await p.waitForTimeout(80); ok(await show(p) === 'full', `${file}: just remove leaves the spot empty`);
    await undo(p); ok(await show(p) === s0, `${file}: Undo`);
    // Today, the same
    await p.evaluate(() => showView('today')); const t = p.locator('.days-task', { hasText: 'Sweep floors' }); await t.locator('.days-task-more').click(); await p.locator('.days-task-actions [data-action=skip]').click();
    await pick(p, 'Replace it with'); await p.waitForTimeout(80); ok(/Wipe down/.test(await show(p)) && !/Sweep/.test(await show(p)), `${file}: the same on Today`);
  }
  {
    const p = await page([full, { id: 'a', on: 1 }, { id: 'toolong', minutes: 30, ...late }, { id: 'fresh', lastDone: '2026-12-27' }, { id: 'nomin', minutes: 0, ...late }]);
    await p.evaluate(() => entrySkip(idOf('a'))); ok(!await dialogs(p) && await show(p) === 'full', 'nothing waiting that fits: it goes without asking');
  }
  {
    // A later early tick doesn't fill what she emptied.
    const p = await page([{ id: 'b', on: 2, minutes: 20 }, { id: 'a', on: 2, minutes: 20 }, { id: 'c', on: 2, minutes: 20 }, { id: 'w1', ...late }, { id: 'w2', ...late }, { id: 'w3', ...late }]);
    await p.evaluate(() => entrySkip(idOf('a'))); await pick(p, 'Just remove it'); await p.waitForTimeout(80); ok(await p.evaluate(() => !freedRoom(appData, 2, todayString())), 'S238 no Fill it line after Just remove it: that window has just asked');
    await p.evaluate(() => { entryDone(idOf('b')); commitChange('Fill it', d => fillFreed(d, 2, todayString())); });
    ok((await show(p, 2)).split(' ').length === 3, `ticking one early and Fill it: that one's time only (${await show(p, 2)})`);
    await p.evaluate(() => replan()); ok(await p.evaluate(() => !appData.week.entries.some(e => e.emptied)), 'Re-plan uses the room again');
  }
  {
    // One-time: moves to next week; no-date tasks come after due ones; keep apart, links, missed ones, paused.
    const p = await page([full, { id: 'gift', on: 1, repeats: false, kind: 'once' }, { id: 'some', repeats: false, kind: 'once', minutes: 10 }, { id: 'due', ...late }, { id: 'apart', ...late, apart: [{ taskId: 'full' }] }, { id: 'tail', ...late, link: { taskId: 'due2', roughly: false, days: 0 } }, { id: 'due2', ...late }, { id: 'off', ...late, paused: true }, { id: 'missed', on: 0, ...late }]);
    const list = await p.evaluate(() => { const a = clone(appData), id = idOf('gift'); skipEntry(a, id); return replaceChoices(appData, a, [id], 1, '2026-12-30').map(c => c.taskId).join(' '); });
    ok(list === 'due missed some', `due ones, one missed yesterday, then a one-time one with no date (${list})`);
    await skip(p, 'gift'); ok(/It comes back next week/.test((await rows(p))[1]), 'a one-time task says it comes back');
    await p.locator('[data-choice-next]').click(); await p.locator('[data-choice-next]').click(); await pick(p, 'some'); await p.waitForTimeout(80);
    ok(await show(p) === 'full some' && await p.evaluate(() => appData.week.entries.find(e => e.taskId === 'gift').moveTo) === '2027-01-05', 'swapped; the first one is set for next week');
  }
  {
    // Steps together, and a linked task that goes along.
    const p = await page([{ id: 'k', on: 1, parts: [{ id: 's1', name: 'Counter', minutes: 10, lastDone: null }, { id: 's2', name: 'Stove', minutes: 10, lastDone: null }], minutes: 20 }, { id: 'long', minutes: 40, ...late }, { id: 'x', on: 3, minutes: 60 }]);
    await p.evaluate(() => stepsAct('skip', appData.week.entries.filter(e => e.taskId === 'k').map(e => 'e:' + e.id)));
    ok(/Not this week: k/.test(await p.locator('.form-dialog-title').innerText()) && /long/.test((await rows(p))[0]), 'all steps of a task: asked once'); await pick(p, 'Replace'); await p.waitForTimeout(80); ok(await show(p) === 'long', 'all steps go, one task comes'); await undo(p); ok(await show(p) === 'k/s1 k/s2', 'one Undo');
    const q = await page([{ id: 'sweep', on: 1, minutes: 30 }, { id: 'mop', on: 1, minutes: 30, link: { taskId: 'sweep', roughly: false, days: 0 } }, { id: 'both', minutes: 60, ...late }]);
    await q.evaluate(() => entrySkip(idOf('sweep'))); ok(/both/.test((await rows(q))[0]), 'the linked task’s time counts as free too'); await pick(q, 'Replace'); await q.waitForTimeout(80); ok(await show(q) === 'both', 'both go');
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
