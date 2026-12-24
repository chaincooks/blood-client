import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('..', import.meta.url).pathname
const cli = (...args) => { const r = spawnSync('bin/bloodsol', [...args, '-u', process.env.RPC], { cwd: root, encoding: 'utf8' }); return { ...r, all: r.stdout + r.stderr } }

test('verify matches the deployed file, and only that file', () => {
  const yes = cli('verify', process.env.COUNTER_ID, 'target/counter.so')
  assert.equal(yes.status, 0, yes.all); assert.match(yes.stdout, /^MATCH/)
  const other = cli('verify', process.env.COUNTER_ID, 'target/vault.so')
  assert.equal(other.status, 1); assert.match(other.stdout, /^DIFFERENT/)
  const bytes = readFileSync(root + 'target/counter.so'); bytes[bytes.length - 20] ^= 1
  writeFileSync(root + 'target/build/tampered.bin', bytes)
  assert.equal(cli('verify', process.env.COUNTER_ID, 'target/build/tampered.bin').status, 1)
})

test('inspect reads a deployed program and names its authority', () => {
  const r = cli('inspect', process.env.VAULT_ID)
  assert.equal(r.status, 0, r.all)
  assert.match(r.stdout, /upgradeable   yes, by /); assert.match(r.stdout, /sol_invoke_signed_c/)
})

test('bad addresses are refused', () => {
  for (const a of ['nope', '11111111111111111111111111111111', '../../etc/passwd']) assert.equal(cli('inspect', a).status, 1)
})
