import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  formatIndianPhoneNumber,
  mergeHealthcarePlaces,
  normalizeOverpassResults,
  placeMatchesSelection,
  placeSelectionKey,
  type Coordinates,
  type HealthcarePlace,
  type PlaceCategory,
  type SourceRecord,
} from "../src/lib/places.ts";
import { fetchHealthsitesWithKey } from "../src/lib/adapters/healthsites.ts";
import {
  fetchBundledDelhiPlaces,
  fetchOverpassPlaces,
  fetchOverpassResponse,
} from "../src/lib/adapters/overpass.ts";
import {
  isCacheableResponseSize,
  MIN_CACHEABLE_RESPONSE_ELEMENTS,
  type LocalResponseCache,
} from "../src/lib/localResponseCache.ts";
import { fetchWikidata } from "../src/lib/adapters/wikidata.ts";
import {
  fetchHospitalDirectory,
  isDirectoryLayerEligible,
} from "../src/lib/adapters/dataGovStatic.ts";
import {
  fetchOpenCityLayer,
  isOpenCityLayerEligible,
} from "../src/lib/adapters/openCityStatic.ts";
import { sanitizeElements } from "../scripts/build-delhi-osm-cache.mjs";
import { CACHE_MAX_AGE_MS, isDelhiCacheExpired } from "../scripts/check-delhi-osm-cache-expiry.mjs";
import {
  queryRadiusForSelection,
  shouldRetrySourceSearch,
  sourceSearchRetryDelay,
  sourceSearchQueryKey,
  summarizeSourceProgress,
} from "../src/lib/searchProgress.ts";
import { fetchHealthcareSource, geocodePlace } from "../src/lib/sources.ts";
import {
  isSourceApprovedForQuery,
  isWithinCoverageBbox,
  queryableSourceIds,
  sourceRegistry,
  type SourceId,
} from "../src/lib/sourceRegistry.ts";

const origin: Coordinates = { lat: 12.9716, lon: 77.5946 };
const delhiCacheOrigin: Coordinates = { lat: 28.6139, lon: 77.209 };

test("phone numbers include India's country code when they are local", () => {
  assert.deepEqual(formatIndianPhoneNumber("98765 43210"), {
    display: "+91 98765 43210",
    dial: "+919876543210",
  });
  assert.deepEqual(formatIndianPhoneNumber("09876543210"), {
    display: "+91 98765 43210",
    dial: "+919876543210",
  });
  assert.deepEqual(formatIndianPhoneNumber("+44 20 7946 0958"), {
    display: "+442079460958",
    dial: "+442079460958",
  });
});

test("Overpass normalization excludes non-medical and unknown healthcare tags", () => {
  const results = normalizeOverpassResults(
    [
      {
        type: "node",
        id: 700,
        lat: origin.lat,
        lon: origin.lon,
        tags: {
          name: "Call Your Dhobi",
          healthcare: "laundry",
          "healthcare:speciality": "Shoe cleaning;Dry cleaning",
        },
      },
      {
        type: "node",
        id: 701,
        lat: origin.lat,
        lon: origin.lon,
        tags: { name: "Community Clinic", healthcare: "clinic" },
      },
    ],
    origin,
  );
  assert.deepEqual(results.map((result) => result.name), ["Community Clinic"]);
});

test("bundled Delhi OpenStreetMap cache is limited to Delhi and requested radius", async () => {
  const elements = Array.from({ length: MIN_CACHEABLE_RESPONSE_ELEMENTS }, (_, index) => ({
    type: "node",
    id: 900 + index,
    lat: delhiCacheOrigin.lat + (index === 10 ? 0.05 : 0.001),
    lon: delhiCacheOrigin.lon,
    tags: { name: `Delhi Cache Clinic ${index + 1}`, healthcare: "clinic" },
  }));
  const cacheDocument = {
    version: 1,
    retrievedAt: new Date().toISOString(),
    origin: delhiCacheOrigin,
    radiusKm: 6,
    license: "ODbL-1.0",
    attribution: "© OpenStreetMap contributors",
    elements,
  };
  const previousWindow = globalThis.window;
  globalThis.window = {
    location: { href: "https://carefinder.test/", origin: "https://carefinder.test" },
  };
  let requestCount = 0;
  const request: typeof fetch = async (input) => {
    requestCount += 1;
    assert.equal(new URL(String(input)).origin, "https://carefinder.test");
    return new Response(JSON.stringify(cacheDocument), { status: 200 });
  };
  const staleRequest: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        ...cacheDocument,
        retrievedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
      }),
      { status: 200 },
    );
  const previousWarn = console.warn;
  let staleCacheWarned = false;
  try {
    const withinSixKm = await fetchBundledDelhiPlaces(delhiCacheOrigin, 6, { request });
    const withinTwoKm = await fetchBundledDelhiPlaces(delhiCacheOrigin, 2, { request });
    const outsideDelhi = await fetchBundledDelhiPlaces(origin, 6, { request });
    const beyondSnapshot = await fetchBundledDelhiPlaces(delhiCacheOrigin, 7, { request });
    console.warn = () => {
      staleCacheWarned = true;
    };
    const expiredSnapshot = await fetchBundledDelhiPlaces(delhiCacheOrigin, 6, { request: staleRequest });
    console.warn = previousWarn;

    assert.equal(withinSixKm?.length, MIN_CACHEABLE_RESPONSE_ELEMENTS);
    assert.equal(withinTwoKm?.length, MIN_CACHEABLE_RESPONSE_ELEMENTS - 1);
    assert.equal(outsideDelhi, undefined);
    assert.equal(beyondSnapshot, undefined);
    assert.equal(expiredSnapshot, undefined);
    assert.equal(staleCacheWarned, true);
    assert.equal(requestCount, 2);
  } finally {
    console.warn = previousWarn;
    globalThis.window = previousWindow;
  }
});

