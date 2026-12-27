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
  const register = () => {
    navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' })
      .catch(error => console.warn('Smorgas Chored offline setup could not finish:', error));
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
})();
