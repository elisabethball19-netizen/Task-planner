/* Settings > Master lists (her ask 2026-12-20: reach and edit every master list from Settings): the master packing
   list, Trip prep and Before company comes open from Settings; the prep list window adds, edits and deletes
   prep tasks and the Can't wait / Keep doing switches; Save is one Undo step (Redo too), X and Back change nothing;
   the trip editor shows the same list; Back closes the window, then Settings. Both app files at 360px.
   Run from the repo root: node tests/masterlists_check.js */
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
  for (const page of ['index.html', 'test.html']) {
    const T = page.replace('.html', '');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00'));
    await p.goto(`${base}/${page}`);
    await p.click('[data-action=starter]');
    const rows = () => p.locator('#masterListsSlot [data-master-list]').allTextContents();
    const top = () => p.locator('.form-dialog').last();
    const trip = () => p.evaluate(() => prepListFor(appData, 'trip'));
    await p.click('#settings');
    const groups = await p.locator('#settingsPanel > details > summary').allTextContents();
    ok(groups.map(g => g.trim()).join('|') === 'Today|This Week|Weather|People|Master lists|Display|Backups', `${T}: Master lists sits after People (${groups.map(g => g.trim()).join(', ')})`);
    await p.locator('[data-settings-group=lists] > summary').click();
    ok((await rows()).join('|') === 'Master packing list · 0 items|Trip prep · 7 prep tasks|Before company comes · 3 prep tasks|Birthday prep · 4 prep tasks|Tags · 9 tags', `${T}: five rows with counts (Tags since v151) (${(await rows()).join(' / ')})`);
    await p.screenshot({ path: `${shots}/${T}-settings-master-lists-360.png` });
    // Master packing list
    await p.click('[data-master-list=packing]');
    ok(await top().locator('.form-dialog-title').textContent() === 'Master packing list', `${T}: the packing row opens the Master packing list`);
    await p.goBack(); await p.waitForTimeout(150);
    ok(await p.locator('.form-dialog').count() === 0 && await p.locator('#settingsPanel').isVisible(), `${T}: Back closes the window and leaves Settings open`);
    // S113: the lists' sections start closed, flat like the Master grocery list
    const unfold = async () => { ok(await top().locator('[data-prep-fold][aria-expanded=true]').count() === 0, `${T}: sections start closed`); for (const b of await top().locator('[data-prep-fold]').all()) await b.click(); await p.waitForTimeout(60); };
    // v126 (her pick 2026-12-21 3:07 PM): a new master list starts filled with the starter items and kinds, no Undo step
    const st = await p.evaluate(() => [appData.packItems.length, appData.packItems.filter(i => i.always).length, appData.tripTypes.map(t => t.name).join(), undoStack.length, !!appData.settings.packStarters]);
    ok(st[0] > 80 && st[1] > 20 && st[2] === 'Beach,Business,Camping,International,Road trip,Snow trip,Visiting family,Weekend away' && st[4], `${T}: the first look fills a new master list: ${st[0]} items (${st[1]} Every trip), 8 starter kinds`);
    ok((await rows())[0] === `Master packing list · ${st[0]} items`, `${T}: the row counts them`);
    await p.click('[data-master-list=packing]'); await p.waitForTimeout(80); await p.goBack(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => appData.packItems.length) === st[0], `${T}: opening it again adds nothing`);
    await p.evaluate(() => commitChange('clear for the checks below', d => { d.packItems = []; d.tripTypes = []; }));
    await p.click('[data-master-list=packing]'); await p.waitForTimeout(80); await p.goBack(); await p.waitForTimeout(120);
    ok(await p.evaluate(() => appData.packItems.length) === 0, `${T}: once she has cleared it, it stays empty`);
    // S40: sections fold like Meal Rotation's Master grocery list, all closed at first; + opens its section
    await p.evaluate(() => commitChange('Add to master packing list', d => { const c = packSections(d)[0]; for (const n of ['Socks', 'Belt']) d.packItems.push(touch({ id: newId(), name: n, sectionId: c.id, who: [] })); }));
    await p.click('[data-master-list=packing]'); await p.waitForTimeout(80);
    const heads = await top().locator('.pack-fold-toggle').allTextContents();
    ok(heads[0] === 'Clothes2 items' && heads[1] === 'ToiletriesNo items yet' && await top().locator('.prep-line[data-item-id]').count() === 0, `${T}: sections start closed with a count (${heads.slice(0, 2).join(' / ')})`);
    await top().locator('.pack-fold-chevbtn').first().click();
    ok((await top().locator('.prep-line[data-item-id]').allTextContents()).join('|') === 'Belt|Socks' && await top().locator('.pack-fold-chevbtn').first().getAttribute('aria-expanded') === 'true' && await top().locator('.pack-fold-head .pack-section-edit').count() === 1, `${T}: the arrow opens a section: its items A to Z, and a rename pencil on its header`);
    const turned = await top().locator('.pack-fold-chevron').first().evaluate(e => getComputedStyle(e).transform);
    ok(turned !== 'none', `${T}: the arrow turns down when open`);
    await p.screenshot({ path: `${shots}/${T}-master-packing-folds-360.png` });
    await top().locator('.pack-fold-toggle').first().click();
    ok(await top().locator('.prep-line[data-item-id]').count() === 0, `${T}: tapping the name closes it again`);
    await top().locator('[data-action=add-item]').nth(1).click(); await top().locator('[data-field=names]').fill('Toothbrush'); await top().locator('[aria-label=Save]').click(); await p.waitForTimeout(80);
    ok((await top().locator('.prep-line[data-item-id]').allTextContents()).join('|').startsWith('Toothbrush') && (await top().locator('.pack-fold-toggle').nth(1).textContent()) === 'Toiletries1 item', `${T}: + adds to its section and opens it`);
    await top().locator('.pack-section-edit').click();
    ok(await top().locator('.form-dialog-title').textContent() === 'Edit section', `${T}: the pencil opens the rename window`);
    await top().locator('[data-dialog-act=cancel]').click(); await top().locator('[data-dialog-act=cancel]').click(); await p.waitForTimeout(80);
    await p.click('#undo'); await p.waitForTimeout(60); await p.click('#undo'); await p.waitForTimeout(60);
    await p.evaluate(() => commitChange('Add to master packing list', d => { d.packItems.push(touch({ id: newId(), name: 'Socks', sectionId: null })); }));
    ok((await rows())[0] === 'Master packing list · 1 item', `${T}: the packing count follows a change`);
    await p.click('#undo'); await p.waitForTimeout(80);
    ok((await rows())[0] === 'Master packing list · 0 items', `${T}: and Undo`);
    // Before each trip: add one with a long name, then save
    const depth0 = await p.evaluate(() => undoStack.length);
    await p.click('[data-master-list=trip]'); await unfold();
    ok(await top().locator('.form-dialog-title').textContent() === 'Trip prep', `${T}: trip row opens Trip prep`);
    ok(await top().locator('.prep-line').count() === 7 && await top().locator('.keep-list .switch-option').count() > 0, `${T}: it shows the 7 starter prep tasks and the Can't wait switches`);
    // S39: the name on its own line, the scheduling on a smaller grey line under it
    const two = await top().locator('.prep-line').first().evaluate(l => { const n = l.querySelector('.prep-line-name'), d = l.querySelector('.prep-line-sub'); return n && d && n.textContent === 'Get the car tuned up' && d.textContent.replace(/\u00a0/g, ' ') === '14 days before · 60 min' && d.getBoundingClientRect().top >= n.getBoundingClientRect().bottom - 1 && parseFloat(getComputedStyle(d).fontSize) < parseFloat(getComputedStyle(n).fontSize); });
    ok(two, `${T}: the prep task's name sits on its own line with its scheduling under it`);
    ok(await p.evaluate(() => document.activeElement === document.body || !document.activeElement.matches('input')), `${T}: nothing is focused on open`);
    await top().locator('[data-action=add-prep]').click();
    await top().locator('[data-prep=name]').fill(LONG); await top().locator('[data-prep=days]').fill('5'); await top().locator('[data-prep=minutes]').fill('15');
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(80);
    ok(await top().locator('.prep-line').count() === 8, `${T}: + adds a line in the window`);
    ok((await trip()).prep.length === 7, `${T}: nothing saved before the check`);
    const firstKeep = await top().locator('[data-keep]').first().getAttribute('data-keep');
    await top().locator('[data-keep]').first().check();
    await p.screenshot({ path: `${shots}/${T}-before-each-trip-360.png` });
    const fits = await p.evaluate(() => { const d = [...document.querySelectorAll('.form-dialog-panel')].at(-1); return d.scrollWidth <= d.clientWidth + 1 && [...d.querySelectorAll('.prep-line')].every(l => l.getBoundingClientRect().right <= d.getBoundingClientRect().right + 0.5); });
    ok(fits, `${T}: a long prep task wraps inside the window at 360px`);
    // A window over this one with the keyboard up (her phone check 2026-12-20): it sits right on the keyboard bar
    await top().locator('[data-action=add-prep]').click(); await top().locator('[data-prep=name]').focus();
    await p.evaluate(() => { Object.defineProperty(visualViewport, 'height', { value: 420, configurable: true }); visualViewport.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(150);
    const kbNow = () => p.evaluate(() => { const ps = [...document.querySelectorAll('.form-dialog-panel')], t = ps.at(-1).getBoundingClientRect(), acts = ps.at(-1).querySelector('.form-dialog-actions').getBoundingClientRect();
      const u = ps.at(-2).querySelector('.form-dialog-actions'); return { covers: getComputedStyle(u).visibility === 'hidden', centred: Math.abs((t.top + t.bottom) / 2 - 210) < 12, whole: t.top >= 0 && t.bottom <= 420, actions: acts.height > 30 && acts.bottom <= 420, noBar: document.querySelector('.keyboard-bar').hidden }; });
    const kb = await kbNow();
    const under = await p.evaluate(() => { const o = [...document.querySelectorAll('.form-dialog')].at(-2); return o.style.height === '' && Math.abs(o.querySelector('.form-dialog-panel').getBoundingClientRect().height - o.querySelector('.form-dialog-panel').scrollHeight) < 400; });
    ok(under, `${T}: the window below keeps its size while the keyboard is up (her note 4:51 PM)`);
    ok(await p.evaluate(() => [...document.querySelectorAll('.form-dialog input[type=text],.form-dialog input[type=number]')].every(i => i.getAttribute('autocomplete') === 'task-planner-field')), `${T}: the boxes ask the phone not to offer passwords or cards`);
    ok(kb.covers && !kb.noBar, `${T}: with the keyboard up, Add prep task for a trip has the slim bar: with its headings it is too tall to show whole (S391)`);
    await p.screenshot({ path: `${shots}/${T}-add-prep-keyboard-360.png` });
    await p.goBack(); await p.waitForTimeout(100);
    await p.evaluate(() => openPrepItemDialog(null, 'company', () => true)); await top().locator('[data-prep=name]').focus(); await p.evaluate(() => visualViewport.dispatchEvent(new Event('resize'))); await p.waitForTimeout(150); const kc = await kbNow();
    ok(kc.covers && kc.centred && kc.whole && kc.actions && kc.noBar, `${T}: with the keyboard up a small window (Add prep task for company) shows whole above it with its own check and X, no slim bar, centred in the space above the keyboard, the window below's buttons hidden (${JSON.stringify(kc)})`);
    await top().locator('[data-dialog-act=cancel]').click(); await p.waitForTimeout(60);
    await p.evaluate(() => openEventDialog(null, '2026-12-20', null, 'trip')); await top().locator('[data-field=name]').focus(); await p.evaluate(() => visualViewport.dispatchEvent(new Event('resize'))); await p.waitForTimeout(150);
    const tall = await p.evaluate(() => { const ps = [...document.querySelectorAll('.form-dialog-panel')], t = ps.at(-1).getBoundingClientRect(), bar = document.querySelector('.keyboard-bar'); return !bar.hidden && Math.abs(t.bottom - bar.getBoundingClientRect().top) < 1; });
    ok(tall, `${T}: a window too tall to fit (Edit trip) still gets the slim bar, meeting it`);
    await p.screenshot({ path: `${shots}/${T}-edit-trip-keyboard-360.png` });
    await p.evaluate(() => { delete visualViewport.height; Object.defineProperty(visualViewport, 'height', { get: () => innerHeight, configurable: true }); visualViewport.dispatchEvent(new Event('resize')); });
    await top().locator('[data-dialog-act=cancel]').click(); await p.waitForTimeout(60);
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(150);
    let t = await trip();
    ok(t.prep.length === 8 && t.prep[7].name === LONG && t.prep[7].daysBefore === 5 && t.prep[7].minutes === 15 && t.keep.includes(firstKeep), `${T}: Save keeps the new prep task and the switch`);
    ok(await p.evaluate(() => undoStack.length) === depth0 + 1, `${T}: one Undo step`);
    ok(await p.locator('.undo-toast').count() === 0, `${T}: no message (S211)`);
    ok((await rows())[1] === 'Trip prep · 8 prep tasks', `${T}: the row count follows`);
    await p.click('#undo'); await p.waitForTimeout(80);
    t = await trip(); ok(t.prep.length === 7 && !t.keep.includes(firstKeep) && (await rows())[1] === 'Trip prep · 7 prep tasks', `${T}: Undo puts both back`);
    await p.click('#redo'); await p.waitForTimeout(80);
    t = await trip(); ok(t.prep.length === 8 && t.keep.includes(firstKeep), `${T}: Redo brings them again`);
    // Edit and delete, then X: nothing changes
    await p.click('[data-master-list=trip]'); await unfold();
    await top().locator('.prep-line').first().click();
    await top().locator('[data-prep=name]').fill('Changed name'); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(60);
    await top().locator('.prep-line').nth(1).click(); await top().locator('.form-dialog-actions button[aria-label="Delete prep task"]').click(); await p.waitForTimeout(60);
    ok((await top().locator('.prep-line').allTextContents())[0].startsWith('Changed name') && await top().locator('.prep-line').count() === 7, `${T}: edit and delete work in the window`);
    const d1 = await p.evaluate(() => undoStack.length);
    await top().locator('[data-dialog-act=cancel]').click(); await p.waitForTimeout(80);
    t = await trip(); ok(t.prep.length === 8 && t.prep[0].name !== 'Changed name' && await p.evaluate(() => undoStack.length) === d1, `${T}: X leaves the list as it was`);
    await p.click('[data-master-list=trip]'); await unfold(); await top().locator('.prep-line').first().click();
    await p.goBack(); await p.waitForTimeout(100);
    ok(await p.locator('.form-dialog').count() === 1, `${T}: Back closes the prep task window first`);
    await top().locator('[data-action=add-prep]').click(); await top().locator('[data-prep=name]').fill('Water plants'); await top().locator('[data-dialog-act=save]').click();
    await p.goBack(); await p.waitForTimeout(150);
    t = await trip(); ok(await p.locator('.form-dialog').count() === 0 && t.prep.length === 8 && await p.locator('#settingsPanel').isVisible(), `${T}: Back cancels the list window too, Settings stays`);
    // Save with no change adds no Undo step
    await p.click('[data-master-list=trip]'); await unfold(); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(80);
    ok(await p.evaluate(() => undoStack.length) === d1, `${T}: Save without a change adds no Undo step`);
    // An empty name is refused
    await p.click('[data-master-list=trip]'); await unfold(); await top().locator('[data-action=add-prep]').click(); await top().locator('[data-dialog-act=save]').click();
    ok(await top().locator('.form-dialog-error').textContent() === 'Give the prep task a name.', `${T}: an empty prep task is refused`);
    await top().locator('[data-dialog-act=cancel]').click(); await top().locator('[data-dialog-act=cancel]').click(); await p.waitForTimeout(80);
    // See all tasks
    const nCands = await p.evaluate(() => keepCandidates(appData, new Set()).length);
    await p.click('[data-master-list=trip]'); await unfold();
    if (nCands > 5) {
      await top().locator('[data-action=all-keep]').click();
      ok(await top().locator('.form-dialog-title').textContent() === 'Can’t wait while you’re away' && await top().locator('[data-keep]').count() === nCands, `${T}: See all opens every task (${nCands})`);
      await top().locator('[data-keep]').last().check(); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(60);
    }
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(80);
    t = await trip(); ok(nCands <= 5 || t.keep.length === 2, `${T}: a switch from See all is saved (${t.keep.length})`);
    // Company list
    await p.click('[data-master-list=company]'); await unfold();
    ok(await top().locator('.form-dialog-title').textContent() === 'Before company comes' && await top().locator('.prep-line').count() === 3 && (await top().locator('.pack-fold-name').allTextContents()).at(-1) === 'Keep doing while company’s here' && await top().locator('.pack-fold-count').last().textContent().then(x => / on$/.test(x)), `${T}: company row opens its list with Keep doing`);
    await top().locator('.prep-line').last().click(); await top().locator('.form-dialog-actions button[aria-label="Delete prep task"]').click();
    await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(80);
    ok((await p.evaluate(() => prepListFor(appData, 'company'))).prep.length === 2 && (await rows())[2] === 'Before company comes · 2 prep tasks', `${T}: company list saved`);
    await p.screenshot({ path: `${shots}/${T}-settings-master-lists-after-360.png` });
    // The trip editor shows the list saved from Settings
    await p.click('#settingsDone'); await p.waitForTimeout(100);
    // v125: a trip's window no longer lists prep jobs (they're under the suitcase, Prep); a new trip still gets the job.
    const jobs = await p.evaluate(() => eventPrepAll(appData, { id: 'x', kind: 'trip', date: '2026-12-20', endDate: '2026-12-21', done: {}, extraPrep: [] }).map(x => x.prep.name));
    ok(jobs.some(l => l.startsWith(LONG.slice(0, 30))), `${T}: a new trip gets the prep task added in Settings`);
    // Backup round trip keeps the lists
    const back = await p.evaluate(() => JSON.parse(JSON.stringify(appData.prepLists)));
    ok(back.length === 2 && back.every(r => r.id && r.changedAt), `${T}: both lists are records with an id and a changed time`);
    await p.reload(); await p.waitForTimeout(200);
    ok((await p.evaluate(() => prepListFor(appData, 'trip'))).prep.length === 8, `${T}: the list survives a reload`);
    ok(errors.length === 0, `${T}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} FAILED` : 'All master lists checks passed');
  process.exit(failures ? 1 : 0);
})();
