import test from 'node:test';
import assert from 'node:assert/strict';
import { Evidence, Claims, audit, FORMAT } from '../src/grounding.mjs';
import { screenPool } from '../src/agent.mjs';

function sample() {
  const ev = new Evidence(); const C = new Claims(ev);
  const p = ev.add('pool', '/pool', { reserve_in_usd: '65946.89', pool_created_at: '2026-12-02T10:00:00Z', transactions: { h24: { buys: 30, sells: 70 } } }, '2026-12-02T12:00:00Z');
  const memo = { evidence: ev.items, claims: [], findings: [], headline: [] };
  memo.headline = ['Liquidity ', C.v('usd', p, 'reserve_in_usd'), ', age ', C.d('age', 'age_hours', [[p, 'pool_created_at'], [p, '@fetchedAt']]), '.'];
  memo.findings = [{ level: 'yellow', key: 'flow', text: ['Sells are ', C.d('pct', 'sell_share_pct', [[p, 'transactions.h24.buys'], [p, 'transactions.h24.sells']]), ' of 24h trades.'] }];
  memo.claims = C.list; return memo;
}
test('honest memo passes audit', () => { const r = audit(sample()); assert.equal(r.ok, true); assert.equal(r.checked, 3); });
test('formats', () => { assert.equal(FORMAT.usd('65946.89'), '$65.9K'); assert.equal(FORMAT.age(2), '2.0 h'); assert.equal(FORMAT.pct('51.62'), '51.6%'); });
test('tampered evidence is caught', () => { const m = sample(); m.evidence[0].body.reserve_in_usd = '9999999'; const r = audit(m); assert.equal(r.ok, false); assert.match(r.failures[0], /claim 1/); });
test('edited claim text is caught', () => { const m = sample(); m.claims[0].shown = '$1.00M'; assert.equal(audit(m).ok, false); });
test('a stray number in free text is caught', () => { const m = sample(); m.findings[0].text.push(' It will 10x tomorrow.'); const r = audit(m); assert.equal(r.ok, false); assert.match(r.failures.join(), /outside a claim/); });
test('citation to a missing field is caught', () => { const m = sample(); m.claims[0].refs = [['E1', 'nope.field']]; assert.equal(audit(m).ok, false); });
test('screening rejects thin pools', () => {
  const base = { reserve_in_usd: '50000', volume_usd: { h24: '90000' }, transactions: { h24: { buys: 100, sells: 90 } } };
  assert.equal(screenPool(base), null);
  assert.equal(screenPool({ ...base, reserve_in_usd: '900' }), 'thin liquidity');
  assert.equal(screenPool({ ...base, volume_usd: { h24: '10' } }), 'no real volume');
  assert.equal(screenPool({ ...base, transactions: { h24: { buys: 5, sells: 2 } } }), 'too few trades');
});
