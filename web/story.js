'use strict';
// QA Studio page, part 11 of 20: about the photo on the right: how it was made and what was asked (the records beside the photos), opening upward from the note line. Split out of viewer.js in the 2026-11-24 refactor.

// ---------- about the photo: how it was made, and what was asked ----------
// The answers are already on disk beside the photos: "what was sent.txt" (a fal edit: its name, model
// and the prompt that says what is wrong), "what was done.txt" (a finishing step), "checklist.txt" (a check's
// result), `edit.json` (the edit request waiting in a Fal Edits folder), the notes she left on earlier
// versions, and the folder names themselves. Nothing is guessed: no record, no line.
const Story = { open: false, sku: '', sig: '', at: 0, notes: [] };
const dirOf = (p) => p.slice(0, p.lastIndexOf('/'));
// The records are read once per product (again when its photos change, or after a minute).
async function loadStory(e = product(shownSku())) {
  if (!e || !native || (Story.sku === e.sku && Story.sig === Catalog.sig && Date.now() - Story.at < 60_000)) return;
  Object.assign(Story, { sku: e.sku, sig: Catalog.sig, at: Date.now() });
  const dirs = new Set();
  for (const f of e.files) {
    if (f.kind === 'ref') continue;
    for (let d = f.dir; inProduct(e, d) && !dirs.has(d); d = dirOf(d)) dirs.add(d); // its folder, and those above it that are still this product's
  }
  let notes = [];
  try { notes = JSON.parse(await api('story', { dirs: [...dirs].slice(0, 600) })); } catch { /* an older app: no records, the folder names still speak */ }
  if (Story.sku !== e.sku) return;
  Story.notes = notes.filter((n) => n.text.trim());
  renderStory(); paintKind();
}
// The record of one kind that sits closest to a photo: in its folder, else the nearest folder above.
function noteNear(path, name) {
  return Story.notes.filter((n) => n.name === name && `${path}`.startsWith(`${n.dir}/`)).sort((a, b) => b.dir.length - a.dir.length)[0];
}
function sentParts(text) {
  const line = (k) => text.match(new RegExp(`^${k}: *(.+)$`, 'm'))?.[1].trim() || '';
  return { edit: line('Edit'), model: line('Model').split('/').slice(-2).join(' ').replace(/ edit$/, ''), prompt: text.split(/^Prompt:\s*$/m)[1]?.trim() || '' };
}
// In a few words, how the photo came to be: [word, sentence]. Read from the records and the folder names.
function howMade(path) {
  const f = Catalog.byPath.get(path);
  if (!f) return null;
  const root = Catalog.roots?.list.map((r) => r.path).find((r) => path.startsWith(r)) || '';
  const words = path.slice(root.length).toLowerCase(), sent = noteNear(path, 'what was sent.txt');
  if (sent && sent.dir.length >= dirOf(f.dir).length) { const s = sentParts(sent.text); return ['fal edit', `Edited with fal${s.edit ? `: ${s.edit}` : ''}${s.model ? ` · ${s.model}` : ''}. The rest of the photo is the earlier render.`]; }
  if (/reframe|\/framed\/|standard frame|refit/.test(words)) return ['Reframed', 'The same render, moved or cropped on the canvas. Nothing was generated again.'];
  if (/no gen ai|\(local\b/.test(words)) return ['Retouched', 'Edited on this Mac, without AI generation.'];
  if (/white bg|white background|snapwhite/.test(words)) return ['White background', 'The same render put on a pure white background. Nothing else was generated again.'];
  if (/(^|\/)renders?\b|\/output[-_][^/]*$/.test(words)) return ['New render', 'Generated from the reference photos.'];
  if (/ output\//.test(words) && root === Catalog.roots?.dbx) return ['Delivered', 'The copy in the Dropbox Output folder.'];
  return f.kind === 'final' ? ['Finished', 'In a finished folder; no record beside it says how it was made.'] : null;
}
// A delivered or finished copy says nothing about its making: the step that made the version before it does.
const COPIES = new Set(['Delivered', 'Finished']);
function madeBefore(path) {
  const e = product(ownerOf(path)), made = howMade(path);
  if (!e || (made && !COPIES.has(made[0]))) return null;
  for (const f of olderVersions(e, path)) { const m = howMade(f.p); if (m && !COPIES.has(m[0])) return m; }
  return null;
}
const NOTE_WORD = { 'what was sent.txt': 'Sent to fal', 'what was done.txt': 'What was done', 'checklist.txt': 'Check result', 'edit.json': 'Edit request' };
function noteBody(n, view) {
  if (n.name === 'edit.json') {
    let j = {};
    try { j = JSON.parse(n.text); } catch { /* shown as it is */ }
    return `<p>${esc([j.name, j._help].filter(Boolean).join(': ') || n.text.slice(0, 400))}</p>${j.instructions ? `<p class="pre">${esc(j.instructions)}</p>` : ''}`;
  }
  if (n.name === 'what was sent.txt') {
    const s = sentParts(n.text);
    return `<p class="quiet">${esc([s.edit, s.model].filter(Boolean).join(' · '))}</p><p class="pre">${esc(s.prompt || n.text)}</p>`;
  }
  // a finishing step lists every view: the line about this one is the one that matters
  return `<p class="pre">${n.text.trim().split('\n').map((l) => (view && l.toLowerCase().startsWith(view) ? `<b>${esc(l)}</b>` : esc(l))).join('\n')}</p>`;
}
function renderStory() {
  const el = $('story'), path = Pair.right, e = product(shownSku());
  el.hidden = !Story.open || !path;
  if (el.hidden) return;
  loadStory();
  const made = howMade(path), before = madeBefore(path), older = e ? olderVersions(e, path) : [];
  const view = base(path).toLowerCase().replace(/\.[a-z]+$/, '').replace(/^s\d{6,7}\s*/, '').replace(/^\d\d\s+/, '');
  // the records beside this photo; a delivered copy has none, so the newest earlier version that has some speaks for it
  const near = (p) => Object.keys(NOTE_WORD).map((name) => noteNear(p, name)).filter((n) => n && e && inProduct(e, n.dir));
  let mine = near(path), from = '';
  if (!mine.length) for (const f of older) { mine = near(f.p); if (mine.length) { from = f.p; break; } }
  const rest = Story.notes.filter((n) => !mine.includes(n)).sort((a, b) => b.m - a.m);
  const said = older.filter((f) => f.c);
  el.innerHTML = `<header><b>About this photo</b><span class="quiet">${esc(base(path))}</span><button class="quiet icon" data-act="close" title="Close (Esc)" aria-label="Close">${icon('x')}</button></header>
    <p>${made ? `<b>${esc(made[0])}.</b> ${esc(made[1])}` : 'Nothing beside this photo says how it was made.'}</p>
    ${before ? `<p>The step before it: <b>${esc(before[0])}.</b> ${esc(before[1])}</p>` : ''}
    <p class="quiet">${esc(folderWords(dirOf(path)))}</p>
    ${mine.length ? `${from ? `<p class="quiet">From the version before it (${esc(folderWords(dirOf(from)).split(' › ').at(-1))}):</p>` : ''}${mine.map((n) => `<h3>${NOTE_WORD[n.name]}</h3>${noteBody(n, view)}`).join('')}` : ''}
    ${said.length ? `<h3>Your notes on earlier versions</h3>${said.map((f) => `<p><button class="link" data-hold="${esc(f.p)}" title="See it on the left">${ago(f.m)}</button> ${esc(f.c)}</p>`).join('')}` : ''}
    ${older.length ? `<h3>Earlier versions of this view</h3><ul class="story-list">${older.slice(0, 12).map((f) => `<li><button class="link" data-hold="${esc(f.p)}" title="See it on the left">${ago(f.m)}</button> ${esc(howMade(f.p)?.[0] || KIND_ONE[f.kind])} <span class="quiet">${esc(folderWords(f.dir).split(' › ').at(-1))}</span></li>`).join('')}</ul>` : ''}
    ${rest.length ? `<h3>Other records for this product</h3>${rest.slice(0, 40).map((n) => `<details><summary>${NOTE_WORD[n.name]} <span class="quiet">${esc(folderWords(n.dir).split(' › ').at(-1))} · ${ago(n.m)}</span></summary>${noteBody(n)}</details>`).join('')}` : ''}
    ${!made && !mine.length && !older.length && !rest.length ? '<p class="quiet">No records were found for this product.</p>' : ''}`;
}
function setStory(on) {
  Story.open = on;
  renderStory();
  $('note-bar').querySelector('[data-act=story]')?.setAttribute('aria-expanded', String(on));
}
// The word after the photo's name in the note line ("Reframed", "fal edit", "New render").
function paintKind() {
  const chip = $('note-bar').querySelector('.nb-kind'), made = Dock.noteFor && (madeBefore(Dock.noteFor) || howMade(Dock.noteFor));
  if (chip) { chip.textContent = made?.[0] || ''; chip.hidden = !made; chip.title = `${made?.[1] || ''} Press the arrow for more.`; }
}
$('story').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b?.dataset.act === 'close') setStory(false);
  if (b?.dataset.hold) holdOlder(b.dataset.hold);
});
