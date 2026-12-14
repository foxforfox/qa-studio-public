#!/bin/sh
# Test: the jobs file is never lost. Three runs of the real app against scratch files:
#  1. an unreadable jobs file (not JSON)  -> the app shows no jobs, says so, and the file stays byte-identical
#  2. the file changes on disk while the app is open (the other Mac) -> the app takes the change in within ~4 s
#  3. a save makes today's backup in backups/
#  4. a card from Claude whose photo is not on this Mac yet -> the stage says so, then shows it once the file arrives
#  5. a qastudio:// link starts the app on that product (skipped while QA Studio is open: the link would go to that window)
# Pass: each line ends in PASS (or SKIPPED).
cd "$(dirname "$0")"
SCR="${TMPDIR:-/tmp}/qa-studio-test/state"; rm -rf "$SCR"; mkdir -p "$SCR"
APP="$HOME/Applications/QA Studio.app/Contents/MacOS/QA Studio"
run() { # run <state file> <wait> <js>   prints the script's result
  QA_STATE="$1" QA_DESK="$SCR/desk" QA_SIZE=1200x800 QA_SNAPSHOT_WAIT="$2" QA_EVAL="$3" "$APP" 2>&1 | sed -n 's/^QA_EVAL: //p'
}
caffeinate -u -t 60 > /dev/null 2>&1 &

printf '{"lists": [ {"name": "half a fi' > "$SCR/bad.json"; before=$(shasum < "$SCR/bad.json")
r=$(run "$SCR/bad.json" 4 'const n = jobs().length; jobs().push(newJob({ name: "x" })); save(); await new Promise((d) => setTimeout(d, 900)); return [n, !!readOnly, $("save-state").textContent.includes("Nothing is being saved")].join(",")')
[ "$r" = "0,true,true" ] && [ "$before" = "$(shasum < "$SCR/bad.json")" ] && echo "1 unreadable file left alone: PASS" || echo "1 unreadable file: FAIL ($r)"

{ cp ../data/todos.json "$SCR/live.json" 2>/dev/null || echo '{"lists": []}' > "$SCR/live.json"; }
( sleep 7; /usr/bin/python3 -I -c '
import json,sys
p=sys.argv[1]; d=json.load(open(p)); d["lists"][0]["name"]="Renamed On The Other Mac"; json.dump(d,open(p,"w"))' "$SCR/live.json" ) &
r=$(run "$SCR/live.json" 4 'await new Promise((d) => setTimeout(d, 8000)); return [jobs()[0].name, $("jobs").textContent.includes("Renamed On The Other Mac")].join(",")')
[ "$r" = "Renamed On The Other Mac,true" ] && echo "2 change from the other Mac taken in: PASS" || echo "2 change from the other Mac: FAIL ($r)"

r=$(run "$SCR/live.json" 4 'jobs()[0].note = "saved by the test"; save(); await new Promise((d) => setTimeout(d, 900)); return "saved"')
ls "$SCR/backups" 2>/dev/null | grep -q "^todos $(date +%Y-%m-%d).json$" && grep -q "saved by the test" "$SCR/live.json" && ! grep -q "saved by the test" "$SCR/backups/"* && echo "3 daily backup before saving: PASS" || echo "3 backup: FAIL ($r)"

mkdir -p "$SCR/desk" "$HOME/Library/Caches/qa-studio-test"; late="$HOME/Library/Caches/qa-studio-test/late photo.png"; rm -f "$late"
src="$(cd "$(dirname "$0")/.." && pwd)/icon/QAStudio.png"   # any photo over 400 px wide
QA_DESK="$SCR/desk" /usr/bin/python3 -I -c '
import json,sys,time
json.dump({"id":"late1","at":int(time.time()),"kind":"show","title":"Late photo","right":sys.argv[2],"front":False}, open(sys.argv[1]+"/late1.json","w"))' "$SCR/desk" "$late"
( sleep 12; cp "$src" "$late" ) &
r=$(run "$SCR/live.json" 4 'const w = (ms) => new Promise((d) => setTimeout(d, ms)); select("review", { cardId: "late1" }); await w(4000); const before = box.querySelector(".cmp-label").textContent.includes("not on this Mac yet"); await w(12000); const img = box.querySelector("img[data-path]"); return [before, img.naturalWidth > 400, !box.querySelector(".cmp-label").textContent.includes("not on this Mac")].join(",")')
[ "$r" = "true,true,true" ] && echo "4 photo that arrives late shows up: PASS" || echo "4 late photo: FAIL ($r)"
rm -rf "$HOME/Library/Caches/qa-studio-test"

if pgrep -f "QA Studio.app/Contents/MacOS/QA Studio" > /dev/null; then echo "5 link starts the app on the product: SKIPPED (QA Studio is open)"; else
  sku=$(/usr/bin/python3 -I -c 'import json,sys; print(next(t["sku"] for l in json.load(open(sys.argv[1]))["lists"] for t in l["tasks"] if t.get("sku")))' "$SCR/live.json")
  open -W --stdout "$SCR/link.txt" --env QA_STATE="$SCR/live.json" --env QA_DESK="$SCR/desk" --env QA_SIZE=1200x800 --env QA_SNAPSHOT_WAIT=5 \
    --env QA_EVAL='return [App.item && App.item.sku, selKey(), !!Pair.left || !!Pair.right].join(",")' -a "$HOME/Applications/QA Studio.app" "qastudio://$sku"
  r=$(sed -n 's/^QA_EVAL: //p' "$SCR/link.txt")
  [ "$r" = "$sku,said,true" ] && echo "5 link starts the app on the product: PASS" || echo "5 link: FAIL ($r)"
fi