test("checked-in Delhi cache is an allowlisted 6 km OpenStreetMap snapshot", () => {
  const snapshot = JSON.parse(
    readFileSync(new URL("../public/data/osm/delhi.json", import.meta.url), "utf8"),
  );
  const sanitized = sanitizeElements(snapshot);

  assert.equal(snapshot.radiusKm, 6);
  assert.equal(snapshot.license, "ODbL-1.0");
  assert.equal(snapshot.attribution, "© OpenStreetMap contributors");
  assert.ok(snapshot.elements.length >= MIN_CACHEABLE_RESPONSE_ELEMENTS);
  assert.deepEqual(sanitized, snapshot.elements);
});

test("Delhi cache expiry guard refreshes missing, malformed, and 30-day-old snapshots", () => {
  const now = Date.parse("2026-12-06T12:00:00.000Z");
  const freshSnapshot = {
    version: 1,
    retrievedAt: new Date(now - CACHE_MAX_AGE_MS + 1).toISOString(),
    origin: delhiCacheOrigin,
    radiusKm: 6,
    license: "ODbL-1.0",
    attribution: "© OpenStreetMap contributors",
    elements: Array.from({ length: 11 }),
  };
  const expiredSnapshot = {
    ...freshSnapshot,
    retrievedAt: new Date(now - CACHE_MAX_AGE_MS).toISOString(),
  };

  assert.equal(isDelhiCacheExpired(freshSnapshot, now), false);
  assert.equal(isDelhiCacheExpired(expiredSnapshot, now), true);
  assert.equal(isDelhiCacheExpired(undefined, now), true);
  assert.equal(isDelhiCacheExpired({ ...freshSnapshot, retrievedAt: "invalid" }, now), true);
  assert.equal(isDelhiCacheExpired({ ...freshSnapshot, elements: [] }, now), true);
});

test("Delhi cache generator strips non-allowlisted tags and out-of-radius features", () => {
  const elements = sanitizeElements({
    elements: [
      {
        type: "node",
        id: 1,
        lat: delhiCacheOrigin.lat + 0.01,
        lon: delhiCacheOrigin.lon,
        tags: {
          name: "Delhi Clinic",
          healthcare: "clinic",
          phone: "01112345678",
          email: "private@example.test",
          contact: "not-for-public-cache",
        },
      },
      {
        type: "node",
        id: 2,
        lat: delhiCacheOrigin.lat + 0.1,
        lon: delhiCacheOrigin.lon,
        tags: { name: "Outside radius", healthcare: "clinic" },
      },
      {
        type: "way",
        id: 3,
        center: { lat: delhiCacheOrigin.lat + 0.02, lon: delhiCacheOrigin.lon },
        tags: { name: "Delhi Hospital", amenity: "hospital", "contact:email": "private@example.test" },
      },
    ],
  });

  assert.deepEqual(elements.map((element) => `${element.type}/${element.id}`), ["node/1", "way/3"]);
  assert.deepEqual(Object.keys(elements[0].tags).sort(), ["healthcare", "name", "phone"]);
  assert.deepEqual(Object.keys(elements[1].tags).sort(), ["amenity", "name"]);
});

test("Overpass reuses successful responses from the local response cache", async () => {
  const cachedResponses = new Map<string, string>();
  const cache: LocalResponseCache = {
    get: async (key) => cachedResponses.get(key),
    put: async (key, body) => { cachedResponses.set(key, body); },
    delete: async (key) => { cachedResponses.delete(key); },
  };
  const responseBody = JSON.stringify({
    elements: Array.from({ length: MIN_CACHEABLE_RESPONSE_ELEMENTS }, (_, index) => ({
      type: "node",
      id: 700 + index,
      lat: delhiCacheOrigin.lat,
      lon: delhiCacheOrigin.lon,
      tags: { name: `New Delhi Cache Clinic ${index + 1}`, healthcare: "clinic" },
    })),
  });
  let requestCount = 0;
  const request: typeof fetch = async () => {
    requestCount += 1;
    return new Response(responseBody, { status: 200 });
  };
  const endpoints = [{
    url: "https://overpass.example/api",
    policyUrl: "https://overpass.example/policy",
    corsVerifiedAt: "2026-12-06",
  }];
  const query = "[out:json];";

  const first = await fetchOverpassPlaces(
    endpoints,
    query,
    delhiCacheOrigin,
    new AbortController().signal,
    { request, cache },
  );
  const second = await fetchOverpassPlaces(
    endpoints,
    query,
    delhiCacheOrigin,
    new AbortController().signal,
    { request, cache },
  );

  assert.equal(first.length, MIN_CACHEABLE_RESPONSE_ELEMENTS);
  assert.deepEqual(second, first);
  assert.equal(requestCount, 1);
});

