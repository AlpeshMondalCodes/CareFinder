import type { SourceAdapter } from "./adapters/types";

export type SourceId =
  | "osm"
  | "osmIndiaSnapshot"
  | "pmgsy"
  | "nominatim"
  | "wikidata"
  | "osmTiles"
  | "hotPmtiles"
  | "opencity"
  | "healthsites"
  | "dataGovHospitals"
  | "abdmHfr";

export type GeographicBounds = {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
};

export type SourceEndpoint = {
  url: string;
  policyUrl: string;
  corsVerifiedAt: string | null;
};

export type SourceDescriptor = {
  id: SourceId;
  name: string;
  role: string;
  license: string;
  evidenceUrl: string;
  retrievedAt: string;
  creditText: string;
  attribution: string;
  attributionUrl: string;
  policyUrl: string;
  accessNote: string;
  restrictions: string;
  status: "approved" | "disabled";
  priority: number | null;
  coverageBbox: GeographicBounds | null;
  queryable: boolean;
  timeoutMs?: number;
  staleTimeMs?: number;
  adapter?: () => Promise<SourceAdapter>;
  statusNote?: string;
  mapAttribution?: string;
  endpoint?: string;
  rightsEvidenceUrl?: string;
  rightsVerifiedAt?: string | null;
  corsVerifiedAt?: string | null | "not-applicable";
  corsVerificationNote?: string;
  endpoints?: SourceEndpoint[];
};

function openCityAdapter() {
  return async () => {
    const { fetchOpenCityLayer } = await import("./adapters/openCityStatic");
    return fetchOpenCityLayer;
  };
}

function dataGovAdapter() {
  return async () => {
    const { fetchHospitalDirectory } = await import("./adapters/dataGovStatic");
    return fetchHospitalDirectory;
  };
}

function osmIndiaSnapshotAdapter() {
  return async () => {
    const { fetchOsmIndiaSnapshot } = await import("./adapters/osmIndiaSnapshot");
    return fetchOsmIndiaSnapshot;
  };
}

function pmgsyAdapter() {
  return async () => {
    const { fetchPmgsyRural } = await import("./adapters/pmgsyRural");
    return fetchPmgsyRural;
  };
}

