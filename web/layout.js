'use strict';
// QA Studio page, part 3 of 20: the layout, arranged by hand.
//   · ⌘1 / ⌘2 / ⌘3 (View menu) hide or show the lists, the products, the photo strip
//   · drag the line between two columns to resize; let go of a column that is very narrow and it
//     folds away, leaving a rail to click (double-click a line for the usual size)
//   · drag a column's handle (the small bar at its top) to move the column
//   · drag the top edge of the photo drawer: short, it is one row of photos that grows with it;
//     tall, a grid whose slider sets the photo size
//   · drag the photo drawer (the dock) by its top bar: it floats anywhere; let go at the bottom edge of the window
//     and it tucks away, leaving a row with an up arrow that brings it back
//   · Big view: the photos get the whole window
// Kept per Mac (localStorage), not in the shared jobs file: each screen has its own shape.

const PANELS = ['jobs', 'products', 'viewer'];
const PANEL_WORD = { jobs: 'the lists', products: 'the products' };
const LAYOUT_KEY = 'qa.layout.1';
const SIZE = { // usual, smallest, largest (px)
  jobs: [212, 132, 520], products: [300, 180, 760], drawer: [232, 150, 2000], thumb: [104, 72, 240],
};
const FOLD_COLUMN = 90;   // a column let go narrower than this folds away
const FOLD_DRAWER = 64;   // same for the photo drawer: only its tabs stay
const GRID_FROM = 330;    // a drawer shorter than this is one row of photos that grows with it; taller, a grid
const VIEWER_MIN = 380;   // the product column always keeps this much width
const VIEWER_CHROME = 330; // and this much height for its header, the photos and the note
const NARROW = 1100;      // in a window narrower than this the jobs fold away until she opens them
const RAILS = 24;         // room the lines and rails take

const usualLayout = () => ({ order: [...PANELS], w: { jobs: SIZE.jobs[0], products: SIZE.products[0] }, drawer: SIZE.drawer[0], drawerSmall: 0, thumb: SIZE.thumb[0], shut: {}, float: null });
function loadLayout() {
  const l = usualLayout();
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}');
    if (saved.order?.length === PANELS.length && PANELS.every((p) => saved.order.includes(p))) l.order = saved.order;
    Object.assign(l.w, saved.w);
    Object.assign(l.shut, saved.shut);
    l.drawer = saved.drawer || l.drawer;
    l.drawerSmall = saved.drawerSmall || 0;
    l.thumb = saved.thumb || l.thumb;
    if (typeof saved.float?.x === 'number' && typeof saved.float?.y === 'number') l.float = { x: saved.float.x, y: saved.float.y };
  } catch { /* nothing saved, or unreadable: the usual layout */ }
  return l;
}
function saveLayout() {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(Layout)); } catch { /* not kept this time; still works */ }
}

const Layout = loadLayout();   // shut[name]: true / false as she left it; unset = decide by the window's width. float: where the dock floats ({ x, y }), null = docked
let bigView = false;      // not saved: the app always opens with its columns
const appEl = $('app'), splits = [...appEl.querySelectorAll('.split')];
const panelEl = (name) => $(`p-${name}`);
const isShut = (name) => name !== 'viewer' && (bigView || (Layout.shut[name] ?? (name === 'jobs' && innerWidth < NARROW)));
const sized = (name, v) => clamp(v, SIZE[name][1], SIZE[name][2]);

