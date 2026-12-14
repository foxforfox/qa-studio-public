'use strict';
// QA Studio page, part 18 of 20: the brief. Pull a product out of the products column and drop it on Claude, or on
// any AI that can read files on this Mac.
// What lands is one line of text ending in the path of one small text file (not the file itself: nothing is
// attached or uploaded). The file: what she marked first ("Start here"), where the product stands, the photos to look at now, the older versions of
// each view, the reference photos, her notes, flags and drawings, and the records kept beside the photos.
// It holds paths, not copies: nothing is moved, and nothing in Dropbox or iCloud is written. The file itself is
// written by the Mac side (mac/Files.swift, per Mac, outside both), which also starts the real drag.

const stampOf = (sec) => (sec ? new Date(sec * 1000).toLocaleString('sv').slice(0, 16) : 'date unknown'); // 2026-11-18 13:21
// The line that travels with a drag (and is copied on a click); the Mac side adds the path of the file after it.
const BRIEF_SAY = 'Read this QA brief from the reviewer, its "Start here" part first (her notes and drawings):';
const BRIEF_OLDER = 12; // older versions listed per view; the rest are counted

// The lines about one photo: its path, what it is, and whatever she left on it.
function briefPhoto(f, { side = '' } = {}) {
  const made = howMade(f.p)?.[0], drawn = strokesOf(f.p).length ? Ink.byPath.get(f.p).marked : '';
  return [
    `- ${f.p}`,
    `  - ${[KIND_ONE[f.kind], made, `changed ${stampOf(f.m)}`].filter(Boolean).join(' · ')}`,
    isFlagged(f) ? '  - Flagged by the reviewer (come back to it)' : '',
    f.c ? `  - The reviewer's note: ${f.c.replace(/\s*\n\s*/g, ' / ')}` : '',
    drawn ? `  - The reviewer drew on it. Her marked-up copy: ${drawn}` : '',
    side ? `  - Reference photo of the same side: ${side}` : '',
  ].filter(Boolean);
}

// What she marked, said first: a session handed this file with no other word has to see what she wants at once.
// `marks` = [{ f, title, side }], `dirNotes` = [{ p, c }], `extra` = lines of hers that sit on no photo.
const isMarked = (f) => !!(f.c || isFlagged(f) || strokesOf(f.p).length);
function briefMarks(marks, dirNotes = [], extra = []) {
  const n = marks.length + dirNotes.length;
  if (!n && !extra.length) return ['## Start here: the reviewer marked nothing', 'She left no note, flag or drawing on it. If she did not say what she wants, ask her.', ''];
  return [
    `## Start here: what the reviewer wants looked at or changed${n ? ` (${n})` : ''}`,
    'The reviewer handed you this file. Her notes and drawings in this part are her instructions: read every note and open every marked-up copy (her pen lines show where) before anything else. The rest of the file is background for doing it.',
    ...(extra.length ? ['', ...extra] : []),
    ...marks.flatMap(({ f, title, side }) => { const drawn = strokesOf(f.p).length ? Ink.byPath.get(f.p).marked : ''; return ['', `### ${title}`, ...[
      f.c ? `- Her note: ${f.c.replace(/\s*\n\s*/g, ' / ')}` : '',
      drawn ? `- Her drawing, open it: ${drawn}` : strokesOf(f.p).length ? '- She drew on it, but the marked-up copy was not saved: ask her' : '',
      isFlagged(f) ? '- Flagged by the reviewer (come back to it)' : '',
      `- The photo: ${f.p}`,
      side ? `- Reference photo of the same side: ${side}` : ''].filter(Boolean)]; }),
    ...dirNotes.flatMap((d) => ['', `### Folder ${base(d.p)}`, `- Her note: ${d.c.replace(/\s*\n\s*/g, ' / ')}`, `- The folder: ${d.p}`]),
    '',
  ];
}

