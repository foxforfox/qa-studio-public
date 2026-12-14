// Test: decisions, flags, notes, Flagged, All products paging, search. Pass: noteLanded [text,true,true], errs [].
// Decisions, flags and notes, with the two calls that write to real files replaced by stand-ins.
select(`job:${urgentJob().id}`); // the tests work in a job; the app itself opens on what Claude sent
const errs = [], calls = []; addEventListener('error', (e) => errs.push(e.message));
const realApi = api;
window.api = async (fn, args = {}) => {
  if (fn !== 'mark' && fn !== 'comment') return realApi(fn, args);
  calls.push([fn, base(args.path), args.on ?? args.text]);
  const m = { ...metaOf(args.path) }, meta = { t: [...(m.t || [])], c: m.c };
  if (fn === 'mark') { meta.t = meta.t.filter((t) => t !== 'Yellow'); if (args.on) meta.t.push('Yellow'); return meta; }
  meta.c = args.text || undefined; return { meta, viaFinder: true };
};
const out = {}, l = currentJob(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const first = l.tasks.find((t) => t.sku && pairFor(t.sku).right);
openItem({ sku: first.sku }); const photo1 = Pair.right, flagged0 = flaggedProducts().length;
decide('needs'); await wait(50);
out.needs = [first.status, document.activeElement?.id, isFlagged(metaOf(photo1)), $('note-bar').querySelector('[data-act=flag]').textContent];
const ta = $('note-text'); ta.value = 'sleeve seam looks off'; ta.dispatchEvent(new Event('input', { bubbles: true }));
stepItem(1); await wait(50);                       // moves on mid-sentence: the note must land on photo1
out.noteLanded = [metaOf(photo1).c, calls.at(-1)[1] === base(photo1), App.item.sku !== first.sku];
out.row = rowEl({ sku: first.sku }).querySelector('.sub').textContent.trim().replace(/\s+/g, ' ');
out.flaggedCount = [flagged0, flaggedProducts().length, $('count-flagged').textContent];
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true })); await wait(50);
out.keyF = [calls.at(-1)[0], calls.at(-1)[2], isFlagged(metaOf(Pair.right))];
const cur = App.item.sku; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true })); await wait(50);
out.good = [taskFor(cur).task.status, App.item.sku !== cur, taskFor(App.item.sku).task.status];
openItem({ sku: first.sku }); out.notesTab = !!$('drawer-tabs').querySelector('[data-tab=notes]');
$('drawer-tabs').querySelector('[data-tab=notes]').click(); out.notesList = $('drawer-body').querySelectorAll('.notes li').length;
select('flagged'); out.flaggedView = [Column.rows.length, App.item?.sku];
select('all'); out.all = [Column.rows.length, Column.drawn]; $('items').scrollTop = 1e6; $('items').dispatchEvent(new Event('scroll')); out.allAfterScroll = Column.drawn;
$('search').value = '2023346'; renderColumn(); out.search = Column.rows.map((r) => r.sku);
out.calls = calls; out.errs = errs;
return JSON.stringify(out);
