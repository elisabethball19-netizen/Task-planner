/* Task library data: groups and tasks, plain functions only (no screen code).
   Task shape:
   { id, groupId, name, every, unit ('day'|'week'|'month'|'year'), minutes,
     kind (the Schedule choice, her design 2026-12-19, D14): 'turn' = Let the app decide when to schedule it (rhythm,
       on the days left ticked), 'always' / 'pinned' = Schedule days ('always' when 6 or 7 days are picked: a daily task,
       not counted in the week's hours; 'pinned' otherwise: on each picked day every week), 'interval' = Schedule
       intervals (exactly every `every` `unit`s from startDate, on the date),
     pinnedDay (first picked day of a 'pinned' task, kept for older code and backups), startDate ('interval': first date),
     months ([] = all year, else 1-12),
     parts ([{ id, name, minutes (null = shares the task's minutes), lastDone, changedAt,
       notes (S298) and tags (S297) of the step itself; missing = none }]) — shown as 'Steps', lastDone ('YYYY-MM-DD' or null),
     days (0 = Monday ... 6 = Sunday; 'turn' and 'always': days it may go on, missing or [] = any day; 'pinned': its days),
     who (a person's id from Settings > People when someone else does it: planned, but never on her weekly time; missing = her),
     rhythmSince ('YYYY-MM-DD': 'How often' suggestions only look at times done from this day on; set when she answers one or changes the rhythm),
     notes (her own note, like the filter size; missing = none),
     until ('interval': last day it may fall on; missing = never ends), evenAway (old, unread since S137),
     noTrips, noCompany, noHolidays ('Don’t schedule during trips / during company / on holidays', S137, S343; missing = off, but noTrips missing = on for a
       Roughly task without Must get done, and false = she turned it off, S146: read it through offTrips in js/plan.js),
     newIn (S378: the lists where a new task still stands on top until she confirms it there: NEW_IN, the tabs of Company, trips and holidays, for repeating ones, and 'outdoor' for all; missing = none),
     mustDo ('turn' only, S135: true = always gets a spot when it's due, even in a full week, and a missed one moves to today until done), canWait ('turn' only, S218: true = may wait a whole other turn in full weeks; never with mustDo),
     monthWeeks ('interval' in months or years, S209, her yes 2026-12-28; missing = on startDate's date): { weekday (0 = Monday),
       weeks: some of 1-4 and 5 = the last, weekdays (S303, only with more than one: all of them, weekday = the first; read
       through weekdaysOf, made by makeMonthWeeks) }, like the third and fourth Thursday or the last Monday and Wednesday. startDate needs not be such a day: the first
       one on or after it counts. (Before v296: onWeekday 'nth' / 'last', read from startDate; weekdayToWeeks changes it once.)
     bySteps (true = a one-time task made with Split it up, S235: its steps are planned one at a time, never as a whole),
     after ('turn' only, S338, her ask 2026-12-31: make bathroom cleaner once the bathrooms were cleaned 10 times; missing = none):
       { taskId, times, each (true = each step of that task done counts as one time, else the whole task as often as its least done step),
         had (times done before she set it, her Done so far), since (time it was set) }. It is due once that task was done `times` times since
         this one was last done (afterUses in js/plan.js); every / unit then only hold a guess of how often that is (afterRhythm),
     turnSteps (S340, her yes 2026-12-31: check the credit report at Equifax, Experian and TransUnion in turn; missing = none): the steps of a repeating
       task whose steps take turns, same shape as parts, which is [] then, so planning takes it as a task without steps: each turn of it is one step.
       Read the steps through stepsOf, whose turn it is through nextSteps / entryStep (js/plan.js). Done marks have partId null and turnStep, stepPrev
       (that step's date before) and nextWas (nextStep before). nextStep = the step she picked to go next (Do next), turnFrom = the last one picked so,
     pinTop (true = a one-time task she pinned, goes first into spare time, S233), dueDate (one-time tasks: 'YYYY-MM-DD' to plan it on, or null = no date), paused (true = in Paused),
     link (O9, her design 2026-12-19; missing = none): { taskId, partId (S167, missing = the whole task), roughly, days, before }: goes `days` days after (or
       before) that task, 0 = the same day. roughly false = only planned when that task is (mop 0 days after sweep, fold
       1 day after wash, feed starter 1 day before bread); it waits for it. roughly true = keeps its own rhythm, but goes
       near the linked day when both are in the week, never on the wrong side of the main task: 0 days before = the same
       day or up to 2 days before (towels, then laundry), 0 days after = the reverse (S138),
     apart (S165, missing = none): [{ taskId, partId, part }] never on the same day as that task (partId: only that step);
       part = only this step of the task itself. Kept on one of the two tasks, it counts for both (apartRules in js/plan.js). changedAt }
   tags (her ask 2026-12-22: groups became tags, for filtering and search only, never shown on rows): [ids in data.groups],
   repeats (false = a one-time task: no rhythm, days or months; was the group's weekly switch),
   groupId (the group it was in before tags: kept, unused, so older versions and backups still read it).
   Tag shape (stored in data.groups, the old group list): { id, name, weekly (old group switch, unused since tags),
     together (true = its tasks are planned on the same day where possible; missing = off), changedAt }
   A task with parts takes its last-done from its parts. Its minutes are the sum of its parts when every
   part has minutes; otherwise task.minutes is the whole task and untimed parts share what is left evenly. */
