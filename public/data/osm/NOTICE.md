# OpenStreetMap cache

`delhi.json` is a sanitized OpenStreetMap data extract centered at 28.6139, 77.209, with a 6 km radius. Its retrieval timestamp is recorded in the file.

Data is © OpenStreetMap contributors and available under the Open Database License (ODbL) 1.0. Attribution must be retained, and this derived database is shared under the same licence. See https://www.openstreetmap.org/copyright and https://opendatacommons.org/licenses/odbl/1-0/.

Refresh the Delhi snapshot locally with `npm run osm-delhi:refresh`. The monthly GitHub Actions workflow and weekly expiry check upload refreshed files as artifacts for review; they do not modify the repository copy.

