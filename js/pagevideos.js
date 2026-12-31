/* THE WORDS AND SCENES OF THE PAGE VIDEOS ("See what this page does") of Smorgas Chored and Smorgas Today. Made to be changed by hand; js/pagevideo.js plays them.

   TURN A PAGE'S CARD ON: change card: false to card: true at that page below. The card then shows by itself at the top of that page, once for each person.
   With false the video is still there, under the ? (Plan ahead: under the ? on This Week; Smorgas Today: the link at the bottom).

   CHANGE THE WORDS: say: ['Check off', 'your day.'] is the big text of a scene, one part for each line. Keep a line under about 14 letters, so it fits beside the goose.
   CHANGE THE TIME: secs is how long a scene lasts. Aim for 2 to 4 seconds, and nothing standing still for more than 2.
   LEAVE A SCENE OUT: delete everything from its { to its }, and the comma. Things that a later scene needs (a task that was opened, a window) must still happen.
   CHANGE WHAT HAPPENS: do is a list of [when, what, which]. When is in seconds from the start of that scene. Which is a name given in the drawing: class="k-bath" is called 'bath'.
     tap          the finger taps it. The two numbers after it move the finger: 0,0 is the top left corner, 1,1 the bottom right
     open close   a part unfolds or folds, and what is below it moves
     show hide    it appears or fades
     up down      a window comes up or goes away
     go back      a new page slides in or away
     dim          it turns gray, like a step that is done
     on off       a switch, a check, a choice
     text type    [1, 'text', 'name', 'new words'] changes the words; type writes them letter by letter
     drag scroll  [1, 'drag', 'name', [right, down]] and [1, 'scroll', 'name', how far up]. Dragging by [0, 0] is a finger that holds
     count        a timer counts down from that many seconds
     clock        a timer counts up from 0:00
   THE RULE (Elisabeth, 2026-12-31): a video shows what you can do, never how the app works. The page itself only briefly, then one feature at a time.
   AFTER A CHANGE: raise SHELL_VERSION in service-worker.js and APP_VERSION in js/app.js to the same new number, and the two version numbers of today/, and push. Only made-up tasks and names here. */
