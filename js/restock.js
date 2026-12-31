/* Restock (S1): household supplies and the list of what is running low.
   Supply shape (data.supplies): { id, name, low (true = on the Restock list), lowSince (time it was marked), changedAt,
     boughtOn (date it was last ticked bought, missing = never),
     bought (S62, after a tick here or in Meal Rotation: what it was before, { since, at, boughtOn, askSince, askAt, askTask, asks (S312: the same for the tasks in moreAsks: { taskId, since, askAt }) }, so
       unticking puts it back; until the new week it stays under To buy, ticked; gone when marked low again or by Reset all),
     tickAt (time of the last tick or untick; the latest tap in either app wins),
     ask (D11, her picks 2026-12-23: link it to the task that uses it, and Today asks if it is running low; missing = never):
       { taskId, mode: 'before' (days before the task's next turn) | 'after' (once the task was done `times` times), days, times,
         since (time the count started: when linked or last bought), askAt (count to ask again at, after 'Still have some'),
         answered (the turn already answered: the task's last-done date then, or 'never') }
     moreAsks (S312, her ask 2026-12-30: batteries are for the air tags and the fire alarms): the links to further tasks, the same
       shape, each with its own days or times. ask is the one made first. Read them all through supplyAsks }
   Version 1 is one tap: the switch on a supply puts it on the list; ticking it there means bought; All bought clears
   the list in one tap (her S1 phone test, 2026-12-18). The only counting is
   for ask.mode 'after', from the done log (nothing extra to log).
   The list itself comes from restockList(), a plain function. The look copies Meal Rotation's shopping list
   (.master-grocery-item rows: 40px, 5px padding, thin #eee line, tick box then name). */
const STARTER_SUPPLIES = ['Dish soap', 'Dishwasher pods', 'Laundry detergent', 'All-purpose cleaner', 'Glass cleaner', 'Toilet cleaner',
  'Sponges', 'Paper towels', 'Toilet paper', 'Trash bags', 'Furnace filters', 'Light bulbs', 'Batteries'];

function makeSupply(name) { return touch({ id: newId(), name, low: false, lowSince: null }); }
// The To buy list as shown: what to buy, plus what was ticked this week, in its place (her ask 2026-12-23 12:23 PM: checked,
// muted and crossed out until the new week starts).
function toBuyList(data, today) {
  const from = weekStartOf(today, firstWeekday(data)), since = s => (s.low ? s.lowSince : s.bought.since) || 0;
  return data.supplies.filter(s => s.low || (s.bought && localDateString(new Date(s.bought.at)) >= from)).sort((a, b) => since(a) - since(b));
}
// What to buy, oldest first (the thing that ran low first is at the top).
function restockList(data) { return data.supplies.filter(s => s.low).sort((a, b) => (a.lowSince || 0) - (b.lowSince || 0)); }
// D9: the To buy list as Meal Rotation reads it (its Shopping List, under Restock). since tells one time of running low
// from the next, so a supply marked low again comes back unticked there. bought = ticked (S62), at = the last tap here.
function restockHandoff(data, today = localDateString()) {
  return { app: 'task-planner', version: 1, items: toBuyList(data, today).map(s => ({ id: s.id, name: s.name, since: (s.low ? s.lowSince : s.bought.since) || 0, ...(s.low ? {} : { bought: true }), ...(s.tickAt ? { at: s.tickAt } : {}) })) };
}

