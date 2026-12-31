/* Logic checks for S340 (her yes 2026-12-31): Steps take turns. task.turnSteps, `nextSteps`, `stepsOf` in js/tasks.js, `startTurns`, `stopTurns`,
   `entryStep` in js/plan.js, `doNext`, `markDone` / `markUndone` (turnStep, stepPrev, nextWas) in js/week.js; the switch in `openAddSteps`, js/tasklist.js. Fixed clock
   (Thu 2026-12-31). Run: node tests/taketurns_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { openTaskCard } = require('./task_form.js');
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
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, serviceWorkers: 'block' }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    const at = async d => { await p.clock.setFixedTime(new Date(`${d}T09:00:00`)); }, wait = () => p.waitForTimeout(100);
    const same = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${T}: ${msg} (${JSON.stringify(got)})`);
    const undo = async () => { await p.evaluate(() => undoChange()); await wait(); }, data = () => p.evaluate(() => JSON.stringify({ t: appData.tasks, w: appData.week, l: appData.doneLog }).replace(/"changedAt":\d+/g, ''));
    await at('2026-12-31'); await p.goto(`${base}/${page}`);
    // A fresh app with one task and its three steps. more: the task's fields; lines: its lines this week, [day, step index or null, more].
    const start = async (more = {}, lines = null, on = true) => { await p.evaluate(([more, lines, on]) => {
      appData = emptyData(); commitChange('x', d => { d.settings.setupDone = true; d.settings.showLastDone = true;
        const t = makeTask({ id: 'c', name: 'Check credit report', kind: 'turn', every: 4, unit: 'month', minutes: 15, parts: ['Equifax', 'Experian', 'TransUnion'].map((n, i) => ({ id: 's' + i, name: n, minutes: null, lastDone: more.dates?.[i] || null })), ...more }); delete t.dates; d.tasks.push(t); if (!lines) ensureWeek(d, todayString()); });
      refreshWeek(); if (lines) saveQuietly(d => { d.week.entries = lines.map(([day, s, x]) => newEntry({ taskId: 'c', partId: s === null ? null : 's' + s, day, ...x })); });
      window.turn = v => commitChange('t', d => { const t = d.tasks[0]; v ? startTurns(d, t) : stopTurns(d, t); }); if (on) turn(true); undoStack = []; redoStack = []; showView('week'); }, [more, lines, on]); await wait(); };
    const lines = () => p.evaluate(() => appData.week.entries.filter(e => !e.skipped).sort((a, b) => a.day - b.day).map(e => `${addDays(appData.week.weekStart, e.day).slice(5)} ${entryName(appData, e).replace('Check credit report', 'C')}${e.done ? ' done' : ''}`));
    const next = () => p.evaluate(() => nextSteps(findTask('c'), 4).map(s => s.name.slice(0, 2)).join()), dates = () => p.evaluate(() => stepsOf(findTask('c')).map(s => s.lastDone));

    // ---- the switch itself, tapped on This Week
    await start({}, [[3, 0], [3, 1], [3, 2]], false); same((await lines()).length, 3, 'off: all three steps come up together');
    await p.locator('.plan-steps .plan-task-toggle').first().click(); await wait();
    const win = p.locator('.form-dialog').last(), sw = win.locator('[data-field=turns]'), save = async () => { await win.locator('[data-dialog-act=save]').click(); await wait(); }, plus = async () => { await p.locator('.plan-task.open .steps-box [data-action=add-steps]').first().click(); await wait(); };
    ok(await p.locator('.steps-box input').count() === 0, `${T}: no switch on the card`); await plus();
    ok(await win.locator('.form-dialog-title').innerText() === 'Steps' && await sw.count() === 1 && !await sw.isChecked(), `${T}: the switch is in the Steps window, off at first`); await p.screenshot({ path: `${shots}/${T}-turns-off.png` });
    same(await win.locator('[data-field=lines]').inputValue(), 'Equifax\nExperian\nTransUnion\n', 'the box has the steps'); const before = await data(); await save(); ok(!(await win.count()) && await data() === before && await p.evaluate(() => undoStack.length) === 0, `${T}: the check with nothing changed changes nothing`);
    await plus(); await sw.click(); await win.locator('[data-dialog-act=cancel]').click(); await wait(); ok(await data() === before, `${T}: X leaves it off`);
    await plus(); await sw.click(); await save(); same((await lines()).map(x => x.slice(6)), ['C: Equifax'], 'on with only the switch: one line, the first step');
    const card = p.locator('.plan-task.open'); ok(await card.locator('.step-row').count() === 3 && /Up next/.test(await card.locator('.step-row').first().innerText()), `${T}: the card stays open and says who is next`);
    await plus(); ok(await sw.isChecked(), `${T}: it opens switched on`); await sw.click(); await save(); same((await lines()).length, 3, 'off again there: every step on its own'); await undo(); if (!await card.count()) { await p.locator('.plan-task-toggle').first().click(); await wait(); }
    await card.locator('.step-name').nth(1).click(); await wait(); await card.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-turns-on.png` });
    same(await card.locator('.step-row-actions .task-action').allInnerTexts().then(a => a.map(x => x.trim())), ['Edit step', 'Done', 'Notes', 'Tags', 'Do next', 'Start timer'], 'a step that isn’t next has Do next');
    await card.locator('[data-action=next-step]').click(); await wait(); same([(await lines()).map(x => x.slice(6)), await next()], [['C: Experian'], 'Ex,Tr,Eq,Ex'], 'Do next: that one first, the others follow in order');
    await undo(); same(await next(), 'Eq,Ex,Tr,Eq', 'Undo'); await undo(); ok(await data() === before, `${T}: Undo of the switch brings the three lines back`);
    // ---- on and off again gives the same task
    await p.evaluate(() => { turn(true); turn(false); }); same([(await lines()).length, await p.evaluate(() => { const t = findTask('c'); return [t.parts.length, 'turnSteps' in t, t.minutes]; })], [3, [3, false, 15]], 'off again: every step on its own');
    // ---- a year of it, through the real weeks
    await start(); const seen = [];
    for (let i = 0; i < 62; i++) { const day = await p.evaluate(i => addDays('2026-12-31', i * 7), i); await at(day); const got = await p.evaluate(() => { refreshWeek(); const e = appData.week.entries.find(e => !e.done && !e.skipped); if (!e) return null; const n = entryName(appData, e), pv = 0; entryDone(e.id); return `${todayString().slice(0, 7)} ${n.split(': ')[1]}`; }); if (got) seen.push(got); }
    ok(seen.length === 4 && seen.map(x => x.slice(8)).join() === 'Equifax,Experian,TransUnion,Equifax', `${T}: over 14 months each comes up in turn, about 4 months apart (${seen.join(', ')})`);
    // ---- not done, missed, left out: the same step stays next
    await at('2026-12-31'); await start({}, [[3, 0]]); const id = await p.evaluate(() => appData.week.entries[0].id);
    await p.evaluate(id => entryDone(id), id); same([await lines(), await next(), await dates()], [['12-31 C: Equifax done'], 'Ex,Tr,Eq,Ex', ['2026-12-31', null, null]], 'Done keeps its step’s name'); await p.evaluate(id => entryNotDone(id), id); same([await lines(), await next(), await dates()], [['12-31 C: Equifax'], 'Eq,Ex,Tr,Eq', [null, null, null]], 'Not done gives the turn back');
    await p.evaluate(id => entrySkip(id), id); same(await next(), 'Eq,Ex,Tr,Eq', 'Not this week: the same step is next'); ok(/Check credit report(?!:)/.test(await p.evaluate(() => crossedLine(withCrossed(3)[0]))), `${T}: the left out line has only the task's name`); await p.evaluate(() => restoreCrossed([appData.week.entries[0].id])); same(await lines(), ['12-31 C: Equifax'], 'Restore task');
    await at('2027-01-05'); await p.evaluate(() => refreshWeek()); await wait(); same([(await lines()).map(x => x.slice(6)), await next()], [['C: Equifax'], 'Eq,Ex,Tr,Eq'], 'missed: next week the same step again');
    await at('2026-12-31');
    // ---- out of turn, twice on a day, all three in one sitting
    await start({}, [[3, 0]]); await p.evaluate(() => tickStep('c', 's2', true)); same([await lines(), await next()], [['12-31 C: TransUnion done'], 'Eq,Ex,Tr,Eq'], 'a step done out of turn is this turn; the others keep theirs');
    await p.evaluate(() => { tickStep('c', 's0', true); tickStep('c', 's1', true); }); await wait(); same([await p.evaluate(() => doneOnDate(appData, '2026-12-31').map(e => entryName(appData, e).split(': ')[1])), await next()], [['TransUnion', 'Equifax', 'Experian'], 'Eq,Ex,Tr,Eq'], 'all three on one day: each is under Completed');
    await p.evaluate(() => tickStep('c', 's0', false)); same([await dates(), await p.evaluate(() => findTask('c').lastDone), await next()], [[null, '2026-12-31', '2026-12-31'], '2026-12-31', 'Eq,Ex,Tr,Eq'], 'one taken back, the rest stay');
    await p.evaluate(() => { tickStep('c', 's1', false); tickStep('c', 's2', false); }); same([await dates(), await p.evaluate(() => [findTask('c').lastDone, appData.doneLog.length]), await lines()], [[null, null, null], [null, 0], ['12-31 C: Equifax']], 'all taken back: as it was');
    await p.evaluate(() => { doNext('c', 's1'); tickStep('c', 's0', true); }); same(await next(), 'Ex,Tr,Eq,Ex', 'a picked step stays next when another is done'); await p.evaluate(() => { tickStep('c', 's1', true); tickStep('c', 's1', false); }); same(await next(), 'Ex,Tr,Eq,Ex', 'and is next again after Not done');
    // ---- turned on with history: marks change along and can be taken back
    await start({ dates: ['2026-08-20', '2026-12-29', '2026-04-10'], minutes: 15 }, [[1, 1, { done: true, doneDate: '2026-12-29', doneLogId: 'L' }], [3, 0], [4, 2]], false);
    await p.evaluate(() => saveQuietly(d => { d.doneLog.push({ id: 'L', taskId: 'c', partId: 's1', date: '2026-12-29', minutes: 5, everyDay: false, prevLastDone: '2026-05-01', changedAt: 1 }); })); const hist = await p.evaluate(() => [appData.tasks[0].parts.map(x => x.lastDone), appData.doneLog.map(l => [l.partId, l.prevLastDone])]);
    await p.evaluate(() => turn(true)); same([await lines(), await next(), await p.evaluate(() => findTask('c').lastDone)], [['12-29 C: Experian done'], 'Tr,Eq,Ex,Tr', '2026-12-29'], 'on after one was done this week: that was the turn, the oldest is next');
    await p.evaluate(() => turn(false)); same(await p.evaluate(() => [appData.tasks[0].parts.map(x => x.lastDone), appData.doneLog.map(l => [l.partId, l.prevLastDone])]), hist, 'off: the done marks are the steps’ own again');
    await p.evaluate(() => { turn(true); entryNotDone(appData.week.entries[0].id); }); same(await dates(), ['2026-08-20', '2026-05-01', '2026-04-10'], 'a mark from before the switch can be taken back');
    // ---- set days: several lines in one week, next week's preview, ticking ahead
    await at('2026-12-28'); await start({ kind: 'pinned', days: [0, 2, 4], pinnedDay: 0, every: 1, unit: 'week' }); same(await lines(), ['12-28 C: Equifax', '12-30 C: Experian', '01-01 C: TransUnion'], 'set days: the week shares them out');
    const pv = () => p.evaluate(() => { const n = previewNextWeek(appData, todayString()); return n.entries.filter(e => !e.skipped).sort((a, b) => a.day - b.day).map(e => entryName(appData, e).split(': ')[1].slice(0, 2)).join(); });
    same(await pv(), 'Eq,Ex,Tr', 'next week goes on from there'); await p.evaluate(() => entryDone(appData.week.entries.sort((a, b) => a.day - b.day)[1].id)); same(await lines(), ['12-28 C: Equifax', '12-30 C: Experian done', '01-01 C: TransUnion'], 'a later line ticked first is its own step');
    await p.evaluate(() => { previewDone('c', null, '2027-01-04'); }); same([await p.evaluate(() => appData.doneLog.at(-1).turnStep)], ['s0'], 'ticked on Next week: the step shown there'); await undo();
    await p.evaluate(() => { document.querySelectorAll('x'); showWeek(7); }).catch(() => {}); await p.evaluate(() => showWeek(1)); await wait(); await p.screenshot({ path: `${shots}/${T}-turns-next.png` }); await p.evaluate(() => showWeek(0));
    // ---- a past day's boxes
    await at('2026-12-31'); await p.evaluate(() => { refreshWeek(); renderView(); }); await wait(); const was = await next();
    await p.evaluate(() => commitChange('u', d => pastUndone(d, 'c', null, '2026-12-28', todayString(), 's1'))); same([(await dates())[1], (await next()).slice(0, 5)], [null, 'Eq,Ex'], 'unchecked on a past day: its turn is back'); await undo(); same(await next(), was, 'Undo');
    // Monday had a step done, so it isn't missed; with that one taken back it is, and can be checked for its day.
    await p.evaluate(() => commitChange('u', d => pastUndone(d, 'c', null, '2026-12-28', todayString(), 's1'))); await p.evaluate(() => { refreshWeek(); renderView(); }); same(await p.evaluate(() => dayResult(appData, 0).leftList.map(e => e.taskId)), ['c'], 'a day with no step done counts as missed');
    await p.evaluate(() => commitChange('u', d => pastDone(d, 'c', null, '2026-12-28', todayString()))); same([(await dates())[0], (await next()).slice(0, 5)], ['2026-12-28', 'Ex,Tr'], 'a missed one checked for its day');
    // ---- daily, Today, minutes, the last done window, timer
    await start({ kind: 'always', every: 1, unit: 'day', name: 'Tidy a room', minutes: 20 }); await p.evaluate(() => { showView('today'); }); await wait(); const row = () => p.locator('.days-daily .days-task').first().innerText().then(x => x.replace(/\n/g, ' ')); ok(/Tidy a room: Equifax.*20 min/.test(await row()), `${T}: a daily task shows today's step (${await row()})`);
    await p.locator('.days-daily .done-check').click(); await wait(); ok(/Equifax/.test(await row()) && await p.locator('.days-daily .done-check').isChecked(), `${T}: done, it still says which`); await p.locator('.days-daily .done-check').click(); await wait(); same(await dates(), [null, null, null], 'unticked');
    await p.locator('.days-daily .done-check').click(); await at('2027-01-01'); await p.evaluate(() => { refreshWeek(); renderView(); }); await wait(); ok(/Experian/.test(await row()), `${T}: tomorrow the next (${await row()})`); await at('2026-12-31');
    await start({ parts: [['Equifax', 10], ['Experian', 25], ['TransUnion', null]].map(([name, minutes], i) => ({ id: 's' + i, name, minutes, lastDone: null })), minutes: 60 }, [[3, 0]]); same(await p.evaluate(() => [entryMinutes(appData, appData.week.entries[0]), nextSteps(findTask('c'), 3).map(s => partMinutes(findTask('c'), s))]), [10, [10, 25, 60]], 'the minutes are those of the step that’s up');
    await p.evaluate(() => startTimer(appData.week.entries[0].id)); await wait(); ok(/Equifax/.test(await p.locator('#timerBar').innerText()), `${T}: the timer names the step`); await p.clock.setFixedTime(new Date('2026-12-31T09:07:00')); await p.click('[data-timer=stop]'); await wait(); same(await p.evaluate(() => [findTask('c').turnSteps[0].minutes, findTask('c').minutes, appData.doneLog.at(-1).minutes, appData.doneLog.at(-1).turnStep]), [7, 60, 7, 's0'], 'and its time is that step’s');
    await at('2026-12-31'); await p.evaluate(() => openLastDoneDialog(findTask('c'))); await wait(); const dlg = p.locator('.form-dialog').last(), box = dlg.locator('input[type=date]'); same(await box.count(), 3, 'Edit last done date has each step'); await box.nth(0).fill('2026-11-02'); await box.nth(1).fill('2026-12-01'); await dlg.locator('[data-dialog-act=save]').click(); await wait(); same([await dates(), await p.evaluate(() => findTask('c').lastDone), (await next()).slice(0, 2)], [['2026-11-02', '2026-12-01', null], '2026-12-01', 'Tr'], 'and the task follows');
    await p.evaluate(() => openLastDoneDialog(findTask('c'))); await wait(); await p.locator('.form-dialog').last().getByLabel('Clear the date').click(); await wait(); same([await dates(), await p.evaluate(() => findTask('c').lastDone)], [[null, null, null], null], 'cleared');
    // ---- steps edited, added, deleted; one-time; Edit task changes nothing by itself; search, tags, notes
    await start({}, [[3, 0]]); await p.evaluate(() => commitChange('a', d => addSteps(d, 'c', [{ name: 'Innovis', minutes: null }], 3))); same([(await next()), (await lines()).length], ['Eq,Ex,Tr,In', 1], 'an added step joins at the end');
    await p.evaluate(() => commitChange('e', d => { changeStep(d, 'c', 's0', null); changeStep(d, 'c', 's1', { name: 'Experian now', minutes: 5 }); })); same(await lines(), ['12-31 C: Experian now'], 'deleted and edited');
    await p.evaluate(() => { commitChange('n', d => { d.tasks[0].turnSteps[0].notes = 'Use the blue card'; }); showView('today'); }); await wait(); await p.locator('.days-planned .days-task-more').click(); await wait(); ok(/blue card/.test(await p.locator('.days-task-open').innerText()), `${T}: the step's note shows on Today`);
    ok(await p.evaluate(() => { groupSearch = 'transun'; showView('tasks'); document.querySelector('[data-tab=groups]')?.click(); const n = document.querySelectorAll('.lib-results .task-row').length; groupSearch = ''; return n; }) === 1, `${T}: search finds a step`);
    await openTaskCard(p, 'c'); ok(/Next: Experian now/.test(await p.locator('.task-row.open .task-summary').innerText()), `${T}: Tasks says who is next`); await p.screenshot({ path: `${shots}/${T}-turns-tasks.png` }); const calm = await data(); await p.locator('.task-row.open [data-action=edit-task]').click(); await wait(); await p.screenshot({ path: `${shots}/${T}-turns-edit.png` }); await p.locator('.form-dialog').last().locator('[data-dialog-act=save]').click(); await wait(); ok(await data() === calm, `${T}: Edit task saved as it was changes nothing`);
    await p.evaluate(() => { openTaskDialog(findTask('c')); }); await wait(); await p.locator('.form-dialog').last().locator('[data-field=repeat]').click(); await p.locator('.form-dialog').last().locator('[data-dialog-act=save]').click(); await wait(); same(await p.evaluate(() => { const t = findTask('c'); return [t.repeats, t.parts.length, 'turnSteps' in t]; }), [false, 3, false], 'made one-time: plain steps again'); await undo();
    // ---- After another task counts each turn once; a reload and a backup keep everything
    await start(); await p.evaluate(() => { commitChange('a', d => { d.tasks.push(makeTask({ id: 'a', name: 'Shred papers', minutes: 5, after: { taskId: 'c', times: 2, each: true, had: 0, since: 0 }, parts: [] })); }); tickStep('c', 's0', true); tickStep('c', 's1', true); }); same(await p.evaluate(() => [afterUses(appData, findTask('a'), null), !!afterDue(appData, findTask('a'), null)]), [2, true], 'After another task: each turn counts as one');
    const kept = await data(); await p.evaluate(() => { const raw = JSON.parse(JSON.stringify(appData)); validateData(normalizeData(raw)); writeData(appData); loadData(); }); ok(await data() === kept, `${T}: a reload keeps it`);
    // ---- only where it makes sense
    await p.evaluate(() => { appData.tasks = [makeTask({ id: 'o', name: 'One', repeats: false, parts: [{ name: 'a' }, { name: 'b' }] }), makeTask({ id: 'q', name: 'Q', parts: [{ name: 'a' }] })]; }); const add = async (id, text, on) => { await p.evaluate(id => { openAddSteps(id, document.body); }, id); await wait(); if (text) await win.locator('[data-field=lines]').fill(text); if (on) await sw.click(); };
    await add('o'); same([await sw.count(), await win.locator('[data-field=lines]').inputValue()], [0, 'a\nb\n'], 'no switch on a one-time task; its steps are in the box'); await win.locator('[data-dialog-act=cancel]').click(); await wait();
    await add('q', '', true); await save(); ok(/at least two steps/.test(await win.locator('.form-dialog-error').innerText()), `${T}: with one step it says two are needed`); await win.locator('[data-field=lines]').fill('a\nb, 5 min'); await save(); same(await p.evaluate(() => { const t = findTask('q'); return [t.parts.length, stepsOf(t).map(x => x.name)]; }), [0, ['a', 'b']], 'a second one typed: both take turns');
    await add('q', 'a\nb, 5 min\nc', true); await save(); same(await p.evaluate(() => { const t = findTask('q'); return [takesTurns(t), t.parts.map(x => x.name)]; }), [false, ['a', 'b', 'c']], 'off with one more typed');
    // ---- the first steps and the switch in one go, on a planned task done before
    await start({ parts: [], lastDone: '2026-08-30' }, [[3, null]], false); await add('c', 'Equifax\nExperian, 5 min\nTransUnion', true); await p.screenshot({ path: `${shots}/${T}-turns-new.png` }); const plain = await data(); await save();
    same([(await lines()).map(x => x.slice(6)), await next(), await p.evaluate(() => [findTask('c').lastDone, taskMinutes(findTask('c'))])], [['C: Equifax'], 'Eq,Ex,Tr,Eq', ['2026-08-30', 15]], 'typed and switched on in one go: one line, the first of the list, its last done date kept'); await undo(); ok(await data() === plain, `${T}: one Undo takes back both`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: fits`); ok(!errors.length, `${T}: no page errors ${errors.join(' / ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} check(s) failed` : 'all passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
