/* Packing pages (O19, redesigned 2026-12-21 2:44-3:31 PM, her design in thread 'Plan shared calendar and trips home':
   work like Meal Rotation's shopping). Since S108 (her ask 2026-12-27 12:38 PM) packing is a fifth button in the bottom
   bar, Pack, while a trip is near (packTabTrip below; Settings > Display > Packing says how near), and the suitcase at the top
   shows or hides it. Pack / Trip prep / Notes are tabs at the top of the page; the trip's name opens the list of trips. Pack = ticking (like the Shopping
   list); Master list (tab 'organize', a tall pop-up over Pack, opened by the link on Pack's packed line, S109) = what's on this trip (like Edit groceries: a switch means on this trip, the master list button keeps
   a change for the trip's kind); Prep = the trip's jobs (switches, ticked on Today); Notes = the kind's notes.
   Trip details (dates, kind, weather, who's going, Start from another trip) live in the trip's window in Plan ahead
   (tripFiltersHtml below, inside openEventDialog in js/calendar.js). One view 'trip' (js/app.js) with viewParams
   { eventId, start, tab }; the tabs share one history step and the pop-up is a step of its own, so Back closes it first. The data and windows are the packing ones (js/packing.js). */
const TRIP_TABS = [['pack', 'Pack'], ['prep', 'Trip prep'], ['notes', 'Notes']];
const TRIP_POPS = { organize: 'pack', jobs: 'prep' };   // the Master list pop-ups, and the tab each opens over
// Screen state only (not saved): which sections are folded, the bag shown, the Packing tab's search.
const tripScreen = { folded: new Set(), setOpen: new Set(), beforeFolded: new Set(), bag: 'all', search: '', packSearch: '', key: '', flipped: new Set(), masterNote: '', packNote: '', tri: {}, openSec: null, beforeSet: false, orgMenu: '', orgSelect: false, pickSecs: null, picked: new Set(), unitsOpen: new Set() };

/* S85 (her ask 2026-12-27): the one section open on Pack or Organize, so an item added from there starts in it. A section
   id, null for Other, undefined when none is open (or a search shows several). */
function tripOpenSection() {
  const open = [...document.querySelectorAll(tripPop() ? '#tripPop .org-card.open[data-org-card]' : '#view[data-view=trip] .pack-fold-toggle[data-trip-fold][aria-expanded=true]')];
  const key = open.length === 1 ? open[0].dataset.orgCard || open[0].dataset.tripFold : '';
  return key === 'other' ? null : packSections(appData).some(s => s.id === key) ? key : undefined;
}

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

/* The Pack button in the bottom bar (S108, her ask and answers 2026-12-27 12:38 and 12:59 PM). It shows from the time picked
   in Settings until PACK_TAB_AFTER days after a trip, so there is time to write notes. The suitcase at the top shows and hides
   it (S110, her ask 2:18 PM): tapped without the button it brings it in early and opens Pack; tapped with it (a slash through
   the icon) it puts it away for the trips it shows for now, until the suitcase is tapped again. PACK_TAB_KEY keeps both:
   { brought, hidden: [] }, each { eventId, start } (screen state: no Undo step, not in a backup). */
const PACK_TAB_KEY = 'ui:packTabTrip', PACK_TAB_AFTER = 3;
const PACK_TAB_LEADS = [['added', 'As soon as I add a trip'], ['2m', '2 months before a trip'], ['1m', '1 month before'], ['2w', '2 weeks before'], ['1w', '1 week before']];
function packTabFrom(start, lead) {
  return lead === 'added' ? '' : lead.endsWith('w') ? addDays(start, -7 * parseInt(lead, 10)) : addMonthsClamped(start, -parseInt(lead, 10));
}
function packTabState() { const v = appStorage.read(PACK_TAB_KEY, null); return { brought: v?.brought || null, hidden: Array.isArray(v?.hidden) ? v.hidden : [] }; }
// Every trip that puts the Pack button there: under way or coming up (soonest first), then just over.
function packTabTrips(data, today = todayString(), lead = displaySetting('packTabLead'), state = packTabState()) {
  return [...packHubTrips(data, today).filter(x => packTabFrom(x.start, lead) <= today || packTabIs(x, state.brought)),
    ...pastTrips(data, today).filter(x => addDays(tripEndOf(x.event, x.start), PACK_TAB_AFTER) >= today)].filter(x => !state.hidden.some(h => packTabIs(x, h)));
}
// The trip the Pack button opens, or null while there is no button.
function packTabTrip(data, today = todayString()) { return packTabTrips(data, today)[0] || null; }
// A one-time trip stays the same one when its dates change; a trip that repeats is a new one each time.
function packTabIs(x, kept) { return !!kept && x.event.id === kept.eventId && (repeatOf(x.event) === 'none' || x.start === kept.start); }
// The suitcase in the top bar.
function packSuitcase() {
  if (packTabTrip(appData)) return { icon: 'suitcaseOff', label: 'Hide the Pack tab' };
  return { icon: 'suitcase', label: packHubTrips(appData).length || packTabTrips(appData, todayString(), undefined, { brought: null, hidden: [] }).length ? 'Show the Pack tab' : 'Packing' };
}
function tapSuitcase() {
  const shown = packTabTrips(appData), state = packTabState();
  if (!shown.length) {
    appStorage.write(PACK_TAB_KEY, { ...state, hidden: [] });
    const t = currentView === 'trip' && viewTrip();   // already on a trip that isn't over: it stays open, the button comes in
    if (t && tripEndOf(t.event, t.start) >= todayString()) openTripPage(t.event.id, t.start, { replace: true, tab: tripTab() }); else openPacking();
    renderNav(); return;
  }
  const gone = shown.map(x => ({ eventId: x.event.id, start: x.start }));
  appStorage.write(PACK_TAB_KEY, { brought: null, hidden: [...state.hidden.filter(h => tripOf(h.eventId) && !gone.some(g => g.eventId === h.eventId && g.start === h.start)), ...gone] });
  renderNav(); if (currentView === 'trip') leaveTripPages();
}
// Back to the page before packing (history.state.from, set by showView), or Today.
function leaveTripPages() {
  const extra = history.state?.settings ? 1 : 0;
  if (history.state?.from) history.go(-1 - extra); else { if (extra) setSettingsShown(false); showView('today', { replace: true }); }
}

// Opening the pages is a history step (Back returns), with the trip in the history state. A trip that isn't over brings the Pack button in, unless it was put away.
function openTripPage(eventId, start = null, { replace = false, tab = 'pack' } = {}) {
  const e = eventId && tripOf(eventId);
  if (e) start = start || tripStartFor(e, todayString());
  const state = packTabState();
  if (e && tripEndOf(e, start) >= todayString() && !packTabTrip(appData) && !state.hidden.some(h => packTabIs({ event: e, start }, h))) appStorage.write(PACK_TAB_KEY, { ...state, brought: { eventId, start } });
  showView('trip', { params: e ? { eventId, start, tab } : { tab }, replace: replace || currentView === 'trip' });   // one step for all the packing pages
}
// The Pack button, the suitcase and the home screen shortcut: the trip picked last from the trip's name while the app is open, else the button's trip, else the next one (none: add a trip, or open a past one).
let pickedTrip = null;
function openPacking() {
  seedPackStartersIfEmpty();
  const trips = packHubTrips(appData), to = trips.find(x => pickedTrip === packKey(x.event, x.start)) || packTabTrip(appData) || trips[0];
  openTripPage(to?.event.id || null, to?.start || null);
}
function tripTab() { const t = viewParams?.tab; return TRIP_POPS[t] || TRIP_TABS.some(x => x[0] === t) ? t : 'pack'; }
// The top of every packing page: the trip's name (a tap opens the list of trips), the dates of a trip that is over, then the tabs, like Tasks'.
function tripHead({ event, start }, tools = '') {
  const tab = TRIP_POPS[tripTab()] || tripTab(), past = tripEndOf(event, start) < todayString();
  return `<div class="page-title-row trip-title-row"><h2 class="view-page-title" tabindex="-1"><button type="button" class="trip-pick" data-trip-action="trips" aria-haspopup="dialog" aria-label="${escapeHtml(`${event.name}. Other trips`)}"><span>${escapeHtml(event.name)}</span>${icon('chevronDown')}</button></h2>${tools}</div>${past ? `<p class="trip-dates">${escapeHtml(`Past trip · ${tripDatesShort(event, start)}`)}</p>` : ''}
    <div class="library-tabs trip-tabs" role="tablist">${TRIP_TABS.map(([k, label]) => `<button type="button" class="library-tab" role="tab" data-trip-nav="${k}" aria-selected="${k === tab}">${label}</button>`).join('')}</div>`;
}
// Trips to open: the ones coming up, then the ones over (their lists and notes stay).
function tripListHtml(now = '') {
  const row = (x, sub) => { const k = packKey(x.event, x.start); return `<button type="button" class="trip-list-row" data-trip-open="${escapeHtml(`${x.event.id}|${x.start}`)}"${k === now ? ' aria-current="true"' : ''}><span class="trip-list-dot" aria-hidden="true"></span><span><strong>${escapeHtml(x.event.name)}</strong><small>${escapeHtml(sub)}</small></span></button>`; };
  const part = (title, list, sub) => list.length ? `<div class="field">${sectionHead(title)}<div class="trip-list">${list.map(x => row(x, sub(x))).join('')}</div></div>` : '';
  return part('Coming up', packHubTrips(appData), x => `${tripDatesShort(x.event, x.start)} · ${packedText(appData, x.event, x.start)}`)
    + part('Past trips', pastTrips(appData), x => [tripDatesShort(x.event, x.start), tripKindName(appData, x.event, x.start)].filter(Boolean).join(' · '));
}
function openTripFrom(key) {
  const [eventId, start] = key.split('|'), e = tripOf(eventId); if (!e) return;
  pickedTrip = packKey(e, start); openTripPage(eventId, start, { replace: true, tab: TRIP_POPS[tripTab()] || tripTab() });
}
function openTripList() {
  const t = viewTrip();
  const dlg = openFormDialog({
    title: 'Trips', sheet: true, noSave: true, refresh: () => draw(),
    build: body => {
      body.addEventListener('click', e => {
        const b = e.target.closest('[data-trip-open]'); if (b) { const key = b.dataset.tripOpen; leaveDialogsThen(() => openTripFrom(key)); return; }
        if (e.target.closest('[data-trip-add]')) leaveDialogsThen(addTripHere);
      });
    }
  });
  const draw = () => { dlg.panel.innerHTML = `${tripListHtml(t && packKey(t.event, t.start))}<button type="button" class="add-part" data-trip-add>${icon('plus')}<span>Add a trip</span></button>`; };
  draw(); return dlg;
}
// A new trip added from here opens on its Pack page.
function addTripHere() {
  const had = new Set(appData.events.map(e => e.id));
  openEventDialog(null, todayString(), () => {
    const made = appData.events.find(e => e.kind === 'trip' && !had.has(e.id)); if (!made) return;
    had.add(made.id); afterDialogClosed(() => { if (tripOf(made.id)) openTripFrom(`${made.id}|${tripStartFor(made, todayString())}`); });
  }, 'trip');
}
function renderTripPage(main) {
  const t = viewTrip();
  if (!t) {
    closeTripPop();
    main.innerHTML = tripTitle('Packing') + `<p class="empty-note">${viewParams?.eventId ? 'This trip is gone.' : 'No trips coming up.'}</p><button type="button" class="add-part" data-trip-action="add-trip">${icon('plus')}<span>Add a trip</span></button>${tripListHtml()}`; return;
  }
  tripScreenFor(t.event, t.start);
  const tab = tripTab();
  if ((TRIP_POPS[tab] || tab) === 'prep') renderTripPrep(main, t); else if (tab === 'notes') renderTripNotes(main, t); else renderTrip(main);
  tripScreen.orgSelect = !!TRIP_POPS[tab] && !!viewParams?.picking; if (!tripScreen.orgSelect) { tripScreen.pickSecs = null; tripScreen.picked.clear(); }
  if (TRIP_POPS[tab]) { const pop = openTripPop(); if (tab === 'jobs') renderTripJobs(pop, t); else renderTripOrganize(pop, t); pop.style.setProperty('--pop-head', `${pop.querySelector('.trip-title-row').offsetHeight}px`); } else closeTripPop();
  // The trip's length decides the daily items: asked once for this length.
  const k = `${packKey(t.event, t.start)}:${tripDays(t.event)}`;
  if ((tab === 'pack' || tab === 'organize') && tripEndOf(t.event, t.start) >= todayString() && dailyAsked !== k && packAskDaily(appData, t.event, t.start)) { dailyAsked = k; setTimeout(() => openPackDailyDialog(t.event.id, t.start, renderView), 0); }
}
/* Master list opens over Pack as a tall pop-up (S109, her idea 2026-12-27 12:38 PM), so she keeps her place there. It looks like
   the app's windows (.form-dialog), but it is a page state (tab 'organize'), so Undo and every change redraw it; the edit
   windows open on top of it. Its X, a tap beside it and the phone's Back close it. The + and the trip type bar move up over it. */
