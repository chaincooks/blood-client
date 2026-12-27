// A payment that was sent must never be reported as "try again" when the connection drops.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../site/leash.js'
const real = globalThis.fetch, run = async (reply) => {
  globalThis.fetch = async (_, o) => { const m = JSON.parse(o.body), r = reply(m); if (r instanceof Error) throw r; return { ok: true, status: 200, json: async () => ({ result: r }) } }
  try { return await L.chain('http://x').settle('SIG', 100) } finally { globalThis.fetch = real }
}
test('a dropped connection is waited out', async () => {
  let n = 0
  assert.deepEqual(await run(() => ++n < 4 ? Error('offline') : { value: [{ err: null, confirmationStatus: 'confirmed' }] }), { ok: true, code: 0 })
})
test('a refusal keeps its reason', async () => assert.deepEqual(await run(() => ({ value: [{ err: { InstructionError: [0, { Custom: 2 }] }, confirmationStatus: 'finalized' }] })), { ok: false, code: 2 }))
test('only an expired payment that never landed may be tried again', async () => {
  await assert.rejects(run((m) => m.method === 'getBlockHeight' ? 121 : { value: [null] }), /nothing was paid/)
})
test('an unknown outcome says not to send it again', { timeout: 90_000 }, async (t) => {
  t.mock.timers.enable({ apis: ['Date'] }); const later = setInterval(() => t.mock.timers.tick(40_000), 300)
  try { await assert.rejects(run(() => Error('offline')), /Don't send it again.*SIG/) } finally { clearInterval(later) }
})
