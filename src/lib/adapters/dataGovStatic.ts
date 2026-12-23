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
  coordinates?: Coordinates;
  locationConfirmed?: false;
  address?: string;
  district?: string;
  village?: string;
  phone?: string;
};

type DirectoryLayer = {
  id: string;
  name: string;
  state: string;
  bbox: GeographicBounds | null;
  file: string;
  count: number;
  confirmedCount: number;
  unconfirmedCount: number;
  retrievedAt: string;
  license: string;
  resourcePageUrl: string;
  rightsEvidenceUrl: string;
  permissionNote: string;
  rightsVerifiedAt: string;
  corsVerifiedAt: string;
  creditText: string;
  policyUrl: string;
};

type DirectoryManifest = {
  version: number;
  retrievedAt: string;
  layers: DirectoryLayer[];
};

const sourceUrl =
  "https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month";
const policyUrl = "https://www.data.gov.in/terms-of-use";
const manifestFetchTimeoutMs = 10_000;
const layerFetchTimeoutMs = 12_000;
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

export function isDirectoryLayerEligible(value: unknown): value is DirectoryLayer {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    isNonEmptyString(value.state) &&
    (value.bbox === null || isBounds(value.bbox)) &&
    isNonEmptyString(value.file) &&
    value.file.startsWith("layers/") &&
    !value.file.includes("..") &&
    typeof value.count === "number" &&
    Number.isInteger(value.count) &&
    value.count > 0 &&
    typeof value.confirmedCount === "number" &&
    Number.isInteger(value.confirmedCount) &&
    value.confirmedCount >= 0 &&
    typeof value.unconfirmedCount === "number" &&
    Number.isInteger(value.unconfirmedCount) &&
    value.unconfirmedCount >= 0 &&
    value.confirmedCount + value.unconfirmedCount === value.count &&
    (value.bbox === null ? value.confirmedCount === 0 : value.confirmedCount > 0) &&
    isNonEmptyString(value.retrievedAt) &&
    value.license === "GODL-India" &&
    value.resourcePageUrl === sourceUrl &&
    value.rightsEvidenceUrl === policyUrl &&
    isNonEmptyString(value.permissionNote) &&
    isNonEmptyString(value.rightsVerifiedAt) &&
    isNonEmptyString(value.corsVerifiedAt) &&
    isNonEmptyString(value.creditText) &&
    value.policyUrl === policyUrl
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

function isDirectoryRecord(value: unknown): value is DirectoryRecord {
  if (!isRecord(value)) return false;
  const allowedKeys = new Set([
    "id",
    "name",
    "category",
    "coordinates",
    "locationConfirmed",
    "address",
    "district",
    "village",
    "phone",
  ]);
  const unconfirmed = value.locationConfirmed === false;
  const coordinatesValid = unconfirmed
    ? value.coordinates === undefined
    : isCoordinates(value.coordinates);
  return (
    coordinatesValid &&
    Object.keys(value).every((key) => allowedKeys.has(key)) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    ["practice", "clinic", "hospital", "other"].includes(String(value.category)) &&
    (value.locationConfirmed === undefined || value.locationConfirmed === false) &&
    (value.address === undefined || isNonEmptyString(value.address)) &&
    (value.district === undefined || isNonEmptyString(value.district)) &&
    (value.village === undefined || isNonEmptyString(value.village)) &&
    (value.phone === undefined ||
      (typeof value.phone === "string" && /^[+\d][\d\s().-]{5,22}$/.test(value.phone)))
  );
}

function staticDataUrl(file: string): URL {
  const basePath = typeof import.meta.env === "undefined" ? "./" : import.meta.env.BASE_URL;
  const url = new URL(`${basePath}data/hospital-directory/${file}`, window.location.href);
  if (url.origin !== window.location.origin) {
    throw new Error("Hospital directory files must be loaded from the application origin.");
  }
  return url;
}

async function loadManifest(): Promise<DirectoryManifest> {
  const url = staticDataUrl("index.json");
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(new DOMException("Hospital directory manifest timed out.", "TimeoutError")),
    manifestFetchTimeoutMs,
  );
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Hospital directory manifest failed to load (HTTP ${response.status}).`);
    }
    const value: unknown = await response.json();
    if (
      !isRecord(value) ||
      typeof value.version !== "number" ||
      !isNonEmptyString(value.retrievedAt) ||
      !Array.isArray(value.layers)
    ) {
      throw new Error("Hospital directory manifest has an invalid structure.");
    }
    const layers = value.layers.filter((layer): layer is DirectoryLayer => {
      if (isDirectoryLayerEligible(layer)) return true;
      const id = isRecord(layer) && isNonEmptyString(layer.id) ? layer.id : "unknown";
      console.error(`Hospital directory layer ${id} lacks required rights or verification metadata.`);
      return false;
    });
    if (layers.length === 0) throw new Error("Hospital directory has no eligible state layers.");
    return { version: value.version, retrievedAt: value.retrievedAt, layers };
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
      if (!isRecord(value) || !Array.isArray(value.records) || !value.records.every(isDirectoryRecord)) {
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

function withinBounds(bounds: GeographicBounds, point: Coordinates): boolean {
  return (
    point.lat >= bounds.minLat &&
    point.lat <= bounds.maxLat &&
    point.lon >= bounds.minLon &&
    point.lon <= bounds.maxLon
  );
}

function toPlace(
  layer: DirectoryLayer,
  record: DirectoryRecord,
  origin: Coordinates,
  radiusKm: number,
): HealthcarePlace | undefined {
  // Facilities whose source coordinate could not be confirmed have no point
  // and must never appear in a radius result or show a distance.
  const coordinates = record.coordinates;
  if (!coordinates || record.locationConfirmed === false) return undefined;
  const distanceKm = distanceBetween(origin, coordinates);
  if (distanceKm > radiusKm) return undefined;
  const source: SourceRecord = {
    sourceId: "dataGovHospitals",
    recordId: `${layer.id}:${record.id}`,
    layerId: layer.id,
    layerName: layer.name,
    retrievedAt: layer.retrievedAt,
    url: layer.resourcePageUrl,
  };
  return {
    id: `dataGovHospitals/${layer.id}/${record.id}`,
    name: record.name,
    category: record.category,
    categoryLabel: categoryLabels[record.category],
    coordinates,
    approximate: false,
    distanceKm,
    specialties: [],
    ...(record.address ? { address: record.address } : {}),
    ...(record.phone ? { phone: record.phone } : {}),
    sources: [source],
    fieldProvenance: {
      name: source,
      category: source,
      coordinates: source,
      ...(record.address ? { address: source } : {}),
      ...(record.phone ? { phone: source } : {}),
    },
  };
}

export async function fetchHospitalDirectory(request: SourceRequest): Promise<HealthcarePlace[]> {
  if (request.sourceId !== "dataGovHospitals") {
    throw new Error("Hospital directory adapter received an unexpected source ID.");
  }
  const manifest = await getManifest();
  const layers = manifest.layers.filter(
    (layer) => layer.bbox !== null && withinBounds(layer.bbox, request.origin),
  );
  const records = await Promise.all(layers.map(loadLayer));
  return layers
    .flatMap((layer, index) =>
      records[index]
        .map((record) => toPlace(layer, record, request.origin, request.radiusKm))
        .filter((place): place is HealthcarePlace => place !== undefined),
    )
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

export type HospitalUnconfirmedState = {
  id: string;
  state: string;
  file: string;
  count: number;
  creditText: string;
  policyUrl: string;
};

export type UnconfirmedHospitalRecord = {
  id: string;
  name: string;
  address?: string;
  district?: string;
  village?: string;
};

/** State-level index of hospital rows whose location could not be confirmed. */
export async function loadHospitalUnconfirmedIndex(): Promise<HospitalUnconfirmedState[]> {
  const manifest = await getManifest();
  return manifest.layers
    .filter((layer) => layer.unconfirmedCount > 0)
    .map((layer) => ({
      id: layer.id,
      state: layer.state,
      file: layer.file,
      count: layer.unconfirmedCount,
      creditText: layer.creditText,
      policyUrl: layer.policyUrl,
    }))
    .sort((a, b) => a.state.localeCompare(b.state));
}

/**
 * Loads one state layer on demand and returns only its unconfirmed rows.
 * These records never carry coordinates, a distance or a map pin.
 */
export async function loadHospitalUnconfirmedState(
  layerId: string,
): Promise<UnconfirmedHospitalRecord[]> {
  const manifest = await getManifest();
  const layer = manifest.layers.find((item) => item.id === layerId);
  if (!layer) throw new Error("Unknown hospital directory state layer.");
  const records = await loadLayer(layer);
  return records
    .filter((record) => record.locationConfirmed === false || !record.coordinates)
    .map((record) => ({
      id: record.id,
      name: record.name,
      ...(record.address ? { address: record.address } : {}),
      ...(record.district ? { district: record.district } : {}),
      ...(record.village ? { village: record.village } : {}),
    }));
}
