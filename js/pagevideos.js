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
    { say: ['Got a few', 'minutes?'], secs: 3.7, do: [[.4, 'tap', 'few'], [.45, 'up', 'time'], [1.2, 'tap', 'min-1'], [1.2, 'on', 'min-1'], [1.35, 'down', 'time'], [1.55, 'up', 'idea'], [2.6, 'tap', 'idea-ok'], [2.65, 'down', 'idea'], [2.85, 'open', 'extra']] },
    { say: ['One step', 'at a time.'], secs: 2.5, do: [[.4, 'tap', 'bath-arrow'], [.45, 'open', 'bath-open'], [1.15, 'tap', 'sink', .05], [1.15, 'on', 'sink'], [1.75, 'tap', 'tub', .05], [1.75, 'on', 'tub']] },
    { say: ['Time how', 'long it takes.'], secs: 2.4, do: [[.5, 'tap', 'vacuum-time'], [.55, 'show', 'timer'], [.7, 'clock', 'clock']] },
    { say: ['See what’s', 'coming up.'], secs: 2.8, do: [[.05, 'hide', 'timer'], [.1, 'scroll', 'today-page', 215], [1, 'tap', 'chip-2'], [1.05, 'open', 'peek']] },
  ] },

week: { card: false,
  page: () => { const actions = k => `<div class="pv-actions pv-task-acts">${pvAct('edit', 'Edit task')}${pvAct('check', 'Done')}${pvAct('skip', 'Not this week', `${k}-skip`)}${pvAct('move', 'Reschedule', `${k}-move`)}${pvAct('shuffle', 'Change task', `${k}-change`)}${pvAct('timer', 'Start timer')}</div>`;
    const task = (name, min, k = '', open = false) => `<div class="pv-task"><div class="pv-task-head k-${k}"><span class="k-${k}-name">${name}</span><small class="k-${k}-min">${min} min</small>${PV_ARROW}</div>${open ? pvFold(`${k}-open`, actions(k)) : ''}</div>`;
    const day = (i, html) => `<div class="pv-card pv-weekday pv-in" style="background:${pvColor(i)}"><div class="pv-day k-date-${i}">${pvDay(i).slice(0, 3)}<b>${11 + i}</b></div><div class="pv-tasks">${html}</div></div>`;
    return `<div class="k-week-page">${pvTitle('This Week’s Tasks', `<span class="pv-end pv-icons">${pvSvg('print', 21)}${pvSvg('week', 21)}</span>`)}${pvTabs([['This week', true], ['Next week']])}<div class="pv-list">${day(0, task('Vacuum downstairs', 30))}${day(1, pvFold('bath-row', task('Clean the bathrooms', 20, 'bath', true)) + pvFold('counters-row', task('Wipe the counters', 10, 'counters', true)) + pvFold('left', '<div class="pv-left">Not this week (1)</div>'))}${day(2, task('Mop the kitchen', 20))}${day(3, pvFold('moved', task('Clean the bathrooms', 20)) + task('Empty the trash', 5))}${day(4, pvFold('entry', task('Tidy the entry', 10)) + task('Change the towels', 5))}${day(5, pvFold('entry-later', task('Tidy the entry', 10)) + task('Water the plants', 5))}${day(6, task('Plan the week', 10))}</div></div>`; },
  more: () => pvWindow('days', 'Reschedule to', pvPick('Later this week') + [1, 2, 3, 4].map(i => pvPick(pvPill(i, '', true), `day-${i}`, i === 1)).join('') + pvOk('days-ok')) +
    pvWindow('trade', 'Change Wipe the counters', pvPick('Dust the living room', 'dust') + pvPick('Clean the microwave') + pvPick('Wash the pillows') + pvOk('trade-ok')) +
    pvWindow('kind', `${pvDay(4)}, Jan 15`, pvPick('Normal day', 'normal', true) + pvPick('Busy day', 'busy') + pvPick('Light day') + pvPick('Don’t schedule anything') + pvOk('kind-ok')),
  scenes: [
    { say: ['Your week,', 'planned.'], secs: 1.5 },
    { say: ['Move it to', 'another day.'], secs: 3.8, do: [[.4, 'tap', 'bath', .93], [.45, 'open', 'bath-open'], [1.15, 'tap', 'bath-move', .4], [1.2, 'up', 'days'], [2, 'tap', 'day-3', .4], [2, 'off', 'day-1'], [2, 'on', 'day-3'], [2.55, 'tap', 'days-ok'], [2.6, 'down', 'days'], [2.75, 'close', 'bath-row'], [2.9, 'open', 'moved']] },
    { say: ['Swap in', 'another one.'], secs: 3.7, do: [[.4, 'tap', 'counters', .93], [.45, 'open', 'counters-open'], [1.15, 'tap', 'counters-change', .4], [1.2, 'up', 'trade'], [2, 'tap', 'dust', .4], [2, 'on', 'dust'], [2.55, 'tap', 'trade-ok'], [2.6, 'down', 'trade'], [2.75, 'text', 'counters-name', 'Dust the living room']] },
    { say: ['Skip it', 'this week.'], secs: 2, do: [[.7, 'tap', 'counters-skip', .4], [.85, 'close', 'counters-row'], [.95, 'open', 'left']] },
    { say: ['Busy day?', 'Plan less.'], secs: 3.7, do: [[.1, 'scroll', 'week-page', 90], [.8, 'tap', 'date-4'], [.85, 'up', 'kind'], [1.65, 'tap', 'busy', .3], [1.65, 'off', 'normal'], [1.65, 'on', 'busy'], [2.2, 'tap', 'kind-ok'], [2.25, 'down', 'kind'], [2.45, 'close', 'entry'], [2.55, 'open', 'entry-later']] },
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
    { say: ['Add one', 'in seconds.'], secs: 4.4, do: [[.4, 'tap', 'plus'], [.45, 'up', 'quick'], [.85, 'type', 'quick-name', 'Water the plants'], [2, 'tap', 'repeats'], [2, 'on', 'repeats'], [2.1, 'open', 'every'], [3, 'tap', 'quick-ok'], [3.05, 'down', 'quick'], [3.2, 'open', 'weekly'], [3.2, 'text', 'count', '5']] },
    { say: ['Split up', 'a big one.'], secs: 4.3, do: [[.4, 'tap', 'bath', .94], [.45, 'open', 'bath-open'], [1.15, 'tap', 'steps-add'], [1.2, 'up', 'split'], [1.6, 'type', 'line-1', 'Sink'], [1.95, 'type', 'line-2', 'Tub'], [2.3, 'type', 'line-3', 'Floor'], [3, 'tap', 'split-ok'], [3.05, 'down', 'split'], [3.2, 'open', 'steps']] },
    { say: ['Pause it', 'for now.'], secs: 2, do: [[.7, 'tap', 'pause', .4], [.75, 'text', 'pause-word', 'Resume'], [.75, 'dim', 'bath'], [.75, 'hide', 'bath-pill']] },
    { say: ['Make lists', 'to reuse.'], secs: 3, do: [[.45, 'tap', 'tab-lists'], [.45, 'off', 'tab-often'], [.45, 'on', 'tab-lists'], [.45, 'hide', 'often'], [.45, 'show', 'lists'], [1.3, 'tap', 'books', .05], [1.3, 'on', 'books'], [1.95, 'tap', 'cleaning', .05], [1.95, 'on', 'cleaning']] },
  ] },

