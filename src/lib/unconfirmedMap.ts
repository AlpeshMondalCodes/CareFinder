import type { Coordinates } from "./places.ts";
import {
  districtForPoint,
  districtKey,
  districtsIntersectingRadius,
  loadDistrictReference,
  type DistrictReferenceRecord,
} from "./districtReference.ts";
import {
  loadPincodeDistrict,
  loadPincodeManifest,
  zoneIntersectsRadius,
  type PincodeZone,
} from "./pincodeZones.ts";

export type UnconfirmedDistrict = {
  key: string;
  state: string;
  district: string;
  count: number;
  coordinates: Coordinates;
};

export type UnconfirmedMapRecord = {
  id: string;
  name: string;
  source: "PMGSY" | "Hospital directory";
  detail?: string;
  pincode?: string;
  zone: string;
};

export type ApproximateZone = PincodeZone & {
  state: string;
  district: string;
};

export type ApproximateZoneIndex = {
  zones: ApproximateZone[];
  fallback: Array<{ state: string; district: string; count: number; coordinates: Coordinates }>;
};

type OsmLayer = {
  state: string;
  district: string;
  bbox: { minLat: number; minLon: number; maxLat: number; maxLon: number };
};

type DistrictReportRow = {
  state: string;
  district: string;
  pmgsyUnconfirmed: number;
  nhdUnconfirmed: number;
};

function compact(value: string): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "");
}

function namesMatch(left: string, right: string): boolean {
  const a = compact(left);
  const b = compact(right);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.length >= 5 && b.length >= 5 && (a.includes(b) || b.includes(a));
}

export function extractPincode(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const match = String(value ?? "").match(/\b(\d{6})\b/);
    if (match) return match[1];
  }
  return undefined;
}

/** A human-readable approximate location: pincode first, then address parts. */
export function approximateZone(record: {
  address?: string;
  village?: string;
  habitation?: string;
  block?: string;
  district?: string;
  reportedDistrict?: string;
}): string {
  const pincode = extractPincode(record.address, record.village);
  if (pincode) return `PIN ${pincode}`;
  const parts = [record.village, record.habitation, record.block, record.address]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);
  if (parts.length > 0) return parts[0];
  return record.district ?? record.reportedDistrict ?? "District not listed";
}

function staticDataUrl(file: string): URL {
  const basePath = typeof import.meta.env === "undefined" ? "./" : import.meta.env.BASE_URL;
  return new URL(`${basePath}${file}`, window.location.href);
}

