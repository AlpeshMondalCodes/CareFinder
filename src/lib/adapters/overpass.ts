import {
  normalizeOverpassResults,
  type Coordinates,
  type HealthcarePlace,
  type OverpassElement,
} from "../places.ts";
import { sourceDescriptor } from "../sourceRegistry.ts";
import {
  isCacheableResponseSize,
  localResponseCache,
  MIN_CACHEABLE_RESPONSE_ELEMENTS,
  type LocalResponseCache,
} from "../localResponseCache.ts";
import type { SourceRequest } from "./types.ts";

const OVERPASS_OVERRIDE =
  typeof import.meta.env === "undefined"
    ? undefined
    : import.meta.env.VITE_OVERPASS_URL || undefined;
let rateLimitedUntil = 0;

type OverpassEndpoint = {
  url: string;
  policyUrl: string;
  corsVerifiedAt: string | null;
};

type BundledDelhiCache = {
  version: 1;
  retrievedAt: string;
  origin: Coordinates;
  radiusKm: 6;
  license: "ODbL-1.0";
  attribution: "© OpenStreetMap contributors";
  elements: unknown[];
};

const DELHI_CACHE_ORIGIN: Coordinates = { lat: 28.6139, lon: 77.209 };
const DELHI_CACHE_RADIUS_KM = 6;
const DELHI_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const DELHI_CACHE_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

function busyMessage(retryAfterMs: number): string {
  const wait = ` Retry in about ${Math.ceil(retryAfterMs / 1000)} seconds.`;
  return `The public map-data service is busy. Please wait before retrying.${wait}`;
}

function busyError(retryAfterMs: number): Error & { retryAfterMs: number } {
  const delay = Math.max(1000, Math.ceil(retryAfterMs));
  return Object.assign(new Error(busyMessage(delay)), { retryAfterMs: delay });
}

