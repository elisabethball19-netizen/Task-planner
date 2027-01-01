/* Plan ahead (D12): the calendar button by the This Week title opens it, like Meal Rotation's Plan ahead button.
   Step one (O11, her go 2026-12-18 23:15): dated reminders and busy days. Since 2026-12-23 reminders are tasks
   (remindersToTasks in js/plan.js); the month shows these events, and past next week the tasks she put on a date (S274, plannedAheadDates).
   Step two (O12, built overnight 2026-12-19 on her "work on things we've discussed"): trips and company.

   Event shape (data.events):
   { id, kind ('busy' | 'trip' | 'company' | 'birthday', see isBirthday), name, date ('YYYY-MM-DD'; first day of the first time),
     start, end (appointments, kind 'busy' since before S175: 'HH:MM', or null for All day and for older ones saved with only a length),
     endDate (trips and company: last day of the first time), repeat ('none' | 'week' | 'month' | 'year'; O15, older
     ones have yearly: true instead), repeatUntil (last day a repeat may start, or null), busy (appointments: minutes, worked out from start and end, or 'day' = All day),
     done (trips and company: { 'prep:<prep id>' (first time) or
     'prep:<prep id>@<start>' (later times): day ticked }),
     extraPrep (trips: [{ id, name, minutes, daysBefore }] added for this trip only, e.g. Arrange cover),
     A job for after a trip (S156) has daysAfter: 0 = the last day of the trip, n = days after it (daysBefore is 0 then);
     read its day through prepDays, prepDate and prepWhenText.
     prepOver (trips, v91: { <master prep id>: { name, minutes, daysBefore } changed for this trip, or { hidden: true } }), changedAt }
   Prep lists (data.prepLists, one record per kind, her answers 2026-12-18 23:12-23:15):
   { id, kind ('trip' | 'company' | 'birthday'), prep: [{ id, name, minutes, daysBefore }] (the same every time, editable),
     keep: [task ids] (company: tasks that never move off those days; an Every day task there goes by its own noCompany, read
     the list through keepSet, S176; trip: tasks that can't wait
     while she's away, offered as an Arrange cover task when she adds a trip), changedAt }
   Appointments (kind 'busy') count as already full when tasks are spread over the week, so fewer land there (All day: none).
   Trip days: see keptOff in js/plan.js and everyDayFilter below; company days are lighter. Prep tasks show on their day (days before the start); one not ticked waits on Today until the start.
   The plain functions come first; the dialogs follow. */
const REPEAT_CHOICES = [['none', 'Doesn’t repeat'], ['week', 'Every week'], ['month', 'Every month'], ['year', 'Every year']];
const REMINDER_WAIT_DAYS = 7;   // how far back something missed is still brought to today when there is no earlier week plan
const PREP_LOOKAHEAD = 91;   // prep tasks are at most 90 days before
const AFTER_MAX = 30;   // after returning: at most this many days after the trip (S156)
/* How much time she wants for tasks on a day with company or a holiday (S357, her wording 2026-12-31 2:34 PM; before, how much they take up, S353):
   settings.awayWork = { company, holidays }, minutes (0 = none, only must-dos, daily tasks and ones with a set day or date) or 'usual', set in
   Company, trips and holidays (js/setlists.js). Never more than the day's own time. Missing = what 2 hours taken (her answer 2026-12-21), or
   what v401 saved in settings.awayTime (minutes taken, or 'day'), leaves of her usual day. */
const COMPANY_LOAD = 120, AWAY_WORK = [0, 15, 30, 45, 60, 90, 120, 180, 240, 'usual'];
function awayWork(data, kind) {
  const v = data.settings?.awayWork?.[kind]; if (AWAY_WORK.includes(v)) return v;
  const was = data.settings?.awayTime?.[kind], taken = was === 'day' ? Infinity : Number.isFinite(was) && was >= 0 ? was : COMPANY_LOAD; if (!taken) return 'usual';
  const day = [...(ownTimes(data) || [PLAIN_DAY])].sort((a, b) => a - b), left = day[Math.floor((day.length - 1) / 2)] - taken;
  return AWAY_WORK.filter(m => m <= Math.max(0, left)).at(-1);
}
// That time for a date: the shorter of the two when both fall on it, Infinity when neither does (or it is her usual time).
function awayLeft(data, date) { const of = (on, kind) => { const v = on ? awayWork(data, kind) : 'usual'; return v === 'usual' ? Infinity : v; }; return Math.min(of(rangeOn(data, date, 'company'), 'company'), of(holidaysOn(data, date).length > 0, 'holidays')); }
// The minutes such a day is short of its usual time, beside what else is on it.
function awayMinutes(data, date, nudge, other = 0) { const left = awayLeft(data, date); return left === Infinity ? 0 : left ? Math.max(0, dayRoom(data, date, nudge) - other - left) : Infinity; }
const RANGE_KINDS = ['trip', 'company'];
// The After returning jobs everyone starts with (S156, her three examples).
function afterJobs() {
  return [{ id: 'trip-water-heater', name: 'Turn on the water heater', minutes: 5, daysBefore: 0, daysAfter: 0 }, { id: 'trip-plants', name: 'Water the plants', minutes: 10, daysBefore: 0, daysAfter: 0 },
    { id: 'trip-unpack', name: 'Unpack', minutes: 30, daysBefore: 0, daysAfter: 0 }];
}
// A trip list saved before S156 gets them once; settings.afterJobs remembers it, so ones she deletes stay gone. Used by normalizeData.
function addAfterJobs(data) {
  if (data.settings.afterJobs) return;
  data.settings = { ...data.settings, afterJobs: true };
  data.prepLists = data.prepLists.map(l => l?.kind === 'trip' && Array.isArray(l.prep) ? { ...l, prep: [...l.prep, ...afterJobs().filter(j => !l.prep.some(p => p.id === j.id))] } : l);
}
/* S386 (Elisabeth's ask 2027-01-01): a prep job timed by her grocery shopping, like freezer meals (S369). p.shop: how many days before
   the last grocery day before the event (0 = on it, S391), null = days before. daysBefore stays on the job: it counts when nobody shops on a known day,
   or not in the week before the event. */
const SHOP_BACK = 7;
function isShopJob(p) { return !isAfterJob(p) && Number.isInteger(p?.shop) && p.shop >= 0; }
const groceryTasks = data => data.tasks.filter(t => isGroceriesTask(t) && !t.paused && isRepeating(t) && !isEveryDayTask(t));
// Her grocery days are known: a repeating groceries task here, else Smorgas Board on this phone (its Shopping day, or the week's first day).
function knowsGroceryDay(data) { return groceryTasks(data).length > 0 || !!readCookList(); }
/* The days a groceries task usually falls on, for weeks that aren't planned yet. Never from the preview of next week: planning a week asks
   for these days itself (busyMinutesOn). An About every task is counted on from its last turn. */
function usualGroceryDays(data, task, from, to) {
  const all = []; for (let d = from; d <= to; d = addDays(d, 1)) all.push(d);
  if (task.kind === 'pinned') return all.filter(d => pinnedDays(task).includes(weekdayOf(d)));
  if (task.kind === 'interval') return intervalDates(task, from, to);
  const turns = (data.week?.entries || []).filter(e => e.taskId === task.id && !e.drop && !e.skipped).map(e => e.moveTo || addDays(data.week.weekStart, e.day));
  const base = [taskLastDone(task), ...turns].filter(Boolean).sort().at(-1), step = Math.max(1, Math.round(rhythmDays(task))); if (!base) return [];
  const out = [];
  for (let k = Math.max(1, Math.floor(daysBetween(base, from) / step) - 1); k < 4000; k++) { let d = addDays(base, step * k); for (let i = 0; i < 7 && !allowedOn(task, weekdayOf(d)); i++) d = addDays(d, 1); if (d > to) break; if (d >= from) out.push(d); }
  return out;
}
// The last grocery day in the week before `start` (never on that day itself), or null.
function groceryDayBefore(data, start) {
  const from = addDays(start, -SHOP_BACK), to = addDays(start, -1), usual = groceryTasks(data), inside = d => d >= from && d <= to;
  if (!usual.length) {
    const list = readCookList(); if (!list) return null;
    const day = WEEKDAYS.indexOf(list.shopDay), first = weekStartOf(start, firstWeekday(data));
    return [addDays(first, -7), first].map(w => day < 0 ? w : addDays(w, offsetOfWeekday(w, day))).filter(inside).at(-1) || null;
  }
  const ids = new Set(data.tasks.filter(isGroceriesTask).map(t => t.id)), w = data.week, log = data.doneLog.filter(l => ids.has(l.taskId)).map(l => l.date), out = log.filter(inside);
  for (const e of w?.entries || []) if (ids.has(e.taskId) && !e.done && !e.drop && entryTask(data, e) && (e.moveTo ? !moveSettled(data, e) : !e.skipped)) out.push(e.moveTo || addDays(w.weekStart, e.day));
  // This week's plan says it all; an earlier week where it was checked off too.
  const weekOf = d => weekStartOf(d, firstWeekday(data)), logged = new Set(log.map(weekOf));
  for (const t of usual) for (const d of usualGroceryDays(data, t, from, to)) if (!(w && d >= w.weekStart && d <= addDays(w.weekStart, 6)) && !(w && d < w.weekStart && logged.has(weekOf(d))) && !keptOff(data, t, d)) out.push(d);
  return out.filter(inside).sort().at(-1) || null;
}
// A job's own day by her groceries, or null when days before counts.
function shopJobDate(data, p, start) { const day = isShopJob(p) ? groceryDayBefore(data, start) : null; return day && addDays(day, -p.shop); }
// Visit lists from before S386: the two starter jobs still on their first days go by her groceries, once; ones she timed herself stay.
function addShopJobs(data) {
  if (data.settings.shopJobs) return;
  data.settings = { ...data.settings, shopJobs: true };
  const was = Object.fromEntries(STARTER_PREP.company.filter(isShopJob).map(p => [p.id, p]));
  data.prepLists = data.prepLists.map(l => l?.kind === 'company' && Array.isArray(l.prep) ? { ...l, prep: l.prep.map(p => was[p?.id] && p.shop === undefined && p.daysBefore === was[p.id].daysBefore ? { ...p, shop: was[p.id].shop } : p) } : l);
}
// Starter prep lists (fixed ids so ticks stay put); she edits them freely.
const STARTER_PREP = {
  trip: [{ id: 'trip-car', name: 'Get the car tuned up', minutes: 60, daysBefore: 14 }, { id: 'trip-mail', name: 'Ask someone to take in the mail', minutes: 10, daysBefore: 7 },
    { id: 'trip-laundry', name: 'Do the laundry for the trip', minutes: 30, daysBefore: 3 }, { id: 'trip-pack', name: 'Pack', minutes: 60, daysBefore: 1 }, ...afterJobs()],
  company: [{ id: 'company-meals', name: 'Plan the meals', minutes: 20, daysBefore: 4, shop: 1 }, { id: 'company-groceries', name: 'Shop for the visit', minutes: 45, daysBefore: 2, shop: 0 },
    { id: 'company-guest-room', name: 'Prepare the guest room', minutes: 30, daysBefore: 1 }],
  birthday: [{ id: 'birthday-shop', name: 'Shop for a gift', minutes: 45, daysBefore: 14 }, { id: 'birthday-wrap', name: 'Wrap the gift', minutes: 15, daysBefore: 2 },
    { id: 'birthday-cake', name: 'Make or order a cake', minutes: 60, daysBefore: 2, off: true }, { id: 'birthday-decorate', name: 'Decorate the house', minutes: 30, daysBefore: 1, off: true }]
};
function prepListFor(data, kind) {
  return (data.prepLists || []).find(l => l.kind === kind) || { id: null, kind, prep: STARTER_PREP[kind].map(x => ({ ...x })), keep: [], changedAt: 0 };
}
// When a job is: days before the first day, or below 0 for after returning (-1 = the last day of the trip, -2 = the day after it).
function isAfterJob(p) { return Number.isInteger(p?.daysAfter); }
function prepDays(p) { return isAfterJob(p) ? -1 - Math.max(0, p.daysAfter) : Math.max(0, Number(p?.daysBefore) || 0); }
function prepDate(event, p, start = event.date, data = appData) { return isAfterJob(p) ? addDays(start, spanDays(event) + Math.max(0, p.daysAfter)) : shopJobDate(data, p, start) || addDays(start, -prepDays(p)); }
// The same as prepDays for one event, where a grocery day may say otherwise.
function prepDaysOf(event, p, start = event.date) { return isShopJob(p) ? daysBetween(prepDate(event, p, start), start) : prepDays(p); }
function isRange(event) { return RANGE_KINDS.includes(event.kind); }
/* Birthdays (S248, her ask 2026-12-30): kind 'birthday', one day, every year, with prep tasks like a trip's: the Birthday prep master list
   (prepLists, kind 'birthday'), prepOver (what this birthday changes; which tasks are on is saved for each) and extraPrep (only this one).
   date = the day she was told, or the date of birth when it is known (born: true, so the age shows); personId = from Settings > People
   (its date follows the person's); notes = gift ideas and so on. A prep task that falls on a trip goes on the day before the trip. */
function isBirthday(event) { return event.kind === 'birthday'; }
function hasPrep(event) { return isRange(event) || isBirthday(event); }
function birthdayAge(event, start) { return event.born ? Number(start.slice(0, 4)) - Number(event.date.slice(0, 4)) : null; }
function birthdayName(name) { return /\bb(irth)?-?day\b/i.test(name) ? name : `${name}’s birthday`; }
function beforeTrips(data, date) {
  for (let n = 0, trip; n < 20 && (trip = rangeOn(data, date, 'trip')); n++) date = addDays(occurrenceOn(trip, date), -1);
  return date;
}
/* One event's prep tasks: the shared list with this event's own changes laid over it (her ask 2026-12-20 16:50: edit
   prep tasks right in the trip window, for this trip only unless saved to the master list), then its own extra ones. */
function eventPrepList(data, event) { return eventPrepAll(data, event).filter(x => !x.hidden).map(x => x.prep); }
/* Every prep task of the event, also the ones switched off for it (her ask 2026-12-20 21:14: a switch per task in the
   trip window shows or hides it on her to-do list for this trip). hidden: a master task's prepOver[id].hidden or an
   extra task's own hidden flag. */
function eventPrepAll(data, event) {
  const over = event.prepOver || {}, strip = o => { const { hidden, ...rest } = o; return rest; };
  // A master task saved as off (p.off, her ask 2026-12-21 7:57 AM) starts off on every trip; a trip's own hidden: false turns it on.
  const lay = (p, o) => ({ ...p, ...('daysBefore' in o && !('shop' in o) ? { shop: null } : {}), ...o });   // days set for this event before S386 stay
  return [...prepListFor(data, event.kind).prep.map(p => ({ prep: over[p.id] ? lay(p, strip(over[p.id])) : p, hidden: over[p.id] && 'hidden' in over[p.id] ? !!over[p.id].hidden : !!p.off, extra: false, changed: !!over[p.id] && Object.keys(strip(over[p.id])).length > 0 })),
    ...(event.extraPrep || []).map(p => ({ prep: strip(p), hidden: !!p.hidden, extra: true, changed: true }))];
}
// Change the shared prep list of a kind inside a commitChange (made from the starters the first time).
function editPrepMaster(d, kind, fn) {
  if (!Array.isArray(d.prepLists)) d.prepLists = [];
  let rec = d.prepLists.find(x => x.kind === kind);
  if (!rec) { const l = prepListFor(d, kind); rec = { id: newId(), kind, prep: l.prep, keep: [] }; d.prepLists.push(rec); }
  rec.prep = rec.prep.map(p => ({ ...p })); fn(rec.prep); touch(rec);
}

