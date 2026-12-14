'use strict';
// QA Studio page, part 15 of 20: drawing on a photo, to show where something is wrong.
//
// Draw (the pencil on the stage, or D) turns the pointer into a pen: drag on a photo to draw on it,
// in red, yellow, green or purple. Scrolling still zooms; hold Space to move the photo. Undo takes back the
// last line, Clear wipes the photos on screen (asked twice), Done (or Esc) goes back to looking.
// A drawing belongs to its photo: it shows whenever that photo is on the stage, the photo gets a
// "drawn on" mark in the drawer, and it is kept in data/drawings/ (iCloud, both Macs) as the lines
// plus a marked-up copy of the photo, which is what a Claude session reads (qa_show.py marks; an
// answer to a card carries the marked-up copies of the photos that were on screen).
// Lines are stored as fractions of the photo (0..1), so they sit right at any size or zoom.

const INK_COLOURS = [['Red', '#ff3b30'], ['Yellow', '#ffd60a'], ['Green', '#30d158'], ['Purple', '#bf5af2']]; // a line drawn in white before stays white
const INK_COLOUR = /^#[0-9a-f]{6}$/i;
const MARKED_SIZE = 2400;   // longest side of the marked-up copy
const Ink = {
  on: false, space: false, hidden: false, fingers: 0, colour: INK_COLOURS[0][1], // hidden: the ⊘ in the Draw tools width: 1.5, // width: the pen's thickness, 1.5 = the usual
  byPath: new Map(),  // photo path -> { strokes: [{ c, pts: [[x, y], ...] }], marked: '<the marked-up copy>' }
  earlier: new Map(), // photo path -> drawings made on an earlier version of the file at that path: [{ strokes, marked, at, m }]
  dirty: new Set(),   // photos whose drawing still has to be written
  order: [],          // photo paths in the order lines were drawn this session, for Undo
  stroke: null,       // the line being drawn: { path, img, pts }
};
const strokesOf = (path) => Ink.byPath.get(path)?.strokes || [];
const inkOf = (path) => Ink.byPath.get(path) || Ink.byPath.set(path, { strokes: [], marked: '' }).get(path);
const markedCopies = (paths) => paths.map((p) => (strokesOf(p).length ? Ink.byPath.get(p).marked : '')).filter(Boolean);

