/* Weather (O25, her asks 2026-12-30: weather 'for planning outdoor tasks', and 'a forecast pop up with high wind warning'; her pick B, icon and high).
   Shared by Task Planner and the Today app. The forecast and the official watches and warnings come
   from the National Weather Service (S311; US only, no key, public domain, no credit asked; it is named under the ?). Only the ZIP code search is Open-Meteo's (free
   for non-commercial use; its credit is in the Your town window). Only the town's rounded location is sent, never a task.
   data.settings.weather = { town: { name, place, lat, lon, us }, forecast, wind, kinds } (forecast and wind, the switch for all
   warnings, are on unless false; kinds = ids of WARN_KINDS she wants, only high wind to begin with). What the services said is kept on this
   phone only (WEATHER_KEY, not in backups or Undo): { key, src, daysAt, days: { date: { code, hi, lo, rain, inches, gust } }, alertsAt, alerts }.
   task.outdoor: the app plans the task on a dry day when it can (outdoorOff, used in js/plan.js and js/calendar.js). A new forecast never moves a task
   by itself: the task's line on This Week offers a better day (outdoorTip). entry.dryKeep: the date she kept anyway.
   Warnings (S304, her ask 2026-12-30: like the store tabs, seven kinds): a card on Today for each kind (warnCards) opens data.prepLists' record of that
   kind as switches; settings.windSeen, or settings.warnSeen[kind] for the others = { date, level, tasks } once answered. */
const WEATHER_KEY = 'weather', WEATHER_DAYS = 7, HOUR_MS = 3600000;
const DAYS_FRESH = 3 * HOUR_MS, ALERTS_FRESH = HOUR_MS / 2, WEATHER_OLD = 24 * HOUR_MS;   // asked again after that long; older than a day is not used
const WET_CHANCE = 50, WET_INCHES = 0.04, WINDY_MPH = 40;
function weatherSettings(data) { const w = data?.settings?.weather; return w && typeof w === 'object' ? w : {}; }
function weatherTown(data) { const t = weatherSettings(data).town; return t && Number.isFinite(t.lat) && Number.isFinite(t.lon) ? t : null; }
const townKey = t => t ? `${t.lat},${t.lon}` : '';
let weatherMemo = { raw: null, value: null };
function savedWeather(data) {
  const key = townKey(weatherTown(data)); if (!key) return null;
  let raw = null; try { raw = window.localStorage.getItem(STORAGE_PREFIX + WEATHER_KEY); } catch (_) { return null; }
  if (raw !== weatherMemo.raw) { let value = null; try { value = JSON.parse(raw); } catch (_) {} weatherMemo = { raw, value }; }
  return weatherMemo.value?.key === key ? weatherMemo.value : null;
}
const FORECAST_SRC = 'nws';   // a forecast kept from the service used before (v364 to v371) is not shown
const hasForecast = saved => saved?.src === FORECAST_SRC;
const freshFor = (at, ms) => Number.isFinite(at) && at <= Date.now() + HOUR_MS && Date.now() - at < ms;

/* ---------- the forecast for a day ---------- */
function dayWeather(data, date) {
  const saved = savedWeather(data), ahead = daysBetween(todayString(), date);
  return hasForecast(saved) && ahead >= 0 && ahead < WEATHER_DAYS && freshFor(saved.daysAt, WEATHER_OLD) ? saved.days?.[date] || null : null;
}
const isSnow = w => (w.code >= 71 && w.code <= 77) || w.code === 85 || w.code === 86;
const isWet = w => w.rain >= WET_CHANCE && (w.inches ?? WET_INCHES) >= WET_INCHES;
const isWindy = w => w.gust >= WINDY_MPH;
function badOutside(data, date) { const w = dayWeather(data, date); return !!w && (isWet(w) || isWindy(w)); }
// Whether the app keeps this task off that day because of the weather.
function outdoorOff(data, task, date) { return !!task?.outdoor && badOutside(data, date); }
function weatherLook(w) {   // [icon, words]
  const wet = isWet(w) ? isSnow(w) ? 'snow' : 'rain' : '';
  if (isWindy(w)) return ['wind', wet ? `Windy, ${wet} likely` : 'Windy'];
  if (wet) return [wet, `${capitalize(wet)} likely`];
  return w.code <= 1 ? ['sun', 'Sunny'] : w.code === 2 ? ['partsun', 'Partly sunny'] : w.code === 45 || w.code === 48 ? ['cloud', 'Foggy'] : ['cloud', 'Cloudy'];
}
function weatherWords(w) {
  return `${weatherLook(w)[1]}. High ${w.hi}°${Number.isFinite(w.lo) ? `, low ${w.lo}°` : ''}. ${Number.isFinite(w.rain) ? `Chance of ${isSnow(w) ? 'snow' : 'rain'} ${w.rain}%. ` : ''}${Number.isFinite(w.gust) ? `Gusts up to ${Math.round(w.gust)} mph.` : ''}`.trim();
}
const showsForecast = data => !!weatherTown(data) && weatherSettings(data).forecast !== false;
// Under the date on This Week and Next week: the icon and the day's high. A tap opens the town's own page at the National Weather Service
// (S383, Elisabeth's ask 2027-01-01); like the forecast itself it gets the rounded location, nothing else.
const forecastPage = town => `https://forecast.weather.gov/MapClick.php?lat=${town.lat}&amp;lon=${town.lon}`;
function dateWeather(date) {
  const w = showsForecast(appData) ? dayWeather(appData, date) : null; if (!w) return '';
  const [look, words] = weatherLook(w);
  return `<a class="wx" data-wx="${look}" href="${forecastPage(weatherTown(appData))}" target="_blank" rel="noopener" aria-label="${words}, high ${w.hi}°. See the forecast at the National Weather Service">${icon(look)}${w.hi}°</a>`;
}
function dateWeatherWords(date) { const w = showsForecast(appData) ? dayWeather(appData, date) : null; return w ? weatherWords(w) : ''; }
const weatherLink = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;

