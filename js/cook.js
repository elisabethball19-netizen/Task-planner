/* S369 (her ask and go 2026-12-31): a task about freezer meals or spice mixes gets Smorgas Board's list. Nothing to switch on: the task's name
   says so ('Make freezer meals', 'Mix spice mixes'), like Meal prep (isMealPrepTask in js/tasks.js).
   1. The day before the last shopping day that comes before the task, Today asks 'Choose freezer meals for Saturday' (cookAsk). The shopping day is
      the day of a groceries task in this app, also after it is moved; a week without one takes Smorgas Board's Settings > Groceries > Shopping day,
      else the first day of the week (shopDates). Asked right away when that day has passed already.
   2. What she picks is that day's rows under the task, a box each (cookRows), and a box on its opened card (cookBox). All of them done = the task done.
   3. A name opens its recipe in Smorgas Board, where 'Mark as made' ticks it here too (takeCookTicks). The latest tap in either app wins.
   Kept on the task: task.cook = { id, picks: [{ id, name, done, at, whole }], chosenOn, forDate, asked, doneOn }
     id: this turn's own id, in the links and the hand-off; picks[].id: the recipe's id in Smorgas Board; whole: ticked along with the task itself;
     forDate: the day the task was on when she picked; asked: picked from Today's question; doneOn: the day the task was done, and from the next day
     on the task's next turn starts empty; picks[].minutes: that recipe's prep time in Smorgas Board, null without one (S371); minutes: her own number for this turn, typed after picking (S376), gone when other recipes are picked. They belong to the task's next turn, not to a line, so moving or re-planning keeps them.
     cook.auto (S401): only the app put a mix there (planMixes), so Today still asks which others to make.
   Hand-offs (js/storage.js): readCookList = what Smorgas Board offers, cookHandoff = what is picked here. Neither is in a backup. */
const COOK_KINDS = {
  meals: { name: 'freezer meals', title: 'Freezer meals', find: 'Find freezer meals', empty: 'No freezer meals yet.', groups: [['In rotation', r => r.on], ['Paused', r => !r.on]] },
  mixes: { name: 'spice mixes', title: 'Spice mixes', find: 'Find spice mixes', empty: 'No spice mixes yet.', groups: [['Running low', r => r.state === 'low'], ['Not made yet', r => r.state === 'new'], ['The others', r => r.state !== 'low' && r.state !== 'new']] }
};
function cookKind(task) {
  if (!task || isEveryDayTask(task)) return '';
  const name = task.name || '';
  return /\bfreezer[\s-]+meals?\b/i.test(name) ? 'meals' : /\b(spice|seasoning)[\s-]+mix(es)?\b/i.test(name) ? 'mixes' : '';
}
const isGroceriesTask = task => /\b(grocery|groceries|food shopping)\b/i.test(task?.name || '') && !/\b(put|unpack|unload|lists?|plan|order|coupons?|bags?|clean|budget|receipts?)\b/i.test(task.name);
// This turn's picks, or null. The day after the task was done its next turn starts empty.
function openCook(task, today) { const c = task?.cook; return c && cookKind(task) && !(c.doneOn && c.doneOn < today) ? c : null; }

/* ---------- days ---------- */
// seen: keeps next week's preview while one screen is drawn, as it takes a while to work out.
const cookNext = (data, today, seen) => seen.next === undefined ? (seen.next = previewNextWeek(data, today)) : seen.next;
// The day of the task's next turn that isn't done, this week or next, or null.
function cookDate(data, task, today, seen = {}) {
  if (!data.week || task.paused) return null;
  const first = list => list.sort()[0] || null, of = e => e.taskId === task.id && !e.done && !e.drop && entryTask(data, e);
  const here = first(data.week.entries.filter(e => of(e) && (e.moveTo ? !moveSettled(data, e) : !e.skipped)).map(e => e.moveTo || addDays(data.week.weekStart, e.day)));
  if (here && here <= addDays(data.week.weekStart, 6)) return here < today ? today : here;
  const next = cookNext(data, today, seen), there = next && first(next.entries.filter(e => of(e) && !e.skipped).map(e => addDays(next.weekStart, e.day)));
  return first([here, there].filter(Boolean));
}
// Every shopping day of the week that starts on weekStart.
function shopDates(data, weekStart, today, seen = {}) {
  const shop = data.tasks.filter(t => isGroceriesTask(t)), ids = new Set(shop.map(t => t.id)), last = addDays(weekStart, 6), out = new Set();
  if (ids.size) {
    for (const l of data.doneLog) if (ids.has(l.taskId)) out.add(l.date);
    for (const e of data.week?.entries || []) if (ids.has(e.taskId) && !e.done && !e.drop && entryTask(data, e) && (e.moveTo ? !moveSettled(data, e) : !e.skipped)) out.add(e.moveTo || addDays(data.week.weekStart, e.day));
    if (last > addDays(data.week.weekStart, 6)) { const next = cookNext(data, today, seen); for (const e of next.entries) if (ids.has(e.taskId) && !e.skipped && entryTask(data, e)) out.add(addDays(next.weekStart, e.day)); }
  }
  const mine = [...out].filter(d => d >= weekStart && d <= last); if (mine.length) return mine;
  const day = WEEKDAYS.indexOf(readCookList()?.shopDay); return [day < 0 ? weekStart : addDays(weekStart, offsetOfWeekday(weekStart, day))];
}
// The last shopping day before the task, or on its day.
function shopBefore(data, date, today, seen = {}) {
  const start = weekStartOf(date, firstWeekday(data));
  return [start, addDays(start, -7)].flatMap(w => shopDates(data, w, today, seen)).filter(d => d <= date).sort().at(-1);
}
/* What Today asks for a task: { date, done } or null. done: answered today, so the row stays there checked until tomorrow.
   An answer counts for its turn, also after that moves; two weeks on it is a new turn (left out with Not this week), and she is asked again. */
