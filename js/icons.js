/* Line icons, copied as-is from Meal Rotation (2026-12-18) so both apps look like one family.
   All use a 24x24 viewBox, no fill, stroke currentColor; the stylesheet sets size and stroke width.
   Source in Meal Rotation for each, so a later restyle there is quick to copy:
   undo, redo, settings, help  - top action bar (#undo, #redo, #settings, #help)
   info                        - rotation.js appIconSvg tip: Show tips, first in the help (S202)
   today                       - bottom nav: the app icon's goose in outline (S97), traced from scripts/make_icons.py's
                                 BODY, don't redraw it. A color goose head was tried in v214 and taken out
   house                       - the way back to tasks from the packing pages (Meal Rotation's old Meals icon)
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
   suitcase                    - new: a suitcase in the same stroke style (Pack prep task opens the trip's packing list)
   suitcaseOff                 - the same, struck like filterOff while the Pack tab shows (S110)
   split                       - grocery.js GROCERY_SPLIT_ICON (Unmerge): Split it up (S235)
   doNext                      - new: an arrow up to a line, in the same stroke (a step's Do next, S340) */
const ICONS = {
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h9a6 6 0 0 1 0 12h-2"/>',
  redo: '<path d="M15 14 20 9l-5-5"/><path d="M20 9h-9a6 6 0 0 0 0 12h2"/>',
  settings: '<path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18"/><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.2 1.8c-1.1 1-1.8 1.3-1.8 2.7M12 17h.01" stroke-linecap="round"/>',
  today: '<path d="M2.07 12.54C2.25 12.61 2.79 12.85 3.14 12.95 3.5 13.06 3.84 13.12 4.2 13.18 4.56 13.23 4.94 13.26 5.31 13.28 5.68 13.3 6.04 13.3 6.41 13.29 6.77 13.29 7.15 13.27 7.52 13.25 7.89 13.23 8.25 13.2 8.61 13.18 8.98 13.15 9.36 13.14 9.73 13.12 10.09 13.1 10.45 13.12 10.82 13.07 11.18 13.02 11.55 12.94 11.89 12.81 12.23 12.67 12.58 12.49 12.86 12.27 13.15 12.04 13.41 11.74 13.61 11.45 13.82 11.15 13.96 10.82 14.09 10.48 14.21 10.13 14.29 9.75 14.35 9.38 14.4 9.01 14.43 8.64 14.44 8.27 14.45 7.9 14.43 7.53 14.42 7.17 14.42 6.8 14.39 6.44 14.4 6.07 14.4 5.7 14.41 5.33 14.44 4.96 14.47 4.59 14.51 4.22 14.58 3.87 14.66 3.51 14.73 3.14 14.89 2.82 15.04 2.49 15.23 2.13 15.5 1.9 15.77 1.68 16.16 1.53 16.51 1.47 16.86 1.41 17.27 1.44 17.6 1.54 17.94 1.64 18.31 1.82 18.54 2.07 18.77 2.33 18.94 2.72 18.98 3.07 19.01 3.41 18.91 3.82 18.76 4.14 18.6 4.46 18.3 4.72 18.07 5.01 17.84 5.3 17.57 5.57 17.39 5.88 17.21 6.2 17.07 6.55 17 6.9 16.93 7.26 16.94 7.66 16.95 8.03 16.96 8.4 17.01 8.74 17.07 9.1 17.12 9.46 17.2 9.84 17.28 10.2 17.36 10.57 17.45 10.94 17.54 11.29 17.62 11.65 17.71 11.99 17.79 12.35 17.87 12.7 17.96 13.06 18.03 13.42 18.09 13.79 18.17 14.18 18.2 14.55 18.22 14.92 18.22 15.29 18.17 15.65 18.12 16.01 18.03 16.38 17.89 16.72 17.76 17.05 17.57 17.39 17.36 17.68 17.14 17.97 16.9 18.23 16.62 18.47 16.34 18.71 16 18.94 15.68 19.13 15.36 19.32 15.04 19.46 14.7 19.59 14.36 19.72 14.01 19.82 13.65 19.91 13.3 20 12.93 20.07 12.57 20.12 12.2 20.17 11.84 20.2 11.47 20.22 11.1 20.23 10.73 20.23 10.36 20.21 9.99 20.19 9.62 20.15 9.25 20.09 8.88 20.02 8.5 19.93 8.14 19.82 7.78 19.7 7.44 19.57 7.1 19.41 6.77 19.26 6.45 19.08 6.14 18.89 5.84 18.69 5.54 18.48 5.27 18.25 4.99 18.02 4.72 17.77 4.47 17.5 4.23 17.23 3.99 16.95 3.78 16.65 3.56 16.35 3.36 16.03 3.18 15.7 3 15.37 2.83 15.02 2.68 14.67 2.54 14.33 2.42 13.98 2.32 13.63 2.22 13.29 2.12 12.78 2.08 12.61Z" stroke-width="1.5" stroke-linejoin="miter"/><path d="M19.51 2.29Q21.77 2.74 22.68 3.87Q21.32 4.78 19.17 4.78Z" fill="currentColor" stroke-width=".34" stroke-linejoin="round"/><path d="M6.25 15.54C7.61 17.58 10.56 17.81 12.48 15.99" stroke-width="1.1" stroke-linecap="round"/><path d="M9.2 20.64L9.2 22.9L10.67 22.9M12.93 20.64L12.93 22.9L14.41 22.9" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.01" cy="3.53" r=".62" fill="currentColor" stroke="none"/>',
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
  doNext: '<path d="M5 5h14M12 20V9m-5 5 5-5 5 5"/>',
  move: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  hide: '<path d="M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 8.5 4 9.5 6a14 14 0 0 1-2.6 3.3M6.6 6.7A14 14 0 0 0 2.5 12c1 2 4.5 6 9.5 6 1.5 0 2.9-.4 4.1-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  shuffle: '<path d="M3 6h3c4 0 6.5 12 11 12h4M3 18h3c4 0 6.5-12 11-12h4M18.5 3.5 21 6l-2.5 2.5M18.5 15.5 21 18l-2.5 2.5"/>',
  show: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  doneEarlier: '<rect x="4" y="4" width="16" height="16" rx="3.5" fill="currentColor" stroke="currentColor"/><path d="M8 12.3l2.8 2.8 5.4-5.8" stroke="#fff" stroke-width="2.2"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  chevronLeft: '<path d="M15 18l-6-6 6-6"/>',
  skip: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M9.5 12.5l5 5M14.5 12.5l-5 5"/>',
  restoreTask: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M8.5 15l2.5 2.5 4.5-5"/>',   // Meal Rotation rotation.js appIconSvg restore-meal (S237)
  dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.7 8.7h.01M15.3 8.7h.01M12 12h.01M8.7 15.3h.01M15.3 15.3h.01" stroke-width="2.6"/>',   // Meal Rotation appIconSvg.dice (Suggest meal, S236)
  sort: '<path d="M3 6h13M3 12h9M3 18h5M18 8v10m0 0-3-3m3 3 3-3"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>', // Meal Rotation rotation.js appIconSvg.more (Meal Groups ⋯ menu)
  filter: '<path d="M3 4h18l-7 8v7l-4 2v-9z"/>',
  filterOff: '<mask id="filterOffCut"><rect x="-2" y="-2" width="28" height="28" fill="#fff"/><path d="M3 3l18 18" stroke="#000" stroke-width="4.4"/></mask><path d="M3 4h18l-7 8v7l-4 2v-9z" mask="url(#filterOffCut)"/><path d="M3 3l18 18"/>',
  selectAll: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 12 3 3 7-7"/>',
  print: '<path d="M7 9V3.5h10V9"/><path d="M7 17.5H5a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v6.5H7z"/>',
  suitcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4.5h6V7M8 7v13M16 7v13"/>',
  suitcaseOff: '<mask id="suitcaseOffCut"><rect x="-2" y="-2" width="28" height="28" fill="#fff"/><path d="M3 3l18 18" stroke="#000" stroke-width="4.4"/></mask><g mask="url(#suitcaseOffCut)"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4.5h6V7M8 7v13M16 7v13"/></g><path d="M3 3l18 18"/>',
  // Picking several (S118, her marked picture 2026-12-27 2:09 PM), the same drawings as Meal Rotation's: start, on, a section's none / some / all, and clear.
  pick: '<circle cx="12" cy="12" r="9"/><path d="M7.8 12.4l2.9 2.9 5.6-6.1"/>',
  pickOn: '<circle cx="12" cy="12" r="9" fill="#3f7a5c" stroke="#3f7a5c"/><path d="M7.8 12.4l2.9 2.9 5.6-6.1" stroke="#fff"/>',
  pickSome: '<circle cx="12" cy="12" r="9" fill="#3f7a5c" stroke="#3f7a5c"/><path d="M8 12h8" stroke="#fff"/>',
  pickNone: '<circle cx="12" cy="12" r="9"/>',
  pickClear: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  deselectAll: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 12h10"/>',
  listCheck: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/>',
  people: '<circle cx="12" cy="7.5" r="3.2"/><path d="M6.5 20v-2.2a5.5 5.5 0 0 1 11 0V20z"/><circle cx="5.2" cy="9" r="2.3"/><path d="M2 18v-1.3a3.6 3.6 0 0 1 3.9-3.6"/><circle cx="18.8" cy="9" r="2.3"/><path d="M22 18v-1.3a3.6 3.6 0 0 0-3.9-3.6"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21v-1a7.5 7.5 0 0 1 15 0v1"/>',   // Who does it (S329)
  reset: '<path d="M3 12a9 9 0 1 0 9-9c-2.5 0-4.8 1-6.4 2.6L3 8"/><path d="M3 3v5h5"/>',   // Meal Rotation recipes.js reset (Pack rows' reset)
  pin: '<g transform="translate(12 12) scale(.8) translate(-12 -12) rotate(-45 12 12)"><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/><path d="M12 17v5"/></g>',   // Meal Rotation ui.js pinSvgMarkup: outline to pin, filled while pinned (S233)
  pinOn: '<g transform="translate(12 12) scale(.8) translate(-12 -12) rotate(-45 12 12)"><path fill="currentColor" d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/><path d="M12 17v5"/></g>',
  split: '<path d="M16 3h5v5"/><path d="M8 3H3v5"/><path d="M12 22v-8.3a4 4 0 0 0-1.17-2.87L3 3"/><path d="m15 9 6-6"/>',
  notes: '<rect x="5.5" y="3" width="14.5" height="18" rx="2"/><path d="M3.5 8h4M3.5 12h4M3.5 16h4M11 8.500h5.5M11 12.500h5.5"/>',   // Meal Rotation's kitchenNoteIcon (ui.js)
  photo: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6"/>',   // Meal Rotation's import-list (rotation.js)
  copy: '<rect x="9" y="8.500" width="11" height="12.500" rx="2"/><path d="M5.500 15.500H5a1.500 1.500 0 0 1-1.500-1.500V4.500A1.500 1.500 0 0 1 5 3h8.500A1.500 1.500 0 0 1 15 4.500V5"/>',   // new, in the same style (S356)
  note: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M8.500 12.500h7M8.500 16.500h5"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
  // Weather (O25), drawn for this app in the same strokes.
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.3M12 19.2v2.3M2.5 12h2.3M19.2 12h2.3M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
  partsun: '<path d="M8.5 20h8.7a3.4 3.4 0 0 0 .4-6.8 5 5 0 0 0-9.6 0A3.4 3.4 0 0 0 8.5 20z"/><path d="M5.2 13.2a4 4 0 1 1 6.3-4.9M8 1.8v1.6M1.8 9h1.6M3.6 4.6l1.2 1.2M12.4 4.6l-1.2 1.2"/>',
  cloud: '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 10.6 4 4 0 0 0 7 18.5z"/>',
  rain: '<path d="M7 14.5h10a3.8 3.8 0 0 0 .6-7.55A5.8 5.8 0 0 0 6.2 7 3.8 3.8 0 0 0 7 14.5z"/><path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>',
  snow: '<path d="M7 14.5h10a3.8 3.8 0 0 0 .6-7.55A5.8 5.8 0 0 0 6.2 7 3.8 3.8 0 0 0 7 14.5z"/><path d="M8 17.7v.01M12 17.7v.01M16 17.7v.01M10 20.7v.01M14 20.7v.01" stroke-width="2.6"/>',
  // Weather warnings (S304)
  flood: '<path d="M12 2.8c2.2 2.6 3.5 4.5 3.5 6.2a3.5 3.5 0 0 1-7 0c0-1.7 1.3-3.6 3.5-6.2z"/><path d="M3 16.5c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1M3 20.5c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1"/>',
  freeze: '<path d="M12 2.5v19M3.8 7.25l16.4 9.5M20.2 7.25l-16.4 9.5M9.5 4.3L12 6.6l2.5-2.3M9.5 19.7l2.5-2.3 2.5 2.3M4 10.7l3.3-1L6.6 6.3M20 13.3l-3.3 1 .7 3.4M20 10.7l-3.3-1 .7-3.4M4 13.3l3.3 1-.7 3.4"/>',
  fire: '<path d="M12 21.5a6.5 6.5 0 0 0 6.5-6.5c0-4-3-5.5-4-8.5-.4-1.3-.4-2.5 0-4-3.5 1.2-5.5 4-5.5 7 0 1 .2 1.8.5 2.5-1.3-.3-2.1-1.2-2.5-2.5-1 1.5-1.5 3.4-1.5 5.5A6.5 6.5 0 0 0 12 21.5z"/>',
  storm: '<path d="M7 14.5h1.5M15.5 14.5H17a3.8 3.8 0 0 0 .6-7.55A5.8 5.8 0 0 0 6.2 7 3.8 3.8 0 0 0 7 14.5z"/><path d="M12.8 11.5l-2.8 4.5h4l-2.8 4.7"/>',
  wind: '<path d="M3 9h11a3 3 0 1 0-2.8-4M3 13h16a3 3 0 1 1-2.8 4M3 17h8a2.3 2.3 0 1 1-2.1 3.2"/>'
};
function icon(name) { return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`; }