// ---------- where the photo sits inside its pane ----------
// Normally it fills the pane; side by side, a photo of another shape is letterboxed.
function photoBox(img) {
  const pane = img.parentElement, W = pane.offsetWidth, H = pane.offsetHeight;
  if (!img.naturalWidth || getComputedStyle(img).objectFit !== 'contain') return { x: 0, y: 0, w: W, h: H, W, H };
  const k = Math.min(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h, W, H };
}
const penWidth = (s) => clamp(+s.w || 1.5, 0.5, 6); // older lines have no thickness: the usual one
const lineOf = (pts, b) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(b.x + x * b.w).toFixed(1)} ${(b.y + y * b.h).toFixed(1)}`).join('');

// Draws every line on the photos that are on the stage. compare.js calls it whenever the stage is laid out.
function paintInk() {
  for (const img of box.querySelectorAll('img[data-path]')) {
    const pane = img.parentElement, b = photoBox(img);
    let svg = pane.querySelector('.ink');
    if (!svg) { pane.insertAdjacentHTML('beforeend', '<svg class="ink"></svg>'); svg = pane.querySelector('.ink'); }
    svg.setAttribute('viewBox', `0 0 ${b.W} ${b.H}`);
    svg.style.display = Ink.hidden ? 'none' : '';
    svg.innerHTML = strokesOf(img.dataset.path).map((s) => `<path stroke="${INK_COLOUR.test(s.c) ? s.c : INK_COLOURS[0][1]}"
      style="stroke-width:calc(${(2.1 * penWidth(s)).toFixed(2)}px * var(--inv, 1))" d="${lineOf(s.pts, b)}"/>`).join('');
  }
}
// The drawer marks photos that have been drawn on.
function markDrawn() {
  for (const fig of $('drawer-body').querySelectorAll('.photo')) {
    const has = strokesOf(fig.dataset.path).length > 0, mark = fig.querySelector('.drawn-mark');
    if (has && !mark) fig.querySelector('.edits-btn, figcaption').insertAdjacentHTML('beforebegin', '<span class="drawn-mark">drawn on</span>'); // where dock.js puts it: before +N
    if (!has) mark?.remove();
  }
}

// ---------- the pen (compare.js hands it the stage's pointer) ----------
function inkStart(e) {
  if (!Ink.on || Ink.space || Ink.fingers >= 3) return false; // three fingers: a drag that moves the photo, never a line
  if (Ink.hidden) setInkHidden(false); // a new line shows the drawings again
  const img = e.target.closest('.cmp-pane')?.querySelector('img[data-path]'); // the photo under the pointer
  if (!img) return false; // off the photos: the drag moves the view as usual
  const path = img.dataset.path, line = { c: Ink.colour, w: Ink.width, pts: [] };
  inkOf(path).strokes.push(line);
  Ink.order.push(path);
  Ink.stroke = { path, img, pts: line.pts };
  $('stage-hint').textContent = '';
  inkMove(e);
  return true;
}
function inkMove(e) {
  const { img, pts } = Ink.stroke, pane = img.parentElement, b = photoBox(img), r = pane.getBoundingClientRect();
  const x = clamp(((e.clientX - r.left) / r.width * b.W - b.x) / b.w, 0, 1), y = clamp(((e.clientY - r.top) / r.height * b.H - b.y) / b.h, 0, 1);
  const last = pts.at(-1);
  if (last && Math.hypot((x - last[0]) * r.width, (y - last[1]) * r.height) < 1.5) return; // closer than a pixel and a half: same spot
  pts.push([+x.toFixed(4), +y.toFixed(4)]);
  paintInk();
}
function inkEnd() {
  const { path, pts } = Ink.stroke;
  Ink.stroke = null;
  if (pts.length === 1) pts.push([...pts[0]]); // a tap leaves a dot
  inkChanged(path);
}
function inkChanged(path) {
  Ink.dirty.add(path);
  saveInkSoon();
  paintInk(); markDrawn();
}
function inkUndo() {
  const path = Ink.order.pop();
  if (!path) return toast('Nothing to undo');
  inkOf(path).strokes.pop();
  inkChanged(path);
}
function inkClear() {
  for (const path of new Set([leftShown(), Pair.right].filter(Boolean))) {
    if (!strokesOf(path).length) continue;
    inkOf(path).strokes.length = 0;
    Ink.order = Ink.order.filter((p) => p !== path);
    inkChanged(path);
  }
}

// ---------- keeping drawings ----------
// The marked-up copy: the photo with the lines on it, as a JPEG (base64), for Claude to look at.
async function markedUp(path) {
  const img = await loadFull(path);
  const k = Math.min(1, MARKED_SIZE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, c.width, c.height);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const s of strokesOf(path)) {
    ctx.lineWidth = Math.max(2, 0.003 * penWidth(s) * Math.max(c.width, c.height));
    ctx.strokeStyle = INK_COLOUR.test(s.c) ? s.c : INK_COLOURS[0][1];
    ctx.beginPath();
    s.pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * c.width, y * c.height));
    ctx.stroke();
  }
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
async function saveInk(path) {
  Ink.dirty.delete(path);
  const strokes = strokesOf(path);
  let jpeg = '';
  if (strokes.length) { try { jpeg = await markedUp(path); } catch { /* the photo won't load: the lines are still kept */ } }
  try {
    const r = await api('inkSave', { path, strokes: JSON.stringify(strokes), jpeg });
    inkOf(path).marked = r.marked || '';
  } catch (e) { Ink.dirty.add(path); showError(e); }
}
// Everything drawn and not yet written goes out now (also before quitting, and before an answer to Claude).
const flushInk = () => Promise.all([...Ink.dirty].map(saveInk));
const saveInkSoon = debounce(flushInk, 1200);
// Drawings from disk: at launch and when the app comes back to the front (the other Mac may have drawn).
// A drawing belongs to the VERSION of the photo it was drawn on. A drawing remembers the
// file's time (m) since then; older ones only when they were saved (at). When the file at that path is newer, a new
// picture was saved under the same name: the lines leave it. They go to the old copy of the file when one is in the
// catalogue with the same name and time (a session kept it in Alternatives), else they are kept as a drawing on an
// earlier version ("<path>#<version>"), shown on that photo's note line with the marked-up copy one click away.
const replacedSince = (d, f) => !!f && (d.m ? Math.abs(f.m - d.m) > 1 : f.m > (d.at || 0) + 2);
// One look at a time: two at once (a rescan and the window coming forward) would both move the same drawing.
let inkQueue = Promise.resolve();
const loadInk = () => (inkQueue = inkQueue.then(loadInkNow, loadInkNow));
async function loadInkNow() {
  if (!native) return;
  let saved;
  try { saved = JSON.parse(await api('inkList')); } catch { return; }
  Ink.earlier = new Map();
  const live = saved.filter((d) => typeof d.path === 'string' && Array.isArray(d.strokes) && !d.path.includes('#'));
  let known = {};
  try { known = JSON.parse(await api('photoInfo', { paths: live.map((d) => d.path) })).known || {}; } catch { /* an older Mac side: as before */ }
  const fileOf = (p) => Catalog.byPath.get(p) || (known[p] && { p, m: known[p].m });
  const moves = [];
  for (const d of saved) {
    if (typeof d.path !== 'string' || !Array.isArray(d.strokes) || Ink.dirty.has(d.path) || Ink.stroke?.path === d.path) continue;
    const rec = { strokes: d.strokes.filter((s) => Array.isArray(s?.pts)), marked: d.marked || '', at: d.at || 0, m: d.m || 0 };
    const real = d.path.split('#')[0];
    if (real !== d.path) { (Ink.earlier.get(real) || Ink.earlier.set(real, []).get(real)).push(rec); continue; }
    if (!replacedSince(d, fileOf(d.path))) { Ink.byPath.set(d.path, rec); continue; }
    moves.push({ d, rec });
  }
  // the file was replaced after she drew on it: the lines go with the old picture (the copy kept under the same name and time)
  // a kept copy is almost always the same product's (its Alternatives folder): when that product's photos are in the page,
  // they are looked through, as before; otherwise the Mac side, which holds every photo, is asked
  const inPage = (d) => Catalog.bySku.get(ownerOf(d.path))?.loaded;
  const pageCopy = (d) => [...Catalog.byPath.values()].find((f) => f.p !== d.path && base(f.p) === base(d.path) && Math.abs(f.m - d.m) <= 1)?.p || '';
  let asked = [];
  const askFor = moves.filter(({ d }) => d.m && !inPage(d));
  if (askFor.length) {
    try { asked = JSON.parse(await api('photoInfo', { paths: [], copies: askFor.map(({ d }) => ({ name: base(d.path), m: d.m || 0, not: d.path })) })).copies || []; } catch { asked = []; }
  }
  const copies = moves.map(({ d }) => (!d.m ? '' : inPage(d) ? pageCopy(d) : asked[askFor.findIndex((x) => x.d === d)] || ''));
  for (const [i, { d, rec }] of moves.entries()) {
    Ink.byPath.delete(d.path);
    const copy = d.m ? copies[i] : '';
    const to = copy || `${d.path}#${Math.round(d.m || d.at || 0)}`;
    try { rec.marked = (await api('inkMove', { from: d.path, to })).marked || ''; } catch { continue; } // an older app: try again after Update
    if (Ink.dirty.has(d.path)) continue; // she is drawing on the new picture right now: its own drawing, not this one
    if (copy) Ink.byPath.set(copy, rec); else (Ink.earlier.get(d.path) || Ink.earlier.set(d.path, []).get(d.path)).push(rec);
  }
  paintInk(); markDrawn();
  if (typeof renderNoteBar === 'function') renderNoteBar();
}
addEventListener('focus', loadInk);