let placedOrder = '';
function applyLayout() {
  if (placedOrder !== Layout.order.join()) { // the columns are only moved when the order really changed
    placedOrder = Layout.order.join();
    Layout.order.forEach((name, i) => appEl.append(panelEl(name), ...(splits[i] ? [splits[i]] : [])));
  }
  // Each line sizes the column on its far side from the product.
  const viewerAt = Layout.order.indexOf('viewer');
  splits.forEach((s, i) => {
    const name = Layout.order[i < viewerAt ? i : i + 1];
    s.dataset.for = name;
    s.dataset.grow = i < viewerAt ? 1 : -1;
    s.classList.toggle('shut', isShut(name));
    s.title = isShut(name) ? `Show ${PANEL_WORD[name]}` : 'Drag to resize · double-click for the usual size';
  });
  // When the window is too narrow for everything, the side columns give way before the product does.
  const w = { jobs: sized('jobs', Layout.w.jobs), products: sized('products', Layout.w.products) };
  let over = ['products', 'jobs'].reduce((sum, n) => sum + (isShut(n) ? 0 : w[n]), VIEWER_MIN + RAILS) - innerWidth;
  for (const n of ['products', 'jobs']) {
    if (over <= 0 || isShut(n)) continue;
    const give = Math.min(over, w[n] - SIZE[n][1]);
    w[n] -= give; over -= give;
  }
  for (const n of ['jobs', 'products']) {
    appEl.style.setProperty(`--w-${n}`, `${w[n]}px`);
    appEl.classList.toggle(`${n}-shut`, isShut(n));
  }
  if (appEl.classList.contains('drawer-shut') !== isShut('drawer') && typeof openCard === 'function' && openCard()) { // the card's photo strip follows the dock
    if (typingIn('desk-banner')) cardNoteStale = true; else setTimeout(renderCardNote); // (while she types, once she leaves the box: card.js)
  }
  appEl.classList.toggle('drawer-shut', isShut('drawer'));
  appEl.classList.toggle('big', bigView);
  const drawerHeight = clamp(dockSize(), SIZE.drawer[1], Math.max(SIZE.drawer[1], innerHeight - VIEWER_CHROME));
  appEl.style.setProperty('--h-drawer', `${drawerHeight}px`);
  appEl.classList.toggle('strip', drawerHeight < GRID_FROM);
  appEl.style.setProperty('--thumb', `${Layout.thumb}px`);
  placeDock();
  $('big-view').setAttribute('aria-pressed', String(bigView));
}

// While something is dragged the layout is worked out once per frame, however many times the pointer
// moved in between; letting go applies it at once, so what is saved is what is on screen.
let layoutFrame = 0;
function layoutSoon() {
  if (!layoutFrame) layoutFrame = requestAnimationFrame(() => { layoutFrame = 0; applyLayout(); });
}

// These change the layout at once and then morph from the old look to the new (smoothly, core.js); dragging a line
// or the dock stays direct.
function setBigView(on) { bigView = on; smoothly(applyLayout); }
// Hide or show a column (or the photo strip) without dragging: the View menu, ⌘1 / ⌘2 / ⌘3.
function toggleColumn(name) {
  if (bigView) bigView = false;
  if (name === 'drawer') return tuckDock(!isShut('drawer'));
  Layout.shut[name] = !isShut(name);
  saveLayout(); smoothly(applyLayout);
}
function resetLayout() {
  Object.assign(Layout, usualLayout());
  bigView = false;
  $('thumb-size').value = Layout.thumb;
  saveLayout(); smoothly(applyLayout);
}
const openDrawer = () => tuckDock(false);

