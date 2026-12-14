'use strict';
// QA Studio page, part 8 of 20: the lists column and the products column.
// The lists, top to bottom: what Claude put in front of her (To review, Mentioned in chat, Answered),
// the photos by themselves (Latest work, Flagged, All products), then Jobs: lists she keeps herself,
// folded away until she opens them, each ticked off (✓ on hover) when she is done with it.
// In a job, adding is one box (a SKU or a name adds a product, anything else a plain to-do) and a row
// can be dragged to reorder it.

// ---------- jobs ----------
const isDone = (t) => t.status === 'good' || t.status === 'skip';
const doingJobs = () => jobs().filter((l) => !l.hidden).sort(byDue);
const urgentJob = () => doingJobs().find((l) => l.tasks.length) || doingJobs()[0];
// A job she is doing shows ✓ on hover (done with it: it is put away, never deleted); a put-away one shows ↩.
function jobRow(l) {
  const n = l.tasks.length, done = l.tasks.filter(isDone).length, d = dueInfo(l);
  const away = l.hidden ? `<span class="due">${l.done ? 'done' : 'not doing'}</span><button class="icon job-act" data-act="job-back" title="Bring it back to your jobs" aria-label="Bring it back">${icon('back')}</button>`
    : `<span class="due ${d.cls}">${esc(d.text)}</span><button class="icon job-act" data-act="job-done" title="Done with this job: put it away" aria-label="Done with this job">${icon('check')}</button>`;
  return `<li data-sel="job:${l.id}" tabindex="0" aria-current="${selKey() === `job:${l.id}`}">
    <span class="ring ${n && done === n ? 'full' : ''}" style="--p:${n ? (done / n) * 100 : 0}" title="${n ? `${done} of ${n} checked` : 'Nothing in it yet'}"></span>
    <span class="name">${esc(l.name)}</span>${away}
  </li>`;
}
// The jobs are folded away unless she opened them (kept per Mac) or one of them is the list on screen.
const JOBS_OPEN_KEY = 'qa.jobsOpen';
const jobsOpen = () => { try { return localStorage.getItem(JOBS_OPEN_KEY) === '1'; } catch { return false; } };
// A count that changes gives a little pop, so a new card or a new photo is noticed (motion: core.js).
function setCount(el, n) {
  const text = String(n || '');
  if (el.textContent === text) return;
  const had = el.textContent;
  el.textContent = text;
  if (had && text) animateOnce(el, [{ scale: 1.35 }, { scale: 1 }], { ms: MOTION.slow });
}
function renderSidebar() {
  const doing = doingJobs(), away = jobs().filter((l) => l.hidden);
  $('jobs').innerHTML = doing.map(jobRow).join('') || '<li class="empty">No jobs. Press + to start one.</li>';
  $('jobs-hidden').innerHTML = away.map(jobRow).join('');
  $('not-doing-wrap').hidden = !away.length;
  setCount($('count-hidden'), away.length);
  setCount($('count-jobs'), doing.length);
  // The fold is set once, then it is hers: a redraw never opens or shuts it under her pointer (it used to
  // spring back open on every redraw while a job was selected). Choosing a job opens it (select).
  const job = currentJob();
  if (!foldsSet) { foldsSet = true; $('jobs-wrap').open = jobsOpen() || !!job; if (job?.hidden) $('not-doing-wrap').open = true; }
  setCount($('count-all'), Catalog.ready ? Catalog.bySku.size.toLocaleString() : '');
  setCount($('count-flagged'), Catalog.ready ? flaggedProducts().length : '');
  setCount($('count-recent'), Catalog.ready ? recentProducts().length : '');
  // a white number only while something waits for her: unanswered cards, and whatever she dragged in herself
  const waiting = listRows('review').filter((r) => (r.cards ? r.cards.some((c) => !answered(c)) : !r.card || (!isWorking(r.card) && !answered(r.card)))).length;
  setCount($('count-review'), waiting);
  $('count-review').classList.toggle('waiting', !!waiting);
  setCount($('count-said'), listRows('said').length);
  setCount($('count-answered'), listRows('answered').length);
  for (const li of document.querySelectorAll('.smart li')) li.setAttribute('aria-current', String(li.dataset.sel === selKey()));
}
let foldsSet = false;
// A fold opens and shuts smoothly: its height runs between the heading alone and everything in it.
// Only her own click on the Jobs heading is remembered (opening it because a job was chosen is not).
function setFold(fold, open, { remember = false } = {}) {
  if (remember && fold.id === 'jobs-wrap') { try { localStorage.setItem(JOBS_OPEN_KEY, open ? '1' : '0'); } catch { /* not kept this time */ } }
  if (fold.open === open && !fold.folding) return;
  fold.folding?.cancel();
  const shut = fold.querySelector('summary').offsetHeight, from = fold.offsetHeight;
  fold.open = true;
  const full = fold.scrollHeight, to = open ? full : shut;
  fold.style.overflow = 'hidden';
  const run = fold.folding = fold.animate([{ height: `${open ? Math.min(from, shut) : from}px` }, { height: `${to}px` }], { duration: calmMotion() ? 0 : 180, easing: 'cubic-bezier(.3,.7,.2,1)' });
  const done = () => { if (fold.folding !== run) return; fold.folding = null; run.cancel(); fold.style.overflow = ''; fold.open = open; };
  run.onfinish = done;
  setTimeout(done, calmMotion() ? 0 : 220); // also when the window is in the background and the animation never runs
  fold.classList.toggle('shutting', !open); // the chevron turns at once, not when the height has finished
}
// (calmMotion: core.js, the motion rules)
for (const fold of document.querySelectorAll('.side .fold, #jobs-wrap, #not-doing-wrap')) {
  fold.querySelector(':scope > summary').addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    setFold(fold, !(fold.open && !fold.classList.contains('shutting')), { remember: true });
  });
}
// Done with a job (or not doing it after all): it moves to "Done and not doing", and comes back with ↩.
function putJobAway(l, away) {
  l.hidden = away;
  if (away) l.done = todayISO(); else delete l.done;
  save();
  if (away && currentJob() === l) select(waitingCards().length ? 'review' : 'recent'); else renderSidebar();
  toast(away ? `${l.name} is done and put away` : `${l.name} is back on your jobs`);
}

