/* Logic checks for the 2026-12-23 planning extras: Coming up on Today, Spread these out, How often suggestions and
   Who does it. Plain functions first, then both pages at 360px. Run from the repo root: node tests/planextras_check.js */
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
const LONG = 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one';
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  { // ---------- plain functions
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/index.html`);
    const r = await p.evaluate(() => {
      const out = {}, T = (name, f = {}) => makeTask({ name, minutes: 20, lastDone: '2026-12-01', ...f });
      const mk = (tasks, extra = {}) => ({ ...emptyData(), tasks, ...extra });
      const log = (t, dates) => dates.map((date, i) => ({ id: newId(), taskId: t.id, partId: null, date, minutes: 10, everyDay: false, changedAt: i + 1 }));
      const back = gaps => { let d = '2026-12-15'; const o = [d]; for (const g of [...gaps].reverse()) o.unshift(d = addDays(d, -g)); return o; };
      const sug = (f, gaps, today = '2026-12-16', since = undefined) => { const t = T('Mop', { every: 2, unit: 'week', ...f, ...(since ? { rhythmSince: since } : {}) }), d = mk([t]); d.doneLog = log(t, back(gaps)); const s = rhythmSuggestion(d, today); return s ? rhythmText(s.next) : '-'; };
      out.sug = { late: sug({}, [21, 22, 20]), few: sug({}, [21, 22]), onTime: sug({}, [14, 15, 13, 16]), trip: sug({}, [14, 40, 14, 15]), soon: sug({ every: 1, unit: 'month' }, [14, 13, 15]), mixed: sug({}, [7, 30, 21, 9, 28]), old: sug({}, [21, 22, 20], '2027-03-16'),
        months: sug({ months: [4, 5] }, [21, 22, 20]), set: sug({ kind: 'pinned', days: [1] }, [21, 22, 20]), paused: sug({ paused: true }, [21, 22, 20]), once: sug({ repeats: false }, [21, 22, 20]), since: sug({}, [21, 22, 20], '2026-12-16', '2026-12-10'), monthly: sug({}, [31, 30, 29]), ten: sug({ every: 1, unit: 'week' }, [10, 11, 10]), sameDay: sug({}, [0, 0, 21, 0]) };
      out.neat = [2, 3, 5, 7, 10, 14, 21, 25, 30, 61, 183, 365, 730].map(d => rhythmText(neatRhythm(d))).join('|');
      // ---- who
      const sam = { id: 'sam', name: 'Sam', changedAt: 1 }, me = { id: 'me', name: 'Lee', me: true, changedAt: 1 };
      const mine = Array.from({ length: 8 }, (_, i) => T('Mine ' + i, { minutes: 30 })), his = Array.from({ length: 5 }, (_, i) => T('His ' + i, { minutes: 60, who: 'sam' }));
      const only = mk(mine, { people: [sam, me] }), both = mk([...his, ...mine], { people: [sam, me] });
      const a = makeWeekPlan(only, '2026-12-14'), b = makeWeekPlan(both, '2026-12-14');
      const cnt = (d, w, x) => w.entries.filter(e => entryName(d, e).startsWith(x)).length;
      out.who = { mineAlone: cnt(only, a, 'Mine'), mineWith: cnt(both, b, 'Mine'), his: cnt(both, b, 'His'), hisDays: new Set(b.entries.filter(e => entryName(both, e).startsWith('His')).map(e => e.day)).size, planned: plannedMinutes({ ...both, week: b }), plannedAlone: plannedMinutes({ ...only, week: a }) };
      out.pocket = pocketOptions({ ...both, week: b }, '2026-12-14', 60).flat().every(x => !both.tasks.find(t => t.id === x.taskId).who);
      const pinned = Array.from({ length: 5 }, (_, i) => T('P' + i, { minutes: 60, kind: 'pinned', days: [i] })), over = mk([...pinned, his[0]], { people: [sam] });
      out.over = cnt(over, makeWeekPlan(over, '2026-12-14'), 'His');
      const hist = mk([T('x')], { people: [sam] }); hist.doneLog = [7, 14, 21, 28].map(k => ({ id: 'l' + k, taskId: 'q', date: addDays('2026-12-14', -k), minutes: 300, everyDay: false, who: 'sam', changedAt: 1 }));
      out.budget = learnedBudget(hist, '2026-12-14');
      out.meIsHer = [taskHelper(both, { who: 'me' }), taskHelper(both, { who: 'gone' }), taskHelper(both, {})].every(x => x === null) && taskHelper(both, { who: 'sam' }).name === 'Sam';
      const d5 = mk([T('a', { who: 'sam' })], { people: [sam] }); markDone(d5, d5.tasks[0].id, null, false, '2026-12-16'); out.logWho = d5.doneLog[0].who;
      const missed = (d, today) => spreadChoices(d, today).filter(e => e.carried).map(e => e.id), spreadMissed = (d, today) => spreadToday(d, today, missed(d, today));
      // ---- spread: Wed 16; missed set-day / one-time tasks
      const pile = (n, today, more = [], o = {}) => { const ts = Array.from({ length: n }, (_, i) => T('Missed ' + i, { kind: 'pinned', days: [0], minutes: 20 + i })); const d = mk([...ts, ...more], o); const ws = weekStartOf(today);
        d.week = { id: 'w', weekStart: ws, startDay: 0, budget: 120, nudge: null, changedAt: 1, entries: [...ts.map(t => newEntry({ taskId: t.id, day: daysBetween(ws, today) - 1 })), ...more.map(t => newEntry({ taskId: t.id, day: daysBetween(ws, today) }))] }; rollForward(d, d.week, today); return d; };
      const d1 = pile(5, '2026-12-16', [T('Today own', { minutes: 15 })]);
      out.can = canSpread(d1, '2026-12-16'); out.moved = spreadMissed(d1, '2026-12-16');
      out.days = d1.week.entries.map(e => e.day).sort().join(''); out.own = d1.week.entries.find(e => entryName(d1, e) === 'Today own').day; out.again = canSpread(d1, '2026-12-16');
      out.two = canSpread(pile(2, '2026-12-16'), '2026-12-16'); out.oneMissed = canSpread(pile(1, '2026-12-16', [T('q'), T('r'), T('s')]), '2026-12-16');
      const trip = { id: 'tr', kind: 'trip', name: 'Lake', date: '2026-12-17', endDate: '2026-12-18', repeat: 'none', changedAt: 1 };
      const d2 = pile(5, '2026-12-16', [], { events: [trip] }); d2.tasks.forEach(t => { t.noTrips = true; }); spreadMissed(d2, '2026-12-16'); out.trip = [...new Set(d2.week.entries.map(e => e.day))].sort().join('');
      const d3 = pile(4, '2026-12-16', [], { settings: { dayKinds: { dates: { '2026-12-17': 'off' } } } }); spreadMissed(d3, '2026-12-16'); out.off = d3.week.entries.some(e => e.day === 3);
      // Sunday: the other days are in next week
      const d4 = pile(5, '2026-12-20'); out.sunMoved = spreadMissed(d4, '2026-12-20'); const away = d4.week.entries.filter(e => e.moveTo); out.sunSet = away.length > 0 && away.every(e => e.skipped && e.moveTo > '2026-12-20' && e.moveTo <= '2026-12-23');
      out.preview = away.every(e => previewNextWeek(d4, '2026-12-20').entries.some(x => x.taskId === e.taskId && x.day === daysBetween('2026-12-21', e.moveTo)));
      const gone = away[0].taskId; markDone(d4, gone, null, false, '2026-12-20'); const kept = away.slice(1).map(e => [e.taskId, daysBetween('2026-12-21', e.moveTo)]);
      ensureWeek(d4, '2026-12-21'); out.landed = kept.every(([id, day]) => d4.week.entries.some(e => e.taskId === id && e.day === day && !e.skipped && !e.moveTo));
      const c = d4.week.entries.map(e => `${e.taskId}:${e.day}`); out.noTwins = new Set(c).size === c.length;
      const d6 = pile(5, '2026-12-20'); spreadMissed(d6, '2026-12-20'); const w6 = d6.week.entries.filter(e => e.moveTo).map(e => e.taskId); ensureWeek(d6, '2026-12-25'); out.late = w6.every(id => d6.week.entries.some(e => e.taskId === id && !e.skipped && e.day === 4));
      const d7 = pile(5, '2026-12-19', [], { settings: {} }); spreadMissed(d7, '2026-12-19'); const w7 = d7.week.entries.filter(e => e.moveTo).length; d7.settings.weekStartDay = 5; changeWeekStart(d7, '2026-12-19'); out.weekStart = `${w7 > 0}:${d7.week.entries.filter(e => e.moveTo).length}:${new Set(d7.week.entries.filter(e => !e.skipped && !e.done).map(e => e.taskId)).size}`;
      const linkMain = T('Main', { kind: 'pinned', days: [0], minutes: 60 }), follow = T('Follow', { link: { taskId: linkMain.id, roughly: false, days: 0, before: false } }); const d8 = pile(3, '2026-12-16', [linkMain, follow]); const em = d8.week.entries.find(e => e.taskId === linkMain.id), ef = d8.week.entries.find(e => e.taskId === follow.id); em.carried = true; ef.carried = true; ef.linkedTo = em.id; spreadMissed(d8, '2026-12-16'); out.link = em.day === ef.day && em.day > 2;
      // Only what she picks moves (S168); the rest stays as it was, and it isn't offered again that day, but is the next.
      const d9 = pile(5, '2026-12-16', [T('Today own', { minutes: 15 })]), n9 = n => d9.week.entries.find(e => entryName(d9, e) === n), rest = () => JSON.stringify(['Missed 0', 'Missed 2', 'Missed 3', 'Missed 4'].map(n9)), before9 = rest();
      out.pick = [spreadToday(d9, '2026-12-16', [n9('Missed 1').id, n9('Today own').id]), n9('Missed 1').day > 2, n9('Today own').day > 2, n9('Missed 1').day !== n9('Today own').day, rest() === before9, !canSpread(d9, '2026-12-16'), spreadToday(d9, '2026-12-16', []) === 0].join();
      ensureWeek(d9, '2026-12-17'); out.next = canSpread(d9, '2026-12-17');
      const mv = [n9('Missed 1').day, n9('Today own').day]; d9.week = replanWeek(d9, d9.week, '2026-12-17'); out.replan = mv.join() === [n9('Missed 1').day, n9('Today own').day].join();
      // A day she sets herself holds, the others are placed around it; any later date works (S169).
      const d13 = pile(4, '2026-12-16'), i13 = spreadChoices(d13, '2026-12-16').map(e => e.id), c13 = { [i13[0]]: '2026-12-17', [i13[1]]: '2027-01-06' }, p13 = Object.fromEntries(spreadPlan(d13, '2026-12-16', i13, c13).map(x => [x.id, x.date]));
      out.chosen = [p13[i13[0]] === '2026-12-17', p13[i13[1]] === '2027-01-06', p13[i13[2]] > '2026-12-17', p13[i13[3]] > '2026-12-17', p13[i13[2]] !== p13[i13[3]], spreadToday(d13, '2026-12-16', i13, c13) === 4, d13.week.entries.find(e => e.id === i13[0]).day === 3, d13.week.entries.find(e => e.id === i13[1]).moveTo === '2027-01-06'].join();
      // Nowhere to go: a trip over all three days the tasks stay off.
      const d10 = pile(4, '2026-12-16', [], { events: [{ ...trip, endDate: '2026-12-20' }] }); d10.tasks.forEach(t => { t.noTrips = true; }); const j10 = JSON.stringify(d10); out.none = !canSpread(d10, '2026-12-16') && spreadMissed(d10, '2026-12-16') === 0 && JSON.stringify(d10) === j10;
      // Set day task moved from its own day to a later one still comes back on its next day.
      const d11 = pile(4, '2026-12-16', [T('Wed', { kind: 'pinned', days: [2] })]); spreadToday(d11, '2026-12-16', d11.week.entries.filter(e => entryName(d11, e) === 'Wed').map(e => e.id)); const w11 = d11.tasks.find(t => t.name === 'Wed'); markDone(d11, w11.id, null, false, '2026-12-17'); ensureWeek(d11, '2026-12-21'); out.turn = d11.week.entries.some(e => e.taskId === w11.id && e.day === 2 && !e.skipped);
      // One-time tasks, also into next week.
      const d12 = pile(3, '2026-12-19', [T('Once', { repeats: false, lastDone: null })]); const o12 = d12.tasks.find(t => t.name === 'Once'); d12.week.entries.find(e => e.taskId === o12.id).oneTime = true; spreadToday(d12, '2026-12-19', spreadChoices(d12, '2026-12-19').map(e => e.id)); ensureWeek(d12, '2026-12-20'); ensureWeek(d12, '2026-12-22'); out.once = d12.tasks.every(t => d12.week.entries.filter(e => e.taskId === t.id && !e.skipped && e.day === 1).length === 1);
      return out;
    });
    const s = r.sug;
    ok(s.late === 'Every 3 weeks' && s.soon === 'Every 2 weeks' && s.monthly === 'Every month' && s.ten === 'Every 10 days', `suggests what she really does (${s.late}, ${s.soon}, ${s.monthly}, ${s.ten})`);
    ok([s.few, s.onTime, s.trip, s.mixed, s.old, s.months, s.set, s.paused, s.once, s.since, s.sameDay].every(x => x === '-'), `says nothing with few times, on time, one long gap, no pattern, an old habit, months, set days, paused, one-time or just answered (${JSON.stringify(s)})`);
    ok(r.neat === 'Every 2 days|Every 3 days|Every 5 days|Every week|Every 10 days|Every 2 weeks|Every 3 weeks|Every 4 weeks|Every month|Every 2 months|Every 6 months|Every year|Every 2 years', `gaps read as plain rhythms (${r.neat})`);
    ok(r.who.his === 5 && r.who.mineWith === r.who.mineAlone && r.who.planned === r.who.plannedAlone && r.who.hisDays === 5, `someone else's tasks are planned, spread out, and take none of her time (${JSON.stringify(r.who)})`);
    ok(r.over === 1, 'a full week of hers still plans theirs'); ok(r.pocket, 'I have a few minutes never offers theirs'); ok(r.budget === 120 && r.logWho === 'sam', `their finished minutes don't teach the app her time (${r.budget})`);
    ok(r.meIsHer, "her own card, a deleted person and nobody all count as her");
    ok(r.pick === '2,true,true,true,true,true,true' && r.next && r.replan, `only the picked tasks move and stay moved, the rest stays on today (${r.pick}, ${r.next}, ${r.replan})`);
    ok(!r.chosen.includes('false'), `a day she sets holds and the rest go around it (${r.chosen})`);
    ok(r.none && r.turn && r.once, `nowhere to go changes nothing, a moved set-day task keeps its next turn, one-time tasks land (${r.none}, ${r.turn}, ${r.once})`);
    ok(r.can && r.moved === 5 && /^23+4+5+$/.test(r.days) && r.own === 2 && !r.again, `Spread moves the picked tasks over the next three days, once (${r.days}, ${r.moved} moved)`);
    ok(!r.two && !r.oneMissed, 'not offered for a short list or one missed task'); ok(r.trip === '5' && !r.off, `never onto a trip day the tasks stay off or a day off (${r.trip})`);
    ok(r.sunMoved > 0 && r.sunSet && r.preview && r.landed && r.noTwins, `at the week's end they land on their days next week, not twice, not when done meanwhile (${[r.sunMoved, r.sunSet, r.preview, r.landed, r.noTwins]})`);
    ok(r.late, 'opened days late, they wait on today'); ok(r.weekStart === 'true:0:5', `changing the week start keeps them (${r.weekStart})`); ok(r.link, 'a strictly linked task moves with its main task');
    await p.close();
  }
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`); await p.click('[data-action=starter]'); await p.waitForTimeout(80);
    const top = () => p.locator('.form-dialog').last(), box = sel => top().locator(sel);
    const save = async () => { await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(150); };
    const edit = name => p.evaluate(n => { openTaskDialog(appData.tasks.find(t => t.name === n)); }, name);
    const task = name => p.evaluate(n => appData.tasks.find(t => t.name === n), name);
    // ---- Coming up
    await p.click('[data-view=today]');
    const sq = p.locator('.coming-square'), shownDay = () => p.locator('.coming-day .days-name').allTextContents().then(x => x.join());
    ok(await p.locator('.coming-title').textContent() === 'Coming up' && await sq.count() === 6 && await p.locator('.days-card:visible').count() === 1 && await shownDay() === '', `${T}: Today is one card, then six day squares with none open`);
    await p.screenshot({ path: `${shots}/${T}-today-closed-360.png` });
    ok(await p.evaluate(() => [...document.querySelectorAll('.coming-square')].every(b => { const day = daysBetween(appData.week.weekStart, b.dataset.date), n = day <= 6 ? dayEntries(appData, day).length : null; return n === null || !!b.querySelector('.coming-dot') === n > 0; })), `${T}: a dot only on days with tasks`);
    const at = () => sq.first().evaluate(b => Math.round(b.getBoundingClientRect().top));
    await p.evaluate(() => commitChange('x', d => { d.events.push(touch({ id: newId(), kind: 'trip', name: 'Lake', date: '2026-12-19', endDate: '2026-12-20', repeat: 'none' })); for (let i = 0; i < 9; i++) { const t = makeTask({ name: 'Extra ' + i }); d.tasks.push(t); d.week.entries.push(newEntry({ taskId: t.id, day: 4 })); } }));
    ok((await sq.evaluateAll(l => l.map(b => +!!b.querySelector('svg')).join(''))) === '001100', `${T}: a calendar icon on trip days`);
    await sq.nth(1).click(); ok(await shownDay() === 'Friday, Dec 18' && await sq.nth(1).getAttribute('aria-expanded') === 'true' && await p.locator('.coming-square[aria-expanded=true]').count() === 1, `${T}: tapping a square swaps the open day`);
    ok(await p.evaluate(() => { const at = (sel, b) => { const m = b.querySelector(sel); return m && Math.round((m.getBoundingClientRect().left - b.getBoundingClientRect().left) * 10) / 10; }, all = document.querySelectorAll('.coming-square');
      all[4].querySelector('.coming-spot').innerHTML = ''; all[4].querySelector('.coming-spot-plan').innerHTML = icon('week');
      const spots = s => new Set([...all].map(b => at(s, b)).filter(x => x !== null)); return spots('.coming-dot').size === 1 && spots('.coming-marks svg').size === 1; }), `${T}: the dot and the calendar keep their own spots, alone or together`);
    await p.screenshot({ path: `${shots}/${T}-coming-grid-360.png` });
    await p.evaluate(() => scrollTo(0, 1e6)); const top0 = await at(); await sq.nth(2).evaluate(b => b.click()); await p.waitForTimeout(60); ok(await at() === top0, `${T}: the squares don't move when a shorter day opens (${top0}, ${await at()})`);
    // S131: the open day's heading bar has its square's colour, on every day
    const bars = await p.evaluate(() => [...document.querySelectorAll('.coming-square')].map(b => b.dataset.date).map(date => { if (comingDay !== date) openComingDay(date); const c = s => getComputedStyle(document.querySelector(s)).backgroundColor; return [c(`.coming-square[data-date="${date}"]`), c('.coming-day .days-head')]; }));
    ok(bars.length === 6 && bars.every(([a, b]) => a === b) && new Set(bars.map(x => x[1])).size === 6, `${T}: the open day's bar has its square's colour (${bars.map(x => x[1]).join(' ')})`);
    await sq.nth(5).click(); await sq.nth(2).click();
    await sq.nth(2).click(); ok(await shownDay() === '' && await p.locator('.coming-square[aria-expanded=true]').count() === 0, `${T}: tapping the open one closes it`);
    await p.click('#undo'); await sq.nth(0).click(); ok(await shownDay() === 'Tomorrow', `${T}: and opens again`);
    // The heading matches the page's title; the + stays in its corner, and scrolling down always gets the squares clear of it
    ok(await p.evaluate(() => { const [a, b] = [...document.querySelectorAll('.view-page-title')].map(x => ({ size: getComputedStyle(x).fontSize, weight: getComputedStyle(x).fontWeight, left: x.getBoundingClientRect().left })); return JSON.stringify(a) === JSON.stringify(b); }), `${T}: Coming up has the size and left edge of the Today heading`);
    const spots = new Set(), stuck = [];
    for (const height of [480, 560, 600, 640, 680, 720, 760, 900]) { await p.setViewportSize({ width: 360, height }); if (await shownDay()) await p.evaluate(() => openComingDay(comingDay));
      for (const y of [0, 40, 1e6]) { await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(30); spots.add(await p.locator('#quickAdd').evaluate(b => innerHeight - b.getBoundingClientRect().bottom)); }
      if (await p.evaluate(() => { const f = document.getElementById('quickAdd').getBoundingClientRect(); return document.querySelector('.coming-grid').getBoundingClientRect().bottom > f.top - 8; })) stuck.push(height); }
    ok(spots.size === 1 && !stuck.length, `${T}: the + never moves, and scrolled down it's clear of the squares with no day open (${[...spots]}; ${stuck})`);
    await p.setViewportSize({ width: 360, height: 760 }); await p.evaluate(() => scrollTo(0, 0));
    await sq.nth(1).click(); await sq.nth(0).click(); await p.click('.coming-day .days-task-hit >> nth=0'); await p.waitForTimeout(100);
    ok(await shownDay() === 'Tomorrow', `${T}: ticking something keeps its day open`);
    await p.screenshot({ path: `${shots}/${T}-today-open-360.png`, fullPage: true });
    await p.click('#undo'); await p.reload(); ok(await shownDay() === '' && await sq.count() === 6, `${T}: none open the next time the app opens`);
    // ---- Who does it
    await edit('Vacuum the main floor');
    ok((await box('[data-field=who]').innerText()).trim() === 'Me', `${T}: Who does it starts at Me`);
    await box('[data-field=who]').click(); await box('text=Add a person…').click(); await p.waitForTimeout(100);
    await box('[data-field=name]').fill('Bartholomew-Alexander'); await save();
    ok((await box('[data-field=who]').innerText()).trim() === 'Bartholomew-Alexander', `${T}: a new person can be added on the way and is picked`);
    await p.screenshot({ path: `${shots}/${T}-who-editor-360.png` });
    await save(); const pid = await p.evaluate(() => appData.people[0].id); ok((await task('Vacuum the main floor')).who === pid, `${T}: it saves by the person's id`);
    await p.evaluate(l => commitChange('x', d => { d.tasks.find(t => t.name === 'Vacuum the main floor').name = l; d.week = makeWeekPlan(d, '2026-12-16'); d.week.entries.find(e => entryName(d, e) === l).day = 2; }), LONG);
    await p.click('[data-view=today]');
    ok(await p.locator('.days-planned .who-note').first().textContent() === 'Bartholomew-Alexander', `${T}: Today shows the name after the task`); await p.screenshot({ path: `${shots}/${T}-who-today-360.png` });
    await p.click('[data-view=week]'); ok((await p.locator('.plan-task-group', { hasText: 'Bartholomew' }).count()) === 1, `${T}: This Week shows it by the minutes`); await p.screenshot({ path: `${shots}/${T}-who-week-360.png` });
    await p.click('[data-view=tasks]'); await p.click('[data-tab=all]'); await p.click('[data-action=tl-filter]');
    await box('[data-filter=who]', { hasText: 'x' }).last().click(); await box('[aria-label="Apply filter"]').click(); await p.waitForTimeout(80);
    ok(await p.locator('.tl-row').count() === 1 && (await p.locator('.tl-count').textContent()).includes('Bartholomew') && (await p.locator('.tl-meta').textContent()).startsWith('Bartholomew'), `${T}: All tasks filters by person`);
    await p.screenshot({ path: `${shots}/${T}-who-filter-360.png` }); await p.click('[data-action=tl-filter]');
    await p.locator('.tl-row', { hasText: 'Clean the oven' }).locator('.tl-check').check(); await p.click('[data-action=tl-batch-edit]'); await box('[data-field=who]').click(); await box('text=Bartholomew').click(); await p.waitForTimeout(120); await save();
    ok((await task('Clean the oven')).who === pid, `${T}: batch edit sets who`);
    await p.evaluate(id => { openPersonDialog(findPerson(appData, id)); }, pid); await box('[data-field=me]').check(); await save();
    ok(await p.evaluate(() => appData.tasks.every(t => !taskHelper(appData, t))), `${T}: 'This is me' makes that person's tasks hers`);
    await p.click('#undo'); await p.evaluate(id => { openPersonDialog(findPerson(appData, id)); }, pid); await top().locator('.form-dialog-actions .iconbtn').nth(1).click(); await p.waitForTimeout(150);
    ok(await p.evaluate(() => appData.tasks.every(t => !('who' in t))), `${T}: deleting a person hands their tasks back`); await p.click('#undo');
    // ---- Spread these out
    await p.click('[data-action=tl-deselect-all]');
    await p.evaluate(() => commitChange('x', d => { const k = ['Clean the fridge', 'Dust living areas', 'Tidy the entry', 'Change bed sheets', 'Wash pillows'].map(n => d.tasks.find(t => t.name === n)); k.forEach(t => Object.assign(t, { kind: 'pinned', days: [1], pinnedDay: 1, every: 1, unit: 'week' })); d.week.entries = k.map(t => newEntry({ taskId: t.id, day: 1 })); }));
    await p.click('[data-view=today]'); await p.waitForTimeout(80);
    ok(await p.locator('.spread-btn').count() === 1 && await p.locator('.days-open >> nth=0 >> .days-planned .days-task').count() === 5, `${T}: five missed tasks on Today bring up Spread these out`);
    await p.screenshot({ path: `${shots}/${T}-spread-360.png` });
    const was = await p.evaluate(() => JSON.stringify(appData.week.entries.map(e => [e.id, e.day])));
    await p.evaluate(l => commitChange('x', d => { d.tasks.find(t => t.name === 'Clean the fridge').name = l + ' too'; }), LONG);
    const entries = () => p.evaluate(() => JSON.stringify(appData.week.entries.map(e => [e.id, e.day]))), row = n => box('.choice-option').nth(n);
    await p.click('.spread-btn'); await p.waitForTimeout(80);
    ok(await box('.pick-check').count() === 5 && await box('.pick-check:checked').count() === 0, `${T}: it lists today's five tasks, none picked`);
    await p.screenshot({ path: `${shots}/${T}-spread-window-360.png` });
    await box('[data-dialog-act=save]').click(); ok((await box('.form-dialog-error').textContent()).includes('Pick the tasks') && await entries() === was, `${T}: the check with nothing picked asks for a pick`);
    const h = await row(0).evaluate(x => x.offsetHeight); await row(0).click(); await row(1).click(); await row(2).click(); await row(2).click();
    ok(await row(0).evaluate(x => x.offsetHeight) === h && /^(Thu|Fri|Sat)$/.test(await row(0).locator('.spread-day').textContent()) && await row(2).locator('.spread-day').isHidden() && await box('.choice-option.selected').count() === 2, `${T}: a picked row shows its day and keeps its height`);
    await p.screenshot({ path: `${shots}/${T}-spread-picked-360.png` });
    const says = await box('.choice-option.selected').evaluateAll(l => l.map(x => [x.querySelector('input').value, x.querySelector('.spread-day').textContent]));
    // Tap the day to choose another one (S169)
    const day = n => row(n).locator('.spread-day'), other = await day(1).textContent(), pick = async t => { await box('.choice-option').filter({ hasText: t }).click(); await box('[data-dialog-act=save]').click(); await p.waitForTimeout(80); };
    await day(0).click(); await p.waitForTimeout(80); ok((await box('.form-dialog-title').textContent()) === 'Move to' && await box('input:checked').count() === 1, `${T}: tapping the day opens the day list with its day marked`);
    await p.screenshot({ path: `${shots}/${T}-spread-day-360.png` }); await p.goBack(); await p.waitForTimeout(80); ok(await row(0).locator('.pick-check').isChecked() && await day(0).textContent() === says[0][1], `${T}: Back there keeps the task picked and its day`);
    await day(0).click(); await pick('Monday'); ok(await day(0).textContent() === 'Mon' && await day(1).textContent() === other && await row(0).locator('.pick-check').isChecked(), `${T}: another day shows on the row, the other row stays`);
    await day(0).click(); await box('[data-pick-date]').click(); await p.waitForTimeout(80); await box('[data-date="2026-12-29"]').click(); await box('[data-dialog-act=save]').click(); await p.waitForTimeout(100); await box('[data-dialog-act=save]').click(); await p.waitForTimeout(120); ok(await day(0).textContent() === 'Dec 29', `${T}: a date further off can be picked (${await day(0).textContent()})`);
    await p.screenshot({ path: `${shots}/${T}-spread-chosen-360.png` });
    await day(1).click(); await pick('Today'); ok(!await row(1).locator('.pick-check').isChecked() && await day(1).isHidden(), `${T}: choosing Today unpicks it`);
    await box('[data-dialog-act=save]').click(); await p.waitForTimeout(120); ok((await p.locator('.undo-toast').textContent()).includes('Dec 29') && await p.evaluate(id => appData.week.entries.find(e => e.id === id).moveTo, says[0][0]) === '2026-12-29' && await p.evaluate(() => dayEntries(appData, 2).length) === 4, `${T}: it moves to that date, the rest stay`);
    await p.locator('.undo-toast .toast-undo').click(); await p.waitForTimeout(80); ok(await entries() === was, `${T}: Undo puts it back`); await p.click('.spread-btn'); await row(0).click();
    await p.goBack(); await p.waitForTimeout(80); ok(await entries() === was && await p.locator('.form-dialog').count() === 0, `${T}: Back changes nothing`);
    await p.click('.spread-btn'); await row(0).click(); await box('[data-dialog-act=cancel]').click(); await p.waitForTimeout(80); ok(await entries() === was, `${T}: X changes nothing`);
    await p.click('.spread-btn'); await row(0).click(); await row(1).click(); await box('[data-dialog-act=save]').click(); await p.waitForTimeout(120);
    ok(await p.evaluate(s => s.every(([id, day]) => SHORT_DAYS[weekdayOf(addDays(appData.week.weekStart, appData.week.entries.find(e => e.id === id).day))] === day) && dayEntries(appData, 2).length === 3, says) && await p.locator('.spread-btn').count() === 0 && (await p.locator('.undo-toast').textContent()).includes('2 tasks moved'), `${T}: the two picked go to the days shown, three stay on today`);
    await p.locator('.undo-toast .toast-undo').click(); await p.waitForTimeout(80); ok(await p.evaluate(() => JSON.stringify(appData.week.entries.map(e => [e.id, e.day]))) === was && await p.locator('.spread-btn').count() === 1, `${T}: Undo puts them back`);
    // ---- How often
    await p.evaluate(l => commitChange('x', d => { const t = d.tasks.find(x => x.name === l); t.unit = 'week'; t.every = 2; for (const date of ['2026-10-10', '2026-11-01', '2026-11-21', '2026-12-13']) d.doneLog.push(touch({ id: newId(), taskId: t.id, partId: null, date, minutes: 30, everyDay: false })); }), LONG);
    await p.click('[data-view=week]'); ok((await p.locator('.rhythm-ask').innerText()).includes('every 3 weeks?') && (await p.locator('.rhythm-ask').innerText()).includes('set to every 2 weeks'), `${T}: This Week asks about how often`);
    await p.screenshot({ path: `${shots}/${T}-rhythm-360.png` });
    await p.click('[data-action=rhythm-no]'); await p.waitForTimeout(60); ok(await p.locator('.rhythm-ask').count() === 0 && (await task(LONG)).every === 2, `${T}: Keep leaves it and stops asking`);
    await p.click('#undo'); await p.click('[data-action=rhythm-yes]'); await p.waitForTimeout(60); const t = await task(LONG); ok(t.every === 3 && t.unit === 'week' && t.rhythmSince === '2026-12-16' && await p.locator('.rhythm-ask').count() === 0, `${T}: Change it sets every 3 weeks`);
    await p.click('#undo'); ok((await task(LONG)).every === 2 && await p.locator('.rhythm-ask').count() === 1, `${T}: Undo takes it back`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: nothing pokes past the edge`);
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'All passed'); process.exit(failures ? 1 : 0);
})();