const UNITS = ['day', 'week', 'month', 'year'];
const KINDS = ['turn', 'always', 'pinned', 'interval'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DEFAULT_MINUTES = 15;
const NEW_IN = ['noCompany', 'noTrips', 'noHolidays'];
// A task may take 0 minutes, like a reminder or something done anyway (her ask 2026-12-27, S133): it is planned as usual,
// uses none of the week's time, and its rows show no minutes.
function minutesText(minutes) { return minutes ? `${minutes} min` : ''; }
// What was typed in How long, which is optional for every task (her asks 2026-12-22 and 2026-12-27, S128): empty counts
// as 15 min, or more when steps with their own minutes need more than that.
function typedMinutes(typed, parts = []) {
  if (String(typed).trim()) return Number(typed);
  const timed = parts.reduce((sum, p) => sum + (p.minutes ?? 0), 0), untimed = parts.filter(p => p.minutes === null).length;
  return Math.max(DEFAULT_MINUTES, untimed ? timed + 5 * untimed : 0);
}

function localDateString(date = new Date()) {
  const pad = v => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function isDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number), date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function makeTask(fields = {}) {
  const task = {
    id: newId(), groupId: null, tags: [], repeats: true, name: '', every: 1, unit: 'week', minutes: DEFAULT_MINUTES,
    kind: 'turn', pinnedDay: null, months: [], parts: [], lastDone: null, paused: false, ...fields
  };
  task.parts = (task.parts || []).map(part => ({ id: newId(), name: '', minutes: null, lastDone: null, ...part, changedAt: Date.now() }));
  return touch(task);
}
function makeGroup(name, weekly = true) { return touch({ id: newId(), name, weekly }); }
// Old groups: weekly ones held tasks on a rhythm, other groups one-time tasks. Since tags (2026-12-22) only the
// first load reads it, to set task.repeats (normalizeData in js/state.js).
function isWeeklyGroup(group) { return !!group && group.weekly !== false; }
// A repeating task has a rhythm; repeats false = one-time (like packing for a trip).
function isRepeating(task) { return !!task && task.repeats !== false; }
/* What an About every task does in a full week (S218, her ask 2026-12-29: 'remember which tasks I allow to be put off'), one setting
   with three choices: null = slips into the next week at most, 'must' = Must get done (task.mustDo, S135), 'wait' = may wait a whole
   other turn (task.canWait). Edit task's 'In a full week', the Full weeks window and This Week's Didn't fit list all set it here. */
// The third part says what each one means (S269, her question and yes 2026-12-30 2:44 PM). Short names since S290 (2026-12-30 4:28 PM):
// before, Must get done / Can slip a week / Can wait longer; comments and older docs still say those.
const FULL_WEEK = [['must', 'Must do', 'It’s always scheduled the week it’s due'], ['', 'Can slip', 'If it doesn’t fit this week, it’s scheduled next week'], ['wait', 'Can wait', 'May skip a whole turn before it’s rescheduled']];
// The last one with the task's own time in it: 'a whole month', '3 whole weeks' (her wording 2026-12-30 3:13 PM, S273).
const mayWait = (every, unit) => `May skip ${every > 1 ? `${every} whole ${unit}s` : `a whole ${unit}`} before it’s rescheduled`;
function fullWeek(task) { return mustDo(task) ? 'must' : canWait(task) ? 'wait' : ''; }
function setFullWeek(task, value) { delete task.mustDo; delete task.canWait; if (value === 'must') task.mustDo = true; else if (value === 'wait') task.canWait = true; return task; }
function canWait(task) { return !!task?.canWait && !task.mustDo && task.kind === 'turn' && isRepeating(task); }
// How a task waits for another one to be done a number of times (S338), or null.
function afterOf(task) { return task?.after?.taskId && task.kind === 'turn' && isRepeating(task) ? task.after : null; }
// A Roughly task with 'Must get done' on (S135).
function mustDo(task) { return !!task?.mustDo && task.kind === 'turn' && isRepeating(task); }
/* S340 Steps take turns: a task's steps, and which come up next, the one done longest ago first. Never done, or done on the same day: in their own
   order, starting at the one she last picked with Do next (turnFrom), so one that was up stays next when another is done out of turn. n: that many turns in a row. */
function takesTurns(task) { return !!task?.turnSteps?.length; }
function stepsOf(task) { return takesTurns(task) ? task.turnSteps : task.parts; }
function nextSteps(task, n = 1) {
  const list = task.turnSteps.map((step, i) => ({ step, i, at: step.lastDone || '' })), out = [], from = Math.max(0, task.turnSteps.findIndex(p => p.id === task.turnFrom)), place = x => (x.i - from + list.length) % list.length;
  for (let k = 0; k < n; k++) {
    const next = (!k && list.find(x => x.step.id === task.nextStep)) || [...list].sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : place(a) - place(b))[0];
    next.at = `~${String(k).padStart(6, '0')}`; out.push(next.step);
  }
  return out;
}
// A task's last done date is that of its last turn.
function turnsLastDone(task) { return task.turnSteps.reduce((d, p) => p.lastDone && (!d || p.lastDone > d) ? p.lastDone : d, null); }
// The step a daily task shows today: the one done today, else the next.
function stepToday(task, today) { return !takesTurns(task) ? null : (taskLastDone(task) === today && task.turnSteps.findLast(p => p.lastDone === today)) || nextSteps(task)[0]; }
// A task's tags, or a step's own (S297). anyTags: the task's and its steps', for search and filters.
function anyTags(data, task) { return [...new Set([task, ...stepsOf(task)].flatMap(x => taskTags(data, x)))]; }
function hasTag(task, tagId) { return [task, ...stepsOf(task)].some(x => (x.tags || []).includes(tagId)); }
function taskTags(data, task) { return (task.tags || []).map(id => data.groups.find(g => g.id === id)).filter(Boolean); }
// Who does a task when it isn't her (her go 2026-12-23): the person's record, or null for her own tasks. The person
// marked 'This is me' counts as her, and so does someone deleted from People.
// With 'Who does it?' turned off in Settings > Display (S127) every task counts as hers: no name shows, so its minutes
// can't quietly go missing from her week. The names stay on the tasks for when it's turned on again.
function showsWho(data) { return data.settings?.showWho !== false; }
function taskHelper(data, task) { const p = showsWho(data) && task?.who && (data.people || []).find(x => x.id === task.who); return p && !p.me ? p : null; }
function helperName(data, task) { return taskHelper(data, task)?.name || ''; }
// Which bunch a task is planned with (its first tag with Plan together on), kept apart per person: someone else doing a
// task upstairs saves her no trip. null = planned by itself.
// partId: a step goes with its own tag that plans together, else with its task's (S297).
function togetherTag(data, task, partId = null) { const on = x => x && taskTags(data, x).find(g => g.together); return on(takesTurns(task) ? nextSteps(task)[0] : partId && task.parts.find(p => p.id === partId)) || on(task) || null; }
function togetherKey(data, task, partId = null) { const tag = togetherTag(data, task, partId); return tag ? `${tag.id}:${taskHelper(data, task)?.id || ''}` : null; }
function tagKey(name) { return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
// Tag names to ids, making a tag for each new name (inside a commitChange draft).
function tagIdsFor(draft, names) {
  const ids = [];
  for (const raw of names) {
    const name = String(raw || '').trim().replace(/\s+/g, ' '); if (!name) continue;
    let tag = draft.groups.find(g => tagKey(g.name) === tagKey(name));
    if (!tag) { tag = makeGroup(name); draft.groups.push(tag); }
    if (!ids.includes(tag.id)) ids.push(tag.id);
  }
  return ids;
}

// The task a task is linked to, if it still exists as a weekly, not-daily task (otherwise the link is ignored).
// A paused main task keeps the link: a 'needs' task then waits, a 'with' task goes on its own.
/* A task may follow several others (S191, her yes 2026-12-28): task.link is the one made first, task.moreLinks the rest in order. */
function taskLinks(task) { return [task?.link, ...(task?.moreLinks || [])].filter(l => l?.taskId); }
function setTaskLinks(task, links) { delete task.link; delete task.moreLinks; if (links.length) task.link = links[0]; if (links.length > 1) task.moreLinks = links.slice(1); return task; }
// The task a link names, or null when it can't be followed (gone, daily, one-time, or a circle).
function linkMain(data, task, link = task.link) {
  const l = link?.taskId && data.tasks.find(t => t.id === link.taskId);
  if (!l || l.id === task.id || l.kind === 'always' || linksBackTo(data, l, task.id)) return null;
  return isRepeating(l) ? l : null;
}
// The links planning goes by, first made first.
function activeLinks(data, task) { return taskLinks(task).filter(l => linkMain(data, task, l)); }
function linkLeader(data, task) { const link = activeLinks(data, task)[0]; return link ? linkMain(data, task, link) : null; }
// The step of the main task a link follows (S167, her ask 2026-12-28), null = the whole task, also once that step is deleted.
function linkStep(data, link) { return link?.partId && data.tasks.find(t => t.id === link.taskId)?.parts.some(p => p.id === link.partId) ? link.partId : null; }
// Whether a line (or a task and step picked for the week) is what the link follows.
function linkFollows(data, link, x) { const step = linkStep(data, link); return x.taskId === link.taskId && (!step || !x.partId || x.partId === step); }
function linkName(data, link) { return apartName(data, { taskId: link.taskId, partId: linkStep(data, link) }); }
// Whether following a task's links ends up at this id: a circle has no main task, so nobody waits for anybody.
function linksBackTo(data, task, id, seen = new Set()) {
  if (!task || seen.has(task.id)) return false;
  seen.add(task.id);
  return taskLinks(task).some(l => l.taskId === id || linksBackTo(data, data.tasks.find(t => t.id === l.taskId), id, seen));
}
// Her wording (2026-12-19): 'the same day as Sweep floors', 'the day after Wash laundry', '3 days before Make bread';
// Roughly (clearer since S138): 'the same day as Wash laundry or up to 2 days before', 'about 3 days before Make bread'.
function linkText(link, leaderName) {
  const n = Math.max(0, link.days || 0), side = link.before ? 'before' : 'after';
  if (link.roughly) return n ? `about ${n === 1 ? '1 day' : `${n} days`} ${side} ${leaderName}` : `the same day as ${leaderName} or up to 2 days ${side}`;
  return !n ? `the same day as ${leaderName}` : n === 1 ? `the day ${side} ${leaderName}` : `${n} days ${side} ${leaderName}`;
}
/* The Keep apart lines a task's editor shows (S165): its own, and the ones kept on other tasks that name it (from = that task). */
function apartLines(data, task) {
  const real = x => { const t = data.tasks.find(t => t.id === x.taskId); return t && t.id !== task.id && (!x.partId || t.parts.some(p => p.id === x.partId)) && (!x.part || task.parts.some(p => p.id === x.part)); };
  return [...(task.apart || []).map(x => ({ taskId: x.taskId, partId: x.partId || null, part: x.part || null, from: null })),
    ...data.tasks.flatMap(t => t.id === task.id ? [] : (t.apart || []).filter(x => x.taskId === task.id).map(x => ({ taskId: t.id, partId: x.part || null, part: x.partId || null, from: t.id })))].filter(real);
}
function apartName(data, x) { const t = data.tasks.find(t => t.id === x.taskId), p = x.partId && t.parts.find(p => p.id === x.partId); return p ? `${t.name}: ${p.name}` : t.name; }
// Throws a plain-language Error when a task cannot be saved.
function validateTask(task, groups) {
  if (!String(task.name || '').trim()) throw Error('Give the task a name.');
  if (!Number.isInteger(task.every) || task.every < 1 || task.every > 999) throw Error('How often must be a whole number from 1 to 999.');
  if (!UNITS.includes(task.unit)) throw Error('Pick days, weeks, months or years.');
  if (!KINDS.includes(task.kind)) throw Error('Pick when the task shows.');
  if (task.kind === 'pinned' && !(pinnedDays(task).length && pinnedDays(task).every(d => Number.isInteger(d) && d >= 0 && d <= 6))) throw Error('Pick the days for this task.');
  if (task.kind === 'interval' && !isDateString(task.startDate)) throw Error('Pick the first date.');
  if (task.kind === 'interval' && task.until && (!isDateString(task.until) || task.until < task.startDate)) throw Error('Pick an end date on or after the first date.');
  if (afterOf(task) && !(Number.isInteger(task.after.times) && task.after.times >= 1 && task.after.times <= 500)) throw Error('Times go from 1 to 500.');
  if (task.monthWeeks !== undefined) {
    const w = task.monthWeeks;
    if (!w || !Number.isInteger(w.weekday) || w.weekday < 0 || w.weekday > 6 || (w.weekdays !== undefined && (!Array.isArray(w.weekdays) || !w.weekdays.length || w.weekdays.some(n => !WEEKDAYS[n]))) || !Array.isArray(w.weeks) || !w.weeks.length || w.weeks.some(n => !WEEK_WORDS[n])) throw Error('Pick at least one week of the month.');
    if (task.kind === 'interval' && task.until && task.until < firstTurn(task)) throw Error('Pick an end date on or after the first date.');
  }
  if (!Array.isArray(task.months) || task.months.some(m => !Number.isInteger(m) || m < 1 || m > 12)) throw Error('The active months are not valid.');
  if (!Array.isArray(task.parts)) throw Error('The steps are not valid.');
  const check = (minutes, what) => { if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600) throw Error(`${what} must be from 0 to 600 minutes.`); };
  if (stepsOf(task).length) {
    stepsOf(task).forEach((part, i) => {
      if (!String(part.name || '').trim()) throw Error(`Give step ${i + 1} a name.`);
      if (part.minutes !== null) check(part.minutes, `Step ${i + 1}`);
      if (part.lastDone !== null && !isDateString(part.lastDone)) throw Error('A last-done date is not valid.');
    });
    if (takesTurns(task)) check(task.minutes, 'How long');
    const untimed = task.parts.filter(p => p.minutes === null).length;
    if (untimed) {
      check(task.minutes, 'How long');
      const timed = task.parts.reduce((sum, p) => sum + (p.minutes ?? 0), 0);
      if ((timed || task.minutes) && timed + untimed > task.minutes) throw Error('The steps with minutes use up the whole task. Raise the task’s minutes or give every step its minutes.');
    }
  } else check(task.minutes, 'How long');
  if (task.days !== undefined && (!Array.isArray(task.days) || task.days.some(d => !Number.isInteger(d) || d < 0 || d > 6))) throw Error('The days are not valid.');
  if (task.lastDone !== null && !isDateString(task.lastDone)) throw Error('The last-done date is not valid.');
}

