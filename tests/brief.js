// Test: the brief (2026-11-18). Pulling a product out of the products column hands over one text file: where the
// product stands, every current view with the reference photo of the same side, the older versions of each view,
// the reference photos, her notes, and the records beside the photos; what she marked comes first ("Start here"); the Mac side writes it as a file per product
// outside iCloud and Dropbox; a drag on a grip (six dots on a row, "Drag to AI" in the header) asks for it, a drag on
// the row itself does not; a card with no SKU hands over the card. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ours = (f) => f.kind === 'final' || f.kind === 'work';
let e;
for (const p of Catalog.newest) {
  if (refPhotos(p).length < 3 || Date.now() / 1000 - p.last < 3 * 3600) continue;
  if (p.files.some((f) => ours(f) && olderVersions(p, f.p).length > 1 && refForAngle(p, f.p)) && p.files.some((f) => f.c)) { e = p; break; }
}
out.found = !!e;

// 1. what the brief says
const b = await buildBrief(e.sku), now = currentViews(e), noted = e.files.find((f) => f.c);
out.name = b.name === `${e.sku}${productName(e.sku) ? ` ${productName(e.sku)}` : ''} - QA brief`;
out.headings = ['## Where it stands', '## Now: the photos to look at', '## Before: older versions of each view', "## Reference photos", '## Folders'].every((h) => b.text.includes(h));
out.currentPaths = now.length > 0 && now.every((f) => b.text.includes(`- ${f.p}\n`));
out.olderPaths = now.flatMap((f) => olderVersions(e, f.p).slice(0, 12)).every((f) => b.text.includes(f.p));
out.refPaths = refPhotos(e).every((f) => b.text.includes(f.p));
out.sameSide = now.some((f) => refForAngle(e, f.p) && b.text.includes(`Reference photo of the same side: ${refForAngle(e, f.p)}`));
out.notes = b.text.includes(`The reviewer's note: ${noted.c.replace(/\s*\n\s*/g, ' / ')}`) && b.text.includes(noted.p);
out.link = b.text.includes(`qastudio://${e.sku}`);
// her notes, drawings and flags come first, under "Start here", before anything else about the product
const head = b.text.slice(0, b.text.indexOf('## Where it stands')), marked = e.files.filter(isMarked);
out.startHere = head.includes('## Start here: what the reviewer wants looked at or changed') && marked.every((f) => head.includes(`- The photo: ${f.p}`))
  && head.includes(`- Her note: ${noted.c.replace(/\s*\n\s*/g, ' / ')}`) && b.text.includes('all under "Start here"');
const plain = e.files.find((f) => ours(f) && !isMarked(f)), had = Ink.byPath.get(plain.p);
Ink.byPath.set(plain.p, { strokes: [{ c: '#f00', pts: [[0.1, 0.1], [0.2, 0.2]] }], marked: '/x/marked copy.jpg' });
const b2 = await buildBrief(e.sku), head2 = b2.text.slice(0, b2.text.indexOf('## Where it stands'));
out.drawingFirst = head2.includes(`- Her drawing, open it: /x/marked copy.jpg\n- The photo: ${plain.p}`);
had ? Ink.byPath.set(plain.p, had) : Ink.byPath.delete(plain.p);
const quiet = Catalog.newest.find((p) => p.files.length && !p.files.some(isMarked) && !p.dirs.some((d) => Catalog.dirMeta.get(d)?.c) && !taskFor(p.sku)?.job.note);
out.nothingMarked = !quiet || (await buildBrief(quiet.sku)).text.includes('## Start here: the reviewer marked nothing');
out.onlyRealPaths = [...b.text.matchAll(/^- (\/[^\n]+?)(?: · [^\n/]*)?$/gm)].every((m) => Catalog.byPath.has(m[1]) || e.files.some((f) => f.dir === m[1]) || /\/(what was sent|what was done|checklist)\.txt$|\/edit\.json$/.test(m[1]));
out.noBlankRuns = !/\n{3,}/.test(b.text);

// 2. the Mac side keeps it as one file per product, outside iCloud and Dropbox
const w1 = await api('brief', b), w2 = await api('brief', { name: 'a/b: c', text: 'x' });
out.oneLine = w1.line === `${BRIEF_SAY} ${w1.path}` && !w1.line.includes('\n') && w2.line === w2.path;
out.written = w1.path.endsWith(`/briefs/${b.name}.md`) && w1.dragging === false && !w1.path.includes('Mobile Documents') && !w1.path.includes('Dropbox');
out.safeName = w2.path.endsWith('/briefs/a b  c.md');

