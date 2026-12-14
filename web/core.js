'use strict';
// QA Studio page, part 1 of 20: helpers, the bridge to the Mac app, saved state, plain dates.
// Load order (index.html): core, layout, catalog, compare, jobs, viewer, desk, draw, brief, main. Plain scripts, one shared scope.
//
// The model, in the reviewer's words: a JOB (on the agenda, maybe due) holds PRODUCTS (SKUs) and plain
// to-dos. A product has PHOTOS: the reference ones, ours finished, ours in progress. Checking a product =
// looking at ours next to theirs and deciding: Looks good, Needs work (flag + note), or Skip.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const base = (p) => (p ? p.split('/').pop() : '');
const uid = () => Math.random().toString(36).slice(2, 12);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// A photo's address carries when it last changed, so a re-rendered file under the same name is never shown stale.
// (The newer of the catalogue's time and the time of a card from Claude that names the photo.)
const stamp = (p) => { const m = Math.max(Catalog.byPath.get(p)?.m || Catalog.stamps?.get(p) || 0, Desk.photoAt.get(p) || 0); return m ? `&m=${m}` : ''; };
const imgURL = (p) => `img?path=${encodeURIComponent(p)}${stamp(p)}`;
const thumbURL = (p, s = 320) => `thumb?path=${encodeURIComponent(p)}&s=${s}${stamp(p)}`;
const SKU_RE = /(?<![A-Za-z0-9])S\d{6,7}(?!\d)/g;
const skuOf = (text) => (String(text || '').match(SKU_RE) || []).at(-1) || '';
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Small line icons, drawn in a 16 × 16 box. A button or row in index.html asks for one with data-icon.
const ICONS = {
  hide: 'M8 2.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM4.2 11.8l7.6-7.6',
  gear: 'M14.5 6.9L14.5 9.1L12.7 9.3L12.2 10.5L13.4 11.8L11.8 13.4L10.5 12.2L9.2 12.7L9.1 14.5L6.9 14.5L6.7 12.7L5.5 12.2L4.2 13.4L2.6 11.8L3.8 10.5L3.3 9.2L1.5 9.1L1.5 6.9L3.3 6.7L3.8 5.5L2.6 4.2L4.2 2.6L5.5 3.8L6.8 3.3L6.9 1.5L9.1 1.5L9.3 3.3L10.5 3.8L11.8 2.6L13.4 4.2L12.2 5.5L12.7 6.8ZM8 5.9a2.1 2.1 0 100 4.2 2.1 2.1 0 000-4.2z',
  send: 'M14.5 1.6L1.6 6.9l5.2 2.2 2.2 5.3 5.5-12.8zM6.8 9.1l7.6-7.4',
  spark: 'M8 2l1.5 3.7L13.5 7 9.5 8.4 8 12.5 6.5 8.4 2.5 7l4-1.3L8 2z',
  clock: 'M8 2.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM8 5v3.2l2 1.3',
  grid: 'M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z',
  flag: 'M3.5 14V2.5M3.5 3H12l-1.7 2.7L12 8.5H3.5',
  plus: 'M8 3v10M3 8h10',
  pencil: 'M11.3 2.6l2.1 2.1L5.2 12.9 2.5 13.5l.6-2.7 8.2-8.2z',
  expand: 'M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9',
  undo: 'M5.5 3.5l-3 3 3 3M2.5 6.5H9a3.5 3.5 0 010 7H6.5',
  check: 'M3 8.5l3.2 3L13 4.5',
  tray: 'M2.5 9.5l1.8-6h7.4l1.8 6v3.5h-11zM2.5 9.5h3.2l.8 1.6h3l.8-1.6h3.2',
  chat: 'M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z',
  back: 'M6.5 4.5l-3.5 3.5 3.5 3.5M3 8h10',
  up: 'M3.5 10l4.5-4.5 4.5 4.5',
  down: 'M3.5 6l4.5 4.5 4.5-4.5',
  dots: 'M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01',
  x: 'M4 4l8 8M12 4l-8 8',
  help: 'M8 2.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM6.3 6.4a1.8 1.8 0 113.2 1.1c-.6.6-1.5.9-1.5 1.8M8 11.2h.01',
};
const icon = (name) => `<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
for (const el of document.querySelectorAll('[data-icon]')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));

// Bridge to the Mac app (mac/Bridge.swift). In a plain browser (testing only)
// the same calls go to a dev harness at dev-api.
const native = window.webkit?.messageHandlers?.qa;
async function api(fn, args = {}) {
  if (native) return native.postMessage({ fn, ...args });
  const r = await fetch('dev-api', { method: 'POST', body: JSON.stringify({ fn, ...args }) });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

let toastTimer;
function toast(text, ms = 2600) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
const showError = (e) => toast(`Something went wrong: ${e.message || e}`);

// ---------- motion ----------
// One set of rules for every animation in the app:
//  · short (120–320 ms); nothing she does ever waits on one, a new change cuts the running one short;
//  · only while this window has her focus and the Mac is not set to reduce motion (System Settings › Accessibility).
//    A window behind others gets no animation frames, so an animation started there would hang on its first frame;
//    the self-test windows are such windows, so the tests see the app without motion;
//  · fast stepping (J / K, arrows held down) shows each step at once (stepped / stepIsRapid below).
// `html.motion` switches the CSS side on (transitions and enter / exit at the end of app.css), `motionOK()` the JS side.
// `ease` for things that appear (quick to come, slow to settle); `move` for the photos moving or resizing: an even start,
// since an ease that does most of the way in the first frames reads as a jump (2026-12-01 recording: 61% in 33 ms).
const MOTION = { fast: 120, mid: 180, slow: 260, glide: 320, ease: 'cubic-bezier(.2,.8,.2,1)', move: 'cubic-bezier(.4,0,.2,1)' };
const RAPID_MS = 170;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const Motion = { force: false }; // tests/motion.js turns motion on in a test window, to check every animation starts and ends
// It is asked fresh each time, and html.motion follows the answer: a page reloaded in a window that already has her
// focus never gets a focus event (2026-12-01 recording: the CSS side stayed off after ⌘⇧R, so the photos jumped).
function motionOK() {
  const ok = Motion.force || (!reduceMotion.matches && document.visibilityState === 'visible' && document.hasFocus());
  document.documentElement.classList.toggle('motion', ok);
  return ok;
}
const calmMotion = () => !motionOK();
const paintMotion = () => { motionOK(); };
for (const ev of ['focus', 'blur']) addEventListener(ev, () => setTimeout(paintMotion));
for (const ev of ['pointerdown', 'keydown', 'pointerover']) addEventListener(ev, paintMotion, { capture: true, passive: true });
document.addEventListener('visibilitychange', paintMotion);
reduceMotion.addEventListener?.('change', paintMotion);
paintMotion();
// stepped(kind) at each of HER steps (J / K, an arrow, a photo in the dock or the strip, Time Machine), never when the app
// sets the photos again inside one step (2026-12-01 recording: Auto re-matching the left counted as a second step, so
// a product change lost its fade); stepIsRapid(kind) after it: was this step hard on the heels of the one before?
const lastStep = {}, stepGap = {};
function stepped(kind) {
  const now = performance.now();
  stepGap[kind] = now - (lastStep[kind] ?? -1e9);
  lastStep[kind] = now;
  if (stepGap[kind] >= RAPID_MS) return;
  document.documentElement.classList.add('rapid'); // (the CSS enter fades stay off too: app.css)
  clearTimeout(stepped.timer);
  stepped.timer = setTimeout(() => document.documentElement.classList.remove('rapid'), RAPID_MS);
}
const stepIsRapid = (kind) => (stepGap[kind] ?? 1e9) < RAPID_MS && performance.now() - lastStep[kind] < RAPID_MS;
// An animation that always ends: cancelled after its time, also when no frame ever comes. One per element at a time.
function animateOnce(el, frames, { ms = MOTION.mid, easing = MOTION.ease, delay = 0 } = {}) {
  if (!el || !motionOK()) return null;
  el.motionRun?.cancel();
  const run = el.animate(frames, { duration: ms, easing, delay, fill: 'backwards' });
  el.motionRun = run;
  setTimeout(() => { run.cancel(); if (el.motionRun === run) el.motionRun = null; }, ms + delay + 80);
  return run;
}
// Runs `fn` once, at the next frame (or 16 ms later in a window that gets no frames); asking again before then changes
// nothing. Never a timer started over at each call: that one never ran while she kept dragging, so the photos' names and
// Time Machine caught up only when she paused.
const soonDue = new Map();
function onceSoon(fn) {
  if (soonDue.has(fn)) return;
  const run = () => {
    const due = soonDue.get(fn);
    if (!due) return;
    soonDue.delete(fn); cancelAnimationFrame(due.frame); clearTimeout(due.timer);
    fn();
  };
  soonDue.set(fn, { frame: requestAnimationFrame(run), timer: setTimeout(run, 16) });
}
// New content comes up into place (a header, a list, the dock's photos).
const fadeIn = (el, { y = 4, ms = MOTION.mid, delay = 0 } = {}) => animateOnce(el, [{ opacity: 0, translate: `0 ${y}px` }, { opacity: 1, translate: '0 0' }], { ms, delay });
// A change of layout (a column shown or hidden, Big view, Usual Layout) morphs from the old look to the new one (compact
// does not: its photos glide, compare.js stageResized).
// The page stays usable: the morph is skipped as soon as its time is up, whether or not frames came.
// (`vt` on <html> names the columns and the dock for the morph, only while it runs: app.css)
function smoothly(change) {
  if (!motionOK() || !document.startViewTransition) return change();
  const root = document.documentElement;
  root.classList.add('vt');
  smoothly.live = (smoothly.live || 0) + 1; // a second morph before the first is over keeps the names on
  let ended = false;
  const end = () => { if (ended) return; ended = true; if (--smoothly.live <= 0) root.classList.remove('vt'); };
  let vt;
  // the photos are fitted to their new stage before the new look is taken, so the morph ends where they are
  try { vt = document.startViewTransition(() => { change(); if (typeof sizeCompare === 'function') sizeCompare(); }); } catch { end(); return change(); }
  vt.finished.then(end, end);
  setTimeout(() => { vt.skipTransition?.(); end(); }, MOTION.glide + 150);
  return vt;
}

// ---------- dragging (column lines, column handles, rows) ----------
// Follows the pointer from a pointerdown until it lets go. `move` and `end` get the pointer events.
function trackDrag({ move, end }) {
  const stop = (e) => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', stop);
    removeEventListener('pointercancel', stop);
    delete document.body.dataset.drag;
    end(e);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', stop);
  addEventListener('pointercancel', stop);
}
// Nothing in the page starts a drag of its own. A picture, a link or selected text pressed and moved would
// otherwise leave the window as a real file drag (WebKit does that by itself), and every app it passes over
// answers with its "drop files here" overlay (2026-11-20, over the Claude app, while only moving a row).
// The one thing that leaves the window is the brief, and the Mac side starts that drag itself (brief.js).
addEventListener('dragstart', (e) => e.preventDefault(), true);
// While something is being dragged the whole window shows one cursor and selects no text.
const dragCursor = (cursor) => { document.body.dataset.drag = cursor; };
// A drag that ends over a row or button must not also count as a click on it.
function swallowClick() {
  const eat = (e) => { e.stopPropagation(); e.preventDefault(); };
  addEventListener('click', eat, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', eat, { capture: true }), 0);
}
// The line that shows where a dragged column or row will land.
function dropLine(kind, box) {
  const line = $('drop-line');
  line.hidden = !kind;
  if (!kind) return;
  line.className = `drop-line ${kind}`;
  Object.assign(line.style, { left: '', top: '', width: '', height: '' }, Object.fromEntries(Object.entries(box).map(([k, v]) => [k, `${v}px`])));
}

// ---------- saved state ----------
function seed() {
  // A first run starts with one empty job; jobs you are not doing get hidden, not deleted.
  return { ui: {}, lists: [newJob({ name: 'First job', asap: true })] };
}
const newJob = (fields) => ({ id: uid(), name: '', due: '', asap: false, note: '', folder: '', hidden: false, tasks: [], ...fields });
const newTask = (fields) => ({ id: uid(), text: '', sku: '', status: 'todo', a: '', b: '', ...fields });

// Saved files from before the redesign: done / Pass / Fail become one status.
function migrate(data) {
  if (!Array.isArray(data?.lists)) throw new Error('that is not a jobs file');
  data.ui ||= {};
  // Where she put things herself in the lists from Claude (jobs.js, "her own arrangement"): moved = row key ->
  // the list it now shows in; order = list -> row keys in her order. Shared by both Macs with the jobs.
  data.desk ||= {};
  data.desk.moved ||= {}; data.desk.order ||= {};
  for (const l of data.lists) for (const t of (l.tasks ||= [])) {
    t.sku ??= skuOf(t.text) || skuOf(t.folder);
    t.status ??= t.qa === 'fail' ? 'needs' : t.done || t.qa === 'pass' ? 'good' : 'todo';
    delete t.done; delete t.qa; delete t.folder;
  }
  if (data.ui.listId && !data.ui.sel) data.ui.sel = `job:${data.ui.listId}`;
  delete data.ui.listId; delete data.ui.view; delete data.ui.showHidden;
  return data;
}

const STATUS = {
  todo: { label: 'To check', cls: 'st-todo' },
  needs: { label: 'Needs work', cls: 'st-needs' },
  good: { label: 'Looks good', cls: 'st-good' },
  skip: { label: 'Skipped', cls: 'st-skip' },
};

const App = {
  data: null,
  item: null,            // what the viewer shows: { sku }, { taskId } for a plain to-do, or { cardId } for something Claude sent
  // sized = the frame (aw × ah) is the left photo's real pixel size, not yet its small stand-in's
  compare: { mode: 'side', scale: 1, x: 0, y: 0, fitted: true, sized: false, split: 0.5, flick: null, aw: 0, ah: 0, bw: 0, bh: 0 },
  diff: null,            // { url, metrics } for the current pair, once Differences has asked for it
  diffFailed: false,
  diffBusy: '',          // the pair being compared right now
  diffCache: new Map(),  // "a|b" -> { url, metrics }
};
// The two photos on screen. Old on the left, new on the right: `left` is the reference photo (or what she put
// there), `right` is ours. picked = she chose one by hand. auto = the left follows the view of ours (front,
// side, back…) until she picks a left photo herself. lock = an older version of ours held on the left until its
// × is pressed; peek = one she is hovering in the list of older versions. Neither is saved.
const Pair = { left: '', right: '', picked: false, auto: true, lock: '', peek: '', prevRight: '' };
const leftShown = () => Pair.peek || Pair.lock || Pair.left;
const pair = () => ({ a: leftShown(), b: Pair.right });
const clearPair = () => Object.assign(Pair, { left: '', right: '', lock: '', peek: '' });
// The pair by address, so a file re-rendered under the same name counts as a different pair.
const pairKey = () => `${leftShown() && imgURL(leftShown())}|${Pair.right && imgURL(Pair.right)}`;
// Is she typing in a box inside this part of the page? (Then that part is not redrawn under her.)
const typingIn = (id) => $(id).contains(document.activeElement) && document.activeElement.matches('input, textarea');

const jobs = () => App.data.lists;
// Which list is open is kept per Mac. (It used to ride in the shared jobs file, which was then
// rewritten on every click and fought with the other Mac.)
const OPEN_LIST_KEY = 'qa.open';
let openList = '';
const selKey = () => openList || 'recent';
function setOpenList(key) {
  openList = key;
  try { localStorage.setItem(OPEN_LIST_KEY, key); } catch { /* not kept this time */ }
}
const savedOpenList = () => { try { return localStorage.getItem(OPEN_LIST_KEY) || ''; } catch { return ''; } };
const currentJob = () => (selKey().startsWith('job:') ? jobs().find((l) => `job:${l.id}` === selKey()) : null);
const findTask = (id) => jobs().flatMap((l) => l.tasks).find((t) => t.id === id);

// Which jobs hold a SKU. Rebuilt on first use after any change (save() drops it).
let skuLinks = null;
function linksOf(sku) {
  if (!skuLinks) {
    skuLinks = new Map();
    for (const job of jobs()) for (const task of job.tasks) {
      if (task.sku) (skuLinks.get(task.sku) || skuLinks.set(task.sku, []).get(task.sku)).push({ task, job });
    }
  }
  return skuLinks.get(sku) || [];
}
// The task for a SKU: in the current job first, else in any job she is doing.
function taskFor(sku) {
  const links = linksOf(sku), job = currentJob();
  return links.find((x) => x.job === job) || links.find((x) => !x.job.hidden) || null;
}

// Every change to jobs or tasks ends in save().
let saveTimer = null;  // set while a change is waiting to be written
let readOnly = '';     // why nothing is being saved (the jobs file could not be read); '' = saving works
function save() {
  skuLinks = null;
  if (readOnly) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeJobs, 300);
}
async function writeJobs() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    await api('saveState', { json: JSON.stringify(App.data, null, 1) });
    $('save-state').textContent = '';
  } catch (e) {
    $('save-state').textContent = 'Not saved';
    showError(e);
  }
}
// Everything still waiting to be written goes out now: the Mac app calls this before it quits,
// and the page before it reloads. (A decision, a note being typed, a reply to Claude.)
async function flushAll() {
  await Promise.all([saveTimer ? writeJobs() : null, flushNote(), keepReply(), flushInk()]);
  return true;
}
addEventListener('beforeunload', flushAll);

// The jobs file: its jobs, a blank start on a first run, or an error when it is there but can't be
// read or isn't a jobs file (then nothing may be saved over it).
async function readJobs() {
  const r = await api('loadState');
  return r.missing ? null : migrate(JSON.parse(r.text));
}
// The Mac app calls this when the jobs file changed on disk: the other Mac, or a session, edited it.
async function stateChanged() {
  if (readOnly || saveTimer) return; // a change of hers is about to be written; it wins
  let data;
  try { data = await readJobs(); } catch { return; } // half-synced: the next change tries again
  if (!data || saveTimer) return; // she changed something while the file was being read: hers wins
  App.data = data;
  skuLinks = null;
  if (Catalog.ready) fillJobsFromFolders();
  if (selKey().startsWith('job:') && !currentJob()) setOpenList('recent');
  if (App.item?.taskId && !findTask(App.item.taskId)) App.item = null;
  jobsReplaced();
  renderSidebar();
  if (!typingIn('col-head')) renderColumn();
  renderViewer({ keepTyping: true }); markCurrentItem();
  toast('Jobs updated with changes from your other Mac');
}

// ---------- dates, in words ----------
function todayISO() {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
}
function dueInfo(l) {
  if (!l.due) return l.asap ? { cls: 'soon', text: 'ASAP', long: 'As soon as possible', rank: -0.5 } : { cls: '', text: '', long: 'No due date', rank: 1e9 };
  const days = Math.round((Date.parse(l.due) - Date.parse(todayISO())) / 864e5);
  const d = new Date(`${l.due}T12:00`);
  const day = d.toLocaleDateString([], { weekday: 'short' }), date = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  const text = days < 0 ? `${-days} day${days === -1 ? '' : 's'} late` : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 7 ? day : date;
  const long = days < 0 ? `Was due ${day} ${date}` : days === 0 ? 'Due today' : `Due ${day} ${date}`;
  return { cls: days < 0 ? 'late' : days === 0 ? 'today' : '', text, long, rank: days };
}
const ago = (sec) => {
  if (!sec) return '';
  const d = Math.floor((Date.now() / 1000 - sec) / 86400);
  return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 60 ? `${d} days ago` : new Date(sec * 1000).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};
// When a photo was made, as short as it reads: "9:04pm" today, "Nov 23, 9:04pm" this year, "Nov 23 '25, 9:04pm" before.
//
// (one formatter each, made once: toLocaleTimeString with options makes a new one every call, 0.05 ms, and Time Machine
// writes two per version; review 2026-12-01)
const TIME_WORDS = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }), DAY_WORDS = new Intl.DateTimeFormat([], { month: 'short', day: 'numeric' });
const madeAt = (sec) => {
  if (!sec) return '';
  const d = new Date(sec * 1000), now = new Date();
  const time = TIME_WORDS.format(d).replace(/\s*([AP])M$/i, (m, a) => `${a.toLowerCase()}m`);
  if (d.toDateString() === now.toDateString()) return time;
  const day = DAY_WORDS.format(d);
  return `${day}${d.getFullYear() === now.getFullYear() ? '' : ` ’${String(d.getFullYear()).slice(2)}`}, ${time}`;
};
// The time alone ("4:12pm") and the day alone ("Nov 24", "Nov 24 ’25" in another year): the dock's photos show their
// time and its rows go by date.
const timeWord = (sec) => new Date(sec * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s*([AP])M$/i, (m, a) => `${a.toLowerCase()}m`);
const dayWord = (sec) => { const d = new Date(sec * 1000); return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}${d.getFullYear() === new Date().getFullYear() ? '' : ` ’${String(d.getFullYear()).slice(2)}`}`; };
// The days a set of times covers: "Nov 24", "Nov 21 – 24", "Oct 30 – Nov 24".
function daysWord(secs) {
  const s = secs.filter((x) => x > 0);
  if (!s.length) return '';
  const a = new Date(Math.min(...s) * 1000), b = new Date(Math.max(...s) * 1000);
  if (a.toDateString() === b.toDateString()) return dayWord(b / 1000);
  return `${dayWord(a / 1000)} – ${a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? b.getDate() : dayWord(b / 1000)}`;
}
const byDue = (a, b) => dueInfo(a).rank - dueInfo(b).rank;
