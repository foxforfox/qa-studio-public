// Test: which photos count as Now (2026-11-23, after the bug report "Now shows the wrong photos"). Made-up products,
// so nothing depends on today's photos. Now = the newest finished set (a delivered Output folder or a `final` folder),
// whole and nothing else, plus any view remade more than 15 minutes after it; a view the set leaves out is not
// current; a photo named by number alone is an older version of the view with that number; a comparison sheet with
// a view word in its name is not a photo; with no finished set, the newest set and then the newest of each other
// view, as before. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const H = 3600, T = 1.8e9, made = [];
const file = (p, m, kind) => { const f = { p, dir: p.slice(0, p.lastIndexOf('/')), m, kind }; Catalog.byPath.set(p, f); made.push(p); return f; };
const fake = (sku, files) => ({ sku, files: files.sort((a, b) => b.m - a.m), dirs: [] });
const keys = (e) => currentViews(e).map((f) => `${viewOf(e, f.p).key}@${base(f.dir)}`).join(' ');
const dbx = Catalog.roots.dbx, icl = Catalog.roots.icl;

// 1. the belt: a finished pair (04, 05); loose older files and fresh sheets in the SKU folder; an old numbered delivery
const root = `${icl}/Products/Test/S9999991`, outDir = `${dbx}/AI_BULK/GENERATED/x/S9999991 Belt Output`, oldOut = `${dbx}/2026/old/S9999991 Output`;
const belt = fake('S9999991', [
  file(`${outDir}/04 Detail.png`, T, 'final'), file(`${outDir}/05 Posed on model.png`, T, 'final'),
  file(`${root}/finish/final/04 Detail.png`, T - 60, 'work'), file(`${root}/finish/final/05 Posed on model.png`, T - 60, 'work'),
  ...['01 Front', '02 Side', '03 Back', '04 Detail', '05 Posed on model', '06 Detail 2'].map((n) => file(`${root}/S9999991 ${n}.png`, T - 400 * H, 'work')),
  file(`${root}/S9999991 full body strap studs 3x.jpg`, T - 240, 'work'), file(`${root}/S9999991 Detail vs old.jpg`, T + 2 * H, 'work'),
  ...[1, 2, 3, 4, 5].map((n) => file(`${oldOut}/S9999991 0${n}.png`, T - 500 * H, 'final')),
]);
out.setOnly = keys(belt) === 'detail@S9999991 Belt Output full@S9999991 Belt Output';
out.retired = retiredViews(belt).map((f) => viewOf(belt, f.p).key).join() === 'front,side,back' && retiredViews(belt).every((f) => f.dir === root);
out.numberedIsOlder = !currentViews(belt).some((f) => viewOf(belt, f.p).key.startsWith('no. ')) && viewOf(belt, `${oldOut}/S9999991 04.png`).key === 'detail'
  && olderVersions(belt, `${outDir}/04 Detail.png`).some((f) => f.p === `${oldOut}/S9999991 04.png`);// the dock's By view tab: the current views with their older versions, then the past views, every photo of each
out.viewBlocks = viewBlocks(belt).map((b) => `${b.key}:${b.files.length}${b.past ? 'p' : ''}${b.now ? 'n' : ''}`).join(' ') === 'detail:4n full:5n front:2p side:2p back:2p';

// 2. a view remade after the set: 20 minutes later counts, 5 minutes later is part of the same making
const o2 = `${dbx}/AI_BULK/GENERATED/x/S9999992 Top Output`, r2 = `${icl}/Products/Test/S9999992`;
const top = fake('S9999992', [
  ...['01 Front', '02 Side', '03 Back'].map((n) => file(`${o2}/${n}.png`, T, 'final')),
  file(`${r2}/reroll/01 Front.png`, T + 20 * 60, 'work'), file(`${r2}/framed/02 Side.png`, T + 5 * 60, 'work'), file(`${r2}/new view/05 Posed on model.png`, T + 3 * H, 'work'),
]);
out.remadeAfter = keys(top) === 'front@reroll side@S9999992 Top Output back@S9999992 Top Output full@new view';

// 3. no finished set yet: the newest set, then the newest photo of every other view
const r3 = `${icl}/Products/Test/S9999993`;
const fresh = fake('S9999993', [
  file(`${r3}/renders b/01 Front.png`, T, 'work'), file(`${r3}/renders b/02 Side.png`, T, 'work'), file(`${r3}/renders a/03 Back.png`, T - 30 * H, 'work'), file(`${r3}/renders a/01 Front.png`, T - 30 * H, 'work'),
]);
out.noFinishedSet = keys(fresh) === 'front@renders b side@renders b back@renders a';

for (const p of made) Catalog.byPath.delete(p);

// 4. on a real product with views the set leaves out: in the dock under Past views (folded), one photo each, never Now;
// a click puts one on the right, its Right tag moves it to the left; nothing about them is in the source strip
const real = Catalog.newest.find((p) => retiredViews(p).length && currentViews(p).length);
if (real) {
  select('all'); openItem({ sku: real.sku }); await new Promise((r) => setTimeout(r, 400));
  const body = $('drawer-body'), right = Pair.right, row = body.querySelector('details[data-view=past]');
  const nowKeys = new Set(currentViews(real).map((f) => viewOf(real, f.p).key)), tiles = row ? [...row.querySelectorAll('.photo')] : [];
  out.pastInDock = Dock.tab === 'views' && !$('ref-strip').querySelector('.rs-older') && !!row && !row.open && tiles.length === retiredViews(real).length
    && tiles.every((t) => !nowKeys.has(viewOf(real, t.dataset.path).key) && !t.querySelector('.now-mark'));
  out.nowMarked = body.querySelectorAll('.now-mark').length === currentViews(real).length;
  const tile = tiles[0];
  tile.click();
  out.pastGoesRight = Pair.right === tile.dataset.path && Pair.lock === '';
  putOn(tile.dataset.path, 'left'); // a drag onto the left photo (panes.js)
  out.pastToLeft = Pair.lock === tile.dataset.path && Pair.right === right && currentViews(real).every((f) => f.p !== Pair.lock);
  letGo();
}
out.errs = errs;
return JSON.stringify(out);
