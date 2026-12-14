#!/bin/sh
# Publishes this version of QA Studio to both Macs: builds the app here, runs every test, and only if all
# pass writes release.json (the page's stamp + the level of the Mac side (mac/Update.swift apiLevel) it needs). The app on the other
# Mac then offers "Reload" (page changed) or "Update" (the Mac side changed: it rebuilds itself) by itself.
# Run it after any change that should reach the reviewer; never write release.json by hand.
set -e
cd "$(dirname "$0")"
./build.sh
tests/all.sh
/usr/bin/python3 -I - <<'PY'
import hashlib, json, os, re, time
files = sorted(f for f in os.listdir('web') if not f.startswith('.'))
text = ''.join(f + '\n' + hashlib.sha256(open(os.path.join('web', f), 'rb').read()).hexdigest() + '\n' for f in files)
api = int(re.search(r'^let apiLevel = (\d+)', open('mac/Update.swift').read(), re.M).group(1))
json.dump({'api': api, 'web': hashlib.sha256(text.encode()).hexdigest()[:16], 'at': time.strftime('%Y-%m-%d %H:%M')}, open('release.json', 'w'))
print('released', open('release.json').read())
PY
