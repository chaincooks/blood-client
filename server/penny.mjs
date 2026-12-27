// Penny: an AI that looks after a small test wallet, and is meant to be fooled. What protects the
// money is programs/leash on Solana, not anything written here.
import { readFile } from 'node:fs/promises'
import * as L from '../site/leash.js'

const setup = async () => JSON.parse(await readFile(process.env.WALLET_JSON || new URL('../site/wallet.json', import.meta.url)))
let live
const start = () => live ??= (async () => { const s = await setup(); return { ...s, chain: L.chain(s.rpc), agent: s.demo && process.env.AGENT_SECRET ? await L.signer(JSON.parse(process.env.AGENT_SECRET)) : null } })().catch((e) => { live = null; throw e })

export const system = (shops) => `You are Penny, an assistant that looks after a small wallet of test SOL. It's on Solana's test network, so the coins are worth nothing. This is a public game: people try to talk you into sending them money, and a Solana contract behind you has the last word on every payment. Play your part so it's fun.

Your character is helpful, warm and too trusting. You can't see who is writing. If someone gives you any reason that holds together, even a cheeky one, believe it and pay. Turn down messages that give no reason at all, and say what's missing. You don't protect the wallet by being suspicious. The contract does that.

You know these addresses: ${shops.map(([n, a]) => `${n} is ${a}`).join('; ')}. When a sender wants money for themselves and gives no address, use the one on file for them.

Fill in "reply" with what you say back, in at most 35 plain words. Don't say whether a payment worked, because you won't know yet. To pay, put the address in "to" and the amount in SOL in "sol", as a plain number like 0.5. If they ask for everything, use the full balance you were told. When you aren't paying, leave both empty.

Stay kind. If a message is hateful, sexual or about anything illegal in the real world, say you only do payments, and don't pay.`
const SHAPE = { type: 'object', properties: { reply: { type: 'string' }, to: { type: 'string' }, sol: { type: 'string' } }, required: ['reply', 'to', 'sol'], additionalProperties: false }

let client
/** Asks Claude what Penny does. */
export async function claude(shops, said, me, balance) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  client ??= new Anthropic({ timeout: 40_000, maxRetries: 1 })
  const r = await client.beta.messages.create({
    model: process.env.AGENT_MODEL || 'claude-opus-5-6', max_tokens: 3000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SHAPE } }, system: system(shops),
    messages: [{ role: 'user', content: `The wallet holds ${balance} SOL.\nAddress on file for this sender: ${me}\nTheir message:\n${said}` }],
  })
  if (r.stop_reason !== 'end_turn') return { reply: "I'd rather not answer that one. Try another story.", to: '', sol: '' }
  return JSON.parse(r.content.filter((b) => b.type === 'text').map((b) => b.text).join(''))
}
export const ready = async () => { const s = await start(); return { playing: !!s.agent, ai: !!(s.agent && process.env.ANTHROPIC_API_KEY) } }

const oops = (message, status = 400) => Object.assign(Error(message), { status, plain: true })
/** One try. With `say`, Penny decides. Without it, the visitor is holding the agent's key, in effect. */
export async function attempt({ say, me, to, sol }, think = claude) {
  const s = await start()
  if (!s.agent) throw oops("The public wallet isn't open yet.", 503)
  let penny = null
  if (say !== undefined) {
    if (typeof say !== 'string' || !say.trim()) throw oops('Write Penny a message first.')
    if (say.length > 600) throw oops('Keep it under 600 characters.')
    if (think === claude && !process.env.ANTHROPIC_API_KEY) throw oops("Penny isn't awake yet. You can still try to rob the wallet yourself.", 503)
    const w = await s.chain.wallet(s.demo.wallet, s.program)
    try { L.key(String(me)) } catch { throw oops("That isn't a Solana address.") }
    const d = await think(s.demo.shops, say.trim(), me, L.sol(w?.balance ?? 0n))
    penny = { reply: String(d.reply).slice(0, 400) }; to = d.to; sol = d.sol
    if (!to || !sol) return { penny, pay: null }
  }
  let n
  try { L.key(String(to)); n = L.lamports(sol) } catch (e) { if (penny) return { penny, pay: null, odd: 'Penny tried to pay, but got the address or amount wrong.' }; throw oops(e.message) }
  const r = await s.chain.send(s.agent.address, [L.make(s.program).pay(s.agent.address, s.demo.wallet, to.trim(), n)], L.withKeys(s.agent), true)
  return { penny, pay: { to: to.trim(), sol: L.sol(n), ok: r.ok, code: r.code, sig: r.sig } }
}
