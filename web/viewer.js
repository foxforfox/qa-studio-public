'use strict';
// QA Studio page, part 10 of 20: the product. Top: what it is and the decision (Looks good / Needs
// work / Skip). Middle: the reference photo next to ours, with the reference photos to flip through under
// it. Under that: the flag and note for the photo being checked, and what is known about how it was
// made. Bottom: every photo of the product, by kind; clicking one puts it on screen.
// Old on the left, new on the right (2026-11-18): the reference photos and older versions of
// ours go left, the photo being checked stays right.

const Dock = { tab: '', noteFor: '' }; // drawer tab; the photo or folder the note box writes to

// The pair a product opens with: the one she last looked at (a product in a job remembers it),
// else the newest reference photo next to our newest.
// A remembered photo of ours gives way to a newer one: the newest work is what needs checking.
function pairFor(sku) {
  const t = taskFor(sku)?.task, d = defaultPair(product(sku));
  const ours = Catalog.byPath.get(t?.b), newest = Catalog.byPath.get(d.right);
  return { left: (t?.a && Catalog.byPath.has(t.a) && t.a) || d.left, right: ours && !(newest?.m > ours.m) ? t.b : d.right };
}

// The product whose photos fill the drawer: the open product, or the one a card from Claude is about.
const shownSku = () => App.item?.sku || openCard()?.sku || cardProject(openCard());
// A card with no SKU: its folder is read, and once that is here the source photos that match the card fill the
// dock and the strip to flip through. The photos the card brought stay as they are.
async function syncProject(card = openCard()) {
  if (!card || card.sku || isWorking(card)) return;
  const had = Projects.by.get(Projects.ofCard.get(card.id)), e = await loadProject(card);
  // by id: the desk is read again whenever a card file changes (opening one marks it seen), and that makes new card objects
  if (e === had || openCard()?.id !== card.id) return;
  card = openCard();
  if (e && !Pair.picked) {
    // a card that sent only ours gets the source photo of the same garment on the left; a sheet stays alone
    if (!card.left && Pair.right && !SHEET_NAME.test(base(Pair.right))) Pair.left = refForAngle(e, Pair.right) || Pair.left;
  }
  renderViewer({ keepTyping: true });
  pairChanged({ keepView: pairKey() === App.compare.key }); // also when the pair is the same: its labels now say what the photos are
}

// Every list is an alias of the product, never a copy. A card about a product opens that product, and a
// product opened from any list (To review, Mentioned in chat, a job, a search) brings the card from Claude that waits
// for her about it: the same photos come up wherever she clicks it, what to review on the right and leftmost in the
// dock, the card's buttons on top. `bare`: the product alone ("Open the product by itself" on a card).
function aliasOf(item) {
  if (item.cardId) { const c = deskCard(item.cardId); return c?.sku && !isWorking(c) ? { sku: c.sku, cardId: c.id } : { cardId: item.cardId }; }
  if (!item.sku) return item;
  if (item.bare) return { sku: item.sku, bare: true };
  const c = waitingFor(item.sku);
  return c ? { sku: item.sku, cardId: c.id } : { sku: item.sku };
}
function openItem(item) {
  const want = aliasOf(item), sku = want.sku || deskCard(want.cardId)?.sku;
  if (sku && Catalog.bySku.get(sku)?.loaded === false) {
    App.item = want; // the click counts at once; the photos come in the next moment
    markCurrentItem();
    return loadProducts([sku]).then(() => { if (sameItem(App.item, want)) { App.item = null; openItem(item); } });
  }
  flushNote(); keepReply();
  App.item = aliasOf(item);
  item = App.item;
  Pair.picked = false;
  const card = openCard(), e = product(shownSku());
  Object.assign(Pair, { lock: '', peek: '', auto: true }, card ? cardPair(card) : item.sku ? pairFor(item.sku) : { left: '', right: '' });
  // The left starts on the reference photo of the same side as ours, when the names say which
  // (a card that brought its own left photo keeps it; a sheet stays alone).
  if (e && Pair.left && !card?.left) matchAngle();
  Dock.tab = !e ? '' : dockCount(e) ? 'views' : e.counts.final ? 'final' : e.counts.work ? 'work' : ''; // the dock opens on what we made, by view; drawerTabs settles the rest
  if (card) markSeen(card);
  Dock.noteFor = Catalog.byPath.has(Pair.right) ? Pair.right : ''; // Finder notes only go on photos the catalogue knows
  markCurrentItem();
  renderViewer();
  pairChanged();
  preloadNeighbours();
  syncProject(card);
  askPoses(); // the sides of photos whose names don't say, read from the pictures
}
// The products either side are fetched ahead, so J / K and the next one after a decision open at once.
const preloadNeighbours = debounce(() => {
  const i = Column.rows.findIndex((r) => sameItem(itemOfRow(r), App.item));
  const near = i < 0 ? [] : [Column.rows[i + 1], Column.rows[i - 1]];
  loadProducts(near.map((r) => r?.sku || (r?.card && r.card.sku)).filter(Boolean)).then(() => { for (const r of near) {
    const p = r?.card ? cardPair(r.card) : r?.sku ? pairFor(r.sku) : null;
    if (p) { preload(p.left); preload(p.right); }
  } });
}, 350);

