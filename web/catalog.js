'use strict';
// QA Studio page, part 4 of 20: the catalogue (data only, no drawing). Every SKU photo in Dropbox +
// iCloud, sorted into reference / finished / in progress / older / masks, with each
// photo's and folder's Finder tags and comment.

const Catalog = {
  ready: false, loading: false, sig: '', scanned: 0, files: 0, roots: null,
  bySku: new Map(), byPath: new Map(), dirMeta: new Map(),
  written: null,  // flags and notes written while a scan is running: path -> meta, put back over its (older) result
  newest: [],     // every product, most recently worked on first
  flagged: null,  // the ones with a flag or a note, same order; worked out when first asked for
};
const KINDS = ['ref', 'final', 'work', 'older', 'scrap'];
const KIND_WORD = { ref: 'Reference', final: 'Finished', work: 'In progress', older: 'Older versions', scrap: 'Masks and sheets' };
const KIND_ONE = { ref: 'Reference photo', final: 'Finished', work: 'In progress', older: 'Older version', scrap: 'Mask or sheet' };

// ---------- sorting rules, from where things live ----------
// First match wins:
// masks and sheets → older versions → finished → reference → the rest by where it sits.
const SCRAP_DIR = /^(masks?|region|_contact_sheets|debug|tmp)$|^qa\b/;
// A `work` folder holding photos directly is a tool's scratch (Fal Edits …/work/a1.png). The product layout's work/ holds one
// folder per piece of work (work/2026-11-23 2054 fix skin r5/01 Front.png): that is our work in progress (2026-11-23,
// claude/product_home.py).
const SCRAP_LEAF = /^work$/;
// ecomm CLI working files under sources/: specs and previews, studio_refs crop sets.
const CLI_DIR = /^(cli|preview\b.*|refs (anchor|views|\w+)|painted check\b.*)$/;
const OLDER_DIR = /alternatives and older edits|superseded|previous (version|crop)|^before$|^unused$|^_staging/;
const REF_DIR = /^(\d+ )?(sources?|originals?( \(.*\))?|_?_?originals|__r3_ad_originals|references?|refs?|reshoot references|raw|_refgen)$|^s\d{6,7} source|size refs|style reference|brand official/;
const isFinalDir = (d) => d === 'generated' || d.startsWith('completed') || d.endsWith(' output');
const AI_SESSION = /(^|[/_ ])(ai|gen)([/_ ]|$)/;
// File names: masks, sheets, comparisons, anchor crops of our own render, studio_refs sheets.
const SCRAP_NAME = /mask|sheet|contact|comparison|^anchor (head|above)|^refs /;
// A camera file is a reference photo wherever it sits, even in an "AI ECOM" session folder (where
// the shoot waits for AI work): "S9000007_0123.jpg" or "S9000009_F_R_Shoot_…_0235.jpg".
const CAMERA_FILE = /^s\d{6,7}_(\d{3,6}|f_r_.*)\.jpe?g$/;
const OUTPUT_DIR = /^S\d{6,7} (.+?) Output$/i;

