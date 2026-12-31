/* O7 task timer (her answers 2026-12-19): "Start timer" in a planned task's menu on This Week, or a tap on its minutes on Today (S258). While it
   runs, a bar above the bottom menu shows the task, the time counting up, Pause, a check mark (Stop: done) and Cancel; it lives in the
   saved document (data.timer), so it carries on across pages and after the app is closed.
   Stop marks the task (or the one step on that line) done today with the minutes taken, with Undo; the task's (or
   step's) minutes become the average of its last 3 timed runs (target.timedRuns). Cancel throws the time away.
   data.timer: { entryId, taskId, partId, startedAt (ms), pausedMs (time spent paused), pausedAt (ms or null),
   forDate (started on Next week, S185: the turn it is for; entryId is null then),
   steps ([{ entryId, partId }]: all of a task's steps on one day timed together; Stop shares the minutes out by how long each is set to),
   everyDay (true for a daily task, which has no line on the week),
   tick (true for one step started from a Steps bar, S298: Stop ticks it as its box does) } */
const TIMER_RUNS = 3;
function timerElapsed(timer, now = Date.now()) {
  if (!timer) return 0;
  return Math.max(0, (timer.pausedAt || now) - timer.startedAt - (timer.pausedMs || 0));
}
function timerMinutes(ms) { return Math.max(1, Math.round(ms / 60000)); }
function timerClock(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(sec).padStart(2, '0')}`;
}
// Adds one timed run to a task or step and sets its minutes to the average of the last 3 (plain function).
function recordTimedRun(task, part, minutes) {
  if (!taskMinutes(task)) return;   // she set it to 0: timing it once doesn't give it minutes
  const target = part || task;
  target.timedRuns = [...(target.timedRuns || []), minutes].slice(-TIMER_RUNS);
  const avg = Math.max(1, Math.round(target.timedRuns.reduce((a, b) => a + b, 0) / target.timedRuns.length));
  if (part) {
    part.minutes = avg;
    // Untimed steps share what is left of the task's minutes; keep a little room for each of them.
    const untimed = task.parts.filter(p => p.minutes === null).length, timed = task.parts.reduce((n, p) => n + (p.minutes || 0), 0);
    if (untimed && timed + untimed > task.minutes) task.minutes = Math.min(600, timed + 5 * untimed);
  } else if (!(task.parts.length && task.parts.every(p => p.minutes !== null))) task.minutes = Math.min(600, avg);
  return avg;
}

function startTimer(entryId) {
  const e = findEntry(appData, entryId); if (!e || appData.timer) return;
  openEntry = null;
  commitChange('Start timer', d => { d.timer = { entryId, taskId: e.taskId, partId: e.partId || null, startedAt: Date.now(), pausedMs: 0, pausedAt: null }; });
}
// Started from Next week (S185): line = 'taskId:partId:shown date'.
function startAheadTimer(line) {
  const [taskId, partId, forDate] = line.split(':'); if (!findTask(taskId) || appData.timer) return;
  const next = takesTurns(findTask(taskId)) && previewNextWeek(appData, todayString()), step = next && next.entries.find(e => e.taskId === taskId && addDays(next.weekStart, e.day) === forDate)?.step;   // S340
  openEntry = null;
  commitChange('Start timer', d => { d.timer = { entryId: null, taskId, partId: partId || null, forDate, ...(step ? { step } : {}), startedAt: Date.now(), pausedMs: 0, pausedAt: null }; });
}
// All the open steps of a grouped line at once (S257, S258). keys: its lines, 'e:id' or 'p:taskId:partId:shown date'.
function startStepsTimer(keys) {
  if (appData.timer) return;
  const steps = keys.map(k => { if (k[0] === 'p') return { entryId: null, partId: k.split(':')[2] }; const e = k[0] === 'e' && findEntry(appData, k.slice(2)); return e && !e.done ? { entryId: e.id, partId: e.partId } : null; }).filter(Boolean);
  const taskId = lineTaskId(keys[0]); if (!steps.length || !findTask(taskId)) return;
  openEntry = null;
  commitChange('Start timer', d => { d.timer = { entryId: null, taskId, partId: null, steps, ...(keys[0][0] === 'p' ? { forDate: keys[0].split(':')[3] } : {}), startedAt: Date.now(), pausedMs: 0, pausedAt: null }; });
}
function startDailyTimer(taskId) {
  if (appData.timer || !findTask(taskId)) return;
  openEntry = null;
  commitChange('Start timer', d => { d.timer = { entryId: null, taskId, partId: null, everyDay: true, startedAt: Date.now(), pausedMs: 0, pausedAt: null }; });
}
// One step from a Steps bar or Today (S298), planned or not: Stop ticks it like its box does.
function startStepTimer(taskId, partId) {
  if (appData.timer || !findTask(taskId) || !stepsOf(findTask(taskId)).some(p => p.id === partId)) return;
  openStepRow = null;
  commitChange('Start timer', d => { d.timer = { entryId: null, taskId, partId, tick: true, startedAt: Date.now(), pausedMs: 0, pausedAt: null }; });
}
// Whole minutes shared out by weight; they add up to the total (at least 1 each).
function shareMinutes(total, weights) {
  const all = weights.reduce((a, b) => a + b, 0); let sum = 0, given = 0;
  return weights.map(w => { sum += all ? w : 1; const upTo = Math.round(total * sum / (all || weights.length)), n = upTo - given; given = upTo; return Math.max(1, n); });
}
function pauseTimer() {
  const t = appData.timer; if (!t) return;
  const now = Date.now();
  saveQuietly(d => { d.timer = t.pausedAt ? { ...t, pausedMs: (t.pausedMs || 0) + now - t.pausedAt, pausedAt: null } : { ...t, pausedAt: now }; });
  renderTimerBar();
}
function cancelTimer() {
  if (!appData.timer) return;
  if (commitChange('Cancel timer', d => { d.timer = null; })) showUndoToast('Timer cancelled');
}
function stopTimer() {
  const t = appData.timer; if (!t) return;
  const minutes = timerMinutes(timerElapsed(t)), today = todayString();
  const task = findTask(t.taskId);
  if (!task) { commitChange('Cancel timer', d => { d.timer = null; }); return; }
  commitChange('Done', d => {
    d.timer = null;
    const task = d.tasks.find(x => x.id === t.taskId);
    if (t.tick) { finishStep(d, task, t.partId, minutes, today); return; }
    if (t.everyDay) { finishDaily(d, task, minutes, today); return; }
    const steps = (t.steps || []).filter(s => task.parts.some(p => p.id === s.partId)); if (t.steps && !steps.length) return;
    if (!t.steps) { finishTimed(d, t, minutes, today); return; }
    const shares = shareMinutes(minutes, steps.map(s => partMinutes(task, task.parts.find(p => p.id === s.partId))));
    steps.forEach((s, i) => finishTimed(d, { ...t, ...s }, shares[i], today));
  });
}
// A daily task: done for today, or the time goes on the mark it already has.
function finishDaily(d, task, minutes, today) {
  const step = stepToday(task, today);   // S340: a turn's time is its step's
  recordTimedRun(task, step, minutes); touch(task);
  const had = d.doneLog.filter(l => l.taskId === task.id && l.everyDay && l.date === today), id = !had.length || taskLastDone(task) !== today ? markDone(d, task.id, null, true, today) : had.length === 1 && !had[0].partId ? had[0].id : null;
  const log = d.doneLog.find(l => l.id === id); if (log) touch(log).minutes = minutes;
}
function finishStep(d, task, partId, minutes, today) {
  const part = stepsOf(task).find(p => p.id === partId); if (!part) return;
  recordTimedRun(task, part, minutes); touch(part); touch(task); setStepDone(d, task.id, partId, true, today);
  const log = [...d.doneLog].reverse().find(l => l.taskId === task.id && (l.turnStep || l.partId) === partId && l.date === today); if (log) touch(log).minutes = minutes;
}
// One timed task or step. t: { entryId, taskId, partId, forDate }. Used inside commitChange.
function finishTimed(d, t, minutes, today) {
  const task = d.tasks.find(x => x.id === t.taskId), part = t.partId && task.parts.find(p => p.id === t.partId);
  if (t.partId && !part) return;
  ensureWeek(d, today);
  // The line it was started from; after a re-plan, the same task's open line this week; else a new done line today.
  // Started from Next week: that turn's line when its week has begun, or the done line when it was ticked meanwhile.
  const mine = x => x.taskId === t.taskId && (x.partId || null) === (t.partId || null), ahead = t.forDate > addDays(d.week.weekStart, 6);
  let e = d.week.entries.find(x => x.id === t.entryId) || (t.forDate && d.week.entries.find(x => mine(x) && !x.skipped && (ahead ? x.ahead && x.done && x.forDate === t.forDate : addDays(d.week.weekStart, x.day) === t.forDate))) || (!ahead && d.week.entries.find(x => x.taskId === t.taskId && (x.partId || null) === (t.partId || null) && !x.done && !x.skipped));
  const step = takesTurns(task) ? (e ? entryStep(d, e) : task.turnSteps.find(p => p.id === t.step)) || nextSteps(task)[0] : null;   // S340
  recordTimedRun(task, part || step, minutes); touch(task); if (part || step) touch(part || step);
  if (e && e.done) { const log = d.doneLog.find(l => l.id === e.doneLogId); if (log) { log.minutes = minutes; touch(log); } return; }
  if (ahead) { const id = markAhead(d, t.taskId, t.partId || null, t.forDate, today); d.doneLog.find(l => l.id === id).minutes = minutes; return; }
  const logId = markDone(d, t.taskId, t.partId, false, today, e?.late, e?.forDate, step?.id);
  const log = d.doneLog.find(l => l.id === logId); log.minutes = minutes;
  if (!e) { e = newEntry({ taskId: t.taskId, partId: t.partId, day: dayIndex(today, firstWeekday(d)) }); d.week.entries.push(e); }
  Object.assign(e, { done: true, doneDate: today, doneLogId: logId, day: Math.max(e.day, 0) }); touch(e);
}

// The bar above the bottom menu (fixed, so it stays on every page); the clock updates every second.
let timerTick = null;
function renderTimerBar() {
  let bar = document.getElementById('timerBar');
  const t = typeof appData !== 'undefined' && appData ? appData.timer : null;
  document.body.classList.toggle('has-timer', !!t);
  if (!t) { bar?.remove(); clearInterval(timerTick); timerTick = null; return; }
  const task = findTask(t.taskId), part = task && !t.steps && (t.partId ? stepsOf(task).find(p => p.id === t.partId) : t.everyDay ? stepToday(task, todayString()) : entryStep(appData, { taskId: t.taskId, id: t.entryId, step: t.step }));
  const name = task ? (part ? `${task.name}: ${part.name}` : task.name) : 'Task';
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'timerBar'; bar.className = 'timer-bar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Timer');
    bar.addEventListener('click', event => {
      const b = event.target.closest('[data-timer]'); if (!b) return;
      ({ pause: pauseTimer, stop: stopTimer, cancel: cancelTimer })[b.dataset.timer]();
    });
    document.body.append(bar);
  }
  const paused = !!t.pausedAt;
  bar.classList.toggle('paused', paused);
  bar.innerHTML = `<span class="timer-icon" aria-hidden="true">${icon('timer')}</span>
    <span class="timer-text"><span class="timer-name">${escapeHtml(name)}</span><span class="timer-clock" role="timer">${timerClock(timerElapsed(t))}${paused ? ' · Paused' : ''}</span></span>
    <button type="button" class="iconbtn" data-timer="pause" title="${paused ? 'Resume' : 'Pause'}" aria-label="${paused ? 'Resume timer' : 'Pause timer'}">${icon(paused ? 'resume' : 'pause')}</button>
    <button type="button" class="iconbtn timer-done" data-timer="stop" title="Done" aria-label="Stop timer and mark done">${icon('check')}</button>
    <button type="button" class="iconbtn" data-timer="cancel" title="Cancel timer" aria-label="Cancel timer">${icon('close')}</button>`;
  clearInterval(timerTick); timerTick = null;
  if (!paused) timerTick = setInterval(() => { const c = document.querySelector('#timerBar .timer-clock'); if (c && appData.timer) c.textContent = timerClock(timerElapsed(appData.timer)); }, 1000);
}
