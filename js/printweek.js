/* Print this week (O22, her ask 2026-12-26): the printer beside This Week's title opens a small window (which week, one of three
   layouts, daily tasks, meals from Meal Rotation) and the phone's own print screen prints it, or saves it as a PDF.
   For people who keep a paper planner. Nothing on the plan changes; only the choices are remembered (settings.print).
   Meals come from the hand-off field 'print' ({from, to, meals, todos}, printweek.js in Meal Rotation): this week and next week. */
function printMealData() {
  const h = readMealHandoff(), p = h && h.app === 'meal-rotation' && h.version === 1 ? h.print : null;
  return p && Array.isArray(p.meals) ? { meals: p.meals.filter(m => m && typeof m.date === 'string' && m.name), todos: Array.isArray(p.todos) ? p.todos.filter(t => t && typeof t.due === 'string' && t.text) : [] } : { meals: [], todos: [] };
}
// Everything on the pages for one week (offset 0 = this week, 1 = next week as it would be planned now).
// A day's tasks to print, in the order she dragged them into on Today (S269).
function printTasks(date, day, jobs, todos, entries, note) {
  const job = x => ({ key: `q:${x.event.id}|${x.prep.id}|${x.start}`, text: `${x.prep.name} (${x.event.name})`, note: note(Number(x.prep.minutes) || 0), done: x.done });
  const todo = t => ({ key: `m:${t.id}`, text: String(t.text), done: !!t.done });
  const line = e => ({ key: taskOrderKey(e), text: entryName(appData, e), note: [note(entryMinutes(appData, e), helperName(appData, entryTask(appData, e))), isSpare(e) ? SPARE_TEXT.toLowerCase() : ''].filter(Boolean).join(' · '), done: !!e.done });
  const order = list => inDayOrder(appData, date, list, x => x.key), out = appData.dayOrder?.[date] ? [...order(todos.map(todo)), ...order([...jobs.map(job), ...entries.map(line)])] : [...jobs.map(job), ...todos.map(todo), ...entries.map(line)];
  return out.map(({ key, ...x }) => x);
}
function printWeekData(offset, { daily = true, meals = true, layout = 'list' } = {}, today = todayString()) {
  const start = addDays(appData.week.weekStart, offset * 7), dates = [0, 1, 2, 3, 4, 5, 6].map(d => addDays(start, d));
  const entries = offset ? previewNextWeek(appData, today)?.entries || [] : appData.week.entries, short = date => parseDate(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const plan = meals ? printMealData() : { meals: [], todos: [] }, mine = plan.meals.filter(m => dates.includes(m.date)), tabs = new Set(mine.map(m => m.plan)).size > 1;
  const note = (minutes, who) => [displaySetting('showMinutes') && minutes ? `${minutes} min` : '', who].filter(Boolean).join(' · ');
  const days = dates.map((date, day) => {
    const cal = calendarItemsFor(appData, date, today);
    return {
      name: WEEKDAYS[weekdayOf(date)], date: short(date),
      meals: mine.filter(m => m.date === date).map(m => ({ label: tabs ? String(m.plan || '') : '', name: String(m.name), sides: Array.isArray(m.sides) ? m.sides.map(String) : [] })),
      events: cal.filter(x => x.busy).map(x => (x.event.kind === 'trip' ? 'Away: ' : x.event.kind === 'company' ? 'Company: ' : x.event.start ? `${busyText(x.event)} ` : '') + x.event.name),
      tasks: printTasks(date, day, cal.filter(x => x.prep), displaySetting('showMealTodos') ? plan.todos.filter(t => t.due === date) : [], entries.filter(e => e.day === day && !e.skipped && entryTask(appData, e)), note)
    };
  });
  const everyDay = new Map();
  if (daily) dates.forEach((date, i) => everyDayTasks(appData, date).filter(everyDayFilter(appData, date)).forEach(t => { if (!everyDay.has(t.id)) everyDay.set(t.id, { name: t.name, days: Array(7).fill(false) }); everyDay.get(t.id).days[i] = true; }));
  const week = offset ? 'Next week' : 'This week';
  return { layout, title: mine.length ? week : `${week}’s tasks`, range: `${short(dates[0])} – ${short(dates[6])}`, days, daily: [...everyDay.values()], withMeals: mine.length > 0 };
}
function openPrintWeek() {
  if (!appData.week) return;
  const saved = appData.settings.print && typeof appData.settings.print === 'object' ? appData.settings.print : {}, hasMeals = printMealData().meals.length > 0;
  const radio = (name, value, label, on, extra = '') => `<label class="choice-option"><input type="radio" name="${name}" value="${value}"${on ? ' checked' : ''}>${extra}</label>`.replace('</label>', `${label}</label>`);
  const layout = PRINT_LAYOUTS.some(([id]) => id === saved.layout) ? saved.layout : 'list';
  const sw = (key, text) => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-print="${key}"${saved[key] === false ? '' : ' checked'}><span>${text}</span></label>`;
  const dialog = openFormDialog({
    title: 'Print', saveLabel: 'Print',
    build: body => {
      body.innerHTML = `<div class="choice-list" role="radiogroup" aria-label="Week">${radio('printWeek', 0, '<span>This week</span>', !weekOffset)}${radio('printWeek', 1, '<span>Next week</span>', !!weekOffset)}</div>
        <p class="field-label print-label">Layout</p><div class="choice-list" role="radiogroup" aria-label="Layout">${PRINT_LAYOUTS.map(([id, name, text]) => radio('printLayout', id, `<span>${name}<small>${text}</small></span><svg class="print-layout-icon" viewBox="0 0 24 24" aria-hidden="true">${PRINT_ICONS[id]}</svg>`, id === layout)).join('')}</div>
        <div class="print-switches">${sw('daily', 'Daily tasks')}${hasMeals ? sw('meals', 'Meals from Smorgas Board') : ''}</div>`;
    },
    onSave: () => {
      const pick = name => dialog.panel.querySelector(`input[name=${name}]:checked`).value, on = key => dialog.panel.querySelector(`[data-print=${key}]`)?.checked;
      const choice = { layout: pick('printLayout'), daily: on('daily'), meals: hasMeals ? on('meals') : saved.meals !== false };
      if (['layout', 'daily', 'meals'].some(k => choice[k] !== saved[k])) saveQuietly(d => { d.settings.print = choice; });
      const data = printWeekData(Number(pick('printWeek')), choice);
      setTimeout(() => printWeek(data, printHelp), 120);   // after the window and its Back step are gone
    }
  });
  const save = dialog.panel.closest('.form-dialog-panel').querySelector('[data-dialog-act=save]'); save.innerHTML = icon('print');
}
/* Print a packing list (S86, her ask 2026-12-27): the printer by the trip's name on Pack. Three columns of check boxes under the
   list's own sections, for everyone, one page per person, or one bag; only what's left to pack unless that is switched off. */
function printPackData(event, start, { bag = 'all', left = true } = {}) {
  const list = packList(event, start), going = packGoing(appData, list), short = date => parseDate(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), end = tripEndOf(event, start);
  const names = ids => ids.length === going.length ? 'everyone' : ids.map(id => personName(appData, id) || 'Someone').join(', ');
  const item = r => {
    const done = r.got >= r.need;
    if (!r.group) { const n = left ? r.need - r.got : r.need; return { text: r.name + (n > 1 ? ` × ${n}` : ''), note: r.who, done }; }
    // One row for several people: how many each, and for whom ('Socks × 3 each' 'everyone'). Part packed: what each still needs.
    const each = r.units.map(id => [id, left ? r.per - Math.min(unitGot(r.entry, id), r.per) : r.per]).filter(x => x[1] > 0), same = each.every(x => x[1] === each[0]?.[1]);
    return { text: r.name + (same && each[0]?.[1] > 1 ? ` × ${each[0][1]} each` : ''), note: same ? names(each.map(x => x[0])) : each.map(([id, n]) => `${personName(appData, id) || 'Someone'} ${n}`).join(', '), done };
  };
  const one = view => {
    const sections = [];
    for (const r of packRows(appData, event, start, view)) {
      if (left && r.got >= r.need) continue;
      const name = r.sectionId ? packSectionName(appData, r.sectionId) : 'Other';
      if (sections.at(-1)?.name !== name) sections.push({ name, items: [] });
      sections.at(-1).items.push(item(r));
    }
    return { title: view === 'all' ? `${event.name} packing list` : view === 'shared' ? `${event.name}: shared things` : `${event.name}: ${personName(appData, view)}’s bag`, sections, cols: 3, also: 'Also pack' };
  };
  const lists = (bag === 'each' ? [...going, 'shared'] : [bag]).map(one).filter(l => l.sections.length);
  return { layout: 'list', title: bag === 'each' || bag === 'all' ? `${event.name} packing list` : lists[0]?.title || event.name, range: end === start ? short(start) : `${short(start)} – ${short(end)}`, shop: lists };
}
function openPrintPack(t) {
  const { event, start } = t, going = packGoing(appData, packList(event, start)), rows = packRows(appData, event, start), some = rows.some(r => r.got > 0);
  const bags = going.length > 1 ? [['all', 'Everyone', 'One list'], ['each', 'A page for each person', 'Shared things on their own page'], ...going.map(id => [id, personName(appData, id), '']), ['shared', 'Shared', '']] : [];
  const dialog = openFormDialog({
    title: 'Print', saveLabel: 'Print',
    build: body => {
      body.innerHTML = `${bags.length ? `<p class="field-label print-label">Whose bag</p><div class="choice-list" role="radiogroup" aria-label="Whose bag">${bags.map(([v, name, text]) => `<label class="choice-option"><input type="radio" name="printBag" value="${escapeHtml(v)}"${v === tripScreen.bag ? ' checked' : ''}><span>${escapeHtml(name)}${text ? `<small>${text}</small>` : ''}</span></label>`).join('')}</div>` : ''}
        ${some ? '<div class="print-switches"><label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-print="left" checked><span>Only what’s left to pack</span></label></div>' : ''}${bags.length || some ? '' : '<p class="print-help-text">Print this packing list?</p>'}`;
    },
    onSave: () => {
      const bag = dialog.panel.querySelector('input[name=printBag]:checked')?.value || 'all', left = !!dialog.panel.querySelector('[data-print=left]')?.checked, data = printPackData(event, start, { bag, left });
      if (!data.shop.length) throw new Error(left && some ? 'Everything here is packed.' : 'Nothing in this bag.');
      setTimeout(() => printWeek(data, printHelp), 120);
    }
  });
  dialog.panel.closest('.form-dialog-panel').querySelector('[data-dialog-act=save]').innerHTML = icon('print');
}
function printHelp() {
  const d = openFormDialog({ title: 'Print another way', noSave: true, cancelLabel: 'Close', onSave: () => {}, build: body => { body.innerHTML = `<p class="print-help-text">${PRINT_HELP}</p><ul class="print-help-text">${PRINT_HELP_STEPS.map(t => `<li>${t}</li>`).join('')}</ul>`; } });
  d.panel.closest('.form-dialog').dataset.printHelp = '';
}

/* ---------- the printed pages (the same code in Meal Rotation's and Task Planner's print file; change both) ----------
   printWeek({ layout: 'list' | 'grid' | 'half', title, range, days, also, daily, shop, withMeals })
   days: 7 × { name: 'Monday', date: 'Dec 28', meals: [{ label, name, sides: [] }], events: ['Trip'], tasks: [{ text, note, done }] }
   shop: [{ title, sections: [{ name, items: ['text' or a task] }], cols: 2, also: 'Also buy' }]; daily: [{ name, days: [true × 7] }]; also: ['Other meals this week']
   Without days only the lists are printed (packing lists).
   The pages are put in #printWeek, hidden on screen, and the phone's own print screen prints them. They have no fixed paper size:
   each fills the page it gets (Letter or A4), and the text grows with the paper's width (--w is 1% of it), so lines break where they
   were measured. The text shrinks until a page fits; what still doesn't fit goes on another page.
   A half page is two sideways halves; paper turned sideways turns the upright layouts instead. */
const PRINT_CSS = `
#printWeek{display:none}
#printWeek.is-measuring{display:block;position:fixed;left:-9999px;top:0;visibility:hidden}
#printWeek,#printWeek *{box-sizing:border-box}
.pw-page{position:relative;overflow:hidden;background:#fff;color:#111;font-family:system-ui,-apple-system,sans-serif;line-height:1.32;text-align:left}
.is-measuring .pw-page,.is-measuring .pw-in{width:735px;height:936px}.is-measuring .pw-in{--w:7.35px}
.is-measuring .pw-side .pw-in{width:975px;height:680px;--w:9.75px}
.pw-in{display:flex;flex-direction:column;padding:calc(var(--w)*4.8) calc(var(--w)*5.2) calc(var(--w)*4.3);font-size:calc(var(--w)*2.04*var(--k,1))}
.pw-side .pw-in{flex-direction:row;padding:0;font-size:calc(var(--w)*1.28*var(--k,1))}
.pw-half{flex:1 1 0;min-width:0;display:flex;flex-direction:column;padding:calc(var(--w)*3) calc(var(--w)*2.9)}
.pw-half+.pw-half{border-left:1px dashed #999}
.pw-top{flex:none;display:flex;justify-content:space-between;align-items:baseline;gap:1em;padding-bottom:.45em;border-bottom:2px solid #222}
.pw-top b{font-size:1.6em;line-height:1.15}.pw-top span{flex:none;color:#444}
.pw-row{flex:1 1 0;min-height:min-content;display:grid;column-gap:1.2em;padding:.65em 0;border-bottom:1px solid #999}
.pw-row>div{min-width:0;display:flex;flex-direction:column}
.pw-day b{text-transform:uppercase;letter-spacing:.02em;font-size:.95em}.pw-day span{color:#444;font-size:.9em;white-space:nowrap}
.pw-meal+.pw-meal{margin-top:.4em}.pw-meal small{display:block;font-size:.78em;color:#444}.pw-meal b{display:block;font-size:1.12em;line-height:1.25;font-weight:650}.pw-meal span{display:block;font-size:.92em;color:#333}
.pw-event{font-weight:650;font-size:.93em;margin-bottom:.3em}
.pw-task{display:flex;gap:.6em;margin-bottom:.32em}.pw-task small{font-size:.84em;color:#555;white-space:nowrap}
.pw-box{flex:none;width:.95em;height:.95em;margin-top:.2em;border:1.3px solid #333;border-radius:2px;position:relative}
.pw-box.on::after{content:"";position:absolute;left:28%;top:2%;width:35%;height:68%;border:solid #111;border-width:0 1.6px 1.6px 0;transform:rotate(40deg)}
.pw-lines{flex:1 1 0;display:flex;flex-direction:column;min-height:0}.pw-lines i{flex:1 1 0;display:block;border-bottom:1px solid #bbb}.pw-row .pw-lines i:last-child{border:0}
.pw-head{font-weight:700;margin:0 0 .4em}
.pw-daily{flex:none;margin-top:.9em;display:grid;grid-template-columns:1fr repeat(7,2.5em);align-items:start;row-gap:.45em}
.pw-daily>span{justify-self:center;align-self:center;font-size:.78em;color:#444}.pw-daily>.pw-box{align-self:start;font-size:1em;margin:.2em 0 0}.pw-daily .pw-head{margin:0}
.pw-foot{flex:none;margin-top:.8em}
.pw-shop{flex:none;display:flex;gap:2.6em;margin-top:1em}.pw-shop.is-narrow{gap:1.6em;font-size:.88em}.pw-side .pw-shop{gap:1.5em}
.pw-shop>div{flex:1 1 0;min-width:0}.pw-shop section{margin-bottom:1em}.pw-shop section .pw-head{border-bottom:1px solid #999;padding-bottom:.25em}
.pw-notes{flex:1 1 0;min-height:0;display:flex;flex-direction:column;margin-top:1em}
.pw-grid{flex:1 1 0;min-height:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(2,minmax(min-content,1fr));gap:1.3em 1.2em;margin-top:.9em;font-size:.78em}
.pw-cell{display:flex;flex-direction:column;min-width:0;min-height:min-content}
.pw-cell>.pw-name{flex:none;text-align:center;font-size:1.5em;font-weight:700;line-height:1.2}.pw-cell>.pw-date{flex:none;text-align:center;color:#444;font-size:.92em;margin-bottom:.35em}
.pw-rules{flex:1 1 auto;display:grid;grid-auto-rows:minmax(1.75em,1fr)}
.pw-rule{display:flex;align-items:flex-end;border-bottom:1px solid #bbb;padding:.2em 0 .12em}.pw-rule>div{min-width:0;display:flex;gap:.5em}.pw-rule .pw-box{width:.85em;height:.85em;margin-top:.22em}
.pw-rule .pw-box+span{min-width:0;min-height:1.32em;overflow-wrap:anywhere}
.pw-dinner{flex:none;display:flex;flex-direction:column;justify-content:center;min-height:3.6em;margin-top:.7em;padding:.4em .7em;border:1.4px solid #555;border-radius:.9em;text-align:center}
.pw-dinner .pw-meal b{font-size:1.04em}.pw-dinner .pw-meal span{font-size:.88em}
.pw-events{flex:none;min-height:2.9em;padding-top:.35em;text-align:center;font-weight:650;font-size:.95em}
.pw-in b,.pw-in span,.pw-in div{overflow-wrap:break-word}
@media print{
body.pw-printing,html{margin:0!important;padding:0!important;max-width:none!important;width:auto!important;height:auto!important;min-height:0!important;overflow:visible!important;background:#fff!important;display:block!important}
body.pw-printing>*:not(#printWeek){display:none!important}
body.pw-printing>#printWeek{display:block!important}
.pw-page{width:100vw;height:99.8vh;break-after:page;break-inside:avoid}.pw-page:last-child{break-after:auto}
.pw-in{position:absolute;left:0;top:0;width:100vw;height:99.8vh;--w:1vw}
}
@media print and (orientation:portrait){.pw-side .pw-in{width:99.8vh;height:100vw;--w:.998vh;transform-origin:0 0;transform:translateX(100vw) rotate(90deg)}}
@media print and (orientation:landscape){.pw-page:not(.pw-side) .pw-in{width:99.8vh;height:100vw;--w:.998vh;transform-origin:0 0;transform:translateX(100vw) rotate(90deg)}}`;

function printEsc(text) { return String(text ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); }
function printPages(data, root) {
  const esc = printEsc, days = data.days, withTasks = data.withTasks !== false;
  const top = title => `<div class="pw-top"><b>${esc(title)}</b><span>${esc(data.range)}</span></div>`;
  const meal = m => `<div class="pw-meal">${m.label ? `<small>${esc(m.label)}</small>` : ''}<b>${esc(m.name)}</b>${m.sides.length ? `<span>${m.sides.map(esc).join(', ')}</span>` : ''}</div>`;
  const box = done => `<span class="pw-box${done ? ' on' : ''}"></span>`;
  const task = t => `<div class="pw-task">${box(t.done)}<span>${esc(t.text)}${t.note ? ` <small>${esc(t.note)}</small>` : ''}</span></div>`;
  const events = d => d.events.map(e => `<div class="pw-event">${esc(e)}</div>`).join('');
  const lines = '<div class="pw-lines"></div>';
  const notes = '<div class="pw-notes"><p class="pw-head">Notes</p>' + lines + '</div>';
  const also = data.also?.length ? `<div class="pw-foot"><b>Also this week:</b> ${data.also.map(esc).join(', ')}</div>` : '';
  const daily = data.daily?.length ? `<div class="pw-daily"><p class="pw-head">Daily tasks</p>${days.map(d => `<span>${esc(d.name.slice(0, 3))}</span>`).join('')}${data.daily.map(t => `<div>${esc(t.name)}</div>${t.days.map(on => on ? '<span class="pw-box"></span>' : '<i></i>').join('')}`).join('')}</div>` : '';

  /* Adds one page, shrinks its text until it fits, and says whether it did. */
  const add = (html, side, smallest) => {
    const page = document.createElement('div'); page.className = 'pw-page' + (side ? ' pw-side' : ''); page.innerHTML = `<div class="pw-in">${html}</div>`; root.append(page);
    const inner = page.firstElementChild, spots = side ? [...inner.children] : [inner];
    const fits = () => spots.every(e => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1);
    let k = 1; while (!fits() && k > smallest + .001) { k -= .04; inner.style.setProperty('--k', k.toFixed(2)); }
    return { page, fits: fits() };
  };
  /* Splits what doesn't fit over more pages: build(part) makes one page's html from a list of parts. */
  const spread = (parts, build, side, smallest) => {
    const made = add(build(parts), side, smallest);
    if (made.fits || parts.length < 2) return;
    made.page.remove(); const half = Math.ceil(parts.length / 2);
    spread(parts.slice(0, half), build, side, smallest); spread(parts.slice(half), build, side, smallest);
  };
  const rows = (list, small) => list.map(d => {
    const day = `<div class="pw-day"><b>${esc(d.name.slice(0, 3))}</b><span>${esc(d.date)}</span></div>`, first = small ? '3.6em' : '4.4em';
    const meals = `<div>${d.meals.map(meal).join('')}${withTasks ? '' : events(d)}</div>`, tasks = d.tasks.map(task).join('');
    if (!data.withMeals) return `<div class="pw-row" style="grid-template-columns:${first} ${small ? '1fr' : '1fr 34%'}">${day}<div>${events(d)}${tasks}${small ? lines : ''}</div>${small ? '' : `<div>${lines}</div>`}</div>`;
    return `<div class="pw-row" style="grid-template-columns:${first} ${small ? '1fr 1fr' : '1fr 1.15fr'}">${day}${meals}<div>${withTasks ? events(d) : ''}${tasks}${lines}</div></div>`;
  }).join('');
  const cell = d => `<div class="pw-cell"><div class="pw-name">${esc(d.name)}</div><div class="pw-date">${esc(d.date)}</div>
    <div class="pw-rules">${[...d.tasks, ...(data.daily || []).filter(t => t.days[days.indexOf(d)]).map(t => ({ text: t.name }))].map(t => `<div class="pw-rule"><div>${box(t.done)}<span>${esc(t.text)}</span></div></div>`).join('')}</div>
    <div class="pw-dinner">${d.meals.map(meal).join('')}</div><div class="pw-events">${d.events.map(esc).join('<br>')}</div></div>`;

  /* The shopping list: whole sections in two columns, evened out by height; a long section goes on in the next column. */
  const chunks = list => list.sections.flatMap(s => s.items.map((item, i) => ({ head: s.name, first: !i, item: typeof item === 'string' ? { text: item } : item })));
  const shopHtml = (title, list, blank, cols = 2) => {
    const block = part => { let out = '', now = null; for (const x of part) { if (x.head !== now) { out += (now === null ? '' : '</section>') + `<section><p class="pw-head">${esc(x.head)}${x.first ? '' : ' (continued)'}</p>`; now = x.head; } out += task(x.item); } return out + (out ? '</section>' : ''); };
    return top(title) + `<div class="pw-shop${cols > 2 ? ' is-narrow' : ''}">${share(list, cols, cols).map(part => `<div>${block(part)}</div>`).join('')}</div>` + (blank ? `<div class="pw-notes"><p class="pw-head">${esc(blank)}</p>${lines}</div>` : '');
  };
  /* Shares a list out over n columns or pages of about the same height. A heading weighs about two lines; a break goes where the
     parts are closest to even, at a new section when one is near. */
  const share = (list, n, cols) => {
    const wide = cols > 2 ? 24 : 34, weight = list.map(x => 1 + (x.first ? 2 : 0) + Math.floor((x.item.text.length + (x.item.note || '').length) / wide)), total = weight.reduce((a, b) => a + b, 0), cuts = [0];
    for (let c = 1; c < n; c++) {
      let sum = 0, at = list.length, best = Infinity;
      for (let i = 0; i <= list.length; i++) { const off = Math.abs(total * c / n - sum) + (i < list.length && !list[i].first ? 5 : 0); if (i >= cuts[c - 1] && off < best) { best = off; at = i; } sum += weight[i] || 0; }
      cuts.push(at);
    }
    return cuts.map((from, i) => list.slice(from, cuts[i + 1] ?? list.length));
  };
  /* A list on as few whole pages as it needs, about evenly full, with room to write on the last one. */
  const addList = list => {
    const all = chunks(list), cols = list.cols || 2;
    for (let n = 1; n <= all.length; n++) {
      const parts = share(all, n, cols).filter(part => part.length), made = parts.map((part, i) => add(shopHtml(list.title, part, i === parts.length - 1 && (list.also || 'Also buy'), cols), false, .8));
      if (made.every(x => x.fits) || n === all.length) return;
      made.forEach(x => x.page.remove());
    }
  };
  const shops = data.shop || [];

  if (data.layout === 'half') {
    // Every half is tried on its own first, so the page can be filled two by two.
    const halves = [], tryHalf = (parts, build, smallest) => {
      const made = add(`<div class="pw-half">${build(parts)}</div><div class="pw-half"></div>`, true, smallest); made.page.remove();
      if (made.fits || parts.length < 2) { halves.push(build(parts)); return; }
      const mid = Math.ceil(parts.length / 2); tryHalf(parts.slice(0, mid), build, smallest); tryHalf(parts.slice(mid), build, smallest);
    };
    tryHalf(days, part => top(data.title) + rows(part, true) + (part.includes(days[6]) ? also : ''), .72);
    for (const list of shops) tryHalf(chunks(list), part => shopHtml(list.title, part, 'Also buy'), .76);
    if (daily) halves.push(top('Daily tasks') + daily.replace('>Daily tasks<', '><') + notes);
    if (halves.length % 2) halves.push(top('Notes') + `<div class="pw-notes" style="margin-top:0">${lines}</div>`);
    for (let i = 0; i < halves.length; i += 2) add(`<div class="pw-half">${halves[i]}</div><div class="pw-half">${halves[i + 1]}</div>`, true, .6);
  } else {
    if (data.layout === 'grid') {
      const made = add(top(data.title) + `<div class="pw-grid">${days.slice(0, 4).map(cell).join('')}<div class="pw-cell"><div class="pw-name">Notes</div>${also}</div>${days.slice(4).map(cell).join('')}</div>`, false, .68);
      if (!made.fits) { made.page.remove(); data = { ...data, layout: 'list' }; }
    }
    if (data.layout !== 'grid' && days) spread(days, part => top(data.title) + rows(part) + (part.includes(days[6]) ? also + daily : ''), false, .66);
    for (const list of shops) addList(list);
  }
  /* Blank lines to write on fill the room that is left. */
  for (const e of root.querySelectorAll('.pw-lines')) { const n = Math.floor(e.clientHeight / 24); e.innerHTML = '<i></i>'.repeat(Math.max(0, n)); }
  /* The grid's lines and dinner boxes are level across the page: the boxes in a row are as tall as the tallest, and every day has the
     same number of lines, where a task on two lines of text takes two. */
  const cells = [...root.querySelectorAll('.pw-cell')].filter(c => c.querySelector('.pw-rules'));
  for (const group of [cells.slice(0, 4), cells.slice(4)]) {
    for (const name of ['.pw-dinner', '.pw-events']) { const parts = group.map(c => c.querySelector(name)), tall = Math.max(...parts.map(e => e.offsetHeight)), size = parts[0] && parseFloat(getComputedStyle(parts[0]).fontSize); for (const e of parts) e.style.minHeight = (tall / size).toFixed(2) + 'em'; }
    const rules = group.map(c => c.querySelector('.pw-rules')); if (!rules.length) continue;
    const line = parseFloat(getComputedStyle(rules[0]).fontSize) * 1.75, used = rules.map(e => [...e.children].reduce((n, x) => { const size = Math.max(1, Math.ceil((x.lastElementChild.offsetHeight - 2) / line)); x.style.gridRow = 'span ' + size; return n + size; }, 0));
    const count = Math.max(...used, Math.floor(Math.min(...rules.map(e => e.clientHeight)) / line));
    rules.forEach((e, i) => { e.style.gridTemplateRows = `repeat(${count},minmax(0,1fr))`; e.insertAdjacentHTML('beforeend', '<div class="pw-rule"><div><span class="pw-box"></span><span></span></div></div>'.repeat(count - used[i])); });
  }
}
/* Opens the phone's print screen. The pages stay until the next tap in the app, because Android draws them again when the paper
   or the printer is changed. noScreen() runs when the phone never opened its print screen (some installed apps, Chrome on iPhone). */
function clearPrintedWeek() {
  document.getElementById('printWeek')?.remove(); document.getElementById('printWeekStyle')?.remove(); document.body.classList.remove('pw-printing');
  if (clearPrintedWeek.title) { document.title = clearPrintedWeek.title; clearPrintedWeek.title = ''; }
}
function printWeek(data, noScreen) {
  clearPrintedWeek();
  const style = document.createElement('style'); style.id = 'printWeekStyle'; style.textContent = PRINT_CSS + '@page{margin:0}';
  const root = document.createElement('div'); root.id = 'printWeek'; root.className = 'is-measuring'; root.setAttribute('aria-hidden', 'true');
  document.head.append(style); document.body.append(root); printPages(data, root); root.className = '';
  document.body.classList.add('pw-printing'); clearPrintedWeek.title = document.title; document.title = `${data.title} ${data.range}`;
  let opened = false; const seen = () => { opened = true; };
  window.addEventListener('beforeprint', seen, { once: true });
  const done = event => { if (document.querySelector('[data-print-help]')) return; for (const type of ['pointerdown', 'keydown']) document.removeEventListener(type, done, true); clearPrintedWeek(); };
  setTimeout(() => { for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, done, true); }, 600);
  try { window.print(); } catch (_) {}
  setTimeout(() => { window.removeEventListener('beforeprint', seen); if (!opened && !document.hidden) noScreen(); }, 1500);
}
const PRINT_ICONS = {
  list: '<path d="M5 3h14v18H5z"/><path d="M8 7.5h8M8 12h8M8 16.500h8"/>',
  grid: '<path d="M5 3h14v18H5zM5 12h14M9.700 3v18M14.300 3v18"/>',
  half: '<path d="M3 5h18v14H3z"/><path d="M12 5v14" stroke-dasharray="2 2.200"/><path d="M5.700 9h3.600M5.700 12h3.600M5.700 15h3.600"/>'
};
const PRINT_LAYOUTS = [['list', 'List', 'Days down the page'], ['grid', 'Grid', 'A box to write in for each day'], ['half', 'Half page', 'Two halves to cut apart']];
const PRINT_HELP = 'Your phone didn’t open its print screen. Your pages are ready, so try one of these:';
const PRINT_HELP_STEPS = ['In a browser, open its menu or Share button and tap Print.', 'In the installed app, open this app in Chrome (or Safari on an iPhone) and tap Print there.'];
/* ---------- end of the printed pages ---------- */
