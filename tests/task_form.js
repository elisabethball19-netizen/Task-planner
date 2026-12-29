/* Shared by the checks: picks in the task window's drop-downs (S206), as a person would. field: sched (turn, interval,
   days), unit, month-day ('' = the date, nth, last), until (never, date). */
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
module.exports = { pickField, pickSched, schedOf, tapMonths };
