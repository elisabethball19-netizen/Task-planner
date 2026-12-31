/* A task that comes up once another one was done a number of times (S338, her ask 2026-12-31: bathroom cleaner after 10 cleanings):
   task.after, `afterUses`, `afterDue`, `settleCounts` in js/plan.js, After a number of times in the Link task window (S360, js/links.js; under Schedule before). Counting steps, unticking,
   also on a past day, starting over, the week it is reached in and the next, Undo, deleting the counted task, backups, the window's looks.
   Run from the repo root: node tests/aftercount_check.js */
const { chromium } = require('playwright');
const { pickSched, schedOf, openTaskCard, addCardLink, editCardLink, cardLinks } = require('./task_form.js');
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
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errors = []; p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(new Date('2026-12-28T10:00:00')); await p.goto(`${base}/${page}`);   // a Monday
    const day = async d => { await p.clock.setFixedTime(new Date(`${d}T10:00:00`)); await p.evaluate(() => { saveQuietly(x => { ensureWeek(x, todayString()); }); }); };
    const top = () => p.locator('.form-dialog').last(), f = k => top().locator(`[data-field=${k}]`), wait = (n = 150) => p.waitForTimeout(n), save = async () => { await top().locator('[data-dialog-act=save]').click(); await wait(200); };
    const cleaner = () => p.evaluate(() => { const t = appData.tasks.find(t => t.name.startsWith('Make bathroom')); return t && { ...t, count: afterOf(t) && afterCount(appData, t), text: taskSummary(t), lines: appData.week.entries.filter(e => e.taskId === t.id).map(e => ({ on: addDays(appData.week.weekStart, e.day), done: e.done, skipped: e.skipped })) }; });
    const open = c => c.lines.filter(l => !l.done && !l.skipped);
    let clockTick = 0; const clean = async (partId = null, date = null) => { clockTick += 1000; const now = await p.evaluate(() => todayString()); await p.clock.setFixedTime(new Date(new Date(`${now}T10:00:00`).getTime() + clockTick)); await p.evaluate(([partId, date]) => commitChange('Clean', d => { markDone(d, 'bath', partId, false, date || todayString()); }), [partId, date]); };
    const unclean = () => p.evaluate(() => commitChange('Unclean', d => { markUndone(d, d.doneLog.filter(l => l.taskId === 'bath').at(-1).id); }));
    await p.evaluate(() => commitChange('Seed', d => { d.settings.setupDone = true; d.tasks.push(makeTask({ id: 'bath', name: 'Clean bathrooms', minutes: 40, parts: [{ id: 'up', name: 'Upstairs' }, { id: 'down', name: 'Downstairs' }] }), makeTask({ id: 'dish', name: 'Run the dishwasher and put everything away after dinner', kind: 'always' }), makeTask({ id: 'dust', name: 'Dust', lastDone: '2026-12-27' })); ensureWeek(d, todayString()); }));
    // Made from Links: the kind, a new task through Quick add, the numbers
    const kind = async k => { await top().locator(`[data-link-kind=${k}]`).click(); await wait(60); }, pick = async v => { await f('link').click(); await wait(); await top().locator(`input[name=choice][value="${v}"]`).click(); await wait(); }, says = async () => (await top().locator('[data-link-summary]').textContent()).trim(), flip = () => top().locator('[data-link-flip]');
    await p.evaluate(() => openTaskDialog()); await wait(); await f('sched').click(); await wait(); ok(!(await top().innerText()).includes('After another'), `${N}: no longer under Schedule`); await p.goBack(); await wait(); await p.goBack(); await wait();
    await openTaskCard(p, 'bath'); await addCardLink(p); ok(await f('link-days').isVisible() && !(await f('link-times').isVisible()), `${N}: an ordinary link looks as before`); await kind('count');
    ok(!(await f('link-days').isVisible()) && !(await f('link-roughly').isVisible()) && await f('link-times').inputValue() === '10' && await f('link-each').isChecked(), `${N}: After a number of times has its own fields`);
    const order = () => top().evaluate(d => [...d.querySelectorAll('[data-link-ask], [data-field=link], [data-field=link-times], [data-line=link-times] .field-label')].filter(e => e.offsetParent).map(e => e.matches('input') ? `[${e.value}]` : e.textContent.trim()).join(' / '));
    ok(await order() === 'After Clean bathrooms is done / [10] / This comes up / Pick a task', `${N}: S365 it says which way before a task is picked (${await order()})`); await p.screenshot({ path: `${shots}/after-${N}-empty.png` });
    await flip().click(); ok(await order() === 'After this is done / Pick a task / This many / [10]', `${N}: turned around it reads so (${await order()})`); await p.screenshot({ path: `${shots}/after-${N}-turned.png` }); await flip().click(); await kind('goes'); ok(!(await top().locator('[data-link-ask]').isVisible()) && !(await f('link-times').isVisible()) && !(await flip().isVisible()), `${N}: none of it on Goes with`); await kind('count');
    await save(); ok((await top().innerText()).includes('Pick the task that comes up'), `${N}: no task picked: it asks`);
    await f('link').click(); await wait(); await top().locator('[data-action-input=choice-search]').fill('Make bathroom cleaner'); await top().locator('.choice-new').click(); await wait(300); ok(await schedOf(p) === 'after' && (await top().innerText()).includes('After Clean bathrooms is done 10 times, any day') && await f('full-week').getAttribute('data-value') === 'must', `${N}: a new one: Quick add already knows when, and it starts as Must do`); await p.screenshot({ path: `${shots}/after-${N}-quick.png` });
    await f('minutes').fill('5'); await save(); await wait(200); ok(await p.locator('.form-dialog').count() === 1 && await says() === 'Make bathroom cleaner comes up each time Clean bathrooms has been done 10 times.', `${N}: back in the link window, the sentence: ${await says()}`);
    await f('link-had').fill('7'); await p.screenshot({ path: `${shots}/after-${N}-window.png` }); await save();
    ok((await cardLinks(p)).join() === 'Make bathroom cleaner / After every 10 times · 7 so far', `${N}: on the counted task's card (${await cardLinks(p)})`);
    let c = await cleaner(); ok(c && c.count === 7 && c.after.times === 10 && c.mustDo && !c.lines.length && c.text.includes('After Clean bathrooms is done 10 times · 7 so far · 5 min'), `${N}: saved partway at 7, not planned yet: ${c?.text}`);
    ok(c.every === 1 && c.unit === 'month', `${N}: its rhythm is guessed from the other task (${c.every} ${c.unit})`);
    // Untouched saving, and the number again
    const was = JSON.stringify(c.after); await p.evaluate(id => openTaskDialog(findTask(id)), c.id); await wait(); ok(await schedOf(p) === 'after' && !(await f('every').isVisible()) && (await top().innerText()).includes('tap its link under Links'), `${N}: Edit task says when it comes up and where to change it`); await save(); ok(JSON.stringify((await cleaner()).after) === was, `${N}: saved untouched, nothing changes`);
    await openTaskCard(p, c.id); ok((await cardLinks(p)).join() === 'Clean bathrooms / After it’s done 10 times · 7 so far', `${N}: on its own card too (${await cardLinks(p)})`); await p.screenshot({ path: `${shots}/after-${N}-own.png` });
    await editCardLink(p); ok(await f('link-had').inputValue() === '7' && (await says()).startsWith('Make bathroom cleaner comes up') && await flip().isVisible(), `${N}: Edit link opens as it was set, from its own side`); await save(); ok(JSON.stringify((await cleaner()).after) === was, `${N}: saved untouched, nothing changes`);
    await editCardLink(p); await flip().click(); ok((await says()).startsWith('Clean bathrooms comes up each time Make'), `${N}: The other way around`); await save(); ok(await p.evaluate(id => findTask('bath').after?.taskId === id && !findTask(id).after, c.id), `${N}: turned`); await p.evaluate(() => undoChange()); ok(JSON.stringify((await cleaner()).after) === was, `${N}: Undo turns it back`);
    ok(await p.evaluate(() => allLinks(appData).counts.length === 1), `${N}: in All links`);
    // Each step is one time
    await clean('up'); ok((await cleaner()).count === 8, `${N}: one bathroom, one more`); await clean('down'); c = await cleaner(); ok(c.count === 9 && !c.lines.length, `${N}: the other, another one`);
    await day('2026-12-30'); await clean('up'); c = await cleaner(); ok(c.count === 10 && open(c).length === 1 && open(c)[0].on >= '2026-12-30', `${N}: the tenth puts it on this week (${JSON.stringify(c.lines)})`);
    await p.evaluate(() => undoChange()); c = await cleaner(); ok(c.count === 9 && !c.lines.length, `${N}: Undo takes both back`); await p.evaluate(() => redoChange()); ok(open(await cleaner()).length === 1, `${N}: Redo`);
    await unclean(); c = await cleaner(); ok(c.count === 9 && !c.lines.length, `${N}: unticked, it goes off the week`);
    await clean('up', '2026-12-29'); c = await cleaner(); ok(c.count === 10 && open(c).length === 1, `${N}: ticked on a past day counts too`); await p.evaluate(() => { showView('week'); }); await wait(200); await p.screenshot({ path: `${shots}/after-${N}-week.png`, fullPage: true });
    // Missed, it stays until done; into the next week as well
    await day('2027-01-05'); c = await cleaner(); ok(open(c).length === 1 && open(c)[0].on === '2027-01-05', `${N}: missed, it waits on today in the new week`);
    // Done: the count starts over
    await p.evaluate(id => commitChange('Made', d => { const e = d.week.entries.find(e => e.taskId === id && !e.done); e.doneLogId = markDone(d, id, null, false, todayString()); e.done = true; e.doneDate = todayString(); touch(e); }), c.id);
    c = await cleaner(); ok(c.count === 0 && !open(c).length, `${N}: done, the count starts over`); await clean('down'); ok((await cleaner()).count === 1, `${N}: cleaned later that day counts for the new batch`);
    // Reached again in the same week
    for (const d of ['2027-01-06', '2027-01-07', '2027-01-08']) { await day(d); await clean('up'); await clean('down'); } ok((await cleaner()).count === 7, `${N}: seven`);
    await p.evaluate(id => commitChange('Five', d => { d.tasks.find(t => t.id === id).after.times = 7; }), c.id); c = await cleaner(); ok(open(c).length === 1, `${N}: reached twice in one week, planned twice`);
    await p.evaluate(id => { const e = appData.week.entries.find(e => e.taskId === id && !e.done); commitChange('Not this week', d => { leaveOut(d, e.id, todayString()); }); }, c.id); await clean('up', '2027-01-08'); ok(!open(await cleaner()).length, `${N}: Not this week stays`);
    await day('2027-01-12'); ok(open(await cleaner()).length === 1, `${N}: and it is back next week`);
    // Whole task instead of each step
    const whole = await p.evaluate(id => { const d = clone(appData), t = d.tasks.find(t => t.id === id); t.after.each = false; d.doneLog = d.doneLog.filter(l => !(l.taskId === 'bath' && l.partId === 'down' && l.date === '2027-01-08')); return afterCount(d, t); }, c.id); ok(whole === 3, `${N}: counted as a whole, as often as its least done step (${whole})`);
    const once = await p.evaluate(id => { const d = clone(appData), t = d.tasks.find(t => t.id === id); d.doneLog = d.doneLog.filter(l => l.taskId !== 'bath'); markDone(d, 'bath', null, false, todayString()); return afterCount(d, t); }, c.id); ok(once === 2, `${N}: ticked as a whole, both steps count (${once})`);
    // Full days: no room still says so, unless it is a Must do; next week's preview; a backup
    ok(await p.evaluate(() => { const d = normalizeData(clone(appData)); validateData(d); return JSON.stringify(d.tasks) === JSON.stringify(appData.tasks); }), `${N}: a backup keeps it`);
    const slip = await p.evaluate(id => { const d = clone(appData), t = d.tasks.find(t => t.id === id); setFullWeek(t, ''); t.after = { ...t.after, had: 6, times: 7, since: Date.now() - 1 }; d.week.entries = d.week.entries.filter(e => e.taskId !== id); delete d.week.counted; d.week.unfit = [];
      d.settings.dayTimes = { on: true, minutes: Array(7).fill(10) }; for (let k = 0; k < 7; k++) { d.tasks.push(makeTask({ id: `fill${k}`, name: 'Fill', minutes: 10 })); d.week.entries.push(newEntry({ taskId: `fill${k}`, day: k, picked: true })); } t.lastDone = null; markDone(d, 'bath', 'up', false, todayString()); const c1 = afterCount(d, t); settleCounts(d, todayString()); const lines = d.week.entries.filter(e => e.taskId === id && !e.done).length; return { c1, lines, left: leftOver(d).some(c => c.task.id === id) }; }, c.id);
    ok(slip.c1 === 7 && !slip.lines && slip.left, `${N}: set to Can slip with no room left, it is under Didn't fit this week ${JSON.stringify(slip)}`);
    // The daily task counts by day; two tasks can't count each other
    await p.evaluate(id => commitChange('Loop', d => { d.tasks.push(makeTask({ id: 'pods', name: 'Order pods', after: { taskId: 'dish', times: 3, each: true, had: 0, since: Date.now() - 1 } })); }), c.id);
    await p.evaluate(() => commitChange('D', d => { markDone(d, 'dish', null, true, todayString()); markDone(d, 'dish', null, true, addDays(todayString(), -1)); })); ok(await p.evaluate(() => afterCount(appData, findTask('pods')) === 2 && !appData.week.entries.some(e => e.taskId === 'pods')), `${N}: a daily task counts once a day`);
    await openTaskCard(p, c.id); await addCardLink(p); await kind('count'); const says2 = async v => { await pick(v); return (await top().locator('.form-dialog-error').innerText()).trim(); }, none = async () => await f('link').innerText() === 'Pick a task';
    ok(await says2('bath') === 'Clean bathrooms is linked already. Close this and tap its link to change it.' && await none(), `${N}: one it is linked to: it says so`);
    ok(await says2('dish') === 'Run the dishwasher and put everything away after dinner is a daily task, so it can’t wait for another one.' && await none() && !(await flip().isVisible()), `${N}: a daily one: it says so; this one waits already, so it can't be turned`);
    ok((await says2('pods')).startsWith('Order pods already comes up after Run the dishwasher') && await none(), `${N}: one that waits for another task: it says so`); await p.screenshot({ path: `${shots}/after-${N}-cant.png` });
    // The one that comes less often is opened: still the picked one comes up
    await pick('dust'); ok(await says() === 'Dust comes up each time Make bathroom cleaner has been done 10 times.', `${N}: the picked one comes up, also when it comes more often (${await says()})`); await p.goBack(); await wait();
    await p.evaluate(() => commitChange('Rare', d => { d.tasks.push(makeTask({ id: 'rare', name: 'Wash the windows', every: 6, unit: 'month' })); })); await openTaskCard(p, 'rare'); await addCardLink(p); await kind('count'); await pick('dust'); ok((await says()).startsWith('Dust comes up each time Wash the windows'), `${N}: S365 her case`); await save(); ok(await p.evaluate(() => findTask('dust').after?.taskId === 'rare' && !findTask('rare').after), `${N}: saved that way`);
    await openTaskCard(p, 'dust'); await addCardLink(p); await kind('count'); ok(!(await flip().isVisible()), `${N}: dust waits already`); await p.goBack(); await wait(); await p.evaluate(() => undoChange());
    // A circle: windows wait for dust, dust can't wait for windows
    await p.evaluate(() => commitChange('Ring', d => { const w = (id, t) => { d.tasks.find(x => x.id === id).after = { taskId: t, times: 3, each: true, had: 0, since: 1 }; }; d.tasks.push(makeTask({ id: 'mid', name: 'Mid' })); w('rare', 'mid'); w('mid', 'dust'); })); await openTaskCard(p, 'rare'); await addCardLink(p); await kind('count'); ok(await says2('dust') === 'Wash the windows already waits for Dust, so Dust can’t wait for it too.' && await none(), `${N}: a circle: it says so`); await p.goBack(); await wait(); await p.evaluate(() => undoChange());
    // Made new, then turned around: only one of them waits
    await openTaskCard(p, 'rare'); await addCardLink(p); await kind('count'); await f('link').click(); await wait(); await top().locator('[data-action-input=choice-search]').fill('Buy rags'); await top().locator('.choice-new').click(); await wait(300); await save(); await wait(200); await flip().click(); ok((await says()).startsWith('Wash the windows comes up each time Buy rags'), `${N}: a new one, turned`); await save(); ok(await p.evaluate(() => { const n = appData.tasks.find(t => t.name === 'Buy rags'); return !n.after && findTask('rare').after?.taskId === n.id; }), `${N}: only one waits`);
    await p.evaluate(() => { undoChange(); undoChange(); undoChange(); });
    ok(await p.evaluate(id => { const d = clone(appData); let ok = false; d.tasks.find(t => t.id === 'bath').after = null; return afterLeadsTo(d, d.tasks.find(t => t.id === id), 'bath'); }, c.id), `${N}: a circle is seen`);
    // Another schedule in Edit task takes the link off; Remove link does too
    await p.evaluate(() => openTaskDialog(findTask('pods'))); await wait(); await pickSched(p, 'turn'); ok((await top().innerText()).includes('Saving takes off its link to Run the dishwasher'), `${N}: it says the link goes`); await save(); ok(await p.evaluate(() => !findTask('pods').after && scheduleText(findTask('pods')) === 'About every week'), `${N}: back to About every`);
    await p.evaluate(() => undoChange()); await openTaskCard(p, 'pods'); await p.locator('.task-row.open [data-link-act=toggle]').first().click(); await wait(); await p.locator('.task-row.open [data-link-act=remove]').click(); await wait(); ok(await p.evaluate(() => !findTask('pods').after && scheduleText(findTask('pods')) === 'About every week'), `${N}: Remove link`);
    // A daily task can be counted; a set-days task takes its schedule from the link
    await p.evaluate(() => commitChange('Set', d => { Object.assign(d.tasks.find(t => t.id === 'dust'), { kind: 'pinned', days: [2], pinnedDay: 2, every: 1, unit: 'week' }); })); await openTaskCard(p, 'dust'); await addCardLink(p); await kind('count'); ok((await says2('dish')).endsWith('To count it instead, tap The other way around first.'.replace('it', 'Run the dishwasher and put everything away after dinner')) && await none(), `${N}: a daily task: it says how to count it`); await flip().click(); await pick('dish'); ok((await says()).startsWith('Dust comes up each time Run') && !(await f('link-each').isVisible()), `${N}: a daily task is only ever counted`); await f('link-times').fill('0'); await save(); ok((await top().innerText()).includes('Times go from 1 to 500'), `${N}: 0 times isn't taken`); await f('link-times').fill('3'); await f('link-had').fill('3'); await save(); ok(await p.evaluate(() => findTask('dust').kind === 'turn' && !findTask('dust').days && appData.week.entries.some(e => e.taskId === 'dust' && !e.done && !e.skipped)), `${N}: already reached when set, it is planned at once`);
    // On its card, in the lists and the filter
    await p.evaluate(id => { showView('tasks'); setGroupOpen(`bucket:${rhythmBucket(findTask(id))}`, true); openTaskRow = id; renderView(); }, c.id); await wait(); await p.screenshot({ path: `${shots}/after-${N}-card.png` }); ok((await p.locator('.task-row.open .task-summary').innerText()).includes('so far'), `${N}: its card says how far it is`);
    // The counted task deleted: it goes on by itself; Undo brings the count back
    await p.evaluate(() => deleteTask('bath')); c = await cleaner(); ok(!c.after && c.text.startsWith('About every 4 weeks'), `${N}: the counted task deleted, it goes on as ${c.text}`); await p.evaluate(() => undoChange()); ok((await cleaner()).after?.taskId === 'bath', `${N}: Undo`);
    // The done log keeps what is counted
    ok(await p.evaluate(id => { const d = clone(appData), n = afterCount(d, d.tasks.find(t => t.id === id)); for (let i = 0; i < 1200; i++) d.doneLog.push({ id: newId(), taskId: 'x', date: todayString(), changedAt: Date.now() }); trimDoneLog(d); return d.doneLog.length < 1100 && afterCount(d, d.tasks.find(t => t.id === id)) === n; }, c.id), `${N}: a long log keeps the count`);
    // Nothing cut off
    const bad = [];
    for (const size of ['normal', 'large', 'extra']) { await p.evaluate(s => commitChange('Size', d => { d.settings.textSize = s; }), size);
      for (const width of [320, 360, 412]) { await p.setViewportSize({ width, height: 760 }); await p.evaluate(() => { const me = findTask('dust'), rows = linkRows(appData, me); openLinkDialog({ me, rows, row: rows[0], onSave: () => true }); }); await wait(100);
        const r = await p.evaluate(() => { const b = [...document.querySelectorAll('.form-dialog-body')].pop(), box = b.getBoundingClientRect(); return b.scrollWidth > b.clientWidth || [...b.querySelectorAll('.field-picker, input, .field-label, .radio-pick')].filter(e => e.offsetParent && e.getBoundingClientRect().right > box.right + .5).length > 0; }); if (r) bad.push([size, width]);
        if (size === 'normal' && width === 360) { await p.screenshot({ path: `${shots}/after-${N}-long.png` }); } await p.goBack(); await wait(80); } }
    ok(!bad.length, `${N}: fits at every width and text size ${JSON.stringify(bad)}`);
    ok(!errors.length, `${N}: no errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
