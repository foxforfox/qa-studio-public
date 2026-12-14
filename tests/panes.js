// Test: the photos' names on the stage, dragging a dock photo onto a side, and lining the left photo up (2026-11-24).
// Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pe = (type, el, x, y, id = 9) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: id }));
const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
// a product, not being worked on now, with a reference, a photo of ours and at least two other photos of ours in the dock
let e = null;
for (const p of Catalog.newest) {
  // (not in a job: a job keeps its own photo on the right, which rightly gets an ✕; 2026-12-01 S9000001)
  if (Date.now() / 1000 - p.last < 3 * 3600 || taskFor(p.sku) || !defaultPair(p).left || !defaultPair(p).right) continue;
  if (p.files.filter((f) => f.kind === 'final' || f.kind === 'work').length > 3) { e = p; break; }
}
select('all'); openItem({ sku: e.sku, bare: true }); await wait(1200);
Dock.tab = 'views'; renderDrawer(); for (const d of $('drawer-body').querySelectorAll('details')) d.open = true; await wait(300);
const heads = () => [...$('pane-heads').querySelectorAll('.pane-head')], head = (side) => $('pane-heads').querySelector(`.pane-head.${side}`);
const tile = (p) => [...$('drawer-body').querySelectorAll('.photo')].find((f) => f.dataset.path === p);
const others = [...$('drawer-body').querySelectorAll('.photo')].map((f) => f.dataset.path).filter((p) => p !== Pair.right);
document.querySelector('#compare-modes [data-mode=side]').click(); await wait(300);
// 1. the names: one per photo, on the stage; no ✕ while each side shows what it opens on; no Left / Right tags in the dock
out.names = heads().length === 2 && head('left').textContent.includes(box.querySelector('.cmp-pane.a .cmp-label').textContent)
  && !head('left').querySelector('.ph-x') && !head('right').querySelector('.ph-x') && getComputedStyle(box.querySelector('.cmp-label')).visibility === 'hidden';
out.noTags = !document.querySelector('.on-badge') && !!$('drawer-body').querySelector('.photo.on-screen');
// 2. drag a photo of ours onto the left one: it is held there; its ✕ puts the reference photo back
const dragTo = async (p, side) => {
  const [x0, y0] = mid(tile(p)), target = box.querySelector(`.cmp-pane.${side === 'left' ? 'a' : 'b'}`), [x1, y1] = mid(target);
  pe('pointerdown', tile(p), x0, y0);
  for (let i = 1; i <= 6; i++) pe('pointermove', document.body, x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6);
  out[`dropShown_${side}`] = !$('pane-drop').hidden && $('pane-drop').dataset.side === side;
  pe('pointerup', document.body, x1, y1);
  await wait(400);
};
const ref = leftShown(), right0 = Pair.right, a = others[0], b = others[1];
await dragTo(a, 'left');
out.dragLeft = Pair.lock === a && leftShown() === a && Pair.right === right0 && $('pane-drop').hidden && !document.querySelector('.photo-ghost');
out.xOnLeft = !!head('left')?.querySelector('.ph-x');
head('left').querySelector('.ph-x').click(); await wait(300);
out.leftBack = Pair.lock === '' && Catalog.byPath.get(leftShown()).kind === 'ref' && Pair.right === right0 && !head('left').querySelector('.ph-x');
// 3. drag one onto the right: it goes there; its ✕ puts back the photo the product opens on
await dragTo(b, 'right');
out.dragRight = Pair.right === b && Catalog.byPath.get(leftShown()).kind === 'ref' && !!head('right').querySelector('.ph-x');
head('right').querySelector('.ph-x').click(); await wait(300);
out.rightBack = Pair.right === defaultPair(e).right && !head('right').querySelector('.ph-x');
// a plain click is still "on the right"
tile(a).click(); await wait(300);
out.clickRight = Pair.right === a;
head('right').querySelector('.ph-x').click(); await wait(300);
// 4. line the left photo up: its name starts it; the wheel zooms it alone, a drag moves it alone; Esc leaves it as it was
const name = () => head('left').querySelector('.ph-name');
name().click(); await wait(200);
const c0 = { ...App.compare };
out.adjustOn = adjusting() && !$('adjust-tools').hidden && $('view-tools').hidden && box.classList.contains('adjusting');
const [sx, sy] = mid(box.querySelector('.cmp-pane.a'));
box.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -150, clientX: sx, clientY: sy }));
pe('pointerdown', box.querySelector('.cmp-pane.a img'), sx, sy, 11); pe('pointermove', box, sx + 30, sy + 12, 11); pe('pointerup', box, sx + 30, sy + 12, 11);
await wait(200);
const ad = adj();
out.zoomsLeftAlone = ad.s > 1.2 && ad.x !== 0 && App.compare.scale === c0.scale && App.compare.x === c0.x && App.compare.y === c0.y
  && box.querySelector('.cmp-pane.a').classList.contains('adjusted') && getComputedStyle(box.querySelector('.cmp-pane.a img')).transform !== 'none'
  && getComputedStyle(box.querySelector('.cmp-pane.b img')).transform === 'none';
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
await wait(200);
out.escLeavesIt = !adjusting() && adj().s === 1 && adj().x === 0 && !adjusted() && !$('view-tools').hidden;
// ✓ Done keeps it; then the two move together again; Reset makes it plain
name().click(); await wait(100);
box.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -150, clientX: sx, clientY: sy }));
$('adjust-done').click(); await wait(200);
const kept = { ...adj() };
out.doneKeeps = !adjusting() && adjusted() && kept.s > 1.2 && / · adjusted/.test(name().textContent);
pe('pointerdown', box.querySelector('.cmp-pane.b img'), sx, sy, 12); pe('pointermove', box, sx - 40, sy, 12); pe('pointerup', box, sx - 40, sy, 12);
await wait(200);
out.bothMoveAfter = adj().s === kept.s && adj().x === kept.x && App.compare.x !== c0.x;
name().click(); $('adjust-reset').click(); $('adjust-done').click(); await wait(100);
out.reset = !adjusted() && !box.querySelector('.cmp-pane.a.adjusted');
// another photo on the left starts plain
name().click(); box.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -150, clientX: sx, clientY: sy })); $('adjust-done').click();
await dragTo(a, 'left');
out.newLeftPlain = leftShown() === a && !adjusted();
head('left').querySelector('.ph-x').click(); await wait(200);
// 5. laid over each other (Slider): the left half of the stage is the left side
document.querySelector('#compare-modes [data-mode=swipe]').click(); await wait(300);
out.overlayHeads = heads().length === 2 && head('right').style.right !== '';
const st = box.getBoundingClientRect(), [tx, ty] = mid(tile(b));
pe('pointerdown', tile(b), tx, ty);
for (let i = 1; i <= 6; i++) pe('pointermove', document.body, tx + (st.left + st.width * 0.25 - tx) * i / 6, ty + (st.top + st.height / 2 - ty) * i / 6);
pe('pointerup', document.body, st.left + st.width * 0.25, st.top + st.height / 2); await wait(300);
out.sliderLeftHalf = leftShown() === b;
head('left').querySelector('.ph-x').click();
document.querySelector('#compare-modes [data-mode=side]').click(); await wait(200);
out.errs = errs;
return JSON.stringify(out);
