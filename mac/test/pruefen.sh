#!/bin/bash
# Startet eine Testkopie der Web-App und den Firebase-Emulator (firebase-tools@14) und ruft anzeige.cjs auf (oder TEST=<Pfad>)
set -euo pipefail
cd "$(dirname "$0")"; rm -rf tmp; mkdir -p tmp/app; T=$PWD/tmp
(cd ../..; tar cf - --exclude=mac --exclude=.git .) | tar xf - -C tmp/app
python3 - <<'P'
import re
c=open('tmp/app/config.js').read(); open('tmp/app/config.js','w').write(c.replace("export default {","export default {\n  emulator: true,"))
h=open('tmp/app/index.html').read(); open('tmp/app/index.html','w').write(h.replace("connect-src 'self'","connect-src 'self' http://127.0.0.1:9099 http://127.0.0.1:8080"))
P
cp ../../firestore.rules tmp/
echo '{"firestore":{"rules":"firestore.rules"},"emulators":{"auth":{"port":9099},"firestore":{"port":8080},"ui":{"enabled":false},"hub":{"port":4400}}}' > tmp/firebase.json
python3 -m http.server 8123 --bind 127.0.0.1 -d tmp/app >/dev/null 2>&1 & W=$!; trap 'kill $W' EXIT
cd tmp; ${FIREBASE:-npx --yes firebase-tools@14} emulators:exec --project mein-dashboard-be046 --only auth,firestore "node ${TEST:-$T/../anzeige.cjs}"
