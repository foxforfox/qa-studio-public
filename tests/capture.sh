#!/bin/sh
# A real picture of a test window, as the screen composites it (2026-11-24, for drawing faults such as ghost lines that
# QA_SNAPSHOT cannot show: WKWebView's snapshot paints the page afresh, so stale pixels never appear in it).
#   ./capture.sh <test.js> [WxH] <out.png> [seconds]
# Runs the test like run.sh (the window stays behind the others), waits <seconds> (default 14), then captures that
# window alone with screencapture -l. The test must hold still long enough (e.g. end with `await wait(16000)`).
cd "$(dirname "$0")"
size="${2:-1440x900}"; out="${3:?out.png}"; after="${4:-14}"
bin="${TMPDIR:-/tmp}/qa-winid"
[ -x "$bin" ] || swiftc -O winid.swift -o "$bin" || exit 1
( ./run.sh "$1" "$size" > "${TMPDIR:-/tmp}/qa-capture-run.txt" 2>&1 & )
sleep "$after"
pid=$(pgrep -n -f "QA Studio.app/Contents/MacOS/QA Studio")
wid=$("$bin" "$pid" | awk '$3==0 && $4>800 {print $1; exit}')
[ -n "$wid" ] || { echo "no test window found"; exit 1; }
screencapture -x -o -l"$wid" "$out" && echo "captured window $wid -> $out"
