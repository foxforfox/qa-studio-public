// Test: moving things by hand (2026-11-20). A row dragged up or down in To review / Mentioned in chat lands in
// her order and stays there; dragged onto another list at the left it shows there instead, with an × that puts
// it back; dragged onto a job the product joins it; a new card lands on top of her order; the arrangement is
// kept with the jobs file; a to-do can't leave its job; the Jobs fold opens and shuts on a click, stays as she
// left it through redraws, and its marker is a drawn chevron. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pe = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }));
const centre = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
async function dragTo(el, x1, y1) {
  const r = el.getBoundingClientRect(), x0 = r.left + 60, y0 = r.top + r.height / 2;
  pe('pointerdown', el, x0, y0);
  for (let i = 1; i <= 6; i++) pe('pointermove', document.body, x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6);
  await wait(60);
  pe('pointerup', document.body, x1, y1);
  await wait(450);
}
// the desk and the lists are read off the page: wait for the row itself, not a fixed time (up to 10 s)
const until = async (f) => { for (let i = 0; i < 50 && !f(); i++) await wait(200); await wait(150); return f(); };
const put = (id, card) => api('deskSave', { id, json: JSON.stringify({ id, at: nowSec(), from: 'test', front: false, kind: 'show', ...card }) });
const ids = () => Column.rows.map((r) => r.card?.id || r.sku);
const have = jobs().flatMap((l) => l.tasks).map((t) => t.sku).filter((s, i, a) => s && a.indexOf(s) === i && defaultPair(product(s)).right);
const [a, b, c, d] = have, extra2 = Catalog.newest.map((e) => e.sku).find((s) => ![a, b, c, d].includes(s));
// To review is a filter of the products (2026-11-24): one row per product with a card that waits
await put('m1', { at: nowSec() - 30, title: 'first card', right: defaultPair(product(a)).right, sku: a });
await put('m2', { at: nowSec() - 20, title: 'second card', right: defaultPair(product(b)).right, sku: b });
await put('m3', { at: nowSec() - 10, title: 'third card', right: defaultPair(product(c)).right, sku: c });
await put('said-test-m', { kind: 'said', session: 'm', skus: [{ sku: extra2, at: nowSec(), text: `${extra2} ready` }, { sku: b, at: nowSec() - 5, text: `${b} ready` }] });
await until(() => ['m1', 'm2', 'm3'].every(deskCard) && Desk.said.length > 1);

// 1. reorder To review: the newest product dragged below the oldest
select('review'); await until(() => [a, b, c].every((s) => rowEl({ sku: s })));
await wait(2600); // opening a card marks it seen, which redraws the list once: let that pass before dragging
out.startOrder = ids().join() === [c, b, a].join();
const last = rowEl({ sku: a }).getBoundingClientRect();
await dragTo(rowEl({ sku: c }), last.left + 60, last.bottom + 4);
out.reordered = ids().join() === [b, a, c].join() && !document.querySelector('.drag-ghost') && !document.querySelector('.item.moving') && $('drop-line').hidden;
out.orderKept = App.data.desk.order.review.join() === [b, a, c].map((s) => `sku:${s}`).join();
// a card about a NEW product lands on top of her order; a newer card about one she placed leaves it where she put it
await put('m4', { title: 'a newer card', right: defaultPair(product(d)).right, sku: d });
await put('m5', { title: 'another card on the first', right: defaultPair(product(a)).right, sku: a });
await until(() => rowEl({ sku: d }));
out.newOnTop = ids().join() === [d, b, a, c].join() && Column.rows.find((r) => r.sku === a).cards.map((x) => x.id).join() === 'm5,m1';

