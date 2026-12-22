/* When to fly. Reads data/index.json and one data/a/<CODE>.json shard per airport.
 * Shard layout: see build/export.py. Everything is plain DOM + d3 (vendored). */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const root = $('wf');

  // ── Constants ────────────────────────────────────────────
  const CUTS = [0.05, 0.10, 0.15, 0.20, 0.25, 0.30];
  const BIN_LABELS = ['Under 5%', '5–10%', '10–15%', '15–20%', '20–25%', '25–30%', '30%+'];
  const BIN_SHORT = ['<5%', '5–10', '10–15', '15–20', '20–25', '25–30', '30%+'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const HOUR_ORDER = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4];
  // cube columns 7..11: carrier, weather, NAS, security, late aircraft. Stack order bottom -> top:
  const CAUSES = [
    { col: 11, key: 'late', label: 'Plane late from its last flight' },
    { col: 7, key: 'carrier', label: 'Airline' },
    { col: 9, key: 'nas', label: 'Air traffic system' },
    { col: 8, key: 'weather', label: 'Weather' },
    { col: 10, key: 'security', label: 'Security' },
  ];
  const DATA_V = '20261219f';   // bump with the data files so caches pick up new shards
  const DEFAULT_AIRPORT = 'IAD';

  let IDX = null;          // index.json
  let AP = new Map();      // code -> airport record
  let RHO = 0.08;
  let MIN_CELL = 40;
  let DAYS_ALL = 730;
  let DAYS_BY_MONTH = new Array(13).fill(61);
  let MONTH_YEARS = new Array(13).fill('');
  let S = null;            // current shard
  let BASEMAP = null;
  let BASEMAP_P = null;
  const shardCache = new Map();
  const state = { a: DEFAULT_AIRPORT, al: '', m: 0, d: '' };

  // ── Small helpers ────────────────────────────────────────
  const fmtInt = (n) => n.toLocaleString('en-US');
  const fmtK = (n) => n >= 10000 ? Math.round(n / 1000) + 'K' : fmtInt(n);
  const binOf = (p) => { let b = 0; while (b < CUTS.length && p >= CUTS[b] - 1e-12) b++; return b; };
  const pctStr = (p) => {
    if (!isFinite(p)) return '–';
    const v = p * 100;
    if (v > 0 && v < 0.5) return '<1%';
    return Math.round(v) + '%';
  };
  const cancStr = (p) => {
    if (!isFinite(p)) return '–';
    const v = p * 100;
    if (v > 0 && v < 0.05) return '<0.1%';
    return v < 10 ? v.toFixed(1) + '%' : Math.round(v) + '%';
  };
  const hourStr = (h) => (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? ' am' : ' pm');
  const hourShort = (h) => (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? 'a' : 'p');
  const hourRange = (h) => `${hourStr(h).replace(' ', ':00 ')}–${(h % 12 === 0 ? 12 : h % 12)}:59 ${h < 12 ? 'am' : 'pm'}`;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const airlineName = (code) => (IDX && IDX.airlines[code] ? IDX.airlines[code].name : code);
  const apName = (code) => (AP.get(code) ? AP.get(code).name : code);
  const apCity = (code) => (AP.get(code) ? AP.get(code).city : '');
  const cityShort = (code) => apCity(code).replace(/,\s*[A-Z]{2}$/, '').split('/')[0];

  // Wilson 95% interval on an "effective" sample: flights on the same day are
  // correlated (RHO, measured in build/aggregate.py), so n is shrunk by the
  // design effect 1 + (flights per day - 1) * RHO.
  function interval(k, n, days) {
    if (!n) return [NaN, NaN];
    const perDay = n / Math.max(1, days);
    const deff = Math.max(1, 1 + (perDay - 1) * RHO);
    const ne = n / deff;
    const p = k / n, z = 1.96, z2 = z * z;
    const den = 1 + z2 / ne;
    const center = (p + z2 / (2 * ne)) / den;
    const half = (z * Math.sqrt((p * (1 - p)) / ne + z2 / (4 * ne * ne))) / den;
    return [Math.max(0, center - half), Math.min(1, center + half)];
  }
  const daysFor = (m) => (m ? DAYS_BY_MONTH[m] : DAYS_ALL);

  // ── Aggregations over the shard ──────────────────────────
  const aiOf = (code) => (S && code ? S.al.indexOf(code) : -1);

  // totals per (month, hour) for one airline (or all): returns {grid[m][h], hour[h], month[m], all}
  function heatData(al) {
    const ai = aiOf(al);
    const grid = Array.from({ length: 13 }, () => Array.from({ length: 24 }, () => [0, 0, 0, 0]));
    const hour = Array.from({ length: 24 }, () => [0, 0, 0, 0]);
    const month = Array.from({ length: 13 }, () => [0, 0, 0, 0]);
    const all = [0, 0, 0, 0];
    const c = S.c;
    for (let i = 0; i < c.length; i += 12) {
      if (al && c[i] !== ai) continue;
      const m = c[i + 1], h = c[i + 2];
      const g = grid[m][h], hh = hour[h], mm = month[m];
      for (let j = 0; j < 4; j++) {
        const v = c[i + 3 + j];
        g[j] += v; hh[j] += v; mm[j] += v; all[j] += v;
      }
    }
    return { grid, hour, month, all };
  }

  // per hour totals incl. cause minutes, for an airline (or all) and a month (or all)
  function hourData(al, m) {
    const ai = aiOf(al);
    const out = Array.from({ length: 24 }, () => new Array(9).fill(0));
    const c = S.c;
    for (let i = 0; i < c.length; i += 12) {
      if (al && c[i] !== ai) continue;
      if (m && c[i + 1] !== m) continue;
      const o = out[c[i + 2]];
      for (let j = 0; j < 9; j++) o[j] += c[i + 3 + j];
    }
    return out;
  }

  function airlineData(m) {
    const out = S.al.map(() => [0, 0, 0, 0]);
    const c = S.c;
    for (let i = 0; i < c.length; i += 12) {
      if (m && c[i + 1] !== m) continue;
      const o = out[c[i]];
      for (let j = 0; j < 4; j++) o[j] += c[i + 3 + j];
    }
    return out;
  }

  // per destination: [n, bad, canc, ot] + set of airlines, for an airline / month filter
  function destData(al, m) {
    const ai = aiOf(al);
    const out = S.d.map(() => ({ t: [0, 0, 0, 0], al: new Set() }));
    const r = S.rm;
    for (let i = 0; i < r.length; i += 7) {
      if (al && r[i + 1] !== ai) continue;
      if (m && r[i + 2] !== m) continue;
      const o = out[r[i]];
      for (let j = 0; j < 4; j++) o.t[j] += r[i + 3 + j];
      if (r[i + 3] > 0) o.al.add(r[i + 1]);
    }
    return out;
  }

  function routeAirlines(di, m) {
    const out = S.al.map(() => [0, 0, 0, 0]);
    const r = S.rm;
    for (let i = 0; i < r.length; i += 7) {
      if (r[i] !== di) continue;
      if (m && r[i + 2] !== m) continue;
      const o = out[r[i + 1]];
      for (let j = 0; j < 4; j++) o[j] += r[i + 3 + j];
    }
    return out;
  }

  function routeHours(di, al) {
    const ai = aiOf(al);
    const out = Array.from({ length: 24 }, () => [0, 0]);
    const r = S.rh;
    for (let i = 0; i < r.length; i += 5) {
      if (r[i] !== di) continue;
      if (al && r[i + 1] !== ai) continue;
      const o = out[r[i + 2]];
      o[0] += r[i + 3]; o[1] += r[i + 4];
    }
    return out;
  }

  function nationalTotals(m) {
    const t = [0, 0, 0, 0];
    if (!m) return IDX.nat.t.slice();
    const c = IDX.nat.c;
    for (let i = 0; i < c.length; i += 6) {
      if (c[i] !== m) continue;
      for (let j = 0; j < 4; j++) t[j] += c[i + 2 + j];
    }
    return t;
  }

  // ── Tooltip ──────────────────────────────────────────────
  // Screen readers hear what the tooltip shows when the cursor moves by keyboard.
  let viaKeys = false;
  document.addEventListener('keydown', () => { viaKeys = true; }, true);
  document.addEventListener('pointermove', () => { viaKeys = false; }, true);
  function announce(text) { const a = $('announce'); if (a) a.textContent = text; }

  function showTip(tip, chart, x, y, build, yBelow) {
    tip.replaceChildren();
    build(tip);
    tip.hidden = false;
    if (viaKeys) announce([...tip.children].map((c) => c.textContent).join('. '));
    const cw = chart.clientWidth;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = x + 14;
    if (left + tw > cw) left = x - tw - 14;
    if (left < 0) left = Math.max(0, Math.min(cw - tw, x - tw / 2));
    let top = y - th - 12;
    if (top < -8) top = yBelow != null ? yBelow + 6 : y + 16;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }
  const hideTip = (tip) => { tip.hidden = true; };

  // common tooltip body for a [n, bad, canc, ot] group
  function tipStats(tip, head, t, opts = {}) {
    tip.append(el('div', 'tt-head', head));
    const [n, bad, canc, ot] = t;
    if (n < MIN_CELL) {
      tip.append(el('div', 'tt-val', n ? `Only ${fmtInt(n)} flight${n === 1 ? '' : 's'}` : 'No flights'));
      tip.append(el('div', 'tt-note', `Too few to show a rate (under ${MIN_CELL}).`));
      return;
    }
    const big = el('div');
    big.append(el('span', 'tt-big', pctStr(bad / n)));
    big.append(document.createTextNode(' left 30+ min late or canceled'));
    tip.append(big);
    if (opts.range) {
      const [lo, hi] = opts.range;
      tip.append(el('div', 'tt-row', `Likely range ${pctStr(lo)}–${pctStr(hi)}`));
    }
    if (ot != null) {
      const r = el('div', 'tt-row');
      r.append(el('span', 'tt-val', pctStr(ot / n)), document.createTextNode(' arrived at the destination on time'));
      tip.append(r);
    }
    if (canc != null) {
      const r = el('div', 'tt-row');
      r.append(el('span', 'tt-val', cancStr(canc / n)), document.createTextNode(' canceled'));
      tip.append(r);
    }
    tip.append(el('div', 'tt-note', `${fmtInt(n)} scheduled flights${opts.when ? ', ' + opts.when : ''}`));
  }

  const whenStr = (m) => (m ? `${MONTHS_LONG[m - 1]} ${MONTH_YEARS[m]}` : '');

  // ── Rows (hours) shown on the heatmap: any hour with enough flights here ──
  function activeHours() {
    const t = heatData('').hour;
    return HOUR_ORDER.filter((h) => t[h][0] >= MIN_CELL);
  }

  // ── Answer + KPIs ────────────────────────────────────────
  function renderAnswer() {
    const hours = hourData(state.al, state.m);
    const tot = hours.reduce((a, h) => a.map((v, j) => v + h[j]), new Array(9).fill(0));
    const n = tot[0];
    const main = $('answer-main'), sub = $('answer-sub');
    main.replaceChildren();
    sub.replaceChildren();
    const who = state.al ? `On ${airlineName(state.al)} at ${state.a}` : `At ${state.a}`;
    const when = state.m ? ` in ${MONTHS_LONG[state.m - 1]}` : '';
    const nat = nationalTotals(state.m);
    const scope = state.m ? `${MONTHS_LONG[state.m - 1]} departures (${MONTH_YEARS[state.m]})` : `departures from ${IDX.rangeLabel}`;
    const what = `${fmtInt(n)} ${state.al ? airlineName(state.al) + ' ' : ''}${scope}`;
    const perDay = n / daysFor(state.m);
    const dayStr = perDay >= 10 ? `about ${fmtInt(Math.round(perDay))} a day` : perDay >= 1 ? `about ${perDay.toFixed(1)} a day` : `about ${Math.max(1, Math.round(perDay * 7))} a week`;
    const pill = (p) => el('b', null, pctStr(p));
    const usLine = `The U.S. average${state.m ? ' for ' + MONTHS_LONG[state.m - 1] : ''} is ${pctStr(nat[1] / nat[0])}.`;
    const apN = AP.get(state.a) ? AP.get(state.a).n : n;
    const small = apN < 3000;
    $('answer').classList.toggle('is-small', small);
    const kick = $('answer-kicker');
    kick.hidden = !small;
    kick.textContent = small ? `Small airport · ${fmtInt(apN)} departures in two years on the airlines that report to DOT` : '';

    // tiles
    const ok = n >= MIN_CELL;
    $('k-bad').textContent = ok ? pctStr(tot[1] / n) : '–';
    $('k-bad-sub').textContent = ok ? `U.S. average ${pctStr(nat[1] / nat[0])}` : `Under ${MIN_CELL} flights`;
    $('k-ot').textContent = ok ? pctStr(tot[3] / n) : '–';
    $('k-ot-sub').textContent = ok ? `Reached the gate less than 15 min after schedule. U.S. average ${pctStr(nat[3] / nat[0])}` : `Under ${MIN_CELL} flights`;
    $('k-canc').textContent = ok ? cancStr(tot[2] / n) : '–';
    $('k-canc-sub').textContent = ok ? `U.S. average ${cancStr(nat[2] / nat[0])}` : `Under ${MIN_CELL} flights`;
    $('k-n').textContent = fmtInt(n);
    $('k-n-sub').textContent = `${state.m ? `${MONTHS_LONG[state.m - 1]} ${MONTH_YEARS[state.m]}` : IDX.rangeLabel}, ${dayStr}`;
    $('kpis').classList.toggle('is-small', small);

    if (!ok) {
      main.textContent = `${who}${when}, there are too few flights to say: only ${fmtInt(n)} departure${n === 1 ? '' : 's'}.`;
      sub.textContent = `This page needs at least ${MIN_CELL} flights before it shows a rate.` +
        (state.al || state.m ? ' Try all airlines or any month.' : ' The airport may have little scheduled service from the airlines that report to DOT.');
      return;
    }
    const hours40 = HOUR_ORDER.filter((h) => hours[h][0] >= MIN_CELL);
    const minN = Math.max(MIN_CELL * 2.5, n * 0.02);
    const cand = HOUR_ORDER.filter((h) => hours[h][0] >= minN).map((h) => ({ h, n: hours[h][0], p: hours[h][1] / hours[h][0] }));
    const thin = HOUR_ORDER.filter((h) => hours[h][0] >= 100 && hours[h][0] < minN).map((h) => ({ h, n: hours[h][0], p: hours[h][1] / hours[h][0] }));
    if (cand.length >= 2) {
      const best = cand.reduce((a, b) => (b.p < a.p ? b : a));
      const worst = cand.reduce((a, b) => (b.p > a.p ? b : a));
      if (worst.p - best.p >= 0.03) {
        const art = (h) => (/^(8|11) /.test(hourStr(h)) ? 'an' : 'a');
        main.append(`${who}${when}, among its busier hours, ${art(best.h)} `, el('b', null, hourStr(best.h)), ' departure leaves 30+ min late or is canceled ',
          pill(best.p), ` of the time; ${art(worst.h)} `, el('b', null, hourStr(worst.h)), ' one, ', pill(worst.p), '.');
      } else {
        main.append(`${who}${when}, the hour makes little difference: flights leave 30+ min late or are canceled about `, pill(tot[1] / n), ' of the time.');
      }
      const rarer = thin.length ? thin.reduce((a, b) => (b.p > a.p ? b : a)) : null;
      const rarerLine = rarer && rarer.p > worst.p + 0.02
        ? ` A rarer hour was worse: ${hourStr(rarer.h)}, ${pctStr(rarer.p)} of ${fmtInt(rarer.n)} flights.` : '';
      sub.textContent = `Across all ${what}, ${pctStr(tot[1] / n)} left 30+ min late or were canceled. ${usLine} Hours with only a few flights are left out of the comparison.${rarerLine}` +
        (small ? ' With this few flights, read every number here as rough.' : '');
    } else {
      const k = hours40.length;
      const lead = k === 0 ? 'no single departure hour has' : k <= 3 ? `only ${k} departure hour${k === 1 ? ' has' : 's have'}` : 'no departure hour has enough';
      const need = k > 3 ? ` (${fmtInt(Math.ceil(minN))}+) flights to compare times of day` : ` ${MIN_CELL}+ flights`;
      main.append(`${who}${when}, ${lead}${need}; overall `, pill(tot[1] / n), ` of ${fmtInt(n)} departures left 30+ min late or were canceled.`);
      sub.textContent = `That is ${what}, ${dayStr}. ${usLine} With this few flights, read every number here as rough.`;
    }
  }

  // ── Heatmap ──────────────────────────────────────────────
  const heat = { cursor: null, layout: null };

  function renderLegend(ul, withFaded) {
    ul.replaceChildren();
    const li = el('li');
    const ramp = el('span', 'ramp');
    ramp.setAttribute('aria-label', 'Chance of a 30+ minute delay or cancellation: ' + BIN_LABELS.join(', '));
    BIN_SHORT.forEach((lab, b) => {
      const s = el('span');
      const i = el('i'); i.style.setProperty('--k', `var(--r${b})`);
      s.append(i, el('span', null, lab));
      ramp.append(s);
    });
    li.append(ramp);
    ul.append(li);
    const e = el('li', 'lg-empty');
    e.append(el('span', withFaded ? 'key key-empty' : 'key key-hollow'), document.createTextNode(withFaded ? `Under ${MIN_CELL} flights` : `Hollow: under ${MIN_CELL} flights`));
    ul.append(e);
    if (withFaded) {
      const f = el('li', 'lg-empty');
      f.append(el('span', 'key key-faded'), document.createTextNode('Hatched: fewer flights, read as rough'));
      ul.append(f);
    }
  }
  const renderHeatLegend = () => renderLegend($('heat-legend'), true);
  const renderMapLegend = () => renderLegend($('map-legend'), false);

  // Hatch overlay for rough cells: keeps the fill (and its meaning) and the label contrast.
  // One dark and one light diagonal line, so it shows on both dark and light bins.
  function addHatch(svg) {
    const id = 'hatch-' + svg.attr('id');
    const pat = svg.append('defs').append('pattern').attr('id', id).attr('width', 5).attr('height', 5)
      .attr('patternUnits', 'userSpaceOnUse').attr('patternTransform', 'rotate(45)');
    pat.append('line').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 5).attr('stroke', '#050506').attr('stroke-opacity', .5).attr('stroke-width', 1.2);
    pat.append('line').attr('x1', 2.5).attr('x2', 2.5).attr('y1', 0).attr('y2', 5).attr('stroke', '#fff').attr('stroke-opacity', .4).attr('stroke-width', 1);
    return `url(#${id})`;
  }

  // A cell is "rough" when it rests on under 150 flights or its likely range (95%) is wider than 20 points.
  const isRough = (t, days) => {
    if (t[0] < 150) return true;
    // Rough only when the likely range (95%) is wider than 20 points: wide enough to change the reading.
    const [lo, hi] = interval(t[1], t[0], days);
    return hi - lo > 0.2;
  };

  function renderHeat() {
    const chart = $('heat-chart');
    const svg = d3.select('#heat-svg');
    const W = chart.clientWidth;
    const hours = activeHours();
    const H = heatData(state.al);
    const small = W < 560;
    const labelW = small ? 50 : 60;
    const gap = small ? 6 : 10;
    const headH = 26;
    const cellH = small ? 22 : 26;
    const cols = 13;
    const cellW = Math.max(16, Math.min(84, Math.floor((W - labelW - gap) / cols)));
    const plotW = labelW + cellW * 12 + gap + cellW;
    const rowsH = hours.length * cellH;
    const totalH = headH + rowsH + gap + cellH + 4;
    svg.attr('width', plotW).attr('height', totalH);
    svg.selectAll('*').remove();
    const hatch = addHatch(svg);
    heat.layout = { labelW, gap, headH, cellH, cellW, hours, H, plotW };
    const colX = (j) => labelW + j * cellW + (j === 12 ? gap : 0);
    const rowY = (i) => headH + (i === hours.length ? rowsH + gap : i * cellH);
    const activeCol = state.m ? state.m - 1 : 12;
    const showText = cellW >= 40;

    // header
    const head = svg.append('g');
    for (let j = 0; j < 13; j++) {
      const t = j === 12 ? 'All' : (cellW < 36 ? MONTHS[j][0] : MONTHS[j]);
      head.append('text').attr('x', colX(j) + cellW / 2 - 1).attr('y', 16).attr('text-anchor', 'middle')
        .attr('class', j === activeCol ? 't-strong' : 't-label').text(t);
    }
    // row labels
    const lab = svg.append('g');
    hours.forEach((h, i) => {
      lab.append('text').attr('x', labelW - 8).attr('y', rowY(i) + cellH / 2 + 4).attr('text-anchor', 'end').text(hourStr(h));
    });
    lab.append('text').attr('x', labelW - 8).attr('y', rowY(hours.length) + cellH / 2 + 4).attr('text-anchor', 'end')
      .attr('class', 't-label').text('All');

    const cells = svg.append('g');
    const drawCell = (x, y, t, textOn, days) => {
      const n = t[0];
      if (n < MIN_CELL) {
        cells.append('circle').attr('class', 'empty-dot').attr('cx', x + (cellW - 2) / 2).attr('cy', y + (cellH - 2) / 2).attr('r', 1.6);
        return;
      }
      const p = t[1] / n, b = binOf(p);
      const rough = isRough(t, days);
      cells.append('rect').attr('class', 'r' + b).attr('x', x).attr('y', y).attr('width', cellW - 2).attr('height', cellH - 2).attr('rx', 3);
      if (rough) cells.append('rect').attr('class', 'hatch').attr('x', x).attr('y', y).attr('width', cellW - 2).attr('height', cellH - 2).attr('rx', 3).attr('fill', hatch);
      if (textOn) {
        cells.append('text').attr('class', 't-cell rt' + b).attr('x', x + (cellW - 2) / 2).attr('y', y + cellH / 2 + 4)
          .attr('text-anchor', 'middle').text(pctStr(p));
      }
    };
    hours.forEach((h, i) => {
      for (let j = 0; j < 12; j++) drawCell(colX(j), rowY(i), H.grid[j + 1][h], showText && j === activeCol, DAYS_BY_MONTH[j + 1]);
      drawCell(colX(12), rowY(i), H.hour[h], showText && activeCol === 12, DAYS_ALL);
    });
    for (let j = 0; j < 12; j++) drawCell(colX(j), rowY(hours.length), H.month[j + 1], showText, DAYS_BY_MONTH[j + 1]);
    drawCell(colX(12), rowY(hours.length), H.all, showText, DAYS_ALL);

    // selected-month outline
    svg.append('rect').attr('class', 'col-sel')
      .attr('x', colX(activeCol) - 2).attr('y', headH - 3)
      .attr('width', cellW + 2).attr('height', rowsH + gap + cellH + 3).attr('rx', 3);

    // cursor
    heat.cursorRect = svg.append('rect').attr('class', 'cursor').attr('rx', 4).style('display', 'none');
    if (heat.cursor) placeHeatCursor(false);

    const all = heatData('').hour;
    const hidden = HOUR_ORDER.filter((h) => all[h][0] > 0 && all[h][0] < MIN_CELL);
    const hiddenN = hidden.reduce((a, h) => a + all[h][0], 0);
    const note = $('heat-note');
    note.hidden = !hidden.length;
    note.textContent = hidden.length
      ? `Not shown as rows: ${hidden.length} departure hour${hidden.length === 1 ? '' : 's'} with fewer than ${MIN_CELL} flights in two years (${fmtInt(hiddenN)} flight${hiddenN === 1 ? '' : 's'} in all). They still count in the “All” row.`
      : '';
    renderHeatTable(hours, H);
  }

  function heatCellAt(px, py) {
    const L = heat.layout;
    if (!L) return null;
    const { labelW, gap, headH, cellH, cellW, hours } = L;
    let j;
    if (px >= labelW && px < labelW + cellW * 12) j = Math.floor((px - labelW) / cellW);
    else if (px >= labelW + cellW * 12 + gap && px < labelW + cellW * 13 + gap) j = 12;
    else return null;
    const rowsH = hours.length * cellH;
    let i;
    if (py >= headH && py < headH + rowsH) i = Math.floor((py - headH) / cellH);
    else if (py >= headH + rowsH + gap && py < headH + rowsH + gap + cellH) i = hours.length;
    else return null;
    return { i, j };
  }

  function heatCellInfo({ i, j }) {
    const L = heat.layout;
    const isAllRow = i === L.hours.length;
    const h = isAllRow ? null : L.hours[i];
    let t;
    if (isAllRow) t = j === 12 ? L.H.all : L.H.month[j + 1];
    else t = j === 12 ? L.H.hour[h] : L.H.grid[j + 1][h];
    const mLabel = j === 12 ? 'All months' : `${MONTHS_LONG[j]} ${MONTH_YEARS[j + 1]}`;
    const hLabel = isAllRow ? 'all departure hours' : `${hourRange(h)} departures`;
    const x = L.labelW + j * L.cellW + (j === 12 ? L.gap : 0) + L.cellW / 2;
    const y = L.headH + (isAllRow ? L.hours.length * L.cellH + L.gap : i * L.cellH);
    return { t, head: `${mLabel} · ${hLabel}`, x, y, h, j };
  }

  function showHeatTip(cell) {
    const info = heatCellInfo(cell);
    const days = info.j === 12 ? DAYS_ALL : DAYS_BY_MONTH[info.j + 1];
    const range = info.t[0] >= MIN_CELL ? interval(info.t[1], info.t[0], days) : null;
    const head = (state.al ? airlineName(state.al) + ' · ' : '') + info.head;
    showTip($('heat-tip'), $('heat-chart'), info.x, info.y, (tip) => tipStats(tip, head, info.t, { range }));
  }

  function placeHeatCursor(withTip = true) {
    const L = heat.layout;
    if (!L || !heat.cursor) return;
    heat.cursor.i = Math.min(heat.cursor.i, L.hours.length);
    const { i, j } = heat.cursor;
    const x = L.labelW + j * L.cellW + (j === 12 ? L.gap : 0);
    const y = L.headH + (i === L.hours.length ? L.hours.length * L.cellH + L.gap : i * L.cellH);
    heat.cursorRect.style('display', null).attr('x', x - 1).attr('y', y - 1).attr('width', L.cellW).attr('height', L.cellH);
    if (withTip) showHeatTip(heat.cursor);
  }

  function setupHeatEvents() {
    const chart = $('heat-chart');
    const svgEl = $('heat-svg');
    const pos = (e) => { const r = svgEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    chart.addEventListener('pointermove', (e) => {
      const c = heatCellAt(...pos(e));
      if (!c) { hideTip($('heat-tip')); return; }
      showHeatTip(c);
    });
    chart.addEventListener('pointerleave', () => { if (!heat.cursor || document.activeElement !== chart) hideTip($('heat-tip')); });
    // Mouse: a click picks the month. Touch: the first tap shows the cell, a second tap on it picks the month.
    let pointerType = 'mouse', lastTap = null;
    chart.addEventListener('pointerdown', (e) => { pointerType = e.pointerType || 'mouse'; });
    chart.addEventListener('click', (e) => {
      const c = heatCellAt(...pos(e));
      if (!c) return;
      if (pointerType === 'touch' && !(lastTap && lastTap.i === c.i && lastTap.j === c.j)) {
        lastTap = c;
        showHeatTip(c);
        return;
      }
      lastTap = null;
      pickHeatMonth(c.j);
      showHeatTip(c);
    });
    chart.addEventListener('focus', () => {
      if (!heat.cursor) heat.cursor = { i: 0, j: state.m ? state.m - 1 : 12 };
      placeHeatCursor();
    });
    chart.addEventListener('blur', () => { hideTip($('heat-tip')); if (heat.cursorRect) heat.cursorRect.style('display', 'none'); });
    chart.addEventListener('keydown', (e) => {
      const L = heat.layout;
      if (!L || !heat.cursor) return;
      const c = heat.cursor;
      const maxI = L.hours.length;
      let used = true;
      if (e.key === 'ArrowRight') c.j = Math.min(12, c.j + 1);
      else if (e.key === 'ArrowLeft') c.j = Math.max(0, c.j - 1);
      else if (e.key === 'ArrowDown') c.i = Math.min(maxI, c.i + 1);
      else if (e.key === 'ArrowUp') c.i = Math.max(0, c.i - 1);
      else if (e.key === 'Home') c.j = 0;
      else if (e.key === 'End') c.j = 12;
      else if (e.key === 'Enter' || e.key === ' ') pickHeatMonth(c.j);
      else if (e.key === 'Escape') { hideTip($('heat-tip')); used = false; }
      else used = false;
      if (used) { e.preventDefault(); placeHeatCursor(); }
    });
  }

  function pickHeatMonth(j) {
    const m = j === 12 ? 0 : j + 1;
    setState({ m: state.m === m ? 0 : m });
  }

  function renderHeatTable(hours, H) {
    const table = $('heat-table');
    const thead = table.querySelector('thead'), tbody = table.querySelector('tbody');
    thead.replaceChildren(); tbody.replaceChildren();
    const hr = el('tr');
    hr.append(el('th', null, 'Departure hour'));
    MONTHS.forEach((m) => { const th = el('th', null, m); th.scope = 'col'; hr.append(th); });
    const thA = el('th', null, 'All'); thA.scope = 'col'; hr.append(thA);
    thead.append(hr);
    const cell = (t) => {
      const td = el('td');
      if (t[0] < MIN_CELL) { td.textContent = t[0] ? `– (${t[0]})` : '–'; td.className = 'few'; }
      else td.textContent = `${pctStr(t[1] / t[0])} (${fmtK(t[0])})`;
      return td;
    };
    const rows = hours.map((h) => [hourStr(h), (j) => (j === 12 ? H.hour[h] : H.grid[j + 1][h])]);
    rows.push(['All hours', (j) => (j === 12 ? H.all : H.month[j + 1])]);
    rows.forEach(([label, get]) => {
      const tr = el('tr');
      const th = el('th', null, label); th.scope = 'row'; tr.append(th);
      for (let j = 0; j < 13; j++) tr.append(cell(get(j)));
      tbody.append(tr);
    });
  }

  // ── Dot + range rows (airlines) ──────────────────────────
  function drawDotRows(svgSel, chart, tip, rows, opts) {
    const W = chart.clientWidth;
    const small = W < 420;
    const rowH = 46;
    const top = 28;
    const labelW = Math.min(small ? 124 : 160, Math.round(W * 0.38));
    const valW = 48;
    const x0 = labelW + 8, x1 = Math.max(x0 + 60, W - valW);
    const shown = rows.filter((r) => r.n >= MIN_CELL);
    const few = rows.filter((r) => r.n > 0 && r.n < MIN_CELL);
    const maxHi = Math.max(0.1, opts.ref || 0, ...shown.map((r) => r.hi));
    const xMax = Math.min(1, Math.ceil((maxHi * 1.05) / 0.05) * 0.05);
    const x = d3.scaleLinear().domain([0, xMax]).range([x0, x1]);
    const hasRef = opts.ref != null && isFinite(opts.ref);
    const H = top + shown.length * rowH + (hasRef ? 20 : 6);
    const svg = svgSel;
    // keep keyboard focus on the same airline when the chart redraws
    const act = document.activeElement;
    const refocus = act && svg.node().contains(act) ? act.getAttribute('data-code') : null;
    svg.attr('width', W).attr('height', Math.max(H, 40));
    svg.selectAll('*').remove();
    if (!shown.length) {
      svg.attr('height', 30);
      svg.append('text').attr('x', 0).attr('y', 18).attr('class', 't-label').text(opts.emptyText || 'Too few flights to compare.');
      return few;
    }
    const step = [0.05, 0.1, 0.2, 0.25].find((st) => x(st) - x(0) >= 42) || 0.25;
    const ticks = d3.range(0, xMax + 1e-9, step);
    const g = svg.append('g');
    ticks.forEach((t) => {
      g.append('line').attr('class', 'grid').attr('x1', x(t)).attr('x2', x(t)).attr('y1', top - 6).attr('y2', H - (hasRef ? 16 : 4));
      g.append('text').attr('x', x(t)).attr('y', 14).attr('text-anchor', 'middle').text(Math.round(t * 100) + '%');
    });
    if (hasRef) {
      g.append('line').attr('class', 'ref').attr('x1', x(opts.ref)).attr('x2', x(opts.ref)).attr('y1', top - 6).attr('y2', H - 16);
    }
    shown.forEach((r, i) => {
      const y = top + i * rowH;
      const cy = y + rowH / 2;
      const row = svg.append('g').attr('class', 'row' + (r.sel ? ' is-sel' : '') + (opts.anySel && !r.sel ? ' is-dim' : ''))
        .attr('tabindex', 0).attr('role', 'button').attr('aria-pressed', r.sel ? 'true' : 'false').attr('data-code', r.code)
        .attr('aria-label', `${r.name}: ${pctStr(r.p)} of ${fmtInt(r.n)} flights left 30+ minutes late or were canceled, likely range ${pctStr(r.lo)} to ${pctStr(r.hi)}. ${r.sel ? 'Press to show all airlines.' : 'Press to filter by this airline.'}`);
      row.append('rect').attr('class', 'row-bg').attr('x', -6).attr('y', y + 1).attr('width', W + 6).attr('height', rowH - 2).attr('rx', 8);
      row.append('text').attr('class', 't-ink').attr('x', 0).attr('y', cy - 2).style('font-size', '15px').style('font-weight', r.sel ? 700 : 500).text(r.name);
      row.append('text').attr('x', 0).attr('y', cy + 15).text(`${fmtInt(r.n)} flights`);
      row.append('line').attr('class', 'whisker').attr('x1', x(r.lo)).attr('x2', x(r.hi)).attr('y1', cy).attr('y2', cy);
      row.append('circle').attr('class', 'dot').attr('cx', x(r.p)).attr('cy', cy).attr('r', 5.5);
      row.append('text').attr('class', 't-strong').attr('x', W).attr('y', cy + 4).attr('text-anchor', 'end').style('font-size', '15px').text(pctStr(r.p));
      row.append('rect').attr('class', 'row-hit').attr('x', -6).attr('y', y).attr('width', W + 6).attr('height', rowH);
      const node = row.node();
      const show = () => showTip(tip, chart, x(r.p), y + 8, (t) => tipStats(t, `${r.name}${opts.tipHead ? ' · ' + opts.tipHead : ''}`, [r.n, r.k, r.canc, r.ot], { range: [r.lo, r.hi], when: whenStr(state.m) }), y + rowH);
      node.addEventListener('pointerenter', show);
      node.addEventListener('pointerleave', () => hideTip(tip));
      node.addEventListener('focus', show);
      node.addEventListener('blur', () => hideTip(tip));
      node.addEventListener('click', () => opts.onPick(r.code));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onPick(r.code); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const sib = [...svg.node().querySelectorAll('.row')];
          const k = sib.indexOf(node) + (e.key === 'ArrowDown' ? 1 : -1);
          if (sib[k]) sib[k].focus();
        }
      });
    });
    if (refocus) {
      const again = svg.node().querySelector(`.row[data-code="${refocus}"]`);
      if (again) again.focus({ preventScroll: true });
    }
    if (hasRef) {
      const rx = x(opts.ref);
      const anchor = rx > x1 - 40 ? 'end' : rx < x0 + 40 ? 'start' : 'middle';
      svg.append('text').attr('class', 't-label').attr('x', rx).attr('y', H - 3).attr('text-anchor', anchor)
        .text(`${opts.refLabel} ${pctStr(opts.ref)}`);
    }
    return few;
  }

  function airlineRows(totals, sel, days) {
    return S.al.map((code, i) => {
      const [n, k, canc, ot] = totals[i];
      const [lo, hi] = interval(k, n, days);
      return { code, name: airlineName(code), n, k, canc, ot, p: n ? k / n : NaN, lo, hi, sel: code === sel };
    }).filter((r) => r.n > 0).sort((a, b) => {
      const fa = a.n < MIN_CELL, fb = b.n < MIN_CELL;
      if (fa !== fb) return fa ? 1 : -1;
      return fa ? b.n - a.n : a.p - b.p;
    });
  }

  function renderAirlines() {
    const totals = airlineData(state.m);
    const rows = airlineRows(totals, state.al, daysFor(state.m));
    const all = totals.reduce((a, t) => a.map((v, j) => v + t[j]), [0, 0, 0, 0]);
    $('airlines-title').textContent = `Airlines at ${state.a}`;
    $('airlines-sub').textContent = `Chance a flight leaves 30+ minutes late or is canceled${state.m ? ' in ' + MONTHS_LONG[state.m - 1] : ''}. The short line through each dot is its likely range; the dashed line is the rate for all airlines here.`;
    const few = drawDotRows(d3.select('#airlines-svg'), $('airlines-chart'), $('airlines-tip'), rows, {
      ref: all[0] ? all[1] / all[0] : NaN, refLabel: 'All airlines', anySel: !!state.al,
      onPick: (code) => setState({ al: state.al === code ? '' : code }),
    });
    const help = $('airlines-help');
    help.textContent = 'Click an airline to filter the page by it. The range is wider when there are fewer flights.' +
      (few.length ? ` Too few flights to show: ${few.map((r) => `${r.name} (${r.n})`).join(', ')}.` : '');
    // table
    const tb = $('airlines-table').querySelector('tbody');
    tb.replaceChildren();
    rows.forEach((r) => {
      const tr = el('tr'); if (r.sel) tr.className = 'is-sel';
      const th = el('th', null, r.name); th.scope = 'row'; tr.append(th);
      tr.append(el('td', null, fmtInt(r.n)));
      const ok = r.n >= MIN_CELL;
      tr.append(el('td', ok ? null : 'few', ok ? pctStr(r.p) : '–'));
      tr.append(el('td', ok ? null : 'few', ok ? `${pctStr(r.lo)}–${pctStr(r.hi)}` : '–'));
      tr.append(el('td', ok ? null : 'few', ok ? pctStr(r.ot / r.n) : '–'));
      tr.append(el('td', ok ? null : 'few', ok ? cancStr(r.canc / r.n) : '–'));
      tb.append(tr);
    });
  }

  // ── Delay causes by hour ─────────────────────────────────
  const causes = { idx: -1, layout: null };

  function renderCausesLegend() {
    const ul = $('causes-legend');
    ul.replaceChildren();
    CAUSES.forEach((c) => {
      const li = el('li');
      const k = el('span', 'key key-cell'); k.style.setProperty('--k', `var(--c-${c.key})`);
      li.append(k, document.createTextNode(c.label));
      ul.append(li);
    });
  }

  const roundTop = (x, y, w, h, r) => {
    r = Math.min(r, w / 2, h);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  };

  function renderCauses() {
    const chart = $('causes-chart');
    const svg = d3.select('#causes-svg');
    const W = chart.clientWidth;
    const hours = activeHours();
    const data = hourData(state.al, state.m);
    const cols = hours.map((h) => {
      const t = data[h];
      const n = t[0];
      const mins = CAUSES.map((c) => (n ? t[c.col - 3] / n : 0));
      return { h, n, t, mins, total: mins.reduce((a, b) => a + b, 0) };
    });
    const shown = cols.filter((c) => c.n >= MIN_CELL);
    const left = 40, right = 6, top = 22, bottom = 28;
    const plotH = W < 420 ? 170 : 200;
    const Hh = top + plotH + bottom;
    svg.attr('width', W).attr('height', Hh);
    svg.selectAll('*').remove();
    const band = (W - left - right) / Math.max(1, cols.length);
    const barW = Math.max(4, Math.min(24, band * 0.72));
    const maxT = Math.max(5, ...shown.map((c) => c.total));
    const y = d3.scaleLinear().domain([0, maxT]).nice(4).range([top + plotH, top]);
    causes.layout = { cols, band, left, top, plotH, y, barW };
    const g = svg.append('g');
    y.ticks(4).forEach((t) => {
      g.append('line').attr('class', 'grid').attr('x1', left).attr('x2', W - right).attr('y1', y(t)).attr('y2', y(t));
      g.append('text').attr('x', left - 6).attr('y', y(t) + 4).attr('text-anchor', 'end').text(t);
    });
    g.append('text').attr('x', 0).attr('y', 12).attr('class', 't-label').text('min per flight');
    g.append('line').attr('class', 'axis').attr('x1', left).attr('x2', W - right).attr('y1', top + plotH + 0.5).attr('y2', top + plotH + 0.5);
    causes.hot = g.append('rect').attr('class', 'col-hot').attr('y', top - 4).attr('height', plotH + 4).attr('rx', 6).style('display', 'none');
    const labelEvery = band < 18 ? 3 : band < 30 ? 2 : 1;
    const hatchC = addHatch(svg);
    const bars = svg.append('g');
    let anyThin = false;
    cols.forEach((c, i) => {
      const cx = left + band * i + band / 2;
      if (i % labelEvery === 0) {
        svg.append('text').attr('x', cx).attr('y', top + plotH + 19).attr('text-anchor', 'middle').text(band * labelEvery < 48 ? hourShort(c.h) : hourStr(c.h));
      }
      if (c.n < MIN_CELL) {
        bars.append('circle').attr('class', 'empty-dot').attr('cx', cx).attr('cy', top + plotH - 4).attr('r', 1.6);
        return;
      }
      const thinCol = c.n < 1000;
      if (thinCol) anyThin = true;
      let acc = 0;
      const segs = c.mins.map((v, k) => ({ v, k })).filter((s) => s.v > 0);
      segs.forEach((s, si) => {
        const y0 = y(acc), y1 = y(acc + s.v);
        acc += s.v;
        let h = y0 - y1;
        const isTop = si === segs.length - 1;
        const gapPx = si > 0 ? 2 : 0;           // surface gap below every segment but the first
        h -= gapPx;
        if (h <= 0.4) return;
        const x = cx - barW / 2;
        if (isTop) bars.append('path').attr('class', 'seg').attr('d', roundTop(x, y1, barW, h, 4)).style('fill', `var(--c-${CAUSES[s.k].key})`);
        else bars.append('rect').attr('class', 'seg').attr('x', x).attr('y', y1).attr('width', barW).attr('height', h).style('fill', `var(--c-${CAUSES[s.k].key})`);
      });
      if (thinCol && acc > 0) bars.append('path').attr('class', 'hatch').attr('d', roundTop(cx - barW / 2, y(acc), barW, y(0) - y(acc), 4)).attr('fill', hatchC);
    });
    if (!shown.length) {
      svg.append('text').attr('class', 't-label').attr('x', left + 8).attr('y', top + plotH / 2).text(`No departure hour has ${MIN_CELL}+ flights here.`);
    }
    if (causes.idx >= cols.length) causes.idx = -1;
    $('causes-sub').textContent = `Minutes of arrival delay per scheduled flight, by the cause the airline reported, for each departure hour${state.al ? ' on ' + airlineName(state.al) : ''}${state.m ? ' in ' + MONTHS_LONG[state.m - 1] : ''}.${anyThin ? ' Hatched columns have under 1,000 flights; read them as rough.' : ''}`;
    renderCausesTable(cols);
  }

  function showCausesTip(i) {
    const L = causes.layout;
    if (!L || i < 0 || i >= L.cols.length) return;
    const c = L.cols[i];
    const cx = L.left + L.band * i + L.band / 2;
    causes.hot.style('display', null).attr('x', L.left + L.band * i + 1).attr('width', Math.max(2, L.band - 2));
    showTip($('causes-tip'), $('causes-chart'), cx, L.y(c.total) - 4, (tip) => {
      tip.append(el('div', 'tt-head', `${hourRange(c.h)} departures${state.al ? ' · ' + airlineName(state.al) : ''}`));
      if (c.n < MIN_CELL) {
        tip.append(el('div', 'tt-val', `Only ${fmtInt(c.n)} flights`));
        tip.append(el('div', 'tt-note', `Too few to show (under ${MIN_CELL}).`));
        return;
      }
      const big = el('div');
      big.append(el('span', 'tt-big', c.total.toFixed(1)), document.createTextNode(' min of delay per flight'));
      tip.append(big);
      CAUSES.map((cz, k) => ({ cz, v: c.mins[k] })).reverse().forEach(({ cz, v }) => {
        const r = el('div', 'tt-row');
        const k = el('span', 'key key-line'); k.style.setProperty('--k', `var(--c-${cz.key})`);
        r.append(k, el('span', 'tt-val', v.toFixed(1)), document.createTextNode(' ' + cz.label));
        tip.append(r);
      });
      tip.append(el('div', 'tt-note', `${fmtInt(c.n)} scheduled flights. ${pctStr(c.t[1] / c.n)} left 30+ min late or were canceled.`));
    });
  }

  function setupCausesEvents() {
    const chart = $('causes-chart');
    const svgEl = $('causes-svg');
    const idxAt = (e) => {
      const L = causes.layout; if (!L) return -1;
      const r = svgEl.getBoundingClientRect();
      const i = Math.floor((e.clientX - r.left - L.left) / L.band);
      return i >= 0 && i < L.cols.length ? i : -1;
    };
    chart.addEventListener('pointermove', (e) => {
      const i = idxAt(e);
      if (i < 0) { hideTip($('causes-tip')); causes.hot && causes.hot.style('display', 'none'); return; }
      showCausesTip(i);
    });
    chart.addEventListener('pointerleave', () => { hideTip($('causes-tip')); causes.hot && causes.hot.style('display', 'none'); });
    chart.addEventListener('focus', () => { if (causes.idx < 0) causes.idx = 0; showCausesTip(causes.idx); });
    chart.addEventListener('blur', () => { hideTip($('causes-tip')); causes.hot && causes.hot.style('display', 'none'); });
    chart.addEventListener('keydown', (e) => {
      const L = causes.layout; if (!L) return;
      if (e.key === 'ArrowRight') causes.idx = Math.min(L.cols.length - 1, causes.idx + 1);
      else if (e.key === 'ArrowLeft') causes.idx = Math.max(0, causes.idx - 1);
      else if (e.key === 'Home') causes.idx = 0;
      else if (e.key === 'End') causes.idx = L.cols.length - 1;
      else return;
      e.preventDefault();
      showCausesTip(causes.idx);
    });
  }

  function renderCausesTable(cols) {
    const table = $('causes-table');
    const thead = table.querySelector('thead'), tbody = table.querySelector('tbody');
    thead.replaceChildren(); tbody.replaceChildren();
    const hr = el('tr');
    ['Departure hour', 'Flights', ...CAUSES.map((c) => c.label), 'Total min per flight'].forEach((t) => { const th = el('th', null, t); th.scope = 'col'; hr.append(th); });
    thead.append(hr);
    cols.forEach((c) => {
      const tr = el('tr');
      const th = el('th', null, hourStr(c.h)); th.scope = 'row'; tr.append(th);
      tr.append(el('td', null, fmtInt(c.n)));
      const ok = c.n >= MIN_CELL;
      c.mins.forEach((v) => tr.append(el('td', ok ? null : 'few', ok ? v.toFixed(1) : '–')));
      tr.append(el('td', ok ? null : 'few', ok ? c.total.toFixed(1) : '–'));
      tbody.append(tr);
    });
  }

  // ── Map + routes ─────────────────────────────────────────
  const map = { pts: [], delaunay: null, hover: -1, order: [] };

  // One shared promise, so boot() and renderMap() never download the file twice.
  const loadBasemap = () => (BASEMAP_P ||= fetch(`data/us-states.json?v=${DATA_V}`).then((r) => r.json()).then((topo) => {
      const fc = topojson.feature(topo, topo.objects.states);
      const islands = new Set(['72', '78']);
      BASEMAP = {
        main: { type: 'FeatureCollection', features: fc.features.filter((f) => !islands.has(f.id)) },
        islands: { type: 'FeatureCollection', features: fc.features.filter((f) => islands.has(f.id)) },
      };
      return BASEMAP;
    }).catch((e) => { BASEMAP_P = null; throw e; }));

  const inIslands = (lon, lat) => lon > -68.6 && lon < -64.2 && lat > 17.4 && lat < 18.9;

  function renderMap() {
    const chart = $('map-chart');
    const svg = d3.select('#map-svg');
    const W = chart.clientWidth;
    const Hh = Math.round(W / 1.6);
    svg.attr('width', W).attr('height', Hh);
    svg.selectAll('*').remove();
    if (!BASEMAP) { loadBasemap().then(() => renderMap()).catch(() => {}); return; }
    const pad = 6;
    const proj = d3.geoAlbersUsa().fitExtent([[pad, pad], [W - pad, Hh - pad]], BASEMAP.main);
    const path = d3.geoPath(proj);
    // Puerto Rico and the U.S. Virgin Islands sit in an inset over the Gulf of Mexico
    const insW = Math.round(W * 0.15), insH = Math.round(insW * 0.5);
    const insX = Math.round(W * 0.585), insY = Hh - insH - 4;
    const proj2 = d3.geoMercator().fitExtent([[insX + 4, insY + 4], [insX + insW - 4, insY + insH - 4]], BASEMAP.islands);
    const path2 = d3.geoPath(proj2);
    const project = (lon, lat) => {
      const p = proj([lon, lat]);
      if (p) return p;
      if (inIslands(lon, lat)) return proj2([lon, lat]);
      return null;
    };
    svg.append('g').selectAll('path').data(BASEMAP.main.features).join('path').attr('class', 'land').attr('d', path);
    svg.append('rect').attr('class', 'inset-box').attr('x', insX).attr('y', insY).attr('width', insW).attr('height', insH).attr('rx', 6);
    svg.append('g').selectAll('path').data(BASEMAP.islands.features).join('path').attr('class', 'land').attr('d', path2);
    svg.append('text').attr('x', insX + 2).attr('y', insY - 6).text(W < 600 ? 'PR · USVI' : 'Puerto Rico · USVI');

    const o = AP.get(state.a);
    const op = o ? project(o.lon, o.lat) : null;
    const dd = destData(state.al, state.m);
    const maxN = Math.max(1, ...dd.map((d) => d.t[0]));
    const rScale = d3.scaleSqrt().domain([0, maxN]).range(W < 500 ? [2, 8.5] : [2.5, 12]);
    const pts = [];
    const off = [];
    S.d.forEach((code, i) => {
      const t = dd[i].t;
      if (!t[0]) return;
      const a = AP.get(code);
      const p = a ? project(a.lon, a.lat) : null;
      if (!p) { off.push({ code, t }); return; }
      pts.push({ i, code, x: p[0], y: p[1], t, r: rScale(t[0]), al: dd[i].al });
    });
    // arcs
    const arcs = svg.append('g');
    if (op) {
      pts.forEach((p) => {
        const dx = p.x - op[0], dy = p.y - op[1];
        const dist = Math.hypot(dx, dy);
        if (dist < 2) return;
        const mx = (op[0] + p.x) / 2, my = (op[1] + p.y) / 2;
        const k = 0.16 * dist;
        const nx = -dy / dist, ny = dx / dist;
        const s = ny < 0 ? 1 : -1;  // bow upward
        p.arc = `M${op[0]},${op[1]}Q${mx + nx * k * s},${my + ny * k * s} ${p.x},${p.y}`;
        arcs.append('path').attr('class', 'arc' + (p.code === state.d ? ' is-sel' : '')).attr('d', p.arc);
      });
    }
    // dots: big first so small ones stay on top
    const dots = svg.append('g');
    [...pts].sort((a, b) => b.t[0] - a.t[0]).forEach((p) => {
      const few = p.t[0] < MIN_CELL;
      const c = dots.append('circle').attr('cx', p.x).attr('cy', p.y).attr('r', few ? Math.max(2.2, p.r) : p.r);
      if (few) c.attr('class', 'dest few');
      else {
        const b = binOf(p.t[1] / p.t[0]);
        c.attr('class', 'dest r' + b).style('stroke', `var(--r${Math.min(6, b + 3)})`);
      }
    });
    // origin + selected
    const top = svg.append('g');
    const sel = pts.find((p) => p.code === state.d);
    if (sel) top.append('circle').attr('class', 'sel-ring').attr('cx', sel.x).attr('cy', sel.y).attr('r', Math.max(sel.r, 3) + 3.5);
    if (op) {
      top.append('circle').attr('class', 'origin').attr('cx', op[0]).attr('cy', op[1]).attr('r', 5.5);
      top.append('text').attr('class', 'map-label halo').attr('x', op[0] + 9).attr('y', op[1] + 4).text(state.a);
    }
    if (sel) {
      const right = sel.x < W - 50;
      top.append('text').attr('class', 'map-label halo').attr('x', sel.x + (right ? 1 : -1) * (Math.max(sel.r, 3) + 7)).attr('y', sel.y + 4)
        .attr('text-anchor', right ? 'start' : 'end').text(sel.code);
    }
    map.hoverRing = top.append('circle').attr('class', 'hover-ring').style('display', 'none');
    map.pts = pts;
    map.delaunay = pts.length ? d3.Delaunay.from(pts, (p) => p.x, (p) => p.y) : null;
    map.order = [...pts].sort((a, b) => b.t[0] - a.t[0]);
    const offEl = $('map-off');
    if (off.length) {
      offEl.hidden = false;
      offEl.textContent = 'Not on the map: ' + off.map((d) => `${d.code} ${cityShort(d.code)} (${d.t[0] >= MIN_CELL ? pctStr(d.t[1] / d.t[0]) : fmtInt(d.t[0]) + ' flights'})`).join(', ') + '.';
    } else offEl.hidden = true;
    $('routes-title').textContent = `Nonstop from ${state.a}`;
    $('routes-sub').textContent = `${pts.length + off.length} destinations${state.al ? ' on ' + airlineName(state.al) : ''}${state.m ? ' in ' + MONTHS_LONG[state.m - 1] : ''}. Each dot is colored by the chance a flight there leaves 30+ minutes late or is canceled; bigger dots have more flights. Hollow dots have fewer than ${MIN_CELL}.`;
    renderDestTable(dd);
  }

  function mapTip(p) {
    map.hoverRing.style('display', null).attr('cx', p.x).attr('cy', p.y).attr('r', Math.max(p.r, 3) + 3);
    showTip($('map-tip'), $('map-chart'), p.x, p.y - p.r, (tip) => {
      tipStats(tip, `${state.a} → ${p.code} · ${apCity(p.code)}`, p.t, { when: whenStr(state.m) });
      const names = [...p.al].map((ai) => airlineName(S.al[ai]));
      if (names.length) tip.append(el('div', 'tt-note', names.join(', ')));
    });
  }
  function mapUnhover() { hideTip($('map-tip')); if (map.hoverRing) map.hoverRing.style('display', 'none'); }

  function setupMapEvents() {
    const chart = $('map-chart');
    const svgEl = $('map-svg');
    const nearest = (e) => {
      if (!map.delaunay) return null;
      const r = svgEl.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const i = map.delaunay.find(x, y);
      const p = map.pts[i];
      if (!p) return null;
      const reach = Math.max(18, p.r + 10);
      return Math.hypot(p.x - x, p.y - y) <= reach ? p : null;
    };
    chart.addEventListener('pointermove', (e) => { const p = nearest(e); if (p) mapTip(p); else mapUnhover(); });
    chart.addEventListener('pointerleave', mapUnhover);
    chart.addEventListener('click', (e) => { const p = nearest(e); if (p) { setState({ d: p.code }); } });
    chart.addEventListener('focus', () => {
      if (!map.order.length) return;
      let k = map.order.findIndex((p) => p.code === state.d);
      map.hover = k < 0 ? 0 : k;
      mapTip(map.order[map.hover]);
    });
    chart.addEventListener('blur', mapUnhover);
    chart.addEventListener('keydown', (e) => {
      if (!map.order.length) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') map.hover = (map.hover + 1) % map.order.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') map.hover = (map.hover - 1 + map.order.length) % map.order.length;
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const p = map.order[map.hover]; if (p) setState({ d: p.code }); return; }
      else if (e.key === 'Escape') { mapUnhover(); return; }
      else return;
      e.preventDefault();
      mapTip(map.order[map.hover]);
    });
  }

  function renderDestSelect() {
    const sel = $('dest-select');
    const dd = destData('', 0);
    sel.replaceChildren();
    S.d.forEach((code, i) => {
      const o = el('option', null, `${code} · ${apCity(code) || apName(code)} (${fmtK(dd[i].t[0])} flights)`);
      o.value = code;
      sel.append(o);
    });
    sel.value = state.d;
  }

  function renderDestTable(dd) {
    const tb = $('dest-table').querySelector('tbody');
    tb.replaceChildren();
    const rows = S.d.map((code, i) => ({ code, ...dd[i] })).filter((r) => r.t[0] > 0).sort((a, b) => b.t[0] - a.t[0]);
    rows.forEach((r) => {
      const [n, k, canc, ot] = r.t;
      const tr = el('tr'); if (r.code === state.d) tr.className = 'is-sel';
      const th = el('th', null, `${r.code} · ${apCity(r.code)}`); th.scope = 'row'; tr.append(th);
      tr.append(el('td', null, fmtInt(n)));
      const ok = n >= MIN_CELL;
      tr.append(el('td', ok ? null : 'few', ok ? pctStr(k / n) : '–'));
      tr.append(el('td', ok ? null : 'few', ok ? pctStr(ot / n) : '–'));
      tr.append(el('td', ok ? null : 'few', ok ? cancStr(canc / n) : '–'));
      tr.append(el('td', null, [...r.al].map((ai) => airlineName(S.al[ai])).join(', ')));
      tb.append(tr);
    });
  }

  const routeHoursState = { idx: -1, layout: null };

  function renderRoute() {
    const di = S.d.indexOf(state.d);
    const title = $('route-title'), lead = $('route-lead');
    if (di < 0) { title.textContent = ''; lead.textContent = 'Pick a destination.'; return; }
    $('route-kicker').textContent = 'Nonstop route';
    title.textContent = `${state.a} → ${state.d} · ${cityShort(state.d)}`;
    const ra = routeAirlines(di, state.m);
    const tot = ra.reduce((a, t) => a.map((v, j) => v + t[j]), [0, 0, 0, 0]);
    const selAi = aiOf(state.al);
    const shownT = state.al ? (selAi >= 0 ? ra[selAi] : [0, 0, 0, 0]) : tot;
    lead.replaceChildren();
    const scope = state.m ? `in ${MONTHS_LONG[state.m - 1]} (${MONTH_YEARS[state.m]})` : `from ${IDX.rangeLabel}`;
    if (shownT[0] >= MIN_CELL) {
      lead.append(`${state.al ? airlineName(state.al) + ': ' : ''}`, el('b', null, fmtInt(shownT[0])), ` flights ${scope}. `,
        el('b', null, pctStr(shownT[1] / shownT[0])), ' left 30+ minutes late or were canceled; ',
        el('b', null, cancStr(shownT[2] / shownT[0])), ' were canceled.');
    } else {
      lead.textContent = `${state.al ? airlineName(state.al) + ' has' : 'There are'} only ${fmtInt(shownT[0])} flights on this route ${scope}, too few to give a rate.`;
    }
    const rows = airlineRows(ra, state.al, daysFor(state.m));
    drawDotRows(d3.select('#route-airlines-svg'), $('route-airlines-chart'), $('route-airlines-tip'), rows, {
      ref: tot[0] >= MIN_CELL && rows.filter((r) => r.n >= MIN_CELL).length > 1 ? tot[1] / tot[0] : null, refLabel: 'All airlines', anySel: !!state.al,
      tipHead: `${state.a} → ${state.d}`,
      emptyText: 'Too few flights on this route to compare airlines.',
      onPick: (code) => setState({ al: state.al === code ? '' : code }),
    });
    renderRouteHours(di);
    renderRouteTable(di, rows);
  }

  function renderRouteHours(di) {
    const chart = $('route-hours-chart');
    const svg = d3.select('#route-hours-svg');
    const W = chart.clientWidth;
    const rh = routeHours(di, state.al);
    const hours = HOUR_ORDER.filter((h) => rh[h][0] > 0);
    $('route-hours-note').textContent = `all months${state.al ? ', ' + airlineName(state.al) : ''}`;
    svg.selectAll('*').remove();
    if (!hours.length) { svg.attr('width', W).attr('height', 24); svg.append('text').attr('y', 16).attr('class', 't-label').text('No flights.'); routeHoursState.layout = null; return; }
    const cellW = Math.max(14, Math.min(40, Math.floor(W / hours.length)));
    const cellH = 28;
    svg.attr('width', cellW * hours.length).attr('height', cellH + 22);
    const hatchR = addHatch(svg);
    const g = svg.append('g');
    const labelEvery = cellW < 16 ? 3 : cellW < 28 ? 2 : 1;
    hours.forEach((h, i) => {
      const [n, k] = rh[h];
      const x = i * cellW;
      if (n < MIN_CELL) g.append('circle').attr('class', 'empty-dot').attr('cx', x + (cellW - 2) / 2).attr('cy', (cellH - 2) / 2).attr('r', 1.6);
      else {
        const b = binOf(k / n);
        g.append('rect').attr('class', 'r' + b).attr('x', x).attr('y', 0).attr('width', cellW - 2).attr('height', cellH - 2).attr('rx', 3);
        if (isRough([n, k], DAYS_ALL)) g.append('rect').attr('class', 'hatch').attr('x', x).attr('y', 0).attr('width', cellW - 2).attr('height', cellH - 2).attr('rx', 3).attr('fill', hatchR);
      }
      if (i % labelEvery === 0) g.append('text').attr('x', x + (cellW - 2) / 2).attr('y', cellH + 16).attr('text-anchor', 'middle').text(hourShort(h));
    });
    routeHoursState.layout = { hours, rh, cellW, cellH, cursor: g.append('rect').attr('class', 'cursor').attr('rx', 4).style('display', 'none') };
    if (routeHoursState.idx >= hours.length) routeHoursState.idx = -1;
  }

  function showRouteHourTip(i) {
    const L = routeHoursState.layout; if (!L || i < 0) return;
    const h = L.hours[i]; const [n, k] = L.rh[h];
    L.cursor.style('display', null).attr('x', i * L.cellW - 1).attr('y', -1).attr('width', L.cellW).attr('height', L.cellH);
    showTip($('route-hours-tip'), $('route-hours-chart'), i * L.cellW + L.cellW / 2, 0, (tip) => {
      tipStats(tip, `${state.a} → ${state.d} · ${hourRange(h)}${state.al ? ' · ' + airlineName(state.al) : ''}`, [n, k, null, null], { when: 'all months' });
    });
  }

  function setupRouteHoursEvents() {
    const chart = $('route-hours-chart');
    const svgEl = $('route-hours-svg');
    const idxAt = (e) => {
      const L = routeHoursState.layout; if (!L) return -1;
      const r = svgEl.getBoundingClientRect();
      const i = Math.floor((e.clientX - r.left) / L.cellW);
      return i >= 0 && i < L.hours.length && e.clientY - r.top < L.cellH + 20 ? i : -1;
    };
    const off = () => { hideTip($('route-hours-tip')); const L = routeHoursState.layout; if (L) L.cursor.style('display', 'none'); };
    chart.addEventListener('pointermove', (e) => { const i = idxAt(e); if (i < 0) off(); else showRouteHourTip(i); });
    chart.addEventListener('pointerleave', off);
    chart.addEventListener('focus', () => { if (routeHoursState.idx < 0) routeHoursState.idx = 0; showRouteHourTip(routeHoursState.idx); });
    chart.addEventListener('blur', off);
    chart.addEventListener('keydown', (e) => {
      const L = routeHoursState.layout; if (!L) return;
      if (e.key === 'ArrowRight') routeHoursState.idx = Math.min(L.hours.length - 1, routeHoursState.idx + 1);
      else if (e.key === 'ArrowLeft') routeHoursState.idx = Math.max(0, routeHoursState.idx - 1);
      else return;
      e.preventDefault();
      showRouteHourTip(routeHoursState.idx);
    });
  }

  function renderRouteTable(di, rows) {
    const table = $('route-table');
    const thead = table.querySelector('thead'), tbody = table.querySelector('tbody');
    thead.replaceChildren(); tbody.replaceChildren();
    const hr = el('tr');
    ['Group', 'Flights', '30+ late or canceled', 'Likely range'].forEach((t) => { const th = el('th', null, t); th.scope = 'col'; hr.append(th); });
    thead.append(hr);
    const add = (label, n, k, range) => {
      const tr = el('tr');
      const th = el('th', null, label); th.scope = 'row'; tr.append(th);
      tr.append(el('td', null, fmtInt(n)));
      const ok = n >= MIN_CELL;
      tr.append(el('td', ok ? null : 'few', ok ? pctStr(k / n) : '–'));
      tr.append(el('td', ok ? null : 'few', ok && range ? `${pctStr(range[0])}–${pctStr(range[1])}` : '–'));
      tbody.append(tr);
    };
    rows.forEach((r) => add(`${r.name}${state.m ? ', ' + MONTHS[state.m - 1] : ''}`, r.n, r.k, [r.lo, r.hi]));
    const rh = routeHours(di, state.al);
    HOUR_ORDER.filter((h) => rh[h][0] > 0).forEach((h) => add(`${hourStr(h)} departures${state.al ? ', ' + airlineName(state.al) : ''}`, rh[h][0], rh[h][1], interval(rh[h][1], rh[h][0], DAYS_ALL)));
  }

  // ── Filters UI ───────────────────────────────────────────
  function renderAirlineSelect() {
    const sel = $('airline-select');
    sel.replaceChildren();
    const all = el('option', null, 'All airlines'); all.value = ''; sel.append(all);
    const tot = airlineData(0);
    S.al.forEach((code, i) => {
      if (tot[i][0] < MIN_CELL) return;
      const o = el('option', null, airlineName(code)); o.value = code; sel.append(o);
    });
    sel.value = state.al;
  }

  function renderQuick() {
    document.querySelectorAll('.wf-try .chip').forEach((b) => b.setAttribute('aria-pressed', b.dataset.airport === state.a ? 'true' : 'false'));
  }

  // airport combobox
  const combo = { results: [], active: -1 };
  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function comboValue() { const a = AP.get(state.a); return a ? `${a.code} · ${a.name}` : state.a; }
  function searchAirports(q) {
    q = norm(q.trim());
    if (!q) return IDX.airports.filter((a) => a.shard).slice(0, 8);
    const out = [];
    for (const a of IDX.airports) {
      if (!a.shard) continue;
      const code = a.code.toLowerCase();
      let score = -1;
      if (code === q || a._aka.includes(q)) score = 0;
      else if (code.startsWith(q) || a._aka.some((k) => k.startsWith(q))) score = 1;
      else if (a._city.startsWith(q)) score = 2;
      else if (a._name.startsWith(q)) score = 3;
      else if (a._city.includes(q) || a._name.includes(q) || a._state === q) score = 4;
      if (score >= 0) out.push([score, a]);
    }
    out.sort((x, y) => x[0] - y[0] || y[1].n - x[1].n);
    return out.slice(0, 8).map((x) => x[1]);
  }
  function renderCombo(open) {
    const list = $('airport-list'), input = $('airport-input');
    list.replaceChildren();
    if (!open) { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); return; }
    if (!combo.results.length) {
      const li = el('li', 'empty missing', combo.why || 'Looking…');
      li.setAttribute('role', 'option'); li.setAttribute('aria-disabled', 'true');
      li.id = 'ap-missing';
      list.append(li);
    }
    combo.results.forEach((a, i) => {
      const li = el('li');
      li.id = 'ap-opt-' + a.code;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', i === combo.active ? 'true' : 'false');
      li.append(el('span', 'code', a.code), el('span', 'nm', a.name), el('span', 'ct', `${a.city} · ${fmtK(a.n)} departures`));
      li.addEventListener('pointerdown', (e) => { e.preventDefault(); pickAirport(a.code); });
      list.append(li);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (combo.active >= 0 && combo.results[combo.active]) {
      input.setAttribute('aria-activedescendant', 'ap-opt-' + combo.results[combo.active].code);
      const act = list.children[combo.active];
      if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }
  // Why a search found nothing: the airport is abroad, is a U.S. airport with no
  // flights by the reporting airlines, or is not an airport we know.
  let OTHER = null;
  const loadOther = () => (OTHER || (OTHER = fetch(`data/other-airports.json?v=${DATA_V}`).then((r) => r.json()).catch(() => [])));
  const regionName = (() => {
    let dn = null;
    try { dn = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { /* old browser */ }
    return (cc) => (dn ? dn.of(cc) : cc);
  })();
  function placeOf(o) {
    const [code, name, city, area] = o;
    if (area.startsWith('US-')) return `${city ? city + ', ' : ''}${area.slice(3)}`;
    return `${city ? city + ', ' : ''}${regionName(area)}`;
  }
  const US_AREAS = ['PR', 'VI', 'GU', 'MP', 'AS'];
  function explainMissing(raw) {
    const q = norm(raw.trim());
    const quoted = `“${raw.trim()}”`;
    if (!q) return Promise.resolve('Type an airport code or a city.');
    return loadOther().then((others) => {
      let hit = null;
      if (/^[a-z]{3}$/.test(q)) hit = others.find((o) => o[0].toLowerCase() === q);
      if (!hit && q.length >= 3) hit = others.find((o) => norm(o[2] || '').startsWith(q)) || others.find((o) => norm(o[1]).includes(q));
      if (!hit) return `No U.S. airport in the data matches ${quoted}. Try a three-letter code like DEN, or a city like Denver.`;
      const where = `${hit[0]} · ${hit[1]} (${placeOf(hit)})`;
      const us = hit[3].startsWith('US-') || US_AREAS.includes(hit[3]);
      if (us) return `${where} is not in the data. BTS collects delays only from ten large airlines, so an airport served only by others, such as Breeze, Avelo or Sun Country, has no flights here.`;
      return `${where} is outside the U.S. This page covers U.S. domestic flights only.`;
    });
  }

  function pickAirport(code) {
    const input = $('airport-input');
    renderCombo(false);
    input.value = AP.get(code) ? `${code} · ${AP.get(code).name}` : code;
    if (code !== state.a) setState({ a: code, d: '' });
  }
  function setupCombo() {
    const input = $('airport-input');
    input.addEventListener('focus', () => { input.select(); });
    let whyToken = 0;
    input.addEventListener('input', () => {
      combo.results = searchAirports(input.value);
      combo.active = combo.results.length ? 0 : -1;
      combo.why = '';
      renderCombo(true);
      if (!combo.results.length) {
        const t = ++whyToken, typed = input.value;
        explainMissing(typed).then((msg) => {
          if (t !== whyToken || input.value !== typed) return;
          combo.why = msg;
          renderCombo(true);
          announce(msg);
        });
      }
    });
    input.addEventListener('keydown', (e) => {
      const open = !$('airport-list').hidden;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!open) { combo.results = searchAirports(input.value === comboValue() ? '' : input.value); combo.active = 0; renderCombo(true); return; }
        combo.active = Math.min(combo.results.length - 1, combo.active + 1); renderCombo(true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (open) { combo.active = Math.max(0, combo.active - 1); renderCombo(true); }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (open && combo.results[combo.active]) pickAirport(combo.results[combo.active].code);
      } else if (e.key === 'Escape') {
        if (open) { e.preventDefault(); renderCombo(false); input.value = comboValue(); }
      }
    });
    input.addEventListener('blur', () => { setTimeout(() => { renderCombo(false); if (document.activeElement !== input) input.value = comboValue(); }, 120); });
  }

  // ── State, hash, loading ─────────────────────────────────
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    const out = {};
    const a = (p.get('a') || '').toUpperCase();
    if (/^[A-Z0-9]{3}$/.test(a)) out.a = a;
    const al = (p.get('al') || '').toUpperCase();
    if (/^[A-Z0-9]{2}$/.test(al)) out.al = al;
    const m = parseInt(p.get('m'), 10);
    if (m >= 1 && m <= 12) out.m = m;
    const d = (p.get('d') || '').toUpperCase();
    if (/^[A-Z0-9]{3}$/.test(d)) out.d = d;
    return out;
  }
  function writeHash() {
    const p = new URLSearchParams();
    p.set('a', state.a);
    if (state.al) p.set('al', state.al);
    if (state.m) p.set('m', String(state.m));
    if (state.d) p.set('d', state.d);
    const h = '#' + p.toString();
    if (location.hash !== h) history.replaceState(null, '', h);
  }

  function loadShard(code) {
    if (shardCache.has(code)) return shardCache.get(code);
    const pr = fetch(`data/a/${code}.json?v=${DATA_V}`).then((r) => { if (!r.ok) throw new Error('no shard'); return r.json(); });
    shardCache.set(code, pr);
    pr.catch(() => shardCache.delete(code));
    return pr;
  }

  let loadToken = 0;
  function setState(patch) {
    const prevA = state.a;
    Object.assign(state, patch);
    if (state.a !== prevA || !S || S.o !== state.a) {
      const token = ++loadToken;
      root.classList.add('is-loading');
      loadShard(state.a).then((shard) => {
        if (token !== loadToken) return;
        S = shard;
        root.classList.remove('is-loading');
        afterShard();
      }).catch(() => {
        if (token !== loadToken) return;
        root.classList.remove('is-loading');
        if (state.a !== DEFAULT_AIRPORT) setState({ a: DEFAULT_AIRPORT, d: '' });
      });
      return;
    }
    renderAll();
  }

  function afterShard() {
    if (state.al) {
      const ai = aiOf(state.al);
      if (ai < 0 || airlineData(0)[ai][0] < MIN_CELL) state.al = '';
    }
    if (!state.d || S.d.indexOf(state.d) < 0) state.d = S.d[0] || '';
    renderAirlineSelect();
    renderDestSelect();
    renderAll();
  }

  function renderAll() {
    writeHash();
    renderQuick();
    $('airline-select').value = state.al;
    $('month-select').value = String(state.m);
    $('dest-select').value = state.d;
    if (document.activeElement !== $('airport-input')) $('airport-input').value = comboValue();
    renderAnswer();
    renderHeat();
    renderAirlines();
    renderCauses();
    renderMap();
    renderRoute();
    if (!window.__wfRendered) {
      window.__wfRendered = performance.now();
      performance.mark && performance.mark('wf-first-render');
    }
  }

  function prepIndex(idx) {
    IDX = idx;
    RHO = idx.rho;
    MIN_CELL = idx.minCell;
    idx.airports = idx.airports.map((r) => ({
      code: r[0], name: r[1], city: r[2], lat: r[3], lon: r[4], n: r[5], bad: r[6], canc: r[7], ot: r[8], shard: !!r[9],
      _aka: [], _name: norm(r[1]), _city: norm(r[2]), _state: norm((r[2].match(/,\s*([A-Z]{2})$/) || [])[1] || ''),
    }));
    AP = new Map(idx.airports.map((a) => [a.code, a]));
    // old codes (an airport that changed its code during the period) still find it
    Object.entries(idx.alias || {}).forEach(([old, cur]) => { if (AP.has(cur)) AP.get(cur)._aka.push(old.toLowerCase()); });
    // days per calendar month across the covered months, and which years each month covers
    const byM = new Array(13).fill(0), years = Array.from({ length: 13 }, () => []);
    idx.months.forEach((ym) => {
      const [y, m] = ym.split('-').map(Number);
      byM[m] += new Date(y, m, 0).getDate();
      years[m].push(y);
    });
    DAYS_BY_MONTH = byM;
    DAYS_ALL = byM.reduce((a, b) => a + b, 0);
    MONTH_YEARS = years.map((ys) => ys.join(' and '));
    const first = idx.months[0].split('-').map(Number), last = idx.months[idx.months.length - 1].split('-').map(Number);
    idx.rangeLabel = `${MONTHS[first[1] - 1]} ${first[0]} to ${MONTHS[last[1] - 1]} ${last[0]}`;
    const longRange = `${MONTHS_LONG[first[1] - 1]} ${first[0]} to ${MONTHS_LONG[last[1] - 1]} ${last[0]}`;
    $('lede-range').textContent = longRange;
    $('src-months').textContent = `${idx.months.length} monthly files, ${longRange}`;
    const rows = idx.nat.t[0];
    $('src-rows').textContent = `${fmtInt(rows)} flights`;
    const nShard = idx.airports.filter((a) => a.shard).length;
    const nBig = idx.airports.filter((a) => a.shard && a.n >= 3000).length;
    $('n-airports').textContent = `${nShard} airports, ${nBig} of them with 3,000+ departures in the two years`;
    $('lede-n').textContent = String(nShard);
    $('rho').textContent = idx.rho.toFixed(2);
    document.querySelectorAll('.js-min-cell').forEach((e) => { e.textContent = idx.minCell; });
    document.querySelectorAll('.js-min-airport').forEach((e) => { e.textContent = fmtInt(idx.minAirport); });
    const names = Object.keys(idx.airlines);
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
    const list = names.map((c) => idx.airlines[c].name);
    $('n-airlines').textContent = `the ${words[names.length] || names.length} large brands ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
    const brands = names.filter((c) => idx.airlines[c].ops.length).map((c) => `${idx.airlines[c].name} includes flights run by ${idx.airlines[c].ops.join(', ')}`);
    $('data-range').textContent = `Data: ${longRange}. ${brands.join('. ')}.`;
  }

  function loadChecks() {
    fetch(`data/checks.json?v=${DATA_V}`).then((r) => (r.ok ? r.json() : null)).then((rows) => {
      if (!rows) return;
      const tb = $('checks-table').querySelector('tbody');
      tb.replaceChildren();
      rows.forEach((r) => {
        const tr = el('tr');
        tr.append(el('td', null, r[0]), el('td', null, r[1]), el('td', null, r[2]));
        tb.append(tr);
      });
    }).catch(() => {});
  }

  // ── Boot ─────────────────────────────────────────────────
  function boot() {
    const fromHash = readHash();
    Object.assign(state, fromHash);
    const idxP = fetch(`data/index.json?v=${DATA_V}`).then((r) => r.json());
    const shardP = loadShard(state.a).catch(() => null);
    loadBasemap().catch(() => {});
    renderHeatLegend();
    renderMapLegend();
    renderCausesLegend();
    setupHeatEvents();
    setupCausesEvents();
    setupMapEvents();
    setupRouteHoursEvents();
    setupCombo();

    idxP.then((idx) => {
      prepIndex(idx);
      const alias = idx.alias || {};
      if (alias[state.a]) state.a = alias[state.a];
      if (alias[state.d]) state.d = alias[state.d];
      if (!AP.has(state.a) || !AP.get(state.a).shard) { state.a = DEFAULT_AIRPORT; state.d = ''; }
      return shardP.then((shard) => (shard && shard.o === state.a ? shard : loadShard(state.a)));
    }).then((shard) => {
      S = shard;
      afterShard();
      loadChecks();
    }).catch((err) => {
      $('answer-main').textContent = 'The flight data did not load. Please reload the page.';
      console.error(err);
    });

    document.querySelectorAll('.wf-try .chip').forEach((b) => b.addEventListener('click', () => pickAirport(b.dataset.airport)));
    $('airline-select').addEventListener('change', (e) => setState({ al: e.target.value }));
    $('month-select').addEventListener('change', (e) => setState({ m: parseInt(e.target.value, 10) || 0 }));
    $('dest-select').addEventListener('change', (e) => setState({ d: e.target.value }));
    $('copy-link').addEventListener('click', () => {
      const btn = $('copy-link');
      const done = (t) => { btn.textContent = t; setTimeout(() => { btn.textContent = 'Copy link'; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(location.href).then(() => done('Link copied'), () => done('Copy the address bar'));
      else done('Copy the address bar');
    });
    window.addEventListener('hashchange', () => {
      const h = readHash();
      const patch = { a: h.a || state.a, al: h.al || '', m: h.m || 0, d: h.d || '' };
      if (patch.a !== state.a || patch.al !== state.al || patch.m !== state.m || patch.d !== state.d) {
        if (IDX && (!AP.has(patch.a) || !AP.get(patch.a).shard)) patch.a = state.a;
        setState(patch);
      }
    });
    let raf = 0, lastW = 0;
    const ro = new ResizeObserver(() => {
      const w = root.clientWidth;
      if (w === lastW) return;
      lastW = w;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { if (S && IDX) { renderHeat(); renderAirlines(); renderCauses(); renderMap(); renderRoute(); } });
    });
    ro.observe(root);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
