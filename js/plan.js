/* Week planning: plain functions only (no screen code), so Today, This Week and a future shared
   "today" view all come from the same answers. Agreed rules: docs/handoff/01-app-vision.txt.

   Week plan shape (data.week):
   { id, weekStart ('YYYY-MM-DD', the first day of the week: Monday unless settings.weekStartDay says otherwise, O8),
     startDay (0 = the week's first day; the first day the plan covers),
     budget (minutes for the whole week, after Busy/Light), nudge (null | 'busy' | 'light'), spreadOn (the day Spread these out was last used),
     entries: [{ id, taskId, partId (null for a whole task), day (0-6 counted from weekStart, not a weekday), done, doneDate, doneLogId,
                 easedFrom (the date it left because of plans, S390),
                 prevLastDone, skipped (Not this week; crossed: shown crossed out on its day, S237; emptied: its room is open, freedRoom, until a re-plan), oneTime (scheduled from Other groups),
                 moveTo (set aside until this later date: skipped until landMoved puts it on its week), doneBy (the done log that settled it, ticked under Coming up), drop (left out of next week, S185: shown crossed out there and lands so on that date, S244; quiet: not shown, Change task took its place; room: it made room, S245; at: its place on that day's card; along: the one it went along with; offered: its task's, before), movedOn (doing the task from this date on settles it: the day it was moved, or see movedSince),
                 picked (she chose its day with Reschedule: a re-plan leaves it there),
                 added (she put it on that day with Schedule on the Tasks page, so it isn't one the app planned),
                 ahead (ticked from next week's preview), away (left out for a trip), afterAway (S214: a turn a trip or company took, on the first free day after; forDate is its own date), forDate (the date of the turn it stands for, once it was moved or carried off it),
                 spare (S220: a one-time task with no date the app put in spare time; placeSpare), passed (S242: a missed step, laid out again),
                 past (S217: goes past her time: it waited a week already, or is longer than any of her days), missed (dates that went by with it on their card and not done, S171), wasOut (the line as it was under Not this week, before it was checked on a past day, S358), tookOff (later lines of the same turn, gone while a past day's box is checked, S332; on a line with `again`, what it replaced), again (the past day it was unchecked on, S335), changedAt }],
     waited ({ 'taskId:partId': weeks } for tasks never done, waitedWeeks), unfit (keys of the tasks that found no room when this plan was made, leftOver), madeRoom (keys of the ones taken off to make room, S245),
     changedAt }
   Week history (data.weekHistory): [{ weekStart, startDay, budget, allDone, weekly }], last 12 weeks (weekly: dayKinds.weekly of that time, only when there was any, S368).
   Done log (data.doneLog): [{ id, taskId, partId, date, minutes, everyDay, late (true = done after its day),
     forDate (the turn it was done ahead for, from next week's preview), prevParts (a task with steps done as a whole: each step's earlier last-done), changedAt }] */
const START_BUDGET = 120;          // minutes a week before there is any history (her decision 2026-12-18)
const LEARN_WEEKS = 4;             // weeks of history the budget learns from
const MIN_BUDGET = 30;
const RANK_FLOOR = 0.8;            // below this a task is too fresh to plan, even in a light week
const PAST_TIME = 0.5;               // how far past its usual time a week may go for tasks that waited a week already (S217); never past day times she set herself
const NUDGE = { busy: 0.6, light: 1.4 };
const RHYTHM_DAYS = { day: 1, week: 7, month: 30.44, year: 365.25 };