function cookAsk(data, task, today, seen = {}) {
  if (!cookKind(task) || !readCookList()) return null;
  const c = openCook(task, today), date = cookDate(data, task, today, seen); if (!date || c?.doneOn) return null;
  if (c && !c.auto && daysBetween(c.forDate || date, date) <= 14) return c.asked && c.chosenOn === today ? { date, done: true } : null;
  return today >= addDays(shopBefore(data, date, today, seen), -1) ? { date, done: false } : null;
}
function cookDayText(date, today) {
  const n = daysBetween(today, date);
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : n < 7 ? WEEKDAYS[weekdayOf(date)] : n === 7 ? `next ${WEEKDAYS[weekdayOf(date)]}` : friendlyDate(date, parseDate(today));
}
// The questions as rows of Today's Planned tasks.
function cookAskItems(today) {
  const seen = {};
  return appData.tasks.map(t => ({ t, ask: cookAsk(appData, t, today, seen) })).filter(x => x.ask).map(({ t, ask }) => ({ key: `c:${t.id}`, name: `Choose ${COOK_KINDS[cookKind(t)].name} for ${cookDayText(ask.date, today)}`, done: ask.done, minutes: null, actions: false, planned: true, choose: true }));
}

/* ---------- the task's time (S371, Elisabeth's ask 2026-12-31 10:08 PM) ----------
   With recipes picked, that turn takes their prep times plus 5 minutes each. The task keeps its own minutes for its other turns.
   A recipe without a prep time: never less than the task's own minutes, and the card says which one it is. A task set to 0 minutes, or with
   steps of its own, keeps its own time. */
const COOK_EXTRA = 5;
function cookSum(task, picks) {
  const own = taskMinutes(task); if (!own || !picks.length || stepsOf(task).length) return own;
  const known = picks.filter(p => p.minutes > 0), sum = known.reduce((n, p) => n + p.minutes + COOK_EXTRA, 0);
  return known.length === picks.length ? sum : Math.max(own, sum);
}
const cookTotal = (task, c) => Number.isFinite(c.minutes) && c.picks.length && !stepsOf(task).length ? c.minutes : cookSum(task, c.picks);
// The minutes of the task's next turn, for planning it.
function turnMinutes(task) { const c = task.cook; return c && !c.doneOn && cookKind(task) ? cookTotal(task, c) : taskMinutes(task); }
// Of a line on the week: the picks belong to the first one still open, or to the one they were done with.
function cookLineMinutes(data, task, entry) {
  const c = task.cook; if (!c?.picks.length || !cookKind(task)) return taskMinutes(task);
  if (entry.done) return data.doneLog.some(l => l.id === entry.doneLogId && l.cook === c.id) ? cookTotal(task, c) : taskMinutes(task);
  if (c.doneOn) return taskMinutes(task);
  const week = data.week, on = e => e.moveTo || addDays(week.weekStart, e.day);
  const first = (week?.entries || []).filter(e => e.taskId === task.id && !e.done && !e.drop && (e.moveTo ? !moveSettled(data, e) : !e.skipped)).sort((a, b) => on(a) < on(b) ? -1 : 1)[0];
  return !first || first.id === entry.id ? cookTotal(task, c) : taskMinutes(task);
}
const pickMinutes = r => r && r.prep !== undefined ? r.prep : undefined;
// Smorgas Board's prep times as they are now. Returns whether one changed.
function takeCookMinutes(data, today) {
  const list = readCookList(); let changed = false; if (!list) return false;
  for (const task of data.tasks) {
    const c = openCook(task, today); if (!c || c.doneOn) continue;
    for (const p of c.picks) { const m = pickMinutes(cookSource(p, cookKind(task), list)); if (m !== undefined && m !== (p.minutes ?? null)) { p.minutes = m; touch(task); changed = true; } }
  }
  return changed;
}
// Said under a picked meal whose recipe has no prep time. Mixes mostly have none, so nothing is said there.
function noPrep(task, pick, list) {
  return cookKind(task) === 'meals' && !pick.done && !(pick.minutes > 0) && taskMinutes(task) && !stepsOf(task).length && displaySetting('showMinutes') && pickMinutes(cookSource(pick, 'meals', list)) === null ? '<small>No prep time in its recipe yet</small>' : '';
}

