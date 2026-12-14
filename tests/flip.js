// Test: flipping through references and versions (batch 2, 2026-11-18). A photo's view is read from its name;
// the reference photos sit under the stage to flip through; the left follows the side ours shows until she picks
// a left photo herself, and Auto brings that back; there are no Left / Right buttons; the dock's By view tab
// lists each view's older versions, hovering one shows it on the left, a click keeps it there, × lets it go; ← and →
// step one photo at a time (Shift: the reference photos), also in Slider mode and from a slider control; a photo of
// another shape is letterboxed in Slider mode, not stretched; a zoomed-in spot survives a flip of the left;
// "About this photo" says how it was made and shows the records beside it. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (k, opts = {}, on = document.body) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
const ours = (f) => f.kind === 'final' || f.kind === 'work';

// 1. views from names
const names = { 'S9000004 02 Side.png': 'side/side', 'front-three-quarter-pair - white bg.png': 'front-pair/front', 'Rear-pair.png': 'rear-pair/back',
  'Single-profile - white bg.png': 'profile/side', 'Single-rear_2 - white bg.png': 'single-rear/back', 'Back three-quarter.png': 'back/back',
  'output-front_close_up.png': 'detail/detail', '05 Posed on model.png': 'full/full', 'Front full body.png': 'full/full', 'S9000005-back-01.jpeg': 'back/back',
  '03 - Unstyled Quarter A - S9000004_0149.jpg': 'side/side', 'S9000004_0149.jpg': '/', 'S9000004 02.png': 'no. 2/', 'white background.png': '/' };
out.viewNames = Object.entries(names).every(([n, want]) => { const v = viewOfName(`/x/${n}`); return `${v.key}/${v.angle}` === want; });

// a product with reference photos whose side is known, and one of ours that has older versions and a match
let e, mine;
for (const p of Catalog.newest) {
  if (refPhotos(p).length < 3 || currentViews(p).length < 2 || Date.now() / 1000 - p.last < 3 * 3600) continue; // several views to step through; not one a session is writing to right now
  // a view as it is now with at least three older versions as Time Machine counts them (pieces of work, foldEdits), so
  // there is an older one in the stack to click (2026-11-24: a view with 3 older files in 2 pieces left none)
  const pieces = (f) => { const k = viewOf(p, f.p).key, b = k && viewBlocks(p).find((x) => x.key === k); return b ? foldEdits(b.files, b.now).length : 0; };
  mine = currentViews(p).find((f) => olderVersions(p, f.p).length > 1 && pieces(f) >= 4 && refForAngle(p, f.p)); // 4: the zoom and wheel checks step to the 3rd older
  if (mine) { e = p; break; }
}
out.found = !!e;
select('all');
openItem({ sku: e.sku });
const refs = refPhotos(e), strip = $('ref-strip');

// 2. the strip, and old on the left / new on the right
out.strip = !strip.hidden && strip.querySelectorAll('.rs-photo').length === refs.length && new Set(refs.map((f) => base(f.p).toLowerCase())).size === refs.length;
out.oldLeftNewRight = Catalog.byPath.get(Pair.left).kind === 'ref' && ours(Catalog.byPath.get(Pair.right));
// read once the pictures' poses are in (they arrive a moment later and can move the match: 2026-12-02, S9000001)
await new Promise((r) => setTimeout(r, 1500));
out.openedOnMatch = Pair.left === (refForAngle(e, Pair.right) || defaultPair(e).left) && Pair.auto;

// 3. the left follows the side ours shows
show(mine.p);
const match = refForAngle(e, mine.p);
// which way the reference photos face arrives from the Mac a moment later (poses, 2026-11-24) and can move the match: later checks read it then
const leftFor = () => refForAngle(e, mine.p);
// (the side comes from the name, or from the pose reading when the reference photos are only numbered: 2026-12-01 S9000001)
out.autoMatch = Pair.right === mine.p && Pair.left === match && angleOf(e, match) !== '' && strip.querySelector('.rs-photo.on')?.dataset.path === match;

