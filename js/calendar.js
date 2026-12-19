/* Plan ahead (D12): the calendar button by the This Week title opens it, like Meal Rotation's Plan ahead button.
   Step one (O11, her go 2026-12-18 23:15): dated reminders and busy days.
   Step two (O12, built overnight 2026-12-19 on her "work on things we've discussed"): trips and company.

   Event shape (data.events):
   { id, kind ('reminder' | 'busy' | 'trip' | 'company'), name, date ('YYYY-MM-DD'; first day; for a yearly reminder, the first year),
     endDate (trips and company: last day), yearly (reminders: true = every year on that day), busy (busy days: 60 | 120 | 240 | 'day'),
     done (reminders: { day of the reminder: day ticked }; trips and company: { 'prep:<prep id>': day ticked }),
     extraPrep (trips: [{ id, name, minutes, daysBefore }] added for this trip only, e.g. Arrange cover), changedAt }
   Prep lists (data.prepLists, one record per kind, her answers 2026-12-18 23:12-23:15):
   { id, kind ('trip' | 'company'), prep: [{ id, name, minutes, daysBefore }] (the same every time, editable),
     keep: [task ids] (company: Every day tasks that stay on and other tasks that never move; trip: tasks that can't wait
     while she's away, offered as an Arrange cover task when she adds a trip), changedAt }
   Reminders show on their day and can be ticked off; one not ticked keeps showing on Today for a week.
   Busy days count as already full when tasks are spread over the week, so fewer land there (All day: none).
   Trip days get nothing planned, Every day tasks included; company days are lighter and show only the Every day tasks
   she picked. Prep tasks show on their day (days before the start); one not ticked waits on Today until the start.
   The plain functions come first; the dialogs follow. */
const BUSY_CHOICES = [[60, 'About 1 hour'], [120, 'About 2 hours'], [240, 'Half day'], ['day', 'All day']];
const REMINDER_WAIT_DAYS = 7;
const COMPANY_LOAD = 120;   // a company day counts as this many minutes already taken (lighter, not empty)
const RANGE_KINDS = ['trip', 'company'];
// Starter prep lists (fixed ids so ticks stay put); she edits them freely.
const STARTER_PREP = {
  trip: [{ id: 'trip-car', name: 'Get the car tuned up', minutes: 60, daysBefore: 14 }, { id: 'trip-mail', name: 'Ask someone to take in the mail', minutes: 10, daysBefore: 7 },
    { id: 'trip-laundry', name: 'Do the laundry for the trip', minutes: 30, daysBefore: 3 }, { id: 'trip-pack', name: 'Pack', minutes: 60, daysBefore: 1 }],
  company: [{ id: 'company-meals', name: 'Plan the meals', minutes: 20, daysBefore: 4 }, { id: 'company-groceries', name: 'Shop for the visit', minutes: 45, daysBefore: 2 },
    { id: 'company-guest-room', name: 'Prepare the guest room', minutes: 30, daysBefore: 1 }]
};
function prepListFor(data, kind) {
  return (data.prepLists || []).find(l => l.kind === kind) || { id: null, kind, prep: STARTER_PREP[kind].map(x => ({ ...x })), keep: [], changedAt: 0 };
}
function isRange(event) { return RANGE_KINDS.includes(event.kind); }
function rangeEnd(event) { return isRange(event) && event.endDate && event.endDate >= event.date ? event.endDate : event.date; }
function rangeOn(data, date, kind) { return (data.events || []).find(e => e.kind === kind && date >= e.date && date <= rangeEnd(e)) || null; }
function isTripDay(data, date) { return !!rangeOn(data, date, 'trip'); }
// The prep tasks of a trip or company visit, each with its day (never before the event was planned is fine: it waits on Today).
function prepItems(data, event) {
  const list = [...prepListFor(data, event.kind).prep, ...(event.extraPrep || [])];
  return list.map(p => ({ prep: p, date: addDays(event.date, -Math.max(0, Number(p.daysBefore) || 0)), done: !!event.done?.[`prep:${p.id}`] }));
}

