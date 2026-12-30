/* Change task (S236, her ask 2026-12-30: 'let it be similar to the change meal option for the meal planner, with the ability to swap tasks
   with a different day, to choose my own task, or to have the app recommended task'). Modeled on Meal Rotation's Change meal window (ui.js):
   Swap day and Suggest task at the top, then search and her own pick, by how long tasks take (S240). The rules are plain functions in js/plan.js
   (pickChoices, changeTask, swapDays, swapLines, replaceChoices). ids: one line, or the lines of a task's steps on one day.
   On Next week (S244) the same windows work on the preview: `at` says where the lines are and what a pick does. */
const changeName = c => entryName(appData, { taskId: c.taskId, partId: c.partId || null });
function openChangeTask(ids) {
  const today = todayString(), lines = ids.map(id => findEntry(appData, id)).filter(e => e && !e.done && !e.skipped); if (!lines.length) return;
  const day = lines[0].day; ids = lines.map(e => e.id);
  changeWindow({ lines, day, data: appData, week: 'this week', off: 'Not this week', next: 'Next week', choices: pickChoices(appData, day, today),
    change: (d, choice, later) => changeTask(d, ids, choice, day, today, later), swap: (d, others, to) => swapLines(d, ids, others.map(e => e.id), to, today),
    ideas: () => { const after = structuredClone(appData); ids.forEach(id => leaveOut(after, id, today)); return replaceChoices(appData, after, ids, day, today); } });
}
function openChangeNext(taskId, parts, shown) {
  const today = todayString(), sim = previewData(appData, today), day = daysBetween(sim.week.weekStart, shown);
  const lines = sim.week.entries.filter(e => e.taskId === taskId && parts.includes(e.partId || null) && e.day === day && !e.skipped); if (!lines.length) return;
  const mine = lines.map(e => e.partId || null);
  changeWindow({ lines, day, data: sim, week: 'next week', off: 'Not next week', next: 'The week after', choices: nextChoices(appData, sim, day, today),
    change: (d, choice, later) => changeNext(d, taskId, mine, shown, choice, today, later),
    swap: (d, others, to) => swapNext(d, taskId, mine, shown, others.length ? { taskId: others[0].taskId, parts: others.map(e => e.partId || null) } : null, addDays(sim.week.weekStart, to), today),
    ideas: () => nextIdeas(appData, sim, lines.map(e => e.id), day, today) });
}
function changeWindow(at) {
  const { lines, day } = at, today = todayString(), ids = lines.map(e => e.id), task = entryTask(appData, lines[0]), name = changeName({ taskId: task.id, partId: lines.length > 1 ? null : lines[0].partId });
  // Its minutes too, as she compares lengths here (S247).
  const size = lines.reduce((n, e) => n + entryMinutes(appData, e), 0), sized = displaySetting('showMinutes') && size ? `${name} (${minutesText(size)})` : name;
  let q = '', picked = null, goes = 'off';
  // S245: what happens to this one when another takes its place (also with Suggest task).
  const later = laterRow(at.data, ids, today), once = !isRepeating(task) && !isSpare(lines[0]), off = once ? at.next : at.off;
  const save = choice => commitChange('Change task', d => at.change(d, choice, goes === 'later' ? later : null));
  const done = () => { openEntry = null; renderView(); };
  const key = c => `${c.taskId}:${c.partId || ''}`, all = at.choices.filter(c => c.taskId !== task.id || (lines[0].partId && !lines.some(e => e.partId === c.partId)));
  // In a group, tasks with no day yet come first; each part stays least recently done first.
  const dated = c => !!c.on && c.on >= today, sorted = [...all.filter(c => !dated(c)), ...all.filter(dated)];
  const openSecs = new Set([openTimeGroup(all, size)]);
  const days = swapDays(at.data, ids, today);
  const dialog = openFormDialog({
    title: `Change ${name}`, saveLabel: 'Use this task',
    build: body => {
      body.innerHTML = `<div class="change-task-ways">${days.length ? `<button type="button" class="smallbtn" data-change="swap">${icon('move')}<span>Swap day</span></button>` : ''}<button type="button" class="smallbtn" data-change="suggest">${icon('dice')}<span>Suggest task</span></button></div>
        ${later ? `<span class="field-label change-task-goes">If another task takes its place, do ${escapeHtml(sized)}:</span><div class="radio-picks stacked" role="group" aria-label="When to do it instead">${[['off', off], ['later', later.label]].map(([k, t]) => `<button type="button" class="radio-pick" data-goes="${k}" aria-pressed="${goes === k}">${escapeHtml(t)}</button>`).join('')}</div>`
          : `<p class="field-hint">Or pick a task to take its place. ${escapeHtml(sized)} ${once ? `goes to ${at.next.toLowerCase()}` : `comes off ${at.week}`}. No later day ${at.week} can take it.</p>`}
        <div class="tdl-pick-top">${searchLine('change-task', '')}</div><div class="change-task-list" role="radiogroup" aria-label="Tasks"></div>`;
      const list = body.querySelector('.change-task-list');
      const row = c => {
        const small = [displaySetting('showMinutes') ? minutesText(c.minutes) : '', lastDoneText(c.lastDone)].filter(Boolean).join(' · '), on = dated(c) ? c.on : null;
        const pill = on ? `<span class="task-day-pill day-${weekdayOf(on)}">${on === today ? 'Today' : daysBetween(today, on) < 7 ? WEEKDAYS[weekdayOf(on)].slice(0, 3) : friendlyDate(on, parseDate(today))}</span>` : '';
        return `<label class="choice-option"><input type="radio" name="change-task" value="${escapeHtml(key(c))}"${picked === key(c) ? ' checked' : ''}><span class="change-task-name">${escapeHtml(changeName(c))}${small ? `<small>${escapeHtml(small)}</small>` : ''}</span>${pill}</label>`;
      };
      const draw = () => {
        const hit = (c, title) => !q || changeName(c).toLowerCase().includes(q) || sectionNameHit(title, q);
        list.innerHTML = TIME_GROUPS.map(([id, title]) => {
          const items = sorted.filter(c => timeGroup(c.minutes) === id && hit(c, title)); if (!items.length) return '';
          const isOpen = !!q || openSecs.has(id);
          return `<div class="group-card${isOpen ? ' open' : ''}"><div class="group-header"><button type="button" class="group-title" data-sec="${id}" aria-expanded="${isOpen}"><strong>${title}</strong>${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>${isOpen ? `<div class="change-task-rows">${items.map(row).join('')}</div>` : ''}</div>`;
        }).join('') || `<p class="empty-note">${q ? 'No tasks match.' : 'There are no other tasks to pick.'}</p>`;
      };
      body.querySelector('[data-action-input=change-task]').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); draw(); });
      list.addEventListener('change', e => { if (e.target.name === 'change-task') { picked = e.target.value; dialog.showError(''); } });
      body.addEventListener('click', e => {
        const go = e.target.closest('[data-goes]'); if (go) { goes = go.dataset.goes; body.querySelectorAll('[data-goes]').forEach(b => b.setAttribute('aria-pressed', b === go)); return; }
        const sec = e.target.closest('[data-sec]')?.dataset.sec, way = e.target.closest('[data-change]')?.dataset.change;
        if (sec && !q) { if (!openSecs.delete(sec)) openSecs.add(sec); draw(); list.querySelector(`[data-sec="${sec}"]`).focus({ preventScroll: true }); }
        if (way === 'swap') openSwapDay(at, sized, days, done);
        if (way === 'suggest') openSuggestTask(sized, at.ideas(), today, save, done);
      });
      draw();
    },
    onSave: () => {
      const choice = all.find(c => key(c) === picked); if (!choice) throw Error('Pick a task first.');
      if (!save(choice)) return false; done();
    }
  });
}
// Swap day: the other days left in the week in their colors, each with its open tasks; a day with none just takes the task.
function openSwapDay(at, name, days, done) {
  let picked = null;
  const dialog = openFormDialog({
    title: 'Swap with another day', saveLabel: 'Swap',
    build: body => {
      const row = (value, text, small, off) => `<label class="choice-option${off ? ' is-off' : ''}"><input type="radio" name="swap-day" value="${value}"${off ? ' disabled' : ''}><span class="change-task-name">${escapeHtml(text)}${small ? `<small>${escapeHtml(small)}</small>` : ''}</span></label>`;
      body.innerHTML = `<p class="field-hint">Pick what ${escapeHtml(name)} trades days with.</p>${days.map((x, i) => `<div class="swap-day day-${weekdayAt(x.day)}" role="radiogroup" aria-label="${WEEKDAYS[weekdayAt(x.day)]}"><strong>${WEEKDAYS[weekdayAt(x.day)]}</strong>${x.lines.length
        ? x.lines.map((l, k) => row(`${i} ${k}`, changeName(l), l.off ? x.off ? 'It’s on this day already' : 'Can’t trade with this one' : displaySetting('showMinutes') ? minutesText(l.minutes) : '', l.off)).join('')
        : row(`${i} -`, x.off ? 'It’s on this day already' : 'Nothing planned: move it here', '', x.off)}</div>`).join('')}`;
      body.addEventListener('change', e => { if (e.target.name === 'swap-day') { picked = e.target.value.split(' '); dialog.showError(''); } });
    },
    onSave: () => {
      if (!picked) throw Error('Pick a day first.');
      const x = days[picked[0]], others = picked[1] === '-' ? [] : x.lines[picked[1]].ids;
      if (!commitChange('Swap days', d => at.swap(d, others.map(id => at.data.week.entries.find(e => e.id === id)), x.day))) return false;
      leaveDialogsThen(done); return false;
    }
  });
}
// Suggest task: one idea at a time, the closest in length first (replaceChoices), like Suggest meal. The check uses it.
function openSuggestTask(name, ideas, today, save, done) {
  let at = 0;
  openFormDialog({
    title: 'Suggest task', saveLabel: 'Use this task', noSave: !ideas.length,
    build: body => {
      const draw = () => {
        const c = ideas[at];
        body.innerHTML = c ? `<p class="field-hint">To take the place of ${escapeHtml(name)}.</p><div class="suggest-task" aria-live="polite"><strong>${escapeHtml(changeName(c))}</strong><small>${escapeHtml([minutesText(c.minutes), c.lastDone ? `Last done ${friendlyDate(c.lastDone, parseDate(today))}` : 'Not done yet'].join(' · '))}</small></div>${ideas.length > 1 ? `<div class="change-task-ways"><button type="button" class="smallbtn" data-another>${icon('dice')}<span>Another idea</span></button></div>` : ''}`
          : '<p class="empty-note">No waiting task fits that day. You can pick one yourself from the list.</p>';
      };
      body.addEventListener('click', e => { if (!e.target.closest('[data-another]')) return; at = (at + 1) % ideas.length; draw(); body.querySelector('[data-another]').focus({ preventScroll: true }); });
      draw();
    },
    onSave: () => { if (!save(ideas[at])) return false; leaveDialogsThen(done); return false; }
  });
}