// What a folder says about the photos in it: `sure` when the folder alone decides, otherwise
// `rest` is the answer unless the file name decides. Only the part below the Dropbox / iCloud
// root counts, so the home path can't match a rule.
// The photo folders come from Setup (setup.js; Dropbox and iCloud unless set): a "deliveries" folder sorts by
// a delivery folder layout, a "working" one as work in progress. Setup's extra folder words count like the built-in ones.
const extraWord = (kind, d) => (Setup.words[kind] || []).includes(d);
function folderRule(dir, roots) {
  const list = roots.list || [{ path: roots.dbx, role: 'deliveries' }, { path: roots.icl, role: 'working' }];
  const at = list.find((r) => r.path && `${dir}/`.startsWith(`${r.path}/`)), inDbx = at?.role === 'deliveries';
  const dirs = dir.slice((at?.path || '').length + 1).toLowerCase().split('/');
  const sure = dirs.some((d) => SCRAP_DIR.test(d) || CLI_DIR.test(d) || extraWord('scrap', d)) || SCRAP_LEAF.test(dirs.at(-1)) ? 'scrap'
    : dirs.some((d) => OLDER_DIR.test(d) || extraWord('older', d)) ? 'older'
    : dirs.some((d) => isFinalDir(d) || extraWord('final', d)) ? 'final'
    : dirs.some((d) => REF_DIR.test(d) || extraWord('ref', d)) ? 'ref' : '';
  // Rest of Dropbox (ECOMM, older flat AI_BULK months, PDP): the camera shoots are
  // references; AI or "GEN" session folders are finished AI sets. Rest of iCloud: in progress.
  const rest = !inDbx ? 'work' : AI_SESSION.test(dirs.join('/').replace(/^ai_bulk(\/|$)/, '')) ? 'final' : 'ref';
  return { sure, rest };
}
// Our own crops kept among the sources are not the reference photos (bug report 2026-11-23, cause 5): an anchor crop of
// our render ("anchor g7uwcz head"), a painted detail crop, a comparison, a stand-in. They sort as masks and sheets.
const OURS_IN_SOURCES = /\banchor\b|\bpainted\b|compare|stand-in/;
function kindOf(rule, name) {
  const kind = rule.sure === 'scrap' || SCRAP_NAME.test(name) ? 'scrap' : rule.sure || (CAMERA_FILE.test(name) ? 'ref' : rule.rest);
  return kind === 'ref' && OURS_IN_SOURCES.test(name) ? 'scrap' : kind;
}

// ---------- Finder tags and comments ----------
// Same meaning as Finder tags: Yellow = flagged, come back
// to it; a photo's comment = what to change. Shown as "Flag" and "Note".
const TAG_COLOURS = { Yellow: '#f2c94c', Orange: '#f2994a', Red: '#f04a4f', Purple: '#b07cf2', Green: '#3ccf7e', Blue: '#4c9df2', Gray: '#8d8d96' };
const tagDots = (tags = []) => tags.filter((t) => TAG_COLOURS[t])
  .map((t) => `<i class="dot" style="background:${TAG_COLOURS[t]}" title="Finder tag: ${t}"></i>`).join('');
const metaOf = (path) => Catalog.byPath.get(path) || Catalog.dirMeta.get(path) || {};
const isFlagged = (m) => (m.t || []).includes('Yellow');

function summarise(e) {
  if (e.loaded === false) return; // a product whose photos are not in the page keeps the Mac side's summary
  const metas = [...e.files, ...e.dirs.map((p) => Catalog.dirMeta.get(p) || {})];
  e.tags = [...new Set(metas.flatMap((m) => m.t || []))];
  e.flagged = e.tags.includes('Yellow');
  e.notes = metas.filter((m) => m.c).length;
}