// Put a photo on screen. The reference photos go left, every photo of ours goes right, older ones too;
// a photo dragged from the dock goes on the side it is let go on (panes.js). A left photo she picks herself stays (Auto goes
// off); a new photo of ours brings the reference photo of the same side.
function show(path, side) {
  const kind = Catalog.byPath.get(path)?.kind;
  side ||= kind === 'ref' ? 'left' : 'right';
  Pair.peek = Pair.lock = '';
  if (side === 'left') { Pair.left = path; Pair.auto = false; } else {
    if (Pair.right && Pair.right !== path) Pair.prevRight = Pair.right;
    Pair.right = path;
    flushNote(); Dock.noteFor = Catalog.byPath.has(path) ? path : '';
    if (Pair.auto) matchAngle();
  }
  Pair.picked = true;
  const t = App.item?.sku && taskFor(App.item.sku)?.task;
  if (t) { t.a = Pair.left; t.b = Pair.right; save(); }
  leftChanged({ keepView: side === 'left' });
  if (side === 'right') { renderNoteBar(); renderStory(); askPoses(); }
}
// The left side changed: the marks in the strips follow, and the stage is drawn again.
function leftChanged({ keepView = true } = {}) {
  paintOnScreen(); renderRefStrip(); pairChanged({ keepView }); renderTMSoon();
  if (App.item?.cardId) { renderHead(); paintCardMarks(); } // the marks follow the photo on the right
}
// Which way each photo faces, for the ones whose names don't say: the reference photos of the product, the views of
// ours, and the photo on the right. Asked of the Mac side once per photo (catalog.js Poses); when the answers come,
// the left follows the right again, unless she picked the left herself (Auto off) or holds one there.
async function askPoses(e = product(shownSku())) {
  if (!e || !native) return;
  const want = [...new Set([...refPhotos(e), ...currentViews(e)].map((f) => f.p).concat(Pair.right || []))].filter((p) => !viewOf(e, p).angle && !Poses.has(p));
  if (!want.length) return;
  let got;
  try { got = await api('poses', { paths: want.slice(0, 80) }); } catch { return; } // an older Mac side: the names alone
  for (const [p, a] of Object.entries(got || {})) Poses.set(p, a);
  if (shownSku() !== e.sku || !Pair.auto || Pair.lock || Pair.peek) return;
  const card = openCard();
  if (card?.left && Pair.left === card.left && Pair.right === cardPair(card).right) return; // the pair the card sent stays until she changes the right
  const before = Pair.left;
  if (matchAngle() && Pair.left !== before) leftChanged();
}
// The reference photo of the same side as ours goes on the left, when the file names (or the picture, askPoses) say which one that is.
function matchAngle() {
  const p = refForAngle(product(shownSku()), Pair.right);
  if (p) Pair.left = p;
  return !!p;
}
function setAuto(on) {
  Pair.auto = on;
  if (on) { Pair.lock = Pair.peek = ''; if (!matchAngle()) toast('The file names don’t say which side these show, so flip through them yourself'); }
  leftChanged();
}
// An older version of ours held on the left, against the photo being checked, until its × is pressed.
function holdOlder(path) { Pair.lock = path; Pair.peek = ''; leftChanged(); }
function letGo() { Pair.lock = Pair.peek = ''; leftChanged(); }
function peek(path) {
  if (Pair.peek === path) return;
  Pair.peek = path;
  pairChanged({ keepView: true });
}

