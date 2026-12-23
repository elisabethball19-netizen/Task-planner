/* Backup and restore. A backup is the whole data document plus a small header, so a backup from
   any older version keeps restoring. Meal Rotation backups are recognized and refused. */
const BACKUP_APP = 'task-planner';

function backupFileName(date = new Date()) {
  // Same dated naming as Meal Rotation, so the newest backup is easy to find.
  const pad = v => String(v).padStart(2, '0'), h = date.getHours();
  return `task-planner-backup ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${(h % 12) || 12}-${pad(date.getMinutes())}${h < 12 ? 'am' : 'pm'}${APP_IS_TEST ? ' test' : ''}.json`;
}

function makeBackup() {
  return { app: BACKUP_APP, version: DATA_VERSION, exportedAt: new Date().toISOString(), data: clone(appData) };
}

function saveBackup() {
  const blob = new Blob([JSON.stringify(makeBackup(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = backupFileName(); a.hidden = true;
  document.body.append(a); a.click();
  // A phone can still be writing a large file after a second; revoking early left a hidden .pending file in Meal Rotation.
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 120000);
}

// Returns the data document from a backup file's text, or throws an Error with a plain message.
function readBackupText(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (_) { throw Error('This file is not a Task Planner backup.'); }
  if (parsed && typeof parsed === 'object' && (Array.isArray(parsed.meals) || Array.isArray(parsed.cats))) throw Error('This is a Meal Rotation backup. Restore it in Meal Rotation.');
  if (!parsed || parsed.app !== BACKUP_APP || !parsed.data) throw Error('This file is not a Task Planner backup.');
  if (!Number.isInteger(parsed.version) || parsed.version > DATA_VERSION) throw Error('This backup comes from a newer version of Task Planner. Update the app first.');
  const data = normalizeData(parsed.data);
  validateData(data);
  return data;
}

function restoreBackupText(text) {
  const data = readBackupText(text);
  appStorage.write(PRE_RESTORE_KEY, appData); // extra safety copy; Undo is the normal way back
  return commitChange('Backup restored', draft => {
    for (const key of Object.keys(draft)) delete draft[key];
    Object.assign(draft, clone(data));
  });
}

function chooseBackupFile() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.json,application/json,*/*';
  input.onchange = async () => {
    const file = input.files?.[0]; if (!file) return;
    try {
      if (restoreBackupText(await file.text())) { markSettingsStart(); showUndoToast('Backup restored'); }   // the X in Settings leaves the backup in place
    } catch (error) { showAppMessage(error.message); }
  };
  input.click();
}
