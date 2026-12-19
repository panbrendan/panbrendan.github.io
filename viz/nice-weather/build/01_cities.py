"""Step 1: pick candidate cities from GeoNames cities15000.

Order of priority: the hand-picked travel destinations, then national capitals, then
every other city by population. Each country gets a quota (from its population and
area) and cities keep a minimum spacing, so the map is not all Europe, India and China.
We pick more candidates than we need, because step 2 drops cities with no good station.

python3 -I 01_cities.py --raw RAW --work WORK
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import Grid, args, haversine_km, region_for, save_json  # noqa: E402
from destinations import parse as parse_destinations  # noqa: E402

KEEP_CODES = {"PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLC", "PPLG", "PPLS", "PPLL", "PPLR", "PPLF"}


def main():
    a = args()
    gn = os.path.join(a.raw, "geonames")

    countries = {}
    for line in open(os.path.join(gn, "countryInfo.txt"), encoding="utf-8"):
        if line.startswith("#"):
            continue
        f = line.rstrip("\n").split("\t")
        countries[f[0]] = {
            "name": f[4],
            "area": float(f[6] or 0),
            "pop": int(f[7] or 0),
            "continent": f[8],
        }

    admin1 = {}
    for line in open(os.path.join(gn, "admin1CodesASCII.txt"), encoding="utf-8"):
        f = line.rstrip("\n").split("\t")
        admin1[f[0]] = f[1]

    cities = []
    for line in open(os.path.join(gn, "cities15000.txt"), encoding="utf-8"):
        f = line.rstrip("\n").split("\t")
        if f[7] not in KEEP_CODES:
            continue
        cc = f[8]
        if cc not in countries or cc == "AQ":
            continue
        lat, lon = float(f[4]), float(f[5])
        dem = int(f[16]) if f[16] not in ("", "-9999") else None
        elev = int(f[15]) if f[15] else dem
        cities.append({
            "id": int(f[0]),
            "name": f[1],
            "ascii": f[2],
            "alt": f[3],
            "lat": lat,
            "lon": lon,
            "fcode": f[7],
            "cc": cc,
            "admin1": f[10],
            "admin1_name": admin1.get(f"{cc}.{f[10]}", ""),
            "pop": int(f[14] or 0),
            "elev": elev,
            "tz": f[17],
        })
    print("cities15000 usable:", len(cities))

    # --- destinations -------------------------------------------------------
    by_cc = {}
    for c in cities:
        by_cc.setdefault(c["cc"], []).append(c)
    forced = []
    missing = []
    for name, cc, adm in parse_destinations():
        pool = by_cc.get(cc, [])
        if adm:
            pool = [c for c in pool if c["admin1"] == adm]
        exact = [c for c in pool if name in (c["name"], c["ascii"])]
        alt = [c for c in pool if name in c["alt"].split(",")]
        hits = exact or alt
        if not hits:
            missing.append(f"{name}|{cc}")
            continue
        best = max(hits, key=lambda c: c["pop"])
        if best["id"] not in {c["id"] for c in forced}:
            forced.append(best)
    print("destinations matched:", len(forced), "missing:", missing)
    forced_ids = {c["id"] for c in forced}

    # --- quotas -----------------------------------------------------------------
    # The site's visitors are mostly in the US, so the US and Canada get a denser net.
    OVERRIDE = {"US": 110, "CA": 32}

    def quota(cc):
        if cc in OVERRIDE:
            return OVERRIDE[cc]
        info = countries[cc]
        q = 1.7 * math.sqrt(info["pop"] / 1e6) + 0.9 * math.sqrt(info["area"] / 1e5)
        return max(1, min(70, round(q)))

    def prio(c):
        p = math.log10(max(c["pop"], 1000))
        if c["fcode"] == "PPLC":
            p += 2.0
        elif c["fcode"] == "PPLA":
            p += 0.35
        return p

    rest = sorted((c for c in cities if c["id"] not in forced_ids), key=prio, reverse=True)
    chosen = list(forced)
    count = {}  # destinations do not count toward a country's quota

    grid_items = list(chosen)
    grid = Grid(grid_items)

    def spacing(c):
        # big cities may sit closer together; small towns need more room
        if c["pop"] >= 3_000_000:
            return 45
        if c["pop"] >= 1_000_000:
            return 70
        if c["pop"] >= 300_000:
            return 95
        return 120

    for c in rest:
        cc = c["cc"]
        if c["fcode"] != "PPLC" and count.get(cc, 0) >= quota(cc):
            continue
        if c["fcode"] != "PPLC" and grid.near(c["lat"], c["lon"], spacing(c)):
            continue
        if c["fcode"] == "PPLC" and grid.near(c["lat"], c["lon"], 15):
            continue
        chosen.append(c)
        count[cc] = count.get(cc, 0) + 1
        grid.cells.setdefault((math.floor(c["lat"]), math.floor(c["lon"])), []).append(c)

    for c in chosen:
        info = countries[c["cc"]]
        c["country"] = info["name"]
        c["region"] = region_for(c["cc"], info["continent"], c["lon"])
    chosen = [c for c in chosen if c["region"]]  # drops the sub-Antarctic islands
    for c in chosen:
        c["dest"] = c["id"] in forced_ids
        c["prio"] = (3 if c["dest"] else 0) + prio(c)
        del c["alt"]

    chosen.sort(key=lambda c: -c["prio"])
    by_region = {}
    for c in chosen:
        by_region[c["region"]] = by_region.get(c["region"], 0) + 1
    print("candidates:", len(chosen))
    for r, n in sorted(by_region.items(), key=lambda t: -t[1]):
        print(f"  {n:4d}  {r}")
    save_json(os.path.join(a.work, "candidates.json"), chosen)


if __name__ == "__main__":
    main()
