import type { Coordinates } from "./places";
import type { GeographicBounds } from "./sourceRegistry";

export type PincodeZoneGeometry = {
  type: "MultiPolygon";
  coordinates: number[][][][];
};

export type PincodeZone = {
  pincode: string;
  count: number;
  geometry: PincodeZoneGeometry;
};

export type PincodeLayer = {
  id: string;
  state: string;
  district: string;
  file: string;
  bbox: GeographicBounds;
  pincodeCount: number;
  recordCount: number;
  noPincodeCount: number;
};

type PincodeManifest = {
  version: 1;
  sourceUrl: string;
  license: "GODL-India";
  licenseUrl: string;
  attribution: string;
  dataNote: string;
  pincodeDistricts?: Record<string, string>;
  layers: PincodeLayer[];
};

export type PincodeDistrictFile = {
  state: string;
  district: string;
  zones: PincodeZone[];
  noPincodeCount: number;
};

const earthRadiusKm = 6371.0088;
let manifestPromise: Promise<PincodeManifest> | undefined;
const layerCache = new Map<string, Promise<PincodeDistrictFile>>();

function staticDataUrl(file: string): URL {
  const basePath = typeof import.meta.env === "undefined" ? "./" : import.meta.env.BASE_URL;
  return new URL(`${basePath}data/pincode/${file}`, window.location.href);
}

async function fetchJson(file: string): Promise<unknown> {
  const response = await fetch(staticDataUrl(file), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Could not load pincode file ${file} (HTTP ${response.status}).`);
  return response.json();
}

export function loadPincodeManifest(): Promise<PincodeManifest> {
  if (!manifestPromise) {
    const pending = fetchJson("index.json").then((value): PincodeManifest => {
      if (
        typeof value !== "object" ||
        value === null ||
        (value as { version?: unknown }).version !== 1 ||
        (value as { license?: unknown }).license !== "GODL-India" ||
        !Array.isArray((value as { layers?: unknown }).layers)
      ) {
        throw new Error("Pincode manifest has an invalid structure.");
      }
      return value as PincodeManifest;
    });
    manifestPromise = pending.catch((error: unknown) => {
      manifestPromise = undefined;
      throw error;
    });
  }
  return manifestPromise;
}

export function loadPincodeDistrict(layer: PincodeLayer): Promise<PincodeDistrictFile> {
  const cached = layerCache.get(layer.id);
  if (cached) return cached;
  const pending = fetchJson(layer.file).then((value): PincodeDistrictFile => {
    const file = value as PincodeDistrictFile;
    if (
      !file ||
      file.state !== layer.state ||
      file.district !== layer.district ||
      !Array.isArray(file.zones) ||
      typeof file.noPincodeCount !== "number"
    ) {
      throw new Error(`Pincode district file ${layer.file} has an invalid structure.`);
    }
    return file;
  });
  layerCache.set(layer.id, pending);
  pending.catch(() => layerCache.delete(layer.id));
  return pending;
}

function pointInRings(rings: number[][][], coordinates: Coordinates): boolean {
  const { lat, lon } = coordinates;
  let inside = false;
  for (const ring of rings) {
    for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
      const xi = ring[index][0];
      const yi = ring[index][1];
      const xj = ring[previous][0];
      const yj = ring[previous][1];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

function segmentDistanceKm(
  origin: Coordinates,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const kmPerDegreeLat = (Math.PI / 180) * earthRadiusKm;
  const kmPerDegreeLon = kmPerDegreeLat * Math.cos((origin.lat * Math.PI) / 180);
  const px = origin.lon * kmPerDegreeLon;
  const py = origin.lat * kmPerDegreeLat;
  const x1 = ax * kmPerDegreeLon;
  const y1 = ay * kmPerDegreeLat;
  const x2 = bx * kmPerDegreeLon;
  const y2 = by * kmPerDegreeLat;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function zoneIntersectsRadius(
  zone: PincodeZone,
  origin: Coordinates,
  radiusKm: number,
): boolean {
  for (const polygon of zone.geometry.coordinates) {
    if (pointInRings(polygon, origin)) return true;
    for (const ring of polygon) {
      for (let index = 0; index < ring.length; index += 1) {
        const [ax, ay] = ring[index];
        const [bx, by] = ring[(index + 1) % ring.length];
        if (segmentDistanceKm(origin, ax, ay, bx, by) <= radiusKm) return true;
      }
    }
  }
  return false;
}

export function zoneCenter(zone: PincodeZone): Coordinates {
  let lat = 0;
  let lon = 0;
  let count = 0;
  for (const polygon of zone.geometry.coordinates) {
    for (const point of polygon[0] ?? []) {
      lon += point[0];
      lat += point[1];
      count += 1;
    }
  }
  return count === 0 ? { lat: 0, lon: 0 } : { lat: lat / count, lon: lon / count };
}
