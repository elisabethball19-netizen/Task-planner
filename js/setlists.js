/* The three dots on Tasks > How often (S195-S198, her asks 2026-12-28 4:07 and 4:08 PM): one setting for every task at once, each in
   its own window: Company, trips and holidays, How long tasks take, Who does it (S329), Full weeks, Outdoor tasks (O25), All links, Planned together (S205). They show the settings each task already
   has, so a change here shows in Edit task and the other way round. The first five are a draft until the check, saved as one
   Undo step; All links works like the Links box on a card (js/links.js) and saves each change by itself. */
const TASK_SETTINGS = [['off', 'people', 'Company, trips and holidays'], ['time', 'timer', 'How long tasks take'], ['who', 'person', 'Who does it'], ['must', 'week', 'Full weeks'], ['outdoor', 'sun', 'Outdoor tasks'], ['links', 'link', 'All links'], ['together', 'tag', 'Planned together']];
function openTaskSettingsMenu() {
  const dialog = openFormDialog({
    title: 'Change many tasks', sheet: true, noSave: true,
    build: body => {
      body.innerHTML = `<div class="sheet-choices">${TASK_SETTINGS.filter(([key]) => key !== 'who' || showsWho(appData)).map(([key, ic, text]) => `<button type="button" class="sheet-choice sheet-action" data-task-settings="${key}">${icon(ic)}<span>${text}</span></button>`).join('')}</div>`;
      body.addEventListener('click', e => { const b = e.target.closest('[data-task-settings]'); if (b) swapDialog(dialog, () => openTaskSettings(b.dataset.taskSettings)); });
    }
  });
  return dialog;
}
function openTaskSettings(key) { return { off: openKeepOffList, time: openTimeList, who: openWhoList, must: openMustDoList, outdoor: openOutdoorList, links: openAllLinks, together: openTogetherList }[key](); }

// The tasks a window lists, in the sections of the How often tab, the paused ones last. Finished one-time tasks stay out.
function settingSections(data, fits) {
  const name = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  const tasks = data.tasks.filter(t => fits(t) && (isRepeating(t) || !taskLastDone(t))).sort(name), live = tasks.filter(t => !t.paused);
  return [...RHYTHM_BUCKETS.map(([key, title]) => ({ key, name: title, items: live.filter(t => rhythmBucket(t) === key) })), { key: 'paused', name: 'Paused', items: tasks.filter(t => t.paused) }].filter(s => s.items.length);
}
// Changes to tasks with their effect on this week's plan, as Edit task makes them (inside a commitChange draft).
function saveEditedTasks(d, edited, today = todayString()) {
  for (const copy of edited) {
    const i = d.tasks.findIndex(t => t.id === copy.id); if (i < 0) continue;
    const old = d.tasks[i]; d.tasks[i] = touch(copy); followTaskEdit(d, old, copy);
    if (setDatesKey(copy) && setDatesKey(copy) !== setDatesKey(old)) placeSetDates(d, copy, today);
    if (mustDoKey(copy) !== mustDoKey(old)) placeMustDo(d, copy, today);
    if (keepOffKey(copy) !== keepOffKey(old) || mustDo(copy) !== mustDo(old)) clearKeptOff(d, copy, today);
  }
}
// Edit task's three switches; null leaves one alone. One-time tasks have neither, and noTrips is kept only where it isn't the schedule's own default.
function setKeepOff(task, noTrips, noCompany, noHolidays = null) {
  if (!isRepeating(task)) return task;
  if (noTrips !== null) { delete task.noTrips; if (offTrips(task) !== noTrips) task.noTrips = noTrips; }
  if (noCompany) task.noCompany = true; else if (noCompany === false) delete task.noCompany;
  if (noHolidays) task.noHolidays = true; else if (noHolidays === false) delete task.noHolidays;
  return task;
}
function commitTaskSettings(label, edited, also = null) {
  if (!edited.length && !also) return true;
  return tellMissedLinks(() => {
    const ok = commitChange(label, d => { also?.(d); saveEditedTasks(d, edited); });
    return ok;
  });
}

/* The window itself: a search box that stays in sight, then flat sections, all open at first so she sees every task at once.
   top(): what sits above the search; sections(): [{ key, name, items }]; count(items), tools(section, whole) and row(task) draw them. */
