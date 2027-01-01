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
  noteBackup({ saved: localDateString(), asked: null });
}

/* Backup reminder (her go 2026-12-23; Meal Rotation asks once, a week after first use). The first one comes 2 days after
   the start (7 before S227), then one 30 days after the last backup or the last reminder, so it never nags. Kept outside the data
   (which day a backup was saved belongs to this phone, not to a backup). { first, saved, asked }: dates or null. */
const BACKUP_NOTE_KEY = 'ui:backupReminder', BACKUP_FIRST_DAYS = 2, BACKUP_EVERY_DAYS = 30;
function backupNote() { const v = appStorage.read(BACKUP_NOTE_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
function noteBackup(patch) { const ok = appStorage.write(BACKUP_NOTE_KEY, { ...backupNote(), ...patch }); if (typeof renderBackupLine === 'function') renderBackupLine(); return ok; }
// Whether to ask today (plain function): last = the later of the last backup and the last reminder.
function backupDue(note, today) {
  const last = [note.saved, note.asked].filter(isDateString).sort().pop();
  if (last) return daysBetween(last, today) >= BACKUP_EVERY_DAYS;
  return isDateString(note.first) && daysBetween(note.first, today) >= BACKUP_FIRST_DAYS;
}
function backupLineText() { const { saved } = backupNote(); return saved ? `Last backup saved from this phone: ${friendlyDate(saved)}.` : 'No backup saved from this phone yet.'; }
// Called when the app opens or comes back; never on top of another window. Returns true when it asked.
function maybeRemindBackup() {
  if (openDialogs.length || document.querySelector('.app-message-overlay') || settingsOpen() || currentView !== 'today' || document.hidden || dataLoadNote || !appData.tasks.length) return false;
  const today = localDateString(), note = backupNote();
  if (!isDateString(note.first)) { noteBackup({ first: today }); return false; }
  // Counted as asked only when that can be remembered, or it would ask on every open.
  if (!backupDue(note, today) || !noteBackup({ asked: today })) return false;
  const dialog = openFormDialog({
    title: 'Save a backup?', noSave: true, cancelLabel: 'Not now',
    build: body => {
      body.innerHTML = `<p class="backup-copy">Your tasks are saved only in this phone’s browser. Clearing the browser’s data, or turning the browser off, can erase them all. A backup file keeps a copy.</p><button type="button" class="welcome-primary" data-backup-now>Save backup</button>`;
      body.querySelector('[data-backup-now]').onclick = () => { dialog.close(); saveBackup(); };
    }
  });
  return true;
}

// Returns the data document from a backup file's text, or throws an Error with a plain message.
function readBackupText(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (_) { throw Error('This file is not a Smorgas Chored backup.'); }
  if (parsed && typeof parsed === 'object' && (Array.isArray(parsed.meals) || Array.isArray(parsed.cats))) throw Error('This is a Smorgas Board backup. Restore it in Smorgas Board.');
  if (!parsed || parsed.app !== BACKUP_APP || !parsed.data) throw Error('This file is not a Smorgas Chored backup.');
  if (!Number.isInteger(parsed.version) || parsed.version > DATA_VERSION) throw Error('This backup comes from a newer version of Smorgas Chored. Update the app first.');
  const data = normalizeData(parsed.data);
  validateData(data);
  return data;
}

function restoreBackupText(text) {
  const data = readBackupText(text);
  appStorage.write(PRE_RESTORE_KEY, appData); // extra safety copy; Undo is the normal way back
  appStorage.remove(SHARED_KNOWN_KEY);   // events from Smorgas Board added since that backup come back (O26, js/calendar.js)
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
      if (restoreBackupText(await file.text())) { noteBackup({ asked: localDateString() }); markSettingsStart(); showUndoToast('Backup restored'); }   // the X in Settings leaves the backup in place
    } catch (error) { showAppMessage(error.message); }
  };
  input.click();
}
