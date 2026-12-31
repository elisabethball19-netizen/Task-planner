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
    text.innerHTML = noteTextHtml(n.text); text.hidden = !n.text;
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
    build: body => {
      box = body; body.classList.add('note-sheet');
      body.innerHTML = `<div class="note-text"></div><form class="note-add"><input type="text" class="field-input" data-field="line" maxlength="1000" autocomplete="off" enterkeyhint="done" placeholder="Add a line" aria-label="Add a line"><button type="submit" class="iconbtn" title="Add" aria-label="Add">${icon('check')}</button></form>`;
      const form = body.querySelector('form'); form.addEventListener('submit', e => { e.preventDefault(); add(); });
      form.querySelector('button').addEventListener('pointerdown', e => e.preventDefault());   // keeps the keyboard up for the next line
    }
  });
  const button = (name, label, run) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'iconbtn'; b.innerHTML = icon(name); b.title = label; b.setAttribute('aria-label', label); b.onclick = run; head().querySelector('[data-dialog-act=cancel]').before(b); return b; };
  pin = button('pin', 'Pin note', () => { const at = findNote(id); if (at) commitChange(at.pinned ? 'Unpin note' : 'Pin note', d => { const x = d.notes.find(y => y.id === id); if (x.pinned) delete x.pinned; else x.pinned = true; }); });   // no touch(): pinning isn't writing in it, so unpinned it goes back to its place
  button('edit', 'Edit note', () => { const n = findNote(id); if (n) openNoteEditor(n); });
  draw();
  return dialog;
}
function openNoteEditor(note = null) {
  const dialog = openFormDialog({
    title: note ? 'Edit note' : 'New note', saveLabel: 'Save note', deleteLabel: 'Delete note',
    build: body => {
      body.dataset.barCheck = 'keyboard'; body.classList.add('task-editor');
      body.innerHTML = `<label class="field"><span class="field-label">Title</span><input type="text" class="field-input" data-field="title" maxlength="${NOTE_TITLE_MAX}" autocomplete="off" value="${escapeHtml(note?.title || '')}"></label><label class="field"><span class="field-label">Note</span><textarea class="field-input field-notes note-box" data-field="text" maxlength="${NOTE_TEXT_MAX}">${escapeHtml(note?.text || '')}</textarea></label>`;
    },
    onSave: () => {
      const value = f => dialog.panel.querySelector(`[data-field=${f}]`).value, title = value('title').trim().replace(/\s+/g, ' '), text = value('text').replace(/\r/g, '').replace(/^\s*\n/, '').trimEnd();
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
