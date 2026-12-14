#!/bin/sh
# Test: verdicts reach the studio (outbox and sender). Runs of the real app against a SCRATCH Dropbox (QA_DROPBOX), scratch
# jobs, desk and outbox, and a stub studio (python3 http.server on 127.0.0.1) that this script starts. Nothing real is read
# or written, Finder is not asked, and nothing leaves this Mac.
#  1. a verdict writes one exact V1 row per finished photo (newest Output folder only) to the outbox; the request is
#     POST /api/qa/verdicts with "Authorization: Bearer <token>" and {"rows":[…]}; a 503 is retried and then accepted;
#     every row ends up in the sent file; the sidebar says "Sent to Studio ✓"
#  2. after a restart, a row identical to this Mac's newest for the photo is not written; a changed note is
#  3. a photo outside the Dropbox (iCloud) is skipped; a to-do and a product with no finished photo send nothing
#  4. which photos count: Output folder before other finished folders, newest folder, Dropbox only
#  5. a 401 stops the retries, rows keep waiting, one notice
#  6. no token: nothing is sent, rows keep queuing (a last line cut short by a crash is ignored), a calm line and no notice
#  7. a crash between sending and marking: the restart sends the row again, and the studio answers "duplicate"
#  8. batches of at most 200; applied, stale, held and duplicate rows are all done; an invalid one is said once and dropped
#  9. a self-test never reaches the real studio, and never touches the real outbox
# Pass: each line ends in PASS.
cd "$(dirname "$0")"
SCR="${TMPDIR:-/tmp}/qa-studio-test/verdicts"; rm -rf "$SCR"; mkdir -p "$SCR"
APP="$HOME/Applications/QA Studio.app/Contents/MacOS/QA Studio"
REAL_OUTBOX="$HOME/Library/Application Support/io.github.foxforfox.qastudio"
real_before=$(shasum "$REAL_OUTBOX"/outbox.* 2>/dev/null | shasum)
SKU=S2090001
OUT25="AI_BULK/2026/11_NOVEMBER/$SKU Test Lace Top Output"
OLD25="AI_BULK/2026/10_OCTOBER/$SKU Test Lace Top Output"
SIDE="$OUT25/02_side.jpg"; FRONT="$OUT25/01_front.jpg"   # newest first, as the page lists them
TOKEN=tok-test-123
caffeinate -u -t 400 > /dev/null 2>&1 &

# A scratch Dropbox: two finished photos in the newest Output folder, an older delivery, the reference photo, and a
# second product that has only the reference photo.
photos() { # photos <dropbox>
  d="$1"
  mkdir -p "$d/$OUT25" "$d/$OLD25" "$d/AI_BULK/2026/11_NOVEMBER/$SKU Source" "$d/AI_BULK/2026/11_NOVEMBER/S2090002 Other Source"
  printf 'front, new' > "$d/$OUT25/01_front.jpg";   touch -t 202611180800 "$d/$OUT25/01_front.jpg"
  printf 'side, new'  > "$d/$OUT25/02_side.jpg";    touch -t 202611180900 "$d/$OUT25/02_side.jpg"
  printf 'front, old' > "$d/$OLD25/01_front.jpg";   touch -t 202610010900 "$d/$OLD25/01_front.jpg"
  printf 'theirs'     > "$d/AI_BULK/2026/11_NOVEMBER/$SKU Source/${SKU}_0101.jpg"
  printf 'theirs 2'   > "$d/AI_BULK/2026/11_NOVEMBER/S2090002 Other Source/S2090002_0101.jpg"
}
photos "$SCR/dropbox"
mkdir -p "$SCR/icloud/S2090003 Only Icloud Output" "$SCR/desk"; printf 'icloud only' > "$SCR/icloud/S2090003 Only Icloud Output/01_front.jpg"
ICLOUD="$SCR/icloud/S2090003 Only Icloud Output/01_front.jpg"
cat > "$SCR/todos.json" <<'JSON'
{"ui": {}, "lists": [{"id": "j1", "name": "Test job", "due": "", "asap": true, "note": "", "folder": "", "hidden": false, "tasks": [
  {"id": "t1", "text": "Test Lace Top", "sku": "S2090001", "status": "todo", "a": "", "b": ""},
  {"id": "t2", "text": "call the stylist", "sku": "", "status": "todo", "a": "", "b": ""},
  {"id": "t3", "text": "Other", "sku": "S2090002", "status": "todo", "a": "", "b": ""}]}]}
