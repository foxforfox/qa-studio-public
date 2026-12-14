// Test: the motion rules. A test window has no focus, so it starts without motion (every other test runs without it); this one turns
// it on (Motion.force) and checks each kind starts, looks right halfway, and leaves nothing behind: the photos
// cross-fading, fast stepping showing each step at once, another product's header and dock coming up, the list sliding,
// a count popping, Fit gliding, a dock folder opening, the layout morph ending. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const html = document.documentElement, panel = $('compare-panel');
const opacity = (el) => +getComputedStyle(el).opacity;
// at a given moment of its run (the test window has no frames, so it is moved there by hand)
const at = (run, t) => { run.pause(); run.currentTime = t; };

// 0. without focus: no motion
out.offWithoutFocus = !html.classList.contains('motion') && !motionOK();
Motion.force = true; paintMotion();
out.onWhenForced = html.classList.contains('motion') && motionOK() && getComputedStyle(document.querySelector('#cmp-fit')).transitionProperty.includes('background-color');

// two products with several views of ours and reference photos
const ps = Catalog.newest.filter((p) => currentViews(p).length >= 3 && refPhotos(p).length >= 2).slice(0, 2);
select('all'); openItem({ sku: ps[0].sku, bare: true }); await wait(600);
const views = currentViews(ps[0]).map((f) => f.p);

// 1. a photo change cross-fades: the old view lies beside the stage and fades out; the stage itself holds one view.
// (Caught the moment the fade starts: it lasts 90 ms, and a test window's timers and frames can't be counted on.)
let caught = null;
const animate0 = Element.prototype.animate;
Element.prototype.animate = function (...args) {
  const run = animate0.apply(this, args);
  if (!caught && this.classList?.contains('cmp-ghost')) {
    const g = this;
    caught = { view: !!g.querySelector('.cmp-view') && $('compare').querySelectorAll('.cmp-view').length === 1 && g.getAttribute('aria-hidden') === 'true' };
    at(run, FADE_MS / 2); caught.half = opacity(g) > 0.2 && opacity(g) < 0.8;
    at(run, FADE_MS); caught.endsGone = opacity(g) === 0; // never back at full strength (2026-12-01 recording)
    run.play();
  }
  return run;
};
show(views.find((p) => p !== Pair.right));
const ghost0 = panel.querySelector('.cmp-ghost');
out.namesNotDoubled = paneBoxes().length === $('compare').querySelectorAll('.cmp-pane').length;
await wait(FADE_WAIT + FADE_MS + 160);
Element.prototype.animate = animate0;
out.crossFade = !!ghost0 && !!caught?.view;
out.crossFadeHalf = !!caught?.half;
out.crossFadeEndsGone = !!caught?.endsGone;
out.crossFadeGone = !panel.querySelector('.cmp-ghost');
// a second redraw while it fades (Auto, the poses) keeps the same old view fading
await wait(RAPID_MS + 30);
show(views.find((p) => p !== Pair.right)); await wait(20);
const first = panel.querySelector('.cmp-ghost .cmp-view');
lastStep.photo = 0; pairChanged(); await wait(20);
out.secondRedrawKeepsOld = !!first && panel.querySelector('.cmp-ghost .cmp-view') === first && panel.querySelectorAll('.cmp-ghost').length === 1;
await wait(FADE_WAIT + FADE_MS + 160);

// 1b. two steps of hers 200 ms apart (not fast): the second fades the view just left, never the one two steps back
// (review 2026-12-01: the first photo came back at full strength)
await wait(RAPID_MS + 30);
stepped('photo'); show(views.find((p) => p !== Pair.right));
const ghostA = panel.querySelector('.cmp-ghost');
await wait(200);
const viewB = $('compare').querySelector('.cmp-view'); // (the view on screen as she steps again: Auto may have redrawn it)
stepped('photo'); show(views.find((p) => p !== Pair.right));
const ghostB = panel.querySelector('.cmp-ghost'); // (read at once: a hidden test window may run timers once a second)
out.secondStepFadesLastView = !!ghostA && !!ghostB && ghostB !== ghostA && ghostB.querySelector('.cmp-view') === viewB && !ghostA.isConnected;
await wait(FADE_WAIT + FADE_MS + 160);
// a new frame size (the full photo replacing its stand-in) never eases against the old scale
glide(); App.compare.aw = 7; measure();
out.sizeChangeEndsGlide = !$('compare').classList.contains('glide');
await wait(50);
// fast steps keep the CSS enter fades off too
stepped('item'); stepped('item');
out.rapidClass = document.documentElement.classList.contains('rapid');
await wait(RAPID_MS + 80);
out.rapidClassGoes = !document.documentElement.classList.contains('rapid');

