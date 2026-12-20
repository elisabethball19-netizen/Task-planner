/* Packing lists (O6, her answers 2026-12-19 20:07-20:28 in the thread "Build master packing checklist").
   One master packing list of everything she might take, in sections she names (starters below). Each trip in
   Plan ahead keeps its own list, picked from the master list, ticked while packing. Kinds of trip (Camping,
   Family visit...) are learned, not tagged by hand: the first trip of a kind sets that kind's items; later trips of
   that kind start with them ticked on, and an "Update <kind> list" button appears when a trip's list differs.
   Amounts: per day (+ extra) or a set number; days, not nights (Fri-Sun = 3); a trip can change its own amount.
   Items with an amount are ticked one at a time ("Socks · 2 of 6"). Notes are kept per kind of trip and shown on
   the next trip of that kind; a note becomes a packing item or a prep task with one tap.

   Shapes:
   packSections: { id, name, changedAt } (array order is the order on screen; items with no section show under Other)
   packItems:    { id, name, sectionId (or null), amount (null, or { per: 'day' | 'trip', n, plus }), changedAt }
   tripTypes:    { id, name, itemIds: [packItem ids], learnedFrom ('<eventId>@<start>' while the first trip of
                   the kind is still setting its items, else null), notes: [{ id, text, date (start of the trip
                   it was written for, or null), used (null | 'pack' | 'prep') }], changedAt }
   On a trip event: packing: { '<start of that time>': { typeId, items: [{ id, itemId, name (kept so past lists
                   stay readable), count (this trip's own amount, or null), got }], autoPack } }
   Every repeat of a trip gets a fresh list; past ones stay as they were. The plain functions come first. */
const PACK_STARTER_SECTIONS = [['pack-clothes', 'Clothes'], ['pack-toiletries', 'Toiletries'], ['pack-medicine', 'Medicine'],
  ['pack-electronics', 'Electronics'], ['pack-documents', 'Documents'], ['pack-gear', 'Gear']];
const PACK_LOOKAHEAD = 180;   // Quick add offers trips starting within about six months
const PACK_MAX = 99;

function packSections(data) {
  return data.settings?.packSetup ? data.packSections : PACK_STARTER_SECTIONS.map(([id, name]) => ({ id, name, changedAt: 0 }));
}
// The starter sections become real records with the first packing change.
function ensurePackSetup(d) {
  if (d.settings.packSetup) return;
  d.packSections = [...PACK_STARTER_SECTIONS.filter(([id]) => !d.packSections.some(s => s.id === id)).map(([id, name]) => touch({ id, name })), ...d.packSections];
  d.settings.packSetup = true;
}
function packSectionName(data, id) { return packSections(data).find(s => s.id === id)?.name || 'Other'; }
function packKey(event, start) { return `${event.id}@${start}`; }
function packNameKey(name) { return String(name || '').trim().toLowerCase().replace(/\s+/g, ' '); }
function findPackItemByName(data, name) { const k = packNameKey(name); return k ? data.packItems.find(i => packNameKey(i.name) === k) || null : null; }

// How many to take: per day uses the trip's days (both ends counted), a set number stays; null = just one.
function packAmount(item, days) {
  const a = item?.amount; if (!a) return null;
  const n = a.per === 'day' ? (Number(a.n) || 0) * days + (Number(a.plus) || 0) : Number(a.n) || 0;
  return Math.max(1, Math.min(PACK_MAX, n));
}
function amountText(item) {
  const a = item?.amount; if (!a) return '';
  return a.per === 'day' ? `${a.n} per day${a.plus ? ` + ${a.plus}` : ''}` : `Take ${a.n}`;
}
// The time of a trip a list is for: the one under way, else the next, else the last one.
function tripStartFor(event, today) {
  const now = occurrenceOn(event, today) || startsBetween(event, today, addDays(today, 800))[0];
  if (now) return now;
  const k = lastStartIndex(event, today); return k >= 0 ? startAt(event, k) : event.date;
}
function tripDays(event) { return rangeDays(event); }
function packList(event, start) { return event?.packing?.[start] || null; }
function packNeed(data, event, entry) {
  const item = data.packItems.find(i => i.id === entry.itemId);
  return Math.max(1, Math.min(PACK_MAX, entry.count ?? packAmount(item, tripDays(event)) ?? 1));
}
// The trip's rows by section (master order, Other last), A to Z inside each.
function packRows(data, event, start) {
  const list = packList(event, start); if (!list) return [];
  const order = new Map(packSections(data).map((s, i) => [s.id, i]));
  return list.items.map(entry => {
    const item = data.packItems.find(i => i.id === entry.itemId) || null, need = packNeed(data, event, entry);
    const sectionId = item && order.has(item.sectionId) ? item.sectionId : null;
    return { entry, item, name: item?.name || entry.name, need, got: Math.min(entry.got || 0, need), counted: need > 1, sectionId };
  }).sort((a, b) => (order.get(a.sectionId) ?? 1e6) - (order.get(b.sectionId) ?? 1e6) || a.name.localeCompare(b.name));
}
function packAllDone(data, event, start) { const rows = packRows(data, event, start); return rows.length > 0 && rows.every(r => r.got >= r.need); }
// The trip's Pack prep task (the starter one, or one she named "Pack ...").
function isPackPrep(prep) { return prep?.id === 'trip-pack' || /^pack\b/i.test(prep?.name || ''); }
function packPrepOf(data, event) { return [...prepListFor(data, 'trip').prep, ...(event.extraPrep || [])].find(isPackPrep) || null; }
// Trips under way or starting soon, nearest first (for Quick add).
function upcomingTrips(data, today, days = PACK_LOOKAHEAD) {
  return (data.events || []).filter(e => e.kind === 'trip').map(e => ({ event: e, start: occurrenceOn(e, today) || startsBetween(e, today, addDays(today, days))[0] }))
    .filter(x => x.start).sort((a, b) => a.start.localeCompare(b.start) || a.event.name.localeCompare(b.event.name));
}
// Does this trip's list differ from its kind's items? (Not while this trip is still setting them.)
function packTypeDiffers(data, event, start) {
  const list = packList(event, start), type = list && data.tripTypes.find(t => t.id === list.typeId);
  if (!type || type.learnedFrom === packKey(event, start)) return false;
  const mine = new Set(list.items.map(x => x.itemId).filter(id => data.packItems.some(i => i.id === id)));
  const theirs = new Set(type.itemIds.filter(id => data.packItems.some(i => i.id === id)));
  return mine.size !== theirs.size || [...mine].some(id => !theirs.has(id));
}
// Notes for a kind of trip, newest trip first.
function packNotes(type) { return [...(type?.notes || [])].sort((a, b) => (b.date || '').localeCompare(a.date || '')); }

