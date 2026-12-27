#!/bin/bash
# Puts programs/leash on Solana's test network for good, opens Penny's public wallet and writes
# site/wallet.json. Safe to run again: it carries on where it stopped. Keys stay in ~/.config/blood-client.
set -euo pipefail
cd "$(dirname "$0")/../.."; export RPC=${RPC:-https://api.devnet.solana.com} K=${KEYS:-$HOME/.config/blood-client} OUT=${OUT:-site/wallet.json}; SO=target/leash.so
WANT=$(cat programs/leash/release.sha256); GOT=$(./bin/bloodc inspect "$SO"); [[ $GOT == *"$WANT"* ]] || { echo "Stopped: $SO isn't the build that was tested."; exit 1; }
mkdir -p "$K"; chmod 700 "$K"; PAYER=$K/devnet-deployer-keypair.json; ID=$K/devnet-leash-keypair.json; BUF=$K/devnet-leash-buffer-keypair.json; AGENT=$K/devnet-penny-keypair.json
for f in "$PAYER" "$ID" "$BUF" "$AGENT"; do [ -f "$f" ] || (umask 077; solana-keygen new --no-bip39-passphrase --silent -o "$f" >/dev/null); done
export PROGRAM; PROGRAM=$(solana-keygen pubkey "$ID")
if ! solana -u "$RPC" -k "$PAYER" program show "$PROGRAM" >/dev/null 2>&1; then
  HAVE=$(solana -u "$RPC" balance "$(solana-keygen pubkey "$PAYER")" --lamports | cut -d' ' -f1)
  [ "$HAVE" -ge 900000000 ] || { echo "Needs 1 test SOL at $(solana-keygen pubkey "$PAYER"). It has $HAVE lamports."; exit 1; }
  solana -u "$RPC" -k "$PAYER" program deploy "$SO" --program-id "$ID" --buffer "$BUF" --use-rpc --final
fi
SHOW=$(solana -u "$RPC" -k "$PAYER" program show "$PROGRAM"); [[ $SHOW == *"Authority: none"* ]] || { echo "STOP: someone can still change this program."; exit 1; }
PAYER=$PAYER AGENT=$AGENT node programs/leash/live.mjs
