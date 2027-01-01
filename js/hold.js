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
      if (d.keep && row.isConnected) { row.dispatchEvent(new CustomEvent('held', { bubbles: true })); return; }   // its list draws itself again
      const now = find(); if (row.isConnected && now && span.firstChild?.nodeType === 3) span.firstChild.textContent = now.name;
    });
    watch.observe(document.body, { childList: true });
  };
}
const holdTrip = () => { const t = viewTrip(); return t ? holdEvent(t.event.id, t.start) : null; };
const holdSection = id => { const s = packSections(appData).find(x => x.id === id); return s ? () => openPackSectionDialog(s, renderView) : null; };
// A line of This Week, or of Today (called by installTodayDragging in js/week.js, whose rows also drag), by its key (see todayRow and entryLine in js/week.js).
function holdLine(row) {
  const key = row.dataset.line, kind = key.slice(0, 1), id = key.slice(2);
  if (row.parentElement.matches('.steps-list')) { const [taskId, partId] = lineStep(key); return partId ? () => openEditStep(taskId, partId) : null; }   // a step under its task (S287)
  if (kind === 'e') { const e = appData.week?.entries.find(x => x.id === id), t = e && entryTask(appData, e); return t?.id ? holdTask(t.id) : null; }
  if (kind === 'l') return holdTask(appData.doneLog.find(l => l.id === id)?.taskId);
  if (kind === 'g' || kind === 'x') return holdTask(lineTaskId(key));   // a task's steps on one day (S199)
  if (kind === 'd' || kind === 'c') return holdTask(id);
  if (kind === 'p' || kind === 'u') return holdTask(id.split(':')[0]);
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
  ['.tag-row>.tl-row', row => { const g = findGroup(row.parentElement.dataset.tagId); return g ? () => openGroupDialog(g) : null; }],
  ['.step-row', row => { const id = row.dataset.step || row.querySelector('[data-step-tick]')?.dataset.stepTick, box = row.closest('[data-steps-task]'); return id && box ? () => openEditStep(box.dataset.stepsTask, id) : null; }],
  ['.link-row[data-link-row]', row => () => editBoxLink(row)],
  ['.task-row[data-task-id],.tl-row[data-task-id],.daily-card-row[data-task-id]', row => holdTask(row.dataset.taskId)],
  ['.plan-task[data-line]', holdLine],
  ['.past-item', row => row.dataset.taskId ? holdTask(row.dataset.taskId) : holdEvent(row.dataset.eventId, row.dataset.start)],
  ['.plan-event', row => { const b = row.querySelector('[data-event-id]'); return b ? holdEvent(b.dataset.eventId, b.dataset.start) : null; }],
  ['.supply-item,.restock-item[data-supply-id],.restock-ask', row => { const s = findSupply(row.dataset.supplyId); return s ? () => openSupplyDialog(s) : null; }],
  ['.tdl-head,.tdl-sub', row => { const l = appData.todoLists.find(x => x.id === row.closest('[data-list-id]')?.dataset.listId); return l ? () => openListDialog(l) : null; }],
  ['.note-row', row => { const n = findNote(row.dataset.noteId); return n ? () => openNoteEditor(n) : null; }],
  ['.note-line[data-line-at]', row => () => openNoteLine(row.closest('[data-note-id]').dataset.noteId, Number(row.dataset.lineAt))],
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
  ['.warn-kind', row => { const b = row.querySelector('[data-master-list]'); return b ? () => b.click() : null; }],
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
/* Hold and drag rows, copied from Meal Rotation's Shopping List (installGroceryDragging in its grocery.js): the same hold, lifted
   row and scrolling near the edges (S150). It does the whole hold for its rows, so they are not in HOLD_ITEMS: a tap still taps,
   a swipe still scrolls, holding and letting go calls hold, holding and moving drags. root must be new on every draw.
   pick(target) = { row, still? } or null (still: this row only opens, it doesn't move); place(d) follows the finger (d.top and
   d.bottom = the lifted row's edges); drop(d) keeps the new place, cancel(d) puts it back. */
function installRowDragging(root, { pick, place, drop, cancel, hold }) {
  let g = null, quiet = 0;
  const finish = ok => {
    if (!g) return; const d = g; g = null;
    clearTimeout(d.timer); cancelAnimationFrame(d.frame); d.events.abort(); d.row.classList.remove('hold-held');
    if (d.id === 'mouse' && d.phase !== 'wait') quiet = Date.now() + 400;
    if (d.phase === 'drag') { d.ghost.remove(); d.row.classList.remove('row-dragging'); if (ok && d.row.isConnected) drop(d); else cancel(d); }
    else if (d.phase === 'held' && ok && d.row.isConnected) hold(d);
  };
  const lift = () => {
    const d = g, box = d.row.getBoundingClientRect(); d.phase = 'drag';
    d.offset = Math.max(8, Math.min(box.height - 8, d.startY - box.top));
    const ghost = d.ghost = d.row.cloneNode(true); d.row.classList.remove('hold-held'); d.row.classList.add('row-dragging');
    ghost.classList.remove('hold-held'); ghost.classList.add('row-drag-ghost'); ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
    ghost.style.cssText = `position:fixed;left:${box.left - 6}px;top:${box.top}px;width:${box.width + 12}px;height:${box.height}px`; document.body.append(ghost);
    let last = 0;
    const frame = now => {
      if (g !== d) return; if (!d.row.isConnected) { finish(false); return; }
      const part = Math.min(40, last ? now - last : 16.7) / 16.7; last = now;
      const bottom = document.getElementById('bottomNav')?.getBoundingClientRect().top || innerHeight, speed = d.y < 65 ? -Math.min(14, (65 - d.y) / 3) : d.y > bottom - 65 ? Math.min(14, (d.y - bottom + 65) / 3) : 0;
      if (speed) window.scrollBy({ top: speed * part, behavior: 'instant' });
      const top = Math.max(4, Math.min(innerHeight - box.height - 4, d.y - d.offset)); ghost.style.top = `${top}px`; d.top = d.y - d.offset; d.bottom = d.top + box.height;
      place(d); d.frame = requestAnimationFrame(frame);
    };
    d.frame = requestAnimationFrame(frame);
  };
  const move = (x, y, e) => {
    const d = g; if (!d) return;
    if (d.phase === 'wait') { d.nowX = x; d.nowY = y; if (Math.hypot(x - d.x, y - d.startY) > HOLD_MOVE) finish(false); return; }
    if (e.cancelable === false && d.id !== 'mouse') { finish(false); return; }
    e.preventDefault(); d.y = y;
    if (d.phase === 'held' && Math.hypot(x - d.x, y - d.startY) > (d.still ? HOLD_MOVE : 8)) { if (d.still) finish(false); else lift(); }
  };
  const begin = (target, x, y, id) => {
    finish(false); const found = pick(target); if (!found) return;
    const d = g = { ...found, x, startY: y, y, nowX: x, nowY: y, id, phase: 'wait', events: new AbortController() }, signal = d.events.signal, from = scrollY;
    d.timer = setTimeout(() => {
      if (g !== d) return; if (Math.abs(scrollY - from) > 3 || !d.row.isConnected) { finish(false); return; }
      d.phase = 'held'; d.x = d.nowX; d.startY = d.y = d.nowY; d.row.classList.add('hold-held'); navigator.vibrate?.(15);
    }, holdMs());
    for (const type of ['blur', 'resize', 'popstate']) window.addEventListener(type, () => finish(false), { signal });
    document.addEventListener('visibilitychange', () => finish(false), { signal });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } }, { capture: true, signal });
    if (id !== 'mouse') return;
    document.addEventListener('pointermove', e => move(e.clientX, e.clientY, e), { capture: true, signal });
    document.addEventListener('pointerup', () => finish(true), { capture: true, signal });
    document.addEventListener('pointercancel', () => finish(false), { capture: true, signal });
  };
  const touch = e => [...e.changedTouches].find(t => t.identifier === g?.id);
  root.addEventListener('touchstart', e => { if (e.touches.length !== 1) { finish(false); return; } const t = e.changedTouches[0]; begin(e.target, t.clientX, t.clientY, t.identifier); }, { passive: true });
  root.addEventListener('touchmove', e => { const t = touch(e); if (t) move(t.clientX, t.clientY, e); }, { passive: false });
  root.addEventListener('touchend', e => { if (!touch(e)) return; if (g.phase !== 'wait' && e.cancelable) e.preventDefault(); finish(true); }, { passive: false });
  root.addEventListener('touchcancel', () => finish(false));
  root.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' && e.button === 0) begin(e.target, e.clientX, e.clientY, 'mouse'); });
  root.addEventListener('click', e => { if (Date.now() < quiet) { quiet = 0; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  root.addEventListener('contextmenu', e => { if (g) e.preventDefault(); });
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
