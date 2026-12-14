#!/bin/sh
# Pictures of QA Studio in every state, for looking over the whole interface at once. One test window per state, one picture each.
#   ./pictures.sh <out folder> [SKU]
# States: usual and compact, Time Machine, drawing, lining up, About this photo, a card from Claude, Setup, Help, the job
# window, the tour, Big view, inside a job, and Time Machine at the MacBook Neo's 1280x760. Pictures are 1x; crop and
# enlarge to see 1-4 px: ffmpeg -i in.png -vf 'crop=W:H:X:Y,scale=iw*6:ih*6:flags=neighbor' out.png
# tests/tidy.js measures what a picture can't be trusted for (centring, heights); this is for what only an eye sees.
cd "$(dirname "$0")"
out="${1:?out folder}"; mkdir -p "$out"; sku="${2:-}"
dir="${TMPDIR:-/tmp}/qa-pictures"; rm -rf "$dir"; mkdir -p "$dir"
PRE="const errs = []; addEventListener('error', (e) => errs.push(e.message)); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// a product with several views, reference photos, and two photos on the stage (or the SKU given)
const p = '$sku' ? product('$sku') : Catalog.newest.find((q) => currentViews(q).length >= 3 && refPhotos(q).length >= 2 && pairFor(q.sku).left && pairFor(q.sku).right && pairFor(q.sku).left !== pairFor(q.sku).right);
select('all'); openItem({ sku: p.sku, bare: true }); await wait(1200);"
# a test window draws no frames, so a colour fade (0.12 s on every button) stays at its start: end them, as her window would
POST="await wait(900); document.getAnimations().forEach((a) => { if (a instanceof CSSTransition) a.finish(); }); return JSON.stringify({ sku: p.sku, errs });"
CARD="await api('deskSave', { id: 'c1', json: JSON.stringify({ id: 'c1', at: nowSec(), from: 'test', front: true, kind: 'show', session: 'sessA', listening: { session: 'sessA', until: nowSec() + 600 }, title: p.sku + ' back view fixed', text: 'The strap on the back view now matches the reference: one buckle, the right width, and the hem sits where it should. Compare with the front too, the lace edge was redrawn so it reads as the same fabric.', skus: [p.sku] }) }); await wait(2500);"
mk() { printf '%s\n%s\n%s\n' "$PRE" "$2" "$POST" > "$dir/$1.js"; }
mk 01-usual ''
mk 02-compact 'setCompact(true); await wait(500);'
mk 03-compact-tm 'setCompact(true); await wait(400); $("tm-on").click(); await wait(500);'
mk 04-tm '$("tm-on").click(); await wait(500);'
mk 05-drawing 'setDrawing(true); await wait(300);'
mk 06-compact-drawing 'setCompact(true); await wait(400); setDrawing(true); await wait(300);'
mk 07-lining-up 'startAdjust(); await wait(400);'
mk 08-story 'setStory(true); await wait(400);'
mk 09-card "$CARD"
mk 10-compact-card "setCompact(true); await wait(300); $CARD"
mk 11-setup 'showSetup(); await wait(400);'
mk 12-help 'showHelp(); await wait(400);'
mk 13-job-dialog 'openJobDialog(urgentJob()); await wait(400);'
mk 14-tour 'showTour(); await wait(600);'
mk 15-big-view 'setBigView(true); await wait(500); $("tm-on").click(); await wait(400);'
mk 16-job 'select(`job:${urgentJob().id}`); await wait(400); openItem(currentJob().tasks.find((t) => t.sku)); await wait(1000);'
cp "$dir/04-tm.js" "$dir/17-neo-tm.js"
bad=0
for f in "$dir"/*.js; do
  n=$(basename "$f" .js); size=1440x900; [ "$n" = 17-neo-tm ] && size=1280x760
  r=$(./run.sh "$f" "$size" "$out/$n.png" | grep -o 'QA_EVAL: .*' || echo 'no result')
  echo "$n $r"; echo "$r" | grep -q '"errs":\[\]' || bad=1
done
exit $bad