// Weekdays a task may land on (all seven when none are picked). Set-day tasks use their own day.
function taskDays(task) { return Array.isArray(task.days) && task.days.length && task.days.length < 7 ? task.days : [0, 1, 2, 3, 4, 5, 6]; }
// The days a Schedule days task goes on (older set-day tasks have only pinnedDay).
function pinnedDays(task) { return Array.isArray(task.days) && task.days.length ? [...task.days].sort() : Number.isInteger(task.pinnedDay) ? [task.pinnedDay] : []; }
function allowedOn(task, weekday) { return task.kind === 'interval' || (task.kind === 'pinned' ? pinnedDays(task) : taskDays(task)).includes(weekday); }
/* Which day of the month an Exactly every task in months or years falls on: the same date as its first one, or a weekday in
   the weeks she picked (S209), like the first Friday or the third and fourth Thursday. */
const WEEK_WORDS = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', 5: 'last' };
function ordinal(n) { return n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); }
// The task's weeks where they count (null = the same date).
function monthWeeksOf(task) { return task.monthWeeks && ['month', 'year'].includes(task.unit) && isDateString(task.startDate) ? task.monthWeeks : null; }
// The week of its month a date is in, as a choice: the 1st-28th by number, later ones the last.
function weekOfMonth(date) { const day = Number(date.slice(8, 10)); return day > 28 ? 5 : Math.ceil(day / 7); }
// Its weekdays (S303, her ask 2026-12-30: more than one, each in every week she picked).
function weekdaysOf(w) { return w.weekdays?.length ? w.weekdays : [w.weekday]; }
function makeMonthWeeks(weekdays, weeks) { const d = [...new Set(weekdays)].sort((a, b) => a - b); return { weekday: d[0], weeks: [...weeks].sort((a, b) => a - b), ...(d.length > 1 ? { weekdays: d } : {}) }; }
// 'third and fourth Thursday', 'last Monday and Wednesday', 'first Mon, Wed and Fri' (short names from three on).
function weeksText(w) {
  const list = l => l.join(', ').replace(/, ([^,]*)$/, ' and $1'), days = weekdaysOf(w);
  return `${list([...w.weeks].sort((a, b) => a - b).map(n => WEEK_WORDS[n]))} ${list(days.map(d => (days.length > 2 ? SHORT_DAYS : WEEKDAYS)[d]))}`;
}
// Its dates in the month of `date`; the fourth and the last can be the same day.
function weeksInMonth(date, w) {
  const m = `${date.slice(0, 7)}-01`;
  return [...new Set(weekdaysOf(w).flatMap(weekday => {
    const first = addDays(m, (weekday - weekdayOf(m) + 7) % 7), fifth = addDays(first, 28), last = fifth.slice(0, 7) === m.slice(0, 7) ? fifth : addDays(first, 21);
    return w.weeks.map(n => n === 5 ? last : addDays(first, 7 * (n - 1)));
  }))].sort();
}
// The first month (as its 1st) that has one of its dates on or after startDate; every N months or years counts from there.
function firstWeeksMonth(task, w) {
  const m = `${task.startDate.slice(0, 7)}-01`;
  return weeksInMonth(m, w).some(d => d >= task.startDate) ? m : addMonthsClamped(m, task.unit === 'year' ? 12 : 1);
}
function firstTurn(task) { const w = monthWeeksOf(task); return w ? weeksInMonth(firstWeeksMonth(task, w), w).find(d => d >= task.startDate) : task.startDate; }
// Older data (before v296): 'nth' / 'last' read from startDate become weeks (js/state.js, normalizeData).
function weekdayToWeeks(task) {
  if (!task || task.onWeekday === undefined) return task;
  const { onWeekday, ...rest } = task, start = task.startDate;
  if (rest.monthWeeks || task.kind !== 'interval' || !['month', 'year'].includes(task.unit) || !isDateString(start) || !['nth', 'last'].includes(onWeekday)) return rest;
  const last = addDays(start, 7).slice(0, 7) !== start.slice(0, 7);
  return { ...rest, monthWeeks: { weekday: weekdayOf(start), weeks: [onWeekday === 'last' && last ? 5 : weekOfMonth(start)] } };
}
// 'on the first Friday', 'on the 1st', 'on the fourth Thursday of November', 'on Nov 26'.
function monthDayText(date, unit, w) {
  const day = Number(date.slice(8, 10)), month = Number(date.slice(5, 7)) - 1;
  if (w) return `on the ${weeksText(w)}${unit === 'year' ? ` of ${new Date(2026, month, 1).toLocaleDateString('en-US', { month: 'long' })}` : ''}`;
  if (unit === 'year') return `on ${MONTHS[month]} ${day}${month === 1 && day === 29 ? ' (Feb 28 in other years)' : ''}`;
  return `on the ${ordinal(day)}${day > 28 ? ' (the last day in shorter months)' : ''}`;
}
// Dates an interval task falls on from `from` to `to` (exact: every N days, weeks, months or years from its start).
function intervalDates(task, from, to) {
  const out = [], start = task.startDate; if (!isDateString(start)) return out;
  const n = Math.max(1, task.every || 1);
  const w = monthWeeksOf(task);
  if (w) {
    const m0 = firstWeeksMonth(task, w), step = n * (task.unit === 'year' ? 12 : 1), months = d => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
    for (let k = Math.max(0, Math.floor((months(from) - months(m0)) / step)); k < 48000; k++) {
      const m = addMonthsClamped(m0, step * k); if (m > to || (task.until && m > task.until)) break;
      out.push(...weeksInMonth(m, w).filter(d => d >= start && d >= from && d <= to && !(task.until && d > task.until)));
    }
    return out;
  }
  const at = k => task.unit === 'day' ? addDays(start, n * k) : task.unit === 'week' ? addDays(start, 7 * n * k)
    : task.unit === 'month' ? addMonthsClamped(start, n * k) : dateInYear(start, Number(start.slice(0, 4)) + n * k);
  // Jump close to `from` first, then walk.
  const approx = from > start ? Math.max(0, Math.floor(daysBetween(start, from) / (rhythmDays(task) || 1)) - 1) : 0;
  for (let k = approx; k < approx + 4000; k++) { const d = at(k); if (d > to || (task.until && d > task.until)) break; if (d >= from) out.push(d); }
  return out;
}
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// "Mon–Sat", "Mon, Wed, Fri" or '' for every day.
function daysText(task) {
  const d = taskDays(task); if (d.length === 7) return '';
  const runs = []; for (const x of [...d].sort()) { const last = runs[runs.length - 1]; if (last && x === last[1] + 1) last[1] = x; else runs.push([x, x]); }
  return runs.map(([a, b]) => a === b ? SHORT_DAYS[a] : b === a + 1 ? `${SHORT_DAYS[a]}, ${SHORT_DAYS[b]}` : `${SHORT_DAYS[a]}–${SHORT_DAYS[b]}`).join(', ');
}
// How a task is scheduled, in a few words: 'Every 2 weeks', 'Every day', 'Mon–Sat', 'Mondays', 'Every 6 months from Jan 5'.
function scheduleText(task) {
  if (afterOf(task)) return afterText(task);
  if (task.kind === 'always') return daysText(task) || 'Every day';
  if (task.kind === 'pinned') { const d = pinnedDays(task); return d.length === 1 ? `${WEEKDAYS[d[0]]}s` : daysText({ days: d }); }
  if (task.kind === 'interval') return `${rhythmText(task)}${monthWeeksOf(task) ? ' ' + monthDayText(task.startDate, task.unit, monthWeeksOf(task)) : ''} from ${friendlyDate(firstTurn(task))}${task.until ? ` until ${friendlyDate(task.until)}` : ''}`;
  // Flexible tasks read 'About every 2 weeks' (her pick 2026-12-28, S207; Roughly since D15): the app picks a light day near when it's due.
  return `About ${rhythmText(task).replace(/^E/, 'e')}`;
}
// 'After Clean bathrooms is done 10 times' (S338), in the words Restock uses.
function afterText(task, data = appData) {
  const a = afterOf(task), main = data.tasks.find(t => t.id === a.taskId);
  return `After ${main ? main.name : 'another task'} is done ${a.times} ${a.times === 1 ? 'time' : 'times'}`;
}
function taskMinutes(task) {
  if (takesTurns(task)) return partMinutes(task, nextSteps(task)[0]);   // S340: one step each time
  if (!task.parts.length) return task.minutes;
  return task.parts.some(p => p.minutes === null) ? task.minutes : task.parts.reduce((sum, p) => sum + p.minutes, 0);
}
// A step's minutes: its own, or an even share of what the timed steps leave of the task's minutes.
function partMinutes(task, part) {
  if (part.minutes !== null) return part.minutes;
  if (takesTurns(task)) return task.minutes;
  if (!task.minutes) return 0;
  const untimed = task.parts.filter(p => p.minutes === null).length;
  const left = task.minutes - task.parts.reduce((sum, p) => sum + (p.minutes ?? 0), 0);
  return Math.max(1, Math.round(left / untimed));
}
// A split task is as fresh as its stalest part; one never-done part means never done.
function taskLastDone(task) {
  if (!task.parts.length) return task.lastDone;
  if (task.parts.some(p => !p.lastDone)) return null;
  const days = task.parts.map(p => p.lastDone).sort();
  return isRepeating(task) ? days[0] : days[days.length - 1];   // a one-time task was done the day its last step was (S187)
}

