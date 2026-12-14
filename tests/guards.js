// Test: the guards added after the 2026-11-14 code review. Flag and note writes are replaced by stand-ins.
// Pass: every value true (typing kept through a rescan, reply + Needs work = one "needs" answer, a deleted job's
// open to-do doesn't break the desk, a flag written during a scan survives it, no duplicate product, a row can be
// taken out of a job, a card whose id is not its file name is ignored, a card's photo address carries its time,
// flushAll writes at once), errs [].
select(`job:${urgentJob().id}`); // the tests work in a job; the app itself opens on what Claude sent
const errs = [], out = {}, saves = []; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), realApi = api;
window.api = async (fn, args = {}) => {
  if (fn === 'deskSave') saves.push(JSON.parse(args.json).answer?.verdict || '');
  if (fn !== 'mark' && fn !== 'comment') return realApi(fn, args);
  const m = metaOf(args.path), meta = { t: [...(m.t || [])].filter((t) => t !== 'Yellow'), c: m.c };
  if (fn === 'mark') { if (args.on) meta.t.push('Yellow'); return meta; }
  meta.c = args.text || undefined; return { meta, viaFinder: true };
};
const l = currentJob(), t = l.tasks.find((x) => x.sku && pairFor(x.sku).right), p = pairFor(t.sku);
openItem({ sku: t.sku });
// 1. typing survives a rescan and a reload of the jobs file
const note = $('note-text'); note.focus(); note.value = 'half a sent'; catalogChanged();
out.noteKept = document.activeElement === note && note.isConnected && note.value === 'half a sent';
const jn = $('job-note'); jn.focus(); jn.value = 'job note being typed'; catalogChanged();
out.jobNoteKept = document.activeElement === jn && jn.isConnected;
jn.blur();
// 2. a typed reply, then the Needs work button: one answer, "needs"
await realApi('deskSave', { id: 'g1', json: JSON.stringify({ id: 'g1', at: nowSec(), kind: 'show', title: 'Guard card', right: p.right, front: false }) });
await realApi('deskSave', { id: 'bad1', json: JSON.stringify({ id: 'x"]y', at: nowSec(), kind: 'show', title: 'Wrong id', right: p.right, front: false }) });
await wait(3200);
out.badIdIgnored = Desk.cards.length === 1 && Desk.cards[0].id === 'g1';
select('review', { cardId: 'g1' });
out.cardStamp = imgURL(p.right).includes(`&m=${Math.max(Catalog.byPath.get(p.right)?.m || 0, deskCard('g1').at)}`);
const reply = $('card-reply'); reply.focus(); reply.value = 'strap still visible'; catalogChanged();
out.replyKept = document.activeElement === reply && reply.isConnected && reply.value === 'strap still visible';
const btn = $('v-head').querySelector('[data-v=needs]'); saves.length = 0;
btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); reply.blur();
out.buttonStayed = btn.isConnected; btn.click(); document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); await wait(100);
const draftKept = saves.length === 1 && saves[0] === '' && deskCard('g1').answer.draft === true && deskCard('g1').answer.note === 'strap still visible';
$('v-head').querySelector('[data-act=send]').click(); await wait(100);
out.oneNeeds = draftKept && saves.join(',') === ',needs' && deskCard('g1').answer.note === 'strap still visible' && !deskCard('g1').answer.draft;
// 3. a job deleted while its to-do is open: the desk keeps working
select(`job:${l.id}`); $('add-input').value = 'call the stylist'; addPicked('todo');
out.todoOpen = !!App.item.taskId;
App.data.lists = jobs().filter((x) => x !== l); if (App.item?.taskId && !findTask(App.item.taskId)) App.item = null; save(); select('all');
let threw = false; try { await deskChanged(); renderHead(); } catch { threw = true; } out.deskSurvives = !threw;
jobs().push(l); save(); select(`job:${l.id}`);
// 4. a flag written while a scan is running survives the scan's (older) result
Catalog.written = new Map(); await setFlag(p.right, true);
buildCatalog(JSON.parse(await realApi('catalog', { cached: true, summary: true }))); await loadEveryProduct(); for (const [path, meta] of Catalog.written) putMeta(path, meta); Catalog.written = null; // the summary since 2026-12-06 (no catalog.json is written any more)
out.flagSurvivesScan = isFlagged(metaOf(p.right));
// 5. no duplicate product; 6. take a row out of the job
const n = l.tasks.length; $('add-input').value = t.sku; addPicked('todo'); out.noDuplicate = l.tasks.length === n;
renderColumn(); rowEl({ sku: t.sku }).querySelector('[data-act=remove]').click();
out.removed = l.tasks.length === n - 1 && !l.tasks.includes(t);
// 7. flushAll writes at once
l.note = 'written by flushAll'; save(); await flushAll();
out.flushed = JSON.parse((await realApi('loadState')).text).lists.some((x) => x.note === 'written by flushAll');
out.errs = errs;
return JSON.stringify(out);
