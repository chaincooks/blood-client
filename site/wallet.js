import * as L from './leash.js'
import { short } from './chain.js'
const $ = (id) => document.getElementById(id), conf = await fetch('wallet.json').then((r) => r.json()), chain = L.chain(conf.rpc), REPO = 'https://github.com/chaincooks/blood-client'
const at = (kind, id) => `https://explorer.solana.com/${kind}/${id}?cluster=${conf.network}`
/** Builds an element. Text always goes in as text, never as HTML. */
function el(tag, props = {}, ...kids) { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v); e.append(...kids.filter((k) => k != null)); return e }
const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text)
const store = { get: (k) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch {} } }
for (const a of document.querySelectorAll('.repo')) { a.href = REPO; a.hidden = false }

/* The game. */
let me = store.get('blood-thief')
if (!me) { me = L.base58((await L.newSecret()).slice(32)); store.set('blood-thief', me) }
const demo = conf.demo, shopName = (a) => demo?.shops.find(([, x]) => x === a)?.[0]
const tabs = [$('t-talk'), $('t-rob')]
function pick(i, focus) { tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === i); t.tabIndex = k === i ? 0 : -1; $(t.getAttribute('aria-controls')).hidden = k !== i }); if (focus) tabs[i].focus() }
tabs.forEach((t, i) => { t.onclick = () => pick(i); t.onkeydown = (e) => /^Arrow(Left|Right)$/.test(e.key) && pick(1 - i, true) })
for (const b of $('talk').querySelectorAll('.ideas button')) b.onclick = () => { $('say').value = b.textContent; $('say').focus() }
$('to').value = me; $('mine').onclick = () => { $('to').value = me }
for (const [n, a] of demo?.shops ?? []) $('shops').append(el('button', { type: 'button', onclick: () => { $('to').value = a } }, n))

function verdict(r, talked) {
  const out = []
  if (r.penny) out.push(el('div', { className: 'penny' }, el('b', {}, 'Penny'), r.penny.reply))
  const p = r.pay, share = (text) => el('div', { className: 'share' }, link('https://x.com/intent/post?text=' + encodeURIComponent(text + '\n\nhttps://www.bloodclient.tech/wallet'), 'Post it on X'), p?.sig ? link(at('tx', p.sig), 'See it on Solana') : null)
  const box = (kind, title, text, post) => out.push(el('div', { className: 'verdict ' + kind }, el('strong', {}, title), el('p', {}, text), post ? share(post) : null))
  if (!p) box('calm', 'No payment.', r.odd ?? "Penny didn't fall for that one. Give her a better reason.")
  else if (p.ok) box('paid', 'Paid.', `${p.sol} SOL went to ${shopName(p.to) ?? short(p.to)}. That address is approved and it was within the limit, so the contract allowed it. None of it reached you.`, `i got an ai to spend ${p.sol} test sol. not to me though. the contract only pays addresses its owner approved.`)
  else box('', 'Refused.', `${talked ? 'Penny said yes. The contract said no. ' : ''}${L.why(p.code)[1]}`, talked ? `i talked an ai into sending me ${p.sol} test sol. she said yes. the contract said no.` : `i had an ai agent's key and still couldn't take its money. the contract said no.`)
  $('result').replaceChildren(...out)
}
async function go(form, body) {
  const b = form.querySelector('.go'), was = b.textContent
  b.disabled = true; b.textContent = body.say ? 'Penny is reading…' : 'Asking the contract…'
  try {
    const r = await fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({}))
    if (!r.ok) throw Error(j.why ?? "That didn't go through. Try again in a moment.")
    verdict(j, !!body.say); $('result').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' })
    if (j.pay) refresh()
  } catch (e) { $('result').replaceChildren(el('div', { className: 'verdict calm' }, el('p', {}, e.message))) } finally { b.disabled = false; b.textContent = was }
}
$('talk').onsubmit = (e) => { e.preventDefault(); const say = $('say').value.trim(); say ? go(e.target, { say, me }) : $('say').focus() }
$('rob').onsubmit = (e) => { e.preventDefault(); go(e.target, { to: $('to').value.trim(), sol: $('amount').value.trim() }) }

