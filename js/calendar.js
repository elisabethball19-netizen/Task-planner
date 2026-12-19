/* Plan ahead (O11, step one of D12; her go 2026-12-18 23:15): dated reminders and busy days.
   The calendar button by the This Week title opens it, like Meal Rotation's Plan ahead button.

   Event shape (data.events):
   { id, kind ('reminder' | 'busy'), name, date ('YYYY-MM-DD'; for a yearly reminder, the first year it shows),
     yearly (reminders: true = every year on that day), busy (busy days: 60 | 120 | 240 | 'day'),
     done (reminders: { 'YYYY-MM-DD' of the reminder's day: 'YYYY-MM-DD' it was ticked }), changedAt }
   Reminders show on their day and can be ticked off; one not ticked keeps showing on Today for a week.
   Busy days count as already full when tasks are spread over the week, so fewer land there (All day: none).
   The plain functions come first; the dialogs follow. */
const BUSY_CHOICES = [[60, 'About 1 hour'], [120, 'About 2 hours'], [240, 'Half day'], ['day', 'All day']];
const REMINDER_WAIT_DAYS = 7;

function isLeapYear(y) { return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0); }
// A yearly date in another year (Feb 29 falls on Feb 28 when there is no Feb 29).
function dateInYear(first, year) { const md = first.slice(5); return md === '02-29' && !isLeapYear(year) ? `${year}-02-28` : `${year}-${md}`; }
function occursOn(event, date) {
  if (date < event.date) return false;
  return event.kind === 'reminder' && event.yearly ? dateInYear(event.date, Number(date.slice(0, 4))) === date : date === event.date;
}
function eventsOn(data, date) { return (data.events || []).filter(e => occursOn(e, date)); }
// Minutes a day is already taken by busy events (All day = Infinity).
function busyMinutesOn(data, date) {
  return eventsOn(data, date).filter(e => e.kind === 'busy').reduce((n, e) => n + (e.busy === 'day' ? Infinity : Number(e.busy) || 0), 0);
}
// The next day an event shows, from `from` on (null when it is over).
function nextOccurrence(event, from) {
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
    if (e.kind === 'busy') { if (occursOn(e, date)) out.push({ event: e, date, busy: true }); continue; }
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
function busyText(event) { return event.busy === 'day' ? 'All day' : (BUSY_CHOICES.find(([v]) => v === Number(event.busy))?.[1] || ''); }
function eventTag(event) { return event.kind === 'busy' ? `Busy · ${busyText(event).toLowerCase()}` : event.yearly ? 'Reminder · every year' : 'Reminder'; }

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
  for (const d of days) {
    if (!busyMinutesOn(data, dateOf(d))) continue;
    const movable = live.filter(e => e.day === d && !e.oneTime && entryTask(data, e).kind !== 'pinned' && rhythmDays(entryTask(data, e)) >= 7)
      .sort((a, b) => entryMinutes(data, b) - entryMinutes(data, a));
    for (const e of movable) {
      const m = entryMinutes(data, e);
      let best = null;
      for (const t of days) if (t !== d && (best === null || load[t] < load[best])) best = t;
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
function drawMonth(el, state) {
  const today = todayString(), first = parseDate(state.month), y = first.getFullYear(), m = first.getMonth();
  const min = parseDate(today.slice(0, 8) + '01');
  let html = `<div class="cal-head"><button type="button" class="iconbtn" data-cal="prev" aria-label="Previous month"${first <= min ? ' disabled' : ''}>${icon('chevronLeft')}</button>
    <strong>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
    <button type="button" class="iconbtn" data-cal="next" aria-label="Next month">${icon('chevronRight')}</button></div><div class="cal-grid">`;
  html += ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(n => `<span class="cal-dow">${n}</span>`).join('');
  html += '<span></span>'.repeat((first.getDay() + 6) % 7);
  for (let n = 1, days = new Date(y, m + 1, 0).getDate(); n <= days; n++) {
    const date = localDateString(new Date(y, m, n)), marked = state.marked?.(date);
    html += `<button type="button" class="cal-day${date === today ? ' is-today' : ''}${marked ? ' has-event' : ''}" data-date="${date}" aria-pressed="${state.selected === date}"${date < today ? ' disabled' : ''} aria-label="${escapeHtml(eventDateText(date))}${marked ? ', has plans' : ''}">${n}</button>`;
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
  const row = (e, date, showDate) => `<button type="button" class="cal-event" data-event-id="${e.id}">
      ${showDate ? `<span class="cal-event-date">${escapeHtml(eventDateText(date))}</span>` : ''}<span class="cal-event-name">${escapeHtml(e.name)}</span><span class="cal-event-tag">${escapeHtml(eventTag(e))}</span></button>`;
  const draw = () => {
    const today = todayString(), on = eventsOn(appData, state.selected), coming = upcomingEvents(appData, today);
    drawMonth(body.querySelector('[data-month]'), state);
    body.querySelector('[data-day-plans]').innerHTML = `<p class="days-group-label">${escapeHtml(state.selected === today ? 'Today' : eventDateText(state.selected))}</p>
      ${on.map(e => row(e, state.selected, false)).join('') || '<p class="cal-none">Nothing on this day.</p>'}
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

// New or edit: name, Reminder / Busy day (one tap), date, Every year or how busy.
function openEventDialog(event, date, after = null) {
  const draft = event ? { ...event } : { kind: 'reminder', name: '', date, yearly: false, busy: 120 };
  const dialog = openFormDialog({
    title: event ? (event.kind === 'busy' ? 'Edit busy day' : 'Edit reminder') : 'Add to the calendar', deleteLabel: 'Delete',
    build: body => {
      const draw = () => {
        const name = body.querySelector('[data-field=name]')?.value ?? draft.name;
        body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Name" placeholder="${draft.kind === 'busy' ? 'What’s on, like Doctor appointment' : 'What to do, like Reserve camping spots'}" value="${escapeHtml(name)}">
          <div class="field"><span class="field-label">Kind</span><div class="quick-choices">${[['reminder', 'Reminder'], ['busy', 'Busy day']].map(([k, t]) => `<button type="button" class="week-nudge" data-kind="${k}" aria-pressed="${draft.kind === k}">${t}</button>`).join('')}</div>
            <p class="field-hint">${draft.kind === 'busy' ? 'Fewer tasks get planned on this day.' : 'Shows on its day. Tick it off on Today.'}</p></div>
          <div class="field"><span class="field-label">Date</span><button type="button" class="field-input field-picker" data-field="date" aria-label="Date: ${escapeHtml(eventDateText(draft.date))}"><span class="field-picker-text">${escapeHtml(eventDateText(draft.date))}</span>${icon('week')}</button></div>
          ${draft.kind === 'busy'
            ? `<div class="field"><span class="field-label">How busy</span><div class="quick-choices">${BUSY_CHOICES.map(([v, t]) => `<button type="button" class="week-nudge" data-busy="${v}" aria-pressed="${String(draft.busy) === String(v)}">${t}</button>`).join('')}</div></div>`
            : `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="yearly"${draft.yearly ? ' checked' : ''}><span>Every year</span></label>`}`;
      };
      body.addEventListener('click', e => {
        const kind = e.target.closest('[data-kind]'), busy = e.target.closest('[data-busy]');
        if (kind) { draft.name = body.querySelector('[data-field=name]').value; draft.kind = kind.dataset.kind; draw(); }
        else if (busy) { draft.busy = busy.dataset.busy === 'day' ? 'day' : Number(busy.dataset.busy); body.querySelectorAll('[data-busy]').forEach(b => b.setAttribute('aria-pressed', String(b === busy))); }
        else if (e.target.closest('[data-field=date]')) {
          draft.name = body.querySelector('[data-field=name]').value;
          openDatePicker(draft.date, picked => { draft.date = picked; draw(); });
        }
      });
      body.addEventListener('change', e => { if (e.target.matches('[data-field=yearly]')) draft.yearly = e.target.checked; });
      draw();
    },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim(), today = todayString();
      if (!name) throw Error(draft.kind === 'busy' ? 'Give it a name, like Doctor appointment.' : 'Give the reminder a name.');
      if (!event && draft.date < today) throw Error('Pick a day from today on.');
      const fields = draft.kind === 'busy' ? { kind: 'busy', name, date: draft.date, busy: draft.busy, yearly: false } : { kind: 'reminder', name, date: draft.date, yearly: !!draft.yearly, busy: null };
      let moved = 0;
      const ok = commitChange(event ? 'Edit plan' : 'Add plan', d => {
        if (!Array.isArray(d.events)) d.events = [];
        const target = event ? d.events.find(x => x.id === event.id) : null;
        if (target) touch(Object.assign(target, fields));
        else d.events.push(touch({ id: newId(), ...fields, done: {} }));
        if (fields.kind === 'busy') moved = easeBusyDays(d, today);
      });
      if (!ok) return false;
      after?.();
      afterDialogClosed(() => showUndoToast(moved ? `${name} saved. ${moved === 1 ? '1 task moved' : `${moved} tasks moved`} to a lighter day.` : `${name} saved`));
      return true;
    },
    onDelete: event ? () => {
      if (!commitChange('Delete plan', d => { d.events = d.events.filter(x => x.id !== event.id); })) return false;
      after?.(); afterDialogClosed(() => showUndoToast(`${event.name} deleted`)); return true;
    } : null
  });
  return dialog;
}

function openDatePicker(value, onPick) {
  const state = { month: monthOf(value), selected: value };
  const dialog = openFormDialog({
    title: 'Choose date', saveLabel: 'Use this date',
    build: body => {
      body.innerHTML = '<div class="cal-month" data-month></div>';
      const el = body.querySelector('[data-month]'), redraw = () => drawMonth(el, state);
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
