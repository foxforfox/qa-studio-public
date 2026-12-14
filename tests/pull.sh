#!/bin/sh
# Real-mouse test of pulling a product out of the window (the brief, web/brief.js): starts a scratch copy of the
# app and a small green drop window, presses on the first product row with real mouse events, drags it onto the
# drop window and checks that the brief's line of text (ending in the file's path) arrived there. It moves the real pointer for about 3 seconds, so it is
# NOT part of all.sh: run it by hand, with nobody using the Mac. Needs Accessibility permission for the shell
# (System Settings > Privacy & Security > Accessibility). It only sends mouse events when the scratch app's window
# is where it expects, so a click never lands on something else.
cd "$(dirname "$0")"
pgrep -f 'QA Studio.app/Contents/MacOS/QA Studio' > /dev/null && { echo "pull: SKIPPED (QA Studio is open; quit it first)"; exit 0; }
BIN="${TMPDIR:-/tmp}/qa-studio-pull"; SCR="${TMPDIR:-/tmp}/qa-studio-test"; mkdir -p "$BIN" "$SCR"
for f in drag drop win; do swiftc -O -o "$BIN/$f" "pull/$f.swift" 2>/dev/null || { echo "pull: FAIL (could not build $f)"; exit 1; }; done
{ cp ../data/todos.json "$SCR/todos.json" 2>/dev/null || echo '{"lists": []}' > "$SCR/todos.json"; }; rm -rf "$SCR/desk" "$SCR/briefs"
"$BIN/drop" > "$SCR/drop.out" 2>&1 &
QA_FRONT=1 QA_DESK="$SCR/desk" QA_STATE="$SCR/todos.json" QA_SIZE=1000x700 QA_SNAPSHOT_WAIT=40 QA_EVAL="$(cat pull/row.js)" \
  "$HOME/Applications/QA Studio.app/Contents/MacOS/QA Studio" > "$SCR/pull.out" 2>&1 &
for i in $(seq 1 25); do grep -aq QA_EVAL "$SCR/pull.out" 2>/dev/null && grep -q READY "$SCR/drop.out" 2>/dev/null && break; sleep 1; done
# the row's place on screen = the window's corner + the title bar + the row's place in the page
read -r _ WX WY WW WH <<W
$("$BIN/win" | head -1)
W
RX=$(grep -a QA_EVAL "$SCR/pull.out" | sed -E 's/.*"x":([0-9]+).*/\1/'); RY=$(grep -a QA_EVAL "$SCR/pull.out" | sed -E 's/.*"y":([0-9]+).*/\1/')
if [ -n "$WX" ] && [ "$WW" = 1000 ] && [ -n "$RX" ] && [ "$WX" -gt 300 ]; then
  "$BIN/drag" $((WX + RX)) $((WY + WH - 700 + RY)) 150 180 > /dev/null; sleep 2
else echo "pull: FAIL (the scratch window is not where expected: $WX $WY $WW $WH; no mouse events were sent)"; pkill -f "$BIN/drop"; exit 1; fi
pkill -f "$BIN/drop" 2>/dev/null
if grep -q '^DROP: .*/briefs/.* - QA brief.md$' "$SCR/drop.out" && grep -aq 'QA_PULL: ended, taken' "$SCR/pull.out"; then echo "pull: PASS ($(grep '^DROP' "$SCR/drop.out" | sed 's|.*/||'))"
else echo "pull: FAIL"; cat "$SCR/drop.out"; grep -a QA_PULL "$SCR/pull.out"; exit 1; fi
