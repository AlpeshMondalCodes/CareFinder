# CareFinder

CareFinder is an experimental healthcare-place discovery website for India. It helps people find nearby facilities from community and public datasets; it is not medical advice, a verified provider directory, or confirmation that a facility is open or accepting patients.

## Purpose and current features

CareFinder addresses the difficulty of locating nearby healthcare facilities in one place. The current website supports:

- Search from browser location, a submitted place name, a chosen map point, or the built-in Delhi exploration location.
- Nearby OpenStreetMap results, supplementary Wikidata hospital results, and self-hosted OpenCity, PMGSY rural-facility and sanitized National Hospital Directory data.
- A self-hosted, district-sharded OpenStreetMap India directory (`public/data/osm/india-directory/`) built from Geofabrik bulk extracts processed locally, with one file for every Census 2011 district across all 36 states/UTs, so mapped facilities — including in rural areas and in states whose National Hospital Directory rows carry no coordinates — are available offline without querying a server. A per-district coverage report records OSM and official-directory counts, coordinate status, and remaining gaps. The manifest records each file's coverage, count, and retrieval date.
- Distance, facility-category, mapped-specialty, and Government-listed filters.
- A Leaflet map, source links, per-source status and retry, and progressive results while independent sources load.
- Record merging that retains provenance; OpenCity layers remain distinct within themselves and may merge across layers or with other sources only under the existing identity/proximity, category, name, and identifier checks.
- Light and dark themes.

Data coverage is uneven and listings may be incomplete, inaccurate, or out of date. OpenCity records are labelled with their layer and retrieval date. No reviews or ratings are provided.

## Technology

- React 19, TypeScript, Vite 6, and Tailwind CSS 4
- TanStack Query
- Leaflet and React Leaflet
- Lucide React
- Node.js built-in modules for the OpenCity refresh/sanitization script

## Project structure

```text
public/
  data/opencity/        Sanitized static layers, generated manifest, and NOTICE
  data/hospital-directory/ Sanitized state layers, generated manifest, and NOTICE
  llms.txt              Product and data-source notes
src/
  components/           Map UI
  lib/                  Source registry, place merging, and adapters
  App.tsx               Search, filters, results, and attribution
  styles.css            Application styles
scripts/
  opencity-layers.config.mjs
  build-opencity-data.mjs
  build-hospital-directory.mjs
tests/
  core.test.ts
.github/workflows/pages.yml
index.html
package.json
package-lock.json
vite.config.ts
tsconfig*.json
```

## Prerequisites

- Node.js 20 LTS or newer
- npm

## Install, configure, and run

```sh
npm ci
npm run dev
```

No credentials are required. The optional `VITE_OVERPASS_URL` in `.env.example` changes the public Overpass endpoint; Vite variables are delivered to the browser and must never contain secrets. Healthsites and other unresolved sources remain disabled, and no API key is needed for the website.

Run the core tests and production build with:

```sh
npm test
npm run build
```

The production files are written to `dist/`.

## OpenCity data and refresh

The static site bundles 23 sanitized point layers covering Chennai, Hyderabad, Bengaluru, Mumbai, Pune, and Karnataka. The generated index is `public/data/opencity/index.json`; only layers whose bounding boxes contain the searched point are fetched. Raw downloads are not stored in the repository. The refresh configuration is the single source of layer definitions.

To refresh:

1. Review the source resource pages and the layer definitions in `scripts/opencity-layers.config.mjs`. Add or update one entry per layer; do not infer missing source or credit fields.
2. Run `npm run opencity:refresh`. It downloads layers sequentially with an identifying User-Agent and a delay between requests, validates India coordinates, trims names, removes duplicate source IDs without collapsing distinct nearby facilities, applies the field allowlist, reports row-rejection counts, and enforces per-layer and total size limits.
3. Build and serve the preview (`npm run build`, then `npm run preview`) and verify that the manifest and layer files load from the same origin. Only after that verification, record the date and regenerate the manifest:

   PowerShell:

   ```powershell
   $env:OPENCITY_CORS_VERIFIED_AT = Get-Date -Format yyyy-MM-dd
   npm run opencity:refresh
   Remove-Item Env:OPENCITY_CORS_VERIFIED_AT
   ```

4. Rebuild, test, inspect `public/data/opencity/NOTICE.md`, and review the generated files before publishing.

