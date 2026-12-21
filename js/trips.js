/* O19 Trips page (her design 2026-12-20 10:06-10:37 PM, thread 'Plan shared calendar and trips home').
   Her rule: setting up and doing are kept apart. The Trips page lists the trips; a trip's own page is only for packing
   (bag buttons, folding sections, a tap ticks a row or counts one); everything else lives in Trip settings (tabs Trip,
   Packing, Before you leave, Notes), which opens by itself after Add a trip and afterwards only from the trip's gear.
   These are full pages (views 'trips', 'trip', 'tripSettings' in js/app.js), out of the bottom nav, Back goes back.
   The data and the windows they open are the packing ones (js/packing.js) and the plan-ahead ones (js/calendar.js). */
const TRIP_TABS = [['trip', 'Trip'], ['packing', 'Packing'], ['before', 'Prep'], ['notes', 'Notes']];
// Screen state only (not saved): which sections are folded, the bag shown, the Packing tab's search.
const tripScreen = { folded: new Set(), setOpen: new Set(), beforeFolded: new Set(), bag: 'all', search: '', key: '', flipped: new Set(), masterNote: '', packNote: '', tri: {}, openSec: null, beforeSet: false };

function tripOf(id) { return appData.events.find(e => e.id === id && e.kind === 'trip') || null; }
function tripEndOf(event, start) { return addDays(start, spanDays(event)); }
// Trips already over: every saved packing list from a day gone by, and one-time trips that have ended. Newest first.
function pastTrips(data, today = todayString()) {
  const out = [], seen = new Set();
  for (const e of (data.events || []).filter(x => x.kind === 'trip')) {
    const starts = new Set(Object.keys(e.packing || {}));
    if (repeatOf(e) === 'none') starts.add(e.date);
    for (const s of starts) { if (tripEndOf(e, s) >= today || seen.has(packKey(e, s))) continue; seen.add(packKey(e, s)); out.push({ event: e, start: s }); }
  }
  return out.sort((a, b) => b.start.localeCompare(a.start));
}
function tripKindName(data, event, start) { const id = packList(event, start)?.typeId; return data.tripTypes?.find(t => t.id === id)?.name || ''; }
function tripLeavesText(start, end, today = todayString()) {
  if (today > end) return 'back home';
  if (today >= start) return today === end ? 'last day' : 'under way';
  const n = Math.round((parseDate(start) - parseDate(today)) / 864e5);
  return n === 1 ? 'leaves tomorrow' : `leaves in ${n} days`;
}
function tripDatesShort(event, start) { const end = tripEndOf(event, start); return `${eventDateText(start)}${end !== start ? ` – ${eventDateText(end)}` : ''}`; }
// One quiet line per trip card: how much is packed and how many before-you-leave jobs are done.
function tripProgressText(data, event, start) {
  const rows = packRows(data, event, start), packed = rows.reduce((n, r) => n + Math.min(r.got, r.need), 0), all = rows.reduce((n, r) => n + r.need, 0);
  const jobs = eventPrepList(data, event), done = jobs.filter(p => event.done?.[prepDoneKey(event, p.id, start)]).length;
  return [all ? (packed >= all ? 'All packed' : packed ? `Packed ${packed} of ${all}` : 'Not packed yet') : 'Nothing to pack yet', jobs.length ? `${done} of ${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'} done` : ''].filter(Boolean).join(' · ');
}

// Opening the pages: each is a history step (Back returns), with the trip in the history state.
function openTripsPage() { if (settingsOpen()) closeSettings(); showView('trips', { params: {} }); }
function openTripPage(eventId, start = null, { replace = false } = {}) {
  const e = tripOf(eventId); if (!e) return;
  start = start || tripStartFor(e, todayString());
  if (settingsOpen()) closeSettings();
  showView('trip', { params: { eventId, start }, replace });
}
function openTripSettings(eventId, start = null, tab = 'trip', { replace = false, fromTrip = false } = {}) {
  const e = tripOf(eventId); if (!e) return;
  start = start || tripStartFor(e, todayString());
  showView('tripSettings', { params: { eventId, start, tab, fromTrip }, replace });
}
// The trip (and its occurrence) the open page shows, or null when it has gone (deleted, or Undo took it back).
function viewTrip() { const p = viewParams || {}, e = p.eventId && tripOf(p.eventId); return e ? { event: e, start: p.start || tripStartFor(e, todayString()), p } : null; }
function tripScreenFor(event, start) { const k = packKey(event, start); if (tripScreen.key !== k) Object.assign(tripScreen, { folded: new Set(), setOpen: new Set(), beforeFolded: new Set(), bag: 'all', search: '', key: k, flipped: new Set(), masterNote: '', packNote: '', tri: {}, openSec: null, beforeSet: false }); }
const tripTitle = (text, tools = '') => `<div class="page-title-row trip-title-row"><button type="button" class="iconbtn trip-back" data-trip-action="back" title="Back" aria-label="Back">${icon('chevronLeft')}</button><h2 class="view-page-title" tabindex="-1">${escapeHtml(text)}</h2>${tools}</div>`;

/* Trips page: + Add a trip, the trips coming up within a year as cards in their first day's colour (name, dates, how
   long until, packed and jobs), past trips folded below with Copy to a new trip (her pick 10:28 PM), then the master
   lists (also in Settings > Master lists). */
