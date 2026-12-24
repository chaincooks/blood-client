#!/bin/bash
# Deploys target/*.so to devnet and records the addresses in site/programs.json. The keys stay in
# ~/.config/blood-client, outside the repository.
set -euo pipefail
cd "$(dirname "$0")/.."; K=$HOME/.config/blood-client; PAYER=$K/devnet-deployer-keypair.json
node tests/published.mjs
for so in target/*.so; do
  n=$(basename "$so" .so); id=$K/devnet-$n-keypair.json
  [ -f "$id" ] || (umask 077; solana-keygen new --no-bip39-passphrase --silent -o "$id" >/dev/null)
  a=$(solana-keygen pubkey "$id")
  ./bin/bloodc verify "$a" "$so" -u devnet >/dev/null 2>&1 || solana program deploy "$so" --program-id "$id" -k "$PAYER" -u devnet --use-rpc
  ./bin/bloodc verify "$a" "$so" -u devnet
  node -e 'const f="site/programs.json",fs=require("fs"),l=JSON.parse(fs.readFileSync(f));l.find(p=>p.name===process.argv[1]).devnet=process.argv[2];fs.writeFileSync(f,JSON.stringify(l,null,2)+"\n")' "$n" "$a"
done
