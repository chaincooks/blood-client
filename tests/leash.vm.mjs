// The compiled wallet on a real local Solana, driven by the same code the site uses.
import test from 'node:test'
import assert from 'node:assert/strict'
import { conn, wallet as fund, PublicKey, Transaction } from './lib.mjs'
import * as L from '../site/leash.js'
const P = process.env.PROGRAM, c = L.chain(process.env.RPC), m = L.make(P)
test('addresses and amounts match the official library', async () => {
  for (let i = 0; i < 5; i++) {
    const s = await L.signer(await L.newSecret()), [a, b] = PublicKey.findProgramAddressSync([Buffer.from('leash'), new PublicKey(s.address).toBuffer(), Buffer.from([i])], new PublicKey(P))
    assert.deepEqual(await L.home(P, s.address, i), { address: a.toBase58(), bump: b })
  }
  assert.equal(L.lamports('1.000000001'), 1_000_000_001n); assert.equal(L.lamports('.5'), 500_000_000n); assert.equal(L.sol(1_234_500_000_000n), '1,234.5')
  for (const bad of ['', '.', '-1', '1e3', '1.0000000001', 'x']) assert.throws(() => L.lamports(bad))
})
test('a wallet, from opening to closing', async () => {
  const [o, thief] = await Promise.all([fund(5), fund(1)]), owner = await L.signer(o.secretKey), bad = await L.signer(thief.secretKey), agent = await L.signer(await L.newSecret()), shop = (await L.signer(await L.newSecret())).address
  const { address: w, bump } = await L.home(P, owner.address), S = L.SOL
  const by = (who, ...ixs) => c.send(who.address, ixs, L.withKeys(who), true), ok = async (r) => { r = await r; assert.ok(r.ok, JSON.stringify(r)); return r }, code = async (n, r) => assert.equal((await r).code, n)
  await ok(by(owner, m.open(owner.address, w, agent.address, S / 10n, 2n * S, 0, bump), m.approve(owner.address, w, shop), L.transfer(owner.address, agent.address, S / 10n)))
  const s = await c.wallet(w, P)
  assert.deepEqual({ ...s }, { address: w, balance: 2n * S, owner: owner.address, agent: agent.address, limit: S / 10n, spent: 0n, left: S / 10n, paused: false, payees: [shop] })
  const paid = await ok(by(agent, m.pay(agent.address, w, shop, S / 25n)))
  console.log('pay CU:', (await conn.getTransaction(paid.sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 })).meta.computeUnitsConsumed)
  await Promise.all([
    code(1, by(agent, m.pay(agent.address, w, shop, S))), code(2, by(agent, m.pay(agent.address, w, bad.address, 1n))), code(7, by(agent, m.pay(agent.address, w, shop, 0n))),
    code(9005, by(bad, m.pay(bad.address, w, shop, 1n))), code(9005, by(bad, m.withdraw(bad.address, w, L.ALL))), code(9005, by(agent, m.limit(agent.address, w, 99n * S))),
    code(9005, by(agent, m.approve(agent.address, w, bad.address))), code(9005, by(bad, m.agent(bad.address, w, bad.address))),
  ])
  // Two payments in one transaction are added up, and if one fails neither goes through.
  await code(1, by(agent, m.pay(agent.address, w, shop, S / 25n), m.pay(agent.address, w, shop, S / 25n)))
  assert.equal(await c.balance(shop), S / 25n); assert.equal((await c.wallet(w, P)).left, S / 10n - S / 25n)
  await ok(by(owner, m.pause(owner.address, w, true))); await code(3, by(agent, m.pay(agent.address, w, shop, 1n))); await ok(by(owner, m.pause(owner.address, w, false), m.limit(owner.address, w, S), m.remove(owner.address, w, shop)))
  await code(2, by(agent, m.pay(agent.address, w, shop, 1n)))
  await ok(by(owner, m.withdraw(owner.address, w, S))); await ok(by(owner, m.withdraw(owner.address, w, L.ALL)))
  assert.equal(await c.wallet(w, P), null); assert.equal(await conn.getAccountInfo(new PublicKey(w)), null)
  await ok(by(owner, m.open(owner.address, w, agent.address, 1n, L.KEEP, 0, bump)))
})
