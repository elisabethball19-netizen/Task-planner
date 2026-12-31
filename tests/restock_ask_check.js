/* Logic checks for D11 restock reminders: linking a supply to its task in Edit supply (both ways, limits, cancel, Back, Undo,
   every-day tasks count only), when Today asks (turn kinds, bought since, answered, paused, season, deleted, counting, steps),
   several tasks on one supply (S312: one question, one answer, each its own days or times, buying, ticks),
   Add to list / Still have some, buying restarts the count, a long count outlives the done log's limit, the Today app.
   Run from the repo root: node tests/restock_ask_check.js */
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
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
const LONG = 'Unscented extra-gentle laundry detergent for the sensitive-skin wash, the big blue jug', LONGT = 'Wash the children’s school uniforms, sports kit and bedding';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }); const p = await ctx.newPage();
    p.setDefaultTimeout(6000); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-23T10:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(([LONG, LONGT]) => { commitChange('seed', d => { d.settings.setupDone = true;
      const add = (id, name, f) => d.tasks.push({ ...makeTask({ name, minutes: 5, ...f }), id });
      add('filter', 'Change the furnace filter', { every: 3, unit: 'month', lastDone: '2026-10-01' });
      add('dish', 'Run the dishwasher', { kind: 'always', unit: 'day' });
      add('wash', LONGT, { every: 1, unit: 'week', lastDone: '2026-12-22' });
      add('steps', 'Mop floors', { every: 2, lastDone: null, parts: [{ id: 'pa', name: 'Kitchen', lastDone: '2026-12-20' }, { id: 'pb', name: 'Entry', lastDone: '2026-12-20' }] });
      add('once', 'Buy a rug', { repeats: false }); add('off', 'Paused task', { paused: true });
      for (const [id, name] of [['sf', 'Furnace filters'], ['sp', 'Dishwasher pods'], ['sl', LONG]]) d.supplies.push({ ...makeSupply(name), id }); }); }, [LONG, LONGT]);
    const sup = id => p.evaluate(id => JSON.parse(JSON.stringify(findSupply(id))), id);
    const asks = day => p.evaluate(day => supplyQuestions(day ? { ...appData, week: null } : appData, day || todayString()).map(x => x.supply.id + ':' + x.why).join('|'), day);   // a given day: by schedule alone, no plan
    const top = () => p.locator('.form-dialog').last(), one = async () => { await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(90); }, save = async () => { await one(); if (await p.locator('.form-dialog [data-field=name]').count() && await p.locator('.form-dialog').count() === 1) await one(); };   // the task's window, then the supply's
    const go = v => p.click(`#bottomNav [data-view=${v}]`), open = async id => { await go('restock'); await p.locator(`.supply-item[data-supply-id=${id}] .supply-name`).click(); await p.waitForTimeout(40); }, plus = async () => { await top().locator('[data-action=add-ask]').click(); await p.waitForTimeout(40); },
      edit = async id => { await open(id); if (await top().locator('[data-ask-index]').count()) { await top().locator('[data-ask-index]').first().click(); await p.waitForTimeout(40); } else await plus(); };
    const pick = async name => { await top().locator('[data-field=ask-task]').click(); await p.waitForTimeout(40); await p.locator('.choice-option', { hasText: name }).first().click(); await p.waitForTimeout(120); };
    ok(await asks() === '', `${T}: nothing asked without a link`);
    // linking
    await edit('sf'); ok(!await top().locator('[data-ask-when]').isVisible() && (await top().locator('[data-field=ask-task]').innerText()).trim() === 'Pick a task' && (await p.locator('.form-dialog').first().innerText()).includes('None yet'), `${T}: a supply starts with no tasks, and the task window with no more questions`);
    await top().locator('[data-field=ask-task]').click(); await p.waitForTimeout(40);
    const listed = await p.locator('.choice-option').allInnerTexts();
    ok(listed.length === 4 && !listed.join().includes('Buy a rug') && !listed.join().includes('Paused'), `${T}: offers repeating tasks only (${listed.length})`);
    await p.goBack(); await p.waitForTimeout(80); ok(await p.locator('.form-dialog').count() === 2, `${T}: Back closes only the task list`);
    await pick('furnace filter');
    ok(await top().locator('[data-ask-mode=before]').getAttribute('aria-pressed') === 'true' && await top().locator('[data-field=ask-number]').inputValue() === '7', `${T}: a rare task starts on Before it’s due, 7 days`);
    ok((await top().locator('[data-ask-summary]').innerText()) === 'Asks 7 days before Change the furnace filter. Next: Dec 31.', `${T}: sentence (${await top().locator('[data-ask-summary]').innerText()})`);
    for (const bad of ['0', '61', '', '2.5']) { await top().locator('[data-field=ask-number]').fill(bad); await one(); ok(await p.locator('.form-dialog').count() === 2 && (await top().innerText()).includes('Days go from 1 to 60'), `${T}: "${bad}" days refused`); }
    await top().locator('[data-field=ask-number]').fill('10'); await p.screenshot({ path: `${shots}/${T}-ask-edit-before-360.png` });
    for (let i = 0; i < 2; i++) { await top().locator('[aria-label=Cancel]').click(); await p.waitForTimeout(80); } ok(!(await sup('sf')).ask, `${T}: X saves nothing`);
    await edit('sf'); await pick('furnace filter'); await save();
    ok((await sup('sf')).ask.mode === 'before' && (await p.locator('.supply-item[data-supply-id=sf] .supply-ask').innerText()) === 'Asks 7 days before Change the furnace filter', `${T}: saved, and the supply says so on Restock`);
    await p.click('#undo'); ok(!(await sup('sf')).ask, `${T}: Undo removes the link`); await p.click('#redo');
    await edit('sp'); await pick('dishwasher');
    ok(await top().locator('[data-ask-mode=before]').isDisabled() && await top().locator('[data-field=ask-number]').inputValue() === '30', `${T}: an every-day task can only count (30 times)`);
    await top().locator('[data-field=ask-number]').fill('4'); await save();
    await edit('sl'); await pick('school uniforms'); ok(await top().locator('[data-ask-mode=after]').getAttribute('aria-pressed') === 'true', `${T}: a weekly task starts on After it’s done`);
    await top().locator('[data-ask-mode=before]').click(); await top().locator('[data-field=ask-number]').fill('1'); await save();
    await p.screenshot({ path: `${shots}/${T}-ask-restock-360.png` });
    // before a turn
    ok(await asks('2026-12-23') === '' && (await asks('2026-12-24')) === 'sf:Change the furnace filter is due Dec 31', `${T}: asks from 7 days before (${await asks('2026-12-24')})`);
    ok((await asks('2026-12-30')).includes('due tomorrow') && (await asks('2026-12-31')).includes('filter is due today') && (await asks('2027-01-20')).includes('filter is due today'), `${T}: tomorrow, today, and still when it is late`);
    const when = async (change, day = '2026-12-28') => p.evaluate(([c, day]) => { const d = clone(appData); d.week = null; new Function('d', c)(d); return supplyQuestions(d, day).filter(x => x.supply.id === 'sf').length; }, [change, day]);
    const F = "const t=d.tasks.find(x=>x.id==='filter'),s=d.supplies.find(x=>x.id==='sf');";
    ok(await when(F) === 1 && await when(F + 't.paused=true') === 0 && await when(F + 't.months=[6]') === 0 && await when("d.tasks=d.tasks.filter(x=>x.id!=='filter')") === 0 && await when(F + 't.repeats=false') === 0, `${T}: not when the task is paused, out of season, deleted or one-time`);
    ok(await when(F + "s.boughtOn='2026-11-01'") === 0 && await when(F + "s.boughtOn='2026-09-01'") === 1 && await when(F + 's.low=true') === 0, `${T}: not when bought since it was last done, or already on To buy`);
    ok(await when(F + "Object.assign(t,{kind:'interval',startDate:'2027-01-02'})") === 1 && await when(F + "Object.assign(t,{kind:'interval',startDate:'2027-01-09'})") === 0 && await when(F + "Object.assign(t,{kind:'pinned',days:[2],every:1,unit:'week'});s.ask.days=2") === 1 && await when(F + "Object.assign(t,{kind:'pinned',days:[5],every:1,unit:'week'});s.ask.days=2") === 0, `${T}: exact dates and set days`);
    ok(await when(F + 't.lastDone=null', '2026-12-23') === 1, `${T}: a never-done task counts as due`);
    const plan = c => p.evaluate(c => { const d = clone(appData), t = d.tasks.find(x => x.id === 'filter'); new Function('d', 't', c)(d, t); return nextTurn(d, t, '2026-12-23'); }, c);
    ok(await plan("d.week.entries=d.week.entries.filter(e=>e.taskId!=='filter');d.week.entries.push(newEntry({taskId:'filter',day:4}))") === '2026-12-25' && await plan("d.week.entries.filter(e=>e.taskId==='filter').forEach(e=>e.skipped=true)") >= '2026-12-28', `${T}: follows this week's plan, then next week's preview`);
    // S144: a Roughly task the trip keeps off, or missed on a past day, isn't 'due today'
    const away = (from, to, entry) => p.evaluate(([from, to, entry]) => { const d = clone(appData), t = d.tasks.find(x => x.id === 'filter'); t.lastDone = '2026-06-01'; d.week.entries = d.week.entries.filter(e => e.taskId !== 'filter'); if (entry !== null) d.week.entries.push(newEntry({ taskId: 'filter', day: entry }));
      if (from) d.events.push(touch({ id: 'tr', kind: 'trip', name: 'Idaho', date: from, endDate: to, repeat: 'none', repeatUntil: null, extraPrep: [], done: {} })); return [nextTurn(d, t, '2026-12-23'), supplyQuestions(d, '2026-12-23').filter(x => x.supply.id === 'sf').map(x => x.why).join()].join(' '); }, [from, to, entry]);
    const cases = [await away('2026-12-21', '2026-12-27', null), await away('2026-12-21', '2026-12-27', 1), await away(null, null, 1), await away('2026-12-21', '2027-01-10', null)];
    ok(cases.every(x => !x.includes('due today')) && cases.slice(0, 3).every(x => x >= '2026-12-28' && x < '2027-01-04') && cases[3].startsWith('2027-01-11'), `${T}: S144: not 'due today' when it can't be planned today (${cases.join(' | ')})`);
    // on Today
    await p.clock.setFixedTime(new Date('2026-12-28T10:00:00')); await p.reload();
    const q = id => p.locator(`.restock-ask[data-supply-id=${id}]`);
    ok(await q('sf').count() === 1 && (await q('sf').innerText()).startsWith('Furnace filters: running low?'), `${T}: Today asks`);
    await q('sf').locator('[data-action=restock-no]').click();
    ok(await q('sf').count() === 0 && !(await sup('sf')).low && await asks('2027-01-30').then(a => !a.includes('sf:')), `${T}: Still have some: not again for this turn`);
    await p.locator('.undo-toast .toast-undo').click(); ok(await q('sf').count() === 1, `${T}: Undo asks again`);
    await q('sf').locator('[data-action=restock-yes]').click();
    ok((await sup('sf')).low && await q('sf').count() === 0 && await p.locator('.undo-toast').count() === 0, `${T}: Add to list puts it on To buy`);
    const key = (page === 'test.html' ? 'mealRotationTestSandboxV1:' : '') + 'sharedHandoffV1:restock';
    ok((await p.evaluate(k => localStorage.getItem(k), key)).includes('Furnace filters'), `${T}: and on the grocery hand-off`);
    await go('restock'); await p.locator('[data-bought=sf]').click();
    ok((await sup('sf')).boughtOn === '2026-12-28' && (await sup('sf')).ask.taskId === 'filter' && !(await asks('2027-02-01')).includes('sf:'), `${T}: bought: quiet until the task has been done`);
    await p.evaluate(() => commitChange('Done', d => markDone(d, 'filter', null, false, '2026-12-31')));
    ok((await asks('2027-03-25')).includes('sf:'), `${T}: asks again before the turn after that`);
    // counting
    const done = (day, id = 'dish', part = null) => p.evaluate(([day, id, part]) => commitChange('Done', d => markDone(d, id, part, true, day)), [day, id, part]);
    const tick = async n => p.clock.setFixedTime(new Date(Date.parse('2026-12-28T10:00:00') + n * 60000)); let min = 1;
    for (const day of ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-27']) { await tick(min++); await done(day); }
    ok(!(await asks()).includes('sp:'), `${T}: 3 days done of 4 does not ask (a day counts once)`);
    await go('today'); await p.locator('.days-task', { hasText: 'Run the dishwasher' }).first().locator('input').click();
    ok((await q('sp').innerText()).includes('Run the dishwasher: done 4 times'), `${T}: the 4th tick asks at once`);
    await p.screenshot({ path: `${shots}/${T}-ask-today-360.png`, fullPage: true });
    ok(await p.evaluate(() => document.documentElement.scrollWidth) === 360, `${T}: no sideways scroll`);
    await p.locator('.days-task', { hasText: 'Run the dishwasher' }).first().locator('input').click(); ok(await q('sp').count() === 0, `${T}: unticking takes the question back`);
    await p.locator('.days-task', { hasText: 'Run the dishwasher' }).first().locator('input').click();
    await q('sp').locator('[data-action=restock-no]').click(); ok((await p.locator('.undo-toast').innerText()).includes('Asks again after 1 more time'), `${T}: Still have some: again after a quarter as many`);
    await tick(min++); await done('2026-12-29'); ok((await asks()).includes('sp:'), `${T}: and it does`);
    await go('restock'); const sw = p.locator('[data-low=sp]'); await sw.click(); ok((await sup('sp')).low, `${T}: switched on by hand`); await tick(min++); await p.locator('[data-low=sp]').click();
    ok(!(await asks()).includes('sp:'), `${T}: switched off again without buying: not asked at once`);
    await p.locator('[data-low=sp]').click(); await tick(min++); await p.click('[data-action=all-bought]');
    ok(await p.evaluate(() => supplyUses(appData, findSupply('sp').ask, findTask('dish'))) === 0 && (await sup('sp')).boughtOn && (await sup('sp')).ask.askAt === null, `${T}: Reset all starts a new count`);
    // changing the link
    await tick(min++); await done('2026-12-30'); const since = (await sup('sp')).ask.since;
    await edit('sp'); ok((await top().locator('[data-ask-summary]').innerText()).includes('Done 1 so far'), `${T}: Edit shows the count so far`);
    await p.screenshot({ path: `${shots}/${T}-ask-edit-after-360.png` });
    await top().locator('[data-field=ask-number]').fill('9'); await save(); ok((await sup('sp')).ask.since === since && (await sup('sp')).ask.times === 9, `${T}: a new number keeps the count`);
    await edit('sp'); const before = await p.evaluate(() => undoStack.length); await save(); ok(await p.evaluate(() => undoStack.length) === before, `${T}: saving with no change adds no Undo step`);
    await tick(min++); await edit('sp'); await pick('Mop floors'); await save(); ok((await sup('sp')).ask.since > since, `${T}: another task starts a new count`);
    await tick(min++); await done('2026-12-28', 'steps', 'pa'); ok(await p.evaluate(() => supplyUses(appData, findSupply('sp').ask, findTask('steps'))) === 0, `${T}: a task with steps counts once every step is done`);
    await done('2026-12-28', 'steps', 'pb'); ok(await p.evaluate(() => supplyUses(appData, findSupply('sp').ask, findTask('steps'))) === 1, `${T}: then 1`);
    // the done log's limit
    const kept = await p.evaluate(() => { const d = clone(appData); d.supplies.find(s => s.id === 'sp').ask = { taskId: 'dish', mode: 'after', days: 7, times: 200, since: 1, askAt: null, answered: null }; d.doneLog = [];
      for (let i = 0; i < 200; i++) { d.doneLog.push({ id: 'l' + i, taskId: 'dish', partId: null, date: addDays('2027-01-01', i), minutes: 5, everyDay: true, changedAt: 1000 + i }); for (let k = 0; k < 7; k++) d.doneLog.push({ id: `o${i}-${k}`, taskId: 'wash', partId: null, date: addDays('2027-01-01', i), minutes: 5, everyDay: true, changedAt: 1000 + i }); }
      trimDoneLog(d); return [supplyUses(d, d.supplies.find(s => s.id === 'sp').ask, d.tasks.find(t => t.id === 'dish')), d.doneLog.length]; });
    ok(kept[0] === 200 && kept[1] < 1200, `${T}: 200 counted days survive the log's limit (${kept})`);
    await edit('sp'); await top().locator('[aria-label="Remove task"]').click(); await p.waitForTimeout(90); await one(); ok(!('ask' in await sup('sp')), `${T}: Remove task removes the link`);
    const long = await p.evaluate(() => { const b = JSON.parse(JSON.stringify(appData)); validateData(normalizeData(b)); return b.supplies.find(s => s.id === 'sf').ask.taskId; }); ok(long === 'filter', `${T}: the link is part of the saved data and its backup`);
    // S312: several tasks on one supply
    await p.evaluate(LONGT => commitChange('batteries', d => { const add = (id, name, f) => d.tasks.push({ ...makeTask({ name, minutes: 5, ...f }), id }); add('tags', 'Check air tags', { kind: 'interval', every: 3, unit: 'month', startDate: '2027-01-12' }); add('fire', 'Check fire alarms', { kind: 'interval', every: 6, unit: 'month', startDate: '2027-01-14' });
      d.supplies.push({ ...makeSupply('Batteries'), id: 'bat', ask: { taskId: 'tags', mode: 'before', days: 7, times: 30, since: 1, askAt: null, answered: null } }); }), LONGT);
    const rowText = () => p.locator('.supply-item[data-supply-id=bat] .supply-ask').innerText(), firstAsk = JSON.stringify((await sup('bat')).ask);
    ok(await rowText() === 'Asks 7 days before Check air tags', `${T}: a link saved before S312 shows as it did`);
    await open('bat'); await plus(); await top().locator('[data-field=ask-task]').click(); await p.waitForTimeout(40);
    ok(!(await p.locator('.choice-option').allInnerTexts()).join().includes('air tags'), `${T}: a linked task isn't offered twice`); await p.goBack(); await p.waitForTimeout(80);
    await one(); ok((await top().innerText()).includes('Pick the task that uses it.'), `${T}: a task is needed`);
    await pick('fire alarms'); await top().locator('[data-field=ask-number]').fill('14'); await p.screenshot({ path: `${shots}/${T}-ask-second-task-360.png` }); await one();
    ok((await top().locator('[data-ask-index]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')).join() === 'Check air tags · Asks 7 days before,Check fire alarms · Asks 14 days before'.replaceAll('·', '').replace(/  /g, ' ') && !(await sup('bat')).moreAsks, `${T}: both listed, nothing saved yet (${await top().locator('[data-ask-index]').allInnerTexts()})`);
    await p.screenshot({ path: `${shots}/${T}-ask-two-tasks-360.png` });
    await p.goBack(); await p.waitForTimeout(90); ok(!(await sup('bat')).moreAsks, `${T}: Back saves nothing`);
    await open('bat'); await plus(); await pick('fire alarms'); await top().locator('[data-field=ask-number]').fill('14'); await one(); await one();
    let b = await sup('bat'); ok(JSON.stringify(b.ask) === firstAsk && b.moreAsks.length === 1 && b.moreAsks[0].taskId === 'fire' && b.moreAsks[0].days === 14, `${T}: saved beside the first link, which is untouched`);
    ok(await rowText() === 'Linked to Check air tags and Check fire alarms', `${T}: Restock names both`); await p.screenshot({ path: `${shots}/${T}-ask-restock-two-360.png` });
    await p.click('#undo'); ok(!(await sup('bat')).moreAsks, `${T}: Undo takes off the second only`); await p.click('#redo');
    ok(await p.evaluate(() => { const d = JSON.parse(JSON.stringify(appData)); validateData(normalizeData(d)); return d.supplies.find(s => s.id === 'bat').moreAsks[0].taskId; }) === 'fire', `${T}: in the saved data and its backup`);
    // the question on a day, after a change; act: 'no' answers it, 'buy' buys on that day
    const bat = (day, c = '') => p.evaluate(([day, c]) => { const d = clone(appData); d.week = null; const s = d.supplies.find(x => x.id === 'bat'), t = d.tasks.find(x => x.id === 'tags'), f = d.tasks.find(x => x.id === 'fire'); new Function('d', 's', 't', 'f', c)(d, s, t, f); return supplyQuestions(d, day).filter(x => x.supply.id === 'bat').map(x => x.why.replace('\n', ' + ')).join('|'); }, [day, c]);
    ok(await bat('2026-12-30') === '' && await bat('2026-12-31') === 'Check air tags is due Jan 12, 2027 + Check fire alarms is due Jan 14, 2027', `${T}: one question, a line for each task (${await bat('2026-12-31')})`);
    const no = day => `answerAsk(d,s,'${day}');`;
    ok(await bat('2027-01-06', no('2026-12-31')) === '' && await bat('2027-01-14', no('2026-12-31') + "t.lastDone='2027-01-12';") === '' , `${T}: one answer settles both`);
    ok(await bat('2027-01-06', "f.startDate='2027-03-14';" + no('2027-01-06')) === '' && await bat('2027-03-01', "f.startDate='2027-03-14';" + no('2027-01-06') + "t.lastDone='2027-01-12';") === 'Check fire alarms is due Mar 14', `${T}: a task much later still gets its own question`);
    ok(await bat('2027-01-10', 's.low=true') === '' && await bat('2027-01-10', "s.boughtOn='2027-01-02'") === '', `${T}: on To buy or just bought quiets both`);
    ok(await bat('2027-01-13', "s.boughtOn='2027-01-02';f.lastDone='2026-07-14';t.lastDone='2027-01-12'") === '' && await bat('2027-03-10', "s.boughtOn='2027-01-02';f.startDate='2027-03-14';f.lastDone='2026-09-14';t.lastDone='2027-01-12'") === 'Check fire alarms is due Mar 14', `${T}: a pack another task has used since asks again after a month, not right away`);
    ok(await bat('2027-01-10', 'd.tasks=d.tasks.filter(x=>x!==t)') === 'Check fire alarms is due Jan 14' && await bat('2027-01-10', 't.paused=true') === 'Check fire alarms is due Jan 14', `${T}: one task deleted or paused: the other still asks`);
    // two counts, ticks and unticks
    const counts = await p.evaluate(() => { const d = clone(appData), s = d.supplies.find(x => x.id === 'bat'), ask = (taskId, times, since) => ({ taskId, mode: 'after', days: 7, times, since, askAt: null, answered: null });
      setSupplyAsks(s, [ask('dish', 4, 1), ask('wash', 4, 2)]); d.doneLog = []; for (const [id, n] of [['dish', 4], ['wash', 3]]) for (let i = 0; i < n; i++) d.doneLog.push({ id: id + i, taskId: id, partId: null, date: addDays('2026-12-20', i), minutes: 5, changedAt: 1000 + i });
      const q = () => supplyQuestions(d, '2026-12-28').filter(x => x.supply.id === 'bat').length, out = [q()]; answerAsk(d, s, '2026-12-28'); out.push(q()); d.doneLog.push({ id: 'w4', taskId: 'wash', partId: null, date: '2026-12-27', minutes: 5, changedAt: 2000 }); out.push(q() === 1, s.moreAsks[0].askAt);
      markLow(s); markBought(s, 5000); out.push(s.ask.since, s.moreAsks[0].since, s.moreAsks[0].askAt); markNotBought(s, 6000); out.push(s.ask.since, s.moreAsks[0].since, s.moreAsks[0].askAt);
      d.doneLog = Array.from({ length: 1500 }, (_, i) => ({ id: 'x' + i, taskId: i < 100 ? 'wash' : 'tags', partId: null, date: addDays('2026-01-01', i % 300), minutes: 5, changedAt: 10 + i })); trimDoneLog(d); out.push(d.doneLog.filter(l => l.taskId === 'wash').length); return out.join(); });
    ok(counts === '1,0,true,4,5000,5000,,1,2,4,100', `${T}: counts apart, both start over when bought and go back when unticked (${counts})`);
    // Today, for real
    await p.clock.setFixedTime(new Date('2027-01-06T10:00:00')); await p.reload(); await p.waitForTimeout(150); if (await p.locator('.form-dialog').count()) { await p.goBack(); await p.waitForTimeout(90); } await go('today');   // the backup reminder
    ok(await q('bat').count() === 1 && (await q('bat').locator('.restock-ask-why').innerText()).split('\n').length === 2, `${T}: Today asks once, two lines`); await q('bat').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-ask-today-two-360.png` });
    await q('bat').locator('[data-action=restock-no]').click(); ok(await q('bat').count() === 0 && (await p.locator('.undo-toast').innerText()).includes('Asks again later'), `${T}: answered once for both`); await p.click('#undo'); ok(await q('bat').count() === 1, `${T}: Undo brings it back`);
    await go('restock'); await p.locator('[data-low=bat]').click(); await go('today'); ok(await q('bat').count() === 0, `${T}: switched on for To buy: no question`);
    await open('bat'); await top().locator('[data-ask-index="0"]').click(); await p.waitForTimeout(40); await top().locator('[aria-label="Remove task"]').click(); await p.waitForTimeout(90); await one();
    b = await sup('bat'); ok(b.ask.taskId === 'fire' && b.ask.days === 14 && !b.moreAsks && b.low, `${T}: the first removed: the other stays`);
    // many, long names
    await p.evaluate(() => commitChange('many', d => setSupplyAsks(d.supplies.find(x => x.id === 'bat'), ['wash', 'filter', 'tags', 'fire', 'dish'].map(taskId => ({ taskId, mode: 'before', days: 7, times: 30, since: 1, askAt: null, answered: null })))));
    ok((await rowText()).endsWith('and 2 more'), `${T}: many tasks stay short`); await open('bat'); await p.screenshot({ path: `${shots}/${T}-ask-many-360.png` });
    ok(await p.evaluate(() => document.documentElement.scrollWidth) === 360, `${T}: long names don't scroll sideways`); await p.goBack(); await p.waitForTimeout(80);
    await p.clock.setFixedTime(new Date('2026-12-28T11:00:00')); await p.reload();
    // the Today app
    await p.evaluate(() => commitChange('x', d => { const s = d.supplies.find(x => x.id === 'sf'); delete s.boughtOn; s.ask.answered = null; d.tasks.find(t => t.id === 'filter').lastDone = '2026-10-01'; }));
    const t = await ctx.newPage(); t.on('pageerror', e => errors.push('today: ' + e.message)); await t.clock.setFixedTime(new Date('2026-12-28T11:00:00')); await t.goto(`${base}/today/${page}`);
    ok(await t.locator('.restock-ask[data-supply-id=sf]').count() === 1, `${T}: the Today app asks too`); await t.screenshot({ path: `${shots}/${T}-ask-todayapp-360.png`, fullPage: true });
    await t.locator('.restock-ask[data-supply-id=sf] [data-action=restock-yes]').click(); ok(await t.locator('.restock-ask[data-supply-id=sf]').count() === 0 && await t.evaluate(() => findSupply('sf').low) && await t.locator('.undo-toast').isVisible(), `${T}: answered there, with Undo`);
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); ok((await sup('sf')).low, `${T}: Task Planner has the answer`);
    ok(!errors.length, `${T}: no errors ${errors.join('|')}`);
    await ctx.close();
  }
  console.log(failures ? failures + ' FAILED' : 'ALL PASS'); await browser.close(); server.close(); process.exit(failures ? 1 : 0);
})();
