/* Message dialog and Undo toast, copied from Meal Rotation (showAppMessage, showServingUndoToast). */
function showAppMessage(message) {
  return new Promise(resolve => {
    const overlay = document.createElement('div'); overlay.className = 'app-message-overlay';
    const panel = document.createElement('div'); panel.className = 'app-message'; panel.setAttribute('role', 'alertdialog'); panel.setAttribute('aria-modal', 'true');
    const heading = document.createElement('div'); heading.className = 'app-message-text'; heading.textContent = message;
    const actions = document.createElement('div'); actions.className = 'app-message-actions';
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'smallbtn'; ok.textContent = 'OK';
    ok.onclick = () => { overlay.remove(); resolve(); };
    actions.append(ok); panel.append(heading, actions); overlay.append(panel); document.body.append(overlay);
    ok.focus({ preventScroll: true });
  });
}

/* Messages show at the top of the screen, with an X at the right end; a swipe up or to either side sends one away too
   (S78, copied from Meal Rotation's dismissibleToast in serving.js, v950). */
function dismissibleToast(toast, close = () => toast.remove()) {
  const x = document.createElement('button'); x.type = 'button'; x.className = 'toast-dismiss'; x.setAttribute('aria-label', 'Dismiss');
  x.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  x.onclick = e => { e.preventDefault(); e.stopPropagation(); close(); };
  toast.append(x);
  let start = null, moved = false, dx = 0, dy = 0;
  toast.addEventListener('pointerdown', e => { if (e.button) return; start = { x: e.clientX, y: e.clientY, id: e.pointerId }; moved = false; dx = dy = 0; toast.classList.remove('toast-settling'); });
  toast.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    dx = e.clientX - start.x; dy = Math.min(0, e.clientY - start.y);
    if (!moved) { if (Math.hypot(dx, dy) < 8) return; moved = true; try { toast.setPointerCapture(e.pointerId); } catch (_) { /* already lifted */ } }
    if (Math.abs(dx) > -dy) dy = 0; else dx = 0;
    toast.style.translate = `${dx}px ${dy}px`; toast.style.opacity = String(Math.max(.3, 1 - Math.max(Math.abs(dx) / 220, -dy / 90)));
  });
  const end = e => {
    if (!start || e.pointerId !== start.id) return;
    start = null; if (!moved) return;
    if (e.type === 'pointerup' && (Math.abs(dx) > 60 || dy < -24)) { close(); return; }
    toast.classList.add('toast-settling'); toast.style.translate = ''; toast.style.opacity = '';
  };
  toast.addEventListener('pointerup', end); toast.addEventListener('pointercancel', end);
  // A swipe that starts on Undo is not a tap on Undo.
  toast.addEventListener('click', e => { if (moved) { moved = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
let undoToastTimer = null;
function showUndoToast(message) {
  document.querySelector('.undo-toast')?.remove(); clearTimeout(undoToastTimer);
  const toast = document.createElement('div'); toast.className = 'undo-toast'; toast.setAttribute('role', 'status');
  const text = document.createElement('span'); text.textContent = message;
  const undo = document.createElement('button'); undo.type = 'button'; undo.className = 'toast-undo'; undo.textContent = 'Undo';
  undo.onclick = () => { toast.remove(); clearTimeout(undoToastTimer); undoChange(); };
  toast.append(text, undo); dismissibleToast(toast, () => { toast.remove(); clearTimeout(undoToastTimer); }); document.body.append(toast);
  undoToastTimer = setTimeout(() => toast.remove(), 5000);
}

// The same dark note without Undo, for something that changed no data.
function showNote(message) {
  document.querySelector('.undo-toast')?.remove(); clearTimeout(undoToastTimer);
  const toast = document.createElement('div'); toast.className = 'undo-toast'; toast.setAttribute('role', 'status');
  const text = document.createElement('span'); text.textContent = message; toast.append(text);
  dismissibleToast(toast, () => { toast.remove(); clearTimeout(undoToastTimer); }); document.body.append(toast);
  undoToastTimer = setTimeout(() => toast.remove(), 3000);
}

/* Form dialog, copied from Meal Rotation's Edit group dialog (.recipe-timer-dialog):
   white rounded panel, bold title, fields, and an icon row at the bottom (check, trash, X).
   Opening is a history step, so Android Back cancels it. Returns { panel, close }. */
const openDialogs = [];
/* sheet: true makes it a bottom sheet like Meal Rotation's sort and menu sheets (compactMealDialog(..., {sheet:true}),
   makeBottomSheet): anchored to the bottom, a grab handle, the title with an X, no check row; drag the handle down to close.
   headerAction: an element for the title's right in place of the X; the check and X then sit in a row at the bottom (filter sheets). */
/* refresh: a list dialog's redraw, called after every change while it is open, so Undo (the toast or the top bar)
   shows at once on the list still open, like an item deleted and brought back (her report 2026-12-20). */
let dialogRefreshWired = false;
function openFormDialog({ title, label = title, build, onSave, onDelete = null, deleteLabel = 'Delete', saveLabel = 'Save', cancelLabel = 'Cancel', noSave = false, sheet = false, headerAction = null, refresh = null, changed = null }) {
  if (!dialogRefreshWired && typeof onDataChange === 'function') { dialogRefreshWired = true; onDataChange(() => openDialogs.slice().forEach(d => { if (!d.closed) d.refresh?.(); })); }
  const overlay = document.createElement('div'); overlay.className = 'form-dialog';
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', label);
  const panel = document.createElement('div'); panel.className = 'form-dialog-panel';
  const heading = document.createElement('strong'); heading.className = 'form-dialog-title'; heading.textContent = title;
  const body = document.createElement('div'); body.className = 'form-dialog-body';
  const error = document.createElement('p'); error.className = 'form-dialog-error'; error.setAttribute('role', 'status');
  const actions = document.createElement('div'); actions.className = 'form-dialog-actions';
  const iconButton = (name, text) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'iconbtn'; b.title = text; b.setAttribute('aria-label', text); b.innerHTML = icon(name); return b; };
  const save = iconButton('check', saveLabel); save.dataset.dialogAct = 'save'; if (!noSave) actions.append(save);
  let remove = null; if (onDelete) { remove = iconButton('trash', deleteLabel); actions.append(remove); }
  const cancel = iconButton('close', cancelLabel); cancel.dataset.dialogAct = 'cancel'; actions.append(cancel);
  if (sheet) {
    overlay.classList.add('bottom-sheet');
    const handle = document.createElement('div'); handle.className = 'sheet-handle'; handle.setAttribute('aria-hidden', 'true');
    const head = document.createElement('div'); head.className = 'sheet-header'; head.append(heading, headerAction || cancel);
    panel.append(handle, head, body, error); if (headerAction) panel.append(actions); overlay.append(panel);
    let startY = null, dy = 0;
    const down = e => { if (e.target.closest('button')) return; startY = e.clientY; dy = 0; panel.style.transition = 'none'; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} };
    const move = e => { if (startY == null) return; dy = Math.max(0, e.clientY - startY); panel.style.transform = dy ? `translateY(${dy}px)` : ''; };
    const up = () => { if (startY == null) return; startY = null; panel.style.transition = ''; if (dy > 70) leave(); if (!entry.closed) panel.style.transform = ''; };
    for (const el of [handle, head]) { el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
  } else { panel.append(heading, body, error, actions); overlay.append(panel); }
  const entry = { overlay, closed: false, refresh, changed, ask: () => askToSave(() => save.click(), close) };
  const leave = () => { if (changed?.()) entry.ask(); else close(); };
  const close = () => {
    if (entry.closed) return; entry.closed = true;
    overlay.remove(); openDialogs.splice(openDialogs.indexOf(entry), 1);
    if (history.state?.taskPlannerDialog) history.go(entry.step ? -2 : -1);
  };
  entry.close = () => { entry.closed = true; overlay.remove(); openDialogs.splice(openDialogs.indexOf(entry), 1); };
  build(body);
  save.onclick = () => {
    error.textContent = '';
    try { if (onSave() !== false) close(); } catch (e) { error.textContent = e.message; }
  };
  if (remove) remove.onclick = () => { if (onDelete() !== false) close(); };
  cancel.onclick = leave;
  overlay.addEventListener('click', event => { if (event.target === overlay) leave(); });
  document.querySelector('.undo-toast')?.remove(); // a toast would sit on top of the dialog
  // Each open dialog is one history step (depth), so a choice list can open over an editor.
  // A swapped-in dialog (swapDialog) takes over the step of the one it replaces.
  history[swapping ? 'replaceState' : 'pushState']({ ...history.state, taskPlannerDialog: openDialogs.length + 1 }, ''); swapping = false;
  openDialogs.push(entry); document.body.append(overlay);
  // Nothing is focused on open, so the keyboard stays down until she taps a box (her wish 2026-12-18).
  // step(fn): something inside the window that Back ends first, before closing it (picking several); endStep() ends it from a button.
  const step = fn => { entry.step = fn; history.pushState({ ...history.state, dialogStep: openDialogs.length }, ''); }, endStep = () => { if (entry.step) history.back(); };
  return { panel: body, close, step, endStep, showError: text => { error.textContent = text; }, swapOut: () => { entry.close(); swapping = true; } };
}
/* Replace one dialog with another in the same frame, keeping its place in history, so nothing blinks (her note
   2026-12-20, Quick add's Repeats switch and tabs). keepHeight: the new window is at least as tall as the old one. */
let swapping = false;
function swapDialog(old, open, { keepHeight = false } = {}) {
  const panel = old.panel.closest('.form-dialog-panel'), h = Math.max(panel.offsetHeight, Number(panel.dataset.keepHeight) || 0);
  old.swapOut();
  const next = open();
  if (keepHeight && next?.panel) {
    const p = next.panel.closest('.form-dialog-panel');
    p.dataset.keepHeight = h; p.style.minHeight = `min(${h}px, 100%)`; next.panel.style.flex = '1 1 auto';
  }
  return next;
}
// Android Back closes the top dialog first (listener runs before the app's own).
window.addEventListener('popstate', event => {
  const depth = Number(event.state?.taskPlannerDialog) || 0;
  const top = openDialogs.at(-1);
  if (top?.step && openDialogs.length === depth && event.state.dialogStep !== depth) { const fn = top.step; top.step = null; event.stopImmediatePropagation(); fn(); return; }
  if (openDialogs.length <= depth) return;
  // A window with changes in it stays: its step goes back into history, and Back on that window itself asks (S352).
  const had = openDialogs.length; while (openDialogs.length > depth && !openDialogs.at(-1).changed?.()) openDialogs.at(-1).close();
  if (openDialogs.length > depth) { for (let n = depth + 1; n <= openDialogs.length; n++) history.pushState({ ...event.state, taskPlannerDialog: n }, ''); if (openDialogs.length === had) openDialogs.at(-1).ask(); }
  event.stopImmediatePropagation();
});

/* S352 (her ask 2026-12-31 1:50 PM): leaving a window full of settings by its X, Back or a tap outside asks first, only when something was
   changed (openFormDialog's changed()). Save is the window's own check; Keep editing, the X and Back here go back to it. */
function askToSave(save, drop) {
  const dialog = openFormDialog({
    title: 'Save your changes?', noSave: true, cancelLabel: 'Keep editing',
    build: body => {
      body.innerHTML = `<div class="sheet-choices">${[['save', 'check', 'Save'], ['drop', 'trash', 'Don’t save'], ['stay', 'edit', 'Keep editing']].map(([act, ic, text]) => `<button type="button" class="sheet-choice sheet-action" data-ask="${act}">${icon(ic)}<span>${text}</span></button>`).join('')}</div>`;
      body.addEventListener('click', e => { const b = e.target.closest('[data-ask]'); if (!b) return; dialog.close(); if (b.dataset.ask !== 'stay') afterDialogClosed(b.dataset.ask === 'save' ? save : drop); });
    }
  });
}

// Closes every open window (one history move back) and then runs fn, e.g. to go to another page (O19).
function leaveDialogsThen(fn) {
  const n = openDialogs.length + openDialogs.filter(d => d.step).length; if (!n) { fn(); return; }
  // Closed here first, so the history move back passes through the listeners (the dialogs' own one stops it otherwise).
  while (openDialogs.length) openDialogs[openDialogs.length - 1].close();
  window.addEventListener('popstate', () => setTimeout(fn, 0), { once: true }); history.go(-n);
}
// Runs fn once the dialog that is closing has left history (so a follow-up dialog stacks cleanly).
function afterDialogClosed(fn) {
  if (history.state?.taskPlannerDialog) window.addEventListener('popstate', () => setTimeout(fn, 0), { once: true });
  else setTimeout(fn, 0);
}

/* Choice list in place of the phone's own pop-up list (Meal Rotation's meal-dialog-radio-choices): a dialog of radio rows.
   One tap picks and closes, no check (S149, her yes 2026-12-27 5:10 PM); a tap on the row already picked keeps it; the X,
   Back and a tap outside change nothing. value: only what is really set now, never a guess, since its row shows as picked. */
// allowNone: tapping the picked choice again clears it, calling onPick('') (Trip kind, her ask 2026-12-21 4:28 PM: no 'No kind' row).
// addNew: a search that can also make a new one: { note, open(name) opens the window that makes it, in this list's place }, the row 'Add “name”' on top while something is typed that isn't
// in the list, like a typed side in Meal Rotation's Add a side (S249, her ask 2026-12-30).
function openChoiceDialog({ title, choices, value, onPick, search = false, allowNone = false, addNew = null }) {
  const dialog = openFormDialog({
    title, noSave: true,
    build: body => {
      // search: the app's search bar (searchLine in js/library.js) above the list; it hides choices that don't match (her ask 2026-12-20).
      body.innerHTML = `${search ? searchLine('choice-search', '', addNew ? 'Search or type a new task' : undefined) : ''}${addNew ? `<button type="button" class="choice-new" hidden>${icon('plus')}<span><span></span><small>${escapeHtml(addNew.note)}</small></span></button>` : ''}<div class="choice-list" role="radiogroup" aria-label="${escapeHtml(title)}">${choices.map(c =>
        `<label class="choice-option"><input type="radio" name="choice" value="${escapeHtml(String(c.value))}"${String(c.value) === String(value) ? ' checked' : ''}>${c.html || `<span>${escapeHtml(c.label)}</span>`}</label>`).join('')}</div>${search ? '<p class="empty-note choice-none" hidden>No tasks match.</p>' : ''}`;
      if (search) body.querySelector('[data-action-input=choice-search]').addEventListener('input', event => {
        const q = event.target.value.trim().toLowerCase(); let shown = 0;
        body.querySelectorAll('.choice-list .choice-option').forEach(o => { const hit = !q || o.textContent.toLowerCase().includes(q); o.hidden = !hit; shown += hit; });
        const add = body.querySelector('.choice-new');
        if (add) { add.hidden = !typed() || choices.some(c => c.label.trim().toLowerCase() === typed().toLowerCase()); add.querySelector('span>span').textContent = `Add “${typed()}”`; }
        body.querySelector('.choice-none').hidden = shown > 0 || !!add && (!add.hidden || !q);
      });
      const typed = () => body.querySelector('[data-action-input=choice-search]').value.trim().replace(/\s+/g, ' ');
      if (addNew) {
        const add = body.querySelector('.choice-new');
        add.addEventListener('click', () => { if (dialog.picked) return; dialog.picked = true; const name = typed(); swapDialog(dialog, () => addNew.open(name)); });
        // Enter adds it when nothing in the list matches.
        body.querySelector('[data-action-input=choice-search]').addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); if (!add.hidden && !body.querySelector('.choice-list .choice-option:not([hidden])')) add.click(); });
      }
      const pick = input => {
        if (dialog.picked) return; dialog.picked = true;
        try { onPick(allowNone && String(value) === input.value ? '' : choices.find(c => String(c.value) === input.value).value); dialog.close(); }
        catch (e) { dialog.picked = false; dialog.showError(e.message); }
      };
      // On a keyboard the arrows only move through the rows; Enter or Space picks.
      let arrows = false;
      body.addEventListener('keydown', e => { if (e.target.name !== 'choice') return; if (e.key.startsWith('Arrow')) { arrows = true; setTimeout(() => { arrows = false; }, 0); } else if (e.key === 'Enter') { e.preventDefault(); pick(e.target); } });
      body.addEventListener('click', e => { if (e.target.name === 'choice' && !arrows) pick(e.target); });
    }
  });
  return dialog;
}
/* Filter sheet, the same as Meal Rotation's Filter meals (ui.js openGroupsFacetFilter; her ask 2026-12-23, one filter in
   both apps): round choices that are a draft until the check; the X, Back and dragging down close without filtering;
   Clear all sits at the top right. One pick per section; tapping a pick again takes it off, and nothing picked = everything.
   sections: [{ key, label, options: [[value, text]] }]; view/defaults: { key: value }; count(draft) -> 'N tasks match.' */