function tripPop() { return document.getElementById('tripPop'); }
function openTripPop() {
  let pop = tripPop();
  if (!pop) {
    pop = document.createElement('div'); pop.id = 'tripPop'; pop.className = 'trip-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-modal', 'true'); pop.setAttribute('aria-label', 'Master list');
    pop.innerHTML = `<div class="form-dialog-panel"><div class="trip-pop-body" data-view="trip"></div><div class="form-dialog-actions"><button type="button" class="iconbtn" data-dialog-act="cancel" title="Close" aria-label="Close Master list">${icon('close')}</button></div></div>`;
    pop.addEventListener('click', e => { if (e.target === pop || e.target.closest('[data-dialog-act=cancel]')) openTripTab(TRIP_POPS[tripTab()] || 'pack'); else handleTripsClick(e); });
    pop.addEventListener('input', handleTripsInput); pop.addEventListener('change', handleTripsChange);
    document.querySelector('.undo-toast')?.remove(); document.body.append(pop); document.body.classList.add('trip-pop-open');
  }
  return pop.querySelector('.trip-pop-body');
}
function closeTripPop() { const pop = tripPop(); if (!pop) return; pop.remove(); document.body.classList.remove('trip-pop-open', 'trip-selecting'); syncTypeBar(null); }
// The trip (and its occurrence) the open page shows, or null when it has gone (deleted, or Undo took it back).
function viewTrip() { const p = viewParams || {}, e = p.eventId && tripOf(p.eventId); return e ? { event: e, start: p.start || tripStartFor(e, todayString()), p } : null; }
function tripScreenFor(event, start) { const k = packKey(event, start); if (tripScreen.key !== k) Object.assign(tripScreen, { folded: new Set(), setOpen: new Set(), beforeFolded: new Set(), bag: 'all', search: '', packSearch: '', key: k, flipped: new Set(), masterNote: '', packNote: '', tri: {}, openSec: null, beforeSet: false, orgMenu: '', orgSelect: !!viewParams?.picking, pickSecs: null, picked: new Set(), unitsOpen: new Set() }); }
const tripTitle = (text, tools = '', sub = '', extra = '') => `<div class="page-title-row trip-title-row"><h2 class="view-page-title" tabindex="-1">${escapeHtml(text)}</h2>${tools}</div>${sub ? `<p class="trip-dates">${escapeHtml(sub)}${extra}</p>` : ''}`;

/* Pack (doing): the trip's name, whose bag, then the list in folding sections. Her marked-up screenshot 2026-12-21
   3:15 PM: no dates line and no Switch to box (other trips open from their suitcase in Plan ahead). A tap anywhere on a
   row packs it (or one more of a counted item; a full row empties); Undo puts it back. After the trip: Add a note. */
function renderTrip(main) {
  const t = viewTrip(); if (!t) { main.innerHTML = tripTitle('Trip') + '<p class="empty-note">This trip is gone.</p>'; return; }
  const { event, start } = t, today = todayString(), end = tripEndOf(event, start); tripScreenFor(event, start);
  const list = packList(event, start), going = packGoing(appData, list), people = peopleList(appData);
  if (tripScreen.bag !== 'all' && tripScreen.bag !== 'shared' && !going.includes(tripScreen.bag)) tripScreen.bag = 'all';
  const rows = packRows(appData, event, start, tripScreen.bag), sections = packSections(appData);
  // Her note 2026-12-22 3:24 PM: the bag buttons (Everyone, each person, Shared) sit behind a filter icon by the name.
  const bags = people.length && list?.items.length && going.length > 1, bagOn = tripScreen.bag !== 'all';
  let html = tripHead(t, (list?.items.length ? `<button type="button" class="iconbtn" data-trip-action="print" title="Print" aria-label="Print">${icon('print')}</button>` : '') + (bags ? filterButton(bagOn, 'data-trip-action="bag-filter"', 'Whose bag', 'Show every bag') : ''));
  if (bags && bagOn) html += `<p class="field-hint org-filter-line">${filterLineHtml(`Showing ${tripScreen.bag === 'shared' ? 'shared things' : `${personName(appData, tripScreen.bag)}’s bag`}.`, 'data-trip-action="bag-edit"', 'data-trip-bag="all"')}</p>`;
  // A search bar at the top, like Organize's and Meal Groups' (her ask 2026-12-23 8:49 AM).
  if (rows.length) html += '<p class="field-hint" data-longpress-tip>Hold an item’s name to edit it. Hold its box to pack all of it at once.</p>';   // above the search box (her note 2026-12-23 9:44 AM)
  if (list?.items.length) html += searchLine('trip-pack-search', tripScreen.packSearch, 'Search items');
  if (today > end) html += `<button type="button" class="welcome-primary trip-note-btn" data-trip-action="note">Add a note for next time</button><p class="field-hint trip-note-hint">${escapeHtml(tripKindName(appData, event, start) ? `Like “we needed more covers”. Your next ${tripKindName(appData, event, start)} trip shows it while you set up.` : 'Like “we needed more covers”. Pick a trip type in the trip’s window in Plan ahead to keep notes for next time.')}</p>`;
  if (!list?.items.length) {
    html += `<p class="empty-note">Nothing to pack yet.</p><button type="button" class="welcome-primary" data-trip-nav="organize">Choose items from your master list</button>`;
    main.innerHTML = html; return;
  }
  // The Master list link sits at the right of this line, whatever it says (her yes 2026-12-27 12:09 PM).
  let summary = 'Nothing in this bag.';
  if (rows.length) {
    const packed = rows.reduce((n, r) => n + Math.min(r.got, r.need), 0), all = rows.reduce((n, r) => n + r.need, 0);
    const who = tripScreen.bag === 'all' ? '' : tripScreen.bag === 'shared' ? 'Shared things: ' : `${personName(appData, tripScreen.bag)}’s bag: `;
    summary = packed >= all ? (who ? `${who}all packed` : 'All packed') : `${who}${packed} of ${all} packed`;
  }
  html += `<div class="trip-summary-row"><p class="trip-summary">${escapeHtml(summary)}</p><button type="button" class="text-link" data-trip-nav="organize">Master list</button></div>`;
  // Her ask 2026-12-21 12:19 PM: press and hold packs all of an item at once (Boots · 3 of 3); a closable tip says so.
  const pq = packNameKey(tripScreen.packSearch), all = [];
  for (const r of rows) { const g = all.at(-1); if (g && g.id === r.sectionId) g.items.push(r); else all.push({ id: r.sectionId, name: r.sectionId ? packSectionName(appData, r.sectionId) : 'Other', items: [r] }); }
  const groups = searchSections(all, pq, r => packNameKey(r.name).includes(pq)).map(g => ({ ...g, rows: g.items }));
  if (pq && rows.length && !groups.length) html += '<p class="cal-none">No items match.</p>';
  /* Her ask 2026-12-21 12:19 PM: opening one section closes the others (like Meal Groups). It starts on the first
     section with something left to pack. tripScreen.openSec: a section key, '' = all closed, null = not chosen yet. */
  if (tripScreen.openSec == null) tripScreen.openSec = (groups.find(g => g.rows.some(r => r.got < r.need)) || groups[0])?.id || (groups.length ? 'other' : '');
  for (const g of groups) {
    const key = g.id || 'other', open = pq ? searchFoldOpen(key, pq) : tripScreen.openSec === key, name = g.name;
    const left = g.rows.filter(r => r.got < r.need).length, label = `${open ? 'Close' : 'Open'} ${escapeHtml(name)}`;
    html += `<div class="pack-fold trip-section"><div class="pack-fold-head" aria-expanded="${open}">
      <button type="button" class="pack-fold-chevbtn" data-trip-fold="${key}" aria-expanded="${open}" aria-label="${label}" tabindex="-1"><span class="pack-fold-chevron">${icon('chevronRight')}</span></button>
      <button type="button" class="pack-fold-toggle" data-trip-fold="${key}" aria-expanded="${open}" aria-label="${label}"><span class="pack-fold-name">${escapeHtml(name)}</span><span class="pack-fold-count">${left ? `${left} of ${g.rows.length} to pack` : 'All packed'}</span></button></div>`;
    /* Her marked-up screenshot 2026-12-21 7:44 PM: the person's name isn't crossed off, the count sits by the name
       ('Boots (0 of 3)'), and an item packed for several people gets a chevron on the right that opens one row per
       person to tick on its own. */
    const rowHtml = (r, name, key2, sub = false) => {
      const full = r.got >= r.need;
      return `<label class="restock-item pack-item trip-row${full ? ' done' : ''}${sub ? ' trip-unit-row' : ''}"><input type="checkbox" class="done-check" data-trip-tick="${escapeHtml(key2)}"${full ? ' checked' : ''} aria-label="${escapeHtml(`${full ? 'Unpack' : 'Pack'} ${name}`)}"><span class="restock-name">${escapeHtml(name)}${r.who && !sub ? ` <span class="trip-row-who">${escapeHtml(r.who)}</span>` : ''}${r.counted && r.need > 1 ? ` <span class="trip-row-count">(${r.got} of ${r.need})</span>` : ''}</span></label>`;
    };
    // Her asks 2026-12-22 10:14 / 11:38 PM: a reset icon at the end of a counted row that is part packed (a full row's tick box already empties it).
    const resetBtn = (r, name, key2) => r.counted && r.need > 1 && r.got > 0 && r.got < r.need ? `<button type="button" class="trip-units-btn trip-reset-btn" data-trip-reset="${escapeHtml(key2)}" aria-label="${escapeHtml(`Reset ${name} to 0`)}">${icon('reset')}</button>` : '';
    const lineHtml = (r, name, key2, sub = false) => { const rb = resetBtn(r, name, key2); return rb ? `<div class="trip-row-line">${rowHtml(r, name, key2, sub)}${rb}</div>` : rowHtml(r, name, key2, sub); };
    if (open) html += `<div class="pack-list trip-rows">${g.rows.map(r => {
      const key2 = `${r.entry.id}|${r.pid || ''}|${r.group ? 'g' : ''}`;
      if (!r.group) return lineHtml(r, r.name, key2);
      const uo = tripScreen.unitsOpen.has(r.entry.id), lbl = `${uo ? 'Hide' : 'Show'} each person for ${r.name}`;
      const units = uo ? `<div class="trip-units">${r.units.map(pid => { const got = Math.min(unitGot(r.entry, pid), r.per);
        return lineHtml({ got, need: r.per, counted: r.per > 1 }, personName(appData, pid) || 'Someone', `${r.entry.id}|${pid}|`, true); }).join('')}</div>` : '';
      return `<div class="trip-row-line">${rowHtml(r, r.name, key2)}${resetBtn(r, r.name, key2)}<button type="button" class="trip-units-btn${uo ? ' open' : ''}" data-trip-units="${escapeHtml(r.entry.id)}" aria-expanded="${uo}" aria-label="${escapeHtml(lbl)}">${icon('chevronDown')}</button></div>${units}`;
    }).join('')}</div>`;
    html += '</div>';
  }
  void sections; main.innerHTML = html; main._tips = null;
  dismissibleTip(main, main.querySelector('[data-longpress-tip]'), 'trip-longpress-3');   // a new id: shown again, now that a hold on the name edits (S105)
  main.querySelector('.tip-restore')?.remove(); // a page has no corner for the (i) button (it covered the version number)
}
// Press and hold (holdMs()) on a trip row's box, then let go: pack all of it (all bags on an Everyone row); a full one empties. The tap that
// ends the hold is swallowed, so it doesn't count one more. On letting go since S95: a scroll that starts with a rest packs nothing.
let tripHold = null, tripHoldUntil = 0;
document.addEventListener('pointerdown', e => {
  const row = e.target.closest('#view .trip-row'); if (!row || e.target.closest('.restock-name')) return;   // a hold on the name edits (js/hold.js, S105)
  const key = row.querySelector('[data-trip-tick]')?.dataset.tripTick; if (!key) return;
  endTripHold();
  const mine = tripHold = { row, key, x: e.clientX, y: e.clientY, held: false, timer: setTimeout(() => { mine.held = true; row.classList.add('hold-held'); navigator.vibrate?.(30); }, holdMs()) };
});
function endTripHold() { const h = tripHold; if (!h) return null; tripHold = null; clearTimeout(h.timer); h.row.classList.remove('hold-held'); return h; }
document.addEventListener('pointerup', () => { const h = endTripHold(); if (h?.held) { tripHoldUntil = Date.now() + 700; setTimeout(() => packTripRowAll(h.key), 0); } });
document.addEventListener('pointercancel', endTripHold);
document.addEventListener('pointermove', e => { if (tripHold && Math.hypot(e.clientX - tripHold.x, e.clientY - tripHold.y) > 16) endTripHold(); });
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
function resetTripRow(key) {
  const t = viewTrip(); if (!t) return;
  const [entryId, pid, g] = key.split('|');
  if (!tickPack(t.event.id, t.start, entryId, 'none', pid || null, g === 'g')) return;
  const after = packRows(appData, tripOf(t.event.id), t.start, g ? 'all' : pid || 'shared').find(r => r.entry.id === entryId);
  const nm = after && pid && !g && tripScreen.bag !== pid ? `${after.name} for ${personName(appData, pid)}` : after?.name;
  if (after) showUndoToast(`${nm} · ${after.got} of ${after.need}`);
}
function tickTripRow(key) {
  const t = viewTrip(); if (!t) return;
  const [entryId, pid, g] = key.split('|');
  const before = packRows(appData, t.event, t.start, g ? 'all' : pid || 'shared').find(r => r.entry.id === entryId); if (!before) return;
  if (!tickPack(t.event.id, t.start, entryId, 'tap', pid || null, g === 'g')) return;
  const after = packRows(appData, tripOf(t.event.id), t.start, g ? 'all' : pid || 'shared').find(r => r.entry.id === entryId);
  const nm = after && pid && !g && tripScreen.bag !== pid ? `${after.name} for ${personName(appData, pid)}` : after?.name;   // a person's row under the chevron
  if (after) showUndoToast(after.counted ? `${nm} · ${after.got} of ${after.need}` : after.got >= after.need ? `${nm} packed` : `${nm} unpacked`);
}

