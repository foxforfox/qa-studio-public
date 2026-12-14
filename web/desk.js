'use strict';
// QA Studio page, part 13 of 20: the desk. What Claude sends over, and what it is working on.
//
// A Claude session runs qa_show.py (next to this app's source); that writes one small card file
// into data/desk/ (iCloud, so it reaches the app on either Mac). The app notices within 2 s:
//   · a SENT card pops up ("Look" / ✕), brings the app to the front, and is listed under
//     From Claude. Opening it puts its photos on the stage; Looks good / Needs work / a typed reply
//     is written back into the card, where the session reads it (qa_show.py answers).
//   · a WORKING card says which product a session is on, and why: shown on that product's row and
//     header everywhere, with a link back to the session or the fal request.
//   · a SAID file (one per session, written by the Stop hook: qa_show.py hook) lists the SKUs that
//     session named in its replies. They show under Mentioned in chat with photo and name, so a SKU
//     in a chat is never just a number. Products she opened from a link are listed there too.
//   · an OPEN request (qa_show.py open) brings a product up in the app; so does a qastudio://S… link.
// A card is about a product: its SKU is given, or read from its title or its photos' paths. With a
// SKU the card goes by the product's name, and a card that only sent ours gets the reference photo
// on the left, so a check is always against the reference.
// A card says where to look and what is there, one short line per spot (`points`: "Where: what"), not a block of text.
// Card: { id, at, from, kind: 'show' | 'working', title, text, points[], sku, left, right, photos[], link,
//         front, seen, status: 'dismissed' | 'replaced', answer: { verdict: good | needs | note, note, at, draft, read: { at, session, how } },
//         session, host_session (who sent it), listening: { session, until } (a session waits for the answer) }
// Said: { id, at, from, kind: 'said', session, skus: [{ sku, at, text }] }   Open: { id, at, kind: 'open', skus[] }
// Names: { id: 'names', kind: 'names', names: { SKU: product name } }

