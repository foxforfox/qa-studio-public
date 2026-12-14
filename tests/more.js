// Test: the 2026-11-15 additions. The photo strip (one row that grows with the drawer, a grid when tall), pen
// thickness, the help sheet, and the version question. Pass: every value true, errs [].
select(`job:${urgentJob().id}`); // the tests work in a job; the app itself opens on what Claude sent
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t = currentJob().tasks.find((x) => x.sku && pairFor(x.sku).left && pairFor(x.sku).right), p = pairFor(t.sku);
openItem({ sku: t.sku }); await wait(1200);
resetLayout();
const imgH = () => $('drawer-body').querySelector('.photo img').getBoundingClientRect().height;
out.stripByDefault = appEl.classList.contains('strip') && getComputedStyle($('drawer-body')).overflowX === 'auto';
const h1 = imgH(); Layout.drawer = 300; applyLayout(); const h2 = imgH();
out.stripGrowsWithHeight = h2 > h1 + 40;
out.oneRow = new Set([...$('drawer-body').querySelectorAll('.photo')].slice(0, 4).map((f) => Math.round(f.getBoundingClientRect().top))).size === 1;
Layout.drawer = 420; applyLayout();
out.gridWhenTall = !appEl.classList.contains('strip') && getComputedStyle($('thumb-size')).display !== 'none';
resetLayout();
// pen thickness
setDrawing(true); $('pen-size').value = 3.4; $('pen-size').dispatchEvent(new Event('input'));
const img = box.querySelector('.cmp-pane.b img[data-path]'), r = img.getBoundingClientRect();
const pe = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 9 }));
pe('pointerdown', img, r.left + r.width * 0.3, r.top + r.height * 0.3); pe('pointermove', box, r.left + r.width * 0.5, r.top + r.height * 0.4); pe('pointerup', box, r.left + r.width * 0.5, r.top + r.height * 0.4);
const s = strokesOf(p.right).at(-1);
out.penThick = s.w === 3.4 && img.parentElement.querySelector('.ink path').getAttribute('style').includes('7.14px');
inkUndo(); Ink.dirty.clear(); setDrawing(false);
// help
document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
out.helpOpens = $('help-dialog').open && $('help-dialog').textContent.includes('Drag the line');
$('help-close').click(); out.helpCloses = !$('help-dialog').open;
// version: a test always runs the app's own page and is offered nothing
const v = await api('version');
out.version = v.web === 'app' && v.update === false && v.newer === false && v.api >= 4 && $('update').hidden;
out.errs = errs;
return JSON.stringify(out);