plan: { card: false,
  page: () => `<div class="pv-title"><span>Plan ahead</span></div><div class="pv-month pv-in">January 2027</div><div class="pv-cal">${WEEKDAYS.map((d, i) => `<em style="background:var(--day-${i})">${d[0]}</em>`).join('')}${Array.from({ length: 28 }, (_, i) => i + 4).map(n => `<span class="k-d-${n}${n === 11 ? ' pv-now' : ''}${n < 11 ? ' pv-past' : ''}">${n}</span>`).join('')}</div><div class="pv-list pv-after-cal"><div class="pv-add k-add">${pvSvg('plus', 20)}Add to the calendar</div><small>Coming up</small>${pvFold('row-1', '<div class="pv-coming-row">Wed, Jan 13<b>Dentist</b>Appointment · 2–3 PM</div>')}${pvFold('row-2', `<div class="pv-coming-row">Fri, Jan 22 – Sun, Jan 24<b>Lake cabin</b><span class="pv-end">${pvSvg('suitcase', 22)}</span></div>`)}${pvFold('row-3', '<div class="pv-coming-row">Sat, Jan 30<b>Grandma’s birthday</b>Shop for a gift: Jan 20</div>')}</div>`,
  more: () => pvWindow('new', 'Add to the calendar', `${pvField('name', 'What’s on, like Dentist')}<small>Kind</small>${pvPick('Appointment', 'kind-1', true)}${pvPick('Trip', 'kind-2')}${pvPick('Company')}${pvPick('Birthday', 'kind-4')}<small>When</small><div class="pv-field pv-typed"><span class="k-when">Mon, Jan 11</span><span class="pv-end">${pvSvg('week')}</span></div>${pvOk('ok')}`),
  scenes: [
    { say: ['Look', 'ahead.'], secs: 1.4 },
    { say: ['Big day?', 'Do less.'], secs: 4.1, do: [[.4, 'tap', 'add', .4], [.45, 'up', 'new'], [.95, 'type', 'name', 'Dentist'], [1.6, 'text', 'when', 'Wed, Jan 13, 2–3 PM'], [2.6, 'tap', 'ok'], [2.65, 'down', 'new'], [2.85, 'open', 'row-1'], [2.85, 'on', 'd-13']] },
    { say: ['No chores', 'on a trip.'], secs: 4.2, do: [[.4, 'tap', 'add', .4], [.4, 'text', 'when', 'Fri, Jan 22 – Sun, Jan 24'], [.45, 'up', 'new'], [.45, 'type', 'name', ' '], [1.1, 'tap', 'kind-2', .2], [1.1, 'off', 'kind-1'], [1.1, 'on', 'kind-2'], [1.5, 'type', 'name', 'Lake cabin'], [2.7, 'tap', 'ok'], [2.75, 'down', 'new'], [2.95, 'open', 'row-2'], [2.95, 'on', 'd-22'], [3, 'on', 'd-23'], [3.05, 'on', 'd-24']] },
    { say: ['Never miss', 'a birthday.'], secs: 4.2, do: [[.4, 'tap', 'add', .4], [.4, 'text', 'when', 'Sat, Jan 30'], [.45, 'up', 'new'], [.45, 'type', 'name', ' '], [1.1, 'tap', 'kind-4', .25], [1.1, 'off', 'kind-2'], [1.1, 'on', 'kind-4'], [1.5, 'type', 'name', 'Grandma'], [2.7, 'tap', 'ok'], [2.75, 'down', 'new'], [2.95, 'open', 'row-3'], [2.95, 'on', 'd-30']] },
  ] },

