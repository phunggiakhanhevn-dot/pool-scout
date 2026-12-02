// Pool Scout on Cloudflare Workers (free plan): cron-driven autonomous scan + read API.
// Secrets: COINGECKO_API_KEY (wrangler secret, never in the repo or the browser). KV binding: SCOUT.
import { buildMemo, scanOnce, stats } from '../src/agent.mjs';
import { makeRpc } from '../src/rpc.mjs';

const ORIGINS = new Set(['https://pool-scout.surge.sh', 'http://127.0.0.1:8797', 'http://localhost:8797']);
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const LIMIT = 10; // live memos per IP per minute

const cgFor = (env) => async (p) => {
  const pro = env.COINGECKO_PLAN !== 'demo';
  const r = await fetch((pro ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3') + p, {
    headers: { accept: 'application/json', [pro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key']: env.COINGECKO_API_KEY },
  });
  if (!r.ok) throw new Error('CoinGecko HTTP ' + r.status);
  return r.json();
};
const kv = (env) => ({
  get: (k) => env.SCOUT.get(k, 'json'),
  put: (k, v) => env.SCOUT.put(k, JSON.stringify(v)),
});
const json = (o, s = 200, extra = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...extra } });
function withCors(req, res) {
  const origin = req.headers.get('Origin') || '';
  const h = new Headers(res.headers);
  if (ORIGINS.has(origin)) h.set('access-control-allow-origin', origin);
  h.set('vary', 'Origin');
  return new Response(res.body, { status: res.status, headers: h });
}
async function limited(req) {
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  const key = new Request('https://pool-scout.internal/rl/' + ip + ':' + Math.floor(Date.now() / 60000));
  const cache = caches.default;
  const hit = await cache.match(key);
  const n = hit ? Number(await hit.text()) + 1 : 1;
  await cache.put(key, new Response(String(n), { headers: { 'cache-control': 'max-age=60' } }));
  return n > LIMIT;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scanOnce({ cg: cgFor(env), rpc: makeRpc(fetch, env.SOLANA_RPC_URL), store: kv(env) }));
  },
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    const origin = req.headers.get('Origin');
    if (req.method === 'OPTIONS') return withCors(req, new Response(null, { status: origin && !ORIGINS.has(origin) ? 403 : 204, headers: { 'access-control-allow-methods': 'GET,OPTIONS' } }));
    if (origin && !ORIGINS.has(origin)) return json({ error: 'origin not allowed' }, 403);
    const send = (o, s = 200, cache = 30) => withCors(req, json(o, s, { 'cache-control': 'public, max-age=' + cache }));

    if (u.pathname === '/api/feed') {
      const idx = (await kv(env).get('idx')) || [];
      const log = (await kv(env).get('log')) || [];
      return send({ items: idx.slice(0, 80), stats: stats(idx), total: idx.length, lastRun: log[0] || null }, 200, 20);
    }
    if (u.pathname === '/api/log') return send({ runs: ((await kv(env).get('log')) || []).slice(0, 30) }, 200, 20);
    const m = u.pathname.match(/^\/api\/memo\/([1-9A-HJ-NP-Za-km-z]{32,44})$/);
    if (m) {
      const memo = await kv(env).get('m:' + m[1]);
      const idx = (await kv(env).get('idx')) || [];
      return memo ? send({ memo, tracked: idx.find((x) => x.mint === m[1]) || null }, 200, 60) : send({ error: 'no stored memo for this token' }, 404);
    }
    if (u.pathname === '/api/live') {
      const mint = u.searchParams.get('mint') || '';
      if (!ADDR.test(mint)) return send({ error: 'not a Solana address' }, 400, 0);
      const cache = caches.default; const ck = new Request('https://pool-scout.internal/live/' + mint);
      const hit = await cache.match(ck); if (hit) return withCors(req, hit);
      if (await limited(req)) return send({ error: 'rate limited, try again in a minute' }, 429, 0);
      try {
        const memo = await buildMemo({ cg: cgFor(env), rpc: makeRpc(fetch, env.SOLANA_RPC_URL), mint });
        const res = json({ memo }, 200, { 'cache-control': 'public, max-age=120' });
        ctx.waitUntil(cache.put(ck, res.clone()));
        return withCors(req, res);
      } catch (e) { return send({ error: String(e.message || e).slice(0, 160) }, 502, 0); }
    }
    return send({ ok: true, app: 'pool-scout-api' });
  },
};
