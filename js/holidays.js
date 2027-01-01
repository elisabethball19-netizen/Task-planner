/* S341 Holidays (her ask 2026-12-31: 'pull in holidays, and schedule lighter days for those'). US holidays are worked out here, so it
   works offline; the big family ones start on. A day that is on gets only the time she wants for tasks on holidays, like a company day (S343,
   S357: awayWork in js/calendar.js). Smorgas Board isn't told. The window is openHolidays, only in
   Settings > This Week (S343). A task can stay off these days altogether: task.noHolidays, keptOff in js/plan.js.
   settings.holidays = { picks: { <id>: true | false },               // only where she changed it; own ones are on unless false
     own: [{ id, name, day: 'MM-DD', changedAt }] }                   // hers, every year
   Missing = nothing changed yet. */
const nthDay = (y, month, wd, n) => localDateString(new Date(y, month - 1, 1 + (wd - new Date(y, month - 1, 1).getDay() + 7) % 7 + 7 * (n - 1)));   // wd: 0 = Sunday
function easterSunday(y) {   // the usual Gregorian rule (Meeus)
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return localDateString(new Date(y, Math.floor(n / 31) - 1, n % 31 + 1));
}
// [id, name, date in a year, on at the start]
const HOLIDAYS = [
  ['newyear', 'New Year’s Day', y => `${y}-01-01`, true],
  ['mlk', 'Martin Luther King Jr. Day', y => nthDay(y, 1, 1, 3)],
  ['valentine', 'Valentine’s Day', y => `${y}-02-14`],
  ['presidents', 'Presidents’ Day', y => nthDay(y, 2, 1, 3)],
  ['stpatrick', 'St. Patrick’s Day', y => `${y}-03-17`],
  ['goodfriday', 'Good Friday', y => addDays(easterSunday(y), -2)],
  ['easter', 'Easter', easterSunday, true],
  ['mothers', 'Mother’s Day', y => nthDay(y, 5, 0, 2)],
  ['memorial', 'Memorial Day', y => addDays(nthDay(y, 6, 1, 1), -7)],
  ['juneteenth', 'Juneteenth', y => `${y}-06-19`],
  ['fathers', 'Father’s Day', y => nthDay(y, 6, 0, 3)],
  ['july4', 'Fourth of July', y => `${y}-07-04`, true],
  ['labor', 'Labor Day', y => nthDay(y, 9, 1, 1)],
  ['columbus', 'Columbus Day, Indigenous Peoples’ Day', y => nthDay(y, 10, 1, 2)],
  ['halloween', 'Halloween', y => `${y}-10-31`],
  ['veterans', 'Veterans Day', y => `${y}-11-11`],
  ['thanksgiving', 'Thanksgiving', y => nthDay(y, 11, 4, 4), true],
  ['blackfriday', 'Day after Thanksgiving', y => addDays(nthDay(y, 11, 4, 4), 1)],
  ['xmaseve', 'Christmas Eve', y => `${y}-12-24`, true],
  ['xmas', 'Christmas Day', y => `${y}-12-25`, true],
  ['nye', 'New Year’s Eve', y => `${y}-12-31`]
].map(([id, name, on, first]) => ({ id, name, on, first: !!first }));
// Her own one on Feb 29 is on Feb 28 in other years.
const ownHolidayDate = (h, y) => h.day === '02-29' && new Date(y, 1, 29).getMonth() !== 1 ? `${y}-02-28` : `${y}-${h.day}`;
const holidayPicked = (set, h) => set?.picks?.[h.id] ?? (h.day ? true : h.first);
const holidayYears = new Map();   // the app's own ones by date, worked out once a year
function holidayYear(y) {
  if (!holidayYears.has(y)) { const m = new Map(); for (const h of HOLIDAYS) { const d = h.on(y); m.set(d, [...(m.get(d) || []), h]); } holidayYears.set(y, m); }
  return holidayYears.get(y);
}
// The names of the holidays on a date that are on.
function holidaysOn(data, date) {
  const set = data.settings?.holidays, y = Number(date.slice(0, 4)); if (set?.none) return [];   // none: only for longestDay in js/plan.js, never saved
  return [...(holidayYear(y).get(date) || []), ...(set?.own || []).filter(h => ownHolidayDate(h, y) === date)].filter(h => holidayPicked(set, h)).map(h => h.name);
}
// All of them with their next date, the soonest first.
function holidayList(set, today) {
  const y = Number(today.slice(0, 4)), next = f => f(y) >= today ? f(y) : f(y + 1);
  return [...HOLIDAYS.map(h => ({ ...h, date: next(h.on) })), ...(set?.own || []).map(h => ({ ...h, date: next(n => ownHolidayDate(h, n)) }))].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

const holidayWorkText = v => v === 'usual' ? 'Right now they get your usual time.' : v ? `They get up to ${timeText(v)} of tasks.` : 'They only get Must do tasks, daily tasks and ones with a set day or date.';

/* The window: a switch for each, a draft until the check and one Undo step. The app's own holidays only switch; a tap on the name of one
   of hers opens it. When a day left of this week changed, its tasks move to lighter days, like after adding company. */
function openHolidays() {
  const same = (a, b) => JSON.stringify(Object.entries(a.picks).sort()) === JSON.stringify(Object.entries(b.picks).sort()) && JSON.stringify(a.own) === JSON.stringify(b.own);
  const read = () => ({ picks: { ...(appData.settings.holidays?.picks || {}) }, own: (appData.settings.holidays?.own || []).map(h => ({ ...h })) });
  let draft = read(), body;
  const draw = () => {
    const at = body.scrollTop;
    body.innerHTML = '<p class="field-hint" data-set-tip>Turn on the days you want fewer tasks. ' + holidayWorkText(awayWork(appData, 'holidays')) + ' To change that, open Tasks, then the three dots, then Company, trips and holidays. Tasks you put on a holiday yourself stay.</p><div class="tdl-pick-list">' + holidayList(draft, todayString()).map(h => {
      const name = escapeHtml(h.name), text = `<span class="tl-title">${name}</span><span class="tl-meta">${escapeHtml(eventDateText(h.date))}</span>`, sw = `<input type="checkbox" class="preference-switch" role="switch" data-holiday="${escapeHtml(h.id)}"${holidayPicked(draft, h) ? ' checked' : ''} aria-label="Fewer tasks: ${name}">`;
      return h.day ? `<div class="tl-row">${sw}<button type="button" class="tl-name" data-own-holiday="${escapeHtml(h.id)}" aria-label="Edit ${name}">${text}</button></div>` : `<label class="tl-row">${sw}<span class="tl-name">${text}</span></label>`;
    }).join('') + '</div>';
    dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-set-tip]'), 'set-holidays'); body.scrollTop = at;
  };
  return openFormDialog({
    title: 'Holidays', changed: () => !same(read(), draft), refresh: () => { draft = read(); draw(); },
    build: b => {
      body = b; b.classList.add('set-list');
      const plus = document.createElement('button'); plus.type = 'button'; plus.className = 'iconbtn group-pick-add'; plus.title = 'Add a holiday'; plus.setAttribute('aria-label', 'Add a holiday'); plus.innerHTML = icon('plus');
      plus.onclick = () => openOwnHoliday(null, draft, draw); b.closest('.form-dialog-panel').append(plus);
      b.addEventListener('change', e => {
        const id = e.target.dataset.holiday; if (!id) return;
        const first = HOLIDAYS.find(h => h.id === id)?.first ?? true; if (e.target.checked === first) delete draft.picks[id]; else draft.picks[id] = e.target.checked;
      });
      b.addEventListener('click', e => { const id = e.target.closest('[data-own-holiday]')?.dataset.ownHoliday; if (id) openOwnHoliday(draft.own.find(h => h.id === id), draft, draw); });
      draw();
    },
    onSave: () => {
      const was = read();
      if (same(was, draft)) return true;
      const today = todayString();
      return commitChange('Holidays', d => {
        const timesWas = planTimes(d), days = d.week ? [0, 1, 2, 3, 4, 5, 6].map(k => addDays(d.week.weekStart, k)).filter(x => x >= today) : [], kinds = () => days.map(x => holidaysOn(d, x).length > 0).join(), before = kinds();
        d.settings.holidays = { picks: { ...draft.picks }, own: draft.own.map(h => { const o = was.own.find(x => x.id === h.id); return o && o.name === h.name && o.day === h.day ? o : touch({ ...h }); }) };
        if (kinds() === before) return;
        for (const t of d.tasks) if (t.noHolidays && setDatesKey(t)) placeSetDates(d, t, today);   // set days and dates that stay off holidays go, or come back
        easeBusyDays(d, today); fillAfterPlans(d, timesWas, today);
      });
    }
  });
}
// One of her own: a name and a date, every year. Changes only the draft of the window under it.
function openOwnHoliday(own, draft, after) {
  const today = todayString(), edit = { name: own?.name || '', date: own ? holidayList({ own: [own] }, today).find(h => h.id === own.id).date : '' };
  const dialog = openFormDialog({
    title: own ? 'Edit holiday' : 'Add a holiday', deleteLabel: 'Delete holiday',
    build: body => {
      const day = () => edit.date ? parseDate(edit.date).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) : 'Choose date';
      body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Name" placeholder="Name" value="${escapeHtml(edit.name)}">
        <div class="field"><span class="field-label">When is it?</span>${pickerButton('holiday-date', edit.date, day(), 'Date')}</div><p class="field-hint">It comes back on this date every year.</p>`;
      body.addEventListener('click', e => { if (e.target.closest('[data-field=holiday-date]')) openDatePicker(edit.date || null, date => { edit.date = date; dialog.showError(''); body.querySelector('[data-field=holiday-date]').outerHTML = pickerButton('holiday-date', date, day(), 'Date'); }); });
    },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      if (!name) throw Error('Type a name.');
      if (!edit.date) throw Error('Choose a date.');
      const taken = [...HOLIDAYS, ...draft.own].some(h => h.id !== own?.id && h.name.toLowerCase().replace(/'/g, '’') === name.toLowerCase().replace(/'/g, '’'));
      if (taken) throw Error(`${name} is already on the list.`);
      const day = edit.date.slice(5), moved = !own || edit.date !== holidayList({ own: [own] }, today).find(h => h.id === own.id).date;
      if (own) Object.assign(own, { name }, moved ? { day } : {}); else draft.own.push({ id: newId(), name, day });
      after();
    },
    onDelete: own ? () => { draft.own.splice(draft.own.indexOf(own), 1); delete draft.picks[own.id]; after(); } : null
  });
  return dialog;
}