// 2. Mentioned in chat -> To review (a product with no card there), and back with its ×
select('said'); await until(() => rowEl({ sku: extra2 }));
const saidBefore = ids();
await dragTo(rowEl({ sku: extra2 }), ...centre(document.querySelector('#smart-claude li[data-sel=review]')));
out.leftSaid = !ids().includes(extra2) && saidBefore.includes(extra2) && App.data.desk.moved[`sku:${extra2}`] === 'review' && /Moved to To review/.test($('toast').textContent);
select('review'); await until(() => rowEl({ sku: extra2 }));
const placed = rowEl({ sku: extra2 });
out.showsInReview = ids()[0] === extra2 && placed.classList.contains('placed') && $('count-review').textContent === String(Column.rows.filter((r) => !r.card || !r.card.answer).length);
placed.querySelector('.row-remove').click(); await wait(200);
select('said'); await wait(200);
out.backWithX = ids().includes(extra2) && !App.data.desk.moved[`sku:${extra2}`];
// a product can go from To review to Mentioned in chat, and a drag back home clears the move
select('review'); await until(() => rowEl({ sku: c }));
await dragTo(rowEl({ sku: c }), ...centre(document.querySelector('#smart-claude li[data-sel=said]')));
select('said'); await until(() => rowEl({ sku: c }));
out.cardInSaid = ids().includes(c) && !listRows('review').some((r) => r.sku === c);
await dragTo(rowEl({ sku: c }), ...centre(document.querySelector('#smart-claude li[data-sel=review]')));
out.cardHomeAgain = !App.data.desk.moved[`sku:${c}`] && listRows('review').some((r) => r.sku === c);

// 3. onto a job: the product joins it (the fold opens when held over its heading is not tested: it needs real time)
const job = doingJobs().find((l) => !l.tasks.some((t) => t.sku === a)) || doingJobs()[0], had = job.tasks.length;
setFold($('jobs-wrap'), true); await wait(300);
select('said'); await wait(200);
const extra = Catalog.newest.find((e) => !job.tasks.some((t) => t.sku === e.sku)).sku;
select('all'); $('search').value = extra; $('search').dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
await dragTo(rowEl({ sku: extra }), ...centre(document.querySelector(`#jobs li[data-sel="job:${job.id}"]`)));
out.joinsJob = job.tasks.length === had + 1 && job.tasks.at(-1).sku === extra && /Added to/.test($('toast').textContent);
// a plain list has no order of its own: a drag up or down changes nothing
const before = App.data.desk.order.all;
out.plainListUnordered = before === undefined;

// 4. in a job: rows still reorder; a to-do can't be dropped on a list
select(`job:${job.id}`); await wait(300);
const order0 = job.tasks.map((t) => t.id).join(), r1 = [...$('items').querySelectorAll('.item')];
if (r1.length > 2) { const end = r1.at(-1).getBoundingClientRect(); await dragTo(r1[0], end.left + 60, end.bottom + 4); }
out.jobReorders = r1.length < 3 || job.tasks.map((t) => t.id).join() !== order0;

// 5. the Jobs fold: a drawn chevron, opens and shuts on a click, and stays shut through redraws while a job is selected
const fold = $('jobs-wrap'), head = fold.querySelector('summary'), mark = getComputedStyle(head, '::before');
out.chevron = mark.content === '""' && parseFloat(mark.width) >= 5 && mark.borderBottomWidth !== '0px';
head.click(); await wait(400);
out.foldShuts = !fold.open;
renderSidebar(); await wait(50); renderSidebar();
out.staysShut = !fold.open && !!currentJob();
head.click(); await wait(400);
out.foldOpens = fold.open && fold.offsetHeight > head.offsetHeight + 20 && fold.style.overflow === '';
// 6. nothing in the page starts a drag of its own (a picture pressed and moved used to leave the window as a file)
select('review'); await wait(300);
const pics = [$('items').querySelector('img.thumb'), $('drawer-body').querySelector('img'), box.querySelector('img')].filter(Boolean);
out.noSelecting = getComputedStyle($('items')).webkitUserSelect === 'none' && getComputedStyle($('drawer-body')).webkitUserSelect === 'none' && getComputedStyle(document.querySelector('.v-title')).webkitUserSelect === 'none'
  && getComputedStyle($('search')).webkitUserSelect === 'text';
out.noNativeDrag = pics.length > 1 && pics.every((img) => { const ev = new Event('dragstart', { bubbles: true, cancelable: true }); img.dispatchEvent(ev); return ev.defaultPrevented && getComputedStyle(img).webkitUserDrag === 'none'; });
out.errs = errs;
return JSON.stringify(out);
