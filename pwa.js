/* Installation and offline support (copied from Meal Rotation's pwa.js). Data stays in the app's own storage. */
(() => {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  if (!['http:', 'https:'].includes(location.protocol)) return;
  // S124 (Meal Rotation's S363): now and then the browser opens the app without its service worker, and then nothing keeps files of two versions apart. Open it again, once.
  const flag = `task-planner-reopened:${location.pathname}`;
  navigator.serviceWorker.getRegistration().then(registration => {
    if (navigator.serviceWorker.controller) sessionStorage.removeItem(flag);
    else if (registration?.active && navigator.onLine && !sessionStorage.getItem(flag)) { sessionStorage.setItem(flag, '1'); location.reload(); }
  }).catch(() => {});
  /* S364: the app drew nothing (files of two updates mixed, 2026-12-31). Fetch its files fresh, let a waiting update take over and open again, once by itself;
     if that does not help, say so instead of leaving a blank screen. Never touches saved data. */
  const blankFlag = `task-planner-blank:${location.pathname}`;
  const openAgain = async () => {
    const limit = ms => new Promise(done => setTimeout(done, ms));
    const files = [...document.querySelectorAll('script[src], link[rel="stylesheet"]')].map(el => fetch(el.src || el.href, { cache: 'reload' }).catch(() => {}));
    const takeOver = navigator.serviceWorker.getRegistration().then(async registration => {
      await registration?.update().catch(() => {});
      if (registration?.waiting) await new Promise(done => { navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }); registration.waiting.postMessage('takeOver'); });
    }).catch(() => {});
    await Promise.race([Promise.all([...files, takeOver]), limit(5000)]);
    location.reload();
  };
  const checkDrawn = () => {
    const main = document.getElementById('view'); if (!main) return;
    if (main.childElementCount) { sessionStorage.removeItem(blankFlag); return; }
    if (navigator.onLine && !sessionStorage.getItem(blankFlag)) { sessionStorage.setItem(blankFlag, '1'); openAgain(); return; }
    main.innerHTML = '<p class="empty-note">The app didn\u2019t open all the way. Your saved tasks are not affected. Try again, or close the app and open it again.</p><button type="button" class="pocket-btn">Try again</button>';
    main.querySelector('button').onclick = event => { event.target.disabled = true; openAgain(); };
  };
  if (document.readyState === 'complete') checkDrawn();
  else window.addEventListener('load', checkDrawn, { once: true });

  const register = () => {
    navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' })
      .catch(error => console.warn('Smorgas Chored offline setup could not finish:', error));
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
})();
