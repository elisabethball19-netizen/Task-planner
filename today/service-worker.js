/* Today's offline shell. Copied from Task Planner's service-worker.js (itself from Meal Rotation's); only the names and the
   file list changed. Its scope is this folder, so it never controls Task Planner's own pages. It also keeps Task Planner's
   files that Today loads (../js), always fetched fresh when online, so Task Planner updates reach Today too. */
/* Bump this version when changing Today's files (and TODAY_VERSION in today.js). */
const SHELL_VERSION = 'v306';
const CACHE_PREFIX = `today-shell:${self.registration.scope}:`;
const CACHE_NAME = CACHE_PREFIX + SHELL_VERSION;
const SHELL_FILES = [
  './', './index.html', './test.html', './today.js', './today.css', './manifest.webmanifest', './manifest-test.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/icon-16.png', './icons/icon-32.png', './icons/favicon.ico',
  './icons/test-icon-192.png', './icons/test-icon-512.png', './icons/test-apple-touch-icon.png', './icons/test-icon-16.png', './icons/test-icon-32.png', './icons/test-favicon.ico',
  './icons/meal-icon-192.png', './icons/badge-96.png',
  '../styles.css', '../pwa.js', '../icons/icon-192.png', '../icons/test-icon-192.png',
  '../js/storage.js', '../js/icons.js', '../js/dialogs.js', '../js/testbanner.js', '../js/copylink.js', '../js/state.js', '../js/tasks.js', '../js/library.js', '../js/weather.js', '../js/holidays.js', '../js/plan.js', '../js/week.js', '../js/cook.js', '../js/listnote.js', '../js/restock.js', '../js/calendar.js', '../js/pagevideos.js', '../js/pagevideo.js'
];
const SHELL_URLS = new Set(SHELL_FILES.map(path => new URL(path, self.registration.scope).href));

/* S93 (copied from Meal Rotation, its S336, v1082): a page opens with one version's files, all new or all saved, and its number is the one of those files. The host (GitHub Pages) can hand out an
   older copy of a file for about ten minutes after an update, and does so whatever is after the ? in its address. It stamps the files of one update within a few
   seconds of each other (Last-Modified), and updates are at least half a minute apart: a wider gap means the files do not belong together. Every push needs its own number. */
const APP_FILES = SHELL_FILES.filter(path => /\.(js|css)$/.test(path));   // every script and style sheet a page loads
const PAGE_FILES = ['./index.html', './test.html', ...APP_FILES];   // always all of them: the app and its test version share these saved copies, so opening one keeps both current (S270)
/* S364: the page itself says which files it needs. The lists above are those of this worker's own version: a file that came with a later update was not in them, so an older
   worker let the browser hand out its own, older copy of it, and the app opened blank (2026-12-31). */
const filesNamedIn = (page, html) => [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"?#]+\.(?:js|css))"/g)].map(found => new URL(found[1], page).href);
const HTML_URLS = PAGE_FILES.filter(path => path.endsWith('.html')).map(path => new URL(path, self.registration.scope).href);
const VERSION_URL = new URL('./service-worker.js', self.registration.scope).href;
const fileUrl = path => new URL(path, self.registration.scope).href;
const wait = (ms, signal) => new Promise((_, reject) => setTimeout(() => reject(new Error(signal)), ms));

async function fetchFile(url, version, cache) {
  const response = await fetch(url + '?v=' + version, { cache });
  if (!response.ok || response.type === 'opaque') throw new Error('App file unavailable');
  return response;
}

const madeAt = response => Date.parse(response.headers.get('Last-Modified') || '');
function checkOneUpdate(times) {
  const known = times.filter(Number.isFinite);
  if (known.length && Math.max(...known) - Math.min(...known) > 20000) throw new Error('Files of two updates');
}

// The number that is live now and when it was made; no version when there is no answer.
async function liveVersion() {
  try {
    const response = await Promise.race([fetch(VERSION_URL + '?now=' + Date.now(), { cache: 'no-store' }), wait(3000, 'Offline')]);
    return { version: (response.ok && (await response.text()).match(/SHELL_VERSION\s*=\s*'(v\d+)'/)?.[1]) || '', made: madeAt(response) };
  } catch (_) { return { version: '', made: NaN }; }
}

/* S270: a page can open with a newer update than this worker (a new worker waits until the app is closed). Without a saved copy of it, the next opening that could
   not get one update's files went back to this worker's own, older ones (v342 back to v337, 2026-12-30). So every update opened is saved whole under its own number,
   and the app never opens with an older one than it has, also when the host still hands out the last update. To take an update back, push it under a new, higher number. */
