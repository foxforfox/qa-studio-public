'use strict';
// QA Studio page, part 14 of 20: a card from Claude on screen: its row in the column (one per thread), its header, what it says, its photos and the reply; marking photos and sending the answer. Split out of desk.js in the 2026-11-24 refactor.

// ---------- a card in the products column ----------
// `group`: the thread the card leads (cardThreads); the row stands for all of it.
function cardRow(c, group = [c]) {
  const cover = cardPhotos(c).at(-1) || coverPhoto(product(c.sku)), a = answered(c) && ANSWER[c.answer.verdict];
  const name = group.length > 1 ? threadName(group) : cardTitle(c), about = group.length > 1 ? aboutIn(c, name) : cardAbout(c);
  const state = isWorking(c) ? '<span class="quiet">working on it</span>'
    : group.some((x) => x.answer?.draft) ? '<span class="quiet" title="Marked, not sent yet">not sent</span>'
    : a ? `<span class="status ${a[1]}"><i></i><span>${a[0]}</span></span>`
    : `<span class="new-mark" title="Waiting for you">${group.some((x) => !x.seen && !answered(x)) ? 'New' : ''}</span>`;
  return `<li class="item card-item ${answered(c) ? 'is-done' : ''}" data-card="${esc(c.id)}" ${group.length > 1 ? `data-group="${esc(group.map((x) => x.id).join(' '))}"` : ''} tabindex="0" aria-current="${sameItem({ cardId: c.id, sku: c.sku, group: group.map((x) => x.id) }, App.item)}">
    ${cover ? `<img class="thumb" loading="lazy" decoding="async" src="${esc(thumbURL(cover, 120))}" alt="">` : '<span class="thumb none"></span>'}
    <span class="text"><span class="title">${esc(name)}</span>
      <span class="sub" title="${esc(group.map((x) => x.title || '').join('\n'))}">${group.length > 1 ? `${group.length} from Claude · ` : ''}${about ? `${esc(about)} · ` : ''}${whenWords(c.at)}</span></span>
    <span class="side">${state}${REMOVE_BUTTON}${isWorking(c) && !c.sku ? '' : PULL_GRIP}</span>
  </li>`;
}