// `open` = the thing to show; otherwise the first one that still needs her.
function select(sel, open) {
  setOpenList(sel);
  if (currentJob() && !$('jobs-wrap').open) setFold($('jobs-wrap'), true);
  $('search').value = '';
  Column.drawn = 0;
  renderSidebar(); renderColumn();
  $('items').scrollTop = 0;
  // Open the first thing that still needs checking, so the next step is always on screen.
  const l = currentJob();
  const first = l ? (l.tasks.find((t) => t.status === 'todo') || l.tasks[0]) : null;
  if (open) openItem(open);
  else if (first) openItem(itemOfTask(first));
  else if (!l && sel !== 'all' && Column.rows[0]) openItem(itemOfRow(Column.rows[0]));
}
for (const id of ['jobs', 'jobs-hidden', 'smart', 'smart-claude']) {
  $(id).addEventListener('click', (e) => {
    const li = e.target.closest('li[data-sel]'), act = e.target.closest('[data-act]')?.dataset.act;
    if (!li) return;
    if (act) return putJobAway(jobs().find((l) => `job:${l.id}` === li.dataset.sel), act === 'job-done');
    select(li.dataset.sel);
  });
  $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.sel) select(e.target.dataset.sel); });
}
$('new-job').addEventListener('click', (e) => { e.preventDefault(); openJobDialog(null); }); // it sits in the fold's heading: don't fold
$('refresh').addEventListener('click', () => scanCatalog());

// ---------- products ----------
const itemOfTask = (t) => (t.sku ? { sku: t.sku } : { taskId: t.id });
const sameItem = (a, b) => !!a && !!b && (
  (!!a.sku && a.sku === b.sku) // the same product, from whichever list (aliases, 2026-11-24)
  || (!!a.cardId && (a.cardId === b.cardId || !!a.group?.includes(b.cardId) || !!b.group?.includes(a.cardId))) // a card of the same thread
  || (!!a.taskId && a.taskId === b.taskId));

