import {
  distanceBetween,
  type Coordinates,
  type HealthcarePlace,
  type SourceRecord,
} from "../places.ts";
import type { SourceRequest } from "./types.ts";

const WIKIDATA_QUERY_URL = "https://query.wikidata.org/sparql";

type WikidataBinding = {
  item?: { value?: string };
  itemLabel?: { value?: string };
  coord?: { value?: string };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function retryAfterMilliseconds(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

function bindingFrom(value: Record<string, unknown>): WikidataBinding {
  const item = isRecord(value.item) && typeof value.item.value === "string"
    ? { value: value.item.value }
    : undefined;
  const itemLabel =
    isRecord(value.itemLabel) && typeof value.itemLabel.value === "string"
      ? { value: value.itemLabel.value }
      : undefined;
  const coord = isRecord(value.coord) && typeof value.coord.value === "string"
    ? { value: value.coord.value }
    : undefined;
  return { item, itemLabel, coord };
}

function parseHospitals(value: unknown, origin: Coordinates): HealthcarePlace[] {
  if (!isRecord(value) || !isRecord(value.results) || !Array.isArray(value.results.bindings)) {
    throw new Error("Wikidata returned an unexpected response.");
  }

  const places = new Map<string, HealthcarePlace>();
  for (const candidate of value.results.bindings) {
    if (!isRecord(candidate)) continue;
    const binding = bindingFrom(candidate);
    const itemUrl = binding.item?.value;
    const wikidataId = itemUrl?.match(/\/(Q\d+)$/)?.[1];
    const label = binding.itemLabel?.value?.trim();
    const point = binding.coord?.value?.match(
      /^Point\((-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)\)$/,
    );
    if (!wikidataId || !point) continue;

    const coordinates = { lon: Number(point[1]), lat: Number(point[2]) };
    if (!Number.isFinite(coordinates.lat) || !Number.isFinite(coordinates.lon)) continue;
    const id = `wikidata/${wikidataId}`;
    const source: SourceRecord = {
      sourceId: "wikidata",
      recordId: wikidataId,
      url: `https://www.wikidata.org/wiki/${wikidataId}`,
    };
    places.set(id, {
      id,
      name: label || "Hospital",
      category: "hospital",
      categoryLabel: "Hospital",
      coordinates,
      approximate: true,
      distanceKm: distanceBetween(origin, coordinates),
      specialties: [],
      wikidataId,
      sources: [source],
      fieldProvenance: {
        ...(label ? { name: source } : {}),
        category: source,
        coordinates: source,
      },
    });
  }
  return Array.from(places.values()).sort((a, b) => a.distanceKm - b.distanceKm);
}

export async function fetchWikidata({
  origin,
  radiusKm,
  signal,
}: SourceRequest, requestFetch: typeof fetch = fetch): Promise<HealthcarePlace[]> {
  const query = `
SELECT DISTINCT ?item ?itemLabel ?coord ?distance WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?coord.
    bd:serviceParam wikibase:center "Point(${origin.lon} ${origin.lat})"^^geo:wktLiteral.
    bd:serviceParam wikibase:radius "${radiusKm}".
    bd:serviceParam wikibase:distance ?distance.
  }
  ?item wdt:P31/wdt:P279* wd:Q16917.
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
ORDER BY ?distance
LIMIT 100
`;
  const url = new URL(WIKIDATA_QUERY_URL);
  url.searchParams.set("query", query);
  url.searchParams.set("format", "json");

  try {
    const response = await requestFetch(url, {
      headers: { Accept: "application/sparql-results+json" },
      signal,
    });
    if (!response.ok) {
      if (response.status === 429) {
        const retryAfterMs = Math.max(
          1000,
          retryAfterMilliseconds(response.headers.get("Retry-After")) ?? 30_000,
        );
        throw Object.assign(
          new Error(`Wikidata is temporarily rate-limited. Retrying in about ${Math.ceil(retryAfterMs / 1000)} seconds.`),
          { retryAfterMs },
        );
      }
      throw new Error(`Wikidata search failed (HTTP ${response.status}).`);
    }

    const data: unknown = await response.json();
    return parseHospitals(data, origin);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    if (error instanceof SyntaxError) throw new Error("Wikidata returned an unreadable response.");
    if (error instanceof TypeError) {
      throw new Error(
        "Could not reach Wikidata. The query service may be unavailable or block this connection.",
      );
    }
    throw error;
  }
}
