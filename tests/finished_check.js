/* S221 (her ask 2026-12-29): finished one-time tasks leave One-time for Completed at the bottom of How often; bringing them back
   (Not done, Schedule), All tasks and its filter, to-do lists, Undo, older ticks, what the day keeps.
   Run from the repo root: node tests/finished_check.js */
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
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html'].filter(f => fs.existsSync(path.join(root, f)))) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-29T12:44:00'));
    await p.goto(`${base}/${page}`); await p.waitForTimeout(200);
    const wait = () => p.waitForTimeout(120);
    const cards = () => p.$$eval('.lib-results .group-card', els => els.map(e => e.querySelector('.group-title').textContent.trim() + (e.classList.contains('open') ? ': ' + [...e.querySelectorAll('.task-name')].map(n => n.textContent).join(', ') : '')).join(' | '));
    const open = name => p.evaluate(n => [...document.querySelectorAll('.group-title')].find(b => b.textContent.trim().startsWith(n)).click(), name).then(wait);
    const act = (task, a) => p.evaluate(([t, x]) => { const row = [...document.querySelectorAll('.task-row')].find(r => r.querySelector('.task-name').textContent === t); if (!row.classList.contains('open')) row.querySelector('.task-toggle').click(); [...document.querySelectorAll('.task-row.open [data-action]')].find(b => b.dataset.action === x).click(); }, [task, a]).then(wait);
    const seed = () => p.evaluate(() => {
      commitChange('seed', d => {
        const T = f => makeTask({ repeats: false, minutes: 15, ...f });
        d.settings.setupDone = true; d.groups = []; d.doneLog = []; d.week = null; d.todoLists = [];
        d.tasks = [T({ id: 'guest', name: 'Prep guest room for the whole family coming over at New Year' }), T({ id: 'avast', name: 'Avast' }), T({ id: 'felts', name: 'Chair felts', dueDate: '2026-12-29' }),
          T({ id: 'old', name: 'Old errand', dueDate: '2026-12-10' }), T({ id: 'steps', name: 'Garage', parts: [{ name: 'a' }, { name: 'b' }] }), T({ id: 'pz', name: 'Paint door', paused: true }), makeTask({ id: 'mop', name: 'Mop', minutes: 20, lastDone: '2026-12-28' })];
        d.week = makeWeekPlan(d, '2026-12-29'); 
        markTaskDoneToday(d, 'old', '2026-12-12'); markTaskDoneToday(d, 'avast', '2026-12-28'); markTaskDoneToday(d, 'felts', '2026-12-29');
        d.todoLists = [touch({ id: 'L', name: 'Errands', taskIds: ['guest', 'avast', 'mop'], ticks: {} })];
      });
      appStorage.write('ui:libraryTab', 'groups'); showView('today'); showView('tasks');
    }).then(wait);
    await seed(); await open('One-time');
    let c = await cards();
    ok(/One-time \(2\): Prep guest.*Garage/.test(c) && c.endsWith('Paused (1) | Completed (3)'), `ones ticked before this are out of One-time and its count (${c})`);
    await open('Completed'); c = await cards();
    ok(c.endsWith('Completed (3): Chair felts, Avast, Old errand'), `Completed opens, latest first (${c})`);
    await p.evaluate(() => document.querySelector('.task-row .task-toggle').click()); await wait();
    const acts = await p.$$eval('.task-row.open .task-action', b => b.map(x => x.textContent.trim()).join());
    ok(acts === 'Edit task,Not done,Notes,Tags,Schedule,Delete task', `its options (${acts})`);
    await p.screenshot({ path: `${shots}/finished-completed.png` });
    // Bring back: today's, an older one with a date gone by, by schedule
    await act('Chair felts', 'not-done-today');
    let s = await p.evaluate(() => ({ last: findTask('felts').lastDone, line: appData.week.entries.filter(e => e.taskId === 'felts' && !e.done).length, log: appData.doneLog.filter(l => l.taskId === 'felts').length, toast: document.body.innerText.includes('Chair felts moved to One-time') }));
    ok(s.last === null && s.line === 1 && !s.log && s.toast, `Not done brings it back to its day and says where it went (${JSON.stringify(s)})`);
    await act('Old errand', 'not-done-today');
    s = await p.evaluate(() => [findTask('old').lastDone, findTask('old').dueDate, isFinished(appData, findTask('old')), appData.doneLog.some(l => l.taskId === 'old')].join());
    ok(s === ',,false,false', `an older one comes back without its past date (${s})`);
    await p.evaluate(() => undoChange()); await wait();
    ok((await p.evaluate(() => findTask('old').lastDone)) === '2026-12-12' && (await cards()).endsWith('Completed (2): Avast, Old errand'), 'Undo puts it back in Completed');
    s = await p.evaluate(() => { commitChange('x', d => setOneTimeDate(d, touch(d.tasks.find(t => t.id === 'avast')), '2027-01-08', '2026-12-29')); return [isFinished(appData, findTask('avast')), appData.doneLog.some(l => l.taskId === 'avast')].join(); }); await wait();
    ok(s === 'false,true' && (await cards()).includes('Completed (1)'), `a new date brings it back and keeps the record of the first time (${s})`);
    // Ticking on the page: it stays put, then moves
    await seed(); await open('One-time'); await act('Garage', 'done-today');
    c = await cards(); ok(/One-time \(2\).*Garage/.test(c) && c.includes('Completed (3)'), `ticked here it keeps its place for now (${c})`);
    await act('Garage', 'not-done-today'); ok(await p.evaluate(() => findTask('steps').parts.every(x => !x.lastDone)), 'and Not done is right there');
    await act('Garage', 'done-today'); await open('One-time'); await open('One-time');
    c = await cards(); ok(/One-time \(1\)/.test(c) && c.includes('Completed (4)'), `opening the section again moves it (${c})`);
    await p.fill('[data-action-input=group-search]', 'avast'); await wait(); c = await cards();
    ok(c === 'Completed (3): Avast' || c === 'Completed (1): Avast', `search still finds it, under Completed (${c})`);
    await p.fill('[data-action-input=group-search]', ''); await wait();
    // All tasks
    await p.click('[data-tab=all]'); await wait();
    const names = () => p.$$eval('.tl-list .tl-title-text', e => e.map(x => x.textContent.replace(/ \(.*/, '')).join());
    let n = await names(); ok(!/Avast|felts|Old|Garage/.test(n) && n.includes('Mop'), `All tasks leaves them out (${n})`);
    await p.evaluate(() => setTaskListView({ status: 'done' })); await wait(); n = await names();
    ok(n === 'Chair felts,Garage,Avast,Old errand', `Filter > Completed shows them, latest first (${n})`);
    await p.click('[data-action=tl-select-all]'); await wait();
    const bar = await p.$$eval('#selectionBar button', b => b.map(x => x.textContent).join()); ok(bar === 'Edit,Not done,Delete', `the bar for finished ones (${bar})`);
    await p.screenshot({ path: `${shots}/finished-alltasks.png` });
    await p.click('[data-action=tl-not-done]'); await wait();
    ok(await p.evaluate(() => !appData.tasks.some(t => isFinished(appData, t))), 'Not done brings back all the picked ones');
    await p.evaluate(() => { undoChange(); setTaskListView({ status: 'active' }); }); await wait();
    // To-do lists
    await p.click('[data-tab=lists]'); await wait();
    const list = () => p.$$eval('.tdl-item', e => e.map(x => x.querySelector('.restock-name').textContent.slice(0, 5) + (x.classList.contains('done') ? '*' : '')).join());
    ok(await list() === 'Prep ,Mop', `one finished elsewhere is off the list (${await list()})`);
    await p.click('[data-list-tick="L|guest"]'); await wait(); ok(await list() === 'Prep *,Mop', `ticked on the list it stays, crossed out (${await list()})`);
    await p.click('[data-list-tick="L|guest"]'); await wait(); ok(await list() === 'Prep ,Mop' && await p.evaluate(() => !findTask('guest').lastDone), 'unticking opens it again');
    await p.click('[data-list-tick="L|guest"]'); await wait();
    await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); await p.click('[data-list-tick="L|guest"]'); await wait();
    ok(await list() === 'Prep ,Mop' && await p.evaluate(() => !findTask('guest').lastDone), 'also a day later');
    await p.click('[data-list-tick="L|guest"]'); await wait(); await p.click('[data-action=tdl-reset]'); await wait();
    ok(await list() === 'Mop', `Deselect all: the finished one is gone from the list (${await list()})`);
    await p.click('[data-action=tdl-edit]'); await wait(); await p.fill('[data-field=name]', 'Errands 2'); await p.evaluate(() => [...document.querySelectorAll('.form-dialog-panel button')].find(b => /save/i.test(b.getAttribute('aria-label') || b.textContent)).click()); await p.waitForTimeout(300);
    const ids = await p.evaluate(() => [appData.todoLists[0].name, ...appData.todoLists[0].taskIds].join()); ok(ids === 'Errands 2,mop,guest,avast', `editing the list keeps their place on it (${ids})`);
    await p.evaluate(() => { commitChange('x', d => setOneTimeDate(d, touch(d.tasks.find(t => t.id === 'avast')), null, todayString())); commitChange('y', d => markOneTimeNotDone(d, 'avast', todayString())); }); await wait();
    ok(/Avast$/.test(await list()), `brought back, it is on its list again (${await list()})`);
    // The done record stays
    ok(await p.evaluate(() => appData.doneLog.some(l => l.taskId === 'felts' && l.date === '2026-12-29')), 'what she did that day is still recorded');
    ok(!errors.length, `no errors (${errors.join('; ')})`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
