// Writes site/examples.json: each example, its tests, and bugs you can plant in it. With --check,
// it builds and tests them all, and makes sure the tests catch every planted bug.
import { readFileSync, writeFileSync } from 'node:fs'
import { job } from '../server/build.mjs'
const root = new URL('..', import.meta.url).pathname, read = (f) => readFileSync(root + f, 'utf8')
const cut = (name, from, to = '') => ({ name, from, to })
const list = [
  { id: 'hello', name: 'Hello', bugs: [] },
  { id: 'counter', name: 'Counter', bugs: [
    cut('Forget to check who is calling', '    if !sol.same_key(c.read_key(mem, AUTHORITY)?, authority.key(mem)) { fail .WrongAuthority }\n'),
    cut('Forget the signature', '    authority.require_signer(mem)?\n    if c.read_u8(mem, READY)? != 1', '    if c.read_u8(mem, READY)? != 1'),
    cut('Get the sum wrong', 'sol.add(c.read_u64(mem, COUNT)?, tx.arg_u64(mem, 1)?)?', '(c.read_u64(mem, COUNT)? ^ tx.arg_u64(mem, 1)?)'),
  ] },
  { id: 'vault', name: 'Time-locked vault', bugs: [
    cut('Open before the time is up', '    if now() < vault.read_u64(mem, UNLOCKS)? { fail .Custom { code: LOCKED } }\n'),
    cut('Let anyone withdraw', '    if !sol.same_key(vault.read_key(mem, OWNER)?, owner.key(mem)) { fail .WrongAuthority }\n'),
  ] },
  { id: 'escrow', name: 'Token swap', bugs: [
    cut('Accept the wrong token', '    paid.require_mint(mem, offer.read_key(mem, WANTS)?)?\n'),
    cut('Pay the wrong person', '    paid.require_holder(mem, maker.key(mem))?\n'),
    cut('Trust any vault', '    vault.account().require_key(mem, offer.read_key(mem, VAULT)?)?\n'),
    cut('Ignore a changed price', ' || tx.arg_u64(mem, 9)? != want'),
  ] },
].map((e) => ({ ...e, code: read(e.id === 'hello' ? 'site/examples/hello.blood' : `programs/${e.id}/main.blood`), tests: read(e.id === 'hello' ? 'site/examples/hello_tests.blood' : `programs/${e.id}/${e.id}_tests.blood`) }))
for (const e of list) for (const b of e.bugs) if (e.code.split(b.from).length !== 2) throw Error(`${e.id}: "${b.name}" doesn't match once`)
if (!process.argv.includes('--check')) writeFileSync(root + 'site/examples.json', JSON.stringify(list) + '\n')
else {
  const jobs = list.flatMap((e) => [
    [`${e.id} builds`, { kind: 'build', code: e.code }, true], [`${e.id} passes`, { kind: 'test', code: e.code, tests: e.tests }, true],
    ...e.bugs.map((b) => [`${e.id}: caught "${b.name}"`, { kind: 'test', code: e.code.replace(b.from, b.to), tests: e.tests }, false]),
  ])
  let bad = 0
  const work = async () => { for (let j; (j = jobs.shift());) { const r = await job(j[1]), good = r.ok === j[2] && (j[2] || r.tests?.some((t) => !t.ok && /assert/.test(t.why)) && !r.tests.some((t) => /VM byte cap/.test(t.why))); if (!good) bad++; console.log(good ? 'ok  ' : 'FAIL', j[0], good ? '' : JSON.stringify({ ...r, so: undefined }).slice(0, 600)) } }
  await Promise.all([work(), work(), work()])
  process.exitCode = bad ? 1 : 0
}
