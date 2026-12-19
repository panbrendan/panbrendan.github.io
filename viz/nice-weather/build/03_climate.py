"""Step 3: give each candidate city 12 months of climate normals from a nearby station.

Sources, tried in this order:
  1. US and US territories: NOAA 1991-2020 U.S. Climate Normals (dense network that
     includes downtown stations, e.g. San Francisco downtown rather than SFO).
  2. Everywhere: WMO Climatological Standard Normals 1991-2020, as submitted by
     141 national weather services (NOAA NCEI archive 0253808).
  3. DWD's archive of monthly CLIMAT reports, averaged over 1991-2020 by us.
  4. Meteostat 1991-2020 normals.
  5. Last resort: a NOAA GSOD station's own 2011-2020 daily summaries (step 2).

Rainy days (>= 1 mm) come from the same normals where published. Where they are not
(India's WMO normals, for one, have no rainy-day count), we take the station's CLIMAT
reports, or count them from GSOD or Meteostat daily data. Daily data is used only when
its rain adds up to within 20-25% of the published monthly totals, which shows the
station did not skip reports.

A station is a good match when it is within 50 km of the city and within 400 m of its
height (150 m beyond 25 km). Highs and lows are moved to the city's height at
6.5 °C per km. Dew point comes from the station's WMO vapour pressure normal where
there is one (WMO normals or CLIMAT reports), else from GSOD 2011-2020. Cities that end up without highs,
lows, rain and dew point for all 12 months are dropped.

Downloads (NOAA and Meteostat files) are cached in RAW and fetched one at a time.

python3 -I 03_climate.py --raw RAW --work WORK
"""
import csv
import gzip
import io
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import climat  # noqa: E402
import wmo  # noqa: E402
from common import Grid, args, load_json, save_json  # noqa: E402

UA = {"User-Agent": "nice-weather-build/1.0 (static climate map; one request at a time)"}
NOAA_URL = "https://www.ncei.noaa.gov/data/normals-monthly/1991-2020/access/{id}.csv"
MS_NORMALS = "https://bulk.meteostat.net/v2/normals/{id}.csv.gz"
MS_DAILY = "https://bulk.meteostat.net/v2/daily/{id}.csv.gz"
US_LIKE = {"US", "PR", "VI", "GU", "AS", "MP"}
LAPSE = 6.5 / 1000  # °C per metre
CLOSER_KM = 5  # a later source replaces an earlier one when its station is this much closer
PAUSE = 0.25
# Position of 1 mm between the 0.01 in and 0.10 in thresholds, on a log scale
W_1MM = (math.log10(1 / 25.4) - math.log10(0.01)) / (math.log10(0.10) - math.log10(0.01))


def fetch(url, path):
    """Download url to path once (cached). Returns True if the file has content."""
    if os.path.exists(path):
        return os.path.getsize(path) > 0
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                data = r.read()
            with open(path, "wb") as f:
                f.write(data)
            time.sleep(PAUSE)
            return True
        except urllib.error.HTTPError as e:
            if e.code == 404:
                open(path, "wb").close()  # remember the miss
                time.sleep(PAUSE)
                return False
            time.sleep(2 + 3 * attempt)
        except Exception:  # network hiccup: back off and retry
            time.sleep(2 + 3 * attempt)
    return False


def height_ok(dist, dz):
    if dz is None:
        return dist <= 30
    if dist <= 25:
        return dz <= 400
    return dz <= 150


def cost(dist, dz):
    return dist + 0.05 * (dz or 0)


def candidates(grid, c, radius, elev_key="elev"):
    out = []
    for d, s in grid.near(c["lat"], c["lon"], radius):
        se, ce = s.get(elev_key), c.get("elev")
        dz = abs(se - ce) if (se is not None and ce is not None) else None
        if height_ok(d, dz):
            out.append((cost(d, dz), d, s))
    out.sort(key=lambda t: t[0])
    return out