packing: { card: false,
  page: () => { const part = (name, html, k = '') => `<div class="pv-part pv-in"><b>${name}</b>${html}</div>`;
    return pvTitle('Lake cabin') + pvTabs([['Pack', true, 'tab-pack'], ['Trip prep', false, 'tab-prep'], ['Notes', false, 'tab-notes']]) +
      `<div class="pv-list pv-inset k-pack"><div class="pv-count"><span class="k-packed">0 of 9 packed</span><u class="k-master">Master list</u></div>${part('Clothes', pvBuy('Rain jackets', 'jackets') + pvBuy('Socks (0 of 6)', 'socks') + pvBuy('Sweaters', 'sweaters'))}${part('Toiletries', pvBuy('Toothbrushes', 'brushes') + pvBuy('Sunscreen'))}${part('Gear', pvFold('tent', pvBuy('Tent')) + pvBuy('Flashlights'))}</div>
      <div class="pv-list pv-inset k-prep">${part('The week before', pvBuy('Stop the mail', 'mail') + pvBuy('Check the tires', 'tires')).replace('pv-in', '')}${part('The day before', pvBuy('Empty the fridge', 'fridge') + pvBuy('Water the plants')).replace('pv-in', '')}${part('After returning', pvBuy('Unpack')).replace('pv-in', '')}</div>
      <div class="pv-list pv-inset k-notes"><div class="pv-count">For your next trip</div>${pvField('note', 'Add a note')}${pvFold('note-row', '<div class="pv-line-row">Bring a second flashlight</div>')}</div>`; },
  more: () => pvWindow('list', `Master list<span class="pv-end k-list-x">${pvSvg('close', 22)}</span>`, ['Rain jackets', 'Sweaters', 'Sunscreen', 'Tent', 'Flashlights'].map((text, i) => `<div class="pv-line-row k-item-${i}">${pvSwitch(`switch-${i}`)}<span>${text}</span></div>`).join(''), 'pv-sheet'),
  scenes: [
    { say: ['Packing,', 'made easy.'], secs: 1.5 },
    { say: ['Tap what’s', 'packed.'], secs: 2.8, do: [[.5, 'tap', 'jackets', .05], [.5, 'on', 'jackets'], [.5, 'text', 'packed', '1 of 9 packed'], [1.1, 'tap', 'socks', .05], [1.1, 'text', 'socks-word', 'Socks (1 of 6)'], [1.4, 'tap', 'socks', .05], [1.4, 'text', 'socks-word', 'Socks (2 of 6)'], [2.05, 'tap', 'sweaters', .05], [2.05, 'on', 'sweaters'], [2.05, 'text', 'packed', '2 of 9 packed']] },
    { say: ['Leave out', 'the extras.'], secs: 3.1, do: [[.4, 'tap', 'master'], [.45, 'up', 'list'], [1.3, 'tap', 'switch-3'], [1.3, 'off', 'switch-3'], [1.3, 'off', 'item-3'], [2, 'tap', 'list-x'], [2.05, 'down', 'list'], [2.2, 'close', 'tent'], [2.2, 'text', 'packed', '2 of 8 packed']] },
    { say: ['Get ready', 'to go.'], secs: 2.7, do: [[.45, 'tap', 'tab-prep'], [.45, 'off', 'tab-pack'], [.45, 'on', 'tab-prep'], [.45, 'hide', 'pack'], [.45, 'show', 'prep'], [1.2, 'tap', 'mail', .05], [1.2, 'on', 'mail'], [1.8, 'tap', 'fridge', .05], [1.8, 'on', 'fridge']] },
    { say: ['Remember it', 'next time.'], secs: 3.3, do: [[.45, 'tap', 'tab-notes'], [.45, 'off', 'tab-prep'], [.45, 'on', 'tab-notes'], [.45, 'hide', 'prep'], [.45, 'show', 'notes'], [.95, 'type', 'note', 'Bring a second flashlight'], [2.3, 'type', 'note', ' ', .05], [2.35, 'open', 'note-row']] },
  ] },

