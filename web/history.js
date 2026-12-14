'use strict';
// QA Studio page, part 16 of 20: going back in time on the photo on the right, like Time Machine.
//
// The dock shows the latest photo of each view; this steps back through the older versions of the one on the right.
// It is a MODE: the clock in the stage tools (or H) turns it on and off; leaving it puts the newest back, as
// Time Machine's Cancel does. In the mode everything sits in #tm, a sibling of the stage (nothing clickable can live
// inside #compare): ▲ older / Now / ▼ newer at the right edge of the photo on the right, a red ↺ at its bottom right when an older
// one is shown, the older versions rising behind it and a timeline of dates at the panel's edge.
const TimeMachine = { open: false };
const TM_STACK = 7;          // older versions drawn behind the photo
const TM_ROOM = 150;         // px kept free above the photos in the mode (compare.js sizeCompare)
const tmRoom = () => (TimeMachine.open && tmList().length > 1 ? TM_ROOM : 0);

// The versions of the view on the right, newest (Now) first; [] when the photo shows no view of ours.
function tmList() {
  const e = product(shownSku()), path = Pair.right;
  if (!e || !path || e.root) return [];
  const key = viewOf(e, path).key, block = key && viewBlocks(e).find((b) => b.key === key);
  if (!block) return [];
  return foldEdits(block.files, block.now).map((x) => x.main);
}
const tmAt = (list = tmList()) => Math.max(0, list.findIndex((f) => f.p === Pair.right));

function tmGo(i) {
  const list = tmList();
  if (!list.length) return;
  const at = Math.max(0, Math.min(list.length - 1, i));
  if (list[at].p !== Pair.right) { stepped('photo'); show(list[at].p, 'right'); } // (↑ / ↓ or the wheel held: each at once)
  renderTM();
}
const tmOlder = () => tmGo(tmAt() + 1);
const tmNewer = () => tmGo(tmAt() - 1);
const tmNow = () => tmGo(0);
function setHistory(on) {
  if (!on && TimeMachine.open) tmNow(); // leaving the mode: the newest goes back on the right
  TimeMachine.open = on && tmList().length > 1;
  if (on && !TimeMachine.open) toast('No older versions of this photo');
  if (App.compare.fitted) glide(); // the photos glide down to make room above them for the older ones, and back
  sizeCompare();
  renderTM();
}

// Where the photo on the right is on screen, relative to the stage panel; `vis` = the part of it inside the stage (above
// the strip and the tools). Zoomed in, the photo runs past the stage: the controls stay on the part that shows
// (2026-11-24: the stack sat over the card's header and ↺ fell into the dock).
function tmBox() {
  const img = box.querySelector('.cmp-pane.b img[data-path]') || box.querySelector('.cmp-pane img[data-path]'), panel = $('compare-panel').getBoundingClientRect();
  if (!img) return null;
  const r = paneRect(img.closest('.cmp-pane')), s = box.getBoundingClientRect(); // where it is going, while it glides
  const b = { left: r.left - panel.left, top: r.top - panel.top, width: r.width, height: r.height, right: r.right - panel.left, bottom: r.bottom - panel.top };
  const st = { left: s.left - panel.left, top: s.top - panel.top, right: s.right - panel.left - 64, bottom: s.bottom - panel.top - stageRoom() };
  b.vis = { left: Math.max(b.left, st.left), top: Math.max(b.top, st.top), right: Math.min(b.right, st.right), bottom: Math.min(b.bottom, st.bottom) };
  b.vis.mid = (b.vis.top + b.vis.bottom) / 2;
  return b.vis.right - b.vis.left > 40 && b.vis.bottom - b.vis.top > 40 ? b : null;
}