// ---------- a card in the viewer ----------
// The photos it opens with. Left and right as sent. When only ours came (--right, or --photo: the
// first one, the rest are a strip to click), the reference photo of the product goes on the left, so
// the check is against the reference; a sheet (it already holds its own comparison) fills the stage
// alone. A card with no photos (what Claude is working on) shows its product the usual way.
const SHEET_NAME = /sheet|\bvs\b|compar|grid|strip|collage|contact|views|\brefs?\b|review|\|/i;
function cardPair(c) {
  const ours = c.right || (c.left ? '' : c.photos?.[0]) || '';
  if (!ours) return c.left ? { left: c.left, right: '' } : c.sku ? pairFor(c.sku) : { left: '', right: '' };
  const theirs = c.left || (c.sku && !SHEET_NAME.test(base(ours)) ? defaultPair(product(c.sku)).left : '');
  return { left: theirs === ours ? '' : theirs, right: ours };
}
function markSeen(c) {
  if (c.seen) return;
  c.seen = nowSec();
  saveCard(c);
  renderSidebar(); renderPop();
}
const linkButton = (c) => (c.link ? `<button class="quiet" data-act="link" title="${esc(c.link)}">${/fal\./.test(c.link) ? 'Open in fal' : 'Open the session'}</button>` : '');
// Looks good / Needs work mark the photo on the right, one photo at a time; nothing goes to Claude until the send
// button (the paper plane) or Return in the reply box.
const markOf = (c, path) => (path && c.answer?.marks?.[path]) || '';
// One line: the product's name and SKU, then only what is said nowhere else on screen: where her answer is,
// and what Claude is on. What the card is about is the lit pill under it (it stays in the title when there are no
// pills); which Mac and session sent it, and when, is in the name's tooltip (the pill and the row say when too).
function cardHead(c) {
  const verdict = markOf(c, Pair.right), pills = threadOf(c).length > 1, about = !pills && !isWorking(c) && cardAbout(c);
  const busy = !isWorking(c) && c.sku && workingOn(c.sku); // the product's own line, as on its page
  const from = `${isWorking(c) ? 'Claude is working on this · ' : ''}From Claude${c.from ? ` · ${c.from}` : ''} · ${whenWords(c.at)}`;
  const said = [isWorking(c) ? 'Claude is working on this' : answerState(c) && `<span class="answer-state ${c.answer?.read ? 'read' : ''}">${esc(answerState(c))}</span>`,
    busy && `<button class="sku-copy" data-act="busy" title="See what Claude says about it">Claude is on it${busy.text ? `: ${esc(busy.text)}` : ''}</button>`].filter(Boolean);
  return `<div class="v-title"><div class="v-row">
      <h2 title="${esc(`${c.title || cardTitle(c)}\n${from}`)}">${esc(cardTitle(c))}${about ? `<span class="about"> · ${esc(about)}</span>` : ''}</h2>
      ${c.sku ? `<button class="sku-copy" data-act="product" title="Open the product by itself">${esc(c.sku)}</button>` : ''}
      ${said.length ? `<p class="sub">${said.join(' · ')}</p>` : ''}</div>
    </div>
    <div class="verdict">${isWorking(c) && !c.sku ? '' : HEAD_GRIP}${linkButton(c)}${isWorking(c) ? '' : `
      <button class="v-btn good" data-v="good" aria-pressed="${verdict === 'good'}" title="Mark the photo on the right: looks good (G). Sent with the paper plane">Looks good</button>
      <button class="v-btn needs" data-v="needs" aria-pressed="${verdict === 'needs'}" title="Mark the photo on the right: needs work (N), then say what. Sent with the paper plane">Needs work</button>
      <button class="v-btn send" data-act="send" title="Send your marks and reply to Claude (Return in the reply box)" aria-label="Send to Claude">${icon('send')}</button>`}
      <button class="v-btn skip" data-act="dismiss" title="Take it off the list">Dismiss</button>
    </div>`;
}
// Under the header: what Claude wrote, the other photos it sent, and the reply box.
function renderCardNote() {
  const c = openCard(), el = $('desk-banner');
  el.hidden = !c;
  if (!c) return;
  const thread = threadOf(c), name = thread.length > 1 ? threadName(thread) : '';
  // The card's photos are the first group in the dock (the reference photos are in the strip on the stage), so they get a
  // strip here only while the dock is tucked away.
  const more = cardPhotos(c), strip = (isShut('drawer') || !product(shownSku()) || !cardBlock()) && (more.length > 2 || c.photos?.length);
  // the thread's other cards, newest first, one click each (the dot: answered, marked but not sent, or new), on one line
  const sends = thread.length < 2 ? '' : `<div class="card-thread" aria-label="Everything from Claude about ${esc(name)}, newest first">${thread.map((x) => {
    const dot = answered(x) ? ANSWER[x.answer.verdict][1] : x.answer?.draft ? 'draft' : x.seen ? '' : 'new';
    return `<button data-thread="${esc(x.id)}" aria-current="${x === c}" title="${esc(x.title || '')} · ${esc(madeAt(x.at))}${answered(x) ? ` · ${ANSWER[x.answer.verdict][0]}` : ''}"><i class="dot ${dot}"></i><span class="ct-what">${esc(aboutIn(x, name) || cardTitle(x))}</span> <span class="quiet">${esc(madeAt(x.at))}</span></button>`;
  }).join('')}</div>`;
  // What Claude wrote, then the reply box; with the header compact, both on one line (the ⌄ opens what Claude wrote).
  const say = `${cardPoints(c)}${c.text ? `<p class="card-text ${c.text.length > LONG_TEXT ? 'long' : ''}" ${c.text.length > LONG_TEXT ? 'title="Click to read all of it"' : ''}>${skuChips(c.text)}</p>` : ''}`;
  el.innerHTML = `${sends}<div class="card-line">${say ? `<button class="icon say-more" type="button" data-act="say-more" title="Read all of what Claude wrote" aria-label="Read all of what Claude wrote">${icon('down')}</button><div class="card-say">${say}</div>` : ''}
    ${isWorking(c) ? '' : `<input id="card-reply" value="${esc(c.answer?.note || '')}" placeholder="Reply to Claude: what to fix, or anything else. Return or the paper plane sends it." aria-label="Reply to Claude">`}</div>
    ${strip ? `<div class="card-strip">${more.map((p) => `<img class="thumb" data-path="${esc(p)}" data-mark="${markOf(c, p)}" src="${esc(thumbURL(p, 120))}" title="${esc(base(p))} · click to show it (Option-click: on the left)" alt="">`).join('')}</div>` : ''}`;
  const cur = el.querySelector('.card-thread [aria-current=true]'), row = cur?.parentElement; // the open card's pill in view
  const x = cur ? cur.offsetLeft - row.offsetLeft : 0;
  if (cur && (x + cur.offsetWidth > row.scrollLeft + row.clientWidth || x < row.scrollLeft)) row.scrollLeft = x - 8;
}

