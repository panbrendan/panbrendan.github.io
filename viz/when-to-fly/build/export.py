"""Step 2: write the page's data files from the counts.

    python3 -I export.py <agg.pkl> <ourairports airports.csv> <L_UNIQUE_CARRIERS.csv> <out data dir>

Writes:
  data/index.json         every airport (name, city, location, totals), airline
                          names, the U.S. baseline, and the method constants
  data/a/<CODE>.json      one shard per departure airport (every airport with a
                          departure), loaded when a visitor picks that airport
  data/other-airports.json  airports that are NOT in the data (U.S. airports with
                          scheduled service but no reporting airline, and large and
                          medium airports abroad), so the search can say why one is
                          missing; loaded only when a search finds nothing

Shard layout (flat integer arrays, to keep them small):
  al  airline codes; "ai" below is an index into this list
  c   stride 12: ai, month, hour, n, bad, canc, ot,
                 carrier min, weather min, NAS min, security min, late-aircraft min
  d   destination codes; "di" below is an index into this list
  rm  stride 7: di, ai, month, n, bad, canc, ot
  rh  stride 5: di, ai, hour, n, bad
"""
import csv
import json
import os
import pickle
import sys
from collections import defaultdict

agg_path, oa_path, carriers_path, out_dir = sys.argv[1:5]
A = pickle.load(open(agg_path, "rb"))

MIN_AIRPORT = 1      # every airport with a departure gets a shard (small ones show mostly empty cells)
MIN_CELL = 40        # the page hides any figure based on fewer flights

# ── Airport codes that changed: merge by DOT airport ID, keep the newest code ──
id_codes = defaultdict(dict)  # id -> {code: last seen}
for code, ids in A["code_ids"].items():
    for aid, last in ids.items():
        id_codes[aid][code] = max(last, id_codes[aid].get(code, (0, 0)))
alias = {}
for aid, codes in id_codes.items():
    if len(codes) > 1:
        newest = max(codes, key=lambda c: codes[c])
        for c in codes:
            if c != newest:
                alias[c] = newest
if alias:
    print("merged airport codes:", alias)
canon = lambda c: alias.get(c, c)


def remap(table, positions):
    out = defaultdict(lambda: None)
    for key, val in table.items():
        k = list(key)
        for p in positions:
            k[p] = canon(k[p])
        k = tuple(k)
        if out[k] is None:
            out[k] = list(val)
        else:
            out[k] = [a + b for a, b in zip(out[k], val)]
    return dict(out)


cube = remap(A["cube"], [0])
ram = remap(A["ram"], [0, 1])
rah = remap(A["rah"], [0, 1])
oym = remap(A["oym"], [0])
city = {canon(k): v for k, v in A["city"].items()}

# ── Airport names and locations (OurAirports, public domain) ──
by_iata, by_ident = {}, {}
oa_rows = []
with open(oa_path, encoding="utf-8") as f:
    for r in csv.DictReader(f):
        oa_rows.append(r)
        if r["iata_code"]:
            by_iata.setdefault(r["iata_code"], r)
        by_ident[r["ident"]] = r
        if r["gps_code"]:
            by_ident.setdefault(r["gps_code"], r)


def find_airport(code):
    r = by_iata.get(code)
    if r:
        return r
    for ident in ("K" + code, "P" + code, "T" + code, code):  # renamed codes, AK/HI/PR idents
        r = by_ident.get(ident)
        if r and r["iso_country"] in ("US", "PR", "VI", "GU", "MP", "AS"):
            return r
    return None


def short_name(name):
    for tail in (" Airport",):
        if name.endswith(tail):
            name = name[: -len(tail)]
    return name


# ── Airline names ──
bts_names = {}
with open(carriers_path, encoding="latin-1") as f:
    for r in csv.DictReader(f):
        bts_names[r["Code"]] = r["Description"]
