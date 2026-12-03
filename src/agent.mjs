// Pool Scout agent: perceive (CoinGecko onchain data) -> screen -> investigate (tools) ->
// write a grounded memo -> audit it -> publish -> later, check what happened (track record).
import { Evidence, Claims, audit } from './grounding.mjs';

export const CFG = {
  screen: { minLiquidityUsd: 15000, minVolume24hUsd: 10000, minTrades24h: 40, maxAgeHours: 72 },
  rules: {
    liquidityRedUsd: 10000, liquidityYellowUsd: 50000, youngYellowHours: 6,
    top10RedPct: 60, top10YellowPct: 35, top1RedPct: 25, top1YellowPct: 10,
    sellShareYellowPct: 60, volumeToLiquidityYellow: 40, drawdownRedPct: 70, drawdownYellowPct: 40,
    gtScoreYellow: 50, feeRedBps: 500,
  },
  maxMemosPerRun: 5,
  collapsePct: -80,
};
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DANGEROUS_EXT = new Set(['permanentDelegate', 'transferHook', 'nonTransferable', 'pausableConfig', 'confidentialTransferMint']);

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));

// ---- tool layer: every call is traced and returns evidence-ready data -------------------
function tools({ cg, rpc, trace }) {
  const run = async (tool, args, fn) => {
    const t0 = Date.now();
    try { const out = await fn(); trace.push({ tool, args, ok: true, ms: Date.now() - t0 }); return out; }
    catch (e) { trace.push({ tool, args, ok: false, ms: Date.now() - t0, error: String(e.message || e).slice(0, 120) }); return null; }
  };
  return {
    megafilter: async () => {
      const pages = [];
      for (const page of [1, 2]) {
        const r = await run('coingecko.megafilter', { networks: 'solana', page, created_within_h: CFG.screen.maxAgeHours }, () =>
          cg(`/onchain/pools/megafilter?networks=solana&page=${page}&sort=h24_volume_usd_desc&reserve_in_usd_min=2000&pool_created_hour_max=${CFG.screen.maxAgeHours}&include=base_token`));
        if (r) pages.push(r);
      }
      return pages.length ? { data: pages.flatMap((p) => p.data || []), included: pages.flatMap((p) => p.included || []) } : null;
    },
    mints: (list) => run('solana.getMultipleAccounts', { count: list.length }, () => rpc('getMultipleAccounts', [list, { encoding: 'jsonParsed' }])),
    tokenPools: (mint) => run('coingecko.token_pools', { mint }, () => cg(`/onchain/networks/solana/tokens/${mint}/pools?page=1`)),
    info: (mint) => run('coingecko.token_info', { mint }, () => cg(`/onchain/networks/solana/tokens/${mint}/info`)),
    holders: (mint) => run('coingecko.top_holders', { mint, holders: 5 }, () => cg(`/onchain/networks/solana/tokens/${mint}/top_holders?holders=5`)),
    ohlcv: (pool) => run('coingecko.ohlcv_hour', { pool, limit: 24 }, () => cg(`/onchain/networks/solana/pools/${pool}/ohlcv/hour?aggregate=1&limit=24`)),
    multi: (mints) => run('coingecko.tokens_multi', { count: mints.length }, () => cg(`/onchain/networks/solana/tokens/multi/${mints.join(',')}`)),
    mint: (mint) => run('solana.getAccountInfo', { mint }, () => rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }])),
  };
}

const POOL_KEYS = ['name', 'address', 'pool_created_at', 'base_token_price_usd', 'fdv_usd', 'market_cap_usd', 'reserve_in_usd', 'price_change_percentage', 'transactions', 'volume_usd'];
function slimPool(p) {
  const a = p.attributes; const out = pick(a, POOL_KEYS);
  out.transactions = { h1: a.transactions?.h1, h24: a.transactions?.h24 };
  out.volume_usd = { h1: a.volume_usd?.h1, h24: a.volume_usd?.h24 };
  out.price_change_percentage = { h1: a.price_change_percentage?.h1, h24: a.price_change_percentage?.h24 };
  return out;
}

// ---- screening (cheap, from megafilter data only) --------------------------------------
export function screenPool(a) {
  const s = CFG.screen;
  const trades = (a.transactions?.h24?.buys || 0) + (a.transactions?.h24?.sells || 0);
  if (Number(a.reserve_in_usd) < s.minLiquidityUsd) return 'thin liquidity';
  if (Number(a.volume_usd?.h24) < s.minVolume24hUsd) return 'no real volume';
  if (trades < s.minTrades24h) return 'too few trades';
  return null;
}

