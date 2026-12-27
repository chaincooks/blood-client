// Finds a token or program on Solana and says who has power over it. The page and the agent check share this.
import { readToken, TOKEN_PROGRAMS } from './token.js'
export const RPC = { mainnet: 'https://solana-rpc.publicnode.com', devnet: 'https://api.devnet.solana.com' }
const UPGRADEABLE = 'BPFLoaderUpgradeab1e11111111111111111111111', FIXED = ['BPFLoader2111111111111111111111111111111111', 'BPFLoader1111111111111111111111111111111111']
export const KNOWN = [
  ['Jupiter', 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'], ['Pump.fun', '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'], ['Orca', 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc'],
  ['Raydium AMM', '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8'], ['Raydium CLMM', 'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK'], ['SPL Token', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'],
  ['Token-2022', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'], ['PumpSwap', 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'], ['Meteora DLMM', 'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo'],
  ['Kamino Lend', 'KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD'], ['Marinade', 'MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD'], ['Squads', 'SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf'],
  ['Token Metadata', 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s'], ['Associated Token Account', 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'], ['Memo', 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'],
  ['USDC', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'], ['Bonk', 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'], ['PayPal USD', '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo'], ['Blood Client token', 'DHQbYPvvJEaZ4KJrVU1YKGNsSfK2rK9ZEA5yHyk9pump'],
]
export const isAddress = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)
export const short = (s) => `${s.slice(0, 4)}…${s.slice(-4)}`

// ---- Chain ----------------------------------------------------------------------------------
async function rpc(cluster, method, params, progress) {
  let reply
  try {
    const r = await fetch(RPC[cluster], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    if (progress && r.body) {
      const parts = [], reader = r.body.getReader(); let got = 0
      for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); progress(got += value.length) }
      reply = JSON.parse(await new Blob(parts).text())
    } else reply = await r.json()
  } catch { throw Error("The Solana node didn't answer. Try again in a moment.") }
  if (reply.error) throw Error(`The Solana node refused: ${reply.error.message}`)
  return reply.result
}

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export function base58(bytes) {
  let n = 0n, s = ''
  for (const b of bytes) n = n * 256n + BigInt(b)
  while (n) { s = ALPHABET[Number(n % 58n)] + s; n /= 58n }
  for (const b of bytes) { if (b) break; s = '1' + s }
  return s
}

/** Whether a wallet could hold this key. An address off the curve belongs to a program. */
export function onCurve(bytes) {
  const P = 2n ** 255n - 19n, mod = (a) => ((a % P) + P) % P
  const pow = (b, e) => { let r = 1n; for (b = mod(b); e; e >>= 1n) { if (e & 1n) r = r * b % P; b = b * b % P } return r }
  let y = 0n
  for (let i = 31; i >= 0; i--) y = y * 256n + BigInt(i === 31 ? bytes[i] & 127 : bytes[i])
  if (y >= P) return false
  const D = mod(-121665n * pow(121666n, P - 2n)), u = mod(y * y - 1n), v = mod(D * y * y + 1n), x2 = u * pow(v, P - 2n) % P
  return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n
}

// Real block times. Old blocks aren't on public nodes, so dates in between are worked out from these.
const TIMES = [[0, 1584368940], [302582236, 1732127808], [340000000, 1747241593], [380725176, 1763402679], [419472000, 1778675974], [445763204, 1789005176], [460497271, 1792769994], [478596751, 1796648621], [484256245, 1797868107]]
function whenWas(slot) {
  const i = Math.min(TIMES.findIndex(([s]) => s > slot) - 1, TIMES.length - 2), at = i < 0 ? TIMES.length - 2 : i, [a, b] = [TIMES[at], TIMES[at + 1]]
  return a[1] + (slot - a[0]) * (b[1] - a[1]) / (b[0] - a[0])
}
function ago(seconds) {
  const days = Math.max(0, Date.now() / 1000 - seconds) / 86400, say = (n, w) => `${n} ${w}${n === 1 ? '' : 's'} ago`
  return days < 1 ? 'in the last day' : days < 14 ? say(Math.round(days), 'day') : days < 60 ? say(Math.round(days / 7), 'week') : days < 700 ? say(Math.round(days / 30.4), 'month') : say(Math.round(days / 365), 'year')
}

