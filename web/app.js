import { audit, get } from './grounding.mjs';
const API = (window.POOL_SCOUT_API || '').replace(/\/$/, '');
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ago = (iso) => { const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60000); return m < 60 ? Math.round(m) + ' min ago' : m < 2880 ? (m / 60).toFixed(1) + ' h ago' : Math.round(m / 1440) + ' days ago'; };
async function api(path) { const r = await fetch(API + path); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; }

function renderCards(items) {
  $('#feedCount').textContent = items.length ? `(${items.length} most recent)` : '';
  $('#cards').innerHTML = items.length ? items.filter((m) => m.audit === 'ok').map((m) => `
    <div class="card" data-mint="${m.mint}">
      <div class="t"><div><div class="n">${esc(m.name)}</div><div class="s">${esc(m.symbol || '')} · ${ago(m.ts)}</div></div><span class="pill ${m.verdict}">${m.verdict}</span></div>
      <div class="dots"><span class="dr"><b>${m.counts.red}</b> red</span><span class="dy"><b>${m.counts.yellow}</b> yellow</span><span class="dg"><b>${m.counts.green}</b> green</span></div>
      ${m.out?.h24 ? `<div class="muted" style="margin-top:8px">24h later: price ${m.out.h24.priceChg === null ? 'gone' : (m.out.h24.priceChg > 0 ? '+' : '') + m.out.h24.priceChg + '%'}${m.out.h24.collapsed ? ' · collapsed' : ''}</div>` : m.out?.h6 ? `<div class="muted" style="margin-top:8px">6h later: price ${m.out.h6.priceChg === null ? 'gone' : (m.out.h6.priceChg > 0 ? '+' : '') + m.out.h6.priceChg + '%'}${m.out.h6.collapsed ? ' · collapsed' : ''}</div>` : ''}
    </div>`).join('') : '<div class="muted">The first scan has not finished yet. It runs every 30 minutes.</div>';
  document.querySelectorAll('.card').forEach((c) => c.addEventListener('click', () => openStored(c.dataset.mint)));
}

