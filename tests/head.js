// Test: the header over the photos. Whole: one name line (name, SKU, where her answer is), the pills on one line, no strip of the card's photos
// while the dock shows them, what Claude wrote said once. Compact: a shorter name line, one line of pills, what Claude
// wrote cut to one line beside the reply box (the ⌄ opens it), the photos get the room; Needs work still puts the cursor
// in the reply. The lists' headers are their names only. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = nowSec();
// a product with three of our photos
const bySku = new Map();
for (const f of Catalog.byPath.values()) if (['work', 'final'].includes(f.kind)) { const s = ownerOf(f.p); if (s) bySku.set(s, [...(bySku.get(s) || []), f.p]); }
const [sku, ps] = [...bySku].find(([, v]) => v.length >= 3), name = productName(sku) || sku;
const put = (id, card) => api('deskSave', { id, json: JSON.stringify({ id, from: 'test', front: false, kind: 'show', seen: t0, sku, session: 'head-s', ...card }) });
await put('h1', { at: t0 - 5, title: `${name}: head test newest`, photos: ps.slice(0, 3), points: ['Panty lace openings: pale beige spots', 'Lace, satin: unchanged'], text: 'Photo 1 = before. Lace stays see-through.' });
await put('h2', { at: t0 - 60, title: `${name}: head test older` });
await wait(3600);
const setSize = (v) => { localStorage.setItem('qa.headSize', v); paintCompact(); };
setSize('full');
select('review', { cardId: 'h1' }); await wait(500);
const head = $('v-head'), banner = $('desk-banner'), h = (el) => el.getBoundingClientRect().height;
// 1. whole header: one name line, the SKU on it, the session and time only in the name's tooltip
const h2 = head.querySelector('h2');
out.oneNameLine = head.querySelectorAll('.v-row').length === 1 && !!head.querySelector('.v-row > .sku-copy[data-act=product]') && h(head) <= 56;
out.noRepeats = !head.textContent.includes('From Claude') && !head.textContent.includes('just now') && h2.title.includes('From Claude · test')
  && !h2.querySelector('.about'); // the lit pill says what it is about
out.pillsOneLine = banner.querySelectorAll('.card-thread [data-thread]').length === 2 && h(banner.querySelector('.card-thread')) < 30;
out.noStripWithDock = !isShut('drawer') && !banner.querySelector('.card-strip');
tuckDock(true); await wait(200);
out.stripWhenTucked = !!banner.querySelector('.card-strip') && banner.querySelectorAll('.card-strip img').length === 3;
tuckDock(false); await wait(200);
out.stripGoneAgain = !banner.querySelector('.card-strip');
const wholeHead = h(head) + h(banner), wholeStage = h($('compare-panel')), wholeBar = h(document.querySelector('.stage-bar')), wholeRoom = stageRoom();
// (offsetHeight for the dock: it may still be flying back from being tucked)
const wholeDock = $('drawer').offsetHeight, dockParts = () => [$('drawer-tabs').children.length, $('drawer-body').querySelectorAll('.photo').length, $('drawer-body').querySelectorAll('.photo figcaption').length, $('drawer-body').querySelectorAll('.folder summary').length].join();
const wholeParts = dockParts(), wholeDrawer = Layout.drawer;
// 2. compact: one short line, then pills, then what Claude wrote beside the reply box
setSize('compact'); await wait(300);
const say = () => banner.querySelector('.card-say'), reply = $('card-reply');
out.compactClass = appEl.classList.contains('compact') && head.querySelector('.head-size').getAttribute('aria-pressed') === 'true';
out.compactShort = h(head) <= 40 && h(banner) <= 72 && h(say()) <= 24;
out.replyBeside = Math.abs(reply.getBoundingClientRect().top - say().getBoundingClientRect().top) < 8 && reply.getBoundingClientRect().left > say().getBoundingClientRect().left;
out.moreRoom = h(head) + h(banner) < wholeHead - 60 && h($('compare-panel')) > wholeStage + 60;
// the photo tools and the dock: smaller, with every part still there
out.toolsSmaller = h(document.querySelector('.stage-bar')) < wholeBar && stageRoom() < wholeRoom && getComputedStyle(document.querySelector('#compare-modes .long')).display === 'none'
  && document.querySelector('#compare-modes [data-mode=side]').innerText.trim() === 'Side';
