/* Logic checks for the Steps window filled with the task's steps (S340, her ask 2026-12-31 1:35 PM): `matchStepLines`, `saveStepLines`,
   `openAddSteps` in js/tasklist.js. Fixed clock (Wed 2026-12-30). Run: node tests/stepslist_check.js */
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
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, serviceWorkers: 'block' }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); await p.goto(`${base}/${page}`);
    const wait = () => p.waitForTimeout(100), same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${T}: ${m} (${JSON.stringify(a)})`);
    // ---- what each line is; steps A to D, or names given
    const match = (steps, text) => p.evaluate(([steps, text]) => { const list = steps.map((x, i) => { const [name, m] = x.split('/'); return { id: 's' + i, name, minutes: m ? Number(m) : null }; }), r = matchStepLines(text, list); return `${r.rows.map(x => `${x.id || 'new'}:${x.name}${x.minutes === null ? '' : '/' + x.minutes}`).join()} -${r.gone.map(g => g.id).join()}${r.skipped.length ? ` x${r.skipped.join()}` : ''}`; }, [steps, text]);
    const E = ['Equifax/10', 'Experian', 'TransUnion'];
    for (const [steps, text, want, m] of [
      [E, 'Equifax, 10 min\nExperian\nTransUnion\n', 's0:Equifax/10,s1:Experian,s2:TransUnion -', 'as it opens'],
      [E, 'Equifax, 15 min\nExperian, 5\nTransUnion', 's0:Equifax/15,s1:Experian/5,s2:TransUnion -', 'a time changed, a time added'],
      [E, 'Equifax\nExperian\nTransUnion', 's0:Equifax,s1:Experian,s2:TransUnion -', 'a time taken off'],
      [E, 'TransUnion\nEquifax, 10 min\nExperian', 's2:TransUnion,s0:Equifax/10,s1:Experian -', 'moved'],
      [E, 'Trans Union\nEquifax, 10 min\nExperian', 's2:Trans Union,s0:Equifax/10,s1:Experian -', 'moved and spelled another way: the same step'],
      [E, 'Equifax, 10 min\nInnovis\nTransUnion', 's0:Equifax/10,s1:Innovis,s2:TransUnion -', 'a new name in its place: renamed'],
      [E, 'Aa\nBbb\nCccc', 's0:Aa,s1:Bbb,s2:Cccc -', 'all renamed'],
      [E, 'Equifax, 10 min\nTransUnion', 's0:Equifax/10,s2:TransUnion -s1', 'a line gone'],
      [E, 'Equifax, 10 min\nTransUnion\nInnovis', 's0:Equifax/10,s2:TransUnion,new:Innovis -s1', 'a line gone and another added elsewhere: not the same step'],
      [E, 'Innovis\nEquifax, 10 min\nExperian\nTransUnion', 'new:Innovis,s0:Equifax/10,s1:Experian,s2:TransUnion -', 'added on top'],
      [E, 'Equifax, 10 min\nExperian\nInnovis\nTransUnion', 's0:Equifax/10,s1:Experian,new:Innovis,s2:TransUnion -', 'added between'],
      [E, 'Equifax, 10 min\nExperian\nTransUnion\nequifax', 's0:Equifax/10,s1:Experian,s2:TransUnion - xequifax', 'there twice'],
      [E, '\n \n', ' -s0,s1,s2', 'all gone'], [E, '- Equifax, 10 min\n• TransUnion\nExperian', 's0:Equifax/10,s2:TransUnion,s1:Experian -', 'pasted with bullets'],
      [['Wash', 'Wash', 'Dry'], 'Wash\nWash\nDry', 's0:Wash,s1:Wash,s2:Dry -', 'two steps with one name stay two'], [['Wait 5 min', '- Odd'], 'Wait 5 min\n- Odd', 's0:Wait 5 min,s1:- Odd -', 'odd names read back as they were'],
      [[], 'A\nB', 'new:A,new:B -', 'the first steps']]) same(await match(steps, text), want, m);
    // ---- saved: what a step has stays with it
    const start = (more = {}) => p.evaluate(more => { appData = emptyData(); commitChange('x', d => { d.settings.setupDone = true; d.groups.push({ id: 'g', name: 'Money', changedAt: 1 });
      d.tasks.push(makeTask({ id: 'm', name: 'Pay bills', kind: 'turn', every: 1, unit: 'week', minutes: 5, lastDone: '2026-12-20' }));
      d.tasks.push(makeTask({ id: 'c', name: 'Check the credit reports of everyone in the family', kind: 'turn', every: 4, unit: 'month', minutes: 30, parts: [{ id: 's0', name: 'Equifax', minutes: 10, lastDone: '2026-08-01', notes: 'Call first', tags: ['g'] }, { id: 's1', name: 'Experian', minutes: 10, lastDone: '2026-08-02' }, { id: 's2', name: 'TransUnion', minutes: 10, lastDone: '2026-08-03' }], ...more })); });
      const D = dayIndex('2026-12-30', firstWeekday(appData)); refreshWeek(); saveQuietly(d => { d.week.entries = (more.repeats === false ? [null] : ['s0', 's1', 's2']).map(partId => newEntry({ taskId: 'c', partId, day: D, oneTime: more.repeats === false })); }); undoStack = []; redoStack = []; showView('week'); openAddSteps('c', document.querySelector('.day-card') || document.body); }, more).then(wait);
    const win = p.locator('.form-dialog').last(), box = win.locator('[data-field=lines]'), save = async () => { await win.locator('[data-dialog-act=save]').click(); await wait(); await wait(); }, data = () => p.evaluate(() => JSON.stringify(appData)), undo = async () => { await p.evaluate(() => undoChange()); await wait(); };
    const steps = () => p.evaluate(() => stepsOf(findTask('c')).map(s => [s.id.length > 3 ? 'new' : s.id, s.name, s.minutes, s.lastDone, s.notes || '', (s.tags || []).join()].join('|'))), lines = () => p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'c' && (!e.partId || stepOfTask(findTask('c'), e.partId))).map(e => entryName(appData, e).split(': ')[1]).join()), toast = () => p.locator('.undo-toast').allInnerTexts().then(a => a.join().replace(/\n/g, ' '));
    await start(); same(await box.inputValue(), 'Equifax, 10 min\nExperian, 10 min\nTransUnion, 10 min\n', 'the box has the steps with their minutes'); await p.screenshot({ path: `${shots}/${T}-stepslist.png` }); const was = await data(); await save(); ok(await data() === was && !(await p.locator('.form-dialog').count()) && await p.evaluate(() => undoStack.length) === 0, `${T}: the check with nothing changed changes nothing`);
    await start(); const base1 = await data(); await box.fill('TransUnion, 10 min\nEquifax online, 20 min\nExperian, 10 min\nInnovis'); await save();
    same(await steps(), ['s2|TransUnion|10|2026-08-03||', 's0|Equifax online|20|2026-08-01|Call first|g', 's1|Experian|10|2026-08-02||', 'new|Innovis||2026-08-01||'], 'renamed, moved and added in one go: date, note and tag stay'); same([await lines(), await toast(), await p.evaluate(() => findTask('c').minutes)], ['TransUnion,Equifax online,Experian,Innovis', '', 45], 'the week follows, no message'); await undo(); ok(await data() === base1, `${T}: one Undo takes it all back`);
    await start(); const base2 = await data(); await box.fill('Experian, 10 min\nTransUnion, 10 min'); await save(); same([(await steps()).length, await lines(), /^Equifax deleted Undo/.test((await toast()).trim())], [2, 'Experian,TransUnion', true], 'a line gone: the step is deleted and it says so'); await p.locator('.undo-toast .toast-undo').click(); await wait(); ok(await data() === base2, `${T}: its Undo brings back the note and tag`);
    await start(); await box.fill(''); await save(); same([(await steps()).length, await p.evaluate(() => findTask('c').lastDone), /3 steps deleted/.test(await toast())], [0, '2026-08-03', true], 'all gone: the task stays, with its last done date');
    await start(); await p.evaluate(() => { saveQuietly(d => { saveLinkRows; d.tasks.find(t => t.id === 'm').link = { taskId: 'c', partId: 's1', roughly: true, days: 1, before: false }; }); }); await box.fill('Equifax, 10 min\nExperian site, 10 min\nTransUnion, 10 min'); await save(); same(await p.evaluate(() => [findTask('m').link.partId, linkName(appData, findTask('m').link)].join()), 's1,Check the credit reports of everyone in the family: Experian site', 'a link to a renamed step stays');
    await start(); await box.fill('Equifax, 700 min\nExperian'); await save(); ok(/600/.test(await win.locator('.form-dialog-error').innerText()), `${T}: too many minutes says so`); await p.goBack(); await wait(); ok((await steps()).length === 3 && !(await p.locator('.form-dialog').count()), `${T}: Back leaves it`);
    // ---- with the switch
    await start(); const base3 = await data(); await box.fill('Experian, 10 min\nEquifax, 10 min\nTransUnion, 10 min\nInnovis, 10 min'); await win.locator('.switch-option').click(); await save(); same([await lines(), await p.evaluate(() => nextSteps(findTask('c'), 4).map(s => s.name).join())], ['Innovis', 'Innovis,Equifax,Experian,TransUnion'], 'edited and switched on: longest ago first, a new one before all'); await undo(); ok(await data() === base3, `${T}: one Undo`);
    await start(); await win.locator('.switch-option').click(); await save(); await p.evaluate(() => openAddSteps('c', document.body)); await wait(); await box.fill('Equifax, 10 min'); await save(); ok(/at least two steps/.test(await win.locator('.form-dialog-error').innerText()), `${T}: taking turns needs two`); await box.fill('TransUnion, 10 min\nEquifax, 10 min'); await save(); same(await steps(), ['s2|TransUnion|10|2026-08-03||', 's0|Equifax|10|2026-08-01|Call first|g'], 'edited while they take turns');
    await start({ repeats: false }); ok(await win.locator('.preference-switch').count() === 0, `${T}: one-time: no switch`); await box.fill('Experian, 10 min\nEquifax, 10 min'); await save(); same((await steps()).map(x => x.slice(0, 2)), ['s1', 's0'], 'one-time: moved and one deleted');
    ok(await p.evaluate(() => { try { validateData(normalizeData(JSON.parse(JSON.stringify(appData)))); return document.documentElement.scrollWidth <= innerWidth; } catch (e) { return e.message; } }) === true, `${T}: sound, and it fits`); ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} check(s) failed` : 'all passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
