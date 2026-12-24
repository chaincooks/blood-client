// Set this to https://github.com/chaincooks/blood-client once the repository is public. The
// GitHub links and install steps appear.
const REPO = ''
const RPC = { mainnet: 'https://solana-rpc.publicnode.com', devnet: 'https://api.devnet.solana.com' }
const LOADER = 'BPFLoaderUpgradeab1e11111111111111111111111'
const $ = (id) => document.getElementById(id)

if (REPO) for (const a of document.querySelectorAll('.repo')) { a.href = REPO; a.hidden = false }
document.querySelector('.steps').hidden = !REPO
$('soon').hidden = !!REPO

const lab = WebAssembly.instantiateStreaming(fetch('inspect.wasm')).then(({ instance }) => { instance.exports.__wasm_call_ctors(); return instance.exports })

/** Runs the Blood inspector on a program's bytes. */
async function inspect(bytes) {
  const e = await lab, OUT = 65536
  const p = e.blood_alloc(bytes.length || 1, 16) >>> 0, out = e.blood_alloc(OUT, 16) >>> 0
  if (!p || !out) throw Error('That file is too big to test here.')
  try {
    new Uint8Array(e.memory.buffer, p, bytes.length).set(bytes)
    const n = e.inspect(p, bytes.length, out, OUT) >>> 0
    return JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, n).slice()))
  } finally { e.blood_free(p, bytes.length || 1); e.blood_free(out, OUT) }
}

async function account(cluster, address, encoding) {
  let reply
  try {
    const r = await fetch(RPC[cluster], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [address, { encoding }] }) })
    reply = await r.json()
  } catch { throw Error("The Solana node didn't answer. Try again in a moment.") }
  if (reply.error) throw Error(`The Solana node refused: ${reply.error.message}`)
  return reply.result.value
}

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
function base58(bytes) {
  let n = 0n, s = ''
  for (const b of bytes) n = n * 256n + BigInt(b)
  while (n) { s = ALPHABET[Number(n % 58n)] + s; n /= 58n }
  for (const b of bytes) { if (b) break; s = '1' + s }
  return s
}

async function download(cluster, address) {
  const program = await account(cluster, address, 'jsonParsed')
  if (!program) throw Error(`There's no account at that address on ${cluster}.`)
  const home = program.data?.parsed?.info?.programData
  if (program.owner !== LOADER || !home) throw Error("That address isn't an upgradeable program.")
  const raw = await account(cluster, home, 'base64')
  if (!raw) throw Error('That program has been closed.')
  const bytes = Uint8Array.from(atob(raw.data[0]), (c) => c.charCodeAt(0))
  if (bytes.length < 45 || bytes[0] !== 3) throw Error('That program has been closed.')
  return { bytes: bytes.subarray(45), authority: bytes[12] ? base58(bytes.subarray(13, 45)) : null }
}

const num = (n) => n.toLocaleString('en-US')
/** Rows are [test, result, meaning, flagged]. */
function rows(r, authority) {
  const out = []
  if (authority !== undefined) out.push(authority
    ? ['Upgrade key', authority, 'Whoever holds this key can replace the code.', true]
    : ['Upgrade key', 'None', 'Nobody can replace the code.'])
  out.push(['Bytecode', `sBPF v${r.version}`, r.version < 3 ? 'An older format. Mainnet no longer takes new programs like this, and this test only reads v3 code.' : 'The version mainnet takes today.'])
  out.push(['Size', `${num(r.size)} bytes`, r.version < 3 ? '' : `${num(r.instructions)} instructions`])
  if (r.version >= 3) out.push(['Syscalls', r.syscalls.join(', ') || 'none', 'Everything it can ask the Solana runtime for.'])
  if (r.unknown) out.push(['Unknown syscalls', String(r.unknown), "This test doesn't know what these do.", true])
  out.push(['Fingerprint', r.hash, 'SHA-256 without padding. Compare it with a build you trust.'])
  return out
}

const make = (tag, text) => { const e = document.createElement(tag); if (text) e.textContent = text; return e }
function show(list) {
  $('results').tBodies[0].replaceChildren(...list.map(([test, result, meaning, flag]) => {
    const tr = make('tr'), th = make('th', test), td = make('td', result)
    if (flag) tr.className = 'flag'
    if (meaning) td.append(make('small', meaning))
    th.scope = 'row'; tr.append(th, td)
    return tr
  }))
  $('results').hidden = false
}