/* S221 (her ask 2026-12-29): a finished one-time task leaves her lists for Completed at the bottom of How often. Nothing extra is saved:
   it is its last-done date, so a new date (Schedule) or Not done brings it back. One still waiting on this week's plan isn't finished
   (a missed line in spare time, S220, isn't waiting). */
function isFinished(data, task) {
  return !isRepeating(task) && !!taskLastDone(task) && !(data.week?.entries || []).some(e => e.taskId === task.id && !e.done && !e.skipped && !e.spare);
}

// A step counts as done: today for a repeating task (S187), any day for a one-time task.
function stepIsDone(task, part, today) { return isRepeating(task) ? part.lastDone === today : !!part.lastDone; }

function rhythmText(task) {
  const unit = task.unit;
  if (task.every === 1) return unit === 'day' ? 'Every day' : `Every ${unit}`;
  return `Every ${task.every} ${unit}s`;
}
function monthsText(months) {
  if (!months.length || months.length === 12) return '';
  const sorted = [...new Set(months)].sort((a, b) => a - b), runs = [];
  for (const m of sorted) {
    const last = runs[runs.length - 1];
    if (last && m === last[1] + 1) last[1] = m; else runs.push([m, m]);
  }
  // Join a run that wraps past December into January (Nov-Feb).
  if (runs.length > 1 && runs[0][0] === 1 && runs[runs.length - 1][1] === 12) { runs[0][0] = runs.pop()[0]; }
  return runs.map(([a, b]) => a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]}–${MONTHS[b - 1]}`).join(', ');
}
function friendlyDate(value, today = new Date()) {
  if (!value) return 'Never';
  const [y, m, d] = value.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}${y !== today.getFullYear() ? ', ' + y : ''}`;
}
// One short line under a task's name: rhythm, minutes and any day or months.
function taskSummary(task, weekly = true) {
  if (!weekly) return minutesText(taskMinutes(task));
  const bits = [scheduleText(task), afterOf(task) ? `${afterCount(appData, task)} so far` : '', minutesText(taskMinutes(task))].filter(Boolean);
  if (task.kind === 'turn' && daysText(task)) bits.push(daysText(task));
  const months = monthsText(task.months);
  if (months) bits.push(months);
  if (takesTurns(task)) bits.push(`Next: ${nextSteps(task)[0].name}`);
  if (mustDo(task)) bits.push('Must do'); else if (canWait(task)) bits.push('Can wait');
  return bits.join(' · ');
}

