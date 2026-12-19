// Screenshot build/card.html to card.jpg (1200x630, under 150 KB).
//   node card.mjs <folder that has node_modules/puppeteer> <url of build/card.html> <out.jpg>
import { createRequire } from 'node:module';
import { statSync } from 'node:fs';
const [pdir, url, out] = process.argv.slice(2);
const puppeteer = createRequire(pdir.endsWith('/') ? pdir : pdir + '/')('puppeteer');
const browser = await puppeteer.launch({ headless: 'new' });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'networkidle0' });
await page.waitForSelector('body[data-ready="1"]');
await page.evaluate(() => document.fonts.ready);
for (const q of [88, 84, 80, 76, 72]) {
  await page.screenshot({ path: out, type: 'jpeg', quality: q, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  const kb = statSync(out).size / 1024;
  console.log(`quality ${q}: ${kb.toFixed(0)} KB`);
  if (kb < 150) break;
}
await browser.close();
