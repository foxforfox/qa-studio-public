// Test: every list is an alias of the product, never a copy of it. A product opened from To
// review, Mentioned in chat or a search shows the same thing: what waits for her answer from Claude on the right and
// leftmost in the dock, the card's buttons in the header. Once answered, the product shows its own photos again.
// Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { for (let i = 0; i < 50 && !f(); i++) await wait(200); await wait(200); return f(); };
const put = (id, card) => api('deskSave', { id, json: JSON.stringify({ id, at: nowSec(), from: 'test', front: false, kind: 'show', ...card }) });
// a product with a photo of ours that is not the one it opens on by itself
const e = Catalog.newest.find((p) => Date.now() / 1000 - p.last > 3 * 3600 && pairFor(p.sku).right && p.files.some((f) => (f.kind === 'work' || f.kind === 'final') && f.p !== pairFor(p.sku).right));
const sku = e.sku, plain = pairFor(sku), sent = e.files.find((f) => (f.kind === 'work' || f.kind === 'final') && f.p !== plain.right).p;
await put('a1', { title: `${sku} the strap, fixed`, sku, right: sent });
await put('said-test-alias', { kind: 'said', session: 'alias', skus: [{ sku, at: nowSec(), text: `${sku} strap fixed` }] });
await until(() => deskCard('a1') && Desk.said.some((s) => s.sku === sku));
const same = () => ({ item: `${App.item?.sku}|${App.item?.cardId}`, right: Pair.right, head: $('v-head').querySelector('h2')?.textContent, first: $('drawer-body').querySelector('details.view-block')?.dataset.view, firstPhoto: $('drawer-body').querySelector('.photo')?.dataset.path });
// 1. from To review
select('review'); await until(() => rowEl({ cardId: 'a1' }));
rowEl({ cardId: 'a1' }).click(); await wait(800);
const fromReview = same();
out.reviewOpensProduct = fromReview.item === `${sku}|a1` && fromReview.right === sent && fromReview.first === 'claude' && fromReview.firstPhoto === sent;
// 2. from Mentioned in chat: the same product, the same photos, the same card
select('said'); await until(() => rowEl({ sku }));
rowEl({ sku }).click(); await wait(800);
const fromSaid = same();
out.saidIsAlias = JSON.stringify(fromSaid) === JSON.stringify(fromReview) && rowEl({ sku }).getAttribute('aria-current') === 'true';
// 3. from a search of every product
select('all'); $('search').value = sku; $('search').dispatchEvent(new Event('input', { bubbles: true })); await until(() => rowEl({ sku }));
rowEl({ sku }).click(); await wait(800);
out.searchIsAlias = JSON.stringify(same()) === JSON.stringify(fromReview);
// 4. the card's own buttons work from there: the answer goes to the card
out.cardHead = !!$('v-head').querySelector('[data-act=send]');
$('card-reply').value = 'strap ok'; sendCard(); await wait(500);
out.answered = deskCard('a1').answer?.note === 'strap ok';
// 5. answered, nothing waits: the product opens on its own photos, from any list
select('said'); await until(() => rowEl({ sku }));
rowEl({ sku }).click(); await wait(800);
out.plainAfter = App.item?.sku === sku && !App.item.cardId && Pair.right === plain.right && $('drawer-body').querySelector('details.view-block')?.dataset.view !== 'claude';
await api('deskSave', { id: 'a1', json: JSON.stringify({ ...deskCard('a1'), status: 'dismissed' }) });
out.errs = errs;
return JSON.stringify(out);