// While the jobs column is folded away this menu stands in for it.
function jobSwitch() {
  const opt = (v, label) => `<option value="${v}" ${v === selKey() ? 'selected' : ''}>${esc(label)}</option>`;
  return `<select class="job-switch" id="job-switch" aria-label="List">
    <optgroup label="From Claude">${opt('review', `To review${waitingCards().length ? ` · ${waitingCards().length} waiting` : ''}`)}${opt('said', 'Mentioned in chat')}${opt('answered', 'Answered')}</optgroup>
    <optgroup label="Photos">${opt('recent', 'Latest work')}${opt('flagged', 'Flagged')}${opt('all', 'All products')}</optgroup>
    <optgroup label="Jobs">${doingJobs().map((l) => opt(`job:${l.id}`, l.name)).join('')}<option value="new">New job…</option></optgroup></select>`;
}
function colTitle() {
  const l = currentJob();
  if (l) {
    const n = l.tasks.length, done = l.tasks.filter(isDone).length, needs = l.tasks.filter((t) => t.status === 'needs').length, d = dueInfo(l);
    return `<div class="head-row"><h2>${esc(l.name)}</h2><button class="quiet" id="edit-job" title="Name, due date, folder">Edit</button></div>
      <p class="sub"><span class="due ${d.cls}">${esc(d.long)}</span>${n ? ` · ${done} of ${n} checked${needs ? ` · <span class="needs-text">${needs} need${needs === 1 ? 's' : ''} work</span>` : ''}` : ''}</p>
      <input class="job-note" id="job-note" value="${esc(l.note)}" placeholder="Add a note to this job" aria-label="Job note">`;
  }
  // A list's name only (2026-11-30, no repeats): what it holds is the name's tooltip, as on its row in the lists,
  // and its count is on that row.
  const head = (name, tip, extra = '') => `<div class="head-row"><h2 title="${esc(tip)}">${name}</h2>${extra}</div>`;
  if (selKey() === 'flagged') return head('Flagged', 'Products with a flag or a note, newest first');
  if (selKey() === 'review') {
    const seen = waitingCards().filter((c) => c.seen).length;
    return head('To review', 'Photos Claude sent that wait for your answer, then what it is working on',
      seen ? `<button class="quiet" id="clear-seen" title="Take the ${plural(seen, 'one')} you already looked at off this list. Nothing is answered.">Clear seen</button>` : '');
  }
  if (selKey() === 'said') return head('Mentioned in chat', `Products Claude named in the last ${SAID_DAYS} days, or that you opened from a link. Newest first`);
  if (selKey() === 'answered') return head('Answered', 'What you told Claude, newest first');
  if (selKey() === 'recent') return head('Latest work', `New or changed photos in the last ${RECENT_DAYS} days, newest first`);
  return head('All products', Catalog.ready ? `${Catalog.bySku.size.toLocaleString()} products found in Dropbox and iCloud` : 'Looking for photos…');
}

