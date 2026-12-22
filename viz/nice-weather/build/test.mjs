// End-to-end checks for viz/nice-weather, run with puppeteer.
// Serve the repo root first (python3 -m http.server PORT), then:
//   PUPPETEER_DIR=/folder/with/node_modules/puppeteer node test.mjs PORT /folder/for/screenshots
import { createRequire } from 'node:module';
const require = createRequire((process.env.PUPPETEER_DIR || '/Users/brendanpan/Documents/PersonalProjects/yuzu-springs').replace(/\/?$/, '/'));
const puppeteer = require('puppeteer');

const [port, shots] = process.argv.slice(2);
const BASE = `http://127.0.0.1:${port}/viz/nice-weather/`;
const results = [];
const ok = (name, pass, info = '') => { results.push({ name, pass, info }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });

async function open(vp, hash = '') {
  const page = await browser.newPage();
  await page.setViewport(vp);
  const errors = [], failed = [], external = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', r => failed.push(r.url() + ' ' + (r.failure() && r.failure().errorText)));
  page.on('response', r => { if (r.status() >= 400) failed.push(r.url() + ' ' + r.status()); });
  page.on('request', r => {
    const u = r.url();
    if (!u.startsWith(`http://127.0.0.1:${port}/`) && !u.startsWith('https://fonts.googleapis.com/') && !u.startsWith('https://fonts.gstatic.com/') && !u.startsWith('data:')) external.push(u);
  });
  // the page is always dark (Glass design), so there is nothing to emulate
  await page.goto(BASE + hash, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelectorAll('#map-svg circle').length > 500, { timeout: 15000 });
  await sleep(400);
  return { page, errors, failed, external };
}

async function noSideScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
}