JSON

# ---- the stub studio ----
# Answers each request by the next word in the modes file (200 when it is empty): 200 = results for every row (duplicate for an
# id it has seen, invalid for a row whose sha256 is "bad", else applied / stale / held in turn), 503, 401, or drop = it took
# the rows and the connection went away. Every request is logged: path, Authorization, content type, body, answer.
cat > "$SCR/stub.py" <<'PY'
import http.server, json, os, socket, sys, threading
port_file, log_file, mode_file = sys.argv[1:4]
seen, lock = set(), threading.Lock()
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf-8")
        with lock:
            modes = open(mode_file).read().split() if os.path.exists(mode_file) else []
            mode = modes.pop(0) if modes else "200"
            open(mode_file, "w").write(" ".join(modes))
            try: rows = json.loads(body)["rows"]
            except Exception: rows = []
            results = []
            if mode == "200":
                for i, r in enumerate(rows):
                    o = "duplicate" if r["id"] in seen else "invalid" if r["sha256"] == "bad" else ["applied", "stale", "held"][i % 3]
                    results.append({"id": r["id"], "outcome": o, "applied": 1 if o == "applied" else 0, "stale": 1 if o == "stale" else 0,
                                    **({"reason": "sha256 is not a hash"} if o == "invalid" else {})})
            if mode in ("200", "drop"): seen.update(r["id"] for r in rows)
            open(log_file, "a").write(json.dumps({"path": self.path, "auth": self.headers.get("Authorization"), "ctype": self.headers.get("Content-Type"),
                                                  "mode": mode, "body": body, "outcomes": [x["outcome"] for x in results]}) + "\n")
        if mode == "drop":
            self.connection.shutdown(socket.SHUT_RDWR); self.close_connection = True; return
        data = json.dumps({"results": results} if mode == "200" else {"error": mode}).encode()
        self.send_response({"200": 200, "503": 503, "401": 401}[mode]); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
open(port_file, "w").write(str(srv.server_address[1]))
srv.serve_forever()
PY
/usr/bin/python3 -I "$SCR/stub.py" "$SCR/port" "$SCR/log" "$SCR/modes" &
stub=$!
trap 'kill $stub 2>/dev/null' EXIT
for i in $(seq 1 50); do [ -s "$SCR/port" ] && break; sleep 0.1; done
PORT=$(cat "$SCR/port"); STUB_URL="http://127.0.0.1:$PORT"
: > "$SCR/log"
reqs() { /usr/bin/python3 -I -c '
import json, sys
reqs = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
print(eval(sys.argv[2]))' "$SCR/log" "$1"; }   # reqs '<python expression over the list `reqs`>'

run() { # run <dropbox> <js> [NAME=value | -NAME ...]   prints the script's result; -NAME leaves NAME unset
  d="$1"; js="$2"; shift 2
  cp "$SCR/todos.json" "$SCR/state.json"
  ( export QA_STATE="$SCR/state.json" QA_DESK="$SCR/desk" QA_DROPBOX="$d" QA_OUTBOX="$SCR/outbox.jsonl" QA_STUDIO_URL="$STUB_URL" \
      QA_STUDIO_TOKEN="$TOKEN" QA_STUDIO_RETRY=0.2 QA_DEVICE="Test Mac" QA_SIZE=1200x800 QA_SNAPSHOT_WAIT=4
    for a in "$@"; do case "$a" in -*) unset "${a#-}";; *) export "$a";; esac; done
    export QA_EVAL="$(sed "s|__ICLOUD__|$ICLOUD|" "$js")"
    "$APP" > "$SCR/out.txt" 2>&1 &
    pid=$!; ( sleep 90; kill $pid 2>/dev/null ) > /dev/null 2>&1 & limit=$!
    { wait $pid; kill $limit; wait $limit; } 2>/dev/null )
  sed -n 's/^QA_EVAL: //p' "$SCR/out.txt"
}