function isLeapYear(y) { return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0); }
// A yearly date in another year (Feb 29 falls on Feb 28 when there is no Feb 29).
function dateInYear(first, year) { const md = first.slice(5); return md === '02-29' && !isLeapYear(year) ? `${year}-02-28` : `${year}-${md}`; }
function occursOn(event, date) {
  if (date < event.date) return false;
  if (isRange(event)) return date <= rangeEnd(event);
  return event.kind === 'reminder' && event.yearly ? dateInYear(event.date, Number(date.slice(0, 4))) === date : date === event.date;
}
function eventsOn(data, date) { return (data.events || []).filter(e => occursOn(e, date)); }
// Minutes a day is already taken: busy events (All day = Infinity), a trip (Infinity), company, and prep tasks due that day.
function busyMinutesOn(data, date) {
  let n = 0;
  for (const e of eventsOn(data, date)) n += e.kind === 'busy' ? (e.busy === 'day' ? Infinity : Number(e.busy) || 0) : e.kind === 'trip' ? Infinity : e.kind === 'company' ? COMPANY_LOAD : 0;
  for (const e of data.events || []) if (isRange(e)) for (const x of prepItems(data, e)) if (x.date === date && !x.done) n += Number(x.prep.minutes) || 0;
  return n;
}
// The next day an event shows, from `from` on (null when it is over).
function nextOccurrence(event, from) {
  if (isRange(event)) return rangeEnd(event) >= from ? (event.date >= from ? event.date : from) : null;
  if (!(event.kind === 'reminder' && event.yearly)) return event.date >= from ? event.date : null;
  for (let y = Number(from.slice(0, 4)); ; y++) { const d = dateInYear(event.date, y); if (d >= from && d >= event.date) return d; }
}
function upcomingEvents(data, from, limit = 12) {
  return (data.events || []).map(e => ({ event: e, date: nextOccurrence(e, from) })).filter(x => x.date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.event.name.localeCompare(b.event.name)).slice(0, limit);
}
/* What a day card shows from the calendar: reminders (tick rows) and busy days (plain lines).
   On Today, reminders from the last week that are not ticked wait there too (nothing is counted). */
function calendarItemsFor(data, date, today) {
  const out = [];
  for (const e of data.events || []) {
    if (e.kind === 'busy' || isRange(e)) { if (occursOn(e, date)) out.push({ event: e, date, busy: true }); }
    if (isRange(e)) {
      for (const x of prepItems(data, e)) {
        if (x.date === date || (date === today && x.date < today && today <= e.date && (!x.done || e.done[`prep:${x.prep.id}`] === today)))
          out.push({ event: e, date: x.date, prep: x.prep, done: x.done });
      }
      continue;
    }
    if (e.kind === 'busy') continue;
    if (occursOn(e, date)) out.push({ event: e, date, done: !!e.done?.[date] });
    else if (date === today) {
      for (let k = 1; k <= REMINDER_WAIT_DAYS; k++) {
        const d = addDays(today, -k);
        if (occursOn(e, d) && (!e.done?.[d] || e.done[d] === today)) { out.push({ event: e, date: d, done: !!e.done?.[d] }); break; }
      }
    }
  }
  return out.sort((a, b) => (a.busy ? 0 : 1) - (b.busy ? 0 : 1) || a.date.localeCompare(b.date));
}
function rangeDays(event) { return daysBetween(event.date, rangeEnd(event)) + 1; }
function busyText(event) {
  if (event.kind === 'trip') return 'Away';
  if (event.kind === 'company') return 'Company';
  return event.busy === 'day' ? 'All day' : (BUSY_CHOICES.find(([v]) => v === Number(event.busy))?.[1] || '');
}
function eventTag(event) {
  if (isRange(event)) { const n = rangeDays(event); return `${event.kind === 'trip' ? 'Trip' : 'Company'} · ${n === 1 ? '1 day' : `${n} days`}`; }
  return event.kind === 'busy' ? `Busy · ${busyText(event).toLowerCase()}` : event.yearly ? 'Reminder · every year' : 'Reminder';
}
const KIND_LABEL = { reminder: 'Reminder', busy: 'Busy', trip: 'Trip', company: 'Company' };
// Every day tasks shown on a day: none on a trip day, only her picked ones while company is here.
function everyDayFilter(data, date) {
  if (isTripDay(data, date)) return () => false;
  if (rangeOn(data, date, 'company')) { const keep = new Set(prepListFor(data, 'company').keep); return t => keep.has(t.id); }
  return () => true;
}

