/* Packing lists (O6, her answers 2026-12-19 20:07-20:28 in the thread "Build master packing checklist").
   One master packing list of everything she might take, in sections she names (starters below). Each trip in
   Plan ahead keeps its own list, picked from the master list, ticked while packing. Kinds of trip (Camping,
   Family visit...) are learned, not tagged by hand: the first trip of a kind sets that kind's items; later trips of
   that kind start with them ticked on, and an "Update <kind> list" button appears when a trip's list differs.
   Amounts (v66, her 20:54): an item is just one or one per day; each trip asks once "This trip is 5 days. Pack 5 of
   each daily item?" (days, not nights: Fri-Sun = 3); a trip can change one item's number. Items with more than one
   are ticked one at a time ("Socks · 2 of 6"). Family (v66): items are for each person, shared, or just for one
   person (people in js/people.js); a trip has who's going and shows Everyone or one person's bag at a time. Notes are kept per kind of trip and shown on
   the next trip of that kind; a note becomes a packing item or a prep task with one tap.

   Shapes:
   packSections: { id, name, changedAt } (array order is the order on screen; items with no section show under Other)
   packItems:    { id, name, sectionId (or null), daily (bool), who ([person ids]; [] = shared; v66-v71 saved 'each' | 'shared' | one id),
                   qty (S89: a set number for every trip, 2 or more; only used when not daily), always (every trip), changedAt }
   tripTypes:    { id, name, itemIds: [packItem ids], learnedFrom ('<eventId>@<start>' while the first trip of
                   the kind is still setting its items, else null), notes: [{ id, text, date (start of the trip
                   it was written for, or null), used (null | 'pack' | 'prep') }], changedAt }
   On a trip event: packing: { '<start of that time>': { typeId, items: [{ id, itemId, name (kept so past lists
                   stay readable), count (this trip's own number, or null), tripOnly + own (S92, see entryItem), got (shared), gotBy: { personId: n } }],
                   people (ids going, or null = everyone), daily (how many of each daily item), dailyDays (trip length
                   when she answered; a different length asks again), autoPack } }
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

// v66 (her 2026-12-19 20:54-21:01): no number boxes. An item is just one, or one per day; a trip asks once how many
// days to pack daily items for (its length to start). Each person / Shared / Just for one person (people: js/people.js).
// Items saved by v62-v65 with an amount 'per day' read as one per day; a v62 set number reads as just one.
const PACK_EACH_SECTIONS = ['pack-clothes', 'pack-toiletries', 'pack-medicine'];
const PACK_DAILY_GUESS = /\b(socks?|underwear|undies|briefs|boxers|bras?|t-?shirts?|shirts?|tops?|tees?|pants|shorts|leggings|outfits?|diapers?|onesies?)\b/i;
function guessDaily(name) { return PACK_DAILY_GUESS.test(name || '') && !/\b(bags?|pails?|covers?|hangers?)\b/i.test(name || ''); }   // 'Diaper bag' isn't daily
function itemDaily(item) { return item ? (item.daily ?? item.amount?.per === 'day') : false; }
// S89 (her ask 2026-12-27 'what if I want to pack 2?'): the item's own number on every trip, 1 when none is set.
function itemQty(item) { const n = item && !itemDaily(item) ? Number(item.qty) : 1; return Number.isInteger(n) && n > 1 ? Math.min(n, PACK_MAX) : 1; }
// S104: a daily item's own number for each day (item.perDay, 1 when none is set). A new field, so older versions still read one per day.
function itemPerDay(item) { const n = itemDaily(item) ? Number(item.perDay) : 1; return Number.isInteger(n) && n > 1 ? Math.min(n, PACK_MAX) : 1; }
function howManyText(item) { return itemDaily(item) ? `${itemPerDay(item)} per day` : `${itemQty(item)} per trip`; }
/* How many, the same in every window (S104, her pictures 2026-12-27 12:12 PM): Per trip on top, Per day below, and the
   two-digit box after the words of the picked one. It moves with the pick and keeps its number. daily null = nothing picked,
   no box. The box is [data-field=many]; howManyEvent reads it. */
function howManyHtml(daily, value, label = 'How many') {
  const box = `<input type="number" class="field-input field-number" data-field="many" inputmode="numeric" min="1" max="${PACK_MAX}" aria-label="${label}" value="${escapeHtml(String(value || 1))}"${daily == null ? ' hidden' : ''}>`;
  const row = (v, text) => `<div class="many-row"><label class="radio-option"><input type="radio" name="how-many" data-per="${v}"${daily === v ? ' checked' : ''}><span>${text}</span></label>${daily === v ? box : ''}</div>`;
  return `<div class="many-list" role="radiogroup" aria-label="${label}">${row(false, 'Per trip')}${row(true, 'Per day')}${daily == null ? box : ''}</div>`;
}
/* An input or change event on it: moves the box to the picked choice and returns { daily, raw (as typed), qty (a usable number) },
   or null when the event was elsewhere. fix: an empty or impossible number is put right when she leaves the box. */
function howManyEvent(e, fix = false) {
  const list = e.target.closest('.many-list'); if (!list) return null;
  const box = list.querySelector('[data-field=many]'), per = e.target.closest('[data-per]');
  if (per) { box.hidden = false; per.closest('.many-row').append(box); }
  const n = Number(box.value.trim()), qty = Math.max(1, Math.min(PACK_MAX, Math.round(n) || 1));
  if (fix && n !== qty && (per || e.type === 'change')) box.value = String(qty);
  const on = list.querySelector('[data-per]:checked');
  return { daily: on ? on.dataset.per === 'true' : null, raw: box.value, qty };
}
// The line under it: what the choice comes to on this trip ({ eventId, start }), or on every trip from the master list.
function manyHint(daily, qty, trip = null) {
  if (daily == null) return 'Guessed from each name.';
  const n = qty || 1, ev = trip && appData.events.find(e => e.id === trip.eventId);
  if (!ev) return !daily ? `${n} on each trip.` : n > 1 ? `${n} for each day of the trip.` : 'As many as the trip has days. Each trip asks once, so you can change it.';
  if (!daily) return `${n} on this trip.`;
  const days = tripDays(ev), all = Math.min(PACK_MAX, n * days), total = n > 1 ? all : packList(ev, trip.start)?.daily ?? all;
  return `${total} on this trip${total === all ? ` (${days === 1 ? '1 day' : `${days} days`})` : ', like your other daily items'}.`;
}
/* The How many title follows Who is it for, which sits above it (her idea 2026-12-27, S91): to share when nobody is on, for one
   person by name, per person for more. who: a Set of person ids. */
function howManyTitle(who) {
  const people = peopleList(appData), on = people.filter(p => who.has(p.id));
  return !people.length ? 'How many?' : !on.length ? 'How many to share?' : on.length === 1 ? `How many for ${on[0].name}?` : 'How many per person?';
}
function syncHowManyTitle(root, who) { const t = root.querySelector('[data-many-field] :is(.cal-section-title,.field-label)'); if (t) t.textContent = howManyTitle(who); }
/* Who an item is for (v72, her ask 2026-12-19 22:22: a checklist of names, none ticked to start; nobody = shared).
   item.who is a list of person ids and age groups ('@adults', '@kids', '@little', v76): a group means whoever is in it
   on the date (the trip's start), from People birthdays. Older saves: 'each' = everyone, 'shared' = nobody, one id = just
   them, none = by section. */
function isWhoGroup(t) { return typeof t === 'string' && t.startsWith('@'); }
function itemWhoRaw(data, item) {
  if (!item) return [];
  const all = peopleList(data).map(p => p.id), w = item.who ?? (PACK_EACH_SECTIONS.includes(item.sectionId) ? 'each' : 'shared');
  if (Array.isArray(w)) return w.filter(t => isWhoGroup(t) ? PEOPLE_GROUPS.some(g => '@' + g.id === t) : all.includes(t));
  return w === 'each' ? all : w === 'shared' ? [] : all.includes(w) ? [w] : all;
}
// The person ids an item is for on a date, in People order.
function itemWho(data, item, date = todayString()) {
  const raw = itemWhoRaw(data, item), ids = new Set(raw.filter(t => !isWhoGroup(t)));
  raw.filter(isWhoGroup).forEach(t => groupMembers(data, t.slice(1), date).forEach(id => ids.add(id)));
  return peopleList(data).map(p => p.id).filter(id => ids.has(id));
}
// Shared: for nobody in particular (one for the family). An item for a group with nobody in it yet is not shared.
function itemShared(data, item) { return !itemWhoRaw(data, item).length; }
function whoText(data, item, date = todayString()) {
  const raw = itemWhoRaw(data, item), people = peopleList(data);
  if (!raw.length) return 'Shared';
  const w = itemWho(data, item, date);
  if (w.length === people.length && people.length > 1) return 'Everyone';
  const groups = PEOPLE_GROUPS.filter(g => raw.includes('@' + g.id)), covered = new Set(groups.flatMap(g => groupMembers(data, g.id, date)));
  return [...groups.map(g => g.name), ...raw.filter(t => !isWhoGroup(t) && !covered.has(t)).map(id => personName(data, id))].join(', ');
}
// '[everyone]' / '[shared]' / '[adults]' / '[kids]' / '[little ones]' / '[Name, Name]' at the end of a pasted line, mixed
// as wanted ('[kids, Austin]'). Everyone stays everyone as People grows. Names match a person's full or first name;
// a tag naming nothing known changes nothing (null).
const PACK_TAG_GROUPS = { adults: 'adults', adult: 'adults', grownups: 'adults', kids: 'kids', kid: 'kids', children: 'kids', 'little ones': 'little', 'little one': 'little', little: 'little', babies: 'little', baby: 'little' };
function packTagWho(data, tag) {
  const t = tag.trim().toLowerCase();
  if (/^(everyone|each|each person|all)$/.test(t)) return 'each';
  if (/^(shared|none|nobody|no one)?$/.test(t)) return [];
  const people = peopleList(data), out = [];
  for (const n of t.split(/\s*(?:,|&|\band\b)\s*/).filter(Boolean)) {
    if (PACK_TAG_GROUPS[n]) { const g = '@' + PACK_TAG_GROUPS[n]; if (!out.includes(g)) out.push(g); continue; }
    const p = people.find(x => x.name.toLowerCase() === n) || people.find(x => x.name.toLowerCase().split(/\s+/)[0] === n);
    if (p && !out.includes(p.id)) out.push(p.id);
  }
  return out.length ? [...PEOPLE_GROUPS.map(g => '@' + g.id).filter(g => out.includes(g)), ...people.map(p => p.id).filter(id => out.includes(id))] : null;
}
/* Weather (her ask 2026-12-21 9:55 AM, her go 9:57): an item can be for cold or warm weather (item.weather 'cold' / 'warm',
   none = any). A trip guesses its weather from its first day's month (Nov-Mar cold, May-Sep warm, April and October
   both); list.weather is her pick on the Trip tab. Filling a list from its kind leaves off items for the other weather.
   S111 (her ask 2026-12-27 1:19 PM, months like a task's): item.months = hand-picked months (1-12) in place of item.weather.
   Cold and Warm follow the trip's weather; hand-picked months go by the trip's dates (any month it touches). */
const PACK_WEATHER = [['', 'Any'], ['cold', 'Cold'], ['warm', 'Warm']];   // short, so the three fit on one line
function weatherGuess(start) { const m = Number(String(start).slice(5, 7)); return m >= 11 || m <= 3 ? 'cold' : m >= 5 && m <= 9 ? 'warm' : 'both'; }
/* Weather from the name (her ask 2026-12-21 7:35 PM: 'automatically tag obviously weather related items, like swimsuits').
   Only names that clearly say it; anything unsure stays Any. New items get it when added; her list gets it once (below). */
const PACK_WARM_WORDS = /\b(swim\w*|bathing suits?|sunscreen|sunblock|sun ?hats?|sunhats?|flip[- ]?flops?|sandals?|shorts|tank tops?|beach (towels?|umbrellas?|toys|chairs?|bags?|tent)|aloe( vera)?|after[- ]?sun|water shoes|rash guards?|swim goggles|pool \w+|floaties|portable fans?|bug spray|insect repellent|mosquito \w+)\b/i;
const PACK_COLD_WORDS = /\b(snow ?(pants|suits?|boots?|gear|bibs?|brush)|snowsuits?|ski(s|ing)?\b|ski \w+|snowboard\w*|sleds?|mittens?|beanies?|winter (coats?|hats?|boots?|jackets?|gloves)|warm coats?|parkas?|puffer( jackets?| coats?)?|thermals?|thermal \w+|long underwear|base ?layers?|wool socks|scarf|scarves|hand ?warmers?|toe ?warmers?|ear ?muffs|balaclavas?|ice scrapers?|tire chains|hats?|beanies?|gloves?|coats?|jackets?|sweaters?|fleece\w*|flannels?|long johns|leggings under\w*|warm socks|wool \w+|ice skates|hot ?packs|winter \w+|hats? and gloves|heated blankets?|space heaters?)\b/i;
// v139 (her ask 2026-12-22 8:10 AM, 'do the same for cold weather items (hats, etc)'): plain hats, gloves, coats,
// jackets, sweaters and fleece count as cold too. A warm word wins (Sun hat), and work-type gloves, rain or life
// jackets and rain coats stay Any.
const PACK_NOT_COLD = /\b(work|rubber|dish|garden(ing)?|disposable|latex|nitrile|oven|batting|golf|boxing) gloves?\b|\b(rain|life|light|lightweight|denim|jean|swim|sun|bike|cycling) ?(jackets?|coats?|hats?)\b|\braincoats?\b|\b(baseball|hard|bucket|party|cowboy) hats?\b|\bcoat hangers?\b/i;
function weatherFromName(name) {
  const n = String(name || '');
  if (PACK_WARM_WORDS.test(n)) return 'warm';
  return PACK_COLD_WORDS.test(n.replace(PACK_NOT_COLD, ' ')) ? 'cold' : '';
}
// Once per list: items with no weather get the guess from their name, in one Undo step with a toast saying how many.
function guessPackWeatherOnce() {
  if (appData.settings?.packWeatherGuessedV2) return;
  const hits = (appData.packItems || []).filter(i => !i.weather && !itemMonths(i).length && weatherFromName(i.name)).length;
  saveQuietly(d => { d.settings.packWeatherGuessedV1 = true; d.settings.packWeatherGuessedV2 = true; });   // V2: her v139 ask, more cold names, run again over her list   // before the change, so Undo leaves it done
  if (hits && commitChange('Weather tags from names', d => { for (const i of d.packItems) { const w = !i.weather && !itemMonths(i).length && weatherFromName(i.name); if (w) touch(Object.assign(i, { weather: w })); } }))
    showUndoToast(`${hits === 1 ? '1 item' : `${hits} items`} tagged Cold or Warm weather from their names`);
}
function tripWeather(event, start) { return packList(event, start)?.weather || weatherGuess(start); }
// The months cold and warm weather cover, by the same rule as weatherGuess.
const WEATHER_MONTHS = { '': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], cold: [1, 2, 3, 4, 10, 11, 12], warm: [4, 5, 6, 7, 8, 9, 10] };
function itemMonths(item) { return Array.isArray(item?.months) ? item.months.filter(m => Number.isInteger(m) && m >= 1 && m <= 12) : []; }
// What an item is checked against: the trip's weather and the months it touches.
function tripSeason(event, start, w = tripWeather(event, start)) {
  const months = new Set(), end = addDays(start, spanDays(event));
  for (let d = start; d <= end && months.size < 12; d = addDays(d, 1)) months.add(Number(d.slice(5, 7)));
  return { w, months };
}
function weatherFits(item, { w, months }) { const mine = itemMonths(item); return mine.length ? mine.some(m => months.has(m)) : !item?.weather || w === 'both' || item.weather === w; }
/* The Weather field (S111): Any / Cold / Warm fill in their months, a tap on a month changes them (a task's Active months).
   season = { weather, months }; weather null = nothing picked yet (Edit several items, or names that differ). */