const dockR = $('drawer').getBoundingClientRect(), lastCap = [...$('drawer-body').querySelectorAll('.photo figcaption')].at(-1).getBoundingClientRect();
out.dockSmallerSameParts = $('drawer').offsetHeight <= wholeDock - 40 && dockParts() === wholeParts && lastCap.bottom <= dockR.bottom && lastCap.height > 0;
setDockSize(170); applyLayout(); await wait(100);
out.dockOwnHeight = Layout.drawerSmall === 170 && Layout.drawer === wholeDrawer && $('drawer').offsetHeight === 170;
Layout.drawerSmall = 0; applyLayout(); await wait(100);
banner.querySelector('[data-act=say-more]').click(); await wait(100);
out.opens = say().classList.contains('open') && h(say()) > 30;
banner.querySelector('[data-act=say-more]').click(); await wait(100);
out.closes = !say().classList.contains('open');
decide('needs'); await wait(200);
out.needsFocusesReply = document.activeElement?.id === 'card-reply' && $('card-reply').offsetWidth > 100;
decide('needs'); $('card-reply').blur(); await wait(200);
// 3. the switch: the header's button, the View menu (⌘4); untouched, a short window starts compact
head.querySelector('[data-act=head-size]').click(); await wait(100);
out.buttonToggles = !appEl.classList.contains('compact') && localStorage.getItem('qa.headSize') === 'full';
menuAction('headSize'); await wait(100);
out.menuToggles = appEl.classList.contains('compact');
localStorage.removeItem('qa.headSize');
out.autoBySize = compactOn() === (innerHeight < SHORT_WINDOW);
// 4. a product by itself: name and SKU on one line; Claude's line from a chat goes when compact
setSize('full');
openItem({ sku, bare: true }); await wait(400);
out.productLine = head.querySelectorAll('.v-row').length === 1 && head.querySelector('.v-row > .sku-copy[data-act=copy]')?.textContent === sku;
// 5. the lists' headers: the name only, what it holds in its tooltip; no date in the lists' corner; the count is on All products
select('review'); await wait(300);
out.listHeads = !$('col-head').querySelector('.sub') && $('col-head').querySelector('h2').title.includes('wait for your answer');
out.noRepeatsElsewhere = !$('today') && !$('scan-state').textContent.includes('products');
// 6. The reference strip stays while a product is open (2026-11-30):
// a product with one reference photo shows it, one with none says so, and drawing keeps it
const strip = $('ref-strip'), stripShown = () => !strip.hidden && getComputedStyle(strip).display !== 'none' && strip.getBoundingClientRect().height > 0;
const prods = [...Catalog.bySku.values()], oursIn = (p) => p.files?.some((f) => f.kind === 'work' || f.kind === 'final');
const one = prods.find((p) => refPhotos(p).length === 1 && !otherSources(p).length), none = prods.find((p) => !refPhotos(p).length && !otherSources(p).length && oursIn(p));
openItem({ sku: one.sku, bare: true }); await wait(400);
out.stripOnePhoto = stripShown() && strip.querySelectorAll('.rs-photo').length === 1 && strip.querySelector('.rs-count').textContent === '1 photo';
if (none) { openItem({ sku: none.sku, bare: true }); await wait(400); }
out.stripNonePhotos = !none || (stripShown() && strip.textContent.includes('No reference photos found'));
openItem({ sku, bare: true }); await wait(400); setDrawing(true); await wait(150);
out.stripWhileDrawing = stripShown(); setDrawing(false); await wait(100);
for (const id of ['h1', 'h2']) await api('deskSave', { id, json: JSON.stringify({ ...deskCard(id), status: 'dismissed' }) }).catch(() => {});
localStorage.removeItem('qa.headSize'); paintCompact();
out.errs = errs;
return JSON.stringify(out);