/* ---------- a drier day for an outdoor task ---------- */
// The nearest day without rain or strong wind that can take these lines of one task, one with room first; null: there is none, or nothing is wrong.
function betterDay(data, lines, today) {
  const week = data.week, task = entryTask(data, lines[0]), date = addDays(week.weekStart, lines[0].day);
  if (date < today || !outdoorOff(data, task, date) || lines.some(e => e.done || e.skipped || e.dryKeep === date)) return null;
  const rules = apartRules(data), minutes = taskHelper(data, task) ? 0 : lines.reduce((n, e) => n + entryMinutes(data, e), 0), out = [];
  for (let k = 0; k < WEATHER_DAYS; k++) {
    const to = addDays(today, k), day = daysBetween(week.weekStart, to);
    if (to === date || !dayWeather(data, to) || badOutside(data, to)) continue;
    if (day > 6 ? (isRepeating(task) && rhythmDays(task) <= 14) || !dayFits(data, task, to) : !dayTakes(data, lines, day, rules)) continue;   // one that comes often has its own turn next week
    out.push({ date: to, rank: [day > 6 || dayRoom(data, to, week.nudge) - spareLoad(data, week, day) >= minutes ? 0 : 1, day > 6 ? 1 : 0, Math.abs(daysBetween(date, to))] });
  }
  return out.sort((a, b) => a.rank.map((x, i) => x - b.rank[i]).find(x => x) || 0)[0]?.date || null;
}
const weatherDay = (date, today) => date === today ? 'today' : date === addDays(today, 1) ? 'tomorrow' : WEEKDAYS[weekdayOf(date)];
function outdoorTip(lines) {
  const today = todayString(), to = betterDay(appData, lines, today); if (!to) return '';
  const date = addDays(appData.week.weekStart, lines[0].day), w = dayWeather(appData, date), wet = isWet(w), ids = lines.map(e => e.id).join(' ');
  const text = `${wet ? isSnow(w) ? 'Snow' : 'Rain' : 'Strong wind'} is likely ${weatherDay(date, today)}. ${capitalize(weatherDay(to, today))} looks ${wet ? 'dry' : 'calmer'}.`;
  const button = (act, day, word) => `<button type="button" class="week-nudge" data-action="${act}" data-ids="${escapeHtml(ids)}" data-date="${day}">${word} ${weatherDay(day, today)}</button>`;
  return `<div class="wx-tip"><p>${icon(weatherLook(w)[0])}<span>${text}</span></p><div class="restock-ask-actions">${button('dry-move', to, 'Move to')}${button('dry-keep', date, 'Keep')}</div></div>`;
}
function answerOutdoor(button) {
  const today = todayString(), date = button.dataset.date, lines = button.dataset.ids.split(' ').map(id => findEntry(appData, id)).filter(Boolean); if (!lines.length) return;
  if (button.dataset.action === 'dry-keep') { commitChange('Keep the day', d => { for (const { id } of lines) touch(findEntry(d, id)).dryKeep = date; }); return; }
  openEntry = null;
  if (!commitChange('Move task', d => { for (const { id } of lines) rescheduleEntry(d, id, date, today); })) return;
  const day = daysBetween(appData.week.weekStart, date);
  if (day <= 6) flashTasks(lines.map(e => ({ taskId: e.taskId, partId: e.partId || null, day }))); else showUndoToast(`Moved to ${eventDateText(date)}`);   // next week is out of sight
}

