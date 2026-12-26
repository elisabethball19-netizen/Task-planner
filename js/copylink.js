/* Copy link icon (S81, her ask 2026-12-25): one tap copies this app's own link, to give to someone. Only for her: it is off
   until the version number at the top right is tapped seven times quickly (the same again turns it off), and nothing in the
   app mentions it. The choice is kept under one key shared by Meal Rotation, Task Planner, Today and their test versions, so
   turning it on in one turns it on in all of them on that phone. It has neither app's prefix on purpose: it is never in a
   backup, and a reset or Erase everything leaves it as it was. Meal Rotation has its own copy of this (import-export.js). */
const COPY_LINK_KEY = 'ownerCopyLinkV1';
const COPY_LINK_TAPS = 7, COPY_LINK_GAP = 800;   // taps, and the longest pause between two of them (ms)
function copyLinkOn() { try { return window.localStorage.getItem(COPY_LINK_KEY) === 'on'; } catch (_) { return false; } }
// The page's own folder, plus test.html in the test version, whatever ?view= or index.html it was opened with.
function appLink() { return new URL(APP_IS_TEST ? './test.html' : './', window.location.origin + window.location.pathname).href; }
// Puts the icon right after the last top button (Today, which has none, shows it at the left), or takes it away.
function syncCopyLink() {
  const version = document.querySelector('.app-version'), old = document.getElementById('copyLink');
  if (copyLinkOn() && !old && version) {
    const b = document.createElement('button'); b.type = 'button'; b.id = 'copyLink'; b.className = 'iconbtn'; b.title = 'Copy app link';
    b.setAttribute('aria-label', 'Copy app link'); b.innerHTML = icon('link'); version.before(b);
  } else if (!copyLinkOn()) old?.remove();
  if (typeof syncQuickBar === 'function') syncQuickBar();
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (_) {
    const area = document.createElement('textarea'); area.value = text; area.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.append(area); area.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_) { /* not allowed */ } area.remove(); return ok;
  }
}
let versionTaps = 0, versionTapAt = 0;
document.addEventListener('click', async event => {
  if (event.target.closest('#copyLink')) { showNote(await copyText(appLink()) ? 'Link copied' : 'Could not copy the link.'); return; }
  if (!event.target.closest('.app-version')) { versionTaps = 0; return; }
  versionTaps = event.timeStamp - versionTapAt > COPY_LINK_GAP ? 1 : versionTaps + 1; versionTapAt = event.timeStamp;
  if (versionTaps < COPY_LINK_TAPS) return;
  versionTaps = 0; const on = !copyLinkOn();
  try { if (on) window.localStorage.setItem(COPY_LINK_KEY, 'on'); else window.localStorage.removeItem(COPY_LINK_KEY); } catch (_) { showNote('Could not save that.'); return; }
  syncCopyLink(); showNote(on ? 'Copy link icon is on' : 'Copy link icon is off');
});
// Turned on or off in another of the apps while this one was open.
window.addEventListener('storage', event => { if (event.key === COPY_LINK_KEY || event.key === null) syncCopyLink(); });
