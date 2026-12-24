#!/bin/bash
# Makes target/public: the site without the code editor, which can't be public until its compile
# service runs somewhere isolated.
set -euo pipefail
cd "$(dirname "$0")/.."; P=target/public; mkdir -p "$P"
find "$P" -maxdepth 1 -type f -delete
for f in avatar.png check.js core.js drop.webp index.html inspect.wasm mark.svg mark.webp og.png style.css vercel.json; do command cp -f "site/$f" "$P/$f"; done
python3 - "$P/index.html" <<'PY'
import re, sys
p = sys.argv[1]; s = open(p).read()
for pattern, new in [(r'<nav>.*?</nav>', '<nav><a class="repo" hidden>GitHub</a></nav>'), (r'<a class="button" href="build">.*?</a>', ''),
                     (r'<span id="next">.*?</span>', "Soon you'll be able to write your own Solana programs in it here."), (r' Then write your own in Blood\.', '')]:
    s, n = re.subn(pattern, lambda _: new, s, flags=re.S)
    assert n, pattern
assert 'href="build"' not in s
open(p, 'w').write(s)
PY
ls "$P"
