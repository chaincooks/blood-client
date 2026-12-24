#!/bin/bash
# Runs the VM tests against a private local validator, deploying through the real loader.
set -euo pipefail
cd "$(dirname "$0")"; ROOT=$(cd .. && pwd); T=$ROOT/target; L=$T/ledger; PORT=${PORT:-18899}
export RPC=http://127.0.0.1:$PORT
rm -rf "$L"; mkdir -p "$T"
solana-keygen new --no-bip39-passphrase --silent --force -o "$T/payer-keypair.json" >/dev/null
solana-test-validator --ledger "$L" --rpc-port "$PORT" --faucet-port $((PORT + 1001)) --gossip-port $((PORT + 1002)) --dynamic-port-range $((PORT + 1100))-$((PORT + 1200)) --mint "$(solana-keygen pubkey "$T/payer-keypair.json")" --quiet >"$T/validator.log" 2>&1 &
V=$!; trap 'kill $V 2>/dev/null; wait $V 2>/dev/null || true' EXIT
for _ in $(seq 60); do solana -u "$RPC" slot >/dev/null 2>&1 && break; kill -0 $V || { cat "$T/validator.log"; exit 1; }; sleep 0.5; done
for so in "$T"/*.so; do
  n=$(basename "$so" .so)
  solana-keygen new --no-bip39-passphrase --silent --force -o "$T/$n-keypair.json" >/dev/null
  solana -u "$RPC" -k "$T/payer-keypair.json" program deploy "$so" --program-id "$T/$n-keypair.json" --use-rpc >"$T/$n-deploy.log" 2>&1 &
done
wait $(jobs -p | grep -v "^$V$")
for so in "$T"/*.so; do n=$(basename "$so" .so); export "$(echo "$n" | tr a-z A-Z)_ID=$(solana-keygen pubkey "$T/$n-keypair.json")"; done
npm test --silent -- "$@"