/* ---------- warnings ---------- */
// One entry for each kind; add or drop one here. is: the official names it covers (watches and warnings; the milder advisories are left out).
// say: words in place of the official name, for one few people know. things = [id, name, minutes, true = not turned on to begin with].
const WARN_KINDS = [
  { id: 'wind', name: 'High wind', icon: 'wind', prep: 'wind', title: 'High wind prep', outside: true, is: /^(High Wind|Extreme Wind|Hurricane|Hurricane Wind|Typhoon|Tropical Storm|Tropical Storm Wind) (Watch|Warning)$/, say: /^High Wind/, like: 'Close the shed',
    things: [['wind-trampoline', 'Tie down the trampoline', 15], ['wind-cushions', 'Put away the patio cushions', 10], ['wind-cans', 'Bring in the trash cans', 5], ['wind-charge', 'Charge the phones and flashlights', 5, true], ['wind-car', 'Park away from the big tree', 5, true]] },
  { id: 'flood', name: 'Flooding', icon: 'flood', prep: 'flood', title: 'Flood prep', is: /^(Flood|Flash Flood|Coastal Flood|Lakeshore Flood|Storm Surge) (Watch|Warning)$/, like: 'Check the sump pump',
    things: [['flood-drains', 'Clear the gutters and drains', 20], ['flood-lift', 'Move things up off the ground', 15], ['flood-car', 'Park on higher ground', 5, true], ['flood-charge', 'Charge the phones and flashlights', 5, true]] },
  { id: 'freeze', name: 'Freeze', icon: 'freeze', prep: 'freeze', title: 'Freeze prep', is: /^(Freeze|Hard Freeze|Extreme Cold) (Watch|Warning)$/, like: 'Bring in the hose',
    things: [['freeze-faucets', 'Cover the outdoor faucets', 10], ['freeze-hoses', 'Disconnect the hoses', 10], ['freeze-plants', 'Cover or bring in the plants', 15], ['freeze-drip', 'Let a faucet drip overnight', 5, true]] },
  { id: 'snow', name: 'Snow and ice', icon: 'snow', prep: 'snow', title: 'Snow and ice prep', is: /^(Winter Storm|Blizzard|Ice Storm|Lake Effect Snow) (Watch|Warning)$/, like: 'Fill the bird feeder',
    things: [['snow-shovel', 'Get out the shovel and ice melt', 10], ['snow-food', 'Check the food and water', 10], ['snow-charge', 'Charge the phones and flashlights', 5], ['snow-wood', 'Bring in firewood', 15, true]] },
  { id: 'heat', name: 'Extreme heat', icon: 'sun', prep: 'heat', title: 'Extreme heat prep', is: /^(Extreme|Excessive) Heat (Watch|Warning)$/, say: /./, like: 'Fill the kiddie pool',
    things: [['heat-plants', 'Water the plants early', 15], ['heat-blinds', 'Close the blinds', 5], ['heat-fans', 'Set up the fans', 10], ['heat-ice', 'Make extra ice', 5, true]] },
  { id: 'fire', name: 'Wildfire weather', icon: 'fire', prep: 'wildfire', title: 'Wildfire prep', outside: true, is: /^(Red Flag Warning|Fire Weather Watch)$/, say: /./, like: 'Mow the dry grass',
    things: [['fire-leaves', 'Clear dry leaves from around the house', 30], ['fire-bag', 'Pack a go bag', 20], ['fire-hoses', 'Put the hoses where they reach', 5], ['fire-wood', 'Move firewood away from the house', 20, true]] },
  { id: 'storm', name: 'Thunderstorms', icon: 'storm', prep: 'storm', title: 'Thunderstorm prep', is: /^(Severe Thunderstorm|Tornado) (Watch|Warning)$/, like: 'Close the windows',
    things: [['storm-cushions', 'Put away the patio cushions', 10], ['storm-unplug', 'Unplug the computers and TV', 5], ['storm-charge', 'Charge the phones and flashlights', 5, true], ['storm-car', 'Park under cover', 5, true]] }];