// ~30,000 photos: everything a folder decides (its SKU, its rule, the product name on an Output
// folder) is worked out once per folder, not once per photo.
// Since 2026-12-06 the photos stay in the Mac app (mac/Photos.swift): the page gets one
// short line per product (its name, counts, flags, notes, cover photo) and a product's photos when it is shown
// (loadProducts). A product whose photos are not here has files [] and loaded false; everything else reads it as before.
const PRODUCTS_KEPT = 40;     // products whose photos stay in the page; the one shown longest ago is let go first
function buildCatalog(raw) {
  if (raw.body.products) return buildSummary(raw);
  const { files, dirs } = raw.body;
  // a scan from before Setup (2026-11-24) has no roles: its first folder was Dropbox, its second iCloud
  const list = raw.body.roots.map((r, i) => ({ ...r, role: r.role || (i ? 'working' : 'deliveries') }));
  const roots = { list, dbx: list.find((r) => r.role === 'deliveries')?.path || '', icl: list.find((r) => r.role === 'working')?.path || '' };
  const by = new Map(), byPath = new Map(), folders = new Map();
  const folder = (dir) => folders.get(dir) || folders.set(dir, {
    sku: skuOf(dir), rule: folderRule(dir, roots), product: dir.split('/').map((d) => d.match(OUTPUT_DIR)).find(Boolean)?.[1] || '',
  }).get(dir);
  const entry = (sku) => by.get(sku) || by.set(sku, {
    sku, name: '', named: 0, files: [], dirs: [], counts: Object.fromEntries(KINDS.map((k) => [k, 0])), last: 0,
  }).get(sku);
  for (const f of files) {
    const cut = f.p.lastIndexOf('/'), dir = f.p.slice(0, cut), name = f.p.slice(cut + 1), d = folder(dir);
    const sku = skuOf(name) || d.sku || f.s; // the last SKU in the path wins; f.s: a new version that names none (mac/Finder.swift)
    if (!sku) continue;
    // A new version with no S number is ours wherever it is staged: never a reference photo by the rest-of-Dropbox rule.
    const e = entry(sku), kind = kindOf(f.s && !d.rule.sure ? { sure: '', rest: 'work' } : d.rule, name.toLowerCase());
    const file = { p: f.p, m: f.m, t: f.t, c: f.c, kind, dir };
    if (!skuOf(f.p)) file.sku = sku;
    e.files.push(file);
    byPath.set(f.p, file);
    e.counts[kind]++;
    if (kind !== 'scrap' && f.m > e.last) e.last = f.m;
    // Product name from a delivered "<SKU> <product> Output" folder; the newest delivery's wins.
    if (d.product && f.m >= e.named) { e.name = d.product; e.named = f.m; }
  }
  Catalog.dirMeta = new Map(dirs.map((d) => [d.p, { t: d.t, c: d.c }]));
  for (const p of Catalog.dirMeta.keys()) by.get(skuOf(p))?.dirs.push(p);
  for (const e of by.values()) {
    e.files.sort((x, y) => y.m - x.m);
    e.search = `${e.sku} ${e.name}`.toLowerCase();
    summarise(e);
  }
  Object.assign(Catalog, {
    roots, bySku: by, byPath, files: files.length, scanned: raw.scanned, sig: raw.sig, ready: true,
    newest: [...by.values()].sort((a, b) => b.last - a.last), flagged: null,
  });
  adoptProjects();
  applyNames();
}
function buildSummary(raw) {
  const { products, dirs } = raw.body;
  const list = raw.body.roots.map((r, i) => ({ ...r, role: r.role || (i ? 'working' : 'deliveries') }));
  const roots = { list, dbx: list.find((r) => r.role === 'deliveries')?.path || '', icl: list.find((r) => r.role === 'working')?.path || '' };
  const by = new Map(), stamps = new Map();
  for (const s of products) {
    const tags = s.tags || [];
    by.set(s.sku, { sku: s.sku, name: s.name, named: s.named, files: [], loaded: false, dirs: [], last: s.last, cover: s.cover || '',
      counts: Object.fromEntries(KINDS.map((k) => [k, s.counts?.[k] || 0])), tags, flagged: tags.includes('Yellow'), notes: s.notes || 0,
      search: `${s.sku} ${s.name}`.toLowerCase() });
    if (s.cover) stamps.set(s.cover, s.coverM);
  }
  Catalog.dirMeta = new Map(dirs.map((d) => [d.p, { t: d.t, c: d.c }]));
  for (const p of Catalog.dirMeta.keys()) by.get(skuOf(p))?.dirs.push(p);
  Object.assign(Catalog, {
    roots, bySku: by, byPath: new Map(), stamps, loaded: [], files: raw.body.photos || 0, scanned: raw.scanned, sig: raw.sig, ready: true,
    newest: [...by.values()], flagged: null,
  });
  adoptProjects();
  applyNames();
}
// A product's photos, from the Mac side, in the shape the rest of the page reads ({ p, m, t, c, kind, dir }). The products
// it holds past PRODUCTS_KEPT let go of theirs, the one shown longest ago first (never the one on screen).
async function loadProducts(skus) {
  const want = [...new Set(skus)].filter((s) => { const e = Catalog.bySku.get(s); return e && !e.loaded; });
  if (!want.length || !native) return;
  let got;
  try { got = JSON.parse(await api('productFiles', { skus: want })); } catch { return; }
  for (const [sku, files] of Object.entries(got)) {
    const e = Catalog.bySku.get(sku);
    if (!e || e.loaded) continue;
    e.files = files.map((f) => { const file = { p: f.p, m: f.m, t: f.t, c: f.c, kind: f.kind, dir: f.p.slice(0, f.p.lastIndexOf('/')) }; if (!skuOf(f.p)) file.sku = sku; return file; });
    for (const f of e.files) Catalog.byPath.set(f.p, f);
    e.loaded = true; delete e.views; delete e.current;
    summarise(e);
    Catalog.loaded.push(sku);
  }
  adoptProjects();
  if (Catalog.keepAll) return;
  const keep = new Set([shownSku(), ...(typeof Column !== 'undefined' ? Column.rows.slice(0, 12).map((r) => r.sku) : [])]);
  while (Catalog.loaded.length > PRODUCTS_KEPT) {
    const i = Catalog.loaded.findIndex((s) => !keep.has(s));
    if (i < 0) break;
    const e = Catalog.bySku.get(Catalog.loaded.splice(i, 1)[0]);
    if (!e) continue;
    for (const f of e.files) if (Catalog.byPath.get(f.p) === f) Catalog.byPath.delete(f.p);
    e.files = []; e.loaded = false; delete e.views; delete e.current;
  }
}
// Every product's photos at once: the self-tests (tests/run.sh), which look across all of them.
async function loadEveryProduct() {
  Catalog.keepAll = true;
  const skus = [...Catalog.bySku.keys()];
  for (let i = 0; i < skus.length; i += 400) await loadProducts(skus.slice(i, i + 400));
}
// Most products have no delivered Output folder to take a name from. A session that knows the name
// gives it (qa_show.py name, or a SKU link's words): those fill in wherever the folders say nothing.
function applyNames() {
  for (const [sku, name] of Object.entries(Desk.names)) {
    const e = Catalog.bySku.get(sku);
    if (e && (!e.name || e.given)) { e.name = name; e.given = true; e.search = `${sku} ${name}`.toLowerCase(); }
  }
}