// ---------- the line between two columns ----------
appEl.addEventListener('pointerdown', (e) => {
  const line = e.target.closest('.split');
  if (!line || e.button !== 0) return;
  e.preventDefault();
  const name = line.dataset.for, grow = +line.dataset.grow, other = name === 'jobs' ? 'products' : 'jobs';
  const x0 = e.clientX, w0 = isShut(name) ? 0 : panelEl(name).offsetWidth;
  const room = innerWidth - VIEWER_MIN - RAILS - (isShut(other) ? 0 : panelEl(other).offsetWidth);
  let moved = false;
  dragCursor('col-resize');
  line.classList.add('live');
  trackDrag({
    move(ev) {
      if (!moved && Math.abs(ev.clientX - x0) < 4) return;
      moved = true;
      const w = w0 + (ev.clientX - x0) * grow;
      Layout.shut[name] = w < FOLD_COLUMN;
      // Folded away, it keeps the width it had, for when it comes back.
      Layout.w[name] = Layout.shut[name] ? w0 || Layout.w[name] : sized(name, Math.min(w, room));
      layoutSoon();
    },
    end() {
      line.classList.remove('live');
      if (!moved && isShut(name)) Layout.shut[name] = false; // a click on the rail brings the column back
      applyLayout(); saveLayout();
    },
  });
});
appEl.addEventListener('dblclick', (e) => {
  const name = e.target.closest('.split')?.dataset.for;
  if (!name) return;
  Layout.w[name] = SIZE[name][0];
  delete Layout.shut[name];
  applyLayout(); saveLayout();
});

// ---------- a column's handle: drag to move the column ----------
appEl.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('.grip');
  if (!grip || e.button !== 0) return;
  e.preventDefault();
  const panel = grip.closest('.panel'), name = panel.dataset.panel, x0 = e.clientX;
  let moved = false, before = ''; // the column it would land in front of ('' = after the last one)
  dragCursor('grabbing');
  trackDrag({
    move(ev) {
      if (!moved && Math.abs(ev.clientX - x0) < 6) return;
      moved = true;
      panel.classList.add('moving');
      const others = Layout.order.filter((n) => n !== name && !isShut(n)).map(panelEl);
      if (!others.length) return; // the only column showing has nowhere to go
      const next = others.find((el) => ev.clientX < el.getBoundingClientRect().left + el.offsetWidth / 2);
      before = next?.dataset.panel || '';
      dropLine('col', { left: (next ? next.getBoundingClientRect().left : others.at(-1).getBoundingClientRect().right) - 1 });
    },
    end() {
      panel.classList.remove('moving');
      dropLine(null);
      if (!moved) return;
      const order = Layout.order.filter((n) => n !== name);
      order.splice(before ? order.indexOf(before) : order.length, 0, name);
      Layout.order = order;
      applyLayout(); saveLayout();
    },
  });
});

// ---------- the photo drawer's top edge, and the size of its photos ----------
$('split-drawer').addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  const line = e.currentTarget, y0 = e.clientY, h0 = $('drawer').offsetHeight;
  dragCursor('row-resize');
  line.classList.add('live');
  trackDrag({
    move(ev) {
      const h = h0 - (ev.clientY - y0);
      Layout.shut.drawer = h < FOLD_DRAWER;
      if (!Layout.shut.drawer) setDockSize(sized('drawer', h));
      layoutSoon();
    },
    end() { line.classList.remove('live'); applyLayout(); saveLayout(); },
  });
});
$('split-drawer').addEventListener('dblclick', () => { if (compactOn()) Layout.drawerSmall = 0; else Layout.drawer = SIZE.drawer[0]; Layout.shut.drawer = false; applyLayout(); saveLayout(); });

const thumbSize = $('thumb-size');
Object.assign(thumbSize, { min: SIZE.thumb[1], max: SIZE.thumb[2], value: Layout.thumb });
thumbSize.addEventListener('input', () => { Layout.thumb = +thumbSize.value; appEl.style.setProperty('--thumb', `${Layout.thumb}px`); });
thumbSize.addEventListener('change', saveLayout);