const warnKind = id => WARN_KINDS.find(k => k.id === id);
const kindOfEvent = event => WARN_KINDS.find(k => k.is.test(event));
const warnKinds = data => { const k = weatherSettings(data).kinds; return WARN_KINDS.filter(x => Array.isArray(k) ? k.includes(x.id) : x.id === 'wind'); };   // in the list's order
// What is kept of the service's answer, every kind, so one picked later shows at once. The strongest gust its text names ('gusts up to 60 mph', 'gusts of 60 to 70 mph').
function readAlerts(json) {
  if (!Array.isArray(json?.features)) throw Error('No alerts in the answer');
  return json.features.map(f => f?.properties || {}).filter(p => kindOfEvent(p.event) && p.status === 'Actual' && p.messageType !== 'Cancel' && !/\.(CAN|EXP)\./.test((p.parameters?.VTEC || []).join())).map(p => {
    const text = String(p.description || '').replace(/\s+/g, ' '), gusts = [...text.matchAll(/gusts?\s+(?:(?:of|to|up to|as high as|between|near|around)\s+)*(\d+)(?:\s*(?:to|and|-)\s*(\d+))?\s*mph/gi)].map(m => Number(m[2] || m[1]));
    return { event: p.event, start: p.onset || p.effective, end: p.ends || null, expires: p.expires || null, gust: gusts.length ? Math.max(...gusts) : null };
  }).filter(a => Number.isFinite(Date.parse(a.start)));
}
const warnSeen = (data, kind) => kind === 'wind' ? data.settings.windSeen : data.settings.warnSeen?.[kind];
// The ones to show, one for each kind she picked: a warning before a watch, then the first to start. One she has answered stays away, unless the watch became a warning.
function weatherWarnings(data) {
  const saved = savedWeather(data), town = weatherTown(data), now = Date.now();
  if (!saved || !town.us || weatherSettings(data).wind === false || !freshFor(saved.alertsAt, WEATHER_OLD)) return [];
  const on = warnKinds(data).map(k => k.id), list = (saved.alerts || []).filter(a => Date.parse(a.end || a.expires) > now).map(a => ({ ...a, kind: kindOfEvent(a.event)?.id, level: / Warning$/.test(a.event) ? 'warning' : 'watch', date: localDateString(new Date(a.start)) }));
  const known = a => { const seen = warnSeen(data, a.kind); return seen && Math.abs(daysBetween(seen.date, a.date)) <= 1 && (seen.level === 'warning' || a.level === 'watch'); };
  return list.filter(a => on.includes(a.kind) && !known(a)).sort((a, b) => (a.level === 'watch') - (b.level === 'watch') || Date.parse(a.start) - Date.parse(b.start)).filter((a, i, all) => all.findIndex(x => x.kind === a.kind) === i);
}
const warningOf = kind => weatherWarnings(appData).find(a => a.kind === kind);
function warnWords(a) {
  const kind = warnKind(a.kind), today = todayString(), start = new Date(a.start), end = a.end && new Date(a.end), begun = start <= new Date(), date = begun ? today : a.date, day = weatherDay(date, today);
  const on = date > addDays(today, 6) ? eventDateText(date) : day, near = date <= addDays(today, 1);
  const time = d => d.toLocaleTimeString(undefined, { hour: 'numeric', ...(d.getMinutes() ? { minute: '2-digit' } : {}) }), dayTime = d => { const x = localDateString(d); return `${x > addDays(today, 6) ? eventDateText(x) : weatherDay(x, today)} ${time(d)}`; };
  const title = kind.say?.test(a.event) ? `${kind.name} ${a.level === 'watch' ? 'possible ' : near ? '' : 'on '}${on}` : `${a.event.charAt(0)}${a.event.slice(1).toLowerCase()} ${near ? '' : 'for '}${on}`;
  const until = !end ? '' : localDateString(end) === date ? time(end) : dayTime(end);
  const when = begun ? until ? `until ${until}` : 'now' : `from ${dayTime(start)}${until ? ` to ${until}` : ''}`;
  return { title, text: capitalize(`${a.gust && a.kind === 'wind' ? `gusts up to ${a.gust} mph, ` : ''}${when}.`), date };
}
// link: the Today app's address of Task Planner, where the prep list opens instead.
function warnCards(link = '') {
  return weatherWarnings(appData).map(a => {
    const kind = warnKind(a.kind), { title, text } = warnWords(a), pick = `Pick ${kind.prep} prep`;
    return `<section class="days-card wx-warn" data-warn="${kind.id}" aria-label="${escapeHtml(title)}"><button type="button" class="iconbtn wx-x" data-action="warn-close" data-kind="${kind.id}" title="Close" aria-label="Close">${icon('close')}</button><h3>${icon(kind.icon)}<span>${escapeHtml(title)}</span></h3>
    <p>${escapeHtml(text)} Is there anything ${kind.outside ? 'outside ' : ''}to get ready?</p><div class="restock-ask-actions">${link ? `<a class="week-nudge" href="${link}">${pick} in Smorgas Chored</a>` : `<button type="button" class="week-nudge" data-action="warn-prep" data-kind="${kind.id}">${pick}</button>`}</div></section>`;
  }).join('');
}
function setWarnSeen(d, a, tasks = {}) {
  const was = warnSeen(d, a.kind), seen = { date: a.date, level: a.level, tasks: { ...(was && Math.abs(daysBetween(was.date, a.date)) <= 1 ? was.tasks : {}), ...tasks } };
  if (a.kind === 'wind') d.settings.windSeen = seen; else d.settings.warnSeen = { ...d.settings.warnSeen, [a.kind]: seen };
}
function closeWarnCard(kind) { const a = warningOf(kind); if (a) commitChange('Close weather warning', d => setWarnSeen(d, a)); }