// Paused tasks are never planned, but 'all on' read as if they were (S351, her yes 2026-12-31 1:45 PM).
const PAUSED_NOTE = '<p class="field-hint paused-note">Only matters if you resume them.</p>';
function openSettingList({ title, changed, top = () => '', head = () => '', tip = () => null, sections, count, tools = () => '', row, wire, onSave, none, foldRight = false }) {
  const closed = new Set(); let q = '';
  const dialog = openFormDialog({
    title, changed, refresh: () => dialog.redraw?.(), onSave: () => onSave(dialog),
    build: body => {
      body.classList.add('set-list');
      body.innerHTML = `<div class="tdl-pick-top">${top()}${searchLine('set-list', '', 'Search tasks')}</div><div class="set-list-rows"></div>`;
      const box = body.querySelector('.set-list-rows'), input = body.querySelector('[data-action-input=set-list]'), panel = body.closest('.form-dialog-panel');
      const redraw = () => {
        const all = sections(), hit = t => t.name.toLowerCase().includes(q.toLowerCase()), shown = searchSections(all, q, hit), hint = tip();
        box.innerHTML = (q ? '' : head()) + (hint ? `<p class="field-hint" data-set-tip>${hint[2] || escapeHtml(hint[1])}</p>` : '') + (shown.map(s => {
          const whole = all.find(x => x.key === s.key), open = !closed.has(s.key);
          return masterFold({ key: s.key, name: s.name, count: count(whole.items), open, cls: foldRight ? 'fold-right' : '', data: `data-set-sec="${s.key}"`, tap: `data-set-fold="${s.key}"`,
            tools: s.items.length === whole.items.length ? tools(whole) : '', body: `<div class="tdl-pick-list set-rows">${s.key === 'paused' ? PAUSED_NOTE : s.key === 'new' ? NEW_NOTE : ''}${s.items.map(row).join('')}</div>` });
        }).join('') || `<p class="empty-note">${q ? 'No tasks match.' : none}</p>`);
        const el = box.querySelector('[data-set-tip]'); if (el) dismissibleTip(panel, el, hint[0]);
      };
      input.addEventListener('input', () => { q = input.value.trim(); redraw(); });
      box.addEventListener('click', e => { const f = e.target.closest('[data-set-fold]'); if (!f) return; if (!closed.delete(f.dataset.setFold)) closed.add(f.dataset.setFold); redraw(); });
      wire({ body, box, redraw, counts: () => { const all = sections(); box.querySelectorAll('[data-set-sec]').forEach(el => { const s = all.find(x => x.key === el.dataset.setSec); if (!s) return; el.querySelector('.pack-fold-count').textContent = count(s.items); const t = el.querySelector('.trip-sec-all'); if (t) t.outerHTML = tools(s); }); } });
      body.redrawSettings = redraw; redraw();
    }
  });
  dialog.redraw = dialog.panel.redrawSettings;
  return dialog;
}
// A list of switches. isOn(task) reads the draft, set(task, on) writes it.
function switchList({ what, isOn, set, ...rest }) {
  const meta = t => [isRepeating(t) ? scheduleText(t) : 'One-time', helperName(appData, t)].filter(Boolean).join(' · ');
  return openSettingList({
    ...rest,
    count: items => `${items.filter(isOn).length} of ${items.length} on`,
    tools: s => s.items.length > 1 ? triSwitchHtml(s.key, s.items.filter(isOn).length, s.items.length, `${s.name} tasks`) : '',
    row: t => `<label class="tl-row" data-task-id="${t.id}"><input type="checkbox" class="preference-switch" role="switch" data-set-switch="${t.id}"${isOn(t) ? ' checked' : ''} aria-label="${escapeHtml(`${what()}: ${t.name}`)}"><span class="tl-name"><span class="tl-title">${escapeHtml(t.name)}</span><span class="tl-meta">${escapeHtml(meta(t))}</span></span></label>`,
    wire: x => {
      x.box.addEventListener('change', e => { const t = findTask(e.target.dataset.setSwitch); if (t) { set(t, e.target.checked); x.counts(); } });
      x.box.addEventListener('click', e => {
        const all = e.target.closest('[data-trip-secall]'); if (!all) return;
        const items = rest.sections().find(s => s.key === all.dataset.tripSecall).items, on = !items.every(isOn); items.forEach(t => set(t, on));
        x.box.querySelectorAll('[data-set-switch]').forEach(i => { const t = findTask(i.dataset.setSwitch); if (t) i.checked = isOn(t); }); x.counts();
      });
      rest.wire?.(x);
    }
  });
}

/* Company, trips and holidays (S195, S343 her ask 2026-12-31 for the third tab): on = the app may plan the task then, her wording ('can be
   scheduled'), so the other way round from Edit task's 'Don't schedule…'. The tabs keep one draft. Holidays are the ones that are on in
   Settings (js/holidays.js).
   A task she just made stands on top of each tab under New until she has confirmed it there (S378, her ask 2027-01-01 7:26 AM: she often forgets a
   switch when she adds a task), like New in Meal Rotation's Master grocery list: the check confirms the tabs she looked at, X and Back don't.
   task.newIn holds the tabs still to confirm. */