// Shows on hover, and only in a job (app.css): takes the row out of the job, nothing else.
// The grip to pull a product or a card out of the window onto Claude or any AI (brief.js). On a row it shows
// when the pointer is over the row, and on the open one; the open product also has it in its header.
const PULL_TITLE = 'Drag this onto Claude or any AI: it hands over the photos’ paths, your notes and your drawings. A click copies the brief’s path instead.';
const PULL_GRIP = `<span class="pull-grip row-pull" title="${PULL_TITLE}" aria-label="Drag to an AI">${icon('dots')}</span>`;
const HEAD_GRIP = `<button class="pull-grip" data-act="pull" title="${PULL_TITLE}">${icon('dots')}<span>Drag to AI</span></button>`;
const REMOVE_BUTTON = '<button class="link row-remove" data-act="remove" title="Take it off this list" aria-label="Take it off this list">×</button>';
function statusMark(status) {
  const s = STATUS[status];
  return `<span class="status ${s.cls}" title="${s.label}"><i></i><span>${s.label}</span></span>`;
}
// `said`: when and how Claude mentioned it (a row under Mentioned in chat).
// `cards`: on To review and Answered, the product's cards from Claude (desk.js reviewRows): the row says what the newest
// is about and how it stands, in place of what a chat said.
function productRow(sku, t, said, cards) {
  const e = product(sku), cover = e && coverPhoto(e), name = productName(sku) || t?.text || '';
  const mention = said ? `<span title="${esc(said.text || '')}">${name ? '· ' : ''}${whenWords(said.at)}${said.text ? ` · ${esc(saidWords(said.text, sku, name))}` : ''}</span>` : '';
  const quiet = e && !e.name && e.counts.work + e.counts.final ? '<span class="quiet">no Output folder</span>' : '';
  const busy = workingOn(sku); // a Claude session says it is on this one
  const lead = cards?.length ? cards.find((c) => !answered(c)) || cards[0] : null, about = lead && cardAbout(lead);
  const claude = lead ? `<span title="${esc(cards.map((c) => c.title || '').join('\n'))}">${name ? '· ' : ''}${cards.length > 1 ? `${cards.length} from Claude` : 'From Claude'}${about ? ` · ${esc(about)}` : ''} · ${whenWords(lead.at)}</span>` : '';
  return `<li class="item ${t && isDone(t) ? 'is-done' : ''}" data-sku="${sku}" ${t ? `data-task="${t.id}"` : ''} tabindex="0" aria-current="${sameItem(App.item, { sku })}">
    ${cover ? `<img class="thumb" loading="lazy" decoding="async" src="${esc(thumbURL(cover, 120))}" alt="">` : '<span class="thumb none"></span>'}
    <span class="text"><span class="title">${esc(name || sku)}</span>
      <span class="sub">${name ? `${sku} ` : ''}${claude || mention}${said || lead ? '' : quiet}${e?.notes ? ` <span class="note-count">${plural(e.notes, 'note')}</span>` : ''}${busy ? ` <span class="quiet" title="${esc(busy.text || '')}">Claude is on it</span>` : ''}</span></span>
    <span class="side">${e?.flagged ? tagDots(['Yellow']) : ''}${lead ? cardsState(cards) : t ? statusMark(t.status) : ''}${REMOVE_BUTTON}${PULL_GRIP}</span>
  </li>`;
}
function todoRow(t) {
  return `<li class="item todo ${isDone(t) ? 'is-done' : ''}" data-task="${t.id}" tabindex="0" aria-current="${sameItem(App.item, { taskId: t.id })}">
    <button class="tick" data-act="tick" aria-pressed="${t.status === 'good'}" aria-label="Done"></button>
    <span class="text"><span class="title">${esc(t.text)}</span></span>
    <span class="side">${REMOVE_BUTTON}</span>
  </li>`;
}

// The column's rows, in order: { sku, task } (task missing outside a job), { task } for a to-do,
// or { card } for something Claude sent.
// Long lists are drawn a page at a time; scrolling near the end draws the next page.
const PAGE = 150;
const Column = { rows: [], drawn: 0, dragging: false, stale: false };
// A card row stands for its whole thread (desk.js cardThreads): `group` = the ids of its cards, so any of them open
// counts as that row.
const itemOfRow = (r) => (r.card ? { cardId: r.card.id, ...(r.card.sku ? { sku: r.card.sku } : {}), ...(r.group?.length > 1 ? { group: r.group.map((c) => c.id) } : {}) } : r.sku ? { sku: r.sku } : { taskId: r.task.id });
const rowHTML = (r) => { const html = r.card ? cardRow(r.card, r.group) : r.sku ? productRow(r.sku, r.task, r.said, r.cards) : todoRow(r.task); return r.placed ? html.replace('class="item ', 'class="item placed ') : html; };
// The row of an item in the list on screen: its card's row, else the row of its product (every list is an alias of it)
function rowEl(it) {
  const card = it.cardId && [...$('items').querySelectorAll('.item[data-card]')].find((li) => li.dataset.card === it.cardId || li.dataset.group?.split(' ').includes(it.cardId));
  const sku = it.sku || (it.cardId && deskCard(it.cardId)?.sku); // a card about a product is on that product's row
  return card || (sku ? $('items').querySelector(`.item[data-sku="${sku}"]`) : it.taskId ? $('items').querySelector(`.item.todo[data-task="${it.taskId}"]`) : null);
}
const itemOfEl = (li) => (li.dataset.card ? { cardId: li.dataset.card } : li.dataset.sku ? { sku: li.dataset.sku } : { taskId: li.dataset.task });
const productRows = (list) => list.map((e) => ({ sku: e.sku, task: taskFor(e.sku)?.task }));