function parseDate(value) { const [y, m, d] = value.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(value, days) { const d = parseDate(value); d.setDate(d.getDate() + days); return localDateString(d); }
function daysBetween(from, to) { return Math.round((parseDate(to) - parseDate(from)) / 86400000); }
// Weeks run Monday to Sunday, like Meal Rotation's plan.
// Weekdays are 0 = Monday ... 6 = Sunday everywhere (task pinnedDay, settings.weekStartDay, WEEKDAYS).
function weekdayOf(date) { return (parseDate(date).getDay() + 6) % 7; }
function firstWeekday(data) { const v = data?.settings?.weekStartDay; return Number.isInteger(v) && v >= 0 && v <= 6 ? v : 0; }
function weekStartOf(today, first = 0) { return addDays(today, -((weekdayOf(today) - first + 7) % 7)); }
function dayIndex(today, first = 0) { return daysBetween(weekStartOf(today, first), today); }
// Where a weekday falls in the week that starts on weekStart (pinned tasks).
function offsetOfWeekday(weekStart, weekday) { return (weekday - weekdayOf(weekStart) + 7) % 7; }
function rhythmDays(task) { const days = task.every * RHYTHM_DAYS[task.unit], w = monthWeeksOf(task); return w ? Math.max(7, days / (w.weeks.length * weekdaysOf(w).length)) : days; }
// The shortest time between two turns: the third and fourth Thursday are a week apart, though they come once a month (S209).
// With several weekdays (S303) the time between them differs by month, so it is counted from the turn before `date`.
function shortestGap(task, date) {
  const w = monthWeeksOf(task); if (!w) return rhythmDays(task);
  if (weekdaysOf(w).length > 1) { const before = intervalDates(task, addDays(date, -Math.ceil(task.every * RHYTHM_DAYS[task.unit]) - 40), addDays(date, -1)).pop(); return before ? daysBetween(before, date) : rhythmDays(task); }
  if (w.weeks.length < 2) return rhythmDays(task);
  const n = [...w.weeks].sort((a, b) => a - b), gaps = n.slice(1).map((x, i) => x - n[i]);
  if (task.unit === 'month' && task.every === 1) gaps.push(n[0] + (n.at(-1) === 5 ? 5 : 4) - n.at(-1));   // on to the next month
  return 7 * Math.min(...gaps);
}

// How due something is on a given day: 1 = its turn, 1.5 = half a rhythm past. Never done counts as its turn.
function rankOn(task, lastDone, date) { return lastDone ? Math.max(0, daysBetween(lastDone, date)) / rhythmDays(task) : 1; }

/* S217 (her answer 2026-12-29: an About every task is always roughly on time; it may slip into the next week, never a whole
   turn). Whether a task had its week already: it was due before this week began. One that comes more often than once a week can't
   skip a week at all. A task never done has no due date, so it isn't late, only new (S225, her note 2026-12-29: the list was out of control in the
   first month): it fills the room there is, the more frequent first, and has waited only after a whole turn. data.week.waited counts its weeks ({ 'taskId:partId': n }). */
function waitedWeeks(data, key, weekStart) { const week = data.week; if (!week || week.weekStart > weekStart) return 0; return (week.waited?.[key] || 0) + (week.weekStart < weekStart ? 1 : 0); }
function hasWaited(data, c, weekStart) {
  if (c.task.kind !== 'turn') return false;
  // One that can wait (S218) has a whole other turn first.
  const r = Math.round(rhythmDays(c.task)), more = canWait(c.task) ? r : 0;
  if (!c.lastDone) return waitedWeeks(data, `${c.task.id}:${c.partId || ''}`, weekStart) * 7 >= r + more;
  return rhythmDays(c.task) < 7 && !more ? c.rank >= 1 : addDays(c.lastDone, r + more) < weekStart;
}
function waitedNow(data, weekStart) {
  const out = {};
  for (const c of planCandidates(data, weekStart, 0)) { const key = `${c.task.id}:${c.partId || ''}`, n = !c.lastDone && c.task.kind === 'turn' ? waitedWeeks(data, key, weekStart) : 0; if (n) out[key] = n; }
  return out;
}

function taskActiveIn(task, months) { return !task.months.length || months.some(m => task.months.includes(m)); }
function inSeason(task, date) { return taskActiveIn(task, [parseDate(date).getMonth() + 1]); }
function isEveryDayTask(task) { return task.kind === 'always'; }
// Tasks that keep their day: Schedule days and Schedule intervals (never moved to spread the week).
const FIXED_KINDS = ['pinned', 'interval'];
function manyTurns(task) { return FIXED_KINDS.includes(task.kind) || rhythmDays(task) < 7; }

/* A flexible (About every) task is done less often rather than more often (S328, her note 2026-12-30 9:43 PM): its next turn never comes before its full time
   is up. Only one with picked weekdays may come a bit sooner, when the picked day before is nearer than the one after. */
function soonestTurn(task, lastDone) {
  if (!lastDone) return null;
  const due = addDays(lastDone, Math.round(rhythmDays(task)));
  if (taskDays(task).length > 6 || !taskDays(task).length) return due;
  const near = n => { for (let i = 0; i < 7; i++) { const d = addDays(due, n * i); if (allowedOn(task, weekdayOf(d))) return d; } return due; };
  const before = near(-1), after = near(1);
  return daysBetween(lastDone, before) >= rhythmDays(task) / 2 && daysBetween(before, due) < daysBetween(due, after) ? before : after;
}

/* S338 (her ask 2026-12-31: 'make bathroom cleaner to go on my to-do list once cleaning a bathroom is cycled through 10 times', for any two
   tasks): task.after. Nothing is counted up anywhere: it is read from the done log, so taking a done mark back takes it off the count again, and
   doing the task itself starts it over (a turn of the other task on that same day counts only when it was ticked later).
   last: when the task (or its step) was last done; until: only what was done before that date. */
function afterUses(data, task, last, until = '9999-12-31') {
  const a = afterOf(task), main = data.tasks.find(t => t.id === a.taskId), at = l => l.changedAt || Infinity, sinceDay = localDateString(new Date(a.since || 0));
  const own = data.doneLog.filter(l => l.taskId === task.id && l.date === last).map(at), ownAt = own.length ? Math.max(...own) : null;
  const over = !!last && (last > sinceDay || (last === sinceDay && ownAt !== null && ownAt > a.since));   // done since it was set
  const logs = data.doneLog.filter(l => l.taskId === a.taskId && l.date < until && (over ? l.date > last || (l.date === last && ownAt !== null && at(l) > ownAt) : at(l) > (a.since || 0)));
  const steps = l => l.partId || l.turnStep ? [l.partId || l.turnStep] : l.prevParts ? Object.keys(l.prevParts) : [''], had = over ? 0 : a.had || 0;
  if (a.each || !main?.parts.length) return had + new Set(logs.flatMap(l => steps(l).map(s => `${l.date}|${a.each || l.turnStep ? s : ''}`))).size;
  return had + Math.min(...main.parts.map(p => new Set(logs.filter(l => steps(l).some(s => !s || s === p.id)).map(l => l.date)).size));
}
const taskPieces = task => task.parts.length ? task.parts : [task];
// The count to show: that of the step waiting longest.
function afterCount(data, task) { return Math.max(...taskPieces(task).map(p => afterUses(data, task, p.lastDone))); }
// The date the count was reached for a task or step, or null while it isn't.
function afterDue(data, task, last) {
  const a = afterOf(task); if (afterUses(data, task, last) < a.times) return null;
  const days = [...new Set(data.doneLog.filter(l => l.taskId === a.taskId).map(l => l.date))].sort();
  return days.find(d => afterUses(data, task, last, addDays(d, 1)) >= a.times) || localDateString(new Date(a.since || 0));
}
// About how often that is, from how often the other task comes. A week at least, so it is never taken for one that comes several times a week.
function afterRhythm(main, times, each) {
  const perDay = main.kind === 'always' ? taskDays(main).length / 7 : main.kind === 'pinned' ? pinnedDays(main).length / 7 : 1 / rhythmDays(main);
  return neatRhythm(Math.max(7, times / (perDay * (each ? Math.max(1, main.parts.length) : 1))));
}
// Whether a task's count would end up waiting for itself: the tasks counted for this one, and for those.
function afterLeadsTo(data, task, id, seen = new Set()) {
  const a = afterOf(task); if (!a || seen.has(task.id)) return false; seen.add(task.id);
  return a.taskId === id || afterLeadsTo(data, data.tasks.find(t => t.id === a.taskId), id, seen);
}
/* Brings this week up to date with the counts: a task whose count is just reached gets its spot by the usual rules (addTurns), one whose count
   isn't reached any more (a done mark taken back) gives up the spot the app gave it. It is tried once each time the count is reached
   (week.counted = { 'taskId:partId': that date }); without room it is in Didn't fit this week and comes first next week. Run by commitChange, in the
   same Undo, and when a week is opened. When the other task is deleted or made one-time it goes on as About every, at the rhythm guessed so far. */
function settleCounts(data, today) {
  let changed = false; const week = data.week?.weekStart === weekStartOf(today, firstWeekday(data)) ? data.week : null;
  for (const task of data.tasks) {
    const a = afterOf(task); if (!a) continue;
    const main = data.tasks.find(t => t.id === a.taskId);
    if (!isRepeating(main) || main === task) { delete task.after; touch(task); changed = true; continue; }
    const r = afterRhythm(main, a.times, a.each); if (r.every !== task.every || r.unit !== task.unit) { Object.assign(task, r); changed = true; }
    if (!week) continue;
    let add = false; const mine = (e, id) => e.taskId === task.id && (e.partId || null) === id;
    for (const p of taskPieces(task)) {
      const id = p === task ? null : p.id, key = `${task.id}:${id || ''}`, due = task.paused ? null : afterDue(data, task, p.lastDone), counted = week.counted?.[key];
      if (!due) {
        if (counted) { delete week.counted[key]; changed = true; }
        const gone = task.paused ? [] : week.entries.filter(e => mine(e, id) && !e.done && !e.skipped && !e.picked && !e.added);
        if (gone.length) { takeOut(week, gone.flatMap(e => [e, ...linkedEntries(week, e.id)])); changed = true; }
      } else if (counted !== due) { week.counted = { ...week.counted, [key]: due }; add = changed = true; }
    }
    if (!add) continue;
    putTurns(data, task, today);
    if (Array.isArray(week.unfit)) for (const p of taskPieces(task)) {
      const id = p === task ? null : p.id, key = `${task.id}:${id || ''}`;
      if (week.counted[key] && !week.unfit.includes(key) && !week.entries.some(e => mine(e, id) && !e.done)) week.unfit.push(key);
    }
  }
  return changed;
}

// Everything that could go on this week's cards: whole tasks, or each step of a split task.
function planCandidates(data, weekStart, startDay) {
  const lastDay = addDays(weekStart, 6), months = [...new Set([addDays(weekStart, startDay), lastDay].map(d => parseDate(d).getMonth() + 1))];
  const out = [];
  for (const task of data.tasks) {
    if (task.paused || !isRepeating(task) || isEveryDayTask(task) || !taskActiveIn(task, months)) continue;
    const pieces = task.parts.length ? task.parts.map(p => ({ partId: p.id, lastDone: p.lastDone, minutes: partMinutes(task, p) }))
      : [{ partId: null, lastDone: task.lastDone, minutes: turnMinutes(task) }];
    for (const piece of pieces) {
      if (afterOf(task)) {   // S338: only once its count is reached. Its last time is put one rhythm before that day, so all the rules below take it as due since then.
        const due = afterDue(data, task, piece.lastDone); if (!due) continue;
        piece.lastDone = addDays(due, -Math.round(rhythmDays(task)));
      }
      out.push({ task, ...piece, rank: rankOn(task, piece.lastDone, lastDay) });
    }
  }
  return out;
}

// Minutes she finished in each of the last 4 weeks (Every day tasks left out). A week first planned
// mid-week is scaled up to a full week; a week where she finished everything planned counts at least its
// budget, so the budget can grow. Weeks with nothing finished (not used, away) count as the starting
// value, so a slow start or a week off does not shrink the plan. A turn done ahead counts in the week it was for.
/* S368 (her Yes 2026-12-31: a busy day must not lower the weeks after it, the plan for that day was smaller already): days that weren't usual
   (unusualDay, the same rule as Hours you finish) are left out, and the week is worked out from its other days. That only ever lifts a week
   up to the time it was planned with: what was put off from a company day is done on the others, so more than that would count it twice.
   A week never counts for less than was really finished in it. share: how much of it was usual, which is how much it counts in the
   average, so one usual day in a trip week says little. history.weekly: her Busy / Light weekdays at the time, each its own size of day. */
function learnedWeek(data, start) {
  const end = addDays(start, 6), history = data.weekHistory.find(h => h.weekStart === start), from = history?.startDay || 0;
  const logs = data.doneLog.filter(d => !d.everyDay && !d.who && (d.forDate || d.date) >= start && (d.forDate || d.date) <= end), sum = list => list.reduce((n, d) => n + d.minutes, 0);
  const days = [0, 1, 2, 3, 4, 5, 6].map(d => addDays(start, d)), weigh = list => list.reduce((n, d) => n + (DAY_WEIGHT[history?.weekly?.[weekdayOf(d)]] ?? 1), 0);
  const open = days.slice(from), usual = open.filter(d => !unusualDay(data, d)), all = weigh(open), some = weigh(usual);
  const finished = sum(logs), scaled = finished * 7 / (7 - from), least = history?.allDone ? Math.max(scaled, history.budget) : scaled;
  const lifted = some ? Math.min(sum(logs.filter(d => usual.includes(d.forDate || d.date))) * 7 / some, history?.budget || 0) : 0;
  return { minutes: finished ? Math.max(least, lifted) : START_BUDGET, share: all ? some / all : 1 };
}
function learnedBudget(data, weekStart) {
  const weeks = [], shares = () => weeks.reduce((n, w) => n + w.share, 0), back = i => learnedWeek(data, addDays(weekStart, -7 * i));
  for (let i = 1; i <= LEARN_WEEKS || (i <= 2 * LEARN_WEEKS && shares() < 2); i++) weeks.push(back(i));   // further back when those weeks have less than two weeks of usual days
  const list = shares() >= 1 ? weeks : weeks.slice(0, LEARN_WEEKS).map(w => ({ ...w, share: 1 }));   // hardly a usual day in two months: then those are her days
  return Math.max(MIN_BUDGET, Math.round(list.reduce((n, w) => n + w.minutes * w.share, 0) / list.reduce((n, w) => n + w.share, 0)));
}

/* S226 (her note 2026-12-29: 'I marked a few of Wednesday's tasks as completed. Shouldn't have it move new tasks in to fill the
   time?'): a line ticked before its day takes its time on the day it was done, not on the day it was planned for, which has that room again. */
const doneBefore = (week, e) => !!e.done && !!e.doneDate && e.doneDate < addDays(week.weekStart, e.day);
function timeDay(week, e) { return doneBefore(week, e) ? Math.max(0, daysBetween(week.weekStart, e.doneDate)) : e.day; }
function newEntry(fields) { return { id: newId(), partId: null, done: false, doneDate: null, doneLogId: null, prevLastDone: null, skipped: false, oneTime: false, ...fields, changedAt: Date.now() }; }

/* O17 day kinds (her ask 2026-12-19): a day marked Busy day plans about half the usual, Light day about half again
   more, Don't schedule anything none of the app's own picks (Set days, Every day and Exact date tasks stay: her
   answer 'keep them'). Saved in settings.dayKinds = { weekly: { weekday: kind }, dates: { 'YYYY-MM-DD': kind } };
   a date (This week only) wins over its weekday (Every week). kind: 'normal' | 'busy' | 'light' | 'off'. */
const DAY_KINDS = [['normal', 'Normal day'], ['busy', 'Busy day'], ['light', 'Light day'], ['off', "Don't schedule anything"]];
const DAY_WEIGHT = { normal: 1, busy: 0.5, light: 1.5, off: 0 };
function dayKindOn(data, date) {
  const k = data.settings?.dayKinds;
  return k?.dates?.[date] || k?.weekly?.[weekdayOf(date)] || 'normal';
}
// The holiday's name (S341) and the kind of day, for the small line on a day.
function dayKindText(data, date) {
  const kind = dayKindOn(data, date);
  return [...holidaysOn(data, date), ...(kind === 'normal' ? [] : [DAY_KINDS.find(k => k[0] === kind)[1]])].join(' · ');
}
// How big a day's share is next to the others: by its kind, and by her own time for that weekday when she set one (O24).
function dayWeight(data, date) { return (DAY_WEIGHT[dayKindOn(data, date)] ?? 1) * (ownTimes(data)?.[weekdayOf(date)] ?? 60) / 60; }

/* O24 Her own time for each day (her ask 2026-12-27; Settings > This Week). settings.dayTimes = { on, minutes: [7, Monday
   first], daily }. While on, it replaces the learned weekly total: each day holds at most its minutes (half on a Busy day, half again
   more on a Light day, and Busy week / Light week as usual), and busy plans, company and prep tasks that day come off it.
   daily (her ask the same day, off at first): each day's Every day tasks come off its time too (dailyLoad).
   0 = nothing is picked for that day. Set days, Exact date and one-time tasks still go on their day, and 'Must get done' ones on their best day, even past the time. */
function ownTimes(data) {
  const t = data.settings?.dayTimes;
  return t?.on && Array.isArray(t.minutes) && t.minutes.length === 7 && t.minutes.every(m => Number.isFinite(m) && m >= 0) ? t.minutes : null;
}
// The minutes of tasks a date may hold; Infinity when the app goes by the learned weekly total.
function dayLimit(data, date, nudge = null) { return ownTimes(data) ? 60 * dayWeight(data, date) * (NUDGE[nudge] || 1) : Infinity; }
/* S194 (her report 2026-12-28 4:05 PM: a 3-hour appointment left her list as it was): what a day can hold beside an appointment. Her
   own time for that day, else about an hour (half on a Busy day). The appointment comes off it, so 3 hours leaves nothing. */
const PLAIN_DAY = 60;
function dayRoom(data, date, nudge = null) { return PLAIN_DAY * dayWeight(data, date) * (NUDGE[nudge] || 1); }
// A holiday or company day she wants no tasks on (S357) is filled too.
function filledByAppointment(data, date, nudge = null) { if (awayLeft(data, date) === 0) return true; const m = appointmentMinutes(data, date); return m > 0 && m >= dayRoom(data, date, nudge); }
/* How much time the week needs to keep up (S147, her ask 2026-12-27): every repeating task's minutes spread over how often it
   comes up, for the tasks that count toward her time (not paused, ended or someone else's; daily ones only when she counts them). A task with active months
   counts only in those months, where all its turns have to fit. pinned: the part on set weekdays, daily tasks included,
   which goes on its day whatever the time there. daily: the daily tasks' share of the total.
   others: the tasks that would count, but someone else does them (S161: Settings names them, so a number that looks low explains itself). */
function weeklyNeed(data, today, withDaily = countsDaily(data)) {
  const month = parseDate(today).getMonth() + 1, pinned = Array(7).fill(0), others = []; let total = 0, daily = 0;
  for (const task of data.tasks) {
    const minutes = takesTurns(task) ? Math.round(task.turnSteps.reduce((n, p) => n + partMinutes(task, p), 0) / task.turnSteps.length) : taskMinutes(task);
    if (!minutes || task.paused || !isRepeating(task) || !taskActiveIn(task, [month]) || (task.kind === 'interval' && task.until && task.until < today)) continue;
    if (taskHelper(data, task)) { others.push(task); continue; }
    if (isEveryDayTask(task) && !withDaily) continue;
    if (isEveryDayTask(task)) { taskDays(task).forEach(d => { pinned[d] += minutes; total += minutes; daily += minutes; }); continue; }
    if (task.kind === 'pinned') { pinnedDays(task).forEach(d => { pinned[d] += minutes; total += minutes; }); continue; }
    const season = task.months.length ? task.months.length * RHYTHM_DAYS.month : Infinity, times = 7 / Math.min(rhythmDays(task), season);
    total += minutes * (task.kind === 'turn' ? Math.min(times, taskDays(task).length) : times);
  }
  return { total, pinned, daily, others };
}
const KEEP_UP_ROOM = 1.2;   // a fifth more, for days she misses (with one missed day a week, twice as many tasks come late at a tenth more)
const roundUp = (minutes, step) => Math.ceil(minutes / step - 1e-6) * step;
function suggestedWeek(need) { const m = need.daily + (need.total - need.daily) * KEEP_UP_ROOM; return roundUp(m, m > 60 ? 30 : 15); }
// What seven day times really give in a usual week: Busy and Light weekdays counted, and what still happens on a day with no time.
const weekdayWeight = (data, wd) => DAY_WEIGHT[data.settings?.dayKinds?.weekly?.[wd]] ?? 1;
function dayTimesGive(data, minutes, need) { return minutes.reduce((n, m, wd) => n + (m * weekdayWeight(data, wd) || need.pinned[wd]), 0); }
/* The suggested time split over the weekdays: as even as it goes in quarter hours, with at least each day's set-day tasks.
   Days she set to No tasks, and Don't schedule anything days, stay free. */
/* like (S219): seven weights, how much she really finishes on each weekday; the time is then divided the same way instead of evenly. */
function suggestedTimes(data, need, minutes = null, like = null, goal = suggestedWeek(need)) {
  const open = [0, 1, 2, 3, 4, 5, 6].filter(wd => weekdayWeight(data, wd) && (!minutes?.some(Boolean) || minutes[wd]));
  const out = Array(7).fill(0); if (!open.length) return out;
  const some = like && open.some(wd => like[wd] > 0), fill = some ? open.filter(wd => like[wd] > 0) : open, next = wd => some ? (out[wd] * weekdayWeight(data, wd) + 7.5) / like[wd] : out[wd];
  open.forEach(wd => { out[wd] = roundUp(need.pinned[wd] / weekdayWeight(data, wd), 15); });
  while (dayTimesGive(data, out, need) < goal) out[fill.reduce((a, b) => next(b) < next(a) ? b : a)] += 15;
  return out;
}
/* S219 The hours she finishes on each weekday (her ask 2026-12-29; Settings > This Week, js/hours.js), from the done log: the
   minutes each task is set to, or the timer's when she used it, on the day it was done. Someone else's tasks never count, daily
   ones only when she counts them toward her time. A weekday's usual is the average over its last 8 weeks, 0 on a day she did nothing.
   Left out of it: today, weeks without a single tick, and days that weren't usual (a trip, company, an appointment that fills the day, a date
   she marked Busy, Light or without tasks), unless that weekday has no usual day at all. The suggestion comes after 4 weeks. */
const HOURS_WEEKS = 8, FIRST_MONTH = 28, HOURS_MIN_DAYS = 14;
const wantsDaily = data => !!data.settings?.dayTimes?.daily;
function unusualDay(data, date) { return isTripDay(data, date) || !!rangeOn(data, date, 'company') || filledByAppointment(data, date) || !!data.settings?.dayKinds?.dates?.[date] || holidaysOn(data, date).length > 0; }
// The first day the log can speak for: when ticking began (a tick put on an earlier day doesn't count as using the app then), or where a full log was cut (trimDoneLog).
function hoursSince(data) {
  const log = data.doneLog; if (!log.length) return null;
  if (log.length >= 1000) return addDays(log[log.length - 1000].date, 1);
  const min = list => list.reduce((a, b) => a < b ? a : b), first = min(log.map(l => l.date)), ticked = min(log.map(l => localDateString(new Date(l.changedAt || parseDate(l.date)))));
  return first > ticked ? first : ticked;
}
function hoursDone(data, today) {
  const since = hoursSince(data), daily = wantsDaily(data), start = weekStartOf(today, firstWeekday(data)), on = new Map(), off = new Map(), used = new Set();
  const add = (m, date, n) => m.set(date, (m.get(date) || 0) + n);
  for (const l of data.doneLog) { used.add(weekStartOf(l.date, firstWeekday(data))); if (!l.who) add(l.everyDay && !daily ? off : on, l.date, Number(l.minutes) || 0); }
  const days = Array.from({ length: 7 }, () => ({ usual: [], other: [] })); let counted = 0, dailyMinutes = 0;
  if (since) for (let date = [since, addDays(today, -7 * HOURS_WEEKS)].sort()[1]; date < today; date = addDays(date, 1)) {
    if (!used.has(weekStartOf(date, firstWeekday(data)))) continue;
    const odd = unusualDay(data, date); days[weekdayOf(date)][odd ? 'other' : 'usual'].push(on.get(date) || 0);
    if (!odd) { counted++; dailyMinutes += off.get(date) || 0; }
  }
  const byDay = days.map(d => { const list = d.usual.length ? d.usual : d.other; return list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0; });
  const weeks = []; for (let i = 0; since && i < HOURS_WEEKS && addDays(start, 6 - 7 * i) >= since; i++) {
    const from = addDays(start, -7 * i), dates = [0, 1, 2, 3, 4, 5, 6].map(d => addDays(from, d));
    weeks.push({ from, to: dates[6], minutes: dates.reduce((n, d) => n + (on.get(d) || 0), 0), trip: dates.some(d => isTripDay(data, d)), company: dates.some(d => rangeOn(data, d, 'company')) });
  }
  const readyOn = since && addDays(since, FIRST_MONTH);
  return { since, readyOn, ready: !!since && today >= readyOn && counted >= HOURS_MIN_DAYS && byDay.some(Boolean), byDay, week: byDay.reduce((a, b) => a + b, 0), otherDaily: counted ? dailyMinutes / counted * 7 : 0, weeks };
}
// The one suggestion Settings and the hours window both give: enough time to keep up, and never less than she finishes now (one-time tasks take time too), divided like the days she really gets things done once there is a month to go by.
function dayTimesIdea(data, today) {
  const need = weeklyNeed(data, today, wantsDaily(data)), hours = hoursDone(data, today);
  return { need, hours, times: suggestedTimes(data, need, ownTimes(data), hours.ready ? hours.byDay : null, Math.max(suggestedWeek(need), hours.ready ? Math.round(hours.week / 15) * 15 : 0)) };
}
// Whether a day from `from` on in a week plan still has half an hour or more of her own time open (only what is due gets planned).
function timeLeftOver(data, week, from) {
  if (!ownTimes(data)) return false;
  return [0, 1, 2, 3, 4, 5, 6].map(d => ({ d, date: addDays(week.weekStart, d) })).some(({ d, date }) => date >= from && !isTripDay(data, date)
    && dayLimit(data, date, week.nudge) - busyMinutesOn(data, date, false) - dailyLoad(data, date) - week.entries.filter(e => timeDay(week, e) === d && !e.skipped && entryTask(data, e) && !taskHelper(data, entryTask(data, e))).reduce((n, e) => n + entryMinutes(data, e), 0) >= 30);
}
// The minutes a date's Every day tasks take of her own time: 0 unless 'Count daily tasks toward this time' is on.
const countsDaily = data => !!ownTimes(data) && !!data.settings.dayTimes.daily;
function dailyLoad(data, date) { return countsDaily(data) ? everyDayTasks(data, date).filter(everyDayFilter(data, date)).filter(t => !taskHelper(data, t)).reduce((n, t) => n + taskMinutes(t), 0) : 0; }
// The week's minutes before Busy week / Light week.
function usualBudget(data, weekStart) { const own = ownTimes(data); return own ? own.reduce((a, b) => a + b, 0) : learnedBudget(data, weekStart); }
/* Minutes last week's plan still brings to each day of a new week: tasks set aside for a date in it, and undone ones that
   carry over to its first planned day (carryIntoWeek, landMoved). A missed 'Must get done' task is planned anew instead. */
function incomingLoad(data, weekStart, startDay) {
  const out = Array(7).fill(0), old = data.week; if (!old || old.weekStart >= weekStart) return out;
  for (const e of old.entries) {
    const task = entryTask(data, e); if (!task || e.done || taskHelper(data, task)) continue;
    if (ownDrop(e)) continue;   // left out of the new week (S185); a moved line left out, or ticked ahead, keeps its minutes there, so nothing else shifts (S244)
    if (e.moveTo) { const day = daysBetween(weekStart, e.moveTo); if (day <= 6 && (!moveSettled(data, e) || data.doneLog.some(l => l.id === e.doneBy))) out[Math.max(startDay, day)] += entryMinutes(data, e); continue; }
    const last = ((e.partId && task.parts.find(p => p.id === e.partId)) || task).lastDone;
    if (!e.skipped && !mustDo(task) && carriesOver(data, e) && !(last && last >= addDays(old.weekStart, e.day))) out[startDay] += entryMinutes(data, e);
  }
  return out;
}

/* Trips and company (S137, her rules 2026-12-27; before, nothing at all was planned on a trip day): Set days, Exact date,
   one-time and 'Must get done' tasks treat a trip day like any other day, for planning and for carrying over. Any other
   Roughly task stays off trips. Each repeating task has its own switches at the bottom of Edit task: 'Don’t schedule during trips'
   (task.noTrips, set only by hand; missing = the default, on for Roughly without Must get done, S146) and '… company' (task.noCompany) and '… on holidays' (task.noHolidays, S343): a Roughly turn on such a day goes on
   another day when there is time (a 'Must get done' one that week if there is a day), a Set days or Exact date one on the first free day after (makeUps, S214). Every day tasks: everyDayFilter. */
function offTrips(task) { return task.noTrips ?? (task.kind === 'turn' && isRepeating(task) && !mustDo(task)); }
function keptOff(data, task, date) {
  if (offTrips(task) && isTripDay(data, date)) return true;
  if (task.noHolidays && holidaysOn(data, date).length) return true;   // S343, the holidays that are on in Settings
  return !!task.noCompany && !!rangeOn(data, date, 'company');
}
// The three switches as one word, to see whether an edit changed them.
const keepOffKey = t => [offTrips(t), !!t.noCompany, !!t.noHolidays].join();
/* S214 (her pick 2026-12-29): a Set days or Exact date turn that a trip or company takes goes on the first free day after it,
   unless the task's next turn lands within a week of that day; then it waits for that one, so nothing doubles up.
   freeDayAfter: the first day after `date` the task may be on, not a day without tasks when one of the next days will do. */
const NEXT_IS_CLOSE = 7;
function freeDayAfter(data, task, date) {
  let open = addDays(date, 1);
  for (let i = 0; keptOff(data, task, open); i++) { if (i > 400) return null; open = addDays(open, 1); }
  for (let i = 0; i < 7; i++) { const d = addDays(open, i); if (dayWeight(data, d) > 0 && !keptOff(data, task, d)) return d; }
  return open;
}
// The turns that land from `from` to `to` that way: [{ date (the turn's own), on (where it goes) }], in order.
function makeUps(data, task, from, to) {
  if (!isRepeating(task) || !FIXED_KINDS.includes(task.kind) || task.paused || !(task.noHolidays || ((offTrips(task) || task.noCompany) && (data.events || []).length))) return [];
  let first = addDays(from, -7);
  for (let i = 0; i < 400 && keptOff(data, task, addDays(first, -1)); i++) first = addDays(first, -1);
  const lands = t => keptOff(data, task, t) ? freeDayAfter(data, task, t) : t, out = [];
  for (const date of fixedDates(task, first, to)) {
    if (!keptOff(data, task, date) || !inSeason(task, date)) continue;
    const on = freeDayAfter(data, task, date); if (!on || on < from || on > to || !inSeason(task, on)) continue;
    const close = addDays(on, NEXT_IS_CLOSE);
    if (!fixedDates(task, addDays(date, 1), close).some(t => { const at = inSeason(task, t) && lands(t); return at && at <= close; })) out.push({ date, on });
  }
  return out;
}
// Whether such a turn wasn't done yet, early or since. The turn itself is on a day the task stays off, so exactDateOpen can't say.
function makeUpOpen(data, task, piece, date) { return !(piece.lastDone && piece.lastDone >= date) && !turnDoneAhead(data, task, piece.id, date) && !(task.kind === 'interval' && doneEarly(data, task, piece.id, piece.lastDone, date)); }
/* Brings those turns on this week's plan up to date after a trip, company, or the task changed: a line left out for it moves to its new
   day with the tasks strictly linked to it, one whose day is free again goes back, one that waits for the next turn goes.
   Lines she moved herself, done ones and ones already waiting from a past day stay. */
function placeMakeUps(data, today, only = null) {
  const week = data.week; if (!week) return;
  const end = addDays(week.weekStart, 6), dayOf = date => daysBetween(week.weekStart, date), was = apartStamp(week); if (today > end) return;
  const free = e => e.afterAway && !e.done && !e.picked && !e.carried && !e.moveTo && (!e.skipped || e.away);
  const back = e => { for (const x of [e, ...linkedEntries(week, e.id)]) if (x.away && x.skipped) { x.skipped = false; delete x.away; touch(x); } };
  let changed = false;
  for (const task of data.tasks) {
    if ((only && task.id !== only) || !isRepeating(task) || !FIXED_KINDS.includes(task.kind)) continue;
    const mine = week.entries.filter(e => e.taskId === task.id), turns = makeUps(data, task, today, end); if (!turns.length && !mine.some(free)) continue;
    for (const piece of task.parts.length ? task.parts : [{ id: null, lastDone: task.lastDone }]) {
      const lines = mine.filter(e => (e.partId || null) === piece.id), want = turns.filter(t => makeUpOpen(data, task, piece, t.date) && !turnDoneAhead(data, task, piece.id, t.on));
      for (const e of lines.filter(free)) {
        if (want.some(t => t.date === e.forDate)) continue;
        const own = dayOf(e.forDate), off = keptOff(data, task, e.forDate);
        if (!off && e.forDate < today) continue;   // its own day is over: it keeps the later one
        changed = true;
        if (own < 0 || own > 6 || lines.some(x => x !== e && x.day === own && !x.skipped)) { takeOut(week, [e]); continue; }
        back(e); moveEntry(data, e.id, own, today); delete e.afterAway; delete e.late; delete e.forDate;
        if (off) { Object.assign(touch(e), { skipped: true, away: true }); skipLinked(data, e.id, { away: true }); }
      }
      for (const t of want) {
        const day = dayOf(t.on), on = e => addDays(week.weekStart, e.day);
        const line = lines.find(e => free(e) && e.forDate === t.date) || lines.find(e => e.away && e.skipped && !e.done && !e.forDate && on(e) === t.date);
        if (line) {
          if (line.day === day && !line.skipped) continue;
          changed = true; back(line); moveEntry(data, line.id, day, today); Object.assign(touch(line), { forDate: t.date, afterAway: true, late: true });
        } else if (!lines.some(e => makeUpTaken(week.weekStart, e, t))) { changed = true; week.entries.push(newEntry({ taskId: task.id, partId: piece.id, day, forDate: t.date, afterAway: true, late: true })); }
      }
    }
  }
  if (changed) settleApart(data, today, was);
}
// Whether a line stands for such a turn already: made for it, on its new day, or done or left out by hand (Not this week) on its own day.
function makeUpTaken(weekStart, e, t) { const on = addDays(weekStart, e.day); return e.forDate === t.date || e.forDate === t.on || (!e.moveTo && (on === t.on || (on === t.date && !e.away))); }
// A day the app may pick for a Roughly task: not a day off or a trip day, one of its weekdays, in its months.
function dayFits(data, task, date) { return dayWeight(data, date) > 0 && !keptOff(data, task, date) && allowedOn(task, weekdayOf(date)) && inSeason(task, date); }

/* 'Must get done' (S135, her yes 2026-12-27): a Roughly task that always gets a spot when it's due, even past the budget,
   on the lightest of its picked days (a day off only when no other is left). Other tasks make room.
   A missed one moves to today until it's done, also onto a day that isn't picked (her answer the same day). Turned on or
   changed, it shows in this week right away; Not this week still leaves it out. */
// What decides where a 'Must get done' task goes ('' for any other): when it changes, the task gets its spot this week.
function mustDoKey(t) { return mustDo(t) ? JSON.stringify([t.every, t.unit, t.days || [], t.months, taskLinks(t), keepOffKey(t), t.parts.map(p => p.id)]) : ''; }
function placeMustDo(d, task, today) { if (mustDo(task)) addTurns(d, task, today); }
// Adds the turns a task is missing on the days left of this week; lines already there stay as they are.
function addTurns(d, task, today) {
  if (task.paused) return;
  ensureWeek(d, today); putTurns(d, task, today);
}
function putTurns(d, task, today) {
  const week = d.week, on = new Set(week.entries.map(e => e.taskId)), was = apartStamp(week);
  const near = { ...d, tasks: d.tasks.filter(t => t.id === task.id || on.has(t.id) || (taskLinks(task).some(l => l.taskId === t.id) && FIXED_KINDS.includes(t.kind))) };
  const counts = d.tasks.find(t => t.id === afterOf(task)?.taskId); if (counts && !near.tasks.includes(counts)) near.tasks.push({ ...counts, paused: true });   // S338: there to be counted, not planned
  for (const e of fillWeek(near, week.weekStart, daysBetween(week.weekStart, today), week.budget, week.entries, week.nudge)) {
    if (e.taskId !== task.id) continue;
    if (e.linkedTo && !week.entries.some(x => x.id === e.linkedTo)) delete e.linkedTo;
    week.entries.push(e);
  }
  settleApart(d, today, was);
}

/* Whether an Exact date task goes on one of its dates: not on a trip day (unless it's set to), and not when it was already
   done early for that date (within half the time between two turns before it). One done late, for the date before, still comes back on time. */
function exactDateOpen(data, task, partId, lastDone, date) {
  if (keptOff(data, task, date) || !inSeason(task, date) || turnDoneAhead(data, task, partId, date)) return false;
  return !doneEarly(data, task, partId, lastDone, date);
}
function doneEarly(data, task, partId, lastDone, date) {
  if (!lastDone || lastDone > date || daysBetween(lastDone, date) >= shortestGap(task, date) / 2) return false;
  return !data.doneLog.some(l => l.taskId === task.id && (l.partId || null) === (partId || null) && l.date === lastDone && l.late);
}

// Ticked ahead of time from next week's preview (log.forDate, previewDone in js/week.js).
function turnDoneAhead(data, task, partId, date) { return data.doneLog.some(l => l.forDate === date && l.taskId === task.id && (l.partId || null) === (partId || null)); }
// When a task or step was last done, not counting turns done ahead for a date from `from` on.
function lastBeforeAhead(data, taskId, partId, last, from) {
  if (!last) return last;
  const logs = data.doneLog.filter(l => l.date === last && l.taskId === taskId && (l.partId || null) === (partId || null));
  if (!logs.length || logs.some(l => !(l.forDate >= from) || l.prevLastDone === undefined)) return last;   // done for itself that day too
  const before = logs.map(l => l.prevLastDone).sort((a, b) => (a || '') < (b || '') ? -1 : 1)[0];
  return before === last ? last : lastBeforeAhead(data, taskId, partId, before, from);
}
// Remembers which turn a line stands for before it leaves that day, so a re-plan neither loses nor repeats a turn.
function keepTurn(week, entry) { if (!entry.forDate) entry.forDate = addDays(week.weekStart, entry.day); }

// The done logs of a task's turns in the week from weekStart that were done ahead (not the tick of a moved line, which holds its turn itself).
function aheadLogs(data, weekStart, taskId, partId) {
  const end = addDays(weekStart, 6);
  return data.doneLog.filter(l => l.forDate >= weekStart && l.forDate <= end && l.taskId === taskId && (l.partId || null) === (partId || null) && !(data.week?.entries || []).some(e => e.doneBy === l.id && e.forDate === l.forDate));
}
// The days of that week whose turn was done ahead, or left out on Next week (S185).
function turnsAway(data, weekStart, taskId, partId) {
  const end = addDays(weekStart, 6), dropped = (data.week?.entries || []).filter(e => ownDrop(e) && e.moveTo >= weekStart && e.moveTo <= end && e.taskId === taskId && (e.partId || null) === (partId || null)).map(e => e.moveTo);
  return [...new Set([...aheadLogs(data, weekStart, taskId, partId).map(l => l.forDate), ...dropped].map(date => daysBetween(weekStart, date)))].sort((a, b) => a - b);
}
function onceAWeek(task) { return !FIXED_KINDS.includes(task.kind) && rhythmDays(task) >= 7; }
// Which of a new week's lines go because of those: a Roughly task gives up the nearest turn for each (all of them when it comes once a week).
function turnsGone(data, weekStart, startDay, lines) {
  const out = new Set(), groups = new Map();
  for (const x of lines) if (!x.oneTime && x.day >= 0) { const k = `${x.taskId}:${x.partId || ''}`; groups.set(k, [...(groups.get(k) || []), x]); }
  for (const mine of groups.values()) {
    const task = data.tasks.find(t => t.id === mine[0].taskId); if (!task) continue;
    for (const a of turnsAway(data, weekStart, task.id, mine[0].partId)) {
      if (FIXED_KINDS.includes(task.kind)) { mine.filter(x => x.day === a).forEach(x => out.add(x)); continue; }
      if (onceAWeek(task)) { mine.forEach(x => out.add(x)); continue; }
      const near = mine.filter(x => !out.has(x)).sort((x, y) => Math.abs(x.day - a) - Math.abs(y.day - a) || x.day - y.day)[0];
      if (near && (a >= startDay || Math.abs(near.day - a) <= rhythmDays(task) / 2)) out.add(near);
    }
  }
  return [...out];
}
// Takes lines out of a week; a line that followed one of them stands on its own.
function takeOut(week, gone) {
  if (!gone.length) return week;
  week.entries = week.entries.filter(e => !gone.includes(e));
  week.entries.forEach(e => { if (gone.some(g => g.id === e.linkedTo)) delete e.linkedTo; });
  return week;
}

/* Fills days startDay..6 of the week. whole: also the turns done ahead or left out, for the caller to take out (turnsGone). keep: entries that stay as they are (done ones, scheduled one-time
   tasks); their minutes come off the budget and their tasks are not planned twice.
   nudge: Busy week / Light week, already in budget; her own day times (ownTimes) need it too.
   byLink: a Set that gets the new lines placed by their link (placeLinked). */
function fillWeek(data, weekStart, startDay, budget, keep = [], nudge = null, byLink = null, whole = false) {
  const kept = new Map(); for (const e of keep) {
    // Moved here from an earlier week and still waiting for a later one: a task with set turns keeps its other turns meanwhile.
    if (e.moveTo && e.forDate > addDays(weekStart, 6)) continue;   // a turn of the week after, moved from Next week: this week's own stays (S142)
    if (e.moveTo && (!e.forDate || e.forDate < weekStart) && manyTurns(data.tasks.find(t => t.id === e.taskId) || {})) continue;
    if (e.done && afterOf(data.tasks.find(t => t.id === e.taskId))) continue;   // S338: its count was reached again since
    const k = `${e.taskId}:${e.partId}`; kept.set(k, [...(kept.get(k) || []), e]); }
  const keptOf = c => kept.get(`${c.task.id}:${c.partId}`) || [];
  // The days a flexible task that comes every few days is already on: done, picked by hand, left out, or moved to another week (both the day it left and the new one).
  const keptTurns = c => keep.filter(e => e.taskId === c.task.id && (e.partId || null) === (c.partId || null)).flatMap(e => {
    if (e.moveTo) return [e.forDate, e.moveTo].filter(Boolean).map(d => ({ day: daysBetween(weekStart, d) }));
    return { day: e.done && e.doneDate ? daysBetween(weekStart, e.doneDate) : e.day };
  });
  // S214: turns a trip or company took that land in this week.
  const addMakeUps = c => makeUps(data, c.task, dateAt(startDay), dateAt(6)).forEach(t => {
    if (!makeUpOpen(data, c.task, { id: c.partId, lastDone: c.lastDone }, t.date) || keptOf(c).some(e => makeUpTaken(weekStart, e, t))) return;
    const day = daysBetween(weekStart, t.on); chosen.push({ c, day, forDate: t.date }); left -= c.minutes; load[day] += c.minutes; fixedLoad[day] += c.minutes;
  });
  // A task that can come more than once a week (manyTurns) gives up only the turns that are done, skipped or still
  // waiting; any other task with a line that stays is not planned again this week.
  // Whether one of its turns is already taken: its own line, or a line moved off that date. (A line without forDate on
  // another day was done early or moved by an older version: it stands for the week's turn when there is only one.)
  const turnTaken = (c, date, turns) => keptOf(c).some(e => { const on = addDays(weekStart, e.day); return e.forDate === date || e.also?.includes(date) || (on === date && !(e.moveTo && e.forDate) && (!e.forDate || !e.done)) || (!e.forDate && turns.length === 1 && !turns.includes(on)); });
  const dateAt = day => addDays(weekStart, day);
  // Someone else's task takes none of her time (her go 2026-12-23): it is planned when due and spread on its own.
  const minutesOf = entry => taskHelper(data, entryTask(data, entry)) ? 0 : entryMinutes(data, entry);
  // O17: each day's share of the budget follows its kind (a busy day half, a light day one and a half, none when off).
  const w = [0, 1, 2, 3, 4, 5, 6].map(d => dayWeight(data, addDays(weekStart, d)));
  const offDay = d => w[d] === 0;
  // How full a day is for its kind: the planner puts the next task on the day with the lowest score.
  const score = d => w[d] ? load[d] / w[d] : Infinity;
  const own = ownTimes(data);
  let left = own ? Infinity : budget * w.slice(startDay).reduce((a, b) => a + b, 0) / 7 - keep.filter(e => !e.skipped && e.day >= startDay && !doneBefore({ weekStart }, e)).reduce((n, e) => n + minutesOf(e), 0);
  // A one-time task with a date on one of the days being planned.
  const planned = new Set(keep.map(e => e.taskId));
  const dueThisWeek = t => !t.paused && !!t.dueDate && !taskLastDone(t) && !planned.has(t.id) && !isRepeating(t) && t.dueDate >= dateAt(startDay) && t.dueDate <= dateAt(6);
  const load = Array(7).fill(0);
  keep.forEach(e => { if (!e.skipped) load[timeDay({ weekStart }, e)] += minutesOf(e); });
  // O11: a busy day counts as already that full, so fewer tasks are spread onto it (All day: none while another day is free).
  for (let d = startDay; d < 7; d++) { const b = busyMinutesOn(data, addDays(weekStart, d), false, nudge); load[d] += b === Infinity ? 1e9 : b; }
  // O25: an outdoor task stays off days with rain or strong wind while another day of the plan is fine (js/weather.js).
  const dry = new Map(), dryLeft = task => { if (!dry.has(task.id)) dry.set(task.id, [0, 1, 2, 3, 4, 5, 6].some(d => d >= startDay && dayFits(data, task, dateAt(d)) && !outdoorOff(data, task, dateAt(d)))); return dry.get(task.id); };
  const fits = (task, day) => dayFits(data, task, dateAt(day)) && !(outdoorOff(data, task, dateAt(day)) && dryLeft(task));
  // S194: nothing that can wait goes on a day an appointment has filled (unless that is every day of the week).
  const filled = [0, 1, 2, 3, 4, 5, 6].map(d => filledByAppointment(data, dateAt(d), nudge)), allFilled = filled.every(Boolean);
  // S357: with no time wanted for tasks, a day takes nothing that can wait, also when the whole week is like that; with some, no more than that.
  const wanted = [0, 1, 2, 3, 4, 5, 6].map(d => awayLeft(data, dateAt(d)));
  const mayUse = (c, d) => wanted[d] !== Infinity && c.minutes && !mustDo(c.task) && (!wanted[d] || (!own && c.minutes > dayRoom(data, dateAt(d), nudge) - load[d])) ? false : !filled[d] || allFilled || !c.minutes || mustDo(c.task) || rhythmDays(c.task) < 7;
  // The days from `from` on for a task; a 'Must get done' one takes a day off when nothing else is left.
  const daysFor = (task, from) => {
    const ahead = [0, 1, 2, 3, 4, 5, 6].filter(d => d >= from), open = ahead.filter(d => fits(task, d));
    return open.length || !mustDo(task) ? open : ahead.filter(d => !keptOff(data, task, dateAt(d)) && allowedOn(task, weekdayOf(dateAt(d))) && inSeason(task, dateAt(d)));
  };
  // O24: the minutes a day can still take (Infinity without her own day times). What goes on a day anyway is counted first.
  const limit = [0, 1, 2, 3, 4, 5, 6].map(d => dayLimit(data, dateAt(d), nudge)), picked = Array(7).fill(0);
  const room = d => limit[d] - load[d];
  // Her daily tasks, when she counts them; a day they fill completely takes nothing else.
  const dailies = [0, 1, 2, 3, 4, 5, 6].map(d => dailyLoad(data, dateAt(d)));
  if (own) {
    dailies.forEach((m, d) => { load[d] += m; });
    incomingLoad(data, weekStart, startDay).forEach((m, d) => { load[d] += m; });
    for (const t of data.tasks) if (dueThisWeek(t)) load[daysBetween(weekStart, t.dueDate)] += taskHelper(data, t) ? 0 : taskMinutes(t);
    // One done ahead keeps its room, so the others stay on their days (S152).
    for (const t of data.tasks) if (!isRepeating(t) && !taskHelper(data, t)) { const l = data.doneLog.find(x => x.taskId === t.id && x.forDate >= dateAt(startDay) && x.forDate <= dateAt(6)); if (l) load[daysBetween(weekStart, l.forDate)] += taskMinutes(t); }
  }
  // Whether a task may go on a day: there is room, or it is longer than any of its days can ever take
  // beside their set-day tasks, and this is the best of them with nothing else picked for it yet (so it isn't left out forever).
  const fixedLoad = [...dailies], usually = d => limit[d] - fixedLoad[d];
  const longest = task => Math.max(...[0, 1, 2, 3, 4, 5, 6].filter(d => fits(task, d)).map(usually));
  const hasRoom = (c, d) => !own || !c.minutes || c.minutes <= room(d) || (c.minutes > longest(c.task) && usually(d) === longest(c.task) && !picked[d] && dailies[d] < limit[d] && busyMinutesOn(data, dateAt(d), false, nudge) < limit[d]);
  // The days with room; for a 'Must get done' task all its days when none has any.
  // S217: a task that waited a week already goes a bit past the week's usual time when it must; one longer than all of it goes once.
  // The times she set for her days are hers: nothing goes past those for this, This Week tells her what didn't fit instead (leftOver).
  const total = left, extra = own ? 0 : Math.max(0, budget * w.slice(startDay).reduce((a, b) => a + b, 0) / 7) * PAST_TIME; let long = false;
  const fitsWeek = (c, minutes) => mustDo(c.task) || !minutes || minutes <= left || (c.waited && (minutes <= left + extra || (minutes > total + extra && !long && (long = true))));
  const roomy = (c, days) => { const free = days.filter(d => hasRoom(c, d)); return free.length || !mustDo(c.task) ? free : days; };
  const take = (c, day) => { load[day] += c.minutes; if (c.minutes) picked[day]++; };
  // S328: the first day a flexible task may come again (its full time after the last one), and the days close to it, so a weekly one that is due later in the week doesn't slip further than it has to (with her own day times only days with room come here, so the first of them).
  const soonDay = c => { const d = c.task.kind === 'turn' ? soonestTurn(c.task, c.lastDone) : null; return d ? Math.max(startDay, daysBetween(weekStart, d)) : startDay; };
  const daysSoon = c => { const soon = daysFor(c.task, soonDay(c)); return soon.length || !mustDo(c.task) || soonDay(c) > 6 ? soon : daysFor(c.task, startDay); };
  const closeTo = (c, days) => { if (!c.lastDone || rhythmDays(c.task) >= 14 || soonestTurn(c.task, c.lastDone) < dateAt(startDay)) return days; const near = days.filter(d => d <= soonDay(c) + (own ? 0 : 2)); return near.length ? near : days; };
  /* Turns of this week already done ahead: ticked under Coming up, or moved to the week before and done there (S142, S152).
     They are still given their day like any other, then left out at the very end (undoneTurns), so ticking one never makes
     another task jump to that day, and a task linked to it keeps its day. */
  const aheadOf = c => aheadLogs(data, weekStart, c.task.id, c.partId), aheadDays = c => turnsAway(data, weekStart, c.task.id, c.partId);
  const doneAhead = c => onceAWeek(c.task) && aheadDays(c).length > 0 && !aheadDays(c).some(d => d >= startDay);
  // How due a task was before its turn was done ahead, so its place among the others stays the same.
  const asBefore = c => {
    const last = lastBeforeAhead(data, c.task.id, c.partId, c.lastDone, dateAt(startDay));
    return last === c.lastDone ? c : { ...c, lastDone: last, rank: rankOn(c.task, last, dateAt(6)) };
  };
  const chosen = [], linked = [];
  const candidates = planCandidates(data, weekStart, startDay).filter(c => !doneAhead(c)).map(asBefore).filter(c => !keptOf(c).length || (manyTurns(c.task) && (!linkLeader(data, c.task) || eachTurn(data, c.task))))
    .map((c, i) => { const helper = !!taskHelper(data, c.task); return { ...c, i, helper, own: c.minutes, minutes: helper ? 0 : c.minutes, waited: hasWaited(data, c, weekStart), rank: c.lastDone ? c.rank : 1 + 7 * waitedWeeks(data, `${c.task.id}:${c.partId || ''}`, weekStart) / rhythmDays(c.task) }; })
    // 'Must get done' tasks first, so the others make room, then the ones that waited a week already (S217), and last the ones that can wait (S218). Then most due first; on a tie the more frequent task goes first (it matters sooner), then library order.
    // With her own day times, tasks that keep their day go before all of them, so the rest fit around them.
    .sort((a, b) => (own ? FIXED_KINDS.includes(b.task.kind) - FIXED_KINDS.includes(a.task.kind) : 0) || mustDo(b.task) - mustDo(a.task) || b.waited - a.waited || (canWait(a.task) && !a.waited) - (canWait(b.task) && !b.waited) || b.rank - a.rank || rhythmDays(a.task) - rhythmDays(b.task) || a.i - b.i);
  /* Plan together (her ask 2026-12-27: 'schedule all upstairs tasks together, where possible'). Tasks sharing a tag with that
     switch on go on one day: the day most of them can be on, counting ones already on a day (set days, dates, kept lines),
     then the lightest. Busy days only when no other day works. Those that can't be there gather on a next day the same
     way, and one left alone is spread like any other task. It never changes which tasks are due. */
  const fixedMates = [...keep.filter(e => !e.skipped && !e.done && e.day >= startDay).map(e => ({ task: entryTask(data, e), partId: e.partId, day: e.day })),
    ...data.tasks.filter(t => !t.paused && t.dueDate && !isRepeating(t) && !taskLastDone(t) && !keep.some(e => e.taskId === t.id)).map(t => ({ task: t, day: daysBetween(weekStart, t.dueDate) })),
    ...data.doneLog.filter(l => l.forDate >= dateAt(startDay) && l.forDate <= dateAt(6)).map(l => ({ task: data.tasks.find(t => t.id === l.taskId && !isRepeating(t)), partId: l.partId, day: daysBetween(weekStart, l.forDate) }))].filter(m => m.task);
  const bunchKeys = new Map(), bunchOf = (task, partId = null) => { const id = `${task.id}|${partId || ''}`; if (!bunchKeys.has(id)) bunchKeys.set(id, togetherKey(data, task, partId)); return bunchKeys.get(id); };   // a step can go with its own tag (S297)
  const matesOn = (key, day) => !key ? 0 : fixedMates.filter(m => m.day === day && bunchOf(m.task, m.partId) === key).length + chosen.filter(x => x.day === day && bunchOf(x.c.task, x.c.partId) === key).length;
  const calm = d => dayKindOn(data, dateAt(d)) !== 'busy' && !busyMinutesOn(data, dateAt(d));
  /* Plan together with her own day times: before anything else is placed, each bunch picks the day where most of it has room
     (calm days first), and other tasks leave that room free while another day will do. What doesn't fit there gathers on a
     next day the same way. Nothing gets in ahead of a more due task: when that has nowhere else to go, it takes the room. */
  const homes = new Map(), restOf = new Map();
  const findHome = key => {
    const list = restOf.get(key) || []; let best = null;
    for (let d = startDay; d < 7; d++) {
      let use = 0, n = matesOn(key, d); for (const c of list) if (d >= soonDay(c) && fits(c.task, d) && use + c.minutes <= room(d)) { use += c.minutes; n++; }
      if (!use || n < 2) continue;
      const o = { d, use, calm: calm(d), n };
      if (!best || o.calm - best.calm > 0 || (o.calm === best.calm && (n > best.n || (n === best.n && score(d) < score(best.d))))) best = o;
    }
    if (best) homes.set(key, best); else homes.delete(key);
  };
  const setHomes = () => {
    for (const c of candidates) { const key = bunchOf(c.task, c.partId); if (key && c.minutes && !FIXED_KINDS.includes(c.task.kind) && !linkLeader(data, c.task) && c.rank >= RANK_FLOOR && soonDay(c) <= 6 && rhythmDays(c.task) >= 7 && !(mustDo(c.task) && c.lastDone >= weekStart)) restOf.set(key, [...(restOf.get(key) || []), c]); }
    [...restOf.keys()].forEach(findHome);
  };
  const heldFor = (d, key) => [...homes].reduce((n, [k, h]) => n + (k !== key && h.d === d ? h.use : 0), 0);
  // The day for a task among those with room: with its bunch, else the emptiest one that leaves other bunches their room.
  const emptiest = (c, free) => {
    const key = bunchOf(c.task, c.partId), home = homes.get(key), least = list => closeTo(c, list).reduce((a, b) => score(b) < score(a) ? b : a);
    if (home && free.includes(home.d)) return home.d;
    const mates = free.filter(d => calm(d) && matesOn(key, d) > 0); if (mates.length) return least(mates);
    const open = free.filter(d => c.minutes <= room(d) - heldFor(d, key)); return least(open.length ? open : free);
  };
  // Once a task has its day (or found none), the homes are looked at again for what is left of each bunch.
  const settle = c => { const key = bunchOf(c.task, c.partId); if (restOf.has(key)) restOf.set(key, restOf.get(key).filter(x => x !== c)); [...restOf.keys()].forEach(findHome); };
  let homesSet = false;
  for (const c of candidates) {
    const must = mustDo(c.task);
    if (must && rhythmDays(c.task) >= 7 && c.lastDone && c.lastDone >= weekStart) continue;   // this week's is done
    // O9: linked tasks are placed once their main task's days are known (below).
    if (linkLeader(data, c.task)) { linked.push(c); continue; }
    if (FIXED_KINDS.includes(c.task.kind)) addMakeUps(c);
    if (c.task.kind === 'pinned') {
      // Schedule days (D14): on each picked day still ahead, every week, even past the budget (trips: keptOff).
      const turns = pinnedDays(c.task).map(wd => dateAt(offsetOfWeekday(weekStart, wd)));
      for (const date of turns) {
        const day = daysBetween(weekStart, date);
        if (day < startDay || keptOff(data, c.task, date) || !inSeason(c.task, date) || turnTaken(c, date, turns)) continue;
        chosen.push({ c, day }); left -= c.minutes; load[day] += c.minutes; fixedLoad[day] += c.minutes;
      }
      continue;
    }
    if (c.task.kind === 'interval') {
      // Schedule intervals (D14): on the exact date, never moved, even past the budget (her answer 2026-12-19).
      // One done early (within half its rhythm before the date) is left out; nothing on a trip day.
      const turns = intervalDates(c.task, weekStart, dateAt(6));
      for (const date of turns.filter(d => d >= dateAt(startDay))) {
        if ((!exactDateOpen(data, c.task, c.partId, c.lastDone, date) && !(turnDoneAhead(data, c.task, c.partId, date) && !keptOff(data, c.task, date) && inSeason(c.task, date))) || turnTaken(c, date, turns)) continue;
        const day = daysBetween(weekStart, date);
        chosen.push({ c, day }); left -= c.minutes; load[day] += c.minutes; fixedLoad[day] += c.minutes;
      }
      continue;
    }
    if (c.rank < RANK_FLOOR) continue;
    const r = rhythmDays(c.task);
    // A rhythm shorter than a week (every 2 days...) can come up more than once: the next turn follows from the last one, and none comes close to one that stays.
    if (r < 7) {
      const stays = keptTurns(c), open = daysFor(c.task, startDay).filter(d => mayUse(c, d)), picks = open.length && taskDays(c.task).length < 7;
      const clear = d => !stays.some(f => f.day === d || Math.abs(d - f.day) < (picks ? r / 2 : r));
      if (own && c.minutes && !homesSet) { homesSet = true; setHomes(); }   // fixed tasks have their days by now
      for (let at = soonDay(c), first = true; at <= 6;) {
        // The first day from then on; with picked weekdays the nearest one.
        const free = roomy(c, open.filter(d => clear(d) && (d >= at || (picks && !first && at - d < r / 2)))); if (!free.length || !fitsWeek(c, c.minutes)) break;
        const day = free.reduce((a, b) => Math.abs(b - at) < Math.abs(a - at) || (Math.abs(b - at) === Math.abs(a - at) && b > a) ? b : a);
        chosen.push({ c, day, placed: own, past: !must && (own ? c.minutes > room(day) : c.waited && c.minutes > left) }); stays.push({ day }); if (own) take(c, day); else left -= c.minutes;
        at = day + r; first = false;
      }
      if (own && c.minutes) settle(c);
      continue;
    }
    // A longer one comes once: not before its full time is up, else next week.
    if (keptOf(c).length || soonDay(c) > 6 || !fitsWeek(c, c.minutes)) continue;   // no minutes (0, or someone else's): always fits
    const open = daysSoon(c).filter(d => mayUse(c, d)); if (!open.length) continue;
    if (own && c.minutes) {
      if (!homesSet) { homesSet = true; setHomes(); }
      // It goes straight on the emptiest day with room for its time; one that fits nowhere waits.
      const free = roomy(c, open); if (free.length) { const day = emptiest(c, free); chosen.push({ c, day, placed: true, past: !must && c.minutes > room(day) }); take(c, day); }
      settle(c);
      continue;
    }
    chosen.push({ c, day: null, past: c.waited && !must && c.minutes > left }); left -= c.minutes;
  }
  // Spread the rest so the lighter days fill first: biggest first, each on the lightest day (earliest on a tie).
  const floating = chosen.filter(x => x.day === null).sort((a, b) => mustDo(b.c.task) - mustDo(a.c.task) || b.c.minutes - a.c.minutes), helperLoad = Array(7).fill(0), freeOn = Array(7).fill(0);
  chosen.filter(x => x.day !== null && !x.placed && !FIXED_KINDS.includes(x.c.task.kind)).forEach(x => { load[x.day] += x.c.minutes; });
  const bunches = new Map(); for (const x of floating) { const k = bunchOf(x.c.task, x.c.partId); if (k) bunches.set(k, [...(bunches.get(k) || []), x]); }
  const size = list => list.reduce((n, x) => n + x.c.own, 0);
  for (const [key, list] of [...bunches].sort((a, b) => size(b[1]) - size(a[1]))) {
    let rest = list;
    while (rest.length) {
      const options = [0, 1, 2, 3, 4, 5, 6].filter(d => d >= startDay).map(d => ({ d, go: rest.filter(x => d >= soonDay(x.c) && fits(x.c.task, d) && mayUse(x.c, d)) })).filter(o => o.go.length)
        .map(o => ({ ...o, n: o.go.length + matesOn(key, o.d) })).filter(o => o.n > 1).sort((a, b) => b.n - a.n || score(a.d) - score(b.d) || a.d - b.d);
      const best = options.find(o => calm(o.d)) || options[0]; if (!best) break;
      for (const x of best.go) { x.day = best.d; load[best.d] += x.c.minutes; if (x.c.helper) helperLoad[best.d] += x.c.own; else if (!x.c.minutes) freeOn[best.d]++; }
      rest = rest.filter(x => !best.go.includes(x));
    }
  }
  for (const x of floating) {
    if (x.day !== null) continue;
    let best = -1; // 0-minute tasks never fill a day, so they take turns on the days instead of all landing on the lightest one.
    const full = d => x.c.helper ? helperLoad[d] : x.c.minutes ? score(d) : (load[d] >= 1e9 ? 1e9 : 0) + freeOn[d];
    if (mustDo(x.c.task)) best = closeTo(x.c, daysSoon(x.c)).reduce((a, d) => a < 0 || full(d) < full(a) ? d : a, -1);
    else
    for (const d of closeTo(x.c, daysSoon(x.c).filter(d => mayUse(x.c, d)))) if (best < 0 || full(d) < full(best)) best = d;
    if (best < 0) { x.day = -1; continue; }
    x.day = best; load[best] += x.c.minutes; if (x.c.helper) helperLoad[best] += x.c.own; else if (!x.c.minutes) freeOn[best]++;
  }
  // O9 linked tasks, placed once the main tasks' days are known. A strict link (Roughly off: mop the same day as
  // sweep, fold 1 day after wash, feed starter 1 day before bread) only goes on the plan with its main task and
  // waits otherwise; a day that falls outside this week comes from a set-day or exact-date main task in the week
  // next door (her ask: starter on the last day of the week before Monday's bread). A loose link (Roughly on: towels
  // with laundry) keeps its own rhythm and goes on the linked day when both are this week, a couple of days early.
  const leaderDays = link => [...new Set([...chosen.filter(x => linkFollows(data, link, { taskId: x.c.task.id, partId: x.c.partId }) && x.day >= 0).map(x => x.day),
    ...keep.filter(e => linkFollows(data, link, e) && !e.skipped && e.day >= 0).map(e => e.day)])].sort((a, b) => a - b);
  const placeable = (day, task) => day >= startDay && day <= 6 && !keptOff(data, task, dateAt(day)) && inSeason(task, dateAt(day));
  // S136: when the linked day isn't one of the task's picked days, the nearest picked one on the same side of its main task
  // (later on a tie; after it for a same-day link); the linked day itself when this week has none.
  const pickedDay = (t, shift, task) => {
    if (allowedOn(task, weekdayOf(dateAt(t.day)))) return t;
    const side = d => t.lead === null || (shift < 0 ? d < t.lead : d > t.lead);
    const near = [0, 1, 2, 3, 4, 5, 6].filter(d => placeable(d, task) && fits(task, d) && side(d)).sort((a, b) => Math.abs(a - t.day) - Math.abs(b - t.day) || b - a);
    return near.length ? { ...t, day: near[0] } : t;
  };
  // The days a strict link asks for: its main task's days shifted.
  const linkTargets = (task, link) => {
    const shift = linkShift(link), leader = data.tasks.find(t => t.id === link.taskId), targets = leaderDays(link).map(d => ({ day: d + shift, lead: d })).filter(t => placeable(t.day, task));
    if ((targets.length && !eachTurn(data, task)) || !shift || !leader || leader.paused) return targets;
    // Next door: a fixed main task in the week before (after-links) or after (before-links).
    const from = addDays(weekStart, shift < 0 ? 7 : -7);
    return [...targets, ...fixedDates(leader, from, addDays(from, 6)).map(date => ({ day: daysBetween(weekStart, addDays(date, shift)), lead: null })).filter(t => placeable(t.day, task))];
  };
  // The days on the right side of a Roughly link's main task, with how far they are from the linked day.
  const linkSides = (task, link, leader, shift) => {
    const sides = [];
    for (const t of targetsAll(leaderDays(link), shift, leader, weekStart)) for (let d = 0; d <= 6; d++) {
      if (placeable(d, task) && dayWeight(data, dateAt(d)) > 0 && linkSide(link, d, t.day - shift)) sides.push({ d, gap: Math.abs(d - t.day), lead: t.lead });
    }
    return sides;
  };
  // A link with the days that keep it this week (none: its main task isn't around).
  const linkSpots = (task, link) => {
    const shift = linkShift(link), leader = data.tasks.find(t => t.id === link.taskId), all = link.roughly ? linkSides(task, link, leader, shift).filter(x => x.gap <= 2).map(x => x.d) : linkTargets(task, link).map(t => t.day);
    const ticked = all.filter(d => fits(task, d)); return { link, shift, leader, days: leader.paused ? [] : [...new Set(ticked.length ? ticked : all)] };
  };
  // A main task that is itself linked goes first, so a chain (wash, fold, put away) keeps its days.
  const waiting = [...linked], order = [];
  while (waiting.length) { const at = waiting.findIndex(c => !waiting.some(o => activeLinks(data, c.task).some(l => l.taskId === o.task.id))); order.push(...waiting.splice(Math.max(0, at), 1)); }
  for (const c of order) {
    const key = bunchOf(c.task, c.partId), r = rhythmDays(c.task), links = activeLinks(data, c.task).map(link => linkSpots(c.task, link)), { link, shift, leader, days } = links.find(l => l.days.length) || links.find(l => !l.link.roughly) || links[0];
    /* Several links (S191): a day that fits them all, else one that fits the first made and as many of the next as it can. One
       whose main task isn't around this week has no say; when none is, a strict link waits as it does alone. */
    let fitting = null;
    if (links.length > 1 && days.length) { fitting = days; for (const l of links) if (l.link !== link && l.days.length) { const both = fitting.filter(d => l.days.includes(d)); if (both.length) fitting = both; } }
    const inFit = d => !fitting || fitting.includes(d);
    const targets = !link.roughly ? linkTargets(c.task, link).filter(t => inFit(t.day)) : [];
    if (fitting) targets.sort((a, b) => allowedOn(c.task, weekdayOf(dateAt(b.day))) - allowedOn(c.task, weekdayOf(dateAt(a.day))));
    if (!link.roughly && targets.length && eachTurn(data, c.task)) {
      // S250: with every turn of its main task, or with those its own How often asks for when the main task comes more often than that.
      const all = r <= turnGap(leader), mine = keptOf(c), days = mine.map(e => e.day); if (c.lastDone) days.push(daysBetween(weekStart, c.lastDone));
      for (const target of [...targets].sort((a, b) => a.day - b.day)) {
        const t = pickedDay(target, shift, c.task);
        if (days.includes(t.day) && (t.day > startDay || mine.some(e => e.day === t.day)) || mine.some(e => e.forDate === dateAt(t.day) || e.also?.includes(dateAt(t.day)))) continue;
        if (!all && days.some(d => Math.abs(t.day - d) < RANK_FLOOR * r)) continue;
        chosen.push({ c, day: t.day, after: t.lead === null ? null : { link, day: t.lead } }); days.push(t.day); left -= c.minutes; load[t.day] += c.minutes;
      }
      continue;
    }
    if (keptOf(c).length) continue;   // no linked day left: the line it has is enough
    if (!link.roughly) {
      if (c.rank < RANK_FLOOR || (!targets.length && !mustDo(c.task))) continue;
      // A 'Must get done' one whose main task isn't on this week gets a day of its own (below).
      if (targets.length) { const t = pickedDay(targets[0], shift, c.task); chosen.push({ c, day: t.day, after: t.lead === null ? null : { link, day: t.lead } }); left -= c.minutes; load[t.day] += c.minutes; continue; }
    }
    // Roughly (her wording 2026-12-19): within a day or two of the linked day, on the lightest of those days, never on
    // the wrong side of the main task (a 'before' task comes before it, an 'after' task after it; with 0 days the main
    // task's own day counts too, S138, her note 2026-12-27).
    if (c.rank >= Math.min(RANK_FLOOR, 1 - 2 / r)) {
      // Days on the right side of the main task, nearest things first: within two days of the linked day and with room; the
      // nearest of the same days when they are full (S164: folding goes with the wash, a full day or not); any other day it is allowed on;
      // and last, like a strict link (S136), a day that isn't ticked. A day off is never used.
      const sides = linkSides(c.task, link, leader, shift).filter(x => inFit(x.d));
      const close = sides.filter(x => x.gap <= 2), onDay = close.filter(x => fits(c.task, x.d)), soon = onDay.filter(x => x.d >= soonDay(c)), ticked = soon.length ? soon : onDay, free = ticked.filter(x => mustDo(c.task) || hasRoom(c, x.d)), nearest = list => { const g = Math.min(...list.map(x => x.gap)); return list.filter(x => x.gap === g); };
      const mainHere = sides.filter(x => x.lead !== null), away = mainHere.filter(x => fits(c.task, x.d));
      const near = free.length ? free : nearest(ticked.length ? ticked : away.length ? away : mainHere.filter(x => x.gap <= 2));
      if (near.length) {
        const best = near.sort((a, b) => (matesOn(key, b.d) > 0) - (matesOn(key, a.d) > 0) || score(a.d) - score(b.d) || a.gap - b.gap || a.d - b.d)[0];
        chosen.push({ c, day: best.d, after: best.lead === null ? null : { link, day: best.lead, soft: true } }); left -= c.minutes; load[best.d] += c.minutes; continue;
      }
    }
    if (c.rank < RANK_FLOOR || soonDay(c) > 6 || !fitsWeek(c, c.minutes)) continue;
    const withMates = d => calm(d) && matesOn(key, d) > 0;
    const best = roomy(c, daysSoon(c).filter(d => mayUse(c, d))).reduce((a, d) => a < 0 || withMates(d) > withMates(a) || (withMates(d) === withMates(a) && score(d) < score(a)) ? d : a, -1);
    if (best < 0) continue;
    chosen.push({ c, day: best, past: !mustDo(c.task) && !!c.minutes && c.minutes > (own ? room(best) : left) }); left -= c.minutes; load[best] += c.minutes;
  }
  // Quick add one-time tasks with a date in this week go on that day (her ask 2026-12-19).
  for (const t of data.tasks) {
    if (!dueThisWeek(t)) continue;
    const day = daysBetween(weekStart, t.dueDate);
    chosen.push({ c: { task: t, partId: null, minutes: turnMinutes(t) }, day, oneTime: true });
  }
  // Tasks planned together also sit together on the day's card.
  const inOrder = [];
  const away = whole ? new Set() : new Set(turnsGone(data, weekStart, startDay, chosen.map(x => ({ taskId: x.c.task.id, partId: x.c.partId, day: x.day, oneTime: x.oneTime, x }))).map(o => o.x));
  for (const x of chosen.filter(x => !away.has(x))) {
    const k = bunchOf(x.c.task, x.c.partId), at = k ? inOrder.map(o => o.day === x.day && bunchOf(o.c.task, o.c.partId) === k).lastIndexOf(true) : -1;
    if (at >= 0) inOrder.splice(at + 1, 0, x); else inOrder.push(x);
  }
  const made = inOrder.filter(x => x.day !== -1).map(x => ({ x, e: newEntry({ taskId: x.c.task.id, partId: x.c.partId, day: x.day, oneTime: !!x.oneTime, ...(x.forDate ? { forDate: x.forDate, afterAway: true, late: true } : {}), ...(x.past ? { past: true } : {}) }) }));
  // A linked task sits just after its main task in the list (so it shows right below it on the day card); a
  // 'needs' one remembers which entry it follows, so moving or skipping that entry carries it along.
  const isLinked = m => m.x.after !== undefined;
  const out = made.filter(m => !isLinked(m)).map(m => m.e);
  for (const { x, e } of made.filter(isLinked)) {
    byLink?.add(e);
    const link = x.after?.link, lead = link && [...out, ...keep].find(o => linkFollows(data, link, o) && o.day === x.after.day && !o.skipped);
    if (lead && !x.after.soft) e.linkedTo = lead.id;
    // A Roughly 'before' task goes above its main task, so on the same day it still comes first (S138).
    const first = lead && x.after.soft && link.before ? out.findIndex(o => linkFollows(data, link, o) && o.day === lead.day) : -1;
    if (first >= 0) { out.splice(first, 0, e); continue; }
    const at = lead ? out.lastIndexOf(out.filter(o => linkFollows(data, link, o) && o.day === lead.day).pop()) : -1;
    if (at >= 0) { let i = at + 1; while (out[i]?.linkedTo === lead.id || (out[i] && out[i].day === lead.day && linksTo(data, out[i], lead.taskId))) i++; out.splice(i, 0, e); } else out.push(e);
  }
  return out;
}
// Whether a task linked to an exact day comes with its main task more than once a week (S250, her yes 2026-12-30): its own How often is
// under a week. One she set to weekly or less stays at that, however often its main task comes.
function eachTurn(data, task) { const l = activeLinks(data, task); return l.length > 0 && !l.every(x => x.roughly) && rhythmDays(task) < 7; }
// The days between two turns of a main task, on average.
function turnGap(task) { return task.kind === 'pinned' ? 7 / pinnedDays(task).length : rhythmDays(task); }
// How far from its main task's day a link puts a task: -1 is the day before.
function linkShift(link) { return (link.before ? -1 : 1) * Math.max(0, link.days || 0); }
// Whether a line on `day` keeps a link whose main task is on `leadDays`.
function linkMet(link, day, leadDays) { return leadDays.some(l => link.roughly ? linkSide(link, day, l) && Math.abs(day - l - linkShift(link)) <= 2 : day === l + linkShift(link)); }
/* A link that this week's plan couldn't keep next to the task's other ones (S191): both tasks are on the week, but no line of
   the task is where this link wants it. Only for a task that follows several. */
function linkMissed(data, task, link) {
  if (!data.week || task.paused || activeLinks(data, task).length < 2 || (linkMain(data, task, link)?.paused ?? true)) return false;
  const live = data.week.entries.filter(e => !e.skipped && e.day >= 0 && e.day <= 6), mine = live.filter(e => e.taskId === task.id), leads = live.filter(e => linkFollows(data, link, e)).map(e => e.day);
  return !!mine.length && !!leads.length && !mine.some(e => linkMet(link, e.day, leads));
}
// Whether a day is on the side of the main task's day that a Roughly link asks for (S138).
function linkSide(link, d, lead) { return link.before ? (link.days ? d < lead : d <= lead) : (link.days ? d > lead : d >= lead); }
/* A link was just saved (S162, her ask 2026-12-28): when its main task is on this week's plan, the linked task goes where the
   link says at once, if it's due by the usual rules (fillWeek) and not done this week. Its line moves there; without a line it gets one. A Roughly
   one already near its main task stays. Not this week, a later date she picked and a waiting missed one stay as they are, and
   so does a line the link has no day for this week. Other tasks keep their days. */
function placeLinked(d, task, today) {
  if (d.week) for (const e of d.week.entries) if (e.taskId === task.id && !e.done && e.linkedTo) delete touch(e).linkedTo;   // it no longer goes along with an earlier main task
  if (!linkLeader(d, task) || task.paused || task.kind !== 'turn') return;
  ensureWeek(d, today);
  const was = apartStamp(d.week), week = d.week, first = daysBetween(week.weekStart, today), links = activeLinks(d, task), mine = e => e.taskId === task.id && !e.done && !e.skipped && !e.late;
  const open = week.entries.filter(e => mine(e) && e.day >= first), rest = week.entries.filter(e => !mine(e) && (e.done || e.skipped || e.day >= first || carriesOver(d, e))), on = new Set(rest.map(e => e.taskId)), byLink = new Set();
  const near = { ...d, tasks: d.tasks.filter(t => t.id === task.id || on.has(t.id) || (links.some(l => l.taskId === t.id) && FIXED_KINDS.includes(t.kind))) };
  const fresh = fillWeek(near, week.weekStart, first, week.budget, rest, week.nudge, byLink).filter(e => e.taskId === task.id && byLink.has(e));
  const near2 = (link, day) => { const shift = linkShift(link), all = targetsAll(rest.filter(e => linkFollows(d, link, e) && !e.skipped).map(e => e.day), shift, d.tasks.find(t => t.id === link.taskId), week.weekStart); return all.length ? all.some(t => Math.abs(day - t.day) <= 2 && linkSide(link, day, t.day - shift)) : null; };
  const nearBy = day => { if (!links.every(l => l.roughly)) return false; const kept = links.map(l => near2(l, day)).filter(x => x !== null); return kept.length > 0 && kept.every(Boolean); };
  const next = e => { const linkTo = x => links.find(l => linkFollows(d, l, x)), at = week.entries.findIndex(x => linkTo(x) && x.day === e.day && !x.skipped); if (at < 0) week.entries.push(e); else week.entries.splice(linkTo(week.entries[at]).before ? at : at + 1, 0, e); };   // listed next to its main task, like in fillWeek
  // S250: one that comes with every turn: its lines on the linked days stay, others move there or are added. Lines it has beyond those stay too.
  if (fresh.length && eachTurn(d, task)) {
    for (const partId of new Set(fresh.map(f => f.partId || null))) {
      const same = e => (e.partId || null) === partId, had = open.filter(same), want = fresh.filter(same), here = f => had.find(e => e.day === f.day), used = new Set(want.map(here).filter(Boolean)), spare = had.filter(e => !used.has(e));
      for (const f of want) {
        const e = here(f) && used.has(here(f)) ? here(f) : spare.shift() || f;
        if (e !== f) { used.delete(e); moveEntry(d, e.id, f.day, today); delete e.picked; if (f.linkedTo) e.linkedTo = f.linkedTo; touch(e); week.entries.splice(week.entries.indexOf(e), 1); }
        next(e);
      }
    }
  } else for (const f of fresh) {
    const had = open.filter(e => (e.partId || null) === (f.partId || null));
    // A new line only when it wasn't done this week already.
    if (!had.length && rhythmDays(task) >= 7 && ((f.partId && task.parts.find(p => p.id === f.partId)) || task).lastDone >= week.weekStart) continue;
    if (had.length > 1 || (had.length && nearBy(had[0].day))) continue;   // comes several times this week, or is fine where it is
    const e = had[0] || f;
    if (had.length) { moveEntry(d, e.id, f.day, today); delete e.picked; if (f.linkedTo) e.linkedTo = f.linkedTo; touch(e); week.entries.splice(week.entries.indexOf(e), 1); }
    next(e);
  }
  settleApart(d, today, was);
}
/* Keep apart (S165, her ask 2026-12-28: washing bedding never on the day of the household laundry). task.apart lists what
   the task, or one of its steps, never shares a day with; it counts both ways. */
function apartRules(data) {
  const real = (id, partId) => data.tasks.some(t => t.id === id && (!partId || t.parts.some(p => p.id === partId)));
  return data.tasks.flatMap(t => (t.apart || []).filter(x => real(t.id, x.part) && real(x.taskId, x.partId)).map(x => [[t.id, x.part || null], [x.taskId, x.partId || null]]));
}
function apartClash(rules, a, b) {
  const is = ([id, partId], e) => e.taskId === id && (!partId || e.partId === partId);
  return rules.some(([x, y]) => (is(x, a) && is(y, b)) || (is(x, b) && is(y, a)));
}
// The lines that changed since `stamp` was taken: only their pairs are looked at, so a day she chose by hand herself stays.
function apartStamp(week) { const was = new Map((week?.entries || []).map(e => [e.id, e.skipped ? '' : e.day])); return e => was.get(e.id) !== (e.skipped ? '' : e.day); }
/* Whether a line may be on `date` as far as its own other turns go (S328): a flexible task of every few days keeps its full time from the last one done
   and the other lines of this week (with picked weekdays about half of it, the nearest one being near enough). */
function keepsGap(data, week, e, date) {
  const task = entryTask(data, e); if (!task || task.kind !== 'turn' || !isRepeating(task) || rhythmDays(task) >= 7 || activeLinks(data, task).some(l => !l.roughly)) return true;
  const gap = taskDays(task).length < 7 ? rhythmDays(task) / 2 : rhythmDays(task), near = d => !!d && Math.abs(daysBetween(d, date)) < gap;
  const last = ((e.partId && task.parts.find(p => p.id === e.partId)) || task).lastDone;
  return !near(lastBeforeAhead(data, e.taskId, e.partId || null, last, week.weekStart)) && !week.entries.some(x => x !== e && x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && !x.skipped && near(x.done ? x.doneDate : addDays(week.weekStart, x.day)));
}
/* Puts lines that may not share a day on different days, from today on. The Roughly one moves (not one done, waiting from an
   earlier day, or put on its day by hand) to the best day it's allowed on, near its main task when it's linked. When no day is left it waits
   for the next plan; a 'Must get done' one stays. Two that both have a set day stay as they are. */
function settleApart(data, today, changed = () => true) {
  const rules = apartRules(data), week = data.week; if (!rules.length || !week) return;
  const first = Math.max(0, daysBetween(week.weekStart, today)), dateOf = d => addDays(week.weekStart, d), taskOf = e => entryTask(data, e), same = (a, b) => a.taskId === b.taskId && (a.partId || null) === (b.partId || null);
  const live = () => week.entries.filter(e => !e.skipped && e.day >= first && e.day <= 6 && taskOf(e));
  const movable = e => !e.done && !e.late && !e.picked && !e.oneTime && taskOf(e).kind === 'turn' && isRepeating(taskOf(e));
  const minutes = e => taskHelper(data, taskOf(e)) ? 0 : entryMinutes(data, e);
  const bestDay = e => {
    const task = taskOf(e), others = live().filter(x => x !== e), m = minutes(e);
    const links = activeLinks(data, task).map(link => ({ link, targets: targetsAll([...new Set(others.filter(x => linkFollows(data, link, x)).map(x => x.day))], linkShift(link), linkMain(data, task, link), week.weekStart) })).filter(l => l.targets.length);
    const gap = ({ link, targets }, d) => Math.min(...targets.filter(t => linkSide(link, d, t.day - linkShift(link))).map(t => Math.abs(t.day - d)));   // Infinity: on the wrong side of its main task
    const off = (l, d) => l ? Math.min(99, l.link.roughly ? Math.max(0, gap(l, d) - 2) : gap(l, d)) : 0;   // the first link counts first (S191)
    const open = [0, 1, 2, 3, 4, 5, 6].filter(d => d >= first && d !== e.day && dayWeight(data, dateOf(d)) > 0 && !keptOff(data, task, dateOf(d)) && inSeason(task, dateOf(d)) && !others.some(x => x.day === d && (same(x, e) || apartClash(rules, x, e))) && (!links.length || gap(links[0], d) < Infinity));
    const apartOwn = open.filter(d => keepsGap(data, week, e, dateOf(d))), far = apartOwn.length || !mustDo(task) ? apartOwn : open;
    const ticked = far.filter(d => allowedOn(task, weekdayOf(dateOf(d)))), days = ticked.length || !mustDo(task) ? ticked : far;
    const load = d => busyMinutesOn(data, dateOf(d), false) + dailyLoad(data, dateOf(d)) + others.filter(x => timeDay(week, x) === d).reduce((n, x) => n + minutes(x), 0);
    const rank = d => [off(links[0], d), links.slice(1).reduce((n, l) => n + off(l, d), 0), load(d) + m > dayLimit(data, dateOf(d), week.nudge) ? 1 : 0, load(d) / dayWeight(data, dateOf(d)), Math.abs(d - e.day)];
    return days.map(d => ({ d, r: rank(d) })).sort((a, b) => a.r.map((x, i) => x - b.r[i]).find(x => x) || a.d - b.d)[0]?.d;
  };
  const stuck = new Set(), pairOf = (a, b) => a.id + b.id;
  for (let round = 0; round < 60; round++) {
    const list = live(); let pair = null;
    for (let i = 0; i < list.length && !pair; i++) for (let j = i + 1; j < list.length && !pair; j++)
      if (list[i].day === list[j].day && (changed(list[i]) || changed(list[j])) && !stuck.has(pairOf(list[i], list[j])) && apartClash(rules, list[i], list[j])) pair = [list[i], list[j]];
    if (!pair) return;
    // The freer one moves: not linked, nothing linked to it, not 'Must get done'; else the later one in the list.
    const tied = e => (e.linkedTo ? 4 : 0) + (linkedEntries(week, e.id).some(x => !x.skipped) ? 2 : 0) + (mustDo(taskOf(e)) ? 1 : 0);
    const movers = pair.filter(movable).reverse().sort((a, b) => tied(a) - tied(b)), go = round < 40 && movers.find(e => bestDay(e) !== undefined);
    if (go) {
      const day = bestDay(go), lead = go.linkedTo && week.entries.find(x => x.id === go.linkedTo), shift = lead && linkShift(activeLinks(data, taskOf(go)).find(l => linkFollows(data, l, lead)) || {});
      moveEntry(data, go.id, day, today); if (lead && day !== lead.day + shift) delete go.linkedTo; continue;
    }
    const out = movers.find(e => !mustDo(taskOf(e))); if (!out) { stuck.add(pairOf(...pair)); continue; }
    const gone = new Set([out.id]);
    for (const x of linkedEntries(week, out.id)) if (gone.has(x.linkedTo)) { if (mustDo(taskOf(x)) || x.skipped) delete touch(x).linkedTo; else gone.add(x.id); }
    week.entries = week.entries.filter(e => !gone.has(e.id));
  }
}
// A new week or plan with its lines kept apart.
function apartWeek(data, week, today) { const d = { ...data, week }; settleApart(d, today); return week; }
// Linked days for a Roughly link, before the window is applied: this week's main-task days shifted, and the
// week next door's fixed ones (lead null). Days may fall outside 0-6 here; the caller keeps the placeable ones.
function targetsAll(days, shift, leader, weekStart) {
  const out = days.map(d => ({ day: d + shift, lead: d }));
  if (leader && !leader.paused && (leader.kind === 'pinned' || leader.kind === 'interval')) for (const off of [-7, 7]) {
    const from = addDays(weekStart, off);
    for (const date of fixedDates(leader, from, addDays(from, 6))) out.push({ day: daysBetween(weekStart, addDays(date, shift)), lead: null });
  }
  return out;
}
// The dates a set-day or exact-date task falls on between two dates (flexible tasks have none: they aren't known ahead).
function fixedDates(task, from, to) {
  if (task.kind === 'interval') return intervalDates(task, from, to);
  if (task.kind !== 'pinned') return [];
  const out = []; for (let d = from; d <= to; d = addDays(d, 1)) if (pinnedDays(task).includes(weekdayOf(d))) out.push(d);
  return out;
}
function linksTo(data, entry, taskId) { return taskLinks(data.tasks.find(t => t.id === entry.taskId)).some(l => l.taskId === taskId); }
// Entries that must move or be skipped with this one (O9 'needs' links), and the ones that follow those.
function linkedEntries(week, entryId) {
  const out = [], ids = [entryId];
  for (const id of ids) for (const e of week?.entries || []) if (e.linkedTo === id && !e.done && !ids.includes(e.id)) { out.push(e); ids.push(e.id); }
  return out;
}

// Leaves out a line's strictly linked tasks with it (Not this week, a trip). A 'Must get done' one stays, on its own from then on.
// Returns how many were left out.
function skipLinked(data, id, fields = {}) {
  const out = new Set([id]);
  for (const e of linkedEntries(data.week, id)) {
    if (e.skipped || !out.has(e.linkedTo)) continue;
    if (mustDo(entryTask(data, e))) { delete e.linkedTo; touch(e); continue; }
    Object.assign(touch(e), { skipped: true, ...fields }); out.add(e.id);
  }
  return out.size - 1;
}

// Puts a line on another day of this week; tasks strictly linked to it (O9) go along, keeping their gap, never into the past.
function moveEntry(data, id, day, today) {
  const week = data.week, entry = week.entries.find(e => e.id === id), shift = day - entry.day, first = Math.max(0, daysBetween(week.weekStart, today)); if (!shift) return;
  for (const e of linkedEntries(week, id)) {
    if (e.skipped) continue; keepTurn(week, e); touch(Object.assign(e, { day: Math.max(first, Math.min(6, e.day + shift)) }));
    // One of it still waits on that day already: they become one.
    const twin = week.entries.find(x => x !== e && x.id !== id && x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && x.day === e.day && !x.done && !x.skipped);
    if (twin?.linkedTo) week.entries.splice(week.entries.indexOf(e), 1); else if (twin) { if (twin.late) Object.assign(e, { late: true, missed: twin.missed }); week.entries.splice(week.entries.indexOf(twin), 1); }
  }
  keepTurn(week, entry); touch(Object.assign(entry, { day, carried: false }));
}
/* S328 (her note 2026-12-30 9:43 PM: 'if a task is flexible, I want to do it less often, not more often'): a flexible (About every) task keeps its
   full time between turns. Where one was done, or is on a day she picked, the turns the app planned closer to it make room: a later one goes to the first day
   its time is up again, or waits for next week when no day is left, and one just before gives way. Nothing comes sooner, and what she placed last never moves.
   Run by commitChange (so it is part of the same Undo) and when a week is opened. week.shifted = [{ key, date, lines: the lines as they were }]: they come
   back when that turn is no longer there (not done, or moved again) or how often it comes changed. S333 (her words 2026-12-31 8:12 AM): a task set to come
   less often takes the days picked before that with it (task.rhythmAt, followTaskEdit): what is too soon after the last time waits until it is due. Set days, exact dates and strictly linked tasks keep their days. */
function settleTurns(data, today) {
  const week = data.week; if (!week) return false;
  const start = week.weekStart, from = Math.max(0, daysBetween(start, today)), same = (e, x) => e.taskId === x.taskId && (e.partId || null) === (x.partId || null), dateOf = e => addDays(start, e.day);
  const loose = e => !e.gone && !e.done && !e.skipped && !e.picked && !e.carried && !e.late && !e.linkedTo && e.day >= from;
  const pieces = data.tasks.filter(t => t.kind === 'turn' && isRepeating(t) && !t.paused && !afterOf(t) && !activeLinks(data, t).some(l => !l.roughly))
    .flatMap(t => (t.parts.length ? t.parts : [null]).map(p => ({ task: t, taskId: t.id, partId: p?.id || null, key: `${t.id}:${p?.id || ''}`, last: (p || t).lastDone })));
  // S330: a day she picked gives way too when she did it, or put it on a day just before, after that: what she did last counts.
  const pickedAt = e => e.done ? e.changedAt : e.pickedAt || e.changedAt, aheadTick = e => e.ahead && e.forDate > addDays(start, 6);
  const gapOf = task => { const days = Math.round(rhythmDays(task)); return taskDays(task).length < 7 ? Math.max(rhythmDays(task) / 2, days - 3) : days; };   // with picked weekdays the nearest one is near enough, as in soonestTurn
  // When it was last set to come less often. A week planned before v387 has no turnsKept: there any later edit of the task counts, or another turn waiting on a later day, once.
  const since = task => task.rhythmAt || (week.turnsKept ? 0 : task.changedAt || 0);
  // One that waits on today by itself, while it was done less than its full time ago.
  const soonAfter = (c, e) => [c.last, ...week.entries.filter(x => same(x, c) && x.done && !aheadTick(x)).map(x => x.doneDate)].some(d => { const far = d ? daysBetween(d, dateOf(e)) : -1; return far >= 0 && far < gapOf(c.task); });
  const yields = c => new Set(week.entries.filter(e => same(e, c) && !e.done && !e.skipped && !e.gone && !e.linkedTo && e.day >= from && (e.picked || e.carried || e.late)
    && (pickedAt(e) < since(c.task) || (!week.turnsKept && soonAfter(c, e) && week.entries.some(x => x.day > e.day && same(x, e) && !x.done && !x.skipped)) || (!e.picked && soonAfter(c, e)) || (e.picked && !e.carried && !e.late && week.entries.some(x => { if (x === e || !same(x, e) || x.skipped || x.gone || aheadTick(x) || !(x.done || (x.picked && x.day >= from))) return false; const far = daysBetween(x.done ? x.doneDate : dateOf(x), dateOf(e)); return far >= 0 && far < gapOf(c.task) && pickedAt(x) > pickedAt(e); })))));
  // The days it was done, or that she picked. A turn of next week ticked ahead isn't one: ticking it moves nothing else (S152).
  const fixedOn = (c, away = yields(c)) => [...new Set([...week.entries.filter(e => same(e, c) && !e.gone && !away.has(e)).map(e => e.done ? !aheadTick(e) && e.doneDate : e.moveTo ? !e.drop && e.moveTo : !e.skipped && (e.picked || e.carried || e.late) && e.day >= from && dateOf(e)), lastBeforeAhead(data, c.taskId, c.partId, c.last, addDays(start, 7))].filter(Boolean))].sort();
  let changed = false;
  week.shifted = (week.shifted || []).filter(r => {
    const c = pieces.find(p => p.key === r.key); if (c && fixedOn(c).includes(r.date) && (r.gap || gapOf(c.task)) === gapOf(c.task)) return true;
    changed = true; if (!c) return false;
    for (const { was, now } of r.lines) {
      const here = week.entries.find(e => e.id === was.id), taken = week.entries.some(e => e !== here && same(e, was) && e.day === was.day && !e.skipped);
      if (was.day < from || taken || (was.linkedTo && !week.entries.some(e => e.id === was.linkedTo))) continue;
      if (here) { if (!here.done && !here.skipped && !here.picked && here.day === now) Object.assign(touch(here), { day: was.day }, was.picked ? { picked: true, pickedAt: pickedAt(was) } : {}); } else if (now === null) week.entries.push(touch({ ...was }));
    }
    return false;
  });
  const own = ownTimes(data), rules = apartRules(data);
  for (const c of pieces) {
    const gap = gapOf(c.task), near = (a, b) => Math.abs(daysBetween(a, b)) < gap, away = yields(c), fixed = fixedOn(c, away); let last = null;
    for (const e of week.entries.filter(e => same(e, c) && (loose(e) || away.has(e))).sort((a, b) => a.day - b.day)) {
      const on = dateOf(e), fix = fixed.filter(d => near(d, on)).pop(), by = fix || last?.by || null;
      if (!fix && !(last && near(last.date, on))) { last = { date: on, by: null }; continue; }   // far enough
      const mates = linkedEntries(week, e.id).filter(x => !x.done && !x.skipped), lines = [e, ...mates], was = lines.map(x => ({ was: { ...x } }));
      const ok = d => { const date = addDays(start, d); return dayFits(data, c.task, date) && !outdoorOff(data, c.task, date) && !fixed.some(f => near(f, date)) && !(last && near(last.date, date))
        && !week.entries.some(x => x !== e && x.day === d && !x.skipped && (same(x, e) || apartClash(rules, x, { ...e, day: d })))
        && (mustDo(c.task) || !own || !c.task.minutes || taskHelper(data, c.task) || dayRoom(data, date, week.nudge) - spareLoad(data, week, d) >= entryMinutes(data, e)); };
      let to = null; if (!fix || fix <= on) for (let d = e.day + 1; d < 7 && to === null; d++) if (ok(d)) to = d;
      if (to === null) week.entries = week.entries.filter(x => !lines.includes(x));
      else { moveEntry(data, e.id, to, today); lines.forEach(x => { delete x.forDate; }); delete e.picked; delete e.pickedAt; last = { date: dateOf(e), by }; }
      was.forEach((w, i) => { w.now = to === null ? null : lines[i].day; }); changed = true;
      if (!by) continue;   // two planned ones came close by an edit: nothing to go back to
      const note = week.shifted.find(x => x.key === c.key && x.date === by); if (note) note.lines.push(...was); else week.shifted.push({ key: c.key, date: by, gap: gapOf(c.task), lines: was });
    }
  }
  if (!week.shifted.length) delete week.shifted;
  if (!week.turnsKept) { week.turnsKept = true; changed = true; }
  return changed;
}
/* Reschedule to any date (her ask 2026-12-27). In this week the line just moves; a later date sets it aside until that week
   is planned (skipped with moveTo, like Spread these out; landMoved). Only this turn moves: a task on set days or dates
   keeps its other turns, a Roughly task waits for the picked date instead of being planned before it. A one-time task
   simply gets the date. Also brings one that was set aside back to an earlier date. */
function rescheduleEntry(data, id, date, today) {
  const week = data.week, entry = week.entries.find(e => e.id === id), task = data.tasks.find(t => t.id === entry.taskId), was = entry.moveTo || addDays(week.weekStart, entry.day);
  if (date === was) return;
  if (entry.spare) { delete entry.spare; if (!entry.partId) task.dueDate = date; touch(task); touch(entry); }   // the day she picked is its date now (S220); a step's date is only on its line (S235)
  if (!isRepeating(task)) { if (!entry.moveTo && date <= addDays(week.weekStart, 6)) { moveEntry(data, id, daysBetween(week.weekStart, date), today); followStep(data, task, entry.partId, daysBetween(week.weekStart, date), today); } else if (entry.partId) setStepDate(data, task, entry.partId, date, today); else setOneTimeDate(data, task, date, today); return; }
  const shift = daysBetween(was, date), group = [entry, ...linkedEntries(week, id).filter(e => !e.skipped && data.tasks.some(t => t.id === e.taskId))];   // not the line of a task she deleted since
  for (const e of group) {
    const from = e.moveTo || addDays(week.weekStart, e.day), moved = addDays(from, shift), to = moved < today ? today : moved, day = daysBetween(week.weekStart, to), t = data.tasks.find(x => x.id === e.taskId);
    if (!e.moveTo) keepTurn(week, e);
    delete e.moveTo; delete e.movedOn;
    Object.assign(e, day > 6 ? { skipped: true, moveTo: to, movedOn: movedSince(data, e, today) } : { skipped: false, day }, { carried: false, picked: true, pickedAt: Date.now() });
    if (!e.skipped) { delete e.crossed; delete e.emptied; }   // a line left out by hand and then given a day is a normal line again (S307)
    // Done after its own date, so the next date still comes (exactDateOpen).
    if (FIXED_KINDS.includes(t.kind) && to > e.forDate) e.late = true;
    touch(e);
  }
}
/* 'Always' in the Reschedule window (S210, her ask 2026-12-28): what changes on the task when a turn of `was` goes to `date` for good.
   { set: the task's new fields, text: how it reads from now on } or { error } when that day can't be used; null = there is nothing to
   change for good: a one-time or daily task, one that comes every few days with no days of its own, or one that follows its main task.
   On set days: the new weekday takes the old one's place. Exactly every: it counts from the new date. About every: only on that weekday. */
function alwaysRule(data, task, was, date) {
  if (!task || !isRepeating(task) || isEveryDayTask(task) || activeLinks(data, task).some(l => !l.roughly)) return null;
  const wd = weekdayOf(date), lower = t => rhythmText(t).replace(/^E/, 'e');
  if (task.kind === 'pinned') {
    const days = pinnedDays(task), old = days.includes(weekdayOf(was)) ? weekdayOf(was) : days.length === 1 ? days[0] : null; if (old === null) return null;
    const rest = days.filter(d => d !== old); if (rest.includes(wd)) return { error: `It’s already on ${WEEKDAYS[wd]}s. Pick another day.` };
    const next = [...rest, wd].sort();
    return { set: { days: next, pinnedDay: next[0] }, text: next.length === 1 ? `every ${WEEKDAYS[wd]}` : `every ${daysText({ days: next })}` };
  }
  if (task.kind === 'interval') {
    if (task.until && task.until < date) return { error: 'The task ends before that day. Pick an earlier one, or Just this once.' };
    const w = monthWeeksOf(task), set = { startDate: date };
    if (w) {
      const closing = d => addDays(d, 7).slice(0, 7) !== d.slice(0, 7), last = w.weeks.includes(5) && closing(was);
      const old = last ? 5 : weekOfMonth(was), now = last && closing(date) ? 5 : weekOfMonth(date);
      if (!w.weeks.includes(old) && w.weeks.length > 1) return null;
      const from = weekdayOf(was), days = weekdaysOf(w);
      if (days.length > 1) {
        // S303: only this weekday changes; another week of the month would move the other weekdays too.
        if (!days.includes(from) || !w.weeks.includes(old)) return null;
        const rest = days.filter(d => d !== from); if (rest.includes(wd)) return { error: `It’s already on ${WEEKDAYS[wd]}s. Pick another day.` };
        if (now !== old) return { error: `That’s another week of the month, so its other day${rest.length > 1 ? 's' : ''} would move too. Pick Just this once, or change it under On in Edit task.` };
        set.monthWeeks = makeMonthWeeks([...rest, wd], w.weeks); if (was < date) set.startDate = was;   // its other days in between stay
      } else set.monthWeeks = makeMonthWeeks([wd], w.weeks.includes(now) ? w.weeks : w.weeks.length === 1 ? [now] : w.weeks.map(n => n === old ? now : n));
    }
    const on = task.unit === 'week' ? ` on ${WEEKDAYS[wd]}` : task.unit === 'day' ? '' : ` ${monthDayText(date, task.unit, set.monthWeeks)}`;
    return { set, text: `${lower(task)}${on}, starting ${friendlyDate(date, parseDate(date))}` };
  }
  return rhythmDays(task) < 7 ? null : { set: { days: [wd] }, text: `${afterOf(task) ? afterText(task, data).replace(/^A/, 'a') : `about ${lower(task)}`}, on a ${WEEKDAYS[wd]}` };
}
// The day of the turn a line stands for: its own day before it was moved, unless the task has other days by now.
function turnDate(task, entry, shown) { return entry?.forDate && (task.kind !== 'pinned' || pinnedDays(task).includes(weekdayOf(entry.forDate))) ? entry.forDate : shown; }
// Always changes the whole task, so it isn't offered while other steps of it stay on that day (or, About every, on any other day). lines: the week's plan.
function movesWhole(task, lines, parts, day) {
  return !task.parts.length || !lines.some(e => e.taskId === task.id && !e.done && !e.skipped && !parts.includes(e.partId || null) && (e.day === day || task.kind === 'turn'));
}
// Carries it out once the turn itself is on `date` (inside the same commitChange draft): that date is now simply its turn.
function rescheduleAlways(data, taskId, rule, was, parts, date, today) {
  const task = data.tasks.find(t => t.id === taskId); touch(Object.assign(task, rule.set)); if (!FIXED_KINDS.includes(task.kind)) return;
  const on = e => e.moveTo || addDays(data.week.weekStart, e.day), mine = data.week.entries.filter(e => e.taskId === taskId && !e.done && !e.drop);
  const moved = mine.filter(e => (e.moveTo || !e.skipped) && parts.includes(e.partId || null) && on(e) === date);
  moved.forEach(e => { touch(Object.assign(e, { forDate: date, carried: false })); delete e.late; });
  if (task.kind !== 'interval') return;
  // Its later turns this week follow the new date; this one and earlier ones still waiting stay (placeSetDates leaves carried lines alone).
  const stay = mine.filter(e => !e.carried && !e.skipped && (moved.includes(e) || on(e) < was));
  stay.forEach(e => { e.carried = true; }); placeSetDates(data, task, today); stay.forEach(e => { e.carried = false; });
}
/* Schedule and Reschedule on the Tasks page (S179, her asks 2026-12-28): the days a repeating task is coming up on, the same
   ones its pills show: [{ date, ids (its lines, also ones waiting for a later date), soon (steps, or null for a whole task, that are
   there only in the preview of next week so far), parts (both) }]. */
function comingTurns(data, task, today) {
  const week = data.week, out = new Map(); if (!week || task.paused) return [];
  const put = (date, e, id) => { if (!out.has(date)) out.set(date, { date, ids: [], soon: [], parts: [] }); const t = out.get(date); if (t.parts.includes(e.partId || null) && !id) return; id ? t.ids.push(id) : t.soon.push(e.partId || null); t.parts.push(e.partId || null); };
  for (const e of week.entries) {
    if (e.taskId !== task.id || e.done || e.drop) continue;   // drop: left out on Next week (S185)
    const date = e.moveTo || addDays(week.weekStart, e.day);
    if (e.moveTo ? !moveSettled(data, e) : !e.skipped && date >= today) put(date, e, e.id);
  }
  const next = previewNextWeek(data, today), last = addDays(today, 6);
  for (const e of next.entries) { const date = addDays(next.weekStart, e.day); if (e.taskId === task.id && !e.skipped && date <= last) put(date, e); }
  return [...out.values()].sort((a, b) => a.date < b.date ? -1 : 1);
}
// Moves everything the task has on one of those days to another date.
function moveTurn(data, taskId, turn, date, today) {
  if (turn.soon.length) reschedulePreview(data, taskId, turn.soon, turn.date, date, today);
  for (const id of turn.ids) {
    // One moved earlier onto a day the task falls on anyway stands for that day's turn too, or it would still show there afterwards.
    const e = data.week.entries.find(x => x.id === id); if (e.moveTo === turn.date && e.forDate < today) e.forDate = turn.date;
    rescheduleEntry(data, id, date, today);
  }
  mergeTwins(data, turn.ids, false);
}
/* Puts a repeating task that has no day coming up on a date she picks, also outside its months or before it's due. One she
   missed on a past day this week moves there. Otherwise it gets a line (each step its own), and so do the tasks strictly
   linked to it, keeping their gap, unless they have a day already. A later date waits like Reschedule: a Roughly task isn't planned before it. */
// parts: only these steps (from This Week's Didn't fit list, S217).
// soon: the app found the day (placeSoon).
function scheduleTurn(data, taskId, date, today, parts = null, soon = false) {
  ensureWeek(data, today);
  const week = data.week, todayIdx = daysBetween(week.weekStart, today), open = id => week.entries.filter(e => e.taskId === id && !e.done && !e.drop && (e.moveTo ? !moveSettled(data, e) : !e.skipped));
  const missed = parts ? [] : open(taskId).filter(e => !e.moveTo && e.day < todayIdx);
  if (missed.length) { for (const e of missed) { rescheduleEntry(data, e.id, date, today); if (soon) { Object.assign(e, { added: true, soon: true }); delete e.pickedAt; } } return; }
  const add = (task, partId, on, linkedTo) => {
    const day = daysBetween(week.weekStart, on), later = day > 6;
    // forDate: a task that comes several times a week, or on set days, keeps its other turns; any other waits for this one.
    const e = newEntry({ taskId: task.id, partId, day: later ? 0 : day, forDate: later && !manyTurns(task) ? today : on, picked: true, added: true, ...(linkedTo ? { linkedTo } : soon ? { soon } : {}) });
    if (later) Object.assign(e, { skipped: true, moveTo: on, movedOn: movedSince(data, e, today) });
    week.entries.push(e); return e;
  };
  const steps = t => t.parts.length ? t.parts.map(p => p.id) : [null], task = data.tasks.find(t => t.id === taskId);
  const made = (parts || steps(task)).map(partId => ({ e: add(task, partId, date), date })), seen = new Set([taskId]);
  for (const m of made) for (const t of data.tasks) {
    if (seen.has(t.id) || t.paused || t.kind !== 'turn' || !isRepeating(t)) continue;
    const link = activeLinks(data, t).find(l => !l.roughly && linkFollows(data, l, m.e)); if (!link || open(t.id).length) continue;
    seen.add(t.id);
    const on = addDays(m.date, (link.before ? -1 : 1) * (link.days || 0)); if (on < today) continue;
    for (const partId of steps(t)) made.push({ e: add(t, partId, on, m.e.id), date: on });
  }
}
/* From when doing the task means this moved turn is done too: today, but for a turn of next week whose task also has a turn
   in this week (still open or done), only from next week on. */
function movedSince(data, entry, today) {
  const week = data.week, next = addDays(week.weekStart, 7), task = data.tasks.find(t => t.id === entry.taskId); const last = ((entry.partId && task.parts.find(p => p.id === entry.partId)) || task).lastDone;
  if (!(entry.forDate >= next)) {   // done today already, or on the plan before then too (today, or another day of this week, S367): only a later time counts
    const other = week.entries.filter(e => e !== entry && e.taskId === entry.taskId && (e.partId || null) === (entry.partId || null) && !e.done && !e.skipped).map(e => addDays(week.weekStart, e.day)), upTo = [last || '', ...other].sort().pop();
    return upTo >= today ? addDays(upTo, 1) : today;
  }
  const mine = week.entries.some(e => e !== entry && e.taskId === entry.taskId && (!e.partId || e.partId === entry.partId) && (e.done || (!e.skipped && !e.moveTo)));
  return mine || last >= week.weekStart || task.kind === 'pinned' || rhythmDays(task) < 7 ? next : today;
}
/* Reschedule from the Next week view (S142). Its lines come from the preview, so nothing is saved for them yet: a one-time
   task gets the date, a line already waiting for that day moves on, and any other turn first gets a waiting line of its own
   (forDate = its day, so it isn't planned there again), with the tasks strictly linked to it. shown: the line's date. */
// preview: the one she was looking at, when another line of it was moved just before (swapNext).
function reschedulePreview(data, taskId, partId, shown, date, today, preview = null) {
  ensureWeek(data, today); if (date === shown) return;
  const task = data.tasks.find(t => t.id === taskId), week = data.week;
  if (!isRepeating(task)) { const step = [].concat(partId || null)[0]; if (step) setStepDate(data, touch(task), step, date, today); else setOneTimeDate(data, touch(task), date, today); return; }
  const waits = x => week.entries.find(e => e.taskId === x.taskId && (e.partId || null) === (x.partId || null) && e.moveTo === addDays(shownWeek, x.day));
  preview = preview || previewNextWeek(data, today); const shownWeek = preview.weekStart, day = daysBetween(shownWeek, shown);
  // partId: one step, or a list of the steps that move together. They are all looked up in the same preview, since it is planned anew after a move.
  const parts = [].concat(partId || null), lines = preview.entries.filter(e => e.taskId === taskId && parts.includes(e.partId || null) && e.day === day && !e.skipped); if (!lines.length) return;
  const saved = new Map();
  for (const e of new Set([...lines, ...lines.flatMap(l => linkedEntries(preview, l.id)).filter(x => !x.skipped)])) {
    const on = addDays(shownWeek, e.day), own = waits(e) || newEntry({ taskId: e.taskId, partId: e.partId, day: e.day, forDate: on, skipped: true, moveTo: on, movedOn: today, picked: true });
    if (!lines.includes(e)) own.linkedTo = saved.get(e.linkedTo);
    if (!week.entries.includes(own)) week.entries.push(own);
    saved.set(e.id, own.id);
  }
  // Linked lines are set aside with their main one, so they move by hand here, keeping their gap in days.
  const shift = daysBetween(shown, date), ids = [...saved.values()];
  for (const id of ids) { const e = week.entries.find(x => x.id === id), to = addDays(e.moveTo, shift); rescheduleEntry(data, id, to < today ? today : to, today); }
  mergeTwins(data, ids, false);
}
/* 'Not next week' from the Next week view (S185): this turn is left out of that week, with the tasks strictly linked to it,
   like Not this week. Nothing is planned there yet, so a line of its own remembers it (drop) until the week starts and it
   lands as skipped. A line moved to that day is marked instead. A one-time task comes back the week after. */
// quiet: Change task took its place, so it isn't shown crossed out (S244). The lines this leaves on the week: drop, see restoreNext.
function skipPreview(data, taskId, partId, shown, today, quiet = false) {
  ensureWeek(data, today);
  const task = data.tasks.find(t => t.id === taskId), week = data.week, preview = previewNextWeek(data, today), start = preview.weekStart, hush = quiet ? { quiet } : {};
  const spot = e => preview.entries.filter(x => x.day === e.day).indexOf(e);   // its place on that day's card
  if (!isRepeating(task)) {
    // One step of it: only that one is left out, like a step of a repeating task (S239).
    const step = [].concat(partId || null)[0], line = step && preview.entries.find(e => e.taskId === taskId && e.partId === step && e.spare);
    if (line) { week.entries.push(newEntry({ taskId, partId: step, day: line.day, forDate: shown, oneTime: true, spare: true, skipped: true, moveTo: shown, movedOn: today, drop: true, at: spot(line), ...hush })); return; }
    const own = preview.entries.find(e => e.taskId === taskId && (!step || e.partId === step)); if (!own) return;
    const mark = newEntry({ taskId, partId: own.partId, day: own.day, forDate: shown, oneTime: true, skipped: true, moveTo: shown, movedOn: today, drop: true, at: spot(own), ...(own.spare ? { spare: true, offered: task.offered || null } : {}) });
    if (own.spare) touch(task).offered = start; else reschedulePreview(data, taskId, partId, shown, addDays(start, 7), today);
    if (!quiet) week.entries.push(mark); return; }
  // partId: one step, or a list of them, all looked up in the same preview (as in reschedulePreview).
  const parts = [].concat(partId || null), lines = preview.entries.filter(e => e.taskId === taskId && parts.includes(e.partId || null) && addDays(start, e.day) === shown && !e.skipped); if (!lines.length) return;
  const before = new Set(preview.entries.filter(e => e.skipped));
  const spots = new Map(preview.entries.map(e => [e, spot(e)])), main = lines.map(e => `${e.taskId}:${e.partId || ''}`)[0];
  for (const line of lines) { line.skipped = true; skipLinked({ ...data, week: preview }, line.id); }
  for (const e of preview.entries.filter(x => x.skipped && !before.has(x))) {
    const on = addDays(start, e.day), moved = week.entries.filter(x => x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && x.moveTo === on && !x.drop), along = { at: spots.get(e), ...(lines.includes(e) ? {} : { along: `${main}@${shown}` }), ...hush };
    moved.forEach(x => { touch(Object.assign(x, { drop: true }, along)); });
    if (!moved.length || !e.forDate) week.entries.push(newEntry({ taskId: e.taskId, partId: e.partId, day: e.day, forDate: on, skipped: true, moveTo: on, movedOn: today, drop: true, ...along }));
  }
}
/* Left out of next week and shown crossed out there (S244, her yes 2026-12-30), unless the task is on that week again, paused or done. The
   lines are on this week (drop, moveTo = its day) until next week starts; then landMoved puts them there as Not this week. */
function droppedNext(data, next) {
  const end = addDays(next.weekStart, 6);
  return data.week.entries.filter(e => {
    const task = e.drop && !e.quiet && e.moveTo >= next.weekStart && e.moveTo <= end && entryTask(data, e); if (!task || task.paused) return false;
    if (!isRepeating(task) && (taskLastDone(task) || task.parts.find(p => p.id === e.partId)?.lastDone)) return false;
    return !next.entries.some(x => !x.skipped && x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && (!isRepeating(task) || !manyTurns(task) || addDays(next.weekStart, x.day) === e.moveTo));
  });
}
// Brings one back to next week: a turn is planned again as it was, a moved one keeps its day, a one-time task gets its date back. With the ones that went along.
function restoreNext(d, e, today) {
  const task = d.tasks.find(t => t.id === e.taskId), key = `${e.taskId}:${e.partId || ''}@${e.moveTo}`, out = x => { d.week.entries = d.week.entries.filter(y => y !== x); };
  if (!isRepeating(task)) {
    out(e); touch(task);
    if (!e.spare) { if (e.partId) setStepDate(d, task, e.partId, e.moveTo, today); else setOneTimeDate(d, task, e.moveTo, today); }
    else if ('offered' in e) { if (e.offered) task.offered = e.offered; else delete task.offered; }
    return;
  }
  if (ownDrop(e)) out(e); else { ['drop', 'at', 'along'].forEach(f => { delete e[f]; }); touch(e); }
  d.week.entries.filter(x => x.drop && x.along === key).forEach(x => restoreNext(d, x, today));
}
// A turn the app planned, left out on its own day. One she had put there (Reschedule, Schedule) still holds its place in the plan (makeWeekPlan).
function ownDrop(e) { return !!e.drop && !e.picked && e.forDate === e.moveTo; }
// Whether a line set aside for later is no longer needed: its task was done in the meantime. For a task with set turns,
// doing another of its turns doesn't count.
function moveSettled(data, e) {
  const task = data.tasks.find(t => t.id === e.taskId); if (!task) return true;
  if (e.drop) return false;   // left out of its week, also when the task is done before
  if (e.doneBy && data.doneLog.some(l => l.id === e.doneBy)) return true;   // ticked under Coming up (S152); ticking another of its turns there doesn't settle this one
  const last = lastBeforeAhead(data, e.taskId, e.partId, ((e.partId && task.parts.find(p => p.id === e.partId)) || task).lastDone, addDays(data.week?.weekStart || '9999-01-01', 7));
  if (!last || last < (e.movedOn || e.moveTo)) return false;
  if (!e.picked || !e.forDate || !isRepeating(task) || !manyTurns(task)) return true;   // no forDate: set aside by Spread these out, then moved again, before v264 (S165)
  // Another of its turns since then, before or after the moved one, is what was done.
  const since = addDays(e.forDate, 1);
  return FIXED_KINDS.includes(task.kind) && !fixedDates(task, e.movedOn && e.movedOn < since ? e.movedOn : since, last).some(x => x !== e.forDate);
}
// Repeating tasks' lines still waiting for a later date.
function waitingMoves(data) { return (data.week?.entries || []).filter(e => e.moveTo && !e.drop && isRepeating(data.tasks.find(t => t.id === e.taskId)) && !moveSettled(data, e)); }
// Dates past next week that she put a task on herself, for Plan ahead (S274): a one-time task's date, a turn moved there, or the first
// day of a repeating task that starts there. Turns that only come round by themselves aren't in it.
function plannedAheadDates(data, task) {
  const week = data.week; if (!week || task.paused) return [];
  const from = addDays(week.weekStart, 14), far = '9999-12-31';
  if (!isRepeating(task)) return taskDatesBetween(data, task, from, far);
  const out = waitingMoves(data).filter(e => e.taskId === task.id).map(e => e.moveTo);
  if (task.kind === 'interval' && isDateString(task.startDate) && firstTurn(task) >= from && !out.length) out.push(...taskDatesBetween(data, task, from, addDays(firstTurn(task), 60)).slice(0, 1));
  return [...new Set(out)].filter(x => x >= from).sort();
}
// The date after this week that a task is set for: a one-time task's, or a turn moved there (null = none).
function laterDate(data, task) {
  const week = data.week; if (!week || task.paused) return null;
  const moved = week.entries.filter(e => e.taskId === task.id && e.moveTo && !e.drop && !e.done && !moveSettled(data, e)).map(e => e.moveTo).sort()[0];
  if (moved || isRepeating(task)) return moved || null;
  return task.dueDate && task.dueDate > addDays(week.weekStart, 6) && !taskLastDone(task) && !week.entries.some(e => e.taskId === task.id && !e.done && !e.skipped) ? task.dueDate : null;
}
/* After a task was edited (old = the task before): its last-done date and its lines on this week's plan follow it when it
   gets its first steps, loses all of them, or becomes an Every day task (those aren't on the week's plan). */
function followTaskEdit(data, old, task) {
  if (takesTurns(task) && !isRepeating(task)) { stopTurns(data, task); old = { ...old, parts: task.parts }; }   // S340: only a repeating task takes turns
  const had = old.parts.length > 0, has = task.parts.length > 0, week = data.week;
  if (!had && has) task.parts.forEach(p => { if (!p.lastDone) p.lastDone = old.lastDone; });
  if (had && !has) task.lastDone = taskLastDone(old);
  if (!has) delete task.bySteps;
  const about = t => t.kind === 'turn' && isRepeating(t); if (about(task) && (!about(old) || rhythmDays(task) > rhythmDays(old))) task.rhythmAt = Date.now();   // comes less often now (settleTurns, S333)
  if (!week) return;
  // The line of a step that was deleted would keep a one-time task on that day (S235).
  if (has && !isRepeating(task)) week.entries = week.entries.filter(e => e.taskId !== task.id || !e.partId || e.done || task.parts.some(p => p.id === e.partId));
  if (isEveryDayTask(task) && isRepeating(task)) { week.entries = week.entries.filter(e => e.taskId !== task.id || e.done); return; }
  if (!had && has) week.entries = week.entries.flatMap(e => e.taskId !== task.id || e.partId || e.done || e.oneTime ? [e]
    : task.parts.map((p, i) => ({ ...e, id: i ? newId() : e.id, partId: p.id, changedAt: Date.now() })));
  if (had && !has) {
    // The steps become one line (one a day for a task that comes several times a week): done when all of them were.
    const seen = new Map(), out = [];
    for (const e of week.entries) {
      if (e.taskId !== task.id || !e.partId) { out.push(e); continue; }
      const k = `${manyTurns(task) ? e.day : ''}:${e.skipped}`, first = seen.get(k);
      if (!first) { seen.set(k, e); Object.assign(touch(e), { partId: null }); out.push(e); } else if (!e.done) Object.assign(first, { done: false, doneDate: null, doneLogId: null });
    }
    week.entries = out;
  }
}

// The task's minutes after its steps changed: their total when each has its own, else at least enough for them.
function fitStepMinutes(task) {
  const timed = task.parts.filter(p => p.minutes !== null), sum = timed.reduce((n, p) => n + p.minutes, 0), untimed = task.parts.length - timed.length;
  if (!task.parts.length) return;
  if (!untimed) task.minutes = sum; else if (sum || task.minutes) task.minutes = Math.max(task.minutes, sum ? sum + 5 * untimed : untimed);
}
/* S340 Steps take turns, on or off (inside a commitChange draft). On: a week, or a day of a task that comes several times a week, keeps one line for the
   task instead of one for each step; the ones done stay. Off: each step has its own turn again. Done marks change along, so taking one back still works. */
function startTurns(data, task) {
  if (takesTurns(task) || !task.parts.length) return;
  const steps = task.parts, ids = new Set(steps.map(p => p.id)), week = data.week;
  const logs = data.doneLog.filter(l => l.taskId === task.id && ids.has(l.partId)), days = [...new Set(logs.flatMap(l => [l.date, l.prevLastDone]).filter(Boolean))].sort(), seen = new Set();
  for (const l of [...logs].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) {
    const before = seen.has(l.date) ? l.date : days.filter(d => d < l.date).pop() || null; seen.add(l.date);
    Object.assign(touch(l), { turnStep: l.partId, stepPrev: l.prevLastDone ?? null, prevLastDone: before, partId: null });
  }
  Object.assign(touch(task), { turnSteps: steps, parts: [] }); delete task.bySteps; task.lastDone = turnsLastDone(task);
  if (task.kind === 'turn') task.rhythmAt = Date.now();   // days too soon after the last turn give way (settleTurns)
  if (!week) return;
  const spots = new Map(), rank = e => e.done ? 3 : !e.skipped ? 2 : e.moveTo ? 1 : 0;
  for (const e of week.entries.filter(e => e.taskId === task.id && ids.has(e.partId))) { const k = manyTurns(task) ? e.day : ''; spots.set(k, [...(spots.get(k) || []), touch(Object.assign(e, { partId: null }))]); }
  for (const list of spots.values()) {
    list.sort((a, b) => rank(b) - rank(a) || a.day - b.day); const stay = list.filter(e => e === list[0] || e.done), gone = list.filter(e => !stay.includes(e));
    week.entries.forEach(e => { if (gone.some(g => g.id === e.linkedTo)) e.linkedTo = list[0].id; }); takeOut(week, gone);
  }
  turnKeys(week, task, () => ['']);
}
function stopTurns(data, task) {
  if (!takesTurns(task)) return;
  const steps = task.turnSteps, week = data.week; task.parts = steps; delete task.turnSteps; delete task.nextStep; delete task.turnFrom; touch(task); fitStepMinutes(task);
  for (const l of data.doneLog) if (l.taskId === task.id && l.turnStep) {
    if (steps.some(p => p.id === l.turnStep)) Object.assign(l, { partId: l.turnStep, prevLastDone: l.stepPrev ?? null });
    delete l.turnStep; delete l.stepPrev; delete l.nextWas; touch(l);
  }
  if (!week || !isRepeating(task)) return;
  week.entries = week.entries.flatMap(e => {
    if (e.taskId !== task.id || e.partId) return [e];
    if (e.done) { const log = data.doneLog.find(l => l.id === e.doneLogId); if (log?.partId) touch(e).partId = log.partId; return [e]; }
    const open = steps.filter(p => manyTurns(task) || !(p.lastDone >= week.weekStart));
    return open.map((p, i) => touch({ ...e, id: i ? newId() : e.id, partId: p.id }));
  });
  week.entries.forEach(e => { if (e.linkedTo && !week.entries.some(x => x.id === e.linkedTo)) delete e.linkedTo; });
  turnKeys(week, task, () => steps.map(p => p.id));
}
// What the week keeps by 'taskId:partId' goes over to the task's new lines.
function turnKeys(week, task, to) {
  const mine = k => k.startsWith(`${task.id}:`);
  if (Array.isArray(week.unfit) && week.unfit.some(mine)) week.unfit = [...week.unfit.filter(k => !mine(k)), ...to().map(id => `${task.id}:${id}`)];
  const old = Object.entries(week.waited || {}).filter(([k]) => mine(k)); if (!old.length) return;
  old.forEach(([k]) => { delete week.waited[k]; }); to().forEach(id => { week.waited[`${task.id}:${id}`] = Math.max(...old.map(x => x[1])); });
}
/* S340 The step a line of such a task stands for, or null: the one it was done with; else the lines still open share out the turns by date. A line left
   out, or missed on a past day, has none: that step is simply next again. Lines of next week's preview carry theirs (e.step, previewData). */
function entryStep(data, e) {
  const task = data.tasks.find(t => t.id === e.taskId); if (!takesTurns(task) || e.partId) return null;
  if (e.done) { const id = data.doneLog.find(l => l.id === e.doneLogId)?.turnStep; return task.turnSteps.find(p => p.id === id) || null; }
  if (e.crossed) return null;
  const week = data.week, id = e.id || e.ids?.[0], today = localDateString(), on = x => x.moveTo || addDays(week.weekStart, x.day), mine = id && week ? week.entries.filter(x => x.taskId === e.taskId) : [];
  if (!mine.some(x => x.id === id)) return task.turnSteps.find(p => p.id === e.step) || nextSteps(task)[0];
  const at = mine.filter(x => !x.done && !x.drop && (x.moveTo ? !moveSettled(data, x) : !x.skipped && on(x) >= today)).sort((a, b) => on(a) < on(b) ? -1 : on(a) > on(b) ? 1 : 0).findIndex(x => x.id === id);
  return at < 0 ? null : nextSteps(task, at + 1)[at];
}
// The step a line is about: its own, or the one whose turn it is.
function lineStepId(data, e) { return e.partId || entryStep(data, e)?.id || null; }

/* S262: more steps from the + on an opened card. rows: [{ name, minutes (null = none) }]; nearDay: the day of the card on This Week.
   The first ones share out the task's lines (followTaskEdit); later ones go beside the steps still open that day, or on every day still
   open for a task that comes several times a week. A repeating task's new step takes the task's last done date, so it comes with the rest. */
function addSteps(data, taskId, rows, nearDay = null) {
  const task = data.tasks.find(t => t.id === taskId);
  if (takesTurns(task)) { task.turnSteps.push(...rows.map(r => touch({ id: newId(), name: r.name, minutes: r.minutes, lastDone: null }))); touch(task); return; }   // S340
  const old = structuredClone(task), last = isRepeating(task) && old.parts.length ? taskLastDone(old) : null;
  const parts = rows.map(r => touch({ id: newId(), name: r.name, minutes: r.minutes, lastDone: last }));
  task.parts.push(...parts); touch(task);
  fitStepMinutes(task);
  followTaskEdit(data, old, task);
  if (!old.parts.length || !data.week) return;
  const open = data.week.entries.filter(e => e.taskId === taskId && e.partId && e.day >= 0 && !e.done && !e.skipped && !e.moveTo).sort((a, b) => a.day - b.day), byDay = new Map(open.map(e => [e.day, e]));
  const beside = manyTurns(task) ? [...byDay.values()] : [byDay.get(nearDay) || open[0]].filter(Boolean);
  for (const e of beside) data.week.entries.push(...parts.map(p => touch({ ...e, id: newId(), partId: p.id })));
}

/* S217 (her answer 2026-12-29: 'If it doesn't fit within my selected time for the week, I would need to know that'): the About
   every tasks and steps that are due this week without a line on it: no room, or no day left that suits them. Not ones that go
   along with a main task, that someone else does, that are kept off every day (a trip), that are new (S225) or can wait (S218) and haven't waited a turn, or that she left out or set for later. */
function notPlanned(data, week) { return stillOpen(data, week).filter(c => c.lastDone || hasWaited(data, c, week.weekStart)); }
// The same with the new ones too, whose first turn can come any time.
function stillOpen(data, week) {
  const end = addDays(week.weekStart, 6), days = [0, 1, 2, 3, 4, 5, 6].filter(d => d >= (week.startDay || 0));
  return planCandidates(data, week.weekStart, week.startDay || 0).filter(c => c.task.kind === 'turn' && !taskHelper(data, c.task) && (!canWait(c.task) || hasWaited(data, c, week.weekStart))
    && (!c.lastDone || (c.lastDone < week.weekStart && addDays(c.lastDone, Math.round(rhythmDays(c.task))) <= end))
    && !activeLinks(data, c.task).some(l => !l.roughly) && days.some(d => dayFits(data, c.task, addDays(week.weekStart, d)))
    && !week.entries.some(e => e.taskId === c.task.id && (e.partId || null) === c.partId) && !aheadLogs(data, week.weekStart, c.task.id, c.partId).length)
    .map(c => ({ ...c, key: `${c.task.id}:${c.partId || ''}` })).sort((a, b) => b.rank - a.rank);
}
// What This Week shows of them: still so now. A task added since the plan was made isn't one of them (a plan from before v304 has no list).
// Also what made room for another task (S245, week.madeRoom), whether or not it can wait.
function leftOver(data) {
  const week = data.week; if (!week) return [];
  // One whose time is only up in the last days of the week is simply next week's (S328): 'a few days off or next week is fine'.
  const late = c => !c.lastDone || soonestTurn(c.task, c.lastDone) < addDays(week.weekStart, 4);
  const out = notPlanned(data, week).filter(c => late(c) && (!week.unfit || week.unfit.includes(c.key)));
  if (!week.madeRoom?.length) return out;
  const made = planCandidates(data, week.weekStart, week.startDay || 0).map(c => ({ ...c, key: `${c.task.id}:${c.partId || ''}` })).filter(c => week.madeRoom.includes(c.key) && !(c.lastDone >= week.weekStart)
    && !out.some(x => x.key === c.key) && !week.entries.some(e => e.taskId === c.task.id && (e.partId || null) === c.partId));
  return [...out, ...made];
}
// The lines that go past her time (entry.past).
function pastTime(data) { return (data.week?.entries || []).filter(e => e.past && !e.done && !e.skipped && !e.picked && entryTask(data, e)); }

// The due and waiting tasks that could go on a date, in that order (shared with replaceChoices).
function waitingFor(data, week, date) {
  return stillOpen(data, week).filter(c => c.minutes && !(c.lastDone && soonestTurn(c.task, c.lastDone) > date) && !activeLinks(data, c.task).length && !data.tasks.some(t => activeLinks(data, t).some(l => !l.roughly && l.taskId === c.task.id)) && dayFits(data, c.task, date) && !outdoorOff(data, c.task, date))
    .map(c => ({ ...c, waited: hasWaited(data, c, week.weekStart) })).sort((a, b) => b.waited - a.waited || !!b.lastDone - !!a.lastDone || b.rank - a.rank || rhythmDays(a.task) - rhythmDays(b.task));
}
/* S238 (her yes 2026-12-30; first built as S226, when it filled by itself): a line ticked before its day, or left out of it, leaves room there. The day says so
   ('40 min open · Fill it') while something due and waiting would fit, and only her tap brings it in: getting ahead may also be for an
   easier day. Late tasks first, then new ones (S225), the more frequent first. Nothing already planned moves.
   Left out: linked tasks and ones others strictly follow (they come with their own plan), and anything the day's kind, trips or Keep apart keep away.
   Returns { minutes: still open, lines: what would come } or null. What came (entry.fills = the id of the ticked line whose room it took) goes again when she unticks that one. */
function freedRoom(data, day, today) {
  const week = data.week; if (!week || day < daysBetween(week.weekStart, today) || day > 6) return null;
  const here = week.entries.filter(e => e.day === day && !e.skipped && entryTask(data, e)), took = e => taskHelper(data, entryTask(data, e)) ? 0 : entryMinutes(data, e);
  // Also what she took off that day with Not this week (S241, her note 2026-12-30 11:08 AM). Without her own day times a re-plan has already given that time away.
  const own = ownTimes(data), gone = week.entries.filter(e => e.day === day && e.skipped && (e.emptied || (own && e.crossed)) && entryTask(data, e));
  const spots = [...here.filter(e => doneBefore(week, e) && (own || !e.refilled)), ...gone].filter(took).map(e => ({ id: e.id, left: took(e) - here.filter(x => x.fills === e.id).reduce((n, x) => n + took(x), 0) }));
  const date = addDays(week.weekStart, day); if (!spots.length || filledByAppointment(data, date, week.nudge)) return null;
  // Without her own day times only the time that came free counts.
  const room = dayRoom(data, date, week.nudge) - spareLoad(data, week, day), minutes = own ? room : Math.min(room, spots.reduce((n, s) => n + s.left, 0));
  const lines = waitingLines(data, day, minutes, today).map(({ minutes: m, ...line }) => { const spot = spots.find(s => s.left > 0) || spots.at(-1); spot.left -= m; return { ...line, fills: spot.id }; });
  return lines.length ? { minutes: Math.round(minutes), lines } : null;
}
// What would fill that many minutes of a day of this week: [{ taskId, partId, day, minutes }].
function waitingLines(data, day, minutes, today) {
  const week = data.week, date = addDays(week.weekStart, day), here = week.entries.filter(e => e.day === day && !e.skipped && entryTask(data, e)), rules = apartRules(data), lines = []; let left = minutes;
  for (const c of minutes > 0 ? waitingFor(data, week, date) : []) {
    const line = { taskId: c.task.id, partId: c.partId, day };
    if (c.minutes > left || [...here, ...lines].some(e => apartClash(rules, e, line))) continue;
    left -= c.minutes; lines.push({ ...line, minutes: c.minutes });
  }
  // Nothing due is waiting (her yes 2026-12-30 10:27 AM): one one-time task without a date that fits, pinned ones first, by the rules of spare time.
  if (!lines.length && minutes > 0) {
    const fit = somedayTasks(data, week.weekStart).filter(t => !taskLastDone(t) && !week.entries.some(e => e.taskId === t.id && !e.done)).sort(somedayOrder)
      .map(t => ({ t, piece: somedayPiece(data, t, today) })).find(({ t, piece }) => piece.minutes && piece.minutes <= minutes && spareFits(data, week, t, day, piece));
    if (fit) lines.push({ taskId: fit.t.id, partId: fit.piece.partId, day, oneTime: true, spare: true, minutes: fit.piece.minutes });
  }
  return lines;
}
/* S390 (Elisabeth's report 2027-01-01 12:34 PM: a visit was deleted, its prep tasks left Saturday, 'But Saturday then did not autofill'): when plans are
   deleted, moved or made shorter, the time they took is filled again in the same step: first what had left that day for them (entry.easedFrom), then what is
   due and waiting, as Fill it does. planTimes = the minutes plans take on each day of this week, asked before the change. */
function planTimes(data) { const week = data.week; return week ? [0, 1, 2, 3, 4, 5, 6].map(d => busyMinutesOn(data, addDays(week.weekStart, d))) : null; }
function fillAfterPlans(data, was, today) {
  const week = data.week; if (!week || !was) return;
  const now = planTimes(data);
  for (let day = Math.max(0, daysBetween(week.weekStart, today)); day < 7; day++) {
    const date = addDays(week.weekStart, day); if (!(now[day] < was[day]) || isTripDay(data, date) || filledByAppointment(data, date, week.nudge)) continue;
    const loadWas = spareLoad(data, week, day), freed = ownTimes(data) ? Infinity : was[day] - now[day], left = () => { const load = spareLoad(data, week, day); return Math.min(dayRoom(data, date, week.nudge) - load, freed - (load - loadWas)); };
    for (const e of week.entries.filter(e => e.easedFrom === date && !e.done && !e.picked && (e.moveTo || (!e.skipped && e.day !== day)) && entryTask(data, e))) {
      if (!week.entries.includes(e) || entryMinutes(data, e) > left() || !dayFits(data, entryTask(data, e), date) || outdoorOff(data, entryTask(data, e), date) || week.entries.some(x => x !== e && x.day === day && !x.skipped && x.taskId === e.taskId && (x.partId || null) === (e.partId || null))) continue;
      const group = [e, ...linkedEntries(week, e.id)];
      if (e.moveTo) { rescheduleEntry(data, e.id, date, today); group.forEach(x => { if (x.soon) delete x.pickedAt; else delete x.picked; }); } else moveEntry(data, e.id, day, today);
      delete e.easedFrom;
    }
    week.entries.push(...waitingLines(data, day, left(), today).map(({ minutes, ...line }) => newEntry(line)));
  }
}
// Inside commitChange: her tap on Fill it.
function fillFreed(d, day, today) { const open = freedRoom(d, day, today); if (open) d.week.entries.push(...open.lines.map(newEntry)); }
// Run by commitChange: a ticked or left out line that is open again takes its room back.
function settleFreed(data) {
  const week = data.week; if (!week) return;
  const open = new Set(week.entries.filter(e => !e.done && !e.skipped).map(e => e.id));
  week.entries = week.entries.filter(e => !(e.fills && open.has(e.fills) && !e.done && !e.skipped && !e.picked && !e.moveTo));
  // S242: ticked on the day it was missed, the step's new line goes; no longer done, it gets one again (missedSteps).
  week.entries.forEach(e => { if (e.done) delete e.passed; });
  week.entries = week.entries.filter(e => !(e.partId && isSpare(e) && !e.passed && entryTask(data, e)?.parts.find(p => p.id === e.partId)?.lastDone && week.entries.some(x => x !== e && x.done && x.taskId === e.taskId && x.partId === e.partId)));
}

/* S220 (her yes 2026-12-29): someday tasks in spare time. Once a week is planned and has time left, up to two one-time tasks with no
   date go on it (entry.spare), each on the emptiest day it fits. Never when something due found no room, in a Busy week, or past a day's or
   the week's time; never on a trip, company, busy or free day. Not ones on a to-do list, someone else's, or without minutes (the app can't tell if those fit).
   One she doesn't get to isn't carried along: its day goes by, it is without a date again, and the others go first
   (task.offered = the first day of the last week it was in and not done). Once she picks a day for it, it is hers like any dated task. */
/* Pinned ones (S233, her ask 2026-12-30; task.pinTop) go before all others and keep that place until done or unpinned; with more than
   there is room for they take turns among themselves. A pin is her own word for it, so it counts for one on a to-do list or with 0 minutes too. */
const SPARE_TASKS = 2;
const isSpare = e => !!e.spare && !e.done && !e.skipped;
// Steps she put on a day after this week (S235): they wait for it, and the ones after them too.
function stepsLater(data, task, weekStart) { return (data.week?.entries || []).filter(e => e.taskId === task.id && e.partId && !e.drop && e.moveTo > addDays(weekStart, 6) && !e.done && !moveSettled(data, e)).map(e => e.partId); }
function somedayTasks(data, weekStart) {
  const listed = new Set((data.todoLists || []).flatMap(l => l.taskIds || []));
  return data.tasks.filter(t => !isRepeating(t) && !t.paused && !t.dueDate && !taskHelper(data, t) && (t.pinTop || (taskMinutes(t) && !listed.has(t.id))) && !(t.offered >= weekStart)
    && (!taskLastDone(t) || !!doneAheadSpare(data, t.id, weekStart))
    && !stepsLater(data, t, weekStart).some(id => !inARow(data, t, weekStart) || id === t.parts.find(p => !p.lastDone)?.id));
}
// One ticked on Next week keeps its place there until the end, so the others stay as they are (as in S152).
function doneAheadSpare(data, taskId, weekStart) { return data.doneLog.find(l => l.spare && l.taskId === taskId && l.forDate >= weekStart && l.forDate <= addDays(weekStart, 6)); }
// The minutes already on a day of a week: its tasks, daily ones she counts, appointments, prep, and turns done ahead (their room stays theirs).
// tasksOnly: without appointments, visits and prep, which take a day's room but not the week's learned total (as in fillWeek).
function spareLoad(data, week, day, tasksOnly = false) {
  const date = addDays(week.weekStart, day), there = week.entries.filter(e => e.day === day && !e.skipped && entryTask(data, e)), hers = id => { const t = data.tasks.find(x => x.id === id); return t && !taskHelper(data, t); };
  const ahead = data.doneLog.filter(l => l.forDate === date && !l.spare && hers(l.taskId) && !there.some(e => e.taskId === l.taskId && (e.partId || null) === (l.partId || null)));
  return (tasksOnly ? 0 : busyMinutesOn(data, date, false)) + dailyLoad(data, date) + week.entries.filter(e => timeDay(week, e) === day && !e.skipped && entryTask(data, e) && hers(e.taskId)).reduce((n, e) => n + entryMinutes(data, e), 0)
    + ahead.reduce((n, l) => n + entryMinutes(data, l), 0);
}
/* S235 (her yes 2026-12-30: 'Is there a way for the app to catch stuff like that in general?'): a task longer than any of her days never
   finds room by itself, so its row says so, and Split it up makes steps of it that do fit. */
// The most time a day of hers has, by her usual week: not for one busy or free date, a trip or a visit. Without her own day times, a whole week's.
function longestDay(data, task, today) {
  if (!ownTimes(data)) return usualBudget(data, weekStartOf(today, firstWeekday(data)));
  const usual = { ...data, events: [], settings: { ...data.settings, dayKinds: { ...data.settings.dayKinds, dates: {} }, holidays: { none: true } } }, once = !isRepeating(task);
  return Math.floor(Math.max(0, ...[0, 1, 2, 3, 4, 5, 6].map(k => addDays(today, k)).filter(d => once ? dayKindOn(usual, d) !== 'busy' : taskDays(task).includes(weekdayOf(d))).map(d => dayRoom(usual, d) - dailyLoad(usual, d))));
}
// Whether the app picks the day itself: not for set days and dates, daily tasks, one that goes along with another, or one that only sits on a to-do list.
function appPicksDay(data, task) {
  if (task.paused || taskHelper(data, task)) return false;
  if (isRepeating(task)) return task.kind === 'turn' && !activeLinks(data, task).some(l => !l.roughly);
  return !taskLastDone(task) && !oneTimeDate(data, task) && (!!task.pinTop || !(data.todoLists || []).some(l => (l.taskIds || []).includes(task.id)));
}
// Its pieces that are longer than that: [{ partId, minutes }], the task itself (partId null) or those of its steps.
function longPieces(data, task, today) {
  if (!appPicksDay(data, task)) return [];
  const pieces = task.parts.length ? task.parts.filter(p => isRepeating(task) || !p.lastDone).map(p => ({ partId: p.id, minutes: partMinutes(task, p) })) : [{ partId: null, minutes: taskMinutes(task) }];
  if (!pieces.some(x => x.minutes > MIN_PART)) return [];
  const most = longestDay(data, task, today); return most > 0 ? pieces.filter(x => x.minutes > most) : [];
}
const longWords = data => `Too long for your ${ownTimes(data) ? 'days' : 'week'}`;
function longNote(data, task, today) { return longPieces(data, task, today).length ? longWords(data) : ''; }
const PART_MINUTES = 60, MIN_PART = 15;   // Split it up makes parts of an hour at most; days shorter than a quarter of an hour can't be split for
function canSplit(data, task, today) { return !takesTurns(task) && longPieces(data, task, today).length > 0 && longestDay(data, task, today) >= MIN_PART; }
// 120 = 60 + 60, 130 = 45 + 45 + 40: even parts in steps of 5 minutes, the last one takes what is left.
function splitMinutes(total, most) {
  const cap = Math.min(PART_MINUTES, most), n = Math.ceil(total / cap), each = Math.ceil(total / n / 5) * 5, last = total - each * (n - 1);
  return each <= cap && last > 0 ? [...Array(n - 1).fill(each), last] : Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
}
// What the opened task says about it.
function longText(data, task, today) {
  if (!longPieces(data, task, today).length) return '';
  const most = longestDay(data, task, today), once = !isRepeating(task), some = !once && taskDays(task).length < 7;
  const why = !ownTimes(data) ? `Your week has time for about ${most} minutes.` : some ? `The days it can go on have time for ${most} minutes at most.` : `Your longest day has time for ${most} minutes.`;
  const split = canSplit(data, task, today) ? ` Split it up, and the app plans ${!once ? 'each part on its own' : 'its parts one after another'}.` : '';
  return why + split + (once ? ` ${split ? 'Or tap' : 'Tap'} Schedule to pick a day yourself.` : '');
}
/* Split it up (inside a commitChange draft): steps named Part 1, Part 2; a step that is too long itself becomes 'Name, part 1' and so on. The
   first part keeps the step's id, so what is linked to it stays. A repeating task's open lines this week make way for the parts. */
function splitTask(d, taskId, today) {
  const task = d.tasks.find(t => t.id === taskId); if (!task || !canSplit(d, task, today)) return;
  const old = JSON.parse(JSON.stringify(task)), long = longPieces(d, task, today).map(x => x.partId), most = longestDay(d, task, today);
  const made = (name, total, last, id) => splitMinutes(total, most).map((minutes, i) => touch({ ...(task.parts.find(p => p.id === id) || {}), id: i || !id ? newId() : id, name: name ? `${name}, part ${i + 1}` : `Part ${i + 1}`, minutes, lastDone: last }));
  task.parts = !task.parts.length ? made('', task.minutes, task.lastDone, null)
    : task.parts.map(p => ({ ...p, minutes: partMinutes(old, p) })).flatMap(p => long.includes(p.id) ? made(p.name, p.minutes, p.lastDone, p.id) : [p]);
  task.minutes = taskMinutes(task); delete task.timedRuns; touch(task);
  if (!isRepeating(task)) task.bySteps = true;
  followTaskEdit(d, old, task);
  const week = d.week; if (!week || week.weekStart !== weekStartOf(today, firstWeekday(d))) return;
  const todayIdx = daysBetween(week.weekStart, today);
  takeOut(week, week.entries.filter(e => e.taskId === taskId && !e.done && !e.skipped && !e.picked && (e.spare || (isRepeating(task) && e.day >= todayIdx))));
  if (!isRepeating(task)) return;
  addTurns(d, task, today);
  if (week.unfit) week.unfit = [...new Set([...week.unfit, ...notPlanned(d, week).filter(c => c.task.id === taskId).map(c => c.key)])];   // a part with no room this week is listed there
}
// Whether a one-time task's steps are planned one at a time: after Split it up, or when all of it together would never fit.
function goesBySteps(data, task, today) { return !isRepeating(task) && task.parts.length > 0 && (!!task.bySteps || taskMinutes(task) > (longestDay(data, task, today) || Infinity)); }
// What of a task without a date goes into spare time: its next step, or all of it.
function somedayPiece(data, task, today) {
  const p = goesBySteps(data, task, today) && task.parts.find(x => !x.lastDone);
  return p ? { partId: p.id, minutes: partMinutes(task, p) } : { partId: null, minutes: turnMinutes(task) };
}
// Which steps of a one-time task were ticked ahead for a week: they keep their place, so the others stay where they are.
function aheadSteps(data, task, weekStart) { return data.doneLog.filter(l => l.spare && l.taskId === task.id && l.forDate >= weekStart && l.forDate <= addDays(weekStart, 6)).map(l => l.partId || null); }
/* S242, S252 (her asks 2026-12-30: 'get all of their steps scheduled consecutively', 'whether or not the task is pinned'): a one-time task that
   goes by steps gets them all, one after another (placeSteps), and is finished before another one-time task has a turn, unless that one is pinned. */
function inARow(data, task, weekStart) { return !isRepeating(task) && (goesBySteps(data, task, weekStart) || aheadSteps(data, task, weekStart).some(Boolean)); }
// Whether a day can take one. Without her own day times a task longer than a plain day may have an empty day to itself.
function spareFits(data, week, task, day, piece = { partId: null, minutes: taskMinutes(task) }) {
  const date = addDays(week.weekStart, day), load = spareLoad(data, week, day), m = piece.minutes, rules = apartRules(data);
  if (!dayFits(data, task, date) || outdoorOff(data, task, date) || dayKindOn(data, date) === 'busy' || isTripDay(data, date) || rangeOn(data, date, 'company') || holidaysOn(data, date).length) return false;
  if (week.entries.some(e => e.day === day && !e.skipped && apartClash(rules, e, { taskId: task.id, partId: piece.partId }))) return false;
  return load + m <= dayRoom(data, date, week.nudge) || (!ownTimes(data) && !load);
}
// Whether something due has no line on the week: then there is no spare time, whether or not This Week lists it (leftOver).
function dueWithoutRoom(data, week, from) {
  return planCandidates(data, week.weekStart, from).some(c => c.task.kind === 'turn' && c.rank >= RANK_FLOOR && !taskHelper(data, c.task) && !activeLinks(data, c.task).some(l => !l.roughly)
    && [0, 1, 2, 3, 4, 5, 6].some(d => d >= from && dayFits(data, c.task, addDays(week.weekStart, d)))
    && !week.entries.some(e => e.taskId === c.task.id && (e.partId || null) === c.partId) && !aheadLogs(data, week.weekStart, c.task.id, c.partId).length);
}
// The week's own time that is left from a day on, for when she has no time set for each day.
function spareLeft(data, week, days) {
  return ownTimes(data) ? Infinity : week.budget * days.reduce((n, d) => n + dayWeight(data, addDays(week.weekStart, d)), 0) / 7 - days.reduce((n, d) => n + spareLoad(data, week, d, true), 0);
}
// A task's lines on a week, and steps left out of it on Next week (S185), which land when it starts.
function spareLines(data, week, task) {
  const end = addDays(week.weekStart, 6), dropped = data.week && data.week !== week ? data.week.entries.filter(e => e.drop && e.moveTo >= week.weekStart && e.moveTo <= end) : [];
  return [...week.entries, ...dropped].filter(e => e.taskId === task.id && !(e.ahead && e.forDate > end) && !(e.drop && e.moveTo > end));
}
/* S242: puts the steps still to do on the next days with room, in order: one a day, and more on the last such day when the week has no other.
   What doesn't fit goes on in the next week. A step missed on an earlier day gets a new line; one with a line (hers, done, or left out) keeps it.
   Regular tasks are there already, so a full day is passed over. days: the ones it may use. old: lines to use again, by step (settleSteps).
   Returns { added, rest: some step found no place, last: the day of the last one }. */
function placeSteps(data, week, task, days, old = new Map()) {
  const from = days[0], logs = aheadSteps(data, task, week.weekStart), at = id => task.parts.findIndex(p => p.id === id), added = [];
  const lines = spareLines(data, week, task).filter(e => e.done || e.skipped || e.day >= from), live = lines.filter(e => !e.skipped);
  if (lines.some(e => !e.partId)) return { added, rest: false, last: -1 };
  const later = stepsLater(data, task, week.weekStart); let left = spareLeft(data, week, days), rest = false, wait = false;
  task.parts.forEach((p, i) => {
    if (later.includes(p.id)) wait = true;
    if (wait || rest || (p.lastDone && !logs.includes(p.id)) || lines.some(e => e.partId === p.id)) return;
    const piece = { partId: p.id, minutes: partMinutes(task, p) }, on = [...live, ...added], before = Math.max(-1, ...on.filter(e => at(e.partId) < i).map(e => timeDay(week, e))), after = Math.min(7, ...live.filter(e => !e.done && at(e.partId) > i).map(e => e.day));
    const fit = days.filter(d => d >= before && piece.minutes <= left && spareFits(data, week, task, d, piece)), free = fit.filter(d => !on.some(e => timeDay(week, e) === d));
    const day = [free.find(d => d < after), fit.find(d => d <= after), free[0]].find(d => d !== undefined); if (day === undefined) { rest = true; return; }
    const was = old.get(p.id), e = was ? (was.day === day ? was : touch(Object.assign(was, { day }))) : newEntry({ taskId: task.id, partId: p.id, day, oneTime: true, spare: true });
    week.entries.push(e); added.push(e); left -= piece.minutes; if (logs.includes(p.id)) e.held = true;
  });
  return { added, rest, last: Math.max(-1, ...[...live, ...added].map(e => timeDay(week, e))) };
}
// Lays the open steps of one out again from a day on: after a step was missed, or when a day has no room left for its step.
function settleSteps(data, week, task, from) {
  const mine = week.entries.filter(e => e.taskId === task.id && e.partId && isSpare(e) && e.day >= from);
  week.entries = week.entries.filter(e => !mine.includes(e));
  placeSteps(data, week, task, [0, 1, 2, 3, 4, 5, 6].filter(d => d >= from), new Map(mine.map(e => [e.partId, e])));
  week.entries = week.entries.filter(e => !e.held);
}
// She put a step on a day of her own: the ones after it that the app planned before that day go on after it.
function followStep(data, task, partId, day, today) {
  const week = data.week, from = Math.max(0, daysBetween(week.weekStart, today)), at = id => task.parts.findIndex(p => p.id === id);
  if (partId && inARow(data, task, week.weekStart) && week.entries.some(e => e.taskId === task.id && isSpare(e) && e.day >= from && e.day < day && at(e.partId) > at(partId))) settleSteps(data, week, task, from);
}
/* On a new day: a step that wasn't done goes on the next day with room, and the ones after it move along. Once for each missed
   line (entry.passed), so a week without room for it stays as it is. */
function missedSteps(data, today) {
  const week = data.week, from = daysBetween(week.weekStart, today), late = week.entries.filter(e => e.partId && isSpare(e) && !e.passed && e.day < from && entryTask(data, e));
  for (const e of late) touch(e).passed = true;
  for (const t of new Set(late.map(e => entryTask(data, e)))) if (inARow(data, t, week.weekStart) && !t.paused && !t.dueDate && late.some(e => e.taskId === t.id && !t.parts.find(p => p.id === e.partId)?.lastDone)) settleSteps(data, week, t, from);
  return late.length > 0;
}
// Puts them on a week that was just planned, from day `from` on. data: may still hold the week before (previewNextWeek).
function placeSpare(data, week, from) {
  if (week.nudge === 'busy' || week.entries.some(e => e.past && !e.done && !e.skipped) || dueWithoutRoom(data, week, from)) return;
  const days = [0, 1, 2, 3, 4, 5, 6].filter(d => d >= from), weight = d => dayWeight(data, addDays(week.weekStart, d));
  const had = new Set(week.entries.filter(e => e.spare && e.done).map(e => e.taskId));   // at most SPARE_TASKS tasks in a week, however many steps
  const pool = somedayTasks(data, week.weekStart).map((t, i) => ({ t, i })).sort((a, b) => somedayOrder(a.t, b.t) || a.i - b.i).map(x => x.t);
  let start = from;
  for (const t of pool) {
    if (!had.has(t.id) && had.size >= SPARE_TASKS) continue;
    if (inARow(data, t, week.weekStart)) {
      const { added, rest, last } = placeSteps(data, week, t, days.filter(d => d >= start)); if (added.length) had.add(t.id);
      if (rest && last >= 0) break;   // it goes on next week, before any other
      start = Math.max(start, Math.min(6, last + 1)); continue;
    }
    const piece = { partId: null, minutes: turnMinutes(t) }; if (spareLines(data, week, t).length || piece.minutes > spareLeft(data, week, days)) continue;
    const full = d => spareLoad(data, week, d) / weight(d), day = days.filter(d => spareFits(data, week, t, d, piece)).reduce((a, d) => a < 0 || full(d) < full(a) ? d : a, -1); if (day < 0) continue;
    week.entries.push(newEntry({ taskId: t.id, day, oneTime: true, spare: true, ...(aheadSteps(data, t, week.weekStart).length ? { held: true } : {}) })); had.add(t.id);
  }
  week.entries = week.entries.filter(e => !e.held);
}
// After tasks were carried onto today, or an appointment, trip or visit was added: one whose day has no room left moves to another day, or waits for a later week.
function settleSpare(data, today) {
  const week = data.week, from = Math.max(0, daysBetween(week.weekStart, today));
  for (const e of week.entries.filter(x => isSpare(x) && x.day >= from && entryTask(data, x))) {
    if (!week.entries.includes(e) || data.tasks.find(t => t.id === e.taskId)?.cook?.picks.length) continue;   // recipes picked for it: the shopping goes by its day (S371)
    const at = week.entries.indexOf(e), rest = { ...week, entries: week.entries.filter(x => x !== e) }, task = entryTask(data, e), piece = { partId: e.partId || null, minutes: entryMinutes(data, e) }; if (spareFits(data, rest, task, e.day, piece)) continue;
    if (e.partId && inARow(data, task, week.weekStart)) { settleSteps(data, week, task, from); continue; }
    const day = [0, 1, 2, 3, 4, 5, 6].filter(d => d >= from && spareFits(data, rest, task, d, piece)).sort((a, b) => spareLoad(data, rest, a) - spareLoad(data, rest, b) || a - b)[0];
    if (day === undefined) week.entries.splice(at, 1); else touch(e).day = day;
  }
}
// Pinned ones first, then one with a step done already (S242), then the one that has waited longest for a turn.
function somedayOrder(a, b) {
  const begun = t => t.parts.some(p => p.lastDone); if (!a.pinTop === !b.pinTop && begun(a) && begun(b)) return 0;
  return !!b.pinTop - !!a.pinTop || begun(b) - begun(a) || (a.offered || '').localeCompare(b.offered || '');
}
// Which tasks can be pinned: one-time, no date, still to do. (One she gives a date keeps its pin for when the date is taken off again.)
function canPin(data, task) { return !!task && !isRepeating(task) && !task.paused && !taskLastDone(task) && !oneTimeDate(data, task); }
// What the opened task says about its pin. (One that is too long says that instead: longText.)
function pinText(data, task, today) {
  if (longPieces(data, task, today).length) return '';
  if (!task.pinTop || !canPin(data, task)) return '';
  if (taskHelper(data, task)) return `Pinned, but the app only fits in your own tasks. Tap Schedule to pick a day for ${helperName(data, task)}.`;
  if (taskMinutes(task) && !longestDay(data, task, today)) return 'Pinned, but none of your days has time for it. Tap Schedule to pick a day yourself.';
  return 'Pinned: goes first when a week has time left.';
}
// When a week is over, the ones not done go to the back of the line.
function sparePassed(data, week) {
  for (const e of week.entries) if (e.spare && !e.done) { const t = data.tasks.find(x => x.id === e.taskId); if (t && !(t.offered >= week.weekStart)) touch(t).offered = week.weekStart; }
}

// Turns done ahead or left out are taken out last, after keeping tasks apart, so taking one out never moves another. whole: they stay in, for previewNextWeek.
function makeWeekPlan(data, today, nudge = null, whole = false) {
  const first = firstWeekday(data), weekStart = weekStartOf(today, first), startDay = dayIndex(today, first);
  const budget = Math.round(usualBudget(data, weekStart) * (NUDGE[nudge] || 1));
  // A turn of this new week that was moved to a day in the old one and is still open carries over (carryIntoWeek), so its own day stays free.
  const early = data.week?.weekStart < weekStart ? data.week.entries.filter(e => !e.moveTo && !e.skipped && !e.done && e.forDate >= weekStart && carriesOver(data, e)).map(e => ({ ...e, skipped: true, moveTo: e.forDate })) : [];
  // A moved line ticked under Coming up, or left out of next week, still holds its own turn, so that turn doesn't come back.
  const ticked = (data.week?.entries || []).filter(e => e.moveTo && (e.drop ? !ownDrop(e) : data.doneLog.some(l => l.id === e.doneBy)));
  const week = apartWeek(data, { id: newId(), weekStart, startDay, budget, nudge, entries: fillWeek(data, weekStart, startDay, budget, [...waitingMoves(data), ...ticked, ...early], nudge, null, true), waited: waitedNow(data, weekStart), turnsKept: true, changedAt: Date.now() }, today);
  week.entries.forEach(e => { if (!e.afterAway) delete e.forDate; });   // a line kept apart from another stands for the day it is on now
  week.unfit = notPlanned(data, week).map(c => c.key);
  return whole ? week : takeOut(week, turnsGone(data, weekStart, startDay, week.entries));
}

// Re-plan the days still ahead (today on): done entries and scheduled one-time tasks stay.
function replanWeek(data, week, today, nudge = week.nudge) {
  const todayIdx = daysBetween(week.weekStart, today); week.entries.forEach(e => { delete e.emptied; if (doneBefore(week, e)) e.refilled = true; });
  const base = Math.round(usualBudget(data, week.weekStart) * (NUDGE[nudge] || 1));
  // 'Not this week' sticks through a re-plan, and so does a carried-over task still waiting (D20: it stays until done).
  // A day she picked with Reschedule stays too (also one of a task that comes every few days: its other turns keep their distance, S328).
  const chosen = e => { const t = (e.picked || e.soon) && entryTask(data, e); return !!t && (e.added || e.soon || FIXED_KINDS.includes(t.kind) || t.kind === 'turn'); };
  const keep = week.entries.filter(e => e.done || (e.oneTime && !e.spare) || e.skipped || chosen(e) || e.day < todayIdx || (e.late && carriesOver(data, e)));
  // A missed Roughly task (D20) stays on its past day but can be picked again.
  const missed = e => !e.done && !e.skipped && e.day < todayIdx && !carriesOver(data, e);
  const fresh = fillWeek(data, week.weekStart, todayIdx, base, keep.filter(e => !missed(e)), nudge);
  const next = { ...week, budget: base, nudge, entries: [...keep, ...fresh], shifted: undefined, changedAt: Date.now() }, d = { ...data, week: next };
  settleApart(d, today, e => fresh.includes(e)); next.unfit = notPlanned(d, next).map(c => c.key); placeSpare(d, next, Math.max(0, todayIdx)); return next;
}

/* D20 (her rule 2026-12-21): an undone task that isn't scheduled Roughly (Set days, Exact date, one-time), or is marked
   'Must get done' (S135), stays on her
   list: from a past day it moves to today, also across into a new week, until done. A missed Roughly task stays on its
   past day and goes back into the pool: Re-plan and the next week pick it again by how overdue it is. Every day tasks
   aren't week entries, so they never carry. When the moved entry's task is already on today's list, the two merge. */
function carriesOver(data, entry) {
  const task = entryTask(data, entry); if (!task || task.paused || entry.spare) return false;
  return !!entry.oneTime || !!entry.soon || !isRepeating(task) || FIXED_KINDS.includes(task.kind) || mustDo(task);
}
function waitingEntry(data, e, todayIdx) { return !e.done && !e.skipped && e.day < todayIdx && carriesOver(data, e); }
function rollForward(data, week, today) {
  const todayIdx = daysBetween(week.weekStart, today);
  let moved = false;
  for (const e of [...week.entries]) {
    if (!waitingEntry(data, e, todayIdx)) continue;
    const twin = week.entries.find(x => x !== e && x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && x.day === todayIdx && !x.skipped);
    const missed = [...(e.missed || []), addDays(week.weekStart, e.day)];
    if (twin) { twin.missed = [...new Set([...(twin.missed || []), ...missed])]; week.entries.splice(week.entries.indexOf(e), 1); if (mustDo(entryTask(data, e)) || e.soon) twin.late = true; if (e.soon) twin.soon = true; } else {
      if (mustDo(entryTask(data, e))) delete e.linkedTo;   // it waits on today by itself now
      keepTurn(week, e); e.missed = missed; e.day = todayIdx; e.carried = true; e.late = true; e.changedAt = Date.now();
    }
    moved = true;
  }
  return moved;
}
// Last week's undone carry-over tasks, put on today in the new week (merged with any plan entry for the same task today;
// a one-time task already planned anywhere this week isn't added twice).
function carryIntoWeek(data, oldWeek, week, today) {
  const todayIdx = daysBetween(week.weekStart, today);
  // One-time tasks marked Not this week before 2026-12-25 have no return date yet.
  oldWeek.entries.forEach(e => { const t = entryTask(data, e); if (e.skipped && !e.moveTo && !e.spare && t && !isRepeating(t)) setAside(oldWeek, e, addDays(oldWeek.weekStart, 6)); });
  landMoved(data, oldWeek.entries, week, today);
  // Set aside for a date after this new week too: it keeps waiting.
  for (const e of oldWeek.entries) if (e.moveTo && e.moveTo > addDays(week.weekStart, 6) && !moveSettled(data, e)) week.entries.push({ ...e, day: 0, linkedTo: null });
  for (const e of oldWeek.entries) {
    if (e.done || e.skipped || !carriesOver(data, e)) continue;
    const same = x => x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && !x.skipped;
    // A missed 'Must get done' task is this week's one too: its spot moves to today (on a day the task stays off, it keeps the spot it has).
    const spot = (mustDo(entryTask(data, e)) || e.soon) && week.entries.filter(x => same(x) && !x.done).sort((a, b) => a.day - b.day)[0];
    if (spot) {
      if (spot.day !== todayIdx && keptOff(data, entryTask(data, e), today)) continue;
      moveEntry(data, spot.id, todayIdx, today); Object.assign(spot, { carried: true, late: true, ...(e.soon ? { soon: true } : {}) }); delete spot.linkedTo; continue;
    }
    if (week.entries.some(x => same(x) && (x.day === todayIdx || e.oneTime || x.oneTime))) continue;
    week.entries.push({ ...e, id: newId(), forDate: e.forDate || addDays(oldWeek.weekStart, e.day), day: todayIdx, carried: true, late: true, changedAt: Date.now() });
  }
}

/* 'Spread these out' on Today (her go 2026-12-23): offered when missed tasks (entry.carried) have piled up. She picks which
   of today's tasks go (her ask 2026-12-28, S168); the rest stay. The picked ones go on the next three days, biggest first,
   each on the emptiest day for its kind; never onto a day off, a trip or company day the task stays off, or a day that
   already has the same task. They move like Reschedule (rescheduleEntry), with the tasks strictly linked to them. */
const SPREAD_AHEAD = 3, SPREAD_MIN = 3;
function openToday(data, today) {
  const week = data.week, todayIdx = week ? daysBetween(week.weekStart, today) : 0;
  return week ? week.entries.filter(e => e.day === todayIdx && !e.done && !e.skipped && entryTask(data, e)) : [];
}
// The lines she can pick from: a task that goes along with another one on today isn't a line of its own.
function spreadChoices(data, today) { const open = openToday(data, today); return open.filter(e => !(e.linkedTo && open.some(x => x.id === e.linkedTo))); }
// Where the picked lines (ids) would go: [{ id, date }], date null = none of the next three days suits it, so it stays.
// chosen: { id: date } for days she set herself (S169); any later date is fine, and the others are placed around them.
function spreadPlan(data, today, ids, chosen = {}) {
  const week = data.week, picks = spreadChoices(data, today).filter(e => ids.includes(e.id)); if (!picks.length) return [];
  const todayIdx = daysBetween(week.weekStart, today), own = e => !taskHelper(data, entryTask(data, e));
  const preview = todayIdx + SPREAD_AHEAD > 6 ? previewNextWeek(data, today) : null, days = [];
  for (let k = 1; k <= SPREAD_AHEAD; k++) {
    const date = addDays(today, k), day = todayIdx + k, w = dayWeight(data, date);
    if (!w) continue;
    const there = (day <= 6 ? week.entries.filter(e => e.day === day && !e.skipped) : preview.entries.filter(e => e.day === day - 7 && !e.skipped)).filter(e => entryTask(data, e));
    days.push({ day, date, w, there, has: new Set(there.map(e => `${e.taskId}:${e.partId || ''}`)), load: busyMinutesOn(data, date, false) + dailyLoad(data, date) + there.filter(e => own(e) && !(day <= 6 && doneBefore(week, e))).reduce((n, e) => n + entryMinutes(data, e), 0) });
  }
  const rules = apartRules(data);
  for (const e of picks) { const d = days.find(x => x.date === chosen[e.id]); if (d) { d.load += own(e) ? entryMinutes(data, e) : 0; d.there.push(e); d.has.add(`${e.taskId}:${e.partId || ''}`); } }
  return picks.map(e => ({ e, m: own(e) ? entryMinutes(data, e) : 0 })).sort((a, b) => b.m - a.m).map(({ e, m }) => {
    if (chosen[e.id]) return { id: e.id, date: chosen[e.id] };
    const key = `${e.taskId}:${e.partId || ''}`;
    // A 'Must get done' task stays in this week, on its picked days.
    const task = entryTask(data, e), may = d => !d.has.has(key) && !d.there.some(x => apartClash(rules, x, e)) && !keptOff(data, task, d.date) && (!mustDo(task) || (d.day <= 6 && allowedOn(task, weekdayOf(d.date))));
    const can = days.filter(may), fine = can.filter(d => !outdoorOff(data, task, d.date));
    const best = (fine.length ? fine : can).reduce((a, b) => !a || (b.load + m) / b.w < (a.load + m) / a.w ? b : a, null);
    if (best) { best.load += m; best.there.push(e); }
    return { id: e.id, date: best ? best.date : null };
  });
}
// Offered until she has used it that day (week.spreadOn), so what she left on today isn't asked about again.
function canSpread(data, today) {
  if (!data.week || data.week.spreadOn === today) return false;
  const open = openToday(data, today).filter(e => !taskHelper(data, entryTask(data, e)) && entryMinutes(data, e));   // a 0-minute task doesn't crowd today
  if (open.length < SPREAD_MIN || open.filter(e => e.carried && !(e.linkedTo && open.some(x => x.id === e.linkedTo))).length < 2) return false;
  return spreadChoices(data, today).some(e => spreadPlan(data, today, [e.id])[0].date);
}
// Inside a commitChange draft. Returns how many left today.
function spreadToday(data, today, ids, chosen = {}) {
  const plan = spreadPlan(data, today, ids, chosen).filter(x => x.date);
  for (const { id, date } of plan) if (data.week.entries.some(e => e.id === id)) rescheduleEntry(data, id, date, today);
  if (plan.length) data.week.spreadOn = today;
  return plan.length;
}
/* S232, S236 (her asks 2026-12-30): Change task. What the app would put in the place of lines left out of `day`, the closest in length first (S247):
   [{ taskId, partId, minutes, lastDone }]. after: the data with those lines left out already. As long: first what is due and waiting (waitingFor;
   one missed earlier this week counts, as in a re-plan), then one-time tasks without a date. Each fits the time that came free, or what the day has room for. */
function replaceChoices(data, after, ids, day, today) {
  // S247 (her ask 2026-12-30: 'always pull a task that takes a similar amount of time before moving on to other times'): her time groups, the replaced
  // task's own first, then the nearest; in a group the closest in minutes. As close: the order above.
  const size = data.week.entries.filter(e => ids.includes(e.id)).reduce((n, e) => n + entryMinutes(data, e), 0), at = m => TIME_GROUPS.findIndex(g => g[0] === timeGroup(m));
  const nearest = (a, b) => size ? Math.abs(at(a.minutes) - at(size)) - Math.abs(at(b.minutes) - at(size)) || Math.abs(a.minutes - size) - Math.abs(b.minutes - size) : 0;
  const week = after.week, from = daysBetween(week.weekStart, today), date = addDays(week.weekStart, day);
  if (day < from || filledByAppointment(after, date, week.nudge)) return [];
  const load = spareLoad(after, week, day), freed = spareLoad(data, data.week, day) - load, rules = apartRules(after), gone = new Set(data.week.entries.filter(e => ids.includes(e.id)).map(e => e.taskId));
  const open = { ...week, entries: week.entries.filter(e => e.done || e.skipped || e.day >= from || carriesOver(after, e)) };
  const someday = isTripDay(after, date) || rangeOn(after, date, 'company') || holidaysOn(after, date).length ? [] : somedayTasks(after, week.weekStart).filter(t => !taskLastDone(t) && dayFits(after, t, date) && !outdoorOff(after, t, date) && !week.entries.some(e => e.taskId === t.id));
  return [...waitingFor(after, open, date), ...someday.sort(somedayOrder).map(t => ({ task: t, ...somedayPiece(after, t, today), lastDone: null }))]
    .filter(c => !gone.has(c.task.id) && (c.minutes <= freed || load + c.minutes <= dayRoom(after, date, week.nudge)) && !week.entries.some(e => e.day === day && !e.skipped && apartClash(rules, e, { taskId: c.task.id, partId: c.partId })))
    .sort(nearest).map(c => ({ taskId: c.task.id, partId: c.partId, minutes: c.minutes, lastDone: c.lastDone }));
}
/* Puts the picked task (or step) on that day (inside a commitChange draft). One already on another day of this week, or missed or set for
   later, moves there; else it gets a turn of its own, and its other days stay. She picked it, so it stays through a re-plan. */
// One replacement or several (S266). Twice: placing one can pull along another that is linked to it.
function placeAll(choice, place) { const list = [].concat(choice); list.forEach(place); if (list.length > 1) list.forEach(place); }
function placeReplacement(d, choice, day, today) {
  const week = d.week, task = d.tasks.find(t => t.id === choice.taskId), date = addDays(week.weekStart, day);
  if (!isRepeating(task)) { if (choice.partId) setStepDate(d, touch(task), choice.partId, date, today); else setOneTimeDate(d, touch(task), date, today); return; }
  if (week.entries.some(e => e.taskId === task.id && (e.partId || null) === (choice.partId || null) && e.day === day && !e.skipped)) return;   // it came along with another pick
  const line = openLines(d, choice.taskId, choice.partId, day)[0];
  if (line) rescheduleEntry(d, line.id, date, today); else scheduleTurn(d, task.id, date, today, [choice.partId]);
}
// Its lines still to do on other days than `day`: this week's coming ones first, then missed ones, then one waiting for a later date.
function openLines(data, taskId, partId, day) {
  const from = e => e.moveTo ? 20 : e.day < day ? 10 - e.day : e.day - 7, task = data.tasks.find(t => t.id === taskId);
  return data.week.entries.filter(e => e.taskId === taskId && (e.partId || null) === (partId || null) && !e.done && !e.drop && (e.moveTo ? !manyTurns(task) && !moveSettled(data, e) : !e.skipped && e.day !== day)).sort((a, b) => from(a) - from(b));
}
// Change task's groups, by how long a task takes (S240, her idea 2026-12-30): [id, title, most minutes]. One without minutes has its own, last.
const TIME_GROUPS = [['5', '5 minutes or less', 5], ['15', '6 to 15 minutes', 15], ['30', '16 to 30 minutes', 30], ['60', '31 to 60 minutes', 60], ['more', 'Over an hour', Infinity], ['none', 'No time set', 0]];
function timeGroup(minutes) { return minutes ? TIME_GROUPS.find(g => minutes <= g[2])[0] : 'none'; }
// The group that opens first: the one for these minutes, or the nearest that has tasks (the shorter one of two as near).
function openTimeGroup(choices, minutes) {
  const at = id => TIME_GROUPS.findIndex(g => g[0] === id), want = at(timeGroup(minutes)), far = id => id === 'none' && want !== at('none') ? 99 : Math.abs(at(id) - want);
  return choices.map(c => timeGroup(c.minutes)).sort((a, b) => far(a) - far(b) || at(a) - at(b))[0];
}
// Everything she can pick herself instead: each task, or each step of a repeating one, that isn't on that day already. Daily, paused and finished ones aren't there.
// A one-time task that goes by steps (S235) is there with its next one.
function pickChoices(data, day, today) {
  const there = new Set(data.week.entries.filter(e => e.day === day && !e.skipped).map(e => `${e.taskId}:${e.partId || ''}`)), out = [];
  for (const task of data.tasks) {
    if (task.paused || (isRepeating(task) ? isEveryDayTask(task) : isFinished(data, task))) continue;
    if (!isRepeating(task)) {
      const piece = somedayPiece(data, task, today);
      if (!data.week.entries.some(e => e.taskId === task.id && e.day === day && !e.skipped)) out.push({ taskId: task.id, ...piece, lastDone: taskLastDone(task), on: data.week.entries.filter(e => e.taskId === task.id && (!e.partId || !piece.partId || e.partId === piece.partId) && !e.done && !e.drop && (!e.skipped || e.moveTo)).map(e => e.moveTo || addDays(data.week.weekStart, e.day))[0] || oneTimeDate(data, task) });
      continue;
    }
    for (const p of task.parts.length ? task.parts : [null]) {
      if (there.has(`${task.id}:${p?.id || ''}`)) continue;
      const line = openLines(data, task.id, p?.id, day)[0], at = line ? line.moveTo || addDays(data.week.weekStart, line.day) : null;
      out.push({ taskId: task.id, partId: p?.id || null, minutes: p ? partMinutes(task, p) : turnMinutes(task), lastDone: p ? p.lastDone : taskLastDone(task), on: at });
    }
  }
  return out.sort((a, b) => (a.lastDone || '') < (b.lastDone || '') ? -1 : (a.lastDone || '') > (b.lastDone || '') ? 1 : 0);
}
// Takes lines off their day and puts another task there (inside a commitChange draft). The old one is off this week, like Not this week, or goes on the first day with room (soon, S367).
function changeTask(d, ids, choice, day, today, soon = false) {
  const lines = d.week.entries.filter(e => ids.includes(e.id)), turn = { ids, soon: [], parts: lines.map(e => e.partId || null), date: addDays(d.week.weekStart, day) }, taskId = lines[0].taskId;
  const find = () => soonDay(d, entryTask(d, lines[0]), turn.parts, today, turn).date, there = id => d.week.entries.some(e => e.id === id); let on = soon && find(); const wait = () => { if (soon) ids.filter(there).forEach(id => rescheduleEntry(d, id, on, today)); }; wait();
  const gone = new Set(d.week.entries.filter(e => ids.includes(e.id)).map(e => `${e.taskId}:${e.partId || ''}`)), had = new Set(d.week.entries);
  if (!soon) ids.forEach(id => leaveOut(d, id, today));
  placeAll(choice, c => placeReplacement(d, c, day, today)); if (soon && ids.every(there)) on = find();   // the new one may have left a day with room
  wait(); if (soon) markSoon(d, taskId, turn.parts, on);   // again: it moves along when it follows the new one
  d.week.entries = d.week.entries.filter(e => had.has(e) || !gone.has(`${e.taskId}:${e.partId || ''}`));   // one that strictly follows the new task doesn't come straight back
}
/* A day of this week for a task that has none yet (Sometime this week, S306, placeThisWeek; placeAgain, S335): { date, take, move }. The emptiest day from
   tomorrow on with room, then today. With none (S245; Reschedule used this too, as 'Later this week', until Soon took its place, S367), one 'About every' line on a later day makes room (her words: 'Try to fit it in first, but if it doesn't fit, have it replace'):
   take = that line, an 'If there's time' one first, then one that can wait longer, then the one least due. If no single line is long enough, the day
   that goes over the least; one small line there moves to another day when that makes the longest overrun shorter (S251, her note 11:53 AM: '2 days
   only a little bit over instead of one day a lot over'): move = { line, date }. Nothing else moves for it. null: no day left that can take them (dayTakes). */
// due: { rank, from } for a task that comes back by itself (S335, placeAgain): not before `from`, only a line more up to date than `rank` gives way, the one most
// up to date first, and no day goes over: null when nothing qualifies.
function laterSpot(data, ids, today, due = null) {
  const week = data.week, mine = week.entries.filter(e => ids.includes(e.id)), rules = apartRules(data); if (!mine.length) return null;
  const roomOn = day => dayRoom(data, addDays(week.weekStart, day), week.nudge) - spareLoad(data, week, day);
  const task = entryTask(data, mine[0]), minutes = taskHelper(data, task) ? 0 : mine.reduce((n, e) => n + entryMinutes(data, e), 0), days = [];
  for (let day = daysBetween(week.weekStart, today); day < 7; day++) {
    if ((!due?.from || addDays(week.weekStart, day) >= due.from) && dayTakes(data, mine, day, rules)) days.push({ date: addDays(week.weekStart, day), there: week.entries.filter(e => e.day === day && !e.skipped), room: roomOn(day) });
  }
  if (!days.length) return null;
  if (days.some(d => !outdoorOff(data, task, d.date))) days.splice(0, days.length, ...days.filter(d => !outdoorOff(data, task, d.date)));   // O25
  const fits = days.filter(d => d.room >= minutes), free = fits.sort((a, b) => (a.date === today) - (b.date === today) || b.room - a.room || (a.date < b.date ? -1 : 1))[0]; if (free) return { date: free.date, take: null };
  const could = days.flatMap(d => d.there.filter(e => d.room + entryMinutes(data, e) >= minutes).map(e => ({ date: d.date, take: e, rank: roomRank(data, week, e, task.id) })).filter(c => c.rank && (!due || !c.rank[0] || c.rank[1] < due.rank)));
  if (due) could.forEach(c => { if (c.rank[0]) c.rank[0] = 1; });
  const less = (a, b) => a.rank.reduce((n, x, k) => n || x - b.rank[k], 0);
  if (could.length) { const { date, take } = could.sort(less)[0]; return { date, take }; }
  if (due) return null;
  const least = days.reduce((a, d) => d.room > a.room ? d : a), best = { date: least.date, move: null, worst: minutes - least.room, sum: minutes - least.room };
  for (const d of days) for (const line of d.there.filter(e => e.taskId !== task.id && canShift(data, e))) for (let day = Math.max(0, daysBetween(week.weekStart, today)); day < 7; day++) {
    const m = entryMinutes(data, line), over = [minutes - d.room - m, m - roomOn(day)].map(n => Math.max(0, n)), worst = Math.max(...over), sum = over[0] + over[1]; if (day === line.day || !dayTakes(data, [line], day, rules) || outdoorOff(data, entryTask(data, line), addDays(week.weekStart, day))) continue;
    if (worst < best.worst || (best.move && worst === best.worst && sum < best.sum)) Object.assign(best, { date: d.date, move: { line, date: addDays(week.weekStart, day) }, worst, sum });
  }
  return { date: best.date, take: null, move: best.move };
}
/* An About every task she unchecked on a past day comes back this week (S335, her question 2026-12-31 9:11 AM: 'Should they take the place of any other
   "about every" task this week that is more up to date than itself?'), inside a commitChange draft: on a day with room, else in place of an 'If there's time' one or the
   About every one most up to date for how often it comes, if that is more up to date than this one. Otherwise it waits for next week. entry.again = the past day,
   so checking it there again takes this line off, and brings back what it replaced (entry.tookOff; forgetAgain). */
function placeAgain(d, task, partId, date, today) {
  const week = d.week, mine = e => e.taskId === task.id && (e.partId || null) === partId, now = daysBetween(week.weekStart, today);
  if (task.paused || task.kind !== 'turn' || !isRepeating(task) || isEveryDayTask(task) || activeLinks(d, task).some(l => !l.roughly)) return;
  if (week.entries.some(e => mine(e) && !e.done && (e.skipped || e.day >= now || mustDo(task))) || d.doneLog.some(l => l.taskId === task.id && (!l.partId || l.partId === partId) && l.date > date)) return;
  if (mustDo(task)) { placeMustDo(d, task, today); return; }   // it is on every week, whatever the room
  const c = planCandidates(d, week.weekStart, 0).find(x => x.task.id === task.id && x.partId === partId); if (!c || c.rank < RANK_FLOOR) return;
  const line = newEntry({ taskId: task.id, partId, day: -1, again: date }), rank = c.lastDone ? c.rank : 1 + 7 * waitedWeeks(d, `${task.id}:${partId || ''}`, week.weekStart) / rhythmDays(task);
  const spot = laterSpot({ ...d, week: { ...week, entries: [...week.entries, line] } }, [line.id], today, { rank, from: soonestTurn(task, c.lastDone) }); if (!spot) return;
  if (spot.take) { makeRoom(d, spot, today); line.tookOff = [spot.take]; }
  week.entries.push(touch(Object.assign(line, { day: daysBetween(week.weekStart, spot.date) })));
}
function forgetAgain(d, task, partId, date, today) {
  const week = d.week, open = e => !e.done && !e.skipped && !e.picked, line = week.entries.find(e => e.taskId === task.id && (e.partId || null) === partId && e.again === date && open(e)); if (!line) return;
  takeOut(week, [line]);
  for (const e of line.tookOff || []) {
    if (week.entries.some(x => sameTurnOf(x, e) && x.day >= e.day) || addDays(week.weekStart, e.day) < today || !entryTask(d, e)) continue;
    week.entries.push(touch({ ...e })); if (week.madeRoom) week.madeRoom = week.madeRoom.filter(k => k !== `${e.taskId}:${e.partId || ''}`);
  }
}
/* Sometime this week (S306, her ask 2026-12-30: 'I just want them done this week at some point, and I don't mind the app scheduling it for me'), inside a
   commitChange draft: a one-time task goes on the day laterSpot finds, where something makes room if it has to. From then on it is like any task with a date: a re-plan
   leaves it there, and not done it waits on the list. With no day left that can take it (a trip to the end of the week) it goes on the week's last day. */
function placeThisWeek(d, task, today) {
  ensureWeek(d, today);
  const week = d.week, line = { ...newEntry({ taskId: task.id, partId: somedayPiece(d, task, today).partId, day: -1, oneTime: true }), id: 'thisWeek' };
  const spot = laterSpot({ ...d, week: { ...week, entries: [...week.entries.filter(e => e.taskId !== task.id || e.done), line] } }, [line.id], today);
  setOneTimeDate(d, task, spot ? spot.date : addDays(week.weekStart, 6), today); makeRoom(d, spot, today);
}
/* Soon (S339, her ask 2026-12-31: 'I want to schedule it before it's due, but I don't actually want to assign it to a day of the week, because ... it's not
   urgent'; S367, in every Schedule and Reschedule window and in Change task, her words the same day: 'Just rename it and the other one to "soon"'), inside a
   commitChange draft: the first day from tomorrow on with room for it, this week or next, and nothing makes room for it. The line (entry.soon) waits on her
   list until it is done, like a one-time task; an appointment, a trip or a visit on its day may still move it, until she gives it a day herself (appPlaced). */
function appPlaced(e) { return !!e.soon && !e.pickedAt; }
// Schedule: a repeating task with no day coming up. Its steps stay together when one day has room for them all, else each goes by itself.
function placeSoon(d, taskId, today) {
  ensureWeek(d, today);
  const task = d.tasks.find(t => t.id === taskId), steps = task.parts.map(p => p.id), whole = soonDay(d, task, null, today);
  if (whole.fits || steps.length < 2) { scheduleTurn(d, taskId, whole.date, today, null, true); return; }
  for (const id of steps) scheduleTurn(d, taskId, soonDay(d, task, [id], today).date, today, [id], true);
}
// Schedule or Reschedule of a one-time task on Tasks.
function placeOnceSoon(d, task, today) {
  ensureWeek(d, today);
  setOneTimeDate(d, task, soonDay(d, task, [somedayPiece(d, task, today).partId], today, { date: isFinished(d, task) ? null : oneTimeDate(d, task) }).date, today);
}
// Reschedule: moves a turn (as in comingTurns: { date, ids, soon, parts }) and gives back its new date.
function moveTurnSoon(d, taskId, turn, today) {
  ensureWeek(d, today);
  const { date } = soonDay(d, d.tasks.find(t => t.id === taskId), turn.parts, today, turn); moveTurn(d, taskId, turn, date, today); markSoon(d, taskId, turn.parts, date); return date;
}
function markSoon(d, taskId, parts, date) {
  if (!isRepeating(d.tasks.find(t => t.id === taskId))) return;   // one with a date waits until it is done anyway
  d.week.entries.filter(e => e.taskId === taskId && parts.includes(e.partId || null) && !e.done && (e.moveTo || (!e.skipped && addDays(d.week.weekStart, e.day))) === date).forEach(e => { e.soon = true; delete e.pickedAt; });
}
/* { date, fits }. With no day that has room: the one with the most time left. With no day at all (a long trip): the first one after it.
   turn: what moves, never to the day it is on. An About every task then doesn't come before its full time (S328), and a Must get done one stays in its week. */
function soonDay(data, task, parts, today, turn = null) {
  const lines = (parts || (task.parts.length ? task.parts.map(p => p.id) : [null])).map(partId => newEntry({ taskId: task.id, partId, day: -1 })), next = previewData(data, today), days = [], end = addDays(data.week.weekStart, 6);
  // The plan without what moves. Next week's own turn of a flexible task gives way to one that lands there, so it isn't in the way either.
  const without = view => { if (!turn) return view; const ahead = view === next, only = !isRepeating(task) || (ahead && task.kind === 'turn' && !manyTurns(task) && turn.date <= end), out = e => e.taskId === task.id && !e.done && lines.some(l => l.partId === (e.partId || null) || !l.partId) && (only || turn.ids?.includes(e.id) || addDays(view.week.weekStart, e.day) === turn.date);
    return { ...view, week: { ...view.week, entries: view.week.entries.filter(e => !out(e)) } }; };
  const minutes = taskHelper(data, task) ? 0 : lines.reduce((n, e) => n + entryMinutes(data, e), 0), rules = apartRules(data);
  for (const v of [data, next]) { const view = without(v); for (let day = 0; day < 7; day++) {
    const date = addDays(view.week.weekStart, day);
    if (date > today && date !== turn?.date && dayTakes(view, lines, day, rules) && (!turn || lines.every(e => keepsGap(view, view.week, e, date)))) days.push({ date, ahead: v === next, room: dayRoom(view, date, view.week.nudge) - spareLoad(view, view.week, day) });
  } }
  const some = (list, test) => { const l = list.filter(test); return l.length ? l : list; };
  let can = some(days, x => !outdoorOff(data, task, x.date));
  if (turn && task.kind === 'turn' && isRepeating(task)) {
    const due = lines.map(e => soonestTurn(task, ((e.partId && task.parts.find(p => p.id === e.partId)) || task).lastDone) || '').sort().pop(), from = due < turn.date ? due : turn.date;
    can = some(can, x => x.date >= from);
  }
  if (turn && mustDo(task) && turn.date <= end) can = some(can, x => !x.ahead);
  const fits = can.filter(x => !minutes || x.room >= minutes);
  const shown = week => new Set(week.entries.filter(e => !e.skipped && !e.gone && e.taskId !== task.id).map(e => `${e.taskId}:${e.partId || ''}`)), had = shown(next.week);
  // Tried on a copy: what is strictly linked to it needs room too, and nothing planned for next week may drop out.
  const good = x => {
    const copy = JSON.parse(JSON.stringify(data)), was = new Map(copy.week.entries.map(e => [e.id, e.day]));
    if (!turn) scheduleTurn(copy, task.id, x.date, today, parts, true); else if (turn.ids) moveTurn(copy, task.id, turn, x.date, today); else setOneTimeDate(copy, copy.tasks.find(t => t.id === task.id), x.date, today);
    if (copy.week.entries.some(e => was.get(e.id) !== e.day && e.linkedTo && !e.skipped && entryMinutes(copy, e) && spareLoad(copy, copy.week, e.day) > dayRoom(copy, addDays(copy.week.weekStart, e.day), copy.week.nudge))) return false;
    if (!x.ahead) return true;
    const now = shown(previewNextWeek(copy, today)); return [...had].every(k => now.has(k));
  };
  const best = fits.find(good) || fits[0]; if (best) return { date: best.date, fits: true };
  if (can.length) return { date: can.reduce((a, x) => x.room > a.room ? x : a).date, fits: false };
  for (let k = 1; k <= 90; k++) { const date = addDays(today, k); if (date > addDays(next.week.weekStart, 6) && date !== turn?.date && dayWeight(data, date) && !isTripDay(data, date) && !keptOff(data, task, date) && allowedOn(task, weekdayOf(date))) return { date, fits: false }; }
  return { date: addDays(today, 1), fits: false };
}
// Whether a day of the week can take these lines of one task: not a day off, a trip, a day the task stays off or isn't picked for, one it is on already, or one with a task it is kept apart from.
function dayTakes(data, lines, day, rules) {
  const week = data.week, date = addDays(week.weekStart, day), task = entryTask(data, lines[0]), there = week.entries.filter(e => e.day === day && !e.skipped);
  if (!dayWeight(data, date) || isTripDay(data, date) || keptOff(data, task, date) || (task.kind === 'turn' && isRepeating(task) && !allowedOn(task, weekdayOf(date)))) return false;
  return !lines.some(e => there.some(x => (x.taskId === e.taskId && (x.partId || null) === (e.partId || null)) || apartClash(rules, x, e)));
}
// A step of a one-time task whose steps go one after another (S252): off its day, the row would have a gap.
function stepInRow(data, e) { return !!e.partId && inARow(data, entryTask(data, e), data.week.weekStart); }
// A line the app may put on another day of the week by itself: one it planned, that nothing ties to its day.
function canShift(data, e) {
  const task = entryTask(data, e); if (!task || e.done || e.picked || e.late || e.linkedTo || !entryMinutes(data, e) || taskHelper(data, task)) return false;
  return (isSpare(e) && !stepInRow(data, e)) || (!e.oneTime && isRepeating(task) && task.kind === 'turn' && !manyTurns(task) && !togetherKey(data, task, e.partId) && !activeLinks(data, task).length && !data.tasks.some(t => activeLinks(data, t).some(l => l.taskId === task.id)));
}
/* What may make room, the lowest first; null: it stays. Only what the app planned itself: not a day she picked, a set day or a date, Must get done, one that
   comes more than once a week, one that is linked, someone else's, or done. */
function roomRank(data, week, e, notTask) {
  const task = entryTask(data, e); if (!task || e.taskId === notTask || e.done || e.picked || e.late || e.linkedTo || !entryMinutes(data, e) || taskHelper(data, task)) return null;
  if (isSpare(e)) return stepInRow(data, e) ? null : [0, 0];
  if (e.oneTime || !isRepeating(task) || task.kind !== 'turn' || manyTurns(task) || mustDo(task) || activeLinks(data, task).length || data.tasks.some(t => activeLinks(data, t).some(l => l.taskId === task.id))) return null;
  const c = planCandidates(data, week.weekStart, 0).find(x => x.task.id === task.id && x.partId === (e.partId || null)); if (!c || c.lastDone >= week.weekStart) return null;
  return [canWait(task) && !hasWaited(data, c, week.weekStart) ? 1 : 2, c.lastDone ? c.rank : 1 + 7 * waitedWeeks(data, `${task.id}:${c.partId || ''}`, week.weekStart) / rhythmDays(task)];
}
/* Takes that line off (inside a commitChange draft, once the task is on the day): it is listed under Didn't fit this week (week.madeRoom, leftOver).
   Not when it has moved to another day by itself, or is what she just picked. */
function makeRoom(d, spot, today) {
  if (spot?.move) { shiftLine(d, spot, today); return; }
  const e = spot?.take, week = d.week, key = e && `${e.taskId}:${e.partId || ''}`; if (!e) return;
  const line = week.entries.find(x => x.id === e.id); if (!line || line.done || line.skipped || line.picked || line.day !== e.day) return;
  takeOut(week, [line]); if (!isSpare(e)) week.madeRoom = [...new Set([...(week.madeRoom || []), key])];
}
// The small line that goes to another day instead (S251), under the same conditions. It keeps that day through a re-plan, like one she moved.
function shiftLine(d, spot, today) {
  const { line: e, date } = spot.move, week = d.week;
  const line = week.entries.find(x => x.id === e.id); if (!line || line.done || line.skipped || line.picked || line.day !== e.day) return;
  if (isSpare(line)) moveEntry(d, line.id, daysBetween(week.weekStart, date), today); else rescheduleEntry(d, line.id, date, today);
}
/* The other days left in this week, for Swap day: [{ day, twin, lines: [{ ids, taskId, partId, twin, double, off }] }], a task's steps on one day as one
   (partId null). A day that has the task already can be picked too, the two become one (S334, her words 2026-12-31 8:14 AM: 'it should simply merge the
   two tasks'; mergeTwins). twin: the day, or that line, is another turn of the same task. double: that line's task is on the first day already.
   off: that would put a task beside one it is kept apart from, or the two are linked and move together. */
function swapDays(data, ids, today) {
  const week = data.week, mine = week.entries.filter(e => ids.includes(e.id)), day = mine[0].day, key = e => `${e.taskId}:${e.partId || ''}`, own = new Set(mine.map(key)), out = [];
  const rules = apartRules(data), clash = (list, others) => list.some(e => others.some(x => apartClash(rules, x, e)));   // kept apart from something on the other day
  const open = d => week.entries.filter(e => e.day === d && !e.skipped && entryTask(data, e)), here = new Set(open(day).filter(e => !ids.includes(e.id)).map(key)), tied = new Set(ids.flatMap(id => linkedEntries(week, id).map(e => e.id)));
  for (let d = Math.max(0, daysBetween(week.weekStart, today)); d < 7; d++) {
    if (d === day) continue;
    const there = open(d), byTask = new Map();
    for (const e of there) if (!e.done) byTask.set(e.taskId, [...(byTask.get(e.taskId) || []), e]);
    out.push({ day: d, twin: there.some(e => own.has(key(e))), lines: [...byTask.values()].map(list => ({ ids: list.map(e => e.id), taskId: list[0].taskId, partId: list.length > 1 ? null : list[0].partId || null, minutes: list.reduce((n, e) => n + entryMinutes(data, e), 0),
      twin: list.some(e => own.has(key(e))), double: list.some(e => here.has(key(e))),
      off: clash(mine, there.filter(e => !list.includes(e))) || clash(list, open(day).filter(e => !ids.includes(e.id))) || list.some(e => tied.has(e.id) || linkedEntries(week, e.id).some(x => ids.includes(x.id))) })) });
  }
  return out;
}
// Swaps lines with those of another day (others = [] just moves them). Inside a commitChange draft.
function swapLines(d, ids, others, day, today) {
  const week = d.week, at = n => addDays(week.weekStart, n), line = id => week.entries.find(e => e.id === id), was = line(ids[0]).day;
  others = others.filter(id => !others.some(o => linkedEntries(week, o).some(e => e.id === id)));   // one that goes along with another pick moves once (S266)
  others = others.filter(id => !ids.some(i => sameTurnOf(line(i), line(id))));   // the same task on that day: it stays there and they become one
  const all = [...ids, ...others].flatMap(id => [id, ...linkedEntries(week, id).map(e => e.id)]);
  ids.forEach(id => rescheduleEntry(d, id, at(day), today)); others.forEach(id => rescheduleEntry(d, id, at(was), today));
  mergeTwins(d, all);
}
function sameTurnOf(a, b) { return a.taskId === b.taskId && (a.partId || null) === (b.partId || null); }
/* The lines just moved that share a day with the same task become one with it (S334): one row, its minutes once, one check. When it is done there already, that
   check stands for both. entry.also = the dates of the turns it stands for besides its own, so a re-plan doesn't bring those back (turnTaken in fillWeek). */
// Lines waiting for the same later date become one too. withDone: also one that is done there.
function mergeTwins(d, ids, withDone = true) {
  const week = d.week, place = e => e.drop || (e.skipped && !e.moveTo) ? null : e.moveTo && !e.done ? e.moveTo : e.day, turnOf = e => [e.forDate || addDays(week.weekStart, e.day), ...(e.also || [])];
  for (const id of ids) {
    const e = week.entries.find(x => x.id === id); if (!e || e.done || place(e) === null) continue;
    const same = week.entries.filter(x => x !== e && sameTurnOf(x, e) && place(x) === place(e)), waiting = same.filter(x => !x.done);
    for (const twin of waiting.length ? waiting : withDone ? same.slice(0, 1) : []) {
      const [stays, goes] = twin.done ? [twin, e] : [e, twin];
      stays.also = [...new Set([...(stays.also || []), ...turnOf(goes)])];
      if (!stays.done && goes.late) Object.assign(stays, { late: true }, goes.missed ? { missed: goes.missed } : {});
      if (!stays.done && goes.linkedTo && !stays.linkedTo && !linkedEntries(week, stays.id).some(x => x.id === goes.linkedTo)) stays.linkedTo = goes.linkedTo;
      week.entries.forEach(x => { if (x.linkedTo === goes.id) x.linkedTo = stays.id; });
      week.entries.splice(week.entries.indexOf(goes), 1); touch(stays);
    }
  }
}

/* Change task on Next week (S244, her question 2026-12-30: 'Should next week have change task icon?'). The preview is planned anew each time, so what she
   picks is saved like a Reschedule or Not next week there: it is still so when the week starts. A line there is named by its task, steps (parts) and date. */
function nextChoices(data, sim, day, today) {
  const now = pickChoices(data, -1, today);
  return pickChoices({ ...data, week: sim.week }, day, today).map(c => {
    if (c.on) return c;
    const task = data.tasks.find(t => t.id === c.taskId), line = isRepeating(task) ? openLines(data, c.taskId, c.partId, -1).filter(e => e.moveTo || !manyTurns(task))[0] : null;
    return { ...c, on: line ? line.moveTo || addDays(data.week.weekStart, line.day) : isRepeating(task) ? null : now.find(x => x.taskId === c.taskId)?.on || null };
  });
}
function nextIdeas(data, sim, ids, day, today) {
  const after = JSON.parse(JSON.stringify(sim)); ids.forEach(id => leaveOut(after, id, today));
  const waits = c => data.week.entries.some(e => e.taskId === c.taskId && (e.partId || null) === (c.partId || null) && (e.drop || (e.moveTo && !moveSettled(data, e))));
  return replaceChoices(sim, after, ids, day, today).filter(c => !waits(c)).map(c => { const t = data.tasks.find(x => x.id === c.taskId); return { ...c, lastDone: ((c.partId && t.parts.find(p => p.id === c.partId)) || t).lastDone }; });
}
function placeNext(d, choice, date, today) {
  const task = d.tasks.find(t => t.id === choice.taskId), part = choice.partId || null;
  if (!isRepeating(task)) { if (part) setStepDate(d, touch(task), part, date, today); else setOneTimeDate(d, touch(task), date, today); return; }
  const next = previewNextWeek(d, today), there = next.entries.filter(e => e.taskId === task.id && (e.partId || null) === part && !e.skipped); if (there.some(e => addDays(next.weekStart, e.day) === date)) return;
  if (there.length) { reschedulePreview(d, task.id, part, addDays(next.weekStart, there[0].day), date, today); return; }
  const line = manyTurns(task) ? null : openLines(d, task.id, part, -1)[0];
  if (line) rescheduleEntry(d, line.id, date, today); else scheduleTurn(d, task.id, date, today, [part]);
}
function changeNext(d, taskId, parts, shown, choice, today, soon = false) {
  const later = soon && moveTurnSoon(d, taskId, { ids: [], soon: parts, parts, date: shown }, today); if (!later) skipPreview(d, taskId, parts, shown, today, true);
  const had = new Set(d.week.entries), end = addDays(d.week.weekStart, 13); placeAll(choice, c => placeNext(d, c, shown, today));
  d.week.entries = d.week.entries.filter(e => had.has(e) || e.taskId !== taskId || [].concat(choice).some(c => c.taskId === taskId) || !parts.includes(e.partId || null) || e.moveTo > end);   // as in changeTask
  if (!later || later <= addDays(d.week.weekStart, 6)) return;
  const next = previewNextWeek(d, today), on = next.entries.filter(e => e.taskId === taskId && parts.includes(e.partId || null) && !e.skipped).map(e => addDays(next.weekStart, e.day));
  if (on.length && !on.includes(later)) { reschedulePreview(d, taskId, parts, on[0], later, today, next); markSoon(d, taskId, parts, later); }
}
// other: { taskId, parts } on `date`, or null to just move it there.
// others = [{ taskId, parts }], all on `date` ([] just moves it).
function swapNext(d, taskId, parts, shown, others, date, today) {
  others = others.map(o => o.taskId === taskId ? { ...o, parts: o.parts.filter(p => !parts.includes(p)) } : o).filter(o => o.parts.length);   // the same task on that day stays there (S334)
  const seen = previewNextWeek(d, today), on = daysBetween(seen.weekStart, date), line = o => seen.entries.filter(e => e.taskId === o.taskId && o.parts.includes(e.partId || null) && e.day === on && !e.skipped);
  const along = new Set(others.flatMap(line).flatMap(e => linkedEntries(seen, e.id).filter(x => x.taskId !== e.taskId).map(x => x.id)));   // one that goes along with another pick moves once (S266)
  reschedulePreview(d, taskId, parts, shown, date, today, seen);
  others.filter(o => { const l = line(o); return !l.length || l.some(e => !along.has(e.id)); }).forEach(o => reschedulePreview(d, o.taskId, o.parts, date, shown, today, seen));
}

/* S237 (her ask 2026-12-30: 'If I select not this week, show the task in strikethrough, possibly with an X ... That way I can restore
   it'): a line left out by hand keeps its place on its day, crossed out (entry.crossed), until the week is over. It takes no time, isn't counted,
   and a re-plan leaves it. Gone from the card once the task is on the week again, or done. */
function leaveOut(d, id, today, crossed = false) {
  const e = d.week.entries.find(x => x.id === id), mark = crossed ? { crossed: true, emptied: true } : {};
  if (isRepeating(entryTask(d, e)) || e.spare) touch(Object.assign(e, { skipped: true, ...mark })); else Object.assign(setAside(d.week, e, today), mark);
  skipLinked(d, id, mark);
}
function isCrossed(data, e) {
  const task = e.skipped && (e.crossed || e.emptied) && entryTask(data, e); if (!task || task.paused) return false;
  const once = !isRepeating(task) || !manyTurns(task), last = ((e.partId && task.parts.find(p => p.id === e.partId)) || task).lastDone;
  if (!isRepeating(task) ? last || taskLastDone(task) : once && last >= data.week.weekStart) return false;
  return !data.week.entries.some(x => x !== e && x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && !x.skipped && (once || x.day === e.day));
}
// Brings crossed-out lines back, on today when their day is over, with the ones that went along. Inside a commitChange draft.
function restoreLines(d, ids, today) {
  const week = d.week, from = Math.max(0, daysBetween(week.weekStart, today));
  for (let k = 0, todo = [...ids]; k < todo.length; k++) {
    const e = week.entries.find(x => x.id === todo[k]); if (e?.drop) { restoreNext(d, e, today); continue; }
    if (!e || !isCrossed(d, e)) continue;
    // A one-time task left out on Next week has a date in the week after; that goes.
    if (e.oneTime && !e.spare) { const t = d.tasks.find(x => x.id === e.taskId), on = addDays(week.weekStart, e.day); if (t.dueDate > on) touch(t).dueDate = on; week.entries = week.entries.filter(x => x === e || x.taskId !== e.taskId || (x.partId || null) !== (e.partId || null) || !x.moveTo || x.done); }
    ['crossed', 'emptied', 'moveTo', 'movedOn'].forEach(f => { delete e[f]; });
    touch(Object.assign(e, { skipped: false, day: Math.max(from, e.day) }));
    todo.push(...week.entries.filter(x => x.linkedTo === e.id && x.crossed).map(x => x.id));
  }
}
/* 'Not this week' on a one-time task (agreed 2026-12-25): it comes back on the first day of the next week, by the same
   setting aside. A repeating task just waits for its next turn. */
function setAside(week, entry, today) { return touch(Object.assign(entry, { skipped: true, moveTo: addDays(week.weekStart, 7), movedOn: today })); }
// Entries set aside for a date in this week (moveTo) go on it, unless the task was done, deleted or paused meanwhile, or is there already.
function landMoved(data, entries, week, today) {
  for (const e of [...entries]) {
    if (!e.moveTo) continue;
    const day = daysBetween(week.weekStart, e.moveTo), task = entryTask(data, e); if (day > 6) continue;
    if (e.drop) {   // left out of this week (S185): it lands as Not this week
      const { moveTo, movedOn, drop, linkedTo, emptied, quiet, at, along, offered, room, ...rest } = e, own = week.entries.indexOf(e); if (own >= 0) week.entries.splice(own, 1);
      if (task && room) week.madeRoom = [...new Set([...(week.madeRoom || []), `${e.taskId}:${e.partId || ''}`])];   // it made room for another (S245)
      else if (task && day >= 0) week.entries.push({ ...rest, id: newId(), day, skipped: true, ...(quiet ? {} : { crossed: true }), changedAt: Date.now() });
      continue;
    }
    const at = Math.max(0, day, daysBetween(week.weekStart, today));
    const mine = week.entries.indexOf(e); if (mine >= 0) week.entries.splice(mine, 1);
    if (!task || at > 6 || moveSettled(data, e) || week.entries.some(x => x.taskId === e.taskId && (x.partId || null) === (e.partId || null) && !x.skipped && !x.gone && (x.day === at || e.oneTime))) continue;
    const { moveTo, movedOn, linkedTo, crossed, emptied, ...rest } = e;
    week.entries.push({ ...rest, ...(e.picked && !appPlaced(e) ? { pickedAt: e.pickedAt || e.changedAt } : {}), id: newId(), day: at, skipped: false, carried: day < at, changedAt: Date.now() });
  }
}

/* After a Roughly task's trip, company or holiday switch changed: its turns on days it now stays off find another day or go. (A Set
   days or Exact date task: setDatesKey.) Turns left out before come back by themselves (comeBack in js/calendar.js). */
function clearKeptOff(d, task, today) {
  const week = d.week; if (!week || task.kind !== 'turn' || !isRepeating(task)) return;
  const off = e => e.taskId === task.id && !e.done && !e.skipped && !e.late && !e.picked && keptOff(d, task, addDays(week.weekStart, e.day)), n = week.entries.length;
  week.entries = week.entries.filter(e => !off(e)); if (week.entries.length < n) addTurns(d, task, today);
}

/* 'How often' suggestions (her go 2026-12-23): a Roughly task she keeps doing much later or sooner than it is set to.
   Looks at the last few times it was done (at least 4, since rhythmSince), takes the middle gap, so one long gap (a trip)
   changes nothing, and only speaks up when nearly all gaps lean the same way. Tasks with steps, active months or a strict
   link are left out: their gaps say something else. One at a time, on This Week; an answer starts the count over. */
const RHYTHM_TIMES = 4, RHYTHM_LOOK = 7;
function neatRhythm(days) {
  const weeks = Math.round(days / 7);
  if (days < 5.5 || (days < 14 && Math.abs(days - weeks * 7) > 2)) return { every: Math.max(2, Math.round(days)), unit: 'day' };
  if (days < 26) return { every: Math.max(1, weeks), unit: 'week' };
  if (days < 340) return { every: Math.max(1, Math.round(days / 30.44)), unit: 'month' };
  return { every: Math.max(1, Math.round(days / 365.25)), unit: 'year' };
}
function rhythmSuggestion(data, today) {
  let best = null;
  for (const task of data.tasks) {
    if (task.paused || !isRepeating(task) || task.kind !== 'turn' || afterOf(task) || task.parts.length || task.months.length || taskLinks(task).some(l => !l.roughly)) continue;
    const dates = [...new Set(data.doneLog.filter(l => l.taskId === task.id && l.date <= today && l.date >= (task.rhythmSince || '')).map(l => l.date))].sort().slice(-RHYTHM_LOOK);
    if (dates.length < RHYTHM_TIMES) continue;
    const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i], d)), mid = [...gaps].sort((a, b) => a - b), n = mid.length;
    const usual = n % 2 ? mid[(n - 1) / 2] : (mid[n / 2 - 1] + mid[n / 2]) / 2, set = rhythmDays(task), late = usual > set;
    if (late && mustDo(task)) continue;   // she said how often it must happen
    if (late ? usual < set * 1.4 : usual > set * 0.65) continue;
    if (gaps.filter(g => late ? g > set * 1.2 : g < set * 0.8).length < n - 1) continue;
    if (daysBetween(dates[dates.length - 1], today) > usual * 2) continue;   // an old habit, not a current one
    const next = neatRhythm(usual);
    if (Math.abs(rhythmDays(next) - set) < 1) continue;
    const off = Math.abs(Math.log(usual / set));
    if (!best || off > best.off) best = { task, next, off };
  }
  return best;
}