export const sourceRegistry = {
  osm: {
    id: "osm",
    name: "OpenStreetMap",
    role: "Nearby community-mapped healthcare places",
    license: "ODbL",
    evidenceUrl: "https://www.openstreetmap.org/copyright",
    rightsEvidenceUrl: "https://www.openstreetmap.org/copyright",
    rightsVerifiedAt: "2026-11-01",
    corsVerifiedAt: "2026-11-01",
    retrievedAt: "2026-11-01",
    creditText: "© OpenStreetMap contributors",
    attribution: "© OpenStreetMap contributors",
    attributionUrl: "https://www.openstreetmap.org/copyright",
    policyUrl: "https://dev.overpass-api.de/overpass-doc/en/preface/commons.html",
    accessNote:
      "Nearby places are loaded live from the public map-data service. If it is unavailable, another supported public service is tried.",
    restrictions:
      "Shared service is best-effort and capacity-limited. Follow public-instance usage guidance; no service-level guarantee.",
    status: "approved",
    priority: 1,
    coverageBbox: null,
    queryable: true,
    timeoutMs: 45_000,
    staleTimeMs: 2 * 60 * 1000,
    adapter: async () => (await import("./adapters/overpass")).fetchOverpass,
    endpoints: [
      {
        url: "https://overpass-api.de/api/interpreter",
        policyUrl: "https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances",
        corsVerifiedAt: "2026-11-01",
      },
    ],
  },
  osmIndiaSnapshot: {
    id: "osmIndiaSnapshot",
    name: "OpenStreetMap India directory (local)",
    role: "Built-in India-wide directory of mapped healthcare places, including rural areas",
    license: "ODbL-1.0",
    evidenceUrl: "https://www.openstreetmap.org/copyright",
    rightsEvidenceUrl: "https://www.openstreetmap.org/copyright",
    rightsVerifiedAt: "2026-12-21",
    corsVerifiedAt: "2026-12-21",
    retrievedAt: "2026-12-22",
    creditText: "© OpenStreetMap contributors",
    attribution: "© OpenStreetMap contributors",
    attributionUrl: "https://www.openstreetmap.org/copyright",
    policyUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
    accessNote:
      "Included with the app: 131,023 mapped places in 640 district files across all 36 states and UTs, from a December 2026 OpenStreetMap extract. Only districts near your search are loaded.",
    restrictions:
      "Coverage follows OpenStreetMap completeness and varies by area; this is not a verified register. Districts created after 2011 are shown under their 2011 parent district. Retain ODbL attribution and share-alike terms.",
    status: "approved",
    priority: 1.2,
    coverageBbox: null,
    queryable: true,
    timeoutMs: 15_000,
    staleTimeMs: 30 * 60 * 1000,
    adapter: osmIndiaSnapshotAdapter(),
  },
  pmgsy: {
    id: "pmgsy",
    name: "PMGSY Rural Facilities",
    role: "Rural health centres and hospitals surveyed by PMGSY",
    license: "GODL-India",
    evidenceUrl: "https://github.com/pratapvardhan/rural-facilities-pmgsy",
    rightsEvidenceUrl: "https://www.data.gov.in/terms-of-use",
    rightsVerifiedAt: "2026-12-23",
    corsVerifiedAt: "2026-12-23",
    retrievedAt: "2020-12-21",
    creditText: "PMGSY Rural Facilities Dataset, Ministry of Rural Development 2020",
    attribution: "PMGSY Rural Facilities Dataset, Ministry of Rural Development 2020",
    attributionUrl: "https://github.com/pratapvardhan/rural-facilities-pmgsy",
    policyUrl: "https://www.data.gov.in/terms-of-use",
    accessNote:
      "Included with the app: 54,910 confirmed rural health facilities in 613 district files, from a 2020 PMGSY survey. Only districts near your search are loaded.",
    restrictions:
      "A 2020 facility survey, not a live register. It covers 30 states/UTs; Goa, Delhi, Chandigarh, Dadra and Nagar Haveli and Daman and Diu, Lakshadweep and Andaman and Nicobar Islands have no PMGSY file. 1,147 records with unconfirmed locations are listed separately and never shown as nearby results.",
    status: "approved",
    priority: 1.3,
    coverageBbox: null,
    queryable: true,
    timeoutMs: 15_000,
    staleTimeMs: 30 * 60 * 1000,
    adapter: pmgsyAdapter(),
  },
  nominatim: {
    id: "nominatim",
    name: "Nominatim",
    role: "Place-name search",
    license: "OSM / ODbL",
    evidenceUrl: "https://operations.osmfoundation.org/policies/nominatim/",
    rightsEvidenceUrl: "https://www.openstreetmap.org/copyright",
    rightsVerifiedAt: "2026-11-01",
    corsVerifiedAt: "2026-11-02",
    retrievedAt: "2026-11-01",
    creditText: "© OpenStreetMap contributors",
    attribution: "© OpenStreetMap contributors",
    attributionUrl: "https://www.openstreetmap.org/copyright",
    policyUrl: "https://operations.osmfoundation.org/policies/nominatim/",
    accessNote: "Used only when you submit a place-name search; there is no autocomplete.",
    restrictions:
      "Maximum 1 request/second per application; application-wide traffic must remain moderate. A static browser client cannot enforce a shared multi-user rate limit; public deployment needs a compliant traffic plan and switchable service.",
    status: "approved",
    priority: null,
    coverageBbox: null,
    queryable: false,
  },
  wikidata: {
    id: "wikidata",
    name: "Wikidata",
    role: "Supplementary community-entered hospital records",
    license: "CC0",
    evidenceUrl: "https://www.wikidata.org/wiki/Wikidata:Licensing",
    rightsEvidenceUrl: "https://www.wikidata.org/wiki/Wikidata:Licensing",
    rightsVerifiedAt: "2026-11-01",
    corsVerifiedAt: "2026-11-02",
    retrievedAt: "2026-11-01",
    creditText: "Wikidata (CC0); link each result to its item.",
    attribution: "Wikidata",
    attributionUrl: "https://www.wikidata.org/wiki/Wikidata:Licensing",
    policyUrl: "https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual",
    accessNote: "User-triggered radius-bounded SPARQL query; result records link to their Wikidata items.",
    restrictions:
      "Sparse and community-maintained; does not verify current operation or completeness. Query service is shared and best-effort.",
    status: "approved",
    priority: 3,
    coverageBbox: null,
    queryable: true,
    timeoutMs: 25_000,
    staleTimeMs: 5 * 60 * 1000,
    adapter: async () => (await import("./adapters/wikidata")).fetchWikidata,
  },
  osmTiles: {
    id: "osmTiles",
    name: "OpenStreetMap tile service",
    role: "Interactive basemap tiles",
    license: "Tile service policy (separate from ODbL data)",
    evidenceUrl: "https://operations.osmfoundation.org/policies/tiles/",
    rightsEvidenceUrl: "https://operations.osmfoundation.org/policies/tiles/",
    rightsVerifiedAt: "2026-11-01",
    corsVerifiedAt: "not-applicable",
    corsVerificationNote:
      "Basemap images are rendered by the map library; application code does not read tile responses.",
    retrievedAt: "2026-11-01",
    creditText: "© OpenStreetMap contributors",
    attribution: "© OpenStreetMap contributors",
    attributionUrl: "https://www.openstreetmap.org/copyright",
    policyUrl: "https://operations.osmfoundation.org/policies/tiles/",
    accessNote: "Standard OpenStreetMap map tiles; attribution is kept visible on the map.",
    restrictions:
      "Donation-funded, capacity-limited, and best-effort. Honor caching; do not bulk-download, prefetch, or use as an unlimited production tile host.",
    status: "approved",
    priority: null,
    coverageBbox: null,
    queryable: false,
    mapAttribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    endpoint: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  },
  hotPmtiles: {
    id: "hotPmtiles",
    name: "HOT/HDX India health facilities snapshot",
    role: "Potential OSM-derived Overpass fallback",
    license: "ODbL-1.0; HDX package marks isopen=false",
    evidenceUrl:
      "https://data.humdata.org/api/3/action/package_show?id=hotosm_ind_health_facilities",
    retrievedAt: "2026-11-01",
    creditText: "© OpenStreetMap contributors; snapshot from OpenStreetMap/Geofabrik via HOT/HDX.",
    attribution: "© OpenStreetMap contributors; HOT/HDX snapshot",
    attributionUrl:
      "https://production-raw-data-api.s3.amazonaws.com/ISO3/IND/health_facilities/hotosm_ind_health_facilities_osm_metadata.json",
    policyUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
    accessNote:
      "PMTiles HTTP range requests work, but the file is a dated OSM-derived snapshot, not an independent source.",
    restrictions:
      "Disabled pending owner/publisher clarification of the ODbL versus isopen=false discrepancy and suitability for feature queries.",
    status: "disabled",
    statusNote: "Not used: rights and feature-query suitability need clarification.",
    priority: 1.5,
    coverageBbox: { minLat: 8.0829418, minLon: 68.5803224, maxLat: 34.8482392, maxLon: 97.017277 },
    queryable: false,
    endpoint:
      "https://production-raw-data-api.s3.amazonaws.com/ISO3/IND/health_facilities/hotosm_ind_health_facilities_osm.pmtiles",
  },
  opencity: {
    id: "opencity",
    name: "OpenCity",
    role: "Attributed OpenCity healthcare facility layers",
    license: "Per-layer terms; see OpenCity NOTICE",
    evidenceUrl: "https://opencity.in/faqs/",
    rightsEvidenceUrl: "https://opencity.in/faqs/",
    rightsVerifiedAt: "2026-11-16",
    corsVerifiedAt: "2026-11-20",
    retrievedAt: "2026-11-20",
    creditText: "sourced from OpenCity.in where relevant",
    attribution: "sourced from OpenCity.in where relevant",
    attributionUrl: "https://opencity.in/faqs/",
    policyUrl: "https://opencity.in/faqs/",
    accessNote: "Included with the app and loaded only when your search is inside a covered city.",
    restrictions: "Non-commercial permission. Confirm terms with OpenCity before commercial use; layer-specific licences are listed with the data credits.",
    status: "approved",
    priority: 2,
    coverageBbox: null,
    queryable: true,
    timeoutMs: 15_000,
    staleTimeMs: 30 * 60 * 1000,
    adapter: openCityAdapter(),
  },
  healthsites: {
    id: "healthsites",
    name: "Healthsites.io",
    role: "Global facility API (not enabled)",
    license: "ODbL stated by project; API service terms need confirmation",
    evidenceUrl: "https://healthsites.io/api/docs/",
    rightsEvidenceUrl: "https://healthsites.io/",
    rightsVerifiedAt: null,
    corsVerifiedAt: null,
    retrievedAt: "2026-11-01",
    creditText: "Not enabled; attribution/service terms require confirmation.",
    attribution: "Healthsites.io",
    attributionUrl: "https://healthsites.io/",
    policyUrl: "https://healthsites.io/api/docs/",
    accessNote: "Requires an API key; not enabled.",
    restrictions:
      "Disabled: a client-side API key would be exposed, and browser-key permission, quota, attribution, and API reuse terms are not documented.",
    status: "disabled",
    statusNote: "Not used: browser API key exposure and service terms unresolved.",
    priority: 2,
    coverageBbox: null,
    queryable: false,
    endpoint: "https://healthsites.io/api/v3/facilities/",
    adapter: async () => (await import("./adapters/healthsites")).fetchHealthsites,
  },
  dataGovHospitals: {
    id: "dataGovHospitals",
    name: "data.gov.in National Hospital Directory",
    role: "Built-in directory of hospitals and other facilities",
    license: "GODL-India",
    evidenceUrl: "https://www.data.gov.in/terms-of-use",
    rightsEvidenceUrl: "https://www.data.gov.in/terms-of-use",
    rightsVerifiedAt: "2026-12-23",
    corsVerifiedAt: "2026-12-06",
    retrievedAt: "2026-12-23",
    creditText: "Source: data.gov.in National Hospital Directory",
    attribution: "Source: data.gov.in National Hospital Directory",
    attributionUrl:
      "https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month",
    policyUrl: "https://www.data.gov.in/terms-of-use",
    accessNote:
      "Included with the app and loaded only for states with verified coordinates near your search. Rows without a confirmed location are kept out of nearby results.",
    restrictions:
      "Covers 35 states/UTs (no Delhi or Ladakh rows) and reflects a 2011-era directory. Locations are checked against Census 2011 districts; rows without a confirmed point are marked location unconfirmed and cannot appear in nearby results. Contact emails, websites, named contacts and nodal-person numbers are excluded.",
    status: "approved",
    priority: 4,
    coverageBbox: null,
    queryable: true,
    timeoutMs: 15_000,
    staleTimeMs: 30 * 60 * 1000,
    adapter: dataGovAdapter(),
  },
  abdmHfr: {
    id: "abdmHfr",
    name: "ABDM Health Facility Registry",
    role: "National registry portal; no nearby API verified",
    license: "Unverified",
    evidenceUrl: "https://abdm.gov.in/health-facility-registry",
    retrievedAt: "2026-11-01",
    creditText: "Not established; no reusable data/API terms verified.",
    attribution: "ABDM",
    attributionUrl: "https://abdm.gov.in/health-facility-registry",
    policyUrl: "https://nhpr.abdm.gov.in/nhpr/v4",
    accessNote: "No public spatial API or response schema confirmed.",
    restrictions: "Disabled: no verified reusable data access or public nearby-query endpoint.",
    status: "disabled",
    statusNote: "Not used: access and reuse terms are unverified.",
    priority: null,
    coverageBbox: null,
    queryable: false,
  },
} satisfies Record<SourceId, SourceDescriptor>;

export function sourceDescriptor(id: SourceId): SourceDescriptor {
  return sourceRegistry[id];
}

export function isSourceApprovedForQuery(
  id: SourceId,
  coordinates: { lat: number; lon: number },
): boolean {
  const source = sourceRegistry[id];
  return (
    source.status === "approved" &&
    source.queryable &&
    source.adapter !== undefined &&
    isWithinCoverageBbox(source.coverageBbox, coordinates)
  );
}

export function isWithinCoverageBbox(
  bounds: GeographicBounds | null,
  coordinates: { lat: number; lon: number },
): boolean {
  return (
    bounds === null ||
    (coordinates.lat >= bounds.minLat &&
      coordinates.lat <= bounds.maxLat &&
      coordinates.lon >= bounds.minLon &&
      coordinates.lon <= bounds.maxLon)
  );
}

export function queryableSourceIds(): SourceId[] {
  return (Object.keys(sourceRegistry) as SourceId[]).filter((id) => {
    const source = sourceRegistry[id];
    return source.status === "approved" && source.queryable && source.adapter !== undefined;
  });
}

export function sourcePriority(id: SourceId): number {
  return sourceRegistry[id].priority ?? Number.MAX_SAFE_INTEGER;
}