let pastTripsOpen = false;
function renderTrips(main) {
  const today = todayString(), coming = packHubTrips(appData, today), past = pastTrips(appData, today);
  const card = ({ event, start }) => {
    const end = tripEndOf(event, start), kind = tripKindName(appData, event, start), wd = weekdayOf(start);
    return `<button type="button" class="trip-card day-${wd}" data-trip-open="${escapeHtml(event.id)}" data-start="${start}" aria-label="${escapeHtml(event.name)}">
      <span class="plan-date"><strong>${escapeHtml(WEEKDAYS[wd].slice(0, 3))}</strong><span>${parseDate(start).getDate()}</span></span>
      <span class="trip-card-body"><span class="trip-card-name">${escapeHtml(event.name)}</span>
        <span class="trip-card-line">${escapeHtml([tripDatesShort(event, start), kind, tripLeavesText(start, end, today)].filter(Boolean).join(' · '))}</span>
        <span class="trip-card-line">${escapeHtml(tripProgressText(appData, event, start))}</span></span>
      <span class="trip-card-chevron">${icon('chevronRight')}</span></button>`;
  };
  const n = appData.packItems?.length || 0;
  main.innerHTML = tripTitle('Trips') + `<button type="button" class="add-part trip-add" data-trip-action="add">${icon('plus')}<span>Add a trip</span></button>
    <div class="trip-cards">${coming.map(card).join('') || '<p class="empty-note">No trips in the next year yet.</p>'}</div>
    ${past.length ? `<div class="pack-fold trip-past"><div class="pack-fold-head" aria-expanded="${pastTripsOpen}">
      <button type="button" class="pack-fold-chevbtn" data-trip-action="past" aria-expanded="${pastTripsOpen}" aria-label="${pastTripsOpen ? 'Close' : 'Open'} past trips" tabindex="-1"><span class="pack-fold-chevron">${icon('chevronRight')}</span></button>
      <button type="button" class="pack-fold-toggle" data-trip-action="past" aria-expanded="${pastTripsOpen}" aria-label="${pastTripsOpen ? 'Close' : 'Open'} past trips"><span class="pack-fold-name">Past trips</span><span class="pack-fold-count">${past.length === 1 ? '1 trip' : `${past.length} trips`}</span></button></div>
      ${pastTripsOpen ? `<div class="trip-past-list">${past.map(({ event, start }) => `<div class="trip-past-row"><button type="button" class="trip-past-name" data-trip-open="${escapeHtml(event.id)}" data-start="${start}"><span>${escapeHtml(event.name)}</span><small>${escapeHtml([tripDatesShort(event, start), parseDate(start).getFullYear(), tripKindName(appData, event, start)].filter(Boolean).join(' · '))}</small></button>
        <button type="button" class="week-nudge trip-copy" data-trip-copy="${escapeHtml(event.id)}" data-start="${start}">Copy to a new trip</button></div>`).join('')}</div>` : ''}</div>` : ''}
    <div class="prep-lines trip-master-lines"><button type="button" class="prep-line" data-master-list="packing">${escapeHtml(`Master packing list · ${n === 1 ? '1 item' : `${n} items`}`)}</button><button type="button" class="prep-line" data-master-list="trip">${escapeHtml(`${PREP_LIST_TITLE.trip} · ${prepListSummary('trip')}`)}</button></div>`;
}

/* A trip's page (doing): name and dates, the gear (Trip settings), whose bag, then the list in folding sections (open
   to start). A tap anywhere on a row packs it (or one more of a counted item; a full row empties); Undo puts it back.
   No menus or setup here (her rule 10:26 PM). After the trip: Add a note for next time. */
function renderTrip(main) {
  const t = viewTrip(); if (!t) { main.innerHTML = tripTitle('Trip') + '<p class="empty-note">This trip is gone.</p>'; return; }
  const { event, start } = t, today = todayString(), end = tripEndOf(event, start); tripScreenFor(event, start);
  const list = packList(event, start), going = packGoing(appData, list), people = peopleList(appData);
  if (tripScreen.bag !== 'all' && tripScreen.bag !== 'shared' && !going.includes(tripScreen.bag)) tripScreen.bag = 'all';
  const rows = packRows(appData, event, start, tripScreen.bag), sections = packSections(appData);
  const gear = `<button type="button" class="iconbtn" data-trip-action="settings" title="Trip settings" aria-label="Trip settings">${icon('settings')}</button>`;
  let html = tripTitle(event.name, gear) + `<p class="trip-dates">${escapeHtml(`${packDateText(event, start)} · ${tripLeavesText(start, end, today)}`)}</p>`;
  if (today > end) html += `<button type="button" class="welcome-primary trip-note-btn" data-trip-action="note">Add a note for next time</button><p class="field-hint trip-note-hint">${escapeHtml(tripKindName(appData, event, start) ? `Like “we needed more covers”. Your next ${tripKindName(appData, event, start)} trip shows it while you set up.` : 'Like “we needed more covers”. Pick a trip kind in Trip settings to keep notes for next time.')}</p>`;
  if (people.length && list?.items.length && going.length > 1) html += `<div class="quick-choices pack-people trip-bags">${[['all', 'Everyone'], ...going.map(id => [id, personName(appData, id)]), ['shared', 'Shared']]
    .map(([v, txt]) => `<button type="button" class="week-nudge" data-trip-bag="${escapeHtml(v)}" aria-pressed="${tripScreen.bag === v}">${escapeHtml(txt)}</button>`).join('')}</div>`;
  if (!list?.items.length) {
    html += `<p class="empty-note">Nothing to pack yet.</p><button type="button" class="add-part" data-trip-action="setup-packing">${icon('plus')}<span>Set up the packing list</span></button>`;
    main.innerHTML = html; return;
  }
  if (rows.length) {
    const packed = rows.reduce((n, r) => n + Math.min(r.got, r.need), 0), all = rows.reduce((n, r) => n + r.need, 0);
    const who = tripScreen.bag === 'all' ? '' : tripScreen.bag === 'shared' ? 'Shared things: ' : `${personName(appData, tripScreen.bag)}’s bag: `;
    html += `<p class="trip-summary">${escapeHtml(packed >= all ? (who ? `${who}all packed` : 'All packed') : `${who}${packed} of ${all} packed`)}</p>`;
  } else html += '<p class="empty-note">Nothing in this bag.</p>';
  // Her ask 2026-12-21 12:19 PM: press and hold packs all of an item at once (Boots · 3 of 3); a closable tip says so.
  if (rows.some(r => r.need > 1)) html += '<p class="field-hint" data-longpress-tip>Press and hold an item to pack all of it at once.</p>';
  const groups = [];
  for (const r of rows) { const g = groups.at(-1); if (g && g.id === r.sectionId) g.rows.push(r); else groups.push({ id: r.sectionId, rows: [r] }); }
  /* Her ask 2026-12-21 12:19 PM: opening one section closes the others (like Meal Groups). It starts on the first
     section with something left to pack. tripScreen.openSec: a section key, '' = all closed, null = not chosen yet. */
  if (tripScreen.openSec == null) tripScreen.openSec = (groups.find(g => g.rows.some(r => r.got < r.need)) || groups[0])?.id || (groups.length ? 'other' : '');
  for (const g of groups) {
    const key = g.id || 'other', open = tripScreen.openSec === key, name = g.id ? packSectionName(appData, g.id) : 'Other';
    const left = g.rows.filter(r => r.got < r.need).length, label = `${open ? 'Close' : 'Open'} ${escapeHtml(name)}`;
    html += `<div class="pack-fold trip-section"><div class="pack-fold-head" aria-expanded="${open}">
      <button type="button" class="pack-fold-chevbtn" data-trip-fold="${key}" aria-expanded="${open}" aria-label="${label}" tabindex="-1"><span class="pack-fold-chevron">${icon('chevronRight')}</span></button>
      <button type="button" class="pack-fold-toggle" data-trip-fold="${key}" aria-expanded="${open}" aria-label="${label}"><span class="pack-fold-name">${escapeHtml(name)}</span><span class="pack-fold-count">${left ? `${left} of ${g.rows.length} to pack` : 'All packed'}</span></button></div>`;
    if (open) html += `<div class="pack-list trip-rows">${g.rows.map(r => {
      const full = r.got >= r.need, key2 = `${r.entry.id}|${r.pid || ''}|${r.group ? 'g' : ''}`;
      return `<label class="restock-item pack-item trip-row${full ? ' done' : ''}"><input type="checkbox" class="done-check" data-trip-tick="${escapeHtml(key2)}"${full ? ' checked' : ''} aria-label="${escapeHtml(`${full ? 'Unpack' : 'Pack'} ${r.name}`)}"><span class="restock-name">${escapeHtml(r.name)}${r.who ? ` <span class="trip-row-who">${escapeHtml(r.who)}</span>` : ''}</span>${r.counted ? `<span class="trip-row-count">${r.got} of ${r.need}</span>` : ''}</label>`;
    }).join('')}</div>`;
    html += '</div>';
  }
  void sections; main.innerHTML = html; main._tips = null;
  dismissibleTip(main, main.querySelector('[data-longpress-tip]'), 'trip-longpress');
  main.querySelector('.tip-restore')?.remove(); // a page has no corner for the (i) button (it covered the version number)
}
// Press and hold (500 ms) on a trip row: pack all of it (all bags on an Everyone row); a full one empties. The tap that
// ends the hold is swallowed, so it doesn't count one more.
let tripHold = null, tripHoldUntil = 0;
document.addEventListener('pointerdown', e => {
  const row = e.target.closest('#view .trip-row'); if (!row) return;
  const key = row.querySelector('[data-trip-tick]')?.dataset.tripTick; if (!key) return;
  clearTimeout(tripHold?.timer);
  tripHold = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { tripHold = null; tripHoldUntil = Date.now() + 1500; packTripRowAll(key); navigator.vibrate?.(30); }, 500) };
});
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { if (tripHold) { clearTimeout(tripHold.timer); tripHold = null; } });
document.addEventListener('pointermove', e => { if (tripHold && Math.hypot(e.clientX - tripHold.x, e.clientY - tripHold.y) > 10) { clearTimeout(tripHold.timer); tripHold = null; } });
document.addEventListener('contextmenu', e => { if (e.target.closest('#view .trip-row')) e.preventDefault(); });
document.addEventListener('click', e => { if (tripHoldUntil > Date.now() && e.target.closest('#view .trip-row')) { e.preventDefault(); e.stopPropagation(); tripHoldUntil = 0; } }, true);
function packTripRowAll(key) {
  const t = viewTrip(); if (!t) return;
  const [entryId, pid, g] = key.split('|'), view = g ? 'all' : pid || 'shared';
  const before = packRows(appData, t.event, t.start, view).find(r => r.entry.id === entryId); if (!before) return;
  const full = before.got >= before.need;
  if (!tickPack(t.event.id, t.start, entryId, full ? 'tap' : 'all', pid || null, g === 'g')) return;
  showUndoToast(full ? `${before.name} unpacked` : `${before.name}: all ${before.need} packed`);
}
function tickTripRow(key) {
  const t = viewTrip(); if (!t) return;
  const [entryId, pid, g] = key.split('|');
  const before = packRows(appData, t.event, t.start, g ? 'all' : pid || 'shared').find(r => r.entry.id === entryId); if (!before) return;
  if (!tickPack(t.event.id, t.start, entryId, 'tap', pid || null, g === 'g')) return;
  const after = packRows(appData, tripOf(t.event.id), t.start, g ? 'all' : pid || 'shared').find(r => r.entry.id === entryId);
  if (after) showUndoToast(after.counted ? `${after.name} · ${after.got} of ${after.need}` : after.got >= after.need ? `${after.name} packed` : `${after.name} unpacked`);
}