/* ---------- changes (each inside commitChange) ---------- */
function packListDraft(d, eventId, start) {
  const event = d.events.find(e => e.id === eventId); if (!event) return {};
  event.packing = { ...(event.packing || {}) };
  if (!event.packing[start]) event.packing[start] = { typeId: null, items: [], autoPack: false };
  else event.packing[start] = { ...event.packing[start], items: event.packing[start].items.map(x => ({ ...x })) };
  return { event, list: event.packing[start] };
}
function addToTripList(d, list, itemIds) {
  for (const id of itemIds) {
    const item = d.packItems.find(i => i.id === id);
    if (item && !list.items.some(x => x.itemId === id)) list.items.push({ id: newId(), itemId: id, name: item.name, count: null, got: 0 });
  }
}
// New master items from names (one per line); a name already there is reused. Returns their ids.
function addPackItems(d, names, sectionId) {
  const ids = [];
  for (const raw of names) {
    const name = raw.trim(); if (!name) continue;
    let item = findPackItemByName(d, name);
    if (!item) { item = touch({ id: newId(), name, sectionId: sectionId || null, amount: null }); d.packItems.push(item); }
    if (!ids.includes(item.id)) ids.push(item.id);
  }
  return ids;
}
// After every change to a trip's list: the first trip of a kind keeps setting its items, and the Pack prep task
// ticks itself when everything is packed (and unticks if something comes off before the day is over).
function packAfter(d, event, start, list) {
  const key = packKey(event, start), type = d.tripTypes.find(t => t.id === list.typeId);
  if (type && type.learnedFrom === key) touch(Object.assign(type, { itemIds: list.items.map(x => x.itemId).filter(id => d.packItems.some(i => i.id === id)) }));
  const prep = packPrepOf(d, event); if (!prep) return;
  const k = prepDoneKey(event, prep.id, start), all = packAllDone(d, event, start);
  event.done = { ...(event.done || {}) };
  if (all && !event.done[k]) { event.done[k] = todayString(); list.autoPack = true; }
  else if (!all && list.autoPack && event.done[k]) { delete event.done[k]; list.autoPack = false; }
}
// One change to one trip's list, as one Undo step.
function packChange(label, eventId, start, fn) {
  return commitChange(label, d => {
    ensurePackSetup(d);
    const { event, list } = packListDraft(d, eventId, start); if (!event) return;
    fn(d, event, list);
    packAfter(d, event, start, list);
    touch(event);
  });
}
// Picking a kind: its items are added; the first trip of a new kind starts setting it; another trip ends that.
function setTripType(d, event, start, list, typeId) {
  list.typeId = typeId;
  const type = d.tripTypes.find(t => t.id === typeId); if (!type) return;
  const key = packKey(event, start);
  if (!type.itemIds.length && !type.learnedFrom) type.learnedFrom = key;
  else if (type.learnedFrom && type.learnedFrom !== key) type.learnedFrom = null;
  addToTripList(d, list, type.itemIds);
  touch(type);
}
function tickPack(eventId, start, entryId, how) {
  const before = packRows(appData, appData.events.find(e => e.id === eventId), start).find(r => r.entry.id === entryId); if (!before) return false;
  return packChange(how === 'tap' && before.got >= before.need ? 'Unpacked' : 'Packed', eventId, start, (d, event, list) => {
    const e = list.items.find(x => x.id === entryId); if (!e) return;
    const need = packNeed(d, event, e), got = Math.min(e.got || 0, need);
    e.got = how === 'all' ? need : how === 'less' ? Math.max(0, got - 1) : got >= need ? 0 : got + 1;
  });
}

/* ---------- screens ---------- */
const packDateText = (event, start) => { const end = addDays(start, spanDays(event)), n = tripDays(event); return `${eventDateText(start)}${end !== start ? ` – ${eventDateText(end)}` : ''} · ${n === 1 ? '1 day' : `${n} days`}`; };

