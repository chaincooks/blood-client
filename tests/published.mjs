// Checks that target/*.so are the builds listed in site/programs.json. With --write, updates the
// list and the site's copies instead. A new build clears the devnet address, because that program
// isn't this build any more.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
process.chdir(new URL('..', import.meta.url).pathname)
const file = 'site/programs.json', list = JSON.parse(readFileSync(file)), write = process.argv.includes('--write')
let bad = 0
for (const p of list) {
  const out = spawnSync('bin/bloodsol', ['inspect', `target/${p.name}.so`], { encoding: 'utf8' })
  const hash = out.stdout.match(/^sha256\s+([0-9a-f]{64})$/m)?.[1]
  if (!hash) throw Error(out.stderr)
  if (write) { if (hash !== p.sha256) p.devnet = null; p.sha256 = hash; copyFileSync(`target/${p.name}.so`, `site/programs/${p.name}.so`) }
  else if (hash !== p.sha256) { bad++; console.log(`${p.name}: built ${hash}, published ${p.sha256}`) }
}
if (write) writeFileSync(file, JSON.stringify(list, null, 2) + '\n')
console.log(bad ? `${bad} different` : `${list.length} programs match the published builds`)
process.exitCode = bad ? 1 : 0
