/* Change task (S236, her ask 2026-12-30: 'let it be similar to the change meal option for the meal planner, with the ability to swap tasks
   with a different day, to choose my own task, or to have the app recommended task'). Modeled on Meal Rotation's Change meal window (ui.js):
   Swap day and Suggest task at the top, then search and her own pick, by how long tasks take (S240). The rules are plain functions in js/plan.js
   (pickChoices, changeTask, swapDays, swapLines, replaceChoices). ids: one line, or the lines of a task's steps on one day.
   On Next week (S244) the same windows work on the preview: `at` says where the lines are and what a pick does. */
const changeName = c => entryName(appData, { taskId: c.taskId, partId: c.partId || null });
function openChangeTask(ids) {
  const today = todayString(), lines = ids.map(id => findEntry(appData, id)).filter(e => e && !e.done && !e.skipped); if (!lines.length) return;
  const day = lines[0].day; ids = lines.map(e => e.id);
  changeWindow({ lines, day, first: 0, data: appData, week: 'this week', off: 'Some other week', next: 'Next week', choices: pickChoices(appData, day, today),
    change: (d, choice, later) => changeTask(d, ids, choice, day, today, later), swap: (d, others, to) => swapLines(d, ids, others.map(e => e.id), to, today),
    ideas: () => { const after = structuredClone(appData); ids.forEach(id => leaveOut(after, id, today)); return replaceChoices(appData, after, ids, day, today); } });
}
function openChangeNext(taskId, parts, shown) {
  const today = todayString(), sim = previewData(appData, today), day = daysBetween(sim.week.weekStart, shown);
  const lines = sim.week.entries.filter(e => e.taskId === taskId && parts.includes(e.partId || null) && e.day === day && !e.skipped); if (!lines.length) return;
  const mine = lines.map(e => e.partId || null);
  changeWindow({ lines, day, first: 7, data: sim, week: 'next week', off: 'Some other week', next: 'The week after', choices: nextChoices(appData, sim, day, today),
    change: (d, choice, later) => changeNext(d, taskId, mine, shown, choice, today, later),
    swap: (d, others, to) => swapNext(d, taskId, mine, shown, [...new Set(others.map(e => e.taskId))].map(t => ({ taskId: t, parts: others.filter(e => e.taskId === t).map(e => e.partId || null) })), addDays(sim.week.weekStart, to), today),
    ideas: () => nextIdeas(appData, sim, lines.map(e => e.id), day, today) });
}
function changeWindow(at) {
  const { lines, day } = at, today = todayString(), ids = lines.map(e => e.id), task = entryTask(appData, lines[0]), name = changeName({ taskId: task.id, partId: lines.length > 1 ? null : lines[0].partId });
  // Its minutes too, as she compares lengths here (S247).
  const size = lines.reduce((n, e) => n + entryMinutes(appData, e), 0), sized = displaySetting('showMinutes') && size ? `${name} (${minutesText(size)})` : name;
  let q = '', goes = 'off'; const picked = new Set();
  // S245: what happens to this one when another takes its place (also with Suggest task).
  const later = laterRow(at.data, ids, today), once = !isRepeating(task) && !isSpare(lines[0]), off = once ? at.next : at.off;
  const save = choice => commitChange('Change task', d => at.change(d, choice, goes === 'later' ? later : null));
  // came: what is on another day now, [{ taskId, partId, day }]: it lights up (S285, her ask 2026-12-30).
  const done = came => { openEntry = null; renderView(); flashTasks(came.map(x => ({ ...x, day: x.day + at.first }))); }, here = list => [].concat(list).map(c => ({ taskId: c.taskId, partId: c.partId, day }));
  // Asked only once a replacement is picked, right above the check (S267, her note 2026-12-30 2:40 PM: at the top it is 'irrelevant and confusing' for Swap day).
  const goesHtml = () => later ? `<span class="field-label">Move ${escapeHtml(name)} to:</span><div class="radio-picks" role="group" aria-label="When to do it instead">${[['off', off], ['later', later.label]].map(([k, t]) => `<button type="button" class="radio-pick" data-goes="${k}" aria-pressed="${goes === k}">${escapeHtml(t)}</button>`).join('')}</div>`
    : `<p class="field-hint">${escapeHtml(sized)} ${once ? `goes to ${at.next.toLowerCase()}` : `comes off ${at.week}`}. No later day ${at.week} can take it.</p>`;
  const goesTap = e => { const go = e.target.closest('[data-goes]'); if (!go) return; goes = go.dataset.goes; go.parentElement.querySelectorAll('[data-goes]').forEach(b => b.setAttribute('aria-pressed', b === go)); };
  const key = c => `${c.taskId}:${c.partId || ''}`, all = at.choices.filter(c => c.taskId !== task.id || (lines[0].partId && !lines.some(e => e.partId === c.partId)));
  // In a group, tasks with no day yet come first; each part stays least recently done first.
  const dated = c => !!c.on && c.on >= today, sorted = [...all.filter(c => !dated(c)), ...all.filter(dated)];
  const openSecs = new Set([openTimeGroup(all, size)]);
  const days = swapDays(at.data, ids, today);
  const dialog = openFormDialog({
    title: `Change ${name}`, saveLabel: 'Replace',
    build: body => {
      body.innerHTML = `<div class="change-task-ways">${days.length ? `<button type="button" class="smallbtn" data-change="swap">${icon('move')}<span>Swap day</span></button>` : ''}<button type="button" class="smallbtn" data-change="suggest">${icon('dice')}<span>Suggest task</span></button></div>
        <p class="field-hint">Or pick one or more tasks to replace ${escapeHtml(sized)}.</p>
        <div class="tdl-pick-top">${searchLine('change-task', '')}</div><div class="change-task-list" role="group" aria-label="Tasks"></div>`;
      const list = body.querySelector('.change-task-list'), foot = pickFoot(body); foot.addEventListener('click', goesTap);
      const paintFoot = () => { foot.hidden = !picked.size; foot.innerHTML = picked.size ? goesHtml() : ''; };
      const row = c => {
        const small = [displaySetting('showMinutes') ? minutesText(c.minutes) : '', lastDoneText(c.lastDone)].filter(Boolean).join(' · '), on = dated(c) ? c.on : null;
        const pill = on ? `<span class="task-day-pill day-${weekdayOf(on)}">${on === today ? 'Today' : daysBetween(today, on) < 7 ? WEEKDAYS[weekdayOf(on)].slice(0, 3) : friendlyDate(on, parseDate(today))}</span>` : '';
        return `<label class="choice-option${picked.has(key(c)) ? ' selected' : ''}"><input type="checkbox" class="pick-check" value="${escapeHtml(key(c))}"${picked.has(key(c)) ? ' checked' : ''}><span class="change-task-name">${escapeHtml(changeName(c))}${small ? `<small>${escapeHtml(small)}</small>` : ''}</span>${pill}</label>`;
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
      list.addEventListener('change', e => { 
        if (!e.target.matches('.pick-check')) return;
        if (e.target.checked) picked.add(e.target.value); else picked.delete(e.target.value);
        const label = e.target.closest('label'); label.classList.toggle('selected', e.target.checked); dialog.showError(''); paintFoot(); label.scrollIntoView({ block: 'nearest' });
      });
      body.addEventListener('click', e => {
        const sec = e.target.closest('[data-sec]')?.dataset.sec, way = e.target.closest('[data-change]')?.dataset.change;
        if (sec && !q) { if (!openSecs.delete(sec)) openSecs.add(sec); draw(); list.querySelector(`[data-sec="${sec}"]`).focus({ preventScroll: true }); }
        if (way === 'swap') openSwapDay(at, sized, name, days, done);
        if (way === 'suggest') openSuggestTask(sized, at.ideas(), today, save, c => done(here(c)), goesHtml, goesTap);
      });
      draw();
    },
    onSave: () => {
      if (!picked.size) throw Error('Pick a task first.');
      const list = all.filter(c => picked.has(key(c))); if (!save(list)) return false;
      leaveDialogsThen(() => done(here(list))); return false;
    }
  });
}
// Between the list and the check, so it stays in sight. The total is only for Swap day (S266): above the replaced task's name in Change task it read as part of that task (S268).
function pickFoot(body) { const foot = document.createElement('div'); foot.className = 'pick-foot'; foot.setAttribute('role', 'status'); foot.hidden = true; body.after(foot); return foot; }
const pickedLine = (list, after = '') => `<p class="pick-total"><strong>${list.length} picked${displaySetting('showMinutes') ? `, ${minutesText(list.reduce((n, c) => n + c.minutes, 0))}` : ''}</strong>${escapeHtml(after)}</p>`;
// Swap day: the other days left in the week in their colors, each with its open tasks; a day with none just takes the task.
function openSwapDay(at, name, plain, days, done) {   // name: with its minutes; plain: without
  // One or more tasks of one day (S266); a tap on another day starts over there. '-' = that day has nothing planned, so the task just moves.
  let on = -1; const picked = new Set();
  const dialog = openFormDialog({
    title: 'Swap with another day', saveLabel: 'Swap',
    build: body => {
      const showMinutes = displaySetting('showMinutes');
      const row = (value, text, small, off) => `<label class="choice-option${off ? ' is-off' : ''}"><input type="checkbox" class="pick-check" value="${value}"${off ? ' disabled' : ''}><span class="change-task-name">${escapeHtml(text)}${small ? `<small>${escapeHtml(small)}</small>` : ''}</span></label>`;
      // S334: a task that is on that day already can be picked too; the two become one.
      const already = (what, day) => `${what} is already on ${WEEKDAYS[weekdayAt(day)]}`;
      const small = l => l.off ? 'Can’t trade with this one' : [showMinutes ? minutesText(l.minutes) : '', l.double ? already(changeName(l), at.day) : ''].filter(Boolean).join(' · ');
      body.innerHTML = `<p class="field-hint">Pick one or more tasks from one day to trade days with ${escapeHtml(name)}.</p>${days.map((x, i) => `<div class="swap-day day-${weekdayAt(x.day)}" role="group" aria-label="${WEEKDAYS[weekdayAt(x.day)]}"><strong>${WEEKDAYS[weekdayAt(x.day)]}</strong>${x.twin ? `<small class="swap-note">${escapeHtml(already(plain, x.day))}</small>` : ''}${x.lines.length
        ? x.lines.map((l, k) => row(`${i} ${k}`, changeName(l), small(l), l.off)).join('')
        : row(`${i} -`, 'Nothing planned: move it here', '')}</div>`).join('')}`;
      const foot = pickFoot(body), paint = () => {
        body.querySelectorAll('.pick-check').forEach(i => { const [d, k] = i.value.split(' '); i.checked = +d === on && picked.has(k); i.closest('label').classList.toggle('selected', i.checked); });
        foot.hidden = !picked.size;
        foot.innerHTML = !picked.size ? '' : picked.has('-') ? `<p class="pick-total">${escapeHtml(name)} moves to ${WEEKDAYS[weekdayAt(days[on].day)]}.</p>` : pickedLine([...picked].map(k => days[on].lines[k]), ` for ${name}`);
      };
      body.addEventListener('change', e => {
        if (!e.target.matches('.pick-check')) return;
        const [d, k] = e.target.value.split(' '); if (+d !== on) { on = +d; picked.clear(); }
        if (e.target.checked) picked.add(k); else picked.delete(k);
        dialog.showError(''); paint(); e.target.closest('label').scrollIntoView({ block: 'nearest' });
      });
      paint();
    },
    onSave: () => {
      if (!picked.size) throw Error('Pick a day first.');
      const x = days[on], others = picked.has('-') ? [] : x.lines.filter((l, k) => picked.has(String(k))).flatMap(l => l.ids);
      const lines = others.map(id => at.data.week.entries.find(e => e.id === id)), came = [...at.lines.map(e => ({ taskId: e.taskId, partId: e.partId, day: x.day })), ...lines.map(e => ({ taskId: e.taskId, partId: e.partId, day: at.day }))];
      if (!commitChange('Swap days', d => at.swap(d, lines, x.day))) return false;
      leaveDialogsThen(() => done(came)); return false;
    }
  });
}
// Suggest task: one idea at a time, the closest in length first (replaceChoices), like Suggest meal. The check uses it.
function openSuggestTask(name, ideas, today, save, done, goesHtml, goesTap) {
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
      draw(); if (ideas.length) { const foot = pickFoot(body); foot.hidden = false; foot.innerHTML = goesHtml(); foot.addEventListener('click', goesTap); }
    },
    onSave: () => { const c = ideas[at]; if (!save(c)) return false; leaveDialogsThen(() => done(c)); return false; }
  });
}
