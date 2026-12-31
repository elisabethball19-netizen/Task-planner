/* Weather (O25, her asks 2026-12-30: weather 'for planning outdoor tasks', and 'a forecast pop up with high wind warning'; her pick B, icon and high).
   Shared by Task Planner and the Today app. The forecast comes from Open-Meteo (no key; free for non-commercial use, and it asks for a visible link to it),
   the official wind watches and warnings from the National Weather Service (US only). Only the town's rounded location is sent, never a task.
   data.settings.weather = { town: { name, place, lat, lon, us }, forecast, wind } (both switches on unless false). What the services said is kept on this
   phone only (WEATHER_KEY, not in backups or Undo): { key, daysAt, days: { date: { code, hi, lo, rain, inches, gust } }, alertsAt, alerts }.
   task.outdoor: the app plans the task on a dry day when it can (outdoorOff, used in js/plan.js and js/calendar.js). A new forecast never moves a task
   by itself: the task's line on This Week offers a better day (outdoorTip). entry.dryKeep: the date she kept anyway.
   Wind: a card on Today (windCard) opens data.prepLists' record of kind 'wind' as switches; settings.windSeen = { date, level, tasks } once answered. */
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
const freshFor = (at, ms) => Number.isFinite(at) && at <= Date.now() + HOUR_MS && Date.now() - at < ms;

/* ---------- the forecast for a day ---------- */
function dayWeather(data, date) {
  const saved = savedWeather(data), ahead = daysBetween(todayString(), date);
  return saved && ahead >= 0 && ahead < WEATHER_DAYS && freshFor(saved.daysAt, WEATHER_OLD) ? saved.days?.[date] || null : null;
}
const isSnow = w => (w.code >= 71 && w.code <= 77) || w.code === 85 || w.code === 86;
const isWet = w => w.rain >= WET_CHANCE && w.inches >= WET_INCHES;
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
  return `${weatherLook(w)[1]}. High ${w.hi}°, low ${w.lo}°. ${Number.isFinite(w.rain) ? `Chance of ${isSnow(w) ? 'snow' : 'rain'} ${w.rain}%. ` : ''}${Number.isFinite(w.gust) ? `Gusts up to ${Math.round(w.gust)} mph.` : ''}`.trim();
}
const showsForecast = data => !!weatherTown(data) && weatherSettings(data).forecast !== false;
// Under the date on This Week and Next week: the icon and the day's high.
function dateWeather(date) {
  const w = showsForecast(appData) ? dayWeather(appData, date) : null; if (!w) return '';
  return `<span class="wx" data-wx="${weatherLook(w)[0]}">${icon(weatherLook(w)[0])}${w.hi}°</span>`;
}
function dateWeatherWords(date) { const w = showsForecast(appData) ? dayWeather(appData, date) : null; return w ? weatherWords(w) : ''; }
const weatherLink = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
const forecastCredit = () => `Weather data by ${weatherLink('https://open-meteo.com/', 'Open-Meteo.com')}`;
function weekWeatherCredit() { return showsForecast(appData) && [0, 1, 2, 3, 4, 5, 6].some(d => dayWeather(appData, addDays(todayString(), d))) ? `<p class="wx-credit">${forecastCredit()}</p>` : ''; }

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

