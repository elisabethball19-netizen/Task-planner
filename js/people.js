/* People (her ask 2026-12-19 21:00): the start of the "People cards and household facts" feature from the concept.
   For now a person is a name, entered once in Settings > People, and packing lists point at people by id
   (js/packing.js). Later the same records can grow into full People cards (birthday, sizes, allergies, school...)
   and household facts can sit beside them, without moving anything: add fields here, nothing else has to change.

   Person shape (data.people): { id, name, birthday ('YYYY-MM-DD' or none, v76), me (true for her own card: tasks picked for
   it stay hers, 2026-12-23), changedAt } (array order is the order on screen). */
function peopleList(data) { return data.people || []; }
// Age in whole years on a date (null with no birthday).
function ageOn(person, date = todayString()) {
  if (!person?.birthday) return null;
  const [by, bm, bd] = person.birthday.split('-').map(Number), [y, m, d] = date.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
/* Age groups (her ask 2026-12-20 08:35-08:37): a packing item can be for Adults, Kids or Little ones, and who that is
   follows the birthdays on the trip's date, so baby things stop once a child grows out of them. Little ones = 2 and
   under (her 'under two', read so her two-year-old counts). No birthday counts as an adult. */
const PEOPLE_GROUPS = [
  { id: 'adults', name: 'Adults', test: a => a == null || a >= 18 },
  { id: 'kids', name: 'Kids', test: a => a != null && a < 18 },
  { id: 'little', name: 'Little ones', test: a => a != null && a <= 2 }
];
function groupMembers(data, groupId, date = todayString()) {
  const g = PEOPLE_GROUPS.find(x => x.id === groupId);
  return g ? peopleList(data).filter(p => g.test(ageOn(p, date))).map(p => p.id) : [];
}
function findPerson(data, id) { return peopleList(data).find(p => p.id === id) || null; }
function personName(data, id) { return findPerson(data, id)?.name || ''; }

// Settings > People: the names as plain lines (tap to edit), + Add a person.
function peopleSettingsHtml() {
  const rows = peopleList(appData).map(p => { const a = ageOn(p); return `<button type="button" class="prep-line" data-person-id="${p.id}">${escapeHtml(a == null ? p.name : `${p.name} · ${a}`)}</button>`; }).join('');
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
    build: body => {
      body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Name" placeholder="Name" value="${escapeHtml(person?.name || '')}">
        <label class="field"><span class="field-label">Birthday</span><input type="date" class="field-input" data-field="birthday" max="${todayString()}" value="${person?.birthday || ''}" aria-label="Birthday"></label>
        <p class="field-hint">Optional. Packing uses it for Kids and Little ones.</p>
        <label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="me"${person?.me ? ' checked' : ''}><span>This is me</span></label>`;
    },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      const me = dialog.panel.querySelector('[data-field=me]').checked;
      const birthday = dialog.panel.querySelector('[data-field=birthday]').value || null;
      if (birthday && birthday > todayString()) throw Error('A birthday can’t be in the future.');
      if (!name) throw Error('Type a name.');
      if (peopleList(appData).some(p => p.id !== person?.id && p.name.toLowerCase() === name.toLowerCase())) throw Error(`${name} is already on the list.`);
      const ok = commitChange(person ? 'Rename person' : 'Add person', d => {
        if (person) { const p = d.people.find(x => x.id === person.id); if (p) { Object.assign(p, { name }); if (birthday) p.birthday = birthday; else delete p.birthday; if (me) p.me = true; else delete p.me; touch(p); }
          // Their birthday in Plan ahead follows a corrected date.
          if (birthday) for (const e of d.events || []) if (e.personId === person.id && e.date !== birthday) touch(Object.assign(e, { date: birthday, born: true }));
        }
        else {
          // Packing items for everyone so far are for the new person too (v72).
          // (Items for an age group pick the new person up by their birthday.)
          const everyone = typeof itemWho === 'function' ? d.packItems.filter(i => d.people.length > 1 && Array.isArray(i.who) && !i.who.some(isWhoGroup) && itemWho(d, i).length === d.people.length) : [];
          const p = touch({ id: newId(), name }); if (birthday) p.birthday = birthday; if (me) p.me = true; d.people.push(p);
          everyone.forEach(i => touch(Object.assign(i, { who: [...i.who, p.id] })));
        }
        // Only one card can be hers.
        if (me) d.people.filter(x => x.me && x.name !== name).forEach(x => { delete x.me; touch(x); });
      });
      after?.(); return ok;
    },
    // Packing items lose this person (just them = shared); trip lists stop counting them.
    onDelete: person ? () => {
      if (!commitChange('Delete person', d => {
        d.people = d.people.filter(p => p.id !== person.id);
        d.tasks.filter(t => t.who === person.id).forEach(t => { delete t.who; touch(t); });   // their tasks become hers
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
