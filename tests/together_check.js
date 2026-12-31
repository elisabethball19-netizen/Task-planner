/* Logic checks for Plan together (S132, her ask 2026-12-27: 'schedule all upstairs tasks together, where possible'): a tag's
   switch puts its tasks on one day; set days, dates, weekday choices, busy days, trips and links come first; other tasks and
   which tasks are due stay the same; re-plan, next week's preview, easing a busy day; the switch in Edit tag and New tag,
   Undo, backups and reload. Both app files, fixed clock (Wed 2026-12-16). Run from the repo root: node tests/together_check.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/task-planner-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
const LONG = 'Upstairs bathrooms, bedrooms, the landing and the linen closet';

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T09:00:00')); await p.goto(`${base}/${page}`);
    await p.evaluate(() => {
      window.T0 = '2026-12-14';
      // Four upstairs tasks and four others, all due; more(d) changes the household; on = the switch.
      window.home = (more = () => {}, on = true) => {
        const d = emptyData(); d.settings.setupDone = true;
        d.groups = [touch({ id: 'up', name: 'Upstairs', weekly: true, together: on }), makeGroup('Kitchen')];
        for (let i = 1; i <= 4; i++) d.tasks.push(makeTask({ id: `u${i}`, name: `Up ${i}`, minutes: 5, tags: ['up'] }), makeTask({ id: `o${i}`, name: `Other ${i}`, minutes: 5 }));
        more(d); return d;
      };
      window.task = (d, id) => d.tasks.find(t => t.id === id);
      window.plan = (d, on = T0) => { d.week = makeWeekPlan(d, on); return d.week; };
      window.days = (w, ids = ['u1', 'u2', 'u3', 'u4'], from = 0) => ids.map(id => w.entries.filter(e => e.taskId === id && !e.skipped && e.day >= from).map(e => e.day).join('+') || '-').join();
      window.same = s => new Set(s.split(',')).size === 1 && !s.includes('-');
    });
    const run = async (name, fn) => { const r = await p.evaluate(fn); ok(r[0], `${T}: ${name} (${r.slice(1).map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' | ')})`); };

    await run('on: the four go on one day, off: they are spread', () => { const a = days(plan(home())), b = days(plan(home(undefined, false))); return [same(a) && !same(b), a, b]; });
    await run('the same tasks are planned either way', () => { const f = on => plan(home(undefined, on)).entries.map(e => e.taskId).sort().join(); return [f(true) === f(false), f(true)]; });
    await run('the other tasks stay off that day', () => { const w = plan(home()), u = days(w, ['u1']), o = days(w, ['o1', 'o2', 'o3', 'o4']); return [!o.split(',').includes(u), u, o]; });
    await run('they join a set-day one', () => { const w = plan(home(d => Object.assign(task(d, 'u1'), { kind: 'pinned', days: [3], pinnedDay: 3 }))); return [days(w) === '3,3,3,3', days(w)]; });
    await run('they join a dated one-time one', () => { const w = plan(home(d => d.tasks.push(makeTask({ id: 'x', name: 'Fix blind', repeats: false, dueDate: '2026-12-18', tags: ['up'] })))); return [days(w) === '4,4,4,4', days(w)]; });
    await run('two set days both keep their day', () => { const w = plan(home(d => { Object.assign(task(d, 'u1'), { kind: 'pinned', days: [1], pinnedDay: 1 }); Object.assign(task(d, 'u2'), { kind: 'pinned', days: [4], pinnedDay: 4 }); })), s = days(w); return [s.startsWith('1,4,') && same(s.slice(4)) && ['1', '4'].includes(s[4]), s]; });
    await run('one that may only go on Friday takes the rest along', () => { const w = plan(home(d => { task(d, 'u2').days = [4]; })); return [days(w) === '4,4,4,4', days(w)]; });
    await run('weekdays that can\'t meet: two and two', () => { const w = plan(home(d => { task(d, 'u1').days = task(d, 'u2').days = [1]; task(d, 'u3').days = task(d, 'u4').days = [4]; })); return [days(w) === '1,1,4,4', days(w)]; });
    await run('never on a day off or a trip day', () => { const w = plan(home(d => { d.settings.dayKinds = { weekly: {}, dates: { '2026-12-14': 'off' } }; d.events.push(touch({ id: 'e', kind: 'trip', name: 'Trip', date: '2026-12-15', endDate: '2026-12-17', repeat: 'none', repeatUntil: null, busy: null, guests: null, extraPrep: [], done: {} })); })); return [same(days(w)) && Number(days(w, ['u1'])) >= 4, days(w)]; });
    await run('a Busy day is skipped, even with a set-day one on it', () => { const w = plan(home(d => { Object.assign(task(d, 'u1'), { kind: 'pinned', days: [2], pinnedDay: 2 }); d.settings.dayKinds = { weekly: { 2: 'busy' }, dates: {} }; })), s = days(w); return [s[0] === '2' && same(s.slice(2)) && s[2] !== '2', s]; });
    await run('all days busy: still together', () => { const w = plan(home(d => { d.tasks = d.tasks.filter(t => t.id[0] === 'u'); d.tasks.forEach(t => { t.minutes = 10; }); d.settings.dayKinds = { weekly: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(x => [x, 'busy'])), dates: {} }; })); return [same(days(w)), days(w)]; });
    await run('a strict link keeps its day', () => { const w = plan(home(d => { d.tasks.push(makeTask({ id: 'l', name: 'Wash', kind: 'pinned', days: [1], pinnedDay: 1 })); task(d, 'u1').link = { taskId: 'l', roughly: false, days: 1, before: false }; })), s = days(w); return [s[0] === '2', s]; });
    await run('a Roughly link picks the upstairs day when it is near enough', () => { const w = plan(home(d => { d.tasks.push(makeTask({ id: 'l', name: 'Wash', kind: 'pinned', days: [3], pinnedDay: 3 })); Object.assign(task(d, 'u2'), { kind: 'pinned', days: [4], pinnedDay: 4 }); task(d, 'u1').link = { taskId: 'l', roughly: true, days: 0, before: false }; })); return [days(w) === '4,4,4,4', days(w)]; });
    await run('a Roughly link never goes too far for it', () => { const w = plan(home(d => { d.tasks.push(makeTask({ id: 'l', name: 'Wash', kind: 'pinned', days: [0], pinnedDay: 0 })); Object.assign(task(d, 'u2'), { kind: 'pinned', days: [4], pinnedDay: 4 }); task(d, 'u1').link = { taskId: 'l', roughly: true, days: 0, before: false }; })), s = days(w); return [s[0] !== '4' && s.slice(2) === '4,4,4', s]; });
    await run('someone else\'s upstairs tasks are their own bunch', () => { const w = plan(home(d => { d.people = [touch({ id: 'pa', name: 'Sam' })]; task(d, 'u3').who = task(d, 'u4').who = 'pa'; Object.assign(task(d, 'u1'), { kind: 'pinned', days: [5], pinnedDay: 5 }); })), s = days(w).split(','); return [s[0] === '5' && s[1] === '5' && s[2] === s[3] && s[2] !== '5', s]; });
    await run('one upstairs task alone is planned as before', () => { const m = d => { d.tasks = d.tasks.filter(t => !['u2', 'u3', 'u4'].includes(t.id)); }; const a = plan(home(m)), b = plan(home(m, false)), f = w => w.entries.map(e => e.taskId + e.day).join(); return [f(a) === f(b), f(a)]; });
    await run('steps of an upstairs task go along', () => { const w = plan(home(d => { task(d, 'u1').parts = makeTask({ parts: [{ name: 'a' }, { name: 'b' }] }).parts; })); const s = days(w); return [new Set(s.split(/[,+]/)).size === 1, s]; });
    await run('Must get done ones gather too, and get a spot past the budget', () => { const w = plan(home(d => { d.tasks.filter(t => t.id[0] === 'u').forEach(t => { t.mustDo = true; t.minutes = 90; }); })); return [same(days(w)), days(w)]; });
    // S292: steps with their own tag
    const STEPS = `const parts = f => makeTask({ parts: [{ name: 'Tubs' }, { name: 'Half bath' }] }).parts.map((p, i) => Object.assign(p, { id: 'b' + i, minutes: 5 }, f[i])), bath = (d, f, more = {}) => d.tasks.push(makeTask({ id: 'b', name: 'Bathrooms', minutes: 10, parts: parts(f), ...more })), at = (w, partId) => w.entries.filter(e => e.partId === partId && !e.skipped).map(e => e.day).join('+') || '-';`;
    const steps = (name, body) => run(name, `(() => { ${STEPS} ${body} })()`);
    await steps('S292: a step goes with its tag, the other step does not', `const tag = plan(home(d => bath(d, [{ tags: ['up'] }, {}]))), u = days(tag); return [same(u) && at(tag, 'b0') === u[0] && at(tag, 'b1') !== u[0], u, at(tag, 'b0'), at(tag, 'b1')];`);
    await steps('S292: it joins a set-day task with that tag', `const w = plan(home(d => { Object.assign(task(d, 'u1'), { kind: 'pinned', days: [5], pinnedDay: 5 }); bath(d, [{}, { tags: ['up'] }]); })); return [at(w, 'b1') === '5' && at(w, 'b0') !== '5', days(w), at(w, 'b0'), at(w, 'b1')];`);
    await steps('S292: a step without a tag follows its task, one with another goes there', `const w = plan(home(d => { d.groups.push(touch({ id: 'dn', name: 'Downstairs', together: true })); Object.assign(task(d, 'u1'), { kind: 'pinned', days: [5], pinnedDay: 5 }); Object.assign(task(d, 'o1'), { kind: 'pinned', days: [3], pinnedDay: 3, tags: ['dn'] }); bath(d, [{}, { tags: ['dn'] }], { tags: ['up'] }); })); return [at(w, 'b0') === '5' && at(w, 'b1') === '3', at(w, 'b0'), at(w, 'b1')];`);
    await steps('S292: a tag that plans nothing together leaves the step with its task', `const w = plan(home(d => { Object.assign(task(d, 'u1'), { kind: 'pinned', days: [5], pinnedDay: 5 }); bath(d, [{}, { tags: [d.groups[1].id] }], { tags: ['up'] }); })); return [at(w, 'b0') === '5' && at(w, 'b1') === '5', at(w, 'b0'), at(w, 'b1')];`);
    await steps('S292: with the switch off the tag changes nothing', `const f = w => w.entries.map(e => e.taskId + e.partId + e.day).join(); const a = plan(home(d => bath(d, [{ tags: ['up'] }, {}]), false)), b = plan(home(d => bath(d, [{}, {}]), false)); return [f(a) === f(b), f(a)];`);
    await steps('S292: set days come before the tag', `const w = plan(home(d => { Object.assign(task(d, 'u1'), { kind: 'pinned', days: [5], pinnedDay: 5 }); bath(d, [{ tags: ['up'] }, {}], { kind: 'pinned', days: [2], pinnedDay: 2 }); })); return [at(w, 'b0') === '2' && at(w, 'b1') === '2', at(w, 'b0'), at(w, 'b1')];`);
    await steps('S292: a strict link comes before the tag', `const w = plan(home(d => { Object.assign(task(d, 'u1'), { kind: 'pinned', days: [5], pinnedDay: 5 }); d.tasks.push(makeTask({ id: 'l', name: 'Wash', kind: 'pinned', days: [1], pinnedDay: 1 })); bath(d, [{ tags: ['up'] }, {}], { link: { taskId: 'l', roughly: false, days: 1, before: false } }); })); return [at(w, 'b0') === '2' && at(w, 'b1') === '2', at(w, 'b0'), at(w, 'b1')];`);
    await steps('S292: with her own day times', `const w = plan(home(d => { d.settings.dayTimes = { on: true, minutes: Array(7).fill(30) }; bath(d, [{ tags: ['up'] }, {}]); })), u = days(w); return [same(u) && at(w, 'b0') === u[0], u, at(w, 'b0'), at(w, 'b1')];`);
    await steps('S292: Split it up keeps the step\'s tag and note on its parts', `const d = home(d => { d.settings.dayTimes = { on: true, minutes: Array(7).fill(30) }; bath(d, [{ tags: ['up'], notes: 'n', minutes: 60 }, {}]); }); d.week = makeWeekPlan(d, T0); splitTask(d, 'b', T0); const p = task(d, 'b').parts; return [p.length === 3 && p.slice(0, 2).every(x => x.tags.join() === 'up' && x.notes === 'n') && !p[2].tags && new Set(p.map(x => x.id)).size === 3, p.map(x => x.name)];`);
    await run('two tags: the first one with the switch counts', () => { const w = plan(home(d => { d.groups.push(touch({ id: 'ba', name: 'Bath', together: true })); task(d, 'u1').tags = ['up', 'ba']; })); return [same(days(w)), days(w)]; });
    await run('Re-plan mid-week joins a line she moved by hand', () => { const d = home(); plan(d); const e = d.week.entries.find(x => x.taskId === 'u1'); rescheduleEntry(d, e.id, '2026-12-18', T0); d.week = replanWeek(d, d.week, '2026-12-16'); return [days(d.week, undefined, 2) === '4,4,4,4', days(d.week, undefined, 2)]; });
    await run('Re-plan keeps done ones and gathers the rest', () => { const d = home(); plan(d); const e = d.week.entries.find(x => x.taskId === 'u1'); Object.assign(e, { done: true, doneDate: '2026-12-14' }); task(d, 'u1').lastDone = '2026-12-14'; d.week = replanWeek(d, d.week, '2026-12-16'); const s = days(d.week, ['u2', 'u3', 'u4'], 2); return [same(s), s]; });
    await run('next week\'s preview gathers them too', () => { const d = home(); plan(d); const w = previewNextWeek(d, '2026-12-16'), s = days(w); return [same(s), s]; });
    await run('a busy day added later moves them to one day', () => { const d = home(); plan(d, '2026-12-16'); const at = d.week.entries.find(x => x.taskId === 'u1').day; d.events.push(touch({ id: 'b', kind: 'busy', name: 'Out', date: addDays(T0, at), endDate: addDays(T0, at), repeat: 'none', repeatUntil: null, busy: 'day', guests: null, extraPrep: [], done: {} })); const b = busyMinutesOn(d, addDays(T0, at)), before = days(d.week); easeBusyDays(d, '2026-12-16'); const s = days(d.week); return [same(before) && same(s) && s !== before, String(b), before, s]; });
    await run('they sit next to each other on the card', () => { const d = home(x => { for (let i = 1; i <= 4; i++) Object.assign(task(x, `o${i}`), { kind: 'pinned', days: [3], pinnedDay: 3 }); Object.assign(task(x, 'u1'), { kind: 'pinned', days: [3], pinnedDay: 3 }); }); plan(d); const o = dayEntries(d, 3).map(e => e.taskId[0]).join(''); return [/^o*u+o*$/.test(o) && o.includes('uuuu'), o]; });

    // The switch, in the real windows.
    await p.evaluate(l => { const d = home(undefined, false); d.groups[0].name = l; plan(d, '2026-12-16'); saveQuietly(x => { Object.assign(x, d); }); renderView(); }, LONG);
    const top = () => p.locator('.form-dialog').last();
    const openTags = async () => { await p.click('#settings'); await p.click('#settingsPanel > details[data-settings-group=lists] > summary'); await p.click('[data-master-list=tags]'); await p.waitForTimeout(120); };
    const on = () => p.evaluate(() => !!appData.groups.find(g => g.id === 'up').together);
    await openTags(); await p.click('[data-group-row=up]'); await p.waitForTimeout(120);
    ok(!(await top().locator('[data-field=together]').isChecked()), `${T}: the switch starts off`);
    await top().locator('.switch-option').click(); await p.screenshot({ path: `${shots}/${T}-together-edit-360.png` });
    await top().locator('[aria-label=Cancel]').click(); await p.waitForTimeout(80); ok(!(await on()), `${T}: X leaves it off`);
    await p.click('[data-group-row=up]'); await top().locator('.switch-option').click(); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(120);
    ok(await on() && (await p.textContent('[data-group-row=up]')).endsWith('Planned together'), `${T}: saved, and the list says so`);
    await p.click('.group-pick-add'); await top().locator('[data-field=name]').fill('Garage'); await top().locator('.switch-option').click(); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => appData.groups.find(g => g.name === 'Garage').together === true), `${T}: New tag can start with it on`);
    await p.screenshot({ path: `${shots}/${T}-together-list-360.png` });
    ok(await p.evaluate(() => [...document.querySelectorAll('.form-dialog-body')].every(b => b.scrollWidth <= b.clientWidth + 1)), `${T}: a long tag name fits`);
    await p.$eval('.form-dialog [aria-label=Cancel]', b => b.click()); await p.goBack(); await p.waitForTimeout(100);
    await p.click('#undo'); await p.click('#undo'); ok(!(await on()), `${T}: Undo turns it off`); await p.click('#redo'); ok(await on(), `${T}: Redo turns it on`);
    await p.evaluate(() => { showView('week'); replan(); }); await p.waitForTimeout(100);
    ok(await p.evaluate(() => same(days(appData.week, undefined, 2))), `${T}: Re-plan on This Week gathers them`);
    await p.screenshot({ path: `${shots}/${T}-together-week-360.png` });
    ok(await p.evaluate(() => readBackupText(JSON.stringify({ app: 'task-planner', version: 1, exportedAt: '2026-12-01T00:00:00Z', data: appData })).groups.find(g => g.id === 'up').together === true), `${T}: a backup keeps the switch`);
    await p.reload(); ok(await on(), `${T}: survives reload`);
    ok(!errors.length, `${T}: no errors (${errors})`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