// Product lookups ------------------------------------------------------------
const product = (sku) => Catalog.bySku.get(sku) || Projects.by.get(sku);
const productName = (sku) => product(sku)?.name || Desk.names[sku] || '';
const flaggedProducts = () => (Catalog.flagged ||= Catalog.newest.filter((e) => e.flagged || e.notes));
function searchProducts(q) {
  q = q.trim().toLowerCase().replace(/^(?=\d)/, 's');
  return q ? Catalog.newest.filter((e) => e.search.includes(q)) : Catalog.newest;
}
// A strip of views is not "the" photo; nor is a side-by-side, an audit, a guide or a preview a session saved with a view
// word in its name ("Draft 2 - close-up vs draft 1", "04 Detail - audit", "full body strap studs 3x").
const STRIP = /views|sheet|grid|strip|collage|contact|compare|\bvs\b|\b\dx\b|audit|\bguides?\b|preview|previous/i;
function newestOf(e, kind) {
  const of = e?.files.filter((f) => f.kind === kind) || [];
  return (of.find((f) => !STRIP.test(base(f.p))) || of[0])?.p || '';
}
// The newest photo of ours is what needs checking, whether it is already delivered or still in progress
// (2026-11-18, the velvet corset: it kept opening on the delivered crop while a newer set sat in iCloud).
const newestOurs = (e) => currentViews(e)[0]?.p || newestOf(e, 'final') || newestOf(e, 'work');
const coverPhoto = (e) => (e && e.loaded === false ? e.cover : newestOurs(e) || newestOf(e, 'ref'));
// Left = the reference photo, right = ours: the front of the latest set.
const defaultPair = (e) => ({ left: newestOf(e, 'ref'), right: newestOurs(e) });