/* ---------- picks on screen ---------- */
function cookSource(pick, kind, list = readCookList()) { return (list?.[kind] || []).find(r => r.ids.includes(pick.id)) || null; }
// The name as it is in Smorgas Board now, a link to the recipe; gone there, it stays as plain words.
function cookName(pick, kind, cook, cls, list, more = '') {
  const r = cookSource(pick, kind, list), name = escapeHtml(r?.name || pick.name);
  return r || !list ? `<a class="${cls} cook-link" href="${escapeHtml(cookUrl(pick.id, cook.id))}" draggable="false">${name}${more}</a>` : `<span class="${cls}">${name}<small>No longer in Smorgas Board</small></span>`;
}
const cookUrl = (id, turn) => `${recipeUrl(id)}&task=${encodeURIComponent(turn)}`;
// The task's picks if they belong to its line on that date. done: the line is done.
function cookOn(task, date, done) {
  const today = todayString(), c = openCook(task, today); if (!c?.picks.length) return null;
  return (done ? c.doneOn === date : !c.doneOn && cookDate(appData, task, today) === date) ? c : null;
}
function cookRows(taskId, date, done) {
  const task = findTask(taskId), c = cookKind(task) && cookOn(task, date, done); if (!c) return '';
  const kind = cookKind(task), list = readCookList();
  return `<div class="days-steps-list cook-rows">${c.picks.map(p => `<div class="step-row days-step${p.done ? ' done' : ''}"><label class="days-task-hit days-task-box"><input type="checkbox" class="done-check" data-cook-tick="${escapeHtml(`${taskId}|${p.id}`)}"${p.done ? ' checked' : ''} aria-label="${p.done ? 'Done' : 'Mark done'}: ${escapeHtml(cookSource(p, kind, list)?.name || p.name)}"></label>${cookName(p, kind, c, 'days-task-name', list, noPrep(task, p, list))}</div>`).join('')}</div>`;
}
const cookLeft = (taskId, date, done) => { const task = findTask(taskId), c = !done && cookKind(task) && cookOn(task, date, false); return c ? countText(c.picks.filter(p => !p.done).length) : ''; };
// On an opened card, like its Steps (js/week.js stepsBox). date: the card's day; none on Tasks, which shows the next turn.
function cookBox(task, date = null, done = false) {
  const kind = cookKind(task), list = kind && readCookList(); if (!kind) return '';
  const today = todayString(), c = date && done ? cookOn(task, date, true) : openCook(task, today); if (!list && !c?.picks.length) return '';
  if (date && (done ? !c : cookDate(appData, task, today) !== date)) return '';
  const k = COOK_KINDS[kind], picks = c?.picks || [], add = list && !done && !c?.doneOn && !task.paused ? `<button type="button" class="iconbtn links-add" data-action="cook-choose" data-cook-for="${escapeHtml(task.id)}" title="Choose ${k.name}" aria-label="Choose ${k.name}">${icon('plus')}</button>` : '';
  if (!add && !picks.length) return '';
  return `<div class="links-box steps-box cook-box">${boxHead(k.title, picks.length, add)}${picks.map(p => `<div class="step-row cook-pick${p.done ? ' done' : ''}">${p.done ? `<span class="plan-task-check" aria-label="Done">${icon('check')}</span>` : ''}${cookName(p, kind, c, 'link-row-name', list, noPrep(task, p, list))}</div>`).join('')}</div>`;
}

/* ---------- suggestions in Quick add ----------
   S370, S372-S374 (Elisabeth 2026-12-31). Nothing for an ordinary task ('I only want to see the suggestions after I've typed freezer meals or spice
   mixes'), and nobody has to know the exact words: once 'freezer' or 'spice' is in the name, a list opens under the box ('drop down suggestions
   instead of text links'), over the form, so nothing moves. Both words always answer ('I expect to see the same thing for freezer as I see for
   spices'); a task like that which is there already has a second row, to open it. A name is never changed by itself: 'Defrost freezer' stays that.
   Only with Smorgas Board's list. */
