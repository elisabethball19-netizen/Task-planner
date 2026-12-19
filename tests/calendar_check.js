/* Logic checks for O11 Plan ahead (step one of D12): reminders (one-time and yearly) and busy days. Plain functions,
   the Plan ahead dialog and editor, Today and This Week lines, ticking, Undo, Back, saved data. Fixed clock (Wed 2026-12-16).
   Run from the repo root: node tests/calendar_check.js */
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
const LONG = 'Call the state park office to reserve our two summer camping spots by the lake before they sell out';

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  // Plain functions
  {
    const p = await (await browser.newContext()).newPage(); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const R = (date, yearly = false, done = {}) => ({ id: 'r' + date + yearly, kind: 'reminder', name: 'R ' + date, date, yearly, done, changedAt: 1 });
      const B = (date, busy) => ({ id: 'b' + date + busy, kind: 'busy', name: 'B', date, busy, changedAt: 1 });
      const out = {};
      const y = R('2026-11-28', true), once = R('2026-12-20'), leap = R('2028-02-29', true);
      out.occ = [occursOn(y, '2026-11-28'), occursOn(y, '2027-11-28'), occursOn(y, '2025-11-28'), occursOn(once, '2027-12-20'), occursOn(leap, '2029-02-28'), occursOn(leap, '2032-02-29')].join();
      out.next = [nextOccurrence(y, '2026-12-16'), nextOccurrence(once, '2026-12-16'), nextOccurrence(once, '2026-12-21'), nextOccurrence(y, '2026-11-28')].join();
      const data = { ...emptyData(), events: [y, once, B('2026-12-17', 120), B('2026-12-17', 60), B('2026-12-18', 'day')] };
      out.up = upcomingEvents(data, '2026-12-16').map(x => x.date).join();
      out.busy = [busyMinutesOn(data, '2026-12-17'), busyMinutesOn(data, '2026-12-18'), busyMinutesOn(data, '2026-12-19')].join();
      // Waiting reminders: one not ticked from 3 days ago shows on Today, not on other days; ticked today stays; older than a week drops
      const d2 = { ...emptyData(), events: [R('2026-12-13'), R('2026-12-12', false, { '2026-12-12': '2026-12-16' }), R('2026-12-11', false, { '2026-12-11': '2026-12-14' }), R('2026-12-01')] };
      out.wait = calendarItemsFor(d2, '2026-12-16', '2026-12-16').map(x => x.date + ':' + x.done).join();
      out.waitTomorrow = calendarItemsFor(d2, '2026-12-17', '2026-12-16').length;
      // Spreading: an all-day busy day gets nothing, a 2-hour day gets less
      const g = makeGroup('Home'), T = (name, f) => makeTask({ groupId: g.id, name, minutes: 20, ...f });
      const d3 = { ...emptyData(), groups: [g], tasks: Array.from({ length: 10 }, (_, i) => T('T' + i)) };
      const pw = makeWeekPlan(d3, '2026-12-14'), plain = pw.entries.filter(e => e.day === 2).length; out.plainTotal = pw.entries.length;
      d3.events = [B('2026-12-16', 'day'), B('2026-12-17', 120)];
      const w = makeWeekPlan(d3, '2026-12-14');
      out.spread = { plain, plainTotal: pw.entries.length, allDay: w.entries.filter(e => e.day === 2).length, twoHours: w.entries.filter(e => e.day === 3).length, total: w.entries.length };
      // Easing a busy day already planned: movable tasks leave; set-day, one-time, done and twice-a-week tasks stay
      const d4 = { ...emptyData(), groups: [g], tasks: [T('Float A'), T('Float B', { minutes: 40 }), T('Pinned', { kind: 'pinned', pinnedDay: 3 }), T('Often', { every: 3, unit: 'day' }), T('Done one'), T('Once')] };
      const id = n => d4.tasks.find(t => t.name === n).id;
      d4.week = { id: 'w', weekStart: '2026-12-14', startDay: 0, budget: 300, nudge: null, changedAt: 1, entries: [
        newEntry({ taskId: id('Float A'), day: 3 }), newEntry({ taskId: id('Float B'), day: 3 }), newEntry({ taskId: id('Pinned'), day: 3 }), newEntry({ taskId: id('Often'), day: 3 }),
        newEntry({ taskId: id('Done one'), day: 3, done: true }), newEntry({ taskId: id('Once'), day: 3, oneTime: true }), newEntry({ taskId: id('Float A'), day: 1 })] };
      d4.events = [B('2026-12-17', 'day')];
      out.eased = easeBusyDays(d4, '2026-12-16');
      out.stay = d4.week.entries.filter(e => e.day === 3).map(e => d4.tasks.find(t => t.id === e.taskId).name).sort().join();
      out.movedTo = d4.week.entries.filter(e => e.day !== 3 && e.day !== 1).map(e => e.day).every(d => d >= 2);
      out.pastUntouched = d4.week.entries.filter(e => e.day === 1).length === 1;
      // Old data without events reads fine
      out.old = normalizeData({ version: 1, groups: [], tasks: [], supplies: [], settings: {}, week: null, doneLog: [], weekHistory: [], changedAt: 0 }).events.length === 0;
      // O12 trips and company
      const d5 = { ...emptyData(), groups: [g], tasks: [...Array.from({ length: 10 }, (_, i) => T('F' + i)), T('Fri job', { kind: 'pinned', pinnedDay: 4 }), T('Every 2 days', { every: 2, unit: 'day', minutes: 5 }), T('Daily', { kind: 'always', every: 1, unit: 'day' })] };
      d5.events = [{ id: 'trip', kind: 'trip', name: 'Lake Tahoe', date: '2026-12-17', endDate: '2026-12-19', done: {}, changedAt: 1 }];
      const w5 = makeWeekPlan(d5, '2026-12-14'), nm = e => d5.tasks.find(t => t.id === e.taskId).name;
      out.trip = { onTrip: w5.entries.filter(e => e.day >= 3 && e.day <= 5).length, fri: w5.entries.some(e => nm(e) === 'Fri job'), often: w5.entries.filter(e => nm(e) === 'Every 2 days').map(e => e.day).join() };
      out.tripEvery = [everyDayFilter(d5, '2026-12-18')(d5.tasks[12]), everyDayFilter(d5, '2026-12-16')(d5.tasks[12])].join();
      out.prep = prepItems(d5, d5.events[0]).map(x => x.date).join();
      out.prepWait = calendarItemsFor(d5, '2026-12-16', '2026-12-16').filter(x => x.prep).map(x => x.prep.id).join();
      out.prepWaitAfter = calendarItemsFor(d5, '2026-12-18', '2026-12-18').filter(x => x.prep).length;
      out.prepLoad = busyMinutesOn(d5, '2026-12-16');
      d5.events[0].done = { 'prep:trip-pack': '2026-12-16' };
      out.prepLoadDone = busyMinutesOn(d5, '2026-12-16');
      // Company: lighter, only picked Every day tasks; its kept tasks don't move
      const d6 = { ...emptyData(), groups: [g], tasks: Array.from({ length: 10 }, (_, i) => T('C' + i)) };
      const pc = makeWeekPlan(d6, '2026-12-14');
      d6.events = [{ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-20', endDate: '2026-12-20', done: {}, changedAt: 1 }];
      d6.prepLists = [{ id: 'pl', kind: 'company', prep: [], keep: [d6.tasks[0].id], changedAt: 1 }];
      const wc = makeWeekPlan(d6, '2026-12-14');
      out.company = { before: pc.entries.filter(e => e.day === 6).length, after: wc.entries.filter(e => e.day === 6).length };
      out.companyEvery = [everyDayFilter(d6, '2026-12-20')(d6.tasks[0]), everyDayFilter(d6, '2026-12-20')(d6.tasks[1])].join();
      d6.week = { id: 'w6', weekStart: '2026-12-14', startDay: 0, budget: 300, nudge: null, changedAt: 1, entries: [newEntry({ taskId: d6.tasks[0].id, day: 6 }), newEntry({ taskId: d6.tasks[1].id, day: 6 })] };
      easeBusyDays(d6, '2026-12-16');
      out.companyKeep = d6.week.entries.map(e => e.day).join();
      // A trip added mid-week: floating tasks move off, a set-day task on it is left for next time
      const d7 = { ...emptyData(), groups: [g], tasks: [T('Float'), T('Pin', { kind: 'pinned', pinnedDay: 4 })] };
      d7.week = { id: 'w7', weekStart: '2026-12-14', startDay: 0, budget: 300, nudge: null, changedAt: 1, entries: [newEntry({ taskId: d7.tasks[0].id, day: 4 }), newEntry({ taskId: d7.tasks[1].id, day: 4 })] };
      d7.events = [{ id: 't7', kind: 'trip', name: 'Away', date: '2026-12-18', endDate: '2026-12-18', done: {}, changedAt: 1 }];
      out.tripEase = [easeBusyDays(d7, '2026-12-16'), d7.week.entries[0].day, d7.week.entries[1].skipped].join();
      return out;
    });
    ok(r.occ === 'true,true,false,false,true,true', `yearly reminders repeat each year from their first date, one-time ones don't, Feb 29 falls on Feb 28 (${r.occ})`);
    ok(r.next === '2027-11-28,2026-12-20,,2026-11-28', `next date of a reminder (${r.next})`);
    ok(r.up === '2026-12-17,2026-12-17,2026-12-18,2026-12-20,2027-11-28', `coming up is in date order (${r.up})`);
    ok(r.busy === '180,Infinity,0', `busy minutes add up per day; all day is full (${r.busy})`);
    ok(r.wait === '2026-12-12:true,2026-12-13:false', `a reminder not ticked waits on Today for a week; one ticked today stays until tomorrow (${r.wait})`);
    ok(r.waitTomorrow === 0, 'waiting reminders show only on Today');
    ok(r.spread.plain > 0 && r.spread.allDay === 0 && r.spread.twoHours < r.spread.plain && r.spread.total === r.spread.plainTotal, `spreading skips an all-day busy day and puts less on a 2-hour one (${JSON.stringify(r.spread)})`);
    ok(r.eased === 2 && r.stay === 'Done one,Often,Once,Pinned' && r.movedTo && r.pastUntouched, `a busy day moves only tasks that can move, to days from today on (${r.eased}: ${r.stay})`);
    ok(r.old, 'older saved data gets an empty calendar');
    ok(r.trip.onTrip === 0 && !r.trip.fri && !r.trip.often.split(',').some(d => d >= 3 && d <= 5), `nothing is planned on trip days: no spread tasks, no set-day task, no frequent turns (${JSON.stringify(r.trip)})`);
    ok(r.tripEvery === 'false,true', 'Every day tasks are off on trip days');
    ok(r.prep === '2026-12-03,2026-12-10,2026-12-14,2026-12-16', `starter trip prep lands 14, 7, 3 and 1 days before (${r.prep})`);
    ok(r.prepWait === 'trip-car,trip-mail,trip-laundry,trip-pack' && r.prepWaitAfter === 0, `prep not ticked waits on Today until the trip starts (${r.prepWait})`);
    ok(r.prepLoad === 60 && r.prepLoadDone === 0, `a prep task's minutes count on its day until it's ticked (${r.prepLoad}, ${r.prepLoadDone})`);
    ok(r.company.after < r.company.before || r.company.before === 0, `company days get fewer tasks (${JSON.stringify(r.company)})`);
    ok(r.companyEvery === 'true,false', 'while company is here only the picked Every day tasks show');
    ok(r.companyKeep.startsWith('6,') && !r.companyKeep.endsWith(',6'), `a kept task stays on a company day, others move (${r.companyKeep})`);
    ok(r.tripEase === '2,2,true', `a trip added mid-week moves floating tasks off and leaves a set-day task for next time (${r.tripEase})`);

  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    await p.click('[data-action=starter]'); await p.click('#bottomNav [data-view=week]');
    const top = () => p.locator('.form-dialog').last();
    // Open Plan ahead
    await p.click('[data-action=plan-ahead]');
    ok(await top().getAttribute('aria-label') === 'Plan ahead' && (await top().locator('.cal-head strong').textContent()).includes('December') && await top().locator('[data-cal=prev]').isDisabled(), `${T}: the calendar button opens Plan ahead on this month (no going back before it)`);
    ok(await top().locator('.cal-day[data-date="2026-12-15"]').isDisabled() && await top().locator('.cal-day[data-date="2026-12-16"]').getAttribute('aria-pressed') === 'true' && await top().locator('.cal-day.is-today').count() === 1, `${T}: past days can't be picked; today is picked to start`);
    ok(await p.evaluate(() => !document.activeElement || !document.activeElement.matches('input')), `${T}: nothing focused on open (no keyboard)`);
    await p.screenshot({ path: `${shots}/${T}-o11-plan-ahead-empty-360.png` });
    // Add a yearly reminder on Fri 18 with a long name
    await top().locator('.cal-day[data-date="2026-12-18"]').click();
    ok((await top().locator('[data-day-plans] .days-group-label').textContent()) === 'Fri, Dec 18', `${T}: picking a day shows its plans`);
    await top().locator('[data-action=add-event]').click();
    ok(await top().getAttribute('aria-label') === 'Add to the calendar' && await top().locator('[data-kind=reminder]').getAttribute('aria-pressed') === 'true', `${T}: Add opens the editor as a Reminder`);
    await top().locator('[aria-label=Save]').click();
    ok((await top().locator('.form-dialog-error').textContent()).length > 0, `${T}: a name is needed`);
    await top().locator('[data-field=name]').fill(LONG);
    await top().locator('[data-field=yearly]').check();
    await p.screenshot({ path: `${shots}/${T}-o11-reminder-editor-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    let ev = await p.evaluate(() => appData.events);
    ok(ev.length === 1 && ev[0].kind === 'reminder' && ev[0].yearly === true && ev[0].date === '2026-12-18' && ev[0].name === LONG, `${T}: the reminder saves`);
    ok(await top().locator('.cal-day[data-date="2026-12-18"]').evaluate(b => b.classList.contains('has-event')) && await top().locator('[data-coming] .cal-event').count() === 1, `${T}: its day is underlined and it's in Coming up`);
    // Busy all day today, with tasks planned on it
    await top().locator('.cal-day[data-date="2026-12-16"]').click();
    const before = await p.evaluate(() => appData.week.entries.filter(e => e.day === 2 && !e.done).length);
    await top().locator('[data-action=add-event]').click();
    await top().locator('[data-kind=busy]').click();
    ok(await top().locator('[data-busy]').count() === 4 && await top().locator('[data-field=yearly]').count() === 0, `${T}: Busy day offers how busy, not Every year`);
    await top().locator('[data-field=name]').fill('Doctor appointment'); await top().locator('[data-busy=day]').click();
    await p.screenshot({ path: `${shots}/${T}-o11-busy-editor-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(150);
    const after = await p.evaluate(() => appData.week.entries.filter(e => e.day === 2 && !e.done && !e.skipped).length);
    ok(before > 0 && after === 0 && (await p.textContent('.undo-toast')).includes('moved'), `${T}: an all-day busy day today moves its tasks to lighter days (${before} → ${after})`);
    await p.screenshot({ path: `${shots}/${T}-o11-plan-ahead-360.png` });
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0, `${T}: Back closes Plan ahead`);
    // This Week lines
    const card = n => p.locator(`.day-card[data-day="${n}"]`);
    ok((await card(2).locator('.plan-event .plan-task-group').textContent()) === 'Busy' && (await card(4).locator('.plan-event .plan-task-title').textContent()) === LONG, `${T}: This Week shows the busy day and the reminder on their cards`);
    await p.screenshot({ path: `${shots}/${T}-o11-week-360.png`, fullPage: true });
    // Undo takes the busy day and the moves back together
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events.length) === 1 && await p.evaluate(() => appData.week.entries.filter(e => e.day === 2 && !e.done).length) === before, `${T}: one Undo takes back the busy day and the moved tasks`);
    await p.click('#redo'); await p.waitForTimeout(80);
    // Today: Calendar group first, busy line without tick box, reminder on Friday's closed card
    await p.click('#bottomNav [data-view=today]');
    const todayCard = p.locator('.days-open').first();
    ok((await todayCard.locator('.days-group-label').first().textContent()) === 'Calendar' && await todayCard.locator('.days-calendar .days-busy').count() === 1 && await todayCard.locator('.days-calendar .done-check').count() === 0, `${T}: Today shows the busy day first, under Calendar, with no tick box`);
    ok((await p.locator('.days-collapsible[data-date="2026-12-18"] .days-summary').textContent()).startsWith('Call the state park'), `${T}: the reminder is on Friday's card`);
    // A reminder for today, ticked on Today
    await p.evaluate(() => commitChange('Add plan', d => { d.events.push(touch({ id: 'today-r', kind: 'reminder', name: 'Book the dentist', date: '2026-12-16', yearly: false, done: {} })); }));
    const line = todayCard.locator('.days-calendar .days-task', { hasText: 'Book the dentist' });
    await p.screenshot({ path: `${shots}/${T}-o11-today-360.png` });
    await line.locator('.days-task-name').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events.find(e => e.id === 'today-r').done['2026-12-16']) === '2026-12-16', `${T}: ticking a reminder on Today marks it done`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(!(await p.evaluate(() => appData.events.find(e => e.id === 'today-r').done['2026-12-16'])), `${T}: Undo unticks it`);
    await line.locator('.days-task-name').click(); await p.waitForTimeout(80);
    await p.reload(); await p.waitForTimeout(80);
    ok(await p.locator('.days-open').first().locator('.days-task.done', { hasText: 'Book the dentist' }).count() === 1, `${T}: it stays ticked after a reload`);
    // Edit and delete from This Week
    await p.click('#bottomNav [data-view=week]');
    await card(2).locator('[data-action=edit-event]', { hasText: 'Doctor' }).click();
    ok(await top().getAttribute('aria-label') === 'Edit busy day' && await top().locator('[data-busy=day]').getAttribute('aria-pressed') === 'true', `${T}: tapping it on This Week opens it`);
    await top().locator('[data-busy="60"]').click(); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events.find(e => e.kind === 'busy').busy) === 60, `${T}: how busy can be changed`);
    await card(2).locator('[data-action=edit-event]', { hasText: 'Doctor' }).click(); await top().locator('[aria-label=Delete]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events.some(e => e.kind === 'busy')) === false && (await p.textContent('.undo-toast')).includes('deleted'), `${T}: Delete removes it, with Undo`);
    // Cancel changes nothing
    await card(4).locator('[data-action=edit-event]').click(); await top().locator('[data-field=name]').fill('Changed'); await top().locator('[aria-label=Cancel]').click();
    ok(await p.evaluate(() => appData.events.find(e => e.kind === 'reminder' && e.yearly).name) === LONG, `${T}: Cancel keeps it as it was`);
    // Date picker from the editor
    await card(4).locator('[data-action=edit-event]').click(); await top().locator('[data-field=date]').click();
    ok(await top().getAttribute('aria-label') === 'Choose date', `${T}: the date opens a calendar`);
    await top().locator('[data-cal=next]').click(); await top().locator('.cal-day[data-date="2027-01-05"]').click(); await top().locator('[aria-label="Use this date"]').click(); await p.waitForTimeout(80);
    ok((await top().locator('[data-field=date] .field-picker-text').textContent()) === 'Tue, Jan 5, 2027', `${T}: the picked date shows in the editor`);
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => appData.events.find(e => e.yearly).date) === '2026-12-18', `${T}: Back cancels the editor`);
    // O12: a trip with its list and the cover question
    await p.click('[data-action=plan-ahead]');
    await top().locator('.cal-day[data-date="2026-12-25"]').click(); await top().locator('[data-action=add-event]').click();
    await top().locator('[data-kind=trip]').click();
    ok(await top().locator('[data-field=endDate]').count() === 1 && (await top().locator('.cal-prep-summary').textContent()).includes('Get the car tuned up (14 days before)'), `${T}: Trip has From and To and shows the starter trip list`);
    await top().locator('[data-field=name]').fill('Lake Tahoe with the whole family for the holidays');
    await top().locator('[data-field=endDate]').click();
    ok(await top().locator('.cal-day[data-date="2026-12-24"]').isDisabled() && !(await top().locator('.cal-day[data-date="2026-12-27"]').isDisabled()), `${T}: To can't be before From`);
    await top().locator('.cal-day[data-date="2026-12-28"]').click(); await top().locator('[aria-label="Use this date"]').click(); await p.waitForTimeout(80);
    await top().locator('[data-action=edit-prep]').click();
    ok(await top().getAttribute('aria-label') === 'Trip list' && await top().locator('.prep-row').count() === 4, `${T}: the trip list opens with the starter prep tasks`);
    await top().locator('[data-action=add-prep]').click();
    await top().locator('.prep-row').last().locator('[data-prep=name]').fill('Charge the tablets'); await top().locator('.prep-row').last().locator('[data-prep=days]').fill('1');
    await top().locator('.switch-option', { hasText: 'Laundry load' }).locator('input').check();
    await p.waitForTimeout(250); await p.screenshot({ path: `${shots}/${T}-o12-trip-list-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok((await top().locator('.cal-prep-summary').textContent()).includes('Charge the tablets (1 day before)'), `${T}: the edited list shows in the trip editor`);
    await p.screenshot({ path: `${shots}/${T}-o12-trip-editor-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(150);
    ok(await top().getAttribute('aria-label') === 'While you’re away' && (await top().textContent()).includes('Laundry load'), `${T}: saving a new trip asks about arranging cover for what can't wait`);
    await p.screenshot({ path: `${shots}/${T}-o12-cover-360.png` });
    await top().locator('[aria-label="Add Arrange cover task"]').click(); await p.waitForTimeout(120);
    const trip = await p.evaluate(() => appData.events.find(e => e.kind === 'trip'));
    ok(trip.date === '2026-12-25' && trip.endDate === '2026-12-28' && trip.extraPrep?.[0]?.name === 'Arrange cover: Laundry load' && trip.extraPrep[0].daysBefore === 7, `${T}: the trip saves, with an Arrange cover task a week before`);
    ok(await p.evaluate(() => prepListFor(appData, 'trip').prep.length) === 5, `${T}: the trip list is saved for every trip`);
    ok((await top().locator('[data-coming] .cal-event', { hasText: 'Lake Tahoe' }).locator('.cal-event-date').textContent()) === 'Fri, Dec 25 – Mon, Dec 28', `${T}: Coming up shows the trip's dates`);
    await p.screenshot({ path: `${shots}/${T}-o12-plan-ahead-360.png` });
    await p.goBack(); await p.waitForTimeout(80);
    // Company today and tomorrow: Today shows only the picked daily tasks, lighter plan
    await p.evaluate(() => commitChange('Add plan', d => {
      d.events.push(touch({ id: 'co', kind: 'company', name: 'Grandma and Grandpa', date: '2026-12-16', endDate: '2026-12-17', done: {} }));
      d.prepLists.push(touch({ id: 'cl', kind: 'company', prep: [{ id: 'c1', name: 'Prepare the guest room', minutes: 30, daysBefore: 0 }], keep: [d.tasks.find(t => t.name === 'Dishes and kitchen reset').id] }));
    }));
    await p.click('#bottomNav [data-view=today]');
    const tc = p.locator('.days-open').first();
    ok((await tc.locator('.days-daily .days-task-name').allTextContents()).join() === 'Dishes and kitchen reset' && await tc.locator('.days-meal .days-task', { hasText: 'Dinner prep' }).count() === 0, `${T}: with company here, Today shows only the daily tasks she picked`);
    ok(await tc.locator('.days-calendar .days-busy', { hasText: 'Grandma' }).count() === 1 && await tc.locator('.days-calendar .days-task', { hasText: 'Prepare the guest room (Grandma and Grandpa)' }).locator('.done-check').count() === 1, `${T}: the visit and its prep task show under Calendar`);
    await p.screenshot({ path: `${shots}/${T}-o12-today-company-360.png` });
    await tc.locator('.days-task', { hasText: 'Prepare the guest room' }).locator('.days-task-name').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events.find(e => e.id === 'co').done['prep:c1']) === '2026-12-16', `${T}: ticking a prep task marks it done`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(!(await p.evaluate(() => appData.events.find(e => e.id === 'co').done['prep:c1'])), `${T}: Undo unticks it`);
    // A trip today: no daily tasks
    await p.evaluate(() => commitChange('Add plan', d => { d.events = d.events.filter(e => e.id !== 'co'); d.events.push(touch({ id: 'tt', kind: 'trip', name: 'Day trip', date: '2026-12-16', endDate: '2026-12-16', done: {} })); }));
    ok(await p.locator('.days-open').first().locator('.days-daily, .days-meal').count() === 0 && await p.locator('.days-open').first().locator('.days-busy', { hasText: 'Day trip' }).count() === 1, `${T}: on a trip day Today has no daily tasks`);
    await p.evaluate(() => commitChange('Delete plan', d => { d.events = d.events.filter(e => e.id !== 'tt'); }));
    await p.click('#bottomNav [data-view=week]');
    await p.screenshot({ path: `${shots}/${T}-o12-week-360.png`, fullPage: true });
    // Daily tasks card under the week (her ask 2026-12-19)
    ok((await p.locator('.daily-card .daily-card-name').allTextContents()).join() === (await p.evaluate(() => everyDayTasks(appData, '2026-12-16').map(t => t.name).join())) && await p.locator('.day-cards + .daily-card').count() === 1, `${T}: This Week ends with the Daily tasks card listing every daily task`);
    await p.locator('.daily-card-row').first().click();
    ok(await top().getAttribute('aria-label') === 'Edit task', `${T}: a daily task opens from the card`);
    await top().locator('[aria-label=Cancel]').click();
    await p.click('[data-action=add-daily]');
    ok(await top().getAttribute('aria-label') === 'New task' && await top().locator('input[name=kind][value=always]').isChecked(), `${T}: + on the card starts a new Every day task`);
    await top().locator('[aria-label=Cancel]').click();
    await p.locator('.daily-card').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-daily-card-360.png` });
    // Saved under the app's own key and in the backup's data
    ok(await p.evaluate(() => JSON.parse(appStorage.read ? localStorage.getItem(STORAGE_PREFIX + 'data') : '{}').events.length) === 3, `${T}: events are saved with the rest of the data`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: no sideways scroll`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