// ← and →: one view at a time, through the views
// of ours as they stand now: the newest photo of each view, never the versions before it (those are in the
// dock, under By view). With Shift it is the reference photos that flip on the left.
function stepPhoto(d, refs) {
  const e = product(shownSku());
  if (!e) return;
  refs ||= !!e.root; // a card with no SKU has only source photos to step through
  const list = (refs ? stripPhotos(e) : currentViews(e)).map((f) => f.p);
  if (!list.length) return;
  const now = refs ? Pair.left : Pair.right;
  let i = list.indexOf(now);
  // on an older version of a view: step from that view's place in the row
  if (i < 0 && !refs && viewOf(e, now).key) i = list.findIndex((p) => viewOf(e, p).key === viewOf(e, now).key);
  const next = i < 0 ? list[d > 0 ? 0 : list.length - 1] : list[(i + d + list.length) % list.length];
  stepped('photo'); // her own step (motion: arrows held down show each photo at once)
  show(next, refs ? 'left' : undefined);
  for (const fig of $('drawer-body').querySelectorAll('.photo')) if (fig.dataset.path === next) { fig.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: motionOK() && !stepIsRapid('photo') ? 'smooth' : 'auto' }); break; }
}

// ---------- the reference photos to flip through, under the stage ----------
// Click one, or press and drag
// across them: the left side follows. Auto = the left follows the side ours shows. An older version held
// on the left shows here with its ×.
// The strip holds the reference photos of the product; the other source photos (the model's likeness, styling
// references) wait behind "+N sources" and come after them when asked for, for that product only.
let stripAllFor = '';
const stripPhotos = (e) => [...refPhotos(e), ...(e && stripAllFor === e.sku ? otherSources(e) : [])];
// It stays while a product is open: it used
// to go for a product with one reference photo (51 products) or none (150) and while drawing, so the stage's tools
// jumped and the strip seemed to vanish. Now one photo shows as one, none says so, and drawing keeps it.
function renderRefStrip() {
  const el = $('ref-strip'), e = product(shownSku()), refs = stripPhotos(e), more = otherSources(e).length, all = !!e && stripAllFor === e.sku, was = el.hidden;
  el.hidden = !e || !(Pair.left || Pair.right);
  const sig = el.hidden ? '' : [e?.sku, Catalog.sig, refs.length, Pair.lock, more, all].join('|');
  const rebuilt = !el.hidden && el.dataset.sig !== sig;
  if (rebuilt) {
    el.innerHTML = `
      ${refs.length > 1 ? '<button class="rs-auto" data-act="auto" title="Auto: the left shows the reference photo of the same side as ours (front, side, back…), when the file names say which. Picking a left photo yourself turns it off.">Auto</button>' : ''}
      ${Pair.lock ? `<span class="rs-lock" title="${esc(base(Pair.lock))}"><img src="${esc(thumbURL(Pair.lock, 120))}" alt="">Ours on the left<button class="icon" data-act="unlock" title="Back to the reference photo" aria-label="Back to the reference photo">${icon('x')}</button></span>` : ''}
      ${refs.length || Pair.lock ? '' : '<span class="rs-none">No reference photos found for this product</span>'}
      <div class="rs-photos">${refs.length ? refs.map((f) => `<button class="rs-photo" data-path="${esc(f.p)}" title="${esc(base(f.p))}${viewOf(e, f.p).angle ? ` · ${esc(angleWord(viewOf(e, f.p).angle))}` : ''}"><img loading="lazy" draggable="false" src="${esc(thumbURL(f.p, 120))}" alt=""></button>`).join('') : ''}</div>
      <span class="rs-count"></span>
      ${more ? `<button class="rs-more" data-act="sources" aria-pressed="${all}" title="${all ? 'Show only the reference photos of the product' : `${plural(more, 'other source photo')}: the model’s likeness, styling references, prepared crops. Click to show them here too.`}">${all ? 'Fewer' : `+${more} sources`}</button>` : ''}`;
  }
  el.dataset.sig = sig;
  if (!el.hidden) {
    const i = refs.findIndex((f) => f.p === Pair.left);
    for (const b of el.querySelectorAll('.rs-photo')) b.classList.toggle('on', b.dataset.path === Pair.left && !Pair.lock);
    el.querySelector('.rs-auto')?.setAttribute('aria-pressed', String(Pair.auto));
    el.querySelector('.rs-count').textContent = refs.length > 1 ? (i >= 0 ? `${i + 1} of ${refs.length}` : `${refs.length} photos`) : refs.length ? '1 photo' : '';
    const on = el.querySelector('.rs-photo.on'), row = el.querySelector('.rs-photos');
    if (on) row.scrollTo({ left: clamp(row.scrollLeft, on.offsetLeft + on.offsetWidth - row.clientWidth + 4, on.offsetLeft - 4), behavior: motionOK() && !rebuilt && !stepIsRapid('photo') ? 'smooth' : 'auto' }); // a new strip starts there
  }
  if (was !== el.hidden) { if (App.compare.fitted) glide(); sizeCompare(); } // the photos make room for it, gliding
}
$('ref-strip').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (b?.dataset.act === 'auto') setAuto(!Pair.auto);
  if (b?.dataset.act === 'unlock') letGo();
  if (b?.dataset.act === 'sources') { stripAllFor = stripAllFor === shownSku() ? '' : shownSku(); renderRefStrip(); }
});
// Press one and drag across the others: the left side follows the pointer.
$('ref-strip').addEventListener('pointerdown', (e) => {
  const at = (ev) => document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.rs-photo')?.dataset.path;
  const flip = (ev) => { const p = at(ev); if (p && (p !== Pair.left || Pair.lock)) { stepped('photo'); show(p, 'left'); } };
  if (e.button !== 0 || !e.target.closest('.rs-photo')) return;
  e.preventDefault();
  flip(e);
  trackDrag({ move: flip, end() {} });
});
$('ref-strip').addEventListener('wheel', (e) => {
  const row = e.currentTarget.querySelector('.rs-photos');
  if (!row || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
  e.preventDefault();
  row.scrollLeft += e.deltaY;
}, { passive: false });

// ---------- header: what it is, and the decision ----------
// The header: one line, the name, the SKU and what is said nowhere else; a product's line from a chat is a second
// line, gone when the header is compact (it is in the name's tooltip then).
function renderHead() {
  const it = App.item, head = $('v-head');
  head.innerHTML = headHTML(it);
  if (head.innerHTML) head.insertAdjacentHTML('beforeend', headSizeButton());
}
function headHTML(it) {
  if (!it) return '';
  if (it.cardId) return openCard() ? cardHead(openCard()) : '';
  if (it.taskId) {
    const t = findTask(it.taskId);
    if (!t) return ''; // its job was deleted
    return `<div class="v-title"><div class="v-row"><h2>${esc(t.text)}</h2><p class="sub">A to-do</p></div></div>
      <div class="verdict"><button class="v-btn good" data-v="good" aria-pressed="${t.status === 'good'}">Done</button></div>`;
  }
  const e = product(it.sku), link = taskFor(it.sku), t = link?.task, name = productName(it.sku) || t?.text || it.sku, busy = workingOn(it.sku);
  const said = saidAbout(it.sku); // what Claude last said about it in a chat, so the number in the chat and this photo meet
  const others = jobs().filter((l) => !l.hidden && l !== link?.job && l.tasks.some((x) => x.sku === it.sku));
  const rest = [link && `in <b>${esc(link.job.name)}</b>${others.length ? ` and ${others.map((l) => esc(l.name)).join(', ')}` : ''}`,
    e && !e.name && e.counts.work + e.counts.final && '<span class="quiet">no Output folder</span>',
    busy && `<button class="sku-copy" data-act="busy" title="See what Claude says about it">Claude is on it${busy.text ? `: ${esc(busy.text)}` : ''}</button>`].filter(Boolean);
  return `<div class="v-title"><div class="v-row">
      <h2 title="${esc(name)}${said ? `\nClaude, ${whenWords(said.at)}: ${esc(said.text)}` : ''}">${esc(name)}</h2>
      <button class="sku-copy" data-act="copy" title="Copy SKU">${it.sku}</button>
      ${rest.length ? `<p class="sub">${rest.join(' · ')}</p>` : ''}</div>
      ${said ? `<p class="sub said" title="${esc(said.text)}">Claude, ${whenWords(said.at)}: ${esc(saidWords(said.text, it.sku, productName(it.sku)))}</p>` : ''}
    </div>
    <div class="verdict">${e ? HEAD_GRIP : ''}${t ? `
      <button class="v-btn good" data-v="good" aria-pressed="${t.status === 'good'}" title="Looks good (G)">Looks good</button>
      <button class="v-btn needs" data-v="needs" aria-pressed="${t.status === 'needs'}" title="Needs work (N): flags the photo, then say what to fix">Needs work</button>
      <button class="v-btn skip" data-v="skip" aria-pressed="${t.status === 'skip'}" title="Skip it for now">Skip</button>`
      : $('jobs-wrap').open && doingJobs().length ? `<select id="add-to-job" aria-label="Add to a job"><option value="">Add to a job…</option>${doingJobs().map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select>` : ''}
    </div>`;
}
// The switch for compact (layout.js) at the end of the header: ⌃ makes it compact, ⌄ brings the usual size back.
const headSizeButton = () => `<button class="icon head-size" type="button" data-act="head-size" aria-pressed="${compactOn()}" title="${compactOn() ? 'Usual size (⌘4)' : 'Compact: everything smaller, more room for the photos (⌘4)'}" aria-label="Compact">${icon(compactOn() ? 'down' : 'up')}</button>`;
function compactChanged() {
  $('desk-banner').querySelector('.card-say.open')?.classList.remove('open');
  $('v-head').querySelector('.head-size')?.replaceWith(document.createRange().createContextualFragment(headSizeButton()));
  if (App.compare.fitted) { glide(); fitCompare(); } // the tools take less room under the photos: they glide there
}
$('v-head').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const act = b.dataset.act, card = openCard();
  if (act === 'head-size') return setCompact(!compactOn());
  if (act === 'copy') return api('copy', { text: App.item.sku }).then(() => toast(`${App.item.sku} copied`)).catch(showError);
  if (act === 'busy') return select('review', { cardId: workingOn(App.item.sku).id });
  if (act === 'link') return api('openLink', { url: card.link }).catch(showError);
  if (act === 'product') return openItem({ sku: card.sku, bare: true });
  if (act === 'dismiss') return dismissCard();
  if (act === 'send') return sendCard();
  if (b.dataset.v) decide(b.dataset.v);
});
$('v-head').addEventListener('change', (e) => {
  if (e.target.id !== 'add-to-job' || !e.target.value) return;
  const l = jobs().find((x) => x.id === e.target.value);
  l.tasks.push(newTask({ sku: App.item.sku, text: productName(App.item.sku), a: Pair.left, b: Pair.right }));
  save(); renderSidebar(); renderColumn(); renderHead();
  toast(`Added to ${l.name}`);
});

