import {
  distanceBetween,
  type Coordinates,
  type HealthcarePlace,
  type PlaceCategory,
  type SourceRecord,
} from "../places.ts";
import type { GeographicBounds } from "../sourceRegistry.ts";
import type { SourceRequest } from "./types.ts";

type PmgsyRecord = {
  id: string;
  name: string;
  category: PlaceCategory;
  coordinates: Coordinates;
  address?: string;
  specialties?: string[];
  facilityType: string;
  reportedState: string;
  reportedDistrict: string;
  block?: string;
  habitation?: string;
  sourceUrl: string;
  dataDate: string;
};

type PmgsyLayer = {
  id: string;
  state: string;
  district: string;
  bbox: GeographicBounds;
  file: string;
  count: number;
  retrievedAt: string;
};

export type PmgsyManifest = {
  version: 1;
  sourceUrl: string;
  license: "GODL-India";
  licenseUrl: string;
  attribution: string;
  dataDate: string;
  unconfirmedFile: string;
  layers: PmgsyLayer[];
};

export type PmgsyUnconfirmedRecord = {
  id: string;
  name: string;
  category: PlaceCategory;
  facilityType: string;
  reportedState: string;
  reportedDistrict: string;
  block?: string;
  habitation?: string;
  address?: string;
  reason: string;
  sourceUrl: string;
  dataDate: string;
};

export type PmgsyUnconfirmedFile = {
  sourceUrl: string;
  dataDate: string;
  license: string;
  recordCount: number;
  records: PmgsyUnconfirmedRecord[];
};

const manifestFetchTimeoutMs = 10_000;
const layerFetchTimeoutMs = 12_000;
const boundsToleranceKm = 0.01;
let manifestPromise: Promise<PmgsyManifest> | undefined;
let unconfirmedPromise: Promise<PmgsyUnconfirmedFile> | undefined;
const layerCache = new Map<string, Promise<PmgsyRecord[]>>();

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

function isPmgsyRecord(value: unknown): value is PmgsyRecord {
  if (!isRecord(value) || !isCoordinates(value.coordinates)) return false;
  const allowedKeys = new Set([
    "id",
    "name",
    "category",
    "coordinates",
    "address",
    "specialties",
    "facilityType",
    "reportedState",
    "reportedDistrict",
    "block",
    "habitation",
    "sourceUrl",
    "dataDate",
  ]);
  return (
    Object.keys(value).every((key) => allowedKeys.has(key)) &&
    typeof value.id === "string" &&
    value.id.startsWith("pmgsy/") &&
    isNonEmptyString(value.name) &&
    ["practice", "clinic", "hospital", "other"].includes(String(value.category)) &&
    (value.address === undefined || isNonEmptyString(value.address)) &&
    (value.specialties === undefined ||
      (Array.isArray(value.specialties) &&
        value.specialties.every((specialty) => typeof specialty === "string"))) &&
    isNonEmptyString(value.facilityType) &&
    isNonEmptyString(value.reportedState) &&
    isNonEmptyString(value.reportedDistrict) &&
    (value.block === undefined || isNonEmptyString(value.block)) &&
    (value.habitation === undefined || isNonEmptyString(value.habitation)) &&
    isHttpUrl(value.sourceUrl) &&
    isNonEmptyString(value.dataDate)
  );
}

function isPmgsyLayer(value: unknown): value is PmgsyLayer {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.state) &&
    isNonEmptyString(value.district) &&
    isBounds(value.bbox) &&
    isNonEmptyString(value.file) &&
    value.file.startsWith("districts/") &&
    value.file.endsWith(".json") &&
    !value.file.includes("..") &&
    typeof value.count === "number" &&
    Number.isInteger(value.count) &&
    value.count > 0 &&
    isNonEmptyString(value.retrievedAt)
  );
}

