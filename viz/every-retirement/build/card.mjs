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
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400..700&display=swap" rel="stylesheet">
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:1200px;height:630px;background:#ffffff;font-family:'Schibsted Grotesk',Helvetica,Arial,sans-serif;color:#121212;overflow:hidden;position:relative}
  .txt{position:absolute;left:60px;top:62px;width:540px}
  .label{font-size:20px;font-weight:500;color:#696969}
  h1{font-weight:700;font-size:58px;line-height:1.04;letter-spacing:-.02em;margin:14px 0 20px}
  p{font-size:22px;line-height:1.42;color:#3a3a3a;max-width:500px}
  .legend{display:flex;flex-wrap:nowrap;gap:18px;margin-top:22px;font-size:17px;color:#3a3a3a}
  .legend span{display:inline-flex;align-items:center;gap:9px}
  .legend b{display:inline-block;width:22px;height:4px}
  .stat{position:absolute;left:60px;bottom:56px;width:500px;padding-top:14px;border-top:1px solid #121212;font-size:18px;color:#696969}
  .stat strong{font-size:40px;color:#121212;font-weight:700;display:block;letter-spacing:-.015em;line-height:1.1}
  canvas{position:absolute;right:32px;top:44px}
  .site{position:absolute;right:48px;bottom:26px;font-size:17px;font-weight:700;color:#121212}
</style></head><body>
<canvas id="c" width="1056" height="1084" style="width:528px;height:542px"></canvas>
<div class="txt">
  <p class="label">U.S. market history, 1871 to 2026</p>
  <h1>Every retirement since 1871</h1>
  <p>$1M, spending $40K a year raised with inflation, 60/40, for 30 years. One line per start year.</p>
  <div class="legend"><span><b style="background:#c04730"></b>Ran out</span><span><b style="background:#3ca8bc"></b>Ended below start</span><span><b style="background:#007e68"></b>Ended above start</span></div>
</div>
<div class="stat" id="stat"></div>
<script>${engine}</script>
<script>
window.addEventListener('load', () => Promise.all([document.fonts.load('15px "Schibsted Grotesk"'), document.fonts.load('700 16px "Schibsted Grotesk"')]).then(draw));
function draw() {
  const E = window.EREngine, D = E.prepare(${data});
  const R = E.simulateAll(D, { stocks: 0.6, years: 30, fee: 0.001, rate: 0.04, rule: 'constant' });
  const s = R.summary;
  document.getElementById('stat').innerHTML = '<strong>' + Math.round(s.successRate * 100) + '% lasted 30 years</strong>' + (s.count - s.failed) + ' of ' + s.count + ' complete start years, 1871 to 1996';
  const cv = document.getElementById('c'), ctx = cv.getContext('2d');
  ctx.scale(2, 2);
  const W = 528, H = 542, m = { l: 58, r: 26, t: 36, b: 52 }, iw = W - m.l - m.r, ih = H - m.t - m.b, ymax = 4;
  const x = i => m.l + i / 360 * iw, y = v => m.t + ih - Math.min(v, ymax * 1.02) / ymax * ih;
  ctx.font = '15px "Schibsted Grotesk"'; ctx.fillStyle = '#696969'; ctx.textAlign = 'right';
  for (let v = 0; v <= ymax; v++) {
    ctx.strokeStyle = v ? '#f0f0ee' : '#cfd2ce'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(m.l, Math.round(y(v)) + .5); ctx.lineTo(m.l + iw, Math.round(y(v)) + .5); ctx.stroke();
    ctx.fillText(v ? '$' + v + 'M' : '$0', m.l - 10, y(v) + 4);
  }
  ctx.textAlign = 'center';
  for (let t = 0; t <= 30; t += 10) ctx.fillText(String(t), x(t * 12), m.t + ih + 22);
  ctx.textAlign = 'left'; ctx.fillText('Years since retiring', m.l, H - 12);
  ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t - 4, iw + 4, ih + 6); ctx.clip();
  const col = { open: '#b4b9b6', low: '#3ca8bc', up: '#007e68', out: '#c04730' };
  for (const k of ['open', 'low', 'up', 'out']) {
    ctx.strokeStyle = col[k]; ctx.globalAlpha = k === 'out' ? .95 : .5; ctx.lineWidth = k === 'out' ? 1.8 : 1.1;
    ctx.beginPath();
    for (const r of R.runs) { if (r.outcome !== k) continue; ctx.moveTo(x(0), y(r.path[0])); for (let i = 1; i < r.len; i++) ctx.lineTo(x(i), y(r.path[i])); }
    ctx.stroke();
  }
  ctx.restore(); ctx.globalAlpha = 1;
  ctx.setLineDash([6, 4]); ctx.strokeStyle = '#696969'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(m.l, y(1)); ctx.lineTo(m.l + iw, y(1)); ctx.stroke(); ctx.setLineDash([]);
  const r66 = R.runs.find(r => r.year === 1966);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.beginPath();
  for (let i = 0; i < r66.len; i++) i ? ctx.lineTo(x(i), y(r66.path[i])) : ctx.moveTo(x(i), y(r66.path[i]));
  ctx.stroke(); ctx.strokeStyle = '#121212'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#121212'; ctx.font = '700 16px "Schibsted Grotesk"'; ctx.textAlign = 'left';
  const ex = x(r66.len - 1), ey = y(0);
  ctx.beginPath(); ctx.arc(ex, ey, 5, 0, 7); ctx.fill();
  const lab = '1966: ran out in ' + (1966 + Math.floor(r66.ranOut / 12));
  ctx.textAlign = 'right'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.strokeText(lab, ex - 12, ey - 44);
  ctx.fillText(lab, ex - 12, ey - 44);
  ctx.strokeStyle = '#121212'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ex - 8, ey - 40); ctx.lineTo(ex - 2, ey - 8); ctx.stroke();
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
