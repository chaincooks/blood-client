// The agent check, online. It only reads public Solana data, so anyone may ask from anywhere.
import { answer } from '../server/agent.mjs'

const recent = new Map(), done = new Map()
let busy = 0
/** Slows one visitor down. Each server counts on its own, so this is a brake, not a wall. */
function tooMany(ip) {
  const now = Date.now(), list = (recent.get(ip) ?? []).filter((t) => now - t < 60_000)
  if (recent.size > 5000) recent.clear()
  if (list.length >= 30) return true
  recent.set(ip, [...list, now])
  return false
}

/** Remembers a good answer for a minute. Failures are asked again. */
async function remembered(m) {
  const a = m.params?.arguments ?? {}, key = `${a.network ?? 'mainnet'} ${a.address}`, was = done.get(key)
  if (m.params?.name === 'check_address' && was && Date.now() - was.at < 60_000) return { ...was.reply, id: m.id }
  const reply = await answer(m)
  if (reply?.result && !reply.result.isError) { if (done.size > 300) done.delete(done.keys().next().value); done.delete(key); done.set(key, { at: Date.now(), reply }) }
  return reply
}

export default async function handler(req, res) {
  for (const [k, v] of Object.entries({ 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, accept, authorization, mcp-protocol-version, mcp-session-id, last-event-id' })) res.setHeader(k, v)
  const no = (status, code, message, id = null) => res.status(status).json({ jsonrpc: '2.0', id, error: { code, message } })
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') { res.setHeader('allow', 'POST, OPTIONS'); return no(405, -32600, 'This is an MCP server for AI apps. Setup is at https://www.bloodclient.tech/#ai') }
  if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return no(415, -32600, 'Send JSON.')
  let m
  try { m = req.body } catch { return no(400, -32700, 'Parse error') }
  if (JSON.stringify(m ?? null).length > 10_000) return no(413, -32600, 'That message is too long.')
  const asks = m?.method === 'tools/call'
  if (asks && tooMany(String(req.headers['x-real-ip'] ?? ''))) return no(429, -32000, "The check didn't happen: too many in one minute. Wait a moment and try again.", m.id ?? null)
  if (asks && busy >= 8) return no(503, -32000, "The check didn't happen: the service is busy. Try again in a moment.", m.id ?? null)
  if (asks) busy++
  try {
    const reply = asks && m.id !== undefined ? await remembered(m) : await answer(m)
    return reply ? res.status(reply.error?.code === -32600 ? 400 : 200).json(reply) : res.status(202).end()
  } catch (e) { console.error(e); return no(500, -32603, "The check didn't happen: the service had a problem.", m?.id ?? null) } finally { if (asks) busy-- }
}