// 4. she picks a left photo herself (a real press on the strip): it stays when ours changes; Auto brings the match back
const other = [...strip.querySelectorAll('.rs-photo')].find((b) => b.dataset.path !== match);
other.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest' }); // a long strip scrolls: the press lands where the pointer is, so the photo has to be in sight
const r = other.getBoundingClientRect();
other.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
const mine2 = e.files.find((f) => ours(f) && f.p !== mine.p && refForAngle(e, f.p) && refForAngle(e, f.p) !== other.dataset.path) || mine;
out.pickedLeft = Pair.left === other.dataset.path && Pair.auto === false && strip.querySelector('.rs-auto').getAttribute('aria-pressed') === 'false';
show(mine2.p);
out.pickedStays = Pair.left === other.dataset.path && Pair.right === mine2.p;
strip.querySelector('.rs-auto').click();
out.autoButton = Pair.auto === true && Pair.left === refForAngle(e, mine2.p);
show(mine.p);

// 5. the dock's By view tab (2026-11-24): one photo per view, the latest; the older versions are on the photo itself,
// Time Machine style (history.js): older / newer / Now beside it, History stacks them behind it, a click on one swaps
// it in, ↺ puts the newest back. A dock photo's Left / Right tag swaps its side; hovering does nothing.
openItem({ sku: e.sku }); await wait(300);
out.opensByView = Dock.tab === 'views' && $('drawer-tabs').querySelector('[data-tab]').dataset.tab === 'views';
show(mine.p); await wait(150); // the history controls follow the photo on the next frame
const body = $('drawer-body'), myKey = viewOf(e, mine.p).key;
const tileOf = (p) => [...body.querySelectorAll('.photo')].find((f) => f.dataset.path === p);
out.noSideButtons = !document.querySelector('.photo-btns, [data-side], .ver-btn, .rs-older, #ver-pop');
const latest = [...body.querySelectorAll('details[data-view=latest] .photo')].map((f) => f.dataset.path);
// (in batches since 2026-11-24, newest batch first, so compared as sets)
out.latestOnly = [...latest].sort().join('|') === currentViews(e).map((f) => f.p).sort().join('|') && latest.every((p) => !!tileOf(p).querySelector('.now-mark'))
  && !body.querySelector(`details[data-view="${myKey}"]`) && body.querySelectorAll('details[data-view=latest] .photo').length === currentViews(e).length;
// Time Machine is a mode, off until the clock is pressed (2026-11-24)
const versions = tmList(), older1 = versions[1];
out.tmOffByDefault = $('tm').hidden && !TimeMachine.open && !$('tm-on').disabled && $('tm-on').getAttribute('aria-pressed') === 'false';
$('tm-on').click(); await wait(100);
out.tmShown = TimeMachine.open && !$('tm').hidden && $('tm-on').getAttribute('aria-pressed') === 'true' && versions[0].p === mine.p
  && versions.length === foldEdits(viewBlocks(e).find((b) => b.key === myKey).files, mine.p).length
  && $('tm').querySelector('.tm-now').textContent === 'Now' && !$('tm').querySelector('.tm-undo') && !$('tm').querySelector('[data-act=history]');
$('tm').querySelector('[data-act=older]').click(); await wait(100);
out.tmOlder = Pair.right === older1.p && TimeMachine.open && $('tm').querySelector('.tm-now').textContent === '1 back' && !!$('tm').querySelector('.tm-undo') && leftShown() === leftFor();
out.tmStack = $('tm').querySelectorAll('.tm-card').length === Math.min(TM_STACK, versions.length - 2) && $('tm').querySelectorAll('.tm-tick').length === versions.length
  && $('tm').querySelector('.tm-tick.on')?.dataset.i === '1';
