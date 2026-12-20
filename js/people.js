/* People (her ask 2026-12-19 21:00): the start of the "People cards and household facts" feature from the concept.
   For now a person is a name, entered once in Settings > People, and packing lists point at people by id
   (js/packing.js). Later the same records can grow into full People cards (birthday, sizes, allergies, school...)
   and household facts can sit beside them, without moving anything: add fields here, nothing else has to change.

   Person shape (data.people): { id, name, changedAt } (array order is the order on screen). */
function peopleList(data) { return data.people || []; }
function findPerson(data, id) { return peopleList(data).find(p => p.id === id) || null; }
function personName(data, id) { return findPerson(data, id)?.name || ''; }

// Settings > People: the names as plain lines (tap to edit), + Add a person.
function peopleSettingsHtml() {
  const rows = peopleList(appData).map(p => `<button type="button" class="prep-line" data-person-id="${p.id}">${escapeHtml(p.name)}</button>`).join('');
  return `<div class="prep-lines people-lines">${rows || '<p class="cal-none">Add your family once; packing lists use it for each person’s bag.</p>'}</div>
    <button type="button" class="add-part" data-action="add-person">${icon('plus')}<span>Add a person</span></button>`;
}
function renderPeopleSlot() { const slot = document.getElementById('peopleSlot'); if (slot) slot.innerHTML = peopleSettingsHtml(); }
// The same list in a window (from the master packing list).
function openPeopleDialog(after = null) {
  let body;
  const draw = () => { body.innerHTML = peopleSettingsHtml(); after?.(); };
  const dialog = openFormDialog({
    title: 'People', noSave: true, refresh: () => { body.innerHTML = peopleSettingsHtml(); },
    build: b => {
      body = b; b.classList.add('cal-dialog');
      b.addEventListener('click', e => {
        const row = e.target.closest('[data-person-id]');
        if (row) openPersonDialog(findPerson(appData, row.dataset.personId), draw);
        else if (e.target.closest('[data-action=add-person]')) openPersonDialog(null, draw);
      });
      draw();
    },
    onSave: () => true
  });
  return dialog;
}
function openPersonDialog(person, after = null) {
  const dialog = openFormDialog({
    title: person ? 'Edit person' : 'Add a person', deleteLabel: 'Delete person',
    build: body => { body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Name" placeholder="Name" value="${escapeHtml(person?.name || '')}">`; },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      if (!name) throw Error('Type a name.');
      if (peopleList(appData).some(p => p.id !== person?.id && p.name.toLowerCase() === name.toLowerCase())) throw Error(`${name} is already on the list.`);
      const ok = commitChange(person ? 'Rename person' : 'Add person', d => {
        if (person) { const p = d.people.find(x => x.id === person.id); if (p) touch(Object.assign(p, { name })); }
        else {
          // Packing items for everyone so far are for the new person too (v72).
          const everyone = typeof itemWho === 'function' ? d.packItems.filter(i => d.people.length > 1 && itemWho(d, i).length === d.people.length) : [];
          const p = touch({ id: newId(), name }); d.people.push(p);
          everyone.forEach(i => touch(Object.assign(i, { who: [...itemWho({ ...d, people: d.people.slice(0, -1) }, i), p.id] })));
        }
      });
      after?.(); return ok;
    },
    // Packing items just for this person become Each person; trip lists stop counting them.
    onDelete: person ? () => {
      if (!commitChange('Delete person', d => {
        d.people = d.people.filter(p => p.id !== person.id);
        if (typeof forgetPersonInPacking === 'function') forgetPersonInPacking(d, person.id);
      })) return false;
      after?.(); afterDialogClosed(() => showUndoToast(`${person.name} deleted`)); return true;
    } : null
  });
  return dialog;
}
// Taps on Settings > People (the panel is redrawn by updateTopActions).
document.addEventListener('click', e => {
  if (!e.target.closest('#peopleSlot')) return;
  const row = e.target.closest('[data-person-id]');
  if (row) openPersonDialog(findPerson(appData, row.dataset.personId));
  else if (e.target.closest('[data-action=add-person]')) openPersonDialog(null);
});
