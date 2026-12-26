import { $, REPO, make, num, inspect, copy, save } from './core.js'
import { tokenFacts } from './token.js'
import { KNOWN, isAddress, short, download, ownName, typeOf, facts } from './chain.js'

// ---- Showing it -----------------------------------------------------------------------------
let now = null, turn = 0
/** A drop of blood in a well, as circles. It clumps for yes, and stays smooth for no. */
function drops(id, state, seed) {
  let x = (parseInt(seed.slice(0, 7), 16) ^ (id.charCodeAt(5) * 7919)) || 1
  const random = () => (x = (x * 48271) % 2147483647) / 2147483647
  if (state === false) return [[50, 50, 34, '#b4101a'], [41, 39, 11, '#c93039']]
  if (!state) return []
  return [[50, 50, 34, '#efb1ab'], ...Array.from({ length: 70 }, (_, i) => { const a = random() * 6.283, d = Math.sqrt(random()) * 31; return [50 + d * Math.cos(a), 50 + d * Math.sin(a), 1.4 + random() * 4.2, i % 3 ? '#b4101a' : '#8c0a13'] })]
}
const WELLS = ['well-a', 'well-b', 'well-d']
const PROGRAM = { kind: 'Blood type', wells: [['A', 'Calls other programs'], ['B', 'Reads live network info'], ['+', 'Code can be changed']], fine: "Analysed in your browser by 52 KB of WebAssembly, written in Blood. A type says what a program can do. It isn't a safety rating." }
const TOKEN = { kind: 'Powers still held', wells: [['Mint', 'More can be made'], ['Freeze', 'Yours can be frozen'], ['Take', 'Yours can be taken or taxed']], fine: "Read straight from Solana. This shows who has power over the token itself. It doesn't show who owns how much, whether you can sell, or whether a lock is real, so 0 doesn't mean safe." }
function dress(look) {
  $('kind').textContent = look.kind; $('fine').textContent = look.fine
  WELLS.forEach((id, i) => { $(id).querySelector('b').textContent = look.wells[i][0]; $(id).querySelector('p').textContent = look.wells[i][1] })
}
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
  now = { look: PROGRAM, facts: facts(r, chain), seed: r.hash, who, states, type: typeOf(r, chain), post: `${who.name} is blood type ${typeOf(r, chain)}\n\nwhat's yours?` }
  $('type').textContent = r.read ? now.type : "Can't be typed"; $('type').className = r.read ? '' : 'none'
  const rows = [['Address', who.address], ['Upgrade key', chain ? chain.authority ?? 'None' : ''], ['Bytecode', `sBPF v${r.version}`], ['Size', `${num(r.size)} bytes${r.read ? `, ${num(r.instructions)} instructions` : ''}`], ['Last changed in slot', chain?.slot ? num(chain.slot) : ''], ['Syscalls', r.syscalls.join(', ')], ['Fingerprint', r.hash, 'SHA-256 without padding. Compare it with a build you trust.']]
  reveal(rows)
}

function showToken(t, who) {
  const list = tokenFacts(t), n = String(list.held)
  now = { look: TOKEN, facts: list.facts, seed: list.seed, who, states: list.states, type: n, post: `${who.name}: ${n} power${n === '1' ? '' : 's'} still held over the token\n\ncheck yours` }
  $('type').textContent = n; $('type').className = ''
  reveal([['Address', who.address], ...list.rows])
}

/** Puts `now` on the page. */
function reveal(rows) {
  const { who } = now
  dress(now.look); wells(now.states, now.seed)
  $('specimen').textContent = who.name; $('source').textContent = who.where
  $('facts').replaceChildren(...now.facts.map(([yes, head, more]) => make('li', { className: yes ? 'yes' : '' }, make('strong', {}, head), make('span', {}, more))))
  $('results').tBodies[0].replaceChildren(...rows.filter(([, v]) => v).map(([k, v, more]) => make('tr', {}, make('th', { scope: 'row' }, k), make('td', {}, v, more && make('small', {}, more)))))
  $('copy').hidden = $('post').hidden = !who.link
  if (who.link) $('post').href = `https://x.com/intent/post?${new URLSearchParams({ text: now.post, url: location.href })}`
  $('found').hidden = false; $('status').textContent = ''
}