const card = $('tm').querySelector('.tm-card'); const hot = +card.dataset.i; card.click(); await wait(100);
out.tmHotSwap = Pair.right === versions[hot].p && tmAt() === hot;
$('tm').querySelector('.tm-undo').click(); await wait(100);
out.tmUndo = Pair.right === mine.p && tmAt() === 0 && !$('tm').querySelector('.tm-undo');
key('ArrowUp'); out.tmKeyUp = Pair.right === older1.p; key('ArrowDown'); out.tmKeyDown = Pair.right === mine.p;
key('ArrowUp'); key('u'); out.tmKeyU = Pair.right === mine.p;
key('ArrowUp'); key('Escape'); out.tmEscNewest = !TimeMachine.open && $('tm').hidden && Pair.right === mine.p; // leaving the mode puts the newest back
key('h'); out.tmKeyH = TimeMachine.open; $('tm-on').click(); out.tmClockOff = !TimeMachine.open && $('tm').hidden;
// zoomed in, it stays inside the stage: no stack, the controls on the part of the photo that shows (her recording)
key('h'); tmGo(2); await wait(100); zoomTo(App.compare.scale * 4); await wait(150);
const pr = $('compare-panel').getBoundingClientRect(), inside = (el) => { const r = el.getBoundingClientRect(); return r.top >= pr.top - 1 && r.bottom <= pr.bottom + 1; };
// (the older versions fade away together and take no clicks)
const stackOff = () => { const st = $('tm').querySelector('.tm-stack'); return !!st && st.classList.contains('off') && [...st.children].every((c) => getComputedStyle(c).pointerEvents === 'none'); };
out.tmZoomInside = stackOff() && inside($('tm').querySelector('.tm-undo')) && inside($('tm').querySelector('.tm-arrows')) && getComputedStyle($('tm')).overflow === 'hidden';
fitCompare(); await wait(150);
out.tmStackBack = $('tm').querySelectorAll('.tm-card').length > 0 && !stackOff();
// scroll mode: the wheel over the dates goes through time, one version per notch, and does not zoom
const scale0 = App.compare.scale, wheel = (dy) => $('tm').querySelector('.tm-line').dispatchEvent(new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true }));
wheel(-100); await wait(50); const wOlder = tmAt() === 3; wheel(100); await wait(50); wheel(100); await wait(50);
out.tmWheel = wOlder && tmAt() === 1 && App.compare.scale === scale0 && !!$('tm').querySelector('.tm-tick.on');
key('Escape');
// a photo goes on a side by a drag onto it (putOn, panes.js; the Left / Right tags are gone since 2026-11-24)
const otherView = currentViews(e).find((f) => f.p !== mine.p);
tileOf(otherView.p).dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await wait(260);
out.noHover = leftShown() === leftFor() && Pair.right === mine.p;
out.matchMoved = match === leftFor() ? 'no' : `yes: ${base(match)} -> ${base(leftFor())}`; // (a note, not a check)
tileOf(otherView.p).click();
out.dockGoesRight = Pair.right === otherView.p && tileOf(otherView.p)?.classList.contains('on-screen') && !tileOf(otherView.p).querySelector('.on-badge');
putOn(otherView.p, 'left');
out.tagToLeft = Pair.lock === otherView.p && Pair.right === mine.p && leftShown() === otherView.p && !!strip.querySelector('.rs-lock');
putOn(otherView.p, 'right');
out.tagToRight = Pair.right === otherView.p && Pair.lock === '';
show(mine.p); putOn(mine.p, 'left'); strip.querySelector('[data-act=unlock]').click();
out.xLetsGo = Pair.lock === '' && !strip.querySelector('.rs-lock');
// the steps of a piece of work (audits, masks, before copies) fold out of its result
const folded = dockRows(e).flatMap((r) => r.pieces).find((x) => x.edits.length);
if (folded) {
  for (const d of body.querySelectorAll('details')) d.open = true;
  const hidden = !folded.edits.some((f) => tileOf(f.p));
  tileOf(folded.main.p).querySelector('.edits-btn').click();
  const shownEdits = [...body.querySelectorAll('.photo.edit')].map((f) => f.dataset.path);
  tileOf(folded.main.p).querySelector('.edits-btn').click();
  out.editsFold = hidden && folded.edits.every((f) => shownEdits.includes(f.p)) && !body.querySelector('.photo.edit');
}
show(mine.p);

// 6. ← and → : one view at a time through the views as they stand now (the newest photo of each, never an
// older version); Shift: the reference photos; also in Slider mode and from a slider control
const figs = currentViews(e).map((f) => f.p), keys = figs.map((p) => viewOf(e, p).key);
out.currentViews = figs.length > 1 && new Set(keys).size === keys.length && figs.every((p) => !olderVersions(e, p).some((f) => f.m > Catalog.byPath.get(p).m))
  && defaultPair(e).right === figs[0] && coverPhoto(e) === figs[0];
