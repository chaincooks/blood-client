import { $, REPO, make, num, inspect, copy, save } from './core.js'
const RPC = { mainnet: 'https://solana-rpc.publicnode.com', devnet: 'https://api.devnet.solana.com' }
const UPGRADEABLE = 'BPFLoaderUpgradeab1e11111111111111111111111', FIXED = ['BPFLoader2111111111111111111111111111111111', 'BPFLoader1111111111111111111111111111111111']
const KNOWN = [
  ['Jupiter', 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'], ['Pump.fun', '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'], ['Orca', 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc'],
  ['Raydium AMM', '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8'], ['Raydium CLMM', 'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK'], ['SPL Token', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'],
  ['Token-2022', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'], ['PumpSwap', 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'], ['Meteora DLMM', 'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo'],
  ['Kamino Lend', 'KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD'], ['Marinade', 'MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD'], ['Squads', 'SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf'],
  ['Token Metadata', 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s'], ['Associated Token Account', 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'], ['Memo', 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'],
]
const isAddress = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)
const short = (s) => `${s.slice(0, 4)}…${s.slice(-4)}`

// ---- Chain ----------------------------------------------------------------------------------
async function rpc(cluster, method, params, progress) {
  let reply
  try {
    const r = await fetch(RPC[cluster], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    if (progress && r.body) {
      const parts = [], reader = r.body.getReader(); let got = 0
      for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); progress(got += value.length) }
      reply = JSON.parse(await new Blob(parts).text())
    } else reply = await r.json()
  } catch { throw Error("The Solana node didn't answer. Try again in a moment.") }
  if (reply.error) throw Error(`The Solana node refused: ${reply.error.message}`)
  return reply.result
}

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
function base58(bytes) {
  let n = 0n, s = ''
  for (const b of bytes) n = n * 256n + BigInt(b)
  while (n) { s = ALPHABET[Number(n % 58n)] + s; n /= 58n }
  for (const b of bytes) { if (b) break; s = '1' + s }
  return s
}

/** Whether a wallet could hold this key. An address off the curve belongs to a program. */
function onCurve(bytes) {
  const P = 2n ** 255n - 19n, mod = (a) => ((a % P) + P) % P
  const pow = (b, e) => { let r = 1n; for (b = mod(b); e; e >>= 1n) { if (e & 1n) r = r * b % P; b = b * b % P } return r }
  let y = 0n
  for (let i = 31; i >= 0; i--) y = y * 256n + BigInt(i === 31 ? bytes[i] & 127 : bytes[i])
  if (y >= P) return false
  const D = mod(-121665n * pow(121666n, P - 2n)), u = mod(y * y - 1n), v = mod(D * y * y + 1n), x2 = u * pow(v, P - 2n) % P
  return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n
}

// Real block times. Old blocks aren't on public nodes, so dates in between are worked out from these.
const TIMES = [[0, 1584368940], [302582236, 1732127808], [340000000, 1747241593], [380725176, 1763402679], [419472000, 1778675974], [445763204, 1789005176], [460497271, 1792769994], [478596751, 1796648621], [484256245, 1797868107]]
function whenWas(slot) {
  const i = Math.min(TIMES.findIndex(([s]) => s > slot) - 1, TIMES.length - 2), at = i < 0 ? TIMES.length - 2 : i, [a, b] = [TIMES[at], TIMES[at + 1]]
  return a[1] + (slot - a[0]) * (b[1] - a[1]) / (b[0] - a[0])
}
function ago(seconds) {
  const days = Math.max(0, Date.now() / 1000 - seconds) / 86400, say = (n, w) => `${n} ${w}${n === 1 ? '' : 's'} ago`
  return days < 1 ? 'in the last day' : days < 14 ? say(Math.round(days), 'day') : days < 60 ? say(Math.round(days / 7), 'week') : days < 700 ? say(Math.round(days / 30.4), 'month') : say(Math.round(days / 365), 'year')
}

