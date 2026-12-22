/* Every retirement since 1871: the page. Needs engine.js (window.EREngine). */
(function () {
  'use strict';

  const E = window.EREngine;
  const $ = id => document.getElementById(id);
  const SVG = 'http://www.w3.org/2000/svg';
  const root = $('er');

  const DEFAULTS = { p: 1000000, r: 4, n: 30, s: 60, f: 0.1, rule: 'constant', y: null, lens: 'total', chg: [] };
  const MAX_CHANGES = 6;
  const KPI_LABELS = {
    total: ['Success rate', 'Safe withdrawal rate', 'Worst start year', 'Lowest balance', 'Median end balance', 'Paid by dividends'],
    div: ['Years fully covered', 'Typical coverage', 'Longest selling stretch', 'Sold to fill the gap', 'Yield needed', 'Best start for dividends'],
  };
  const LENS_BINS = [
    { v: '--er-lens0', label: 'none', group: 'Years dividends paid it all' },
    { v: '--er-h1', label: 'under 25%' },
    { v: '--er-h2', label: '25\u201350%' },
    { v: '--er-h3', label: '50\u201375%' },
    { v: '--er-h4', label: '75\u201399%' },
    { v: '--er-h5', label: 'every year' },
    { v: '--er-nowd', label: 'no withdrawal needed' },
  ];
  const LIMITS = { p: [1000, 1e10], r: [0.5, 15], n: [10, 50], s: [0, 100], f: [0, 2] };
  const RATES = Array.from({ length: 29 }, (_, i) => Math.round((0.02 + i * 0.0025) * 1e4) / 1e4);
  const RULE_HINTS = {
    constant: 'Spend the same amount every year, raised with inflation. The classic \u201c4% rule.\u201d',
    percent: 'Each January, spend that share of what the portfolio is worth. It can\u2019t run out, but spending swings with markets.',
    guardrails: 'Same real amount, but cut 10% when spending tops 120% of your starting rate, and raise 10% when it drops below 80%.',
  };
  const STORIES = [
    { year: 1906, chip: 'panic', title: 'A panic, then a war',
      body: 'A banking panic hit in 1907. Then came World War I: prices more than doubled from 1915 to 1920, and stocks lost 47% of their real value from late 1916 to the end of 1920. One of the hardest starts before the 1960s.',
      events: [['1907-11', 'Panic of 1907'], ['1920-12', '1920 low']] },
    { year: 1929, chip: 'crash', title: 'The Great Crash',
      body: 'Stocks lost 77% of their real value from September 1929 to June 1932. But prices also fell 27% by 1933, so bonds and every dollar of spending went further. Balanced portfolios held up better than the crash suggests.',
      events: [['1932-06', '1932 low']] },
    { year: 1937, chip: 'war years', title: 'A second crash, then war inflation',
      body: 'Stocks fell 48% in real terms from early 1937 to 1942. Then prices rose 74% from 1941 to 1948 while interest rates were held low, so bonds lost buying power for years.',
      events: [['1942-04', '1942 low']] },
    { year: 1966, chip: 'stagflation', title: 'Stagflation: the hardest start',
      body: 'Prices nearly tripled from 1966 to 1982, and inflation reached 15% in 1980. In August 1982 stocks were worth 26% less in real terms than in January 1966, and rising rates cost bonds 2.3% a year after inflation. Most studies of the 4% rule find their worst case here.',
      events: [['1974-12', '1974 low'], ['1980-02', '15% inflation']] },
    { year: 1982, chip: 'bull run', title: 'The great bull market',
      body: 'Inflation broke, and the 10-year yield fell from 14.6% in January 1982 to 5.3% by late 1993. From August 1982 to January 2000, stocks grew 12.7 times in real terms, almost 16% a year after inflation. One of the best times to retire.',
      events: [['1987-12', '1987 crash'], ['2000-08', '2000 peak']] },
    { year: 2000, chip: 'dot-com', title: 'The dot-com bust, then 2008',
      body: 'Two crashes of about 50% in nine years. Stocks were still worth 16% less in real terms in 2011 than in 2000, and the dividend yield was only 1.2%. This retirement is still running.',
      events: [['2003-02', '2003 low'], ['2009-03', '2009 low']] },
    { year: 2008, chip: 'crisis', title: 'The financial crisis',
      body: 'Stocks lost half their real value from October 2007 to March 2009. Then came one of the longest bull markets on record.',
      events: [['2009-03', '2009 low']] },
  ];
  const HEAT_BINS = [
    { v: '--er-r3', label: '10+ yrs early', group: 'Ran out' },
    { v: '--er-r2', label: '5\u201310 yrs early' },
    { v: '--er-r1', label: 'under 5 yrs early' },
    { v: '--er-mid', label: 'under 25% of start left', group: 'Lasted' },
    { v: '--er-c1', label: '25\u2013100% of start left' },
    { v: '--er-c2', label: '1\u20132\u00d7 start' },
    { v: '--er-c3', label: '2\u00d7 or more' },
  ];
  const OUTCOME_LABEL = { out: 'Ran out', low: 'Lasted, ended below start', up: 'Ended above start', open: 'Still going' };

  let json = null, D = null, infl = null, yields = null;
  const isLens = () => S.lens === 'div';
  const S = Object.assign({}, DEFAULTS, { chg: [] });
  let CH = null;   // later changes as engine arrays (null when none apply)
  let anchor = 'rate';
  let R = null, H = null, gridKey = '';
  let dragging = false;       // a slider is being dragged: draw the paths coarsely
  let C = {};
  let hover = null;           // { run, m } on the paths chart
  let divHover = null;        // year index on the dividend chart
  let heatHover = null;       // { col, row }
  let heatCursor = null;      // keyboard cursor { col, row }
  let heatSticky = null;      // touch: the cell picked by the first tap { col, row }
  let heatPtr = 'mouse';      // pointer type of the last press on the heatmap
  let hashArmed = false;
  let frame = 0;
  let computeId = 0, themeId = 0, canvasKey = '';
  const dirty = new Set();

  /* ── Formatting ─────────────────────────────────────── */

  const trimZ = s => s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  function usd(v) {
    const a = Math.abs(v), sign = v < 0 ? '-' : '';
    if (a >= 1e9) return sign + '$' + trimZ((a / 1e9).toFixed(a >= 1e10 ? 1 : 2)) + 'B';
    if (a >= 1e6) return sign + '$' + trimZ((a / 1e6).toFixed(a >= 1e7 ? 1 : 2)) + 'M';
    if (a >= 1e5) return sign + '$' + Math.round(a / 1e3) + 'K';
    if (a >= 1e3) return sign + '$' + trimZ((a / 1e3).toFixed(1)) + 'K';
    return sign + '$' + Math.round(a);
  }
  const full = v => Math.round(v).toLocaleString('en-US');
  const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';
  const rateTxt = r => trimZ(r.toFixed(2)) + '%';
  const yrs = m => { const y = m / 12; return (y >= 9.95 ? Math.round(y) : trimZ(y.toFixed(1))) + (Math.abs(y - 1) < 0.05 ? ' year' : ' years'); };
  const monthName = i => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][i];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function el(tag, attrs, parent) {
    const n = document.createElementNS(SVG, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function svgText(parent, x, y, str, attrs) {
    const t = el('text', Object.assign({ x, y }, attrs || {}), parent);
    t.textContent = str;
    return t;
  }

  function niceStep(span, count) {
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }

  /* ── State <-> inputs <-> hash ──────────────────────── */

  const inputs = {
    p: $('in-portfolio'), rate: $('in-rate'), rateNum: $('in-rate-num'), spend: $('in-spend'),
    n: $('in-years'), s: $('in-stocks'), f: $('in-fee'),
  };

  function setFill(range) {
    const min = +range.min, max = +range.max;
    range.style.setProperty('--fill', ((clamp(+range.value, min, max) - min) / (max - min) * 100) + '%');
  }

  function syncInputs(except) {
    if (except !== 'p') inputs.p.value = full(S.p);
    if (except !== 'rate') inputs.rate.value = clamp(S.r, 1, 10);
    if (except !== 'rateNum') inputs.rateNum.value = S.r.toFixed(2);
    if (except !== 'spend') inputs.spend.value = full(S.p * S.r / 100);
    inputs.n.value = S.n; inputs.s.value = S.s; inputs.f.value = S.f;
    $('out-years').textContent = S.n + ' years';
    $('out-stocks').textContent = S.s + ' / ' + (100 - S.s);
    $('out-fee').textContent = S.f.toFixed(2) + '%';
    document.querySelectorAll('input[name="rule"]').forEach(r => { r.checked = r.value === S.rule; });
    document.querySelectorAll('input[name="lens"]').forEach(r => { r.checked = r.value === S.lens; });
    $('rule-hint').textContent = RULE_HINTS[S.rule];
    $('plan-summary').textContent = usd(S.p) + ' \u00b7 ' + usd(S.p * S.r / 100) + '/yr (' + rateTxt(S.r) + ') \u00b7 ' + S.n + ' yrs \u00b7 ' +
      S.s + '/' + (100 - S.s) + ' \u00b7 ' + S.f.toFixed(2) + '% fee \u00b7 ' + ({ constant: 'same real amount', percent: '% of portfolio', guardrails: 'guardrails' })[S.rule] +
      (S.chg.some(c => c.a) ? ' \u00b7 ' + S.chg.filter(c => c.a).length + (S.chg.filter(c => c.a).length === 1 ? ' later change' : ' later changes') : '');
    document.querySelectorAll('#changes-list .cg-year').forEach(i => { i.max = S.n; });
    [inputs.rate, inputs.n, inputs.s, inputs.f].forEach(setFill);
    inputs.rate.setAttribute('aria-valuetext', S.r.toFixed(2) + '% of the portfolio, ' + full(S.p * S.r / 100) + ' dollars a year');
    inputs.s.setAttribute('aria-valuetext', S.s + '% stocks, ' + (100 - S.s) + '% bonds');
    inputs.f.setAttribute('aria-valuetext', S.f.toFixed(2) + '% a year');
    inputs.n.setAttribute('aria-valuetext', S.n + ' years');
  }

  const parseMoney = s => { const v = parseFloat(String(s).replace(/[^0-9.]/g, '')); return isFinite(v) ? v : NaN; };
  const parseSigned = s => {
    const t = String(s).replace(/[\u2212\u2013]/g, '-').replace(/[^0-9.-]/g, '');
    if (t === '' || t === '-') return 0;
    const v = parseFloat(t);
    return isFinite(v) ? v : NaN;
  };
  const signedFull = v => (v < 0 ? '\u2212' : '') + full(Math.abs(v));

  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    const num = (k, lim) => { const v = parseFloat(q.get(k)); return isFinite(v) ? clamp(v, lim[0], lim[1]) : null; };
    const p = num('p', LIMITS.p), r = num('r', LIMITS.r), n = num('n', LIMITS.n), s = num('s', LIMITS.s), f = num('f', LIMITS.f);
    if (p !== null) S.p = Math.round(p);
    if (r !== null) S.r = r;
    if (n !== null) S.n = Math.round(n);
    if (s !== null) S.s = Math.round(s / 5) * 5;
    if (f !== null) S.f = Math.round(f * 20) / 20;
    const rule = q.get('rule');
    if (rule && rule in E.RULES) S.rule = rule;
    S.lens = q.get('lens') === 'div' ? 'div' : 'total';
    S.chg = [];
    for (const part of (q.get('c') || '').split('_')) {
      const mt = /^([is])(-?\d+(?:\.\d+)?)\.(\d+)\.([eo])$/.exec(part);
      if (!mt || S.chg.length >= MAX_CHANGES) continue;
      const t = mt[1] === 'i' ? 'income' : 'spend';
      let a = clamp(parseFloat(mt[2]), -1e9, 1e9);
      if (t === 'income') a = Math.abs(a);
      S.chg.push({ t, a: Math.round(a), y: clamp(parseInt(mt[3], 10), 1, LIMITS.n[1]), once: mt[4] === 'o' });
    }
    const y = parseInt(q.get('y'), 10);
    S.y = isFinite(y) && D && y >= D.firstYear && y <= D.lastStartYear ? y : null;
    if (q.has('p') || q.has('r')) anchor = 'rate';
  }

  let hashTimer = 0;
  function writeHash() {
    if (!hashArmed) return;
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      const q = new URLSearchParams();
      q.set('p', S.p);
      q.set('r', trimZ(S.r.toFixed(4)));
      q.set('n', S.n);
      q.set('s', S.s);
      q.set('f', trimZ(S.f.toFixed(2)));
      q.set('rule', S.rule);
      if (S.y) q.set('y', S.y);
      if (isLens()) q.set('lens', 'div');
      if (S.chg.length) q.set('c', S.chg.map(c => (c.t === 'income' ? 'i' : 's') + Math.round(c.a) + '.' + c.y + '.' + (c.once ? 'o' : 'e')).join('_'));
      const h = '#' + q.toString();
      if (location.hash !== h) history.replaceState(null, '', h);
    }, 150);
  }

  function changed(opts) {
    hashArmed = true;
    syncInputs(opts && opts.except);
    schedule('compute');
  }

  // parts: 'compute' (re-simulate, then everything), 'all', or one chart: 'paths' | 'div' | 'heat'
  function schedule(...parts) {
    if (parts.length) parts.forEach(p => dirty.add(p)); else dirty.add('all');
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const d = new Set(dirty);
      dirty.clear();
      if (d.has('compute')) { compute(); d.add('all'); }
      if (d.has('all')) { renderAll(); return; }
      if (d.has('paths')) renderPaths();
      if (d.has('div')) renderDiv();
      if (d.has('heat')) renderHeat();
    });
  }

  /* ── Later changes ──────────────────────────────────── */

  const changesList = $('changes-list');

  function setRowText(li, c) {
    const i = +li.dataset.i;
    li.querySelector('[data-l="a"]').textContent = c.once ? 'Amount' : 'Amount a year';
    li.querySelector('[data-l="y"]').textContent = c.once ? 'In year' : 'From year';
    const a = li.querySelector('[data-k="a"]');
    a.inputMode = c.t === 'income' ? 'numeric' : 'text';
    a.placeholder = c.t === 'income' ? '30,000' : '-12,000';
    li.querySelector('.change-hint').hidden = c.t === 'income';
    li.querySelector('[data-k="remove"]').setAttribute('aria-label', 'Remove change ' + (i + 1));
  }

  function changeRowEl(c, i) {
    const li = document.createElement('li');
    li.className = 'change-row';
    li.dataset.i = i;
    li.setAttribute('role', 'group');
    li.setAttribute('aria-label', 'Change ' + (i + 1));
    const id = k => 'cg-' + k + '-' + i;
    li.innerHTML =
      '<div class="change-grid">' +
      '<div class="cf cf-type"><label for="' + id('t') + '">Type</label><select id="' + id('t') + '" data-k="t">' +
      '<option value="income">Income</option><option value="spend">Spending change</option></select></div>' +
      '<div class="cf cf-year"><label for="' + id('y') + '" data-l="y"></label><input class="num-input cg-year" id="' + id('y') + '" data-k="y" type="number" min="1" step="1" inputmode="numeric"></div>' +
      '<div class="cf cf-amt"><label for="' + id('a') + '" data-l="a"></label><div class="money-input"><span aria-hidden="true">$</span>' +
      '<input id="' + id('a') + '" data-k="a" type="text" autocomplete="off" aria-describedby="' + id('h') + '"></div>' +
      '<p class="change-hint" id="' + id('h') + '">Use a minus sign for less spending.</p></div>' +
      '<div class="cf cf-when"><label for="' + id('w') + '">When</label><select id="' + id('w') + '" data-k="w">' +
      '<option value="every">Every year from then</option><option value="once">Once</option></select></div>' +
      '<div class="cf cf-remove"><button type="button" class="change-remove" data-k="remove">Remove</button></div>' +
      '</div><p class="change-note" hidden></p>';
    li.querySelector('[data-k="t"]').value = c.t;
    li.querySelector('[data-k="w"]').value = c.once ? 'once' : 'every';
    li.querySelector('[data-k="a"]').value = c.a ? signedFull(c.a) : '';
    const y = li.querySelector('[data-k="y"]');
    y.value = c.y; y.max = S.n;
    setRowText(li, c);
    return li;
  }

  function renderChangeRows(focusIndex, focusKey) {
    changesList.textContent = '';
    S.chg.forEach((c, i) => changesList.appendChild(changeRowEl(c, i)));
    $('changes-empty').hidden = S.chg.length > 0;
    changesList.hidden = S.chg.length === 0;
    const add = $('add-change');
    add.disabled = S.chg.length >= MAX_CHANGES;
    add.textContent = S.chg.length >= MAX_CHANGES ? 'Up to ' + MAX_CHANGES + ' changes' : 'Add a change';
    if (focusIndex !== undefined) {
      const el = focusIndex === null ? add : changesList.querySelector('[data-i="' + focusIndex + '"] [data-k="' + focusKey + '"]');
      if (el) el.focus();
    }
  }

  function renderChangeNotes() {
    changesList.querySelectorAll('.change-row').forEach(li => {
      const c = S.chg[+li.dataset.i], note = li.querySelector('.change-note');
      if (!c) return;
      let t = '';
      if (c.y > S.n) t = 'Year ' + c.y + ' is after the ' + S.n + '-year retirement, so it is ignored.';
      else if (c.t === 'spend' && S.rule === 'percent') t = 'Ignored: the % of portfolio rule always spends its share of the portfolio.';
      note.textContent = t;
      note.hidden = !t;
    });
    const g = $('changes-note');
    const show = S.rule === 'percent' && S.chg.length > 0;
    g.textContent = show ? 'With % of portfolio, income adds to what you can spend; it does not change the portfolio.' : '';
    g.hidden = !show;
  }

  function onChangeEdit(e) {
    const el = e.target, k = el.dataset && el.dataset.k;
    if (!k || k === 'remove') return;
    const li = el.closest('li'), i = +li.dataset.i, c = S.chg[i];
    if (!c) return;
    if (k === 't') {
      c.t = el.value === 'spend' ? 'spend' : 'income';
      if (c.t === 'income') { c.a = Math.abs(c.a); li.querySelector('[data-k="a"]').value = c.a ? signedFull(c.a) : ''; }
      setRowText(li, c);
    } else if (k === 'w') {
      c.once = el.value === 'once';
      setRowText(li, c);
    } else if (k === 'a') {
      const v = parseSigned(el.value);
      if (!isFinite(v)) return;
      c.a = clamp(Math.round(c.t === 'income' ? Math.abs(v) : v), -1e9, 1e9);
      if (e.type === 'change') el.value = c.a ? signedFull(c.a) : '';
    } else if (k === 'y') {
      const v = parseInt(el.value, 10);
      if (!isFinite(v)) return;
      c.y = clamp(v, 1, LIMITS.n[1]);
      if (e.type === 'change') el.value = c.y;
    }
    changed();
  }

  function bindChanges() {
    changesList.addEventListener('input', onChangeEdit);
    changesList.addEventListener('change', onChangeEdit);
    changesList.addEventListener('click', e => {
      const b = e.target.closest('[data-k="remove"]');
      if (!b) return;
      const i = +b.closest('li').dataset.i;
      S.chg.splice(i, 1);
      renderChangeRows(S.chg.length ? Math.min(i, S.chg.length - 1) : null, 'remove');
      changed();
      $('announce').textContent = 'Change ' + (i + 1) + ' removed.';
    });
    $('add-change').addEventListener('click', () => {
      if (S.chg.length >= MAX_CHANGES) return;
      S.chg.push({ t: 'income', a: 0, y: Math.min(8, S.n), once: false });
      renderChangeRows(S.chg.length - 1, 'a');
      changed();
      $('announce').textContent = 'Change ' + S.chg.length + ' added. Enter an amount.';
    });
  }

  /* ── Compute ────────────────────────────────────────── */

  const engineRows = () => S.chg.map(c => ({ type: c.t === 'income' ? 'income' : 'spend', amount: c.a, year: c.y, once: c.once }));
  function params() {
    CH = E.buildChanges(engineRows(), S.n, S.p, S.rule);
    return { stocks: S.s / 100, years: S.n, fee: S.f / 100, rate: S.r / 100, rule: S.rule, changes: CH };
  }
  function compute() {
    const p = params();
    R = E.simulateAll(D, p);
    // the heatmap grid does not depend on the rate; skip it when only rate, portfolio size
    // (without later changes) or the picked year changed
    const gk = [p.stocks, p.years, p.fee, p.rule, CH ? [S.p, CH.count, CH.inc, CH.spd, CH.lumpInc, CH.lumpSpd].map(a => typeof a === 'number' ? a : Array.prototype.join.call(a, ',')).join('|') : ''].join('/');
    if (!H || gk !== gridKey) { H = E.grid(D, p, RATES); gridKey = gk; }
    computeId++;
    if (S.y && !R.runs.some(r => r.year === S.y)) S.y = null;
    if (hover) {
      const run = R.runs.find(r => r.year === hover.run.year);
      hover = run && hover.m < run.len ? Object.assign({}, hover, { run }) : null;
    }
    if (heatHover && heatHover.col >= H.years.length) heatHover = null;
    if (heatCursor && heatCursor.col >= H.years.length) heatCursor = null;
    if (heatSticky && heatSticky.col >= H.years.length) heatSticky = null;
  }
  const selRun = () => (S.y && R ? R.runs.find(r => r.year === S.y) : null) || null;
  const storyFor = y => STORIES.find(s => s.year === y) || null;
  const calYear = (run, m) => run.year + Math.floor(m / 12);
  const monthIndex = ym => { const [y, m] = ym.split('-').map(Number); return (y - D.firstYear) * 12 + (m - 1); };

  function readColors() {
    const cs = getComputedStyle(root);
    const g = n => cs.getPropertyValue(n).trim();
    C = {
      out: g('--er-out'), low: g('--er-low'), up: g('--er-up'), open: g('--er-open'),
      gold: g('--er-gold'), ink: g('--ink'), muted: g('--er-tick'), surface: g('--bg'),
      grid: g('--er-grid'), axis: g('--er-axis'),
      heat: HEAT_BINS.map(b => g(b.v)),
      lensHeat: LENS_BINS.map(b => g(b.v)),
      g1: g('--er-g1'), g2: g('--er-g2'), g3: g('--er-g3'),
    };
    themeId++;
  }

  /* ── Render: text ───────────────────────────────────── */

  // how far a retiree's spending fell below its own first year (null if it never did)
  function dropFromFirst(run) {
    const first = run.spend[0];
    return first > 0 && run.minSpend < first - 1e-9 ? 1 - run.minSpend / first : null;
  }
  // Dividend shares are shown up to 200%; more reads "200%+". A year with no withdrawal
  // (income covers all spending) has no share at all (NaN): it is its own state.
  const COV_CAP = 2;
  const capCov = v => Math.min(v, COV_CAP);
  const capTxt = v => v >= COV_CAP ? pct(COV_CAP) + '+' : pct(v);
  const covTxt = capTxt;
  // Plain words for years with no withdrawal: a run, or the whole plan (R.lens)
  function noWdText(run) {
    if (run) {
      if (run.firstNoWd < 0) return '';
      return run.noWdAfter ? 'From year ' + (run.firstNoWd + 1) + ' the income covers all spending, so nothing is withdrawn.'
        : 'In ' + run.noWdYrs + ' of its years the income covered all spending, so nothing was withdrawn (first in year ' + (run.firstNoWd + 1) + ').';
    }
    const Z = R.lens;
    if (!Z.yearsNoWd) return '';
    if (Z.noWdFrom !== null) return 'From year ' + (Z.noWdFrom + 1) + ' the income covers all spending, so nothing is withdrawn.';
    return 'In ' + pct(Z.shareNoWd) + ' of retirement years the income covered all spending, so nothing was withdrawn.';
  }
  // with later changes, dividends cover what is taken from the portfolio, not all spending
  const wdWord = () => CH ? 'withdrawal from the portfolio' : 'spending';
  const changesNote = () => CH ? ' Includes your ' + CH.count + (CH.count === 1 ? ' later change.' : ' later changes.') +
    (R && R.lens.yearsNoWd ? ' ' + noWdText() : '') : '';

  function yearRanges(list) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      let j = i;
      while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
      out.push(j > i ? list[i] + '\u2060\u2013\u2060' + list[j] : String(list[i]));
      i = j;
    }
    return out;
  }
  function listText(items) {
    if (items.length <= 1) return items.join('');
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  function renderAnswer() {
    if (isLens()) return renderAnswerLens();
    const s = R.summary, P = S.p, L = S.n;
    const main = $('answer-main'), sub = $('answer-sub');
    const range = s.firstCounted + '\u2060\u2013\u2060' + s.lastCounted;
    main.textContent = '';
    const b = document.createElement('b');
    if (S.rule === 'percent') {
      main.append('No retirement ran out, because spending follows the portfolio.');
      const lean = s.leanest, drop = dropFromFirst(lean);
      sub.textContent = (drop === null ? 'Spending never fell below its first year.'
        : 'The cost is in the spending: for the ' + lean.year + ' retiree it fell to ' + usd(lean.minSpend * P) +
          ' a year, ' + pct(drop) + ' below its first year.') + changesNote();
      return;
    }
    if (s.failed === 0) {
      b.textContent = 'Every';
      main.append(b, ' retirement since ' + s.firstCounted + ' would have lasted ' + L + ' years.');
      const w = s.worst;
      let t = 'All ' + s.count + ' start years from ' + range + ' made it (later starts have not reached ' + L + ' years yet). The closest call started in ' + w.year + ' and ended with ' + usd(w.end * P) + '.';
      if (S.rule === 'guardrails') t += ' The leanest year (' + s.leanest.year + ' start) paid ' + usd(s.leanest.minSpend * P) + '.';
      sub.textContent = t + changesNote();
    } else {
      const share = (s.count - s.failed) / s.count;
      b.textContent = (share > 0.99 ? '99' : Math.round(share * 100)) + '%';
      main.append(b, ' of retirements since ' + s.firstCounted + ' would have lasted ' + L + ' years.');
      const failedYears = R.runs.filter(r => r.counted && r.outcome === 'out').map(r => r.year);
      const ranges = yearRanges(failedYears);
      let t = (s.count - s.failed) + ' of the ' + s.count + ' start years from ' + range + ' made it (later starts have not reached ' + L + ' years yet). ';
      t += ranges.length <= 3 ? 'The ' + s.failed + ' that ran out started in ' + listText(ranges) + '.'
        : s.failed + ' ran out; the ' + s.worst.year + ' retiree ran out soonest, after ' + yrs(s.worst.lasted) + '.';
      sub.textContent = t + changesNote();
    }
  }

  function renderKpis() {
    ['k-success', 'k-swr', 'k-worst', 'k-low', 'k-median', 'k-div'].forEach((id, i) => { $(id + '-label').textContent = KPI_LABELS[S.lens][i]; });
    $('lede').textContent = 'Each line is someone who retired in a different year from ' + D.firstYear + ' to ' + D.lastStartYear + ', with the same savings and the same plan. ' + (isLens()
      ? 'In the dividend lens, each line shows how much of that year\u2019s spending the stock dividends alone paid.'
      : 'Lines that ran out of money are red-orange; the key above the chart names each color. Change the plan to see how each one would have done.');
    $('paths-legend').hidden = isLens();
    $('lens-legend').hidden = !isLens();
    if (isLens()) return renderKpisLens();
    $('paths-title').textContent = 'Portfolio value after inflation';
    const s = R.summary, P = S.p, L = S.n;
    const set = (id, v, sub) => { $(id).textContent = v; $(id + '-sub').textContent = sub; };
    const share = s.failed === 0 ? 1 : Math.min(0.99, (s.count - s.failed) / s.count);
    set('k-success', Math.round(share * 100) + '%', (s.count - s.failed) + ' of ' + s.count + ' lasted ' + L + ' years' +
      (S.rule === 'percent' ? ' (this rule can\u2019t run out)' : ''));
    if (S.rule === 'constant') {
      set('k-swr', rateTxt(s.swr * 100), usd(s.swr * P) + ' a year, raised with inflation, lasted in every finished start year (' + s.firstCounted + '\u2013' + s.lastCounted + ')' +
        (CH ? ', with your later changes' : '') + '. ' + s.swrYear + ' set the limit.');
    } else {
      set('k-swr', '\u2013', 'This rule adjusts spending instead, so there is no fixed safe rate. Pick \u201csame real amount\u201d to see it.');
    }
    if (S.rule === 'constant') {
      const w = s.worst;
      set('k-worst', String(w.year), w.outcome === 'out' ? 'Ran out after ' + yrs(w.lasted) + '.' : 'Lowest ending balance: ' + usd(w.end * P) + '.');
    } else {
      const w = s.leanest, drop = dropFromFirst(w);
      set('k-worst', String(w.year), drop === null ? 'Lowest spending: ' + usd(w.minSpend * P) + ' a year; it never fell below its first year.'
        : 'Spending fell to ' + usd(w.minSpend * P) + ' in year ' + (w.minSpendYear + 1) + ', ' + pct(drop) + ' below its first year.');
    }
    if (s.failed > 0) {
      const ls = s.lowestSurvivor;
      $('k-low-label').textContent = 'Lowest balance among survivors';
      if (ls) set('k-low', usd(ls.min * P), s.failed + ' ran out, falling to $0. Closest survivor: ' + ls.year + ' start, in ' + calYear(ls, ls.minAt) + '.');
      else { $('k-low-label').textContent = 'Lowest balance'; set('k-low', '$0', 'Every finished start year ran out.'); }
    } else {
      const lo = s.lowest;
      set('k-low', usd(lo.min * P), lo.year + ' start, in ' + calYear(lo, lo.minAt) + ' (' + pct(1 - lo.min) + ' below the start).');
    }
    set('k-median', usd(s.medianEnd * P), 'The middle result of the ' + s.count + ' finished start years after ' + L + ' years, in today\u2019s dollars. You started with ' + usd(P) + '.');
    set('k-div', isFinite(s.divCoverMedian) ? capTxt(s.divCoverMedian) : '\u2013',
      isFinite(s.divCoverMedian) ? 'of a typical year\u2019s withdrawal from the portfolio, for the median start year' +
        (R.lens.yearsNoWd ? ', counting only years with a withdrawal. ' + noWdText() : '.')
        : 'No year needed a withdrawal: the income covers all spending.');
    const counts = { out: 0, low: 0, up: 0, open: 0 };
    R.runs.forEach(r => counts[r.outcome]++);
    $('lg-out').textContent = counts.out; $('lg-low').textContent = counts.low;
    $('lg-up').textContent = counts.up; $('lg-open').textContent = counts.open;
    $('paths-sub').textContent = 'One line per start year (' + D.firstYear + '\u2013' +
      R.runs[R.runs.length - 1].year + '), in today\u2019s dollars. Dashed line: your ' + usd(P) + ' start.';
  }

  function runSentence(run) {
    const P = S.p, L = S.n;
    const parts = [];
    if (run.outcome === 'open') {
      const m = run.len - 1;
      if (run.ranOut >= 0) parts.push('With this plan the money ran out in ' + calYear(run, run.ranOut) + ', ' + yrs(run.lasted) + ' in. (Not counted: the ' + L + '-year window has not ended.)');
      else parts.push('With this plan, ' + yrs(m) + ' in (as of ' + monthName(D.lastMonth % 12) + ' ' + (D.lastMonth === 12 ? D.lastYear + 1 : D.lastYear) + ') the portfolio stands at ' + usd(run.path[m] * P) + '.');
    } else if (run.outcome === 'out') {
      parts.push('With this plan the money ran out in ' + calYear(run, run.ranOut) + ', after ' + yrs(run.lasted) + '.');
    } else {
      const e = run.end;
      parts.push('With this plan it lasted all ' + L + ' years and ended at ' + usd(e * P) +
        (e >= 1 ? ' (' + trimZ(e.toFixed(1)) + '\u00d7 the start).' : ', ' + pct(1 - e) + ' below the start.'));
    }
    if (S.rule !== 'constant' || CH) {
      let lo = Infinity, hi = 0;
      for (let k = 0; k < run.years; k++) { lo = Math.min(lo, run.spend[k]); hi = Math.max(hi, run.spend[k]); }
      if (run.years > 0) parts.push('Spending ranged from ' + usd(lo * P) + ' to ' + usd(hi * P) + ' a year.');
    }
    if (run.counted) parts.push('The most it could have spent (same real amount' + (CH ? ', with your later changes' : '') + '): ' +
      rateTxt(run.maxRate * 100) + ', or ' + usd(run.maxRate * P) + ' a year.');
    if (isFinite(run.divMedian)) parts.push('Dividends paid ' + capTxt(run.divMedian) + ' of the withdrawal in a typical year' +
      (run.firstNoWd >= 0 ? ' that had one.' : '.'));
    const nw = noWdText(run);
    if (nw) parts.push(nw);
    return parts.join(' ');
  }

  function genericBody(run) {
    const s0 = run.start, n = Math.min(120, D.n - s0);
    if (n < 12) return 'Retired in January ' + run.year + '.';
    let gs = 1, gb = 1, gi = 1;
    for (let i = s0; i < s0 + n; i++) { gs *= D.rs[i]; gb *= D.rb[i]; gi *= 1 + infl[i]; }
    const a = g => pct(Math.pow(g, 12 / n) - 1, 1);
    const span = n >= 120 ? 'In the first ten years' : 'In the first ' + yrs(n);
    return span + ', stocks returned ' + a(gs) + ' a year after inflation, bonds ' + a(gb) + ', and prices rose ' + a(gi) + ' a year.';
  }

  function renderStory() {
    const run = selRun();
    const box = $('story');
    document.querySelectorAll('#story-chips .chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.year === S.y)));
    $('year-select').value = S.y ? String(S.y) : '';
    if (!run) { box.hidden = true; return; }
    const st = storyFor(run.year);
    box.hidden = false;
    $('story-kicker').textContent = 'Retired in ' + run.year + ' \u00b7 ' + OUTCOME_LABEL[run.outcome];
    $('story-title').textContent = st ? st.title : 'Retired in January ' + run.year;
    $('story-body').textContent = st ? st.body : genericBody(run);
    $('story-result').textContent = isLens() ? runSentenceLens(run) : runSentence(run);
  }

  /* ── Paths chart ────────────────────────────────────── */

  const pathsCanvas = $('paths-canvas'), pathsSvg = $('paths-svg'), pathsBox = $('paths-chart');

  function sizeCanvas(cv, w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  let pathPeaks = [];
  function pathsYMax() {
    pathPeaks = R.runs.map(r => { let m = 0; for (let i = 0; i < r.len; i++) if (r.path[i] > m) m = r.path[i]; return m; });
    const maxes = pathPeaks.slice().sort((a, b) => a - b);
    const q = maxes[Math.floor(0.95 * (maxes.length - 1))] * 1.04;
    const steps = [1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200];
    return steps.find(s => s >= q) || q;
  }

  function pathsGeom() {
    const w = pathsBox.clientWidth, h = pathsBox.clientHeight;
    const narrow = w < 520;
    const m = { l: narrow ? 48 : 58, r: narrow ? 12 : 22, t: 14, b: 44 };
    const iw = Math.max(10, w - m.l - m.r), ih = Math.max(10, h - m.t - m.b);
    const L = S.n, ymax = pathsYMax();
    return {
      w, h, m, iw, ih, L, ymax, narrow,
      x: months => m.l + months / (L * 12) * iw,
      y: v => m.t + ih - Math.min(v, ymax * 1.03) / ymax * ih,
    };
  }

  function drawPathsCanvas(G) {
    const key = [computeId, themeId, S.y, G.w, G.h, G.ymax, S.p, dragging ? 'c' : 'f'].join('|');
    if (key === canvasKey) return;
    canvasKey = key;
    const ctx = sizeCanvas(pathsCanvas, G.w, G.h);
    ctx.clearRect(0, 0, G.w, G.h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(G.m.l - 1, G.m.t - 4, G.iw + 3, G.ih + 6);
    ctx.clip();
    const dim = !!selRun();
    const step = dragging ? 4 : G.iw / (G.L * 12) < 0.6 ? 2 : 1;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const k of ['open', 'low', 'up', 'out']) {
      ctx.strokeStyle = C[k];
      const a = k === 'out' ? 0.95 : k === 'open' ? 0.6 : 0.5;
      ctx.globalAlpha = dim ? a * 0.38 : a;
      ctx.lineWidth = k === 'out' ? 1.5 : 1.1;
      ctx.beginPath();
      for (const r of R.runs) {
        if (r.outcome !== k) continue;
        const p = r.path, n = r.len;
        ctx.moveTo(G.x(0), G.y(p[0]));
        for (let i = step; i < n - 1; i += step) ctx.lineTo(G.x(i), G.y(p[i]));
        ctx.lineTo(G.x(n - 1), G.y(p[n - 1]));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function pathD(G, run) {
    let d = '';
    const n = run.len;
    for (let i = 0; i < n; i++) d += (i ? 'L' : 'M') + G.x(i).toFixed(1) + ' ' + G.y(run.path[i]).toFixed(1);
    return d;
  }

  function drawPathsAxes(G, g) {
    const P = S.p;
    const step = niceStep(G.ymax * P, G.narrow ? 4 : 5);
    for (let v = 0; v <= G.ymax * P + 1e-6; v += step) {
      const yy = G.y(v / P);
      el('line', { x1: G.m.l, x2: G.m.l + G.iw, y1: yy, y2: yy, stroke: v === 0 ? C.axis : C.grid, 'stroke-width': 1, 'shape-rendering': 'crispEdges' }, g);
      svgText(g, G.m.l - 8, yy + 4, v === 0 ? '$0' : usd(v), { 'text-anchor': 'end' });
    }
    const xs = G.L <= 20 ? 5 : (G.narrow && G.L > 30 ? 10 : 5);
    for (let t = 0; t <= G.L; t += xs) {
      const xx = G.x(t * 12);
      el('line', { x1: xx, x2: xx, y1: G.m.t + G.ih, y2: G.m.t + G.ih + 4, stroke: C.axis, 'shape-rendering': 'crispEdges' }, g);
      svgText(g, xx, G.m.t + G.ih + 17, String(t), { 'text-anchor': 'middle' });
    }
    svgText(g, G.m.l, G.h - 4, 'Years since retiring \u2192', { class: 't-label' });
    // reference line: the starting balance
    const y1 = G.y(1);
    el('line', { x1: G.m.l, x2: G.m.l + G.iw, y1, y2: y1, stroke: C.muted, 'stroke-width': 1.5, 'stroke-dasharray': '6 4', opacity: 0.9 }, g);
    svgText(g, G.m.l + G.iw, y1 - 6, 'Start ' + usd(P), { 'text-anchor': 'end', class: 't-label halo' });
  }

  function drawRun(G, g, run, opts) {
    const d = pathD(G, run);
    el('path', { d, fill: 'none', stroke: C.surface, 'stroke-width': opts.w + 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: 0.9 }, g);
    el('path', { d, fill: 'none', stroke: opts.color || C.ink, 'stroke-width': opts.w, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
  }

  function dot(g, x, y, fill, r) {
    el('circle', { cx: x, cy: y, r: (r || 4) + 2, fill: C.surface }, g);
    el('circle', { cx: x, cy: y, r: r || 4, fill }, g);
  }

  function renderPaths() {
    if (!R) return;
    if (isLens()) return renderPathsLens();
    const G = pathsGeom();
    drawPathsCanvas(G);
    pathsSvg.setAttribute('width', G.w); pathsSvg.setAttribute('height', G.h);
    pathsSvg.setAttribute('viewBox', '0 0 ' + G.w + ' ' + G.h);
    pathsSvg.textContent = '';
    const g = el('g', {}, pathsSvg);
    drawPathsAxes(G, g);
    const cut = pathPeaks.filter(v => v > G.ymax).length, cap = $('paths-cap');
    cap.hidden = !cut;
    if (cut) cap.textContent = cut + (cut === 1 ? ' line goes' : ' lines go') + ' above ' + usd(G.ymax * S.p) + ' and ' + (cut === 1 ? 'is' : 'are') + ' cut off.';

    const clipId = 'er-clip-paths';
    const defs = el('defs', {}, pathsSvg);
    const cp = el('clipPath', { id: clipId }, defs);
    el('rect', { x: G.m.l - 6, y: G.m.t - 8, width: G.iw + 12, height: G.ih + 12 }, cp);
    const lines = el('g', { 'clip-path': 'url(#' + clipId + ')' }, pathsSvg);
    const marks = el('g', {}, pathsSvg);

    const run = selRun();
    if (run) {
      drawRun(G, lines, run, { w: 2.25 });
      const n = run.len - 1;
      const ex = G.x(n), ey = G.y(run.path[n]);
      dot(marks, ex, ey, C.ink, 4);
      const st = storyFor(run.year);
      // label boxes already used; the end label has priority, so an event label that would sit on one is dropped
      const endLabel = run.year + (run.outcome === 'out' ? ' \u00b7 ran out ' + calYear(run, run.ranOut) : '');
      const endRight = ex < G.m.l + G.iw - 90;
      const boxOf = (x, y, text, right) => { const w = text.length * 7.4; return { x0: right ? x : x - w, x1: right ? x + w : x, y0: y - 14, y1: y + 4 }; };
      const taken = [boxOf(ex + (endRight ? 9 : -9), ey - 9, endLabel, endRight)];
      const hit = b => taken.some(t => b.x0 < t.x1 + 6 && b.x1 > t.x0 - 6 && b.y0 < t.y1 + 4 && b.y1 > t.y0 - 4);
      if (st) {
        for (const [ym, label] of st.events) {
          const m = monthIndex(ym) - run.start;
          if (m <= 0 || m >= run.len) continue;
          const px = G.x(m), py = G.y(run.path[m]);
          dot(marks, px, py, C.ink, 3);
          const right = px < G.m.l + G.iw * 0.75;
          const bx = boxOf(px + (right ? 8 : -8), py - 8, label, right);
          if (hit(bx)) continue;
          taken.push(bx);
          svgText(marks, px + (right ? 8 : -8), py - 8, label, { 'text-anchor': right ? 'start' : 'end', class: 't-label halo' });
        }
      }
      let peak = 0, peakAt = 0;
      for (let i = 0; i < run.len; i++) if (run.path[i] > peak) { peak = run.path[i]; peakAt = i; }
      if (peak > G.ymax * 1.03) {
        svgText(marks, G.x(peakAt), G.m.t + 10, '\u2191 peaks at ' + usd(peak * S.p), { 'text-anchor': G.x(peakAt) > G.m.l + G.iw * 0.7 ? 'end' : 'middle', class: 't-ink halo' });
      }
      svgText(marks, ex + (endRight ? 9 : -9), ey - 9, endLabel, { 'text-anchor': endRight ? 'start' : 'end', class: 't-ink halo' });
    }

    const tip = $('paths-tip');
    if (hover && hover.run) {
      const hr = hover.run, m = hover.m;
      const xx = G.x(m), yy = G.y(hr.path[m]);
      el('line', { x1: xx, x2: xx, y1: G.m.t, y2: G.m.t + G.ih, stroke: C.axis, 'stroke-width': 1, 'shape-rendering': 'crispEdges' }, g);
      if (hr !== run) drawRun(G, lines, hr, { w: 2, color: C[hr.outcome] });
      dot(marks, xx, yy, C[hr.outcome], 4);
      const alive = R.runs.filter(r => r.counted).map(r => r.path[m]);
      const med = E.median(alive);
      tip.textContent = '';
      const head = document.createElement('div'); head.className = 'tt-head';
      head.textContent = hr.year + ' start \u00b7 year ' + trimZ((m / 12).toFixed(1)) + ' (' + calYear(hr, m) + ')';
      const row1 = document.createElement('div'); row1.className = 'tt-row';
      const k1 = document.createElement('span'); k1.className = 'key key-line'; k1.style.setProperty('--k', C[hr.outcome]);
      const v1 = document.createElement('span'); v1.className = 'tt-val'; v1.textContent = usd(hr.path[m] * S.p);
      row1.append(k1, v1);
      const row2 = document.createElement('div'); row2.className = 'tt-row';
      const k2 = document.createElement('span'); k2.className = 'key key-line'; k2.style.setProperty('--k', C.muted);
      const v2 = document.createElement('span'); v2.textContent = 'Median of the ' + alive.length + ' finished start years: ' + usd(med * S.p);
      row2.append(k2, v2);
      const note = document.createElement('div'); note.className = 'tt-note';
      note.textContent = hr.outcome === 'out' ? 'Ran out in ' + calYear(hr, hr.ranOut) + ' (after ' + yrs(hr.lasted) + ')'
        : hr.outcome === 'open' ? 'Still going, not counted'
        : OUTCOME_LABEL[hr.outcome] + ': ' + usd(hr.end * S.p) + ' after ' + S.n + ' years';
      tip.append(head, row1, row2, note);
      placeTip(tip, pathsBox, xx, yy);
    } else {
      tip.hidden = true;
    }
  }

  function placeTip(tip, box, x, y) {
    tip.hidden = false;
    const sl = box.scrollLeft || 0, bw = box.clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = x + 14;
    if (left + tw > sl + bw) left = x - 14 - tw;
    left = clamp(left, sl, sl + Math.max(0, bw - tw));
    let top = y - th - 12;
    if (top < 0) top = y + 14;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }

  function nearestRun(G, px, py) {
    const m = clamp(Math.round((px - G.m.l) / G.iw * G.L * 12), 0, G.L * 12);
    let best = null, bd = Infinity;
    for (const r of R.runs) {
      if (r.len - 1 < m) continue;
      const d = Math.abs(G.y(r.path[m]) - py);
      if (d < bd) { bd = d; best = r; }
    }
    return best ? { run: best, m } : null;
  }

  function localPoint(e, box) {
    const b = box.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }

  function bindPaths() {
    pathsBox.addEventListener('pointermove', e => {
      if (!R) return;
      const [x, y] = localPoint(e, pathsBox);
      const G = isLens() ? lensGeom() : pathsGeom();
      if (x < G.m.l - 4 || x > G.m.l + G.iw + 4 || y < G.m.t - 8 || y > G.m.t + G.ih + 8) {
        if (hover) { hover = null; schedule('paths'); }
        return;
      }
      hover = isLens() ? nearestLens(G, x, y) : nearestRun(G, x, y);
      schedule('paths');
    });
    pathsBox.addEventListener('pointerleave', () => { hover = null; schedule('paths'); });
    pathsBox.addEventListener('click', e => {
      if (!R) return;
      const [x, y] = localPoint(e, pathsBox);
      const G = isLens() ? lensGeom() : pathsGeom();
      if (x < G.m.l - 4 || x > G.m.l + G.iw + 4) return;
      const h = isLens() ? nearestLens(G, x, y) : nearestRun(G, x, y);
      if (!h) return;
      selectYear(S.y === h.run.year ? null : h.run.year);
    });
    pathsBox.addEventListener('keydown', e => {
      if (!R) return;
      const years = R.runs.map(r => r.year);
      let i = S.y ? years.indexOf(S.y) : -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') i = i < 0 ? 0 : Math.min(years.length - 1, i + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') i = i < 0 ? years.length - 1 : Math.max(0, i - 1);
      else if (e.key === 'Home') i = 0;
      else if (e.key === 'End') i = years.length - 1;
      else if (e.key === 'Escape') { selectYear(null); return; }
      else return;
      e.preventDefault();
      selectYear(years[i]);
    });
  }

  function selectYear(y) {
    S.y = y;
    hashArmed = true;
    writeHash();
    schedule();
    const run = selRun();
    $('announce').textContent = run ? 'Retired in ' + run.year + '. ' + (isLens() ? runSentenceLens(run) : runSentence(run)) : 'No year selected.';
  }

  /* ── Dividend lens ──────────────────────────────────── */

  const LENS_LABEL = { g3: 'Dividends paid it all in most years', g2: 'Dividends paid it all in \u2153\u2013\u2154 of years', g1: 'Dividends paid it all in under \u2153 of years', open: 'Still going' };
  // share of the years that needed a withdrawal in which dividends paid all of it
  const lensShare = r => { const need = S.n - r.noWdYrs; return need > 0 ? r.covered / need : 1; };
  const lensClass = r => !r.counted ? 'open' : lensShare(r) > 2 / 3 ? 'g3' : lensShare(r) >= 1 / 3 ? 'g2' : 'g1';
  const lensBin = c => c !== c ? 6 : c <= 0 ? 0 : c < 0.25 ? 1 : c < 0.5 ? 2 : c < 0.75 ? 3 : c < 1 ? 4 : 5;

  function yearlyYields() {
    const out = [];
    for (let i = 0; i < D.n; i += 12) {
      let sum = 0, k = 0;
      for (let j = i; j < Math.min(i + 12, D.n); j++) { sum += D.dy[j]; k++; }
      out.push({ year: D.firstYear + i / 12, v: sum / k, months: k });
    }
    return out;
  }
  function yieldStats(need) {
    let before = 0, nb = 0, after = 0, na = 0, sb = 0, sa = 0;
    const cut = (1990 - D.firstYear) * 12;
    for (let i = 0; i < D.n; i++) {
      const v = D.dy[i];
      if (i < cut) { nb++; sb += v; if (v >= need) before++; } else { na++; sa += v; if (v >= need) after++; }
    }
    return { before: before / nb, after: after / na, avgBefore: sb / nb, avgAfter: sa / na, latest: D.dy[D.n - 1] };
  }
  const neededYield = () => S.s > 0 ? (S.r / 100) / (S.s / 100) : Infinity;

  function renderAnswerLens() {
    const Z = R.lens, s = R.summary, main = $('answer-main'), sub = $('answer-sub');
    main.textContent = '';
    if (S.s === 0) {
      main.append('With no stocks, there are no dividends to spend.');
      sub.textContent = 'Move the stock/bond slider to see how far dividends would have gone.';
      return;
    }
    const needOnly = Z.yearsNoWd > 0;
    if (Z.yearsNeeding === 0) {
      main.append('No withdrawal was ever needed: the income covers all spending.');
    } else if (Z.yearsCovered === 0) {
      main.append('Dividends alone never paid a full year of this plan\u2019s ' + wdWord() + '.');
    } else {
      const b = document.createElement('b');
      b.textContent = Z.shareCovered > 0.995 && Z.shareCovered < 1 ? '99%' : pct(Z.shareCovered);
      main.append('Dividends alone covered all of the ' + wdWord() + ' in ', b, needOnly ? ' of the years that needed one.' : ' of retirement years.');
    }
    const need = neededYield(), ys = yieldStats(need);
    sub.textContent = (needOnly ? noWdText() + ' ' : '') +
      (isFinite(Z.typical) ? 'In a typical year' + (needOnly ? ' that needed a withdrawal' : '') + ', dividends paid ' + covTxt(Z.typical) + ' of the ' + wdWord() + '. ' : '') +
      'Year one needs a ' + rateTxt(need * 100) +
      ' dividend yield on the stock part (' + rateTxt(S.r) + ' \u00f7 ' + S.s + '% stocks' + (CH ? ', before later changes' : '') +
      '). The S&P Composite paid that much in ' + pct(ys.before) + ' of months before 1990 and ' + pct(ys.after) + ' since. (' +
      s.count + ' complete start years.)' + changesNote();
  }

  function renderKpisLens() {
    const Z = R.lens, s = R.summary, P = S.p, L = S.n;
    const set = (id, v, sub) => { $(id).textContent = v; $(id + '-sub').textContent = sub; };
    $('paths-title').textContent = 'Share of each year\u2019s spending paid by dividends';
    if (Z.yearsNoWd) {
      set('k-success', isFinite(Z.shareCovered) ? pct(Z.shareCovered) : '\u2013', Z.yearsCovered.toLocaleString('en-US') + ' of the ' +
        Z.yearsNeeding.toLocaleString('en-US') + ' years that needed a withdrawal. ' + Z.yearsNoWd.toLocaleString('en-US') +
        ' more years needed none. ' + noWdText());
    } else {
      set('k-success', pct(Z.shareCovered), Z.yearsCovered.toLocaleString('en-US') + ' of ' + Z.yearsTotal.toLocaleString('en-US') +
        ' retirement years (' + s.count + ' start years \u00d7 ' + L + ').');
    }
    set('k-swr', isFinite(Z.typical) ? capTxt(Z.typical) : '\u2013', isFinite(Z.typical)
      ? 'of the ' + wdWord() + ' in a typical year' + (Z.yearsNoWd ? ' with a withdrawal' : '') + ', for the median start year.'
      : 'No year needed a withdrawal.');
    const w = Z.worstStretch;
    set('k-worst', w ? w.sellRun + (w.sellRun === 1 ? ' year' : ' years') : '\u2013',
      Z.sellEveryYear > 0 ? 'in a row with a sale. ' + Z.sellEveryYear + ' of ' + s.count + ' start years had to sell something in every year.'
        : w ? 'in a row with a sale, for the ' + w.year + ' start (years ' + (w.sellRunAt + 1) + '\u2013' + (w.sellRunAt + w.sellRun) + ').' : '');
    set('k-low', usd(Z.medianSold * P), pct(Z.medianSold) + ' of the starting portfolio, sold over ' + L + ' years by the median start year (after inflation).');
    const need = neededYield(), ys = yieldStats(need);
    set('k-median', isFinite(need) ? rateTxt(need * 100) : '\u2013', 'dividend yield on the stock part for dividends to pay year one' + (CH ? ' (before later changes)' : '') + '. The S&P yield is ' +
      rateTxt(ys.latest * 100) + ' now.');
    const b = Z.best;
    set('k-div', b && Z.needOf(b) ? String(b.year) : '\u2013', b && Z.needOf(b) ? 'Dividends paid all of the ' + wdWord() + ' in ' + b.covered +
      ' of the ' + Z.needOf(b) + ' years that needed one.' : 'No year needed a withdrawal.');
    const counts = { g1: 0, g2: 0, g3: 0, open: 0 };
    R.runs.forEach(r => counts[lensClass(r)]++);
    $('lg-g1').textContent = counts.g1; $('lg-g2').textContent = counts.g2;
    $('lg-g3').textContent = counts.g3; $('lg-gopen').textContent = counts.open;
    $('paths-sub').textContent = 'Stock dividends as a share of each year\u2019s spending, one line per start year (' + D.firstYear + '\u2013' +
      R.runs[R.runs.length - 1].year + '). Above the dashed line, dividends paid it all.';
  }

  function runSentenceLens(run) {
    const P = S.p, L = S.n, parts = [];
    if (S.s === 0) return 'With no stocks there are no dividends.';
    const needYrs = (run.counted ? L : run.years) - run.noWdYrs;
    if (needYrs > 0) parts.push('Dividends paid all of the ' + wdWord() + ' in ' + run.covered + ' of the ' + needYrs + ' years' +
      (run.noWdYrs ? ' that needed one' : '') + (run.counted ? '' : ' so far') +
      (isFinite(run.divMedian) ? '; in a typical year, ' + covTxt(run.divMedian) + '.' : '.'));
    const nw = noWdText(run);
    if (nw) parts.push(nw);
    parts.push('Sales filled the rest: ' + usd(run.sold * P) + ' in all, ' + pct(run.sold) + ' of the starting portfolio.');
    if (run.ranOut >= 0) parts.push('The money ran out in ' + calYear(run, run.ranOut) + '.');
    parts.push('The S&P dividend yield was ' + rateTxt(D.dy[run.start] * 100) + ' when this retirement started.');
    return parts.join(' ');
  }

  function lensGeom() {
    const w = pathsBox.clientWidth, h = pathsBox.clientHeight;
    const narrow = w < 520;
    const m = { l: narrow ? 48 : 58, r: narrow ? 12 : 22, t: 14, b: 44 };
    const iw = Math.max(10, w - m.l - m.r), ih = Math.max(10, h - m.t - m.b);
    const L = S.n;
    const maxes = R.runs.map(r => { let mx = 0; for (let k = 0; k < r.years; k++) if (!r.noWd[k] && capCov(r.div[k]) > mx) mx = capCov(r.div[k]); return mx; }).sort((a, b) => a - b);
    const q = (maxes[Math.floor(0.95 * (maxes.length - 1))] || 1) * 1.02;
    const ymax = [1.25, 1.5, 2].find(v => v >= q) || 2;
    return {
      w, h, m, iw, ih, L, ymax, narrow,
      xy: yrs => m.l + yrs / L * iw,
      y: v => m.t + ih - Math.min(v, ymax * 1.03) / ymax * ih,
    };
  }
  // segments of one coverage path (mid-year x). Years with no withdrawal break the line;
  // a drop to 0 marks where the money ran out.
  function lensSegments(run) {
    const segs = [];
    let cur = null;
    for (let k = 0; k < run.years; k++) {
      if (run.noWd[k]) { cur = null; continue; }
      if (!cur) { cur = []; segs.push(cur); }
      cur.push([k + 0.5, capCov(run.div[k])]);
    }
    if (run.ranOut >= 0 && cur) cur.push([run.lasted / 12, 0]);
    return segs;
  }
  const segD = (G, segs) => segs.map(seg => seg.map(([x, v], i) => (i ? 'L' : 'M') + G.xy(x).toFixed(1) + ' ' + G.y(v).toFixed(1)).join('')).join('');

  // a muted marker and label where withdrawals stop for the whole plan
  function drawNoWdMark(g, xAt, top, bottom, label, right) {
    el('line', { x1: xAt, x2: xAt, y1: top, y2: bottom, stroke: C.muted, 'stroke-width': 1, 'stroke-dasharray': '2 3' }, g);
    svgText(g, xAt + (right ? 6 : -6), top + 12, label, { 'text-anchor': right ? 'start' : 'end', class: 't-label halo' });
  }

  function renderPathsLens() {
    const G = lensGeom();
    const key = ['lens', computeId, themeId, S.y, G.w, G.h, G.ymax].join('|');
    if (key !== canvasKey) {
      canvasKey = key;
      const ctx = sizeCanvas(pathsCanvas, G.w, G.h);
      ctx.clearRect(0, 0, G.w, G.h);
      ctx.save();
      ctx.beginPath(); ctx.rect(G.m.l - 1, G.m.t - 4, G.iw + 3, G.ih + 6); ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const dim = !!selRun();
      for (const k of ['open', 'g1', 'g2', 'g3']) {
        ctx.strokeStyle = C[k];
        const a = k === 'open' ? 0.55 : 0.6;
        ctx.globalAlpha = dim ? a * 0.38 : a;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (const r of R.runs) {
          if (lensClass(r) !== k) continue;
          for (const seg of lensSegments(r)) seg.forEach(([x, v], i) => i ? ctx.lineTo(G.xy(x), G.y(v)) : ctx.moveTo(G.xy(x), G.y(v)));
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    pathsSvg.setAttribute('width', G.w); pathsSvg.setAttribute('height', G.h);
    pathsSvg.setAttribute('viewBox', '0 0 ' + G.w + ' ' + G.h);
    pathsSvg.textContent = '';
    const g = el('g', {}, pathsSvg);
    const step = niceStep(G.ymax, G.narrow ? 4 : 5);
    for (let v = 0; v <= G.ymax + 1e-9; v += step) {
      el('line', { x1: G.m.l, x2: G.m.l + G.iw, y1: G.y(v), y2: G.y(v), stroke: v === 0 ? C.axis : C.grid, 'shape-rendering': 'crispEdges' }, g);
      svgText(g, G.m.l - 8, G.y(v) + 4, pct(v), { 'text-anchor': 'end' });
    }
    const xs = G.L <= 20 ? 5 : (G.narrow && G.L > 30 ? 10 : 5);
    for (let t = 0; t <= G.L; t += xs) {
      const xx = G.xy(t);
      el('line', { x1: xx, x2: xx, y1: G.m.t + G.ih, y2: G.m.t + G.ih + 4, stroke: C.axis, 'shape-rendering': 'crispEdges' }, g);
      svgText(g, xx, G.m.t + G.ih + 17, String(t), { 'text-anchor': 'middle' });
    }
    svgText(g, G.m.l, G.h - 4, 'Years since retiring \u2192', { class: 't-label' });
    el('line', { x1: G.m.l, x2: G.m.l + G.iw, y1: G.y(1), y2: G.y(1), stroke: C.muted, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, g);
    svgText(g, G.m.l + G.iw, G.y(1) - 6, 'Dividends paid it all', { 'text-anchor': 'end', class: 't-label halo' });

    const marks = el('g', {}, pathsSvg);
    const Z = R.lens;
    if (Z.noWdFrom !== null) {
      const xAt = G.xy(Z.noWdFrom);
      drawNoWdMark(g, xAt, G.m.t, G.m.t + G.ih, 'No withdrawal needed from year ' + (Z.noWdFrom + 1), xAt < G.m.l + G.iw * 0.6);
    }
    const line = (run, color, w) => {
      const dd = segD(G, lensSegments(run)); if (!dd) return;
      el('path', { d: dd, fill: 'none', stroke: C.surface, 'stroke-width': w + 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: 0.9 }, marks);
      el('path', { d: dd, fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, marks);
    };
    const run = selRun();
    const segsSel = run ? lensSegments(run) : [];
    if (run && segsSel.length) {
      line(run, C.ink, 2.25);
      const last = segsSel[segsSel.length - 1], [lx, lv] = last[last.length - 1];
      const ex = G.xy(lx), ey = G.y(lv);
      const right = ex < G.m.l + G.iw - 60;
      if (run.firstNoWd >= 0 && run.noWdAfter) {
        // the line ends where withdrawals stop: a hollow marker, not a data point
        el('circle', { cx: ex, cy: ey, r: 5, fill: C.surface, stroke: C.ink, 'stroke-width': 1.5 }, marks);
        if (Z.noWdFrom === null) svgText(marks, ex + (right ? 9 : -9), ey - 9, run.year + ': no withdrawal needed from year ' + (run.firstNoWd + 1), { 'text-anchor': right ? 'start' : 'end', class: 't-ink halo' });
        else svgText(marks, ex + (right ? 9 : -9), ey - 9, String(run.year), { 'text-anchor': right ? 'start' : 'end', class: 't-ink halo' });
      } else {
        dot(marks, ex, ey, C.ink, 4);
        svgText(marks, ex + (right ? 9 : -9), ey - 9, String(run.year), { 'text-anchor': right ? 'start' : 'end', class: 't-ink halo' });
      }
    }
    const tip = $('paths-tip');
    if (hover && hover.none) {
      const k = hover.k, xx = G.xy(k + 0.5);
      el('line', { x1: xx, x2: xx, y1: G.m.t, y2: G.m.t + G.ih, stroke: C.axis, 'shape-rendering': 'crispEdges' }, g);
      const alive = R.runs.filter(r => r.years > k), none = alive.filter(r => r.noWd[k]).length;
      tip.textContent = '';
      const head = document.createElement('div'); head.className = 'tt-head'; head.textContent = 'Year ' + (k + 1) + ' of retirement';
      const r1 = document.createElement('div'); r1.className = 'tt-val'; r1.textContent = 'No withdrawal needed';
      const r2 = document.createElement('div'); r2.className = 'tt-note';
      r2.textContent = 'The income covers all spending in ' + none + ' of ' + alive.length + ' start years, so nothing is withdrawn.';
      tip.append(head, r1, r2);
      placeTip(tip, pathsBox, xx, G.m.t + G.ih / 2);
    } else if (hover && hover.run && hover.k !== undefined && hover.k < hover.run.years && !hover.run.noWd[hover.k]) {
      const hr = hover.run, k = hover.k, xx = G.xy(k + 0.5), yy = G.y(capCov(hr.div[k]));
      el('line', { x1: xx, x2: xx, y1: G.m.t, y2: G.m.t + G.ih, stroke: C.axis, 'shape-rendering': 'crispEdges' }, g);
      if (hr !== run) line(hr, C[lensClass(hr)], 2);
      dot(marks, xx, yy, C[lensClass(hr)], 4);
      const alive = R.runs.filter(r => r.counted && r.years > k && !r.noWd[k]).map(r => r.div[k]);
      const net = hr.net[k] * S.p, divs = hr.divAmt[k] * S.p;
      tip.textContent = '';
      const head = document.createElement('div'); head.className = 'tt-head';
      head.textContent = hr.year + ' start \u00b7 year ' + (k + 1) + ' (' + (hr.year + k) + ')';
      const r1 = document.createElement('div'); r1.className = 'tt-row';
      const k1 = document.createElement('span'); k1.className = 'key key-line'; k1.style.setProperty('--k', C[lensClass(hr)]);
      const v1 = document.createElement('span'); v1.className = 'tt-val'; v1.textContent = capTxt(hr.div[k]);
      const l1 = document.createElement('span'); l1.textContent = 'paid by dividends';
      r1.append(k1, v1, l1);
      const r2 = document.createElement('div'); r2.className = 'tt-note';
      r2.textContent = divs >= net ? 'Dividends ' + usd(divs) + ' vs a withdrawal of ' + usd(net) + ': nothing sold'
        : 'Dividends ' + usd(divs) + ' of a ' + usd(net) + ' withdrawal; sold ' + usd(net - divs);
      const r3 = document.createElement('div'); r3.className = 'tt-row';
      const k3 = document.createElement('span'); k3.className = 'key key-line'; k3.style.setProperty('--k', C.muted);
      const v3 = document.createElement('span'); v3.textContent = 'Median of the ' + alive.length + ' finished start years: ' + capTxt(E.median(alive));
      r3.append(k3, v3);
      tip.append(head, r1, r2, r3);
      placeTip(tip, pathsBox, xx, yy);
    } else tip.hidden = true;
  }

  function nearestLens(G, px, py) {   // years with no withdrawal answer with { none: true }
    const k = clamp(Math.floor((px - G.m.l) / G.iw * G.L), 0, G.L - 1);
    let best = null, bd = Infinity, none = 0;
    for (const r of R.runs) {
      if (r.years <= k) continue;
      if (r.noWd[k]) { none++; continue; }
      const d = Math.abs(G.y(capCov(r.div[k])) - py);
      if (d < bd) { bd = d; best = r; }
    }
    if (!best && none) return { none: true, k, m: k * 12 };
    return best ? { run: best, k, m: k * 12 } : null;
  }

  function renderYield() {
    const w = divBox.clientWidth, h = divBox.clientHeight;
    const narrow = pathsBox.clientWidth < 520;
    const m = { l: narrow ? 48 : 58, r: narrow ? 12 : 22, t: 12, b: 22 };
    const iw = w - m.l - m.r, ih = h - m.t - m.b;
    const need = neededYield(), ys = yieldStats(need);
    let top = 0; for (const p of yields) top = Math.max(top, p.v);
    const ymax = Math.ceil(Math.max(top, isFinite(need) && need < 0.2 ? need : 0) * 100 / 2) * 2 / 100 + 1e-9;
    const y0 = yields[0].year, y1 = yields[yields.length - 1].year;
    const x = yr => m.l + (yr - y0) / (y1 - y0) * iw;
    const y = v => m.t + ih - Math.min(v, ymax) / ymax * ih;
    divSvg.setAttribute('width', w); divSvg.setAttribute('height', h);
    divSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    divSvg.setAttribute('aria-label', 'S&P Composite dividend yield by year, ' + y0 + ' to ' + y1);
    divSvg.textContent = '';
    const title = el('title', {}, divSvg);
    title.textContent = 'S&P Composite dividend yield. Average ' + pct(ys.avgBefore, 1) + ' before 1990, ' + pct(ys.avgAfter, 1) + ' since.';
    const g = el('g', {}, divSvg);
    const run = selRun();
    $('yield-legend-sel').hidden = !run;
    if (run) {
      const a = run.year, b = Math.min(y1 + 1, run.year + S.n);
      el('rect', { x: x(a), y: m.t, width: Math.max(2, x(b) - x(a)), height: ih, fill: C.grid, opacity: 0.9 }, g);
      $('yield-legend-year').textContent = run.year + '\u2013' + (b - 1) + ' retirement';
    }
    const step = ymax > 0.1 ? 0.04 : 0.02;
    for (let v = 0; v <= ymax; v += step) {
      el('line', { x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v), stroke: v === 0 ? C.axis : C.grid, 'shape-rendering': 'crispEdges' }, g);
      svgText(g, m.l - 8, y(v) + 4, pct(v), { 'text-anchor': 'end' });
    }
    const every = narrow ? 50 : 25;
    for (let yr = Math.ceil(y0 / every) * every; yr <= y1; yr += every) svgText(g, x(yr), h - 6, String(yr), { 'text-anchor': 'middle' });
    let dd = '';
    yields.forEach((p, i) => { dd += (i ? 'L' : 'M') + x(p.year).toFixed(1) + ' ' + y(p.v).toFixed(1); });
    el('path', { d: dd, fill: 'none', stroke: C.gold, 'stroke-width': 2, 'stroke-linejoin': 'round' }, g);
    if (isFinite(need)) {
      if (need <= ymax) {
        el('line', { x1: m.l, x2: m.l + iw, y1: y(need), y2: y(need), stroke: C.muted, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, g);
        svgText(g, m.l + iw, y(need) - 5, 'Your plan needs ' + rateTxt(need * 100), { 'text-anchor': 'end', class: 't-label halo' });
      } else {
        svgText(g, m.l + iw, m.t + 10, '\u2191 Your plan needs ' + rateTxt(need * 100), { 'text-anchor': 'end', class: 't-label halo' });
      }
    }
    const tip = $('div-tip');
    if (divHover !== null && yields[divHover]) {
      const p = yields[divHover];
      el('line', { x1: x(p.year), x2: x(p.year), y1: m.t, y2: m.t + ih, stroke: C.axis, 'shape-rendering': 'crispEdges' }, g);
      dot(g, x(p.year), y(p.v), C.gold, 3.5);
      tip.textContent = '';
      const head = document.createElement('div'); head.className = 'tt-head';
      head.textContent = p.year + (p.months < 12 ? ' (Jan\u2013' + monthName(p.months - 1).slice(0, 3) + ')' : '');
      const r1 = document.createElement('div'); r1.className = 'tt-row';
      const k1 = document.createElement('span'); k1.className = 'key key-line'; k1.style.setProperty('--k', C.gold);
      const v1 = document.createElement('span'); v1.className = 'tt-val'; v1.textContent = pct(p.v, 1);
      const l1 = document.createElement('span'); l1.textContent = 'average dividend yield';
      r1.append(k1, v1, l1);
      tip.append(head, r1);
      placeTip(tip, divBox, x(p.year), y(p.v));
    } else tip.hidden = true;
    renderYield.geom = { m, iw };
    $('div-title').textContent = 'The S&P dividend yield, ' + y0 + '\u2013' + y1;
    $('div-sub').textContent = 'Each year\u2019s average. Dashed line: the yield your first year needs (' + rateTxt(S.r) + ' spending \u00f7 ' + S.s + '% stocks).';
    $('lens-note').textContent = 'A fair warning: these are the dividends of the S&P Composite, a broad index, not a high-dividend fund. Its yield averaged ' +
      pct(ys.avgBefore, 1) + ' from ' + D.firstYear + ' to 1989 and ' + pct(ys.avgAfter, 1) + ' since 1990 (' + pct(ys.latest, 1) +
      ' now), so old start years look much better here than recent ones. Bond interest is not counted.';
  }

  function renderPathsTableLens() {
    tableHead($('paths-table'), ['Start', 'Years fully covered', 'Typical coverage', 'Longest selling stretch', 'Sold (share of start)', 'Outcome']);
    const tb = $('paths-table').querySelector('tbody');
    tb.textContent = '';
    const frag = document.createDocumentFragment();
    for (const r of R.runs) {
      const tr = document.createElement('tr');
      if (r.year === S.y) tr.className = 'is-sel';
      const needYrs = (r.counted ? S.n : r.years) - r.noWdYrs;
      const cells = [String(r.year), (needYrs ? r.covered + ' of ' + needYrs + (r.counted ? '' : ' so far') : 'none needed') +
        (r.noWdYrs ? ' (' + r.noWdYrs + ' with no withdrawal)' : ''),
        isFinite(r.divMedian) ? capTxt(r.divMedian) : '\u2013', r.sellRun + (r.sellRun === 1 ? ' year' : ' years'),
        usd(r.sold * S.p) + ' (' + pct(r.sold) + ')', OUTCOME_LABEL[r.outcome]];
      cells.forEach((t, i) => {
        const td = document.createElement(i === 0 ? 'th' : 'td');
        if (i === 0) td.scope = 'row';
        if (i === 1) { const k = document.createElement('span'); k.className = 'key key-line'; k.style.setProperty('--k', C[lensClass(r)]); td.appendChild(k); }
        td.appendChild(document.createTextNode(t));
        tr.appendChild(td);
      });
      frag.appendChild(tr);
    }
    tb.appendChild(frag);
  }

  /* ── Dividend chart ─────────────────────────────────── */

  const divSvg = $('div-svg'), divBox = $('div-chart');

  function divBands() {
    const L = S.n, out = [];
    const done = R.runs.filter(r => r.counted);
    for (let k = 0; k < L; k++) {
      const vals = [];
      for (const r of done) if (r.years > k && r.div[k] > 0) vals.push(capCov(r.div[k]));
      if (vals.length < 5) { out.push(null); continue; }
      vals.sort((a, b) => a - b);
      const q = p => vals[Math.round(p * (vals.length - 1))];
      out.push({ k, lo: q(0.1), mid: q(0.5), hi: q(0.9), n: vals.length });
    }
    return out;
  }

  function renderDiv() {
    if (!R) return;
    $('div-legend').hidden = isLens();
    $('yield-legend').hidden = !isLens();
    $('lens-note').hidden = !isLens();
    if (isLens()) return renderYield();
    $('div-title').textContent = 'Share of spending paid by dividends';
    divSvg.setAttribute('aria-label', 'Share of spending paid by dividends');
    const w = divBox.clientWidth, h = divBox.clientHeight;
    const narrow = pathsBox.clientWidth < 520;
    const m = { l: narrow ? 48 : 58, r: narrow ? 12 : 22, t: 10, b: 22 };
    const iw = w - m.l - m.r, ih = h - m.t - m.b, L = S.n;
    const bands = divBands();
    const run = selRun();
    let top = 1;
    for (const b of bands) if (b) top = Math.max(top, b.hi);
    if (run) for (let k = 0; k < run.years; k++) top = Math.max(top, capCov(run.div[k]));
    const ymax = Math.min(COV_CAP, Math.ceil(top * 4) / 4) + 0.001;
    const x = k => m.l + (k + 0.5) / L * iw;
    const y = v => m.t + ih - Math.min(v, ymax) / ymax * ih;
    divSvg.setAttribute('width', w); divSvg.setAttribute('height', h);
    divSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    divSvg.textContent = '';
    const title = el('title', {}, divSvg);
    const mids = bands.filter(Boolean).map(b => b.mid);
    title.textContent = 'Share of spending paid by dividends. Typical year: ' + (isFinite(R.summary.divCoverMedian) ? capTxt(R.summary.divCoverMedian) : 'n/a') + '. ' + noWdText();
    const g = el('g', {}, divSvg);
    const step = 0.5;
    for (let v = 0; v <= ymax + 1e-9; v += step) {
      el('line', { x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v), stroke: v === 0 ? C.axis : C.grid, 'shape-rendering': 'crispEdges' }, g);
      svgText(g, m.l - 8, y(v) + 4, v >= COV_CAP - 1e-9 ? capTxt(COV_CAP) : pct(v), { 'text-anchor': 'end' });
    }
    const xs = L <= 20 ? 5 : (narrow && L > 30 ? 10 : 5);
    for (let t = 0; t <= L; t += xs) svgText(g, m.l + t / L * iw, h - 6, String(t), { 'text-anchor': 'middle' });
    el('line', { x1: m.l, x2: m.l + iw, y1: y(1), y2: y(1), stroke: C.muted, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, g);
    svgText(g, m.l + iw, y(1) - 5, 'All of the spending', { 'text-anchor': 'end', class: 't-label halo' });

    const pts = bands.filter(Boolean);
    if (pts.length > 1) {
      let d = '';
      pts.forEach((b, i) => { d += (i ? 'L' : 'M') + x(b.k).toFixed(1) + ' ' + y(b.hi).toFixed(1); });
      for (let i = pts.length - 1; i >= 0; i--) d += 'L' + x(pts[i].k).toFixed(1) + ' ' + y(pts[i].lo).toFixed(1);
      el('path', { d: d + 'Z', fill: C.gold, 'fill-opacity': 0.2, stroke: 'none' }, g);
      let md = '';
      pts.forEach((b, i) => { md += (i ? 'L' : 'M') + x(b.k).toFixed(1) + ' ' + y(b.mid).toFixed(1); });
      el('path', { d: md, fill: 'none', stroke: C.gold, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
    }
    const Z = R.lens;
    if (Z.noWdFrom !== null) {
      const xAt = m.l + Z.noWdFrom / L * iw;
      drawNoWdMark(g, xAt, m.t, m.t + ih, 'No withdrawal needed from year ' + (Z.noWdFrom + 1), xAt < m.l + iw * 0.6);
    }
    $('div-legend-sel').hidden = !run;
    if (run && run.years > 0) {
      $('div-legend-year').textContent = String(run.year);
      let d = '', pen = false, lastK = -1;
      for (let k = 0; k < run.years; k++) {
        if (run.noWd[k]) { pen = false; continue; }
        d += (pen ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(capCov(run.div[k])).toFixed(1);
        pen = true; lastK = k;
      }
      if (d) {
        el('path', { d, fill: 'none', stroke: C.surface, 'stroke-width': 5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
        el('path', { d, fill: 'none', stroke: C.ink, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
        if (run.firstNoWd >= 0 && run.noWdAfter && lastK >= 0) {
          el('circle', { cx: x(lastK), cy: y(capCov(run.div[lastK])), r: 4.5, fill: C.surface, stroke: C.ink, 'stroke-width': 1.5 }, g);
        }
      }
    }
    const tip = $('div-tip');
    if (divHover !== null && !bands[divHover] && R.runs.some(r => r.counted && r.years > divHover && r.noWd[divHover])) {
      const k = divHover, xx = x(k);
      el('line', { x1: xx, x2: xx, y1: m.t, y2: m.t + ih, stroke: C.axis, 'shape-rendering': 'crispEdges' }, g);
      const alive = R.runs.filter(r => r.counted && r.years > k), none = alive.filter(r => r.noWd[k]).length;
      tip.textContent = '';
      const head = document.createElement('div'); head.className = 'tt-head'; head.textContent = 'Year ' + (k + 1) + ' of retirement';
      const r1 = document.createElement('div'); r1.className = 'tt-val'; r1.textContent = 'No withdrawal needed';
      const r2 = document.createElement('div'); r2.className = 'tt-note';
      r2.textContent = 'The income covers all spending in ' + none + ' of ' + alive.length + ' start years.';
      tip.append(head, r1, r2);
      placeTip(tip, divBox, xx, m.t + ih / 2);
    } else if (divHover !== null && bands[divHover]) {
      const b = bands[divHover];
      el('line', { x1: x(b.k), x2: x(b.k), y1: m.t, y2: m.t + ih, stroke: C.axis, 'shape-rendering': 'crispEdges' }, g);
      dot(g, x(b.k), y(b.mid), C.gold, 3.5);
      tip.textContent = '';
      const head = document.createElement('div'); head.className = 'tt-head'; head.textContent = 'Year ' + (b.k + 1) + ' of retirement';
      const r1 = document.createElement('div'); r1.className = 'tt-row';
      const k1 = document.createElement('span'); k1.className = 'key key-line'; k1.style.setProperty('--k', C.gold);
      const v1 = document.createElement('span'); v1.className = 'tt-val'; v1.textContent = capTxt(b.mid);
      const l1 = document.createElement('span'); l1.textContent = 'median';
      r1.append(k1, v1, l1);
      const r2 = document.createElement('div'); r2.className = 'tt-note'; r2.textContent = 'Middle 80%: ' + capTxt(b.lo) + '\u2013' + capTxt(b.hi) + ' (' + b.n + ' start years)';
      tip.append(head, r1, r2);
      if (run && run.years > b.k && !run.noWd[b.k]) {
        const r3 = document.createElement('div'); r3.className = 'tt-row';
        const k3 = document.createElement('span'); k3.className = 'key key-line'; k3.style.setProperty('--k', C.ink);
        const v3 = document.createElement('span'); v3.className = 'tt-val'; v3.textContent = capTxt(run.div[b.k]);
        const l3 = document.createElement('span'); l3.textContent = String(run.year);
        r3.append(k3, v3, l3);
        tip.append(r3);
      }
      placeTip(tip, divBox, x(b.k), y(b.mid));
    } else tip.hidden = true;
    const mid = R.summary.divCoverMedian;
    $('div-sub').textContent = 'Dividends from the stock part, as a share of each year\u2019s withdrawal from the portfolio. ' +
      (isFinite(mid) ? 'In a typical year' + (Z.yearsNoWd ? ' with a withdrawal' : '') + ' they paid ' + capTxt(mid) + '. ' : '') + noWdText();
    renderDiv.geom = { m, iw, L };
  }

  function bindDiv() {
    divBox.addEventListener('pointermove', e => {
      if (isLens()) {
        const gy = renderYield.geom; if (!gy) return;
        const [x] = localPoint(e, divBox);
        const i = Math.round((x - gy.m.l) / gy.iw * (yields.length - 1));
        divHover = i >= 0 && i < yields.length ? i : null;
        schedule('div');
        return;
      }
      const gm = renderDiv.geom; if (!gm) return;
      const [x] = localPoint(e, divBox);
      const k = Math.floor((x - gm.m.l) / gm.iw * gm.L);
      divHover = k >= 0 && k < gm.L ? k : null;
      schedule('div');
    });
    divBox.addEventListener('pointerleave', () => { divHover = null; schedule('div'); });
  }

  /* ── Heatmap ────────────────────────────────────────── */

  const heatCanvas = $('heat-canvas'), heatSvg = $('heat-svg'), heatBox = $('heat-chart'), heatWrap = $('heat-wrap'), heatAxis = $('heat-yaxis');
  const HEAT_PAD = 3, HEAT_MIN_CW = 5;   // content inset; the narrowest column that is easy to tap

  function binOf(v, L) {
    if (v < 0) { const short = -v * L; return short >= 10 ? 0 : short >= 5 ? 1 : 2; }
    return v < 0.25 ? 3 : v < 1 ? 4 : v < 2 ? 5 : 6;
  }

  // The rate labels sit in their own strip (heat-yaxis). The cells sit in heatBox, which starts
  // just right of it. When the columns would be thinner than HEAT_MIN_CW, heatBox scrolls sideways.
  function heatGeom() {
    const ww = heatWrap.clientWidth;
    const narrow = ww < 560;
    const m = { l: narrow ? 40 : 50, r: narrow ? 6 : 10, t: 26, b: 30 };
    const rows = RATES.length, cols = H.years.length;
    const rh = narrow ? 8 : 11;
    const vis = ww - (m.l - HEAT_PAD);                      // width of the scrolling box
    const natural = (vis - HEAT_PAD - m.r) / cols;
    const scroll = natural < HEAT_MIN_CW, cw = scroll ? HEAT_MIN_CW : natural;
    const iw = cw * cols, ih = rows * rh;
    return { w: HEAT_PAD + iw + m.r, vis, h: m.t + ih + m.b, m, iw, ih, rows, cols, rh, cw, narrow, scroll, x0: HEAT_PAD };
  }
  const rowY = (G, ri) => G.m.t + (G.rows - 1 - ri) * G.rh;    // ri 0 = 2% at the bottom

  function renderHeat() {
    if (!H) return;
    const G = heatGeom();
    heatBox.style.height = G.h + (G.scroll ? 12 : 0) + 'px';
    heatBox.style.marginLeft = (G.m.l - G.x0) + 'px';
    heatBox.style.width = 'calc(100% - ' + (G.m.l - G.x0) + 'px)';
    heatBox.classList.toggle('is-scroll', G.scroll);
    $('heat-scroll-hint').hidden = !G.scroll;
    const ctx = sizeCanvas(heatCanvas, G.w, G.h);
    ctx.clearRect(0, 0, G.w, G.h);
    const gapX = G.cw >= 5 ? 1 : 0, gapY = 1;
    const L = S.n, n = G.cols, lens = isLens();
    for (let ri = 0; ri < G.rows; ri++) {
      const yy = rowY(G, ri);
      for (let ci = 0; ci < n; ci++) {
        ctx.fillStyle = lens ? C.lensHeat[lensBin(H.cover[ri * n + ci])] : C.heat[binOf(H.vals[ri * n + ci], L)];
        const x0 = G.x0 + ci * G.cw;
        ctx.fillRect(x0, yy, G.cw - gapX + (gapX ? 0 : 0.5), G.rh - gapY);
      }
    }
    heatSvg.setAttribute('width', G.w); heatSvg.setAttribute('height', G.h);
    heatSvg.setAttribute('viewBox', '0 0 ' + G.w + ' ' + G.h);
    heatSvg.textContent = '';
    const g = el('g', {}, heatSvg);
    // rate labels and your-rate marker: the fixed strip on the left
    heatAxis.setAttribute('width', G.m.l); heatAxis.setAttribute('height', G.h);
    heatAxis.setAttribute('viewBox', '0 0 ' + G.m.l + ' ' + G.h);
    heatAxis.textContent = '';
    const ga = el('g', {}, heatAxis);
    for (let ri = 0; ri < G.rows; ri += 4) {
      svgText(ga, G.m.l - 7, rowY(G, ri) + G.rh / 2 + 3.5, rateTxt(RATES[ri] * 100), { 'text-anchor': 'end' });
    }
    const tickEvery = G.scroll ? 10 : G.narrow ? 25 : 10;
    const first = H.years[0], last = H.years[n - 1];
    for (let y = Math.ceil(first / tickEvery) * tickEvery; y <= last; y += tickEvery) {
      const xx = G.x0 + (y - first + 0.5) * G.cw;
      el('line', { x1: xx, x2: xx, y1: G.m.t + G.ih, y2: G.m.t + G.ih + 4, stroke: C.axis, 'shape-rendering': 'crispEdges' }, g);
      svgText(g, xx, G.m.t + G.ih + 16, String(y), { 'text-anchor': 'middle' });
    }
    // your rate
    const rr = S.r / 100;
    if (rr >= RATES[0] - 0.00125 && rr <= RATES[RATES.length - 1] + 0.00125) {
      const fi = (rr - RATES[0]) / 0.0025;
      const yy = G.m.t + (G.rows - 1 - fi) * G.rh + G.rh / 2 - 0.5;
      el('line', { x1: 0, x2: G.w, y1: yy, y2: yy, stroke: C.ink, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, g);
      el('path', { d: 'M' + (G.m.l - 2) + ' ' + yy + 'l-6 -4.5v9z', fill: C.ink }, ga);
    }
    const run = selRun();
    if (run && run.counted) {
      const ci = run.year - first;
      if (ci >= 0 && ci < n) {
        const xx = G.x0 + ci * G.cw;
        el('rect', { x: xx - 1, y: G.m.t - 1, width: G.cw + 1, height: G.ih + 1, fill: 'none', stroke: C.ink, 'stroke-width': 1.5 }, g);
        svgText(g, clamp(xx + G.cw / 2, G.x0 + 14, G.x0 + G.iw - 14), G.m.t - 7, String(run.year), { 'text-anchor': 'middle', class: 't-ink' });
      }
    }
    const cell = heatHover || heatSticky || heatCursor;
    const tip = $('heat-tip');
    if (cell) {
      const xx = G.x0 + cell.col * G.cw, yy = rowY(G, cell.row);
      el('rect', { x: xx - 1.5, y: yy - 1.5, width: Math.max(G.cw, 3) + 2, height: G.rh + 2, fill: 'none', stroke: C.ink, 'stroke-width': 2, rx: 2 }, g);
      const v = H.vals[cell.row * n + cell.col], cv = H.cover[cell.row * n + cell.col];
      const year = H.years[cell.col], rate = RATES[cell.row];
      tip.textContent = '';
      const head = document.createElement('div'); head.className = 'tt-head';
      head.textContent = year + ' start \u00b7 ' + rateTxt(rate * 100) + ' (' + usd(rate * S.p) + '/yr)';
      const r1 = document.createElement('div'); r1.className = 'tt-row';
      const k1 = document.createElement('span'); k1.className = 'key key-cell';
      k1.style.setProperty('--k', lens ? C.lensHeat[lensBin(cv)] : C.heat[binOf(v, L)]);
      const v1 = document.createElement('span'); v1.className = 'tt-val';
      const r2 = document.createElement('div'); r2.className = 'tt-note';
      if (lens) {
        const cn = H.covN[cell.row * n + cell.col], nn = H.needN[cell.row * n + cell.col];
        if (!nn) {
          v1.textContent = 'No withdrawal needed';
          r2.textContent = 'The income covers all spending in every year.';
        } else {
          v1.textContent = cn + ' of ' + nn + ' years';
          r2.textContent = (nn < L ? 'that needed a withdrawal (' + (L - nn) + ' needed none), ' : '') + 'in which dividends paid all of it' +
            (v < 0 ? '. The money ran out in year ' + Math.ceil((1 + v) * L) + '.' : '');
        }
      } else {
        v1.textContent = v < 0 ? 'Ran out in year ' + Math.ceil((1 + v) * L) : usd(v * S.p) + ' left';
        r2.textContent = v < 0 ? trimZ((-v * L).toFixed(1)) + ' years short of ' + L
          : 'After ' + L + ' years: ' + (v >= 1 ? trimZ(v.toFixed(1)) + '\u00d7 the start' : pct(1 - v) + ' below the start');
      }
      r1.append(k1, v1);
      tip.append(head, r1, r2);
      if (heatSticky && cell === heatSticky) {
        const r3 = document.createElement('div'); r3.className = 'tt-note tt-act'; r3.textContent = 'Tap this cell again to use this year and rate.';
        tip.append(r3);
      }
      placeTip(tip, heatBox, xx + G.cw / 2, yy);
    } else tip.hidden = true;
    renderHeat.geom = G;
    const legendKey = S.lens + (isLens() && Array.prototype.some.call(H.cover, c => c !== c) ? '+nowd' : '');
    if (renderHeat.legendFor !== legendKey) { renderHeatLegend(); renderHeat.legendFor = legendKey; }
    $('heat-rate-label').textContent = 'Your rate (' + rateTxt(S.r) + ')';
    $('heat-title').textContent = lens ? 'Years paid by dividends, by start year and rate' : 'Every start year at every spending rate';
    $('heat-sub').textContent = (lens ? 'Color: the share of each retirement\u2019s years that needed a withdrawal in which stock dividends paid all of it' +
      (R.lens.yearsNoWd ? ' (years when the income covers all spending need no withdrawal and are left out)' : '') + '. ' : '') +
      'Each column is a start year (' + first + '\u2013' + last + '), each row a first-year spending rate. Same mix, length, fee and rule as above: ' +
      S.s + '/' + (100 - S.s) + ', ' + S.n + ' years, ' + S.f.toFixed(2) + '% fee, ' + ({ constant: 'same real amount', percent: '% of portfolio', guardrails: 'guardrails' })[S.rule] + '.';
  }

  function heatCellAt(e) {
    const G = renderHeat.geom; if (!G) return null;
    const [x, y] = localPoint(e, heatBox);
    const col = Math.floor((x + heatBox.scrollLeft - G.x0) / G.cw);
    const rowFromTop = Math.floor((y - G.m.t) / G.rh);
    if (col < 0 || col >= G.cols || rowFromTop < 0 || rowFromTop >= G.rows) return null;
    return { col, row: G.rows - 1 - rowFromTop };
  }

  function applyCell(cell) {
    heatSticky = null;
    S.y = H.years[cell.col];
    S.r = RATES[cell.row] * 100;
    anchor = 'rate';
    changed();
    const run = selRun();
    $('announce').textContent = 'Picked ' + S.y + ' at ' + rateTxt(S.r) + '. ' + (run ? runSentence(run) : '');
  }

  function bindHeat() {
    heatBox.addEventListener('pointermove', e => { heatHover = heatCellAt(e); schedule('heat'); });
    heatBox.addEventListener('pointerleave', () => { heatHover = null; schedule('heat'); });
    heatBox.addEventListener('pointerdown', e => { heatPtr = e.pointerType || 'mouse'; });
    heatBox.addEventListener('click', e => {
      const c = heatCellAt(e); if (!c) return;
      if (heatPtr !== 'touch') { heatSticky = null; applyCell(c); return; }
      // touch: the first tap shows the details, a second tap on the same cell applies it
      if (heatSticky && heatSticky.col === c.col && heatSticky.row === c.row) { heatSticky = null; heatHover = null; applyCell(c); return; }
      heatSticky = c; heatHover = null; schedule('heat');
      $('announce').textContent = H.years[c.col] + ', ' + rateTxt(RATES[c.row] * 100) + ': ' + (isLens() ? 'details shown' : H.vals[c.row * H.years.length + c.col] < 0 ? 'ran out in year ' + Math.ceil((1 + H.vals[c.row * H.years.length + c.col]) * S.n) : usd(H.vals[c.row * H.years.length + c.col] * S.p) + ' left after ' + S.n + ' years') + '. Tap again to use this plan.';
    });
    document.addEventListener('pointerdown', e => { if (heatSticky && !heatBox.contains(e.target)) { heatSticky = null; schedule('heat'); } });
    heatBox.addEventListener('keydown', e => {
      const G = renderHeat.geom; if (!G) return;
      if (!heatCursor) {
        const ci = S.y ? H.years.indexOf(S.y) : -1;
        heatCursor = { col: ci >= 0 ? ci : 0, row: clamp(Math.round((S.r / 100 - RATES[0]) / 0.0025), 0, G.rows - 1) };
      }
      const c = heatCursor;
      const big = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowRight') c.col = Math.min(G.cols - 1, c.col + big);
      else if (e.key === 'ArrowLeft') c.col = Math.max(0, c.col - big);
      else if (e.key === 'ArrowUp') c.row = Math.min(G.rows - 1, c.row + 1);
      else if (e.key === 'ArrowDown') c.row = Math.max(0, c.row - 1);
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); applyCell(c); return; }
      else if (e.key === 'Escape') { heatCursor = null; schedule('heat'); return; }
      else return;
      e.preventDefault();
      if (G.scroll) {   // keep the cursor column inside the visible part of the scrolling box
        const left = G.x0 + c.col * G.cw, right = left + G.cw, sl = heatBox.scrollLeft, vw = heatBox.clientWidth;
        if (left - 4 < sl) heatBox.scrollLeft = Math.max(0, left - 4);
        else if (right + 4 > sl + vw) heatBox.scrollLeft = right + 4 - vw;
      }
      schedule('heat');
      const v = H.vals[c.row * G.cols + c.col], cv = H.cover[c.row * G.cols + c.col];
      $('announce').textContent = H.years[c.col] + ', ' + rateTxt(RATES[c.row] * 100) + ': ' + (isLens()
        ? (H.needN[c.row * G.cols + c.col] ? 'dividends paid all of the withdrawal in ' + H.covN[c.row * G.cols + c.col] + ' of ' + H.needN[c.row * G.cols + c.col] + ' years that needed one' : 'no withdrawal needed')
        : v < 0 ? 'ran out in year ' + Math.ceil((1 + v) * S.n) : usd(v * S.p) + ' left after ' + S.n + ' years');
    });
    heatBox.addEventListener('blur', () => { heatCursor = null; schedule('heat'); });
  }

  function renderHeatLegend() {
    const ul = $('heat-legend');
    ul.textContent = '';
    const anyNoWd = H && Array.prototype.some.call(H.cover, c => c !== c);
    (isLens() ? LENS_BINS.filter(b => b.v !== '--er-nowd' || anyNoWd) : HEAT_BINS).forEach((b, i) => {
      if (b.group) { const g = document.createElement('li'); g.className = 'group'; g.textContent = b.group; ul.appendChild(g); }
      const li = document.createElement('li');
      const k = document.createElement('span'); k.className = 'key key-cell'; k.style.setProperty('--k', 'var(' + b.v + ')');
      li.append(k, document.createTextNode(b.label));
      ul.appendChild(li);
    });
    const li = document.createElement('li');
    const k = document.createElement('span'); k.className = 'key key-dash'; k.style.setProperty('--k', 'var(--ink)');
    const t = document.createElement('span'); t.id = 'heat-rate-label';
    li.append(k, t);
    ul.appendChild(li);
  }

  /* ── Tables ─────────────────────────────────────────── */

  function tableHead(table, cols) {
    const thead = table.querySelector('thead');
    thead.textContent = '';
    const tr = document.createElement('tr');
    cols.forEach(c => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = c; tr.appendChild(th); });
    thead.appendChild(tr);
  }

  function renderPathsTable() {
    const det = $('paths-table').closest('details');
    if (!det.open) return;
    if (isLens()) return renderPathsTableLens();
    tableHead($('paths-table'), ['Start', 'Outcome', 'Lasted', 'Ending balance', 'Lowest balance', 'Max safe rate', 'Paid by dividends']);
    const tb = $('paths-table').querySelector('tbody');
    tb.textContent = '';
    const P = S.p;
    const frag = document.createDocumentFragment();
    for (const r of R.runs) {
      const tr = document.createElement('tr');
      if (r.year === S.y) tr.className = 'is-sel';
      const cells = [
        String(r.year),
        OUTCOME_LABEL[r.outcome] + (r.outcome === 'open' && r.ranOut >= 0 ? ' (ran out)' : ''),
        r.ranOut >= 0 ? yrs(r.lasted) : r.counted ? S.n + ' years' : yrs(r.len - 1) + ' so far',
        r.counted ? usd(r.end * P) : usd(r.path[r.len - 1] * P) + ' now',
        usd(r.min * P),
        r.counted ? rateTxt(r.maxRate * 100) : '\u2013',
      ];
      const dv = E.median(Array.from(r.div.subarray(0, r.years)).filter(v => v > 0));
      cells.push(isFinite(dv) ? capTxt(dv) : '\u2013');
      cells.forEach((t, i) => {
        const td = document.createElement(i === 0 ? 'th' : 'td');
        if (i === 0) td.scope = 'row';
        if (i === 1) { const k = document.createElement('span'); k.className = 'key key-line'; k.style.setProperty('--k', C[r.outcome]); td.appendChild(k); }
        td.appendChild(document.createTextNode(t));
        tr.appendChild(td);
      });
      frag.appendChild(tr);
    }
    tb.appendChild(frag);
  }

  function renderHeatTable() {
    const det = $('heat-table').closest('details');
    if (!det.open) return;
    const cols = RATES.map((r, i) => i).filter(i => i % 2 === 0);
    const thead = $('heat-table').querySelector('thead'), tb = $('heat-table').querySelector('tbody');
    thead.textContent = ''; tb.textContent = '';
    const hr = document.createElement('tr');
    const th0 = document.createElement('th'); th0.scope = 'col'; th0.textContent = 'Start';
    hr.appendChild(th0);
    cols.forEach(i => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = rateTxt(RATES[i] * 100); hr.appendChild(th); });
    thead.appendChild(hr);
    const n = H.years.length, frag = document.createDocumentFragment();
    H.years.forEach((y, ci) => {
      const tr = document.createElement('tr');
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = String(y); tr.appendChild(th);
      cols.forEach(ri => {
        const v = H.vals[ri * n + ci];
        const td = document.createElement('td');
        td.textContent = isLens() ? (H.needN[ri * n + ci] ? H.covN[ri * n + ci] + '/' + H.needN[ri * n + ci] : 'none needed')
          : v < 0 ? 'out, yr ' + Math.ceil((1 + v) * S.n) : trimZ(v.toFixed(2)) + '\u00d7';
        tr.appendChild(td);
      });
      frag.appendChild(tr);
    });
    tb.appendChild(frag);
  }

  function renderCross() {
    const c = json.cross;
    const tb = $('cross-table').querySelector('tbody');
    tb.textContent = '';
    for (const y of [1931, 1954, 1974, 2008, 2022]) {
      const r = c.years.find(x => x.year === y);
      if (!r) continue;
      const tr = document.createElement('tr');
      [String(y), pct(r.ourStockReal, 1), pct(r.damStockReal, 1), ((r.ourStockReal - r.damStockReal) * 100).toFixed(1) + ' pts'].forEach((t, i) => {
        const td = document.createElement(i ? 'td' : 'th');
        if (!i) td.scope = 'row';
        td.textContent = t; tr.appendChild(td);
      });
      tb.appendChild(tr);
    }
    const st = c.stats;
    $('cross-stats').textContent = 'All ' + st.stockReal.n + ' years, ' + st.years[0] + '\u2013' + st.years[1] + ': correlation ' + st.stockReal.corr.toFixed(3) +
      ', average gap ' + (st.stockReal.meanAbsDiff * 100).toFixed(1) + ' points, average bias ' + (st.stockReal.meanDiff * 100).toFixed(2) +
      ' points. 10-year Treasuries: correlation ' + st.bondReal.corr.toFixed(3) + ', average gap ' + (st.bondReal.meanAbsDiff * 100).toFixed(1) +
      ' points. Inflation: identical (both use CPI-U).';
    $('data-range').textContent = 'Monthly data from ' + monthName(D.firstMonth - 1) + ' ' + D.firstYear + ' through ' +
      monthName(D.lastMonth - 1) + ' ' + D.lastYear + ' (' + D.n.toLocaleString('en-US') + ' months). Shiller\u2019s estimated months at the end are left out.';
  }

  /* ── Render all ─────────────────────────────────────── */

  let announceTimer = 0;
  function renderAll() {
    if (!R) return;
    renderChangeNotes();
    renderAnswer();
    renderKpis();
    renderStory();
    renderPaths();
    renderDiv();
    renderHeat();
    renderPathsTable();
    renderHeatTable();
    writeHash();
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      if (renderAll.lastAnswer !== $('answer-main').textContent) {
        renderAll.lastAnswer = $('answer-main').textContent;
        if (hashArmed) $('announce').textContent = renderAll.lastAnswer;
      }
    }, 900);
  }

  /* ── Wiring ─────────────────────────────────────────── */

  function bindInputs() {
    // while a slider is held, draw the paths coarsely; draw them in full when it is let go
    const endDrag = () => { if (dragging) { dragging = false; schedule('paths'); } };
    // arrow keys (and their repeats) count as a drag too; the full draw comes 150 ms after the last key
    let keyTimer = 0;
    [inputs.rate, inputs.n, inputs.s, inputs.f].forEach(r => {
      r.addEventListener('pointerdown', () => { dragging = true; });
      r.addEventListener('keydown', e => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) return;
        dragging = true;
        clearTimeout(keyTimer);
        keyTimer = setTimeout(() => { keyTimer = 0; endDrag(); }, 150);
      });
      r.addEventListener('change', () => { if (!keyTimer) endDrag(); });
      r.addEventListener('pointercancel', endDrag);
      r.addEventListener('blur', endDrag);
    });
    window.addEventListener('pointerup', endDrag);
    inputs.p.addEventListener('input', () => {
      const v = parseMoney(inputs.p.value);
      if (!(v >= LIMITS.p[0] && v <= LIMITS.p[1])) return;
      const spend = S.p * S.r / 100;
      S.p = Math.round(v);
      if (anchor === 'spend') S.r = clamp(spend / S.p * 100, LIMITS.r[0], LIMITS.r[1]);
      changed({ except: 'p' });
    });
    inputs.p.addEventListener('change', () => { inputs.p.value = full(S.p); });
    inputs.rate.addEventListener('input', () => { S.r = +inputs.rate.value; anchor = 'rate'; changed({ except: 'rate' }); });
    inputs.rateNum.addEventListener('input', () => {
      const v = parseFloat(inputs.rateNum.value);
      if (!(v >= LIMITS.r[0] && v <= LIMITS.r[1])) return;
      S.r = v; anchor = 'rate'; changed({ except: 'rateNum' });
    });
    inputs.rateNum.addEventListener('change', () => { inputs.rateNum.value = S.r.toFixed(2); });
    inputs.spend.addEventListener('input', () => {
      const v = parseMoney(inputs.spend.value);
      if (!(v > 0)) return;
      const r = v / S.p * 100;
      if (r < LIMITS.r[0] || r > LIMITS.r[1]) return;
      S.r = r; anchor = 'spend'; changed({ except: 'spend' });
    });
    inputs.spend.addEventListener('change', () => { inputs.spend.value = full(S.p * S.r / 100); });
    inputs.n.addEventListener('input', () => { S.n = +inputs.n.value; changed(); });
    inputs.s.addEventListener('input', () => { S.s = +inputs.s.value; changed(); });
    inputs.f.addEventListener('input', () => { S.f = +inputs.f.value; changed(); });
    document.querySelectorAll('input[name="rule"]').forEach(r => r.addEventListener('change', () => {
      if (r.checked) { S.rule = r.value; changed(); }
    }));
    document.querySelectorAll('input[name="lens"]').forEach(r => r.addEventListener('change', () => {
      if (!r.checked) return;
      S.lens = r.value; hover = null; divHover = null; heatHover = null;
      hashArmed = true;
      writeHash();
      schedule('all');
      $('announce').textContent = isLens() ? 'Dividend lens. ' + $('answer-main').textContent : 'Portfolio value view.';
    }));
    $('reset').addEventListener('click', () => {
      Object.assign(S, DEFAULTS, { lens: S.lens, chg: [] }); anchor = 'rate';
      renderChangeRows();
      changed();
    });
    $('copy-link').addEventListener('click', () => {
      hashArmed = true;
      clearTimeout(hashTimer);
      writeHash();
      setTimeout(() => {
        const btn = $('copy-link');
        const done = t => { btn.textContent = t; setTimeout(() => { btn.textContent = 'Copy link to this plan'; }, 2200); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(location.href).then(() => done('Link copied'), () => done('Copy the address bar'));
        } else done('Copy the address bar');
      }, 200);
    });
    $('controls-toggle').addEventListener('click', () => {
      const form = $('controls'), open = !form.classList.contains('is-open');
      form.classList.toggle('is-open', open);
      $('controls-toggle').setAttribute('aria-expanded', String(open));
      $('controls-toggle').textContent = open ? 'Done' : 'Edit plan';
    });
    $('year-select').addEventListener('change', e => selectYear(e.target.value ? +e.target.value : null));
    $('story-close').addEventListener('click', () => { selectYear(null); pathsBox.focus(); });
    document.querySelectorAll('.table-view').forEach(d => d.addEventListener('toggle', () => schedule()));
    window.addEventListener('hashchange', () => {
      const before = JSON.stringify(S);
      readHash();
      if (JSON.stringify(S) !== before) { renderChangeRows(); syncInputs(); schedule('compute'); }
    });
  }

  function buildPickers() {
    const chips = $('story-chips');
    for (const st of STORIES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.dataset.year = st.year;
      b.setAttribute('aria-pressed', 'false');
      const y = document.createElement('b'); y.textContent = String(st.year);
      b.append(y, document.createTextNode(st.chip));
      b.addEventListener('click', () => selectYear(S.y === st.year ? null : st.year));
      chips.appendChild(b);
    }
    const sel = $('year-select');
    const o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'Pick\u2026';
    sel.appendChild(o0);
    for (let y = D.firstYear; y <= D.lastStartYear; y++) {
      const o = document.createElement('option'); o.value = String(y); o.textContent = String(y);
      sel.appendChild(o);
    }
  }

  function watchTheme() {
    const redo = () => { readColors(); schedule(); };
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redo);
  }

  function watchSize() {
    let last = [0, 0];
    const ro = new ResizeObserver(() => {
      const now = [pathsBox.clientWidth, heatWrap.clientWidth];
      if (now[0] !== last[0] || now[1] !== last[1]) { last = now; schedule(); }
    });
    ro.observe(pathsBox); ro.observe(heatWrap);
  }

  function init(data) {
    json = data;
    D = E.prepare(json);
    infl = Float64Array.from(json.inflation, v => v / 1e6);
    yields = yearlyYields();
    readColors();
    readHash();
    buildPickers();
    renderHeatLegend();
    renderChangeRows();
    syncInputs();
    bindInputs();
    bindChanges();
    bindPaths();
    bindDiv();
    bindHeat();
    watchTheme();
    watchSize();
    compute();
    renderCross();
    renderAll();
    renderAll.lastAnswer = $('answer-main').textContent;
    root.classList.add('is-ready');
  }

  fetch('data/history.json?v=20261219g')
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(init)
    .catch(err => {
      $('answer-main').textContent = 'The market data did not load. Please reload the page.';
      console.error(err);
    });
})();
