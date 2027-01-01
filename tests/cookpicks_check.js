/* S369 freezer meals and spice mixes from Smorgas Board (js/cook.js): which tasks, when Today asks (the day before the last shopping day, a
   groceries task's day first, else Smorgas Board's Shopping day, else the week's first day), the window, rows, ticks, both hand-offs, Undo.
   Run from the repo root: node tests/cookpicks_check.js */
const { chromium } = require('playwright');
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
let failures = 0; const ok = (cond, msg, got) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg + (cond || got === undefined ? '' : ` | got ${JSON.stringify(got)}`)); if (!cond) failures++; };
const M = (id, name, over = {}) => ({ id, ids: [id, id + '-copy'], name, on: true, kept: true, line: '', ...over });
const LIST = (over = {}) => ({ app: 'meal-rotation', version: 1, writtenAt: 'x', shopDay: '', ticks: [],
  meals: [M('m1', 'Bean chili'), M('m2', 'Beef stew with potatoes and carrots and quite a long name', { line: 'Add the potatoes on the day' }), M('m3', 'Lemon garlic chicken thighs', { on: false, line: 'Freeze the raw meat in its marinade' }), M('m4', 'Untagged soup', { kept: false })],
  mixes: [M('x1', 'Taco seasoning', { state: 'low', line: 'About 1 tbsp left' }), M('x2', 'Blackened mix', { state: 'new' }), M('x3', 'Ranch mix', { state: 'ok', line: 'Made Dec 12' })], ...over });
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), pre = page === 'test.html' ? 'mealRotationTestSandboxV1:' : '', LISTKEY = pre + 'sharedHandoffV1:freezerAndMixes', PICKKEY = pre + 'sharedHandoffV1:cookPicks';
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    const at = async (when, path = page) => { await p.clock.setFixedTime(new Date(when)); await p.goto(`${base}/${path}`); };
    const give = list => p.evaluate(([k, v]) => v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k), [LISTKEY, list]);
    const names = () => p.$$eval('#view .days-open .days-task[data-line^="c:"] .days-task-name', l => l.map(x => x.textContent.trim()));
    const shared = () => p.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), PICKKEY), cook = id => p.evaluate(id => findTask(id)?.cook || null, id);
    const row = text => p.locator('.cook-rows .step-row', { hasText: text }), isDone = id => p.evaluate(id => taskLastDone(findTask(id)) === todayString(), id);
    const setup = (tasks, extra = {}) => p.evaluate(([tasks, extra]) => {
      appData = emptyData(); appData.settings.setupDone = true; appData.settings.weekStartDay = 1; undoStack = []; redoStack = [];
      commitChange('x', d => { for (const t of tasks) d.tasks.push(makeTask({ minutes: 10, lastDone: '2026-12-22', ...t })); Object.assign(d.settings, extra); });
      refreshWeek(); const h = readHiddenTips(); ['week-day-kind', 'week-time-left', 'today-taps', 'hours-how'].forEach(k => h[k] = true); appStorage.write(HIDDEN_TIPS_KEY, h); noteBackup({ asked: todayString() }); renderView();
    }, [tasks, extra]);
    const FZ = { id: 'fz', name: 'Make freezer meals', kind: 'pinned', pinnedDay: 5 }, MX = { id: 'mx', name: 'Make spice mixes', kind: 'pinned', pinnedDay: 2 }, GR = day => ({ id: 'gr', name: 'Groceries', kind: 'pinned', pinnedDay: day });
    // ---- which tasks
    await at('2027-01-03T09:00:00');
    ok((await p.evaluate(() => ['Make freezer meals', 'Freezer meal prep', 'Mix spice mixes', 'Seasoning mix', 'Clean the freezer', 'Plan meals'].map(name => cookKind({ name, kind: 'turn' })))).join() === 'meals,meals,mixes,mixes,,', `${T}: the task's name decides`);
    ok((await p.evaluate(() => ['Groceries', 'Grocery shopping', 'Put away groceries', 'Make grocery list', 'Shop'].map(name => isGroceriesTask({ name })))).join() === 'true,true,false,false,false', `${T}: which task is the groceries task`);
    // ---- when it asks: the week starts on Tuesday
    await setup([FZ, MX]); ok(!(await names()).length, `${T}: without Smorgas Board nothing is asked`);
    await give(LIST()); await p.reload(); ok(!(await names()).length, `${T}: Sunday: not yet`);
    await at('2027-01-04T09:00:00'); let got = await names();
    ok(got.length === 2 && got.includes('Choose freezer meals for Saturday') && got.includes('Choose spice mixes for Wednesday'), `${T}: Monday before the week's first day asks for both`, got);
    await give(LIST({ shopDay: 'Friday' })); await p.reload(); got = await names(); ok(got.join() === 'Choose spice mixes for Wednesday', `${T}: Shopping day Friday: only Wednesday's, whose last Friday has passed`, got);
    await setup([FZ, GR(3)]); ok(!(await names()).length, `${T}: a groceries task on Thursday wins over the setting`);
    await at('2027-01-06T09:00:00'); got = await names(); ok(got.join() === 'Choose freezer meals for Saturday', `${T}: asked on Wednesday, the day before the groceries task`, got);
    await at('2027-01-05T09:00:00'); await setup([FZ, GR(3)]); ok(!(await names()).length, `${T}: Tuesday: not yet`);
    await p.evaluate(() => { commitChange('Move', d => { const e = d.week.entries.find(e => e.taskId === 'gr'); rescheduleEntry(d, e.id, '2027-01-06', todayString()); }); renderView(); }); ok((await names()).length === 1, `${T}: groceries moved to tomorrow: asked today`, await names());
    await p.evaluate(() => { commitChange('Move', d => { const e = d.week.entries.find(e => e.taskId === 'gr'); rescheduleEntry(d, e.id, '2027-01-09', todayString()); }); renderView(); }); ok(!(await names()).length, `${T}: groceries on the same day as the task: the day before is Friday`);
    await p.evaluate(() => { commitChange('Move', d => { const e = d.week.entries.find(e => e.taskId === 'gr'); rescheduleEntry(d, e.id, '2027-01-10', todayString()); }); renderView(); }); ok((await names()).length === 1, `${T}: groceries after the task: the shopping before it is last week's, so right away`, await names());
    // ---- the window, from the box and from the name
    await give(LIST()); await at('2027-01-06T09:00:00'); await setup([FZ, { id: 'v', name: 'Vacuum', kind: 'pinned', pinnedDay: 2 }]);
    const ask = p.locator('.days-task[data-line="c:fz"]'); await p.screenshot({ path: `${shots}/${T}-cook-ask.png` });
    await ask.locator('.done-check').click(); await p.waitForSelector('.form-dialog'); ok(!await ask.locator('.done-check').isChecked(), `${T}: the box opens the window and is not checked yet`);
    ok((await p.$$eval('.form-dialog .cook-group>strong', l => l.map(x => x.textContent))).join() === 'In rotation,Paused' && !(await p.locator('.form-dialog').innerText()).includes('Untagged'), `${T}: In rotation and Paused, untagged recipes left out`);
    await p.goBack(); await p.waitForTimeout(150); ok(!await cook('fz') && (await names()).length === 1, `${T}: Back leaves it asked`);
    await ask.locator('.days-task-name').click(); const pick = async n => p.locator('.form-dialog .choice-option', { hasText: n }).click();
    await pick('Bean chili'); await pick('Beef stew'); await pick('Lemon garlic'); await p.waitForTimeout(50); await p.screenshot({ path: `${shots}/${T}-cook-window.png` });
    await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
    ok(await ask.locator('.done-check').isChecked() && (await cook('fz')).picks.length === 3, `${T}: saved, the question is checked for today`);
    let h = await shared(); ok(h?.app === 'task-planner' && h.turns.length === 1 && h.turns[0].date === '2027-01-09' && h.turns[0].kind === 'meals' && h.turns[0].picks.map(x => x.id).join() === 'm1,m2,m3' && h.turns[0].picks.every(x => !x.done && x.at), `${T}: shared with Smorgas Board`, h);
    await p.click('#undo'); ok(!(await shared()).turns.length && !await ask.locator('.done-check').isChecked(), `${T}: Undo takes it back there too`); await p.click('#redo');
    await ask.locator('.days-task-name').click(); ok(await p.locator('.form-dialog .pick-check:checked').count() === 3, `${T}: opens again with the picks`); await pick('Lemon garlic'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
    ok((await cook('fz')).picks.length === 2, `${T}: a pick can come off`);
    // ---- This Week's card
    await p.evaluate(() => { showView('week'); openEntry = 'e:' + appData.week.entries.find(e => e.taskId === 'fz').id; renderView(); document.querySelector('.cook-box').scrollIntoView({ block: 'center' }); });
    ok(await p.locator('.cook-box .cook-pick').count() === 2 && await p.locator('.cook-box a').first().getAttribute('href').then(x => /recipe=m1&task=/.test(x)), `${T}: the opened card has them, names open the recipe`); await p.screenshot({ path: `${shots}/${T}-cook-card.png` });
    await p.locator('.cook-box [data-action=cook-choose]').click(); ok(await p.locator('.form-dialog .pick-check').count() === 3, `${T}: the + opens the window`); await p.click('.form-dialog [data-dialog-act=cancel]'); await p.waitForTimeout(100);
    // ---- moving keeps them, and a day later the question is gone
    await p.evaluate(() => commitChange('Move', d => rescheduleEntry(d, d.week.entries.find(e => e.taskId === 'fz').id, '2027-01-08', todayString()))); ok((await shared()).turns[0].date === '2027-01-08', `${T}: moved, the picks go along`);
    await at('2027-01-07T09:00:00'); ok(!(await names()).length, `${T}: the next day the question is gone`);
    // ---- its day
    await at('2027-01-08T09:00:00'); ok(await p.locator('.cook-rows .step-row').count() === 2 && (await p.locator('.days-task', { hasText: 'Make freezer meals' }).innerText()).includes('(2)'), `${T}: on its day a row each, and how many are left`);
    await row('Bean chili').locator('.done-check').click(); await p.screenshot({ path: `${shots}/${T}-cook-day.png` }); ok(!await isDone('fz') && (await shared()).turns[0].picks[0].done, `${T}: one done, the task isn't; shared`);
    await row('Beef stew').locator('.done-check').click(); ok(await isDone('fz') && await p.locator('.days-task.done', { hasText: 'Make freezer meals' }).count() === 1 && await p.locator('.cook-rows .done').count() === 2, `${T}: the last one finishes the task, rows stay`);
    h = await shared(); ok(h.turns[0]?.picks.every(x => x.done) && h.turns[0].date === '2027-01-08', `${T}: still shared on the day it is done`);
    await row('Beef stew').locator('.done-check').click(); let c = await cook('fz'); ok(!await isDone('fz') && c.picks.map(x => x.done).join() === 'true,false' && !c.doneOn, `${T}: taken back: the task is open, the other stays done`, c);
    await p.locator('.days-task', { hasText: 'Make freezer meals' }).locator('.done-check').click(); ok(await isDone('fz') && (await cook('fz')).picks.every(x => x.done), `${T}: the task's own box checks all`);
    await p.locator('.days-task', { hasText: 'Make freezer meals' }).locator('.done-check').click(); c = await cook('fz'); ok(!await isDone('fz') && c.picks.map(x => x.done).join() === 'true,false', `${T}: and back, only what it had checked`, c);
    // ---- ticks from Smorgas Board
    const tick = (id, done, when) => give(LIST({ ticks: [{ turn: c.id, id, done, at: when }], meals: [M('m1', 'Bean chili, better'), M('m2', 'Beef stew')] }));
    await tick('m2', true, '2026-12-01T00:00:00.000Z'); await p.reload(); ok(!(await cook('fz')).picks[1].done, `${T}: an older tick there is left alone`);
    await p.clock.setFixedTime(new Date('2027-01-08T10:00:00')); await tick('m2', true, new Date('2027-01-08T09:30:00').toISOString()); await p.reload(); ok(await isDone('fz') && (await cook('fz')).doneOn === '2027-01-08', `${T}: ticked in Smorgas Board: done here`);
    ok((await row('Bean chili').innerText()).includes('better'), `${T}: a renamed recipe has its new name`);
    await give(LIST({ meals: [M('m2', 'Beef stew')] })); await p.reload(); ok((await row('Bean chili').innerText()).includes('No longer in Smorgas Board') && !await row('Bean chili').locator('a').count(), `${T}: a deleted one keeps its name, no link`);
    // ---- the next turn starts empty
    await give(LIST()); await at('2027-01-09T09:00:00'); ok(!await p.locator('.cook-rows').count() && !(await p.evaluate(() => cookHandoff(appData, todayString()))).turns.length, `${T}: the day after, nothing of it is left`);
    await at('2027-01-11T09:00:00'); got = await names(); ok(got.join() === 'Choose freezer meals for Saturday', `${T}: next week's turn is asked again`, got);
    await ask.locator('.days-task-name').click(); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150); ok(await ask.locator('.done-check').isChecked(), `${T}: none picked is an answer too`);
    await at('2027-01-12T09:00:00'); ok(!(await names()).length, `${T}: and isn't asked again`);
    await p.evaluate(() => { openEntry = null; comingDay = '2027-01-16'; renderView(); }); await p.evaluate(() => commitChange('x', d => saveCookPicks(d, 'fz', [{ id: 'm1', name: 'Bean chili' }], '2027-01-16', todayString()))); ok(await p.locator('.coming-day .cook-rows .step-row').count() === 1, `${T}: under Coming up too`);
    await p.locator('.coming-day .cook-rows .done-check').click(); ok(await isDone('fz') && (await cook('fz')).doneOn === '2027-01-12', `${T}: ticked early there`);
    await p.click('#undo'); ok(!await isDone('fz') && !(await cook('fz')).picks[0].done, `${T}: one Undo`);
    // next week's turn done early, from the card on Next week
    await at('2027-01-15T09:00:00'); await setup([{ ...FZ, pinnedDay: 2 }]); await p.evaluate(() => { commitChange('x', d => { d.week.entries.forEach(e => Object.assign(e, { done: true, doneDate: '2027-01-13' })); d.tasks[0].lastDone = '2027-01-13'; }); commitChange('x', d => saveCookPicks(d, 'fz', [{ id: 'm1', name: 'Bean chili' }], cookDate(d, d.tasks[0], todayString()), todayString())); });
    ok((await cook('fz')).forDate === '2027-01-20', `${T}: with this week's done, the picks are for next week's`, await cook('fz')); await p.evaluate(() => { comingDay = '2027-01-20'; renderView(); }); await p.locator('.coming-day .cook-rows .done-check').click();
    ok(await isDone('fz') && await p.evaluate(() => !previewNextWeek(appData, todayString()).entries.some(e => e.taskId === 'fz')), `${T}: done early, next week doesn't plan it again`);
    // steps of its own, a mix, an empty list, a deleted task, a backup
    await at('2027-01-06T09:00:00'); await setup([{ ...MX, parts: [{ id: 's1', name: 'Wash jars', minutes: 5 }, { id: 's2', name: 'Label', minutes: 5 }] }]); await ask.count();
    await p.evaluate(() => { commitChange('x', d => saveCookPicks(d, 'mx', [{ id: 'x1', name: 'Taco seasoning' }, { id: 'x2', name: 'Blackened mix' }], '2027-01-06', todayString())); renderView(); });
    ok(await p.locator('.cook-rows .step-row').count() === 2 && (await shared()).turns[0].kind === 'mixes', `${T}: a task with steps has the picks under it once`);
    await row('Taco').locator('.done-check').click(); await row('Blackened').locator('.done-check').click(); ok(await isDone('mx') && await p.evaluate(() => appData.week.entries.every(e => e.done)), `${T}: both done finishes all its steps`);
    await give(LIST({ mixes: [] })); await setup([{ id: 'm2', name: 'Spice mixes', kind: 'pinned', pinnedDay: 2 }]); await p.locator('[data-line="c:m2"] .days-task-name').click(); ok((await p.locator('.form-dialog').innerText()).includes('Find spice mixes') && !await p.locator('.form-dialog [data-dialog-act=save]').count(), `${T}: nothing there yet: says where to find them`); await p.screenshot({ path: `${shots}/${T}-cook-empty.png` }); await p.click('.form-dialog [data-dialog-act=cancel]'); await p.waitForTimeout(100);
    await give(LIST()); await p.reload(); await p.locator('[data-line="c:m2"] .days-task-name').click(); ok((await p.$$eval('.form-dialog .cook-group>strong', l => l.map(x => x.textContent))).join() === 'Running low,Not made yet,The others', `${T}: mixes by what is left`); await p.screenshot({ path: `${shots}/${T}-cook-mixes.png` }); await pick('Ranch'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => JSON.stringify(normalizeData(clone(appData)).tasks[0].cook) === JSON.stringify(appData.tasks[0].cook)), `${T}: kept in saves and backups`);
    await p.evaluate(() => commitChange('x', d => { d.tasks[0].paused = true; })); ok(!(await shared()).turns.length, `${T}: paused: not shared`); await p.click('#undo');
    // ---- S371: the recipes' prep times plus 5 minutes each, for that turn only
    const TIMED = (chili = 20, more = {}) => LIST({ meals: [M('m1', 'Bean chili', { prep: chili, total: 90 }), M('m2', 'Beef stew', { prep: 30, total: 180, line: 'Add the potatoes on the day' }), M('m3', 'Lemon garlic chicken thighs', { prep: null, total: null })], ...more });
    const mins = (preview = false) => p.evaluate(pre => { const e = (pre ? previewNextWeek(appData, todayString()) : appData.week).entries.find(e => e.taskId === 'fz' && !e.skipped); return entryMinutes(appData, e); }, preview), dayOf = () => p.evaluate(() => appData.week.entries.find(e => e.taskId === 'fz').day);
    await give(TIMED()); await at('2027-01-08T09:00:00'); await setup([{ ...FZ, minutes: 45 }]); ok(await mins() === 45, `${T}: S371 before picking, the task's own time`);
    await p.evaluate(() => openCookPicks('fz')); await p.waitForTimeout(150); await pick('Bean chili'); await pick('Beef stew');
    ok((await p.locator('.pick-total').innerText()) === '2 picked, 60 min' && (await p.locator('.form-dialog .choice-option', { hasText: 'Beef stew' }).innerText()).includes('Add the potatoes on the day · 30 min prep'), `${T}: S371 the window adds them up`, await p.locator('.form-dialog').innerText());
    await pick('Lemon'); ok((await p.locator('.pick-total').innerText()).includes('1 has no prep time yet'), `${T}: S371 and says when one has none`); await p.screenshot({ path: `${shots}/${T}-cook-time-window.png` }); await pick('Lemon'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150);
    const was = await dayOf(); ok(await mins() === 60 && await mins(true) === 45, `${T}: S371 20 + 30 + 5 each; next week's turn keeps its own`, [await mins(), await mins(true)]);
    await p.evaluate(() => { showView('week'); openEntry = 'e:' + appData.week.entries.find(e => e.taskId === 'fz').id; renderView(); document.querySelector('.cook-box').scrollIntoView({ block: 'center' }); }); ok((await p.locator('.plan-task.open').innerText()).includes('60 min'), `${T}: S371 on its card`); await p.screenshot({ path: `${shots}/${T}-cook-time-card.png` });
    await give(TIMED(300)); await p.reload(); ok(await mins() === 340 && await dayOf() === was, `${T}: S371 a prep time changed in Smorgas Board comes along, the day stays`, [await mins(), await dayOf(), was]);
    await at('2027-01-09T09:00:00'); ok(await dayOf() === was && await mins() === 340, `${T}: S371 a longer day doesn't move it later either`); await give(TIMED()); await p.reload();
    await p.locator('.days-task', { hasText: 'Make freezer meals' }).locator('.done-check').click(); ok(await p.evaluate(() => appData.doneLog.at(-1).minutes) === 60 && await mins() === 60, `${T}: S371 done, counted as 60`); await p.click('#undo'); ok(await mins() === 60, `${T}: S371 and back`);
    await p.evaluate(() => commitChange('x', d => saveCookPicks(d, 'fz', [{ id: 'm1', name: 'Bean chili', minutes: 20 }, { id: 'm3', name: 'Lemon garlic chicken thighs', minutes: null }], '2027-01-09', todayString()))); await p.reload();
    ok(await mins() === 45 && (await row('Lemon').innerText()).includes('No prep time in its recipe yet') && !(await row('Bean chili').innerText()).includes('No prep'), `${T}: S371 one without a prep time: at least the task's own time, and it says which`, await mins()); await p.screenshot({ path: `${shots}/${T}-cook-time-none.png` });
    await p.evaluate(() => commitChange('x', d => { d.tasks[0].minutes = 0; })); ok(await mins() === 0, `${T}: S371 a task set to 0 minutes stays 0`); await p.click('#undo');
    await setup([{ ...FZ, minutes: 45, parts: [{ id: 's1', name: 'Wash jars', minutes: 5 }] }]); await p.evaluate(() => commitChange('x', d => saveCookPicks(d, 'fz', [{ id: 'm1', name: 'Bean chili', minutes: 20 }], '2027-01-09', todayString()))); ok(await mins() === 5, `${T}: S371 steps with their own minutes keep them`);
    // picked the day before the week is planned: the plan counts it at that length, beside the other tasks
    await at('2027-01-11T09:00:00'); await setup([{ ...FZ, minutes: 45 }]); await p.evaluate(() => commitChange('x', d => saveCookPicks(d, 'fz', [{ id: 'm1', name: 'Bean chili', minutes: 100 }], '2027-01-16', todayString()))); await at('2027-01-12T09:00:00');
    await p.evaluate(() => saveQuietly(d => { d.tasks[0].cook.picks[0].minutes = 100; })); ok(await mins() === 105 && await p.evaluate(() => planCandidates(appData, '2027-01-12', 0)[0].minutes) === 105, `${T}: S371 picked before the week began`, await mins());
    await give(LIST()); await at('2027-01-06T09:00:00'); await setup([MX]);
    // ---- S370, S372-S374: the list under Quick add's name box
    const shut = async () => { await p.locator('.form-dialog [data-dialog-act=cancel]').last().click(); await p.waitForTimeout(120); if (await p.locator('.form-dialog').count()) { await p.locator('.form-dialog').last().getByText(/don.t save|discard/i).first().click().catch(() => {}); await p.waitForTimeout(120); } };
    const box = p.locator('.form-dialog [data-field=name]'), drop = p.locator('.form-dialog .name-drop'), typed = async t => { await box.fill(t); return (await drop.locator('button').evaluateAll(l => l.map(b => [...b.children].map(x => x.textContent).join(' / ')))).join(' | '); };
    const SB = 'From your recipes in Smorgas Board', F0 = `Make freezer meals / ${SB}`, S0 = `Make spice mixes / ${SB}`, F1 = ' | Open “Make freezer meals” / Already planned for Saturday', S1 = ' | Open “Make spice mixes” / Already planned for today';
    for (const [label, tasks] of [['neither', []], ['freezer', [FZ]], ['spice', [MX]], ['both', [FZ, MX]]]) {
      await setup(tasks); await p.click('#quickAdd'); ok(!await drop.isVisible(), `${T}: ${label}: nothing when Quick add opens`); const has = id => tasks.some(t => t.id === id), a = await typed('Freezer'), b = await typed('Spice');
      ok(a === F0 + (has('fz') ? F1 : '') && b === S0 + (has('mx') ? S1 : ''), `${T}: S373 ${label} there already: both words answer the same way`, [a, b]); await shut();
    }
    await p.click('#quickAdd'); for (const [t, want] of [['make', ''], ['Vacuum', ''], ['spic', ''], ['Organize spice drawer', S0 + S1], ['Make freezer meals', F1.slice(3)], ['', '']]) { const g = await typed(t); ok(g === want, `${T}: '${t}' typed: ${want || 'nothing'}`, g); }
    const top = () => p.locator('.form-dialog [data-field=minutes]').evaluate(e => e.getBoundingClientRect().top), y = await top(); await typed('Freezer'); await p.waitForTimeout(100); await p.screenshot({ path: `${shots}/${T}-cook-drop.png` }); ok(await top() === y, `${T}: S374 the list opens over the form, nothing moves`);
    await p.locator('.form-dialog-title').click(); ok(!await drop.isVisible() && await box.inputValue() === 'Freezer' && await p.locator('.form-dialog').count() === 1, `${T}: S374 a tap beside it closes it`);
    await typed('Freezer'); await box.press('Escape'); ok(!await drop.isVisible() && await p.locator('.form-dialog').count() === 1, `${T}: S374 Escape closes only the list`); await typed('Freezer'); await box.press('Enter'); ok(!await drop.isVisible() && (!await p.locator('.form-dialog').count() || await box.inputValue() === 'Freezer') && await p.evaluate(() => !appData.tasks.some(t => cookKind(t) && !['fz', 'mx'].includes(t.id))), `${T}: S374 Enter keeps what was typed`);
    await typed('Freezer'); await box.press('ArrowDown'); ok(await p.evaluate(() => document.activeElement.textContent.startsWith('Make freezer')) && await drop.isVisible(), `${T}: S374 arrow keys go into the list`);
    await drop.locator('button').first().click(); ok(!await drop.isVisible() && await box.inputValue() === 'Make freezer meals' && await box.evaluate(e => e === document.activeElement), `${T}: a tap fills in the name and closes it`); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(300); ok(await p.evaluate(() => appData.tasks.filter(t => cookKind(t) === 'meals').length) === 2, `${T}: S373 another one can be added`);
    await setup([FZ, MX]); await p.click('#quickAdd'); await typed('Freezer'); await drop.locator('button').nth(1).click(); await p.waitForTimeout(400); ok(!await p.locator('.form-dialog').count() && await p.evaluate(() => currentView === 'week' && appData.tasks.length === 2) && await p.locator('#view .plan-task-name', { hasText: 'Make freezer meals' }).isVisible(), `${T}: S373 Open goes to the task, nothing added`);
    await setup([{ ...FZ, name: 'Freezer meal prep', paused: true }]); await p.click('#quickAdd'); ok((await typed('freezer')).endsWith('Open “Freezer meal prep” / Already there, paused'), `${T}: S373 a paused one with its own name`); await drop.locator('button').nth(1).click(); await p.waitForTimeout(400); ok(!await p.locator('.form-dialog').count() && await p.locator('.task-row[data-task-id=fz]').isVisible(), `${T}: S373 it opens on Tasks`);
    // Repeats first, then the name; an ordinary task; the keyboard up; large text; without Smorgas Board
    await setup([]); await p.click('#quickAdd'); await p.locator('.form-dialog [data-field=repeat]').click(); await p.waitForTimeout(200); ok(await typed('freezer') === F0, `${T}: also once it repeats`); await drop.locator('button').first().click(); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(250); ok(await p.evaluate(() => appData.tasks.length === 1 && cookKind(appData.tasks[0]) === 'meals' && isRepeating(appData.tasks[0])), `${T}: saved`);
    await p.click('#quickAdd'); await typed('Defrost freezer'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(250); ok(await p.evaluate(() => appData.tasks.some(t => t.name === 'Defrost freezer' && !cookKind(t))), `${T}: S372 Defrost freezer stays an ordinary task`);
    await p.setViewportSize({ width: 360, height: 404 }); await setup([FZ]); await p.evaluate(() => document.documentElement.style.setProperty('--text-factor', '1.3')); await p.click('#quickAdd'); await typed('Freezer'); await p.waitForTimeout(150);
    ok(await drop.locator('button').evaluateAll(l => l.every(b => { const r = b.getBoundingClientRect(), x = document.elementFromPoint(r.left + 20, r.bottom - 4); return r.bottom <= innerHeight && b.contains(x); })), `${T}: S374 both rows show with the keyboard up, in large text`); await p.screenshot({ path: `${shots}/${T}-cook-drop-keyboard.png` }); await shut(); await p.evaluate(() => document.documentElement.style.removeProperty('--text-factor')); await p.setViewportSize({ width: 360, height: 760 });
    await give(null); await p.click('#quickAdd'); ok(!await typed('freezer'), `${T}: nothing for someone without Smorgas Board`); await shut(); await give(LIST());
    // ---- S376: choosing them in the window itself
    const TF = TIMED(), fld = p.locator('.form-dialog .cook-field'), mbox = p.locator('.form-dialog [data-field=minutes]').last(), saveTop = async () => { await p.locator('.form-dialog [data-dialog-act=save]').last().click(); await p.waitForTimeout(300); };
    const only = () => p.evaluate(() => { const t = appData.tasks.at(-1), e = appData.week.entries.find(e => e.taskId === t.id); return { n: appData.tasks.length, name: t.name, own: t.minutes, picks: t.cook?.picks.map(x => x.id).join() ?? null, asked: !!t.cook?.asked, over: t.cook?.minutes ?? null, mins: e ? entryMinutes(appData, e) : null, turn: turnMinutes(t) }; });
    await give(TF); await at('2027-01-06T09:00:00'); await setup([]); await p.click('#quickAdd'); ok(!await fld.isVisible(), `${T}: S376 no box for an ordinary task`); await box.fill('Vacuum'); ok(!await fld.isVisible(), `${T}: S376 nor with its name`);
    await typed('Freezer'); await drop.locator('button').first().click(); ok(await fld.isVisible() && (await fld.innerText()).trim() === 'Choose meals', `${T}: S376 the box shows`); await fld.click(); await p.waitForTimeout(150); await pick('Bean chili'); await pick('Beef stew'); await saveTop();
    ok(await p.locator('.form-dialog').count() === 1 && /\(2\)[\s\S]*Bean chili[\s\S]*20 min prep[\s\S]*Beef stew/.test(await fld.innerText()) && await mbox.inputValue() === '60', `${T}: S376 picked meals listed, minutes filled in`, [await fld.innerText(), await mbox.inputValue()]); await p.evaluate(() => document.activeElement.blur()); await p.screenshot({ path: `${shots}/${T}-cook-field.png` });
    ok(await p.evaluate(() => !appData.tasks.length), `${T}: S376 nothing saved yet`); await p.locator('.form-dialog [data-dialog-act=cancel]').click(); await p.waitForTimeout(200); ok(!await p.locator('.form-dialog').count() && await p.evaluate(() => !appData.tasks.length) && !(await shared()).turns.length, `${T}: S376 X leaves nothing behind`);
    const start = async () => { await p.click('#quickAdd'); ok(await p.locator('.cook-field .cook-pick').count() === 0, `${T}: S376 opens empty`); await box.fill('Make freezer meals'); await box.press('Escape'); await fld.click(); await p.waitForTimeout(150); await pick('Bean chili'); await pick('Beef stew'); await saveTop(); };
    await start(); await saveTop(); got = await only(); ok(got.n === 1 && got.picks === 'm1,m2' && !got.asked && got.mins === 60 && got.over === null, `${T}: S376 saved with its picks`, got); h = await shared(); ok(h.turns[0]?.date === '2027-01-06' && h.turns[0].picks.length === 2, `${T}: S376 Smorgas Board knows at once, the day is today`, h);
    await p.evaluate(() => showView('today')); ok(!(await names()).length, `${T}: S376 Today doesn't ask`, await names()); await p.click('#undo'); ok(await p.evaluate(() => !appData.tasks.length) && !(await shared()).turns.length, `${T}: S376 one Undo takes back both`);
    await start(); await mbox.fill('90'); await saveTop(); got = await only(); ok(got.mins === 90 && got.over === 90, `${T}: S376 her own number wins`, got); const nid = await p.evaluate(() => appData.tasks.at(-1).id);
    await p.evaluate(id => commitChange('x', d => saveCookPicks(d, id, [{ id: 'm1', name: 'Bean chili', minutes: 20 }], '2027-01-06', todayString())), nid); got = await only(); ok(got.over === null, `${T}: S376 until other meals are picked`, got);
    // typed first, then picked, taken off again; the name changed away and back
    await setup([]); await p.click('#quickAdd'); await mbox.fill('45'); await box.fill('Make freezer meals'); await box.press('Escape'); await fld.click(); await p.waitForTimeout(150); await pick('Bean chili'); await saveTop(); ok(await mbox.inputValue() === '25', `${T}: S376 picking replaces a number`); await box.fill('Vacuum'); ok(await mbox.inputValue() === '45' && !await fld.isVisible(), `${T}: S376 another name: its own number again`); await box.fill('Make freezer meals'); ok(await mbox.inputValue() === '25' && await fld.locator('.cook-pick').count() === 1, `${T}: S376 and back`); await box.press('Escape');
    // Repeats carries them over, both ways
    await p.locator('.form-dialog [data-field=repeat]').click(); await p.waitForTimeout(250); ok(await mbox.inputValue() === '25' && await fld.locator('.cook-pick').count() === 1, `${T}: S376 Repeats keeps them`); await p.locator('.form-dialog [data-field=repeat]').click(); await p.waitForTimeout(250); ok(await mbox.inputValue() === '25' && await fld.locator('.cook-pick').count() === 1, `${T}: S376 and back to once`);
    await p.locator('.form-dialog [data-field=repeat]').click(); await p.waitForTimeout(250); await saveTop(); got = await only(); ok(got.own === 45 && got.turn === 25 && got.picks === 'm1', `${T}: S376 repeating: the picks are the first turn's, the other turns keep 45`, got);
    // Edit task
    await p.evaluate(() => openTaskDialog(appData.tasks.at(-1))); await p.waitForTimeout(150); ok(await mbox.inputValue() === '25' && await fld.locator('.cook-pick').count() === 1, `${T}: S376 Edit task has them`); await p.screenshot({ path: `${shots}/${T}-cook-field-edit.png` }); let undos = await p.evaluate(() => undoStack.length); await saveTop(); ok(await p.evaluate(() => undoStack.length) === undos && (await only()).own === 45, `${T}: S376 saved unchanged: nothing changes`, await only());
    await p.evaluate(() => openTaskDialog(appData.tasks.at(-1))); await p.waitForTimeout(150); await fld.click(); await p.waitForTimeout(150); await pick('Beef stew'); await saveTop(); ok(await mbox.inputValue() === '60', `${T}: S376 one more in Edit task`); await saveTop(); got = await only(); ok(got.picks === 'm1,m2' && got.turn === 60 && got.own === 45, `${T}: S376 and saved`, got);
    await p.evaluate(() => openTaskDialog(appData.tasks.at(-1))); await p.waitForTimeout(150); await mbox.fill('80'); await saveTop(); got = await only(); ok(got.turn === 80 && got.own === 45, `${T}: S376 a number typed there counts for this turn`, got);
    await setup([]); await p.click('#quickAdd'); await box.fill('Make spice mixes'); ok((await fld.innerText()).trim() === 'Choose mixes', `${T}: S376 the same for mixes`); await box.press('Escape'); await saveTop(); got = await only(); ok(got.picks === null && got.own === 15, `${T}: S376 skipped: nothing picked`, got); await p.evaluate(() => showView('today')); ok((await names()).join() === 'Choose spice mixes for today', `${T}: S376 and then it asks`, await names());
    await give(null); await p.click('#quickAdd'); await box.fill('Make freezer meals'); ok(!await fld.isVisible(), `${T}: S376 not without Smorgas Board`); await shut(); await give(LIST());
    await at('2027-01-06T09:00:00'); await setup([{ id: 'm2', name: 'Spice mixes', kind: 'pinned', pinnedDay: 2 }]); await p.evaluate(() => { commitChange('x', d => saveCookPicks(d, 'm2', [{ id: 'x3', name: 'Ranch mix' }], '2027-01-06', todayString())); });
    // ---- Smorgas Today
    const today = page === 'test.html' ? 'today/test.html' : 'today/index.html'; await at('2027-01-06T12:00:00', today);
    ok(await p.locator('.cook-rows .step-row').count() === 1, `${T}: Smorgas Today has the picks`); await p.screenshot({ path: `${shots}/${T}-cook-smorgastoday.png` });
    await p.locator('.days-task[data-line="c:m2"]').click(); await p.waitForSelector('.form-dialog'); await pick('Taco'); await p.click('.form-dialog [data-dialog-act=save]'); await p.waitForTimeout(150); ok(await p.locator('.cook-rows .step-row').count() === 2, `${T}: and can choose`);
    await row('Ranch').locator('.done-check').click(); ok((await shared()).turns[0].picks.some(x => x.done), `${T}: and tick, shared too`);
    c = await cook('m2'); await give(LIST({ ticks: [{ turn: c.id, id: 'x1', done: true, at: new Date('2027-01-06T13:00:00').toISOString() }] })); await p.reload(); ok(await p.locator('.days-task.done', { hasText: 'Spice mixes' }).count() === 1, `${T}: a tick from Smorgas Board finishes it there too`);
    ok(!errors.length, `${T}: no errors`, errors); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
