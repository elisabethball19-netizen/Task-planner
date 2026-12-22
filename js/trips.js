/* Packing pages (O19, redesigned 2026-12-21 2:44-3:31 PM, her design in thread 'Plan shared calendar and trips home':
   work like Meal Rotation's shopping). The suitcase opens Pack for the next trip; while packing, the bottom bar is
   Pack / Organize / Prep / Notes and the suitcase becomes a house back to tasks. Pack = ticking (like the Shopping
   list); Organize = what's on this trip (like Edit groceries: a switch means on this trip, the master list button keeps
   a change for the trip's kind); Prep = the trip's jobs (switches, ticked on Today); Notes = the kind's notes.
   Trip details (dates, kind, weather, who's going, Start from another trip) live in the trip's window in Plan ahead
   (tripFiltersHtml below, inside openEventDialog in js/calendar.js). One view 'trip' (js/app.js) with viewParams
   { eventId, start, tab }; each tab is a history step. The data and windows are the packing ones (js/packing.js). */
const TRIP_TABS = [['pack', 'Pack', 'suitcase'], ['organize', 'Organize', 'listCheck'], ['prep', 'Prep', 'tickBox'], ['notes', 'Notes', 'note']];
// Screen state only (not saved): which sections are folded, the bag shown, the Packing tab's search.
const tripScreen = { folded: new Set(), setOpen: new Set(), beforeFolded: new Set(), bag: 'all', search: '', key: '', flipped: new Set(), masterNote: '', packNote: '', tri: {}, openSec: null, beforeSet: false, shown: new Set(), addq: '' };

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
function openTripPage(eventId, start = null, { replace = false, tab = 'pack' } = {}) {
  const e = eventId && tripOf(eventId);
  if (e) start = start || tripStartFor(e, todayString());
  if (settingsOpen()) closeSettings();
  showView('trip', { params: e ? { eventId, start, tab } : { tab }, replace });
}
// The suitcase: Pack for the trip under way or coming next (none: a note to add one in Plan ahead).
function openPacking() { seedPackStartersIfEmpty(); const next = packHubTrips(appData)[0]; openTripPage(next?.event.id || null, next?.start || null); }
function tripTab() { const t = viewParams?.tab; return TRIP_TABS.some(x => x[0] === t) ? t : 'pack'; }
function tripTabNav() { return TRIP_TABS.map(([k, label, ic]) => `<button type="button" class="nav-btn${k === tripTab() ? ' current-view' : ''}" data-trip-nav="${k}" aria-label="${label}"${k === tripTab() ? ' aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></button>`).join(''); }
function renderTripPage(main) {
  const t = viewTrip();
  if (!t) { main.innerHTML = tripTitle('Packing') + `<p class="empty-note">${viewParams?.eventId ? 'This trip is gone.' : 'No trips coming up.'}</p><p class="field-hint">Add a trip in Plan ahead, on This Week.</p><button type="button" class="add-part" data-trip-action="plan-ahead">${icon('week')}<span>Plan ahead</span></button>`; return; }
  tripScreenFor(t.event, t.start);
  const tab = tripTab();
  if (tab === 'organize') renderTripOrganize(main, t); else if (tab === 'prep') renderTripPrep(main, t); else if (tab === 'notes') renderTripNotes(main, t); else renderTrip(main);
  // The trip's length decides the daily items: asked once for this length.
  const k = `${packKey(t.event, t.start)}:${tripDays(t.event)}`;
  if ((tab === 'pack' || tab === 'organize') && dailyAsked !== k && packAskDaily(appData, t.event, t.start)) { dailyAsked = k; setTimeout(() => openPackDailyDialog(t.event.id, t.start, renderView), 0); }
}
// The trip (and its occurrence) the open page shows, or null when it has gone (deleted, or Undo took it back).
function viewTrip() { const p = viewParams || {}, e = p.eventId && tripOf(p.eventId); return e ? { event: e, start: p.start || tripStartFor(e, todayString()), p } : null; }
function tripScreenFor(event, start) { const k = packKey(event, start); if (tripScreen.key !== k) Object.assign(tripScreen, { folded: new Set(), setOpen: new Set(), beforeFolded: new Set(), bag: 'all', search: '', key: k, flipped: new Set(), masterNote: '', packNote: '', tri: {}, openSec: null, beforeSet: false, shown: new Set(), addq: '' }); }
// Her mockups 2026-12-21: no back chevron while packing (the bottom bar and the house replace it).
const tripTitle = (text, tools = '', sub = '') => `<div class="page-title-row trip-title-row"><h2 class="view-page-title" tabindex="-1">${escapeHtml(text)}</h2>${tools}</div>${sub ? `<p class="trip-dates">${escapeHtml(sub)}</p>` : ''}`;