// ---------- the Draw tools on the stage ----------
function setInkHidden(on) {
  Ink.hidden = on;
  $('draw-hide').setAttribute('aria-pressed', String(on));
  $('draw-hide').title = on ? 'Show the drawings again' : 'Hide the drawings (click again to show them)';
  paintInk();
}
function setDrawing(on) {
  if (typeof renderTMSoon === 'function') renderTMSoon(); // the history controls rest while drawing
  if (on && !box.querySelector('img[data-path]')) return;
  if (on && typeof adjusting === 'function' && adjusting()) endAdjust(true); // lining up ends; the drawing follows the photo as lined up
  // Blink and Differences have no steady photo to draw on: drawing happens side by side.
  if (on && ['flicker', 'diff'].includes(box.dataset.mode)) document.querySelector('#compare-modes [data-mode=side]').click();
  Ink.on = on;
  $('view-tools').hidden = on;
  $('draw-tools').hidden = !on;
  box.classList.toggle('drawing', on);
  $('stage-hint').textContent = on ? 'Draw on a photo to show what you mean · scroll to zoom · hold Space to move it' : '';
  disarmClear();
  if (typeof renderPaneHeadsSoon === 'function') renderPaneHeadsSoon(); // the left photo's name is no button while drawing
}
$('draw-tools').insertAdjacentHTML('afterbegin', INK_COLOURS.map(([name, c], i) =>
  `<button class="swatch" data-colour="${c}" aria-pressed="${i === 0}" title="${name}" aria-label="${name} pen"><i style="background:${c}"></i></button>`).join(''));