const pvSvg = (name, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
const PV_ARROW = '<svg class="pv-arrow" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
/* the drawn parts; k is the name the scenes use */
const pvTitle = (text, right = '') => `<div class="pv-title"><span>${text}</span>${right}</div>`, pvTabs = tabs => `<div class="pv-tabs">${tabs.map(([text, on, k = '']) => `<b class="k-${k}${on ? ' pv-on' : ''}">${text}</b>`).join('')}</div>`;
const pvFold = (k, html, cls = '') => `<div class="pv-fold k-${k} ${cls}"><div>${html}</div></div>`, pvAct = (name, text, k = '') => `<div class="pv-act k-${k}">${pvSvg(name)}<span class="k-${k}-word">${text}</span></div>`;
const pvOk = k => `<div class="pv-check"><span class="k-${k}">${pvSvg('check', 24)}</span></div>`, pvWindow = (k, title, html, cls = '') => `<div class="pv-window k-${k} ${cls}"><strong>${title}</strong>${html}</div>`;
const pvSwitch = (k, on) => `<span class="pv-switch k-${k}${on ? ' pv-start-on' : ''}"><i></i></span>`, pvField = (k, hint) => `<div class="pv-field"><span class="k-${k}">${hint}</span></div>`, pvPlus = k => `<div class="pv-plus k-${k}">${pvSvg('plus', 22)}</div>`;
const pvMenu = (name, text, k = '') => `<div class="pv-menu k-${k}">${pvSvg(name, 20)}<span>${text}</span></div>`, pvPick = (text, k = '', on = false) => `<div class="pv-line-row pv-pick k-${k}${on ? ' pv-on' : ''}"><i class="pv-round"></i><span>${text}</span></div>`;
const pvBuy = (text, k = '', right = '') => `<div class="pv-line-row pv-buy k-${k}"><i class="pv-square">${pvSvg('check', 14)}</i><span class="k-${k}-word">${text}</span>${right}</div>`, pvMin = (text, k = '') => `<em class="pv-when k-${k}">${text}</em>`;
const pvDayNo = i => (firstWeekday(appData) + i) % 7, pvDay = i => WEEKDAYS[pvDayNo(i)], pvColor = i => `var(--day-${pvDayNo(i)})`, pvPill = (i, k = '', long = false) => `<em class="pv-pill ${long ? 'pv-long ' : ''}k-${k}" style="background:${pvColor(i)}">${long ? pvDay(i) : pvDay(i).slice(0, 3)}</em>`;
const pvQuickAdd = (k, extra = '') => pvWindow(k, 'Quick add', `<small>Task</small>${pvField(`${k}-name`, 'What needs doing?')}${extra}${pvOk(`${k}-ok`)}`);

/* where you come from, for a page that is not on the bottom bar: the page before it, with the button to tap (k-way). In the first scene: tap way, then hide front */
const pvBar = way => `<div class="pv-bar">${['undo', 'redo', 'suitcase', 'notes', 'settings', 'help'].map(name => `<span class="k-${name === way ? 'way' : ''}">${pvSvg(name, 21)}</span>`).join('')}</div>`;
const pvFront = (way, title, html) => `<div class="pv-front k-front">${pvBar(way)}${title}${html}</div>`;
const pvFrontToday = way => pvFront(way, pvTitle('Today'), `<div class="pv-list"><div class="pv-box pv-day-list"><div class="pv-today-head"><em class="pv-today-date" style="background:${pvColor(0)}">${pvDay(0).slice(0, 3)}<b>11</b></em><b>Today</b></div><small>Daily tasks</small>${pvBuy('Dishes', '', pvMin('15 min'))}${pvBuy('Load of laundry', '', pvMin('15 min'))}<small>Planned tasks</small>${pvBuy('Vacuum downstairs', '', pvMin('30 min'))}${pvBuy('Clean the bathrooms', '', pvMin('20 min'))}</div></div>`);

/* the link at the end of a video goes to the next one here, in the order you would use the pages; the second word is what the link calls it. The last one has no link */
const PAGE_VIDEO_ORDER = [['today', 'Today'], ['week', 'This Week'], ['tasks', 'Tasks'], ['plan', 'Plan ahead'], ['packing', 'Packing'], ['restock', 'Restock'], ['notes', 'Notes']];

const PAGE_VIDEOS = {

today: { card: false,
  page: () => `<div class="k-today-page">${pvTitle('Today')}<div class="pv-list pv-high"><div class="pv-few k-few">${pvSvg('resume')}<b>I have a few minutes</b></div><div class="pv-box pv-day-list pv-in"><div class="pv-today-head"><em class="pv-today-date" style="background:${pvColor(0)}">${pvDay(0).slice(0, 3)}<b>11</b></em><b>Today</b></div>
    <small>Daily tasks</small>${pvBuy('Dishes', 'dishes', pvMin('15 min'))}${pvBuy('Load of laundry', 'laundry', pvMin('15 min'))}<small>Planned tasks</small>${pvBuy('Vacuum downstairs', 'vacuum', pvMin('30 min', 'vacuum-time'))}
    <div>${pvBuy('Clean the bathrooms', 'bath', `<span class="pv-end k-bath-arrow">${PV_ARROW}</span>`)}${pvFold('bath-open', `<div class="pv-steps">${pvBuy('Sink', 'sink')}${pvBuy('Tub', 'tub')}${pvBuy('Floor', 'floor')}</div>`)}</div>${pvFold('extra', pvBuy('Wipe the counters', '', pvMin('10 min')))}</div>
    <div class="pv-coming"><b>Coming up</b><div class="pv-chips-days">${[1, 2, 3, 4, 5, 6].map(i => `<span class="k-chip-${i}" style="background:${pvColor(i)}">${pvDay(i).slice(0, 3)}<b>${11 + i}</b><i>•</i></span>`).join('')}</div>${pvFold('peek', `<div class="pv-box pv-day-list"><div class="pv-today-head" style="background:${pvColor(2)}"><b>${pvDay(2)}, Jan 13</b></div>${pvBuy('Mop the kitchen', '', pvMin('20 min'))}${pvBuy('Water the plants', '', pvMin('5 min'))}</div>`)}</div></div></div>`,
  more: () => pvWindow('time', 'How much time do you have?', `<div class="pv-sizes pv-times">${['5 min', '10 min', '15 min', '30 min', '60 min'].map((text, i) => `<span class="k-min-${i}">${text}</span>`).join('')}</div>`) +
    pvWindow('idea', 'In 10 minutes', `<div class="pv-big">Wipe the counters<small>10 min</small></div><u>Show me a different task</u>${pvOk('idea-ok')}`) +
    `<div class="pv-timer k-timer">${pvSvg('timer', 22)}<span><b>Vacuum downstairs</b><i class="k-clock">0:00</i></span>${pvSvg('pause', 21)}${pvSvg('check', 22)}${pvSvg('close', 20)}</div>`,
  scenes: [
    { say: ['Your day,', 'sorted.'], secs: 1.5 },
    { say: ['Check off', 'as you go.'], secs: 2, do: [[.5, 'tap', 'dishes', .05], [.5, 'on', 'dishes'], [1.2, 'tap', 'laundry', .05], [1.2, 'on', 'laundry']] },
    { say: ['Got a few', 'minutes?'], secs: 4.3, do: [[.8, 'tap', 'few'], [1.05, 'up', 'time'], [1.8, 'tap', 'min-1'], [1.8, 'on', 'min-1'], [1.95, 'down', 'time'], [2.15, 'up', 'idea'], [3.2, 'tap', 'idea-ok'], [3.25, 'down', 'idea'], [3.45, 'open', 'extra']] },
    { say: ['One step', 'at a time.'], secs: 3.1, do: [[.8, 'tap', 'bath-arrow'], [1.05, 'open', 'bath-open'], [1.75, 'tap', 'sink', .05], [1.75, 'on', 'sink'], [2.35, 'tap', 'tub', .05], [2.35, 'on', 'tub']] },
    { say: ['Time how', 'long it takes.'], secs: 2.4, do: [[.5, 'tap', 'vacuum-time'], [.55, 'show', 'timer'], [.7, 'clock', 'clock']] },
    { say: ['See what’s', 'coming up.'], secs: 3.3, do: [[.05, 'hide', 'timer'], [.1, 'scroll', 'today-page', 215], [1.3, 'tap', 'chip-2'], [1.55, 'open', 'peek']] },
  ] },

week: { card: false,
  page: () => { const actions = k => `<div class="pv-actions pv-task-acts">${pvAct('edit', 'Edit task')}${pvAct('check', 'Done')}${pvAct('skip', 'Not this week', `${k}-skip`)}${pvAct('move', 'Reschedule', `${k}-move`)}${pvAct('shuffle', 'Change task', `${k}-change`)}${pvAct('timer', 'Start timer')}</div>`;
    const task = (name, min, k = '', open = false) => `<div class="pv-task"><div class="pv-task-head k-${k}"><span class="k-${k}-name">${name}</span><small class="k-${k}-min">${min} min</small>${PV_ARROW}</div>${open ? pvFold(`${k}-open`, actions(k)) : ''}</div>`;
    const day = (i, html) => `<div class="pv-card pv-weekday pv-in" style="background:${pvColor(i)}"><div class="pv-day k-date-${i}">${pvDay(i).slice(0, 3)}<b>${11 + i}</b></div><div class="pv-tasks">${html}</div></div>`;
    return `<div class="k-week-page">${pvTitle('This Week’s Tasks', `<span class="pv-end pv-icons">${pvSvg('print', 21)}${pvSvg('week', 21)}</span>`)}${pvTabs([['This week', true], ['Next week']])}<div class="pv-list">${day(0, pvFold('busy-line', '<div class="pv-busy">Busy day</div>') + task('Vacuum downstairs', 30) + pvFold('entry', task('Tidy the entry', 10)))}${day(1, pvFold('bath-row', task('Clean the bathrooms', 20, 'bath', true)) + pvFold('counters-row', task('Wipe the counters', 10, 'counters', true)) + pvFold('left', '<div class="pv-left">Not this week (1)</div>'))}${day(2, task('Mop the kitchen', 20) + pvFold('entry-later', task('Tidy the entry', 10)))}${day(3, pvFold('moved', task('Clean the bathrooms', 20)) + task('Empty the trash', 5))}${day(4, task('Change the towels', 5))}${day(5, task('Water the plants', 5))}${day(6, task('Plan the week', 10))}</div></div>`; },
  more: () => pvWindow('days', 'Reschedule to', pvPick('Later this week') + [1, 2, 3, 4].map(i => pvPick(pvPill(i, '', true), `day-${i}`, i === 1)).join('') + pvOk('days-ok')) +
    pvWindow('trade', 'Change Wipe the counters', pvPick('Dust the living room', 'dust') + pvPick('Clean the microwave') + pvPick('Wash the pillows') + pvOk('trade-ok')) +
    pvWindow('kind', `${pvDay(0)}, Jan 11`, pvPick('Normal day', 'normal', true) + pvPick('Busy day', 'busy') + pvPick('Light day') + pvPick('Don’t schedule anything') + pvOk('kind-ok')),
  scenes: [
    { say: ['Your week,', 'planned.'], secs: 1.5 },
    { say: ['Move it to', 'another day.'], secs: 4.6, do: [[.8, 'tap', 'bath', .93], [1.05, 'open', 'bath-open'], [1.75, 'tap', 'bath-move', .4], [2, 'up', 'days'], [2.8, 'tap', 'day-3', .4], [2.8, 'off', 'day-1'], [2.8, 'on', 'day-3'], [3.35, 'tap', 'days-ok'], [3.4, 'down', 'days'], [3.55, 'close', 'bath-row'], [3.7, 'open', 'moved']] },
    { say: ['Swap in', 'another one.'], secs: 4.5, do: [[.8, 'tap', 'counters', .93], [1.05, 'open', 'counters-open'], [1.75, 'tap', 'counters-change', .4], [2, 'up', 'trade'], [2.8, 'tap', 'dust', .4], [2.8, 'on', 'dust'], [3.35, 'tap', 'trade-ok'], [3.4, 'down', 'trade'], [3.55, 'text', 'counters-name', 'Dust the living room']] },
    { say: ['Skip it', 'this week.'], secs: 2, do: [[.7, 'tap', 'counters-skip', .4], [.85, 'close', 'counters-row'], [.95, 'open', 'left']] },
    { say: ['Busy day?', 'Plan less.'], secs: 4.6, do: [[.9, 'tap', 'date-0'], [1.25, 'up', 'kind'], [2.05, 'tap', 'busy', .3], [2.05, 'off', 'normal'], [2.05, 'on', 'busy'], [2.6, 'tap', 'kind-ok'], [2.65, 'down', 'kind'], [2.9, 'open', 'busy-line'], [3.15, 'close', 'entry'], [3.4, 'open', 'entry-later']] },
  ] },

tasks: { card: false,
  page: () => { const row = (name, i, k = '', html = '') => `<div class="pv-thin"><div class="k-${k}">${name}${pvPill(i, `${k}-pill`)}${PV_ARROW}</div>${html}</div>`;
    const list = (name, items) => `<div class="pv-box pv-day-list pv-list-box"><div class="pv-today-head"><b>${name}</b></div>${items}</div>`;
    return pvTitle('<span class="k-page-name">Tasks</span>') + pvTabs([['How often', true, 'tab-often'], ['All tasks'], ['To-do lists', false, 'tab-lists']]) + `<div class="pv-list k-often">${[['Weekly', 4], ['Every few weeks', 3], ['Monthly', 4], ['A few times a year', 7], ['Yearly', 3], ['One-time', 1], ['Completed', 2]].map(([name, count], i) => `<div class="pv-box pv-in"><div class="pv-box-top"><b>${name} (<span${i === 0 ? ' class="k-count"' : ''}>${count}</span>)</b>${PV_ARROW}</div>${i ? '' : pvFold('weekly',
      `<div class="pv-new k-new">${row('Water the plants', 3)}</div>` + row('Clean the bathrooms', 1, 'bath', pvFold('bath-open', `<div class="pv-actions pv-wide">${pvAct('edit', 'Edit task')}${pvAct('check', 'Done')}${pvAct('note', 'Notes')}${pvAct('tag', 'Tags')}${pvAct('pause', 'Pause', 'pause')}${pvAct('move', 'Reschedule')}</div><div class="pv-sides pv-steps-bar"><b>Steps</b><span class="k-steps-add">${pvSvg('plus')}</span></div>${pvFold('steps', '<div class="pv-step-row">Sink</div><div class="pv-step-row">Tub</div><div class="pv-step-row">Floor</div>')}`)) + row('Change the towels', 4) + row('Vacuum downstairs', 0) + '<div style="height:6px"></div>')}</div>`).join('')}</div>
      <div class="pv-list k-lists">${list('Saturday errands', pvBuy('Drop off the library books', 'books') + pvBuy('Pick up the dry cleaning', 'cleaning') + pvBuy('Buy birthday candles', 'candles'))}${list('For the helper', pvBuy('Mop the floors') + pvBuy('Clean the oven') + pvBuy('Wash the windows'))}</div>` + pvPlus('plus'); },
  more: () => pvQuickAdd('quick', `<div class="pv-line-row pv-plain">${pvSwitch('repeats')}<span>Repeats</span></div>${pvFold('every', '<small>Schedule</small><div class="pv-every"><span>About every</span><span>1</span><span>week</span></div>')}`) +
    pvWindow('split', 'Steps', `<small>Steps, one per line</small><div class="pv-field pv-area"><span class="k-line-1"></span><span class="k-line-2"></span><span class="k-line-3"></span></div>${pvOk('split-ok')}`),
  scenes: [
    { say: ['All your', 'chores.'], secs: 1.5 },
    { say: ['Add one', 'in seconds.'], secs: 5.1, do: [[.8, 'tap', 'plus'], [1.05, 'up', 'quick'], [1.45, 'type', 'quick-name', 'Water the plants'], [2.6, 'tap', 'repeats'], [2.6, 'on', 'repeats'], [2.85, 'open', 'every'], [3.75, 'tap', 'quick-ok'], [3.8, 'down', 'quick'], [3.95, 'open', 'weekly'], [3.95, 'text', 'count', '5']] },
    { say: ['Split up', 'a big one.'], secs: 5.1, do: [[.8, 'tap', 'bath', .94], [1.05, 'open', 'bath-open'], [1.75, 'tap', 'steps-add'], [2, 'up', 'split'], [2.4, 'type', 'line-1', 'Sink'], [2.75, 'type', 'line-2', 'Tub'], [3.1, 'type', 'line-3', 'Floor'], [3.8, 'tap', 'split-ok'], [3.85, 'down', 'split'], [4, 'open', 'steps']] },
    { say: ['Pause it', 'for now.'], secs: 2, do: [[.7, 'tap', 'pause', .4], [.75, 'text', 'pause-word', 'Resume'], [.75, 'dim', 'bath'], [.75, 'hide', 'bath-pill']] },
    { say: ['Make lists', 'to reuse.'], secs: 3, do: [[.5, 'tap', 'tab-lists'], [.5, 'off', 'tab-often'], [.5, 'on', 'tab-lists'], [.5, 'hide', 'often'], [.5, 'show', 'lists'], [1.35, 'tap', 'books', .05], [1.35, 'on', 'books'], [2, 'tap', 'cleaning', .05], [2, 'on', 'cleaning']] },
  ] },

plan: { card: false,
  page: () => `<div class="pv-title"><span>Plan ahead</span></div><div class="pv-month pv-in">January 2027</div><div class="pv-cal">${WEEKDAYS.map((d, i) => `<em style="background:var(--day-${i})">${d[0]}</em>`).join('')}${Array.from({ length: 28 }, (_, i) => i + 4).map(n => `<span class="k-d-${n}${n === 11 ? ' pv-now' : ''}${n < 11 ? ' pv-past' : ''}">${n}</span>`).join('')}</div><div class="pv-list pv-after-cal"><div class="pv-add k-add">${pvSvg('plus', 20)}Add to the calendar</div><small>Coming up</small>${pvFold('row-1', '<div class="pv-coming-row">Wed, Jan 13<b>Dentist</b>Appointment · 2–3 PM</div>')}${pvFold('row-2', `<div class="pv-coming-row">Fri, Jan 22 – Sun, Jan 24<b>Lake cabin</b><span class="pv-end">${pvSvg('suitcase', 22)}</span></div>`)}${pvFold('row-3', '<div class="pv-coming-row">Sat, Jan 30<b>Grandma’s birthday</b>Shop for a gift: Jan 20</div>')}</div>`,
  more: () => pvFront('', pvTitle('This Week’s Tasks', `<span class="pv-end pv-icons">${pvSvg('print', 21)}<span class="k-way">${pvSvg('week', 21)}</span></span>`) + pvTabs([['This week', true], ['Next week']]),
    `<div class="pv-list pv-front-week">${[['Vacuum downstairs', 30], ['Clean the bathrooms', 20], ['Mop the kitchen', 20], ['Empty the trash', 5], ['Change the towels', 5], ['Water the plants', 5]].map(([name, min], i) => `<div class="pv-card pv-weekday" style="background:${pvColor(i)}"><div class="pv-day">${pvDay(i).slice(0, 3)}<b>${11 + i}</b></div><div class="pv-tasks"><div class="pv-task"><div class="pv-task-head"><span>${name}</span><small>${min} min</small>${PV_ARROW}</div></div></div></div>`).join('')}</div>`) +
    pvWindow('new', 'Add to the calendar', `${pvField('name', 'What’s on, like Dentist')}<small>Kind</small>${pvPick('Appointment', 'kind-1', true)}${pvPick('Trip', 'kind-2')}${pvPick('Company')}${pvPick('Birthday', 'kind-4')}<small>When</small><div class="pv-field pv-typed"><span class="k-when">Mon, Jan 11</span><span class="pv-end">${pvSvg('week')}</span></div>${pvOk('ok')}`),
  scenes: [
    { say: ['Look', 'ahead.'], secs: 2.5, do: [[.95, 'tap', 'way'], [1.2, 'hide', 'front']] },
    { say: ['Big day?', 'Do less.'], secs: 4.7, do: [[.8, 'tap', 'add', .4], [1.05, 'up', 'new'], [1.55, 'type', 'name', 'Dentist'], [2.25, 'tap', 'when', .5], [2.3, 'text', 'when', 'Wed, Jan 13, 2–3 PM'], [3.2, 'tap', 'ok'], [3.25, 'down', 'new'], [3.45, 'open', 'row-1'], [3.45, 'on', 'd-13']] },
    { say: ['No chores', 'on a trip.'], secs: 4.8, do: [[.8, 'tap', 'add', .4], [.8, 'text', 'when', 'Fri, Jan 22 – Sun, Jan 24'], [1.05, 'up', 'new'], [1.05, 'type', 'name', ' '], [1.7, 'tap', 'kind-2', .2], [1.7, 'off', 'kind-1'], [1.7, 'on', 'kind-2'], [2.1, 'type', 'name', 'Lake cabin'], [3.3, 'tap', 'ok'], [3.35, 'down', 'new'], [3.55, 'open', 'row-2'], [3.55, 'on', 'd-22'], [3.6, 'on', 'd-23'], [3.65, 'on', 'd-24']] },
    { say: ['Never miss', 'a birthday.'], secs: 4.8, do: [[.8, 'tap', 'add', .4], [.8, 'text', 'when', 'Sat, Jan 30'], [1.05, 'up', 'new'], [1.05, 'type', 'name', ' '], [1.7, 'tap', 'kind-4', .25], [1.7, 'off', 'kind-2'], [1.7, 'on', 'kind-4'], [2.1, 'type', 'name', 'Grandma'], [3.3, 'tap', 'ok'], [3.35, 'down', 'new'], [3.55, 'open', 'row-3'], [3.55, 'on', 'd-30']] },
  ] },

packing: { card: false,
  page: () => { const part = (name, html, k = '') => `<div class="pv-part pv-in"><b>${name}</b>${html}</div>`;
    return pvTitle('Lake cabin') + pvTabs([['Pack', true, 'tab-pack'], ['Trip prep', false, 'tab-prep'], ['Notes', false, 'tab-notes']]) +
      `<div class="pv-list pv-inset k-pack"><div class="pv-count"><span class="k-packed">0 of 9 packed</span><u class="k-master">Master list</u></div>${part('Clothes', pvBuy('Rain jackets', 'jackets') + pvBuy('Socks (0 of 6)', 'socks') + pvBuy('Sweaters', 'sweaters'))}${part('Toiletries', pvBuy('Toothbrushes', 'brushes') + pvBuy('Sunscreen'))}${part('Gear', pvFold('tent', pvBuy('Tent')) + pvBuy('Flashlights'))}</div>
      <div class="pv-list pv-inset k-prep">${part('The week before', pvBuy('Stop the mail', 'mail') + pvBuy('Check the tires', 'tires')).replace('pv-in', '')}${part('The day before', pvBuy('Empty the fridge', 'fridge') + pvBuy('Water the plants')).replace('pv-in', '')}${part('After returning', pvBuy('Unpack')).replace('pv-in', '')}</div>
      <div class="pv-list pv-inset k-notes"><div class="pv-count">For your next trip</div>${pvField('note', 'Add a note')}${pvFold('note-row', '<div class="pv-line-row">Bring a second flashlight</div>')}</div>`; },
  more: () => pvFrontToday('suitcase') + pvWindow('list', `Master list<span class="pv-end k-list-x">${pvSvg('close', 22)}</span>`, ['Rain jackets', 'Sweaters', 'Sunscreen', 'Tent', 'Flashlights'].map((text, i) => `<div class="pv-line-row k-item-${i}">${pvSwitch(`switch-${i}`)}<span>${text}</span></div>`).join(''), 'pv-sheet'),
  scenes: [
    { say: ['Packing,', 'made easy.'], secs: 2.5, do: [[.95, 'tap', 'way'], [1.2, 'hide', 'front']] },
    { say: ['Tap what’s', 'packed.'], secs: 2.8, do: [[.5, 'tap', 'jackets', .05], [.5, 'on', 'jackets'], [.5, 'text', 'packed', '1 of 9 packed'], [1.1, 'tap', 'socks', .05], [1.1, 'text', 'socks-word', 'Socks (1 of 6)'], [1.4, 'tap', 'socks', .05], [1.4, 'text', 'socks-word', 'Socks (2 of 6)'], [2.05, 'tap', 'sweaters', .05], [2.05, 'on', 'sweaters'], [2.05, 'text', 'packed', '2 of 9 packed']] },
    { say: ['Leave out', 'the extras.'], secs: 3.7, do: [[.8, 'tap', 'master'], [1.05, 'up', 'list'], [1.9, 'tap', 'switch-3'], [1.9, 'off', 'switch-3'], [1.9, 'off', 'item-3'], [2.6, 'tap', 'list-x'], [2.65, 'down', 'list'], [2.8, 'close', 'tent'], [2.8, 'text', 'packed', '2 of 8 packed']] },
    { say: ['Get ready', 'to go.'], secs: 2.7, do: [[.5, 'tap', 'tab-prep'], [.5, 'off', 'tab-pack'], [.5, 'on', 'tab-prep'], [.5, 'hide', 'pack'], [.5, 'show', 'prep'], [1.25, 'tap', 'mail', .05], [1.25, 'on', 'mail'], [1.85, 'tap', 'fridge', .05], [1.85, 'on', 'fridge']] },
    { say: ['Remember it', 'next time.'], secs: 3.8, do: [[.5, 'tap', 'tab-notes'], [.5, 'off', 'tab-prep'], [.5, 'on', 'tab-notes'], [.5, 'hide', 'prep'], [.5, 'show', 'notes'], [1.25, 'tap', 'note', .5], [1.45, 'type', 'note', 'Bring a second flashlight'], [2.85, 'type', 'note', ' ', .05], [2.9, 'open', 'note-row']] },
  ] },

restock: { card: false,
  page: () => { const supply = (text, k = '') => `<div class="pv-line-row pv-in">${pvSwitch(`${k}-switch`)}<span class="k-${k}">${text}</span></div>`;
    return pvTitle('Restock List') + `<div class="pv-list pv-inset pv-high"><small>To buy</small>${pvFold('buy-1', pvBuy('Dish soap', 'buy-soap'))}${pvFold('buy-2', pvBuy('Batteries', 'buy-batteries'))}<small class="pv-gap">All supplies</small>${supply('Air filters', 'filters')}${supply('Batteries', 'batteries')}${supply('Dish soap', 'soap')}${supply('Laundry detergent')}${supply('Light bulbs')}${supply('Paper towels')}${supply('Sponges')}</div>` + pvPlus('plus') + `<div class="pv-nav k-nav">${[['today', 'Today'], ['week', 'This Week'], ['tasks', 'Tasks'], ['restock', 'Restock']].map(([k, text]) => `<span class="k-nav-${k}${k === 'restock' ? ' pv-now' : ''}">${text}</span>`).join('')}</div>`; },
  more: () => pvWindow('supply', 'Edit supply', `${pvField('supply-name', 'Air filters').replace('pv-field', 'pv-field pv-typed')}<div class="pv-uses"><b>Tasks that use it</b><span class="k-use-add">${pvSvg('plus', 21)}</span></div>${pvFold('use', '<div class="pv-line-row">Change the air filter</div>')}${pvOk('supply-ok')}`) +
    `<div class="pv-screen k-ask"><div class="pv-name">Today</div><div class="pv-box pv-day-list pv-late">${pvFold('asked', '<small>Restock</small><div class="pv-asks"><b>Air filters: running low?</b><div><span class="pv-button k-ask-yes">Add to list</span><span class="pv-button pv-plain-button">Still have some</span></div></div>')}<small>Planned tasks</small>${pvBuy('Change the air filter', '', pvMin('10 min'))}${pvBuy('Vacuum downstairs', '', pvMin('30 min'))}</div></div>`,
  scenes: [
    { say: ['Never', 'run out.'], secs: 1.5 },
    { say: ['Almost out?', 'Tap it.'], secs: 2.7, do: [[.5, 'tap', 'soap-switch'], [.5, 'on', 'soap-switch'], [.65, 'open', 'buy-1'], [1.5, 'tap', 'batteries-switch'], [1.5, 'on', 'batteries-switch'], [1.65, 'open', 'buy-2']] },
    { say: ['Shop from', 'your list.'], secs: 2.2, do: [[.5, 'tap', 'buy-soap', .05], [.5, 'on', 'buy-soap'], [1.2, 'tap', 'buy-batteries', .05], [1.2, 'on', 'buy-batteries']] },
    { say: ['Link it to', 'a chore.'], secs: 3.7, do: [[.8, 'tap', 'filters'], [1.05, 'up', 'supply'], [1.8, 'tap', 'use-add'], [2.05, 'open', 'use'], [2.95, 'tap', 'supply-ok'], [3, 'down', 'supply']] },
    { say: ['Get asked', 'in time.'], secs: 3.5, do: [[.1, 'show', 'nav'], [.8, 'tap', 'nav-today'], [1.05, 'go', 'ask'], [2.2, 'tap', 'ask-yes'], [2.4, 'close', 'asked']] },
  ] },

notes: { card: false,
  page: () => { const note = (title, line, k = '') => `<div class="pv-box pv-note-card pv-in k-${k}"><b>${title}</b><span>${line}</span></div>`;
    return pvTitle('Notes') + `<div class="pv-list pv-high">${pvField('search', 'Search notes')}${pvFold('mine', '<div class="pv-box pv-note-card"><b>Filter sizes</b><span>Furnace: 16 x 25 x 1</span></div>')}${pvFold('note-1', note('Paint colors', 'Hall: Soft Gray', 'paint'))}${note('Living room ideas', 'Hang the new shelf', 'ideas')}${pvFold('note-3', note('What guests can’t eat', 'Sam: peanuts') + note('Garden plan', 'Tomatoes by the fence') + note('Movies to watch', 'The one with the lighthouse'))}</div>` + pvPlus('plus'); },
  more: () => pvFrontToday('notes') + pvWindow('new', 'New note', `<small>Title</small>${pvField('new-title', '')}<small>Note</small>${pvField('new-text', '')}${pvOk('new-ok')}`) +
    pvWindow('open', 'Living room ideas', '<div class="pv-note-line k-line">Hang the new shelf</div><div class="pv-note-line">Warm white lamp</div><div class="pv-note-line">Measure the rug</div>', 'pv-sheet') +
    pvWindow('menu', 'Hang the new shelf', pvMenu('tasks', 'Make a task', 'make') + pvMenu('edit', 'Edit note'), 'pv-sheet') + pvQuickAdd('quick') +
    `<div class="pv-screen k-done"><div class="pv-name">Tasks</div><div class="pv-box pv-day-list pv-late"><div class="pv-today-head"><b>One-time (3)</b></div><div class="pv-line-row pv-fresh">Hang the new shelf</div><div class="pv-line-row">Fix the gate</div><div class="pv-line-row">Sort the photos</div></div></div>`,
  scenes: [
    { say: ['Keep it', 'handy.'], secs: 2.5, do: [[.95, 'tap', 'way'], [1.2, 'hide', 'front']] },
    { say: ['Write it', 'down.'], secs: 4.5, do: [[.8, 'tap', 'plus'], [1.05, 'up', 'new'], [1.45, 'type', 'new-title', 'Filter sizes'], [2.2, 'type', 'new-text', 'Furnace: 16 x 25 x 1'], [3.4, 'tap', 'new-ok'], [3.45, 'down', 'new'], [3.6, 'open', 'mine']] },
    { say: ['Find it', 'again fast.'], secs: 3, do: [[.5, 'tap', 'search', .3], [.7, 'type', 'search', 'shelf'], [1.1, 'close', 'mine'], [1.1, 'close', 'note-1'], [1.1, 'close', 'note-3']] },
    { say: ['Turn a line', 'into a task.'], secs: 5.9, do: [[.8, 'tap', 'ideas', .4], [1.05, 'up', 'open'], [1.75, 'drag', 'line', [0, 0], .6], [2.4, 'down', 'open'], [2.55, 'up', 'menu'], [3.2, 'tap', 'make', .4], [3.25, 'down', 'menu'], [3.4, 'type', 'quick-name', 'Hang the new shelf', .1], [3.45, 'up', 'quick'], [4.25, 'tap', 'quick-ok'], [4.3, 'down', 'quick'], [4.45, 'go', 'done']] },
  ] },

/* Smorgas Today, the third app (today/), its one page */
smorgastoday: { card: false,
  page: () => `<div class="pv-list pv-top-list"><div class="pv-card pv-weekday pv-in k-dinner" style="background:${pvColor(0)}"><div class="pv-day">${pvDay(0).slice(0, 3)}<b>11</b></div><div class="pv-tasks"><div class="pv-meal">Fish stick tacos</div></div></div><div class="pv-box pv-day-list pv-in"><small>Meal prep</small>${pvBuy('Thaw the fish sticks', 'thaw')}<small>Daily tasks</small>${pvBuy('Dishes', 'dishes', pvMin('15 min'))}${pvBuy('Load of laundry', 'laundry', pvMin('15 min'))}<small>Planned tasks</small>${pvBuy('Vacuum downstairs', 'vacuum', pvMin('30 min'))}${pvFold('added', pvBuy('Call the plumber'))}</div></div>` + pvPlus('plus'),
  more: () => pvQuickAdd('quick', `<small>When</small><div class="pv-field pv-typed">Today<span class="pv-end">${pvSvg('week')}</span></div>`) +
    `<div class="pv-screen k-recipe"><div class="pv-name">Fish stick tacos</div><strong>Ingredients</strong>${['12 fish sticks', '2 cups shredded cabbage', '¼ cup sour cream', '1 lime', '8 small tortillas', '1 avocado, sliced'].map(text => `<div class="pv-line pv-late">${text}</div>`).join('')}<strong class="pv-late">Steps</strong>${['Bake the fish sticks for 12 minutes, until crisp.', 'Mix the cabbage with the sour cream and lime juice.', 'Warm the tortillas and fill them.'].map((text, i) => `<div class="pv-line pv-step pv-late">${i + 1}. ${text}</div>`).join('')}</div>`,
  scenes: [
    { say: ['Just what’s', 'for today.'], secs: 1.7 },
    { say: ['Check off', 'as you go.'], secs: 2.6, do: [[.5, 'tap', 'thaw', .05], [.5, 'on', 'thaw'], [1.15, 'tap', 'dishes', .05], [1.15, 'on', 'dishes'], [1.8, 'tap', 'vacuum', .05], [1.8, 'on', 'vacuum']] },
    { say: ['Add one', 'for today.'], secs: 4.2, do: [[.8, 'tap', 'plus'], [1.05, 'up', 'quick'], [1.5, 'type', 'quick-name', 'Call the plumber'], [3, 'tap', 'quick-ok'], [3.05, 'down', 'quick'], [3.25, 'open', 'added']] },
    { say: ['Tap dinner', 'and cook.'], secs: 3.2, do: [[.8, 'tap', 'dinner', .5], [1.05, 'go', 'recipe']] },
  ] },

};
