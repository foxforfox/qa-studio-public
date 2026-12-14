#!/bin/sh
# Test: a SKU link a chat can open (2026-11-23). The app answers http://localhost:<port>/S… itself: the product
# opens exactly as with qastudio://, and nothing else is answered (another path, or a request that did not ask for
# localhost by name). Runs a scratch copy of the app in the background on a test port; `qa_show.py link` writes
# the link in the form the real app answers. Prints one PASS / FAIL line per case.
cd "$(dirname "$0")"
PORT=47874; T="${TMPDIR:-/tmp}/qa-studio-link"; mkdir -p "$T"
SKU=$(/usr/bin/python3 -I -c 'import re; m = re.search(r"\"sku\": ?\"(S\d{6,7})\"", (open("../data/todos.json").read() if __import__("os").path.exists("../data/todos.json") else "")); print(m.group(1) if m else "")')
cat > "$T/link.js" <<EOF
for (let i = 0; i < 80 && App.item?.sku !== '$SKU'; i++) await new Promise((r) => setTimeout(r, 250));
return JSON.stringify({ opened: App.item?.sku === '$SKU' });
EOF
QA_LINK_PORT=$PORT ./run.sh "$T/link.js" > "$T/out.txt" 2>&1 &
code=000
for i in $(seq 1 40); do code=$(curl -s -o "$T/page.html" -w '%{http_code}' "http://localhost:$PORT/$SKU"); [ "$code" = 200 ] && break; sleep 0.5; done
other=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/etc/passwd")
spoof=$(curl -s -o /dev/null -w '%{http_code}' -H "Host: example.com" "http://127.0.0.1:$PORT/$SKU")
wait
[ "$code" = 200 ] && grep -q "$SKU is open in QA Studio" "$T/page.html" && r=PASS || r=FAIL
echo "1 the app answers a localhost link to a product: $r"
grep -q '"opened":true' "$T/out.txt" && r=PASS || r=FAIL
echo "2 the product is opened in the app: $r"
[ "$other" = 404 ] && [ "$spoof" = 404 ] && r=PASS || r=FAIL
echo "3 any other path, or a request not made to localhost by name, is refused: $r"
/usr/bin/python3 -I ../qa_show.py link "$SKU" | grep -q "(http://localhost:47873/$SKU)" && r=PASS || r=FAIL
echo "4 qa_show.py link writes the link the app answers: $r"