/* A trip's packing list: kind of trip, notes for that kind, then the items by section with tick boxes
   (Restock's rows). Every tap saves at once (Undo in the top bar), so the window has no check. */
function openPackingList(eventId, start = null, after = null) {
  const first = appData.events.find(e => e.id === eventId); if (!first) return null;
  start = start || tripStartFor(first, todayString());
  let body, openRow = null;
  const draw = () => {
    const event = appData.events.find(e => e.id === eventId);
    if (!event) { dialog.close(); return; }
    const list = packList(event, start), type = list && appData.tripTypes.find(t => t.id === list.typeId), rows = packRows(appData, event, start);
    const kinds = appData.tripTypes.map(t => `<button type="button" class="week-nudge" data-pack-type="${t.id}" aria-pressed="${t.id === type?.id}">${escapeHtml(t.name)}</button>`).join('');
    let html = `<p class="pack-trip"><strong>${escapeHtml(event.name)}</strong><span>${escapeHtml(packDateText(event, start))}</span></p>
      <div class="field">${sectionHead('Kind of trip')}<div class="quick-choices pack-kinds">${kinds}<button type="button" class="week-nudge pack-new-kind" data-action="new-kind">${icon('plus')}<span>New kind</span></button></div>
      ${type && type.learnedFrom === packKey(event, start) ? `<p class="field-hint" data-learn-tip>This list becomes your ${escapeHtml(type.name)} list for next time.</p>` : ''}
      ${!appData.tripTypes.length ? '<p class="field-hint" data-kind-tip>Name the kind of trip, like Camping. Your next trip of that kind starts from this list.</p>' : ''}</div>`;
    // Notes for this kind of trip (her ask 2026-12-19 20:28)
    const notes = packNotes(type);
    const notesHtml = `<div class="field">${sectionHead('Notes', type ? { action: 'add-note', label: 'Add a note' } : null)}<div class="prep-lines">${type
      ? notes.map(n => `<button type="button" class="prep-line" data-note-id="${n.id}">${escapeHtml([n.date ? eventDateText(n.date) : '', n.text].filter(Boolean).join(' · '))}${n.used ? ` <span class="pack-used">${n.used === 'pack' ? 'On the packing list' : 'Prep task added'}</span>` : ''}</button>`).join('') || `<p class="cal-none">No notes for ${escapeHtml(type.name)} trips yet.</p>`
      : '<p class="cal-none">Pick a kind of trip to keep notes for next time.</p>'}</div></div>`;
    // Notes from earlier trips come first, to read while building the list; with none yet they wait at the bottom.
    if (notes.length) html += notesHtml;
    const update = packTypeDiffers(appData, event, start) ? `<button type="button" class="week-nudge restock-all" data-action="update-kind">Update ${escapeHtml(type.name)} list</button>` : '';
    html += `<div class="field"><div class="cal-section-head"><span class="cal-section-title">To pack</span><span class="pack-head-tools">${update}<button type="button" class="iconbtn cal-head-add" data-action="add-items" title="Add items" aria-label="Add items">${icon('plus')}</button></span></div>`;
    if (!rows.length) html += `<p class="cal-none">${appData.packItems.length ? 'Nothing on this list yet. Tap + to pick from your master list.' : 'Nothing yet. Tap + to add what you’ll take.'}</p>`;
    let section;
    for (const r of rows) {
      if (r.sectionId !== section) { if (section !== undefined) html += '</div>'; section = r.sectionId; html += `<p class="days-group-label pack-section">${escapeHtml(packSectionName(appData, r.sectionId))}</p><div class="pack-list">`; }
      const full = r.got >= r.need, safe = escapeHtml(r.name), isOpen = openRow === r.entry.id;
      html += `<div class="restock-item pack-item${full ? ' done' : ''}" data-pack-entry="${r.entry.id}"><label class="restock-hit"><input type="checkbox" class="done-check" data-pack-tick="${r.entry.id}"${full ? ' checked' : ''} aria-label="${full ? 'Packed' : 'Pack'}: ${safe}${r.counted ? `, ${r.got} of ${r.need}` : ''}"><span class="restock-name">${safe}</span>${r.counted ? `<span class="days-task-min pack-count">${r.got} of ${r.need}</span>` : ''}</label>
        <button type="button" class="iconbtn days-task-more" data-action="pack-row" aria-expanded="${isOpen}" title="More for this item" aria-label="More for ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>`;
      if (isOpen) html += `<div class="task-actions pack-actions" data-pack-entry="${r.entry.id}">${[...(r.counted ? [['pack-less', 'undo', 'Untick one', r.got === 0], ['pack-all', 'selectAll', 'Tick all', full]] : []), ['pack-count', 'edit', 'How many'], ['pack-remove', 'close', 'Remove']]
        .map(([a, ic, t, off]) => `<button type="button" class="task-action" data-action="${a}"${off ? ' disabled' : ''}>${icon(ic)}<span>${t}</span></button>`).join('')}</div>`;
    }
    if (section !== undefined) html += '</div>';
    html += `</div>${notes.length ? '' : notesHtml}<button type="button" class="text-link" data-action="master">Master packing list (${appData.packItems.length})</button>`;
    body.innerHTML = html;
    const panel = body.closest('.form-dialog-panel');
    dismissibleTip(panel, body.querySelector('[data-learn-tip]'), 'pack-learn');
    dismissibleTip(panel, body.querySelector('[data-kind-tip]'), 'pack-kind');
    after?.();
  };
  const change = (label, fn) => { const ok = packChange(label, eventId, start, fn); draw(); return ok; };
  const dialog = openFormDialog({
    title: 'Packing list', noSave: true,
    build: b => {
      body = b; b.classList.add('cal-dialog', 'pack-dialog');
      b.addEventListener('change', e => {
        const box = e.target.closest('[data-pack-tick]'); if (!box) return;
        tickPack(eventId, start, box.dataset.packTick, 'tap'); draw();
      });
      b.addEventListener('click', e => {
        const kind = e.target.closest('[data-pack-type]'), note = e.target.closest('[data-note-id]'), btn = e.target.closest('[data-action]');
        const entryId = e.target.closest('[data-pack-entry]')?.dataset.packEntry;
        if (kind) {
          const id = kind.dataset.packType, cur = packList(appData.events.find(x => x.id === eventId), start)?.typeId;
          change(id === cur ? 'No kind of trip' : 'Kind of trip', (d, event, list) => { if (id === cur) list.typeId = null; else setTripType(d, event, start, list, id); });
          return;
        }
        if (note) { const list = packList(appData.events.find(x => x.id === eventId), start); openPackNoteDialog(list?.typeId, note.dataset.noteId, eventId, start, draw); return; }
        if (!btn) return;
        switch (btn.dataset.action) {
          case 'new-kind': openTripTypeDialog(null, typeId => change('Kind of trip', (d, event, list) => setTripType(d, event, start, list, typeId))); break;
          case 'add-note': openPackNoteDialog(packList(appData.events.find(x => x.id === eventId), start)?.typeId, null, eventId, start, draw); break;
          case 'update-kind': {
            let name = '';
            change('Update kind of trip', (d, event, list) => { const t = d.tripTypes.find(x => x.id === list.typeId); if (!t) return; name = t.name; touch(Object.assign(t, { itemIds: list.items.map(x => x.itemId).filter(id => d.packItems.some(i => i.id === id)) })); });
            if (name) showUndoToast(`${name} list updated`);
            break;
          }
          case 'add-items': openPackAddDialog(eventId, start, '', draw); break;
          case 'master': openMasterPackList(draw); break;
          case 'pack-row': openRow = openRow === entryId ? null : entryId; draw(); break;
          case 'pack-less': tickPack(eventId, start, entryId, 'less'); draw(); break;
          case 'pack-all': tickPack(eventId, start, entryId, 'all'); draw(); break;
          case 'pack-count': openPackCountDialog(eventId, start, entryId, draw); break;
          case 'pack-remove': openRow = null; change('Remove from packing list', (d, event, list) => { list.items = list.items.filter(x => x.id !== entryId); }); break;
          default: return;
        }
      });
      draw();
    },
    onSave: () => true
  });
  return dialog;
}

