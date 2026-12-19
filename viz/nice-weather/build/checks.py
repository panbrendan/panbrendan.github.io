"""Spot-check data/cities.json against independently published 1991-2020 normals.

The reference numbers below were copied from the climate tables on Wikipedia, which
cite the national weather services named in each entry (read 2026-12-19). They are a
separate publication from the files this build reads, so they catch matching and
processing errors (wrong station, wrong units, wrong month, wrong period).

Prints a markdown table; CHECKS.md holds the copy from the last build.

python3 -I checks.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()

# name, country, months to check (1-based), {month: (high °C, low °C, rainy days >= 1 mm or None)}, source
REF = [
    ("San Francisco", "US", "NOAA via Wikipedia, San Francisco downtown 1991-2020 (table read from a page summary)",
     {1: (14.3, 8.1, None), 7: (19.1, 12.4, None), 9: (21.2, 13.1, None)}),
    ("Phoenix", "US", "NOAA via Wikipedia, Phoenix Sky Harbor 1991-2020",
     {1: (19.8, 7.8, None), 7: (41.4, 29.2, None)}),
    ("London", "GB", "Met Office via Wikipedia, RAF Northolt 1991-2020 (west London; no central table on the page)",
     {1: (8.2, 2.0, 11.6), 7: (23.5, 13.4, 8.1)}),
    ("Singapore", "SG", "National Environment Agency via Wikipedia, Singapore 1991-2020",
     {1: (30.6, 24.3, None), 4: (32.4, 25.3, None), 7: (31.4, 25.4, None), 12: (30.5, 24.3, None)}),
    ("Reykjavík", "IS", "Icelandic Met Office via Wikipedia, Reykjavík 1991-2020 (read from a page summary)",
     {1: (3.2, -1.7, 15.3), 7: (14.9, 9.1, 10.3)}),
    ("Sydney", "AU", "Bureau of Meteorology via Wikipedia, Observatory Hill 1991-2020 (read from a page summary)",
     {1: (27.0, 20.0, 8.2), 7: (17.9, 8.9, 7.2)}),
    ("Cape Town", "ZA", "South African Weather Service via Wikipedia, Cape Town airport 1991-2020 (read from a page summary)",
     {1: (27.0, 16.6, None), 7: (17.9, 7.4, None)}),
    ("Mumbai", "IN", "India Meteorological Department via Wikipedia, Santacruz 1991-2020",
     {1: (31.2, 19.8, None), 5: (34.3, 29.3, None), 7: (29.4, 27.7, None)}),
    ("New Delhi", "IN", "India Meteorological Department via Wikipedia, Safdarjung 1991-2020",
     {1: (20.1, 7.5, None), 5: (39.9, 25.8, None), 7: (35.6, 27.5, None)}),
    ("Lima", "PE", "DWD via Wikipedia, Lima airport 1991-2020 (read from a page summary)",
     {2: (28.0, 21.0, None), 8: (19.2, 15.4, None)}),
]
TOL_T = 1.5   # °C, allows for a different station in the same city
TOL_W = 2.5   # rainy days


def f(c):
    return round(c * 1.8 + 32)


def main():
    data = json.load(open(os.path.join(HERE, "..", "data", "cities.json"), encoding="utf-8"))
    cities = data["cities"]
    rows, fails = [], 0
    for name, cc, src, months in REF:
        hits = [c for c in cities if c["n"] == name and c["c"] == cc]
        if not hits:
            rows.append(f"| {name} | – | – | – | – | not in the data | {src} |")
            fails += 1
            continue
        c = hits[0]
        for m, (hi, lo, wet) in months.items():
            i = m - 1
            ours_hi, ours_lo, ours_w = c["h"][i] / 10, c["l"][i] / 10, c["w"][i] / 10
            dh, dl = ours_hi - hi, ours_lo - lo
            ok = abs(dh) <= TOL_T and abs(dl) <= TOL_T
            wtxt = "–"
            if wet is not None:
                wtxt = f"{ours_w:.1f} vs {wet}"
                ok = ok and abs(ours_w - wet) <= TOL_W
            fails += 0 if ok else 1
            rows.append(
                f"| {name} | {MON[i]} | {ours_hi:.1f} °C ({f(ours_hi)} °F) vs {hi} ({f(hi)} °F) | "
                f"{ours_lo:.1f} vs {lo} | {wtxt} | {'PASS' if ok else 'CHECK'} "
                f"(Δhigh {dh:+.1f}, Δlow {dl:+.1f}) | {c['st']} ({c['src']}, {c['sk']} km) |")
    print("| City | Month | High: ours vs published | Low °C: ours vs published | Rainy days (≥1 mm) | Result | Our station (source, distance) |")
    print("|---|---|---|---|---|---|---|")
    for r in rows:
        print(r)
    print(f"\n{len(rows) - fails} of {len(rows)} rows within ±{TOL_T} °C (and ±{TOL_W} rainy days where compared).")
    print("\nReference sources:")
    for name, cc, src, _ in REF:
        print(f"- {name}: {src}")


if __name__ == "__main__":
    main()