function openFilterSheet({ title, sections, view, defaults, count, onApply }) {
  const keys = sections.map(s => s.key), draft = Object.fromEntries(keys.map(k => [k, view[k]]));
  const isOn = () => keys.some(k => String(draft[k]) !== String(defaults[k]));
  const clear = document.createElement('button'); clear.type = 'button'; clear.className = 'text-link filter-clear-all'; clear.textContent = 'Clear all';
  return openFormDialog({
    title, sheet: true, headerAction: clear, saveLabel: 'Apply filter', cancelLabel: 'Close without filtering',
    build: body => {
      const draw = () => {
        clear.style.visibility = isOn() ? '' : 'hidden';
        body.innerHTML = `<p class="field-hint">Tap to choose.</p>${sections.filter(s => s.options.length).map(s => `<div class="filter-section"><span class="filter-heading">${escapeHtml(s.label)}</span><div class="filter-chips">${s.options.map(([v, t]) =>
          `<button type="button" class="filter-chip" data-filter="${s.key}" data-value="${escapeHtml(String(v))}" aria-pressed="${String(draft[s.key]) === String(v)}">${escapeHtml(t)}</button>`).join('')}</div></div>`).join('')}${isOn() ? `<p class="field-hint filter-count" role="status">${escapeHtml(count(draft))}</p>` : ''}`;
      };
      clear.onclick = () => { keys.forEach(k => { draft[k] = defaults[k]; }); draw(); };
      body.addEventListener('click', e => {
        const b = e.target.closest('[data-filter]'); if (!b) return;
        const k = b.dataset.filter, picked = sections.find(s => s.key === k).options.find(([v]) => String(v) === b.dataset.value)[0];
        draft[k] = draft[k] === picked ? defaults[k] : picked;
        const at = body.scrollTop; draw(); body.scrollTop = at;
      });
      draw();
    },
    onSave: () => { onApply({ ...draft }); }
  });
}
// The header's filter button (struck funnel while on: one tap turns the filter off) and the line under it (tap it to change the choices).
function filterButton(on, attr, label = 'Filter', offLabel = 'Turn off filter') {
  const text = on ? offLabel : label;
  return `<button type="button" class="iconbtn" ${attr} title="${escapeHtml(text)}" aria-label="${escapeHtml(text)}" aria-pressed="${!!on}">${icon(on ? 'filterOff' : 'filter')}</button>`;
}
function filterLineHtml(text, editAttr, clearAttr) {
  return `<span role="button" tabindex="0" class="filter-line-edit" ${editAttr} aria-label="${escapeHtml(`Change filter: ${text}`)}">${escapeHtml(text)}</span> <button type="button" class="text-link filter-line-clear" ${clearAttr}>Clear</button>`;
}
// A form field that looks like a text box and opens a choice list (value kept in data-value).
function pickerButton(field, value, text, label) {
  return `<button type="button" class="field-input field-picker" data-field="${field}" data-value="${escapeHtml(String(value))}" aria-label="${escapeHtml(label)}: ${escapeHtml(text)}"><span class="field-picker-text">${escapeHtml(text)}</span>${icon('chevronDown')}</button>`;
}

