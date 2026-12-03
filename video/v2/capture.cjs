// Pool Scout demo: crisp 3x screenshots of the LIVE app + element boxes (page CSS px) + the live data used in the narration.
const { chromium } = require('/workspace/longtail/tools/pw.cjs');
const fs = require('fs'); const cp = require('child_process');
const B = process.env.BASE || 'https://pool-scout.surge.sh';
const API = 'https://pool-scout-api.vndatatools.workers.dev';
const OUT = __dirname + '/cap/'; fs.mkdirSync(OUT, { recursive: true });
const meta = {};
const curl = (p) => JSON.parse(cp.execSync(`curl -s ${API}${p}`, { maxBuffer: 1 << 28 }).toString());
const AVOID_MINT = 'Do4DTT2TU12Um88V7nydvdSqtTsJQPbkQKdoriMqzMff';   // Buffett Inu, AVOID, collapsed within 6 h
const CHAIN_MINT = 'MASNGHCenfnpkNqeZjDLFVUeHAwvLW2EYxcbppppump';     // Fortnite Inu, CLEAR, with on-chain mint read
const LIVE_MINT = process.env.LIVE_MINT || 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm';

(async () => {
  // ---- live data for the narration
  const feed = curl('/api/feed'), log = curl('/api/log');
  const am = curl('/api/memo/' + AVOID_MINT), cm = curl('/api/memo/' + CHAIN_MINT);
  const idx = feed.items;
  const scored = idx.filter((m) => m.out && m.out.h6);
  const data = { at: new Date().toISOString(), total: feed.total, stats: feed.stats, lastRun: feed.lastRun, runs: log.runs.length,
    seen: log.runs.reduce((a, r) => a + r.seen, 0), blocked: log.runs.reduce((a, r) => a + r.blocked.length, 0), toolCalls: log.runs.reduce((a, r) => a + (r.toolCalls || 0), 0), toolFailures: log.runs.reduce((a, r) => a + (r.toolFailures || 0), 0),
    scored6: scored.length, avoidScored6: scored.filter((m) => m.verdict === 'AVOID').length, avoidCollapsed6: scored.filter((m) => m.verdict === 'AVOID' && m.out.h6.collapsed).length, collapsed6: scored.filter((m) => m.out.h6.collapsed).length,
    avoidMemo: { name: am.memo.name, out: am.tracked && am.tracked.out, claims: am.memo.claims.map((c) => [c.n, c.shown]) }, chainMemo: { name: cm.memo.name, verdict: cm.memo.verdict, claims: cm.memo.claims.map((c) => [c.n, c.shown, c.refs[0]]) } };
  fs.writeFileSync(OUT + 'data.json', JSON.stringify(data, null, 1));
  console.log('data', JSON.stringify({ total: data.total, scored6: data.scored6, avoidScored6: data.avoidScored6, avoidCollapsed6: data.avoidCollapsed6, collapsed6: data.collapsed6, runs: data.runs, seen: data.seen, blocked: data.blocked }));

  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 3 });
  const pg = await ctx.newPage();
  await pg.addInitScript(() => { const s = document.createElement('style'); s.textContent = 'html{scroll-behavior:auto!important}*{animation:none!important;transition:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); });
  const box = (q) => pg.evaluate((q) => {
    let e;
    if (q.text) { const els = [...document.querySelectorAll(q.sel || '*')].filter((x) => x.textContent.includes(q.text) && (q.leaf ? x.children.length === 0 : true)); e = els[q.last ? els.length - 1 : (q.i || 0)]; }
    else e = document.querySelectorAll(q.sel)[q.i || 0];
    if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
  }, q);
  const boxes = async (name, spec, vp) => { const m = {}; for (const [k, q] of Object.entries(spec)) { m[k] = await box(typeof q === 'string' ? { sel: q } : q); if (vp && m[k]) m[k].y -= await pg.evaluate(() => scrollY); } meta[name] = { ...(meta[name] || {}), boxes: m, height: await pg.evaluate(() => document.documentElement.scrollHeight) }; const miss = Object.entries(m).filter(([, v]) => !v).map(([k]) => k); if (miss.length) console.log('  MISSING boxes in', name, miss.join(',')); };
  const clip = async (name, spec, y0, h) => { await pg.waitForTimeout(400); await boxes(name, spec); meta[name].oy = y0; await pg.screenshot({ path: OUT + name + '.png', fullPage: true, clip: { x: 0, y: y0, width: 1280, height: h } }); console.log('clip', name, y0, h); };
  const view = async (name) => { await pg.screenshot({ path: OUT + name + '.png' }); };
  const settle = () => pg.waitForTimeout(700);

  // ---------------- home (hero + feed) and record + log
  await pg.goto(B + '/'); await pg.evaluate(() => localStorage.clear());
  await pg.goto(B + '/'); await pg.waitForSelector('.card', { timeout: 60000 }); await settle();
  await clip('home', { h1: 'h1', lead: '.lead', status: '#status', feedH: '#feed h2', card0: { sel: '.card', i: 0 }, card1: { sel: '.card', i: 1 }, card2: { sel: '.card', i: 2 }, cards3: { sel: '.cards' }, pill0: { sel: '.card .pill', i: 0 } }, 0, 1000);
  // cards with a "later" line: scroll a collapsed one into a clip
  const ly = await pg.evaluate(() => { const c = [...document.querySelectorAll('.card')].find((e) => /collapsed/.test(e.textContent)); if (!c) return null; return c.getBoundingClientRect().top + scrollY; });
  if (ly != null) await clip('later', { card: { sel: '.card', text: 'collapsed', i: 0 }, card2: { sel: '.card', text: 'collapsed', i: 1 }, card3: { sel: '.card', text: 'collapsed', i: 2 }, grid: '.cards' }, Math.max(0, ly - 260), 900);
  const ry = await pg.evaluate(() => document.querySelector('#record').getBoundingClientRect().top + scrollY);
  const lastRunY = await pg.evaluate(() => document.querySelectorAll('.run')[5].getBoundingClientRect().bottom + scrollY);
  await clip('rec', { recH: '#record h2', recP: '#record > p', table: 'table', thead: 'thead', rowAvoid: { sel: 'tbody tr', i: 0 }, rowCaution: { sel: 'tbody tr', i: 1 }, rowClear: { sel: 'tbody tr', i: 2 }, avoid6: { sel: 'tbody tr', i: 0 }, note: '#stats > p', logH: '#log h2', logP: '#log > p', run0: { sel: '.run', i: 0 }, run1: { sel: '.run', i: 1 }, run2: { sel: '.run', i: 2 }, runs: '#runs' }, ry - 30, Math.max(1500, Math.min(2000, lastRunY - ry + 60)));
  // table cell boxes for AVOID row (scored/collapsed at 6h)
  const cells = await pg.evaluate(() => [...document.querySelectorAll('tbody tr')[0].children].map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }));
  meta.rec.boxes.avoidScored6 = cells[2]; meta.rec.boxes.avoidCollapsed6 = cells[3]; meta.rec.boxes.avoidCalls = cells[1];
  const hdr = await pg.evaluate(() => [...document.querySelectorAll('thead th')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }));
  meta.rec.boxes.th6 = hdr[2]; meta.rec.boxes.thc6 = hdr[3];
  // log run text: "published N memos · 0 blocked by audit" boxes via range
  const runText = await pg.evaluate(() => document.querySelectorAll('.run .m')[0].textContent);
  data.run0text = runText; fs.writeFileSync(OUT + 'data.json', JSON.stringify(data, null, 1));

  // ---------------- AVOID memo (opened from the feed card)
  const tall = { width: 1280, height: 2400 };
  await pg.setViewportSize(tall);
  const openMemo = async (mint) => { await pg.goto(B + '/?open=' + mint); await pg.waitForSelector('#memoView:not([hidden]) .finding', { timeout: 60000 }); await settle(); };
  const memoSpec = { head: '.mh', addr: '.addr', headline: '.headline', findings: '.finding', f0: { sel: '.finding', i: 0 }, fHold: { sel: '.finding', text: 'ten biggest holders', i: 0 }, fBig: { sel: '.finding', text: 'biggest single holder', i: 0 }, fMint: { sel: '.finding', text: 'Mint authority', i: 0 }, fFreeze: { sel: '.finding', text: 'Freeze authority', i: 0 }, fMatch: { sel: '.finding', text: 'flags match', i: 0 }, hint: { sel: '.sheet > div > .muted', i: 0 }, next: { sel: '.audit', text: 'What happened next', leaf: false, i: 0 }, audit: '#auditSlot .audit', btns: '.sheet .row', tags: '.tags', foot: '.sheet > div:last-child' };
  const memoClip = async (name, spec) => { const h = await pg.evaluate(() => { const r = document.querySelector('.sheet').getBoundingClientRect(); return Math.ceil(r.bottom + scrollY + 40); }); await clip(name, spec, 0, Math.max(780, Math.min(2300, h))); };
  await openMemo(AVOID_MINT); await memoClip('memo', memoSpec);
  // click the "biggest single holder" claim
  const nBig = data.avoidMemo.claims.find((c) => c[1] === '38.1%')[0];
  await pg.click(`.c[data-n="${nBig}"]`); await settle();
  await memoClip('memo_ev', { ...memoSpec, ev: '#evSlot .evbox', evHead: '#evSlot .evbox > div:first-child', evPre: '#evSlot pre', evField: { sel: '#evSlot .evbox div', text: 'field', leaf: false, i: 1 }, evUrl: '#evSlot .addr', hl: '#evSlot .hl', claimOn: '.c.on' });
  // re-run audit, then tamper
  await pg.click('#reaudit'); await settle();
  await pg.click('#tamper'); await settle();
  await memoClip('memo_tamper', { ...memoSpec, audit: '#auditSlot .audit', auditAll: '#auditSlot', auditBtns: '.sheet .row' });
  // ---------------- on-chain memo (Solana evidence)
  await openMemo(CHAIN_MINT);
  const chainN = data.chainMemo.claims.find((c) => c[2] && c[2][1] && /mintAuthority|authority/i.test(c[2][1])) || data.chainMemo.claims.find((c) => c[1] === 'revoked');
  console.log('chain claim', JSON.stringify(chainN));
  await memoClip('chain', { ...memoSpec });
  await pg.click(`.c[data-n="${chainN[0]}"]`); await settle();
  await memoClip('chain_ev', { ...memoSpec, ev: '#evSlot .evbox', evHead: '#evSlot .evbox > div:first-child', evPre: '#evSlot pre', evUrl: '#evSlot .addr', claimOn: '.c.on', tags: '.tags' });
  // ---------------- live check: typing + result
  await pg.setViewportSize({ width: 1280, height: 720 });
  await pg.goto(B + '/'); await pg.waitForSelector('.card'); await settle();
  await pg.evaluate(() => document.querySelector('#check').scrollIntoView()); await pg.evaluate(() => window.scrollBy(0, -80)); await settle();
  await view('check_0'); await boxes('check_0', { form: '#form', input: '#mint', go: '#go', checkH: '#check h2', p: '#check p' }, true);
  await pg.click('#mint'); let n = 0;
  for (let i = 1; i <= LIVE_MINT.length; i++) { await pg.keyboard.type(LIVE_MINT[i - 1]); if (i % 4 === 0 || i === LIVE_MINT.length) await view('type_' + String(n++).padStart(2, '0')); }
  meta.type = { n };
  await pg.click('#go'); await pg.waitForTimeout(500); await view('load_0'); await boxes('load_0', { msg: '#liveMsg', form: '#form' }, true);
  const t0 = Date.now();
  await pg.waitForSelector('#memoView:not([hidden]) .finding', { timeout: 180000 }); console.log('live memo after', Date.now() - t0, 'ms'); await settle();
  await pg.setViewportSize(tall); await pg.evaluate(() => window.scrollTo(0, 0)); await settle();
  await memoClip('live', memoSpec);
  // ---------------- phone
  const mctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  await mp.addInitScript(() => { const s = document.createElement('style'); s.textContent = 'html{scroll-behavior:auto!important}*{animation:none!important;transition:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); });
  await mp.goto(B + '/'); await mp.waitForSelector('.card'); await mp.waitForTimeout(800); await mp.screenshot({ path: OUT + 'phone_feed.png' });
  console.log('phone docW', await mp.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));
  await mp.goto(B + '/?open=' + AVOID_MINT); await mp.waitForSelector('#memoView:not([hidden]) .finding'); await mp.waitForTimeout(800);
  await mp.evaluate(() => { const c = document.querySelector('.c'); c.click(); document.querySelector('.finding').scrollIntoView(); }); await mp.waitForTimeout(500);
  await mp.screenshot({ path: OUT + 'phone_memo.png' });
  await mp.goto(B + '/'); await mp.waitForSelector('.card'); await mp.evaluate(() => document.querySelector('#record').scrollIntoView()); await mp.waitForTimeout(500);
  await mp.screenshot({ path: OUT + 'phone_rec.png' });
  fs.writeFileSync(OUT + 'meta.json', JSON.stringify(meta, null, 1));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