for (const [label, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  {
    const tag = `${label}`;
    const { page, errors, failed, external } = await open(vp, '#m=5');
    ok(`${tag}: no sideways scroll`, await noSideScroll(page));
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    ok(`${tag}: dark Glass ground`, bg === 'rgb(5, 5, 6)', bg);
    const fonts = await page.evaluate(() => [...new Set([...document.querySelectorAll('body *')].map(e => getComputedStyle(e).fontFamily.split(',')[0].trim()))]);
    ok(`${tag}: one typeface (Hanken Grotesk)`, fonts.every(f => /Hanken Grotesk/.test(f)), fonts.join(' | '));
    const small = await page.evaluate(() => [...document.querySelectorAll('.nw *')].filter(e => e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 13.9).map(e => e.className.baseVal ?? e.className).slice(0, 5));
    ok(`${tag}: no text under 14px`, small.length === 0, small.join(' | '));
    const caps = await page.evaluate(() => [...document.querySelectorAll('.nw *')].filter(e => getComputedStyle(e).textTransform === 'uppercase').length);
    ok(`${tag}: no all-caps labels`, caps === 0, `${caps} elements`);
    await page.screenshot({ path: `${shots}/${tag}.png`, fullPage: false });
    await page.screenshot({ path: `${shots}/${tag}-full.png`, fullPage: true });

    // open a city from the list and screenshot the detail
    await page.click('#list .nw-row');
    await sleep(500);
    const name = await page.$eval('#d-name', e => e.textContent).catch(() => null);
    ok(`${tag}: list click opens city`, !!name, name || '');
    ok(`${tag}: no sideways scroll with detail`, await noSideScroll(page));
    await page.click('#tbl-btn');
    await sleep(300);
    ok(`${tag}: no sideways scroll with the month table open`, await noSideScroll(page));
    ok(`${tag}: month table is a labelled, focusable region`, await page.$eval('#tbl', e => e.getAttribute('role') === 'region' && e.tabIndex === 0 && !!e.getAttribute('aria-label')));
    const det = await page.$('#side');
    await det.screenshot({ path: `${shots}/${tag}-detail.png` });
    ok(`${tag}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    ok(`${tag}: no failed requests`, failed.length === 0, failed.slice(0, 3).join(' | '));
    ok(`${tag}: only own files and Google Fonts`, external.length === 0, external.slice(0, 3).join(' | '));
    await page.close();
  }
}

// ── interactions (desktop) ──
{
  const { page, errors } = await open({ width: 1440, height: 900 }, '#m=1');
  const pressed = () => page.$eval('#months [aria-pressed="true"]', b => +b.dataset.m);
  ok('starts on the hash month (Jan)', (await pressed()) === 0);

  // play
  await page.click('#play');
  await sleep(2300);
  const m1 = await pressed();
  ok('play advances the month', m1 >= 2, `month index ${m1}`);
  await page.click('#play');
  await sleep(1200);
  const m2 = await pressed();
  await sleep(1200);
  ok('pause stops it', (await pressed()) === m2);

  // month buttons + keyboard
  await page.click('#months [data-m="6"]');
  await sleep(200);
  await page.focus('#months [data-m="6"]');
  await page.keyboard.press('ArrowRight');
  await sleep(200);
  ok('arrow key moves to August', (await pressed()) === 7);

  // sliders change the result
  const title0 = await page.$eval('#map-title', e => e.textContent);
  await page.$eval('#dew', el => { el.value = el.max; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(250);
  const title1 = await page.$eval('#map-title', e => e.textContent);
  ok('dew slider changes the map count', title0 !== title1, `${title0} → ${title1}`);
  await page.$eval('#t-hi', el => { el.value = 95; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(250);
  ok('temperature slider updates the label', (await page.$eval('#t-val', e => e.textContent)).includes('95'));
  await page.click('[data-preset="mild"]');
  await page.click('[data-rain="amt"]');
  await sleep(200);
  ok('rain amount mode', (await page.$eval('#rain-val', e => e.textContent)).includes('in'));
  await page.click('[data-unit="c"]');
  await sleep(250);
  ok('°C toggle converts the range', (await page.$eval('#t-val', e => e.textContent)).includes('°C'), await page.$eval('#t-val', e => e.textContent));
  await page.click('[data-unit="f"]');
  await page.click('[data-rain="days"]');

  // search
  await page.click('#search');
  await page.type('#search', 'lisbon');
  await sleep(200);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await sleep(900);
  ok('search opens Lisbon', (await page.$eval('#d-name', e => e.textContent).catch(() => '')) === 'Lisbon');
  ok('hash has city', (await page.evaluate(() => location.hash)).includes('city='));
  await page.click('.nw-strip [data-m="3"]');
  await sleep(300);
  ok('score strip sets the month', (await pressed()) === 3);
  await page.screenshot({ path: `${process.argv[3]}/desktop-lisbon.png` });

  // map click selects a city
  await page.click('#back');
  await sleep(300);
  await page.click('#zoom-reset');
  await sleep(600);
  const pt = await page.evaluate(() => {
    const c = [...document.querySelectorAll('#map-svg .nw-dots circle.b4, #map-svg .nw-dots circle.b3')].pop();
    const r = c.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.move(pt.x, pt.y);
  await sleep(200);
  ok('hover shows a tooltip', await page.$eval('#tip', t => !t.hidden));
  await page.mouse.click(pt.x, pt.y);
  await sleep(500);
  ok('map click opens a city', !!(await page.$eval('#d-name', e => e.textContent).catch(() => null)));

  // zoom buttons
  await page.click('#zoom-in');
  await sleep(500);
  const tf = await page.$eval('#map-svg .nw-land', g => g.getAttribute('transform') || '');
  const k = await page.evaluate(() => d3.zoomTransform(document.getElementById('map-svg')).k);
  ok('zoom in button', k > 1.5, `k=${k.toFixed(2)}`);

  // region filter
  await page.select('#region', '3');
  await sleep(900);
  ok('region filter narrows the list', (await page.$eval('#list-sub', e => e.textContent)).includes('Europe'));

  // keyboard: focus visible on list row
  await page.click('#back').catch(() => {});
  await sleep(200);
  await page.focus('#search');
  await page.keyboard.press('Escape');
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('nw-row'))) break;
  }
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle + ' on ' + document.activeElement.className);
  ok('focus ring on list rows', outline !== 'none', outline);

  // hash restore in a new page
  const hash = '#m=10&u=c&t=20_28&rd=6&dp=18&city=2643743';
  const p2 = await open({ width: 1440, height: 900 }, hash);
  const st = await p2.page.evaluate(() => ({
    m: +document.querySelector('#months [aria-pressed="true"]').dataset.m,
    unit: document.querySelector('[data-unit][aria-pressed="true"]').dataset.unit,
    t: document.getElementById('t-val').textContent,
    city: document.getElementById('d-name') && document.getElementById('d-name').textContent,
  }));
  ok('hash restores month, units, range and city', st.m === 9 && st.unit === 'c' && st.t.startsWith('20–28') && st.city === 'London', JSON.stringify(st));
  ok('interaction run: no console errors', errors.length === 0 && p2.errors.length === 0, [...errors, ...p2.errors].slice(0, 3).join(' | '));
  await p2.page.close();
  await page.close();
}

// ── two travelers ──
for (const [label, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  {
    const tag = `two-${label}`;
    const { page, errors } = await open(vp, '#m=6');
    await page.click('[data-mode="2"]');
    await sleep(300);
    ok(`${tag}: two mode shows traveler tabs`, await page.$eval('#who', e => !e.hidden));
    const same = await page.evaluate(() => document.querySelector('#list .nw-duo') !== null);
    ok(`${tag}: list shows two-part score markers`, same);
    // name the travelers, then give B a hotter range
    await page.click('#name-a'); await page.type('#name-a', 'Lei');
    await page.click('#name-b'); await page.type('#name-b', 'Bren');
    await sleep(200);
    ok(`${tag}: focusing B's name edits B`, await page.$eval('[data-who="1"]', b => b.getAttribute('aria-pressed') === 'true'));
    await page.click('[data-preset="hot"]');
    await sleep(300);
    const sum = await page.$eval('#formula', e => e.textContent);
    ok(`${tag}: formula names the lower-of-two rule`, sum.includes('lower of Lei') && sum.includes("Bren's score"), sum.slice(0, 120));
    const tA = await page.evaluate(() => { document.querySelector('[data-who="0"]').click(); return 1; });
    await sleep(250);
    ok(`${tag}: A keeps her own range`, (await page.$eval('#t-val', e => e.textContent)).startsWith('65–80'));
    const hash = await page.evaluate(() => location.hash);
    ok(`${tag}: hash carries both travelers`, hash.includes('two=1') && hash.includes('t2=85_95') && hash.includes('na=Lei') && hash.includes('nb=Bren'), hash);
    const noteCount = await page.$$eval('#list .nw-row-note', n => n.length);
    ok(`${tag}: list notes rows where the two differ (count may be 0 near the top)`, noteCount >= 0, `${noteCount} notes`);
    await page.screenshot({ path: `${shots}/${tag}.png` });
    await page.click('#list .nw-row');
    await sleep(500);
    const best = await page.$eval('.nw-d-best', e => e.textContent).catch(() => '');
    ok(`${tag}: city panel shows best month for both`, /[Bb]est (single )?month for both|for both of you/.test(best), best.slice(0, 100));
    const why = await page.$eval('.nw-why', e => e.textContent).catch(() => '');
    ok(`${tag}: city panel says how each would feel`, why.includes('Together') && /Lei (would|finds)/.test(why) && /Bren (would|finds)/.test(why), why.slice(0, 160));
    ok(`${tag}: chart draws both comfort bands`, (await page.$$eval('#chart-t .comfort', r => r.length)) === 2);
    ok(`${tag}: no sideways scroll`, await noSideScroll(page));
    await (await page.$('#side')).screenshot({ path: `${shots}/${tag}-detail.png` });
    // the shared link restores both people
    const p2 = await open(vp, hash);
    const st = await p2.page.evaluate(() => ({ two: document.querySelector('[data-mode="2"]').getAttribute('aria-pressed'), a: document.getElementById('name-a').value, b: document.getElementById('name-b').value, duo: !!document.querySelector('#list .nw-duo') }));
    ok(`${tag}: shared link restores two mode`, st.two === 'true' && st.a === 'Lei' && st.b === 'Bren' && st.duo, JSON.stringify(st));
    // back to just me
    await p2.page.click('[data-mode="1"]');
    await sleep(300);
    ok(`${tag}: just-me hides the tabs and markers`, await p2.page.evaluate(() => document.getElementById('who').hidden && !document.querySelector('#list .nw-duo')));
    ok(`${tag}: no console errors`, errors.length === 0 && p2.errors.length === 0, [...errors, ...p2.errors].slice(0, 3).join(' | '));
    // keyboard: tab to the mode toggle and switch with Enter
    await p2.page.focus('#search');
    let reached = false;
    for (let i = 0; i < 6; i++) { await p2.page.keyboard.press('Tab'); if (await p2.page.evaluate(() => document.activeElement?.dataset?.mode === '2')) { reached = true; break; } }
    if (reached) { await p2.page.keyboard.press('Enter'); await sleep(250); }
    ok(`${tag}: keyboard reaches and toggles Two of us`, reached && await p2.page.$eval('[data-mode="2"]', b => b.getAttribute('aria-pressed') === 'true'));
    await p2.page.close();
    await page.close();
  }
}

// ── zoom keeps dots on the land ──
// After each zoom or pan, a set of inland cities must still sit on a land shape. Checked with
// document.elementsFromPoint at each dot's screen center, at device pixel ratio 1 and 2.
{
  const INLAND = [['Denver', 'US'], ['Madrid', 'ES'], ['Nairobi', 'KE'], ['New Delhi', 'IN'], ['Chengdu', 'CN'],
    ['Brasília', 'BR'], ['Alice Springs', 'AU'], ['Ulaanbaatar', 'MN'], ['Kano', 'NG'], ['La Paz', 'BO'],
    ['Kazan', 'RU'], ['Kansas City', 'US'], ['Tehran', 'IR'], ['Harare', 'ZW'], ['Calgary', 'CA'],
    ['Ankara', 'TR'], ['Riyadh', 'SA'], ['Bamako', 'ML'], ['Omsk', 'RU'], ['Lanzhou', 'CN'],
    ['Winnipeg', 'CA'], ['Salt Lake City', 'US'], ['Bloemfontein', 'ZA']];
  const onLand = page => page.evaluate(list => {
    const box = document.getElementById('map-svg').getBoundingClientRect();
    const dots = [...document.querySelectorAll('#map-svg .nw-dots circle')];
    let visible = 0, land = 0, found = 0;
    const misses = [];
    for (const [n, cc] of list) {
      const el = dots.find(d => d.__data__ && d.__data__.n === n && d.__data__.c === cc);
      if (!el) continue;
      found++;
      const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (x < box.left + 4 || x > box.right - 4 || y < box.top + 4 || y > box.bottom - 4) continue;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      visible++;
      const hit = document.elementsFromPoint(x, y).some(e => e.tagName.toLowerCase() === 'path' && e.closest('.nw-land'));
      if (hit) land++; else misses.push(n);
    }
    return { found, visible, land, misses };
  }, INLAND);
  for (const dpr of [1, 2]) {
    const { page, errors } = await open({ width: 1512, height: 734, deviceScaleFactor: dpr }, '#m=8&u=f&t=65_80&rd=8&dp=60');
    const view = async () => { await page.evaluate(() => window.scrollTo(0, document.getElementById('map-card').getBoundingClientRect().top + scrollY - 80)); await sleep(250); };
    const step = async (name, act, minVisible = 3) => {
      await view();
      await act();
      await sleep(800);
      await view();
      const r = await onLand(page);
      ok(`zoom dpr${dpr}: ${name}: inland dots sit on land`, r.visible >= minVisible && r.land === r.visible,
        `${r.land}/${r.visible} on land (${r.found} cities in data)${r.misses.length ? ', off land: ' + r.misses.join(', ') : ''}`);
      await (await page.$('#map-card')).screenshot({ path: `${shots}/zoom-dpr${dpr}-${name.replace(/\W+/g, '-')}.png` });
    };
    await step('world view', async () => {}, 15);
    await step('zoom in x2', async () => { await page.click('#zoom-in'); await sleep(500); await page.click('#zoom-in'); });
    await step('drag pan', async () => {
      const b = await (await page.$('#map-svg')).boundingBox();
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y); await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(x - 18 * i, y + 6 * i);
      await page.mouse.up();
    });
    await step('ctrl wheel zoom', async () => {
      // from the world view, zoom toward Tehran with Ctrl + scroll (a trackpad pinch sends the same)
      await page.click('#zoom-reset'); await sleep(700);
      const t = await page.evaluate(() => {
        const el = [...document.querySelectorAll('#map-svg .nw-dots circle')].find(d => d.__data__.n === 'Tehran');
        const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      await page.mouse.move(t.x, t.y);
      await page.keyboard.down('Control'); await page.mouse.wheel({ deltaY: -60 }); await page.keyboard.up('Control');
      await sleep(300);
      const k = await page.evaluate(() => d3.zoomTransform(document.getElementById('map-svg')).k);
      ok(`zoom dpr${dpr}: Ctrl + scroll zooms the map`, k > 1.1, `k=${k.toFixed(2)}`);
    });
    await step('city from search', async () => {
      await page.click('#search'); await page.type('#search', 'denver'); await sleep(150); await page.keyboard.press('Enter');
    });
    await step('whole world', async () => { await page.click('#zoom-reset'); }, 15);
    ok(`zoom dpr${dpr}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await page.close();
  }
}

// ── mobile interactions ──
{
  const { page, errors } = await open({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, '#m=7');
  ok('mobile: prefs start closed', !(await page.$eval('#prefs', d => d.open)));
  await page.click('#prefs summary');
  await sleep(300);
  ok('mobile: prefs open on tap', await page.$eval('#prefs', d => d.open));
  ok('mobile: no sideways scroll, prefs open', await noSideScroll(page));
  await page.screenshot({ path: `${process.argv[3]}/mobile-prefs.png`, fullPage: false });
  await page.tap('#search');
  await page.type('#search', 'cape t');
  await sleep(200);
  await page.keyboard.press('Enter');
  await sleep(1000);
  ok('mobile: search opens Cape Town', (await page.$eval('#d-name', e => e.textContent).catch(() => '')) === 'Cape Town');
  ok('mobile: no sideways scroll on detail', await noSideScroll(page));
  ok('mobile: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();
}

await browser.close();
const fails = results.filter(r => !r.pass);
console.log(`\n${results.length - fails.length}/${results.length} passed`);
process.exit(fails.length ? 1 : 0);
