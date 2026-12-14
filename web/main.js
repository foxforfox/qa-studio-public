'use strict';
// QA Studio page, part 20 of 20: keyboard and start-up.

// Keys, for when the hands are already on the keyboard (every one also has a button):
// J / K or ↓ / ↑ next and previous product · ← / → one photo at a time (Shift: the reference photos) ·
// G looks good · N needs work · F flag · 1–5 compare modes · B big view (Esc comes back) ·
// D draw on the photo (Esc or D when done).
// The keys, one per thing to do; she can set her own in Setup › Keys. A key is one character; arrows, Esc and Return stay as they are. Undoing
// a line is ⌘Z only, never a plain key.
// Saved per Mac with the other settings (Setup.keys, only the ones she changed); the menu bar shows the keys in use.
const KEY_DEFAULTS = {
  nextItem: 'j', prevItem: 'k', good: 'g', needs: 'n', flag: 'f', draw: 'd', history: 'h', newest: 'u',
  big: 'b', help: '?', side: '1', swipe: '2', onion: '3', flicker: '4', diff: '5',
};
const KEY_WORDS = {
  nextItem: 'Next product', prevItem: 'Previous product', good: 'Looks good', needs: 'Needs work', flag: 'Flag the photo',
  draw: 'Draw (on and off)', history: 'Time Machine', newest: 'Back to the newest (in Time Machine)',
  big: 'Big view', help: 'How to use QA Studio', side: 'Side by side', swipe: 'Slider', onion: 'See-through', flicker: 'Blink', diff: 'Differences',
};
const MODES = ['side', 'swipe', 'onion', 'flicker', 'diff'];
const keyFor = (action) => Setup.keys?.[action] || KEY_DEFAULTS[action];
const actionOfKey = (e) => { const k = e.key.length === 1 ? e.key.toLowerCase() : ''; return (k && Object.keys(KEY_DEFAULTS).find((a) => keyFor(a) === k)) || ''; };
document.addEventListener('keydown', (e) => {
  // A slider (photo size, see-through, pen) is not typing: ← and → still step one photo there.
  const field = e.target.closest?.('input,textarea,select'), arrow = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
  if ((field && !(arrow && field.type === 'range')) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  const act = actionOfKey(e);
  if (adjusting()) { // lining up the left photo (panes.js): Return keeps it, Esc leaves it as it was, the Draw key draws
    if (e.key === 'Enter') { e.preventDefault(); return endAdjust(true); }
    if (e.key === 'Escape') return endAdjust(false);
    if (act !== 'draw') return;
    endAdjust(true);
  }
  if (Ink.on) { // while drawing only the Draw key and Esc do anything here (undo: draw.js): a stray G must not decide a product
    if (act === 'draw' || e.key === 'Escape') setDrawing(false);
    return;
  }
  if (arrow) { e.preventDefault(); return stepPhoto(e.key === 'ArrowRight' ? 1 : -1, e.shiftKey); }
  if (e.key === 'Escape' && Story.open) return setStory(false);
  if (TimeMachine.open && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); return e.key === 'ArrowUp' ? tmOlder() : tmNewer(); }
  if (act === 'history') return setHistory(!TimeMachine.open);
  if (act === 'newest' && TimeMachine.open) return tmNow();
  if (e.key === 'Escape' && TimeMachine.open) return setHistory(false);
  if (act === 'nextItem' || e.key === 'ArrowDown') { e.preventDefault(); return stepItem(1); }
  if (act === 'prevItem' || e.key === 'ArrowUp') { e.preventDefault(); return stepItem(-1); }
  if (act === 'good') return decide('good');
  if (act === 'needs' && (App.item?.sku || App.item?.cardId)) return decide('needs');
  if (act === 'flag' && Dock.noteFor) return setFlag(Dock.noteFor, !isFlagged(metaOf(Dock.noteFor)));
  if (act === 'draw') return setDrawing(true);
  if (act === 'help') return showHelp();
  if (act === 'big') return setBigView(!bigView);
  if (e.key === 'Escape' && bigView) return setBigView(false);
  if (MODES.includes(act)) document.querySelector(`#compare-modes [data-mode=${act}]:not(:disabled)`)?.click();
});

