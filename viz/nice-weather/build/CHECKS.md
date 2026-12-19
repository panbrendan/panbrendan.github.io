# Nice Weather Finder: checks

Last build: 2026-12-19. 1,341 cities in 208 countries. Re-run `python3 -I checks.py`
after a rebuild and paste the table here.

## 1. Accuracy spot checks

Our values (from `data/cities.json`, after the height adjustment) against published
1991–2020 normals. The reference numbers come from the climate tables on Wikipedia,
which cite each country's weather service. Five of the ten tables were read word for
word; five (marked "read from a page summary") came from an automated page summary,
so treat those as less certain. Pass = high and low within ±1.5 °C (±3 °F) and, where
the reference counts days with ≥ 1 mm, rainy days within ±2.5.

The brief's quick targets: San Francisco July high 67 °F (target about 68), Phoenix
July 107 °F (about 106), London January 47 °F (47), Singapore 87–90 °F all year
(about 88), Reykjavík July 59 °F (about 57; the Icelandic Met Office's own 1991–2020
figure is 14.9 °C = 58.8 °F). Southern Hemisphere: Sydney, Cape Town, Lima.
South Asia: Mumbai, New Delhi.

| City | Month | High: ours vs published | Low °C: ours vs published | Rainy days (≥1 mm) | Result | Our station (source, distance) |
|---|---|---|---|---|---|---|
| San Francisco | Jan | 14.5 °C (58 °F) vs 14.3 (58 °F) | 8.3 vs 8.1 | – | PASS (Δhigh +0.2, Δlow +0.2) | San Francisco Dwtn (noaa, 0.8 km) |
| San Francisco | Jul | 19.2 °C (67 °F) vs 19.1 (66 °F) | 12.6 vs 12.4 | – | PASS (Δhigh +0.1, Δlow +0.2) | San Francisco Dwtn (noaa, 0.8 km) |
| San Francisco | Sep | 21.4 °C (71 °F) vs 21.2 (70 °F) | 13.3 vs 13.1 | – | PASS (Δhigh +0.2, Δlow +0.2) | San Francisco Dwtn (noaa, 0.8 km) |
| Phoenix | Jan | 19.8 °C (68 °F) vs 19.8 (68 °F) | 7.8 vs 7.8 | – | PASS (Δhigh +0.0, Δlow +0.0) | Phoenix Sky Harbor International Airport (noaa, 6.9 km) |
| Phoenix | Jul | 41.4 °C (107 °F) vs 41.4 (107 °F) | 29.2 vs 29.2 | – | PASS (Δhigh +0.0, Δlow +0.0) | Phoenix Sky Harbor International Airport (noaa, 6.9 km) |
| London | Jan | 8.5 °C (47 °F) vs 8.2 (47 °F) | 3.4 vs 2.0 | 11.3 vs 11.6 | PASS (Δhigh +0.3, Δlow +1.4) | London (wmo, 0.5 km) |
| London | Jul | 23.5 °C (74 °F) vs 23.5 (74 °F) | 14.6 vs 13.4 | 8.1 vs 8.1 | PASS (Δhigh +0.0, Δlow +1.2) | London (wmo, 0.5 km) |
| Singapore | Jan | 30.5 °C (87 °F) vs 30.6 (87 °F) | 24.2 vs 24.3 | – | PASS (Δhigh -0.1, Δlow -0.1) | Changi Airport (wmo, 17.1 km) |
| Singapore | Apr | 32.3 °C (90 °F) vs 32.4 (90 °F) | 25.2 vs 25.3 | – | PASS (Δhigh -0.1, Δlow -0.1) | Changi Airport (wmo, 17.1 km) |
| Singapore | Jul | 31.3 °C (88 °F) vs 31.4 (89 °F) | 25.3 vs 25.4 | – | PASS (Δhigh -0.1, Δlow -0.1) | Changi Airport (wmo, 17.1 km) |
| Singapore | Dec | 30.4 °C (87 °F) vs 30.5 (87 °F) | 24.2 vs 24.3 | – | PASS (Δhigh -0.1, Δlow -0.1) | Changi Airport (wmo, 17.1 km) |
| Reykjavík | Jan | 3.3 °C (38 °F) vs 3.2 (38 °F) | -1.6 vs -1.7 | 15.3 vs 15.3 | PASS (Δhigh +0.1, Δlow +0.1) | Reykjavik (wmo, 0.9 km) |
| Reykjavík | Jul | 15.0 °C (59 °F) vs 14.9 (59 °F) | 9.2 vs 9.1 | 10.3 vs 10.3 | PASS (Δhigh +0.1, Δlow +0.1) | Reykjavik (wmo, 0.9 km) |
| Sydney | Jan | 27.3 °C (81 °F) vs 27.0 (81 °F) | 19.9 vs 20.0 | 8.2 vs 8.2 | PASS (Δhigh +0.3, Δlow -0.1) | Sydney Observatory Hill (wmo, 0.8 km) |
| Sydney | Jul | 18.3 °C (65 °F) vs 17.9 (64 °F) | 8.8 vs 8.9 | 7.2 vs 7.2 | PASS (Δhigh +0.4, Δlow -0.1) | Sydney Observatory Hill (wmo, 0.8 km) |
| Cape Town | Jan | 27.1 °C (81 °F) vs 27.0 (81 °F) | 16.7 vs 16.6 | – | PASS (Δhigh +0.1, Δlow +0.1) | Cape Town (wmo, 17.0 km) |
| Cape Town | Jul | 18.0 °C (64 °F) vs 17.9 (64 °F) | 7.5 vs 7.4 | – | PASS (Δhigh +0.1, Δlow +0.1) | Cape Town (wmo, 17.0 km) |
| Mumbai | Jan | 31.2 °C (88 °F) vs 31.2 (88 °F) | 16.9 vs 19.8 | – | CHECK (Δhigh +0.0, Δlow -2.9) | Mumbai Santacruz (wmo, 6.0 km) |
| Mumbai | May | 33.7 °C (93 °F) vs 34.3 (94 °F) | 27.0 vs 29.3 | – | CHECK (Δhigh -0.6, Δlow -2.3) | Mumbai Santacruz (wmo, 6.0 km) |
| Mumbai | Jul | 30.4 °C (87 °F) vs 29.4 (85 °F) | 25.5 vs 27.7 | – | CHECK (Δhigh +1.0, Δlow -2.2) | Mumbai Santacruz (wmo, 6.0 km) |
| New Delhi | Jan | 20.1 °C (68 °F) vs 20.1 (68 °F) | 7.5 vs 7.5 | – | PASS (Δhigh +0.0, Δlow +0.0) | New Delhi Safdarjung (wmo, 4.5 km) |
| New Delhi | May | 39.9 °C (104 °F) vs 39.9 (104 °F) | 25.8 vs 25.8 | – | PASS (Δhigh +0.0, Δlow +0.0) | New Delhi Safdarjung (wmo, 4.5 km) |
| New Delhi | Jul | 35.6 °C (96 °F) vs 35.6 (96 °F) | 27.5 vs 27.5 | – | PASS (Δhigh +0.0, Δlow +0.0) | New Delhi Safdarjung (wmo, 4.5 km) |
| Lima | Feb | 26.7 °C (80 °F) vs 28.0 (82 °F) | 20.1 vs 21.0 | – | PASS (Δhigh -1.3, Δlow -0.9) | Lima/Callao (climat, 9.3 km) |
| Lima | Aug | 17.7 °C (64 °F) vs 19.2 (67 °F) | 14.3 vs 15.4 | – | PASS (Δhigh -1.5, Δlow -1.1) | Lima/Callao (climat, 9.3 km) |

