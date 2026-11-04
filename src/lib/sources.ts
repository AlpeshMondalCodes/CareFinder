import type { Coordinates, HealthcarePlace, LocationCandidate } from "./places";
import {
  isSourceApprovedForQuery,
  sourceDescriptor,
  type SourceId,
} from "./sourceRegistry.ts";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
let lastGeocodeAt = 0;

type NominatimResult = {
  display_name: string;
  lat: string;
  lon: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNominatimResult(value: unknown): value is NominatimResult {
  return (
    isRecord(value) &&
    typeof value.display_name === "string" &&
    typeof value.lat === "string" &&
    typeof value.lon === "string"
  );
}

async function waitForGeocoderSlot(): Promise<void> {
  const waitMs = Math.max(0, 1100 - (Date.now() - lastGeocodeAt));
  if (waitMs > 0) {
    await new Promise((resolve) => window.setTimeout(resolve, waitMs));
  }
  lastGeocodeAt = Date.now();
}

export async function geocodePlace(query: string): Promise<LocationCandidate[]> {
  if (sourceDescriptor("nominatim").status !== "approved") {
    throw new Error("Place-name search is disabled by the source registry.");
  }
  await waitForGeocoderSlot();
  const url = new URL(NOMINATIM_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "4");
  url.searchParams.set("countrycodes", "in");
  url.searchParams.set("addressdetails", "0");

  try {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      throw new Error(
        response.status === 429
          ? "The place search is temporarily rate-limited. Please wait before trying again."
          : `Place search failed (HTTP ${response.status}). Please try again later.`,
      );
    }

    const results: unknown = await response.json();
    if (!Array.isArray(results) || !results.every(isNominatimResult)) {
      throw new Error("The place search service returned an unexpected response.");
    }

    return results.flatMap((result) => {
      const lat = Number(result.lat);
      const lon = Number(result.lon);
      return Number.isFinite(lat) && Number.isFinite(lon)
        ? [{ label: result.display_name, coordinates: { lat, lon } }]
        : [];
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        "Could not reach the place search service. It may be unavailable or block this connection; please retry later.",
      );
    }
    throw error;
  }
}

export async function fetchHealthcareSource(
  sourceId: SourceId,
  origin: Coordinates,
  radiusKm: number,
  querySignal: AbortSignal,
): Promise<HealthcarePlace[]> {
  if (!isSourceApprovedForQuery(sourceId, origin)) {
    throw new Error(
      `The ${sourceDescriptor(sourceId).name} source is not enabled for this location.`,
    );
  }
  const descriptor = sourceDescriptor(sourceId);
  if (!descriptor.adapter) {
    throw new Error(`The ${descriptor.name} source has no configured adapter.`);
  }

  const controller = new AbortController();
  const timeoutTriggered = { value: false };
  const abortFromQuery = () => controller.abort(querySignal.reason);
  if (querySignal.aborted) abortFromQuery();
  else querySignal.addEventListener("abort", abortFromQuery, { once: true });

  const timeout = window.setTimeout(() => {
    timeoutTriggered.value = true;
    controller.abort(new DOMException("Source request timed out.", "TimeoutError"));
  }, descriptor.timeoutMs ?? 25_000);

  try {
    const adapter = await descriptor.adapter();
    return await adapter({ sourceId, origin, radiusKm, signal: controller.signal });
  } catch (error) {
    if (timeoutTriggered.value) {
      throw new Error(`${descriptor.name} search took too long. Please retry in a moment.`);
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
    querySignal.removeEventListener("abort", abortFromQuery);
  }
}
