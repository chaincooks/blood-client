// Opens Penny's wallet: two approved shops whose keys we hold, so what they're paid can go back in.
import { readFile, writeFile, access } from 'node:fs/promises'
import * as L from '../../site/leash.js'
const { RPC, PROGRAM, PAYER, AGENT, K, OUT } = process.env, load = async (f) => L.signer(JSON.parse(await readFile(f))), chain = L.chain(RPC), m = L.make(PROGRAM)
const [owner, penny] = await Promise.all([load(PAYER), load(AGENT)]), shops = []
for (const [n, f] of [['Corner cafe', 'cafe'], ['Power company', 'power']]) { const file = `${K}/devnet-${f}-keypair.json`; await access(file).catch(async () => writeFile(file, JSON.stringify([...await L.newSecret()]), { mode: 0o600 })); shops.push([n, (await load(file)).address]) }
const { address, bump } = await L.home(PROGRAM, owner.address, 0), old = JSON.parse(await readFile(OUT, 'utf8').catch(() => '{}'))
let since = old.program === PROGRAM ? old.demo?.since : undefined
if (!await chain.wallet(address, PROGRAM)) {
  const r = await chain.send(owner.address, [m.open(owner.address, address, penny.address, L.lamports('0.05'), L.lamports('0.5'), 0, bump), ...shops.map(([, a]) => m.approve(owner.address, address, a)), L.transfer(owner.address, penny.address, L.lamports('0.1'))], L.withKeys(owner))
  if (!r.ok) throw Error(`Couldn't open the wallet: ${L.why(r.code).join('. ')}`)
  since = r.sig
}
await writeFile(OUT, JSON.stringify({ network: 'devnet', rpc: RPC, program: PROGRAM, demo: { wallet: address, agent: penny.address, shops, since } }, null, 2) + '\n')
console.log(`Program ${PROGRAM}\nWallet  ${address}\nReady. Wrote ${OUT}.`)