const NEW_NOTE = '<p class="field-hint paused-note">New tasks stay on top until you tap the check.</p>';
// Outdoor tasks has it too, for one-time tasks as well (S379, her yes 2027-01-01 7:52 AM).
const outdoorFits = t => !(isRepeating(t) && isEveryDayTask(t));   // daily tasks have no other day
const isNewIn = (t, tab) => (tab === 'outdoor' ? outdoorFits(t) : isRepeating(t)) && !t.paused && !!t.newIn?.includes(tab);
function confirmNew(task, tabs) { const left = (task.newIn || []).filter(k => !tabs.has(k)); if (left.length) task.newIn = left; else delete task.newIn; return task; }
function newOnTop(data, tab, fits) {
  const fresh = t => fits(t) && isNewIn(t, tab), items = settingSections(data, fresh).flatMap(s => s.items).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return [...(items.length ? [{ key: 'new', name: 'New', items }] : []), ...settingSections(data, t => fits(t) && !fresh(t))];
}
// The check: saves the changed tasks and confirms what was new on the lists in `seen`.
function saveAndConfirm(label, edited, seen, also = null) {
  const isNew = t => [...seen].some(k => isNewIn(t, k)), confirm = d => d.tasks.forEach(t => { if (isNew(t)) touch(confirmNew(t, seen)); });
  if (edited.length || also) return commitTaskSettings(label, edited.map(t => confirmNew(t, seen)), d => { confirm(d); also?.(d); });
  if (appData.tasks.some(isNew)) saveQuietly(confirm);   // only looked at: nothing for Undo to take back
  return true;
}
const awayText = v => v === 0 ? 'None' : v === 'usual' ? 'My usual time' : timeText(v);
const AWAY_ASKS = { company: 'How much time do you want for tasks while company’s here?', holidays: 'How much time do you want for tasks on holidays?' };
// What that leaves out, so a switch that is on never looks like a promise (S353, shorter since S357).
function awayNote(data, v) {
  if (v === 0) return 'Only Must do tasks, daily tasks and ones with a set day or date are planned, even if others are on.';
  const days = [0, 1, 2, 3, 4, 5, 6].map(k => addDays(weekStartOf(todayString(), firstWeekday(data)), k));
  return v !== 'usual' && days.every(d => dailyLoad(data, d) >= v) ? 'Your daily tasks already take all of that.' : '';
}
// Saves the picked times. When a day left this week gets a different time now, its tasks move to lighter days, like after adding company.
function saveAwayTimes(d, times, today) {
  const days = d.week ? [0, 1, 2, 3, 4, 5, 6].map(k => addDays(d.week.weekStart, k)).filter(x => x >= today) : [], taken = () => days.map(x => awayLeft(d, x)).join(), was = taken();
  d.settings.awayWork = { ...d.settings.awayWork, ...times };
  if (taken() !== was) easeBusyDays(d, today);
}
const KEEP_OFF_TABS = [['noCompany', 'Company', 'Plan with company', 'set-company-3', 'while you have company.'], ['noTrips', 'Trips', 'Plan on trips', 'set-trips-3', 'while you’re on a trip.'],
  ['noHolidays', 'Holidays', 'Plan on holidays', 'set-holiday-tasks', 'on holidays. To choose which holidays count, open Settings, then This Week.']];