/* Add to a trip: one box that finds master items as she types, and adds what she typed as a new item when
   nothing matches; master items not on the trip are switches by section, like Keep doing. */
function openPackAddDialog(eventId, start, prefill = '', after = null, onAdded = null) {
  const picked = new Set(), sections = packSections(appData);
  let sectionId = sections[0]?.id || null, body;
  const onTrip = () => new Set((packList(appData.events.find(e => e.id === eventId), start)?.items || []).map(x => x.itemId));
  const drawList = () => {
    const q = packNameKey(body.querySelector('[data-field=name]').value), have = onTrip();
    const items = appData.packItems.filter(i => !have.has(i.id) && (!q || packNameKey(i.name).includes(q)));
    const order = new Map(sections.map((s, i) => [s.id, i]));
    items.sort((a, b) => (order.get(a.sectionId) ?? 1e6) - (order.get(b.sectionId) ?? 1e6) || a.name.localeCompare(b.name));
    let html = '', sec;
    for (const i of items) {
      const s = order.has(i.sectionId) ? i.sectionId : null;
      if (s !== sec) { sec = s; html += `<p class="days-group-label pack-section">${escapeHtml(packSectionName(appData, s))}</p>`; }
      html += `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-pick="${i.id}"${picked.has(i.id) ? ' checked' : ''}><span>${escapeHtml(i.name)}${i.amount ? ` <small class="keep-note">${escapeHtml(amountText(i))}</small>` : ''}</span></label>`;
    }
    const exact = q && findPackItemByName(appData, q);
    body.querySelector('[data-picks]').innerHTML = html || `<p class="cal-none">${appData.packItems.length ? (q ? '' : 'Everything on your master list is on this trip.') : 'Your master list is empty. Type an item above to start it.'}</p>`;
    body.querySelector('[data-new-row]').hidden = !q || !!exact;
  };
  const dialog = openFormDialog({
    title: 'Add to packing list', saveLabel: 'Add',
    build: b => {
      body = b; b.classList.add('cal-dialog');
      b.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Find or add an item" placeholder="Find or add an item" value="${escapeHtml(prefill)}">
        <div class="field" data-new-row><span class="field-label">Section for the new item</span>${pickerButton('section', sectionId, packSectionName(appData, sectionId), 'Section')}</div>
        <div class="keep-list" data-picks></div>`;
      b.addEventListener('input', e => { if (e.target.matches('[data-field=name]')) drawList(); });
      b.addEventListener('change', e => { const k = e.target.closest('[data-pick]'); if (k) k.checked ? picked.add(k.dataset.pick) : picked.delete(k.dataset.pick); });
      b.addEventListener('click', e => {
        if (!e.target.closest('[data-field=section]')) return;
        openChoiceDialog({ title: 'Section', choices: [...sections.map(s => ({ value: s.id, label: s.name })), { value: '', label: 'Other' }], value: sectionId || '', onPick: v => {
          sectionId = v || null; b.querySelector('[data-new-row]').innerHTML = `<span class="field-label">Section for the new item</span>${pickerButton('section', sectionId, packSectionName(appData, sectionId), 'Section')}`; } });
      });
      drawList();
    },
    onSave: () => {
      const typed = body.querySelector('[data-field=name]').value.trim();
      if (!typed && !picked.size) throw Error('Pick an item, or type a new one.');
      let names = [];
      const ok = packChange('Add to packing list', eventId, start, (d, event, list) => {
        const ids = [...picked, ...(typed ? addPackItems(d, [typed], sectionId) : [])];
        addToTripList(d, list, ids);
        names = ids.map(id => d.packItems.find(i => i.id === id)?.name).filter(Boolean);
      });
      if (!ok) return false;
      onAdded?.(); after?.();
      afterDialogClosed(() => showUndoToast(names.length === 1 ? `${names[0]} added` : `${names.length} items added`));
      return true;
    }
  });
  return dialog;
}

// How many for this trip only (her answer 5b); the master list's amount stays.
function openPackCountDialog(eventId, start, entryId, after) {
  const event = appData.events.find(e => e.id === eventId), entry = packList(event, start)?.items.find(x => x.id === entryId); if (!entry) return null;
  const item = appData.packItems.find(i => i.id === entry.itemId), master = packAmount(item, tripDays(event)) ?? 1;
  const dialog = openFormDialog({
    title: 'How many?',
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<p class="pack-trip"><strong>${escapeHtml(item?.name || entry.name)}</strong></p>
        <div class="prep-numbers"><input type="number" class="field-input field-number" data-field="count" inputmode="numeric" min="1" max="${PACK_MAX}" aria-label="How many for this trip" value="${packNeed(appData, event, entry)}"><span class="field-word">for this trip</span></div>
        <p class="field-hint">${escapeHtml(item?.amount ? `Your master list says ${master} for ${tripDays(event) === 1 ? '1 day' : `${tripDays(event)} days`} (${amountText(item).toLowerCase()}).` : 'Your master list says just one.')}</p>
        ${item ? '<button type="button" class="text-link" data-action="edit-master">Change it on the master list</button>' : ''}`;
      body.addEventListener('click', e => { if (e.target.closest('[data-action=edit-master]')) openPackItemDialog(item, null, () => { dialog.close(); after?.(); }); });
    },
    onSave: () => {
      const raw = dialog.panel.querySelector('[data-field=count]').value.trim(), n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > PACK_MAX) throw Error(`How many goes from 1 to ${PACK_MAX}.`);
      const ok = packChange('How many', eventId, start, (d, ev, list) => { const e = list.items.find(x => x.id === entryId); if (e) { e.count = n === master ? null : n; e.got = Math.min(e.got || 0, n); } });
      after?.(); return ok;
    }
  });
  return dialog;
}

