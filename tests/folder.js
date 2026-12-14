// Test: a card from Claude with no S number (2026-11-20). Its folder is looked through for source photos, and the
// ones that match the card (the garment words of a refs name found in the name of a photo the card brought) fill
// the dock and the strip; nothing else from the folder is shown; the photos the card brought stay; ← and → flip
// the source photos; a card that sent only ours gets a matching source photo on the left; a card with a SKU is
// untouched; the Mac side lists only a folder inside Dropbox or iCloud, never a root.
// Uses the real folder "Promo Creative" (read-only); without it the test says skipped. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// the folder is read off the page: wait for the dock rather than a fixed time (up to 10 s)
const dockUp = async () => { for (let i = 0; i < 50 && ($('drawer').hidden || !cardProject(openCard())); i++) await wait(200); await wait(300); };
const key = (k, opts = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
const put = (id, card) => api('deskSave', { id, json: JSON.stringify({ id, at: nowSec(), from: 'test', front: false, kind: 'show', ...card }) });
const root = `${Catalog.roots.icl}/Promo Creative`;
let raw = null;
try { raw = JSON.parse(await api('folder', { dir: root })); } catch { /* not on this Mac */ }
if (!raw?.files.length) return JSON.stringify({ skipped: true, errs });
const words = (p) => base(p).toLowerCase().replace(/\.[a-z]+$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const byFile = new Map(); // one per file name, the first found, as the app counts them
for (const f of raw.files) if (/\/refs\/[^/]+$/.test(f.p) && !byFile.has(base(f.p).toLowerCase())) byFile.set(base(f.p).toLowerCase(), f);
const sources = [...byFile.values()], garment = (p) => words(p).replace(/^(\d+ )+/, '').replace(/( \d+)+$/, '');
// a garment with at least two source photos, and a photo of ours outside refs that names it
let g = '', ours = null;
for (const s of sources) {
  const same = sources.filter((x) => garment(x.p) === garment(s.p));
  ours = raw.files.find((f) => !/\/refs\//.test(f.p) && ` ${words(f.p)} `.includes(` ${garment(s.p)} `));
  if (same.length > 1 && ours) { g = garment(s.p); break; }
}
const match = sources.filter((f) => garment(f.p) === g).map((f) => f.p), left = match.at(-1);
out.found = !!g && match.length > 1;

// 1. the guard on the Mac side
const refused = async (dir) => { try { await api('folder', { dir }); return false; } catch { return true; } };
out.guard = await refused(Catalog.roots.icl) && await refused(Catalog.roots.dbx) && await refused('/etc') && await refused(`${Catalog.roots.icl}/..`);

// 2. a card with both photos: they stay, the matching source photos fill the dock and the strip, nothing else
await put('f1', { title: 'promo shot, no S number', text: 'Photo 2 is the zoom.', points: ['Left hip lacing: now one X per pair of grommets', 'Right cuff: studs 3 x 3, same size'], left, right: ours.p });
await put('f2', { at: nowSec() - 5, title: 'promo shot, only ours', right: ours.p });
await put('f3', { at: nowSec() - 9, title: `promo ${g}, the sheet`, photos: [`${root}/promo review sheet 2026-11-20.jpg`] });
await wait(3600);
select('review', { cardId: 'f1' });
await dockUp();
const e = product(shownSku()), strip = $('ref-strip'), shown = [...$('drawer-body').querySelectorAll('.photo')].map((f) => f.dataset.path);
out.root = cardRoot(deskCard('f1')) === root && cardRoot({ right: left }) === root && cardRoot({ right: '/etc/x.jpg' }) === '';
out.pairStays = Pair.left === left && Pair.right === ours.p;
// the movable dock never has a source tab (2026-11-23); a card with no S number shows the card's own photos there, under From Claude
// only the card's photos of ours: its source photo for the left stays out of the dock (bug 2026-11-24)
const isOurs = (p) => DOCK_KINDS.includes((Catalog.byPath.get(p) || { kind: kindOf(folderRule(dirOf(p), Catalog.roots), base(p)) }).kind);
const cardOwn = [...new Set(cardPhotos(deskCard('f1')))].filter(isOurs);
out.noSourceInDock = !shown.includes(left) && cardOwn.length > 0;
out.dock = !$('drawer').hidden && Dock.tab === 'views' && shown.length === cardOwn.length && shown.every((p) => cardOwn.includes(p)) && !$('drawer-tabs').querySelector('[data-tab=ref]')
  // each batch of the card's photos is a row named by its date (2026-11-24), what it is in the tooltip
  && [...$('drawer-body').querySelectorAll('details[data-view=claude]')].every((row) => row.querySelector('b').textContent === daysWord([...row.querySelectorAll('.photo')].map((f) => (Catalog.byPath.get(f.dataset.path) || { m: deskCard('f1').at }).m))
    && /From Claude/.test(row.querySelector('summary').title));
out.onlySources = !!e && e.files.every((f) => f.kind === 'ref' && garment(f.p) === g) && !document.querySelector('#drawer .ver-btn') && currentViews(e).length === 0;
out.strip = !strip.hidden && strip.querySelectorAll('.rs-photo').length === match.length && strip.querySelector('.rs-photo.on')?.dataset.path === left && !strip.querySelector('.rs-older');
const pts = [...$('desk-banner').querySelectorAll('.card-points li')];
out.points = pts.length === 2 && pts[0].querySelector('b').textContent === 'Left hip lacing' && pts[0].querySelector('span').textContent === 'now one X per pair of grommets';
out.label = box.querySelector('.cmp-pane.a .cmp-label').textContent.startsWith('Reference');

// 3. flipping: a press in the strip, and the arrows, change the left only
const other = match.find((p) => p !== left);
{ const b = [...strip.querySelectorAll('.rs-photo')].find((x) => x.dataset.path === other); b.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest' }); const r = b.getBoundingClientRect();
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }
out.dockClick = Pair.left === other && Pair.right === ours.p;
const i = match.indexOf(Pair.left), list = refPhotos(e).map((f) => f.p);
key('ArrowRight');
out.arrows = Pair.left === list[(list.indexOf(other) + 1) % list.length] && Pair.right === ours.p && i >= 0;

// 4. a card that sent only ours: a matching source photo comes on the left; a sheet stays alone
select('review', { cardId: 'f2' });
await dockUp();
out.onlyOurs = Pair.right === ours.p && match.includes(Pair.left) && !$('drawer').hidden;
select('review', { cardId: 'f3' });
await dockUp();
out.sheetAlone = Pair.left === '' && /review sheet/.test(Pair.right);
// its title names the garment: the source photos are there to bring up beside the sheet
const stripNow = [...$('ref-strip').querySelectorAll('.rs-photo')].map((b) => b.dataset.path);
out.titleMatch = !$('drawer').hidden && stripNow.length === match.length && stripNow.every((p) => match.includes(p));
$('ref-strip').querySelector('.rs-photo').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: $('ref-strip').querySelector('.rs-photo').getBoundingClientRect().left + 5, clientY: $('ref-strip').querySelector('.rs-photo').getBoundingClientRect().top + 5 }));
dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
out.sourceBesideSheet = match.includes(Pair.left) && /review sheet/.test(Pair.right);

