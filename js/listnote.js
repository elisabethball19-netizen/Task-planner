/* S409 (Elisabeth's ask 2027-01-02): today's to-dos as a quiet notification, to see them without opening an app. A switch at the end of Smorgas
   Today, off at first and kept with the phone (not in backups: each phone gives its own permission). The notification belongs to Smorgas Today, whose
   service worker shows it; Smorgas Chored keeps it current through the same worker, so this file is loaded by both.
   A service worker can't read the saved tasks, so each change also leaves it a small copy: today's list, and the next days' lists as they would be if
   nothing more were done. Chrome wakes the worker at most about every 12 hours, at a time of its own choosing ('periodicsync'), and it then shows the
   right day from that copy. There is no way to ask for a set time, so the title always has its date. Nothing leaves the phone.
   The copy: { days: { '2027-01-02': { title, lines } }, closed: date or '' } in the cache LIST_NOTE_CACHE, at LIST_NOTE_TAG. Keep names equal to today/service-worker.js. */
const LIST_NOTE_KEY = 'ui:listNote';
const LIST_NOTE_CACHE = 'today-list-note';
const LIST_NOTE_TAG = APP_IS_TEST ? 'today-list-test' : 'today-list';
const LIST_NOTE_DAYS = 4;    // today and the next three
const LIST_NOTE_LINES = 9;   // an opened Android notification has room for about this many
const TODAY_APP_FOLDER = new URL('../today/', document.currentScript.src).href;
const canListNote = () => 'serviceWorker' in navigator && 'caches' in window && 'Notification' in window && 'showNotification' in (window.ServiceWorkerRegistration?.prototype || {});
const listNoteOn = () => canListNote() && Notification.permission === 'granted' && appStorage.read(LIST_NOTE_KEY, false) === true;
const listNoteWorker = async () => { const found = await navigator.serviceWorker.getRegistration(TODAY_APP_FOLDER); return found?.active && found.scope === TODAY_APP_FOLDER ? found : null; };

// What is still to do on the day the app works with (todayString), in Today's order; the calendar's own lines are there but don't count.
function listNoteFor(date) {
  const day = todayIndex(date), daily = everyDayItems(date), cal = calendarItems(date, date);
  const order = list => inDayOrder(appData, date, list, x => rowOrderKey(x.key)), open = list => list.filter(x => !x.done && !x.crossed);
  const meal = order([...daily.filter(x => x.mealPrep), ...mealItems(date)]), planned = order([...cal.filter(x => !x.busy), ...cookAskItems(date), ...plannedItems(day)]);
  const todo = [meal, daily.filter(x => !x.mealPrep), planned].flatMap(list => groupSteps(open(list)).map(x => x.steps ? findTask(x.taskId).name : x.name));
  if (!todo.length) return null;
  const all = [...cal.filter(x => x.busy).map(x => x.busyText ? `${x.name}, ${x.busyText}` : x.name), ...todo];
  const lines = all.length > LIST_NOTE_LINES ? [...all.slice(0, LIST_NOTE_LINES - 1), `and ${all.length - LIST_NOTE_LINES + 1} more`] : all;
  return { title: `${parseDate(date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}: ${todo.length} to do`, lines };
}
// Later days are worked out on a copy, by the same planning that runs when the app opens on that day. Nothing is saved.
function listNoteDays() {
  const days = {}, real = appData, today = localDateString();
  if (needsWelcome() || !real.week) return days;
  try {
    for (let i = 0; i < LIST_NOTE_DAYS; i++) {
      const date = addDays(today, i);
      if (i) { if (i === 1) appData = clone(real); workingDay = date; ensureWeek(appData, date); }
      days[date] = listNoteFor(date);
    }
  } catch (error) { console.error('Later days of the list skipped', error); } finally { appData = real; workingDay = null; }
  return days;
}

let listNoteTimer = null, listNoteTurn = Promise.resolve();
function queueListNote() { if (!listNoteOn()) return; clearTimeout(listNoteTimer); listNoteTimer = setTimeout(sendListNote, 400); }
function sendListNote() {
  clearTimeout(listNoteTimer); listNoteTimer = null;
  return listNoteTurn = listNoteTurn.then(async () => {
    if (!listNoteOn() || dataLoadNote) return;
    const worker = await listNoteWorker(); if (!worker) return;
    const days = listNoteDays(), now = days[localDateString()];
    await (await caches.open(LIST_NOTE_CACHE)).put(TODAY_APP_FOLDER + LIST_NOTE_TAG, new Response(JSON.stringify({ days, closed: '' })));
    const shown = await worker.getNotifications({ tag: LIST_NOTE_TAG });
    if (!now) shown.forEach(n => n.close());
    else if (shown[0]?.title !== now.title || shown[0].body !== listNoteBody(now)) await worker.showNotification(now.title, listNoteOptions(now));
  }).catch(error => console.error('The list could not be shown as a notification', error));
}
const listNoteBody = now => now.lines.map(x => `• ${x}`).join('\n');
const listNoteOptions = now => ({ tag: LIST_NOTE_TAG, body: listNoteBody(now), silent: true, icon: `${TODAY_APP_FOLDER}icons/${APP_IS_TEST ? 'test-' : ''}icon-192.png`, badge: `${TODAY_APP_FOLDER}icons/badge-96.png` });

/* ---------- the switch, in Smorgas Today ---------- */
const listNoteSwitch = () => canListNote() ? `<label class="switch-option today-list-note"><input type="checkbox" class="preference-switch" role="switch" data-list-note${listNoteOn() ? ' checked' : ''}><span>Show this list as a notification</span></label>` : '';
async function setListNote(on) {
  if (!on) {
    clearTimeout(listNoteTimer); appStorage.write(LIST_NOTE_KEY, false); await listNoteTurn;
    await (await caches.open(LIST_NOTE_CACHE)).delete(TODAY_APP_FOLDER + LIST_NOTE_TAG);
    (await (await listNoteWorker())?.getNotifications({ tag: LIST_NOTE_TAG }))?.forEach(n => n.close());
    return;
  }
  const allowed = await Notification.requestPermission(), worker = allowed === 'granted' && await Promise.race([navigator.serviceWorker.ready, new Promise(done => setTimeout(done, 8000))]);
  if (!worker || !appStorage.write(LIST_NOTE_KEY, true)) {
    renderView();
    showAppMessage(allowed === 'granted' ? 'The notification could not be turned on. Close the app, open it again and try once more.' : 'Notifications are turned off for this app. Turn them on in your phone’s settings for Smorgas Today, then try again.');
    return;
  }
  askListNoteWakeUps(); await sendListNote();
}
// Chrome on Android, for installed apps only. Elsewhere the list changes when an app is opened.
async function askListNoteWakeUps() { try { await (await listNoteWorker())?.periodicSync?.register('today-list', { minInterval: 12 * 3600000 }); } catch (_) {} }

onDataChange(queueListNote);
window.addEventListener('load', () => { queueListNote(); if (listNoteOn()) askListNoteWakeUps(); });
window.addEventListener('storage', queueListNote);   // the other apps changed something (after this page read it)
document.addEventListener('visibilitychange', () => { if (!document.hidden) queueListNote(); else if (listNoteTimer) sendListNote(); });
