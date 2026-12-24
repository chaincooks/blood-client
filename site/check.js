import { $, make, num, inspect, copy, save } from './core.js'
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
let now = null, turn = 0, cluster = 'mainnet'
const typeOf = (r, chain) => r.read ? r.kind + (chain ? (chain.authority ? '+' : '−') : '') : '?'

function facts(r, chain) {
  const out = []
  if (chain) out.push(!chain.authority ? ['no', 'Nobody can change its code.', 'It will stay exactly as it is today.']
    : chain.wallet ? ['yes', 'One wallet can change its code.', `Whoever controls ${short(chain.authority)} can replace it at any time.`]
    : ['yes', 'Its code can be changed.', `Another program holds the key (${short(chain.authority)}). That's often a group that has to approve changes together.`])
  if (chain?.time) out.push(['info', `Last changed ${chain.exact ? '' : 'about '}${ago(chain.time)}.`.replace('about in', 'in'), chain.exact ? new Date(chain.time * 1000).toLocaleDateString('en-US', { dateStyle: 'long' }) : new Date(chain.time * 1000).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })])
  if (!r.read) return [...out, ['info', "We couldn't read its code.", 'So it has no blood type.']]
  const a = r.kind.includes('A'), b = r.kind.includes('B')
  out.push([a ? 'yes' : 'no', a ? 'It can call other programs.' : "It can't call other programs.", a ? 'Swaps and token transfers need this.' : 'Whatever it does, it does alone.'])
  out.push([b ? 'yes' : 'no', b ? 'It reads live network info.' : "It doesn't ask for live network info.", b ? 'Such as the time or rent.' : 'It never asks the runtime for the time or rent.'])
  if (r.unknown) out.push(['info', `It uses ${r.unknown} feature${r.unknown > 1 ? 's' : ''} we don't recognise.`, 'They may be new.'])
  return out
}

function show(r, who, chain) {
  now = { r, who, chain, type: typeOf(r, chain) }
  $('type').textContent = now.type; $('type').className = `n${now.type.length}`
  $('name').textContent = who.name; $('where').textContent = who.where
  $('facts').replaceChildren(...facts(r, chain).map(([kind, head, more]) => make('li', { className: kind }, make('strong', {}, head), make('span', {}, more))))
  const rows = [['Address', who.address], ['Upgrade key', chain ? chain.authority ?? 'None' : ''], ['Bytecode', `sBPF v${r.version}`], ['Size', `${num(r.size)} bytes${r.read ? `, ${num(r.instructions)} instructions` : ''}`], ['Last changed in slot', chain?.slot ? num(chain.slot) : ''], ['Syscalls', r.syscalls.join(', ')], ['Fingerprint (SHA-256, without padding)', r.hash]]
  $('table').tBodies[0].replaceChildren(...rows.filter(([, v]) => v).map(([k, v]) => make('tr', {}, make('th', { scope: 'row' }, k), make('td', {}, v))))
  const shareable = !!who.address
  $('copy').hidden = $('post').hidden = !shareable
  if (shareable) $('post').href = `https://x.com/intent/post?${new URLSearchParams({ text: `${who.name} is blood type ${now.type}\n\nwhat's yours?`, url: location.href })}`
  $('result').hidden = false; $('hero').classList.add('done')
}

async function run(who, get) {
  const mine = ++turn
  document.title = `${who.name}: blood type`
  $('oops').hidden = true; $('result').hidden = true; $('hero').classList.remove('done')
  $('type').textContent = ''; $('drop').classList.add('busy'); $('bar').style.width = '4%'
  try {
    const chain = await get((f) => { if (mine === turn) $('bar').style.width = `${4 + f * 92}%` })
    const r = await inspect(chain.bytes)
    if (mine !== turn) return
    const own = who.known ? null : ownName(chain.bytes)
    if (own) { who.name = own; who.where = `Name given by the program itself · ${who.where}` }
    show(r, who, 'authority' in chain ? chain : null)
  } catch (e) {
    if (mine !== turn) return
    $('type').textContent = '?'; $('type').className = 'n1'; $('oops').textContent = e.message; $('oops').hidden = false
  } finally { if (mine === turn) $('drop').classList.remove('busy') }
}

function test(address, push = true) {
  const known = KNOWN.find(([, a]) => a === address)
  if (push) history.pushState(null, '', `?p=${address}${cluster === 'devnet' ? '&on=devnet' : ''}`)
  run({ name: known && cluster === 'mainnet' ? known[0] : short(address), known: !!known && cluster === 'mainnet', address, where: `${address} · Solana ${cluster}` }, (f) => download(cluster, address, f))
}