show(figs[0]);
key('ArrowRight'); const stepped = Pair.right === figs[1 % figs.length];
key('ArrowLeft'); out.arrows = stepped && Pair.right === figs[0];
// from an older version of a view, → goes on to the next view, not to another version
const old = olderVersions(e, figs[0])[0];
if (old) { show(old.p, 'right'); key('ArrowRight'); out.arrowsLeaveOlder = Pair.right === figs[1 % figs.length]; show(figs[0]); }
const left0 = Pair.left, i0 = refs.findIndex((f) => f.p === left0);
key('ArrowRight', { shiftKey: true });
out.shiftArrows = Pair.left === refs[(i0 + 1) % refs.length].p && Pair.right === figs[0];
document.querySelector('#compare-modes [data-mode=swipe]').click();
const split0 = App.compare.split;
key('ArrowRight', {}, box);
out.sliderArrows = App.compare.split === split0 && Pair.right === figs[1 % figs.length] && !box.querySelector('.cmp-divider').hasAttribute('tabindex');
$('thumb-size').focus(); const size0 = $('thumb-size').value;
key('ArrowLeft', {}, $('thumb-size'));
out.arrowsFromSlider = Pair.right === figs[0] && $('thumb-size').value === size0;
$('thumb-size').blur();

// 7. Slider mode letterboxes a photo of another shape instead of stretching it
let shaped = false;
for (const p of [e, ...Catalog.newest.slice(0, 40)]) {
  const d = defaultPair(p);
  if (!d.left || !d.right) continue;
  openItem({ sku: p.sku }); Pair.auto = false; show(d.left, 'left');
  for (let i = 0; i < 12 && !(App.compare.aw && App.compare.bw); i++) await wait(150);
  const c = App.compare;
  if (c.aw && c.bw && Math.abs(c.bw / c.bh - c.aw / c.ah) > 0.02) { shaped = true; break; }
}
const view = box.querySelector('.cmp-view'), bImg = box.querySelector('.cmp-pane.b img');
out.noStretch = shaped && box.dataset.mode === 'swipe' && view.classList.contains('fit-b') && getComputedStyle(bImg).objectFit === 'contain';
document.querySelector('#compare-modes [data-mode=side]').click();

// 8. the photos keep clear of the strip; a zoomed-in spot survives a flip of the left
openItem({ sku: e.sku });
await wait(400);
const c = App.compare, room = box.getBoundingClientRect().height - stageRoom();
out.clearOfStrip = c.fitted && c.y + c.ah * c.scale <= room + 1 && strip.getBoundingClientRect().top >= box.getBoundingClientRect().top + room - 1;
zoomTo(c.scale * 3);
const shownW = c.aw * c.scale;
show(refs.find((f) => f.p !== Pair.left).p, 'left');
await wait(500);
out.zoomKept = !c.fitted && Math.abs(c.aw * c.scale - shownW) < 2;
show(mine.p);
out.newOursFits = c.fitted;

// 9. About this photo
out.kindWords = howMade('/nowhere.png') === null
  && [...Catalog.byPath.keys()].filter((p) => /\/reframe[^/]*\/[^/]+$/i.test(p) && Catalog.byPath.get(p).kind !== 'ref').slice(0, 3).every((p) => ['Reframed', 'fal edit'].includes(howMade(p)?.[0]));
$('note-bar').querySelector('[data-act=story]').click();
await wait(900);
const story = $('story');
out.storyOpens = !story.hidden && story.textContent.includes('About this photo') && story.textContent.includes('Earlier versions of this view')
  && $('note-bar').querySelector('[data-act=story]').getAttribute('aria-expanded') === 'true';