function seasonOfMonths(list) {
  const m = [...new Set(list)].sort((a, b) => a - b), same = Object.keys(WEATHER_MONTHS).find(k => WEATHER_MONTHS[k].join() === m.join());
  return !m.length ? { weather: '', months: [] } : same != null ? { weather: same, months: [] } : { weather: '', months: m };
}
function seasonText(season) { return itemMonths(season).length ? monthsText(season.months) : season?.weather === 'cold' ? 'Cold weather' : season?.weather === 'warm' ? 'Warm weather' : ''; }
function seasonHint(season, unset) {
  return season.weather == null ? unset : itemMonths(season).length ? `Only on trips in ${monthsText(season.months)}, whatever the weather.`
    : season.weather ? `On trips in ${season.weather} weather, usually these months.` : 'On trips any time of year.';
}
function seasonHtml(season, heading, unset = '') {
  const picked = itemMonths(season), lit = season.weather == null ? [] : picked.length ? picked : WEATHER_MONTHS[season.weather];
  return `<div class="field" data-season>${heading}<div class="quick-choices kind-choices pack-weather">${PACK_WEATHER.map(([v, t]) => `<button type="button" class="week-nudge" data-weather="${v}" aria-pressed="${!picked.length && season.weather === v}">${t}</button>`).join('')}</div>
    <div class="month-chips">${MONTHS.map((m, i) => `<button type="button" class="month-chip" data-pack-month="${i + 1}" aria-pressed="${lit.includes(i + 1)}">${m}</button>`).join('')}</div><p class="field-hint">${escapeHtml(seasonHint(season, unset))}</p></div>`;
}
// A tap in the field: the new season, shown in place, or null when the tap was somewhere else. clear: a second tap on the picked weather (or the last month off) goes back to nothing picked.
function seasonTap(event, season, { clear = false, unset = '' } = {}) {
  const box = event.target.closest('[data-season]'), w = event.target.closest('[data-weather]'), m = event.target.closest('[data-pack-month]'); if (!box || !(w || m)) return null;
  const none = { weather: null, months: [] }; let next;
  if (w) next = clear && w.getAttribute('aria-pressed') === 'true' ? none : { weather: w.dataset.weather, months: [] };
  else {
    const lit = new Set([...box.querySelectorAll('[data-pack-month][aria-pressed=true]')].map(b => Number(b.dataset.packMonth))), n = Number(m.dataset.packMonth);
    if (!lit.delete(n)) lit.add(n);
    next = clear && !lit.size ? none : seasonOfMonths([...lit]);
  }
  const fresh = document.createElement('div'); fresh.innerHTML = seasonHtml(next, '', unset);
  const now = fresh.querySelectorAll('[aria-pressed]'); box.querySelectorAll('[aria-pressed]').forEach((b, i) => b.setAttribute('aria-pressed', now[i].getAttribute('aria-pressed')));
  box.querySelector('.field-hint').textContent = seasonHint(next, unset);
  return next;
}
function setItemSeason(item, { weather, months }) { if (weather) item.weather = weather; else delete item.weather; if (months?.length) item.months = [...months]; else delete item.months; }
// A kind's items for a trip's weather, with the Every trip items (item.always, her yes 2026-12-21 3:07 PM). type may be null.
// season: tripSeason() of the trip; without it, everything the type has.
function kindItemsFor(d, type, season = null) { return [...new Set([...(type?.itemIds || []), ...d.packItems.filter(i => i.always).map(i => i.id)])].filter(id => !season || weatherFits(d.packItems.find(i => i.id === id), season)); }
// Her pick of weather for a trip: kind items for the other weather come off (if nothing is packed or changed), and kind items that fit now go on.
function setTripWeather(d, event, start, list, w) {
  const before = list.weather || weatherGuess(start); list.weather = w === weatherGuess(start) ? null : w; if (!list.weather) delete list.weather;
  const type = list.typeId && d.tripTypes.find(t => t.id === list.typeId); let added = 0, removed = 0; if (!type) return { added, removed };
  const item = id => d.packItems.find(i => i.id === id), was = tripSeason(event, start, before), now = tripSeason(event, start, w);
  const off = list.items.filter(x => type.itemIds.includes(x.itemId) && !weatherFits(item(x.itemId), now) && !(x.got || Object.values(x.gotBy || {}).some(Boolean)) && !x.over && x.count == null).map(x => x.id);
  list.items = list.items.filter(x => !off.includes(x.id)); removed = off.length;
  const back = type.itemIds.filter(id => !weatherFits(item(id), was) && weatherFits(item(id), now) && !list.items.some(x => x.itemId === id));
  addToTripList(d, list, back); added = back.length;
  return { added, removed };
}
function itemNote(data, item) { return [item?.always ? 'Every trip' : '', seasonText(item), itemDaily(item) || itemQty(item) > 1 ? howManyText(item) : '', peopleList(data).length ? whoText(data, item) : ''].filter(Boolean).join(' · '); }
// The time of a trip a list is for: the one under way, else the next, else the last one.
function tripStartFor(event, today) {
  const now = occurrenceOn(event, today) || startsBetween(event, today, addDays(today, 800))[0];
  if (now) return now;
  const k = lastStartIndex(event, today); return k >= 0 ? startAt(event, k) : event.date;
}
function tripDays(event) { return rangeDays(event); }
function packList(event, start) { return event?.packing?.[start] || null; }
// Who a trip is packing for: its picked people, or everyone (people added later join).
function packGoing(data, list) { const all = peopleList(data).map(p => p.id); return list?.people ? list.people.filter(id => all.includes(id)) : all; }
// The bags an item goes in on this trip: null = one shared, else a person's id for each.
// date: the trip's start (age groups go by the ages then).
function packUnits(data, list, item, date = todayString()) {
  const going = packGoing(data, list);
  if (!going.length || itemShared(data, item)) return [null];
  const w = itemWho(data, item, date);
  return going.filter(id => w.includes(id));
}
function going1(data, list) { return packGoing(data, list).length; }
/* A trip's own changes to an item (her ask 2026-12-20 13:51: edits in a trip apply to that trip only, unless she also
   saves them to the master list): entry.over = { name, sectionId, daily, who } with only the fields that differ.
   The item as this trip sees it is the master item with those laid over it. */
const PACK_OVER_FIELDS = ['name', 'sectionId', 'daily', 'qty', 'perDay', 'who', 'weather', 'months'];
/* S92 (her ask 2026-12-27, 'the option to update the master list here'): an item added with Add to master list off is on this
   trip only: entry.tripOnly, with what a master item would hold in entry.own { sectionId, daily, qty, perDay, who }. */
function entryItem(data, entry) {
  if (entry.tripOnly) return { ...entry.own, name: entry.name, tripOnly: true };
  const item = data.packItems.find(i => i.id === entry.itemId) || null;
  return item && entry.over ? { ...item, ...entry.over } : item;
}
function packOverOf(item, fields) {
  const over = {};
  for (const k of PACK_OVER_FIELDS) {
    const a = k === 'daily' ? itemDaily(item) : k === 'who' ? JSON.stringify(itemWhoRaw(appData, item)) : k === 'months' ? itemMonths(item).join() : (item[k] ?? null);
    const b = k === 'who' ? JSON.stringify(itemWhoRaw(appData, { ...item, who: fields.who })) : k === 'months' ? itemMonths(fields).join() : (fields[k] ?? null);
    if (a !== b) over[k] = fields[k];
  }
  return Object.keys(over).length ? over : null;
}
function packNeed(data, event, entry, list = null) {
  const item = entryItem(data, entry);
  return Math.max(1, Math.min(PACK_MAX, entry.count ?? (itemPerDay(item) > 1 ? itemPerDay(item) * tripDays(event) : itemDaily(item) ? (list?.daily ?? 1) : itemQty(item))));
}
function unitGot(entry, pid) { return (pid ? entry.gotBy?.[pid] : entry.got) || 0; }
/* The trip's rows by section (master order, Other last), A to Z inside each. view: 'all' (one row per item; an item
   for several people shows how many of their bags have it), a person's id (that person's bag), or 'shared'. */
function packRows(data, event, start, view = 'all') {
  const list = packList(event, start); if (!list) return [];
  const order = new Map(packSections(data).map((s, i) => [s.id, i])), out = [];
  for (const entry of list.items) {
    const item = entryItem(data, entry), need = packNeed(data, event, entry, list);
    const units = packUnits(data, list, item, start), base = { entry, item, name: item?.name || entry.name, need, sectionId: item && order.has(item.sectionId) ? item.sectionId : null };
    const unit = pid => ({ ...base, pid, got: Math.min(unitGot(entry, pid), need), counted: need > 1, group: false, who: '' });
    if (view === 'all') {
      if (units.length === 1) out.push({ ...unit(units[0]), who: units[0] && going1(data, list) > 1 ? personName(data, units[0]) : '' });
      // Everyone: one row counting every bag's share together ('Socks · 3 of 40'), her answer 2026-12-20 21:12.
      else if (units.length > 1) out.push({ ...base, pid: null, group: true, units, per: need, got: units.reduce((n, pid) => n + Math.min(unitGot(entry, pid), need), 0), need: need * units.length, counted: true, who: '' });
    } else if (view === 'shared') { if (units.includes(null)) out.push(unit(null)); }
    else if (units.includes(view)) out.push(unit(view));
  }
  return out.sort((a, b) => (order.get(a.sectionId) ?? 1e6) - (order.get(b.sectionId) ?? 1e6) || a.name.localeCompare(b.name));
}
function packAllDone(data, event, start) { const rows = packRows(data, event, start); return rows.length > 0 && rows.every(r => r.got >= r.need); }
// Daily items on this trip (for the trip-length question). One with its own number per day keeps that and isn't asked about.
function packDailyNames(data, event, start) { return [...new Set((packList(event, start)?.items || []).map(x => entryItem(data, x)).filter(i => itemDaily(i) && itemPerDay(i) === 1).map(i => i.name))]; }
// Ask (again) when there are daily items and the question wasn't answered for this length of trip.
function packAskDaily(data, event, start) { const list = packList(event, start); return !!list && tripDays(event) > 1 && packDailyNames(data, event, start).length > 0 && list.dailyDays !== tripDays(event); }
// The trip's Pack prep task (the starter one, or one she named "Pack ...").
function isPackPrep(prep) { return prep?.id === 'trip-pack' || /^pack\b/i.test(prep?.name || ''); }
function packPrepOf(data, event) { return eventPrepList(data, event).find(isPackPrep) || null; }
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
  const theirs = new Set(kindItemsFor(data, type, tripSeason(event, start)).filter(id => data.packItems.some(i => i.id === id)));
  return mine.size !== theirs.size || [...mine].some(id => !theirs.has(id));
}
// Notes for a kind of trip, newest trip first.
function packNotes(type) { return [...(type?.notes || [])].sort((a, b) => (b.date || '').localeCompare(a.date || '')); }

/* ---------- changes (each inside commitChange) ---------- */
function packListDraft(d, eventId, start) {
  const event = d.events.find(e => e.id === eventId); if (!event) return {};
  event.packing = { ...(event.packing || {}) };
  if (!event.packing[start]) event.packing[start] = { typeId: null, items: [], autoPack: false };
  else event.packing[start] = { ...event.packing[start], items: event.packing[start].items.map(x => ({ ...x, gotBy: { ...(x.gotBy || {}) } })) };
  return { event, list: event.packing[start] };
}
function addToTripList(d, list, itemIds) {
  for (const id of itemIds) {
    const item = d.packItems.find(i => i.id === id);
    if (item && !list.items.some(x => x.itemId === id)) list.items.push({ id: newId(), itemId: id, name: item.name, count: null, got: 0, gotBy: {} });
  }
}
// Master items made during one change (by draft), so the options she picked go only to new ones.
const packMadeIn = new WeakMap();
// New master items from names (one per line); a name already there is reused. Returns their ids.
function addPackItems(d, names, sectionId) {
  const ids = [];
  for (const raw of names) {
    const name = raw.trim(); if (!name) continue;
    let item = findPackItemByName(d, name);
    if (!item) { item = touch({ id: newId(), name, sectionId: sectionId || null, daily: guessDaily(name), who: [] }); const w = weatherFromName(name); if (w) item.weather = w; d.packItems.push(item); if (!packMadeIn.has(d)) packMadeIn.set(d, new Set()); packMadeIn.get(d).add(item.id); }
    if (!ids.includes(item.id)) ids.push(item.id);
  }
  return ids;
}
/* Her rule 2026-12-22 8:08 AM: 'Any item added to any packing list should automatically save to master list as well.'
   Every add already goes through addPackItems; an entry with no master item (copied from a trip whose item was
   deleted, or saved before this rule) gets one here: the master item of the same name if there is one, else a new
   one in the entry's section. A second entry for the same master item is dropped. Returns how many changed. */
// Her S92 choice wins over the rule: a tripOnly entry is left alone here.
function adoptPackOrphans(d, list) {
  const adopted = []; const drop = new Set();
  for (const x of list.items) {
    if (x.tripOnly || (x.itemId && d.packItems.some(i => i.id === x.itemId))) continue;
    const name = String(x.over?.name || x.name || '').trim(); if (!name) continue;
    const [id] = addPackItems(d, [name], x.over?.sectionId || null); if (!id) continue;
    if (list.items.some(y => y !== x && y.itemId === id)) drop.add(x.id); else { x.itemId = id; if (x.over) { delete x.over.name; if (!Object.keys(x.over).length) delete x.over; } }
    adopted.push(id);
  }
  if (drop.size) list.items = list.items.filter(x => !drop.has(x.id));
  return adopted;
}
// A trip-only entry becomes a master item (or the one of that name). Its packed count stays.
function linkTripOnly(d, list, entry, id) {
  if (list.items.some(y => y !== entry && y.itemId === id)) { list.items = list.items.filter(y => y !== entry); return; }
  entry.itemId = id; entry.name = d.packItems.find(i => i.id === id).name; delete entry.tripOnly; delete entry.own;
}
function tripOnlyToMaster(d, list, entry) {
  const had = !!findPackItemByName(d, entry.name), own = entry.own || {}, [id] = addPackItems(d, [entry.name], own.sectionId), it = d.packItems.find(i => i.id === id);
  if (!had) { it.daily = !!own.daily; it.who = own.who || []; if (own.qty > 1) it.qty = own.qty; if (own.perDay > 1) it.perDay = own.perDay; }
  linkTripOnly(d, list, entry, id);
}
// What she typed goes on the trip: as a master item, or on this trip only when o.toMaster is off (an item already on the
// master list stays one). Returns the name it has there.
function addTypedToTrip(d, list, name, sectionId, o) {
  const only = list.items.find(x => x.tripOnly && packNameKey(x.name) === packNameKey(name));
  if (!o.toMaster && !findPackItemByName(d, name)) {
    const daily = o.daily ?? guessDaily(name), own = { sectionId: sectionId || null, daily, who: peopleList(d).map(p => p.id).filter(p => o.who.has(p)) }; if (o.qty > 1) own[daily ? 'perDay' : 'qty'] = o.qty;
    if (!only) list.items.push({ id: newId(), itemId: null, name, tripOnly: true, own, count: null, got: 0, gotBy: {} });
    return only?.name || name;
  }
  const ids = addPackItems(d, [name], sectionId); applyPackNewOptions(d, ids, o);
  if (only) linkTripOnly(d, list, only, ids[0]); else addToTripList(d, list, ids);
  return d.packItems.find(i => i.id === ids[0])?.name || name;
}
/* Changes to a trip that its trip type could learn (S98, her pick 2026-12-27 10:47 AM: a bar asks). This replaces her rule
   of 2026-12-22 8:09 AM that a new item joined the trip's type by itself. list.typeAsk = { was: { itemId: was it on the
   trip before }, small }, noted for what she puts on or takes off herself, never for what the weather, the type or
   Start from another trip brings. */
function noteTypeAsk(list, before) {
  const now = new Set(list.items.filter(x => x.itemId && !x.tripOnly).map(x => x.itemId)), was = { ...(list.typeAsk?.was || {}) }; let hit = false;
  for (const id of new Set([...before, ...now])) if (before.has(id) !== now.has(id) && !(id in was)) { was[id] = before.has(id); hit = true; }
  if (hit) list.typeAsk = { ...(list.typeAsk || {}), was };
}
const tripItemIds = list => new Set((list?.items || []).filter(x => x.itemId && !x.tripOnly).map(x => x.itemId));
// { type (or null), added, small }: items she put on the trip that its type doesn't have, or null. Every trip items belong
// to every type and never count; what she takes off is for this trip only (her marked picture 2026-12-27 11:38 AM).
function typeAskChanges(data, event, start) {
  const list = event && packList(event, start), was = list?.typeAsk?.was; if (!was) return null;
  const type = data.tripTypes.find(t => t.id === list.typeId) || null, on = tripItemIds(list), theirs = new Set(type?.itemIds || []);
  const added = Object.keys(was).map(id => data.packItems.find(i => i.id === id)).filter(i => i && !i.always && !was[i.id] && on.has(i.id) && !theirs.has(i.id)).sort((a, b) => a.name.localeCompare(b.name));
  return added.length ? { type, added, small: !!list.typeAsk.small } : null;
}
// Trips not over yet (today or later): the lists that orphans are adopted on and that a deleted item comes off.
function livePackLists(d, today = todayString()) {
  const out = [];
  for (const ev of d.events || []) for (const [start, list] of Object.entries(ev.packing || {})) if (list && addDays(start, spanDays(ev)) >= today) out.push({ ev, start, list });
  return out;
}
function adoptPackOrphansAll() {
  const any = livePackLists(appData).some(({ list }) => list.items.some(x => !x.tripOnly && (!x.itemId || !appData.packItems.some(i => i.id === x.itemId))));
  if (any) saveQuietly(d => { for (const { ev, start } of livePackLists(d)) { ev.packing = { ...ev.packing, [start]: { ...ev.packing[start], items: ev.packing[start].items.map(x => ({ ...x, ...(x.over ? { over: { ...x.over } } : {}) })) } }; const ids = adoptPackOrphans(d, ev.packing[start]); if (ids.length) touch(ev); } });
}
/* Trip food added in Meal Rotation (her ask 2026-12-22 2:18 PM, 'so I remember to pack them after buying them'): each
   new add goes into the master list's food section (or reuses the item of that name) and onto that trip. Ids are remembered first (no Undo step), so Undo of the adding, or deleting the item later, never brings it
   back. Trips that are over or gone are skipped. */
function takeMealTripFood() {
  if (typeof readTripFoodAdds !== 'function') return 0;
  const taken = new Set(appData.settings?.mealFoodTaken || []), fresh = readTripFoodAdds().filter(a => !taken.has(String(a.id)));
  if (!fresh.length) return 0;
  saveQuietly(d => { d.settings.mealFoodTaken = [...(d.settings.mealFoodTaken || []), ...fresh.map(a => String(a.id))].slice(-500); });
  const today = todayString(), live = fresh.map(a => { if (!a.tripId) return { ...a, eventId: null };   // master list only
    const at = String(a.tripId).lastIndexOf('@'), eventId = String(a.tripId).slice(0, at), start = String(a.tripId).slice(at + 1), ev = appData.events.find(e => e.id === eventId && e.kind === 'trip');
    return ev && at > 0 && occursOn(ev, start) && addDays(start, spanDays(ev)) >= today ? { ...a, eventId, start, ev } : null; }).filter(Boolean);
  if (!live.length) return 0;
  let n = 0; const trips = new Set();
  const ok = commitChange('Trip food from Smorgas Board', d => {
    ensurePackSetup(d);
    let sec = (d.packSections || []).find(x => /food|snack/i.test(x.name || ''))?.id;
    if (!sec) { const made = touch({ id: newId(), name: 'Food & snacks' }); d.packSections.push(made); sec = made.id; }
    for (const a of live) {
      const had = d.packItems.length, [id] = addPackItems(d, [String(a.name).trim()], sec); if (!id) continue;
      if (!a.eventId) { if (d.packItems.length > had) { n++; trips.add('your master list'); } continue; }
      const { event, list } = packListDraft(d, a.eventId, a.start); if (!event) continue;
      const before = tripItemIds(list);
      if (!before.has(id)) { addToTripList(d, list, [id]); noteTypeAsk(list, before); n++; trips.add(event.name); }
      packAfter(d, event, a.start, list); touch(event);
    }
  });
  if (ok && n) showUndoToast(`${n === 1 ? '1 item' : `${n} items`} from Smorgas Board added to ${[...trips].join(' and ')}`);
  return n;
}
// A deleted master item comes off every trip that isn't over (past trips keep their list as it was).
function dropFromLivePackLists(d, set) {
  for (const { ev, start, list } of livePackLists(d)) if (list.items.some(x => set.has(x.itemId))) { ev.packing = { ...ev.packing, [start]: { ...list, items: list.items.filter(x => !set.has(x.itemId)) } }; touch(ev); }
}
// After every change to a trip's list: the first trip of a kind keeps setting its items, and the Pack prep task
// ticks itself when everything is packed (and unticks if something comes off before the day is over).
function packAfter(d, event, start, list) {
  if (addDays(start, spanDays(event)) >= todayString()) adoptPackOrphans(d, list);   // past trips keep their list as it was
  const key = packKey(event, start), type = d.tripTypes.find(t => t.id === list.typeId);
  // A kind no longer learns from its first trip (her design 2026-12-21 4:43 PM: switches never change the kind).
  if (type?.learnedFrom) type.learnedFrom = null;
  const prep = packPrepOf(d, event); if (!prep) return;
  const k = prepDoneKey(event, prep.id, start), all = packAllDone(d, event, start);
  event.done = { ...(event.done || {}) };
  if (all && !event.done[k]) { event.done[k] = todayString(); list.autoPack = true; }
  else if (!all && list.autoPack && event.done[k]) { delete event.done[k]; list.autoPack = false; }
}
/* Lines pasted under '## Before each trip' join the trip prep list (the same for every trip, js/calendar.js).
   'Water plants (1 day before, 10 min)'; no brackets = the day before. A name already there is skipped. */