# What every script starts with: stand-ins for the two calls that write Finder flags and notes (as marks.js), the wait until
# the scratch Dropbox has been scanned, and `settle`, which waits until the outbox has nothing waiting.
cat > "$SCR/head.js" <<'JS'
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const toasts = [], realToast = toast; window.toast = (t, ms) => { toasts.push(t); return realToast(t, ms); };   // what was said, in order
studioSaid.clear();                     // the page may have said it already while it started: count from here
const w = (ms) => new Promise((r) => setTimeout(r, ms)), realApi = api;
window.api = async (fn, args = {}) => {
  if (fn !== 'mark' && fn !== 'comment') return realApi(fn, args);
  const m = metaOf(args.path), meta = { t: [...(m.t || [])].filter((t) => t !== 'Yellow'), c: m.c };
  if (fn === 'mark') { if (args.on) meta.t.push('Yellow'); return meta; }
  meta.c = args.text || undefined; return { meta, viaFinder: true };
};
const sku = 'S2090001';
for (let i = 0; i < 100 && !(product(sku)?.files.length >= 4); i++) await w(200);
select('job:j1');
const decideOn = async (v) => { openItem({ sku }); decide(v); await w(700); };
const settle = async (ms = 15000) => { const t0 = Date.now(); let s; do { await w(250); s = await realApi('studio'); } while (Date.now() - t0 < ms && s.waiting); await studioSync(); return s; };
JS