function renderStats(stats, total) {
  const pc = (x) => x === null || x === undefined ? '–' : (x > 0 ? '+' : '') + x + '%';
  const rows = ['AVOID', 'CAUTION', 'CLEAR'].map((v) => {
    const s = stats[v];
    return `<tr><td><span class="pill ${v}">${v}</span></td><td class="num">${s.calls}</td><td class="num">${s.scored6h || 0}</td><td class="num">${s.scored6h ? s.collapsed6h + ' of ' + s.scored6h : '–'}</td><td class="num">${s.scored24h}</td><td class="num">${s.scored24h ? s.collapsed + ' of ' + s.scored24h : '–'}</td><td class="num">${pc(s.scored24h ? s.medianPriceChg24h : null)}</td></tr>`;
  }).join('');
  $('#stats').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Verdict</th><th>Memos</th><th>Scored at 6h</th><th>Collapsed by 6h</th><th>Scored at 24h</th><th>Collapsed by 24h</th><th>Median price change at 24h</th></tr></thead><tbody>${rows}</tbody></table></div><p class="muted">${total} memos published so far. CLEAR means "no red flags in these checks", never "buy".</p>`;
}

function renderLog(runs) {
  $('#runs').innerHTML = runs.length ? runs.slice(0, 12).map((r) => {
    const rej = Object.entries(r.rejected || {}).map(([k, v]) => `${v} ${k}`).join(', ') || 'none';
    return `<div class="run"><div class="h">${new Date(r.at).toISOString().replace('T', ' ').slice(0, 16)} UTC</div>
    <div class="m">Saw ${r.seen} new pools · rejected: ${esc(rej)} · ${r.queued ? r.queued + ' queued for the next run · ' : ''}published ${r.memos.length} memos · ${r.blocked.length} blocked by audit · ${r.outcomes} past calls scored · ${r.toolCalls || 0} tool calls (${r.toolFailures || 0} failed)${r.errors?.length ? ' · errors: ' + esc(r.errors.join('; ')) : ''}</div></div>`;
  }).join('') : '<div class="muted">No runs yet.</div>';
}

function segs(memo, list, onClick = true) {
  return list.map((s) => {
    if (typeof s === 'string') return esc(s);
    const c = memo.claims.find((x) => x.n === s.claim);
    return `<span class="c" data-n="${c.n}" title="Click to see the source">${esc(c.shown)}</span><sup class="cn">${c.n}</sup>`;
  }).join('');
}

let current = null;
function evidenceBox(memo, n) {
  const c = memo.claims.find((x) => x.n === n);
  const seen = new Set();
  const parts = c.refs.map(([id, path]) => {
    if (path === '@fetchedAt') { const e0 = memo.evidence.find((x) => x.id === id); return `<div class="muted" style="margin-top:8px">and the time that evidence was fetched: <b>${esc(e0.fetchedAt)}</b></div>`; }
    if (seen.has(id + path)) return '';
    seen.add(id + path);
    const e = memo.evidence.find((x) => x.id === id);
    let body = JSON.stringify(e.body, null, 1);
    const key = path === '@fetchedAt' ? null : path.split('.').filter((k) => !/^\d+$/.test(k)).pop();
    const lines = body.split('\n').map((l) => esc(l));
    if (key) { const i = body.split('\n').findIndex((l) => l.includes(`"${key}"`)); if (i >= 0) lines[i] = `<span class="hl">${lines[i]}</span>`; }
    const val = path === '@fetchedAt' ? e.fetchedAt : get(e.body, path);
    return `<div><div><span class="k">Evidence ${id} · ${esc(e.label)}</span></div><div class="addr">${esc(e.endpoint)} · fetched ${esc(e.fetchedAt)}</div>
    <div style="margin-top:6px"><span class="k">field</span> <code>${esc(path)}</code> = <b>${esc(typeof val === 'object' ? '[' + val.length + ' rows]' : val)}</b></div><pre>${lines.join('\n')}</pre></div>`;
  }).join('');
  return `<div class="evbox"><div><b>"${esc(c.shown)}"</b> ${c.derive ? `is computed with <code>${c.derive}</code> from:` : 'is read directly from:'}</div>${parts}</div>`;
}

function auditBox(memo, result, label) {
  return `<div class="audit ${result.ok ? 'ok' : 'fail'}"><b>${label}: ${result.ok ? 'PASS' : 'BLOCKED'}</b> · ${result.checked} claims re-derived from the stored evidence${result.failures.length ? '<ul>' + result.failures.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul>' : ', and no stray numbers in the free text.'}</div>`;
}

function showMemo(memo, tracked) {
  current = memo;
  const chain = memo.evidence.find((e) => e.id && e.endpoint.startsWith('solana:'));
  const out = tracked?.out;
  $('#memoBody').innerHTML = `
    <div class="mh"><h3>${esc(memo.name)} <span class="muted">${esc(memo.symbol)}</span></h3><span class="pill ${memo.verdict}">${memo.verdict}</span></div>
    <div class="addr">${esc(memo.mint)} · memo written ${esc(memo.createdAt.replace('T', ' ').slice(0, 16))} UTC · <a href="https://www.coingecko.com/en/onchain/solana/pools/${memo.poolAddress}" target="_blank" rel="noopener">pool on CoinGecko</a></div>
    <div class="headline">${segs(memo, memo.headline)}</div>
    <div class="muted">Click any highlighted number to see the exact API response behind it.</div>
    <div id="evSlot"></div>
    ${memo.findings.map((f) => `<div class="finding"><div class="lv ${f.level}" title="${f.level}"></div><div>${segs(memo, f.text)}</div></div>`).join('')}
    ${out ? `<div class="audit"><b>What happened next</b> · ${['h6', 'h24'].filter((k) => out[k]).map((k) => `after ${out[k].hours} h: price ${out[k].priceChg === null ? 'gone from CoinGecko' : (out[k].priceChg > 0 ? '+' : '') + out[k].priceChg + '%'}, liquidity ${out[k].liqChg === null ? 'n/a' : (out[k].liqChg > 0 ? '+' : '') + out[k].liqChg + '%'}${out[k].collapsed ? ' (collapsed)' : ''}`).join(' · ')}</div>` : ''}
    <div id="auditSlot">${auditBox(memo, memo.audit, 'Audit at publish time')}</div>
    <div class="row" style="margin-top:12px"><button class="ghost" id="reaudit">Re-run the audit in my browser</button><button class="ghost" id="tamper">Tamper with one source value and re-audit</button></div>
    <div class="muted" style="margin-top:14px">Tool calls the agent made:</div>
    <div class="tags">${memo.trace.map((t) => `<span class="tag ${t.ok ? '' : 'bad'}">${esc(t.tool)} · ${t.ms} ms${t.ok ? '' : ' · failed'}</span>`).join('')}</div>
    <div class="muted">${esc(memo.disclaimer)} Data by <a href="https://www.coingecko.com/en/api">CoinGecko API</a>${chain ? ' and the Solana mint account read over RPC' : ''}.</div>`;
  $('#memoView').hidden = false; $('#memoView').scrollTop = 0; document.body.style.overflow = 'hidden';
  $('#memoBody').querySelectorAll('.c').forEach((el) => el.addEventListener('click', () => {
    $('#memoBody').querySelectorAll('.c').forEach((x) => x.classList.toggle('on', x === el));
    $('#evSlot').innerHTML = evidenceBox(memo, Number(el.dataset.n));
  }));
  $('#reaudit').onclick = () => { $('#auditSlot').innerHTML = auditBox(memo, audit(memo), 'Audit in your browser just now'); };
  $('#tamper').onclick = () => {
    const m = JSON.parse(JSON.stringify(memo));
    const c = m.claims.find((x) => !x.derive && x.refs[0][1] !== '@fetchedAt' && typeof get(m.evidence.find((e) => e.id === x.refs[0][0]).body, x.refs[0][1]) === 'string' && isFinite(Number(get(m.evidence.find((e) => e.id === x.refs[0][0]).body, x.refs[0][1])))) || m.claims[0];
    const [id, path] = c.refs[0]; const e = m.evidence.find((x) => x.id === id); const keys = path.split('.'); const last = keys.pop();
    const parent = keys.reduce((o, k) => o[k], e.body); const before = parent[last]; parent[last] = typeof before === 'number' ? before * 10 : String(Number(before) * 10);
    $('#auditSlot').innerHTML = `<div class="muted">Changed evidence ${id} field <code>${esc(path)}</code> from ${esc(before)} to ${esc(parent[last])}:</div>` + auditBox(m, audit(m), 'Audit of the tampered copy');
  };
}
$('#close').onclick = () => { $('#memoView').hidden = true; document.body.style.overflow = ''; };
$('#memoView').addEventListener('click', (e) => { if (e.target.id === 'memoView') $('#close').click(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#close').click(); });

async function openStored(mint) {
  try { const r = await api('/api/memo/' + mint); showMemo(r.memo, r.tracked); } catch (e) { alert(e.message); }
}
$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const mint = $('#mint').value.trim(); if (!mint) return;
  $('#go').disabled = true; $('#liveMsg').textContent = 'Agent working: pool lookup, token info, top holders, hourly candles, on-chain mint account…';
  try { const r = await api('/api/live?mint=' + encodeURIComponent(mint)); $('#liveMsg').textContent = ''; showMemo(r.memo, null); }
  catch (err) { $('#liveMsg').textContent = 'Could not investigate: ' + err.message; }
  $('#go').disabled = false;
});

async function boot() {
  const q = new URLSearchParams(location.search);
  try {
    const [feed, log] = await Promise.all([api('/api/feed'), api('/api/log')]);
    renderCards(feed.items); renderStats(feed.stats, feed.total); renderLog(log.runs);
    $('#statusText').textContent = feed.lastRun ? `agent online · last scan ${ago(feed.lastRun.at)} · ${feed.total} memos published · scans every 30 min` : 'agent online · first scan pending';
  } catch (e) { $('#statusText').textContent = 'API unreachable: ' + e.message; }
  if (q.get('mint')) { $('#mint').value = q.get('mint'); $('#form').requestSubmit(); }
  if (q.get('open')) openStored(q.get('open'));
}
boot();