const COOK_NAMES = { meals: 'Make freezer meals', mixes: 'Make spice mixes' }, COOK_WORDS = { meals: /\bfreezer/i, mixes: /\b(spices?|seasonings?)\b/i };
// The open task of that kind that comes first, with its day.
function cookHave(kind) {
  const today = todayString(), seen = {}, list = appData.tasks.filter(t => cookKind(t) === kind && !isFinished(appData, t)).map(t => ({ t, date: cookDate(appData, t, today, seen) }));
  return list.sort((a, b) => !!a.t.paused - !!b.t.paused || (a.date || '9').localeCompare(b.date || '9'))[0] || null;
}
// What the list shows for a name: { act: 'name' fills it in, 'open' goes to the task }.
function cookIdeas(name, canOpen = true) {
  if (!readCookList()) return [];
  const full = cookKind({ name }), kinds = full ? [full] : Object.keys(COOK_WORDS).filter(k => COOK_WORDS[k].test(name)), rows = [];
  for (const k of kinds) {
    const have = cookHave(k), when = have && (have.t.paused ? 'Already there, paused' : have.date ? `Already planned for ${cookDayText(have.date, todayString())}` : 'Already on your list');
    if (!full) rows.push({ act: 'name', value: COOK_NAMES[k], text: COOK_NAMES[k], note: have && !canOpen ? when : 'From your recipes in Smorgas Board' });
    if (have && canOpen) rows.push({ act: 'open', value: have.t.id, text: `Open “${have.t.name}”`, note: when });
  }
  return rows;
}
// Puts the list under a task window's name box.
function wireCookIdeas(body) {
  const input = body.querySelector('[data-field=name]'), field = input.closest('.field'), wrap = document.createElement('div'), list = document.createElement('div');
  wrap.className = 'name-drop-wrap'; list.className = 'name-drop'; list.id = 'nameDrop'; list.hidden = true; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Suggestions');
  field.replaceWith(wrap); wrap.append(field, list);
  const show = rows => { list.hidden = !rows.length; list.innerHTML = rows.map(r => `<button type="button" role="option" aria-selected="false" data-cook-act="${r.act}" data-cook-value="${escapeHtml(r.value)}"><span>${escapeHtml(r.text)}</span><small>${escapeHtml(r.note)}</small></button>`).join(''); if (rows.length) list.scrollIntoView({ block: 'nearest' }); };
  const shut = () => show([]), rows = () => [...list.children];
  input.addEventListener('input', () => show(cookIdeas(input.value.trim(), openDialogs.length === 1)));
  wrap.addEventListener('focusout', e => { if (!wrap.contains(e.relatedTarget)) shut(); });
  // A tap beside it only closes it: what is under the list isn't pressed by mistake.
  body.closest('.form-dialog-panel').addEventListener('pointerdown', e => { if (!list.hidden && !wrap.contains(e.target)) shut(); });
  wrap.addEventListener('keydown', e => {
    if (list.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); input.focus(); shut(); }
    else if (e.key === 'Enter' && e.target === input) shut();   // what was typed stays
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const all = [input, ...rows()], at = all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1); all[Math.max(0, Math.min(all.length - 1, at))].focus(); }
  });
  list.addEventListener('pointerdown', e => e.preventDefault());   // the box keeps the keyboard
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-cook-act]'); if (!b) return;
    if (b.dataset.cookAct === 'name') { input.value = b.dataset.cookValue; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus({ preventScroll: true }); shut(); return; }
    goToNewTasks([b.dataset.cookValue]);
  });
}

/* ---------- choosing in a task window ----------
   S376 (Elisabeth 2026-12-31 11:10 PM: 'What about allowing me to choose meals as steps now, since now is when I'm thinking about this'): with such a
   name, Quick add, New task and Edit task have a Choose meals (or mixes) box under it. Picking fills in the minutes; they can still be changed, and
   then count for this turn. Nothing is saved until the task is, in the same step, and Today doesn't ask again. Skipped: it asks before shopping.
   state goes along when Quick add swaps to its repeat form and back: picks per kind; own: what was in the minutes box before; auto: what picking
   put there, null if nothing. o: { task: the task being edited, parts, steps: it has steps or ones that take turns, daily: () => a daily task now, repeats: () => it repeats now }. */