// ---------- the dock: the photo drawer, docked, floating or tucked away ----------
//
//   docked   in the product column, under the photos (the usual place)
//   floating Layout.float = { x, y }: over the window, wherever she let go of it. A panel clips what is inside it, so a
//            floating dock sits beside the columns in the page, not inside the product column.
//   tucked   Layout.shut.drawer: gone, and the row with the up arrow shows at the bottom left of the product column
// Every change is made at once and saved; the motion is shown after it and nothing waits for it.
const dockEl = $('drawer'), DOCK_W = 560, TUCK_ZONE = 46, DOCK_MS = 300;
const dockFloats = () => !!Layout.float && !isShut('drawer');
function placeDock() {
  const floats = dockFloats(), host = floats ? appEl : panelEl('viewer');
  if (dockEl.parentElement !== host) { // moving it in the page would lose where its photos were scrolled to
    const body = $('drawer-body'), at = [body.scrollLeft, body.scrollTop];
    if (floats) appEl.append(dockEl); else $('split-drawer').after(dockEl);
    [body.scrollLeft, body.scrollTop] = at;
  }
  appEl.classList.toggle('dock-float', floats);
  if (!floats) return;
  const w = Math.min(DOCK_W, innerWidth - 16);
  appEl.style.setProperty('--dock-w', `${w}px`);
  appEl.style.setProperty('--dock-x', `${clamp(Layout.float.x, 8, Math.max(8, innerWidth - w - 8))}px`);
  appEl.style.setProperty('--dock-y', `${clamp(Layout.float.y, 8, Math.max(8, innerHeight - 56))}px`);
}
// The move that takes a box at `from` onto the box `to` (both as getBoundingClientRect gives them).
const dockToward = (from, to) => `translate(${Math.round(to.left - from.left)}px, ${Math.round(to.top - from.top)}px) scale(${(to.width / from.width).toFixed(3)}, ${(to.height / from.height).toFixed(3)})`;
// The dock goes to where it now is, from the box it was in.
function dockSettles(from, ms = 220) {
  if (calmMotion() || dockEl.hidden) return;
  const run = dockEl.animate([{ transformOrigin: '0 0', transform: dockToward(dockEl.getBoundingClientRect(), from) }, { transformOrigin: '0 0', transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.2,.7,.2,1)' });
  setTimeout(() => run.cancel(), ms + 60); // also when the window is in the background and the animation never runs
}
// Tuck the dock away (it flies into the arrow) or bring it back out of it.
function tuckDock(away) {
  if (!!Layout.shut.drawer === away && !bigView) return;
  const seen = !dockEl.hidden && !bigView && !calmMotion(), from = seen && away ? dockEl.getBoundingClientRect() : null;
  const copy = from && dockEl.cloneNode(true);
  Layout.shut.drawer = away;
  applyLayout(); saveLayout();
  if (!seen) return;
  const arrow = $('dock-pop').getBoundingClientRect();
  if (!away) {
    const to = dockEl.getBoundingClientRect();
    const run = dockEl.animate([{ transformOrigin: '0 0', transform: dockToward(to, arrow), opacity: 0.1 }, { transformOrigin: '0 0', transform: 'none', opacity: 1 }], { duration: DOCK_MS, easing: 'cubic-bezier(.2,.7,.2,1)' });
    setTimeout(() => run.cancel(), DOCK_MS + 60);
    return;
  }
  copy.removeAttribute('id');
  for (const el of copy.querySelectorAll('[id]')) el.removeAttribute('id');
  copy.classList.add('dock-ghost');
  Object.assign(copy.style, { position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  appEl.append(copy);
  copy.animate([{ transform: 'none', opacity: 1 }, { transform: dockToward(from, arrow), opacity: 0.1 }], { duration: DOCK_MS, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
  animateOnce($('dock-pop'), [{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }, { transform: 'scale(1)' }], { ms: 240, delay: DOCK_MS - 40 }); // (always ends: core.js)
  setTimeout(() => copy.remove(), DOCK_MS + 20);
}
$('dock-pop').addEventListener('click', () => tuckDock(false));
$('dock-tuck').addEventListener('click', () => tuckDock(true));
function dockHome() {
  if (!Layout.float) return;
  const from = dockEl.getBoundingClientRect();
  Layout.float = null;
  applyLayout(); saveLayout();
  dockSettles(from);
}
$('drawer-head').addEventListener('dblclick', (e) => { if (!e.target.closest('button, input')) dockHome(); });
$('drawer-head').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('button, input')) return;
  const box = dockEl.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, was = Layout.float, home = $('dock-home'), zone = $('dock-zone');
  const hold = (x0 - box.left) / box.width; // where along the bar she holds it: floating, the dock is narrower, and stays under the pointer
  let moved = false, over = ''; // 'tuck': over the bottom edge of the window; 'home': over its usual place
  trackDrag({
    move(ev) {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!moved) {
        moved = true;
        dragCursor('grabbing');
        appEl.classList.add('dock-moving');
        home.hidden = zone.hidden = false;
      }
      Layout.float = { x: ev.clientX - hold * Math.min(DOCK_W, innerWidth - 16), y: ev.clientY - (y0 - box.top) };
      const h = home.getBoundingClientRect();
      over = ev.clientY > innerHeight - TUCK_ZONE ? 'tuck' : ev.clientX >= h.left && ev.clientX <= h.right && ev.clientY >= h.top && ev.clientY <= h.bottom ? 'home' : '';
      zone.classList.toggle('hot', over === 'tuck');
      home.classList.toggle('hot', over === 'home');
      layoutSoon();
    },
    end() {
      if (!moved) return;
      appEl.classList.remove('dock-moving');
      home.hidden = zone.hidden = true;
      zone.classList.remove('hot'); home.classList.remove('hot');
      swallowClick();
      if (over === 'tuck') { Layout.float = was; return tuckDock(true); } // brought back, it is where it lived before this drag
      if (over === 'home') return dockHome();
      applyLayout(); saveLayout();
    },
  });
});

$('big-view').addEventListener('click', () => setBigView(!bigView));
addEventListener('resize', layoutSoon);

// ---------- compact (2026-11-30) ----------
// For small screens: the page takes less room, with no feature taken away.
// Compact = every part still there, smaller: the header on one line (viewer.js, card.js); the stage's tools and
// the reference strip lower and tighter, short words on the buttons (stageRoom in compare.js); a thinner note line; the dock's
// tabs, dates and captions smaller and the dock shorter, with a height of its own (Layout.drawerSmall, what she drags it
// to while compact; until then COMPACT_DOCK_LESS under her usual one). The class `compact` on the app. Her choice per Mac
// (the button at the end of the header, View › Compact Layout, ⌘4); until she makes one, a window shorter than
// SHORT_WINDOW (the MacBook Neo's) starts compact.
const COMPACT_KEY = 'qa.headSize', SHORT_WINDOW = 800, COMPACT_DOCK_LESS = 52;
const compactChoice = () => { try { return localStorage.getItem(COMPACT_KEY) || ''; } catch { return ''; } };
const compactOn = () => (compactChoice() ? compactChoice() === 'compact' : innerHeight < SHORT_WINDOW);
const dockSize = () => (compactOn() ? Layout.drawerSmall || Math.max(SIZE.drawer[1], Layout.drawer - COMPACT_DOCK_LESS) : Layout.drawer);
function setDockSize(h) { if (compactOn()) Layout.drawerSmall = h; else Layout.drawer = h; }
function paintCompact() {
  const on = compactOn();
  if (appEl.classList.contains('compact') === on) return;
  appEl.classList.toggle('compact', on);
  applyLayout();
  if (typeof compactChanged === 'function') compactChanged(); // the header's button, the stage (viewer.js)
}
function setCompact(on) {
  try { localStorage.setItem(COMPACT_KEY, on ? 'compact' : 'full'); } catch { /* the look still changes */ }
  paintCompact(); // (no morph: the stage's change of size makes the photos glide, compare.js stageResized)
  toast(on ? 'Compact: everything smaller, more room for the photos. ⌘4 undoes it' : 'Usual size. ⌘4 makes it compact');
}
addEventListener('resize', paintCompact);
appEl.classList.toggle('compact', compactOn());
applyLayout();