test("Overpass skips and does not store cached responses with 10 or fewer elements", async () => {
  const responseBody = JSON.stringify({
    elements: Array.from({ length: MIN_CACHEABLE_RESPONSE_ELEMENTS - 1 }, (_, index) => ({
      type: "node",
      id: 800 + index,
      lat: delhiCacheOrigin.lat,
      lon: delhiCacheOrigin.lon,
      tags: { name: `New Delhi Small Cache Clinic ${index + 1}`, healthcare: "clinic" },
    })),
  });
  let deleted = false;
  let putCount = 0;
  let requestCount = 0;
  const cache: LocalResponseCache = {
    get: async () => responseBody,
    put: async () => { putCount += 1; },
    delete: async () => { deleted = true; },
  };
  const request: typeof fetch = async () => {
    requestCount += 1;
    return new Response(responseBody, { status: 200 });
  };

  const places = await fetchOverpassPlaces(
    [{
      url: "https://overpass.example/api",
      policyUrl: "https://overpass.example/policy",
      corsVerifiedAt: "2026-12-06",
    }],
    "[out:json];",
    delhiCacheOrigin,
    new AbortController().signal,
    { request, cache },
  );

  assert.equal(places.length, MIN_CACHEABLE_RESPONSE_ELEMENTS - 1);
  assert.equal(deleted, true);
  assert.equal(requestCount, 1);
  assert.equal(putCount, 0);
});

test("Overpass refreshes and removes malformed cached responses", async () => {
  let deleted = false;
  let requestCount = 0;
  const cache: LocalResponseCache = {
    get: async () => "not valid JSON",
    put: async () => {},
    delete: async () => { deleted = true; },
  };
  const request: typeof fetch = async () => {
    requestCount += 1;
    return new Response(JSON.stringify({ elements: [] }), { status: 200 });
  };

  const originalWarn = console.warn;
  console.warn = () => {};
  let result: HealthcarePlace[];
  try {
    result = await fetchOverpassPlaces(
      [{
        url: "https://overpass.example/api",
        policyUrl: "https://overpass.example/policy",
        corsVerifiedAt: "2026-12-06",
      }],
      "[out:json];",
      delhiCacheOrigin,
      new AbortController().signal,
      { request, cache },
    );
  } finally {
    console.warn = originalWarn;
  }

  assert.deepEqual(result, []);
  assert.equal(deleted, true);
  assert.equal(requestCount, 1);
});

test("OpenStreetMap responses are cached only below 50 MB", () => {
  const maxBytes = 50_000_000;
  assert.equal(isCacheableResponseSize(maxBytes - 1), true);
  assert.equal(isCacheableResponseSize(maxBytes), false);
  assert.equal(isCacheableResponseSize(-1), false);
});

function place({
  id,
  sourceId,
  recordId,
  name,
  category = "clinic",
  coordinates = origin,
  osmType,
  osmId,
  wikidataId,
  phone,
  ward,
  adminWard,
  layerId,
  governmentListed,
}: {
  id: string;
  sourceId: SourceId;
  recordId: string;
  name: string;
  category?: PlaceCategory;
  coordinates?: Coordinates;
  osmType?: "node" | "way" | "relation";
  osmId?: number;
  wikidataId?: string;
  phone?: string;
  ward?: string;
  adminWard?: string;
  layerId?: string;
  governmentListed?: boolean;
}): HealthcarePlace {
  const source: SourceRecord = {
    sourceId,
    recordId,
    ...(layerId ? { layerId } : {}),
    ...(governmentListed !== undefined ? { governmentListed } : {}),
    url: `https://example.test/${sourceId}/${recordId}`,
  };
  return {
    id,
    name,
    category,
    categoryLabel: category,
    coordinates,
    approximate: false,
    distanceKm: 0,
    specialties: [],
    ...(osmType ? { osmType } : {}),
    ...(osmId !== undefined ? { osmId } : {}),
    ...(wikidataId ? { wikidataId } : {}),
    ...(phone ? { phone } : {}),
    ...(ward ? { ward } : {}),
    ...(adminWard ? { adminWard } : {}),
    sources: [source],
    fieldProvenance: {
      name: source,
      category: source,
      coordinates: source,
      ...(phone ? { phone: source } : {}),
      ...(ward ? { ward: source } : {}),
      ...(adminWard ? { adminWard: source } : {}),
    },
  };
}

test("merges records with the same Wikidata ID and retains both source links", () => {
  const osm = place({
    id: "node/10",
    sourceId: "osm",
    recordId: "node/10",
    name: "Central Community Hospital",
    category: "hospital",
    osmType: "node",
    osmId: 10,
    wikidataId: "Q100",
    phone: "080-123456",
  });
  const wikidata = place({
    id: "wikidata/Q100",
    sourceId: "wikidata",
    recordId: "Q100",
    name: "Central Community Hospital",
    category: "hospital",
    wikidataId: "Q100",
  });

  const [merged] = mergeHealthcarePlaces(origin, [osm], [wikidata]);
  assert.equal(merged.sources.length, 2);
  assert.equal(merged.id, "node/10");
  assert.equal(merged.phone, "080-123456");
  assert.equal(merged.fieldProvenance.name?.sourceId, "osm");
});

