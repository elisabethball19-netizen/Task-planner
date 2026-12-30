/* S236, S240 Change task (js/changetask.js; `pickChoices`, `changeTask`, `swapDays`, `swapLines`, `replaceChoices` in js/plan.js) and S237 Not this week
   crosses a task out, to restore (`leaveOut`, `isCrossed`, `restoreLines` in js/plan.js, `withCrossed`, `crossedLine` in js/week.js).
   Fixed clock: Wednesday Dec 30, her week starts on Tuesday. Run from the repo root: node tests/changetask_check.js */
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
    const p = await (await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 })).newPage(); p.setDefaultTimeout(4000); p.on('pageerror', e => ok(false, 'page error: ' + e.message));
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
  const undo = p => p.evaluate(() => undoChange()), dialogs = p => p.locator('.form-dialog').count(), show = (p, d = 1) => p.evaluate(d => appData.week.entries.filter(e => e.day === d && !e.skipped).map(e => e.taskId + (e.partId ? '/' + e.partId : '') + (e.done ? '*' : '')).sort().join(' '), d);
  const crossed = (p, d = 1) => p.evaluate(d => withCrossed(d).filter(x => x.crossed).map(x => x.taskId).join(' '), d), wait = p => p.waitForTimeout(120);
  const change = async (p, name) => { await line(p, name).locator('.plan-task-toggle').click(); await line(p, name).locator('[data-action=change]').click(); };
  const top = p => p.locator('.form-dialog').last(), check = async p => { await top(p).locator('[data-dialog-act=save]').click(); await wait(p); };
  const pickRow = (p, t) => top(p).locator('.choice-option', { hasText: t }).click(), long = 'Wipe down the upstairs bathroom cabinets and mirrors';
  for (const file of ['index.html', 'test.html']) {
    // Not this week: one tap, crossed out, restored
    const p = await page([full, { id: 'Sweep floors', on: 1, minutes: 20, ...late }, { id: long, minutes: 15, ...late }, { id: 'Dust the shelves', on: 3, minutes: 20 }, { id: 'new', minutes: 20 }], {}, file), s0 = await show(p), snap = f => file === 'index.html' ? p.screenshot({ path: `${shots}/${f}.png` }) : null;
    await skip(p, 'Sweep floors'); await wait(p);
    ok(!await dialogs(p) && !await p.locator('.undo-toast').count() && await show(p) === 'full' && await crossed(p) === 'Sweep floors', `${file}: Not this week is one tap, no question, crossed out`);
    ok(await line(p, 'Sweep floors').locator('s').count() === 1 && await line(p, 'Sweep floors').locator('.plan-task-check svg').count() === 1, `${file}: struck through with an X`);
    await line(p, 'Sweep floors').locator('.plan-task-toggle').click(); await snap('crossed-week');
    ok((await line(p, 'Sweep floors').locator('.task-action').allInnerTexts()).join('|') === 'Edit task|Restore task', `${file}: opens to Edit task and Restore task`);
    await line(p, 'Sweep floors').locator('[data-action=restore-task]').click(); await wait(p); ok(await show(p) === s0 && !await crossed(p), `${file}: Restore task`);
    await undo(p); ok(await crossed(p) === 'Sweep floors', `${file}: Undo crosses it out again`);
    await p.evaluate(() => replan()); ok(await crossed(p) === 'Sweep floors' && !/Sweep/.test(await p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(show).join())), `${file}: Re-plan leaves it out`); await undo(p);
    await p.evaluate(() => showView('today')); const t = p.locator('.days-task.crossed', { hasText: 'Sweep floors' }); await snap('crossed-today');
    ok(await t.count() === 1 && await t.locator('.crossed-check:checked').count() === 1 && !await t.locator('.days-task-more').count(), `${file}: on Today, an X in the box`);
    await p.evaluate(() => { const s = document.querySelector('.hide-checked input'); if (s) s.click(); }); ok(!await t.count(), `${file}: Hide checked hides it`); await p.evaluate(() => document.querySelector('.hide-checked input').click());
    await t.locator('.days-task-name').click(); await wait(p); ok(await show(p) === s0, `${file}: a tap on Today restores it`);
    // Change task: her own pick
    await p.evaluate(() => showView('week')); await change(p, 'Sweep floors'); await wait(p); await snap('change-window');
    ok(await top(p).locator('.form-dialog-title').innerText() === 'Change Sweep floors' && (await top(p).locator('[data-change]').allInnerTexts()).join('|') === 'Swap day|Suggest task', `${file}: the window`);
    ok(!(await top(p).locator('.choice-option', { hasText: 'full' }).count()) && await top(p).locator('.choice-option', { hasText: 'Dust' }).locator('.task-day-pill').innerText() === 'Fri', `${file}: not one that is on that day; one on another day shows its day`);
    await check(p); ok(/Pick a task first/.test(await top(p).innerText()) && await show(p) === s0, `${file}: nothing picked`);
    await p.goBack(); await wait(p); ok(!await dialogs(p) && await show(p) === s0, `${file}: Back leaves everything`);
    await line(p, 'Sweep floors').locator('[data-action=change]').click(); await top(p).locator('.tl-search').fill('dust'); ok(await top(p).locator('.choice-option').count() === 1, `${file}: search`);
    await pickRow(p, 'Dust'); await check(p); ok(!await dialogs(p) && await show(p) === 'Dust the shelves full' && !await show(p, 3) && !await crossed(p), `${file}: the picked one moves there; the old one isn't crossed out (${await show(p)})`);
    await p.evaluate(() => replan()); ok(/Dust the shelves/.test(await show(p)) && !/Sweep/.test(await p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(show).join())), `${file}: Re-plan keeps it`);
    await undo(p); await undo(p); ok(await show(p) === s0 && await show(p, 3) === 'Dust the shelves', `${file}: one Undo`);
    // Swap day
    await change(p, 'Sweep floors'); await top(p).locator('[data-change=swap]').click(); await wait(p); await snap('change-swap');
    ok(await top(p).locator('.swap-day').count() === 5 && /Nothing planned/.test(await top(p).locator('.swap-day').first().innerText()), `${file}: the five other days left`);
    await p.goBack(); await wait(p); ok(await dialogs(p) === 1, `${file}: Back returns to the window`); await top(p).locator('[data-change=swap]').click();
    await pickRow(p, 'Dust'); await check(p); await wait(p); ok(!await dialogs(p) && await show(p) === 'Dust the shelves full' && await show(p, 3) === 'Sweep floors', `${file}: they trade days (${await show(p)} / ${await show(p, 3)})`);
    await undo(p); ok(await show(p) === s0 && await show(p, 3) === 'Dust the shelves', `${file}: one Undo`);
    await change(p, 'Sweep floors'); await top(p).locator('[data-change=swap]').click(); await top(p).locator('.swap-day').first().locator('.choice-option').click(); await check(p); await wait(p); ok(await show(p, 2) === 'Sweep floors' && await show(p) === 'full', `${file}: a day with nothing just takes it`); await undo(p);
    // Suggest task
    await change(p, 'Sweep floors'); await top(p).locator('[data-change=suggest]').click(); await wait(p); await snap('change-suggest');
    ok(/Wipe down/.test(await top(p).locator('.suggest-task').innerText()) && /15 min · Last done Nov 1/.test(await top(p).locator('.suggest-task').innerText()), `${file}: the late one first`);
    await top(p).locator('[data-another]').click(); ok(/new/.test(await top(p).locator('.suggest-task').innerText()), `${file}: Another idea`); await check(p); await wait(p);
    ok(!await dialogs(p) && await show(p) === 'full new', `${file}: the check uses it (${await show(p)})`); await undo(p);
    await p.evaluate(() => showView('today')); await p.locator('.days-task', { hasText: 'Sweep floors' }).locator('.days-task-more').click(); await snap('change-today'); await p.locator('.days-task-actions [data-action=change]').click(); await top(p).locator('.tl-search').fill('new'); await pickRow(p, 'new'); await check(p); ok(await show(p) === 'full new', `${file}: the same on Today`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${file}: nothing runs off the side`);
  }
  {
    // S240: grouped by minutes; the group like the replaced task's is open; no day yet comes first.
    const p = await page([full, { id: 'a', on: 1, minutes: 15 }, { id: 'planned', on: 3, minutes: 10, ...late }, { id: 'free', minutes: 15, lastDone: '2026-12-01' }, { id: 'missed', on: 0, minutes: 6, lastDone: '2026-12-02' }, { id: 'tiny', minutes: 5 }, { id: 'mid', minutes: 16 }, { id: 'big', minutes: 60 }, { id: 'huge', minutes: 61 }, { id: 'blank', minutes: 0 }]);
    await change(p, 'a'); await wait(p); const heads = async () => (await top(p).locator('.group-title').allInnerTexts()).join('|'), opened = async () => (await top(p).locator('.change-task-name').allInnerTexts()).map(x => x.split('\n')[0]).join(' ');
    ok(await heads() === '5 minutes or less|6 to 15 minutes|16 to 30 minutes|31 to 60 minutes|Over an hour|No time set', `groups by minutes (${await heads()})`);
    ok(await opened() === 'free missed planned', `the matching one is open, no day yet first (${await opened()})`); await p.screenshot({ path: `${shots}/change-groups.png` });
    ok(await top(p).locator('.change-task-rows .choice-option').nth(1).evaluate(e => getComputedStyle(e).borderImageSource.includes('gradient')), 'straight lines');
    for (const [id, text] of [['5', 'tiny'], ['30', 'mid'], ['60', 'big'], ['more', 'huge'], ['none', 'blank']]) { await top(p).locator(`[data-sec="${id}"]`).click(); ok((await opened()).split(' ').includes(text), `${text} is under ${id}`); }
    await p.goBack(); await wait(p); ok(await p.evaluate(() => { const c = m => ({ minutes: m }); return [openTimeGroup([c(5), c(60)], 20), openTimeGroup([c(0), c(90)], 5), openTimeGroup([c(0)], 5), openTimeGroup([], 5), openTimeGroup([c(0), c(5)], 0), openTimeGroup([c(5), c(30)], 10)].join(' '); }) === '60 more none  none 5', 'no match: the nearest group opens');
  }
  {
    const p = await page([full, { id: 'a', on: 1 }, { id: 'toolong', minutes: 30, ...late }]);
    await change(p, 'a'); await top(p).locator('[data-change=suggest]').click(); ok(/No waiting task fits/.test(await top(p).innerText()) && !await top(p).locator('[data-dialog-act=save]').count(), 'nothing fits: it says so');
  }
  {
    // S241: Fill it uses what an early tick and Not this week left open, and doesn't bring the same task back.
    const p = await page([{ id: 'b', on: 2, minutes: 20 }, { id: 'a', on: 2, minutes: 20 }, { id: 'c', on: 2, minutes: 20 }, { id: 'w1', ...late }, { id: 'w2', ...late }, { id: 'w3', ...late }]);
    await p.evaluate(() => entrySkip(idOf('a'))); await p.evaluate(() => { entryDone(idOf('b')); commitChange('Fill it', d => fillFreed(d, 2, todayString())); });
    ok(await show(p, 2) === 'b* c w1 w2', `ticking one early and Fill it (S238, S241) (${await show(p, 2)})`);
    await p.evaluate(() => replan()); ok(await p.evaluate(() => !appData.week.entries.some(e => e.emptied)) && await crossed(p, 2) === 'a', 'Re-plan uses the room again, and it stays crossed out');
  }
  {
    const p = await page([full, { id: 'gift', on: 1, repeats: false, kind: 'once' }, { id: 'some', repeats: false, kind: 'once', minutes: 10 }, { id: 'due', ...late }, { id: 'apart', ...late, apart: [{ taskId: 'full' }] }, { id: 'tail', ...late, link: { taskId: 'due2', roughly: false, days: 0 } }, { id: 'due2', ...late }, { id: 'off', ...late, paused: true }, { id: 'missed', on: 0, ...late }, { id: 'daily', kind: 'always' }]);
    const r = await p.evaluate(() => { const a = clone(appData), id = idOf('gift'); leaveOut(a, id, '2026-12-30'); return { s: replaceChoices(appData, a, [id], 1, '2026-12-30').map(c => c.taskId).join(' '), p: pickChoices(appData, 1, '2026-12-30').map(c => c.taskId).sort().join(' ') }; });
    ok(r.s === 'due missed some', `suggests due ones, one missed yesterday, then a one-time one (${r.s})`); ok(r.p === 'apart due due2 missed some tail', `her own pick: everything but daily, paused and that day's own (${r.p})`);
    await skip(p, 'gift'); await wait(p); ok(await crossed(p) === 'gift' && await p.evaluate(() => appData.week.entries.find(e => e.taskId === 'gift').moveTo) === '2027-01-05', 'a one-time task: crossed out, set for next week');
    await p.evaluate(() => restoreCrossed([appData.week.entries.find(e => e.taskId === 'gift').id])); ok(await show(p) === 'full gift' && await p.evaluate(() => !appData.week.entries.some(e => e.moveTo)), 'restored: no longer set for next week');
    await skip(p, 'gift'); await p.clock.setFixedTime(new Date('2027-01-05T09:00:00')); await p.reload(); await p.evaluate(() => showView('week')); ok(/gift/.test(await show(p, 0)) && !await p.evaluate(() => appData.week.entries.some(e => e.crossed)), `next week it is back, not crossed out (${await show(p, 0)})`);
  }
  {
    // One-time tasks: a swap to one, then done elsewhere; deleting and finishing take the crossed-out line away.
    const p = await page([full, { id: 'a', on: 1 }, { id: 'b', on: 1 }, { id: 'gift', on: 4, repeats: false, kind: 'once' }]);
    await change(p, 'a'); await top(p).locator('.tl-search').fill('gift'); await pickRow(p, 'gift'); await check(p); ok(await show(p) === 'b full gift' && !await show(p, 4), `a one-time task moves there (${await show(p)})`);
    await skip(p, 'b'); await wait(p); await p.evaluate(() => commitChange('x', d => { scheduleTurn(d, 'b', '2027-01-02', '2026-12-30'); })); ok(!await crossed(p), 'planned again on another day: no crossed-out line left');
    await undo(p); ok(await crossed(p) === 'b', 'Undo brings it back'); await p.evaluate(() => commitChange('x', d => { d.tasks.find(t => t.id === 'b').paused = true; })); ok(!await crossed(p), 'paused: gone');
  }
  {
    // Steps together, and a linked task that goes along.
    const p = await page([{ id: 'k', on: 1, parts: [{ id: 's1', name: 'Counter', minutes: 10, lastDone: null }, { id: 's2', name: 'Stove', minutes: 10, lastDone: null }], minutes: 20 }, { id: 'long', minutes: 40, ...late }, { id: 'x', on: 3, minutes: 60 }]);
    const keys = await p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'k').map(e => 'e:' + e.id));
    await p.evaluate(k => stepsAct('skip', k), keys); ok(await crossed(p) === 'k' && !await show(p), 'all steps: one crossed-out line'); await p.evaluate(() => { showView('today'); }); await p.locator('.days-task.crossed .days-task-name').click(); await wait(p); ok(await show(p) === 'k/s1 k/s2', 'both steps come back');
    await p.evaluate(k => stepsAct('change', k), keys); await top(p).locator('[data-change=swap]').click(); await pickRow(p, 'x'); await check(p); await wait(p); ok(await show(p) === 'x' && await show(p, 3) === 'k/s1 k/s2', 'all steps swap days'); await undo(p);
    await p.evaluate(k => stepsAct('change', k), keys); await top(p).locator('.tl-search').fill('long'); await pickRow(p, 'long'); await check(p); ok(await show(p) === 'long' && !await crossed(p), 'all steps go, one task comes');
    const q = await page([{ id: 'sweep', on: 1, minutes: 30 }, { id: 'mop', on: 1, minutes: 30, link: { taskId: 'sweep', roughly: false, days: 0 } }, { id: 'both', minutes: 60, ...late }]);
    await q.evaluate(() => entrySkip(idOf('sweep'))); ok(await crossed(q) === 'sweep mop', 'the linked task is crossed out too'); await q.evaluate(() => restoreCrossed([appData.week.entries.find(e => e.taskId === 'sweep').id])); ok(await show(q) === 'mop sweep', 'and restored with it');
    await q.evaluate(() => openChangeTask([idOf('sweep')])); await top(q).locator('[data-change=suggest]').click(); ok(/both/.test(await top(q).innerText()), 'the linked task’s time counts as free'); await check(q); await wait(q); ok(await show(q) === 'both', 'both go');
  }
  {
    // S235: a one-time task that goes by steps comes one step at a time; its own line can be swapped and crossed out.
    const p = await page([full, { id: 'a', on: 1 }, { id: 'c', on: 3 }, { id: 'big', repeats: false, kind: 'once', bySteps: true, minutes: 40, parts: [{ id: 'p1', name: 'Part 1', minutes: 20, lastDone: null }, { id: 'p2', name: 'Part 2', minutes: 20, lastDone: null }] }]);
    await change(p, 'a'); await top(p).locator('.tl-search').fill('big'); ok(await top(p).locator('.choice-option').count() === 1 && /Part 1/.test(await top(p).locator('.choice-option').innerText()), 'a split one-time task: its next part'); await pickRow(p, 'big'); await check(p); ok(await show(p) === 'big/p1 full', `one part goes there (${await show(p)})`);
    await change(p, 'big'); await top(p).locator('[data-change=swap]').click(); await pickRow(p, 'c'); await check(p); await wait(p); ok(await show(p) === 'c full' && await show(p, 3) === 'big/p1', `the part swaps days (${await show(p, 3)})`);
    await p.evaluate(() => entrySkip(appData.week.entries.find(e => e.partId === 'p1' && !e.skipped).id)); ok(await crossed(p, 3) === 'big' && !await show(p, 3), 'the part is crossed out'); await p.evaluate(() => restoreCrossed([appData.week.entries.find(e => e.partId === 'p1' && e.crossed).id])); ok(await show(p, 3) === 'big/p1', 'and restored');
  }
  {
    // A past day lists it under Not this week.
    const p = await page([{ id: 'a', on: 1 }, { id: 'b', on: 1 }, { id: 'c', on: 3 }]); await p.evaluate(() => { entryDone(idOf('a')); entrySkip(idOf('b')); });
    await p.goto(`${base}/test.html`); await p.clock.setFixedTime(new Date('2026-12-31T09:00:00')); await p.reload(); await p.evaluate(() => { noteBackup({ asked: '2026-12-31' }); showView('week'); toggleDone('2026-12-30'); });
    const past = await p.locator('.day-card[data-day="1"]').innerText(); ok(/1 of 1 task completed/.test(past) && /Not this week\s*b/i.test(past), `a past day (${past.replace(/\s+/g, ' ')})`);
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
