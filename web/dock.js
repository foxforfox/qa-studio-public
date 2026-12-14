'use strict';
// QA Studio page, part 12 of 20: the dock: every photo we made of the product, by view and batch, by folder, and her notes; a click puts a photo on the right, a drag on either side (panes.js). Split out of viewer.js in the 2026-11-24 refactor.

// ---------- the dock: every photo we made of the product ----------
// Generated photos only. The source photos are in the strip under the stage, the one with Auto, and nowhere else.
// A generated photo goes by when it was made, not by its file name, so an outdated photo is never mistaken for the latest;
// a mask or a sheet keeps its name, which says what it is.
const DOCK_KINDS = KINDS.filter((k) => k !== 'ref');
const OURS_KINDS = new Set(['final', 'work', 'older']);
function drawerTabs(e) {
  const n = dockCount(e), tabs = DOCK_KINDS.filter((k) => e.counts[k]).map((k) => [k, KIND_WORD[k], e.counts[k]]);
  if (n) tabs.unshift(['views', 'By view', n]);
  if (e.notes) tabs.push(['notes', 'Notes', e.notes]);
  if (!tabs.some(([k]) => k === Dock.tab)) Dock.tab = tabs[0]?.[0] || '';
  return tabs.map(([k, label, n]) => `<button role="tab" data-tab="${k}" aria-selected="${k === Dock.tab}">${label} <span class="n">${n}</span></button>`).join('');
}
const sideOf = (path) => (path === (Pair.lock || Pair.left) ? 'Left' : path === Pair.right ? 'Right' : '');
// sub: the second line under a photo (By view: the folder it is in; else the view its name says).
let dockNow = new Set(); // the photos that are Now, marked so in every tab
// The newest photo we made of the open product: of the photos the By view tab shows open (the card's, the latest of each view), finished or in
// progress, the one whose file was written last. Marked "Newest" in the dock (inverse time badge + caption) and on the
// stage's name of the right photo (panes.js); one per product, so it never points at an older one (the green "Now" did).
let dockNewest = '';
function newestMade(e) {
  if (!e) return null;
  let best = null;
  for (const r of dockRows(e)) if (r.open) for (const { main } of r.pieces) if ((main.kind === 'final' || main.kind === 'work') && main.m && (!best || main.m > best.m)) best = main;
  return best;
}
// Every photo we made shows when it was made on its corner (2026-11-24, in place of "Now"): the time alone when its row's
// date already says the day (`day`, a toDateString), else the date and time; green = the photo of its view as it is now.
// The caption says what it is: the view, else the folder it is in.
function photo(f, { byView = false, edits = 0, open = false, edit = false, label = '', day = '' } = {}) {
  const on = sideOf(f.p), made = OURS_KINDS.has(f.kind), e = product(shownSku()), where = folderWords(f.dir).split(' › ').at(-1), now = dockNow.has(f.p), newest = made && f.p === dockNewest;
  const view = made && (VIEW_WORD[viewOf(e, f.p).key] || viewOf(e, f.p).key || '');
  const stamp = made && f.m ? (day && new Date(f.m * 1000).toDateString() === day ? timeWord(f.m) : madeAt(f.m)) : '';
  const sub = newest ? '<b class="newest-word">Newest</b>' : !made ? ago(f.m) : byView && !label && view ? esc(where) : '';
  return `<figure class="photo ${on ? 'on-screen' : ''}${edit ? ' edit' : ''}${newest ? ' newest' : ''}" data-path="${esc(f.p)}" title="${esc(byView ? `${folderWords(f.dir)} › ${base(f.p)}` : base(f.p))} · click: on the right · drag: onto either side">
    <img loading="lazy" decoding="async" src="${esc(thumbURL(f.p))}" alt="">
    ${stamp ? `<span class="time-mark${now ? ' now-mark' : ''}" title="Made ${esc(madeAt(f.m))}${newest ? ' · the newest photo of this product' : now ? ' · the photo of this view as it is now' : ''}">${esc(stamp)}</span>` : ''}${strokesOf(f.p).length ? '<span class="drawn-mark">drawn on</span>' : ''}
    ${edits ? `<button class="edits-btn" data-act="edits" aria-pressed="${open}" title="${plural(edits, 'step')} of this photo (audits, masks, before copies). Click to ${open ? 'fold them away' : 'unfold them'}">${open ? '−' : '+'}${edits}</button>` : ''}
    <figcaption>${tagDots(f.t)}<span class="fname">${esc(label || (made ? view || where : base(f.p).replace(/\.[a-z]+$/i, '')))}</span><span class="when">${sub}</span>
      ${f.c ? `<span class="pnote">${esc(f.c)}</span>` : ''}</figcaption>
  </figure>`;
}
// The By view tab: the photos Claude put on the open card first, then one row per view. In a view's row each piece of work is one
// photo, its result; the steps that made it (audits with red boxes, masks, before copies) fold out of it (+N).
const editsOpen = new Set(); // results whose steps she unfolded
// Only what we made: a source photo the card brought for the left (a reference photo, a likeness, a crop) stays out of the
// dock (bug 2026-11-24: S9000001_0110 from sources/ showed in a dock row with a Left tag).
function cardBlock() {
  const c = openCard(), ps = c ? [...new Set(cardPhotos(c))] : [];
  const files = ps.map((p) => Catalog.byPath.get(p) || { p, m: c.at, kind: Catalog.roots ? kindOf(folderRule(dirOf(p), Catalog.roots), base(p)) : 'work', dir: dirOf(p) }).filter((f) => DOCK_KINDS.includes(f.kind));
  return files.length ? { key: 'claude', claude: true, now: '', files } : null;
}
// The By view tab, since 2026-11-24 the LATEST of each view: the photos Claude put on the open card, then one
// photo per view as it stands (the steps that made it fold out of it, +N), then, folded, the views the current set
// leaves out and the photos whose names say no view. The older versions of a view are on the photo itself: Time Machine (the clock)
// and the arrows beside it (history.js).
function dockRows(e) {
  const rows = [], card = cardBlock(), blocks = viewBlocks(e);
  if (card) rows.push({ key: 'claude', word: 'From Claude', says: 'the photos on this card', pieces: card.files.map((f) => ({ main: f, edits: [] })), open: true });
  const onCard = new Set(card?.files.map((f) => f.p)); // a photo on the card shows once, with the card's
  const latest = blocks.filter((b) => b.key && !b.past).map((b) => ({ ...foldEdits(b.files, b.now)[0], view: b.key })).filter((x) => !onCard.has(x.main.p));
  if (latest.length) rows.push({ key: 'latest', word: 'Latest of each view', says: `${plural(latest.length, 'view')} · ← → step through them · older ones: Time Machine, the clock under the photos`, pieces: latest, open: true });
  const past = blocks.filter((b) => b.past).map((b) => ({ ...foldEdits(b.files)[0], view: b.key }));
  if (past.length) rows.push({ key: 'past', word: 'Past views', says: 'not in the current set', pieces: past, open: false });
  const loose = blocks.find((b) => !b.key);
  if (loose) rows.push({ key: 'loose', word: 'View not named', says: 'the file names don’t say which view', pieces: foldEdits(loose.files), open: false });
  // the open groups go by batch, and every batch by when it was made, newest at the left, the card's with the rest;
  // the folded groups stay whole, at the end
  const newest = (r) => Math.max(0, ...r.pieces.map((x) => x.main.m || 0));
  const batches = rows.filter((r) => r.open).flatMap((r) => batchesOf(r.pieces).map((pieces, i) => ({ ...r, pieces, batch: i })));
  return [...batches.sort((a, b) => newest(b) - newest(a)), ...rows.filter((r) => !r.open)];
}
// Photos made together: a gap of more than BATCH_GAP between one photo and the next starts a new batch. Newest batch
// first, and inside a batch the newest photo first (made at the same time: by view).
const BATCH_GAP = 30 * 60;
function batchesOf(pieces) {
  const by = [...pieces].sort((a, b) => (b.main.m || 0) - (a.main.m || 0)), batchOf = new Map();
  let n = 0;
  by.forEach((x, i) => { if (i && (by[i - 1].main.m || 0) - (x.main.m || 0) > BATCH_GAP) n++; batchOf.set(x, n); });
  return [...Array(n + 1)].map((_, k) => by.filter((x) => batchOf.get(x) === k)).filter((b) => b.length); // by: newest first, a stable sort keeps the view order for a tie
}
// "1:30am – 2:05am", or one time when they were all made in the same minute.
function timesWord(secs) {
  const s = secs.filter((x) => x > 0);
  if (!s.length) return '';
  const a = timeWord(Math.min(...s)), b = timeWord(Math.max(...s));
  return a === b ? a : `${a} – ${b}`;
}
const dockCount = (e) => dockRows(e).reduce((n, r) => n + r.pieces.length, 0);
// A row is named by the date of its photos alone (2026-11-24); what the row is (From Claude, Latest of each view, Past
// views, View not named) is in its tooltip.
function viewRow(r) {
  const secs = r.pieces.map((x) => x.main.m), days = new Set(secs.filter((s) => s > 0).map((s) => new Date(s * 1000).toDateString()));
  const day = days.size === 1 ? [...days][0] : '';
  const tiles = r.pieces.map(({ main, edits, view }) => { const open = editsOpen.has(main.p), word = view && (VIEW_WORD[view] || view);
    return photo(main, { byView: true, edits: edits.length, open, day, label: word ? word[0].toUpperCase() + word.slice(1) : '' })
      + (open ? edits.map((f) => photo(f, { byView: true, edit: true, day })).join('') : ''); });
  return `<details class="folder view-block" data-view="${esc(r.key)}" ${r.batch !== undefined ? `data-batch="${r.batch}"` : ''} ${r.open ? 'open' : ''}>
    <summary title="${esc(`${r.word} · ${r.says}`)}"><span class="fw"><b>${esc(daysWord(secs) || r.word)}</b>${day ? ` <span class="quiet">${esc(timesWord(secs))}</span>` : ''}</span><span class="n">${r.pieces.length}</span><span></span><span></span></summary>
    <div class="photos">${tiles.join('')}</div>
  </details>`;
}
function folderBlock(dir, files, open) {
  const m = Catalog.dirMeta.get(dir) || {};
  return `<details class="folder" data-dir="${esc(dir)}" ${open ? 'open' : ''}>
    <summary title="${esc(folderWords(dir))}"><span class="fw">${tagDots(m.t)}<span class="fw-long">${esc(folderWords(dir))}</span><span class="fw-short">${esc(folderWords(dir).split(' › ').at(-1))}</span></span><span class="n">${files.length}</span>
      ${skuOf(dir) ? '<button class="link" data-act="folder-note" title="Flag or note this folder">Flag or note</button>' : '<span></span>'}
      <button class="link" data-act="folder-reveal">Show in Finder</button>
      ${m.c ? `<span class="pnote">${esc(m.c)}</span>` : ''}</summary>
    <div class="photos">${files.map((f) => photo(f)).join('')}</div>
  </details>`;
}
// Motion (core.js): another product, card or tab brings its photos up into place one after the other; a redraw of the
// same ones (a rescan, a mark, a fold of edits) does not.
let dockShown = '';
function renderDrawer() {
  drawDrawer();
  const e = product(shownSku()), sig = e ? `${e.sku}|${Dock.tab}|${openCard()?.id || ''}` : '';
  if (sig === dockShown) return;
  const was = dockShown;
  dockShown = sig;
  if (!was || !sig || stepIsRapid('item')) return;
  [...$('drawer-body').querySelectorAll('.photo, .notes li, .dock-empty')].slice(0, 14).forEach((el, i) => fadeIn(el, { y: 6, ms: 220, delay: i * 16 }));
}
function drawDrawer() {
  const e = product(shownSku());
  $('drawer').hidden = $('split-drawer').hidden = $('dock-pop').hidden = !e;
  if (!e) return;
  $('drawer-tabs').innerHTML = drawerTabs(e);
  dockNow = new Set(currentViews(e).map((f) => f.p));
  dockNewest = newestMade(e)?.p || '';
  if (!Dock.tab) { $('drawer-body').innerHTML = '<p class="dock-empty">Nothing generated for this one yet. The reference photos are in the strip under the photos.</p>'; return; }
  if (Dock.tab === 'notes') {
    const notes = [...e.dirs.map((p) => ({ p, isDir: true, ...Catalog.dirMeta.get(p) })), ...e.files].filter((m) => m.c);
    $('drawer-body').innerHTML = `<ul class="notes">${notes.map((m) => `
      <li data-path="${esc(m.p)}" ${m.isDir ? 'data-dir="1"' : ''}>
        ${m.isDir ? '<span class="thumb none">Folder</span>' : `<img class="thumb" loading="lazy" src="${esc(thumbURL(m.p, 120))}" alt="">`}
        <div><span class="fw">${tagDots(m.t)}${esc(m.isDir ? folderWords(m.p) : paneLabel(m.p))}</span><p>${esc(m.c)}</p></div>
      </li>`).join('')}</ul>`;
    return;
  }
  if (Dock.tab === 'views') { $('drawer-body').innerHTML = dockRows(e).map(viewRow).join(''); paintCardMarks(); return; }
  // One block per folder, newest first; the newest few open.
  const groups = new Map();
  for (const f of e.files) if (f.kind === Dock.tab) (groups.get(f.dir) || groups.set(f.dir, []).get(f.dir)).push(f);
  $('drawer-body').innerHTML = [...groups].map(([dir, fs], i) => folderBlock(dir, fs, i < 3 || groups.size < 6)).join('');
}
$('drawer-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  Dock.tab = b.dataset.tab;
  openDrawer(); // a folded drawer comes back when a tab is chosen
  renderDrawer();
});
$('drawer-body').addEventListener('click', (e) => {
  const btn = e.target.closest('button'), fig = e.target.closest('.photo'), folder = e.target.closest('details.folder');
  if (btn?.closest('summary')) e.preventDefault(); // the folder's buttons don't fold it
  if (btn?.dataset.act === 'folder-reveal') return api('reveal', { path: folder.dataset.dir }).catch(showError);
  if (btn?.dataset.act === 'folder-note') return noteOn(folder.dataset.dir, true);
  if (fig && btn?.dataset.act === 'edits') { const p = fig.dataset.path; if (!editsOpen.delete(p)) editsOpen.add(p); return renderDrawer(); }
  if (fig) return showFromDock(fig.dataset.path);
  const note = e.target.closest('.notes li');
  if (note?.dataset.dir) noteOn(note.dataset.path);
  else if (note) show(note.dataset.path);
});
// A folder (a row of the dock) opening or shutting: its photos come up into place and the folders beside or below it
// slide over instead of jumping (motion: core.js). Where everything was is taken as the click lands, before it folds.
let foldersWere = null;
$('drawer-body').addEventListener('click', (e) => {
  if (!motionOK() || !e.target.closest('details.folder > summary') || e.target.closest('button')) return;
  foldersWere = new Map([...$('drawer-body').querySelectorAll('details.folder')].map((d) => [d, d.getBoundingClientRect()]));
}, true);
$('drawer-body').addEventListener('toggle', (e) => {
  const d = e.target, was = foldersWere;
  if (!d.matches?.('details.folder')) return;
  foldersWere = null;
  if (!was || !motionOK()) return;
  if (d.open) fadeIn(d.querySelector('.photos'), { y: 4 });
  for (const [f, r] of was) {
    if (!f.isConnected) continue;
    const now = f.getBoundingClientRect(), dx = r.left - now.left, dy = r.top - now.top;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) animateOnce(f, [{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }]);
  }
}, true);
// The short photo strip runs sideways: an up-and-down wheel moves along it.
$('drawer-body').addEventListener('wheel', (e) => {
  if (!appEl.classList.contains('strip') || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
  e.preventDefault();
  e.currentTarget.scrollLeft += e.deltaY;
}, { passive: false });
$('drawer-body').addEventListener('dblclick', (e) => {
  const fig = e.target.closest('.photo');
  if (fig) api('open', { path: fig.dataset.path }).catch(showError);
});
// Mark which photos are on screen without redrawing the drawer.
function paintOnScreen() {
  for (const fig of $('drawer-body').querySelectorAll('.photo')) {
    fig.classList.toggle('on-screen', !!sideOf(fig.dataset.path)); // outlined; which side it is on is its name on the stage
  }
}


// ---------- older versions and past views: in the dock, under "By view" ----------
// (They were a list that opened upward from an arrow; on 2026-11-23 it was folded into the dock, so there are two
// places for photos and not three.) A click on any photo of ours puts it on the right; a drag
// puts it on either side (panes.js; the Left / Right tags it replaced, 2026-11-23 to 11-24, are gone). No hovering: nothing lands on the left by itself.
function showFromDock(path) { stepped('photo'); show(path, Catalog.byPath.get(path)?.kind === 'ref' ? 'left' : 'right'); }
