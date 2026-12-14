#!/bin/sh
# Test: a new version staged after a delivery shows, also when its folder names no S number (2026-11-20, the
# Bracelet). The real app against a SCRATCH Dropbox (QA_DROPBOX), scratch jobs and desk; nothing real is written.
#  1. a folder with no S number beside the product's Output folder, holding a photo named like a delivered one: all its
#     photos join the product, as ours; the product opens on the new set and the delivered photo is its older version
#  2. left alone: a folder with no photo named like a delivered one, and a folder beside two products
# Pass: each line ends in PASS.
cd "$(dirname "$0")"
SCR="${TMPDIR:-/tmp}/qa-studio-test/versions"; rm -rf "$SCR"; mkdir -p "$SCR/desk"
D="$SCR/dropbox"; P="$D/Jewelry/A1"; M="$D/Jewelry/Mixed"
mkdir -p "$P/S2090011 Test Cuff Output" "$P/option B wider (their names)" "$P/notes" "$M/S2090012 One Output" "$M/S2090013 Two Output" "$M/loose"
put() { printf '%s' "$1" > "$1"; touch -t "$2" "$1"; }
put "$P/S2090011 Test Cuff Output/04 Detail.png" 202611170900
put "$P/S2090011 Test Cuff Output/02 Side.png" 202611170900
put "$P/option B wider (their names)/04 Detail.png" 202611200900
put "$P/option B wider (their names)/02 Side.png" 202611200900
put "$P/option B wider (their names)/extra angle.png" 202611200900
put "$P/notes/moodboard.png" 202611200900
put "$M/S2090012 One Output/04 Detail.png" 202611170900
put "$M/S2090013 Two Output/04 Detail.png" 202611170900
put "$M/loose/04 Detail.png" 202611200900
echo '{"ui": {}, "lists": []}' > "$SCR/todos.json"
cat > "$SCR/t.js" <<'JS'
const errs = []; addEventListener('error', (e) => errs.push(e.message));
const w = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 150 && !(product('S2090011') && product('S2090013')); i++) await w(200);
await loadProducts(['S2090011', 'S2090012', 'S2090013']); // the photos stay in the Mac app since 2026-12-06
const where = (s) => `${Catalog.roots.dbx}/Jewelry/${s}`;
const info = JSON.parse(await api('photoInfo', { paths: [where('A1/notes/moodboard.png'), where('Mixed/loose/04 Detail.png')] })).known || {};
const e = product('S2090011'), isNew = (f) => /option B wider/.test(f?.p || f || ''), cur = currentViews(e);
const detail = cur.find((f) => /04 Detail/.test(f.p));
return JSON.stringify({ errs,
  joined: e.files.filter(isNew).length, ours: e.files.filter(isNew).every((f) => f.kind === 'work' || f.kind === 'final'),
  opensOnNew: isNew(defaultPair(e).right) && cur.length === 2 && cur.every(isNew),
  deliveredIsOlder: olderVersions(e, detail.p).some((f) => /Test Cuff Output\/04 Detail/.test(f.p)),
  owner: ownerOf(detail.p),
  moodboardLeft: !info[where('A1/notes/moodboard.png')],
  twoProductsLeft: !info[where('Mixed/loose/04 Detail.png')] });
JS
caffeinate -u -t 120 > /dev/null 2>&1 &
( export QA_STATE="$SCR/todos.json" QA_DESK="$SCR/desk" QA_DROPBOX="$D" QA_OUTBOX="$SCR/outbox.jsonl" QA_SIZE=1200x800 QA_SNAPSHOT_WAIT=4
  unset QA_STUDIO_URL QA_STUDIO_TOKEN
  export QA_EVAL="$(cat "$SCR/t.js")"
  "$HOME/Applications/QA Studio.app/Contents/MacOS/QA Studio" > "$SCR/out.txt" 2>&1 &
  pid=$!; ( sleep 90; kill $pid 2>/dev/null ) > /dev/null 2>&1 & limit=$!
  { wait $pid; kill $limit; wait $limit; } 2>/dev/null )
r=$(sed -n 's/^QA_EVAL: //p' "$SCR/out.txt")
ok() { echo "$r" | /usr/bin/python3 -I -c "import sys, json; d = json.loads(sys.stdin.read() or '{}'); sys.exit(0 if ($1) else 1)" 2>/dev/null && echo PASS || echo "FAIL  $r"; }
echo "1 a staged folder with no S number joins the product and is what opens: $(ok "d['errs'] == [] and d['joined'] == 3 and d['ours'] and d['opensOnNew'] and d['deliveredIsOlder'] and d['owner'] == 'S2090011'")"
echo "2 a folder with no matching name, and one beside two products, are left alone: $(ok "d['moodboardLeft'] and d['twoProductsLeft']")"
