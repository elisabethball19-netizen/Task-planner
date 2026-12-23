/* For checks written before Edit task folded its rarer fields (2026-12-23): opens More options as soon as a task window
   appears, so those checks reach every field. The fold itself is checked in taskextras_check.js. */
module.exports = ctx => ctx.addInitScript(() => {
  new MutationObserver(() => document.querySelectorAll('details[data-more]:not([data-seen])').forEach(d => { d.dataset.seen = '1'; d.open = true; }))
    .observe(document, { childList: true, subtree: true });
});