// In two parts, as the photos' names (panes.js): what it shows, built again only when that changes, and where it sits
// (placeTM), set at once every time the photos move (sizeCompare), so it rides on the photo instead of being left behind.
function renderTM() {
  const el = $('tm'), list = tmList(), b = tmBox(), btn = $('tm-on');
  // the clock: pressed in the mode, unusable on a photo with no older versions
  btn.setAttribute('aria-pressed', String(TimeMachine.open)); btn.disabled = list.length < 2 && !TimeMachine.open;
  btn.title = TimeMachine.open ? 'Leave Time Machine: the newest goes back on the right (H or Esc)' : list.length < 2 ? 'Time Machine: this photo has no older versions' : `Time Machine: go back through the ${list.length - 1} older versions of the photo on the right (H)`;
  if (TimeMachine.open && list.length < 2) TimeMachine.open = false; // another photo with no history: the mode ends by itself
  if (TimeMachine.open && !el.hidden && frameUnknown(renderTM)) return; // the new photo's size is not known yet (compare.js)
  el.hidden = !TimeMachine.open || !b || Ink.on || bigViewHidesTM();
  if (el.hidden) { TimeMachine.html = ''; return; } // shown again later: built again (and held back if the photos glide)
  const at = tmAt(list), back = at > 0, f = list[at];
  // the older versions rise behind the photo, each a step further back and higher: only the band above the one in
  // front of it shows, as in Time Machine's stack of windows
  const stack = list.slice(at + 1, at + 1 + TM_STACK).map((g, k) =>
    `<button class="tm-card" data-i="${at + k + 1}" title="${esc(madeAt(g.m))} · ${esc(folderWords(g.dir).split(' › ').at(-1))} · click to put it on the right">
      <img src="${esc(thumbURL(g.p, 480))}" alt="" draggable="false"><span>${esc(madeAt(g.m))}</span></button>`).join('');
  const ticks = `<div class="tm-line" aria-label="Versions of this view, newest at the bottom">${list.map((g, i) => ({ g, i })).reverse().map(({ g, i }) =>
    `<button class="tm-tick ${i === at ? 'on' : ''}" data-i="${i}" title="${esc(madeAt(g.m))} · ${esc(folderWords(g.dir).split(' › ').at(-1))}"><span>${i === 0 ? 'Now' : esc(madeAt(g.m).replace(/^[A-Z][a-z]{2} \d+(?: ’\d\d)?, /, ''))}</span><i></i></button>`).join('')}</div>`;
  const html = `<div class="tm-stack">${stack}</div>${ticks}
    <div class="tm-arrows">
      <button data-act="older" ${at >= list.length - 1 ? 'disabled' : ''} title="Older version of this view (↑)" aria-label="Older">${icon('up')}</button>
      <button class="tm-now ${back ? 'back' : ''}" data-act="now" title="${back ? 'Back to the newest (U)' : 'This is the newest'}">${back ? `${at} back` : 'Now'}</button>
      <button data-act="newer" ${at === 0 ? 'disabled' : ''} title="Newer version of this view (↓)" aria-label="Newer">${icon('down')}</button>
    </div>
    ${back ? `<button class="tm-undo" data-act="now" title="Put the newest back (U)" aria-label="Back to the newest">${icon('undo')}</button>` : ''}
    ${back ? `<span class="tm-where">${esc(madeAt(f.m))}<br>${esc(folderWords(f.dir).split(' › ').at(-1))}</span>` : ''}`;
  const built = html !== TimeMachine.html;
  if (built) {
    el.innerHTML = TimeMachine.html = html;
    if (box.classList.contains('glide')) el.classList.add('waits'); // new while the photos glide: shown where they land
  }
  placeTM(b); // (placed before anything reads the page, so a stack built while zoomed in starts faded, never fades out)
  // the timeline shows the one on the right: after a rebuild, and when the stage changed height
  const line = el.querySelector('.tm-line');
  if (built || line.clientHeight !== TimeMachine.lineH) { tmKeepTickInView(); TimeMachine.lineH = line.clientHeight; }
}
// Where its parts sit on the photo on the right. The stack of older versions belongs above the photo at its fitted size
// (moved about or not, it travels with it); zoomed in, it fades away and only the controls stay.
function placeTM(b = tmBox()) {
  const el = $('tm'), stack = el.querySelector('.tm-stack');
  // off the stage a moment ago, back on it now: drawn again (a frame later)
  if (el.hidden) { if (TimeMachine.open && !Ink.on && tmBox()) renderTMSoon(); return; }
  if (!stack || frameUnknown(renderTM)) return;
  if (!b) return renderTM(); // the photo left the stage: the controls go
  const v = b.vis, c = App.compare, band = TM_ROOM / (TM_STACK + 0.5);
  stack.classList.toggle('off', !(c.scale <= (c.fitScale || 0) * 1.01));
  [...stack.children].forEach((card, k) => {
    const d = k + 1, w = b.width * (1 - d * 0.045);
    Object.assign(card.style, { left: `${b.left + (b.width - w) / 2}px`, top: `${b.top - d * band}px`, width: `${w}px`, height: `${band + 2}px`, zIndex: 20 - d, opacity: Math.max(0.35, 1 - d * 0.09) });
  });
  const put = (sel, left, top) => { const p = el.querySelector(sel); if (p) { p.style.left = `${left}px`; p.style.top = `${top}px`; } };
  put('.tm-arrows', v.right + 10, v.mid);
  put('.tm-undo', v.right - 48, v.bottom - 48);
  put('.tm-where', v.right + 10, v.mid + 92);
}
const bigViewHidesTM = () => false; // Big view keeps it: the photos are what it is for
// after each draw: the timeline shows the one on the right (a long history scrolls inside it)
function tmKeepTickInView() {
  const line = $('tm').querySelector('.tm-line'), on = line?.querySelector('.tm-tick.on');
  if (on) line.scrollTop = on.offsetTop - line.clientHeight / 2;
}
// Scroll mode: with the pointer
// on the dates, or on the stack, the wheel goes back and forward in time, one version per step, and never zooms.
let tmWheel = 0;
$('tm').addEventListener('wheel', (e) => {
  if (!TimeMachine.open || $('tm').hidden || !e.target.closest('.tm-line, .tm-card')) return; // (not while it fades away)
  // a zoom out of the photo that runs on to where the stack comes up keeps zooming: scroll mode starts on a fresh wheel
  // there (review 2026-12-01: the stack now travels with the photo, so it can come up under the pointer mid-zoom)
  if (e.target.closest('.tm-card') && (e.ctrlKey || performance.now() - (box.lastWheel || -1e9) < 400)) return wheelZoom(e);
  e.preventDefault();
  tmWheel += e.deltaY;
  const step = Math.abs(e.deltaY) >= 50 ? Math.abs(e.deltaY) : 36; // a mouse notch is one step; a trackpad adds up
  while (Math.abs(tmWheel) >= step) { const d = Math.sign(tmWheel); tmWheel -= d * step; if (d < 0) tmOlder(); else tmNewer(); }
}, { passive: false });
$('tm').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !TimeMachine.open || $('tm').hidden) return;
  if (b.dataset.i) return tmGo(+b.dataset.i);
  ({ older: tmOlder, newer: tmNewer, now: tmNow })[b.dataset.act]?.();
});
$('tm-on').addEventListener('click', () => setHistory(!TimeMachine.open));
// The stage is redrawn and moved by many things (a new photo, zoom, a resize): the controls follow it.
const renderTMSoon = () => onceSoon(renderTM); // at the next frame, once however often it is asked (core.js)
new ResizeObserver(renderTMSoon).observe(box);