/* Pack (doing): the trip's name, whose bag, then the list in folding sections. Her marked-up screenshot 2026-12-21
   3:15 PM: no dates line and no Switch to box (other trips open from their suitcase in Plan ahead). A tap anywhere on a
   row packs it (or one more of a counted item; a full row empties); Undo puts it back. After the trip: Add a note. */
function renderTrip(main) {
  const t = viewTrip(); if (!t) { main.innerHTML = tripTitle('Trip') + '<p class="empty-note">This trip is gone.</p>'; return; }
  const { event, start } = t, today = todayString(), end = tripEndOf(event, start); tripScreenFor(event, start);
  const list = packList(event, start), going = packGoing(appData, list), people = peopleList(appData);
  if (tripScreen.bag !== 'all' && tripScreen.bag !== 'shared' && !going.includes(tripScreen.bag)) tripScreen.bag = 'all';
  const rows = packRows(appData, event, start, tripScreen.bag), sections = packSections(appData);
  let html = tripTitle(event.name);
  if (today > end) html += `<button type="button" class="welcome-primary trip-note-btn" data-trip-action="note">Add a note for next time</button><p class="field-hint trip-note-hint">${escapeHtml(tripKindName(appData, event, start) ? `Like “we needed more covers”. Your next ${tripKindName(appData, event, start)} trip shows it while you set up.` : 'Like “we needed more covers”. Pick a trip kind in the trip’s window in Plan ahead to keep notes for next time.')}</p>`;
  if (people.length && list?.items.length && going.length > 1) html += `<div class="quick-choices pack-people trip-bags">${[['all', 'Everyone'], ...going.map(id => [id, personName(appData, id)]), ['shared', 'Shared']]
    .map(([v, txt]) => `<button type="button" class="week-nudge" data-trip-bag="${escapeHtml(v)}" aria-pressed="${tripScreen.bag === v}">${escapeHtml(txt)}</button>`).join('')}</div>`;
  if (!list?.items.length) {
    html += `<p class="empty-note">Nothing to pack yet.</p><button type="button" class="add-part" data-trip-nav="organize">${icon('plus')}<span>Choose what to pack</span></button>`;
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

let dailyAsked = '';
const tripSetRow = (action, label, value) => `<button type="button" class="trip-set-row" data-trip-action="${action}"><span>${escapeHtml(label)}</span><span class="trip-set-value">${escapeHtml(value)}</span></button>`;

/* Create packing list, in the trip's window in Plan ahead (her design 2026-12-21 2:58-3:31 PM): a heading, a line on
   what it does, then four choices that look alike (the app's dropdown): Start from another trip first, so no one fills
   in the rest before seeing it, then Trip kind, Weather and Who's going. Saved with the trip (applyTripFilters). */
function tripPackDraft(event, start) { const l = event && start ? packList(event, start) : null; return { eventId: event?.id || null, start: start || null, from: null, typeId: l?.typeId || '', weather: l?.weather || '', people: l?.people ? [...l.people] : null }; }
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
  const field = (title, html, tools = '') => `<div class="field"><div class="cal-section-head"><span class="cal-section-title">${escapeHtml(title)}</span>${tools}</div>${html}</div>`;
  const pencil = type && !type.starter ? `<button type="button" class="iconbtn cal-head-add" data-pack-filter="edit-kind" title="${escapeHtml(`Edit ${type.name}`)}" aria-label="${escapeHtml(`Edit ${type.name}`)}">${icon('edit')}</button>` : '';
  const pick = (f, v, text, label) => pickerButton(f, v, text, label).replace('<button', '<button data-pack-filter="1"');
  return `<div class="trip-filters"><h3 class="trip-filters-title">Create packing list</h3>
    <p class="field-hint" data-pack-filters-tip>Pick these and the app fills in your list. It remembers what you pack for each kind of trip. A one-off trip can skip them.</p>
    ${field('Start from another trip', pick('pack-from', from?.value || '', from ? from.label : 'Don’t copy', 'Start from another trip'))}
    ${field('Trip kind', pick('pack-kind', type?.id || '', type ? type.name : 'No kind', 'Trip kind'), pencil)}
    ${field('Weather', pick('pack-weather', w, p.weather ? wName : `${wName} (guessed from the dates)`, 'Weather'))}
    ${people.length ? field('Who’s going', pick('pack-who', '', going.length === people.length ? 'Everyone' : going.length ? going.map(x => x.name).join(', ') : 'Nobody picked', 'Who’s going')) : ''}</div>`;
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
    const cd = openChoiceDialog({ title: 'Trip kind', search: kinds.length > 8, value: p.typeId, choices: [{ value: '', label: 'No kind' }, ...kinds], onPick: v => { p.typeId = v; redraw(); } });
    // A + at the top right, like Edit groups (her marked-up screenshot 2026-12-21 12:46 PM); the new kind is picked.
    const add = document.createElement('button'); add.type = 'button'; add.className = 'iconbtn group-pick-add'; add.title = 'New trip kind'; add.setAttribute('aria-label', 'New trip kind'); add.innerHTML = icon('plus');
    add.onclick = () => openTripTypeDialog(null, typeId => { if (!typeId) return; p.typeId = typeId; redraw(); afterDialogClosed(() => cd.close()); });
    cd.panel.closest('.form-dialog-panel').append(add);
  } else if (f === 'edit-kind') {
    const k = appData.tripTypes.find(x => x.id === p.typeId); if (k) openTripTypeDialog(k, () => redraw());
  } else if (f === 'pack-weather') {
    const start = draft.repeat === 'none' || !p.start ? draft.date : p.start, guess = weatherGuess(start), names = { cold: 'Cold', warm: 'Warm', both: 'Cold and warm' };
    openChoiceDialog({ title: 'Weather', value: p.weather || guess, choices: ['cold', 'warm', 'both'].map(v => ({ value: v, label: v === guess ? `${names[v]} (guessed from the dates)` : names[v] })), onPick: v => { p.weather = v === guess ? '' : v; redraw(); } });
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

/* Organize (her design 2026-12-21, like Meal Rotation's Edit groceries): Daily items at the top, then the trip kind's
   items and whatever is on this trip, in folding sections (one open at a time), each with a switch (on = on this trip).
   A row that now differs from the kind (on but not one of its items, or one of its items switched off) or was changed
   for this trip gets the master list button: a tap keeps it for every trip of that kind. Add an item at the bottom. */
function organizeRows(event, start) {
  const list = packList(event, start), type = list && appData.tripTypes.find(x => x.id === list.typeId), onTrip = new Map((list?.items || []).map(e => [e.itemId, e]));
  const order = new Map(packSections(appData).map((s, i) => [s.id, i])), ids = new Set([...(list?.items || []).map(e => e.itemId), ...(type?.itemIds || []), ...appData.packItems.filter(i => i.always).map(i => i.id), ...tripScreen.shown]);
  const rows = appData.packItems.filter(i => ids.has(i.id)).map(item => { const entry = onTrip.get(item.id) || null; return { id: item.id, item, entry, name: entry ? (entryItem(appData, entry)?.name || item.name) : item.name, sec: order.has(item.sectionId) ? item.sectionId : null }; })
    .concat((list?.items || []).filter(e => !appData.packItems.some(i => i.id === e.itemId)).map(e => ({ id: `entry:${e.id}`, item: null, entry: e, name: e.name, sec: null })));
  return { list, type, rows, order };
}
function organizeKindDiff(event, start, type, row) {
  if (!type || !row.item || row.item.always || type.learnedFrom === packKey(event, start)) return '';
  const inKind = type.itemIds.includes(row.item.id);
  return row.entry && !inKind ? 'add' : !row.entry && inKind && weatherFits(row.item, tripWeather(event, start)) ? 'remove' : '';
}
function renderTripOrganize(main, { event, start }) {
  const { list, type, rows, order } = organizeRows(event, start), daily = packDailyNames(appData, event, start);
  let html = tripTitle('Organize', '', [event.name, type?.name].filter(Boolean).join(' · '));
  if (daily.length) html += `<div class="trip-set-rows">${tripSetRow('daily', 'Daily items', `${list?.daily ?? 1} of each`)}</div>`;
  html += `<p class="field-hint" data-organize-tip>${escapeHtml(type ? `Switch on what goes on this trip. Tap the master list button to keep a change for every ${type.name} trip.` : 'Switch on what goes on this trip. Add items at the bottom.')}</p>
    ${tripScreen.packNote ? `<p class="field-hint trip-master-note" role="status">${escapeHtml(tripScreen.packNote)}</p>` : ''}`;
  if (!rows.length) html += `<p class="cal-none">${escapeHtml(type ? `No ${type.name} items yet. Add what you’ll take below.` : 'Nothing on this trip yet. Add what you’ll take below, or pick a trip kind in the trip’s window in Plan ahead.')}</p>`;
  const bySec = new Map();
  for (const r of rows) { if (!bySec.has(r.sec)) bySec.set(r.sec, []); bySec.get(r.sec).push(r); }
  const secs = [...bySec.keys()].sort((a, b) => (order.get(a) ?? 1e6) - (order.get(b) ?? 1e6));
  for (const sec of secs) {
    const items = bySec.get(sec).sort((a, b) => a.name.localeCompare(b.name)), key = sec || 'other', name = sec ? packSectionName(appData, sec) : 'Other';
    const open = tripScreen.setOpen.has(key), label = `${open ? 'Close' : 'Open'} ${escapeHtml(name)}`, on = items.filter(r => r.entry).length;
    html += `<div class="pack-fold"><div class="pack-fold-head" aria-expanded="${open}">
      <button type="button" class="pack-fold-chevbtn" data-trip-setfold="${key}" aria-expanded="${open}" aria-label="${label}" tabindex="-1"><span class="pack-fold-chevron">${icon('chevronRight')}</span></button>
      <button type="button" class="pack-fold-toggle" data-trip-setfold="${key}" aria-expanded="${open}" aria-label="${label}"><span class="pack-fold-name">${escapeHtml(name)}</span><span class="pack-fold-count">${on} of ${items.length} on</span></button>
      ${open ? `<span class="trip-sec-pair">${sec ? `<button type="button" class="iconbtn trip-sec-rename" data-trip-secname="${escapeHtml(sec)}" title="Rename ${escapeHtml(name)}" aria-label="Rename ${escapeHtml(name)}">${icon('edit')}</button>` : ''}${triSwitchHtml(key, on, items.length, name)}</span>` : ''}</div>
      ${open ? `<div class="trip-set-items">${items.map(r => {
        const { item, entry, name: nm } = r, eff = entry && item ? entryItem(appData, entry) : item;
        const note = [eff ? itemNote(appData, eff) : '', entry && entry.count != null ? `this trip: ${packNeed(appData, event, entry, list)}` : '', entry?.over ? 'changed for this trip' : ''].filter(Boolean).join(' · ');
        const diff = organizeKindDiff(event, start, type, r), over = !!(entry?.over && item);
        const what = diff === 'add' ? `Put ${nm} on every ${type.name} trip` : diff === 'remove' ? `Take ${nm} off your ${type.name} items` : `Save ${nm}'s changes to your master list`;
        const btn = diff || over ? `<button type="button" class="iconbtn trip-prep-master" data-trip-item-master="${escapeHtml(r.id)}" title="${escapeHtml(what)}" aria-label="${escapeHtml(what)}">${MASTER_LIST_SVG}</button>` : '';
        return `<div class="switch-option trip-prep trip-set-item${entry ? '' : ' is-off'}"><input type="checkbox" class="preference-switch" role="switch" data-trip-has="${escapeHtml(r.id)}"${entry ? ' checked' : ''} aria-label="${escapeHtml(`On this trip: ${nm}`)}"><button type="button" class="trip-set-name" ${entry ? `data-trip-entry="${escapeHtml(entry.id)}"` : `data-trip-master-item="${escapeHtml(item.id)}"`} aria-label="${escapeHtml(`Edit ${nm}`)}"><span>${escapeHtml(nm)}</span>${note ? `<small>${escapeHtml(note)}</small>` : ''}</button>${btn}</div>`;
      }).join('')}</div>` : ''}</div>`;
  }
  // Add an item: matching master items show as you type (one tap puts it on); Add makes a new one.
  const q = packNameKey(tripScreen.addq), shownIds = new Set(rows.filter(r => r.entry).map(r => r.id));
  const hits = q ? appData.packItems.filter(i => !shownIds.has(i.id) && packNameKey(i.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 6) : [];
  html += `<div class="trip-add-line"><input type="text" class="field-input" data-trip-addq placeholder="Add an item" aria-label="Add an item" autocomplete="off" value="${escapeHtml(tripScreen.addq)}"><button type="button" class="week-nudge trip-add-btn" data-trip-action="add-typed">Add</button></div>
    ${hits.length ? `<div class="trip-add-hits">${hits.map(i => `<button type="button" class="trip-add-hit" data-trip-suggest="${escapeHtml(i.id)}">${icon('plus')}<span>${escapeHtml(i.name)}</span><small>${escapeHtml(packSectionName(appData, order.has(i.sectionId) ? i.sectionId : null))}</small></button>`).join('')}</div>` : ''}
    <button type="button" class="text-link" data-master-list="packing">Master packing list (${appData.packItems.length})</button>`;
  main.innerHTML = html; main._tips = null;
  dismissibleTip(main, main.querySelector('[data-organize-tip]'), 'trip-organize'); main.querySelector('.tip-restore')?.remove();
}
function renderTripPrep(main, { event, start }) {
  main.innerHTML = tripTitle('Prep', '', `${event.name} · jobs show on Today before you leave`) + tripBeforeTab(event, start);
}
function renderTripNotes(main, { event, start }) {
  const type = appData.tripTypes.find(x => x.id === packList(event, start)?.typeId);
  main.innerHTML = tripTitle('Notes', '', type ? `For every ${type.name} trip` : event.name) + tripNotesTab(event, start);
}
/* Section headings (her ask 2026-12-21 9:58 AM, like Meal Rotation's Master grocery list, grocery.js catHeader): while a
   section is open, a pencil (rename) and an all on / off switch (state.js createTriToggle: on, off, or a middle dot when
   some are on; mixed -> all on, on -> all off, off -> back to the mix it had). */
function triSwitchHtml(key, on, n, name) {
  const pos = n && on === n ? 'on' : on === 0 ? 'off' : 'mixed';
  const body = pos === 'on' ? '<rect x="1" y="1" width="38" height="21" rx="10.5" fill="#3f7a5c" stroke="#33634a"/><circle cx="29" cy="11.5" r="8" fill="#fff"/>'
    : pos === 'off' ? '<rect x="1" y="1" width="38" height="21" rx="10.5" fill="#c4cbd1" stroke="#8c969f"/><circle cx="11" cy="11.5" r="8" fill="#fff"/>'
    : '<rect x="1" y="1" width="38" height="21" rx="10.5" fill="#c4cbd1" stroke="#8c969f"/><circle cx="20" cy="11.5" r="8" fill="#3f7a5c" stroke="#fff" stroke-width="1.5"/>';
  return `<button type="button" class="trip-sec-all" data-trip-secall="${escapeHtml(key)}" data-state="${pos}" role="switch" aria-checked="${pos === 'on' ? 'true' : pos === 'off' ? 'false' : 'mixed'}" title="Turn all ${escapeHtml(name)} on or off" aria-label="Turn all ${escapeHtml(name)} on or off"><svg viewBox="0 0 40 23" width="34" height="20" aria-hidden="true">${body}</svg></button>`;
}
// Meal Rotation's master list button (list-check icon), on Organize and Prep rows.
const MASTER_LIST_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/></svg>';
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
  // Notes belong to a trip kind (her yes 2026-12-21 3:31 PM); a one-off trip says so.
  if (!type) return `<p class="cal-none">Pick a trip kind to keep notes for next time.</p><button type="button" class="add-part" data-trip-action="edit-trip">${icon('edit')}<span>Pick a trip kind</span></button>`;
  const notes = packNotes(type);
  return `<button type="button" class="add-part" data-trip-action="add-note">${icon('plus')}<span>${escapeHtml(`Add a note for ${type.name} trips`)}</span></button>
    <div class="trip-set-items">${notes.map(n => `<button type="button" class="trip-set-name trip-note" data-trip-note="${n.id}"><span>${escapeHtml(n.text)}</span><small>${escapeHtml([n.date ? `${eventDateText(n.date)} ${parseDate(n.date).getFullYear()}` : '', n.used === 'pack' ? 'on the packing list' : n.used ? 'made a job' : ''].filter(Boolean).join(' · '))}</small></button>`).join('')
    || '<p class="cal-none">No notes yet. After a trip, write what to change next time.</p>'}</div>`;
}

function handleTripsClick(event) {
  const main = document.getElementById('view'); if (main.dataset.view !== 'trip') return false;
  const el = s => event.target.closest(s), t = viewTrip();
  const nav = el('[data-trip-nav]'); if (nav) { openTripTab(nav.dataset.tripNav); return true; }
  const master = el('[data-master-list]'); if (master) { openMasterList(master.dataset.masterList); return true; }
  const bag = el('[data-trip-bag]'); if (bag) { tripScreen.bag = bag.dataset.tripBag; renderView(); return true; }
  const fold = el('[data-trip-fold]'); if (fold) { const k = fold.dataset.tripFold; tripScreen.openSec = tripScreen.openSec === k ? '' : k; renderView(); return true; }
  const sf = el('[data-trip-setfold]'); if (sf) { const k = sf.dataset.tripSetfold, was = tripScreen.setOpen.has(k); tripScreen.setOpen.clear(); if (!was) tripScreen.setOpen.add(k); renderView(); return true; }
  const bf = el('[data-trip-beforefold]'); if (bf) { const k = bf.dataset.tripBeforefold, wasOpen = !tripScreen.beforeFolded.has(k); tripScreen.beforeFolded = new Set(['far', 'week', 'near']); if (!wasOpen) tripScreen.beforeFolded.delete(k); renderView(); return true; }
  const sug = el('[data-trip-suggest]'); if (sug && t) { const id = sug.dataset.tripSuggest, it = appData.packItems.find(i => i.id === id); tripScreen.addq = ''; tripScreen.packNote = '';
    if (it && setOnTrip(t, [id], true)) { const k = (packSections(appData).some(x => x.id === it.sectionId) ? it.sectionId : null) || 'other'; tripScreen.setOpen = new Set([k]); renderView(); showUndoToast(`${it.name} added`); } return true; }
  const secAll = el('[data-trip-secall]');
  if (secAll && t) { const key = secAll.dataset.tripSecall, { list, rows } = organizeRows(t.event, t.start);
    const ids = rows.filter(r => (r.sec || 'other') === key).map(r => r.id);
    const isOn = id => id.startsWith('entry:') ? !!list?.items.some(x => x.id === id.slice(6)) : !!list?.items.some(x => x.itemId === id);
    const st = ids.map(isOn), n = st.filter(Boolean).length, pos = st.length && n === st.length ? 'on' : n === 0 ? 'off' : 'mixed';
    const store = tripScreen.tri[key] || (tripScreen.tri[key] = { v: null, ids: '', after: '' });
    if (store.v && (store.after !== JSON.stringify(st) || store.ids !== JSON.stringify(ids))) store.v = null;
    let next;
    if (pos === 'mixed') { store.v = st.slice(); next = st.map(() => true); }
    else if (pos === 'on') { if (!store.v) store.v = st.slice(); next = st.map(() => false); }
    else { next = store.v && store.v.some(Boolean) && store.v.some(v => !v) ? store.v.slice() : st.map(() => true); store.v = null; }
    const add = ids.filter((id, i) => next[i] && !st[i] && !id.startsWith('entry:')), off = ids.filter((id, i) => !next[i] && st[i]);
    const masterOff = off.filter(id => !id.startsWith('entry:')), only = off.filter(id => id.startsWith('entry:')).map(id => id.slice(6));
    for (const id of masterOff) tripScreen.shown.add(id);   // switched off, it stays in view
    if (packChange(off.length && !add.length ? 'Remove from packing list' : 'Add to packing list', t.event.id, t.start, (d, ev, l) => { addToTripList(d, l, add); l.items = l.items.filter(x => !masterOff.includes(x.itemId) && !only.includes(x.id)); })) {
      store.ids = JSON.stringify(ids); store.after = JSON.stringify(ids.map((id, i) => next[i] && (st[i] || !id.startsWith('entry:')))); renderView(); }
    return true; }
  const sn = el('[data-trip-secname]'); if (sn) { const sec = packSections(appData).find(x => x.id === sn.dataset.tripSecname); if (sec) openPackSectionDialog(sec, renderView); return true; }
  const entry = el('[data-trip-entry]');
  if (entry && t) { const en = packList(t.event, t.start)?.items.find(x => x.id === entry.dataset.tripEntry), it = en && appData.packItems.find(i => i.id === en.itemId);
    if (it) openPackItemDialog(it, null, renderView, { eventId: t.event.id, start: t.start, entryId: en.id, over: en.over || null }); else if (en) openPackCountDialog(t.event.id, t.start, en.id, renderView); return true; }
  const mi = el('[data-trip-master-item]');
  if (mi && t) { const it = appData.packItems.find(i => i.id === mi.dataset.tripMasterItem); if (it) openPackItemDialog(it, null, renderView, null, null, { eventId: t.event.id, start: t.start }); return true; }
  // The master list button on an Organize row: keeps the row's state for every trip of this kind (on: one of its items;
  // off: not any more) and saves changes made for this trip to the master item, in one Undo step.
  const im = el('[data-trip-item-master]');
  if (im && t) { const id = im.dataset.tripItemMaster, { type, rows } = organizeRows(t.event, t.start), r = rows.find(x => x.id === id); if (!r) return true;
    const diff = organizeKindDiff(t.event, t.start, type, r), en = r.entry, name = r.name;
    if (commitChange(diff ? `Save to ${type.name}` : 'Save to master packing list', d => {
      if (diff) { const k = d.tripTypes.find(x => x.id === type.id); if (k) touch(Object.assign(k, { itemIds: diff === 'add' ? [...k.itemIds, r.item.id] : k.itemIds.filter(x => x !== r.item.id) })); }
      if (en?.over && r.item) { const it = d.packItems.find(i => i.id === r.item.id), ev = d.events.find(e => e.id === t.event.id), e2 = packList(ev, t.start)?.items.find(x => x.id === en.id);
        if (it && e2?.over) { Object.assign(it, e2.over); delete it.amount; touch(it); delete e2.over; e2.name = it.name; touch(ev); } }
    })) { tripScreen.packNote = diff === 'add' ? `${name} is now on every ${type.name} trip.` : diff === 'remove' ? `${name} is off your ${type.name} items now.` : `${name}'s changes are saved to your master list.`; renderView(); }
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
    case 'plan-ahead': leaveTripPages(); setTimeout(() => openPlanAhead(), 0); break;
    case 'note': if (t) { const typeId = packList(t.event, t.start)?.typeId; if (typeId) openPackNoteDialog(typeId, null, t.event.id, t.start, renderView); else openEventDialog(t.event, t.start, renderView); } break;
    case 'edit-trip': if (t) openEventDialog(t.event, t.start, renderView); break;
    case 'daily': if (t) openPackDailyDialog(t.event.id, t.start, renderView); break;
    case 'add-typed': if (t) { const box = document.querySelector('[data-trip-addq]'), name = (box?.value || '').trim(); if (!name) { box?.focus(); break; }
      const it = findPackItemByName(appData, name); tripScreen.addq = '';
      if (it) { if (setOnTrip(t, [it.id], true)) { renderView(); showUndoToast(`${it.name} added`); } }
      else openPackAddDialog(t.event.id, t.start, name, renderView); } break;
    case 'add-prep': if (t) { const n0 = (t.event.extraPrep || []).length; openTripPrepDialog(t.event.id, null, () => {
      // The new job's group opens, so she sees what she added.
      const ev = tripOf(t.event.id), job = (ev?.extraPrep || []).length > n0 ? ev.extraPrep.at(-1) : null;
      if (job) { const d = Math.max(0, Number(job.daysBefore) || 0), g = d > 7 ? 'far' : d >= 2 ? 'week' : 'near'; tripScreen.beforeFolded = new Set(['far', 'week', 'near'].filter(k => k !== g)); }
      renderView(); }); } break;
    case 'add-note': if (t) openPackNoteDialog(packList(t.event, t.start)?.typeId, null, t.event.id, t.start, renderView); break;
    default: return false;
  }
  return true;
}
// A bottom-bar tab: a history step, so Back goes to the tab before (and then out of packing).
function openTripTab(tab) { if (tab === tripTab()) return; showView('trip', { params: { ...(viewParams || {}), tab } }); }
function handleTripsChange(event) {
  const tick = event.target.closest('[data-trip-tick]'); if (tick) { tickTripRow(tick.dataset.tripTick); return true; }
  const has = event.target.closest('[data-trip-has]'); if (has) { const t = viewTrip(); tripScreen.packNote = ''; if (!has.checked) tripScreen.shown.add(has.dataset.tripHas); if (t) setOnTrip(t, [has.dataset.tripHas], has.checked); return true; }
  const on = event.target.closest('[data-trip-prep-on]'); if (on) { const t = viewTrip(); if (t) { tripScreen.flipped.add(on.dataset.tripPrepOn); tripScreen.masterNote = ''; setTripPrepOn(t.event.id, on.dataset.tripPrepOn, on.checked); } return true; }
  return false;
}
function handleTripsInput(event) {
  const box = event.target.closest('[data-trip-addq]'); if (!box) return false;
  tripScreen.addq = box.value; const pos = box.selectionStart; renderView();
  const again = document.querySelector('[data-trip-addq]'); if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (_) {} }
  return true;
}
// Enter in Add an item adds it, like the Add button.
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('#view [data-trip-addq]')) { e.preventDefault(); document.querySelector('#view [data-trip-action=add-typed]')?.click(); } });