/* ---------- D11 reminders: plain functions ---------- */
const ASK_DEFAULTS = { days: 7, times: 30 };
// All of a supply's links, and writing them back (like taskLinks in js/tasks.js).
function supplyAsks(supply) { return [supply.ask, ...(Array.isArray(supply.moreAsks) ? supply.moreAsks : [])].filter(a => a?.taskId); }
function setSupplyAsks(supply, asks) { delete supply.ask; delete supply.moreAsks; if (asks.length) supply.ask = asks[0]; if (asks.length > 1) supply.moreAsks = asks.slice(1); return supply; }
// The links whose task still exists and repeats, with that task (others are ignored, not removed: Undo may bring the task back).
function supplyLinks(data, supply) { return supplyAsks(supply).map(ask => ({ ask, task: data.tasks.find(t => t.id === ask.taskId) })).filter(x => x.task && isRepeating(x.task)); }
// 'before' needs a turn to look ahead to; an every-day task has one each day, so it can only count.
function askMode(ask, task) { return isEveryDayTask(task) ? 'after' : ask.mode; }
// How often the task was done since the count started: days it was done (a task with steps: as often as its least done step).
function supplyUses(data, ask, task) {
  const log = data.doneLog.filter(l => l.taskId === task.id && l.changedAt > (ask.since || 0));
  const days = list => new Set(list.map(l => l.date)).size;
  return task.parts.length ? Math.min(...task.parts.map(p => days(log.filter(l => !l.partId || l.partId === p.id)))) : days(log);
}
// The date of the task's next turn: where this week's plan has it, or next week's preview (a Roughly task can be planned
// some weeks before its rhythm is up), else by its schedule. Null when it has none (paused, out of season). Never a day the
// app wouldn't put it on (S144): a Roughly task missed on a past day, or kept off by a trip, isn't due today, and one in
// neither this week's plan nor next week's comes after those.
function nextTurn(data, task, today, preview = data.week ? previewNextWeek(data, today) : null) {
  if (task.paused) return null;
  const last = taskLastDone(task), planned = (data.week?.entries || []).filter(e => e.taskId === task.id && !e.done && !e.skipped && (addDays(data.week.weekStart, e.day) >= today || carriesOver(data, e))).map(e => addDays(data.week.weekStart, e.day)).sort()[0];
  if (planned) return planned < today ? today : planned;
  const ahead = (preview?.entries || []).filter(e => e.taskId === task.id).map(e => addDays(preview.weekStart, e.day)).sort()[0];
  if (ahead) return ahead;
  // S338: one that counts another task: the day it is up at the pace so far, or now when it is up already.
  if (afterOf(task)) return addDays(today, Math.max(0, Math.round(rhythmDays(task) * (1 - afterCount(data, task) / task.after.times))));
  let date = null;
  if (task.kind === 'pinned') { for (let i = 0; i < 7 && !date; i++) { const d = addDays(today, i); if (pinnedDays(task).includes(weekdayOf(d)) && !(last && last >= d) && !keptOff(data, task, d)) date = d; } }
  else if (task.kind === 'interval') date = intervalDates(task, today, addDays(today, Math.ceil(task.every * RHYTHM_DAYS[task.unit]) * 2 + 31)).find(d => !(last && daysBetween(last, d) < shortestGap(task, d) / 2) && !keptOff(data, task, d)) || null;
  if (FIXED_KINDS.includes(task.kind)) { const t = makeUps(data, task, today, date || addDays(today, 60)).find(t => !(last && last >= t.date)); if (t) return t.on; }   // S214
  else { date = last ? addDays(last, Math.round(rhythmDays(task))) : today; if (date < today) date = today;
    const open = data.week ? addDays(data.week.weekStart, 14) : today; if (date < open) date = open;
    for (let i = 0; i < 60 && (keptOff(data, task, date) || !allowedOn(task, weekdayOf(date))); i++) date = addDays(date, 1); }
  return date && taskActiveIn(task, [parseDate(date).getMonth() + 1]) ? date : null;
}
/* Each link of a supply as it stands today: now = time to ask. One question covers all its tasks (S312), so a task whose own
   question would come within SOON_DAYS is in it too (soon) and one answer settles both. A pack bought since the task was last
   done is enough for it, unless another linked task has used it since and it is over FRESH_DAYS old. preview: () => next week's. */
