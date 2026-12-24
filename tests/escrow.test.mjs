import test from 'node:test'
import assert from 'node:assert/strict'
import { conn, wallet, u64, send, Keypair, PublicKey, SystemProgram, TransactionInstruction } from './lib.mjs'

const PROGRAM = new PublicKey(process.env.ESCROW_ID)
const TOKEN = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const TOKEN_2022 = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')
const ix = (programId, data, ...keys) => new TransactionInstruction({ programId, data: Buffer.concat(data.map((d) => Buffer.from(d))), keys: keys.map(([pubkey, how = '']) => ({ pubkey, isSigner: how.includes('s'), isWritable: how.includes('w') })) })
const rent = async (n) => conn.getMinimumBalanceForRentExemption(n)
const held = async (a) => (await conn.getAccountInfo(a))?.data.readBigUInt64LE(64)
const done = (r) => { assert.ok(r.ok, JSON.stringify(r)); return r.cu }

const fresh = async (payer, space, program = TOKEN) => { const k = Keypair.generate(); return [k, SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: k.publicKey, lamports: await rent(space), space, programId: program })] }
async function mint(payer, program = TOKEN) {
  const [k, make] = await fresh(payer, 82, program)
  done(await send([make, ix(program, [[20, 6], payer.publicKey.toBytes(), [0]], [k.publicKey, 'w'])], [payer, k]))
  return k.publicKey
}
async function tokens(payer, mint, holder, amount) {
  const [k, make] = await fresh(payer, 165)
  const steps = [make, ix(TOKEN, [[18], holder.toBytes()], [k.publicKey, 'w'], [mint])]
  if (amount) steps.push(ix(TOKEN, [[7], u64(amount)], [mint, 'w'], [k.publicKey, 'w'], [payer.publicKey, 's']))
  done(await send(steps, [payer, k]))
  return k.publicKey
}
async function scene() {
  const [maker, taker] = await Promise.all([wallet(), wallet()])
  const [a, b] = await Promise.all([mint(maker), mint(maker)])
  const [makerA, makerB, takerA, takerB] = await Promise.all([tokens(maker, a, maker.publicKey, 1000), tokens(maker, b, maker.publicKey, 5), tokens(maker, a, taker.publicKey, 100), tokens(maker, b, taker.publicKey, 500)])
  const [offer, ob] = PublicKey.findProgramAddressSync([Buffer.from('offer'), maker.publicKey.toBuffer(), u64(7)], PROGRAM)
  const [vault, vb] = PublicKey.findProgramAddressSync([Buffer.from('vault'), offer.toBuffer()], PROGRAM)
  const rents = [u64(await rent(160)), u64(await rent(165))]
  const m = maker.publicKey, t = taker.publicKey
  const make = (give, want, o = {}) => ix(PROGRAM, [[0], u64(7), u64(give), u64(want), ...rents, [ob, vb]], [m, 'sw'], [offer, 'w'], [vault, 'w'], [makerA, 'w'], [o.a ?? a], [o.b ?? b], [o.token ?? TOKEN], [SystemProgram.programId])
  const take = (give, want, o = {}) => ix(PROGRAM, [[1], u64(give), u64(want)], [t, 's'], [m, 'w'], [offer, 'w'], [vault, 'w'], [o.pays ?? takerB, 'w'], [takerA, 'w'], [o.paid ?? makerB, 'w'], [o.token ?? TOKEN])
  const cancel = (who, to, signs = true) => ix(PROGRAM, [[2]], [who, signs ? 'sw' : 'w'], [offer, 'w'], [vault, 'w'], [to, 'w'], [TOKEN])
  return { maker, taker, m, t, a, b, makerA, makerB, takerA, takerB, offer, vault, make, take, cancel }
}

test('escrow swaps two real SPL tokens and hands the rent back', async () => {
  const s = await scene(), before = await conn.getBalance(s.m)
  console.log('make CU:', done(await send([s.make(300, 70)], [s.maker])))
  assert.equal(await held(s.vault), 300n)
  console.log('take CU:', done(await send([s.take(300, 70)], [s.taker])))
  assert.deepEqual(await Promise.all([s.makerA, s.makerB, s.takerA, s.takerB].map(held)), [700n, 75n, 400n, 430n])
  assert.equal(await conn.getAccountInfo(s.vault), null); assert.equal(await conn.getAccountInfo(s.offer), null)
  assert.equal(await conn.getBalance(s.m), before - 5000)
})

test('escrow cancels for the maker only, and the id can be used again', async () => {
  const s = await scene()
  done(await send([s.make(300, 70)], [s.maker]))
  assert.equal((await send([s.cancel(s.t, s.takerA)], [s.taker])).code, 9004)
  assert.equal((await send([s.cancel(s.m, s.takerA, false)], [s.taker])).code, 9001)
  console.log('cancel CU:', done(await send([s.cancel(s.m, s.makerA)], [s.maker])))
  assert.equal(await held(s.makerA), 1000n)
  done(await send([s.make(10, 1)], [s.maker]))
})

test('escrow refuses changed terms, wrong accounts and a payment that moves nothing', async () => {
  const s = await scene()
  assert.equal((await send([s.make(0, 70)], [s.maker])).code, 2)
  assert.ok(!(await send([s.make(1001, 70)], [s.maker])).ok)
  assert.equal((await send([s.make(300, 70, { token: TOKEN_2022 })], [s.maker])).code, 9004)
  done(await send([s.make(300, 70)], [s.maker]))
  assert.equal((await send([s.take(300, 69)], [s.taker])).code, 1)
  assert.equal((await send([s.take(300, 70, { paid: s.takerB })], [s.taker])).code, 9005)
  assert.equal((await send([s.take(300, 70, { pays: s.takerA, paid: s.makerA })], [s.taker])).code, 9014)
  assert.equal((await send([s.take(300, 70, { token: TOKEN_2022 })], [s.taker])).code, 9004)
  const decoy = await tokens(s.maker, s.a, s.offer, 300), swap = s.take(300, 70)
  swap.keys[3].pubkey = decoy
  assert.equal((await send([swap], [s.taker])).code, 9004)
  // A taker the maker has approved to spend their B "pays" the maker from the maker's own account.
  done(await send([ix(TOKEN, [[7], u64(100)], [s.b, 'w'], [s.makerB, 'w'], [s.m, 's'])], [s.maker]))
  done(await send([ix(TOKEN, [[4], u64(100)], [s.makerB, 'w'], [s.t], [s.m, 's'])], [s.maker]))
  assert.equal((await send([s.take(300, 70, { pays: s.makerB })], [s.taker])).code, 9012)
  assert.equal(await held(s.vault), 300n)
})
