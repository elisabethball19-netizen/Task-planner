/* Logic checks for S262 (her ask 2026-12-30): a + on the Steps bar of every opened card adds steps, also to a task without any
   (`stepsBox`, `addStepsButton`, `showStepsAdded` in js/week.js, `openAddSteps` in js/tasklist.js, `addSteps` in js/plan.js); not on
   Today; Links and Steps start at the left edge while there is no arrow. Fixed clock (Wed 2026-12-30). Run: node tests/addsteps_check.js */
const { tickStepRow } = require('./task_form.js');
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
    await p.evaluate(() => {
      commitChange('x', d => { d.settings.setupDone = true; const add = f => d.tasks.push(makeTask({ kind: 'turn', every: 1, unit: 'week', minutes: 10, lastDone: '2026-12-20', ...f }));
        add({ id: 'k', name: 'Kegels', kind: 'always', unit: 'day', minutes: 5 }); add({ id: 'bath', name: 'Bathe kids', minutes: 0, notes: 'Hair too' }); add({ id: 'sills', name: 'Windowsills', minutes: 30 });
        add({ id: 'trash', name: 'Take out trash', kind: 'pinned', days: [4, 5], pinnedDay: 4, parts: [{ id: 't1', name: 'Kitchen', minutes: 5, lastDone: '2026-12-20' }, { id: 't2', name: 'Upstairs', minutes: 5, lastDone: '2026-12-20' }] });
        add({ id: 'c', name: 'Clean bathrooms', minutes: 35, parts: [{ id: 'c1', name: 'Upstairs', minutes: 15, lastDone: '2026-12-20' }, { id: 'c2', name: 'Downstairs', minutes: 20, lastDone: '2026-12-21' }] });
        add({ id: 'o', name: 'Sort the garage', repeats: false, minutes: 40, lastDone: null }); });
      refreshWeek(); saveQuietly(d => { const D = dayIndex('2026-12-30', firstWeekday(d)); d.week.entries = ['bath>1', 'sills', 'c:c1', 'c:c2>1', 'o', 'trash:t1>1', 'trash:t2>1', 'trash:t1>2', 'trash:t2>2'].map(x => { const [a, n] = x.split('>'), [t, s] = a.split(':'); return newEntry({ taskId: t, partId: s || null, day: D + (Number(n) || 0), oneTime: t === 'o' }); }); });
      undoStack = []; noteBackup({ asked: '2026-12-30' }); showView('week');
    });
    const wait = () => p.waitForTimeout(80), fresh = await p.evaluate(() => JSON.stringify(appData));
    const reset = async (v = 'week', off = 0) => { await p.evaluate(([j, v]) => { saveQuietly(d => { for (const k in d) delete d[k]; Object.assign(d, JSON.parse(j)); }); undoStack = []; openEntry = null; openSteps.clear(); openBoxes.clear(); openDone.clear(); showView(v); }, [fresh, v]); if (off) await p.evaluate(() => showWeek(1)); await wait(); };
    const card = t => p.locator('.plan-task:not(.steps-list .plan-task)', { hasText: t }).first(), open = async t => { await card(t).locator('.plan-task-toggle').click(); await wait(); };
    const plus = c => c.locator('[data-action=add-steps]'), dlg = () => p.locator('.form-dialog').last(), type = async (c, text, save = true) => { const shut = c.locator('[data-box$="|steps"][aria-expanded=false]'); if (await shut.count()) { await shut.click(); await wait(); } await plus(c).click(); await wait(); await dlg().locator('textarea').fill(text); if (save) { await dlg().locator('[data-dialog-act=save]').click(); await wait(); await wait(); } };
    const get = id => p.evaluate(id => { const t = findTask(id), n = i => t.parts.find(x => x.id === i)?.name || '-', D = dayIndex('2026-12-30', firstWeekday(appData)); return `${t.minutes} ${t.parts.map(x => `${x.name}/${x.minutes ?? ''}/${(x.lastDone || '').slice(5)}`).join()} @${appData.week.entries.filter(e => e.taskId === id && !e.skipped).map(e => `${e.day - D}${n(e.partId)}`).sort().join()}`; }, id);
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), heads = c => c.locator('.links-head').evaluateAll(l => l.map(h => h.innerText.replace(/\s+/g, ' ').trim()).join('|'));
    // ---- a task without steps
    await open('Bathe kids'); let c = card('Bathe kids'); ok(await heads(c) === 'Links|Steps' && await plus(c).count() === 1, `${T}: an empty Steps bar with a + under Links (${await heads(c)})`);
    const x = await c.evaluate(e => [...e.querySelectorAll('.links-head')].map(h => { const b = h.closest('.links-box').getBoundingClientRect(); return [Math.round(h.querySelector('strong').getBoundingClientRect().left - b.left), Math.round(b.right - h.querySelector('.iconbtn').getBoundingClientRect().right)].join(); })); ok(x[0] === x[1] && x[0].startsWith('10,'), `${T}: both names start at the left edge, both + line up (${x.join(' ')})`);
    ok(await c.locator('[data-box]').count() === 0, `${T}: nothing to open yet`); await c.screenshot({ path: `${shots}/${T}-addsteps-empty.png` });
    const before = await get('bath'); await type(c, 'Hair', false); await p.screenshot({ path: `${shots}/${T}-addsteps-dialog.png` }); await p.goBack(); await wait(); ok(await get('bath') === before && await p.locator('.form-dialog').count() === 0, `${T}: Back adds nothing`);
    await plus(c).click(); await wait(); await dlg().locator('[data-dialog-act=save]').click(); ok(/Type at least one step/.test(await dlg().innerText()), `${T}: nothing typed says so`); await p.goBack(); await wait();
    await type(card('Bathe kids'), 'Fill the tub, 5 min\n\n- Wash hair\nTowels'); ok(await get('bath') === '15 Fill the tub/5/12-20,Wash hair//12-20,Towels//12-20 @1Fill the tub,1Towels,1Wash hair', `${T}: three steps on its day (${await get('bath')})`);
    c = card('Bathe kids'); ok(/plan-steps/.test(await c.getAttribute('class')) && await c.locator('.steps-list .link-row-name').allInnerTexts().then(a => a.join()) === 'Fill the tub,Wash hair,Towels', `${T}: the card stays open with its steps showing`);
    // S264: with steps the bar has a down arrow on the right, where the + was, and adding is the last row inside.
    const at = () => c.evaluate(e => [...e.querySelectorAll('.links-head')].map(h => { const b = h.closest('.links-box').getBoundingClientRect(), i = h.querySelector('.iconbtn svg, .box-arrow svg').getBoundingClientRect(); return [h.querySelector('strong').getBoundingClientRect().left - b.left, b.right - (i.left + i.right) / 2].map(Math.round).join(); }).join(' '));
    ok(new Set((await at()).split(' ')).size === 1, `${T}: names and the + / arrow line up in both bars (${await at()})`); ok(await c.locator('.links-head [data-action=add-steps], .link-row-arrow:not(.step-head *)').count() === 0 && await c.locator('.steps-box>.box-add:last-child').innerText() === 'Add step', `${T}: no + on the bar, Add step at the bottom`);
    await c.locator('[data-box]').click(); await wait(); ok(await plus(c).count() === 0, `${T}: closed: just the arrow`); await c.locator('[data-box]').click(); await wait(); await c.screenshot({ path: `${shots}/${T}-addsteps-after.png` }); ok(await wide(), `${T}: fits 360`);
    await p.click('#undo'); await wait(); ok(await get('bath') === before, `${T}: one Undo`); await p.click('#redo'); await wait(); ok((await get('bath')).includes('Towels'), `${T}: Redo`);
    // ---- one step only, then another beside it
    await reset(); await open('Windowsills'); await type(card('Windowsills'), 'Wipe'); c = card('Windowsills'); ok(await get('sills') === '30 Wipe//12-20 @0Wipe' && await c.locator('.step-row').count() === 1, `${T}: one step (${await get('sills')})`);
    await type(c, 'wipe\nDry, 25'); c = card('Windowsills'); ok(await get('sills') === '30 Wipe//12-20,Dry/25/12-20 @0Dry,0Wipe' && await c.locator('.steps-list>.plan-task').count() === 2, `${T}: a second beside it; the same name is left out (${await get('sills')})`);
    await type(c, 'WIPE', false); ok(/already there: WIPE/.test(await dlg().innerText()), `${T}: it says so`); await dlg().locator('[data-dialog-act=save]').click(); ok(/already has these/.test(await dlg().innerText()), `${T}: and doesn't save`); await p.goBack(); await wait();
    // ---- a task whose steps are on two days: the step goes on the card's day
    await reset(); await p.evaluate(() => { const D = dayIndex('2026-12-30', firstWeekday(appData)); openEntry = 'e:' + appData.week.entries.find(e => e.taskId === 'c' && e.day === D + 1).id; renderView(); }); c = p.locator('.plan-task.open'); ok(await heads(c) === 'Links|Steps (2)', `${T}: a step alone on its day has the bar too (${await heads(c)})`);
    await type(c, 'Mirrors'); ok(await get('c') === '40 Upstairs/15/12-20,Downstairs/20/12-21,Mirrors//12-20 @0Upstairs,1Downstairs,1Mirrors', `${T}: on that day (${await get('c')})`); ok(await p.locator('.plan-steps.open').count() === 1, `${T}: and open there`);
    await reset(); { await p.evaluate(() => { saveQuietly(d => { d.tasks.find(t => t.id === 'sills').link = { taskId: 'bath', partId: null, roughly: true, days: 1, before: true }; }); openEntry = 'e:' + appData.week.entries.find(e => e.taskId === 'sills').id; openBoxes.add(`${openEntry}|links`); renderView(); }); await wait(); c = p.locator('.plan-task.open'); ok(await c.locator('.links-head [data-link-act=add]').count() === 0 && await c.locator('[data-links-task]>.box-add:last-child').innerText() === 'Add link', `${T}: the same on Links`); await c.screenshot({ path: `${shots}/${T}-addsteps-links.png` }); await c.locator('[data-links-task]>.box-add').click(); await wait(); ok(/Link/.test(await dlg().locator('.form-dialog-title').innerText()), `${T}: Add link opens the window`); await p.goBack(); await wait(); }
    // ---- set days: every day still open; one-time: its line stays whole; daily
    await reset(); await open('Take out trash'); await type(card('Take out trash'), 'Bags, 2'); ok(await get('trash') === '12 Kitchen/5/12-20,Upstairs/5/12-20,Bags/2/12-20 @1Bags,1Kitchen,1Upstairs,2Bags,2Kitchen,2Upstairs', `${T}: set days: on each day (${await get('trash')})`);
    await open('Sort the garage'); ok(await heads(card('Sort the garage')) === 'Steps', `${T}: a one-time task has Steps alone`); await type(card('Sort the garage'), 'Shelves\nTools'); ok(await get('o') === '40 Shelves//,Tools// @0-' && await card('Sort the garage').locator('.step-row').count() === 2, `${T}: one-time (${await get('o')})`);
    await open('Kegels'); await type(card('Kegels'), 'Morning\nEvening'); ok(await get('k') === '5 Morning//12-20,Evening//12-20 @' && await card('Kegels').locator('.step-row').count() === 2, `${T}: daily (${await get('k')})`);
    ok(await p.evaluate(() => { try { appData.tasks.forEach(t => validateTask(t, appData.groups)); return true; } catch (e) { return e.message; } }) === true, `${T}: the tasks are sound`);
    // ---- finished lines have no +
    await reset(); await p.evaluate(() => { const e = appData.week.entries.find(e => e.taskId === 'bath'); entryDone(e.id); openDone.add('2026-12-30'); openEntry = 'e:' + e.id; renderView(); }); await wait(); ok(await p.locator('.plan-task.done.open').count() === 1 && await p.locator('[data-action=add-steps]').count() === 0, `${T}: no + on a finished one`);
    // ---- Next week
    await reset('week', 1); await open('Bathe kids'); ok(await heads(card('Bathe kids')) === 'Links|Steps', `${T}: Next week has it too`); await type(card('Bathe kids'), 'Tub\nTowels'); c = card('Bathe kids'); ok(/Tub\/\/12-20,Towels/.test(await get('bath')) && await c.locator('.steps-box .step-row').count() === 2, `${T}: and stays open there (${await get('bath')})`);
    // ---- Tasks
    await reset('tasks'); await p.evaluate(() => { document.querySelector('[data-tab=groups]')?.click(); setGroupOpen(`bucket:${rhythmBucket(findTask('bath'))}`, true); openTaskRow = 'bath'; renderView(); }); await wait(); c = p.locator('.task-row.open'); ok(await heads(c) === 'Links|Steps', `${T}: Tasks: Links, then Steps (${await heads(c)})`);
    await type(c, 'Tub\nTowels'); ok(await p.locator('.task-row.open .step-row').count() === 2 && (await get('bath')).endsWith('@1Towels,1Tub'), `${T}: added there, and on the week (${await get('bath')})`); await p.locator('.task-row.open').screenshot({ path: `${shots}/${T}-addsteps-tasks.png` });
    // S265: on Tasks they are the same bars, closed at first and again when the card is closed.
    c = p.locator('.task-row.open'); const sb = c.locator('[data-box="t:bath|steps"]'), n = () => c.locator('.step-row').count(); ok(await c.locator('.links-head .box-arrow').count() === 1 && await c.locator('.steps-box>.box-add').innerText() === 'Add step', `${T}: Tasks: an arrow and Add step`);
    await tickStepRow(p, c.locator('.steps-box')); await wait(); ok(await n() === 2 && await c.locator('.step-row.done').count() === 1, `${T}: Done on a step keeps the bar open`); await sb.click(); await wait(); ok(await n() === 0 && await heads(c) === 'Links|Steps (2)', `${T}: a tap closes it (${await heads(c)})`); await c.locator('.task-actions').scrollIntoViewIfNeeded(); await c.screenshot({ path: `${shots}/${T}-addsteps-tasks-closed.png` }); ok(await wide(), `${T}: fits`);
    await sb.click(); await wait(); await c.locator('.task-toggle').click(); await wait(); await p.locator('.task-row', { hasText: 'Bathe kids' }).locator('.task-toggle').click(); await wait(); ok(await n() === 0 && await sb.getAttribute('aria-expanded') === 'false', `${T}: closed again after closing the card`);
    await p.evaluate(() => { saveQuietly(d => { d.tasks.find(t => t.id === 'bath').link = { taskId: 'sills', partId: null, roughly: true, days: 1, before: false }; }); renderView(); }); await wait(); ok(await heads(c) === 'Links (1)|Steps (2)' && await c.locator('.link-row').count() === 0, `${T}: Links too (${await heads(c)})`); await c.locator('[data-box="t:bath|links"]').click(); await wait(); ok(await c.locator('.link-row').count() === 1 && await c.locator('[data-links-task]>.box-add').innerText() === 'Add link', `${T}: and opens`); await sb.click(); await wait(); await c.evaluate(e => scrollBy(0, e.getBoundingClientRect().top - 130)); await wait(); await p.screenshot({ path: `${shots}/${T}-addsteps-tasks-open.png` });
    // ---- Today
    await reset('today'); ok(await p.locator('[data-action=add-steps]').count() === 0, `${T}: none on Today`); await p.evaluate(() => { saveQuietly(d => addSteps(d, 'o', [{ name: 'A', minutes: null }], null)); renderView(); }); await p.locator('.days-task', { hasText: 'Sort the garage' }).locator('.days-task-more').click(); await wait(); ok(await p.locator('.days-task-open .days-steps-list').count() === 1 && await p.locator('[data-action=add-steps]').count() === 0, `${T}: nor on an opened one`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