const button = document.querySelector('#form button')
function clear(message = '', bad = false) {
  $('found').hidden = true; dress(PROGRAM); $('type').textContent = '?'; $('type').className = ''; wells([null, null, null], '1')
  $('status').textContent = message; $('status').className = bad ? 'bad' : ''
}
async function run(who, get) {
  const mine = ++turn
  document.title = `${who.name}: who can change it?`
  clear('Drawing a sample…'); $('specimen').textContent = who.name; $('source').textContent = who.where; button.disabled = true
  try {
    const chain = await get((f) => { if (mine === turn) $('status').textContent = `Drawing a sample… ${Math.round(f * 100)}%` })
    if (chain.token) { if (mine !== turn) return; if (!who.known && chain.token.name) { who.name = chain.token.name; who.where += '. The token gives itself this name, and anyone can copy one.' } return showToken(chain.token, who) }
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
  clear(s ? `We don't know "${s}" by name. Paste its address instead.` : 'Paste a token or program address, or type a name such as Orca.', true)
})
const pick = (text, f) => { const b = make('button', { type: 'button' }, text); b.addEventListener('click', f); return b }
const ours = (name) => { history.pushState(null, '', location.pathname); run({ name: `${name}, our example`, known: true, where: 'this site' }, async () => ({ bytes: new Uint8Array(await (await fetch(`programs/${name}.so`)).arrayBuffer()) })) }
const file = make('input', { type: 'file', accept: '.so', id: 'file' })
$('tries').append(...['USDC', 'Bonk', 'Jupiter', 'Orca', 'Pump.fun'].flatMap((n) => [pick(n, () => choose(...KNOWN.find(([k]) => k === n))), ', ']), pick('our own token', () => choose(...KNOWN.at(-1))), ', ', pick('our escrow', () => ours('escrow')), ' or ', make('label', { className: 'file' }, 'a .so file', file))
file.addEventListener('change', () => { const f = file.files[0]; if (f) { history.pushState(null, '', location.pathname); run({ name: f.name, known: true, where: 'your computer (it stays there)' }, async () => ({ bytes: new Uint8Array(await f.arrayBuffer()) })) } file.value = '' })

// ---- Sharing --------------------------------------------------------------------------------
$('copy').addEventListener('click', () => copy($('copy'), location.href))
$('image').addEventListener('click', async () => {
  await Promise.all(['800 40px Archivo', '500 40px Archivo'].map((f) => document.fonts.load(f)))
  const c = make('canvas', { width: 1600, height: 900 }), g = c.getContext('2d')
  const text = (s, x, y, size, color, weight, max, stretch = 'expanded') => { g.fillStyle = color; g.font = `${weight} ${size}px Archivo, sans-serif`; g.fontStretch = stretch; g.letterSpacing = `${weight > 700 ? -size * .03 : 0}px`; g.fillText(s, x, y, max) }
  g.fillStyle = '#b4101a'; g.fillRect(0, 0, 1600, 900); g.fillStyle = '#fff'; g.fillRect(1000, 0, 600, 900)
  text(now.look.kind, 90, 130, 34, '#fff', 500, 800, 'normal'); text(now.type, 78, 400, now.look === TOKEN || now.type.length > 2 ? 330 : 380, '#fff', 800, 860)
  text(now.who.name, 90, 530, 72, '#fff', 800, 830)
  now.facts.slice(0, 4).forEach(([, head], i) => text(head, 90, 612 + i * 48, 32, '#fff', 500, 830, 'normal'))
  text('Blood Client', 90, 840, 32, '#fff', 800); text('Not a safety rating', 660, 840, 28, '#fff', 500, 300, 'normal')
  WELLS.forEach((id, i) => {
    const y = 50 + i * 272, k = 2.4
    g.fillStyle = '#fbe9e6'; g.beginPath(); g.arc(1070 + 120, y + 120, 120, 0, 7); g.fill()
    for (const [cx, cy, r, fill] of drops(id, now.states[i], now.seed)) { g.fillStyle = fill; g.beginPath(); g.arc(1070 + cx * k, y + cy * k, r * k, 0, 7); g.fill() }
    const s = now.states[i]; text(now.look.wells[i][0], 1345, y + 115, now.look === TOKEN ? 52 : 76, '#26090b', 800, 230); text(s === true ? 'Yes' : s === false ? 'No' : s, 1345, y + 165, 32, s === true ? '#b4101a' : '#6f4a4c', 500, 230, 'normal')
  })
  c.toBlob((b) => save(`${now.who.name.replace(/[^\w-]+/g, '-')}-${now.look === TOKEN ? 'token' : 'blood-type'}.png`, b), 'image/png')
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