const newCookState = () => ({ picks: { meals: [], mixes: [] }, own: '', auto: null, key: '' });
function wireCookField(body, state, o = {}) {
  const input = body.querySelector('[data-field=name]'), box = body.querySelector('[data-field=minutes]'), field = document.createElement('div'), steps = !!o.steps;
  field.className = 'links-box cook-box cook-field'; field.hidden = true; body.querySelector('.name-drop-wrap, .field').after(field);
  const was = o.task && openCook(o.task, todayString()), done = !!was?.doneOn, started = was && !done ? JSON.stringify(was.picks.map(p => p.id)) : '[]';
  const kind = () => readCookList() && !done && !o.daily?.() ? cookKind({ name: input.value.trim() }) : '', keyOf = k => k ? `${k}:${state.picks[k].map(p => p.id).join()}` : '';
  if (was && !done && !state.key) { const k = cookKind(o.task); state.picks[k] = was.picks; state.own = box.value; if (was.picks.length && !steps) box.value = state.auto = String(cookTotal(o.task, was)); state.key = keyOf(k); }
  else if (state.auto !== null && !box.value) box.value = state.auto;   // back from the Packing list tab
  const fill = k => {
    const list = k ? state.picks[k] : [], same = state.auto !== null && box.value === state.auto;
    if (steps) return;
    if (!list.some(p => p.minutes > 0)) { if (same) box.value = state.own; state.auto = null; return; }
    if (!same) state.own = box.value;
    box.value = state.auto = String(Math.min(600, cookSum(makeTask({ name: 'x', minutes: typedMinutes(state.own) }), list)));
  };
  const sync = () => {
    const k = kind(), key = keyOf(k); field.hidden = !k;
    if (k) {
      const word = k === 'meals' ? 'meals' : 'mixes', list = state.picks[k];
      field.innerHTML = boxHead(`Choose ${word}`, list.length, `<button type="button" class="iconbtn links-add" title="Choose ${word}" aria-label="Choose ${word}">${icon('plus')}</button>`)
        + list.map(p => `<div class="step-row cook-pick"><span class="link-row-name">${escapeHtml(p.name)}${!displaySetting('showMinutes') ? '' : p.minutes > 0 ? `<small>${p.minutes} min prep</small>` : k === 'meals' && p.minutes === null ? '<small>No prep time in its recipe yet</small>' : ''}</span></div>`).join('')
        + (o.repeats?.() ? `<p class="field-hint cook-each">For the ${o.task ? 'next' : 'first'} time. You’ll choose new ones each time after that.</p>` : '');   // S377
    }
    if (key === state.key) return;
    state.key = key; const before = box.value; fill(k); if (box.value !== before) box.dispatchEvent(new Event('input', { bubbles: true }));
  };
  input.addEventListener('input', sync);
  // The whole box opens the window, not only its plus.
  field.addEventListener('click', () => { const k = kind(); if (k) openCookPicks(null, { task: makeTask({ name: input.value.trim(), minutes: typedMinutes(state.auto !== null ? state.own : box.value) }), picks: state.picks[k], onPick: list => { state.picks[k] = list; sync(); } }); });
  sync();
  const typed = () => state.auto !== null && box.value.trim() && box.value !== state.auto;
  return {
    sync,
    // The task's own minutes, for its other turns: what was there before picking, else what the box says.
    minutes: () => {
      const now = typedMinutes(box.value, o.parts); if (state.auto === null || steps) return now;
      if (!Number.isInteger(now) || now < 0 || now > 600) return now;   // the window says what is wrong with it
      return state.own.trim() ? Number(state.own) : typed() ? now : Number(state.auto);
    },
    changed: () => { const k = kind(); return !!k && (JSON.stringify(state.picks[k].map(p => p.id)) !== started || (typed() ? Number(box.value) !== was?.minutes : Number.isFinite(was?.minutes) && box.value !== String(was.minutes))); },
    // Used inside commitChange, once the task is on its day.
    save: (d, id, today) => {
      const k = kind(), task = d.tasks.find(t => t.id === id); if (!k || cookKind(task) !== k || !(state.picks[k].length || started !== '[]')) return;
      const auto = task.cook?.auto && JSON.stringify(state.picks[k].map(p => p.id)) === started;
      saveCookPicks(d, id, state.picks[k], cookDate(d, task, today), today); if (!o.task) delete task.cook.asked; if (auto) { task.cook.auto = true; delete task.cook.asked; }
      if (typed() && !steps) task.cook.minutes = Number(box.value); else if (!box.value.trim()) delete task.cook.minutes;
    }
  };
}

