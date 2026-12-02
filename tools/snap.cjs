const { chromium } = require('./pw.cjs');
(async () => {
  const [u, out, open] = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 860 } });
  pg.on('console', (m) => console.log('console:', m.text())); pg.on('pageerror', (e) => console.log('pageerror:', e.message));
  await pg.goto(u); await pg.waitForTimeout(2500);
  if (open) { await pg.click('.card'); await pg.waitForTimeout(800); await pg.click('#memoBody .headline .c'); await pg.waitForTimeout(500); }
  await pg.screenshot({ path: out, fullPage: !open }); await b.close();
})();