story.querySelector('[data-hold]').click();
out.storyHolds = !!Pair.lock && leftShown() === Pair.lock;
letGo();
// a fal edit: its record is read, and it is called what it is (the first few fal results are tried until one has a record)
const falDirs = new Map();
for (const f of Catalog.byPath.values()) {
  if (f.kind !== 'ref' && f.kind !== 'scrap' && /\/Fal Edits\/S\d+\/3 Results\/[^/]+$/.test(f.dir) && !/before and after/i.test(f.p) && !falDirs.has(f.dir)) falDirs.set(f.dir, f);
}
let sent = null;
// the fal results whose folder (or one above it) holds a "what was sent.txt" first, so the check does not hang on the order
// the photos came in (since 2026-12-06 they come one product at a time from the Mac side)
const falAbove = [...new Set([...falDirs.keys()].flatMap((d) => [d, dirOf(d), dirOf(dirOf(d))]))].slice(0, 600);
const falSent = JSON.parse(await api('story', { dirs: falAbove })).filter((n) => n.name === 'what was sent.txt');
const falOrder = [...falDirs.values()].sort((a, b) => falSent.some((n) => b.p.startsWith(`${n.dir}/`)) - falSent.some((n) => a.p.startsWith(`${n.dir}/`)));
for (const f of falOrder.slice(0, 30)) {
  if (Story.sku !== skuOf(f.p)) { openItem({ sku: skuOf(f.p) }); await wait(700); }
  sent = noteNear(f.p, 'what was sent.txt');
  if (!sent) continue;
  show(f.p); await wait(200);
  out.falRecord = howMade(f.p)[0] === 'fal edit' && madeBefore(f.p) === null && story.textContent.includes('Sent to fal') && story.querySelector('.pre').textContent.length > 40
    && $('note-bar').querySelector('.nb-kind').textContent === 'fal edit';
  break;
}
if (falDirs.size) out.falRecordFound = !!sent;
// 10. Refresh: looks again, says so, and the open product goes back to its newest photos
openItem({ sku: e.sku }); show(olderVersions(e, figs[0])[0]?.p || figs[1], 'right');
await refreshAll();
out.refresh = Pair.right === currentViews(product(e.sku))[0].p && /Up to date|Refreshed/.test($('toast').textContent) && !refreshing;
key('Escape');
out.storyCloses = story.hidden;
// the strip keeps to the reference photos of the product; the other source photos (likeness, styling) wait behind "+N sources"
const busy = Catalog.newest.find((p) => otherSources(p).length && refPhotos(p).length > 1);
if (busy) {
  openItem({ sku: busy.sku }); await wait(400);
  const n = () => strip.querySelectorAll('.rs-photo').length, n0 = n(), label = strip.querySelector('.rs-more').textContent;
  strip.querySelector('.rs-more').click(); const n1 = n(), label1 = strip.querySelector('.rs-more').textContent;
  strip.querySelector('.rs-more').click();
  out.sourcesApart = n0 === refPhotos(busy).length && n1 === n0 + otherSources(busy).length && n() === n0 && label === `+${otherSources(busy).length} sources` && label1 === 'Fewer'
    && !refPhotos(busy).some((f) => /likeness/i.test(f.dir)) && !busy.files.some((f) => f.kind === 'ref' && /\banchor\b|painted/i.test(base(f.p)));
}
// the movable dock holds generated photos only, each named by when it was made; the source photos are in the strip alone (2026-11-23)
openItem({ sku: e.sku }); await wait(300);
const tabsNow = [...$('drawer-tabs').querySelectorAll('[data-tab]')].map((b) => b.dataset.tab), inDock = [];
for (const t of tabsNow.filter((t) => t !== 'notes')) { Dock.tab = t; renderDrawer(); for (const d of $('drawer-body').querySelectorAll('details.folder')) d.open = true; inDock.push(...[...$('drawer-body').querySelectorAll('.photo')].map((f) => f.dataset.path)); }
out.dockIsOurs = !tabsNow.includes('ref') && inDock.length > 0 && inDock.every((p) => Catalog.byPath.get(p).kind !== 'ref') && e.counts.ref > 0 && strip.querySelectorAll('.rs-photo').length === refPhotos(e).length;
Dock.tab = mine.kind; renderDrawer();
const tile = [...$('drawer-body').querySelectorAll('.photo')].find((f) => f.dataset.path === mine.p), day = new Date(2026, 0, 5, 21, 4).getTime() / 1000;
// 2026-11-24: the time sits on the photo's corner (where "Now" was); the caption says the view or the folder, never the SKU
out.namedByTime = tile.querySelector('.time-mark')?.textContent === madeAt(mine.m) && !!tile.querySelector('.fname').textContent && !tile.querySelector('.fname').textContent.includes(e.sku) && tile.title.startsWith(`${base(mine.p)} · `)
  && /^\d{1,2}[:.]\d\d/.test(madeAt(Date.now() / 1000)) && /^\D+5\D*, |^5\D+, /.test(madeAt(day)) && madeAt(day).length <= 16 && madeAt(0) === '';
out.errs = errs;
return JSON.stringify(out);