/* ---------- choosing ---------- */
// form: from a task window, where nothing is saved yet (S376): { task, picks, onPick }.
function openCookPicks(taskId, form = null) {
  const task = form ? form.task : findTask(taskId), kind = cookKind(task), list = readCookList(); if (!kind || !list) return;
  const k = COOK_KINDS[kind], today = todayString(), c = form ? null : openCook(task, today), date = form ? null : cookDate(appData, task, today), old = (form || c)?.picks || [];
  const row = r => ({ ...r, pick: old.find(p => r.ids.includes(p.id)) }), some = kind === 'mixes' && list.mixes.some(r => r.on !== false), rows = list[kind].map(row).filter(r => r.kept && (!some || r.on !== false) || r.pick);   // S399: only mixes of meals in rotation; with none at all, every mix
  const gone = old.filter(p => !cookSource(p, kind, list)).map(p => ({ id: p.id, ids: [p.id], name: p.name, pick: p, gone: true }));
  const first = new Set([...rows, ...gone].filter(r => r.pick).map(r => r.id)), picked = new Set(first); let q = '';
  const groups = [...k.groups, ['No longer in Smorgas Board', r => r.gone]], all = [...rows, ...gone];
  const dialog = openFormDialog({
    title: `Choose ${k.name}`, noSave: !all.length, changed: () => picked.size !== first.size || [...picked].some(id => !first.has(id)),
    build: body => {
      if (!all.length) { body.innerHTML = `<p class="field-hint">${k.empty} In Smorgas Board, open Recipes, tap the three dots and then ${k.find}.</p><a class="text-link cook-board" href="${escapeHtml(MEAL_APP_URL)}">Open Smorgas Board</a>`; return; }
      body.innerHTML = `<p class="field-hint">${date ? `What you pick is on your list ${n7(date, today)}, to check off one by one.` : 'What you pick goes under the task, to check off one by one.'}${list[kind].some(r => r.kept && !rows.some(x => x.id === r.id)) ? ' Only mixes for meals in rotation are here.' : ''}</p>${all.length > 8 ? `<div class="tdl-pick-top">${searchLine('cook-pick', '', `Search ${k.name}`)}</div>` : ''}<div class="change-task-list cook-list" role="group" aria-label="${k.title}"></div><p class="pick-total" aria-live="polite"></p>`;
      const box = body.querySelector('.cook-list'), timed = displaySetting('showMinutes') && taskMinutes(task) && !stepsOf(task).length;
      const small = r => [r.line, timed && r.prep > 0 ? `${r.prep} min prep` : ''].filter(Boolean).join(' · ');
      const total = () => {   // S371
        const mine = all.filter(r => picked.has(r.id)).map(r => ({ minutes: r.pick && pickMinutes(r) === undefined ? r.pick.minutes : r.prep })), none = kind === 'meals' ? mine.filter(p => !(p.minutes > 0)).length : 0;
        body.querySelector('.pick-total').innerHTML = mine.length ? `<strong>${mine.length} picked${timed ? `, ${minutesText(cookSum(task, mine))}` : ''}</strong>${timed && none ? `<br>${none === 1 ? '1 has' : `${none} have`} no prep time yet, so it may take longer.` : ''}` : '';
      };
      const draw = () => {
        box.innerHTML = groups.map(([title, mine]) => {
          const shown = all.filter(r => (title === groups.at(-1)[0] ? r.gone : !r.gone && mine(r)) && (!q || r.name.toLowerCase().includes(q))); if (!shown.length) return '';
          return `<div class="cook-group"><strong>${title}</strong><div class="change-task-rows">${shown.map(r => `<label class="choice-option${picked.has(r.id) ? ' selected' : ''}"><input type="checkbox" class="pick-check" value="${escapeHtml(r.id)}"${picked.has(r.id) ? ' checked' : ''}><span class="change-task-name">${escapeHtml(r.name)}${small(r) ? `<small>${escapeHtml(small(r))}</small>` : ''}</span></label>`).join('')}</div></div>`;
        }).join('') || `<p class="empty-note">No ${k.name} match.</p>`;
      };
      body.querySelector('[data-action-input=cook-pick]')?.addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); draw(); });
      box.addEventListener('change', e => { if (!e.target.matches('.pick-check')) return; if (e.target.checked) picked.add(e.target.value); else picked.delete(e.target.value); e.target.closest('label').classList.toggle('selected', e.target.checked); total(); });
      draw(); total();
    },
    onSave: () => {
      const chosen = () => groups.flatMap(([title, mine]) => all.filter(r => picked.has(r.id) && (title === groups.at(-1)[0] ? r.gone : !r.gone && mine(r)))).map(r => ({ id: r.pick?.id || r.id, name: r.name, minutes: pickMinutes(r) === undefined ? r.pick?.minutes : r.prep }));
      if (form) { form.onPick(chosen()); return true; }
      if (typeof showView !== 'function') loadData();   // Smorgas Today: Smorgas Chored may have saved since this window opened
      const t = findTask(taskId); if (!t) throw Error('This task is gone.');
      return commitChange(`Choose ${k.name}`, d => saveCookPicks(d, taskId, chosen(), date, today));
    }
  });
}
const n7 = (date, today) => { const s = cookDayText(date, today); return /^(today|tomorrow|next )/.test(s) ? s : `on ${s}`; };
// Used inside commitChange.
function saveCookPicks(d, taskId, list, date, today) {
  const task = d.tasks.find(t => t.id === taskId), now = new Date().toISOString(), asked = cookAsk(d, task, today), old = openCook(task, today);
  const c = old && daysBetween(old.forDate || date || today, date || old.forDate || today) <= 14 ? old : { id: newId(), picks: [] };
  const were = new Map([...(old?.picks || [])].map(p => [p.id, p]));
  c.picks = list.map(x => { const p = were.get(x.id); const time = x.minutes === undefined ? {} : { minutes: x.minutes }; return p ? { ...p, name: x.name, ...time, ...(c === old ? {} : { done: false, at: now }) } : { id: x.id, name: x.name, ...time, done: false, at: now }; });
  if (were.size !== c.picks.length || c.picks.some(p => !were.has(p.id))) delete c.minutes;
  delete c.auto; c.chosenOn = today; c.forDate = date; if (asked) c.asked = true; else if (c.asked && old?.chosenOn !== today) delete c.asked;
  task.cook = c; touch(task);
  if (c.picks.length && c.picks.every(p => p.done)) finishCook(d, task, today, today);   // she took off what she didn't get to
}

