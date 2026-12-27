/* The test versions (test.html and today/test.html) wear Meal Rotation's test banner (#test-banner, her picks 2026-12-23),
   stuck to the top while scrolling, with Reset Test App. The real apps never get it. Loaded by Task Planner and Today;
   Today shows Task Planner's data and keeps none of its own, so a reset in either one empties both test versions. */
const testBanner = APP_IS_TEST ? document.createElement('div') : null;
function testBannerHeight() { return testBanner ? testBanner.offsetHeight : 0; }
if (testBanner) {
  testBanner.id = 'test-banner'; testBanner.setAttribute('role', 'banner');
  testBanner.innerHTML = '<strong>TEST APP — SETUP &amp; INITIAL USE</strong><button id="test-reset" type="button">Reset Test App</button>';
  document.body.prepend(testBanner);
  const fit = () => document.documentElement.style.setProperty('--test-banner-height', testBannerHeight() + 'px');
  fit(); new ResizeObserver(fit).observe(testBanner);
  document.getElementById('test-reset').onclick = confirmTestReset;
}
// Asks first: Undo cannot bring this back.
function confirmTestReset() {
  openFormDialog({
    title: 'Reset the test app?', saveLabel: 'Reset test app',
    build: body => {
      const p = document.createElement('p'); p.className = 'muted';
      p.textContent = document.body.classList.contains('today-app')
        ? 'Today shows Smorgas Chored’s test tasks, so this resets both test apps: all test tasks, trips, lists and settings will be deleted. Your real apps are not affected.'
        : 'All test tasks, trips, lists and settings will be deleted. Your real app is not affected.';
      body.append(p);
    },
    onSave: () => afterDialogClosed(resetTestApp)
  });
}
// Removes only what the test version saved: its own prefix, and what it wrote into the meal test app's sandbox.
function resetTestApp() {
  if (!APP_IS_TEST || STORAGE_PREFIX !== 'taskPlannerTest:') return;
  for (const key of Object.keys(window.localStorage)) if (key.startsWith(STORAGE_PREFIX)) window.localStorage.removeItem(key);
  for (const key of [MEAL_TICKS_KEY, CALENDAR_HANDOFF_KEY, RESTOCK_HANDOFF_KEY]) window.localStorage.removeItem(key);
  window.location.reload();
}
