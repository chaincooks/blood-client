// Checks the online agent check: node tests/mcp.http.mjs https://www.bloodclient.tech/mcp
import assert from 'node:assert/strict'
const U = process.argv[2], post = async (body, h = {}) => { const r = await fetch(U, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...h }, body: typeof body === 'string' ? body : JSON.stringify(body) }), t = await r.text(); let j = null; try { j = JSON.parse(t) } catch {} return { s: r.status, j, t, h: r.headers } }
const call = (id, a) => post({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'check_address', arguments: a } })
const T = [
  ['initialize', async () => { const r = await post({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } }); assert.equal(r.j.result.serverInfo.name, 'blood-client'); assert.equal(r.h.get('access-control-allow-origin'), '*') }],
  ['notification', async () => assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).s, 202)],
  ['lists its tool', async () => assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).j.result.tools[0].name, 'check_address')],
  ['a token', async () => { const r = await call(2, { address: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo' }); assert.equal(r.j.result.structuredContent.powers_held, 6, r.t.slice(0, 300)); const again = await call(77, { address: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo' }); assert.equal(again.j.id, 77) }],
  ['a program', async () => { const r = await call(3, { address: '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8' }); assert.equal(r.j.result.structuredContent.blood_type, 'AB+', r.t.slice(0, 300)) }],
  ['a plain account is not a pass', async () => { const r = await call(4, { address: 'SysvarC1ock11111111111111111111111111111111' }); assert.ok(r.j.result.isError) }],
  ['junk', async () => { assert.equal((await post('{oops')).s, 400); assert.equal((await post([])).s, 400); assert.equal((await post('x', { 'content-type': 'text/plain' })).s, 415); assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'x', params: 'y'.repeat(20000) })).s, 413) }],
  ['GET says where to go', async () => { const r = await fetch(U); assert.equal(r.status, 405) }], ['preflight', async () => assert.equal((await fetch(U, { method: 'OPTIONS' })).status, 204)],
]
await Promise.all(T.map(async ([n, f]) => { try { await f(); console.log('ok  ', n) } catch (e) { console.log('FAIL', n, e.message.slice(0, 300)); process.exitCode = 1 } }))
