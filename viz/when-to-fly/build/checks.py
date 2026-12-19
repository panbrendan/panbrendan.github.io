"""Step 4: check the page's numbers against BTS and against themselves.

    python3 -I checks.py <raw dir> <agg.pkl> <data dir> <out CHECKS.md>

Re-reads the raw BTS files (a separate path from aggregate.py), compares them
with the totals BTS publishes, and confirms the shipped JSON adds back up to
the raw files. Writes CHECKS.md and data/checks.json (the short table shown on
the page). Exits 1 if any check fails.
"""
import csv
import io
import json
import os
import pickle
import sys
import zipfile
from collections import Counter, defaultdict

raw_dir, agg_path, data_dir, out_md = sys.argv[1:5]
A = pickle.load(open(agg_path, "rb"))
results = []  # (name, ok, detail lines)
page_rows = []  # (label, bts, ours) for the page


def check(name, ok, lines):
    results.append((name, ok, lines))
    print(("PASS " if ok else "FAIL ") + name)
    for ln in lines:
        print("   ", ln)


def rows_of(path):
    with zipfile.ZipFile(path) as z:
        name = [n for n in z.namelist() if n.lower().endswith(".csv")][0]
        with z.open(name) as raw:
            f = io.TextIOWrapper(raw, encoding="latin-1", newline="")
            r = csv.reader(f)
            header = [h.strip() for h in next(r)]
            ix = {h: i for i, h in enumerate(header)}
            for row in r:
                yield ix, row


def mkt(y, m):
    return os.path.join(raw_dir, f"mkt_{y}_{m}.zip")


num = lambda s: float(s) if s else 0.0

# ── BTS's published figures ──────────────────────────────────────────────────
# From BTS TranStats, "Airline On-Time Statistics and Delay Causes", tabular view
# (https://www.transtats.bts.gov/ot_delay/OT_DelayCause1.asp?20=E), queried
# 2026-12-19 for all carriers, one month at a time. "Total operations" are
# scheduled flights; "on time" are arrivals less than 15 minutes late;
# delayed minutes are the five cause columns summed over the month.
BTS_NATIONAL = {
    (2024, 11): dict(ops=614597, on_time=521625, canc=2804, div=908,
                     minutes=dict(carrier=2063492, weather=305657, nas=1229874, security=8471, late=2065335)),
    (2025, 1): dict(ops=599013, on_time=469352, canc=18740, div=1316,
                    minutes=dict(carrier=2770597, weather=716197, nas=1552267, security=10907, late=2822249)),
    (2026, 9): dict(ops=630177, on_time=482455, canc=5691, div=1966,
                    minutes=dict(carrier=2928521, weather=470000, nas=2417430, security=9591, late=4172604)),
    (2026, 10): dict(ops=686950, on_time=548214, canc=3344, div=1300,
                     minutes=dict(carrier=3074599, weather=296909, nas=1590753, security=12613, late=4067928)),
}
# Same page, one airport at a time.
BTS_AIRPORT = {
    ("IAD", 2025, 12): dict(ops=7565, on_time=5696, canc=87, div=3),
    ("IAD", 2026, 6): dict(ops=7901, on_time=6475, canc=88, div=9),
    ("IAD", 2026, 10): dict(ops=8044, on_time=6934, canc=15, div=15),
    ("ATL", 2026, 10): dict(ops=30295, on_time=26396, canc=66, div=24),
}
CAUSE_COLS = dict(carrier="CarrierDelay", weather="WeatherDelay", nas="NASDelay",
                  security="SecurityDelay", late="LateAircraftDelay")