/* ---------- done and not done ---------- */
// The last pick is done, so the task is. date: the day it was ticked (a tick in Smorgas Board can be from yesterday).
function finishCook(d, task, date, today) {
  if (task.cook.doneOn) return;
  const turn = cookDate(d, task, today), open = (d.week?.entries || []).filter(e => e.taskId === task.id && !e.done && !e.skipped && !e.moveTo && !e.drop).sort((a, b) => a.day - b.day);
  const lines = open.filter(e => e.day === open[0].day);
  if (lines.length) for (const e of lines) touch(Object.assign(e, { doneLogId: markDone(d, e.taskId, e.partId, false, date, e.late, e.forDate, entryStep(d, e)?.id), done: true, doneDate: date }));
  else if (turn && task.parts.length < 1) markAhead(d, task.id, null, turn, today);   // next week's turn, done early
  else markDone(d, task.id, null, false, date);
  if (!task.cook.doneOn) closeCook(task, null, date);   // some of its own steps are on another day
}
// Called by markDone (js/week.js): the task is done, so its picks are. One of several steps done leaves them open.
function closeCook(task, log, date) {
  const c = task?.cook; if (!c || c.doneOn || date < (c.chosenOn || '') || !cookKind(task)) { if (c && log && c.doneOn === date) log.cook = c.id; return; }
  if (log) { log.cook = c.id; if (log.partId && !task.parts.every(p => stepIsDone(task, p, date))) return; }
  if (log && !log.partId && !log.turnStep && log.minutes) log.minutes = cookTotal(task, c);
  c.doneOn = date; const now = new Date().toISOString();
  c.picks.forEach(p => { if (!p.done) Object.assign(p, { done: true, at: now, whole: true }); });
}
// Called by markUndone: the picks ticked along with the task are open again, one by one ticked ones stay.
function reopenCook(task, log) {
  const c = task?.cook; if (!c?.doneOn || log.cook !== c.id) return;
  delete c.doneOn; const now = new Date().toISOString();
  c.picks.forEach(p => { if (p.whole) { Object.assign(p, { done: false, at: now }); delete p.whole; } });
}
// Used inside commitChange. at: when it was ticked, for the latest tap to win.
function setCookDone(d, taskId, pickId, on, today, at = new Date().toISOString()) {
  const task = d.tasks.find(t => t.id === taskId), c = openCook(task, today) || null, p = c?.picks.find(x => x.id === pickId); if (!p) return;
  const day = localDateString(new Date(at)), date = day < today && day >= (c.chosenOn || day) ? day : today;
  if (p.done === on) { p.at = at; return; }
  if (!on && c.doneOn) {
    const were = c.picks.filter(x => x.done);
    for (const log of d.doneLog.filter(l => l.cook === c.id && l.taskId === taskId && l.date === c.doneOn)) { const line = d.week?.entries.find(e => e.doneLogId === log.id); markUndone(d, log.id); if (line) reopenEntry(d, line); }
    delete c.doneOn; were.forEach(x => { x.done = true; delete x.whole; });   // only this one is open again
  }
  p.done = on; p.at = at; delete p.whole; touch(task);
  if (on && c.picks.every(x => x.done)) finishCook(d, task, date, today);
}
function tickCook(key, on) {
  const cut = key.indexOf('|'), taskId = key.slice(0, cut), id = key.slice(cut + 1);
  if (on && openCook(findTask(taskId), todayString())?.picks.every(p => p.done || p.id === id)) openEntry = null;
  if (!commitChange(on ? 'Done' : 'Not done', d => setCookDone(d, taskId, id, on, todayString()))) renderView();
}
// What was ticked under the recipe in Smorgas Board since. Older than the last tap here: left alone.
function takeCookTicks() {
  const today = todayString(), ticks = readCookList()?.ticks || [], news = [];
  for (const t of ticks) for (const task of appData.tasks) { const c = task.cook?.id === t.turn && openCook(task, today), p = c && c.picks.find(x => x.id === t.id); if (p && t.at > p.at && p.done !== t.done) news.push({ ...t, taskId: task.id }); }
  const times = takeCookMinutes(clone(appData), today), mixes = appData.settings.setupDone && planMixes(clone(appData), today);
  if (!news.length && !times && !mixes || !saveQuietly(d => { takeCookMinutes(d, today); if (mixes) planMixes(d, today); news.sort((a, b) => a.at < b.at ? -1 : 1).forEach(t => setCookDone(d, t.taskId, t.id, t.done, today, t.at)); })) return false;
  if (typeof currentView === 'undefined' || ['today', 'week', 'tasks'].includes(currentView)) renderView();
  return true;
}
/* ---------- a mix to make (S401) ----------
   Elisabeth 2027-01-01: mixes chosen in Smorgas Board's 'Make spice mixes' (one that runs low, or was never made and a planned meal needs it) are planned here. It sends mix.again = { at: when the yes was, need: the day of the first meal that needs it ('' when none is planned), meal }.
   The day: after the first shopping day from the yes on, and before that meal; the shopping day itself when there is nothing in between. A spice mixes task
   that is there in time takes the mix along; else a one-time 'Make spice mixes' is added. Each yes is taken once: data.settings.mixesPlanned =
   [{ id: the mix, at, taskId, own: the task was added for it }], so a task deleted here stays away. Undo in Smorgas Board takes the mix off again. */