restock: { card: false,
  page: () => { const supply = (text, k = '') => `<div class="pv-line-row pv-in">${pvSwitch(`${k}-switch`)}<span class="k-${k}">${text}</span></div>`;
    return pvTitle('Restock List') + `<div class="pv-list pv-inset pv-high"><small>To buy</small>${pvFold('buy-1', pvBuy('Dish soap', 'buy-soap'))}${pvFold('buy-2', pvBuy('Batteries', 'buy-batteries'))}<small class="pv-gap">All supplies</small>${supply('All-purpose cleaner')}${supply('Batteries', 'batteries')}${supply('Dish soap', 'soap')}${supply('Furnace filters', 'filters')}${supply('Laundry detergent')}${supply('Light bulbs')}${supply('Paper towels')}</div>` + pvPlus('plus'); },
  more: () => pvWindow('supply', 'Edit supply', `${pvField('supply-name', 'Furnace filters').replace('pv-field', 'pv-field pv-typed')}<div class="pv-uses"><b>Tasks that use it</b><span class="k-use-add">${pvSvg('plus', 21)}</span></div>${pvFold('use', '<div class="pv-line-row">Change the furnace filter</div>')}${pvOk('supply-ok')}`) +
    `<div class="pv-screen k-ask"><div class="pv-name">Today</div><div class="pv-box pv-day-list pv-late">${pvFold('asked', '<small>Restock</small><div class="pv-asks"><b>Furnace filters: running low?</b><div><span class="pv-button k-ask-yes">Add to list</span><span class="pv-button pv-plain-button">Still have some</span></div></div>')}<small>Planned tasks</small>${pvBuy('Change the furnace filter', '', pvMin('10 min'))}${pvBuy('Vacuum downstairs', '', pvMin('30 min'))}</div></div>`,
  scenes: [
    { say: ['Never', 'run out.'], secs: 1.5 },
    { say: ['Almost out?', 'Tap it.'], secs: 2.7, do: [[.5, 'tap', 'soap-switch'], [.5, 'on', 'soap-switch'], [.65, 'open', 'buy-1'], [1.5, 'tap', 'batteries-switch'], [1.5, 'on', 'batteries-switch'], [1.65, 'open', 'buy-2']] },
    { say: ['Shop from', 'your list.'], secs: 2.2, do: [[.5, 'tap', 'buy-soap', .05], [.5, 'on', 'buy-soap'], [1.2, 'tap', 'buy-batteries', .05], [1.2, 'on', 'buy-batteries']] },
    { say: ['Link it to', 'a chore.'], secs: 3, do: [[.4, 'tap', 'filters'], [.45, 'up', 'supply'], [1.2, 'tap', 'use-add'], [1.3, 'open', 'use'], [2.2, 'tap', 'supply-ok'], [2.25, 'down', 'supply']] },
    { say: ['Get asked', 'in time.'], secs: 2.8, do: [[.1, 'go', 'ask'], [1.4, 'tap', 'ask-yes'], [1.6, 'close', 'asked']] },
  ] },

