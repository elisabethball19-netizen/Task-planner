/* Shared by the checks: picks in the task window's drop-downs (S207), as a person would. field: sched (turn, interval,
   days), unit. */
async function pickField(p, field, value) {
  const top = () => p.locator('.form-dialog').last();
  await top().locator(`[data-field=${field}]`).click(); await p.waitForTimeout(80);
  await top().locator(`input[name=choice][value="${value}"]`).click(); await p.waitForTimeout(140);
}
const pickSched = (p, mode) => pickField(p, 'sched', mode);
const schedOf = p => p.locator('.form-dialog').last().locator('[data-field=sched]').getAttribute('data-value');
// Turns the named months over (on to off, off to on) in the Active months window; save = false leaves it open.
async function tapMonths(p, months, save = true) {
  const top = () => p.locator('.form-dialog').last();
  await top().locator('[data-field=months]').click(); await p.waitForTimeout(80);
  for (const m of months) await top().locator(`.month-chip[data-month="${m}"]`).click();
  if (save) { await top().locator('[data-dialog-act=save]').click(); await p.waitForTimeout(140); }
}
// S287: links and steps are on the task's card. Opens it on Tasks with both bars open; the link rows as 'Name / when'.
const CARD = '.task-row.open';
async function openTaskCard(p, id) {
  await p.evaluate(id => { showView('tasks'); document.querySelector('[data-tab=groups]')?.click(); const t = findTask(id); setGroupOpen(t.paused ? 'bucket:paused' : `bucket:${rhythmBucket(t)}`, true); openTaskRow = id; openLinkRow = null; openBoxes.add(`t:${id}|links`); openBoxes.add(`t:${id}|steps`); renderView(); }, id);
  await p.waitForTimeout(120);
}
async function addCardLink(p) { await p.locator(`${CARD} [data-link-act=add]`).first().click(); await p.waitForTimeout(140); }
async function editCardLink(p, n = 0) {
  if (!await p.locator(`${CARD} .link-row`).nth(n).locator('[data-link-act=edit]').count()) { await p.locator(`${CARD} .link-row [data-link-act=toggle]`).nth(n).click(); await p.waitForTimeout(100); }
  await p.locator(`${CARD} .link-row`).nth(n).locator('[data-link-act=edit]').click(); await p.waitForTimeout(140);
}
const cardLinks = p => p.locator(`${CARD} .link-row-text`).evaluateAll(l => l.filter(e => e.closest('.link-row')).map(e => e.innerText.replace(/\s*\n+\s*/g, ' / ').trim()));
// Done or Not done on the nth step of a Steps bar: a box on Today, else in the step's options (S302).
async function tickStepRow(p, box, n = 0) {
  const row = box.locator('.step-row').nth(n); if (await row.locator('input').count()) { await row.click(); return; }
  if (!await row.evaluate(e => e.classList.contains('open'))) { await row.locator('.step-name').click(); await p.waitForTimeout(100); }
  await box.locator('.step-row-actions').locator('[data-action=done],[data-action=not-done]').click();
}
module.exports = { tickStepRow, openTaskCard, addCardLink, editCardLink, cardLinks, pickField, pickSched, schedOf, tapMonths };