# Checks an outbox against rows given as "path|status|note" (note: - for none): every line must be exactly the compact JSON of the
# contract's fields in the contract's order, with a uuid, the device, and the real sha256 and size of the file.
check() { # check <outbox> <dropbox> <row>...
  /usr/bin/python3 -I - "$@" <<'PY'
import hashlib, json, os, re, sys
outbox, dbx, want = sys.argv[1], sys.argv[2], sys.argv[3:]
lines = [l for l in open(outbox, encoding="utf-8").read().split("\n") if l]
if len(lines) != len(want): sys.exit("%d lines, wanted %d:\n%s" % (len(lines), len(want), "\n".join(lines)))
for line, w in zip(lines, want):
    path, status, note = w.split("|", 2)
    data = open(os.path.join(dbx, path), "rb").read()
    row = json.loads(line)
    if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", row.get("at", "")): sys.exit("bad at: " + line)
    if not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", row.get("id", "")): sys.exit("bad id: " + line)
    exp = {"v": 1, "id": row["id"], "at": row["at"], "sku": re.search(r"S\d{6,7}", path).group(0), "path": path, "sha256": hashlib.sha256(data).hexdigest(),
           "bytes": len(data), "status": status, "note": None if note == "-" else note, "device": "Test Mac"}
    if line != json.dumps(exp, separators=(",", ":"), ensure_ascii=False): sys.exit("wrong row:\n%s\nwanted:\n%s" % (line, json.dumps(exp, separators=(",", ":"), ensure_ascii=False)))
print("ok")
PY
}
# Every request: the right path, header and body (exactly {"rows":[<the outbox lines>]}), at most 200 rows. Then the sent file.
requests_ok() { # requests_ok <outbox>
  /usr/bin/python3 -I - "$SCR/log" "$1" "$TOKEN" <<'PY'
import json, sys
log, outbox, token = sys.argv[1:4]
lines = {json.loads(l)["id"]: l for l in open(outbox, encoding="utf-8").read().split("\n") if l}
for r in (json.loads(l) for l in open(log) if l.strip()):
    rows = json.loads(r["body"])["rows"]
    if r["path"] != "/api/qa/verdicts" or r["auth"] != "Bearer " + token or r["ctype"] != "application/json": sys.exit("bad request head: %s" % {k: r[k] for k in ("path", "auth", "ctype")})
    if not 0 < len(rows) <= 200: sys.exit("%d rows in a request" % len(rows))
    if r["body"] != '{"rows":[' + ",".join(lines[x["id"]] for x in rows) + "]}": sys.exit("body is not exactly the outbox lines:\n" + r["body"][:600])
print("ok")
PY
}
sent_all() { # sent_all <outbox>: the sent file holds exactly the outbox's ids
  [ "$(sed -n 's/.*"id":"\([^"]*\)".*/\1/p' "$1" | sort)" = "$(sort "${1%.jsonl}.sent")" ] && echo ok || echo "sent file differs"; }
seed() { # seed <outbox> <count> [bad]: rows by hand (as an earlier run would have left them); the last one has sha256 "bad"
  /usr/bin/python3 -I - "$@" <<'PY'
import hashlib, json, sys, uuid
path, n = sys.argv[1], int(sys.argv[2])
with open(path, "a", encoding="utf-8") as f:
    for i in range(n):
        sha = "bad" if len(sys.argv) > 3 and i == n - 1 else hashlib.sha256(str(i).encode()).hexdigest()
        f.write(json.dumps({"v": 1, "id": str(uuid.uuid4()), "at": "2026-11-18T19:04:11Z", "sku": "S2090001", "path": "AI_BULK/x/S2090001 Output/%d.jpg" % i,
                            "sha256": sha, "bytes": 10, "status": "good", "note": None, "device": "Test Mac"}, separators=(",", ":")) + "\n")
PY
}

# ---- 1. exact rows, the request, a 503 retried ----
printf '503' > "$SCR/modes"
{ cat "$SCR/head.js"; cat <<'JS'
out.photos = verdictPhotos(sku).map((f) => f.p.slice(Catalog.roots.dbx.length + 1)).join('|');
await decideOn('good');                 // good
await decideOn('good');                 // pressed again: back to "to check"
await decideOn('needs');                // needs work
const side = verdictPhotos(sku)[0].p;
await setNote(side, 'sleeve "seam" looks off, café'); await w(700);   // her note, written after the verdict
recordVerdict(findTask('t1')); await w(700);                           // nothing changed: nothing is written
const s = await settle();
out.studio = [s.waiting, s.state, $('studio-state').textContent];
out.errs = errs;
return JSON.stringify(out);
JS
} > "$SCR/1.js"
r=$(run "$SCR/dropbox" "$SCR/1.js")
NOTE='sleeve "seam" looks off, café'
c=$(check "$SCR/outbox.jsonl" "$SCR/dropbox" "$SIDE|good|-" "$FRONT|good|-" "$SIDE|todo|-" "$FRONT|todo|-" "$SIDE|needs|-" "$FRONT|needs|-" "$SIDE|needs|$NOTE" 2>&1)
q=$(requests_ok "$SCR/outbox.jsonl" 2>&1)
retried=$(reqs 'reqs[0]["mode"] == "503" and reqs[1]["mode"] == "200" and reqs[1]["body"] == reqs[0]["body"] and len(json.loads(reqs[0]["body"])["rows"]) == 2')
sent=$(sent_all "$SCR/outbox.jsonl")
case "$r" in *'"photos":"'"$SIDE|$FRONT"'"'*'"studio":[0,"idle","Sent to Studio ✓"]'*'"errs":[]'*)
  [ "$c" = ok ] && [ "$q" = ok ] && [ "$retried" = True ] && [ "$sent" = ok ] && echo "1 exact rows, exact request with the bearer token, 503 retried then sent: PASS" || echo "1 rows or request: FAIL ($c) ($q) ($retried) ($sent)";;
  *) echo "1 rows: FAIL (page said: $r)";; esac

# ---- 2. after a restart ----
{ cat "$SCR/head.js"; cat <<'JS'
const t = findTask('t1'); t.status = 'needs';
recordVerdict(t);                       // front: "needs, no note" is already this Mac's newest row. side: its note is gone here, so that is new
const s = await settle();
out.waiting = s.waiting;
out.errs = errs;
return JSON.stringify(out);
JS
} > "$SCR/2.js"
n1=$(reqs 'len(reqs)')
r=$(run "$SCR/dropbox" "$SCR/2.js")
c=$(check "$SCR/outbox.jsonl" "$SCR/dropbox" "$SIDE|good|-" "$FRONT|good|-" "$SIDE|todo|-" "$FRONT|todo|-" "$SIDE|needs|-" "$FRONT|needs|-" "$SIDE|needs|$NOTE" "$SIDE|needs|-" 2>&1)
[ "$c" = ok ] && [ "$(reqs 'len(reqs)')" = "$((n1 + 1))" ] && [ "$(reqs 'len(json.loads(reqs[-1]["body"])["rows"])')" = 1 ] && [ "$(sent_all "$SCR/outbox.jsonl")" = ok ] \
  && echo "2 a repeat of this Mac's newest row is skipped across a restart, a change is not: PASS" || echo "2 restart: FAIL ($c) ($r)"

# ---- 3 and 4. photos outside the Dropbox, and which photos count ----
{ cat "$SCR/head.js"; cat <<'JS'
const skipped = await realApi('verdicts', { rows: [{ sku: 'S2090003', path: '__ICLOUD__', status: 'good', note: null }] });
out.icloud = [skipped.queued, skipped.outside, skipped.failed].join(',');
const before = (await realApi('studio')).waiting;
recordVerdict(findTask('t2')); recordVerdict(findTask('t3')); await w(600);    // a to-do; a product with only the reference photo
out.quiet = (await realApi('studio')).waiting === before;
// which photos count, on a made-up catalogue
const f = (p, m) => ({ p, m });
buildCatalog({ scanned: 1, sig: 'x', body: { roots: [{ path: '/d' }, { path: '/i' }], dirs: [], files: [
  f('/d/AI_BULK/2026/11_NOVEMBER/S2090009 Fab Output/a.jpg', 200),
  f('/d/AI_BULK/2026/10_OCTOBER/S2090009 Fab Output/b.jpg', 100),
  f('/d/AI_BULK/2026/11_NOVEMBER/S2090009 AI/generated/c.jpg', 300),   // finished, but not in an Output folder
  f('/i/Winter Drop/S2090009 Fab Output/d.jpg', 400),                       // iCloud
  f('/d/AI_BULK/2026/11_NOVEMBER/S2090010 AI/generated/x.jpg', 5),
  f('/d/AI_BULK/2026/11_NOVEMBER/S2090010 AI/generated/y.jpg', 6),
  f('/d/AI_BULK/2026/11_NOVEMBER/S2090010 AI/completed/z.jpg', 1),     // another folder, older
  f('/i/Winter Drop/S2090011 Only Output/p.jpg', 7)] } });
const names = (s) => verdictPhotos(s).map((x) => base(x.p)).join(',');
out.rules = [names('S2090009'), names('S2090010'), names('S2090011')];
out.errs = errs;
return JSON.stringify(out);
JS
} > "$SCR/3.js"
n1=$(reqs 'len(reqs)')
r=$(run "$SCR/dropbox" "$SCR/3.js")
c=$(check "$SCR/outbox.jsonl" "$SCR/dropbox" "$SIDE|good|-" "$FRONT|good|-" "$SIDE|todo|-" "$FRONT|todo|-" "$SIDE|needs|-" "$FRONT|needs|-" "$SIDE|needs|$NOTE" "$SIDE|needs|-" 2>&1)
case "$r" in *'"icloud":"0,1,0"'*'"quiet":true'*) [ "$c" = ok ] && [ "$(reqs 'len(reqs)')" = "$n1" ] && echo "3 iCloud photo skipped, to-do and no-photo product send nothing: PASS" || echo "3 outbox changed: FAIL ($c)";;
  *) echo "3 outside the Dropbox / no photos: FAIL ($r)";; esac
