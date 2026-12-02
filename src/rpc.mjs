// Solana JSON-RPC with fallback across public endpoints (read-only methods only).
export const PUBLIC_RPCS = [
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com',
  'https://1rpc.io/sol',
  'https://solana.api.pocket.network',
  'https://solana.leorpc.com/?api_key=FREE',
];
const BAD = /blocked|forbidden|unauthorized|api key|personal token|excluded from account|not available|paid plan|upgrade|missing or invalid|internal json-rpc|too many requests|rate limit|will not serve/i;

export function makeRpc(fetchFn, extraUrl) {
  const urls = [extraUrl, ...PUBLIC_RPCS].filter(Boolean);
  return async function rpc(method, params) {
    let lastErr = 'no Solana RPC available';
    for (const url of urls.slice(0, 5)) {
      try {
        const r = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
        const text = await r.text();
        if ([401, 403, 429, 502, 503].includes(r.status)) { lastErr = 'HTTP ' + r.status; continue; }
        let j; try { j = JSON.parse(text); } catch { lastErr = 'bad JSON'; continue; }
        if (j.error) { lastErr = String(j.error.message || 'rpc error'); if (BAD.test(lastErr)) continue; throw new Error(lastErr); }
        return j.result;
      } catch (e) { lastErr = e.message || String(e); }
    }
    throw new Error(lastErr);
  };
}
