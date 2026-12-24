import test from 'node:test'
import assert from 'node:assert/strict'
import { conn, wallet, u64, send, PublicKey, SystemProgram, TransactionInstruction } from './lib.mjs'

const PROGRAM = new PublicKey(process.env.VAULT_ID)
const SOL = 1_000_000_000
const home = (owner) => PublicKey.findProgramAddressSync([Buffer.from('vault'), owner.toBuffer()], PROGRAM)
const ix = (data, who, vault, signs = true) => new TransactionInstruction({
  programId: PROGRAM, data,
  keys: [
    { pubkey: who, isSigner: signs, isWritable: true },
    { pubkey: vault, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ],
})
const open = (who, unlocks, lamports, [vault, bump] = home(who)) =>
  ix(Buffer.concat([Buffer.from([0]), u64(unlocks), u64(lamports), Buffer.from([bump])]), who, vault)
const deposit = (who, vault, n) => ix(Buffer.concat([Buffer.from([1]), u64(n)]), who, vault)
const withdraw = (who, vault, signs) => ix(Buffer.from([2]), who, vault, signs)
const clock = async () => Number((await conn.getAccountInfo(new PublicKey('SysvarC1ock11111111111111111111111111111111'))).data.readBigInt64LE(32))
const until = async (t) => { while ((await clock()) < t) await new Promise((r) => setTimeout(r, 300)) }

test('opens, takes deposits, stays shut, then pays the owner', async () => {
  const [me, thief] = await Promise.all([wallet(), wallet()]), [vault] = home(me.publicKey)
  const unlocks = (await clock()) + 8
  let r = await send([open(me.publicKey, unlocks, SOL)], [me])
  assert.ok(r.ok, JSON.stringify(r)); console.log('open CU:', r.cu)
  r = await send([deposit(thief.publicKey, vault, SOL / 2)], [thief])
  assert.ok(r.ok, JSON.stringify(r)); console.log('deposit CU:', r.cu)
  assert.equal(await conn.getBalance(vault), 1.5 * SOL)
  assert.equal((await send([withdraw(me.publicKey, vault)], [me])).code, 1)
  assert.equal((await send([withdraw(me.publicKey, vault, false)], [thief])).code, 9001)
  await until(unlocks)
  assert.equal((await send([withdraw(thief.publicKey, vault)], [thief])).code, 9005)
  const had = await conn.getBalance(me.publicKey)
  r = await send([withdraw(me.publicKey, vault)], [me])
  assert.ok(r.ok, JSON.stringify(r)); console.log('withdraw CU:', r.cu)
  assert.equal(await conn.getBalance(me.publicKey), had + 1.5 * SOL - 5000)
  assert.equal(await conn.getAccountInfo(vault), null)
})

test('lamports sent to the address first do not block it', async () => {
  const me = await wallet(), [vault] = home(me.publicKey)
  assert.ok((await send([SystemProgram.transfer({ fromPubkey: me.publicKey, toPubkey: vault, lamports: 2_000_000 })], [me])).ok)
  const r = await send([open(me.publicKey, (await clock()) + 60, SOL)], [me])
  assert.ok(r.ok, JSON.stringify(r)); console.log('open (funded first) CU:', r.cu)
  assert.equal(await conn.getBalance(vault), SOL)
})

test('refuses past times, wrong bumps, other addresses and a second opening', async () => {
  const me = await wallet(), [vault, bump] = home(me.publicKey), t = await clock()
  assert.equal((await send([open(me.publicKey, t - 5, SOL)], [me])).code, 2)
  assert.equal((await send([open(me.publicKey, t + 60, SOL, [vault, bump ^ 1])], [me])).code, 9004)
  assert.equal((await send([open(me.publicKey, t + 60, SOL, home(PROGRAM))], [me])).code, 9004)
  assert.ok((await send([open(me.publicKey, t + 60, SOL)], [me])).ok)
  assert.ok(!(await send([open(me.publicKey, t + 90, SOL)], [me])).ok)
})
