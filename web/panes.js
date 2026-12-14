'use strict';
// QA Studio page, part 17 of 20: the photos' names on the stage, putting a photo on a side by dragging it there, and
// lining the left photo up with the right.
//
// Click the left photo's name to line it up: scroll zooms, drag moves, Done keeps it.
//
// The names sit in #pane-heads, over the stage and never in it (the stage takes the pointer to move and draw). Each
// shows the label of its pane (the label in the pane stays the source of the words, so "not on this Mac yet" and the
// Differences text come along) at the top of the part of the pane that shows. ✕ on the left puts the reference photo of
// the same side back; ✕ on the right puts back the photo the product (or the card) opens on. The left one's name is a
// button: it starts adjusting that photo.
const Panes = { adjusting: false, before: null };

// Where each pane shows (or, while the photos glide, will show) on screen, relative to the stage panel; `side` = left /
// right ('' for the Differences map).
function paneBoxes() {
  const panel = $('compare-panel').getBoundingClientRect(), stage = box.getBoundingClientRect();
  return [...box.querySelectorAll('.cmp-pane')].map((el) => {
    const r = paneRect(el);
    const vis = { left: Math.max(r.left, stage.left), top: Math.max(r.top, stage.top), right: Math.min(r.right, stage.right), bottom: Math.min(r.bottom, stage.bottom) };
    return {
      el, top: el.classList.contains('top'), label: el.querySelector('.cmp-label')?.textContent || '',
      side: el.classList.contains('diff') ? '' : el.classList.contains('a') ? 'left' : 'right',
      shows: vis.right - vis.left > 30 && vis.bottom - vis.top > 30,
      vis: { left: vis.left - panel.left, top: vis.top - panel.top, right: vis.right - panel.left, bottom: vis.bottom - panel.top, width: panel.width },
    };
  });
}

// The photo each side opens on: the reference of the same side on the left, ours (or the card's) on the right.
function defaultRight() {
  const card = openCard();
  if (card && !isWorking(card)) return cardPair(card).right;
  const e = product(shownSku());
  return e ? defaultPair(e).right : '';
}
const leftIsRef = () => !Pair.lock && !Pair.peek && (!Pair.left || Catalog.byPath.get(Pair.left)?.kind === 'ref');
const canResetRight = () => !!Pair.right && !!defaultRight() && Pair.right !== defaultRight();
// ✕ on the left: the reference photo of the same side as the one on the right, as the product opens.
function leftBack() {
  const e = product(shownSku()), card = openCard();
  Pair.lock = Pair.peek = '';
  if (Catalog.byPath.get(Pair.left)?.kind !== 'ref') Pair.left = (card?.left && Catalog.byPath.get(card.left)?.kind === 'ref' && card.left) || defaultPair(e || {})?.left || '';
  Pair.auto = true;
  matchAngle();
  leftChanged({ keepView: true });
}
const rightBack = () => { const p = defaultRight(); if (p) show(p, 'right'); };