// ---- the memo ---------------------------------------------------------------------------
export async function buildMemo({ cg, rpc, mint, pool, chain, nowIso = new Date().toISOString() }) {
  if (!ADDR.test(mint)) throw new Error('not a Solana address');
  const trace = []; const T = tools({ cg, rpc, trace });
  const ev = new Evidence(); const C = new Claims(ev);
  let name = null, symbol = null;

  // 1. pool
  let poolObj = pool;
  if (!poolObj) {
    const r = await T.tokenPools(mint);
    const list = (r?.data || []).filter((p) => p.relationships?.base_token?.data?.id === 'solana_' + mint);
    list.sort((a, b) => Number(b.attributes.reserve_in_usd) - Number(a.attributes.reserve_in_usd));
    poolObj = list[0] || (r?.data || [])[0];
    if (poolObj) name = poolObj.attributes.name.split(' / ')[0];
  }
  if (!poolObj) throw new Error('CoinGecko knows no pool for this token');
  const pa = poolObj.attributes;
  const ePool = ev.add('Deepest pool', `/onchain/networks/solana/pools/${pa.address}`, slimPool(poolObj), nowIso);
  const poolAddr = pa.address;

  // 2. other tools (independent -> run in parallel)
  const [infoR, holdersR, ohlcvR, mintR] = await Promise.all([T.info(mint), T.holders(mint), T.ohlcv(poolAddr), chain === undefined ? T.mint(mint) : Promise.resolve(chain ? { value: chain } : null)]);
  let eInfo = null, eHold = null, eOhlcv = null, eChain = null;
  if (infoR?.data) {
    const a = infoR.data.attributes; symbol = a.symbol; name = a.name || name;
    eInfo = ev.add('Token info', `/onchain/networks/solana/tokens/${mint}/info`, pick(a, ['name', 'symbol', 'gt_score', 'gt_verified', 'categories', 'holders', 'mint_authority', 'freeze_authority', 'is_honeypot', 'developer_holding_percentage', 'websites', 'twitter_handle', 'telegram_handle']), nowIso);
  }
  if (holdersR?.data?.attributes?.holders?.length) {
    eHold = ev.add('Top holders', `/onchain/networks/solana/tokens/${mint}/top_holders`, { holders: holdersR.data.attributes.holders.slice(0, 5).map((h) => pick(h, ['rank', 'address', 'label', 'percentage'])) }, nowIso);
  }
  const rows = ohlcvR?.data?.attributes?.ohlcv_list;
  if (rows?.length >= 6) eOhlcv = ev.add('Hourly candles (24)', `/onchain/networks/solana/pools/${poolAddr}/ohlcv/hour`, { rows: rows.slice(0, 24) }, nowIso);
  const mv = mintR?.value;
  if (mv?.data?.parsed?.type === 'mint') {
    const i = mv.data.parsed.info; const exts = (i.extensions || []).map((x) => x.extension);
    const fee = (i.extensions || []).find((x) => x.extension === 'transferFeeConfig');
    eChain = ev.add('On-chain mint account (Solana RPC)', `solana:getAccountInfo(${mint})`, {
      program: mv.data.program, mintAuthority: i.mintAuthority || 'revoked', freezeAuthority: i.freezeAuthority || 'revoked',
      extensionNames: exts.length ? exts.join(', ') : 'none',
      feeBps: fee ? Math.max(Number(fee.state?.newerTransferFee?.transferFeeBasisPoints || 0), Number(fee.state?.olderTransferFee?.transferFeeBasisPoints || 0)) : 0,
      dangerous: exts.filter((e) => DANGEROUS_EXT.has(e)).join(', ') || 'none',
    }, nowIso);
  }

  // 3. findings (rules). Every number is a claim.
  const R = CFG.rules; const F = [];
  const add = (level, key, text) => F.push({ level, key, text });
  const liq = Number(pa.reserve_in_usd);
  const liqC = C.v('usd', ePool, 'reserve_in_usd');
  if (liq < R.liquidityRedUsd) add('red', 'liquidity', ['Only ', liqC, ' of liquidity in the deepest pool. Selling more than a few hundred dollars would move the price a lot.']);
  else if (liq < R.liquidityYellowUsd) add('yellow', 'liquidity', ['Liquidity is thin: ', liqC, ' in the deepest pool.']);
  else add('green', 'liquidity', ['Liquidity is healthy: ', liqC, ' in the deepest pool.']);

  const ageH = (Date.parse(nowIso) - Date.parse(pa.pool_created_at)) / 3.6e6;
  const ageC = C.d('age', 'age_hours', [[ePool, 'pool_created_at'], [ePool, '@fetchedAt']]);
  if (ageH < R.youngYellowHours) add('yellow', 'age', ['The pool is only ', ageC, ' old. There is no price history to learn from yet.']);
  else add('green', 'age', ['The pool has existed for ', ageC, '.']);

  const tx = pa.transactions.h24; const trades = tx.buys + tx.sells;
  const sellC = C.d('pct', 'sell_share_pct', [[ePool, 'transactions.h24.buys'], [ePool, 'transactions.h24.sells']]);
  const sellShare = (100 * tx.sells) / trades;
  if (sellShare > R.sellShareYellowPct) add('yellow', 'flow', ['Sells make up ', sellC, ' of the last 24h trades (', C.v('int', ePool, 'transactions.h24.sells'), ' sells vs ', C.v('int', ePool, 'transactions.h24.buys'), ' buys).']);
  else add('green', 'flow', ['Trading is balanced: sells are ', sellC, ' of the last 24h trades (', C.v('int', ePool, 'transactions.h24.buys'), ' buys, ', C.v('int', ePool, 'transactions.h24.sells'), ' sells).']);

  const vl = Number(pa.volume_usd.h24) / liq;
  if (vl > R.volumeToLiquidityYellow) add('yellow', 'wash', ['24h volume is ', C.d('ratio', 'div', [[ePool, 'volume_usd.h24'], [ePool, 'reserve_in_usd']]), ' the pool liquidity. That pattern is common with wash trading or a short-lived pump.']);

  if (eOhlcv) {
    const dd = ((r) => { const hi = Math.max(...r.map((x) => x[2])); return (100 * (hi - r[0][4])) / hi; })(rows.slice(0, 24));
    const ddC = C.d('pct', 'drawdown_pct', [[eOhlcv, 'rows']]);
    if (dd > R.drawdownRedPct) add('red', 'drawdown', ['The price is ', ddC, ' below its high of the latest day of hourly candles.']);
    else if (dd > R.drawdownYellowPct) add('yellow', 'drawdown', ['The price is ', ddC, ' below its high of the latest day of hourly candles.']);
    else add('green', 'drawdown', ['The price is only ', ddC, ' below its high of the latest day of hourly candles.']);
  } else add('yellow', 'drawdown', ['Not enough hourly candles yet to judge the price path.']);

  if (eInfo) {
    const info = infoR.data.attributes;
    const top10 = Number(info.holders?.distribution_percentage?.top_10);
    if (isFinite(top10)) {
      const c = C.v('pct', eInfo, 'holders.distribution_percentage.top_10');
      if (top10 > R.top10RedPct) add('red', 'holders', ['The ten biggest holders own ', c, ' of the supply (', C.v('int', eInfo, 'holders.count'), ' holders in total).']);
      else if (top10 > R.top10YellowPct) add('yellow', 'holders', ['The ten biggest holders own ', c, ' of the supply (', C.v('int', eInfo, 'holders.count'), ' holders in total).']);
      else add('green', 'holders', ['Supply is spread out: the ten biggest holders own ', c, ' (', C.v('int', eInfo, 'holders.count'), ' holders in total).']);
    }
    if (info.is_honeypot === 'yes') add('red', 'honeypot', ['CoinGecko flags this token as a honeypot: ', C.v('text', eInfo, 'is_honeypot'), '.']);
    const gt = Number(info.gt_score);
    if (isFinite(gt) && gt < R.gtScoreYellow) add('yellow', 'trust', ['CoinGecko trust score is low: ', C.v('int', eInfo, 'gt_score'), ' on CoinGecko\'s trust scale.']);
    else if (isFinite(gt)) add('green', 'trust', ['CoinGecko trust score is ', C.v('int', eInfo, 'gt_score'), ' on CoinGecko\'s trust scale.']);
    if (!info.websites?.length && !info.twitter_handle && !info.telegram_handle) add('yellow', 'socials', ['No website or social links are listed for this token.']);
  } else add('yellow', 'info', ['CoinGecko has no token info (holders, trust score) for this token yet.']);

  if (eHold) {
    const t1 = Number(holdersR.data.attributes.holders[0].percentage);
    const c = C.v('pct', eHold, 'holders.0.percentage');
    if (t1 > R.top1RedPct) add('red', 'top1', ['The biggest single holder owns ', c, ' of the supply. Check whether that address is a pool or vault before trusting it.']);
    else if (t1 > R.top1YellowPct) add('yellow', 'top1', ['The biggest single holder owns ', c, ' of the supply.']);
  }

  if (eChain) {
    const b = F.length;
    const chain = ev.byId(eChain).body;
    if (chain.mintAuthority !== 'revoked') add('red', 'mint', ['The mint authority is still live on-chain, so more tokens can be created at any time (on-chain value: ', C.v('text', eChain, 'mintAuthority'), ').']);
    else add('green', 'mint', ['Mint authority is ', C.v('text', eChain, 'mintAuthority'), ' on-chain, so no new tokens can be created.']);
    if (chain.freezeAuthority !== 'revoked') add('red', 'freeze', ['The freeze authority is still live, so holder accounts can be frozen (on-chain value: ', C.v('text', eChain, 'freezeAuthority'), ').']);
    else add('green', 'freeze', ['Freeze authority is ', C.v('text', eChain, 'freezeAuthority'), ' on-chain.']);
    if (chain.dangerous !== 'none') add('red', 'extensions', ['Token extensions that can hurt holders are enabled: ', C.v('text', eChain, 'dangerous'), '.']);
    else if (chain.feeBps > R.feeRedBps) add('red', 'fee', ['A transfer fee of ', C.v('int', eChain, 'feeBps'), ' basis points is charged on every transfer.']);
    else if (chain.feeBps > 0) add('yellow', 'fee', ['A transfer fee of ', C.v('int', eChain, 'feeBps'), ' basis points is charged on every transfer.']);
    if (eInfo) {
      const cgMint = infoR.data.attributes.mint_authority, cgFreeze = infoR.data.attributes.freeze_authority;
      const mism = (cgMint === 'no') !== (chain.mintAuthority === 'revoked') && cgMint !== 'unknown' || (cgFreeze === 'no') !== (chain.freezeAuthority === 'revoked') && cgFreeze !== 'unknown';
      if (mism) add('yellow', 'crosscheck', ['CoinGecko and the chain disagree: CoinGecko says mint authority "', C.v('text', eInfo, 'mint_authority'), '", the chain says "', C.v('text', eChain, 'mintAuthority'), '". The on-chain value is used above.']);
      else add('green', 'crosscheck', ['CoinGecko authority flags match the on-chain mint account.']);
    }
    void b;
  } else add('yellow', 'chain', ['The on-chain mint account could not be read right now, so authorities were not verified.']);

  // 4. verdict + headline
  const reds = F.filter((f) => f.level === 'red').length, yellows = F.filter((f) => f.level === 'yellow').length;
  const verdict = reds ? 'AVOID' : yellows >= 2 ? 'CAUTION' : 'CLEAR';
  const headline = ['Pool is ', ageC, ' old with ', liqC, ' liquidity and ', C.v('usd', ePool, 'volume_usd.h24'), ' traded in 24h. Price change: ', C.v('pct', ePool, 'price_change_percentage.h24'), ' (24h).'];
  const memo = {
    version: 1, mint, name: name || 'Unknown', symbol: symbol || '', poolAddress: poolAddr, createdAt: nowIso,
    verdict, counts: { red: reds, yellow: yellows, green: F.length - reds - yellows },
    price0: Number(pa.base_token_price_usd), liq0: liq,
    headline, findings: F, evidence: ev.items, claims: C.list, trace,
    disclaimer: 'Rule-based screen of public data at one moment. Not financial advice.',
  };
  memo.audit = audit(memo);
  return memo;
}

