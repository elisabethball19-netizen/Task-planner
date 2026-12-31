/* Restock (S1): household supplies and the list of what is running low.
   Supply shape (data.supplies): { id, name, low (true = on the Restock list), lowSince (time it was marked), changedAt,
     boughtOn (date it was last ticked bought, missing = never),
     bought (S62, after a tick here or in Meal Rotation: what it was before, { since, at, boughtOn, askSince, askAt, askTask }, so
       unticking puts it back; until the new week it stays under To buy, ticked; gone when marked low again or by Reset all),
     tickAt (time of the last tick or untick; the latest tap in either app wins),
     ask (D11, her picks 2026-12-23: link it to the task that uses it, and Today asks if it is running low; missing = never):
       { taskId, mode: 'before' (days before the task's next turn) | 'after' (once the task was done `times` times), days, times,
         since (time the count started: when linked or last bought), askAt (count to ask again at, after 'Still have some'),
         answered (the turn already answered: the task's last-done date then, or 'never') } }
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
// The task a supply is linked to, if it still exists and repeats (otherwise the link is ignored, not removed: Undo may bring it back).
function supplyTask(data, supply) { const t = supply.ask && data.tasks.find(x => x.id === supply.ask.taskId); return t && isRepeating(t) ? t : null; }
// 'before' needs a turn to look ahead to; an every-day task has one each day, so it can only count.
function askMode(ask, task) { return isEveryDayTask(task) ? 'after' : ask.mode; }
// How often the task was done since the count started: days it was done (a task with steps: as often as its least done step).
function supplyUses(data, supply, task) {
  const log = data.doneLog.filter(l => l.taskId === task.id && l.changedAt > (supply.ask.since || 0));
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
  let date = null;
  if (task.kind === 'pinned') { for (let i = 0; i < 7 && !date; i++) { const d = addDays(today, i); if (pinnedDays(task).includes(weekdayOf(d)) && !(last && last >= d) && !keptOff(data, task, d)) date = d; } }
  else if (task.kind === 'interval') date = intervalDates(task, today, addDays(today, Math.ceil(task.every * RHYTHM_DAYS[task.unit]) * 2 + 31)).find(d => !(last && daysBetween(last, d) < shortestGap(task, d) / 2) && !keptOff(data, task, d)) || null;
  if (FIXED_KINDS.includes(task.kind)) { const t = makeUps(data, task, today, date || addDays(today, 60)).find(t => !(last && last >= t.date)); if (t) return t.on; }   // S214
  else { date = last ? addDays(last, Math.round(rhythmDays(task))) : today; if (date < today) date = today;
    const open = data.week ? addDays(data.week.weekStart, 14) : today; if (date < open) date = open;
    for (let i = 0; i < 60 && (keptOff(data, task, date) || !allowedOn(task, weekdayOf(date))); i++) date = addDays(date, 1); }
  return date && taskActiveIn(task, [parseDate(date).getMonth() + 1]) ? date : null;
}
// The supplies Today asks about, with why. Not one already on To buy, already answered, or bought since the task was last done.
function supplyQuestions(data, today) {
  const out = []; let preview;   // next week's preview, worked out once and only if a supply needs it
  for (const supply of data.supplies) {
    const task = !supply.low && supplyTask(data, supply); if (!task) continue;
    const ask = supply.ask;
    if (askMode(ask, task) === 'after') {
      const uses = supplyUses(data, supply, task);
      if (uses >= (ask.askAt || ask.times)) out.push({ supply, why: `${task.name}: done ${uses} ${uses === 1 ? 'time' : 'times'}${supply.boughtOn ? ' since you last bought it' : ''}` });
      continue;
    }
    if (preview === undefined) preview = data.week ? previewNextWeek(data, today) : null;
    const last = taskLastDone(task), turn = nextTurn(data, task, today, preview);
    if (!turn || daysBetween(today, turn) > ask.days || ask.answered === (last || 'never') || (supply.boughtOn && (!last || supply.boughtOn >= last))) continue;
    const n = daysBetween(today, turn);
    out.push({ supply, why: `${task.name} is due ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : friendlyDate(turn, parseDate(today))}` });
  }
  return out;
}
// 'Asks 7 days before Change the furnace filter' / 'Asks after Run the dishwasher is done 30 times'
function askText(ask, task) {
  return askMode(ask, task) === 'after' ? `Asks after ${task.name} is done ${ask.times} ${ask.times === 1 ? 'time' : 'times'}` : `Asks ${ask.days} ${ask.days === 1 ? 'day' : 'days'} before ${task.name}`;
}
// Inside commitChange: the question was answered (either way), so it waits for the next turn, or a quarter as many more times.
function answerAsk(data, supply) {
  const task = supplyTask(data, supply); if (!task) return 0;
  if (askMode(supply.ask, task) === 'before') { supply.ask.answered = taskLastDone(task) || 'never'; return 0; }
  const more = Math.max(1, Math.round(supply.ask.times / 4)); supply.ask.askAt = Math.max(supply.ask.times, supplyUses(data, supply, task) + more); return more;
}
// Inside commitChange: ticked bought (now, or when it was ticked in Meal Rotation). A new pack starts a new count.
function markBought(supply, at = Date.now()) {
  supply.bought = { since: supply.lowSince || 0, at, boughtOn: supply.boughtOn || null, askSince: supply.ask?.since ?? null, askAt: supply.ask?.askAt ?? null, askTask: supply.ask?.taskId ?? null };
  Object.assign(supply, { low: false, lowSince: null, boughtOn: localDateString(new Date(at)), tickAt: at });
  if (supply.ask) Object.assign(supply.ask, { since: at, askAt: null });
  return touch(supply);
}
// Inside commitChange: unticked again, here or in Meal Rotation. Everything is as before the tick, its count too.
function markNotBought(supply, at = Date.now()) {
  const was = supply.bought; if (!was) return supply;
  delete supply.bought; Object.assign(supply, { low: true, lowSince: was.since, tickAt: at });
  if (was.boughtOn) supply.boughtOn = was.boughtOn; else delete supply.boughtOn;
  if (supply.ask && supply.ask.taskId === was.askTask && was.askSince != null) Object.assign(supply.ask, { since: was.askSince, askAt: was.askAt });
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
  for (const s of data.supplies) if (s.ask) from.set(s.ask.taskId, Math.min(from.get(s.ask.taskId) ?? Infinity, s.ask.since || 0));
  const cut = data.doneLog.length - 1000;
  data.doneLog = cut > 0 ? data.doneLog.filter((l, i) => i >= cut || (from.has(l.taskId) && l.changedAt > from.get(l.taskId))) : data.doneLog;
}

/* The question on Today (her pick 2026-12-23: ask first, the app is only guessing). Also in the Today app. */
function restockAskHtml(today) {
  const list = supplyQuestions(appData, today); if (!list.length) return '';
  return `<div class="days-group days-restock"><p class="days-group-label">Restock</p>${list.map(({ supply, why }) => `<div class="restock-ask" data-supply-id="${supply.id}">
    <p class="restock-ask-name">${escapeHtml(supply.name)}: running low?</p><p class="restock-ask-why">${escapeHtml(why)}</p>
    <div class="restock-ask-actions"><button type="button" class="week-nudge" data-action="restock-yes" aria-label="Add ${escapeHtml(supply.name)} to the To buy list">Add to list</button><button type="button" class="week-nudge" data-action="restock-no" aria-label="Still have some ${escapeHtml(supply.name)}">Still have some</button></div></div>`).join('')}</div>`;
}
function handleRestockAsk(button) {
  const yes = button.dataset.action === 'restock-yes'; if (!yes && button.dataset.action !== 'restock-no') return false;
  const supply = findSupply(button.closest('[data-supply-id]')?.dataset.supplyId); if (!supply) return true;
  let more = 0;
  if (commitChange(yes ? 'Running low' : 'Still have some', d => { const s = d.supplies.find(x => x.id === supply.id); more = answerAsk(d, s); if (yes) markLow(s); else touch(s); }))
    if (!yes || !document.getElementById('undo')) showUndoToast(yes ? `${supply.name} is on To buy` : more ? `Asks again after ${more} more ${more === 1 ? 'time' : 'times'}` : 'Asks again before the next time');   // the Today app has no Undo arrow, so its message stays (S211)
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
      <button type="button" class="supply-name" data-action="edit-supply" aria-label="Edit ${escapeHtml(s.name)}">${escapeHtml(s.name)}${supplyTask(appData, s) ? `<span class="supply-ask">${escapeHtml(askText(s.ask, supplyTask(appData, s)))}</span>` : ''}</button></div>`).join('');
  // Tick all: one tap marks the whole list bought (her S1 phone test, 2026-12-18; icon from Meal Rotation's select all).
  // "Reset all" is a button beside the To buy heading, like Busy week / Light week (her v21 look, 2026-12-18).
  const allBought = low.length ? '<button type="button" class="week-nudge restock-all" data-action="all-bought">Reset all</button>' : '';
  // The second sentence only when Meal Rotation is in use on this phone (it writes its own hand-off).
  const tip = `<p class="field-hint" data-restock-tip>Tap a supply to link the task that uses it, and Today asks before it runs out.${readMealHandoff() ? ' What’s on To buy also shows on Smorgas Board’s Shopping List; ticking it in either app ticks it in both.' : ''}</p>`;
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

// Name, the task that uses it, and when Today asks (D11, her pick 2026-12-23: only here, not in Edit task).
function openSupplyDialog(supply = null) {
  const linked = supply && supplyTask(appData, supply);
  const draft = { taskId: linked?.id || '', mode: linked ? askMode(supply.ask, linked) : 'before', days: supply?.ask?.days ?? ASK_DEFAULTS.days, times: supply?.ask?.times ?? ASK_DEFAULTS.times };
  const dialog = openFormDialog({
    title: supply ? 'Edit supply' : 'New supply', deleteLabel: 'Delete supply',
    build: body => {
      body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Supply name" placeholder="Supply name" value="${escapeHtml(supply?.name || '')}">
        <div class="field"><span class="field-label">Task that uses it</span>${pickerButton('ask-task', draft.taskId, linked?.name || 'No task', 'Task that uses it')}</div>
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
        const same = linked?.id === task.id && askMode(supply.ask, linked) === 'after' && draft.mode === 'after', uses = same ? supplyUses(appData, supply, task) : 0;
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
        const tasks = appData.tasks.filter(t => isRepeating(t) && (!t.paused || t.id === draft.taskId)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
        if (!tasks.length) { dialog.showError('Add a repeating task in Tasks first.'); return; }
        openChoiceDialog({ title: 'Task that uses it', choices: [{ value: '', label: 'No task' }, ...tasks.map(t => ({ value: t.id, label: t.name }))], value: draft.taskId, search: true, onPick: value => {
          const text = value ? findTask(value).name : 'No task';
          // A task done every week or more suits counting; a rarer one, a reminder before it's due.
          if (value && value !== draft.taskId && !linked) draft.mode = rhythmDays(findTask(value)) <= 7 ? 'after' : 'before';
          draft.taskId = value; picker.dataset.value = value; picker.querySelector('.field-picker-text').textContent = text; picker.setAttribute('aria-label', `Task that uses it: ${text}`); refresh();
        } });
      });
      refresh();
    },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      if (!name) throw Error('Give the supply a name.');
      const clash = appData.supplies.find(s => s.id !== supply?.id && s.name.toLowerCase() === name.toLowerCase());
      if (clash) throw Error(`${clash.name} is already on your supplies.`);
      const old = linked && supply.ask, after = draft.mode === 'after', n = after ? draft.times : draft.days;
      if (draft.taskId && !(Number.isInteger(n) && n >= 1 && n <= (after ? 500 : 60))) throw Error(after ? 'Times go from 1 to 500.' : 'Days go from 1 to 60.');
      // The other mode's number is kept only if it is usable.
      const days = draft.days >= 1 && draft.days <= 60 && Number.isInteger(draft.days) ? draft.days : ASK_DEFAULTS.days, times = draft.times >= 1 && draft.times <= 500 && Number.isInteger(draft.times) ? draft.times : ASK_DEFAULTS.times;
      const keep = old && old.taskId === draft.taskId && askMode(old, linked) === draft.mode;   // same link: the count goes on
      const ask = !draft.taskId ? null : { taskId: draft.taskId, mode: draft.mode, days, times,
        since: keep ? old.since : Date.now(), askAt: keep && old.times === times ? old.askAt : null, answered: keep && old.days === days ? old.answered : null };
      const same = supply && name === supply.name && (ask ? keep && old.days === days && old.times === times : !linked);
      if (same) return true;
      const apply = s => { s.name = name; if (ask) s.ask = ask; else delete s.ask; return touch(s); };
      return commitChange(supply ? 'Edit supply' : 'Add supply', d => { if (supply) apply(d.supplies.find(s => s.id === supply.id)); else d.supplies.push(apply(makeSupply(name))); });
    },
    onDelete: supply ? () => {
      if (commitChange('Delete supply', d => { d.supplies = d.supplies.filter(s => s.id !== supply.id); })) showUndoToast(`${supply.name} deleted`);
    } : null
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