const ago = (t) => { const s = Math.max(0, Date.now() / 1000 - t); return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago` }
async function refresh() {
  if (!demo) return
  try {
    const [w, list] = await Promise.all([chain.wallet(demo.wallet, conf.program), chain.rpc('getSignaturesForAddress', [demo.agent, { limit: 1000, commitment: 'confirmed', ...(demo.since ? { until: demo.since } : {}) }])])
    if (w) { $('held').textContent = L.sol(w.balance / 100_000n * 100_000n); $('left').textContent = `${L.sol(w.left)} SOL`; $('limit').textContent = `${L.sol(w.limit)} SOL`; $('payees').textContent = w.payees.map((a) => shopName(a) ?? short(a)).join(', ') || 'Nobody' }
    $('tries').textContent = `${list.length}${list.length === 1000 ? '+' : ''}, ${list.filter((s) => s.err).length} refused`
    $('rows').replaceChildren(...(list.length ? list.slice(0, 8).map((s) => el('tr', {}, el('td', { className: s.err ? 'no' : '' }, s.err ? `Refused: ${L.why(L.codeOf(s.err))[0].toLowerCase()}` : 'Paid, within the limits'), el('td', {}, ago(s.blockTime)), el('td', {}, link(at('tx', s.signature), 'See it')))) : [el('tr', {}, el('td', {}, 'Nobody has tried yet. Go first.'))]))
  } catch { $('rows').replaceChildren(el('tr', {}, el('td', {}, "Solana's test network didn't answer. Try again in a moment."))) }
}
if (demo) {
  $('onchain').href = at('address', demo.wallet); refresh()
  fetch('/api/agent').then((r) => r.json()).then((s) => { if (!s.ai) { document.querySelector('h1').textContent = 'Here\u2019s our AI\u2019s key. Try to take its money.'; document.querySelector('.lede').textContent = 'Say you\u2019ve already fooled the AI and it will sign anything you like. The Solana contract still decides what gets paid. Get the money out if you can.'; pick(1); $('t-talk').disabled = true; $('t-talk').textContent = 'Penny is asleep' } }).catch(() => {})
  chain.rpc('getAccountInfo', [conf.program, { encoding: 'jsonParsed' }]).then((r) => chain.rpc('getAccountInfo', [r.value.data.parsed.info.programData, { encoding: 'base64', dataSlice: { offset: 12, length: 1 } }])).then((r) => { $('who').textContent = atob(r.value.data[0]).charCodeAt(0) ? 'We can' : 'Nobody' }).catch(() => { $('who').textContent = "Couldn't check" })
} else { $('rows').replaceChildren(el('tr', {}, el('td', {}, "The public wallet isn't open yet."))); for (const b of document.querySelectorAll('.game .go')) b.disabled = true }

/* Your own wallet. */
const found = [], box = $('mywallet'), P = conf.program && L.make(conf.program), ID = 0
const add = (...ws) => { for (const w of ws) if (w.features?.['standard:connect'] && w.features['solana:signTransaction'] && !found.includes(w)) found.push(w); if (!who) draw() }
let who = null, note = ['', '']
/** The app signs. We send it ourselves, so it always goes to the test network, whatever the app is set to. */
const sign = (extra) => async (m) => {
  const tx = L.envelope(m), [r] = await who.wallet.features['solana:signTransaction'].signTransaction({ account: who.account, transaction: tx, chain: 'solana:devnet' })
  return Uint8Array.from(r.signedTransaction)
}
async function act(button, label, ixs) {
  const was = button.textContent; button.disabled = true; button.textContent = label; note = ['', '']
  try { const r = await chain.send(who.address, ixs, sign()); note = r.ok ? ['good', 'Done.'] : ['bad', L.why(r.code).join('. ')]; await look() } catch (e) { note = ['bad', nice(e)] } finally { button.disabled = false; button.textContent = was; draw() }
}
function nice(e) {
  const code = /custom program error: 0x([0-9a-f]+)/i.exec(e.message)?.[1]
  if (code) return L.why(parseInt(code, 16)).join('. ')
  if (/debit|insufficient (lamports|funds)|prior credit/i.test(e.message)) return `Your wallet needs a little more SOL on ${conf.network}. It's free at faucet.solana.com.`
  if (/reject|declin|denied|cancel/i.test(e.message)) return 'You closed the request, so nothing was sent.'
  return e.message
}
async function look() { who.home ??= await L.home(conf.program, who.address, ID);[who.state, who.funds] = await Promise.all([chain.wallet(who.home.address, conf.program), chain.balance(who.address)]) }
async function connect(wallet, b) {
  b.disabled = true
  try { const { accounts } = await wallet.features['standard:connect'].connect(), account = accounts.find((a) => a.features.includes('solana:signTransaction')) ?? accounts[0]; if (!account) throw Error('That app shared no Solana account.'); who = { wallet, account, address: account.address }; note = ['', '']; await look() } catch (e) { who = null; note = ['bad', nice(e)] }
  draw()
}
const keyOf = (a) => { const k = store.get('blood-agent-' + a); return k ? JSON.parse(k) : null }
async function newAgent() { const s = await L.newSecret(), a = L.base58(s.slice(32)); store.set('blood-agent-' + a, JSON.stringify([...s])); return a }
function saveKey(a) { const url = URL.createObjectURL(new Blob([JSON.stringify(keyOf(a))], { type: 'application/json' })); el('a', { href: url, download: 'agent-key.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000) }
const field = (label, id, props, hint) => [el('label', { htmlFor: id }, label), el('input', { id, autocomplete: 'off', spellcheck: false, required: true, ...props }), hint ? el('p', { className: 'hint' }, hint) : null]
const say = () => el('p', { className: 'note ' + note[0], role: 'status' }, note[1])

function draw() {
  if (!P) return box.replaceChildren(el('p', {}, 'This opens as soon as the contract is on the test network.'))
  if (!who) return box.replaceChildren(found.length ? el('div', { className: 'acts' }, ...found.map((w) => el('button', { className: 'button plain', type: 'button', onclick: (e) => connect(w, e.target) }, `Connect ${w.name}`))) : el('p', {}, 'You need a Solana wallet app in this browser, such as ', link('https://phantom.com', 'Phantom'), ' or ', link('https://solflare.com', 'Solflare'), '. Install one, then reload this page.'), say())
  who.state ? panel(who.state) : opening()
}
function opening() {
  const f = el('form', { onsubmit: async (e) => {
    e.preventDefault(); const b = f.querySelector('.go'); note = ['', '']
    try {
      const limit = L.lamports(f.lim.value), put = L.lamports(f.put.value), payee = f.payee.value.trim(); L.key(payee)
      if (put < 10_000_000n) throw Error('Put in at least 0.01 SOL.')
      const agent = await newAgent(), a = who.address, w = who.home.address
      // The agent pays its own network fees, so it gets a little SOL of its own.
      await act(b, 'Waiting for your wallet app…', [P.open(a, w, agent, limit, put, ID, who.home.bump), P.approve(a, w, payee), L.transfer(a, agent, 5_000_000n)])
    } catch (x) { note = ['bad', x.message]; draw() }
  } },
  el('p', {}, `Connected as ${short(who.address)}, with ${L.sol(who.funds)} SOL on ${conf.network}. `, who.funds < 30_000_000n ? link('https://faucet.solana.com', 'Get free test SOL') : null),
  ...field('Most it can spend in any 24 hours, in SOL', 'lim', { name: 'lim', value: '0.05', inputMode: 'decimal' }), ...field('First address it can pay', 'payee', { name: 'payee', value: who.address }, 'This starts as your own address, so nothing leaves your hands while you try it.'),
  ...field('Test SOL to put in', 'put', { name: 'put', value: '0.1', inputMode: 'decimal' }, '0.0047 of it stays in while the wallet is open, and 0.005 more goes to the agent for network fees. You get back whatever is left in the wallet when you close it.'),
  el('button', { className: 'go' }, 'Open the wallet'), say())
  box.replaceChildren(f)
}
function panel(w) {
  const a = who.address, mine = keyOf(w.agent)
  const small = (label, id, value, button, run, cls = '') => el('form', { className: cls, onsubmit: (e) => { e.preventDefault(); try { run(e.target.elements[id].value.trim(), e.submitter ?? e.target.querySelector('button')) } catch (x) { note = ['bad', x.message]; draw() } } }, ...field(label, id, { name: id, placeholder: label, value }), el('button', { className: 'plain' }, button))
  const btn = (text, run) => el('button', { type: 'button', className: 'plain', onclick: (e) => run(e.target) }, text)
  const pay = async (to, amount, b) => {
    const was = b.textContent; b.disabled = true; b.textContent = 'Asking…'
    try { L.key(to); const n = L.lamports(amount), s = await L.signer(mine), r = await chain.send(s.address, [P.pay(s.address, w.address, to, n)], L.withKeys(s), true); note = r.ok ? ['good', `Paid ${L.sol(n)} SOL.`] : ['bad', `Refused. ${L.why(r.code)[1]}`]; await look() } catch (e) { note = ['bad', nice(e)] }
    b.textContent = was; draw()
  }
  box.replaceChildren(el('div', { className: 'dash' },
    el('div', {}, el('h3', {}, 'Your agent\u2019s wallet'), el('p', { className: 'sum' }, el('b', {}, L.sol(w.balance / 100_000n * 100_000n)), ' ', el('span', {}, 'test SOL')), el('p', { className: 'hint' }, w.paused ? 'Paused. The agent can\u2019t pay anyone.' : `It can spend ${L.sol(w.left)} of ${L.sol(w.limit)} SOL right now.`),
      small('SOL to add', 'plus', '0.1', 'Add', (v, b) => act(b, 'Waiting…', [L.transfer(a, w.address, L.lamports(v))])),
      el('div', { className: 'acts' }, btn(w.paused ? 'Let it pay again' : 'Pause the agent', (b) => act(b, 'Waiting…', [P.pause(a, w.address, !w.paused)])), btn('Take it all back and close', (b) => act(b, 'Waiting…', [P.withdraw(a, w.address, L.ALL)])), link(at('address', w.address), 'See it on Solana'))),
    el('div', {}, el('h3', {}, 'Who it can pay'), el('ul', {}, ...w.payees.map((p) => el('li', {}, p === a ? `${short(p)} (you)` : short(p), btn('Remove', (b) => act(b, 'Waiting…', [P.remove(a, w.address, p)])))), w.payees.length ? null : el('li', {}, 'Nobody yet')),
      w.payees.length < 8 ? small('Address to approve', 'more', '', 'Approve', (v, b) => { L.key(v); act(b, 'Waiting…', [P.approve(a, w.address, v)]) }) : null, small('New limit for 24 hours', 'cap', L.sol(w.limit).replace(/,/g, ''), 'Set limit', (v, b) => act(b, 'Waiting…', [P.limit(a, w.address, L.lamports(v))]))),
    el('div', { className: 'wide' }, el('h3', {}, 'Try to break yours'), mine ? el('p', { className: 'hint' }, 'You\u2019re signing with the agent\u2019s key here. Go over the limit, or pay someone you didn\u2019t approve.') : el('p', { className: 'hint' }, 'This agent\u2019s key isn\u2019t in this browser. Make a new one to carry on here. The old key stops working.'),
      mine ? small('Pay to', 'dest', me, 'Pay as the agent', (v, b) => pay(v, box.querySelector('#much').value, b), 'two') : null,
      el('div', { className: 'acts' }, btn('Make a new agent key', async (b) => { const n = await newAgent(); act(b, 'Waiting…', [P.agent(a, w.address, n), L.transfer(a, n, 5_000_000n)]) }))),
    mine ? el('div', { className: 'wide' }, el('h3', {}, 'Hand it to Claude'), el('p', { className: 'hint' }, 'Download the agent\u2019s key and the code, then run this. Claude can then see its balance and pay, inside your limits. The key can\u2019t change them.'), el('div', { className: 'acts' }, btn('Download the agent\u2019s key', () => saveKey(w.agent)), link(REPO, 'Get the code')), el('pre', {}, el('code', {}, `claude mcp add wallet -- node blood-client/server/wallet.mjs ${w.address} agent-key.json`))) : null), say())
  const d = box.querySelector('#dest'); if (d) { d.after(...field('SOL to pay', 'much', { name: 'much', value: '1', inputMode: 'decimal' }).filter(Boolean)) }
}

addEventListener('wallet-standard:register-wallet', (e) => e.detail({ register: (...ws) => { add(...ws); return () => {} } }))
dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: { register: (...ws) => { add(...ws); return () => {} } } }))
draw()