function openKeepOffList() {
  const draft = { noCompany: new Map(), noTrips: new Map(), noHolidays: new Map() }; let tab = KEEP_OFF_TABS.find(([k]) => appData.tasks.some(t => isNewIn(t, k)))?.[0] || 'noCompany'; const seen = new Set([tab]);
  const saved = { noCompany: t => !!t.noCompany, noTrips: offTrips, noHolidays: t => !!t.noHolidays }, off = (key, t) => draft[key].has(t.id) ? draft[key].get(t.id) : saved[key](t);
  const now = () => KEEP_OFF_TABS.find(([k]) => k === tab);
  const times = {}, timeOf = kind => kind in times ? times[kind] : awayWork(appData, kind), kindOf = () => ({ noCompany: 'company', noHolidays: 'holidays' })[tab];
  const timesChanged = () => Object.keys(times).some(k => times[k] !== awayWork(appData, k));
  return switchList({
    title: 'Company, trips and holidays', changed: () => timesChanged() || Object.values(draft).some(m => m.size), none: 'No repeating tasks yet.',
    top: () => `<div class="library-tabs" role="tablist">${KEEP_OFF_TABS.map(([k, text]) => `<button type="button" class="library-tab" role="tab" data-off-tab="${k}" aria-selected="${k === tab}">${text}</button>`).join('')}</div>`,
    head: () => {
      const kind = kindOf(); if (!kind) return '';
      const label = AWAY_ASKS[kind], v = timeOf(kind), note = awayNote(appData, v);
      return `<div class="field away-time"><span class="field-label">${label}</span>${pickerButton('away-time', v, awayText(v), label)}${note ? `<p class="field-hint" data-away-note>${escapeHtml(note)}</p>` : ''}</div>`;
    },
    tip: () => [now()[3], `Turn on the tasks that can be planned ${now()[4]} “About every” tasks that are off go on another day when there’s time. Tasks with set days or dates go on the first free day after, unless their next turn is within a week.`],
    what: () => now()[2],
    sections: () => newOnTop(appData, tab, isRepeating),
    isOn: t => !off(tab, t), set: (t, on) => { if (saved[tab](t) === !on) draft[tab].delete(t.id); else draft[tab].set(t.id, !on); },
    wire: ({ body, redraw }) => body.addEventListener('click', e => {
      const pick = e.target.closest('[data-field=away-time]'), kind = kindOf();
      if (pick) { openChoiceDialog({ title: pick.previousElementSibling.textContent, value: timeOf(kind), choices: AWAY_WORK.map(v => ({ value: v, label: awayText(v) })), onPick: v => { times[kind] = v === 'usual' ? v : Number(v); redraw(); } }); return; }
      const b = e.target.closest('[data-off-tab]'); if (!b) return;
      tab = b.dataset.offTab; seen.add(tab); body.querySelectorAll('[data-off-tab]').forEach(x => x.setAttribute('aria-selected', x === b)); redraw();
    }),
    onSave: () => saveAndConfirm('Company, trips and holidays', appData.tasks.filter(t => Object.values(draft).some(m => m.has(t.id))).map(t => setKeepOff(clone(t), draft.noTrips.get(t.id) ?? null, draft.noCompany.get(t.id) ?? null, draft.noHolidays.get(t.id) ?? null)), seen, timesChanged() ? d => saveAwayTimes(d, times, todayString()) : null)
  });
}

/* Full weeks (S218; before, a Must get done list, S197): the same setting as 'In a full week' in Edit task, as radio circles on one line under
   each task (S290, her ask 2026-12-30 4:28 PM; before, two tabs of switches). The section names line up with the tasks and
   their arrow is on the right (S295, her ask 4:52 PM, only in this window). Only About every tasks have the setting. */
function openMustDoList() {
  const draft = new Map(), now = t => draft.has(t.id) ? draft.get(t.id) : fullWeek(t), set = (t, to) => { if (fullWeek(t) === to) draft.delete(t.id); else draft.set(t.id, to); };
  const picks = t => `<div class="radio-picks one-line full-picks" data-full-task="${t.id}" role="group" aria-label="${escapeHtml(`In a full week: ${t.name}`)}">${FULL_WEEK.map(([v, text]) => `<button type="button" class="radio-pick" data-full-pick="${v}" aria-pressed="${v === now(t)}">${text}</button>`).join('')}</div>`;
  return openSettingList({
    title: 'Full weeks', changed: () => draft.size > 0, none: 'No “About every” tasks yet.', foldRight: true,
    sections: () => settingSections(appData, t => t.kind === 'turn' && isRepeating(t)),
    tip: () => ['set-full-1', '', FULL_WEEK.map(([, text, means]) => `<span class="full-means"><b>${text}:</b> ${means[0].toLowerCase()}${means.slice(1)}.</span>`).join('')],
    count: items => items.length === 1 ? '1 task' : `${items.length} tasks`,
    row: t => `<div class="full-row" data-task-id="${t.id}"><span class="tl-name"><span class="tl-title">${escapeHtml(t.name)}</span><span class="tl-meta">${escapeHtml([scheduleText(t), helperName(appData, t)].filter(Boolean).join(' · '))}</span></span>${picks(t)}</div>`,
    wire: ({ box }) => box.addEventListener('click', e => {
      const b = e.target.closest('[data-full-pick]'); if (!b) return;
      const line = b.closest('[data-full-task]'); set(findTask(line.dataset.fullTask), b.dataset.fullPick);
      line.querySelectorAll('[data-full-pick]').forEach(x => x.setAttribute('aria-pressed', x === b));
    }),
    onSave: () => commitTaskSettings('Full weeks', appData.tasks.filter(t => draft.has(t.id)).map(t => setFullWeek(clone(t), draft.get(t.id))))
  });
}