let dailyAsked = '';
const tripSetRow = (action, label, value) => `<button type="button" class="trip-set-row" data-trip-action="${action}"><span>${escapeHtml(label)}</span><span class="trip-set-value">${escapeHtml(value)}</span></button>`;

/* Create packing list, in the trip's window in Plan ahead (her design 2026-12-21 2:58-3:31 PM): a heading, a line on
   what it does, then four choices that look alike (the app's dropdown): Start from another trip first, so no one fills
   in the rest before seeing it, then Trip kind, Weather and Who's going. Saved with the trip (applyTripFilters). */
function tripPackDraft(event, start) { const l = event && start ? packList(event, start) : null; return { eventId: event?.id || null, start: start || null, from: null, typeId: l?.typeId || '', weather: l?.weather || '', people: l?.people ? [...l.people] : null, daily: null }; }
function tripCopyChoices(draft) {
  const seen = new Set(), out = [];
  for (const x of [...packHubTrips(appData), ...pastTrips(appData)]) {
    const k = packKey(x.event, x.start), l = packList(x.event, x.start);
    if (seen.has(k) || !l?.items.length || (x.event.id === draft.pack.eventId && x.start === draft.pack.start)) continue; seen.add(k);
    out.push({ value: `${x.event.id}|${x.start}`, label: `${x.event.name} · ${tripDatesShort(x.event, x.start)} ${parseDate(x.start).getFullYear()}`, x });
  }
  return out;
}
function tripFiltersHtml(draft, event) {
  const p = draft.pack, start = draft.repeat === 'none' || !p.start ? draft.date : p.start, guess = weatherGuess(start), w = p.weather || guess;
  const starter = p.typeId?.startsWith('starter:') && starterKindChoices(appData).find(c => c.value === p.typeId);
  const type = starter ? { id: p.typeId, name: starter.label, starter: true } : p.typeId && appData.tripTypes.find(k => k.id === p.typeId); if (p.typeId && !type) p.typeId = '';
  const from = p.from && tripCopyChoices(draft).find(c => c.value === `${p.from.eventId}|${p.from.start}`);
  const people = peopleList(appData), going = p.people ? people.filter(x => p.people.includes(x.id)) : people;
  const wName = { cold: 'Cold', warm: 'Warm', both: 'Cold and warm' }[w];
  // Daily items (S112, her note 2026-12-27: it doesn't belong on Master list), once the trip has a list with some.
  const daily = tripDailyDraft(draft, event), dailyText = daily && (n => `${n} of each${daily.pick.perDay && daily.days > 1 ? ` (${daily.pick.qty} per day)` : ''}`)(dailyTotal(daily.pick, daily.days));
  const field = (title, html, tools = '') => `<div class="field"><div class="cal-section-head"><span class="cal-section-title">${escapeHtml(title)}</span>${tools}</div>${html}</div>`;
  const pencil = type && !type.starter ? `<button type="button" class="iconbtn cal-head-add" data-pack-filter="edit-kind" title="${escapeHtml(`Edit ${type.name}`)}" aria-label="${escapeHtml(`Edit ${type.name}`)}">${icon('edit')}</button>` : '';
  const pick = (f, v, text, label) => pickerButton(f, v, text, label).replace('<button', '<button data-pack-filter="1"');
  return `<div class="trip-filters"><h3 class="trip-filters-title">Create packing list</h3>
    <p class="field-hint" data-pack-filters-tip>Pick these and the app fills in your list. Each trip type brings its own items. A one-off trip can skip them.</p>
    ${field('Start from another trip', pick('pack-from', from?.value || '', from ? from.label : 'Don’t copy', 'Start from another trip'))}
    ${field('Trip type (optional)', pick('pack-kind', type?.id || '', type ? type.name : 'Choose a type', 'Trip type'), pencil)}
    ${field('Weather', pick('pack-weather', w, p.weather ? wName : `${wName} (guessed from the dates)`, 'Weather'))}
    ${people.length ? field('Who’s going', pick('pack-who', '', going.length === people.length ? 'Everyone' : going.length ? going.map(x => x.name).join(', ') : 'Nobody picked', 'Who’s going')) : ''}
    ${daily ? field('Daily items', pick('pack-daily', '', dailyText, 'Daily items')) : ''}</div>`;
}
// What the window shows and asks: her pick in this window, else the trip's own number, for the dates picked now.
function tripDailyDraft(draft, event) {
  const p = draft.pack, names = event && p.start ? packDailyNames(appData, event, p.start) : []; if (!names.length) return null;
  return { names, days: rangeDays(draft), pick: p.daily || tripDailyPick(packList(event, p.start), rangeDays(event)) };
}
// A tap on one of the choices above (inside openEventDialog); redraw() draws the window again.
function tripFilterClick(target, draft, redraw) {
  const el = target.closest('[data-pack-filter]'); if (!el) return false;
  const p = draft.pack, f = el.dataset.field || el.dataset.packFilter;
  if (f === 'pack-from') {
    const choices = tripCopyChoices(draft);
    openChoiceDialog({ title: 'Start from another trip', search: choices.length > 8, value: p.from ? `${p.from.eventId}|${p.from.start}` : '', choices: [{ value: '', label: 'Don’t copy' }, ...choices], onPick: v => {
      if (!v) { p.from = null; redraw(); return; }
      const [eventId, start] = v.split('|'), l = packList(tripOf(eventId), start);
      // Its choices fill in the ones below; she can still change them.
      p.from = { eventId, start }; if (l) Object.assign(p, { typeId: l.typeId || '', weather: l.weather || '', people: l.people ? [...l.people] : null });
      redraw();
    } });
  } else if (f === 'pack-kind') {
    // The starter kinds she hasn't got yet are in the list too; picking one brings its starter items when the trip is saved.
    const kinds = [...appData.tripTypes.map(k => ({ value: k.id, label: k.name })), ...starterKindChoices(appData)].sort((a, b) => a.label.localeCompare(b.label));
    const cd = openChoiceDialog({ title: 'Trip type', search: kinds.length > 8, value: p.typeId, allowNone: true, choices: kinds, onPick: v => { p.typeId = v; redraw(); } });
    // A + at the top right, like Edit groups (her marked-up screenshot 2026-12-21 12:46 PM); the new kind is picked.
    const add = document.createElement('button'); add.type = 'button'; add.className = 'iconbtn group-pick-add'; add.title = 'New trip type'; add.setAttribute('aria-label', 'New trip type'); add.innerHTML = icon('plus');
    add.onclick = () => openTripTypeDialog(null, typeId => { if (!typeId) return; p.typeId = typeId; redraw(); afterDialogClosed(() => cd.close()); });
    cd.panel.closest('.form-dialog-panel').append(add);
  } else if (f === 'edit-kind') {
    const k = appData.tripTypes.find(x => x.id === p.typeId); if (k) openTripTypeDialog(k, () => redraw());
  } else if (f === 'pack-weather') {
    const start = draft.repeat === 'none' || !p.start ? draft.date : p.start, guess = weatherGuess(start), names = { cold: 'Cold', warm: 'Warm', both: 'Cold and warm' };
    openChoiceDialog({ title: 'Weather', value: p.weather || guess, choices: ['cold', 'warm', 'both'].map(v => ({ value: v, label: v === guess ? `${names[v]} (guessed from the dates)` : names[v] })), onPick: v => { p.weather = v === guess ? '' : v; redraw(); } });
  } else if (f === 'pack-daily') {
    const x = tripDailyDraft(draft, tripOf(p.eventId)); if (x) openDailyAsk(x.days, x.names, x.pick, pick => { p.daily = pick; redraw(); return true; });
  } else if (f === 'pack-who') {
    const going = new Set(p.people || peopleList(appData).map(x => x.id));
    openFormDialog({ title: 'Who’s going?', build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<div class="keep-list">${peopleList(appData).map(x => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-going="${x.id}"${going.has(x.id) ? ' checked' : ''}><span>${escapeHtml(x.name)}</span></label>`).join('')}</div>`;
      body.addEventListener('change', e => { const k = e.target.closest('[data-going]'); if (k) k.checked ? going.add(k.dataset.going) : going.delete(k.dataset.going); });
    }, onSave: () => { const all = peopleList(appData).map(x => x.id); p.people = all.every(id => going.has(id)) ? null : all.filter(id => going.has(id)); redraw(); return true; } });
  }
  return true;
}

/* One section of a master list, flat like Meal Rotation's Master grocery list (her ask 2026-12-27 1:38 PM, S113; grocery.js catHeader):
   an arrow on the left that turns down when open, the name over a small count, a line under it; tools only while open. */
function masterFold({ key, name, count, open, tools = '', body = '', cls = 'org-card', data = `data-org-card="${key}"`, tap = `data-trip-setfold="${key}"` }) {
  return `<section class="pack-fold ${cls}${open ? ' open' : ''}" ${data}><div class="pack-fold-head" aria-expanded="${open}"><button type="button" class="pack-fold-btn" ${tap} aria-expanded="${open}">
    <span class="pack-fold-chevron">${icon('chevronRight')}</span><span class="pack-fold-text"><span class="pack-fold-name">${escapeHtml(name)}</span><span class="pack-fold-count">${escapeHtml(count)}</span></span></button>${open ? tools : ''}</div>${open ? body : ''}</section>`;
}
// The tick box icon on an open section starts picking in just that section; the one by the title picks everywhere (S114).
function pickHereButton(attr, name) { return `<button type="button" class="iconbtn pack-pick-here" ${attr} title="Pick several to edit" aria-label="${escapeHtml(`Pick several in ${name}`)}">${icon('pick')}</button>`; }

/* Master list (called Organize until S103): the whole master list in flat sections (Clothes, Electronics...), one list per section (S98, her ask
   2026-12-27; before, the kind's items had switches and 'Not this trip' held the rest). A switch = in this trip's
   packing list (not a check box: that reads as packed, her note 10:47 AM); an item stays in its place, and a switch never
   changes the trip type. The bar at the bottom asks about that (syncTypeBar), or 'Keep for <Type> trips' in the row's menu. Items only this trip has are listed under 'Only this trip'. The switch in a section's heading turns all of it on or
   off. By the title, the eye hides what is already on the trip, and the tick box starts picking several items (round circles in
   place of the switches; S114, like the Master grocery list's Select). Picks stay through a search, a filter and other sections. Holding a section's name renames it. The filter (kind, weather, who) narrows the
   list. Daily items is in the trip's window (S112). */
const ORG_HIDE_KEY = 'ui:orgHideOn';   // the eye by Master list: hide what is already on this trip (screen state, not undoable)
const orgView = { kind: 'all', weather: 'any', who: 'any' };   // the filter, kept while the app is open
// 'Camping trip', but 'Road trip' not 'Road trip trip' (her screenshot 2026-12-21 7:12 PM).
function kindTrip(name) { return /\btrip$/i.test(name) ? name : `${name} trip`; }
function orgFiltered() { return orgView.kind !== 'all' || orgView.weather !== 'any' || orgView.who !== 'any'; }
function orgFilterFits(item, date) {
  if (!item) return true;
  if (orgView.kind === 'every' && !item.always) return false;
  if (orgView.kind !== 'all' && orgView.kind !== 'every' && !item.always && !appData.tripTypes.find(t => t.id === orgView.kind)?.itemIds.includes(item.id)) return false;
  if (orgView.weather !== 'any' && (itemMonths(item).length ? !itemMonths(item).some(m => WEATHER_MONTHS[orgView.weather].includes(m)) : item.weather && item.weather !== orgView.weather)) return false;
  if (orgView.who === 'shared') return itemShared(appData, item);
  if (orgView.who !== 'any') { const raw = itemWhoRaw(appData, item); return raw.includes(orgView.who) || itemWho(appData, item, date).includes(orgView.who); }
  return true;
}
// S98 (her ask 2026-12-27 10:36 AM): one list per section, the master list; on = on this trip, and a switch never moves a row.
// r.entry = the trip's entry when on, r.off = the entry kept from before it was switched off, r.only = an item only this trip has.
function organizeRows(event, start) {
  const list = packList(event, start), type = list && appData.tripTypes.find(x => x.id === list.typeId), onTrip = new Map((list?.items || []).map(e => [e.itemId, e]));
  const order = new Map(packSections(appData).map((s, i) => [s.id, i])), kindIds = new Set(type?.itemIds || []), sec = id => order.has(id) ? id : null;
  const master = new Set(appData.packItems.map(i => i.id)), isOnly = e => e.tripOnly || !master.has(e.itemId), onIds = new Set((list?.items || []).map(e => e.id));
  const all = appData.packItems.map(item => { const entry = onTrip.get(item.id) || null, off = entry ? null : (list?.off || []).find(e => e.itemId === item.id && !e.tripOnly) || null, e = entry || off;
    return { id: item.id, item, entry, off, only: false, name: e ? (entryItem(appData, e)?.name || item.name) : item.name, sec: sec(item.sectionId), inKind: kindIds.has(item.id) }; })
    .concat([...(list?.items || []).filter(isOnly).map(e => [e, true]), ...(list?.off || []).filter(e => e.tripOnly && !onIds.has(e.id)).map(e => [e, false])]
      .map(([e, on]) => ({ id: `entry:${e.id}`, item: null, entry: on ? e : null, off: on ? null : e, only: true, name: e.name, sec: sec(e.own?.sectionId), inKind: false })));
  return { list, type, rows: all.filter(r => orgFilterFits(r.item || entryItem(appData, r.entry || r.off), start)), all, order };
}
// Edit item on Organize, from its menu or a hold (js/hold.js).
function openOrganizeItem(t, r) {
  if (r.entry && r.item) openPackItemDialog(r.item, null, renderView, { eventId: t.event.id, start: t.start, entryId: r.entry.id, over: r.entry.over || null });
  else if (r.item) openPackItemDialog(r.item, null, renderView, null, null, { eventId: t.event.id, start: t.start });
  else if (r.entry) openPackCountDialog(t.event.id, t.start, r.entry.id, renderView);
}
// A section's circle while picking (S118): empty, some or all, like the rows' own; a tap picks all of it, or clears it when all are picked.
function pickAllHtml(ids, picked, name, attrs) {
  const n = ids.filter(id => picked.has(id)).length, all = n > 0 && n === ids.length, text = `${all ? 'Deselect' : 'Select'} all ${name}`;
  return ids.length ? `<button type="button" class="iconbtn pack-pick-here" ${attrs(ids.join(' '), all ? '' : '1')} role="checkbox" aria-checked="${all ? 'true' : n ? 'mixed' : 'false'}" title="${all ? 'Deselect all' : 'Select all'}" aria-label="${escapeHtml(text)}">${icon(all ? 'pickOn' : n ? 'pickSome' : 'pickNone')}</button>` : '';
}
const orgPickAttrs = (ids, on) => `data-org-pickall="${escapeHtml(ids)}" data-on="${on}"`;
// The round button by the title: starts picking, green while it is on, a tap then ends it (Back does too).
function pickToggleHtml(on, attrs) { const text = on ? 'Stop selecting' : 'Pick several to edit'; return `<button type="button" class="iconbtn pick-toggle" ${attrs} aria-pressed="${on}" title="${text}" aria-label="${text}">${icon(on ? 'pickOn' : 'pick')}</button>`; }
function orgRowHtml(r, ctx) {
  const { event, list, type } = ctx, { item, entry, name: nm } = r, kept = entry || r.off, eff = kept && (item || kept.tripOnly) ? entryItem(appData, kept) : item;
  const tick = ctx.ticks(r.sec || 'other'), pk = tripScreen.picked.has(r.id), open = tripScreen.orgMenu === r.id, safe = escapeHtml(nm);
  // Under the name only what is special about this trip; the rest is in the fold-down card (her ask 2026-12-21 4:51 PM, like a meal card).
  const note = [kept?.over ? 'Changed for this trip' : ''].filter(Boolean).join(' · ');
  const ctl = tick ? `<input type="checkbox" class="pick-check tl-check" data-org-pick="${escapeHtml(r.id)}"${pk ? ' checked' : ''} aria-label="${escapeHtml(`Select ${nm}`)}">`
    : `<input type="checkbox" class="preference-switch" role="switch" data-trip-has="${escapeHtml(r.id)}"${entry ? ' checked' : ''} aria-label="${escapeHtml(`On this trip: ${nm}`)}">`;
  const nameBtn = `<button type="button" class="trip-set-name" data-org-menu="${escapeHtml(r.id)}" aria-expanded="${open}"><span>${safe}</span>${note ? `<small>${escapeHtml(note)}</small>` : ''}</button>`;
  let card = '';
  if (open) {
    const kinds = item ? appData.tripTypes.filter(k => k.itemIds.includes(item.id)).map(k => k.name).sort((a, b) => a.localeCompare(b)) : [];
    const need = entry ? packNeed(appData, event, entry, list) : null;
    const lines = [
      eff ? `How many: ${howManyText(eff)}${need != null && (itemDaily(eff) || need !== itemQty(eff)) ? ` (${need} on this trip)` : ''}` : (need != null ? `How many: ${need}` : ''),
      eff && peopleList(appData).length ? `Who: ${whoText(appData, eff)}` : '',
      eff && item ? `Weather: ${itemMonths(eff).length ? monthsText(eff.months) : eff.weather === 'cold' ? 'Cold' : eff.weather === 'warm' ? 'Warm' : 'Any'}` : '',
      item ? `Trip types: ${item.always ? 'Every trip' : kinds.join(', ') || 'None'}` : ''].filter(Boolean);
    const acts = r.only && !entry ? [] : [['org-edit', 'edit', 'Edit item']];
    if (type && item && entry && !r.inKind && !item.always) acts.push(['org-up', 'plus', `Keep for ${kindTrip(type.name)}s`]);
    if (item) acts.push(['org-kinds', 'tag', 'Trip types']);
    if (item && !item.always) acts.push(['org-every', 'check', 'Every trip']);
    if (entry?.over && item) acts.push(['org-saveover', 'listCheck', 'Save to master list']);
    if (entry?.tripOnly) acts.push(['org-tomaster', 'listCheck', 'Save to master list']);
    acts.push(['org-delete', 'trash', 'Delete item']);
    card = `<div class="org-card-body"><div class="task-summary org-lines">${lines.map(l => `<div>${escapeHtml(l)}</div>`).join('')}</div>
      <div class="task-actions org-actions">${acts.map(([a, ic, t]) => `<button type="button" class="task-action" data-org-act="${a}" data-org-id="${escapeHtml(r.id)}">${icon(ic)}<span>${escapeHtml(t)}</span></button>`).join('')}</div></div>`;
  }
  return `<div class="org-item${open ? ' open' : ''}${pk ? ' selected' : ''}"><div class="switch-option trip-prep trip-set-item org-row" data-org-row="${escapeHtml(r.id)}">${ctl}${nameBtn}
    <button type="button" class="iconbtn org-menu" data-org-menu="${escapeHtml(r.id)}" aria-expanded="${open}" title="${open ? 'Close' : 'More'}" aria-label="${escapeHtml(`${open ? 'Close' : 'Open'} ${nm}`)}">${icon(open ? 'chevronUp' : 'chevronDown')}</button></div>${card}</div>`;
}
function renderTripOrganize(main, { event, start }) {
  const { list, type, rows, all } = organizeRows(event, start), picking = tripScreen.orgSelect;
  const ctx = { event, start, list, type, ticks: key => picking && (!tripScreen.pickSecs || tripScreen.pickSecs.has(key)) };
  // Picks stay while a search or filter hides them; the title counts them all (S114).
  for (const id of [...tripScreen.picked]) if (!picking || !all.some(r => r.id === id)) tripScreen.picked.delete(id);
  const filt = orgFiltered();
  // Filter first, then the pencil, like Meal Groups (her note 2026-12-22 3:25 PM).
  // The eye is up here too, for every section (her marked picture 2026-12-27 11:38 AM); while picking, the tick box is an X that ends it.
  const hideOn = appStorage.read(ORG_HIDE_KEY, false) && !picking, hiding = hideOn && !tripScreen.search.trim();   // a search and picking show everything
  const eyeText = hideOn ? 'Show items on this trip' : 'Hide items on this trip';
  const tools = `${filterButton(filt, 'data-trip-action="org-filter"', 'Filter items')}${picking ? '' : `<button type="button" class="iconbtn" data-trip-action="org-hide" aria-pressed="${hideOn}" title="${eyeText}" aria-label="${eyeText}">${icon(hideOn ? 'hide' : 'show')}</button>`}${pickToggleHtml(picking, 'data-trip-action="org-select"')}`;
  let html = tripTitle(picking ? `${tripScreen.picked.size} selected` : 'Master list', tools, [event.name, type?.name].filter(Boolean).join(' · '));
  // A search bar always at the top, like Meal Groups' (her ask 2026-12-22 11:39 PM): matches show with their cards open.
  html += picking ? `<p class="field-hint org-pick-hint">${tripScreen.setOpen.size ? 'Pick items to edit.' : 'Open a section and pick items to edit.'} Tap the green circle at the top when you’re done. <button type="button" class="text-link" data-trip-action="org-sections">Edit sections</button></p>` : `<p class="field-hint" data-organize-tip>${escapeHtml(`Select which items you want to see in your ${event.name} packing list.`)}</p>`;   // her words 2026-12-27; above the search box (her note 2026-12-23 9:44 AM)
  html += searchLine('trip-org-search', tripScreen.search, 'Search items');
  const sq = packNameKey(tripScreen.search), hit = r => packNameKey(r.name).includes(sq);
  html += `
    ${filt ? `<p class="field-hint org-filter-line">${(n => filterLineHtml(`Showing ${n === 1 ? '1 item' : `${n} items`}: ${orgFilterText()}.`, 'data-trip-action="org-filter-edit"', 'data-trip-action="org-clear"'))(orgFilterCount(event, start))}</p>` : ''}
    ${tripScreen.packNote ? `<p class="field-hint trip-master-note" role="status">${escapeHtml(tripScreen.packNote)}</p>` : ''}`;
  const secs = [...packSections(appData).map(x => x.id), null], by = (list, sec) => list.filter(r => r.sec === sec).sort((a, b) => a.name.localeCompare(b.name));
  const listHtml = items => `<div class="trip-set-items org-items">${items.map(r => orgRowHtml(r, ctx)).join('')}</div>`;
  const shown = searchSections(secs.map(sec => ({ sec, name: sec ? packSectionName(appData, sec) : 'Other', items: by(rows, sec) })).filter(s => s.items.length), sq, hit);
  for (const { sec, name, items, named } of shown) {
    const key = sec || 'other', open = sq ? searchFoldOpen(key, sq) : tripScreen.setOpen.has(key), mine = items.filter(r => !r.only), only = items.filter(r => r.only), on = items.filter(r => r.entry).length;
    const ticks = ctx.ticks(key), nPicked = items.filter(r => tripScreen.picked.has(r.id)).length;
    const whole = (!sq || named) && !filt && !hiding && items.length > 1;   // the all switch is for the whole section, so only while all of it shows
    let body = '';
    if (open) {
      body = '<div class="org-body">';
      const seen = list => hiding ? list.filter(r => !r.entry) : list, my = seen(mine), its = seen(only);
      if (my.length) body += listHtml(my);
      if (its.length) body += `<div class="section-head org-sub"><div class="section-label"><span class="org-sub-name">Only this trip <span class="section-count">(${ticks ? only.length : `${only.filter(r => r.entry).length} of ${only.length}`})</span></span></div></div>` + listHtml(its);
      if (!my.length && !its.length) body += '<p class="cal-none org-all-on">Everything here is on this trip.</p>';
      body += '</div>';
    }
    // The tick box and the all on / off switch sit in the heading while the section is open.
    const tools = ticks ? pickAllHtml(items.map(x => x.id), tripScreen.picked, `in ${name}`, orgPickAttrs) : pickHereButton(`data-org-pickhere="${key}"`, name) + (whole ? triSwitchHtml(key, on, items.length, name) : '');
    html += masterFold({ key, name, count: ticks ? `${nPicked} of ${items.length} selected` : `${on} of ${items.length} on`, open, tools, body });
  }
  if (sq && !shown.length && rows.length) html += '<p class="cal-none">No items match.</p>';
  else if (!rows.length) html += `<p class="cal-none">${filt ? 'Nothing matches the filter.' : 'Your master list is empty. Tap + to add what you’ll take.'}</p>`;
  // No Add an item line: the + in the corner adds (her X 2026-12-27 12:22 PM, S106).
  html += `${type ? `<button type="button" class="text-link org-type-link" data-trip-action="type-list">${escapeHtml(`What goes on ${kindTrip(type.name)}s`)} (${kindItemsFor(appData, type).filter(id => appData.packItems.some(i => i.id === id)).length})</button>` : ''}
    <button type="button" class="text-link" data-master-list="packing">Master packing list for all trips (${appData.packItems.length})</button>`;
  // The bar while items are ticked, like All tasks' (#selectionBar): moves, Trip kinds, Edit, Delete, Deselect.
  const picked = [...tripScreen.picked], anyMaster = picked.some(id => !id.startsWith('entry:'));
  if (picked.length) {
    const b = (a, ic, text) => `<button type="button" class="sel-action" data-trip-action="${a}" aria-label="${escapeHtml(text)}">${icon(ic)}<span>${escapeHtml(text)}</span></button>`;
    html += `<section class="pack-sel-bar trip-sel-bar" aria-label="Selected items">${anyMaster ? b('org-bulk-kinds', 'tag', 'Type') : ''}${anyMaster && peopleList(appData).length ? b('org-bulk-people', 'people', 'People') : ''}${anyMaster ? b('org-bulk-edit', 'edit', 'Edit') : ''}${b('org-bulk-delete', 'trash', 'Delete')}</section>`;
  }
  document.body.classList.toggle('trip-selecting', picked.length > 0); syncTypeBar({ event, start }, picked.length > 0);
  main.innerHTML = html; main._tips = null;
  if (!picking) dismissibleTip(main, main.querySelector('[data-organize-tip]'), 'trip-organize-master'); { const i = main.querySelector('.tip-restore'); if (i) main.querySelector('.trip-title-row').append(i); }   // the (i) sits in the title row, so the note can come back
}
// The same words as the filter sheet's choices.
function orgFilterText() {
  return [orgView.kind === 'every' ? 'Every trip' : orgView.kind !== 'all' && (appData.tripTypes.find(t => t.id === orgView.kind)?.name || 'Trip type'),
    orgView.weather !== 'any' && (orgView.weather === 'cold' ? 'Cold' : 'Warm'),
    orgView.who === 'shared' ? 'Shared' : orgView.who !== 'any' && (orgView.who.startsWith('@') ? PEOPLE_GROUPS.find(g => '@' + g.id === orgView.who)?.name : peopleList(appData).find(p => p.id === orgView.who)?.name)].filter(Boolean).join(', ');
}
// Whose bag is one choice, so a tap picks and closes (like the sort sheets).
function openBagFilter(t) {
  const going = packGoing(appData, packList(t.event, t.start)), opts = [['all', 'Everyone'], ...going.map(id => [id, personName(appData, id)]), ['shared', 'Shared']];
  const dlg = openFormDialog({
    title: 'Whose bag', sheet: true, noSave: true,
    build: body => {
      const draw = () => { body.innerHTML = `<div class="field sheet-section"><div class="filter-chips trip-bags">${opts.map(([v, txt]) => `<button type="button" class="filter-chip" data-bag-pick="${escapeHtml(v)}" aria-pressed="${tripScreen.bag === v}">${escapeHtml(txt)}</button>`).join('')}</div></div>`; };
      body.addEventListener('click', e => { const b = e.target.closest('[data-bag-pick]'); if (!b) return; tripScreen.bag = b.dataset.bagPick; renderView(); dlg.close(); });   // one tap picks and closes
      draw();
    }
  });
  return dlg;
}
// The filter sheet (openFilterSheet in js/dialogs.js, the same as Meal Rotation's Filter meals).
const ORG_FILTER_DEFAULTS = { kind: 'all', weather: 'any', who: 'any' };
// How many items a filter finds.
function orgFilterCount(event, start, view = orgView) {
  const was = { ...orgView }; Object.assign(orgView, view);
  try { return organizeRows(event, start).rows.length; } finally { Object.assign(orgView, was); }
}
function openOrgFilter(t) {
  const people = peopleList(appData);
  return openFilterSheet({
    title: 'Filter items', view: orgView, defaults: ORG_FILTER_DEFAULTS,
    sections: [{ key: 'kind', label: 'Trip type', options: [['every', 'Every trip'], ...[...appData.tripTypes].sort((a, b) => a.name.localeCompare(b.name)).map(x => [x.id, x.name])] },
      { key: 'weather', label: 'Weather', options: [['cold', 'Cold'], ['warm', 'Warm']] },
      { key: 'who', label: 'Who it’s for', options: people.length ? [['shared', 'Shared'], ...PEOPLE_GROUPS.map(g => ['@' + g.id, g.name]), ...people.map(p => [p.id, p.name])] : [] }],
    count: draft => { const n = orgFilterCount(t.event, t.start, draft); return n === 1 ? '1 item matches.' : `${n} items match.`; },
    onApply: draft => { Object.assign(orgView, draft); renderView(); }
  });
}
// 'Keep for <Kind> trips': the item joins the trip's kind. A tick alone never changes the kind (her design 2026-12-21).
function orgKeep(t, id) {
  const type = appData.tripTypes.find(x => x.id === packList(t.event, t.start)?.typeId), item = appData.packItems.find(i => i.id === id); if (!type || !item) return;
  if (commitChange(`Add to ${type.name}`, d => { const k = d.tripTypes.find(x => x.id === type.id); if (!k.itemIds.includes(id)) touch(Object.assign(k, { itemIds: [...k.itemIds, id] })); })) { tripScreen.orgMenu = ''; renderView(); showUndoToast(`${item.name} added to ${type.name}`); }
}
/* Trip prep works like Pack (S116, S117, her asks 2026-12-27 1:26 PM): the tab lists the jobs that are on for this trip, to check off
   any time however early (the same tick as on Today and This Week, setPrepDone in js/calendar.js); one 'when' section open at a time.
   Which jobs are on is chosen in its own Master list, a pop-up like Pack's (tab 'jobs'). */
function tripJobs({ event, start }) {
  return eventPrepAll(appData, event).map(x => { const days = Math.max(0, Number(x.prep.daysBefore) || 0); return { ...x, id: x.prep.id, name: x.prep.name, on: !x.hidden, days, date: addDays(start, -days), done: !!event.done?.[prepDoneKey(event, x.prep.id, start)] }; })
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
function jobMinutes(x) { return x.prep.minutes && displaySetting('showMinutes') ? `<span class="plan-task-minutes">${x.prep.minutes} min</span>` : ''; }
function renderTripPrep(main, t) {
  const all = tripJobs(t), jobs = all.filter(x => x.on), n = jobs.filter(x => x.done).length, link = '<button type="button" class="text-link" data-trip-nav="jobs">Master list</button>';
  let html = tripHead(t);
  if (jobs.length) html += '<p class="field-hint" data-prep-tip>Check off a job any time, even weeks early, and it won’t come up on Today. Hold its name to edit it.</p>';
  if (!jobs.length) html += `<p class="empty-note">No jobs for this trip yet.</p><button type="button" class="welcome-primary" data-trip-nav="jobs">Choose jobs from your master list</button>`;
  else html += `<div class="trip-summary-row"><p class="trip-summary">${n === jobs.length ? 'All done' : `${n} of ${jobs.length} done`}</p>${link}</div>`;
  if (!tripScreen.beforeSet && jobs.length) { tripScreen.beforeSet = true; const first = (PREP_GROUPS.find(([, , test]) => jobs.some(x => test(x) && !x.done)) || PREP_GROUPS.find(([, , test]) => jobs.some(test)))[0]; tripScreen.beforeFolded = new Set(PREP_GROUPS.map(g => g[0]).filter(k => k !== first)); }
  for (const [key, name, test] of PREP_GROUPS) {
    const items = jobs.filter(test); if (!items.length) continue;
    const left = items.filter(x => !x.done).length;
    html += masterFold({ key, name, count: left ? `${left} of ${items.length} to do` : 'All done', open: !tripScreen.beforeFolded.has(key), data: `data-prep-card="${key}"`, tap: `data-trip-beforefold="${key}"`,
      body: `<div class="pack-list trip-rows">${items.map(x => `<label class="restock-item pack-item trip-row prep-tick-row${x.done ? ' done' : ''}"><input type="checkbox" class="done-check" data-prep-tick="${escapeHtml(x.id)}"${x.done ? ' checked' : ''} aria-label="${escapeHtml(`${x.done ? 'Done' : 'Mark done'}: ${x.name}`)}"><span class="restock-name">${escapeHtml(x.name)}<small>${escapeHtml([eventDateText(x.date), x.extra ? 'Only this trip' : x.changed ? 'Changed for this trip' : ''].filter(Boolean).join(' · '))}</small></span>${jobMinutes(x)}</label>`).join('')}</div>` });
  }
  main.innerHTML = html; main._tips = null;
  if (jobs.length) { dismissibleTip(main, main.querySelector('[data-prep-tip]'), 'trip-prep-ticks'); main.querySelector('.tip-restore')?.remove(); }
}
// Trip prep's Master list: a switch puts a job on this trip, with the same eye, search and picking as Pack's (no trip types: jobs aren't on them).
const JOB_HIDE_KEY = 'ui:jobHideOn';
function renderTripJobs(main, t) {
  const all = tripJobs(t), picking = tripScreen.orgSelect, picked = tripScreen.picked, ticks = key => picking && (!tripScreen.pickSecs || tripScreen.pickSecs.has(key));
  for (const id of [...picked]) if (!picking || !all.some(x => x.id === id)) picked.delete(id);
  const sq = packNameKey(tripScreen.search), hideOn = appStorage.read(JOB_HIDE_KEY, false) && !picking, hiding = hideOn && !tripScreen.search.trim(), eyeText = hideOn ? 'Show jobs on this trip' : 'Hide jobs on this trip';
  const tools = (picking ? '' : `<button type="button" class="iconbtn" data-trip-action="job-hide" aria-pressed="${hideOn}" title="${eyeText}" aria-label="${eyeText}">${icon(hideOn ? 'hide' : 'show')}</button>`) + pickToggleHtml(picking, 'data-trip-action="org-select"');
  let html = tripTitle(picking ? `${picked.size} selected` : 'Master list', tools, `${t.event.name} · Trip prep`);
  html += picking ? `<p class="field-hint org-pick-hint">${tripScreen.setOpen.size ? 'Pick jobs to edit.' : 'Open a section and pick jobs to edit.'} Tap the green circle at the top when you’re done.</p>`
    : `<p class="field-hint" data-organize-tip>${escapeHtml(`Select which jobs you want to do before ${t.event.name}.`)}</p>`;
  html += searchLine('trip-org-search', tripScreen.search, 'Search jobs');
  const shown = searchSections(PREP_GROUPS.map(([key, name, test]) => ({ key, name, items: all.filter(test) })).filter(s => s.items.length), sq, x => packNameKey(x.name).includes(sq));
  for (const { key, name, items, named } of shown) {
    const open = sq ? searchFoldOpen(key, sq) : tripScreen.setOpen.has(key), on = items.filter(x => x.on).length, tick = ticks(key), rows = hiding ? items.filter(x => !x.on) : items;
    const tools = tick ? pickAllHtml(items.map(x => x.id), tripScreen.picked, `in ${name}`, orgPickAttrs) : pickHereButton(`data-org-pickhere="${key}"`, name) + ((!sq || named) && !hiding && items.length > 1 ? triSwitchHtml(`prep:${key}`, on, items.length, name) : '');
    html += masterFold({ key, name, count: tick ? `${items.filter(x => picked.has(x.id)).length} of ${items.length} selected` : `${on} of ${items.length} on`, open, tools,
      body: `<div class="org-body">${rows.length ? `<div class="trip-set-items org-items">${rows.map(x => prepRowHtml(x, tick)).join('')}</div>` : '<p class="cal-none org-all-on">Everything here is on this trip.</p>'}</div>` });
  }
  if (!all.length) html += '<p class="cal-none">No jobs yet. Tap + to add one.</p>'; else if (sq && !shown.length) html += '<p class="cal-none">No jobs match.</p>';
  html += `<button type="button" class="text-link" data-master-list="trip">Before each trip, for all trips (${prepListFor(appData, t.event.kind).prep.length})</button>`;
  if (picked.size) {
    const b = (a, ic, text) => `<button type="button" class="sel-action" data-trip-action="${a}" aria-label="${text}">${icon(ic)}<span>${text}</span></button>`;
    html += `<section class="pack-sel-bar trip-sel-bar" aria-label="Selected jobs">${b('job-bulk-edit', 'edit', 'Edit')}${b('job-bulk-delete', 'trash', 'Delete')}</section>`;
  }
  document.body.classList.toggle('trip-selecting', picked.size > 0); syncTypeBar(null);
  main.innerHTML = html; main._tips = null;
  if (!picking) dismissibleTip(main, main.querySelector('[data-organize-tip]'), 'trip-jobs-master'); { const i = main.querySelector('.tip-restore'); if (i) main.querySelector('.trip-title-row').append(i); }
}
const PREP_GROUPS = [['far', 'More than a week before', x => x.days > 7], ['week', 'The week before', x => x.days >= 2 && x.days <= 7], ['before', 'The day before', x => x.days === 1], ['day', 'The day you leave', x => x.days === 0]];   // split (her note 2026-12-22 3:30 PM)
/* Her note 2026-12-22 2:55 PM: the job's minutes beside its name (like task rows), no chevron; a tap on the name in Master list opens
   the job window (edit, delete). */
// The + on Prep: a new job for the master list (it shows on this trip); its group opens so she sees it.
function tripAddPrep(t) {
  const before = new Set(prepListFor(appData, t.event.kind).prep.map(p => p.id));
  return openTripPrepDialog(t.event.id, null, () => {
    const job = prepListFor(appData, t.event.kind).prep.find(p => !before.has(p.id));
    if (!job) { renderView(); return; }
    { const d = Math.max(0, Number(job.daysBefore) || 0), g = PREP_GROUPS.find(([, , test]) => test({ days: d }))?.[0]; tripScreen.beforeFolded = new Set(PREP_GROUPS.map(x => x[0]).filter(k => k !== g)); tripScreen.setOpen = new Set([g]); }
    renderView();
  }, { master: true });
}
function prepRowHtml(x, tick = false) {
  const id = escapeHtml(x.id), nm = escapeHtml(x.name), pk = tripScreen.picked.has(x.id);
  const note = [eventDateText(x.date), x.extra ? 'Only this trip' : x.changed ? 'Changed for this trip' : '', x.done ? 'Done' : ''].filter(Boolean).join(' · ');
  const ctl = tick ? `<input type="checkbox" class="pick-check tl-check" data-org-pick="${id}"${pk ? ' checked' : ''} aria-label="Select ${nm}">`
    : `<input type="checkbox" class="preference-switch" role="switch" data-trip-prep-on="${id}"${x.on ? ' checked' : ''} aria-label="On this trip: ${nm}">`;
  return `<div class="org-item${pk ? ' selected' : ''}"><div class="switch-option trip-prep trip-set-item org-row prep-row${x.on || tick ? '' : ' is-off'}">${ctl}
    <button type="button" class="trip-set-name prep-name" data-trip-prep="${id}"><span class="prep-name-line"><span>${nm}</span>${jobMinutes(x)}</span><small>${escapeHtml(note)}</small></button></div></div>`;
}
function renderTripNotes(main, { event, start }) {
  const type = appData.tripTypes.find(x => x.id === packList(event, start)?.typeId);
  main.innerHTML = tripHead({ event, start }) + (type ? `<p class="trip-notes-for">${escapeHtml(`For every ${kindTrip(type.name)}`)}</p>` : '') + tripNotesTab(event, start);
}
/* Section headings (her ask 2026-12-21 9:58 AM, like Meal Rotation's Master grocery list, grocery.js catHeader): while a
   section is open, a pencil (rename) and an all on / off switch (state.js createTriToggle: on, off, or a middle dot when
   some are on; mixed -> all on, on -> all off, off -> back to the mix it had). */
function prepGroupAll(t, key) {
  const grp = PREP_GROUPS.find(g => g[0] === key); if (!grp) return;
  const items = eventPrepAll(appData, t.event).map(x => ({ ...x, days: Math.max(0, Number(x.prep.daysBefore) || 0) })).filter(grp[2]).sort((a, b) => a.prep.name.localeCompare(b.prep.name));
  const ids = items.map(x => x.prep.id), st = items.map(x => !x.hidden), n = st.filter(Boolean).length, pos = st.length && n === st.length ? 'on' : n === 0 ? 'off' : 'mixed';
  const sk = `prep:${key}`, store = tripScreen.tri[sk] || (tripScreen.tri[sk] = { v: null, ids: '', after: '' });
  if (store.v && (store.after !== JSON.stringify(st) || store.ids !== JSON.stringify(ids))) store.v = null;
  let next;
  if (pos === 'mixed') { store.v = st.slice(); next = st.map(() => true); }
  else if (pos === 'on') { if (!store.v) store.v = st.slice(); next = st.map(() => false); }
  else { next = store.v && store.v.some(Boolean) && store.v.some(v => !v) ? store.v.slice() : st.map(() => true); store.v = null; }
  const change = ids.map((id, i) => [id, next[i]]).filter(([, v], i) => v !== st[i]); if (!change.length) return;
  if (commitChange(next.some(Boolean) ? 'Prep jobs on' : 'Prep jobs off', d => { const ev = d.events.find(e => e.id === t.event.id); if (!ev) return;
    for (const [id, on] of change) {
      prepSwitch(d, ev, id, on);
      tripScreen.flipped.add(id);
    }
    touch(ev); })) { store.ids = JSON.stringify(ids); store.after = JSON.stringify(next); tripScreen.masterNote = ''; renderView(); }
}
function triSwitchHtml(key, on, n, name) {
  const pos = n && on === n ? 'on' : on === 0 ? 'off' : 'mixed';
  const body = pos === 'on' ? '<rect x="1" y="1" width="38" height="21" rx="10.5" fill="#3f7a5c" stroke="#33634a"/><circle cx="29" cy="11.5" r="8" fill="#fff"/>'
    : pos === 'off' ? '<rect x="1" y="1" width="38" height="21" rx="10.5" fill="#c4cbd1" stroke="#8c969f"/><circle cx="11" cy="11.5" r="8" fill="#fff"/>'
    : '<rect x="1" y="1" width="38" height="21" rx="10.5" fill="#c4cbd1" stroke="#8c969f"/><circle cx="20" cy="11.5" r="8" fill="#3f7a5c" stroke="#fff" stroke-width="1.5"/>';
  return `<button type="button" class="trip-sec-all" data-trip-secall="${escapeHtml(key)}" data-state="${pos}" role="switch" aria-checked="${pos === 'on' ? 'true' : pos === 'off' ? 'false' : 'mixed'}" title="Turn all ${escapeHtml(name)} on or off" aria-label="Turn all ${escapeHtml(name)} on or off"><svg viewBox="0 0 40 23" width="34" height="20" aria-hidden="true">${body}</svg></button>`;
}
// Meal Rotation's master list button (list-check icon), on Organize and Prep rows.
const MASTER_LIST_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/></svg>';
// Put items on this trip, or take them off (ids; 'entry:<id>' = an item that is only on this trip). What comes off keeps
// what was packed, counted and changed for this trip in list.off, so switching it on again brings all of that back.
function tripTakeOff(list, gone) {
  const out = list.items.filter(gone); if (!out.length) return;
  const same = (a, b) => a.id === b.id || !!a.itemId && a.itemId === b.itemId, keep = out.filter(e => e.tripOnly || e.over || e.count != null || e.got || Object.values(e.gotBy || {}).some(Boolean));
  list.items = list.items.filter(e => !out.includes(e)); list.off = [...(list.off || []).filter(e => !out.some(x => same(x, e))), ...keep];
}
function tripPutOn(d, list, ids) {
  const back = (list.off || []).filter(e => ids.includes(e.tripOnly ? `entry:${e.id}` : e.itemId));
  for (const e of back) if (!list.items.some(x => x.id === e.id || e.itemId && x.itemId === e.itemId)) list.items.push({ ...e, gotBy: { ...(e.gotBy || {}) } });
  if (back.length) list.off = list.off.filter(e => !back.includes(e));
  addToTripList(d, list, ids.filter(id => !id.startsWith('entry:')));
}
function setOnTrip(t, ids, on) {
  return packChange(on ? 'Add to packing list' : 'Remove from packing list', t.event.id, t.start, (d, ev, list) => {
    if (on) tripPutOn(d, list, ids); else tripTakeOff(list, x => ids.includes(x.itemId) || ids.includes(`entry:${x.id}`));
  });
}
// Items only this trip has, deleted for good.
function deleteTripOnly(t, ids) {
  return packChange('Delete packing item', t.event.id, t.start, (d, ev, list) => { list.items = list.items.filter(x => !ids.includes(x.id)); if (list.off) list.off = list.off.filter(x => !ids.includes(x.id)); });
}
/* The bar that asks about the trip type (S98, her ask 2026-12-27 10:47 AM), on Organize while something switched on or
   added on this trip isn't on its type; what she switches off is for this trip only (her marked picture 11:38 AM) (typeAskChanges in js/packing.js). X makes it a small pill that opens
   it again (her note 10:50 AM). 'Skip these changes' in the window it opens, or saving there, puts both away until
   something else changes on the trip. */
function syncTypeBar(t, busy = false) {
  let bar = document.getElementById('typeBar');
  const ask = t && !busy ? typeAskChanges(appData, t.event, t.start) : null;
  document.body.classList.toggle('has-type-bar', !!ask);
  if (!ask) { bar?.remove(); return; }
  const n = ask.added.length, text = ask.type ? `Update ${ask.type.name}?` : 'Save as a trip type?', count = n === 1 ? '1 item added' : `${n} items added`, key = packKey(t.event, t.start);
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'typeBar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Trip type');
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-type-bar]'), now = viewTrip(); if (!b || !now) return;
      if (b.dataset.typeBar === 'open') openTypeAskDialog(now.event.id, now.start); else setTypeAskSmall(now, b.dataset.typeBar === 'small');
    });
    document.body.append(bar);
  }
  bar.className = ask.small ? 'type-bar small' : 'type-bar';
  const html = ask.small ? `<button type="button" class="type-bar-open" data-type-bar="big" aria-label="${escapeHtml(`${text} ${count}`)}">${icon('tag')}<span>${count}</span></button>`
    : `<button type="button" class="type-bar-open" data-type-bar="open">${icon('tag')}<span>${escapeHtml(text)} <small>${count}</small></span></button><button type="button" class="iconbtn" data-type-bar="small" title="Make this small" aria-label="Make this small">${icon('close')}</button>`;
  if (bar._html !== html || bar.dataset.trip !== key) { bar._html = html; bar.dataset.trip = key; bar.innerHTML = html; }
}
function setTypeAskSmall(t, small) {
  saveQuietly(d => { const ev = d.events.find(e => e.id === t.event.id), l = packList(ev, t.start); if (!l?.typeAsk) return; l.typeAsk = { ...l.typeAsk }; if (small) l.typeAsk.small = true; else delete l.typeAsk.small; touch(ev); });
  syncTypeBar(viewTrip());
}
// What was added, all switched on; what she switches off stays a change for this trip only.
function openTypeAskDialog(eventId, start) {
  const ask = typeAskChanges(appData, tripOf(eventId), start); if (!ask) return null;
  const { type, added } = ask, onTrip = new Set(packList(tripOf(eventId), start).items.map(x => x.itemId).filter(id => appData.packItems.some(i => i.id === id)));
  const rows = list => `<div class="keep-list">${list.map(i => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-ask-item="${escapeHtml(i.id)}" checked><span>${escapeHtml(i.name)}</span></label>`).join('')}</div>`;
  const done = d => { const ev = d.events.find(e => e.id === eventId), l = packList(ev, start); if (l) { delete l.typeAsk; touch(ev); } return l; };
  const dialog = openFormDialog({
    title: type ? `Update ${type.name}?` : 'Save as a trip type?',
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `${type ? '' : `<div class="field">${sectionHead('Name')}<input type="text" class="field-input" data-field="type-name" aria-label="Trip type" placeholder="Like Camping"></div>`}
        <p class="field-hint" data-ask-hint></p>
        <div class="field">${sectionHead(type ? `Add to ${type.name}` : 'Added on this trip')}${rows(added)}</div>
        <button type="button" class="text-link type-ask-skip" data-ask-skip>${type ? 'Skip these changes' : 'Don’t save a trip type'}</button>`;
      const hint = () => { const left = [...body.querySelectorAll('[data-ask-item]:not(:checked)')].filter(x => onTrip.has(x.dataset.askItem)).length, n = onTrip.size - left;
        body.querySelector('[data-ask-hint]').textContent = type ? 'Switch off anything that’s only for this trip.' : `Your next trip of this type starts with the ${n === 1 ? '1 item' : `${n} items`} on this trip. Switch off anything that’s only for this trip.`; };
      body.addEventListener('change', hint); hint();
      body.addEventListener('click', e => { if (!e.target.closest('[data-ask-skip]')) return; saveQuietly(d => { done(d); }); dialog.close(); renderView(); });
    },
    onSave: () => {
      const body = dialog.panel, on = new Set([...body.querySelectorAll('[data-ask-item]:checked')].map(x => x.dataset.askItem)), off = new Set([...body.querySelectorAll('[data-ask-item]:not(:checked)')].map(x => x.dataset.askItem));
      if (type) {
        if (!on.size) { saveQuietly(d => { done(d); }); renderView(); return true; }
        const ok = commitChange(`Update ${type.name}`, d => {
          const k = d.tripTypes.find(x => x.id === type.id); if (!k) return;
          const more = added.filter(i => on.has(i.id)).map(i => i.id);
          touch(Object.assign(k, { itemIds: [...k.itemIds, ...more.filter(id => !k.itemIds.includes(id))] })); done(d);
        });
        if (ok) { renderView(); afterDialogClosed(() => showUndoToast(`${type.name} updated`)); }
        return ok;
      }
      const name = body.querySelector('[data-field=type-name]').value.trim();
      if (!name) throw Error('Give it a name, like Camping.');
      if (appData.tripTypes.some(k => packNameKey(k.name) === packNameKey(name))) throw Error(`${name} is already a trip type.`);
      const ok = commitChange('Add trip type', d => { const k = touch({ id: newId(), name, itemIds: [...onTrip].filter(id => !off.has(id)), learnedFrom: null, notes: [] }); d.tripTypes.push(k); done(d).typeId = k.id; });
      if (ok) { renderView(); afterDialogClosed(() => showUndoToast(`${name} saved`)); }
      return ok;
    }
  });
  return dialog;
}
function tripNotesTab(event, start) {
  const list = packList(event, start), type = list && appData.tripTypes.find(x => x.id === list.typeId);
  // Notes belong to a trip kind (her yes 2026-12-21 3:31 PM); a one-off trip says so.
  if (!type) return `<p class="cal-none">Pick a trip type to keep notes for next time.</p><button type="button" class="add-part" data-trip-action="edit-trip">${icon('edit')}<span>Pick a trip type</span></button>`;
  const notes = packNotes(type);
  return `<button type="button" class="add-part" data-trip-action="add-note">${icon('plus')}<span>${escapeHtml(`Add a note for ${type.name} trips`)}</span></button>
    <div class="trip-set-items">${notes.map(n => `<button type="button" class="trip-set-name trip-note" data-trip-note="${n.id}"><span>${escapeHtml(n.text)}</span><small>${escapeHtml([n.date ? `${eventDateText(n.date)}` : '', n.used === 'pack' ? 'on the packing list' : n.used ? 'made a job' : ''].filter(Boolean).join(' · '))}</small></button>`).join('')
    || '<p class="cal-none">No notes yet. After a trip, write what to change next time.</p>'}</div>`;
}

function handleTripsClick(event) {
  if (document.getElementById('view').dataset.view !== 'trip') return false;
  const el = s => event.target.closest(s), t = viewTrip();
  const go = el('[data-trip-open]'); if (go) { openTripFrom(go.dataset.tripOpen); return true; }
  const nav = el('[data-trip-nav]'); if (nav) { openTripTab(nav.dataset.tripNav); return true; }
  const master = el('[data-master-list]'); if (master) { openMasterList(master.dataset.masterList); return true; }
  const bag = el('[data-trip-bag]'); if (bag) { tripScreen.bag = bag.dataset.tripBag; renderView(); return true; }
  const fold = el('[data-trip-fold]'); if (fold) { const k = fold.dataset.tripFold; if (packNameKey(tripScreen.packSearch)) { toggleSearchFold(k); renderView(); return true; } tripScreen.openSec = tripScreen.openSec === k ? '' : k; renderView(); keepTopInView(document.querySelector(`#view [data-trip-fold="${CSS.escape(k)}"]`)?.closest('.pack-fold')); return true; }
  const rs = el('[data-trip-reset]'); if (rs) { resetTripRow(rs.dataset.tripReset); return true; }
  const un = el('[data-trip-units]'); if (un) { const id = un.dataset.tripUnits; if (!tripScreen.unitsOpen.delete(id)) tripScreen.unitsOpen.add(id); renderView(); return true; }
  const sf = el('[data-trip-setfold]'); if (sf) { const k = sf.dataset.tripSetfold; if (packNameKey(tripScreen.search)) { toggleSearchFold(k); renderView(); return true; } const was = tripScreen.setOpen.has(k); tripScreen.setOpen.clear(); tripScreen.orgMenu = ''; if (!was) { tripScreen.setOpen.add(k); } renderView(); keepTopInView(document.querySelector(`#tripPop [data-org-card="${CSS.escape(k)}"]`)); return true; }
  const bf = el('[data-trip-beforefold]'); if (bf) { const k = bf.dataset.tripBeforefold, wasOpen = !tripScreen.beforeFolded.has(k); tripScreen.beforeFolded = new Set(PREP_GROUPS.map(x => x[0])); if (!wasOpen) tripScreen.beforeFolded.delete(k); renderView(); return true; }
  const secAll = el('[data-trip-secall]');
  if (secAll && t && secAll.dataset.tripSecall.startsWith('prep:')) { prepGroupAll(t, secAll.dataset.tripSecall.slice(5)); return true; }
  if (secAll && t) { const key = secAll.dataset.tripSecall, mine = organizeRows(t.event, t.start).rows.filter(r => (r.sec || 'other') === key), ids = mine.map(r => r.id), isOn = id => !!mine.find(r => r.id === id).entry;
    const st = ids.map(isOn), n = st.filter(Boolean).length, pos = st.length && n === st.length ? 'on' : n === 0 ? 'off' : 'mixed';
    const store = tripScreen.tri[key] || (tripScreen.tri[key] = { v: null, ids: '', after: '' });
    if (store.v && (store.after !== JSON.stringify(st) || store.ids !== JSON.stringify(ids))) store.v = null;
    let next;
    if (pos === 'mixed') { store.v = st.slice(); next = st.map(() => true); }
    else if (pos === 'on') { if (!store.v) store.v = st.slice(); next = st.map(() => false); }
    else { next = store.v && store.v.some(Boolean) && store.v.some(v => !v) ? store.v.slice() : st.map(() => true); store.v = null; }
    const add = ids.filter((id, i) => next[i] && !st[i]), off = ids.filter((id, i) => !next[i] && st[i]);
    if (packChange(off.length && !add.length ? 'Remove from packing list' : 'Add to packing list', t.event.id, t.start, (d, ev, l) => { tripTakeOff(l, x => off.includes(x.itemId) || off.includes(`entry:${x.id}`)); tripPutOn(d, l, add); })) {
      store.ids = JSON.stringify(ids); store.after = JSON.stringify(next); renderView(); }
    return true; }
  const sn = el('[data-trip-secname]'); if (sn) { const sec = packSections(appData).find(x => x.id === sn.dataset.tripSecname); if (sec) openPackSectionDialog(sec, renderView); return true; }
  const entry = el('[data-trip-entry]');
  if (entry && t) { const en = packList(t.event, t.start)?.items.find(x => x.id === entry.dataset.tripEntry), it = en && appData.packItems.find(i => i.id === en.itemId);
    if (it) openPackItemDialog(it, null, renderView, { eventId: t.event.id, start: t.start, entryId: en.id, over: en.over || null }); else if (en) openPackCountDialog(t.event.id, t.start, en.id, renderView); return true; }
  const mi = el('[data-trip-master-item]');
  if (mi && t) { const it = appData.packItems.find(i => i.id === mi.dataset.tripMasterItem); if (it) openPackItemDialog(it, null, renderView, null, null, { eventId: t.event.id, start: t.start }); return true; }
  // Organize: subgroups fold, row menus, tick boxes and their bar, moves (her design 2026-12-21 4:43 PM).
  const om = el('[data-org-menu]'); if (om) { tripScreen.orgMenu = tripScreen.orgMenu === om.dataset.orgMenu ? '' : om.dataset.orgMenu; renderView(); return true; }
  const here = el('[data-org-pickhere]'); if (here) { const k = here.dataset.orgPickhere; if (tripScreen.orgSelect) { tripScreen.pickSecs?.add(k); tripScreen.orgMenu = ''; renderView(); } else setTripPicking(true, k); return true; }
  const opa = el('[data-org-pickall]'); if (opa) { opa.dataset.orgPickall.split(' ').filter(Boolean).forEach(id => opa.dataset.on ? tripScreen.picked.add(id) : tripScreen.picked.delete(id)); renderView(); return true; }
  const oa = el('[data-org-act]');
  if (oa && t) { const id = oa.dataset.orgId, act = oa.dataset.orgAct, r = organizeRows(t.event, t.start).all.find(x => x.id === id); if (!r) return true;
    if (act === 'org-edit') { tripScreen.orgMenu = ''; openOrganizeItem(t, r); }
    else if (act === 'org-up') orgKeep(t, id);
    else if (act === 'org-kinds') openPackBulkKinds([id], renderView);
    else if (act === 'org-every') { if (commitChange('Every trip', d => { const it = d.packItems.find(i => i.id === id); if (it) { it.always = true; touch(it); d.tripTypes.forEach(k => { if (!k.itemIds.includes(id)) touch(Object.assign(k, { itemIds: [...k.itemIds, id] })); }); } const ev = d.events.find(e => e.id === t.event.id), l = packList(ev, t.start); if (l && weatherFits(r.item, tripSeason(ev, t.start))) { tripPutOn(d, l, [id]); packAfter(d, ev, t.start, l); touch(ev); } })) { renderView(); showUndoToast(`${r.name} is on every trip now`); } }
    else if (act === 'org-delete') { tripScreen.orgMenu = ''; if (!r.only) packBulkDelete([id], renderView); else if (deleteTripOnly(t, [id.slice(6)])) { renderView(); showUndoToast(`${r.name} deleted`); } }
    else if (act === 'org-tomaster' && r.entry?.tripOnly) { if (packChange('Save to master packing list', t.event.id, t.start, (d, ev, l) => { const e = l.items.find(x => x.id === r.entry.id); if (e) tripOnlyToMaster(d, l, e); })) { tripScreen.orgMenu = ''; renderView(); showUndoToast(`${r.name} is on your master list now`); } }
    else if (act === 'org-saveover' && r.entry?.over && r.item) {
      if (commitChange('Save to master packing list', d => { const it = d.packItems.find(i => i.id === r.item.id), ev = d.events.find(e => e.id === t.event.id), e2 = packList(ev, t.start)?.items.find(x => x.id === r.entry.id);
        if (it && e2?.over) { Object.assign(it, e2.over); delete it.amount; touch(it); delete e2.over; e2.name = it.name; touch(ev); } })) { tripScreen.orgMenu = ''; tripScreen.packNote = `Changes to ${r.name} are saved to your master list.`; renderView(); } }
    return true; }
  const rm = el('[data-trip-remove]');
  if (rm && t) { const id = rm.dataset.tripRemove, en = packList(t.event, t.start)?.items.find(x => x.id === id), name = en ? (entryItem(appData, en)?.name || en.name) : '';
    if (packChange('Remove from packing list', t.event.id, t.start, (d, ev, list) => tripTakeOff(list, x => x.id === id))) showUndoToast(`${name} taken off this trip`); return true; }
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
  const prep = el('[data-trip-prep]'); if (prep && t) { const c = prep.closest('.prep-row')?.querySelector('[data-org-pick]'); if (c) { c.click(); return true; } openTripPrepDialog(t.event.id, prep.dataset.tripPrep, renderView, { master: true }); return true; }
  const note = el('[data-trip-note]'); if (note && t) { openPackNoteDialog(packList(t.event, t.start)?.typeId, note.dataset.tripNote, t.event.id, t.start, renderView); return true; }
  const btn = el('[data-trip-action]'); if (!btn) return false;
  switch (btn.dataset.tripAction) {
    case 'trips': openTripList(); break;
    case 'add-trip': addTripHere(); break;
    case 'note': if (t) { const typeId = packList(t.event, t.start)?.typeId; if (typeId) openPackNoteDialog(typeId, null, t.event.id, t.start, renderView); else openEventDialog(t.event, t.start, renderView); } break;
    case 'edit-trip': if (t) openEventDialog(t.event, t.start, renderView); break;
    case 'org-filter': if (orgFiltered()) { Object.assign(orgView, ORG_FILTER_DEFAULTS); renderView(); } else if (t) openOrgFilter(t); break;
    case 'org-filter-edit': if (t) openOrgFilter(t); break;
    case 'print': if (t) openPrintPack(t); break;
    case 'bag-filter': if (tripScreen.bag !== 'all') { tripScreen.bag = 'all'; renderView(); } else if (t) openBagFilter(t); break;
    case 'bag-edit': if (t) openBagFilter(t); break;
    case 'org-sections': openPackSectionsList(renderView); break;
    case 'org-clear': Object.assign(orgView, ORG_FILTER_DEFAULTS); renderView(); break;
    case 'org-hide': appStorage.write(ORG_HIDE_KEY, !appStorage.read(ORG_HIDE_KEY, false)); renderView(); break;
    case 'type-list': openMasterPackList(renderView, packList(t.event, t.start)?.typeId || null); break;
    case 'org-select': setTripPicking(!tripScreen.orgSelect); break;
    case 'job-hide': appStorage.write(JOB_HIDE_KEY, !appStorage.read(JOB_HIDE_KEY, false)); renderView(); break;
    case 'job-bulk-edit': if (t) openPrepBulkEdit(t.event.id, [...tripScreen.picked], renderView); break;
    case 'job-bulk-delete': if (t) { const ids = [...tripScreen.picked], one = tripJobs(t).find(x => x.id === ids[0]);
      if (deletePrepJobs(t.event.id, ids)) { tripScreen.picked.clear(); renderView(); showUndoToast(ids.length === 1 ? `${one.name} removed from every trip` : `${ids.length} jobs removed from every trip`); } } break;
    case 'org-bulk-kinds': openPackBulkKinds([...tripScreen.picked].filter(id => !id.startsWith('entry:')), renderView); break;
    case 'org-bulk-people': openPackBulkPeople([...tripScreen.picked].filter(id => !id.startsWith('entry:')), renderView); break;
    case 'org-bulk-edit': openPackBulkEdit([...tripScreen.picked].filter(id => !id.startsWith('entry:')), renderView, t ? { eventId: t.event.id, start: t.start } : null); break;
    case 'org-bulk-delete': {
      // Items only on this trip (her 7:31 PM screenshot: Delete did nothing for them) come off the trip; master items are deleted.
      const all = [...tripScreen.picked], ids = all.filter(id => !id.startsWith('entry:')), only = all.filter(id => id.startsWith('entry:')).map(id => id.slice(6));
      if (only.length && t && !ids.length) { if (deleteTripOnly(t, only)) { tripScreen.picked.clear(); renderView(); showUndoToast(`${only.length === 1 ? '1 item' : `${only.length} items`} deleted`); } }
      else if (only.length && t) { const set = new Set(ids), n = ids.length + only.length;
        if (packChange(`Delete ${n} packing items`, t.event.id, t.start, (d, ev, list) => { list.items = list.items.filter(x => !only.includes(x.id)); if (list.off) list.off = list.off.filter(x => !only.includes(x.id)); d.packItems = d.packItems.filter(i => !set.has(i.id)); dropFromLivePackLists(d, set); d.tripTypes.forEach(k => { if (k.itemIds.some(id => set.has(id))) touch(Object.assign(k, { itemIds: k.itemIds.filter(id => !set.has(id)) })); }); })) { tripScreen.picked.clear(); renderView(); showUndoToast(`${n} items deleted`); } }
      else packBulkDelete(ids, () => { tripScreen.picked.clear(); renderView(); });
    } break;
    case 'add-prep': if (t) tripAddPrep(t); break;
    case 'add-note': if (t) openPackNoteDialog(packList(t.event, t.start)?.typeId, null, t.event.id, t.start, renderView); break;
    default: return false;
  }
  return true;
}
// One section open at a time: closing the one above makes the page shorter, so the opened card could end up above the
// screen (her note 2026-12-21 7:10 PM). Scroll its heading to just under the top bar when it isn't in view.
function keepTopInView(card) {
  if (!card) return;
  const box = card.closest('.trip-pop-body');
  if (box) { const head = box.querySelector('.trip-title-row').getBoundingClientRect().bottom, top = card.getBoundingClientRect().top, r = box.getBoundingClientRect(); if (top < head || top > r.top + r.height / 2) box.scrollBy(0, top - head - 8); return; }
  const bar = Math.max(testBannerHeight(), document.getElementById('topActions')?.getBoundingClientRect().bottom || 0), top = card.getBoundingClientRect().top;
  if (top < bar || top > window.innerHeight * 0.5) window.scrollBy(0, top - bar - 8);
}
// The tabs at the top replace each other in history (like Tasks'), so Back leaves packing. Master list is a step of its own
// (via: opened from Pack), so its X steps back like the phone's Back.
// Picking several is a step of its own (viewParams.picking), so Back ends it before closing the pop-up (S118).
function setTripPicking(on, sec = null) {
  if (on === !!viewParams?.picking) return;
  tripScreen.pickSecs = on && sec ? new Set([sec]) : null; tripScreen.picked.clear(); tripScreen.orgMenu = '';
  if (on) showView('trip', { params: { ...viewParams, picking: true } }); else history.back();
}
function openTripTab(tab) {
  const from = tripTab(); if (tab === from) return;
  const { via, picking, ...rest } = viewParams || {};
  if (TRIP_POPS[from] && via === TRIP_POPS[from]) { history.go(picking ? -2 : -1); return; }
  if (picking) { window.addEventListener('popstate', () => openTripTab(tab), { once: true }); history.back(); return; }   // opened straight, not from Pack
  if (TRIP_POPS[tab]) { Object.assign(tripScreen, { orgMenu: '', search: '' }); tripScreen.setOpen.clear(); showView('trip', { params: { ...rest, tab, via: TRIP_POPS[tab] } }); }
  else showView('trip', { params: { ...rest, tab }, replace: true });
}
function handleTripsChange(event) {
  const tick = event.target.closest('[data-trip-tick]'); if (tick) { tickTripRow(tick.dataset.tripTick); return true; }
  const pick = event.target.closest('[data-org-pick]'); if (pick) { pick.checked ? tripScreen.picked.add(pick.dataset.orgPick) : tripScreen.picked.delete(pick.dataset.orgPick); renderView(); return true; }
  const has = event.target.closest('[data-trip-has]'); if (has) { const t = viewTrip(); tripScreen.packNote = ''; if (t) setOnTrip(t, [has.dataset.tripHas], has.checked); return true; }
  const job = event.target.closest('[data-prep-tick]'); if (job) { const t = viewTrip(); if (t) setPrepDone(`${t.event.id}|${job.dataset.prepTick}|${t.start}`, job.checked); return true; }
  const on = event.target.closest('[data-trip-prep-on]'); if (on) { const t = viewTrip(); if (t) { tripScreen.flipped.add(on.dataset.tripPrepOn); tripScreen.masterNote = ''; setTripPrepOn(t.event.id, on.dataset.tripPrepOn, on.checked); } return true; }
  return false;
}
function handleTripsInput(event) {
  const s = event.target.closest('[data-action-input=trip-org-search], [data-action-input=trip-pack-search]');
  if (s) { const which = s.dataset.actionInput; tripScreen[which === 'trip-pack-search' ? 'packSearch' : 'search'] = s.value; const pos = s.selectionStart; renderView();
    if (event.isTrusted) { const again = document.querySelector(`[data-action-input=${which}]`); if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (_) {} } }   // the big X blurs instead
    return true; }
  return false;
}