const Desk = {
  cards: [],            // cards (show and working), newest first
  said: [],             // products named in a chat or opened from a link: { sku, at, text, from }, newest first
  names: {},            // SKU -> product name, given by sessions (the desk's names.json), for products no folder names
  photoAt: new Map(),   // photo path -> when the newest card naming it was sent (so a re-sent file is shown fresh)
  later: new Set(),     // popped up and closed with ✕: never pops again (kept per Mac, qa.popClosed); still under To review
  clearAllUntil: 0,     // a ✕ a moment ago: the ✕ of the next popup clears them all (until this time, ms)
  announced: new Set(), // already bounced / brought to the front for
};
const nowSec = () => Math.floor(Date.now() / 1000);
const deskCard = (id) => Desk.cards.find((c) => c.id === id);
const openCard = () => (App.item?.cardId ? deskCard(App.item.cardId) : null);
const isWorking = (c) => c.kind === 'working';
const shownCards = () => Desk.cards.filter((c) => !c.status);
// An answer counts once she sent it: her marks and a reply she has not sent yet are a draft (`answer.draft`).
const answered = (c) => !!c.answer && !c.answer.draft;
const waitingCards = () => shownCards().filter((c) => !isWorking(c) && !answered(c));
const workingOn = (sku) => shownCards().find((c) => isWorking(c) && c.sku === sku);
const waitingFor = (sku) => waitingCards().find((c) => c.sku === sku); // the newest card about it that waits for her
// The open card went (answered elsewhere, dismissed, cleared): its product stays open, else nothing is.
function cardGone() {
  if (App.item?.sku) return openItem({ sku: App.item.sku });
  App.item = null; clearPair(); Dock.noteFor = ''; renderViewer(); renderCompare();
}
const cardPhotos = (c) => [c.left, c.right, ...(c.photos || [])].filter(Boolean);
const whenWords = (sec) => { const m = Math.round((nowSec() - sec) / 60); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : ago(sec); };
// A card goes by its product's name; what Claude wrote as the title says what it is about.
const cardTitle = (c) => productName(c.sku) || (isWorking(c) ? '' : c.title) || c.sku || c.title || 'From Claude';
// The title without the SKU and the product's name it starts with (those are already on screen).
function cardAbout(c) {
  const name = productName(c.sku);
  if (!name || isWorking(c)) return isWorking(c) ? c.text || '' : '';
  const rest = (c.title || '').replace(SKU_RE, '').trim();
  return (rest.toLowerCase().startsWith(name.toLowerCase()) ? rest.slice(name.length) : rest).replace(/^[\s:·,–-]+/, '');
}
const cardFrom = (c) => `Claude${c.from ? ` · ${esc(c.from)}` : ''} · ${whenWords(c.at)}`;
// Where her answer is. qa_show.py writes on the card which session sent it (`session`), until when that session
// waits for the answer (`listening.until`), and when the answer was handed to it (`answer.read`). A waiting session
// has it within a second; otherwise its hooks hand it over when its step ends or when she next writes to it.
const isListening = (c) => c.listening?.until > nowSec();
function answerState(c) {
  const a = c.answer;
  if (!a || a.draft) return isListening(c) ? 'Claude is waiting for your answer' : '';
  if (a.read) return `Claude has your answer · ${whenWords(a.read.at)}`;
  if (isListening(c)) return 'Sent · Claude is picking it up';
  return c.session ? 'Sent · not read yet: its session gets it at its next step, or when you next write to it' : 'Sent · not read yet: no session is waiting for it';
}
const sentWords = (c) => (isListening(c) ? 'Sent. Claude is waiting for it' : c.session ? 'Sent. Claude gets it at its next step' : 'Sent. No session is waiting for it yet');
const saveCard = (c) => api('deskSave', { id: c.id, json: JSON.stringify(c, null, 1) }).catch(showError);
// An answer goes out with the marked-up copies of the photos on screen, if she drew on them
// (written first, so the session never reads an answer whose drawing isn't on disk yet).
async function saveAnswer(c) {
  const shown = [leftShown(), Pair.right].filter(Boolean);
  await flushInk();
  const marked = markedCopies(shown);
  if (c.answer) { if (marked.length) c.answer.marked = marked; else delete c.answer.marked; }
  return saveCard(c);
}
const ANSWER = { good: ['Looks good', 'st-good'], needs: ['Needs work', 'st-needs'], note: ['Replied', 'st-skip'] };
// To review: what waits for her, then what Claude is working on. Answered: what she already said.
// The lists are filters of All products: a row is a product, the same row as under All products, whichever list shows it. Its cards from Claude
// are a thread: every card about that product, newest first, a line of pills on the open card (card.js). To review =
// the products with a card that waits for her (newest first), then those Claude says it is working on; Answered = the
// products whose cards she all answered. A card that names no product is a row of its own (its session's cards together).
function cardThreads() {
  const by = new Map();
  for (const c of shownCards().filter((x) => !isWorking(x))) {
    const k = c.sku ? `p:${c.sku}` : `s:${c.session || c.id}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(c);
  }
  return [...by.values()].map((g) => g.sort((x, y) => y.at - x.at));
}
const threadOf = (c) => (!c || isWorking(c) ? (c ? [c] : []) : cardThreads().find((g) => g.includes(c)) || [c]);
const productOfCards = (sku, cards, at) => ({ sku, task: taskFor(sku)?.task, cards, at });
function reviewRows() {
  const rows = [];
  for (const g of cardThreads()) {
    const lead = g.find((c) => !answered(c));
    if (lead) rows.push(lead.sku ? productOfCards(lead.sku, g, lead.at) : { card: lead, group: g, at: lead.at });
  }
  rows.sort((x, y) => y.at - x.at);
  for (const c of shownCards().filter(isWorking).sort((x, y) => y.at - x.at)) { // what Claude says it is working on
    if (c.sku ? rows.some((r) => r.sku === c.sku) : false) continue;
    rows.push(c.sku ? productOfCards(c.sku, [], c.at) : { card: c, at: c.at });
  }
  return rows;
}
const answeredRows = () => cardThreads().filter((g) => g.every(answered))
  .map((g) => (g[0].sku ? productOfCards(g[0].sku, g, g[0].at) : { card: g[0], group: g, at: g[0].at })).sort((x, y) => y.at - x.at);
// A thread about several products goes by the words their titles start with ("Clasp Set" for its Red and
// White cards); one product, by that product's name.
function threadName(g) {
  if (new Set(g.map((c) => c.sku || c.id)).size === 1) return cardTitle(g[0]);
  const shared = (names) => {
    const words = names.map((s) => s.trim().split(/\s+/));
    let n = 0;
    while (words[0]?.[n] && words.every((w) => w[n] === words[0][n])) n++;
    const common = (words[0] || []).slice(0, n).join(' ').replace(/[\s:·,–-]+$/, '');
    return common.split(' ').length >= 2 ? common : '';
  };
  // the "<name>: <about>" titles first (one per product), then the products' own names
  const heads = [...new Map(g.filter((c) => (c.title || '').includes(':')).map((c) => [c.sku || c.id, c.title.replace(SKU_RE, '').split(':')[0]])).values()];
  const names = [...new Set(g.map((c) => productName(c.sku)).filter(Boolean))];
  return (heads.length > 1 && shared(heads)) || (names.length > 1 && shared(names)) || cardTitle(g[0]);
}
// What a card is about, without the thread's name it starts with.
const aboutIn = (c, name) => { const a = cardAbout(c) || (c.title || '').replace(SKU_RE, '').trim(); return a.toLowerCase().startsWith(name.toLowerCase()) ? a.slice(name.length).replace(/^[\s:·,–-]+/, '') : a; };

// ---------- products named in a chat, or opened from a link ----------
const SAID_DAYS = 3;
const LOOKUPS_KEY = 'qa.lookups';   // what she opened from a link, per Mac: [{ sku, at }]
const lookups = () => { try { return JSON.parse(localStorage.getItem(LOOKUPS_KEY) || '[]'); } catch { return []; } };
function noteLookups(skus) {
  const rest = lookups().filter((l) => !skus.includes(l.sku));
  try { localStorage.setItem(LOOKUPS_KEY, JSON.stringify([...skus.map((sku) => ({ sku, at: nowSec() })), ...rest].slice(0, 40))); } catch { /* not kept this time */ }
  buildSaid();
}
// One row per product: the newest mention wins. `files` = the said files on the desk.
let saidFiles = [];
function buildSaid() {
  const since = nowSec() - SAID_DAYS * 86400, by = new Map();
  const all = [...saidFiles.flatMap((f) => (f.skus || []).map((s) => ({ ...s, from: f.from }))), ...lookups().map((l) => ({ ...l, text: '', opened: true }))];
  for (const s of all) {
    if (!/^S\d{6,7}$/.test(s.sku) || !(s.at > since)) continue;
    const had = by.get(s.sku);
    if (!had || s.at > had.at) by.set(s.sku, { ...s, text: s.text || had?.text || '' });
    else if (!had.text && s.text) had.text = s.text;
  }
  Desk.said = [...by.values()].sort((a, b) => b.at - a.at || !!b.opened - !!a.opened); // in the same second, the one she just opened goes first
}
const saidRows = () => Desk.said;
const saidAbout = (sku) => Desk.said.find((s) => s.sku === sku && s.text);
// What Claude said about it, without the SKU and name the row already shows.
const saidWords = (text, sku, name) => text.replaceAll(sku, '').replace(name || '\u0000', '').replace(/^[\s:·,–()-]+/, '').replace(/\s+/g, ' ').trim();

// A product is asked for by a link in a chat (qastudio://S…, through the Mac app) or by qa_show.py open
// (a request on the desk, so it also reaches the other Mac). It opens next to the reference photo.
const OPENED_KEY = 'qa.opened';     // open requests already acted on, per Mac
const OPEN_WITHIN = 15 * 60;        // an older request is history, not something to jump to
const openedIds = () => { try { return JSON.parse(localStorage.getItem(OPENED_KEY) || '[]'); } catch { return []; } };
const markOpened = (id) => { try { localStorage.setItem(OPENED_KEY, JSON.stringify([id, ...openedIds().filter((x) => x !== id)].slice(0, 60))); } catch { /* not kept */ } };
let linksWaiting = [];              // links that arrived before the jobs were read
let linkOpened = false;             // a link has put a product on screen this run (start-up then leaves it there)
function openFromLink({ skus = [], card = '' } = {}) {
  if (!App.data) { linksWaiting.push({ skus, card }); return; }
  if (card) markOpened(card);
  skus = skus.filter((s) => /^S\d{6,7}$/.test(s));
  if (!skus.length) return;
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (Ink.on) setDrawing(false);
  noteLookups(skus);
  linkOpened = true;
  const sku = skus[0];
  if (Column.rows.some((r) => r.sku === sku)) { renderSidebar(); openItem({ sku }); } // already in the list on screen: stay there
  else select('said', { sku });
}
function takeOpenRequests(requests) {
  const done = openedIds(), fresh = requests.filter((c) => !done.includes(c.id) && nowSec() - c.at < OPEN_WITHIN).sort((a, b) => a.at - b.at);
  for (const c of fresh) {
    openFromLink({ skus: c.skus || [], card: c.id });
    api('attention', { front: true }).catch(() => { /* it opened all the same */ });
  }
}

// Products whose photos changed in the last two days: what is being worked on, whoever is doing it.
const RECENT_DAYS = 2;
const recentProducts = () => { const since = nowSec() - RECENT_DAYS * 86400; return Catalog.newest.filter((e) => e.last > since); };

// The Mac app calls this when a card file was added, removed or rewritten.
async function deskChanged() {
  if (!native) return;
  let files;
  try { files = JSON.parse(await api('desk')).sort((a, b) => b.at - a.at); } catch (e) { return showError(e); }
  Desk.cards = files.filter((c) => !['said', 'open', 'names'].includes(c.kind));
  const names = files.find((c) => c.kind === 'names')?.names || {}, namesChanged = JSON.stringify(names) !== JSON.stringify(Desk.names);
  Desk.names = names;
  if (namesChanged && Catalog.ready) applyNames();
  // A card with no SKU of its own is about the one its title or its photos' paths name.
  for (const c of Desk.cards) c.sku ||= skuOf(c.title) || skuOf(cardPhotos(c).join(' '));
  saidFiles = files.filter((c) => c.kind === 'said');
  buildSaid();
  takeOpenRequests(files.filter((c) => c.kind === 'open'));
  Desk.photoAt = new Map();
  for (const c of Desk.cards) for (const p of cardPhotos(c)) Desk.photoAt.set(p, Math.max(Desk.photoAt.get(p) || 0, +c.at || 0));
  renderSidebar();
  if (!$('col-head').contains(document.activeElement)) renderColumn(); // not while she types the job's note
  if (App.item?.cardId && !openCard()) cardGone();
  else if (App.item) { renderHead(); markCurrentItem(); }
  renderPop();
}

// ---------- the popup ----------
// ✕ closes this one; for 4 s after, the ✕ of the next one reads "Clear all N" and closes every one
// waiting. A closed popup never pops again on this Mac (qa.popClosed), and its card stays under To review.
const POP_CLOSED = 'qa.popClosed', CLEAR_ALL_MS = 4000;
try { for (const id of JSON.parse(localStorage.getItem(POP_CLOSED) || '[]')) Desk.later.add(id); } catch { /* none kept */ }
function closePops(ids) {
  for (const id of ids) Desk.later.add(id);
  try { localStorage.setItem(POP_CLOSED, JSON.stringify([...Desk.later].slice(-300))); } catch { /* kept for this run only */ }
}
const popsWaiting = () => waitingCards().filter((c) => !c.seen && !Desk.later.has(c.id));
let clearAllTimer = 0;
function renderPop() {
  const fresh = popsWaiting(), c = fresh[0], el = $('desk-pop');
  el.hidden = !c;
  if (!c) return;
  if (!Desk.announced.has(c.id)) {
    Desk.announced.add(c.id);
    api('attention', { front: c.front !== false }).catch(() => { /* the popup is still there */ });
  }
  const cover = cardPhotos(c).at(-1), about = cardAbout(c), all = fresh.length > 1 && Date.now() < Desk.clearAllUntil;
  el.dataset.card = c.id;
  el.innerHTML = `${cover ? `<img class="thumb" src="${esc(thumbURL(cover))}" alt="">` : ''}
    <div class="pop-text"><small>${cardFrom(c)}${fresh.length > 1 ? ` · ${fresh.length - 1} more` : ''}</small>
      <b>${esc(cardTitle(c))}</b>${about ? `<p class="about">${esc(about)}</p>` : ''}${c.points?.length ? cardPoints({ points: c.points.slice(0, 2) }) : c.text ? `<p>${esc(c.text)}</p>` : ''}</div>
    <div class="pop-btns"><button class="primary" data-act="look">Look</button></div>
    ${all ? `<button class="pop-x all" data-act="close-all" title="Close all ${fresh.length} popups. They stay under To review">Clear all ${fresh.length}</button>`
      : `<button class="pop-x icon" data-act="close" title="Close. It stays under To review${fresh.length > 1 ? '. Press ✕ again to clear all' : ''}" aria-label="Close">${icon('x')}</button>`}`;
}
$('desk-pop').addEventListener('click', (e) => {
  const act = e.target.closest('button')?.dataset.act, id = e.currentTarget.dataset.card;
  if (act === 'look') select('review', { cardId: id });
  if (act === 'close') {
    closePops([id]);
    Desk.clearAllUntil = Date.now() + CLEAR_ALL_MS;
    clearTimeout(clearAllTimer);
    clearAllTimer = setTimeout(renderPop, CLEAR_ALL_MS + 50); // back to a plain ✕
    renderPop();
  }
  if (act === 'close-all') {
    const ids = popsWaiting().map((c) => c.id);
    closePops(ids);
    Desk.clearAllUntil = 0;
    renderPop();
    toast(`${plural(ids.length, 'popup')} cleared. They are still under To review`);
  }
});