case "$r" in *'"rules":["a.jpg","y.jpg,x.jpg",""]'*'"errs":[]'*) echo "4 Output folder first, newest folder, Dropbox only: PASS";; *) echo "4 which photos: FAIL ($r)";; esac

# ---- 5. a 401 stops the retries ----
{ cat "$SCR/head.js"; cat <<'JS'
await w(3000);                          // far longer than the 0.2 s retry: a retry would show as more requests
await studioSync(); await studioSync();
out.line = $('studio-state').textContent;
out.warn = $('studio-state').classList.contains('warn');
out.notices = toasts.filter((t) => t.startsWith('Studio token missing or not accepted')).length;
out.errs = errs;
return JSON.stringify(out);
JS
} > "$SCR/5.js"
: > "$SCR/log"; printf '401' > "$SCR/modes"; seed "$SCR/o5.jsonl" 1
r=$(run "$SCR/dropbox" "$SCR/5.js" QA_OUTBOX="$SCR/o5.jsonl")
case "$r" in *'"line":"1 waiting · token not accepted"'*'"warn":true'*'"notices":1'*'"errs":[]'*)
  [ "$(reqs 'len(reqs)')" = 1 ] && [ ! -e "$SCR/o5.sent" ] && echo "5 a 401 stops the retries, the row keeps waiting, one notice: PASS" || echo "5 401: FAIL ($(reqs 'len(reqs)') requests) ($r)";;
  *) echo "5 401: FAIL ($r)";; esac

