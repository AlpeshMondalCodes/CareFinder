# District coverage report

Generated: 2026-12-23T04:25:27.574Z

This report covers all 36 states/UTs and 640 Census 2011 districts: every district has a generated per-district file in `districts/`, including districts with zero mapped records. District shapes are a 2011 Census reference (DataMeet, CC BY 4.0); districts created after 2011 are not separately delineated and their facilities are assigned to the 2011 parent district. This gap is not hidden: post-2011 districts are listed as a remaining limitation, not claimed as separately covered.

## Sources

| Source | URL | Licence | Data date | Use |
|---|---|---|---|---|
| OpenStreetMap via Geofabrik zonal extracts | https://download.geofabrik.de/asia/india.html | ODbL-1.0 (https://opendatacommons.org/licenses/odbl/1-0/); © OpenStreetMap contributors | 2026-12-22T08:09:19.829Z | Imported into per-district local files. |
| National Hospital Directory (data.gov.in) | https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month | GODL-India (https://www.data.gov.in/terms-of-use) | 2026-12-23T02:52:49.949Z | Imported state layers; counts used for comparison. |
| PMGSY Rural Facilities (GitHub mirror of the 2020 PMGSY survey) | https://github.com/pratapvardhan/rural-facilities-pmgsy | GODL-India (https://www.data.gov.in/terms-of-use); PMGSY Rural Facilities Dataset, Ministry of Rural Development 2020 | 2020-12-21 | Imported per district: Medical PHC, CHC and Bedded Hospital only; Veterinary Hospital excluded. |
| DataMeet Census 2011 district boundaries | https://github.com/datameet/maps/tree/master/Districts/Census_2011 | CC BY 4.0 (https://github.com/datameet/maps/blob/master/LICENSE) | 2026-12-23 | Reference only for district assignment; not redistributed. |

Not imported (licence/access unresolved or incomplete — listed for traceability only): ABDM Health Facility Registry (`https://abdm.gov.in/health-facility-registry`, redirects to `https://nhpr.abdm.gov.in/nhpr/v4`; no public spatial API/terms verified), NHM (`https://nhm.gov.in/`, reachable but no facility-level open download verified), GeoSadak/PMGSY official map server (`https://geosadak-pmgsy.nic.in/`, host did not resolve; the 2020 PMGSY facility CSVs are imported from the GitHub mirror above), Census India open data (`https://opendata.censusindia.gov.in/`, host did not resolve), `udit-001/india-maps-data` (current district GeoJSON, but GitHub reports no licence), data.gov.in API (`https://api.data.gov.in/`, 403/404), OpenCity bulk download (`https://data.opencity.in/`, 403). See `scripts/data/README.md` for probe details.

## Summary

- States/UTs: **36**; Census 2011 district files: **640**.
- OpenStreetMap local records: **1,31,023**; districts with mapped records: **639**; without mapped records: **1**. All OSM records have a confirmed point (object centre for ways/relations).
- National Hospital Directory rows: **30,261** (35 state/UT labels; no Delhi or Ladakh rows). 30,260 matched to a Census 2011 district; 1 remain unmatched. Of the NHD rows, only rows with a confirmed point can appear in radius results; the rest are location unconfirmed.
- PMGSY Medical rows kept (PHC, CHC, Bedded Hospital; Veterinary Hospital excluded): **59,706**. After coordinate validation and de-duplication: **54,910 confirmed** records in **613** district files, plus **1,147 location-unconfirmed** records in a separate by-district list. Duplicates removed against OSM: **3,087**; against the hospital directory: **6**.
- Districts with no local record from any source: **1**.

## Official facility count comparison

The National Hospital Directory is the official data.gov.in directory used here for comparison. Its rows are not a live census of open facilities, and several states have no coordinate rows; a district with zero NHD rows is therefore a gap in this comparison, not evidence that no facility exists. The PMGSY 2020 survey is the other official source imported here: it is a facility survey, not a live functional register, and its PHC/CHC/Bedded Hospital categories are not the same definitions used by Rural Health Statistics. District-level RHS figures could not be obtained on 2026-12-23: `ruralhealthstats.gov.in` and `rural.nic.in` did not resolve; the RHS link on `nhm.gov.in` points to the HMIS portal (`https://hmis.mohfw.gov.in/#!/`), whose page loads but whose API returns HTTP 401 Unauthorized; `api.data.gov.in` returned HTTP 404 without an API key. No numeric RHS comparison is therefore claimed. Use the per-district table to see where OSM, NHD and PMGSY agree or where a source is absent.

## State / UT summary

| State / UT | District files | Districts with OSM records | OSM records | NHD rows | NHD confirmed | NHD location unconfirmed | NHD unmatched | PMGSY confirmed | PMGSY location unconfirmed | PMGSY unmatched |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Andhra Pradesh | 13 | 13 | 7,199 | 1,215 | 380 | 835 | 0 | 2,451 | 37 | 5 |
| Arunachal Pradesh | 16 | 16 | 159 | 10 | 3 | 7 | 0 | 345 | 16 | 4 |
| Assam | 27 | 27 | 2,098 | 183 | 55 | 128 | 0 | 1,527 | 96 | 30 |
| Bihar | 38 | 38 | 6,498 | 1,039 | 262 | 777 | 0 | 2,842 | 39 | 1 |
| Chhattisgarh | 18 | 18 | 1,854 | 445 | 102 | 343 | 0 | 1,486 | 6 | 2 |
| Goa | 2 | 2 | 601 | 84 | 14 | 70 | 0 | 0 | 0 | 0 |
| Gujarat | 26 | 26 | 8,785 | 3,806 | 647 | 3,159 | 0 | 2,598 | 30 | 3 |
| Haryana | 21 | 21 | 2,915 | 1,667 | 379 | 1,288 | 0 | 1,494 | 40 | 7 |
| Himachal Pradesh | 12 | 12 | 900 | 481 | 184 | 297 | 0 | 1,443 | 25 | 0 |
| Jharkhand | 24 | 24 | 2,013 | 478 | 166 | 312 | 0 | 1,840 | 53 | 0 |
| Karnataka | 30 | 30 | 8,182 | 2,226 | 909 | 1,317 | 0 | 4,081 | 44 | 1 |
| Kerala | 14 | 14 | 11,746 | 890 | 381 | 509 | 0 | 2,840 | 75 | 0 |
| Madhya Pradesh | 50 | 50 | 5,986 | 898 | 351 | 546 | 1 | 3,563 | 37 | 2 |
| Maharashtra | 35 | 35 | 15,972 | 4,806 | 1,546 | 3,260 | 0 | 5,136 | 40 | 1 |
| Manipur | 9 | 9 | 366 | 19 | 0 | 19 | 0 | 312 | 51 | 0 |
| Meghalaya | 7 | 7 | 399 | 62 | 0 | 62 | 0 | 151 | 6 | 1 |
| Mizoram | 8 | 8 | 374 | 86 | 0 | 86 | 0 | 50 | 3 | 0 |
| Nagaland | 11 | 11 | 247 | 14 | 0 | 14 | 0 | 200 | 15 | 0 |
| Odisha | 30 | 30 | 3,196 | 718 | 0 | 718 | 0 | 1,664 | 17 | 1 |
| Punjab | 20 | 20 | 6,500 | 1,201 | 0 | 1,201 | 0 | 2,204 | 45 | 8 |
| Rajasthan | 33 | 33 | 8,122 | 1,209 | 0 | 1,209 | 0 | 3,230 | 28 | 1 |
| Sikkim | 4 | 4 | 148 | 2 | 0 | 2 | 0 | 53 | 5 | 0 |
| Tamil Nadu | 32 | 32 | 11,515 | 2,399 | 0 | 2,399 | 0 | 2,259 | 30 | 3 |
| Telangana | 10 | 10 | 6,259 | 1,340 | 51 | 1,289 | 0 | 1,231 | 91 | 73 |
| Tripura | 4 | 4 | 269 | 41 | 0 | 41 | 0 | 88 | 1 | 0 |
| Uttar Pradesh | 71 | 71 | 8,910 | 3,156 | 0 | 3,156 | 0 | 7,707 | 124 | 9 |
| Uttarakhand | 13 | 13 | 1,890 | 390 | 0 | 390 | 0 | 1,736 | 38 | 2 |
| West Bengal | 19 | 19 | 4,439 | 1,165 | 0 | 1,165 | 0 | 1,238 | 17 | 1 |
| Andaman and Nicobar Islands | 3 | 2 | 38 | 5 | 0 | 5 | 0 | 0 | 0 | 0 |
| Chandigarh | 1 | 1 | 215 | 59 | 23 | 36 | 0 | 0 | 0 | 0 |
| Dadra and Nagar Haveli and Daman and Diu | 3 | 3 | 95 | 23 | 4 | 19 | 0 | 0 | 0 | 0 |
| Delhi | 9 | 9 | 1,821 | 0 | 0 | 0 | 0 | 1 | 0 | 0 |
| Jammu and Kashmir | 20 | 20 | 989 | 96 | 20 | 76 | 0 | 1,030 | 129 | 0 |
| Ladakh | 2 | 2 | 26 | 0 | 0 | 0 | 0 | 58 | 0 | 0 |
| Lakshadweep | 1 | 1 | 6 | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| Puducherry | 4 | 4 | 291 | 47 | 0 | 47 | 0 | 52 | 9 | 0 |

Columns: **OSM records** are local directory facilities with coordinates; **NHD rows** are official directory rows matched to that 2011 district (including location-unconfirmed rows); **NHD confirmed** have a validated coordinate; **NHD location unconfirmed** omit coordinates and never appear in radius results; **NHD unmatched** could not be assigned to a 2011 district. **PMGSY confirmed** records have a validated point and are stored in that district file; **PMGSY location unconfirmed** are in the separate list and have no distance or map pin; **PMGSY unmatched** are unconfirmed records whose reported district label has no 2011 match.

## Per-district report

| State / UT | District (Census 2011) | OSM records | NHD rows | NHD confirmed | NHD location unconfirmed | PMGSY confirmed | PMGSY location unconfirmed | Comparison / remaining gap |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Telangana | Adilabad | 496 | 29 | 0 | 29 | 120 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Agra | 361 | 199 | 0 | 199 | 146 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | Ahmadabad | 1,045 | 1,129 | 192 | 937 | 75 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Ahmadnagar | 801 | 115 | 43 | 72 | 526 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Mizoram | Aizawl | 105 | 26 | 0 | 26 | 10 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Ajmer | 374 | 64 | 0 | 64 | 79 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Akola | 352 | 34 | 6 | 28 | 78 | 0 | OSM + NHD + PMGSY |
| Kerala | Alappuzha | 674 | 58 | 25 | 33 | 220 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Aligarh | 309 | 69 | 0 | 69 | 127 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Alirajpur | 35 | 0 | 0 | 0 | 16 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Allahabad | 360 | 145 | 0 | 145 | 270 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttarakhand | Almora | 132 | 20 | 0 | 20 | 147 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Alwar | 669 | 86 | 0 | 86 | 115 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Haryana | Ambala | 121 | 86 | 29 | 57 | 55 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Ambedkar Nagar | 69 | 24 | 0 | 24 | 68 | 6 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Amravati | 546 | 64 | 24 | 40 | 108 | 0 | OSM + NHD + PMGSY |
| Gujarat | Amreli | 380 | 30 | 4 | 26 | 57 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Amritsar | 251 | 185 | 0 | 185 | 169 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | Anand | 188 | 145 | 30 | 115 | 101 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Andhra Pradesh | Anantapur | 545 | 44 | 19 | 25 | 272 | 0 | OSM + NHD + PMGSY |
| Jammu and Kashmir | Anantnag | 63 | 4 | 2 | 2 | 58 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | Anjaw | 7 | 0 | 0 | 0 | 20 | 0 | OSM + PMGSY |
| Odisha | Anugul | 242 | 15 | 0 | 15 | 47 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Anuppur | 123 | 2 | 0 | 2 | 153 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Araria | 260 | 11 | 0 | 11 | 52 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Ariyalur | 73 | 5 | 0 | 5 | 33 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Ashoknagar | 25 | 0 | 0 | 0 | 33 | 0 | OSM + PMGSY |
| Uttar Pradesh | Auraiya | 36 | 8 | 0 | 8 | 74 | 0 | OSM + NHD + PMGSY |
| Bihar | Aurangabad | 244 | 11 | 2 | 9 | 66 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Aurangabad | 638 | 118 | 43 | 75 | 239 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Azamgarh | 266 | 48 | 0 | 48 | 196 | 0 | OSM + NHD + PMGSY |
| Jammu and Kashmir | Badgam | 105 | 5 | 1 | 4 | 84 | 0 | OSM + NHD + PMGSY |
| Karnataka | Bagalkot | 143 | 50 | 12 | 38 | 113 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttarakhand | Bageshwar | 78 | 3 | 0 | 3 | 62 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Baghpat | 58 | 23 | 0 | 23 | 24 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Bahraich | 60 | 10 | 0 | 10 | 184 | 8 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Baksa | 83 | 0 | 0 | 0 | 33 | 10 | OSM + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Balaghat | 148 | 9 | 4 | 5 | 61 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Balangir | 247 | 23 | 0 | 23 | 70 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Baleshwar | 272 | 26 | 0 | 26 | 85 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Ballia | 72 | 12 | 0 | 12 | 138 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Balrampur | 36 | 10 | 0 | 10 | 45 | 0 | OSM + NHD + PMGSY |
| Gujarat | Banas Kantha | 240 | 95 | 7 | 88 | 143 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Banda | 72 | 12 | 0 | 12 | 50 | 0 | OSM + NHD + PMGSY |
| Jammu and Kashmir | Bandipore | 22 | 0 | 0 | 0 | 45 | 0 | OSM + PMGSY |
| Karnataka | Bangalore Rural | 89 | 89 | 36 | 53 | 93 | 0 | OSM + NHD + PMGSY |
| Karnataka | Bangalore | 3,302 | 993 | 499 | 494 | 66 | 0 | OSM + NHD + PMGSY |
| Bihar | Banka | 193 | 10 | 2 | 8 | 48 | 0 | OSM + NHD + PMGSY |
| West Bengal | Bankura | 283 | 35 | 0 | 35 | 74 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Banswara | 298 | 11 | 0 | 11 | 135 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Bara Banki | 84 | 25 | 0 | 25 | 136 | 6 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Bargarh | 96 | 26 | 0 | 26 | 79 | 0 | OSM + NHD + PMGSY |
| Jammu and Kashmir | Baramula | 164 | 4 | 1 | 3 | 126 | 35 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Baran | 277 | 4 | 0 | 4 | 32 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| West Bengal | Barddhaman | 405 | 117 | 0 | 117 | 123 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Bareilly | 262 | 107 | 0 | 107 | 166 | 8 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Barmer | 386 | 7 | 0 | 7 | 86 | 0 | OSM + NHD + PMGSY |
| Punjab | Barnala | 177 | 36 | 0 | 36 | 63 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Barpeta | 91 | 3 | 2 | 1 | 68 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Barwani | 210 | 8 | 3 | 5 | 202 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Chhattisgarh | Bastar | 222 | 7 | 3 | 4 | 71 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Basti | 162 | 14 | 0 | 14 | 82 | 0 | OSM + NHD + PMGSY |
| Punjab | Bathinda | 398 | 73 | 0 | 73 | 115 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Bauda | 14 | 5 | 0 | 5 | 15 | 0 | OSM + NHD + PMGSY |
| Bihar | Begusarai | 262 | 45 | 3 | 42 | 43 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Belgaum | 302 | 102 | 31 | 71 | 308 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Bellary | 205 | 53 | 22 | 31 | 131 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Betul | 184 | 11 | 4 | 7 | 77 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Bhadrak | 84 | 15 | 0 | 15 | 51 | 0 | OSM + NHD + PMGSY |
| Bihar | Bhagalpur | 244 | 38 | 6 | 32 | 96 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Bhandara | 238 | 18 | 4 | 14 | 99 | 8 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Bharatpur | 132 | 27 | 0 | 27 | 132 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | Bharuch | 268 | 99 | 13 | 86 | 55 | 0 | OSM + NHD + PMGSY |
| Gujarat | Bhavnagar | 245 | 81 | 18 | 63 | 70 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Bhilwara | 186 | 44 | 0 | 44 | 71 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Bhind | 30 | 1 | 0 | 1 | 44 | 0 | OSM + NHD + PMGSY |
| Haryana | Bhiwani | 188 | 59 | 14 | 45 | 116 | 0 | OSM + NHD + PMGSY |
| Bihar | Bhojpur | 236 | 9 | 5 | 4 | 65 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Bhopal | 338 | 146 | 64 | 82 | 14 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Bid | 491 | 39 | 18 | 21 | 194 | 0 | OSM + NHD + PMGSY |
| Karnataka | Bidar | 124 | 20 | 5 | 15 | 117 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Chhattisgarh | Bijapur | 8 | 4 | 3 | 1 | 49 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Bijapur | 225 | 37 | 4 | 33 | 166 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Bijnor | 117 | 50 | 0 | 50 | 120 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Bikaner | 171 | 20 | 0 | 20 | 120 | 0 | OSM + NHD + PMGSY |
| Chhattisgarh | Bilaspur | 141 | 67 | 15 | 52 | 108 | 0 | OSM + NHD + PMGSY |
| Himachal Pradesh | Bilaspur | 52 | 20 | 4 | 16 | 155 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| West Bengal | Birbhum | 248 | 31 | 0 | 31 | 38 | 0 | OSM + NHD + PMGSY |
| Manipur | Bishnupur | 39 | 0 | 0 | 0 | 38 | 3 | OSM + PMGSY + PMGSY unconfirmed |
| Jharkhand | Bokaro | 150 | 36 | 9 | 27 | 66 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Bongaigaon | 41 | 6 | 1 | 5 | 42 | 9 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Budaun | 97 | 22 | 0 | 22 | 100 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Bulandshahr | 89 | 52 | 0 | 52 | 181 | 7 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Buldana | 379 | 19 | 8 | 11 | 54 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Bundi | 70 | 10 | 0 | 10 | 26 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Burhanpur | 56 | 15 | 4 | 11 | 87 | 0 | OSM + NHD + PMGSY |
| Bihar | Buxar | 131 | 11 | 2 | 9 | 37 | 0 | OSM + NHD + PMGSY |
| Assam | Cachar | 52 | 15 | 5 | 10 | 79 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Delhi | Central | 61 | 0 | 0 | 0 | 0 | 0 | OSM |
| Himachal Pradesh | Chamba | 54 | 31 | 16 | 15 | 118 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttarakhand | Chamoli | 103 | 6 | 0 | 6 | 179 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttarakhand | Champawat | 52 | 5 | 0 | 5 | 51 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Mizoram | Champhai | 62 | 12 | 0 | 12 | 10 | 0 | OSM + NHD + PMGSY |
| Karnataka | Chamrajnagar | 80 | 15 | 4 | 11 | 106 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Chandauli | 80 | 20 | 0 | 20 | 153 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Manipur | Chandel | 13 | 0 | 0 | 0 | 27 | 4 | OSM + PMGSY + PMGSY unconfirmed |
| Chandigarh | Chandigarh | 215 | 59 | 23 | 36 | 0 | 0 | OSM + NHD |
| Maharashtra | Chandrapur | 447 | 35 | 15 | 20 | 57 | 0 | OSM + NHD + PMGSY |
| Arunachal Pradesh | Changlang | 18 | 0 | 0 | 0 | 13 | 2 | OSM + PMGSY + PMGSY unconfirmed |
| Jharkhand | Chatra | 98 | 20 | 6 | 14 | 40 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Chennai | 769 | 552 | 0 | 552 | 0 | 0 | OSM + NHD |
| Madhya Pradesh | Chhatarpur | 28 | 6 | 1 | 5 | 48 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Chhindwara | 83 | 6 | 2 | 4 | 118 | 0 | OSM + NHD + PMGSY |
| Karnataka | Chikkaballapura | 68 | 12 | 2 | 10 | 88 | 0 | OSM + NHD + PMGSY |
| Karnataka | Chikmagalur | 117 | 31 | 10 | 21 | 150 | 0 | OSM + NHD + PMGSY |
| Assam | Chirang | 29 | 0 | 0 | 0 | 27 | 0 | OSM + PMGSY |
| Karnataka | Chitradurga | 129 | 18 | 7 | 11 | 112 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Chitrakoot | 52 | 2 | 0 | 2 | 61 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Chittaurgarh | 121 | 13 | 0 | 13 | 60 | 0 | OSM + NHD + PMGSY |
| Andhra Pradesh | Chittoor | 573 | 107 | 35 | 72 | 255 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Manipur | Churachandpur | 75 | 2 | 0 | 2 | 39 | 6 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Churu | 166 | 10 | 0 | 10 | 94 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | Coimbatore | 637 | 262 | 0 | 262 | 55 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Cuddalore | 274 | 30 | 0 | 30 | 52 | 0 | OSM + NHD + PMGSY |
| Andhra Pradesh | Y.s.r. | 447 | 59 | 15 | 44 | 124 | 0 | OSM + NHD + PMGSY |
| Odisha | Cuttack | 313 | 105 | 0 | 105 | 101 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Dadra and Nagar Haveli and Daman and Diu | Dadra & Nagar Haveli | 62 | 18 | 0 | 18 | 0 | 0 | OSM + NHD |
| Chhattisgarh | Dakshin Bastar Dantewada | 21 | 6 | 3 | 3 | 44 | 0 | OSM + NHD + PMGSY |
| West Bengal | Dakshin Dinajpur | 145 | 3 | 0 | 3 | 15 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Dakshina Kannada | 215 | 117 | 52 | 65 | 107 | 9 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Dadra and Nagar Haveli and Daman and Diu | Daman | 26 | 5 | 4 | 1 | 0 | 0 | OSM + NHD |
| Madhya Pradesh | Damoh | 28 | 3 | 3 | 0 | 24 | 0 | OSM + NHD + PMGSY |
| Bihar | Darbhanga | 267 | 42 | 8 | 34 | 48 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| West Bengal | Darjiling | 198 | 30 | 0 | 30 | 66 | 0 | OSM + NHD + PMGSY |
| Assam | Darrang | 37 | 1 | 1 | 0 | 34 | 11 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Datia | 12 | 2 | 0 | 2 | 18 | 7 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Davanagere | 198 | 38 | 12 | 26 | 106 | 0 | OSM + NHD + PMGSY |
| Odisha | Debagarh | 12 | 0 | 0 | 0 | 10 | 0 | OSM + PMGSY |
| Uttarakhand | Dehradun | 240 | 131 | 0 | 131 | 111 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jharkhand | Deoghar | 185 | 14 | 7 | 7 | 97 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Deoria | 86 | 21 | 0 | 21 | 116 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Dewas | 52 | 35 | 6 | 29 | 127 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tripura | Dhalai | 68 | 5 | 0 | 5 | 11 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Chhattisgarh | Dhamtari | 44 | 11 | 3 | 8 | 50 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Dhanbad | 197 | 44 | 13 | 31 | 106 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Dhar | 76 | 20 | 1 | 19 | 200 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Dharmapuri | 161 | 33 | 0 | 33 | 70 | 0 | OSM + NHD + PMGSY |
| Karnataka | Dharwad | 206 | 90 | 31 | 59 | 67 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Dhaulpur | 48 | 7 | 0 | 7 | 68 | 0 | OSM + NHD + PMGSY |
| Assam | Dhemaji | 24 | 1 | 0 | 1 | 23 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Dhenkanal | 79 | 19 | 0 | 19 | 40 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Dhubri | 53 | 2 | 0 | 2 | 50 | 6 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Dhule | 288 | 48 | 12 | 36 | 174 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | Dibang Valley | 2 | 0 | 0 | 0 | 3 | 0 | OSM + PMGSY |
| Assam | Dibrugarh | 95 | 20 | 6 | 14 | 144 | 8 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Dindigul | 218 | 52 | 0 | 52 | 134 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Dindori | 39 | 0 | 0 | 0 | 141 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Dadra and Nagar Haveli and Daman and Diu | Diu | 7 | 0 | 0 | 0 | 0 | 0 | OSM |
| Jammu and Kashmir | Doda | 8 | 1 | 0 | 1 | 65 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | Dohad | 266 | 49 | 7 | 42 | 110 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jharkhand | Dumka | 153 | 18 | 6 | 12 | 64 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Dungarpur | 86 | 8 | 0 | 8 | 68 | 0 | OSM + NHD + PMGSY |
| Chhattisgarh | Durg | 310 | 64 | 22 | 42 | 103 | 0 | OSM + NHD + PMGSY |
| Nagaland | Dimapur | 56 | 5 | 0 | 5 | 13 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Delhi | East | 174 | 0 | 0 | 0 | 0 | 0 | OSM |
| Sikkim | East | 66 | 2 | 0 | 2 | 17 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Meghalaya | East Garo Hills | 39 | 2 | 0 | 2 | 27 | 0 | OSM + NHD + PMGSY |
| Andhra Pradesh | East Godavari | 770 | 163 | 55 | 108 | 167 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | East Kameng | 1 | 0 | 0 | 0 | 20 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Meghalaya | East Khasi Hills | 92 | 17 | 0 | 17 | 32 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | East Nimar | 31 | 10 | 6 | 4 | 47 | 0 | OSM + NHD + PMGSY |
| Arunachal Pradesh | East Siang | 17 | 2 | 2 | 0 | 36 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Ernakulam | 1,623 | 180 | 101 | 79 | 247 | 8 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Erode | 575 | 111 | 0 | 111 | 52 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Etah | 42 | 16 | 0 | 16 | 102 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Etawah | 52 | 17 | 0 | 17 | 40 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Faizabad | 113 | 23 | 0 | 23 | 50 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Haryana | Faridabad | 269 | 282 | 62 | 220 | 25 | 0 | OSM + NHD + PMGSY |
| Punjab | Faridkot | 152 | 34 | 0 | 34 | 59 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Farrukhabad | 45 | 18 | 0 | 18 | 38 | 0 | OSM + NHD + PMGSY |
| Haryana | Fatehabad | 68 | 33 | 2 | 31 | 24 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Fatehgarh Sahib | 147 | 84 | 0 | 84 | 66 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Fatehpur | 80 | 20 | 0 | 20 | 169 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Firozabad | 72 | 18 | 0 | 18 | 62 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Firozpur | 332 | 53 | 0 | 53 | 164 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Gadag | 113 | 26 | 7 | 19 | 74 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Gajapati | 33 | 12 | 0 | 12 | 37 | 0 | OSM + NHD + PMGSY |
| Jammu and Kashmir | Ganderbal | 5 | 0 | 0 | 0 | 7 | 20 | OSM + PMGSY + PMGSY unconfirmed |
| Gujarat | Gandhinagar | 397 | 92 | 10 | 82 | 69 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Ganganagar | 226 | 42 | 0 | 42 | 61 | 0 | OSM + NHD + PMGSY |
| Odisha | Ganjam | 231 | 55 | 0 | 55 | 128 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Garhchiroli | 371 | 3 | 0 | 3 | 99 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Garhwa | 94 | 9 | 2 | 7 | 26 | 0 | OSM + NHD + PMGSY |
| Uttarakhand | Garhwal | 209 | 14 | 0 | 14 | 331 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Gautam Buddha Nagar | 239 | 188 | 0 | 188 | 82 | 0 | OSM + NHD + PMGSY |
| Bihar | Gaya | 490 | 44 | 13 | 31 | 64 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Ghaziabad | 217 | 260 | 0 | 260 | 116 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Ghazipur | 86 | 9 | 0 | 9 | 137 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Giridih | 173 | 20 | 9 | 11 | 26 | 0 | OSM + NHD + PMGSY |
| Assam | Goalpara | 64 | 3 | 2 | 1 | 47 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jharkhand | Godda | 139 | 10 | 2 | 8 | 144 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Golaghat | 58 | 7 | 2 | 5 | 69 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Gonda | 136 | 14 | 0 | 14 | 125 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Gondiya | 280 | 13 | 5 | 8 | 91 | 0 | OSM + NHD + PMGSY |
| Bihar | Gopalganj | 190 | 11 | 4 | 7 | 51 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Gorakhpur | 251 | 106 | 0 | 106 | 110 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Gulbarga | 280 | 49 | 6 | 43 | 244 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jharkhand | Gumla | 23 | 11 | 6 | 5 | 114 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Guna | 34 | 4 | 0 | 4 | 119 | 0 | OSM + NHD + PMGSY |
| Andhra Pradesh | Guntur | 843 | 184 | 50 | 134 | 283 | 0 | OSM + NHD + PMGSY |
| Punjab | Gurdaspur | 449 | 81 | 0 | 81 | 207 | 0 | OSM + NHD + PMGSY |
| Haryana | Gurgaon | 473 | 262 | 80 | 182 | 66 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Gwalior | 120 | 78 | 34 | 44 | 86 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Hailakandi | 23 | 0 | 0 | 0 | 19 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Himachal Pradesh | Hamirpur | 72 | 28 | 9 | 19 | 140 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Hamirpur | 40 | 11 | 0 | 11 | 54 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Hanumangarh | 174 | 14 | 0 | 14 | 73 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| West Bengal | Haora | 208 | 81 | 0 | 81 | 47 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Harda | 17 | 7 | 2 | 5 | 72 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Hardoi | 75 | 10 | 0 | 10 | 188 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttarakhand | Hardwar | 218 | 74 | 0 | 74 | 75 | 0 | OSM + NHD + PMGSY |
| Karnataka | Hassan | 245 | 33 | 12 | 21 | 189 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Mahamaya Nagar | 44 | 9 | 0 | 9 | 54 | 0 | OSM + NHD + PMGSY |
| Karnataka | Haveri | 88 | 17 | 6 | 11 | 102 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jharkhand | Hazaribagh | 77 | 25 | 5 | 20 | 53 | 9 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Hingoli | 209 | 8 | 3 | 5 | 122 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Haryana | Hisar | 171 | 120 | 21 | 99 | 110 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Hoshangabad | 52 | 17 | 5 | 12 | 84 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Hoshiarpur | 500 | 39 | 0 | 39 | 123 | 0 | OSM + NHD + PMGSY |
| West Bengal | Hugli | 364 | 74 | 0 | 74 | 99 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Telangana | Hyderabad | 748 | 852 | 51 | 801 | 0 | 0 | OSM + NHD |
| Kerala | Idukki | 477 | 25 | 6 | 19 | 243 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Manipur | Imphal East | 142 | 2 | 0 | 2 | 44 | 9 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Manipur | Imphal West | 9 | 14 | 0 | 14 | 0 | 13 | OSM + NHD + PMGSY unconfirmed only |
| Madhya Pradesh | Indore | 1,583 | 243 | 122 | 121 | 89 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Jabalpur | 98 | 76 | 17 | 59 | 27 | 0 | OSM + NHD + PMGSY |
| Odisha | Jagatsinghapur | 61 | 13 | 0 | 13 | 39 | 0 | OSM + NHD + PMGSY |
| Meghalaya | Jaintia Hills | 61 | 5 | 0 | 5 | 19 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Jaipur | 1,115 | 408 | 0 | 408 | 304 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Jaisalmer | 49 | 3 | 0 | 3 | 19 | 0 | OSM + NHD + PMGSY |
| Odisha | Jajapur | 101 | 19 | 0 | 19 | 65 | 0 | OSM + NHD + PMGSY |
| Punjab | Jalandhar | 619 | 135 | 0 | 135 | 201 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Jalaun | 64 | 13 | 0 | 13 | 110 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Jalgaon | 744 | 138 | 34 | 104 | 105 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Jalna | 190 | 22 | 8 | 14 | 82 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Jalor | 78 | 6 | 0 | 6 | 201 | 0 | OSM + NHD + PMGSY |
| West Bengal | Jalpaiguri | 397 | 13 | 0 | 13 | 140 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Jammu | 165 | 51 | 12 | 39 | 98 | 13 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | Jamnagar | 318 | 73 | 13 | 60 | 90 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Jamtara | 21 | 5 | 1 | 4 | 77 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Jamui | 223 | 10 | 0 | 10 | 34 | 0 | OSM + NHD + PMGSY |
| Chhattisgarh | Janjgir-champa | 59 | 6 | 1 | 5 | 62 | 0 | OSM + NHD + PMGSY |
| Chhattisgarh | Jashpur | 27 | 8 | 2 | 6 | 199 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Jaunpur | 129 | 56 | 0 | 56 | 96 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Jhabua | 24 | 1 | 1 | 0 | 27 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Haryana | Jhajjar | 84 | 22 | 6 | 16 | 40 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Jhalawar | 73 | 12 | 0 | 12 | 36 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Jhansi | 250 | 34 | 0 | 34 | 38 | 0 | OSM + NHD + PMGSY |
| Odisha | Jharsuguda | 69 | 14 | 0 | 14 | 25 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Jhunjhunun | 247 | 19 | 0 | 19 | 188 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Jodhpur | 250 | 66 | 0 | 66 | 96 | 0 | OSM + NHD + PMGSY |
| Assam | Jorhat | 88 | 14 | 5 | 9 | 81 | 0 | OSM + NHD + PMGSY |
| Gujarat | Junagadh | 417 | 68 | 6 | 62 | 85 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Jyotiba Phule Nagar | 46 | 19 | 0 | 19 | 45 | 0 | OSM + NHD + PMGSY |
| Gujarat | Kachchh | 370 | 92 | 17 | 75 | 116 | 0 | OSM + NHD + PMGSY |
| Bihar | Kaimur (bhabua) | 145 | 15 | 0 | 15 | 52 | 0 | OSM + NHD + PMGSY |
| Haryana | Kaithal | 103 | 22 | 7 | 15 | 97 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Kalahandi | 68 | 18 | 0 | 18 | 60 | 0 | OSM + NHD + PMGSY |
| Assam | Kamrup | 110 | 58 | 18 | 40 | 115 | 0 | OSM + NHD + PMGSY |
| Assam | Kamrup Metropolitan | 559 | 3 | 0 | 3 | 0 | 0 | OSM + NHD |
| Tamil Nadu | Kancheepuram | 1,277 | 151 | 0 | 151 | 98 | 0 | OSM + NHD + PMGSY |
| Odisha | Kandhamal | 38 | 13 | 0 | 13 | 55 | 0 | OSM + NHD + PMGSY |
| Himachal Pradesh | Kangra | 188 | 84 | 33 | 51 | 271 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Chhattisgarh | Uttar Bastar Kanker | 36 | 4 | 1 | 3 | 42 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Kannauj | 39 | 5 | 0 | 5 | 56 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Kanniyakumari | 242 | 129 | 0 | 129 | 53 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Kannur | 781 | 56 | 16 | 40 | 206 | 10 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Kanpur Dehat | 58 | 14 | 0 | 14 | 69 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Kanpur Nagar | 341 | 174 | 0 | 174 | 74 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Kansiram Nagar | 31 | 0 | 0 | 0 | 30 | 0 | OSM + PMGSY |
| Punjab | Kapurthala | 85 | 14 | 0 | 14 | 78 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Karbi Anglong | 48 | 1 | 0 | 1 | 47 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Ladakh | Kargil | 9 | 0 | 0 | 0 | 32 | 0 | OSM + PMGSY |
| Assam | Karimganj | 40 | 0 | 0 | 0 | 43 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Telangana | Karimnagar | 706 | 88 | 0 | 88 | 203 | 0 | OSM + NHD + PMGSY |
| Haryana | Karnal | 155 | 81 | 14 | 67 | 75 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Karur | 155 | 26 | 0 | 26 | 71 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Kasaragod | 466 | 34 | 5 | 29 | 96 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Kathua | 34 | 3 | 0 | 3 | 34 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Katihar | 250 | 27 | 5 | 22 | 118 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Katni | 25 | 12 | 5 | 7 | 31 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Kaushambi | 73 | 7 | 0 | 7 | 71 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Kendrapara | 67 | 14 | 0 | 14 | 56 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Kendujhar | 91 | 21 | 0 | 21 | 89 | 0 | OSM + NHD + PMGSY |
| Bihar | Khagaria | 131 | 8 | 4 | 4 | 34 | 0 | OSM + NHD + PMGSY |
| Telangana | Khammam | 466 | 61 | 0 | 61 | 80 | 0 | OSM + NHD + PMGSY |
| Gujarat | Kheda | 393 | 105 | 22 | 83 | 200 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Kheri | 86 | 24 | 0 | 24 | 155 | 0 | OSM + NHD + PMGSY |
| Odisha | Khordha | 287 | 76 | 0 | 76 | 48 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Khunti | 17 | 8 | 2 | 6 | 88 | 13 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Himachal Pradesh | Kinnaur | 28 | 14 | 10 | 4 | 15 | 0 | OSM + NHD + PMGSY |
| Nagaland | Kiphire | 15 | 0 | 0 | 0 | 5 | 0 | OSM + PMGSY |
| Bihar | Kishanganj | 122 | 17 | 1 | 16 | 26 | 0 | OSM + NHD + PMGSY |
| Jammu and Kashmir | Kishtwar | 12 | 0 | 0 | 0 | 45 | 0 | OSM + PMGSY |
| West Bengal | Koch Bihar | 175 | 13 | 0 | 13 | 31 | 0 | OSM + NHD + PMGSY |
| Karnataka | Kodagu | 65 | 12 | 4 | 8 | 89 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Kodarma | 48 | 11 | 3 | 8 | 43 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Nagaland | Kohima | 54 | 4 | 0 | 4 | 30 | 0 | OSM + NHD + PMGSY |
| Assam | Kokrajhar | 46 | 3 | 1 | 2 | 36 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Kolar | 125 | 41 | 11 | 30 | 174 | 0 | OSM + NHD + PMGSY |
| Mizoram | Kolasib | 17 | 6 | 0 | 6 | 3 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Kolhapur | 380 | 178 | 54 | 124 | 354 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| West Bengal | Kolkata | 307 | 416 | 0 | 416 | 0 | 0 | OSM + NHD |
| Kerala | Kollam | 827 | 68 | 31 | 37 | 185 | 6 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Koppal | 97 | 3 | 1 | 2 | 83 | 0 | OSM + NHD + PMGSY |
| Odisha | Koraput | 50 | 14 | 0 | 14 | 66 | 0 | OSM + NHD + PMGSY |
| Chhattisgarh | Korba | 75 | 18 | 5 | 13 | 48 | 0 | OSM + NHD + PMGSY |
| Chhattisgarh | Koriya | 31 | 9 | 0 | 9 | 131 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Kota | 275 | 90 | 0 | 90 | 33 | 0 | OSM + NHD + PMGSY |
| Kerala | Kottayam | 844 | 77 | 28 | 49 | 203 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Kozhikode | 913 | 53 | 31 | 22 | 189 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Andhra Pradesh | Krishna | 848 | 193 | 55 | 138 | 196 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Krishnagiri | 153 | 30 | 0 | 30 | 107 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Kulgam | 28 | 0 | 0 | 0 | 39 | 5 | OSM + PMGSY + PMGSY unconfirmed |
| Himachal Pradesh | Kullu | 74 | 35 | 9 | 26 | 43 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Kupwara | 17 | 0 | 0 | 0 | 79 | 6 | OSM + PMGSY + PMGSY unconfirmed |
| Andhra Pradesh | Kurnool | 522 | 62 | 19 | 43 | 160 | 0 | OSM + NHD + PMGSY |
| Haryana | Kurukshetra | 131 | 50 | 13 | 37 | 74 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | Kurung Kumey | 3 | 0 | 0 | 0 | 28 | 0 | OSM + PMGSY |
| Uttar Pradesh | Kushinagar | 84 | 15 | 0 | 15 | 77 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Himachal Pradesh | Lahul & Spiti | 20 | 12 | 8 | 4 | 14 | 0 | OSM + NHD + PMGSY |
| Assam | Lakhimpur | 33 | 8 | 1 | 7 | 58 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Lakhisarai | 85 | 11 | 1 | 10 | 39 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Lalitpur | 47 | 7 | 0 | 7 | 28 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Latehar | 17 | 14 | 8 | 6 | 69 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Latur | 261 | 51 | 20 | 31 | 86 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Mizoram | Lawangtlai | 22 | 5 | 0 | 5 | 7 | 0 | OSM + NHD + PMGSY |
| Ladakh | Leh (ladakh) | 17 | 0 | 0 | 0 | 26 | 0 | OSM + PMGSY |
| Jharkhand | Lohardaga | 24 | 20 | 2 | 18 | 71 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | Lohit | 13 | 0 | 0 | 0 | 16 | 0 | OSM + PMGSY |
| Nagaland | Longleng | 8 | 0 | 0 | 0 | 6 | 0 | OSM + PMGSY |
| Arunachal Pradesh | Lower Dibang Valley | 7 | 0 | 0 | 0 | 8 | 0 | OSM + PMGSY |
| Arunachal Pradesh | Lower Subansiri | 13 | 2 | 0 | 2 | 32 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Lucknow | 467 | 272 | 0 | 272 | 150 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Ludhiana | 1,100 | 211 | 0 | 211 | 241 | 7 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Mizoram | Lunglei | 68 | 10 | 0 | 10 | 5 | 0 | OSM + NHD + PMGSY |
| Bihar | Madhepura | 154 | 10 | 0 | 10 | 71 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Madhubani | 399 | 19 | 8 | 11 | 84 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Madurai | 409 | 167 | 0 | 167 | 79 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Maharajganj | 64 | 8 | 0 | 8 | 147 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Chhattisgarh | Mahasamund | 26 | 7 | 1 | 6 | 34 | 0 | OSM + NHD + PMGSY |
| Telangana | Mahbubnagar | 523 | 19 | 0 | 19 | 137 | 0 | OSM + NHD + PMGSY |
| Puducherry | Mahe | 2 | 0 | 0 | 0 | 0 | 0 | OSM |
| Haryana | Mahendragarh | 99 | 39 | 5 | 34 | 90 | 0 | OSM + NHD + PMGSY |
| Gujarat | Mahesana | 341 | 199 | 23 | 176 | 72 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Mahoba | 35 | 2 | 0 | 2 | 15 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Mainpuri | 59 | 7 | 0 | 7 | 163 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Malappuram | 1,056 | 49 | 19 | 30 | 207 | 8 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| West Bengal | Maldah | 170 | 21 | 0 | 21 | 60 | 0 | OSM + NHD + PMGSY |
| Odisha | Malkangiri | 27 | 5 | 0 | 5 | 36 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Mizoram | Mamit | 42 | 12 | 0 | 12 | 6 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Himachal Pradesh | Mandi | 145 | 58 | 18 | 40 | 204 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Mandla | 133 | 0 | 0 | 0 | 53 | 0 | OSM + PMGSY |
| Madhya Pradesh | Mandsaur | 59 | 10 | 2 | 8 | 93 | 0 | OSM + NHD + PMGSY |
| Karnataka | Mandya | 188 | 42 | 11 | 31 | 176 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Mansa | 227 | 15 | 0 | 15 | 92 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Marigaon | 40 | 3 | 0 | 3 | 42 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Mathura | 122 | 65 | 0 | 65 | 56 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Mau | 62 | 13 | 0 | 13 | 94 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Mayurbhanj | 123 | 40 | 0 | 40 | 100 | 0 | OSM + NHD + PMGSY |
| Telangana | Medak | 427 | 40 | 0 | 40 | 144 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Meerut | 355 | 169 | 0 | 169 | 41 | 0 | OSM + NHD + PMGSY |
| Haryana | Mewat | 28 | 10 | 4 | 6 | 29 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Mirzapur | 94 | 16 | 0 | 16 | 62 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Moga | 122 | 35 | 0 | 35 | 83 | 0 | OSM + NHD + PMGSY |
| Nagaland | Mokokchung | 27 | 2 | 0 | 2 | 26 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Nagaland | Mon | 4 | 0 | 0 | 0 | 14 | 5 | OSM + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Moradabad | 223 | 100 | 0 | 100 | 97 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Morena | 69 | 7 | 2 | 5 | 36 | 0 | OSM + NHD + PMGSY |
| Punjab | Muktsar | 231 | 30 | 0 | 30 | 68 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Mumbai | 379 | 1,307 | 504 | 803 | 0 | 0 | OSM + NHD |
| Maharashtra | Mumbai Suburban | 1,326 | 0 | 0 | 0 | 0 | 0 | OSM |
| Bihar | Munger | 112 | 17 | 3 | 14 | 33 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| West Bengal | Murshidabad | 339 | 24 | 0 | 24 | 76 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Muzaffarnagar | 158 | 70 | 0 | 70 | 238 | 0 | OSM + NHD + PMGSY |
| Bihar | Muzaffarpur | 432 | 42 | 12 | 30 | 111 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Mysore | 401 | 94 | 49 | 45 | 234 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Nabarangapur | 39 | 11 | 0 | 11 | 54 | 0 | OSM + NHD + PMGSY |
| West Bengal | Nadia | 170 | 49 | 0 | 49 | 43 | 0 | OSM + NHD + PMGSY |
| Assam | Nagaon | 121 | 3 | 2 | 1 | 114 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Nagaur | 226 | 15 | 0 | 15 | 140 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Nagpur | 823 | 290 | 122 | 168 | 106 | 0 | OSM + NHD + PMGSY |
| Uttarakhand | Nainital | 260 | 33 | 0 | 33 | 184 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Nalanda | 350 | 50 | 17 | 33 | 359 | 7 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Nalbari | 72 | 2 | 2 | 0 | 45 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Telangana | Nalgonda | 505 | 50 | 0 | 50 | 126 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Namakkal | 214 | 41 | 0 | 41 | 43 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Nanded | 304 | 34 | 12 | 22 | 259 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Nandurbar | 128 | 16 | 4 | 12 | 80 | 0 | OSM + NHD + PMGSY |
| Chhattisgarh | Narayanpur | 8 | 5 | 1 | 4 | 28 | 0 | OSM + NHD + PMGSY |
| Gujarat | Narmada | 59 | 24 | 2 | 22 | 25 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Narsimhapur | 127 | 2 | 0 | 2 | 112 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Nashik | 602 | 176 | 58 | 118 | 226 | 0 | OSM + NHD + PMGSY |
| Gujarat | Navsari | 242 | 59 | 17 | 42 | 122 | 0 | OSM + NHD + PMGSY |
| Bihar | Nawada | 175 | 26 | 7 | 19 | 53 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Nayagarh | 59 | 9 | 0 | 9 | 62 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Neemuch | 95 | 14 | 4 | 10 | 48 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Andhra Pradesh | Sri Potti Sriramulu Nellore | 355 | 58 | 12 | 46 | 192 | 0 | OSM + NHD + PMGSY |
| Delhi | New Delhi | 48 | 0 | 0 | 0 | 0 | 0 | OSM |
| Telangana | Nizamabad | 381 | 38 | 0 | 38 | 104 | 0 | OSM + NHD + PMGSY |
| Delhi | North | 115 | 0 | 0 | 0 | 0 | 0 | OSM |
| Sikkim | North | 19 | 0 | 0 | 0 | 7 | 0 | OSM + PMGSY |
| West Bengal | North 24 Parganas | 299 | 73 | 0 | 73 | 92 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Dima Hasao | 15 | 1 | 0 | 1 | 12 | 0 | OSM + NHD + PMGSY |
| Delhi | North East | 83 | 0 | 0 | 0 | 1 | 0 | OSM + PMGSY |
| Goa | North Goa | 386 | 45 | 7 | 38 | 0 | 0 | OSM + NHD |
| Tripura | North Tripura | 48 | 7 | 0 | 7 | 18 | 0 | OSM + NHD + PMGSY |
| Delhi | North West | 387 | 0 | 0 | 0 | 0 | 0 | OSM |
| Odisha | Nuapada | 32 | 6 | 0 | 6 | 21 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Osmanabad | 146 | 18 | 12 | 6 | 106 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Pakur | 14 | 2 | 1 | 1 | 35 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Palakkad | 828 | 49 | 20 | 29 | 227 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jharkhand | Palamu | 61 | 19 | 3 | 16 | 76 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Pali | 159 | 21 | 0 | 21 | 106 | 0 | OSM + NHD + PMGSY |
| Haryana | Palwal | 92 | 42 | 11 | 31 | 48 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | Panch Mahals | 196 | 97 | 14 | 83 | 104 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Haryana | Panchkula | 132 | 64 | 16 | 48 | 14 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Haryana | Panipat | 157 | 88 | 15 | 73 | 65 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Panna | 58 | 2 | 1 | 1 | 86 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | Papum Pare | 14 | 4 | 0 | 4 | 43 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Parbhani | 148 | 14 | 7 | 7 | 78 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Pashchim Champaran | 98 | 32 | 7 | 25 | 160 | 0 | OSM + NHD + PMGSY |
| West Bengal | Pashchim Medinipur | 157 | 47 | 0 | 47 | 71 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Pashchimi Singhbhum | 29 | 11 | 3 | 8 | 111 | 0 | OSM + NHD + PMGSY |
| Gujarat | Patan | 102 | 74 | 3 | 71 | 86 | 6 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Pathanamthitta | 596 | 40 | 14 | 26 | 260 | 22 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Patiala | 450 | 39 | 0 | 39 | 123 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Patna | 371 | 248 | 79 | 169 | 61 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | Perambalur | 126 | 9 | 0 | 9 | 28 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Nagaland | Peren | 8 | 0 | 0 | 0 | 8 | 0 | OSM + PMGSY |
| Nagaland | Phek | 39 | 0 | 0 | 0 | 34 | 0 | OSM + PMGSY |
| Uttar Pradesh | Pilibhit | 43 | 24 | 0 | 24 | 41 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttarakhand | Pithoragarh | 114 | 7 | 0 | 7 | 107 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | Porbandar | 95 | 20 | 2 | 18 | 27 | 0 | OSM + NHD + PMGSY |
| Andhra Pradesh | Prakasam | 522 | 57 | 17 | 40 | 191 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Pratapgarh | 37 | 0 | 0 | 0 | 30 | 2 | OSM + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Pratapgarh | 238 | 24 | 0 | 24 | 115 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Pudukkottai | 174 | 25 | 0 | 25 | 77 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Pulwama | 38 | 2 | 0 | 2 | 56 | 15 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Punch | 24 | 0 | 0 | 0 | 83 | 0 | OSM + PMGSY |
| Maharashtra | Pune | 2,014 | 660 | 245 | 415 | 495 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Purba Champaran | 105 | 44 | 14 | 30 | 99 | 0 | OSM + NHD + PMGSY |
| West Bengal | Purba Medinipur | 115 | 69 | 0 | 69 | 60 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jharkhand | Purbi Singhbhum | 53 | 33 | 14 | 19 | 74 | 0 | OSM + NHD + PMGSY |
| Odisha | Puri | 98 | 70 | 0 | 70 | 45 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Purnia | 40 | 33 | 4 | 29 | 204 | 0 | OSM + NHD + PMGSY |
| West Bengal | Puruliya | 87 | 10 | 0 | 10 | 65 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Rae Bareli | 148 | 31 | 0 | 31 | 157 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Raichur | 141 | 35 | 7 | 28 | 146 | 0 | OSM + NHD + PMGSY |
| Chhattisgarh | Raigarh | 81 | 22 | 2 | 20 | 79 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Raigarh | 398 | 167 | 48 | 119 | 149 | 0 | OSM + NHD + PMGSY |
| Chhattisgarh | Raipur | 448 | 170 | 36 | 134 | 239 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Raisen | 111 | 1 | 0 | 1 | 190 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Rajouri | 10 | 0 | 0 | 0 | 65 | 10 | OSM + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Rajgarh | 113 | 3 | 1 | 2 | 110 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | Rajkot | 365 | 172 | 57 | 115 | 377 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Chhattisgarh | Rajnandgaon | 43 | 11 | 0 | 11 | 60 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Rajsamand | 93 | 11 | 0 | 11 | 55 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Ramanagara | 51 | 8 | 4 | 4 | 113 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | Ramanathapuram | 251 | 28 | 0 | 28 | 64 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Ramban | 5 | 0 | 0 | 0 | 26 | 7 | OSM + PMGSY + PMGSY unconfirmed |
| Jharkhand | Ramgarh | 41 | 16 | 7 | 9 | 43 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Rampur | 68 | 13 | 0 | 13 | 34 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jharkhand | Ranchi | 328 | 107 | 48 | 59 | 126 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Telangana | Rangareddy | 1,346 | 83 | 0 | 83 | 96 | 17 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Ratlam | 101 | 20 | 9 | 11 | 25 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Ratnagiri | 182 | 39 | 12 | 27 | 72 | 0 | OSM + NHD + PMGSY |
| Odisha | Rayagada | 39 | 16 | 0 | 16 | 58 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Reasi | 13 | 0 | 0 | 0 | 31 | 0 | OSM + PMGSY |
| Madhya Pradesh | Rewa | 152 | 9 | 1 | 8 | 49 | 0 | OSM + NHD + PMGSY |
| Haryana | Rewari | 84 | 70 | 12 | 58 | 62 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Meghalaya | Ri Bhoi | 33 | 5 | 0 | 5 | 16 | 0 | OSM + NHD + PMGSY |
| Haryana | Rohtak | 163 | 75 | 18 | 57 | 40 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Rohtas | 47 | 16 | 8 | 8 | 81 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttarakhand | Rudraprayag | 57 | 1 | 0 | 1 | 55 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Rupnagar | 75 | 60 | 0 | 60 | 65 | 0 | OSM + NHD + PMGSY |
| Gujarat | Sabar Kantha | 235 | 135 | 4 | 131 | 155 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Sagar | 265 | 12 | 4 | 8 | 99 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Saharanpur | 199 | 66 | 0 | 66 | 230 | 0 | OSM + NHD + PMGSY |
| Bihar | Saharsa | 36 | 19 | 5 | 14 | 54 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Sahibganj | 31 | 4 | 3 | 1 | 117 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Punjab | Sahibzada Ajit Singh Nagar | 280 | 26 | 0 | 26 | 31 | 0 | OSM + NHD + PMGSY |
| Mizoram | Saiha | 30 | 8 | 0 | 8 | 7 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | Salem | 600 | 104 | 0 | 104 | 101 | 0 | OSM + NHD + PMGSY |
| Bihar | Samastipur | 122 | 22 | 11 | 11 | 61 | 0 | OSM + NHD + PMGSY |
| Jammu and Kashmir | Samba | 15 | 0 | 0 | 0 | 14 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Odisha | Sambalpur | 129 | 32 | 0 | 32 | 26 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Sangli | 403 | 61 | 19 | 42 | 177 | 0 | OSM + NHD + PMGSY |
| Punjab | Sangrur | 500 | 33 | 0 | 33 | 115 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Sant Kabir Nagar | 37 | 7 | 0 | 7 | 80 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Sant Ravi Das Nagar(bhadohi) | 45 | 25 | 0 | 25 | 29 | 0 | OSM + NHD + PMGSY |
| Jharkhand | Saraikela-kharsawan | 24 | 14 | 1 | 13 | 114 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Saran (chhapra) | 107 | 20 | 5 | 15 | 71 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Satara | 377 | 160 | 51 | 109 | 207 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Satna | 101 | 19 | 9 | 10 | 62 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Sehore | 85 | 3 | 2 | 1 | 20 | 0 | OSM + NHD + PMGSY |
| Manipur | Senapati | 24 | 0 | 0 | 0 | 49 | 4 | OSM + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Seoni | 97 | 2 | 0 | 2 | 37 | 0 | OSM + NHD + PMGSY |
| Mizoram | Serchhip | 28 | 7 | 0 | 7 | 2 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Shahdol | 101 | 5 | 0 | 5 | 52 | 0 | OSM + NHD + PMGSY |
| Punjab | Shahid Bhagat Singh Nagar | 216 | 16 | 0 | 16 | 63 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Shahjahanpur | 99 | 26 | 0 | 26 | 323 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Shajapur | 112 | 5 | 3 | 2 | 31 | 0 | OSM + NHD + PMGSY |
| Bihar | Sheikhpura | 21 | 14 | 1 | 13 | 56 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Sheohar | 3 | 5 | 1 | 4 | 10 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Sheopur | 33 | 0 | 0 | 0 | 12 | 0 | OSM + PMGSY |
| Himachal Pradesh | Shimla | 107 | 82 | 28 | 54 | 186 | 8 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Shimoga | 181 | 61 | 22 | 39 | 164 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Shivpuri | 63 | 4 | 2 | 2 | 77 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Shrawasti | 30 | 4 | 0 | 4 | 18 | 0 | OSM + NHD + PMGSY |
| Jammu and Kashmir | Shupiyan | 21 | 0 | 0 | 0 | 19 | 0 | OSM + PMGSY |
| Assam | Sivasagar | 65 | 8 | 0 | 8 | 101 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Siddharth Nagar | 67 | 9 | 0 | 9 | 129 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | Sidhi | 64 | 1 | 0 | 1 | 30 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Sikar | 470 | 29 | 0 | 29 | 161 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jharkhand | Simdega | 16 | 7 | 5 | 2 | 60 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Sindhudurg | 135 | 33 | 10 | 23 | 42 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Singrauli | 68 | 2 | 0 | 2 | 28 | 0 | OSM + NHD + PMGSY |
| Himachal Pradesh | Sirmaur | 45 | 25 | 18 | 7 | 68 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Sirohi | 270 | 13 | 0 | 13 | 230 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Haryana | Sirsa | 86 | 68 | 6 | 62 | 153 | 0 | OSM + NHD + PMGSY |
| Bihar | Sitamarhi | 53 | 18 | 11 | 7 | 53 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Sitapur | 95 | 16 | 0 | 16 | 127 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Sivaganga | 315 | 23 | 0 | 23 | 184 | 0 | OSM + NHD + PMGSY |
| Bihar | Siwan | 46 | 20 | 3 | 17 | 97 | 0 | OSM + NHD + PMGSY |
| Himachal Pradesh | Solan | 72 | 60 | 20 | 40 | 132 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Maharashtra | Solapur | 391 | 167 | 34 | 133 | 276 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Subarnapur | 28 | 5 | 0 | 5 | 26 | 0 | OSM + NHD + PMGSY |
| Uttar Pradesh | Sonbhadra | 50 | 14 | 0 | 14 | 124 | 0 | OSM + NHD + PMGSY |
| Haryana | Sonipat | 152 | 78 | 18 | 60 | 128 | 0 | OSM + NHD + PMGSY |
| Assam | Sonitpur | 94 | 7 | 2 | 5 | 72 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Delhi | South | 433 | 0 | 0 | 0 | 0 | 0 | OSM |
| Sikkim | South | 38 | 0 | 0 | 0 | 21 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| West Bengal | South 24 Parganas | 240 | 53 | 0 | 53 | 118 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Meghalaya | South Garo Hills | 16 | 0 | 0 | 0 | 12 | 0 | OSM + PMGSY |
| Goa | South Goa | 215 | 39 | 7 | 32 | 0 | 0 | OSM + NHD |
| Tripura | South Tripura | 65 | 9 | 0 | 9 | 25 | 0 | OSM + NHD + PMGSY |
| Delhi | South West | 306 | 0 | 0 | 0 | 0 | 0 | OSM |
| Andhra Pradesh | Srikakulam | 202 | 37 | 13 | 24 | 145 | 7 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Srinagar | 216 | 23 | 3 | 20 | 16 | 6 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Sultanpur | 219 | 34 | 0 | 34 | 366 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Odisha | Sundargarh | 167 | 21 | 0 | 21 | 70 | 0 | OSM + NHD + PMGSY |
| Bihar | Supaul | 28 | 9 | 4 | 5 | 31 | 0 | OSM + NHD + PMGSY |
| Gujarat | Surat | 1,291 | 341 | 72 | 269 | 52 | 0 | OSM + NHD + PMGSY |
| Gujarat | Surendranagar | 320 | 34 | 7 | 27 | 96 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Chhattisgarh | Surguja | 248 | 12 | 2 | 10 | 115 | 0 | OSM + NHD + PMGSY |
| Manipur | Tamenglong | 10 | 0 | 0 | 0 | 22 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Punjab | Tarn Taran | 189 | 2 | 0 | 2 | 78 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | Tawang | 9 | 1 | 0 | 1 | 13 | 0 | OSM + NHD + PMGSY |
| Uttarakhand | Tehri Garhwal | 155 | 5 | 0 | 5 | 125 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Thane | 1,186 | 726 | 111 | 615 | 185 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Thanjavur | 569 | 51 | 0 | 51 | 89 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | The Dangs | 17 | 5 | 1 | 4 | 12 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | The Nilgiris | 128 | 14 | 0 | 14 | 41 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Theni | 298 | 26 | 0 | 26 | 42 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | Thiruvallur | 549 | 87 | 0 | 87 | 59 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Thiruvananthapuram | 1,088 | 111 | 43 | 68 | 267 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Thiruvarur | 248 | 13 | 0 | 13 | 44 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | Thoothukkudi | 423 | 47 | 0 | 47 | 35 | 0 | OSM + NHD + PMGSY |
| Manipur | Thoubal | 43 | 1 | 0 | 1 | 54 | 7 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Thrissur | 1,248 | 74 | 37 | 37 | 147 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Tikamgarh | 68 | 4 | 1 | 3 | 122 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Tinsukia | 71 | 14 | 5 | 9 | 100 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | Tirap | 20 | 0 | 0 | 0 | 39 | 0 | OSM + PMGSY |
| Tamil Nadu | Tiruchirappalli | 346 | 126 | 0 | 126 | 56 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | Tirunelveli | 672 | 77 | 0 | 77 | 93 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Tiruppur | 243 | 0 | 0 | 0 | 48 | 0 | OSM + PMGSY |
| Tamil Nadu | Tiruvannamalai | 185 | 17 | 0 | 17 | 121 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Tonk | 353 | 16 | 0 | 16 | 72 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Nagaland | Tuensang | 15 | 1 | 0 | 1 | 18 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Tumkur | 233 | 51 | 17 | 34 | 133 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Udaipur | 746 | 77 | 0 | 77 | 179 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Assam | Udalguri | 46 | 0 | 0 | 0 | 26 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Jammu and Kashmir | Udhampur | 24 | 3 | 1 | 2 | 40 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttarakhand | Udham Singh Nagar | 205 | 89 | 0 | 89 | 223 | 16 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Udupi | 160 | 46 | 13 | 33 | 140 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Ujjain | 140 | 33 | 10 | 23 | 72 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Manipur | Ukhrul | 11 | 0 | 0 | 0 | 39 | 4 | OSM + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Umaria | 59 | 1 | 1 | 0 | 17 | 0 | OSM + NHD + PMGSY |
| Himachal Pradesh | Una | 43 | 32 | 11 | 21 | 97 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Unnao | 57 | 12 | 0 | 12 | 122 | 0 | OSM + NHD + PMGSY |
| Arunachal Pradesh | Upper Siang | 9 | 0 | 0 | 0 | 6 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | Upper Subansiri | 3 | 1 | 1 | 0 | 26 | 0 | OSM + NHD + PMGSY |
| West Bengal | Uttar Dinajpur | 132 | 6 | 0 | 6 | 20 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Uttara Kannada | 147 | 41 | 11 | 30 | 175 | 11 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttarakhand | Uttarkashi | 67 | 2 | 0 | 2 | 86 | 0 | OSM + NHD + PMGSY |
| Gujarat | Vadodara | 653 | 482 | 85 | 397 | 156 | 0 | OSM + NHD + PMGSY |
| Bihar | Vaishali | 121 | 43 | 4 | 39 | 164 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Gujarat | Valsad | 254 | 93 | 17 | 76 | 90 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Uttar Pradesh | Varanasi | 408 | 169 | 0 | 169 | 136 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Vellore | 469 | 37 | 0 | 37 | 100 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Madhya Pradesh | Vidisha | 95 | 8 | 2 | 6 | 72 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | Viluppuram | 327 | 24 | 0 | 24 | 131 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Tamil Nadu | Virudunagar | 267 | 76 | 0 | 76 | 59 | 0 | OSM + NHD + PMGSY |
| Andhra Pradesh | Visakhapatnam | 778 | 130 | 55 | 75 | 197 | 9 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Andhra Pradesh | Vizianagaram | 230 | 32 | 8 | 24 | 98 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Telangana | Warangal | 661 | 80 | 0 | 80 | 221 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Wardha | 132 | 10 | 0 | 10 | 70 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Washim | 105 | 7 | 0 | 7 | 55 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Kerala | Wayanad | 325 | 16 | 5 | 11 | 143 | 0 | OSM + NHD + PMGSY |
| Delhi | West | 214 | 0 | 0 | 0 | 0 | 0 | OSM |
| Sikkim | West | 25 | 0 | 0 | 0 | 8 | 0 | OSM + PMGSY |
| Meghalaya | West Garo Hills | 85 | 28 | 0 | 28 | 25 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Andhra Pradesh | West Godavari | 564 | 89 | 27 | 62 | 171 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Arunachal Pradesh | West Kameng | 14 | 0 | 0 | 0 | 12 | 1 | OSM + PMGSY + PMGSY unconfirmed |
| Meghalaya | West Khasi Hills | 73 | 5 | 0 | 5 | 20 | 0 | OSM + NHD + PMGSY |
| Madhya Pradesh | West Nimar | 166 | 18 | 13 | 5 | 85 | 0 | OSM + NHD + PMGSY |
| Arunachal Pradesh | West Siang | 9 | 0 | 0 | 0 | 30 | 0 | OSM + PMGSY |
| Tripura | West Tripura | 88 | 20 | 0 | 20 | 34 | 0 | OSM + NHD + PMGSY |
| Nagaland | Wokha | 14 | 1 | 0 | 1 | 15 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Karnataka | Yadgir | 264 | 2 | 1 | 1 | 115 | 0 | OSM + NHD + PMGSY |
| Maharashtra | Yavatmal | 178 | 18 | 0 | 18 | 85 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Nagaland | Zunheboto | 7 | 1 | 0 | 1 | 31 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Chhattisgarh | Kabeerdham | 26 | 14 | 2 | 12 | 24 | 0 | OSM + NHD + PMGSY |
| Haryana | Yamunanagar | 79 | 80 | 15 | 65 | 53 | 0 | OSM + NHD + PMGSY |
| Haryana | Jind | 80 | 36 | 11 | 25 | 130 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Dausa | 111 | 34 | 0 | 34 | 65 | 0 | OSM + NHD + PMGSY |
| Rajasthan | Karauli | 64 | 5 | 0 | 5 | 48 | 2 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Rajasthan | Sawai Madhopur | 122 | 17 | 0 | 17 | 47 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Bihar | Arwal | 92 | 4 | 1 | 3 | 16 | 0 | OSM + NHD + PMGSY |
| Bihar | Jehanabad | 113 | 8 | 1 | 7 | 40 | 0 | OSM + NHD + PMGSY |
| Tamil Nadu | Nagappattinam | 168 | 26 | 0 | 26 | 40 | 3 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Puducherry | Karaikal | 34 | 4 | 0 | 4 | 21 | 5 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Puducherry | Puducherry | 247 | 43 | 0 | 43 | 31 | 4 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Puducherry | Yanam | 8 | 0 | 0 | 0 | 0 | 0 | OSM |
| Gujarat | Tapi | 88 | 13 | 4 | 9 | 53 | 1 | OSM + NHD + PMGSY + PMGSY unconfirmed |
| Andaman and Nicobar Islands | Nicobar | 0 | 0 | 0 | 0 | 0 | 0 | No local record — gap |
| Andaman and Nicobar Islands | South Andaman | 29 | 5 | 0 | 5 | 0 | 0 | OSM + NHD |
| Andaman and Nicobar Islands | North & Middle Andaman | 9 | 0 | 0 | 0 | 0 | 0 | OSM |
| Lakshadweep | Lakshadweep | 6 | 1 | 0 | 1 | 0 | 0 | OSM + NHD |

## Unmatched National Hospital Directory rows

| State / UT | NHD district label | Rows |
|---|---|---:|
| Madhya Pradesh | (blank) | 1 |

## Unmatched PMGSY location-unconfirmed rows

These records have no confirmed point and their reported district label could not be matched to a Census 2011 district. They are still in `unconfirmed.json` under the reported label.

| State / UT | PMGSY reported district label | Rows |
|---|---|---:|
| Andhra Pradesh | Nellore | 3 |
| Andhra Pradesh | Y S R Kadapa | 2 |
| Arunachal Pradesh | Longding | 3 |
| Arunachal Pradesh | Lower Siang | 1 |
| Assam | Kamrup Rural | 30 |
| Bihar | Chapra(Saran) | 1 |
| Chhattisgarh | Sukma | 2 |
| Gujarat | Dangs | 3 |
| Haryana | Sonepat | 4 |
| Haryana | Mohindergarh | 3 |
| Karnataka | Bangalore U | 1 |
| Madhya Pradesh | Mandsour | 2 |
| Maharashtra | Amrawati | 1 |
| Meghalaya | Jaintia | 1 |
| Odisha | Balasore | 1 |
| Punjab | Fazilka | 2 |
| Punjab | Mohali | 2 |
| Punjab | Ropar | 2 |
| Punjab | Mukatsar | 1 |
| Punjab | Nawashahar | 1 |
| Rajasthan | Sri Ganganagar | 1 |
| Tamil Nadu | Sivagangai | 2 |
| Tamil Nadu | Chengalpattu | 1 |
| Telangana | Nagarkurnool | 64 |
| Telangana | Warangal Urban | 8 |
| Telangana | Nirmal | 1 |
| Uttar Pradesh | Siddharathnagar | 4 |
| Uttar Pradesh | Sambhal | 2 |
| Uttar Pradesh | Sonebhadra | 2 |
| Uttar Pradesh | Amethi | 1 |
| Uttarakhand | Pauri | 1 |
| Uttarakhand | Tehri | 1 |
| West Bengal | Alipurduar | 1 |

## Remaining gaps

- **Post-2011 districts**: not separately delineated with the CC BY 4.0 2011 reference; the current-district GeoJSON repository examined (`udit-001/india-maps-data`, 760 features) has no licence, so it was not imported. Facilities in newer districts are still searchable under the 2011 parent district file.
- **OSM completeness**: mapped facilities depend on volunteer coverage and are not a verified register of open facilities; the Nicobar district has no mapped OSM record.
- **NHD completeness**: the official National Hospital Directory has no rows for Delhi or Ladakh, and 24,784 of its rows are location unconfirmed; those rows cannot be shown as nearby results without inventing coordinates.
- **Unmatched NHD labels**: listed above; they remain in the sanitized NHD layers for location-unconfirmed records but are not counted in a specific district comparison.
- **PMGSY completeness and age**: the 2020 PMGSY survey has no CSV for Goa, Delhi, Chandigarh, Dadra and Nagar Haveli and Daman and Diu, Lakshadweep or Andaman and Nicobar Islands. 1,147 records have an unconfirmed location and are listed separately with no distance or map pin. It is a facility survey, not a live register of functioning facilities, and its categories are not RHS definitions.
- **Rural Health Statistics**: no public district-level RHS table could be retrieved on 2026-12-23 (see the access attempts above), so official RHS counts are not compared numerically.
