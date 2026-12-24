import { $, make, num, inspect, copy, save } from './core.js'
const box = $('code'), out = $('out'), KEY = 'blood-client-draft'
const examples = await (await fetch('examples.json')).json()
let tab = 'program', busy = false, marks = { program: [], tests: [] }, built = null
const files = { program: '', tests: '' }

// ---- Editor ---------------------------------------------------------------------------------
const WORDS = 'namespace|pub|priv|fn|let|const|if|else|match|for|in|while|return|fail|fails|needs|provide|try|catch|mut|struct|enum|test|assert|is|import|break|continue|move|layer|service|from|view'
const TOKENS = new RegExp(`(\\/\\/.*)|("(?:[^"\\\\]|\\\\.)*")|\\b(${WORDS})\\b|\\b([ui](?:8|16|32|64)|bool|str|Vec|Option|[A-Z]\\w*)\\b|\\b(\\d[\\d_]*|0x[\\da-fA-F_]+|true|false)\\b|(@\\w+)`, 'g')
function paint() {
  const nodes = [], text = box.value; let at = 0
  for (const m of text.matchAll(TOKENS)) { if (m.index > at) nodes.push(text.slice(at, m.index)); nodes.push(make('span', { className: ['c', 's', 'k', 't', 'n', 'k'][m.slice(1).findIndex((x) => x !== undefined)] }, m[0])); at = m.index + m[0].length }
  nodes.push(text.slice(at) + '\n'); $('paint').replaceChildren(...nodes)
  const bad = new Set(marks[tab].map((p) => p.line))
  $('lines').replaceChildren(...text.split('\n').flatMap((_, i) => [make('span', { className: bad.has(i + 1) ? 'bad' : '' }, String(i + 1)), '\n']))
  follow()
}
const follow = () => { $('paint').style.transform = `translate(${-box.scrollLeft}px,${-box.scrollTop}px)`; $('lines').style.transform = `translateY(${-box.scrollTop}px)` }
function show(which) {
  tab = which; box.value = files[tab]; box.setAttribute('aria-label', tab === 'program' ? 'Program code' : 'Test code')
  for (const t of ['program', 'tests']) $(`tab-${t}`).setAttribute('aria-selected', String(t === tab))
  box.scrollTop = box.scrollLeft = 0; paint()
}
function jump(p) {
  if (p.file !== tab) show(p.file)
  const lines = box.value.split('\n'), at = lines.slice(0, p.line - 1).reduce((n, l) => n + l.length + 1, 0) + p.col - 1
  box.focus(); box.setSelectionRange(at, at); box.scrollTop = Math.max(0, (p.line - 6) * 22); follow()
}
let timer
function changed() {
  files[tab] = box.value; marks[tab] = []; paint(); built = null
  clearTimeout(timer); timer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({ ...files, example: $('example').value })); $('saved').textContent = 'Saved in this browser' } catch {} }, 400)
}
box.addEventListener('input', changed); box.addEventListener('scroll', follow)
box.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); return work(e.shiftKey ? 'test' : 'build') }
  // Escape, then Tab, leaves the editor for people who move by keyboard.
  if (e.key === 'Escape') { box.dataset.leave = '1'; return }
  if (e.key === 'Tab' && !e.shiftKey && !box.dataset.leave) { e.preventDefault(); document.execCommand('insertText', false, '    ') }
  else if (e.key === 'Enter' && !e.shiftKey) { const line = box.value.slice(0, box.selectionStart).split('\n').pop(), pad = line.match(/^ */)[0] + (/[{([]\s*$/.test(line) ? '    ' : ''); if (pad) { e.preventDefault(); document.execCommand('insertText', false, '\n' + pad) } }
  delete box.dataset.leave
})
for (const t of ['program', 'tests']) $(`tab-${t}`).addEventListener('click', () => show(t))

// ---- Examples and bugs ----------------------------------------------------------------------
$('example').append(...examples.map((e) => make('option', { value: e.id }, e.name)), make('option', { value: 'mine', hidden: true }, 'Your program'))
function bugs() {
  const e = examples.find((x) => x.id === $('example').value)
  $('bugbox').hidden = !e?.bugs.length
  $('bug').replaceChildren(make('option', { value: '' }, 'Plant a bug…'), ...(e?.bugs ?? []).map((b, i) => make('option', { value: i }, b.name)), make('option', { value: 'fix', hidden: true }, 'Fix it again'))
}
function load(id) {
  const e = examples.find((x) => x.id === id); $('example').value = id
  files.program = e.code; files.tests = e.tests; marks = { program: [], tests: [] }; built = null; bugs(); show('program'); welcome()
  try { localStorage.removeItem(KEY) } catch {}
  $('saved').textContent = ''; history.replaceState(null, '', location.pathname)
}
const edited = () => { const e = examples.find((x) => x.id === $('example').value); return !e || (files.program !== e.code && !e.bugs.some((b) => e.code.replace(b.from, b.to) === files.program)) || files.tests !== e.tests }
let last
$('example').addEventListener('change', () => {
  const to = $('example').value
  if (last && edited0) { backup = { ...files, example: last } }
  load(to); if (backup) { $('saved').replaceChildren('Your changes were replaced. ', undo()) } last = to; edited0 = false
})
let edited0 = false, backup = null
box.addEventListener('input', () => { edited0 = true })
const undo = () => { const b = make('button', { type: 'button', className: 'link' }, 'Undo'); b.addEventListener('click', () => { files.program = backup.program; files.tests = backup.tests; $('example').value = last = backup.example; backup = null; edited0 = true; bugs(); show('program'); $('saved').textContent = '' }); return b }
$('bug').addEventListener('change', () => {
  const e = examples.find((x) => x.id === $('example').value), v = $('bug').value
  if (v === '') return
  const b = e.bugs[v]; files.program = v === 'fix' ? e.code : e.code.replace(b.from, b.to); marks.program = []; built = null; show('program')
  if (v === 'fix') { bugs(); return welcome() }
  $('bug').lastChild.hidden = false
  jump({ file: 'program', line: e.code.slice(0, e.code.indexOf(b.from)).split('\n').length, col: 1 })
  say(make('h2', {}, 'Bug planted.'), make('p', {}, `"${b.name}." It still compiles, so nothing looks wrong. Press Test and see if the tests notice.`), act('Test it', () => work('test')))
})

// ---- Running --------------------------------------------------------------------------------
const say = (...kids) => out.replaceChildren(...kids.filter(Boolean))
const act = (text, f) => { const b = make('button', { type: 'button' }, text); b.addEventListener('click', f); return b }
const welcome = () => say(make('h2', {}, 'Ready.'), make('p', {}, 'Compile turns your code into a file Solana can run. Test tries to break it, with random accounts, signatures and numbers.'), make('p', { className: 'keys' }, make('kbd', {}, '⌘ or Ctrl + Enter'), ' compiles. Add ', make('kbd', {}, 'Shift'), ' to test.'))
const mistakes = (list) => make('ul', { className: 'mistakes' }, ...list.map((p) => { const b = make('button', { type: 'button' }, make('b', {}, `${p.file === 'program' ? 'Program' : 'Tests'}, line ${p.line}`), make('span', {}, p.text)); b.addEventListener('click', () => jump(p)); return make('li', {}, b) }))

async function work(kind) {
  if (busy) return
  busy = true; $('compile').disabled = $('test').disabled = true; files[tab] = box.value; out.classList.add('busy')
  say(make('h2', {}, kind === 'build' ? 'Compiling…' : 'Testing…'), make('p', {}, kind === 'build' ? 'This usually takes a second or two.' : 'Trying random accounts, signatures and numbers.'))
  try {
    let r
    try {
      const reply = await fetch('api/build', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, code: files.program, tests: kind === 'test' ? files.tests : '' }) })
      if (reply.status === 404 || reply.status === 405) throw 0
      r = await reply.json()
    } catch { return say(make('h2', {}, "The compiler isn't online."), make('p', {}, 'Your code is safe in this browser. Try again in a while.')) }
    marks = { program: [], tests: [] }; for (const p of r.problems ?? []) marks[p.file].push(p)
    paint()
    if (kind === 'test' && r.tests) return tested(r)
    if (!r.ok) return say(make('h2', { className: 'bad' }, r.problems?.length ? `${r.problems.length === 1 ? 'One thing' : `${r.problems.length} things`} to fix` : "That didn't work"), r.why && make('p', { className: 'pre' }, r.why), r.problems?.length && mistakes(r.problems), r.log && make('details', {}, make('summary', {}, "The compiler's own words"), make('pre', {}, r.log)))
    const bytes = Uint8Array.from(atob(r.so), (c) => c.charCodeAt(0)), info = await inspect(bytes)
    built = { name: r.name, bytes }
    say(make('div', { className: 'badge' }, info.kind), make('h2', {}, 'It compiles.'), make('p', {}, `Blood type ${info.kind}: ${{ O: 'it keeps to itself', A: 'it can call other programs', B: 'it reads live network info', AB: 'it can call other programs, and reads live network info' }[info.kind]}.`),
      make('dl', {}, ...[['Size', `${num(info.size)} bytes`], ['Instructions', num(info.instructions)], ['Took', `${(r.ms / 1000).toFixed(1)} seconds`]].map(([k, v]) => make('div', {}, make('dt', {}, k), make('dd', {}, v)))),
      act(`Download ${r.name}.so`, () => save(`${built?.name ?? r.name}.so`, new Blob([bytes]))),
      make('details', {}, make('summary', {}, 'Put it on devnet'), make('p', {}, "Use Solana's own command and a devnet wallet. This page never asks for a key."), make('pre', {}, `solana program deploy ${r.name}.so -u devnet`), make('p', { className: 'small' }, `Fingerprint: ${info.hash}`)))
  } finally { busy = false; $('compile').disabled = $('test').disabled = false; out.classList.remove('busy') }
}

