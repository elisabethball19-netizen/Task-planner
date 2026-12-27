/* Line icons, copied as-is from Meal Rotation (2026-12-18) so both apps look like one family.
   All use a 24x24 viewBox, no fill, stroke currentColor; the stylesheet sets size and stroke width.
   Source in Meal Rotation for each, so a later restyle there is quick to copy:
   undo, redo, settings, help  - top action bar (#undo, #redo, #settings, #help)
   today                       - bottom nav "Meals": the app icon's goose in outline (S97, her ask 2026-12-27; was a house)
   week                        - "Plan ahead" calendar button
   tasks                       - bottom nav "Meal Groups" (three lines)
   restock                     - bottom nav "Groceries" (cart)
   chevronDown                 - meal card / group toggle chevron
   check, close                - dialog Save / Cancel
   plus                        - "Add another meal"
   edit, trash, pause          - Meal Groups: Edit group / Edit recipe, Delete group, Pause recipe
   move, hide, shuffle         - rotation.js appIconSvg: move, hide, shuffle (This Week: Reschedule, Not this week, Re-plan)
   doneEarlier                 - a filled tick box (her ask 2026-12-18), drawn to match Meal Rotation's checkbox
   show                        - Shopping List's eye (Today: show done tasks)
   chevronRight                - Settings sub-arrow (left-side nested toggle)
   chevronLeft                 - the same arrow turned round (Plan ahead: previous month, like Meal Rotation's 'left')
   resume                      - rotation.js appIconSvg play (Resume recipe)
   skip                        - Meal Rotation serving.js 'skip-meal' (calendar with an X): Not this week
   sort                        - Meal Groups sort button (lines getting shorter, arrow down)
   selectAll, deselectAll      - Meal Rotation grocerySelectionIcon: select all (ticked box) / deselect all (box with a dash)
   link                        - Edit recipe's "Import ingredients from link" (js/copylink.js)
   filter, filterOff           - Meal Groups' filter button (rotation.js appIconSvg filter, filter-off: struck while a filter is on)
   print                       - new: a printer in the same stroke style (This Week: Print), the same drawing in Meal Rotation
   suitcase                    - new: a suitcase in the same stroke style (Pack prep task opens the trip's packing list) */
const ICONS = {
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h9a6 6 0 0 1 0 12h-2"/>',
  redo: '<path d="M15 14 20 9l-5-5"/><path d="M20 9h-9a6 6 0 0 0 0 12h2"/>',
  settings: '<path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18"/><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.2 1.8c-1.1 1-1.8 1.3-1.8 2.7M12 17h.01" stroke-linecap="round"/>',
  today: '<path d="M2.14 10.63C4.32 12.71 7.86 11.87 10.25 11.87C13.06 11.87 13.79 10 13.63 7.09C13.48 3.66 14.1 1.16 16.54 1.16C18.42 1.16 19.3 2.41 19.2 3.76C19.09 5.01 17.84 5.63 17.43 6.67C17.01 8.23 17.95 10.73 18.36 13.02C19.2 17.28 15.76 19.78 11.08 19.78C5.99 19.78 2.35 15.83 2.14 10.63ZM19.09 2.72Q21.17 3.03 21.9 4.07Q20.65 4.91 18.78 4.91" stroke-linejoin="round" stroke-linecap="round"/><path d="M5.68 14.47C7.03 16.24 10.25 16.45 12.12 14.79M9.32 20.09V22.07H10.46M13.16 19.88V22.07H14.31" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="16.39" cy="3.55" r=".7" fill="currentColor" stroke="none"/>',
  week: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 14h3M14 14h3M8 18h3M14 18h3"/>',
  tasks: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  restock: '<circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M2 3h2l2.5 12h12L22 7H5"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  close: '<path d="M5 5l14 14M19 5L5 19"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h16M6 16l10-10 3 3-10 10-4 1z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5M12 2.5V5"/>',   // O7 stopwatch, drawn in the same 24px stroke style
  resume: '<path d="M7 4.5v15l12-7.5z"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  move: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  hide: '<path d="M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 8.5 4 9.5 6a14 14 0 0 1-2.6 3.3M6.6 6.7A14 14 0 0 0 2.5 12c1 2 4.5 6 9.5 6 1.5 0 2.9-.4 4.1-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  shuffle: '<path d="M3 6h3c4 0 6.5 12 11 12h4M3 18h3c4 0 6.5-12 11-12h4M18.5 3.5 21 6l-2.5 2.5M18.5 15.5 21 18l-2.5 2.5"/>',
  show: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  doneEarlier: '<rect x="4" y="4" width="16" height="16" rx="3.5" fill="currentColor" stroke="currentColor"/><path d="M8 12.3l2.8 2.8 5.4-5.8" stroke="#fff" stroke-width="2.2"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  chevronLeft: '<path d="M15 18l-6-6 6-6"/>',
  skip: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M9.5 12.5l5 5M14.5 12.5l-5 5"/>',
  sort: '<path d="M3 6h13M3 12h9M3 18h5M18 8v10m0 0-3-3m3 3 3-3"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>', // Meal Rotation rotation.js appIconSvg.more (Meal Groups ⋯ menu)
  filter: '<path d="M3 4h18l-7 8v7l-4 2v-9z"/>',
  filterOff: '<mask id="filterOffCut"><rect x="-2" y="-2" width="28" height="28" fill="#fff"/><path d="M3 3l18 18" stroke="#000" stroke-width="4.4"/></mask><path d="M3 4h18l-7 8v7l-4 2v-9z" mask="url(#filterOffCut)"/><path d="M3 3l18 18"/>',
  selectAll: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 12 3 3 7-7"/>',
  print: '<path d="M7 9V3.5h10V9"/><path d="M7 17.5H5a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v6.5H7z"/>',
  suitcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4.5h6V7M8 7v13M16 7v13"/>',
  deselectAll: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 12h10"/>',
  // Packing bottom bar (her design 2026-12-21): Organize = Meal Rotation's master list (list-check) icon, Prep = a tick box, Notes = a page.
  listCheck: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/>',
  tickBox: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
  people: '<circle cx="12" cy="7.5" r="3.2"/><path d="M6.5 20v-2.2a5.5 5.5 0 0 1 11 0V20z"/><circle cx="5.2" cy="9" r="2.3"/><path d="M2 18v-1.3a3.6 3.6 0 0 1 3.9-3.6"/><circle cx="18.8" cy="9" r="2.3"/><path d="M22 18v-1.3a3.6 3.6 0 0 0-3.9-3.6"/>',
  reset: '<path d="M3 12a9 9 0 1 0 9-9c-2.5 0-4.8 1-6.4 2.6L3 8"/><path d="M3 3v5h5"/>',   // Meal Rotation recipes.js reset (Pack rows' reset)
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>'
};
function icon(name) { return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`; }