/* The master list: sections (tap a heading to rename it, + adds items there), items as plain lines
   ('Socks · 1 per day + 1') that open the item window, then the kinds of trip. */
function openMasterPackList(after = null) {
  let body;
  const draw = () => {
    const sections = packSections(appData), order = new Map(sections.map((s, i) => [s.id, i]));
    const bySection = id => appData.packItems.filter(i => (order.has(i.sectionId) ? i.sectionId : null) === id).sort((a, b) => a.name.localeCompare(b.name));
    const line = i => `<button type="button" class="prep-line" data-item-id="${i.id}">${escapeHtml([i.name, amountText(i)].filter(Boolean).join(' · '))}</button>`;
    const block = (id, name) => `<div class="field"><div class="cal-section-head"><button type="button" class="cal-section-title pack-section-name" ${id ? `data-section-id="${id}" aria-label="Rename ${escapeHtml(name)}"` : 'disabled'}>${escapeHtml(name)}</button>
      <button type="button" class="iconbtn cal-head-add" data-action="add-item" data-section="${id || ''}" title="Add to ${escapeHtml(name)}" aria-label="Add to ${escapeHtml(name)}">${icon('plus')}</button></div>
      <div class="prep-lines">${bySection(id).map(line).join('')}</div></div>`;
    const other = bySection(null);
    body.innerHTML = `${appData.packItems.length ? '' : '<p class="field-hint" data-master-tip>Add everything you might take on any trip. For each trip you’ll pick from this list.</p>'}
      ${sections.map(s => block(s.id, s.name)).join('')}${other.length ? block(null, 'Other') : ''}
      <button type="button" class="add-part" data-action="add-section">${icon('plus')}<span>Add a section</span></button>
      <div class="field">${sectionHead('Kinds of trip', { action: 'add-kind', label: 'Add a kind of trip' })}<div class="prep-lines">${appData.tripTypes.map(t => `<button type="button" class="prep-line" data-kind-id="${t.id}">${escapeHtml(`${t.name} · ${t.itemIds.filter(id => appData.packItems.some(i => i.id === id)).length} items`)}</button>`).join('') || '<p class="cal-none">None yet. Pick or add one on a trip’s packing list.</p>'}</div></div>`;
    dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-master-tip]'), 'pack-master');
  };
  const redraw = () => { draw(); after?.(); };
  const dialog = openFormDialog({
    title: 'Master packing list', noSave: true,
    build: b => {
      body = b; b.classList.add('cal-dialog', 'pack-dialog');
      b.addEventListener('click', e => {
        const item = e.target.closest('[data-item-id]'), sec = e.target.closest('[data-section-id]'), kind = e.target.closest('[data-kind-id]'), btn = e.target.closest('[data-action]');
        if (item) openPackItemDialog(appData.packItems.find(i => i.id === item.dataset.itemId), null, redraw);
        else if (sec) openPackSectionDialog(packSections(appData).find(s => s.id === sec.dataset.sectionId), redraw);
        else if (kind) openTripTypeDialog(appData.tripTypes.find(t => t.id === kind.dataset.kindId), redraw);
        else if (btn?.dataset.action === 'add-item') openPackItemDialog(null, btn.dataset.section || null, redraw);
        else if (btn?.dataset.action === 'add-section') openPackSectionDialog(null, redraw);
        else if (btn?.dataset.action === 'add-kind') openTripTypeDialog(null, redraw);
      });
      draw();
    },
    onSave: () => true
  });
  return dialog;
}

