/* O25 weather (js/weather.js): the town in Settings, the icon and high under each date, outdoor tasks planned on dry days, the drier
   day offered under a task, the high wind card on Today with its prep list, Today app. The two services are played by this check, so it needs no network.
   Fixed clock (Mon 2027-01-04). Run from the repo root: node tests/weather_check.js */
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
// Mon partly sunny, Tue cloudy, Wed sunny, Thu strong wind, Fri rain, Sat and Sun sunny, then three more days.
const WEEK = [[2, 47, 5, 0, 12], [3, 45, 20, 0, 15], [0, 46, 5, 0, 10], [3, 49, 30, 0.01, 58], [63, 44, 90, 0.6, 22], [0, 45, 5, 0, 9], [1, 46, 5, 0, 9], [71, 30, 80, 0.3, 9], [45, 40, 5, 0, 9], [3, 40, 5, 0, 9]];
// The same rows as the National Weather Service sends them: lists of spans in UTC, in °C, mm and km/h.
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone, POINTS = { properties: { timeZone: ZONE, forecastGridData: 'https://api.weather.gov/gridpoints/ILX/48,56' } };
const forecast = rows => {
  const C = f => (f - 32) * 5 / 9, span = (i, hour, hours, value) => ({ validTime: `${new Date(2027, 0, 4 + i, hour).toISOString().replace('.000Z', '+00:00')}/PT${hours}H`, value });
  const list = (hour, hours, value) => ({ values: rows.map((r, i) => value(r, i) === undefined ? null : span(i, hour, hours, value(r, i))).filter(Boolean) });
  return { properties: { maxTemperature: list(7, 13, r => C(r[1] + 0.3)), minTemperature: list(-5, 14, r => C(r[1] - 10)), probabilityOfPrecipitation: list(0, 24, r => r[2]), quantitativePrecipitation: list(6, 16, r => r[3] * 25.4), windGust: list(0, 24, r => r[4] * 1.609344),
    snowfallAmount: list(6, 12, r => r[0] === 71 ? 60 : 0), skyCover: list(0, 24, r => r[0] <= 1 ? 10 : r[0] === 2 ? 50 : 90), weather: list(0, 24, r => [{ weather: r[0] === 45 ? 'fog' : null }]) } };
};
const alert = (event, onset, ends, o = {}) => ({ properties: { event, status: 'Actual', messageType: 'Alert', onset, ends, expires: '2027-01-04T20:00:00', description: '* WHAT...South winds 30 to 40 mph with gusts\nup to 60 mph expected.', parameters: {}, ...o } });
const towns = { results: [{ name: 'Springfield', latitude: 51.5, longitude: -1.2, country_code: 'GB', country: 'United Kingdom', admin1: 'England' }, { name: 'Springfield', latitude: 39.80172, longitude: -89.64371, country_code: 'US', country: 'United States', admin1: 'Illinois', admin2: 'Sangamon' }] };

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  for (const [page, width] of [['index.html', 360], ['test.html', 360], ['index.html', 320], ['index.html', 412]]) {
    const T = `${page.replace('.html', '')} ${width}`, shot = n => width === 360 && page === 'index.html' ? p.screenshot({ path: `${shots}/weather-${n}.png` }) : null;
    const ctx = await browser.newContext({ viewport: { width, height: 760 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    const net = { down: false, days: WEEK, alerts: [], asked: [] };
    for (const host of ['geocoding-api.open-meteo.com', 'api.weather.gov']) await ctx.route(`https://${host}/**`, async r => {
      if (net.slow && /alerts/.test(r.request().url())) await new Promise(done => setTimeout(done, net.slow));
      net.asked.push(r.request().url()); if (net.down) return r.abort(); if (net.flaky && /gridpoints/.test(r.request().url())) { net.flaky--; return r.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '{}' }); }
      r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(host[0] === 'g' ? (/name=99999/.test(r.request().url()) ? {} : towns) : /\/points\//.test(r.request().url()) ? POINTS : /\/gridpoints\//.test(r.request().url()) ? net.grid || forecast(net.days) : { features: net.alerts }) });
    });
    let now = '2027-01-04T09:00:00'; const clock = async t => { now = t; await p.clock.setFixedTime(new Date(t)); };
    const wait = (ms = 200) => p.waitForTimeout(ms), top = () => p.locator('.form-dialog').last(), undo = async () => { await p.click('#undo'); await wait(); };
    const go = v => p.click(`#bottomNav [data-view=${v}]`), back = async () => { await p.goBack(); await wait(); };
    // The app is opened again: what is saved on the phone stays, except the forecast when fresh is asked for.
    const reopen = async (fresh = true) => { if (fresh) await p.evaluate(() => appStorage.remove('weather')); await p.reload(); await wait(400); };
    await clock(now); await p.goto(`${base}/${page}`); await p.click('[data-action=starter]');
    await p.evaluate(() => { const h = readHiddenTips(); ['week-day-kind', 'week-time-left', 'today-taps', 'hours-how'].forEach(k => h[k] = true); appStorage.write(HIDDEN_TIPS_KEY, h); });

    /* ---- no town: nothing changes and nothing is asked ---- */
    await go('week'); await wait();
    ok(net.asked.length === 0 && await p.locator('.wx,.wx-credit,.wx-warn').count() === 0, `${T}: without a town nothing is asked and no weather shows`);
    await p.evaluate(() => openTaskDialog()); await wait(); ok(await p.locator('[data-outdoor-row]').count() === 0, `${T}: no outdoor switch without a town`); await back();

    /* ---- Settings > Weather ---- */
    await p.click('#settings'); await p.click('[data-settings-group=weather] summary'); await wait();
    ok(await p.locator('#weatherSlot [data-weather]').count() === 0 && /Not set/.test(await p.locator('#weatherSlot').textContent()), `${T}: Settings asks only for the town first`);
    const pickTown = async () => { await p.click('#weatherSlot [data-field=town]'); await wait(); await top().locator('input[type=search]').fill('62701'); await wait(700); };
    await p.click('#weatherSlot [data-field=town]'); await wait(); await top().locator('input[type=search]').fill('6270'); await wait(700); ok(net.asked.length === 0 && await top().locator('input[type=search]').getAttribute('inputmode') === 'numeric', `${T}: a number keyboard, and nothing is asked before five numbers`); await top().locator('input[type=search]').fill('99999'); await wait(700); ok(/No town found/.test(await top().textContent()), `${T}: no town found says so`);
    await back(); ok(await p.evaluate(() => !weatherTown(appData)) && await p.locator('#settingsPanel').isVisible(), `${T}: Back from the town window keeps Settings open, nothing set`);
    await pickTown(); const list = await top().locator('.choice-option').allTextContents(); ok(list.join('|') === 'Springfield, IllinoisSangamon', `${T}: only US towns in the list: ${list.join(' | ')}`); await shot('town'); ok(await top().locator('.wx-credit a').evaluateAll(l => l.map(a => a.href).join(' ')) === 'https://open-meteo.com/ https://www.geonames.org/', `${T}: the search is credited in its own window`);
    await top().locator('.choice-option').first().click(); await wait(500);
    ok(await p.evaluate(() => JSON.stringify(appData.settings.weather)) === '{"town":{"name":"Springfield","place":"Springfield, Illinois","lat":39.8,"lon":-89.64,"us":true}}', `${T}: the town is saved with a rounded location`);
    const sent = net.asked.filter(u => !/geocoding/.test(u)); ok(sent.length === 3 && sent.every(u => (/gridpoints/.test(u) || /39\.8,-89\.64/.test(u)) && !/Springfield/i.test(u)) && !net.asked.some(u => /open-meteo/.test(u) && !/geocoding/.test(u)), `${T}: the services get only that location (${sent.length} asks)`);
    ok(await p.locator('#weatherSlot [data-weather]').count() === 2 && await p.locator('#weatherSlot a').count() === 0, `${T}: two switches, no credit line`); await p.evaluate(() => scrollTo(0, 0)); await shot('settings');
    await p.click('#settingsCancel'); await wait(400); ok(await p.evaluate(() => !weatherTown(appData)), `${T}: X in Settings takes the town back`);
    await p.click('#settings'); if (!await p.locator('#weatherSlot').isVisible()) await p.click('[data-settings-group=weather] summary'); await p.evaluate(() => setWeather({ town: { name: 'Springfield', place: 'Springfield, England, United Kingdom', lat: 51.5, lon: -1.2, us: false } })); await wait(400);
    ok(/only for towns in the United States/.test(await p.locator('#weatherSlot').textContent()) && !net.asked.some(u => /weather\.gov.*51/.test(u)), `${T}: a town elsewhere gets no wind warnings and says so`);
    await pickTown(); await top().locator('.choice-option').first().click(); await wait(400); await p.click('#settingsDone'); await wait(400);

    /* ---- the forecast on This Week ---- */
    await go('week'); await wait();
    const look = () => p.locator('.day-card .wx').evaluateAll(x => x.map(e => `${e.dataset.wx} ${e.textContent}`).join());
    ok(await look() === 'partsun 47°,cloud 45°,sun 46°,wind 49°,rain 44°,sun 45°,sun 46°', `${T}: icon and high under each date: ${await look()}`);
    ok(!/Open-Meteo|Weather data/.test(await p.locator('#view').textContent()), `${T}: no credit line on This Week (S311)`);
    ok(/Rain likely\. High 44°, low 34°\. Chance of rain 90%\. Gusts up to 22 mph\./.test(await p.locator('.day-card[data-day="4"] .plan-date').getAttribute('aria-label')), `${T}: read out with the date`);
    await p.click('.day-card[data-day="3"] .plan-date'); await wait(); ok(/^Windy\. High 49°/.test(await top().locator('.day-sky').textContent()), `${T}: a tap on the date says more`); await shot('day'); await back();
    /* S383: the weather is a link to the town's page at the National Weather Service, apart from the date's own tap */
    const links = await p.locator('.day-card .wx').evaluateAll(l => l.map(a => { const r = a.getBoundingClientRect(), d = a.previousElementSibling.getBoundingClientRect(); return { href: a.href, blank: a.target === '_blank' && a.rel === 'noopener', clear: r.top - d.bottom, w: r.width, h: r.height, date: d.height, label: a.getAttribute('aria-label') }; }));
    ok(links.length === 7 && links.every(l => l.href === 'https://forecast.weather.gov/MapClick.php?lat=39.8&lon=-89.64' && l.blank), `${T}: each day's weather opens the town's forecast, sending only the rounded location`);
    ok(links.every(l => l.clear >= 2 && l.w >= 44 && l.h >= 44 && l.date >= 44), `${T}: its tap area is clear of the date (${links[0].clear}px) and big enough (${links[0].w} x ${Math.round(links[0].h)}, date ${Math.round(links[0].date)})`);
    ok(links[3].label === 'Windy, high 49°. See the forecast at the National Weather Service', `${T}: read out: ${links[3].label}`);
    await p.context().route('https://forecast.weather.gov/**', r => r.fulfill({ contentType: 'text/html', body: 'forecast' }));
    const place = () => p.evaluate(() => JSON.stringify([location.href, scrollY, [...document.querySelectorAll('.day-card')].map(c => Math.round(c.getBoundingClientRect().top)), document.querySelector('#bottomNav [data-view=week]').className])); await p.locator('.day-card[data-day="3"] .wx').scrollIntoViewIfNeeded(); const placeBefore = await place(); const [tab] = await Promise.all([p.context().waitForEvent('page'), p.click('.day-card[data-day="3"] .wx')]); await wait(); ok(/forecast\.weather\.gov/.test(tab.url()) && await p.locator('dialog[open]').count() === 0, `${T}: a tap opens it outside the app, no window in the app`); await tab.close();
    ok(await p.locator('.day-card .wx').count() === 7 && await place() === placeBefore, `${T}: the app is where it was: ${await place()}`);
    await p.click('.week-selector [data-week-tab="1"]'); await wait(); ok(await p.locator('.day-card .wx').count() === 0, `${T}: nothing past the next 7 days`); await p.click('.week-selector [data-week-tab="0"]'); await wait();

    /* ---- planning an outdoor task ---- */
    const plan = await p.evaluate(() => {
      const base = clone(appData); base.tasks = []; base.doneLog = []; base.weekHistory = []; base.week = null; base.settings.dayTimes = { on: true, minutes: [60, 60, 60, 60, 60, 60, 60] };
      const run = (outdoor, change = () => {}) => { const d = clone(base); for (let i = 0; i < 12; i++) d.tasks.push(makeTask({ name: `Job ${i}`, minutes: 25, every: 1, unit: 'week', lastDone: '2026-12-01', ...(outdoor && i < 6 ? { outdoor: true } : {}) })); change(d); const w = makeWeekPlan(d, '2027-01-04'); return d.tasks.map((t, i) => [i, t, w.entries.filter(e => e.taskId === t.id).map(e => e.day)]); };
      const days = rows => rows.filter(([i]) => i < 6).flatMap(x => x[2]);
      return { plain: days(run(false)), out: days(run(true)), all: run(true).flatMap(x => x[2]).length, onlyWet: days(run(true, d => d.tasks.slice(0, 6).forEach(t => { t.days = [3, 4]; }))),
        set: run(true, d => Object.assign(d.tasks[0], { kind: 'pinned', days: [4], pinnedDay: 4 }))[0][2] };
    });
    ok(plan.plain.some(d => d === 3 || d === 4) && plan.out.length === 6 && !plan.out.some(d => d === 3 || d === 4) && plan.all === 12, `${T}: outdoor tasks keep off the windy and the rainy day (${plan.plain} / ${plan.out}), all 12 tasks planned`);
    ok(plan.onlyWet.length > 0 && plan.onlyWet.every(d => d === 3 || d === 4), `${T}: with only bad days to pick from they are planned as usual (${plan.onlyWet})`);
    ok(plan.set.join() === '4', `${T}: a set day keeps its day`);
    const spare = await p.evaluate(() => { const d = clone(appData), day = x => spareFits(d, { ...d.week, entries: [] }, makeTask({ repeats: false, name: 'x', minutes: 5, outdoor: true }), x); return [day(2), day(4)].join(); });
    ok(spare === 'true,false', `${T}: a task for spare time isn't put on a rainy day`);

    /* ---- the note under a task ---- */
    const LONG = 'Clean the gutters and downspouts all the way around the house and garage';
    const setUp = () => p.evaluate(LONG => { commitChange('t', d => {
      d.tasks = []; d.doneLog = []; d.settings.dayTimes = undefined;
      const T = (name, day, o = {}) => { const t = makeTask({ name, minutes: 30, every: 4, lastDone: '2026-12-01', ...o }); d.tasks.push(t); return (t.parts.length ? t.parts : [null]).map(x => newEntry({ taskId: t.id, partId: x?.id || null, day })); };
      ensureWeek(d, todayString()); d.week.unfit = []; d.week.entries = [...T(LONG, 4, { outdoor: true }), ...T('Dust', 4), ...T('Rake the leaves', 3, { outdoor: true }), ...T('Wash the windows', 4, { outdoor: true, parts: [{ id: 'a', name: 'Front', minutes: 10, lastDone: null }, { id: 'b', name: 'Back', minutes: 10, lastDone: null }] }), ...T('Sweep the porch', 2, { outdoor: true })];
    }); }, LONG);
    await setUp(); await wait();
    const row = n => p.locator('.plan-task').filter({ hasText: n }).first(), tip = n => row(n).locator('.wx-tip p').first().textContent();
    ok(await p.locator('.wx-tip').count() === 3, `${T}: a note under the three outdoor tasks on bad days only`);
    ok(await tip('Clean the gutters') === 'Rain is likely Friday. Saturday looks dry.' && await tip('Rake') === 'Strong wind is likely Thursday. Wednesday looks calmer.', `${T}: the notes: ${await tip('Clean the gutters')} ${await tip('Rake')}`);
    if (width >= 360) ok(await row('Rake').locator('.wx-tip button').evaluateAll(b => b[0].offsetTop === b[1].offsetTop), `${T}: both buttons on one line, longest days too`);
    await row('Clean the gutters').scrollIntoViewIfNeeded(); await shot('tip'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: nothing runs off the side`);
    const dayOf = n => p.evaluate(n => { const t = appData.tasks.find(x => x.name.startsWith(n)); return appData.week.entries.filter(e => e.taskId === t.id).map(e => e.day).join(); }, n);
    await row('Clean the gutters').locator('[data-action=dry-move]').click(); await wait(); ok(await dayOf('Clean') === '5' && await p.locator('.wx-tip').count() === 2, `${T}: Move to Saturday moves it`);
    await undo(); ok(await dayOf('Clean') === '4' && await p.locator('.wx-tip').count() === 3, `${T}: Undo puts it back`); await p.click('#redo'); await wait(); ok(await dayOf('Clean') === '5', `${T}: Redo`); await undo();
    await row('Clean the gutters').locator('[data-action=dry-keep]').click(); await wait(); ok(await dayOf('Clean') === '4' && await p.locator('.wx-tip').count() === 2, `${T}: Keep Friday takes the note away`); await reopen(false); await go('week'); await wait(); ok(await p.locator('.wx-tip').count() === 2, `${T}: it stays away`);
    await row('Wash the windows').locator('[data-action=dry-move]').click(); await wait(); ok(await dayOf('Wash') === '5,5', `${T}: a task's steps move together`);
    await row('Rake').locator('.plan-task-toggle').click(); await wait(); ok(await row('Rake').locator('.wx-tip').count() === 1 && await row('Rake').locator('.task-action').count() === 8, `${T}: the note stays on an opened task`); await shot('tip-open');
    await go('today'); await wait(); ok(await p.locator('.wx-tip').count() === 0, `${T}: Today is only for checking off`);
    await p.evaluate(() => commitChange('t', d => { d.week.entries.forEach(e => { if (e.day === 3) e.done = true; }); })); await go('week'); await wait(); ok(await p.locator('.wx-tip').count() === 0, `${T}: no note on a done task`);
    const none = await p.evaluate(() => { const d = clone(appData), t = d.tasks.find(x => x.name === 'Rake the leaves'), e = d.week.entries.find(x => x.taskId === t.id); Object.assign(e, { done: false, day: 3 }); const was = betterDay(d, [e], todayString()); t.days = [3, 4]; return [was, betterDay(d, [e], todayString()), (e.day = 2, betterDay(d, [e], todayString()))].join(); });
    ok(none === '2027-01-06,,', `${T}: no better day, or a fine day: no note (${none})`);

    /* ---- the switch ---- */
    await p.evaluate(() => openTaskDialog(appData.tasks.find(t => t.name === 'Dust'))); await wait(); const sw = top().locator('[data-field=outdoor]');
    ok(!await sw.isChecked(), `${T}: Edit task has the switch, off`); await sw.scrollIntoViewIfNeeded(); await sw.click(); await shot('edit'); await back(); ok(await p.evaluate(() => !appData.tasks.find(t => t.name === 'Dust').outdoor), `${T}: Back doesn't save it`);
    const saveSwitch = async () => { await p.evaluate(() => openTaskDialog(appData.tasks.find(t => t.name === 'Dust'))); await wait(); await sw.click(); await top().locator('[data-dialog-act=save]').click(); await wait(); };
    await saveSwitch(); ok(await p.evaluate(() => appData.tasks.find(t => t.name === 'Dust').outdoor === true) && await p.locator('.wx-tip').count() === 1, `${T}: saved, and its note shows at once`); await saveSwitch(); ok(await p.evaluate(() => !('outdoor' in appData.tasks.find(t => t.name === 'Dust'))), `${T}: off again leaves nothing behind`);
    await p.evaluate(() => openTaskSettings('outdoor')); await wait(); await shot('list'); ok(await top().locator('[data-set-switch]').count() === 5, `${T}: Outdoor tasks lists them all`);
    await top().locator('.tl-row').filter({ hasText: 'Dust' }).locator('input').click(); await top().locator('[data-dialog-act=save]').click(); await wait(400); ok(await p.evaluate(() => appData.tasks.filter(t => t.outdoor).length) === 5, `${T}: several at once`); await undo(); ok(await p.evaluate(() => appData.tasks.filter(t => t.outdoor).length) === 4, `${T}: one Undo`);

    /* ---- high wind ---- */
    const card = p.locator('.wx-warn'), words = async () => (await card.locator('h3').textContent()) + ' / ' + (await card.locator('p').textContent());
    const see = async alerts => { net.alerts = alerts; await reopen(); };
    await see([alert('Wind Advisory', '2027-01-07T04:00:00', '2027-01-07T22:00:00'), alert('High Wind Warning', '2027-01-07T04:00:00', '2027-01-07T22:00:00', { messageType: 'Cancel' }), alert('High Wind Warning', '2027-01-03T04:00:00', '2027-01-04T08:00:00'), alert('High Wind Warning', '2027-01-07T04:00:00', '2027-01-07T22:00:00', { status: 'Test' })]);
    ok(await card.count() === 0, `${T}: no card for an advisory, a cancelled, an over or a test one`);
    await see([alert('High Wind Watch', '2027-01-07T04:00:00', '2027-01-07T22:00:00')]);
    ok(await words() === 'High wind possible Thursday / Gusts up to 60 mph, from Thursday 4 AM to 10 PM. Is there anything outside to get ready?', `${T}: a watch: ${await words()}`); await shot('watch');
    const hidden = () => p.evaluate(() => JSON.stringify(appData.settings.windSeen)); await card.locator('[data-action=warn-close]').click(); await wait(); ok(await card.count() === 0, `${T}: X closes it`); await reopen(); ok(await card.count() === 0, `${T}: it stays closed (${await hidden()})`);
    await see([alert('High Wind Watch', '2027-01-07T04:00:00', '2027-01-07T22:00:00'), alert('High Wind Warning', '2027-01-07T05:30:00', '2027-01-08T10:00:00', { description: 'gusts of 60 to\n70 mph' })]);
    ok(await words() === 'High wind on Thursday / Gusts up to 70 mph, from Thursday 5:30 AM to Friday 10 AM. Is there anything outside to get ready?', `${T}: a warning after the closed watch shows: ${await words()}`); await shot('card');
    const tasks = () => p.evaluate(() => appData.tasks.filter(t => t.dueDate).map(t => `${t.name} ${t.dueDate.slice(8)} ${t.minutes}`).join('|')), before = await tasks();
    await card.locator('[data-action=warn-prep]').click(); await wait(); ok(await top().locator('[data-wind-pick]:checked').count() === 3 && await top().locator('[data-wind-pick]').count() === 5, `${T}: Pick wind prep: five, three on`);
    await top().locator('[data-wind-add]').click(); await wait(); await top().locator('[data-dialog-act=save]').click(); ok(/Type what to do/.test(await top().textContent()), `${T}: a new one needs a name`); await top().locator('[data-wind=name]').fill('Take down the big wind chime and the hanging baskets on the back porch'); await top().locator('[data-dialog-act=save]').click(); await wait();
    ok(await top().locator('[data-wind-pick]:checked').count() === 4, `${T}: Add to this list turns it on`); await shot('prep'); await back(); ok(await tasks() === before && await card.count() === 1 && await p.evaluate(() => !(appData.prepLists || []).some(l => l.kind === 'wind')), `${T}: Back changes nothing`);
    await card.locator('[data-action=warn-prep]').click(); await wait(); await top().locator('[data-wind-pick]').evaluateAll(x => x.filter(b => b.checked).forEach(b => b.click())); await top().locator('[data-dialog-act=save]').click(); ok(/Turn on at least one/.test(await top().textContent()), `${T}: with none on it asks for one`);
    await top().locator('[data-wind-pick]').nth(2).click(); await top().locator('[data-wind-pick]').nth(3).click();
    ok(await top().locator('[data-field=wind-day]').textContent().then(x => /Jan 6/.test(x)), `${T}: the day before to begin with`); await top().locator('[data-field=wind-day]').click(); await wait(); ok(await top().locator('.choice-option').count() === 4, `${T}: today to the windy day`); await top().locator('.choice-option').nth(1).click(); await wait();
    await top().locator('[data-dialog-act=save]').click(); await wait(400);
    ok(await tasks() === 'Bring in the trash cans 05 5|Charge the phones and flashlights 05 5' && await card.count() === 0 && /2 tasks added for tomorrow/.test(await p.locator('.undo-toast').textContent()), `${T}: added for tomorrow, the card is gone, and it says so`);
    ok(await p.evaluate(() => appData.week.entries.filter(e => e.oneTime && e.day === 1).length) === 2, `${T}: they are on This Week`);
    await undo(); ok(await tasks() === before && await card.count() === 1, `${T}: one Undo takes them away and brings the card back`); await p.click('#redo'); await wait(); ok(await card.count() === 0, `${T}: Redo`);
    const picks = await p.evaluate(() => warnList(appData, 'wind').filter(x => !x.off).map(x => x.id).join()); ok(picks === 'wind-cans,wind-charge', `${T}: it remembers what she picked`);
    // Later: a new storm; and an upgrade from watch to warning with prep already added.
    await see([alert('High Wind Warning', '2027-01-09T04:00:00', '2027-01-09T22:00:00')]); await card.locator('[data-action=warn-prep]').click(); await wait(); ok(await top().locator('[data-wind-pick]:checked').count() === 2 && await top().locator('.wind-added').count() === 0, `${T}: another storm asks again, with those on`); await back();
    await p.evaluate(() => commitChange('t', d => { d.settings.windSeen.date = '2027-01-09'; d.settings.windSeen.level = 'watch'; })); await wait(); await card.locator('[data-action=warn-prep]').click(); await wait(); ok(await top().locator('.wind-added').count() === 2 && await top().locator('[data-wind-pick]:checked').count() === 0, `${T}: after a watch, what was added says so and is off`); await back();
    // Words for other times.
    const say = async (event, start, end, t) => { if (t) await clock(t); await p.evaluate(() => commitChange('t', d => { delete d.settings.windSeen; })); await see([alert(event, start, end, { description: '' })]); const w = await words().catch(() => 'none'); await clock('2027-01-04T09:00:00'); return w.replace(' Is there anything outside to get ready?', ''); };
    let s = await say('High Wind Warning', '2027-01-04T06:00:00', '2027-01-04T22:00:00'); ok(s === 'High wind today / Until 10 PM.', `${T}: already windy: ${s}`);
    if (width === 360) { await card.locator('[data-action=warn-prep]').click(); await wait(); ok(await top().locator('.wind-day').count() === 0, `${T}: then the prep is for today`); await top().locator('[data-dialog-act=save]').click(); await wait(400); ok(await p.locator('.days-task').filter({ hasText: 'Bring in the trash cans' }).count() === 1 && await p.locator('.undo-toast').count() === 0, `${T}: it is on Today, with no message`); await undo(); }
    s = await say('High Wind Warning', '2027-01-05T16:00:00', '2027-01-06T10:00:00'); ok(s === 'High wind tomorrow / From tomorrow 4 PM to Wednesday 10 AM.', `${T}: tomorrow: ${s}`);
    s = await say('Hurricane Warning', '2027-01-07T04:00:00', null); ok(s === 'Hurricane warning for Thursday / From Thursday 4 AM.', `${T}: a hurricane is called one: ${s}`);

    /* ---- the other kinds (S304) ---- */
    await p.evaluate(() => commitChange('t', d => { delete d.settings.windSeen; }));
    const T4 = '2027-01-07T04:00:00', T22 = '2027-01-07T22:00:00';
    const EVENTS = { wind: ['High Wind Watch', 'Extreme Wind Warning', 'Hurricane Watch', 'Tropical Storm Warning'], flood: ['Flood Watch', 'Flood Warning', 'Flash Flood Watch', 'Flash Flood Warning', 'Coastal Flood Watch', 'Coastal Flood Warning', 'Storm Surge Watch'], freeze: ['Freeze Watch', 'Freeze Warning', 'Extreme Cold Watch', 'Extreme Cold Warning'], snow: ['Winter Storm Watch', 'Winter Storm Warning', 'Blizzard Warning', 'Ice Storm Warning', 'Lake Effect Snow Warning'], heat: ['Extreme Heat Watch', 'Extreme Heat Warning'], fire: ['Red Flag Warning', 'Fire Weather Watch'], storm: ['Severe Thunderstorm Watch', 'Severe Thunderstorm Warning', 'Tornado Watch', 'Tornado Warning'], none: ['Frost Advisory', 'Wind Advisory', 'Flood Advisory', 'Heat Advisory', 'Winter Weather Advisory', 'Flood Statement', 'Fire Warning', 'Tsunami Warning', 'Storm Warning', 'Gale Warning'] };
    const wrong = await p.evaluate(E => Object.entries(E).flatMap(([k, l]) => l.filter(e => (kindOfEvent(e)?.id || 'none') !== k)), EVENTS); ok(!wrong.length, `${T}: each official name goes to its kind, advisories to none ${wrong}`);
    ok(await p.evaluate(() => { const ids = WARN_KINDS.flatMap(k => k.things.map(x => x[0])); return new Set(ids).size === ids.length && WARN_KINDS.every(k => ICONS[k.icon]); }), `${T}: every starter has its own id, every kind an icon`);
    const cards = () => p.locator('.wx-warn h3').allTextContents().then(l => l.join('|'));
    const pickKinds = ids => p.evaluate(k => commitChange('t', d => { d.settings.weather = { ...d.settings.weather, kinds: k }; }), ids);
    await go('today'); await see([alert('Freeze Warning', T4, T22), alert('Red Flag Warning', T4, T22), alert('Flood Watch', T4, null), alert('High Wind Warning', T4, T22), alert('Extreme Heat Watch', T4, T22), alert('Winter Storm Watch', T4, T22), alert('Severe Thunderstorm Watch', T4, T22)]);
    ok(await cards() === 'High wind on Thursday', `${T}: only the kinds she picked show: ${await cards()}`); const asks = net.asked.length;
    await pickKinds(['wind', 'flood', 'freeze', 'snow', 'heat', 'fire', 'storm']); await wait(); ok(await cards() === 'Freeze warning for Thursday|Wildfire weather on Thursday|High wind on Thursday|Flood watch for Thursday|Extreme heat possible Thursday|Winter storm watch for Thursday|Severe thunderstorm watch for Thursday' && net.asked.length === asks, `${T}: one card for each picked kind, warnings first, without asking again: ${await cards()}`); if (width === 360 && page === 'index.html') await p.screenshot({ path: `${shots}/weather-cards.png`, fullPage: true });
    ok(!/mph/.test(await p.locator('[data-warn=freeze]').textContent()) && /mph/.test(await p.locator('[data-warn=wind]').textContent()) && /Pick wildfire prep/.test(await p.locator('[data-warn=fire]').textContent()), `${T}: gusts only for wind, the button names its kind`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${T}: nothing runs off the side`);
    await p.locator('[data-warn=snow] [data-action=warn-prep]').click(); await wait(); ok(await top().locator('[data-wind-pick]:checked').count() === 3 && await top().locator('.wind-added').count() === 0, `${T}: snow: four, three on`); await shot('snow-prep'); await top().locator('[data-dialog-act=save]').click(); await wait(400);
    ok(!/Winter/.test(await cards()) && /High wind/.test(await cards()) && await p.evaluate(() => appData.settings.warnSeen.snow.date === '2027-01-07' && !appData.settings.windSeen), `${T}: only the snow card is answered`);
    await p.locator('[data-warn=wind] [data-action=warn-prep]').click(); await wait(); ok(await top().locator('.switch-option').filter({ hasText: 'Charge the phones' }).locator('.wind-added').count() === 1 && await top().locator('.wind-added').count() === 1, `${T}: charging the phones, added for snow, says so for wind`); await back();
    await p.locator('[data-warn=flood] [data-action=warn-close]').click(); await wait(); ok(!/Flood/.test(await cards()), `${T}: X closes one card`); await undo(); ok(/Flood/.test(await cards()), `${T}: Undo brings it back`); await undo(); ok(/Winter/.test(await cards()), `${T}: and Undo takes the snow prep back`);
    await p.goto(`${base}/today/${page}`); await wait(500); ok(await p.locator('.wx-warn a').count() === 7, `${T}: Smorgas Today shows the same cards`); await p.locator('[data-warn=heat] [data-action=warn-close]').click(); await wait(); ok(await p.locator('.wx-warn').count() === 6, `${T}: closes one there`); await p.goto(`${base}/${page}`); await wait(400); ok(!/heat/.test(await cards()), `${T}: closed here too`);
    await p.evaluate(() => commitChange('t', d => { delete d.settings.warnSeen; delete d.settings.windSeen; delete d.settings.weather.kinds; })); await see([alert('High Wind Warning', T4, T22)]); ok(await cards() === 'High wind on Thursday', `${T}: settings saved before this start with high wind`);

    /* ---- the day, date and weather sit at the top of every day card (S305) ---- */
    await go('week'); await wait(); for (const tab of [0, 1]) { if (tab) { await p.click('.week-selector [data-week-tab="1"]'); await wait(); } const tops = await p.locator('.day-card').evaluateAll(l => l.map(c => Math.round(c.querySelector('.plan-date strong').getBoundingClientRect().top - c.querySelector('.plan-date').getBoundingClientRect().top))); ok(tops.length > 5 && Math.max(...tops) - Math.min(...tops) <= 1, `${T}: ${tab ? 'Next week' : 'This week'}: the day is at the top of every card (${tops})`); const off = await p.evaluate(() => [...document.querySelectorAll('.plan-task-line>.plan-task-toggle')].filter(b => !b.closest('.day-done')).map(b => { const r = document.createRange(); r.selectNodeContents(b.parentElement.querySelector('.plan-task-title')); const line = [...r.getClientRects()].find(x => x.width > 20), s = b.querySelector('svg').getBoundingClientRect(); return Math.abs(s.top + s.height / 2 - line.top - line.height / 2); })); ok(off.length > 0 && Math.max(...off) <= 1.5, `${T}: ${tab ? 'Next week' : 'This week'}: each arrow is level with the first line of its name (S310, ${off.map(x => x.toFixed(1))})`); if (width === 360 && page === 'index.html') await p.screenshot({ path: `${shots}/weather-tops${tab}.png`, fullPage: true }); }
    await p.click('.week-selector [data-week-tab="0"]'); await go('today'); await wait();

    /* ---- the wind list, and the switches ---- */
    await p.click('#settings'); for (const g of ['weather', 'lists']) if (!await p.locator(`[data-settings-group=${g}] .settings-group-content`).isVisible()) await p.click(`[data-settings-group=${g}] summary`);
    ok(await p.locator('#masterListsSlot [data-master-list=wind]').count() === 1, `${T}: the wind list is under Master lists too`); await p.click('#weatherSlot [data-master-list=wind]'); await wait(); await shot('windlist'); await top().locator('.prep-line').first().click(); await wait(); await top().locator('[data-wind=name]').fill('Tie down the swing set'); await top().locator('[data-dialog-act=save]').click(); await wait();
    await top().locator('.prep-line').nth(1).click(); await wait(); await top().locator('[aria-label=Delete]').click(); await wait(); ok(await top().locator('.prep-line').count() === 4, `${T}: change and delete in the list`); await top().locator('[data-dialog-act=save]').click(); await wait(400);
    ok(await p.evaluate(() => warnList(appData, 'wind').map(x => x.name)[0]) === 'Tie down the swing set', `${T}: the list is saved`);
    
    const rows = () => p.locator('#weatherSlot .warn-kind').evaluateAll(l => l.map(x => x.querySelector('span').firstChild.textContent + (x.querySelector('input').checked ? '*' : '') + (x.querySelector('button') ? ' ' + x.querySelector('small').textContent : '')).join('|'));
    ok(await rows() === 'High wind* 4 tasks|Flooding|Freeze|Snow and ice|Extreme heat|Wildfire weather|Thunderstorms', `${T}: seven kinds, only high wind on: ${await rows()}`);
    await p.click('#weatherSlot [data-warn-kind=freeze]'); await wait(); ok(/Freeze\* 4 tasks/.test(await rows()) && await p.evaluate(() => document.activeElement?.dataset.warnKind) === 'freeze' && await p.locator('#masterListsSlot [data-master-list=freeze]').count() === 1, `${T}: a tick gives it a pencil, and its list under Master lists`);
    await p.locator('.warn-kinds').scrollIntoViewIfNeeded(); await shot('kinds'); await p.click('#weatherSlot [data-master-list=freeze]'); await wait(); await shot('freeze-list'); await top().locator('.prep-line').nth(1).click(); await wait(); await top().locator('[aria-label=Delete]').click(); await wait(); await top().locator('[data-dialog-act=save]').click(); await wait(400); ok(/Freeze\* 3 tasks/.test(await rows()) && /High wind\* 4/.test(await rows()), `${T}: its own list changes, the wind list doesn't`);
    await p.click('#weatherSlot [data-warn-kind=freeze]'); await wait(); await p.click('#weatherSlot [data-warn-kind=freeze]'); await wait(); ok(/Freeze\* 3 tasks/.test(await rows()), `${T}: off and on again keeps its list`);
    await p.click('#weatherSlot [data-warn-kind=freeze]'); await wait(); ok(!await p.locator('#weatherSlot [data-master-list=freeze]').count(), `${T}: off: no pencil`);
    await p.click('#weatherSlot [data-weather=wind]'); await wait(); ok(await p.locator('.warn-kind').count() === 0, `${T}: the switch off hides the kinds`); ok(await card.count() === 0, `${T}: the wind switch off: no card`); await p.click('#weatherSlot [data-weather=forecast]'); await wait(); await p.click('#settingsDone'); await wait(); await go('week'); await wait();
    ok(await p.locator('.wx,.wx-credit').count() === 0, `${T}: the forecast switch off: no icons`); await undo(); await undo(); await wait(); ok(await p.locator('.day-card .wx').count() === 7, `${T}: Undo brings them back`);
    // The backup has the town and the list, not the forecast.
    ok(await p.evaluate(() => { const b = JSON.stringify(appData); validateData(JSON.parse(b)); return b.includes('swing set') && b.includes('Springfield') && !b.includes('daysAt'); }), `${T}: a backup has the town and the list, not the forecast`);

    /* ---- what the service sends (S311) ---- */
    const at = (d, h, n, value) => ({ validTime: `${new Date(2027, 0, d, h).toISOString().replace('.000Z', '+00:00')}/PT${n}H`, value });
    const read = (layers, zone = ZONE) => p.evaluate(([l, z]) => readForecast({ properties: Object.fromEntries(Object.entries(l).map(([k, values]) => [k, { values }])) }, z), [layers, zone]);
    let out = await read({ maxTemperature: [at(4, 7, 13, 10)], probabilityOfPrecipitation: [at(4, 0, 5, 90), at(4, 5, 17, 20), at(4, 22, 6, 80)], quantitativePrecipitation: [at(4, 0, 6, 20), at(4, 6, 6, 2.54), at(4, 18, 8, 5.08)], windGust: [at(4, 1, 2, 120), at(4, 12, 2, 40)] });
    ok(out['2027-01-04'].rain === 20 && out['2027-01-04'].inches === 0.2 && out['2027-01-04'].gust === 25 && out['2027-01-04'].hi === 50, `${T}: rain and wind in the night don't count: ${JSON.stringify(out['2027-01-04'])}`);
    out = await read({ maxTemperature: [at(4, 7, 13, 10), at(5, 7, 13, null), { validTime: 'nonsense', value: 5 }], windSpeed: [at(4, 8, 8, 80)], probabilityOfPrecipitation: [at(4, 6, 12, 80)] });
    ok(Object.keys(out).join() === '2027-01-04' && out['2027-01-04'].gust === 50 && out['2027-01-04'].inches === null && out['2027-01-04'].lo === null && await p.evaluate(w => isWet(w) && isWindy(w) && !/low/.test(weatherWords(w)), out['2027-01-04']), `${T}: missing gusts use the wind, a missing rain amount trusts the chance, empty values are left out`);
    out = await read({ maxTemperature: [{ validTime: '2027-01-04T17:00:00+00:00/PT10H', value: 27 }, { validTime: '2027-01-05T17:00:00+00:00/PT10H', value: 28 }] }, 'Pacific/Honolulu'); ok(out['2027-01-04'].hi === 81 && out['2027-01-05'].hi === 82, `${T}: days go by the town's own time`);
    ok(await p.evaluate(() => { try { readForecast({ properties: {} }, 'UTC'); return false; } catch (_) { return true; } }), `${T}: an answer without a forecast is not taken for one`);
    // In the evening today's numbers are gone from the answer; the high stays. Then nothing of today is left.
    const eve = forecast(WEEK); eve.properties.maxTemperature.values.shift(); eve.properties.minTemperature.values.shift(); eve.properties.temperature = { values: [at(4, 19, 4, 1)] };
    await go('week'); await wait(); net.grid = eve; await clock('2027-01-04T20:00:00'); await reopen(false); await go('week'); await wait(); ok(/47°/.test(await p.locator('.day-card[data-day="0"] .wx').textContent()), `${T}: today keeps its high in the evening`);
    const gone = forecast(WEEK); for (const l of Object.values(gone.properties)) l.values.shift(); net.grid = gone; await clock('2027-01-04T23:30:00'); await reopen(false); await go('week'); await wait(); ok(/47°/.test(await p.locator('.day-card[data-day="0"] .wx').textContent()) && await p.locator('.day-card .wx').count() === 7, `${T}: and when nothing is left of today`);
    net.grid = null; await clock('2027-01-04T09:00:00'); net.flaky = 1; await reopen(); await wait(1700); await go('week'); await wait(); ok(net.flaky === 0 && await p.locator('.day-card .wx').count() === 7, `${T}: one error from the service is asked again by itself`);
    net.slow = 1500; await reopen(); await go('week'); await wait(300); ok(await p.locator('.day-card .wx').count() === 7 && await p.evaluate(() => !savedWeather(appData).alertsAt), `${T}: slow warnings don't hold up the forecast`); net.slow = 0; await wait(1500); ok(await p.evaluate(() => !!savedWeather(appData).alertsAt && !!savedWeather(appData).daysAt), `${T}: and come after it`);
    // The forecast kept from the service used before is asked for anew, and not shown until then.
    await p.evaluate(() => { const { src, ...old } = savedWeather(appData); appStorage.write('weather', old); }); net.down = true; await reopen(false); await go('week'); await wait(); ok(await p.locator('.wx').count() === 0, `${T}: the old service's forecast doesn't show`);
    net.down = false; await reopen(false); await go('week'); await wait(300); ok(await p.locator('.day-card .wx').count() === 7, `${T}: and is replaced though it is fresh`);

    /* ---- no connection, and old answers ---- */
    net.down = true; await reopen(false); await go('week'); await wait(); ok(await p.locator('.day-card .wx').count() === 7, `${T}: offline shows the last forecast`);
    await clock('2027-01-05T12:00:00'); await reopen(false); await go('week'); await wait(); ok(await p.locator('.wx,.wx-tip').count() === 0 && await p.locator('.toast,.app-toast').count() === 0, `${T}: one older than a day is not used, and nothing complains`);
    await wait(1800); ok(await p.evaluate(() => { openSettings(); return /can’t be reached right now/.test(document.getElementById('weatherSlot').textContent); }), `${T}: Settings says it can't be reached`); await back();
    net.down = false; await reopen(false); await go('week'); await wait(); ok(await p.locator('.day-card .wx').count() === 6, `${T}: back online: asked again; the day gone by has none`);
    const n = net.asked.length; await reopen(false); ok(net.asked.length === n, `${T}: a fresh answer isn't asked for again`);

    /* ---- the Today app ---- */
    net.alerts = [alert('High Wind Warning', '2027-01-07T04:00:00', '2027-01-07T22:00:00')]; await clock('2027-01-04T09:00:00'); await p.evaluate(() => commitChange('t', d => { delete d.settings.windSeen; })); await wait(); await p.evaluate(() => appStorage.remove('weather'));
    await p.goto(`${base}/today/${page}`); await wait(500); ok(await card.locator('a').getAttribute('href') === `../${page}` && /High wind on Thursday/.test(await words()), `${T}: Smorgas Today has the card, with a link to Smorgas Chored`); await shot('today-app');
    await card.locator('[data-action=warn-close]').click(); await wait(); ok(await card.count() === 0, `${T}: closed there`); await p.goto(`${base}/${page}`); await wait(400); ok(await card.count() === 0, `${T}: and here`);
    const other = await p.evaluate(() => Object.keys(localStorage).filter(k => !/^taskPlanner(Test)?:/.test(k) && /weather/i.test(k)).length); ok(other === 0, `${T}: kept under this app's own storage`);
    ok(errors.length === 0, `${T}: no script errors ${errors.join(' | ')}`); await ctx.close();
  }
  await browser.close(); server.close(); console.log(failures ? `\n${failures} FAILED` : '\nAll weather checks passed'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