const raw = (v) => Uint8Array.from(atob(v.data[0]), (c) => c.charCodeAt(0))
async function download(cluster, address, progress) {
  const config = (extra) => ({ encoding: 'base64', ...extra })
  const program = (await rpc(cluster, 'getAccountInfo', [address, config({ dataSlice: { offset: 0, length: 36 } })])).value
  if (!program) throw Error(`There's nothing at that address on ${cluster}.`)
  const whole = async (a, size) => (await rpc(cluster, 'getAccountInfo', [a, config()], (n) => progress(Math.min(n / (size * 1.334), 1)))).value
  if (FIXED.includes(program.owner)) return { bytes: raw(await whole(address, program.space ?? 1e6)), authority: null }
  if (!program.executable) throw Error("That's an account, not a program. Try the address of the program itself.")
  const head = raw(program)
  if (program.owner !== UPGRADEABLE || head.length !== 36) throw Error('That program is built into Solana, so there is no code to test.')
  const home = base58(head.subarray(4)), meta = (await rpc(cluster, 'getAccountInfo', [home, config({ dataSlice: { offset: 0, length: 45 } })])).value
  if (!meta) throw Error('That program has been closed.')
  const bytes = raw(await whole(home, meta.space ?? 1e6)), slot = Number(new DataView(bytes.buffer).getBigUint64(4, true)), key = bytes[12] ? bytes.subarray(13, 45) : null
  let time = null
  if (cluster === 'mainnet') time = await rpc(cluster, 'getBlockTime', [slot]).catch(() => null)
  return { bytes: bytes.subarray(45), authority: key && base58(key), wallet: key && onCurve(key), slot, time: time ?? (cluster === 'mainnet' ? whenWas(slot) : null), exact: time != null }
}

/** The name a program gives itself in its security.txt, if it has one. */
function ownName(bytes) {
  const mark = new TextEncoder().encode('=======BEGIN SECURITY.TXT V1=======\0')
  outer: for (let i = bytes.indexOf(61); i >= 0 && i < bytes.length - 200; i = bytes.indexOf(61, i + 1)) {
    for (let j = 0; j < mark.length; j++) if (bytes[i + j] !== mark[j]) continue outer
    const f = new TextDecoder().decode(bytes.subarray(i + mark.length, i + mark.length + 400)).split('\0'), n = f.indexOf('name')
    return n >= 0 && n % 2 === 0 ? f[n + 1].slice(0, 60) : null
  }
  return null
}

// ---- Showing it -----------------------------------------------------------------------------
let now = null, turn = 0
const typeOf = (r, chain) => r.read ? r.kind + (chain ? (chain.authority ? '+' : '\u2212') : '') : '?'

function facts(r, chain) {
  const out = []
  if (chain) out.push(!chain.authority ? [false, 'Nobody can change its code.', 'It will stay exactly as it is today.']
    : chain.wallet ? [true, 'One wallet can change its code.', `Whoever controls ${short(chain.authority)} can replace it at any time.`]
    : [true, 'Its code can be changed.', `Another program holds the key (${short(chain.authority)}). That's often a group that has to approve changes together.`])
  if (chain?.time) out.push([null, `Last changed ${chain.exact ? '' : 'about '}${ago(chain.time)}.`.replace('about in', 'in'), chain.exact ? new Date(chain.time * 1000).toLocaleDateString('en-US', { dateStyle: 'long' }) : new Date(chain.time * 1000).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })])
  if (!r.read) return [...out, [null, "We couldn't read its code.", 'So it has no blood type.']]
  const a = r.kind.includes('A'), b = r.kind.includes('B')
  out.push([a, a ? 'It can call other programs.' : "It can't call other programs.", a ? 'Swaps and token transfers need this.' : 'Whatever it does, it does alone.'])
  out.push([b, b ? 'It reads live network info.' : "It doesn't ask for live network info.", b ? 'Such as the time or rent.' : 'It never asks the runtime for the time or rent.'])
  if (r.unknown) out.push([null, `It uses ${r.unknown} feature${r.unknown > 1 ? 's' : ''} we don't recognise.`, 'They may be new.'])
  return out
}

