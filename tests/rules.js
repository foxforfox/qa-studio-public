// Test: the photo sorting rules against the rules as they were before the 2026-11-14 refactor, on a fresh scan.
// Pass: kindDiff 0, skuDiff 0, nameDiffs 0, sameSig true. Update oldKind here whenever a rule is changed on purpose.
// Old sorting rules (before the refactor), run over a fresh scan, compared with what the app built.
const raw = JSON.parse(await api('catalog', {}));
const roots = { dbx: raw.body.roots[0].path, icl: raw.body.roots[1].path };
const OLD_REF = /^(\d+ )?(sources?|originals?( \(.*\))?|_?_?originals|__r3_ad_originals|references?|refs?|reshoot references|raw|_refgen)$/;
const oldKind = (p) => { const k = oldKind0(p); return k === 'ref' && /\banchor\b|\bpainted\b|compare|stand-in/.test(p.toLowerCase().split('/').pop()) ? 'scrap' : k; }; // 2026-11-23: our own crops among the sources
function oldKind0(p) {
  const inDbx = p.startsWith(`${roots.dbx}/`);
  const rel = p.slice((inDbx ? roots.dbx : p.startsWith(`${roots.icl}/`) ? roots.icl : '').length + 1).toLowerCase();
  const segs = rel.split('/'), name = segs.at(-1), dirs = segs.slice(0, -1);
  // 2026-11-23: `work` is scratch only when the photo sits directly in it (product_home.py's work/<piece>/ is in progress)
  if (dirs.some((d) => /^(masks?|region|_contact_sheets|debug|tmp)$/.test(d) || /^qa\b/.test(d)) || dirs.at(-1) === 'work' || /mask|sheet|contact/.test(name)) return 'scrap';
  if (dirs.some((d) => /^(cli|preview\b.*|refs (anchor|views|\w+)|painted check\b.*)$/.test(d)) || /comparison|^anchor (head|above)|^refs /.test(name)) return 'scrap';
  if (dirs.some((d) => /alternatives and older edits|superseded|previous (version|crop)|^before$|^unused$|^_staging/.test(d))) return 'older';
  if (dirs.some((d) => d === 'generated' || d.startsWith('completed') || d.endsWith(' output'))) return 'final';
  if (dirs.some((d) => OLD_REF.test(d) || /^s\d{6,7} source/.test(d) || /size refs|style reference|brand official/.test(d))) return 'ref';
  if (/^s\d{6,7}_(\d{3,6}|f_r_.*)\.jpe?g$/.test(name)) return 'ref';
  if (inDbx) return /(^|[/_ ])(ai|gen)([/_ ]|$)/.test(dirs.join('/').replace(/^ai_bulk(\/|$)/, '')) ? 'final' : 'ref';
  return 'work';
}
let kindDiff = 0, skuDiff = 0, n = 0; const oldNames = new Map(), ex = [];
for (const f of raw.body.files) {
  const sku = skuOf(f.p); if (!sku) continue; n++;
  const mine = Catalog.byPath.get(f.p);
  if (!mine) { skuDiff++; continue; }
  if (mine.kind !== oldKind(f.p)) { kindDiff++; if (ex.length < 5) ex.push([f.p.slice(-90), oldKind(f.p), mine.kind]); }
  if (!Catalog.bySku.get(sku)?.files.includes(mine)) skuDiff++;
  if (!oldNames.has(sku)) { const out = f.p.slice(0, f.p.lastIndexOf('/')).split('/').map((d) => d.match(/^S\d{6,7} (.+?) Output$/i)).find(Boolean); if (out) oldNames.set(sku, out[1]); }
}
const nameDiff = [...Catalog.bySku.values()].filter((e) => (oldNames.get(e.sku) || '') !== e.name).map((e) => [e.sku, oldNames.get(e.sku), e.name]);
const t0 = performance.now(); buildCatalog(raw); const build = Math.round(performance.now() - t0);
return JSON.stringify({ files: n, kindDiff, skuDiff, ex, nameDiffs: nameDiff.length, nameEx: nameDiff.slice(0, 8), sameSig: raw.sig === Catalog.sig, buildMs: build });
