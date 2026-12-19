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
    // Saved under the app's own key and in the backup's data
    ok(await p.evaluate(() => JSON.parse(appStorage.read ? localStorage.getItem(STORAGE_PREFIX + 'data') : '{}').events.length) === 2, `${T}: events are saved with the rest of the data`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: no sideways scroll`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
