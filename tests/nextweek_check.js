/* Logic checks for S129: This week / Next week on the This Week page (preview only, nothing saved by looking, taps, dates,
   trips, print, leaving the page). Both app files, fixed clock. Run from the repo root: node tests/nextweek_check.js */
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
  {
    // Reschedule from Next week, straight on the data: every kind of task to this week, next week and later, then what the real weeks hold.
    const p = await (await browser.newContext({ serviceWorkers: 'block' })).newPage(); await p.goto(`${base}/index.html`);
    const bad = await p.evaluate(() => {
      const T0 = '2026-12-16', out = [], D = (w, e) => addDays(w.weekStart, e.day);
      const lines = (w, id) => (w?.entries || []).filter(e => e.taskId === id && !e.skipped).map(e => D(w, e)).sort();
      const kinds = {
        pinned: { kind: 'pinned', days: [2], pinnedDay: 2 }, monday: { kind: 'pinned', days: [0, 3], pinnedDay: 0 },
        weekly: { kind: 'turn', every: 1, unit: 'week', lastDone: '2026-12-10' }, monthly: { kind: 'turn', every: 1, unit: 'month', lastDone: '2026-11-30' },
        must: { kind: 'turn', every: 1, unit: 'week', lastDone: '2026-12-10', mustDo: true },
        dated: { kind: 'interval', every: 2, unit: 'week', startDate: '2026-12-23' }, once: { repeats: false, dueDate: '2026-12-23' }
      };
      const fresh = (name, link) => { const d = { ...emptyData(), settings: { setupDone: true } }; d.tasks = [makeTask({ id: 'x', name, minutes: 10, ...kinds[name] })]; if (link) d.tasks.push(makeTask({ id: 'y', name: 'after', minutes: 5, every: 1, unit: 'week', link: { taskId: 'x', roughly: false, days: 1, before: false } })); d.week = makeWeekPlan(d, T0); return d; };
      for (const name of Object.keys(kinds)) for (const to of ['2026-12-19', '2026-12-25', '2026-12-31', '2027-01-08']) {
        const d = fresh(name), first = lines(d.week, 'x'), pv = previewNextWeek(d, T0), all = lines(pv, 'x'), shown = all[all.length - 1], tag = `${name} to ${to}`;
        if (!shown) { out.push(`${tag}: not in the preview`); continue; }
        reschedulePreview(d, 'x', null, shown, to, T0);
        const now = lines(previewNextWeek(d, T0), 'x'), rest = all.filter(x => x !== shown), want = [...rest, ...(to >= '2026-12-21' && to <= '2026-12-27' ? [to] : [])].sort();
        if (now.join() !== want.join()) out.push(`${tag}: preview ${now} not ${want}`);
        const mine = [...first, ...(to === '2026-12-19' ? [to] : [])].sort();
        if (lines(d.week, 'x').join() !== mine.join()) out.push(`${tag}: this week ${lines(d.week, 'x')} not ${mine}`);
        if (to !== '2026-12-19') { const c = clone(d); c.week = replanWeek(c, c.week, T0); if (lines(c.week, 'x').join() !== first.join()) out.push(`${tag}: re-plan this week ${lines(c.week, 'x')} not ${first}`); if (lines(previewNextWeek(c, T0), 'x').join() !== want.join()) out.push(`${tag}: preview after re-plan`); }
        // Finish this week, start the next, plan it again: still where she put it, once.
        for (const e of d.week.entries.filter(e => !e.done && !e.skipped)) { const on = D(d.week, e); e.doneLogId = markDone(d, e.taskId, e.partId, false, on, e.late, e.forDate); e.done = true; e.doneDate = on; }
        ensureWeek(d, '2026-12-21'); if (lines(d.week, 'x').join() !== want.join()) out.push(`${tag}: real week ${lines(d.week, 'x')} not ${want}`);
        d.week = replanWeek(d, d.week, '2026-12-21'); if (lines(d.week, 'x').join() !== want.join()) out.push(`${tag}: re-planned week ${lines(d.week, 'x')} not ${want}`);
        if (to > '2026-12-27') {
          for (const e of d.week.entries.filter(e => !e.done && !e.skipped)) { const on = D(d.week, e); e.doneLogId = markDone(d, e.taskId, e.partId, false, on, e.late, e.forDate); e.done = true; }
          ensureWeek(d, '2026-12-28'); if (to > '2027-01-03') ensureWeek(d, '2027-01-04');
          if (lines(d.week, 'x').filter(x => x === to).length !== 1) out.push(`${tag}: later week ${lines(d.week, 'x')} lacks ${to}`);
        }
      }
      // Not done on the day it was moved to: a Set days turn waits on Monday, once; its own day stays empty.
      let d = fresh('pinned'); reschedulePreview(d, 'x', null, '2026-12-23', '2026-12-19', T0); d.week.entries.filter(e => !e.forDate).forEach(e => { e.done = true; }); ensureWeek(d, '2026-12-21');
      if (lines(d.week, 'x').join() !== '2026-12-21') out.push(`undone moved turn: ${lines(d.week, 'x')}`);
      // Moved twice, then back to its own day.
      d = fresh('pinned'); reschedulePreview(d, 'x', null, '2026-12-23', '2026-12-25', T0); reschedulePreview(d, 'x', null, '2026-12-25', '2026-12-22', T0);
      if (lines(previewNextWeek(d, T0), 'x').join() !== '2026-12-22' || d.week.entries.filter(e => e.moveTo).length !== 1) out.push('moved twice');
      reschedulePreview(d, 'x', null, '2026-12-22', '2026-12-23', T0); if (lines(previewNextWeek(d, T0), 'x').join() !== '2026-12-23') out.push('moved back');
      // A strictly linked task goes along; moving it alone leaves the main one.
      d = fresh('pinned', true); let w = previewNextWeek(d, T0); if (lines(w, 'y').join() !== '2026-12-24') out.push('link setup ' + lines(w, 'y'));
      reschedulePreview(d, 'x', null, '2026-12-23', '2026-12-25', T0); w = previewNextWeek(d, T0); if (lines(w, 'x').join() !== '2026-12-25' || lines(w, 'y').join() !== '2026-12-26') out.push(`linked: ${lines(w, 'x')} ${lines(w, 'y')}`);
      d = fresh('pinned', true); reschedulePreview(d, 'y', null, '2026-12-24', '2026-12-26', T0); w = previewNextWeek(d, T0); if (lines(w, 'x').join() !== '2026-12-23' || lines(w, 'y').join() !== '2026-12-26') out.push(`linked alone: ${lines(w, 'x')} ${lines(w, 'y')}`);
      // Plan ahead's calendar shows an Exact date task on its new day only.
      d = fresh('dated'); reschedulePreview(d, 'x', null, '2026-12-23', '2026-12-25', T0); const c = taskDatesBetween(d, d.tasks[0], '2026-12-21', '2027-01-10'); if (c.join() !== '2026-12-25,2027-01-06') out.push(`calendar ${c}`);
      // One step of a task moves alone.
      d = { ...emptyData(), settings: { setupDone: true } }; d.tasks = [makeTask({ id: 'x', name: 'Mop', kind: 'pinned', days: [2], pinnedDay: 2, parts: [{ id: 'a', name: 'Hall', minutes: 5, lastDone: null }, { id: 'b', name: 'Bath', minutes: 5, lastDone: null }] })]; d.week = makeWeekPlan(d, T0);
      reschedulePreview(d, 'x', 'a', '2026-12-23', '2026-12-26', T0); w = previewNextWeek(d, T0); const at = id => w.entries.filter(e => e.partId === id && !e.skipped).map(e => e.day).join(); if (at('a') !== '5' || at('b') !== '2') out.push(`steps ${at('a')} ${at('b')}`);
      return out;
    });
    ok(!bad.length, `Reschedule from Next week: 7 kinds of task to 4 dates, through re-plans and new weeks, links, steps, calendar${bad.map(x => '\n   ' + x).join('')}`);
    // S141: weekday pills on Tasks, seven days from today, the days in next week from the preview.
    await p.clock.setFixedTime(new Date('2026-12-17T10:00:00'));   // Thursday
    const pills = await p.evaluate(() => {
      const out = {}, text = id => { const d = document.createElement('div'); d.innerHTML = dayPills(findTask(id)); return [...d.querySelectorAll('.task-day-pill')].map(x => x.textContent).join(); };
      const pin = (id, ...days) => makeTask({ id, name: id, kind: 'pinned', days, pinnedDay: days[0] });
      appData = { ...emptyData(), settings: { setupDone: true }, tasks: [pin('sun', 6), pin('wed', 2), pin('thu', 3), pin('all', 0, 1, 2, 3, 4, 5, 6), makeTask({ id: 'daily', name: 'daily', kind: 'always' }), makeTask({ id: 'far', name: 'far', repeats: false, dueDate: '2026-12-24' }), makeTask({ id: 'near', name: 'near', repeats: false, dueDate: '2026-12-23' })] };
      appData.week = makeWeekPlan(appData, '2026-12-17'); const was = JSON.stringify(appData);
      for (const t of appData.tasks) out[t.id] = text(t.id);
      out.saved = was === JSON.stringify(appData); return out;
    });
    ok(pills.sun === 'Sun' && pills.wed === 'Wed' && pills.thu === 'Today' && pills.all === 'Today,Fri,Sat,Sun,Mon,Tue,Wed' && pills.daily === '' && pills.near === 'Wed' && pills.far === 'Dec 24' && pills.saved, `pills cover today and six days, next week's from the preview, a later date as a date (${JSON.stringify(pills)})`);
    const moved = await p.evaluate(async () => { const text = id => { const d = document.createElement('div'); d.innerHTML = dayPills(findTask(id)); return d.textContent.trim(); };
      const e = appData.week.entries.find(x => x.taskId === 'thu'); e.done = true; findTask('thu').lastDone = '2026-12-17'; await null; await null; const done = text('thu'); reschedulePreview(appData, 'wed', null, '2026-12-23', '2026-12-21', '2026-12-17'); await null; return [done, text('wed')]; });
    ok(moved[0] === '' && moved[1] === 'Mon', `a done one loses its pill, a moved one shows its new day (${moved})`);
    await p.clock.setFixedTime(new Date('2026-12-18T10:00:00'));
    ok(await p.evaluate(() => { const d = document.createElement('div'); d.innerHTML = dayPills(findTask('thu')); return d.textContent.trim(); }) === 'Thu', "once Thursday is over its pill is next Thursday's");
    await p.context().close();
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, serviceWorkers: 'block' }), p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));   // a Wednesday
    await p.goto(`${base}/${page}`);
    await p.click('#bottomNav [data-view=week]');
    ok(await p.locator('.week-selector').count() === 0, `${T}: no week choice before there are tasks`);
    await p.click('#bottomNav [data-view=today]'); await p.click('[data-action=starter]');
    await p.evaluate(() => commitChange('Set up', d => {
      d.tasks.push(makeTask({ id: 'bins', name: 'Take the recycling and the garden bins out to the curb', kind: 'pinned', days: [2], pinnedDay: 2, minutes: 10 }),
        makeTask({ id: 'parcel', name: 'Mail the parcel', repeats: false, dueDate: '2026-12-24', minutes: 15 }));
      d.events.push({ id: 'trip1', kind: 'trip', name: 'Boise', date: '2026-12-26', endDate: '2026-12-27', prep: [], changedAt: 1 });
    }));
    await p.click('#bottomNav [data-view=week]');
    const pick = name => p.locator('.week-selector label', { hasText: name }).click(), title = () => p.textContent('.view-page-title');
    const saved = () => p.evaluate(() => JSON.stringify(appData)), start = await saved(), undo = await p.evaluate(() => undoStack.length);
    await p.screenshot({ path: `${shots}/${T}-s129-this.png` });
    await pick('Next week');
    ok(await title() === 'Next Week’s Tasks' && await p.isChecked('.week-selector input[value="1"]'), `${T}: Next week shows its own title and stays picked`);
    const cards = await p.locator('.day-cards .plan-date').evaluateAll(l => l.map(x => x.textContent.trim().replace(/\s+/g, '')));
    ok(cards.join() === 'MON21,TUE22,WED23,THU24,FRI25,SAT26,SUN27', `${T}: seven days with next week's dates (${cards})`);
    const same = await p.evaluate(() => { const w = previewNextWeek(appData, todayString()), want = [0, 1, 2, 3, 4, 5, 6].map(d => w.entries.filter(e => e.day === d && !e.skipped).map(e => entryName(appData, e)).join('|')).join('/');
      const got = [...document.querySelectorAll('.day-card')].map(c => [...c.querySelectorAll('.plan-task:not(.plan-event) .plan-task-title')].map(x => x.textContent.trim()).join('|')).join('/'); return [want === got, got]; });
    ok(same[0] && same[1].length > 10, `${T}: the cards show exactly the preview plan`);
    const card = n => p.locator('.day-card').nth(n);
    ok((await card(2).textContent()).includes('recycling') && (await card(3).textContent()).includes('Mail the parcel'), `${T}: a Set days task and a dated one-time task are on their days`);
    ok((await card(5).textContent()).includes('Boise') && (await card(6).textContent()).includes('Boise'), `${T}: a trip shows on its days`);
    ok((await p.textContent('.week-planned')).startsWith('Preview: ') && await p.isVisible('[data-next-tip]'), `${T}: it says it is a preview (${await p.textContent('.week-planned')})`);
    ok(await p.locator('[data-action=replan],[data-action=nudge],.today-card,.past-day').count() === 0, `${T}: no Re-plan or Busy week on a preview`);
    ok(await saved() === start && await p.evaluate(() => undoStack.length) === undo, `${T}: looking changes nothing and adds no Undo step`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: nothing pokes past the edge at 360px`);
    await p.screenshot({ path: `${shots}/${T}-s129-next.png`, fullPage: true });
    // Edit from next week
    await card(2).locator('.plan-task-name', { hasText: 'recycling' }).click();
    const acts = await card(2).locator('.task-action').allTextContents();
    ok(acts.map(x => x.trim()).join() === 'Edit task,Reschedule', `${T}: a tap shows Reschedule and Edit task (${acts})`);
    await card(2).scrollIntoViewIfNeeded(); await p.mouse.wheel(0, 250); await p.waitForTimeout(100);
    await p.screenshot({ path: `${shots}/${T}-s138-menu.png` });
    await card(2).locator('[data-action=edit-entry]').click();
    ok(await p.locator('.form-dialog').count() === 1 && await p.locator('.form-dialog input').first().inputValue() === 'Take the recycling and the garden bins out to the curb', `${T}: Edit task opens it`);
    await p.goBack(); await p.waitForTimeout(80);
    ok(await p.locator('.form-dialog').count() === 0 && await title() === 'Next Week’s Tasks', `${T}: Back closes it and stays on Next week`);
    // Reschedule from next week
    const weekWas = await p.evaluate(() => JSON.stringify(appData.week.entries)), shows = n => card(n).textContent();
    await card(2).locator('[data-action=move]').click();
    const opts = await p.locator('.form-dialog .choice-option').allTextContents();
    ok(opts.length === 9 && opts[7].includes('Wednesday, Dec 23') && await p.locator('.form-dialog .choice-option input:checked').count() === 1, `${T}: the day list has the coming days, its own day and Pick a date (${opts.map(x => x.trim())}; ${await p.locator('.form-dialog .choice-option input:checked').count()})`);
    await p.screenshot({ path: `${shots}/${T}-s138-days.png` });
    await p.locator('.form-dialog .choice-option', { hasText: 'Monday' }).click(); if (await p.locator('.form-dialog [aria-label=Save]').count()) await p.click('.form-dialog [aria-label=Save]'); await p.waitForTimeout(100);
    ok((await shows(0)).includes('recycling') && !(await shows(2)).includes('recycling') && await title() === 'Next Week’s Tasks', `${T}: moved to Monday the 21st, gone from Wednesday, still on Next week`);
    ok((await p.textContent('body')).includes('curb: Monday, Dec 21'), `${T}: a message says where it went (${await p.evaluate(() => [...document.querySelectorAll('[class*=toast]')].map(x => x.textContent).join('|'))})`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok((await shows(2)).includes('recycling') && await p.evaluate(() => JSON.stringify(appData.week.entries)) === weekWas, `${T}: one Undo puts it back`);
    // A date in next week
    const week = await p.evaluate(() => JSON.stringify(appData.week));
    await card(2).locator('.plan-date').click();
    ok(await p.locator('[data-day-repeat=date]').textContent() === 'Next week only', `${T}: a date offers Next week only`);
    await p.click('.form-dialog input[value=off], .form-dialog .choice-option:last-child input'); await p.click('[data-day-repeat=date]'); await p.click('[data-dialog-act=save]'); await p.waitForTimeout(80);
    ok(await card(2).locator('.day-kind-line').count() === 1 && await p.evaluate(() => !!appData.settings.dayKinds.dates['2026-12-23']), `${T}: marking the 23rd shows on its card`);
    ok(await p.evaluate(() => JSON.stringify(appData.week)) === week, `${T}: this week's plan stays as it was`);
    ok(await title() === 'Next Week’s Tasks', `${T}: still on Next week after a change`);
    await p.click('#undo'); await p.waitForTimeout(50);
    ok(await card(2).locator('.day-kind-line').count() === 0, `${T}: Undo takes it back`);
    await card(1).locator('.plan-date').click(); await p.click('.form-dialog .choice-option:last-child input'); await p.click('[data-dialog-act=save]'); await p.waitForTimeout(80);
    ok(await p.evaluate(() => !!appData.settings.dayKinds.weekly[1]) && await card(1).locator('.day-kind-line').count() === 1, `${T}: Every Tuesday works from next week too`);
    await p.click('#undo');
    // Print
    await p.click('[data-action=print-week]');
    ok(await p.isChecked('input[name=printWeek][value="1"]'), `${T}: Print starts on Next week`);
    await p.goBack(); await p.waitForTimeout(80);
    // Tip, and leaving the page
    await p.click('[data-next-tip] .tip-x'); await pick('This week');
    ok(await title() === 'This Week’s Tasks' && await p.locator('[data-action=replan]').count() === 1 && await p.isVisible('[data-day-tip]'), `${T}: This week is back as before, its own tip still there`);
    await pick('Next week');
    ok(!await p.isVisible('[data-next-tip]') && (await p.textContent('.week-planned')).startsWith('Preview'), `${T}: a closed tip stays closed, the word Preview stays`);
    await p.click('#bottomNav [data-view=today]'); await p.click('#bottomNav [data-view=week]');
    ok(await title() === 'This Week’s Tasks', `${T}: the page opens on this week again`);
    await pick('Next week'); await p.click('#bottomNav [data-view=week]');
    ok(await title() === 'This Week’s Tasks', `${T}: tapping This Week below goes back to this week`);
    await pick('Next week'); await p.click('#bottomNav [data-view=today]'); await p.goBack(); await p.waitForTimeout(80);
    ok(await title() === 'This Week’s Tasks', `${T}: Back to the page shows this week`);
    // The preview becomes the plan when the week starts
    await p.evaluate(() => { const w = previewNextWeek(appData, todayString()); window.name = w.weekStart; });
    await pick('Next week'); await p.clock.setFixedTime(new Date('2026-12-21T09:00:00')); await p.evaluate(() => renderView());
    ok(await p.evaluate(() => appData.week.weekStart) === '2026-12-21' && (await p.locator('.plan-date span').first().textContent()) === '28', `${T}: after the week turns, Next week moves on to the 28th`);
    await p.evaluate(() => commitChange('Large', d => { d.settings.textSize = 'xlarge'; }));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: fits at the largest text size`);
    ok(!errors.length, `${T}: no script errors ${errors.join('; ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'All next week checks passed'); process.exit(failures ? 1 : 0);
})();