// ---------- her own arrangement of the lists from Claude ----------
// To review, Mentioned in
// chat and Answered fill by themselves; on top of that she can drag a row onto another of the three (it then
// shows there instead, until its × or a drag back), and drag rows up and down into her own order. Something new
// lands on top. Kept with the jobs (App.data.desk), so both Macs show the same arrangement.
const MOVABLE = ['review', 'said', 'answered'];
const LIST_NAME = { review: 'To review', said: 'Mentioned in chat', answered: 'Answered' };
const keyOfRow = (r) => (r.card ? `card:${r.card.id}` : r.sku ? `sku:${r.sku}` : `task:${r.task.id}`);
const keyOfItem = (it) => (it.cardId ? `card:${it.cardId}` : it.sku ? `sku:${it.sku}` : `task:${it.taskId}`);
const arrangement = () => App.data?.desk || { moved: {}, order: {} };
function rowOfKey(key) {
  const id = key.slice(key.indexOf(':') + 1);
  if (key.startsWith('card:')) { const card = deskCard(id); return card && !card.status ? { card, group: threadOf(card) } : null; }
  return key.startsWith('sku:') ? { sku: id, task: taskFor(id)?.task, said: Desk.said.find((x) => x.sku === id) } : null;
}
const naturalRows = {
  review: () => reviewRows(),       // one row per thread (desk.js, loaded after this file)
  answered: () => answeredRows(),
  said: () => saidRows().map((said) => ({ sku: said.sku, task: taskFor(said.sku)?.task, said })),
};
// The list a row shows in by itself ('' = none of the three: a product from Latest work, a job…).
const homeOf = (key) => MOVABLE.find((list) => naturalRows[list]().some((r) => keyOfRow(r) === key)) || '';
function listRows(list) {
  const { moved, order } = arrangement();
  const rows = naturalRows[list]().filter((r) => (moved[keyOfRow(r)] || list) === list), have = new Set(rows.map(keyOfRow));
  for (const [key, to] of Object.entries(moved)) {
    const r = to === list && !have.has(key) && rowOfKey(key);
    if (r) rows.unshift({ ...r, placed: true });
  }
  const at = new Map((order[list] || []).map((k, i) => [k, i]));
  // her order where she set one; anything not in it yet is new and goes on top, as it came
  return rows.map((r, i) => [r, at.has(keyOfRow(r)) ? at.get(keyOfRow(r)) : i - 1e6]).sort((a, b) => a[1] - b[1]).map(([r]) => r);
}
function moveRow(it, target) {
  const sku = it.sku || deskCard(it.cardId)?.sku || '', what = it.cardId ? cardTitle(deskCard(it.cardId)) : productName(sku) || sku;
  if (target.startsWith('job:')) {
    const l = jobs().find((x) => `job:${x.id}` === target);
    if (!sku) return toast('Only a product with an S number can go in a job');
    if (l.tasks.some((t) => t.sku === sku)) return toast(`${what} is already in ${l.name}`);
    l.tasks.push(newTask({ sku, text: productName(sku) }));
    save(); renderSidebar(); renderColumn();
    return toast(`Added to ${l.name}`);
  }
  const { moved, order } = arrangement(), key = keyOfItem(it);
  if (homeOf(key) === target) delete moved[key]; else moved[key] = target;
  for (const list of MOVABLE) if (order[list]) order[list] = order[list].filter((k) => k !== key);
  if (Desk.cards.length) for (const k of Object.keys(moved)) if (k.startsWith('card:') && !deskCard(k.slice(5))) delete moved[k]; // cards that are gone
  save(); renderSidebar(); renderColumn(); markCurrentItem();
  toast(`Moved to ${LIST_NAME[target]}`);
}
function takeOff(it) {
  delete arrangement().moved[keyOfItem(it)];
  save(); renderSidebar(); renderColumn(); markCurrentItem();
  toast(`Taken off ${LIST_NAME[selKey()]}`);
}

