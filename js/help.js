/* Help (S77, her go 2026-12-24), modeled on Meal Rotation's openHelpModal (rotation.js): the ? in the top bar opens short
   help for the page she is on (Settings when Settings is open), a bold name and one or two plain sentences each. An icon after
   a name is the button it is about. The other pages' help is listed at the bottom and opens in the same window.
   When a feature changes, change its line here too. Each item: [name, text, icon key or none]. */
const HELP_PAGES = [
  { id: 'today', label: 'Today', intro: 'Today shows your daily tasks, the tasks picked for today, and anything on your calendar.', items: [
    ['Tick off a task', 'Tap anywhere on its row. Tap it again if it isn’t done after all.'],
    ['More for a task', 'Tap the arrow on a planned task to start a timer, mark it done on an earlier day, reschedule it, skip it this week or edit it.', 'chevronDown'],
    ['Start timer', 'Tap the check mark when you finish. The task is marked done, and its minutes change to match how long it really takes you.', 'timer'],
    ['I have a few minutes', 'Pick how much time you have to see a task that fits. The check mark adds it to today.', 'resume'],
    ['Hide done tasks', 'Tap the eye to hide what you’ve ticked off. Tap it again to show it.', 'show'],
    ['Tasks you didn’t get to', 'Tasks with a set day or date wait here until they’re done. Other tasks get picked again another day. If a few pile up, tap Spread these out.'],
    ['Coming up', 'Tap a day to see what’s on it. A dot means tasks. A small calendar means a trip, company or a busy day.'],
    ['Meal prep', 'If you use Meal Rotation on this phone, its to-dos show here. Ticking one here ticks it there too.'],
    ['Add a task', 'Tap the + at the bottom of any page. Turn on Repeats if it should come around again.', 'plus']
  ] },
  { id: 'week', label: 'This Week', intro: 'The app plans your week for you. It picks the tasks that are most due and spreads them over the days.', items: [
    ['Open a task', 'Tap it to mark it done, start a timer, reschedule it, skip it this week or edit it.'],
    ['Busy or light days', 'Tap a date to plan less that day, more, or nothing. It can be for this week only or every week.'],
    ['Busy week and Light week', 'Busy week plans fewer tasks. Light week plans more. Tap the button again to go back to normal.'],
    ['Re-plan', 'Picks tasks again for the days left this week. What you’ve done stays.', 'shuffle'],
    ['Plan ahead', 'A calendar for trips, company and busy days, and for tasks with a date. The app plans around them.', 'week'],
    ['How much gets planned', 'It starts at about 2 hours a week, then follows how much you finished in the last 4 weeks.'],
    ['Daily tasks', 'Your every day tasks are listed under the week. Tap one to edit it, or + to add one.']
  ] },
  { id: 'tasks', label: 'Tasks', intro: 'All your tasks are kept here, planned this week or not.', items: [
    ['How often', 'Tasks sorted by how often they come around. Tap a heading to open it, then a task to edit it, pause it or mark it done today.'],
    ['Last done', 'Open a task and tap its date to correct it. The app uses it to decide when the task is due.'],
    ['Pause', 'A paused task is kept but not planned. Find it under Paused and tap Resume to bring it back.', 'pause'],
    ['Schedule', 'Roughly lets the app pick a good day. Set days always uses the weekdays you choose. Exact date starts on a date you pick and repeats from there.'],
    ['More options', 'In Edit task, add notes, who does it, the months it’s needed, steps for a big task, tags, or a link to another task.'],
    ['All tasks', 'One list of everything. Search it, sort it or filter it by tag, time or schedule.', 'filter'],
    ['Change several at once', 'In All tasks, tick the tasks you want. Buttons for them appear at the bottom.', 'selectAll'],
    ['To-do lists', 'Lists you can keep and use again, like one for a helper. Tick tasks in All tasks, then tap To-do list.']
  ] },
  { id: 'restock', label: 'Restock', intro: 'Keep track of household supplies and what you need to buy.', items: [
    ['Running low', 'Turn on a supply’s switch to put it on To buy.'],
    ['Bought it', 'Tick it under To buy. It stays there, crossed out, until the new week starts.'],
    ['Reset all', 'Clears To buy and turns every switch off.'],
    ['Get a reminder', 'Tap a supply and link the task that uses it. Today then asks if you’re running low.'],
    ['Add or change a supply', 'Tap + to add one. Tap a name to rename or delete it.', 'plus'],
    ['Shopping in Meal Rotation', 'If you use Meal Rotation on this phone, To buy also shows on its Shopping List. A tick in either app counts in both.']
  ] },
  { id: 'packing', label: 'Packing', intro: 'The suitcase opens your next trip. Add trips in Plan ahead, on This Week.', icon: 'suitcase', items: [
    ['Start a list', 'In the trip’s window in Plan ahead, pick the kind of trip, the weather and who’s going. The app fills in the list.'],
    ['Pack', 'Tap an item when it’s in the bag. If you need several, each tap counts one. Press and hold to pack them all.'],
    ['Whose bag', 'With more than one person going, tap the filter to see one person’s bag at a time.', 'filter'],
    ['Organize', 'Choose what goes on this trip with the switches. Tap a name for more, like changing how many or who it’s for.'],
    ['Prep', 'Jobs to do before you leave. Turn one on and it shows on Today when it’s time.'],
    ['Notes', 'Write down what to remember for next time.'],
    ['Go back to your tasks', 'Tap the house at the top.', 'today']
  ] },
  { id: 'settings', label: 'Settings and backups', intro: 'Tap the gear to open Settings. The check mark keeps your changes and the X undoes them.', icon: 'settings', items: [
    ['Undo and Redo', 'Undo takes back your last change on any page. Redo puts it back.', 'undo'],
    ['Backups', 'Your tasks are saved only on this phone. Save a backup now and then, and keep the file somewhere safe.'],
    ['Restore a backup', 'This replaces everything in the app with what’s in the file. Undo takes it back.'],
    ['People', 'Add your family to say who does a task and to pack for each person.'],
    ['Master lists', 'Your full packing list, the jobs before trips and company, and your tags.'],
    ['Display', 'Change the text size and what shows on your tasks.'],
    ['Week starts on', 'Under This Week, pick the first day of your week.']
  ] }
];
function helpPageId() { return settingsOpen() ? 'settings' : currentView === 'trip' ? 'packing' : currentView; }
function helpHtml(page) {
  const ic = name => name ? `<span class="help-icon">${icon(name)}</span>` : '';
  return `<p class="help-intro">${escapeHtml(page.intro)}${ic(page.icon)}</p>
    ${page.items.map(([name, text, i]) => `<div class="help-item"><strong>${escapeHtml(name)}${ic(i)}</strong><p>${escapeHtml(text)}</p></div>`).join('')}
    <div class="help-more"><p class="help-more-title">Help for other pages</p><div class="group-pick-list">${HELP_PAGES.filter(p => p !== page).map(p => `<button type="button" class="group-pick-row" data-help="${p.id}">${escapeHtml(p.label)}</button>`).join('')}</div></div>`;
}
function openHelp(id = helpPageId()) {
  const show = (body, page) => {
    const panel = body.closest('.form-dialog-panel'), title = `${page.label} help`;
    if (panel.offsetHeight) panel.style.minHeight = `min(${panel.offsetHeight}px, 100%)`;   // a shorter page never shrinks the window (UI rule 64)
    panel.querySelector('.form-dialog-title').textContent = title; panel.closest('.form-dialog').setAttribute('aria-label', title);
    body.innerHTML = helpHtml(page); body.scrollTop = 0;
  };
  const find = key => HELP_PAGES.find(p => p.id === key) || HELP_PAGES[0];
  return openFormDialog({
    title: 'Help', noSave: true, cancelLabel: 'Close help',
    build: body => {
      body.classList.add('help-body'); show(body, find(id));
      body.addEventListener('click', event => { const b = event.target.closest('[data-help]'); if (b) show(body, find(b.dataset.help)); });
    }
  });
}
