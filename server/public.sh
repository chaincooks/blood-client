#!/bin/bash
# vercel.json in the top folder stops a push from replacing the live site.
# Makes target/public, the folder that's deployed: the site, and its two services: the compiler and the agent check.
set -euo pipefail
cd "$(dirname "$0")/.."; P=target/public
find "$P" -mindepth 1 -maxdepth 1 ! -name .vercel ! -name node_modules -exec rm -rf {} +
mkdir -p "$P/public/programs" "$P/api" "$P/server" "$P/site"
for f in avatar.png build.html build.js chain.js check.js core.js examples.json index.html inspect.wasm lab.js leash.js mark.svg og.png programs.json style.css token.js wallet-og.png wallet.css wallet.html wallet.js wallet.json; do command cp -f "site/$f" "$P/public/$f"; done
command cp -f site/programs/*.so "$P/public/programs/"
command cp -f server/api/build.js server/api/mcp.js server/api/agent.js "$P/api/"
command cp -f server/agent.mjs server/penny.mjs "$P/server/"
command cp -f site/chain.js site/leash.js site/wallet.json site/token.js site/lab.js site/inspect.wasm "$P/site/"
command cp -f server/package.json "$P/package.json"
python3 - "$P/vercel.json" <<'PY'
import json, sys
c = json.load(open('site/vercel.json')); c['functions'] = {'api/build.js': {'maxDuration': 60}, 'api/mcp.js': {'maxDuration': 60, 'includeFiles': 'site/**'}, 'api/agent.js': {'maxDuration': 60, 'includeFiles': 'site/**'}}; c['rewrites'] = [{'source': '/mcp', 'destination': '/api/mcp'}]; c['outputDirectory'] = 'public'
json.dump(c, open(sys.argv[1], 'w'), indent=2)
PY
find "$P" -type f ! -path '*/node_modules/*' ! -path '*/.vercel/*' | sort
