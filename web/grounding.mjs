// Grounding layer: every number the agent writes is a "claim" that points at the exact
// evidence (an API response it fetched) and path it came from. An auditor re-derives each
// claim from the stored evidence and rejects the memo if anything does not match or if any
// stray number appears in free text.

export const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const num = (x) => (x === null || x === undefined || x === '' ? NaN : Number(x));

const sig = (n, d = 3) => Number(n.toPrecision(d)).toString();
export const FORMAT = {
  usd(v) {
    const n = num(v); if (!isFinite(n)) return 'n/a';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e4) return '$' + (n / 1e3).toFixed(1) + 'K';
    if (n >= 1) return '$' + n.toFixed(2);
    if (n === 0) return '$0';
    return '$' + sig(n, 3);
  },
  pct(v) { const n = num(v); return isFinite(n) ? n.toFixed(1) + '%' : 'n/a'; },
  int(v) { const n = num(v); return isFinite(n) ? Math.round(n).toLocaleString('en-US') : 'n/a'; },
  ratio(v) { const n = num(v); return isFinite(n) ? n.toFixed(1) + 'x' : 'n/a'; },
  text(v) { return v === null || v === undefined ? 'n/a' : String(v); },
  age(v) {
    const h = num(v); if (!isFinite(h)) return 'n/a';
    if (h < 1) return Math.max(1, Math.round(h * 60)) + ' min';
    if (h < 48) return h.toFixed(1) + ' h';
    return (h < 240 ? (h / 24).toFixed(1) : Math.round(h / 24)) + ' days';
  },
};

// Named derivations: pure functions of resolved evidence values.
export const DERIVE = {
  age_hours: ([created, fetchedAt]) => (Date.parse(fetchedAt) - Date.parse(created)) / 3.6e6,
  div: ([a, b]) => num(a) / num(b),
  sell_share_pct: ([buys, sells]) => (100 * num(sells)) / (num(buys) + num(sells)),
  // ohlcv rows are [ts, open, high, low, close, volume]; newest first
  drawdown_pct: ([rows]) => {
    const hi = Math.max(...rows.map((r) => r[2])); const last = rows[0][4];
    return (100 * (hi - last)) / hi;
  },
  gain_pct: ([rows]) => { const first = rows[rows.length - 1][1]; return (100 * (rows[0][4] - first)) / first; },
  holders_top1: ([holders]) => num(holders[0].percentage),
};

export class Evidence {
  constructor() { this.items = []; }
  add(label, endpoint, body, fetchedAt = new Date().toISOString()) {
    const id = 'E' + (this.items.length + 1);
    this.items.push({ id, label, endpoint, fetchedAt, body });
    return id;
  }
  byId(id) { return this.items.find((e) => e.id === id); }
}

// Claim builder. `refs` = [[evidenceId, path], ...] ; `derive` optional name in DERIVE.
export class Claims {
  constructor(evidence) { this.ev = evidence; this.list = []; }
  make(fmt, refs, derive) {
    const vals = refs.map(([id, path]) => { const e = this.ev.byId(id); return path === '@fetchedAt' ? e.fetchedAt : get(e.body, path); });
    const raw = derive ? DERIVE[derive](vals) : vals[0];
    const claim = { n: this.list.length + 1, fmt, refs, derive: derive || null, shown: FORMAT[fmt](raw) };
    this.list.push(claim);
    return { claim: claim.n };
  }
  // shorthand helpers
  v(fmt, id, path) { return this.make(fmt, [[id, path]]); }
  d(fmt, derive, refs) { return this.make(fmt, refs, derive); }
}

// Re-derive every claim from the stored evidence and check the free text has no stray numbers.
export function audit(memo) {
  const ev = new Evidence(); ev.items = memo.evidence;
  const failures = [];
  for (const c of memo.claims) {
    try {
      const vals = c.refs.map(([id, path]) => { const e = ev.byId(id); if (!e) throw new Error('missing evidence ' + id); return path === '@fetchedAt' ? e.fetchedAt : get(e.body, path); });
      if (vals.some((x) => x === undefined)) throw new Error('path not found');
      const raw = c.derive ? DERIVE[c.derive](vals) : vals[0];
      const shown = FORMAT[c.fmt](raw);
      if (shown !== c.shown) failures.push(`claim ${c.n}: memo says "${c.shown}" but evidence gives "${shown}"`);
    } catch (e) { failures.push(`claim ${c.n}: ${e.message}`); }
  }
  const lines = [memo.headline, ...memo.findings.map((f) => f.text)];
  const used = new Set();
  for (const segs of lines) for (const s of segs) {
    if (typeof s === 'string') {
      const stripped = s.replace(/\b(5m|1h|6h|24h|top-?10|top-?1)\b/gi, '');
      if (/\d/.test(stripped)) failures.push(`free text contains a number outside a claim: "${s.trim().slice(0, 60)}"`);
    } else if (!memo.claims.find((c) => c.n === s.claim)) failures.push(`unknown claim ${s.claim}`); else used.add(s.claim);
  }
  return { ok: failures.length === 0, checked: memo.claims.length, used: used.size, failures };
}
