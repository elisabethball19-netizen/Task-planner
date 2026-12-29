/* Logic checks for the monthly choice (S125, 2026-12-27): an Exact date task in months or years on the same date or the
   same weekday of the month. Dates against a plain day-by-day count, the editor, Quick add, Undo, backup, links, Today.
   Run from the repo root: node tests/monthday_check.js */
const { chromium } = require('playwright');
const { pickField, pickSched } = require('./task_form.js');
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
  { // ---------- plain functions
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-27T09:00:00')); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const bad = []; let n = 0;
      const last = d => addDays(d, 7).slice(0, 7) !== d.slice(0, 7), nth = d => Math.ceil(Number(d.slice(8)) / 7);
      for (let s = '2027-01-01'; s < '2028-03-02'; s = addDays(s, 1)) for (const [unit, every] of [['month', 1], ['month', 3], ['month', 7], ['year', 1], ['year', 2]]) for (const on of weekdayChoices(s)) {
        const step = unit === 'year' ? 12 * every : every, m0 = Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)), want = [];
        const to = unit === 'year' ? '2033-12-31' : '2029-12-31', from = addDays(s, (n % 5) * 60);
        for (let d = s; d <= to; d = addDays(d, 1)) { if (weekdayOf(d) !== weekdayOf(s) || (Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - m0) % step) continue; if ((on === 'last' ? last(d) : nth(d) === nth(s)) && d >= from) want.push(d); }
        const t = { every, unit, startDate: s, onWeekday: on }, got = intervalDates(t, from, to); n++;
        if (got.join() !== want.join()) bad.push([s, unit, every, on, got.slice(0, 3), want.slice(0, 3)]);
        // the same dates looked up one week at a time, as the planner does
        if (n % 40 === 0) { const w = []; for (let d = from; d <= to; d = addDays(d, 7)) { const e = addDays(d, 6); w.push(...intervalDates(t, d, e < to ? e : to)); } if (w.join() !== want.join()) bad.push(['weekly', s, unit, every, on]); }
      }
      const I = (o, a, b) => intervalDates({ every: 1, unit: 'month', ...o }, a, b).join(), M = o => makeTask({ name: 'x', kind: 'interval', unit: 'month', startDate: '2027-01-01', ...o });
      const V = o => { try { validateTask(M(o), []); return 'ok'; } catch (e) { return e.message; } };
      return { bad: bad.slice(0, 3), n, fri: I({ startDate: '2027-01-01', onWeekday: 'nth' }, '2027-01-01', '2027-05-31'), date: I({ startDate: '2027-01-01' }, '2027-01-01', '2027-04-30'), d31: I({ startDate: '2027-01-31' }, '2027-01-01', '2027-04-30'),
        thanks: intervalDates({ every: 1, unit: 'year', startDate: '2026-11-26', onWeekday: 'nth' }, '2026-01-01', '2029-12-31').join(), week: intervalDates({ every: 2, unit: 'week', startDate: '2027-01-01', onWeekday: 'nth' }, '2027-01-01', '2027-01-31').join(),
        until: I({ startDate: '2027-01-01', onWeekday: 'nth', until: '2027-03-04' }, '2027-01-01', '2027-12-31'),
        text: [scheduleText(M({ onWeekday: 'nth' })), scheduleText(M({})), scheduleText(M({ unit: 'year', startDate: '2026-11-26', onWeekday: 'last' }))].join('|'), val: [V({ onWeekday: 'nth' }), V({}), V({ onWeekday: 'x' })].join('|'),
        key: setDatesKey(M({})) !== setDatesKey(M({ onWeekday: 'nth' })), fix: fixedDates(M({ onWeekday: 'nth' }), '2027-02-01', '2027-02-07').join() };
    });
    ok(!r.bad.length && r.n > 2000, `${r.n} schedules match a day-by-day count ${JSON.stringify(r.bad)}`);
    ok(r.fri === '2027-01-01,2027-02-05,2027-03-05,2027-04-02,2027-05-07', `first Fridays (${r.fri})`);
    ok(r.date === '2027-01-01,2027-02-01,2027-03-01,2027-04-01' && r.d31 === '2027-01-31,2027-02-28,2027-03-31,2027-04-30', 'tasks without the choice keep their dates');
    ok(r.thanks === '2026-11-26,2027-11-25,2028-11-23,2029-11-22', `yearly, the fourth Thursday of November (${r.thanks})`);
    ok(r.week === '2027-01-01,2027-01-15,2027-01-29' && r.until === '2027-01-01,2027-02-05', 'weeks ignore it; Ends still ends it');
    ok(r.text === 'Every month on the first Friday from Jan 1, 2027|Every month from Jan 1, 2027|Every year on the last Thursday of November from Nov 26', r.text);
    ok(r.val === 'ok|ok|Pick which day of the month.' && r.key && r.fix === '2027-02-05', `checks, plan key and linked tasks' dates (${r.val}; ${r.fix})`);
    await p.close();
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-27T10:00:00')); await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    const top = () => p.locator('.form-dialog').last(), box = s => top().locator(s), wait = () => p.waitForTimeout(150);
    const days = async () => { await box('[data-field=month-day]').click(); await wait(); const t = (await box('.choice-option').allInnerTexts()).map(x => x.trim()).join('|'); await p.goBack(); await wait(); return t; }, on = async () => (await box('[data-field=month-day]').innerText()).trim(), said = () => box('[data-sched-summary]').innerText();
    const unit = async u => { await box('[data-field=unit]').click(); await wait(); await top().getByText(u, { exact: true }).click(); await wait(); if (await box('[data-field=unit]').count() === 0) { await box('[data-dialog-act=save]').click(); await wait(); } };
    const date = async d => { await p.evaluate(d => { const b = [...document.querySelectorAll('.form-dialog')].pop().querySelector('[data-field=start]'); b.dataset.value = d; b.querySelector('.field-picker-text').textContent = eventDateText(d); b.closest('.task-editor').dispatchEvent(new Event('change')); }, d); await wait(); };
    const task = () => p.evaluate(() => appData.tasks.find(t => t.name === 'Pay bills')), shot = n => p.screenshot({ path: `${shots}/${T}-monthday-${n}.png` });
    await p.evaluate(() => openQuickAdd({ name: 'Pay bills', minutes: 20 })); await wait(); await box('[data-field=repeat]').click(); await wait();
    ok(await box('[data-month-day-field]').isHidden(), `${T}: Roughly doesn't ask`);
    await pickSched(p, 'interval'); await date('2027-01-01');
    if ((await box('[data-field=unit]').getAttribute('data-value')) !== 'month') { ok(await box('[data-month-day-field]').isHidden(), `${T}: weeks don't ask`); await unit('Months'); }
    ok(await top().getAttribute('aria-label') === 'Quick add' && await days() === 'The 1st|First Friday' && await on() === 'The 1st' && await said() === 'Every month on the 1st, starting Jan 1, 2027', `${T}: Quick add starts on the date (${await days()}; ${await said()})`);
    await shot('1-date');
    await pickField(p, 'month-day', 'nth'); ok(await on() === 'First Friday' && await said() === 'Every month on the first Friday, starting Jan 1, 2027', `${T}: ${await said()}`); await shot('2-weekday');
    await date('2027-01-27'); ok(await days() === 'The 27th|Fourth Wednesday|Last Wednesday' && await on() === 'Fourth Wednesday', `${T}: the last week offers both (${await days()})`); await shot('3-lastweek');
    ok(await p.evaluate(() => { const b = document.querySelector('[data-field=month-day]'), t = b.querySelector('.field-picker-text'); return t.offsetHeight < 30 && document.documentElement.scrollWidth <= innerWidth; }), `${T}: 'Fourth Wednesday' fits on one line`);
    await date('2027-01-31'); ok(await days() === 'The 31st|Last Sunday' && await on() === 'Last Sunday', `${T}: a fifth one offers only the last`);
    await pickField(p, 'month-day', ''); ok((await said()).includes('on the 31st (the last day in shorter months)'), `${T}: ${await said()}`);
    await pickField(p, 'month-day', 'last'); await date('2027-01-01'); ok(await on() === 'First Friday', `${T}: moving to an early date falls back to the first Friday`);
    await box('[data-dialog-act=save]').click(); await wait();
    let t = await task(); ok(t.onWeekday === 'nth' && t.startDate === '2027-01-01' && t.kind === 'interval' && t.unit === 'month', `${T}: Quick add saves it`);
    ok(await p.evaluate(() => { const t = appData.tasks.find(t => t.name === 'Pay bills'); return taskDatesBetween(appData, t, '2027-01-04', '2027-03-31').join(); }) === '2027-02-05,2027-03-05', `${T}: Plan ahead has the first Fridays`);
    // edit: cancel, Back, save, Undo, Redo
    const edit = async () => { await p.evaluate(() => openTaskDialog(appData.tasks.find(t => t.name === 'Pay bills'))); await wait(); };
    await edit(); ok(await on() === 'First Friday', `${T}: Edit task shows the saved choice`); await pickField(p, 'month-day', ''); await box('[data-dialog-act=cancel]').click(); await wait(); ok((await task()).onWeekday === 'nth', `${T}: X keeps it`);
    await edit(); await pickField(p, 'month-day', ''); await p.goBack(); await wait(); ok((await task()).onWeekday === 'nth' && await p.locator('.form-dialog').count() === 0, `${T}: Back keeps it`);
    const stamp = (await task()).changedAt; await edit(); await box('[data-dialog-act=save]').click(); await wait(); ok((await task()).changedAt === stamp, `${T}: saving with nothing changed changes nothing`);
    await edit(); await pickField(p, 'month-day', ''); await box('[data-dialog-act=save]').click(); await wait(); ok(!('onWeekday' in await task()), `${T}: back to the date`);
    await p.evaluate(() => undoChange()); ok((await task()).onWeekday === 'nth', `${T}: Undo`); await p.evaluate(() => redoChange()); ok(!(await task()).onWeekday, `${T}: Redo`); await p.evaluate(() => undoChange());
    await edit(); await unit('Years'); ok(await days() === 'Jan 1|First Friday' && await said() === 'Every year on the first Friday of January, starting Jan 1, 2027', `${T}: years (${await said()})`); await shot('4-year');
    await unit('Weeks'); ok(await box('[data-month-day-field]').isHidden() && await said() === 'Every week, starting Jan 1, 2027', `${T}: weeks don't ask`); await box('[data-dialog-act=save]').click(); await wait(); ok(!('onWeekday' in await task()), `${T}: a weekly task doesn't keep it`); await p.evaluate(() => undoChange());
    // S139: with the keyboard up, Edit task's bar check only closes the keyboard; X still cancels; other windows still save
    const kb = async up => { await p.evaluate(up => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => up === true ? 379 : up || innerHeight }); visualViewport.dispatchEvent(new Event('resize')); }, up); await wait(); };
    const barBtn = a => p.locator(`.keyboard-bar [data-bar-act=${a}]`), focused = () => p.evaluate(() => !!document.activeElement.closest('.form-dialog'));
    await edit(); await box('[data-field=every]').fill('2'); await kb(true); ok(await barBtn('save').getAttribute('aria-label') === 'Close keyboard', `${T}: the bar's check says what it does`);
    await barBtn('save').click(); await kb(false); ok(await p.locator('.form-dialog').count() === 1 && !(await focused()) && await box('[data-field=every]').inputValue() === '2' && (await said()).startsWith('Every 2 months') && (await task()).every === 1 && await p.locator('.keyboard-bar').isHidden() && await box('[data-dialog-act=save]').isVisible(), `${T}: it closes the keyboard, keeps the window and what was typed, saves nothing yet`);
    await box('[data-dialog-act=save]').click(); await wait(); ok((await task()).every === 2 && await p.locator('.form-dialog').count() === 0, `${T}: the window's own check saves`); await p.evaluate(() => undoChange());
    await edit(); await box('[data-field=every]').fill('5'); await kb(true); await barBtn('cancel').click(); await kb(false); await wait(); ok(await p.locator('.form-dialog').count() === 0 && (await task()).every === 1, `${T}: the bar's X still cancels`);
    // S158: Quick add (both tabs, Repeats on) and New task
    const barOnly = async (what, typed) => { const n = await p.evaluate(() => JSON.stringify(appData)); await kb(true); const shown = await barBtn('save').isVisible(), label = shown && await barBtn('save').getAttribute('aria-label'); if (what !== 'New task') await shot('bar-' + what.replace(/\W+/g, '-')); if (shown) await barBtn('save').click(); await kb(false);
      ok(shown && label === 'Close keyboard' && await p.locator('.form-dialog').count() === 1 && !(await focused()) && await box('[data-field=name]').inputValue() === typed && await p.evaluate(() => JSON.stringify(appData)) === n, `${T}: ${what}: the check closes only the keyboard (bar ${shown}, ${label})`); };
    await p.evaluate(() => commitChange('Trip', d => { d.events.push(touch({ id: 'trip1', kind: 'trip', name: 'Lake', date: '2027-01-08', endDate: '2027-01-10', repeat: 'none', done: {} })); }));
    await p.evaluate(() => openQuickAdd()); await wait(); await box('[data-field=name]').fill('Call the vet'); await barOnly('Quick add', 'Call the vet');
    await box('[data-field=repeat]').click(); await wait(); await box('[data-field=name]').click(); await barOnly('Quick add repeating', 'Call the vet');
    await box('[data-field=repeat]').click(); await wait(); await box('[data-dialog-act=save]').click(); await wait(); ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => appData.tasks.some(t => t.name === 'Call the vet')), `${T}: Quick add's own check saves`); await p.evaluate(() => undoChange());
    await p.evaluate(() => openQuickAdd({ mode: 'pack' })); await wait(); await box('[data-field=name]').fill('Beach towel'); await barOnly('Packing list', 'Beach towel');
    await box('[data-field=name]').click(); await kb(true); await barBtn('cancel').click(); await kb(false); await wait(); ok(await p.locator('.form-dialog').count() === 0, `${T}: Quick add's X above the keyboard still closes it`);
    await p.evaluate(() => openTaskDialog(null, null, { name: 'Bar save' })); await wait(); await box('[data-field=minutes]').click(); await barOnly('New task', 'Bar save'); await box('[data-dialog-act=cancel]').click(); await wait();
    await p.evaluate(() => openGroupDialog()); await wait(); await box('[data-field=name]').fill('Bar tag'); await kb(130); ok(await barBtn('save').getAttribute('aria-label') === 'Save', `${T}: other windows say Save`); await barBtn('save').click(); await kb(false); await wait(); ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => appData.groups.some(t => t.name === 'Bar tag')), `${T}: and still save`); await p.evaluate(() => { undoChange(); undoChange(); });
    // S159: pressing in a text box shades nothing around it; buttons and switch rows keep the shade; double tap still picks a word
    await p.evaluate(() => openQuickAdd({ name: 'Wipe switch plates' })); await wait(); await wait();
    const pressed = async s => { const l = box(s).first(); await l.scrollIntoViewIfNeeded(); await l.hover(); await p.mouse.down(); await wait(); const r = await l.evaluate(e => { const out = []; for (let x = e; x && x !== document.body; x = x.parentElement) if (x.matches(':active') && getComputedStyle(x).boxShadow.includes('999px')) out.push(x.tagName); return out.join(); }); if (s === '[data-field=name]') await shot('press'); await p.evaluate(() => addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); }, { capture: true, once: true })); await p.mouse.up(); await wait(); return r; };
    const shades = {}; for (const s of ['[data-field=name]', '[data-field=minutes]', '[data-field=notes]', 'label.field .field-label', '[data-when-box]', '[data-dialog-act=cancel]', '.switch-option']) shades[s] = await pressed(s);
    ok(!shades['[data-field=name]'] && !shades['[data-field=minutes]'] && !shades['[data-field=notes]'] && !shades['label.field .field-label'] && shades['[data-when-box]'] === 'BUTTON' && shades['[data-dialog-act=cancel]'] === 'BUTTON' && shades['.switch-option'] === 'LABEL', `${T}: no shade around text boxes, still on buttons and switches ${JSON.stringify(shades)}`);
    await box('[data-field=name]').dblclick({ position: { x: 30, y: 20 } }); ok(await box('[data-field=name]').evaluate(e => e.value.slice(e.selectionStart, e.selectionEnd).trim()) === 'Wipe', `${T}: a word can still be selected`);
    await box('.form-dialog-actions [data-dialog-act=cancel]').click(); await wait();
    // reload, backup
    await p.reload(); await wait(); ok((await task()).onWeekday === 'nth', `${T}: still there after a reload`);
    ok(await p.evaluate(() => { const d = normalizeData(JSON.parse(JSON.stringify(appData))); validateData(d); return d.tasks.find(t => t.name === 'Pay bills').onWeekday; }) === 'nth', `${T}: a backup keeps it`);
    await p.evaluate(() => { commitChange('t', d => { d.tasks.find(t => t.name === 'Pay bills').minutes = 21; }); });
    // the week it falls on: planned on Friday Feb 5, and on the Today app that day
    await p.clock.setFixedTime(new Date('2027-02-05T10:00:00')); await p.reload(); await wait();
    ok(await p.evaluate(() => appData.week.entries.filter(e => entryName(appData, e) === 'Pay bills').map(e => addDays(appData.week.weekStart, e.day)).includes('2027-02-05')), `${T}: planned on Friday, Feb 5`);
    if (T === 'index') { await p.goto(`${base}/today/index.html`); await p.waitForTimeout(500); ok((await p.locator('body').innerText()).includes('Pay bills'), 'Smorgas Today shows it on Feb 5'); }
    ok(!errors.length, `${T}: no script errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
