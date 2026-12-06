import {
  distanceBetween,
  type Coordinates,
  type HealthcarePlace,
  type PlaceCategory,
  type SourceRecord,
} from "../places.ts";
import type { GeographicBounds } from "../sourceRegistry.ts";
import type { SourceRequest } from "./types.ts";

type OpenCityRecord = {
  id: string;
  name: string;
  category: PlaceCategory;
  coordinates: Coordinates;
  address?: string;
  adminWard?: string;
  specialties?: string[];
};

type OpenCityLayer = {
  id: string;
  name: string;
  city: string;
  state: string;
  bbox: GeographicBounds;
  file: string;
  count: number;
  retrievedAt: string;
  license: string;
  resourcePageUrl: string;
  source: string | null;
  credit: string | null;
  creditText: string;
  governmentListed: boolean;
  categoryMapping: { default: PlaceCategory };
  rightsEvidenceUrl: string;
  permissionNote: string;
  rightsVerifiedAt: string;
  corsVerifiedAt: string;
  policyUrl: string;
};

type OpenCityManifest = {
  version: number;
  retrievedAt: string;
  layers: OpenCityLayer[];
};

const policyUrl = "https://opencity.in/faqs/";
const layerFetchTimeoutMs = 12_000;
const manifestFetchTimeoutMs = 10_000;
let manifestPromise: Promise<OpenCityManifest> | undefined;
const layerCache = new Map<string, Promise<OpenCityRecord[]>>();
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
    value.minLat <= value.maxLat &&
    value.minLon <= value.maxLon
  );
}

export function isOpenCityLayerEligible(value: unknown): value is OpenCityLayer {
  if (!isRecord(value) || !isRecord(value.categoryMapping)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    isNonEmptyString(value.city) &&
    isNonEmptyString(value.state) &&
    isBounds(value.bbox) &&
    isNonEmptyString(value.file) &&
    value.file.startsWith("layers/") &&
    !value.file.includes("..") &&
    typeof value.count === "number" &&
    Number.isInteger(value.count) &&
    value.count > 0 &&
    isNonEmptyString(value.retrievedAt) &&
    isNonEmptyString(value.license) &&
    isNonEmptyString(value.resourcePageUrl) &&
    isNonEmptyString(value.rightsEvidenceUrl) &&
    isNonEmptyString(value.permissionNote) &&
    isNonEmptyString(value.rightsVerifiedAt) &&
    isNonEmptyString(value.corsVerifiedAt) &&
    isNonEmptyString(value.creditText) &&
    typeof value.governmentListed === "boolean" &&
    value.policyUrl === policyUrl &&
    isNonEmptyString(value.categoryMapping.default) &&
    ["practice", "clinic", "hospital", "other"].includes(value.categoryMapping.default)
  );
}

function isCoordinates(value: unknown): value is Coordinates {
  if (!isRecord(value)) return false;
  return (
    typeof value.lat === "number" &&
    typeof value.lon === "number" &&
    Number.isFinite(value.lat) &&
    Number.isFinite(value.lon) &&
    value.lat >= 6 &&
    value.lat <= 37.2 &&
    value.lon >= 68 &&
    value.lon <= 97.5
  );
}

function isOpenCityRecord(value: unknown): value is OpenCityRecord {
  if (!isRecord(value) || !isCoordinates(value.coordinates)) return false;
  const allowedKeys = new Set([
    "id",
    "name",
    "category",
    "coordinates",
    "address",
    "adminWard",
    "specialties",
  ]);
  return (
    Object.keys(value).every((key) => allowedKeys.has(key)) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    ["practice", "clinic", "hospital", "other"].includes(String(value.category)) &&
    (value.address === undefined || isNonEmptyString(value.address)) &&
    (value.adminWard === undefined || isNonEmptyString(value.adminWard)) &&
    (value.specialties === undefined ||
      (Array.isArray(value.specialties) && value.specialties.every(isNonEmptyString)))
  );
}

