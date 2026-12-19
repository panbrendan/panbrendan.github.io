"""Monthly CLIMAT reports from the DWD Climate Data Center (opendata.dwd.de, CC BY 4.0).

National weather services send a CLIMAT report for each station every month: mean daily
max and min temperature, rain total, days with >= 1 mm, vapour pressure and sunshine.
DWD archives them per station. We average 1991-2020 ourselves, one calendar month at a
time, and keep a month only when at least MIN_YEARS years reported it.
"""
import os
import re
import time
import urllib.error
import urllib.request

BASE = "https://opendata.dwd.de/climate_environment/CDC/observations_global/CLIMAT/monthly/qc"
PARAMS = {
    "tmax": "air_temperature_mean_of_daily_max",
    "tmin": "air_temperature_mean_of_daily_min",
    "prcp": "precipitation_total",
    "wet": "precipGE1mm_days",
    "vp": "vapour_pressure",
    "sun": "sunshine_duration",
}
MIN_YEARS = 6
UA = {"User-Agent": "nice-weather-build/1.0 (static climate map; one request at a time)"}


def stations(raw):
    out = []
    path = os.path.join(raw, "dwd", "stations_list_CLIMAT_data.txt")
    with open(path, encoding="latin-1") as f:
        next(f)
        for line in f:
            p = [x.strip() for x in line.split(";")]
            if len(p) < 6:
                continue
            try:
                lat, lon = float(p[2]), float(p[3])
            except ValueError:
                continue
            try:
                elev = float(p[4])
            except ValueError:
                elev = None
            out.append({"id": p[0], "name": p[1], "lat": lat, "lon": lon, "elev": elev, "country": p[5]})
    return out


def listings(raw):
    """{param: {station_id: newest filename}} from the saved directory listings."""
    out = {}
    for key, folder in PARAMS.items():
        path = os.path.join(raw, "dwd", folder, "listing.html")
        best = {}
        if os.path.exists(path):
            html = open(path, encoding="utf-8", errors="replace").read()
            for m in re.finditer(r'href="((\d{5})_(\d{6})_(\d{6})\.txt)"', html):
                fn, sid, start, end = m.groups()
                if sid not in best or end > best[sid][1]:
                    best[sid] = (fn, end)
        out[key] = {sid: fn for sid, (fn, _) in best.items()}
    return out


def _fetch(url, path, pause=0.2):
    if os.path.exists(path):
        return os.path.getsize(path) > 0
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                data = r.read()
            with open(path, "wb") as f:
                f.write(data)
            time.sleep(pause)
            return True
        except urllib.error.HTTPError as e:
            if e.code == 404:
                open(path, "wb").close()
                return False
            time.sleep(2 + 3 * attempt)
        except Exception:
            time.sleep(2 + 3 * attempt)
    return False


def monthly_means(raw, lists, key, sid):
    """12 monthly 1991-2020 means for one parameter, plus the fewest years behind them."""
    fn = lists[key].get(sid)
    if not fn:
        return None, 0
    folder = PARAMS[key]
    path = os.path.join(raw, "dwd", folder, fn)
    if not _fetch(f"{BASE}/{folder}/historical/{fn}", path):
        return None, 0
    cols = [[] for _ in range(12)]
    with open(path, encoding="latin-1") as f:
        for line in f:
            p = line.strip().split(";")
            if len(p) < 13 or not p[0].isdigit() or not (1991 <= int(p[0]) <= 2020):
                continue
            for m in range(12):
                v = p[m + 1].strip()
                if v:
                    try:
                        cols[m].append(float(v))
                    except ValueError:
                        pass
    if min(len(c) for c in cols) < MIN_YEARS:
        return None, min(len(c) for c in cols)
    return [sum(c) / len(c) for c in cols], min(len(c) for c in cols)