// 3. only a drag on the grip asks for the brief
const asked = [], realApi = api;
window.api = (fn, args) => (fn === 'pullOut' ? (asked.push(args.name), Promise.resolve({ path: '/x', dragging: true })) : realApi(fn, args));
const press = (el, x, y) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: y }));
const drag = (x, y) => dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y }));
const lift = () => dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
select('all'); $('search').value = e.sku; $('search').dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
let row = rowEl({ sku: e.sku }), r = row.getBoundingClientRect();
press(row, r.left + 40, r.top + 10); drag(r.left + 70, r.top + 30); await wait(600); lift(); await wait(300);
out.rowDragIsNotAPull = asked.length === 0; // a drag on the row itself moves it inside the app; only the grip pulls

const job = jobs().find((l) => !l.hidden && l.tasks.filter((t) => t.sku && product(t.sku)).length > 2);
select(`job:${job.id}`); await wait(300);
const order = () => job.tasks.map((t) => t.id).join(), first = job.tasks.find((t) => t.sku && product(t.sku));
// the grip: six dots on every product row and "Drag to AI" in the open product's header; a drag on either pulls at once
openItem({ sku: first.sku }); await wait(300);
row = rowEl({ sku: first.sku });
const rowGrip = row.querySelector('.row-pull'), headGrip = $('v-head').querySelector('.pull-grip');
out.gripsShown = !!rowGrip && getComputedStyle(rowGrip).visibility === 'visible' && !!headGrip && headGrip.textContent.includes('Drag to AI');
const g = rowGrip.getBoundingClientRect(), order2 = order(), n0 = asked.length;
press(rowGrip, g.left + 4, g.top + 4); drag(g.left + 4, g.top + 14); await wait(600); lift();
out.rowGripPullsInAJob = asked.length === n0 + 1 && asked.at(-1).startsWith(first.sku) && order() === order2;
const h = headGrip.getBoundingClientRect();
press(headGrip, h.left + 6, h.top + 6); drag(h.left + 30, h.top + 40); await wait(600); lift();
out.headGripPulls = asked.length === n0 + 2 && asked.at(-1).startsWith(first.sku);
// a card with no SKU hands over the card itself: what Claude wrote, its photos, the matching source photos
const root = `${Catalog.roots.icl}/Promo Creative`;
let promo = null;
try { promo = JSON.parse(await realApi('folder', { dir: root })); } catch { /* not on this Mac */ }
const src = promo?.files.find((f) => /\/refs\/[^/]+lace-up-shorts/.test(f.p)), mine = promo?.files.find((f) => !/\/refs\//.test(f.p) && /lace-up-shorts/.test(f.p));
if (src && mine) {
  await realApi('deskSave', { id: 'p1', json: JSON.stringify({ id: 'p1', at: nowSec(), from: 'test', front: false, kind: 'show', title: 'promo shot, no S number', text: 'Photo 2 is the zoom.', points: ['Left hip lacing: now one X per pair of grommets'], left: src.p, right: mine.p }) });
  await wait(3600);
  select('review', { cardId: 'p1' });
  for (let i = 0; i < 50 && !cardProject(openCard()); i++) await wait(200);
  const cb = await buildCardBrief(deskCard('p1')), sources = product(cardProject(openCard())).files;
  out.cardBrief = cb.name === 'promo shot, no S number - QA brief' && cb.text.includes('Left hip lacing: now one X per pair of grommets') && cb.text.includes(`- ${src.p}`) && cb.text.includes(`- ${mine.p}`)
    && sources.length > 1 && sources.every((f) => cb.text.includes(f.p)) && cb.text.includes("The reviewer's answer: none yet");
  const cardGrip = $('v-head').querySelector('.pull-grip'), c0 = cardGrip.getBoundingClientRect(), n1 = asked.length;
  press(cardGrip, c0.left + 6, c0.top + 6); drag(c0.left + 30, c0.top + 40); await wait(900); lift();
  out.cardGripPulls = asked.length === n1 + 1 && asked.at(-1) === cb.name && !!rowEl({ cardId: 'p1' })?.querySelector('.row-pull');
}
window.api = realApi;
out.errs = errs;
return JSON.stringify(out);
