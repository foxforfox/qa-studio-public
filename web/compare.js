'use strict';
// QA Studio page, part 7 of 20: the compare stage and the Differences map. Left = A, right = B.
//
// Speed: a photo first shows as its small stand-in (the same thumbnail the drawer uses, so it is
// usually already there) and sharpens when the full file has loaded; the last few full photos are
// kept, and the neighbours are fetched ahead (viewer.js). The Differences map is only worked out
// when that mode is asked for.

const box = $('compare');
// Height kept free at the bottom of the stage for what floats there: its tools, and above them the strip of
// Reference photos to flip through (viewer.js) when the product has some.
// room kept free under the photos for the floating tools (and the reference strip above them); less when compact (layout.js)
const stageRoom = () => (compactOn() ? 42 + ($('ref-strip').hidden ? 0 : 48) : 54 + ($('ref-strip').hidden ? 0 : 62));

// ---------- full-size photos ----------
const FULL_KEEP = 8;
const fullPhotos = new Map(); // photo address -> Image; `done` once decoded
function loadFull(path) {
  const url = imgURL(path);
  let img = fullPhotos.get(url);
  if (img) { fullPhotos.delete(url); fullPhotos.set(url, img); return img.ready; } // used again: keep it longest
  img = new Image();
  img.src = url;
  img.ready = img.decode().then(() => { img.done = true; return img; });
  img.ready.catch(() => fullPhotos.delete(url));
  fullPhotos.set(url, img);
  if (fullPhotos.size > FULL_KEEP) fullPhotos.delete(fullPhotos.keys().next().value);
  return img.ready;
}
const fullOf = (path) => { const img = fullPhotos.get(imgURL(path)); return img?.done ? img : null; };
const preload = (path) => { if (path) loadFull(path).catch(() => {}); };

// ---------- Differences (spec §7, done in the page: max channel |A − B| × 8, B scaled to A) ----------
// In Differences mode the toolbar says, in words, how much changed.
function diffSummary() {
  const m = App.diff?.metrics, el = $('compare-meta');
  if (box.dataset.mode !== 'diff') { el.textContent = ''; return; }
  if (App.diffFailed) { el.textContent = 'These two can’t be compared pixel by pixel'; return; }
  if (!m) { el.textContent = 'Comparing…'; return; }
  const changed = m.changed_gt8 * 100;
  el.textContent = m.max_diff === 0 ? 'Identical'
    : changed < 0.1 ? 'Almost identical: only tiny differences'
    : `About ${changed < 10 ? changed.toFixed(1) : Math.round(changed)}% of the picture is different${m.resized ? ' (different sizes, matched up)' : ''}`;
}
const painted = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));
async function computeDiff(a, b) {
  const [ia, ib] = await Promise.all([loadFull(a), loadFull(b)]);
  await painted(); // "Comparing…" is on screen before the heavy part
  const w = ia.naturalWidth, h = ia.naturalHeight;
  const pixels = (img) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  };
  const da = pixels(ia), db = pixels(ib);
  const out = new ImageData(w, h), o = out.data;
  let same = 0, gt8 = 0, sum = 0, max = 0;
  for (let i = 0; i < da.length; i += 4) {
    const r = Math.abs(da[i] - db[i]), g = Math.abs(da[i + 1] - db[i + 1]), bl = Math.abs(da[i + 2] - db[i + 2]);
    const m = r > g ? (r > bl ? r : bl) : (g > bl ? g : bl);
    sum += r + g + bl;
    if (m === 0) same++; else if (m > 8) gt8++;
    if (m > max) max = m;
    o[i] = o[i + 1] = o[i + 2] = m * 8 > 255 ? 255 : m * 8;
    o[i + 3] = 255;
  }
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(out, 0, 0);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const px = w * h;
  return {
    url: URL.createObjectURL(blob),
    metrics: { size_a: [w, h], size_b: [ib.naturalWidth, ib.naturalHeight], resized: ib.naturalWidth !== w || ib.naturalHeight !== h,
      pixels: px, exact_unchanged: same / px, changed_gt8: gt8 / px, mad: sum / (3 * px), max_diff: max },
  };
}
// Fills the Differences pane: the map if it is ready, else starts working it out.
function showDiff() {
  const el = box.querySelector('.cmp-pane.diff');
  if (!el) return;
  const img = el.querySelector('img'), d = App.diff;
  img.hidden = !d;
  if (d) img.src = d.url;
  el.querySelector('.cmp-label').textContent = d ? 'Bright = different · black = the same' : App.diffFailed ? 'Can’t compare these two' : 'Comparing…';
  diffSummary();
  if (d || App.diffFailed || App.diffBusy === pairKey()) return;
  const { a, b } = pair(), key = App.diffBusy = pairKey();
  const stillHere = () => pairKey() === key;
  computeDiff(a, b).then((made) => {
    App.diffCache.set(key, made);
    if (stillHere()) App.diff = made;
    if (App.diffCache.size > 8) { // the oldest map goes, unless it is the one on screen
      const [k, old] = App.diffCache.entries().next().value;
      App.diffCache.delete(k);
      if (old !== App.diff) URL.revokeObjectURL(old.url);
    }
  }).catch(() => { if (stillHere()) App.diffFailed = true; }).finally(() => {
    if (App.diffBusy === key) App.diffBusy = '';
    if (stillHere()) showDiff();
  });
}