// Brings data.week up to date for today. Returns true when anything changed.
function ensureWeek(data, today) {
  const weekStart = weekStartOf(today, firstWeekday(data));
  if (data.week && data.week.weekStart === weekStart) {
    const back = comeBack(data, data.week, today).length > 0; if (back) bringBackFromTrips(data, today);
    const was = apartStamp(data.week), moved = rollForward(data, data.week, today); if (moved) settleApart(data, today, was);
    const missed = missedSteps(data, today), counts = settleCounts(data, today), apart = settleTurns(data, today); if (moved) settleSpare(data, today);
    return moved || back || missed || counts || apart;
  }
  const old = data.week;
  if (old) {
    sparePassed(data, old);
    const live = old.entries.filter(e => !e.skipped && !isSpare(e) && entryTask(data, e) && !taskHelper(data, entryTask(data, e)));
    const weekly = data.settings?.dayKinds?.weekly;
    data.weekHistory.push({ weekStart: old.weekStart, startDay: old.startDay, budget: old.budget, allDone: live.length > 0 && live.every(e => e.done), ...(weekly && Object.keys(weekly).length ? { weekly: { ...weekly } } : {}) });
    data.weekHistory = data.weekHistory.slice(-12);
  }
  data.week = makeWeekPlan(data, today);
  if (old) carryIntoWeek(data, old, data.week, today);
  addMissed(data, old ? addDays(old.weekStart, 7) : addDays(today, -REMINDER_WAIT_DAYS), today, !!old);
  settleApart(data, today);
  settleCounts(data, today);
  settleTurns(data, today);
  if (old) placeSpare(data, data.week, daysBetween(weekStart, today));   // not on the very first plan
  return true;
}
/* Dates that passed while the app wasn't opened (from `from` to yesterday) never got a place in a week plan. A one-time
   task or Exact date task that fell on one waits on today, and so does a Set days task (S137), once however many it missed, so
   nothing on a date gets lost. known: false before there was any plan, when only tasks on a date count. */
