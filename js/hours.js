/* S219 Hours you finish each day (her ask 2026-12-29): Settings > This Week opens it any time. How much she finishes on each
   weekday, the suggested time for each day next to it once there is a month to go by, and the last weeks. After the first month a
   closable note on This Week points here. The numbers: hoursDone, dayTimesIdea in js/plan.js. */
const hoursShort = m => { const n = Math.round(m); if (!n) return '0'; if (n < 58) return `${Math.max(5, Math.round(n / 5) * 5)} min`; const q = Math.round(n / 15); return `${Math.floor(q / 4)}${['', '¼', '½', '¾'][q % 4]} h`; };
const hoursAloud = m => { const n = Math.round(m); return !n ? 'nothing' : n < 58 ? `${Math.max(5, Math.round(n / 5) * 5)} minutes` : timeText(Math.round(n / 15) * 15); };
function hoursHtml() {
  const today = todayString(), { need, hours, times } = dayTimesIdea(appData, today), own = ownTimes(appData), daily = wantsDaily(appData);
  if (!hours.since) return '<p class="hours-line">Nothing here yet. Tick off tasks and this fills in by itself.</p>';
  const top = Math.max(...hours.byDay, 1), total = times.reduce((a, b) => a + b, 0), give = dayTimesGive(appData, times, need), same = own && times.every((m, wd) => m === own[wd]), extra = give - hours.week;
  const short = date => parseDate(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const zero = appData.tasks.filter(t => !t.paused && !taskHelper(appData, t) && !taskMinutes(t) && hoursLogged(t.id)).length;
  const rows = WEEKDAYS.map((name, wd) => `<tr><th scope="row"><abbr title="${name}">${name.slice(0, 3)}</abbr></th><td class="hours-bar"><span style="width:${(hours.byDay[wd] / top * 100).toFixed(1)}%"></span></td><td>${hoursShort(hours.byDay[wd])}</td>${hours.ready ? `<td class="hours-idea">${hoursShort(times[wd])}</td>` : ''}</tr>`).join('');
  const why = !hours.ready ? `<p class="hours-line" data-hours-wait>${today < hours.readyOn ? `After your first month, on ${parseDate(hours.readyOn).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}, a suggested time for each day shows here.` : 'A suggested time for each day shows here after a few more usual weeks.'}</p>`
    : `<p class="hours-line" data-hours-idea>The suggestion adds up to ${timeText(total)} a week. ${need.total ? `That’s ${extra < 45 && extra > -45 ? 'about what you finish now, and ' : ''}enough to keep up with your repeating tasks, with more time on the days you get the most done.` : 'It follows the days you get the most done.'}${extra >= 45 && extra > hours.week * .25 ? ` It’s about ${hoursAloud(extra)} more than you usually finish, so if it feels like too much, make some tasks less often.` : ''}</p>`
      + (same ? '<p class="hours-line" data-hours-same>These are your times now. You can change each day in Settings, under This Week.</p>' : '<div class="restock-ask-actions"><button type="button" class="week-nudge" data-use-hours>Use suggested times</button></div>');
  return `<p class="field-hint" data-hours-tip>This adds up the minutes your tasks are set to, or the timer’s when you use it. A task counts on the day you tick it, or the day you pick with Done earlier. Trips, company and other unusual days are left out of the averages.</p>
    <table class="hours-table"><thead><tr><th scope="col" colspan="2">On a usual day</th><th scope="col">Finished</th>${hours.ready ? '<th scope="col">Suggested</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>
    <p class="hours-line"><b>${hours.week ? `About ${hoursAloud(hours.week)} in a usual week` : 'Nothing finished on a usual day yet'}</b>${daily ? ', daily tasks included' : hours.otherDaily >= 5 ? `, plus about ${hoursAloud(hours.otherDaily)} of daily tasks` : ''}.</p>
    ${zero ? `<p class="hours-line">${zero === 1 ? '1 task you do has' : `${zero} tasks you do have`} 0 minutes, so ${zero === 1 ? 'it doesn’t' : 'they don’t'} count here.</p><div class="restock-ask-actions"><button type="button" class="week-nudge" data-hours-minutes>Set minutes</button></div>` : ''}
    ${why}
    <strong class="help-heading">Week by week</strong><table class="hours-table hours-weeks"><tbody>${hours.weeks.map((w, i) => `<tr><th scope="row">${i ? `${short(w.from)} to ${short(w.to)}` : 'This week so far'}${w.trip || w.company ? ` <span>${[w.trip && 'trip', w.company && 'company'].filter(Boolean).join(', ')}</span>` : ''}</th><td>${hoursShort(w.minutes)}</td></tr>`).join('')}</tbody></table>`;
}
const hoursLogged = id => appData.doneLog.some(l => l.taskId === id && !l.who);
function openHours() {
  let host = null;
  const draw = () => { const at = host.scrollTop; host.innerHTML = hoursHtml(); delete host._tips; host.classList.remove('tip-has-restore'); const tip = host.querySelector('[data-hours-tip]'); if (tip) dismissibleTip(host, tip, 'hours-how'); host._syncTips?.(); host.scrollTop = at; };
  return openFormDialog({ title: 'Hours you finish', noSave: true, cancelLabel: 'Close', refresh: () => draw(), build: body => {
    host = body; body.classList.add('hours-body'); draw();
    body.addEventListener('click', e => {
      if (e.target.closest('[data-use-hours]')) setDayTimes(true, dayTimesIdea(appData, todayString()).times);
      else if (e.target.closest('[data-hours-minutes]')) openTimeList();   // js/setlists.js
    });
  } });
}
// The note on This Week after the first month: gone with its x, or once she uses the suggested times.
function hoursNoteHtml() {
  if (appData.settings.hoursNote) return '';
  const { hours, times } = dayTimesIdea(appData, todayString()), own = ownTimes(appData); if (!hours.ready || (own && times.every((m, wd) => m === own[wd]))) return '';
  const best = hours.byDay.indexOf(Math.max(...hours.byDay));
  return `<div class="field-hint hours-note" data-hours-note>You’ve been ticking off tasks for a month. You get the most done on ${WEEKDAYS[best]}s, about ${hoursAloud(hours.byDay[best])}. There’s a suggested time for each day.<button type="button" class="week-nudge" data-action="see-hours">See your hours</button></div>`;
}
function wireHoursNote(main) { const el = main.querySelector('[data-hours-note]'); if (!el) return; dismissibleTip(main, el, 'week-first-month'); main.querySelector('.tip-restore')?.remove(); }