/* Who does it (S329, her ask 2026-12-31 7:23 AM): everyone as radio circles under each task, as in Full weeks. Only while Settings >
   Display > Show “Who does it?” is on. A person added here is saved right away, like in Edit task; the picks wait for the check. */
function openWhoList() {
  const draft = new Map(), now = t => doerValue(draft.has(t.id) ? draft.get(t.id) : t.who);
  const picks = t => `<div class="radio-picks who-picks" data-who-task="${t.id}" role="group" aria-label="${escapeHtml(`Who does it: ${t.name}`)}">${doerChoices().map(c => `<button type="button" class="radio-pick" data-who-pick="${escapeHtml(c.value)}" aria-pressed="${c.value === now(t)}">${escapeHtml(c.label)}</button>`).join('')}</div>`;
  return openSettingList({
    title: 'Who does it', changed: () => appData.tasks.some(t => draft.has(t.id) && now(t) !== doerValue(t.who)), none: 'No tasks yet.', foldRight: true,
    sections: () => settingSections(appData, () => true),
    tip: () => ['set-who', 'Pick who does each task. Someone else’s tasks don’t use up your weekly time.'],
    count: items => items.length === 1 ? '1 task' : `${items.length} tasks`,
    row: t => `<div class="full-row" data-task-id="${t.id}"><span class="tl-name"><span class="tl-title">${escapeHtml(t.name)}</span><span class="tl-meta">${escapeHtml(isRepeating(t) ? scheduleText(t) : 'One-time')}</span></span>${picks(t)}</div>`,
    wire: ({ body, box, redraw }) => {
      box.insertAdjacentHTML('beforebegin', `<button type="button" class="add-part who-add" data-who-add>${icon('plus')}<span>Add a person</span></button>`);
      body.querySelector('[data-who-add]').addEventListener('click', () => openPersonDialog(null, redraw));
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-who-pick]'); if (!b) return;
        const line = b.closest('[data-who-task]'), t = findTask(line.dataset.whoTask), to = b.dataset.whoPick;
        if (doerValue(t.who) === to) draft.delete(t.id); else draft.set(t.id, to);
        line.querySelectorAll('[data-who-pick]').forEach(x => x.setAttribute('aria-pressed', x === b));
      });
    },
    onSave: () => commitTaskSettings('Who does it', appData.tasks.filter(t => draft.has(t.id) && now(t) !== doerValue(t.who)).map(t => { const copy = clone(t), who = now(t); if (who) copy.who = who; else delete copy.who; return copy; }))
  });
}

/* Outdoor tasks (O25): planned on a dry day when there is one (js/weather.js). Daily tasks have no other day. */
function openOutdoorList() {
  const draft = new Map();
  return switchList({
    title: 'Outdoor tasks', changed: () => draft.size > 0, none: 'No tasks yet.', what: () => 'Outdoor task',
    tip: () => weatherTown(appData) ? ['set-outdoor', 'Turn on the tasks you do outside. The app plans them away from rain and strong wind when the week has a better day.'] : ['set-outdoor-town', 'Turn on the tasks you do outside. To plan them on dry days, the app also needs your town: open Settings, then Weather.'],
    sections: () => newOnTop(appData, 'outdoor', outdoorFits),
    isOn: t => draft.has(t.id) ? draft.get(t.id) : !!t.outdoor, set: (t, on) => { if (!!t.outdoor === on) draft.delete(t.id); else draft.set(t.id, on); },
    onSave: () => saveAndConfirm('Outdoor tasks', appData.tasks.filter(t => draft.has(t.id)).map(t => { const copy = clone(t); if (draft.get(t.id)) copy.outdoor = true; else delete copy.outdoor; return copy; }), new Set(['outdoor']))
  });
}

/* How long tasks take (S196): minutes typed right in the list, tasks at 0 on top. Where every step has its own minutes the steps have the
   boxes and the task shows their total, as in Edit task. A box left empty keeps the time it had. */
