import test from 'node:test'
import assert from 'node:assert/strict'
import { readToken, tokenFacts } from '../site/token.js'

const K = 'DHQbYPvvJEaZ4KJrVU1YKGNsSfK2rK9ZEA5yHyk9pump', A = 'SysvarC1ock11111111111111111111111111111111'
const say = (info = {}, ext = {}, more = {}) => tokenFacts({ mint: K, name: 'X', symbol: 'X', editor: null, info: { decimals: 6, supply: '1000000', mintAuthority: null, freezeAuthority: null, ...info }, ext, ...more })
const heads = (r) => r.facts.filter(([yes]) => yes).map(([, h]) => h)

test('a token nobody controls holds no powers', () => { const r = say(); assert.equal(r.held, 0); assert.deepEqual(r.states, [false, false, false]) })
test('each power is named and counted once', () => {
  for (const [info, ext, head] of [
    [{ mintAuthority: A }, {}, 'More of it can be made.'], [{ freezeAuthority: A }, {}, 'Your tokens can be frozen.'],
    [{}, { permanentDelegate: { delegate: A } }, 'Your tokens can be taken.'],
    [{}, { transferFeeConfig: { transferFeeConfigAuthority: null, newerTransferFee: { transferFeeBasisPoints: 250 }, olderTransferFee: { transferFeeBasisPoints: 0 } } }, 'Every transfer is taxed 2.5%.'],
    [{}, { transferFeeConfig: { transferFeeConfigAuthority: A, newerTransferFee: { transferFeeBasisPoints: 0 } } }, 'A tax can be switched on.'],
    [{}, { transferHook: { authority: null, programId: A } }, 'Another program runs on every transfer.'], [{}, { transferHook: { authority: A, programId: null } }, 'A program could be added to every transfer.'],
    [{}, { pausableConfig: { authority: A, paused: false } }, 'All transfers can be paused.'], [{}, { pausableConfig: { authority: null, paused: true } }, 'All transfers are paused right now.'],
    [{}, { defaultAccountState: { accountState: 'frozen' } }, 'New holders start frozen.'], [{}, { nonTransferable: {} }, "It can't be sold or moved."],
  ]) { const r = say(info, ext); assert.deepEqual(heads(r), [head]); assert.equal(r.held, 1) }
})
test('powers that were given up are not counted', () => assert.equal(say({}, { permanentDelegate: { delegate: null }, transferHook: { authority: null, programId: null }, transferFeeConfig: { transferFeeConfigAuthority: null, newerTransferFee: { transferFeeBasisPoints: 0 } }, defaultAccountState: { accountState: 'initialized' }, pausableConfig: { authority: null, paused: false } }).held, 0))
test('an unknown feature is mentioned, never hidden', () => assert.ok(say({}, { somethingNew: {} }).facts.some(([, h]) => /don't recognise/.test(h))))
test('a name we could not read is not reported as fixed', () => assert.ok(!say({}, {}, { unread: true }).facts.some(([, h]) => /Nobody can change its name/.test(h))))
test("somebody's balance is refused", () => assert.rejects(readToken(async () => ({ value: { data: { parsed: { type: 'account' } } } }), K, {}), /own address/))