// The pair on screen changed: fit again and forget the old sizes. keepView: only the left photo was swapped
// (flipping through the reference photos, or trying an older version), so a zoomed-in spot stays where it is.
function pairChanged({ keepView = false } = {}) {
  const c = App.compare, keep = keepView && !c.fitted && c.aw > 0;
  Object.assign(c, { sized: false, bw: 0, bh: 0, key: pairKey() }, keep ? {} : { fitted: true, aw: 0, ah: 0 });
  App.diff = App.diffCache.get(pairKey()) || null;
  App.diffFailed = false;
  renderCompare();
}

// ---------- compare panel (spec §2–§5) ----------
// "Reference photo · Front" — which kind of photo, then its name without the extension.
const paneLabel = (p) => `${KIND_ONE[Catalog.byPath.get(p)?.kind] || 'Photo'} · ${base(p).replace(/\.[a-z]+$/i, '')}`;
function pane(cls, path, label = paneLabel(path)) {
  const sharp = fullOf(path);
  return `<div class="cmp-pane ${cls}"><img draggable="false" alt="" data-path="${esc(path)}" src="${esc(sharp ? imgURL(path) : thumbURL(path))}">
    <span class="cmp-label">${esc(label)}</span></div>`;
}
// A photo of ours on the left says what it is and when it was made: "In progress · 01 Front · Nov 23, 9:04pm".
const olderLabel = (p) => `${KIND_ONE[Catalog.byPath.get(p)?.kind] || 'Ours'} · ${base(p).replace(/\.[a-z]+$/i, '')} · ${madeAt(Catalog.byPath.get(p)?.m)}`;
const DIFF_PANE = '<div class="cmp-pane diff"><img draggable="false" alt="" hidden><span class="cmp-label"></span></div>';
const DIVIDER = '<div class="cmp-divider" role="slider" aria-label="Swipe position" aria-valuemin="0" aria-valuemax="100"></div>';
// Swaps a stand-in for the full photo once that has loaded.
function sharpen(img) {
  const path = img.dataset.path;
  if (fullOf(path)) return;
  loadFull(path).then(() => { if (img.isConnected) img.src = imgURL(path); }).catch(() => { /* the stand-in stays */ });
}

// A photo that isn't on this Mac yet (iCloud or Dropbox still bringing it over, as with something
// Claude just sent from the other Mac): the label says so and the stage looks again every few seconds.
const WAIT_NOTE = ' · not on this Mac yet';
function awaitPhoto(img, tries = 0) {
  img.onerror = () => {
    const label = img.parentElement.querySelector('.cmp-label');
    if (!label.textContent.endsWith(WAIT_NOTE)) label.textContent += WAIT_NOTE;
    if (tries >= 45) return; // three minutes, then it stays as it is
    setTimeout(() => {
      if (!img.isConnected || img.naturalWidth) return; // gone, or the full photo arrived meanwhile
      awaitPhoto(img, tries + 1);
      img.src = `${thumbURL(img.dataset.path)}&again=${tries + 1}`;
    }, 4000);
  };
}
function photoArrived(img) {
  const label = img.parentElement.querySelector('.cmp-label');
  if (label.textContent.endsWith(WAIT_NOTE)) { label.textContent = label.textContent.slice(0, -WAIT_NOTE.length); sharpen(img); }
  measure();
}