// Least recently done first, never done at the top; a task just done drops to the bottom (her wish 2026-12-18).
// as: the task as the list saw it when it was opened (heldTask in js/library.js).
function sortByLastDone(tasks, as = t => t) {
  return tasks.map((task, i) => ({ task, i, done: taskLastDone(as(task)) || '' }))
    .sort((a, b) => a.done < b.done ? -1 : a.done > b.done ? 1 : a.i - b.i).map(x => x.task);
}
// Every day tasks about a meal (Dinner prep, Lunch boxes...) sit under Meal prep on Today, no setting
// (her ask 2026-12-18: "Just put it under meal prep and be done with it").
function isMealPrepTask(task) { return task.kind === 'always' && /\b(dinners?|lunch(es)?|breakfasts?|meals?)\b/i.test(task.name || ''); }
/* How-often sections on the Tasks page (her pick 2026-12-20, option 1: by rhythm instead of by room; rooms stay as
   each task's group label). A task's section comes from its schedule; one-time groups are 'once'. */
const RHYTHM_BUCKETS = [['daily', 'Every day'], ['fewweek', 'A few times a week'], ['weekly', 'Weekly'], ['fewweeks', 'Every few weeks'],
  ['monthly', 'Monthly'], ['fewyear', 'A few times a year'], ['yearly', 'Yearly'], ['once', 'One-time']];
