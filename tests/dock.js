// Test: the dock (the photo drawer) moves and tucks away. Drags it by its top bar to float it, moves it again, lets go
// at the bottom edge of the window (tucked: the PHOTOS bar across the bottom shows), brings it back with the bar, docks it
// with a double-click, tucks it with its own button and ⌘3, and drops it back on its usual place. Ends on the usual
// layout with nothing saved.
// Pass: every value true, errs [].
select(`job:${urgentJob().id}`);
const errs = []; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pe = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1 }));
const dragTo = (el, path) => { const r = el.getBoundingClientRect(), x0 = r.left + r.width / 2, y0 = r.top + r.height / 2; let [x, y] = [x0, y0];
  pe('pointerdown', el, x0, y0);
  for (const [x1, y1] of path) { for (let i = 1; i <= 5; i++) pe('pointermove', document.body, x + (x1 - x) * i / 5, y + (y1 - y) * i / 5); [x, y] = [x1, y1]; }
  pe('pointerup', document.body, x, y); };
const out = {}, dock = $('drawer'), grip = dock.querySelector('.dock-grip'), pop = $('dock-pop'), shown = (el) => getComputedStyle(el).display !== 'none';
resetLayout();
if (dock.hidden) { $('items').querySelector('.item')?.click(); await wait(600); }
const home = () => dock.parentElement === panelEl('viewer') && !appEl.classList.contains('dock-float') && getComputedStyle(dock).position !== 'fixed';
out.startsDocked = !dock.hidden && home() && !shown(pop) && dock.offsetHeight > 100;
// 1. drag it by its bar to the middle of the window: it floats there, and that is saved
dragTo(grip, [[innerWidth / 2, 200]]);
let r = dock.getBoundingClientRect();
out.floats = dock.parentElement === appEl && getComputedStyle(dock).position === 'fixed' && r.top > 150 && r.top < 230 && r.right <= innerWidth && shown(dock);
out.floatSaved = typeof JSON.parse(localStorage.getItem(LAYOUT_KEY)).float?.x === 'number';
out.stageGrew = !shown($('split-drawer'));
// 2. move it again; it stays inside the window however far it is dragged
const left1 = r.left;
dragTo(grip, [[5, 5]]); r = dock.getBoundingClientRect();
out.movedAgain = r.left < left1 && r.left >= 8 && r.top >= 8;
// 3. let go at the bottom edge of the window: tucked away, the arrow row shows, and a copy flies into it and is gone
const before = JSON.stringify(Layout.float);
dragTo(grip, [[innerWidth / 2, innerHeight / 2], [innerWidth / 2, innerHeight - 10]]);
out.tucked = appEl.classList.contains('drawer-shut') && !shown(dock) && shown(pop) && JSON.stringify(Layout.float) === before;
// tucked = a bar across the whole product column that reads PHOTOS along its length (2026-11-23)
const pr = pop.getBoundingClientRect(), vr = panelEl('viewer').getBoundingClientRect();
out.barAcross = pr.left - vr.left < 12 && vr.right - pr.right < 12 && pop.querySelectorAll('span').length === 5 && /photos/i.test(pop.textContent);
out.zonesGone = $('dock-zone').hidden && $('dock-home').hidden;
await wait(500); out.copyGone = !document.querySelector('.dock-ghost');
// 4. the arrow brings it back where it was
pop.click(); out.backAtOnce = shown(dock) && !shown(pop) && dock.parentElement === appEl;
await wait(450); r = dock.getBoundingClientRect(); // measured once it has flown out of the arrow
out.back = r.left >= 8 && r.top >= 8 && r.width > 200;
// 5. double-click the bar: docked again
dock.querySelector('.drawer-head').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
out.dockedAgain = home() && Layout.float === null && shown($('split-drawer'));
// 6. its own button tucks it, ⌘3 (the View menu) brings it back
$('dock-tuck').click(); out.tuckButton = !shown(dock) && shown(pop);
toggleColumn('drawer'); out.menuBack = shown(dock) && home();
// 7. dragged out and dropped on its usual place, it docks
await wait(450);
const h = panelEl('viewer').getBoundingClientRect();
dragTo(grip, [[innerWidth / 2, 240], [h.left + h.width / 2, h.bottom - 40]]);
out.droppedHome = home() && Layout.float === null;
// 8. Big view hides it without changing where it lives
dragTo(grip, [[innerWidth / 2, 200]]); setBigView(true); out.bigHides = !shown(dock) && !shown(pop); setBigView(false); out.afterBig = shown(dock) && dock.parentElement === appEl;
resetLayout(); localStorage.removeItem(LAYOUT_KEY);
out.reset = home(); out.errs = errs;
return JSON.stringify(out);
