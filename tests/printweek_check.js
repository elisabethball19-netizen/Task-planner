/* Print this week (O22, js/printweek.js), both app files: the printer beside This Week's title, X and Back print nothing, all three layouts for
   this week and next as Letter and A4 PDFs, done tasks ticked, trips and company, daily tasks, meals and prep from Meal Rotation's hand-off,
   crowded weeks with nothing cut off, choices remembered without an Undo step, and the steps when no print screen opens.
   Run from the repo root: node tests/printweek_check.js   Shots and PDFs in /tmp/printweek-shots. */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..'), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const shots = '/tmp/printweek-shots'; fs.mkdirSync(shots, { recursive: true });
let failures = 0; const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
const LONG = 'Wipe down every shelf of the tall bookshelf in the homeschool room, including the very top one';
// Monday Dec 14 to Sunday Dec 27 2026
const dates = Array.from({ length: 14 }, (_, i) => `2026-12-${14 + i}`);
const handoff = { app: 'meal-rotation', version: 1, writtenAt: '2026-12-16T15:00:00Z', today: '2026-12-16', todos: [], upcoming: [], meals: [],
  print: { from: dates[0], to: dates[13], meals: dates.map((date, i) => ({ date, planId: 'a', plan: 'Dinner', mealId: String(i), name: `Dinner number ${i}`, sides: i ? [] : ['Green salad'] })), todos: [{ due: '2026-12-17', text: 'Thaw chicken (for Fri)', done: false }] } };

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  const check = async (file, width) => {
    const tag = `${file} @${width}`, key = file === 'test.html' ? 'mealRotationTestSandboxV1:sharedHandoffV1:mealTodos' : 'sharedHandoffV1:mealTodos';
    const ctx = await browser.newContext({ viewport: { width, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', timezoneId: 'America/Boise' });
    await ctx.addInitScript(() => { window.printed = 0; window.print = () => { printed++; if (!window.noScreen) dispatchEvent(new Event('beforeprint')); }; });
    const p = await ctx.newPage(); p.setDefaultTimeout(5000); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T16:00:00Z')); await p.goto(`${base}/${file}`);
    ok(await p.locator('[data-action=print-week]').count() === 0, `${tag} no printer before there is a week`);
    await p.getByText('Add starter tasks').click(); await p.evaluate(() => { showView('week'); document.querySelector('.undo-toast')?.remove(); }); await p.waitForTimeout(150);
    const opener = p.locator('[data-action=print-week]'), panel = p.locator('.form-dialog-panel'), go = p.locator('[data-dialog-act=save]'), title = await p.title();
    const cut = () => p.evaluate(() => [...document.querySelectorAll('.pw-in,.pw-half')].filter(e => e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2).length);
    // every box is level with the first line of its text, also when the text wraps (S84)
    const level = async () => { await p.setViewportSize({ width: 816, height: 1056 }); await p.emulateMedia({ media: 'print' }); const all = await p.evaluate(() => [...document.querySelectorAll('#printWeek .pw-box')].map(b=>{let t=b.nextElementSibling;if(b.parentElement.matches('.pw-daily')){t=b;while(t.tagName!=='DIV')t=t.previousElementSibling}if(!t||!t.textContent.trim())return null;const r=document.createRange();r.selectNodeContents(t);const l=r.getClientRects()[0],x=b.getBoundingClientRect(),side=!!b.closest('.pw-side'),mid=o=>side?o.left+o.width/2:o.top+o.height/2,h=side?l.width:l.height,all=t.getBoundingClientRect();return {off:Math.abs(mid(x)-mid(l))/h,wraps:(side?all.width:all.height)>h*1.6}}).filter(Boolean)); await p.emulateMedia({ media: null }); await p.setViewportSize({ width, height: 740 }); return all.some(x => x.wraps) && all.every(x => x.off < .13); };
    const text = () => p.locator('#printWeek').textContent(), pages = () => p.locator('.pw-page').count();
    const pdf = async (name, format, landscape = false) => { const f = `${shots}/${file}-${width}-${name}-${format}.pdf`; await p.pdf({ path: f, format, landscape }); return (fs.readFileSync(f, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length; };
    const done = async () => { await p.waitForTimeout(500); await p.mouse.click(width / 2, 3); };
    const ask = async (layout, week = 0, daily = true, meals = null) => {
      await opener.tap(); await p.locator(`input[name=printWeek][value="${week}"]`).check(); await p.locator(`input[value=${layout}]`).check(); await p.locator('[data-print=daily]').setChecked(daily);
      if (meals !== null) await p.locator('[data-print=meals]').setChecked(meals); await go.tap(); await p.waitForSelector('#printWeek', { state: 'attached' }); await p.waitForTimeout(80);
    };
    const row = await p.evaluate(() => { const b = [...document.querySelectorAll('.page-title-row .iconbtn')].map(x => x.getBoundingClientRect()), h = document.querySelector('.view-page-title'); return { n: b.length, line: new Set(b.map(r => r.top)).size, title: h.scrollWidth <= h.clientWidth && h.offsetHeight < 40, side: document.documentElement.scrollWidth <= innerWidth }; });
    ok(row.n === 3 && row.line === 1 && row.side && (row.title || width === 320), `${tag} the printer sits level between Re-plan and Plan ahead ${JSON.stringify(row)}`);
    await p.screenshot({ path: `${shots}/${file}-${width}-page.png` });
    await opener.tap(); ok(await p.locator('[data-print=meals]').count() === 0, `${tag} no meals switch without Meal Rotation`);
    await p.locator('[data-dialog-act=cancel]').tap(); await p.waitForTimeout(150); await opener.tap(); await p.goBack(); await p.waitForTimeout(150);
    ok(await panel.count() === 0 && await p.evaluate(() => printed) === 0 && await opener.count() === 1, `${tag} X and Back print nothing`);

    // Tasks alone; a done one is ticked
    const first = await p.evaluate(() => { const e = appData.week.entries.find(x => x.day === 2); entryDone(e.id); document.querySelector('.undo-toast')?.remove(); return entryName(appData, e); });
    const undo = await p.evaluate(() => document.getElementById('undo').className + JSON.stringify(appData.week));
    for (const layout of ['list', 'grid', 'half']) for (const week of [0, 1]) {
      await ask(layout, week); const words = await text(), want = await p.evaluate(w => { const d = printWeekData(w, {}); return { names: d.days.flatMap(x => x.tasks.map(t => t.text)), daily: d.daily.map(t => t.name), days: d.days.map(x => x.name.slice(0, 3)) }; }, week);
      const n = [await pages(), await pdf(`${layout}-${week}`, 'Letter'), await pdf(`${layout}-${week}`, 'A4'), await pdf(`${layout}-${week}-turned`, 'Letter', true)];
      ok(words.includes(week ? 'Next week’s tasks' : 'This week’s tasks') && want.names.length > 4 && [...want.names, ...want.daily, ...want.days].every(x => words.includes(x)) && n.every(x => x === 1) && await cut() === 0, `${tag} ${layout}, ${week ? 'next' : 'this'} week: every task on one page ${n}`);
      if (!week) ok(await p.locator('.pw-box.on').count() === 1, `${tag} ${layout} ticks what is done (${first})`);
      await done(); ok(await p.locator('#printWeek,#printWeekStyle').count() === 0 && await p.title() === title, `${tag} ${layout} cleared at the next tap`);
    }
    ok(await p.evaluate(() => document.getElementById('undo').className + JSON.stringify(appData.week)) === undo, `${tag} printing changes nothing and adds no Undo step`);
    await opener.tap(); ok(await p.locator('input[value=half]').isChecked(), `${tag} the layout is remembered`); await p.goBack(); await p.waitForTimeout(100);
    await ask('list', 0, false); ok(!(await text()).includes('Daily tasks'), `${tag} daily tasks can be left out`); await done();

    // Meals, prep, company and a trip
    await p.evaluate(([k, h]) => localStorage.setItem(k, JSON.stringify(h)), [key, handoff]);
    await p.evaluate(() => commitChange('t', d => { d.events.push({ ...JSON.parse(JSON.stringify({ id: 'ev1', kind: 'company', name: 'Grandma & Grandpa', date: '2026-12-18', endDate: '2026-12-19', prep: [], changedAt: 1 })) }); }));
    await opener.tap(); await p.waitForTimeout(100); await p.screenshot({ path: `${shots}/${file}-${width}-window.png` }); const box = await panel.boundingBox(); ok(box.y >= 0 && box.y + box.height <= 740, `${tag} the window fits`); await p.goBack(); await p.waitForTimeout(100);
    for (const layout of ['list', 'grid', 'half']) {
      await ask(layout, 0, true, true); const words = await text();
      ok(['Dinner number 0', 'Green salad', 'Dinner number 6', 'Thaw chicken (for Fri)', 'Company: Grandma & Grandpa'].every(x => words.includes(x)) && !words.includes('Dinner number 7') && !words.includes('tasks Dec') && await cut() === 0 && await pdf(`both-${layout}`, 'Letter') === 1, `${tag} ${layout} with meals, prep and company on one page`);
      await done();
    }
    await ask('list', 1, true, true); ok((await text()).includes('Dinner number 13') && !(await text()).includes('Dinner number 6'), `${tag} next week has next week's meals`); await done();
    await ask('grid', 0, true, false); ok(!(await text()).includes('Dinner number') && !(await text()).includes('Thaw chicken'), `${tag} meals can be left out`); await done();

    // Crowded: nothing is cut off
    for (const layout of ['list', 'grid', 'half']) {
      await p.evaluate(([layout, LONG]) => { const d = printWeekData(0, { layout }); d.days.forEach((x, i) => { x.tasks = Array.from({ length: i === 2 ? 25 : 8 }, (_, j) => ({ text: `${LONG} ${i}-${j}`, note: '10 min' })); }); d.daily = [{ name: LONG, days: Array(7).fill(true) }]; printWeek(d, () => {}); }, [layout, LONG]);
      await p.waitForTimeout(80); const words = await text(), n = await pages(); ok([0, 1, 2, 3, 4, 5, 6].every(i => words.includes(`${LONG} ${i}-7`)) && words.includes('2-24') && await cut() === 0 && await pdf(`crowded-${layout}`, 'Letter') === n, `${tag} ${layout}, crowded week: all of it, ${n} pages`); ok(await level(), `${tag} ${layout}: boxes level with the first line`); await done(); await done();
    }
    // S86: a trip's packing list
    await p.evaluate(() => { const start = addDays(todayString(), 3); commitChange('seed', d => { ensurePackSetup(d); d.settings.packStarters = true;
      d.people = [['p1', 'Ann'], ['p2', 'Ben'], ['p3', 'Cleo']].map(([id, name]) => touch({ id, name })); const sec = n => d.packSections.find(s => s.name === n).id, all = ['p1', 'p2', 'p3'];
      const items = [['Socks', 'Clothes', all, 3, { gotBy: { p1: 3, p2: 1 } }], ['Hats', 'Clothes', all, 2, {}], ['Boots', 'Clothes', ['p1'], null, {}], ['Toothpaste', 'Toiletries', [], null, { got: 1 }], ['Plates', 'Gear', [], 6, { got: 2 }], ['Waterproof hiking trousers with the good braces and a spare belt', 'Gear', [], null, {}]];
      const list = items.map(([name, s, who, count, more], i) => { const id = 'pw' + i; d.packItems.push(touch({ id, name, sectionId: sec(s), daily: false, who })); return { id: 'pe' + i, itemId: id, name: '', count, got: 0, gotBy: {}, ...more }; });
      d.events.push(touch({ id: 'tPrint', kind: 'trip', name: 'Lakeside', date: start, endDate: addDays(start, 2), repeat: 'none', done: {}, extraPrep: [], packing: { [start]: { typeId: null, items: list, autoPack: false } } })); });
      openTripPage('tPrint'); document.querySelector('.undo-toast')?.remove(); });
    await p.waitForTimeout(200); const packBefore = await p.evaluate(() => JSON.stringify(appData)), printer = p.locator('[data-trip-action=print]');
    const spots = await p.evaluate(() => [...document.querySelectorAll('.trip-title-row .iconbtn svg')].map(x => { const b = x.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, b.width]; }));
    ok(spots.length === 2 && spots[0][1] === spots[1][1] && spots[1][0] - spots[0][0] === 46 && spots[1][0] < width, `${tag} the packing printer sits level with the filter`);
    const askPack = async (bag, left = true) => { await printer.tap(); await p.locator(`input[name=printBag][value="${bag}"]`).check(); await p.locator('[data-print=left]').setChecked(left); await go.tap(); await p.waitForTimeout(400); return text(); };
    await printer.tap(); await p.screenshot({ path: `${shots}/${file}-${width}-pack-window.png` }); await p.goBack(); await p.waitForTimeout(150); ok(await panel.count() === 0 && await p.locator('#printWeek').count() === 0 && await p.evaluate(() => currentView) === 'trip', `${tag} Back closes the packing window and prints nothing`);
    let words = await askPack('all'); ok(['Lakeside packing list', 'Socks Ben 2, Cleo 3', 'Hats × 2 each everyone', 'Boots Ann', 'Plates × 4', 'Also pack'].every(x => words.includes(x)) && !words.includes('Toothpaste') && !words.includes('Notes') && await pages() === 1 && await cut() === 0 && await level() && await pdf('pack-all', 'Letter') === 1 && await pdf('pack-all', 'A4') === 1, `${tag} only what is left, with amounts and names`); await done();
    words = await askPack('all', false); ok(['Socks × 3 each everyone', 'Toothpaste', 'Plates × 6'].every(x => words.includes(x)) && await p.locator('.pw-box.on').count() === 1, `${tag} everything, packed things ticked`); await done();
    words = await askPack('each'); ok(await pages() === 4 && ['Lakeside: Ann’s bag', 'Lakeside: Ben’s bag', 'Lakeside: Cleo’s bag', 'Lakeside: shared things', 'Socks × 2'].every(x => words.includes(x)) && await pdf('pack-each', 'Letter') === 4, `${tag} a page for each person and the shared things`); await done();
    words = await askPack('p1'); ok(words.includes('Boots') && words.includes('Hats × 2') && !words.includes('Socks') && !words.includes('Plates') && await pages() === 1, `${tag} one person's bag`); await done();
    ok(await p.evaluate(() => JSON.stringify(appData)) === packBefore, `${tag} printing changes nothing on the list`);
    await p.evaluate(() => { const t = viewTrip(), d = printPackData(t.event, t.start, {}); d.shop[0].sections = Array.from({ length: 8 }, (_, i) => ({ name: 'Section ' + i, items: Array.from({ length: 45 }, (_, j) => ({ text: `Thing ${i}-${j}${j % 9 ? '' : ' with a very long name that takes more than one line'}`, note: j % 5 ? '' : 'everyone' })) })); printWeek(d, () => {}); });
    words = await text(); const n360 = await pages(); ok(Array.from({ length: 360 }, (_, i) => `Thing ${Math.floor(i / 45)}-${i % 45}`).every(x => words.includes(x)) && n360 <= 4 && await cut() === 0 && await level() && await pdf('pack-360', 'Letter') === n360 && await pdf('pack-360', 'A4') === n360, `${tag} 360 things on ${n360} pages, nothing cut off`); await done(); await done();
    await p.evaluate(() => { commitChange('all', d => { for (const x of Object.values(d.events.find(e => e.id === 'tPrint').packing)[0].items) { x.got = 9; x.gotBy = { p1: 9, p2: 9, p3: 9 }; } }); renderView(); document.querySelector('.undo-toast')?.remove(); });
    await printer.tap(); await go.tap(); ok((await p.locator('.form-dialog-error').textContent()) === 'Everything here is packed.' && await panel.count() === 1, `${tag} nothing left says so`); await p.locator('[data-dialog-act=cancel]').tap(); await p.waitForTimeout(150);
    await p.evaluate(() => { showView('week'); }); await p.waitForTimeout(150);
    // The phone never opens its print screen
    await p.evaluate(() => { window.noScreen = 1; }); await ask('list'); await p.waitForSelector('[data-print-help]'); await p.waitForTimeout(100); await p.screenshot({ path: `${shots}/${file}-${width}-steps.png` });
    await p.getByText('In a browser').tap(); ok(await p.locator('#printWeek').count() === 1, `${tag} the steps show and the pages wait`);
    await p.locator('[data-dialog-act=cancel]').tap(); await done(); ok(await p.locator('#printWeek,[data-print-help]').count() === 0, `${tag} closing the steps clears the pages`);
    ok(!errors.length, `${tag} no page errors ${errors}`); await ctx.close();
  };
  for (const w of [360, 320]) await Promise.all(['index.html', 'test.html'].map(f => check(f, w)));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