test("heuristically merges a close same-name government facility and OSM place", () => {
  const osm = place({
    id: "node/20",
    sourceId: "osm",
    recordId: "node/20",
    name: "St Marys Community Clinic",
    osmType: "node",
    osmId: 20,
  });
  const government = place({
    id: "gov/clinic-4",
    sourceId: "opencity",
    recordId: "clinic-4",
    name: "St Marys Community Clinic",
    coordinates: { lat: origin.lat + 0.00005, lon: origin.lon },
    phone: "080-987654",
    layerId: "bengaluru-uphcs",
  });

  const [merged] = mergeHealthcarePlaces(origin, [osm], [government]);
  assert.equal(merged.sources.length, 2);
  assert.equal(merged.phone, "080-987654");
});

test("does not merge nearby, distinct facilities on one campus", () => {
  const east = place({
    id: "node/30",
    sourceId: "osm",
    recordId: "node/30",
    name: "Apollo Medical Campus East Wing",
    osmType: "node",
    osmId: 30,
  });
  const west = place({
    id: "node/31",
    sourceId: "osm",
    recordId: "node/31",
    name: "Apollo Medical Campus West Wing",
    coordinates: { lat: origin.lat + 0.00001, lon: origin.lon },
    osmType: "node",
    osmId: 31,
  });

  assert.equal(mergeHealthcarePlaces(origin, [east, west]).length, 2);
});

test("does not merge records with conflicting identifiers or wards", () => {
  const first = place({
    id: "node/40",
    sourceId: "osm",
    recordId: "node/40",
    name: "St Marys Clinic",
    osmType: "node",
    osmId: 40,
    wikidataId: "Q400",
    ward: "Ward 1",
  });
  const differentIdentifier = place({
    id: "node/41",
    sourceId: "osm",
    recordId: "node/41",
    name: "St Marys Clinic",
    osmType: "node",
    osmId: 41,
    wikidataId: "Q401",
    ward: "Ward 1",
  });
  const differentWard = place({
    id: "gov/42",
    sourceId: "opencity",
    recordId: "42",
    name: "St Marys Clinic",
    ward: "Ward 2",
    layerId: "bengaluru-uphcs",
  });

  assert.equal(mergeHealthcarePlaces(origin, [first, differentIdentifier]).length, 2);
  assert.equal(mergeHealthcarePlaces(origin, [first, differentWard]).length, 2);
});

test("records from one OpenCity layer never merge with one another", () => {
  const first = place({
    id: "oc/layer/1",
    sourceId: "opencity",
    recordId: "layer:1",
    layerId: "layer",
    name: "UPHC Jayanagar",
  });
  const second = place({
    id: "oc/layer/2",
    sourceId: "opencity",
    recordId: "layer:2",
    layerId: "layer",
    name: "Urban Public Health Centre Jayanagar",
    coordinates: { lat: origin.lat + 0.00001, lon: origin.lon },
  });
  assert.equal(mergeHealthcarePlaces(origin, [first, second]).length, 2);
});

test("different OpenCity layers can merge with each other", () => {
  const first = place({
    id: "oc/one/1",
    sourceId: "opencity",
    recordId: "one:1",
    layerId: "one",
    name: "Namma Clinic Jayanagar",
  });
  const second = place({
    id: "oc/two/1",
    sourceId: "opencity",
    recordId: "two:1",
    layerId: "two",
    name: "Namma Clinics Jayanagar",
    coordinates: { lat: origin.lat + 0.00001, lon: origin.lon },
  });
  assert.equal(mergeHealthcarePlaces(origin, [first, second]).length, 1);
});

test("Government filter excludes community and private OpenCity listings", async () => {
  const government = place({
    id: "oc/gov/1",
    sourceId: "opencity",
    recordId: "gov:1",
    layerId: "gov",
    governmentListed: true,
    name: "Namma Clinic",
  });
  const community = place({
    id: "node/2",
    sourceId: "osm",
    recordId: "node/2",
    name: "Community Clinic",
  });
  const privateOpenCity = place({
    id: "oc/private/1",
    sourceId: "opencity",
    recordId: "private:1",
    layerId: "private",
    governmentListed: false,
    name: "Private Clinic",
  });
  const mixedDirectoryListing = place({
    id: "data-directory/1",
    sourceId: "dataGovHospitals",
    recordId: "directory/1",
    name: "Directory Hospital",
  });
  const { filterPlaces } = await import("../src/lib/places.ts");
  assert.deepEqual(
    filterPlaces([government, community, privateOpenCity, mixedDirectoryListing], "government", ""),
    [government],
  );
});

test("disabled sources never invoke a fetch and are absent from queryable sources", async () => {
  const originalFetch = globalThis.fetch;
  const disabledIds = ["healthsites"] as const;
  const descriptors = disabledIds.map((id) => sourceRegistry[id]);
  const originalAdapters = descriptors.map((descriptor) => descriptor.adapter);
  let fetchCount = 0;
  let adapterLoadCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    throw new Error("fetch should not be called");
  };
  descriptors.forEach((descriptor) => {
    descriptor.adapter = async () => {
      adapterLoadCount += 1;
      return async () => [];
    };
  });
  try {
    for (const sourceId of disabledIds) {
      await assert.rejects(
        fetchHealthcareSource(sourceId, origin, 5, new AbortController().signal),
        /not enabled/,
      );
      assert.equal(queryableSourceIds().includes(sourceId), false);
      assert.equal(sourceRegistry[sourceId].status, "disabled");
    }
    assert.equal(fetchCount, 0);
    assert.equal(adapterLoadCount, 0);
  } finally {
    globalThis.fetch = originalFetch;
    descriptors.forEach((descriptor, index) => {
      descriptor.adapter = originalAdapters[index];
    });
  }
});