const AMOUNT_MODES = [['one', 'Just one'], ['trip', 'Set number'], ['day', 'Per day']];
/* Add (several at once, one per line) or edit one master item: name, section, how many (one-tap buttons and
   a sentence, UI rule 55), and the kinds of trip it's on (optional; kinds learn from trips by themselves). */
function openPackItemDialog(item, sectionId, after = null) {
  const sections = packSections(appData);
  const draft = { sectionId: item ? item.sectionId : sectionId, mode: item?.amount?.per || 'one', n: item?.amount?.n ?? 1, plus: item?.amount?.plus ?? 0,
    kinds: new Set(appData.tripTypes.filter(t => item && t.itemIds.includes(item.id)).map(t => t.id)) };
  let body;
  const read = () => {
    const v = k => body.querySelector(`[data-field=${k}]`)?.value;
    if (v('n') !== undefined) draft.nRaw = v('n'); if (v('plus') !== undefined) draft.plusRaw = v('plus');
    if (v('item-name') !== undefined) draft.name = v('item-name');
  };
  const sentence = () => {
    const n = Number(draft.nRaw ?? draft.n) || 0, plus = Number(draft.plusRaw ?? draft.plus) || 0;
    if (draft.mode === 'one') return 'One, ticked off in one tap.';
    if (draft.mode === 'trip') return `${n} every trip, ticked off one at a time.`;
    return `${n * 5 + plus} for a 5-day trip, ${n * 2 + plus} for a weekend. Ticked off one at a time.`;
  };
  const draw = () => {
    const name = draft.name ?? item?.name ?? '';
    const nBox = (field, value, label) => `<input type="number" class="field-input field-number" data-field="${field}" inputmode="numeric" min="0" max="${PACK_MAX}" aria-label="${label}" value="${escapeHtml(String(value))}">`;
    let html = item ? `<input type="text" class="field-input" data-field="item-name" aria-label="Item" placeholder="Like Socks" value="${escapeHtml(name)}">`
      : `<textarea class="field-input pack-names" data-field="names" rows="4" aria-label="Items, one per line" placeholder="One item per line, like&#10;Socks&#10;Rain jacket">${escapeHtml(draft.names || '')}</textarea>`;
    html += `<div class="field"><span class="field-label">Section</span>${pickerButton('section', draft.sectionId || '', packSectionName(appData, draft.sectionId), 'Section')}</div>`;
    if (item) {
      html += `<div class="field">${sectionHead('How many?')}<div class="quick-choices sched-choices pack-amount">${AMOUNT_MODES.map(([k, t]) => `<button type="button" class="week-nudge" data-mode="${k}" aria-pressed="${draft.mode === k}">${t}</button>`).join('')}</div>
        ${draft.mode === 'trip' ? `<div class="prep-numbers">${nBox('n', draft.nRaw ?? draft.n, 'How many')}<span class="field-word">every trip</span></div>` : ''}
        ${draft.mode === 'day' ? `<div class="prep-numbers">${nBox('n', draft.nRaw ?? draft.n, 'How many per day')}<span class="field-word">per day</span></div><div class="prep-numbers">${nBox('plus', draft.plusRaw ?? draft.plus, 'Extra')}<span class="field-word">extra (optional)</span></div>` : ''}
        <p class="field-hint" data-sentence>${escapeHtml(sentence())}</p></div>`;
      if (appData.tripTypes.length) html += `<div class="field">${sectionHead('Kinds of trip')}<div class="keep-list">${appData.tripTypes.map(t => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-kind="${t.id}"${draft.kinds.has(t.id) ? ' checked' : ''}><span>${escapeHtml(t.name)}</span></label>`).join('')}</div></div>`;
    }
    body.innerHTML = html;
  };
  const dialog = openFormDialog({
    title: item ? 'Edit item' : 'Add items', deleteLabel: 'Delete item',
    build: b => {
      body = b; b.classList.add('cal-dialog');
      b.addEventListener('click', e => {
        const mode = e.target.closest('[data-mode]'), sec = e.target.closest('[data-field=section]');
        if (mode) { read(); draft.mode = mode.dataset.mode; if (draft.mode !== 'one' && !(Number(draft.nRaw ?? draft.n) > 0)) { draft.n = draft.mode === 'trip' ? 2 : 1; delete draft.nRaw; } draw(); }
        else if (sec) { read(); if (!item) draft.names = body.querySelector('[data-field=names]').value;
          openChoiceDialog({ title: 'Section', choices: [...sections.map(s => ({ value: s.id, label: s.name })), { value: '', label: 'Other' }], value: draft.sectionId || '', onPick: v => { draft.sectionId = v || null; draw(); } }); }
      });
      b.addEventListener('input', e => { if (e.target.matches('[data-field=n],[data-field=plus]')) { read(); const s = body.querySelector('[data-sentence]'); if (s) s.textContent = sentence(); } });
      b.addEventListener('change', e => { const k = e.target.closest('[data-kind]'); if (k) k.checked ? draft.kinds.add(k.dataset.kind) : draft.kinds.delete(k.dataset.kind); });
      draw();
    },
    onSave: () => {
      read();
      if (!item) {
        const names = body.querySelector('[data-field=names]').value.split('\n').map(s => s.trim()).filter(Boolean);
        if (!names.length) throw Error('Type at least one item.');
        let added = 0;
        const ok = commitChange('Add to master packing list', d => { ensurePackSetup(d); const before = d.packItems.length; addPackItems(d, names, draft.sectionId); added = d.packItems.length - before; });
        if (!ok) return false;
        after?.(); afterDialogClosed(() => showUndoToast(added === 1 ? '1 item added' : `${added} items added`)); return true;
      }
      const name = (draft.name ?? item.name).trim();
      if (!name) throw Error('Give the item a name.');
      const clash = findPackItemByName(appData, name); if (clash && clash.id !== item.id) throw Error(`${clash.name} is already on your master list.`);
      const n = Number(draft.nRaw ?? draft.n), plus = draft.mode === 'day' ? Number(draft.plusRaw ?? draft.plus) || 0 : 0;
      if (draft.mode !== 'one' && !(Number.isInteger(n) && n >= 1 && n <= PACK_MAX)) throw Error(`How many goes from 1 to ${PACK_MAX}.`);
      if (!(Number.isInteger(plus) && plus >= 0 && plus <= PACK_MAX)) throw Error(`Extra goes from 0 to ${PACK_MAX}.`);
      const amount = draft.mode === 'one' ? null : { per: draft.mode, n, plus };
      const ok = commitChange('Edit packing item', d => {
        ensurePackSetup(d);
        const it = d.packItems.find(i => i.id === item.id); if (!it) return;
        touch(Object.assign(it, { name, sectionId: draft.sectionId || null, amount }));
        for (const t of d.tripTypes) {
          const has = t.itemIds.includes(it.id);
          if (draft.kinds.has(t.id) && !has) touch(Object.assign(t, { itemIds: [...t.itemIds, it.id] }));
          else if (!draft.kinds.has(t.id) && has) touch(Object.assign(t, { itemIds: t.itemIds.filter(id => id !== it.id) }));
        }
      });
      after?.(); return ok;
    },
    onDelete: item ? () => {
      // Past and current trip lists keep the name; the item leaves the master list and every kind of trip.
      if (!commitChange('Delete packing item', d => { d.packItems = d.packItems.filter(i => i.id !== item.id); d.tripTypes.forEach(t => { if (t.itemIds.includes(item.id)) touch(Object.assign(t, { itemIds: t.itemIds.filter(id => id !== item.id) })); }); })) return false;
      after?.(); afterDialogClosed(() => showUndoToast(`${item.name} deleted`)); return true;
    } : null
  });
  return dialog;
}

function openPackSectionDialog(section, after = null) {
  const dialog = openFormDialog({
    title: section ? 'Edit section' : 'Add a section', deleteLabel: 'Delete section',
    build: body => { body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Section name" placeholder="Like Kids" value="${escapeHtml(section?.name || '')}">`; },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      if (!name) throw Error('Give the section a name.');
      if (packSections(appData).some(s => s.id !== section?.id && packNameKey(s.name) === packNameKey(name))) throw Error(`${name} is already a section.`);
      const ok = commitChange(section ? 'Rename section' : 'Add section', d => {
        ensurePackSetup(d);
        if (section) { const s = d.packSections.find(x => x.id === section.id); if (s) touch(Object.assign(s, { name })); }
        else d.packSections.push(touch({ id: newId(), name }));
      });
      after?.(); return ok;
    },
    // Its items move to Other.
    onDelete: section ? () => {
      if (!commitChange('Delete section', d => { ensurePackSetup(d); d.packSections = d.packSections.filter(s => s.id !== section.id); d.packItems.forEach(i => { if (i.sectionId === section.id) touch(Object.assign(i, { sectionId: null })); }); })) return false;
      after?.(); afterDialogClosed(() => showUndoToast(`${section.name} deleted`)); return true;
    } : null
  });
  return dialog;
}

