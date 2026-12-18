/* App shell: top action bar, bottom navigation and the four screens.
   Screens are empty until their batches (O2-O5, S1) fill them. */
const VIEWS = [
  { id: 'today', nav: 'Today', icon: 'today' },
  { id: 'week', nav: 'This Week', icon: 'week', title: 'This Week’s Tasks', empty: 'Nothing planned yet.' },
  { id: 'tasks', nav: 'Tasks', icon: 'tasks', title: 'Task Groups', empty: 'No tasks yet.' },
  { id: 'restock', nav: 'Restock', icon: 'restock', title: 'Restock List', empty: 'Nothing to restock.' }
];
const TOP_ACTIONS = [
  { id: 'undo', label: 'Undo' },
  { id: 'redo', label: 'Redo' },
  { id: 'settings', label: 'Settings and backups' },
  { id: 'help', label: 'Help' }
];
let currentView = 'today';

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function todayHeading(date = new Date()) {
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

function renderTopActions() {
  // Nothing to undo or set up yet, so these look muted until the data batch (O2) wires them.
  document.getElementById('topActions').innerHTML = TOP_ACTIONS.map(a =>
    `<button type="button" id="${a.id}" class="iconbtn" title="${a.label}" aria-label="${a.label}" disabled>${icon(a.id)}</button>`
  ).join('');
}

function renderNav() {
  document.getElementById('bottomNav').innerHTML = VIEWS.map(v =>
    `<button type="button" class="nav-btn${v.id === currentView ? ' current-view' : ''}" data-view="${v.id}" aria-label="${v.nav}"${v.id === currentView ? ' aria-current="page"' : ''}>${icon(v.icon)}<span>${v.nav}</span></button>`
  ).join('');
}

function renderView() {
  const view = VIEWS.find(v => v.id === currentView) || VIEWS[0];
  const main = document.getElementById('view');
  if (view.id === 'today') {
    main.innerHTML = `<h2 class="view-page-title" tabindex="-1">Today</h2>
      <p class="view-subtitle">${escapeHtml(todayHeading())}</p>
      <p class="empty-note">No tasks yet.</p>`;
  } else {
    main.innerHTML = `<h2 class="view-page-title" tabindex="-1">${escapeHtml(view.title)}</h2>
      <p class="empty-note">${escapeHtml(view.empty)}</p>`;
  }
  main.dataset.view = view.id;
}

function showView(id, { push = true } = {}) {
  if (!VIEWS.some(v => v.id === id)) id = 'today';
  const changed = id !== currentView;
  currentView = id;
  // Each screen change is a history step, so Android Back returns to the previous screen.
  if (push && changed) history.pushState({ taskPlannerView: id }, '');
  renderNav();
  renderView();
  if (changed) window.scrollTo(0, 0);
}

document.getElementById('bottomNav').addEventListener('click', event => {
  const button = event.target.closest('button[data-view]');
  if (button) showView(button.dataset.view);
});
window.addEventListener('popstate', event => {
  showView(event.state?.taskPlannerView || 'today', { push: false });
});

// The app always opens on Today (agreed 2026-12-18).
history.replaceState({ taskPlannerView: 'today' }, '');
renderTopActions();
showView('today', { push: false });
