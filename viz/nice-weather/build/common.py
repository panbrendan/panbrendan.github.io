"""Shared helpers for the nice-weather build scripts.

Run every script with `python3 -I` and pass the scratch folder that holds the raw
downloads (`--raw`) and the work files (`--work`). Nothing here touches the network.
"""
import argparse
import json
import math
import os

REGIONS = [
    "North America",
    "Mexico, Central America & Caribbean",
    "South America",
    "Europe",
    "Middle East & North Africa",
    "Sub-Saharan Africa",
    "Central & North Asia",
    "South Asia",
    "East Asia",
    "Southeast Asia",
    "Oceania",
]

_R = {
    "North America": "US CA BM GL PM",
    "Mexico, Central America & Caribbean": (
        "MX GT BZ SV HN NI CR PA CU JM HT DO PR BS TC KY VG VI AI KN AG MS GP DM MQ LC VC BB GD "
        "TT AW CW BQ SX MF BL"
    ),
    "South America": "CO VE GY SR GF EC PE BR BO PY CL AR UY FK",
    "Middle East & North Africa": (
        "MA DZ TN LY EG SD EH IL PS JO LB SY IQ SA YE OM AE QA BH KW IR"
    ),
    "Central & North Asia": "KZ KG TJ TM UZ AF",
    "South Asia": "PK IN NP BT BD LK MV",
    "East Asia": "CN HK MO TW JP KR KP MN",
    "Southeast Asia": "MM TH LA KH VN MY SG BN ID PH TL",
    "Oceania": (
        "AU NZ PG FJ SB VU NC PF WS TO KI TV NR FM MH PW GU MP AS CK NU WF"
    ),
}
REGION_OF = {cc: name for name, ccs in _R.items() for cc in ccs.split()}


def region_for(cc, continent, lon):
    """Travel region for a country code. Russia east of the Urals goes to North Asia."""
    if cc == "RU":
        return "Central & North Asia" if lon >= 60 else "Europe"
    if cc in REGION_OF:
        return REGION_OF[cc]
    if continent == "EU":
        return "Europe"
    if continent == "AF":
        return "Sub-Saharan Africa"
    if continent == "OC":
        return "Oceania"
    if continent == "SA":
        return "South America"
    if continent == "NA":
        return "Mexico, Central America & Caribbean"
    if continent == "AS":
        # Turkey, Cyprus and the Caucasus fall through here
        return "Europe"
    return None


def haversine_km(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371.0088 * math.asin(min(1.0, math.sqrt(a)))


class Grid:
    """A 1-degree bucket grid for fast nearest-neighbour lookups."""

    def __init__(self, items, key=lambda it: (it["lat"], it["lon"])):
        self.cells = {}
        self.key = key
        for it in items:
            lat, lon = key(it)
            self.cells.setdefault((int(math.floor(lat)), int(math.floor(lon))), []).append(it)

    def near(self, lat, lon, radius_km):
        dlat = int(math.ceil(radius_km / 111.0)) + 1
        coslat = max(0.05, math.cos(math.radians(lat)))
        dlon = min(180, int(math.ceil(radius_km / (111.0 * coslat))) + 1)
        out = []
        la0, lo0 = int(math.floor(lat)), int(math.floor(lon))
        for i in range(la0 - dlat, la0 + dlat + 1):
            for j in range(lo0 - dlon, lo0 + dlon + 1):
                jj = ((j + 180) % 360) - 180
                for it in self.cells.get((i, jj), ()):
                    ilat, ilon = self.key(it)
                    d = haversine_km(lat, lon, ilat, ilon)
                    if d <= radius_km:
                        out.append((d, it))
        out.sort(key=lambda t: t[0])
        return out


def args():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True, help="folder with the raw downloads")
    ap.add_argument("--work", required=True, help="folder for intermediate files")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data"))
    return ap.parse_args()


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_json(path, obj, compact=False):
    with open(path, "w", encoding="utf-8") as f:
        if compact:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(obj, f, ensure_ascii=False, indent=1)