const SOON_DAYS = 7, FRESH_DAYS = 30;
function supplyDue(data, supply, today, preview) {
  const links = supplyLinks(data, supply);
  return links.map(({ ask, task }) => {
    if (askMode(ask, task) === 'after') { const uses = supplyUses(data, ask, task); return { ask, task, uses, now: uses >= (ask.askAt || ask.times) }; }
    const last = taskLastDone(task), bought = supply.boughtOn;
    const used = bought && daysBetween(bought, today) > FRESH_DAYS && links.some(x => x.task !== task && taskLastDone(x.task) > bought);
    if (ask.answered === (last || 'never') || (bought && (!last || bought >= last) && !used)) return { ask, task, now: false };
    const turn = nextTurn(data, task, today, preview()), n = turn ? daysBetween(today, turn) : Infinity;
    return { ask, task, turn, now: n <= ask.days, soon: n <= ask.days + SOON_DAYS };
  });
}
// Next week's preview, worked out once and only if a supply needs it.
function lazyPreview(data, today) { let p; return () => p === undefined ? (p = data.week ? previewNextWeek(data, today) : null) : p; }
// The supplies Today asks about, with why (a line per task). Not one already on To buy, already answered, or just bought.
function supplyQuestions(data, today) {
  const out = [], preview = lazyPreview(data, today);
  for (const supply of data.supplies) {
    if (supply.low) continue;
    const due = supplyDue(data, supply, today, preview); if (!due.some(x => x.now)) continue;
    const why = due.filter(x => x.now || x.soon).sort((a, b) => (a.turn || today).localeCompare(b.turn || today)).map(({ task, uses, turn }) => {
      if (!turn) return `${task.name}: done ${uses} ${uses === 1 ? 'time' : 'times'}${supply.boughtOn ? ' since you last bought it' : ''}`;
      const n = daysBetween(today, turn);
      return `${task.name} is due ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : friendlyDate(turn, parseDate(today))}`;
    });
    out.push({ supply, why: why.join('\n') });
  }
  return out;
}
// 'Asks 7 days before Change the furnace filter' / 'Asks after Run the dishwasher is done 30 times'
function askText(ask, task) {
  return askMode(ask, task) === 'after' ? `Asks after ${task.name} is done ${ask.times} ${ask.times === 1 ? 'time' : 'times'}` : `Asks ${ask.days} ${ask.days === 1 ? 'day' : 'days'} before ${task.name}`;
}
// The small line on Restock: one task with its timing, several by name.
function supplyAskText(data, supply) {
  const links = supplyLinks(data, supply); if (links.length < 2) return links.length ? askText(links[0].ask, links[0].task) : '';
  const names = links.map(x => x.task.name), more = names.length - 3;
  return `Linked to ${more > 0 ? `${names.slice(0, 3).join(', ')} and ${more} more` : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`}`;
}
/* Inside commitChange: the question was answered (either way). What it named waits for its next turn; every count goes on for at
   least a quarter as many more times, so two counts close together don't ask one after the other. Returns what to say. */
function answerAsk(data, supply, today = localDateString()) {
  const due = supplyDue(data, supply, today, lazyPreview(data, today)); let more = 0;
  for (const { ask, task, uses, now, soon } of due) {
    if (uses === undefined) { if (now || soon) ask.answered = taskLastDone(task) || 'never'; continue; }
    const n = Math.max(1, Math.round(ask.times / 4)); if (now) more = n;
    ask.askAt = Math.max(ask.times, ask.askAt || 0, uses + n);
  }
  return due.length > 1 ? 'Asks again later' : more ? `Asks again after ${more} more ${more === 1 ? 'time' : 'times'}` : 'Asks again before the next time';
}
// Inside commitChange: ticked bought (now, or when it was ticked in Meal Rotation). A new pack starts a new count.
function markBought(supply, at = Date.now()) {
  supply.bought = { since: supply.lowSince || 0, at, boughtOn: supply.boughtOn || null, askSince: supply.ask?.since ?? null, askAt: supply.ask?.askAt ?? null, askTask: supply.ask?.taskId ?? null, ...(supply.moreAsks?.length ? { asks: supply.moreAsks.map(({ taskId, since, askAt }) => ({ taskId, since, askAt })) } : {}) };
  Object.assign(supply, { low: false, lowSince: null, boughtOn: localDateString(new Date(at)), tickAt: at });
  for (const ask of supplyAsks(supply)) Object.assign(ask, { since: at, askAt: null });
  return touch(supply);
}
// Inside commitChange: unticked again, here or in Meal Rotation. Everything is as before the tick, its count too.
function markNotBought(supply, at = Date.now()) {
  const was = supply.bought; if (!was) return supply;
  delete supply.bought; Object.assign(supply, { low: true, lowSince: was.since, tickAt: at });
  if (was.boughtOn) supply.boughtOn = was.boughtOn; else delete supply.boughtOn;
  const counts = [{ taskId: was.askTask, since: was.askSince, askAt: was.askAt }, ...(was.asks || [])];
  for (const ask of supplyAsks(supply)) { const c = counts.find(x => x.taskId === ask.taskId); if (c?.since != null) Object.assign(ask, { since: c.since, askAt: c.askAt }); }
  return touch(supply);
}
// Inside commitChange: running low from now on; earlier ticks no longer count.
function markLow(supply) { delete supply.bought; delete supply.tickAt; return touch(Object.assign(supply, { low: true, lowSince: Date.now() })); }
/* S62 (her pick 2026-12-23): ticked on Meal Rotation's Shopping List = bought here; unticked there = back on To buy. Only for
   the same time of running low (since) and only when it is newer than the last tap here. Saved quietly: the tap was made in
   Meal Rotation, and unticking is its undo. */
function applyRestockTicks(data, ticks) {
  let n = 0;
  for (const t of ticks) {
    const s = data.supplies.find(x => x.id === t.id), at = Date.parse(t.at); if (!s || at <= (s.tickAt || 0)) continue;
    if (t.done && s.low && (s.lowSince || 0) === t.since) { markBought(s, at); n++; }
    else if (!t.done && !s.low && s.bought?.since === t.since) { markNotBought(s, at); n++; }
  }
  return n;
}
function takeMealRestockTicks() {
  const ticks = readRestockTicks(); if (!ticks.length || !applyRestockTicks(clone(appData), ticks)) return false;
  if (!saveQuietly(d => { applyRestockTicks(d, ticks); })) return false;
  if (['restock', 'today'].includes(currentView)) renderView();
  return true;
}
// The done log keeps its last 1000 lines, plus what a supply still counts (a long count must not lose its start).
function trimDoneLog(data) {
  const from = new Map();
  for (const ask of data.supplies.flatMap(supplyAsks)) from.set(ask.taskId, Math.min(from.get(ask.taskId) ?? Infinity, ask.since || 0));
  // What a task that counts another one still needs (S338): from when it was last done or set, and its own done mark of that day.
  for (const t of data.tasks) if (afterOf(t)) {
    const last = taskPieces(t).map(p => p.lastDone).sort((a, b) => (a || '') < (b || '') ? -1 : 1)[0], since = t.after.since || 0;
    const start = (last && last >= localDateString(new Date(since)) ? parseDate(last).getTime() : since) - 1;
    for (const id of [t.after.taskId, t.id]) from.set(id, Math.min(from.get(id) ?? Infinity, start));
  }
  const cut = data.doneLog.length - 1000;
  data.doneLog = cut > 0 ? data.doneLog.filter((l, i) => i >= cut || (from.has(l.taskId) && l.changedAt > from.get(l.taskId))) : data.doneLog;
}

/* The question on Today (her pick 2026-12-23: ask first, the app is only guessing). Also in the Today app. */
function restockAskHtml(today) {
  const list = supplyQuestions(appData, today); if (!list.length) return '';
  return `<div class="days-group days-restock"><p class="days-group-label">Restock</p>${list.map(({ supply, why }) => `<div class="restock-ask" data-supply-id="${supply.id}">
    <p class="restock-ask-name">${escapeHtml(supply.name)}: running low?</p><p class="restock-ask-why">${escapeHtml(why).replaceAll('\n', '<br>')}</p>
    <div class="restock-ask-actions"><button type="button" class="week-nudge" data-action="restock-yes" aria-label="Add ${escapeHtml(supply.name)} to the To buy list">Add to list</button><button type="button" class="week-nudge" data-action="restock-no" aria-label="Still have some ${escapeHtml(supply.name)}">Still have some</button></div></div>`).join('')}</div>`;
}
function handleRestockAsk(button) {
  const yes = button.dataset.action === 'restock-yes'; if (!yes && button.dataset.action !== 'restock-no') return false;
  const supply = findSupply(button.closest('[data-supply-id]')?.dataset.supplyId); if (!supply) return true;
  let again = '';
  if (commitChange(yes ? 'Running low' : 'Still have some', d => { const s = d.supplies.find(x => x.id === supply.id); again = answerAsk(d, s); if (yes) markLow(s); else touch(s); }))
    if (!yes || !document.getElementById('undo')) showUndoToast(yes ? `${supply.name} is on To buy` : again);   // the Today app has no Undo arrow, so its message stays (S211)
  return true;
}

function suppliesByName(data) { return [...data.supplies].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })); }
function findSupply(id) { return appData.supplies.find(s => s.id === id); }

function renderRestock(main) {
  const head = `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">Restock List</h2>
    <button type="button" class="iconbtn" data-action="add-supply" title="Add supply" aria-label="Add supply">${icon('plus')}</button></div>`;
  if (!appData.supplies.length) {
    main.innerHTML = head + `<section class="welcome-card restock-welcome"><p class="welcome-copy">Keep a list of the cleaning products and household stock you buy. When something is nearly out, switch it on and it goes on your To buy list.</p>
      <div class="welcome-actions"><button type="button" class="welcome-primary" data-action="starter-supplies">Add common supplies</button>
      <button type="button" class="welcome-secondary" data-action="add-supply">Add my own</button></div></section>`;
    return;
  }
  const low = toBuyList(appData, todayString());
  const toBuy = low.length ? low.map(s => `<div class="restock-item${s.low ? '' : ' done'}" data-supply-id="${s.id}"><label class="restock-hit"><input type="checkbox" class="done-check" data-bought="${s.id}" aria-label="Bought: ${escapeHtml(s.name)}"${s.low ? '' : ' checked'}><span class="restock-name">${escapeHtml(s.name)}</span></label></div>`).join('')
    : '<p class="restock-empty">Nothing to buy right now.</p>';
  const all = suppliesByName(appData).map(s => `<div class="supply-item" data-supply-id="${s.id}">
      <input type="checkbox" class="preference-switch" role="switch" data-low="${s.id}" aria-label="On To buy: ${escapeHtml(s.name)}"${low.includes(s) ? ' checked' : ''}>
      <button type="button" class="supply-name" data-action="edit-supply" aria-label="Edit ${escapeHtml(s.name)}">${escapeHtml(s.name)}${supplyLinks(appData, s).length ? `<span class="supply-ask">${escapeHtml(supplyAskText(appData, s))}</span>` : ''}</button></div>`).join('');
  // Tick all: one tap marks the whole list bought (her S1 phone test, 2026-12-18; icon from Meal Rotation's select all).
  // "Reset all" is a button beside the To buy heading, like Busy week / Light week (her v21 look, 2026-12-18).
  const allBought = low.length ? '<button type="button" class="week-nudge restock-all" data-action="all-bought">Reset all</button>' : '';
  // The second sentence only when Meal Rotation is in use on this phone (it writes its own hand-off).
  const tip = `<p class="field-hint" data-restock-tip>Tap a supply to link the tasks that use it, and Today asks before it runs out.${readMealHandoff() ? ' What’s on To buy also shows on Smorgas Board’s Shopping List; ticking it in either app ticks it in both.' : ''}</p>`;
  main._tips = null;
  main.innerHTML = head + tip + `<div class="restock-head"><p class="days-group-label restock-label">To buy</p>${allBought}</div><div class="restock-list">${toBuy}</div>
    <p class="days-group-label restock-label">All supplies</p><div class="supply-list">${all}</div>`;
  dismissibleTip(main, main.querySelector('[data-restock-tip]'), 'restock-tips');
  main.querySelector('.tip-restore')?.remove();   // as on the packing pages: a page has no corner for the (i) button
}

function setLow(id, low, label = low ? 'Running low' : 'Off the list') {
  if (!findSupply(id)) return false;
  return commitChange(label, d => {
    const s = d.supplies.find(x => x.id === id);
    if (low) { markLow(s); return; }
    touch(Object.assign(s, { low, lowSince: null })); delete s.tickAt; delete s.bought;
    // Switched off without buying while Today would ask: that is her answer (she still has some), so it does not ask at once.
    if (!low && supplyQuestions(d, localDateString()).some(x => x.supply.id === id)) answerAsk(d, s);
  });
}

// Name and the tasks that use it (D11, her pick 2026-12-23: only here, not in Edit task), as many as she likes (S312): one line
// each, a tap opens it, + adds one, like the prep tasks of a trip (UI rule 45).
function openSupplyDialog(supply = null) {
  const links = supply ? supplyLinks(appData, supply) : [];
  let asks = links.map(x => x.ask);
  const line = (ask, i) => { const task = findTask(ask.taskId), after = askMode(ask, task) === 'after', n = after ? ask.times : ask.days;
    return `<button type="button" class="prep-line prep-line-two" data-ask-index="${i}"><span class="prep-line-name">${escapeHtml(task.name)}</span><span class="prep-line-sep"> · </span><span class="prep-line-sub">Asks ${after ? `after it’s done ${n} ${n === 1 ? 'time' : 'times'}` : `${n} ${n === 1 ? 'day' : 'days'} before`}</span></button>`; };
  const dialog = openFormDialog({
    title: supply ? 'Edit supply' : 'New supply', deleteLabel: 'Delete supply',
    build: body => {
      body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Supply name" placeholder="Supply name" value="${escapeHtml(supply?.name || '')}">
        <div class="field">${sectionHead('Tasks that use it', { action: 'add-ask', label: 'Add a task that uses it' })}<div class="prep-lines" data-ask-lines></div></div>`;
      const draw = () => { body.querySelector('[data-ask-lines]').innerHTML = asks.map(line).join('') || '<p class="cal-none">None yet. Link one, and Today asks before this runs out.</p>'; };
      body.addEventListener('click', event => {
        const row = event.target.closest('[data-ask-index]'), i = row ? Number(row.dataset.askIndex) : asks.length;
        if (!row && !event.target.closest('[data-action=add-ask]')) return;
        dialog.showError('');
        if (!row && !askTasks(asks).length) { dialog.showError(asks.length ? 'All your repeating tasks are linked already.' : 'Add a repeating task in Tasks first.'); return; }
        openAskDialog({ supply, ask: asks[i] || null, others: asks.filter((a, k) => k !== i), onDone: ask => { asks = asks.toSpliced(i, 1, ...(ask ? [ask] : [])); draw(); } });
      });
      draw();
    },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      if (!name) throw Error('Give the supply a name.');
      const clash = appData.supplies.find(s => s.id !== supply?.id && s.name.toLowerCase() === name.toLowerCase());
      if (clash) throw Error(`${clash.name} is already on your supplies.`);
      const was = links.map(x => x.ask);
      if (supply && name === supply.name && asks.length === was.length && asks.every((a, i) => a === was[i])) return true;
      // A link not shown because its task is a one-time task for now stays; one to a deleted task goes.
      const hidden = supply ? supplyAsks(supply).filter(a => !was.includes(a) && findTask(a.taskId) && !asks.some(x => x.taskId === a.taskId)) : [];
      const apply = s => { s.name = name; return touch(setSupplyAsks(s, clone([...asks, ...hidden]))); };
      return commitChange(supply ? 'Edit supply' : 'Add supply', d => { if (supply) apply(d.supplies.find(s => s.id === supply.id)); else d.supplies.push(apply(makeSupply(name))); });
    },
    onDelete: supply ? () => {
      if (commitChange('Delete supply', d => { d.supplies = d.supplies.filter(s => s.id !== supply.id); })) showUndoToast(`${supply.name} deleted`);
    } : null
  });
}
// The tasks a supply can still be linked to: repeating, not paused (but for keep, the one it has), not linked to it already.
function askTasks(others, keep = null) {
  return appData.tasks.filter(t => isRepeating(t) && (!t.paused || t.id === keep) && !others.some(a => a.taskId === t.id)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}
// One of those tasks and when Today asks for it. Nothing is saved here: onDone gets the link, or null when it is removed.
function openAskDialog({ supply, ask: old, others, onDone }) {
  const linked = old && findTask(old.taskId);
  const draft = { taskId: linked?.id || '', mode: linked ? askMode(old, linked) : 'before', days: old?.days ?? ASK_DEFAULTS.days, times: old?.times ?? ASK_DEFAULTS.times };
  const dialog = openFormDialog({
    title: 'Task that uses it', saveLabel: 'Use this', deleteLabel: 'Remove task',
    build: body => {
      body.innerHTML = `${pickerButton('ask-task', draft.taskId, linked?.name || 'Pick a task', 'Task that uses it')}
        <div class="field" data-ask-when><span class="field-label">Ask if it’s running low</span>
          <div class="radio-picks two-up" role="group" aria-label="When to ask">${[['before', 'Before it’s due'], ['after', 'After it’s done']].map(([k, text]) => `<button type="button" class="radio-pick" data-ask-mode="${k}">${text}</button>`).join('')}</div>
          <div class="field-row"><input type="number" class="field-input field-number" data-field="ask-number" inputmode="numeric" min="1" aria-label="Number"><span class="field-word" data-ask-word></span></div>
          <p class="sched-summary" data-ask-summary role="status"></p></div>`;
      const q = s => body.querySelector(s), number = q('[data-field=ask-number]'), picker = q('[data-field=ask-task]');
      const summary = () => {
        const task = findTask(draft.taskId); if (!task) return;
        const n = draft[draft.mode === 'after' ? 'times' : 'days'];
        q('[data-ask-word]').textContent = draft.mode === 'after' ? (n === 1 ? 'time' : 'times') : n === 1 ? 'day before' : 'days before';
        // Counting so far, only while the saved link is the one shown.
        const same = supply && supplyAsks(supply).includes(old) && linked.id === task.id && askMode(old, linked) === 'after' && draft.mode === 'after', uses = same ? supplyUses(appData, old, task) : 0;
        const turn = draft.mode === 'before' && nextTurn(appData, task, todayString());
        q('[data-ask-summary]').textContent = !(n >= 1) ? '' : `${askText(draft, task)}.${same ? ` Done ${uses} so far.` : turn ? ` Next: ${friendlyDate(turn)}.` : ''}`;
      };
      const refresh = () => {
        const task = findTask(draft.taskId), daily = !!task && isEveryDayTask(task);
        if (daily) draft.mode = 'after';
        q('[data-ask-when]').hidden = !task; picker.classList.toggle('picker-empty', !task);
        body.querySelectorAll('[data-ask-mode]').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.askMode === draft.mode)); b.disabled = daily && b.dataset.askMode === 'before'; });
        number.value = draft[draft.mode === 'after' ? 'times' : 'days'] || ''; summary();
      };
      number.addEventListener('input', () => { draft[draft.mode === 'after' ? 'times' : 'days'] = Number(number.value); summary(); });
      body.addEventListener('click', event => {
        const mode = event.target.closest('[data-ask-mode]');
        if (mode) { draft.mode = mode.dataset.askMode; refresh(); return; }
        if (!event.target.closest('[data-field=ask-task]')) return;
        openChoiceDialog({ title: 'Task that uses it', choices: askTasks(others, draft.taskId).map(t => ({ value: t.id, label: t.name })), value: draft.taskId, search: true, onPick: value => {
          const text = findTask(value).name;
          // A task done every week or more suits counting; a rarer one, a reminder before it's due.
          if (value !== draft.taskId && !linked) draft.mode = rhythmDays(findTask(value)) <= 7 ? 'after' : 'before';
          draft.taskId = value; picker.dataset.value = value; picker.querySelector('.field-picker-text').textContent = text; picker.setAttribute('aria-label', `Task that uses it: ${text}`); dialog.showError(''); refresh();
        } });
      });
      refresh();
    },
    onSave: () => {
      if (!draft.taskId) throw Error('Pick the task that uses it.');
      const after = draft.mode === 'after', n = after ? draft.times : draft.days;
      if (!(Number.isInteger(n) && n >= 1 && n <= (after ? 500 : 60))) throw Error(after ? 'Times go from 1 to 500.' : 'Days go from 1 to 60.');
      // The other mode's number is kept only if it is usable.
      const days = draft.days >= 1 && draft.days <= 60 && Number.isInteger(draft.days) ? draft.days : ASK_DEFAULTS.days, times = draft.times >= 1 && draft.times <= 500 && Number.isInteger(draft.times) ? draft.times : ASK_DEFAULTS.times;
      const keep = old && old.taskId === draft.taskId && askMode(old, linked) === draft.mode;   // same link: the count goes on
      if (keep && old.days === days && old.times === times) return true;
      onDone({ taskId: draft.taskId, mode: draft.mode, days, times,
        since: keep ? old.since : Date.now(), askAt: keep && old.times === times ? old.askAt : null, answered: keep && old.days === days ? old.answered : null });
    },
    onDelete: old ? () => { onDone(null); } : null
  });
}