function tested(r) {
  const bad = r.tests.filter((t) => !t.ok).length, cases = r.tests.reduce((n, t) => n + (t.random ? t.cases : 0), 0)
  const planted = $('bug').value !== '' && $('bug').value !== 'fix' && !$('bugbox').hidden
  say(make('h2', { className: bad ? 'bad' : '' }, bad ? (planted ? 'Caught it.' : `${bad} of ${r.tests.length} tests failed`) : (r.tests.length === 1 ? 'The test passes.' : `All ${r.tests.length} tests pass.`)),
    make('p', {}, bad ? (planted ? `${bad} of ${r.tests.length} tests noticed the bug.` : 'Something your tests promise is no longer true.') : cases ? `That includes ${num(cases)} rounds of random input. It finds bugs, but it can't prove there are none.` : "These don't use random input yet."),
    make('ul', { className: 'tests' }, ...r.tests.map((t) => make('li', { className: t.ok ? 'ok' : 'no' }, make('strong', {}, t.name), make('span', {}, t.ok ? (t.random ? `Passed ${num(t.cases)} random rounds` : 'Passed') : `Failed${t.random ? ' on random input' : ''}: ${t.why.replace(/_/g, ' ').slice(0, 300)}`)))),
    r.problems?.length ? mistakes(r.problems) : null, planted && bad ? act('Fix it again', () => { $('bug').value = 'fix'; $('bug').dispatchEvent(new Event('change')) }) : null)
}
$('compile').addEventListener('click', () => work('build')); $('test').addEventListener('click', () => work('test'))

