"""Step 4: sanity-check the matched climate data and write data/cities.json for the page.

Drops any city whose numbers fail a plausibility check (a high below its low, a dew
point well above the mean temperature, more rainy days than days, and so on), then
writes one compact JSON file. Temperatures, rainy days and dew points are stored as
tenths (integers) to keep the file small.

python3 -I 04_build.py --raw RAW --work WORK
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import REGIONS, args, load_json, save_json  # noqa: E402

DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
RENAME = {"Dārjiling": "Darjeeling", "Ulan Bator": "Ulaanbaatar", "Panjim": "Panaji"}
US_LIKE = {"US", "PR", "VI", "GU", "AS", "MP"}


def problems(r):
    out = []
    for m in range(12):
        hi, lo, p, w, d = r["hi"][m], r["lo"][m], r["prcp"][m], r["wet"][m], r["dew"][m]
        if not (-45 <= lo <= hi <= 50):
            out.append(f"month {m + 1}: high {hi:.1f} / low {lo:.1f}")
        if not (0 <= p <= 2500):
            out.append(f"month {m + 1}: rain {p}")
        if not (0 <= w <= DAYS[m] + 0.5):
            out.append(f"month {m + 1}: rainy days {w}")
        if w > 2 and p < w * 0.5:
            out.append(f"month {m + 1}: {w:.1f} rainy days but only {p:.1f} mm")
        if p > 20 and w < 0.2:
            out.append(f"month {m + 1}: {p:.0f} mm on no rainy days")
        if d > (hi + lo) / 2 + 2.5:
            out.append(f"month {m + 1}: dew point {d:.1f} above mean temperature")
    return out


def main():
    a = args()
    cands = load_json(os.path.join(a.work, "candidates.json"))
    clim = load_json(os.path.join(a.work, "climate.json"))

    kept, rejected = [], {}
    for c in cands:
        r = clim.get(str(c["id"]))
        if not r:
            continue
        bad = problems(r)
        if bad:
            rejected[f"{c['name']} ({c['cc']})"] = bad[:3]
            continue
        kept.append((c, r))

    # Show a state for US cities; elsewhere add the province only to tell same-named cities apart
    seen = {}
    for c, _ in kept:
        seen.setdefault((RENAME.get(c["name"], c["name"]), c["cc"]), []).append(c)

    countries = {}
    country_names = load_country_names(a.raw)
    out = []
    for c, r in kept:
        name = RENAME.get(c["name"], c["name"])
        admin = ""
        if c["cc"] == "US":
            admin = c["admin1"]
        elif len(seen[(name, c["cc"])]) > 1:
            admin = c["admin1_name"]
        countries[c["cc"]] = country_names.get(c["cc"], c["country"])
        rec = {
            "i": c["id"],
            "n": name,
            "a": admin,
            "c": c["cc"],
            "r": REGIONS.index(c["region"]),
            "lat": round(c["lat"], 3),
            "lon": round(c["lon"], 3),
            "p": c["pop"],
            "h": [round(v * 10) for v in r["hi"]],
            "l": [round(v * 10) for v in r["lo"]],
            "pr": [round(v) for v in r["prcp"]],
            "w": [round(v * 10) for v in r["wet"]],
            "d": [round(v * 10) for v in r["dew"]],
            "st": tidy_station(r["station"]),
            "sk": round(r["km"], 1),
            "src": r["src"],
        }
        if c.get("dest"):
            rec["t"] = 1
        if r.get("wet_src") and r["wet_src"] != r["src"]:
            rec["ws"] = r["wet_src"]
        if r.get("dew_src") and r["dew_src"] != r["src"]:
            rec["ds"] = r["dew_src"]
        if r.get("rain_station"):
            rec["rs"] = f"{tidy_station(r['rain_station'])} ({r['rain_km']} km)"
        if r.get("sun"):
            rec["s"] = [round(v) for v in r["sun"]]
        out.append(rec)

    out.sort(key=lambda x: -x["p"])
    data = {"regions": REGIONS, "countries": dict(sorted(countries.items())), "cities": out}
    path = os.path.join(a.out, "cities.json")
    save_json(path, data, compact=True)
    save_json(os.path.join(a.work, "rejected.json"), rejected)
    print("cities written:", len(out), " rejected by checks:", len(rejected))
    for k, v in list(rejected.items())[:15]:
        print("  ", k, v)
    print("file size:", os.path.getsize(path) // 1024, "KB")
    by = {}
    for x in out:
        by[REGIONS[x["r"]]] = by.get(REGIONS[x["r"]], 0) + 1
    for k, v in sorted(by.items(), key=lambda t: -t[1]):
        print(f"  {v:4d}  {k}")
    src = {}
    for x in out:
        src[x["src"]] = src.get(x["src"], 0) + 1
    print("sources:", src)


def tidy_station(name):
    """Station names arrive in many styles (ALL CAPS, CamelCase, underscores)."""
    import re

    s = name.replace("_", " ").strip()
    s = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", s)  # CamelCase -> words
    if s.isupper() or s.islower():
        s = s.title()
    s = re.sub(r"\bAp\b", "Airport", s)
    s = re.sub(r"\bIntl\b", "International", s)
    s = re.sub(r"\s+", " ", s)
    return s


def load_country_names(raw):
    names = {}
    for line in open(os.path.join(raw, "geonames", "countryInfo.txt"), encoding="utf-8"):
        if line.startswith("#"):
            continue
        f = line.rstrip("\n").split("\t")
        names[f[0]] = f[4]
    # shorter everyday names
    names.update({"US": "United States", "GB": "United Kingdom", "KR": "South Korea", "KP": "North Korea",
                  "RU": "Russia", "IR": "Iran", "SY": "Syria", "LA": "Laos", "VN": "Vietnam", "BO": "Bolivia",
                  "VE": "Venezuela", "TZ": "Tanzania", "MD": "Moldova", "CD": "DR Congo", "CG": "Congo",
                  "CZ": "Czechia", "MK": "North Macedonia", "PS": "Palestine", "TW": "Taiwan", "BN": "Brunei",
                  "FM": "Micronesia", "HK": "Hong Kong", "MO": "Macao", "CI": "Côte d'Ivoire", "TR": "Türkiye"})
    return names


if __name__ == "__main__":
    main()
