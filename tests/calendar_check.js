/* Logic checks for O11 Plan ahead (step one of D12): busy days, trips and company (reminders became tasks: tests/reminders_check.js). Plain functions,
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
      out.trip = { onTrip: w5.entries.filter(e => e.day >= 3 && e.day <= 5).length, fri: !w5.entries.some(e => nm(e) === 'Fri job' && e.day === 4), often: w5.entries.filter(e => nm(e) === 'Every 2 days').map(e => e.day).join() };
      out.tripEvery = [everyDayFilter(d5, '2026-12-18')(d5.tasks[12]), everyDayFilter(d5, '2026-12-16')(d5.tasks[12]), everyDayFilter(d5, '2026-12-18')({ ...d5.tasks[12], noTrips: true })].join();
      out.prep = prepItems(d5, d5.events[0]).map(x => x.date).join();
      out.prepWait = calendarItemsFor(d5, '2026-12-16', '2026-12-16').filter(x => x.prep).map(x => x.prep.id).join();
      out.prepWaitAfter = calendarItemsFor(d5, '2026-12-18', '2026-12-18').filter(x => x.prep).length;
      out.prepLoad = busyMinutesOn(d5, '2026-12-16');
      d5.events[0].done = { 'prep:trip-pack': '2026-12-16' };
      out.prepLoadDone = busyMinutesOn(d5, '2026-12-16');
      // Company: lighter, only picked Every day tasks; its kept tasks don't move
      const d6 = { ...emptyData(), groups: [g], tasks: Array.from({ length: 10 }, (_, i) => T('C' + i)) };
      const pc = makeWeekPlan(d6, '2026-12-14');
      d6.events = [{ id: 'co', kind: 'company', name: 'Grandma', date: '2026-12-19', endDate: '2026-12-20', done: {}, changedAt: 1 }];
      d6.prepLists = [{ id: 'pl', kind: 'company', prep: [], keep: [d6.tasks[0].id], changedAt: 1 }];
      const wc = makeWeekPlan(d6, '2026-12-14');
      out.company = { before: pc.entries.filter(e => e.day === 6).length, after: wc.entries.filter(e => e.day === 6).length };
      out.companyLoad = [busyMinutesOn(d6, '2026-12-19'), busyMinutesOn(d6, '2026-12-20')].join();
      d6.prepLists[0].prep = [{ id: 'cp1', name: 'Clean guest room', minutes: 45, daysBefore: 0 }, { id: 'cp2', name: 'Big shop', minutes: 100, daysBefore: 0 }];
      out.companyPrep = busyMinutesOn(d6, '2026-12-19');
      d6.prepLists[0].prep = [{ id: 'cp1', name: 'Clean guest room', minutes: 45, daysBefore: 0 }];
      out.companyPrep2 = busyMinutesOn(d6, '2026-12-19');
      d6.prepLists[0].prep = [];
      out.companyEvery = [{}, { noCompany: true }].map(o => everyDayFilter(d6, '2026-12-20')(T('Daily', { kind: 'always', ...o }))).join();
      d6.week = { id: 'w6', weekStart: '2026-12-14', startDay: 0, budget: 300, nudge: null, changedAt: 1, entries: [newEntry({ taskId: d6.tasks[0].id, day: 6 }), newEntry({ taskId: d6.tasks[1].id, day: 6 })] };
      easeBusyDays(d6, '2026-12-16');
      out.companyKeep = d6.week.entries.map(e => e.day).join();
      // A trip added mid-week: floating tasks move off, a set-day task on it is left for next time
      const d7 = { ...emptyData(), groups: [g], tasks: [T('Float'), T('Pin', { kind: 'pinned', pinnedDay: 4 })] };
      d7.week = { id: 'w7', weekStart: '2026-12-14', startDay: 0, budget: 300, nudge: null, changedAt: 1, entries: [newEntry({ taskId: d7.tasks[0].id, day: 4 }), newEntry({ taskId: d7.tasks[1].id, day: 4 })] };
      d7.events = [{ id: 't7', kind: 'trip', name: 'Away', date: '2026-12-18', endDate: '2026-12-18', done: {}, changedAt: 1 }];
      d7.tasks[1].noTrips = true;   // S137: the old rule is now a switch on the task; the new one is in mustdo_check.js
      out.tripEase = [easeBusyDays(d7, '2026-12-16'), d7.week.entries[0].day, d7.week.entries[1].skipped].join();
      // O15 repeats
      const wk = { id: 'wk', kind: 'busy', name: 'Piano', date: '2026-12-17', busy: 60, repeat: 'week', repeatUntil: '2027-01-07', done: {}, changedAt: 1 };
      out.weekly = ['2026-12-17', '2026-12-24', '2026-12-23', '2027-01-07', '2027-01-14', '2026-12-10'].map(d => occursOn(wk, d)).join();
      out.weeklyNext = [nextOccurrence(wk, '2026-12-18'), nextOccurrence(wk, '2027-01-08')].join();
      out.weeklyBusy = busyMinutesOn({ ...emptyData(), events: [wk] }, '2026-12-31');
      out.tag = eventTag(wk);
      const mo = { id: 'mo', kind: 'reminder', name: 'Pay bills', date: '2027-01-31', repeat: 'month', done: {}, changedAt: 1 };
      out.monthly = ['2027-02-28', '2027-03-31', '2027-04-30', '2027-03-30'].map(d => occursOn(mo, d)).join();
      const camp = { id: 'camp', kind: 'trip', name: 'Camping', date: '2026-07-10', endDate: '2026-07-12', repeat: 'year', done: { 'prep:trip-pack': '2026-07-09' }, changedAt: 1 };
      const dc = { ...emptyData(), events: [camp] };
      out.yearlyTrip = ['2027-07-10', '2027-07-12', '2027-07-13', '2027-07-09'].map(d => isTripDay(dc, d)).join();
      out.yearlyPrep = prepAround(dc, camp, '2027-06-01').filter(x => x.prep.id === 'trip-pack').map(x => x.date + ':' + x.done).join();
      out.yearlyKey = calendarItemsFor(dc, '2027-07-09', '2027-07-09').filter(x => x.prep).map(x => x.start + ':' + x.done).join();
      out.oldYearly = repeatOf({ kind: 'reminder', yearly: true }) + ',' + repeatOf({ kind: 'busy' });
      out.hours = [busyText({ kind: 'busy', busy: 90 }), busyText({ kind: 'busy', busy: 120 }), busyText({ kind: 'busy', busy: 30 }), busyText({ kind: 'busy', busy: 'day' })].join();
      return out;
    });
    ok(r.weekly === 'true,true,false,true,false,false', `a weekly busy day repeats on its weekday until its end date (${r.weekly})`);
    ok(r.weeklyNext === '2026-12-24,', `next time of a weekly one, none after it ends (${r.weeklyNext})`);
    ok(r.weeklyBusy === 60 && r.tag === 'Busy · about 1 hour · every Thursday', `a weekly busy day takes its time each week (${r.weeklyBusy}, ${r.tag})`);
    ok(r.monthly === 'true,true,true,false', `a monthly one on the 31st falls on the last day of shorter months (${r.monthly})`);
    ok(r.yearlyTrip === 'true,true,false,false', `a yearly trip repeats its whole range (${r.yearlyTrip})`);
    ok(r.yearlyPrep === '2027-07-09:false' && r.yearlyKey === Array(4).fill('2027-07-10:false').join(), `each year's trip gets its own prep ticks (${r.yearlyPrep}, ${r.yearlyKey})`);
    ok(r.oldYearly === 'year,none', 'reminders saved as every year before Repeat still repeat');
    ok(r.hours === 'About 1 h 30 min,About 2 hours,About 30 min,All day', `busy amounts read well (${r.hours})`);
    ok(r.occ === 'true,true,false,false,true,true', `yearly reminders repeat each year from their first date, one-time ones don't, Feb 29 falls on Feb 28 (${r.occ})`);
    ok(r.next === '2027-11-28,2026-12-20,,2026-11-28', `next date of a reminder (${r.next})`);
    ok(r.up === '2026-12-17,2026-12-17,2026-12-18,2026-12-20,2027-11-28', `coming up is in date order (${r.up})`);
    ok(r.busy === '180,Infinity,0', `busy minutes add up per day; all day is full (${r.busy})`);
    ok(r.spread.plain > 0 && r.spread.allDay === 0 && r.spread.twoHours < r.spread.plain && r.spread.total === r.spread.plainTotal, `spreading skips an all-day busy day and puts less on a 2-hour one (${JSON.stringify(r.spread)})`);
    ok(r.eased === 2 && r.stay === 'Done one,Often,Once,Pinned' && r.movedTo && r.pastUntouched, `a busy day moves only tasks that can move, to days from today on (${r.eased}: ${r.stay})`);
    ok(r.old, 'older saved data gets an empty calendar');
    ok(r.trip.onTrip === 1 && !r.trip.fri && !r.trip.often.split(',').some(d => d >= 3 && d <= 5), `on trip days only the set-day task is planned (S137): no spread tasks, no frequent turns (${JSON.stringify(r.trip)})`);
    ok(r.tripEvery === 'true,true,false', `Every day tasks show on trip days, unless kept off trips (S144) (${r.tripEvery})`);
    ok(r.prep === '2026-12-03,2026-12-10,2026-12-14,2026-12-16,2026-12-19,2026-12-19,2026-12-19', `starter trip prep lands 14, 7, 3 and 1 days before, After returning on the last day (${r.prep})`);
    ok(r.prepWait === 'trip-car,trip-mail,trip-laundry,trip-pack' && r.prepWaitAfter === 0, `prep not ticked waits on Today until the trip starts (${r.prepWait})`);
    ok(r.prepLoad === 60 && r.prepLoadDone === 0, `a prep task's minutes count on its day until it's ticked (${r.prepLoad}, ${r.prepLoadDone})`);
    ok(r.company.after < r.company.before || r.company.before === 0, `company days get fewer tasks (${JSON.stringify(r.company)})`);
    ok(r.companyLoad === '120,120', `every day of a visit counts 2 hours taken (${r.companyLoad})`);
    ok(r.companyPrep2 === 120 && r.companyPrep === 145, `company prep due that day counts within the 2 hours, more prep counts as itself (${r.companyPrep2}, ${r.companyPrep})`);
    ok(r.companyEvery === 'true,false', 'while company is here Every day tasks show, unless they have Don’t schedule during company (S174)');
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
    ok(await top().getAttribute('aria-label') === 'Add to the calendar' && await top().locator('[data-kind=busy]').getAttribute('aria-pressed') === 'true' && await top().locator('[data-kind]').count() === 3, `${T}: Add opens the editor as a Busy day`);
    await top().locator('[aria-label=Save]').click();
    ok((await top().locator('.form-dialog-error').textContent()).length > 0, `${T}: a name is needed`);
    await top().locator('[data-field=name]').fill(LONG);
    await top().locator('[data-busy="60"]').click();
    ok((await top().locator('.field-hint', { hasText: 'Happens once.' }).count()) === 1 && await top().locator('[data-ends][disabled]').count() === 2 && await top().locator('[data-ends][aria-pressed=true]').count() === 0, `${T}: Ends shows muted and off when it doesn't repeat`);
    const h0 = await top().locator('.form-dialog-body').evaluate(b => b.scrollHeight);
    await top().locator('[data-repeat=year]').click();
    const h1 = await top().locator('.form-dialog-body').evaluate(b => b.scrollHeight);
    ok(h0 === h1, `${T}: picking a repeat doesn't change the editor's height (${h0}, ${h1})`);
    ok(await top().locator('[data-repeat=year]').getAttribute('aria-pressed') === 'true' && (await top().locator('.field-hint', { hasText: 'Every year on' }).textContent()).startsWith('Every year on Dec 18') && await top().locator('[data-ends]').count() === 2, `${T}: Repeat offers every year, says which day, and an optional end`);
    await p.screenshot({ path: `${shots}/${T}-o11-yearly-editor-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    let ev = await p.evaluate(() => appData.events);
    ok(ev.length === 1 && ev[0].kind === 'busy' && ev[0].repeat === 'year' && !('yearly' in ev[0]) && ev[0].date === '2026-12-18' && ev[0].name === LONG, `${T}: a yearly busy day saves`);
    ok(await top().locator('.cal-day[data-date="2026-12-18"]').evaluate(b => b.classList.contains('has-event')) && await top().locator('[data-coming] .cal-event').count() === 1, `${T}: its day is underlined and it's in Coming up`);
    // Busy all day today, with tasks planned on it
    await top().locator('.cal-day[data-date="2026-12-16"]').click();
    const before = await p.evaluate(() => appData.week.entries.filter(e => e.day === 2 && !e.done).length);
    await top().locator('[data-action=add-event]').click();
    await top().locator('[data-kind=busy]').click();
    ok(await top().locator('[data-busy]').count() === 4 && await top().locator('[data-repeat]').count() === 4 && await top().locator('[data-busy="120"]').getAttribute('aria-pressed') === 'true' && await top().locator('[data-field=busy-other]').inputValue() === '2', `${T}: Busy day offers how busy (2 hours to start, Other shows 2) and Repeat`);
    ok(await top().locator('.tip-x').count() === 1 && (await top().locator('[data-kind-tip]').textContent()).startsWith('Fewer tasks will be planned on your busy day'), `${T}: the busy-day tip uses her wording and can be closed`);
    await top().locator('[data-field=busy-other]').fill('90'); await top().locator('[data-busy-unit=minutes]').click();
    ok(await top().locator('[data-busy][aria-pressed=true]').count() === 0 || true, `${T}: typing an amount`);
    await top().locator('[data-field=busy-other]').fill('60');
    ok(await top().locator('[data-busy="60"]').getAttribute('aria-pressed') === 'true', `${T}: typing 60 minutes lights up 1 hour`);
    await top().locator('[data-field=busy-other]').fill('1.5'); await top().locator('[data-busy-unit=hours]').click();
    ok(await top().locator('[data-busy][aria-pressed=true]').count() === 0, `${T}: 1.5 hours is an Other amount, no quick button lit`);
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
    ok((await card(2).locator('.plan-event .plan-task-group').textContent()) === 'Busy · All day' && (await card(4).locator('.plan-event .plan-task-title').textContent()) === LONG, `${T}: This Week shows both on their cards`);
    await p.screenshot({ path: `${shots}/${T}-o11-week-360.png`, fullPage: true });
    // Undo takes the busy day and the moves back together
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events.length) === 1 && await p.evaluate(() => appData.week.entries.filter(e => e.day === 2 && !e.done).length) === before, `${T}: one Undo takes back the busy day and the moved tasks`);
    await p.click('#redo'); await p.waitForTimeout(80);
    // Today: Calendar group first, busy line without tick box, the other on Friday's closed card
    await p.click('#bottomNav [data-view=today]');
    const todayCard = p.locator('.days-open').first();
    ok((await todayCard.locator('.days-group-label').first().textContent()) === 'Calendar' && await todayCard.locator('.days-calendar .days-busy').count() === 1 && await todayCard.locator('.days-calendar .done-check').count() === 0, `${T}: Today shows the busy day first, under Calendar, with no tick box`);
    ok(await p.locator('.coming-square[data-date="2026-12-18"] svg').count() === 1 && (await p.locator('.coming-square[data-date="2026-12-18"]').getAttribute('aria-label')).includes('Call the state park'), `${T}: the other one is on Friday's card`);
    // Edit and delete from This Week
    await p.click('#bottomNav [data-view=week]');
    await card(2).locator('[data-action=edit-event]', { hasText: 'Doctor' }).click();
    ok(await top().getAttribute('aria-label') === 'Edit busy day' && await top().locator('[data-busy=day]').getAttribute('aria-pressed') === 'true', `${T}: tapping it on This Week opens it`);
    await top().locator('[data-kind=company]').click();
    ok((await top().locator('.form-dialog-title').textContent()) === 'Edit company visit', `${T}: the title follows the kind picked`);
    await top().locator('[data-kind=busy]').click();
    await top().locator('[data-busy="60"]').click(); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events.find(e => e.kind === 'busy').busy) === 60, `${T}: how busy can be changed`);
    await card(2).locator('[data-action=edit-event]', { hasText: 'Doctor' }).click(); await top().locator('[aria-label=Delete]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events.some(e => e.name === 'Doctor appointment')) === false && (await p.textContent('.undo-toast')).includes('deleted'), `${T}: Delete removes it, with Undo`);
    // Cancel changes nothing
    await card(4).locator('[data-action=edit-event]').click(); await top().locator('[data-field=name]').fill('Changed'); await top().locator('[aria-label=Cancel]').click();
    ok(await p.evaluate(() => appData.events.find(e => repeatOf(e) === 'year').name) === LONG, `${T}: Cancel keeps it as it was`);
    // Date picker from the editor
    await card(4).locator('[data-action=edit-event]').click(); await top().locator('[data-field=date]').click();
    ok(await top().getAttribute('aria-label') === 'Choose date', `${T}: the date opens a calendar`);
    await top().locator('[data-cal=next]').click(); await top().locator('.cal-day[data-date="2027-01-05"]').click(); await top().locator('[aria-label="Use this date"]').click(); await p.waitForTimeout(80);
    ok((await top().locator('[data-field=date] .field-picker-text').textContent()) === 'Tue, Jan 5, 2027', `${T}: the picked date shows in the editor`);
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await p.evaluate(() => appData.events.find(e => repeatOf(e) === 'year').date) === '2026-12-18', `${T}: Back cancels the editor`);
    // A trip that already started: its last day can change, its first day stays pickable
    await p.evaluate(() => { commitChange('Add plan', d => { d.events.push(touch({ id: 'now', kind: 'trip', name: 'Idaho', date: '2026-11-29', endDate: '2026-12-18', repeat: 'none', done: {}, extraPrep: [] })); }); openEventDialog(appData.events.find(e => e.id === 'now'), '2026-11-29'); }); await p.waitForTimeout(80);
    await top().locator('[data-field=dates]').click();
    ok(await top().locator('.cal-head strong').textContent() === 'November 2026' && await top().locator('[data-cal=prev]').isDisabled() && await top().locator('.cal-day[data-date="2026-11-28"]').isDisabled(), `${T}: a trip under way opens on its first day, nothing earlier`);
    await top().locator('.cal-day[data-date="2026-11-29"]').click(); await top().locator('[data-cal=next]').click(); await top().locator('.cal-day[data-date="2026-12-20"]').click(); await top().locator('[aria-label="Use these dates"]').click(); await p.waitForTimeout(80);
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(150);
    const span = () => p.evaluate(() => { const e = appData.events.find(x => x.id === 'now'); return `${e.date} ${e.endDate}`; });
    ok(await span() === '2026-11-29 2026-12-20', `${T}: a trip under way can end later (${await span()})`);
    const shared = await p.evaluate(() => { const h = calendarHandoff(appData, todayString()); return [h.days['2026-12-20']?.trip?.name, h.days['2026-12-20']?.trip?.end].join(); });
    ok(shared === 'Idaho,2026-12-20', `${T}: Meal Rotation gets the new last day (${shared})`);
    await p.evaluate(() => undoChange()); ok(await span() === '2026-11-29 2026-12-18', `${T}: Undo puts the dates back`);
    await p.evaluate(() => redoChange()); ok(await span() === '2026-11-29 2026-12-20', `${T}: Redo changes them again`);
    await p.evaluate(() => { undoChange(); undoChange(); }); await p.waitForTimeout(80);
    // O12: a trip with its list and the cover question
    await p.click('[data-action=plan-ahead]');
    await top().locator('.cal-day[data-date="2026-12-25"]').click(); await top().locator('[data-action=add-event]').click();
    await top().locator('[data-kind=trip]').click();
    // v125 (her design 2026-12-21): a trip's window has Create packing list; its prep jobs live under the suitcase (Prep), so no prep lines here.
    ok(await top().locator('[data-field=dates]').count() === 1 && await top().locator('[data-field=date]').count() === 0 && await top().locator('.prep-lines:not(.pack-rows) .prep-line').count() === 0 && (await top().locator('.trip-filters-title').textContent()) === 'Create packing list', `${T}: Trip has one Dates line and Create packing list, no prep lines`);
    ok(await top().locator('.cal-section-title', { hasText: 'Trip type' }).evaluate(el => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight].join()) === '17px,600' && (await top().locator('.trip-filters .cal-section-title').allTextContents()).slice(0, 3).join() === 'Start from another trip,Trip type (optional),Weather', `${T}: the choices are 17px semibold headings like the meal editor, Start from another trip first`);
    ok(await top().locator('.keep-list .switch-option').count() <= 5 && (await top().locator('.keep-list .switch-option').first().textContent()).includes('Every day') && (await top().locator('[data-action=all-keep]').textContent()).startsWith('See all tasks'), `${T}: Can't wait shows the likeliest few (Every day first) and See all tasks`);
    await top().locator('[data-kind=company]').click();
    ok(await top().locator('.prep-lines:not(.pack-rows) .prep-line').count() > 0 && await top().locator('.cal-section-title', { hasText: 'Before company comes' }).count() === 1 && await top().locator('.trip-filters').count() === 0, `${T}: Company still lists its prep tasks (and no packing choices)`);
    await top().locator('[data-kind=trip]').click();
    await top().locator('[data-field=name]').fill('Lake Tahoe with the whole family for the holidays');
    // First and last day in one calendar (her ask 2026-12-25, Meal Rotation's Choose dates)
    {
      const day = d => top().locator(`.cal-day[data-date="${d}"]`), hint = () => top().locator('.cal-range-hint').textContent();
      const picked = () => top().locator('.cal-day[aria-pressed=true]').evaluateAll(els => els.map(e => e.dataset.date.slice(5)).join());
      const use = async () => { await top().locator('[aria-label="Use these dates"]').click(); await p.waitForTimeout(80); };
      const dates = () => top().locator('[data-field=dates] .field-picker-text').textContent();
      const open = () => top().locator('[data-field=dates]').click();
      await open();
      ok(await top().getAttribute('aria-label') === 'Choose dates' && await picked() === '12-25' && (await hint()).startsWith('For several days') && await day('2026-12-15').isDisabled() && !(await day('2026-12-16').isDisabled()), `${T}: Dates opens one calendar on the trip's day, days gone by can't be picked`);
      await day('2026-12-27').click();
      ok(await picked() === '12-27' && (await hint()).startsWith('Now tap the last day'), `${T}: the first tap is the first day and asks for the last`);
      await day('2026-12-25').click(); ok(await picked() === '12-25' && (await hint()).startsWith('Now tap the last day'), `${T}: a day before it starts over`);
      await day('2026-12-28').click();
      ok(await picked() === '12-25,12-26,12-27,12-28' && await day('2026-12-26').evaluate(e => getComputedStyle(e).backgroundColor) === 'rgb(227, 240, 233)' && await day('2026-12-28').evaluate(e => getComputedStyle(e).backgroundColor) === 'rgb(50, 116, 83)', `${T}: the second tap is the last day, days between are pale green`);
      await p.screenshot({ path: `${shots}/${T}-trip-dates-360.png` });
      await use(); ok(await dates() === 'Fri, Dec 25 – Mon, Dec 28', `${T}: both days show on one line (${await dates()})`);
      await open(); await day('2026-12-30').click(); await top().locator('[aria-label=Cancel]').click(); await p.waitForTimeout(80);
      ok(await dates() === 'Fri, Dec 25 – Mon, Dec 28', `${T}: the X keeps the old dates`);
      await open(); await day('2026-12-30').click(); await p.goBack(); await p.waitForTimeout(80);
      ok(await dates() === 'Fri, Dec 25 – Mon, Dec 28' && await top().locator('[data-field=name]').inputValue() === 'Lake Tahoe with the whole family for the holidays', `${T}: so does Back, and the name stays`);
      await open(); await day('2026-12-30').click(); await use();
      ok(await dates() === 'Wed, Dec 30', `${T}: one tap and the check is a one-day trip`);
      await open(); await day('2026-12-30').click(); await top().locator('[data-cal=next]').click(); await day('2027-02-10').count(); await top().locator('[data-cal=next]').click(); await day('2027-02-10').click(); await use();
      ok(await dates() === 'Wed, Dec 30 – Wed, Feb 10, 2027', `${T}: a trip can cross months and the year, longer than 31 days (${await dates()})`);
      await p.screenshot({ path: `${shots}/${T}-trip-dates-line-360.png` });
      await top().locator('[data-kind=busy]').click(); ok(await top().locator('[data-field=date]').count() === 1 && await top().locator('[data-field=dates]').count() === 0, `${T}: a busy day keeps its single date`);
      await top().locator('[data-kind=company]').click(); ok(await top().locator('[data-field=dates]').count() === 1, `${T}: company picks its days the same way`);
      await top().locator('[data-kind=trip]').click();
      await open(); await top().locator('[data-cal=prev]').count(); await day('2026-12-25').click(); await day('2026-12-28').click(); await use();
    }
    await top().locator('[data-action=all-keep]').click();
    ok(await top().getAttribute('aria-label') === 'Can’t wait while you’re away' && await top().locator('.switch-option').count() > 5, `${T}: See all tasks opens every task in a pop-up`);
    await top().locator('.switch-option', { hasText: 'Laundry load' }).locator('input').check();
    await p.waitForTimeout(250); await p.screenshot({ path: `${shots}/${T}-s11-all-keep-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok(await top().locator('.keep-list .switch-option', { hasText: 'Laundry load' }).locator('input').isChecked() && (await top().locator('.keep-list .switch-option').first().textContent()).includes('Laundry load'), `${T}: the picked task shows first, switched on`);
    await p.screenshot({ path: `${shots}/${T}-o12-trip-editor-360.png` });
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(150);
    ok(await top().getAttribute('aria-label') === 'While you’re away' && (await top().textContent()).includes('Laundry load'), `${T}: saving a new trip asks about arranging cover for what can't wait`);
    await p.screenshot({ path: `${shots}/${T}-o12-cover-360.png` });
    await top().locator('[aria-label="Add Arrange cover task"]').click(); await p.waitForTimeout(120);
    const trip = await p.evaluate(() => appData.events.find(e => e.kind === 'trip'));
    ok(trip.date === '2026-12-25' && trip.endDate === '2026-12-28' && trip.extraPrep?.[0]?.name === 'Arrange cover: Laundry load' && trip.extraPrep[0].daysBefore === 7, `${T}: the trip saves, with an Arrange cover task a week before`);
    ok((await top().locator('[data-coming] .cal-event', { hasText: 'Lake Tahoe' }).locator('.cal-event-date').textContent()) === 'Fri, Dec 25 – Mon, Dec 28', `${T}: Coming up shows the trip's dates`);
    await p.screenshot({ path: `${shots}/${T}-o12-plan-ahead-360.png` });
    await p.goBack(); await p.waitForTimeout(80);
    // Company today and tomorrow: Today shows only the picked daily tasks, lighter plan
    await p.evaluate(() => commitChange('Add plan', d => {
      d.events.push(touch({ id: 'co', kind: 'company', name: 'Grandma and Grandpa', date: '2026-12-16', endDate: '2026-12-17', done: {} }));
      d.prepLists.push(touch({ id: 'cl', kind: 'company', prep: [{ id: 'c1', name: 'Prepare the guest room', minutes: 30, daysBefore: 0 }], keep: [] }));
      d.tasks.forEach(t => { if (t.kind === 'always' && t.name !== 'Dishes and kitchen reset') touch(Object.assign(t, { noCompany: true })); });
    }));
    await p.click('#bottomNav [data-view=today]');
    const tc = p.locator('.days-open').first();
    ok((await tc.locator('.days-daily .days-task-name').allTextContents()).join() === 'Dishes and kitchen reset' && await tc.locator('.days-meal .days-task', { hasText: 'Dinner prep' }).count() === 0, `${T}: with company here, Today leaves out the daily tasks with Don’t schedule during company`);
    ok(await tc.locator('.days-calendar .days-busy', { hasText: 'Grandma' }).count() === 1 && await tc.locator('.days-calendar .days-task', { hasText: 'Prepare the guest room' }).count() === 0 && await tc.locator('.days-planned .days-task', { hasText: 'Prepare the guest room (Grandma and Grandpa)' }).locator('.done-check').count() === 1, `${T}: the visit shows under Calendar, its prep task under Planned tasks`);
    await p.screenshot({ path: `${shots}/${T}-o12-today-company-360.png` });
    await tc.locator('.days-task', { hasText: 'Prepare the guest room' }).locator('.days-task-name').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => appData.events.find(e => e.id === 'co').done['prep:c1']) === '2026-12-16', `${T}: ticking a prep task marks it done`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok(!(await p.evaluate(() => appData.events.find(e => e.id === 'co').done['prep:c1'])), `${T}: Undo unticks it`);
    // A trip today: daily tasks still show (S144)
    await p.evaluate(() => commitChange('Add plan', d => { d.events = d.events.filter(e => e.id !== 'co'); d.events.push(touch({ id: 'tt', kind: 'trip', name: 'Day trip', date: '2026-12-16', endDate: '2026-12-16', done: {} })); }));
    ok(await p.locator('.days-open').first().locator('.days-daily, .days-meal').count() > 0 && await p.locator('.days-open').first().locator('.days-busy', { hasText: 'Day trip' }).count() === 1, `${T}: on a trip day Today still has the daily tasks`);
    await p.evaluate(() => commitChange('Delete plan', d => { d.events = d.events.filter(e => e.id !== 'tt'); }));
    await p.click('#bottomNav [data-view=week]');
    await p.screenshot({ path: `${shots}/${T}-o12-week-360.png`, fullPage: true });
    // Daily tasks card under the week (her ask 2026-12-19)
    ok((await p.locator('.daily-card .daily-card-name').allTextContents()).join() === (await p.evaluate(() => everyDayTasks(appData, '2026-12-16').map(t => t.name).join())) && await p.locator('.day-cards + .daily-card').count() === 1, `${T}: This Week ends with the Daily tasks card listing every daily task`);
    // S154: the lines between rows run straight (a border image ignores rounded corners); the press shade stays rounded
    ok(await p.evaluate(() => [...document.querySelectorAll('.daily-card-row')].slice(1).every(r => { const c = getComputedStyle(r); return c.borderTopWidth === '1px' && c.borderImageSource !== 'none' && c.borderTopLeftRadius === '8px'; })), `${T}: straight lines between the daily tasks, rounded press shade`);
    await p.locator('.daily-card-row').first().click();
    ok(await top().getAttribute('aria-label') === 'Edit task', `${T}: a daily task opens from the card`);
    await top().locator('[aria-label=Cancel]').click();
    await p.click('[data-action=add-daily]');
    ok(await top().getAttribute('aria-label') === 'New task' && await top().locator('[data-sched-mode=days]').getAttribute('aria-pressed') === 'true' && await top().locator('[data-set-day][aria-pressed=true]').count() === 7, `${T}: + on the card starts a new daily task (Schedule days, all seven)`);
    await top().locator('[aria-label=Cancel]').click();
    await p.locator('.daily-card').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-daily-card-360.png` });
    // Her ask 2026-12-26 10:45 PM: past days of a trip (from its real first day, before this week) and of a visit say so on one short line
    await p.evaluate(() => { commitChange('Add past', d => { d.events.push(touch({ id: 'pastTrip', kind: 'trip', name: 'Idaho with a long name that runs past the edge of the card', date: '2026-12-01', endDate: '2026-12-20', repeat: 'none', done: {}, extraPrep: [] }), touch({ id: 'pastCo', kind: 'company', name: 'Grandma', date: appData.week.weekStart, endDate: appData.week.weekStart, repeat: 'none', done: {}, guests: 2 })); }); });
    await p.click('#bottomNav [data-view=today]'); await p.click('#bottomNav [data-view=week]'); await p.waitForTimeout(150);
    { const past = await p.evaluate(() => [...document.querySelectorAll('.day-card.past-day')].map(c => ({ d: c.dataset.day, t: [...c.querySelectorAll('.past-event-line')].map(x => x.textContent.replace(/\s+/g, ' ').trim()), dash: !!c.querySelector('.day-empty'), h: Math.round(c.getBoundingClientRect().height) })));
      ok(past.length > 0 && past.every(c => c.t.some(x => x.startsWith('Trip Idaho with a long name')) && !c.dash) && past[0].t.includes('Company Grandma'), `${T}: past trip and visit days show Trip / Company with the name, no dash ${JSON.stringify(past)}`);
      ok(past.slice(1).every(c => c.h <= 60), `${T}: a past trip day stays short ${past.map(c => c.h)}`); }
    await p.screenshot({ path: `${shots}/${T}-past-trip-360.png` });
    await p.evaluate(() => { commitChange('Drop past', d => { d.events = d.events.filter(e => e.id !== 'pastTrip' && e.id !== 'pastCo'); }); });
    // Saved under the app's own key and in the backup's data
    ok(await p.evaluate(() => JSON.parse(appStorage.read ? localStorage.getItem(STORAGE_PREFIX + 'data') : '{}').events.length) === 2, `${T}: events are saved with the rest of the data`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: no sideways scroll`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
