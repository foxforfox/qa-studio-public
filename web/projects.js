'use strict';
// QA Studio page, part 5 of 20: a card from Claude with no SKU: its folder is read for the source photos that match it. Split out of catalog.js in the 2026-11-24 refactor.

// ---------- a card with no SKU: the source photos that match it ----------
// A card from Claude
// whose photos name no SKU (a promo, an editorial) used to show only the photos it brought. Now the folder those
// photos sit in is looked through for SOURCE photos (the ones in its refs / references / sources / originals
// folders, by the same rule as everywhere else), and the ones that match the card fill the dock and the strip
// to flip through. Nothing else from the folder is shown: no edits, no renders, no older versions.
// "Match" is read from the names, never guessed from the pictures: the garment words of a source photo's name
// ("03-lace-up-shorts-05" → lace up shorts) found in the name of a photo the card brought, else in the card's
// title. When neither says which garment, all the folder's source photos are offered. Nothing is written or moved; the Mac side only
// lists the folder (mac/Bridge.swift "folder").
const Projects = { by: new Map(), ofCard: new Map(), busy: new Map() }; // key -> the stand-in; card id -> key; root -> the read under way
const PART_DIR = /^(deliverables?|finals?|outputs?|(studio )?renders?|edits?|older( edits| versions)?|review( zooms)?|selects?|specs?)\b/;
const ownerOf = (path) => Catalog.byPath.get(path)?.own || Catalog.byPath.get(path)?.sku || skuOf(path); // the product, or stand-in, a photo belongs to
const inProduct = (e, dir) => (e.root ? `${dir}/`.startsWith(`${e.root}/`) : dir.includes(e.sku));
// The folder a card's photos share. Photos that all sit in one part of a project (refs, deliverables,
// edits/…) belong to the folder above it. Never a root of Dropbox or iCloud, never outside them.
function cardRoot(c) {
  const dirs = [...new Set(cardPhotos(c).map(dirOf))];
  if (!dirs.length || !Catalog.roots) return '';
  const parts = dirs[0].split('/');
  for (const d of dirs.slice(1)) { const p = d.split('/'); let i = 0; while (i < parts.length && parts[i] === p[i]) i++; parts.length = i; }
  const inside = (dir) => Catalog.roots.list.some((r) => dir.startsWith(`${r.path}/`));
  const isPart = (name = '') => PART_DIR.test(name.toLowerCase());
  while ((isPart(parts.at(-1)) || REF_DIR.test((parts.at(-1) || '').toLowerCase()) || isPart(parts.at(-2))) && inside(parts.slice(0, -1).join('/'))) parts.pop();
  const root = parts.join('/');
  return inside(root) ? root : '';
}
const cardProject = (c) => (c && !c.sku && Projects.ofCard.get(c.id)) || '';
const nameWords = (path) => base(path).toLowerCase().replace(/\.[a-z]+$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
function buildProject(card, root, raw) {
  const byName = new Intl.Collator(undefined, { numeric: true }).compare;
  // one source photo per file name (a copy of it in a second refs folder counts once: the one the card brought, else the first)
  const rules = new Map(), garments = new Map(), sources = new Map(), brought = new Set(cardPhotos(card));
  for (const f of raw.files) {
    const dir = dirOf(f.p), name = base(f.p).toLowerCase(), rule = rules.get(dir) || rules.set(dir, folderRule(dir, Catalog.roots)).get(dir);
    if (kindOf(rule, name) !== 'ref' || (sources.has(name) && !brought.has(f.p))) continue;
    sources.set(name, f);
    garments.set(f.p, nameWords(f.p).replace(/^(\d+ )+/, '').replace(/( \d+)+$/, ''));
  }
  const known = [...new Set(garments.values())].filter((g) => g.length > 2).sort((x, y) => y.length - x.length);
  const garmentOf = (path) => garments.get(path) || known.find((g) => ` ${nameWords(path)} `.includes(` ${g} `)) || '';
  // what the card is about: the garments its photos name, else the ones its title names ("promo plaid skirt, 16:9")
  const inTitle = known.filter((g) => ` ${nameWords(card.title || '')} `.includes(` ${g} `));
  const named = [...new Set(cardPhotos(card).map(garmentOf).filter(Boolean))], wanted = named.length ? named : inTitle;
  const key = `folder:${root}#${wanted.join(',')}`;
  const e = { sku: key, root, name: base(root), named: 0, dirs: [], garments, garmentOf, wanted, last: 0,
    counts: Object.fromEntries(KINDS.map((k) => [k, 0])), sig: JSON.stringify(raw.files) };
  e.files = [...sources.values()].filter((f) => !wanted.length || wanted.includes(garments.get(f.p)))
    .sort((x, y) => byName(garments.get(x.p), garments.get(y.p)) || byName(base(x.p), base(y.p)))
    // a photo the catalogue already knows (its path names a SKU) stays that product's own
    .map((f) => { const had = Catalog.byPath.get(f.p); return had && !had.own ? had : { p: f.p, m: f.m, t: f.t, c: f.c, kind: 'ref', dir: dirOf(f.p), own: key }; });
  for (const f of e.files) { Catalog.byPath.set(f.p, f); e.counts[f.kind]++; e.last = Math.max(e.last, f.m); }
  summarise(e);
  Projects.by.set(key, e);
  Projects.ofCard.set(card.id, key);
  return e;
}
// A new scan builds the catalogue afresh: the stand-ins' photos are put back into it.
function adoptProjects() {
  for (const e of Projects.by.values()) e.files = e.files.map((f) => Catalog.byPath.get(f.p) || (Catalog.byPath.set(f.p, f), f));
}
// Read the card's folder (again). Answers the stand-in, or null when there is none to show (no folder inside
// Dropbox or iCloud, an older app that can't list one, or no source photos in it): the card shows as before.
async function loadProject(card) {
  const root = cardRoot(card);
  if (!native || !root) return null;
  const job = Projects.busy.get(root) || api('folder', { dir: root }).then(JSON.parse).catch(() => null).finally(() => Projects.busy.delete(root));
  Projects.busy.set(root, job);
  const raw = await job, had = Projects.by.get(Projects.ofCard.get(card.id));
  if (!raw) return null;
  if (had && had.sig === JSON.stringify(raw.files)) return had;
  const e = buildProject(card, root, raw);
  if (!e.files.length) { Projects.by.delete(e.sku); Projects.ofCard.delete(card.id); return null; }
  return e;
}
// Same shape as a product's views: no views of ours, the source photos to flip through, and for each photo
// the garment it shows (what a source photo is matched on).
function projectViews(e) {
  const view = new Map(e.files.map((f) => [f.p, { key: '', angle: e.garments.get(f.p) || '' }]));
  return { view, versions: new Map(), refs: e.files, garmentOf: e.garmentOf };
}

// Friendly folder path: "Dropbox › Holiday Reshoots › S9000010 … Output".
function folderWords(dir) {
  if (!Catalog.roots) return dir;
  const at = Catalog.roots.list.find((r) => dir.startsWith(r.path)); // its photo folder, by its name in Setup
  const [root, rest] = at ? [at.name, dir.slice(at.path.length)] : ['', dir];
  const parts = rest.split('/').filter(Boolean).filter((p) => !/^(AI_BULK|2026|\d\d_[A-Z]+|GENERATED)$/.test(p));
  return [root, ...parts.slice(-3)].filter(Boolean).join(' › ');
}
const homeDir = () => Setup.home || Catalog.roots?.icl.split('/Library/')[0] || '';
const expandHome = (p) => (p.startsWith('~/') ? homeDir() + p.slice(1) : p);
