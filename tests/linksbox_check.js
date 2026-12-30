/* Logic checks for S172: the Links box on an opened task card (This Week, Next week, Today, Tasks), the same links in Edit task, and
   the Link task window from both sides: add, edit, remove, Undo, steps, Set days tasks, refusals. js/links.js. Fixed clock
   (Mon 2026-12-14). Run from the repo root: node tests/linksbox_check.js */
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
    const N = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(5000); await p.clock.setFixedTime(new Date('2026-12-14T09:00:00')); /* the Links and Steps bars open (S257; closed at first: tests/todayplain_check.js) */ await p.addInitScript(() => addEventListener('DOMContentLoaded', () => { openBoxes.has = () => true; })); await p.goto(`${base}/${page}`);
    await p.evaluate(() => { commitChange('x', d => { d.settings.setupDone = true; const T = f => d.tasks.push(makeTask({ minutes: 10, lastDone: '2026-12-01', ...f }));
        T({ id: 'w', name: 'Wash laundry', kind: 'pinned', days: [2], pinnedDay: 2, parts: [{ id: 'h', name: 'Household laundry', lastDone: '2026-12-01' }, { id: 'k', name: 'Kids laundry', lastDone: '2026-12-01' }] });
        T({ id: 'f', name: 'Fold laundry' }); T({ id: 't', name: 'Change all of the towels in the upstairs and downstairs bathrooms' }); T({ id: 'b', name: 'Wash bedding' }); T({ id: 'd', name: 'Dishes', kind: 'always', notes: 'x' }); T({ id: 'o', name: 'Garage', repeats: false }); }); refreshWeek(); undoStack = []; showView('week'); });
    const wait = () => p.waitForTimeout(140), top = () => p.locator('.form-dialog').last(), box = () => p.locator('.links-box[data-links-task]:not(.plan-steps>.links-box)'), st = () => p.evaluate(() => JSON.stringify(appData.tasks.map(t => [t.id, t.link || 0, t.apart || 0]).filter(x => x[1] || x[2])));
    const days = id => p.evaluate(id => appData.week.entries.filter(e => e.taskId === id && !e.skipped).map(e => e.day).join(), id);
    const open = (id, part = '') => p.evaluate(([id, part]) => { showView('week'); const e = appData.week.entries.find(e => e.taskId === id && (e.partId || '') === part); openEntry = 'e:' + e.id; if (e.partId) openSteps.add(`${id}|${e.day}`); renderView(); document.querySelector('.links-box').scrollIntoView({ block: 'center' }); }, [id, part]);
    const rows = async () => (await box().locator('.link-row-text').evaluateAll(l => l.map(x => [...x.children].map(c => c.textContent).join(' / ')))).join(' | ');
    const pick = async t => { await top().locator('[data-field=link]').click(); await wait(); await top().locator('.choice-option', { hasText: t }).first().click(); await wait(); };
    const save = async () => { await top().locator('[aria-label="Save link"]').click(); await wait(); };
    await open('w', 'h'); ok(await box().count() === 1 && await rows() === '', `${N}: an opened card has an empty Links box with a +`);
    // From washing: folding follows it, the day after, for this step.
    await box().locator('[data-link-act=add]').click(); await wait();
    ok(await top().locator('[data-link-who]').count() === 0 && await top().locator('.radio-pick[data-link-kind=goes]').getAttribute('aria-pressed') === 'true' && await top().locator('.week-nudge[data-link-before]').count() === 2, `${N}: radio circles for Goes with / Keep apart, buttons for after / before, no 'Which one follows' (S186)`);
        await top().locator('[data-field=link]').click(); await wait(); ok((await top().locator('.choice-option').allTextContents()).join('|') === 'Fold laundry|Change all of the towels in the upstairs and downstairs bathrooms|Wash bedding', `${N}: only Roughly tasks can follow, no daily or one-time ones`);
    await top().locator('.choice-option').first().click(); await wait(); ok((await top().locator('[data-field=link-part]').textContent()).trim() === 'Household laundry', `${N}: the link is for this card's step`); await top().locator('[data-field=link-days]').fill('1'); await top().locator('[data-link-before="1"]').click();
    ok(await top().locator('[data-link-summary]').textContent() === 'Household laundry is scheduled the day before Fold laundry', `${N}: from washing: the day before folding (${await top().locator('[data-link-summary]').textContent()})`);
    await p.screenshot({ path: `${shots}/${N}-lb-dialog-360.png` }); await save();
    ok(await st() === '[["f",{"taskId":"w","partId":"h","roughly":false,"days":1,"before":false},0]]' && await days('f') === '3', `${N}: saved on folding, planned the day after at once (${await st()} ${await days('f')})`);
    ok(await rows() === 'Fold laundry / The day after this step', `${N}: washing shows it (${await rows()})`);
    await open('w', 'k'); ok(await rows() === '', `${N}: the other step's card doesn't`);
    await open('f'); ok(await rows() === 'Wash laundry: Household laundry / The day before', `${N}: folding shows it from its side (${await rows()})`);
    // Edit from folding: two days, and washing follows along
    await box().locator('[data-link-act=toggle]').click(); await wait(); await p.evaluate(() => document.querySelector('.links-box').scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${shots}/${N}-lb-week-360.png` });
    await box().locator('[data-link-act=edit]').click(); await wait(); ok(await top().locator('[data-link-before="0"]').getAttribute('aria-pressed') === 'true' && await top().locator('[data-field=link-days]').inputValue() === '1', `${N}: Edit link opens it from this side`);
    await top().locator('[data-field=link-days]').fill('2'); await save(); await open('w', 'h'); ok(await rows() === 'Fold laundry / 2 days after this step' && await days('f') === '4', `${N}: changed from folding, washing shows the same link (${await rows()} ${await days('f')})`);
    // A second one, roughly before, for all steps; and Keep apart
    await box().locator('[data-link-act=add]').click(); await wait(); await pick('Change all'); await top().locator('[data-field=link-part]').click(); await wait(); await top().locator('.choice-option', { hasText: 'All steps' }).click(); await wait();
    await top().locator('.switch-option', { hasText: 'Roughly' }).click(); await save();
    await box().locator('[data-link-act=add]').click(); await wait(); await top().locator('[data-link-kind=apart]').click(); await top().locator('[data-field=link]').click(); await wait(); await top().locator('.choice-option', { hasText: 'Wash bedding' }).click(); await top().locator('[aria-label="Use these"]').click(); await wait(); await save();
    const three = 'Fold laundry / 2 days after this step | Change all of the towels in the upstairs and downstairs bathrooms / The same day or up to 2 days before | Wash bedding / Never the same day as this step';
    ok(await rows() === three, `${N}: three links on one card (${await rows()})`); await p.evaluate(() => document.querySelector('.links-box').scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${shots}/${N}-lb-three-360.png` });
    await open('w', 'k'); ok(await rows() === 'Change all of the towels in the upstairs and downstairs bathrooms / The same day or up to 2 days before', `${N}: a link for all steps shows on each step's card`);
    await open('b'); ok(await rows() === 'Wash laundry: Household laundry / Never the same day', `${N}: bedding shows Keep apart too`); ok(await days('b') !== '2', `${N}: and is off that day`);
    const full = await st();
    // Remove from the other side, Undo, reload
    await box().locator('[data-link-act=toggle]').click(); await wait(); await box().locator('[data-link-act=remove]').click(); await wait(); ok(await rows() === '' && !(await st()).includes('partId":null') && await p.locator('.undo-toast').count() === 0, `${N}: the X removes it on both, with no message`);
    await p.evaluate(() => scrollTo(0, 0)); await p.click('#undo'); await wait(); ok(await st() === full, `${N}: Undo brings it back`); await p.evaluate(() => loadData()); ok(await st() === full, `${N}: a reload keeps them`);
    // Folding may follow the towels too (S191). Refusals: same day and kept apart; Back changes nothing
    await p.evaluate(() => { commitChange('z', d => { d.tasks.find(t => t.id === 'f').link = { taskId: 't', roughly: false, days: 0, before: false }; }); }); ok(await p.evaluate(() => linkRows(appData, findTask('f')).length) === 1, `${N}: the first link is swapped for the check`); await p.evaluate(() => undoChange()); ok(await st() === full, `${N}: and nothing changed`);
    await open('b'); await box().locator('[data-link-act=add]').click(); await wait(); await pick('Household'); await save(); ok((await top().textContent()).includes('both on the same day as'), `${N}: the same day and kept apart is refused`);
    await p.goBack(); await wait(); ok(await st() === full && await p.locator('.form-dialog').count() === 0, `${N}: Back leaves all as it was`);
    // No circles: folding follows washing, so nothing makes washing follow folding; fold's list for 'other' leaves out washing.
    await open('f'); await box().locator('[data-link-act=add]').click(); await wait(); 
    await top().locator('[data-field=link]').click(); await wait(); ok(!(await top().locator('.choice-option').allTextContents()).includes('Wash laundry'), `${N}: no circles`); await p.goBack(); await wait(); await p.goBack(); await wait();
    // Edit task shows the same links and edits the other task's side too
    await p.evaluate(() => openTaskDialog(findTask('w'))); await wait(); const lines = () => top().locator('[data-links] .prep-line').allTextContents();
    ok((await lines()).join(' | ') === 'Fold laundry is 2 days after Household laundry | Change all of the towels in the upstairs and downstairs bathrooms is the same day as this or up to 2 days before | Household laundry is never on the same day as Wash bedding', `${N}: Edit task shows them from this side (${(await lines()).join(' | ')})`);
    await top().locator('[data-links]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${N}-lb-editor-360.png` });
    await top().locator('[data-action=edit-link]').first().click(); await wait(); await top().locator('[data-field=link-days]').fill('1'); await save(); ok(await st() === full, `${N}: nothing changes until the task is saved`);
    await top().locator('[aria-label=Save]').click(); await wait(); ok((await st()).includes('"partId":"h","roughly":false,"days":1') && await days('f') === '3', `${N}: saved from washing's editor, folding moves (${await days('f')})`);
    await p.evaluate(() => undoChange()); ok(await st() === full && await days('f') === '4', `${N}: one Undo takes back both`);
    // A deleted step: its Keep apart goes, its follower follows the whole task
    await p.evaluate(() => { openTaskDialog(findTask('w')); }); await wait(); await top().locator('[data-action=edit-part]').first().click(); await wait(); await top().locator('[aria-label^="Delete"],[aria-label^="Remove"]').first().click(); await wait(); await top().locator('[aria-label=Save]').click(); await wait();
    ok(JSON.parse(await st()).map(x => x[0] + (x[1].partId || '') + (x[2] ? 'a' : '')).join() === 'f,t', `${N}: a deleted step (${await st()})`); await p.evaluate(() => undoChange()); ok(await st() === full, `${N}: Undo brings the step's links back`);
    // New task: linked before it's saved
    await p.evaluate(() => openTaskDialog(null)); await wait(); await top().locator('[data-field=name]').fill('Iron shirts'); await top().locator('[data-action=add-link]').click(); await wait(); await pick('Wash bedding'); await top().locator('[data-field=link-days]').fill('1'); await top().locator('[data-link-before="1"]').click(); await save();
    ok((await lines()).join() === 'Wash bedding is the day after this', `${N}: a new task can have links`); await top().locator('[aria-label=Save]').click(); await wait(); ok(await p.evaluate(() => findTask('b').link?.taskId === appData.tasks.find(t => t.name === 'Iron shirts').id), `${N}: and they save with it`);
    // Other places: Tasks, Next week, Today; no box on daily and one-time tasks
    await p.evaluate(() => { undoStack = []; showView('tasks'); document.querySelector('[data-tab=groups]')?.click(); setGroupOpen(`bucket:${rhythmBucket(findTask('f'))}`, true); openTaskRow = 'f'; renderView(); }); await wait(); ok(await rows() === 'Wash laundry: Household laundry / 2 days before', `${N}: on the Tasks page (${await rows()})`); await p.locator('.links-box[data-links-task]:not(.plan-steps>.links-box)').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${N}-lb-tasks-360.png` });
    await p.evaluate(() => { showView('week'); showWeek(1); document.querySelectorAll('[data-steps-fold]').forEach(b => openSteps.add(b.dataset.stepsFold)); renderView(); const l = [...document.querySelectorAll('.plan-task[data-line^="p:w:h"]')][0]; openEntry = l.dataset.line; renderView(); }); ok((await rows()).startsWith('Fold laundry / 2 days after this step'), `${N}: on Next week`);
    await p.evaluate(() => { showWeek(0); commitChange('m', d => { d.week.entries.find(e => e.taskId === 'f').day = 0; }); showView('today'); openEntry = 'e:' + appData.week.entries.find(e => e.taskId === 'f').id; renderView(); }); ok(await box().count() === 0, `${N}: not on Today (S258)`);
    await p.evaluate(() => { openEntry = 'd:d'; renderView(); }); ok(await box().count() === 0, `${N}: none on a daily task`); ok(await p.evaluate(() => linksBox(findTask('o')) === ''), `${N}: none on a one-time task`);
    // S190: Pause on an opened link is the linked task's own Pause: it goes to Paused on Tasks, and its links are gray and crossed out while it is
    await p.evaluate(() => { commitChange('m', d => { const e = d.week.entries.find(e => e.taskId === 'f'); e.day = 4; }); }); await open('w', 'h'); const before = await st(), toggle = async i => { await box().locator('[data-link-act=toggle]').nth(i).click(); await wait(); }, act = async a => { await box().locator(`[data-link-act=${a}]`).click(); await wait(); }, struck = () => box().locator('.link-row-name').evaluateAll(l => l.map(e => getComputedStyle(e).textDecorationLine === 'line-through' ? 1 : 0).join(''));
    const names = () => box().locator('.link-row-actions .task-action').allTextContents(), paused = () => p.evaluate(() => appData.tasks.filter(t => t.paused).map(t => t.id).join()), main = () => p.locator('main').innerText();
    await toggle(0); ok((await names()).filter(x => x !== 'Done today').join() === 'Edit task,Pause,Edit link', `${N}: an opened link's buttons, in the task card's order (${await names()})`);
    await act('pause'); ok(await paused() === 'f' && await struck() === '100' && (await names()).includes('Resume') && (await rows()).startsWith('Fold laundry / 2 days after this step · Paused'), `${N}: Pause pauses the task; the link is crossed out, still open, with Resume (${await paused()} ${await struck()} ${await rows()})`);
    await p.evaluate(() => document.querySelector('.links-box').scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${shots}/${N}-lb-paused-360.png` });
    ok(await p.evaluate(() => { showView('tasks'); setGroupOpen('__paused', true); renderView(); return document.querySelector('.paused-card').innerText.includes('Fold laundry'); }), `${N}: it is in Paused on Tasks`);
    await p.evaluate(() => { openTaskDialog(findTask('w')); }); await wait(); ok((await top().locator('[data-links] .prep-line.link-paused').allTextContents()).join().startsWith('Fold laundry'), `${N}: crossed out in Edit task too`); await p.goBack(); await wait();
    await p.evaluate(() => { openTaskRow = null; setTaskPaused('f', false); }); await open('w', 'h'); ok(await struck() === '000' && await st() === before && await days('f') === '4', `${N}: resumed on its own card, the link is as it was`);
    await act('pause'); await act('resume'); ok(await paused() === '' && await struck() === '000', `${N}: Resume on the link brings the task back`);
    await toggle(2); await act('pause'); ok(await paused() === 'b' && await struck() === '001', `${N}: a Keep apart link pauses its task the same way`); await p.evaluate(() => undoChange()); ok(await paused() === '', `${N}: Undo`);
    // S192: Done today on the linked task, or the linked step, turning into Not done
    const last = () => p.evaluate(() => JSON.stringify([findTask('f').lastDone, ...findTask('w').parts.map(x => x.lastDone)])), line = (id, part = null) => p.evaluate(([id, part]) => appData.week.entries.filter(e => e.taskId === id && (e.partId || null) === part).map(e => e.done ? 1 : 0).join(), [id, part]), was = await last();
    await p.evaluate(() => { openLinkRow = null; }); await open('w', 'h'); await toggle(0); ok((await names()).join() === 'Edit task,Pause,Done today,Edit link', `${N}: Done today has the task card's spot (${await names()})`); await p.evaluate(() => document.querySelector('.links-box').scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${shots}/${N}-lb-done-360.png` });
    await p.evaluate(() => document.querySelector('.undo-toast')?.remove()); await act('done'); ok(JSON.parse(await last())[0] === '2026-12-14' && await line('f') === '1' && (await names()).join() === 'Edit task,Pause,Not done,Edit link' && await p.locator('.undo-toast').count() === 0, `${N}: Done today marks folding done, its line on the week too, no message (${await last()} ${await names()})`);
    await act('not-done'); ok(await last() === was && await line('f') === '0' && (await names()).includes('Done today'), `${N}: Not done takes it back (${await last()})`);
    await act('done'); await p.evaluate(() => undoChange()); ok(await last() === was, `${N}: Undo does too`);
    await p.evaluate(() => { openLinkRow = null; commitChange('m', d => { d.week.entries.find(e => e.taskId === 'f').day = 4; }); }); await open('f'); await toggle(0); await act('done'); ok(JSON.parse(await last()).join() === '2026-12-01,2026-12-14,2026-12-01' && await line('w', 'h') === '1' && await line('w', 'k') === '0', `${N}: a link to one step marks only that step (${await last()})`);
    await act('not-done'); ok(await last() === was && await line('w', 'h') === '0', `${N}: and takes only that back`); await p.evaluate(() => { openLinkRow = null; }); await open('w', 'h');
    // v276 paused the link itself: the task that follows is paused instead, once
    ok(await p.evaluate(() => { const d = clone(appData), f = d.tasks.find(t => t.id === 'f'); f.link.paused = true; const x = d.tasks.find(t => t.apart); x.apart[0].paused = true; const o = normalizeData(clone(d)), n = o.tasks.find(t => t.id === 'f'), y = o.tasks.find(t => t.id === x.id); return n.paused === true && !('paused' in n.link) && n.link.taskId === 'w' && !('paused' in y.apart[0]) && !y.paused && JSON.stringify(normalizeData(clone(o)).tasks) === JSON.stringify(o.tasks); }), `${N}: a link paused in v276 becomes a paused task`);
    // S186: every saved link opens from both tasks and saves unchanged; new ones land on the right task, whichever side is said.
    const bad = await p.evaluate(async () => {
      const out = [], T = (id, f = {}) => makeTask({ id, name: 'M ' + id, minutes: 5, parts: [{ id: id + '1', name: 'Step ' + id }], ...f }), keep = appData.tasks, top = () => [...document.querySelectorAll('.form-dialog')].pop();
      const go = (me, opts, act) => { let got = null; const dlg = openLinkDialog({ me, rows: linkRows(appData, me), canFollow: me.kind === 'turn', onSave: r => { got = r; return true; }, ...opts }); act?.(top()); const text = top().querySelector('[data-link-summary]').textContent; top().querySelector('[aria-label="Save link"]').click(); return { got, text }; };
      const gap = () => new Promise(r => setTimeout(r, 60));
      for (const partId of [null, 'x1']) for (const roughly of [false, true]) for (const days of [0, 1, 3]) for (const before of days || roughly ? [false, true] : [false]) for (const kind of ['turn', 'pinned']) {
        const x = T('x', kind === 'pinned' ? { kind, days: [2], pinnedDay: 2 } : {}), y = T('y'); y.link = { taskId: 'x', ...(partId ? { partId } : {}), roughly, days, before }; appData.tasks = [x, y];
        for (const [me, seen] of [[x, !before], [y, before]]) { const was = linkRows(appData, me), r = go(me, { rows: was, row: was[0] }, d => { if ((days || roughly) && (d.querySelector('[data-link-before="1"]').getAttribute('aria-pressed') === 'true') !== seen) out.push(['side', me.id, partId, roughly, days, before]); }); await gap(); if (!r.got || linkRowsKey(r.got) !== linkRowsKey(was)) out.push(['changed', me.id, partId, roughly, days, before, kind, r.got && linkRowsKey(r.got)]); }
      }
      // New from x: [x's kind, y's kind, x's step, before] -> who keeps the link and its side, a day apart.
      for (const [kx, ky, part, before, want] of [['turn', 'turn', null, false, 'x after y'], ['turn', 'turn', null, true, 'y after x'], ['pinned', 'turn', null, false, 'y before x'], ['pinned', 'turn', null, true, 'y after x'], ['turn', 'pinned', null, true, 'x before y'], ['turn', 'pinned', 'x1', false, 'x after y'], ['turn', 'turn', 'x1', false, 'y before x1'], ['turn', 'turn', 'x1', true, 'y after x1']]) {
        const mk = (id, kind) => T(id, kind === 'pinned' ? { kind, days: [2], pinnedDay: 2 } : {}); appData.tasks = [mk('x', kx), mk('y', ky)];
        let got = null; openLinkDialog({ me: appData.tasks[0], rows: [], part, canFollow: kx === 'turn', onSave: r => { got = r; return true; } }); top().querySelector('[data-field=link]').click(); await gap();
        const o = [...top().querySelectorAll('.choice-option')].find(o => o.textContent.trim() === 'M y'); o.click(); await new Promise(r => setTimeout(r, 200));
        const d = top(), n = d.querySelector('[data-field=link-days]'); n.value = '1'; n.dispatchEvent(new Event('input', { bubbles: true })); if (before) d.querySelector('[data-link-before="1"]').click();
        const text = d.querySelector('[data-link-summary]').textContent; d.querySelector('[aria-label="Save link"]').click(); await gap();
        const r = got?.[0], is = r && (r.kind === 'lead' ? `x ${r.before ? 'before' : 'after'} y` : `y ${r.before ? 'before' : 'after'} ${r.part || 'x'}`), says = `${part && want[0] === 'y' ? 'Step x is scheduled' : 'Scheduled'} the day ${before ? 'before' : 'after'} M y`;
        if (is !== want || text !== says) out.push([kx, ky, part, before, is, text]);
      }
      appData.tasks = keep; return out;
    });
    ok(!bad.length, `${N}: every kind of saved link opens from both tasks and saves unchanged ${JSON.stringify(bad.slice(0, 4))}`);
    // Hold a link to edit it; the row's own task editor stays closed
    await open('f'); const r = await (await box().scrollIntoViewIfNeeded(), box().locator('.link-row-name')).boundingBox(); await p.mouse.move(r.x + 20, r.y + 8); await p.mouse.down(); await p.waitForTimeout(900); await p.clock.runFor?.(0).catch(() => {}); await p.mouse.up(); await p.waitForTimeout(250); ok(await p.locator('.form-dialog-title').last().textContent().catch(() => '') === 'Edit link', `${N}: holding a link opens Edit link`);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth); ok(wide <= 360, `${N}: nothing sticks out at 360px (${wide})`); ok(!errors.length, `${N}: no page errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})();