/* After a busy day is added in the current week, planned tasks on it move to lighter days, biggest first,
   while that evens things out. Set-day tasks, scheduled one-time tasks, done ones and tasks that come up more
   than once a week stay where they are. Returns how many moved. Used inside commitChange. */
function easeBusyDays(data, today) {
  const week = data.week; if (!week) return 0;
  const todayIdx = daysBetween(week.weekStart, today); if (todayIdx > 6) return 0;
  const days = [0, 1, 2, 3, 4, 5, 6].filter(d => d >= todayIdx), dateOf = d => addDays(week.weekStart, d);
  const live = week.entries.filter(e => !e.done && !e.skipped && entryTask(data, e));
  const load = Array(7).fill(0);
  days.forEach(d => { const b = busyMinutesOn(data, dateOf(d)); load[d] = b === Infinity ? 1e9 : b; });
  live.forEach(e => { load[e.day] += entryMinutes(data, e); });
  let moved = 0;
  const companyKeep = new Set(prepListFor(data, 'company').keep);
  for (const d of days) {
    if (!busyMinutesOn(data, dateOf(d))) continue;
    // Away: tasks that can't move to another day this week are left for next time (Not this week, undoable).
    if (isTripDay(data, dateOf(d))) live.filter(e => e.day === d && (e.oneTime || entryTask(data, e).kind === 'pinned' || rhythmDays(entryTask(data, e)) < 7)).forEach(e => { if (e.oneTime) return; e.skipped = true; touch(e); moved++; });
    const company = !!rangeOn(data, dateOf(d), 'company');
    const movable = live.filter(e => e.day === d && !e.skipped && !e.oneTime && entryTask(data, e).kind !== 'pinned' && rhythmDays(entryTask(data, e)) >= 7 && !(company && companyKeep.has(e.taskId)))
      .sort((a, b) => entryMinutes(data, b) - entryMinutes(data, a));
    for (const e of movable) {
      const m = entryMinutes(data, e);
      let best = null;
      for (const t of days) if (t !== d && !isTripDay(data, dateOf(t)) && allowedOn(entryTask(data, e), weekdayOf(dateOf(t))) && (best === null || load[t] < load[best])) best = t;
      if (best === null || load[best] + m >= load[d]) continue;
      load[d] -= m; load[best] += m; e.day = best; touch(e); moved++;
    }
  }
  return moved;
}

/* ---------- dialogs ---------- */
function eventDateText(date, today = todayString()) {
  const d = parseDate(date);
  return `${WEEKDAYS[weekdayOf(date)].slice(0, 3)}, ${MONTHS[d.getMonth()]} ${d.getDate()}${date.slice(0, 4) !== today.slice(0, 4) ? ', ' + date.slice(0, 4) : ''}`;
}
/* Month calendar, copied from Meal Rotation's plan date pop-up (openPlanDatePopup, .plan-ahead-cal-*):
   arrows and month name, M-S, round day buttons; today outlined, days with something underlined,
   the picked day filled green. Days before today can't be picked. */
function drawMonth(el, state, minDate = null) {
  const today = todayString(), first = parseDate(state.month), y = first.getFullYear(), m = first.getMonth(), floor = minDate && minDate > today ? minDate : today;
  const min = parseDate(today.slice(0, 8) + '01');
  let html = `<div class="cal-head"><button type="button" class="iconbtn" data-cal="prev" aria-label="Previous month"${first <= min ? ' disabled' : ''}>${icon('chevronLeft')}</button>
    <strong>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
    <button type="button" class="iconbtn" data-cal="next" aria-label="Next month">${icon('chevronRight')}</button></div><div class="cal-grid">`;
  html += ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(n => `<span class="cal-dow">${n}</span>`).join('');
  html += '<span></span>'.repeat((first.getDay() + 6) % 7);
  for (let n = 1, days = new Date(y, m + 1, 0).getDate(); n <= days; n++) {
    const date = localDateString(new Date(y, m, n)), marked = state.marked?.(date);
    html += `<button type="button" class="cal-day${date === today ? ' is-today' : ''}${marked ? ' has-event' : ''}" data-date="${date}" aria-pressed="${state.selected === date}"${date < floor ? ' disabled' : ''} aria-label="${escapeHtml(eventDateText(date))}${marked ? ', has plans' : ''}">${n}</button>`;
  }
  el.innerHTML = html + '</div>';
}
function wireMonth(el, state, redraw) {
  el.addEventListener('click', event => {
    const nav = event.target.closest('[data-cal]'), day = event.target.closest('[data-date]');
    if (nav && !nav.disabled) { const d = parseDate(state.month); d.setMonth(d.getMonth() + (nav.dataset.cal === 'next' ? 1 : -1)); state.month = localDateString(d); redraw(); }
    else if (day && !day.disabled) { state.selected = day.dataset.date; redraw(); state.onSelect?.(day.dataset.date); }
  });
}
function monthOf(date) { return date.slice(0, 8) + '01'; }

