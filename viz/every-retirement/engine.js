/* Every retirement since 1871: the simulation engine.
 *
 * Pure functions, no DOM. The page loads it as a classic script (window.EREngine);
 * build/checks.mjs loads the same file in Node, so the numbers in CHECKS.md come
 * from exactly this code.
 *
 * Model (documented on the page, "About the data"):
 *  - Monthly steps. Everything is real (CPI-deflated), so a flat line means the
 *    portfolio kept its buying power.
 *  - Spending is taken at the start of each month (1/12 of the year's amount),
 *    then the rest earns that month's return.
 *  - The portfolio is rebalanced to the stock/bond mix every month.
 *  - The fee comes off every month: (1 - fee)^(1/12).
 *  - Balances are in units of the starting portfolio (1 = 100%). Every rule is
 *    scale-free, so the dollar amount only changes the labels.
 *  - Dividend lens: "dividends" are the stock part's dividends (holdings x the
 *    S&P dividend yield / 12 each month). Spending them first and selling only
 *    for the gap leaves exactly the same balances as reinvesting them and
 *    selling the whole amount (same cash, same rebalanced mix, no taxes), so the
 *    lens changes no outcome; it splits each year's spending into "paid by
 *    dividends" and "sold".
 */
(function (root) {
  'use strict';

  const RULES = { constant: 0, percent: 1, guardrails: 2 };
  // Guardrails: a simplified Guyton-Klinger (2006). 20% bands, 10% steps.
  const GUARD = { upper: 1.2, lower: 0.8, cut: 0.9, raise: 1.1 };

  function prepare(json) {
    const n = json.n;
    const rs = new Float64Array(n), rb = new Float64Array(n), dy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      rs[i] = 1 + json.stockReal[i] / 1e6;
      rb[i] = 1 + json.bondReal[i] / 1e6;
      dy[i] = json.divYield[i] / 1e5;
    }
    const [fy, fm] = json.first.split('-').map(Number);
    const [ly, lm] = json.last.split('-').map(Number);
    return { n, rs, rb, dy, firstYear: fy, firstMonth: fm, lastYear: ly, lastMonth: lm,
      // a start year Y begins in January of Y: month index (Y - firstYear) * 12
      lastStartYear: ly - (lm >= 12 ? 0 : 1) };
  }

  /** Gross real monthly growth of the whole portfolio for every month. */
  function growth(data, stockShare, fee) {
    const g = new Float64Array(data.n);
    const keep = Math.pow(1 - fee, 1 / 12);
    const a = stockShare, b = 1 - stockShare;
    for (let i = 0; i < data.n; i++) g[i] = (a * data.rs[i] + b * data.rb[i]) * keep;
    return g;
  }

  /**
   * Run one retirement. rate is the first year's spending as a share of the
   * starting portfolio. Returns a compact summary; when `rec` is given, it also
   * fills monthly balances and yearly spending/dividend arrays.
   */
  function runOne(data, g, start, months, rate, rule, stockShare, rec) {
    const N = data.n;
    let B = 1, annual = rate, w = rate / 12;
    let ranOut = -1, lasted = months, min = 1, minAt = 0;
    let yDiv = 0, ySpend = 0, minSpend = rate, minSpendYear = 0;
    let covered = 0, fullYrs = 0;   // years in which dividends paid all of the spending
    let m = 0;
    for (; m < months; m++) {
      const t = start + m;
      if (t >= N) break;
      if (m > 0 && m % 12 === 0) {
        const k = m / 12 - 1;
        if (rec) { rec.spend[k] = ySpend; rec.div[k] = ySpend > 0 ? yDiv / ySpend : 0; }
        fullYrs++;
        if (ySpend > 0 && yDiv >= ySpend) covered++;
        yDiv = 0; ySpend = 0;
        if (rule === 1) annual = rate * B;
        else if (rule === 2) {
          const cur = annual / B;
          if (cur > rate * GUARD.upper) annual *= GUARD.cut;
          else if (cur < rate * GUARD.lower) annual *= GUARD.raise;
        }
        w = annual / 12;
        if (annual < minSpend) { minSpend = annual; minSpendYear = m / 12; }
      }
      if (rec) rec.path[m] = B;
      if (B < min) { min = B; minAt = m; }
      if (B < w || B <= 0) {
        // Not enough for this month: spend what is left, then the money is gone.
        ranOut = m;
        lasted = m + (w > 0 ? B / w : 0);
        min = 0; minAt = m;
        B = 0;
        break;
      }
      const invested = B - w;
      yDiv += stockShare * invested * data.dy[t] / 12;
      ySpend += w;
      B = invested * g[t];
    }
    const complete = ranOut >= 0 || m >= months;
    // the loop stopped on a year boundary: that last year is not counted yet
    const lastYearOpen = ranOut < 0 && m % 12 === 0 && m > 0;
    if (lastYearOpen) { fullYrs++; if (ySpend > 0 && yDiv >= ySpend) covered++; }
    if (rec) {
      rec.path[m] = B;
      rec.len = m + 1;
      const fullYears = Math.floor(m / 12);
      if (lastYearOpen) {
        rec.spend[fullYears - 1] = ySpend;
        rec.div[fullYears - 1] = ySpend > 0 ? yDiv / ySpend : 0;
      }
      rec.years = ranOut >= 0 ? Math.floor(ranOut / 12) : fullYears;
    }
    if (B < min) { min = B; minAt = m; }
    return { complete, ranOut, lasted, end: B, min, minAt, months: m, minSpend, minSpendYear, covered, fullYrs };
  }

  /**
   * The most a retiree could have spent (constant real amount, as a share of
   * the start) and still reach the end with exactly nothing left.
   * Balance after M months is P*prod(g) - w*sum_k prod_{i>=k} g_i, so the
   * break-even w is closed-form. Returns an annual rate.
   */
  function maxRate(g, start, months) {
    let tail = 1, sum = 0;
    for (let i = start + months - 1; i >= start; i--) {
      tail *= g[i];
      sum += tail;
    }
    return 12 * tail / sum;
  }

  function startYears(data, months, includeOpen) {
    const out = [];
    for (let y = data.firstYear; y <= data.lastStartYear; y++) {
      const s = (y - data.firstYear) * 12;
      const complete = s + months <= data.n;
      if (complete || (includeOpen && data.n - s >= 12)) out.push({ year: y, start: s, complete });
    }
    return out;
  }

  /** Everything the main chart and the stat tiles need. */
  function simulateAll(data, p) {
    const months = p.years * 12;
    const rule = RULES[p.rule] ?? 0;
    const g = growth(data, p.stocks, p.fee);
    const starts = startYears(data, months, true);
    const runs = starts.map(s => {
      const rec = {
        path: new Float32Array(months + 1),
        spend: new Float32Array(p.years),
        div: new Float32Array(p.years),
        len: 0, years: 0,
      };
      const r = runOne(data, g, s.start, months, p.rate, rule, p.stocks, rec);
      // Unfinished windows are 'open' even if they already ran out: they are not counted.
      const outcome = !s.complete ? 'open' : r.ranOut >= 0 ? 'out' : r.end < 1 ? 'low' : 'up';
      return Object.assign(r, rec, lensStats(rec), {
        year: s.year, start: s.start, counted: s.complete, outcome,
        maxRate: s.complete ? maxRate(g, s.start, months) : NaN,
      });
    });
    return { g, runs, months, summary: summarize(runs, p), lens: summarizeLens(runs, p) };
  }

  /** Per retirement: typical coverage, longest run of years that needed selling, total sold. */
  function lensStats(rec) {
    let run = 0, longest = 0, longestAt = 0, sold = 0;
    const vals = [];
    for (let k = 0; k < rec.years; k++) {
      const c = rec.div[k];
      vals.push(c);
      sold += rec.spend[k] * Math.max(0, 1 - c);
      if (c < 1) { run++; if (run > longest) { longest = run; longestAt = k - run + 1; } } else run = 0;
    }
    return { divMedian: median(vals), sellRun: longest, sellRunAt: longestAt, sold };
  }

  function summarizeLens(runs, p) {
    const done = runs.filter(r => r.counted);
    let covered = 0, best = null, worst = null;
    for (const r of done) {
      covered += r.covered;
      if (!best || r.covered > best.covered || (r.covered === best.covered && r.divMedian > best.divMedian)) best = r;
      if (!worst || r.sellRun > worst.sellRun || (r.sellRun === worst.sellRun && r.divMedian < worst.divMedian)) worst = r;
    }
    const total = done.length * p.years;     // years after running out count as not covered
    return {
      yearsCovered: covered, yearsTotal: total, shareCovered: total ? covered / total : NaN,
      typical: median(done.map(r => r.divMedian).filter(v => v === v)),
      best, worstStretch: worst,
      sellEveryYear: done.filter(r => r.sellRun >= p.years).length,
      medianSold: median(done.map(r => r.sold)),
    };
  }

  function median(arr) {
    if (!arr.length) return NaN;
    const a = Float64Array.from(arr).sort();
    const h = a.length >> 1;
    return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
  }

  function summarize(runs, p) {
    const done = runs.filter(r => r.counted);
    const failed = done.filter(r => r.outcome === 'out');
    let worst = null;
    for (const r of done) {
      if (!worst) { worst = r; continue; }
      const a = r.outcome === 'out', b = worst.outcome === 'out';
      if (a && (!b || r.lasted < worst.lasted)) worst = r;
      else if (!a && !b && r.end < worst.end) worst = r;
    }
    let lowest = null;
    for (const r of done) if (!lowest || r.min < lowest.min) lowest = r;
    let lowestSurvivor = null;
    for (const r of done) if (r.outcome !== 'out' && (!lowestSurvivor || r.min < lowestSurvivor.min)) lowestSurvivor = r;
    let swr = Infinity, swrYear = null;
    for (const r of done) if (r.maxRate < swr) { swr = r.maxRate; swrYear = r.year; }
    let leanest = null;
    for (const r of done) if (!leanest || r.minSpend < leanest.minSpend) leanest = r;
    // dividend coverage: each retiree's median year, then the median retiree
    const cover = done.map(r => median(Array.from(r.div.subarray(0, r.years)).filter(v => v > 0)))
      .filter(v => v === v);
    return {
      count: done.length,
      failed: failed.length,
      successRate: done.length ? (done.length - failed.length) / done.length : NaN,
      worst, lowest, lowestSurvivor,
      medianEnd: median(done.map(r => r.end)),
      swr, swrYear, leanest,
      divCoverMedian: median(cover),
      firstCounted: done.length ? done[0].year : null,
      lastCounted: done.length ? done[done.length - 1].year : null,
    };
  }

  /**
   * Heatmap: every complete start year x every rate. Value per cell:
   *   ran out  -> -(share of the retirement left unfunded), in (-1, 0)
   *   survived -> ending balance as a multiple of the start (>= 0)
   */
  function grid(data, p, rates) {
    const months = p.years * 12;
    const rule = RULES[p.rule] ?? 0;
    const g = growth(data, p.stocks, p.fee);
    const starts = startYears(data, months, false);
    const vals = new Float32Array(rates.length * starts.length);
    const cover = new Float32Array(rates.length * starts.length);   // dividend lens
    for (let ri = 0; ri < rates.length; ri++) {
      for (let si = 0; si < starts.length; si++) {
        const r = runOne(data, g, starts[si].start, months, rates[ri], rule, p.stocks, null);
        vals[ri * starts.length + si] = r.ranOut >= 0 ? -(1 - r.lasted / months) : r.end;
        cover[ri * starts.length + si] = r.covered / p.years;
      }
    }
    return { years: starts.map(s => s.year), rates, vals, cover };
  }

  const API = { RULES, GUARD, prepare, growth, runOne, maxRate, startYears, simulateAll, grid, median };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.EREngine = API;
})(typeof self !== 'undefined' ? self : this);
