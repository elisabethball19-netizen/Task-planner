/* S409: shows today's to-dos as a notification while the apps are closed (js/listnote.js, which says what the saved copy holds). A worker of its own, beside
   service-worker.js, because of its scope: Android gives a notification to the installed app whose address (the manifest's scope, ./index.html) the worker's
   scope falls under. The folder's own worker (./) falls under none, so its notifications came from Chrome, where the phone can be blocking them without a word
   (S410). The '?list-note' keeps this worker from taking charge of any page. It has no fetch part and keeps no app files. */
const LIST_NOTE_CACHE = 'today-list-note';
const PAGE = self.registration.scope.split('?')[0], TEST = PAGE.endsWith('/test.html');
const TAG = TEST ? 'today-list-test' : 'today-list', fileUrl = path => new URL(path, self.registration.scope).href;
const dayNow = () => { const d = new Date(), two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
async function readListNote() { const saved = await (await caches.open(LIST_NOTE_CACHE)).match(fileUrl('./' + TAG)); return saved ? saved.json() : null; }
async function showListNote() {
  const note = await readListNote(); if (!note) return;   // switched off
  const today = dayNow(), now = note.days[today];
  if (note.closed === today) return;   // swiped away today: back tomorrow, or when an app opens
  if (!now) { (await self.registration.getNotifications({ tag: TAG })).forEach(n => n.close()); return; }   // nothing to do, or not opened for days: never an old list
  await self.registration.showNotification(now.title, { tag: TAG, body: now.lines.map(x => `• ${x}`).join('\n'), silent: true, icon: fileUrl(`./icons/${TEST ? 'test-' : ''}icon-192.png`), badge: fileUrl('./icons/badge-96.png') });
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('periodicsync', event => { if (event.tag === 'today-list') event.waitUntil(showListNote()); });
self.addEventListener('notificationclose', event => event.waitUntil((async () => {
  const note = await readListNote(); if (note) await (await caches.open(LIST_NOTE_CACHE)).put(fileUrl('./' + TAG), new Response(JSON.stringify({ ...note, closed: dayNow() })));
})()));
// A tap opens Smorgas Today; the list stays.
self.addEventListener('notificationclick', event => event.waitUntil((async () => {
  const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => c.url.split(/[?#]/)[0] === PAGE);
  if (open) await open.focus(); else await self.clients.openWindow(PAGE);
})()));