// The photos cross-fade when the pair or the mode changes (motion rules: core.js). The old view, exactly as it was,
// lies over the new one and fades out once the new photos are drawn and sized (at most FADE_WAIT later); the new one
// is already in place underneath, so nothing waits on it. It sits beside the stage, not in it, so nothing that looks
// for the stage's photos finds it. A second redraw while it fades (Auto matching the left a moment later, the poses
// coming in) keeps the same old view fading: it never swaps it for the half-made one in between. When the fade is
// over it is gone, never back at full strength (2026-12-01 recording: the old photos came back for 100 ms, then
// snapped). Stepping fast through photos or products shows each pair at once.
// FADE_WAIT is only the most it waits for the new photos to be drawn (usually they already are): any less and the empty
// stage showed through before the new photo popped in (review 2026-12-01).
const FADE_WAIT = 120, FADE_MS = 90;
let fadeTimer = 0;
const ghostOf = () => $('compare-panel').querySelector('.cmp-ghost');
function dropGhost() { clearTimeout(fadeTimer); ghostOf()?.remove(); }
function fadeOutOld(old) {
  const step = Math.max(lastStep.photo ?? 0, lastStep.item ?? 0);
  if (!old || !motionOK() || stepIsRapid('photo') || stepIsRapid('item')) return dropGhost();
  clearTimeout(fadeTimer);
  let g = ghostOf();
  // a new step of hers (not a redraw inside the last one): the fade is of the view just left, never of one two steps
  // back (review 2026-12-01: two arrows 200 ms apart brought the first photo back at full strength)
  if (g && g.step !== step) { dropGhost(); g = null; }
  if (!g) {
    g = document.createElement('div');
    g.className = 'compare cmp-ghost';
    g.dataset.mode = old.dataset.mode || '';
    g.setAttribute('aria-hidden', 'true');
    g.step = step;
    g.append(old);
    box.after(g);
  }
  // a redraw inside the same step (Auto, the poses): the fade goes on from where it is, over the newest view
  const from = g.fading ? +getComputedStyle(g).opacity : 1;
  g.fading?.cancel();
  g.style.opacity = from;
  const view = box.querySelector('.cmp-view'), drawn = [...box.querySelectorAll('img[data-path]')].map((img) => img.decode().catch(() => {}));
  Promise.race([Promise.all(drawn), new Promise((r) => setTimeout(r, FADE_WAIT))]).then(() => {
    if (!g.isConnected || box.querySelector('.cmp-view') !== view) return; // another redraw took over
    measure(); // sized before it shows (a new pair starts on a stand-in frame until its photo is in)
    g.fading = g.animate([{ opacity: from }, { opacity: 0 }], { duration: FADE_MS * from, easing: 'ease-out', fill: 'forwards' });
    g.fading.onfinish = () => g.remove();
  });
  fadeTimer = setTimeout(() => g.remove(), FADE_WAIT + FADE_MS + 120); // also when no frame ever comes
}
// A jump of the view she asked for (Fit, 100%, a double-click) glides there instead; the wheel, a pinch and a drag stay
// direct. What rides on the photos (their names, Time Machine) glides with them, eased the same way to where they are
// going (paneRect); anything new on them waits unseen until the photos land (.waits, glideLanded).
// Ghost lines:
// faint 1 px lines left on the dark stage where the photos' edge had been while they moved, never repainted. Not
// seen again in a test copy or in her window on 2026-12-01 (60 fps lossless recordings: Draw-mode pans, zoom, Time
// Machine, Fit), so the fix takes away how they arise: while the photos move (her drag, her zoom, a glide), the view
// is on a layer of its own, so a move repaints nothing on the stage; MOVE_SETTLE ms after the last move it is drawn
// into the page again at full quality (a layer kept all the time can scale lace less cleanly when fitted).
const MOVE_SETTLE = 250;
function viewMoving(ms = MOVE_SETTLE) {
  box.classList.add('view-moving');
  clearTimeout(box.movingTimer);
  box.movingTimer = setTimeout(() => box.classList.remove('view-moving'), ms);
}
function glideLanded() {
  box.classList.remove('glide');
  for (const id of ['pane-heads', 'tm']) $(id).classList.remove('waits');
  renderPaneHeadsSoon(); renderTMSoon();
}
const endGlide = () => { if (box.classList.contains('glide')) { clearTimeout(box.glideTimer); glideLanded(); } };
function glide() {
  if (!motionOK()) return;
  box.classList.add('glide');
  viewMoving(MOTION.glide + MOVE_SETTLE);
  clearTimeout(box.glideTimer);
  box.glideTimer = setTimeout(glideLanded, MOTION.glide + 40);
}
// Where a pane of the view is (or is going) on screen, worked out from the view's own numbers: while the photos glide,
// the page reports where they are at that moment, not where they will land.
function paneRect(pane) {
  const c = App.compare, s = box.getBoundingClientRect(), k = c.scale || 1;
  const left = s.left + c.x + pane.offsetLeft * k, top = s.top + c.y + pane.offsetTop * k;
  const width = pane.offsetWidth * k, height = pane.offsetHeight * k;
  return { left, top, width, height, right: left + width, bottom: top + height };
}
// A new pair whose size is not known yet (its photo still coming in): what rides on the photos stays as it is and looks
// again at the next frame, so it never jumps to a made-up square frame for a moment (2026-12-01 recording: the names
// dropped 37 px for one frame at a photo step). Never longer than 400 ms: a photo not on this Mac still shows its name.
function frameUnknown(again) {
  if (App.compare.aw || !box.querySelector('.cmp-view')) { frameUnknown.since = 0; return false; }
  frameUnknown.since ||= performance.now();
  if (performance.now() - frameUnknown.since > 400) return false;
  onceSoon(again);
  return true;
}