// ---------- the Mac menu bar: every button, with its key ----------
// The menus are built by the Mac side (mac/main.swift
// buildMenu); an item calls menuAction with its name, which presses the same button or runs the same thing as the key.
// The keys themselves stay here (the keydown handler above): the menu only shows them, so a key is never done twice.
const press = (sel) => { const b = document.querySelector(sel); if (b && !b.disabled && b.offsetParent !== null) { b.click(); return true; } return false; };
const noteBtn = (act) => press(`#note-bar [data-act=${act}]`) || toast('Put a photo on the right first');
const MENU = {
  setup: () => showSetup(), help: () => showHelp(), refresh: () => refreshAll(),
  reveal: () => noteBtn('reveal'), open: () => noteBtn('open'), flag: () => noteBtn('flag'), note: () => { const t = $('note-text'); if (t) t.focus(); },
  copySku: () => press('#v-head [data-act=copy]') || press('#v-head .sku-copy[data-act=product]') || toast('No product open'),
  good: () => decide('good'), needs: () => decide('needs'), skip: () => press('#v-head [data-v=skip]'),
  send: () => (openCard() ? sendCard() : toast('No card from Claude open')), dismiss: () => (openCard() ? dismissCard() : toast('No card from Claude open')),
  nextItem: () => stepItem(1), prevItem: () => stepItem(-1), nextPhoto: () => stepPhoto(1), prevPhoto: () => stepPhoto(-1),
  nextRef: () => stepPhoto(1, true), prevRef: () => stepPhoto(-1, true), auto: () => setAuto(!Pair.auto),
  side: () => press('#compare-modes [data-mode=side]'), swipe: () => press('#compare-modes [data-mode=swipe]'), onion: () => press('#compare-modes [data-mode=onion]'),
  flicker: () => press('#compare-modes [data-mode=flicker]'), diff: () => press('#compare-modes [data-mode=diff]'),
  fit: () => press('#cmp-fit'), actual: () => press('#cmp-actual'), big: () => setBigView(!bigView),
  history: () => setHistory(!TimeMachine.open), older: () => tmOlder(), newer: () => tmNewer(), newest: () => tmNow(),
  draw: () => setDrawing(!Ink.on), undoLine: () => (Ink.on ? press('#draw-undo') : toast('Not drawing: D starts')), clear: () => (Ink.on ? press('#draw-clear') : toast('Not drawing: D starts')),
  hideInk: () => press('#draw-hide') || setInkHidden(!Ink.hidden),
  adjust: () => (adjusting() ? endAdjust(true) : startAdjust()), adjustReset: () => (adjusting() ? resetAdjust() : toast('Click the left photo\'s name first')),
  leftBack: () => leftBack(), rightBack: () => rightBack(),
  story: () => noteBtn('story'), tour: () => showTour(), hoverHelp: () => setHoverHelp(!Tour.hovering),
  headSize: () => setCompact(!compactOn()),
};
for (const [i, [name]] of INK_COLOURS.entries()) MENU[`pen${i}`] = () => { if (!Ink.on) setDrawing(true); press(`#draw-tools .swatch:nth-of-type(${i + 1})`); };
function menuAction(name) { try { MENU[name]?.(); } catch (e) { showError(e); } }

// ---------- Refresh: the button beside the window's title, and ⌘R ----------
// Looks at
// everything again, now: the photo folders, what Claude sent, the drawings, the version. The open product goes
// back to its newest photos, and photos already on screen are fetched fresh.
let refreshing = false;
async function refreshAll() {
  if (refreshing) return;
  refreshing = true;
  api('spin', { on: true }).catch(() => {}); // the ↻ turns until this is done (an older app has no spin: no matter)
  toast('Refreshing…', 60_000);
  try {
    await flushAll();
    for (let i = 0; Catalog.loading && i < 100; i++) await new Promise((r) => setTimeout(r, 100)); // a look already under way finishes first
    const before = Catalog.sig;
    fullPhotos.clear();
    Story.at = 0;
    await scanCatalog();
    await Promise.all([deskChanged(), loadInk()]);
    if (App.item?.sku && product(App.item.sku)) openItem({ ...App.item }); // its newest photos, not the ones picked earlier
    checkVersion();
    toast(Catalog.sig === before ? 'Up to date. Nothing new since the last look.' : 'Refreshed: the photos changed.');
  } catch (e) { showError(e); } finally { refreshing = false; api('spin', { on: false }).catch(() => {}); }
}