BRAND = {
    "AA": "American", "AS": "Alaska", "B6": "JetBlue", "DL": "Delta", "F9": "Frontier",
    "G4": "Allegiant", "HA": "Hawaiian", "NK": "Spirit", "UA": "United", "WN": "Southwest",
    "MX": "Breeze", "XP": "Avelo", "SY": "Sun Country", "VX": "Virgin America",
}
OPERATOR = {
    "MQ": "Envoy", "OH": "PSA", "OO": "SkyWest", "PT": "Piedmont", "YX": "Republic",
    "ZW": "Air Wisconsin", "QX": "Horizon", "9E": "Endeavor", "C5": "CommuteAir",
    "G7": "GoJet", "YV": "Mesa", "EV": "ExpressJet", "AX": "Trans States",
}

airline_n = defaultdict(int)
for (o, a, m, h), v in cube.items():
    airline_n[a] += v[0]
airlines = {}
for a in sorted(airline_n, key=lambda x: -airline_n[x]):
    ops = sorted(((op, n) for (b, op), n in A["brand_ops"].items() if b == a and op != a),
                 key=lambda t: -t[1])
    months = sorted((y, m) for (b, y, m) in A["brand_ym"] if b == a)
    airlines[a] = {
        "name": BRAND.get(a, bts_names.get(a, a)),
        "full": bts_names.get(a, a),
        "n": airline_n[a],
        "ops": [OPERATOR.get(op, bts_names.get(op, op)) for op, n in ops if n >= 1000],
        "first": "%d-%02d" % months[0], "last": "%d-%02d" % months[-1],
    }

# ── Airports ──
totals = defaultdict(lambda: [0, 0, 0, 0])
for (o, y, m), v in oym.items():
    t = totals[o]
    for i in range(4):
        t[i] += v[i]
codes = set(totals) | {d for (o, d, a, m) in ram}
airports = []
missing = []
for code in codes:
    r = find_airport(code)
    if not r:
        missing.append(code)
        continue
    t = totals.get(code, [0, 0, 0, 0])
    airports.append([
        code, short_name(r["name"]), city.get(code, r["municipality"]),
        round(float(r["latitude_deg"]), 3), round(float(r["longitude_deg"]), 3),
        t[0], t[1], t[2], t[3], 1 if t[0] >= MIN_AIRPORT else 0,
    ])
if missing:
    raise SystemExit(f"no location for {missing}")
airports.sort(key=lambda r: (-r[5], r[0]))
with_shard = [r[0] for r in airports if r[9]]

# ── U.S. baseline ──
nat_c = defaultdict(lambda: [0, 0, 0, 0])
nat_al = defaultdict(lambda: [0, 0, 0, 0])
for (o, a, m, h), v in cube.items():
    x = nat_c[(m, h)]
    y = nat_al[a]
    for i in range(4):
        x[i] += v[i]
        y[i] += v[i]
nat_flat = []
for (m, h) in sorted(nat_c):
    nat_flat += [m, h] + nat_c[(m, h)]
nat_t = [sum(v[i] for v in nat_al.values()) for i in range(4)]

months = sorted(A["rows_per_month"])
index = {
    "v": 1,
    "months": ["%d-%02d" % ym for ym in months],
    "rho": round(A["rho"], 4),
    "minCell": MIN_CELL,
    "minAirport": MIN_AIRPORT,
    "airlines": airlines,
    "airports": airports,
    "alias": alias,
    "nat": {"c": nat_flat, "al": {a: v for a, v in nat_al.items()}, "t": nat_t},
}
os.makedirs(os.path.join(out_dir, "a"), exist_ok=True)
with open(os.path.join(out_dir, "index.json"), "w") as f:
    json.dump(index, f, separators=(",", ":"))