function renderCompare() {
  const c = App.compare;
  endGlide(); // a new view lands at once (it has nothing to glide from), so what rides on it does too
  clearInterval(c.flick); c.flick = null; // the one timer this design can leak
  const { a: A, b: B } = pair();
  const old = box.querySelector('.cmp-view');
  if (old) old.dataset.mode = box.dataset.mode || '';
  $('compare-panel').hidden = !A && !B;
  if (!A && !B) { dropGhost(); box.innerHTML = ''; return; }
  const single = !A || !B, mode = single ? 'single' : c.mode;
  for (const b of $('compare-modes').children) {
    b.disabled = single;
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  }
  $('onion-control').hidden = mode !== 'onion';
  const aLabel = A && A === (Pair.peek || Pair.lock) ? olderLabel(A) : undefined;
  const panes = mode === 'single' ? pane('b', A || B)
    : mode === 'side' ? pane('a', A, aLabel) + pane('b', B)
    : mode === 'diff' ? pane('a dim', A, aLabel) + DIFF_PANE
    : pane('a', A, aLabel) + pane('b top', B) + (mode === 'swipe' ? DIVIDER : '');
  box.innerHTML = `<div class="cmp-view ${mode === 'side' ? 'side' : ''}">${panes}</div>`;
  box.dataset.mode = mode;
  fadeOutOld(old);
  if (!old && motionOK() && !stepIsRapid('item') && !stepIsRapid('photo')) animateOnce(box.querySelector('.cmp-view'), [{ opacity: 0 }, { opacity: 1 }], { ms: MOTION.mid, easing: 'ease-out' }); // the first photos come in
  for (const img of box.querySelectorAll('img[data-path]')) { img.onload = () => photoArrived(img); awaitPhoto(img); sharpen(img); }

  const top = box.querySelector('.cmp-pane.top');
  if (mode === 'onion') top.style.opacity = $('onion').value / 100;
  if (mode === 'flicker') c.flick = setInterval(() => { top.style.visibility = top.style.visibility === 'hidden' ? '' : 'hidden'; }, 550);
  measure();
  if (mode === 'diff') showDiff(); else diffSummary();
  if (typeof paintAdjust === 'function') paintAdjust(); // the left photo as she lined it up (panes.js)
}