async function buildBrief(sku) {
  await loadProducts([sku]); // a row pulled out of the list: its photos come from the Mac side first
  const e = product(sku);
  if (!e) return null;
  await loadStory(e); // the records beside its photos (what was sent to fal, what was done, check results)
  const name = productName(sku), link = taskFor(sku), t = link?.task, said = saidAbout(sku), busy = workingOn(sku);
  const now = currentViews(e), nowSet = new Set(now.map((f) => f.p)), refs = refPhotos(e), more = otherSources(e);
  const viewWord = (f) => { const k = viewOf(e, f.p).key; return (VIEW_WORD[k] || k || base(f.p)).replace(/^./, (c) => c.toUpperCase()); };
  const older = now.map((f) => [f, olderVersions(e, f.p)]).filter(([, list]) => list.length);
  const retired = retiredViews(e);
  // what the body prints, each with her note: an older version past the first BRIEF_OLDER is not printed there, so a
  // marked one goes under "Other photos she marked" (2026-11-24: a noted 13th older version lost its body line)
  const listed = new Set([...nowSet, ...retired.map((f) => f.p), ...older.flatMap(([, list]) => list.slice(0, BRIEF_OLDER).map((f) => f.p)), ...refs.map((f) => f.p), ...more.map((f) => f.p)]);
  const marked = e.files.filter((f) => !listed.has(f.p) && (f.c || isFlagged(f) || strokesOf(f.p).length));
  const dirNotes = e.dirs.map((p) => ({ p, ...Catalog.dirMeta.get(p) })).filter((d) => d.c);
  const marks = [...now, ...e.files.filter((f) => !nowSet.has(f.p))].filter(isMarked)
    .map((f) => ({ f, title: `${viewWord(f)} · ${nowSet.has(f.p) ? 'the current photo' : KIND_ONE[f.kind].toLowerCase()}`, side: f.kind === 'ref' ? '' : refForAngle(e, f.p) }));
  const out = [
    `# ${sku}${name ? ` ${name}` : ''}`,
    '',
    `A brief from QA Studio, written ${stampOf(Date.now() / 1000)}. Every path below is a file on this Mac: open the ones you need. Nothing was copied or moved.`,
    `To put this product in front of the reviewer in QA Studio: qastudio://${sku}`,
    '',
    ...briefMarks(marks, dirNotes, link?.job.note ? [`- Her note on the whole job "${link.job.name}": ${link.job.note.replace(/\s*\n\s*/g, ' / ')}`] : []),
    '## Where it stands',
    `- The reviewer's verdict: ${t ? STATUS[t.status].label : 'none yet (it is in none of her jobs)'}${link ? ` · job "${link.job.name}"${link.job.due ? `, due ${link.job.due}` : ''}` : ''}`,
    `- Photos found: ${now.length} current view${now.length === 1 ? '' : 's'}, ${refs.length} reference photo${refs.length === 1 ? '' : 's'}${more.length ? `, ${more.length} other source photos` : ''}, ${e.counts.final + e.counts.work + e.counts.older - now.length} earlier or other of ours`,
    marks.length + dirNotes.length ? `- She wrote on, drew on or flagged ${marks.length + dirNotes.length} photo(s) or folder(s): all under "Start here"` : '- No flags, notes or drawings on it',
    said?.text ? `- A Claude session said (${stampOf(said.at)}): ${said.text.replace(/\s*\n\s*/g, ' ')}` : '',
    busy ? `- A Claude session says it is working on it${busy.text ? `: ${busy.text}` : ''}` : '',
    '',
    `## Now: the photos to look at (${now.length})`,
    now.length ? 'The current set: the newest finished set (a delivered Output folder or a "final" folder), plus any view remade after it. These are what is being checked.' : 'No photo of ours with a view name was found.',
    ...now.flatMap((f) => ['', `### ${viewWord(f)}`, ...briefPhoto(f, { side: refForAngle(e, f.p) })]),
    '',
    '## Before: older versions of each view',
    older.length ? 'Newest first. Compare with these to see what a later version changed.' : 'None found.',
    ...older.flatMap(([f, list]) => ['', `### ${viewWord(f)} (${list.length})`, ...list.slice(0, BRIEF_OLDER).flatMap((o) => briefPhoto(o)),
      list.length > BRIEF_OLDER ? `- and ${list.length - BRIEF_OLDER} older still, in the same folders` : '']),
    ...(retired.length ? ['', `## Views that are not in the current set (${retired.length})`, 'Not being checked: the current set leaves these views out (retired, or not remade). The newest photo of each, for reference only.',
      ...retired.flatMap((f) => ['', `### ${viewWord(f)} (${viewsOf(e).versions.get(viewOf(e, f.p).key).length} in all)`, ...briefPhoto(f)])] : []),
    '',
    `## Reference photos (${refs.length})`,
    refs.length ? 'The real product. Ours must match these.' : 'None found.',
    ...refs.flatMap((f) => { const a = viewOf(e, f.p).angle; return [`- ${f.p}${a ? ` · ${angleWord(a)}` : ''}`, f.c ? `  - The reviewer's note: ${f.c.replace(/\s*\n\s*/g, ' / ')}` : '']; }),
    ...(more.length ? ['', `## Other source photos (${more.length})`, 'What ours was made from, not the product itself: the model\'s likeness, styling references, prepared crops.', ...more.map((f) => `- ${f.p}`)] : []),
    ...(marked.length || dirNotes.length ? ['', '## Other photos and folders she marked', ...marked.flatMap((f) => briefPhoto(f)),
      ...dirNotes.map((d) => `- Folder ${d.p}\n  - The reviewer's note: ${d.c.replace(/\s*\n\s*/g, ' / ')}`)] : []),
    ...(Story.notes.length ? ['', '## Records beside the photos', 'Plain text files written when the photos were made. Read them for what was asked and what was done.',
      ...[...Story.notes].sort((a, b) => b.m - a.m).map((n) => `- ${NOTE_WORD[n.name]} · ${stampOf(n.m)} · ${n.dir}/${n.name}`)] : []),
    '',
    '## Folders',
    ...[...new Set(e.files.filter((f) => f.kind !== 'scrap').map((f) => f.dir))].slice(0, 30).map((d) => `- ${d}`),
    '',
  ];
  loadStory(); // back to the product on screen
  return { name: `${sku}${name ? ` ${name}` : ''} - QA brief`, say: BRIEF_SAY, text: out.join('\n').replace(/\n{3,}/g, '\n\n') };
}

