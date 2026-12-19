"""Reader for the WMO Climatological Standard Normals 1991-2020 composite files (NCEI 0253808)."""
import csv
import math
import os

PARAMS = ["TMAX", "TMIN", "PRCP", "DP01", "MNVP", "TSUN"]


def _num(v):
    v = v.strip()
    if not v:
        return None
    x = float(v)
    return None if x <= -99 else x


def load(raw):
    """{station_id: {"lat","lon","elev","name","country", PARAM: [12 values]}}.

    A parameter is kept only when all 12 months are present. Where a station ID appears
    twice (a few legacy numbers were reused), rows are keyed by ID plus rounded position.
    """
    stations = {}
    for p in PARAMS:
        path = os.path.join(raw, "wmo", f"{p}.csv")
        with open(path, encoding="latin-1") as f:
            rd = csv.reader(f)
            next(rd)
            for r in rd:
                lat, lon = float(r[4]), float(r[5])
                key = f"{r[2].strip()}@{lat:.1f},{lon:.1f}"
                vals = [_num(v) for v in r[9:21]]
                st = stations.setdefault(key, {
                    "id": r[2].strip(),
                    "lat": lat,
                    "lon": lon,
                    "elev": _num(r[6]) if r[6].strip() not in ("", "-999.0", "-9999.0") else None,
                    "name": r[8].strip().replace("_", " "),
                    "country": r[7].strip().replace("_", " "),
                })
                if None in vals:
                    continue
                if p in st:  # duplicate row: keep the first complete one
                    continue
                st[p] = vals
    return stations


def dewpoint_from_vp(e_hpa):
    """Dew point (°C) from vapour pressure (hPa), Magnus formula (Bolton 1980)."""
    g = math.log(e_hpa / 6.112)
    return 243.5 * g / (17.67 - g)