function handleRestockClick(event) {
  const button = event.target.closest('[data-action]'); if (!button) return false;
  const id = button.closest('[data-supply-id]')?.dataset.supplyId;
  switch (button.dataset.action) {
    case 'add-supply': openSupplyDialog(); break;
    case 'starter-supplies': commitChange('Add common supplies', d => { STARTER_SUPPLIES.forEach(n => d.supplies.push(makeSupply(n))); }); break;
    case 'edit-supply': openSupplyDialog(findSupply(id)); break;
    case 'all-bought': {
      // Buys what is left and clears the list, the ticked ones too.
      const listed = toBuyList(appData, todayString()).map(s => s.id); if (!listed.length) break;
      commitChange('All bought', d => { for (const s of d.supplies) if (listed.includes(s.id)) { if (s.low) markBought(s); delete s.bought; touch(s); } });
      break;
    }
    default: return false;
  }
  return true;
}
function handleRestockChange(event) {
  const sw = event.target.closest('[data-low]');
  if (sw) { setLow(sw.dataset.low, sw.checked); return true; }
  const box = event.target.closest('[data-bought]'); if (!box) return false;
  // The row stays, ticked, so a second tap is the way back (no toast, like Today).
  const id = box.dataset.bought;
  if (findSupply(id)) commitChange(box.checked ? 'Bought' : 'Not bought', d => { const s = d.supplies.find(x => x.id === id); box.checked ? markBought(s) : markNotBought(s); });
  return true;
}