function retryAfterMilliseconds(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

function requestFailure(error: unknown): boolean {
  return error instanceof TypeError;
}

export async function fetchOverpassResponse(
  endpoints: OverpassEndpoint[],
  query: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<Response> {
  const blockedFor = rateLimitedUntil - Date.now();
  if (blockedFor > 0) throw busyError(blockedFor);

  let lastError: unknown;
  for (const endpoint of endpoints) {
    // Overpass gateways occasionally answer with a transient HTTP 502. Retry
    // that same endpoint immediately once before failing over or reporting.
    for (let attempt = 0; attempt <= 1; attempt += 1) {
      try {
        const response = await request(endpoint.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            Accept: "application/json",
          },
          body: `data=${encodeURIComponent(query)}`,
          signal,
        });
        if (response.ok) return response;
        if (response.status === 429) {
          const retryAfter = retryAfterMilliseconds(response.headers.get("Retry-After"));
          const delay = retryAfter ?? 30_000;
          rateLimitedUntil = Date.now() + delay;
          throw busyError(delay);
        }
        if (response.status === 502 && attempt === 0) {
          continue;
        }
        if (![502, 503, 504].includes(response.status)) {
          throw new Error(`Nearby search failed (HTTP ${response.status}). Please try again later.`);
        }
        lastError = new Error(`Nearby search failed (HTTP ${response.status}).`);
        break;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") throw error;
        if (error instanceof Error && error.message.startsWith("The public map-data service is busy.")) {
          throw error;
        }
        if (error instanceof Error && !requestFailure(error)) throw error;
        lastError = error;
        break;
      }
    }
  }

  if (lastError instanceof TypeError) {
    throw new Error(
      "Could not reach the public map-data service. It may be unavailable or block this connection; please retry.",
    );
  }
  if (lastError instanceof Error) {
    throw new Error(`${lastError.message} All verified Overpass endpoints failed.`);
  }
  throw new Error("All verified Overpass endpoints failed.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCoordinates(value: unknown): value is Coordinates {
  return (
    isRecord(value) &&
    typeof value.lat === "number" &&
    typeof value.lon === "number"
  );
}

function parseElements(value: unknown): OverpassElement[] {
  if (!isRecord(value) || !Array.isArray(value.elements)) {
    throw new Error("The map-data service returned an unexpected response.");
  }

  return value.elements.flatMap((candidate): OverpassElement[] => {
    if (
      !isRecord(candidate) ||
      (candidate.type !== "node" && candidate.type !== "way" && candidate.type !== "relation") ||
      typeof candidate.id !== "number"
    ) {
      return [];
    }

    let tags: Record<string, string> | undefined;
    if (isRecord(candidate.tags)) {
      const entries = Object.entries(candidate.tags);
      const values: Record<string, string> = {};
      let allTagsAreStrings = true;
      for (const [key, tagValue] of entries) {
        if (typeof tagValue !== "string") {
          allTagsAreStrings = false;
          break;
        }
        values[key] = tagValue;
      }
      if (allTagsAreStrings) {
        tags = values;
      }
    }

    return [
      {
        type: candidate.type,
        id: candidate.id,
        ...(typeof candidate.lat === "number" ? { lat: candidate.lat } : {}),
        ...(typeof candidate.lon === "number" ? { lon: candidate.lon } : {}),
        ...(isCoordinates(candidate.center) ? { center: candidate.center } : {}),
        ...(tags ? { tags } : {}),
      },
    ];
  });
}

function parseResponseText(body: string, origin: Coordinates): {
  elementCount: number;
  places: HealthcarePlace[];
} {
  const data: unknown = JSON.parse(body);
  const elements = parseElements(data);
  return {
    elementCount: elements.length,
    places: normalizeOverpassResults(elements, origin),
  };
}

function isBundledDelhiCache(value: unknown): value is BundledDelhiCache {
  if (!isRecord(value) || !isCoordinates(value.origin)) return false;
  const retrievedAt = typeof value.retrievedAt === "string" ? Date.parse(value.retrievedAt) : NaN;
  const cacheAge = Date.now() - retrievedAt;
  return (
    value.version === 1 &&
    Number.isFinite(retrievedAt) &&
    cacheAge >= -DELHI_CACHE_MAX_FUTURE_SKEW_MS &&
    cacheAge < DELHI_CACHE_MAX_AGE_MS &&
    value.origin.lat === DELHI_CACHE_ORIGIN.lat &&
    value.origin.lon === DELHI_CACHE_ORIGIN.lon &&
    value.radiusKm === DELHI_CACHE_RADIUS_KM &&
    value.license === "ODbL-1.0" &&
    value.attribution === "© OpenStreetMap contributors" &&
    Array.isArray(value.elements)
  );
}

export async function fetchBundledDelhiPlaces(
  origin: Coordinates,
  radiusKm: number,
  options: { request?: typeof fetch; signal?: AbortSignal } = {},
): Promise<HealthcarePlace[] | undefined> {
  if (
    origin.lat !== DELHI_CACHE_ORIGIN.lat ||
    origin.lon !== DELHI_CACHE_ORIGIN.lon ||
    radiusKm > DELHI_CACHE_RADIUS_KM ||
    typeof window === "undefined"
  ) {
    return undefined;
  }

  const request = options.request ?? fetch;
  try {
    const basePath = typeof import.meta.env === "undefined" ? "./" : import.meta.env.BASE_URL;
    const url = new URL(`${basePath}data/osm/delhi.json`, window.location.href);
    if (url.origin !== window.location.origin) {
      throw new Error("The bundled Delhi cache must be loaded from the application origin.");
    }
    const response = await request(url, {
      headers: { Accept: "application/json" },
      signal: options.signal,
    });
    if (!response.ok) {
      throw new Error(`Bundled Delhi OpenStreetMap cache failed to load (HTTP ${response.status}).`);
    }
    const value: unknown = await response.json();
    if (!isBundledDelhiCache(value)) {
      throw new Error("Bundled Delhi OpenStreetMap cache has invalid metadata.");
    }
    const parsedResponse = parseResponseText(JSON.stringify({ elements: value.elements }), origin);
    if (
      parsedResponse.elementCount < MIN_CACHEABLE_RESPONSE_ELEMENTS ||
      parsedResponse.places.length === 0 ||
      parsedResponse.places.some((place) => place.distanceKm > DELHI_CACHE_RADIUS_KM)
    ) {
      throw new Error("Bundled Delhi OpenStreetMap cache failed its location or feature-count checks.");
    }
    return parsedResponse.places.filter((place) => place.distanceKm <= radiusKm);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    console.warn("Bundled Delhi OpenStreetMap cache is unavailable; using Overpass.", error);
    return undefined;
  }
}

export async function fetchOverpassPlaces(
  endpoints: OverpassEndpoint[],
  query: string,
  origin: Coordinates,
  signal: AbortSignal,
  options: {
    request?: typeof fetch;
    cache?: LocalResponseCache;
  } = {},
): Promise<HealthcarePlace[]> {
  const cache = options.cache ?? localResponseCache;
  const request = options.request ?? fetch;
  const cacheKey = `overpass:v1:${query}`;
  let cachedBody: string | undefined;

  try {
    cachedBody = await cache.get(cacheKey);
  } catch (error) {
    console.warn("Could not read the local OpenStreetMap response cache.", error);
  }

  if (cachedBody !== undefined) {
    let cachedResponse: ReturnType<typeof parseResponseText> | undefined;
    try {
      cachedResponse = parseResponseText(cachedBody, origin);
    } catch (error) {
      console.warn("Discarding an invalid cached OpenStreetMap response.", error);
      try {
        await cache.delete(cacheKey);
      } catch (deleteError) {
        console.warn("Could not remove the invalid local OpenStreetMap response.", deleteError);
      }
    }
    if (
      cachedResponse &&
      cachedResponse.elementCount >= MIN_CACHEABLE_RESPONSE_ELEMENTS
    ) {
      return cachedResponse.places;
    }
    if (cachedResponse) {
      try {
        await cache.delete(cacheKey);
      } catch (error) {
        console.warn("Could not remove an undersized local OpenStreetMap response.", error);
      }
    }
  }

  const response = await fetchOverpassResponse(endpoints, query, signal, request);
  const body = await response.text();
  const parsedResponse = parseResponseText(body, origin);
  if (
    parsedResponse.elementCount >= MIN_CACHEABLE_RESPONSE_ELEMENTS &&
    isCacheableResponseSize(new Blob([body]).size)
  ) {
    try {
      await cache.put(cacheKey, body);
    } catch (error) {
      console.warn("Could not save the local OpenStreetMap response cache.", error);
    }
  }
  return parsedResponse.places;
}

export async function fetchOverpass({
  origin,
  radiusKm,
  signal,
}: SourceRequest) {
  const radiusMeters = Math.round(radiusKm * 1000);
  const query = `
[out:json][timeout:20];
(
nwr(around:${radiusMeters},${origin.lat},${origin.lon})["healthcare"];
nwr(around:${radiusMeters},${origin.lat},${origin.lon})["amenity"~"^(hospital|clinic|doctors|dentist)$"];
nwr(around:${radiusMeters},${origin.lat},${origin.lon})["healthcare:speciality"];
nwr(around:${radiusMeters},${origin.lat},${origin.lon})["healthcare:specialty"];
);
out center tags;
`;

  try {
    const descriptor = sourceDescriptor("osm");
    const bundledPlaces = await fetchBundledDelhiPlaces(origin, radiusKm, { signal });
    if (bundledPlaces !== undefined) return bundledPlaces;
    const registeredEndpoints = descriptor.endpoints ?? [];
    const overrideIsVerified = registeredEndpoints.some(
      (endpoint) => endpoint.url === OVERPASS_OVERRIDE,
    );
    const endpoints = OVERPASS_OVERRIDE && !overrideIsVerified
      ? [{ url: OVERPASS_OVERRIDE, policyUrl: descriptor.policyUrl, corsVerifiedAt: null }]
      : OVERPASS_OVERRIDE
        ? [
            ...registeredEndpoints.filter((endpoint) => endpoint.url === OVERPASS_OVERRIDE),
            ...registeredEndpoints.filter((endpoint) => endpoint.url !== OVERPASS_OVERRIDE),
          ]
        : registeredEndpoints;
    return await fetchOverpassPlaces(endpoints, query, origin, signal);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    if (error instanceof SyntaxError) {
      throw new Error("The map-data service returned an unreadable response.");
    }
    if (error instanceof TypeError) {
      throw new Error(
        "Could not reach the public map-data service. It may be unavailable or block this connection; please retry later.",
      );
    }
    throw error;
  }
}
