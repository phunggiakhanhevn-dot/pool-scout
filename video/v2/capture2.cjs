// Spacer variants of the evidence pages (same layout as *_ev, evidence box empty) so the evidence box can fade in without any layout jump.
const { chromium } = require('/workspace/longtail/tools/pw.cjs'); const fs = require('fs');
const B = process.env.BASE || 'https://pool-scout.surge.sh'; const OUT = __dirname + '/cap/'; const meta = JSON.parse(fs.readFileSync(OUT + 'meta.json'));
const AVOID_MINT = 'Do4DTT2TU12Um88V7nydvdSqtTsJQPbkQKdoriMqzMff', CHAIN_MINT = 'MASNGHCenfnpkNqeZjDLFVUeHAwvLW2EYxcbppppump';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 2400 }, deviceScaleFactor: 3 }); const pg = await ctx.newPage();
  await pg.addInitScript(() => { const s = document.createElement('style'); s.textContent = 'html{scroll-behavior:auto!important}*{animation:none!important;transition:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); });
  const data = JSON.parse(fs.readFileSync(OUT + 'data.json'));
  for (const [mint, base, ev, sp, claimN] of [[AVOID_MINT, 'memo', 'memo_ev', 'memo_sp', data.avoidMemo.claims.find((c) => c[1] === '38.1%')[0]], [CHAIN_MINT, 'chain', 'chain_ev', 'chain_sp', data.chainMemo.claims.find((c) => c[1] === 'revoked')[0]]]) {
    await pg.goto(B + '/?open=' + mint); await pg.waitForSelector('#memoView:not([hidden]) .finding'); await pg.waitForTimeout(700);
    const evH = meta[ev].boxes.ev.h; // box height; evbox has 12px vertical margins
    await pg.evaluate(([h, n]) => { document.querySelector('#evSlot').innerHTML = `<div style="height:${h + 24}px"></div>`; document.querySelector(`.c[data-n="${n}"]`).classList.add('on'); }, [evH, claimN]);
    await pg.waitForTimeout(300);
    const y0 = await pg.evaluate(() => document.querySelector('.finding').getBoundingClientRect().top + scrollY);
    console.log(sp, 'first finding y', y0, 'vs', meta[ev].boxes.f0.y);
    const H = Math.round(meta[ev].oy + (await pg.evaluate(() => 0)) + 0 + (meta[ev].boxes.foot.y + meta[ev].boxes.foot.h + 40));
    await pg.screenshot({ path: OUT + sp + '.png', fullPage: true, clip: { x: 0, y: 0, width: 1280, height: Math.max(780, Math.min(2300, Math.ceil(meta[ev].boxes.foot.y + meta[ev].boxes.foot.h + 40))) } });
    meta[sp] = JSON.parse(JSON.stringify(meta[ev])); meta[sp].oy = 0;
  }
  // highlighted field box for the chain evidence
  await pg.goto(B + '/?open=' + CHAIN_MINT); await pg.waitForSelector('#memoView:not([hidden]) .finding');
  await pg.click(`.c[data-n="${data.chainMemo.claims.find((c) => c[1] === 'revoked')[0]}"]`); await pg.waitForTimeout(500);
  meta.chain_ev.boxes.hl = await pg.evaluate(() => { const e = document.querySelector('#evSlot .hl'); const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; });
  meta.chain_ev.boxes.evField = await pg.evaluate(() => { const e = [...document.querySelectorAll('#evSlot .evbox div')].find((x) => x.textContent.startsWith('field')); const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; });
  fs.writeFileSync(OUT + 'meta.json', JSON.stringify(meta, null, 1)); await b.close();
})();