// What a section's + starts with (her yes 2026-12-20): that rhythm, Roughly (Every day = daily).
const BUCKET_PRESETS = { daily: { kind: 'always', every: 1, unit: 'day' }, fewweek: { every: 3, unit: 'day' }, weekly: { every: 1, unit: 'week' },
  fewweeks: { every: 2, unit: 'week' }, monthly: { every: 1, unit: 'month' }, fewyear: { every: 3, unit: 'month' }, yearly: { every: 1, unit: 'year' } };
function rhythmBucket(task) {
  if (!isRepeating(task)) return 'once';
  if (task.kind === 'always') return 'daily';
  if (task.kind === 'pinned') { const n = pinnedDays(task).length; return n >= 6 ? 'daily' : n >= 2 ? 'fewweek' : 'weekly'; }
  const days = (Number(task.every) || 1) * ({ day: 1, week: 7, month: 30, year: 365 }[task.unit] || 7);
  return days <= 1 ? 'daily' : days <= 4 ? 'fewweek' : days <= 10 ? 'weekly' : days <= 27 ? 'fewweeks' : days <= 45 ? 'monthly' : days <= 200 ? 'fewyear' : 'yearly';
}
// 'moved to Weekly': which section resumed tasks went to, for the message (her ask and wording 2026-12-28, S163). Several sections: 'moved: 2 to Weekly, 1 to Monthly'.
function movedToText(tasks) {
  const found = RHYTHM_BUCKETS.map(([key, name]) => [name, tasks.filter(t => rhythmBucket(t) === key).length]).filter(([, n]) => n);
  return found.length === 1 ? `moved to ${found[0][0]}` : `moved: ${found.map(([name, n]) => `${n} to ${name}`).join(', ')}`;
}
function groupTasks(data, tagId) { return data.tasks.filter(t => hasTag(t, tagId)); }   // the tasks with a tag, on them or on a step