// ---- Links ----------------------------------------------------------------------------------
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
$('link').addEventListener('click', async () => {
  files[tab] = box.value
  const z = await pipe(new TextEncoder().encode(JSON.stringify(files)), new CompressionStream('deflate-raw'))
  let s = ''; for (const b of z) s += String.fromCharCode(b)
  history.replaceState(null, '', `#c=${btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`); copy($('link'), location.href)
})
async function start() {
  const shared = location.hash.match(/^#c=([\w-]{1,200000})$/)?.[1]
  if (shared) try {
    const z = Uint8Array.from(atob(shared.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)), f = JSON.parse(new TextDecoder().decode(await pipe(z, new DecompressionStream('deflate-raw'))))
    if (typeof f.program === 'string' && typeof f.tests === 'string') { Object.assign(files, { program: f.program, tests: f.tests }); $('example').value = 'mine'; bugs(); show('program'); welcome(); $('saved').textContent = 'Opened from a link'; return }
  } catch {}
  let draft = null; try { draft = JSON.parse(localStorage.getItem(KEY)) } catch {}
  if (typeof draft?.program === 'string' && typeof draft.tests === 'string') { Object.assign(files, { program: draft.program, tests: draft.tests }); $('example').value = examples.some((e) => e.id === draft.example) ? draft.example : 'mine'; edited0 = true; bugs(); show('program'); welcome(); $('saved').textContent = 'Picked up where you left off' } else load('counter')
  last = $('example').value
}
await start()
document.body.dataset.ready = '1'