// Where to look, then what is there: one line per spot. An older card's block of text is folded to two lines
// until she clicks it.
const LONG_TEXT = 160;
function cardPoints(c) {
  return c.points?.length ? `<ul class="card-points">${c.points.map((p) => { const i = p.indexOf(': '); return `<li><b>${esc(p.slice(0, i))}</b><span>${skuChips(p.slice(i + 2))}</span></li>`; }).join('')}</ul>` : '';
}

// A SKU in what Claude wrote is a button: it opens that product (with its name beside the number).
const skuChips = (text) => esc(text).replace(SKU_RE, (sku) => `<button class="sku-chip" data-sku="${sku}" title="Open ${esc(productName(sku) || sku)}">${sku}${productName(sku) ? ` ${esc(productName(sku))}` : ''}</button>`);

// Looks good / Needs work (and G / N): a mark on the photo on the right, pressed again = taken off. Marks and the
// reply are a draft on the card (saved, so they survive a move or a quit) until she sends.
function answerCard(verdict) {
  const c = openCard(), path = Pair.right;
  if (!c || isWorking(c)) return;
  if (!path) return toast('Put a photo on the right first');
  const had = c.answer || {}, marks = { ...(had.marks || {}) };
  if (marks[path] === verdict) delete marks[path]; else marks[path] = verdict;
  c.answer = { ...had, marks, note: $('card-reply')?.value.trim() ?? had.note ?? '', at: nowSec(), draft: true };
  delete c.answer.read; delete c.answer.photos;
  saveCard(c);
  renderSidebar(); renderColumn(); renderHead(); paintCardMarks();
  const n = Object.keys(marks).length;
  if (marks[path] === 'needs') { $('card-reply')?.focus(); toast('Needs work on this photo. Say what, then send with the paper plane'); }
  else toast(marks[path] ? `Looks good on this photo. ${plural(n, 'photo')} marked, not sent yet` : 'Mark taken off');
}
// What she typed stays on the card as a draft when she leaves the box or moves on; nothing is sent.
function keepReply() {
  const c = openCard(), box = $('card-reply');
  if (!c || !box || isWorking(c)) return null;
  const note = box.value.trim(), had = c.answer;
  if ((had?.note || '') === note) return null;
  c.answer = { ...(had || {}), marks: had?.marks || {}, note, at: nowSec(), draft: true };
  delete c.answer.read; delete c.answer.photos;
  if (!note && !Object.keys(c.answer.marks).length) delete c.answer;
  renderColumn();
  return saveCard(c);
}
// The paper plane (or Return in the reply box): her marks and her reply go to the session that sent the card.
// `verdict` sums them up for a session that reads only that: any Needs work = needs, all Looks good = good, else a reply.
function sendCard() {
  const c = openCard();
  if (!c || isWorking(c)) return null;
  const note = $('card-reply')?.value.trim() ?? c.answer?.note ?? '', marks = c.answer?.marks || {};
  const photos = Object.entries(marks).map(([path, verdict]) => ({ path, verdict }));
  if (!photos.length && !note) { toast('Mark a photo Looks good or Needs work, or write a reply, then send'); return null; }
  if (answered(c) && c.answer.note === note) { toast('Already sent'); return null; }
  const verdict = photos.some((x) => x.verdict === 'needs') ? 'needs' : photos.length && photos.every((x) => x.verdict === 'good') ? 'good' : 'note';
  c.answer = { verdict, note, marks, photos, at: nowSec() };
  replaceOlder(c);
  const sent = saveAnswer(c);
  renderSidebar(); renderColumn(); renderHead();
  toast(sentWords(c));
  nextWaitingCard();
  return sent;
}
// The marks show on the card's photos (above the stage) and on the same photos in the dock.
function paintCardMarks() {
  const c = openCard();
  for (const el of document.querySelectorAll('#desk-banner .card-strip img, #drawer-body .photo')) el.dataset.mark = c ? markOf(c, el.dataset.path) : '';
}
// She answered the newest send about a product: the same session's older unanswered sends about it
// are moot, and leave her list (the session reads "replaced" and the id of the card that was answered).
function replaceOlder(c) {
  if (!c.sku) return;
  for (const old of waitingCards()) {
    if (old === c || old.sku !== c.sku || old.from !== c.from || old.at > c.at) continue;
    Object.assign(old, { status: 'replaced', replaced_by: c.id });
    saveCard(old);
  }
}
// "Clear seen": everything on To review she has already looked at leaves the list (click twice).
function clearSeen(button) {
  if (!button.dataset.armed) { button.dataset.armed = '1'; button.textContent = 'Click again to clear'; return; }
  for (const c of waitingCards().filter((x) => x.seen)) { c.status = 'dismissed'; saveCard(c); }
  if (openCard()?.status) cardGone();
  renderSidebar(); renderColumn(); renderPop();
}
// After an answer: the same product's next card that waits, else the next product (or card) in the list that waits.
function nextWaitingCard() {
  const cur = App.item, same = cur?.sku && waitingFor(cur.sku);
  if (same && same.id !== cur.cardId) return openItem({ cardId: same.id });
  const next = Column.rows.find((r) => (r.cards ? r.sku !== cur?.sku && r.cards.some((c) => !answered(c)) : r.card && !isWorking(r.card) && !answered(r.card) && r.card.id !== cur?.cardId));
  if (next) openItem(itemOfRow(next));
}
function dismissCard() {
  const c = openCard();
  if (!c) return;
  const rest = threadOf(c).filter((x) => x !== c);
  c.status = 'dismissed';
  saveCard(c);
  App.item = null; clearPair(); Dock.noteFor = '';
  renderSidebar(); renderColumn(); renderViewer(); renderCompare(); renderPop();
  const next = rest.find((x) => !answered(x)); // the thread's next card that waits, else the top of the list
  if (next) openItem({ cardId: next.id });
  else if (['review', 'answered'].includes(selKey()) && Column.rows[0]) openItem(itemOfRow(Column.rows[0]));
}