// ---------- which view a photo shows, read from its name ----------
// `key` groups the versions of one view of
// ours ("front-three-quarter-pair", with or without "white bg", in any folder); `angle` is the plain side it
// shows, which is what a reference photo is matched on. First rule that fits wins.
const VIEW_RULES = [
  [/\b(back|rear) detail/, 'back-detail', 'back'], // "06 Back detail close-up": not the same view as "04 Detail" (2026-11-24)
  [/construction detail|close ?up|\bdetail\b|macro/, 'detail', 'detail'],
  [/full body|posed|\bstyled/, 'full', 'full'], // not "unstyled front"
  [/\b(rear|back)\b.*pair|pair.*\b(rear|back)\b/, 'rear-pair', 'back'],
  [/single rear/, 'single-rear', 'back'],
  [/\b(rear|back)\b/, 'back', 'back'],
  [/pair/, 'front-pair', 'front'],
  [/profile/, 'profile', 'side'],
  [/quarters?\b|\bside\b/, 'side', 'side'],
  [/front/, 'front', 'front'],
];
const VIEW_WORD = { 'back-detail': 'back detail', detail: 'close-up', full: 'full body', 'rear-pair': 'back, pair', 'single-rear': 'back, single', back: 'back', 'front-pair': 'front, pair', profile: 'profile', side: 'side', front: 'front' };
const CAMERA_STEM = /s\d{6,7}_\d{3,6}/;
const OTHER_SOURCE_DIR = /likeness|\bmodel\b|styl(e|ing)|\w refs? \w/; // "likeness 2026-11-18", "dress refs Lace Midi Dress"
const OURS = new Set(['final', 'work', 'older']);
const viewWords = (path) => base(path).toLowerCase().replace(/\.[a-z]+$/, '').replace(/s\d{6,7}(?!\d)/g, ' ').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
function viewOfName(path) {
  const n = viewWords(path);
  const rule = VIEW_RULES.find(([re]) => re.test(n));
  if (rule) return { key: rule[1], angle: rule[2] };
  const numbered = n.match(/^0?([1-9])$/); // a delivered "S9000004 02": the same view as any other "02", side unknown
  return { key: numbered ? `no. ${numbered[1]}` : '', angle: '' };
}
// Worked out once per product, the first time it is asked for (a new scan starts fresh):
// view = path -> { key, angle }; versions = key -> ours showing that view, newest first;
// refs = the reference photos OF THE PRODUCT, one per file name, in name order (the order they were shot in);
// more = the other photos kept among the sources (the model's likeness, another product used for styling, prepared
// crops): what ours was made from, not what it is checked against. (2026-11-23: a strip of 18 had only 6 real
// ones.) The product's photos are its camera files when it
// has at least two, else everything that is not in a likeness / model / styling folder.
function viewsOf(e) {
  if (e.views) return e.views;
  if (e.root) return (e.views = projectViews(e));
  const view = new Map(), versions = new Map(), stems = new Map(), refs = new Map();
  // A photo of ours named by number alone (an old delivery, "S9000002 01") shows the view that number has in the
  // sets named in full ("01 Front"): it is an older version of that view, not a view of its own ("No. 1").
  // (Bug report 2026-11-23, cause 4.) e.files is newest first, so the newest naming decides.
  const byNumber = new Map();
  for (const f of e.files) {
    const v = viewOfName(f.p), number = OURS.has(f.kind) && viewWords(f.p).match(/^0?([1-9])\b/)?.[1];
    view.set(f.p, v);
    if (number && v.key && !v.key.startsWith('no. ') && !byNumber.has(number)) byNumber.set(number, v);
  }
  for (const f of e.files) {
    let v = view.get(f.p); const stem = base(f.p).toLowerCase().match(CAMERA_STEM)?.[0];
    if (OURS.has(f.kind) && v.key.startsWith('no. ') && byNumber.has(v.key.slice(4))) view.set(f.p, (v = byNumber.get(v.key.slice(4))));
    // A prepared crop is named after its camera file and the side it shows ("03 - Unstyled Quarter A -
    // S9000004_0149"): that tells the side of the camera file itself, whose own name is only a number.
    if (stem && v.angle && !stems.has(stem)) stems.set(stem, v.angle);
    if (OURS.has(f.kind) && v.key) (versions.get(v.key) || versions.set(v.key, []).get(v.key)).push(f);
    if (f.kind === 'ref' && !refs.has(base(f.p).toLowerCase())) refs.set(base(f.p).toLowerCase(), f);
  }
  for (const f of refs.values()) {
    const v = view.get(f.p), stem = base(f.p).toLowerCase().match(CAMERA_STEM)?.[0];
    if (!v.angle && stems.has(stem)) view.set(f.p, { key: v.key, angle: stems.get(stem) });
  }
  const byName = new Intl.Collator(undefined, { numeric: true }).compare, all = [...refs.values()].sort((a, b) => byName(base(a.p), base(b.p)));
  const camera = all.filter((f) => CAMERA_FILE.test(base(f.p).toLowerCase())), plain = all.filter((f) => !OTHER_SOURCE_DIR.test(base(f.dir).toLowerCase()));
  const main = new Set(camera.length > 1 ? camera : plain.length ? plain : all);
  return (e.views = { view, versions, refs: all.filter((f) => main.has(f)), more: all.filter((f) => !main.has(f)) });
}
// The views of ours as they stand now: one photo per view. These are what ← and → step through; everything
// earlier is an older version.
// Now = the newest FINISHED set (a delivered Output folder or a `final` folder), whole and nothing else, plus any
// view remade after it. A view the set leaves out is retired, not current (bug report 2026-11-23: a belt's set is
// 04 and 05 only, yet the 6 Nov front, side and back came back as Now; and a SKU folder full of loose files beat
// the new final pair because it held more views). A product with no finished set yet: the newest set, then the
// newest photo of every other view, as before.
// A set = one folder. Several are written in the same few minutes (framed, extended, final; the delivered copy):
// of those within 15 minutes of the newest, the one with the most views wins, then the delivered copy in Dropbox
// (Dropbox is the reference, iCloud the middle ground), then a finished one, then the newest.
const VIEW_ORDER = ['front', 'front-pair', 'side', 'profile', 'back', 'rear-pair', 'single-rear', 'detail', 'full', 'back-detail'];
const viewRank = (key) => (VIEW_ORDER.indexOf(key) + 1 || 50) * 100 + (+key.slice(4) || 0); // "no. 3" after the named ones, in order
const SET_GAP = 900; // seconds
const isFinished = (f) => f.kind === 'final' || /\/final$/.test(f.dir);
function currentViews(e) {
  if (!e) return [];
  if (e.current) return e.current;
  const { view } = viewsOf(e);
  if (e.root) return (e.current = []);
  const key = (f) => view.get(f.p).key;
  const ours = e.files.filter((f) => (f.kind === 'final' || f.kind === 'work') && key(f) && !STRIP.test(base(f.p))); // newest first, as e.files is
  const score = (fs) => [new Set(fs.map(key)).size, +(!!Catalog.roots.dbx && fs[0].p.startsWith(`${Catalog.roots.dbx}/`)), +isFinished(fs[0]), fs[0].m];
  const newestSet = (files) => {
    const dirs = new Map();
    for (const f of files) (dirs.get(f.dir) || dirs.set(f.dir, []).get(f.dir)).push(f);
    return [...dirs.values()].filter((fs) => files[0].m - fs[0].m < SET_GAP)
      .sort((a, b) => { const x = score(a), y = score(b); return y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || y[3] - x[3]; })[0] || [];
  };
  const finished = ours.filter(isFinished), set = newestSet(finished);
  const later = set.length ? ours.filter((f) => f.m > finished[0].m + SET_GAP) : ours; // remade after the finished set (or: no finished set yet)
  const byKey = new Map();
  for (const f of [...newestSet(later), ...later, ...set]) if (!byKey.has(key(f))) byKey.set(key(f), f);
  return (e.current = [...byKey.entries()].sort((a, b) => viewRank(a[0]) - viewRank(b[0])).map(([, f]) => f));
}
// Views of ours that are not in the current set: the newest photo of each (retired, or not remade yet).
// They are never Now: they sit with the older
// versions as "past views", one photo per view, to hold against the photo being checked.
function retiredViews(e) {
  if (!e || e.root) return [];
  const now = new Set(currentViews(e).map((f) => viewsOf(e).view.get(f.p).key));
  return [...viewsOf(e).versions.entries()].filter(([k]) => !now.has(k)).sort((a, b) => viewRank(a[0]) - viewRank(b[0])).map(([, fs]) => fs[0]);
}
// The dock's "By view" tab (2026-11-23, when the older-versions list was folded into the dock).
// One block per view: a view of the current set = its photo now, then its older versions, newest first; then the
// photos we made whose names say no view; then the past views (not in the current set), every photo of each.
// A copy made at the same moment counts once.
function viewBlocks(e) {
  if (!e || e.root) return [];
  const { view, versions } = viewsOf(e), key = (f) => view.get(f.p).key;
  const once = (fs) => { const seen = new Set(); return fs.filter((f) => !seen.has(Math.round(f.m)) && seen.add(Math.round(f.m))); };
  const unnamed = e.files.filter((f) => OURS.has(f.kind) && !key(f) && !STRIP.test(base(f.p)));
  return [
    ...currentViews(e).map((f) => ({ key: key(f), now: f.p, files: [f, ...olderVersions(e, f.p)] })),
    ...(unnamed.length ? [{ key: '', now: '', files: unnamed }] : []),
    ...retiredViews(e).map((f) => ({ key: key(f), now: '', past: true, files: once(versions.get(key(f))) })),
  ];
}
// The steps of one piece of work fold out of its result. A piece of work = one folder, once the
// step folders inside it are taken off its path (before, after, review, final, framed, white bg, picks, finish
// <date>): "fix skin r5/before/01 Front.png", "fix skin r5/01 Front skin.png" and "fix skin r5/after/01 Front.png"
// are one piece; so are "six views r7/01 Front.png" and its audit with the red boxes, "six views r7/review/01 Front -
// audit.jpg". Its result = the photo that is Now, else one in a final or after folder named for the view alone, else
// the newest named for the view alone, else the newest. The rest (audits, masks, before copies, probes) are its edits.
const STEP_DIR = /^(before|after|review|qa|audits?|final|framed|extended|white ?(bg|background)|picks|renders?( \(uncropped\))?( picks)?|finish \d{4}-\d\d-\d\d.*|before .+)$/i;
const VIEW_NOISE = /\b(construction|detail|close|up|macro|full|body|posed|on|model|styled|rear|back|pair|single|profile|quarters?|side|front|three|output|reroll|r\d+|\d+)\b/g;
const workOf = (f) => { let d = f.dir; while (STEP_DIR.test(base(d)) && d.lastIndexOf('/') > 0) d = d.slice(0, d.lastIndexOf('/')); return d; };
const plainName = (path) => !viewWords(path).replace(VIEW_NOISE, ' ').trim();
function foldEdits(files, now = '') {
  const pieces = new Map();
  for (const f of files) { const w = workOf(f); (pieces.get(w) || pieces.set(w, []).get(w)).push(f); }
  return [...pieces.values()].map((fs) => {
    const head = fs.find((f) => f.p === now) || fs.find((f) => /^(final|after)$/i.test(base(f.dir)) && plainName(f.p))
      || fs.find((f) => plainName(f.p) && !/^before/i.test(base(f.dir))) || fs[0];
    return { main: head, edits: fs.filter((f) => f !== head) };
  }).sort((a, b) => (b.main.p === now) - (a.main.p === now) || b.main.m - a.main.m);
}
const viewOf = (e, path) => (e && viewsOf(e).view.get(path)) || (e?.root ? { key: '', angle: e.garmentOf(path) } : viewOfName(path));
const refPhotos = (e) => (e ? viewsOf(e).refs : []);
const otherSources = (e) => (e && viewsOf(e).more) || [];
// Earlier versions of the same view as one of ours, newest first. A copy made at the same moment (the delivered
// file and the one it was copied from) counts once.
function olderVersions(e, path) {
  const me = Catalog.byPath.get(path), key = viewOf(e, path).key;
  if (!me || !key || !OURS.has(me.kind)) return [];
  const seen = new Set([Math.round(me.m)]);
  return viewsOf(e).versions.get(key).filter((f) => f.m < me.m && !seen.has(Math.round(f.m)) && seen.add(Math.round(f.m)));
}
// The reference photo of the same side as one of ours; '' when the names don't say.
const NEAR_ANGLE = { full: ['full', 'front'], detail: ['detail', 'front'], front: ['front', 'full'], side: ['side'], back: ['back'] };
// The side a photo shows: from its name, else from the picture itself (the Mac side reads which way the person faces,
// `poses`; 2026-11-24: the reference photos are only numbered, so the left side never followed). viewer.js askPoses fills it.
const Poses = new Map(); // path -> 'front' | 'side' | 'back' | 'detail' | '' (no person found)
const angleOf = (e, path) => viewOf(e, path).angle || Poses.get(path) || '';
function refForAngle(e, path) {
  const angle = angleOf(e, path), want = NEAR_ANGLE[angle] || (angle ? [angle] : []), refs = refPhotos(e);
  for (const angle of want) {
    const hit = refs.find((f) => angleOf(e, f.p) === angle);
    if (hit) return hit.p;
  }
  return '';
}

