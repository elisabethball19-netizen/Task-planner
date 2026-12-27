/* Hold to edit (S88, her ask 2026-12-27: "hold items in every page across both apps to edit"): press an item for about half a
   second and let go, and its edit window opens, the same one as its pencil or Edit. Same hold as Meal Rotation (550 ms, a short
   buzz, a light green look; its holdToEdit in ui.js is a separate copy). Moving the finger cancels it, so lists still scroll, and
   the tap that ends the hold is swallowed. Taps, pencils and menus stay as they were. The one exception is a trip's Pack page:
   holding an item there packs all of it (js/trips.js). */
const HOLD_MS = 550, HOLD_MOVE = 8;
const holdTask = id => { const t = findTask(id); return t ? () => openTaskDialog(t) : null; };
const holdEvent = (id, start) => { const e = appData.events.find(x => x.id === id); return e ? () => openEventDialog(e, e.kind === 'trip' ? start || null : null) : null; };
const holdSection = id => { const s = packSections(appData).find(x => x.id === id); return s ? () => openPackSectionDialog(s, renderView) : null; };
// A line of Today or This Week, by its key (see todayRow and entryLine in js/week.js).
function holdLine(row) {
  const key = row.dataset.line, kind = key.slice(0, 1), id = key.slice(2);
  if (kind === 'e') { const e = appData.week?.entries.find(x => x.id === id), t = e && entryTask(appData, e); return t?.id ? holdTask(t.id) : null; }
  if (kind === 'd') return holdTask(id);
  if (kind === 'p') return holdTask(id.split(':')[0]);
  if (kind === 'b') return holdEvent(id);
  if (kind === 'q') { const [eventId, prepId, start] = id.split('|'); return appData.events.find(x => x.id === eventId)?.kind === 'trip' ? () => openTripPrepDialog(eventId, prepId) : holdEvent(eventId, start); }
  if (kind === 'm') return () => showNote('This one comes from Meal Rotation. Edit it there.');
  return null;
}
function holdOrganize(row) {
  const prep = row.querySelector('[data-trip-prep]'); if (prep) return () => prep.click();   // the Prep page's rows
  const t = viewTrip(); if (!t) return null;
  const { rows, rest } = organizeRows(t.event, t.start), r = [...rows, ...rest].find(x => x.id === row.querySelector('[data-org-row]')?.dataset.orgRow);
  return r ? () => openOrganizeItem(t, r) : null;
}
// [the item, what a hold on it opens]. The first match around the finger wins. TAP rows already open their window with a tap.
const HOLD_ITEMS = [
  ['.task-row[data-task-id],.tl-row[data-task-id],.tdl-item[data-task-id],.daily-card-row[data-task-id]', row => holdTask(row.dataset.taskId)],
  ['.plan-task[data-line],.days-task[data-line]', holdLine],
  ['.plan-event', row => { const b = row.querySelector('[data-event-id]'); return b ? holdEvent(b.dataset.eventId, b.dataset.start) : null; }],
  ['.supply-item,.restock-item[data-supply-id],.restock-ask', row => { const s = findSupply(row.dataset.supplyId); return s ? () => openSupplyDialog(s) : null; }],
  ['.tdl-head', row => { const l = appData.todoLists.find(x => x.id === row.closest('[data-list-id]')?.dataset.listId); return l ? () => openListNameDialog(l) : null; }],
  ['.org-item', holdOrganize],
  ['.org-card[data-org-card]>.group-header', row => holdSection(row.parentElement.dataset.orgCard)],
  ['.pack-fold-head', row => holdSection(row.querySelector('[data-fold],[data-trip-fold]')?.dataset.fold || row.querySelector('[data-trip-fold]')?.dataset.tripFold)],
  ['.pack-hub-trip', row => holdEvent(row.dataset.eventId, row.dataset.start)],
  ['.pack-sel-row,.pack-pick', row => { const b = row.querySelector('[data-item-id],[data-edit-pick]'); return b ? () => b.click() : null; }],
  ['.pack-prep', row => { const b = row.querySelector('[data-prep-edit]'); return b ? () => b.click() : null; }]
];
const HOLD_TAPS = '.cal-event,.prep-line:not([data-action=people]),.trip-note,.group-pick-row[data-group-row],.group-pick-row[data-section-row]';
const HOLD_ANY = HOLD_ITEMS.map(x => x[0]).join() + ',' + HOLD_TAPS;
function holdFind(target) {
  if (!target?.closest || target.closest('#view .trip-row,.trip-units,.task-actions,input:not([type=checkbox]),textarea,select,a[href],.preference-switch')) return null;
  const row = target.closest(HOLD_ANY); if (!row) return null;
  // Icons and small buttons inside a row keep their own job; a button that is the item's name is part of the item.
  const button = target.closest('button');
  if (button && button !== row && button.matches('.iconbtn,.week-nudge,.pack-fold-chevbtn,.trip-units-btn,.task-last-done')) return null;
  const open = row.matches(HOLD_TAPS) ? () => row.click() : HOLD_ITEMS.find(([sel]) => row.matches(sel))[1](row);
  return open ? { row, open } : null;
}
{
  let press = null, swallow = false;
  const stop = () => { if (!press) return null; const was = press; press = null; clearTimeout(was.timer); was.row.classList.remove('hold-held'); return was; };
  document.addEventListener('pointerdown', e => {
    swallow = false; stop(); if (!e.isPrimary || e.button !== 0) return;
    const found = holdFind(e.target); if (!found) return;
    const mine = press = { ...found, id: e.pointerId, x: e.clientX, y: e.clientY, scroll: scrollY, held: false };
    mine.timer = setTimeout(() => {
      if (press !== mine) return; if (Math.abs(scrollY - mine.scroll) > 3 || !mine.row.isConnected) { stop(); return; }
      mine.held = true; mine.row.classList.add('hold-held'); navigator.vibrate?.(15);
    }, HOLD_MS);
  }, true);
  document.addEventListener('touchstart', e => { if (e.touches.length > 1) stop(); }, { capture: true, passive: true });
  document.addEventListener('pointermove', e => { if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > HOLD_MOVE) stop(); }, true);
  document.addEventListener('pointercancel', stop, true); window.addEventListener('blur', stop);
  document.addEventListener('pointerup', e => {
    if (!press || e.pointerId !== press.id) return; const was = stop(); if (!was.held) return;
    swallow = true; setTimeout(() => { if (was.row.isConnected) was.open(); }, 0); setTimeout(() => { swallow = false; }, 700);
  }, true);
  window.addEventListener('click', e => { if (swallow && e.isTrusted) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  document.addEventListener('contextmenu', e => { if (press) e.preventDefault(); }, true);
}
