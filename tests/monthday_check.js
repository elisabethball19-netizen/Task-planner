/* Logic checks for the monthly choice (S125, 2026-12-27): an Exact date task in months or years on the same date or the
   same weekday of the month. Dates against a plain day-by-day count, the editor, Quick add, Undo, backup, links, Today.
   Run from the repo root: node tests/monthday_check.js */
const { chromium } = require('playwright');
const { pickSched } = require('./task_form.js');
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
      const last = d => addDays(d, 7).slice(0, 7) !== d.slice(0, 7), nth = d => Math.ceil(Number(d.slice(8)) / 7), sets = [[1], [3, 4], [4, 5], [1, 3], [5], [2, 5], [1, 2, 3, 4, 5]], more = [[], [2], [], [1, 4]];
      // Against a plain day-by-day count: the months (or years) are counted from the first one with a turn on or after the start.
      for (let s = '2027-01-01'; s < '2028-03-02'; s = addDays(s, 2)) for (const [unit, every] of [['month', 1], ['month', 3], ['month', 7], ['year', 1], ['year', 2]]) {
        const weeks = sets[n % sets.length], weekday = (n * 3) % 7, days = [weekday, ...more[n % 4].map(x => (weekday + x) % 7)], w = makeMonthWeeks(days, weeks), step = unit === 'year' ? 12 * every : every, want = []; n++;
        const to = unit === 'year' ? '2033-12-31' : '2029-12-31', from = addDays(s, (n % 5) * 60), hit = d => days.includes(weekdayOf(d)) && (weeks.includes(nth(d)) || (weeks.includes(5) && last(d))) && !(nth(d) === 5 && !weeks.includes(5));
        let m0 = null; const mon = d => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
        for (let d = s; d <= to; d = addDays(d, 1)) { if (!hit(d) || (unit === 'year' && d.slice(5, 7) !== s.slice(5, 7))) continue; m0 ??= mon(d); if ((mon(d) - m0) % step === 0 && d >= from) want.push(d); }
        const t = { every, unit, startDate: s, monthWeeks: w }, got = intervalDates(t, from, to);
        if (got.join() !== want.join()) bad.push([s, unit, every, w, got.slice(0, 3), want.slice(0, 3)]);
        if (n % 40 === 0) { const x = []; for (let d = from; d <= to; d = addDays(d, 7)) { const e = addDays(d, 6); x.push(...intervalDates(t, d, e < to ? e : to)); } if (x.join() !== want.join()) bad.push(['weekly', s, unit, every, w]); }
      }
      const FRI = { weekday: 4, weeks: [1] }, THU = { weekday: 3, weeks: [3, 4] }, I = (o, a, b) => intervalDates({ every: 1, unit: 'month', ...o }, a, b).join(), M = o => makeTask({ id: 't', name: 'x', kind: 'interval', unit: 'month', startDate: '2027-01-01', ...o });
      const V = o => { try { validateTask(M(o), []); return 'ok'; } catch (e) { return e.message; } }, old = o => weekdayToWeeks({ kind: 'interval', unit: 'month', ...o });
      // Planning: done on the third Thursday, the fourth still comes; done a day or two ahead, it's left out.
      const data = (task, logs = []) => ({ ...emptyData(), tasks: [task], doneLog: logs }), thu = o => M({ monthWeeks: THU, ...o }), open = (t, last, date) => exactDateOpen(data(t), t, null, last, date);
      return { bad: bad.slice(0, 3), n, fri: I({ startDate: '2027-01-02', monthWeeks: FRI }, '2027-01-01', '2027-05-31'), thu: I({ startDate: '2026-12-28', monthWeeks: THU }, '2026-12-01', '2027-03-31'), date: I({ startDate: '2027-01-01' }, '2027-01-01', '2027-04-30'), d31: I({ startDate: '2027-01-31' }, '2027-01-01', '2027-04-30'),
        thanks: intervalDates({ every: 1, unit: 'year', startDate: '2026-11-01', monthWeeks: { weekday: 3, weeks: [4] } }, '2026-01-01', '2029-12-31').join(), week: intervalDates({ every: 2, unit: 'week', startDate: '2027-01-01', monthWeeks: FRI }, '2027-01-01', '2027-01-31').join(),
        until: I({ startDate: '2027-01-01', monthWeeks: FRI, until: '2027-03-04' }, '2027-01-01', '2027-12-31'),
        text: [scheduleText(M({ monthWeeks: FRI, startDate: '2027-01-02' })), scheduleText(M({})), scheduleText(M({ unit: 'year', startDate: '2026-11-01', monthWeeks: { weekday: 3, weeks: [5] } })), scheduleText(thu())].join('|'),
        val: [V({ monthWeeks: FRI }), V({}), V({ monthWeeks: { weekday: 4, weeks: [] } }), V({ monthWeeks: { weekday: 4, weeks: [6] } }), V({ startDate: '2027-01-02', until: '2027-01-20', monthWeeks: FRI })].join('|'),
        key: setDatesKey(M({})) !== setDatesKey(M({ monthWeeks: FRI })) && setDatesKey(thu()) !== setDatesKey(M({ monthWeeks: { weekday: 3, weeks: [3] } })), fix: fixedDates(M({ monthWeeks: FRI }), '2027-02-01', '2027-02-07').join(),
        old: JSON.stringify([old({ startDate: '2027-01-01', onWeekday: 'nth' }), old({ startDate: '2027-01-27', onWeekday: 'last' }), old({ startDate: '2027-01-29', onWeekday: 'nth' }), old({ startDate: '2027-01-01', onWeekday: 'last' }), old({ startDate: '2027-01-01', unit: 'week', onWeekday: 'nth' })].map(t => t.monthWeeks ? [t.monthWeeks.weekday, ...t.monthWeeks.weeks, 'onWeekday' in t] : [!!t.onWeekday])),
        plan: [open(thu(), '2027-01-21', '2027-01-28'), open(thu(), '2027-01-23', '2027-01-28'), open(thu(), '2027-01-26', '2027-01-28'), open(thu(), '2027-01-28', '2027-02-18'), open(M({ monthWeeks: FRI }), '2027-01-22', '2027-02-05'), open(M({ monthWeeks: { weekday: 0, weeks: [1, 5] } }), '2027-01-25', '2027-02-01')].join(),
        gap: [shortestGap(thu()), shortestGap(M({ monthWeeks: { weekday: 0, weeks: [1, 3] } })), shortestGap(M({ monthWeeks: { weekday: 0, weeks: [1, 5] } })), shortestGap(M({ every: 2, monthWeeks: { weekday: 0, weeks: [1, 3] } }))].join(), rhythm: [rhythmDays(thu()), rhythmDays(M({ monthWeeks: { weekday: 0, weeks: [1, 2, 3, 4, 5] } }))].join() };
    });
    ok(!r.bad.length && r.n > 1000, `${r.n} schedules match a day-by-day count ${JSON.stringify(r.bad)}`);
    ok(r.fri === '2027-02-05,2027-03-05,2027-04-02,2027-05-07', `first Fridays, starting on a Saturday (${r.fri})`);
    ok(r.thu === '2027-01-21,2027-01-28,2027-02-18,2027-02-25,2027-03-18,2027-03-25', `S209: third and fourth Thursdays in one task (${r.thu})`);
    ok(r.date === '2027-01-01,2027-02-01,2027-03-01,2027-04-01' && r.d31 === '2027-01-31,2027-02-28,2027-03-31,2027-04-30', 'tasks without the choice keep their dates');
    ok(r.thanks === '2026-11-26,2027-11-25,2028-11-23,2029-11-22', `yearly, the fourth Thursday of November (${r.thanks})`);
    ok(r.week === '2027-01-01,2027-01-15,2027-01-29' && r.until === '2027-01-01,2027-02-05', 'weeks ignore it; Ends still ends it');
    ok(r.text === 'Every month on the first Friday from Feb 5, 2027|Every month from Jan 1, 2027|Every year on the last Thursday of November from Nov 26|Every month on the third and fourth Thursday from Jan 21, 2027', r.text);
    ok(r.val === 'ok|ok|Pick at least one week of the month.|Pick at least one week of the month.|Pick an end date on or after the first date.' && r.key && r.fix === '2027-02-05', `checks, plan key and linked tasks' dates (${r.val}; ${r.fix})`);
    ok(r.old === '[[4,1,false],[2,5,false],[4,5,false],[4,1,false],[false]]', `older tasks change once to the same dates (${r.old})`);
    ok(r.plan === 'true,true,false,true,false,true', `done on the third Thursday (or late), the fourth still comes; done ahead it doesn't, as before for once a month (${r.plan})`);
    const s = await p.evaluate(() => {
      const w = (d, k) => makeMonthWeeks(d, k), T = (o, x) => makeTask({ id: 't', name: 'x', kind: 'interval', unit: 'month', every: 1, startDate: '2027-01-01', ...o, ...x }), LMW = { monthWeeks: w([2, 0], [5]) }, say = r => r && (r.error || `${JSON.stringify(r.set)} ${r.text}`);
      const open = (o, last, date) => exactDateOpen({ ...emptyData(), tasks: [T(o)] }, T(o), null, last, date), bad = o => { try { validateTask(T(o), []); return 'ok'; } catch (e) { return e.message; } }, always = (o, was, to) => say(alwaysRule({ ...emptyData(), tasks: [T(o)] }, T(o), was, to));
      return { shape: JSON.stringify([w([4], [1]), w([2, 0, 2], [5, 1])]), dates: intervalDates(T(LMW), '2027-01-01', '2027-03-31').join(), text: [w([0, 2], [5]), w([4, 0, 2], [1, 3]), w([0], [3, 4])].map(weeksText).join('|'),
        open: [open(LMW, '2027-01-25', '2027-01-27'), open(LMW, '2027-01-26', '2027-01-27'), open(LMW, '2027-01-27', '2027-02-22'), open(LMW, '2027-02-20', '2027-02-22'), open(LMW, '2027-03-30', '2027-03-31')].join(), val: [bad(LMW), bad({ monthWeeks: { weekday: 0, weekdays: [0, 9], weeks: [1] } }), bad({ monthWeeks: { weekday: 0, weekdays: [], weeks: [1] } })].join('|'),
        always: [always(LMW, '2027-01-25', '2027-01-26'), always(LMW, '2027-01-25', '2027-01-27'), always({ monthWeeks: w([0, 2], [1]) }, '2027-02-01', '2027-02-09'), always({ monthWeeks: w([4], [1]) }, '2027-02-05', '2027-02-06')], rhythm: sameRhythm(T(LMW)).every, old: sameRhythm(T({ monthWeeks: w([3], [3, 4]) })).every };
    });
    ok(s.shape === '[{"weekday":4,"weeks":[1]},{"weekday":0,"weeks":[1,5],"weekdays":[0,2]}]' && s.dates === '2027-01-25,2027-01-27,2027-02-22,2027-02-24,2027-03-29,2027-03-31' && s.text === 'last Monday and Wednesday|first and third Mon, Wed and Fri|third and fourth Monday', `S300: several weekdays; one weekday is saved as before (${s.shape}; ${s.dates}; ${s.text})`);
    ok(s.open === 'true,true,true,false,true' && s.val.startsWith('ok|Pick') && s.val.split('|')[2] !== 'ok', `S300: Monday's done, Wednesday's still comes; done two days ahead it doesn't (${s.open}; ${s.val})`);
    ok(s.always[0] === '{"startDate":"2027-01-25","monthWeeks":{"weekday":1,"weeks":[5],"weekdays":[1,2]}} every month on the last Tuesday and Wednesday, starting Jan 26' && s.always[1].includes('already on Wednesdays') && s.always[2].includes('another week of the month') && s.always[3].startsWith('{"startDate":"2027-02-06","monthWeeks":{"weekday":5,"weeks":[1]}}') && s.rhythm === 3 && s.old === 15, `S300: Always changes only that weekday (${JSON.stringify(s.always)}; ${s.rhythm}, ${s.old})`);
    ok(r.gap === '7,14,7,14' && r.rhythm === '15.22,7', `the gap between turns and the share of the week (${r.gap}; ${r.rhythm})`);
    await p.close();
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-27T10:00:00')); await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    const top = () => p.locator('.form-dialog').last(), box = s => top().locator(s), wait = () => p.waitForTimeout(150);
    const openOn = async () => { await box('[data-field=month-day]').click(); await wait(); }, days = async () => { await openOn(); const t = (await box('[data-day-kind]').allInnerTexts()).map(x => x.trim()).join('|'); await p.goBack(); await wait(); return t; };
    // Picks on the On line: null = the date; else a weekday and exactly these weeks
    const pickOn = async (weekday, weeks) => { await openOn(); await box(`[data-day-kind=${weekday === null ? 'date' : 'weeks'}]`).click(); if (weekday !== null) { for (let d = 0; d < 7; d++) if ((await box(`[data-week-day="${d}"]`).getAttribute('aria-pressed') === 'true') !== [].concat(weekday).includes(d)) await box(`[data-week-day="${d}"]`).click(); for (let n = 1; n < 6; n++) if ((await box(`[data-month-week="${n}"]`).getAttribute('aria-pressed') === 'true') !== weeks.includes(n)) await box(`[data-month-week="${n}"]`).click(); } await box('[data-dialog-act=save]').click(); await wait(); };
    const weeksOf = async () => JSON.stringify((await task()).monthWeeks || null), FIRST = '{"weekday":4,"weeks":[1]}';
    const on = async () => (await box('[data-field=month-day]').innerText()).trim(), said = () => box('[data-sched-note]:not([hidden])>[data-sched-summary]').innerText();
    const unit = async u => { await box('[data-field=unit]').click(); await wait(); await top().getByText(u, { exact: true }).click(); await wait(); if (await box('[data-field=unit]').count() === 0) { await box('[data-dialog-act=save]').click(); await wait(); } };
    const date = async d => { await p.evaluate(d => { const b = [...document.querySelectorAll('.form-dialog')].pop().querySelector('[data-field=start]'); b.dataset.value = d; b.querySelector('.field-picker-text').textContent = eventDateText(d); b.closest('.task-editor').dispatchEvent(new Event('change')); }, d); await wait(); };
    const task = () => p.evaluate(() => appData.tasks.find(t => t.name === 'Pay bills')), shot = n => p.screenshot({ path: `${shots}/${T}-monthday-${n}.png` });
    await p.evaluate(() => openQuickAdd({ name: 'Pay bills', minutes: 20 })); await wait(); await box('[data-field=repeat]').click(); await wait();
    ok(await box('[data-month-day-field]').isHidden(), `${T}: Roughly doesn't ask`);
    await pickSched(p, 'interval'); await date('2027-01-01');
    // From weeks (her picture 2026-12-28 8:17 PM: starting on a Saturday, every week): the On line is there and offers the months
    await date('2027-01-02'); if ((await box('[data-field=unit]').getAttribute('data-value')) !== 'week') await unit('Weeks'); await box('[data-field=every]').fill('2');
    ok(await on() === 'Saturday' && await days() === 'Every 2 weeks on Saturday|The 2nd of the month|A weekday, like the first Friday', `${T}: weeks have an On line too (${await on()}; ${await days()})`); await shot('0-weeks');
    await openOn(); ok(await box('[data-day-kind=week]').getAttribute('aria-pressed') === 'true' && await box('[data-week-day]').count() === 0, `${T}: the weekday and weeks only show when picked`); await shot('0-choices'); await box('[data-day-kind=weeks]').click(); await box('[data-week-day="4"]').click(); ok(await box('.sched-summary').innerText() === 'Every month on the first Friday and Saturday', `${T}: S300: a second weekday joins`); await box('[data-week-day="5"]').click(); ok(await box('[data-week-day][aria-pressed=true]').count() === 1 && await box('[data-month-week][aria-pressed=true]').innerText() === 'First' && await box('.sched-summary').innerText() === 'Every month on the first Friday', `${T}: one weekday, and the sentence says it`); await shot('2-weekday');
    await box('[data-dialog-act=save]').click(); await wait(); ok(await on() === 'First Friday' && await box('[data-field=unit]').getAttribute('data-value') === 'month' && await box('[data-field=every]').inputValue() === '1' && await said() === 'Every month on the first Friday, starting Feb 5, 2027', `${T}: it becomes every 1 month and says the first real date (${await said()})`);
    ok(await top().getAttribute('aria-label') === 'Quick add' && await days() === 'The 2nd of the month|A weekday, like the first Friday', `${T}: months offer the date and a weekday (${await days()})`);
    await pickOn(3, [3, 4]); ok(await on() === 'Third and fourth Thursday' && await said() === 'Every month on the third and fourth Thursday, starting Jan 21, 2027', `${T}: S209: ${await said()}`); await shot('3-third-fourth'); await openOn(); await shot('3-weeks');
    for (const n of [3, 4]) await box(`[data-month-week="${n}"]`).click(); await box('[data-dialog-act=save]').click(); await wait(); ok((await top().innerText()).includes('Pick at least one week.') && await box('[data-month-week]').count() === 5, `${T}: no week picked: it says so and stays open`); await p.goBack(); await wait(); ok(await on() === 'Third and fourth Thursday', `${T}: Back keeps the weeks`);
    ok(await p.evaluate(() => { const b = document.querySelector('[data-field=month-day]'), t = b.querySelector('.field-picker-text'); return t.offsetHeight < 30 && document.documentElement.scrollWidth <= innerWidth; }), `${T}: 'Third and fourth Thursday' fits on one line`);
    // S300 (her picture 2026-12-30 5:12 PM): more than one weekday
    await pickOn([0, 2], [5]); ok(await on() === 'Last Monday and Wednesday' && await said() === 'Every month on the last Monday and Wednesday, starting Jan 25, 2027', `${T}: S300: ${await said()}`); await openOn(); await shot('6-weekdays');
    for (const n of [0, 2]) await box(`[data-week-day="${n}"]`).click(); await box('[data-dialog-act=save]').click(); await wait(); ok(await box('.sched-summary').innerText() === 'Pick at least one weekday.' && await box('[data-week-day]').count() === 7, `${T}: no weekday picked: it says so and stays open`); await p.goBack(); await wait(); ok(await on() === 'Last Monday and Wednesday', `${T}: Back keeps the weekdays`); await shot('6-on-line');
    await pickOn([0, 1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5]); await shot('6-all'); ok(await p.evaluate(() => { const d = [...document.querySelectorAll('.form-dialog-body')].pop(); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), `${T}: everything picked still fits`); await pickOn(3, [3, 4]);
    await date('2027-01-31'); ok(await on() === 'Third and fourth Thursday', `${T}: the weeks stay when Starting changes`);
    await pickOn(null); ok((await said()).includes('on the 31st (the last day in shorter months)') && await on() === 'The 31st', `${T}: ${await said()}`);
    await date('2027-01-01'); await pickOn(4, [1]); await box('[data-dialog-act=save]').click(); await wait();
    let t = await task(); ok(await weeksOf() === FIRST && t.startDate === '2027-01-01' && t.kind === 'interval' && t.unit === 'month', `${T}: Quick add saves it`);
    ok(await p.evaluate(() => { const t = appData.tasks.find(t => t.name === 'Pay bills'); return taskDatesBetween(appData, t, '2027-01-04', '2027-03-31').join(); }) === '2027-02-05,2027-03-05', `${T}: Plan ahead has the first Fridays`);
    // The window at each width and text size
    const tight = []; for (const size of ['normal', 'large', 'extra']) { await p.evaluate(s => { document.body.dataset.textSize = s; }, size); for (const width of [320, 360, 412]) { await p.setViewportSize({ width, height: 760 }); await p.evaluate(() => { openMonthDayDialog({ unit: 'month', every: 1, start: '2027-01-27', monthWeeks: { weekday: 2, weeks: [1, 2, 3, 4, 5] } }, () => {}); }); await wait();
      const cut = await p.evaluate(() => { const b = [...document.querySelectorAll('.form-dialog-body')].pop(); return [b.scrollWidth > b.clientWidth, ...[...b.querySelectorAll('.week-chips button, .day-circle, .radio-pick')].filter(e => e.scrollWidth > e.clientWidth).map(e => e.textContent)].filter(Boolean); }); if (cut.length) tight.push([size, width, ...cut]); if (size === 'extra' && width === 320) await shot('5-extra-320'); await p.goBack(); await wait(); } }
    await p.setViewportSize({ width: 360, height: 760 }); await p.evaluate(() => { document.body.dataset.textSize = 'normal'; }); ok(!tight.length, `${T}: weekday and weeks fit at every width and text size ${JSON.stringify(tight)}`);
    // edit: cancel, Back, save, Undo, Redo
    const edit = async () => { await p.evaluate(() => openTaskDialog(appData.tasks.find(t => t.name === 'Pay bills'))); await wait(); };
    await edit(); ok(await on() === 'First Friday', `${T}: Edit task shows the saved choice`); await pickOn(null); await box('[data-dialog-act=cancel]').click(); await wait(); ok(await weeksOf() === FIRST, `${T}: X keeps it`);
    await edit(); await pickOn(null); await p.goBack(); await wait(); ok(await weeksOf() === FIRST && await p.locator('.form-dialog').count() === 0, `${T}: Back keeps it`);
    const stamp = (await task()).changedAt; await edit(); await box('[data-dialog-act=save]').click(); await wait(); ok((await task()).changedAt === stamp, `${T}: saving with nothing changed changes nothing`);
    await edit(); await pickOn(null); await box('[data-dialog-act=save]').click(); await wait(); ok(!('monthWeeks' in await task()), `${T}: back to the date`);
    await p.evaluate(() => undoChange()); ok(await weeksOf() === FIRST, `${T}: Undo`); await p.evaluate(() => redoChange()); ok(await weeksOf() === 'null', `${T}: Redo`); await p.evaluate(() => undoChange());
    await edit(); await unit('Years'); ok(await days() === 'Jan 1|A weekday, like the first Friday' && await said() === 'Every year on the first Friday of January, starting Jan 1, 2027', `${T}: years (${await said()})`); await shot('4-year');
    await unit('Weeks'); ok(await on() === 'Friday' && await said() === 'Every week, starting Jan 1, 2027', `${T}: weeks go by Starting's weekday`); await box('[data-dialog-act=save]').click(); await wait(); ok(!('monthWeeks' in await task()), `${T}: a weekly task doesn't keep it`); await p.evaluate(() => undoChange());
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
    const shades = {}; for (const s of ['[data-field=name]', '[data-field=minutes]', 'label.field .field-label', '[data-when-box]', '[data-dialog-act=cancel]', '.switch-option']) shades[s] = await pressed(s);
    ok(!shades['[data-field=name]'] && !shades['[data-field=minutes]'] && !shades['label.field .field-label'] && shades['[data-when-box]'] === 'BUTTON' && shades['[data-dialog-act=cancel]'] === 'BUTTON' && shades['.switch-option'] === 'LABEL', `${T}: no shade around text boxes, still on buttons and switches ${JSON.stringify(shades)}`);
    await box('[data-field=name]').dblclick({ position: { x: 30, y: 20 } }); ok(await box('[data-field=name]').evaluate(e => e.value.slice(e.selectionStart, e.selectionEnd).trim()) === 'Wipe', `${T}: a word can still be selected`);
    await box('.form-dialog-actions [data-dialog-act=cancel]').click(); await wait();
    // reload, backup
    await p.reload(); await wait(); ok(await weeksOf() === FIRST, `${T}: still there after a reload`);
    ok(await p.evaluate(() => { const d = normalizeData(JSON.parse(JSON.stringify(appData))); validateData(d); return JSON.stringify(d.tasks.find(t => t.name === 'Pay bills').monthWeeks); }) === FIRST, `${T}: a backup keeps it`);
    await p.evaluate(() => { commitChange('t', d => { d.tasks.find(t => t.name === 'Pay bills').minutes = 21; }); });
    // the week it falls on: planned on Friday Feb 5, and on the Today app that day
    await p.clock.setFixedTime(new Date('2027-02-05T10:00:00')); await p.reload(); await wait();
    ok(await p.evaluate(() => appData.week.entries.filter(e => entryName(appData, e) === 'Pay bills').map(e => addDays(appData.week.weekStart, e.day)).includes('2027-02-05')), `${T}: planned on Friday, Feb 5`);
    // Third and fourth Thursday through the plan: ticked on the 18th, the 25th still comes the week after
    await p.evaluate(() => commitChange('t', d => { const t = d.tasks.find(t => t.name === 'Pay bills'); t.monthWeeks = { weekday: 3, weeks: [3, 4] }; })); const planned = () => p.evaluate(() => appData.week.entries.filter(e => entryName(appData, e) === 'Pay bills' && !e.skipped).map(e => addDays(appData.week.weekStart, e.day)).join());
    await p.clock.setFixedTime(new Date('2027-02-18T10:00:00')); await p.reload(); await wait(); ok((await planned()).includes('2027-02-18'), `${T}: on the third Thursday (${await planned()})`);
    await p.evaluate(() => { const e = appData.week.entries.find(e => entryName(appData, e) === 'Pay bills' && !e.doneDate); entryDone(e.id); }); await wait(); const logged = await p.evaluate(() => findTask(appData.tasks.find(t => t.name === 'Pay bills').id).lastDone);
    await p.clock.setFixedTime(new Date('2027-02-25T10:00:00')); await p.reload(); await wait(); ok(logged === '2027-02-18' && (await planned()).includes('2027-02-25'), `${T}: done on the third, the fourth still comes (${logged}; ${await planned()})`);
    // S300: last Monday and Wednesday through the plan: both in the week, ticking Monday's leaves Wednesday's, a re-plan and the next day too
    await p.evaluate(() => commitChange('t', d => { d.doneLog = []; const t = d.tasks.find(t => t.name === 'Pay bills'); t.monthWeeks = { weekday: 0, weekdays: [0, 2], weeks: [5] }; t.lastDone = null; })); await p.clock.setFixedTime(new Date('2027-03-29T10:00:00')); await p.reload(); await wait(); ok(await planned() === '2027-03-29,2027-03-31', `${T}: S300: both days are planned (${await planned()})`);
    await p.evaluate(() => { const e = appData.week.entries.find(e => entryName(appData, e) === 'Pay bills' && e.day === 0); entryDone(e.id); }); await wait(); const waits = () => p.evaluate(() => appData.week.entries.filter(e => entryName(appData, e) === 'Pay bills' && !e.skipped && !e.done).map(e => addDays(appData.week.weekStart, e.day)).join()); ok(await waits() === '2027-03-31', `${T}: S300: Monday's done, Wednesday's stays (${await waits()})`);
    await p.evaluate(() => saveQuietly(d => { d.week = replanWeek(d, d.week, '2027-03-29'); })); ok(await waits() === '2027-03-31', `${T}: S300: also after Re-plan (${await waits()})`); await p.clock.setFixedTime(new Date('2027-03-31T10:00:00')); await p.reload(); await wait(); ok(await waits() === '2027-03-31', `${T}: S300: and it's there on Wednesday`);
    await edit(); ok(await on() === 'Last Monday and Wednesday', `${T}: S300: Edit task shows both`); const before = (await task()).changedAt; await box('[data-dialog-act=save]').click(); await wait(); ok((await task()).changedAt === before && await p.evaluate(() => { const d = normalizeData(JSON.parse(JSON.stringify(appData))); validateData(d); return d.tasks.find(t => t.name === 'Pay bills').monthWeeks.weekdays.join(); }) === '0,2', `${T}: S300: nothing changed saves nothing, and a backup keeps both`);
    await p.evaluate(() => commitChange('t', d => { d.doneLog = []; const t = d.tasks.find(t => t.name === 'Pay bills'); t.monthWeeks = { weekday: 4, weeks: [1] }; t.lastDone = null; })); await p.clock.setFixedTime(new Date('2027-03-05T10:00:00')); await p.reload(); await wait();
    if (T === 'index') { await p.goto(`${base}/today/index.html`); await p.waitForTimeout(500); ok((await p.locator('body').innerText()).includes('Pay bills'), 'Smorgas Today shows it on the first Friday'); }
    ok(!errors.length, `${T}: no script errors ${errors.join()}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