const numberOf = name => Number(name.match(/v(\d+)$/)?.[1] || 0);
async function savedVersions() {   // newest first
  return (await caches.keys()).filter(name => name.startsWith(CACHE_PREFIX)).map(name => 'v' + numberOf(name)).sort((a, b) => numberOf(b) - numberOf(a));
}
async function savedFiles(version) {   // null when a file is missing
  const cache = await caches.open(CACHE_PREFIX + version);
  return wholeSet(async url => {
    const saved = await cache.match(url);
    return saved && { body: await saved.blob(), type: saved.headers.get('Content-Type') || '' };
  });
}
// The pages and every file they name, each through get(address); null when one is missing. This worker's own list is asked for at the same time, to lose no time.
async function wholeSet(get) {
  const asked = new Map(), ask = url => { if (!asked.has(url)) asked.set(url, Promise.resolve(get(url)).catch(() => null)); return asked.get(url); };
  PAGE_FILES.forEach(path => ask(fileUrl(path)));
  const pages = await Promise.all(HTML_URLS.map(ask)); if (!pages.every(Boolean)) return null;
  const named = (await Promise.all(pages.map(async (page, i) => filesNamedIn(HTML_URLS[i], await page.body.text())))).flat();
  const files = await Promise.all([...new Set([...HTML_URLS, ...named])].map(async url => [url, await ask(url)]));
  return files.every(([, file]) => file) ? new Map(files) : null;
}
async function newestSaved() {
  try {
    for (const version of await savedVersions()) {
      const files = await savedFiles(version);
      if (files) return { version, files };
    }
  } catch (_) {}
  return { version: SHELL_VERSION, files: null };
}
async function saveOpened({ version, files }) {
  if (!files) return;
  const cache = await caches.open(CACHE_PREFIX + version);
  await Promise.all([...files].map(([address, file]) => cache.put(address, asResponse(file))));
  for (const old of await savedVersions()) if (old !== SHELL_VERSION && numberOf(old) < numberOf(version)) await caches.delete(CACHE_PREFIX + old);
}

// What the page being opened gets: {version, files: Map(address -> file)}; no files = this worker's saved ones.
let opened = null;
/* S124 (copied from Meal Rotation, its S363, v1110): a page file can be asked for while this worker does not know the page (the browser put it to sleep, or it
   took over from an older one). Those files come as one checked set too, never one by one: that could give new styles with old code. */
const APP_ROOT = fileUrl('../'), isCode = url => url.startsWith(APP_ROOT) && /\.(js|css)$/.test(url) && !url.endsWith('service-worker.js');   // also a file this worker's lists do not know (S364)
const pageFor = () => (opened ||= openPage());
async function openPage() {
  const [{ version, made }, saved] = await Promise.all([liveVersion(), newestSaved()]);
  if (version && (!saved.files || numberOf(version) >= numberOf(saved.version))) {
    try {
      const files = await Promise.race([wholeSet(async url => {
        const response = await fetchFile(url, version, 'no-cache');
        return { body: await response.blob(), type: response.headers.get('Content-Type') || '', made: madeAt(response) };
      }), wait(version === SHELL_VERSION ? 4000 : 10000, 'Slow connection')]);
      if (!files) throw new Error('App file unavailable');
      checkOneUpdate([made, ...[...files.values()].map(file => file.made)]);
      return { version, files };
    } catch (_) {}
  }
  return saved;
}
const asResponse = file => new Response(file.body, { headers: { 'Content-Type': file.type } });

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const files = await Promise.all(SHELL_FILES.map(async path => [fileUrl(path), await fetchFile(fileUrl(path), SHELL_VERSION, 'reload')]));
    // Files that do not belong to this version are not saved; the browser tries again the next time the app opens.
    const live = await liveVersion();
    if (live.version !== SHELL_VERSION) throw new Error('Another version is live');
    checkOneUpdate([live.made, ...files.map(([, response]) => madeAt(response))]);
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(files.map(([url, response]) => cache.put(url, response)));
  })());
  // Let an existing editing session finish before a new worker takes over.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && numberOf(name) < numberOf(CACHE_NAME))
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

// S364: a page that opened blank asks the waiting worker to take over (pwa.js).
self.addEventListener('message', event => { if (event.data === 'takeOver') self.skipWaiting(); });

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Only cache this app's static shell, never imports, backups, or other sites.
  const canonical = new URL(url.pathname, url.origin).href;
  if (!SHELL_URLS.has(canonical) && !isCode(canonical)) return;

  if (event.request.mode === 'navigate') {
    const page = canonical === fileUrl('./test.html') ? 'test.html' : 'index.html', opening = opened = openPage();
    // Keep the saved app current, also when a file changed under the same number.
    event.waitUntil(opening.then(saveOpened).catch(() => {}));
    event.respondWith(opening.then(async ({ files }) => {
      if (files) return asResponse(files.get(fileUrl('./' + page)));
      return (await (await caches.open(CACHE_NAME)).match(fileUrl('./' + page))) || fetch(event.request);
    }));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME), page = isCode(canonical) ? await pageFor() : opened && await opened, file = page?.files?.get(canonical);
    if (file) return asResponse(file);
    if (page && !page.files) { const saved = await cache.match(canonical); if (saved) return saved; }
    // Icons and manifests, or a file asked for after the browser put this worker to sleep.
    try { return await fetchFile(canonical, page?.version || SHELL_VERSION, 'no-cache'); }
    catch (_) { return (await cache.match(canonical)) || Response.error(); }
  })());
});
