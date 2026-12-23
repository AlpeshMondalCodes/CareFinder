# Reference data and source register

## District boundary reference

`india-districts-2011.json` is a simplified lookup of 640 real Census 2011 districts (one unnamed placeholder polygon in the source was excluded) with state, name, bounding box, and simplified ring coordinates. It was derived from the DataMeet India Maps repository:

- Source: https://github.com/datameet/maps/tree/master/Districts/Census_2011 (`2011_Dist.dbf` and `2011_Dist.shp`)
- Licence: CC BY 4.0 (https://github.com/datameet/maps/blob/master/LICENSE), attribution: DataMeet India community.
- Retrieved: 2026-12-23.
- Processing: shapefile rings rounded to 2 decimal degrees and Douglas–Peucker simplified (0.015 degree tolerance) so the file stays small enough to ship in the repository. It is used to assign OSM records and validate hospital-directory coordinates; it is not shown on the map or published in `public/`.
- The lookup is a 2011 snapshot. Districts created later are not separately delineated; the hospital-directory builder accepts those when the coordinate is confirmed inside the reported state, and the OSM directory assigns their facilities to the 2011 parent district. Telangana districts are split out of 2011 Andhra Pradesh, Leh/Kargil out of 2011 Jammu & Kashmir, and Dadra & Nagar Haveli + Daman & Diu are combined to the current 36-state/UT map.

## Source register

Probed 2026-12-23 from this environment. Imported sources must have a recorded source URL, licence, and data date. Hosts that were unreachable or whose reuse terms were not verified are listed only and were not imported.

### Imported or used as reference

| Source | URL | Licence | Data date / retrieved | Use |
|---|---|---|---|---|
| OpenStreetMap (live Overpass and bundled Delhi snapshot) | https://www.openstreetmap.org/copyright | ODbL-1.0, © OpenStreetMap contributors (https://www.openstreetmap.org/copyright, https://opendatacommons.org/licenses/odbl/1-0/) | Delhi snapshot refreshed monthly; local OSM India directory removed 2026-12-23 | Nearby facilities are queried live through Overpass; `public/data/osm/delhi.json` is a bundled 6 km snapshot. The former per-district `public/data/osm/india-directory/` was removed. |
| National Hospital Directory (data.gov.in) | https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month | GODL-India via data.gov.in Terms of Use (https://www.data.gov.in/terms-of-use); the resource's own `field_data_licence` is blank | source updated 2025-06-02, data till 2023-10-31; local sanitized build 2026-12-23 | Imported into `public/data/hospital-directory/` and used for the official-directory comparison in `COVERAGE.md`. |
| PMGSY Rural Facilities (GitHub mirror) | https://github.com/pratapvardhan/rural-facilities-pmgsy (CSVs via https://raw.githubusercontent.com/pratapvardhan/rural-facilities-pmgsy/master/) | GODL-India (repository README; https://www.data.gov.in/terms-of-use), attribution: PMGSY Rural Facilities Dataset, Ministry of Rural Development 2020 | data dated 2020-12-21; downloaded 2026-12-23 | Imported into `public/data/pmgsy/india-directory/`. Medical category only, restricted to Primary Health Centre, Community Health Centre and Bedded Hospital; Veterinary Hospital rows are excluded. |
| India Post pincode boundaries | https://www.data.gov.in/catalog/all-india-pincode-boundary-geo-json (downloaded via the cleaned mirror https://github.com/purushottammohanty/indiapost-gis) | GODL-India via data.gov.in Terms of Use (https://www.data.gov.in/terms-of-use), attribution: India Post pincode boundaries via data.gov.in | downloaded 2026-12-23 | Simplified pincode zones for location-unconfirmed records, split by Census 2011 district in `public/data/pincode/`. Approximate zones only; no facility coordinates are inferred. |
| DataMeet Census 2011 district boundaries | https://github.com/datameet/maps/tree/master/Districts/Census_2011 | CC BY 4.0 (https://github.com/datameet/maps/blob/master/LICENSE) | retrieved 2026-12-23 | Reference only; simplified copy in `scripts/data/india-districts-2011.json` is not published in `public/`. |

### Listed only — not imported

| Candidate source | URL | Access / licence finding | Decision |
|---|---|---|---|
| ABDM Health Facility Registry | https://abdm.gov.in/health-facility-registry -> https://nhpr.abdm.gov.in:443/nhpr/v4 | Redirect resolved (HTTP 200, 1,848 bytes), but no public spatial API, bulk download, response schema, or reuse terms were verified. | Not imported; existing `abdmHfr` registry entry remains disabled. |
| National Health Mission (NHM) | https://nhm.gov.in/ | Reachable (HTTP 200), but no facility-level open dataset with recorded reuse terms was identified. | Listed only; not imported. |
| PMGSY / GeoSadak official portals | https://pmgsy.nic.in/, https://omms.nic.in/, https://geosadak-pmgsy.nic.in/, https://geosadak.nic.in/, https://rural.nic.in/ | PMGSY timed out; the other hosts did not resolve from this environment. The 2020 facility CSVs were obtained from the licensed GitHub mirror above instead. | Portal not imported; the mirror is imported (human-health facilities only, no veterinary). |
| Rural Health Statistics (RHS) / HMIS | https://ruralhealthstats.gov.in/, https://rural.nic.in/, https://hmis.mohfw.gov.in/#!/ | The first two hosts did not resolve. The RHS link on nhm.gov.in points to the HMIS portal; its page loads but `https://hmis.mohfw.gov.in/api/` returns HTTP 401 Unauthorized, so no public district-level RHS table could be retrieved. | Listed only; no numeric RHS comparison claimed in `COVERAGE.md`. |
| Census India open data | https://opendata.censusindia.gov.in/, https://censusindia.gov.in/ | Open-data host did not resolve; main host redirected without a verified open facility dataset/licence. | Listed only; not imported. |
| data.gov.in API | https://api.data.gov.in/ | Returned 403/404 for tested unauthenticated requests; no API key or rate/reuse terms were recorded for a client-side key. | Listed only; not imported. |
| OpenCity bulk download | https://data.opencity.in/ | Returned HTTP 403 for automated access. | Listed only; not imported here. |
| PM-JAY | https://pmjay.gov.in/ | Timed out from this environment. | Listed only; not imported. |
| `udit-001/india-maps-data` current district GeoJSON | https://github.com/udit-001/india-maps-data | GitHub API reports `license: null`; README says data is curated from public sources without a licence grant. | Listed only; not imported (no clear reuse licence). |