// The frame is the left photo's real pixel size (A, or the lone photo). Until the full photo is in,
// its stand-in gives the shape, which is all a fitted view needs.
function sizeOf(img) {
  const full = fullOf(img.dataset.path);
  return full ? [full.naturalWidth, full.naturalHeight, true] : img.naturalWidth ? [img.naturalWidth, img.naturalHeight, false] : null;
}
function measure() {
  const c = App.compare, [ref, other] = box.querySelectorAll('img[data-path]');
  const a = ref && sizeOf(ref), b = other && sizeOf(other);
  if (a && (a[2] || !c.sized)) {
    if ((c.aw && c.aw !== a[0]) || (c.ah && c.ah !== a[1])) endGlide(); // a new frame size lands with its scale, never eased against the old one
    // Zoomed in while the frame changes size (the stand-in becomes the full photo, or the left photo was
    // swapped for one with other pixel sizes): what's on screen stays put.
    if (!c.fitted && c.aw && c.aw !== a[0]) c.scale *= c.aw / a[0];
    [c.aw, c.ah, c.sized] = a;
  }
  if (b) [c.bw, c.bh] = b;
  // A B of a different shape (a reference crop vs a delivered frame) is letterboxed inside the shared frame,
  // never stretched to it: side by side, and in Slider, See-through and Blink too. Differences still matches B to A's size, as its summary says.
  box.querySelector('.cmp-view')?.classList.toggle('fit-b', box.dataset.mode !== 'diff' && !!(c.aw && c.bw) && Math.abs(c.bw / c.bh - c.aw / c.ah) > 0.02);
  sizeCompare();
  paintInk(); // the drawings on these photos (draw.js)
}

function paintSplit() {
  const c = App.compare;
  const top = box.querySelector('.cmp-pane.top'), div = box.querySelector('.cmp-divider');
  if (!top || !div) return;
  top.style.clipPath = `inset(0 0 0 ${c.split * 100}%)`;
  div.style.left = `${c.split * 100}%`;
  div.setAttribute('aria-valuenow', Math.round(c.split * 100));
}

// `byHand`: her own drag or zoom moved the view. Then only where things sit changes, never what they say, so each move
// costs next to nothing (review 2026-12-01: Time Machine's timeline of 77 versions was built again every frame, 9 ms).
function sizeCompare(byHand = false) {
  const view = box.querySelector('.cmp-view');
  if (!view) return;
  const c = App.compare;
  const w = c.aw || 1000, h = c.ah || 1000; // never 0
  const side = box.dataset.mode === 'side';
  const r = box.getBoundingClientRect();
  const viewW = side ? 2 * w + 12 : w;
  // fitted above the floating tools, so they never sit on the photos; the fitted size is kept even when moved about
  // (Time Machine's older versions stay above a photo at that size: history.js)
  if (!byHand || c.tmTop == null) c.tmTop = typeof tmRoom === 'function' ? tmRoom() : 0; // Time Machine on: the older versions rise above the photos
  const top = c.tmTop;
  const room = Math.max(r.height - stageRoom() - top, 40);
  c.fitScale = Math.min(r.width / viewW, room / h) * 0.97;
  if (c.fitted) {
    c.scale = c.fitScale;
    c.x = (r.width - viewW * c.scale) / 2;
    c.y = top + (room - h * c.scale) / 2;
  }
  view.style.width = `${viewW}px`;
  view.style.height = `${h}px`;
  view.style.setProperty('--w', `${w}px`);
  view.style.transform = `translate(${c.x}px,${c.y}px) scale(${c.scale})`;
  view.style.setProperty('--inv', 1 / c.scale); // the photo labels undo the zoom, so they stay readable
  paintSplit();
  // what rides on the photos moves in this same frame, to where they are going: the photos' names (panes.js) and Time
  // Machine on the photo on the right (history.js; what it says is checked a frame later)
  if (typeof renderPaneHeads === 'function') renderPaneHeads(byHand);
  if (typeof placeTM === 'function') { placeTM(); if (!byHand) renderTMSoon(); }
}
// The stage changing size (the dock tucked or back, the card's text growing, the window) refits the photos: they glide
// to their new size instead of jumping (2026-12-01 recording: ⌘3 moved them in one frame).
function stageResized() { if (App.compare.fitted && box.querySelector('.cmp-view') && !document.body.dataset.drag && !stepIsRapid('item') && !stepIsRapid('photo')) glide(); sizeCompare(); }
new ResizeObserver(stageResized).observe(box);

