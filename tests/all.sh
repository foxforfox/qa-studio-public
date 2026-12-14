#!/bin/sh
# Runs every QA Studio test against the app as it is built on this Mac. Exit 0 only if all pass.
# A page test passes when it returns a result with "errs":[] and no value that is false, except the ones
# listed in EXPECT_FALSE (values that are meant to be false).
cd "$(dirname "$0")"
EXPECT_FALSE="bigOff popAfter"
bad=0
for t in layout marks rules desk guards draw more claude flip brief folder move dock now reply thread alias panes poses setup tour keys head motion tidy pop; do
  out=$(./run.sh $t.js)
  if echo "$out" | EXPECT_FALSE="$EXPECT_FALSE" /usr/bin/python3 -I -c '
import sys, json, re, os
m = re.search(r"QA_EVAL: (\{.*\})", sys.stdin.read())
if not m: sys.exit("no result")
d = json.loads(m.group(1)); ok = set(os.environ["EXPECT_FALSE"].split())
wrong = [k for k, v in d.items() if v is False and k not in ok]
errs = d.get("errs")
if errs or wrong: sys.exit("errs %s, false %s" % (errs, wrong))
'; then echo "$t: PASS"; else echo "$t: FAIL"; bad=1; fi
done
for s in state verdicts words versions link answers menu; do out=$(./$s.sh); echo "$out"; echo "$out" | grep -q FAIL && bad=1; done
exit $bad
