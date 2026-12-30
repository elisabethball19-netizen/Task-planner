/* Logic checks for O9 linked tasks: strict links (mop the same day as sweep, fold 1 day after wash, starter 1 day before
   bread, across weeks) and Roughly links (towels before or on laundry day, S138): planning, waiting, moving and skipping together, the task editor, Undo. Fixed clock (Mon 2026-12-14).
   Run from the repo root: node tests/link_check.js */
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
const LONG = 'Call the state park office to reserve our two summer camping spots by the lake before they sell out';
const removeIt = p => p.evaluate(() => { document.querySelector('.form-dialog input[value=remove]')?.click(); }).then(() => p.waitForTimeout(80));   // Not this week may ask for a replacement first (S232)
(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  // Plain functions
  {
    const p = await (await browser.newContext()).newPage(); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/test.html`);
    const r = await p.evaluate(() => {
      const out = {}; const g = makeGroup('Home');
      const T = (name, f) => makeTask({ groupId: g.id, name, minutes: 10, ...f });
      const sweep = T('Sweep', { kind: 'pinned', days: [2], pinnedDay: 2, lastDone: '2026-12-01' });
      const mop = T('Mop', { lastDone: '2026-12-01', link: { taskId: sweep.id, roughly: false, days: 0, before: false } });
      const wash = T('Wash', { kind: 'pinned', days: [1], pinnedDay: 1, lastDone: '2026-12-01' });
      const fold = T('Fold', { lastDone: '2026-12-01', link: { taskId: wash.id, roughly: false, days: 1, before: false } });
      const towels = T('Towels', { lastDone: '2026-12-09', link: { taskId: wash.id, roughly: true, days: 0 } });
      const lone = T('Lone', { lastDone: '2026-12-01', link: { taskId: 'gone', roughly: false, days: 0 } });
      const data = { ...emptyData(), groups: [g], tasks: [sweep, mop, wash, fold, towels, lone] };
      const nm = (d, e) => d.tasks.find(t => t.id === e.taskId).name;
      const with_ = (id, f) => ({ ...data, tasks: data.tasks.map(t => t.id === id ? { ...t, ...f } : t) });
      const w = makeWeekPlan(data, '2026-12-14');
      out.plan = w.entries.map(e => `${nm(data, e)}@${e.day}${e.linkedTo ? '>' + nm(data, w.entries.find(x => x.id === e.linkedTo)) : ''}`).join(',');
      out.noSweep = makeWeekPlan(with_(sweep.id, { paused: true }), '2026-12-14').entries.map(e => nm(data, e)).join(',');
      out.towelsFresh = makeWeekPlan(with_(towels.id, { lastDone: '2026-12-17' }), '2026-12-14').entries.some(e => nm(data, e) === 'Towels');
      const d4 = { ...data, tasks: data.tasks.map(t => t.id === wash.id ? { ...t, paused: true } : t.id === towels.id ? { ...t, lastDone: '2026-12-01' } : t) };
      const w4 = makeWeekPlan(d4, '2026-12-14');
      out.alone = [w4.entries.filter(e => nm(d4, e) === 'Towels').length, w4.entries.some(e => nm(d4, e) === 'Fold')].join();
      out.freshMop = makeWeekPlan(with_(mop.id, { lastDone: '2026-12-17' }), '2026-12-14').entries.some(e => nm(data, e) === 'Mop');
      appData = { ...data, week: w };
      out.wed = dayEntries(appData, 2).map(e => nm(data, e)).join(',');
      out.leader = [linkLeader(data, mop)?.name, linkLeader(data, lone), linkLeader(data, { ...mop, link: { taskId: mop.id, days: 0 } })].join();
      // Feed starter 1 day before Monday bread: bread on the week's first day puts the starter on the last day of the week before
      const bread = T('Bread', { kind: 'pinned', days: [0], pinnedDay: 0, lastDone: '2026-12-01' });
      const starter = T('Starter', { lastDone: '2026-12-01', link: { taskId: bread.id, roughly: false, days: 1, before: true } });
      const db = { ...emptyData(), groups: [g], tasks: [bread, starter] };
      const wb = makeWeekPlan(db, '2026-12-14');
      out.starter = wb.entries.map(e => `${nm(db, e)}@${e.day}`).join(',');
      const thu = { ...db, tasks: [{ ...bread, days: [4], pinnedDay: 4 }, starter] };
      out.starterThu = makeWeekPlan(thu, '2026-12-14').entries.map(e => `${nm(db, e)}@${e.day}${e.linkedTo ? '>' : ''}`).join(',');
      const sun = { ...data, tasks: [{ ...wash, days: [6], pinnedDay: 6 }, fold] };
      out.foldMon = makeWeekPlan(sun, '2026-12-14').entries.map(e => `${nm(data, e)}@${e.day}`).join(',');
      out.old = JSON.stringify(normalizeData({ ...emptyData(), tasks: [{ ...mop, link: { taskId: 'x', mode: 'needs', next: true } }, { ...towels, link: { taskId: 'y', mode: 'with', next: false } }] }).tasks.map(t => t.link));
      out.text = [linkText({ days: 0 }, 'Sweep'), linkText({ days: 1 }, 'Wash'), linkText({ days: 2, before: true }, 'Bread'), linkText({ days: 0, roughly: true }, 'Wash'), linkText({ days: 0, roughly: true, before: true }, 'Wash'), linkText({ days: 3, roughly: true, before: true }, 'Bread')].join('|');
      // Roughly: within a day or two of the linked day, on the lightest one, never on the wrong side of the main task.
      const heavy = T('Heavy', { kind: 'pinned', days: [1], pinnedDay: 1, minutes: 90, lastDone: '2026-12-01' });
      const dr = { ...emptyData(), groups: [g], tasks: [wash, heavy, { ...towels, lastDone: '2026-12-01' }] };
      out.near = makeWeekPlan(dr, '2026-12-14').entries.filter(e => nm(dr, e) === 'Towels').map(e => e.day).join();
      const bad = [];
      for (const before of [true, false]) for (let lead = 0; lead < 7; lead++) for (let busy = 0; busy < 7; busy++) {
        const w = { ...wash, days: [lead], pinnedDay: lead }, h = { ...heavy, days: [0, 1, 2, 3, 4, 5, 6].filter(x => x !== busy) };
        const d = { ...emptyData(), groups: [g], tasks: [w, h, { ...towels, lastDone: '2026-12-01', link: { taskId: wash.id, roughly: true, days: 0, before } }] };
        for (const e of makeWeekPlan(d, '2026-12-14').entries.filter(e => nm(d, e) === 'Towels')) {
          // Wash repeats weekly, so last week's and next week's wash count too.
          if (![lead - 7, lead, lead + 7].some(l => before ? e.day <= l && e.day >= l - 2 : e.day >= l && e.day <= l + 2)) bad.push(`${before}/${lead}/${busy}:${e.day}`); }
      }
      out.sides = bad.join();
      const same = before => { const d = { ...emptyData(), groups: [g], tasks: [{ ...wash, days: [1], pinnedDay: 1 }, { ...towels, days: [1], lastDone: '2026-12-01', link: { taskId: wash.id, roughly: true, days: 0, before } }] };
        return makeWeekPlan(d, '2026-12-14').entries.filter(e => e.day === 1).map(e => nm(d, e)).join(); };
      out.first = same(true); out.second = same(false);
      out.nextDoor = [5, 6].filter(x => { const d = { ...emptyData(), groups: [g], tasks: [{ ...wash, kind: 'interval', every: 3, unit: 'week', startDate: '2026-12-21' }, { ...towels, days: [x], lastDone: '2026-12-01', link: { taskId: wash.id, roughly: true, days: 0, before: true } }] };
        return makeWeekPlan(d, '2026-12-14').entries.some(e => nm(d, e) === 'Towels' && e.day === x); }).join();
      const loose = T('Loose', { lastDone: '2026-12-01', link: { taskId: bread.id, roughly: true, days: 2, before: true } });
      const dl = { ...emptyData(), groups: [g], tasks: [{ ...bread, days: [4], pinnedDay: 4 }, loose] };
      out.loose = makeWeekPlan(dl, '2026-12-14').entries.filter(e => nm(dl, e) === 'Loose').map(e => e.day).join();
      // S164 (her week, 2026-12-28): Monday is the last day of a Tuesday week, wash in two steps on Wednesday, each day already full.
      const full = (fold, set) => { const mk = (id, minutes, f) => T(id, { id, minutes, lastDone: null, ...f }), d = { ...emptyData(), groups: [g], tasks: [mk('w', 0, { kind: 'pinned', days: [2], pinnedDay: 2, parts: [{ id: 'h', name: 'Household', minutes: 10, lastDone: null }, { id: 'a', name: 'Austin', minutes: 5, lastDone: null }] }),
          ...Array.from({ length: 24 }, (_, i) => mk('j' + i, 10)), mk('f', 20, { link: { taskId: 'w', roughly: true, days: 1, before: false }, ...fold })] };
        d.settings.weekStartDay = 1; Object.assign(d.settings, set); d.week = makeWeekPlan(d, '2026-12-28'); return previewNextWeek(d, '2026-12-28').entries.filter(e => e.taskId === 'f').map(e => e.day).join(); };
      const times = { dayTimes: { on: true, minutes: Array(7).fill(30) } };
      out.full = [full({}, times), full({ days: [2] }, times), full({ days: [2] }, {}), full({ days: [1, 2] }, {})];
      out.fullOff = full({}, { ...times, dayKinds: { weekly: { 3: 'off', 4: 'off' }, dates: {} } }); out.fullSide = full({ days: [2, 4] }, times);
      { const d = clone({ ...emptyData(), groups: [g], tasks: [wash, T('Rag', { id: 'rag', lastDone: '2026-12-01' })] }); d.week = makeWeekPlan(d, '2026-12-14'); d.tasks[0].kind = 'turn'; d.week.entries = d.week.entries.filter(e => e.taskId === wash.id); d.week.entries.push(newEntry({ taskId: 'rag', day: 5 }));
        d.tasks[1].link = { taskId: wash.id, roughly: true, days: 1, before: false }; placeLinked(d, d.tasks[1], '2026-12-16'); out.missedLead = d.week.entries.filter(e => e.taskId === 'rag').map(e => e.day).join(); }
      // S162: a link saved while the main task is on this week. Tuesday is the fixed today; wash on Thursday (3).
      const TUE = '2026-12-15', wash3 = { ...wash, days: [3], pinnedDay: 3 };
      const save = (task, link, { lead = wash3, line = null, extra = [], more = {} } = {}) => { const d = clone({ ...emptyData(), groups: [g], tasks: [lead, { ...task, ...more }, ...extra] }); d.week = makeWeekPlan(d, TUE); d.week.entries = d.week.entries.filter(e => e.taskId !== task.id); if (line !== null) d.week.entries.push(newEntry({ taskId: task.id, ...line }));
        const x = d.tasks.find(t => t.id === task.id), others = () => d.week.entries.filter(e => e.taskId !== task.id).map(e => e.taskId + e.day).sort().join(), was = others(); x.link = { taskId: lead.id, ...link }; placeLinked(d, x, TUE);
        return d.week.entries.filter(e => e.taskId === task.id && !e.done).map(e => e.day + (e.skipped ? 's' : '') + (e.linkedTo ? '>' : '')).join() + (others() === was ? '' : ' OTHERS MOVED') + (d.week.entries.map(e => nm(d, e)).join().includes('Rag,Wash') ? '^' : ''); };
      const rag = T('Rag', { lastDone: '2026-12-01' }), sameDay = { roughly: false, days: 0 }, beforeR = { roughly: true, days: 0, before: true }, afterR = { roughly: true, days: 0, before: false };
      out.now = { added: save(rag, sameDay), dayAfter: save(rag, { roughly: false, days: 1 }), moved: save(rag, sameDay, { line: { day: 6 } }), nearStays: save(rag, beforeR, { line: { day: 2 } }), wrongSide: ['1', '2', '3^'].includes(save(rag, beforeR, { line: { day: 5 } })), after: ['3', '4', '5'].includes(save(rag, afterR, { line: { day: 1 } })),
        fresh: save(rag, sameDay, { more: { lastDone: '2026-12-14' } }), notThisWeek: save(rag, sameDay, { line: { day: 4, skipped: true } }), noLead: save(rag, sameDay, { lead: { ...wash, kind: 'turn', every: 8, days: undefined, pinnedDay: null, lastDone: '2026-12-14' }, line: { day: 5 } }), past: save(rag, { roughly: false, days: 3, before: true }, { line: { day: 5 } }),
        steps: save(rag, sameDay, { more: { parts: [{ id: 'a', name: 'a', lastDone: null }, { id: 'b', name: 'b', lastDone: null }] } }), must: save(rag, sameDay, { more: { mustDo: true }, line: { day: 5 } }), full: save(rag, sameDay, { extra: Array.from({ length: 6 }, (_, i) => T('Old' + i, { minutes: 90, lastDone: '2026-09-01' })) }) };
      // S167: a link to one step. Household on Tuesday and Austin on Friday: folding follows its own step.
      { const MON = '2026-12-14', st = (link, f = {}) => { const d = clone({ ...emptyData(), tasks: [T('w', { id: 'w', name: 'w', every: 1, parts: [{ id: 'h', name: 'Household', lastDone: '2026-12-01' }, { id: 'a', name: 'Austin', lastDone: '2026-12-01' }] }), T('f', { id: 'f', name: 'f', lastDone: '2026-12-01' })] });
          d.week = { ...makeWeekPlan(d, MON), entries: [newEntry({ taskId: 'w', partId: 'a', day: 1 }), newEntry({ taskId: 'w', partId: 'h', day: 4 })] }; d.tasks[1].link = { taskId: 'w', ...link }; Object.assign(d.tasks[1], f); placeLinked(d, d.tasks[1], MON); return d; };
        const at = d => d.week.entries.filter(e => e.taskId === 'f').map(e => e.day + (e.linkedTo ? '>' + d.week.entries.find(x => x.id === e.linkedTo).partId : '')).join();
        const h = { partId: 'h', roughly: false, days: 1, before: false };
        out.step = [at(st(h)), at(st({ ...h, partId: 'a' })), at(st({ ...h, before: true })), at(st({ roughly: false, days: 1, before: false }))].join(); out.stepGone = at(st({ ...h, partId: 'zz' }));
        out.stepRoughly = at(st({ partId: 'h', roughly: true, days: 0, before: true })); const mv = st(h); moveEntry(mv, mv.week.entries.find(e => e.partId === 'a').id, 3, MON); const first = at(mv); moveEntry(mv, mv.week.entries.find(e => e.partId === 'h').id, 2, MON); out.stepMove = first + ',' + at(mv);
        // Both steps on one day, and only one due: a new week follows the right line or waits.
        const nw = (parts, link) => { const d = clone({ ...emptyData(), tasks: [T('w', { id: 'w', name: 'w', kind: 'pinned', days: [2], pinnedDay: 2, parts }), T('f', { id: 'f', name: 'f', lastDone: '2026-12-01', link: { taskId: 'w', ...link } })] }); d.week = makeWeekPlan(d, MON); return d; };
        const both = [{ id: 'h', name: 'H', lastDone: '2026-12-01' }, { id: 'a', name: 'A', lastDone: '2026-12-01' }]; out.stepWeek = [at(nw(both, h)), at(nw(both, { ...h, partId: 'a' }))].join();
        const late = clone({ ...emptyData(), tasks: [T('w', { id: 'w', name: 'w', every: 4, parts: [{ id: 'h', name: 'H', lastDone: '2026-12-13' }, { id: 'a', name: 'A', lastDone: '2026-10-01' }] }), T('f', { id: 'f', name: 'f', lastDone: '2026-12-01', link: { taskId: 'w', ...h } })] }); late.week = makeWeekPlan(late, MON);
        out.stepNotDue = [late.week.entries.some(e => e.partId === 'a'), late.week.entries.some(e => e.partId === 'h'), at(late)].join();
        const sd = nw(both, { ...h, partId: 'a' }); sd.tasks[0].days = [4]; sd.tasks[0].pinnedDay = 4; placeSetDates(sd, sd.tasks[0], MON); out.stepSetDays = at(sd);
        out.stepText = linkText(sd.tasks[1].link, linkName(sd, sd.tasks[1].link)); }
      return out;
    });
    const wantStep = { step: '5>h,2>a,3>h,2>a', stepGone: '2>a', stepRoughly: null, stepMove: '5>h,3>h', stepWeek: '3>h,3>a', stepNotDue: 'true,false,', stepSetDays: '5>a', stepText: 'the day after w: A' };
    for (const k in wantStep) ok(k === 'stepRoughly' ? ['2', '3', '4'].includes(r[k]) : r[k] === wantStep[k], `S167: ${k} (${r[k]})`);
    ok(r.full.every(x => x === '2'), `S164: every day full, or only the wash day ticked: folding still goes the day after Wednesday's wash in next week's plan (${r.full})`);
    ok(r.fullOff === '4' && r.fullSide === '3', `S164: never on a day off (${r.fullOff}); a ticked day further on, on the right side, comes before one that isn't ticked (${r.fullSide})`);
    ok(r.missedLead === '5', `S164: a wash missed earlier this week doesn't pull folding along (${r.missedLead})`);
    const want = { added: '3>', dayAfter: '4>', moved: '3>', nearStays: '2', wrongSide: true, after: true, fresh: '', notThisWeek: '4s', noLead: '5', past: '5', steps: '3>,3>', must: '3>', full: '3>' };
    for (const k in want) ok(r.now[k] === want[k], `S162: linking now, ${k} (${r.now[k]})`);
    ok(r.starter === 'Bread@0,Starter@6', `a before-link crosses into the week before: starter on Sunday for next Monday's bread (${r.starter})`);
    ok(r.starterThu === 'Bread@4,Starter@3>', `1 day before a Thursday main task lands on Wednesday (${r.starterThu})`);
    ok(r.foldMon === 'Wash@6,Fold@0', `an after-link crosses into the next week: fold on Monday for last Sunday's wash (${r.foldMon})`);
    ok(r.old === '[{"taskId":"x","roughly":false,"days":1,"before":false},{"taskId":"y","roughly":true,"days":0,"before":false}]', `v46 links carry over (${r.old})`);
    ok(r.text === 'the same day as Sweep|the day after Wash|2 days before Bread|the same day as Wash or up to 2 days after|the same day as Wash or up to 2 days before|about 3 days before Bread', `link wording (${r.text})`);
    ok(['2', '3'].includes(r.near), `Roughly 0 days after Tuesday wash goes on a lighter day in the two after it (${r.near})`);
    ok(r.sides === '', `S138: whatever else fills the week, 0 days before is never after the main task and 0 days after never before it, at most 2 days off (${r.sides})`);
    ok(r.first === 'Towels,Wash' && r.second === 'Wash,Towels', `S138: on the same day a before task is listed above its main task, an after task below (${r.first} / ${r.second})`);
    ok(r.nextDoor === '5,6', `S138: 0 days before next Monday's wash lands on this Saturday or Sunday (${r.nextDoor})`);
    ok(['0', '1', '2', '3'].includes(r.loose) && r.loose !== '4', `Roughly 'a few days before' Friday bread lands before it, within two days of Wednesday (${r.loose})`);
    ok(r.plan === 'Lone@0,Sweep@2,Mop@2>Sweep,Wash@1,Fold@2>Wash,Towels@3', `strict links go with their main task (same day / next day), a Roughly link goes within a day or two of it, a broken link plans on its own (${r.plan})`);
    ok(r.wed === 'Sweep,Mop,Fold', `on the day card a linked task sits right after its main task (${r.wed})`);
    ok(!r.noSweep.includes('Mop') && r.alone === '1,false', `with no sweeping planned, mopping waits; towels still go on their own, folding waits for washing (${r.noSweep} / ${r.alone})`);
    ok(r.towelsFresh === false && r.freshMop === false, 'a linked task that is far from due is not pulled in');
    ok(r.leader === 'Sweep,,', 'linkLeader: the main task, nothing for a missing task or a link to itself');
  }
  // S162 in the app: Edit task > Link task > save puts the task on this week, one Undo takes both back, a reload keeps it.
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-15T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.tasks.push(makeTask({ id: 'w', name: 'Wash laundry', kind: 'pinned', days: [3], pinnedDay: 3, lastDone: '2026-12-10' }), makeTask({ id: 'c', name: 'Change towels', lastDone: '2026-12-09' })); }); refreshWeek(); commitChange('y', d => { d.week.entries = d.week.entries.filter(e => e.taskId !== 'c'); }); openTaskDialog(findTask('c')); });
    const top = () => p.locator('.form-dialog').last(), on = () => p.evaluate(() => appData.week.entries.filter(e => e.taskId === 'c').map(e => e.day).join() + '|' + !!findTask('c').link);
    ok(await on() === '|false', `${T}: S162: towels aren't on the week yet`);
    await top().locator('[data-action=add-link]').click(); await top().locator('[data-field=link]').click(); await top().locator('.choice-option', { hasText: 'Wash laundry' }).click(); await p.waitForTimeout(150);
    await top().locator('[aria-label="Save link"]').click(); await p.waitForTimeout(100); ok(await on() === '|false', `${T}: S162: nothing changes until the task is saved`);
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(150); ok(await on() === '3|true', `${T}: S162: saved, towels are on Thursday with the wash (${await on()})`);
    await p.evaluate(() => undoChange()); ok(await on() === '|false', `${T}: S162: one Undo takes the link and the day back`); await p.evaluate(() => { redoChange(); loadData(); }); ok(await on() === '3|true' && !errors.length, `${T}: S162: Redo and a reload keep both ${errors}`);
    await ctx.close();
  }
  // S167 in the app: Goes with lists the steps, saves one, shows it, keeps it on a reload and one Undo takes it back.
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; d.tasks.push(makeTask({ id: 'w', name: 'Wash laundry', lastDone: '2026-12-01', parts: [{ id: 'h', name: 'Household laundry', lastDone: '2026-12-01' }, { id: 'a', name: 'Everything from the two upstairs bedrooms', lastDone: '2026-12-01' }] }), makeTask({ id: 'f', name: 'Fold laundry', lastDone: '2026-12-01' })); }); refreshWeek();
      commitChange('y', d => { d.week.entries = [newEntry({ taskId: 'w', partId: 'h', day: 1 }), newEntry({ taskId: 'w', partId: 'a', day: 4 })]; }); undoStack = []; showView('tasks'); openTaskDialog(findTask('f')); });
    const top = () => p.locator('.form-dialog').last(), wait = () => p.waitForTimeout(150), st = () => p.evaluate(() => JSON.stringify(findTask('f').link || null) + appData.week.entries.filter(e => e.taskId === 'f').map(e => e.day).join());
    await top().locator('[data-action=add-link]').click(); await wait(); await top().locator('[data-field=link]').click(); await wait();
    ok((await top().locator('.choice-option').allTextContents()).join('|') === 'Wash laundry|Wash laundry: Household laundry|Wash laundry: Everything from the two upstairs bedrooms', `${T}: S167: Goes with lists tasks and their steps`); await p.screenshot({ path: `${shots}/${T}-step-pick-360.png` });
    await top().locator('.choice-option').last().click(); await wait(); await top().locator('[data-field=link-days]').fill('1'); const say = 'the day after Wash laundry: Everything from the two upstairs bedrooms';
    ok(await top().locator('[data-link-summary]').textContent() === `Scheduled ${say}`, `${T}: S167: the sentence names the step`); await p.screenshot({ path: `${shots}/${T}-step-link-360.png` });
    await top().locator('[aria-label="Save link"]').click(); await wait(); ok((await top().locator('[data-links] .prep-line').textContent()).toLowerCase() === say.toLowerCase(), `${T}: S167: and so does the line`); await top().locator('[data-links]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${T}-step-editor-360.png` });
    await top().locator('[data-action=edit-link]').click(); await wait(); ok((await top().locator('[data-field=link]').textContent()).trim().endsWith('bedrooms'), `${T}: S167: opened again, the step is still picked`); await top().locator('[aria-label="Save link"]').click(); await wait();
    await top().locator('[aria-label=Save]').click(); await wait(); const saved = await st(); ok(saved === '{"taskId":"w","partId":"a","roughly":false,"days":1,"before":false}5', `${T}: S167: saved, folding is the day after that step (${saved})`);
    await p.evaluate(() => undoChange()); ok(await st() === 'null', `${T}: S167: one Undo takes it back`); await p.evaluate(() => { redoChange(); loadData(); }); ok(await st() === saved && !errors.length, `${T}: S167: Redo and a reload keep it ${errors}`);
    await ctx.close();
  }
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-14T09:00:00'));
    await p.goto(`${base}/${page}`);
    await p.click('[data-action=starter]');
    const top = () => p.locator('.form-dialog').last();
    // Link in the editor: Mop floors needs Vacuum ... first
    await p.click('[data-tab=all]').catch(() => {});
    await p.click('#bottomNav [data-view=tasks]'); await p.click('[data-tab=all]');
    const mopName = 'Mop floors', lead = await p.evaluate(() => appData.tasks.find(t => t.kind === 'turn' && t.name !== 'Mop floors' && appData.groups.find(g => g.id === t.groupId)?.name === 'Floors')?.name);
    await p.locator('.tl-row', { hasText: mopName }).locator('.tl-name').click();
    const linkLine = () => p.locator('[data-links] .prep-line').allTextContents();
    ok(await top().locator('[data-action=add-link]').isVisible() && !(await linkLine()).length, `${T}: nothing linked shows only the + by 'Linked tasks'`);
    await top().locator('[data-action=add-link]').click();
    ok(await top().locator('.form-dialog-title').textContent() === 'Link task' && !(await top().locator('[aria-label="Remove link"]').count()), `${T}: + opens the Link task window`);
    ok(await top().locator('[data-field=link].picker-empty').count() === 1 && await p.evaluate(() => document.querySelector('[data-links]').closest('.field').querySelector('.field-label').textContent) === 'Linked tasks', `${T}: 'Pick a task' is muted; the heading reads Linked tasks`);
    await top().locator('[aria-label="Save link"]').click(); ok((await top().locator('.form-dialog-error').textContent()) === 'Pick the task to link to.', `${T}: saving with no task picked is refused`);
    await top().locator('[data-field=link]').click();
    ok(!(await top().locator('.choice-option', { hasText: 'Nothing' }).count()), `${T}: the task list has no 'Nothing' choice`); await top().locator('.choice-option', { hasText: lead }).first().click(); await p.waitForTimeout(120); await p.waitForTimeout(80);
    ok(!(await top().locator('[data-field=link-roughly]').isChecked()) && await top().locator('[data-field=link-days]').inputValue() === '0' && await top().locator('[data-link-side]').isVisible() && (await top().locator('[data-link-word]').textContent()) === 'days'
      && (await top().locator('[data-link-summary]').textContent()) === `Scheduled the same day as ${lead}`, `${T}: picking a task: Roughly off, 'days after / before' still shown at 0, the sentence says 'the same day as'`);
    await top().locator('[data-field=link-days]').fill('1');
    ok(await top().locator('[data-link-side]').isVisible() && (await top().locator('[data-link-word]').textContent()) === 'day' && (await top().locator('[data-link-summary]').textContent()) === `Scheduled the day after ${lead}`, `${T}: 1 shows 'day' with after / before`);
    await top().locator('[data-link-before="1"]').click();
    ok((await top().locator('[data-link-summary]').textContent()) === `Scheduled the day before ${lead}`, `${T}: before changes the sentence`);
    await top().locator('[data-field=link-days]').fill('3');
    ok((await top().locator('[data-link-summary]').textContent()) === `Scheduled 3 days before ${lead}` && (await top().locator('[data-link-word]').textContent()) === 'days', `${T}: 3 days before`);
    await top().locator('[data-field=link-roughly]').check();
    ok((await top().locator('[data-link-summary]').textContent()) === `Scheduled about 3 days before ${lead}`, `${T}: Roughly with days: about 3 days before`);
    await top().locator('[data-field=link-days]').fill('0');
    ok((await top().locator('[data-link-summary]').textContent()) === `Scheduled the same day as ${lead} or up to 2 days before`, `${T}: Roughly with 0 days before says so`);
    if (T === 'index') { await top().locator('.form-dialog-error').evaluate(e => { e.textContent = ''; }); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/link-before-360.png` }); }
    await top().locator('[aria-label="Save link"]').click(); await p.waitForTimeout(80);
    ok(JSON.stringify(await linkLine()) === JSON.stringify([`${lead} is the same day as this or up to 2 days after`]) && await top().locator('[data-action=add-link]').isVisible(), `${T}: the link shows as one line like a to-do, the + stays for Keep apart (S165) (${await linkLine()})`);
    await top().locator('[data-links] .prep-line').click();
    ok(await top().locator('.form-dialog-title').textContent() === 'Edit link' && await top().locator('[data-field=link-roughly]').isChecked() && await top().locator('[data-link-before="1"]').getAttribute('aria-pressed') === 'true', `${T}: tapping the line opens Edit link with its values`);
    await top().locator('[aria-label="Remove link"]').click(); await p.waitForTimeout(80);
    ok(await top().locator('[data-action=add-link]').isVisible() && !(await linkLine()).length, `${T}: Remove link takes it off, back to the +`);
    await top().locator('[data-action=add-link]').click(); await top().locator('[data-field=link]').click(); await top().locator('.choice-option', { hasText: lead }).first().click(); await p.waitForTimeout(120); await p.waitForTimeout(80);
    await top().locator('[data-field=link-days]').fill('1'); await top().locator('[aria-label="Save link"]').click(); await p.waitForTimeout(80);
    ok(JSON.stringify(await linkLine()) === JSON.stringify([`The day after ${lead}`]), `${T}: strict link line (${await linkLine()})`);
    await top().locator('[data-links] .prep-line').click(); await top().locator('[data-field=link-days]').fill('5'); await p.goBack(); await p.waitForTimeout(100);
    ok(JSON.stringify(await linkLine()) === JSON.stringify([`The day after ${lead}`]) && await p.locator('.form-dialog').count() === 1, `${T}: Back closes only the link window and keeps the old link`);
    await top().locator('[data-link-field]').scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${shots}/${T}-link-editor-360.png` });
    await pickSched(p, 'days'); ok(!(await linkLine()).length, `${T}: Goes with is only for Roughly tasks`);
    await pickSched(p, 'turn');
    await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    const link = await p.evaluate(n => JSON.stringify((({ roughly, days, before }) => ({ roughly, days, before }))(appData.tasks.find(t => t.name === n).link)), mopName);
    ok(link === '{"roughly":false,"days":1,"before":false}', `${T}: the link saves (${link})`);
    ok((await p.locator('.tl-row', { hasText: mopName }).textContent()).length > 0, `${T}: still listed`);
    await p.click('#undo'); await p.waitForTimeout(60);
    ok(await p.evaluate(n => !appData.tasks.find(t => t.name === n).link, mopName), `${T}: Undo takes the link off`);
    await p.click('#redo'); await p.waitForTimeout(60);
    // Move and skip on This Week: set up a known week
    await p.evaluate(() => {
      commitChange('test week', d => {
        const sweep = d.tasks.find(t => t.name !== 'Mop floors' && t.kind === 'turn' && d.groups.find(g => g.id === t.groupId)?.name === 'Floors');
        d.tasks.forEach(t => { if (t.name === 'Mop floors') Object.assign(t, { link: { taskId: sweep.id, roughly: false, days: 0, before: false } }); });
        const se = newEntry({ taskId: sweep.id, day: 2 }), me = newEntry({ taskId: d.tasks.find(t => t.name === 'Mop floors').id, day: 2, linkedTo: se.id });
        d.week = { ...d.week, entries: [se, me] };
      });
    });
    await p.click('#bottomNav [data-view=week]');
    const days = () => p.evaluate(() => appData.week.entries.map(e => `${appData.tasks.find(t => t.id === e.taskId).name === 'Mop floors' ? 'M' : 'S'}${e.day}${e.skipped ? 'x' : ''}`).join());
    ok(await days() === 'S2,M2', `${T}: set up (${await days()})`);
    const leadName = await p.evaluate(() => appData.tasks.find(t => t.id === appData.week.entries[0].taskId).name);
    const lineOf = name => p.locator(`.plan-task:has(.plan-task-title:text-is("${name}"))`);
    await lineOf(leadName).locator('.plan-task-toggle').click(); await lineOf(leadName).locator('[data-action=move]').click();
    await top().locator('.choice-option').filter({ hasText: /Fri/ }).click(); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(120); await p.waitForTimeout(80);
    ok(await days() === 'S4,M4', `${T}: moving the main task moves the one that needs it (${await days()})`);
    await lineOf(mopName).locator('.plan-task-toggle').click(); await lineOf(mopName).locator('[data-action=move]').click();
    await top().locator('.choice-option').filter({ hasText: /Sat/ }).click(); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(120); await p.waitForTimeout(80);
    ok(await days() === 'S4,M5', `${T}: moving the follower leaves the main task (${await days()})`);
    await lineOf(mopName).locator('.plan-task-toggle').click(); await lineOf(mopName).locator('[data-action=skip]').click(); await removeIt(p);
    ok(await days() === 'S4,M5x', `${T}: skipping the follower leaves the main task (${await days()})`);
    await p.click('#undo'); await p.waitForTimeout(60);
    await lineOf(leadName).locator('.plan-task-toggle').click(); await lineOf(leadName).locator('[data-action=skip]').click(); await removeIt(p);
    ok(await days() === 'S4x,M5x', `${T}: skipping the main task skips the one that needs it (${await days()})`);
    await p.click('#undo'); await p.waitForTimeout(60);
    ok(await days() === 'S4,M5', `${T}: one Undo brings both back`);
    // Groups line shows the link
    await p.click('#bottomNav [data-view=tasks]'); await p.click('[data-tab=groups]');
    ok(!errors.length, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