def month_stats(y, m, airports=()):
    """National and per-airport (as origin and as destination) counts for one month."""
    nat = dict(ops=0, on_time=0, canc=0, div=0, bad=0, minutes=Counter())
    ap = {a: {"dep": Counter(), "arr": Counter()} for a in airports}
    for ix, row in rows_of(mkt(y, m)):
        c = num(row[ix["Cancelled"]]) == 1
        v = num(row[ix["Diverted"]]) == 1
        a15 = row[ix["ArrDel15"]]
        ot = (not c) and (not v) and a15 != "" and float(a15) == 0
        dd = row[ix["DepDelay"]]
        bad = c or (dd != "" and float(dd) >= 30)
        nat["ops"] += 1; nat["on_time"] += ot; nat["canc"] += c; nat["div"] += v; nat["bad"] += bad
        for k, col in CAUSE_COLS.items():
            val = row[ix[col]]
            if val:
                nat["minutes"][k] += float(val)
        for side, code in (("dep", row[ix["Origin"]]), ("arr", row[ix["Dest"]])):
            if code in ap:
                s = ap[code][side]
                s["ops"] += 1; s["on_time"] += ot; s["canc"] += c; s["div"] += v; s["bad"] += bad
    return nat, ap


# ── 1. National monthly totals vs BTS ────────────────────────────────────────
nat_cache = {}
ap_wanted = defaultdict(set)
for (code, y, m) in BTS_AIRPORT:
    ap_wanted[(y, m)].add(code)
for ym in sorted(set(BTS_NATIONAL) | set(ap_wanted)):
    if os.path.exists(mkt(*ym)):
        nat_cache[ym] = month_stats(*ym, airports=ap_wanted.get(ym, ()))

for ym, ref in BTS_NATIONAL.items():
    nat, _ = nat_cache[ym]
    lines, ok = [], True
    for k in ("ops", "on_time", "canc", "div"):
        same = nat[k] == ref[k]
        ok &= same
        lines.append(f"{k:8s} BTS {ref[k]:>9,}  ours {nat[k]:>9,}  {'same' if same else 'DIFFERENT'}")
    for k, v in ref["minutes"].items():
        ours = round(nat["minutes"][k])
        same = ours == v
        ok &= same
        lines.append(f"{k:8s} delay minutes BTS {v:>10,}  ours {ours:>10,}  {'same' if same else 'DIFFERENT'}")
    lines.append(f"on-time arrival {100*ref['on_time']/ref['ops']:.2f}% (BTS) vs {100*nat['on_time']/nat['ops']:.2f}% (ours); "
                 f"canceled {100*ref['canc']/ref['ops']:.2f}% vs {100*nat['canc']/nat['ops']:.2f}%")
    lines.append(f"this page's main number for the month: {100*nat['bad']/nat['ops']:.1f}% left 30+ min late or were canceled")
    check(f"National totals, {ym[0]}-{ym[1]:02d}, match BTS", ok, lines)
    label = f"U.S., {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][ym[1]-1]} {ym[0]}"
    fmt = lambda d: f"{d['ops']:,} / {100*d['on_time']/d['ops']:.2f}% / {100*d['canc']/d['ops']:.2f}%"
    page_rows.append([f"{label}: flights / on time / canceled", fmt(ref), fmt(nat)])

# ── 2. Airport monthly totals vs BTS ─────────────────────────────────────────
for (code, y, m), ref in BTS_AIRPORT.items():
    _, ap = nat_cache[(y, m)]
    lines, ok_any = [], False
    for side in ("arr", "dep"):
        s = ap[code][side]
        same = all(s[k] == ref[k] for k in ("ops", "on_time", "canc", "div"))
        ok_any |= same if side == "arr" else False
        lines.append(f"{'arrivals at' if side == 'arr' else 'departures from'} {code}: ops {s['ops']:,}, on time {s['on_time']:,}, "
                     f"canceled {s['canc']:,}, diverted {s['div']:,}  ->  {'same as BTS' if same else 'differs from BTS'}")
    lines.insert(0, f"BTS: ops {ref['ops']:,}, on time {ref['on_time']:,}, canceled {ref['canc']:,}, diverted {ref['div']:,}")
    lines.append("BTS's airport table counts flights arriving at the airport; this page groups by departure airport, "
                 "so the departure line is shown for scale.")
    check(f"{code} {y}-{m:02d} (BTS airport table, arrivals) matches", ok_any, lines)
    s = ap[code]["arr"]
    mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1]
    page_rows.append([f"Flights landing at {code}, {mon} {y}: flights / on time", f"{ref['ops']:,} / {100*ref['on_time']/ref['ops']:.2f}%",
                      f"{s['ops']:,} / {100*s['on_time']/s['ops']:.2f}%"])