function addMissed(data, from, today, known) {
  const week = data.week, todayIdx = daysBetween(week.weekStart, today), yesterday = addDays(today, -1); if (from > yesterday) return;
  const on = (task, partId, day) => week.entries.some(e => e.taskId === task.id && (e.partId || null) === partId && (day === undefined || e.day === day));
  for (const task of data.tasks) {
    if (task.paused) continue;
    if (!isRepeating(task)) {
      if (task.dueDate && task.dueDate >= from && task.dueDate <= yesterday && !taskLastDone(task) && !on(task, null)) week.entries.push(newEntry({ taskId: task.id, day: todayIdx, oneTime: true, carried: true, late: true }));
      continue;
    }
    if (!FIXED_KINDS.includes(task.kind) || (!known && (task.kind !== 'interval' || rhythmDays(task) < 7))) continue;
    const open = d => taskActiveIn(task, [parseDate(d).getMonth() + 1]) && !keptOff(data, task, d);
    const last = [...fixedDates(task, from, yesterday).filter(open).map(date => ({ date, on: date })), ...makeUps(data, task, from, yesterday)].sort((a, b) => a.on < b.on ? -1 : 1).pop(); if (!last) continue;
    const date = last.date, moved = last.on !== date;
    for (const piece of task.parts.length ? task.parts : [{ id: null, lastDone: task.lastDone }])
      if (moved ? makeUpOpen(data, task, piece, date) && !turnDoneAhead(data, task, piece.id, last.on) && !on(task, piece.id) : !(piece.lastDone && piece.lastDone >= date) && (task.kind === 'pinned' ? !turnDoneAhead(data, task, piece.id, date) : exactDateOpen(data, task, piece.id, piece.lastDone, date)) && !on(task, piece.id, todayIdx)) week.entries.push(newEntry({ taskId: task.id, partId: piece.id, day: todayIdx, forDate: date, carried: true, late: true }));
  }
}

