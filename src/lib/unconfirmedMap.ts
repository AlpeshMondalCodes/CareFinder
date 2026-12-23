import type { Coordinates } from "./places.ts";
import {
  loadHospitalUnconfirmedIndex,
  loadHospitalUnconfirmedState,
} from "./adapters/dataGovStatic.ts";
import { loadPmgsyUnconfirmed } from "./adapters/pmgsyRural.ts";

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
 * District-level reference points for the unconfirmed map overlay. Counts come
 * from the generated district report; points are the Census 2011 district
 * layer centres. No finer pincode area is used because no reusably licensed
 * pincode dataset is imported.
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

const recordCache = new Map<string, Promise<UnconfirmedMapRecord[]>>();

/** Loads the unconfirmed places behind one district bubble on demand. */
export function loadUnconfirmedDistrictRecords(
  state: string,
  district: string,
): Promise<UnconfirmedMapRecord[]> {
  const key = `${state}|${district}`;
  const cached = recordCache.get(key);
  if (cached) return cached;
  const pending = (async () => {
    const [hospitalIndex, pmgsy] = await Promise.all([
      loadHospitalUnconfirmedIndex(),
      loadPmgsyUnconfirmed(),
    ]);
    const hospitalState = hospitalIndex.find((item) => namesMatch(item.state, state));
    const hospitalRecords = hospitalState
      ? (await loadHospitalUnconfirmedState(hospitalState.id))
          .filter((record) => namesMatch(record.district ?? "", district))
          .map((record) => ({
            id: `hospital/${record.id}`,
            name: record.name,
            source: "Hospital directory" as const,
            ...(record.village || record.address
              ? { detail: [record.village, record.address].filter(Boolean).join(" Â· ") }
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
        ...(record.habitation || record.block || record.address
          ? { detail: [record.habitation, record.block, record.address].filter(Boolean).join(" Â· ") }
          : {}),
      }));
    return [...hospitalRecords, ...pmgsyRecords];
  })();
  recordCache.set(key, pending);
  pending.catch(() => recordCache.delete(key));
  return pending;
}

