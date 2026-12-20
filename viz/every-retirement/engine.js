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
 *    scale-free, so without later changes the dollar amount only changes the
 *    labels. Later changes are in dollars, so buildChanges divides them by it.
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
   * Later changes, turned into per-year arrays in units of the starting portfolio
   * (the engine is scale-free, so dollars are divided by the portfolio here).
   * rows: [{ type: 'income' | 'spend', amount: dollars a year (today's dollars),
   *          year: 1-based year of the retirement, once: bool }]
   *  - "every year from then": the amount applies in that year and every later year.
   *  - "once": a lump sum at the start of that year.
   *  - Income is always positive. A spending change can be negative (a cut).
   *  - The % of portfolio rule ignores spending changes (it always spends its share
   *    of the portfolio); income adds to what that retiree can spend.
   * Returns null when no row applies.
   */
  function buildChanges(rows, years, portfolio, rule) {
    if (!rows || !rows.length || !(portfolio > 0)) return null;
    const c = {
      inc: new Float64Array(years), spd: new Float64Array(years),
      lumpInc: new Float64Array(years), lumpSpd: new Float64Array(years), count: 0,
    };
    for (const r of rows) {
      const y = Math.round(r.year) - 1;
      if (!(y >= 0 && y < years) || !isFinite(r.amount) || r.amount === 0) continue;
      const isInc = r.type === 'income';
      if (!isInc && (RULES[rule] ?? 0) === 1) continue;
      const v = (isInc ? Math.abs(r.amount) : r.amount) / portfolio;
      if (r.once) (isInc ? c.lumpInc : c.lumpSpd)[y] += v;
      else for (let k = y; k < years; k++) (isInc ? c.inc : c.spd)[k] += v;
      c.count++;
    }
    return c.count ? c : null;
  }

  // A year whose net withdrawal is zero or less (income covers all spending) is its own
  // state, "no withdrawal needed": it has no dividend share (div = NaN, noWd = 1), it is
  // not counted as a year dividends covered, and it stays out of the median share.
  const NO_WD_EPS = 1e-9;   // of the starting portfolio, i.e. $0.001 on $1M

  /**
   * Run one retirement. rate is the first year's spending as a share of the
   * starting portfolio, before later changes. Returns a compact summary; when `rec`
   * is given, it also fills monthly balances and yearly arrays:
   *   spend  = what the retiree spends that year (all sources)
   *   net    = what that year takes from the portfolio (negative = a surplus went in)
   *   divAmt = the stock part's dividends that year
   *   div    = divAmt / net (NaN in a year with no withdrawal)
   *   noWd   = 1 in a year with no withdrawal (income covered all spending)
   * How the rules use later changes (chg, from buildChanges):
   *   same real amount: take planned spending + spending changes - income
   *   % of portfolio:   take rate x portfolio; income adds to spending, not to the portfolio
   *   guardrails:       the guardrail test uses the net withdrawal; cuts and raises
   *                     apply to the planned spending
   * A surplus (income above spending) is added to the portfolio.
   */
  function runOne(data, g, start, months, rate, rule, stockShare, rec, chg) {
    const N = data.n;
    let B = 1, annual = rate;
    let ranOut = -1, lasted = months, min = 1, minAt = 0;
    let yDiv = 0, yNet = 0, ySpend = 0, minSpend = Infinity, minSpendYear = 0;
    let covered = 0, fullYrs = 0, noWdYrs = 0;   // covered: dividends paid a (positive) withdrawal
    let net = 0, lump = 0;
    let m = 0;
    for (; m < months; m++) {
      const t = start + m;
      if (t >= N) break;
      if (m % 12 === 0) {
        const k = m / 12;
        if (k > 0) {
          fullYrs++;
          const none = yNet <= NO_WD_EPS;
          if (none) noWdYrs++; else if (yDiv >= yNet) covered++;
          if (rec) { rec.spend[k - 1] = ySpend; rec.net[k - 1] = yNet; rec.divAmt[k - 1] = yDiv; rec.div[k - 1] = none ? NaN : yDiv / yNet; rec.noWd[k - 1] = none ? 1 : 0; }
          yDiv = 0; yNet = 0;
        }
        const inc = chg ? chg.inc[k] : 0, spd = chg ? chg.spd[k] : 0;
        const lInc = chg ? chg.lumpInc[k] : 0, lSpd = chg ? chg.lumpSpd[k] : 0;
        if (k > 0) {
          if (rule === 1) annual = rate * B;
          else if (rule === 2) {
            const cur = (annual + spd - inc) / B;
            if (cur > rate * GUARD.upper) annual *= GUARD.cut;
            else if (cur < rate * GUARD.lower) annual *= GUARD.raise;
          }
        }
        if (rule === 1) { net = annual / 12; lump = 0; ySpend = annual + inc + lInc; }
        else { net = (annual + spd - inc) / 12; lump = lSpd - lInc; ySpend = annual + spd + lSpd; }
        if (ySpend < minSpend) { minSpend = ySpend; minSpendYear = k; }
      }
      const w = m % 12 === 0 ? net + lump : net;
      if (rec) rec.path[m] = B;
      if (B < min) { min = B; minAt = m; }
      if (w > 0 && B < w) {
        // Not enough for this month: spend what is left, then the money is gone.
        ranOut = m;
        lasted = m + B / w;
        min = 0; minAt = m;
        B = 0;
        break;
      }
      const invested = B - w;
      yDiv += stockShare * invested * data.dy[t] / 12;
      yNet += w;
      B = invested * g[t];
    }
    const complete = ranOut >= 0 || m >= months;
    // the loop stopped on a year boundary: that last year is not counted yet
    const lastYearOpen = ranOut < 0 && m % 12 === 0 && m > 0;
    if (lastYearOpen) {
      fullYrs++;
      const none = yNet <= NO_WD_EPS;
      if (none) noWdYrs++; else if (yDiv >= yNet) covered++;
      const k = m / 12 - 1;
      if (rec) { rec.spend[k] = ySpend; rec.net[k] = yNet; rec.divAmt[k] = yDiv; rec.div[k] = none ? NaN : yDiv / yNet; rec.noWd[k] = none ? 1 : 0; }
    }
    if (rec) {
      rec.path[m] = B;
      rec.len = m + 1;
      rec.years = ranOut >= 0 ? Math.floor(ranOut / 12) : Math.floor(m / 12);
    }
    if (B < min) { min = B; minAt = m; }
    if (!isFinite(minSpend)) minSpend = rate;
    return { complete, ranOut, lasted, end: B, min, minAt, months: m, minSpend, minSpendYear, covered, fullYrs, noWdYrs };
  }

  /**
   * The safe rate with later changes (same real amount rule, changes held in
   * dollars). Balance before month t is a_t - w * b_t for a monthly base spending
   * w, and month t takes w + d_t (d_t = spending changes - income, plus lump sums in
   * the first month of a year). A month fails only if w + d_t > 0 and the balance is
   * short, so each month allows w <= (a_t - d_t) / (b_t + 1), or any w <= -d_t when
   * income covers the month. The answer is the smallest bound. Exact, one pass.
   */
  function maxRateWith(g, start, months, chg) {
    let a = 1, b = 0, best = Infinity;
    for (let m = 0; m < months; m++) {
      const k = Math.floor(m / 12);
      let d = (chg.spd[k] - chg.inc[k]) / 12;
      if (m % 12 === 0) d += chg.lumpSpd[k] - chg.lumpInc[k];
      const bound = (a - d) / (b + 1);
      const lim = d < 0 ? Math.max(bound, -d) : bound;
      if (lim < best) best = lim;
      const gt = g[start + m];
      a = (a - d) * gt;
      b = (b + 1) * gt;
    }
    return Math.max(0, 12 * best);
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
    const chg = p.changes || null;
    const starts = startYears(data, months, true);
    const runs = starts.map(s => {
      const rec = {
        path: new Float32Array(months + 1),
        spend: new Float32Array(p.years),
        net: new Float32Array(p.years),
        divAmt: new Float32Array(p.years),
        div: new Float32Array(p.years),
        noWd: new Uint8Array(p.years),
        len: 0, years: 0,
      };
      const r = runOne(data, g, s.start, months, p.rate, rule, p.stocks, rec, chg);
      // Unfinished windows are 'open' even if they already ran out: they are not counted.
      const outcome = !s.complete ? 'open' : r.ranOut >= 0 ? 'out' : r.end < 1 ? 'low' : 'up';
      return Object.assign(r, rec, lensStats(rec), {
        year: s.year, start: s.start, counted: s.complete, outcome,
        maxRate: s.complete ? (chg ? maxRateWith(g, s.start, months, chg) : maxRate(g, s.start, months)) : NaN,
      });
    });
    return { g, runs, months, summary: summarize(runs, p), lens: summarizeLens(runs, p) };
  }

  /**
   * Per retirement: typical dividend share (years with a withdrawal only), longest run
   * of years that needed a sale, total sold, and when withdrawals stopped being needed.
   */
  function lensStats(rec) {
    let run = 0, longest = 0, longestAt = 0, sold = 0, firstNoWd = -1, noWdAfter = true;
    const vals = [];
    for (let k = 0; k < rec.years; k++) {
      if (rec.noWd[k]) { if (firstNoWd < 0) firstNoWd = k; run = 0; continue; }
      if (firstNoWd >= 0) noWdAfter = false;
      vals.push(rec.div[k]);
      const gap = rec.net[k] - rec.divAmt[k];
      if (gap > 0) { sold += gap; run++; if (run > longest) { longest = run; longestAt = k - run + 1; } } else run = 0;
    }
    return { divMedian: median(vals), sellRun: longest, sellRunAt: longestAt, sold,
      firstNoWd, noWdAfter: firstNoWd >= 0 && noWdAfter };
  }

  function summarizeLens(runs, p) {
    const done = runs.filter(r => r.counted);
    let covered = 0, noWd = 0, best = null, worst = null;
    const needOf = r => p.years - r.noWdYrs;   // years after running out still needed money
    const shareOf = r => needOf(r) ? r.covered / needOf(r) : -1;
    for (const r of done) {
      covered += r.covered;
      noWd += r.noWdYrs;
      if (!best || shareOf(r) > shareOf(best) || (shareOf(r) === shareOf(best) && r.divMedian > best.divMedian)) best = r;
      if (!worst || r.sellRun > worst.sellRun || (r.sellRun === worst.sellRun && r.divMedian < worst.divMedian)) worst = r;
    }
    const total = done.length * p.years;
    const need = total - noWd;
    // the usual case with later changes: every retirement stops withdrawing in the same year, for good
    const firsts = new Set(done.map(r => r.noWdAfter ? r.firstNoWd : -2));
    const noWdFrom = done.length && firsts.size === 1 && !firsts.has(-2) ? [...firsts][0] : null;
    return {
      yearsCovered: covered, yearsTotal: total, yearsNoWd: noWd, yearsNeeding: need,
      shareCovered: need ? covered / need : NaN, shareNoWd: total ? noWd / total : 0, noWdFrom,
      needOf,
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
    const cover = done.map(r => r.divMedian)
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
    const covN = new Uint8Array(rates.length * starts.length), needN = new Uint8Array(rates.length * starts.length);
    for (let ri = 0; ri < rates.length; ri++) {
      for (let si = 0; si < starts.length; si++) {
        const r = runOne(data, g, starts[si].start, months, rates[ri], rule, p.stocks, null, p.changes || null);
        vals[ri * starts.length + si] = r.ranOut >= 0 ? -(1 - r.lasted / months) : r.end;
        const need = p.years - r.noWdYrs;
        cover[ri * starts.length + si] = need ? r.covered / need : NaN;   // NaN: no year needed a withdrawal
        covN[ri * starts.length + si] = r.covered;
        needN[ri * starts.length + si] = need;
      }
    }
    return { years: starts.map(s => s.year), rates, vals, cover, covN, needN };
  }

  const API = { RULES, GUARD, prepare, growth, buildChanges, runOne, maxRate, maxRateWith, startYears, simulateAll, grid, median };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.EREngine = API;
})(typeof self !== 'undefined' ? self : this);