function mixWindow(data, again, today) {
  const yes = localDateString(new Date(again.at)), start = weekStartOf(yes, firstWeekday(data)), seen = {}, groceries = new Set(data.tasks.filter(isGroceriesTask).map(t => t.id));
  const been = data.doneLog.some(l => l.date === yes && groceries.has(l.taskId) && l.changedAt < Date.parse(again.at));   // shopped already when the yes came
  const shop = [0, 7, 14].flatMap(n => shopDates(data, addDays(start, n), today, seen)).filter(d => been ? d > yes : d >= yes).sort()[0] || yes, max = (a, b) => a > b ? a : b;
  const from = max(today, addDays(shop, 1)), need = again.need >= today ? again.need : '', to = need && addDays(need, -1);
  if (!need || shop > need) return { from, to: addDays(from, 6), late: !!need };
  return to >= from ? { from, to } : { from: max(today, shop), to: max(today, shop) };
}
// The first day from `from` to `to` with room, else the one with the most; free days, trips and days the task stays off are left out.
function mixDay(data, task, { from, to }, today) {
  const line = newEntry({ taskId: task.id, day: -1 }), rules = apartRules(data), days = [], minutes = taskMinutes(task);
  for (const v of [data, previewData(data, today)]) for (let day = 0; day < 7; day++) {
    const date = addDays(v.week.weekStart, day); if (date >= from && date <= to && dayTakes(v, [line], day, rules)) days.push({ date, room: dayRoom(v, date, v.week.nudge) - spareLoad(v, v.week, day) });
  }
  return (days.find(x => x.room >= minutes) || days.sort((a, b) => b.room - a.room)[0])?.date || from;
}
// Inside a saveQuietly draft. Returns whether something changed.
function planMixes(d, today) {
  const list = readCookList(); if (!list) return false;
  const had = Array.isArray(d.settings.mixesPlanned) ? d.settings.mixesPlanned : [], keep = []; let changed = false;
  for (const was of had) {
    const mix = list.mixes.find(r => r.ids.includes(was.id)); if (mix?.again?.at === was.at) { keep.push(was); continue; }
    changed = true; const task = d.tasks.find(t => t.id === was.taskId), c = task && openCook(task, today);
    if (!mix || mix.state === 'ok' || mix.again || !c || c.doneOn || !c.picks.some(p => mix.ids.includes(p.id) && !p.done)) continue;
    c.picks = c.picks.filter(p => !mix.ids.includes(p.id)); if (was.own) task.notes = String(task.notes || '').split('\n').filter(l => !l.startsWith(mix.name + ' is')).join('\n'); touch(task); if (c.picks.length) continue;   // undone in Smorgas Board
    if (was.own) { d.tasks = d.tasks.filter(t => t !== task); if (d.week) d.week.entries = d.week.entries.filter(e => e.taskId !== task.id); } else if (c.auto) delete task.cook;
  }
  // Mixes chosen together there have the same `at` and go in one task, for the meal that comes first (Elisabeth 2027-01-01, S408).
  const fresh = list.mixes.filter(m => m.again && !Number.isNaN(Date.parse(m.again.at)) && !keep.some(k => m.ids.includes(k.id) && k.at === m.again.at)), together = {};
  if (fresh.length) { ensureWeek(d, today); changed = true; }
  const news = fresh.map(mix => ({ mix, when: mixWindow(d, mix.again, today) })).sort((a, b) => a.when.to < b.when.to ? -1 : a.when.to > b.when.to ? 1 : 0);
  for (const { mix, when } of news) {
    const again = mix.again;
    const seen = {}, there = d.tasks.filter(t => cookKind(t) === 'mixes' && !t.paused && !isFinished(d, t)).map(task => ({ task, c: openCook(task, today), date: cookDate(d, task, today, seen) })).filter(x => x.date && !x.c?.doneOn);
    const why = () => `${mix.name} ${mix.state === 'low' ? 'is running low' : 'isn’t made yet'}.${when.late || !again.need || !again.meal ? '' : ` Needed for ${again.meal} on ${friendlyDate(again.need, parseDate(today))}.`}`;
    const on = there.filter(x => x.date <= when.to).sort((a, b) => a.date < b.date ? -1 : 1), has = on.find(x => x.c?.picks.some(p => mix.ids.includes(p.id) && !p.done)), fit = has || on.find(x => x.task.id === together[again.at]) || on.find(x => x.date >= when.from);
    let task = fit?.task, date = fit?.date, own = false;
    if (!task) {
      const like = d.tasks.find(t => cookKind(t) === 'mixes');
      task = addOneTimeTask(d, today, { name: COOK_NAMES.mixes, minutes: like && !like.parts.length ? like.minutes : DEFAULT_MINUTES, notes: why() });
      date = mixDay(d, task, when, today); setOneTimeDate(d, task, date, today); own = true;
    } else if (!has && had.concat(keep).some(k => k.own && k.taskId === task.id)) { task.notes = [task.notes, why()].filter(Boolean).join('\n'); own = true; }
    together[again.at] ||= task.id;
    if (!has) {
      const c = fit?.c, chosen = c && !c.auto && daysBetween(c.forDate || date, date) <= 14;
      saveCookPicks(d, task.id, [...(c?.picks || []).map(p => ({ id: p.id, name: p.name, minutes: p.minutes })), { id: mix.id, name: mix.name, minutes: pickMinutes(mix) }], date, today);
      if (!chosen) { delete task.cook.asked; if (!own) task.cook.auto = true; }
    }
    keep.push({ id: mix.id, at: again.at, taskId: task.id, ...(own ? { own } : {}) });
  }
  if (changed) { if (keep.length) d.settings.mixesPlanned = keep; else delete d.settings.mixesPlanned; }
  return changed;
}
// For Smorgas Board: every turn with picks, through the day it is done (shareCalendar in js/state.js writes it on each save).
function cookHandoff(data, today) {
  const seen = {}, turns = data.tasks.filter(t => !t.paused || t.cook?.doneOn).map(t => ({ t, c: openCook(t, today) })).filter(x => x.c?.picks.length)
    .map(({ t, c }) => ({ id: c.id, kind: cookKind(t), date: c.doneOn || cookDate(data, t, today, seen) || '', picks: c.picks.map(p => ({ id: p.id, done: !!p.done, at: p.at })) }));
  return { app: 'task-planner', version: 1, turns };
}
