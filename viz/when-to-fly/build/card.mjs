// Render card.jpg (1200x630) from build/card.html. Serve the repo root first:
//   python3 -m http.server 8000   then   node card.mjs http://127.0.0.1:8000 <puppeteer dir>
import { createRequire } from 'node:module';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const [base, ppDir] = process.argv.slice(2);
const require = createRequire(join(ppDir, 'x.js'));
const puppeteer = require('puppeteer');
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'card.jpg');
const browser = await puppeteer.launch({ headless: 'new' });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await page.goto(`${base}/viz/when-to-fly/build/card.html`, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');
await page.evaluate(() => document.fonts.ready);
for (const q of [90, 85, 80, 75, 70]) {
  await page.screenshot({ path: out, type: 'jpeg', quality: q, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  const kb = statSync(out).size / 1024;
  console.log(`card.jpg quality ${q}: ${kb.toFixed(0)} KB`);
  if (kb < 150) break;
}
await browser.close();