/* Trip settings (setting up), in folder tabs like the Tasks page (her pick 10:28 PM). */
let dailyAsked = '';
function renderTripSettings(main) {
  const t = viewTrip(); if (!t) { main.innerHTML = tripTitle('Trip settings') + '<p class="empty-note">This trip is gone.</p>'; return; }
  const { event, start, p } = t, tab = TRIP_TABS.some(x => x[0] === p.tab) ? p.tab : 'trip'; tripScreenFor(event, start);
  const tabs = `<div class="library-tabs trip-tabs" role="tablist">${TRIP_TABS.map(([k, txt]) => `<button type="button" class="library-tab" role="tab" data-trip-tab="${k}" aria-selected="${tab === k}">${txt}</button>`).join('')}</div>`;
  let html = tripTitle('Trip settings') + `<p class="trip-dates">${escapeHtml(event.name)}</p>` + tabs;
  html += tab === 'packing' ? tripPackingTab(event, start) : tab === 'before' ? tripBeforeTab(event, start) : tab === 'notes' ? tripNotesTab(event, start) : tripMainTab(event, start);
  main.innerHTML = html;
  // The trip's length decides the daily items: asked once for this length, here where she sets the trip up.
  const k = `${packKey(event, start)}:${tripDays(event)}`;
  if (tab !== 'notes' && dailyAsked !== k && packAskDaily(appData, event, start)) { dailyAsked = k; setTimeout(() => openPackDailyDialog(event.id, start, renderView), 0); }
}
const tripSetRow = (action, label, value) => `<button type="button" class="trip-set-row" data-trip-action="${action}"><span>${escapeHtml(label)}</span><span class="trip-set-value">${escapeHtml(value)}</span></button>`;
// Weather (her go 2026-12-21 9:57 AM): guessed from the dates, one tap to change; it decides which cold / warm items the trip kind brings.
function tripWeatherField(event, start) {
  const w = tripWeather(event, start), picked = !!packList(event, start)?.weather;
  return `<div class="field">${sectionHead('Weather')}<div class="quick-choices pack-weather">${[['cold', 'Cold'], ['warm', 'Warm'], ['both', 'Both']].map(([v, t]) => `<button type="button" class="week-nudge" data-trip-weather="${v}" aria-pressed="${w === v}">${t}</button>`).join('')}</div>
    <p class="field-hint">${escapeHtml(`${picked ? 'Your pick.' : 'Guessed from the dates.'} ${w === 'both' ? 'Cold and warm weather items both come.' : `${w === 'cold' ? 'Warm' : 'Cold'} weather items start switched off.`}`)}</p></div>`;
}
function tripMainTab(event, start) {
  const list = packList(event, start), people = peopleList(appData), going = packGoing(appData, list), type = list && appData.tripTypes.find(x => x.id === list.typeId);
  const rep = { none: 'No', week: 'Every week', month: 'Every month', year: 'Every year' }[repeatOf(event)];
  /* Her ask 2026-12-21 11:50 AM: kinds will pile up, so a dropdown (the app's choice list, never a native select), and
     a worded button to edit the picked kind (rename, delete). */
  // Her marked-up screenshot 12:46 PM: no worded Edit row; a pencil at the right of the Trip kind heading line.
  const kinds = pickerButton('trip-kind', type?.id || '', type ? type.name : 'No kind', 'Trip kind');
  const kindHead = `<div class="cal-section-head"><span class="cal-section-title">Trip kind</span>${type ? `<button type="button" class="iconbtn cal-head-add" data-trip-action="edit-kind" title="${escapeHtml(`Edit ${type.name}`)}" aria-label="${escapeHtml(`Edit ${type.name}`)}">${icon('edit')}</button>` : ''}</div>`;
  const daily = packDailyNames(appData, event, start);
  return `<div class="trip-set-rows">${tripSetRow('edit-trip', 'Name, dates and repeat', `${tripDatesShort(event, start)}${rep === 'No' ? '' : ` · ${rep}`}`)}
    ${people.length ? tripSetRow('who', 'Who’s going', going.length === people.length ? 'Everyone' : going.length ? going.map(id => personName(appData, id)).join(', ') : 'Nobody picked') : tripSetRow('people', 'Your family', 'Add them')}
    ${daily.length ? tripSetRow('daily', 'Daily items', `${list?.daily ?? 1} of each`) : ''}</div>
    <div class="field">${kindHead}<div class="trip-kind-pick">${kinds}</div>
    <p class="field-hint">${escapeHtml(type && type.learnedFrom === packKey(event, start) ? `This trip’s list becomes your ${type.name} list for next time.` : 'Picks the list this trip starts from, and keeps your notes for next time.')}</p></div>
    ${tripWeatherField(event, start)}
    <button type="button" class="add-part trip-copy-any" data-trip-copy="${escapeHtml(event.id)}" data-start="${escapeHtml(start)}">${icon('plus')}<span>Copy to a new trip</span></button>
    <button type="button" class="welcome-primary trip-done" data-trip-action="done">Done: go to the packing list</button>`;
}
/* Packing tab (her ask 2026-12-21 7:52 AM, an easier way to add from the master list): the whole master list in folding
   sections, a switch on each item (on = on this trip; her note 8:32 AM: switches, not tick boxes, since this is setup), Add all / Take all off on each section's heading, search
   across it, a pencil on a ticked item to change it for this trip. Items on the trip that aren't on the master list show
   too. Each tick is one Undo step. */