let prepAdded = 0;
function addTripPrep(d, lines) {
  if (!Array.isArray(d.prepLists)) d.prepLists = [];
  let rec = d.prepLists.find(x => x.kind === 'trip');
  if (!rec) { const l = prepListFor(d, 'trip'); rec = { id: newId(), kind: 'trip', prep: l.prep.map(p => ({ ...p })), keep: [...l.keep] }; d.prepLists.push(rec); }
  rec.prep = rec.prep.map(p => ({ ...p }));
  for (const line of lines) {
    const m = line.match(/^(.*?)\s*\((\d+)\s+days?\s+before(?:,\s*(\d+)\s*min)?\)\s*$/i) || line.match(/^(.*?)\s*\((same day)(?:,\s*(\d+)\s*min)?\)\s*$/i);
    const name = (m ? m[1] : line).trim(), days = m ? (/same/i.test(m[2]) ? 0 : Math.min(90, Number(m[2]))) : 1, minutes = m && m[3] ? Math.min(600, Number(m[3])) : null;
    if (!name || rec.prep.some(p => packNameKey(p.name) === packNameKey(name))) continue;
    rec.prep.push({ id: newId(), name, daysBefore: days, minutes }); prepAdded++;
  }
  touch(rec);
}
// One change to one trip's list, as one Undo step.
function packChange(label, eventId, start, fn) {
  return commitChange(label, d => {
    ensurePackSetup(d);
    const { event, list } = packListDraft(d, eventId, start); if (!event) return;
    const before = tripItemIds(list), typeId = list.typeId, weather = list.weather;
    fn(d, event, list);
    if (list.typeId === typeId && list.weather === weather) noteTypeAsk(list, before);
    packAfter(d, event, start, list);
    touch(event);
  });
}
// Picking a kind: its items are added; the first trip of a new kind starts setting it; another trip ends that.
function setTripType(d, event, start, list, typeId) {
  list.typeId = typeId;
  const type = d.tripTypes.find(t => t.id === typeId); if (!type) return;
  const key = packKey(event, start);
  // A new, empty kind starts with what is already on this trip (once); after that only moves change it.
  if (!type.itemIds.length) type.itemIds = list.items.map(x => x.itemId).filter(id => d.packItems.some(i => i.id === id));
  if (type.learnedFrom) type.learnedFrom = null;
  addToTripList(d, list, kindItemsFor(d, type, tripSeason(event, start)));
  touch(type);
}
/* Starter kinds and items (her picks 2026-12-21 3:04-3:08 PM, option A; the items are my guess at what a family packs,
   she is fine with trimming them). A new master list starts filled (seedPackStarters, the first time she opens
   packing with nothing there); a list she already has gets a starter kind's items only when she first picks that kind
   (addStarterKind): an item whose name she already has joins the kind instead of a second copy.
   Each item: [name, section, kinds ('*' = Every trip), { weather, daily, who ('each' = everyone, '@adults', '@kids', '@little') }]. */
const PACK_STARTER_KINDS = [['beach', 'Beach'], ['business', 'Business'], ['camping', 'Camping'], ['international', 'International'], ['road', 'Road trip'], ['snow', 'Snow trip'], ['family', 'Visiting family'], ['weekend', 'Weekend away']];
const PACK_STARTER_ITEMS = [
  ['Underwear', 'pack-clothes', '*', { daily: true, who: 'each' }], ['Socks', 'pack-clothes', '*', { daily: true, who: 'each' }], ['Shirts', 'pack-clothes', '*', { daily: true, who: 'each' }],
  ['Pants', 'pack-clothes', '*', { daily: false, who: 'each' }], ['Pajamas', 'pack-clothes', '*', { who: 'each' }], ['Walking shoes', 'pack-clothes', '*', { who: 'each' }],
  ['Shorts', 'pack-clothes', '*', { weather: 'warm', who: 'each' }], ['Sun hat', 'pack-clothes', '*', { weather: 'warm', who: 'each' }],
  ['Sweater', 'pack-clothes', '*', { weather: 'cold', who: 'each' }], ['Warm coat', 'pack-clothes', '*', { weather: 'cold', who: 'each' }], ['Hat and gloves', 'pack-clothes', '*', { weather: 'cold', who: 'each' }],
  ['Rain jacket', 'pack-clothes', 'camping road weekend family', { who: 'each' }], ['Swimsuit', 'pack-clothes', 'beach', { who: 'each' }], ['Sandals', 'pack-clothes', 'beach camping', { weather: 'warm', who: 'each' }],
  ['Hiking boots', 'pack-clothes', 'camping', { who: 'each' }], ['Thermal underwear', 'pack-clothes', 'snow camping', { weather: 'cold', who: 'each' }],
  ['Snow pants', 'pack-clothes', 'snow', { who: 'each' }], ['Snow boots', 'pack-clothes', 'snow', { who: 'each' }], ['Ski goggles', 'pack-clothes', 'snow', { who: 'each' }],
  ['Work clothes', 'pack-clothes', 'business', { daily: true, who: '@adults' }], ['Dress shoes', 'pack-clothes', 'business', { who: '@adults' }], ['Belt', 'pack-clothes', 'business', { who: '@adults' }],
  ['Nice outfit', 'pack-clothes', 'family weekend', { who: 'each' }], ['Bag for dirty clothes', 'pack-clothes', '*', {}],
  ['Toothbrush', 'pack-toiletries', '*', { who: 'each' }], ['Toothpaste', 'pack-toiletries', '*', {}], ['Hairbrush', 'pack-toiletries', '*', {}], ['Deodorant', 'pack-toiletries', '*', { who: '@adults' }],
  ['Shampoo', 'pack-toiletries', '*', {}], ['Razor', 'pack-toiletries', '*', { who: '@adults' }], ['Sunscreen', 'pack-toiletries', 'beach camping snow road', {}], ['Lip balm', 'pack-toiletries', 'beach camping snow', {}],
  ['Bug spray', 'pack-toiletries', 'camping', { weather: 'warm' }], ['Hand sanitizer', 'pack-toiletries', 'camping road', {}], ['Soap', 'pack-toiletries', 'camping', {}], ['Toilet paper', 'pack-toiletries', 'camping', {}],
  ['Towels', 'pack-toiletries', 'camping', { who: 'each' }], ['Beach towels', 'pack-toiletries', 'beach', { who: 'each' }],
  ['Prescription medicines', 'pack-medicine', '*', {}], ['Pain reliever', 'pack-medicine', '*', {}], ['Kids’ fever medicine', 'pack-medicine', '*', { who: '@kids' }],
  ['First aid kit', 'pack-medicine', 'camping road', {}], ['Allergy medicine', 'pack-medicine', 'camping road', {}], ['Motion sickness medicine', 'pack-medicine', 'road international', {}],
  ['Phone charger', 'pack-electronics', '*', { who: '@adults' }], ['Portable battery', 'pack-electronics', 'camping road international', {}], ['Headphones', 'pack-electronics', 'business international road', { who: 'each' }],
  ['Laptop and charger', 'pack-electronics', 'business', { who: '@adults' }], ['Tablet', 'pack-electronics', 'road international', {}], ['Travel adapter', 'pack-electronics', 'international', {}],
  ['Camera', 'pack-electronics', 'beach camping international', {}], ['Car charger', 'pack-electronics', 'road', {}],
  ['Wallet', 'pack-documents', '*', { who: '@adults' }], ['Driver’s license', 'pack-documents', '*', { who: '@adults' }], ['Health insurance cards', 'pack-documents', '*', {}],
  ['Passports', 'pack-documents', 'international', { who: 'each' }], ['Visas and entry papers', 'pack-documents', 'international', {}], ['Travel insurance', 'pack-documents', 'international', {}],
  ['Boarding passes', 'pack-documents', 'international business', {}], ['Reservations', 'pack-documents', 'business international weekend', {}], ['Business cards', 'pack-documents', 'business', { who: '@adults' }],
  ['Tent', 'pack-gear', 'camping', {}], ['Sleeping bags', 'pack-gear', 'camping', { who: 'each' }], ['Sleeping pads', 'pack-gear', 'camping', { who: 'each' }], ['Pillows', 'pack-gear', 'camping', { who: 'each' }],
  ['Camp chairs', 'pack-gear', 'camping', { who: 'each' }], ['Headlamps', 'pack-gear', 'camping', { who: 'each' }], ['Lantern', 'pack-gear', 'camping', {}], ['Camp stove and fuel', 'pack-gear', 'camping', {}],
  ['Cooler', 'pack-gear', 'camping beach road', {}], ['Water bottles', 'pack-gear', '*', { who: 'each' }], ['Daypack', 'pack-gear', 'camping international road', {}],
  ['Beach umbrella', 'pack-gear', 'beach', {}], ['Beach toys', 'pack-gear', 'beach', { who: '@kids' }], ['Snorkel gear', 'pack-gear', 'beach', { who: 'each' }],
  ['Skis or snowboards', 'pack-gear', 'snow', { who: 'each' }], ['Sled', 'pack-gear', 'snow', { who: '@kids' }], ['Hand warmers', 'pack-gear', 'snow', {}],
  ['Umbrella', 'pack-gear', 'business family weekend', {}], ['Travel pillow', 'pack-gear', 'international road', { who: 'each' }], ['Luggage locks', 'pack-gear', 'international', {}],
  ['Car seats', 'pack-gear', 'road family weekend camping', { who: '@kids' }], ['Stroller', 'pack-gear', '*', { who: '@little' }], ['Diaper bag', 'pack-gear', '*', { who: '@little' }],
  ['Diapers', 'pack-gear', '*', { daily: true, who: '@little' }], ['Wipes', 'pack-gear', '*', { who: '@little' }],
  ['Snacks for the drive', null, 'road camping', {}], ['Games and books', null, 'family road camping', {}], ['Gift for our hosts', null, 'family', {}]
];
function starterKindChoices(data) { return PACK_STARTER_KINDS.filter(([, name]) => !data.tripTypes.some(t => packNameKey(t.name) === packNameKey(name))).map(([key, name]) => ({ value: `starter:${key}`, label: name })); }
function starterItem(d, [name, sec, , o]) {
  const ex = findPackItemByName(d, name); if (ex) return ex;
  const it = touch({ id: newId(), name, sectionId: d.packSections.some(x => x.id === sec) ? sec : null, daily: o.daily ?? guessDaily(name), who: o.who === 'each' ? 'each' : o.who ? [o.who] : [] });
  const w = o.weather || weatherFromName(name); if (w) it.weather = w; d.packItems.push(it); return it;
}
// The starter kind's record and its items (new ones, or hers with the same name). Returns its id (an existing kind of that name if she has one).
function addStarterKind(d, key) {
  const k = PACK_STARTER_KINDS.find(x => x[0] === key); if (!k) return null;
  const have = d.tripTypes.find(t => packNameKey(t.name) === packNameKey(k[1])); if (have) return have.id;
  ensurePackSetup(d);
  const ids = PACK_STARTER_ITEMS.filter(x => x[2] !== '*' && x[2].split(' ').includes(key)).map(x => starterItem(d, x).id);
  const t = touch({ id: newId(), name: k[1], itemIds: [...new Set(ids)], learnedFrom: null, notes: [] }); d.tripTypes.push(t); return t.id;
}
// A new master list starts filled: every starter item (Every trip ones marked) and the eight starter kinds.
function seedPackStarters(d) {
  ensurePackSetup(d); d.settings.packStarters = true; d.settings.packWeatherGuessedV1 = true; d.settings.packWeatherGuessedV2 = true;
  for (const x of PACK_STARTER_ITEMS) if (x[2] === '*') { const it = starterItem(d, x); it.always = true; }
  for (const [key] of PACK_STARTER_KINDS) addStarterKind(d, key);
}
function packNeedsStarters(data) { return !data.settings?.packStarters && !data.packItems.length && !data.tripTypes.length; }
// The first time she opens packing with nothing there (no Undo step: the app does it by itself).
function seedPackStartersIfEmpty() { if (packNeedsStarters(appData) && saveQuietly(seedPackStarters) && typeof updateTopActions === 'function') updateTopActions(); guessPackWeatherOnce(); adoptPackOrphansAll(); }   // Settings counts follow

/* Trip details' Create packing list (her design 2026-12-21 2:58-3:31 PM): Start from another trip, Trip kind, Weather and
   Who's going, saved with the trip in one change. pack: { from: { eventId, start } | null, typeId ('' = none), weather
   ('' = the guess from the dates), people (ids, or null = everyone) }. Her yes 3:31 PM: unpacked, unchanged items come and
   go to match; anything packed (or changed for this trip) stays. Returns { added, removed } (item counts). */
function packUntouched(x) { return !(x.got || Object.values(x.gotBy || {}).some(Boolean)) && !x.over && x.count == null; }
function applyTripFilters(d, event, start, list, pack) {
  if (packNeedsStarters(d)) seedPackStarters(d);   // a new list's first trip starts from the starters too
  const was = new Set(list.items.map(x => x.id));
  if (pack.from) {
    const src = d.events.find(e => e.id === pack.from.eventId), from = src && packList(src, pack.from.start);
    if (from) {
      for (const x of from.items) if (!list.items.some(y => x.tripOnly ? y.tripOnly && packNameKey(y.name) === packNameKey(x.name) : y.itemId === x.itemId)) { const c = { ...x, id: newId(), got: 0, gotBy: {} }; if (x.over) c.over = { ...x.over }; list.items.push(c); }
      if (from.daily != null) list.daily = from.daily;
      // Its trip-only prep changes come too, unless this trip has its own already.
      if (src.id !== event.id && !Object.keys(event.prepOver || {}).length && !(event.extraPrep || []).length) { event.prepOver = JSON.parse(JSON.stringify(src.prepOver || {})); event.extraPrep = (src.extraPrep || []).map(p => ({ ...p, id: newId() })); }
    }
  }
  const w = pack.weather || weatherGuess(start);
  if (w !== tripWeather(event, start)) setTripWeather(d, event, start, list, w);
  let typeId = pack.typeId || null;
  if (typeId && typeId.startsWith('starter:')) typeId = addStarterKind(d, typeId.slice(8));
  const fresh = !was.size;
  if (typeId !== (list.typeId || null)) {
    const old = list.typeId && d.tripTypes.find(t => t.id === list.typeId), next = typeId && d.tripTypes.find(t => t.id === typeId);
    if (old) { const keep = new Set(next ? next.itemIds : []); list.items = list.items.filter(x => !(old.itemIds.includes(x.itemId) && !keep.has(x.itemId) && packUntouched(x))); }
    if (next) setTripType(d, event, start, list, next.id); else list.typeId = null;
  } else if (fresh && !typeId) addToTripList(d, list, kindItemsFor(d, null, tripSeason(event, start)));   // a one-off trip still gets the Every trip items
  if (pack.daily) setTripDaily(event, list, pack.daily);
  const all = peopleList(d).map(p => p.id), people = pack.people && !all.every(id => pack.people.includes(id)) ? all.filter(id => pack.people.includes(id)) : null;
  if (people) list.people = people; else delete list.people;
  const now = new Set(list.items.map(x => x.id));
  return { added: [...now].filter(id => !was.has(id)).length, removed: [...was].filter(id => !now.has(id)).length };
}
// how: 'tap' (one more; a full one empties), 'less', 'all'. pid: whose bag (null = shared). group: an Everyone row
// for several bags: a tap fills them all, or empties them all when they're all full.
function tickPack(eventId, start, entryId, how, pid = null, group = false) {
  const event = appData.events.find(e => e.id === eventId), rows = packRows(appData, event, start, group ? 'all' : pid || 'shared');
  const before = rows.find(r => r.entry.id === entryId); if (!before) return false;
  return packChange(how === 'none' || (how !== 'less' && before.got >= before.need) ? 'Unpacked' : 'Packed', eventId, start, (d, ev, list) => {
    const e = list.items.find(x => x.id === entryId); if (!e) return;
    const need = packNeed(d, ev, e, list), set = (p, n) => { if (p) e.gotBy = { ...(e.gotBy || {}), [p]: n }; else e.got = n; };
    // Everyone row: a tap packs one more in the first bag that isn't full (a tap when all are full empties them),
    // Untick one takes one from the last bag that has any, Tick all fills every bag.
    if (group) {
      const full = before.got >= before.need, units = before.units;
      if (how === 'all') units.forEach(p => set(p, need));
      else if (how === 'none') units.forEach(p => set(p, 0));   // reset (her ask 2026-12-22 10:14 PM)
      else if (how === 'less') { const p = [...units].reverse().find(u => unitGot(e, u) > 0); if (p) set(p, Math.min(unitGot(e, p), need) - 1); }
      else if (full) units.forEach(p => set(p, 0));
      else { const p = units.find(u => unitGot(e, u) < need); set(p, unitGot(e, p) + 1); }
      return;
    }
    const got = Math.min(unitGot(e, pid), need);
    set(pid, how === 'all' ? need : how === 'none' ? 0 : how === 'less' ? Math.max(0, got - 1) : got >= need ? 0 : got + 1);
  });
}
// A person removed from People comes off the items they were ticked on (just them = shared); trips stop counting them.
function forgetPersonInPacking(d, pid) {
  d.packItems.forEach(i => { if (Array.isArray(i.who) ? i.who.includes(pid) : i.who === pid) touch(Object.assign(i, { who: Array.isArray(i.who) ? i.who.filter(id => id !== pid) : [] })); });
  d.events.forEach(e => { if (!e.packing) return; let hit = false; const p = { ...e.packing };
    for (const k of Object.keys(p)) if (p[k].people?.includes(pid)) { p[k] = { ...p[k], people: p[k].people.filter(x => x !== pid) }; hit = true; }
    if (hit) touch(Object.assign(e, { packing: p })); });
}

/* ---------- screens ---------- */
const packDateText = (event, start) => { const end = addDays(start, spanDays(event)), n = tripDays(event); return `${eventDateText(start)}${end !== start ? ` – ${eventDateText(end)}` : ''} · ${n === 1 ? '1 day' : `${n} days`}`; };

/* A trip's packing list: kind of trip, notes for that kind, then the items by section with tick boxes
   (Restock's rows). Every tap saves at once (Undo in the top bar), so the window has no check. */
