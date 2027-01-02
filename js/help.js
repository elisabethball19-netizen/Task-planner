/* Help (S77), modeled on Meal Rotation's openHelpModal (rotation.js): the ? in the top bar opens short help for the page she
   is on (Settings when Settings is open). The other pages' help is listed at the bottom and opens in the same window.
   S80 (her yes 2026-12-25), like Meal Rotation v976-v978: each button is drawn as it looks in the app, with its name and what it
   does; an icon only where there is a real button, and the name the button itself has (tests/help_check.js compares them).
   When a button or feature changes, change its line here too.
   Each item: [heading, text, rows, heading's icon]; a row is [icon, name, text]; {name} inside a text draws that icon there. */
const HELP_TASK_ROWS = {
  timer: ['timer', 'Start timer', 'Time how long the task takes you. You can hide this icon in Settings, under Display, then Task cards.'],
  move: ['move', 'Reschedule', 'Move it to another day. Soon lets the app find a day with room, this week or next. For a repeating task, choose Just this once or Always for a day you pick.'],
  skip: ['skip', 'Not this week', 'Leave it off this week. It goes under Not this week on its day. Tap it there to restore it, until the day is over. After that, open the day on This Week and check it if you did it that day. A one-time task comes back next week.'],
  change: ['shuffle', 'Change task', 'Put other tasks in its place: one or more you pick, or one the app suggests, starting with tasks about as long. Then choose if this one waits for its next turn or goes on another day soon. Swap day trades it with one or more tasks from another day; on a day that has the task already, the two become one.'],
  edit: ['edit', 'Edit task', 'Permanently change the task.'],
  notes: ['note', 'Notes', 'Write something down about the task, like the filter size. A task with a note shows this icon beside its name. Tap it to read the note.'],
  tags: ['tag', 'Tags', 'Tags help you find, filter, and combine tasks. A step can have its own tags too.']
};
const HELP_PAGES = [
  { id: 'today', label: 'Today', intro: 'This page shows what to do today.', items: [
    ['Check off a task', 'Tap the box beside a task when it’s done. Tap it again if it isn’t.'],
    ['Open a task', 'Tap a task’s name to open it on This Week, where you can move it, change it or leave it out. Back brings you here again.'],
    ['Change the order', 'Hold a task until it turns green, then drag it up or down in its section. Daily tasks stay in that order every day.'],
    ['Not this week', 'Tasks you left out of the week are listed here. Tap the X to bring one back. Tap the heading to close the list or open it again. Completed tasks closes the same way, and shows how many minutes those tasks add up to. Daily tasks are in it when Settings counts them toward your time.'],
    ['Time a task', 'Tap a task’s minutes to start a timer.', null, 'timer'],
    ['Steps and notes', 'A down arrow {chevronDown} beside a task means it has steps or a note. Tap it to see them and check off one step at a time.'],
    ['Did it on an earlier day?', 'Open that day on This Week and check the task’s box. Uncheck it if it wasn’t done. Or tap its last done date, on This Week or in Tasks, and pick the day.'],
    ['While the timer runs', 'A bar at the bottom shows the time and these buttons:', [
      ['pause', 'Pause', 'Stop the clock for a bit.'],
      ['check', 'Done', 'Mark the task done. The app learns how long it takes you.'],
      ['close', 'Cancel timer', 'Stop without marking it done.']]],
    ['I have a few minutes', 'Tap it and say how long you have. The app suggests a task that fits, and the check mark {check} adds it to today.', null, 'resume'],
    ['Hide checked', 'Turn this switch on to hide what you’ve ticked off. Turn it off to see it again.'],
    ['Tasks you didn’t get to', 'A task with a set day or date stays on Today until it’s done, and so does one marked Must do. Other tasks get planned again later. If a few pile up, tap Spread these out and pick the ones to move. Tap the day beside a task to choose another. The rest stay on today.'],
    ['Today’s dinner', 'If you use Smorgas Board on this phone, the day’s meal shows at the top. Tap it to open the recipe.'],
    ['High wind', 'When an official wind watch or warning is out for your town, a card shows at the top when you open the app. Tap Pick wind prep to choose what to get ready. Add your town in Settings {settings}, under Weather.'],
    ['Coming up', 'Tap a day to see what’s planned. A dot means tasks. A small calendar {week} means a trip, company or an appointment. On the day you open, tap Busy day to plan fewer tasks, or Light day to plan more, just for that date. Tap it again to go back to normal.'],
    ['Meal prep', 'To-dos from Smorgas Board show here if you use it on this phone. Tick one here and it’s ticked there too.'],
    ['Freezer meals and spice mixes', 'Add a task and type freezer or spice, then tap Make freezer meals or Make spice mixes in the list that opens. Choose meals in the same window, or leave it for later. It gets the list from Smorgas Board. The day before you shop, tap Choose freezer meals to pick some. The task then takes their prep times plus 5 minutes each. On its day, check them off here. Tap a name to open its recipe. When you choose spice mixes to make in Smorgas Board, one task for all of them is planned for you.'],
    ['See your list without opening the app', 'In the Smorgas Today app, turn on Show this list as a notification, below the list. Swipe down from the top of your screen to see it. It changes when you check something off in an app. In the morning it can take a while to change to the new day, so look at the date on it. Opening either app changes it right away.'],
    ['Add a task', 'Tap the + in the bottom corner. Turn on Repeats if you’ll do the task again and again. No set day in mind? Tap the date, then Sometime this week, and the app picks a day for you.', null, 'plus'],
    ['The top bar', '', [
      ['undo', 'Undo', 'Take back your last change.'],
      ['redo', 'Redo', 'Put back what you undid.'],
      ['suitcase', 'Show the Pack tab', 'Open your packing list and keep Pack in the bottom bar. With no trip planned, you can add one here.'],
      ['suitcaseOff', 'Hide the Pack tab', 'Take Pack out of the bottom bar. Your list stays as it is.'],
      ['notes', 'Notes', 'Open your notes: things to look up later, like paint colors or what guests can’t eat. Tap it again to go back.'],
      ['settings', 'Settings and backups', 'Change how the app looks and works, and save or restore a backup.']]],
    ['The bottom bar', '', [
      ['today', 'Today', 'What to do today, and the next six days.'],
      ['week', 'This Week', 'Your plan for the week.'],
      ['tasks', 'Tasks', 'All your tasks.'],
      ['restock', 'Restock', 'Household supplies to buy.'],
      ['suitcase', 'Pack', 'Your packing list. It shows when a trip is coming up.']]]
  ] },
  { id: 'week', label: 'This Week', intro: 'The app plans your week for you. It picks the tasks that are most due and spreads them over the days.', items: [
    ['At the top', '', [
      ['shuffle', 'Re-plan', 'Plan the rest of the week again. Tasks you’ve done stay as they are.'],
      ['print', 'Print', 'Print this week or next week for a paper planner, or save it as a PDF. Pick a list, a grid or a half page. With Smorgas Board, your meals can be on it too.'],
      ['week', 'Plan ahead', 'Open the calendar to add appointments, trips, company, birthdays and tasks with a date.']]],
    ['Before company comes', 'In Plan ahead {week}, a visit has prep tasks like Plan the meals and Shop for the visit. If you have a Groceries task, the shopping is on your last grocery day before they come, and planning the meals is the day before that. Tap one to change when it’s done.'],
    ['Birthdays', 'In Plan ahead {week}, tap + and pick Birthday. Turn on what you want to be reminded to do, like shop for a gift, and tap a name to change how many days before. The + adds your own. It all comes back every year.'],
    ['This week and Next week', 'Tap Next week to see what’s coming. It’s a preview: the app plans next week when it starts, so tasks can still change. Tap a task there for the same options as This Week. Done marks it done today, ahead of its day.'],
    ['Didn’t fit this week', 'When a task is due but your week is full, it shows here at the top of This Week. Tap one, then Fit it in to pick a day or Let it wait. Choose Always and the app remembers it for that task. If you leave it, it goes first next week. Tasks you’ve never done come in little by little, so they don’t show here at first. Finish a later day’s tasks early, or tap Not this week, and that day shows how much time is open. Tap Fill it to bring waiting tasks in, or a one-time task if nothing is waiting. Or leave it for an easier day. If you didn’t set your own time for each day, one that waited a week already is planned anyway, and you see that here too.'],
    ['Tap a date', 'Tap a date, like MON, to make that day busy or light, or to keep it free. Choose just that week or every week.'],
    ['Weather', 'Add your town in Settings {settings}, under Weather, to see each day’s weather and high for the next 7 days. Tap a date for more, or the weather to open your town’s forecast from the National Weather Service. If rain or strong wind is likely on the day of an outdoor task, a note under the task offers a better day.'],
    ['Tap a task', 'Tap a task to see these options:', [
      HELP_TASK_ROWS.edit, ['check', 'Done', 'Mark it done today.'], HELP_TASK_ROWS.change, HELP_TASK_ROWS.move, HELP_TASK_ROWS.skip, HELP_TASK_ROWS.tags, HELP_TASK_ROWS.notes, HELP_TASK_ROWS.timer]],
    ['Links and Steps', 'Under those options, tap {plus} beside Links to link a task it goes with, or beside Steps to add steps. They show there once you add them. A link can also be After a number of times, like making more bathroom cleaner after 10 cleanings; Done so far is for when you’re partway already. Tap a step to time it, add notes or tags, or change or delete it.'],
    ['Completed', 'What you finish moves under Completed on the day you do it, even if it was planned for another day or not at all. Tap Completed to see it. To take a task back, tap it there, then Not done. A day that has gone by shows how many tasks you completed and how long they take. Tap it to see which ones.'],
    ['How much gets planned', 'The app starts with about 2 hours for the whole week. Then it goes by how much you finished in the last 4 weeks. Busy days you mark, trips, company and holidays don’t lower it. To choose the time yourself for each day, open Settings, then This Week. The app plans what is due, so a day can have time left.'],
    ['If there’s time', 'When everything due fits and your week has time left, the app adds one or two one-time tasks that have no due date. They say If there’s time. If you don’t get to one, it will be planned again another week. Reschedule it to keep it on a day. To have a task go first, tap it, then Pin {pin}. Tasks on a to-do list, or with 0 minutes, are only added if you pin them.'],
    ['Hold to edit', 'On any page, hold an item, then let go, to edit it. To change how long you hold, open Settings, then Display.'],
    ['Daily tasks', 'Tasks you do every day are listed under the week. Tap one for its options, or tap {plus} to add one.']
  ] },
  { id: 'tasks', label: 'Tasks', intro: 'This page has all your tasks.', items: [
    ['How often', 'Your tasks, sorted by how often you do them. Tap a heading to see its tasks. Then tap {plus} to add one.'],
    ['Completed', 'One-time tasks you’ve finished move here, at the bottom of How often. To bring one back, tap it, then Not done, or Schedule to do it again on another day.'],
    ['Tap a task', 'Under How often, tap a task to see these options:', [
      ['edit', 'Edit task', 'Permanently change the task. To delete it, tap the trash can there. Tap Undo to get it back.'],
      ['check', 'Done', 'Mark it done today. The button then says Not done, which takes it back.'],
      HELP_TASK_ROWS.notes, HELP_TASK_ROWS.tags,
      ['pause', 'Pause', 'Keep the task, but stop planning it. Tap Resume to bring it back.'],
      ['week', 'Schedule', 'Put the task on any day you like. If you don’t mind which day, pick Soon and the app finds a day with room, this week or next. If it already has a day, this says Reschedule. For a repeating task, choose Just this once or Always.'],
      ['pin', 'Pin', 'For a one-time task with no date: it goes first when the app has time to fit one in, until it’s done. Tap Unpin to take it back.']]],
    ['Change many tasks', 'Under How often, tap the three dots to set one thing for all your tasks:', [
      ['people', 'Company, trips and holidays', 'Turn on the tasks that can be planned while you have company, are on a trip or on a holiday. The rest go on a day after, or wait for their next turn. Tasks you just added are on top under New until you tap the check. You can also choose how much time you want for tasks while company’s here and on holidays.'],
      ['timer', 'How long tasks take', 'Type the minutes for each task. Tasks with 0 minutes are at the top.'],
      ['person', 'Who does it', 'Pick who does each task. It shows here when Show “Who does it?” is on in Settings, under Display.'],
      ['week', 'Full weeks', 'Pick Must do, Can slip or Can wait for each task, for weeks that get too full.'],
      ['sun', 'Outdoor tasks', 'Turn on the tasks you do outside, so the app can plan them on a dry day. Tasks you just added are on top under New until you tap the check.'],
      ['link', 'All links', 'See and change every link between tasks.'],
      ['tag', 'Planned together', 'Turn on a tag, like Upstairs, to plan its tasks on the same day. Tap its arrow to see and choose its tasks.']]],
    ['Too long for your days', 'This shows on a task that takes longer than any of your days has time for. Open it and tap Split it up {split} to make parts that fit. When a week has time left, a one-time task gets its parts one after another, one a day, until it’s finished. A repeating task gets all its parts every time it’s due. To change the parts, tap Steps on its card.'],
    ['Steps', 'If a task has steps, tap Steps on its card to see them. Tap {plus} there to add some, or to change, move or delete them, one per line. Tap a step’s name to mark it done, time it, add notes or tags, or change or delete it. You can mark a step done even if it wasn’t planned. The rest still get planned. When several steps land on the same day, they share one line there. Tap it to see them.'],
    ['Steps take turns', 'For a repeating task with two or more steps, tap {plus} beside Steps on its card and turn on Steps take turns. Then only one step comes up each time, in order, like checking a different credit report every few months. How often counts for the whole task. To pick the step that goes next, tap it, then Do next {doNext}.'],
    ['Hold to edit', 'Hold a task, then let go, to edit it.'],
    ['Last done', 'The last day you did the task. Tap it to change the date.'],
    ['All tasks', 'One list of all your tasks, with these buttons at the top:', [
      ['sort', 'Sort', 'Put the list in a different order.'],
      ['filter', 'Filter tasks', 'Show only some tasks, like short ones or ones with a tag.'],
      ['plus', 'Add task', 'Add a new task.']]],
    ['Select several tasks', 'In All tasks, tap the circles beside the tasks. These buttons show at the bottom:', [
      ['check', 'Done', 'Mark them done today.'],
      ['tag', 'Tags', 'Add a tag to all of them, or take one off.'],
      ['pause', 'Pause', 'Keep them, but stop planning them.'],
      ['trash', 'Delete', 'Delete them all.'],
      ['close', 'Close', 'Stop selecting, without changing anything.']]],
    ['To-do lists', 'Lists you can use again and again, like one for errands and one for a helper. Tap New list to make one. Tap a list’s pencil to rename it or turn on tasks you have. To make a new task, type its name there and tap Add; once you save it, it is on the list. Turn one off to take it off the list. Tap a box to check off a task. Tap a task’s name to open it on How often; Back brings you here again. Hold a task and drag it to change the order.'],
    ['When a task gets planned', 'When you edit a repeating task, pick one under Schedule. About every: the app picks a good day, never before its time is up. If you move one, the next ones move too. If it doesn’t fit this week, it’s scheduled next week. Tap In a full week to change that: Must do if it can’t wait at all, or Can wait if you don’t mind putting it off. Exactly every: it starts on a date you pick and repeats from there. Tap On for a day of the month: the same date, like the 1st, or one or more weekdays in the weeks you pick, like the first Friday or the last Monday and Wednesday. On set days: the same weekdays every week. To have a task come up once another was done a number of times, link the two.'],
    ['Add a whole list', 'Tap the +, scroll down and tap Add several tasks at once. Type or paste one task per line. Put its time after a comma, like Fix the gate, 90 min. They are added as one-time tasks with no date.'],
    ['Notes, steps and more', 'Notes, tags, steps and links are on the task’s card. Save a new task first, then tap it to open it. In Quick add or Edit task, scroll down to choose who does it. For a repeating task you can also pick the months you need it, or keep it off your trips, off days with company, or off holidays. A link either makes two tasks go together (Goes with, and the task you pick follows this one) or keeps them off the same day (Doesn’t go with). You can link to a task you have or type a new one. “About every” tasks start with Don’t schedule during trips on, unless they’re a Must do.']
  ] },
  { id: 'restock', label: 'Restock', intro: 'This page keeps track of household supplies and what to buy.', items: [
    ['Running low', 'Turn on the switch beside a supply to put it on To buy.'],
    ['Bought it', 'Tick it under To buy. It stays there, crossed out, until the new week starts.'],
    ['Reset all', 'Mark everything as bought and clear To buy.'],
    ['Add a supply', 'Tap the + at the top of the page.', null, 'plus'],
    ['Tap a supply', 'Tap its name to rename or delete it, or to link the tasks that use it, like batteries for two different tasks. Then Today asks you before it runs out.'],
    ['Shopping in Smorgas Board', 'If you use Smorgas Board on this phone, To buy also shows on its Shopping List. Tick something in either app and it’s ticked in both.']
  ] },
  { id: 'packing', label: 'Packing', intro: 'This page helps you pack for your next trip.', items: [
    ['Start a list', 'On This Week, tap Plan ahead {week} and add your trip. Under Create packing list, pick the trip type, the weather and who’s going. The app fills in the list.'],
    ['The Pack button', 'Pack shows in the bottom bar from 2 months before a trip until 3 days after it. You can change when it shows in Settings {settings}, under Display. Tap the suitcase at the top to hide it, and again to bring it back.', null, 'suitcase'],
    ['Other trips', 'Tap the trip’s name to switch to another trip, or add one. Tap Past trips to open an old one and read its list or write notes.', null, 'chevronDown'],
    ['The tabs', 'Pack is your list to tick off. Trip prep has the jobs to do before you leave and after you get back. Notes is for what to remember on your next trip of this type.'],
    ['On Pack', 'Tap an item when it’s packed. If you need several, each tap counts one. Hold the box to pack them all, or hold the name to edit the item.', [
      ['print', 'Print', 'Print the list, or save it as a PDF. Print one list for everyone, a page for each person, or just one bag.'],
      ['filter', 'Whose bag', 'See one person’s bag at a time.']]],
    ['Master list', 'On Pack, tap Master list to choose what goes on this trip. Turn an item’s switch on to bring it, or off to leave it. This changes only this trip. Tap its name to see more options. Tap the X to go back to Pack.', [
      ['filter', 'Filter items', 'Show only some items.']]],
    ['Change several at once', 'On Master list, tap Select at the top. Tap the circles, or a section’s circle for everything in it, then change those items together. Tap Done when you’re finished.'],
    ['Change a section', 'Hold a section’s name to rename or delete it.'],
    ['Hide what’s packed', 'Once you’ve packed something, a Hide checked switch shows next to Master list. Turn it on to hide what’s packed, and off to bring it back. On Trip prep, it hides the jobs that are done.'],
    ['Trip types', 'A trip type, like Camping, is the list a new trip starts with. When you add items to a trip, a bar offers to add them to its type, or to save the trip as a new one. Tap it and turn off anything you only need this time. Close it and it waits as a small button. Taking an item off a trip never changes the type. To do that, use the links at the bottom of Master list.'],
    ['On Trip prep', 'Check off a job any time, even weeks early. Until you do, it shows on Today when it’s time. Jobs under After returning, like Unpack, show from the day you’re back. Tap Master list there to choose which jobs this trip needs.'],
    ['Add something', 'Tap the + in the bottom corner to add an item. Turn off Add to master list to keep it on this trip only. Below that are the trip types, who it’s for, how many, and the weather or months to take it. On Trip prep, the + adds a job.', null, 'plus']
  ] },
  { id: 'notes', label: 'Notes', intro: 'This page keeps things you want to look up later.', items: [
    ['Add a note', 'Tap the + in the bottom corner. The title is optional.', null, 'plus'],
    ['Add a note from a picture', 'Tap the + and then the photo icon {photo}. Your AI app opens. Add a picture there, like a handwritten list or a label, and send it. Copy the answer, come back and paste it in the box. Check it over, then save. To add a picture’s text to a note you have, open the note, tap the pencil {edit}, then the photo icon. Choose your AI app in Settings, under Display.', null, 'photo'],
    ['Find a note', 'Type a word at the top. Search looks at the titles and inside the notes, and shows the line that matches.'],
    ['Tap a note', 'Tap a note to read it. To add to it, type under it in Add a line and tap the check mark {check}. At the top are:', [
      ['pin', 'Pin note', 'Keep it at the top of the page. Tap it again to unpin it. The other notes are in order, with the ones you changed last first.'],
      ['edit', 'Edit note', 'Change what it says, or delete it with the trash can there.']]],
    ['Make a task from a note', 'Open a note, hold a line, then let go. Tap Make a task {tasks} and Quick add opens with that line as the name. For the whole note, tap the pencil {edit}, then Make a task: the title becomes the task’s name and the rest goes in its notes. Your note stays as it is, unless you turn on the switch to remove it.'],
    ['Copy a line', 'Hold a line in a note, then tap Copy line.', null, 'copy'],
    ['Hold to edit', 'On the Notes page, hold a note, then let go, to edit it.'],
    ['Other notes', 'A note about one task belongs on that task: tap the task, then Notes {note}. For things to check off, make a to-do list on Tasks.']
  ] },
  { id: 'settings', label: 'Settings and backups', intro: 'Settings changes how the app looks and works.', items: [
    ['At the bottom', '', [
      ['check', 'Save settings', 'Keep your changes.'],
      ['close', 'Cancel settings', 'Undo the changes you just made.']]],
    ['Today', 'Move done tasks to the bottom of the list.'],
    ['This Week', 'Tap the circle beside a day to start your week on it. Choose how much time you want to spend on tasks each day. Under the days you see how much time your tasks need each week, and a button for times that keep up when yours don’t. One-time tasks, paused tasks and tasks someone else does aren’t in those numbers. With Count daily tasks off, daily ones aren’t either, nor in the minutes you completed each day. Tasks with a set day or date show even when a day is full. Without your own times, the app goes by how much you finished in the last 4 weeks. Busy days you mark, trips, company and holidays don’t lower it. Tap Hours you finish each day to see how much you get done on each day of the week. After your first month it also suggests how to divide your time. Tap Holidays with fewer tasks to pick the holidays you want fewer tasks on, or to add your own. They get the time you choose for holidays: open Tasks, then the three dots, then Company, trips and holidays.'],
    ['Weather', 'Add your town to see the forecast on This Week, to plan outdoor tasks on dry days, and to get a card on Today before bad weather. To mark a task as outdoor, open Edit task, or use Outdoor tasks under the three dots on Tasks. Pick the warnings you want, and tap a pencil to change what you do to get ready. The forecast and warnings come from the National Weather Service, for the next 7 days.'],
    ['People', 'Add your family, so you can choose who does a task and pack for each person.'],
    ['Master lists', 'Change your full packing list, the jobs to do before trips, company and birthdays, and your tags. A tag like Upstairs can also plan its tasks on the same day: tap the tag and turn on Plan these tasks together. It works for a step with that tag too, like the upstairs part of Clean bathrooms.'],
    ['Display', 'Change the text size, what shows on your tasks, when Pack shows in the bottom bar and which AI app reads your pictures.'],
    ['Backups', 'Your tasks are saved only in this phone’s browser. Clearing the browser’s data, or turning the browser off, can erase them all. Save a backup now and then, and keep the file somewhere safe. Restoring a backup replaces everything in the app.']
  ] }
];
function helpPageId() { return settingsOpen() ? 'settings' : currentView === 'trip' ? 'packing' : currentView; }
function helpHtml(page) {
  const words = text => escapeHtml(text).replace(/\{(\w+)\}/g, (_, name) => icon(name));
  const rows = list => (list || []).map(([ic, name, text]) => `<div class="help-icon-row" data-help-icon="${ic}">${icon(ic)}<p class="help-text"><b>${escapeHtml(name)}</b>${words(text)}</p></div>`).join('');
  return `<p class="help-intro">${words(page.intro)}</p>
    ${page.items.map(([name, text, list, ic]) => `<div class="help-item"><strong class="help-heading">${ic ? icon(ic) : ''}${escapeHtml(name)}</strong>${text ? `<p class="help-text">${words(text)}</p>` : ''}${rows(list)}</div>`).join('')}
    <div class="help-more"><p class="help-more-title">Help for other pages</p><div class="group-pick-list">${HELP_PAGES.filter(p => p !== page).map(p => `<button type="button" class="group-pick-row" data-help="${p.id}">${escapeHtml(p.label)}</button>`).join('')}</div></div>`;
}
// S202 (her yes 2026-12-28 5:16 PM): Show tips for this page is the first thing in the help of the page she is on; muted while none of its tips is closed.
function helpTipsHtml() {
  const tips = settingsOpen() ? [] : tipsOn(document.getElementById('view')); if (!tips.length) return '';
  const hidden = readHiddenTips();
  return `<button type="button" class="help-tips-row" data-help-tips${tips.some(t => hidden[t.id]) ? '' : ' disabled'}>${icon('info')}<span>Show tips for this page</span></button>`;
}
function openHelp(id = helpPageId()) {
  const show = (body, page) => {
    const panel = body.closest('.form-dialog-panel'), title = `${page.label} help`;
    if (panel.offsetHeight) panel.style.minHeight = `min(${panel.offsetHeight}px, 100%)`;   // a shorter page never shrinks the window (UI rule 64)
    panel.querySelector('.form-dialog-title').textContent = title; panel.closest('.form-dialog').setAttribute('aria-label', title);
    body.innerHTML = (page === own ? helpTipsHtml() + pageVideoHelpHtml(page.id) : '') + helpHtml(page); body.scrollTop = 0;
  };
  const find = key => HELP_PAGES.find(p => p.id === key) || HELP_PAGES[0], own = find(helpPageId());
  const dialog = openFormDialog({
    title: 'Help', noSave: true, cancelLabel: 'Close help',
    build: body => {
      body.classList.add('help-body'); show(body, find(id));
      body.addEventListener('click', event => {
        if (event.target.closest('[data-help-tips]')) { dialog.close(); showTips(document.getElementById('view')); window.scrollTo(0, 0); return; }
        const video = event.target.closest('[data-help-video]'); if (video) { dialog.close(); afterDialogClosed(() => openPageVideo(video.dataset.helpVideo)); return; }
        const b = event.target.closest('[data-help]'); if (b) show(body, find(b.dataset.help)); });
    }
  });
  return dialog;
}
