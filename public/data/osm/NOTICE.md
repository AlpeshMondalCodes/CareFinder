# OpenStreetMap cache

`delhi.json` is a sanitized OpenStreetMap data extract centered at 28.6139, 77.209, with a 6 km radius. Its retrieval timestamp is recorded in the file.

`india-directory/` is a self-hosted, district-sharded OpenStreetMap India directory built from Geofabrik bulk extracts processed locally (never bulk-harvested from the public Overpass instance). It contains one file per Census 2011 district (640 files across all 36 states/UTs); the generated `index.json` manifest lists each district file's bounding box, record count, state, district, and retrieval date. The adapter loads every non-empty district file whose bounding box intersects the search radius (so neighbouring districts across state borders are included), de-duplicates by OpenStreetMap object ID, and keeps per-record links to original OpenStreetMap objects. The per-district coverage report, source register, and verification evidence are in `india-directory/COVERAGE.md`, `india-directory/VERIFICATION.md`, and `scripts/data/README.md`.

Data in both is © OpenStreetMap contributors and available under the Open Database License (ODbL) 1.0. Attribution must be retained, and this derived database is shared under the same licence. See https://www.openstreetmap.org/copyright and https://opendatacommons.org/licenses/odbl/1-0/.

Refresh the Delhi snapshot locally with `npm run osm-delhi:refresh`. The monthly GitHub Actions workflow and weekly expiry check upload refreshed files as artifacts for review; they do not modify the repository copy. Rebuild the India directory with `npm run osm-india:build -- --input-dir=<directory>` after extracting Geofabrik zonal files locally (see the header of `scripts/build-osm-india-directory.mjs` and `scripts/extract-osm-healthcare.py`).