// In two parts: what the names say, built again only when that changes, and where they sit, set every time the photos
// move, in the same frame (sizeCompare calls this at once), so the names ride on their photos.
// `byHand` (her drag or zoom, compare.js sizeCompare): the words are what they were, unless a photo came onto the stage
// or left it, so they are not worked out again.
function renderPaneHeads(byHand = false) {
  const el = $('pane-heads');
  if (!$('compare-panel').hidden && frameUnknown(renderPaneHeads)) return;
  const panes = $('compare-panel').hidden ? [] : paneBoxes().filter((p) => p.shows && p.label);
  el.hidden = !panes.length;
  if (!byHand) Panes.newest = newestMade(product(shownSku())); // the newest photo we made (dock.js): said on the right photo's name
  const sides = `${panes.map((p) => `${p.side}:${p.label}`).join('|')}|${Panes.newest?.p || ''}`;
  if (byHand && sides === Panes.sides) return placePaneHeads(el, panes);
  Panes.sides = sides;
  const html = panes.map((p) => {
    const x = p.side === 'left' ? (!leftIsRef() && `<button class="ph-x" data-act="left-back" title="Put the reference photo back on the left" aria-label="Put the reference photo back">${icon('x')}</button>`)
      : p.side === 'right' ? (canResetRight() && `<button class="ph-x" data-act="right-back" title="Put back the photo this opens on" aria-label="Put back the photo this opens on">${icon('x')}</button>`) : '';
    const name = p.side === 'left' && !Ink.on
      ? `<button class="ph-name" data-act="adjust" aria-pressed="${Panes.adjusting}" title="Line this photo up with the other: scroll to zoom it, drag to move it, then ✓ Done">${esc(p.label)}${adjusted() ? ' · adjusted' : ''}</button>`
      : `<span class="ph-name">${esc(p.label)}</span>`;
    return `<div class="pane-head ${p.side}">${name}${p.side === 'right' ? newestTag() : ''}${x || ''}</div>`;
  }).join('');
  if (html !== Panes.html) {
    el.innerHTML = Panes.html = html;
    Panes.headH = el.firstElementChild?.offsetHeight || 22; // read once per new name, never while she drags
    if (box.classList.contains('glide')) el.classList.add('waits'); // new words while the photos glide: shown where they land
  }
  placePaneHeads(el, panes);
}
function placePaneHeads(el, panes) {
  panes.forEach((p, i) => {
    const s = el.children[i].style;
    // a photo laid over the other (Slider, See-through, Blink) has its name at the right
    s.left = p.top ? '' : `${p.vis.left + 8}px`;
    s.right = p.top ? `${p.vis.width - p.vis.right + 8}px` : '';
    s.top = `${p.vis.top + 8}px`;
    // never wider than its own photo, so on a small stage the two names don't run into each other
    s.maxWidth = `min(46%, ${Math.max(48, Math.round(p.vis.right - p.vis.left - 16))}px)`;
  });
  // the stage's notes (the drawing hint, what Differences found) sit just under the names, never behind them (2026-12-02)
  const under = panes.length ? Math.round(Math.max(...panes.map((p) => p.vis.top)) + 8 + (Panes.headH || 22) + 6) : 10;
  if (under !== Panes.noteTop) { Panes.noteTop = under; for (const n of document.querySelectorAll('.stage-note')) n.style.top = `${under}px`; }
}
// at the next frame, once however often it is asked (core.js onceSoon)
const renderPaneHeadsSoon = () => onceSoon(renderPaneHeads);
// The stage is redrawn by many things (a new photo, zoom, a label that changes): the names follow it.
new MutationObserver(renderPaneHeadsSoon).observe(box, { subtree: true, childList: true, characterData: true });
new ResizeObserver(renderPaneHeadsSoon).observe(box);
// On the right photo's name: "Newest" when it is the newest photo we made of the product, else a button that puts the
// newest there ("Newest: 1:50pm"), so which photo is the latest is never a guess (2026-12-08).
function newestTag() {
  const n = Panes.newest;
  if (!n || !Pair.right) return '';
  if (n.p === Pair.right) return '<span class="ph-newest" title="The newest photo of this product">Newest</span>';
  return `<button class="ph-newer" data-act="to-newest" title="Show the newest photo of this product: ${esc(base(n.p))}, made ${esc(madeAt(n.m))}">Newest: ${esc(timeWord(n.m))}</button>`;
}
$('pane-heads').addEventListener('click', (e) => {
  const act = e.target.closest('button')?.dataset.act;
  if (act === 'to-newest' && Panes.newest) showFromDock(Panes.newest.p);
  if (act === 'left-back') leftBack();
  if (act === 'right-back') rightBack();
  if (act === 'adjust') (Panes.adjusting ? endAdjust(true) : startAdjust());
});