/* ---------- high wind ---------- */
const WIND_EVENT = /^(High Wind|Extreme Wind|Hurricane|Hurricane Wind|Typhoon|Tropical Storm|Tropical Storm Wind) (Watch|Warning)$/;
// What is kept of the service's answer. The strongest gust its text names ('gusts up to 60 mph', 'gusts of 60 to 70 mph').
function readAlerts(json) {
  if (!Array.isArray(json?.features)) throw Error('No alerts in the answer');
  return json.features.map(f => f?.properties || {}).filter(p => WIND_EVENT.test(p.event) && p.status === 'Actual' && p.messageType !== 'Cancel' && !/\.(CAN|EXP)\./.test((p.parameters?.VTEC || []).join())).map(p => {
    const text = String(p.description || '').replace(/\s+/g, ' '), gusts = [...text.matchAll(/gusts?\s+(?:(?:of|to|up to|as high as|between|near|around)\s+)*(\d+)(?:\s*(?:to|and|-)\s*(\d+))?\s*mph/gi)].map(m => Number(m[2] || m[1]));
    return { event: p.event, start: p.onset || p.effective, end: p.ends || null, expires: p.expires || null, gust: gusts.length ? Math.max(...gusts) : null };
  }).filter(a => Number.isFinite(Date.parse(a.start)));
}
// The one to show: a warning before a watch, then the first to start. One she has answered stays away, unless the watch became a warning.
function windWarning(data) {
  const saved = savedWeather(data), town = weatherTown(data), now = Date.now(), seen = data.settings.windSeen;
  if (!saved || !town.us || weatherSettings(data).wind === false || !freshFor(saved.alertsAt, WEATHER_OLD)) return null;
  const list = (saved.alerts || []).filter(a => Date.parse(a.end || a.expires) > now).map(a => ({ ...a, level: / Warning$/.test(a.event) ? 'warning' : 'watch', date: localDateString(new Date(a.start)) }));
  const known = a => seen && Math.abs(daysBetween(seen.date, a.date)) <= 1 && (seen.level === 'warning' || a.level === 'watch');
  return list.filter(a => !known(a)).sort((a, b) => (a.level === 'watch') - (b.level === 'watch') || Date.parse(a.start) - Date.parse(b.start))[0] || null;
}
function windWords(a) {
  const today = todayString(), start = new Date(a.start), end = a.end && new Date(a.end), begun = start <= new Date(), date = begun ? today : a.date, day = weatherDay(date, today);
  const on = date > addDays(today, 6) ? eventDateText(date) : day, near = date <= addDays(today, 1);
  const time = d => d.toLocaleTimeString(undefined, { hour: 'numeric', ...(d.getMinutes() ? { minute: '2-digit' } : {}) }), dayTime = d => { const x = localDateString(d); return `${x > addDays(today, 6) ? eventDateText(x) : weatherDay(x, today)} ${time(d)}`; };
  const title = /^High Wind/.test(a.event) ? `High wind ${a.level === 'watch' ? 'possible ' : near ? '' : 'on '}${on}` : `${a.event.charAt(0)}${a.event.slice(1).toLowerCase()} ${near ? '' : 'for '}${on}`;
  const until = !end ? '' : localDateString(end) === date ? time(end) : dayTime(end);
  const when = begun ? until ? `until ${until}` : 'now' : `from ${dayTime(start)}${until ? ` to ${until}` : ''}`;
  return { title, text: capitalize(`${a.gust ? `gusts up to ${a.gust} mph, ` : ''}${when}.`), date };
}
// button: what opens the prep list (the Today app links to Task Planner instead).
function windCard(button = '<button type="button" class="week-nudge" data-action="wind-prep">Pick wind prep</button>') {
  const a = windWarning(appData); if (!a) return '';
  const { title, text } = windWords(a);
  return `<section class="days-card wx-warn" aria-label="${escapeHtml(title)}"><button type="button" class="iconbtn wx-x" data-action="wind-close" title="Close" aria-label="Close">${icon('close')}</button><h3>${icon('wind')}<span>${escapeHtml(title)}</span></h3>
    <p>${escapeHtml(text)} Is there anything outside to get ready?</p><div class="restock-ask-actions">${button}</div></section>`;
}
const seenWind = (d, a, tasks = {}) => { d.settings.windSeen = { date: a.date, level: a.level, tasks: { ...(d.settings.windSeen && Math.abs(daysBetween(d.settings.windSeen.date, a.date)) <= 1 ? d.settings.windSeen.tasks : {}), ...tasks } }; };
function closeWindCard() { const a = windWarning(appData); if (a) commitChange('Close wind warning', d => seenWind(d, a)); }

/* The list, kept like the other prep lists: what to get ready before high wind. off: not turned on to begin with; it follows what she picked last time. */
const STARTER_WIND = [['wind-trampoline', 'Tie down the trampoline', 15], ['wind-cushions', 'Put away the patio cushions', 10], ['wind-cans', 'Bring in the trash cans', 5], ['wind-charge', 'Charge the phones and flashlights', 5, true], ['wind-car', 'Park away from the big tree', 5, true]]
  .map(([id, name, minutes, off]) => ({ id, name, minutes, ...(off ? { off } : {}) }));
