#!/bin/bash
# Runs programs/leash on a private local Solana. Give a command to run it there after the tests.
set -euo pipefail
cd "$(dirname "$0")"; T=$(cd .. && pwd)/target/leash-vm; PORT=${PORT:-26899}; export RPC=http://127.0.0.1:$PORT T
rm -rf "$T"; mkdir -p "$T"; for k in payer program; do solana-keygen new --no-bip39-passphrase --silent -o "$T/$k.json" >/dev/null; done
export PROGRAM; PROGRAM=$(solana-keygen pubkey "$T/program.json")
solana-test-validator --ledger "$T/ledger" --rpc-port "$PORT" --faucet-port $((PORT + 1001)) --gossip-port $((PORT + 1002)) --dynamic-port-range $((PORT + 1100))-$((PORT + 1200)) --mint "$(solana-keygen pubkey "$T/payer.json")" --quiet >"$T/validator.log" 2>&1 &
V=$!; trap 'kill $V 2>/dev/null; wait $V 2>/dev/null || true' EXIT
for _ in $(seq 60); do solana -u "$RPC" slot >/dev/null 2>&1 && break; kill -0 $V || { cat "$T/validator.log"; exit 1; }; sleep 0.5; done
solana -u "$RPC" -k "$T/payer.json" program deploy ../target/leash.so --program-id "$T/program.json" --use-rpc --final >/dev/null
node --test --test-timeout=60000 --test-force-exit leash.vm.mjs
[ $# -eq 0 ] || "$@"
