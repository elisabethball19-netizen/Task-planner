/* Checks for S291 (a new task takes her to where it was put, with the shadow: `goToNewTasks` in js/week.js), S292 (Note: before a note on
   Today, `taskNoteHtml` in js/library.js) and S293 (the buttons under a name with a side arrow start under the name). Fixed clock (Wed 2026-12-30). Run: node tests/newtask_check.js */
const { chromium } = require('playwright');
const { pickSched } = require('./task_form.js');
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
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' }), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    await p.clock.setFixedTime(new Date('2026-12-30T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => {
      commitChange('x', d => { d.settings.setupDone = true; const add = f => d.tasks.push(makeTask({ kind: 'turn', every: 1, unit: 'week', minutes: 10, lastDone: '2026-12-20', ...f }));
        add({ id: 'dish', name: 'Dishes', kind: 'always', unit: 'day', notes: 'Pans too' }); add({ id: 'a', name: 'Windowsills', notes: 'Behind the curtain' });
        add({ id: 'c', name: 'Bathrooms', parts: [{ id: 'c1', name: 'Upstairs', minutes: 15, lastDone: '2026-12-20' }, { id: 'c2', name: 'Downstairs', minutes: 20, lastDone: '2026-12-20' }] }); add({ id: 'b', name: 'Closet' });
        for (let i = 0; i < 25; i++) add({ id: `o${i}`, name: `Old job ${i}`, repeats: false, lastDone: null, kind: 'turn' }); });
      refreshWeek(); saveQuietly(d => { const D = dayIndex('2026-12-30', firstWeekday(d)); d.week.entries = ['a', 'b', 'c:c1', 'c:c2'].map(x => { const [t, s] = x.split(':'); return newEntry({ taskId: t, partId: s || null, day: D }); }); });
      undoStack = []; noteBackup({ asked: '2026-12-30' }); showView('today');
    });
    const wait = (n = 160) => p.waitForTimeout(n), view = () => p.evaluate(() => currentView + (currentView === 'week' ? weekOffset : currentView === 'tasks' ? `:${libraryTab()}` : '')), top = () => p.locator('.form-dialog').last();
    const lit = () => p.locator('.locate-flash').evaluateAll(l => l.map(e => `${e.closest('.day-card')?.dataset.day ?? (e.closest('.daily-card') ? 'daily' : e.closest('[data-bucket]')?.dataset.bucket ?? 'all')}:${e.querySelector('.plan-task-title,.task-name,.tl-title-text').firstChild.textContent.trim()}`).join('|'));
    const inView = () => p.locator('.locate-flash').first().evaluate(e => { const b = e.getBoundingClientRect(), n = document.getElementById('bottomNav').getBoundingClientRect().top; return b.top >= 0 && b.bottom <= n; });
    const go = async (v, tab) => { await p.evaluate(([v, tab]) => { document.querySelectorAll('.locate-flash').forEach(e => e.classList.remove('locate-flash')); if (tab) appStorage.write(LIBRARY_TAB_KEY, tab); weekOffset = 0; showView(v); }, [v, tab]); await wait(60); };
    const quick = async (name, more) => { await p.locator('#quickAdd').tap(); await wait(80); await top().locator('[data-field=name]').fill(name); if (more) await more(); await top().locator('[data-dialog-act=save]').tap(); await wait(); };
    const D = await p.evaluate(() => dayIndex('2026-12-30', firstWeekday(appData)));
    const landed = async (msg, v, l, shot) => { const a = [await view(), await lit()], see = await p.locator('.locate-flash').count() && await inView(); ok(a[0] === v && a[1] === l && see && !await p.locator('.form-dialog').count(), `${T}: ${msg} (${a.join(' ')}${see ? '' : ', not in view'})`); if (shot) await p.screenshot({ path: `${shots}/${T}-new-${shot}.png` }); };
    // ---- S291 Quick add
    await quick('Call the vet'); await landed('Quick add for today', 'week0', `${D}:Call the vet`, 'today'); await p.goBack(); await wait(); ok(await view() === 'today', `${T}: Back returns to Today (${await view()})`);
    await go('today'); await quick('No date job', () => top().locator('[data-when-clear]').tap()); await landed('no date: its section on Tasks', 'tasks:groups', 'once:No date job', 'nodate');
    await p.evaluate(() => { groupSearch = 'xyz'; renderView(); }); await quick('Second job', () => top().locator('[data-when-clear]').tap()); await landed('a search there is cleared', 'tasks:groups', 'once:Second job');
    await go('tasks', 'lists'); await quick('Third job', () => top().locator('[data-when-clear]').tap()); await landed('from To-do lists', 'tasks:groups', 'once:Third job');
    await go('tasks', 'all'); await quick('Aardvark job', () => top().locator('[data-when-clear]').tap()); await landed('All tasks stays open', 'tasks:all', 'all:Aardvark job', 'all');
    const on = async (name, date, from = 'week') => { await go(from, 'groups'); await p.evaluate(([name, date]) => { openQuickAdd({ date }); }, [name, date]); await wait(80); await top().locator('[data-field=name]').fill(name); await top().locator('[data-dialog-act=save]').tap(); await wait(); };
    const end = await p.evaluate(() => addDays(appData.week.weekStart, 6)), plus = (d, n) => p.evaluate(([d, n]) => addDays(d, n), [d, n]);
    await on('Next week job', await plus(end, 3), 'today'); await landed('a date next week', 'week1', '9:Next week job', 'next');
    await on('Far job', await plus(end, 30)); await landed('a later date: Tasks', 'tasks:groups', 'once:Far job');
    // ---- Repeats, the full window
    const repeat = async (name, how) => { await go('today'); await p.locator('#quickAdd').tap(); await wait(80); await top().locator('[data-field=name]').fill(name); await top().locator('[data-field=repeat]').tap(); await wait(80); if (how) await how(); await top().locator('[data-dialog-act=save]').tap(); await wait(); };
    await repeat('Every now and then'); const v = await view(), l = await lit(); ok(/^(week[01]|tasks:groups)$/.test(v) && l.split('|').every(x => x.endsWith('Every now and then')) && await inView(), `${T}: a repeating task lights up where it is (${v} ${l})`);
    const place = await p.evaluate(() => { const t = appData.tasks.at(-1), day = w => w.entries.filter(e => e.taskId === t.id && !e.done && !e.skipped).length; return day(appData.week) ? 'week0' : day(previewNextWeek(appData, todayString())) ? 'week1' : 'tasks:groups'; }); ok(v === place, `${T}: that is where the plan has it (${place})`);
    await go('week'); await p.locator('[data-action=add-daily]').tap(); await wait(80); await top().locator('[data-field=name]').fill('Wipe counters'); await top().locator('[data-dialog-act=save]').tap(); await wait(); await landed('a daily task', 'week0', 'daily:Wipe counters', 'daily');
    // ---- Several at once
    await go('today'); await p.locator('#quickAdd').tap(); await wait(80); await top().locator('[data-add-several]').tap(); await wait(80); await top().locator('[data-field=lines]').fill('Alpha one\nBeta two, 20 min\nGamma three'); await top().locator('[data-dialog-act=save]').tap(); await wait();
    ok(await view() === 'tasks:groups' && (await lit()).split('|').sort().join() === 'once:Alpha one,once:Beta two,once:Gamma three' && await inView(), `${T}: several at once all light up (${await lit()})`); await p.screenshot({ path: `${shots}/${T}-new-several.png` });
    await p.evaluate(() => undoChange()); await wait(60); ok(await p.evaluate(() => !appData.tasks.some(t => t.name === 'Alpha one')), `${T}: one Undo takes them back`);
    // ---- staying put
    await go('today'); await p.evaluate(() => openPlanAhead()).catch(() => {}); await wait(80);
    if (await p.locator('.form-dialog').count()) { await p.locator('[data-action=add-dated-task]').tap(); await wait(80); await top().locator('[data-field=name]').fill('From the calendar'); await top().locator('[data-dialog-act=save]').tap(); await wait(250); ok(await view() === 'today' && await p.locator('.form-dialog').count() === 1 && await p.evaluate(() => appData.tasks.some(t => t.name === 'From the calendar')), `${T}: a task made in Plan ahead stays there`); await p.goBack(); await wait(); } else ok(false, `${T}: Plan ahead did not open`);
    await go('today'); await p.locator('#quickAdd').tap(); await wait(80); await top().locator('[data-field=name]').fill('Never mind'); await p.goBack(); await wait(); ok(await view() === 'today' && !await p.locator('.locate-flash').count(), `${T}: Back out of the window stays on Today`);
    await p.locator('#quickAdd').tap(); await wait(80); await top().locator('[data-dialog-act=save]').tap(); await wait(80); ok(await p.locator('.form-dialog').count() === 1 && await p.locator('.form-dialog-error').innerText() !== '', `${T}: no name: the window stays with its message`); await p.goBack(); await wait();
    // ---- S292
    await go('today'); await p.locator('.days-task', { hasText: 'Dishes' }).locator('.days-task-more').tap(); await wait(80); ok(await p.locator('.days-task-open .task-note').innerText() === 'Note: Pans too', `${T}: Note: on Today`); await p.screenshot({ path: `${shots}/${T}-new-note.png` });
    // ---- S293
    await p.evaluate(() => { entrySkip(appData.week.entries.find(e => e.taskId === 'b').id); entryDone(appData.week.entries.find(e => e.taskId === 'a').id); showView('week'); }); await wait(60);
    for (const h of await p.locator('.today-card .day-done-head').all()) await h.tap();
    const under = async (row, name, msg) => { const x = await p.evaluate(([r, n]) => { const e = document.querySelector(r), at = q => Math.round(q.getBoundingClientRect().left); return [at(e.querySelector(n)), at(e.querySelector('.task-action svg')), Math.round(e.closest('.day-tasks').getBoundingClientRect().right - Math.max(...[...e.querySelectorAll('.task-action span')].map(s => s.getBoundingClientRect().right)))]; }, [row, name]); ok(Math.abs(x[0] - x[1]) <= 1 && x[2] >= 0, `${T}: ${msg} (${x})`); };
    for (const size of ['normal', 'large', 'extra']) {
      await p.evaluate(s => { document.body.dataset.textSize = s; openEntry = null; renderView(); document.body.dataset.textSize = s; }, size);
      for (const k of ['crossed', 'done']) { await p.locator(`.today-card .day-done>.plan-task.${k} .plan-task-toggle`).first().tap(); await wait(60); await under('.day-done>.plan-task.open', '.plan-task-title', `${size}: ${k}: buttons under the name`); }
      await p.locator('.today-card>.day-tasks>.plan-steps .plan-task-name, .today-card .plan-steps .plan-task-name').first().tap(); await wait(60);
      if (!await p.locator('.steps-list').count()) await p.locator('.plan-steps .steps-box .links-head').tap(); await wait(60);
      await p.locator('.steps-list .link-row-toggle').first().tap(); await wait(60); await under('.steps-list .plan-task.open', '.link-row-name', `${size}: a step's buttons under its name`);
      ok(await p.evaluate(() => { const b = [...document.querySelectorAll('.steps-list .plan-task.open .task-action')].map(e => ({ l: e.getBoundingClientRect().left, t: e.getBoundingClientRect().top, r: Math.max(...[...e.querySelectorAll('span')].map(s => { const g = document.createRange(); g.selectNodeContents(s); return g.getBoundingClientRect().right; })) })); return b.every(x => b.every(y => y.t !== x.t || y.l <= x.l || x.r < y.l)) && document.documentElement.scrollWidth <= innerWidth; }), `${T}: ${size}: none of them touch`);
      await p.locator('.plan-steps').first().scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-new-steps-${size}.png` }); await p.locator('.plan-steps .plan-task-name').first().tap(); await wait(40);
    }
    // ---- S313: the right column of icons at one spot, close to the left one, on This Week, Daily tasks and Tasks, however wide the card is
    for (const w of [360, 412]) {
      await p.setViewportSize({ width: w, height: 760 }); const out = [];
      const at = async q => { await wait(60); out.push(await p.evaluate(q => { const g = document.querySelector(q), a = [...g.querySelectorAll('.task-action')], x = e => e.getBoundingClientRect(), t = e => { const r = document.createRange(); r.selectNodeContents(e.querySelector('span')); return r.getBoundingClientRect(); };
        return { off: Math.round(x(a[1]).left - x(a[0]).left), gap: Math.round(x(a[1]).left - Math.max(...a.filter((_, i) => i % 2 === 0).map(e => t(e).right))), lines: a.every(e => t(e).height < 30), fits: a.every(e => t(e).right <= x(g).right + 1) }; }, q)); await p.locator(q).screenshot({ path: `${shots}/${T}-gap-${w}-${out.length}.png` }); };
      await p.evaluate(() => { document.body.dataset.textSize = 'normal'; openBoxes.clear(); openSteps.clear(); showView('week'); openEntry = appData.week.entries.find(e => findTask(e.taskId)?.name === 'Call the vet') ? `e:${appData.week.entries.find(e => findTask(e.taskId)?.name === 'Call the vet').id}` : null; renderView(); }); await at('.day-card .plan-task.open .task-actions');
      await p.evaluate(() => { openEntry = 'd:dish'; renderView(); }); await at('.daily-card .plan-task.open .task-actions');
      await p.evaluate(() => { appStorage.write(LIBRARY_TAB_KEY, 'groups'); showView('tasks'); setGroupOpen('bucket:weekly', true); openTaskRow = 'a'; renderView(); }); await at('.task-row.open .task-actions');
      ok(out.every(o => o.off === out[0].off && o.off <= 128 && o.gap >= 8 && o.lines && o.fits), `${T}: S313 ${w}px: ${JSON.stringify(out)}`);
    }
    // ---- S314, S315: the Tags window: no name at the top, the closable note, then the whole task's tags right above the step's own
    await p.setViewportSize({ width: 360, height: 760 });
    await p.evaluate(() => { showView('tasks'); commitChange('t', d => { const c = d.tasks.find(t => t.id === 'c'); c.tags = tagIdsFor(d, ['Bathrooms', 'Big weekly cleaning before company comes']); c.parts[0].tags = tagIdsFor(d, ['Upstairs']); }); });
    const tagLines = () => top().locator('.form-dialog-body>*').evaluateAll(l => l.filter(e => e.offsetHeight).map(e => e.innerText.trim().split('\n')[0]).slice(0, 3).join(' | ')), tags = async part => { await p.evaluate(x => { openTagsDialog(findTask('c'), x); }, part); await wait(80); }, shut = async () => { await top().locator('[data-dialog-act=cancel]').tap(); await wait(); };
    const NOTE = 'Tags help you find, filter, and combine tasks.', WHOLE = 'Tags for the whole task: Bathrooms, Big weekly cleaning before company comes';
    await tags('c1'); ok(await tagLines() === `${NOTE} | ${WHOLE} | Upstairs`, `${T}: S314 a step's Tags window (${await tagLines()})`); ok(await top().getAttribute('aria-label') === 'Tags for Bathrooms: Upstairs', `${T}: its name is still read aloud`);
    ok(await p.evaluate(() => { const b = q => document.querySelector(q).getBoundingClientRect(), n = b('[data-tags-tip]'), w = b('.whole-tags'), h = b('[data-have]'); return n.bottom <= w.top && w.bottom <= h.top && h.top - w.bottom <= 20; }), `${T}: nothing overlaps`); await p.screenshot({ path: `${shots}/${T}-tags-step.png` });
    await top().locator('.tip-x').tap(); await wait(60); ok(await tagLines() === `${WHOLE} | Upstairs | ` || (await tagLines()).startsWith(`${WHOLE} | Upstairs`), `${T}: S315 its X closes the note (${await tagLines()})`); await p.screenshot({ path: `${shots}/${T}-tags-closed.png` }); await shut();
    await tags(null); ok(!(await tagLines()).includes(NOTE) && (await tagLines()).startsWith('Bathrooms'), `${T}: it stays closed for a whole task too, no name at the top (${await tagLines()})`); await top().locator('.tip-restore').tap(); await wait(60); ok((await tagLines()).startsWith(`${NOTE} | Bathrooms`), `${T}: the (i) in the window brings it back`); await p.screenshot({ path: `${shots}/${T}-tags-task.png` }); await shut();
    await tags('c2'); ok((await tagLines()).startsWith(`${NOTE} | ${WHOLE}`), `${T}: and for steps again`); await shut();
    // ---- S316: steps on Today are plain rows under their task, the number left after its name; Smorgas Today the same
    await p.evaluate(() => { const today = todayString(); commitChange('s', d => { d.settings.doneToBottom = true; d.tasks.push(makeTask({ id: 'pr', name: 'Progesterone', repeats: false, minutes: 20, parts: [{ id: 'p1', name: 'Recommended supplements', minutes: 5, lastDone: null, notes: 'Ask about iron' }, { id: 'p2', name: 'Recommended magnesium and which of the many kinds is the best one', minutes: 5, lastDone: null }, { id: 'p3', name: 'What type of tests I want', minutes: 10, lastDone: null }] }), makeTask({ id: 'dp', name: 'Morning round', kind: 'always', unit: 'day', minutes: 8, parts: [{ id: 'm1', name: 'Counters', minutes: 4, lastDone: '2026-12-29' }, { id: 'm2', name: 'Sink', minutes: 4, lastDone: '2026-12-29' }] }));
      d.week.entries.push(newEntry({ taskId: 'pr', day: dayIndex(today, firstWeekday(d)), oneTime: true })); }); openEntry = null; showView('today'); });
    const steps = async (q, where) => { await wait(60); const row = q.locator('.days-task', { hasText: 'Progesterone' }).first(), list = q.locator('.days-task-open .days-steps-list'), words = async () => (await row.locator('.days-task-name').innerText()).trim();
      ok(await words() === 'Progesterone (3)', `${T}: S316 ${where}: the number of steps (${await words()})`); ok(/Morning round \(2\)/.test(await q.locator('.days-task', { hasText: 'Morning round' }).innerText()), `${T}: ${where}: a daily task's too, yesterday's ticks don't count`);
      await row.locator('.days-task-more').tap(); await q.waitForTimeout(100); const text = await list.innerText(); ok(await list.locator('.step-row').count() === 3 && await q.locator('.days-task-open .links-box').count() === 0 && !/Steps|Not done|Last done/.test(text), `${T}: ${where}: plain rows (${text.replace(/\n+/g, '|')})`);
      const m = await q.evaluate(() => { const x = e => e.getBoundingClientRect(), row = [...document.querySelectorAll('.days-task')].find(e => /Progesterone/.test(e.textContent)), s = [...document.querySelectorAll('.days-task-open .step-row')]; return { box: s.map(e => Math.round(x(e.querySelector('input')).left - x(row.querySelector('.days-task-name')).left)), min: s.map(e => Math.round(x(e.querySelector('.days-task-min')).right - x(row.querySelector('.days-task-min')).right)), font: s.every(e => getComputedStyle(e.querySelector('.days-task-name')).fontSize === getComputedStyle(row.querySelector('.days-task-name')).fontSize), tall: Math.min(...s.map(e => x(e).height)), wide: document.documentElement.scrollWidth <= innerWidth }; });
      ok(m.box.every(v => Math.abs(v) <= 1) && m.min.every(v => Math.abs(v) <= 1) && m.font && m.tall >= 40 && m.wide, `${T}: ${where}: boxes under the name, minutes in the same column (${JSON.stringify(m)})`); await row.evaluate(e => e.scrollIntoView({ block: 'center' })); await q.screenshot({ path: `${shots}/${T}-plainsteps-${where}.png` });
      await list.locator('.days-task-hit').nth(1).tap(); await q.waitForTimeout(100); ok(await words() === 'Progesterone (2)' && await list.locator('.step-row.done').count() === 1 && await q.evaluate(() => findTask('pr').parts[1].lastDone) === '2026-12-30', `${T}: ${where}: a tap on the name ticks it, the number goes down`); await q.screenshot({ path: `${shots}/${T}-plainsteps-${where}-one.png` });
      await list.locator('input').nth(1).tap(); await q.waitForTimeout(100); ok(await words() === 'Progesterone (3)', `${T}: ${where}: and back up`);
      for (let i = 0; i < 3; i++) { if (!await list.count()) break; await list.locator('.step-row:not(.done) input').first().tap(); await q.waitForTimeout(100); } const end = q.locator('.days-done .days-task', { hasText: 'Progesterone' }).first(); ok(await end.count() === 1 && (await end.locator('.days-task-name').innerText()).trim() === 'Progesterone', `${T}: ${where}: the last one finishes the task, no number then`); };
    const before = await p.evaluate(() => JSON.stringify(appData)); await steps(p, 'chored'); await p.evaluate(j => { openEntry = null; saveQuietly(d => { for (const k in d) delete d[k]; Object.assign(d, JSON.parse(j)); }); }, before);
    const t2 = await ctx.newPage(); t2.on('pageerror', e => errors.push(e.message)); t2.setDefaultTimeout(5000); await t2.clock.setFixedTime(new Date('2026-12-30T09:00:00')); await t2.goto(`${base}/today/${page}`); await steps(t2, 'today'); await t2.close();
    ok(!errors.length, `${T}: no errors ${errors.join(' | ')}`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
