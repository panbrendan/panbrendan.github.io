"""Step 2: monthly summaries from NOAA GSOD (Global Summary of the Day), 2011-2020.

For each candidate city we read up to ten nearby GSOD stations (within 50 km, similar
height) and keep, per station and calendar month:
  - mean dew point, mean daily max and min temperature (months with 15+ valid days)
  - rain: mean monthly total and mean number of days with >= 1 mm, from months where
    at least 90% of days carry a real precipitation report. GSOD flag "I" (no report)
    and 99.99 count as missing, not as dry days.
A month needs 5 or more qualifying years. Step 3 decides which of these to use.

The ten yearly archives are read straight from the .tar.gz files.

python3 -I 02_gsod.py --raw RAW --work WORK
"""
import csv
import io
import os
import sys
import tarfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import Grid, args, load_json, save_json  # noqa: E402

YEARS = range(2011, 2021)
DAYS_IN = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
WET_IN = 0.04  # inches; GSOD stores hundredths, and 1 mm = 0.039 in


def isd_stations(raw):
    out = []
    with open(os.path.join(raw, "gsod", "isd-history.csv"), encoding="utf-8") as f:
        for r in csv.DictReader(f):
            try:
                lat, lon = float(r["LAT"]), float(r["LON"])
            except ValueError:
                continue
            if (lat == 0 and lon == 0) or r["BEGIN"] > "20140101" or r["END"] < "20190101":
                continue
            try:
                elev = float(r["ELEV(M)"])
                elev = None if elev < -400 else elev
            except ValueError:
                elev = None
            out.append({"id": r["USAF"] + r["WBAN"], "lat": lat, "lon": lon, "elev": elev,
                        "name": r["STATION NAME"].title(), "wmo": r["USAF"][:5] if r["USAF"].endswith("0") else None})
    return out


def main():
    a = args()
    cands = load_json(os.path.join(a.work, "candidates.json"))
    grid = Grid(isd_stations(a.raw))

    want, per_city = {}, {}
    for c in cands:
        opts = []
        for d, s in grid.near(c["lat"], c["lon"], 50):
            dz = abs(s["elev"] - c["elev"]) if (s["elev"] is not None and c.get("elev") is not None) else None
            if dz is not None and dz > (400 if d <= 25 else 150):
                continue
            if dz is None and d > 30:
                continue
            # USAF 99xxxx are marine and other non-synoptic sites, which rarely report dew point
            marine = 15 if s["id"].startswith("99") else 0
            opts.append((d + 0.05 * (dz or 0) + marine, d, s))
        opts.sort(key=lambda t: t[0])
        per_city[c["id"]] = [(round(d, 1), s) for _, d, s in opts[:10]]
        for _, s in per_city[c["id"]]:
            want[s["id"] + ".csv"] = s
    print("GSOD stations to read:", len(want))

    # acc[station][(year, month)] = [n_dew, sum_dew, n_max, sum_max, n_min, sum_min, n_p, n_wet, sum_p]
    acc = {}
    for y in YEARS:
        n = 0
        with tarfile.open(os.path.join(a.raw, "gsod", f"{y}.tar.gz"), "r:gz") as tf:
            for m in tf:
                base = os.path.basename(m.name)
                if base not in want or not m.isfile():
                    continue
                n += 1
                text = tf.extractfile(m).read().decode("utf-8", "replace")
                st = acc.setdefault(base[:-4], {})
                for r in csv.DictReader(io.StringIO(text)):
                    v = st.setdefault((y, int(r["DATE"][5:7])), [0, 0.0, 0, 0.0, 0, 0.0, 0, 0, 0.0])
                    try:
                        dp, cnt = float(r["DEWP"]), int(r["DEWP_ATTRIBUTES"].strip() or 0)
                        if dp < 9000 and cnt >= 4:
                            v[0] += 1
                            v[1] += dp
                    except ValueError:
                        pass
                    for k, col in ((2, "MAX"), (4, "MIN")):
                        try:
                            t = float(r[col])
                            if t < 9000:
                                v[k] += 1
                                v[k + 1] += t
                        except ValueError:
                            pass
                    try:
                        p, flag = float(r["PRCP"]), r["PRCP_ATTRIBUTES"].strip()
                        if p < 99 and flag and flag != "I":
                            v[6] += 1
                            v[8] += p
                            if p >= WET_IN:
                                v[7] += 1
                    except ValueError:
                        pass
        print(y, "files read", n, flush=True)

    f2c = lambda f: round((f - 32) / 1.8, 2)  # noqa: E731

    def summarize(sid):
        st = acc.get(sid)
        if not st:
            return None
        out = {"dew": [], "tmax": [], "tmin": [], "prcp": [], "wet": [], "years_p": []}
        for mo in range(1, 13):
            rows = [v for (yy, mm), v in st.items() if mm == mo]
            dew = [v[1] / v[0] for v in rows if v[0] >= 15]
            mx = [v[3] / v[2] for v in rows if v[2] >= 15]
            mn = [v[5] / v[4] for v in rows if v[4] >= 15]
            pr = [v for v in rows if v[6] >= 0.9 * DAYS_IN[mo - 1]]
            out["dew"].append(f2c(sum(dew) / len(dew)) if len(dew) >= 5 else None)
            out["tmax"].append(f2c(sum(mx) / len(mx)) if len(mx) >= 5 else None)
            out["tmin"].append(f2c(sum(mn) / len(mn)) if len(mn) >= 5 else None)
            out["years_p"].append(len(pr))
            if len(pr) >= 5:
                out["prcp"].append(round(sum(v[8] for v in pr) / len(pr) * 25.4, 1))
                out["wet"].append(round(sum(v[7] for v in pr) / len(pr), 2))
            else:
                out["prcp"].append(None)
                out["wet"].append(None)
        for k in ("dew", "tmax", "tmin", "prcp", "wet"):
            if None in out[k]:
                out[k] = None
        return out

    result = {}
    for cid, opts in per_city.items():
        lst = []
        for d, s in opts:
            sm = summarize(s["id"])
            if sm and (sm["dew"] or sm["wet"] or sm["tmax"]):
                lst.append({"id": s["id"], "name": s["name"], "km": d, "elev": s["elev"],
                            "lat": s["lat"], "lon": s["lon"], **sm})
        if lst:
            result[str(cid)] = lst
    print("cities with any GSOD station:", len(result), "of", len(cands))
    print("  with dew point:", sum(1 for v in result.values() if any(x["dew"] for x in v)))
    print("  with rain days:", sum(1 for v in result.values() if any(x["wet"] for x in v)))
    save_json(os.path.join(a.work, "gsod.json"), result, compact=True)


if __name__ == "__main__":
    main()
