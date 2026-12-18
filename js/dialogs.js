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

let undoToastTimer = null;
function showUndoToast(message) {
  document.querySelector('.undo-toast')?.remove(); clearTimeout(undoToastTimer);
  const toast = document.createElement('div'); toast.className = 'undo-toast'; toast.setAttribute('role', 'status');
  const text = document.createElement('span'); text.textContent = message;
  const undo = document.createElement('button'); undo.type = 'button'; undo.textContent = 'Undo';
  undo.onclick = () => { toast.remove(); clearTimeout(undoToastTimer); undoChange(); };
  toast.append(text, undo); document.body.append(toast);
  undoToastTimer = setTimeout(() => toast.remove(), 5000);
}

/* Form dialog, copied from Meal Rotation's Edit group dialog (.recipe-timer-dialog):
   white rounded panel, bold title, fields, and an icon row at the bottom (check, trash, X).
   Opening is a history step, so Android Back cancels it. Returns { panel, close }. */
const openDialogs = [];
function openFormDialog({ title, label = title, build, onSave, onDelete = null, deleteLabel = 'Delete' }) {
  const overlay = document.createElement('div'); overlay.className = 'form-dialog';
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', label);
  const panel = document.createElement('div'); panel.className = 'form-dialog-panel';
  const heading = document.createElement('strong'); heading.className = 'form-dialog-title'; heading.textContent = title;
  const body = document.createElement('div'); body.className = 'form-dialog-body';
  const error = document.createElement('p'); error.className = 'form-dialog-error'; error.setAttribute('role', 'status');
  const actions = document.createElement('div'); actions.className = 'form-dialog-actions';
  const iconButton = (name, text) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'iconbtn'; b.title = text; b.setAttribute('aria-label', text); b.innerHTML = icon(name); return b; };
  const save = iconButton('check', 'Save'); actions.append(save);
  let remove = null; if (onDelete) { remove = iconButton('trash', deleteLabel); actions.append(remove); }
  const cancel = iconButton('close', 'Cancel'); actions.append(cancel);
  panel.append(heading, body, error, actions); overlay.append(panel);
  const entry = { overlay, closed: false };
  const close = () => {
    if (entry.closed) return; entry.closed = true;
    overlay.remove(); openDialogs.splice(openDialogs.indexOf(entry), 1);
    if (history.state?.taskPlannerDialog) history.back();
  };
  entry.close = () => { entry.closed = true; overlay.remove(); openDialogs.splice(openDialogs.indexOf(entry), 1); };
  build(body);
  save.onclick = () => {
    error.textContent = '';
    try { if (onSave() !== false) close(); } catch (e) { error.textContent = e.message; }
  };
  if (remove) remove.onclick = () => { if (onDelete() !== false) close(); };
  cancel.onclick = close;
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  document.querySelector('.undo-toast')?.remove(); // a toast would sit on top of the dialog
  history.pushState({ ...history.state, taskPlannerDialog: true }, '');
  openDialogs.push(entry); document.body.append(overlay);
  body.querySelector('input:not([type=date]), select, textarea')?.focus({ preventScroll: true });
  return { panel: body, close, showError: text => { error.textContent = text; } };
}
// Android Back closes the top dialog first (listener runs before the app's own).
window.addEventListener('popstate', event => {
  const top = openDialogs[openDialogs.length - 1];
  if (top && !event.state?.taskPlannerDialog) { top.close(); event.stopImmediatePropagation(); }
});