/* The lists, kept like the other prep lists: what to get ready. off: not turned on to begin with; it follows what she picked last time. */
const starterWarn = kind => warnKind(kind).things.map(([id, name, minutes, off]) => ({ id, name, minutes, ...(off ? { off } : {}) }));
function warnList(data, kind) { return (data.prepLists || []).find(l => l.kind === kind)?.prep || starterWarn(kind); }
function saveWarnList(d, kind, prep) {
  if (!Array.isArray(d.prepLists)) d.prepLists = [];
  let rec = d.prepLists.find(l => l.kind === kind); if (!rec) { rec = { id: newId(), kind }; d.prepLists.push(rec); }
  touch(rec).prep = clone(prep);
}
const warnSummary = kind => { const n = warnList(appData, kind).length; return n === 1 ? '1 task' : `${n} tasks`; };
function openWarnItem(kind, item, onSave, onDelete = null) {
  const { prep, like } = warnKind(kind), dialog = openFormDialog({
    title: `${item ? 'Edit' : 'Add'} ${prep} prep`, deleteLabel: 'Delete',
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<input type="text" class="field-input" data-wind="name" aria-label="What to do" placeholder="Like ${like}" value="${escapeHtml(item?.name || '')}">
        <div class="prep-numbers"><input type="number" class="field-input field-number" data-wind="minutes" inputmode="numeric" min="0" max="600" aria-label="Minutes (optional)" placeholder="–" value="${item?.minutes ?? ''}"><span class="field-word">minutes (optional)</span></div>`;
    },
    onSave: () => {
      const [name, m] = ['name', 'minutes'].map(k => dialog.panel.querySelector(`[data-wind=${k}]`).value.trim().replace(/\s+/g, ' ')), minutes = m === '' ? null : Number(m);
      if (!name) throw Error('Type what to do.');
      if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 0 && minutes <= 600)) throw Error('Minutes go from 0 to 600, or leave them empty.');
      onSave({ name, minutes });
    },
    onDelete
  });
  return dialog;
}
// Settings > Weather and Settings > Master lists.
function openWarnList(kind) {
  const { title, prep } = warnKind(kind), list = clone(warnList(appData, kind)), before = JSON.stringify(list);
  return openFormDialog({
    title,
    build: body => {
      body.classList.add('cal-dialog');
      const draw = () => {
        body.innerHTML = `<p class="field-hint">When a warning is out, you pick from this list on Today.</p><div class="prep-lines wind-lines">${list.map((x, i) => `<button type="button" class="prep-line prep-line-two" data-wind-index="${i}"><span class="prep-line-name">${escapeHtml(x.name)}</span>${x.minutes ? `<span class="prep-line-sub">${minutesText(x.minutes)}</span>` : ''}</button>`).join('') || '<p class="cal-none">Nothing here yet.</p>'}</div>
          ${boxAddRow('data-wind-add', `Add ${prep} prep`, `Add ${prep} prep`)}`;
      };
      body.addEventListener('click', e => {
        const line = e.target.closest('[data-wind-index]'), i = Number(line?.dataset.windIndex);
        if (line) openWarnItem(kind, list[i], next => { Object.assign(list[i], next); draw(); }, () => { list.splice(i, 1); draw(); });
        else if (e.target.closest('[data-wind-add]')) openWarnItem(kind, null, next => { list.push({ id: newId(), ...next }); draw(); });
      });
      draw();
    },
    onSave: () => JSON.stringify(list) === before || commitChange(title, d => saveWarnList(d, kind, list))
  });
}
// From the card on Today: switches for this time, and the day to do them.
function openWarnPrep(kind) {
  const a = warningOf(kind); if (!a) return;
  const today = todayString(), { title, date } = warnWords(a), last = date > today ? date : today, list = clone(warnList(appData, kind));
  // Added since the watch, or for another warning around the same day (charging the phones is on several lists).
  const near = k => { const seen = warnSeen(appData, k); return seen && Math.abs(daysBetween(seen.date, a.date)) <= 1 ? Object.entries(seen.tasks || {}).filter(([, id]) => findTask(id)) : []; };
  const own = new Set(near(kind).map(([id]) => id)), names = new Set(WARN_KINDS.filter(k => k.id !== kind).flatMap(k => near(k.id)).map(([, id]) => findTask(id).name.toLowerCase()));
  const added = new Set(list.filter(x => own.has(x.id) || names.has(x.name.toLowerCase())).map(x => x.id));
  const picked = new Set(list.filter(x => !x.off && !added.has(x.id)).map(x => x.id)), dayText = d => d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : eventDateText(d);
  let on = last > today ? addDays(last, -1) : today;
  return openFormDialog({
    title, saveLabel: 'Add to my tasks',
    build: body => {
      const days = []; for (let d = today; d <= last && days.length < 10; d = addDays(d, 1)) days.push(d);
      const draw = () => {
        body.innerHTML = `<p class="field-hint">Turn on what you want to do this time.</p><div class="wind-picks">${list.map(x => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-wind-pick="${escapeHtml(x.id)}"${picked.has(x.id) ? ' checked' : ''}><span>${escapeHtml(x.name)}${added.has(x.id) ? '<small class="wind-added">Already added</small>' : ''}</span></label>`).join('')}</div>
          ${boxAddRow('data-wind-add', 'Add to this list', 'Add to this list')}${days.length > 1 ? `<div class="field wind-day"><div class="field-row setting-line"><span class="field-label">Do it on</span>${pickerButton('wind-day', on, dayText(on), 'Do it on')}</div></div>` : ''}`;
      };
      body.addEventListener('change', e => { const id = e.target.dataset.windPick; if (id) e.target.checked ? picked.add(id) : picked.delete(id); });
      body.addEventListener('click', e => {
        if (e.target.closest('[data-wind-add]')) openWarnItem(kind, null, next => { const x = { id: newId(), ...next }; list.push(x); picked.add(x.id); draw(); });
        else if (e.target.closest('[data-field=wind-day]')) openChoiceDialog({ title: 'Do it on', choices: days.map(d => ({ value: d, label: dayText(d) })), value: on, onPick: d => { on = d; draw(); } });
      });
      draw();
    },
    onSave: () => {
      const mine = list.filter(x => picked.has(x.id)); if (!mine.length) throw Error('Turn on at least one.');
      const ok = commitChange(warnKind(kind).title, d => {
        const tasks = {};
        for (const x of mine) tasks[x.id] = addOneTimeTask(d, today, { name: x.name, minutes: x.minutes ?? DEFAULT_MINUTES, dueDate: on, isNew: false }).id;
        for (const x of list) if (!added.has(x.id)) { if (picked.has(x.id)) delete x.off; else x.off = true; }
        saveWarnList(d, kind, list); setWarnSeen(d, a, tasks);
      });
      if (ok && on !== today) afterDialogClosed(() => showUndoToast(`${mine.length === 1 ? '1 task' : `${mine.length} tasks`} added for ${dayText(on).replace('Tomorrow', 'tomorrow')}`));   // not in sight on Today
      return ok;
    }
  });
}

