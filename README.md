# CareFinder



CareFinder is an prototype for finding nearby, community-mapped healthcare places(only in india). It is a place-discovery tool, not a verified doctor directory, medical advice service, or confirmation that a provider is open or accepting patients.
This is made using AI - an AI Assistive Project
 


## What it does

- Search by browser location, a submitted place name, a selected point on the map, or the built-in Delhi demo location.
- Search nearby healthcare places from OpenStreetMap (OSM) and supplement hospital results with Wikidata records.
- Filter results by distance and place category; show specialties only when supplied by the source.
- View results on a Leaflet map, with source links and OSM attribution.
- Show per-source progress and errors while independent searches run; merge results in memory while retaining source links and field provenance.
- Switch between light and dark themes.

Results depend on public community data and may be incomplete, outdated, or incorrectly categorized. A mapped doctor practice is not evidence that a specific physician is registered or medically qualified. Confirm details directly with the provider.

## Technology

- React 19, TypeScript, and Vite
- Tailwind CSS 4
- TanStack Query
- Leaflet and React Leaflet
- Lucide React icons

## Project structure

```text
public/                  Static assets, favicon, robots.txt, and llms.txt
src/
  components/            Map UI
  lib/                   Place handling, source registry, and data adapters
  App.tsx                Main application
  main.tsx               React entry point
  styles.css             Application styles
tests/                   Core behavior tests
index.html               Vite HTML entry point
package.json             Scripts and dependency manifest
package-lock.json        Locked npm dependency graph
vite.config.ts           Vite configuration
tsconfig*.json           TypeScript configuration
```

## Prerequisites

- Node.js compatible with the installed Vite 6 toolchain (Node.js 18 or newer recommended)
- npm

## Install and run

```sh
npm install
npm run dev
```

Vite prints the local development URL. To use location search, allow the browser to access your location. Place-name search is submitted manually; the application does not provide autocomplete.


## Deployment

CareFinder relies on public services such as Overpass, Nominatim, Wikidata Query Service, and OpenStreetMap tiles. These services have their own usage policies, rate limits, and availability constraints. Search results and map functionality may be affected by service interruptions or restrictions. This prototype is intended for experimentation and demonstration, not unrestricted public traffic.


## Data sources, licenses, and attribution

- **OpenStreetMap data:** nearby healthcare places are fetched on demand from Overpass. OSM data is available under the Open Database License (ODbL). Keep the visible “© OpenStreetMap contributors” attribution and follow the [OSM copyright and license requirements](https://www.openstreetmap.org/copyright). Overpass is a separate, best-effort query service; see its [public-instance guidance](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html).
- **Nominatim:** used for one-shot, user-submitted place-name searches. Search results are OpenStreetMap-derived; follow the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/). The public service does not permit autocomplete or bulk geocoding.
- **Wikidata:** queried for supplementary, nearby hospital records. Wikidata structured data is dedicated to the public domain under [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing). Results link to their Wikidata records.
- **Map tiles:** the map uses the standard OpenStreetMap tile service and displays its attribution. Tile-service terms are separate from the ODbL data license; follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

Other source adapters (including Healthsites and selected OpenCity, government, and HOT/HDX sources) are present in the code but disabled. Their data are not queried by the default app. They must not be enabled or bundled without resolving the source-specific access, license, attribution, and service-policy requirements documented in the source registry.


## Project status

This is an experimental prototype. Nearby place discovery and the core interface are implemented, but source coverage and public-service reliability are not guaranteed. Public deployment requires a service-policy and traffic review.

## License

This project is currently not licensed for reuse or redistribution. 