const angleWord = (a) => VIEW_WORD[a] || a; // a side, or (in a folder with no SKU) the garment a photo shows

// ---------- scanning ----------
// `cached` asks for the last scan the app kept on disk (instant, at launch); a real scan walks the
// folders (about 2 s, off the page) and answers "same" when nothing changed, so nothing is redrawn.
async function scanCatalog({ cached = false } = {}) {
  if (Catalog.loading) return;
  Catalog.loading = true;
  scanState();
  let changed = false;
  Catalog.written = new Map();
  try {
    const raw = JSON.parse(await api('catalog', { cached, have: Catalog.sig, summary: true }));
    if (raw?.same) Catalog.scanned = raw.scanned;
    else if (raw) {
      buildCatalog(raw);
      for (const [path, meta] of Catalog.written) putMeta(path, meta);
      changed = true;
      fillJobsFromFolders().then((added) => { if (added) toast(`${plural(added, 'product')} joined ${added === 1 ? 'a job' : 'your jobs'} from their folders`); });
      if (shownSku()) loadProducts([shownSku()]).then(() => { renderViewer({ keepTyping: true }); pairChanged({ keepView: true }); });
    }
  } catch (e) {
    showError(e);
  }
  Catalog.loading = false;
  Catalog.written = null;
  scanState();
  if (changed) catalogChanged();
  syncProject(); // the folder behind a card with no SKU is looked at again too
}
function scanState() {
  // (the number of products is on All products)
  $('scan-state').textContent = Catalog.loading ? (Catalog.ready ? 'Looking for new photos…' : 'Looking for photos…')
    : Catalog.ready ? `Photos checked ${minutesAgo(Catalog.scanned)}` : 'Photos not loaded';
}
const minutesAgo = (sec) => { const m = Math.round((Date.now() / 1000 - sec) / 60); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
setInterval(scanState, 60_000); // "Photos checked N min ago" (a minute is the finest it says)
// Coming back to the app looks again (at most every 2 minutes), so nobody has to press a button.
addEventListener('focus', () => { if (Catalog.ready && Date.now() / 1000 - Catalog.scanned > 120) scanCatalog(); });

// A job linked to a folder gets every product found in that folder.
async function fillJobsFromFolders() {
  let added = 0;
  for (const l of jobs()) {
    if (!l.folder) continue;
    const have = new Set(l.tasks.map((t) => t.sku));
    let skus = [];
    try { skus = await api('folderProducts', { dir: expandHome(l.folder) }); } catch { continue; } // a folder outside home, or gone
    for (const sku of skus || []) {
      if (have.has(sku)) continue;
      l.tasks.push(newTask({ sku, text: productName(sku) }));
      added++;
    }
  }
  if (added) save();
  return added;
}

// ---------- writing flags and notes ----------
function putMeta(path, meta) {
  const file = Catalog.byPath.get(path);
  if (file) { file.t = meta.t; file.c = meta.c; } else Catalog.dirMeta.set(path, { t: meta.t, c: meta.c });
  const e = product(ownerOf(path));
  if (e) {
    if (!file && !e.dirs.includes(path)) e.dirs.push(path);
    summarise(e);
  }
  Catalog.flagged = null;
}
function applyMeta(path, meta) {
  putMeta(path, meta);
  Catalog.written?.set(path, meta);
  marksChanged(path);
}
async function setFlag(path, on) {
  try { applyMeta(path, await api('mark', { path, tag: 'Yellow', on })); } catch (e) { showError(e); }
}
async function setNote(path, text) {
  try {
    const r = await api('comment', { path, text });
    applyMeta(path, r.meta);
    const t = taskFor(ownerOf(path))?.task;
    if (t && t.status !== 'todo') recordVerdict(t, path); // a note written after the verdict: the studio hears of it
    if (!r.viaFinder) toast('Note saved. To see it in Finder’s Get Info too, allow QA Studio to use Finder in System Settings › Privacy & Security › Automation.');
  } catch (e) { showError(e); }
}

