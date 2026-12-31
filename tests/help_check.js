/* Help (S77): the ? opens help for the page she is on, the other pages' help opens in the same window, Back and X close it,
   nothing is saved, and every button or label the help names is still in the app. Run from the repo root: node tests/help_check.js */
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
  // Words the help uses for things on screen: each must still be in the app's own files (not help.js).
  const app = fs.readdirSync(`${root}/js`).filter(f => f !== 'help.js').map(f => fs.readFileSync(`${root}/js/${f}`, 'utf8')).join('\n');
  const words = ['I have a few minutes', 'Spread these out', 'Coming up', 'Meal prep', 'Repeats', 'Create packing list', 'Daily tasks', 'How often', 'Last done', 'Resume', 'About every', 'On set days', 'Exactly every', 'Quick add', 'All tasks', 'To-do list', 'To buy', 'Reset all', 'Master list', 'Trip prep', 'People', 'Master lists', 'Display', 'Backups'];
  const help = fs.readFileSync(`${root}/js/help.js`, 'utf8');
  for (const w of words) ok(app.includes(w) && help.includes(w), `'${w}' is in the help and in the app`);
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', '');
    for (const width of [320, 360]) {
      const ctx = await browser.newContext({ viewport: { width, height: 640 }, deviceScaleFactor: width === 360 ? 2 : 1 }); const p = await ctx.newPage();
      const errors = []; p.on('pageerror', e => errors.push(e.message));
      await p.goto(`${base}/${page}`); await p.click('[data-action=starter]'); await p.waitForTimeout(100);
      const tag = `${T} @${width}`, title = () => p.locator('.form-dialog-title').textContent(), open = () => p.locator('.form-dialog').count();
      const line = await p.evaluate(() => [...document.querySelectorAll('#topActions > .iconbtn, #topActions > .app-version')].map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }));
      ok(line.length === 7 && new Set(line).size === 1, `${tag}: six buttons and the version sit on one line`);
      if (width === 360) await p.screenshot({ path: `${shots}/${T}-help-topbar-360.png` });
      const saved = () => p.evaluate(() => JSON.stringify([appData.changedAt, undoStack.length]));
      for (const [id, want, go] of [['today', 'Today help', () => p.click('#bottomNav [data-view=today]')], ['week', 'This Week help', () => p.click('[data-view=week]')], ['tasks', 'Tasks help', () => p.click('[data-view=tasks]')],
        ['restock', 'Restock help', () => p.click('[data-view=restock]')], ['packing', 'Packing help', () => p.evaluate(() => openPacking())], ['notes', 'Notes help', () => p.click('#notes')], ['settings', 'Settings and backups help', () => p.click('#settings')]]) {
        await go(); await p.waitForTimeout(80); const was = await saved();
        await p.click('#help'); await p.waitForTimeout(60);
        ok(await title() === want, `${tag}: ? on ${id} opens ${want}`);
        ok(await p.evaluate(() => { const b = document.querySelector('.help-body'), x = document.querySelector('.form-dialog-actions').getBoundingClientRect(); return b.scrollWidth <= b.clientWidth && x.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; }), `${tag}: ${id} fits the width, the X stays on screen`);
        ok(await p.locator('.help-more [data-help]').count() === 6 && await p.locator(`.help-more [data-help=${id}]`).count() === 0, `${tag}: ${id} lists the other six pages`);
        if (width === 360) { await p.screenshot({ path: `${shots}/${T}-help-${id}-360.png` }); await p.evaluate(() => { const b = document.querySelector('.help-body'); b.scrollTop = b.scrollHeight; }); await p.screenshot({ path: `${shots}/${T}-help-${id}-end-360.png` }); }
        await p.goBack(); await p.waitForTimeout(60);
        ok(await open() === 0 && await saved() === was, `${tag}: Back closes it, nothing saved`);
        if (id === 'settings') { ok(await p.isVisible('#settingsPanel'), `${tag}: Settings is still open behind it`); await p.click('#settingsDone'); await p.waitForTimeout(60); }
      }
      await p.click('#bottomNav [data-view=today]'); await p.click('#help'); await p.waitForTimeout(60);
      const h = () => p.locator('.form-dialog-panel').evaluate(e => e.offsetHeight), h0 = await h();
      for (const [id, want] of [['restock', 'Restock help'], ['week', 'This Week help'], ['today', 'Today help']]) {
        await p.click(`.help-more [data-help=${id}]`); await p.waitForTimeout(40);
        ok(await title() === want && await p.evaluate(() => document.querySelector('.help-body').scrollTop) === 0 && await h() >= h0, `${tag}: ${want} opens in the same window, from its top, no smaller`);
      }
      await p.goBack(); await p.waitForTimeout(60); ok(await open() === 0, `${tag}: one Back closes help after looking at other pages`);
      await p.click('#help'); await p.click('[data-dialog-act=cancel]'); await p.waitForTimeout(60); ok(await open() === 0 && await p.locator('.view-page-title').first().textContent() === 'Today', `${tag}: X closes it, still on Today`);
      await p.evaluate(() => commitChange('Text size', d => { d.settings.textSize = 'extra'; })); await p.click('#help'); await p.waitForTimeout(60);
      ok(await p.evaluate(() => { const b = document.querySelector('.help-body'); return b.scrollWidth <= b.clientWidth; }), `${tag}: Extra Large text fits`);
      if (width === 360) await p.screenshot({ path: `${shots}/${T}-help-extra-360.png` });
      ok(!errors.length, `${tag}: no errors ${errors.join()}`); await ctx.close();
    }
    // S80: every button drawn in the help is a real button with that name and that icon, read from the live pages.
    {
      const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } }); const p = await ctx.newPage(), seen = {}; p.setDefaultTimeout(5000); await p.addInitScript(() => addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '.undo-toast{pointer-events:none}'; document.head.append(st); }));   // messages show over the top bar
      const closeAll = async () => { await p.waitForTimeout(120); while (await p.locator('.form-dialog').count()) { await p.locator('[data-dialog-act=save]').last().click(); await p.waitForTimeout(100); } };
      await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
      const look = async where => { await p.waitForTimeout(60); (seen[where] ||= []).push(...await p.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent || getComputedStyle(b).position === 'fixed' || b.closest('#bottomNav,#timerBar,#selectionBar')).map(b => ({ art: b.querySelector('svg')?.innerHTML || '', names: [b.textContent.trim(), b.title, b.getAttribute('aria-label') || ''] })).filter(x => x.art))); };
      await p.evaluate(() => commitChange('t', d => {
        d.people.push(touch({ id: 'pa', name: 'Ana' }), touch({ id: 'pb', name: 'Ben' }));
        d.week.entries = [newEntry({ taskId: d.tasks.find(t => isRepeating(t) && t.kind === 'turn').id, day: todayIndex(todayString()) })];
        d.tasks.push(touch(makeTask({ name: 'One off', minutes: 5, repeats: false })));
        const start = addDays(todayString(), 3); d.events.push(touch({ id: 'trip1', kind: 'trip', name: 'Lake', date: start, endDate: addDays(start, 2) }));
      }));
      await p.click('#bottomNav [data-view=today]'); await look('today'); await p.click('#packing'); await look('today'); await p.evaluate(() => { tapSuitcase(); showView('today'); }); await p.waitForTimeout(100); await closeAll(); await p.click('[data-today-tip] .tip-x'); await look('today');
      await p.click('[data-action=timer]'); await look('today'); await p.click('[data-timer=cancel]');
      await p.click('[data-view=week]'); await look('week'); await p.locator('.plan-task-toggle').first().click(); await look('week');
      await p.click('[data-view=tasks]'); await p.click('[data-tab=groups]'); await p.fill('.tl-search', 'One off'); await p.locator('.task-toggle').first().click(); await look('tasks'); await p.click('[data-action=task-settings]'); await look('tasks'); await p.goBack(); await p.waitForTimeout(150);
      await p.click('[data-tab=all]'); await p.locator('.tl-check').first().check(); await look('tasks'); await p.click('[data-action=tl-deselect-all]');
      await p.click('[data-view=restock]'); await p.click('[data-action=starter-supplies]'); await look('restock');
      await p.evaluate(() => openPacking()); await closeAll();
      await p.evaluate(() => { const t = viewTrip(); commitChange('t', d => { const e = d.events.find(x => x.id === t.event.id); e.packing = { [t.start]: touch({ people: ['pa', 'pb'], daily: 1, items: d.packItems.slice(0, 3).map(i => ({ id: 'e' + i.id, itemId: i.id, name: i.name })) }) }; }); });
      await closeAll(); await look('packing'); await p.evaluate(() => openTripTab('organize')); await p.waitForTimeout(80); await closeAll(); await look('packing');
      await p.evaluate(() => { const t = viewTrip(), i = appData.packItems[0]; setOnTrip(t, [i.id], true); tripScreen.setOpen = new Set([i.sectionId || 'other']); renderView(); }); await look('packing');
      await p.evaluate(() => { commitChange('t', d => { d.notes.push(touch({ id: 'nt', title: 'Paint', text: 'Pale Oak' })); }); showView('notes'); openNote('nt'); }); await look('notes'); await p.goBack(); await p.waitForTimeout(120);
      await p.evaluate(() => showView('today')); await p.waitForTimeout(120); await p.click('#settings'); await look('settings');
      const rows = await p.evaluate(() => { const art = k => { const t = document.createElement('div'); t.innerHTML = icon(k); return t.firstChild.innerHTML; };
        return HELP_PAGES.flatMap(pg => pg.items.flatMap(([, , list]) => (list || []).map(([ic, name]) => ({ page: pg.id, name, known: !!ICONS[ic], art: art(ic) })))); });
      ok(rows.length > 35, `${T}: ${rows.length} button rows in the help`);
      for (const r of rows) ok(r.known && (seen[r.page] || []).some(b => b.art === r.art && b.names.some(n => n === r.name || n.startsWith(r.name))), `${T}: ${r.page} has a '${r.name}' button with the help's icon`);
      const inline = await p.evaluate(() => HELP_PAGES.flatMap(pg => [pg.intro, ...pg.items.flatMap(([, text, list]) => [text, ...(list || []).map(x => x[2])])]).flatMap(t => [...t.matchAll(/\{(\w+)\}/g)].map(m => m[1])).concat(HELP_PAGES.flatMap(pg => pg.items.map(i => i[3]).filter(Boolean))).filter(k => !ICONS[k]));
      ok(!inline.length, `${T}: every icon inside the help's sentences exists ${inline.join()}`); await ctx.close();
    }
    // Before any tasks: help still opens.
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 } }); const p = await ctx.newPage(); await p.goto(`${base}/${page}`); await p.click('#help'); ok(await p.isVisible('.help-body'), `${T}: help opens on the welcome screen`); await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASS'); process.exit(failures ? 1 : 0);
})();