// Plan ahead: the month, the picked day's plans with Add, and what's coming up.
function openPlanAhead(start = todayString()) {
  const state = { month: monthOf(start), selected: start, marked: date => eventsOn(appData, date).length > 0 };
  let body;
  const when = (e, date) => isRange(e) ? `${eventDateText(e.date)} – ${eventDateText(rangeEnd(e))}` : eventDateText(date);
  const row = (e, date, showDate) => `<button type="button" class="cal-event" data-event-id="${e.id}">
      ${showDate ? `<span class="cal-event-date">${escapeHtml(when(e, date))}</span>` : ''}<span class="cal-event-name">${escapeHtml(e.name)}</span><span class="cal-event-tag">${escapeHtml(eventTag(e))}</span></button>`;
  const draw = () => {
    const today = todayString(), on = eventsOn(appData, state.selected), coming = upcomingEvents(appData, today);
    drawMonth(body.querySelector('[data-month]'), state);
    body.querySelector('[data-day-plans]').innerHTML = `<p class="days-group-label">${escapeHtml(state.selected === today ? 'Today' : eventDateText(state.selected))}</p>
      ${on.map(e => row(e, state.selected, isRange(e))).join('') || '<p class="cal-none">Nothing on this day.</p>'}
      <button type="button" class="add-part" data-action="add-event">${icon('plus')}<span>Add to this day</span></button>`;
    body.querySelector('[data-coming]').innerHTML = coming.length ? `<p class="days-group-label">Coming up</p>${coming.map(x => row(x.event, x.date, true)).join('')}` : '';
  };
  const dialog = openFormDialog({
    title: 'Plan ahead', noSave: true,
    build: b => {
      body = b;
      b.innerHTML = '<div class="cal-month" data-month></div><div class="cal-section" data-day-plans></div><div class="cal-section" data-coming></div>';
      wireMonth(b.querySelector('[data-month]'), state, draw);
      b.addEventListener('click', event => {
        if (event.target.closest('[data-action=add-event]')) openEventDialog(null, state.selected, draw);
        const open = event.target.closest('[data-event-id]');
        if (open) openEventDialog(appData.events.find(e => e.id === open.dataset.eventId), null, draw);
      });
      draw();
    },
    onSave: () => true
  });
  return dialog;
}

const KIND_CHOICES = [['reminder', 'Reminder'], ['busy', 'Busy day'], ['trip', 'Trip'], ['company', 'Company']];
const KIND_HINTS = {
  reminder: 'Shows on its day. Tick it off on Today.',
  busy: 'Fewer tasks get planned on this day.',
  trip: 'Nothing gets planned while you’re away. Your trip prep tasks go on the days before.',
  company: 'Lighter days while they’re here, with only the daily tasks you pick. Your company prep tasks go on the days before.'
};
const KIND_PLACEHOLDER = { reminder: 'What to do, like Reserve camping spots', busy: 'What’s on, like Doctor appointment', trip: 'Where to, like Lake Tahoe', company: 'Who’s coming, like Grandma' };
const KIND_TITLE = { reminder: 'Edit reminder', busy: 'Edit busy day', trip: 'Edit trip', company: 'Edit company visit' };