// ---------- help, and staying up to date ----------
function showHelp() { if (!$('help-dialog').open) $('help-dialog').showModal(); }
$('help').addEventListener('click', showHelp);
$('help-close').addEventListener('click', () => $('help-dialog').close());
$('help-dialog').addEventListener('click', (e) => { if (e.target === $('help-dialog')) $('help-dialog').close(); });

// A newer QA Studio in the synced folder (mac/Update.swift): one button brings it in.
// "newer": only the page changed, a reload is enough. "update": the Mac side changed too, the app rebuilds itself.
async function checkVersion() {
  if (!native) return;
  let v;
  try { v = await api('version'); } catch { return; } // an older app that doesn't know the question
  const b = $('update');
  b.hidden = !(v.update || v.newer);
  b.dataset.kind = v.update ? 'update' : 'reload';
  b.textContent = v.update ? 'New version ready · Update' : 'New version ready · Reload';
  b.disabled = false;
}
$('update').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  try {
    await flushAll();
    if (b.dataset.kind === 'reload') return await api('reloadWeb');
    b.textContent = 'Updating… the app will reopen';
    await api('update');
  } catch (err) { showError(err); checkVersion(); }
});
addEventListener('focus', checkVersion);

(async function start() {
  try {
    App.data = await readJobs() || seed(); // a first run starts from the seed; it is saved with her first change
  } catch (e) {
    // The jobs file is there but could not be read. Show no jobs and save nothing, so it is never overwritten.
    App.data = { ui: {}, lists: [] };
    readOnly = String(e.message || e);
    $('save-state').textContent = `Your jobs couldn’t be read (${readOnly}). Nothing is being saved. Quit and reopen QA Studio.`;
    $('alert').textContent = 'Your jobs couldn’t be read, so nothing is being saved. Quit and reopen QA Studio.';
    $('alert').hidden = false;
  }
  // Start where she left off; the first time, on what waits for her. #all or #S9000010 opens those directly (testing).
  const hash = location.hash.slice(1), saved = savedOpenList();
  openList = saved;
  if (!(['review', 'said', 'answered', 'recent', 'flagged', 'all'].includes(openList) || currentJob())) openList = 'review';
  if (hash === 'all' || skuOf(hash)) openList = 'all';
  select(openList);
  if (skuOf(hash)) openItem({ sku: skuOf(hash) });
  // The photos: first the last scan kept on disk (there at once), then a fresh look. Setup first: its folder words sort them.
  await loadSetup();
  await scanCatalog({ cached: true });
  scanCatalog();
  await deskChanged(); // anything Claude sent while the app was closed
  // Something waits for her: that comes first. Nothing waiting and nothing on screen: the latest work.
  // A link that started the app wins over both: she asked for that product.
  for (const link of linksWaiting.splice(0)) openFromLink(link);
  if (linkOpened || hash) { /* stay on what was asked for */ }
  else if (waitingCards().length && selKey() !== 'review') select('review');
  else if (selKey() === 'review' && !Column.rows.length) select('recent');
  loadInk();     // drawings made earlier, or on the other Mac
  checkVersion();
  // Once, the first time this version opens: say what is new, and where the help is.
  try {
    if (!localStorage.getItem('qa.tip.5')) {
      localStorage.setItem('qa.tip.5', '1');
      toast('New: drag a row up or down to reorder it, or onto a list at the left to move it there. The six dots on a row hand it to Claude. Press ? for more.', 10000);
    }
  } catch { /* no storage: no tip */ }
})();
