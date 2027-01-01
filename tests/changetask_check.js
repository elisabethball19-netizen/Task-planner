/* S236, S240 Change task (js/changetask.js; `pickChoices`, `changeTask`, `swapDays`, `swapLines`, `replaceChoices` in js/plan.js) and S237 Not this week
   crosses a task out, to restore (`leaveOut`, `isCrossed`, `restoreLines` in js/plan.js, `withCrossed`, `crossedLine` in js/week.js).
   Fixed clock: Wednesday Dec 30, her week starts on Tuesday. Run from the repo root: node tests/changetask_check.js */
require('./no_holidays');   // S341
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
    await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); /* Not this week open (S260) */ await p.addInitScript(() => addEventListener('DOMContentLoaded', () => { const has = openDone.has.bind(openDone); openDone.has = k => String(k).startsWith('out|') || has(k); })); await p.goto(`${base}/${file}`);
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
  const pickRowIn = async (p, t) => { const row = top(p).locator('.choice-option', { hasText: t }), sec = top(p).locator('[data-sec][aria-expanded=false]'); while (!await row.count() && await sec.count()) await sec.first().click(); await row.click(); };
  const pickRow = (p, t) => top(p).locator('.choice-option', { hasText: t }).click(), long = 'Wipe down the upstairs bathroom cabinets and mirrors';
  for (const file of ['index.html', 'test.html']) {
    // Not this week: one tap, crossed out, restored
    const p = await page([full, { id: 'Sweep floors', on: 1, minutes: 20, ...late }, { id: long, minutes: 15, ...late }, { id: 'Dust the shelves', on: 3, minutes: 20 }, { id: 'new', minutes: 20 }], {}, file), s0 = await show(p), snap = f => file === 'index.html' ? p.screenshot({ path: `${shots}/${f}.png` }) : null;
    await skip(p, 'Sweep floors'); await wait(p);
    ok(!await dialogs(p) && !await p.locator('.undo-toast').count() && await show(p) === 'full' && await crossed(p) === 'Sweep floors', `${file}: Not this week is one tap, no question, crossed out`);
    ok(await line(p, 'Sweep floors').locator('s').count() === 0 && await line(p, 'Sweep floors').locator('.plan-task-minutes').innerText().then(x => /min/.test(x)) && await p.locator('[data-date^="out|"]').innerText() === 'Not this week (1)' && await line(p, 'Sweep floors').locator('.plan-task-title svg').count() === 0 && await line(p, 'Sweep floors').locator('.plan-task-title').evaluate(e => getComputedStyle(e).color + getComputedStyle(e).fontStyle + getComputedStyle(e).textDecorationLine) === 'rgb(74, 85, 99)normalnone', `${file}: letters as in Completed, no X, no line through (S280, S288)`);
    await line(p, 'Sweep floors').locator('.plan-task-toggle').click(); await snap('crossed-week');
    ok((await line(p, 'Sweep floors').locator('.task-action').allInnerTexts()).join('|') === 'Edit task|Restore task|Notes|Tags', `${file}: opens to Edit task and Restore task`);
    await line(p, 'Sweep floors').locator('[data-action=restore-task]').click(); await wait(p); ok(await show(p) === s0 && !await crossed(p), `${file}: Restore task`);
    await undo(p); ok(await crossed(p) === 'Sweep floors', `${file}: Undo crosses it out again`);
    await p.evaluate(() => replan()); ok(await crossed(p) === 'Sweep floors' && !/Sweep/.test(await p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(show).join())), `${file}: Re-plan leaves it out`); await undo(p);
    await p.evaluate(() => showView('today')); const t = p.locator('.days-task.crossed', { hasText: 'Sweep floors' }); await snap('crossed-today');
    ok(await t.count() === 1 && await t.locator('.crossed-check:checked').evaluate(e => getComputedStyle(e).backgroundImage.includes('M7 7l10') + getComputedStyle(e).borderTopColor) === 'truergb(68, 68, 68)' && await t.locator('.days-task-name').evaluate(e => getComputedStyle(e).color + getComputedStyle(e).fontStyle + getComputedStyle(e).textDecorationLine) === 'rgb(36, 36, 36)normalnone' && !/Not this week/.test(await t.innerText()) && await p.locator('.days-out .days-group-label').innerText() === 'NOT THIS WEEK' && !await t.locator('.days-task-more').count(), `${file}: on Today, its own section, regular letters, an X in the box (S259) ${await t.locator('.days-task-name').evaluate(e => getComputedStyle(e).color + getComputedStyle(e).fontStyle)}`);
    await p.evaluate(() => { const s = document.querySelector('.hide-checked input'); if (s) s.click(); }); ok(!await t.count(), `${file}: Hide checked hides it`); await p.evaluate(() => document.querySelector('.hide-checked input').click());
    await t.locator('.done-check').click(); await wait(p); ok(await show(p) === s0, `${file}: a tap on Today restores it`);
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
    ok(/new/.test(await top(p).locator('.suggest-task').innerText()), `${file}: the one as long first (S247)`);
    await top(p).locator('[data-another]').click(); ok(/Wipe down/.test(await top(p).locator('.suggest-task').innerText()) && /15 min · Last done Nov 1/.test(await top(p).locator('.suggest-task').innerText()), `${file}: Another idea`); await top(p).locator('[data-another]').click(); await check(p); await wait(p);
    ok(!await dialogs(p) && await show(p) === 'full new', `${file}: the check uses it (${await show(p)})`); await undo(p);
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
    await p.evaluate(k => stepsAct('skip', k), keys); ok(await crossed(p) === 'k' && !await show(p), 'all steps: one crossed-out line'); await p.evaluate(() => { showView('today'); }); await p.locator('.days-task.crossed .done-check').click(); await wait(p); ok(await show(p) === 'k/s1 k/s2', 'both steps come back');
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
  // S244: Next week. pv: the preview's days; nx: crossed out there; go: the days pass to the next week.
  const pv = p => p.evaluate(() => { const n = previewNextWeek(appData, todayString()); return n.entries.filter(e => !e.skipped).map(e => `${e.taskId}${e.partId ? '/' + e.partId : ''}@${e.day}`).sort().join(' '); });
  const nx = p => p.evaluate(() => { const n = previewNextWeek(appData, todayString()); return [0, 1, 2, 3, 4, 5, 6].flatMap(d => withCrossed(d, n).filter(x => x.crossed).map(x => `${x.taskId}@${d}`)).join(' '); });
  const go = async p => { await p.clock.setFixedTime(new Date('2027-01-05T09:00:00')); await p.reload(); await p.evaluate(() => noteBackup({ asked: '2027-01-05' })); await p.evaluate(() => showView('week')); await wait(p); return p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].flatMap(d => withCrossed(d).map(e => (e.crossed ? 'x:' : '') + e.taskId + (e.partId ? '/' + e.partId : '') + '@' + d)).sort().join(' ')); };
  const on = d => '2027-01-' + String(5 + d).padStart(2, '0'), pin = (id, days, x = {}) => ({ id, kind: 'pinned', days, pinnedDay: days[0], every: 1, unit: 'week', ...x });
  const week2 = [pin('Take out the big trash and recycling bins', [2]), pin('Sweep floors', [2]), pin('Dust the shelves', [4]), { id: long, minutes: 15, lastDone: '2026-12-29' }];
  for (const file of ['index.html', 'test.html']) {
    const p = await page(week2, {}, file), nline = name => p.locator('.plan-task', { hasText: name }).first(), snap = f => file === 'index.html' ? p.screenshot({ path: `${shots}/${f}.png` }) : null;
    await p.locator('.week-selector [data-week-tab="1"]').click(); const s0 = await pv(p);
    await nline('Sweep').locator('.plan-task-toggle').click(); await nline('Sweep').locator('[data-action=skip]').click(); await wait(p);
    ok(await nx(p) === 'Sweep floors@1' && !/Sweep/.test(await pv(p)) && /Not next week \(1\)/.test(await p.locator('[data-date^="out|"]').innerText()), `${file}: Not next week crosses it out on its day (${await nx(p)})`);
    await nline('Sweep').locator('.plan-task-toggle').click(); await snap('next-crossed'); ok((await nline('Sweep').locator('.task-action').allInnerTexts()).join('|') === 'Edit task|Restore task|Notes|Tags', `${file}: Edit task, Restore task`);
    await nline('Sweep').locator('[data-action=restore-task]').click(); await wait(p); ok(await pv(p) === s0 && !await nx(p), `${file}: restored, all as before`); await undo(p); ok(await nx(p) === 'Sweep floors@1', `${file}: Undo`); await undo(p); ok(await pv(p) === s0, `${file}: Undo again`);
    const open = async () => { if (!await nline('Sweep').evaluate(e => e.classList.contains('open'))) await nline('Sweep').locator('.plan-task-toggle').click(); await nline('Sweep').locator('[data-action=change]').click(); await wait(p); };
    await open(); await snap('next-change'); ok(/^(?!.*Soon)/s.test(await top(p).innerText()), `${file}: the window`);
    await top(p).locator('.tl-search').fill('Wipe'); await pickRow(p, 'Wipe'); await check(p); ok(new RegExp(long + '@1').test(await pv(p)) && !/Sweep/.test(await pv(p)) && !await nx(p), `${file}: her own pick is there, the old one gone and not crossed out (${await pv(p)})`); await undo(p); ok(await pv(p) === s0, `${file}: one Undo`);
    await open(); await top(p).locator('[data-change=swap]').click(); await wait(p); await snap('next-swap'); ok(await top(p).locator('.swap-day').count() === 6, `${file}: all six other days`);
    await pickRow(p, 'Dust'); await check(p); await wait(p); ok(/Dust the shelves@1/.test(await pv(p)) && /Sweep floors@3/.test(await pv(p)) && !await dialogs(p), `${file}: they trade days (${await pv(p)})`);
    ok(await p.evaluate(() => document.querySelector('.view-page-title').textContent) === 'Next Week’s Tasks', `${file}: still on Next week`);
    const kept = await pv(p); await p.evaluate(() => previewSkip('Take out the big trash and recycling bins::2027-01-06')); const real = await go(p); ok(/Dust the shelves@1/.test(real) && /Sweep floors@3/.test(real) && /x:Take out the big trash and recycling bins@1/.test(real), `${file}: still so when the week starts (${real})`);
  }
  {
    // Coming up shows it too; a tap restores.
    const p = await page(week2); await p.clock.setFixedTime(new Date('2027-01-02T09:00:00')); await p.reload(); await p.evaluate(() => { noteBackup({ asked: '2027-01-02' }); previewSkip('Sweep floors::2027-01-06'); showView('today'); });
    await p.locator('.coming-grid button').nth(3).click(); await wait(p); const row = p.locator('.coming-day .days-task.crossed', { hasText: 'Sweep' }); ok(await row.count() === 1, 'crossed out under Coming up'); await row.locator('.done-check').click(); await wait(p); ok(!await nx(p) && /Sweep floors@1/.test(await pv(p)), 'a tap restores it');
  }
  // S266 (her ask 2026-12-30 2:38 PM): several tasks of one day for one longer one. Total, another day starts over, one Undo; the same on Next week.
  for (const file of ['index.html', 'test.html']) {
    const seed = [full, { id: 'Clean the fridge', on: 1, minutes: 20, ...late }, { id: 'Change towels', on: 3, minutes: 10 }, { id: 'Mop floors', on: 3, minutes: 10 }, { id: long, on: 3, minutes: 5 }, { id: 'Tidy the entry and the coat closet by the garage door', on: 4, minutes: 10 }, { id: 'Dust living areas', on: 4, minutes: 15 }, { id: 'Water the plants', on: 4, minutes: 5 }, { id: 'Wash bedding', on: 5, minutes: 20 }];
    const p = await page(seed, {}, file), snap = f => file === 'index.html' ? p.screenshot({ path: `${shots}/${f}.png` }) : null, week = () => p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(show).join('|')), w0 = await week(), total = async () => await top(p).locator('.pick-foot').isVisible() ? (await top(p).locator('.pick-foot').innerText()).trim() : '', on = () => top(p).locator('.pick-check:checked').count();
    await change(p, 'Clean the fridge'); await top(p).locator('[data-change=swap]').click(); await wait(p); ok(await total() === '' && !await on(), `${file}: S266 nothing picked yet`); await snap('several-none');
    await check(p); ok(/Pick a day first/.test(await top(p).innerText()) && await week() === w0, `${file}: S266 the check needs a pick`);
    await pickRow(p, 'Dust living'); ok(await total() === '1 picked, 15 min for Clean the fridge (20 min)', `${file}: S266 one`); await pickRow(p, 'Change towels'); ok(await total() === '1 picked, 10 min for Clean the fridge (20 min)' && await on() === 1, `${file}: S266 another day starts over`);
    await pickRow(p, 'Mop floors'); ok(await total() === '2 picked, 20 min for Clean the fridge (20 min)', `${file}: S266 the total`); await snap('several-two');
    await pickRow(p, 'Mop floors'); ok(await total() === '1 picked, 10 min for Clean the fridge (20 min)', `${file}: S266 a second tap takes one off`); await pickRow(p, 'Mop floors');
    await top(p).locator('.form-dialog-body').evaluate(b => b.scrollTop = b.scrollHeight); await wait(p); await snap('several-scrolled'); ok(await top(p).locator('.pick-total').isVisible(), `${file}: S266 the total stays in sight`);
    await top(p).locator('.choice-option', { hasText: 'Nothing planned' }).first().click(); ok(/moves to \w+day\.$/.test(await total()) && await on() === 1, `${file}: S266 an empty day by itself (${await total()})`); await pickRow(p, 'Change towels'); await pickRow(p, 'Mop floors');
    await check(p); await wait(p); ok(!await dialogs(p) && await show(p) === 'Change towels Mop floors full' && await show(p, 3) === `Clean the fridge ${long}`, `${file}: S266 both go to its day (${await week()})`);
    await undo(p); ok(await week() === w0, `${file}: S266 one Undo`);
    ok(await p.evaluate(() => { const d = appData.settings; d.showMinutes = false; return true; }), 'minutes off'); await change(p, 'Clean the fridge'); await top(p).locator('[data-change=swap]').click(); await pickRow(p, 'Change towels'); await pickRow(p, 'Mop floors'); ok(await total() === '2 picked for Clean the fridge', `${file}: S266 no minutes when they are hidden (${await total()})`);
  }
  {
    // Picks that are linked move once; Next week does the same.
    const p = await page([{ id: 'big', on: 1, minutes: 20 }, { id: 'lead', on: 3, minutes: 10 }, { id: 'along', on: 3, minutes: 10, link: { taskId: 'lead', days: 0 } }, { id: 'also', on: 3, minutes: 5 }]);
    for (const order of [['lead', 'along'], ['along', 'lead'], ['also', 'along', 'lead']]) { await p.evaluate(o => commitChange('x', d => swapLines(d, [idOf('big')], o.map(idOf), 3, todayString())), order); ok(await show(p) === order.slice().sort().join(' ') && /big/.test(await show(p, 3)), `S266 linked picks ${order}: ${await show(p)} | ${await show(p, 3)}`); await undo(p); }
    const kinds = [pin('big', [2]), pin('a', [4]), { id: 'k', kind: 'pinned', days: [4], pinnedDay: 4, unit: 'week', parts: [{ id: 's1', name: 'A', minutes: 5 }, { id: 's2', name: 'B', minutes: 5 }] }, pin('lead', [4]), { id: 'along', unit: 'week', lastDone: '2026-12-20', minutes: 10, link: { taskId: 'lead', roughly: false, days: 0 } }, { id: 'dated', repeats: false, kind: 'once', dueDate: '2027-01-08' }];
    const q = await page(kinds, { own: 120 }), s0 = await pv(q);
    const days = await q.evaluate(() => { const n = previewNextWeek(appData, todayString()); return [n.weekStart, ...['big', 'a', 'k', 'lead', 'along', 'dated'].map(t => n.entries.find(e => e.taskId === t)?.day)]; });
    ok(days.join() === '2027-01-05,1,3,3,3,3,3', `S266 next week as meant (${days})`);
    const all = [['a', [null]], ['k', ['s1', 's2']], ['along', [null]], ['lead', [null]], ['dated', [null]]].map(([taskId, parts]) => ({ taskId, parts }));
    for (const list of [all, all.slice().reverse(), all.slice(0, 2)]) {
      await q.evaluate(([list, a, b]) => commitChange('x', d => swapNext(d, 'big', [null], a, list, b, todayString())), [list, on(1), on(3)]);
      const want = x => list.every(o => o.parts.every(r => x.includes(`${o.taskId}${r ? '/' + r : ''}@1`) && !x.includes(`${o.taskId}${r ? '/' + r : ''}@3`))) && x.includes('big@3') && !x.includes('big@1'), now = await pv(q); ok(want(now), `S266 next week: all go to its day (${now})`);
      ok(await q.evaluate(() => { const k = appData.week.entries.filter(e => e.moveTo).map(e => e.taskId + e.partId); return new Set(k).size === k.length; }), 'S266 none is kept twice');
      await undo(q); ok(await pv(q) === s0, 'S266 one Undo on Next week');
    }
    const line = q.locator('.plan-task', { hasText: 'big' }).first();
    await q.locator('.week-selector [data-week-tab="1"]').click(); await line.locator('.plan-task-toggle').click(); await line.locator('[data-action=change]').click(); await wait(q); await top(q).locator('[data-change=swap]').click(); await pickRow(q, 'dated'); await pickRow(q, 'lead'); await top(q).locator('[data-dialog-act=save]').click(); await wait(q); await wait(q);
    const now = await pv(q); ok(/dated@1/.test(now) && /lead@1/.test(now) && /along@1/.test(now) && /big@3/.test(now) && /a@3/.test(now), `S266 next week in the window (${now})`); await undo(q); ok(await pv(q) === s0, 'S266 its Undo');
  }
  // S266, her Yes 2:40 PM: several tasks can take one's place too, from any group. S267: 'Some other week / Soon' only after a pick.
  for (const file of ['index.html', 'test.html']) {
    const p = await page([full, { id: 'Clean the fridge', on: 1, minutes: 20, ...late }, { id: 'Change towels', minutes: 10, ...late }, { id: 'Mop floors', minutes: 10, on: 3, parts: [{ id: 'k', name: 'Kitchen', minutes: 10 }, { id: 'b', name: 'Bathrooms', minutes: 10 }] }, { id: long, minutes: 5, lastDone: '2026-12-10' }, { id: 'once', repeats: false, kind: 'once', minutes: 25 }], {}, file), snap = f => file === 'index.html' ? p.screenshot({ path: `${shots}/${f}.png` }) : null, week = () => p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(show).join('|')), w0 = await week(), foot = async () => (await top(p).locator('.pick-foot').allInnerTexts()).join('').trim();
    await change(p, 'Clean the fridge'); await wait(p); ok(!await top(p).locator('[data-goes]').count() && !await top(p).locator('.pick-foot').isVisible() && /Or pick one or more tasks to replace Clean the fridge \(20 min\)\./.test(await top(p).innerText()), `${file}: S267 nothing asked at the top`); await snap('repl-none');
    await top(p).locator('[data-change=swap]').click(); await wait(p); ok(!await top(p).locator('[data-goes]').count(), `${file}: S267 never in Swap day`); await p.goBack(); await wait(p);
    await pickRowIn(p, 'Change towels'); ok(/^Move Clean the fridge to:\s+Some other week\s+Soon$/.test(await foot()), `${file}: S267 asked now (${await foot()})`);
    await pickRowIn(p, 'Mop floors: Kitchen'); await wait(p); ok(!/picked/.test(await foot()) && await top(p).locator('.choice-option.selected').count() === 2, `${file}: S268 two picked, no total here`); await snap('repl-two');
    await top(p).locator('.tl-search').fill('once'); await pickRow(p, 'once'); ok(await top(p).locator('.choice-option.selected').count() === 1, `${file}: S266 picks stay while searching`); await pickRow(p, 'once'); await top(p).locator('[data-goes=soon]').click(); await top(p).locator('.tl-search').fill(''); ok(await top(p).locator('[data-goes=soon]').getAttribute('aria-pressed') === 'true' && await top(p).locator('.choice-option.selected').count() === 2, `${file}: S266 both still picked`);
    await pickRowIn(p, 'Mop floors: Kitchen'); await pickRowIn(p, 'Change towels'); ok(!await top(p).locator('.pick-foot').isVisible(), `${file}: S267 gone when nothing is picked`); await pickRowIn(p, 'Change towels'); await pickRowIn(p, 'Mop floors: Kitchen'); ok(await top(p).locator('[data-goes=soon]').getAttribute('aria-pressed') === 'true', `${file}: her choice is kept`);
    await check(p); await wait(p); ok(!await dialogs(p) && await show(p) === 'Change towels Mop floors/k full' && await show(p, 3) === 'Mop floors/b' && (await week()).split('|').slice(2).some(x => x.includes('fridge')), `${file}: S266 both take its place, it goes on another day (${await week()})`);
    await undo(p); ok(await week() === w0, `${file}: S266 one Undo`);
    await change(p, 'Clean the fridge'); await top(p).locator('[data-change=suggest]').click(); await wait(p); ok(await top(p).locator('[data-goes=off]').getAttribute('aria-pressed') === 'true', `${file}: S267 in Suggest task`); await snap('repl-suggest');
  }
  {
    // Linked replacements are each there once, whichever is picked first; the same on Next week, and when it starts.
    const list = [['lead', null], ['along', null], ['k', 's1'], ['once', null]].map(([taskId, partId]) => ({ taskId, partId }));
    const kinds = [pin('big', [2]), pin('lead', [4]), { id: 'along', unit: 'week', lastDone: '2026-12-20', minutes: 10, link: { taskId: 'lead', roughly: false, days: 0 } }, { id: 'k', lastDone: '2026-12-20', minutes: 10, parts: [{ id: 's1', name: 'A', minutes: 5, lastDone: '2026-12-20' }, { id: 's2', name: 'B', minutes: 5, lastDone: '2026-12-20' }] }, { id: 'once', repeats: false, kind: 'once', minutes: 10 }];
    for (const order of [list, list.slice().reverse()]) {
      const p = await page([{ ...kinds[0], on: 1 }, { ...kinds[1], on: 3 }, { ...kinds[2], on: 3 }, ...kinds.slice(3)], { own: 120 }), s1 = await show(p); await p.evaluate(o => commitChange('x', d => changeTask(d, [idOf('big')], o, 1, todayString())), order);
      ok(await show(p) === 'along k/s1 lead once' && !/lead|along/.test(await show(p, 3)), `S266 replacing with linked ones (${await show(p)} | ${await show(p, 3)})`); await undo(p); ok(await show(p) === s1, 'S266 Undo');
      const q = await page(kinds, { own: 120 }), s0 = await pv(q); await q.evaluate(([o, d]) => commitChange('x', x => changeNext(x, 'big', [null], d, o, todayString())), [order, on(1)]);
      const has = x => ['lead', 'along', 'k/s1', 'once'].every(t => x.split(' ').filter(y => y.startsWith(t + '@')).join() === t + '@1') && !/ big@/.test(' ' + x); ok(has(await pv(q)), `S266 on Next week (${s0} -> ${await pv(q)})`);
      const raw = await go(q); ok(has(raw.replace(/\S+@0 ?/g, '')), `S266 when it starts (${raw})`);
    }
  }
  {
    // Every kind: left out and restored there; left out and there when the week starts, then restored; swapped; replaced.
    const kinds = [{ id: 'z', on: 1, minutes: 5 }, pin('s', [2]), { id: 'm', lastDone: '2026-12-04', minutes: 10 }, { id: 'w', unit: 'week', lastDone: '2026-12-30', minutes: 10 }, { id: 'k', lastDone: '2026-12-04', minutes: 20, parts: [{ id: 's1', name: 'A', minutes: 10, lastDone: '2026-12-04' }, { id: 's2', name: 'B', minutes: 10, lastDone: '2026-12-04' }] },
      { id: 'dated', repeats: false, kind: 'once', dueDate: '2027-01-08' }, { id: 'idle', repeats: false, kind: 'once', minutes: 10 }, { id: 'swe', kind: 'pinned', days: [5], pinnedDay: 5, unit: 'week' }, { id: 'mop', unit: 'week', lastDone: '2026-12-20', minutes: 10, link: { taskId: 'swe', roughly: false, days: 1 } }, pin('other', [6])];
    const bad = [], start = async (p, at0) => (await go(p)).replace(at0 ? '' : /\b(s|swe|other)@0 ?/g, '');   // @0: this week's set-day turns, missed in the test, come along to the new week
    for (const what of ['m', 'w', 's', 'k', 'dated', 'idle', 'swe']) {
      const p = await page(kinds, { own: 120 }), s0 = await pv(p), at = await p.evaluate(t => { const n = previewNextWeek(appData, todayString()), l = n.entries.filter(e => e.taskId === t); return l.length ? { d: l[0].day, parts: l.filter(e => e.day === l[0].day).map(e => e.partId) } : null; }, what);
      if (!at) { bad.push(`${what}: not on next week (${s0})`); continue; }
      const still = x => at.parts.some(q => x.split(' ').some(y => y.startsWith(`${what}${q ? '/' + q : ''}@`)));
      const raw = await p.evaluate(() => JSON.stringify(appData)), load = () => p.evaluate(raw => { appStorage.write(DATA_KEY, JSON.parse(raw)); loadData(); undoStack = []; renderView(); }, raw), arg = [what, at.parts, on(at.d)];
      const skipIt = () => p.evaluate(([t, ps, d]) => commitChange('x', x => skipPreview(x, t, ps, d, todayString())), arg);
      await skipIt(); const c = await nx(p), hidden = await pv(p); if (!c.includes(`${what}@${at.d}`) || hidden.includes(`${what}@${at.d}`)) bad.push(`${what} left out: ${c} / ${hidden}`); if (what === 'swe' && !c.includes('mop')) bad.push('mop did not go along: ' + c);
      await p.evaluate(t => { const n = previewNextWeek(appData, todayString()); restoreCrossed([0, 1, 2, 3, 4, 5, 6].flatMap(d => withCrossed(d, n)).find(x => x.crossed && x.taskId === t).ids); }, what); if (await pv(p) !== s0 || await nx(p)) bad.push(`${what} restored: ${await pv(p)} instead of ${s0}; ${await nx(p)}`);
      await load(); await p.evaluate(([t, ps, d]) => commitChange('x', x => swapNext(x, t, ps, d, [{ taskId: 'other', parts: [null] }], '2027-01-10', todayString())), arg);
      { const now = await pv(p); if (at.d !== 5 && !(now.includes('other@' + at.d) && at.parts.every(q => now.includes(`${what}${q ? '/' + q : ''}@5`)))) bad.push(`${what} swapped: ${now}`); await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); const r = await start(p, !at.d); if (at.d !== 5 && !(r.includes('other@' + at.d) && at.parts.every(q => r.includes(`${what}${q ? '/' + q : ''}@5`)))) bad.push(`${what} swapped, week started: ${r}`); await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); }
      await load(); await p.evaluate(([t, ps, d]) => commitChange('x', x => changeNext(x, t, ps, d, { taskId: 'other', partId: null }, todayString())), arg);
      { const now = await pv(p); if (!now.includes('other@' + at.d) || still(now) || await nx(p)) bad.push(`${what} replaced: ${now} | ${await nx(p)}`); const r = await start(p, !at.d); if (!r.includes('other@' + at.d) || still(r)) bad.push(`${what} replaced, week started: ${r}`); await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); }
      await load(); await skipIt(); { const r = await start(p, !at.d); if (!r.includes(`x:${what}`)) bad.push(`${what} left out, week started: ${r}`); await p.evaluate(t => restoreCrossed([0, 1, 2, 3, 4, 5, 6].flatMap(d => withCrossed(d)).find(x => x.crossed && x.taskId === t).ids), what);
        const back = await p.evaluate(([t, ps, d]) => appData.week.entries.filter(e => e.taskId === t && !e.skipped && ps.includes(e.partId) && (e.day || d === '2027-01-05')).map(e => e.day).join() + '|' + appData.week.entries.filter(e => e.taskId === t && e.moveTo).length + '|' + (previewNextWeek(appData, todayString()).entries.filter(e => e.taskId === t && !isRepeating(findTask(t))).length), arg); if (back !== at.parts.map(() => at.d).join() + '|0|0') bad.push(`${what} restored in its week: ${back}`); }
      await p.close();
    }
    ok(!bad.length, `seven kinds of task on Next week: left out, restored, swapped, replaced, and all again once the week starts${bad.map(x => '\n   ' + x).join('')}`);
  }
  {
    // Suggest: what is planned this week or waiting isn't offered; ones with a day this week show it.
    const p = await page([pin('a', [2]), { id: 'busy', on: 3, ...late }, { id: 'left', lastDone: '2026-12-09', minutes: 200 }, { id: 'idle', repeats: false, kind: 'once', minutes: 60 }], { own: 60 });
    const r = await p.evaluate(() => { const T = todayString(), sim = previewData(appData, T), l = sim.week.entries.filter(e => e.taskId === 'a'); return { ideas: nextIdeas(appData, sim, l.map(e => e.id), l[0].day, T).map(c => c.taskId).join(' '), on: nextChoices(appData, sim, l[0].day, T).map(c => `${c.taskId}:${c.on || ''}`).join(' ') }; });
    ok(!/busy/.test(r.ideas), `not suggested: one planned this week (${r.ideas})`); ok(/busy:2027-01-01/.test(r.on), `its day shows (${r.on})`);
    await p.evaluate(() => { const T = todayString(); commitChange('x', d => changeNext(d, 'a', [null], '2027-01-06', { taskId: 'busy', partId: null }, T)); }); ok(/busy@1/.test(await pv(p)) && !await show(p, 3), 'picking it moves it there');
  }
  {
    // S245: the day laterSpot finds for a task with no day (Sometime this week), today having no time. Friday (day 3) is the day with room, else one About every task makes room; Must get done, set days, picked, linked and done ones stay.
    const noDay = p => p.evaluate(() => { window.noDay = id => { const d = clone(appData), T = todayString(); d.settings.dayTimes.minutes[weekdayOf(T)] = 0; d.week.entries.find(e => e.id === idOf(id)).day = -1; return laterSpot(d, [idOf(id)], T); }; });
    const spot = async (p, id) => (await noDay(p), p.evaluate(id => { const s = noDay(id); return s && `${daysBetween(appData.week.weekStart, s.date)}${s.take ? ' for ' + s.take.taskId : ''}`; }, id));
    const old = '2026-11-20', week = (x = {}) => [{ id: 'a', on: 1, minutes: 30, lastDone: old }, { id: 'thu', on: 2, minutes: 60, lastDone: '2026-10-01', ...x.thu }, { id: 'fri', on: 3, minutes: 50, lastDone: '2026-11-25', ...x.fri }, { id: 'sat', on: 4, minutes: 60, lastDone: '2026-10-01', ...x.sat }, { id: 'sun', on: 5, minutes: 60, lastDone: '2026-10-01', ...x.sun }, { id: 'last', on: 6, minutes: 60, lastDone: '2026-10-01', ...x.last }];
    let p = await page(week({ fri: { minutes: 20 } })); ok(await spot(p, 'a') === '3', `a day with room comes first (${await spot(p, 'a')})`);
    p = await page(week()); ok(await spot(p, 'a') === '3 for fri', `none has room: the one least due makes room (${await spot(p, 'a')})`);
    p = await page(week({ last: { canWait: true } })); await p.evaluate(() => commitChange('x', d => { d.tasks.find(t => t.id === 'last').lastDone = '2026-12-01'; })); ok(await spot(p, 'a') === '6 for last', `one that can wait longer goes first (${await spot(p, 'a')})`);
    p = await page(week({ fri: { mustDo: true } })); ok(/ for (thu|sat|sun|last)$/.test(await spot(p, 'a')), `not one that must get done (${await spot(p, 'a')})`);
    p = await page(week({ fri: { kind: 'pinned', days: [4], pinnedDay: 4, unit: 'week' } })); ok(/ for (thu|sat|sun|last)$/.test(await spot(p, 'a')), 'not one on a set day');
    p = await page(week()); await p.evaluate(() => commitChange('x', d => { d.week.entries.find(e => e.taskId === 'fri').picked = true; })); ok(/ for (thu|sat|sun|last)$/.test(await spot(p, 'a')), 'not one whose day she picked');
    p = await page([...week(), { id: 'fol', link: { taskId: 'fri', roughly: false, days: 0 } }]); ok(!/fri/.test(await spot(p, 'a')), 'not one another follows');
    p = await page(week({ thu: { mustDo: true }, fri: { mustDo: true }, sat: { mustDo: true }, sun: { mustDo: true }, last: { mustDo: true } })); ok(await spot(p, 'a') === '3', `nothing can go: the day with the most time (${await spot(p, 'a')})`);
    p = await page([{ id: 'a', on: 6 }]); await p.clock.setFixedTime(new Date('2027-01-04T09:00:00')); await p.evaluate(() => showView('week')); ok(await spot(p, 'a') === null, 'the last day of the week: nothing');
    p = await page(week()); await p.evaluate(() => commitChange('x', d => { d.events = [touch({ id: 'trip', kind: 'trip', name: 'T', date: '2026-12-31', endDate: '2027-01-04', repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {} })]; })); ok(await spot(p, 'a') === null, `away: nothing (${await spot(p, 'a')})`);
    // S367: Soon in Reschedule and Change task: a day with room, this week or next, and nothing makes room for it.
    const at = (p, id) => p.evaluate(id => appData.week.entries.filter(e => e.taskId === id && (!e.skipped || e.moveTo)).map(e => (e.moveTo || addDays(appData.week.weekStart, e.day)) + (e.soon && !e.pickedAt ? '*' : '')).join(), id), rest = p => p.evaluate(() => JSON.stringify(appData.week.entries.filter(e => !['Sweep floors', 'new'].includes(e.taskId)).map(e => [e.id, e.day, !!e.skipped])));
    for (const file of ['index.html', 'test.html']) {
      p = await page([{ id: 'Sweep floors', on: 1, minutes: 30, lastDone: old }, ...week().slice(1, 2), { ...week()[2], id: long, canWait: true }, ...week().slice(3)], {}, file); const T = file, w1 = await rest(p);
      await p.evaluate(() => entryMove(idOf('Sweep floors'))); await wait(p); const first = top(p).locator('.choice-option').first();
      ok((await first.innerText()).trim() === 'Soon', `${T}: the top row says only that (${await first.innerText()})`); ok(await top(p).locator('[data-always]').count() === 2, `${T}: Just this once and Always at first`);
      await first.click(); await wait(p); ok(await top(p).locator('[data-always]').count() === 0, `${T}: not with Soon`); if (file === 'index.html') await p.screenshot({ path: `${shots}/soon-reschedule.png` }); await check(p); await wait(p);
      ok(/^2027-01-0[5-9]\*$/.test(await at(p, 'Sweep floors')) && await rest(p) === w1, `${T}: a full week: next week, and nothing else moves (${await at(p, 'Sweep floors')})`); await undo(p); ok(await at(p, 'Sweep floors') === '2026-12-30', `${T}: one Undo`);
      p = await page([{ id: 'Sweep floors', on: 1, minutes: 30, lastDone: old }, ...week({ sat: { minutes: 20 } }).slice(1)], {}, file); await p.evaluate(() => entryMove(idOf('Sweep floors'))); await wait(p); await top(p).locator('.choice-option').first().click(); await check(p); await wait(p); ok(await at(p, 'Sweep floors') === '2027-01-02*', `${T}: a day of this week with room (${await at(p, 'Sweep floors')})`);
      p = await page([{ id: 'Sweep floors', on: 1, minutes: 30, lastDone: old }, ...week().slice(1)], {}, file); const w0 = await p.evaluate(() => JSON.stringify(appData.week.entries.map(e => [e.id, e.day])));
      // Change task: the replaced one goes there, with her pick, or a suggested one, in its place.
      await p.evaluate(() => commitChange('x', d => { d.tasks.push(makeTask({ id: 'new', name: 'new', minutes: 25, every: 1, unit: 'month', lastDone: '2026-10-01' })); })); await p.evaluate(() => showView('week')); const w2 = await rest(p);
      await change(p, 'Sweep floors'); ok(!await top(p).locator('[data-goes]').count(), `${T}: nothing asked before a pick (S267)`); await top(p).locator('.tl-search').fill('new'); await pickRow(p, 'new'); ok(await top(p).locator('[data-goes=off]').getAttribute('aria-pressed') === 'true', `${T}: starts on Some other week`); if (file === 'index.html') await p.screenshot({ path: `${shots}/soon-change.png` });
      await top(p).locator('[data-goes=soon]').click(); await check(p); await wait(p);
      ok(await show(p, 1) === 'new' && /^2027-01-0[5-9]\*$/.test(await at(p, 'Sweep floors')) && await rest(p) === w2, `${T}: her pick today, the old one next week (${await show(p, 1)} / ${await at(p, 'Sweep floors')})`);
      await undo(p); ok(await p.evaluate(() => JSON.stringify(appData.week.entries.map(e => [e.id, e.day]))) === w0, `${T}: one Undo puts all back`);
      await change(p, 'Sweep floors'); await top(p).locator('.tl-search').fill('fri'); await pickRow(p, 'fri'); await top(p).locator('[data-goes=soon]').click(); await check(p); await wait(p); ok(await show(p, 1) === 'fri' && await show(p, 3) === 'Sweep floors', `${T}: the day her pick left has room, so it goes there (${await show(p, 1)} / ${await show(p, 3)})`);
      await undo(p); await change(p, 'Sweep floors'); await top(p).locator('[data-change=suggest]').click(); await wait(p); await top(p).locator('[data-goes=soon]').click(); await check(p); await wait(p); ok(/\*$/.test(await at(p, 'Sweep floors')) && !!await show(p, 1) && !/Sweep/.test(await show(p, 1)), `${T}: also with Suggest task (${await show(p, 1)})`);
    }
    // One-time tasks and steps, to this week or the next: there, on one line each, valid, and not beside what took their place.
    for (const x of [{ minutes: 20 }, { minutes: 70 }, { minutes: 40, bySteps: true, parts: [{ id: 'p1', name: 'A', minutes: 20 }, { id: 'p2', name: 'B', minutes: 20 }] }]) for (const busy of [0, 60]) {
      p = await page([{ id: 'o', repeats: false, kind: 'once', ...x }, { id: 'new', minutes: 5, ...late }, ...(busy ? week().slice(1) : [])], { own: 60 }); await p.evaluate(s => commitChange('x', d => { d.week.entries.push(newEntry({ taskId: 'o', partId: s ? 'p1' : null, day: 1, oneTime: true })); if (!s) d.tasks.find(t => t.id === 'o').dueDate = todayString(); }), !!x.parts);
      const r = await p.evaluate(() => { commitChange('x', d => changeTask(d, [idOf('o')], { taskId: 'new', partId: null }, 1, todayString(), true)); refreshWeek(); validateData(appData); const n = previewNextWeek(appData, todayString()), on = w => w.entries.filter(e => e.taskId === 'o' && !e.skipped && !e.spare).map(e => addDays(w.weekStart, e.day)); return [on(appData.week), on(n)]; });
      ok(await show(p, 1) === 'new' && (busy ? !r[0].length && r[1].length >= 1 : r[0].length >= 1 && r[0].every(d => d > '2026-12-30')), `a one-time task ${JSON.stringify(x).slice(0, 30)} ${busy ? 'in a full week' : 'with room'} (${JSON.stringify(r)})`); await p.close();
    }
    // S247: ideas about as long first, then the nearest time group; the replaced task's minutes show in all three windows.
    p = await page([{ id: 'Sweep floors', on: 1, minutes: 10 }, { id: 'm5', minutes: 5, ...late }, { id: 'm12', minutes: 12, every: 2 }, { id: 'm10', minutes: 10, every: 3 }, { id: 'm15', minutes: 15, ...late }, { id: 'm20', minutes: 20, ...late }, { id: 'm45', minutes: 45, ...late }], { own: 90 });
    const order = await p.evaluate(() => { const T = todayString(), id = idOf('Sweep floors'), a = clone(appData); leaveOut(a, id, T); return replaceChoices(appData, a, [id], 1, T).map(c => c.taskId).join(' '); }); ok(order === 'm10 m12 m15 m5 m20 m45', `same length first (${order})`);
    await change(p, 'Sweep floors'); ok(/to replace Sweep floors \(10 min\)\./.test(await top(p).innerText()), 'Change task shows its minutes'); await p.screenshot({ path: `${shots}/size-change.png` });
    await top(p).locator('[data-change=suggest]').click(); await wait(p); ok(/To take the place of Sweep floors \(10 min\)\.\s+m10\s/.test(await top(p).innerText()), `Suggest task too, m10 first (${await top(p).innerText()})`); await p.screenshot({ path: `${shots}/size-suggest.png` }); await p.goBack(); await wait(p);
    await top(p).locator('[data-change=swap]').click(); await wait(p); ok(/trade days with Sweep floors \(10 min\)/.test(await top(p).innerText()), 'and Swap day'); await p.screenshot({ path: `${shots}/size-swap.png` });
    p = await page([{ id: 'none', on: 1, minutes: 0 }, { id: 'b', on: 3 }]); await change(p, 'none'); ok(!/\(/.test((await top(p).innerText()).split('Search')[0]), 'no minutes: left out');
    // S251: every day full, nothing long enough to make room: a small task moves so two days are a little over instead of one a lot.
    const must = { mustDo: true, lastDone: old }, tight = [{ id: 'Sweep floors', on: 1, minutes: 40, lastDone: old }, { id: 'thu', on: 2, minutes: 60, ...must, days: [3] }, { id: 'fri', on: 3, minutes: 30, ...must, days: [4] }, { id: 'Bed water', on: 3, minutes: 8, ...must }, { id: 'sat', on: 4, minutes: 57, ...must, days: [5] }, { id: 'sun', on: 5, minutes: 60, ...must, days: [6] }, { id: 'last', on: 6, minutes: 60, ...must, days: [0] }];
    const label = q => q.evaluate(() => (s => s && `${WEEKDAYS[weekdayOf(s.date)]}${s.take ? ` for ${s.take.taskId}` : s.move ? `, ${s.move.line.taskId} to ${WEEKDAYS[weekdayOf(s.move.date)]}` : ''}`)(noDay('Sweep floors')));
    p = await page(tight); ok(await (await noDay(p), label(p)) === 'Friday, Bed water to Saturday', `a small one moves (${await (await noDay(p), label(p))})`);
    { const w0 = await p.evaluate(() => JSON.stringify(appData.week.entries.map(e => [e.id, e.day]))); await p.evaluate(() => commitChange('Times', d => { d.settings.dayTimes.minutes[2] = 0; d.tasks.find(t => t.id === 'Sweep floors').mustDo = true; })); await p.evaluate(() => commitChange('Add task', d => { addOneTimeTask(d, todayString(), { name: 'Sort', minutes: 40, thisWeek: true }); })); const on = d => p.evaluate(d => appData.week.entries.filter(e => e.day === d && !e.skipped).map(e => findTask(e.taskId).name).sort().join(' '), d);
      ok(await on(3) === 'Sort fri' && await on(4) === 'Bed water sat', `18 over became 10 and 5 (${await on(3)} / ${await on(4)})`); await p.evaluate(() => replan()); ok(await on(3) === 'Sort fri' && await on(4) === 'Bed water sat', 'both stay through Re-plan'); await undo(p); await undo(p); await undo(p); ok(await p.evaluate(() => JSON.stringify(appData.week.entries.map(e => [e.id, e.day]))) === w0, 'one Undo puts both back'); }
    for (const [why, x] of [['a day she picked', { picked: true }], ['done', { done: true }]]) { p = await page(tight); await p.evaluate(x => commitChange('x', d => { Object.assign(d.week.entries.find(e => e.taskId === 'Bed water'), x); }), x); ok(!/Bed water/.test(await (await noDay(p), label(p))), `not ${why} (${await (await noDay(p), label(p))})`); }
    for (const [why, x] of [['a set day', { kind: 'pinned', days: [4], pinnedDay: 4, mustDo: false }], ['linked', { link: { taskId: 'fri', roughly: false, days: 0 } }], ['not picked for other days', { days: [4] }], ['when no day gets better', { minutes: 100 }]]) { p = await page(tight.map(t => why.startsWith('when') && /thu|sat|sun|last/.test(t.id) ? { ...t, minutes: 160 } : t.id === 'Bed water' ? { ...t, ...x } : t)); ok(!/Bed water to/.test(await (await noDay(p), label(p))), `not ${why} (${await (await noDay(p), label(p))})`); }
    // A step of a task whose steps go in a row (S252) neither makes room nor moves; a plain 'If there’s time' one does make room.
    for (const x of [{ parts: [{ id: 'p1', name: 'Part 1', minutes: 50, lastDone: null }, { id: 'p2', name: 'Part 2', minutes: 50, lastDone: null }], bySteps: true }, { minutes: 50 }]) {
      p = await page([...tight.filter(t => t.id !== 'Bed water' && t.id !== 'fri'), { id: 'job', repeats: false, kind: 'once', ...x }]); await p.evaluate(steps => commitChange('x', d => { d.week.entries.push(newEntry({ taskId: 'job', partId: steps ? 'p1' : null, day: 3, oneTime: true, spare: true })); }), !!x.parts);
      await noDay(p); ok(await p.evaluate(() => noDay('Sweep floors').take?.taskId || '') === (x.parts ? '' : 'job'), x.parts ? 'a step in a row stays' : 'an If there’s time task makes room'); }
    // Two tasks kept apart: one can still take the other's place on Next week.
    for (const link of [{}, { apart: [{ taskId: 'aa', partId: null, part: null }] }]) for (const bb of [pin('bb', [4]), { id: 'bb', lastDone: '2026-12-08' }, { id: 'bb', every: 2, unit: 'day', lastDone: '2026-12-29' }]) {
      p = await page([{ id: 'z', on: 1, minutes: 5 }, pin('aa', [2]), { ...bb, ...link }]); const b0 = await pv(p); await p.evaluate(() => { const T = todayString(); commitChange('x', d => changeNext(d, 'aa', [null], '2027-01-06', { taskId: 'bb', partId: null }, T)); }); ok(/bb@1/.test(await pv(p)) && !/aa@1/.test(await pv(p)), `kept apart, one takes the other's place (${b0} -> ${await pv(p)})`); await p.close();
    }
    // Next week: the same, still so when the week starts.
    const full2 = [{ id: 'z', on: 1, minutes: 5 }, pin('s', [2], { minutes: 40 }), pin('p3', [3], { minutes: 35 }), pin('p4', [4], { minutes: 35 }), pin('p5', [5], { minutes: 35 }), pin('p6', [6], { minutes: 35 }), pin('p1', [1], { minutes: 60 }), pin('p0', [0], { minutes: 20 }), { id: 'ab', minutes: 40, lastDone: '2026-12-08' }];
    p = await page(full2); const s1 = await pv(p); ok(/\bs@1/.test(s1), `the week: ${s1}`);
    await p.evaluate(() => previewsMove('s', [null], '2027-01-06')); await wait(p); ok((await top(p).locator('.choice-option').first().innerText()).trim() === 'Soon', 'Next week has Soon too'); await top(p).locator('.choice-option').first().click(); await check(p); await wait(p); ok(await at(p, 's') === '2026-12-31*' && await pv(p) === s1.replace(' s@1', ''), `the first day with room, tomorrow; next week keeps the rest (${await at(p, 's')} ${await pv(p)})`);
    // This week full: another day of next week, still so when it starts.
    const packed = [...full2, ...[1, 2, 3, 4, 5, 6].map(d => ({ id: 'w' + d, on: d, minutes: 60, every: 3, unit: 'month', lastDone: '2026-09-01' }))];
    p = await page(packed); await p.evaluate(() => previewsMove('s', [null], '2027-01-06')); await wait(p); await top(p).locator('.choice-option').first().click(); await check(p); await wait(p); ok(await at(p, 's') === '2027-01-07*', `a full week: the first day with room in the next (${await at(p, 's')} ${await pv(p)})`); const r1 = await go(p); ok(/\bs@2/.test(r1) && !/\bs@1/.test(r1), `and when the week starts (${r1})`);
    p = await page([...packed, { id: 'new', repeats: false, kind: 'once', minutes: 300 }]); await p.evaluate(() => openChangeNext('s', [null], '2027-01-06')); await wait(p); await top(p).locator('.tl-search').fill('new'); await pickRow(p, 'new'); await top(p).locator('[data-goes=soon]').click(); await check(p); await wait(p); ok(/new@1/.test(await pv(p)) && /\bs@2/.test(await pv(p)), `Change task on Next week, Soon (${await pv(p)})`); const r2 = await go(p); ok(/new@1/.test(r2) && /\bs@2/.test(r2), `and when it starts (${r2})`);
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