// Zoom to `scale`, keeping the point under the pointer (or the middle) where it is.
function zoomTo(scale, at, byHand = false) {
  const c = App.compare, r = box.getBoundingClientRect();
  if (!(c.scale > 0)) return fitCompare(); // a stage with no room yet has no scale to zoom from
  const cx = at ? at.clientX - r.left : r.width / 2, cy = at ? at.clientY - r.top : r.height / 2;
  const k = scale / c.scale;
  c.x = cx - (cx - c.x) * k;
  c.y = cy - (cy - c.y) * k;
  c.scale = scale; c.fitted = false;
  sizeCompare(byHand);
}
const fitCompare = () => { App.compare.fitted = true; sizeCompare(); };

$('compare-modes').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (!b || b.disabled) return;
  App.compare.mode = b.dataset.mode;
  App.compare.fitted = true; // side changes the frame width, so every mode click re-fits
  renderCompare();
});
$('onion').addEventListener('input', (e) => {
  const top = box.querySelector('.cmp-pane.top');
  if (top && box.dataset.mode === 'onion') top.style.opacity = e.target.value / 100;
});
$('cmp-fit').addEventListener('click', () => { glide(); fitCompare(); });
$('cmp-actual').addEventListener('click', () => { glide(); zoomTo(1); });
// Double-click: real pixels at that spot, and back to the whole photo.
box.addEventListener('dblclick', (e) => {
  if (Ink.on || adjusting() || e.target.closest('.cmp-divider') || !box.querySelector('.cmp-view')) return;
  glide();
  if (App.compare.fitted) zoomTo(1, e); else fitCompare();
});
// (also called by Time Machine's stack when a zoom runs on under the pointer: history.js)
function wheelZoom(e) {
  e.preventDefault();
  box.lastWheel = performance.now();
  endGlide(); // her own zoom is never eased
  viewMoving();
  if (!box.querySelector('.cmp-view')) return;
  const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
  if (adjusting()) return adjustZoom(k, e); // lining up the left photo: it zooms alone (panes.js)
  zoomTo(clamp(App.compare.scale * k, 0.02, 16), e, true);
}
box.addEventListener('wheel', wheelZoom, { passive: false });

const pts = new Map();
let drag = null;
function setSplit(e) {
  const r = box.querySelector('.cmp-view').getBoundingClientRect();
  App.compare.split = clamp((e.clientX - r.left) / r.width, 0, 1);
  paintSplit();
}
box.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !box.querySelector('.cmp-view')) return;
  endGlide(); // nor her own drag
  try { box.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  // Draw mode: a drag that starts on a photo is a pen line; otherwise the slider line, or moving the view.
  drag = adjusting() ? 'adjust' : inkStart(e) ? 'ink' : e.target.closest('.cmp-divider') || (box.dataset.mode === 'swipe' && e.shiftKey) ? 'split' : 'pan';
  if (drag === 'split') setSplit(e);
});
box.addEventListener('pointermove', (e) => {
  const p = pts.get(e.pointerId);
  if (!p) return;
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (drag === 'ink') return inkMove(e);
  if (drag === 'split') return setSplit(e);
  if (drag === 'adjust') { viewMoving(); return adjustMove(e.clientX - p[0], e.clientY - p[1]); }
  const c = App.compare;
  c.x += e.clientX - p[0]; c.y += e.clientY - p[1]; c.fitted = false;
  viewMoving();
  sizeCompare(true);
});
const release = (e) => {
  pts.delete(e.pointerId);
  if (pts.size) return;
  if (drag === 'ink') inkEnd();
  drag = null;
};
box.addEventListener('pointerup', release);
box.addEventListener('pointercancel', release);
// The arrow keys no longer move the Slider's line (2026-11-18): ← and → step one photo at a time (main.js).