function windList(data) { return (data.prepLists || []).find(l => l.kind === 'wind')?.prep || STARTER_WIND; }
function saveWindList(d, prep) {
  if (!Array.isArray(d.prepLists)) d.prepLists = [];
  let rec = d.prepLists.find(l => l.kind === 'wind'); if (!rec) { rec = { id: newId(), kind: 'wind' }; d.prepLists.push(rec); }
  touch(rec).prep = clone(prep);
}
const windSummary = () => { const n = windList(appData).length; return n === 1 ? '1 task' : `${n} tasks`; };
function openWindItem(item, onSave, onDelete = null) {
  const dialog = openFormDialog({
    title: item ? 'Edit wind prep' : 'Add wind prep', deleteLabel: 'Delete',
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<input type="text" class="field-input" data-wind="name" aria-label="What to do" placeholder="Like Close the shed" value="${escapeHtml(item?.name || '')}">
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
function openWindList() {
  const list = clone(windList(appData)), before = JSON.stringify(list);
  return openFormDialog({
    title: 'High wind prep',
    build: body => {
      body.classList.add('cal-dialog');
      const draw = () => {
        body.innerHTML = `<p class="field-hint">When high wind is coming, you pick from this list on Today.</p><div class="prep-lines wind-lines">${list.map((x, i) => `<button type="button" class="prep-line prep-line-two" data-wind-index="${i}"><span class="prep-line-name">${escapeHtml(x.name)}</span>${x.minutes ? `<span class="prep-line-sub">${minutesText(x.minutes)}</span>` : ''}</button>`).join('') || '<p class="cal-none">Nothing here yet.</p>'}</div>
          ${boxAddRow('data-wind-add', 'Add wind prep', 'Add wind prep')}`;
      };
      body.addEventListener('click', e => {
        const line = e.target.closest('[data-wind-index]'), i = Number(line?.dataset.windIndex);
        if (line) openWindItem(list[i], next => { Object.assign(list[i], next); draw(); }, () => { list.splice(i, 1); draw(); });
        else if (e.target.closest('[data-wind-add]')) openWindItem(null, next => { list.push({ id: newId(), ...next }); draw(); });
      });
      draw();
    },
    onSave: () => JSON.stringify(list) === before || commitChange('High wind prep', d => saveWindList(d, list))
  });
}
// From the card on Today: switches for this time, and the day to do them.
function openWindPrep() {
  const a = windWarning(appData); if (!a) return;
  const today = todayString(), { title, date } = windWords(a), last = date > today ? date : today, list = clone(windList(appData)), seen = appData.settings.windSeen;
  const added = seen && Math.abs(daysBetween(seen.date, a.date)) <= 1 ? new Set(Object.entries(seen.tasks || {}).filter(([, id]) => findTask(id)).map(([id]) => id)) : new Set();   // since the watch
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
        if (e.target.closest('[data-wind-add]')) openWindItem(null, next => { const x = { id: newId(), ...next }; list.push(x); picked.add(x.id); draw(); });
        else if (e.target.closest('[data-field=wind-day]')) openChoiceDialog({ title: 'Do it on', choices: days.map(d => ({ value: d, label: dayText(d) })), value: on, onPick: d => { on = d; draw(); } });
      });
      draw();
    },
    onSave: () => {
      const mine = list.filter(x => picked.has(x.id)); if (!mine.length) throw Error('Turn on at least one.');
      const ok = commitChange('High wind prep', d => {
        const tasks = {};
        for (const x of mine) tasks[x.id] = addOneTimeTask(d, today, { name: x.name, minutes: x.minutes ?? DEFAULT_MINUTES, dueDate: on }).id;
        for (const x of list) if (!added.has(x.id)) { if (picked.has(x.id)) delete x.off; else x.off = true; }
        saveWindList(d, list); seenWind(d, a, tasks);
      });
      if (ok && on !== today) afterDialogClosed(() => showUndoToast(`${mine.length === 1 ? '1 task' : `${mine.length} tasks`} added for ${dayText(on).replace('Tomorrow', 'tomorrow')}`));   // not in sight on Today
      return ok;
    }
  });
}