/* ---------- tasks with a date (since 2026-12-23 reminders are tasks too, her go) ---------- */
// The date a one-time task is on: its open place in this week's plan, or the date it's set to (null = no date).
function oneTimeDate(data, task) {
  const e = (data.week?.entries || []).find(x => x.taskId === task.id && !x.done && !x.spare && !x.drop && (!x.skipped || x.moveTo));   // one in spare time has no date of its own (S220)
  return e ? e.moveTo || addDays(data.week.weekStart, e.day) : task.dueDate || null;
}
// Puts a one-time task on another date, or on none (inside a commitChange draft). Planning one that was done means doing it again.
function setOneTimeDate(d, task, date, today) {
  ensureWeek(d, today);
  d.week.entries = d.week.entries.filter(e => e.taskId !== task.id || e.done);
  task.dueDate = date; if (!date) return;
  // Split it up: only its next step goes on that day (S235).
  const next = task.bySteps && !taskLastDone(task) && task.parts.find(p => !p.lastDone); if (next) { setStepDate(d, task, next.id, date, today); return; }
  task.lastDone = null; task.parts.forEach(p => { p.lastDone = null; });
  if (task.bySteps && task.parts.length) { setStepDate(d, task, task.parts[0].id, date, today); return; }
  const day = daysBetween(d.week.weekStart, date);
  if (day >= 0 && day <= 6) d.week.entries.push(newEntry({ taskId: task.id, day, oneTime: true }));
}
// Puts one step of a one-time task on a date (S235). The date is only on its line: once that is done, the app finds a place for the next step.
function setStepDate(d, task, partId, date, today) {
  ensureWeek(d, today); task.dueDate = null;
  d.week.entries = d.week.entries.filter(e => e.taskId !== task.id || e.done || (e.partId && e.partId !== partId));   // its other steps keep their days (S239)
  const day = daysBetween(d.week.weekStart, date), e = newEntry({ taskId: task.id, partId, day: day > 6 ? 0 : day, oneTime: true });
  if (day > 6) Object.assign(e, { skipped: true, moveTo: date, movedOn: movedSince(d, e, today) });
  d.week.entries.push(e); followStep(d, task, partId, day, today);
}
// What decides a Set days or Exact date task's days ('' for any other task): when it changes, its days this week are placed anew.
function setDatesKey(t) {
  if (!isRepeating(t)) return '';
  return t.kind === 'interval' ? ['interval', t.startDate, t.every, t.unit, JSON.stringify(monthWeeksOf(t)), t.until, keepOffKey(t), t.months.join()].join('|') : t.kind === 'pinned' ? ['pinned', pinnedDays(t).join(), keepOffKey(t), t.months.join()].join('|') : '';
}
/* A new or changed Set days or Exact date task shows in this week right away (inside a commitChange draft; Set days since
   2026-12-25); one waiting from an earlier date stays. A task strictly linked to it goes along to the new day. */