# ── 3. Row counts per month: raw lines vs parsed rows vs shipped data ───────
lines, ok = [], True
index = json.load(open(os.path.join(data_dir, "index.json")))
shipped_by_origin = {}
for name in os.listdir(os.path.join(data_dir, "a")):
    sh = json.load(open(os.path.join(data_dir, "a", name)))
    c, rm, rh = sh["c"], sh["rm"], sh["rh"]
    n_c = sum(c[i + 3] for i in range(0, len(c), 12))
    n_rm = sum(rm[i + 3] for i in range(0, len(rm), 7))
    n_rh = sum(rh[i + 3] for i in range(0, len(rh), 5))
    shipped_by_origin[sh["o"]] = (n_c, n_rm, n_rh)
total_lines = 0
for (y, m, fname) in A["files"]:
    with zipfile.ZipFile(os.path.join(raw_dir, fname)) as z:
        name = [n for n in z.namelist() if n.lower().endswith(".csv")][0]
        with z.open(name) as raw:
            nl = 0
            while True:
                b = raw.read(1 << 22)
                if not b:
                    break
                nl += b.count(b"\n")
    data_lines = nl - 1  # header
    parsed = A["rows_per_month"][(y, m)]
    same = data_lines == parsed
    ok &= same
    total_lines += data_lines
    lines.append(f"{y}-{m:02d}: {data_lines:>8,} lines in the CSV, {parsed:>8,} rows counted  {'same' if same else 'DIFFERENT'}")
check("Every CSV line is counted, every month", ok, lines)

# ── 4. No flights lost between the raw files and the shipped JSON ────────────
idx_total = sum(r[5] for r in index["airports"])
with_shard = {r[0]: r[5] for r in index["airports"] if r[9]}
lines = []
ok = idx_total == total_lines == index["nat"]["t"][0]
lines.append(f"raw CSV rows {total_lines:,}; sum of departures over all airports in index.json {idx_total:,}; "
             f"U.S. total in index.json {index['nat']['t'][0]:,}")
bad_shards = [o for o, (a, b, c) in shipped_by_origin.items() if not (a == b == c == with_shard.get(o))]
ok &= not bad_shards and set(shipped_by_origin) == set(with_shard)
lines.append(f"{len(shipped_by_origin)} shards; in each, the hour x month table, the route x month table and the route x hour "
             f"table all add up to that airport's departures in index.json: {'yes' if not bad_shards else 'NO: ' + ', '.join(bad_shards)}")
in_shards = sum(v[0] for v in shipped_by_origin.values())
no_shard = len([r for r in index["airports"] if r[5] > 0 and not r[9]])
lines.append(f"flights from airports with a shard: {in_shards:,} ({100*in_shards/total_lines:.2f}% of all); "
             + (f"the rest leave from {no_shard} airports without a shard" if no_shard else
                f"every one of the {len(with_shard)} airports with a departure has its own shard"))
ok &= in_shards == total_lines or no_shard > 0
check("No flights lost in aggregation", ok, lines)

