const { chromium } = require('./pw.cjs');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 800 } });
  pg.on('pageerror', (e) => console.log('pageerror:', e.message));
  await pg.goto('https://pool-scout.surge.sh/'); await pg.waitForSelector('.card', { timeout: 30000 }); await pg.waitForTimeout(800);
  await pg.screenshot({ path: '../screenshots/01-feed.png' });
  await pg.click('.card'); await pg.waitForTimeout(1200);
  await pg.click('#memoBody .headline .c'); await pg.waitForTimeout(500);
  await pg.screenshot({ path: '../screenshots/02-memo.png' });
  await pg.click('#tamper'); await pg.waitForTimeout(300);
  await pg.evaluate(() => document.querySelector('#auditSlot').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(400);
  await pg.screenshot({ path: '../screenshots/03-audit.png' });
  await b.close();
})();
