// Test: the quick tour and the hover help. The tour lights up one part at a time with its card beside it,
// steps with Next / Back / → ←, ends with Esc; hover help shows what a button does at once and gives its tooltip back.
// Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t = currentJob()?.tasks.find((x) => x.sku && pairFor(x.sku).right) || { sku: Catalog.newest[0].sku };
openItem({ sku: t.sku }); await wait(1000);
// 1. from the help window
showHelp(); $('help-tour').click(); await wait(300);
// where the spot is going (its style), not where it is drawn: a test window runs no CSS transitions
const spot = () => { const s = $('tour-spot').style; return { left: parseFloat(s.left), width: parseFloat(s.width) }; }, lit = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(), s = spot();
  // 6 px round the part, kept 6 px inside the window (2026-12-02: the ring touched the window's edge)
  const left = Math.max(r.left - 6, 6), right = Math.min(r.right + 6, innerWidth - 6);
  return Math.abs(s.left - left) < 2 && Math.abs(s.width - (right - left)) < 2; };
out.starts = !$('tour').hidden && !$('help-dialog').open && lit('#smart-claude') && /1 of \d/.test($('tour-card').textContent);
const card = $('tour-card').getBoundingClientRect();
out.cardInside = card.left >= 0 && card.right <= innerWidth && card.top >= 0 && card.bottom <= innerHeight;
$('tour-card').querySelector('[data-act=next]').click(); await wait(100);
out.next = lit('#items') && /2 of/.test($('tour-card').textContent);
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await wait(100);
out.key = lit('#v-head');
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); await wait(100);
out.back = lit('#items') && !Ink.on; // ← stepped the tour, not the photos
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(100);
out.ends = $('tour').hidden;
// 2. explain as I hover
menuAction('hoverHelp');
const btn = $('draw-on'), had = btn.title;
btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await wait(50);
out.bubble = !$('hover-bubble').hidden && $('hover-bubble').textContent === had && btn.title === '' && !$('hover-pill').hidden;
$('cmp-fit').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await wait(50);
out.titleBack = btn.title === had && $('hover-bubble').textContent === $('cmp-fit').dataset.helpTitle;
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(50);
out.off = $('hover-bubble').hidden && $('hover-pill').hidden && $('cmp-fit').title !== '';
out.errs = errs;
return JSON.stringify(out);