# ── Airports not in the data, for the search's "why not" message ──
US_AREAS = ("US", "PR", "VI", "GU", "MP", "AS")
known = {r[0] for r in airports} | set(alias)
other, seen = [], set()
for r in oa_rows:
    code = r["iata_code"]
    if not code or len(code) != 3 or code in known or code in seen or r["scheduled_service"] != "yes":
        continue
    us = r["iso_country"] in US_AREAS
    if not us and r["type"] not in ("large_airport", "medium_airport"):
        continue
    seen.add(code)
    # U.S. airports keep their state ("US-CT"); others keep the country code ("GB")
    other.append([code, short_name(r["name"]), r["municipality"], r["iso_region"] if r["iso_country"] == "US" else r["iso_country"]])
# biggest airports first, so a city search ("Toronto") names the main airport
rank = {"large_airport": 0, "medium_airport": 1}
size_of = {r["iata_code"]: rank.get(r["type"], 2) for r in oa_rows if r["iata_code"]}
other.sort(key=lambda o: (size_of.get(o[0], 2), o[0]))
with open(os.path.join(out_dir, "other-airports.json"), "w") as f:
    json.dump(other, f, separators=(",", ":"), ensure_ascii=False)
is_us = lambda o: o[3].startswith("US-") or o[3] in US_AREAS
print(f"other-airports.json: {sum(1 for o in other if is_us(o))} U.S. and {sum(1 for o in other if not is_us(o))} "
      f"foreign airports not in the data, {os.path.getsize(os.path.join(out_dir, 'other-airports.json'))/1024:.0f} KB")

# ── Shards ──
by_origin_c = defaultdict(list)
for k, v in cube.items():
    by_origin_c[k[0]].append((k, v))
by_origin_rm = defaultdict(list)
for k, v in ram.items():
    by_origin_rm[k[0]].append((k, v))
by_origin_rh = defaultdict(list)
for k, v in rah.items():
    by_origin_rh[k[0]].append((k, v))

for name in os.listdir(os.path.join(out_dir, "a")):
    if name.endswith(".json"):
        os.remove(os.path.join(out_dir, "a", name))

sizes = []
for o in with_shard:
    al_n = defaultdict(int)
    for (k, v) in by_origin_c[o]:
        al_n[k[1]] += v[0]
    al = sorted(al_n, key=lambda a: -al_n[a])
    ai = {a: i for i, a in enumerate(al)}
    d_n = defaultdict(int)
    for (k, v) in by_origin_rm[o]:
        d_n[k[1]] += v[0]
    ds = sorted(d_n, key=lambda d: (-d_n[d], d))
    di = {d: i for i, d in enumerate(ds)}
    c = []
    for (k, v) in sorted(by_origin_c[o], key=lambda t: (ai[t[0][1]], t[0][2], t[0][3])):
        c += [ai[k[1]], k[2], k[3]] + v
    rm = []
    for (k, v) in sorted(by_origin_rm[o], key=lambda t: (di[t[0][1]], ai[t[0][2]], t[0][3])):
        rm += [di[k[1]], ai[k[2]], k[3]] + v
    rh = []
    for (k, v) in sorted(by_origin_rh[o], key=lambda t: (di[t[0][1]], ai[t[0][2]], t[0][3])):
        rh += [di[k[1]], ai[k[2]], k[3], v[0], v[1]]
    shard = {"v": 1, "o": o, "al": al, "c": c, "d": ds, "rm": rm, "rh": rh}
    path = os.path.join(out_dir, "a", f"{o}.json")
    with open(path, "w") as f:
        json.dump(shard, f, separators=(",", ":"))
    sizes.append((os.path.getsize(path), o))

sizes.sort(reverse=True)
total = sum(s for s, _ in sizes) + os.path.getsize(os.path.join(out_dir, "index.json"))
print(f"{len(airports)} airports in the index, {len(with_shard)} with a shard (>= {MIN_AIRPORT:,} departures)")
print("largest shards:", ", ".join(f"{o} {s/1024:.0f} KB" for s, o in sizes[:6]))
print(f"index {os.path.getsize(os.path.join(out_dir, 'index.json'))/1024:.0f} KB, all data {total/1024/1024:.2f} MB")
