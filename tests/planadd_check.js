/* S393 (Elisabeth's marked pictures 2027-01-01): one + at the top right of Plan ahead, Task as a kind beside Appointment, the kinds in two
   columns. `kindField`, `taskToEvent` in js/calendar.js, preset.add of `openQuickAdd`. Both app files, fixed clock. Run from the repo root: node tests/planadd_check.js */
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
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  await Promise.all(['index', 'test'].map(async tag => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, reducedMotion: 'reduce', deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(5000);
    const wait = (n = 120) => p.waitForTimeout(n); await p.clock.setFixedTime(new Date('2027-01-01T10:00:00')); await p.goto(`${base}/${tag}.html`); await wait(300);
    const top = () => p.locator('.form-dialog').last(), box = q => top().locator(q), val = q => box(q).inputValue(), title = () => top().getAttribute('aria-label'), on = async () => (await box('[data-kind][aria-pressed=true]').innerText()).trim(), kind = async k => { await box(`[data-kind=${k}]`).click(); await wait(); }, save = async () => { await box('[data-dialog-act=save]').click(); await wait(250); };
    const LONG = 'Carry the big boxes of outgrown winter clothes down to the cousins’ garage';
    const plan = async () => { await p.evaluate(() => openPlanAhead()); await wait(); }, tap = async d => { await box(`[data-date="${d}"]`).click(); await wait(); }, green = () => box('.cal-month [aria-pressed=true]').count(), shownDay = async () => (await box('[data-day-plans]').isVisible()) ? (await box('[data-day-plans]').innerText()).trim() : '',
      date = async (f, d) => { await box(f).click(); await wait(); await tap(d); await box('[data-dialog-act=save]').click(); await wait(); }, plus = async () => { await box('[data-action=add-event]').click(); await wait(); };
    await p.evaluate(() => commitChange('t', d => { d.events = [touch({ id: 'cabin', kind: 'trip', name: 'Cabin', date: '2027-01-20', endDate: '2027-01-22', repeat: 'none', done: {}, extraPrep: [] })]; }));
    // ---- the + itself
    await plan(); ok(await green() === 0 && await shownDay() === '', `${tag}: S394: no day is picked at first`);
    await tap('2027-01-14'); ok(await green() === 0 && /^Thu, Jan 14\s+Nothing planned on this day$/i.test(await shownDay()) && await box('.cal-none').evaluate(x => Math.abs((x.getBoundingClientRect().left + x.getBoundingClientRect().right) / 2 - 180) < 2), `${tag}: an empty day says so, in the middle, and nothing is picked (${await shownDay()})`); await p.screenshot({ path: `${shots}/${tag}-s394-empty.png` });
    await tap('2027-01-21'); ok(await green() === 0 && /^Thu, Jan 21\s+Cabin/i.test(await shownDay()), `${tag}: a day of the trip shows it, not a range`); await p.screenshot({ path: `${shots}/${tag}-s394-trip.png` });
    const lines = await box('.cal-section').evaluateAll(x => x.map(s => [getComputedStyle(s).borderTopWidth, getComputedStyle(s.querySelector('.cal-event-wrap:last-child') || s).borderBottomWidth])); ok(lines[0].join() === '1px,0px' && lines[1][0] === '1px', `${tag}: one thin line between the parts (${JSON.stringify(lines)})`);
    const go = await box('[data-day-plans] .cal-event-go').evaluate(x => { const a = x.getBoundingClientRect(), s = x.closest('.cal-event-wrap').querySelector('.cal-event-pack').getBoundingClientRect(); return [s.right, a.left]; }); ok(go[0] <= go[1] + 2, `${tag}: the arrow is beside the suitcase (${go})`);
    const lit = () => box('.cal-month .cal-day').evaluateAll(x => x.filter(b => getComputedStyle(b).backgroundColor === 'rgb(211, 232, 220)').map(b => b.dataset.date).join()); ok(await lit() === '2027-01-21', `${tag}: only the tapped day is light green (${await lit()})`);
    await tap('2027-01-21'); ok(await shownDay() === '' && await lit() === '', `${tag}: again hides it`); const gap = await p.evaluate(() => document.querySelector('.cal-head').getBoundingClientRect().top - document.querySelector('[data-action=add-event]').getBoundingClientRect().bottom); ok(gap >= 10, `${tag}: room between the + and the month (${gap})`);
    await tap('2027-01-14'); ok(await p.locator('[data-action=add-event]').count() === 1 && await box('.add-part').count() === 0, `${tag}: one +, no buttons under the day`);
    const look = await p.evaluate(() => { const plus = document.querySelector('[data-action=add-event]'), b = plus.getBoundingClientRect(), t = document.querySelector('.form-dialog-title').getBoundingClientRect(), fab = getComputedStyle(document.querySelector('.quick-add-fab')), c = getComputedStyle(plus), r = plus.closest('.form-dialog-panel').getBoundingClientRect(); return { same: ['boxShadow', 'borderRadius', 'backgroundColor', 'borderTopColor', 'width', 'height'].filter(k => c[k] !== fab[k]), b: [b.top, b.bottom, r.right - b.right], t: [t.top, t.bottom], scroll: document.documentElement.scrollWidth }; });
    ok(!look.same.length && look.b[2] >= 8 && look.b[2] <= 20 && look.scroll <= 360, `${tag}: it looks like the floating +, inside the top right corner (${JSON.stringify(look)})`);
    await p.screenshot({ path: `${shots}/${tag}-s393-plan.png` });
    // ---- the kinds
    await plus(); ok(await title() === 'Add to the calendar' && await on() === 'Appointment' && (await box('[data-kind]').allInnerTexts()).map(x => x.trim()).join() === 'Appointment,Task,Trip,Company,Birthday', `${tag}: it opens on Appointment, with Task beside it`); ok(/^Fri, Jan 1$|^Today$/.test((await box('[data-field=date]').innerText()).trim()), `${tag}: the day tapped before isn't carried along`); await date('[data-field=date]', '2027-01-14');
    const spots = () => box('[data-kind]').evaluateAll(x => x.map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; })), cols = await spots(); ok(cols[0][1] === cols[1][1] && cols[2][1] === cols[3][1] && cols[0][0] === cols[2][0] && cols[1][0] === cols[3][0] && new Set(cols.map(c => c[0])).size === 2, `${tag}: two columns (${JSON.stringify(cols)})`);
    await box('[data-field=name]').fill(LONG); await box('[data-field=start]').fill('14:00'); await p.screenshot({ path: `${shots}/${tag}-s393-appointment.png` });
    const h = await box('.form-dialog-panel').evaluate(x => x.offsetHeight);
    await kind('task'); ok(await p.locator('.form-dialog').count() === 2 && await on() === 'Task' && await val('[data-field=name]') === LONG && (await box('[data-when-box]').innerText()).trim() === 'Thu, Jan 14', `${tag}: Task keeps the name and the day`);
    ok(await box('.form-dialog-panel').evaluate(x => x.offsetHeight) >= h - 1, `${tag}: and the window keeps its height`);
    ok(await box('[data-field=minutes]').count() === 1 && await box('[data-field=repeat]').count() === 1 && await box('[data-when-clear]').count() === 1, `${tag}: with Quick add's minutes, Repeats and When`);
    ok(JSON.stringify(await spots()) === JSON.stringify(cols), `${tag}: the kinds stay where they were (${JSON.stringify(await spots())})`);
    await box('[data-field=minutes]').fill('25'); await p.screenshot({ path: `${shots}/${tag}-s393-task.png` });
    await kind('busy'); ok(await on() === 'Appointment' && await val('[data-field=name]') === LONG && await val('[data-field=start]') === '14:00' && await val('[data-field=end]') === '15:00', `${tag}: back to Appointment: its name and times are still there`);
    await box('[data-field=notes]').count(); await kind('task'); ok(await val('[data-field=minutes]') === '25', `${tag}: and the task's minutes too`);
    // ---- Repeats and back
    await box('[data-field=repeat]').click(); await wait(); ok(await title() === 'Add to the calendar' && await on() === 'Task' && await val('[data-field=name]') === LONG && await val('[data-field=minutes]') === '25', `${tag}: Repeats keeps the kinds, the name and the minutes`); await p.screenshot({ path: `${shots}/${tag}-s393-repeats.png` });
    await kind('company'); ok(await on() === 'Company' && await val('[data-field=name]') === LONG && /Jan 14/.test(await box('[data-field=dates]').innerText()), `${tag}: from there to Company, on the same day`);
    await box('[data-field=guests]').fill('5'); await kind('task'); await kind('company'); ok(await val('[data-field=guests]') === '5', `${tag}: How many guests is kept`);
    await kind('task'); await box('[data-field=repeat]').click(); await wait(); await box('[data-field=repeat]').click(); await wait(); ok(await on() === 'Task' && await box('[data-when-box]').count() === 1, `${tag}: Repeats off again still has the kinds`);
    // ---- saving, Back, Undo
    await save(); ok(await p.locator('.form-dialog').count() === 1 && await p.evaluate(n => { const t = appData.tasks.find(x => x.name === n); return !!t && t.minutes === 25 && t.dueDate === '2027-01-14' && !appData.events.some(e => e.name === n); }, LONG), `${tag}: the check adds the task, on its day, and goes back to Plan ahead`);
    await p.evaluate(() => undoChange()); await wait(); ok(await p.evaluate(n => !appData.tasks.some(x => x.name === n), LONG), `${tag}: Undo takes it off`);
    await plus(); await kind('task'); await box('[data-field=name]').fill('Nope'); await p.goBack(); await wait(); ok(await p.locator('.form-dialog').count() === 1 && await title() === 'Plan ahead' && await p.evaluate(() => !appData.tasks.some(x => x.name === 'Nope')), `${tag}: Back after changing kinds is one step, to Plan ahead, and adds nothing`);
    await plus(); await date('[data-field=date]', '2027-01-14'); await kind('task'); await kind('company'); await box('[data-field=name]').fill('Grandma'); await save(); ok(await p.evaluate(() => appData.events.some(e => e.name === 'Grandma' && e.kind === 'company' && e.date === '2027-01-14')) && /Grandma/.test(await box('[data-day-plans]').innerText()), `${tag}: a visit after a look at Task saves and shows`);
    // ---- elsewhere
    ok(await green() === 0, `${tag}: still nothing green`); await p.screenshot({ path: `${shots}/${tag}-s394-event.png` }); await box('[data-event-id]').first().click(); await wait(); ok(await box('[data-kind]').count() === 4 && await box('[data-kind=task]').count() === 0, `${tag}: an event that is there can't turn into a task`); await p.goBack(); await wait(); await p.goBack(); await wait();
    await p.locator('#quickAdd').click(); await wait(); ok(await title() === 'Quick add' && await box('[data-kind]').count() === 0 && await box('[data-mode=pack]').count() === 1, `${tag}: Quick add itself is as before`);
    ok(!errors.length, `${tag}: no page errors (${errors})`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})();