22 of 25 rows within ±1.5 °C (and ±2.5 rainy days where compared).


Notes on the rows that are not a plain pass, and on what changed the method:

- **Mumbai lows (3 × CHECK).** Highs match. The lows in the Wikipedia Santacruz table
  are 2–3 °C warmer than ours. Ours are the India Meteorological Department's own
  numbers as submitted to the WMO (Santacruz, January 16.9 °C, May 27.0 °C). A second,
  separate record agrees with ours: NOAA GSOD daily data for the same airport,
  2011–2020, gives 16.5, 26.7 and 25.1 °C. We take the Wikipedia lows to be wrong and
  keep ours.
- **London lows +1.2 to +1.4 °C.** We use the central station (St James's Park, 0.5 km
  from the city point); the only 1991–2020 table on the page is RAF Northolt in the
  suburbs. A warmer city centre at night is expected.
- **Mumbai, method fix.** The first build matched Mumbai to Colaba, 20 km south,
  because the nearer Santacruz station has no rainy-day normal. Now the nearest
  station keeps the temperatures and rainy days may come from a station within 25 km.
- **Lima, method fix.** One build matched Lima to Ñaña, 21 km inland, because WMO
  normals were tried before closer stations from other sources. Inland was 5 °C warmer
  in August than the foggy coast. Now a later source wins when its station is at
  least 5 km closer. Lima uses the Callao airport station (9 km) and passes.
- **San Francisco, method fix.** The nearest GSOD sites were harbour and pier sensors
  that report no dew point, so the city dropped out. Marine sites now rank last.
  San Francisco uses NOAA's downtown normals; July high 67 °F, not SFO's 72 °F.

## 2. Method checks

- **GSOD daily data against WMO normals** (643 stations within 15 km of a WMO station,
  measured during the build): mean daily high +0.23 °C (10th–90th percentile −0.37 to
  +1.08), mean low +0.26 °C. That is about what warming from 1991–2020 to 2011–2020
  explains, so GSOD stands in for missing normals only as a last resort.
- **GSOD rain**: where a station reports rain on at least 90% of days, its monthly
  totals are within 0.8–1.25 of the WMO normal at 90% of stations. Daily-data rainy-day
  counts are used only when the station passes that ratio test.
- **NOAA rainy days at ≥ 1 mm.** NOAA publishes counts at ≥ 0.01 in and ≥ 0.10 in. We
  interpolate on a log scale of the threshold. At Washington Dulles this gives 6.3–9.9
  days a month against 6.6–9.9 counted directly from daily data (each month within 0.4 days).