// 5. a card with a SKU is the product, as before
const sku = jobs().flatMap((l) => l.tasks).map((t) => t.sku).find((s) => s && defaultPair(product(s)).left && defaultPair(product(s)).right);
await put('f4', { title: `${sku} back view`, right: defaultPair(product(sku)).right });
await wait(3600);
select('review', { cardId: 'f4' });
await wait(600);
out.skuCard = shownSku() === sku && !product(sku).root && !$('drawer').hidden;
// a rescan keeps the stand-in's photos known
select('review', { cardId: 'f1' });
await dockUp();
await refreshAll();
await wait(800);
out.afterRefresh = !$('drawer').hidden && Catalog.byPath.has(match[0]) && product(shownSku())?.files.length === match.length;
// an older card's block of text is folded to two lines until it is clicked
await put('f5', { title: 'an old long card', text: 'word '.repeat(80), photos: [`${root}/promo review sheet 2026-11-20.jpg`] });
await wait(3600);
select('review', { cardId: 'f5' });
await wait(600);
const long = $('desk-banner').querySelector('.card-text.long'), folded = long?.getBoundingClientRect().height;
long?.click();
out.longFolded = !!long && folded < 50 && long.getBoundingClientRect().height > folded;
select('review', { cardId: 'f1' });
await dockUp();
out.errs = errs;
return JSON.stringify(out);