// New kind of trip (then picked on the trip that asked for it) or rename / delete one.
function openTripTypeDialog(type, after = null) {
  const dialog = openFormDialog({
    title: type ? 'Edit kind of trip' : 'New kind of trip', deleteLabel: 'Delete kind of trip',
    build: body => { body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Kind of trip" placeholder="Like Camping" value="${escapeHtml(type?.name || '')}">`; },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      if (!name) throw Error('Give it a name, like Camping.');
      if (appData.tripTypes.some(t => t.id !== type?.id && packNameKey(t.name) === packNameKey(name))) throw Error(`${name} is already a kind of trip.`);
      let id = type?.id;
      const ok = commitChange(type ? 'Rename kind of trip' : 'Add kind of trip', d => {
        if (type) { const t = d.tripTypes.find(x => x.id === type.id); if (t) touch(Object.assign(t, { name })); }
        else { const t = touch({ id: newId(), name, itemIds: [], learnedFrom: null, notes: [] }); d.tripTypes.push(t); id = t.id; }
      });
      if (ok) after?.(id);
      return ok;
    },
    // Trips of this kind keep their lists; they just have no kind any more. Its notes go with it.
    onDelete: type ? () => {
      if (!commitChange('Delete kind of trip', d => {
        d.tripTypes = d.tripTypes.filter(t => t.id !== type.id);
        d.events.forEach(e => { if (!e.packing) return; let hit = false; const p = { ...e.packing }; for (const k of Object.keys(p)) if (p[k].typeId === type.id) { p[k] = { ...p[k], typeId: null }; hit = true; } if (hit) touch(Object.assign(e, { packing: p })); });
      })) return false;
      after?.(); afterDialogClosed(() => showUndoToast(`${type.name} deleted`)); return true;
    } : null
  });
  return dialog;
}

