// Local runner: serves the web UI and the same API as the Worker, with a scan loop every 30 minutes.
//   node server.mjs            -> http://127.0.0.1:8797
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, makeCg, makeNodeRpc, fileStore } from './src/node-env.mjs';
import { buildMemo, scanOnce, stats } from './src/agent.mjs';
loadEnv();
const root = path.dirname(fileURLToPath(import.meta.url));
const cg = makeCg(), rpc = makeNodeRpc(), store = fileStore();
const PORT = Number(process.env.PORT || 8797);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const send = (res, o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
let scanning = false;
async function scan() { if (scanning) return; scanning = true; try { const e = await scanOnce({ cg, rpc, store }); console.log(new Date().toISOString(), 'scan:', e.memos.length, 'memos,', e.blocked.length, 'blocked'); } catch (e) { console.error('scan failed:', e.message); } scanning = false; }
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end("window.POOL_SCOUT_API = '';"); }
    if (u.pathname === '/api/feed') { const idx = (await store.get('idx')) || []; const log = (await store.get('log')) || []; return send(res, { items: idx.slice(0, 80), stats: stats(idx), total: idx.length, lastRun: log[0] || null }); }
    if (u.pathname === '/api/log') return send(res, { runs: ((await store.get('log')) || []).slice(0, 30) });
    let m = u.pathname.match(/^\/api\/memo\/([1-9A-HJ-NP-Za-km-z]{32,44})$/);
    if (m) { const memo = await store.get('m:' + m[1]); const idx = (await store.get('idx')) || []; return memo ? send(res, { memo, tracked: idx.find((x) => x.mint === m[1]) || null }) : send(res, { error: 'no stored memo' }, 404); }
    if (u.pathname === '/api/live') {
      const mint = u.searchParams.get('mint') || ''; if (!ADDR.test(mint)) return send(res, { error: 'not a Solana address' }, 400);
      return send(res, { memo: await buildMemo({ cg, rpc, mint }) });
    }
    const file = path.join(root, 'web', u.pathname === '/' ? 'index.html' : u.pathname.replace(/\.\./g, ''));
    if (fs.existsSync(file) && fs.statSync(file).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); return fs.createReadStream(file).pipe(res); }
    res.writeHead(404); res.end('not found');
  } catch (e) { send(res, { error: String(e.message || e).slice(0, 160) }, 502); }
}).listen(PORT, '127.0.0.1', () => { console.log('Pool Scout on http://127.0.0.1:' + PORT); scan(); setInterval(scan, 30 * 60 * 1000); });
