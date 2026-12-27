// The agent wallet, from JavaScript: programs/leash on Solana. Works in browsers and in Node.
import { base58, onCurve } from './chain.js'
export { base58 }
export const SOL = 1_000_000_000n, KEEP = 4_677_120n, SPACE = 544, ALL = (1n << 64n) - 1n
const SYSTEM = '11111111111111111111111111111111', A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

/** What each refusal means, for people. */
export const REFUSALS = {
  1: ['Over the limit', "That's more than the agent may spend in 24 hours."],
  2: ['Not approved', "The owner never approved that address, so it can't be paid."],
  3: ['Paused', 'The owner has paused the agent.'],
  4: ['List is full', 'Eight addresses are approved already.'],
  5: ['Bad agent', "The agent can't be the owner or the wallet itself."],
  6: ['Not enough SOL', "The wallet doesn't hold that much."],
  7: ['Nothing to send', 'The amount is zero.'],
  9001: ['Not signed', "The right key didn't sign."], 9005: ['Wrong key', "That key isn't allowed to do this."],
}

export function unbase58(s) {
  let n = 0n
  for (const c of s) { const i = A.indexOf(c); if (i < 0) throw Error("That isn't a Solana address."); n = n * 58n + BigInt(i) }
  const out = []
  while (n) { out.unshift(Number(n & 255n)); n >>= 8n }
  for (const c of s) { if (c !== '1') break; out.unshift(0) }
  return Uint8Array.from(out)
}
export function key(s) { const k = unbase58(s.trim()); if (k.length !== 32) throw Error("That isn't a Solana address."); return k }
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length } return out }
const u64 = (n) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n), true); return b }
const text = (s) => new TextEncoder().encode(s)

/** SOL as someone types it, to lamports. Never goes through floating point. */
export function lamports(s) {
  const m = /^(\d{0,9})(?:\.(\d{0,9}))?$/.exec(String(s).trim())
  if (!m || !(m[1] || m[2])) throw Error('Type an amount like 0.05.')
  return BigInt(m[1] || 0) * SOL + BigInt((m[2] ?? '').padEnd(9, '0'))
}
export const sol = (n) => { const s = (BigInt(n) % SOL).toString().padStart(9, '0').replace(/0+$/, ''); return (BigInt(n) / SOL).toLocaleString('en-US') + (s ? '.' + s : '') }

/** Where this owner's wallet number `id` lives. */
export async function home(program, owner, id = 0) {
  for (let bump = 255; bump >= 0; bump--) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', join(text('leash'), key(owner), [id], [bump], key(program), text('ProgramDerivedAddress'))))
    if (!onCurve(h)) return { address: base58(h), bump }
  }
  throw Error('No address found.')
}

/** Every instruction the program has. `w` is the wallet's address. */
export const make = (program) => {
  const ix = (data, ...keys) => ({ program, data, keys: keys.map(([k, how = '']) => ({ key: k, signs: how.includes('s'), writes: how.includes('w') })) })
  const own = (data) => (owner, w, third) => ix(data, [owner, 's'], [w, 'w'], ...(third ? [[third]] : []))
  return {
    open: (owner, w, agent, limit, amount, id, bump) => ix(join([0], u64(limit), u64(amount), [id, bump]), [owner, 'sw'], [w, 'w'], [agent], [SYSTEM]),
    pay: (agent, w, to, amount) => ix(join([1], u64(amount)), [agent, 's'], [w, 'w'], [to, 'w']),
    approve: own([2]), remove: own([3]), agent: own([6]),
    limit: (owner, w, n) => own(join([4], u64(n)))(owner, w), pause: (owner, w, on) => own([5, on ? 1 : 0])(owner, w),
    withdraw: (owner, w, n) => ix(join([7], u64(n)), [owner, 'sw'], [w, 'w']),
  }
}
export const transfer = (from, to, amount) => ({ program: SYSTEM, data: join([2, 0, 0, 0], u64(amount)), keys: [{ key: from, signs: true, writes: true }, { key: to, writes: true }] })

/** The bytes to sign. The payer goes first. */
export function message(payer, ixs, blockhash) {
  const all = new Map([[payer, { signs: true, writes: true }]])
  for (const i of ixs) for (const k of [...i.keys, { key: i.program }]) { const a = all.get(k.key) ?? {}; all.set(k.key, { signs: a.signs || k.signs, writes: a.writes || k.writes }) }
  const rank = ([k, a]) => k === payer ? -1 : (a.signs ? 0 : 2) + (a.writes ? 0 : 1), list = [...all].sort((a, b) => rank(a) - rank(b)), at = (k) => list.findIndex(([x]) => x === k)
  const count = (f) => list.filter(([, a]) => f(a)).length
  return join([count((a) => a.signs), count((a) => a.signs && !a.writes), count((a) => !a.signs && !a.writes), list.length], ...list.map(([k]) => key(k)), key(blockhash), [ixs.length],
    ...ixs.flatMap((i) => [[at(i.program), i.keys.length], i.keys.map((k) => at(k.key)), [i.data.length], i.data]))
}
/** A transaction with room for its signatures. */
export const envelope = (msg, sigs = []) => join([msg[0]], ...Array.from({ length: msg[0] }, (_, i) => sigs[i] ?? new Uint8Array(64)), msg)

