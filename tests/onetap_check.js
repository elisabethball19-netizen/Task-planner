/* S149: a window with one list to pick from works with one tap (openChoiceDialog in js/dialogs.js): no check, a tap picks and
   closes, the X / Back / a tap outside change nothing, only what is really set shows as picked, one Undo step where it
   changes at once, and the choices that open another window go straight there. Both app files, fixed clock.
   Run from the repo root: node tests/onetap_check.js */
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
const LONG = 'Wipe down the kitchen cabinets, the pantry shelves and the top of the fridge';

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  await Promise.all(['index.html', 'test.html'].map(async page => {
    const T = page.replace('.html', ''), ctx = await browser.newContext({ viewport: { width: 360, height: 760 } }), p = await ctx.newPage(), errors = [];
    p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message)); await p.clock.setFixedTime(new Date('2026-12-16T10:00:00')); await p.goto(`${base}/${page}`);
    const wait = () => p.waitForTimeout(130), top = () => p.locator('.form-dialog').last(), windows = () => p.locator('.form-dialog').count(), steps = () => p.evaluate(() => undoStack.length);
    const row = text => top().locator('.choice-option', { hasText: text }).first(), saved = () => p.evaluate(() => JSON.stringify(appData)), toast = () => p.locator('.undo-toast span').textContent().catch(() => '');
    const picked = () => top().locator('input[name=choice]:checked').count(), noCheck = async () => !(await top().locator('[data-dialog-act=save]').count()) && await top().locator('[data-dialog-act=cancel]').count() === 1;
    await p.evaluate(LONG => commitChange('set up', d => {
      d.people = [{ id: 'p1', name: 'Austin', group: 'adults', changedAt: 1 }];
      d.tasks = [makeTask({ id: 'a', name: LONG, repeats: true, minutes: 20 }), makeTask({ id: 'b', name: 'Mop floors', repeats: true, minutes: 10 }), makeTask({ id: 'o', name: 'Buy a rug', repeats: false, minutes: 5 })];
      d.todoLists = [{ id: 'l1', name: 'Saturday helper', taskIds: [], changedAt: 1 }, { id: 'l2', name: 'Guests', taskIds: [], changedAt: 1 }];
      d.week = makeWeekPlan(d, todayString()); d.week.entries = [newEntry({ taskId: 'a', day: 2 })];
    }), LONG); await wait();

    // Reschedule: today's date is picked; the X, Back, a tap outside and a tap on the same day change nothing
    const before = await saved(), n0 = await steps(), open = async () => { await p.evaluate(() => entryMove(appData.week.entries[0].id)); await wait(); };
    await open(); ok(!(await noCheck()) && await picked() === 1, `${T}: Reschedule has a check (S210) and its own day is picked`); await p.screenshot({ path: `${shots}/${T}-onetap-reschedule.png` });
    await top().locator('[data-dialog-act=cancel]').click(); await wait(); const x = await windows(); await open(); await p.goBack(); await wait(); const back = await windows(); await open(); await p.mouse.click(4, 4); await wait(); const out = await windows();
    await open(); await row('Today').click(); await top().locator('[data-dialog-act=save]').click(); await wait();
    ok(!x && !back && !out && !(await windows()) && await saved() === before && await steps() === n0, `${T}: the X, Back, a tap outside and the day it already has all close without a change`);
    // Arrow keys only move; Enter picks
    await open(); await top().locator('input:checked').focus(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await wait(); const still = await windows() === 1 && await saved() === before; await top().locator('[data-dialog-act=save]').click(); await wait();
    ok(still && !(await windows()) && await p.evaluate(() => appData.week.entries[0].day) === 4, `${T}: on a keyboard the arrows move, the check saves`); await p.click('#undo'); await wait();
    await open(); await row('Saturday').click(); await wait(); const open1 = await windows() === 1 && await saved() === before; await top().locator('[data-dialog-act=save]').dblclick(); await wait();
    ok(open1 && !(await windows()) && await p.evaluate(() => appData.week.entries[0].day) === 5 && await steps() === n0 + 1 && !(await p.locator('.undo-toast').count()), `${T}: Saturday is only picked; the (double) check moves it once, with no message`);
    await p.screenshot({ path: `${shots}/${T}-onetap-toast.png` }); await p.click('#undo'); await wait(); ok(await p.evaluate(() => appData.week.entries[0].day) === 2, `${T}: the Undo arrow puts it back`);

    // Done on: nothing picked beforehand
    await p.evaluate(() => entryDoneEarlier(appData.week.entries[0].id)); await wait(); const none = await picked(); await row('Monday').click(); await wait();
    ok(none === 0 && !(await windows()) && await p.evaluate(() => appData.week.entries[0].doneDate) === '2026-12-14' && (await toast()).startsWith(`${LONG}: done Monday`), `${T}: Done on: nothing picked beforehand, one tap marks it done Monday (${await toast()})`);
    await p.click('.undo-toast button:has-text("Undo")'); await wait(); ok(await p.evaluate(() => !appData.week.entries[0].done && !appData.tasks[0].lastDone), `${T}: Undo takes it back`);

    // Schedule a task without a date: Today isn't shown as picked and can be tapped; again on the same day adds no Undo step
    await p.evaluate(() => scheduleTask('o')); await wait(); const free = await picked(); await top().locator('[data-dialog-act=save]').click(); await wait(); const asks = await top().locator('.form-dialog-error').textContent() === 'Pick a day.'; await row('Today').click(); await top().locator('[data-dialog-act=save]').click(); await wait(); const n1 = await steps();
    const when = await p.evaluate(() => oneTimeDate(appData, findTask('o'))); await p.evaluate(() => scheduleTask('o')); await wait(); const now = await picked(); await row('Today').click(); await top().locator('[data-dialog-act=save]').click(); await wait();
    ok(asks && free === 0 && when === '2026-12-16' && now === 1 && await steps() === n1, `${T}: an undated task shows no day as picked; the check asks for one; the same day again changes nothing`);

    // Add to which list?: every list can be tapped, New list goes straight on
    const add = async () => { await p.evaluate(() => { taskSelection.clear(); taskSelection.add('a'); openAddToList(); }); await wait(); };
    await add(); const lone = await picked(); await row('Saturday helper').click(); await p.waitForTimeout(250);
    ok(lone === 0 && await p.evaluate(() => appData.todoLists[0].taskIds.join()) === 'a' && (await toast()).includes('added to Saturday helper'), `${T}: Add to which list: the first list isn't picked beforehand and takes one tap (${await toast()})`);
    await add(); await row('New list').click(); await p.waitForTimeout(250); ok(await windows() === 1 && !(await top().locator('.choice-list').count()) && await top().locator('input[type=text], .field-input').count() > 0, `${T}: New list goes straight to naming it`); await p.goBack(); await wait();

    // Batch edit: the pickers, Keep as is
    await p.evaluate(() => { taskSelection.clear(); taskSelection.add('a'); openBatchEdit(); }); await wait(); const kept = await saved();
    await top().locator('[data-field=unit]').click(); await wait(); const c1 = await noCheck(); await row('Weeks').click(); await wait(); const t1 = (await top().locator('[data-field=unit]').innerText()).trim();
    await top().locator('[data-field=unit]').click(); await wait(); await row('Keep as is').click(); await wait();
    ok(c1 && t1 === 'weeks' && (await top().locator('[data-field=unit]').innerText()).trim() === 'Keep' && await windows() === 1 && await saved() === kept, `${T}: batch edit's pickers fill in with one tap, the window stays and nothing is saved yet`); await p.goBack(); await wait();

    // The task window: Who does it, Add a person goes straight on and the new person is picked; Link to a task with search
    await p.evaluate(() => openTaskDialog(findTask('b'))); await wait();
    await top().locator('[data-field=who]').click(); await wait(); await row('Austin').click(); await wait(); const who = (await top().locator('[data-field=who]').innerText()).trim();
    await top().locator('[data-field=who]').click(); await wait(); await row('Add a person').click(); await p.waitForTimeout(250); const person = await windows() === 2 && !(await top().locator('.choice-list').count());
    await top().locator('[data-field=name], input[type=text]').first().fill('Grandma'); await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(250);
    ok(who === 'Austin' && person && (await top().locator('[data-field=who]').innerText()).trim() === 'Grandma', `${T}: Who does it: one tap; Add a person goes straight on and the new person is filled in`);
    await top().locator('[data-action=add-link]').click(); await wait(); await top().locator('[data-field=link]').click(); await wait(); const linkWindow = await noCheck() && await picked() === 0;
    await top().locator('[data-action-input=choice-search]').fill('pantry'); await wait(); await p.screenshot({ path: `${shots}/${T}-onetap-link.png` }); await top().locator('.choice-option:visible').click(); await wait();
    ok(linkWindow && await windows() === 2 && (await top().locator('[data-field=link]').innerText()).trim() === LONG && await top().locator('[data-dialog-act=save]').count() === 1, `${T}: Link to a task: search, one tap, back in the link window, which keeps its check`);
    await p.goBack(); await wait(); await p.goBack(); await wait();

    // Busy / Light asks two things and keeps its check
    await p.click('#bottomNav [data-view=week]'); await p.click('[data-action=day-kind][data-day="3"]'); await wait(); ok(await top().locator('[data-dialog-act=save]').count() === 1 && await top().locator('[data-day-repeat]').count() === 2, `${T}: the Busy / Light window keeps its check`); await p.goBack(); await wait();
    ok(!errors.length && !(await windows()) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: no errors, no sideways scroll (${errors.join(' | ')})`);
    await ctx.close();
  }));
  await browser.close(); server.close(); console.log(failures ? `${failures} check(s) failed` : 'All checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