/** A drop of blood in a well, as circles. It clumps for yes, and stays smooth for no. */
function drops(id, state, seed) {
  let x = (parseInt(seed.slice(0, 7), 16) ^ (id.charCodeAt(5) * 7919)) || 1
  const random = () => (x = (x * 48271) % 2147483647) / 2147483647
  if (state === false) return [[50, 50, 34, '#b4101a'], [41, 39, 11, '#c93039']]
  if (!state) return []
  return [[50, 50, 34, '#efb1ab'], ...Array.from({ length: 70 }, (_, i) => { const a = random() * 6.283, d = Math.sqrt(random()) * 31; return [50 + d * Math.cos(a), 50 + d * Math.sin(a), 1.4 + random() * 4.2, i % 3 ? '#b4101a' : '#8c0a13'] })]
}
const WELLS = ['well-a', 'well-b', 'well-d']
function wells(states, seed) {
  WELLS.forEach((id, i) => {
    const box = $(id), s = states[i]
    box.querySelector('svg').replaceChildren(...drops(id, s, seed).map(([cx, cy, r, fill]) => { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); for (const [k, v] of Object.entries({ cx: cx.toFixed(1), cy: cy.toFixed(1), r: r.toFixed(1), fill })) c.setAttribute(k, v); return c }))
    box.classList.toggle('yes', s === true)
    box.querySelector('em').textContent = s === true ? 'Yes' : s === false ? 'No' : s ?? ''
  })
}

function show(r, who, chain) {
  const states = [r.read ? r.kind.includes('A') : 'Unreadable', r.read ? r.kind.includes('B') : 'Unreadable', chain ? !!chain.authority : 'Not on chain']
  now = { r, who, chain, states, type: typeOf(r, chain) }
  $('type').textContent = r.read ? now.type : "Can't be typed"; $('type').className = r.read ? '' : 'none'
  wells(states, r.hash)
  $('specimen').textContent = who.name; $('source').textContent = who.where
  $('facts').replaceChildren(...facts(r, chain).map(([yes, head, more]) => make('li', { className: yes ? 'yes' : '' }, make('strong', {}, head), make('span', {}, more))))
  const rows = [['Address', who.address], ['Upgrade key', chain ? chain.authority ?? 'None' : ''], ['Bytecode', `sBPF v${r.version}`], ['Size', `${num(r.size)} bytes${r.read ? `, ${num(r.instructions)} instructions` : ''}`], ['Last changed in slot', chain?.slot ? num(chain.slot) : ''], ['Syscalls', r.syscalls.join(', ')], ['Fingerprint', r.hash, 'SHA-256 without padding. Compare it with a build you trust.']]
  $('results').tBodies[0].replaceChildren(...rows.filter(([, v]) => v).map(([k, v, more]) => make('tr', {}, make('th', { scope: 'row' }, k), make('td', {}, v, more && make('small', {}, more)))))
  $('copy').hidden = $('post').hidden = !who.link
  if (who.link) $('post').href = `https://x.com/intent/post?${new URLSearchParams({ text: `${who.name} is blood type ${now.type}\n\nwhat's yours?`, url: location.href })}`
  $('found').hidden = false; $('status').textContent = ''
}

const button = document.querySelector('#form button')
function clear(message = '', bad = false) {
  $('found').hidden = true; $('type').textContent = '?'; $('type').className = ''; wells([null, null, null], '1')
  $('status').textContent = message; $('status').className = bad ? 'bad' : ''
}
async function run(who, get) {
  const mine = ++turn
  document.title = `${who.name}: blood type`
  clear('Drawing a sample…'); $('specimen').textContent = who.name; $('source').textContent = who.where; button.disabled = true
  try {
    const chain = await get((f) => { if (mine === turn) $('status').textContent = `Drawing a sample… ${Math.round(f * 100)}%` })
    const r = await inspect(chain.bytes)
    if (mine !== turn) return
    const own = who.known ? null : ownName(chain.bytes)
    if (own) { who.name = own; who.where += '. The program gives itself this name.' }
    show(r, who, 'authority' in chain ? chain : null)
  } catch (e) { if (mine === turn) clear(e.message, true) } finally { if (mine === turn) button.disabled = false }
}