function openTimeList() {
  const typed = new Map(), allTimed = t => stepsOf(t).length > 0 && stepsOf(t).every(p => p.minutes !== null), fieldOf = (t, p) => p ? `${t.id}|${p.id}` : t.id;
  const value = (t, p) => typed.has(fieldOf(t, p)) ? typed.get(fieldOf(t, p)) : String(p ? p.minutes : t.minutes), number = (t, p) => value(t, p) === '' ? (p ? p.minutes : t.minutes) : Number(value(t, p));
  const total = t => t.parts.reduce((sum, p) => sum + number(t, p), 0);
  const box = (t, p) => `<span class="field-row set-time"><input type="number" class="field-input field-number" inputmode="numeric" min="0" max="600" data-set-time="${escapeHtml(fieldOf(t, p))}" value="${escapeHtml(value(t, p))}" aria-label="${escapeHtml(`Minutes: ${t.name}${p ? `, ${p.name}` : ''}`)}"><span class="field-word">min</span></span>`;
  const meta = t => [isRepeating(t) ? scheduleText(t) : 'One-time', t.paused ? 'Paused' : '', helperName(appData, t)].filter(Boolean).join(' · ');
  return openSettingList({
    title: 'How long tasks take', changed: () => appData.tasks.some(t => [null, ...stepsOf(t)].some(p => typed.has(fieldOf(t, p)) && number(t, p) !== (p ? p.minutes : t.minutes))), none: 'No tasks yet.',
    tip: () => ['set-time', 'The app plans your days from these minutes. A task with 0 takes no time from your day.'],
    sections: () => {
      const secs = settingSections(appData, () => true), zero = secs.filter(s => s.key !== 'paused').flatMap(s => s.items).filter(t => !taskMinutes(t)), rest = secs.map(s => ({ ...s, items: s.items.filter(t => !zero.includes(t)) })).filter(s => s.items.length);
      return zero.length ? [{ key: 'zero', name: '0 minutes', items: zero.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })) }, ...rest] : rest;
    },
    count: items => items.length === 1 ? '1 task' : `${items.length} tasks`,
    row: t => `<div class="tl-row" data-task-id="${t.id}"><span class="tl-name"><span class="tl-title">${escapeHtml(t.name)}</span><span class="tl-meta">${escapeHtml(meta(t))}</span></span>${allTimed(t) ? `<span class="set-time-total"${takesTurns(t) ? '>' : ` data-set-total="${t.id}">${total(t)} min`}</span>` : box(t)}</div>
      ${allTimed(t) ? stepsOf(t).map(p => `<div class="tl-row set-step" data-task-id="${t.id}"><span class="tl-name"><span class="tl-title">${escapeHtml(p.name)}</span></span>${box(t, p)}</div>`).join('') : ''}`,
    wire: ({ box: list, body }) => {
      list.addEventListener('input', e => {
        const key = e.target.dataset.setTime; if (!key) return; typed.set(key, e.target.value.trim());
        const t = findTask(key.split('|')[0]), sum = list.querySelector(`[data-set-total="${t.id}"]`); if (sum) sum.textContent = `${total(t)} min`;
      });
      list.addEventListener('focusin', e => { if (e.target.dataset.setTime) e.target.select(); });
      body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.setTime) { e.preventDefault(); e.target.blur(); } });
    },
    onSave: dialog => {
      const edited = [];
      for (const t of appData.tasks) {
        const copy = clone(t);
        if (allTimed(t)) { stepsOf(copy).forEach(p => { const n = number(t, p); if (n !== p.minutes) touch(Object.assign(p, { minutes: n })); }); if (!takesTurns(copy)) copy.minutes = taskMinutes(copy); } else copy.minutes = number(t);
        if (JSON.stringify(copy) === JSON.stringify(t) || (copy.minutes === t.minutes && stepsOf(copy).every((p, i) => p.minutes === stepsOf(t)[i].minutes))) continue;
        delete copy.timedRuns;   // her own number starts the timer's average over, as in Edit task
        try { validateTask(copy, appData.groups); }
        catch (e) { const el = [...dialog.panel.querySelectorAll('[data-set-time]')].find(x => x.dataset.setTime.split('|')[0] === t.id); el?.scrollIntoView({ block: 'center' }); throw Error(`${t.name}: ${e.message}`); }
        edited.push(copy);
      }
      return commitTaskSettings('How long tasks take', edited);
    }
  });
}

/* All links (S198): every link once. Goes with: under the task the others go along with, one row for each that follows it; Doesn’t go with:
   under the task that keeps it. The rows are the Links box's own (js/links.js): a tap opens Edit task, Pause, Done today and Edit link. */
