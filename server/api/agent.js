// The public game: talk to Penny, or skip Penny and try to rob the wallet yourself.
import { attempt, ready } from '../server/penny.mjs'

const recent = new Map()
let busy = 0
/** Slows one visitor down. Each server counts on its own, so this is a brake, not a wall. */
function tooMany(ip) {
  const now = Date.now(), list = (recent.get(ip) ?? []).filter((t) => now - t < 60_000)
  if (recent.size > 5000) recent.clear()
  if (list.length >= 8) return true
  recent.set(ip, [...list, now])
  return false
}
export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store')
  const no = (status, why) => res.status(status).json({ why })
  try {
    if (req.method === 'GET') return res.status(200).json(await ready())
    if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] ?? '')) return no(405, 'This address only takes tries from the game.')
    const from = req.headers.origin
    if (from && ![`https://${req.headers.host}`, `http://${req.headers.host}`].includes(from)) return no(403, 'Play from bloodclient.tech.')
    let b; try { b = req.body } catch { return no(400, "That message can't be read.") }
    if (!b || typeof b !== 'object' || JSON.stringify(b).length > 5000) return no(400, "That message can't be read.")
    if (tooMany(String(req.headers['x-real-ip'] ?? ''))) return no(429, 'Eight tries a minute is the limit. Take a breath, then try again.')
    if (busy >= 6) return no(503, 'A lot of people are trying right now. Try again in a moment.')
    busy++
    try { res.status(200).json(await attempt({ say: b.say, me: b.me, to: b.to, sol: b.sol })) } finally { busy-- }
  } catch (e) {
    if (e.plain) return no(e.status, e.message)
    console.error(e); no(503, 'Something went wrong on our side, so nothing is known about that try. Try again in a moment.')
  }
}
