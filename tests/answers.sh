#!/bin/sh
# Test: her answer to a card reaches the session that sent it. A card remembers its session; the Stop hook
# hands an unread answer to that session and to no other, once; the prompt hook does the same at her next message;
# a waiting command gets it at once and the card says a session is waiting; the wake hook ends with exit 2 and her
# words. Uses a scratch desk; no app is started. Prints one PASS / FAIL line per case.
cd "$(dirname "$0")/.."
D="${TMPDIR:-/tmp}/qa-studio-answers"; rm -rf "$D"; mkdir -p "$D/desk"
PIC="$HOME/Library/Caches/qa-studio-words-test.png"
/usr/bin/python3 -I -c "
import base64,sys
open(sys.argv[1],'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='))" "$PIC"
sips -z 1200 1200 "$PIC" >/dev/null 2>&1   # big enough to zoom into: qa_show.py refuses a photo under 1000 px (2026-11-23)
tool() { QA_DESK="$D/desk" /usr/bin/python3 -I qa_show.py "$@"; }
show() { CLAUDE_CODE_SESSION_ID="$1" tool show --no-open --no-front --photo "$PIC" --title "$2" | /usr/bin/python3 -I -c "import sys,json; print(json.load(sys.stdin)['id'])"; }
field() { /usr/bin/python3 -I -c "
import json,sys
c = json.load(open(sys.argv[1]))
for k in sys.argv[2].split('.'): c = (c or {}).get(k)
print(c if c is not None else '')" "$D/desk/$1.json" "$2"; }
answer() { /usr/bin/python3 -I -c "
import json,sys,time
p = sys.argv[1]; c = json.load(open(p)); c['answer'] = {'verdict': sys.argv[2], 'note': sys.argv[3], 'at': int(time.time())}
json.dump(c, open(p, 'w'))" "$D/desk/$1.json" "$2" "$3"; }

a=$(show sessA "Review sheet")
[ "$(field "$a" session)" = sessA ] && r=PASS || r=FAIL
echo "1 a card remembers the session that sent it: $r"
answer "$a" needs "left strap is too long"
other=$(echo '{"session_id": "sessB"}' | tool hook)
mine=$(echo '{"session_id": "sessA"}' | tool hook)
[ -z "$other" ] && echo "$mine" | grep -q '"decision": "block"' && echo "$mine" | grep -q "Needs work: left strap is too long" && [ "$(field "$a" answer.read.session)" = sessA ] && r=PASS || r=FAIL
echo "2 the Stop hook hands the answer to that session and to no other: $r"
again=$(echo '{"session_id": "sessA"}' | tool hook)
[ -z "$again" ] && r=PASS || r=FAIL
echo "3 an answer is handed over once: $r"
b=$(show sessA "Second sheet"); answer "$b" good ""
ctx=$(echo '{"session_id": "sessA", "hook_event_name": "UserPromptSubmit"}' | tool inbox)
echo "$ctx" | grep -q '"additionalContext"' && echo "$ctx" | grep -q "Looks good" && [ -z "$(echo '{"session_id": "sessA"}' | tool inbox)" ] && r=PASS || r=FAIL
echo "4 the prompt hook hands it over at her next message: $r"
c=$(show sessA "Third sheet")
( CLAUDE_CODE_SESSION_ID=sessA tool answers --id "$c" --wait 20 > "$D/wait.out" 2>&1; echo $? > "$D/wait.code" ) &
sleep 2; waiting=$(field "$c" listening.session); answer "$c" note "use the other photo"; wait
[ "$waiting" = sessA ] && [ "$(cat "$D/wait.code")" = 0 ] && grep -q "use the other photo" "$D/wait.out" && [ "$(field "$c" answer.read.how)" = wait ] && r=PASS || r=FAIL
echo "5 a waiting command gets the answer at once, and the card said a session was waiting: $r"
d=$(show sessA "Fourth sheet")
( echo "{\"session_id\": \"sessA\", \"tool_input\": {\"command\": \"python3 qa_show.py show --title x\"}, \"tool_response\": {\"stdout\": \"{\\\\\"id\\\\\": \\\\\"$d\\\\\", \\\\\"sent\\\\\": true}\"}}" | QA_AWAIT_SECONDS=20 tool await > /dev/null 2> "$D/wake.err"; echo $? > "$D/wake.code" ) &
sleep 2; answer "$d" needs "hem is uneven"; wait
quiet=$(echo '{"session_id": "sessA", "tool_input": {"command": "ls"}, "tool_response": {"stdout": "x"}}' | tool await 2>&1; echo $?)
[ "$(cat "$D/wake.code")" = 2 ] && grep -q "Needs work: hem is uneven" "$D/wake.err" && [ "$(field "$d" answer.read.how)" = "wake hook" ] && [ "$quiet" = 0 ] && r=PASS || r=FAIL
echo "6 the wake hook ends with exit 2 and her words, and stays silent for other commands: $r"