// ---------- dragging a photo from the dock onto a side ----------
// A click still puts it on the right (showFromDock). Dragged, it goes where it is let go: Side by side, onto the photo
// under the pointer; laid over each other, the left or the right half of the stage.
function sideAt(x, y) {
  const stage = box.getBoundingClientRect();
  if ($('compare-panel').hidden || x < stage.left || x > stage.right || y < stage.top || y > stage.bottom) return '';
  if (box.dataset.mode === 'side') {
    const a = box.querySelector('.cmp-pane.a')?.getBoundingClientRect(), b = box.querySelector('.cmp-pane.b')?.getBoundingClientRect();
    if (a && b) return x < (a.right + b.left) / 2 ? 'left' : 'right';
  }
  return x < (stage.left + stage.right) / 2 ? 'left' : 'right';
}
function paintDropSide(side) {
  const el = $('pane-drop');
  el.hidden = !side;
  if (!side) return;
  const panel = $('compare-panel').getBoundingClientRect(), stage = box.getBoundingClientRect();
  const pane = box.dataset.mode === 'side' && box.querySelector(`.cmp-pane.${side === 'left' ? 'a' : 'b'}`)?.getBoundingClientRect();
  const r = pane ? { left: Math.max(pane.left, stage.left), right: Math.min(pane.right, stage.right), top: Math.max(pane.top, stage.top), bottom: Math.min(pane.bottom, stage.bottom) }
    : side === 'left' ? { left: stage.left, right: (stage.left + stage.right) / 2, top: stage.top, bottom: stage.bottom } : { left: (stage.left + stage.right) / 2, right: stage.right, top: stage.top, bottom: stage.bottom };
  Object.assign(el.style, { left: `${r.left - panel.left}px`, top: `${r.top - panel.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
  el.dataset.side = side;
  el.textContent = side === 'left' ? 'On the left' : 'On the right';
}
// Puts a photo of ours on a side. On the left it is held against the one on the right (×: the reference photo comes
// back); if it was the one on the right, the right gets back the photo it had before, else its view's photo now.
function putOn(path, side) {
  if (side === 'right') { if (Pair.lock === path || Pair.peek === path) Pair.lock = Pair.peek = ''; return show(path, 'right'); }
  if (Catalog.byPath.get(path)?.kind === 'ref') return show(path, 'left');
  if (path === Pair.right) {
    const e = product(shownSku()), key = viewOf(e, path).key, now = key && currentViews(e).find((f) => viewOf(e, f.p).key === key)?.p;
    const others = key ? (viewsOf(e).versions.get(key) || []).map((f) => f.p) : [];
    const back = [Pair.prevRight, now, ...others].find((p) => p && p !== path && Catalog.byPath.has(p));
    if (!back) return toast('Nothing else of ours to put on the right');
    show(back, 'right');
  }
  holdOlder(path);
}
$('drawer-body').addEventListener('pointerdown', (e) => {
  const fig = e.target.closest('.photo');
  if (e.button !== 0 || !fig || e.target.closest('button')) return;
  const path = fig.dataset.path, x0 = e.clientX, y0 = e.clientY;
  let ghost = null, side = '';
  trackDrag({
    move(ev) {
      if (!ghost) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6 || $('compare-panel').hidden) return;
        ghost = Object.assign(document.createElement('img'), { src: fig.querySelector('img').src, className: 'photo-ghost', alt: '' });
        document.body.append(ghost);
        dragCursor('grabbing');
      }
      ghost.style.transform = `translate(${ev.clientX - 28}px, ${ev.clientY - 36}px)`;
      side = sideAt(ev.clientX, ev.clientY);
      paintDropSide(side);
    },
    end() {
      if (!ghost) return;
      ghost.remove();
      paintDropSide('');
      swallowClick(); // a drag is not a click: the photo goes where it was let go, or nowhere
      if (side) putOn(path, side);
    },
  });
});

// ---------- lining the left photo up with the right ----------
// Its name starts it: the wheel zooms the left photo alone and a drag moves it alone (the right one stays), ✓ Done (or
// Return) keeps it lined up so both move together again, Reset makes it plain, Esc leaves it as it was before. The
// adjustment is the left photo's: another photo on the left starts plain. Not in Differences (that map is worked out
// from the files themselves).
const adj = () => App.compare.adj || (App.compare.adj = { x: 0, y: 0, s: 1, path: '' });
const adjusted = () => { const a = adj(); return a.path === leftShown() && (a.s !== 1 || a.x || a.y); };
const adjusting = () => Panes.adjusting;
function paintAdjust() {
  const a = adj(), pane = box.querySelector('.cmp-pane.a');
  if (a.path !== leftShown()) Object.assign(a, { x: 0, y: 0, s: 1, path: leftShown() });
  if (!pane) return;
  const on = box.dataset.mode !== 'diff' && (a.s !== 1 || a.x || a.y);
  pane.style.setProperty('--adj', on ? `translate(${a.x}px, ${a.y}px) scale(${a.s})` : 'none');
  pane.classList.toggle('adjusted', on);
}
function startAdjust() {
  if (!box.querySelector('.cmp-pane.a') || box.dataset.mode === 'diff') return toast('Put a photo on each side first (not in Differences)');
  if (Ink.on) setDrawing(false);
  Panes.adjusting = true;
  Panes.before = { ...adj() };
  $('view-tools').hidden = true;
  $('adjust-tools').hidden = false;
  box.classList.add('adjusting'); // what to do is said in its bar at the bottom: a hint at the top would sit on the names
  renderPaneHeads();
}
function endAdjust(keep) {
  if (!Panes.adjusting) return;
  if (!keep && Panes.before) Object.assign(adj(), Panes.before);
  Panes.adjusting = false;
  $('view-tools').hidden = false;
  $('adjust-tools').hidden = true;
  box.classList.remove('adjusting');
  paintAdjust(); renderPaneHeads();
}
function resetAdjust() { Object.assign(adj(), { x: 0, y: 0, s: 1 }); paintAdjust(); renderPaneHeads(); }
// A drag of (dx, dy) on screen moves the left photo by that much; the stage's zoom is taken off.
function adjustMove(dx, dy) {
  const a = adj(), k = App.compare.scale || 1;
  a.x += dx / k; a.y += dy / k;
  paintAdjust();
}
// Zoom the left photo by `k`, keeping the spot under the pointer where it is.
function adjustZoom(k, ev) {
  const a = adj(), pane = box.querySelector('.cmp-pane.a');
  if (!pane) return;
  const r = pane.getBoundingClientRect(), z = App.compare.scale || 1, px = (ev.clientX - r.left) / z, py = (ev.clientY - r.top) / z;
  const s = clamp(a.s * k, 0.2, 20), f = s / a.s;
  Object.assign(a, { s, x: px - (px - a.x) * f, y: py - (py - a.y) * f });
  paintAdjust(); renderPaneHeadsSoon();
}
$('adjust-reset').addEventListener('click', resetAdjust);
$('adjust-done').addEventListener('click', () => endAdjust(true));