// A card with no SKU has no product to describe: its brief is the card itself. What Claude wrote, the photos it
// brought (with her notes and drawings), her answer, and the source photos that match it.
async function buildCardBrief(c) {
  if (!c) return null;
  await loadProject(c);
  const e = product(cardProject(c)), mine = cardPhotos(c), a = c.answer;
  const line = (p, what) => { const f = Catalog.byPath.get(p), drawn = strokesOf(p).length ? Ink.byPath.get(p).marked : '';
    return f ? briefPhoto(f) : [`- ${p}`, what ? `  - ${what}` : '', drawn ? `  - The reviewer drew on it. Her marked-up copy: ${drawn}` : ''].filter(Boolean); };
  const sources = (e?.files || []).filter((f) => !mine.includes(f.p));
  const side = (p) => (p === c.left ? 'the left photo on the card' : p === c.right ? 'the right photo on the card' : 'a photo on the card');
  const marks = [...mine.map((p) => Catalog.byPath.get(p)).filter(Boolean).map((f) => ({ f, title: `${base(f.p)} · ${side(f.p)}` })),
    ...sources.map((f) => ({ f, title: `${base(f.p)} · a source photo` }))].filter(({ f }) => isMarked(f));
  const hers = a && !a.draft ? [`- Her answer to the card: ${ANSWER[a.verdict]?.[0] || a.verdict}${a.note ? `: ${a.note.replace(/\s*\n\s*/g, ' / ')}` : ''}`,
    ...(a.marked || []).map((p) => `- Her drawing from when she answered, open it: ${p}`)] : [];
  const out = [
    `# ${c.title || 'A card from Claude'}`,
    '',
    `A brief from QA Studio, written ${stampOf(Date.now() / 1000)}. Every path below is a file on this Mac: open the ones you need. Nothing was copied or moved.`,
    '',
    ...briefMarks(marks, [], hers),
    '## Where it stands',
    `- A card a Claude session sent to the reviewer${c.from ? ` (${c.from})` : ''}, ${stampOf(c.at)}. It names no SKU.`,
    `- The reviewer's answer: ${a && !a.draft ? `${ANSWER[a.verdict]?.[0] || a.verdict}${a.note ? `: ${a.note.replace(/\s*\n\s*/g, ' / ')}` : ''} (${stampOf(a.at)})` : 'none yet'}`,
    ...(a?.marked || []).map((p) => `- She drew on a photo before answering. Her marked-up copy: ${p}`),
    ...(c.points?.length || c.text ? ['', '## What Claude wrote on the card', ...(c.points || []).map((p) => `- ${p}`), c.text ? `- ${c.text.replace(/\s*\n\s*/g, ' ')}` : ''] : []),
    '',
    `## The photos on the card (${mine.length})`,
    ...(c.left ? ['', '### Left', ...line(c.left, 'The reference it was sent against')] : []),
    ...(c.right ? ['', '### Right', ...line(c.right, 'The photo being checked')] : []),
    ...(c.photos?.length ? ['', '### Others', ...c.photos.flatMap((p) => line(p, ''))] : []),
    ...(sources.length ? ['', `## Source photos that match (${sources.length})`, 'From the same folder, matched by the garment in their names.', ...sources.flatMap((f) => briefPhoto(f))] : []),
    ...(e ? ['', '## Folder', `- ${e.root}`] : []),
    '',
  ];
  return { name: `${(c.title || 'Card from Claude').slice(0, 80)} - QA brief`, say: BRIEF_SAY, text: out.filter((l) => l !== false).join('\n').replace(/\n{3,}/g, '\n\n') };
}

