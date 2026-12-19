"""Step 1: read the BTS monthly zips and count flights.

    python3 -I aggregate.py <raw dir with mkt_YYYY_M.zip> <out agg.pkl>

Reads every row of the BTS "Marketing Carrier On-Time Performance (Beginning
January 2018)" table, one zip per month, and adds it to a few count tables.
Nothing is sampled or dropped: every row lands in every table, so the checks
can prove no flight was lost.

Definitions (used everywhere on the page):
  n     scheduled flights (every row is one scheduled flight; Flights == 1)
  bad   canceled, or left the gate 30+ minutes after the scheduled time
        (DepDelay >= 30). Diverted flights count by their departure delay.
  canc  canceled
  ot    arrived on time: not canceled, not diverted, and less than 15 minutes
        late at the gate (ArrDel15 == 0). This is BTS's own on-time measure,
        with all scheduled flights as the denominator.
  cause minutes: BTS's CarrierDelay, WeatherDelay, NASDelay, SecurityDelay
        and LateAircraftDelay, which carriers report only for flights that
        arrive 15+ minutes late.

All times in the file are local to the airport, so the departure hour is the
hour on the departure board at the origin.
"""
import csv
import io
import os
import pickle
import re
import sys
import zipfile
from collections import defaultdict

raw_dir, out_path = sys.argv[1], sys.argv[2]

files = []
for name in os.listdir(raw_dir):
    m = re.fullmatch(r"mkt_(\d{4})_(\d{1,2})\.zip", name)
    if m:
        files.append((int(m.group(1)), int(m.group(2)), os.path.join(raw_dir, name)))
files.sort()

# (origin, airline, month, hour) -> [n, bad, canc, ot, carrier, weather, nas, security, late]
cube = defaultdict(lambda: [0] * 9)
# (origin, dest, airline, month) -> [n, bad, canc, ot]
ram = defaultdict(lambda: [0] * 4)
# (origin, dest, airline, hour) -> [n, bad, canc, ot]
rah = defaultdict(lambda: [0] * 4)
# (origin, year, month) -> [n, bad, canc, ot]
oym = defaultdict(lambda: [0] * 4)
# (origin, airline, flight date) -> [n, bad]  (for the same-day correlation)
day = defaultdict(lambda: [0, 0])
# origin / dest -> BTS city name ("Washington, DC"), state
city = {}
# code -> {DOT airport ID: last (year, month) seen}; an airport can change its
# code (BTS says to use the ID across years), so export.py merges codes by ID
code_ids = defaultdict(dict)
# (year, month) -> rows read
rows_per_month = {}
# (year, month) -> count of rows flagged Duplicate == "Y"
dups = defaultdict(int)
# operating carriers seen under each marketing brand: (brand, operator) -> n
brand_ops = defaultdict(int)
# (brand, year, month) -> n, to see when a brand starts or stops reporting
brand_ym = defaultdict(int)
missing_dep = 0  # not canceled but no departure delay recorded


def num(s):
    return float(s) if s else 0.0