/* Closable tip, copied from Meal Rotation's dismissibleTip (state.js): a small X hides the tip and
   remembers it; an (i) button in the dialog's top corner brings the tips for that dialog back. */
const HIDDEN_TIPS_KEY = 'ui:hiddenTips';
function readHiddenTips() { const v = appStorage.read(HIDDEN_TIPS_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
// S202: a page has no (i) of its own; the first row of its help (js/help.js) brings its closed tips back with these two.
const tipsOn = host => (host?._tips || []).filter(t => host.contains(t.el));
function showTips(host) {
  const hidden = readHiddenTips(); tipsOn(host).forEach(t => { delete hidden[t.id]; t.el.classList.remove('tip-closed'); });
  appStorage.write(HIDDEN_TIPS_KEY, hidden); host._syncTips();
}
function dismissibleTip(host, el, id) {
  if (!host || !el) return el;
  if (!host._tips) {
    host._tips = [];
    const restore = document.createElement('button'); restore.type = 'button'; restore.className = 'tip-restore';
    restore.title = 'Show tips for this screen'; restore.setAttribute('aria-label', 'Show tips for this screen'); restore.hidden = true;
    restore.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
    host._syncTips = () => { const hidden = readHiddenTips(), any = host._tips.filter(t => host.contains(t.el) && !t.el.hidden).some(t => hidden[t.id]); restore.hidden = !any; host.classList.toggle('tip-has-restore', any); };
    restore.onclick = event => {
      event.preventDefault(); event.stopPropagation();
      showTips(host);
    };
    host.append(restore);
  }
  el.classList.add('tip-line');
  const x = document.createElement('button'); x.type = 'button'; x.className = 'tip-x'; x.title = 'Hide this tip'; x.setAttribute('aria-label', 'Hide this tip');
  x.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  x.onclick = event => {
    event.preventDefault(); event.stopPropagation();
    const hidden = readHiddenTips(); hidden[id] = true; appStorage.write(HIDDEN_TIPS_KEY, hidden);
    el.classList.add('tip-closed'); host._syncTips();
  };
  el.append(x); host._tips = host._tips.filter(t => host.contains(t.el)); host._tips.push({ id, el });
  if (readHiddenTips()[id]) el.classList.add('tip-closed');
  host._syncTips();
  return el;
}

/* Keep open dialogs above the phone keyboard (her S1 phone test, 2026-12-18). Android shrinks only the visual
   viewport when the keyboard opens, so a full-screen overlay stays behind it. Same fix as Meal Rotation's
   recipe import pop-up (import-export.js, v739): fit the overlay to the visible area while the keyboard is up. */
(() => {
  const vv = window.visualViewport; if (!vv) return;
  /* Keyboard bar, copied from Meal Rotation v882 (D17, ui.js .meal-editor-keyboard-bar): while the keyboard is up, the top
     window's check / X row gives way to a slim bar just above the keyboard with a small check and X that press the real
     ones (her ask 2026-12-20). The trash waits until the keyboard closes, as in Meal Rotation. */
  const BAR = 40;
  const checkOnlyCloses = overlay => !!overlay.querySelector('[data-bar-check=keyboard]');
  const bar = document.createElement('div'); bar.className = 'keyboard-bar'; bar.hidden = true;
  bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Save or cancel');
  for (const [act, label, path] of [['save', 'Save', 'M5 12l4 4L19 6'], ['cancel', 'Cancel', 'M18 6 6 18M6 6l12 12']]) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.barAct = act; b.setAttribute('aria-label', label);
    b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
    b.addEventListener('pointerdown', e => e.preventDefault()); // keeps the field focused until the tap lands
    b.onclick = () => {
      const real = bar._overlay?.querySelector(`.form-dialog-actions [data-dialog-act=${act}]`); if (!real) return;
      if (bar._overlay.contains(document.activeElement)) document.activeElement.blur();
      // S139 (her ask 2026-12-27): in the task windows and Quick add (S158) this check only puts the keyboard away; the window's own check saves.
      if (act === 'save' && checkOnlyCloses(bar._overlay)) return;
      real.click();
    };
    bar.append(b);
  }
  const fit = () => {
    const keyboard = innerHeight - vv.height > 120;
    const overlays = [...document.querySelectorAll('.form-dialog,.trip-pop')];   // the Master list pop-up fits itself the same way
    overlays.sort((a, b) => a.matches('.trip-pop') ? -1 : b.matches('.trip-pop') ? 1 : 0);
    const top = overlays[overlays.length - 1];
    /* v85 (her note 2026-12-20 4:17 PM): a window that fits whole above the keyboard keeps its own check / trash / X row
       and shows in full; only a window too tall for that (Edit task, New task) gets the slim bar. */
    const fitsWhole = el => {
      if (el.matches('.trip-pop')) return false;   // always as tall as the screen allows
      const panel = el.querySelector('.form-dialog-panel'); if (!panel) return true;
      const had = el.classList.contains('keyboard-bar-on'), max = panel.style.maxHeight;
      el.classList.remove('keyboard-bar-on'); panel.style.maxHeight = 'none';
      const need = panel.scrollHeight;
      el.classList.toggle('keyboard-bar-on', had); panel.style.maxHeight = max;
      return need <= vv.height - 16;
    };
    const barFor = keyboard && top && !top.classList.contains('bottom-sheet') && top.querySelector('.form-dialog-actions [data-dialog-act]') && !fitsWhole(top) ? top : null;
    if (!bar.isConnected) document.body.append(bar);
    bar._overlay = barFor; bar.hidden = !barFor;
    if (barFor) { bar.style.top = (vv.offsetTop + vv.height - BAR) + 'px'; const check = bar.querySelector('[data-bar-act=save]'); check.hidden = !barFor.querySelector('[data-dialog-act=save]'); check.setAttribute('aria-label', checkOnlyCloses(barFor) ? 'Close keyboard' : 'Save'); }
    overlays.forEach(overlay => {
      const panel = overlay.querySelector('.form-dialog-panel'), withBar = overlay === barFor;
      overlay.classList.toggle('keyboard-bar-on', withBar);
      // v87 (her note 2026-12-20 4:30 PM, like Meal Rotation's Rename meal): a whole window sits centred in the space above the
      // keyboard, not on it; the windows below it hide their own check / X so they can't show around it
      overlay.classList.toggle('keyboard-under', keyboard && overlay !== top);
      // v90 (her note 2026-12-20 4:51 PM): only the top window fits itself above the keyboard; the ones below keep their size
      if (keyboard && overlay === top) {
        const pad = withBar ? BAR : 8; // with the bar, the window runs right down to it (her note 2026-12-20: no gap, nothing cut off)
        Object.assign(overlay.style, { top: vv.offsetTop + 'px', bottom: 'auto', height: vv.height + 'px', paddingTop: '8px', paddingBottom: pad + 'px' });
        if (panel) panel.style.maxHeight = (vv.height - 8 - pad) + 'px';
        const el = document.activeElement;
        if (el && overlay.contains(el) && /^(TEXTAREA|INPUT)$/.test(el.tagName)) setTimeout(() => el.scrollIntoView({ block: 'nearest' }), 50);
      } else {
        overlay.style.top = overlay.style.bottom = overlay.style.height = overlay.style.paddingTop = overlay.style.paddingBottom = '';
        if (panel) panel.style.maxHeight = '';
      }
    });
  };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
  document.addEventListener('focusin', () => setTimeout(fit, 300));
  new MutationObserver(() => { if (!bar.hidden) fit(); }).observe(document.body, { childList: true }); // a window opened or closed with the keyboard up
  /* v90 (her note 2026-12-20 4:51 PM): Chrome's password / card / address strip over the keyboard. Its boxes are never a
     sign-in or an address, so every text and number box in the app says so (autocomplete off), as Meal Rotation's search does. */
  /* v94 (her phone check 5:09 PM: 'off' alone left the strip): Chrome treats a window with three or more boxes as a form it may
     fill, and often ignores 'off'; a value it doesn't know marks each box as not fillable at all. */
  const NO_FILL = 'task-planner-field';
  const noAutofill = root => root.querySelectorAll?.('input:not([type=checkbox]):not([type=radio]):not([autocomplete]),textarea:not([autocomplete])').forEach(el => el.setAttribute('autocomplete', NO_FILL));
  noAutofill(document);
  new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches('input,textarea') && !n.hasAttribute('autocomplete') && !/^(checkbox|radio)$/.test(n.type)) n.setAttribute('autocomplete', NO_FILL); noAutofill(n); } }).observe(document.body, { childList: true, subtree: true });
})();