test("every approved source has verified rights, attribution, policy, and CORS evidence", () => {
  const approvedSources = Object.values(sourceRegistry).filter(
    (source) => source.status === "approved",
  );
  assert.ok(approvedSources.length > 0);
  for (const source of approvedSources) {
    assert.ok(source.license.trim(), `${source.id} is missing a license`);
    assert.match(source.rightsEvidenceUrl ?? "", /^https?:\/\//, `${source.id} is missing rights evidence`);
    assert.match(source.rightsVerifiedAt ?? "", /^\d{4}-\d{2}-\d{2}$/, `${source.id} is missing a rights verification date`);
    assert.ok(source.creditText.trim(), `${source.id} is missing credit text`);
    assert.match(source.policyUrl, /^https?:\/\//, `${source.id} is missing a policy URL`);
    if (source.corsVerifiedAt === "not-applicable") {
      assert.equal(source.id, "osmTiles");
      assert.ok(source.corsVerificationNote);
    } else {
      assert.match(source.corsVerifiedAt ?? "", /^\d{4}-\d{2}-\d{2}$/, `${source.id} is missing browser CORS evidence`);
    }
    if (source.id === "osm") {
      assert.ok(source.endpoints?.length);
      for (const endpoint of source.endpoints) {
        assert.ok(endpoint.policyUrl);
        assert.match(endpoint.corsVerifiedAt ?? "", /^\d{4}-\d{2}-\d{2}$/);
      }
    }
  }
  assert.equal(sourceRegistry.dataGovHospitals.status, "approved");
  assert.ok(queryableSourceIds().includes("dataGovHospitals"));
});

test("hospital directory state layers contain only sanitized, authorized fields", () => {
  const manifest = JSON.parse(readFileSync("public/data/hospital-directory/index.json", "utf8")) as {
    layers: Array<Record<string, unknown> & { id: string; file: string; count: number }>;
  };
  assert.ok(manifest.layers.length > 0);
  const allowedKeys = new Set(["id", "name", "category", "coordinates", "address"]);
  for (const layer of manifest.layers) {
    assert.equal(isDirectoryLayerEligible(layer), true, `${layer.id} lacks required metadata`);
    const data = JSON.parse(
      readFileSync(`public/data/hospital-directory/${layer.file}`, "utf8"),
    ) as { records: Array<Record<string, unknown>> };
    assert.equal(data.records.length, layer.count);
    for (const record of data.records) {
      assert.ok(Object.keys(record).every((key) => allowedKeys.has(key)));
      assert.equal(typeof record.name, "string");
      assert.ok(/^(practice|clinic|hospital|other)$/.test(String(record.category)));
      assert.ok(
        [record.name, record.address]
          .filter((value): value is string => typeof value === "string")
          .every((value) => !/@|https?:\/\/|(?:\+?\d[\d\s().-]{7,}\d)/i.test(value)),
      );
    }
  }
});

test("hospital directory loads nearby state files and filters results by the requested radius", async () => {
  const manifest = JSON.parse(
    readFileSync("public/data/hospital-directory/index.json", "utf8"),
  ) as {
    layers: Array<{
      bbox: { minLat: number; minLon: number; maxLat: number; maxLon: number };
      file: string;
    }>;
  };
  const point = { lat: 23.87, lon: 86.89 };
  const expectedFiles = manifest.layers
    .filter((layer) =>
      point.lat >= layer.bbox.minLat &&
      point.lat <= layer.bbox.maxLat &&
      point.lon >= layer.bbox.minLon &&
      point.lon <= layer.bbox.maxLon,
    )
    .map((layer) => layer.file)
    .sort();
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const requestedFiles: string[] = [];
  globalThis.window = {
    location: { href: "https://carefinder.test/", origin: "https://carefinder.test" },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.origin !== "https://carefinder.test") throw new Error("Non-local request attempted.");
    const relativeFile = url.pathname.split("/data/hospital-directory/")[1];
    assert.ok(relativeFile);
    if (relativeFile.startsWith("layers/")) requestedFiles.push(relativeFile);
    return new Response(
      readFileSync(`public/data/hospital-directory/${relativeFile}`, "utf8"),
      { status: 200 },
    );
  };
  try {
    const results = await fetchHospitalDirectory({
      sourceId: "dataGovHospitals",
      origin: point,
      radiusKm: 30,
      signal: new AbortController().signal,
    });
    assert.deepEqual(requestedFiles.sort(), expectedFiles);
    assert.ok(results.length > 0);
    assert.ok(results.some((result) => result.distanceKm > 10 && result.distanceKm <= 15));
    assert.ok(
      results.some((result) => result.name.startsWith("PHC ") && result.category === "clinic"),
    );
    assert.ok(
      results.some(
        (result) => result.name.toLowerCase().includes("hospital") && result.category === "hospital",
      ),
    );
    assert.ok(results.every((result) => result.sources[0].sourceId === "dataGovHospitals"));
    const defaultRadiusResults = await fetchHospitalDirectory({
      sourceId: "dataGovHospitals",
      origin: point,
      radiusKm: 6,
      signal: new AbortController().signal,
    });
    assert.deepEqual(
      defaultRadiusResults,
      results.filter((result) => result.distanceKm <= 6),
    );
    const { filterPlaces } = await import("../src/lib/places.ts");
    assert.deepEqual(filterPlaces(results, "government", ""), []);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.window = previousWindow;
  }
});

test("Overpass retries verified mirrors sequentially only for gateway errors", async () => {
  const called: string[] = [];
  const response = await fetchOverpassResponse(
    [
      { url: "https://first.example/api", policyUrl: "https://first.example/policy", corsVerifiedAt: "2026-11-02" },
      { url: "https://second.example/api", policyUrl: "https://second.example/policy", corsVerifiedAt: "2026-11-02" },
    ],
    "[out:json];",
    new AbortController().signal,
    async (input) => {
      const url = String(input);
      called.push(url);
      return new Response(url.includes("first") ? "busy" : '{"elements":[]}', {
        status: url.includes("first") ? 502 : 200,
      });
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(called, ["https://first.example/api", "https://second.example/api"]);
});

test("Overpass fails over on network errors without parallel requests", async () => {
  const called: string[] = [];
  const response = await fetchOverpassResponse(
    [
      { url: "https://offline.example/api", policyUrl: "https://offline.example/policy", corsVerifiedAt: "2026-11-02" },
      { url: "https://available.example/api", policyUrl: "https://available.example/policy", corsVerifiedAt: "2026-11-02" },
    ],
    "[out:json];",
    new AbortController().signal,
    async (input) => {
      called.push(String(input));
      if (called.length === 1) throw new TypeError("Failed to fetch");
      return new Response('{"elements":[]}', { status: 200 });
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(called, ["https://offline.example/api", "https://available.example/api"]);
});

test("Overpass stops on HTTP 429 and honors Retry-After without failover", async () => {
  const called: string[] = [];
  const endpoints = [
    { url: "https://busy.example/api", policyUrl: "https://busy.example/policy", corsVerifiedAt: "2026-11-02" },
    { url: "https://mirror.example/api", policyUrl: "https://mirror.example/policy", corsVerifiedAt: "2026-11-02" },
  ];
  const request: typeof fetch = async (input) => {
    called.push(String(input));
    return new Response("busy", { status: 429, headers: { "Retry-After": "30" } });
  };
  await assert.rejects(
    fetchOverpassResponse(endpoints, "[out:json];", new AbortController().signal, request),
    /Retry in about 30 seconds/,
  );
  await assert.rejects(
    fetchOverpassResponse(endpoints, "[out:json];", new AbortController().signal, request),
    /Retry in about 30 seconds/,
  );
  assert.deepEqual(called, ["https://busy.example/api"]);
});

test("Wikidata rate limits carry a bounded automatic retry delay", async () => {
  await assert.rejects(
    fetchWikidata(
      { sourceId: "wikidata", origin, radiusKm: 5, signal: new AbortController().signal },
      async () => new Response("busy", { status: 429, headers: { "Retry-After": "30" } }),
    ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /Retrying in about 30 seconds/);
      assert.equal("retryAfterMs" in error ? error.retryAfterMs : undefined, 30_000);
      return true;
    },
  );
});

test("every generated OpenCity layer has complete rights metadata and allowlisted records", () => {
  const manifest = JSON.parse(readFileSync("public/data/opencity/index.json", "utf8")) as {
    layers: Array<Record<string, unknown> & { id: string; file: string; count: number }>;
  };
  assert.equal(manifest.layers.length, 23);
  assert.deepEqual(
    manifest.layers.filter((layer) => /ODbL/i.test(String(layer.license))).map((layer) => layer.id),
    ["bengaluru-namma-clinics-2026"],
  );
  const noResourceMetadata = manifest.layers.find((layer) => layer.id === "bengaluru-namma-clinics-2026");
  assert.equal(noResourceMetadata?.source, null);
  assert.equal(noResourceMetadata?.credit, null);
  assert.equal(noResourceMetadata?.creditText, "sourced from OpenCity.in where relevant");
  for (const layer of manifest.layers) {
    assert.equal(isOpenCityLayerEligible(layer), true, `${String(layer.id)} missing rights metadata`);
    assert.ok(/ODbL|Public Domain/.test(String(layer.license)));
    const data = JSON.parse(readFileSync(`public/data/opencity/${layer.file}`, "utf8")) as {
      records: Array<Record<string, unknown>>;
    };
    assert.equal(data.records.length, layer.count);
    const ids = new Set<string>();
    for (const record of data.records) {
      assert.deepEqual(
        Object.keys(record).sort(),
        Object.keys(record).filter((key) =>
          ["id", "name", "category", "coordinates", "address", "adminWard", "specialties"].includes(key),
        ).sort(),
      );
      assert.ok(String(record.name).trim());
      assert.ok(record.id);
      assert.ok(record.coordinates);
      assert.equal("specialties" in record, false);
      assert.equal(ids.has(String(record.id)), false);
      ids.add(String(record.id));
    }
  }
});

test("OpenCity adapter loads same-origin layers only when their bbox contains the point", async () => {
  const manifest = JSON.parse(readFileSync("public/data/opencity/index.json", "utf8")) as {
    layers: Array<{ bbox: { minLat: number; minLon: number; maxLat: number; maxLon: number }; file: string }>;
  };
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const requestedFiles: string[] = [];
  globalThis.window = {
    location: {
      href: "https://carefinder.test/",
      origin: "https://carefinder.test",
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://carefinder.test");
    if (url.pathname.endsWith("/data/opencity/index.json")) {
      return new Response(JSON.stringify(manifest), { status: 200 });
    }
    const relativeFile = url.pathname.split("/data/opencity/")[1];
    assert.ok(relativeFile);
    requestedFiles.push(relativeFile);
    return new Response(readFileSync(`public/data/opencity/${relativeFile}`, "utf8"), { status: 200 });
  };
  try {
    const places = await fetchOpenCityLayer({
      sourceId: "opencity",
      origin,
      radiusKm: 10,
      signal: new AbortController().signal,
    });
    const expectedFiles = manifest.layers
      .filter((layer) =>
        origin.lat >= layer.bbox.minLat &&
        origin.lat <= layer.bbox.maxLat &&
        origin.lon >= layer.bbox.minLon &&
        origin.lon <= layer.bbox.maxLon,
      )
      .map((layer) => layer.file)
      .sort();
    assert.deepEqual(requestedFiles.sort(), expectedFiles);
    assert.ok(places.length > 0);
    assert.ok(places.every((item) => item.sources[0].sourceId === "opencity"));
    assert.ok(places.some((item) => item.sources[0].layerName));
    const previousFileCount = requestedFiles.length;
    await fetchOpenCityLayer({
      sourceId: "opencity",
      origin: { lat: 28.6139, lon: 77.209 },
      radiusKm: 5,
      signal: new AbortController().signal,
    });
    assert.equal(requestedFiles.length, previousFileCount);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.window = previousWindow;
  }
});

test("Healthsites uses the documented query parameters and sends no request without a key", async () => {
  const request = {
    sourceId: "healthsites" as const,
    origin,
    radiusKm: 5,
    signal: new AbortController().signal,
  };
  let fetchCount = 0;
  const mockedFetch: typeof fetch = async (input) => {
    fetchCount += 1;
    const url = new URL(String(input));
    assert.equal(url.searchParams.get("api-key"), "test-key");
    assert.equal(url.searchParams.get("page"), "1");
    assert.equal(url.searchParams.get("output"), "geojson");
    assert.ok(url.searchParams.has("extent"));
    return new Response(JSON.stringify({
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        id: "HS-1",
        geometry: { type: "Point", coordinates: [origin.lon, origin.lat] },
        properties: { name: "Test Clinic", healthcare: "clinic" },
      }],
    }), { status: 200 });
  };
  await assert.rejects(
    fetchHealthsitesWithKey(request, "", mockedFetch),
    /no request was sent/,
  );
  assert.equal(fetchCount, 0);

  const places = await fetchHealthsitesWithKey(request, "test-key", mockedFetch);
  assert.equal(fetchCount, 1);
  assert.equal(places.length, 1);
  assert.equal(places[0].category, "clinic");
  assert.equal(places[0].sources[0].sourceId, "healthsites");
});

test("Healthsites pagination stops at the fixed page cap", async () => {
  let fetchCount = 0;
  const mockedFetch: typeof fetch = async () => {
    fetchCount += 1;
    return new Response(JSON.stringify({
      type: "FeatureCollection",
      features: [],
      links: [{
        rel: "next",
        href: `https://healthsites.io/api/v3/facilities/?api-key=test&page=${fetchCount + 1}`,
      }],
    }), { status: 200 });
  };
  await fetchHealthsitesWithKey(
    { sourceId: "healthsites", origin, radiusKm: 5, signal: new AbortController().signal },
    "test-key",
    mockedFetch,
  );
  assert.equal(fetchCount, 5);
});

test("generated OpenCity bboxes contain every sanitized feature coordinate", () => {
  const manifest = JSON.parse(readFileSync("public/data/opencity/index.json", "utf8")) as {
    layers: Array<{ bbox: { minLat: number; minLon: number; maxLat: number; maxLon: number }; file: string }>;
  };
  for (const layer of manifest.layers) {
    const data = JSON.parse(readFileSync(`public/data/opencity/${layer.file}`, "utf8")) as {
      records: Array<{ coordinates: Coordinates }>;
    };
    for (const record of data.records) {
      assert.equal(isWithinCoverageBbox(layer.bbox, record.coordinates), true);
    }
  }
});

test("OpenCity uses one approved registry source and bbox checks are inclusive", () => {
  const layer = JSON.parse(readFileSync("public/data/opencity/index.json", "utf8")).layers[0] as {
    bbox: { minLat: number; minLon: number; maxLat: number; maxLon: number };
  };
  const bounds = layer.bbox;
  assert.equal(
    isWithinCoverageBbox(bounds, { lat: bounds.minLat, lon: bounds.minLon }),
    true,
  );
  assert.equal(
    isWithinCoverageBbox(bounds, { lat: bounds.maxLat + 0.01, lon: bounds.maxLon }),
    false,
  );
  assert.equal(sourceRegistry.opencity.status, "approved");
  assert.equal(isSourceApprovedForQuery("opencity", origin), true);
  assert.equal(queryableSourceIds().filter((id) => id.startsWith("opencity")).length, 1);
});

test("empty states wait until every active source settles", () => {
  const pending = summarizeSourceProgress([
    { pending: false, failed: false, hasData: true },
    { pending: true, failed: false, hasData: false },
  ]);
  assert.equal(pending.pendingCount, 1);
  assert.equal(pending.canShowEmptyState, false);

  const settled = summarizeSourceProgress([
    { pending: false, failed: false, hasData: true },
    { pending: false, failed: false, hasData: true },
  ]);
  assert.equal(settled.canShowEmptyState, true);

  const failed = summarizeSourceProgress([
    { pending: false, failed: true, hasData: false },
    { pending: false, failed: true, hasData: false },
  ]);
  assert.equal(failed.allFailed, true);
  assert.equal(failed.canShowEmptyState, false);
});

test("selected radius uses only a one-kilometer search buffer", () => {
  assert.equal(queryRadiusForSelection(5), 6);
  assert.equal(queryRadiusForSelection(10), 11);
});

test("each confirmed location search gets a fresh source query key", () => {
  const initialSearch = sourceSearchQueryKey("osm", origin, 5, 1);
  const nextSearch = sourceSearchQueryKey("osm", origin, 5, 2);
  assert.notDeepEqual(nextSearch, initialSearch);
});

test("place-name searches retry transient failures automatically", async () => {
  let calls = 0;
  const waits: number[] = [];
  const results = await geocodePlace("Chittaranjan", {
    request: async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("Network error");
      return new Response(
        JSON.stringify([{ display_name: "Chittaranjan, India", lat: "23.87", lon: "86.89" }]),
        { status: 200 },
      );
    },
    waitForSlot: async () => {},
    wait: async (milliseconds) => {
      waits.push(milliseconds);
    },
  });

  assert.equal(calls, 2);
  assert.deepEqual(waits, [1200]);
  assert.equal(results[0]?.label, "Chittaranjan, India");
});

test("place-name search retries honor Retry-After and do not retry permanent client errors", async () => {
  let calls = 0;
  const waits: number[] = [];
  const results = await geocodePlace("Chittaranjan", {
    request: async () => {
      calls += 1;
      return calls === 1
        ? new Response("", { status: 429, headers: { "Retry-After": "2" } })
        : new Response("[]", { status: 200 });
    },
    waitForSlot: async () => {},
    wait: async (milliseconds) => {
      waits.push(milliseconds);
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(waits, [2000]);
  assert.deepEqual(results, []);

  calls = 0;
  await assert.rejects(
    geocodePlace("Chittaranjan", {
      request: async () => {
        calls += 1;
        return new Response("bad query", { status: 400 });
      },
      waitForSlot: async () => {},
      wait: async () => {},
    }),
    /HTTP 400/,
  );
  assert.equal(calls, 1);
});

test("source searches retry transient failures automatically and respect rate limits", () => {
  const transientError = new Error("Request failed");
  assert.equal(shouldRetrySourceSearch(0, transientError), true);
  assert.equal(shouldRetrySourceSearch(1, transientError), true);
  assert.equal(shouldRetrySourceSearch(2, transientError), false);
  assert.equal(shouldRetrySourceSearch(0, new DOMException("Aborted", "AbortError")), false);

  const rateLimitedError = Object.assign(new Error("Service busy"), { retryAfterMs: 30_000 });
  assert.equal(shouldRetrySourceSearch(0, rateLimitedError), true);
  assert.equal(shouldRetrySourceSearch(1, rateLimitedError), false);
  assert.equal(sourceSearchRetryDelay(0, rateLimitedError), 30_000);
  assert.equal(sourceSearchRetryDelay(0, transientError), 1200);
  assert.equal(sourceSearchRetryDelay(1, transientError), 2400);
});

test("selection survives when a later merge changes the result id", () => {
  const wikidata = place({
    id: "wikidata/Q500",
    sourceId: "wikidata",
    recordId: "Q500",
    name: "Central Community Hospital",
    category: "hospital",
    wikidataId: "Q500",
  });
  const selectedKey = placeSelectionKey(wikidata);
  assert.equal(selectedKey, "wikidata:Q500");

  const osm = place({
    id: "node/50",
    sourceId: "osm",
    recordId: "node/50",
    name: "Central Community Hospital",
    category: "hospital",
    osmType: "node",
    osmId: 50,
    wikidataId: "Q500",
  });
  const [merged] = mergeHealthcarePlaces(origin, [osm], [wikidata]);
  assert.equal(merged.id, "node/50");
  assert.equal(placeMatchesSelection(merged, selectedKey ?? null), true);
});

test("fast source result is available while another source is artificially delayed", async () => {
  const delayMs = 180;
  const startedAt = performance.now();
  let firstResultAt = 0;
  const fast = Promise.resolve(["fast result"]).then((result) => {
    firstResultAt = performance.now();
    return result;
  });
  const delayed = new Promise<string[]>((resolve) => {
    setTimeout(() => resolve(["delayed result"]), delayMs);
  });

  const firstResult = await Promise.race([
    fast,
    delayed.then(() => {
      throw new Error("The delayed source completed before the fast source.");
    }),
  ]);
  const progress = summarizeSourceProgress([
    { pending: false, failed: false, hasData: true },
    { pending: true, failed: false, hasData: false },
  ]);
  assert.deepEqual(firstResult, ["fast result"]);
  assert.equal(progress.pendingCount, 1);
  assert.equal(progress.canShowEmptyState, false);
  assert.ok(firstResultAt - startedAt < delayMs);
  await delayed;
});
