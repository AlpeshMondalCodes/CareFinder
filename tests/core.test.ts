import assert from "node:assert/strict";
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
import { fetchOverpassResponse } from "../src/lib/adapters/overpass.ts";
import { fetchOpenCityLayer } from "../src/lib/adapters/openCityStatic.ts";
import {
  expandQueryRadius,
  recommendSearchRadius,
  shouldRetrySourceSearch,
  sourceSearchQueryKey,
  summarizeSourceProgress,
} from "../src/lib/searchProgress.ts";
import { fetchHealthcareSource } from "../src/lib/sources.ts";
import {
  isSourceApprovedForQuery,
  isWithinCoverageBbox,
  queryableSourceIds,
  sourceRegistry,
  type SourceId,
} from "../src/lib/sourceRegistry.ts";

const origin: Coordinates = { lat: 12.9716, lon: 77.5946 };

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
}): HealthcarePlace {
  const source: SourceRecord = {
    sourceId,
    recordId,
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
    sourceId: "opencityBengaluruUphc",
    recordId: "clinic-4",
    name: "St Marys Community Clinic",
    coordinates: { lat: origin.lat + 0.00005, lon: origin.lon },
    phone: "080-987654",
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
    sourceId: "opencityBengaluruUphc",
    recordId: "42",
    name: "St Marys Clinic",
    ward: "Ward 2",
  });

  assert.equal(mergeHealthcarePlaces(origin, [first, differentIdentifier]).length, 2);
  assert.equal(mergeHealthcarePlaces(origin, [first, differentWard]).length, 2);
});

test("disabled sources never invoke a fetch and are absent from queryable sources", async () => {
  const originalFetch = globalThis.fetch;
  const disabledIds = ["opencityBengaluruUphc", "opencityKarnatakaTb"] as const;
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

test("OpenCity normalization keeps administrative wards separate and expands abbreviations", async () => {
  const previousFetch = globalThis.fetch;
  const descriptor = sourceRegistry.opencityBengaluruUphc;
  const previousEndpoint = descriptor.endpoint;
  const previousStaticLayer = descriptor.staticLayer;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        id: "facility-1",
        geometry: { type: "Point", coordinates: [origin.lon, origin.lat] },
        properties: {
          name: "UPHC Jayanagar",
          type: "UPHC",
          ward: "Ward 7",
          staff_mobile: "9999999999",
        },
      }],
    }), { status: 200, headers: { "Content-Type": "application/geo+json" } });
  descriptor.endpoint = "https://example.test/fixture.geojson";
  Reflect.set(descriptor, "staticLayer", { format: "geojson", defaultCategory: "clinic" });
  try {
    const [government] = await fetchOpenCityLayer({
      sourceId: "opencityBengaluruUphc",
      origin,
      radiusKm: 1,
      signal: new AbortController().signal,
    });
    assert.equal(government.category, "clinic");
    assert.equal(government.adminWard, "Ward 7");
    assert.equal(government.ward, undefined);
    assert.equal(government.phone, undefined);

    const osm = place({
      id: "node/600",
      sourceId: "osm",
      recordId: "node/600",
      name: "Urban Public Health Centre Jayanagar",
      osmType: "node",
      osmId: 600,
      ward: "Jayanagar Ward",
    });
    const [merged] = mergeHealthcarePlaces(origin, [osm], [government]);
    assert.equal(merged.sources.length, 2);
    assert.equal(merged.ward, "Jayanagar Ward");
    assert.equal(merged.adminWard, "Ward 7");
  } finally {
    globalThis.fetch = previousFetch;
    descriptor.endpoint = previousEndpoint;
    Reflect.set(descriptor, "staticLayer", previousStaticLayer);
  }
});