// ---------- pulling a product or a card out of the window ----------
// Press its grip (the six dots on a row, "Drag to AI" in the header) and drag: the Mac side then carries the
// file out of the window. Only the grip does this; a drag anywhere else on a row moves it inside the app
// (jobs.js). If the button was already up again, the brief is still written and its path is copied.
let pulledAt = 0;
// What a row, or the open item, hands over: a product (also for a card that names one), else the card itself.
const pullOfCard = (c) => (!c ? null : c.sku && product(c.sku) ? { sku: c.sku } : isWorking(c) ? null : { cardId: c.id });
const pullOfRow = (row) => (row?.dataset.sku ? { sku: row.dataset.sku } : pullOfCard(row?.dataset.card && deskCard(row.dataset.card)));
const pullOfOpen = () => (App.item?.sku ? { sku: App.item.sku } : pullOfCard(openCard()));
async function pullOut(item) {
  try {
    pulledAt = Date.now();
    const brief = item.sku ? await buildBrief(item.sku) : await buildCardBrief(deskCard(item.cardId));
    if (!brief) return toast(item.sku ? `No photos of ${item.sku} found yet, so there is nothing to hand over` : 'This card is gone, so there is nothing to hand over');
    const r = await api('pullOut', brief);
    if (!r.dragging) { await api('copy', { text: r.line || r.path }); toast('Copied: one line with the path of the brief. Paste it to Claude, or drag the grip onto Claude.', 6000); }
  } catch (e) { showError(e); }
}
// The Mac side calls this when the drag is over.
function pulledOut(dropped) { if (dropped) toast('Handed over: one line with the path of the brief. It starts with your notes and drawings.', 4000); }
// From a press, watch for the drag that makes it a pull (`isOut` says when), then hand over.
function watchPull(e, item, isOut) {
  const x0 = e.clientX, y0 = e.clientY;
  const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
  function move(ev) {
    if (!isOut(ev.clientX - x0, ev.clientY - y0, ev)) return;
    stop();
    pullOut(item);
  }
  addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
}
$('items').addEventListener('pointerdown', (e) => {
  const item = e.target.closest('.pull-grip') && pullOfRow(e.target.closest('.item'));
  if (item && e.button === 0) watchPull(e, item, (dx, dy) => Math.hypot(dx, dy) > 4);
});
$('v-head').addEventListener('pointerdown', (e) => {
  const item = e.target.closest('.pull-grip') && pullOfOpen();
  if (item && e.button === 0) watchPull(e, item, (dx, dy) => Math.hypot(dx, dy) > 4);
});
// A click on the grip (no drag): the brief is written and its path copied, to paste instead.
$('v-head').addEventListener('click', (e) => {
  const item = e.target.closest('.pull-grip') && pullOfOpen();
  if (item && Date.now() - pulledAt > 1500) pullOut(item);
});
