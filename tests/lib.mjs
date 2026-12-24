import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, sendAndConfirmTransaction } from '@solana/web3.js'
export { Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction }
export const conn = new Connection(process.env.RPC ?? 'http://127.0.0.1:8899', 'confirmed')

export async function wallet(sol = 10) {
  const k = Keypair.generate()
  const sig = await conn.requestAirdrop(k.publicKey, sol * 1e9)
  await conn.confirmTransaction({ signature: sig, ...(await conn.getLatestBlockhash()) })
  return k
}

/** Little-endian u64/i64 bytes. */
export const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt.asIntN(64, BigInt(n))); return b }

/** Sends instructions. Returns { ok, code, logs, cu }; a program error is a result, not an exception. */
export async function send(ixs, signers) {
  const tx = new Transaction().add(...ixs)
  tx.feePayer = signers[0].publicKey
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash
  tx.sign(...signers)
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: true })
  await conn.confirmTransaction(sig, 'confirmed')
  let r
  for (let i = 0; i < 40 && !(r = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 })); i++) await new Promise((s) => setTimeout(s, 250))
  const err = r.meta.err
  return { ok: !err, err, code: err?.InstructionError?.[1]?.Custom, logs: r.meta.logMessages, cu: r.meta.computeUnitsConsumed }
}
