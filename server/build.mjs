// Compiles or tests one program for the site's editor. Each job gets its own folder, a time limit
// and an empty environment. This is not a sandbox: only run it on your own code, or inside a
// disposable machine.
import { mkdtemp, mkdir, writeFile, readFile, cp, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'

const HOME = process.env.BLOODC_HOME ?? new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const BLOOD = process.env.BLOOD ?? join(homedir(), '.blood/bin/blood')
const MAX = 200_000

// Some Macs have an SDK newer than their linker can read. Use the newest one it can.
function sdk() {
  if (process.env.SDKROOT || process.platform !== 'darwin') return process.env.SDKROOT
  const at = '/Library/Developer/CommandLineTools/SDKs'
  if (!existsSync(at)) return
  const good = readdirSync(at).filter((d) => /^MacOSX\d+\.\d+\.sdk$/.test(d)).sort((a, b) => parseFloat(b.slice(6)) - parseFloat(a.slice(6)))
    .find((d) => { try { return !readFileSync(join(at, d, 'usr/lib/libSystem.B.tbd'), 'utf8').includes('arm64e.x1') } catch { return false } })
  return good && join(at, good)
}
const SDK = sdk()

function run(cmd, args, cwd, ms) {
  return new Promise((done) => {
    const env = { HOME: homedir(), PATH: `${join(homedir(), '.blood/bin')}:/usr/bin:/bin`, BLOODC_HOME: HOME, BLOOD_NO_COLOR: '1' }
    if (SDK) env.SDKROOT = SDK
    const p = spawn(cmd, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', late = false
    const add = (b) => { if (out.length < 4_000_000) out += b }
    p.stdout.on('data', add); p.stderr.on('data', add)
    const stop = setTimeout(() => { late = true; try { process.kill(-p.pid, 'SIGKILL') } catch {} }, ms)
    p.on('error', (e) => { clearTimeout(stop); done({ code: 127, out: String(e.message), late }) })
    p.on('close', (code) => { clearTimeout(stop); done({ code, out, late }) })
  })
}

/** Turns the compiler's text into `{ file, line, col, text }`, one per mistake. */
export function problems(text, name) {
  const found = [], seen = new Set()
  for (const m of text.matchAll(/^(?:refused .*?: )?\[\w+\] (?:rejected|unsupported)[ ]?([\s\S]*?) at (?:.*?)programs\/\w+\/(main|\w+_tests)\.blood:(\d+):(\d+)/gm)) {
    const at = `${m[2]}:${m[3]}:${m[4]}`
    if (seen.has(at)) continue
    seen.add(at)
    const words = m[1].replace(/^\w+: /, '').replace(new RegExp(`\\s*\\((?:programs/)?${name}[^)]*\\)\\s*$`), '').replace(/\s+/g, ' ').trim()
    found.push({ file: m[2] === 'main' ? 'program' : 'tests', line: +m[3], col: +m[4], text: /^[a-z]+( |$)/.test(words) ? words[0].toUpperCase() + words.slice(1) : words })
  }
  return found
}

export async function job({ kind, code, tests = '' }) {
  if (typeof code !== 'string' || typeof tests !== 'string' || !['build', 'test'].includes(kind)) return { ok: false, why: "That request isn't one this service understands." }
  if (code.length + tests.length > MAX) return { ok: false, why: 'That program is too long to compile here.' }
  const name = code.match(/^\s*namespace\s+([a-z_][a-z0-9_]{0,39})\s*$/m)?.[1]
  if (!name || ['sol', 'std', 'bloodc'].includes(name)) return { ok: false, why: 'Start your program with a line like `namespace my_program`.' }
  const dir = await mkdtemp(join(tmpdir(), 'blood-')), at = join(dir, 'programs', name), started = Date.now()
  try {
    await mkdir(at, { recursive: true })
    await cp(join(HOME, 'sdk'), join(dir, 'sdk'), { recursive: true })
    await Promise.all([
      writeFile(join(dir, 'workspace.blood'), 'Workspace { members: ["sdk", "programs/*"], toolchain: "0.0.21" }\n'),
      writeFile(join(at, 'package.blood'), `Package {\n    name: "${name}"\n    entry: "${name}.main"\n    deps: [Dep { name: "sol", source: .Path { path: "../../sdk" }, allow_ffi: true }]\n    ffi: Ffi { symbols: ["program"] }\n}\n`),
      writeFile(join(at, 'main.blood'), code),
      writeFile(join(at, `${name}_tests.blood`), tests.trim() ? tests : `namespace ${name}\n`),
    ])
    const clean = (s) => s.replaceAll(dir + '/', '').replaceAll(HOME + '/', '').replaceAll(homedir(), '~').trim()
    if (kind === 'build') {
      const r = await run(join(HOME, 'bin/bloodc'), ['build', name], dir, 25_000)
      if (r.late) return { ok: false, why: 'Compiling took too long, so it was stopped.' }
      if (r.code) { const list = problems(r.out, name); return { ok: false, name, problems: list, why: list.length ? '' : clean(r.out).replace(/^bloodc: /, ''), log: clean(r.out).slice(0, 20_000) } }
      return { ok: true, name, so: (await readFile(join(dir, 'target', `${name}.so`))).toString('base64'), ms: Date.now() - started }
    }
    const r = await run(BLOOD, ['test', name, '--json'], dir, 45_000)
    if (r.late) return { ok: false, why: 'The tests took too long, so they were stopped.' }
    let report
    try { report = JSON.parse(r.out.split('\n').find((l) => l.startsWith('{"route"'))) } catch { report = null }
    const list = problems(report?.diagnostics?.join('\n') ?? r.out, name)
    const results = (report?.choices ?? []).map((c) => ({ name: c.name.replace(`${name}.`, ''), ok: c.observation?.stop === 'Complete' && !c.refusal, cases: c.observation?.ran ?? 0, random: !!c.tape, why: c.refusal || c.observation?.detail || (c.observation?.stop === 'Complete' ? '' : c.observation?.stop ?? '') }))
    // A broken toolchain is our problem. It must never look like a failed test.
    if (results.some((t) => !t.ok && /\brejected emit\b|link exit|require native execution/.test(t.why))) { console.error(results); return { ok: false, name, why: "The test service isn't working properly, so nothing was tested." } }
    for (const c of report?.choices ?? []) if (c.refusal) list.push(...problems(c.refusal, name))
    if (!results.length) return { ok: false, name, problems: list, why: list.length ? '' : tests.includes('test "') ? clean(r.out).slice(0, 2000) : 'There are no tests yet. Add one in the Tests tab.' }
    return { ok: results.every((t) => t.ok), name, tests: results, problems: list, ms: Date.now() - started }
  } finally { await rm(dir, { recursive: true, force: true }) }
}
