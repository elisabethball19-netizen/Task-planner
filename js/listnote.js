/* S409 (Elisabeth's ask 2027-01-02): today's to-dos as a quiet notification, to see them without opening an app. A switch at the end of Smorgas
   Today, off at first and kept with the phone (not in backups: each phone gives its own permission). The notification belongs to Smorgas Today and
   goes through a small worker of its own (today/note-worker.js, which says why); Smorgas Chored keeps it current through the same worker, so this file is loaded by both.
   A service worker can't read the saved tasks, so each change also leaves it a small copy: today's list, and the next days' lists as they would be if
   nothing more were done. Chrome wakes the worker at most about every 12 hours, at a time of its own choosing ('periodicsync'), and it then shows the
   right day from that copy. There is no way to ask for a set time, so the title always has its date. Nothing leaves the phone.
   The copy: { days: { '2027-01-02': { title, lines } }, closed: date or '' } in the cache LIST_NOTE_CACHE, at LIST_NOTE_TAG. Keep names equal to today/note-worker.js. */
const LIST_NOTE_KEY = 'ui:listNote';
const LIST_NOTE_CACHE = 'today-list-note';
const LIST_NOTE_TAG = APP_IS_TEST ? 'today-list-test' : 'today-list';
const LIST_NOTE_DAYS = 4;    // today and the next three
const LIST_NOTE_LINES = 9;   // an opened Android notification has room for about this many
const TODAY_APP_FOLDER = new URL('../today/', document.currentScript.src).href;
const canListNote = () => 'serviceWorker' in navigator && 'caches' in window && 'Notification' in window && 'showNotification' in (window.ServiceWorkerRegistration?.prototype || {});
const listNoteOn = () => canListNote() && Notification.permission === 'granted' && appStorage.read(LIST_NOTE_KEY, false) === true;
const LIST_NOTE_SCOPE = `${TODAY_APP_FOLDER}${APP_IS_TEST ? 'test' : 'index'}.html?list-note`;
// The worker, made when it isn't there yet; offline the one from before.
async function listNoteWorker(make = true) {
  let found = await navigator.serviceWorker.getRegistration(LIST_NOTE_SCOPE); if (found?.scope !== LIST_NOTE_SCOPE) found = null;
  if (!make) return found;
  try { found = await navigator.serviceWorker.register(`${TODAY_APP_FOLDER}note-worker.js`, { scope: LIST_NOTE_SCOPE, updateViaCache: 'none' }); } catch (error) { if (!found) throw error; }
  for (let i = 0; !found.active && i < 80; i++) await new Promise(done => setTimeout(done, 100));
  if (!found.active) throw Error('The worker did not start');
  return found;
}
// v305 used the folder's own worker, and Chrome showed the list in its own name (S410).
async function dropOldListNote() {
  const old = await navigator.serviceWorker.getRegistration(TODAY_APP_FOLDER); if (old?.scope !== TODAY_APP_FOLDER) return;
  (await old.getNotifications({ tag: LIST_NOTE_TAG })).forEach(n => n.close()); try { await old.periodicSync?.unregister('today-list'); } catch (_) {}
}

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
// Says how it went: 'shown', 'none' (nothing to do), 'blocked' (the phone refused it) or 'failed'; '' when switched off.
function sendListNote() {
  clearTimeout(listNoteTimer); listNoteTimer = null;
  return listNoteTurn = listNoteTurn.then(async () => {
    if (!listNoteOn() || dataLoadNote) return '';
    const worker = await listNoteWorker(), days = listNoteDays(), now = days[localDateString()];
    await (await caches.open(LIST_NOTE_CACHE)).put(TODAY_APP_FOLDER + LIST_NOTE_TAG, new Response(JSON.stringify({ days, closed: '' })));
    if (!now) { (await worker.getNotifications({ tag: LIST_NOTE_TAG })).forEach(n => n.close()); return 'none'; }
    // Always shown again, also unchanged: on Android Chrome doesn't know when the phone took one away (a restart). It makes no sound.
    await worker.showNotification(now.title, listNoteOptions(now));
    checkListNoteAllowed(); return 'shown';
  }).catch(error => { console.error('The list could not be shown as a notification', error); return canListNote() && Notification.permission !== 'granted' ? 'blocked' : 'failed'; });
}
// Android lets Chrome hand over a notification that it then doesn't show; only after that does the permission here say so.
let listNoteAllowed = true;
async function checkListNoteAllowed() {
  await new Promise(done => setTimeout(done, 2000));
  const allowed = Notification.permission === 'granted'; if (allowed === listNoteAllowed) return allowed;
  listNoteAllowed = allowed; if (document.querySelector('[data-list-note]')) renderView();
  return allowed;
}
const listNoteBody = now => now.lines.map(x => `• ${x}`).join('\n');
const listNoteOptions = now => ({ tag: LIST_NOTE_TAG, body: listNoteBody(now), silent: true, icon: `${TODAY_APP_FOLDER}icons/${APP_IS_TEST ? 'test-' : ''}icon-192.png`, badge: `${TODAY_APP_FOLDER}icons/badge-96.png` });