/* ---------- asking the services ---------- */
async function weatherJson(url) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
  try { const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw Error(`Weather service said ${r.status}`); return await r.json(); } finally { clearTimeout(timer); }
}
function readForecast(json) {
  const d = json?.daily, num = (list, i, round) => { const n = list?.[i]; return Number.isFinite(n) ? round ? Math.round(n) : n : null; }, out = {}; if (!Array.isArray(d?.time)) throw Error('No forecast in the answer');
  d.time.forEach((date, i) => { const w = { code: num(d.weather_code, i), hi: num(d.temperature_2m_max, i, true), lo: num(d.temperature_2m_min, i, true), rain: num(d.precipitation_probability_max, i, true), inches: num(d.precipitation_sum, i), gust: num(d.wind_gusts_10m_max, i) }; if (isDateString(date) && w.code !== null && w.hi !== null && w.lo !== null) out[date] = w; });
  return out;
}
let weatherBusy = '', weatherTried = { key: '', at: 0 }, weatherFailed = false;
// Asks for what is missing or old; without a connection it stays quiet and tries again the next time the app is opened.
async function refreshWeather() {
  const town = weatherTown(appData), key = townKey(town); if (!key || weatherBusy === key) return;
  const saved = savedWeather(appData) || { key }, wind = town.us && weatherSettings(appData).wind !== false;
  const want = { days: !freshFor(saved.daysAt, DAYS_FRESH), alerts: wind && !freshFor(saved.alertsAt, ALERTS_FRESH) };
  if (!want.days && !want.alerts) return;
  if (weatherTried.key === key + wind && Date.now() - weatherTried.at < 60000 && weatherFailed) return;
  weatherBusy = key; weatherTried = { key: key + wind, at: Date.now() }; drawWeatherSlot();
  const at = `latitude=${town.lat}&longitude=${town.lon}`, now = Date.now();
  const [days, alerts] = await Promise.allSettled([
    want.days ? weatherJson(`https://api.open-meteo.com/v1/forecast?${at}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_gusts_10m_max&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=10`).then(readForecast) : null,
    want.alerts ? weatherJson(`https://api.weather.gov/alerts/active?point=${town.lat},${town.lon}`).then(readAlerts) : null]);
  if (weatherBusy === key) weatherBusy = '';
  if (townKey(weatherTown(appData)) !== key) return;   // another town meanwhile
  weatherFailed = days.status === 'rejected' || alerts.status === 'rejected';
  const next = { ...(savedWeather(appData) || { key }) };
  if (days.value) Object.assign(next, { days: days.value, daysAt: now }); if (alerts.value) Object.assign(next, { alerts: alerts.value, alertsAt: now });
  if (days.value || alerts.value) { appStorage.write(WEATHER_KEY, next); if (typeof currentView === 'undefined' || ['today', 'week'].includes(currentView)) renderView(); }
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
  const state = !town ? '' : weatherBusy === townKey(town) ? 'Getting the forecast…' : weatherFailed || !saved?.daysAt ? 'The weather service can’t be reached right now. The app tries again the next time you open it.' : '';
  const html = `<div class="field"><span class="field-label">Your town</span>${pickerButton('town', townKey(town), town ? town.place : 'Not set', 'Your town')}</div>
    <p class="field-hint">Only the town’s location is sent to the weather services, never your tasks.</p>${state ? `<p class="field-hint" role="status">${state}</p>` : ''}
    ${town ? `${sw('forecast', 'Show the forecast on This Week', 'A small icon and the day’s high under each date.')}${town.us ? sw('wind', 'Warn me about high wind', 'A card on Today when an official wind watch or warning is out. It shows when you open the app.') : '<p class="field-hint">Wind warnings are only for towns in the United States.</p>'}
    <button type="button" class="prep-line" data-master-list="wind">High wind prep · ${windSummary()}</button>
    <p class="field-hint">${forecastCredit()}${town.us ? ` and the ${weatherLink('https://www.weather.gov/', 'National Weather Service')}` : ''}</p>` : ''}`;
  if (slot._html !== html) { slot._html = html; slot.innerHTML = html; }
  slot.querySelectorAll('[data-weather]').forEach(el => { el.checked = w[el.dataset.weather] !== false; });
}
function setWeather(change) { return commitChange('Weather', d => { d.settings.weather = { ...weatherSettings(d), ...change }; }); }
function placeName(r) { return [r.name, r.admin1 && r.admin1 !== r.name ? r.admin1 : '', r.country_code === 'US' ? '' : r.country].filter(Boolean).join(', '); }
function openTownDialog() {
  const town = weatherTown(appData); let found = [], turn = 0, timer = 0;
  const dialog = openFormDialog({
    title: 'Your town', noSave: true, deleteLabel: 'Remove town',
    build: body => {
      body.innerHTML = `${searchLine('town-search', '', 'Town or ZIP code')}<p class="field-hint" data-town-note role="status">${town ? escapeHtml(`Now: ${town.place}`) : 'Type your town, then tap it in the list.'}</p><div class="choice-list" role="radiogroup" aria-label="Your town"></div>`;
      const input = body.querySelector('[data-action-input=town-search]'), note = body.querySelector('[data-town-note]'), list = body.querySelector('.choice-list');
      const search = async () => {
        const q = input.value.trim(), mine = ++turn; if (q.length < 3) { found = []; list.innerHTML = ''; note.hidden = false; note.textContent = 'Type your town, then tap it in the list.'; return; }
        try {
          const json = await weatherJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=en&format=json`); if (mine !== turn) return;
          found = (json.results || []).filter(r => Number.isFinite(r.latitude) && Number.isFinite(r.longitude)).sort((a, b) => (b.country_code === 'US') - (a.country_code === 'US'));
          note.hidden = found.length > 0; note.textContent = 'No town found. Try just the name, or the ZIP code.';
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