function placeSetDates(d, task, today) {
  ensureWeek(d, today);
  const was = apartStamp(d.week), week = d.week, todayIdx = daysBetween(week.weekStart, today), end = addDays(week.weekStart, 6);
  const old = week.entries.filter(e => e.taskId === task.id && !e.done && !e.skipped && !e.carried && e.day >= todayIdx && !(e.afterAway && e.forDate < today));
  week.entries = week.entries.filter(e => !old.includes(e));
  const made = [];
  if (!task.paused) for (const date of fixedDates(task, today, end)) {
    const day = daysBetween(week.weekStart, date);
    for (const piece of task.parts.length ? task.parts : [{ id: null, lastDone: task.lastDone }]) {
      const open = task.kind === 'interval' ? exactDateOpen(d, task, piece.id, piece.lastDone, date)
        : !keptOff(d, task, date) && inSeason(task, date) && piece.lastDone !== date && !turnDoneAhead(d, task, piece.id, date);
      if (open && !week.entries.some(e => e.taskId === task.id && (e.partId || null) === piece.id && e.day === day)) { const e = newEntry({ taskId: task.id, partId: piece.id, day }); made.push(e); week.entries.push(e); }
    }
  }
  old.sort((x, y) => x.day - y.day).forEach((old1, i) => {
    const same = e => (e.partId || null) === (old1.partId || null), mine = made.filter(same), lead = mine.length ? mine[old.filter(same).indexOf(old1)] : made[i];   // the same step's new day
    const after = linkedEntries(week, old1.id).filter(e => !e.skipped);
    for (const e of after) {
      const day = lead ? lead.day + e.day - old1.day : -1;
      if (day < todayIdx || day > 6) {
        if (mustDo(entryTask(d, e))) { delete e.linkedTo; touch(e); continue; }   // stays on its day
        week.entries = week.entries.filter(x => x !== e); continue; }
      touch(Object.assign(e, { day, ...(e.linkedTo === old1.id ? { linkedTo: lead.id } : {}) }));
    }
  });
  settleApart(d, today, was);
  placeMakeUps(d, today, task.id);
}
// A task that was paused comes back: a one-time task whose date came up meanwhile, or a Set days or Exact date task's next days, go on this week.
function placeResumed(d, task, today) {
  if (isRepeating(task)) { if (FIXED_KINDS.includes(task.kind)) placeSetDates(d, task, today); placeMustDo(d, task, today); return; }
  if (!task.dueDate || taskLastDone(task)) return;
  ensureWeek(d, today);
  const week = d.week; if (week.entries.some(e => e.taskId === task.id)) return;
  const day = Math.max(daysBetween(week.weekStart, today), daysBetween(week.weekStart, task.dueDate));
  if (day <= 6) week.entries.push(newEntry({ taskId: task.id, day, oneTime: true, ...(task.dueDate < today ? { carried: true, late: true } : {}) }));
}
/* The days from `from` to `to` that Plan ahead shows a task on: one-time tasks with a date, and Exact date tasks that come
   once a week or less often. This week's come from the plan itself, so one moved or done shows as it is. */