# ---- 6. no token ----
{ cat "$SCR/head.js"; cat <<'JS'
await w(1500);
await studioSync();
out.line1 = $('studio-state').textContent;
out.notices = toasts.filter((t) => t.startsWith('Studio token missing or not accepted')).length;
await decideOn('good');                 // two more rows queue
await studioSync();
out.line2 = $('studio-state').textContent;
out.noticesAfter = toasts.filter((t) => t.startsWith('Studio token missing or not accepted')).length;   // still one: said once per launch
out.errs = errs;
return JSON.stringify(out);
JS
} > "$SCR/6.js"
: > "$SCR/log"; seed "$SCR/o6.jsonl" 1; printf '{"v":1,"id":"cut-short' >> "$SCR/o6.jsonl"   # the last line was cut short by a crash
r=$(run "$SCR/dropbox" "$SCR/6.js" QA_OUTBOX="$SCR/o6.jsonl" QA_STUDIO_TOKEN=)
torn=$(/usr/bin/python3 -I -c '
import json, sys
L = open(sys.argv[1], encoding="utf-8").read().split("\n")
ok = len(L) == 5 and L[-1] == "" and L[1] == "{\"v\":1,\"id\":\"cut-short"
rows = [json.loads(l) for l in (L[0], L[2], L[3])]
print(ok and all(r["v"] == 1 and r["device"] == "Test Mac" for r in rows))' "$SCR/o6.jsonl")
case "$r" in *'"line1":"1 saved for the studio"'*'"notices":0'*'"line2":"3 saved for the studio"'*'"noticesAfter":0'*'"errs":[]'*)
  [ "$(reqs 'len(reqs)')" = 0 ] && [ "$torn" = True ] && [ ! -e "$SCR/o6.sent" ] && echo "6 no token: nothing sent, rows keep queuing, a calm line and no notice: PASS" || echo "6 no token: FAIL ($(reqs 'len(reqs)') requests) ($torn)";;
  *) echo "6 no token: FAIL ($r)";; esac