function renderColumn() {
  // While she holds a row, the list is not redrawn under it (a card marked seen, a rescan, the other Mac):
  // the redraw waits until she lets go.
  if (Column.dragging) { Column.stale = true; return; }
  const l = currentJob(), sel = selKey();
  $('col-head').innerHTML = jobSwitch() + colTitle();
  $('add-form').hidden = !l;
  $('items').classList.toggle('in-job', !!l);
  $('search-wrap').hidden = sel !== 'all';
  Column.rows = l ? l.tasks.map((t) => ({ sku: t.sku, task: t }))
    : MOVABLE.includes(sel) ? listRows(sel)
    : !Catalog.ready ? []
    : productRows(sel === 'flagged' ? flaggedProducts() : sel === 'recent' ? recentProducts() : searchProducts($('search').value));
  const empty = l ? `Nothing here yet. Type a SKU or a product name above${l.folder ? ', or wait: products in the job’s folder join by themselves' : ', or link the job’s folder (Edit)'}.`
    : sel === 'review' ? 'Nothing is waiting for you. When Claude sends photos to look at, they pop up and are listed here.'
    : sel === 'answered' ? 'Nothing answered yet.'
    : sel === 'said' ? 'No products mentioned lately. When Claude names a SKU in a chat, it shows up here with its photo and name. Click a SKU link in a chat to open it.'
    : !Catalog.ready ? 'Looking for photos…' : sel === 'flagged' ? 'Nothing flagged.' : sel === 'recent' ? 'No new or changed photos lately.' : 'No products match.';
  Column.drawn = Math.min(Column.rows.length, Math.max(PAGE, Column.drawn)); // a redraw keeps as many rows as were there
  const list = `${sel}|${l?.id || ''}`, was = Column.shown === list && motionOK() ? rowTops() : null;
  $('items').innerHTML = Column.rows.slice(0, Column.drawn).map(rowHTML).join('') || `<li class="empty">${empty}</li>`;
  // Motion (core.js): another list comes up into place; in the same list, rows that moved slide from where they were
  // and new ones come in (a card from Claude, an answer moving a product to Answered).
  if (Column.shown && Column.shown !== list) { fadeIn($('items'), { y: 4 }); fadeIn($('col-head'), { y: 2 }); }
  else if (was && !Column.ownSlide) slideRows(was); // (a row she dragged has its own slide, below)
  Column.shown = list;
}
const rowKey = (el) => el.dataset.task || el.dataset.card || el.dataset.sku || '';
function rowTops() {
  const box = $('items').getBoundingClientRect(), tops = new Map();
  for (const el of $('items').querySelectorAll('.item')) { const r = el.getBoundingClientRect(); if (r.bottom > box.top && r.top < box.bottom) tops.set(rowKey(el), r.top); }
  return tops;
}
function slideRows(was) {
  if (!was.size) return;
  const box = $('items').getBoundingClientRect();
  let fresh = 0;
  for (const el of $('items').querySelectorAll('.item')) {
    const r = el.getBoundingClientRect();
    if (r.top > box.bottom || r.bottom < box.top) continue;
    const from = was.get(rowKey(el));
    if (from === undefined) { if (fresh++ < 6) fadeIn(el, { y: -6, ms: MOTION.slow }); }
    else if (Math.abs(from - r.top) > 1) animateOnce(el, [{ translate: `0 ${from - r.top}px` }, { translate: '0 0' }], { ms: MOTION.slow });
  }
}
function drawRowsTo(n) {
  n = Math.min(Column.rows.length, n);
  if (n <= Column.drawn) return;
  $('items').insertAdjacentHTML('beforeend', Column.rows.slice(Column.drawn, n).map(rowHTML).join(''));
  Column.drawn = n;
}
$('items').addEventListener('scroll', (e) => {
  const el = e.currentTarget;
  if (el.scrollTop + el.clientHeight > el.scrollHeight - 600) drawRowsTo(Column.drawn + PAGE);
}, { passive: true });
$('search').addEventListener('input', debounce(() => { Column.drawn = 0; renderColumn(); $('items').scrollTop = 0; }, 120));

function markCurrentItem() {
  $('items').querySelector('[aria-current=true]')?.setAttribute('aria-current', 'false');
  if (!App.item) return;
  drawRowsTo(Column.rows.findIndex((r) => sameItem(itemOfRow(r), App.item)) + 1);
  const li = rowEl(App.item);
  li?.setAttribute('aria-current', 'true');
  li?.scrollIntoView({ block: 'nearest', behavior: motionOK() && !stepIsRapid('item') ? 'smooth' : 'auto' });
}

