# Nice Weather Finder: build

The page reads two files made here: `../data/cities.json` and `../data/world.json`.
Nothing in this folder runs on the live site. Raw downloads stay outside the repo.

Python scripts use only the standard library. Run them with `python3 -I` and point
`--raw` at a scratch folder for downloads and `--work` at a scratch folder for
intermediate files.

```sh
RAW=/path/to/scratch/raw   WORK=/path/to/scratch/work

# 0. one-time downloads into $RAW (each is a single static file or listing)
#    geonames/   cities15000.zip (unzip), countryInfo.txt, admin1CodesASCII.txt
#    wmo/        TMAX TMIN PRCP DP01 MNVP TSUN .csv   (NCEI accession 0253808, v6.6,
#                data-composite-primary-parameters/wmo_normals_9120_<P>.csv)
#    noaa/       inventory_30yr.txt  (normals-monthly/1991-2020/doc/)
#    meteostat/  stations_full.json.gz  (bulk.meteostat.net/v2/stations/)
#    gsod/       isd-history.csv and 2011.tar.gz ... 2020.tar.gz (GSOD yearly archives)
#    dwd/        stations_list_CLIMAT_data.txt and a saved directory listing
#                (<parameter>/listing.html) for each CLIMAT monthly parameter
python3 -I 01_cities.py --raw $RAW --work $WORK   # pick ~1,900 candidate cities
python3 -I 02_gsod.py   --raw $RAW --work $WORK   # dew point, temps, rain from GSOD
python3 -I 03_climate.py --raw $RAW --work $WORK  # match stations; fetches NOAA, DWD and
                                                  # Meteostat files one at a time (cached)
python3 -I 04_build.py  --raw $RAW --work $WORK   # plausibility checks -> ../data/cities.json
python3 -I checks.py                              # spot checks -> paste into CHECKS.md

# basemap (needs topojson-client, topojson-server, topojson-simplify, world-atlas from npm)
KEEP=0.2 node 05_basemap.mjs /path/to/node_modules ../data/world.json

# colors: derive in OKLCH, then run the dataviz validator on the printed hexes
node palette.mjs

# share card: serve the repo root, then screenshot card.html
node card.mjs /path/to/folder-with-puppeteer http://127.0.0.1:PORT/viz/nice-weather/build/card.html ../card.jpg

# page tests: serve the repo root, then (screenshots go to the folder you name)
PUPPETEER_DIR=/path/to/folder-with-puppeteer node test.mjs PORT /path/to/shots
```

`CHECKS.md` has the accuracy spot checks, the palette validation and the test results.