async function fetchJson<T>(file: string): Promise<T> {
  const response = await fetch(staticDataUrl(file), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Could not load ${file} (HTTP ${response.status}).`);
  return (await response.json()) as T;
}

let districtIndexPromise: Promise<UnconfirmedDistrict[]> | undefined;

/**
 * District-level counts for the unconfirmed browser. Counts come from the
 * generated district report; points are the Census 2011 district layer
 * centres. Pincode zones are loaded separately from public/data/pincode.
 */
export function loadUnconfirmedDistrictIndex(): Promise<UnconfirmedDistrict[]> {
  if (!districtIndexPromise) {
    const pending = Promise.all([
      fetchJson<{ layers: OsmLayer[] }>("data/osm/india-directory/index.json"),
      fetchJson<{ districts: DistrictReportRow[] }>("data/osm/india-directory/district-report.json"),
    ]).then(([manifest, report]) => {
      const layers = new Map(
        manifest.layers.map((layer) => [`${layer.state}|${layer.district}`, layer]),
      );
      const districts: UnconfirmedDistrict[] = [];
      for (const row of report.districts) {
        const count = (row.pmgsyUnconfirmed ?? 0) + (row.nhdUnconfirmed ?? 0);
        const layer = layers.get(`${row.state}|${row.district}`);
        if (count <= 0 || !layer) continue;
        districts.push({
          key: `${row.state}|${row.district}`,
          state: row.state,
          district: row.district,
          count,
          coordinates: {
            lat: (layer.bbox.minLat + layer.bbox.maxLat) / 2,
            lon: (layer.bbox.minLon + layer.bbox.maxLon) / 2,
          },
        });
      }
      return districts.sort((a, b) => b.count - a.count || a.state.localeCompare(b.state));
    });
    districtIndexPromise = pending.catch((error: unknown) => {
      districtIndexPromise = undefined;
      throw error;
    });
  }
  return districtIndexPromise;
}

/** Districts with unconfirmed records whose boundary intersects the search radius. */
export async function loadNearbyUnconfirmedDistricts(
  origin: Coordinates,
  radiusKm: number,
): Promise<UnconfirmedDistrict[]> {
  const [districts, reference] = await Promise.all([
    loadUnconfirmedDistrictIndex(),
    loadDistrictReference(),
  ]);
  const nearby = new Set(
    districtsIntersectingRadius(reference, origin, radiusKm).map((row) => districtKey(row)),
  );
  return districts.filter((row) => nearby.has(row.key));
}

const zoneIndexCache = new Map<
  string,
  Promise<{ reference: DistrictReferenceRecord[]; index: ApproximateZoneIndex }>
>();

/**
 * Loads approximate pincode zones for the districts intersecting the search
 * radius. Pincode files are split by district and fetched only when this is
 * called (the "Include approximate" switch).
 */
export function loadApproximateZoneIndex(
  origin: Coordinates,
  radiusKm: number,
): Promise<{ reference: DistrictReferenceRecord[]; index: ApproximateZoneIndex }> {
  const cacheKey = `${origin.lat.toFixed(4)}:${origin.lon.toFixed(4)}:${radiusKm}`;
  const cached = zoneIndexCache.get(cacheKey);
  if (cached) return cached;
  {
    const pending = (async () => {
      const reference = await loadDistrictReference();
      const nearby = districtsIntersectingRadius(reference, origin, radiusKm);
      const originDistrict = districtForPoint(reference, origin);
      const manifest = await loadPincodeManifest();
      const layersByDistrict = new Map(
        manifest.layers.map((layer) => [districtKey(layer), layer]),
      );
      const files = await Promise.all(
        nearby
          .map((district) => layersByDistrict.get(districtKey(district)))
          .filter((layer): layer is NonNullable<typeof layer> => Boolean(layer))
          .map((layer) => loadPincodeDistrict(layer)),
      );
      const zones: ApproximateZone[] = [];
      const fallback: ApproximateZoneIndex["fallback"] = [];
      for (const file of files) {
        for (const zone of file.zones) {
          if (zoneIntersectsRadius(zone, origin, radiusKm)) {
            zones.push({ ...zone, state: file.state, district: file.district });
          }
        }
        if (file.noPincodeCount > 0) {
          const district = reference.find(
            (row) => row.state === file.state && row.district === file.district,
          );
          const isOriginDistrict =
            originDistrict?.state === file.state && originDistrict?.district === file.district;
          if (district && isOriginDistrict) {
            fallback.push({
              state: file.state,
              district: file.district,
              count: file.noPincodeCount,
              coordinates: {
                lat: (district.bbox[1] + district.bbox[3]) / 2,
                lon: (district.bbox[0] + district.bbox[2]) / 2,
              },
            });
          }
        }
      }
      zones.sort((a, b) => b.count - a.count || a.pincode.localeCompare(b.pincode));
      return { reference, index: { zones, fallback } };
    })();
    zoneIndexCache.set(cacheKey, pending);
    pending.catch(() => zoneIndexCache.delete(cacheKey));
    return pending;
  }
}

const recordCache = new Map<string, Promise<UnconfirmedMapRecord[]>>();/** Loads the unconfirmed places behind one district bubble on demand. */
export function loadUnconfirmedDistrictRecords(
  state: string,
  district: string,
): Promise<UnconfirmedMapRecord[]> {
  const key = `${state}|${district}`;
  const cached = recordCache.get(key);
  if (cached) return cached;
  const pending = (async () => {
    const [hospitalModule, pmgsyModule] = await Promise.all([
      import("./adapters/dataGovStatic.ts"),
      import("./adapters/pmgsyRural.ts"),
    ]);
    const [hospitalIndex, pmgsy] = await Promise.all([
      hospitalModule.loadHospitalUnconfirmedIndex(),
      pmgsyModule.loadPmgsyUnconfirmed(),
    ]);
    const hospitalState = hospitalIndex.find((item) => namesMatch(item.state, state));
    const hospitalRecords = hospitalState
      ? (await hospitalModule.loadHospitalUnconfirmedState(hospitalState.id))
          .filter((record) => namesMatch(record.district ?? "", district))
          .map((record) => ({
            id: `hospital/${record.id}`,
            name: record.name,
            source: "Hospital directory" as const,
            zone: approximateZone(record),
            ...(extractPincode(record.address, record.village)
              ? { pincode: extractPincode(record.address, record.village) }
              : {}),
            ...(record.village || record.address
              ? { detail: [record.village, record.address].filter(Boolean).join(" · ") }
              : {}),
          }))
      : [];
    const pmgsyRecords = pmgsy.records
      .filter(
        (record) =>
          namesMatch(record.reportedState, state) &&
          namesMatch(record.reportedDistrict, district),
      )
      .map((record) => ({
        id: `pmgsy/${record.id}`,
        name: record.name,
        source: "PMGSY" as const,
        zone: approximateZone(record),
        ...(extractPincode(record.address, record.habitation, record.block)
          ? { pincode: extractPincode(record.address, record.habitation, record.block) }
          : {}),
        ...(record.habitation || record.block || record.address
          ? { detail: [record.habitation, record.block, record.address].filter(Boolean).join(" · ") }
          : {}),
      }));
    return [...hospitalRecords, ...pmgsyRecords];
  })();
  recordCache.set(key, pending);
  pending.catch(() => recordCache.delete(key));
  return pending;
}


