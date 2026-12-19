"""Why is our worst 30-year 50/50 SWR below Bengen's ~4.15%?

Bengen (1994) used intermediate-term government bonds (about 5 years), not the
10-year bond this page uses. Long bonds lost far more to rising rates in
1966-1981. This script prices a 5-year par bond from the same Shiller yields
(a duration proxy: there is no 5-year yield back to 1926 in Shiller's file) and
reruns the worst case in Bengen's style: annual steps, spending at the start of
the year, rebalanced once a year.

    python3 -I build/bengen_proxy.py SHILLER_IE_DATA.xls
"""

import sys

sys.dont_write_bytecode = True
sys.path.insert(0, __file__.rsplit("/", 1)[0])
from prepare import bond_price, date_of, shiller_rows  # noqa: E402


def main(path):
    rows, _ = shiller_rows(path)
    P = [r[1] for r in rows]
    D = [r[2] for r in rows]
    CPI = [r[4] for r in rows]
    Y = [r[6] / 100 for r in rows]
    first = date_of(rows[0][0])[0]

    def real_year(year, maturity):
        s0 = (year - first) * 12
        gs = gb = 1.0
        for t in range(s0, s0 + 12):
            infl = CPI[t + 1] / CPI[t]
            gs *= (P[t + 1] + D[t] / 12) / P[t] / infl
            gb *= (bond_price(Y[t], Y[t + 1], maturity - 1 / 12) + Y[t] / 12) / infl
        return gs, gb

    def swr(start, maturity, stocks=0.5, years=30):
        g = []
        for k in range(years):
            s, b = real_year(start + k, maturity)
            g.append(stocks * s + (1 - stocks) * b)
        tail, total = 1.0, 0.0
        for x in reversed(g):
            tail *= x
            total += tail
        return tail / total

    for maturity in (10, 5):
        worst = min((swr(y, maturity), y) for y in range(1926, 1977))
        print(f"{maturity}-year bond: worst 30-year 50/50 SWR over 1926-1976 starts = "
              f"{worst[0] * 100:.2f}% ({worst[1]})")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