# ---- 7. a crash between sending and marking ----
{ cat "$SCR/head.js"; cat <<'JS'
await w(2500);                          // the stub takes every request and drops the connection: the rows are sent, never marked
const s = await realApi('studio');
out.waiting = s.waiting;
out.errs = errs;
return JSON.stringify(out);
JS
} > "$SCR/7a.js"
{ cat "$SCR/head.js"; cat <<'JS'
const s = await settle();
out.waiting = s.waiting;
out.errs = errs;
return JSON.stringify(out);
JS
} > "$SCR/7b.js"
: > "$SCR/log"; seed "$SCR/o7.jsonl" 2
/usr/bin/python3 -I -c 'print(" ".join(["drop"] * 100))' > "$SCR/modes"
r1=$(run "$SCR/dropbox" "$SCR/7a.js" QA_OUTBOX="$SCR/o7.jsonl")
dropped=$(reqs 'len(reqs) >= 2 and all(r["mode"] == "drop" and r["body"] == reqs[0]["body"] for r in reqs)')
first=$(reqs 'len(reqs)')
: > "$SCR/modes"                        # the studio answers again
r2=$(run "$SCR/dropbox" "$SCR/7b.js" QA_OUTBOX="$SCR/o7.jsonl")
case "$r1,$r2" in *'"waiting":2'*'"errs":[]'*'"waiting":0'*'"errs":[]'*)
  [ "$dropped" = True ] && [ "$(reqs 'reqs[-1]["outcomes"]')" = "['duplicate', 'duplicate']" ] && [ "$(reqs 'reqs[-1]["body"] == reqs[0]["body"]')" = True ] && [ "$(sent_all "$SCR/o7.jsonl")" = ok ] \
    && echo "7 sent but not marked: the restart sends again, the studio says duplicate, then marked: PASS" || echo "7 crash: FAIL ($dropped) ($(reqs '[r["outcomes"] for r in reqs][-1]')) ($(sent_all "$SCR/o7.jsonl"))";;
  *) echo "7 crash: FAIL ($r1) ($r2)";; esac

# ---- 8. batches, every outcome done, an invalid row dropped ----
: > "$SCR/log"; : > "$SCR/modes"; seed "$SCR/o8.jsonl" 450 bad
r=$(run "$SCR/dropbox" "$SCR/7b.js" QA_OUTBOX="$SCR/o8.jsonl")
refused=$(grep -c "QA_STUDIO: the studio refused row .*sha256 is not a hash" "$SCR/out.txt")
case "$r" in *'"waiting":0'*'"errs":[]'*)
  [ "$(reqs '[len(json.loads(r["body"])["rows"]) for r in reqs]')" = "[200, 200, 50]" ] && [ "$(requests_ok "$SCR/o8.jsonl")" = ok ] && [ "$(sent_all "$SCR/o8.jsonl")" = ok ] \
    && [ "$(reqs 'sorted(set(o for r in reqs for o in r["outcomes"]))')" = "['applied', 'held', 'invalid', 'stale']" ] && [ "$refused" = 1 ] \
    && echo "8 batches of 200, every outcome done, the invalid row said once and dropped: PASS" || echo "8 batches: FAIL ($(reqs '[len(json.loads(r["body"])["rows"]) for r in reqs]')) ($refused)";;
  *) echo "8 batches: FAIL ($r)";; esac

# ---- 9. a self-test never reaches the real studio or the real outbox ----
: > "$SCR/log"; seed "$SCR/o9.jsonl" 1
{ cat "$SCR/head.js"; cat <<'JS'
await w(2500);
await studioSync();
out.line = $('studio-state').textContent;
out.errs = errs;
return JSON.stringify(out);
JS
} > "$SCR/9.js"
r1=$(run "$SCR/dropbox" "$SCR/9.js" QA_OUTBOX="$SCR/o9.jsonl" QA_STUDIO_URL=https://studio.example.com)   # the real address is refused
r2=$(run "$SCR/dropbox" "$SCR/9.js" QA_OUTBOX="$SCR/o9.jsonl" -QA_STUDIO_URL)                                           # no address: nothing to send to
r3=$(run "$SCR/dropbox" "$SCR/1.js" -QA_OUTBOX)                                                                           # no outbox: verdicts are not even written (the requests count and the real outbox below show it)
real_after=$(shasum "$REAL_OUTBOX"/outbox.* 2>/dev/null | shasum)
case "$r1,$r2" in *'"line":"1 waiting · not connected"'*'"line":"1 waiting · not connected"'*)
  [ "$(reqs 'len(reqs)')" = 0 ] && [ ! -e "$SCR/o9.sent" ] && [ "$real_before" = "$real_after" ] \
    && echo "9 a self-test never reaches the real studio or the real outbox: PASS" || echo "9 isolation: FAIL";;
  *) echo "9 isolation: FAIL ($r1) ($r2)";; esac