/* ---------- the switch, in Smorgas Today ---------- */
const LIST_NOTE_BLOCKED = 'Your phone is blocking notifications for Smorgas Today. To allow them, hold the Smorgas Today icon, tap the i, then Notifications.';
const listNoteBlocked = () => appStorage.read(LIST_NOTE_KEY, false) === true && Notification.permission !== 'granted';
const listNoteSwitch = () => canListNote() ? `<label class="switch-option today-list-note"><input type="checkbox" class="preference-switch" role="switch" data-list-note${listNoteOn() ? ' checked' : ''}><span>Show this list as a notification</span></label>${listNoteBlocked() ? `<p class="field-hint today-list-note-hint">${LIST_NOTE_BLOCKED}</p>` : ''}` : '';
async function setListNote(on) {
  if (!on) {
    clearTimeout(listNoteTimer); appStorage.write(LIST_NOTE_KEY, false); await listNoteTurn;
    await (await caches.open(LIST_NOTE_CACHE)).delete(TODAY_APP_FOLDER + LIST_NOTE_TAG);
    (await (await listNoteWorker(false))?.getNotifications({ tag: LIST_NOTE_TAG }))?.forEach(n => n.close());
    return;
  }
  const allowed = await Notification.requestPermission(), kept = allowed === 'granted' && appStorage.write(LIST_NOTE_KEY, true);
  let went = allowed !== 'granted' ? 'blocked' : kept ? await sendListNote() : 'failed';
  if (went === 'shown' && !await checkListNoteAllowed()) went = 'blocked';
  if (went === 'shown' || went === 'none') askListNoteWakeUps(); else if (went === 'failed') appStorage.write(LIST_NOTE_KEY, false);
  renderView();
  // Its result is out of sight, so it says where to look (UI rule 95).
  showAppMessage({ shown: 'Your list is now a notification. Swipe down from the top of your phone to see it. It can be at the bottom, under Silent notifications.',
    none: 'It’s on. There’s nothing left to do today, so the notification comes with your next to-do.', blocked: LIST_NOTE_BLOCKED,
    failed: 'The notification could not be turned on. Close the app, open it again and try once more.' }[went] || LIST_NOTE_BLOCKED);
}
// Chrome on Android, for installed apps only. Elsewhere the list changes when an app is opened.
async function askListNoteWakeUps() { try { await (await listNoteWorker())?.periodicSync?.register('today-list', { minInterval: 12 * 3600000 }); } catch (_) {} }

onDataChange(queueListNote);
window.addEventListener('load', () => { queueListNote(); if (listNoteOn()) { askListNoteWakeUps(); dropOldListNote().catch(() => {}); } });
window.addEventListener('storage', queueListNote);   // the other apps changed something (after this page read it)
document.addEventListener('visibilitychange', () => { if (!document.hidden) queueListNote(); else if (listNoteTimer) sendListNote(); });
