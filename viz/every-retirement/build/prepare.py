"""Build data/history.json for "Every retirement since 1871".

Usage (from a venv that has xlrd installed; run with -I so nothing next to the
downloads is imported):

    python3 -I build/prepare.py SHILLER_IE_DATA.xls DAMODARAN_HISTRETSP.xls data/history.json

Inputs (download them yourself, free, no account):
  * Robert Shiller, "U.S. Stock Markets 1871-Present and CAPE Ratio" (ie_data.xls),
    linked from https://shillerdata.com/  (monthly S&P Composite price P,
    dividend D, CPI, and the long rate GS10).
  * Aswath Damodaran, "Historical Returns on Stocks, Bonds and Bills"
    (histretSP.xls), https://pages.stern.nyu.edu/~adamodar/ . Used only as an
    annual cross-check, never in the simulation.

Method (all monthly, month t = calendar month of row t):
  * Stock total return, nominal:  (P[t+1] + D[t]/12) / P[t]
    D is Shiller's annualised dividend, so one month of dividends is D/12.
    P is the monthly average of daily closes (Shiller's convention).
  * 10-year Treasury total return: buy a 10-year par bond at yield y[t]
    (coupon = y[t]), hold one month (earn y[t]/12), then price the remaining
    9 11/12 years at y[t+1] with monthly compounding. This reproduces Shiller's
    own "Monthly Total Bond Returns" column to floating-point precision; prepare
    checks that and stops if it does not.
  * Inflation: CPI[t+1] / CPI[t].
  * Real gross return = nominal gross / inflation gross.
  * Dividend yield for month t = D[t] / P[t] (annual rate).

The last usable month is the last one whose next-month CPI is a published
figure, not Shiller's estimate (his footer names the estimated months).
"""

import json
import math
import sys

import xlrd


def shiller_rows(path):
    book = xlrd.open_workbook(path)
    sheet = book.sheet_by_name("Data")
    rows = []
    footer = []
    for r in range(8, sheet.nrows):
        vals = [sheet.cell_value(r, c) for c in range(sheet.ncols)]
        if isinstance(vals[0], float):
            rows.append(vals)
        else:
            footer.extend(str(v) for v in vals if str(v).strip())
    return rows, footer


def date_of(v):
    # Shiller writes dates as 1871.01 ... 1871.1 (October) ... 1871.12
    year = int(math.floor(v + 1e-9))
    month = int(round((v - year) * 100))
    return year, month


def bond_price(coupon, y, years, f=12):
    i = y / f
    n = years * f
    c = coupon / f
    return c / i * (1 - (1 + i) ** -n) + (1 + i) ** -n