/* Starter tasks (draft defaults from docs/handoff/01-app-vision.txt; she edits freely). */
const STARTER_GROUPS = [
  ['Kitchen', [
    ['Dinner prep', 1, 'day', 30, { kind: 'always' }],
    ['Dishes and kitchen reset', 1, 'day', 15, { kind: 'always' }],
    ['Wipe counters and stove', 1, 'week', 10],
    ['Empty trash and recycling', 1, 'week', 10],
    ['Clean the fridge', 1, 'month', 20],
    ['Clean the microwave', 1, 'month', 5],
    ['Clean the oven', 3, 'month', 30]]],
  ['Bathrooms', [
    ['Bathrooms quick clean', 1, 'week', 20],
    ['Change towels', 1, 'week', 5]]],
  ['Floors', [
    ['Vacuum the main floor', 1, 'week', 30],
    ['Mop floors', 2, 'week', 30, { parts: [['Kitchen', 10], ['Entry', 10], ['Bathrooms', 10]] }],
    ['Wipe baseboards', 1, 'month', 30, { parts: [['Kitchen', 10], ['Living room', 10], ['Bedrooms', 10]] }],
    ['Deep clean carpets', 1, 'year', 90]]],
  ['Bedrooms', [
    ['Change bed sheets', 2, 'week', 20],
    ['Wash pillows', 3, 'month', 10],
    ['Flip the mattress', 6, 'month', 10]]],
  ['Laundry', [
    ['Laundry load', 1, 'day', 15, { kind: 'always' }],
    ['Clean the dryer vent', 1, 'year', 20]]],
  ['Living areas', [
    ['Tidy the entry', 1, 'week', 10],
    ['Dust living areas', 2, 'week', 15],
    ['Clean mirrors and glass', 1, 'month', 10]]],
  ['Outdoors', [
    ['Clean the gutters', 6, 'month', 60, { months: [4, 5, 10, 11] }],
    ['Wash outside windows', 1, 'year', 60, { months: [4, 5, 6, 7, 8, 9] }]]],
  ['Maintenance', [
    ['Change the furnace filter', 3, 'month', 5],
    ['Test smoke detectors', 6, 'month', 10],
    ['Seasonal clothes swap', 6, 'month', 60]]],
  ['Trips and projects', [
    ['Pack for a trip', 1, 'week', 60]], { weekly: false }]
];

function addStarterTasks(draft) {
  for (const [groupName, tasks, options = {}] of STARTER_GROUPS) {
    const group = makeGroup(groupName, options.weekly !== false); draft.groups.push(group);
    for (const [name, every, unit, minutes, extra = {}] of tasks) {
      const parts = (extra.parts || []).map(([partName, partMinutes]) => ({ name: partName, minutes: partMinutes }));
      draft.tasks.push(makeTask({ groupId: group.id, tags: [group.id], repeats: options.weekly !== false, name, every, unit, minutes, ...extra, parts }));
    }
  }
  draft.settings.setupDone = true;
}