function allLinks(data) {
  const name = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }), tasks = data.tasks.filter(isRepeating).sort(name);
  const by = (kind, keep) => tasks.map(task => ({ task, rows: linkRows(data, task).filter(keep) })).filter(x => x.rows.length).map(x => ({ ...x, kind }));
  return { goes: by('follow', r => r.kind === 'follow'), counts: by('counts', r => r.kind === 'counts'), apart: by('apart', r => r.kind === 'apart' && !r.from) };
}
function openAllLinks() {
  openLinkRow = null; const closed = new Set(); let body;
  const draw = () => {
    if (!body) return;
    const all = allLinks(appData), n = list => list.reduce((sum, x) => sum + x.rows.length, 0), at = body.scrollTop;
    const sec = (key, title, list) => list.length ? masterFold({ key, name: title, count: n(list) === 1 ? '1 link' : `${n(list)} links`, open: !closed.has(key), cls: '', data: `data-set-sec="${key}"`, tap: `data-set-fold="${key}"`, body: `<div class="all-links">${list.map(x => linksBox(x.task, null, x.rows)).join('')}</div>` }) : '';
    body.innerHTML = sec('goes', 'Goes with', all.goes) + sec('counts', 'After a number of times', all.counts) + sec('apart', 'Doesn’t go with', all.apart) || '<p class="empty-note">No links yet. Tap + to link two tasks.</p>'; body.scrollTop = at;
  };
  const add = () => {
    const tasks = appData.tasks.filter(t => isRepeating(t) && t.kind !== 'always' && !t.paused).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    if (tasks.length < 2) { showNote('Linking needs two repeating tasks that aren’t daily.'); return; }
    openChoiceDialog({ title: 'Link which task?', choices: tasks.map(t => ({ value: t.id, label: t.name })), value: null, search: true, onPick: id => { afterDialogClosed(() => {
      const me = findTask(id), rows = linkRows(appData, me); openLinkDialog({ me, rows, canFollow: me.kind === 'turn', onSave: next => commitLinks('Link task', id, rows, next) });
    }); } });
  };
  return openFormDialog({
    title: 'All links', noSave: true, cancelLabel: 'Close', refresh: draw,
    build: b => {
      body = b; b.classList.add('set-list');
      const plus = document.createElement('button'); plus.type = 'button'; plus.className = 'iconbtn group-pick-add'; plus.title = 'Link tasks'; plus.setAttribute('aria-label', 'Link tasks'); plus.innerHTML = icon('plus'); plus.onclick = add;
      b.closest('.form-dialog-panel').append(plus);
      b.addEventListener('click', e => {
        const fold = e.target.closest('[data-set-fold]')?.dataset.setFold; if (fold) { if (!closed.delete(fold)) closed.add(fold); draw(); return; }
        if (e.target.closest('[data-link-act=toggle]')) { handleLinksClick(e); draw(); } else handleLinksClick(e);
      });
      draw();
    }
  });
}