$('desk-banner').addEventListener('keydown', (e) => {
  if (e.target.id === 'card-reply' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); sendCard(); }
});
// Leaving the reply box sends it, except: while a button in the header is being pressed (Needs work
// reads the box itself; sending first would answer "Replied" and swap the button under the pointer),
// and when she only switched to another app mid-sentence.
let pressingHead = false;
$('v-head').addEventListener('pointerdown', (e) => {
  if (!e.target.closest('button')) return;
  pressingHead = true;
  addEventListener('pointerup', () => setTimeout(() => { pressingHead = false; }, 0), { once: true });
});
let cardNoteStale = false; // set by layout.js when the dock was tucked or brought back while she typed
$('desk-banner').addEventListener('focusout', (e) => {
  if (e.target.id !== 'card-reply' || pressingHead) return;
  keepReply();
  if (cardNoteStale) { cardNoteStale = false; setTimeout(renderCardNote); }
});
$('desk-banner').addEventListener('wheel', (e) => { // the pills are one line: the wheel scrolls it sideways
  const row = e.target.closest('.card-thread');
  if (!row || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
  e.preventDefault();
  row.scrollLeft += e.deltaY;
}, { passive: false });
$('desk-banner').addEventListener('click', (e) => {
  const img = e.target.closest('.card-strip img'), chip = e.target.closest('.sku-chip'), long = e.target.closest('.card-text.long'), send = e.target.closest('[data-thread]');
  if (send) return send.dataset.thread !== App.item?.cardId && openItem({ cardId: send.dataset.thread });
  const say = $('desk-banner').querySelector('.card-say'); // compact: one line until the ⌄ (or the line) is clicked
  if (!chip && (e.target.closest('[data-act=say-more]') || (compactOn() && !say?.classList.contains('open') && e.target.closest('.card-say')))) return say?.classList.toggle('open');
  if (long && !chip) long.classList.toggle('open');
  if (img) show(img.dataset.path, e.altKey ? 'left' : 'right');
  if (chip) openFromLink({ skus: [chip.dataset.sku] });
});
// How a product's cards from Claude stand, for its row: New (one waits unseen), not sent (marked, not sent), else
// the newest answer.
function cardsState(cards) {
  const waiting = cards.filter((c) => !answered(c)), a = !waiting.length && answered(cards[0]) && ANSWER[cards[0].answer.verdict];
  return waiting.some((c) => c.answer?.draft) ? '<span class="quiet" title="Marked, not sent yet">not sent</span>'
    : a ? `<span class="status ${a[1]}"><i></i><span>${a[0]}</span></span>`
    : `<span class="new-mark" title="Waiting for you">${waiting.some((c) => !c.seen) ? 'New' : ''}</span>`;
}