test("Karnataka TB KML mapping retains its resource ID and exposes TB as a specialty tag", async () => {
  const descriptor = sourceRegistry.opencityKarnatakaTb;
  const previousFetch = globalThis.fetch;
  const previousEndpoint = descriptor.endpoint;
  const previousStaticLayer = descriptor.staticLayer;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        geometry: { type: "Point", coordinates: [77.6, 12.9] },
        properties: {
          TBUName: "Tuberculosis Unit, Bengaluru",
          KGISTBUID: "17",
          DepartmentCode: "TU17",
        },
      }],
    }), { status: 200 });
  descriptor.endpoint = "https://example.test/tb-fixture.geojson";
  Reflect.set(descriptor, "staticLayer", {
    format: "geojson",
    defaultCategory: "other",
    specialtyLabel: "Tuberculosis services",
  });
  try {
    const [unit] = await fetchOpenCityLayer({
      sourceId: "opencityKarnatakaTb",
      origin: { lat: 12.9, lon: 77.6 },
      radiusKm: 1,
      signal: new AbortController().signal,
    });
    assert.equal(unit.name, "Tuberculosis Unit, Bengaluru");
    assert.equal(unit.category, "other");
    assert.deepEqual(unit.specialties, ["Tuberculosis services"]);
    assert.equal(unit.sources[0].recordId, "17");
    assert.equal(unit.fieldProvenance.specialties?.sourceId, "opencityKarnatakaTb");
    assert.equal(descriptor.status, "disabled");
    assert.equal(descriptor.queryable, false);
  } finally {
    globalThis.fetch = previousFetch;
    descriptor.endpoint = previousEndpoint;
    Reflect.set(descriptor, "staticLayer", previousStaticLayer);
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

test("verified OpenCity coverage boxes contain the fetched point extents", () => {
  const extents = [
    { sourceId: "opencityBengaluruUphc" as const, minLon: 77.47507, minLat: 12.857864, maxLon: 77.761837, maxLat: 13.123417 },
    { sourceId: "opencityMumbaiHospitals" as const, minLon: 72.82, minLat: 18.93, maxLon: 72.96, maxLat: 19.24 },
    { sourceId: "opencityChennaiUphc" as const, minLon: 80.1535, minLat: 12.8752287, maxLon: 80.319929, maxLat: 13.218101 },
    { sourceId: "opencityHyderabadHealthCentres" as const, minLon: 78.088495, minLat: 16.854777, maxLon: 78.8718, maxLat: 17.7679 },
  ];
  for (const extent of extents) {
    const bounds = sourceRegistry[extent.sourceId].coverageBbox;
    assert.ok(bounds);
    assert.equal(isWithinCoverageBbox(bounds, { lat: extent.minLat, lon: extent.minLon }), true);
    assert.equal(isWithinCoverageBbox(bounds, { lat: extent.maxLat, lon: extent.maxLon }), true);
  }
});

test("bbox coverage is inclusive and excludes points outside the source area", () => {
  const bounds = sourceRegistry.opencityBengaluruUphc.coverageBbox;
  assert.ok(bounds);
  assert.equal(
    isWithinCoverageBbox(bounds, { lat: bounds.minLat, lon: bounds.minLon }),
    true,
  );
  assert.equal(
    isWithinCoverageBbox(bounds, { lat: bounds.maxLat + 0.01, lon: bounds.maxLon }),
    false,
  );
  assert.equal(
    isSourceApprovedForQuery("opencityBengaluruUphc", origin),
    false,
  );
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

test("shrinking radius retains the query radius and does not request again", () => {
  const queryRadius = 5;
  const originalKey = sourceSearchQueryKey("osm", origin, queryRadius);
  const radiusAfterShrink = expandQueryRadius(queryRadius, 2);
  assert.equal(radiusAfterShrink, 5);
  assert.deepEqual(sourceSearchQueryKey("osm", origin, radiusAfterShrink), originalKey);
  assert.equal(expandQueryRadius(queryRadius, 10), 10);
});

test("radius recommendation picks the strongest nearby increase from fetched results", () => {
  const distances = [
    ...Array.from({ length: 100 }, (_, index) => 0.1 + index * 0.04),
    ...Array.from({ length: 500 }, (_, index) => 6.1 + index * 0.0018),
  ];
  assert.deepEqual(recommendSearchRadius(distances, 5, 7), {
    radiusKm: 7,
    currentCount: 100,
    suggestedCount: 600,
  });
  assert.equal(recommendSearchRadius(distances, 7, 7), null);
  assert.equal(recommendSearchRadius([1, 2, 3], 2, 3), null);
});

test("each confirmed location search gets a fresh source query key", () => {
  const initialSearch = sourceSearchQueryKey("osm", origin, 5, 1);
  const nextSearch = sourceSearchQueryKey("osm", origin, 5, 2);
  assert.notDeepEqual(nextSearch, initialSearch);
});

test("source searches retry once but never auto-retry a busy service response", () => {
  assert.equal(shouldRetrySourceSearch(0, "Request failed"), true);
  assert.equal(shouldRetrySourceSearch(1, "Request failed"), false);
  assert.equal(
    shouldRetrySourceSearch(0, "The public map-data service is busy. Retry later."),
    false,
  );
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
