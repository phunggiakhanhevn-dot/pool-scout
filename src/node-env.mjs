// Node adapters: CoinGecko client (key from env, never logged), file store.
import fs from 'node:fs';
import path from 'node:path';
import { makeRpc } from './rpc.mjs';

export function loadEnv(file = '.env') {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}
export function makeCg() {
  const key = process.env.COINGECKO_API_KEY; const plan = process.env.COINGECKO_PLAN === 'demo' ? 'demo' : 'pro';
  if (!key) throw new Error('Set COINGECKO_API_KEY in .env (see .env.example)');
  const base = plan === 'pro' ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
  const header = plan === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key';
  return async (p) => {
    const r = await fetch(base + p, { headers: { accept: 'application/json', [header]: key } });
    if (!r.ok) throw new Error(`CoinGecko HTTP ${r.status} for ${p.split('?')[0].replace(/[1-9A-HJ-NP-Za-km-z]{32,}/g, '…')}`);
    return r.json();
  };
}
export const makeNodeRpc = () => makeRpc(fetch, process.env.SOLANA_RPC_URL);
export function fileStore(dir = 'data') {
  fs.mkdirSync(dir, { recursive: true });
  const f = (k) => path.join(dir, k.replace(/[^A-Za-z0-9_-]/g, '_') + '.json');
  return {
    async get(k) { try { return JSON.parse(fs.readFileSync(f(k), 'utf8')); } catch { return null; } },
    async put(k, v) { fs.writeFileSync(f(k), JSON.stringify(v)); },
  };
}
