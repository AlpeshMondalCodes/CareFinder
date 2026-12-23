# Directory verification report

Verified: 2026-12-23T04:55:45.978Z

## File integrity

- States/UTs: **36**; Census 2011 district files: **640**; records: **131023**.
- Empty district files: Nicobar, Andaman and Nicobar Islands.
- Every file count matches its manifest entry, every record ID is unique, and every record lies inside its district layer bbox.

## Source spot checks (up to 10 records per state/UT)

Each sample was re-derived from the raw local Geofabrik/Overpass-style extract and compared field-for-field with the shipped record.

- Samples checked: **356** across **36** states/UTs; matched: **356**.
- Lakshadweep has only 6 local OpenStreetMap records; all 6 were checked (and its single NHD row is location-unconfirmed). All other states/UTs have at least 10 records and were sampled at 10.

| State / UT | Available records | Sampled | Matched | Note |
|---|---:|---:|---:|---|
| Andhra Pradesh | 7199 | 10 | 10 |  |
| Arunachal Pradesh | 159 | 10 | 10 |  |
| Assam | 2098 | 10 | 10 |  |
| Bihar | 6498 | 10 | 10 |  |
| Chhattisgarh | 1854 | 10 | 10 |  |
| Goa | 601 | 10 | 10 |  |
| Gujarat | 8785 | 10 | 10 |  |
| Haryana | 2915 | 10 | 10 |  |
| Himachal Pradesh | 900 | 10 | 10 |  |
| Jharkhand | 2013 | 10 | 10 |  |
| Karnataka | 8182 | 10 | 10 |  |
| Kerala | 11746 | 10 | 10 |  |
| Madhya Pradesh | 5986 | 10 | 10 |  |
| Maharashtra | 15972 | 10 | 10 |  |
| Manipur | 366 | 10 | 10 |  |
| Meghalaya | 399 | 10 | 10 |  |
| Mizoram | 374 | 10 | 10 |  |
| Nagaland | 247 | 10 | 10 |  |
| Odisha | 3196 | 10 | 10 |  |
| Punjab | 6500 | 10 | 10 |  |
| Rajasthan | 8122 | 10 | 10 |  |
| Sikkim | 148 | 10 | 10 |  |
| Tamil Nadu | 11515 | 10 | 10 |  |
| Telangana | 6259 | 10 | 10 |  |
| Tripura | 269 | 10 | 10 |  |
| Uttar Pradesh | 8910 | 10 | 10 |  |
| Uttarakhand | 1890 | 10 | 10 |  |
| West Bengal | 4439 | 10 | 10 |  |
| Andaman and Nicobar Islands | 38 | 10 | 10 |  |
| Chandigarh | 215 | 10 | 10 |  |
| Dadra and Nagar Haveli and Daman and Diu | 95 | 10 | 10 |  |
| Delhi | 1821 | 10 | 10 |  |
| Jammu and Kashmir | 989 | 10 | 10 |  |
| Ladakh | 26 | 10 | 10 |  |
| Lakshadweep | 6 | 6 | 6 | Only 6 local records exist; all were checked. |
| Puducherry | 291 | 10 | 10 |  |

Full sampled IDs, coordinates, source URLs, and match flags are in `verification.json`.

## 20 sparse rural locations: before / after

Radius: 20 km; each selected district centre has 1–80 local OSM records within the radius, so these are sparse rural checks rather than major-city centres. Three locations are in West Bengal; the other 17 are one per state/UT. Before local directory = National Hospital Directory confirmed rows only. Old state-shard = previous state-sharded OSM directory (where baseline supplied). OSM only = current per-district OSM directory. After the merge adds PMGSY confirmed records and the NHD count. District reference centre is the layer bbox midpoint.

| # | State / UT | District | Lat | Lon | NHD only (before local) | OSM old state shards | OSM only (district files) | PMGSY added | Combined after |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | West Bengal | Puruliya | 23.2 | 86.365 | 0 | 21 | 21 | 11 | 32 |
| 2 | West Bengal | Purba Medinipur | 22.055 | 87.81 | 0 | 29 | 29 | 21 | 50 |
| 3 | West Bengal | Uttar Dinajpur | 25.87 | 88.17 | 0 | 4 | 4 | 4 | 8 |
| 4 | Manipur | Imphal West | 24.705 | 93.16 | 0 | 14 | 14 | 7 | 21 |
| 5 | Meghalaya | South Garo Hills | 25.345 | 90.6 | 0 | 14 | 14 | 5 | 19 |
| 6 | Mizoram | Kolasib | 24.235 | 92.715 | 0 | 12 | 12 | 2 | 14 |
| 7 | Nagaland | Mon | 26.735 | 95.01 | 0 | 4 | 4 | 11 | 15 |
| 8 | Odisha | Debagarh | 21.435 | 84.85 | 0 | 6 | 6 | 5 | 11 |
| 9 | Puducherry | Yanam | 16.73 | 82.245 | 1 | 25 | 25 | 18 | 44 |
| 10 | Punjab | Rupnagar | 31.095 | 76.515 | 1 | 62 | 62 | 51 | 114 |
| 11 | Rajasthan | Pratapgarh | 24.02 | 74.645 | 0 | 12 | 12 | 6 | 18 |
| 12 | Sikkim | North | 27.755 | 88.505 | 0 | 2 | 2 | 0 | 2 |
| 13 | Tamil Nadu | Ariyalur | 11.15 | 79.225 | 0 | 64 | 64 | 24 | 88 |
| 14 | Tripura | North Tripura | 24.09 | 92.125 | 0 | 29 | 29 | 8 | 37 |
| 15 | Uttar Pradesh | Shrawasti | 27.61 | 81.915 | 0 | 17 | 17 | 14 | 31 |
| 16 | Uttarakhand | Champawat | 29.29 | 80.06 | 0 | 42 | 42 | 42 | 84 |
| 17 | Arunachal Pradesh | East Kameng | 27.445 | 92.905 | 0 | 1 | 1 | 9 | 10 |
| 18 | Dadra and Nagar Haveli and Daman and Diu | Diu | 20.735 | 71.015 | 0 | 60 | 60 | 8 | 68 |
| 19 | Jammu and Kashmir | Ganderbal | 34.315 | 75.19 | 0 | 4 | 4 | 4 | 8 |
| 20 | Assam | Dima Hasao | 25.395 | 93.005 | 0 | 3 | 3 | 4 | 7 |

West Bengal locations: **3**. No regression versus the old state-shard directory: **yes**.

## Remaining verification limits

- District assignment uses the CC BY 4.0 2011 Census boundary reference; 673 records (0.5%) were outside simplified polygons (mostly coastal/metro edges) and were assigned to the nearest district boundary. They remain searchable from neighbouring district files within the search radius.
- Spot checks confirm the shipped record matches the extracted source element; they do not prove a facility is open or correctly located in reality.
- PMGSY records are a 2020 survey; the rural table reports confirmed PMGSY additions within 20 km, not proof that each facility is functioning. Records without a confirmed point are excluded from the radius counts and listed separately in the app.
- The 20 rural points are deterministic sparse-district checks, not a statistical sample of all rural India.