/* A note for a kind of trip: the text, and one tap to make it a packing item (the add window opens with the
   note's words to shorten) or a prep task for this trip (the prep task window). Delete when done with it. */
function openPackNoteDialog(typeId, noteId, eventId, start, after = null) {
  const type = appData.tripTypes.find(t => t.id === typeId); if (!type) return null;
  const note = noteId ? type.notes.find(n => n.id === noteId) : null;
  const text = () => dialog.panel.querySelector('[data-field=note]').value.trim();
  const saveNote = (extra = {}) => {
    const t = text(); if (!t) throw Error('Write the note first.');
    let id = noteId;
    const ok = commitChange(note ? 'Edit note' : 'Add note', d => {
      const ty = d.tripTypes.find(x => x.id === typeId); if (!ty) return;
      ty.notes = (ty.notes || []).map(n => ({ ...n }));
      const n = ty.notes.find(x => x.id === noteId);
      if (n) Object.assign(n, { text: t }, extra);
      else { id = newId(); ty.notes.push({ id, text: t, date: start, used: null, ...extra }); }
      touch(ty);
    });
    return ok ? id : null;
  };
  const markUsed = (id, used) => commitChange(used === 'pack' ? 'Note on the packing list' : 'Note made a prep task', d => {
    const ty = d.tripTypes.find(x => x.id === typeId); if (!ty) return;
    ty.notes = ty.notes.map(n => n.id === id ? { ...n, used } : n); touch(ty);
  });
  const dialog = openFormDialog({
    title: note ? `${type.name} note` : `Note for ${type.name} trips`, deleteLabel: 'Delete note',
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<textarea class="field-input pack-names" data-field="note" rows="3" aria-label="Note" placeholder="Like We needed more covers">${escapeHtml(note?.text || '')}</textarea>
        <div class="quick-choices pack-note-actions"><button type="button" class="week-nudge" data-action="note-pack">Add to packing list</button><button type="button" class="week-nudge" data-action="note-prep">Add as a prep task</button></div>`;
      body.addEventListener('click', e => {
        const a = e.target.closest('[data-action]')?.dataset.action; if (!a) return;
        let id;
        try { id = saveNote(); } catch (err) { dialog.showError(err.message); return; }
        if (!id) return;
        const t = text();
        dialog.close(); after?.();
        afterDialogClosed(() => {
          if (a === 'note-pack') openPackAddDialog(eventId, start, t, after, () => markUsed(id, 'pack'));
          else openPrepItemDialog({ name: t, daysBefore: 1, minutes: null }, 'trip', next => {
            if (commitChange('Add prep task', d => { const ev = d.events.find(x => x.id === eventId); if (ev) touch(Object.assign(ev, { extraPrep: [...(ev.extraPrep || []), { id: newId(), ...next }] })); })) { markUsed(id, 'prep'); showUndoToast('Prep task added to this trip'); }
            after?.();
          }, null, 'Add prep task');
        });
      });
    },
    onSave: () => { const ok = !!saveNote(); after?.(); return ok; },
    onDelete: note ? () => {
      if (!commitChange('Delete note', d => { const ty = d.tripTypes.find(x => x.id === typeId); if (ty) touch(Object.assign(ty, { notes: ty.notes.filter(n => n.id !== noteId) })); })) return false;
      after?.(); return true;
    } : null
  });
  return dialog;
}