/* Repeats (O15, her ask 2026-12-19 10:27): every kind can repeat every week, month or year, optionally until a date.
   Older reminders saved 'yearly: true' before this; they read as every year. A trip or company visit repeats its
   whole range (same length each time). Occurrences are counted from the first date; a monthly one on the 31st
   falls on the last day of shorter months, a yearly one on Feb 29 on Feb 28. */
function repeatOf(event) { return ['week', 'month', 'year'].includes(event.repeat) ? event.repeat : event.yearly ? 'year' : 'none'; }
function isLeapYear(y) { return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0); }
function dateInYear(first, year) { const md = first.slice(5); return md === '02-29' && !isLeapYear(year) ? `${year}-02-28` : `${year}-${md}`; }
function addMonthsClamped(first, k) {
  const m0 = Number(first.slice(5, 7)) - 1 + k, y = Number(first.slice(0, 4)) + Math.floor(m0 / 12), m = ((m0 % 12) + 12) % 12;
  return localDateString(new Date(y, m, Math.min(Number(first.slice(8, 10)), new Date(y, m + 1, 0).getDate())));
}
function startAt(event, k) {
  const r = repeatOf(event);
  return r === 'week' ? addDays(event.date, 7 * k) : r === 'month' ? addMonthsClamped(event.date, k) : r === 'year' ? dateInYear(event.date, Number(event.date.slice(0, 4)) + k) : event.date;
}
// Days after the start that an occurrence also covers (0 for one-day kinds).
function spanDays(event) { return isRange(event) && event.endDate && event.endDate > event.date ? daysBetween(event.date, event.endDate) : 0; }
function rangeDays(event) { return spanDays(event) + 1; }
// Index of the last occurrence starting on or before `date` (-1 when none).
function lastStartIndex(event, date) {
  if (date < event.date) return -1;
  const r = repeatOf(event);
  let k = r === 'none' ? 0 : r === 'week' ? Math.floor(daysBetween(event.date, date) / 7)
    : r === 'month' ? (Number(date.slice(0, 4)) - Number(event.date.slice(0, 4))) * 12 + Number(date.slice(5, 7)) - Number(event.date.slice(5, 7))
    : Number(date.slice(0, 4)) - Number(event.date.slice(0, 4));
  while (k > 0 && (startAt(event, k) > date || (event.repeatUntil && startAt(event, k) > event.repeatUntil))) k--;
  return k;
}
// The start of the occurrence that covers `date`, or null.
function occurrenceOn(event, date) {
  const k = lastStartIndex(event, date); if (k < 0) return null;
  const s = startAt(event, k);
  return date <= addDays(s, spanDays(event)) ? s : null;
}
function occursOn(event, date) { return !!occurrenceOn(event, date); }
// Occurrence starts from `from` to `to` (both included).
function startsBetween(event, from, to) {
  const out = [], once = repeatOf(event) === 'none';
  for (let k = Math.max(0, lastStartIndex(event, from)); k < 4000; k++) {
    const s = startAt(event, k);
    if (s > to || (k > 0 && event.repeatUntil && s > event.repeatUntil)) break;
    if (s >= from) out.push(s);
    if (once) break;
  }
  return out;
}
function rangeOn(data, date, kind) { return (data.events || []).find(e => e.kind === kind && occursOn(e, date)) || null; }
function isTripDay(data, date) { return !!rangeOn(data, date, 'trip'); }
// Tick key of a prep task for one occurrence (the first one keeps the older key, so earlier ticks stay).
function prepDoneKey(event, prepId, start) { return start === event.date && !isBirthday(event) ? `prep:${prepId}` : `prep:${prepId}@${start}`; }
// The prep tasks of one trip or company visit (start = that occurrence's first day), each with its day.
function prepItems(data, event, start = event.date) {
  const list = eventPrepList(data, event);
  return list.map(p => { const key = prepDoneKey(event, p.id, start); const on = prepDate(event, p, start, data); return { prep: p, start, date: isBirthday(event) ? beforeTrips(data, on) : on, done: !!event.done?.[key], doneOn: event.done?.[key] || null }; });
}
// Prep tasks of every occurrence that starts within the next 91 days of `date`, and the After returning ones of those already under way or just over.
function prepAround(data, event, date) {
  const out = startsBetween(event, date, addDays(date, PREP_LOOKAHEAD)).flatMap(s => prepItems(data, event, s));
  if (!eventPrepList(data, event).some(isAfterJob)) return out;
  return [...startsBetween(event, addDays(date, -spanDays(event) - AFTER_MAX - REMINDER_WAIT_DAYS), addDays(date, -1)).flatMap(s => prepItems(data, event, s).filter(x => isAfterJob(x.prep))), ...out];
}
// S175: a day's plans in order: trips, company and All day first, then appointments by their start time.
function eventStart(event) { return event.kind === 'busy' && event.start || ''; }
function eventsOn(data, date) { return (data.events || []).filter(e => occursOn(e, date)).sort((a, b) => eventStart(a).localeCompare(eventStart(b))); }
function appointmentMinutes(data, date) { return eventsOn(data, date).reduce((n, e) => n + (e.kind === 'busy' ? busyMinutes(e) : 0), 0); }
function busyMinutes(event) { return event.busy === 'day' ? Infinity : Number(event.busy) || 0; }
// Minutes a day is already taken: busy events (All day = Infinity), a trip (Infinity), company, and prep tasks due that day.
// Company and holidays leave only the time she wants for tasks then (awayMinutes); company prep tasks due that day come out of it.
// nudge: Busy week / Light week, when it isn't the saved week's.
// trips: false = a trip day isn't counted as full (who may go on one: keptOff in js/plan.js).
function busyMinutesOn(data, date, trips = true, nudge = data.week && date >= data.week.weekStart && date <= addDays(data.week.weekStart, 6) ? data.week.nudge : null) {
  let n = 0, prep = 0;
  for (const e of eventsOn(data, date)) n += e.kind === 'busy' ? busyMinutes(e) : e.kind === 'trip' && trips ? Infinity : 0;
  for (const e of data.events || []) if (hasPrep(e)) for (const x of prepAround(data, e, date)) if (x.date === date && !x.done) prep += Number(x.prep.minutes) || 0;
  return n + awayMinutes(data, date, nudge, n) + prep;
}
/* O20: what Meal Rotation reads (her answers 2026-12-20 4:32-4:39 PM). Days from a week back to nine weeks ahead that
   have anything on them; days with nothing are left out. Each occurrence of a trip or visit has its own id
   ('<event id>@<start>') so Meal Rotation can remember what it already asked about.
   { app:'task-planner', version:1, writtenAt, today, from, to, days: { 'YYYY-MM-DD': {
       trip: { id, name, start, end },                 // away: Meal Rotation leaves the day empty and the rotation waits
       company: { id, name, start, end, guests },      // guests: a number, or null when not filled in
       busy: [names of appointments that get in the way of dinner],    // see busyForDinner (S177)
       plans: [names of all that day's appointments, by time],   // only when some aren't in busy; Meal Rotation prints them
       dayKind: 'busy' | 'light' | 'off' } },          // This Week's day kind (left out when normal)
     household: number of people in Settings > People (0 when none), so Meal Rotation can scale dinner for guests,
     packingFood: [item names in the master packing list's food section(s)] (Meal Rotation copies them once into its
       Trip groceries list, her pick 2026-12-20 4:39 PM: copy once, then the two lists are separate),
     tripFood: { '<trip occurrence id>': [food items switched on for that trip and not fully packed] } (v135) }
   No 'busy' or 'dayKind' on a day she's away. */
// S177 (her yes 2026-12-28 1:07 PM): only an appointment that gets in the way of making dinner is busy in Smorgas Board: one between
// 4 and 7 PM, one of 3 hours or more, All day, or an older one with no times yet.
const DINNER_FROM = 960, DINNER_TO = 1140, LONG_APPOINTMENT = 180;
function busyForDinner(event) {
  if (!event.start || !event.end) return true;
  return busyMinutes(event) >= LONG_APPOINTMENT || (clockMinutes(event.end) > DINNER_FROM && clockMinutes(event.start) < DINNER_TO);
}
const HANDOFF_BACK = 7, HANDOFF_AHEAD = 63;
function calendarHandoff(data, today) {
  const from = addDays(today, -HANDOFF_BACK), to = addDays(today, HANDOFF_AHEAD), days = {};
  const occ = (e, date) => { const start = occurrenceOn(e, date); return { id: `${e.id}@${start}`, name: e.name, start, end: addDays(start, spanDays(e)) }; };
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const day = {}, on = eventsOn(data, date);
    const trip = on.find(e => e.kind === 'trip'), company = on.find(e => e.kind === 'company');
    if (trip) day.trip = occ(trip, date);
    if (company) day.company = { ...occ(company, date), guests: Number.isInteger(company.guests) && company.guests > 0 ? company.guests : null };
    if (!trip) {
      const appts = on.filter(e => e.kind === 'busy'), busy = appts.filter(busyForDinner).map(e => e.name);
      if (busy.length) day.busy = busy;
      if (busy.length < appts.length) day.plans = appts.map(e => e.name);
      const kind = dayKindOn(data, date);
      if (kind !== 'normal') day.dayKind = kind;
    }
    if (Object.keys(day).length) days[date] = day;
  }
  const food = new Set((data.packSections || []).filter(x => /food|snack/i.test(x.name || '')).map(x => x.id));
  const packingFood = (data.packItems || []).filter(i => food.has(i.sectionId)).map(i => i.name).filter(Boolean);
  // tripFood (asked for by Meal Rotation's thread 2026-12-21, her 'Add to shopping list' on trip food): per trip
  // occurrence id, the food-section items switched on for that trip (its own names), leaving out ones fully packed.
  const tripFood = {};
  if (typeof packRows === 'function') for (const d of Object.values(days)) {
    const t = d.trip; if (!t || tripFood[t.id]) continue;
    const ev = (data.events || []).find(e => `${e.id}@${t.start}` === t.id) || (data.events || []).find(e => t.id.startsWith(`${e.id}@`));
    tripFood[t.id] = ev && ev.packing?.[t.start] ? packRows(data, ev, t.start).filter(r => food.has(r.item?.sectionId ?? r.sectionId) && r.got < r.need).map(r => r.name).filter(Boolean) : [];
  }
  return { app: 'task-planner', version: 1, today, from, to, days, household: (data.people || []).length, packingFood, tripFood, ...sharedEventsOut(data, today) };
}
/* O26 (Elisabeth's ask 2026-12-31 8:45 PM: 'event dates would be nice to transfer once'): trips and company are entered once, in either app.
   Only the name, the dates and the kind cross; packing and prep stay here, meals stay in Smorgas Board. Each app writes its own list and reads
   the other's. This app's is in the calendar hand-off: events [{ id, board, name, kind, start, end, base, repeat }] (trips and company that aren't over;
   S375: of one that repeats every month or year its next turn, with id 'event@2027' or 'event@2027-08' and repeat; weekly ones are left out, they show
   on Smorgas Board's days as before. A change there to such a turn changes the whole series, as it does here) and gone [{ id, board, both, on, at }] (deleted here;
   both: delete it there too). Smorgas Board's is readBoardEvents in js/storage.js. An event known in both apps has
   event.board = { id, made, on }: the id there, made: it came from there, and on: the turn of a repeating one it belongs to. How it was last read there is `seen` in SHARED_KNOWN_KEY, out of the
   data, so Undo here counts as a change here. Only what changed there since is taken over, so an event both apps already had keeps its own name and dates until one is changed. base: what Smorgas Board's event was when this
   one was made from it. data.settings.sharedGone keeps the deleted ones until they are over. */
const SHARED_FIELDS = ['name', 'kind', 'start', 'end'];
const SHARED_KNOWN_KEY = 'ui:sharedEvents';   // { known: events Smorgas Board has had, taken: its deletions already done here, seen: { event id: as last read there } }; not in a backup
const sharedState = e => Object.fromEntries(SHARED_FIELDS.map(k => [k, k === 'name' ? String(e.name).trim() : e[k]]));
function eventShared(e, start = e.date) { return { name: e.name.trim(), kind: e.kind, start, end: addDays(start, spanDays(e)) }; }
// The turn of a trip or visit that Smorgas Board gets: { key (its id there), repeat, linked (event.board is about this turn), own }, or null when there is none.
function sharedTurn(e, today = todayString()) {
  const repeat = repeatOf(e); if (!isRange(e) || repeat === 'week') return null;
  const start = repeat === 'none' ? e.date : startsBetween(e, addDays(today, -spanDays(e)), addDays(today, 800))[0]; if (!start) return null;
  // Another turn than the one it was linked for (that one is still on the calendar, so the dates weren't just changed): this one starts afresh.
  const on = e.board?.on, linked = !!e.board && (!on || on === start || !startsBetween(e, on, on).length);
  return { key: repeat === 'none' ? e.id : `${e.id}@${start.slice(0, repeat === 'year' ? 4 : 7)}`, repeat, linked, own: eventShared(e, start) };
}
function sharedEventsOut(data, today) {
  const seen = appStorage.read(SHARED_KNOWN_KEY, null)?.seen || {};
  return { events: (data.events || []).map(e => [e, sharedTurn(e, today)]).filter(([, t]) => t && t.own.end >= today)
    .map(([e, t]) => ({ id: t.key, board: (t.linked && e.board.id) || null, ...t.own, ...(t.repeat !== 'none' ? { repeat: t.repeat } : {}), ...(t.linked && e.board.made && seen[e.id] ? { base: seen[e.id] } : {}) })),
  gone: (data.settings?.sharedGone || []).filter(g => g.on >= today) };
}
/* Undo of a trip or visit just added, or Redo of a deletion, takes it off in Smorgas Board too, if the event there came from this one. to: the data
   about to be shown, which gets the line in sharedGone. */
