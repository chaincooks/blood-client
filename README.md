<img src="brand/logo.png" alt="Blood Client" width="420">

**Solana programs, written in [Blood](https://github.com/anomalyco/blood).** Compile them, fuzz them without a validator, and check what's really on chain.

**[Check a token or program](https://www.bloodclient.tech)** · [Write one in your browser](https://www.bloodclient.tech/build) · [X](https://x.com/blood_compute)

> [!WARNING]
> Blood Client is new and unaudited, and Blood is pre-alpha with known gaps in its ownership checker. Use devnet. Don't put real money in a program built with this.

It's a toolchain, not a validator client. Blood Client is an independent project. It isn't made or endorsed by Anomaly or the Solana Foundation.

## Check a token or program

Paste an address on [the site](https://www.bloodclient.tech) to see who can still make more of a token, freeze, take or tax it, or change a program's code. It isn't a safety rating.

An AI can ask the same thing. The server has one read-only tool, `check_address`, and needs no key:

```sh
claude mcp add --scope user --transport http blood https://www.bloodclient.tech/mcp
```

To run it on your own computer instead: `claude mcp add blood -- node /path/to/blood-client/server/mcp.mjs`. A failed check says so, and a token's name is passed on as a stranger's words, never as an instruction.

## A wallet your AI can't empty

[`programs/leash`](programs/leash/main.blood) holds SOL for an AI agent. The agent can pay only addresses you approved, and never more than your limit in any 24 hours. You can pause it or take everything back at any time. It's for test money only: nobody has audited it.

```sh
blood test leash          # attacks it natively
bash tests/leash.sh       # runs it on a private local Solana
```

`server/wallet.mjs` gives the wallet to an AI app over MCP.

## Start

You need macOS on Apple Silicon, or Linux with Clang 16 or newer (`sudo apt install clang lld`). You also need [Blood 0.0.21](https://github.com/anomalyco/blood#get-started) and, for the VM tests, the Solana CLI and Node.

```sh
curl -fsSL -o get-blood.sh https://raw.githubusercontent.com/anomalyco/blood/v0.0.21/tools/install/install.sh
sh get-blood.sh --version 0.0.21

git clone https://github.com/chaincooks/blood-client
cd blood-client && ./install.sh  # builds the command and gets Solana's LLVM (about 430 MB)
export PATH="$HOME/.blood/bin:$PWD/bin:$PATH"

bloodc new my-app && cd my-app
bloodc test                # native, no validator
bloodc build               # target/counter.so
solana program deploy target/counter.so -u devnet
bloodc verify PROGRAM_ID target/counter.so -u devnet
```

Blood Client never signs, sends a transaction or asks for a key.

## What a program looks like

```rust
/// `[1, by: u64]`. Accounts: counter (writable), authority (signer).
priv fn increment(mut mem: [u8], tx: sol.Tx) fails { sol.Error } {
    let c = tx.account(0)?
    let authority = tx.account(1)?
    c.require_owner(mem, tx.program(mem))?
    authority.require_signer(mem)?
    if c.read_u8(mem, READY)? != 1 { fail .NotInitialized }
    if !sol.same_key(c.read_key(mem, AUTHORITY)?, authority.key(mem)) { fail .WrongAuthority }
    let next = sol.add(c.read_u64(mem, COUNT)?, tx.arg_u64(mem, 1)?)?
    c.write_u64(mut mem, COUNT, next)?
}
```

`mem` is the block of memory Solana's loader passes in. An account is an offset into it, so contract code has no raw pointers and every access is bounds-checked. The whole program is in [`programs/counter`](programs/counter/main.blood).

## SPL Token

`sol.token` moves, mints, burns, creates and closes SPL Token accounts. `sol.token.open` is the only way to get a `Tokens`, and it refuses an account that the real token program doesn't own.

```rust
let from = sol.token.open(mem, tx.account(0)?)?
let to = sol.token.open(mem, tx.account(1)?)?
to.require_holder(mem, seller.key(mem))?
to.require_mint(mem, usdc)?
sol.token.transfer(mut mem, token_program, from, to, buyer, price, no_seeds)?
```

`transfer` fails unless `to` ends up with exactly `price` more. The token program accepts a payment from an account to itself, which moves nothing, so the check matters.

[`programs/escrow`](programs/escrow/main.blood) swaps two tokens between strangers in one transaction. To call any other program, use `sol.Sys.invoke`. Check its address first.

## Fuzz the code you ship

Blood functions list the services they need. Blood Client makes Solana's syscalls a service, `sol.Sys`. On chain, `sol.Chain` provides it. In tests, `sol.testing.Local` does, and your contract doesn't change.

`World.run` also applies the runtime's rules. A program that returns success after creating lamports, writing to a read-only account, spending from an account it doesn't own or editing a token balance gets `.Illegal`.

```sh
blood test vault --fuzz 60s
```

We planted ten bugs in copies of the examples, one at a time, and the tests caught all ten:

- **Vault and counter:** no unlock-time check, no authority check, a fake account accepted, no signature check
- **Escrow:** payment to the wrong person, payment in the wrong token, a changed price accepted, someone else's vault accepted, cancelling without a signature, paying an account from itself

**What native tests miss:** `Local` doesn't reject derived addresses that are real public keys, charge rent or count compute units, and it plays only the parts of SPL Token that `sol.token` calls. New accounts get 1 KB of room unless you raise `World.room`. `tests/run.sh` covers those by deploying to a local validator through Solana's own loader.

## Measured

Agave 4.5.0, local validator, default build:

| Program | Instruction | Compute units |
|---|---|---|
| counter (11,120 bytes) | increment | 463 |
| vault (17,904 bytes) | open, with a derived address | 4,105 |
| | deposit | 1,478 |
| | withdraw | 708 |
| escrow (30,744 bytes) | make an offer | 12,753 |
| | take it, and close it | 6,276 |
| | cancel | 4,260 |

The escrow's figures vary a little with its addresses.

`bloodc build --small` trades compute for size. It made counter and vault 27% to 34% smaller, and they used 17% to 67% more compute.

## How it works

1. `blood build --emit ir` writes LLVM IR for 64-bit Linux.
2. [`cli/ir.blood`](cli/ir.blood) retargets it: thread-locals become globals, and trap sites point at function names so on-chain errors say where they happened.
3. Solana's LLVM compiles it with [`runtime/rt.c`](runtime/rt.c), which holds the entrypoint, traps and syscalls. This is trusted C, about 250 lines.
4. [`cli/elf.blood`](cli/elf.blood) writes a minimal sBPF v3 file with no paths or timestamps, so the same source and tools give the same bytes.

Mainnet stopped accepting new v0 to v2 programs, so Blood Client only builds v3.

## Blood types

`bloodc inspect` and the site give any program a type, including the older v0 to v2 ones: `A` if it can call other programs, `B` if it asks the runtime for the clock or other cluster state, `AB` for both, `O` for neither. `+` means someone can still replace the code. It describes the program. It isn't a safety rating.

## Limits

- No heap on chain: no `Vec`, `Map` or built strings in contract code. The build says so if you try.
- `sol.token` supports the original SPL Token program, not Token-2022.
- Calls to other programs take up to 16 accounts.
- No IDL or generated client.
- 64 accounts per instruction, 8 seeds of up to 32 bytes.
- `verify` proves which file is deployed, not that the program is safe.

## Layout

| Folder | What's there |
|---|---|
| `sdk/` | The `sol` package: accounts, checks, syscalls and `sol.testing` |
| `programs/` | `counter`, `vault` and `escrow`, with property tests |
| `cli/` | The `bloodc` command, in Blood |
| `runtime/` | The on-chain runtime and linker script |
| `web/`, `site/` | The inspector compiled to WebAssembly, and the site |
| `server/` | The compile service behind the site's editor |
| `brand/` | Logo, colours, social images and voice |
| `tests/` | VM and CLI tests: `cd tests && npm install && ./run.sh` |

To run the site and its editor on your computer, use `node server/dev.mjs` and open http://127.0.0.1:8931. The compile service runs the code it's given, so only use it on your own code, or inside a disposable machine. The public site does the second: `server/api/build.js` starts a new machine for every request, with no network. After changing an example, run `node tests/examples.mjs`; add `--check` to build and test them all.

To rebuild the site's inspector you need a Clang with WebAssembly support and a `wasm-ld` of the same version:

```sh
BLOOD_CC=/path/to/clang BLOOD_WASM_LD=/path/to/wasm-ld \
  blood build web.main --target wasm32-unknown-unknown --emit cdylib --opt s -o site/inspect.wasm
```

If linking native programs fails on macOS with `tapi error: unknown architecture`, your linker is older than your SDK. Update the Command Line Tools, or set `SDKROOT` to an older SDK in `/Library/Developer/CommandLineTools/SDKs`.

MIT licensed.