$('items').addEventListener('click', (e) => {
  const li = e.target.closest('.item');
  if (!li) return;
  if (e.target.dataset.act === 'remove') {
    if (li.classList.contains('placed')) return takeOff(itemOfEl(li));
    const l = currentJob(), t = findTask(li.dataset.task);
    if (!l || !t) return;
    l.tasks.splice(l.tasks.indexOf(t), 1);
    if (sameItem(App.item, itemOfTask(t))) { App.item = null; clearPair(); renderViewer(); renderCompare(); }
    save(); renderSidebar(); renderColumn();
    toast(`${productName(t.sku) || t.text || t.sku} taken out of ${l.name}`);
    return;
  }
  if (e.target.dataset.act === 'tick') {
    const t = findTask(li.dataset.task);
    t.status = t.status === 'good' ? 'todo' : 'good';
    save(); renderSidebar(); renderColumn();
    recordVerdict(t);
    return;
  }
  openItem(itemOfEl(li));
});
$('items').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.item')) e.target.click(); });
$('col-head').addEventListener('click', (e) => {
  if (e.target.id === 'edit-job') openJobDialog(currentJob());
  if (e.target.id === 'clear-seen') clearSeen(e.target);
});
$('col-head').addEventListener('input', (e) => {
  if (e.target.id === 'job-note') { currentJob().note = e.target.value; save(); }
});
$('col-head').addEventListener('change', (e) => {
  if (e.target.id !== 'job-switch') return;
  if (e.target.value === 'new') { e.target.value = selKey(); return openJobDialog(null); }
  select(e.target.value);
});