/** A drop of blood in a well. It clumps for yes, and stays smooth for no. */
function well(id, state, seed) {
  const box = $(id), svg = box.querySelector('svg')
  const dot = (cx, cy, r, fill) => { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); for (const [k, v] of Object.entries({ cx, cy, r, fill })) c.setAttribute(k, v); return c }
  let x = (parseInt(seed.slice(0, 7), 16) ^ (id.charCodeAt(5) * 7919)) || 1
  const random = () => (x = (x * 48271) % 2147483647) / 2147483647
  const dots = []
  if (state === false) dots.push(dot(50, 50, 34, '#b4101a'), dot(41, 39, 11, '#c93039'))
  if (state) {
    dots.push(dot(50, 50, 34, '#efb1ab'))
    for (let i = 0; i < 70; i++) { const a = random() * 6.283, d = Math.sqrt(random()) * 31; dots.push(dot((50 + d * Math.cos(a)).toFixed(1), (50 + d * Math.sin(a)).toFixed(1), (1.4 + random() * 4.2).toFixed(1), i % 3 ? '#b4101a' : '#8c0a13')) }
  }
  svg.replaceChildren(...dots)
  box.classList.toggle('yes', state === true)
  box.querySelector('em').textContent = state === true ? 'Yes' : state === false ? 'No' : id === 'well-d' ? 'Not on chain' : 'Unreadable'
}

function type(r, authority) {
  const read = r.version >= 3, sign = authority === undefined ? '' : authority ? '+' : '\u2212'
  $('type').textContent = read ? r.kind + sign : "Can't be typed"
  $('type').className = read ? '' : 'none'
  well('well-a', read ? r.kind.includes('A') : null, r.hash)
  well('well-b', read ? r.kind.includes('B') : null, r.hash)
  well('well-d', authority === undefined ? null : !!authority, r.hash)
}

function blank() {
  $('type').textContent = '?'; $('type').className = ''
  for (const id of ['well-a', 'well-b', 'well-d']) { well(id, null, '1'); $(id).querySelector('em').textContent = '' }
}

let turn = 0
async function run(specimen, source, get) {
  const mine = ++turn, button = document.querySelector('#form button')
  $('specimen').textContent = specimen; $('source').textContent = source
  $('results').hidden = true; $('status').className = ''; $('status').textContent = 'Drawing a sample…'; blank(); button.disabled = true
  try {
    const { bytes, authority } = await get()
    const r = await inspect(bytes)
    if (mine !== turn) return
    if (r.error) throw Error(`This isn't a program we can test: ${r.error}.`)
    type(r, authority); show(rows(r, authority)); $('status').textContent = ''
  } catch (e) {
    if (mine === turn) { $('status').className = 'bad'; $('status').textContent = e.message }
  } finally { if (mine === turn) button.disabled = false }
}

function test(address, cluster) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) { $('status').className = 'bad'; $('status').textContent = "That isn't a Solana address."; $('results').hidden = true; turn++; blank(); $('specimen').textContent = $('source').textContent = 'nothing yet'; document.querySelector('#form button').disabled = false; return }
  run(address, cluster === 'mainnet' ? 'Solana mainnet' : 'Solana devnet', () => download(cluster, address))
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); test($('address').value.trim(), $('cluster').value) })
document.querySelector('[data-address]').addEventListener('click', (e) => { $('address').value = e.target.dataset.address; $('cluster').value = 'mainnet'; test($('address').value, 'mainnet') })
$('file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) run(f.name, 'your computer (it stays there)', async () => ({ bytes: new Uint8Array(await f.arrayBuffer()) })); e.target.value = '' })

const local = (name) => run(`${name}, our example program`, 'this site', async () => ({ bytes: new Uint8Array(await (await fetch(`programs/${name}.so`)).arrayBuffer()) }))
for (const b of document.querySelectorAll('[data-local]')) b.addEventListener('click', () => local(b.dataset.local))
local('vault')

for (const b of document.querySelectorAll('.code button')) b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.parentElement.querySelector('code').textContent); b.textContent = 'Copied' } catch { b.textContent = 'Select it instead' }
  setTimeout(() => { b.textContent = 'Copy' }, 1600)
})

/** programs.json lists what we deployed to devnet. The section stays hidden until something is. */
const published = await fetch('programs.json').then((r) => r.json()).catch(() => [])
for (const p of published.filter((p) => p.devnet)) {
  const tr = make('tr'), th = make('th', p.name), address = make('td', p.devnet), check = make('td'), button = make('button', 'Verify')
  th.scope = 'row'; button.type = 'button'; check.setAttribute('role', 'status'); check.append(button); tr.append(th, address, check)
  button.addEventListener('click', async () => {
    button.disabled = true; button.textContent = 'Checking…'
    try {
      const { bytes } = await download('devnet', p.devnet), r = await inspect(bytes)
      const same = r.hash === p.sha256, line = make('span', same ? 'Match: exactly our build' : 'Different from our build')
      if (same) line.className = 'match'
      check.replaceChildren(line)
    } catch (e) { button.disabled = false; button.textContent = 'Try again'; check.replaceChildren(make('small', `${e.message} `), button) }
  })
  document.querySelector('.live tbody').append(tr); $('devnet').hidden = false
}