function test(address, push = true) {
  const on = $('cluster').value, known = on === 'mainnet' && KNOWN.find(([, a]) => a === address)
  if (push) history.pushState(null, '', `?p=${address}${on === 'devnet' ? '&on=devnet' : ''}`)
  run({ name: known ? known[0] : short(address), known: !!known, address, link: true, where: `Solana ${on}` }, (f) => download(on, address, f))
}

// ---- Search ---------------------------------------------------------------------------------
const q = $('q'), list = $('list')
let picked = -1
const matches = () => { const s = q.value.trim().toLowerCase(); return s && !isAddress(q.value.trim()) ? KNOWN.filter(([n]) => n.toLowerCase().includes(s)).slice(0, 6) : [] }
const closed = () => { list.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant') }
function suggest() {
  const m = matches(); picked = -1; closed()
  list.replaceChildren(...m.map(([n, a], i) => { const li = make('li', { id: `o${i}`, role: 'option' }, make('b', {}, n), make('span', {}, short(a))); li.addEventListener('pointerdown', (e) => { e.preventDefault(); choose(n, a) }); return li }))
  if (m.length) { list.hidden = false; q.setAttribute('aria-expanded', 'true') }
}
function choose(name, address) { q.value = name; closed(); $('cluster').value = 'mainnet'; test(address) }
q.addEventListener('input', suggest); q.addEventListener('blur', closed)
q.addEventListener('keydown', (e) => {
  const n = list.children.length
  if (e.key === 'Escape') closed()
  if (list.hidden || !n || !['ArrowDown', 'ArrowUp'].includes(e.key)) return
  e.preventDefault(); picked = e.key === 'ArrowDown' ? (picked + 1) % n : picked <= 0 ? n - 1 : picked - 1
  for (const [i, li] of [...list.children].entries()) li.setAttribute('aria-selected', String(i === picked))
  q.setAttribute('aria-activedescendant', `o${picked}`)
})
$('form').addEventListener('submit', (e) => {
  e.preventDefault()
  const s = q.value.trim(), hit = matches()[Math.max(picked, 0)]
  if (isAddress(s)) { closed(); return test(s) }
  if (hit) return choose(...hit)
  turn++; button.disabled = false; $('specimen').textContent = $('source').textContent = 'Nothing yet'
  clear(s ? `We don't know "${s}" by name. Paste its program address instead.` : 'Type a name, such as Orca, or paste a program address.', true)
})
const pick = (text, f) => { const b = make('button', { type: 'button' }, text); b.addEventListener('click', f); return b }
const ours = (name) => { history.pushState(null, '', location.pathname); run({ name: `${name}, our example`, known: true, where: 'this site' }, async () => ({ bytes: new Uint8Array(await (await fetch(`programs/${name}.so`)).arrayBuffer()) })) }
const file = make('input', { type: 'file', accept: '.so', id: 'file' })
$('tries').append(...KNOWN.slice(0, 4).flatMap(([n, a]) => [pick(n, () => choose(n, a)), ', ']), pick('SPL Token', () => choose(...KNOWN[5])), ', ', pick('our escrow', () => ours('escrow')), ' or ', make('label', { className: 'file' }, 'a .so file', file))
file.addEventListener('change', () => { const f = file.files[0]; if (f) { history.pushState(null, '', location.pathname); run({ name: f.name, known: true, where: 'your computer (it stays there)' }, async () => ({ bytes: new Uint8Array(await f.arrayBuffer()) })) } file.value = '' })

// ---- Sharing --------------------------------------------------------------------------------
$('copy').addEventListener('click', () => copy($('copy'), location.href))
$('image').addEventListener('click', async () => {
  await Promise.all(['800 40px Archivo', '500 40px Archivo'].map((f) => document.fonts.load(f)))
  const c = make('canvas', { width: 1600, height: 900 }), g = c.getContext('2d')
  const text = (s, x, y, size, color, weight, max, stretch = 'expanded') => { g.fillStyle = color; g.font = `${weight} ${size}px Archivo, sans-serif`; g.fontStretch = stretch; g.letterSpacing = `${weight > 700 ? -size * .03 : 0}px`; g.fillText(s, x, y, max) }
  g.fillStyle = '#b4101a'; g.fillRect(0, 0, 1600, 900); g.fillStyle = '#fff'; g.fillRect(1000, 0, 600, 900)
  text('Blood type', 90, 130, 34, '#fff', 500, 800, 'normal'); text(now.type, 78, 400, now.type.length > 2 ? 330 : 380, '#fff', 800, 860)
  text(now.who.name, 90, 530, 72, '#fff', 800, 830)
  facts(now.r, now.chain).slice(0, 4).forEach(([, head], i) => text(head, 90, 612 + i * 48, 32, '#fff', 500, 830, 'normal'))
  text('Blood Client', 90, 840, 32, '#fff', 800)
  WELLS.forEach((id, i) => {
    const y = 50 + i * 272, k = 2.4
    g.fillStyle = '#fbe9e6'; g.beginPath(); g.arc(1070 + 120, y + 120, 120, 0, 7); g.fill()
    for (const [cx, cy, r, fill] of drops(id, now.states[i], now.r.hash)) { g.fillStyle = fill; g.beginPath(); g.arc(1070 + cx * k, y + cy * k, r * k, 0, 7); g.fill() }
    const s = now.states[i]; text(['A', 'B', '+'][i], 1345, y + 115, 76, '#26090b', 800); text(s === true ? 'Yes' : s === false ? 'No' : s, 1345, y + 165, 32, s === true ? '#b4101a' : '#6f4a4c', 500, 230, 'normal')
  })
  c.toBlob((b) => save(`${now.who.name.replace(/[^\w-]+/g, '-')}-blood-type.png`, b), 'image/png')
})

function open() {
  const p = new URLSearchParams(location.search), a = p.get('p')
  $('cluster').value = p.get('on') === 'devnet' ? 'devnet' : 'mainnet'
  if (a && isAddress(a)) { q.value = KNOWN.find(([, k]) => k === a)?.[0] ?? a; test(a, false) }
  // Something real to look at, without waiting for the network.
  else run({ name: 'vault, our example', known: true, where: 'this site' }, async () => ({ bytes: new Uint8Array(await (await fetch('programs/vault.so')).arrayBuffer()) }))
}
addEventListener('popstate', open); open()

// ---- Installing, and our programs on devnet -------------------------------------------------
document.querySelector('.steps').hidden = !REPO; $('soon').hidden = !!REPO
$('copy-ca').addEventListener('click', () => copy($('copy-ca'), $('ca').textContent))
for (const b of document.querySelectorAll('.code button')) b.addEventListener('click', () => copy(b, b.parentElement.querySelector('code').textContent))
const published = await fetch('programs.json').then((r) => r.json()).catch(() => [])
for (const p of published.filter((p) => p.devnet)) {
  const check = make('td', { role: 'status' }), b = pick('Verify', async () => {
    b.disabled = true; b.textContent = 'Checking…'
    try {
      const { bytes } = await download('devnet', p.devnet, () => {}), same = (await inspect(bytes)).hash === p.sha256
      check.replaceChildren(make('span', { className: same ? 'match' : '' }, same ? 'Match: exactly our build' : 'Different from our build'))
    } catch (e) { b.disabled = false; b.textContent = 'Try again'; check.replaceChildren(make('small', {}, `${e.message} `), b) }
  })
  check.append(b); document.querySelector('.live tbody').append(make('tr', {}, make('th', { scope: 'row' }, p.name), make('td', {}, p.devnet), check)); $('devnet').hidden = false
}
