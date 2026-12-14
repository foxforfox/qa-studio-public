// Test: the lists are filters of All products. Under To review a row is a
// product (the same row as under All products) with a card from Claude that waits; its cards are a line of pills on the
// open card; answered, the product moves to Answered; answering moves on to the next card that waits. Also the dock: its
// rows go by date and time, newest batch at the left, each photo with its time. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = nowSec();
const put = (id, card) => api('deskSave', { id, json: JSON.stringify({ id, from: 'test', front: false, kind: 'show', seen: t0, ...card }) });
await put('t3', { at: t0 - 20, sku: 'S9000002', session: 'sess-a', title: 'Clasp Set - Red: roll 3' });
await put('t1', { at: t0 - 10, sku: 'S9000002', session: 'sess-a', title: 'Clasp Set - Red: anchor right clasp' });
await put('t2', { at: t0 - 5, sku: 'S9000001', session: 'sess-a', title: 'Clasp Set - White: 01 Front roll 4' });
await put('t5', { at: t0 - 30, sku: 'S9000001', title: 'S9000001 white clasps' });
await put('t4', { at: t0 - 15, sku: 'S9000006', session: 'sess-b', title: 'S9000006 front hands' });
await wait(3600);
select('review'); await wait(300);
const ours = ['S9000001', 'S9000002', 'S9000006'], rows = () => listRows('review').filter((r) => ours.includes(r.sku));
// 1. one row per product, newest card first, product rows (the same as All products), none for a card
let r = rows();
out.productRows = r.map((x) => x.sku).join() === 'S9000001,S9000002,S9000006' && !$('items').querySelector('.card-item')
  && r[0].cards.map((c) => c.id).join() === 't2,t5' && r[1].cards.map((c) => c.id).join() === 't1,t3';
out.countIsProducts = $('count-review').textContent === '3';
const li = rowEl({ sku: 'S9000001' });
out.rowSays = /^S9000001 · 2 from Claude · /.test(li.querySelector('.sub').textContent) && li.querySelector('.title').textContent === (productName('S9000001') || 'S9000001');
// 2. open it: the product, its newest card; the cards a line of pills, one click each
li.click(); await wait(500);
const sends = () => [...$('desk-banner').querySelectorAll('.card-thread [data-thread]')];
out.opensProduct = App.item?.sku === 'S9000001' && App.item.cardId === 't2' && li.getAttribute('aria-current') === 'true';
out.pills = sends().map((b) => b.dataset.thread).join() === 't2,t5' && sends()[0].getAttribute('aria-current') === 'true';
sends()[1].click(); await wait(400);
out.switches = App.item?.cardId === 't5' && rowEl(App.item) === li && li.getAttribute('aria-current') === 'true';
// 3. the same row is the product under All products (a filter, not a copy)
select('all'); $('search').value = 'S9000001'; $('search').dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
rowEl({ sku: 'S9000001' }).click(); await wait(400);
out.sameInAll = App.item?.sku === 'S9000001' && App.item.cardId === 't2';
// 4. answer Red's newest card: the same session's older Red card is replaced, Red moves to Answered, the next product opens
select('review'); await wait(300);
rowEl({ sku: 'S9000002' }).click(); await wait(400);
$('card-reply').value = 'right clasp ok'; sendCard(); await wait(600);
out.toAnswered = deskCard('t3').status === 'replaced' && !rows().some((x) => x.sku === 'S9000002') && answeredRows().some((x) => x.sku === 'S9000002')
  && App.item?.sku !== 'S9000002' && !!App.item?.cardId;
// 5. dismiss White's newest: its other card opens
select('review'); await wait(300); rowEl({ sku: 'S9000001' }).click(); await wait(400);
dismissCard(); await wait(400);
out.dismissNext = App.item?.cardId === 't5';
const e = Catalog.newest.find((x) => currentViews(x).length > 1);

openItem({ sku: e.sku }); await wait(600);
Dock.tab = 'views'; renderDrawer();
// the latest of each view, in batches (photos made within 30 min of each other), newest batch first; each row: the date,
// then its time range in grey; each photo its own time, no green
const rowsL = [...$('drawer-body').querySelectorAll('details[data-view=latest]')], lat = currentViews(e), mOf = (t) => Catalog.byPath.get(t.dataset.path).m;
const tilesOf = (row) => [...row.querySelectorAll('.photo')], oneDay = (ms) => new Set(ms.map((m) => new Date(m * 1000).toDateString())).size === 1;
out.rowByDate = rowsL.length > 0 && rowsL.every((row) => { const ms = tilesOf(row).map(mOf);
  return row.querySelector('summary b').textContent === daysWord(ms) && /Latest of each view/.test(row.querySelector('summary').title)
    && (!oneDay(ms) || row.querySelector('summary .quiet').textContent === timesWord(ms)); })
  && rowsL.flatMap(tilesOf).map((t) => t.dataset.path).sort().join() === lat.map((f) => f.p).sort().join();
out.batches = rowsL.every((row, i) => { const ms = tilesOf(row).map(mOf), next = rowsL[i + 1] && tilesOf(rowsL[i + 1]).map(mOf);
  return Math.max(...ms) - Math.min(...ms) <= BATCH_GAP * ms.length && (!next || Math.min(...ms) - Math.max(...next) > BATCH_GAP); })
  && batchesOf([0, 60, 43200, 43320].map((s) => ({ main: { m: t0 - s } }))).map((b) => b.length).join() === '2,2';
out.photoByTime = rowsL.every((row) => { const ms = tilesOf(row).map(mOf);
  return tilesOf(row).every((t) => t.querySelector('.time-mark')?.textContent === (oneDay(ms) ? timeWord(mOf(t)) : madeAt(mOf(t)))); })
  && !$('drawer-body').textContent.match(/\bNow\b/) && getComputedStyle($('drawer-body').querySelector('.time-mark.now-mark')).backgroundColor === getComputedStyle($('drawer-body').querySelector('.time-mark')).backgroundColor;
out.days = daysWord([new Date(2026, 10, 21, 9).getTime() / 1000, new Date(2026, 10, 24, 18).getTime() / 1000]).replace(/\s/g, ' ') === `${dayWord(new Date(2026, 10, 21, 9).getTime() / 1000)} – 24`
  && daysWord([]) === '' && /\d/.test(timeWord(t0));
for (const id of ['t1', 't2', 't3', 't4', 't5']) await api('deskSave', { id, json: JSON.stringify({ ...deskCard(id), status: 'dismissed' }) }).catch(() => {});
out.errs = errs;
return JSON.stringify(out);
