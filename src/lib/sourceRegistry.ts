import type { SourceAdapter } from "./adapters/types";
import type { PlaceCategory } from "./places.ts";

export type SourceId =
  | "osm"
  | "nominatim"
  | "wikidata"
  | "osmTiles"
  | "hotPmtiles"
  | "opencityBengaluruUphc"
  | "opencityMumbaiHospitals"
  | "opencityChennaiUphc"
  | "opencityHyderabadHealthCentres"
  | "opencityBengaluruNamma2026"
  | "opencityMumbaiHospitalsCsv"
  | "opencityKarnatakaTb"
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

export type StaticLayerConfig = {
  format: "kml" | "geojson";
  defaultCategory: PlaceCategory;
  specialtyLabel?: string;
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
  staticLayer?: StaticLayerConfig;
};

function openCityAdapter() {
  return async () => {
    const { fetchOpenCityLayer } = await import("./adapters/openCityStatic");
    return fetchOpenCityLayer;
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
      "The primary endpoint is browser-readable. VK Maps and Private.coffee were policy/CORS-tested but returned HTTP 504 after 53.1 and 126.4 seconds, respectively, so they are excluded from active failover until successful use is demonstrated.",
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
  nominatim: {
    id: "nominatim",
    name: "Nominatim",
    role: "Submitted place-name search only",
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
    accessNote: "Public Nominatim service, called only after form submission; no autocomplete.",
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
    accessNote: "Standard OSM tile endpoint; attribution is kept visible on the map.",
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
  opencityBengaluruUphc: {
    id: "opencityBengaluruUphc",
    name: "Bengaluru BBMP Urban Public Health Centres",
    role: "Bengaluru public-health-centre locations",
    license: "Public Domain (resource metadata); OpenCity policy conflict unresolved",
    evidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=6a3d171d-dd83-490d-95c3-81f748b2d292",
    retrievedAt: "2026-11-01",
    creditText: "OpenCity.in; credit Vivek Mathew and BBMP as the listed contributor/source.",
    attribution: "OpenCity.in; Vivek Mathew; BBMP",
    attributionUrl: "https://opencity.in/faqs/?output=1",
    policyUrl: "https://opencity.in/terms-and-conditions/",
    rightsEvidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=6a3d171d-dd83-490d-95c3-81f748b2d292",
    rightsVerifiedAt: null,
    corsVerifiedAt: "2026-11-02",
    accessNote: "KML fetched for extent verification; browser fetch blocked by CORS on 2026-11-02.",
    restrictions:
      "Disabled pending OpenCity license clarification and browser-readable CORS; no backend or proxy is in scope.",
    status: "disabled",
    statusNote: "Not used: license-policy conflict and no browser CORS.",
    priority: 2,
    coverageBbox: { minLat: 12.7, minLon: 77.25, maxLat: 13.3, maxLon: 78 },
    queryable: false,
    endpoint:
      "https://data.opencity.in/dataset/b7a0a3ea-36b4-4706-9f63-b139097e089e/resource/6a3d171d-dd83-490d-95c3-81f748b2d292/download/698cc8fd-ff4f-48cb-88ac-4bf0478c6338.kml",
    adapter: openCityAdapter(),
    staticLayer: { format: "kml", defaultCategory: "clinic" },
  },
  opencityMumbaiHospitals: {
    id: "opencityMumbaiHospitals",
    name: "Mumbai City Public Hospitals",
    role: "Mumbai public-hospital locations",
    license: "Public Domain (resource metadata); OpenCity policy conflict unresolved",
    evidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=a0e84658-483d-45bf-8637-fa09a8f4ba98",
    retrievedAt: "2026-11-01",
    creditText: "OpenCity.in; credit Vaidyanathan R and the MCGM portal as the listed contributor/source.",
    attribution: "OpenCity.in; Vaidyanathan R; MCGM",
    attributionUrl: "https://opencity.in/faqs/?output=1",
    policyUrl: "https://opencity.in/terms-and-conditions/",
    rightsEvidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=a0e84658-483d-45bf-8637-fa09a8f4ba98",
    rightsVerifiedAt: null,
    corsVerifiedAt: "2026-11-02",
    accessNote: "KML fetched for extent verification; browser fetch blocked by CORS on 2026-11-02.",
    restrictions:
      "Disabled pending OpenCity license clarification and browser-readable CORS; no backend or proxy is in scope.",
    status: "disabled",
    statusNote: "Not used: license-policy conflict and no browser CORS.",
    priority: 2,
    coverageBbox: { minLat: 18.85, minLon: 72.7, maxLat: 19.35, maxLon: 73.1 },
    queryable: false,
    endpoint:
      "https://data.opencity.in/dataset/739b0e74-04a5-467b-b356-75374b5ab156/resource/a0e84658-483d-45bf-8637-fa09a8f4ba98/download/23d3867f-3604-4b8b-b3b0-7c9770777f18.kml",
    adapter: openCityAdapter(),
    staticLayer: { format: "kml", defaultCategory: "hospital" },
  },
  opencityChennaiUphc: {
    id: "opencityChennaiUphc",
    name: "Chennai UPHCs",
    role: "Chennai public-health-centre locations",
    license: "Public Domain (resource metadata); OpenCity policy conflict unresolved",
    evidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=5a81427f-0aa1-4270-8df4-5d4cef250912",
    retrievedAt: "2026-11-01",
    creditText: "OpenCity.in; credit Vaidyanathan R and GCC as the listed contributor/source.",
    attribution: "OpenCity.in; Vaidyanathan R; GCC",
    attributionUrl: "https://opencity.in/faqs/?output=1",
    policyUrl: "https://opencity.in/terms-and-conditions/",
    rightsEvidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=5a81427f-0aa1-4270-8df4-5d4cef250912",
    rightsVerifiedAt: null,
    corsVerifiedAt: "2026-11-02",
    accessNote: "KML fetched for extent verification; browser fetch blocked by CORS on 2026-11-02.",
    restrictions:
      "Disabled pending OpenCity license clarification and browser-readable CORS; no backend or proxy is in scope.",
    status: "disabled",
    statusNote: "Not used: license-policy conflict and browser CORS failure.",
    priority: 2,
    coverageBbox: { minLat: 12.7, minLon: 79.85, maxLat: 13.35, maxLon: 80.45 },
    queryable: false,
    endpoint:
      "https://data.opencity.in/dataset/e08b7485-40ab-4401-861f-f790ed8e5328/resource/5a81427f-0aa1-4270-8df4-5d4cef250912/download/a33b403b-f341-4214-8613-88e2ec227359.kml",
    adapter: openCityAdapter(),
    staticLayer: { format: "kml", defaultCategory: "clinic" },
  },
  opencityHyderabadHealthCentres: {
    id: "opencityHyderabadHealthCentres",
    name: "Hyderabad Health Centres",
    role: "Hyderabad public-health facility locations",
    license: "Public Domain (resource metadata); OpenCity policy conflict unresolved",
    evidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=4872026f-6c15-4097-a90a-e77588b5c781",
    retrievedAt: "2026-11-01",
    creditText: "OpenCity.in; credit Vaidyanathan R and TRAC Telangana as the listed contributor/source.",
    attribution: "OpenCity.in; Vaidyanathan R; TRAC Telangana",
    attributionUrl: "https://opencity.in/faqs/?output=1",
    policyUrl: "https://opencity.in/terms-and-conditions/",
    rightsEvidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=4872026f-6c15-4097-a90a-e77588b5c781",
    rightsVerifiedAt: null,
    corsVerifiedAt: "2026-11-02",
    accessNote: "KML fetched for extent verification; browser fetch blocked by CORS on 2026-11-02.",
    restrictions:
      "Disabled pending OpenCity license clarification and browser-readable CORS; no backend or proxy is in scope.",
    status: "disabled",
    statusNote: "Not used: license-policy conflict and browser CORS failure.",
    priority: 2,
    coverageBbox: { minLat: 16.84, minLon: 78.07, maxLat: 17.78, maxLon: 78.89 },
    queryable: false,
    endpoint:
      "https://data.opencity.in/dataset/b5ba02a1-450b-456d-a7ea-bf1cf29c0198/resource/4872026f-6c15-4097-a90a-e77588b5c781/download/2d9812bb-6901-4eca-90f9-a91ca50772a0.kml",
    adapter: openCityAdapter(),
    staticLayer: { format: "kml", defaultCategory: "clinic" },
  },
  opencityBengaluruNamma2026: {
    id: "opencityBengaluruNamma2026",
    name: "Bengaluru Namma Clinics 2026",
    role: "Bengaluru clinic locations",
    license: "Unspecified at resource level",
    evidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=9005167b-69f2-4448-abd9-03df4c7613f1",
    retrievedAt: "2026-11-01",
    creditText: "No resource-level credit/source supplied.",
    attribution: "Not established",
    attributionUrl: "https://data.opencity.in/api/3/action/resource_show?id=9005167b-69f2-4448-abd9-03df4c7613f1",
    policyUrl: "https://opencity.in/faqs/?output=1",
    accessNote: "GeoJSON resource; browser CORS test failed for CKAN endpoints.",
    restrictions: "Disabled: no resource-level license/source/credit and no browser CORS.",
    status: "disabled",
    statusNote: "Not used: resource-level reuse evidence is incomplete.",
    priority: 2,
    coverageBbox: { minLat: 12.7, minLon: 77.25, maxLat: 13.3, maxLon: 78 },
    queryable: false,
    endpoint:
      "https://data.opencity.in/dataset/b7a0a3ea-36b4-4706-9f63-b139097e089e/resource/9005167b-69f2-4448-abd9-03df4c7613f1/download/namma_clinics_final.geojson",
  },
  opencityMumbaiHospitalsCsv: {
    id: "opencityMumbaiHospitalsCsv",
    name: "Mumbai Hospitals List CSV",
    role: "Mumbai hospital directory",
    license: "Public Domain (resource metadata); OpenCity policy conflict unresolved",
    evidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=8d1c157e-9cee-4bae-a434-f1e6319edf32",
    retrievedAt: "2026-11-01",
    creditText: "OpenCity.in; source field says BMC.",
    attribution: "OpenCity.in; BMC",
    attributionUrl: "https://opencity.in/faqs/?output=1",
    policyUrl: "https://opencity.in/terms-and-conditions/",
    accessNote: "CKAN DataStore CSV/JSON; 288 sampled rows have no coordinates.",
    restrictions:
      "Disabled: no coordinates; Contact mixes facility numbers and named staff/mobile numbers. Never display Contact.",
    status: "disabled",
    statusNote: "Not used: no coordinates and unsafe mixed contact field.",
    priority: 2,
    coverageBbox: { minLat: 18.85, minLon: 72.7, maxLat: 19.35, maxLon: 73.1 },
    queryable: false,
    endpoint:
      "https://data.opencity.in/api/3/action/datastore_search?resource_id=8d1c157e-9cee-4bae-a434-f1e6319edf32",
  },
  opencityKarnatakaTb: {
    id: "opencityKarnatakaTb",
    name: "Karnataka Tuberculosis Units",
    role: "Disease-specific TB-unit locations",
    license: "Other (Public Domain) in resource metadata; confirmation pending",
    evidenceUrl: "https://data.opencity.in/api/3/action/resource_show?id=ecb728e9-9f79-409a-8076-b25369515a2f",
    retrievedAt: "2026-11-01",
    creditText: "KSRSAC (data source); OpenCity.in (portal credit).",
    attribution: "KSRSAC; OpenCity.in",
    attributionUrl: "https://opencity.in/faqs/?output=1",
    policyUrl: "https://opencity.in/faqs/?output=1",
    rightsEvidenceUrl:
      "https://data.opencity.in/dataset/karnataka-tuberculosis-centres/resource/ecb728e9-9f79-409a-8076-b25369515a2f",
    rightsVerifiedAt: null,
    corsVerifiedAt: null,
    accessNote:
      "Resource page labels the KML license as Other (Public Domain), names KSRSAC as source, and says Credit: OpenCity.in. A one-time KML fetch confirmed 200 point features. Browser-origin fetch was blocked by CORS on 2026-11-02.",
    restrictions:
      "Disabled while OpenCity confirms the resource-level Public Domain label against its general ODbL default and confirms browser-side reuse. Disease-specific TB facilities only; not a general doctor directory.",
    status: "disabled",
    statusNote:
      "Not used: publisher confirmation of reuse terms is pending; browser-origin fetch was blocked by CORS.",
    priority: 2,
    coverageBbox: { minLat: 11.75, minLon: 74.08, maxLat: 18.3, maxLon: 78.45 },
    queryable: false,
    endpoint:
      "https://data.opencity.in/dataset/22958894-8de2-47d8-8252-5d58b8e5c291/resource/ecb728e9-9f79-409a-8076-b25369515a2f/download/ac34f2be-81ac-4344-b491-efdc51fe6276.kml",
    adapter: openCityAdapter(),
    staticLayer: {
      format: "kml",
      defaultCategory: "other",
      specialtyLabel: "Tuberculosis services",
    },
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
    accessNote: "Documented endpoint requires an API key; no-key request returned HTTP 403.",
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
    role: "Hospital directory CSV/API",
    license: "Unresolved for this resource",
    evidenceUrl:
      "https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month",
    retrievedAt: "2026-11-01",
    creditText: "Not established while resource-specific license is blank.",
    attribution: "Open Government Data Platform India",
    attributionUrl:
      "https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month",
    policyUrl: "https://www.data.gov.in/terms-of-use",
    accessNote: "Public resource page links a CSV; the API reports that authorization is required.",
    restrictions:
      "The resource-specific field_data_licence is blank. Portal terms defer to each resource's license metadata; do not fetch, store, display, or merge rows until the publisher clarifies reuse and attribution terms.",
    status: "disabled",
    statusNote: "Not used: resource-specific reuse permission is unresolved.",
    priority: 2,
    coverageBbox: null,
    queryable: false,
    endpoint:
      "https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month",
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
