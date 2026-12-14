#!/bin/sh
# Test: every item in the Mac menu bar (mac/main.swift pageItem) has an action in the page (main.js MENU), and a few
# of them do what their button does. Prints PASS or FAIL.
cd "$(dirname "$0")"
names=$(/usr/bin/python3 -I -c 'import re,sys; print(",".join(sorted(set(re.findall(r"pageItem\(\"[^\"]*\", \"(\w+)\"", open("../mac/main.swift").read())))))')
cat > "${TMPDIR:-/tmp}/qa-menu-test.js" <<JS
const names = '$names'.split(','), wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
out.missing = names.filter((n) => typeof MENU[n] !== 'function');
// a product whose stage shows two photos (2026-12-02: the newest, S9000008, opens as one photo and the view buttons are off)
const skus = [...(currentJob()?.tasks || []).map((x) => x.sku), ...Catalog.newest.map((p) => p.sku)].filter((s, i, a) => s && a.indexOf(s) === i && pairFor(s).left && pairFor(s).right);
for (const s of skus.slice(0, 12)) { openItem({ sku: s }); await wait(1200); if (box.dataset.mode !== 'single') break; }
menuAction('swipe'); out.swipe = box.dataset.mode === 'swipe'; menuAction('side'); out.side = box.dataset.mode === 'side';
menuAction('draw'); out.drawOn = Ink.on; menuAction('pen2'); out.pen = document.querySelector('#draw-tools .swatch[aria-pressed=true]')?.title === 'Green';
menuAction('draw'); out.drawOff = !Ink.on;
menuAction('help'); out.help = \$('help-dialog').open; \$('help-dialog').close();
menuAction('setup'); out.setup = \$('setup-dialog').open; \$('setup-dialog').close();
return JSON.stringify(out);
JS
r=$(./run.sh "${TMPDIR:-/tmp}/qa-menu-test.js")
echo "$r" | /usr/bin/python3 -I -c '
import sys, json, re
m = re.search(r"QA_EVAL: (\{.*\})", sys.stdin.read())
d = json.loads(m.group(1)) if m else {"missing": ["no result"]}
bad = d["missing"] + [k for k, v in d.items() if v is False]
print("menu: every item has its action and works: " + ("PASS" if not bad else "FAIL %s" % bad))'
