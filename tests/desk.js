// Test: the desk (cards from Claude). Three cards are written the way qa_show.py writes them; the app must
// notice by itself, pop one up, show it, send answers back into the card files, and mark the product Claude is on.
// Pass: noticed 3, pop[0] true, look[2..5] true, draft true, final = needs + the typed words, goodIsMark true, good 'good', errs [].
// Since 2026-11-23 G / N mark the photo on the right and the paper plane (or Return in the reply box) sends.
select(`job:${urgentJob().id}`); // the tests work in a job; the app itself opens on what Claude sent
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t = currentJob().tasks.find((x) => x.sku && pairFor(x.sku).left && pairFor(x.sku).right), p = pairFor(t.sku);
const put = (id, extra) => api('deskSave', { id, json: JSON.stringify({ id, at: nowSec(), from: 'test', kind: 'show', title: `Card ${id}`, text: 'Check the left shoulder.', front: false, ...extra }) });
const onDisk = async (id) => JSON.parse(await api('desk')).find((c) => c.id === id);
await put('t1', { at: nowSec() - 20, from: 'another session', sku: t.sku, left: p.left, right: p.right });
await put('t2', { at: nowSec() - 10, title: 'Review sheet', right: p.right, photos: [p.left, p.right] });
await put('w1', { kind: 'working', sku: t.sku, text: 're-rolling the back view', title: '', link: 'https://fal.ai/models/x' });
await wait(3500); // the app looks at the desk every 2 s
out.noticed = Desk.cards.length;
out.pop = [!$('desk-pop').hidden, $('desk-pop').textContent.replace(/\s+/g, ' ').trim().slice(0, 70)];
out.count = $('count-review').textContent;
out.busyRow = rowEl({ sku: t.sku }).textContent.includes('Claude is on it');
openItem({ sku: t.sku }); out.busyHead = $('v-head').textContent.includes('Claude is on it: re-rolling');
$('desk-pop').querySelector('[data-act=look]').click(); await wait(150);
const first = App.item.cardId, c1 = deskCard(first);
out.look = [selKey(), first, Pair.right === p.right, box.querySelectorAll('img[data-path]').length > 0, $('desk-banner').textContent.includes('Check the left shoulder'), c1.seen > 0, Column.rows.length];
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true })); await wait(150);
out.draft = (await onDisk(first)).answer?.draft === true && document.activeElement.id === 'card-reply';
const box2 = $('card-reply'); box2.value = 'strap still visible'; box2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(200);
const a1 = (await onDisk(first)).answer; out.final = [a1.verdict, a1.note, !a1.draft];
const second = App.item.cardId; out.movedOn = second !== first;
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true })); await wait(200);
const marked = await onDisk(second); out.goodIsMark = marked.answer?.draft === true && marked.answer.marks?.[Pair.right] === 'good' && waitingCards().some((c) => c.id === second);
$('v-head').querySelector('[data-act=send]').click(); await wait(200);
out.good = (await onDisk(second)).answer?.verdict; out.countAfter = $('count-review').textContent; out.popAfter = !$('desk-pop').hidden;
openItem({ cardId: 'w1' }); out.working = [$('v-head').textContent.includes('Claude is working on this'), $('v-head').querySelector('[data-act=link]')?.textContent, !$('v-head').querySelector('[data-v]')];
$('v-head').querySelector('[data-act=dismiss]').click(); await wait(200);
out.dismissed = [(await onDisk('w1')).status, Column.rows.length];
select('recent'); out.recent = [Column.rows.length, $('col-head').textContent.includes('Latest work')];
select('review'); out.errs = errs;
return JSON.stringify(out);
