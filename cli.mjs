#!/usr/bin/env node
// node cli.mjs memo <mint>   -> grounded memo for any Solana token
// node cli.mjs scan          -> one autonomous scan cycle (saves to ./data)
import { loadEnv, makeCg, makeNodeRpc, fileStore } from './src/node-env.mjs';
import { buildMemo, scanOnce } from './src/agent.mjs';
loadEnv();
const [cmd, arg] = process.argv.slice(2);
const L = { red: '\x1b[31mRED   \x1b[0m', yellow: '\x1b[33mYELLOW\x1b[0m', green: '\x1b[32mGREEN \x1b[0m' };
const render = (m, segs) => segs.map((s) => (typeof s === 'string' ? s : `${m.claims.find((c) => c.n === s.claim).shown}[c${s.claim}]`)).join('');
if (cmd === 'memo' && arg) {
  const m = await buildMemo({ cg: makeCg(), rpc: makeNodeRpc(), mint: arg });
  console.log(`\n${m.name} ${m.symbol}  ${m.verdict}\n${render(m, m.headline)}\n`);
  for (const f of m.findings) console.log(`${L[f.level]} ${render(m, f.text)}`);
  console.log(`\nEvidence: ${m.evidence.map((e) => `${e.id} ${e.endpoint}`).join('\n          ')}`);
  console.log(`\nAudit: ${m.audit.ok ? 'PASS' : 'FAIL'} - ${m.audit.checked} claims re-derived from evidence${m.audit.failures.length ? '\n' + m.audit.failures.join('\n') : ''}`);
  process.exit(m.audit.ok ? 0 : 2);
} else if (cmd === 'scan') {
  const e = await scanOnce({ cg: makeCg(), rpc: makeNodeRpc(), store: fileStore() });
  console.log(JSON.stringify(e, null, 1));
} else { console.log('usage: node cli.mjs memo <mint> | node cli.mjs scan'); process.exit(1); }
