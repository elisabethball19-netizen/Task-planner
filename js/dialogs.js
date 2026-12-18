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
