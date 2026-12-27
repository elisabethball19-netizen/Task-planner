/* Hold to edit (S88, her ask 2026-12-27: "hold items in every page across both apps to edit"): press an item for about half a
   second and let go, and its edit window opens, the same one as its pencil or Edit. Same hold as Meal Rotation (holdMs(), a short
   buzz, a light green look; its holdToEdit in ui.js is a separate copy). Moving the finger cancels it, so lists still scroll, and
   the tap that ends the hold is swallowed. Taps, pencils and menus stay as they were. On a trip's Pack page a hold on an
   item's name edits it and a hold on its box packs all of it (S105; the box is js/trips.js). */
// A finger resting on glass drifts: 8px cancelled real holds that never scrolled anything (S93). The browser takes over (pointercancel) once
// a swipe really scrolls, so this only has to catch sideways and slow moves; after the light green look the finger gets the same room again.
const HOLD_MOVE = 16;   // how long a hold takes: holdMs() in js/storage.js (S95)
const holdTask = id => { const t = findTask(id); return t ? () => openTaskDialog(t) : null; };
const holdEvent = (id, start) => { const e = appData.events.find(x => x.id === id); return e ? () => openEventDialog(e, e.kind === 'trip' ? start || null : null) : null; };
// A name in a window's list of switches (S93): its editor opens over that window, and the name there follows a rename.
function holdSwitch(row) {
  const box = row.querySelector('input'), span = row.querySelector('span'), d = box.dataset;
  const [find, open] = d.keep ? [() => findTask(d.keep), openTaskDialog]
    : d.whoPerson || d.going ? [() => appData.people.find(p => p.id === (d.whoPerson || d.going)), p => openPersonDialog(p)]
    : d.kind || d.newKind ? [() => appData.tripTypes.find(t => t.id === (d.kind || d.newKind)), t => openTripTypeDialog(t)] : [];
  if (!find?.()) return null;
  return () => {
    open(find()); const depth = document.querySelectorAll('.form-dialog').length;
    const watch = new MutationObserver(() => {
      if (document.querySelectorAll('.form-dialog').length >= depth) return; watch.disconnect();
      const now = find(); if (row.isConnected && now && span.firstChild?.nodeType === 3) span.firstChild.textContent = now.name;
    });
    watch.observe(document.body, { childList: true });
  };
}
const holdTrip = () => { const t = viewTrip(); return t ? holdEvent(t.event.id, t.start) : null; };
const holdSection = id => { const s = packSections(appData).find(x => x.id === id); return s ? () => openPackSectionDialog(s, renderView) : null; };
// A line of Today or This Week, by its key (see todayRow and entryLine in js/week.js).
function holdLine(row) {
  const key = row.dataset.line, kind = key.slice(0, 1), id = key.slice(2);
  if (kind === 'e') { const e = appData.week?.entries.find(x => x.id === id), t = e && entryTask(appData, e); return t?.id ? holdTask(t.id) : null; }
  if (kind === 'd') return holdTask(id);
  if (kind === 'p') return holdTask(id.split(':')[0]);
  if (kind === 'b') return holdEvent(id);
  if (kind === 'q') { const [eventId, prepId, start] = id.split('|'); return appData.events.find(x => x.id === eventId)?.kind === 'trip' ? () => openTripPrepDialog(eventId, prepId, renderView, { master: true }) : holdEvent(eventId, start); }
  if (kind === 'm') return () => showNote('This one comes from Smorgas Board. Edit it there.');
  return null;
}
function holdOrganize(row) {
  const prep = row.querySelector('[data-trip-prep]'); if (prep) return () => prep.click();   // the Prep page's rows
  const t = viewTrip(); if (!t) return null;
  const r = organizeRows(t.event, t.start).all.find(x => x.id === row.querySelector('[data-org-row]')?.dataset.orgRow);
  return r ? () => openOrganizeItem(t, r) : null;
}
// Pack: the name (a person's row too) opens the item's edit window; Trip prep: the job's.
function holdPackRow(row) {
  const job = row.querySelector('[data-prep-tick]')?.dataset.prepTick, on = job && viewTrip(); if (job) return on ? () => openTripPrepDialog(on.event.id, job, renderView, { master: true }) : null;
  const t = viewTrip(), id = row.querySelector('[data-trip-tick]')?.dataset.tripTick.split('|')[0];
  return t && id && packList(t.event, t.start)?.items.some(x => x.id === id) ? () => openPackCountDialog(t.event.id, t.start, id, renderView) : null;
}
// [the item, what a hold on it opens]. The first match around the finger wins. TAP rows already open their window with a tap.
const HOLD_ITEMS = [
  ['.task-row[data-task-id],.tl-row[data-task-id],.tdl-item[data-task-id],.daily-card-row[data-task-id]', row => holdTask(row.dataset.taskId)],
  ['.plan-task[data-line],.days-task[data-line]', holdLine],
  ['.plan-event', row => { const b = row.querySelector('[data-event-id]'); return b ? holdEvent(b.dataset.eventId, b.dataset.start) : null; }],
  ['.supply-item,.restock-item[data-supply-id],.restock-ask', row => { const s = findSupply(row.dataset.supplyId); return s ? () => openSupplyDialog(s) : null; }],
  ['.tdl-head,.tdl-sub', row => { const l = appData.todoLists.find(x => x.id === row.closest('[data-list-id]')?.dataset.listId); return l ? () => openListNameDialog(l) : null; }],
  ['.tdl-edit-name', row => holdTask(row.dataset.taskId)],
  ['.pocket-item[data-task-id]', row => holdTask(row.dataset.taskId)],
  ['.timer-bar', () => appData.timer ? holdTask(appData.timer.taskId) : null],
  ['.form-dialog .switch-option', holdSwitch],
  ['#view .trip-row', holdPackRow],
  ['.trip-title-row,.trip-dates', holdTrip],
  ['.org-item', holdOrganize],
  ['.org-card[data-org-card]>.pack-fold-head', row => holdSection(row.parentElement.dataset.orgCard)],
  ['.pack-fold-head', row => holdSection(row.querySelector('[data-fold],[data-trip-fold]')?.dataset.fold || row.querySelector('[data-trip-fold]')?.dataset.tripFold)],
  ['.pack-hub-trip', row => holdEvent(row.dataset.eventId, row.dataset.start)],
  ['.pack-sel-row,.pack-pick', row => { const b = row.querySelector('[data-item-id],[data-edit-pick]'); return b ? () => b.click() : null; }],
  ['.pack-prep', row => { const b = row.querySelector('[data-prep-edit]'); return b ? () => b.click() : null; }]
];
const HOLD_TAPS = '.cal-event,button.plan-date,.trip-set-row,.prep-line,.trip-note,.group-pick-row[data-group-row],.group-pick-row[data-section-row]';
const HOLD_ANY = HOLD_ITEMS.map(x => x[0]).join() + ',' + HOLD_TAPS;
function holdFind(target) {
  if (!target?.closest || (target.closest('#view .trip-row') && !target.closest('.restock-name')) || target.closest('.task-actions,input:not([type=checkbox]),textarea,select,a[href],.preference-switch')) return null;
  const row = target.closest(HOLD_ANY); if (!row) return null;
  // Icons and small buttons inside a row keep their own job; a button that is the item's name, its arrow or its last done line is part of the item (S93).
  const button = target.closest('button');
  if (button && button !== row && button.matches('.iconbtn:not([aria-expanded]),.week-nudge,.trip-units-btn')) return null;
  const open = row.matches(HOLD_TAPS) ? () => row.click() : HOLD_ITEMS.find(([sel]) => row.matches(sel))[1](row);
  return open ? { row, open } : null;
}
{
  let press = null, swallow = false;
  const stop = () => { if (!press) return null; const was = press; press = null; clearTimeout(was.timer); was.row.classList.remove('hold-held'); return was; };
  document.addEventListener('pointerdown', e => {
    swallow = false; stop(); if (!e.isPrimary || e.button !== 0) return;
    const found = holdFind(e.target); if (!found) return;
    const mine = press = { ...found, id: e.pointerId, x: e.clientX, y: e.clientY, nowX: e.clientX, nowY: e.clientY, scroll: scrollY, held: false };
    mine.timer = setTimeout(() => {
      if (press !== mine) return; if (Math.abs(scrollY - mine.scroll) > 3 || !mine.row.isConnected) { stop(); return; }
      mine.held = true; mine.x = mine.nowX; mine.y = mine.nowY; mine.row.classList.add('hold-held'); navigator.vibrate?.(15);
    }, holdMs());
  }, true);
  document.addEventListener('touchstart', e => { if (e.touches.length > 1) stop(); }, { capture: true, passive: true });
  document.addEventListener('pointermove', e => {
    if (!press || e.pointerId !== press.id) return; press.nowX = e.clientX; press.nowY = e.clientY;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > HOLD_MOVE) stop();
  }, true);
  document.addEventListener('pointercancel', stop, true); window.addEventListener('blur', stop);
  document.addEventListener('pointerup', e => {
    if (!press || e.pointerId !== press.id) return; const was = stop(); if (!was.held) return;
    swallow = true; setTimeout(() => { if (was.row.isConnected) was.open(); }, 0); setTimeout(() => { swallow = false; }, 700);
  }, true);
  window.addEventListener('click', e => { if (swallow && e.isTrusted) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  document.addEventListener('contextmenu', e => { if (press) e.preventDefault(); }, true);
}
// Settings > Display > General > Hold time has a spot to try it; nothing opens (S95, the same as Meal Rotation's holdTryBox).
const HOLD_TRY = 'Hold here to try it';
{
  let timer = null, back = null, held = false, box = null;
  const end = said => {
    if (!box) return; const b = box; box = null; clearTimeout(timer); b.classList.remove('hold-held'); b.textContent = said || HOLD_TRY;
    if (said) back = setTimeout(() => { b.textContent = HOLD_TRY; }, 1600);
  };
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest?.('.hold-try'); if (!b) return;
    clearTimeout(back); clearTimeout(timer); box = b; held = false; b.textContent = HOLD_TRY;
    timer = setTimeout(() => { held = true; b.classList.add('hold-held'); b.textContent = 'Now let go'; navigator.vibrate?.(15); }, holdMs());
  });
  document.addEventListener('pointerup', () => end(held ? 'That was a hold' : 'That was a tap'));
  document.addEventListener('pointercancel', () => end(''));
  document.addEventListener('contextmenu', e => { if (e.target.closest?.('.hold-try')) e.preventDefault(); });
}