// The decision. Looks good and Skip move on to the next product to check; Needs work stays,
// flags the photo in Finder and puts the cursor in its note.
function decide(v) {
  const it = App.item;
  if (it?.cardId) return answerCard(v); // a card from Claude: the answer goes back to the session
  const t = it && (it.taskId ? findTask(it.taskId) : taskFor(it.sku)?.task);
  if (!t) return;
  t.status = t.status === v ? 'todo' : v;
  save(); renderSidebar(); renderColumn(); renderHead();
  recordVerdict(t);
  if (t.status === 'needs' && Pair.right) {
    if (!isFlagged(metaOf(Pair.right))) setFlag(Pair.right, true);
    Dock.noteFor = Pair.right;
    renderNoteBar();
    $('note-text')?.focus();
    toast('Flagged. Say what to fix in the note, or draw on the photo (D)');
  } else if (t.status === 'good' || t.status === 'skip') {
    nextToCheck();
  }
}

// ---------- the photo being checked: flag and note ----------
function renderNoteBar() {
  const bar = $('note-bar'), p = Dock.noteFor;
  bar.hidden = !p;
  if (!p) return;
  const m = metaOf(p), isDir = !Catalog.byPath.has(p), flagged = isFlagged(m);
  const what = isDir ? `Folder · ${folderWords(p)}` : paneLabel(p);
  bar.innerHTML = `
    ${isDir ? '' : `<button class="nb-more icon" data-act="story" aria-expanded="${Story.open}" title="About this photo: a reframe or a new render, and what was asked for" aria-label="About this photo">${icon('up')}</button>`}
    <span class="nb-what" title="${esc(p)}">${tagDots((m.t || []).filter((x) => x !== 'Yellow'))}${esc(what)}</span><span class="nb-kind" hidden></span>
    <textarea id="note-text" rows="1" placeholder="Note: what to fix or remember" title="Saved on the ${isDir ? 'folder' : 'photo'} in Finder (Get Info › Comments)" aria-label="Note">${esc(m.c || '')}</textarea>
    <button class="flag ${flagged ? 'on' : ''}" data-act="flag" aria-pressed="${flagged}" title="Flag in Finder (Yellow) to come back to it (F)">${icon('flag')}<span>${flagged ? 'Flagged' : 'Flag'}</span></button>
    ${(Ink.earlier.get(p) || []).some((r) => r.marked) ? `<button class="quiet ink-earlier" data-act="earlier-ink" title="You drew on an earlier picture saved under this name (${esc(madeAt(Ink.earlier.get(p).at(-1).m || Ink.earlier.get(p).at(-1).at))}); the lines stay with it. Click to see it on the left">${icon('pencil')}Drawn on the earlier version</button>` : ''}
    <button class="quiet" data-act="open" title="Open in Preview">Open</button>
    <button class="quiet" data-act="reveal" title="Show in Finder">Finder</button>`;
  growNote();
  paintKind(); loadStory();
}
function growNote() {
  const t = $('note-text');
  if (t) { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight + 2, 120)}px`; }
}
// A note is saved while she types (and when she leaves the box), always to the photo it was
// typed on, even if she has already moved to another product.
let pendingNote = null;
const saveSoon = debounce(flushNote, 900);
function flushNote() {
  if (!pendingNote) return null;
  const { path, text } = pendingNote;
  pendingNote = null;
  return text !== (metaOf(path).c || '').trim() ? setNote(path, text) : null;
}
$('note-bar').addEventListener('input', (e) => {
  growNote();
  if (e.target.id === 'note-text') { pendingNote = { path: Dock.noteFor, text: e.target.value.trim() }; saveSoon(); }
});
$('note-bar').addEventListener('focusout', (e) => { if (e.target.id === 'note-text') flushNote(); });
$('note-bar').addEventListener('keydown', (e) => {
  if (e.target.id === 'note-text' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.blur(); }
});
$('note-bar').addEventListener('click', (e) => {
  const act = e.target.closest('button')?.dataset.act, p = Dock.noteFor;
  if (act === 'story') return setStory(!Story.open);
  if (act === 'earlier-ink') { const r = (Ink.earlier.get(p) || []).filter((x) => x.marked).at(-1); if (r) holdOlder(r.marked); return; }
  if (act === 'flag') setFlag(p, !isFlagged(metaOf(p)));
  if (act === 'open' || act === 'reveal') api(act, { path: p }).catch(showError);
});
// The note box turns to a photo or folder; `focus` puts the cursor in it.
function noteOn(path, focus) {
  flushNote();
  Dock.noteFor = path;
  renderNoteBar();
  if (focus) $('note-text').focus();
}

// ---------- the whole viewer ----------
// keepTyping: a redraw she didn't ask for (a rescan, the other Mac) leaves the box she is typing in alone.
// A different product or card on screen (not a redraw of the same one): its header and Claude's card come up into
// place (motion rules: core.js).
let shownItemKey = '';
function renderViewer({ keepTyping = false } = {}) {
  const it = App.item, e = product(shownSku()), key = it ? `${it.sku || ''}|${it.cardId || ''}|${it.taskId || ''}` : '';
  renderHead();
  if (!(keepTyping && typingIn('desk-banner'))) renderCardNote();
  if (key !== shownItemKey) {
    if (stepIsRapid('item')) for (const el of [$('v-head'), $('desk-banner')]) el.motionRun?.cancel(); // fast: shown at once
    else if (shownItemKey && key) { fadeIn($('v-head'), { y: 3 }); fadeIn($('desk-banner'), { y: 3, delay: 30 }); }
    shownItemKey = key;
  }
  $('compare-panel').hidden = !(Pair.left || Pair.right);
  if (!(keepTyping && typingIn('note-bar'))) renderNoteBar();
  renderRefStrip(); renderStory();
  renderDrawer();
  const empty = $('v-empty');
  empty.hidden = !!e || !!it?.taskId || !!it?.cardId;
  empty.innerHTML = !it ? '<p>Choose a product to check it.</p>'
    : !Catalog.ready ? '<p>Looking for its photos…</p>'
    : `<p>No photos of ${it.sku} found yet.</p><p class="sub">They show up here once they’re in Dropbox or iCloud with the SKU in the folder or file name.</p>`;
}

// Hooks the data layer calls.
function catalogChanged() {
  loadInk(); // a picture saved again under the same name sheds the lines drawn on the old one
  renderSidebar();
  if (!typingIn('col-head')) renderColumn();
  if (!App.item) return selKey() !== 'all' ? select(selKey()) : renderViewer();
  if (!(Pair.left || Pair.right)) return openItem(App.item); // the first scan fills the photos in
  // A rescan leaves the photos on screen alone, except: a photo re-rendered under the same name is
  // shown fresh, and (when she hasn't picked photos by hand) a newer render takes the right side.
  const right = Pair.right;
  if (App.item.sku && !App.item.cardId && !Pair.picked) { Object.assign(Pair, pairFor(App.item.sku)); if (Pair.auto) matchAngle(); } // a card's photos stay
  if (Pair.right !== right) { flushNote(); Dock.noteFor = Catalog.byPath.has(Pair.right) ? Pair.right : ''; }
  if (pairKey() !== App.compare.key) pairChanged();
  renderViewer({ keepTyping: Pair.right === right });
  markCurrentItem();
}
function marksChanged(path) {
  renderSidebar();
  const sku = ownerOf(path);
  const li = rowEl({ sku });
  if (li) li.outerHTML = productRow(sku, taskFor(sku)?.task);
  if (shownSku() !== sku) return;
  const scroll = $('drawer-body').scrollTop;
  renderDrawer();
  $('drawer-body').scrollTop = scroll;
  // While she types the note, only the flag button changes.
  if (document.activeElement?.id === 'note-text') paintFlag(); else renderNoteBar();
}
function paintFlag() {
  const b = $('note-bar').querySelector('[data-act=flag]'), on = isFlagged(metaOf(Dock.noteFor));
  if (!b) return;
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.querySelector('span').textContent = on ? 'Flagged' : 'Flag';
}
