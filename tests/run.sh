#!/bin/sh
# QA Studio self-test runner. Runs one test script inside the real app (real photos, read-only)
# against a SCRATCH copy of the jobs file and an empty scratch desk (QA_DESK), so nothing real is
# saved and no real card from Claude pops up; prints the script's result.
#   ./run.sh <test.js> [WxH] [picture.png]      e.g.  ./run.sh layout.js 1440x900 /tmp/qa.png
# The test scripts in this folder return JSON; "errs":[] means no page errors.
# marks.js replaces the two calls that write Finder flags and notes, so real photos are never touched.
# Wakes the display first: a hidden window slows timers to 1 s and stops Differences from running.
cd "$(dirname "$0")"
SCRATCH="${TMPDIR:-/tmp}/qa-studio-test"; mkdir -p "$SCRATCH"
cp ../data/todos.json "$SCRATCH/todos.json" 2>/dev/null || echo '{"lists": []}' > "$SCRATCH/todos.json"   # no data folder yet: start empty
# Her own arrangement of the lists (rows she dragged) stays out of the copy: the tests count rows and orders from a clean start
# (2026-11-20: one product she had moved into To review failed claude.js and move.js).
/usr/bin/python3 -I -c 'import json, sys; p = sys.argv[1]; d = json.load(open(p)); d.pop("desk", None); json.dump(d, open(p, "w"))' "$SCRATCH/todos.json"
[ -n "$KEEP_DESK" ] || rm -rf "$SCRATCH/desk"   # KEEP_DESK=1: keep cards a test put there with qa_show.py
# Setup (the gear) saves into a scratch file the test starts without: the usual folders, never her real settings
rm -f "$SCRATCH/settings.json"
export QA_SETTINGS="$SCRATCH/settings.json" QA_DESK="$SCRATCH/desk" QA_STATE="$SCRATCH/todos.json" QA_SIZE="${2:-1440x900}" QA_SNAPSHOT_WAIT=6 QA_EVAL="$(cat "$1")"
[ -n "$3" ] && export QA_SNAPSHOT="$3"
caffeinate -u -t 130 > /dev/null 2>&1 &
"$HOME/Applications/QA Studio.app/Contents/MacOS/QA Studio" > "$SCRATCH/out.txt" 2>&1 &
pid=$!; ( sleep 120; kill $pid 2>/dev/null ) > /dev/null 2>&1 & limit=$!
{ wait $pid; kill $limit; wait $limit; } 2>/dev/null
grep QA_EVAL "$SCRATCH/out.txt" || { echo "no result (the script threw or ran past 120 s)"; tail -3 "$SCRATCH/out.txt"; }
