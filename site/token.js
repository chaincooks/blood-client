// Reads who still has power over a token: who can make more, freeze yours, take them, or tax them.
export const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']
const METADATA = 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s'
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const short = (s) => `${s.slice(0, 4)}\u2026${s.slice(-4)}`
const text = (s) => new TextEncoder().encode(s)
const clean = (s) => s.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 40)
function bytes32(s) { let n = 0n; for (const c of s) n = n * 58n + BigInt(ALPHABET.indexOf(c)); return Uint8Array.from({ length: 32 }, (_, i) => Number(n >> BigInt(8 * (31 - i)) & 255n)) }

/** Where Metaplex keeps a token's name: the first address off the curve, counting down from 255. */
async function metadataAddress(mint, { base58, onCurve }) {
  const parts = [text('metadata'), bytes32(METADATA), bytes32(mint)]
  for (let bump = 255; bump >= 0; bump--) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob([...parts, Uint8Array.of(bump), bytes32(METADATA), text('ProgramDerivedAddress')]).arrayBuffer()))
    if (!onCurve(h)) return base58(h)
  }
}

function metaplex(d, base58) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength); let o = 65
  const str = () => { const n = v.getUint32(o, true), s = new TextDecoder().decode(d.subarray(o + 4, o + 4 + n)).replaceAll('\0', ''); o += 4 + n; return s }
  const name = clean(str()), symbol = clean(str()); str(); o += 2
  if (d[o++]) o += 4 + v.getUint32(o, true) * 34
  return { name, symbol, editor: d[o + 1] ? base58(d.subarray(1, 33)) : null }
}

export async function readToken(rpc, mint, tools) {
  const v = (await rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }])).value, p = v?.data?.parsed
  if (p?.type === 'account') throw Error("That's somebody's balance of a token. Paste the token's own address.")
  if (p?.type !== 'mint') throw Error("We couldn't read that token.")
  const ext = Object.fromEntries((p.info.extensions ?? []).map((e) => [e.extension, e.state ?? {}]))
  let named = { unread: true }
  if (ext.tokenMetadata) named = { name: clean(ext.tokenMetadata.name), symbol: clean(ext.tokenMetadata.symbol), editor: ext.tokenMetadata.updateAuthority }
  else try {
    const m = (await rpc('getAccountInfo', [await metadataAddress(mint, tools), { encoding: 'base64' }])).value
    named = m?.owner === METADATA ? metaplex(Uint8Array.from(atob(m.data[0]), (c) => c.charCodeAt(0)), tools.base58) : { none: true }
  } catch { /* The name is a detail. The rest still stands. */ }
  return { ...named, mint, info: p.info, ext, newer: v.owner === TOKEN_PROGRAMS[1] }
}

const KNOWN = ['mintCloseAuthority', 'permanentDelegate', 'transferFeeConfig', 'transferHook', 'defaultAccountState', 'pausableConfig', 'nonTransferable', 'metadataPointer', 'tokenMetadata', 'confidentialTransferMint', 'confidentialTransferFeeConfig', 'interestBearingConfig', 'scaledUiAmountConfig', 'groupPointer', 'groupMemberPointer', 'tokenGroup', 'tokenGroupMember']

/** What to say about a token. `held` counts the powers somebody still has. */
export function tokenFacts(t) {
  const { info, ext } = t, f = []
  const by = (k) => `${short(k)} can do this at any time.`
  if (t.mint === 'So11111111111111111111111111111111111111112') f.push([null, 'Anyone can make it, by wrapping SOL.', 'Each one is backed by one SOL.'])
  else f.push(info.mintAuthority ? [true, 'More of it can be made.', by(info.mintAuthority)] : [false, 'Nobody can make more of it.', 'The supply can only stay the same or shrink.'])
  f.push(info.freezeAuthority ? [true, 'Your tokens can be frozen.', `${short(info.freezeAuthority)} can stop you moving or selling them.`] : [false, 'Nobody can freeze yours.', 'No one holds the freeze key.'])
  const fee = ext.transferFeeConfig, rate = fee ? Math.max(fee.newerTransferFee?.transferFeeBasisPoints ?? 0, fee.olderTransferFee?.transferFeeBasisPoints ?? 0) / 100 : 0
  const hook = ext.transferHook, take = []
  if (ext.permanentDelegate?.delegate) take.push([true, 'Your tokens can be taken.', `${short(ext.permanentDelegate.delegate)} can move or destroy anyone's tokens without asking.`])
  if (rate) take.push([true, `Every transfer is taxed ${rate}%.`, fee.transferFeeConfigAuthority ? `${short(fee.transferFeeConfigAuthority)} can change the rate.` : 'Nobody can change the rate.'])
  else if (fee?.transferFeeConfigAuthority) take.push([true, 'A tax can be switched on.', `It's 0% now. ${short(fee.transferFeeConfigAuthority)} can raise it.`])
  if (!take.length) take.push([false, "Nobody can take or tax yours.", 'The token has no such power built in.'])
  const more = []
  if (ext.pausableConfig?.authority || ext.pausableConfig?.paused) more.push([true, ext.pausableConfig.paused ? 'All transfers are paused right now.' : 'All transfers can be paused.', ext.pausableConfig.authority ? by(ext.pausableConfig.authority) : 'Nobody can restart them.'])
  if (hook?.programId || hook?.authority) more.push([true, hook.programId ? 'Another program runs on every transfer.' : 'A program could be added to every transfer.', hook.programId ? `${short(hook.programId)} can block a transfer.` : `${short(hook.authority)} can add one, and it could block you.`])
  if (ext.defaultAccountState?.accountState === 'frozen') more.push([true, 'New holders start frozen.', 'Somebody has to approve each one.'])
  if ('nonTransferable' in ext) more.push([true, "It can't be sold or moved.", 'Transfers are switched off for good.'])
  const odd = Object.keys(ext).filter((k) => !KNOWN.includes(k) && k !== 'pausableConfig')
  if (odd.length) more.push([null, `It has ${odd.length} feature${odd.length > 1 ? 's' : ''} we don't recognise.`, 'So this list may be missing something.'])
  const name = t.unread ? [null, "We couldn't check its name.", 'Try again in a moment.'] : t.none ? [null, "It doesn't have a name on chain.", ''] : t.editor ? [true, 'Its name and picture can be changed.', `By ${short(t.editor)}.`] : [false, 'Nobody can change its name or picture.', "But anyone can make another token with the same name."]
  const facts = [...f, ...take, ...more, name], supply = BigInt(info.supply), unit = 10n ** BigInt(info.decimals)
  return {
    facts, held: facts.filter(([yes]) => yes).length, states: [t.mint === 'So11111111111111111111111111111111111111112' ? 'Anyone' : !!info.mintAuthority, !!info.freezeAuthority, take[0][0]],
    seed: [...bytes32(t.mint)].map((b) => b.toString(16).padStart(2, '0')).join(''),
    rows: [['Name', [t.name, t.symbol && `(${t.symbol})`].filter(Boolean).join(' ')], ['Supply', (supply / unit).toLocaleString('en-US')], ['Mint key', info.mintAuthority ?? 'None'], ['Freeze key', info.freezeAuthority ?? 'None'], ['Name key', t.unread || t.none ? '' : t.editor ?? 'None'], ['Standard', t.newer ? 'Token-2022' : 'SPL Token'], ['Extensions', Object.keys(ext).join(', ')]],
  }
}