function trackSharedUndo(was, to, today = todayString()) {
  const there = readBoardEvents(); if (!there) return;
  for (const e of was.events || []) {
    const t = sharedTurn(e, today); if (!t || t.own.end < today || to.events.some(x => x.id === e.id)) continue;
    const item = there.events.find(x => x.task === t.key || (t.linked && x.id === e.board.id)), gone = to.settings.sharedGone || [], old = gone.find(g => g.id === t.key);
    if (!old && !item?.base) continue;
    to.settings = { ...to.settings, sharedGone: [...gone.filter(g => g !== old), { id: t.key, board: item?.id || old?.board || null, both: old ? old.both : true, on: t.own.end, at: Date.now() }] };
  }
}
// The same event under another name, or a day longer or shorter: a word in common, or the same kind on mostly the same days (as in Smorgas Board).
function sameSharedEvent(a, b) {
  if (a.start > b.end || a.end < b.start || (a.kind !== b.kind && a.kind !== 'other')) return 0;
  const length = (x, y) => daysBetween(x, y) + 1, both = length(a.start > b.start ? a.start : b.start, a.end < b.end ? a.end : b.end);
  const share = both / (length(a.start, a.end) + length(b.start, b.end) - both);
  const words = x => x.toLowerCase().replace(/[’']s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !/^(?:the|and|with|our|trip|visit|visits|visiting|company|coming|guests?|vacation|stay|staying|weekend|week|day|days|for|from)$/.test(w)), mine = new Set(words(a.name));
  return a.name.toLowerCase() === b.name.toLowerCase() ? 3 + share : words(b.name).some(w => mine.has(w)) ? 2 + share : a.kind === b.kind && share >= 0.5 ? share : 0;
}
// New name, dates or kind for an event. A trip's packing list moves with its first day, as in openEventDialog.
function setSharedEvent(event, to, was = event.date) {
  const first = event.date, long = daysBetween(to.start, to.end);
  Object.assign(touch(event), { name: to.name, kind: to.kind });
  if (repeatOf(event) === 'none') Object.assign(event, { date: to.start, endDate: to.end });
  else {   // the whole series moves as far as this turn did
    event.date = addDays(first, daysBetween(was, to.start)); if (!startsBetween(event, to.start, to.start).length) event.date = to.start;
    event.endDate = addDays(event.date, long);
    if (was !== to.start && event.done) event.done = Object.fromEntries(Object.entries(event.done).map(([k, v]) => [k.endsWith(`@${was}`) ? k.slice(0, -was.length) + to.start : k, v]));
  }
  if (was !== to.start && event.packing?.[was] && !event.packing[to.start]) { const p = { ...event.packing }; p[to.start] = p[was]; delete p[was]; event.packing = p; }
}
/* What is new in Smorgas Board's list, put into d. Returns { changed, moved (tasks that left a day), names }. Deletions: takeBoardDeletions. */
function applyBoardEvents(d, items, today, known, read) {
  const was = planTimes(d), out = { changed: false, names: [] }, gone = d.settings.sharedGone || [], coming = items.filter(x => x.end >= today);
  for (const item of coming) {
    const now = sharedState(item), turn = e => sharedTurn(e, today), event = d.events.find(e => e.board?.id === item.id && turn(e)?.linked) || d.events.find(e => turn(e)?.key === item.task);
    const link = (e, more) => { const t = turn(e); e.board = { id: item.id, ...more, ...(t && t.repeat !== 'none' ? { on: t.own.start } : {}) }; read[e.id] = now; known.add(t?.key || e.id); };
    if (event) {
      const linked = event.board?.id === item.id, { key, own } = turn(event), seen = (linked && read[event.id]) || (item.base && SHARED_FIELDS.every(k => typeof item.base[k] === 'string') ? sharedState(item.base) : null);
      known.add(key);
      if (seen && SHARED_FIELDS.some(k => now[k] !== seen[k])) {
        const dates = now.start !== seen.start || now.end !== seen.end ? now : own;
        const to = { name: now.name !== seen.name ? now.name : own.name, kind: now.kind !== seen.kind && RANGE_KINDS.includes(now.kind) ? now.kind : own.kind, start: dates.start, end: dates.end };
        if (SHARED_FIELDS.some(k => to[k] !== own[k])) { setSharedEvent(event, to, own.start); out.changed = true; out.names.push(to.name); }
      }
      link(event, linked && event.board.made ? { made: true } : {});
      continue;
    }
    if (gone.some(g => g.board === item.id || g.id === item.task) || (item.task && known.has(item.task)) || d.events.some(e => e.board?.id === item.id)) continue;
    const free = d.events.filter(e => isRange(e) && !coming.some(x => x.id === e.board?.id || x.task === turn(e)?.key));
    const best = free.filter(turn).map(e => [sameSharedEvent(now, turn(e).own), e]).sort((a, b) => b[0] - a[0])[0];
    if (best?.[0]) { link(best[1]); continue; }
    // One that repeats here already covers it.
    if (free.some(e => repeatOf(e) !== 'none' && startsBetween(e, addDays(now.start, -spanDays(e)), now.end).some(s => sameSharedEvent(now, { name: e.name, kind: e.kind, start: s, end: addDays(s, spanDays(e)) })))) continue;
    if (!RANGE_KINDS.includes(now.kind)) continue;
    const made = touch({ id: newId(), kind: now.kind, name: now.name, date: now.start, repeat: 'none', repeatUntil: null, endDate: now.end, start: null, end: null, busy: null, guests: null, extraPrep: [], done: {}, board: { id: item.id, made: true } });
    d.events.push(made); read[made.id] = now; known.add(made.id); out.changed = true; out.names.push(made.name);
  }
  out.moved = out.changed ? easeBusyDays(d, today) : 0; if (out.changed) fillAfterPlans(d, was, today);
  return out;
}
let boardEventsTimer = null;
/* Run when the app opens, when she comes back to it, and when Smorgas Board saves in another tab; it waits while a window with something to save is open. A new event or date
   has no Undo step of its own, and older steps are dropped (they would put the old plan back); a deletion can be undone. */
function takeBoardEvents() {
  clearTimeout(boardEventsTimer); boardEventsTimer = null;
  // S388: a list like Plan ahead redraws itself, so only a window with something to save holds it up, and not for long after it closes.
  if (openDialogs.some(d => !d.refresh)) { boardEventsTimer = setTimeout(takeBoardEvents, 600); return; }
  const h = readBoardEvents(); if (!h) return;
  const today = todayString(), saved = appStorage.read(SHARED_KNOWN_KEY, null) || {}, known = new Set(saved.known || []), taken = new Set(saved.taken || []), read = { ...saved.seen };
  const draft = clone(appData); let out;
  try { out = applyBoardEvents(draft, h.events, today, known, read); } catch (error) { console.error('Shared events skipped', error); return; }
  const keep = () => appStorage.write(SHARED_KNOWN_KEY, { known: [...known].slice(-300), taken: [...taken].slice(-100), seen: Object.fromEntries(Object.entries(read).filter(([id]) => draft.events.some(e => e.id === id))) });
  if (JSON.stringify(draft) !== JSON.stringify(appData)) {
    const starts = new Map(appData.events.map(e => [e.id, sharedTurn(e)?.own.start]));
    if (!saveQuietly(d => Object.assign(d, draft))) return;
    keep();
    if (out.changed) {
      undoStack = []; redoStack = [];
      // A trip open on its packing pages that got another first day stays open.
      const open = currentView === 'trip' && viewParams?.eventId && findEvent(viewParams.eventId);
      const first = open && sharedTurn(open)?.own.start;
      if (first && viewParams.start === starts.get(open.id) && first !== viewParams.start) { viewParams = { ...viewParams, start: first }; history.replaceState({ ...history.state, params: viewParams }, ''); }
      notifyChange();
      // Only what she can't see: tasks that left those days.
      if (out.moved) showNote(`${[...new Set(out.names)].join(' and ')} from Smorgas Board. ${out.moved === 1 ? '1 task' : `${out.moved} tasks`} moved off those days.`);
    }
  }
  const gone = h.gone.filter(g => g.both && !taken.has(`${g.id}@${g.at}`)), ends = appData.events.filter(e => { const t = sharedTurn(e); return t && gone.some(g => (t.linked && g.id === e.board.id) || g.task === t.key); });
  gone.forEach(g => taken.add(`${g.id}@${g.at}`)); ends.forEach(e => known.delete(sharedTurn(e).key));
  keep(); shareCalendar();
  if (ends.length && commitChange('Delete plan', d => { removeEvents(d, ends.map(e => e.id)); })) showUndoToast(`${ends.map(e => e.name).join(' and ')} deleted`);
}
function findEvent(id) { return appData.events.find(e => e.id === id) || null; }
function removeEvents(d, ids) { const was = planTimes(d); d.events = d.events.filter(x => !ids.includes(x.id)); bringBackFromTrips(d, todayString()); placeMakeUps(d, todayString()); fillAfterPlans(d, was, todayString()); }
// It is in Smorgas Board too, and not over: deleting asks where.
function eventOnBoard(event) { const t = sharedTurn(event); return !!t?.linked && t.own.end >= todayString() && !!readBoardEvents()?.events.some(x => x.id === event.board.id); }
// The next day an event shows, from `from` on (null when it is over). A trip under way shows from `from`.
function nextOccurrence(event, from) {
  if (occursOn(event, from)) return from;
  return startsBetween(event, from, addDays(from, 800))[0] || null;
}
function upcomingEvents(data, from, limit = 12) {
  return (data.events || []).map(e => ({ event: e, date: nextOccurrence(e, from) })).filter(x => x.date)
    .sort((a, b) => a.date.localeCompare(b.date) || eventStart(a.event).localeCompare(eventStart(b.event)) || a.event.name.localeCompare(b.event.name)).slice(0, limit);
}
/* What a day card shows from the calendar: prep tasks (tick rows) and busy days, trips and company (plain lines).
   On Today, prep tasks not ticked wait until the start (nothing is counted); After returning ones wait a week. */
function calendarItemsFor(data, date, today) {
  const out = [];
  for (const e of data.events || []) {
    if (e.kind === 'busy' || hasPrep(e)) { if (occursOn(e, date)) out.push({ event: e, date, busy: true }); }
    if (hasPrep(e)) {
      for (const x of prepAround(data, e, date)) {
        // Done ahead of its day (ticked on Trip prep, S116, her ask 2026-12-27 1:26 PM): crossed off until that evening, then it never shows up again.
        if (x.done && x.doneOn < x.date && x.doneOn !== today) continue;
        if (x.date === date || (date === today && x.date < today && today <= (isAfterJob(x.prep) ? addDays(x.date, REMINDER_WAIT_DAYS) : x.start) && (!x.done || x.doneOn === today)))
          out.push({ event: e, date: x.date, start: x.start, prep: x.prep, done: x.done, doneOn: x.doneOn });
      }
    }
  }
  return out.sort((a, b) => (a.busy ? 0 : 1) - (b.busy ? 0 : 1) || a.date.localeCompare(b.date) || (a.busy && b.busy ? eventStart(a.event).localeCompare(eventStart(b.event)) : 0));
}
function hoursText(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : h === 1 ? '1 hour' : `${h} hours`;
}
function clockMinutes(time) { const [h, m] = time.split(':').map(Number); return h * 60 + m; }
function clockTime(minutes) { return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`; }
// '2–3:30 PM', '11 AM–1 PM': short, so it fits beside a name on Today.
function timesText(start, end) {
  const part = t => { const n = clockMinutes(t), h = Math.floor(n / 60) % 12 || 12, m = n % 60; return m ? `${h}:${String(m).padStart(2, '0')}` : String(h); };
  const half = t => clockMinutes(t) < 720 ? 'AM' : 'PM';
  return `${part(start)}${half(start) === half(end) ? '' : ` ${half(start)}`}–${part(end)} ${half(end)}`;
}
function busyText(event, date = null) {
  if (isBirthday(event)) { const age = date ? birthdayAge(event, date) : null; return age > 0 ? `Turns ${age}` : ''; }
  if (event.kind === 'trip') return 'Away';
  if (event.kind === 'company') return 'Company';
  if (event.start && event.end) return timesText(event.start, event.end);
  return event.busy === 'day' ? 'All day' : `About ${hoursText(Number(event.busy) || 0)}`;
}
function repeatText(event) {
  const r = repeatOf(event);
  return r === 'week' ? `every ${WEEKDAYS[weekdayOf(event.date)]}` : r === 'month' ? 'every month' : r === 'year' ? 'every year' : '';
}
function eventTag(event, date = null) {
  if (isBirthday(event)) { const n = eventPrepList(appData, event).length, turns = busyText(event, date).toLowerCase(); return ['Birthday', turns, n === 1 ? '1 prep task' : n ? `${n} prep tasks` : ''].filter(Boolean).join(' · '); }
  const again = repeatText(event) ? ` · ${repeatText(event)}` : '';
  if (isRange(event)) { const n = rangeDays(event); return `${event.kind === 'trip' ? 'Trip' : 'Company'} · ${n === 1 ? '1 day' : `${n} days`}${again}`; }
  return `Appointment · ${busyText(event)}${again}`;
}
// The line under a name in Plan ahead, after the date (S388): a time, an age, how often. Which kind it is, the section, the name or the suitcase says.
function eventNote(event, date = null) { return [isRange(event) ? '' : busyText(event, date), isBirthday(event) ? '' : repeatText(event)].filter(Boolean).join(' · '); }
const KIND_LABEL = { busy: 'Appointment', trip: 'Trip', company: 'Company', birthday: 'Birthday' };
// Every day tasks shown on a day: on a trip day like any other (S144, her ask 2026-12-27) unless the task has 'Don’t
// schedule during trips'; the same with company and 'Don’t schedule during company' (S176, her ask 2026-12-28), and with holidays (S343).
function everyDayFilter(data, date) {
  const away = isTripDay(data, date), company = !!rangeOn(data, date, 'company'), holiday = holidaysOn(data, date).length > 0;
  return t => !(away && offTrips(t)) && !(company && t.noCompany) && !(holiday && t.noHolidays);
}
/* The tasks switched on in a kind's Can't wait / Keep doing list. For company it is the same setting as the task's own 'Don’t
   schedule during company', seen the other way round (S176): an Every day task is on unless the task says so, any other
   task is on when picked here and the task doesn't say so. */
function keepSet(data, kind) {
  const ids = prepListFor(data, kind).keep;
  if (kind !== 'company') return new Set(ids);
  return new Set(data.tasks.filter(t => !t.noCompany && (t.kind === 'always' ? isRepeating(t) : ids.includes(t.id))).map(t => t.id));
}
// A window's own copy of the list: keep = its switches, was = what was saved. syncKeep takes over what changed in Edit task meanwhile.
const keepDraft = kind => { const was = keepSet(appData, kind); return { was, keep: new Set(was) }; };
function syncKeep(l, kind) {
  const now = keepSet(appData, kind);
  for (const id of new Set([...now, ...l.was])) if (now.has(id) !== l.was.has(id)) now.has(id) ? l.keep.add(id) : l.keep.delete(id);
  l.was = now;
}
// Saves the switches: into rec.keep, and for company also on the tasks that were switched here.
function saveKeep(d, rec, kind, l) {
  const company = kind === 'company';
  if (company) for (const t of d.tasks) {
    const on = l.keep.has(t.id); if (on === l.was.has(t.id)) continue;
    if (on && t.noCompany) { delete t.noCompany; touch(t); } else if (!on && t.kind === 'always') { t.noCompany = true; touch(t); }
  }
  touch(Object.assign(rec, { prep: l.prep.map(p => ({ ...p })), keep: d.tasks.filter(t => l.keep.has(t.id) && !(company && t.kind === 'always')).map(t => t.id) }));
}

// Tasks left out for a trip (away) come back when the trip is deleted or no longer covers their day.
function comeBack(data, week, today) {
  const back = week.entries.filter(e => { const date = addDays(week.weekStart, e.day), task = e.away && e.skipped && date >= today && entryTask(data, e); return task && !keptOff(data, task, date) && !week.entries.some(x => x !== e && !x.skipped && x.taskId === e.taskId && x.partId === e.partId && x.day === e.day); });
  // One strictly linked to a line that stays left out stays out with it (S214).
  const gone = e => { const lead = week.entries.find(x => x.id === e.linkedTo); return !!lead && lead.away && lead.skipped && (!back.includes(lead) || gone(lead)); };
  return back.filter(e => !gone(e));
}
function bringBackFromTrips(data, today) {
  const week = data.week; if (!week) return;
  const was = apartStamp(week);
  for (const e of comeBack(data, week, today)) { e.skipped = false; delete e.away; touch(e); }
  // A 'Must get done' task the trip left no day for gets its spot now.
  for (const t of data.tasks) if (mustDo(t) && !week.entries.some(e => e.taskId === t.id && !e.skipped)) placeMustDo(data, t, today);
  settleApart(data, today, was);
}
/* After a busy day is added in the current week, planned tasks on it move to lighter days, biggest first,
   while that evens things out. Set-day tasks, scheduled one-time tasks, done ones and tasks that come up more
   than once a week stay where they are. What an appointment leaves no room for, and no other day this week takes, waits for next
   week (S194, waitForNextWeek). only: just these task ids. Returns how many moved. Used inside commitChange. */
function easeBusyDays(data, today, only = null) {
  const week = data.week; if (!week) return 0;
  const todayIdx = daysBetween(week.weekStart, today); if (todayIdx > 6) return 0;
  bringBackFromTrips(data, today);
  const was = apartStamp(week), days = [0, 1, 2, 3, 4, 5, 6].filter(d => d >= todayIdx), dateOf = d => addDays(week.weekStart, d);
  const live = week.entries.filter(e => !e.done && !e.skipped && entryTask(data, e)), asked = e => !only || only.has(e.taskId), later = [];
  const load = Array(7).fill(0);
  days.forEach(d => { const b = busyMinutesOn(data, dateOf(d)); load[d] = (b === Infinity ? 1e9 : b) + dailyLoad(data, dateOf(d)); });
  const own = e => !taskHelper(data, entryTask(data, e));   // someone else's tasks take none of her time and stay put
  live.filter(own).forEach(e => { load[e.day] += entryMinutes(data, e); });
  // O24: with her own day times, a day only takes what it has time for (tasks that must leave go to the one with the most left).
  const times = !!ownTimes(data), limit = days.reduce((a, d) => { a[d] = times ? dayLimit(data, dateOf(d), week.nudge) : 0; return a; }, Array(7).fill(0));
  const full = d => load[d] - limit[d];
  // S135: the only turn this week of a 'Must get done' task isn't left out for a trip; it looks for another day instead.
  const onlyTurn = e => mustDo(entryTask(data, e)) && !week.entries.some(x => x !== e && x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && !x.skipped && !keptOff(data, entryTask(data, e), dateOf(x.day)));
  let moved = 0;
  const companyKeep = keepSet(data, 'company');
  for (const d of days) {
    const taken = busyMinutesOn(data, dateOf(d)); if (!taken && !rangeOn(data, dateOf(d), 'company') && !holidaysOn(data, dateOf(d)).length) continue;   // her usual time (S357): only what stays off such days leaves
    // Days a task stays off (keptOff: trips, company): ones that can't move are left for next time (Not this week, undoable).
    live.filter(e => asked(e) && e.day === d && !appPlaced(e) && keptOff(data, entryTask(data, e), dateOf(d)) && (e.oneTime || FIXED_KINDS.includes(entryTask(data, e).kind) || (rhythmDays(entryTask(data, e)) < 7 && !onlyTurn(e)))).forEach(e => { if (e.oneTime) return; if (!e.skipped) { Object.assign(touch(e), { skipped: true, away: true }); moved += 1 + skipLinked(data, e.id, { away: true }); } });
    const company = !!rangeOn(data, dateOf(d), 'company');
    const movable = live.filter(e => (taken || keptOff(data, entryTask(data, e), dateOf(d))) && asked(e) && own(e) && e.day === d && (entryMinutes(data, e) || keptOff(data, entryTask(data, e), dateOf(d))) && (!isTripDay(data, dateOf(d)) || keptOff(data, entryTask(data, e), dateOf(d))) && !e.skipped && !e.oneTime && (!e.picked || appPlaced(e)) && !live.some(x => x.id === e.linkedTo && !x.skipped) && (appPlaced(e) || (!FIXED_KINDS.includes(entryTask(data, e).kind) && (rhythmDays(entryTask(data, e)) >= 7 || onlyTurn(e)))) && !(company && companyKeep.has(e.taskId)))
      .sort((a, b) => entryMinutes(data, b) - entryMinutes(data, a));
    const went = new Map();   // Plan together: the day the first of a bunch moved to, tried first for the others
    for (const e of movable) {
      const m = entryMinutes(data, e), leave = keptOff(data, entryTask(data, e), dateOf(d)), bunch = togetherKey(data, entryTask(data, e), e.partId);
      let best = null;
      const free = mustDo(entryTask(data, e)) && !days.some(t => t !== d && dayFits(data, entryTask(data, e), dateOf(t)));   // only days off are left
      for (const t of days) if (t !== d && (free || dayWeight(data, dateOf(t))) && !keptOff(data, entryTask(data, e), dateOf(t)) && allowedOn(entryTask(data, e), weekdayOf(dateOf(t))) && !live.some(x => x !== e && x.taskId === e.taskId && x.partId === e.partId && x.day === t) && inSeason(entryTask(data, e), dateOf(t)) && !outdoorOff(data, entryTask(data, e), dateOf(t)) && (best === null || full(t) < full(best))) best = t;
      if (best === null && leave && appPlaced(e)) { later.push(e); continue; }   // Soon (S339) waits for the first week that has a day for it
      if (best === null && leave && !e.late) { Object.assign(touch(e), { skipped: true, away: true }); moved += 1 + skipLinked(data, e.id, { away: true }); continue; }
      const mate = went.get(bunch);
      if (mate !== undefined && dayFits(data, entryTask(data, e), dateOf(mate)) && !outdoorOff(data, entryTask(data, e), dateOf(mate)) && (leave || (full(mate) + m < full(d) && !(times && full(mate) + m > 0))) && !live.some(x => x !== e && x.taskId === e.taskId && x.partId === e.partId && x.day === mate)) best = mate;
      if (best === null || (!leave && (full(best) + m >= full(d) || (times && full(best) + m > 0)))) continue;
      if (bunch && mate === undefined) went.set(bunch, best);
      load[d] -= m; load[best] += m; const from = e.easedFrom || dateOf(d); moveEntry(data, e.id, best, today); e.easedFrom = from; moved++;
    }
    if ((!appointmentMinutes(data, dateOf(d)) && awayLeft(data, dateOf(d)) === Infinity) || isTripDay(data, dateOf(d))) continue;
    for (const e of movable) if (e.day === d && !e.skipped && !mustDo(entryTask(data, e)) && load[d] > dayRoom(data, dateOf(d), week.nudge)) { load[d] -= entryMinutes(data, e); later.push(e); }
  }
  moved += waitForNextWeek(data, later, today);
  settleApart(data, today, was);
  placeMakeUps(data, today);
  settleSpare(data, today);
  return moved;
}

/* S194: puts lines on next week's emptiest days (tasks planned together on one day while it has room), with what is strictly
   linked to them. Never on a day off, one an appointment has filled, or one the task stays off; with no such day a line stays. */
function waitForNextWeek(data, lines, today) {
  if (!lines.length) return 0;
  const start = addDays(data.week.weekStart, 7), next = previewNextWeek(data, today), rules = apartRules(data), went = new Map(); let moved = 0;
  const days = [0, 1, 2, 3, 4, 5, 6].map(d => {
    const date = addDays(start, d), there = next.entries.filter(e => e.day === d && !e.skipped && entryTask(data, e));
    return { date, there, w: dayWeight(data, date), load: busyMinutesOn(data, date, false) + dailyLoad(data, date) + there.filter(e => !taskHelper(data, entryTask(data, e))).reduce((n, e) => n + entryMinutes(data, e), 0) };
  }).filter(x => x.w && !filledByAppointment(data, x.date));
  for (const e of lines) {
    const task = entryTask(data, e), m = entryMinutes(data, e), bunch = togetherKey(data, task, e.partId);
    const open = days.filter(x => dayFits(data, task, x.date) && !outdoorOff(data, task, x.date) && !x.there.some(o => (o.taskId === e.taskId && (o.partId || null) === (e.partId || null)) || apartClash(rules, o, e)));
    if (!open.length) continue;
    const mate = open.find(x => bunch && x === went.get(bunch) && x.load + m <= dayRoom(data, x.date)), to = mate || open.reduce((a, b) => (b.load + m) / b.w < (a.load + m) / a.w ? b : a);
    const group = [e, ...linkedEntries(data.week, e.id)]; e.easedFrom ||= addDays(data.week.weekStart, e.day);
    rescheduleEntry(data, e.id, to.date, today); group.forEach(x => { if (x.soon) delete x.pickedAt; else delete x.picked; });   // the app chose the day, not her
    to.load += m; to.there.push(e); if (bunch) went.set(bunch, to); moved++;
  }
  return moved;
}

/* ---------- dialogs ---------- */
function eventDateText(date, today = todayString()) {
  const d = parseDate(date);
  return `${WEEKDAYS[weekdayOf(date)].slice(0, 3)}, ${MONTHS[d.getMonth()]} ${d.getDate()}${date.slice(0, 4) !== today.slice(0, 4) ? ', ' + date.slice(0, 4) : ''}`;
}
// 'Fri, Dec 25 – Mon, Dec 28', or just the one day.
function datesText(from, to) { return to > from ? `${eventDateText(from)} – ${eventDateText(to)}` : eventDateText(from); }
/* Month calendar, copied from Meal Rotation's plan date pop-up (openPlanDatePopup, .plan-ahead-cal-*):
   arrows and month name, M-S, round day buttons; today outlined, days with something underlined,
   the picked day filled green. Days before today can't be picked (state.earliest lets a trip that already
   started keep its first day). state.last = the last day of a picked range (openDatesPicker), days between pale green. */
function drawMonth(el, state, minDate = null) {
  const today = todayString(), first = parseDate(state.month), y = first.getFullYear(), m = first.getMonth(), low = state.earliest && state.earliest < today ? state.earliest : today, floor = minDate && minDate > low ? minDate : low;
  const min = parseDate(monthOf(low));
  let html = `<div class="cal-head"><button type="button" class="iconbtn" data-cal="prev" aria-label="Previous month"${first <= min ? ' disabled' : ''}>${icon('chevronLeft')}</button>
    <strong>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
    <button type="button" class="iconbtn" data-cal="next" aria-label="Next month">${icon('chevronRight')}</button></div><div class="cal-grid">`;
  html += ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((n, i) => `<span class="cal-dow day-${i}" aria-label="${n}">${n[0]}</span>`).join('');
  html += '<span></span>'.repeat((first.getDay() + 6) % 7);
  for (let n = 1, days = new Date(y, m + 1, 0).getDate(); n <= days; n++) {
    const date = localDateString(new Date(y, m, n)), marked = state.marked?.(date);
    const ranged = state.last > state.selected && date >= state.selected && date <= state.last;
    const range = ranged ? ` in-range${date === state.selected ? ' range-first' : ''}${date === state.last ? ' range-last' : ''}` : '';
    html += `<button type="button" class="cal-day${date === today ? ' is-today' : ''}${marked ? ' has-event' : ''}${range}" data-date="${date}" ${state.look ? `aria-expanded="${state.selected === date}"` : `aria-pressed="${state.selected === date || ranged}"`}${date < floor ? ' disabled' : ''} aria-label="${escapeHtml(eventDateText(date))}${marked ? ', has plans' : ''}">${n}</button>`;
  }
  el.innerHTML = html + '</div>';
}
function wireMonth(el, state, redraw) {
  el.addEventListener('click', event => {
    const nav = event.target.closest('[data-cal]'), day = event.target.closest('[data-date]');
    if (nav && !nav.disabled) { const d = parseDate(state.month); d.setMonth(d.getMonth() + (nav.dataset.cal === 'next' ? 1 : -1)); state.month = localDateString(d); redraw(); }
    else if (day && !day.disabled) { if (state.tap) state.tap(day.dataset.date); else state.selected = day.dataset.date; redraw(); state.onSelect?.(day.dataset.date); }
  });
}
function monthOf(date) { return date.slice(0, 8) + '01'; }

/* The sections under Plan ahead's calendar (S387, Elisabeth's ask and yes 2027-01-01; replaces S256): Coming up, open, has the next
   COMING_DAYS days and the next one of each kind after that; then every kind has its own closed section with all of it. Those
   with something over have Coming up (open) and Past (closed) inside. A section with nothing in it isn't there. */
const COMING_DAYS = 30, COMING_KINDS = [['busy', 'Appointments'], ['birthday', 'Birthdays'], ['company', 'Company'], ['trip', 'Trips']];
function comingSoon(coming, today) {
  const end = addDays(today, COMING_DAYS), seen = new Set();
  return coming.filter(x => { const first = !seen.has(x.event.kind); seen.add(x.event.kind); return first || x.date <= end; });
}
// What is over, newest first: a trip once for each packing list (as behind a trip's name), anything else its last turn. Birthdays come back, so none.
function pastEvents(data, kind, today = todayString()) {
  if (kind === 'birthday') return [];
  if (kind === 'trip') return pastTrips(data, today).map(x => ({ event: x.event, date: x.start }));
  return (data.events || []).filter(e => e.kind === kind).map(e => {
    let k = lastStartIndex(e, addDays(today, -1)); if (k >= 0 && addDays(startAt(e, k), spanDays(e)) >= today) k--;
    return k < 0 ? null : { event: e, date: startAt(e, k) };
  }).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date) || eventStart(b.event).localeCompare(eventStart(a.event)) || a.event.name.localeCompare(b.event.name));
}
// Title at the left edge, the arrow on the right under the suitcases (S275, her picture 2026-12-30 3:18 PM). Inside one the arrow is on the left (UI rules 93, 101, 102).
function comingFold(key, name, open, html) {
  return `<section class="coming-fold${open ? ' open' : ''}" data-coming-sec="${key}"><button type="button" class="coming-fold-btn" data-coming-fold="${key}" aria-expanded="${open}"><span class="pack-fold-text"><span class="pack-fold-name">${name}</span></span><span class="coming-fold-arrow">${icon(open ? 'chevronUp' : 'chevronDown')}</span></button>${open ? `<div class="coming-fold-items">${html()}</div>` : ''}</section>`;
}
function comingPart(key, name, open, html) {
  return `<section class="coming-part" data-coming-sec="${key}"><button type="button" class="pack-fold-btn" data-coming-fold="${key}" aria-expanded="${open}"><span class="pack-fold-chevron">${icon('chevronRight')}</span><span class="pack-fold-text"><span class="pack-fold-name">${name}</span></span></button>${open ? `<div class="coming-part-items">${html()}</div>` : ''}</section>`;
}
// Plan ahead: the month, the picked day's plans with Add, and what's coming up.
function openPlanAhead(start = '') {   // start: a day to open on
  // Tasks (her asks 2026-12-30 3:17 PM, S274): none through next week, which This Week shows; after that only ones she put on a date.
  let ahead = null;
  const tasksOn = date => (ahead = ahead || appData.tasks.map(t => [t, plannedAheadDates(appData, t)]).filter(x => x[1].length)).filter(x => x[1].includes(date)).map(x => x[0]);
  /* S394 (Elisabeth 2027-01-01 3:34 PM: 'I don't want to be able to select dates until I've pressed the plus button'): the calendar is for looking, nothing turns green. A tap on a day
     shows what is on it, again hides it; the days of something new are picked in the window of the +. What was just added there shows its day. */
  const state = { month: monthOf(start || todayString()), selected: start, look: true, marked: date => eventsOn(appData, date).length > 0 || tasksOn(date).length > 0, tap: date => { state.selected = state.selected === date ? '' : date; } };
  const showDay = date => { if (date >= todayString()) { state.selected = date; state.month = monthOf(date); } };
  let body;
  const openKinds = new Set(['soon', ...COMING_KINDS.map(([k]) => `${k}:next`)]);
  const when = (e, date) => { if (!isRange(e)) return eventDateText(date); const s = occurrenceOn(e, date) || date; if (!spanDays(e)) return eventDateText(s); return `${eventDateText(s)} – ${eventDateText(addDays(s, spanDays(e)))}`; };
  const go = icon('chevronRight').replace('<svg', '<svg class="cal-event-go"');   // the arrow of Planned in Smorgas Board (S394, her circle 3:36 PM)
  // Her design 2026-12-21 3:15 PM: a trip row taps open its trip details; the suitcase beside it opens its packing pages.
  const row = (e, date, showDate) => { const s = isRange(e) ? occurrenceOn(e, date) || date : date;
    const ev = `<button type="button" class="cal-event" data-event-id="${e.id}" data-start="${s}">
      <span class="cal-event-name">${escapeHtml(e.name)}</span><span class="cal-event-tag">${escapeHtml([showDate ? when(e, date) : '', eventNote(e, date)].filter(Boolean).join(' · ') || KIND_LABEL[e.kind])}</span>${go}</button>`;
    return e.kind === 'trip' && typeof openTripPage === 'function' ? `<div class="cal-event-wrap">${ev}<button type="button" class="iconbtn cal-event-pack" data-pack-trip="${e.id}" data-start="${s}" title="${escapeHtml(`Packing for ${e.name}`)}" aria-label="${escapeHtml(`Packing for ${e.name}`)}">${icon('suitcase')}</button></div>` : ev; };
  const taskRow = t => `<button type="button" class="cal-event" data-plan-task="${t.id}"><span class="cal-event-name">${escapeHtml(t.name)}</span><span class="cal-event-tag">${escapeHtml(['Task', isRepeating(t) ? rhythmText(t).replace(/^E/, 'e') : '', helperName(appData, t)].filter(Boolean).join(' · '))}</span>${go}</button>`;
  // A task added here for this week or next isn't in this window, so a message says it was saved and for which day.
  let adding = null;
  const sayAdded = () => {
    const t = adding && appData.tasks.find(x => !adding.has(x.id)); if (!t) return;
    adding = null; const ahead = plannedAheadDates(appData, t); if (ahead.length) { showDay(ahead[0]); draw(); return; }   // it's right here
    const today = todayString(), date = taskDatesBetween(appData, t, today, addDays(today, 400))[0];
    afterDialogClosed(() => showUndoToast(date ? `${t.name} added for ${date === today ? 'today' : eventDateText(date)}` : `${t.name} added to your tasks`));
  };
  const draw = () => {
    ahead = null; const today = todayString(), on = state.selected ? eventsOn(appData, state.selected) : [], coming = upcomingEvents(appData, today, Infinity);
    drawMonth(body.querySelector('[data-month]'), state);
    body.querySelector('[data-day-plans]').hidden = !state.selected;
    body.querySelector('[data-day-plans]').innerHTML = !state.selected ? '' : `<p class="days-group-label cal-shown-day">${escapeHtml([state.selected === today ? 'Today' : eventDateText(state.selected), ...holidaysOn(appData, state.selected)].join(' · '))}</p>
      ${on.map(e => row(e, state.selected, isRange(e))).join('') + tasksOn(state.selected).map(taskRow).join('') || '<p class="cal-none">Nothing planned on this day</p>'}`;
    const rows = items => () => items.map(x => row(x.event, x.date, true)).join(''), isOpen = key => openKinds.has(key);
    body.querySelector('[data-coming]').innerHTML = (coming.length ? comingFold('soon', 'Coming up', isOpen('soon'), rows(comingSoon(coming, today))) : '') + COMING_KINDS.map(([kind, name]) => {
      const next = coming.filter(x => x.event.kind === kind), past = pastEvents(appData, kind, today), n = next.length + past.length; if (!n) return '';
      const part = (key, label, items) => items.length ? comingPart(`${kind}:${key}`, `${label} (${items.length})`, isOpen(`${kind}:${key}`), rows(items)) : '';
      return comingFold(kind, `${name} (${n})`, isOpen(kind), past.length ? () => part('next', 'Coming up', next) + part('past', 'Past', past) : rows(next));
    }).join('');
  };
  const dialog = openFormDialog({
    title: 'Plan ahead', noSave: true, refresh: () => { draw(); sayAdded(); },
    build: b => {
      body = b;
      b.innerHTML = '<div class="cal-month" data-month></div><div class="cal-section" data-day-plans></div><div class="cal-section" data-coming></div>';
      wireMonth(b.querySelector('[data-month]'), state, draw);
      // One + for everything (S393, Elisabeth's marked pictures 2027-01-01 2:43 PM; before: Add a task and Add to the calendar under the day).
      const plus = document.createElement('button'); plus.type = 'button'; plus.className = 'iconbtn group-pick-add raised'; plus.dataset.action = 'add-event'; plus.title = 'Add to the calendar'; plus.setAttribute('aria-label', 'Add to the calendar'); plus.innerHTML = icon('plus');
      const added = id => { const e = id && appData.events.find(x => x.id === id); if (e) showDay(nextOccurrence(e, todayString()) || e.date); draw(); };
      plus.onclick = () => openEventDialog(null, todayString(), added, 'busy', { add: { after: added, task: () => { adding = new Set(appData.tasks.map(t => t.id)); } } });
      b.closest('.form-dialog-panel').append(plus);
      b.addEventListener('click', event => {
        const fold = event.target.closest('[data-coming-fold]')?.dataset.comingFold; if (fold) { if (!openKinds.delete(fold)) openKinds.add(fold); draw();
          const sec = body.querySelector(`[data-coming-sec="${fold}"]`); sec?.querySelector('button').focus({ preventScroll: true });
          if (sec && openKinds.has(fold)) sec.scrollIntoView({ block: sec.offsetHeight > body.clientHeight ? 'start' : 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
          return; }
        const planTask = event.target.closest('[data-plan-task]'); if (planTask && findTask(planTask.dataset.planTask)) { openTaskDialog(findTask(planTask.dataset.planTask)); return; }
        const pack = event.target.closest('[data-pack-trip]');
        if (pack) { const id = pack.dataset.packTrip, s = pack.dataset.start; leaveDialogsThen(() => openTripPage(id, s)); return; }
        const open = event.target.closest('[data-event-id]');
        if (open) { const ev = appData.events.find(e => e.id === open.dataset.eventId); if (ev) openEventDialog(ev, ev.kind === 'trip' ? open.dataset.start : null, draw); }
      });
      draw();
    },
    onSave: () => true
  });
  return dialog;
}

const KIND_CHOICES = [['busy', 'Appointment'], ['trip', 'Trip'], ['company', 'Company'], ['birthday', 'Birthday']];
/* Kind, in two columns (Elisabeth 2027-01-01 2:44 PM). withTask (S393): opened by Plan ahead's +, so Task is a choice too, beside Appointment; it swaps
   the window for Quick add, which shows the same Kind, and back. What was typed goes along both ways in `add` = { after, task() runs when Task is picked,
   event: the event fields, quick: { minutes, who } }. */
function kindField(kind, withTask = false, more = '') {
  const choices = withTask ? [KIND_CHOICES[0], ['task', 'Task'], ...KIND_CHOICES.slice(1)] : KIND_CHOICES;
  return `<div class="field" data-kind-field>${sectionHead('Kind')}<div class="radio-picks two-up" role="group" aria-label="Kind">${choices.map(([k, t]) => `<button type="button" class="radio-pick" data-kind="${k}" aria-pressed="${kind === k}">${t}</button>`).join('')}</div>${more}</div>`;
}
// From Quick add (and its repeat form) to one of the other kinds.
function taskToEvent(dialog, add, kind, date, quick) {
  const { name, ...rest } = quick; add.quick = rest;
  swapDialog(dialog, () => openEventDialog(null, date, add.after, kind, { name, add }), { keepHeight: true });
}
// Her wording 2026-12-19 10:20-10:22; each one is a closable tip.
const KIND_HINTS = {
  busy: 'Fewer tasks will be planned that day, based on how long it takes.',
  trip: 'Most “About every” tasks stay off your plan while you’re away. Each task has a switch for this in Edit task. Your packing list and prep jobs are under the suitcase.',
  company: 'Fewer tasks will be planned while company’s here. Daily tasks stay on unless you switch them off. Schedule your company prep tasks below.',
  birthday: 'It comes back every year. Turn on what you want to be reminded to do before it.'
};
const KIND_PLACEHOLDER = { busy: 'What’s on, like Dentist', trip: 'Where to, like Lake Tahoe', company: 'Who’s coming, like Grandma', birthday: 'Whose birthday, like Grandma' };
const KIND_TITLE = { busy: 'Edit appointment', trip: 'Edit trip', company: 'Edit company visit', birthday: 'Edit birthday' };
const KEEP_TITLE = { trip: 'Can’t wait while you’re away', company: 'Keep doing while company’s here' };
const KEEP_HINT = { trip: 'When you add a trip, you’ll be asked whether to add a task to arrange cover for these.', company: 'Daily tasks stay on unless you switch them off. Switch on any other task that should never move off those days.' };
const KEEP_SHORTLIST = 5;
const PREP_LIST_TITLE = { trip: 'Trip prep', company: 'Before company comes', birthday: 'Birthday prep' };
const sectionHead = (title, add) => `<div class="cal-section-head"><span class="cal-section-title">${escapeHtml(title)}</span>${add ? `<button type="button" class="iconbtn cal-head-add" data-action="${add.action}" title="${escapeHtml(add.label)}" aria-label="${escapeHtml(add.label)}">${icon('plus')}</button>` : ''}</div>`;
const daysBeforeText = n => n === 0 ? 'same day' : n === 1 ? '1 day before' : `${n} days before`;
// event: the one-time visit or trip the line is for; its grocery day is named then. Without one (a master list, a repeating visit) only the words.
function prepWhenText(p, event = null) {
  if (isShopJob(p) && knowsGroceryDay(appData)) { const words = !p.shop ? 'grocery day' : p.shop === 1 ? 'day before grocery day' : `${p.shop} days before grocery day`, on = event && shopJobDate(appData, p, event.date); if (!event) return words; if (on) return `${p.shop ? 'before ' : ''}grocery day, ${eventDateText(on)}`; }
  return !isAfterJob(p) ? daysBeforeText(prepDays(p)) : p.daysAfter === 0 ? 'the day you’re back' : p.daysAfter === 1 ? '1 day after' : `${p.daysAfter} days after`;
}
// Each detail keeps its words together (no '20 / min' break at the end of a line).
function prepLineText(p, extra, event = null) { return [p.name, ...[prepWhenText(p, event), p.minutes ? `${p.minutes} min` : '', extra ? 'this trip only' : '', p.off && !p.birthday ? 'off for new trips' : ''].filter(Boolean).map(x => x.replace(/ /g, '\u00a0'))].join(' · '); }
/* S39 (her note 2026-12-20 2:28 PM): the name on its own line, the scheduling on a smaller grey line under it, like the
   Packing hub's trip rows. A hidden ' · ' keeps the row's text the same as prepLineText for screen readers and checks. */
function prepLineHtml(p, extra, event = null) {
  const sub = prepLineText({ ...p, name: '' }, extra, event).replace(/^ · /, '');
  return `<span class="prep-line-name">${escapeHtml(p.name)}</span><span class="prep-line-sep"> · </span><span class="prep-line-sub">${escapeHtml(sub)}</span>`;
}
// Tasks for the Keep doing / Can't wait list, likeliest first: ones she set (for company a daily one is on by itself, so there
// it's the ones switched off), then Every day, then the ones that come round most often.
const keepPicked = (t, keep, kind) => keep.has(t.id) !== (kind === 'company' && t.kind === 'always');
function keepCandidates(data, keep, kind) {
  return data.tasks.filter(t => !t.paused && isRepeating(t))
    .sort((a, b) => keepPicked(b, keep, kind) - keepPicked(a, keep, kind) || (b.kind === 'always') - (a.kind === 'always')
      || (a.kind === 'always' ? 0 : rhythmDays(a)) - (b.kind === 'always' ? 0 : rhythmDays(b)) || a.name.localeCompare(b.name));
}
const keepSwitch = (t, keep) => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-keep="${t.id}"${keep.has(t.id) ? ' checked' : ''}><span>${escapeHtml(t.name)}${t.kind === 'always' ? ' <small class="keep-note">Every day</small>' : ''}</span></label>`;

/* New or edit: name, kind (one tap), date or dates, Repeat, then the times (appointments, S175) or the prep list and
   the Keep doing list (trips and company). The two lists are the same for every trip (or every visit); changes
   to them are saved with the event, in one Undo step. */
// prefill (O19 Copy to a new trip): { name, days, add: from Plan ahead's +, see kindField } for a new one. after gets the saved id.
function openEventDialog(event, date, after = null, kind = 'busy', prefill = null) {
  const draft = event ? { ...event, endDate: event.endDate || event.date, repeat: repeatOf(event), repeatUntil: event.repeatUntil || null, extraPrep: (event.extraPrep || []).map(p => ({ ...p })) }
    : { kind, name: prefill?.name || '', date, endDate: prefill?.days > 1 ? addDays(date, prefill.days - 1) : date, repeat: 'none', repeatUntil: null, guests: null, extraPrep: [] };
  draft.guestsRaw = Number.isInteger(draft.guests) && draft.guests > 0 ? String(draft.guests) : '';
  /* S175 (her idea 2026-12-28): appointments took over from busy days. The time a day loses is worked out from start and end.
     An older busy day has a length and no times; it keeps that length until she picks times or All day. */
  draft.start = draft.start || ''; draft.end = draft.end || ''; draft.allDay = event?.kind === 'busy' && event.busy === 'day';
  const oldLength = event?.kind === 'busy' && !event.start && event.busy !== 'day' ? Number(event.busy) || 0 : 0;
  draft.ends = draft.repeatUntil ? 'date' : 'never';
  // Trip details (her design 2026-12-21): date = the time of the trip opened (a repeating trip has a list for each).
  const packStart = event?.kind === 'trip' ? (date && occurrenceOn(event, date) === date ? date : typeof tripStartFor === 'function' ? tripStartFor(event, todayString()) : event.date) : null;
  if (typeof tripPackDraft === 'function') { draft.pack = tripPackDraft(event, packStart); draft.packWas = JSON.stringify(draft.pack); }
  draft.prepOver = { ...(event?.prepOver || {}) }; draft.notes = event?.notes || '';
  // A birthday opens on its next date; the saved one stays unless she picks another (it may be the date of birth).
  const birthdayWas = event && isBirthday(event) ? nextOccurrence(event, todayString()) || event.date : null; if (birthdayWas) draft.date = birthdayWas;
  const add = !event && prefill?.add || null, lists = add?.lists || {};
  const listDraft = kind => lists[kind] || (lists[kind] = (l => ({ prep: l.prep.map(p => ({ ...p })), ...keepDraft(kind), changed: false }))(prepListFor(appData, kind)));
  // The trip, company and birthday lists are shared by all of that kind; saved here only when changed.
  const saveLists = d => {
    for (const [kind, l] of Object.entries(lists)) {
      if (!l.changed) continue;
      if (!Array.isArray(d.prepLists)) d.prepLists = [];
      let rec = d.prepLists.find(x => x.kind === kind);
      if (!rec) { rec = { id: newId(), kind }; d.prepLists.push(rec); }
      saveKeep(d, rec, kind, l);
    }
  };
  const dateButton = (field, value, label, text = eventDateText(value)) => `<button type="button" class="field-input field-picker" data-field="${field}" aria-label="${label}: ${escapeHtml(text)}"><span class="field-picker-text">${escapeHtml(text)}</span>${icon('week')}</button>`;
  if (add?.event) { const { date: was, ...fields } = add.event; Object.assign(draft, fields, { kind, name: prefill.name || '', date, endDate: addDays(date, Math.max(0, daysBetween(was, fields.endDate))) }); }
  let body;
  const length = () => draft.start && draft.end ? clockMinutes(draft.end) - clockMinutes(draft.start) : 0;
  const timeHint = () => draft.allDay ? 'Tasks that can move go to other days.' : length() > 0 ? `Takes ${hoursText(length())}.` : draft.start && draft.end ? 'The end has to be after the start.' : oldLength ? `Takes about ${hoursText(oldLength)}. Pick the times to show when it is.` : 'Pick when it starts and ends.';
  // Moving the start keeps the length (an hour the first time), so she only changes the end when it differs.
  const setTime = (field, value) => {
    const long = length() > 0 ? length() : 0, first = !draft.end;
    draft[field] = value;
    if (field === 'start' && value && (long || first)) draft.end = clockTime(Math.min(1439, clockMinutes(value) + (long || oldLength || 60)));
    const box = body.querySelector('[data-field=end]'); if (field === 'start' && box) box.value = draft.end;
    body.querySelector('[data-time-hint]').textContent = timeHint();
  };
  const keepName = () => { const n = body.querySelector('[data-field=name]'); if (n) draft.name = n.value; const g = body.querySelector('[data-field=guests]'); if (g) draft.guestsRaw = g.value.trim(); const t = body.querySelector('[data-field=notes]'); if (t) draft.notes = t.value; };
  const dialog = openFormDialog({
    title: event ? KIND_TITLE[event.kind] : 'Add to the calendar', deleteLabel: 'Delete',
    build: b => {
      body = b; b.classList.add('cal-dialog');
      const panel = b.closest('.form-dialog-panel');
      const draw = () => {
        const range = isRange(draft), name = draft.name;
        if (event) panel.querySelector('.form-dialog-title').textContent = KIND_TITLE[draft.kind];
        let html = `<input type="text" class="field-input" data-field="name" aria-label="Name" placeholder="${KIND_PLACEHOLDER[draft.kind]}" value="${escapeHtml(name)}">
          ${kindField(draft.kind, !!add, `<p class="field-hint" data-kind-tip>${KIND_HINTS[draft.kind]}</p>`)}`;
        // The date and an appointment's times are one section, When (S186, her note 2026-12-28).
        html += `<div class="field">${sectionHead('When')}${range ? dateButton('dates', draft.date, 'Dates', datesText(draft.date, draft.endDate)) : dateButton('date', draft.date, 'Date')}`;
        const repeatHtml = `<div class="field">${sectionHead('Repeat')}<div class="radio-picks two-up" role="group" aria-label="Repeat">${REPEAT_CHOICES.map(([k, t]) => `<button type="button" class="radio-pick" data-repeat="${k}" aria-pressed="${draft.repeat === k}">${t}</button>`).join('')}</div>
          ${(() => { // Ends always shows, muted and off when it doesn't repeat, so nothing jumps (her note 2026-12-19)
            const off = draft.repeat === 'none', dis = off ? ' disabled' : '';
            return `<p class="field-hint">${escapeHtml(off ? 'Happens once.' : repeatLine())}</p></div>
            <div class="field cal-ends${off ? ' off' : ''}">${sectionHead('Ends')}<div class="radio-picks" role="group" aria-label="Ends"><button type="button" class="radio-pick" data-ends="never" aria-pressed="${!off && draft.ends === 'never'}"${dis}>Never</button><button type="button" class="radio-pick" data-ends="date" aria-pressed="${!off && draft.ends === 'date'}"${dis}>On a date</button></div>
            ${!off && draft.ends === 'date' ? dateButton('repeatUntil', draft.repeatUntil || draft.date, 'Last time') : ''}`; })()}</div>`;
        if (draft.kind === 'busy') {
          const box = (field, label) => `<label class="time-box"><span class="field-word">${label}</span><input type="time" class="field-input" data-field="${field}" value="${draft[field]}"${draft.allDay ? ' disabled' : ''}></label>`;
          html += `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="allDay"${draft.allDay ? ' checked' : ''}><span>All day</span></label>
            <div class="time-boxes${draft.allDay ? ' off' : ''}">${box('start', 'Starts')}${box('end', 'Ends')}</div><p class="field-hint" data-time-hint>${escapeHtml(timeHint())}</p>`;
        }
        html += '</div>';
        if (isBirthday(draft)) {
          const found = event ? [] : birthdaysFound(appData);
          if (found.length) html += `<button type="button" class="text-link birthday-found" data-action="found-birthdays">Bring in birthdays already in the app (${found.length})</button>`;
          html += `<div class="field">${sectionHead('Prep', { action: 'add-prep', label: 'Add prep task' })}${birthdayPrepRows(birthdayRows(draft, listDraft('birthday')))}</div>
            <label class="field"><span class="field-label">Notes</span><textarea class="field-input field-notes" data-field="notes" rows="2" maxlength="1000" aria-label="Notes" placeholder="Like gift ideas or sizes">${escapeHtml(draft.notes)}</textarea></label>`;
        } else html += repeatHtml;
        if (draft.kind === 'trip' && draft.pack && typeof tripFiltersHtml === 'function') html += tripFiltersHtml(draft, event);
        if (range) {
          // O20: how many guests, so Meal Rotation can offer to scale dinner (optional).
          if (draft.kind === 'company') html += `<div class="field">${sectionHead('How many guests')}<div class="prep-numbers"><input type="number" class="field-input field-number" data-field="guests" inputmode="numeric" min="1" max="50" aria-label="How many guests" placeholder="–" value="${escapeHtml(draft.guestsRaw)}"><span class="field-word">guests (optional)</span></div></div>`;
          const l = listDraft(draft.kind); syncKeep(l, draft.kind);
          const cands = keepCandidates(appData, l.keep, draft.kind);
          const shown = cands.filter((t, i) => keepPicked(t, l.keep, draft.kind) || i < KEEP_SHORTLIST);
          const lineFor = draft.repeat === 'none' ? draft : null;
          if (draft.kind === 'company') html += `<div class="field">${sectionHead(PREP_LIST_TITLE[draft.kind], { action: 'add-prep', label: 'Add prep task' })}
            <div class="prep-lines">${l.prep.map((p, i) => `<button type="button" class="prep-line prep-line-two" data-prep-index="${i}">${prepLineHtml(p, false, lineFor)}</button>`).join('')}
            ${draft.extraPrep.map((p, i) => `<button type="button" class="prep-line prep-line-two" data-extra-index="${i}">${prepLineHtml(p, true, lineFor)}</button>`).join('')}
            ${l.prep.length + draft.extraPrep.length ? '' : '<p class="cal-none">No prep tasks yet.</p>'}</div></div>`;
          html += `<div class="field">${sectionHead(KEEP_TITLE[draft.kind])}<p class="field-hint" data-keep-tip>${KEEP_HINT[draft.kind]}</p>
            <div class="keep-list">${shown.map(t => keepSwitch(t, l.keep)).join('') || '<p class="cal-none">No tasks yet.</p>'}</div>
            ${cands.length > shown.length ? `<button type="button" class="text-link" data-action="all-keep">See all tasks (${cands.length})</button>` : ''}</div>`;
        }
        b.innerHTML = html;
        dismissibleTip(panel, b.querySelector('[data-kind-tip]'), `cal-kind-${draft.kind}`);
        dismissibleTip(panel, b.querySelector('[data-keep-tip]'), `cal-keep-${draft.kind}`);
      };
      const repeatLine = () => {
        const s = draft.date, d = parseDate(s);
        const what = draft.repeat === 'week' ? `Every ${WEEKDAYS[weekdayOf(s)]}` : draft.repeat === 'month' ? `On the ${ordinal(d.getDate())} of every month` : `Every year on ${MONTHS[d.getMonth()]} ${d.getDate()}`;
        return isRange(draft) ? `${what}, for ${rangeDays(draft) === 1 ? '1 day' : `${rangeDays(draft)} days`}.` : `${what}.`;
      };
      b.addEventListener('click', e => {
        const t = e.target;
        if (draft.kind === 'trip' && draft.pack && typeof tripFilterClick === 'function' && t.closest('[data-pack-filter]')) { keepName(); tripFilterClick(t, draft, draw); return; }
        const kind = t.closest('[data-kind]'), rep = t.closest('[data-repeat]'), ends = t.closest('[data-ends]');
        const dateField = t.closest('[data-field=date],[data-field=dates],[data-field=repeatUntil]'), prepLine = t.closest('[data-prep-index],[data-extra-index]'), action = t.closest('[data-action]')?.dataset.action;
        const job = t.closest('[data-birthday-prep]')?.dataset.birthdayPrep;
        if (!(kind || rep || ends || dateField || prepLine || action || job)) return;
        keepName();
        if (job) { editBirthdayPrep(draft, listDraft('birthday'), job, draw); return; }
        if (kind?.dataset.kind === 'task') {
          add.event = Object.fromEntries(['date', 'endDate', 'start', 'end', 'allDay', 'repeat', 'repeatUntil', 'ends', 'guestsRaw', 'notes', 'extraPrep', 'prepOver', 'pack', 'packWas'].map(k => [k, draft[k]])); add.lists = lists; add.task();
          swapDialog(dialog, () => openQuickAdd({ name: draft.name.trim(), date: draft.date, mode: 'task', ...add.quick, add }), { keepHeight: true }); return;
        }
        if (kind) { draft.kind = kind.dataset.kind; if (draft.endDate < draft.date) draft.endDate = draft.date; draw(); }
        else if (rep) { draft.repeat = rep.dataset.repeat; draw(); }
        else if (ends) { draft.ends = ends.dataset.ends; if (draft.ends === 'date' && !draft.repeatUntil) draft.repeatUntil = draft.repeat === 'week' ? addDays(draft.date, 7 * 12) : addDays(draft.date, 365); draw(); }
        else if (dateField?.dataset.field === 'dates') {
          openDatesPicker(draft.date, draft.endDate, (from, to) => {
            draft.date = from; draft.endDate = to;
            if (draft.repeatUntil && draft.repeatUntil < from) draft.repeatUntil = from;
            draw();
          }, { earliest: event?.date, marked: date => appData.events.some(x => x.id !== event?.id && occursOn(x, date)) });
        } else if (dateField) {
          const field = dateField.dataset.field, length = spanDays(draft);
          openDatePicker(draft[field] || draft.date, picked => {
            draft[field] = picked;
            // The hidden last day (seen again if the kind becomes Trip or Company) moves along.
            if (field === 'date') draft.endDate = addDays(picked, length);
            if (draft.endDate < draft.date) draft.endDate = draft.date;
            if (draft.repeatUntil && draft.repeatUntil < draft.date) draft.repeatUntil = draft.date;
            draw();
          }, field === 'date' ? null : draft.date);
        } else if (prepLine) {
          const l = listDraft(draft.kind), extra = prepLine.dataset.extraIndex !== undefined;
          const arr = extra ? draft.extraPrep : l.prep, i = Number(extra ? prepLine.dataset.extraIndex : prepLine.dataset.prepIndex);
          openPrepItemDialog(arr[i], draft.kind, next => { arr[i] = { ...arr[i], ...next }; if (!extra) l.changed = true; draw(); }, () => { arr.splice(i, 1); if (!extra) l.changed = true; draw(); });
        } else if (action === 'add-prep') {
          const l = listDraft(draft.kind);
          if (isBirthday(draft)) openPrepItemDialog(null, 'birthday', (next, toMaster) => {
            const id = newId();
            if (toMaster) { l.prep.push({ id, ...next }); l.changed = true; } else draft.extraPrep.push({ id, ...next });
            draw();
          }, null, null, false, false);
          else openPrepItemDialog(null, draft.kind, next => { l.prep.push({ id: newId(), ...next }); l.changed = true; draw(); });
        } else if (action === 'found-birthdays') {
          /* S255 (her report 2026-12-30 12:32 PM: prep added here was dropped): with no name typed, the prep set up in this window is for the
             birthdays brought in. With a name or notes it belongs to the new birthday, so the window stays open with everything in it. */
          const l = listDraft('birthday'), own = !!(draft.name.trim() || draft.notes.trim());
          openFoundBirthdays(own ? null : { prepOver: draft.prepOver, extraPrep: draft.extraPrep, list: l, save: saveLists }, () => { after?.(); if (own) draw(); else dialog.close(); });
        } else if (action === 'all-keep') {
          const l = listDraft(draft.kind);
          openKeepDialog(draft.kind, l.keep, keep => { syncKeep(l, draft.kind); l.keep = keep; l.changed = true; draw(); });
        }
      });
      b.addEventListener('change', e => {
        if (e.target.matches('[data-field=allDay]')) { keepName(); draft.allDay = e.target.checked; draw(); body.querySelector('[data-field=allDay]').focus({ preventScroll: true }); return; }
        const on = e.target.closest('[data-birthday-on]');
        if (on) { const id = on.dataset.birthdayOn, x = draft.extraPrep.find(p => p.id === id); if (x) { if (on.checked) delete x.hidden; else x.hidden = true; } else draft.prepOver[id] = { ...(draft.prepOver[id] || {}), hidden: !on.checked }; return; }
        const k = e.target.closest('[data-keep]'); if (!k) return;
        const l = listDraft(draft.kind); k.checked ? l.keep.add(k.dataset.keep) : l.keep.delete(k.dataset.keep); l.changed = true;
      });
      b.addEventListener('held', () => { keepName(); draw(); });   // a task edited by a hold (js/hold.js)
      b.addEventListener('input', e => { if (e.target.matches('[data-field=start],[data-field=end]')) setTime(e.target.dataset.field, e.target.value); });
      draw();
    },
    onSave: () => {
      keepName();
      const name = draft.name.trim(), today = todayString(), range = isRange(draft), birthday = isBirthday(draft), repeat = birthday ? 'year' : draft.repeat;
      if (!name) throw Error({ busy: 'Give it a name, like Dentist.', trip: 'Give the trip a name, like Lake Tahoe.', company: 'Say who’s coming, like Grandma.', birthday: 'Say whose birthday it is.' }[draft.kind]);
      if (!event && repeat === 'none' && (range ? draft.endDate : draft.date) < today) throw Error('Pick a day from today on.');
      const appt = draft.kind === 'busy', timed = appt && !draft.allDay && !(oldLength && !draft.start && !draft.end);
      if (timed && !(draft.start && draft.end)) throw Error('Pick when it starts and ends, or turn on All day.');
      if (timed && length() <= 0) throw Error('The end has to be after the start.');
      const guests = draft.kind === 'company' && draft.guestsRaw !== '' ? Number(draft.guestsRaw) : null;
      if (guests !== null && !(Number.isInteger(guests) && guests >= 1 && guests <= 50)) throw Error('Guests goes from 1 to 50, or leave it empty.');
      if (range && repeat === 'week' && rangeDays(draft) > 7) throw Error('A trip that repeats every week can be up to 7 days long.');
      if (range && repeat === 'month' && rangeDays(draft) > 28) throw Error('One that repeats every month can be up to 28 days long.');
      const until = repeat !== 'none' && !birthday && draft.ends === 'date' ? draft.repeatUntil : null;
      if (until && until < draft.date) throw Error('The last time can’t be before the first.');
      const sameDay = birthdayWas && birthday && draft.date === birthdayWas;   // the day wasn't changed: keep the saved date (and the age)
      const fields = { kind: draft.kind, name: birthday ? birthdayName(name) : name, date: sameDay ? event.date : draft.date, repeat, repeatUntil: until, endDate: range ? draft.endDate : null, start: timed ? draft.start : null, end: timed ? draft.end : null, busy: !appt ? null : draft.allDay ? 'day' : timed ? length() : oldLength, guests };
      let moved = 0, waiting = 0, savedId = event?.id, packed = null;
      const ok = commitChange(event ? 'Edit plan' : 'Add plan', d => { const timesWas = planTimes(d);
        if (!Array.isArray(d.events)) d.events = [];
        const target = event ? d.events.find(x => x.id === event.id) : null;
        const extra = range || birthday ? draft.extraPrep.map(p => ({ ...p })) : [];
        const oldDate = target?.date;
        if (target) { delete target.yearly; touch(Object.assign(target, fields, { extraPrep: extra })); }
        else { const e = touch({ id: newId(), ...fields, extraPrep: extra, done: {} }); d.events.push(e); savedId = e.id; }
        const saved = d.events.find(x => x.id === savedId);
        if (birthday) {
          if (!sameDay) { delete saved.born; delete saved.personId; }
          // Which tasks are on is kept for each birthday, so a later change to the master list's switches only reaches new ones.
          saved.prepOver = { ...draft.prepOver }; for (const x of birthdayRows(draft, listDraft('birthday'))) if (!x.extra) saved.prepOver[x.prep.id] = { ...(saved.prepOver[x.prep.id] || {}), hidden: x.hidden };
          if (draft.notes.trim()) saved.notes = draft.notes.trim(); else delete saved.notes;
        } else { delete saved.born; delete saved.personId; delete saved.notes; }
        // A one-time trip's packing list moves with its dates (it is kept under the trip's first day).
        if (saved.kind === 'trip' && repeat === 'none' && oldDate && oldDate !== saved.date && saved.packing?.[oldDate] && !saved.packing[saved.date]) { const p = { ...saved.packing }; p[saved.date] = p[oldDate]; delete p[oldDate]; saved.packing = p; }
        if (saved.kind === 'trip' && draft.pack && JSON.stringify(draft.pack) !== draft.packWas && typeof applyTripFilters === 'function') {
          const s = repeat === 'none' ? saved.date : packStart && occurrenceOn(saved, packStart) === packStart ? packStart : tripStartFor(saved, today);
          ensurePackSetup(d); const { list } = packListDraft(d, savedId, s);
          packed = applyTripFilters(d, saved, s, list, draft.pack); packAfter(d, saved, s, list);
        }
        saveLists(d);
        if (fields.kind !== 'reminder') { const had = new Set((d.week?.entries || []).filter(e => e.moveTo).map(e => e.id)); moved = easeBusyDays(d, today); fillAfterPlans(d, timesWas, today); waiting = (d.week?.entries || []).filter(e => e.moveTo && !had.has(e.id)).length; }
      });
      if (!ok) return false;
      after?.(savedId);
      afterDialogClosed(() => {
        // Her ask 2026-12-18 23:15: adding a trip asks about arranging cover for the tasks that can't wait.
        if (!event && fields.kind === 'trip' && offerCover(savedId, after)) return;
        const items = packed && (packed.added || packed.removed) ? ` ${[packed.added ? `${packed.added === 1 ? '1 item' : `${packed.added} items`} added` : '', packed.removed ? `${packed.removed === 1 ? '1 item' : `${packed.removed} items`} taken off` : ''].filter(Boolean).join(', ')}.` : '';
        // Only when something else changed with it (S211): tasks left the day, or packing items came or went.
        if (moved || items) showUndoToast(moved ? `${name} saved. ${moved === 1 ? '1 task moved' : `${moved} tasks moved`} ${waiting >= moved ? 'to next week' : `off ${range && rangeDays(fields) > 1 ? 'those days' : 'that day'}`}.${items}` : `${name} saved.${items}`);
      });
      return true;
    },
    onDelete: event ? () => {
      const saved = findEvent(event.id) || event, remove = both => {
        const turn = sharedTurn(saved), gone = { id: turn?.key || saved.id, board: saved.board?.id || null, both, on: turn?.own.end || addDays(saved.date, spanDays(saved)), at: Date.now() };
        if (!commitChange('Delete plan', d => { removeEvents(d, [saved.id]); if (saved.board) d.settings.sharedGone = [...(d.settings.sharedGone || []).filter(g => g.on >= todayString()), gone]; })) return false;
        after?.(); afterDialogClosed(() => showUndoToast(`${saved.name} deleted`)); return true;
      };
      if (!eventOnBoard(saved)) return remove(false);
      // O26: a real choice, so it asks (rule 76).
      openChoiceDialog({ title: `Delete ${saved.name} from Smorgas Board too?`, choices: [{ value: 'both', label: 'Delete it in both apps' }, { value: 'here', label: 'Delete it only here' }], value: null,
        onPick: where => afterDialogClosed(() => { if (remove(where === 'both')) dialog.close(); }) });
      return false;
    } : null
  });
  return dialog;
}
/* A birthday's prep tasks: a switch for each (on = a reminder), and a tap on the name to change it, like a trip's Master list. */
function birthdayRows(draft, l) {
  const over = draft.prepOver || {};
  return [...l.prep.map(p => { const { hidden, ...mine } = over[p.id] || {}; return { prep: { ...p, ...mine }, hidden: hidden ?? !!p.off, extra: false }; }),
    ...draft.extraPrep.map(p => ({ prep: p, hidden: !!p.hidden, extra: true }))].sort((a, b) => prepDays(b.prep) - prepDays(a.prep) || a.prep.name.localeCompare(b.prep.name));
}
function birthdayPrepRows(rows) {
  return rows.length ? `<div class="birthday-prep">${rows.map(({ prep: p, hidden }) => `<div class="birthday-prep-row"><input type="checkbox" class="preference-switch" role="switch" data-birthday-on="${p.id}"${hidden ? '' : ' checked'} aria-label="${escapeHtml(p.name)}"><button type="button" class="prep-line prep-line-two" data-birthday-prep="${p.id}">${prepLineHtml({ ...p, birthday: true })}</button></div>`).join('')}</div>`
    : '<p class="cal-none">No prep tasks yet. Tap + to add one.</p>';
}
// Edit one: for this birthday only, or with Update master list ticked, for every birthday. Nothing is saved before the window's check.
function editBirthdayPrep(draft, l, id, draw) {
  const x = birthdayRows(draft, l).find(r => r.prep.id === id); if (!x) return;
  openPrepItemDialog(x.prep, 'birthday', (next, toMaster) => {
    const hidden = draft.prepOver[id]?.hidden;
    if (x.extra) {
      if (toMaster) { draft.extraPrep = draft.extraPrep.filter(p => p.id !== id); l.prep.push({ id, ...next }); l.changed = true; draft.prepOver[id] = { hidden: x.hidden }; }
      else draft.extraPrep = draft.extraPrep.map(p => p.id === id ? { ...p, ...next } : p);
    } else if (toMaster) { l.prep = l.prep.map(p => p.id === id ? { ...p, ...next } : p); l.changed = true; if (hidden === undefined) delete draft.prepOver[id]; else draft.prepOver[id] = { hidden }; }
    else draft.prepOver[id] = { ...next, ...(hidden === undefined ? {} : { hidden }) };
    draw();
  }, x.extra ? () => { draft.extraPrep = draft.extraPrep.filter(p => p.id !== id); draw(); } : null, null, false, false);
}
/* Birthdays she already has: people with a birthday in Settings > People, and tasks that repeat every year and are named for one.
   One that is both is offered once. A task others are linked to, or someone else's, stays a task. */
function birthdaysFound(data) {
  const taken = (data.events || []).filter(isBirthday), md = d => d.slice(5), first = n => n.trim().toLowerCase().split(/\s+/)[0].replace(/['’]s$/, '');
  const linked = new Set(data.tasks.flatMap(t => [...taskLinks(t), ...(t.apart || [])].map(l => l.taskId)));
  const tasks = data.tasks.filter(t => !t.paused && isRepeating(t) && t.kind === 'interval' && !t.monthWeeks && !t.until && !t.who && isDateString(t.startDate) && ((t.unit === 'year' && t.every === 1) || (t.unit === 'month' && t.every === 12))
    && /\bb(irth)?-?day\b\W*$/i.test(t.name) && !linked.has(t.id) && !taskLinks(t).length && !(t.apart || []).length);
  const used = new Set(), out = [];
  for (const p of data.people || []) {
    if (!isDateString(p.birthday) || taken.some(e => e.personId === p.id || (md(e.date) === md(p.birthday) && first(e.name) === first(p.name)))) continue;
    const task = tasks.find(t => !used.has(t.id) && md(t.startDate) === md(p.birthday) && first(t.name) === first(p.name)); if (task) used.add(task.id);
    out.push({ id: p.id, name: birthdayName(p.name), date: p.birthday, personId: p.id, taskId: task?.id || null });
  }
  for (const t of tasks) if (!used.has(t.id)) out.push({ id: t.id, name: t.name, date: t.startDate, personId: null, taskId: t.id });
  const today = todayString();
  return out.map(x => ({ ...x, next: nextOccurrence({ kind: 'birthday', repeat: 'year', date: x.date }, today) })).sort((a, b) => a.next.localeCompare(b.next));
}
// setup: the prep set up in the window they are brought in from ({ prepOver, extraPrep }), else what the master list starts with.
function bringInBirthdays(d, list, setup = null) {
  const master = prepListFor(d, 'birthday').prep, over = setup?.prepOver || {};
  for (const x of list) {
    const task = x.taskId && d.tasks.find(t => t.id === x.taskId);
    d.events.push(touch({ id: newId(), kind: 'birthday', name: x.name, date: x.date, endDate: null, repeat: 'year', repeatUntil: null, start: null, end: null, busy: null, guests: null, done: {},
      ...(x.personId ? { personId: x.personId, born: true } : {}), ...(task?.notes ? { notes: task.notes } : {}),
      prepOver: Object.fromEntries(master.map(p => [p.id, { ...(over[p.id] || {}), hidden: over[p.id]?.hidden ?? !!p.off }])),
      extraPrep: [...(setup?.extraPrep || []).map(p => ({ ...p, id: newId() })), ...(task?.parts || []).map(p => ({ id: newId(), name: p.name, minutes: p.minutes, daysBefore: 0 }))] }));   // a task's steps stay, on the day itself
  }
  const gone = new Set(list.map(x => x.taskId).filter(Boolean));
  d.tasks = d.tasks.filter(t => !gone.has(t.id));
  (d.todoLists || []).forEach(l => { if (l.taskIds.some(id => gone.has(id))) touch(Object.assign(l, { taskIds: l.taskIds.filter(id => !gone.has(id)) })); });
}
function openFoundBirthdays(setup, after) {
  const found = birthdaysFound(appData), on = new Set(found.map(x => x.id));
  const usual = birthdayRows(setup || { prepOver: {}, extraPrep: [] }, setup?.list || prepListFor(appData, 'birthday')).filter(x => !x.hidden).map(x => x.prep.name);
  return openFormDialog({
    title: 'Birthdays in the app',
    build: b => {
      b.classList.add('cal-dialog');
      b.innerHTML = `<p class="field-hint">${escapeHtml(usual.length ? `Each one starts with: ${usual.join(', ')}. Open a birthday to change that.` : 'Open a birthday to add prep tasks.')} A yearly task becomes a birthday and leaves your tasks.</p>
        <div class="keep-list">${found.map(x => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-found="${x.id}" checked><span>${escapeHtml(x.name)} <small class="keep-note birthday-date">${escapeHtml(`${eventDateText(x.next)} · ${x.personId ? 'from People' : 'yearly task'}`)}</small></span></label>`).join('')}</div>`;
      b.addEventListener('change', e => { const k = e.target.dataset.found; if (k) e.target.checked ? on.add(k) : on.delete(k); });
    },
    onSave: () => {
      const list = found.filter(x => on.has(x.id)); if (!list.length) throw Error('Turn on at least one.');
      if (!commitChange('Bring in birthdays', d => { if (!Array.isArray(d.events)) d.events = []; setup?.save(d); bringInBirthdays(d, list, setup); easeBusyDays(d, todayString()); })) return false;
      afterDialogClosed(() => after?.());
      return true;
    }
  });
}
function ordinal(n) { const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'; return `${n}${s}`; }

// After a new trip: the tasks she said can't wait while she's away that fall during it, as one Arrange cover task.
function offerCover(eventId, after) {
  const trip = appData.events.find(e => e.id === eventId); if (!trip) return false;
  const keep = new Set(prepListFor(appData, 'trip').keep);
  const names = appData.tasks.filter(t => keep.has(t.id) && !t.paused).map(t => t.name);
  if (!names.length) return false;
  const text = names.join(', ');
  openFormDialog({
    title: 'While you’re away', saveLabel: 'Add Arrange cover task',
    build: body => { body.innerHTML = `<p class="cover-text">These can’t wait until you’re back: <strong>${escapeHtml(text)}</strong>.</p>
      <p class="field-hint">Add a task a week before the trip to arrange cover (a pet sitter, a neighbor for the mail or the trash)?</p>`; },
    onSave: () => {
      const ok = commitChange('Arrange cover', d => {
        const e = d.events.find(x => x.id === eventId); if (!e) return;
        e.extraPrep = [...(e.extraPrep || []), { id: newId(), name: `Arrange cover: ${text}`, minutes: 15, daysBefore: Math.min(7, Math.max(0, daysBetween(todayString(), e.date))) }];
        touch(e);
      });
      after?.();
      return ok;
    }
  });
  return true;
}

/* When a prep job is done (S156, S386, S391 Elisabeth's ask 2027-01-01): one number, then what it counts from, as radio circles: days before
   the event, days before grocery day (only while that day is known), and for a trip days after returning. Birthdays only have days before.
   Shared by the prep task window and Trip prep's bulk edit, where side is '' while the picked jobs differ and the box starts empty.
   own: the job being edited, for its number on each side; food: whether the grocery choice shows, which follows the name as it is typed. */
const BEFORE_ERROR = 'Days before is a whole number from 0 to 90.', AFTER_ERROR = `Days after is a whole number from 0 to ${AFTER_MAX}.`;
function prepSide(p) { return isAfterJob(p) ? 'after' : isShopJob(p) && knowsGroceryDay(appData) ? 'shop' : 'before'; }
// Only jobs about food get the grocery choice (Elisabeth 2027-01-01: 'Prep tasks don't need grocery associations'), and ones already going by it.
function isFoodJob(p) { return /\b(meals?|menus?|shop|shopping|grocery|groceries|food|snacks?)\b/i.test(p?.name || '') || isShopJob(p); }
function prepWhenField(kind, side, own = null, food = isFoodJob(own)) {
  let touched = false;
  const WORDS = { before: `Days before ${{ trip: 'the trip', company: 'company comes', birthday: 'the birthday' }[kind]}`, shop: 'Days before grocery day', after: 'Days after returning' };
  const HINTS = { before: `0 is the day ${{ trip: 'you leave', company: 'company comes', birthday: 'of the birthday' }[kind]}.`, shop: '0 is your last grocery day before then.', after: '0 is the day you get back.' };
  const groceries = kind !== 'birthday' && knowsGroceryDay(appData), picks = ['before', ...(groceries ? ['shop'] : []), ...(kind === 'trip' ? ['after'] : [])];
  const off = k => k === 'shop' && !food && side !== 'shop', several = () => picks.filter(k => !off(k)).length > 1;
  const max = () => side === 'after' ? AFTER_MAX : 90, label = () => WORDS[side] || 'Days';
  // Two days before company is not two days before grocery day, so each choice starts with its own number.
  const usual = k => k === 'after' ? (isAfterJob(own) ? own.daysAfter : 0) : k === 'shop' ? (isShopJob(own) ? own.shop : 0) : own && !isAfterJob(own) ? prepDays(own) : 1;
  return {
    side: () => side,
    html: (empty = false) => `<div class="field">${sectionHead('When')}
        <div class="prep-numbers"><input type="number" class="field-input field-number" data-prep="days" inputmode="numeric" min="0" max="${max()}" aria-label="${label()}" placeholder="–" value="${empty ? '' : usual(side)}"><span class="field-word" data-prep-word${several() ? ' hidden' : ''}>days before</span></div>
        ${picks.length > 1 ? `<div class="radio-picks stacked" role="group" aria-label="Counted from"${several() ? '' : ' hidden'}>${picks.map(k => `<button type="button" class="radio-pick" data-prep-side="${k}" aria-pressed="${side === k}"${off(k) ? ' hidden' : ''}>${WORDS[k]}</button>`).join('')}</div>` : ''}
        <p class="field-hint" data-prep-day-hint${side && several() ? '' : ' hidden'}>${HINTS[side] || ''}</p></div>`,
    wire: body => {
      const box = body.querySelector('[data-prep=days]');
      box.addEventListener('input', () => { touched = true; });
      body.querySelector('[data-prep=name]')?.addEventListener('input', e => {
        food = isFoodJob({ ...(own || {}), name: e.target.value });
        const shop = body.querySelector('[data-prep-side=shop]'); if (!shop) return;
        shop.hidden = off('shop'); shop.parentElement.hidden = !several(); body.querySelector('[data-prep-word]').hidden = several();
        const h = body.querySelector('[data-prep-day-hint]'); h.hidden = !side || !several(); h.textContent = HINTS[side] || '';
      });
      body.addEventListener('click', e => {
        const b = e.target.closest('[data-prep-side]'); if (!b || b.dataset.prepSide === side) return;
        side = b.dataset.prepSide;
        body.querySelectorAll('[data-prep-side]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.prepSide === side)));
        if (!touched && box.value !== '') box.value = usual(side);   // a number she typed stays
        box.max = max(); box.setAttribute('aria-label', label());
        const h = body.querySelector('[data-prep-day-hint]'); h.hidden = false; h.textContent = HINTS[side];
      });
    },
    // The fields one job (item) gets for the number in the box ('' = it keeps its own, or moves to the usual day of its new side).
    read: (raw, item) => {
      const to = side || prepSide(item), n = raw === '' ? null : Number(raw);
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > (to === 'after' ? AFTER_MAX : 90))) throw Error(to === 'after' ? AFTER_ERROR : BEFORE_ERROR);
      if (n === null && to === prepSide(item || {})) return {};
      if (to === 'after') return { daysBefore: 0, daysAfter: n ?? 0, shop: null };
      // daysBefore stays beside shop, for a week without a grocery day; a new one gets a couple of days before that.
      if (to === 'shop') return { daysBefore: item?.name && !isAfterJob(item) ? prepDays(item) : Math.min(90, (n ?? 0) + 2), daysAfter: null, shop: n ?? 0 };
      // No grocery day known right now: a job that goes by it still does when the number wasn't changed.
      return { daysBefore: n ?? 1, daysAfter: null, shop: isShopJob(item) && !knowsGroceryDay(appData) && (n ?? prepDays(item)) === prepDays(item) ? item.shop : null };
    }
  };
}
// The minutes in the prep task windows, headed like in Quick add (S391).
function prepMinutesField(value, optional = true) {
  return `<div class="field">${sectionHead('How long does it take you?')}<div class="prep-numbers"><input type="number" class="field-input field-number" data-prep="minutes" inputmode="numeric" min="0" max="600" aria-label="Minutes${optional ? ' (optional)' : ''}" placeholder="–" value="${value ?? ''}"><span class="field-word">min${optional ? ' <span class="field-note">(optional)</span>' : ''}</span></div></div>`;
}
/* One prep task of the trip or company list (Meal Rotation's Edit to-do window, S9 2026-12-19): name, days before,
   minutes. Nothing is saved here; the event dialog saves the list with the event. */
/* masterSwitch (the trip window): an 'Also save to the master list' switch, off; onSave and onDelete get its value. */
function openPrepItemDialog(item, kind, onSave, onDelete = null, title = null, masterSwitch = false, masterBox = null, startAfter = false) {   // startAfter: a new job starts as After returning. masterBox: true or false shows the Update master list box that way
  const when = prepWhenField(kind, startAfter ? 'after' : kind === 'birthday' ? 'before' : prepSide(item), item);
  const dialog = openFormDialog({
    title: title || (item ? 'Edit prep task' : 'Add prep task'), deleteLabel: 'Delete prep task',
    build: body => {
      body.classList.add('cal-dialog');
      // In the trip window: a 'Prep task' heading (her notes 2026-12-20 21:26). The Update master list box is back on Trip prep since S117, on each time, as in Edit item on Pack.
      body.innerHTML = `${masterSwitch ? `<div class="field">${sectionHead('Prep task')}` : ''}<input type="text" class="field-input" data-prep="name" aria-label="Prep task" placeholder="${{ trip: 'Like Ask a neighbor to water the plants', company: 'Like Wash the guest towels', birthday: 'Like Mail the card' }[kind]}" value="${escapeHtml(item?.name || '')}">
        ${masterBox == null ? '' : `<label class="pack-update-master"><input type="checkbox" class="done-check" data-prep="to-master"${masterBox ? ' checked' : ''}><span>${item ? 'Update master list' : 'Add to master list'}</span></label>`}
        ${masterSwitch ? '</div>' : ''}
        ${prepMinutesField(item?.minutes)}
        ${when.html()}
`;
      when.wire(body);
    },
    onSave: () => {
      const q = k => dialog.panel.querySelector(`[data-prep=${k}]`).value.trim();
      const name = q('name'), m = q('minutes'), minutes = m === '' ? null : Number(m);
      if (!name) throw Error('Give the prep task a name.');
      if (q('days') === '') throw Error(when.side() === 'after' ? AFTER_ERROR : BEFORE_ERROR);
      const day = when.read(q('days'), item || {});
      if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 0 && minutes <= 600)) throw Error('Minutes go from 0 to 600, or leave them empty.');
      const toMaster = !!dialog.panel.querySelector('[data-prep=to-master]')?.checked;
      return onSave({ name, ...day, minutes }, toMaster);
    },
    onDelete: item && onDelete ? () => onDelete(!!dialog.panel.querySelector('[data-prep=to-master]')?.checked) !== false : null
  });
  return dialog;
}
/* Settings > Master lists (her ask 2026-12-20: every master list reachable from Settings): the trip or company list on
   its own, without opening a trip or visit. The same sections as in the event dialog (prep tasks, then Can't wait /
   Keep doing); Save keeps both in one Undo step, X leaves them as they were. */
function prepListSummary(kind) {
  const n = prepListFor(appData, kind).prep.length;
  return n === 1 ? '1 prep task' : `${n} prep tasks`;
}
function openPrepListDialog(kind, after = null) {
  const saved = prepListFor(appData, kind);
  const l = { prep: saved.prep.map(p => ({ ...p })), ...keepDraft(kind), changed: false };
  let body;
  const openSecs = new Set();
  // Flat sections by when, like every master list (S113, her ask 2026-12-27 1:38 PM); all start closed. The + is by the title.
  const draw = () => {
    syncKeep(l, kind);
    const cands = keepCandidates(appData, l.keep, kind), shown = cands.filter((t, i) => keepPicked(t, l.keep, kind) || i < KEEP_SHORTLIST);
    const fold = (key, name, count, inner) => masterFold({ key, name, count, open: openSecs.has(key), cls: '', data: `data-prep-sec="${key}"`, tap: `data-prep-fold="${key}"`, body: inner });
    const jobs = PREP_GROUPS.map(([key, name, test]) => { const mine = l.prep.map((p, i) => ({ p, i, days: prepDays(p) })).filter(test).sort((a, b) => b.days - a.days || a.p.name.localeCompare(b.p.name)); if (!mine.length) return '';
      return fold(key, key === 'day' && kind !== 'trip' ? (kind === 'company' ? 'The day they arrive' : 'On the birthday') : name, mine.length === 1 ? '1 task' : `${mine.length} tasks`, `${kind === 'birthday' ? `<div class="pack-fold-items">${birthdayPrepRows(mine.map(({ p }) => ({ prep: p, hidden: !!p.off })))}</div>` : `<div class="prep-lines pack-fold-items">${mine.map(({ p, i }) => `<button type="button" class="prep-line prep-line-two" data-prep-index="${i}">${prepLineHtml(p)}</button>`).join('')}</div>`}`); }).join('');
    body.innerHTML = `${jobs || '<p class="cal-none">No prep tasks yet. Tap + to add one.</p>'}
      ${kind === 'birthday' ? '<p class="field-hint">What’s on here starts on for each new birthday.</p>' : fold('keep', KEEP_TITLE[kind], `${cands.filter(t => l.keep.has(t.id)).length} of ${cands.length} on`, `<div class="pack-fold-items"><p class="field-hint" data-keep-tip>${KEEP_HINT[kind]}</p>
      <div class="keep-list">${shown.map(t => keepSwitch(t, l.keep)).join('') || '<p class="cal-none">No tasks yet.</p>'}</div>
      ${cands.length > shown.length ? `<button type="button" class="text-link" data-action="all-keep">See all tasks (${cands.length})</button>` : ''}</div>`)}`;
    const tip = body.querySelector('[data-keep-tip]'); if (tip) dismissibleTip(body.closest('.form-dialog-panel'), tip, `cal-keep-${kind}`); else body.closest('.form-dialog-panel').querySelector('.tip-restore')?.remove();
  };
  const openFor = p => { const x = { days: prepDays(p) }; openSecs.add(PREP_GROUPS.find(g => g[2](x))[0]); };   // an added or moved task shows
  return openFormDialog({
    title: PREP_LIST_TITLE[kind],
    build: b => {
      body = b; b.classList.add('cal-dialog', 'pack-dialog');
      const add = document.createElement('button'); add.type = 'button'; add.className = 'iconbtn group-pick-add'; add.dataset.action = 'add-prep'; add.title = 'Add prep task'; add.setAttribute('aria-label', 'Add prep task'); add.innerHTML = icon('plus');
      b.closest('.form-dialog-panel').append(add);
      add.addEventListener('click', () => openPrepItemDialog(null, kind, next => { l.prep.push({ id: newId(), ...next }); l.changed = true; openFor(next); draw(); }));
      b.addEventListener('click', e => {
        const line = e.target.closest('[data-prep-index]'), action = e.target.closest('[data-action]')?.dataset.action, fold = e.target.closest('[data-prep-fold]')?.dataset.prepFold;
        if (fold) { if (!openSecs.delete(fold)) openSecs.add(fold); draw(); }
        else if (line || e.target.closest('[data-birthday-prep]')) {
          const i = line ? Number(line.dataset.prepIndex) : l.prep.findIndex(p => p.id === e.target.closest('[data-birthday-prep]').dataset.birthdayPrep);
          openPrepItemDialog(l.prep[i], kind, next => { l.prep[i] = { ...l.prep[i], ...next }; l.changed = true; openFor(l.prep[i]); draw(); }, () => { l.prep.splice(i, 1); l.changed = true; draw(); });
        } else if (action === 'all-keep') openKeepDialog(kind, l.keep, keep => { syncKeep(l, kind); l.keep = keep; l.changed = true; draw(); });
      });
      b.addEventListener('change', e => {
        const on = e.target.dataset.birthdayOn, job = on && l.prep.find(p => p.id === on); if (job) { if (e.target.checked) delete job.off; else job.off = true; l.changed = true; return; }
        const k = e.target.closest('[data-keep]'); if (!k) return; k.checked ? l.keep.add(k.dataset.keep) : l.keep.delete(k.dataset.keep); l.changed = true; const n = body.querySelector('[data-prep-sec=keep] .pack-fold-count'); if (n) n.textContent = n.textContent.replace(/^\d+/, keepCandidates(appData, l.keep, kind).filter(t => l.keep.has(t.id)).length); });
      b.addEventListener('held', draw);   // edited by a hold (js/hold.js)
      draw();
    },
    onSave: () => {
      if (!l.changed) return true;
      const ok = commitChange(PREP_LIST_TITLE[kind], d => {
        if (!Array.isArray(d.prepLists)) d.prepLists = [];
        let rec = d.prepLists.find(x => x.kind === kind);
        if (!rec) { rec = { id: newId(), kind }; d.prepLists.push(rec); }
        saveKeep(d, rec, kind, l);
      });
      if (!ok) return false;
      after?.();
      return true;
    }
  });
}
// Every task for the Keep doing / Can't wait list (the event dialog shows only the likeliest few, S11).
function openKeepDialog(kind, keep, onSave) {
  const l = { keep: new Set(keep), was: keepSet(appData, kind) }, picked = l.keep;
  const dialog = openFormDialog({
    title: KEEP_TITLE[kind],
    build: body => {
      body.classList.add('cal-dialog');
      const draw = () => { syncKeep(l, kind); body.innerHTML = `<div class="keep-list">${keepCandidates(appData, picked, kind).map(t => keepSwitch(t, picked)).join('') || '<p class="cal-none">No tasks yet.</p>'}</div>`; };
      draw(); body.addEventListener('held', draw);   // edited by a hold (js/hold.js)
      body.addEventListener('change', e => { const k = e.target.closest('[data-keep]'); if (k) k.checked ? picked.add(k.dataset.keep) : picked.delete(k.dataset.keep); });
    },
    onSave: () => { onSave(picked); }
  });
  return dialog;
}

// value null = nothing picked yet; it opens on the first month with a day to pick. none: a word for no date ('Never', S208), a button under the
// calendar that picks '' in one tap; shown only when there is a date to take away.
// thisWeek: a one-time task's date; Sometime this week under the calendar picks 'week' in one tap, and the app finds the day (S306, placeThisWeek in js/plan.js).
const THIS_WEEK = 'Sometime this week', SOON = 'Soon';
function openDatePicker(value, onPick, min = null, none = '', thisWeek = false) {
  const state = { month: monthOf(value || (min > todayString() ? min : todayString())), selected: value };
  const dialog = openFormDialog({
    title: 'Choose date', saveLabel: 'Use this date',
    build: body => {
      body.innerHTML = `<div class="cal-month" data-month></div>${none && value ? `<button type="button" class="week-nudge cal-none" data-cal-none>${escapeHtml(none)}</button>` : ''}${thisWeek ? `<button type="button" class="week-nudge cal-none" data-cal-week>${THIS_WEEK}</button>` : ''}`;
      const el = body.querySelector('[data-month]'), redraw = () => drawMonth(el, state, min);
      wireMonth(el, state, redraw); redraw();
      body.querySelector('[data-cal-none]')?.addEventListener('click', () => { onPick(''); dialog.close(); });
      body.querySelector('[data-cal-week]')?.addEventListener('click', () => { onPick('week'); dialog.close(); });
    },
    onSave: () => { if (!state.selected) throw Error('Tap a date first.'); onPick(state.selected); }
  });
  return dialog;
}

/* First and last day in one calendar, for trips and company (her ask 2026-12-25 10:15 PM; copied from Meal Rotation's
   Plan ahead 'Choose dates', openPlanDatePopup with range, v991): tap the first day, then the last; one tap alone is
   one day, a day before the first starts over. No limit on the length (Meal Rotation stops at 31 days). */
function openDatesPicker(from, to, onPick, { earliest = null, marked = null } = {}) {
  const START = 'For several days, tap the first day, then the last.';
  let choosing = false, hint;
  const state = { month: monthOf(from), selected: from, last: to, earliest, marked, tap: date => {
    if (!choosing || date < state.selected) { state.selected = state.last = date; choosing = true; hint.textContent = 'Now tap the last day, or the check for just this one.'; return; }
    state.last = date; choosing = date === state.selected; if (!choosing) hint.textContent = START;
  } };
  return openFormDialog({
    title: 'Choose dates', saveLabel: 'Use these dates',
    build: body => {
      body.innerHTML = `<p class="field-hint cal-range-hint" role="status">${START}</p><div class="cal-month" data-month></div>`;
      hint = body.querySelector('.cal-range-hint');
      const el = body.querySelector('[data-month]'), redraw = () => drawMonth(el, state);
      wireMonth(el, state, redraw); redraw();
    },
    onSave: () => { onPick(state.selected, state.last); }
  });
}

// Ticking a prep task (key q:<eventId>|<prep id>|<start of that occurrence>).
// on: the day it was done, for a past day's box (S332).
function setPrepDone(key, done, on = todayString()) {
  const [id, prepId, start] = key.split('|'), today = todayString();
  commitChange(done ? 'Prep done' : 'Prep not done', d => {
    const e = d.events.find(x => x.id === id); if (!e) return;
    const k = prepDoneKey(e, prepId, start || e.date);
    e.done = { ...(e.done || {}) };
    if (done) e.done[k] = on; else delete e.done[k];
    // Ticks of occurrences long past are dropped.
    for (const x of Object.keys(e.done)) { const at = x.split('@')[1]; if (at && at < addDays(today, -400)) delete e.done[x]; }
    touch(e);
  });
}
