# When to fly: accuracy checks

Made by `build/checks.py`, which re-reads the raw BTS files on its own path and compares them with
BTS's published totals and with the JSON the page ships. Run it after `aggregate.py` and `export.py`.

Data: BTS Marketing Carrier On-Time Performance, 2024-11 to 2026-10 (24 months, 15,528,162 flights).

BTS reference figures come from TranStats, *Airline On-Time Statistics and Delay Causes*, tabular view
(<https://www.transtats.bts.gov/ot_delay/OT_DelayCause1.asp?20=E>), queried 2026-12-19, all carriers,
one month at a time. The DOT Air Travel Consumer Report PDFs and the BTS newsroom were not reachable
from the build machine (HTTP 403), so this TranStats page, which BTS builds from the same Form 234
reports, is the published source used.

**Result: 13 of 13 checks pass.**

## 1. PASS: National totals, 2024-11, match BTS

- ops      BTS   614,597  ours   614,597  same
- on_time  BTS   521,625  ours   521,625  same
- canc     BTS     2,804  ours     2,804  same
- div      BTS       908  ours       908  same
- carrier  delay minutes BTS  2,063,492  ours  2,063,492  same
- weather  delay minutes BTS    305,657  ours    305,657  same
- nas      delay minutes BTS  1,229,874  ours  1,229,874  same
- security delay minutes BTS      8,471  ours      8,471  same
- late     delay minutes BTS  2,065,335  ours  2,065,335  same
- on-time arrival 84.87% (BTS) vs 84.87% (ours); canceled 0.46% vs 0.46%
- this page's main number for the month: 9.3% left 30+ min late or were canceled

## 2. PASS: National totals, 2025-01, match BTS

- ops      BTS   599,013  ours   599,013  same
- on_time  BTS   469,352  ours   469,352  same
- canc     BTS    18,740  ours    18,740  same
- div      BTS     1,316  ours     1,316  same
- carrier  delay minutes BTS  2,770,597  ours  2,770,597  same
- weather  delay minutes BTS    716,197  ours    716,197  same
- nas      delay minutes BTS  1,552,267  ours  1,552,267  same
- security delay minutes BTS     10,907  ours     10,907  same
- late     delay minutes BTS  2,822,249  ours  2,822,249  same
- on-time arrival 78.35% (BTS) vs 78.35% (ours); canceled 3.13% vs 3.13%
- this page's main number for the month: 14.7% left 30+ min late or were canceled

## 3. PASS: National totals, 2026-09, match BTS

- ops      BTS   630,177  ours   630,177  same
- on_time  BTS   482,455  ours   482,455  same
- canc     BTS     5,691  ours     5,691  same
- div      BTS     1,966  ours     1,966  same
- carrier  delay minutes BTS  2,928,521  ours  2,928,521  same
- weather  delay minutes BTS    470,000  ours    470,000  same
- nas      delay minutes BTS  2,417,430  ours  2,417,430  same
- security delay minutes BTS      9,591  ours      9,591  same
- late     delay minutes BTS  4,172,604  ours  4,172,604  same
- on-time arrival 76.56% (BTS) vs 76.56% (ours); canceled 0.90% vs 0.90%
- this page's main number for the month: 15.8% left 30+ min late or were canceled

## 4. PASS: National totals, 2026-10, match BTS

- ops      BTS   686,950  ours   686,950  same
- on_time  BTS   548,214  ours   548,214  same
- canc     BTS     3,344  ours     3,344  same
- div      BTS     1,300  ours     1,300  same
- carrier  delay minutes BTS  3,074,599  ours  3,074,599  same
- weather  delay minutes BTS    296,909  ours    296,909  same
- nas      delay minutes BTS  1,590,753  ours  1,590,753  same
- security delay minutes BTS     12,613  ours     12,613  same
- late     delay minutes BTS  4,067,928  ours  4,067,928  same
- on-time arrival 79.80% (BTS) vs 79.80% (ours); canceled 0.49% vs 0.49%
- this page's main number for the month: 14.2% left 30+ min late or were canceled

## 5. PASS: IAD 2025-12 (BTS airport table, arrivals) matches

- BTS: ops 7,565, on time 5,696, canceled 87, diverted 3
- arrivals at IAD: ops 7,565, on time 5,696, canceled 87, diverted 3  ->  same as BTS
- departures from IAD: ops 7,551, on time 5,359, canceled 90, diverted 20  ->  differs from BTS
- BTS's airport table counts flights arriving at the airport; this page groups by departure airport, so the departure line is shown for scale.

## 6. PASS: IAD 2026-06 (BTS airport table, arrivals) matches

- BTS: ops 7,901, on time 6,475, canceled 88, diverted 9
- arrivals at IAD: ops 7,901, on time 6,475, canceled 88, diverted 9  ->  same as BTS
- departures from IAD: ops 7,897, on time 6,154, canceled 93, diverted 27  ->  differs from BTS
- BTS's airport table counts flights arriving at the airport; this page groups by departure airport, so the departure line is shown for scale.

## 7. PASS: IAD 2026-10 (BTS airport table, arrivals) matches

- BTS: ops 8,044, on time 6,934, canceled 15, diverted 15
- arrivals at IAD: ops 8,044, on time 6,934, canceled 15, diverted 15  ->  same as BTS
- departures from IAD: ops 8,049, on time 6,863, canceled 10, diverted 8  ->  differs from BTS
- BTS's airport table counts flights arriving at the airport; this page groups by departure airport, so the departure line is shown for scale.

## 8. PASS: ATL 2026-10 (BTS airport table, arrivals) matches

- BTS: ops 30,295, on time 26,396, canceled 66, diverted 24
- arrivals at ATL: ops 30,295, on time 26,396, canceled 66, diverted 24  ->  same as BTS
- departures from ATL: ops 30,286, on time 26,063, canceled 66, diverted 51  ->  differs from BTS
- BTS's airport table counts flights arriving at the airport; this page groups by departure airport, so the departure line is shown for scale.

## 9. PASS: Every CSV line is counted, every month

- 2024-11:  614,597 lines in the CSV,  614,597 rows counted  same
- 2024-12:  631,944 lines in the CSV,  631,944 rows counted  same
- 2025-01:  599,013 lines in the CSV,  599,013 rows counted  same
- 2025-02:  559,577 lines in the CSV,  559,577 rows counted  same
- 2025-03:  664,932 lines in the CSV,  664,932 rows counted  same
- 2025-04:  644,084 lines in the CSV,  644,084 rows counted  same
- 2025-05:  667,586 lines in the CSV,  667,586 rows counted  same
- 2025-06:  674,179 lines in the CSV,  674,179 rows counted  same
- 2025-07:  696,049 lines in the CSV,  696,049 rows counted  same
- 2025-08:  666,242 lines in the CSV,  666,242 rows counted  same
- 2025-09:  621,601 lines in the CSV,  621,601 rows counted  same
- 2025-10:  668,332 lines in the CSV,  668,332 rows counted  same
- 2025-11:  630,188 lines in the CSV,  630,188 rows counted  same
- 2025-12:  644,987 lines in the CSV,  644,987 rows counted  same
- 2026-01:  602,953 lines in the CSV,  602,953 rows counted  same
- 2026-02:  568,789 lines in the CSV,  568,789 rows counted  same
- 2026-03:  675,500 lines in the CSV,  675,500 rows counted  same
- 2026-04:  660,674 lines in the CSV,  660,674 rows counted  same
- 2026-05:  677,208 lines in the CSV,  677,208 rows counted  same
- 2026-06:  671,781 lines in the CSV,  671,781 rows counted  same
- 2026-07:  697,754 lines in the CSV,  697,754 rows counted  same
- 2026-08:  673,065 lines in the CSV,  673,065 rows counted  same
- 2026-09:  630,177 lines in the CSV,  630,177 rows counted  same
- 2026-10:  686,950 lines in the CSV,  686,950 rows counted  same

## 10. PASS: No flights lost in aggregation

- raw CSV rows 15,528,162; sum of departures over all airports in index.json 15,528,162; U.S. total in index.json 15,528,162
- 230 shards; in each, the hour x month table, the route x month table and the route x hour table all add up to that airport's departures in index.json: yes
- flights from airports with a shard: 15,329,106 (98.72% of all); the rest leave from 142 smaller airports, which still appear as destinations

## 11. PASS: Times are local at each airport

- (a) 683,744 departed flights in 2026-10: DepTime - CRSDepTime = DepDelay on all but 10. 10 of those were scheduled on Oct 31 and left after 2 am on Nov 1, when clocks fell back: their gap is exactly one hour, which is what local times must show. Unexplained: 0.
- (b) IAD to SFO: scheduled arrival - departure - scheduled flight time = -180 min on 100.0% of 267 flights (expected -180, the time-zone gap in October)
- (b) IAD to ORD: scheduled arrival - departure - scheduled flight time = -60 min on 100.0% of 216 flights (expected -60, the time-zone gap in October)
- (b) IAD to LAX: scheduled arrival - departure - scheduled flight time = -180 min on 100.0% of 233 flights (expected -180, the time-zone gap in October)
- (b) IAD to DEN: scheduled arrival - departure - scheduled flight time = -120 min on 100.0% of 236 flights (expected -120, the time-zone gap in October)
- (b) IAD to HNL: scheduled arrival - departure - scheduled flight time = -360 min on 100.0% of 5 flights (expected -360, the time-zone gap in October)
- (c) IAD departures in 2026-10 by scheduled hour: 3:00 0, 4:00 0, 5:00 24, 6:00 355, 7:00 149. The first bank is at 6-7 am, as on the airport's own board; in UTC it would show at 10-11.

## 12. PASS: Marketing-carrier table holds every reporting-carrier flight, plus the regionals (2026-10)

- rows: marketing table 686,950 (= BTS's published total), reporting table 623,037
- 12 operators in both: counts agree within 0.096% each (net difference +24 flights)
- only in the marketing table: 9E 22,644, C5 5,952, G7 8,348, PT 13,052, QX 7,696, YV 6,197 = 63,889 flights (9.3%), regional airlines that fly for a brand but do not report on their own
- only in the reporting table: none

## 13. PASS: IAD, United, 5 pm departures: shipped shard equals a fresh count from the raw files

- raw: 38,763 flights, 7,299 left 30+ min late or canceled (18.8%); shard: 38,763 and 7,299

## Method notes

- Same-day correlation used for the likely ranges: rho = 0.1149 (ANOVA estimator over airport-airline-day groups, all months).
- Rows with Duplicate = Y: 0. Rows not canceled but without a departure delay: 0.
