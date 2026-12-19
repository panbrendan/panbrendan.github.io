// Render card.jpg (1200x630, the og:image) from the real engine + data.
// Usage (from viz/every-retirement/): node build/card.mjs . card.jpg
// Needs puppeteer: set PUPPETEER_DIR to a folder whose node_modules has it.
import { createRequire } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
const require = createRequire((process.env.PUPPETEER_DIR || '/Users/brendanpan/Documents/PersonalProjects/yuzu-springs') + '/');
const puppeteer = require('puppeteer');
const [VIZ, OUT] = process.argv.slice(2);
const engine = readFileSync(VIZ + '/engine.js', 'utf8');
const data = readFileSync(VIZ + '/data/history.json', 'utf8');

const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..600;1,9..144,300..600&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:1200px;height:630px;background:#f6f1e9;font-family:Inter,sans-serif;color:#1d1a16;overflow:hidden;position:relative}
  .txt{position:absolute;left:64px;top:58px;width:520px}
  .eyebrow{font-family:'JetBrains Mono',monospace;font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:#7d7468}
  .eyebrow i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#c0532e;margin-right:10px;vertical-align:1px}
  h1{font-family:Fraunces,serif;font-weight:400;font-size:68px;line-height:1.02;letter-spacing:-.025em;margin:22px 0 22px}
  h1 em{color:#c0532e}
  p{font-size:22px;line-height:1.45;color:#4a443c}
  .legend{display:flex;gap:18px;margin-top:26px;font-size:16px;color:#4a443c}
  .legend span{display:inline-flex;align-items:center;gap:9px}
  .legend b{display:inline-block;width:22px;height:4px;border-radius:2px}
  .stat{position:absolute;left:64px;bottom:54px;font-size:17px;color:#7d7468}
  .stat strong{font-size:44px;color:#1d1a16;font-weight:600;display:block;letter-spacing:-.01em;line-height:1.1}
  canvas{position:absolute;right:40px;top:40px}
  .card{position:absolute;right:28px;top:28px;width:600px;height:574px;background:#fffcf7;border:1px solid #e2d9cb;border-radius:26px}
</style></head><body>
<div class="card"></div>
<canvas id="c" width="1152" height="1100" style="width:576px;height:550px"></canvas>
<div class="txt">
  <p class="eyebrow"><i></i>U.S. markets, 1871&ndash;2026</p>
  <h1>Every retirement <em>since&nbsp;1871</em></h1>
  <p>$1M, spending $40K a year raised with inflation, 60/40, for 30 years. One line per start year.</p>
  <div class="legend"><span><b style="background:#c04730"></b>Ran out</span><span><b style="background:#3ca8bc"></b>Ended below start</span><span><b style="background:#007e68"></b>Ended above start</span></div>
</div>
<div class="stat" id="stat"></div>
<script>${engine}</script>
<script>
window.addEventListener('load', () => Promise.all([document.fonts.load('13px Inter'), document.fonts.load('600 15px Inter')]).then(draw));
function draw() {
  const E = window.EREngine, D = E.prepare(${data});
  const R = E.simulateAll(D, { stocks: 0.6, years: 30, fee: 0.001, rate: 0.04, rule: 'constant' });
  const s = R.summary;
  document.getElementById('stat').innerHTML = '<strong>' + Math.round(s.successRate * 100) + '% made it</strong>' + (s.count - s.failed) + ' of ' + s.count + ' complete start years';
  const cv = document.getElementById('c'), ctx = cv.getContext('2d');
  ctx.scale(2, 2);
  const W = 576, H = 550, m = { l: 58, r: 26, t: 36, b: 52 }, iw = W - m.l - m.r, ih = H - m.t - m.b, ymax = 4;
  const x = i => m.l + i / 360 * iw, y = v => m.t + ih - Math.min(v, ymax * 1.02) / ymax * ih;
  ctx.font = '13px Inter'; ctx.fillStyle = '#7d7468'; ctx.textAlign = 'right';
  for (let v = 0; v <= ymax; v++) {
    ctx.strokeStyle = v ? '#efe8dc' : '#d6ccbd'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(m.l, Math.round(y(v)) + .5); ctx.lineTo(m.l + iw, Math.round(y(v)) + .5); ctx.stroke();
    ctx.fillText(v ? '$' + v + 'M' : '$0', m.l - 10, y(v) + 4);
  }
  ctx.textAlign = 'center';
  for (let t = 0; t <= 30; t += 10) ctx.fillText(String(t), x(t * 12), m.t + ih + 22);
  ctx.textAlign = 'left'; ctx.fillText('Years since retiring', m.l, H - 12);
  ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t - 4, iw + 4, ih + 6); ctx.clip();
  const col = { open: '#b9ad9e', low: '#3ca8bc', up: '#007e68', out: '#c04730' };
  for (const k of ['open', 'low', 'up', 'out']) {
    ctx.strokeStyle = col[k]; ctx.globalAlpha = k === 'out' ? .95 : .5; ctx.lineWidth = k === 'out' ? 1.8 : 1.1;
    ctx.beginPath();
    for (const r of R.runs) { if (r.outcome !== k) continue; ctx.moveTo(x(0), y(r.path[0])); for (let i = 1; i < r.len; i++) ctx.lineTo(x(i), y(r.path[i])); }
    ctx.stroke();
  }
  ctx.restore(); ctx.globalAlpha = 1;
  ctx.setLineDash([6, 4]); ctx.strokeStyle = '#7d7468'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(m.l, y(1)); ctx.lineTo(m.l + iw, y(1)); ctx.stroke(); ctx.setLineDash([]);
  const r66 = R.runs.find(r => r.year === 1966);
  ctx.strokeStyle = '#fffcf7'; ctx.lineWidth = 5; ctx.beginPath();
  for (let i = 0; i < r66.len; i++) i ? ctx.lineTo(x(i), y(r66.path[i])) : ctx.moveTo(x(i), y(r66.path[i]));
  ctx.stroke(); ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#1d1a16'; ctx.font = '600 15px Inter'; ctx.textAlign = 'left';
  const ex = x(r66.len - 1), ey = y(0);
  ctx.beginPath(); ctx.arc(ex, ey, 5, 0, 7); ctx.fill();
  const lab = '1966: ran out in ' + (1966 + Math.floor(r66.ranOut / 12));
  ctx.textAlign = 'right'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fffcf7'; ctx.lineWidth = 5; ctx.strokeText(lab, ex - 12, ey - 44);
  ctx.fillText(lab, ex - 12, ey - 44);
  ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ex - 8, ey - 40); ctx.lineTo(ex - 2, ey - 8); ctx.stroke();
  document.body.dataset.done = '1';
}
</script></body></html>`;

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
await page.waitForSelector('body[data-done="1"]');
for (const q of [86, 80, 74, 68]) {
  await page.screenshot({ path: OUT, type: 'jpeg', quality: q });
  const kb = statSync(OUT).size / 1024;
  console.log('quality', q, kb.toFixed(1), 'KB');
  if (kb < 150) break;
}
await browser.close();
