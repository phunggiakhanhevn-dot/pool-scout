import test from 'node:test';
import assert from 'node:assert/strict';
import { stats } from '../src/agent.mjs';

test('stats counts 6h and 24h outcomes per verdict', () => {
  const idx = [
    { verdict: 'AVOID', out: { h6: { priceChg: -90, collapsed: true } } },
    { verdict: 'AVOID', out: { h6: { priceChg: 5, collapsed: false }, h24: { priceChg: 7, collapsed: false } } },
    { verdict: 'CLEAR' },
  ];
  const s = stats(idx);
  assert.equal(s.AVOID.calls, 2);
  assert.equal(s.AVOID.scored6h, 2);
  assert.equal(s.AVOID.collapsed6h, 1);
  assert.equal(s.AVOID.scored24h, 1);
  assert.equal(s.CLEAR.scored6h, 0);
  assert.equal(s.CLEAR.medianPriceChg6h, null);
});
