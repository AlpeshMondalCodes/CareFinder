import type { Coordinates, HealthcarePlace } from "./places";

export type DistrictReferenceRecord = {
  district: string;
  state: string;
  bbox: [number, number, number, number];
  rings: number[][][];
};

const earthRadiusKm = 6371.0088;
let referencePromise: Promise<DistrictReferenceRecord[]> | undefined;

function compact(value: string): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "");
}

function staticDataUrl(file: string): URL {
  const basePath = typeof import.meta.env === "undefined" ? "./" : import.meta.env.BASE_URL;
  return new URL(`${basePath}${file}`, window.location.href);
}

export function loadDistrictReference(): Promise<DistrictReferenceRecord[]> {
  if (!referencePromise) {
    const pending = fetch(staticDataUrl("data/reference/india-districts-2011.json"), {
      headers: { Accept: "application/json" },
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`District reference failed to load (HTTP ${response.status}).`);
        }
        const value: unknown = await response.json();
        if (!Array.isArray(value)) throw new Error("District reference has an invalid structure.");
        return value as DistrictReferenceRecord[];
      });
    referencePromise = pending.catch((error: unknown) => {
      referencePromise = undefined;
      throw error;
    });
  }
  return referencePromise;
}

export function pointInDistrict(record: DistrictReferenceRecord, coordinates: Coordinates): boolean {
  const { lat, lon } = coordinates;
  let inside = false;
  for (const ring of record.rings) {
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

function segmentDistanceSquared(
  lon: number,
  lat: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((lon - ax) * dx + (lat - ay) * dy) / lengthSquared));
  const x = ax + t * dx;
  const y = ay + t * dy;
  return (lon - x) ** 2 + (lat - y) ** 2;
}

function distanceToRingsKm(record: DistrictReferenceRecord, coordinates: Coordinates): number {
  if (pointInDistrict(record, coordinates)) return 0;
  let minimumSquared = Number.POSITIVE_INFINITY;
  for (const ring of record.rings) {
    for (let index = 0; index < ring.length; index += 1) {
      const [ax, ay] = ring[index];
      const [bx, by] = ring[(index + 1) % ring.length];
      minimumSquared = Math.min(
        minimumSquared,
        segmentDistanceSquared(coordinates.lon, coordinates.lat, ax, ay, bx, by),
      );
    }
  }
  if (!Number.isFinite(minimumSquared)) return Number.POSITIVE_INFINITY;
  const kmPerDegreeLat = (Math.PI / 180) * earthRadiusKm;
  const kmPerDegreeLon = kmPerDegreeLat * Math.cos((coordinates.lat * Math.PI) / 180);
  return Math.sqrt(minimumSquared) * Math.min(kmPerDegreeLat, kmPerDegreeLon);
}

export function districtForPoint(
  records: DistrictReferenceRecord[],
  coordinates: Coordinates,
): DistrictReferenceRecord | undefined {
  const containing = records.filter((record) => pointInDistrict(record, coordinates));
  if (containing.length > 0) {
    return containing.sort(
      (a, b) =>
        distanceToRingsKm(a, coordinates) - distanceToRingsKm(b, coordinates) ||
        a.district.localeCompare(b.district),
    )[0];
  }
  return records
    .map((record) => ({ record, distance: distanceToRingsKm(record, coordinates) }))
    .sort((a, b) => a.distance - b.distance || a.record.district.localeCompare(b.record.district))[0]?.record;
}

export function districtsIntersectingRadius(
  records: DistrictReferenceRecord[],
  origin: Coordinates,
  radiusKm: number,
): DistrictReferenceRecord[] {
  return records.filter((record) => {
    const [minLon, minLat, maxLon, maxLat] = record.bbox;
    const nearest = {
      lat: Math.min(Math.max(origin.lat, minLat), maxLat),
      lon: Math.min(Math.max(origin.lon, minLon), maxLon),
    };
    const kmPerDegreeLat = (Math.PI / 180) * earthRadiusKm;
    const kmPerDegreeLon = kmPerDegreeLat * Math.cos((origin.lat * Math.PI) / 180);
    const bboxDistance = Math.hypot(
      (origin.lat - nearest.lat) * kmPerDegreeLat,
      (origin.lon - nearest.lon) * kmPerDegreeLon,
    );
    return bboxDistance <= radiusKm + 0.01 && distanceToRingsKm(record, origin) <= radiusKm + 0.01;
  });
}

export function districtKey(record: { state: string; district: string }): string {
  return `${record.state}|${record.district}`;
}

/**
 * Flags a place whose address names a district in a different state from the
 * district containing its coordinates (for example an address saying
 * Ghaziabad while the point is in New Delhi).
 */
export function addressConflictsWithCoordinates(
  place: Pick<HealthcarePlace, "address" | "coordinates">,
  records: DistrictReferenceRecord[],
  pincodeDistricts?: Map<string, string>,
): boolean {
  if (!place.address) return false;
  const pincode = place.address.match(/\b(\d{6})\b/)?.[1];
  const actual = districtForPoint(records, place.coordinates);
  if (pincode && pincodeDistricts?.has(pincode) && actual) {
    const pincodeState = pincodeDistricts.get(pincode)!.split("|")[0];
    if (compact(pincodeState) !== compact(actual.state)) return true;
  }
  const address = compact(place.address);
  if (!address) return false;
  const matched = records.filter((record) => {
    const key = compact(record.district);
    return key.length >= 6 && address.includes(key);
  });
  if (matched.length === 0) return false;
  if (!actual) return false;
  return matched.some((record) => compact(record.state) !== compact(actual.state));
}