/* ---------- asking the services ---------- */
// The weather service now and then answers with an error that is gone a moment later, so it is asked twice (tries).
async function weatherJson(url, tries = 1) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
  try { const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw Error(`Weather service said ${r.status}`); return await r.json(); }
  catch (error) { if (tries < 2 || stop.signal.aborted) throw error; } finally { clearTimeout(timer); }
  await new Promise(done => setTimeout(done, 1500));
  return weatherJson(url, tries - 1);
}
const NWS = 'https://api.weather.gov/';
// Two questions: which square of the service's map the town is in (the browser keeps that answer for some hours), then that square's numbers.
async function askForecast(town) {
  const point = (await weatherJson(`${NWS}points/${town.lat},${town.lon}`, 2))?.properties, url = String(point?.forecastGridData || '');
  if (!url.startsWith(NWS)) throw Error('No forecast for this town');
  return readForecast(await weatherJson(url, 2), point.timeZone);
}
/* The service's numbers come as lists of { validTime: '2027-01-04T15:00:00+00:00/PT13H', value } in °C, mm and km/h. Made into one record for each day in the
   town's own time. Rain and wind count from 6 AM to 10 PM, so a shower in the night doesn't make a day wet; the sky counts from 8 AM to 6 PM. */
const DAY_HOURS = [6, 22], SKY_HOURS = [8, 18];
function readForecast(json, timeZone) {
  const layers = json?.properties; if (!Array.isArray(layers?.maxTemperature?.values)) throw Error('No forecast in the answer');
  const clock = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }), known = new Map();
  const local = ms => { if (!known.has(ms)) { const p = Object.fromEntries(clock.formatToParts(ms).map(x => [x.type, x.value])); known.set(ms, { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }); } return known.get(ms); };
  const spans = name => (layers[name]?.values || []).flatMap(({ validTime, value }) => {
    const [from, length] = String(validTime).split('/'), start = Date.parse(from), m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(length || '');
    const hours = m ? Number(m[1] || 0) * 24 + Number(m[2] || 0) + Number(m[3] || 0) / 60 : 0;
    return Number.isFinite(start) && hours > 0 && value !== null && value !== undefined ? [{ start, hours, value }] : [];
  });
  const days = {}, day = date => days[date] ||= {};
  // Every hour of a list that falls in that part of a day.
  const eachHour = (name, [first, end], add) => { for (const { start, hours, value } of spans(name)) for (let h = 0; h < hours; h++) { const at = local(start + h * HOUR_MS); if (at.hour >= first && at.hour < end) add(day(at.date), value, hours); } };
  const most = key => (d, value) => { d[key] = Math.max(d[key] ?? -Infinity, value); }, sum = key => (d, value, hours) => { d[key] = (d[key] || 0) + value / hours; };
  // A high belongs to the day its hours are the middle of; a low, to the morning it ends in.
  for (const { start, hours, value } of spans('maxTemperature')) most('hi')(day(local(start + Math.floor(hours / 2) * HOUR_MS).date), value);
  for (const { start, hours, value } of spans('minTemperature')) { const d = day(local(start + Math.floor(hours - 1) * HOUR_MS).date); d.lo = Math.min(d.lo ?? Infinity, value); }
  eachHour('temperature', [0, 24], most('warmest')); eachHour('probabilityOfPrecipitation', DAY_HOURS, most('rain')); eachHour('windGust', DAY_HOURS, most('gust')); eachHour('windSpeed', DAY_HOURS, most('wind'));
  eachHour('quantitativePrecipitation', DAY_HOURS, sum('mm')); eachHour('snowfallAmount', DAY_HOURS, sum('snow'));
  eachHour('skyCover', SKY_HOURS, (d, value) => { d.sky = (d.sky || 0) + value; d.skyHours = (d.skyHours || 0) + 1; });
  eachHour('weather', SKY_HOURS, (d, value) => { if (Array.isArray(value) && value.some(x => /fog/.test(x?.weather || ''))) d.fog = (d.fog || 0) + 1; });
  const out = {}, F = c => Math.round(c * 9 / 5 + 32), num = n => Number.isFinite(n) ? n : null;
  for (const [date, d] of Object.entries(days)) {
    const c = d.hi ?? d.warmest; if (!isDateString(date) || !Number.isFinite(c)) continue;
    const sky = d.skyHours ? d.sky / d.skyHours : 100, snows = d.snow > 0 && d.snow >= (d.mm || 0) * 3;   // mostly snow, not rain with a few flakes
    const code = snows ? 71 : d.fog > 5 ? 45 : sky <= 30 ? 1 : sky <= 69 ? 2 : 3;   // the service calls up to 69% cloud partly sunny
    const wind = d.gust ?? d.wind;
    out[date] = { code, hi: F(c), ...(Number.isFinite(d.hi) ? {} : { late: true }), lo: Number.isFinite(d.lo) ? F(d.lo) : null, rain: num(d.rain), inches: Number.isFinite(d.mm) ? Math.round(d.mm / 25.4 * 100) / 100 : null, gust: Number.isFinite(wind) ? Math.round(wind / 1.609344) : null };
  }
  return out;
}
// In the evening the service drops what is over: today keeps the high and low it had, and all of it once nothing is left of the day.
function keepToday(days, was) {
  const today = todayString(), now = days[today], old = was?.[today]; if (!old) return days;
  if (!now) return { ...days, [today]: old };
  const next = { ...now, hi: now.late ? Math.max(old.hi, now.hi) : now.hi, lo: now.lo ?? old.lo }; if (now.late && !old.late) delete next.late;
  return { ...days, [today]: now.rain === null && now.gust === null ? old : next };
}
let weatherBusy = '', weatherTried = { key: '', at: 0 }, weatherFailed = false;
// Asks for what is missing or old; without a connection it stays quiet and tries again the next time the app is opened.
async function refreshWeather() {
  const town = weatherTown(appData), key = townKey(town); if (!key || !town.us || weatherBusy === key) return;
  const saved = savedWeather(appData) || { key }, wind = weatherSettings(appData).wind !== false;
  const want = { days: !hasForecast(saved) || !freshFor(saved.daysAt, DAYS_FRESH), alerts: wind && !freshFor(saved.alertsAt, ALERTS_FRESH) };
  if (!want.days && !want.alerts) return;
  if (weatherTried.key === key + wind && Date.now() - weatherTried.at < 60000 && weatherFailed) return;
  weatherBusy = key; weatherTried = { key: key + wind, at: Date.now() }; drawWeatherSlot();
  // Each answer is kept and shown as it comes, so a slow one doesn't hold up the other.
  const keep = change => {
    if (townKey(weatherTown(appData)) !== key) return;   // another town meanwhile
    appStorage.write(WEATHER_KEY, { ...(savedWeather(appData) || { key }), ...change(savedWeather(appData)) });
    if (typeof currentView === 'undefined' || ['today', 'week'].includes(currentView)) renderView();
  };
  const answers = await Promise.allSettled([
    want.days && askForecast(town).then(days => keep(was => ({ src: FORECAST_SRC, days: keepToday(days, hasForecast(was) ? was.days : null), daysAt: Date.now() }))).finally(() => { if (weatherBusy === key) weatherBusy = ''; drawWeatherSlot(); }),
    want.alerts && weatherJson(`${NWS}alerts/active?point=${town.lat},${town.lon}`, 2).then(json => { const alerts = readAlerts(json); keep(() => ({ alerts, alertsAt: Date.now() })); })]);
  if (weatherBusy === key) weatherBusy = '';
  if (townKey(weatherTown(appData)) !== key) return;
  weatherFailed = answers.some(a => a.status === 'rejected');
  drawWeatherSlot();
}
function drawWeatherSlot() { if (typeof renderWeatherSlot === 'function') renderWeatherSlot(); }
// A town picked, taken back with Undo, or restored from a backup; or the wind switch turned on.
let weatherAsked = '';
onDataChange(() => { const now = townKey(weatherTown(appData)) + (weatherSettings(appData).wind !== false); if (now !== weatherAsked) { weatherAsked = now; refreshWeather(); } });