notes: { card: false,
  page: () => { const note = (title, line, k = '') => `<div class="pv-box pv-note-card pv-in k-${k}"><b>${title}</b><span>${line}</span></div>`;
    return pvTitle('Notes') + `<div class="pv-list pv-high">${pvField('search', 'Search notes')}${pvFold('mine', '<div class="pv-box pv-note-card"><b>Filter sizes</b><span>Furnace: 16 x 25 x 1</span></div>')}${pvFold('note-1', note('Paint colors', 'Hall: Soft Gray', 'paint'))}${note('Living room ideas', 'Hang the new shelf', 'ideas')}${pvFold('note-3', note('What guests can’t eat', 'Sam: peanuts') + note('Garden plan', 'Tomatoes by the fence') + note('Movies to watch', 'The one with the lighthouse'))}</div>` + pvPlus('plus'); },
  more: () => pvWindow('new', 'New note', `<small>Title</small>${pvField('new-title', '')}<small>Note</small>${pvField('new-text', '')}${pvOk('new-ok')}`) +
    pvWindow('open', 'Living room ideas', '<div class="pv-note-line k-line">Hang the new shelf</div><div class="pv-note-line">Warm white lamp</div><div class="pv-note-line">Measure the rug</div>', 'pv-sheet') +
    pvWindow('menu', 'Hang the new shelf', pvMenu('tasks', 'Make a task', 'make') + pvMenu('edit', 'Edit note'), 'pv-sheet') + pvQuickAdd('quick') +
    `<div class="pv-screen k-done"><div class="pv-name">Tasks</div><div class="pv-box pv-day-list pv-late"><div class="pv-today-head"><b>One-time (3)</b></div><div class="pv-line-row pv-fresh">Hang the new shelf</div><div class="pv-line-row">Fix the gate</div><div class="pv-line-row">Sort the photos</div></div></div>`,
  scenes: [
    { say: ['Keep it', 'handy.'], secs: 1.5 },
    { say: ['Write it', 'down.'], secs: 3.9, do: [[.4, 'tap', 'plus'], [.45, 'up', 'new'], [.85, 'type', 'new-title', 'Filter sizes'], [1.6, 'type', 'new-text', 'Furnace: 16 x 25 x 1'], [2.8, 'tap', 'new-ok'], [2.85, 'down', 'new'], [3, 'open', 'mine']] },
    { say: ['Find it', 'again fast.'], secs: 2.9, do: [[.4, 'tap', 'search', .3], [.6, 'type', 'search', 'shelf'], [1, 'close', 'mine'], [1, 'close', 'note-1'], [1, 'close', 'note-3']] },
    { say: ['Turn a line', 'into a task.'], secs: 5.2, do: [[.35, 'tap', 'ideas', .4], [.4, 'up', 'open'], [1.1, 'drag', 'line', [0, 0], .6], [1.75, 'down', 'open'], [1.9, 'up', 'menu'], [2.55, 'tap', 'make', .4], [2.6, 'down', 'menu'], [2.75, 'type', 'quick-name', 'Hang the new shelf', .1], [2.8, 'up', 'quick'], [3.6, 'tap', 'quick-ok'], [3.65, 'down', 'quick'], [3.8, 'go', 'done']] },
  ] },

