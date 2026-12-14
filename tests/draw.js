// Test: Draw mode. Draws on the right photo with synthetic pointer drags, checks the line is stored as fractions of
// the photo, shows on the stage, is written (lines + a marked-up copy), undo, clear, that keys don't decide while
// drawing, that an answer to a card carries the marked-up copy, and (2026-11-24) that a drawing stays on the version
// of the photo it was drawn on: a new picture under the same name loses the lines; they go to the old copy, or are kept
// as a drawing on an earlier version, one click away on the note line.
// Pass: every value true or as noted, errs [].
select(`job:${urgentJob().id}`); // the tests work in a job; the app itself opens on what Claude sent
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t = currentJob().tasks.find((x) => x.sku && pairFor(x.sku).left && pairFor(x.sku).right), p = pairFor(t.sku);
openItem({ sku: t.sku }); await wait(1500);
const pe = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 7 }));
const drag = (img, pts) => { const r = img.getBoundingClientRect(), at = ([fx, fy]) => [r.left + fx * r.width, r.top + fy * r.height];
  pe('pointerdown', img, ...at(pts[0])); for (const q of pts.slice(1)) pe('pointermove', box, ...at(q)); pe('pointerup', box, ...at(pts.at(-1))); };
const right = () => box.querySelector('.cmp-pane.b img[data-path]');
out.barFloats = getComputedStyle(document.querySelector('.stage-bar')).position === 'absolute';
const viewBottom = box.querySelector('.cmp-view').getBoundingClientRect().bottom, barTop = document.querySelector('.stage-bar').getBoundingClientRect().top;
out.photosClearOfBar = viewBottom <= barTop + 1;
// not drawing yet: a drag pans
drag(right(), [[0.5, 0.5], [0.6, 0.6]]); out.panWhenOff = strokesOf(p.right).length === 0 && !App.compare.fitted; fitCompare();
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
out.on = Ink.on && !$('draw-tools').hidden && $('view-tools').hidden && box.classList.contains('drawing');
drag(right(), [[0.25, 0.25], [0.5, 0.25], [0.5, 0.5], [0.25, 0.5], [0.25, 0.25]]);
const s = strokesOf(p.right)[0];
out.stored = strokesOf(p.right).length === 1 && s.pts.length === 5 && Math.abs(s.pts[1][0] - 0.5) < 0.01 && Math.abs(s.pts[2][1] - 0.5) < 0.01 && s.c === '#ff3b30';
out.leftUntouched = strokesOf(p.left).length === 0;
out.onStage = right().parentElement.querySelectorAll('.ink path').length === 1;
// the line sits on the photo: its box on screen is the middle quarter of the photo
const pr = right().getBoundingClientRect(), lr = right().parentElement.querySelector('.ink path').getBoundingClientRect();
out.lineWhereDrawn = Math.abs((lr.left - pr.left) / pr.width - 0.25) < 0.02 && Math.abs((lr.right - pr.left) / pr.width - 0.5) < 0.02;
// keys rest while drawing
const before = t.status; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true })); out.keysRest = t.status === before;
$('draw-tools').querySelector('[data-colour="#ffd60a"]').click(); drag(right(), [[0.7, 0.7], [0.8, 0.8]]);
out.yellow = strokesOf(p.right)[1]?.c === '#ffd60a';
await flushInk();
const saved = JSON.parse(await api('inkList')).find((d) => d.path === p.right);
out.written = saved?.strokes.length === 2 && /drawings\/[0-9a-f]{16}\.jpg$/.test(saved.marked);
out.drawerMark = [...$('drawer-body').querySelectorAll('.photo')].some((f) => f.dataset.path === p.right && f.querySelector('.drawn-mark'));
$('draw-undo').click(); out.undo = strokesOf(p.right).length === 1;
// zoomed in and in another mode the line stays on the same part of the photo
zoomTo(1); const pr2 = right().getBoundingClientRect(), lr2 = right().parentElement.querySelector('.ink path').getBoundingClientRect();
out.followsZoom = Math.abs((lr2.left - pr2.left) / pr2.width - 0.25) < 0.02; fitCompare();
$('draw-done').click(); out.off = !Ink.on && $('draw-tools').hidden;
document.querySelector('#compare-modes [data-mode=onion]').click(); await wait(100);
out.inOverlayMode = box.querySelectorAll('.cmp-pane.b .ink path').length === 1;
document.querySelector('#compare-modes [data-mode=side]').click();
// an answer to a card carries the marked-up copy
await api('deskSave', { id: 'd1', json: JSON.stringify({ id: 'd1', at: nowSec(), kind: 'show', title: 'Draw card', right: p.right, front: false }) });
await wait(3200); select('review', { cardId: 'd1' }); await wait(200); decide('needs');
$('card-reply').value = 'see the circle'; sendCard(); await wait(1500);
const ans = JSON.parse(await api('desk')).find((c) => c.id === 'd1').answer;
out.answerCarriesDrawing = ans.verdict === 'needs' && ans.marked?.length === 1 && ans.marked[0] === saved.marked;
// clear (asked twice) removes it from disk
select(`job:${currentJob()?.id || App.data.lists.find((l) => l.tasks.includes(t)).id}`); openItem({ sku: t.sku }); await wait(300);
setDrawing(true); $('draw-clear').click(); out.clearAsks = strokesOf(p.right).length === 1; $('draw-clear').click();
await flushInk(); out.cleared = strokesOf(p.right).length === 0 && !JSON.parse(await api('inkList')).some((d) => d.path === p.right);
setDrawing(false);
// 2026-11-24: a drawing stays on the VERSION of the photo it was drawn on. Nothing on disk is changed: the catalogue's
// own record of the photo's time is moved forward, as a new picture saved under the same name would do.
const drawOnRight = async () => { setDrawing(true); drag(right(), [[0.3, 0.3], [0.6, 0.6]]); setDrawing(false); await flushInk(); };
const f0 = Catalog.byPath.get(p.right), m0 = f0.m, copyPath = `${f0.dir}/Alternatives and older edits/kept copy/${base(p.right)}`;
// identical copies of this photo elsewhere (same name, same time: a delivered copy) would rightly take the lines: kept aside here
const twins = [...Catalog.byPath.values()].filter((f) => f.p !== p.right && base(f.p) === base(p.right) && Math.abs(f.m - m0) <= 1);
for (const tw of twins) Catalog.byPath.delete(tw.p);
const wipeInk = async (paths) => { for (const d of JSON.parse(await api('inkList'))) { const real = d.path.split('#')[0]; if (!paths.includes(real)) continue;
  if (real !== d.path) await api('inkMove', { from: d.path, to: real }); Ink.byPath.delete(real); await api('inkSave', { path: real, strokes: '[]', jpeg: '' }).catch(() => {}); } Ink.earlier.clear(); };