function taskDatesBetween(data, task, from, to) {
  if (task.paused) return [];
  const once = !isRepeating(task), week = data.week;
  // Any other task shows only on a later date she moved it to.
  if (!once && (task.kind !== 'interval' || rhythmDays(task) < 7)) return [...new Set(waitingMoves(data).filter(e => e.taskId === task.id).map(e => e.moveTo))].filter(x => x >= from && x <= to).sort();
  const open = (week?.entries || []).filter(e => e.taskId === task.id && !e.done && !e.spare && (!e.skipped || (e.moveTo && !e.drop && !moveSettled(data, e))));
  const out = open.map(e => e.moveTo || addDays(week.weekStart, e.day)), next = week ? addDays(week.weekStart, 7) : from;
  if (once) { if (task.dueDate && !open.length && !taskLastDone(task) && task.dueDate >= next) out.push(task.dueDate); }
  // A turn moved off its date, or done early for it, doesn't show there any more.
  const off = task.parts.length ? [] : [...(week?.entries || []), ...data.doneLog].filter(e => e.taskId === task.id && e.forDate).map(e => e.forDate);
  if (!once) out.push(...intervalDates(task, from > next ? from : next, to).filter(x => !off.includes(x) && !keptOff(data, task, x) && taskActiveIn(task, [parseDate(x).getMonth() + 1])), ...makeUps(data, task, from > next ? from : next, to).filter(t => !off.includes(t.date) && !off.includes(t.on) && (task.parts.length || makeUpOpen(data, task, { id: null, lastDone: task.lastDone }, t.date))).map(t => t.on));
  return [...new Set(out)].filter(x => x >= from && x <= to).sort();
}