# ---------------------------------------------------------------- NOAA (US) ----
def noaa_stations(raw):
    out = []
    for line in open(os.path.join(raw, "noaa", "inventory_30yr.txt"), encoding="utf-8"):
        sid = line[0:11].strip()
        if sid.startswith("US1"):  # CoCoRaHS gauges: rain only
            continue
        out.append({"id": sid, "lat": float(line[12:20]), "lon": float(line[21:30]),
                    "elev": float(line[31:37]), "name": line[41:71].strip()})
    return out


def read_noaa(path):
    try:
        rows = list(csv.DictReader(open(path, encoding="utf-8")))
    except Exception:
        return None
    if len(rows) != 12:
        return None

    def col(name):
        vals = []
        for r in rows:
            try:
                x = float((r.get(name) or "").strip())
            except ValueError:
                return None
            if x <= -7777:
                return None
            vals.append(x)
        return vals

    tmax, tmin, prcp = col("MLY-TMAX-NORMAL"), col("MLY-TMIN-NORMAL"), col("MLY-PRCP-NORMAL")
    d01, d10 = col("MLY-PRCP-AVGNDS-GE001HI"), col("MLY-PRCP-AVGNDS-GE010HI")
    if not (tmax and tmin and prcp and d01 and d10):
        return None
    f2c = lambda f: (f - 32) / 1.8  # noqa: E731
    return {
        "name": rows[0]["NAME"],
        "hi": [f2c(v) for v in tmax],
        "lo": [f2c(v) for v in tmin],
        "prcp": [v * 25.4 for v in prcp],
        # days with >= 1 mm, interpolated between the >= 0.01 in and >= 0.10 in counts
        "wet": [a + (b - a) * W_1MM for a, b in zip(d01, d10)],
    }


# ------------------------------------------------------------ Meteostat ------
def ms_stations(raw):
    data = json.load(gzip.open(os.path.join(raw, "meteostat", "stations_full.json.gz")))
    out = []
    for s in data:
        inv = s.get("inventory") or {}
        nm, dl = inv.get("normals") or {}, inv.get("daily") or {}
        if not nm.get("end") or nm["end"] < 2020 or (nm.get("start") or 9999) > 1991:
            continue
        if not dl.get("start") or dl["start"][:4] > "2012" or dl["end"][:4] < "1999":
            continue
        loc = s["location"]
        if loc.get("latitude") is None:
            continue
        out.append({"id": s["id"], "lat": loc["latitude"], "lon": loc["longitude"],
                    "elev": loc.get("elevation"), "name": (s.get("name") or {}).get("en") or s["id"],
                    "wmo": (s.get("identifiers") or {}).get("wmo")})
    return out


def read_ms_normals(path):
    try:
        text = gzip.open(path, "rt", encoding="utf-8").read()
    except Exception:
        return None
    rows = {}
    for r in csv.reader(io.StringIO(text)):
        if len(r) >= 9 and r[0] == "1991" and r[1] == "2020":
            rows[int(r[2])] = r
    if len(rows) != 12:
        return None

    def col(i):
        return [float(rows[m][i]) if rows[m][i] != "" else None for m in range(1, 13)]

    tmin, tmax, prcp = col(3), col(4), col(5)
    if None in tmin or None in tmax or None in prcp:
        return None
    return {"hi": tmax, "lo": tmin, "prcp": prcp}


def daily_wet(path, min_years=5):
    """Rainy days (>= 1 mm) per month from Meteostat daily data, 1991-2020.

    A month-year counts when 90% of its days report precipitation; each calendar month
    needs min_years such months. Returns (wet, prcp) or None.
    """
    try:
        text = gzip.open(path, "rt", encoding="utf-8").read()
    except Exception:
        return None
    acc = {}
    for r in csv.reader(io.StringIO(text)):
        if len(r) < 5 or not ("1991" <= r[0][:4] <= "2020") or r[4] == "":
            continue
        a = acc.setdefault((int(r[0][:4]), int(r[0][5:7])), [0, 0, 0.0])
        p = float(r[4])
        a[0] += 1
        a[2] += p
        if p >= 1.0:
            a[1] += 1
    days_in = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    wet, tot = [], []
    for m in range(1, 13):
        good = [a for (y, mm), a in acc.items() if mm == m and a[0] >= 0.9 * days_in[m - 1]]
        if len(good) < min_years:
            return None
        wet.append(sum(a[1] for a in good) / len(good))
        tot.append(sum(a[2] for a in good) / len(good))
    return wet, tot