def main(shiller_path, damodaran_path, out_path):
    rows, footer = shiller_rows(shiller_path)
    dates = [date_of(r[0]) for r in rows]
    assert dates[0] == (1871, 1), dates[0]
    for k in range(1, len(dates)):
        y0, m0 = dates[k - 1]
        expect = (y0, m0 + 1) if m0 < 12 else (y0 + 1, 1)
        assert dates[k] == expect, (dates[k - 1], dates[k])

    P = [r[1] for r in rows]
    D = [r[2] for r in rows]
    CPI = [r[4] for r in rows]
    GS10 = [r[6] for r in rows]
    shiller_bond = [r[17] for r in rows]

    # Shiller's footer names estimated CPI months, e.g. "Nov/Dec CPI estimated".
    note = " ".join(footer)
    estimated = 0
    if "CPI estimated" in note:
        part = note.split("CPI estimated")[0].strip().split()[-1]
        estimated = len(part.split("/"))
    last_real_cpi = len(rows) - 1 - estimated          # index of last published CPI
    # Month t needs P[t+1], D[t], CPI[t+1] (published) and GS10[t+1].
    n = 0
    while (n + 1 <= last_real_cpi and isinstance(D[n], float)
           and isinstance(P[n + 1], float) and isinstance(GS10[n + 1], float)):
        n += 1
    print(f"months with returns: {n}  ({dates[0]} .. {dates[n - 1]}), "
          f"estimated CPI months skipped: {estimated}")

    rs, rb, dy, infl, snom, bnom = [], [], [], [], [], []
    worst_bond_err = 0.0
    for t in range(n):
        s_nom = (P[t + 1] + D[t] / 12) / P[t]
        y0, y1 = GS10[t] / 100, GS10[t + 1] / 100
        b_nom = bond_price(y0, y1, 10 - 1 / 12) + y0 / 12
        if isinstance(shiller_bond[t], float):
            worst_bond_err = max(worst_bond_err, abs(b_nom - shiller_bond[t]))
        g_cpi = CPI[t + 1] / CPI[t]
        rs.append(s_nom / g_cpi - 1)
        rb.append(b_nom / g_cpi - 1)
        infl.append(g_cpi - 1)
        snom.append(s_nom - 1)
        bnom.append(b_nom - 1)
        dy.append(D[t] / P[t])
    print(f"bond method vs Shiller's column: worst abs diff {worst_bond_err:.2e}")
    assert worst_bond_err < 1e-9, "bond method no longer matches Shiller's column"

    # ---- Damodaran cross-check (annual, 1928+) -------------------------------
    book = xlrd.open_workbook(damodaran_path)
    sh = book.sheet_by_name("Returns by year")
    header = [str(sh.cell_value(19, c)) for c in range(sh.ncols)]
    group = [str(sh.cell_value(18, c)) for c in range(sh.ncols)]
    real_start = next(c for c, g in enumerate(group) if g.startswith("Annual Real Returns"))
    col = {
        "stock_nom": 1, "bond_nom": 4,
        "infl": real_start, "stock_real": real_start + 1, "bond_real": real_start + 4,
    }
    assert "S&P 500" in header[col["stock_nom"]], header[col["stock_nom"]]
    assert "T. Bond" in header[col["bond_nom"]], header[col["bond_nom"]]
    assert "Inflation" in header[col["infl"]], header[col["infl"]]
    assert "S&P 500" in header[col["stock_real"]], header[col["stock_real"]]
    assert "T.Bond" in header[col["bond_real"]].replace(" ", "") or "T. Bond" in header[col["bond_real"]] \
        or "Bonds" in header[col["bond_real"]], header[col["bond_real"]]
    dam = {}
    for r in range(20, sh.nrows):
        y = sh.cell_value(r, 0)
        if not isinstance(y, float):
            break
        dam[int(y)] = {k: sh.cell_value(r, c) for k, c in col.items()}

    def compound(arr, i0, i1):
        g = 1.0
        for i in range(i0, i1):
            g *= 1 + arr[i]
        return g - 1

    cross = []
    for year in sorted(dam):
        # Dec(Y-1) average -> Dec(Y) average is the closest monthly-average match
        # to Damodaran's year-end -> year-end returns.
        i0 = (year - 1871) * 12 - 1
        i1 = i0 + 12
        if i0 < 0 or i1 > n:
            continue
        cross.append({
            "year": year,
            "ourStockReal": round(compound(rs, i0, i1), 4),
            "damStockReal": round(dam[year]["stock_real"], 4),
            "ourBondReal": round(compound(rb, i0, i1), 4),
            "damBondReal": round(dam[year]["bond_real"], 4),
            "ourInfl": round(compound(infl, i0, i1), 4),
            "damInfl": round(dam[year]["infl"], 4),
        })

    def stats(a, b):
        m = len(a)
        ma, mb = sum(a) / m, sum(b) / m
        cov = sum((x - ma) * (y - mb) for x, y in zip(a, b))
        va = sum((x - ma) ** 2 for x in a)
        vb = sum((y - mb) ** 2 for y in b)
        return {
            "n": m,
            "corr": round(cov / math.sqrt(va * vb), 4),
            "meanAbsDiff": round(sum(abs(x - y) for x, y in zip(a, b)) / m, 4),
            "meanDiff": round(ma - mb, 4),
        }

    cross_stats = {
        "stockReal": stats([c["ourStockReal"] for c in cross], [c["damStockReal"] for c in cross]),
        "bondReal": stats([c["ourBondReal"] for c in cross], [c["damBondReal"] for c in cross]),
        "inflation": stats([c["ourInfl"] for c in cross], [c["damInfl"] for c in cross]),
        "years": [cross[0]["year"], cross[-1]["year"]],
    }
    print("cross-check:", json.dumps(cross_stats))

    last_y, last_m = dates[n - 1]
    out = {
        "about": "Real (CPI-deflated) monthly total returns. Stocks: S&P Composite with "
                 "dividends. Bonds: 10-year Treasury, from yields. Source: Robert Shiller, "
                 "shillerdata.com. Values are integers: returns x1e6, dividend yield x1e5.",
        "first": "1871-01",
        "last": f"{last_y}-{last_m:02d}",
        "n": n,
        "stockReal": [round(x * 1e6) for x in rs],
        "bondReal": [round(x * 1e6) for x in rb],
        "divYield": [round(x * 1e5) for x in dy],
        "inflation": [round(x * 1e6) for x in infl],
        "cross": {"stats": cross_stats, "years": cross},
    }
    with open(out_path, "w") as fh:
        json.dump(out, fh, separators=(",", ":"))
    print("wrote", out_path)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