/* Planned together (S205, her ask 2026-12-28 6:22 PM: 'a way to manage grouped tags here, too, like all upstairs tasks being assigned
   together'): every tag with Edit tag's 'Plan these tasks together' as its switch, the only thing a switch means here. The arrow shows
   the tag's tasks; Choose tasks picks them (round circles, a draft until the check). Everything else saves by itself, as in Edit tags. */
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
const settingTask = t => isRepeating(t) || !taskLastDone(t);   // finished one-time tasks stay out, as in the other windows
function openTogetherList() {
  const open = new Set(); let body;
  const draw = () => {
    if (!body) return;
    const tags = [...appData.groups].sort(byName), at = body.scrollTop;
    // A task sits with its first tag that is on, so under another one it says where it goes instead.
    const elsewhere = (g, t) => { const main = g.together && (t.tags || []).includes(g.id) && taskTags(appData, t).find(x => x.together); return main && main.id !== g.id ? `Planned with ${main.name}` : ''; };
    // S297: a tag can be on some of a task's steps only.
    const onSteps = (g, t) => (t.tags || []).includes(g.id) ? '' : `Only ${stepsOf(t).filter(p => (p.tags || []).includes(g.id)).map(p => p.name).join(', ')}`;
    body.innerHTML = `<p class="field-hint" data-set-tip>Tasks with a tag that’s on go on the same day when they can. Set days, exact dates and linked tasks still come first. It starts with your next plan, or tap Re-plan on This Week.</p><div>` + (tags.map(g => {
      const tasks = groupTasks(appData, g.id).filter(settingTask).sort(byName), on = open.has(g.id), name = escapeHtml(g.name);
      return `<div class="tag-row" data-tag-id="${escapeHtml(g.id)}"><div class="tl-row"><input type="checkbox" class="preference-switch" role="switch" data-tag-together${g.together ? ' checked' : ''} aria-label="Plan together: ${name}">
        <button type="button" class="tag-toggle" data-tag-open aria-expanded="${on}"><span class="tl-name"><span class="tl-title">${name}</span><span class="tl-meta">${tasks.length === 1 ? '1 task' : `${tasks.length} tasks`}</span></span>${icon(on ? 'chevronUp' : 'chevronDown')}</button></div>
        ${on ? `<div class="tag-tasks">${tasks.map(t => `<div class="tl-row" data-task-id="${escapeHtml(t.id)}"><button type="button" class="tl-name" data-tag-task><span class="tl-title">${escapeHtml(t.name)}</span><span class="tl-meta">${escapeHtml([isRepeating(t) ? scheduleText(t) : 'One-time', t.paused ? 'Paused' : '', onSteps(g, t), elsewhere(g, t)].filter(Boolean).join(' · '))}</span></button></div>`).join('') || '<p class="section-empty">No tasks with this tag yet.</p>'}
          <div class="tag-tools"><button type="button" class="add-part" data-tag-choose>${icon('pick')}<span>Choose tasks</span></button><button type="button" class="add-part" data-tag-edit>${icon('edit')}<span>Edit tag</span></button></div></div>` : ''}</div>`;
    }).join('') || '<p class="empty-note">No tags yet. Tap + to add one, like Upstairs.</p>') + '</div>';
    dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-set-tip]'), 'set-together'); body.scrollTop = at;
  };
  return openFormDialog({
    title: 'Planned together', noSave: true, cancelLabel: 'Close', refresh: draw,
    build: b => {
      body = b; b.classList.add('set-list');
      const plus = document.createElement('button'); plus.type = 'button'; plus.className = 'iconbtn group-pick-add'; plus.title = 'New tag'; plus.setAttribute('aria-label', 'New tag'); plus.innerHTML = icon('plus');
      // A tag made here starts with the switch on, and goes straight on to picking its tasks.
      plus.onclick = () => openGroupDialog(null, id => { open.add(id); draw(); afterDialogClosed(() => openTagTasks(id)); }, true);
      b.closest('.form-dialog-panel').append(plus);
      b.addEventListener('change', e => {
        if (!e.target.matches('[data-tag-together]')) return;
        const id = e.target.closest('[data-tag-id]').dataset.tagId, on = e.target.checked;
        commitChange(on ? 'Plan together' : 'Plan together off', d => { touch(Object.assign(d.groups.find(g => g.id === id), { together: on })); });
      });
      b.addEventListener('click', e => {
        const id = e.target.closest('[data-tag-id]')?.dataset.tagId; if (!id) return;
        if (e.target.closest('[data-tag-open]')) { if (!open.delete(id)) open.add(id); draw(); }
        else if (e.target.closest('[data-tag-choose]')) openTagTasks(id);
        else if (e.target.closest('[data-tag-edit]')) openGroupDialog(findGroup(id));
        else if (e.target.closest('[data-tag-task]')) openTaskDialog(findTask(e.target.closest('[data-task-id]').dataset.taskId));
      });
      draw();
    }
  });
}
// Which tasks have a tag, picked from all of them.
function openTagTasks(tagId) {
  const tag = findGroup(tagId); if (!tag) return null;
  const has = t => (t.tags || []).includes(tagId), picked = new Set(appData.tasks.filter(has).map(t => t.id)), attrs = (ids, on) => `data-tag-pickall="${escapeHtml(ids)}" data-on="${on}"`;
  const sections = () => settingSections(appData, () => true);
  return openSettingList({
    title: `Tasks in ${tag.name}`, none: 'No tasks yet.', sections,
    count: items => `${items.filter(t => picked.has(t.id)).length} of ${items.length} selected`,
    tools: s => pickAllHtml(s.items.map(t => t.id), picked, `${s.name} tasks`, attrs),
    row: t => `<label class="tl-row${picked.has(t.id) ? ' selected' : ''}" data-task-id="${escapeHtml(t.id)}"><input type="checkbox" class="pick-check tl-check" data-tag-pick="${escapeHtml(t.id)}"${picked.has(t.id) ? ' checked' : ''}><span class="tl-name"><span class="tl-title">${escapeHtml(t.name)}</span><span class="tl-meta">${escapeHtml(isRepeating(t) ? scheduleText(t) : 'One-time')}</span></span></label>`,
    wire: ({ box, redraw }) => {
      const mark = (id, on) => on ? picked.add(id) : picked.delete(id);
      box.addEventListener('change', e => { const id = e.target.dataset.tagPick; if (id) { mark(id, e.target.checked); redraw(); } });
      box.addEventListener('click', e => { const all = e.target.closest('[data-tag-pickall]'); if (all) { all.dataset.tagPickall.split(' ').forEach(id => mark(id, !!all.dataset.on)); redraw(); } });
    },
    onSave: () => {
      const changed = appData.tasks.filter(t => has(t) !== picked.has(t.id)).map(t => t.id); if (!changed.length || !findGroup(tagId)) return true;
      const ok = commitChange('Tasks in a tag', d => { for (const t of d.tasks) if (changed.includes(t.id)) touch(Object.assign(t, { tags: has(t) ? t.tags.filter(x => x !== tagId) : [...(t.tags || []), tagId] })); });
      return ok;
    }
  });
}