const PKCS8 = Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32])
/** A key pair from the 64 bytes Solana's tools save. */
export async function signer(secret) {
  const s = Uint8Array.from(secret); if (s.length !== 64) throw Error("That isn't a Solana key file.")
  const k = await crypto.subtle.importKey('pkcs8', join(PKCS8, s.subarray(0, 32)), 'Ed25519', false, ['sign'])
  return { address: base58(s.subarray(32)), sign: async (m) => new Uint8Array(await crypto.subtle.sign('Ed25519', k, m)) }
}
export async function newSecret() {
  const k = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])
  return join(new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey)).slice(-32), new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)))
}

/** A wallet's state, from its account data. */
export function read(d, now = Date.now() / 1000) {
  const v = new DataView(d.buffer, d.byteOffset, d.length), n = (o) => v.getBigUint64(o, true), k = (o) => base58(d.subarray(o, o + 32))
  if (d.length !== SPACE || d[0] !== 1) throw Error("That isn't an open agent wallet.")
  const last = Number(n(80)), hour = Math.max(Math.floor(now / 3600), last)
  let spent = 0n
  for (let h = last; h > last - 25 && h >= 0; h--) if (hour - h < 25) spent += n(88 + (h % 25) * 8)
  const limit = n(72)
  return { owner: k(8), agent: k(40), limit, spent, left: spent > limit ? 0n : limit - spent, paused: d[2] === 1, payees: Array.from({ length: d[3] }, (_, i) => k(288 + i * 32)) }
}

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), b64 = (b) => btoa(String.fromCharCode(...b)), wait = (ms) => new Promise((r) => setTimeout(r, ms))
export const chain = (url) => {
  const rpc = async (method, params = []) => {
    for (let i = 0; ; i++) {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
      if (r.status === 429 && i < 4) { await wait(600 * 2 ** i * (1 + Math.random() / 2)); continue }
      if (!r.ok) throw Error(r.status === 429 ? 'Solana is busy. Try again in a moment.' : `Solana didn't answer (${r.status}).`)
      const j = await r.json()
      if (j.error) throw Error(j.error.message)
      return j.result
    }
  }
  const c = {
    rpc,
    balance: async (a) => BigInt((await rpc('getBalance', [a, { commitment: 'confirmed' }])).value),
    /** Null when there's no wallet there. Checks who owns the account, so a lookalike can't pass. */
    wallet: async (address, program) => {
      const v = (await rpc('getAccountInfo', [address, { encoding: 'base64', commitment: 'confirmed' }])).value
      if (!v || v.owner !== program) return null
      return { address, balance: BigInt(v.lamports), ...read(bytes(v.data[0])) }
    },
    /** `sign` turns message bytes into whole signed transaction bytes. */
    send: async (payer, ixs, sign, keepErrors = false) => {
      const { blockhash, lastValidBlockHeight } = (await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }])).value
      const tx = b64(await sign(message(payer, ixs, blockhash)))
      const sig = await rpc('sendTransaction', [tx, { encoding: 'base64', skipPreflight: keepErrors, preflightCommitment: 'confirmed' }])
      return { sig, ...(await c.settle(sig, lastValidBlockHeight)) }
    },
    /** Waits for the outcome. It was already sent, so a lost connection here must never read as "not paid". */
    settle: async (sig, height) => {
      for (let i = 0, end = Date.now() + 75_000; Date.now() < end; i++) {
        await wait(i < 4 ? 700 : 1500)
        try {
          const s = (await rpc('getSignatureStatuses', [[sig]])).value[0]
          if (s && s.confirmationStatus !== 'processed') return { ok: !s.err, code: codeOf(s.err) }
          if (!s && i % 8 === 7 && (await rpc('getBlockHeight', [{ commitment: 'confirmed' }])) > height + 20) {
            // One last look, in case it landed in between.
            const t = (await rpc('getSignatureStatuses', [[sig], { searchTransactionHistory: true }])).value[0]
            if (!t) throw Object.assign(Error("That didn't reach Solana in time, so nothing was paid. You can try again."), { sure: true })
          }
        } catch (e) { if (e.sure) throw e }
      }
      throw Error(`It was sent, but we couldn't see what happened. Don't send it again until you've looked up transaction ${sig}`)
    },
  }
  return c
}
export const codeOf = (err) => err ? err.InstructionError?.[1]?.Custom ?? -1 : 0
/** Signs with keys held here. */
export const withKeys = (...signers) => async (m) => envelope(m, await Promise.all(signers.map((s) => s.sign(m))))
export const why = (code) => REFUSALS[code] ?? ['Refused', 'Solana refused that transaction.']