const disarmClear = () => { $('draw-clear').textContent = 'Clear'; delete $('draw-clear').dataset.armed; };
$('pen-size').addEventListener('input', (e) => { Ink.width = +e.target.value; });
$('draw-on').addEventListener('click', () => setDrawing(true));
$('draw-tools').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.colour) {
    Ink.colour = b.dataset.colour;
    for (const s of $('draw-tools').querySelectorAll('.swatch')) s.setAttribute('aria-pressed', String(s === b));
  }
  if (b.id === 'draw-undo') inkUndo();
  if (b.id === 'draw-done') setDrawing(false);
  if (b.id === 'draw-hide') setInkHidden(!Ink.hidden);
  if (b.id === 'draw-clear') { // asked twice: there is no getting a cleared drawing back
    if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Clear it all?'; setTimeout(disarmClear, 3000); return; }
    inkClear(); disarmClear();
  } else disarmClear();
});
// While drawing: Space held = move the photo instead of drawing. Taking back the last line is ⌘Z (the Edit menu asks
// menuUndo, below; mac/main.swift undoAny) or the Undo button, never a plain Z.
addEventListener('keydown', (e) => {
  if (!Ink.on || e.target.closest?.('input,textarea,select')) return;
  if (e.key === ' ') { Ink.space = true; box.classList.remove('drawing'); e.preventDefault(); }
});
addEventListener('keyup', (e) => {
  if (e.key === ' ' && Ink.space) { Ink.space = false; box.classList.toggle('drawing', Ink.on); }
});
// ⌘Z: the Edit menu's Undo asks here first. While drawing it
// takes back the last line (true); otherwise false, and the Mac side does the usual undo (in a text box).
function menuUndo() { if (!Ink.on) return false; inkUndo(); return true; }