// 2. fast stepping (arrows held down): each photo at once, no fade
await wait(RAPID_MS + 30);
stepPhoto(1); await wait(40); stepPhoto(1); await wait(10);
out.rapidPhotosAtOnce = !panel.querySelector('.cmp-ghost');
await wait(400);

// 3. another product: its header and Claude's card come up into place; the dock's photos follow one after another
await wait(RAPID_MS + 30);
openItem({ sku: ps[1].sku, bare: true }); // (checked at once: a hidden test window runs timers once a second)
const headRun = $('v-head').getAnimations()[0];
out.headComesUp = !!headRun;
if (headRun) { at(headRun, 0); out.headStartsFaded = opacity($('v-head')) < 0.05; headRun.play(); }
const tiles = [...$('drawer-body').querySelectorAll('.photo')].slice(0, 3), delays = tiles.map((t) => t.getAnimations()[0]?.effect.getTiming().delay);
out.dockStaggers = tiles.length >= 2 && delays.every((d, i) => d === i * 16);
await wait(500);
out.allSettled = opacity($('v-head')) === 1 && tiles.every((t) => opacity(t) === 1 && !t.getAnimations().length);
// J held down: no fade; and the app setting the photos again inside one step (Auto, the poses) is not a step
stepped('item'); openItem({ sku: ps[0].sku, bare: true }); stepped('item'); openItem({ sku: ps[1].sku, bare: true }); // (as J does)
out.innerShowNotAStep = (() => { const g = stepGap.photo; show(Pair.right); return stepGap.photo === g; })();
out.rapidProductsAtOnce = !$('v-head').getAnimations().length && !panel.querySelector('.cmp-ghost');
await wait(400);

// 4. lists: another list comes up; in the same list, new rows come in and moved ones slide
select('recent');
out.listComesUp = $('items').getAnimations().length === 1;
await wait(300);
select('all'); await wait(300);
const far = [...Catalog.bySku.values()].map((p) => p.sku).find((s) => !rowEl({ sku: s })); // a product whose row is not drawn yet
$('search').value = far; renderColumn();
out.rowsMove = !!rowEl({ sku: far })?.getAnimations().length;
await wait(400);
$('search').value = ''; renderColumn(); await wait(300);

// 5. a count that changes pops
const cnt = $('count-said'), had = cnt.textContent;
setCount(cnt, '99'); out.countPops = cnt.textContent === '99' && (!had || cnt.getAnimations().length === 1);
setCount(cnt, had); await wait(350);

// 6. Fit glides, and the photos' names glide with them: placed at once where the photos land, eased the same way
zoomTo(App.compare.scale * 2); await wait(50);
$('cmp-fit').click();
const headL = $('pane-heads').querySelector('.pane-head'), headTo = headL && [headL.style.left, headL.style.top].join();
out.fitGlides = $('compare').classList.contains('glide') && getComputedStyle($('compare').querySelector('.cmp-view')).transitionProperty.includes('transform') && App.compare.fitted;
out.namesGlideAlong = !!headL && getComputedStyle(headL).transitionProperty.includes('top') && !$('pane-heads').classList.contains('waits');
out.glideTakesClicks = !headL?.querySelector('button') || getComputedStyle(headL.querySelector('button')).pointerEvents !== 'none'; // on screen, so they work
await wait(MOTION.slow + 120);
out.glideEnds = !$('compare').classList.contains('glide');
out.namesLandWithPhotos = !!headL && headL.isConnected && [headL.style.left, headL.style.top].join() === headTo; // nothing left to catch up

