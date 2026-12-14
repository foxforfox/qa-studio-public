// Test (2026-12-08): (1) the dock's batches sit close: an open batch is as wide as its photos, not its date line,
// and the space from one batch's last photo to the next one's first is small; (2) the newest photo we made of a product
// is marked once, in the dock and on the right photo's name, and "Newest: <time>" puts it there; (3) Claude's popup has
// an ✕: the first closes that one, a second within 4 s clears every one waiting, and a closed one never pops again.
// Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = nowSec();
// a product with photos of ours made in at least two batches (more than 30 min apart), not changed in the last 3 hours
const ours = new Map();
for (const f of Catalog.byPath.values()) if (['work', 'final'].includes(f.kind) && f.m < t0 - 3 * 3600) { const s = ownerOf(f.p); if (s) ours.set(s, [...(ours.get(s) || []), f]); }
let sku = '';
for (const [s, fs] of ours) {
  const e = product(s);
  if (!e || fs.length < 3) continue;
  const rows = dockRows(e).filter((r) => r.open);
  if (rows.length >= 3 && rows.some((r) => r.pieces.length === 1)) { sku = s; break; }
}
out.found = !!sku;
openItem({ sku }); await wait(900);
Dock.tab = 'views';
Layout.drawer = 200; applyLayout(); renderDrawer(); await wait(400);
out.strip = appEl.classList.contains('strip');
// 1. batches as wide as their photos
const blocks = [...$('drawer-body').querySelectorAll('details.view-block[open]')];
const w = (el) => el.getBoundingClientRect().width;
out.batchFitsPhotos = blocks.length >= 2 && blocks.every((b) => w(b) - w(b.querySelector('.photos')) - (b.previousElementSibling ? 11 : 0) < 2);
const gaps = blocks.slice(1).map((b, i) => b.querySelector('.photo').getBoundingClientRect().left - [...blocks[i].querySelectorAll('.photo')].at(-1).getBoundingClientRect().right);
out.gaps = gaps.map(Math.round);
out.gapsSmall = gaps.every((g) => g <= 24);
out.dateLineShows = blocks.every((b) => b.querySelector('summary b').getBoundingClientRect().width > 10);
// 2. the newest, once
const e = product(sku), tiles = [...$('drawer-body').querySelectorAll('details.view-block[open] .photo')];
const newest = newestMade(e), marked = $('drawer-body').querySelectorAll('.photo.newest');
const maxM = Math.max(...tiles.map((t) => Catalog.byPath.get(t.dataset.path)).filter((f) => f && ['work', 'final'].includes(f.kind)).map((f) => f.m));
out.newestOnce = marked.length === 1 && marked[0].dataset.path === newest.p && newest.m === maxM && marked[0].textContent.includes('Newest');
const older = tiles.find((t) => t.dataset.path !== newest.p && ['work', 'final'].includes(Catalog.byPath.get(t.dataset.path)?.kind));
showFromDock(older.dataset.path); await wait(700); renderPaneHeads(); await wait(100);
const btn = $('pane-heads').querySelector('.pane-head.right .ph-newer');
out.newerButton = !!btn && btn.textContent === `Newest: ${timeWord(newest.m)}`;
btn?.click(); await wait(700); renderPaneHeads(); await wait(100);
out.toNewest = Pair.right === newest.p && !!$('pane-heads').querySelector('.pane-head.right .ph-newest');
// 3. the popup
localStorage.removeItem('qa.popClosed'); Desk.later.clear();
const put = (id, at) => api('deskSave', { id, json: JSON.stringify({ id, at, from: 'test', front: false, kind: 'show', title: `pop test ${id}`, points: ['Here: a test'], session: 'pop-s' }) });
await put('p1', t0 - 1); await put('p2', t0 - 2); await put('p3', t0 - 3);
for (let i = 0; i < 40 && !['p1', 'p2', 'p3'].every((id) => deskCard(id)); i++) await wait(200);
renderPop();
const pop = $('desk-pop'), x = () => pop.querySelector('.pop-x');
out.popShows = !pop.hidden && pop.dataset.card === 'p1' && !!x() && x().dataset.act === 'close' && !pop.textContent.includes('Later');
x().click(); await wait(50);
out.firstClosesOne = !pop.hidden && pop.dataset.card === 'p2' && x()?.dataset.act === 'close-all' && x().textContent === 'Clear all 2';
x().click(); await wait(50);
out.secondClearsAll = pop.hidden && ['p1', 'p2', 'p3'].every((id) => Desk.later.has(id)) && JSON.parse(localStorage.getItem('qa.popClosed')).includes('p3');
out.stillToReview = ['p1', 'p2', 'p3'].every((id) => waitingCards().some((c) => c.id === id));
await put('p4', t0); for (let i = 0; i < 40 && !deskCard('p4'); i++) await wait(200);
renderPop(); x().click(); await wait(50);
out.lateTapCloses = pop.hidden; // only p4 waits: one ✕ closes it, nothing else to clear
Desk.later.clear(); Desk.clearAllUntil = 0; localStorage.setItem('qa.popClosed', '[]'); await put('p5', t0); await put('p6', t0 - 1);
for (let i = 0; i < 40 && !deskCard('p6'); i++) await wait(200);
renderPop(); x().click(); Desk.clearAllUntil = Date.now() - 1; renderPop();
out.plainXAfterWait = !pop.hidden && x()?.dataset.act === 'close';
return JSON.stringify({ errs, sku, ...out });
