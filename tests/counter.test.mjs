import test from 'node:test'
import assert from 'node:assert/strict'
import { conn, wallet, u64, send, Keypair, PublicKey, SystemProgram, TransactionInstruction } from './lib.mjs'

const PROGRAM = new PublicKey(process.env.COUNTER_ID)
const SPACE = 48
const ix = (data, counter, authority, { counterSigns = false, authoritySigns = true } = {}) =>
  new TransactionInstruction({
    programId: PROGRAM, data,
    keys: [
      { pubkey: counter, isSigner: counterSigns, isWritable: true },
      { pubkey: authority, isSigner: authoritySigns, isWritable: false },
    ],
  })
const count = async (k) => (await conn.getAccountInfo(k)).data.readBigUInt64LE(40)

async function fresh() {
  const me = await wallet(), c = Keypair.generate()
  const create = SystemProgram.createAccount({ fromPubkey: me.publicKey, newAccountPubkey: c.publicKey, space: SPACE, lamports: await conn.getMinimumBalanceForRentExemption(SPACE), programId: PROGRAM })
  const r = await send([create, ix(Buffer.from([0]), c.publicKey, me.publicKey, { counterSigns: true })], [me, c])
  assert.ok(r.ok, JSON.stringify(r))
  return { me, c }
}

test('counts, and stores who may count', async () => {
  const { me, c } = await fresh()
  const r = await send([ix(Buffer.concat([Buffer.from([1]), u64(5)]), c.publicKey, me.publicKey)], [me])
  assert.ok(r.ok, JSON.stringify(r)); console.log("increment CU:", r.cu)
  assert.equal(await count(c.publicKey), 5n)
  const data = (await conn.getAccountInfo(c.publicKey)).data
  assert.ok(new PublicKey(data.subarray(8, 40)).equals(me.publicKey))
})

test('refuses a stranger, a missing signature and a second setup', async () => {
  const { me, c } = await fresh(), stranger = await wallet()
  const by1 = Buffer.concat([Buffer.from([1]), u64(1)])
  assert.equal((await send([ix(by1, c.publicKey, stranger.publicKey)], [stranger])).code, 9005)
  assert.equal((await send([ix(by1, c.publicKey, me.publicKey, { authoritySigns: false })], [stranger])).code, 9001)
  assert.equal((await send([ix(Buffer.from([0]), c.publicKey, me.publicKey, { counterSigns: true })], [me, c])).code, 9008)
  assert.equal(await count(c.publicKey), 0n)
})

test('refuses overflow, short data, unknown instructions and foreign accounts', async () => {
  const { me, c } = await fresh()
  const bump = (n) => ix(Buffer.concat([Buffer.from([1]), u64(n)]), c.publicKey, me.publicKey)
  assert.ok((await send([bump(-1)], [me])).ok) // u64::MAX
  assert.equal((await send([bump(1)], [me])).code, 9011)
  assert.equal((await send([ix(Buffer.from([1, 2]), c.publicKey, me.publicKey)], [me])).code, 9006)
  assert.equal((await send([ix(Buffer.from([7]), c.publicKey, me.publicKey)], [me])).code, 9006)
  assert.equal((await send([ix(Buffer.alloc(0), c.publicKey, me.publicKey)], [me])).code, 9006)
  assert.equal((await send([ix(Buffer.concat([Buffer.from([1]), u64(1)]), me.publicKey, me.publicKey)], [me])).code, 9003)
})
