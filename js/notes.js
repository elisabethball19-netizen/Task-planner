/* Notes page (S347, her ask 2026-12-31: 'a notes page that's easily accessible', for 'info to look up later, things to remember
   like keeping track of dietary stuff'). Opened by the notebook at the top of every page, not from the bottom bar. A note that
   belongs to one task stays on the task (openNotesDialog in js/library.js); a list to check off is a to-do list (js/tasklist.js).
   data.notes: [{ id, title, text, pinned?, changedAt }]; title or text can be empty, never both. Pinned ones first, then the
   latest changed. The look is Smorgas Board's Kitchen notes (.kitchen-note-row and its sheet). */
const NOTE_TITLE_MAX = 120, NOTE_TEXT_MAX = 20000;
let noteSearch = '';   // the search box (screen state); empty again each time the page is opened from the top
const noteLines = n => String(n.text || '').split('\n').map(l => l.trim()).filter(Boolean);
const noteName = n => n.title || noteLines(n)[0] || 'Note';
function sortedNotes(data) { return [...data.notes].sort((a, b) => !!b.pinned - !!a.pinned || b.changedAt - a.changedAt); }
// Same length as what it is given, so a match can be marked in the text as written.
const noteFold = s => [...String(s)].map(c => { const l = c === '’' || c === '‘' ? "'" : c.normalize('NFD').charAt(0).toLowerCase(); return l.length === c.length ? l : c; }).join('');
const noteWords = q => [...new Set(noteFold(q).split(/\s+/).filter(Boolean))];
// Every typed word has to be somewhere in the note. line: the line to show under its name, the one with the most of the words.
function findNotes(data, query) {
  const words = noteWords(query), hits = s => words.filter(w => noteFold(s).includes(w)).length;
  return sortedNotes(data).filter(n => hits(`${n.title || ''}\n${n.text || ''}`) === words.length).map(n => {
    const lines = noteLines(n).slice(n.title ? 0 : 1), best = Math.max(0, ...lines.map(hits));
    return { note: n, line: (words.length && best ? lines.find(l => hits(l) === best) : lines[0]) || '' };
  });
}
// The typed words, marked. cut: a long line starts near its first match, so it isn't cut off before it.
function markWords(text, words, cut = false) {
  let low = noteFold(text); const spots = [];
  for (const w of words) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) spots.push([i, i + w.length]);
  spots.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let out = '', at = 0;
  if (cut && spots.length && spots[0][0] > 24) { at = text.lastIndexOf(' ', spots[0][0] - 12) + 1 || spots[0][0]; out = '…'; }
  for (const [from, to] of spots) { if (to <= at) continue; const a = Math.max(from, at); out += `${escapeHtml(text.slice(at, a))}<mark>${escapeHtml(text.slice(a, to))}</mark>`; at = to; }
  return out + escapeHtml(text.slice(at));
}
function noteResults() {
  const words = noteWords(noteSearch), found = findNotes(appData, noteSearch);
  if (!found.length) return `<p class="empty-note">${words.length ? 'No notes match.' : 'No notes yet. Tap + to add things you want to look up later, like paint colors or filter sizes.'}</p>`;
  return found.map(({ note, line }) => `<button type="button" class="note-row" data-note-id="${escapeHtml(note.id)}"><span class="note-row-text"><strong>${markWords(noteName(note), words)}</strong>${line ? `<small>${markWords(line, words, true)}</small>` : ''}</span>${note.pinned ? `<span class="note-pin" role="img" aria-label="Pinned">${icon('pinOn')}</span>` : ''}</button>`).join('');
}
function renderNotes(main) {
  if (!appData.notes.length) noteSearch = '';
  main.innerHTML = `<h2 class="view-page-title" tabindex="-1">Notes</h2><div class="notes-page">${appData.notes.length ? searchLine('note-search', noteSearch, 'Search notes') : ''}<div class="note-list">${noteResults()}</div></div>`;
}
// The notebook opens the page, and a second tap goes back to the page she came from.
function tapNotes() {
  if (settingsOpen() && currentView === 'notes') closeSettings();
  else if (currentView === 'notes') history.back();
  else { noteSearch = ''; showView('notes'); }
}
function handleNotesInput(event) {
  if (!event.target.matches('[data-action-input=note-search]')) return false;
  noteSearch = event.target.value;
  const box = document.querySelector('.note-list'); if (box) box.innerHTML = noteResults();   // only the results, so the keyboard stays up
  return true;
}
function handleNotesClick(event) {
  const row = event.target.closest('.note-row'); if (!row) return false;
  openNote(row.dataset.noteId); return true;
}
const findNote = id => appData.notes.find(n => n.id === id);
// Web addresses in a note can be tapped.
function noteTextHtml(text) {
  return String(text).split(/(https?:\/\/[^\s<>"]+)/).map((part, i) => {
    if (i % 2 === 0) return escapeHtml(part);
    const end = part.match(/[.,;:!?)]*$/)[0], url = part.slice(0, part.length - end.length);
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>${escapeHtml(end)}`;
  }).join('');
}
// A note to read, with its pin and pencil at the top and a box at the bottom that adds a line to it.
function openNote(id) {
  if (!findNote(id)) return null;
  let box, pin;
  const head = () => box.closest('.form-dialog-panel').querySelector('.sheet-header');
  const draw = () => {
    const n = findNote(id); if (!n) return;   // deleted from its editor, which closes this window too
    const title = n.title || 'Note', text = box.querySelector('.note-text');
    head().querySelector('.form-dialog-title').textContent = title; box.closest('.form-dialog').setAttribute('aria-label', title);
    text.innerHTML = String(n.text || '').split('\n').map((l, i) => l.trim() ? `<div class="note-line" data-line-at="${i}">${noteTextHtml(l)}</div>` : '<div class="note-line"><br></div>').join(''); text.hidden = !n.text;
    const label = n.pinned ? 'Unpin note' : 'Pin note'; pin.title = label; pin.setAttribute('aria-label', label); pin.setAttribute('aria-pressed', String(!!n.pinned)); pin.innerHTML = icon(n.pinned ? 'pinOn' : 'pin');
  };
  const add = () => {
    const input = box.querySelector('[data-field=line]'), line = input.value.trim(), n = findNote(id); if (!line || !n) return;
    if ((n.text || '').length + line.length + 1 > NOTE_TEXT_MAX) { dialog.showError('This note is full. Start a new one.'); return; }
    dialog.showError('');
    if (!commitChange('Add to note', d => { const x = d.notes.find(y => y.id === id); x.text = x.text ? `${x.text}\n${line}` : line; touch(x); })) return;
    input.value = ''; const text = box.querySelector('.note-text'); text.scrollTop = text.scrollHeight;
  };
  const dialog = openFormDialog({
    title: 'Note', sheet: true, noSave: true, cancelLabel: 'Close note', refresh: () => draw(),
    // A line typed but not added yet: closing asks (S352's window), and Save there adds it.
    changed: () => !!findNote(id) && !!box.querySelector('[data-field=line]').value.trim(), onSave: () => { add(); return !box.querySelector('[data-field=line]').value.trim(); },
    build: body => {
      box = body; body.classList.add('note-sheet'); body.dataset.noteId = id;
      body.innerHTML = `<div class="note-text"></div><form class="note-add"><input type="text" class="field-input" data-field="line" maxlength="1000" autocomplete="off" enterkeyhint="done" placeholder="Add a line" aria-label="Add a line"><button type="submit" class="iconbtn" title="Add" aria-label="Add">${icon('check')}</button></form>`;
      const form = body.querySelector('form'); form.addEventListener('submit', e => { e.preventDefault(); add(); });
      form.querySelector('button').addEventListener('pointerdown', e => e.preventDefault());   // keeps the keyboard up for the next line
    }
  });
  const button = (name, label, run) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'iconbtn'; b.innerHTML = icon(name); b.title = label; b.setAttribute('aria-label', label); b.onclick = run; head().querySelector('[data-dialog-act=cancel]').before(b); return b; };
  pin = button('pin', 'Pin note', () => { const at = findNote(id); if (at) commitChange(at.pinned ? 'Unpin note' : 'Pin note', d => { const x = d.notes.find(y => y.id === id); if (x.pinned) delete x.pinned; else x.pinned = true; }); });   // no touch(): pinning isn't writing in it, so unpinned it goes back to its place
  head().querySelector('[data-dialog-act=cancel]').classList.add('key-only');   // no X (her picture 2026-12-31, S359): tap outside, swipe down or Back
  button('edit', 'Edit note', () => { const n = findNote(id); if (n) openNoteEditor(n); });
  draw();
  return dialog;
}
function openNoteEditor(note = null) {
  const typed = () => { const value = f => dialog.panel.querySelector(`[data-field=${f}]`).value; return { title: value('title').trim().replace(/\s+/g, ' '), text: value('text').replace(/\r/g, '').replace(/^\s*\n/, '').trimEnd() }; };
  const dialog = openFormDialog({
    title: note ? 'Edit note' : 'New note', saveLabel: 'Save note', deleteLabel: 'Delete note',
    build: body => {
      body.dataset.barCheck = 'keyboard'; body.classList.add('task-editor');
      body.innerHTML = `<label class="field"><span class="field-label">Title</span><input type="text" class="field-input" data-field="title" maxlength="${NOTE_TITLE_MAX}" autocomplete="off" value="${escapeHtml(note?.title || '')}"></label><label class="field"><span class="field-label">Note</span><textarea class="field-input field-notes note-box" data-field="text" maxlength="${NOTE_TEXT_MAX}">${escapeHtml(note?.text || '')}</textarea></label>${note ? `<button type="button" class="add-part" data-note-task>${icon('tasks')}<span>Make a task</span></button>` : ''}`;
      body.querySelector('[data-note-task]')?.addEventListener('click', () => { const now = typed(); if (now.title || now.text.trim()) noteToTask(note.id, now, dialog); else dialog.showError('Type a title or a note.'); });
    },
    onSave: () => {
      const { title, text } = typed();
      if (!title && !text.trim()) throw Error('Type a title or a note.');
      if (note) return title === (note.title || '') && text === (note.text || '') ? true : commitChange('Edit note', d => { const n = d.notes.find(x => x.id === note.id); n.title = title; n.text = text; touch(n); });
      const id = newId();
      if (!commitChange('New note', d => { d.notes.push(touch({ id, title, text })); })) return false;
      if (noteSearch) { noteSearch = ''; renderView(); }
      afterDialogClosed(() => { const row = document.querySelector(`.note-row[data-note-id="${CSS.escape(id)}"]`); if (!row) return; row.scrollIntoView({ block: 'center' }); flashRow(row); });
      return true;
    },
    onDelete: note ? () => {
      if (!commitChange('Delete note', d => { d.notes = d.notes.filter(n => n.id !== note.id); })) return false;
      leaveDialogsThen(() => showUndoToast('Note deleted'));   // the open note under it closes too
    } : null
  });
  return dialog;
}

/* Notes into tasks (S356, her yes 2026-12-31 2:24 PM): hold a line of an opened note for Make a task, or tap Make a task in Edit note for the
   whole note. Quick add opens with the name filled in and no date, and saving it comes back to the note. The note keeps what became a task,
   unless the switch under it is turned on (off at the start). Both changes are one Undo step. */
const TASK_NOTES_MAX = 1000;   // as the box in openNotesDialog
// A line as a task: its bullet goes; one too long for a name is cut at a word, and stands whole in the task's notes.
function lineAsTask(line) {
  const all = String(line).trim().replace(/^(?:[-*•·]\s+)+/, '').replace(/\s+/g, ' ').trim() || String(line).trim();
  if (all.length <= NOTE_TITLE_MAX) return { name: all, notes: '' };
  const cut = all.slice(0, NOTE_TITLE_MAX - 1), at = cut.lastIndexOf(' ');
  return { name: `${cut.slice(0, at > 40 ? at : undefined)}…`, notes: all };
}
// The whole note as a task: its title (or first line) is the name, the rest the task's notes.
function noteAsTask({ title, text }) {
  if (title) return { name: title, notes: String(text || '').trim() };
  const lines = String(text || '').trim().split('\n'), first = lineAsTask(lines[0]);
  return first.notes ? { name: first.name, notes: lines.join('\n') } : { name: first.name, notes: lines.slice(1).join('\n').trim() };
}
let noteTask = null;   // { remove }: the switch, kept while Quick add swaps to its Repeats form and back
document.addEventListener('change', e => { if (noteTask && e.target.matches?.('[data-note-remove]')) noteTask.remove = e.target.checked; });
// take(draft, remove) changes the note; back(done) runs once Quick add has closed; over: the window it takes the place of.
function quickAddFromNote({ name, notes }, { removeText, restText, take, back = () => {}, over = null }) {
  const state = noteTask = { remove: false }, cut = notes.length > TASK_NOTES_MAX;   // what doesn't fit in the task has to stay in the note
  const list = {
    extra: () => `${notes ? `<p class="field-hint">${cut ? 'Only the first part of this fits in the task’s notes, so your note stays as it is.' : restText}</p>` : ''}${cut ? '' : `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-note-remove${state.remove ? ' checked' : ''}><span>${removeText}</span></label>`}`,
    put: (d, ids) => { if (notes) { const t = d.tasks.find(x => x.id === ids[0]); t.notes = notes.slice(0, TASK_NOTES_MAX).trim(); touch(t); } take(d, state.remove); },
    // It went out of sight, so it says so (UI rule 95).
    land: ids => { afterDialogClosed(() => back(() => showUndoToast(`“${findTask(ids[0])?.name || name}” is in your tasks`))); return true; }
  };
  const open = () => openQuickAdd({ name, when: 'none', list });
  return over ? swapDialog(over, open) : open();
}
// What a hold on a line of an opened note offers.
function openNoteLine(id, at) {
  const line = findNote(id)?.text.split('\n')[at]?.trim(); if (!line) return null;
  const act = {
    task: () => quickAddFromNote(lineAsTask(line), { over: dialog, removeText: 'Remove from note', restText: 'The whole line goes in the task’s notes.', back: done => {
      if (findNote(id)) done(); else leaveDialogsThen(done);   // it was all there was in the note
    }, take: (d, remove) => {
      const n = remove && d.notes.find(x => x.id === id); if (!n) return;
      const lines = n.text.split('\n'), i = lines[at]?.trim() === line ? at : lines.findIndex(l => l.trim() === line); if (i < 0) return;
      lines.splice(i, 1); n.text = lines.join('\n').trimEnd(); touch(n);
      if (!n.title && !n.text.trim()) d.notes = d.notes.filter(x => x !== n);
    } }),
    copy: () => { dialog.close(); copyText(line).then(ok => showNote(ok ? 'Copied' : 'Could not copy that.')); },
    edit: () => { const n = findNote(id); if (n) swapDialog(dialog, () => openNoteEditor(n)); }
  };
  const dialog = openFormDialog({
    title: line.length > 70 ? `${line.slice(0, 68).trimEnd()}…` : line, label: 'Options for this line', sheet: true, noSave: true,
    build: body => {
      body.innerHTML = `<div class="sheet-choices">${[['task', 'tasks', 'Make a task'], ['copy', 'copy', 'Copy line'], ['edit', 'edit', 'Edit note']].map(([key, ic, text]) => `<button type="button" class="sheet-choice sheet-action" data-note-line="${key}">${icon(ic)}<span>${text}</span></button>`).join('')}</div>`;
      body.addEventListener('click', e => { const b = e.target.closest('[data-note-line]'); if (b) act[b.dataset.noteLine](); });
    }
  });
  return dialog;
}
// From Edit note: what was typed there is saved along with the task, and that window closes too.
function noteToTask(id, now, editor) {
  return quickAddFromNote(noteAsTask(now), { removeText: 'Delete this note', restText: 'The rest of your note goes in the task’s notes.', back: done => {
    if (!findNote(id)) { leaveDialogsThen(done); return; }
    editor.close(); afterDialogClosed(done);
  }, take: (d, remove) => {
    const n = d.notes.find(x => x.id === id); if (!n) return;
    if (remove) d.notes = d.notes.filter(x => x !== n);
    else if (n.title !== now.title || n.text !== now.text) { n.title = now.title; n.text = now.text; touch(n); }
  } });
}
