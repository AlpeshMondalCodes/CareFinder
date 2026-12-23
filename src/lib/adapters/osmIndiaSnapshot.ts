import {
  distanceBetween,
  type Coordinates,
  type HealthcarePlace,
  type PlaceCategory,
  type SourceRecord,
} from "../places.ts";
import type { GeographicBounds } from "../sourceRegistry.ts";
import type { SourceRequest } from "./types.ts";

type DirectoryRecord = {
  id: string;
  name: string;
  category: PlaceCategory;
  coordinates: Coordinates;
  address?: string;
  phone?: string;
  website?: string;
  specialties?: string[];
  wikidataId?: string;
};

type DirectoryLayer = {
  id: string;
  name: string;
  state: string;
  district: string;
  bbox: GeographicBounds;
  file: string;
  count: number;
  retrievedAt: string;
};

type DirectoryManifest = {
  version: 2;
  retrievedAt: string;
  license: "ODbL-1.0";
  attribution: "© OpenStreetMap contributors";
  layers: DirectoryLayer[];
};

const manifestFetchTimeoutMs = 10_000;
const layerFetchTimeoutMs = 12_000;
const boundsToleranceKm = 0.01;
let manifestPromise: Promise<DirectoryManifest> | undefined;
const layerCache = new Map<string, Promise<DirectoryRecord[]>>();

const categoryLabels: Record<PlaceCategory, string> = {
  practice: "Doctor practice",
  clinic: "Clinic",
  hospital: "Hospital",
  other: "Healthcare place",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isBounds(value: unknown): value is GeographicBounds {
  if (!isRecord(value)) return false;
  return (
    typeof value.minLat === "number" &&
    typeof value.minLon === "number" &&
    typeof value.maxLat === "number" &&
    typeof value.maxLon === "number" &&
    Number.isFinite(value.minLat) &&
    Number.isFinite(value.minLon) &&
    Number.isFinite(value.maxLat) &&
    Number.isFinite(value.maxLon) &&
    value.minLat <= value.maxLat &&
    value.minLon <= value.maxLon
  );
}

export function isOsmIndiaLayerEligible(value: unknown): value is DirectoryLayer {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    isNonEmptyString(value.state) &&
    isNonEmptyString(value.district) &&
    isBounds(value.bbox) &&
    isNonEmptyString(value.file) &&
    value.file.startsWith("districts/") &&
    value.file.endsWith(".json") &&
    !value.file.includes("..") &&
    typeof value.count === "number" &&
    Number.isInteger(value.count) &&
    value.count >= 0 &&
    isNonEmptyString(value.retrievedAt)
  );
}

function isCoordinates(value: unknown): value is Coordinates {
  return (
    isRecord(value) &&
    typeof value.lat === "number" &&
    Number.isFinite(value.lat) &&
    typeof value.lon === "number" &&
    Number.isFinite(value.lon) &&
    value.lat >= 6 &&
    value.lat <= 37.2 &&
    value.lon >= 68 &&
    value.lon <= 97.5
  );
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
}

function isOsmObjectType(value: string): value is "node" | "way" | "relation" {
  return value === "node" || value === "way" || value === "relation";
}

function isDirectoryRecord(value: unknown): value is DirectoryRecord {
  if (!isRecord(value) || !isCoordinates(value.coordinates)) return false;
  const allowedKeys = new Set([
    "id",
    "name",
    "category",
    "coordinates",
    "address",
    "phone",
    "website",
    "specialties",
    "wikidataId",
  ]);
  return (
    Object.keys(value).every((key) => allowedKeys.has(key)) &&
    typeof value.id === "string" &&
    /^(node|way|relation)\/\d+$/.test(value.id) &&
    isNonEmptyString(value.name) &&
    ["practice", "clinic", "hospital", "other"].includes(String(value.category)) &&
    (value.address === undefined || isNonEmptyString(value.address)) &&
    (value.phone === undefined || isNonEmptyString(value.phone)) &&
    (value.website === undefined || isHttpUrl(value.website)) &&
    (value.specialties === undefined ||
      (Array.isArray(value.specialties) &&
        value.specialties.every((specialty) => typeof specialty === "string"))) &&
    (value.wikidataId === undefined ||
      (typeof value.wikidataId === "string" && /^Q\d+$/i.test(value.wikidataId)))
  );
}

function staticDataUrl(file: string): URL {
  const basePath = typeof import.meta.env === "undefined" ? "./" : import.meta.env.BASE_URL;
  const url = new URL(`${basePath}data/osm/india-directory/${file}`, window.location.href);
  if (url.origin !== window.location.origin) {
    throw new Error("OpenStreetMap India directory files must be loaded from the application origin.");
  }
  return url;
}

