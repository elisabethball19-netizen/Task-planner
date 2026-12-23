/* Restock (S1): household supplies and the list of what is running low.
   Supply shape (data.supplies): { id, name, low (true = on the Restock list), lowSince (time it was marked), changedAt }
   Version 1 is one tap: the switch on a supply puts it on the list; ticking it there means bought; All bought clears
   the list in one tap (her S1 phone test, 2026-12-18). No usage counting.
   The list itself comes from restockList(), a plain function. The look copies Meal Rotation's shopping list
   (.master-grocery-item rows: 40px, 5px padding, thin #eee line, tick box then name). */
const STARTER_SUPPLIES = ['Dish soap', 'Dishwasher pods', 'Laundry detergent', 'All-purpose cleaner', 'Glass cleaner', 'Toilet cleaner',
  'Sponges', 'Paper towels', 'Toilet paper', 'Trash bags', 'Furnace filters', 'Light bulbs', 'Batteries'];

function makeSupply(name) { return touch({ id: newId(), name, low: false, lowSince: null }); }
// What to buy, oldest first (the thing that ran low first is at the top).
function restockList(data) { return data.supplies.filter(s => s.low).sort((a, b) => (a.lowSince || 0) - (b.lowSince || 0)); }
// D9: the To buy list as Meal Rotation reads it (its Shopping List, under Restock). since tells one time of running low
// from the next, so a supply marked low again comes back unticked there.
function restockHandoff(data) { return { app: 'task-planner', version: 1, items: restockList(data).map(s => ({ id: s.id, name: s.name, since: s.lowSince || 0 })) }; }
function suppliesByName(data) { return [...data.supplies].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })); }
function findSupply(id) { return appData.supplies.find(s => s.id === id); }

function renderRestock(main) {
  const head = `<div class="page-title-row"><h2 class="view-page-title" tabindex="-1">Restock List</h2>
    <button type="button" class="iconbtn" data-action="add-supply" title="Add supply" aria-label="Add supply">${icon('plus')}</button></div>`;
  if (!appData.supplies.length) {
    main.innerHTML = head + `<section class="welcome-card restock-welcome"><p class="welcome-copy">Keep a list of the cleaning products and household stock you buy. When something is nearly out, switch it on and it goes on your To buy list.</p>
      <div class="welcome-actions"><button type="button" class="welcome-primary" data-action="starter-supplies">Add common supplies</button>
      <button type="button" class="welcome-secondary" data-action="add-supply">Add my own</button></div></section>`;
    return;
  }
  const low = restockList(appData);
  const toBuy = low.length ? low.map(s => `<div class="restock-item" data-supply-id="${s.id}"><label class="restock-hit"><input type="checkbox" class="done-check" data-bought="${s.id}" aria-label="Bought: ${escapeHtml(s.name)}"><span class="restock-name">${escapeHtml(s.name)}</span></label></div>`).join('')
    : '<p class="restock-empty">Nothing to buy right now.</p>';
  const all = suppliesByName(appData).map(s => `<div class="supply-item" data-supply-id="${s.id}">
      <input type="checkbox" class="preference-switch" role="switch" data-low="${s.id}" aria-label="Running low: ${escapeHtml(s.name)}"${s.low ? ' checked' : ''}>
      <button type="button" class="supply-name" data-action="edit-supply" aria-label="Edit ${escapeHtml(s.name)}">${escapeHtml(s.name)}</button></div>`).join('');
  // Tick all: one tap marks the whole list bought (her S1 phone test, 2026-12-18; icon from Meal Rotation's select all).
  // "Reset all" is a button beside the To buy heading, like Busy week / Light week (her v21 look, 2026-12-18).
  const allBought = low.length ? '<button type="button" class="week-nudge restock-all" data-action="all-bought">Reset all</button>' : '';
  // Only when Meal Rotation is in use on this phone (it writes its own hand-off).
  const tip = readMealHandoff() ? '<p class="field-hint" data-restock-tip>What’s on To buy also shows on Meal Rotation’s Shopping List, under Restock.</p>' : '';
  main._tips = null;
  main.innerHTML = head + tip + `<div class="restock-head"><p class="days-group-label restock-label">To buy</p>${allBought}</div><div class="restock-list">${toBuy}</div>
    <p class="days-group-label restock-label">All supplies</p><div class="supply-list">${all}</div>`;
  dismissibleTip(main, main.querySelector('[data-restock-tip]'), 'restock-groceries');
  main.querySelector('.tip-restore')?.remove();   // as on the packing pages: a page has no corner for the (i) button
}

function setLow(id, low, label = low ? 'Running low' : 'Off the list') {
  if (!findSupply(id)) return false;
  return commitChange(label, d => { touch(Object.assign(d.supplies.find(s => s.id === id), { low, lowSince: low ? Date.now() : null })); });
}

function openSupplyDialog(supply = null) {
  const dialog = openFormDialog({
    title: supply ? 'Edit supply' : 'New supply', deleteLabel: 'Delete supply',
    build: body => { body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Supply name" placeholder="Supply name" value="${escapeHtml(supply?.name || '')}">`; },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      if (!name) throw Error('Give the supply a name.');
      const clash = appData.supplies.find(s => s.id !== supply?.id && s.name.toLowerCase() === name.toLowerCase());
      if (clash) throw Error(`${clash.name} is already on your supplies.`);
      if (supply) return name === supply.name || commitChange('Edit supply', d => { touch(Object.assign(d.supplies.find(s => s.id === supply.id), { name })); });
      return commitChange('Add supply', d => { d.supplies.push(makeSupply(name)); });
    },
    onDelete: supply ? () => {
      if (commitChange('Delete supply', d => { d.supplies = d.supplies.filter(s => s.id !== supply.id); })) showUndoToast(`${supply.name} deleted`);
    } : null
  });
}

function handleRestockClick(event) {
  const button = event.target.closest('[data-action]'); if (!button) return false;
  const id = button.closest('[data-supply-id]')?.dataset.supplyId;
  switch (button.dataset.action) {
    case 'add-supply': openSupplyDialog(); break;
    case 'starter-supplies': commitChange('Add common supplies', d => { STARTER_SUPPLIES.forEach(n => d.supplies.push(makeSupply(n))); }) && showUndoToast('Common supplies added'); break;
    case 'edit-supply': openSupplyDialog(findSupply(id)); break;
    case 'all-bought': {
      const ids = restockList(appData).map(s => s.id); if (!ids.length) break;
      if (commitChange('All bought', d => { d.supplies.filter(s => ids.includes(s.id)).forEach(s => touch(Object.assign(s, { low: false, lowSince: null }))); }))
        showUndoToast(ids.length === 1 ? '1 item bought' : `${ids.length} items bought`);
      break;
    }
    default: return false;
  }
  return true;
}
function handleRestockChange(event) {
  const sw = event.target.closest('[data-low]');
  if (sw) { setLow(sw.dataset.low, sw.checked); return true; }
  const box = event.target.closest('[data-bought]'); if (!box) return false;
  const supply = findSupply(box.dataset.bought);
  if (box.checked && setLow(supply.id, false, 'Bought')) showUndoToast(`${supply.name}: bought`);
  return true;
}