/* ---------- Settings > Weather (js/app.js draws the group) ---------- */
function renderWeatherSlot() {
  const slot = document.getElementById('weatherSlot'); if (!slot) return;
  const w = weatherSettings(appData), town = weatherTown(appData), saved = savedWeather(appData);
  const sw = (key, text, hint) => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-weather="${key}"><span>${text}</span></label><p class="field-hint setting-hint">${hint}</p>`;
  const state = !town?.us ? '' : weatherBusy === townKey(town) ? 'Getting the forecast…' : weatherFailed || !saved?.daysAt || !hasForecast(saved) ? 'The weather service can’t be reached right now. The app tries again the next time you open it.' : '';
  const html = `<div class="field"><span class="field-label">Your town</span>${pickerButton('town', townKey(town), town ? town.place : 'Not set', 'Your town')}</div>
    <p class="field-hint">Only the town’s location is sent to the weather services, never your tasks.</p>${state ? `<p class="field-hint" role="status">${state}</p>` : ''}
    ${!town ? '' : !town.us ? '<p class="field-hint">The forecast and weather warnings are only for towns in the United States.</p>'
      : `${sw('forecast', 'Show the forecast on This Week', 'A small icon and the day’s high under each date.')}${sw('wind', 'Warn me about bad weather', 'A card on Today when an official watch or warning is out. It shows when you open the app. Tap a pencil to change what you do to get ready.')}${w.wind === false ? '' : warnRows()}`}`;
  if (slot._html !== html) { slot._html = html; slot.innerHTML = html; }
  slot.querySelectorAll('[data-weather]').forEach(el => { el.checked = w[el.dataset.weather] !== false; });
}
// Like the store list in Meal Rotation's Settings (Display store tabs, her ask 2026-12-30): a round box for each kind, a pencil on the picked ones.
function warnRows() {
  const on = new Set(warnKinds(appData).map(k => k.id));
  return `<div class="warn-kinds" role="group" aria-label="Warnings you want">${WARN_KINDS.map(k => `<div class="warn-kind${on.has(k.id) ? ' is-on' : ''}"><label><input type="checkbox" class="pick-check" data-warn-kind="${k.id}"${on.has(k.id) ? ' checked' : ''}><span>${k.name}${on.has(k.id) ? `<small>${warnSummary(k.id)}</small>` : ''}</span></label>${on.has(k.id) ? `<button type="button" class="iconbtn" data-master-list="${k.id}" title="Edit ${k.title.toLowerCase()}" aria-label="Edit ${k.title.toLowerCase()}">${icon('edit')}</button>` : ''}</div>`).join('')}</div>`;
}
function setWarnKind(id, on) {
  const kinds = WARN_KINDS.map(k => k.id).filter(k => k === id ? on : warnKinds(appData).some(x => x.id === k));
  setWeather({ kinds }); document.querySelector(`#weatherSlot [data-warn-kind="${id}"]`)?.focus({ preventScroll: true });
}
function setWeather(change) { return commitChange('Weather', d => { d.settings.weather = { ...weatherSettings(d), ...change }; }); }
function placeName(r) { return [r.name, r.admin1 && r.admin1 !== r.name ? r.admin1 : '', r.country_code === 'US' ? '' : r.country].filter(Boolean).join(', '); }
const TOWN_HINT = 'Type your ZIP code, then tap your town.';
// ZIP codes only, so the phone opens its number keyboard (her ask 2026-12-30). The same number can be a code in another country: only US towns are listed.
function openTownDialog() {
  const town = weatherTown(appData); let found = [], turn = 0, timer = 0;
  const dialog = openFormDialog({
    title: 'Your town', noSave: true, deleteLabel: 'Remove town',
    build: body => {
      body.innerHTML = `${searchLine('town-search', '', 'ZIP code')}<p class="field-hint" data-town-note role="status">${town ? escapeHtml(`Now: ${town.place}`) : TOWN_HINT}</p><div class="choice-list" role="radiogroup" aria-label="Your town"></div><p class="wx-credit">Town search by ${weatherLink('https://open-meteo.com/', 'Open-Meteo.com')}, with places from ${weatherLink('https://www.geonames.org/', 'GeoNames')}</p>`;
      const input = body.querySelector('[data-action-input=town-search]'), note = body.querySelector('[data-town-note]'), list = body.querySelector('.choice-list');
      input.inputMode = 'numeric'; input.maxLength = 10; input.autocomplete = 'postal-code';
      const search = async () => {
        const q = input.value.replace(/\D/g, '').slice(0, 5), mine = ++turn; if (q.length < 5) { found = []; list.innerHTML = ''; note.hidden = false; note.textContent = TOWN_HINT; return; }
        try {
          const json = await weatherJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=en&format=json`); if (mine !== turn) return;
          found = (json.results || []).filter(r => Number.isFinite(r.latitude) && Number.isFinite(r.longitude) && r.country_code === 'US');
          note.hidden = found.length > 0; note.textContent = 'No town found for that ZIP code. Check it, or try one nearby.';
        } catch (_) { if (mine !== turn) return; found = []; note.hidden = false; note.textContent = 'The search can’t be reached right now. Check your connection and try again.'; }
        list.innerHTML = found.map((r, i) => `<label class="choice-option"><input type="radio" name="town" value="${i}"><span>${escapeHtml(placeName(r))}${r.admin2 ? `<small>${escapeHtml(r.admin2)}</small>` : ''}</span></label>`).join('');
      };
      input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 400); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(); } });
      list.addEventListener('change', e => {
        const r = found[Number(e.target.value)]; if (!r || dialog.picked) return; dialog.picked = true;
        const round = n => Math.round(n * 100) / 100;   // about half a mile
        if (setWeather({ town: { name: r.name, place: placeName(r), lat: round(r.latitude), lon: round(r.longitude), us: r.country_code === 'US' } })) dialog.close(); else dialog.picked = false;
      });
    },
    onDelete: town ? () => setWeather({ town: null }) : null
  });
  return dialog;
}
