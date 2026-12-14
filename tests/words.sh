#!/bin/sh
# Test: how a card must be written (2026-11-20). qa_show.py refuses a block of text, a card that names a
# problem without saying where to look, and a point that is not "Where: what"; a card written as points is
# saved with them. Uses a scratch desk; no app is started. Prints one PASS / FAIL line per case.
cd "$(dirname "$0")/.."
D="${TMPDIR:-/tmp}/qa-studio-words"; rm -rf "$D"; mkdir -p "$D/desk" "$HOME/.cache" 2>/dev/null
PIC="$HOME/Library/Caches/qa-studio-words-test.png"
/usr/bin/python3 -I -c "
import base64,sys
open(sys.argv[1],'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='))" "$PIC"
sips -z 1200 1200 "$PIC" >/dev/null 2>&1   # big enough to zoom into: qa_show.py refuses a photo under 1000 px (2026-11-23)
show() { QA_DESK="$D/desk" /usr/bin/python3 -I qa_show.py show --no-open --no-front --photo "$PIC" "$@" 2>&1; }
case1=$(show --title "Sheet" --text "$(printf 'x%.0s' $(seq 1 141))"); echo "$case1" | grep -q "characters" && r=PASS || r=FAIL
echo "1 a text over 140 characters is refused, with how to write it: $r"
case2=$(show --title "Back view fixed" --text "Have a look."); echo "$case2" | grep -q "no --point" && r=PASS || r=FAIL
echo "2 a card that names a fix without a point is refused: $r"
case3=$(show --title "Sheet" --point "the lacing on the left side of the shorts is wrong"); echo "$case3" | grep -q "does not say where" && r=PASS || r=FAIL
echo "3 a point without \"Where: what\" is refused: $r"
case4=$(show --title "Sheet" --point "Left hip: $(printf 'y%.0s' $(seq 1 120))"); echo "$case4" | grep -q "characters" && r=PASS || r=FAIL
echo "4 a point over 110 characters is refused: $r"
case5=$(show --title "Back view fixed" --point "Left hip lacing: now one X per pair of grommets" --point "Right cuff: studs 3 x 3, same size" --text "Photo 2 is the zoom")
id=$(echo "$case5" | /usr/bin/python3 -I -c "import sys,json; print(json.load(sys.stdin)['id'])" 2>/dev/null)
/usr/bin/python3 -I -c "
import json,sys
c=json.load(open(sys.argv[1]))
sys.exit(0 if c['points']==['Left hip lacing: now one X per pair of grommets','Right cuff: studs 3 x 3, same size'] and c['text']=='Photo 2 is the zoom' else 1)" "$D/desk/$id.json" 2>/dev/null && r=PASS || r=FAIL
echo "5 a card written as points is saved with them: $r"
case6=$(show --title "Review sheet"); echo "$case6" | grep -q '"sent": true' && r=PASS || r=FAIL
echo "6 a plain look-at-this card needs no point: $r"
[ "$(ls "$D/desk" | grep -c json)" = 2 ] && r=PASS || r=FAIL
echo "7 a refused card leaves nothing on the desk: $r"
SMALL="$HOME/Library/Caches/qa-studio-words-small.png"; cp "$PIC" "$SMALL"; sips -z 600 600 "$SMALL" >/dev/null 2>&1
case8=$(QA_DESK="$D/desk" /usr/bin/python3 -I qa_show.py show --no-open --no-front --photo "$SMALL" --title "Look" 2>&1); echo "$case8" | grep -q "too small to zoom" && r=PASS || r=FAIL
echo "8 a photo under 1000 px is refused: $r"
BOARD="$HOME/Library/Caches/qa-studio-words-review sheet.png"; cp "$PIC" "$BOARD"
case9=$(QA_DESK="$D/desk" /usr/bin/python3 -I qa_show.py show --no-open --no-front --photo "$BOARD" --title "Look" 2>&1); echo "$case9" | grep -q "board of several photos" && [ "$(ls "$D/desk" | grep -c json)" = 2 ] && r=PASS || r=FAIL
echo "9 a board is refused and leaves nothing on the desk: $r"
rm -f "$SMALL" "$BOARD"
rm -f "$PIC"