await wipeInk([p.right, copyPath, ...twins.map((t) => t.p)]);
await drawOnRight();
const rec = JSON.parse(await api('inkList')).find((d) => d.path === p.right);
out.versionKept = Math.abs(rec?.m - m0) <= 1;
// (a) the old picture was kept elsewhere with its time: the lines go with it
Catalog.byPath.set(copyPath, { ...f0, p: copyPath, dir: dirOf(copyPath), kind: 'older' }); f0.m = m0 + 600;
await loadInk();
const list1 = JSON.parse(await api('inkList'));
out.followsOldCopy = strokesOf(p.right).length === 0 && strokesOf(copyPath).length === 1 && list1.some((d) => d.path === copyPath) && !list1.some((d) => d.path === p.right)
  && right().parentElement.querySelectorAll('.ink path').length === 0;
// (b) no old copy anywhere: the lines are kept as a drawing on an earlier version, and the note line says so
Catalog.byPath.delete(copyPath); f0.m = m0; await drawOnRight(); f0.m = m0 + 900;
await loadInk(); Dock.noteFor = p.right; renderNoteBar();
const list2 = JSON.parse(await api('inkList'));
out.keptAsEarlier = strokesOf(p.right).length === 0 && Ink.earlier.get(p.right)?.length === 1 && list2.some((d) => d.path.startsWith(`${p.right}#`))
  && !!$('note-bar').querySelector('[data-act=earlier-ink]');
$('note-bar').querySelector('[data-act=earlier-ink]')?.click();
out.earlierOnLeft = Pair.lock === Ink.earlier.get(p.right)?.[0]?.marked && leftShown() === Pair.lock;
letGo(); f0.m = m0; for (const tw of twins) Catalog.byPath.set(tw.p, tw);
// ⊘ hides and shows the lines; a three-finger drag (Ink.fingers, set by the Mac side) moves the photo and draws nothing
setDrawing(true); drag(right(), [[0.2, 0.2], [0.4, 0.3]]);
$('draw-hide').click();
const svgOf = () => right().parentElement.querySelector('.ink');
out.hideToggle = Ink.hidden && svgOf().style.display === 'none' && $('draw-hide').getAttribute('aria-pressed') === 'true';
$('draw-hide').click(); out.showAgain = !Ink.hidden && svgOf().style.display === '' && svgOf().querySelectorAll('path').length === strokesOf(p.right).length;
const lines = strokesOf(p.right).length;
Ink.fingers = 3; drag(right(), [[0.5, 0.5], [0.7, 0.7]]); Ink.fingers = 0;
out.threeFingersNoLine = strokesOf(p.right).length === lines;
$('draw-hide').click(); drag(right(), [[0.6, 0.2], [0.7, 0.3]]); out.drawingShowsAgain = !Ink.hidden && strokesOf(p.right).length === lines + 1;
setDrawing(true); $('draw-clear').click(); $('draw-clear').click(); await flushInk(); setDrawing(false); fitCompare();
await wipeInk([p.right, copyPath, ...twins.map((t) => t.p)]);
out.errs = errs;
return JSON.stringify(out);