// ---- autonomous loop --------------------------------------------------------------------
export async function scanOnce({ cg, rpc, store, nowMs = Date.now() }) {
  const trace = []; const T = tools({ cg, rpc, trace });
  const nowIso = new Date(nowMs).toISOString();
  const idx = (await store.get('idx')) || [];
  const logs = (await store.get('log')) || [];
  const entry = { at: nowIso, outcomes: 0, seen: 0, rejected: {}, memos: [], blocked: [], errors: [] };

  // A) track record: check how older calls turned out
  const due = idx.filter((m) => m.audit === 'ok' && m.price0 > 0 && ((nowMs - Date.parse(m.ts)) >= 6 * 3.6e6 && !m.out?.h6 || (nowMs - Date.parse(m.ts)) >= 24 * 3.6e6 && !m.out?.h24)).slice(0, 30);
  if (due.length) {
    const r = await T.multi(due.map((m) => m.mint));
    const byMint = new Map((r?.data || []).map((t) => [t.attributes.address, t.attributes]));
    if (r) for (const m of due) {
      const hrs = (nowMs - Date.parse(m.ts)) / 3.6e6; const key = hrs >= 24 ? 'h24' : 'h6';
      const now = byMint.get(m.mint);
      const priceNow = now ? Number(now.price_usd) : NaN, liqNow = now ? Number(now.total_reserve_in_usd) : NaN;
      const priceChg = isFinite(priceNow) ? (100 * (priceNow - m.price0)) / m.price0 : null;
      const liqChg = isFinite(liqNow) && m.liq0 > 0 ? (100 * (liqNow - m.liq0)) / m.liq0 : null;
      const gone = !now || priceChg === null;
      m.out = m.out || {};
      m.out[key] = { at: nowIso, hours: Math.round(hrs * 10) / 10, priceChg: gone ? null : Math.round(priceChg * 10) / 10, liqChg: liqChg === null ? null : Math.round(liqChg * 10) / 10, collapsed: gone || priceChg <= CFG.collapsePct || (liqChg !== null && liqChg <= CFG.collapsePct) };
      entry.outcomes++;
    }
  }

  // B) find candidates
  const mf = await T.megafilter();
  if (!mf) entry.errors.push('megafilter failed');
  const included = new Map((mf?.included || []).map((i) => [i.id, i.attributes]));
  const known = new Set(idx.map((m) => m.mint));
  const todo = [];
  for (const p of mf?.data || []) {
    entry.seen++;
    const baseId = p.relationships?.base_token?.data?.id || '';
    const mint = baseId.replace('solana_', '');
    if (!ADDR.test(mint) || mint === 'So11111111111111111111111111111111111111112') continue;
    if (known.has(mint)) { entry.rejected['already covered'] = (entry.rejected['already covered'] || 0) + 1; continue; }
    const why = screenPool(p.attributes);
    if (why) { entry.rejected[why] = (entry.rejected[why] || 0) + 1; continue; }
    if (todo.find((t) => t.mint === mint)) continue;
    todo.push({ mint, pool: p, tok: included.get(baseId) });
  }

  // C) investigate, write, audit, publish
  const batch = todo.slice(0, CFG.maxMemosPerRun);
  entry.queued = todo.length - batch.length;
  // one batched RPC call for every mint account (public RPCs rate-limit parallel single calls)
  const chainRes = batch.length ? await T.mints(batch.map((t) => t.mint)) : null;
  batch.forEach((t, i) => { t.chain = chainRes?.value ? chainRes.value[i] : undefined; });
  const results = await Promise.all(batch.map(async (t) => {
    try { return { t, memo: await buildMemo({ cg, rpc, mint: t.mint, pool: t.pool, chain: t.chain, nowIso }) }; }
    catch (e) { return { t, err: String(e.message || e).slice(0, 100) }; }
  }));
  for (const { t, memo, err } of results) {
    if (err) { entry.errors.push(t.mint.slice(0, 6) + ': ' + err); continue; }
    trace.push(...memo.trace);
    memo.trace.unshift(...(chainRes ? [{ tool: 'solana.getMultipleAccounts', args: { batched: batch.length }, ok: true, ms: 0, shared: true }] : []));
    if (t.tok?.name) { memo.name = t.tok.name; memo.symbol = t.tok.symbol || memo.symbol; }
    const ok = memo.audit.ok;
    idx.unshift({ mint: t.mint, name: memo.name, symbol: memo.symbol, ts: nowIso, verdict: ok ? memo.verdict : 'BLOCKED', price0: memo.price0, liq0: memo.liq0, counts: memo.counts, audit: ok ? 'ok' : 'blocked' });
    if (ok) { await store.put('m:' + t.mint, memo); entry.memos.push(t.mint); }
    else entry.blocked.push({ mint: t.mint, failures: memo.audit.failures.slice(0, 3) });
  }
  entry.toolCalls = trace.length; entry.toolFailures = trace.filter((x) => !x.ok).length;
  await store.put('idx', idx.slice(0, 400));
  logs.unshift(entry);
  await store.put('log', logs.slice(0, 60));
  return entry;
}

export function stats(idx) {
  const out = {};
  const med = (a) => { const c = a.filter((x) => x !== null).sort((x, y) => x - y); return c.length ? c[Math.floor(c.length / 2)] : null; };
  for (const v of ['AVOID', 'CAUTION', 'CLEAR']) {
    const rows = idx.filter((m) => m.verdict === v);
    const h24 = rows.filter((m) => m.out?.h24);
    const h6 = rows.filter((m) => m.out?.h6);
    out[v] = {
      calls: rows.length, scored24h: h24.length,
      collapsed: h24.filter((m) => m.out.h24.collapsed).length,
      medianPriceChg24h: med(h24.map((m) => m.out.h24.priceChg)),
      scored6h: h6.length,
      collapsed6h: h6.filter((m) => m.out.h6.collapsed).length,
      medianPriceChg6h: med(h6.map((m) => m.out.h6.priceChg)),
    };
  }
  return out;
}