const raw = (v) => Uint8Array.from(atob(v.data[0]), (c) => c.charCodeAt(0))
export async function download(cluster, address, progress) {
  const config = (extra) => ({ encoding: 'base64', ...extra })
  const program = (await rpc(cluster, 'getAccountInfo', [address, config({ dataSlice: { offset: 0, length: 36 } })])).value
  if (!program) throw Error(`There's nothing at that address on ${cluster}.`)
  if (TOKEN_PROGRAMS.includes(program.owner)) return { token: await readToken((m, p) => rpc(cluster, m, p), address, { base58, onCurve }) }
  const whole = async (a, size) => (await rpc(cluster, 'getAccountInfo', [a, config()], (n) => progress(Math.min(n / (size * 1.334), 1)))).value
  if (FIXED.includes(program.owner)) return { bytes: raw(await whole(address, program.space ?? 1e6)), authority: null }
  if (!program.executable) throw Error("That's an account, not a program. Paste the address of a token or a program.")
  const head = raw(program)
  if (program.owner !== UPGRADEABLE || head.length !== 36) throw Error('That program is built into Solana, so there is no code to test.')
  const home = base58(head.subarray(4)), meta = (await rpc(cluster, 'getAccountInfo', [home, config({ dataSlice: { offset: 0, length: 45 } })])).value
  if (!meta) throw Error('That program has been closed.')
  const bytes = raw(await whole(home, meta.space ?? 1e6)), slot = Number(new DataView(bytes.buffer).getBigUint64(4, true)), key = bytes[12] ? bytes.subarray(13, 45) : null
  let time = null
  if (cluster === 'mainnet') time = await rpc(cluster, 'getBlockTime', [slot]).catch(() => null)
  return { bytes: bytes.subarray(45), authority: key && base58(key), wallet: key && onCurve(key), slot, time: time ?? (cluster === 'mainnet' ? whenWas(slot) : null), exact: time != null }
}

/** The name a program gives itself in its security.txt, if it has one. */
export function ownName(bytes) {
  const mark = new TextEncoder().encode('=======BEGIN SECURITY.TXT V1=======\0')
  outer: for (let i = bytes.indexOf(61); i >= 0 && i < bytes.length - 200; i = bytes.indexOf(61, i + 1)) {
    for (let j = 0; j < mark.length; j++) if (bytes[i + j] !== mark[j]) continue outer
    const f = new TextDecoder().decode(bytes.subarray(i + mark.length, i + mark.length + 400)).split('\0'), n = f.indexOf('name')
    return n >= 0 && n % 2 === 0 ? f[n + 1].slice(0, 60) : null
  }
  return null
}

export const typeOf = (r, chain) => r.read ? r.kind + (chain ? (chain.authority ? '+' : '\u2212') : '') : '?'

export function facts(r, chain) {
  const out = []
  if (chain) out.push(!chain.authority ? [false, 'Nobody can change its code.', 'It will stay exactly as it is today.']
    : chain.wallet ? [true, 'One wallet can change its code.', `Whoever controls ${short(chain.authority)} can replace it at any time.`]
    : [true, 'Its code can be changed.', `Another program holds the key (${short(chain.authority)}). That's often a group that has to approve changes together.`])
  if (chain?.time) out.push([null, `Last changed ${chain.exact ? '' : 'about '}${ago(chain.time)}.`.replace('about in', 'in'), chain.exact ? new Date(chain.time * 1000).toLocaleDateString('en-US', { dateStyle: 'long' }) : new Date(chain.time * 1000).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })])
  if (!r.read) return [...out, [null, "We couldn't read its code.", 'So it has no blood type.']]
  const a = r.kind.includes('A'), b = r.kind.includes('B')
  out.push([a, a ? 'It can call other programs.' : "It can't call other programs.", a ? 'Swaps and token transfers need this.' : 'Whatever it does, it does alone.'])
  out.push([b, b ? 'It reads live network info.' : "It doesn't ask for live network info.", b ? 'Such as the time or rent.' : 'It never asks the runtime for the time or rent.'])
  if (r.unknown) out.push([null, `It uses ${r.unknown} feature${r.unknown > 1 ? 's' : ''} we don't recognise.`, 'They may be new.'])
  return out
}