/* Smorgas Today, the third app (today/), its one page */
smorgastoday: { card: false,
  page: () => `<div class="pv-list pv-top-list"><div class="pv-card pv-weekday pv-in k-dinner" style="background:${pvColor(0)}"><div class="pv-day">${pvDay(0).slice(0, 3)}<b>11</b></div><div class="pv-tasks"><div class="pv-meal">Fish stick tacos</div></div></div><div class="pv-box pv-day-list pv-in"><small>Meal prep</small>${pvBuy('Thaw the fish sticks', 'thaw')}<small>Daily tasks</small>${pvBuy('Dishes', 'dishes', pvMin('15 min'))}${pvBuy('Load of laundry', 'laundry', pvMin('15 min'))}<small>Planned tasks</small>${pvBuy('Vacuum downstairs', 'vacuum', pvMin('30 min'))}${pvFold('added', pvBuy('Call the plumber'))}</div></div>` + pvPlus('plus'),
  more: () => pvQuickAdd('quick', `<small>When</small><div class="pv-field pv-typed">Today<span class="pv-end">${pvSvg('week')}</span></div>`) +
    `<div class="pv-screen k-recipe"><div class="pv-name">Fish stick tacos</div><strong>Ingredients</strong>${['12 fish sticks', '2 cups shredded cabbage', '¼ cup sour cream', '1 lime', '8 small tortillas', '1 avocado, sliced'].map(text => `<div class="pv-line pv-late">${text}</div>`).join('')}<strong class="pv-late">Steps</strong>${['Bake the fish sticks for 12 minutes, until crisp.', 'Mix the cabbage with the sour cream and lime juice.', 'Warm the tortillas and fill them.'].map((text, i) => `<div class="pv-line pv-step pv-late">${i + 1}. ${text}</div>`).join('')}</div>`,
  scenes: [
    { say: ['Just what’s', 'for today.'], secs: 1.7 },
    { say: ['Check off', 'as you go.'], secs: 2.6, do: [[.5, 'tap', 'thaw', .05], [.5, 'on', 'thaw'], [1.15, 'tap', 'dishes', .05], [1.15, 'on', 'dishes'], [1.8, 'tap', 'vacuum', .05], [1.8, 'on', 'vacuum']] },
    { say: ['Add one', 'for today.'], secs: 3.6, do: [[.4, 'tap', 'plus'], [.45, 'up', 'quick'], [.9, 'type', 'quick-name', 'Call the plumber'], [2.4, 'tap', 'quick-ok'], [2.45, 'down', 'quick'], [2.65, 'open', 'added']] },
    { say: ['Tap dinner', 'and cook.'], secs: 2.8, do: [[.6, 'tap', 'dinner', .5], [.65, 'go', 'recipe']] },
  ] },

};