async function loadManifest(): Promise<DirectoryManifest> {
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(new DOMException("OpenStreetMap India directory manifest timed out.", "TimeoutError")),
    manifestFetchTimeoutMs,
  );
  try {
    const response = await fetch(staticDataUrl("index.json"), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`OpenStreetMap India directory manifest failed to load (HTTP ${response.status}).`);
    }
    const value: unknown = await response.json();
    if (
      !isRecord(value) ||
      value.version !== 2 ||
      !isNonEmptyString(value.retrievedAt) ||
      !isHttpUrl(value.sourceUrl) ||
      value.license !== "ODbL-1.0" ||
      value.licenseUrl !== "https://opendatacommons.org/licenses/odbl/1-0/" ||
      value.attribution !== "© OpenStreetMap contributors" ||
      !isRecord(value.districtReference) ||
      value.districtReference.license !== "CC BY 4.0" ||
      !isNonEmptyString(value.districtReference.source) ||
      !Array.isArray(value.layers)
    ) {
      throw new Error("OpenStreetMap India directory manifest has invalid metadata.");
    }
    const layers = value.layers.filter((layer): layer is DirectoryLayer => {
      if (isOsmIndiaLayerEligible(layer)) return true;
      const id = isRecord(layer) && isNonEmptyString(layer.id) ? layer.id : "unknown";
      console.error(`OpenStreetMap India directory layer ${id} lacks required metadata and was skipped.`);
      return false;
    });
    if (layers.length === 0) throw new Error("OpenStreetMap India directory has no eligible layers.");
    return {
      version: 2,
      retrievedAt: value.retrievedAt,
      license: "ODbL-1.0",
      attribution: "© OpenStreetMap contributors",
      layers,
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

function getManifest(): Promise<DirectoryManifest> {
  if (!manifestPromise) {
    const pending = loadManifest();
    manifestPromise = pending.catch((error: unknown) => {
      manifestPromise = undefined;
      throw error;
    });
  }
  return manifestPromise;
}

function loadLayer(layer: DirectoryLayer): Promise<DirectoryRecord[]> {
  const cached = layerCache.get(layer.id);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(new DOMException(`${layer.name} timed out.`, "TimeoutError")),
    layerFetchTimeoutMs,
  );
  const pending = fetch(staticDataUrl(layer.file), {
    headers: { Accept: "application/json" },
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok) throw new Error(`${layer.name} failed to load (HTTP ${response.status}).`);
      const value: unknown = await response.json();
      if (
        !isRecord(value) ||
        value.state !== layer.state ||
        value.district !== layer.district ||
        !Array.isArray(value.records) ||
        !value.records.every(isDirectoryRecord)
      ) {
        throw new Error(`${layer.name} contains data outside the sanitized facility schema.`);
      }
      if (value.records.length !== layer.count) {
        throw new Error(`${layer.name} count does not match the generated manifest.`);
      }
      return value.records;
    })
    .catch((error: unknown) => {
      if (layerCache.get(layer.id) === pending) layerCache.delete(layer.id);
      throw error;
    })
    .finally(() => window.clearTimeout(timeout));
  layerCache.set(layer.id, pending);
  return pending;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

export function osmLayerIntersectsRadius(
  bbox: GeographicBounds,
  origin: Coordinates,
  radiusKm: number,
): boolean {
  const nearestPoint = {
    lat: clamp(origin.lat, bbox.minLat, bbox.maxLat),
    lon: clamp(origin.lon, bbox.minLon, bbox.maxLon),
  };
  return distanceBetween(origin, nearestPoint) <= radiusKm + boundsToleranceKm;
}

function toPlace(
  layer: DirectoryLayer,
  record: DirectoryRecord,
  origin: Coordinates,
  radiusKm: number,
): HealthcarePlace | undefined {
  const distanceKm = distanceBetween(origin, record.coordinates);
  if (distanceKm > radiusKm) return undefined;
  const [osmType, osmIdText] = record.id.split("/");
  if (!isOsmObjectType(osmType)) {
    throw new Error(`OpenStreetMap facility has an invalid object ID: ${record.id}`);
  }
  const source: SourceRecord = {
    sourceId: "osmIndiaSnapshot",
    recordId: record.id,
    url: `https://www.openstreetmap.org/${record.id}`,
    retrievedAt: layer.retrievedAt,
  };
  return {
    id: `osmIndiaSnapshot/${record.id}`,
    name: record.name,
    category: record.category,
    categoryLabel: categoryLabels[record.category],
    coordinates: record.coordinates,
    approximate: osmType !== "node",
    distanceKm,
    ...(record.address ? { address: record.address } : {}),
    ...(record.phone ? { phone: record.phone } : {}),
    ...(record.website ? { website: record.website } : {}),
    ...(record.wikidataId ? { wikidataId: record.wikidataId.toUpperCase() } : {}),
    specialties: record.specialties ?? [],
    osmType,
    osmId: Number(osmIdText),
    sources: [source],
    fieldProvenance: {
      name: source,
      category: source,
      coordinates: source,
      ...(record.address ? { address: source } : {}),
      ...(record.phone ? { phone: source } : {}),
      ...(record.website ? { website: source } : {}),
      ...(record.specialties?.length ? { specialties: source } : {}),
    },
  };
}

export async function fetchOsmIndiaSnapshot(
  request: SourceRequest,
): Promise<HealthcarePlace[]> {
  if (request.sourceId !== "osmIndiaSnapshot") {
    throw new Error("OpenStreetMap India directory adapter received an unexpected source ID.");
  }
  const manifest = await getManifest();
  const layers = manifest.layers.filter(
    (layer) => layer.count > 0 && osmLayerIntersectsRadius(layer.bbox, request.origin, request.radiusKm),
  );
  const recordsByLayer = await Promise.all(layers.map(loadLayer));

  const seen = new Set<string>();
  const places: HealthcarePlace[] = [];
  layers.forEach((layer, index) => {
    for (const record of recordsByLayer[index]) {
      // Defensive: every record belongs to one district file, but never surface
      // the same OpenStreetMap object twice if generated files overlap.
      if (seen.has(record.id)) continue;
      seen.add(record.id);
      const place = toPlace(layer, record, request.origin, request.radiusKm);
      if (place) places.push(place);
    }
  });
  return places.sort((a, b) => a.distanceKm - b.distanceKm);
}