def wet_from_meteostat(raw, sid, normals_prcp):
    """Rainy days from Meteostat daily, if the daily rain record is long and consistent."""
    path = os.path.join(raw, "meteostat", "daily", sid + ".csv.gz")
    if not fetch(MS_DAILY.format(id=sid), path):
        return None, "no daily file"
    got = daily_wet(path)
    if not got:
        return None, "daily rain record too short"
    wet, tot = got
    # Many synoptic stations skip rain reports; then daily totals fall short of the normal.
    ratio = (sum(tot) + 1) / (sum(normals_prcp) + 1)
    if not (0.75 <= ratio <= 1.35):
        return None, f"daily rain totals disagree with normals (ratio {ratio:.2f})"
    return wet, None


def wet_from_gsod(stations, normals_prcp, max_km=30):
    """Rainy days from a nearby GSOD station whose rain totals match the normals."""
    for g in stations:
        if g["km"] > max_km or not g["wet"]:
            continue
        ratio = (sum(g["prcp"]) + 1) / (sum(normals_prcp) + 1)
        if 0.8 <= ratio <= 1.25:
            return g["wet"], g
    return None, None


# ------------------------------------------------------------------ main ------
def main():
    a = args()
    raw = a.raw
    cands = load_json(os.path.join(a.work, "candidates.json"))
    gsod = load_json(os.path.join(a.work, "gsod.json"))
    noaa = Grid(noaa_stations(raw))
    w_all = wmo.load(raw)
    w_full = Grid([s for s in w_all.values() if all(k in s for k in ("TMAX", "TMIN", "PRCP"))])
    w_dp01 = Grid([s for s in w_all.values() if "DP01" in s])
    w_vp = Grid([s for s in w_all.values() if "MNVP" in s])
    cl_list = climat.listings(raw)
    cl_st = Grid([s for s in climat.stations(raw) if s["id"] in cl_list["tmax"] or s["id"] in cl_list["wet"]])
    ms = Grid(ms_stations(raw))
    ms_by_wmo = {}
    for cell in ms.cells.values():
        for s in cell:
            if s["wmo"]:
                ms_by_wmo.setdefault(s["wmo"], s)

    def climat_for(sid, keys):
        got = {}
        for k in keys:
            vals, _ = climat.monthly_means(raw, cl_list, k, sid)
            got[k] = vals
        return got

    def wet_fallbacks(c, sid5, normals_prcp, log):
        """Rainy days when the normals have none. In order: this station's CLIMAT reports,
        a WMO or CLIMAT station within 25 km of the city (rainy days vary less from place to
        place than temperature does), then daily counts from GSOD or Meteostat."""
        if sid5:
            got, _ = climat.monthly_means(raw, cl_list, "wet", sid5)
            if got:
                return got, "climat"
        near = candidates(w_dp01, c, 25)
        if near:
            return near[0][2]["DP01"], "wmo-neighbour"
        for _, d, s2 in candidates(cl_st, c, 25)[:3]:
            if s2["id"] == sid5:
                continue
            got, _ = climat.monthly_means(raw, cl_list, "wet", s2["id"])
            if got:
                return got, "climat-neighbour"
        gw, _ = wet_from_gsod(gsod.get(str(c["id"]), []), normals_prcp)
        if gw:
            return gw, "gsod"
        mss = ms_by_wmo.get(sid5) if sid5 else None
        if mss:
            wet, err = wet_from_meteostat(raw, mss["id"], normals_prcp)
            if wet:
                return wet, "meteostat-daily"
            log.append(f"{sid5}: {err}")
        return None, None

    out = {}
    why = {}
    for i, c in enumerate(cands):
        log = []
        rec = None

        # 1. NOAA U.S. normals
        if c["cc"] in US_LIKE:
            opts = candidates(noaa, c, 40)
            opts.sort(key=lambda t: t[0] + (0 if t[2]["id"].startswith("USW") else 6))
            for _, d, s in opts[:5]:
                path = os.path.join(raw, "noaa", s["id"] + ".csv")
                if not fetch(NOAA_URL.format(id=s["id"]), path):
                    continue
                nr = read_noaa(path)
                if nr:
                    rec = {"src": "noaa", "station": nr["name"].split(",")[0].title(), "sid": s["id"],
                           "km": d, "selev": s["elev"], **{k: nr[k] for k in ("hi", "lo", "prcp", "wet")},
                           "wet_src": "noaa"}
                    break
            if not rec:
                log.append("no NOAA station with full normals")

        # 2. WMO normals
        if not rec:
            for _, d, s in candidates(w_full, c, 50)[:3]:
                wet, wet_src = s.get("DP01"), "wmo"
                sid5 = s["id"][-5:] if s["id"].startswith("000") else None
                if wet is None:
                    wet, wet_src = wet_fallbacks(c, sid5, s["PRCP"], log)
                if wet is None:
                    log.append(f"WMO {s['id']}: no rainy-day data")
                    continue
                vp, sun = s.get("MNVP"), s.get("TSUN")
                if sid5 and (vp is None or sun is None):
                    extra = climat_for(sid5, [k for k, v in (("vp", vp), ("sun", sun)) if v is None])
                    vp = vp or extra.get("vp")
                    sun = sun or extra.get("sun")
                rec = {"src": "wmo", "station": s["name"], "sid": s["id"], "km": d, "selev": s["elev"],
                       "hi": s["TMAX"], "lo": s["TMIN"], "prcp": s["PRCP"], "wet": wet, "wet_src": wet_src,
                       "vp": vp, "sun": sun}
                break

        # A source further down the list still wins if its station is clearly closer: on coasts
        # and in valleys a station 20 km away can be several degrees off (Lima's coast vs. inland).
        def closer(d):
            return rec is None or (rec["src"] != "noaa" and d < rec["km"] - CLOSER_KM)

        # 3. CLIMAT reports averaged over 1991-2020
        if not rec or rec["src"] != "noaa":
            for _, d, s in [t for t in candidates(cl_st, c, 50) if closer(t[1])][:3]:
                got = climat_for(s["id"], ["tmax", "tmin", "prcp", "wet"])
                if not all(got.values()):
                    log.append(f"CLIMAT {s['id']}: short record")
                    continue
                more = climat_for(s["id"], ["vp", "sun"])
                rec = {"src": "climat", "station": s["name"], "sid": s["id"], "km": d, "selev": s["elev"],
                       "hi": got["tmax"], "lo": got["tmin"], "prcp": got["prcp"], "wet": got["wet"],
                       "wet_src": "climat", "vp": more["vp"], "sun": more["sun"]}
                break

        # 4. Meteostat normals + daily
        if not rec or rec["src"] != "noaa":
            for _, d, s in [t for t in candidates(ms, c, 50) if closer(t[1])][:3]:
                npath = os.path.join(raw, "meteostat", "normals", s["id"] + ".csv.gz")
                if not fetch(MS_NORMALS.format(id=s["id"]), npath):
                    log.append(f"Meteostat {s['id']}: no normals")
                    continue
                nr = read_ms_normals(npath)
                if not nr:
                    log.append(f"Meteostat {s['id']}: normals incomplete")
                    continue
                wet, err = wet_from_meteostat(raw, s["id"], nr["prcp"])
                wet_src = "meteostat-daily"
                if err:
                    wet, wet_src = wet_fallbacks(c, s["wmo"], nr["prcp"], log)
                    if not wet:
                        log.append(f"Meteostat {s['id']}: {err}")
                        continue
                rec = {"src": "meteostat", "station": s["name"], "sid": s["id"], "km": d, "selev": s["elev"],
                       **nr, "wet": wet, "wet_src": wet_src}
                break

        # 5. GSOD station's own 2011-2020 summaries
        if not rec or rec["src"] != "noaa":
            for g in gsod.get(str(c["id"]), []):
                if g["tmax"] and g["tmin"] and g["wet"] and g["dew"] and (rec is None or g["km"] < rec["km"] - 2 * CLOSER_KM):
                    rec = {"src": "gsod", "station": g["name"], "sid": g["id"], "km": g["km"], "selev": g["elev"],
                           "hi": g["tmax"], "lo": g["tmin"], "prcp": g["prcp"], "wet": g["wet"], "wet_src": "gsod",
                           "vp": None, "dew_direct": g["dew"]}
                    break
            if not rec:
                log.append("no GSOD station with a full 2011-2020 record")

        # 6. Two nearby stations: temperature and dew point from GSOD, rain from WMO or CLIMAT
        if not rec:
            g = next((g for g in gsod.get(str(c["id"]), []) if g["km"] <= 30 and g["tmax"] and g["tmin"] and g["dew"]), None)
            rain = None
            if g:
                for _, d, s2 in candidates(w_full, c, 30):
                    if "DP01" in s2:
                        rain = (s2["PRCP"], s2["DP01"], "wmo", s2["name"], d)
                        break
                if not rain:
                    for _, d, s2 in candidates(cl_st, c, 30)[:3]:
                        pr, _ = climat.monthly_means(raw, cl_list, "prcp", s2["id"])
                        wt, _ = climat.monthly_means(raw, cl_list, "wet", s2["id"]) if pr else (None, 0)
                        if pr and wt:
                            rain = (pr, wt, "climat", s2["name"], d)
                            break
            if g and rain:
                rec = {"src": "gsod", "station": g["name"], "sid": g["id"], "km": g["km"], "selev": g["elev"],
                       "hi": g["tmax"], "lo": g["tmin"], "prcp": rain[0], "wet": rain[1], "wet_src": rain[2],
                       "rain_station": rain[3], "rain_km": round(rain[4], 1), "vp": None, "dew_direct": g["dew"]}
            else:
                log.append("no pair of stations for temperature and rain")

        if not rec:
            why[c["id"]] = log or ["no station within 50 km at a similar height"]
            continue

        # dew point: vapour pressure at the station (WMO or CLIMAT), else GSOD, else a WMO neighbour
        vp = rec.pop("vp", None)
        gdew = [g for g in gsod.get(str(c["id"]), []) if g["dew"]]
        if rec.get("dew_direct"):
            rec["dew"] = rec.pop("dew_direct")
            rec["dew_src"] = "gsod"
        elif vp and min(vp) > 0.5 and all(
                wmo.dewpoint_from_vp(e) <= (h + l) / 2 + 2.5 for e, h, l in zip(vp, rec["hi"], rec["lo"])):
            rec["dew"] = [wmo.dewpoint_from_vp(e) for e in vp]
            rec["dew_src"] = rec["src"] if rec["src"] in ("wmo", "climat") else "climat"
        elif gdew:
            g = gdew[0]
            rec["dew"] = g["dew"]
            rec["dew_src"] = "gsod"
            rec["dew_station"] = g["name"]
            rec["dew_km"] = g["km"]
        else:
            near = candidates(w_vp, c, 40)
            if near and min(near[0][2]["MNVP"]) > 0.5:
                rec["dew"] = [wmo.dewpoint_from_vp(e) for e in near[0][2]["MNVP"]]
                rec["dew_src"] = "wmo-neighbour"
            else:
                why[c["id"]] = log + ["no dew point"]
                continue

        # move highs and lows to the city's height
        dz = (c["elev"] - rec["selev"]) if (c.get("elev") is not None and rec["selev"] is not None) else 0
        adj = -LAPSE * dz
        rec["adj"] = round(adj, 2)
        rec["hi"] = [v + adj for v in rec["hi"]]
        rec["lo"] = [v + adj for v in rec["lo"]]
        if rec.get("sun") is not None and min(rec["sun"]) < 0:
            rec["sun"] = None
        out[str(c["id"])] = rec
        if i % 50 == 0:
            print(f"{i + 1}/{len(cands)}  with data: {len(out)}", flush=True)

    save_json(os.path.join(a.work, "climate.json"), out)
    save_json(os.path.join(a.work, "dropped.json"), {str(k): v for k, v in why.items()})
    srcs = {}
    for r in out.values():
        srcs[r["src"]] = srcs.get(r["src"], 0) + 1
    print("cities with data:", len(out), "of", len(cands), srcs)


if __name__ == "__main__":
    main()