/* Her ask 2026-12-21 9:58 AM: section headings like Meal Rotation's Master grocery list (grocery.js catHeader): while a
   section is open, a pencil (rename) and an all on / off switch (state.js createTriToggle: on, off, or a middle dot when
   some are on; mixed -> all on, on -> all off, off -> back to the mix it had). Replaces Add all / Take all off. */
function triSwitchHtml(key, on, n, name) {
  const pos = n && on === n ? 'on' : on === 0 ? 'off' : 'mixed';
  const body = pos === 'on' ? '<rect x="1" y="1" width="38" height="21" rx="10.5" fill="#3f7a5c" stroke="#33634a"/><circle cx="29" cy="11.5" r="8" fill="#fff"/>'
    : pos === 'off' ? '<rect x="1" y="1" width="38" height="21" rx="10.5" fill="#c4cbd1" stroke="#8c969f"/><circle cx="11" cy="11.5" r="8" fill="#fff"/>'
    : '<rect x="1" y="1" width="38" height="21" rx="10.5" fill="#c4cbd1" stroke="#8c969f"/><circle cx="20" cy="11.5" r="8" fill="#3f7a5c" stroke="#fff" stroke-width="1.5"/>';
  return `<button type="button" class="trip-sec-all" data-trip-secall="${escapeHtml(key)}" data-state="${pos}" role="switch" aria-checked="${pos === 'on' ? 'true' : pos === 'off' ? 'false' : 'mixed'}" title="Turn all ${escapeHtml(name)} on or off" aria-label="Turn all ${escapeHtml(name)} on or off"><svg viewBox="0 0 40 23" width="34" height="20" aria-hidden="true">${body}</svg></button>`;
}
// Meal Rotation's master list button (list-check icon), on Before you leave and Packing rows.
const MASTER_LIST_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/></svg>';
function tripPackingTab(event, start) {
  const list = packList(event, start), q = packNameKey(tripScreen.search), type = list && appData.tripTypes.find(x => x.id === list.typeId);
  const onTrip = new Map((list?.items || []).map(e => [e.itemId, e])), order = new Map(packSections(appData).map((s, i) => [s.id, i]));
  const rows = appData.packItems.map(item => ({ item, entry: onTrip.get(item.id) || null, name: onTrip.get(item.id) ? (entryItem(appData, onTrip.get(item.id))?.name || item.name) : item.name, sec: order.has(item.sectionId) ? item.sectionId : null }))
    .concat((list?.items || []).filter(e => !appData.packItems.some(i => i.id === e.itemId)).map(e => ({ item: null, entry: e, name: e.name, sec: null })));
  const shown = rows.filter(r => !q || packNameKey(r.name).includes(q)), n = (list?.items || []).length;
  let html = `<div class="search-line"><input type="search" class="field-input tl-search" data-trip-search placeholder="Search your master list" aria-label="Search your master list" autocomplete="off" value="${escapeHtml(tripScreen.search)}">
    <button type="button" class="iconbtn search-clear" data-trip-action="clear-search" title="Clear search" aria-label="Clear search"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <p class="trip-summary">${escapeHtml(`${n === 1 ? '1 item' : `${n} items`} on this trip. Switch on what’s coming; you tick them off on the trip’s page.`)}</p>
    ${tripScreen.packNote ? `<p class="field-hint trip-master-note" role="status">${escapeHtml(tripScreen.packNote)}</p>` : ''}
    <div class="trip-pack-tools"><button type="button" class="add-part" data-trip-action="add-items">${icon('plus')}<span>Add new items</span></button>${packTypeDiffers(appData, event, start) ? `<button type="button" class="week-nudge restock-all" data-trip-action="update-kind">Update ${escapeHtml(type.name)} list</button>` : ''}</div>`;
  if (!rows.length) html += '<p class="cal-none">Your master list is empty. Add what you might take on any trip.</p>';
  const bySec = new Map();
  for (const r of shown) { if (!bySec.has(r.sec)) bySec.set(r.sec, []); bySec.get(r.sec).push(r); }
  for (const sec of [...bySec.keys()].sort((a, b) => (order.get(a) ?? 1e6) - (order.get(b) ?? 1e6))) {
    const items = bySec.get(sec).sort((a, b) => a.name.localeCompare(b.name)), key = sec || 'other', name = sec ? packSectionName(appData, sec) : 'Other';
    const open = !!q || tripScreen.setOpen.has(key), label = `${open ? 'Close' : 'Open'} ${escapeHtml(name)}`, on = items.filter(r => r.entry).length, all = on === items.length;
    html += `<div class="pack-fold"><div class="pack-fold-head" aria-expanded="${open}">
      <button type="button" class="pack-fold-chevbtn" data-trip-setfold="${key}" aria-expanded="${open}" aria-label="${label}" tabindex="-1"><span class="pack-fold-chevron">${icon('chevronRight')}</span></button>
      <button type="button" class="pack-fold-toggle" data-trip-setfold="${key}" aria-expanded="${open}" aria-label="${label}"><span class="pack-fold-name">${escapeHtml(name)}</span><span class="pack-fold-count">${on} of ${items.length} on this trip</span></button>
      ${open ? `<span class="trip-sec-pair">${sec ? `<button type="button" class="iconbtn trip-sec-rename" data-trip-secname="${escapeHtml(sec)}" title="Rename ${escapeHtml(name)}" aria-label="Rename ${escapeHtml(name)}">${icon('edit')}</button>` : ''}${triSwitchHtml(key, on, items.length, name)}</span>` : ''}</div>
      ${open ? `<div class="trip-set-items">${items.map(({ item, entry, name: nm }) => {
        const note = [item ? itemNote(appData, item) : '', entry && entry.count != null ? `this trip: ${packNeed(appData, event, entry, list)}` : '', entry?.over ? 'changed for this trip' : ''].filter(Boolean).join(' · ');
        const id = item ? item.id : `entry:${entry.id}`;
        /* Her ask 2026-12-21 9:09 AM, like Meal Rotation's Edit groceries: no pencil, tap the name to edit (on the trip:
           Edit for this trip; off: the master item); an item changed for this trip gets the master list button instead
           of an 'Update master list' box in its window. */
        const btn = entry?.over && item ? `<button type="button" class="iconbtn trip-prep-master" data-trip-item-master="${escapeHtml(entry.id)}" title="${escapeHtml(`Save ${nm}'s changes to your master list`)}" aria-label="${escapeHtml(`Save ${nm}'s changes to your master list`)}">${MASTER_LIST_SVG}</button>` : '';
        return `<div class="switch-option trip-prep trip-set-item${entry ? '' : ' is-off'}"><input type="checkbox" class="preference-switch" role="switch" data-trip-has="${escapeHtml(id)}"${entry ? ' checked' : ''} aria-label="${escapeHtml(`On this trip: ${nm}`)}"><button type="button" class="trip-set-name" ${entry ? `data-trip-entry="${escapeHtml(entry.id)}"` : `data-trip-master-item="${escapeHtml(item.id)}"`} aria-label="${escapeHtml(`Edit ${nm}`)}"><span>${escapeHtml(nm)}</span>${note ? `<small>${escapeHtml(note)}</small>` : ''}</button>${btn}</div>`;
      }).join('')}</div>` : ''}</div>`;
  }
  if (q && !shown.length && rows.length) html += '<p class="cal-none">Nothing on your master list matches. Add new items to make it.</p>';
  html += `<p class="field-hint">Tap an item to change it. Changes here are for this trip; tap the master list button on a changed item to keep them for every trip.</p>
    <button type="button" class="text-link" data-master-list="packing">Master packing list (${appData.packItems.length})</button>`;
  return html;
}
// Put master items on this trip, or take them off (ids; 'entry:<id>' = an item that is only on this trip).
function setOnTrip(t, ids, on) {
  const master = ids.filter(id => !id.startsWith('entry:')), only = ids.filter(id => id.startsWith('entry:')).map(id => id.slice(6));
  return packChange(on ? 'Add to packing list' : 'Remove from packing list', t.event.id, t.start, (d, ev, list) => {
    if (on) addToTripList(d, list, master);
    else list.items = list.items.filter(x => !master.includes(x.itemId) && !only.includes(x.id));
  });
}
// Before you leave: switches only (on = it shows on her to-do list for this trip), grouped by when, each group folds.
function tripBeforeTab(event, start) {
  const preps = eventPrepAll(appData, event).map(x => ({ ...x, days: Math.max(0, Number(x.prep.daysBefore) || 0) })).map(x => ({ ...x, date: addDays(start, -x.days), done: !!event.done?.[prepDoneKey(event, x.prep.id, start)] }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.prep.name.localeCompare(b.prep.name));
  const groups = [['far', 'More than a week before', x => x.days > 7], ['week', 'The week before', x => x.days >= 2 && x.days <= 7], ['near', 'The day before and the day you leave', x => x.days <= 1]];
  /* Her ask 2026-12-21 7:57 AM, like Meal Rotation's Edit groceries: a switch she flips that now differs from the master
     list (Before each trip) gets the master list button; a tap saves that on/off there too, so new trips start that way. */
  const master = new Map(prepListFor(appData, event.kind).prep.map(p => [p.id, p]));
  let html = `<p class="field-hint">On means it shows on your to-do list before this trip. You tick it off there.</p>
    ${tripScreen.masterNote ? `<p class="field-hint trip-master-note" role="status">${escapeHtml(tripScreen.masterNote)}</p>` : tripScreen.flipped.size ? '<p class="field-hint trip-master-note" data-prep-master-tip>Tap the master list button to save that on or off for every new trip too.</p>' : ''}
    <button type="button" class="add-part" data-trip-action="add-prep">${icon('plus')}<span>Add a job for this trip</span></button>`;
  if (!preps.length) html += '<p class="cal-none">No jobs yet.</p>';
  // One group open at a time (her ask 12:19 PM); it starts on the first group with a job still to do.
  if (!tripScreen.beforeSet) { tripScreen.beforeSet = true; const first = (groups.find(([, , test]) => preps.some(x => test(x) && !x.done && !x.hidden)) || groups.find(([, , test]) => preps.some(test)))?.[0]; tripScreen.beforeFolded = new Set(groups.map(g => g[0]).filter(k => k !== first)); }
  for (const [key, name, test] of groups) {
    const items = preps.filter(test); if (!items.length) continue;
    const open = !tripScreen.beforeFolded.has(key), on = items.filter(x => !x.hidden).length, label = `${open ? 'Close' : 'Open'} ${escapeHtml(name)}`;
    html += `<div class="pack-fold"><div class="pack-fold-head" aria-expanded="${open}">
      <button type="button" class="pack-fold-chevbtn" data-trip-beforefold="${key}" aria-expanded="${open}" aria-label="${label}" tabindex="-1"><span class="pack-fold-chevron">${icon('chevronRight')}</span></button>
      <button type="button" class="pack-fold-toggle" data-trip-beforefold="${key}" aria-expanded="${open}" aria-label="${label}"><span class="pack-fold-name">${escapeHtml(name)}</span><span class="pack-fold-count">${on} of ${items.length} on your list</span></button></div>
      ${open ? `<div class="trip-set-items">${items.map(x => {
        const note = [eventDateText(x.date), daysBeforeText(x.days), x.prep.minutes ? `${x.prep.minutes} min` : '', x.done ? 'done' : '', x.changed ? 'this trip' : ''].filter(Boolean).join(' · ');
        // v111 (her yes 9:22 AM): a job changed for this trip (or added just for it) gets the button too; a tap saves it to the master list.
        const m = master.get(x.prep.id), flip = !x.extra && m && tripScreen.flipped.has(x.prep.id) && !!m.off !== x.hidden, verb = x.hidden ? 'off' : 'on';
        const what = x.changed ? `Save ${x.prep.name} to your master list` : `Turn ${x.prep.name} ${verb} in your master list`;
        const btn = flip || x.changed ? `<button type="button" class="iconbtn trip-prep-master" data-trip-prep-master="${escapeHtml(x.prep.id)}" title="${escapeHtml(what)}" aria-label="${escapeHtml(what)}">${MASTER_LIST_SVG}</button>` : '';
        return `<div class="switch-option trip-prep${x.hidden ? ' is-off' : ''}"><input type="checkbox" class="preference-switch" role="switch" data-trip-prep-on="${escapeHtml(x.prep.id)}"${x.hidden ? '' : ' checked'} aria-label="On my to-do list: ${escapeHtml(x.prep.name)}"><button type="button" class="trip-set-name" data-trip-prep="${escapeHtml(x.prep.id)}"><span>${escapeHtml(x.prep.name)}</span><small>${escapeHtml(note)}</small></button>${btn}</div>`;
      }).join('')}</div>` : ''}</div>`;
  }
  return html;
}
function tripNotesTab(event, start) {
  const list = packList(event, start), type = list && appData.tripTypes.find(x => x.id === list.typeId);
  if (!type) return '<p class="cal-none">Pick a trip kind on the Trip tab to keep notes for next time.</p>';
  const notes = packNotes(type);
  return `<button type="button" class="add-part" data-trip-action="add-note">${icon('plus')}<span>${escapeHtml(`Add a note for ${type.name} trips`)}</span></button>
    <div class="trip-set-items">${notes.map(n => `<button type="button" class="trip-set-name trip-note" data-trip-note="${n.id}"><span>${escapeHtml(n.text)}</span><small>${escapeHtml([n.date ? `${eventDateText(n.date)} ${parseDate(n.date).getFullYear()}` : '', n.used === 'pack' ? 'on the packing list' : n.used ? 'made a job' : ''].filter(Boolean).join(' · '))}</small></button>`).join('')
    || '<p class="cal-none">No notes yet. After a trip, write what to change next time.</p>'}</div>`;
}

// Copy to a new trip (her pick 10:28 PM): a new trip with the same name and length; once its dates are saved, it gets
// the old trip's kind, who's going, daily amount, list (nothing packed) and this-trip jobs; then Trip settings opens.
function copyTrip(eventId, start) {
  const src = tripOf(eventId); if (!src) return;
  const from = packList(src, start);
  openEventDialog(null, todayString(), copyId => {
    if (!copyId || !tripOf(copyId) || copyId === eventId) return;
    const copy = tripOf(copyId), s = copy.date;
    packChange('Copy trip', copyId, s, (d, ev, list) => {
      // Her ask 2026-12-21 11:54 AM: copy any trip, coming or past. Her weather pick comes too; a guess follows the new dates.
      if (from?.weather) list.weather = from.weather;
      if (from) Object.assign(list, { typeId: from.typeId || null, people: from.people ? [...from.people] : null, daily: from.daily, items: from.items.map(x => { const c = { ...x, id: newId(), got: 0, gotBy: {} }; if (x.over) c.over = { ...x.over }; return c; }) });
      if (!from?.people) delete list.people;
      ev.prepOver = JSON.parse(JSON.stringify(src.prepOver || {}));
      ev.extraPrep = (src.extraPrep || []).map(p => ({ ...p, id: newId() }));
    });
    afterDialogClosed(() => openTripSettings(copyId, s, 'trip'));
  }, 'trip', { name: src.name, days: tripDays(src) });
}

function addTrip() { openEventDialog(null, todayString(), id => { if (id && tripOf(id)) afterDialogClosed(() => openTripSettings(id, tripOf(id).date, 'trip')); }, 'trip'); }
function tripDone(p) { if (p.fromTrip && history.state?.taskPlannerView === 'tripSettings') history.back(); else openTripPage(p.eventId, p.start, { replace: true }); }

function handleTripsClick(event) {
  const main = document.getElementById('view'); if (!['trips', 'trip', 'tripSettings'].includes(main.dataset.view)) return false;
  const el = s => event.target.closest(s), t = viewTrip();
  const open = el('[data-trip-open]'); if (open) { openTripPage(open.dataset.tripOpen, open.dataset.start); return true; }
  const copy = el('[data-trip-copy]'); if (copy) { copyTrip(copy.dataset.tripCopy, copy.dataset.start); return true; }
  const master = el('[data-master-list]'); if (master) { openMasterList(master.dataset.masterList); return true; }
  const bag = el('[data-trip-bag]'); if (bag) { tripScreen.bag = bag.dataset.tripBag; renderView(); return true; }
  const fold = el('[data-trip-fold]'); if (fold) { const k = fold.dataset.tripFold; tripScreen.openSec = tripScreen.openSec === k ? '' : k; renderView(); return true; }
  const sf = el('[data-trip-setfold]'); if (sf) { const k = sf.dataset.tripSetfold, was = tripScreen.setOpen.has(k); tripScreen.setOpen.clear(); if (!was) tripScreen.setOpen.add(k); renderView(); return true; }
  const bf = el('[data-trip-beforefold]'); if (bf) { const k = bf.dataset.tripBeforefold, wasOpen = !tripScreen.beforeFolded.has(k); tripScreen.beforeFolded = new Set(['far', 'week', 'near']); if (!wasOpen) tripScreen.beforeFolded.delete(k); renderView(); return true; }
  const tab = el('[data-trip-tab]'); if (tab && t) { history.replaceState({ ...history.state, params: { ...t.p, tab: tab.dataset.tripTab } }, ''); viewParams = { ...t.p, tab: tab.dataset.tripTab }; renderView(); window.scrollTo(0, 0); return true; }
  const wb = el('[data-trip-weather]');
  if (wb && t) { let r = { added: 0, removed: 0 }; const w = wb.dataset.tripWeather;
    if (packChange('Weather', t.event.id, t.start, (d, ev, list) => { r = setTripWeather(d, ev, t.start, list, w); })) { renderView(); const msg = [r.added ? `${r.added === 1 ? '1 item' : `${r.added} items`} added` : '', r.removed ? `${r.removed === 1 ? '1 item' : `${r.removed} items`} taken off` : ''].filter(Boolean).join(', '); if (msg) showUndoToast(msg); }
    return true; }
  const kp = el('[data-field=trip-kind]');
  if (kp && t) { const cur = packList(t.event, t.start)?.typeId || '';
    // Her marked-up screenshot 12:46 PM: no '+ New kind' line; a + at the top right, like Edit groups (library.js group-pick-add).
    const cd = openChoiceDialog({ title: 'Trip kind', search: appData.tripTypes.length > 8, value: cur, choices: [{ value: '', label: 'No kind' }, ...[...appData.tripTypes].sort((a, b) => a.name.localeCompare(b.name)).map(k => ({ value: k.id, label: k.name }))],
      onPick: v => {
        if (v === cur) return;
        packChange(v ? 'Trip kind' : 'No trip kind', t.event.id, t.start, (d, ev, list) => { if (!v) list.typeId = null; else setTripType(d, ev, t.start, list, v); }); } });
    const add = document.createElement('button'); add.type = 'button'; add.className = 'iconbtn group-pick-add'; add.title = 'New trip kind'; add.setAttribute('aria-label', 'New trip kind'); add.innerHTML = icon('plus');
    // A new kind is picked for this trip once saved, and the list closes.
    add.onclick = () => openTripTypeDialog(null, typeId => { if (!typeId) return; packChange('Trip kind', t.event.id, t.start, (d, ev, list) => setTripType(d, ev, t.start, list, typeId)); afterDialogClosed(() => cd.close()); });
    cd.panel.closest('.form-dialog-panel').append(add);
    return true; }
  const kind = el('[data-trip-kind]');
  if (kind && t) { const id = kind.dataset.tripKind, cur = packList(t.event, t.start)?.typeId; packChange(id === cur ? 'No trip kind' : 'Trip kind', t.event.id, t.start, (d, ev, list) => { if (id === cur) list.typeId = null; else setTripType(d, ev, t.start, list, id); }); return true; }
  const secAll = el('[data-trip-secall]');
  if (secAll && t) { const key = secAll.dataset.tripSecall, order = new Map(packSections(appData).map(x => [x.id, 1])), q = packNameKey(tripScreen.search);
    const ids = appData.packItems.filter(i => ((order.has(i.sectionId) ? i.sectionId : null) || 'other') === key && (!q || packNameKey(i.name).includes(q))).map(i => i.id);
    if (key === 'other') for (const e of packList(t.event, t.start)?.items || []) if (!appData.packItems.some(i => i.id === e.itemId) && (!q || packNameKey(e.name).includes(q))) ids.push(`entry:${e.id}`);
    const list = packList(t.event, t.start), isOn = id => id.startsWith('entry:') ? !!list?.items.some(x => x.id === id.slice(6)) : !!list?.items.some(x => x.itemId === id);
    const st = ids.map(isOn), n = st.filter(Boolean).length, pos = st.length && n === st.length ? 'on' : n === 0 ? 'off' : 'mixed';
    const store = tripScreen.tri[key] || (tripScreen.tri[key] = { v: null, ids: '', after: '' });
    if (store.v && (store.after !== JSON.stringify(st) || store.ids !== JSON.stringify(ids))) store.v = null;
    let next;
    if (pos === 'mixed') { store.v = st.slice(); next = st.map(() => true); }
    else if (pos === 'on') { if (!store.v) store.v = st.slice(); next = st.map(() => false); }
    else { next = store.v && store.v.some(Boolean) && store.v.some(v => !v) ? store.v.slice() : st.map(() => true); store.v = null; }
    const add = ids.filter((id, i) => next[i] && !st[i] && !id.startsWith('entry:')), off = ids.filter((id, i) => !next[i] && st[i]);
    const master = off.filter(id => !id.startsWith('entry:')), only = off.filter(id => id.startsWith('entry:')).map(id => id.slice(6));
    if (packChange(off.length && !add.length ? 'Remove from packing list' : 'Add to packing list', t.event.id, t.start, (d, ev, l) => { addToTripList(d, l, add); l.items = l.items.filter(x => !master.includes(x.itemId) && !only.includes(x.id)); })) {
      store.ids = JSON.stringify(ids); store.after = JSON.stringify(ids.map((id, i) => next[i] && (st[i] || !id.startsWith('entry:')))); renderView(); }
    return true; }
  const sn = el('[data-trip-secname]'); if (sn) { const sec = packSections(appData).find(x => x.id === sn.dataset.tripSecname); if (sec) openPackSectionDialog(sec, renderView); return true; }
  const entry = el('[data-trip-entry]');
  if (entry && t) { const en = packList(t.event, t.start)?.items.find(x => x.id === entry.dataset.tripEntry), it = en && appData.packItems.find(i => i.id === en.itemId);
    if (it) openPackItemDialog(it, null, renderView, { eventId: t.event.id, start: t.start, entryId: en.id, over: en.over || null }); else if (en) openPackCountDialog(t.event.id, t.start, en.id, renderView); return true; }
  const mi = el('[data-trip-master-item]');
  if (mi && t) { const it = appData.packItems.find(i => i.id === mi.dataset.tripMasterItem); if (it) openPackItemDialog(it, null, renderView, null, null, { eventId: t.event.id, start: t.start }); return true; }
  const im = el('[data-trip-item-master]');
  if (im && t) { const en = packList(t.event, t.start)?.items.find(x => x.id === im.dataset.tripItemMaster), name = en && entryItem(appData, en)?.name;
    if (en?.over && commitChange('Save to master packing list', d => {
      const it = d.packItems.find(i => i.id === en.itemId), ev = d.events.find(e => e.id === t.event.id), e2 = packList(ev, t.start)?.items.find(x => x.id === en.id); if (!it || !e2?.over) return;
      Object.assign(it, e2.over); delete it.amount; touch(it); delete e2.over; e2.name = it.name; touch(ev);
    })) { tripScreen.packNote = `${name}'s changes are saved to your master list.`; renderView(); }
    return true; }
  const rm = el('[data-trip-remove]');
  if (rm && t) { const id = rm.dataset.tripRemove, en = packList(t.event, t.start)?.items.find(x => x.id === id), name = en ? (entryItem(appData, en)?.name || en.name) : '';
    if (packChange('Remove from packing list', t.event.id, t.start, (d, ev, list) => { list.items = list.items.filter(x => x.id !== id); })) showUndoToast(`${name} taken off this trip`); return true; }
  const pm = el('[data-trip-prep-master]');
  if (pm && t) { const id = pm.dataset.tripPrepMaster, x = eventPrepAll(appData, t.event).find(y => y.prep.id === id); if (!x) return true; const on = !x.hidden;
    const mp = prepListFor(appData, t.event.kind).prep.find(p => p.id === id), flip = !x.extra && mp && tripScreen.flipped.has(id) && !!mp.off !== x.hidden;
    const fields = { name: x.prep.name, daysBefore: x.prep.daysBefore, minutes: x.prep.minutes ?? null };
    if (commitChange(x.changed ? 'Prep task saved to the master list' : on ? 'Prep task on in the master list' : 'Prep task off in the master list', d => {
      const ev = d.events.find(e => e.id === t.event.id); if (!ev) return;
      if (x.extra) {
        // A job added just for this trip joins Before each trip (starting off if it's off here); it stays on this trip as a master job.
        const nid = newId(); editPrepMaster(d, ev.kind, l => l.push(x.hidden ? { id: nid, ...fields, off: true } : { id: nid, ...fields }));
        ev.extraPrep = (ev.extraPrep || []).filter(p => p.id !== id);
        const k = prepDoneKey(ev, id, t.start), k2 = prepDoneKey(ev, nid, t.start); if (ev.done?.[k]) { ev.done = { ...ev.done, [k2]: ev.done[k] }; delete ev.done[k]; }
      } else {
        editPrepMaster(d, ev.kind, l => { const i = l.findIndex(p => p.id === id); if (i < 0) return; const p = { ...l[i], ...(x.changed ? fields : {}) }; if (flip) { if (on) delete p.off; else p.off = true; } l[i] = p; });
        if (ev.prepOver?.[id]) { const o = { ...ev.prepOver }, cur = flip ? {} : ('hidden' in o[id] ? { hidden: o[id].hidden } : {}); if (Object.keys(cur).length) o[id] = cur; else delete o[id]; ev.prepOver = o; }
      }
      touch(ev);
    })) { tripScreen.flipped.delete(id); tripScreen.masterNote = x.changed ? `${x.prep.name} is now saved to your master list.` : `${x.prep.name} is now turned ${on ? 'on' : 'off'} in your master list.`; renderView(); }
    return true; }
  const prep = el('[data-trip-prep]'); if (prep && t) { openTripPrepDialog(t.event.id, prep.dataset.tripPrep, renderView); return true; }
  const note = el('[data-trip-note]'); if (note && t) { openPackNoteDialog(packList(t.event, t.start)?.typeId, note.dataset.tripNote, t.event.id, t.start, renderView); return true; }
  const btn = el('[data-trip-action]'); if (!btn) return false;
  switch (btn.dataset.tripAction) {
    case 'back': history.length > 1 && history.state?.taskPlannerView !== 'today' ? history.back() : showView('today'); break;
    case 'add': addTrip(); break;
    case 'past': pastTripsOpen = !pastTripsOpen; renderView(); break;
    case 'settings': if (t) openTripSettings(t.event.id, t.start, 'trip', { fromTrip: true }); break;
    case 'setup-packing': if (t) openTripSettings(t.event.id, t.start, 'packing', { fromTrip: true }); break;
    case 'note': if (t) { const typeId = packList(t.event, t.start)?.typeId; if (typeId) openPackNoteDialog(typeId, null, t.event.id, t.start, renderView); else openTripSettings(t.event.id, t.start, 'trip', { fromTrip: true }); } break;
    case 'done': if (t) tripDone(t.p); break;
    case 'edit-trip': if (t) openEventDialog(t.event, null, renderView); break;
    case 'who': if (t) openWhoGoingDialog(t.event.id, t.start, renderView); break;
    case 'people': openPeopleDialog(renderView); break;
    case 'daily': if (t) openPackDailyDialog(t.event.id, t.start, renderView); break;
    case 'edit-kind': if (t) { const k = appData.tripTypes.find(x => x.id === packList(t.event, t.start)?.typeId); if (k) openTripTypeDialog(k, renderView); } break;
    case 'new-kind': if (t) openTripTypeDialog(null, typeId => { if (typeId) packChange('Trip kind', t.event.id, t.start, (d, ev, list) => setTripType(d, ev, t.start, list, typeId)); }); break;
    case 'add-items': if (t) openPackAddDialog(t.event.id, t.start, '', renderView); break;
    case 'update-kind': if (t) { let name = ''; packChange('Update trip kind', t.event.id, t.start, (d, ev, list) => { const k = d.tripTypes.find(x => x.id === list.typeId); if (!k) return; name = k.name; const w = tripWeather(ev, t.start), keep = k.itemIds.filter(id => !weatherFits(d.packItems.find(i => i.id === id), w)); touch(Object.assign(k, { itemIds: [...new Set([...list.items.map(x => x.itemId).filter(id => d.packItems.some(i => i.id === id)), ...keep])] })); }); if (name) showUndoToast(`${name} list updated`); } break;
    case 'add-prep': if (t) { const n0 = (t.event.extraPrep || []).length; openTripPrepDialog(t.event.id, null, () => {
      // The new job's group opens, so she sees what she added.
      const ev = tripOf(t.event.id), job = (ev?.extraPrep || []).length > n0 ? ev.extraPrep.at(-1) : null;
      if (job) { const d = Math.max(0, Number(job.daysBefore) || 0), g = d > 7 ? 'far' : d >= 2 ? 'week' : 'near'; tripScreen.beforeFolded = new Set(['far', 'week', 'near'].filter(k => k !== g)); }
      renderView(); }); } break;
    case 'add-note': if (t) openPackNoteDialog(packList(t.event, t.start)?.typeId, null, t.event.id, t.start, renderView); break;
    case 'clear-search': tripScreen.search = ''; renderView(); document.querySelector('[data-trip-search]')?.focus(); break;
    default: return false;
  }
  return true;
}
function handleTripsChange(event) {
  const tick = event.target.closest('[data-trip-tick]'); if (tick) { tickTripRow(tick.dataset.tripTick); return true; }
  const has = event.target.closest('[data-trip-has]'); if (has) { const t = viewTrip(); tripScreen.packNote = ''; if (t) setOnTrip(t, [has.dataset.tripHas], has.checked); return true; }
  const on = event.target.closest('[data-trip-prep-on]'); if (on) { const t = viewTrip(); if (t) { tripScreen.flipped.add(on.dataset.tripPrepOn); tripScreen.masterNote = ''; setTripPrepOn(t.event.id, on.dataset.tripPrepOn, on.checked); } return true; }
  return false;
}
function handleTripsInput(event) {
  const box = event.target.closest('[data-trip-search]'); if (!box) return false;
  tripScreen.search = box.value; const pos = box.selectionStart; renderView();
  const again = document.querySelector('[data-trip-search]'); if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (_) {} }
  return true;
}