/* Reminders became tasks (her go 2026-12-23: one kind of thing, one way to add it). Runs when data is read, also an older
   backup, and gives the same result each time: a one-time reminder becomes a one-time task on its date, a repeating one an
   Exact date task. Ones ticked, over, or more than a week past aren't brought along. The old records stay in
   data.oldReminders, unused, so nothing is lost. */
function remindersToTasks(data, today) {
  const old = data.events.filter(e => e && e.kind === 'reminder' && typeof e.id === 'string' && isDateString(e.date)); if (!old.length) return;
  data.events = data.events.filter(e => !old.includes(e));
  const kept = new Set((data.oldReminders || []).map(e => e.id));
  data.oldReminders = [...(data.oldReminders || []), ...old.filter(e => !kept.has(e.id))];
  const week = Array.isArray(data.week?.entries) && isDateString(data.week.weekStart) ? data.week : null, from = addDays(today, -REMINDER_WAIT_DAYS), current = week && week.weekStart <= today && today <= addDays(week.weekStart, 6);
  for (const e of old) {
    const id = `task-${e.id}`, repeat = repeatOf(e), done = e.done || {}; if (data.tasks.some(t => t.id === id)) continue;
    const waiting = startsBetween(e, from, today).pop(), late = waiting && waiting < today && !done[waiting] ? waiting : null;
    if (repeat === 'none' ? done[e.date] || e.date < from : e.repeatUntil && e.repeatUntil < from) continue;
    const task = makeTask({ id, name: e.name, minutes: 5, ...(repeat === 'none' ? { repeats: false, dueDate: e.date }
      : { kind: 'interval', every: 1, unit: repeat, startDate: e.date, evenAway: true, ...(e.repeatUntil ? { until: e.repeatUntil } : {}), lastDone: Object.keys(done).filter(isDateString).sort().pop() || null }) });
    task.changedAt = Number.isFinite(e.changedAt) ? e.changedAt : 0; data.tasks.push(task);
    if (!week) continue;
    const put = (day, more = {}) => { if (day >= 0 && day <= 6) week.entries.push({ ...newEntry({ taskId: id, day, oneTime: repeat === 'none', ...more }), id: `entry-${e.id}-${day}` }); };
    if (late) put(daysBetween(week.weekStart, current ? today : late), current ? { carried: true, late: true } : {});
    if (current) startsBetween(e, today, addDays(week.weekStart, 6)).filter(d => !done[d]).forEach(d => { if (!(late && d === today)) put(daysBetween(week.weekStart, d)); });
  }
}

/* A one-time task (Quick add in js/tasklist.js; the + in the Today app, today/today.js), inside a commitChange draft.
   It repeats: false and has no tags (since tags, 2026-12-22; it used to go in a one-time group). A date in this week puts it on that day's card; a later date is planned when its week comes (task.dueDate). */
function addOneTimeTask(d, today, { name, minutes, dueDate, thisWeek = false, tags = [], notes = '', who = '', parts = [], isNew = true }) {
  const task = makeTask({ ...(isNew ? { newIn: ['outdoor'] } : {}), tags: tags.filter(id => d.groups.some(g => g.id === id)), repeats: false, name, minutes, dueDate, parts, ...(notes ? { notes } : {}), ...(who ? { who } : {}) });
  d.tasks.push(task); d.settings.setupDone = true;
  if (thisWeek) placeThisWeek(d, task, today);
  else if (dueDate) {
    ensureWeek(d, today);
    const day = daysBetween(d.week.weekStart, dueDate);
    if (day >= 0 && day <= 6) d.week.entries.push(newEntry({ taskId: task.id, day, oneTime: true }));
  }
  return task;
}

/* O8: after the week start day changes (data.settings.weekStartDay already set), the current week becomes the
   week that holds today under the new start. Entries whose dates fall in it keep their dates; the days from
   today on are re-planned (as Re-plan does). No week history is written for the part-week left behind. */
function changeWeekStart(data, today) {
  const old = data.week, weekStart = weekStartOf(today, firstWeekday(data));
  if (!old || old.weekStart === weekStart) return false;
  const end = addDays(weekStart, 6), entries = [];
  // Done and skipped turns on days the new week leaves out wait in week.earlier, so trying another day and going back keeps them (S147).
  const past = [...(old.earlier || []), ...old.entries.filter(e => !e.moveTo && (e.done || e.skipped)).map(e => ({ date: addDays(old.weekStart, e.day), entry: e }))].filter(x => x.date < weekStart);
  for (const x of old.earlier || []) if (x.date >= weekStart && x.date <= end && data.tasks.some(t => t.id === x.entry.taskId) && (!x.entry.doneLogId || data.doneLog.some(l => l.id === x.entry.doneLogId))) entries.push({ ...x.entry, day: daysBetween(weekStart, x.date), changedAt: Date.now() });
  for (const e of old.entries) {
    if (e.moveTo) { if (e.moveTo > end) entries.push({ ...e, day: 0 }); continue; }   // set aside by Spread these out: lands below, or waits for its week
    const date = addDays(old.weekStart, e.day);
    if (date >= weekStart && date <= end) entries.push({ ...e, day: daysBetween(weekStart, date), changedAt: Date.now() });
    // A one-time task, or a moved turn, that now falls after this week waits for its day in the next one.
    else if (date > end && !e.done && !e.skipped && carriesOver(data, e) && !mustDo(entryTask(data, e)) && (e.oneTime || e.forDate)) entries.push({ ...e, forDate: e.forDate || date, day: 0, skipped: true, moveTo: date, movedOn: today, changedAt: Date.now() });
  }
  const startDay = Math.max(0, Math.min(dayIndex(today, firstWeekday(data)), daysBetween(weekStart, addDays(old.weekStart, old.startDay))));
  const week = { ...old, id: newId(), weekStart, startDay, entries, changedAt: Date.now() };
  if (past.length) week.earlier = past; else delete week.earlier;
  landMoved(data, old.entries, week, today);
  rollForward(data, week, today);
  data.week = replanWeek(data, week, today);
  return true;
}

/* O10: Today always shows 7 days. Days past this week's end come from this preview: next week's plan as it
   would be made if every task still planned this week gets done on its day; one missed on a past day is due again. Nothing is saved; the real plan
   is made when the week starts. Returns null when there is no week yet. */
function previewNextWeek(data, today) { return data.week ? previewData(data, today).week : null; }
// The data as it would be then: next week as its week, with what is planned this week done on its day.
function previewData(data, today) {
  const copy = JSON.parse(JSON.stringify(data)), week = copy.week, turns = new Map();
  for (const e of week.entries) {
    if (e.done || e.skipped || addDays(week.weekStart, e.day) < today) continue;
    const task = copy.tasks.find(t => t.id === e.taskId); if (!task || (e.partId && !task.parts.some(p => p.id === e.partId))) continue;   // not the line of a step she deleted since
    const target = (e.partId && task.parts.find(p => p.id === e.partId)) || task, date = addDays(week.weekStart, e.day);
    copy.doneLog.push({ id: newId(), taskId: e.taskId, partId: e.partId || null, date, ...(e.forDate > addDays(week.weekStart, 6) ? { forDate: e.forDate } : {}), prevLastDone: target.lastDone, minutes: 0 });   // forDate: next week's turn, done early
    for (const t of target === task ? [task, ...task.parts] : [target]) if (!t.lastDone || date > t.lastDone) t.lastDone = date;
    if (takesTurns(task)) turns.set(task, [...(turns.get(task) || []), date]);
  }
  for (const t of copy.tasks) if (t.cook && !t.cook.doneOn && copy.doneLog.some(l => l.taskId === t.id && l.date >= today && !data.doneLog.some(x => x.id === l.id))) delete t.cook;   // this week's turn has the picks (S371)
  for (const [task, dates] of turns) for (const date of dates.sort()) { const p = nextSteps(task)[0]; delete task.nextStep; if (!p.lastDone || date > p.lastDone) p.lastDone = date; }   // S340
  sparePassed(copy, week);
  const next = makeWeekPlan(copy, addDays(week.weekStart, 7), null, true), start = next.weekStart, planned = new Set(next.entries);
  turnsGone(copy, start, 0, next.entries).forEach(e => { e.gone = true; });
  // Lines moved there and then ticked or left out keep their place too until the end, for the same reason.
  const away = week.entries.filter(e => e.moveTo && !ownDrop(e) && (e.drop || copy.doneLog.some(l => l.id === e.doneBy)));
  landMoved(copy, week.entries.filter(e => !e.drop && !away.includes(e)), next, start);
  for (const e of away) { const had = new Set(next.entries); landMoved({ ...copy, week: null, doneLog: [] }, [{ ...e, drop: false, doneBy: null, movedOn: '9999-12-31' }], next, start); next.entries.forEach(x => { if (!had.has(x)) x.gone = true; }); }
  apartWeek(copy, next, start);
  settleTurns({ ...copy, week: next }, start); delete next.shifted;
  placeSpare(copy, next, 0);
  next.entries.forEach(e => { if (planned.has(e)) delete e.forDate; });
  takeOut(next, next.entries.filter(e => e.gone));
  for (const task of copy.tasks.filter(takesTurns)) {   // S340: whose turn each of its lines there is
    const mine = next.entries.filter(e => e.taskId === task.id && !e.done && !e.skipped).sort((a, b) => a.day - b.day), steps = nextSteps(task, mine.length);
    mine.forEach((e, i) => { e.step = steps[i].id; });
  }
  return { ...copy, week: next };
}

/* Ticks under Coming up from before S152 (2026-12-27) didn't say which turn they were for, so a task that comes every week
   or more often stayed on its day there and got ticked again and again. Ticks of one task on one day become one, and what
   is left stands for its next turn. It runs on loaded data and backups; a tick that knows its turn is never touched. */
const TICKS_FIXED_AT = Date.UTC(2026, 11, 28, 3);   // v250 went out just before
function tidyAheadTicks(data, today) {
  // Before S153, unticking one of several ticks of a day took the last-done date away though another tick still stood ('Not
  // done yet' beside a check, her picture 2026-12-27). Such a tick says it was done before on its own day: it gets the date
  // back. Only repeating tasks ticked under Coming up, and only what was last changed before the fix: later on, an earlier
  // date is her own choice (Last done, or a one-time task set to be done again) and opening the app never changes it (S157).
  const before = r => r.changedAt < TICKS_FIXED_AT;
  for (const e of data.week?.entries || []) {
    const task = e.ahead && e.done && data.tasks.find(t => t.id === e.taskId), log = task && isRepeating(task) && data.doneLog.find(l => l.id === e.doneLogId);
    const target = log && log.prevLastDone === log.date && (log.partId ? task.parts.find(p => p.id === log.partId) : task);
    if (target && before(log) && before(target) && (target.lastDone || '') < log.date) { touch(log).prevLastDone = target.lastDone; touch(target).lastDone = log.date; touch(task); }
  }
  const week = data.week, first = new Map(), turns = new Map(); if (!week) return;
  const old = week.entries.filter(e => { const t = data.tasks.find(x => x.id === e.taskId); return e.ahead && e.done && !e.forDate && t && t.kind === 'turn' && isRepeating(t); });
  if (!old.length) return;
  // The turn they stand for is the one planned before they were ticked.
  const was = clone(data);
  for (const l of data.doneLog.filter(l => old.some(e => e.doneLogId === l.id)).reverse()) { const t = was.tasks.find(x => x.id === l.taskId), x = l.partId ? t.parts.find(p => p.id === l.partId) : t; if (x && l.prevLastDone !== undefined && l.prevLastDone !== l.date) x.lastDone = l.prevLastDone; }
  const preview = previewNextWeek(was, today), key = e => `${e.taskId}:${e.partId || ''}`, gone = new Set();
  for (const e of old) {
    const k = key(e), same = `${k}:${e.doneDate}`;
    if (first.has(same)) { gone.add(e); data.doneLog = data.doneLog.filter(l => l.id !== e.doneLogId); continue; }
    first.set(same, e);
    if (!turns.has(k)) turns.set(k, addDays(preview.weekStart, Math.min(6, ...preview.entries.filter(x => key(x) === k).map(x => x.day))));
    touch(e).forDate = turns.get(k);
    const log = data.doneLog.find(l => l.id === e.doneLogId); if (log) touch(log).forDate = e.forDate;
  }
  week.entries = week.entries.filter(e => !gone.has(e));
}

/* D10: the meal to-dos for one day card, from Meal Rotation's hand-off (shape agreed 2026-12-18:
   { app:'meal-rotation', version:1, writtenAt, today, todos:[{ id, text, task, meal, mealDate, due, done }], upcoming:[...] }).
   Each to-do shows on the day it is DUE (her ask 2026-12-18 22:44), not the day of the meal. Today's card: to-dos due
   today or earlier for meals not yet past (Meal Rotation's own wording when its hand-off is from today). A later
   day: the not-done to-dos due that day, as "task (meal)", since Meal Rotation's wording is worded for its today.
   Nothing when the hand-off is over 7 days old or unreadable. ticks: this app's own ticks ([{ id, done, at }]);
   a tick newer than the hand-off wins until Meal Rotation has caught up. */
const MEAL_TODOS_MAX_AGE_DAYS = 7;
function mealTodoItems(handoff, today, ticks = [], date = today) {
  if (!handoff || handoff.app !== 'meal-rotation' || handoff.version !== 1) return [];
  const written = new Date(handoff.writtenAt);
  if (isNaN(written) || daysBetween(localDateString(written), today) > MEAL_TODOS_MAX_AGE_DAYS || date < today) return [];
  const valid = x => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.due === 'string';
  const named = x => typeof x.task === 'string' && x.task.trim();
  const plain = x => x.meal ? `${x.task.trim()} (${String(x.meal).trim()})` : x.task.trim();
  const newer = new Map(ticks.filter(t => t && typeof t.id === 'string' && new Date(t.at) > written).map(t => [t.id, !!t.done]));
  const done = x => newer.has(x.id) ? newer.get(x.id) : !!x.done;
  const sameDay = handoff.today === today, todos = sameDay && Array.isArray(handoff.todos) ? handoff.todos.filter(valid) : [];
  const upcoming = Array.isArray(handoff.upcoming) ? handoff.upcoming.filter(valid) : [];
  const seen = new Set(), out = [];
  const add = (x, text) => { if (!seen.has(x.id) && text) { seen.add(x.id); out.push({ id: x.id, text, done: done(x) }); } };
  // One checked off here on an earlier day isn't part of today any more (S349).
  const early = new Set(ticks.filter(t => t && t.done && localDateString(new Date(t.at)) < today).map(t => t.id));
  if (date === today) {
    todos.filter(x => x.due <= today && !(done(x) && early.has(x.id))).forEach(x => add(x, typeof x.text === 'string' && x.text.trim() ? x.text.trim() : named(x) && plain(x)));
    if (!sameDay) upcoming.filter(x => !x.done && named(x) && x.due <= today && (x.mealDate || today) >= today).forEach(x => add(x, plain(x)));
  } else {
    [...todos, ...upcoming].filter(x => x.due === date && !x.done && named(x)).forEach(x => add(x, plain(x)));
    todos.filter(x => x.due === date && x.done && named(x)).forEach(x => add(x, plain(x)));
  }
  return out;
}

function entryTask(data, entry) {
  const task = data.tasks.find(t => t.id === entry.taskId);
  if (!task || task.paused) return null;
  if (entry.partId && !task.parts.some(p => p.id === entry.partId)) return null;
  return task;
}
function entryMinutes(data, entry) {
  const task = data.tasks.find(t => t.id === entry.taskId); if (!task) return 0;
  const part = entry.partId ? task.parts.find(p => p.id === entry.partId) : entryStep(data, entry);
  return part ? partMinutes(task, part) : cookLineMinutes(data, task, entry);   // S371 js/cook.js
}
function entryName(data, entry) {
  const task = entryTask(data, entry); if (!task) return '';
  const part = entry.partId ? task.parts.find(p => p.id === entry.partId) : entryStep(data, entry);
  return part ? `${task.name}: ${part.name}` : task.name;
}
// The day's visible entries, in the order they were planned.
function dayEntries(data, day) { return (data.week?.entries || []).filter(e => e.day === day && !e.skipped && entryTask(data, e)); }
/* S184: everything done on a date, planned for it or not, each once: this week's lines ticked that day, whatever day they
   were planned for, then done marks with no line on the week (Done today on Tasks). Daily tasks have their own card. A mark
   with no line comes as a line that isn't saved, with logId. A task done as a whole covers its steps. */
function doneOnDate(data, date) {
  const key = e => `${e.taskId}|${e.partId || ''}|${entryStep(data, e)?.id || ''}`, seen = new Set(), logs = data.doneLog.filter(l => l.date === date && !l.everyDay);
  const lines = (data.week?.entries || []).filter(e => e.done && !e.skipped && e.doneDate === date && entryTask(data, e)), used = new Set((data.week?.entries || []).map(e => e.doneLogId).filter(Boolean));
  const loose = logs.filter(l => !used.has(l.id)).map(l => ({ id: l.id, logId: l.id, taskId: l.taskId, partId: l.partId || null, done: true, doneDate: date, doneLogId: l.id })).filter(e => entryTask(data, e));
  const all = [...lines, ...loose].filter(e => !seen.has(key(e)) && seen.add(key(e)));
  return all.filter(e => !e.partId || !seen.has(`${e.taskId}||`));
}
// The daily tasks done on a date, for a past day when they count toward her time (S350). Which ones were left undone isn't known: a daily task may be newer than that day.
function dailyDoneOn(data, date) {
  const logs = data.doneLog.filter(l => l.everyDay && l.date === date);
  return data.tasks.filter(t => logs.some(l => l.taskId === t.id && !l.partId) || (t.parts.length && t.parts.every(p => logs.some(l => l.taskId === t.id && l.partId === p.id))))
    .map(t => { const mine = logs.filter(l => l.taskId === t.id), last = mine.findLast(l => !l.partId); return { id: `d:${t.id}`, daily: true, taskId: t.id, partId: null, done: true, doneDate: date, doneLogId: last?.id || null, minutes: mine.reduce((n, l) => n + (l.minutes || 0), 0) }; });
}
// A trip's or visit's jobs ticked on a date, whatever day they were for.
function jobsDoneOn(data, date) {
  return (data.events || []).filter(isRange).flatMap(event => prepAround(data, event, date).filter(x => x.done && x.doneOn === date).map(x => ({ ...x, event })));
}
/* S171, S184: how a past day went: all that was done that day, of that and what was planned for it but left undone, with the
   minutes of the done ones. An undone task moves on to today, so a day also counts those that left it (entry.missed; forDate
   for ones carried before v266). A task done before its day counts only on the day it was done.
   doneList and leftList hold them all, jobs (with .prep) first, for the opened card (S203). */
function dayResult(data, day) {
  const date = addDays(data.week.weekStart, day), key = e => `${e.taskId}|${e.partId || ''}`, done = doneOnDate(data, date), seen = new Set(done.map(key));
  const onCard = e => e.day === day || (e.missed || []).includes(date) || (!!e.carried && e.forDate === date && e.day > day);
  // One the app had put in spare time isn't something she missed (S220).
  const left = data.week.entries.filter(e => !isSpare(e) && (e.day !== day || !e.skipped) && onCard(e) && !(e.done && e.doneDate <= date) && entryTask(data, e) && !seen.has(key(e)) && seen.add(key(e)));
  const jobsDone = jobsDoneOn(data, date), jobsLeft = calendarItemsFor(data, date, date).filter(x => x.prep && x.date === date && !(x.done && x.doneOn <= date));
  const daily = countsDaily(data) ? dailyDoneOn(data, date) : [];   // S350: only when daily tasks count toward her time
  const minutes = done.reduce((n, e) => n + entryDoneMinutes(data, e), 0) + jobsDone.reduce((n, x) => n + (Number(x.prep.minutes) || 0), 0) + daily.reduce((n, x) => n + x.minutes, 0);
  return { done: done.length + jobsDone.length + daily.length, total: done.length + left.length + jobsDone.length + jobsLeft.length + daily.length, minutes, doneList: [...jobsDone, ...done, ...daily], leftList: [...jobsLeft, ...left] };
}
// A line that stands for a whole task counts what was logged for it that day: steps ticked one by one have a log each (S187).
function entryDoneMinutes(data, e) {
  const logs = data.doneLog.filter(l => l.id === e.doneLogId || (!e.partId && l.partId && !l.everyDay && l.taskId === e.taskId && l.date === e.doneDate));
  return logs.length ? logs.reduce((n, l) => n + l.minutes, 0) : entryMinutes(data, e);
}
function plannedMinutes(data) { return (data.week?.entries || []).filter(e => !e.skipped && entryTask(data, e) && !taskHelper(data, entryTask(data, e))).reduce((n, e) => n + entryMinutes(data, e), 0); }
// Every day tasks for Today, with whether each is done today.
function everyDayTasks(data, today) {
  const month = parseDate(today).getMonth() + 1;
  return inOrder(data.tasks.filter(t => !t.paused && isEveryDayTask(t) && isRepeating(t) && taskActiveIn(t, [month]) && allowedOn(t, weekdayOf(today))), data.settings?.dailyOrder, t => [t.id]);
}
/* S277 (her ask 2026-12-30): the order she drags the tasks on Today into. settings.dailyOrder: ids of the daily tasks, kept from day to day.
   data.dayOrder: { date: [order keys] }, that day's order of the other rows (Planned tasks, and Meal prep with Smorgas Board's to-dos).
   An order key says what a row is, not which line, so it stays right after Re-plan and when next week starts: 't:taskId:partId', else the row's own
   line key ('d:', 'q:' a trip's or visit's job, 'm:'). What isn't in the order comes after it; a new step comes with its task. */
function inOrder(list, order, keysOf) {
  if (!Array.isArray(order) || !order.length) return list;
  const at = new Map(order.map((k, i) => [k, i])), byTask = new Map(); order.forEach((k, i) => { const t = String(k).split(':'); if (t[0] === 't' && !byTask.has(t[1])) byTask.set(t[1], i); });
  const place = x => { const k = keysOf(x)[0], t = k.split(':'); return at.get(k) ?? (t[0] === 't' ? byTask.get(t[1]) : undefined) ?? order.length; };
  return list.map((x, i) => [x, place(x), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]);
}
const taskOrderKey = e => `t:${e.taskId}:${e.partId || ''}`;
const inDayOrder = (data, date, list, keyOf) => inOrder(list, data.dayOrder?.[date], x => [keyOf(x)]);
// all: every row of the section in its order, hidden ones too; shown: the rows on screen as they are now, each a list of order keys; moved: the one that moved.
function setDayOrder(data, date, all, shown, moved, today) {
  const next = all.filter(k => !moved.includes(k)), at = shown.indexOf(moved), before = shown[at - 1], after = shown[at + 1];
  next.splice(before ? Math.max(...before.map(k => next.indexOf(k))) + 1 : after ? Math.min(...after.map(k => next.indexOf(k))) : 0, 0, ...moved);
  const daily = next.filter(k => k.startsWith('d:')).map(k => k.slice(2));
  if (daily.length) {
    // These tasks take each other's places; the other daily tasks (Meal prep, or not on today) keep theirs.
    const every = inOrder(data.tasks.filter(t => isEveryDayTask(t) && isRepeating(t)), data.settings.dailyOrder, t => [t.id]).map(t => t.id), mine = new Set(daily); let i = 0;
    data.settings.dailyOrder = every.map(id => mine.has(id) ? daily[i++] : id);
  }
  if (daily.length === next.length && !data.dayOrder?.[date]?.some(k => next.includes(k))) return;
  const days = Object.fromEntries(Object.entries(data.dayOrder || {}).filter(([d]) => d >= today));
  days[date] = [...(days[date] || []).filter(k => !next.includes(k)), ...next]; data.dayOrder = days;
}

// "About 2 hours planned", calm and rounded.
function plannedText(minutes) {
  if (!minutes) return 'Nothing planned';
  if (minutes < 55) return `About ${Math.max(5, Math.round(minutes / 5) * 5)} minutes planned`;
  const halves = Math.round(minutes / 30) / 2, whole = Math.floor(halves);
  const text = halves % 1 ? `${whole || ''}½` : String(whole);
  return `About ${text} hour${halves > 1 ? 's' : ''} planned`;
}

/* Pocket of time ("I have a few minutes"): what fits in the minutes she has, most due first.
   This week's undone tasks come first, then anything else on a rhythm that is due (rank 0.8 or more).
   When the best fit is short, a second task that still fits is added, so two short tasks fill the time.
   Returns a list of options; "Not now" just shows the next one (nothing is counted against a task). */
function pocketOptions(data, today, minutes) {
  const first = firstWeekday(data), weekStart = weekStartOf(today, first), todayIdx = dayIndex(today, first);
  const weekItems = (data.week?.weekStart === weekStart ? data.week.entries : [])
    .filter(e => !e.done && !e.skipped && e.day >= todayIdx && entryTask(data, e) && !taskHelper(data, entryTask(data, e)))
    .map(e => {
      const task = entryTask(data, e), part = e.partId && task.parts.find(p => p.id === e.partId);
      return { entryId: e.id, taskId: task.id, partId: e.partId, minutes: entryMinutes(data, e), rank: e.spare ? (task.pinTop ? -.5 : -1) : rankOn(task, (part || task).lastDone, today) + 10 };
    });
  const planned = new Set(weekItems.map(x => `${x.taskId}:${x.partId}`));
  const doneThisWeek = new Set((data.week?.entries || []).filter(e => e.done).map(e => `${e.taskId}:${e.partId}`));
  const later = new Set(waitingMoves(data).filter(e => !manyTurns(data.tasks.find(t => t.id === e.taskId))).map(e => `${e.taskId}:${e.partId}`));   // moved to a later date: not offered before it
  const pool = planCandidates(data, weekStart, todayIdx)
    .filter(c => !later.has(`${c.task.id}:${c.partId}`) && c.task.kind !== 'interval' && !taskHelper(data, c.task) && !planned.has(`${c.task.id}:${c.partId}`) && !doneThisWeek.has(`${c.task.id}:${c.partId}`))
    .map(c => ({ entryId: null, taskId: c.task.id, partId: c.partId, minutes: c.minutes, rank: rankOn(c.task, c.lastDone, today) }))
    .filter(x => x.rank >= RANK_FLOOR);
  // Undated one-time tasks (Quick add > No date), not done, paused or on this week, come after everything that's due
  // (her yes 2026-12-22: so 'someday' jobs aren't forgotten). Not in planCandidates: the week plan only takes them into spare time (placeSpare).
  const onWeek = new Set((data.week?.entries || []).filter(e => !(isSpare(e) && e.day < todayIdx) && !(e.done && e.partId) && !(e.drop && e.oneTime)).map(e => e.taskId));
  const someday = data.tasks.filter(t => !taskHelper(data, t) && !isRepeating(t) && !t.paused && !t.dueDate && !taskLastDone(t) && !onWeek.has(t.id))
    .map(t => ({ entryId: null, taskId: t.id, ...somedayPiece(data, t, today), rank: t.pinTop ? -.5 : -1 }));
  const items = [...weekItems, ...pool, ...someday].map((x, i) => ({ ...x, i })).sort((a, b) => b.rank - a.rank || a.i - b.i).filter(x => x.minutes && x.minutes <= minutes);   // a 0-minute task isn't something to fill time with
  const options = [], seen = new Set();
  for (const x of items) {
    const option = [x];
    if (x.minutes <= minutes / 2) {
      const partner = items.find(y => y !== x && y.taskId !== x.taskId && x.minutes + y.minutes <= minutes);
      if (partner) option.push(partner);
    }
    const key = option.map(o => `${o.taskId}:${o.partId}`).sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key); options.push(option);
  }
  return options;
}
// The line on This Week; a week of only 0-minute tasks isn't empty. Daily tasks are in it when she counts them toward her time.
function weekPlannedText(data) {
  const daily = data.week ? [0, 1, 2, 3, 4, 5, 6].reduce((n, d) => n + dailyLoad(data, addDays(data.week.weekStart, d)), 0) : 0, minutes = plannedMinutes(data) + daily;
  return !minutes && (data.week?.entries || []).some(e => !e.skipped && entryTask(data, e) && !taskHelper(data, entryTask(data, e))) ? 'No time needed' : plannedText(minutes) + (daily ? ' with daily tasks' : '');
}
function pocketItemName(data, item) {
  const task = data.tasks.find(t => t.id === item.taskId), part = item.partId ? task.parts.find(p => p.id === item.partId) : entryStep(data, { taskId: item.taskId, id: item.entryId });
  return part ? `${task.name}: ${part.name}` : task.name;
}
