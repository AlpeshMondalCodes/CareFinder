import {
  normalizeOverpassResults,
  type Coordinates,
  type OverpassElement,
} from "../places.ts";
import { sourceDescriptor } from "../sourceRegistry.ts";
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

function busyMessage(retryAfterMs?: number): string {
  const wait = retryAfterMs ? ` Retry in about ${Math.ceil(retryAfterMs / 1000)} seconds.` : "";
  return `The public map-data service is busy. Please wait before retrying.${wait}`;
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
  if (blockedFor > 0) throw new Error(busyMessage(blockedFor));

  let lastError: unknown;
  for (const endpoint of endpoints) {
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
        rateLimitedUntil = Date.now() + (retryAfter ?? 30_000);
        throw new Error(busyMessage(retryAfter));
      }
      if (![502, 503, 504].includes(response.status)) {
        throw new Error(`Nearby search failed (HTTP ${response.status}). Please try again later.`);
      }
      lastError = new Error(`Nearby search failed (HTTP ${response.status}).`);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      if (error instanceof Error && error.message.startsWith("The public map-data service is busy.")) {
        throw error;
      }
      if (error instanceof Error && !requestFailure(error)) throw error;
      lastError = error;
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
nwr(around:${radiusMeters},${origin.lat},${origin.lon})["amenity"~"^(hospital|clinic|doctors)$"];
);
out center tags;
`;

  try {
    const descriptor = sourceDescriptor("osm");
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
    const response = await fetchOverpassResponse(endpoints, query, signal);
    const data: unknown = await response.json();
    return normalizeOverpassResults(parseElements(data), origin);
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
