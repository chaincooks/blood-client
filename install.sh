#!/bin/sh
# Builds the bloodc command from this checkout and fetches Solana's LLVM.
set -eu
cd "$(dirname "$0")"
BLOOD=$(command -v blood || echo "$HOME/.blood/bin/blood")
[ -x "$BLOOD" ] || { echo "Install Blood first: https://github.com/anomalyco/blood#get-started" >&2; exit 1; }
mkdir -p bin
"$BLOOD" build bloodc.main -o bin/bloodc
./bin/bloodc setup
echo "Add it to your PATH:  export PATH=\"$PWD/bin:\$PATH\""
