/* Logic checks for S368: days that weren't usual (marked Busy, Light or no tasks, trips, company, holidays, an appointment that fills the day) don't
   lower the weekly time the app learns: `learnedWeek`, `learnedBudget` in js/plan.js. Fixed clock, made-up data. Run from the repo root: node tests/usualweek_check.js */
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
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(); p.setDefaultTimeout(5000);
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-10-05T09:00:00')); await p.goto(`${base}/${page}`);   // a Monday; Labor Day is the only holiday in the eight weeks before, switched off below
    const r = await p.evaluate(() => {
      const out = {}, NOW = '2026-10-05', wk = i => addDays(NOW, -7 * i), log = (date, minutes, x = {}) => ({ id: newId(), taskId: 'a', partId: null, date, minutes, everyDay: false, changedAt: 1, ...x });
      // Eight weeks of 20 minutes a day, each planned at 140 and not all done
      const mk = (perDay = () => 20, hist = {}) => { const d = { ...emptyData(), doneLog: [], weekHistory: [] }; d.settings.holidays = { none: true };
        for (let i = 1; i <= 8; i++) { d.weekHistory.push({ weekStart: wk(i), startDay: 0, budget: 140, allDone: false, ...hist }); for (let k = 0; k < 7; k++) { const m = perDay(i, k); if (m) d.doneLog.push(log(addDays(wk(i), k), m)); } } return d; };
      const mark = (d, kind, ...days) => { d.settings.dayKinds = { weekly: {}, dates: Object.fromEntries(days.map(x => [x, kind])) }; return d; }, L = d => learnedBudget(d, NOW);
      const ev = (kind, date, endDate, x = {}) => ({ id: newId(), kind, name: kind, date, endDate, repeat: 'none', done: {}, extraPrep: [], changedAt: 1, ...x });
      const wed = addDays(wk(1), 2), lowWed = (i, k) => i === 1 && k === 2 ? 0 : 20;
      out.plain = L(mk()); out.unmarked = L(mk(lowWed)); out.busy = ['busy', 'light', 'off'].map(k => L(mark(mk(lowWed), k, wed))).join();
      const withEvent = e => { const d = mk(lowWed); d.events = [e]; return L(d); };
      out.events = [withEvent(ev('trip', wed, wed)), withEvent(ev('company', wed, wed)), withEvent(ev('busy', wed, wed, { start: '09:00', end: '16:00', busy: 420 }))].join();
      const hol = mk(lowWed); hol.settings.holidays = { own: [{ id: 'h', name: 'Our day', day: wed.slice(5) }] }; hol.events = []; const labor = learnedBudget(hol, NOW); out.hol = [holidaysOn(hol, wed).length, labor > 135].join();
      // Done on the marked day still counts as done; a day put off onto the others is not counted twice
      out.didMuch = L(mark(mk((i, k) => i === 1 && k === 2 ? 200 : 20), 'light', wed)); out.didMuchPlain = L(mk((i, k) => i === 1 && k === 2 ? 200 : 20));
      const moved = mk((i, k) => i === 1 ? (k === 2 ? 0 : 140 / 6) : 20); moved.events = [ev('company', wed, wed)]; out.moved = L(moved);
      const more = mark(mk((i, k) => i === 1 ? (k === 2 ? 0 : 30) : 20), 'busy', wed); out.more = learnedWeek(more, wk(1)).minutes;
      // A trip week with one usual day, a great one or an idle one, hardly moves it; a whole trip week is left out
      const tripWeek = m => { const d = mk((i, k) => i === 1 ? (k === 0 ? m : k === 3 ? 5 : 0) : 20); d.events = [ev('trip', addDays(wk(1), 1), addDays(wk(1), 6))]; return d; };
      out.one = [L(tripWeek(90)), L(tripWeek(0)), Math.round(learnedWeek(tripWeek(90), wk(1)).share * 100)].join();
      const away = mk((i) => i === 1 ? 2 : 30); away.events = [ev('trip', wk(1), addDays(wk(1), 6))]; out.away = L(away);
      // Four weeks away: the weeks before those; two months away: her days as they are
      const long = mk(i => i <= 4 ? 3 : 20); long.events = [ev('trip', wk(4), addDays(wk(1), 6))]; out.long = L(long);
      const all = mk(() => 10); all.events = [ev('company', wk(8), addDays(wk(1), 6))]; out.all = L(all);
      // Nothing yet; done ahead counts in its own week; someone else's and daily tasks stay out; a start mid-week
      out.none = [L({ ...emptyData() }), L(mark({ ...emptyData() }, 'busy', wed))].join();
      const ahead = mk(lowWed); ahead.doneLog.push(log(addDays(wk(2), 5), 20, { forDate: wed })); out.ahead = L(ahead);
      const others = mk(); others.doneLog.push(log(wed, 500, { who: 'x' }), log(wed, 500, { everyDay: true })); out.others = L(others);
      const mid = mark(mk((i, k) => i === 1 && (k < 3 || k === 4) ? 0 : 20), 'busy', addDays(wk(1), 4)); mid.weekHistory[0].startDay = 3; out.mid = learnedWeek(mid, wk(1)).minutes;
      // Every Tuesday Busy: planned smaller each week, so finishing most of it must not sink the total week by week
      const tue = hist => { const d = mk((i, k) => k === 1 ? 9 : 18, hist); d.settings.dayKinds = { weekly: { 1: 'busy' }, dates: {} }; return L(d); }; out.tue = [tue({}), tue({ weekly: { 1: 'busy' } })].join();
      // Random weeks: always a number, and never under what the same weeks give with their usual days taken as they are
      let seed = 7; const rnd = n => { seed = (seed * 16807) % 2147483647; return seed % n; }; out.bad = 0;
      for (let n = 0; n < 300; n++) {
        const d = mk(() => rnd(5) * 10); d.weekHistory.forEach(h => { h.allDone = !rnd(3); h.startDay = rnd(4) ? 0 : rnd(7); h.budget = 30 + rnd(300); if (rnd(2)) h.weekly = { [rnd(7)]: ['busy', 'light', 'off'][rnd(3)] }; });
        const was = [1, 2, 3, 4, 5, 6, 7, 8].map(i => learnedWeek(d, wk(i)).minutes); mark(d, 'busy', ...Array.from({ length: rnd(20) }, () => addDays(wk(8), rnd(56)))); d.events = [ev(['trip', 'company'][rnd(2)], wk(1 + rnd(8)), addDays(wk(1), rnd(7)))];
        const now = [1, 2, 3, 4, 5, 6, 7, 8].map(i => learnedWeek(d, wk(i))), got = L(d), top = Math.max(...was, ...d.weekHistory.map(h => h.budget), 120);
        if (!Number.isInteger(got) || got < 30 || got > top + 1 || now.some((w, i) => !(w.share >= 0 && w.share <= 1) || w.minutes < d.doneLog.filter(l => l.date >= wk(i + 1) && l.date < wk(i)).reduce((a, l) => a + l.minutes, 0))) out.bad++;
      }
      // Week after week with the real planner: company every Friday, or a Busy Wednesday each week; she finishes all of it, or nine tenths
      const run = (how, rate) => {
        const d = emptyData(); d.settings.holidays = { none: true }; d.tasks = Array.from({ length: 60 }, (_, i) => makeTask({ id: 't' + i, name: 'T' + i, repeats: true, minutes: 10, every: 1, unit: 'week', lastDone: '2026-10-0' + (1 + i % 4) })); const seen = [];
        for (let w = 0; w < 16; w++) { const s = addDays(NOW, 7 * w); if (how === 'company') d.events.push(ev('company', addDays(s, 4), addDays(s, 4))); else if (how === 'busy') d.settings.dayKinds = { weekly: {}, dates: { ...d.settings.dayKinds?.dates, [addDays(s, 2)]: 'busy' } };
          ensureWeek(d, s); seen.push(d.week.budget); const list = d.week.entries.filter(e => !e.skipped), n = Math.round(list.length * rate);
          list.sort((a, b) => a.id < b.id ? -1 : 1).forEach((e, i) => { if (i >= n) return; const on = addDays(s, e.day), t = d.tasks.find(x => x.id === e.taskId); Object.assign(e, { done: true, doneDate: on }); t.lastDone = on; d.doneLog.push(log(on, t.minutes, { taskId: t.id })); }); }
        return seen; };
      out.runs = {}; for (const rate of [1, .9, .7]) for (const how of ['none', 'company', 'busy']) out.runs[how + rate] = run(how, rate);
      // Closing a week keeps her Busy weekdays with it, and a backup still opens
      const c = mk(); c.settings.dayKinds = { weekly: { 1: 'busy' }, dates: {} }; c.week = makeWeekPlan(c, wk(1)); ensureWeek(c, NOW); out.kept = JSON.stringify(c.weekHistory[c.weekHistory.length - 1].weekly) + !!normalizeData(JSON.parse(JSON.stringify(c)));
      const t0 = performance.now(); for (let i = 0; i < 100; i++) L(long); out.ms = ((performance.now() - t0) / 100).toFixed(2);
      return out;
    });
    const eq = (k, want, msg) => ok(String(r[k]) === String(want), `${T}: ${msg} (${r[k]})`);
    eq('plain', 140, 'four usual weeks'); eq('unmarked', 135, 'an idle day she didn’t mark still counts'); eq('busy', '140,140,140', 'a day marked Busy, Light or no tasks doesn’t lower it');
    eq('events', '140,140,140', 'nor a trip, company or an appointment that fills the day'); eq('hol', '1,true', 'a holiday is one of those days');
    ok(r.didMuch >= 180 && r.didMuchPlain === 185, `${T}: a lot done on a Light day still counts (${r.didMuch}/${r.didMuchPlain})`); eq('moved', 140, 'tasks put off from a company day to the others aren’t counted twice'); eq('more', 180, 'more than planned counts as done, not scaled up');
    ok(r.one.split(',').every((v, i) => i === 2 || Math.abs(v - 140) <= 7) && r.one.endsWith(',14'), `${T}: one usual day in a trip week says little (${r.one})`); eq('away', 210, 'a whole week away is left out');
    eq('long', 140, 'after four weeks away it goes by the weeks before'); eq('all', 70, 'two months of company: her days as they are'); eq('none', '120,120', 'no history: 2 hours');
    eq('ahead', 140, 'done ahead counts in the week it was for'); eq('others', 140, 'other people’s and daily tasks stay out'); eq('mid', 140, 'a week begun on Thursday with a Busy Friday');
    eq('tue', '117,126', 'a weekday that is always Busy is measured as the smaller day it was'); eq('bad', 0, '300 random histories stay in bounds');
for (const rate of [1, .9, .7]) for (const how of ['company', 'busy']) { const a = r.runs[how + rate], plain = r.runs['none' + rate];   // against the same weeks without such a day
      ok(a[15] <= plain[15] * 1.2 && a[15] >= plain[15] * .8, `${T}: ${how === 'busy' ? 'a Busy Wednesday' : 'company every Friday'} for 16 weeks, ${rate * 100}% done: about what plain weeks give (${a[15]}, plain ${plain[15]})`); }
    eq('kept', '{"1":"busy"}true', 'a closed week keeps her Busy weekdays');
    console.log('ms each: ' + r.ms);
    await p.click('#settings'); if (!(await p.locator('[data-settings-group=week]').evaluate(d => d.open))) await p.click('[data-settings-group=week] > summary');
    const hint = p.locator('#dayTimesSlot .setting-hint').first(); ok((await hint.textContent()).includes('company and holidays don’t lower it'), `${T}: Settings says so`);
    await hint.scrollIntoViewIfNeeded(); if (T === 'index') await p.screenshot({ path: `${shots}/usualweek.png` });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= 360), `${T}: nothing wider than the phone`); ok(!errors.length, `${T}: no errors ${errors}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