# ── 5. Time zones: BTS times are local, and the page's hours use them as-is ──
# (a) DepTime - CRSDepTime equals DepDelay (mod 24 h) on every departed flight
#     -> both clocks are the same local clock.
# (b) CRSArrTime - CRSDepTime - CRSElapsedTime equals the time-zone gap between
#     the two airports -> the times are local at each end, not UTC or Eastern.
ym = (2026, 10)
mism = 0; departed = 0; dst = 0
gaps = defaultdict(Counter)
hour_check = Counter()
for ix, row in rows_of(mkt(*ym)):
    dt, crs, dd = row[ix["DepTime"]], row[ix["CRSDepTime"]], row[ix["DepDelay"]]
    if dt and dd:
        departed += 1
        t1 = (int(dt) // 100) * 60 + int(dt) % 100
        t0 = (int(crs) // 100) * 60 + int(crs) % 100
        r = (t1 - t0 - int(float(dd))) % 1440
        if r == 1380 and row[ix["FlightDate"]] == "2026-10-31":
            dst += 1  # left after 2 am on Nov 1, when clocks fell back an hour
        elif r != 0:
            mism += 1
    o, d = row[ix["Origin"]], row[ix["Dest"]]
    if o == "IAD" and d in ("ORD", "DEN", "LAX", "HNL", "SFO"):
        ca, el = row[ix["CRSArrTime"]], row[ix["CRSElapsedTime"]]
        if ca and el:
            a = (int(ca) // 100) * 60 + int(ca) % 100
            s = (int(crs) // 100) * 60 + int(crs) % 100
            g = ((a - s - int(float(el)) + 720) % 1440) - 720
            gaps[d][g] += 1
    if o == "IAD":
        hour_check[(int(crs) // 100) % 24] += 1
lines = [f"(a) {departed:,} departed flights in {ym[0]}-{ym[1]:02d}: DepTime - CRSDepTime = DepDelay on all but {mism + dst:,}. "
         f"{dst:,} of those were scheduled on Oct 31 and left after 2 am on Nov 1, when clocks fell back: their gap is exactly "
         f"one hour, which is what local times must show. Unexplained: {mism:,}."]
expect = {"ORD": -60, "DEN": -120, "LAX": -180, "SFO": -180, "HNL": -360}
ok = mism == 0
for d, cnt in gaps.items():
    top, k = cnt.most_common(1)[0]
    share = k / sum(cnt.values())
    good = top == expect[d] and share > 0.99
    ok &= good
    lines.append(f"(b) IAD to {d}: scheduled arrival - departure - scheduled flight time = {top} min on {100*share:.1f}% of "
                 f"{sum(cnt.values()):,} flights (expected {expect[d]}, the time-zone gap in October)")
early = ", ".join(f"{h}:00 {hour_check[h]:,}" for h in (3, 4, 5, 6, 7))
lines.append(f"(c) IAD departures in {ym[0]}-{ym[1]:02d} by scheduled hour: {early}. The first bank is at 6-7 am, as on "
             "the airport's own board; in UTC it would show at 10-11.")
check("Times are local at each airport", ok, lines)

# ── 6. Marketing vs reporting-carrier table (if downloaded) ────────────────
# The marketing table (used here) should hold every flight in BTS's older
# reporting-carrier table, plus regional flights whose operator does not report
# on its own.
rep = os.path.join(raw_dir, "rep_2026_10.zip")
if os.path.exists(rep):
    by_m, by_r = Counter(), Counter()
    for ix, row in rows_of(mkt(2026, 10)):
        by_m[row[ix["Operating_Airline"]]] += 1
    for ix, row in rows_of(rep):
        by_r[row[ix["Reporting_Airline"]]] += 1
    shared = sorted(set(by_m) & set(by_r))
    only_m = sorted(set(by_m) - set(by_r))
    only_r = sorted(set(by_r) - set(by_m))
    worst = max(abs(by_m[k] - by_r[k]) / by_r[k] for k in shared)
    ok = not only_r and worst < 0.001
    extra = sum(by_m[k] for k in only_m)
    lines = [f"rows: marketing table {sum(by_m.values()):,} (= BTS's published total), reporting table {sum(by_r.values()):,}",
             f"{len(shared)} operators in both: counts agree within {100*worst:.3f}% each "
             f"(net difference {sum(by_m[k] for k in shared) - sum(by_r.values()):+,} flights)",
             "only in the marketing table: " + ", ".join(f"{k} {by_m[k]:,}" for k in only_m) +
             f" = {extra:,} flights ({100*extra/sum(by_m.values()):.1f}%), regional airlines that fly for a brand but do not report on their own",
             f"only in the reporting table: {', '.join(only_r) if only_r else 'none'}"]
    check("Marketing-carrier table holds every reporting-carrier flight, plus the regionals (2026-10)", ok, lines)

# ── 7. The page's own numbers: one shard re-computed from raw ───────────────
sh = json.load(open(os.path.join(data_dir, "a", "IAD.json")))
c = sh["c"]
ua = sh["al"].index("UA")
HOUR = 17
n7 = sum(c[i + 3] for i in range(0, len(c), 12) if c[i] == ua and c[i + 2] == HOUR)
b7 = sum(c[i + 4] for i in range(0, len(c), 12) if c[i] == ua and c[i + 2] == HOUR)
rn = rb = 0
for (y, m, fname) in A["files"]:
    for ix, row in rows_of(os.path.join(raw_dir, fname)):
        if row[ix["Origin"]] != "IAD" or row[ix["Marketing_Airline_Network"]] != "UA":
            continue
        if int(row[ix["CRSDepTime"]]) // 100 != HOUR:
            continue
        rn += 1
        c_ = num(row[ix["Cancelled"]]) == 1
        dd = row[ix["DepDelay"]]
        rb += 1 if (c_ or (dd != "" and float(dd) >= 30)) else 0
check("IAD, United, 5 pm departures: shipped shard equals a fresh count from the raw files", rn == n7 and rb == b7,
      [f"raw: {rn:,} flights, {rb:,} left 30+ min late or canceled ({100*rb/rn:.1f}%); shard: {n7:,} and {b7:,}"])

# ── Write CHECKS.md and the page table ───────────────────────────────────────
months = [f"{y}-{m:02d}" for (y, m, f) in A["files"]]
with open(out_md, "w") as f:
    f.write("# When to fly: accuracy checks\n\n")
    f.write("Made by `build/checks.py`, which re-reads the raw BTS files on its own path and compares them with\n"
            "BTS's published totals and with the JSON the page ships. Run it after `aggregate.py` and `export.py`.\n\n")
    f.write(f"Data: BTS Marketing Carrier On-Time Performance, {months[0]} to {months[-1]} ({len(months)} months, "
            f"{total_lines:,} flights).\n\n")
    f.write("BTS reference figures come from TranStats, *Airline On-Time Statistics and Delay Causes*, tabular view\n"
            "(<https://www.transtats.bts.gov/ot_delay/OT_DelayCause1.asp?20=E>), queried 2026-12-19, all carriers,\n"
            "one month at a time. The DOT Air Travel Consumer Report PDFs and the BTS newsroom were not reachable\n"
            "from the build machine (HTTP 403), so this TranStats page, which BTS builds from the same Form 234\n"
            "reports, is the published source used.\n\n")
    f.write(f"**Result: {sum(1 for r in results if r[1])} of {len(results)} checks pass.**\n\n")
    for i, (name, ok, lines) in enumerate(results, 1):
        f.write(f"## {i}. {'PASS' if ok else 'FAIL'}: {name}\n\n")
        for ln in lines:
            f.write(f"- {ln}\n")
        f.write("\n")
    f.write("## Method notes\n\n"
            f"- Same-day correlation used for the likely ranges: rho = {A['rho']:.4f} (ANOVA estimator over "
            "airport-airline-day groups, all months).\n"
            f"- Rows with Duplicate = Y: {sum(A['dups'].values())}. Rows not canceled but without a departure delay: {A['missing_dep']}.\n")
json.dump(page_rows, open(os.path.join(data_dir, "checks.json"), "w"), separators=(",", ":"))
failed = [r[0] for r in results if not r[1]]
print(f"{len(results) - len(failed)} of {len(results)} checks pass")
sys.exit(1 if failed else 0)