- **Plausibility checks** in `04_build.py` drop any city with a high below its low, a
  dew point well above the mean temperature, more rainy days than days, or rain totals
  that do not fit the rainy days. Two cities failed and are out (Guatemala City:
  vapour-pressure dew point above the air temperature; Urganch).

## 3. Colors (dataviz validator)

Derived in OKLCH by `palette.mjs`, then checked with the dataviz skill's
`validate_palette.js` against the grounds of the 2026-12-19 site design: page `#ffffff`
(light) and `#0c1517` (dark), map land `#e9ece9` / `#1b2c2f`. The score is ordinal
(Fair → Ideal, one hue, verdigris teal), with Poor as a quiet gray.

| Palette | Ground | Result |
|---|---|---|
| Score ramp, light `#5cb0a2 #2b9384 #007467 #00544b` (`--ordinal`) | land `#e9ece9` | PASS (light end 2.15:1) |
| Score ramp, light | page `#ffffff` | PASS (2.57:1) |
| Score ramp, dark `#297b6f #379c8d #53bcac #81dbcc` (`--ordinal`) | land `#1b2c2f` | PASS (2.87:1) |
| Score ramp, dark | page `#0c1517` | PASS (3.66:1) |
| Temperature `#b6522d`, rain `#4d97de` (light) | `#ffffff` | PASS (CVD ΔE 23.8, normal ΔE 27.9, both ≥ 3:1) |
| Temperature `#da7b55`, rain `#2d78bd` (dark) | `#0c1517` | PASS (CVD ΔE 18.9, normal ΔE 27.9, both ≥ 3:1) |
| Rain against the site accent `#0b6e86` (light) | `#ffffff` | separation PASS (normal ΔE 17.5, CVD 16.8) |
| Rain against the site accent `#52c0d2` (dark) | `#0c1517` | separation PASS (normal ΔE 20.8, CVD 21.1) |

What the new grounds changed: the old dark ramp (`#185f55 …`) fell to 1.94:1 against
the new dark land, below the 2:1 floor, so the dark steps moved up in lightness. The old
rain blue sat only ΔE 7.7 (light) / 11.2 (dark) from the new site accent, so a rain bar
could pass for a link color; rain now differs from the accent in lightness. The accent
itself is not a data color (links, focus ring, active nav only), so it is checked only
for separation; as a series it would fail the chroma floor (light) and lightness band
(dark), which does not apply here.

Labels inside score fills follow APCA: white on all light steps except Poor
(`#0c1517`, Lc 74); white on dark Poor, Fair and Good; `#0c1517` on dark Great and Ideal
(Lc 58 and 75). Temperature and rain sit in separate charts with one axis each.

## 4. Page checks (puppeteer, 390 px and 1440 px, light and dark)

`test.mjs` (in this folder), served by `python3 -m http.server` started and
stopped in the same command. Last run: **140 of 140 passed**. Light and dark are tested by emulating `prefers-color-scheme` (the page has no theme
switch). It checks, per viewport and scheme: the page ground color, one typeface
(Schibsted Grotesk) on every element, no text under 14px, no all-caps labels, no console errors or warnings, no failed requests, no requests outside this
site and Google Fonts, no sideways scroll; and month play/pause, arrow keys on the
month strip, every slider, °F/°C round trip, rain-amount mode, search (keyboard),
list click, map hover tooltip, map click, zoom buttons, region filter, a visible focus
ring reached with Tab, and restoring month, units, range and city from a URL hash.

Map alignment, at device pixel ratio 1 and 2 in a 1512 × 734 window: after the world
view, Zoom in twice, a drag-pan, Ctrl + scroll (also asserts the zoom changed), opening
Denver from search, and "Show the whole world", every visible dot of 23 inland cities
(Denver, Madrid, Nairobi, New Delhi, Chengdu, Brasília, Alice Springs, Ulaanbaatar,
Kano, La Paz, Kazan, Kansas City, Tehran, Harare, Calgary and 8 more) must have a land
shape under its centre (`document.elementsFromPoint`). This test was added after a bug
where zooming moved the dots but not the land; it fails on the old code (6 of 14) and
passes on the fix.

Two-of-us mode, at both sizes and both themes: the toggle (by mouse and by keyboard),
traveler tabs, names, B starting as a copy of A, B's own range, the formula's
lower-of-two note, two-part score markers in the list, the city panel's best month
for both and per-person notes, both comfort bands in the chart, the URL hash restoring
both travelers in a new page, and switching back to Just me.

## 5. Coverage and limits

- Sources by city: WMO normals 746, DWD CLIMAT reports 280, NOAA U.S. normals 156,
  Meteostat 82, GSOD 2011–2020 77. Rainy days come from another station or data set
  for 151 cities and dew point for 365; each city panel names them.
- Median distance to the station 5.2 km (90% within 15.9 km, all within 50 km).
- 29 of 323 hand-picked destinations have no usable station and are missing, among
  them Taipei, Amman, Panama City, Cancún, Jaipur, Agra, Kochi and Siem Reap.
- Sunshine is shown for the 706 cities whose station reports it; it is not in the score.