// ---- Search ---------------------------------------------------------------------------------
const q = $('q'), list = $('list')
let picked = -1
const matches = () => { const s = q.value.trim().toLowerCase(); return s && !isAddress(q.value.trim()) ? KNOWN.filter(([n]) => n.toLowerCase().includes(s)).slice(0, 6) : [] }
function suggest() {
  const m = matches(); picked = -1
  list.replaceChildren(...m.map(([n, a], i) => { const li = make('li', { id: `o${i}`, role: 'option' }, make('b', {}, n), make('span', {}, short(a))); li.addEventListener('pointerdown', (e) => { e.preventDefault(); choose(n, a) }); return li }))
  list.hidden = !m.length; q.setAttribute('aria-expanded', String(!!m.length)); q.removeAttribute('aria-activedescendant')
}
function choose(name, address) { q.value = name; list.hidden = true; q.setAttribute('aria-expanded', 'false'); setNet('mainnet'); test(address) }
function setNet(to) { cluster = to; $('net').textContent = to === 'devnet' ? 'On devnet. Use mainnet' : 'Use devnet'; $('net').setAttribute('aria-pressed', String(to === 'devnet')) }
q.addEventListener('input', suggest)
q.addEventListener('blur', () => { list.hidden = true })
q.addEventListener('keydown', (e) => {
  const n = list.children.length
  if (e.key === 'Escape') list.hidden = true
  if (list.hidden || !n || !['ArrowDown', 'ArrowUp'].includes(e.key)) return
  e.preventDefault(); picked = (picked + (e.key === 'ArrowDown' ? 1 : n + (picked < 0 ? 1 : 0) - 1)) % n
  for (const [i, li] of [...list.children].entries()) li.setAttribute('aria-selected', String(i === picked))
  q.setAttribute('aria-activedescendant', `o${picked}`)
})
$('form').addEventListener('submit', (e) => {
  e.preventDefault()
  const s = q.value.trim(), m = matches(), hit = m[Math.max(picked, 0)]
  if (isAddress(s)) return test(s)
  if (hit) return choose(...hit)
  turn++; $('drop').classList.remove('busy'); $('result').hidden = true; $('hero').classList.remove('done'); $('type').textContent = '?'; $('type').className = 'n1'
  $('oops').textContent = s ? `We don't know "${s}" by name. Paste its program address instead.` : 'Type a name, such as Orca, or paste a program address.'; $('oops').hidden = false
})
$('chips').append('Try ', ...KNOWN.slice(0, 5).map(([n, a]) => { const b = make('button', { type: 'button' }, n); b.addEventListener('click', () => choose(n, a)); return b }))
$('net').addEventListener('click', () => { setNet(cluster === 'devnet' ? 'mainnet' : 'devnet'); q.focus() })
$('file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) { history.pushState(null, '', location.pathname); run({ name: f.name, known: true, where: 'From your computer. It stays there.' }, async () => ({ bytes: new Uint8Array(await f.arrayBuffer()) })) } e.target.value = '' })

// ---- Sharing --------------------------------------------------------------------------------
$('copy').addEventListener('click', () => copy($('copy'), location.href))
$('image').addEventListener('click', async () => {
  await document.fonts.ready
  const c = make('canvas', { width: 1600, height: 900 }), g = c.getContext('2d'), img = document.querySelector('#drop img')
  await img.decode()
  const text = (s, x, y, size, color, weight = 600, max) => { g.fillStyle = color; g.font = `${weight} ${size}px Inter, sans-serif`; g.letterSpacing = `${-size * .04}px`; g.fillText(s, x, y, max) }
  g.fillStyle = '#000'; g.fillRect(0, 0, 1600, 900); g.drawImage(img, 850, -10, 736, 920)
  g.textAlign = 'center'; text(now.type, 1212, 610, now.type.length > 2 ? 180 : 230, '#fff'); g.textAlign = 'left'
  text(now.who.name, 100, 190, 84, '#f5f5f7', 600, 780); text('Blood type', 100, 250, 34, '#86868b', 500)
  facts(now.r, now.chain).slice(0, 4).forEach(([, head], i) => text(head, 100, 400 + i * 66, 36, '#f5f5f7', 500, 780))
  text('Blood Client', 100, 800, 30, '#f5f5f7')
  c.toBlob((b) => save(`${now.who.name.replace(/[^\w-]+/g, '-')}-blood-type.png`, b), 'image/png')
})

function open() {
  const p = new URLSearchParams(location.search), a = p.get('p')
  setNet(p.get('on') === 'devnet' ? 'devnet' : 'mainnet')
  if (a && isAddress(a)) { q.value = KNOWN.find(([, k]) => k === a)?.[0] ?? a; test(a, false) }
  else { turn++; $('result').hidden = $('oops').hidden = true; $('hero').classList.remove('done'); $('type').textContent = '?'; $('type').className = 'n1' }
}
addEventListener('popstate', open); open()
