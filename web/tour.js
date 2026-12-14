'use strict';
// QA Studio page, part 19 of 20: help that shows rather than tells.
//   The quick tour: one part of the window at a time, lit up, with what it is for and its keys. Back / Next / Done, ← → Esc.
//   Explain as I hover: while on, whatever the pointer is over says what it does at once, in a bubble (its tooltip,
//   which already names its key). Esc or the pill at the bottom turns it off.
// Both start from "?" (the help window's top) and the Help menu. Nothing is saved.
const TOUR = [
  ['#smart-claude', 'From Claude', 'What Claude sends you to look at (To review), the products named in a chat, and what you already answered. Below: the photos, and your own jobs.'],
  ['#items', 'The list', 'The products in the list you picked: one row per product, or per piece of work from Claude. Drag a row to reorder it, or onto a list at the left to move it there. J / K go down and up.'],
  ['#v-head', 'What it is, and your answer', 'Looks good (G) and Needs work (N). On a card from Claude, mark each photo and send your marks with the paper plane (or Return in the reply).'],
  ['#compare', 'The photos', 'The reference photo on the left, ours on the right. Scroll to zoom, drag to move, double-click for real pixels. Click the left photo\'s name to line it up with the right; ✕ by a name puts that side back.'],
  ['#view-tools', 'How to look', 'Side by side, Slider, See-through, Blink, Differences (1 to 5); Fit and 100%; Draw (D); Time Machine for older versions (H); Big view (B).'],
  ['#ref-strip', 'Reference photos', 'Click one, or drag across them, to put it on the left. Auto keeps the left on the same side (front, side, back) as the photo on the right.'],
  ['#drawer', 'The dock', 'Every photo we made, by view, in batches with their date and time. Click: on the right. Drag: onto either side. +N on a photo unfolds the steps that made it.'],
  ['#note-bar', 'The photo on the right', 'A note on it, a flag (F) to come back to it, and Open / Finder.'],
  ['#setup', 'Setup', 'Where QA Studio finds your photos and keeps your jobs, on this Mac (⌘,). The ? brings this tour and the hover help back.'],
];
const Tour = { at: -1, steps: [], hovering: false, bubbleFor: null };
const shownEl = (sel) => { const el = document.querySelector(sel); return el && !el.hidden && el.offsetParent !== null && el.getBoundingClientRect().width > 20 ? el : null; };
function showTour() {
  if ($('help-dialog').open) $('help-dialog').close();
  Tour.steps = TOUR.filter(([sel]) => shownEl(sel));
  Tour.at = 0;
  renderTour();
}
function endTour() { Tour.at = -1; $('tour').hidden = true; }
function renderTour() {
  const el = $('tour'), step = Tour.steps[Tour.at];
  if (!step) return endTour();
  const target = shownEl(step[0]);
  if (!target) { Tour.steps.splice(Tour.at, 1); return renderTour(); }
  const r = target.getBoundingClientRect(), pad = 6, W = innerWidth, H = innerHeight;
  el.hidden = false;
  // the ring (its 2 px outline drawn outside it) stays 6 px inside the window
  const s = { left: Math.max(r.left - pad, 6), top: Math.max(r.top - pad, 6), right: Math.min(r.right + pad, W - 6), bottom: Math.min(r.bottom + pad, H - 6) };
  Object.assign($('tour-spot').style, { left: `${s.left}px`, top: `${s.top}px`, width: `${s.right - s.left}px`, height: `${s.bottom - s.top}px` });
  $('tour-card').innerHTML = `<small>${Tour.at + 1} of ${Tour.steps.length}</small><h3>${esc(step[1])}</h3><p>${esc(step[2])}</p>
    <div class="row end"><button class="quiet" data-act="end" type="button">Done</button><span class="spacer"></span>
      <button class="quiet" data-act="back" type="button" ${Tour.at ? '' : 'disabled'}>Back</button>
      <button class="primary" data-act="next" type="button">${Tour.at === Tour.steps.length - 1 ? 'Finish' : 'Next'}</button></div>`;
  // the card beside the ring, its top level with the ring's: to its right, else its left, else below or above it, always inside the window
  const card = $('tour-card'), cw = card.offsetWidth, ch = card.offsetHeight, gap = 12;
  let x = s.right + 2 + gap, y = s.top - 2;
  if (x + cw > W - 8) x = s.left - 2 - gap - cw;
  if (x < 8) { x = clamp(s.left, 8, W - cw - 8); y = s.bottom + 2 + gap + ch < H ? s.bottom + 2 + gap : s.top - 2 - gap - ch; }
  Object.assign(card.style, { left: `${clamp(x, 8, W - cw - 8)}px`, top: `${clamp(y, 4, H - ch - 8)}px` });
}
$('tour').addEventListener('click', (e) => {
  const act = e.target.closest('button')?.dataset.act;
  if (act === 'next') { Tour.at++; renderTour(); }
  if (act === 'back') { Tour.at = Math.max(0, Tour.at - 1); renderTour(); }
  if (act === 'end') endTour();
});
addEventListener('keydown', (e) => {
  if (Tour.at >= 0) {
    if (e.key === 'Escape') endTour();
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { Tour.at++; renderTour(); } else if (e.key === 'ArrowLeft') { Tour.at = Math.max(0, Tour.at - 1); renderTour(); } else return;
    e.preventDefault(); e.stopImmediatePropagation();
  } else if (Tour.hovering && e.key === 'Escape') { setHoverHelp(false); e.stopImmediatePropagation(); }
}, true);
addEventListener('resize', () => { if (Tour.at >= 0) renderTour(); });

// ---------- explain as I hover ----------
function setHoverHelp(on) {
  Tour.hovering = on;
  $('hover-pill').hidden = !on;
  if (!on) hideBubble();
  document.body.classList.toggle('hover-help', on);
  if ($('help-dialog').open) $('help-dialog').close();
}
function hideBubble() {
  $('hover-bubble').hidden = true;
  const el = Tour.bubbleFor;
  if (el?.dataset.helpTitle !== undefined) { el.title = el.dataset.helpTitle; delete el.dataset.helpTitle; } // its own tooltip back
  Tour.bubbleFor = null;
}
document.addEventListener('mouseover', (e) => {
  if (!Tour.hovering) return;
  const el = e.target.closest('[title], [data-help-title], [aria-label]');
  if (el === Tour.bubbleFor || el?.closest('#hover-pill')) return;
  hideBubble();
  const text = el && (el.dataset.helpTitle ?? el.title ?? '') || el?.getAttribute('aria-label') || '';
  if (!el || !text) return;
  if (el.title) { el.dataset.helpTitle = el.title; el.title = ''; } // no second, slower tooltip from the Mac
  Tour.bubbleFor = el;
  const r = el.getBoundingClientRect(), b = $('hover-bubble');
  b.textContent = text;
  b.hidden = false;
  const below = r.bottom + 8 + b.offsetHeight < innerHeight;
  Object.assign(b.style, { left: `${clamp(r.left + r.width / 2 - b.offsetWidth / 2, 8, innerWidth - b.offsetWidth - 8)}px`, top: `${below ? r.bottom + 8 : r.top - 8 - b.offsetHeight}px` });
});
$('hover-pill').addEventListener('click', () => setHoverHelp(false));
$('help-tour').addEventListener('click', showTour);
$('help-hover').addEventListener('click', () => setHoverHelp(!Tour.hovering));