async function loadManifest(): Promise<OpenCityManifest> {
  const basePath = typeof import.meta.env === "undefined" ? "./" : import.meta.env.BASE_URL;
  const manifestUrl = new URL(
    `${basePath}data/opencity/index.json`,
    window.location.href,
  );
  if (manifestUrl.origin !== window.location.origin) {
    throw new Error("OpenCity manifest must be loaded from the application origin.");
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(new DOMException("OpenCity manifest request timed out.", "TimeoutError")),
    manifestFetchTimeoutMs,
  );
  try {
    const response = await fetch(manifestUrl, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`OpenCity manifest failed to load (HTTP ${response.status}).`);
    const value: unknown = await response.json();
    if (
      !isRecord(value) ||
      typeof value.version !== "number" ||
      !isNonEmptyString(value.retrievedAt) ||
      !Array.isArray(value.layers)
    ) {
      throw new Error("OpenCity manifest has an invalid structure.");
    }
    const manifestLayers = value.layers.filter((layer): layer is OpenCityLayer => {
      if (isOpenCityLayerEligible(layer)) return true;
      const id = isRecord(layer) && isNonEmptyString(layer.id) ? layer.id : "unknown";
      console.error(`OpenCity layer ${id} was not loaded because its rights or verification metadata is incomplete.`);
      return false;
    });
    if (manifestLayers.length === 0) throw new Error("OpenCity manifest has no eligible layers.");
    return {
      version: value.version,
      retrievedAt: value.retrievedAt,
      layers: manifestLayers,
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

function layerUrl(file: string): URL {
  const basePath = typeof import.meta.env === "undefined" ? "./" : import.meta.env.BASE_URL;
  const url = new URL(`${basePath}data/opencity/${file}`, window.location.href);
  if (url.origin !== window.location.origin) {
    throw new Error("OpenCity data files must be loaded from the application origin.");
  }
  return url;
}

function getManifest(): Promise<OpenCityManifest> {
  if (!manifestPromise) {
    const pending = loadManifest();
    manifestPromise = pending.catch((error: unknown) => {
      manifestPromise = undefined;
      throw error;
    });
  }
  return manifestPromise;
}

function loadLayer(layer: OpenCityLayer): Promise<OpenCityRecord[]> {
  const cached = layerCache.get(layer.id);
  if (cached) return cached;
  const url = layerUrl(layer.file);
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(new DOMException("OpenCity layer request timed out.", "TimeoutError")),
    layerFetchTimeoutMs,
  );
  const pending = fetch(url, {
    headers: { Accept: "application/json" },
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok) throw new Error(`${layer.name} data failed to load (HTTP ${response.status}).`);
      const value: unknown = await response.json();
      if (!isRecord(value) || !Array.isArray(value.records) || !value.records.every(isOpenCityRecord)) {
        throw new Error(`${layer.name} contains data outside the sanitized facility schema.`);
      }
      if (value.records.length !== layer.count) {
        throw new Error(`${layer.name} manifest count does not match the data file.`);
      }
      return value.records;
    })
    .catch((error: unknown) => {
      if (layerCache.get(layer.id) === pending) layerCache.delete(layer.id);
      throw error;
    })
    .finally(() => {
      window.clearTimeout(timeout);
    });
  layerCache.set(layer.id, pending);
  return pending;
}

function withinBounds(bounds: GeographicBounds, point: Coordinates): boolean {
  return (
    point.lat >= bounds.minLat &&
    point.lat <= bounds.maxLat &&
    point.lon >= bounds.minLon &&
    point.lon <= bounds.maxLon
  );
}

function toPlace(
  layer: OpenCityLayer,
  record: OpenCityRecord,
  origin: Coordinates,
  radiusKm: number,
): HealthcarePlace | undefined {
  const distanceKm = distanceBetween(origin, record.coordinates);
  if (distanceKm > radiusKm) return undefined;
  const source: SourceRecord = {
    sourceId: "opencity",
    recordId: `${layer.id}:${record.id}`,
    layerId: layer.id,
    layerName: layer.name,
    retrievedAt: layer.retrievedAt,
    governmentListed: layer.governmentListed,
    url: layer.resourcePageUrl,
  };
  return {
    id: `opencity/${layer.id}/${record.id}`,
    name: record.name,
    category: record.category,
    categoryLabel: categoryLabels[record.category],
    coordinates: record.coordinates,
    approximate: false,
    distanceKm,
    specialties: record.specialties ?? [],
    ...(record.address ? { address: record.address } : {}),
    ...(record.adminWard ? { adminWard: record.adminWard } : {}),
    sources: [source],
    fieldProvenance: {
      name: source,
      category: source,
      coordinates: source,
      ...(record.address ? { address: source } : {}),
      ...(record.adminWard ? { adminWard: source } : {}),
      ...(record.specialties?.length ? { specialties: source } : {}),
    },
  };
}

export async function fetchOpenCityLayer(request: SourceRequest): Promise<HealthcarePlace[]> {
  if (request.sourceId !== "opencity") throw new Error("OpenCity adapter received an unexpected source ID.");
  const manifest = await getManifest();
  const layers = manifest.layers.filter((layer) => withinBounds(layer.bbox, request.origin));
  const records = await Promise.all(layers.map(loadLayer));
  return layers
    .flatMap((layer, index) =>
      records[index]
        .map((record) => toPlace(layer, record, request.origin, request.radiusKm))
        .filter((place): place is HealthcarePlace => place !== undefined),
    )
    .sort((a, b) => a.distanceKm - b.distanceKm);
}