OpenCity can apply anti-bot controls to automated downloads. The script reports request failures rather than silently accepting missing data. If a resource cannot be fetched, resolve access with OpenCity and provide a local input directory with one source file per configured layer, named `<layer-id>.<format>`, then run `npm run opencity:refresh -- --input-dir=<directory>`.

Each layer records its resource page, resource-level licence label, source/credit as shown, permission reference date, same-origin verification date, policy, retrieval date, count, and bounding box. Resource-level licence metadata is used instead of the parent dataset label; when the resource field is blank, the FAQ default is recorded as ODbL with share-alike obligations. The permission email dated 2026-11-16 is not included in this repository. OpenCity use is non-commercial; contact OpenCity again before any commercial use. Specialty values are not inferred from layer names; they are included only when present in an explicitly mapped source field. Preserve the required credit: “sourced from OpenCity.in where relevant”. See the generated [OpenCity NOTICE](./public/data/opencity/NOTICE.md) and [OpenCity FAQ](https://opencity.in/faqs/).

The refresh guardrails are 512 KiB raw per layer / 5 MiB raw total and 256 KiB sanitized per layer / 2 MiB sanitized total. The source refresh used 1,476,799 raw bytes and currently contains 368,869 sanitized layer bytes across 23 layers (2,301 records).

## Local OpenStreetMap India directory

`public/data/osm/india-directory/` is a sanitized, same-origin directory of OpenStreetMap healthcare facilities across India, sharded into 640 Census 2011 district files across all 36 states/UTs (generated `index.json` manifest plus `districts/<state>/<district>.json` files, `NOTICE.md`, `COVERAGE.md`, and `VERIFICATION.md`). Districts come from the CC BY 4.0 DataMeet Census 2011 reference in `scripts/data/india-districts-2011.json` (one unnamed placeholder excluded); Telangana and Ladakh are split from their 2011 parent states, and Dadra and Nagar Haveli and Daman and Diu are combined. Districts created after 2011 are not separately delineated and fall under their 2011 parent district, which is recorded as a gap in the coverage report. Every district has a file, including zero-record districts, so gaps are explicit. Only names present in OpenStreetMap, categories derived by the same rules as the live Overpass adapter, coordinates (object centres for ways/relations, shown as approximate), addresses built from `addr:*` tags, and phone/website/specialties when mapped in OpenStreetMap are included; nothing is inferred. The adapter loads every non-empty district file whose bounding box intersects the search radius (not only a single containing district, so border facilities are found), de-duplicates by OpenStreetMap object ID, filters to the exact radius, and links every record to its original OpenStreetMap object. Preserve the OpenStreetMap attribution and ODbL share-alike terms.

Why this exists: the National Hospital Directory CSV contains no coordinates at all for West Bengal, Uttar Pradesh, Rajasthan, Tamil Nadu, Telangana, Punjab, Odisha, Uttarakhand, Manipur, Meghalaya, Mizoram, Nagaland, Tripura, Sikkim, and Puducherry, so its sanitized layers can never cover those states (see the diagnostics in the refresh output). Those states' rural facilities are instead served locally from OpenStreetMap. Coverage still follows OpenStreetMap completeness: a mapped place is not evidence a specific clinician is registered, and unmapped rural practices will not appear.

Bulk data is never harvested from the public Overpass instance, which asks automated/heavy users to run their own instance; the directory is built from Geofabrik zonal extracts (each file is tens to hundreds of MB, so download them manually): [Eastern Zone](https://download.geofabrik.de/asia/india/eastern-zone-latest.osm.pbf), [North-Eastern Zone](https://download.geofabrik.de/asia/india/north-eastern-zone-latest.osm.pbf), [Northern Zone](https://download.geofabrik.de/asia/india/northern-zone-latest.osm.pbf), [Central Zone](https://download.geofabrik.de/asia/india/central-zone-latest.osm.pbf), [Southern Zone](https://download.geofabrik.de/asia/india/southern-zone-latest.osm.pbf), [Western Zone](https://download.geofabrik.de/asia/india/western-zone-latest.osm.pbf). Extract healthcare elements locally, then rebuild:

```powershell
py -3.12 -m pip install osmium
py -3.12 scripts/extract-osm-healthcare.py <zone>.osm.pbf <zone>.json   # repeat per zone into one input directory
npm run osm-india:build -- --input-dir=<directory-with-zone-json-files>
npm run district-report:build
npm test
npm run build
```

For the one-off verification evidence, pass the raw extract directory and the previous state-sharded directory as a baseline: `node scripts/verify-district-directory.mjs --input-dir=<raw-dir> --baseline-dir=<old-state-dir>`. It writes `VERIFICATION.md` and `verification.json`.

The builder sanitizes to an explicit field allowlist, validates India coordinates, de-duplicates by OpenStreetMap object ID, assigns each record to exactly one Census 2011 district file using point-in-polygon with nearest-boundary fallback for simplified-border gaps (673 of 131,023 records), and regenerates the manifest, notice, and drop diagnostics. The Paschim Bardhaman district website's hospital contact details are not copied into CareFinder: its copyright policy requires permission before reproducing site material (see the [district hospital listing](https://paschimbardhaman.gov.in/public-utility-category/hospitals/) and [website policies](https://paschimbardhaman.gov.in/website-policies/)). Initial build: all six Geofabrik zonal extracts were retrieved 2026-12-21 and processed locally on 2026-12-22, yielding 131,023 records across 640 district files in 36 states/UTs (639 districts have mapped records; Nicobar has none). `public/data/osm/india-directory/COVERAGE.md` compares each district with National Hospital Directory rows and PMGSY facility counts and lists gaps; `VERIFICATION.md` records 356/356 sample checks (up to 10 per state/UT; all 6 records in Lakshadweep) against the raw extract and 20 sparse rural before/after checks with no regression versus state shards. Licensed source details and unreachable/uncertain candidates that were listed only are recorded in `scripts/data/README.md`. Output is about 20.0 MiB in 640 files (largest 517 KiB), within GitHub Pages limits. Refresh by re-running the commands above with fresh extracts in the same input directory.

## National Hospital Directory data and refresh

The app uses the National Hospital Directory as a same-origin static source. The raw CSV is git-ignored and is not included in the website. The refresh script checks the CSV against 2011 Census district boundaries (bundled in `scripts/data/india-districts-2011.json`), rejects shared/placeholder coordinates, marks every remaining point as `locationConfirmed: false` with its district/village when no point can be confirmed, removes exact duplicate facility rows, creates padded state bounding boxes for confirmed points only, and enforces a 25 MiB raw, 2 MiB per-state, and 8 MiB total sanitized size limit.

 To refresh the sanitized files, place the source CSV at the repository root and run `npm run hospital-directory:build`. For a new source copy, first verify its generated manifest and state files load from the same origin in a production preview; the adapter intentionally ignores layers without a recorded preview-verification date:

```powershell
 npm run hospital-directory:build
 npm run build
 npm run preview
 ```

 Open the preview's `/data/hospital-directory/index.json` and one listed state file; confirm both load. Stop the preview before rebuilding with the verification date:

 ```powershell
$env:HOSPITAL_DIRECTORY_CORS_VERIFIED_AT = Get-Date -Format yyyy-MM-dd
npm run hospital-directory:build
Remove-Item Env:HOSPITAL_DIRECTORY_CORS_VERIFIED_AT
npm run build
```

Published fields are facility name, broad facility category, sanitized address, district (and village where present), public facility phone number where the source lists one, and coordinates only when the point is confirmed against the reported state/district and is not a shared placeholder. Emails, websites, named contacts, nodal-person numbers, staffing, bed counts, registration identifiers, and other source fields are excluded. Records without a confirmed point omit coordinates, carry `locationConfirmed: false`, and are never returned in radius results or shown with a distance. Results are not classified as government-listed because the directory contains mixed ownership and does not provide a verified ownership flag. The local adapter loads only state layers with a non-null confirmed-point bounding box that contains the search point and filters results to the search radius.

Nearby searches request one additional kilometre as a data buffer; for example, selecting 5 km queries sources to 6 km and displays results within 5 km. The application does not search beyond that buffer or suggest wider radii.

Licence note: data.gov.in Terms of Use license published datasets/resources and metadata under GODL-India; the resource's own license metadata field is blank. The generated manifest records GODL-India, the terms URL as rights evidence, and the verification date. Licence and attribution are retained in `public/data/hospital-directory/NOTICE.md` and the UI source cards.

Coverage note (2026-12-23 build): the source has 30,273 data rows covering 35 state/UT labels (no rows for Delhi or Ladakh) plus one district-name row mislabelled in the State column, which is corrected to West Bengal. After validation, 5,477 records have confirmed locations and 24,784 are retained as location unconfirmed: 19,601 rows had no coordinates, 4,333 had shared/placeholder coordinates, and 857 failed boundary validation. Only 19 states had any coordinate rows; areas without confirmed points are covered locally by the OpenStreetMap India directory instead; see above. Literal `\n` sequences were cleaned from text fields, and public facility phone numbers are retained only from facility-level columns.

## Data sources and attribution

- **OpenStreetMap:** nearby facilities are queried through Overpass; the local district directory above is built from Geofabrik zonal extracts under ODbL 1.0. Responses with more than 10 elements and smaller than 50 MB are cached in this browser's IndexedDB for 30 days; the total local cache is capped at 50 MB and is not uploaded. The Explore Delhi button uses a bundled, sanitized 6 km OSM snapshot at `public/data/osm/delhi.json` when the selected query is within that coverage and the snapshot is less than 30 days old; larger radii, other locations, or an expired snapshot use live Overpass data. Refresh the tracked snapshot with `npm run osm-delhi:refresh`; the monthly workflow refreshes it and a weekly check refreshes it early if it expires. Both workflows upload a reviewable artifact only and do not update the repository copy. Preserve “© OpenStreetMap contributors” and the ODbL share-alike terms; see `public/data/osm/NOTICE.md` and the [OSM copyright page](https://www.openstreetmap.org/copyright). Overpass is a shared service; follow its [public-instance guidance](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html).
- **OpenCity:** sanitized, self-hosted facility layers, with layer-specific metadata and notices under `public/data/opencity/`. The general credit is “sourced from OpenCity.in where relevant”; each resource page's listed source and credit are shown in the generated notice.
- **National Hospital Directory:** sanitized static records from the [data.gov.in directory resource](https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month), used under the [data.gov.in Terms of Use](https://www.data.gov.in/terms-of-use) which state published datasets and metadata are licensed under GODL-India (the resource's own license metadata field is blank). Credit: “Source: data.gov.in National Hospital Directory.”
- **PMGSY Rural Facilities:** the 2020 PMGSY facility survey, imported from the [rural-facilities-pmgsy](https://github.com/pratapvardhan/rural-facilities-pmgsy) CSV mirror under GODL-India ([data.gov.in Terms of Use](https://www.data.gov.in/terms-of-use)), attributed to “PMGSY Rural Facilities Dataset, Ministry of Rural Development 2020”. Only Medical PHC, CHC and Bedded Hospital rows are used; Veterinary Hospital rows are excluded. See `public/data/pmgsy/NOTICE.md`.
- **Approximate pincode zones:** simplified India Post pincode boundaries published on [data.gov.in](https://www.data.gov.in/catalog/all-india-pincode-boundary-geo-json), downloaded through the [indiapost-gis](https://github.com/purushottammohanty/indiapost-gis) mirror under GODL-India. Zones are shown only for “Include approximate”, are split by district for lazy loading, and never create a facility pin, distance or directions. See `public/data/pincode/NOTICE.md`.
- **Wikidata:** supplementary hospital records; structured data is dedicated to the public domain under [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing).
- **Nominatim:** one-shot submitted place-name search; comply with its [usage policy](https://operations.osmfoundation.org/policies/nominatim/). It is not used for autocomplete or bulk geocoding.
- **OpenStreetMap tiles:** standard tiles include visible attribution; tile-service terms are separate from data licensing. Follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

Healthsites, ABDM, and HOT/HDX remain disabled. The National Hospital Directory is enabled as the sanitized static dataset described above.

## Deployment

The repository includes a manually triggered GitHub Pages workflow at `.github/workflows/pages.yml`. It builds the static site and deploys `dist/` when explicitly started from GitHub Actions. This does not deploy automatically. The Delhi OSM snapshot refreshes monthly, with a weekly expiry check that refreshes it as soon as its 30-day validity expires. Both upload artifacts only and do not change the tracked cache. To update the version served by the site, replace `public/data/osm/delhi.json` with the reviewed artifact and publish a new site build. A public deployment still depends on third-party services (Overpass, Nominatim, Wikidata Query Service, and OpenStreetMap tiles), whose availability and policies must be respected.

## Project status

CareFinder is a working prototype, not a medical service or comprehensive directory. Confirm facility details directly with the provider. A mapped practice is not evidence that a specific clinician is registered or qualified.

## Contributions

Bug reports and focused pull requests are welcome. Include relevant tests, preserve source attribution and licensing, keep secrets and raw contact/personal data out of commits, and document the evidence before enabling a data source.

## Licence

All Rights Reserved. No licence to reuse or redistribute this project is granted.