function openPackingList(eventId, start = null, after = null) {
  const first = appData.events.find(e => e.id === eventId); if (!first) return null;
  start = start || tripStartFor(first, todayString());
  let body, openRow = null, view = 'all', asked = false, prepsOpen = false;   // view: 'all', a person's id, or 'shared' (screen state)
  const draw = () => {
    const event = appData.events.find(e => e.id === eventId);
    if (!event) { dialog.close(); return; }
    const list = packList(event, start), type = list && appData.tripTypes.find(t => t.id === list.typeId), going = packGoing(appData, list);
    if (view !== 'all' && view !== 'shared' && !going.includes(view)) view = 'all';
    const rows = packRows(appData, event, start, view), people = peopleList(appData);
    const kinds = appData.tripTypes.map(t => `<button type="button" class="week-nudge" data-pack-type="${t.id}" aria-pressed="${t.id === type?.id}">${escapeHtml(t.name)}</button>`).join('');
    const goingText = !people.length ? '' : going.length === people.length ? 'Everyone' : going.length ? going.map(id => personName(appData, id)).join(', ') : 'Nobody picked';
    /* One trip window (her pick 2026-12-20 16:18, 'two different packing views is confusing'): the trip's dates (tap to
       change the trip), its Before you leave tasks to tick, then packing. Edit trip keeps only the trip's details. */
    const title = body.closest('.form-dialog-panel')?.querySelector('.form-dialog-title'); if (title) title.textContent = event.name;
    // Before you leave: each prep task with a switch (on = it shows on her to-do list for this trip; her ask 2026-12-20
    // 21:14), its name opens it to change; the section folds (her ask 21:13), folded to start.
    const preps = eventPrepAll(appData, event).map(x => ({ ...x, date: addDays(start, -Math.max(0, Number(x.prep.daysBefore) || 0)), done: !!event.done?.[prepDoneKey(event, x.prep.id, start)] })).sort((a, b) => a.date.localeCompare(b.date));
    const onCount = preps.filter(x => !x.hidden).length;
    let html = `<p class="pack-trip-dates">${escapeHtml(packDateText(event, start))}</p>
      <button type="button" class="add-part pack-edit-trip" data-action="edit-trip">${icon('edit')}<span>Edit trip: name, dates, repeat</span></button>
      <div class="field"><div class="cal-section-head pack-prep-head"><button type="button" class="pack-prep-toggle" data-action="fold-preps" aria-expanded="${prepsOpen}"><span class="cal-section-title">Before you leave</span><span class="pack-prep-count">${escapeHtml(`${onCount} of ${preps.length} on`)}</span></button>
        <span class="pack-head-tools"><button type="button" class="iconbtn cal-head-add" data-action="add-trip-prep" title="Add prep task" aria-label="Add prep task">${icon('plus')}</button><button type="button" class="iconbtn pack-prep-chevron" data-action="fold-preps" aria-expanded="${prepsOpen}" aria-label="${prepsOpen ? 'Fold' : 'Show'} Before you leave">${icon(prepsOpen ? 'chevronUp' : 'chevronDown')}</button></span></div>
      ${prepsOpen ? `<div class="pack-preps keep-list">${preps.map(x => {
        const note = [eventDateText(x.date), daysBeforeText(Number(x.prep.daysBefore) || 0), x.prep.minutes ? `${x.prep.minutes} min` : '', x.done ? 'done' : '', x.changed ? 'this trip' : ''].filter(Boolean).join(' · ');
        return `<div class="switch-option pack-prep${x.hidden ? ' is-off' : ''}"><input type="checkbox" class="preference-switch" role="switch" data-prep-on="${escapeHtml(x.prep.id)}"${x.hidden ? '' : ' checked'} aria-label="On my to-do list: ${escapeHtml(x.prep.name)}"><button type="button" class="pack-prep-name" data-prep-edit="${escapeHtml(x.prep.id)}" aria-label="Edit ${escapeHtml(x.prep.name)}"><span class="restock-name">${escapeHtml(x.prep.name)}</span><small class="keep-note pack-prep-when">${escapeHtml(note)}</small></button></div>`; }).join('')
        || '<p class="cal-none">No prep tasks yet. Tap + to add one.</p>'}</div>` : ''}</div>
      ${people.length ? `<button type="button" class="prep-line pack-going" data-action="who-going">${escapeHtml(`Who’s going: ${goingText}`)}</button>`
        : '<p class="field-hint" data-people-tip>Add your family to pack one person’s bag at a time. <button type="button" class="text-link pack-inline-link" data-action="people">Add your family</button></p>'}
      <div class="field">${sectionHead('Trip type')}<div class="quick-choices pack-kinds">${kinds}<button type="button" class="week-nudge pack-new-kind" data-action="new-kind">${icon('plus')}<span>New type</span></button></div>
      ${type && type.learnedFrom === packKey(event, start) ? `<p class="field-hint" data-learn-tip>This list becomes your ${escapeHtml(type.name)} list for next time.</p>` : ''}
      ${!appData.tripTypes.length ? '<p class="field-hint" data-kind-tip>Name this type of packing list, like Camping. Your next trip of that type starts from this list.</p>' : ''}</div>`;
    // Notes for this kind of trip (her ask 2026-12-19 20:28)
    const notes = packNotes(type);
    const notesHtml = `<div class="field">${sectionHead('Notes', type ? { action: 'add-note', label: 'Add a note' } : null)}<div class="prep-lines">${type
      ? notes.map(n => `<button type="button" class="prep-line" data-note-id="${n.id}">${escapeHtml([n.date ? eventDateText(n.date) : '', n.text].filter(Boolean).join(' · '))}${n.used ? ` <span class="pack-used">${n.used === 'pack' ? 'On the packing list' : 'Prep task added'}</span>` : ''}</button>`).join('') || `<p class="cal-none">No notes for ${escapeHtml(type.name)} yet.</p>`
      : '<p class="cal-none">Pick a trip type to keep notes for next time.</p>'}</div></div>`;
    // Notes from earlier trips come first, to read while building the list; with none yet they wait at the bottom.
    if (notes.length) html += notesHtml;
    const update = packTypeDiffers(appData, event, start) ? `<button type="button" class="week-nudge restock-all" data-action="update-kind">Update ${escapeHtml(type.name)} list</button>` : '';
    html += `<div class="field"><div class="cal-section-head"><span class="cal-section-title">To pack</span><span class="pack-head-tools">${update}<button type="button" class="iconbtn cal-head-add" data-action="add-items" title="Add items" aria-label="Add items">${icon('plus')}</button></span></div>`;
    // Whose bag: Everyone, one person (their items and ticks), or the shared things (her ask 2026-12-19 20:54).
    if (people.length && list?.items.length) html += `<div class="quick-choices pack-people">${[['all', 'Everyone'], ...going.map(id => [id, personName(appData, id)]), ['shared', 'Shared']]
      .map(([v, t]) => `<button type="button" class="week-nudge" data-pack-view="${v}" aria-pressed="${view === v}">${escapeHtml(t)}</button>`).join('')}</div>`;
    const dailyNames = packDailyNames(appData, event, start);
    if (dailyNames.length) html += `<button type="button" class="text-link pack-daily" data-action="daily">${escapeHtml(`Daily items: ${list.daily ?? 1} each`)}</button>`;
    if (!rows.length) html += `<p class="cal-none">${list?.items.length ? 'Nothing here for this bag.' : appData.packItems.length ? 'Nothing on this list yet. Tap + to pick from your master list.' : 'Nothing yet. Tap + to add what you’ll take.'}</p>`;
    let section;
    for (const r of rows) {
      if (r.sectionId !== section) { if (section !== undefined) html += '</div>'; section = r.sectionId; html += `<p class="days-group-label pack-section">${escapeHtml(packSectionName(appData, r.sectionId))}</p><div class="pack-list">`; }
      const full = r.got >= r.need, safe = escapeHtml(r.name), key = `${r.entry.id}|${r.pid || ''}|${r.group ? 'g' : ''}`, isOpen = openRow === key;
      const count = `${r.got} of ${r.need}`;
      html += `<div class="restock-item pack-item${full ? ' done' : ''}" data-pack-entry="${escapeHtml(key)}"><label class="restock-hit"><input type="checkbox" class="done-check" data-pack-tick="${escapeHtml(key)}"${full ? ' checked' : ''} aria-label="${full ? 'Packed' : 'Pack'}: ${safe}${r.counted ? `, ${count}` : ''}"><span class="restock-name">${safe}${r.who ? ` <small class="keep-note">${escapeHtml(r.who)}</small>` : ''}</span>${r.counted ? `<span class="days-task-min pack-count">${escapeHtml(count)}</span>` : ''}</label>
        <button type="button" class="iconbtn days-task-more" data-action="pack-row" aria-expanded="${isOpen}" title="More for this item" aria-label="More for ${safe}">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</button></div>`;
      if (isOpen) html += `<div class="task-actions pack-actions" data-pack-entry="${escapeHtml(key)}">${[...(r.counted ? [['pack-less', 'undo', 'Untick one', r.got === 0], ['pack-all', 'selectAll', 'Tick all', full]] : []), ['pack-edit', 'edit', 'Edit'], ['pack-remove', 'close', 'Remove']]
        .map(([a, ic, t, off]) => `<button type="button" class="task-action" data-action="${a}"${off ? ' disabled' : ''}>${icon(ic)}<span>${t}</span></button>`).join('')}</div>`;
    }
    if (section !== undefined) html += '</div>';
    html += `</div>${notes.length ? '' : notesHtml}<button type="button" class="text-link" data-action="master">Master packing list (${appData.packItems.length})</button>`;
    body.innerHTML = html;
    const panel = body.closest('.form-dialog-panel');
    dismissibleTip(panel, body.querySelector('[data-learn-tip]'), 'pack-learn');
    dismissibleTip(panel, body.querySelector('[data-kind-tip]'), 'pack-kind');
    dismissibleTip(panel, body.querySelector('[data-people-tip]'), 'pack-people');
    after?.();
    // Her ask 2026-12-19 20:54: look at the trip's length and ask once whether daily items follow it.
    // (After a window over this one closes, wait until it has left history so the question stacks cleanly.)
    if (!asked && packAskDaily(appData, event, start)) {
      asked = true; const ask = () => openPackDailyDialog(eventId, start, draw);
      (Number(history.state?.taskPlannerDialog) || 0) > openDialogs.length ? afterDialogClosed(ask) : setTimeout(ask, 0);
    }
  };
  const change = (label, fn) => { const ok = packChange(label, eventId, start, fn); draw(); return ok; };
  const dialog = openFormDialog({
    title: 'Packing list', noSave: true, refresh: () => draw(),
    build: b => {
      body = b; b.classList.add('cal-dialog', 'pack-dialog');
      const unitOf = key => { const [id, pid, g] = key.split('|'); return [id, pid || null, g === 'g']; };
      b.addEventListener('change', e => {
        const on = e.target.closest('[data-prep-on]');
        if (on) { setTripPrepOn(eventId, on.dataset.prepOn, on.checked); draw(); return; }
        const box = e.target.closest('[data-pack-tick]'); if (!box) return;
        const [id, pid, group] = unitOf(box.dataset.packTick); tickPack(eventId, start, id, 'tap', pid, group); draw();
      });
      b.addEventListener('click', e => {
        const pe = e.target.closest('[data-prep-edit]'); if (pe) { openTripPrepDialog(eventId, pe.dataset.prepEdit, draw); return; }
        const kind = e.target.closest('[data-pack-type]'), note = e.target.closest('[data-note-id]'), btn = e.target.closest('[data-action]');
        const rowKey = e.target.closest('[data-pack-entry]')?.dataset.packEntry, [entryId, pid, group] = rowKey ? unitOf(rowKey) : [];
        const pv = e.target.closest('[data-pack-view]');
        if (pv) { view = pv.dataset.packView; openRow = null; draw(); return; }
        if (kind) {
          const id = kind.dataset.packType, cur = packList(appData.events.find(x => x.id === eventId), start)?.typeId;
          change(id === cur ? 'No trip type' : 'Trip type', (d, event, list) => { if (id === cur) list.typeId = null; else setTripType(d, event, start, list, id); });
          return;
        }
        if (note) { const list = packList(appData.events.find(x => x.id === eventId), start); openPackNoteDialog(list?.typeId, note.dataset.noteId, eventId, start, draw); return; }
        if (!btn) return;
        switch (btn.dataset.action) {
          case 'new-kind': openTripTypeDialog(null, typeId => change('Trip type', (d, event, list) => setTripType(d, event, start, list, typeId))); break;
          case 'add-note': openPackNoteDialog(packList(appData.events.find(x => x.id === eventId), start)?.typeId, null, eventId, start, draw); break;
          case 'update-kind': {
            let name = '';
            change('Update trip type', (d, event, list) => { const t = d.tripTypes.find(x => x.id === list.typeId); if (!t) return; name = t.name; touch(Object.assign(t, { itemIds: list.items.map(x => x.itemId).filter(id => d.packItems.some(i => i.id === id)) })); });
            if (name) showUndoToast(`${name} list updated`);
            break;
          }
          case 'add-items': openPackAddDialog(eventId, start, '', draw); break;
          case 'master': openMasterPackList(draw); break;
          case 'edit-trip': openEventDialog(appData.events.find(x => x.id === eventId), null, draw); break;
          case 'add-trip-prep': prepsOpen = true; openTripPrepDialog(eventId, null, draw); break;
          case 'fold-preps': prepsOpen = !prepsOpen; draw(); break;
          case 'pack-row': openRow = openRow === rowKey ? null : rowKey; draw(); break;
          case 'pack-less': tickPack(eventId, start, entryId, 'less', pid, group); draw(); break;
          case 'pack-all': tickPack(eventId, start, entryId, 'all', pid, group); draw(); break;
          case 'who-going': openWhoGoingDialog(eventId, start, draw); break;
          case 'people': openPeopleDialog(draw); break;
          case 'daily': openPackDailyDialog(eventId, start, draw); break;
          case 'pack-count': openPackCountDialog(eventId, start, entryId, draw); break;
          case 'pack-edit': { const ev = appData.events.find(x => x.id === eventId), en = packList(ev, start)?.items.find(x => x.id === entryId), it = en && appData.packItems.find(i => i.id === en.itemId);
            if (it) openPackItemDialog(it, null, draw, { eventId, start, entryId, over: en.over || null }); else openPackCountDialog(eventId, start, entryId, draw); break; }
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
function openPackAddDialog(eventId, start, prefill = '', after = null, onAdded = null, section = undefined) {   // section: the one open on the trip's page (S85)
  const picked = new Set(), pending = new Map(), sections = packSections(appData);   // pending: item id -> this trip's changes
  let sectionId = section !== undefined ? section : sections[0]?.id || null, body, redrawNew = null;
  const opts = packNewOptions();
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
      // The switch puts it on the trip; the name opens the item to change it for this trip (or the master list too).
      const eff = pending.get(i.id) ? { ...i, ...pending.get(i.id) } : i, note = itemNote(appData, eff);
      html += `<div class="switch-option pack-pick"><input type="checkbox" class="preference-switch" role="switch" data-pick="${i.id}"${picked.has(i.id) ? ' checked' : ''} aria-label="Add ${escapeHtml(eff.name)}"><button type="button" class="pack-pick-name" data-edit-pick="${i.id}" aria-label="Edit ${escapeHtml(eff.name)}">${escapeHtml(eff.name)}${note ? ` <small class="keep-note">${escapeHtml(note)}</small>` : ''}${pending.get(i.id) ? ` <small class="keep-note">${note ? '· ' : ''}this trip</small>` : ''}</button></div>`;
    }
    const exact = q && findPackItemByName(appData, q);
    body.querySelector('[data-picks]').innerHTML = html || `<p class="cal-none">${appData.packItems.length ? (q ? '' : 'Everything on your master list is on this trip.') : 'Your master list is empty. Type an item above to start it.'}</p>`;
    body.querySelector('[data-new-row]').hidden = body.querySelector('[data-new-more]').hidden = !q || !!exact; redrawNew?.();
  };
  const dialog = openFormDialog({
    title: 'Add to packing list', saveLabel: 'Add',
    build: b => {
      body = b; b.classList.add('cal-dialog');
      b.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Find or add an item" placeholder="Find or add an item" value="${escapeHtml(prefill)}">
        <div class="field" data-new-row><span class="field-label">Section for the new item</span>${pickerButton('section', sectionId, packSectionName(appData, sectionId), 'Section')}</div>
        <div data-new-more></div><div class="keep-list" data-picks></div>`;
      redrawNew = wirePackNewOptions(b.querySelector('[data-new-more]'), opts, () => ({ names: [b.querySelector('[data-field=name]').value.trim()], date: start, trip: { eventId, start } }), true);
      b.addEventListener('input', e => { if (e.target.matches('[data-field=name]')) drawList(); });
      b.addEventListener('change', e => { const k = e.target.closest('[data-pick]'); if (k) k.checked ? picked.add(k.dataset.pick) : picked.delete(k.dataset.pick); });
      b.addEventListener('click', e => {
        const ed = e.target.closest('[data-edit-pick]');
        if (ed) { const it = appData.packItems.find(i => i.id === ed.dataset.editPick); if (it) openPackItemDialog(it, null, drawList, { eventId, start, over: pending.get(it.id) || null, onTrip: over => { over ? pending.set(it.id, over) : pending.delete(it.id); picked.add(it.id); drawList(); } }); return; }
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
        const ids = [...picked]; addToTripList(d, list, ids);
        const known = typed && findPackItemByName(d, typed), typedName = typed && !ids.includes(known?.id) ? addTypedToTrip(d, list, typed, sectionId, opts) : '';
        for (const x of list.items) if (pending.get(x.itemId) && ids.includes(x.itemId)) { x.over = pending.get(x.itemId); if (x.over.name) x.name = x.over.name; }
        names = ids.map(id => pending.get(id)?.name || d.packItems.find(i => i.id === id)?.name).concat(typedName).filter(Boolean);
      });
      if (!ok) return false;
      onAdded?.(); after?.();
      afterDialogClosed(() => showUndoToast(names.length === 1 ? `${names[0]} added` : `${names.length} items added`));
      return true;
    }
  });
  return dialog;
}

/* A prep task in the trip window (her ask 2026-12-20 16:50): add, change or remove it for this trip, or with 'Also save to
   the master list' for every trip. Trip only: a master task gets event.prepOver[id] (hidden when removed); a new task
   goes in event.extraPrep. Each save is one Undo step. */
// A prep task on or off for this trip (one Undo step); an extra one keeps its own flag.
// Switches one job on or off for a trip, inside a change. Matching the master list keeps no hidden key; differing from it keeps one
// (a master task saved as off needs hidden: false).
function prepSwitch(d, ev, id, on) {
  if ((ev.extraPrep || []).some(p => p.id === id)) { ev.extraPrep = ev.extraPrep.map(p => { if (p.id !== id) return p; const { hidden, ...rest } = p; return on ? rest : { ...rest, hidden: true }; }); return; }
  const o = { ...(ev.prepOver || {}) }, cur = { ...(o[id] || {}) }, masterOff = !!prepListFor(d, ev.kind).prep.find(p => p.id === id)?.off;
  if (on === !masterOff) delete cur.hidden; else cur.hidden = !on; if (Object.keys(cur).length) o[id] = cur; else delete o[id]; ev.prepOver = o;
}
function setTripPrepOn(eventId, prepId, on) {
  const ids = [].concat(prepId);
  return commitChange(ids.length === 1 ? (on ? 'Prep task on' : 'Prep task off') : on ? 'Prep jobs on' : 'Prep jobs off', d => {
    const ev = d.events.find(x => x.id === eventId); if (!ev) return;
    ids.forEach(id => prepSwitch(d, ev, id, on)); touch(ev);
  });
}
// A job's own changes for one trip go when the master list takes them over; whether it is on for the trip stays.
function clearPrepOver(ev, id) {
  const was = ev.prepOver?.[id]; if (!was) return;
  const o = { ...ev.prepOver }; if ('hidden' in was) o[id] = { hidden: was.hidden }; else delete o[id]; ev.prepOver = o;
}
/* Several jobs at once, picked on Trip prep's Master list (S117): when and minutes; an empty box keeps what each job has. */
function openPrepBulkEdit(eventId, ids, after = null) {
  const dialog = openFormDialog({
    title: ids.length === 1 ? 'Edit 1 job' : `Edit ${ids.length} jobs`,
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<p class="field-hint">Leave a box empty and each job keeps its own.</p>
        <div class="prep-numbers"><input type="number" class="field-input field-number" data-prep="days" inputmode="numeric" min="0" max="90" aria-label="Days before" placeholder="–"><span class="field-word">days before</span></div>
        <div class="prep-numbers"><input type="number" class="field-input field-number" data-prep="minutes" inputmode="numeric" min="1" max="600" aria-label="Minutes" placeholder="–"><span class="field-word">minutes</span></div>
        <label class="pack-update-master"><input type="checkbox" class="done-check" data-prep="to-master" checked><span>Update master list</span></label>`;
    },
    onSave: () => {
      const q = k => dialog.panel.querySelector(`[data-prep=${k}]`), days = q('days').value.trim(), min = q('minutes').value.trim(), toMaster = q('to-master').checked, next = {};
      if (days !== '') { next.daysBefore = Number(days); if (!Number.isInteger(next.daysBefore) || next.daysBefore < 0 || next.daysBefore > 90) throw Error('Days before is a whole number from 0 to 90.'); }
      if (min !== '') { next.minutes = Number(min); if (!Number.isInteger(next.minutes) || next.minutes < 1 || next.minutes > 600) throw Error('Minutes go from 1 to 600.'); }
      if (!Object.keys(next).length) return true;
      const ok = commitChange(`Edit ${ids.length} jobs`, d => {
        const ev = d.events.find(x => x.id === eventId); if (!ev) return;
        const now = new Map(eventPrepAll(d, ev).map(x => [x.prep.id, x])), master = ids.filter(id => now.get(id) && !now.get(id).extra);
        if (ev.extraPrep?.some(p => ids.includes(p.id))) ev.extraPrep = ev.extraPrep.map(p => ids.includes(p.id) ? { ...p, ...next } : p);
        // Only the picked fields move to the master list; a job's other changes stay with this trip.
        if (toMaster) { editPrepMaster(d, ev.kind, l => l.forEach((p, i) => { if (master.includes(p.id)) l[i] = { ...p, ...next }; }));
          for (const id of master) if (ev.prepOver?.[id]) { const cur = { ...ev.prepOver[id] }; Object.keys(next).forEach(k => delete cur[k]); const o = { ...ev.prepOver }; if (Object.keys(cur).length) o[id] = cur; else delete o[id]; ev.prepOver = o; } }
        else for (const id of master) ev.prepOver = { ...(ev.prepOver || {}), [id]: { ...(ev.prepOver?.[id] || {}), ...next } };
        touch(ev);
      });
      if (ok) { after?.(); afterDialogClosed(() => showUndoToast(`${ids.length === 1 ? '1 job' : `${ids.length} jobs`} changed`)); }
      return ok;
    }
  });
  return dialog;
}
function deletePrepJobs(eventId, ids) {
  return commitChange(ids.length === 1 ? 'Remove prep task' : `Remove ${ids.length} prep tasks`, d => {
    const ev = d.events.find(x => x.id === eventId); if (!ev) return;
    if (prepListFor(d, ev.kind).prep.some(p => ids.includes(p.id))) editPrepMaster(d, ev.kind, l => { for (let i = l.length - 1; i >= 0; i--) if (ids.includes(l[i].id)) l.splice(i, 1); });
    ev.extraPrep = (ev.extraPrep || []).filter(p => !ids.includes(p.id));
    if (ev.prepOver) ev.prepOver = Object.fromEntries(Object.entries(ev.prepOver).filter(([id]) => !ids.includes(id)));
    touch(ev);
  });
}
/* opts.master (Trip prep and its Master list): the Update master list box shows, on each time (off for a job only this trip has), as in
   Edit item on Pack (S117). On, adding, editing and deleting save to the Before each trip master list; off, they are for this trip. */
function openTripPrepDialog(eventId, prepId, after = null, opts = {}) {
  const event = appData.events.find(e => e.id === eventId); if (!event) return null;
  const item = prepId ? eventPrepAll(appData, event).find(x => x.prep.id === prepId)?.prep : null; if (prepId && !item) return null;
  const isExtra = !!item && (event.extraPrep || []).some(p => p.id === prepId);
  const save = (label, fn) => { const ok = commitChange(label, d => { const ev = d.events.find(x => x.id === eventId); if (ev) { fn(d, ev); touch(ev); } }); after?.(); return ok; };
  return openPrepItemDialog(item, 'trip', (next, picked) => { const toMaster = picked;
    if (!item) return save('Add prep task', (d, ev) => { if (toMaster) editPrepMaster(d, 'trip', l => l.push({ id: newId(), ...next })); else ev.extraPrep = [...(ev.extraPrep || []), { id: newId(), ...next }]; });
    if (isExtra) return save('Edit prep task', (d, ev) => {
      if (toMaster) { ev.extraPrep = ev.extraPrep.filter(p => p.id !== prepId); editPrepMaster(d, 'trip', l => l.push({ ...item, ...next })); }
      else ev.extraPrep = ev.extraPrep.map(p => p.id === prepId ? { ...p, ...next } : p);
    });
    return save('Edit prep task', (d, ev) => {
      if (toMaster) { editPrepMaster(d, 'trip', l => { const i = l.findIndex(p => p.id === prepId); if (i >= 0) l[i] = { ...l[i], ...next }; }); clearPrepOver(ev, prepId); }
      else { const base = prepListFor(d, 'trip').prep.find(p => p.id === prepId) || {}, same = ['name', 'daysBefore', 'minutes'].every(k => (base[k] ?? null) === (next[k] ?? null));
        const hid = ev.prepOver?.[prepId] && 'hidden' in ev.prepOver[prepId] ? { hidden: !!ev.prepOver[prepId].hidden } : {};
        if (same) clearPrepOver(ev, prepId); else ev.prepOver = { ...(ev.prepOver || {}), [prepId]: { ...next, ...hid } }; }
    });
  }, item ? picked => { const toMaster = picked && !isExtra;
    const ok = save('Remove prep task', (d, ev) => {
      if (isExtra) ev.extraPrep = ev.extraPrep.filter(p => p.id !== prepId);
      else if (toMaster) { editPrepMaster(d, 'trip', l => { const i = l.findIndex(p => p.id === prepId); if (i >= 0) l.splice(i, 1); }); if (ev.prepOver?.[prepId]) { const o = { ...ev.prepOver }; delete o[prepId]; ev.prepOver = o; } }
      else ev.prepOver = { ...(ev.prepOver || {}), [prepId]: { ...(ev.prepOver?.[prepId] || {}), hidden: true } };
    });
    if (ok) afterDialogClosed(() => showUndoToast(isExtra ? `${item.name} removed` : toMaster ? `${item.name} removed from every trip` : `${item.name} switched off for this trip`));
    return ok;
  } : null, item ? 'Edit prep task' : 'Add prep task', true, opts.master ? !isExtra : null);
}

// How many for this trip only (her answer 5b): the trip's own window for the item (S104: one How many everywhere).
function openPackCountDialog(eventId, start, entryId, after) {
  const event = appData.events.find(e => e.id === eventId), entry = packList(event, start)?.items.find(x => x.id === entryId); if (!entry) return null;
  const master = entry.tripOnly ? entryItem(appData, entry) : appData.packItems.find(i => i.id === entry.itemId);
  if (master) return openPackItemDialog(master, null, after, { eventId, start, entryId, over: entry.over || null });
  // The item has left the master list: only its number can change.
  const days = Math.max(1, tripDays(event)), need = packNeed(appData, event, entry, packList(event, start)); let now = { daily: false, raw: String(need), qty: need };
  const total = () => now.daily ? Number(now.raw) * days : Number(now.raw);
  const dialog = openFormDialog({
    title: 'How many?',
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<p class="pack-trip"><strong>${escapeHtml(entry.name)}</strong></p>${howManyHtml(false, need, 'How many for this trip')}<p class="field-hint" data-count-hint>${need} on this trip.</p>`;
      const on = e => { const r = howManyEvent(e); if (r) { now = r; body.querySelector('[data-count-hint]').textContent = total() > 0 ? `${total()} on this trip.` : ''; } };
      body.addEventListener('input', on); body.addEventListener('change', on);
    },
    onSave: () => {
      const n = total();
      if (!Number.isInteger(n) || n < 1 || n > PACK_MAX) throw Error(`How many goes from 1 to ${PACK_MAX}.`);
      const ok = packChange('How many', eventId, start, (d, ev, list) => { const e = list.items.find(x => x.id === entryId); if (e) { e.count = n === 1 ? null : n; e.got = Math.min(e.got || 0, n); for (const k of Object.keys(e.gotBy || {})) e.gotBy[k] = Math.min(e.gotBy[k], n); } });
      after?.(); return ok;
    }
  });
  return dialog;
}

/* The master list: sections (tap a heading to rename it, + adds items there), items as plain lines
   ('Socks · 1 per day + 1') that open the item window, then the kinds of trip. */
function openMasterPackList(after = null, showKind = null) {
  seedPackStartersIfEmpty();
  let body;
  const openSecs = new Set();   // S40: which sections are open while the window is
  let find = '';   // the search box: items, and sections by name (S107)
  let kindFilter = showKind;        // her ask 2026-12-21 9:29 AM: show only the items of one trip kind
  /* Bulk edit (her ask 2026-12-21 4:31 PM, 310 items: 'opening every one to add a new type is staggering'; her pick:
     select many, then edit together). Tick boxes like All tasks' rows; a select line with Select all / Deselect all
     (what Show shows) and the same per open section; a pale green bar (like #selectionBar) with Trip types, Edit, Delete. */
  const picked = new Set();
  let selecting = false, pickSecs = null, selBtn = null;   // S114: the tick box by the title starts picking everywhere, the one on an open section just there (pickSecs)
  // A step inside the window, so Back ends picking before it closes the list.
  const endPicking = () => { selecting = false; pickSecs = null; picked.clear(); draw(); };
  const setSelecting = (on, sec = null) => { if (!on) { dialog.endStep(); return; } if (selecting) pickSecs?.add(sec); else { picked.clear(); selecting = true; pickSecs = sec ? new Set([sec]) : null; dialog.step(endPicking); } draw(); };
  const draw = (onlyResults = false) => {
    for (const id of [...picked]) if (!appData.packItems.some(i => i.id === id)) picked.delete(id);
    const sections = packSections(appData), order = new Map(sections.map((s, i) => [s.id, i]));
    if (kindFilter && !appData.tripTypes.some(t => t.id === kindFilter)) kindFilter = null;
    const kf = kindFilter && new Set([...appData.tripTypes.find(t => t.id === kindFilter).itemIds, ...appData.packItems.filter(i => i.always).map(i => i.id)]);
    const bySection = id => appData.packItems.filter(i => (order.has(i.sectionId) ? i.sectionId : null) === id && (!kf || kf.has(i.id))).sort((a, b) => a.name.localeCompare(b.name));
    const ticks = key => selecting && (!pickSecs || pickSecs.has(key));
    const line = i => { const on = picked.has(i.id); return `<div class="pack-sel-row${on ? ' selected' : ''}">${ticks(order.has(i.sectionId) ? i.sectionId : 'other') ? `<input type="checkbox" class="pick-check tl-check" data-pick="${i.id}"${on ? ' checked' : ''} aria-label="${escapeHtml(`Select ${i.name}`)}">` : ''}<button type="button" class="prep-line" data-item-id="${i.id}">${escapeHtml([i.name, itemNote(appData, i)].filter(Boolean).join(' · '))}</button></div>`; };
    const allTick = (ids, name) => pickAllHtml(ids, picked, name, (list, on) => `data-pick-all="${list}" data-pick-on="${on}"`);
    /* S40 (her note 2026-12-20 2:28 PM): sections fold like Meal Rotation's Master grocery list categories (grocery.js
       catHeader: a right arrow that turns down, the name over a count, a divider; all start closed). + adds to the
       section and opens it; an open section's header shows a pencil (rename, delete) before the + (her ask 2026-12-20 4:43 PM, like
       Meal Rotation's Master grocery list, S230). */
    const fq = packNameKey(find);
    const block = ({ id, name, items }) => {
      const key = id || 'other', n = items.length; if (kf && !n) return '';
      const open = fq ? searchFoldOpen(key, fq) : kf ? !openSecs.has('x:' + key) : openSecs.has(key), label = `${open ? 'Close' : 'Open'} ${escapeHtml(name)}`;
      return `<div class="pack-fold" data-fold-key="${key}"><div class="pack-fold-head" aria-expanded="${open}">
        <button type="button" class="pack-fold-chevbtn" data-fold="${key}" aria-expanded="${open}" aria-label="${label}" tabindex="-1"><span class="pack-fold-chevron">${icon('chevronRight')}</span></button>
        <button type="button" class="pack-fold-toggle" data-fold="${key}" aria-expanded="${open}" aria-label="${label}"><span class="pack-fold-name">${escapeHtml(name)}</span><span class="pack-fold-count">${n === 1 ? '1 item' : n ? `${n} items` : 'No items yet'}</span></button>
        ${open && id ? `<button type="button" class="iconbtn pack-section-edit" data-section-id="${id}" title="Rename ${escapeHtml(name)}" aria-label="Rename ${escapeHtml(name)}">${icon('edit')}</button>` : ''}
        ${!open || !n ? '' : ticks(key) ? allTick(items.map(i => i.id), `in ${name}`) : pickHereButton(`data-pick-here="${key}"`, name)}
        <button type="button" class="iconbtn cal-head-add" data-action="add-item" data-section="${id || ''}" title="Add to ${escapeHtml(name)}" aria-label="Add to ${escapeHtml(name)}">${icon('plus')}</button></div>
        ${open ? `<div class="prep-lines pack-fold-items">${items.map(line).join('')}</div>` : ''}</div>`;
    };
    const other = bySection(null), people = peopleList(appData);
    const blocks = searchSections([...sections.map(s => ({ id: s.id, name: s.name, items: bySection(s.id) })), ...(other.length ? [{ id: null, name: 'Other', items: other }] : [])], fq, i => packNameKey(i.name).includes(fq));
    // Typing redraws only what is under the search box, so the keyboard stays up.
    const top = `${appData.packItems.length ? '' : '<p class="field-hint" data-master-tip>Add everything you might take on any trip. For each trip you’ll pick from this list.</p>'}
      <div class="field">${sectionHead('Family')}<div class="prep-lines"><button type="button" class="prep-line" data-action="people">${escapeHtml(people.length ? people.map(p => p.name).join(', ') : 'Add your family')}</button></div></div>
      ${appData.tripTypes.length ? `<div class="field">${sectionHead('Show')}${pickerButton('kind-filter', kindFilter || '', kindFilter ? appData.tripTypes.find(t => t.id === kindFilter).name : 'All items', 'Show')}
        ${kf ? `<p class="field-hint">${escapeHtml(`${appData.packItems.filter(i => kf.has(i.id)).length} items on ${appData.tripTypes.find(t => t.id === kindFilter).name} trips. Items you add or paste here join ${appData.tripTypes.find(t => t.id === kindFilter).name} and its coming trips too.`)}</p>` : ''}</div>` : ''}`;
    const results = `${(() => { const shown = blocks.flatMap(b => b.items).map(i => i.id), np = shown.filter(id => picked.has(id)).length;
        return selecting && shown.length ? `<div class="tl-select-line pack-select-line"><span class="tl-count" role="status">${escapeHtml(picked.size ? `${np} of ${shown.length} selected${picked.size > np ? `, plus ${picked.size - np} not shown` : ''}` : 'Pick items to change many at once')}</span>
          <button type="button" class="iconbtn tick-all" data-pick-all="${shown.join(' ')}" data-pick-on="1" title="Select all" aria-label="Select all items"${np === shown.length ? ' disabled' : ''}>${icon('pick')}</button>
          <button type="button" class="iconbtn tick-all" data-pick-none="1" title="Deselect all" aria-label="Deselect all"${picked.size ? '' : ' disabled'}>${icon('pickClear')}</button></div>` : ''; })()}
      ${blocks.map(block).join('')}${fq && !blocks.length ? '<p class="cal-none">No items match.</p>' : ''}
      ${kf && !appData.packItems.some(i => kf.has(i.id)) ? '<p class="cal-none">No items on this trip type yet.</p>' : ''}
      ${fq ? '' : `${kf ? `<button type="button" class="add-part" data-action="add-item" data-section="">${icon('plus')}<span>${escapeHtml(`Add or paste items for ${appData.tripTypes.find(t => t.id === kindFilter).name}`)}</span></button>` : ''}
      <button type="button" class="add-part" data-action="add-section">${icon('plus')}<span>Add a section</span></button>
      <div class="field">${sectionHead('Trip types', { action: 'add-kind', label: 'Add a trip type' })}<div class="prep-lines">${appData.tripTypes.map(t => `<button type="button" class="prep-line" data-kind-id="${t.id}">${escapeHtml(`${t.name} · ${t.itemIds.filter(id => appData.packItems.some(i => i.id === id)).length} items`)}</button>`).join('') || '<p class="cal-none">None yet. Pick or add one on a trip’s packing list.</p>'}</div></div>`}`;
    if (onlyResults && body.querySelector('[data-master-results]')) body.querySelector('[data-master-results]').innerHTML = results;
    else body.innerHTML = top + (appData.packItems.length ? searchLine('master-search', find, 'Search items') : '') + `<div data-master-results>${results}</div>`;
    body.querySelector('.pack-sel-bar')?.remove();
    if (!selBtn) { selBtn = document.createElement('button'); selBtn.type = 'button'; selBtn.className = 'iconbtn group-pick-add'; selBtn.onclick = () => setSelecting(!selecting); body.closest('.form-dialog-panel').append(selBtn); }
    selBtn.hidden = !appData.packItems.length; selBtn.title = selecting ? 'Stop selecting' : 'Pick several to edit'; selBtn.setAttribute('aria-label', selBtn.title); selBtn.setAttribute('aria-pressed', String(selecting)); selBtn.innerHTML = icon(selecting ? 'pickOn' : 'pick');
    dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-master-tip]'), 'pack-master');
    if (picked.size) {
      const b = (action, ic, text) => `<button type="button" class="sel-action" data-sel="${action}" aria-label="${escapeHtml(text)}">${icon(ic)}<span>${text}</span></button>`;
      body.insertAdjacentHTML('beforeend', `<section class="pack-sel-bar" aria-label="Selected items">${b('kinds', 'tag', 'Type')}${peopleList(appData).length ? b('people', 'people', 'People') : ''}${b('edit', 'edit', 'Edit')}${b('delete', 'trash', 'Delete')}</section>`);
    }
  };
  const redraw = () => { draw(); after?.(); };
  const dialog = openFormDialog({
    title: 'Master packing list', noSave: true, refresh: () => draw(),
    build: b => {
      body = b; b.classList.add('cal-dialog', 'pack-dialog');
      b.addEventListener('input', e => { if (e.target.matches('[data-action-input=master-search]')) { find = e.target.value; draw(true); } });
      b.addEventListener('click', e => {
        const item = e.target.closest('[data-item-id]'), sec = e.target.closest('[data-section-id]'), kind = e.target.closest('[data-kind-id]'), btn = e.target.closest('[data-action]'), fold = e.target.closest('[data-fold]');
        // A dropdown like Trip kind (her ask 2026-12-21 11:50 AM: kinds will pile up).
        if (e.target.closest('[data-field=kind-filter]')) { openChoiceDialog({ title: 'Show', value: kindFilter || '', search: appData.tripTypes.length > 8, choices: [{ value: '', label: 'All items' }, ...[...appData.tripTypes].sort((a, b) => a.name.localeCompare(b.name)).map(t => ({ value: t.id, label: t.name }))], onPick: v => { kindFilter = v || null; draw(); } }); return; }
        const pa = e.target.closest('[data-pick-all]'), sel = e.target.closest('[data-sel]');
        const ph = e.target.closest('[data-pick-here]'); if (ph) { setSelecting(true, ph.dataset.pickHere); return; }
        if (pa) { pa.dataset.pickAll.split(' ').filter(Boolean).forEach(id => pa.dataset.pickOn ? picked.add(id) : picked.delete(id)); draw(); return; }
        if (e.target.closest('[data-pick-none]')) { picked.clear(); draw(); return; }
        if (sel) { const ids = [...picked], done = () => { picked.clear(); redraw(); };
          if (sel.dataset.sel === 'kinds') openPackBulkKinds(ids, redraw); else if (sel.dataset.sel === 'people') openPackBulkPeople(ids, redraw); else if (sel.dataset.sel === 'edit') openPackBulkEdit(ids, redraw); else packBulkDelete(ids, done);
          return; }
        if (fold && find.trim()) { toggleSearchFold(fold.dataset.fold); draw(); }
        else if (fold) { const k = (kindFilter ? 'x:' : '') + fold.dataset.fold; openSecs.has(k) ? openSecs.delete(k) : openSecs.add(k); draw(); }
        else if (item) openPackItemDialog(appData.packItems.find(i => i.id === item.dataset.itemId), null, redraw);
        else if (sec) openPackSectionDialog(packSections(appData).find(s => s.id === sec.dataset.sectionId), redraw);
        else if (kind) openTripTypeDialog(appData.tripTypes.find(t => t.id === kind.dataset.kindId), redraw);
        else if (btn?.dataset.action === 'add-item') { openSecs.add(btn.dataset.section || 'other'); openSecs.delete('x:' + (btn.dataset.section || 'other')); draw(); openPackItemDialog(null, btn.dataset.section || null, redraw, null, kindFilter); }
        else if (btn?.dataset.action === 'add-section') openPackSectionDialog(null, redraw);
        else if (btn?.dataset.action === 'add-kind') openTripTypeDialog(null, redraw);
        else if (btn?.dataset.action === 'people') openPeopleDialog(redraw);
      });
      b.addEventListener('change', e => { const c = e.target.closest('[data-pick]'); if (!c) return; c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick); const top = b.scrollTop; draw(); b.scrollTop = top; });
      draw();
    },
    onSave: () => true
  });
  return dialog;
}

/* Bulk edit, from the selection bars (her picks 2026-12-21 4:31 PM and 5:43-5:45 PM). One window shape for Kind and
   People: a switch per kind (or person) that shows where the ticked items stand: on (all have it), off (none) or half
   (some); a half switch is left alone until she taps it. By the title, an all on / some / all off switch for every row
   (like the packing headings). Kind has a + for a new kind (switched on). One Undo step for the lot. Every trip is not
   here... her 5:45 PM ask, then back at 5:48 PM: Every trip is the first row and switching it on switches every kind on. */
function openPackBulkSwitches(ids, { title, rows, has, apply, label, hint, add = null, link = null }, after = null) {
  const items = () => ids.map(id => appData.packItems.find(i => i.id === id)).filter(Boolean);
  let state = {};
  const startOf = key => { const n = items().filter(i => has(i, key)).length; return n === items().length && n ? 'on' : n ? 'mixed' : 'off'; };
  const stateOf = key => state[key] ?? startOf(key);
  let body, tri;
  const row = (key, name) => { const st = stateOf(key); return `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-bulk-key="${escapeHtml(key)}"${st === 'on' ? ' checked' : ''}${st === 'mixed' ? ' data-mixed="1"' : ''}><span>${escapeHtml(name)}${st === 'mixed' ? ' <small class="pack-bulk-some">(some)</small>' : ''}</span></label>`; };
  const draw = () => {
    const n = items().length, keys = rows();
    body.innerHTML = `<p class="field-hint">${escapeHtml(`${n === 1 ? '1 item' : `${n} items`}. ${hint}`)}</p>
      <div class="keep-list">${keys.map(([k, name]) => row(k, name)).join('') || '<p class="cal-none">None yet.</p>'}</div>`;
    body.querySelectorAll('[data-mixed]').forEach(x => { x.indeterminate = true; });
    const sts = keys.map(([k]) => stateOf(k)), on = sts.filter(x => x === 'on').length;
    const pos = keys.length && on === keys.length ? 'on' : sts.every(x => x === 'off') ? 'off' : 'mixed';
    if (tri) tri.innerHTML = keys.length ? triSwitchHtml('bulk', pos === 'on' ? 2 : pos === 'off' ? 0 : 1, 2, label).replace('data-trip-secall="bulk"', 'data-bulk-all="1"') : '';
  };
  const dialog = openFormDialog({
    title,
    build: b => { body = b; b.classList.add('cal-dialog'); 
      b.addEventListener('change', e => { const k = e.target.closest('[data-bulk-key]'); if (k) { state[k.dataset.bulkKey] = k.checked ? 'on' : 'off'; link?.(state, k.dataset.bulkKey, k.checked, rows().map(([x]) => x)); draw(); } });
    },
    onSave: () => {
      const keys = Object.keys(state).filter(k => state[k] !== startOf(k)).sort((a, b) => (b === 'always') - (a === 'always')); if (!keys.length) return true;
      const list = items().map(i => i.id);
      const ok = commitChange(`${title} for ${list.length} items`, d => { for (const k of keys) apply(d, new Set(list), k, state[k] === 'on'); });
      if (ok) { after?.(); afterDialogClosed(() => showUndoToast(`${list.length === 1 ? '1 item' : `${list.length} items`} changed`)); }
      return ok;
    }
  });
  const panel = dialog.panel.closest('.form-dialog-panel');
  tri = document.createElement('span'); tri.className = 'bulk-all-switch' + (add ? ' with-add' : ''); panel.append(tri);
  tri.addEventListener('click', e => { if (!e.target.closest('[data-bulk-all]')) return; const keys = rows().map(([k]) => k), sts = keys.map(stateOf);
    const pos = sts.every(x => x === 'on') ? 'on' : sts.every(x => x === 'off') ? 'off' : 'mixed';
    if (pos === 'mixed') keys.forEach(k => { state[k] = 'on'; });
    else if (pos === 'on') keys.forEach(k => { state[k] = 'off'; });
    else { const start = keys.map(startOf); state = start.some(x => x !== 'off') && !start.every(x => x === 'on') ? {} : Object.fromEntries(keys.map(k => [k, 'on'])); }
    draw(); });
  if (add) { const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'iconbtn group-pick-add'; btn.title = add.label; btn.setAttribute('aria-label', add.label); btn.innerHTML = icon('plus');
    btn.onclick = () => add.run(key => { if (key) state[key] = 'on'; draw(); }); panel.append(btn); }
  draw();
  return dialog;
}
function openPackBulkKinds(ids, after = null) {
  return openPackBulkSwitches(ids, {
    title: 'Trip type', label: 'every trip type', hint: 'Switch a type on to put them all on it, off to take them all off.',
    // Every trip stays first (her call 2026-12-21 5:48 PM): on also switches every kind on; any kind off switches it off.
    rows: () => [['always', 'Every trip'], ...[...appData.tripTypes].sort((a, b) => a.name.localeCompare(b.name)).map(t => [t.id, t.name])],
    has: (i, k) => k === 'always' ? !!i.always : !!i.always || !!appData.tripTypes.find(t => t.id === k)?.itemIds.includes(i.id),
    link: (state, k, on, keys) => { if (k === 'always' && on) keys.forEach(x => { state[x] = 'on'; }); else if (k !== 'always' && !on) state.always = 'off'; },
    // Every trip counts as every kind, so taking it off first writes the kinds down; the kinds switched off come after (S89).
    apply: (d, set, k, on) => { if (k === 'always') { if (!on) { const every = d.packItems.filter(i => set.has(i.id) && i.always).map(i => i.id); d.tripTypes.forEach(t => { const add = every.filter(id => !t.itemIds.includes(id)); if (add.length) touch(Object.assign(t, { itemIds: [...t.itemIds, ...add] })); }); } d.packItems.forEach(i => { if (set.has(i.id) && !!i.always !== on) { if (on) i.always = true; else delete i.always; touch(i); } }); return; } const t = d.tripTypes.find(x => x.id === k); if (!t) return; const next = on ? [...t.itemIds, ...[...set].filter(id => !t.itemIds.includes(id))] : t.itemIds.filter(id => !set.has(id)); if (next.length !== t.itemIds.length) touch(Object.assign(t, { itemIds: next })); },
    add: { label: 'New trip type', run: done => openTripTypeDialog(null, done) }
  }, after);
}
// People (her ask 2026-12-21 5:43 PM): who the ticked items are for. Changing a person writes names (an age group
// rule on those items becomes the names it means today), like the item window's names-only Who.
function openPackBulkPeople(ids, after = null) {
  return openPackBulkSwitches(ids, {
    title: 'People', label: 'everyone', hint: 'Switch a person on to pack them all for them. Everyone off means shared.',
    rows: () => peopleList(appData).map(p => [p.id, p.name]),
    has: (i, k) => itemWho(appData, i).includes(k),
    apply: (d, set, k, on) => { const order = peopleList(d).map(p => p.id); d.packItems.forEach(i => { if (!set.has(i.id)) return; const w = new Set(itemWho(d, i)); const was = w.has(k); on ? w.add(k) : w.delete(k); if (was !== on) { i.who = order.filter(id => w.has(id)); touch(i); } }); }
  }, after);
}
/* Edit: section, how many, who and weather for all the ticked items. Nothing is picked at first, and only what she
   picks changes (a hint says so). Who: one tap for Everyone, Shared or an age group. */
// trip ({eventId, start}, from Organize): a weather change also takes the items off that trip when they no longer fit
// and nothing of them is packed yet (her note 2026-12-21 7:08 PM).
function openPackBulkEdit(ids, after = null, trip = null) {
  const items = () => ids.map(id => appData.packItems.find(i => i.id === id)).filter(Boolean);
  const unset = 'Nothing picked, so each item keeps its own.';
  const draft = { sectionId: undefined, season: undefined, daily: undefined, qty: undefined, who: undefined };
  const people = peopleList(appData);
  const WHO = [['everyone', 'Everyone'], ['shared', 'Shared'], ...PEOPLE_GROUPS.map(g => ['@' + g.id, g.name])];
  let body;
  const btns = (field, list) => `<div class="quick-choices kind-choices">${list.map(([v, t]) => `<button type="button" class="week-nudge" data-bulk-field="${field}" data-v="${escapeHtml(String(v))}" aria-pressed="${String(draft[field]) === String(v)}">${escapeHtml(t)}</button>`).join('')}</div>`;
  const draw = () => {
    const n = items().length;
    body.innerHTML = `<p class="field-hint">${escapeHtml(`${n === 1 ? '1 item' : `${n} items`}. Only what you pick changes; the rest stays as each item has it.`)}</p>
      <div class="field">${sectionHead('Section')}${pickerButton('bulk-section', draft.sectionId ?? '', draft.sectionId === undefined ? 'Leave as it is' : packSectionName(appData, draft.sectionId), 'Section')}</div>
      ${people.length ? `<div class="field">${sectionHead('Who is it for?')}${btns('who', WHO)}</div>` : ''}
      <div class="field">${sectionHead(draft.who === undefined ? 'How many?' : draft.who === 'shared' ? 'How many to share?' : 'How many per person?')}${howManyHtml(draft.daily, draft.qty)}</div>
      ${seasonHtml(draft.season || { weather: null, months: [] }, sectionHead('Weather'), unset)}`;
  };
  const dialog = openFormDialog({
    title: `Edit ${items().length === 1 ? '1 item' : `${items().length} items`}`,
    build: b => { body = b; b.classList.add('cal-dialog'); draw();
      b.addEventListener('click', e => {
        const sn = seasonTap(e, draft.season, { clear: true, unset }); if (sn) { draft.season = sn.weather == null ? undefined : sn; return; }
        const f = e.target.closest('[data-bulk-field]');
        const per = e.target.closest('[data-per]');   // a second tap on the picked choice unpicks it (a first tap comes here before its change)
        if (per && draft.daily === (per.dataset.per === 'true')) { Object.assign(draft, { daily: undefined, qty: undefined }); setTimeout(draw, 0); return; }
        if (f) { const k = f.dataset.bulkField, v = f.dataset.v; draft[k] = String(draft[k]) === String(v) ? undefined : v; draw(); return; }
        if (e.target.closest('[data-field=bulk-section]')) openChoiceDialog({ title: 'Section', value: draft.sectionId ?? '', choices: [...packSections(appData).map(s => ({ value: s.id, label: s.name })), { value: '', label: 'Other' }], onPick: v => { draft.sectionId = v || null; draw(); } });
      });
      const many = e => { const r = howManyEvent(e, true); if (r && r.daily != null) Object.assign(draft, { daily: r.daily, qty: r.qty }); };
      b.addEventListener('input', many); b.addEventListener('change', many);
    },
    onSave: () => {
      const ch = Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== undefined)); if (!Object.keys(ch).length) return true;
      const set = new Set(items().map(i => i.id)), all = people.map(p => p.id);
      const ok = commitChange(`Edit ${set.size} items`, d => d.packItems.forEach(i => {
        if (!set.has(i.id)) return;
        if ('sectionId' in ch) i.sectionId = ch.sectionId;
        if ('season' in ch) setItemSeason(i, ch.season);
        if ('daily' in ch) { i.daily = ch.daily; delete i.qty; delete i.perDay; if (ch.qty > 1) i[ch.daily ? 'perDay' : 'qty'] = ch.qty; }
        if ('who' in ch) i.who = ch.who === 'everyone' ? [...all] : ch.who === 'shared' ? [] : [ch.who];
        touch(i);
      }) || (() => { if (!trip || !('season' in ch)) return; const ev = d.events.find(e => e.id === trip.eventId), l = packList(ev, trip.start); if (!l) return;
        const w = tripSeason(ev, trip.start), n0 = l.items.length; l.items = l.items.filter(x => !(set.has(x.itemId) && packUntouched(x) && !weatherFits(d.packItems.find(i => i.id === x.itemId), w)));
        if (l.items.length !== n0) { packAfter(d, ev, trip.start, l); touch(ev); } })());
      if (ok) { after?.(); afterDialogClosed(() => showUndoToast(`${set.size === 1 ? '1 item' : `${set.size} items`} changed`)); }
      return ok;
    }
  });
  return dialog;
}
function packBulkDelete(ids, after = null) {
  const set = new Set(ids), n = appData.packItems.filter(i => set.has(i.id)).length; if (!n) return;
  if (commitChange(`Delete ${n} packing items`, d => { d.packItems = d.packItems.filter(i => !set.has(i.id)); dropFromLivePackLists(d, set); d.tripTypes.forEach(t => { if (t.itemIds.some(id => set.has(id))) touch(Object.assign(t, { itemIds: t.itemIds.filter(id => !set.has(id)) })); }); })) { after?.(); showUndoToast(`${n === 1 ? '1 item' : `${n} items`} deleted`); }
}

/* Add (several at once, one per line) or edit one master item: name, section, how many (Just one / One per day,
   one-tap buttons and a sentence, UI rule 55), who it's for (Each person / Shared / Just for one person), and the
   kinds of trip it's on (optional; kinds learn from trips by themselves). New items get guessed defaults. */
/* Packing (her pick 2026-12-20 11:32, 'super unintuitive, I can't find anything'): the suitcase in the top bar opens
   this from any screen. The master list first, then each trip coming up within a year (soonest first) with how much is
   packed, then + Add a trip. Each row opens the same windows as before. */
const PACK_HUB_DAYS = 366;
function packHubTrips(data, today = todayString()) { return upcomingTrips(data, today, PACK_HUB_DAYS); }
function packedText(data, event, start) {
  const rows = packRows(data, event, start);
  if (!packList(event, start) || !rows.length) return 'Nothing on it yet';
  const done = rows.filter(r => r.got >= r.need).length;
  return done === rows.length ? 'All packed' : `${done} of ${rows.length} packed`;
}
function openPackingHub() {
  let body;
  const draw = () => {
    const trips = packHubTrips(appData), n = appData.packItems.length;
    body.innerHTML = `<div class="field"><div class="prep-lines"><button type="button" class="prep-line" data-action="hub-master">${escapeHtml(`Master packing list · ${n === 1 ? '1 item' : `${n} items`}`)}</button></div></div>
      <div class="field">${sectionHead('Trips coming up', { action: 'hub-add-trip', label: 'Add a trip' })}<div class="prep-lines">${trips.map(({ event, start }) =>
        `<button type="button" class="prep-line pack-hub-trip" data-event-id="${event.id}" data-start="${start}"><strong>${escapeHtml(event.name)}</strong><span>${escapeHtml(`${packDateText(event, start)} · ${packedText(appData, event, start)}`)}</span></button>`).join('')
        || '<p class="cal-none">No trips in the next year. Add one with +.</p>'}</div></div>`;
  };
  const dialog = openFormDialog({
    title: 'Packing', noSave: true, refresh: () => draw(),
    build: b => {
      body = b; b.classList.add('cal-dialog', 'pack-dialog');
      b.addEventListener('click', e => {
        const trip = e.target.closest('[data-event-id]'), btn = e.target.closest('[data-action]');
        if (trip) openPackingList(trip.dataset.eventId, trip.dataset.start, draw);
        else if (btn?.dataset.action === 'hub-master') openMasterPackList(draw);
        else if (btn?.dataset.action === 'hub-add-trip') openEventDialog(null, todayString(), draw, 'trip');
      });
      draw();
    },
    onSave: () => true
  });
  return dialog;
}

/* Who is it for: just the family's names (her ask 2026-12-20 21:19: no Everyone / Adults / Kids / Little ones switches).
   An item kept by an age group opens with those people switched on; who: a Set of person ids. */
// Her ask 2026-12-21 8:48 AM: two columns, Adults and Kids (by birthday on the trip's date; no birthday = adult).
function whoSwitchesHtml(who, date = todayString()) {
  const kids = new Set(groupMembers(appData, 'kids', date)), people = peopleList(appData);
  const sw = p => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-who-person="${p.id}"${who.has(p.id) ? ' checked' : ''}><span>${escapeHtml(p.name)}</span></label>`;
  const col = (name, list) => list.length ? `<div class="pack-who-col"><span class="pack-who-colhead">${name}</span>${list.map(sw).join('')}</div>` : '';
  return `<div class="pack-who-names pack-who-cols">${col('Adults', people.filter(p => !kids.has(p.id)))}${col('Kids', people.filter(p => kids.has(p.id)))}</div>`;
}
// 'Update master list' (her ask 2026-12-20 21:26): a tick box right under the name box, in the trip's item and prep windows.
function updateMasterBox(on) { return `<label class="pack-update-master"><input type="checkbox" class="done-check" data-field="to-master"${on ? ' checked' : ''}><span>Update master list</span></label>`; }
/* S87 (her ask 2026-12-27 'there should be other options when adding a packing item, like trip types'): More options in
   every window that makes a new item (Quick add, Add to packing list, the master list's Add items), closed to start.
   o = packNewOptions(): what she changed; anything untouched keeps the app's own guess (daily and weather from the
   name, shared, the type the master list shows; from a trip no type, the bar on its Master list page asks). ctx() = { names: [..], typeId, date, trip { eventId, start } }. */
function packNewOptions() { return { daily: null, qty: null, season: null, who: new Set(), kinds: new Map(), always: false, open: false, toMaster: true }; }
// The item names in a typed or pasted list, without its headings and [who] tags.
function packPlainNames(text) { return text.split('\n').map(s => s.trim()).filter(s => s && !/^#/.test(s) && !/^[^:\[]{1,40}:$/.test(s)).map(s => s.replace(/^[-*•]\s+/, '').replace(/\s*\[[^\]]*\]$/, '')); }
// Every trip means every kind (her ask 2026-12-27); her own picks are kept under it, so switching it off brings them back.
function packNewKindOn(o, id, typeId) { return o.always || (o.kinds.get(id) ?? id === typeId); }
// The one value all the names would get, or null when they differ.
function packNewGuess(names, guess) { const all = new Set((names.length ? names : ['']).map(guess)); return all.size === 1 ? [...all][0] : null; }
// Every trip and the kinds under it, shown as they now stand (without a redraw, so the switches slide).
function syncKindSwitches(root, always, on) {
  root.querySelectorAll('[data-new-always],[data-field=always]').forEach(x => { x.checked = always; });
  root.querySelectorAll('[data-new-kind],[data-kind]').forEach(x => { x.checked = on(x.dataset.newKind || x.dataset.kind); });
}
// tripSwitch: adding from a trip, Add to master list sits on top, on each time; off keeps the item on this trip only, so what
// only matters for later trips (kinds, weather) goes away.
function wirePackNewOptions(host, o, ctx, tripSwitch = false) {
  host.innerHTML = `${tripSwitch ? `<label class="switch-option pack-to-master"><input type="checkbox" class="preference-switch" role="switch" data-new-master${o.toMaster ? ' checked' : ''}><span>Add to master list</span></label>` : ''}${MORE_OPTIONS_HEAD}<div class="more-options-body"></div></details>`;
  const more = host.querySelector('[data-more]'), inner = host.querySelector('.more-options-body');
  const values = () => { const { names, typeId } = ctx(); return { typeId, daily: o.daily ?? packNewGuess(names, guessDaily), season: o.season ?? { weather: packNewGuess(names, n => weatherFromName(n) || ''), months: [] } }; };
  const summary = () => {
    const v = values(), who = peopleList(appData).filter(p => o.who.has(p.id)).map(p => p.name);
    host.querySelector('[data-more-set]').textContent = [...(!o.toMaster ? [] : o.always ? ['Every trip'] : appData.tripTypes.filter(t => packNewKindOn(o, t.id, v.typeId)).map(t => t.name)), v.daily ? `${o.qty || 1} per day` : o.qty > 1 && `${o.qty} per trip`, who.join(', '), o.toMaster && seasonText(v.season)].filter(Boolean).join(' · ');
  };
  const draw = () => {
    const v = values(), sw = (attr, on, text) => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" ${attr}${on ? ' checked' : ''}><span>${escapeHtml(text)}</span></label>`;
    inner.innerHTML = `${!o.toMaster ? '' : `<div class="field"><span class="field-label">Trip types</span><div class="keep-list pack-kind-cols">${sw('data-new-always', o.always, 'Every trip')}${appData.tripTypes.map(t => sw(`data-new-kind="${t.id}"`, packNewKindOn(o, t.id, v.typeId), t.name)).join('')}</div></div>`}
      <div class="field"><span class="field-label">Who is it for?</span><p class="field-hint" data-who-tip>If everyone shares it, like the tent, leave everyone off.</p>${peopleList(appData).length ? whoSwitchesHtml(o.who, ctx().date) : '<div class="keep-list"><p class="cal-none">Add your family in Settings > People to pack for each person.</p></div>'}</div>
      <div class="field" data-many-field><span class="field-label">${escapeHtml(howManyTitle(o.who))}</span>${howManyHtml(v.daily, o.qty)}<p class="field-hint" data-many-hint>${escapeHtml(manyHint(v.daily, o.qty, ctx().trip))}</p></div>
      ${!o.toMaster ? '' : seasonHtml(v.season, '<span class="field-label">Weather</span>', 'Guessed from each name.')}`;
    dismissibleTip(host.closest('.form-dialog-panel'), inner.querySelector('[data-who-tip]'), 'pack-who'); summary();
  };
  host.querySelector('[data-new-master]')?.addEventListener('change', e => { o.toMaster = e.target.checked; draw(); });
  if (o.open) Object.assign(more, { open: true, stay: true });
  more.addEventListener('toggle', () => { o.open = more.open; });
  inner.addEventListener('click', e => {
    const sn = seasonTap(e, values().season, { unset: 'Guessed from each name.' }); if (!sn) return;
    o.season = sn; summary();
  });
  const many = e => { const r = howManyEvent(e, true); if (!r) return; Object.assign(o, { daily: r.daily, qty: r.qty }); inner.querySelector('[data-many-hint]').textContent = manyHint(o.daily, o.qty, ctx().trip); summary(); };
  inner.addEventListener('input', many);
  inner.addEventListener('change', e => {
    many(e);
    const t = e.target, k = t.closest('[data-new-kind]'), w = t.closest('[data-who-person]');
    if (k) { if (o.always) { o.always = false; appData.tripTypes.forEach(x => o.kinds.set(x.id, true)); } o.kinds.set(k.dataset.newKind, k.checked); }
    else if (w) { w.checked ? o.who.add(w.dataset.whoPerson) : o.who.delete(w.dataset.whoPerson); syncHowManyTitle(inner, o.who); }
    else if (t.matches('[data-new-always]')) o.always = t.checked;
    syncKindSwitches(inner, o.always, id => packNewKindOn(o, id, values().typeId));
    summary();
  });
  draw(); wireMoreOptions(host.closest('.form-dialog-body'));
  return draw;
}
// On a draft, right after addPackItems: gives the items just made what she picked. Items already on the master list stay as they are.
function applyPackNewOptions(d, ids, o, typeId = null, skipKind = null) {   // skipKind: a kind the caller adds itself
  const made = packMadeIn.get(d); if (!made) return;
  for (const id of ids.filter(x => made.has(x))) {
    const it = d.packItems.find(i => i.id === id);
    if (o.daily != null) { it.daily = o.daily; if (o.qty > 1) it[o.daily ? 'perDay' : 'qty'] = o.qty; }
    if (o.season) setItemSeason(it, o.season);
    if (o.who.size) it.who = peopleList(d).map(p => p.id).filter(p => o.who.has(p));
    if (o.always) it.always = true;
    d.tripTypes.forEach(t => { if (t.id !== skipKind && packNewKindOn(o, t.id, typeId) && !t.itemIds.includes(id)) touch(Object.assign(t, { itemIds: [...t.itemIds, id] })); });
    made.delete(id);
  }
}
/* trip: { eventId, start, entryId (an item on the trip) or onTrip(over) (the Add window), over } opens the item as this
   trip sees it; saving changes this trip only, unless 'Also save to the master list' is on (her ask 2026-12-20 13:51). */
/* fromTrip { eventId, start } (her yes 2026-12-21 12:17 PM): a master item opened from a trip's Packing tab while it is
   off there says 'Not on <trip>' and has an 'On this trip' switch. */
function openPackItemDialog(item, sectionId, after = null, trip = null, addKind = null, fromTrip = null) {
  const sections = packSections(appData), people = peopleList(appData), master = item;
  if (trip && item) item = { ...item, ...(trip.over || {}) };
  // S105 (her ask 2026-12-27 12:18 PM): from a trip, Update master list is on each time; off keeps the change on this trip.
  const canMaster = !!trip?.entryId && !!master && !master.tripOnly;
  const draft = { sectionId: item ? item.sectionId : sectionId, season: { weather: item?.weather || '', months: itemMonths(item) }, daily: itemDaily(item), qty: item ? (itemDaily(item) ? itemPerDay(item) : itemQty(item)) : null, who: new Set(item ? itemWho(appData, item) : []), toMaster: canMaster,
    kinds: new Set(appData.tripTypes.filter(t => item && t.itemIds.includes(item.id)).map(t => t.id)), always: !!item?.always };
  let body, redrawNew = null; const opts = packNewOptions();
  /* Her ask 2026-12-21 8:48 AM: in a trip's item window, How many? and How many for this trip are one 'How many': a
     number filled with the app's guess, Per trip or Per day (picked from the guess). Per day N = N for
     each day of the trip; saved as entry.count, unless it is what the item gets anyway (list.daily for a daily item). */
  const tev = trip?.entryId && appData.events.find(e => e.id === trip.eventId), tlist = tev && packList(tev, trip.start), ten = tlist?.items.find(x => x.id === trip.entryId);
  const perBase = tlist ? Math.max(1, tripDays(tev)) : 1;
  if (ten) {
    const need = packNeed(appData, tev, ten, tlist);
    // A daily item whose number fits the days shows as N per day; anything else as a number per trip.
    if (draft.daily && need % perBase === 0) draft.count = need / perBase; else { draft.count = need; draft.daily = false; }
    draft.was = `${draft.daily}|${draft.count}`;
  }
  /* Update master list on: what she changed here goes to the master item, and this trip shows all she sees (one Undo step). What
     this trip already had of its own and she left alone stays on this trip, so an old change never slips onto every trip. */
  const saveToMaster = (name, fields, setCount) => {
    const n = Number(String(draft.countRaw ?? draft.count).trim()), manyChanged = `${draft.daily}|${n}` !== draft.was, mine = {};
    const same = (k, a, b) => k === 'who' ? JSON.stringify(itemWhoRaw(appData, a)) === JSON.stringify(itemWhoRaw(appData, b)) : k === 'daily' ? itemDaily(a) === itemDaily(b) : k === 'months' ? itemMonths(a).join() === itemMonths(b).join() : (a[k] ?? null) === (b[k] ?? null);
    if (!manyChanged) fields.daily = itemDaily(item);
    else Object.assign(fields, { daily: draft.daily, qty: !draft.daily && n > 1 ? n : null, perDay: draft.daily && n > 1 ? n : null });
    for (const k of ['name', 'sectionId', 'weather', 'months', 'who']) if (!same(k, item, { ...item, ...fields })) mine[k] = fields[k];
    if (manyChanged) for (const k of ['daily', 'qty', 'perDay']) mine[k] = fields[k];
    if (!Object.keys(mine).length) return true;
    const clash = 'name' in mine && findPackItemByName(appData, name); if (clash && clash.id !== master.id) throw Error(`${clash.name} is already on your master list.`);
    // Per trip N and Per day over 1 now come from the item itself; 1 Per day follows the trip's Daily items number unless that differs.
    const total = !manyChanged ? packNeed(appData, tev, ten, tlist) : draft.daily ? n * perBase : n, count = !manyChanged ? ten.count ?? null : !draft.daily || n > 1 || total === (tlist?.daily ?? perBase) ? null : total;
    const ok = commitChange('Edit packing item', d => {
      ensurePackSetup(d);
      const it = d.packItems.find(i => i.id === master.id), ev = d.events.find(e => e.id === trip.eventId), en = packList(ev, trip.start)?.items.find(x => x.id === trip.entryId); if (!it || !en) return;
      Object.assign(it, mine); if (manyChanged) delete it.amount; touch(it);
      const over = packOverOf(it, fields); if (over) en.over = over; else delete en.over;
      en.name = name; setCount(en, count, total);
      packAfter(d, ev, trip.start, packList(ev, trip.start)); touch(ev);
    });
    after?.(); return ok;
  };
  const read = () => { const n = body.querySelector('[data-field=item-name]'); if (n) draft.name = n.value; const m = body.querySelector('[data-field=names]'); if (m) draft.names = m.value; const c = ten && body.querySelector('[data-field=many]'); if (c) draft.countRaw = c.value; };
  const draw = () => {
    const name = draft.name ?? item?.name ?? '';
    const ftEv = fromTrip && item && appData.events.find(e => e.id === fromTrip.eventId);
    const onTripNow = ftEv && !!packList(ftEv, fromTrip.start)?.items.some(x => x.itemId === item.id);
    let html = ftEv && !onTripNow ? `<div class="field pack-from-trip"><p class="field-hint">${escapeHtml(`Not on ${ftEv.name}`)}</p><label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="on-this-trip"${draft.onTrip ? ' checked' : ''}><span>On this trip</span></label></div>` : '';
    html += item ? `<div class="field">${sectionHead('Item')}<input type="text" class="field-input" data-field="item-name" aria-label="Item" placeholder="Like Socks" value="${escapeHtml(name)}"></div>`
      : `<textarea class="field-input pack-names" data-field="names" rows="4" aria-label="Items, one per line" placeholder="One item per line, like&#10;Socks&#10;Rain jacket">${escapeHtml(draft.names || '')}</textarea>`;
    html += `<div class="field">${sectionHead('Section')}${pickerButton('section', draft.sectionId || '', packSectionName(appData, draft.sectionId), 'Section')}</div>`;
    if (canMaster) html += `<label class="switch-option pack-to-master"><input type="checkbox" class="preference-switch" role="switch" data-field="to-master"${draft.toMaster ? ' checked' : ''}><span>Update master list</span></label>`;
    else if (trip && master?.tripOnly) html += '<p class="field-hint">This item is only on this trip.</p>';
    if (item) {
      // Her ask 2026-12-19 22:22: a checklist of names, none ticked to start; a shared item has nobody ticked.
      html += `<div class="field">${sectionHead('Who is it for?')}<p class="field-hint" data-who-tip>If everyone shares it, like the tent, leave everyone off.</p>
        ${people.length ? whoSwitchesHtml(draft.who, trip?.start) : '<div class="keep-list"><p class="cal-none">Add your family in Settings > People to pack for each person.</p></div>'}</div>`;
      if (ten) {
        const raw = draft.countRaw ?? String(draft.count), n = Number(raw);
        const total = Number.isInteger(n) && n > 0 ? (draft.daily ? n * perBase : n) : null;
        html += `<div class="field" data-many-field>${sectionHead(howManyTitle(draft.who))}${howManyHtml(draft.daily, raw)}
          <p class="field-hint" data-count-hint>${total ? escapeHtml(`${total} on this trip${draft.daily ? ` (${perBase} ${perBase === 1 ? 'day' : 'days'})` : ''}.`) : ''}</p></div>`;
      } else
      html += `<div class="field" data-many-field>${sectionHead(howManyTitle(draft.who))}${howManyHtml(draft.daily, draft.qty)}<p class="field-hint" data-count-hint>${escapeHtml(manyHint(draft.daily, draft.qty, trip))}</p></div>`;
      if (trip) { /* How many for this trip is in How many above */ }
      // Every trip first (her yes 2026-12-21 3:07 PM): on every trip, whatever its kind (still left off in the other weather).
      else html += `<div class="field">${sectionHead('Trip types')}<div class="keep-list pack-kind-cols"><label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-field="always"${draft.always ? ' checked' : ''}><span>Every trip</span></label>${appData.tripTypes.map(t => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-kind="${t.id}"${draft.always || draft.kinds.has(t.id) ? ' checked' : ''}><span>${escapeHtml(t.name)}</span></label>`).join('')}</div></div>`;
      if (!item.tripOnly) html += seasonHtml(draft.season, sectionHead('Weather'));   // last (her marked picture 2026-12-27 1:19 PM)
    }
    body.innerHTML = html + (item ? '' : '<div data-new-more></div>');
    if (item) dismissibleTip(body.closest('.form-dialog-panel'), body.querySelector('[data-who-tip]'), 'pack-who');
    else redrawNew = wirePackNewOptions(body.querySelector('[data-new-more]'), opts, () => ({ names: packPlainNames(body.querySelector('[data-field=names]').value), typeId: addKind }));
  };
  // How many changed: the box moves by itself (howManyEvent), so only the line under it is written again.
  const many = e => {
    const r = item && howManyEvent(e, !ten); if (!r) return false;
    if (e.target.matches('[data-per]')) draft.perTouched = true;
    Object.assign(draft, { daily: r.daily, countRaw: r.raw }, ten ? {} : { qty: r.qty });
    const h = body.querySelector('[data-count-hint]'), n = Number(r.raw);
    h.textContent = !ten ? manyHint(r.daily, r.qty, trip) : Number.isInteger(n) && n > 0 ? `${r.daily ? n * perBase : n} on this trip${r.daily ? ` (${perBase} ${perBase === 1 ? 'day' : 'days'})` : ''}.` : '';
    return true;
  };
  const dialog = openFormDialog({
    title: item ? 'Edit item' : 'Add items', deleteLabel: 'Delete item',
    build: b => {
      body = b; b.classList.add('cal-dialog');
      b.addEventListener('click', e => {
        const sn = item && seasonTap(e, draft.season); if (sn) { draft.season = sn; return; }
        const sec = e.target.closest('[data-field=section]');
        if (sec) { read(); openChoiceDialog({ title: 'Section', choices: [...sections.map(s => ({ value: s.id, label: s.name })), { value: '', label: 'Other' }], value: draft.sectionId || '', onPick: v => { draft.sectionId = v || null; draw(); } }); }
      });
      b.addEventListener('change', e => {
        if (many(e)) return;
        const k = e.target.closest('[data-kind]');
        if (k) { if (draft.always) { draft.always = false; appData.tripTypes.forEach(x => draft.kinds.add(x.id)); } k.checked ? draft.kinds.add(k.dataset.kind) : draft.kinds.delete(k.dataset.kind); }
        if (e.target.matches('[data-field=always]')) draft.always = e.target.checked;
        if (k || e.target.matches('[data-field=always]')) syncKindSwitches(b, draft.always, id => draft.always || draft.kinds.has(id));
        if (e.target.matches('[data-field=to-master]')) draft.toMaster = e.target.checked;
        if (e.target.matches('[data-field=on-this-trip]')) { read(); draft.onTrip = e.target.checked; draw(); }
        const w = e.target.closest('[data-who-person]');
        if (w) { w.checked ? draft.who.add(w.dataset.whoPerson) : draft.who.delete(w.dataset.whoPerson); draft.whoTouched = true; syncHowManyTitle(b, draft.who); }
      });
      b.addEventListener('input', e => { if (e.target.matches('[data-field=names]')) redrawNew?.(); many(e); });
      draw();
    },
    onSave: () => {
      read();
      let tripCount; const tripBase = itemQty({ ...item, daily: false });   // what one trip takes when it isn't per day
      const own = itemPerDay({ ...item, daily: true }) > 1 ? itemPerDay({ ...item, daily: true }) * perBase : null;
      const usual = draft.perTouched ? (draft.daily ? own ?? tlist?.daily ?? perBase : tripBase) : itemDaily(item) ? own ?? tlist?.daily ?? 1 : tripBase;   // what it gets without a number of its own
      if (ten) {
        const n = Number(String(draft.countRaw ?? draft.count).trim());
        const total = draft.daily ? n * perBase : n;
        if (!Number.isInteger(n) || n < 1 || total > PACK_MAX) throw Error(`How many goes from 1 to ${draft.daily ? Math.floor(PACK_MAX / perBase) : PACK_MAX}${draft.daily ? ' a day' : ''}.`);
        tripCount = total === usual ? null : total;
      }
      const setCount = (en, count = tripCount, all = usual) => { if (!ten || !en) return; en.count = count; const max = count ?? all; en.got = Math.min(en.got || 0, max); for (const k of Object.keys(en.gotBy || {})) en.gotBy[k] = Math.min(en.gotBy[k], max); };
      if (!item) {
        const names = (draft.names || '').split('\n').map(s => s.trim()).filter(Boolean);
        if (!names.length) throw Error('Type at least one item.');
        let added = 0, updated = 0, notesAdded = 0, joined = 0, kindName = ''; prepAdded = 0;
        // A pasted list can carry its own sections: a line '## Clothes' (or 'Clothes:') puts the lines under it in
        // that section, made if it isn't there yet (her Google Tasks import, 2026-12-19).
        const ok = commitChange('Add to master packing list', d => {
          ensurePackSetup(d); const before = d.packItems.length, fresh = new Set();
          let sec = draft.sectionId, batch = [], prep = false, notes = false, kindIds = new Set(), noteAdd = [];
          // A line can end in who it's for (v72, her ask 2026-12-19 22:24): '[everyone]', '[shared]' or '[Name, Name]'.
          // It also updates an item already on the list, so pasting the same list again sets who for her imported items.
          const flush = () => {
            if (!batch.length) return;
            if (prep) addTripPrep(d, batch.map(b => b.name));
            else if (notes) noteAdd.push(...batch.map(b => b.line));
            else {
              const had = new Set(d.packItems.map(i => i.id));
              const got = addPackItems(d, batch.map(b => b.name), sec), kindOn = packNewKindOn(opts, addKind, addKind);
              got.forEach(id => { if (kindOn) kindIds.add(id); if (!had.has(id)) fresh.add(id); });
              applyPackNewOptions(d, got, opts, null, addKind);   // More options; the kind the list shows is added below, with its trips
              for (const b of batch) {
                const it = b.who && findPackItemByName(d, b.name), who = it && packTagWho(d, b.who);
                if (who && JSON.stringify(who) !== JSON.stringify(it.who)) { touch(Object.assign(it, { who })); if (!fresh.has(it.id)) updated++; }
              }
            }
            batch = [];
          };
          for (const line of names) {
            const head = line.match(/^#+\s*(.+)$/) || line.match(/^([^:\[]{1,40}):$/);
            if (!head) { const m = line.replace(/^[-*•]\s+/, '').match(/^(.*?)\s*(?:\[([^\]]*)\])?\s*$/); if (m[1]) batch.push({ name: m[1], who: m[2] ?? null, line: line.replace(/^[-*•]\s+/, '') }); continue; }
            flush();
            const name = head[1].trim(), found = d.packSections.find(x => packNameKey(x.name) === packNameKey(name));
            // '## Before each trip' lines go on the trip prep list instead (her yes 2026-12-19 22:12).
            prep = /^before (each|every) trip$|^before you leave$/i.test(name);
            // '## Notes' lines become notes for the kind the master list shows (her camping sheet, 2026-12-21).
            notes = /^notes?( for next time)?$/i.test(name);
            if (prep || notes) continue;
            if (packNameKey(name) === 'other') sec = null;
            else if (found) sec = found.id;
            else { const made = touch({ id: newId(), name }); d.packSections.push(made); sec = made.id; }
          }
          flush(); added = d.packItems.length - before;
          // Added while the master list shows one trip kind: the items join that kind, also ones already on the master
          // list (a pasted camping list names many), and the coming trips of that kind get them too, so a trip that is
          // still setting the kind's items doesn't drop them again (her camping sheet, 2026-12-21).
          const k = addKind && d.tripTypes.find(t => t.id === addKind);
          if (noteAdd.length && !k) throw Error('Pick a trip type under Show first, so the notes have a type to go with.');
          if (k && (kindIds.size || noteAdd.length)) {
            const gained = [...kindIds].filter(id => !k.itemIds.includes(id));
            Object.assign(k, { itemIds: [...k.itemIds, ...gained] }); joined = gained.filter(id => !fresh.has(id)).length; kindName = k.name;
            if (noteAdd.length) { const have = new Set((k.notes || []).map(n => packNameKey(n.text))); k.notes = [...(k.notes || []).map(n => ({ ...n })), ...noteAdd.filter(t => !have.has(packNameKey(t))).map(text => ({ id: newId(), text, date: null, used: null }))]; notesAdded = k.notes.length - have.size; }
            touch(k);
            const today = todayString();
            if (gained.length) for (const e of d.events || []) {
              if (e.kind !== 'trip' || !e.packing) continue;
              const keys = Object.keys(e.packing).filter(s => e.packing[s]?.typeId === k.id && addDays(s, Math.max(1, tripDays(e)) - 1) >= today);
              if (!keys.length) continue;
              e.packing = { ...e.packing };
              for (const s of keys) { const l = { ...e.packing[s], items: [...e.packing[s].items] }; addToTripList(d, l, gained.filter(id => weatherFits(d.packItems.find(i => i.id === id), tripSeason(e, s, l.weather || weatherGuess(s))))); e.packing[s] = l; packAfter(d, e, s, l); }
              touch(e);
            }
          }
        });
        if (ok && prepAdded) { const n = prepAdded; prepAdded = 0; after?.(); afterDialogClosed(() => showUndoToast(`${added === 1 ? '1 item' : `${added} items`} and ${n === 1 ? '1 prep task' : `${n} prep tasks`} added`)); return true; }
        if (!ok) return false;
        const msg = [added || !(updated || joined || notesAdded) ? (added === 1 ? '1 item added' : `${added} items added`) : '', updated ? `${updated === 1 ? '1 item' : `${updated} items`} updated` : '', joined ? `${joined === 1 ? '1 item' : `${joined} items`} already on your list added to ${kindName}` : '', notesAdded ? `${notesAdded === 1 ? '1 note' : `${notesAdded} notes`} added` : ''].filter(Boolean).join(', ');
        after?.(); afterDialogClosed(() => showUndoToast(msg)); return true;
      }
      const name = (draft.name ?? item.name).trim();
      if (!name) throw Error('Give the item a name.');
      const fields = { name, sectionId: draft.sectionId || null, weather: draft.season.weather || null, months: draft.season.months.length ? [...draft.season.months] : null, daily: ten && !draft.perTouched ? itemDaily(item) : draft.daily, qty: ten ? item.qty ?? null : !draft.daily && draft.qty > 1 ? draft.qty : null, perDay: ten ? item.perDay ?? null : draft.daily && draft.qty > 1 ? draft.qty : null, who: draft.whoTouched ? people.map(p => p.id).filter(id => draft.who.has(id)) : (item.who ?? itemWhoRaw(appData, item)) };
      // Names untouched: the item keeps its age-group rule, so baby things still drop off as children grow (my note to her 21:19).
      if (trip && master.tripOnly) {
        const ok = packChange('Edit for this trip', trip.eventId, trip.start, (d, ev, list) => {
          const en = list.items.find(x => x.id === trip.entryId); if (!en) return;
          en.name = name; en.own = { sectionId: fields.sectionId, daily: fields.daily, who: fields.who, ...(fields.qty > 1 ? { qty: fields.qty } : {}), ...(fields.perDay > 1 ? { perDay: fields.perDay } : {}) }; setCount(en);
        });
        after?.(); return ok;
      }
      if (trip && draft.toMaster) return saveToMaster(name, fields, setCount);
      if (trip) {
        // This trip only: keep just what differs from the master item.
        const over = packOverOf(master, fields);
        if (trip.onTrip) { trip.onTrip(over); return true; }
        const ok = packChange('Edit for this trip', trip.eventId, trip.start, (d, ev, list) => {
          const en = list.items.find(x => x.id === trip.entryId); if (!en) return;
          if (over) en.over = over; else delete en.over;
          en.name = over?.name || master.name; setCount(en);
        });
        after?.(); return ok;
      }
      const clash = findPackItemByName(appData, name); if (clash && clash.id !== item.id) throw Error(`${clash.name} is already on your master list.`);
      const ok = commitChange('Edit packing item', d => {
        ensurePackSetup(d);
        const it = d.packItems.find(i => i.id === item.id); if (!it) return;
        Object.assign(it, fields); delete it.amount; if (draft.always) it.always = true; else delete it.always; touch(it);
        for (const t of d.tripTypes) {
          const has = t.itemIds.includes(it.id);
          if ((draft.always || draft.kinds.has(t.id)) && !has) touch(Object.assign(t, { itemIds: [...t.itemIds, it.id] }));
          else if (!draft.always && !draft.kinds.has(t.id) && has) touch(Object.assign(t, { itemIds: t.itemIds.filter(id => id !== it.id) }));
        }
        // On this trip (from a trip's Packing tab): put it on that trip in the same Undo step.
        if (fromTrip && draft.onTrip) { const { event: ev, list } = packListDraft(d, fromTrip.eventId, fromTrip.start); if (ev) { const before = tripItemIds(list); addToTripList(d, list, [it.id]); noteTypeAsk(list, before); packAfter(d, ev, fromTrip.start, list); touch(ev); } }
      });
      after?.(); return ok;
    },
    onDelete: item && !trip ? () => {
      // Past and current trip lists keep the name; the item leaves the master list and every kind of trip.
      if (!commitChange('Delete packing item', d => { d.packItems = d.packItems.filter(i => i.id !== item.id); dropFromLivePackLists(d, new Set([item.id])); d.tripTypes.forEach(t => { if (t.itemIds.includes(item.id)) touch(Object.assign(t, { itemIds: t.itemIds.filter(id => id !== item.id) })); }); })) return false;
      after?.(); afterDialogClosed(() => showUndoToast(`${item.name} deleted`)); return true;
    } : null
  });
  return dialog;
}

// Who's going on this trip (everyone to start); people not going have no bag on the list.
function openWhoGoingDialog(eventId, start, after = null) {
  const event = appData.events.find(e => e.id === eventId), going = new Set(packGoing(appData, packList(event, start)));
  const dialog = openFormDialog({
    title: 'Who’s going?',
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<div class="keep-list">${peopleList(appData).map(p => `<label class="switch-option"><input type="checkbox" class="preference-switch" role="switch" data-going="${p.id}"${going.has(p.id) ? ' checked' : ''}><span>${escapeHtml(p.name)}</span></label>`).join('')}</div>`;
      body.addEventListener('change', e => { const k = e.target.closest('[data-going]'); if (k) k.checked ? going.add(k.dataset.going) : going.delete(k.dataset.going); });
    },
    onSave: () => {
      const all = peopleList(appData).map(p => p.id);
      const ok = packChange('Who’s going', eventId, start, (d, ev, list) => { list.people = all.every(id => going.has(id)) ? null : all.filter(id => going.has(id)); });
      after?.(); return ok;
    }
  });
  return dialog;
}

// "This trip is 5 days. How many of each daily item?" starts at 1 Per day.
function openPackDailyDialog(eventId, start, after = null) {
  const event = appData.events.find(e => e.id === eventId); if (!event) return null;
  const save = pick => { const ok = packChange('Daily items', eventId, start, (d, ev, l) => setTripDaily(ev, l, pick)); after?.(); return ok; };
  return openDailyAsk(tripDays(event), packDailyNames(appData, event, start), tripDailyPick(packList(event, start), tripDays(event)), save);
}
// How many of each daily item a trip takes, as { perDay, qty }. A number she set before keeps its meaning: a whole number for
// each day of the trip it was set for is Per day, any other Per trip.
function tripDailyPick(list, days) {
  const was = list?.daily, wasDays = list?.dailyDays || days;
  return !was ? { perDay: true, qty: 1 } : was % wasDays === 0 ? { perDay: true, qty: was / wasDays } : { perDay: false, qty: was };
}
function dailyTotal(pick, days) { return Math.min(PACK_MAX, pick.perDay ? pick.qty * days : pick.qty); }
function setTripDaily(event, list, pick) { list.daily = dailyTotal(pick, tripDays(event)); list.dailyDays = tripDays(event); }
// The question itself: asked once for a trip's length, and opened from the trip's window (js/trips.js, S112).
function openDailyAsk(days, names, pick, save) {
  const mult = Math.min(PACK_MAX, days);
  let { perDay } = pick, raw = String(pick.qty);
  const shown = names.slice(0, 4).join(', ') + (names.length > 4 ? `, and ${names.length - 4} more` : '');
  const hint = () => { const n = Number(raw.trim()); return Number.isInteger(n) && n > 0 ? `${perDay ? n * mult : n} of each on this trip${perDay ? ` (${days === 1 ? '1 day' : `${days} days`})` : ''}.` : ''; };
  const dialog = openFormDialog({
    title: 'Daily items', saveLabel: 'Use this number',
    build: body => {
      body.classList.add('cal-dialog');
      body.innerHTML = `<p class="cover-text">This trip is ${days === 1 ? '1 day' : `${days} days`}. How many of each daily item?</p>
        <p class="field-hint">${escapeHtml(shown)}</p>${howManyHtml(perDay, raw, 'How many of each daily item')}
        <p class="field-hint" data-daily-hint>${hint()}</p>`;
      const many = e => { const r = howManyEvent(e); if (r) { perDay = r.daily; raw = r.raw; body.querySelector('[data-daily-hint]').textContent = hint(); } };
      body.addEventListener('input', many); body.addEventListener('change', many);
    },
    onSave: () => {
      const n = Number(raw.trim()), total = perDay ? n * mult : n;
      if (!Number.isInteger(n) || n < 1 || total > PACK_MAX) throw Error(`Pick a number from 1 to ${perDay ? Math.floor(PACK_MAX / mult) : PACK_MAX}${perDay ? ' a day' : ''}.`);
      return save({ perDay, qty: n });
    }
  });
  return dialog;
}


// 'Edit sections' (her ask 2026-12-21 7:12 PM, like Edit groups / Meal Groups' pencil): every section as a line with
// its count, a tap opens Edit section (rename, delete), + at the top right adds one. Opened by Edit sections while picking on Master list.
function openPackSectionsList(after = null) {
  let host = null;
  const draw = () => { if (!host) return; const order = new Set(packSections(appData).map(x => x.id));
    host.innerHTML = '<p class="field-hint">Tap on a section to rename or delete it.</p><div class="group-pick-list">' + packSections(appData).map(sec => `<button type="button" class="group-pick-row" data-section-row="${sec.id}">${escapeHtml(`${sec.name} (${appData.packItems.filter(i => i.sectionId === sec.id).length})`)}</button>`).join('') + '</div>'; };
  const redraw = () => { draw(); after?.(); };
  const dialog = openFormDialog({
    title: 'Edit sections', noSave: true, refresh: draw,
    build: body => { host = body; draw();
      const add = document.createElement('button'); add.type = 'button'; add.className = 'iconbtn group-pick-add'; add.title = 'New section'; add.setAttribute('aria-label', 'New section'); add.innerHTML = icon('plus');
      body.closest('.form-dialog-panel').append(add);
      body.closest('.form-dialog-panel').addEventListener('click', e => {
        const row = e.target.closest('[data-section-row]');
        if (row) openPackSectionDialog(packSections(appData).find(x => x.id === row.dataset.sectionRow), redraw);
        else if (e.target.closest('.group-pick-add')) openPackSectionDialog(null, redraw);
      });
    }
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
    title: type ? 'Edit trip type' : 'New trip type', deleteLabel: 'Delete trip type',
    build: body => { body.innerHTML = `<input type="text" class="field-input" data-field="name" aria-label="Trip type" placeholder="Like Camping" value="${escapeHtml(type?.name || '')}">`; },
    onSave: () => {
      const name = dialog.panel.querySelector('[data-field=name]').value.trim();
      if (!name) throw Error('Give it a name, like Camping.');
      if (appData.tripTypes.some(t => t.id !== type?.id && packNameKey(t.name) === packNameKey(name))) throw Error(`${name} is already a trip type.`);
      let id = type?.id;
      const ok = commitChange(type ? 'Rename trip type' : 'Add trip type', d => {
        if (type) { const t = d.tripTypes.find(x => x.id === type.id); if (t) touch(Object.assign(t, { name })); }
        else { const t = touch({ id: newId(), name, itemIds: [], learnedFrom: null, notes: [] }); d.tripTypes.push(t); id = t.id; }
      });
      if (ok) after?.(id);
      return ok;
    },
    // Trips of this kind keep their lists; they just have no kind any more. Its notes go with it.
    onDelete: type ? () => {
      if (!commitChange('Delete trip type', d => {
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
      after?.(); afterDialogClosed(() => showUndoToast('Note deleted')); return true;
    } : null
  });
  return dialog;
}