// Drag a row: up or down to put the list in her own order (a job, To review, Mentioned in chat, Answered), or
// onto a list at the left to move it there (onto a job: the product joins it). The row lifts and follows the
// pointer, the lists that can take it are outlined, the others make room when it lands. The grip (six dots)
// is not part of this: that one pulls the product out of the window, to an AI (brief.js).
const dropTargets = () => [...document.querySelectorAll('#smart-claude li[data-sel], #jobs li[data-sel]')];
$('items').addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.item'), l = currentJob(), sel = selKey();
  if (!row || e.button !== 0 || e.target.closest('button, .pull-grip')) return;
  const list = e.currentTarget, x0 = e.clientX, y0 = e.clientY, it = itemOfEl(row), canOrder = !!l || MOVABLE.includes(sel);
  const r0 = row.getBoundingClientRect(), canGo = it.taskId ? [] : dropTargets().filter((li) => li.dataset.sel !== sel);
  let moved = false, before = null, onto = null, lined = false, ghost = null, spring = 0; // before: the row it would land above (null = the end)
  trackDrag({
    move(ev) {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!moved) {
        moved = true;
        Column.dragging = true;
        dragCursor('grabbing');
        ghost = row.cloneNode(true);
        ghost.className = `${row.className} drag-ghost`;
        ghost.removeAttribute('aria-current');
        Object.assign(ghost.style, { width: `${r0.width}px`, left: `${r0.left}px`, top: `${r0.top}px` });
        document.body.append(ghost);
        row.classList.add('moving');
        for (const li of canGo) li.classList.add('can-drop');
      }
      ghost.style.transform = `translate(${ev.clientX - x0}px, ${ev.clientY - y0}px) scale(1.02)`;
      const box = list.getBoundingClientRect(), inside = (el) => { const r = el.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom; };
      const hit = canGo.find((li) => li.offsetParent && inside(li)) || null;
      if (hit !== onto) { onto?.classList.remove('drop-on'); hit?.classList.add('drop-on'); onto = hit; }
      // held over the folded Jobs heading: it opens, so a job can be reached
      const head = $('jobs-wrap').querySelector('summary');
      if (!$('jobs-wrap').open && !it.taskId && inside(head)) spring ||= setTimeout(() => { setFold($('jobs-wrap'), true); spring = 0; }, 450);
      else if (spring && !inside(head)) { clearTimeout(spring); spring = 0; }
      lined = !onto && canOrder && ev.clientX >= box.left && ev.clientX <= box.right;
      if (!lined) return dropLine(null);
      if (ev.clientY < box.top + 28) list.scrollTop -= 14; else if (ev.clientY > box.bottom - 28) list.scrollTop += 14;
      const rows = [...list.querySelectorAll('.item')];
      before = rows.find((el) => ev.clientY < el.getBoundingClientRect().top + el.offsetHeight / 2) || null;
      const y = before ? before.getBoundingClientRect().top : rows.at(-1).getBoundingClientRect().bottom;
      dropLine('row', { top: clamp(y, box.top, box.bottom) - 1, left: box.left + 8, width: box.width - 16 });
    },
    end() {
      clearTimeout(spring);
      row.classList.remove('moving');
      dropLine(null);
      for (const li of canGo) li.classList.remove('can-drop', 'drop-on');
      if (!moved) return;
      Column.dragging = false;
      if (Column.stale) { Column.stale = false; setTimeout(() => { renderColumn(); markCurrentItem(); }, 220); } // what waited, once the row has settled
      swallowClick();
      // The lifted row settles where it was dropped while the change itself is made at once: nothing she did
      // waits on an animation (a window in the background may never finish one).
      const land = (to, then) => {
        const g = ghost.getBoundingClientRect(), gone = ghost;
        then?.();
        if (calmMotion()) return gone.remove();
        gone.animate([{ transform: gone.style.transform }, { transform: `translate(${to.left - r0.left}px, ${to.top - r0.top}px) scale(${to.scale || 1})`, opacity: to.fade ? 0 : 1 }], { duration: 170, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards' });
        setTimeout(() => gone.remove(), 190);
      };
      if (onto) { const t = onto.getBoundingClientRect(), target = onto.dataset.sel; return land({ left: t.left, top: t.top, scale: 0.5, fade: true }, () => moveRow(it, target)); }
      if (!lined) return land({ left: r0.left, top: row.getBoundingClientRect().top }); // let go nowhere: back where it came from
      const keys = Column.rows.map(keyOfRow), key = keyOfItem(l ? itemOfTask(findTask(row.dataset.task)) : it), mine = l ? `task:${row.dataset.task}` : key;
      const target = before ? (l ? `task:${before.dataset.task}` : keyOfItem(itemOfEl(before))) : null;
      if (mine === target) return land({ left: r0.left, top: row.getBoundingClientRect().top });
      const tops = new Map([...list.querySelectorAll('.item')].map((el) => [el.dataset.task || el.dataset.card || el.dataset.sku, el.getBoundingClientRect().top]));
      if (l) {
        const task = findTask(row.dataset.task), at = before && findTask(before.dataset.task);
        l.tasks.splice(l.tasks.indexOf(task), 1);
        l.tasks.splice(at ? l.tasks.indexOf(at) : l.tasks.length, 0, task);
      } else {
        const rest = keys.filter((k) => k !== mine);
        rest.splice(target ? rest.indexOf(target) : rest.length, 0, mine);
        arrangement().order[sel] = rest;
      }
      Column.ownSlide = true; save(); renderColumn(); Column.ownSlide = false; markCurrentItem();
      // every row slides from where it was to where it is now; the dragged one settles from the pointer
      const g = ghost.getBoundingClientRect();
      ghost.remove();
      if (calmMotion()) return;
      for (const el of list.querySelectorAll('.item')) {
        const id = el.dataset.task || el.dataset.card || el.dataset.sku, was = id === (row.dataset.task || row.dataset.card || row.dataset.sku) ? g.top : tops.get(id), now = el.getBoundingClientRect().top;
        if (was !== undefined && Math.abs(was - now) > 1) el.animate([{ transform: `translateY(${was - now}px)` }, { transform: 'none' }], { duration: 190, easing: 'cubic-bezier(.3,.7,.2,1)' });
      }
    },
  });
});

// The column's order, for J / K and "next after a decision".
function stepItem(d) {
  const i = Column.rows.findIndex((r) => sameItem(itemOfRow(r), App.item));
  const next = Column.rows[clamp(i + d, 0, Column.rows.length - 1)];
  stepped('item'); // her own step (motion: J held down shows each product at once; core.js)
  if (next) openItem(itemOfRow(next));
}
function nextToCheck() {
  const l = currentJob();
  if (!l) return stepItem(1);
  const i = l.tasks.findIndex((t) => sameItem(itemOfTask(t), App.item));
  const n = [...l.tasks.slice(i + 1), ...l.tasks.slice(0, i)].find((t) => t.status === 'todo');
  if (n) openItem(itemOfTask(n));
  else toast(`Everything in ${l.name} is checked`);
}