// 6b. the stage changing size refits by gliding: the dock tucked away (2026-12-01 recording: ⌘3 moved the photos in one frame)
fitCompare(); await wait(MOTION.slow + 100);
tuckDock(true); stageResized(); // (a test window gets no resize notices: no frames)
out.tuckGlides = $('compare').classList.contains('glide');
await wait(80);
tuckDock(false); await wait(MOTION.slow + 200);
// compact on and off: the photos glide to their new room (2026-12-01 recording: ⌘4 back to usual moved them in one frame)
setCompact(true); await wait(MOTION.glide + 120); setCompact(false);
out.compactGlides = $('compare').classList.contains('glide');
await wait(MOTION.glide + 120); localStorage.removeItem('qa.headSize'); paintCompact();
// and Time Machine making room above them; what it brings waits unseen until the photos land
setHistory(true); out.tmGlides = !TimeMachine.open || $('compare').classList.contains('glide');
out.tmWaitsForLanding = !TimeMachine.open || ($('tm').classList.contains('waits') && opacity($('tm')) === 0); // hidden at once, no fade
out.tmVersions = tmList().length; // (a number: how many versions the check had to work with)
await wait(MOTION.glide + 160);
out.tmShowsAfterLanding = !TimeMachine.open || (!$('tm').classList.contains('waits') && !$('compare').classList.contains('glide'));

// 6a. what rides on the photos follows her drag in the same frame. Read at once, no waiting.
{
  const cb = $('compare'), r0 = cb.getBoundingClientRect(), x = r0.left + 30, y = r0.top + r0.height / 2;
  const pe = (type, cx, cy) => cb.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, button: 0, pointerId: 32 }));
  // read from where each is put (a test window has no frames, so a transition started earlier never moves on screen)
  const at = (el) => (el ? [parseFloat(el.style.left), parseFloat(el.style.top)] : [NaN, NaN]), c = App.compare;
  const head = () => $('pane-heads').querySelector('.pane-head.right'), tmPart = (sel) => $('tm').querySelector(sel);
  const v0 = [c.x, c.y], h0 = at(head()), a0 = at(tmPart('.tm-arrows')), k0 = at(tmPart('.tm-card'));
  pe('pointerdown', x, y);
  // down and right: a photo whose top is at the stage's top edge keeps its name there when dragged up (2026-12-02, S9000008)
  for (let i = 1; i <= 5; i++) pe('pointermove', x + i * 4, y + i * 3); // 5 moves, faster than any timer: each one followed
  const near = (a, b) => Math.abs(a - b) < 0.5, h1 = at(head()), a1 = at(tmPart('.tm-arrows')), k1 = at(tmPart('.tm-card'));
  out.namesFollowDrag = !!head() && near(c.x - v0[0], 20) && near(c.y - v0[1], 15) && near(h1[0] - h0[0], 20) && near(h1[1] - h0[1], 15);
  // the arrows sit at the middle of the photo's VISIBLE part (placeTM: v.mid), so a photo running past the stage's edge moves
  // them less than the drag (neo 2026-12-06: photo 15 px, arrows 9.1 px): checked against where placeTM puts them now
  const vb = tmBox()?.vis;
  out.tmFollowsDrag = !TimeMachine.open || (!!vb && near(a1[0], vb.right + 10) && near(a1[1], vb.mid) && (!tmPart('.tm-card') || (near(k1[0] - k0[0], 20) && near(k1[1] - k0[1], 15))));
  out.tmStackStaysWhenMoved = !TimeMachine.open || !tmPart('.tm-card') || !tmPart('.tm-stack').classList.contains('off');
  pe('pointerup', x + 20, y + 15);
  zoomTo(App.compare.scale * 2);
  out.tmStackGoesZoomedIn = !TimeMachine.open || !tmPart('.tm-card') || tmPart('.tm-stack').classList.contains('off');
  // built again while zoomed in: the stack starts faded, it never shows and fades out (review 2026-12-01)
  TimeMachine.html = ''; renderTM();
  out.stackBuiltZoomedStartsOff = !TimeMachine.open || !tmPart('.tm-card') || (tmPart('.tm-stack').classList.contains('off') && opacity(tmPart('.tm-stack')) === 0);
  // a new pair whose size is not known yet: the names stay where they are (2026-12-01 recording: they dropped 37 px
  // for one frame at a photo step, placed for a made-up square frame)
  const h = $('pane-heads').querySelector('.pane-head'), before = h && [h.style.left, h.style.top].join(), keep = [c.aw, c.ah, c.fitted];
  c.aw = 0; c.fitted = true; sizeCompare();
  out.namesWaitForSize = !!h && h.isConnected && [h.style.left, h.style.top].join() === before;
  [c.aw, c.ah, c.fitted] = keep; sizeCompare();
  // asked many times, drawn once at the next frame
  renderPaneHeadsSoon(); renderPaneHeadsSoon(); renderPaneHeadsSoon();
  out.drawnOncePerFrame = soonDue.has(renderPaneHeads) && soonDue.size <= 2;
  fitCompare(); await wait(MOVE_SETTLE + 1200);
  // a zoom that runs on to where the stack is keeps zooming; a fresh wheel there steps through time (review 2026-12-01)
  const card = tmPart('.tm-card');
  if (TimeMachine.open && card) {
    const cr = card.getBoundingClientRect(), s0 = c.scale, r1 = Pair.right;
    const wheel = (dy) => card.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: dy, clientX: cr.left + 20, clientY: cr.top + 3 }));
    $('compare').lastWheel = performance.now(); wheel(-40);
    out.wheelOverStackZooms = c.scale !== s0 && Pair.right === r1;
    fitCompare(); $('compare').lastWheel = -1e9; wheel(-120);
    out.freshWheelOverStackSteps = Pair.right !== r1;
    tmNow(); fitCompare(); await wait(300);
  }
}
setHistory(false); await wait(MOTION.slow + 120);

