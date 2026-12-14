// Test: QA Studio alongside Claude (2026-11-16). A SKU link opens the product next to the reference photo; SKUs a
// session named are listed under Mentioned in chat; an open request on the desk is acted on (an old one is not);
// a card with no --sku gets its SKU from its title, the product's name, and the reference photo on the left; a sheet
// fills the stage alone; answering the newest send takes the same session's older one off the list; SKUs in a
// card's text are buttons; Clear seen; the jobs are folded away and can be ticked off and brought back; ⌘1 folds
// the lists; a product no folder names takes the name a session gave it. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const put = (id, card) => api('deskSave', { id, json: JSON.stringify({ id, at: nowSec(), from: 'test', front: false, ...card }) });
// three products that have both a reference photo and one of ours
const have = jobs().flatMap((l) => l.tasks).map((t) => t.sku).filter((s, i, a) => s && a.indexOf(s) === i && defaultPair(product(s)).left && defaultPair(product(s)).right);
// not ones in the list on screen at the start (a product with photos from today sits under Recent): a link to one of those stays in that list
const shown = (s) => +Column.rows.some((r) => r.sku === s); have.sort((x, y) => shown(x) - shown(y));
const [a, b, c] = have, pa = defaultPair(product(a));
// the left opens on the reference photo of the same side, when the names (or, since 2026-11-24, the pictures: poses) say
// which; worked out when it is checked, since the sides read from the pictures arrive after a moment
const leftFor = () => refForAngle(product(a), pa.right) || defaultPair(product(a)).left;
out.startsOnClaude = ['review', 'recent'].includes(selKey()) && !$('jobs-wrap').open;

// 1. a link in a chat
openFromLink({ skus: [a] });
out.linkOpens = selKey() === 'said' && App.item.sku === a && Pair.left === leftFor() && Pair.right === pa.right && Catalog.byPath.get(Pair.left).kind === 'ref';
out.linkListed = $('count-said').textContent === '1' && !!rowEl({ sku: a });

// 2. what a session said, 3. open requests, 4. cards without a SKU
await put('said-test-abc', { kind: 'said', session: 'abc', skus: [{ sku: b, at: nowSec(), text: `${b} ${productName(b)} strap fixed, waiting on your OK` }] });
const nameless = Catalog.newest.find((e) => !e.name).sku;
await put('names', { kind: 'names', names: { [nameless]: 'Name From A Session', [a]: 'Not Used: The Folder Names It' } });
await put('o-old', { kind: 'open', at: nowSec() - 3600, skus: [b] });
await put('o1', { kind: 'open', skus: [c] });
await put('c1', { kind: 'show', at: nowSec() - 30, title: `${a} back view fixed`, text: `Compare with ${b} too.`, photos: [pa.right] });
await put('c2', { kind: 'show', at: nowSec() - 20, from: 'another session', title: 'Check sheet', photos: [pa.right.replace(/[^/]+$/, `${a} review sheet.jpg`)] });
await put('c3', { kind: 'show', at: nowSec() - 10, title: `${a} back view, second try`, right: pa.right });
await wait(3600);
out.saidListed = saidRows().some((s) => s.sku === b) && !Desk.cards.some((x) => x.kind === 'said' || x.kind === 'open');
out.openRequest = App.item.sku === c && selKey() === 'said' && saidRows()[0].sku === c;
select('said');
const row = rowEl({ sku: b }).textContent;
out.saidRow = row.includes('strap fixed') && row.includes(productName(b) || b) && row.split(b).length === 2;
out.skuFromTitle = deskCard('c1').sku === a && deskCard('c3').sku === a;
out.givenName = productName(nameless) === 'Name From A Session' && searchProducts('name from a session')[0]?.sku === nameless && (!product(a).name || productName(a) !== 'Not Used: The Folder Names It' || product(a).given === true);
openFromLink({ skus: [b] });
out.saidOnProduct = $('v-head').querySelector('.said')?.textContent.includes('strap fixed') === true;
select('review', { cardId: 'c1' });
await wait(1500); // the sides read from the pictures, then the left follows
out.referenceOnLeft = Pair.left === leftFor() && Pair.right === pa.right;
out.cardGoesByName = $('v-head').querySelector('h2').textContent.startsWith(productName(a) || `${a} back view`) && !$('drawer').hidden && Dock.tab !== 'ref' && !$('drawer-tabs').querySelector('[data-tab=ref]');
const chip = $('desk-banner').querySelector('.sku-chip');
out.skuChip = chip?.dataset.sku === b;
chip.click(); // the chip opens the other product
out.chipOpens = App.item.sku === b && selKey() === 'said';
openItem({ cardId: 'c2' });
out.sheetAlone = Pair.left === '' && Pair.right.endsWith('review sheet.jpg');
// 5. answering the newest send replaces the older one from the same session
openItem({ cardId: 'c3' }); decide('good'); sendCard(); await wait(200);
const disk = JSON.parse(await api('desk'));
out.olderReplaced = disk.find((x) => x.id === 'c1').status === 'replaced' && disk.find((x) => x.id === 'c1').replaced_by === 'c3' && !disk.find((x) => x.id === 'c2').status;
// c2 and c3 are about the same product: one thread (2026-11-24), still under To review while c2 waits, so Answered is empty
out.answeredList = $('count-answered').textContent === '' && $('count-review').textContent === '1' && threadOf(deskCard('c3')).map((x) => x.id).join() === 'c3,c2';
// 6. clear seen
select('review', { cardId: 'c2' }); renderColumn();
const clear = $('clear-seen'); clear.click(); const armed = $('clear-seen'); armed.click(); await wait(150);
out.clearSeen = waitingCards().length === 0 && JSON.parse(await api('desk')).find((x) => x.id === 'c2').status === 'dismissed';
// 7. jobs: folded away, ticked off, brought back
const job = urgentJob(), n = doingJobs().length;
select(`job:${job.id}`);
out.jobOpensFold = $('jobs-wrap').open && currentJob() === job;
$('jobs').querySelector(`[data-sel="job:${job.id}"] [data-act=job-done]`).click();
out.jobDone = job.hidden === true && !!job.done && doingJobs().length === n - 1 && !currentJob() && $('jobs-hidden').textContent.includes(job.name);
$('jobs-hidden').querySelector(`[data-sel="job:${job.id}"] [data-act=job-back]`).click();
out.jobBack = !job.hidden && !job.done && doingJobs().length === n;
// 8. hide and show the lists without dragging
toggleColumn('jobs'); const shut = appEl.classList.contains('jobs-shut');
toggleColumn('jobs'); out.toggleLists = shut && !appEl.classList.contains('jobs-shut');
localStorage.removeItem(LAYOUT_KEY);
out.errs = errs;
return JSON.stringify(out);