function staticDataUrl(file: string): URL {
  const basePath = typeof import.meta.env === "undefined" ? "./" : import.meta.env.BASE_URL;
  const url = new URL(`${basePath}data/pmgsy/india-directory/${file}`, window.location.href);
  if (url.origin !== window.location.origin) {
    throw new Error("PMGSY directory files must be loaded from the application origin.");
  }
  return url;
}

async function fetchJson(file: string, timeoutMs: number, label: string): Promise<unknown> {
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(new DOMException(`${label} timed out.`, "TimeoutError")),
    timeoutMs,
  );
  try {
    const response = await fetch(staticDataUrl(file), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`${label} failed to load (HTTP ${response.status}).`);
    return await response.json();
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function loadPmgsyManifest(): Promise<PmgsyManifest> {
  if (!manifestPromise) {
    const pending = fetchJson("index.json", manifestFetchTimeoutMs, "PMGSY directory manifest").then(
      (value): PmgsyManifest => {
        if (
          !isRecord(value) ||
          value.version !== 1 ||
          !isHttpUrl(value.sourceUrl) ||
          value.license !== "GODL-India" ||
          !isHttpUrl(value.licenseUrl) ||
          !isNonEmptyString(value.attribution) ||
          !isNonEmptyString(value.dataDate) ||
          !isNonEmptyString(value.unconfirmedFile) ||
          !Array.isArray(value.layers)
        ) {
          throw new Error("PMGSY directory manifest has invalid metadata.");
        }
        const layers = value.layers.filter((layer): layer is PmgsyLayer => {
          if (isPmgsyLayer(layer)) return true;
          const id = isRecord(layer) && isNonEmptyString(layer.id) ? layer.id : "unknown";
          console.error(`PMGSY directory layer ${id} lacks required metadata and was skipped.`);
          return false;
        });
        if (layers.length === 0) throw new Error("PMGSY directory has no eligible layers.");
        return {
          version: 1,
          sourceUrl: value.sourceUrl,
          license: "GODL-India",
          licenseUrl: value.licenseUrl,
          attribution: value.attribution,
          dataDate: value.dataDate,
          unconfirmedFile: value.unconfirmedFile,
          layers,
        };
      },
    );
    manifestPromise = pending.catch((error: unknown) => {
      manifestPromise = undefined;
      throw error;
    });
  }
  return manifestPromise;
}

export async function loadPmgsyUnconfirmed(): Promise<PmgsyUnconfirmedFile> {
  if (!unconfirmedPromise) {
    const manifest = await loadPmgsyManifest();
    const pending = fetchJson(
      manifest.unconfirmedFile,
      layerFetchTimeoutMs,
      "PMGSY unconfirmed locations",
    ).then((value): PmgsyUnconfirmedFile => {
      if (
        !isRecord(value) ||
        !isHttpUrl(value.sourceUrl) ||
        !isNonEmptyString(value.dataDate) ||
        value.license !== manifest.license ||
        typeof value.recordCount !== "number" ||
        !Array.isArray(value.records) ||
        value.records.length !== value.recordCount ||
        !value.records.every(
          (record) =>
            isRecord(record) &&
            isNonEmptyString(record.id) &&
            isNonEmptyString(record.name) &&
            isNonEmptyString(record.facilityType) &&
            isNonEmptyString(record.reportedState) &&
            isNonEmptyString(record.reportedDistrict) &&
            isNonEmptyString(record.reason) &&
            isHttpUrl(record.sourceUrl) &&
            isNonEmptyString(record.dataDate),
        )
      ) {
        throw new Error("PMGSY unconfirmed locations file has invalid metadata.");
      }
      return {
        sourceUrl: value.sourceUrl,
        dataDate: value.dataDate,
        license: value.license,
        recordCount: value.recordCount,
        records: value.records as PmgsyUnconfirmedRecord[],
      };
    });
    unconfirmedPromise = pending.catch((error: unknown) => {
      unconfirmedPromise = undefined;
      throw error;
    });
  }
  return unconfirmedPromise;
}

function loadLayer(layer: PmgsyLayer): Promise<PmgsyRecord[]> {
  const cached = layerCache.get(layer.id);
  if (cached) return cached;
  const pending = fetchJson(layer.file, layerFetchTimeoutMs, `${layer.district}, ${layer.state}`)
    .then((value) => {
      if (
        !isRecord(value) ||
        value.state !== layer.state ||
        value.district !== layer.district ||
        !Array.isArray(value.records) ||
        !value.records.every(isPmgsyRecord)
      ) {
        throw new Error(`${layer.district}, ${layer.state} contains data outside the PMGSY schema.`);
      }
      if (value.records.length !== layer.count) {
        throw new Error(`${layer.district}, ${layer.state} count does not match the manifest.`);
      }
      return value.records;
    })
    .catch((error: unknown) => {
      if (layerCache.get(layer.id) === pending) layerCache.delete(layer.id);
      throw error;
    });
  layerCache.set(layer.id, pending);
  return pending;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

const typeOnlyTokens = new Set([
  "phc",
  "chc",
  "bphc",
  "sc",
  "hsc",
  "uphc",
  "uchc",
  "hospital",
  "health",
  "centre",
  "center",
  "primary",
  "community",
  "block",
  "sub",
  "bedded",
  "rural",
  "govt",
  "government",
  "the",
  "and",
  "care",
]);

/**
 * Type-only PMGSY names ("PHC", "Hospital", ...) are not useful on their own.
 * Display them as "<Type>, <habitation>" while leaving the raw name untouched
 * in the generated data.
 */
export function displayPmgsyFacilityName(record: {
  name: string;
  facilityType: string;
  habitation?: string;
  block?: string;
  reportedDistrict: string;
}): string {
  const name = record.name.trim().replace(/\s+/g, " ");
  const tokens = name
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const typeOnly = tokens.length > 0 && tokens.every((token) => typeOnlyTokens.has(token));
  if (!typeOnly) return name;
  const location = record.habitation || record.block || record.reportedDistrict;
  const type = record.facilityType || name;
  return location ? `${type}, ${location}` : type;
}

export function pmgsyLayerIntersectsRadius(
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
  layer: PmgsyLayer,
  record: PmgsyRecord,
  origin: Coordinates,
  radiusKm: number,
): HealthcarePlace | undefined {
  const distanceKm = distanceBetween(origin, record.coordinates);
  if (distanceKm > radiusKm) return undefined;
  const source: SourceRecord = {
    sourceId: "pmgsy",
    recordId: record.id,
    url: record.sourceUrl,
    retrievedAt: record.dataDate || layer.retrievedAt,
  };
  return {
    id: record.id,
    name: displayPmgsyFacilityName(record),
    category: record.category,
    categoryLabel: categoryLabels[record.category],
    coordinates: record.coordinates,
    approximate: false,
    distanceKm,
    ...(record.address ? { address: record.address } : {}),
    specialties: record.specialties ?? [],
    sources: [source],
    fieldProvenance: {
      name: source,
      category: source,
      coordinates: source,
      ...(record.address ? { address: source } : {}),
      ...(record.specialties?.length ? { specialties: source } : {}),
    },
  };
}

export async function fetchPmgsyRural(request: SourceRequest): Promise<HealthcarePlace[]> {
  if (request.sourceId !== "pmgsy") {
    throw new Error("PMGSY adapter received an unexpected source ID.");
  }
  const manifest = await loadPmgsyManifest();
  const layers = manifest.layers.filter((layer) =>
    pmgsyLayerIntersectsRadius(layer.bbox, request.origin, request.radiusKm),
  );
  const recordsByLayer = await Promise.all(layers.map(loadLayer));
  const seen = new Set<string>();
  const places: HealthcarePlace[] = [];
  layers.forEach((layer, index) => {
    for (const record of recordsByLayer[index]) {
      if (seen.has(record.id)) continue;
      seen.add(record.id);
      const place = toPlace(layer, record, request.origin, request.radiusKm);
      if (place) places.push(place);
    }
  });
  return places.sort((a, b) => a.distanceKm - b.distanceKm);
}