for year, month, path in files:
    with zipfile.ZipFile(path) as z:
        csv_name = [n for n in z.namelist() if n.lower().endswith(".csv")][0]
        with z.open(csv_name) as raw:
            f = io.TextIOWrapper(raw, encoding="latin-1", newline="")
            r = csv.reader(f)
            header = [h.strip() for h in next(r)]
            ix = {h: i for i, h in enumerate(header)}
            I_Y, I_M = ix["Year"], ix["Month"]
            I_DATE = ix["FlightDate"]
            I_AL = ix["Marketing_Airline_Network"]
            I_OP = ix["Operating_Airline"]
            I_O, I_D = ix["Origin"], ix["Dest"]
            I_OID, I_DID = ix["OriginAirportID"], ix["DestAirportID"]
            I_OC, I_DC = ix["OriginCityName"], ix["DestCityName"]
            I_CRS = ix["CRSDepTime"]
            I_DD = ix["DepDelay"]
            I_C = ix["Cancelled"]
            I_V = ix["Diverted"]
            I_A15 = ix["ArrDel15"]
            I_FL = ix["Flights"]
            I_DUP = ix["Duplicate"]
            I_CAUSE = [ix[k] for k in ("CarrierDelay", "WeatherDelay", "NASDelay",
                                       "SecurityDelay", "LateAircraftDelay")]
            count = 0
            for row in r:
                count += 1
                if int(row[I_Y]) != year or int(row[I_M]) != month:
                    raise SystemExit(f"{path}: row for {row[I_Y]}-{row[I_M]}")
                if num(row[I_FL]) != 1:
                    raise SystemExit(f"{path}: Flights != 1")
                if row[I_DUP] == "Y":
                    dups[(year, month)] += 1
                o, d, a = row[I_O], row[I_D], row[I_AL]
                crs = int(row[I_CRS])
                hour = (crs // 100) % 24
                canc = num(row[I_C]) == 1
                div = num(row[I_V]) == 1
                dd = row[I_DD]
                if canc:
                    bad = 1
                elif dd == "":
                    missing_dep += 1
                    bad = 0
                else:
                    bad = 1 if float(dd) >= 30 else 0
                ot = 1 if (not canc and not div and row[I_A15] != "" and float(row[I_A15]) == 0) else 0
                c = cube[(o, a, month, hour)]
                c[0] += 1
                c[1] += bad
                c[2] += canc
                c[3] += ot
                for k, ci in enumerate(I_CAUSE):
                    v = row[ci]
                    if v:
                        c[4 + k] += int(float(v))
                x = ram[(o, d, a, month)]
                x[0] += 1; x[1] += bad; x[2] += canc; x[3] += ot
                x = rah[(o, d, a, hour)]
                x[0] += 1; x[1] += bad; x[2] += canc; x[3] += ot
                x = oym[(o, year, month)]
                x[0] += 1; x[1] += bad; x[2] += canc; x[3] += ot
                x = day[(o, a, row[I_DATE])]
                x[0] += 1; x[1] += bad
                city[o] = row[I_OC]
                city[d] = row[I_DC]
                code_ids[o][row[I_OID]] = (year, month)
                code_ids[d][row[I_DID]] = (year, month)
                brand_ops[(a, row[I_OP])] += 1
                brand_ym[(a, year, month)] += 1
            rows_per_month[(year, month)] = count
    print(f"{year}-{month:02d}: {count:,} rows", flush=True)

# Same-day correlation (intraclass correlation, ANOVA estimator) of the
# 'bad' outcome among flights of one airline at one airport on one day.
# Flights on the same day share weather and knock-on delays, so they are not
# independent; the page widens its intervals with this.
N = sum(v[0] for v in day.values())
B = sum(v[1] for v in day.values())
p = B / N
k = len(day)
ssw = sum(v[1] - v[1] * v[1] / v[0] for v in day.values())  # within-day sum of squares
ssb = sum(v[1] * v[1] / v[0] for v in day.values()) - B * B / N
n0 = (N - sum(v[0] * v[0] for v in day.values()) / N) / (k - 1)
msb = ssb / (k - 1)
msw = ssw / (N - k)
rho = (msb - msw) / (msb + (n0 - 1) * msw)
print(f"same-day correlation rho = {rho:.4f} over {k:,} airport-airline-days, p = {p:.4f}")

with open(out_path, "wb") as f:
    pickle.dump({
        "files": [(y, m, os.path.basename(p_)) for y, m, p_ in files],
        "cube": dict(cube), "ram": dict(ram), "rah": dict(rah), "oym": dict(oym),
        "city": city, "code_ids": {k: dict(v) for k, v in code_ids.items()}, "rows_per_month": rows_per_month, "dups": dict(dups),
        "brand_ops": dict(brand_ops), "brand_ym": dict(brand_ym),
        "missing_dep": missing_dep, "rho": rho,
    }, f)
print("rows", sum(rows_per_month.values()), "missing dep delay", missing_dep, "dups", dict(dups))
