import {
  distanceBetween,
  type Coordinates,
  type HealthcarePlace,
  type PlaceCategory,
  type SourceRecord,
} from "../places.ts";
import type { SourceRequest } from "./types.ts";

const HEALTHSITES_URL = "https://healthsites.io/api/v3/facilities/";
const MAX_PAGES = 5;

type GeoJsonFeature = {
  id?: string | number;
  type?: unknown;
  geometry?: { type?: unknown; coordinates?: unknown } | null;
  properties?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function coordinatesFrom(value: unknown): Coordinates | undefined {
  if (
    Array.isArray(value) &&
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  ) {
    return { lon: value[0], lat: value[1] };
  }
  return undefined;
}

function parseFeatureCollection(value: unknown): { features: GeoJsonFeature[]; next?: string } {
  if (!isRecord(value) || value.type !== "FeatureCollection" || !Array.isArray(value.features)) {
    throw new Error("Healthsites returned an unexpected GeoJSON response.");
  }
  const links = Array.isArray(value.links) ? value.links : [];
  const next = links.find(
    (link) => isRecord(link) && link.rel === "next" && typeof link.href === "string",
  );
  return {
    features: value.features.filter((feature): feature is GeoJsonFeature => isRecord(feature)),
    ...(isRecord(next) && typeof next.href === "string" ? { next: next.href } : {}),
  };
}

function featurePlace(
  feature: GeoJsonFeature,
  origin: Coordinates,
  radiusKm: number,
): HealthcarePlace | undefined {
  if (!feature.geometry || feature.geometry.type !== "Point") return undefined;
  const coordinates = coordinatesFrom(feature.geometry.coordinates);
  if (!coordinates) return undefined;
  const properties = isRecord(feature.properties) ? feature.properties : {};
  const name = typeof properties.name === "string" ? properties.name.trim() : "";
  if (!name) return undefined;
  const distanceKm = distanceBetween(origin, coordinates);
  if (distanceKm > radiusKm) return undefined;

  const id = String(feature.id ?? properties.uuid ?? properties.id ?? "");
  if (!id) return undefined;
  const categoryHint = [
    properties.category,
    properties.amenity,
    properties.healthcare,
    properties.facility_type,
  ]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLowerCase();
  const category: PlaceCategory = /\bhospital\b/.test(categoryHint)
    ? "hospital"
    : /\b(clinic|health.?cent(re|er)|dispensary)\b/.test(categoryHint)
      ? "clinic"
      : "other";
  const source: SourceRecord = {
    sourceId: "healthsites",
    recordId: id,
    url: typeof properties.url === "string" && /^https?:\/\//i.test(properties.url)
      ? properties.url
      : HEALTHSITES_URL,
  };
  const address = typeof properties.address === "string" ? properties.address.trim() : undefined;
  const phone = typeof properties.phone === "string" ? properties.phone.trim() : undefined;
  const website =
    typeof properties.website === "string" && /^https?:\/\//i.test(properties.website)
      ? properties.website
      : undefined;

  return {
    id: `healthsites/${id}`,
    name,
    category,
    categoryLabel: category === "hospital" ? "Hospital" : category === "clinic" ? "Clinic" : "Healthcare place",
    coordinates,
    approximate: false,
    distanceKm,
    specialties: [],
    ...(address ? { address } : {}),
    ...(phone ? { phone } : {}),
    ...(website ? { website } : {}),
    sources: [source],
    fieldProvenance: {
      name: source,
      category: source,
      coordinates: source,
      ...(address ? { address: source } : {}),
      ...(phone ? { phone: source } : {}),
      ...(website ? { website: source } : {}),
    },
  };
}

function extentFor(origin: Coordinates, radiusKm: number): string {
  const latitudeDelta = radiusKm / 110.574;
  const longitudeDelta = radiusKm / Math.max(1, 111.32 * Math.cos((origin.lat * Math.PI) / 180));
  const west = Math.max(-180, origin.lon - longitudeDelta);
  const east = Math.min(180, origin.lon + longitudeDelta);
  const south = Math.max(-90, origin.lat - latitudeDelta);
  const north = Math.min(90, origin.lat + latitudeDelta);
  return `${west},${south},${east},${north}`;
}

export async function fetchHealthsitesWithKey(
  request: SourceRequest,
  apiKey: string,
  requestFetch: typeof fetch = fetch,
): Promise<HealthcarePlace[]> {
  if (!apiKey.trim()) throw new Error("Healthsites requires an API key; no request was sent.");

  const collected = new Map<string, HealthcarePlace>();
  const extent = extentFor(request.origin, request.radiusKm);
  let nextUrl: string | undefined;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = nextUrl ? new URL(nextUrl) : new URL(HEALTHSITES_URL);
    if (!nextUrl) {
      url.searchParams.set("api-key", apiKey);
      url.searchParams.set("page", String(page));
      url.searchParams.set("extent", extent);
      url.searchParams.set("output", "geojson");
    }

    let response: Response;
    try {
      response = await requestFetch(url, {
        headers: { Accept: "application/geo+json, application/json" },
        signal: request.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      if (error instanceof TypeError) {
        throw new Error("Could not reach Healthsites; the API may be unavailable or block browser access.");
      }
      throw error;
    }
    if (!response.ok) {
      throw new Error(
        response.status === 429
          ? "Healthsites is temporarily rate-limited. Please wait before retrying."
          : `Healthsites search failed (HTTP ${response.status}).`,
      );
    }
    const parsed = parseFeatureCollection(await response.json());
    for (const feature of parsed.features) {
      const place = featurePlace(feature, request.origin, request.radiusKm);
      if (place) collected.set(place.sources[0].recordId, place);
    }
    nextUrl = parsed.next;
    if (!nextUrl) break;
  }
  return Array.from(collected.values()).sort((a, b) => a.distanceKm - b.distanceKm);
}

export async function fetchHealthsites(request: SourceRequest): Promise<HealthcarePlace[]> {
  const apiKey =
    typeof import.meta.env === "undefined"
      ? ""
      : import.meta.env.VITE_HEALTHSITES_API_KEY || "";
  return fetchHealthsitesWithKey(request, apiKey);
}