// 6c. ghost lines (2026-12-01): while the photos move (her drag, her zoom) they are on a layer of their own, and drawn
// into the page again once they have stopped (checked at once: a hidden test window may run timers once a second)
{
  const cb = $('compare'), r0 = cb.getBoundingClientRect(), x = r0.left + 20, y = r0.top + r0.height / 2;
  const pe = (type, cx, cy) => cb.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, button: 0, pointerId: 31 }));
  pe('pointerdown', x, y); pe('pointermove', x, y - 30);
  out.dragOnLayer = cb.classList.contains('view-moving') && getComputedStyle(cb.querySelector('.cmp-view')).willChange.includes('transform');
  pe('pointerup', x, y - 30);
  cb.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 40, clientX: x + 200, clientY: y }));
  out.zoomOnLayer = cb.classList.contains('view-moving');
  await wait(MOVE_SETTLE + 1200);
  out.layerGoesWhenStill = !cb.classList.contains('view-moving') && getComputedStyle(cb.querySelector('.cmp-view')).willChange === 'auto';
  fitCompare(); await wait(300);
}

// 7. a dock folder opening: its photos come up (or the folders beside it slide over)
const summary = $('drawer-body').querySelector('details.folder > summary');
if (summary) {
  summary.click(); await wait(50);
  const d = summary.parentElement;
  out.folderMoves = [...$('drawer-body').querySelectorAll('details.folder, .photos')].some((el) => el.getAnimations().length) || !d.open;
  summary.click(); await wait(400);
} else out.folderMoves = true;

// 8. a layout change morphs and always ends (no frames here: it is skipped when its time is up, the change made)
let changed = false;
const vt = smoothly(() => { changed = true; });
out.morphKnown = typeof document.startViewTransition === 'function' ? 'View Transitions' : 'none: changes at once';
await wait(MOTION.slow + 320);
out.morphEnds = changed && !html.classList.contains('vt');

// 9. nothing left behind; motion off again
await wait(1200); // every animation's own end has come, also with slow timers
Motion.force = false; paintMotion(); await wait(100);
out.offAgain = !html.classList.contains('motion') && !panel.querySelector('.cmp-ghost');
out.noAnimationsLeft = document.getAnimations().filter((a) => !(a instanceof CSSTransition) && a.playState !== 'finished' && a.playState !== 'idle').length === 0;
out.errs = errs;
return JSON.stringify(out);
