// The public compile service. Visitors' code runs in a machine made for that one request, with no
// network and no secrets, and the machine is thrown away afterwards.
import { createHash } from 'node:crypto'
import { Sandbox } from '@vercel/sandbox'

const seen = new Map(), recent = new Map()
const no = (res, code, why) => res.status(code).json({ ok: false, why })

/** Slows one visitor down. Each server counts on its own, so this is a brake, not a wall. */
function tooMany(ip) {
  const now = Date.now(), list = (recent.get(ip) ?? []).filter((t) => now - t < 60_000)
  if (recent.size > 5000) recent.clear()
  recent.set(ip, [...list, now])
  return list.length >= 12
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store')
  if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] ?? '')) return no(res, 405, 'This address only takes programs from the editor.')
  const from = req.headers.origin
  if (from && from !== `https://${req.headers.host}`) return no(res, 403, 'Only this site can use its compiler.')
  const { kind, code, tests = '' } = req.body ?? {}
  if (!['build', 'test'].includes(kind) || typeof code !== 'string' || typeof tests !== 'string') return no(res, 400, "That request isn't one this service understands.")
  if (code.length + tests.length > 200_000) return no(res, 413, 'That program is too long to compile here.')

  const input = JSON.stringify({ kind, code, tests }), key = createHash('sha256').update(input).digest('hex')
  if (seen.has(key)) return res.status(200).send(seen.get(key))
  if (tooMany(String(req.headers['x-real-ip'] ?? ''))) return no(res, 429, "That's a lot of builds in one minute. Wait a moment and try again.")

  let box
  try {
    box = await Sandbox.create({ source: { type: 'snapshot', snapshotId: process.env.COMPILER_SNAPSHOT }, networkPolicy: 'deny-all', persistent: false, timeout: 75_000, resources: { vcpus: 2 } })
    await box.writeFiles([{ path: '/tmp/job.json', content: Buffer.from(input) }])
    const run = await box.runCommand({ cmd: 'node', args: ['/vercel/bc/server/run.mjs', '/tmp/job.json'] })
    const out = await run.stdout(), text = out.slice(out.lastIndexOf('\n@@') + 3)
    const result = JSON.parse(text)
    if (/service isn't working/.test(result.why ?? '')) console.error('toolchain problem', await run.stderr())
    else { if (seen.size > 200) seen.delete(seen.keys().next().value); seen.set(key, text) }
    res.setHeader('content-type', 'application/json')
    res.status(200).send(text)
  } catch (e) {
    console.error(e)
    const spent = e?.response?.status === 402
    no(res, 503, spent ? 'The free compiler has used up its time for this month. Your code is safe in this browser.' : e?.response?.status === 429 ? 'The compiler is busy. Try again in a moment.' : 'The compile service had a problem. Try again in a moment.')
  } finally { await box?.stop().catch(() => {}) }
}