// New or edit: name, kind (one tap), date or dates, then Every year, how busy, or the prep list.
function openEventDialog(event, date, after = null) {
  const draft = event ? { ...event, endDate: event.endDate || event.date } : { kind: 'reminder', name: '', date, endDate: date, yearly: false, busy: 120 };
  const dateButton = (field, value, label) => `<button type="button" class="field-input field-picker" data-field="${field}" aria-label="${label}: ${escapeHtml(eventDateText(value))}"><span class="field-picker-text">${escapeHtml(eventDateText(value))}</span>${icon('week')}</button>`;
  const dialog = openFormDialog({
    title: event ? KIND_TITLE[event.kind] : 'Add to the calendar', deleteLabel: 'Delete',
    build: body => {
      const draw = () => {
        const name = body.querySelector('[data-field=name]')?.value ?? draft.name, range = RANGE_KINDS.includes(draft.kind);
        const list = range ? prepListFor(appData, draft.kind) : null;
        const prepText = list ? [...list.prep, ...(draft.extraPrep || [])].map(p => `${p.name} (${p.daysBefore === 1 ? '1 day' : `${p.daysBefore} days`} before)`).join(', ') : '';
        body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Name" placeholder="${KIND_PLACEHOLDER[draft.kind]}" value="${escapeHtml(name)}">
          <div class="field"><span class="field-label">Kind</span><div class="quick-choices kind-choices">${KIND_CHOICES.map(([k, t]) => `<button type="button" class="week-nudge" data-kind="${k}" aria-pressed="${draft.kind === k}">${t}</button>`).join('')}</div>
            <p class="field-hint">${KIND_HINTS[draft.kind]}</p></div>
          ${range
            ? `<div class="cal-dates"><div class="field"><span class="field-label">From</span>${dateButton('date', draft.date, 'From')}</div><div class="field"><span class="field-label">To</span>${dateButton('endDate', draft.endDate, 'To')}</div></div>`
            : `<div class="field"><span class="field-label">Date</span>${dateButton('date', draft.date, 'Date')}</div>`}
          ${draft.kind === 'busy'
            ? `<div class="field"><span class="field-label">How busy</span><div class="quick-choices">${BUSY_CHOICES.map(([v, t]) => `<button type="button" class="week-nudge" data-busy="${v}" aria-pressed="${String(draft.busy) === String(v)}">${t}</button>`).join('')}</div></div>`
            : draft.kind === 'reminder'
            ? `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="yearly"${draft.yearly ? ' checked' : ''}><span>Every year</span></label>`
            : `<div class="field"><span class="field-label">Before ${draft.kind === 'trip' ? 'each trip' : 'company comes'}</span><p class="field-hint cal-prep-summary">${escapeHtml(prepText || 'No prep tasks yet.')}</p>
                <button type="button" class="add-part" data-action="edit-prep">${icon('edit')}<span>Edit the ${draft.kind === 'trip' ? 'trip' : 'company'} list</span></button></div>`}`;
      };
      const keepName = () => { draft.name = body.querySelector('[data-field=name]').value; };
      body.addEventListener('click', e => {
        const kind = e.target.closest('[data-kind]'), busy = e.target.closest('[data-busy]'), dateField = e.target.closest('[data-field=date],[data-field=endDate]');
        if (kind) { keepName(); draft.kind = kind.dataset.kind; if (draft.endDate < draft.date) draft.endDate = draft.date; draw(); }
        else if (busy) { draft.busy = busy.dataset.busy === 'day' ? 'day' : Number(busy.dataset.busy); body.querySelectorAll('[data-busy]').forEach(b => b.setAttribute('aria-pressed', String(b === busy))); }
        else if (dateField) {
          keepName(); const field = dateField.dataset.field, length = Math.max(0, daysBetween(draft.date, draft.endDate));
          openDatePicker(draft[field], picked => {
            draft[field] = picked;
            // A trip keeps its length when the first day moves; the last day is never before the first.
            if (field === 'date') draft.endDate = addDays(picked, length);
            if (draft.endDate < draft.date) draft.endDate = draft.date;
            draw();
          }, field === 'endDate' ? draft.date : null);
        } else if (e.target.closest('[data-action=edit-prep]')) { keepName(); openPrepListDialog(draft.kind, draw); }
      });
      body.addEventListener('change', e => { if (e.target.matches('[data-field=yearly]')) draft.yearly = e.target.checked; });
      draw();
    },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim(), today = todayString(), range = RANGE_KINDS.includes(draft.kind);
      if (!name) throw Error({ busy: 'Give it a name, like Doctor appointment.', trip: 'Give the trip a name, like Lake Tahoe.', company: 'Say who’s coming, like Grandma.' }[draft.kind] || 'Give the reminder a name.');
      if (!event && (range ? draft.endDate : draft.date) < today) throw Error('Pick a day from today on.');
      const fields = draft.kind === 'busy' ? { kind: 'busy', name, date: draft.date, busy: draft.busy, yearly: false, endDate: null }
        : range ? { kind: draft.kind, name, date: draft.date, endDate: draft.endDate, yearly: false, busy: null }
        : { kind: 'reminder', name, date: draft.date, yearly: !!draft.yearly, busy: null, endDate: null };
      let moved = 0, savedId = event?.id;
      const ok = commitChange(event ? 'Edit plan' : 'Add plan', d => {
        if (!Array.isArray(d.events)) d.events = [];
        const target = event ? d.events.find(x => x.id === event.id) : null;
        if (target) touch(Object.assign(target, fields));
        else { const e = touch({ id: newId(), ...fields, done: {} }); d.events.push(e); savedId = e.id; }
        if (fields.kind !== 'reminder') moved = easeBusyDays(d, today);
      });
      if (!ok) return false;
      after?.();
      afterDialogClosed(() => {
        // Her ask 2026-12-18 23:15: adding a trip asks about arranging cover for the tasks that can't wait.
        if (!event && fields.kind === 'trip' && offerCover(savedId, after)) return;
        showUndoToast(moved ? `${name} saved. ${moved === 1 ? '1 task moved' : `${moved} tasks moved`} off ${range && rangeDays(fields) > 1 ? 'those days' : 'that day'}.` : `${name} saved`);
      });
      return true;
    },
    onDelete: event ? () => {
      if (!commitChange('Delete plan', d => { d.events = d.events.filter(x => x.id !== event.id); })) return false;
      after?.(); afterDialogClosed(() => showUndoToast(`${event.name} deleted`)); return true;
    } : null
  });
  return dialog;
}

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
      if (ok) afterDialogClosed(() => showUndoToast('Arrange cover added'));
      return ok;
    }
  });
  return true;
}

/* The trip or company list: prep tasks (name, days before, minutes; the same every time) and the tasks that
   keep going (company: Every day tasks that stay on, other tasks that never move; trip: tasks that can't wait). */
function openPrepListDialog(kind, after = null) {
  const list = prepListFor(appData, kind), draft = { prep: list.prep.map(p => ({ ...p })), keep: new Set(list.keep) };
  let readRows = () => {};
  const tasks = appData.tasks.filter(t => !t.paused && isWeeklyGroup(appData.groups.find(g => g.id === t.groupId)))
    .sort((a, b) => (b.kind === 'always') - (a.kind === 'always') || a.name.localeCompare(b.name));
  const dialog = openFormDialog({
    title: kind === 'trip' ? 'Trip list' : 'Company list',
    build: body => {
      const read = () => body.querySelectorAll('.prep-row').forEach(row => {
        const p = draft.prep[Number(row.dataset.index)];
        p.name = row.querySelector('[data-prep=name]').value;
        p.daysBefore = Number(row.querySelector('[data-prep=days]').value);
        const m = row.querySelector('[data-prep=minutes]').value.trim(); p.minutes = m === '' ? null : Number(m);
      });
      const draw = () => {
        body.innerHTML = `<div class="field"><span class="field-label">Prep tasks</span><p class="field-hint">Days before the ${kind === 'trip' ? 'trip' : 'visit'} starts, and minutes.</p>
          <div class="parts-list prep-list">${draft.prep.map((p, i) => `<div class="prep-row" data-index="${i}">
            <input type="text" class="field-input" data-prep="name" aria-label="Prep task ${i + 1} name" placeholder="Prep task" value="${escapeHtml(p.name)}">
            <div class="prep-row-numbers"><input type="number" class="field-input field-number" data-prep="days" inputmode="numeric" min="0" max="90" aria-label="Prep task ${i + 1}: days before" value="${p.daysBefore}"><span class="field-word">days before</span>
            <input type="number" class="field-input field-number" data-prep="minutes" inputmode="numeric" min="1" max="600" aria-label="Prep task ${i + 1} minutes (optional)" placeholder="–" value="${p.minutes ?? ''}"><span class="field-word">min</span>
            <button type="button" class="iconbtn" data-action="remove-prep" title="Remove prep task" aria-label="Remove prep task ${i + 1}">${icon('close')}</button></div></div>`).join('')}</div>
          <button type="button" class="add-part" data-action="add-prep">${icon('plus')}<span>Add prep task</span></button></div>
          <div class="field"><span class="field-label">${kind === 'trip' ? 'Can’t wait while you’re away' : 'Keep doing while company is here'}</span>
          <p class="field-hint">${kind === 'trip' ? 'When you add a trip, you’ll be asked whether to add a task to arrange cover for these.' : 'Daily tasks that stay on, and other tasks that never move off those days.'}</p>
          <div class="keep-list">${tasks.map(t => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-keep="${t.id}"${draft.keep.has(t.id) ? ' checked' : ''}><span>${escapeHtml(t.name)}${t.kind === 'always' ? ' <small class="keep-note">Every day</small>' : ''}</span></label>`).join('') || '<p class="cal-none">No tasks yet.</p>'}</div></div>`;
      };
      body.addEventListener('click', e => {
        const b = e.target.closest('[data-action]'); if (!b) return;
        read();
        if (b.dataset.action === 'add-prep') { draft.prep.push({ id: newId(), name: '', minutes: null, daysBefore: 1 }); draw(); body.querySelector(`.prep-row[data-index="${draft.prep.length - 1}"] [data-prep=name]`).focus(); }
        else if (b.dataset.action === 'remove-prep') { draft.prep.splice(Number(b.closest('.prep-row').dataset.index), 1); draw(); }
      });
      body.addEventListener('change', e => { const k = e.target.closest('[data-keep]'); if (k) k.checked ? draft.keep.add(k.dataset.keep) : draft.keep.delete(k.dataset.keep); });
      readRows = read;
      draw();
    },
    onSave: () => {
      readRows();
      const prep = draft.prep.map(p => ({ ...p, name: p.name.trim() })).filter(p => p.name);
      if (prep.some(p => !Number.isInteger(p.daysBefore) || p.daysBefore < 0 || p.daysBefore > 90)) throw Error('Days before is a whole number from 0 to 90.');
      if (prep.some(p => p.minutes !== null && !(p.minutes >= 1 && p.minutes <= 600))) throw Error('Minutes go from 1 to 600, or leave them empty.');
      const keep = tasks.map(t => t.id).filter(id => draft.keep.has(id));
      const ok = commitChange(kind === 'trip' ? 'Trip list' : 'Company list', d => {
        if (!Array.isArray(d.prepLists)) d.prepLists = [];
        let rec = d.prepLists.find(l => l.kind === kind);
        if (!rec) { rec = { id: newId(), kind }; d.prepLists.push(rec); }
        touch(Object.assign(rec, { prep, keep }));
      });
      if (ok) after?.();
      return ok;
    }
  });
  return dialog;
}

function openDatePicker(value, onPick, min = null) {
  const state = { month: monthOf(value), selected: value };
  const dialog = openFormDialog({
    title: 'Choose date', saveLabel: 'Use this date',
    build: body => {
      body.innerHTML = '<div class="cal-month" data-month></div>';
      const el = body.querySelector('[data-month]'), redraw = () => drawMonth(el, state, min);
      wireMonth(el, state, redraw); redraw();
    },
    onSave: () => { onPick(state.selected); }
  });
  return dialog;
}

// Ticking a reminder on Today (key r:<eventId>|<its day>); unticking takes it back.
function setReminderDone(key, done) {
  const [id, date] = key.split('|'), today = todayString();
  commitChange(done ? 'Reminder done' : 'Reminder not done', d => {
    const e = d.events.find(x => x.id === id); if (!e) return;
    e.done = { ...(e.done || {}) };
    if (done) e.done[date] = today; else delete e.done[date];
    // Keep a year of ticks.
    for (const k of Object.keys(e.done)) if (k < addDays(today, -400)) delete e.done[k];
    touch(e);
  });
}
// Ticking a prep task (key q:<eventId>|<prep id>).
function setPrepDone(key, done) {
  const [id, prepId] = key.split('|'), today = todayString();
  commitChange(done ? 'Prep done' : 'Prep not done', d => {
    const e = d.events.find(x => x.id === id); if (!e) return;
    e.done = { ...(e.done || {}) };
    if (done) e.done[`prep:${prepId}`] = today; else delete e.done[`prep:${prepId}`];
    touch(e);
  });
}
