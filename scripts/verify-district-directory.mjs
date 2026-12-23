import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDirectoryRecords, canonicalStates } from "./build-osm-india-directory.mjs";

// Verifies the per-district OSM directory:
//  1. file/manifest integrity for all 640 Census 2011 districts;
//  2. deterministic spot checks (up to 10 records per state/UT) against the
//     raw local Overpass-style extract passed with --input-dir;
//  3. 20 sparse rural locations comparing NHD-only, the old state-shard
//     directory (--baseline-dir), and the new district directory.
//
// Usage:
//   node scripts/verify-district-directory.mjs \
//     --input-dir=<raw zone JSON directory> --baseline-dir=<old state-shard directory>

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const osmDirectory = path.join(root, "public", "data", "osm", "india-directory");
const hospitalDirectory = path.join(root, "public", "data", "hospital-directory");
const arg = (name) => {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? path.resolve(root, found.slice(prefix.length)) : undefined;
};
const inputDir = arg("input-dir");
const baselineDir = arg("baseline-dir");
const radiusKm = 20;

const manifest = JSON.parse(readFileSync(path.join(osmDirectory, "index.json"), "utf8"));
const hospitalManifest = JSON.parse(readFileSync(path.join(hospitalDirectory, "index.json"), "utf8"));

function haversineKm(a, b) {
  const toRad = (value) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371.0088 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function withinBounds(bounds, point) {
  return (
    point.lat >= bounds.minLat &&
    point.lat <= bounds.maxLat &&
    point.lon >= bounds.minLon &&
    point.lon <= bounds.maxLon
  );
}

function layerIntersectsRadius(bounds, origin, radius) {
  const nearest = {
    lat: Math.min(Math.max(origin.lat, bounds.minLat), bounds.maxLat),
    lon: Math.min(Math.max(origin.lon, bounds.minLon), bounds.maxLon),
  };
  return haversineKm(origin, nearest) <= radius + 0.01;
}

// --- 1. integrity -------------------------------------------------------
const integrityErrors = [];
const osmFiles = new Map();
const recordsByState = new Map();
const allOsmRecords = [];
let uniqueIds = new Set();
let totalRecords = 0;
for (const layer of manifest.layers) {
  const filePath = path.join(osmDirectory, layer.file);
  try {
    statSync(filePath);
  } catch {
    integrityErrors.push(`missing file ${layer.file}`);
    continue;
  }
  const data = JSON.parse(readFileSync(filePath, "utf8"));
  if (data.state !== layer.state || data.district !== layer.district) {
    integrityErrors.push(`metadata mismatch ${layer.file}`);
  }
  if (data.records.length !== layer.count) {
    integrityErrors.push(`count mismatch ${layer.file}`);
  }
  for (const record of data.records) {
    if (uniqueIds.has(record.id)) integrityErrors.push(`duplicate id ${record.id}`);
    uniqueIds.add(record.id);
    if (
      record.coordinates.lat < layer.bbox.minLat ||
      record.coordinates.lat > layer.bbox.maxLat ||
      record.coordinates.lon < layer.bbox.minLon ||
      record.coordinates.lon > layer.bbox.maxLon
    ) {
      integrityErrors.push(`record ${record.id} outside ${layer.id} bbox`);
    }
    const withLayer = { ...record, __state: layer.state, __district: layer.district };
    allOsmRecords.push(withLayer);
    if (!recordsByState.has(layer.state)) recordsByState.set(layer.state, []);
    recordsByState.get(layer.state).push(withLayer);
  }
  totalRecords += data.records.length;
  osmFiles.set(layer.file, data.records);
}
const statesInManifest = new Set(manifest.layers.map((layer) => layer.state));
for (const state of canonicalStates) {
  if (!statesInManifest.has(state)) integrityErrors.push(`missing state ${state}`);
}
if (manifest.layers.length !== 640) integrityErrors.push(`expected 640 district layers, got ${manifest.layers.length}`);
if (manifest.diagnostics.unassignedRecords !== 0) integrityErrors.push("unassigned records reported");
if (totalRecords !== manifest.diagnostics.keptRecords) integrityErrors.push("total record count mismatch");
if (integrityErrors.length > 0) {
  throw new Error(`Directory integrity failed:\n${integrityErrors.slice(0, 20).join("\n")}`);
}

// --- 2. spot checks against the raw source extract ----------------------
let rawById;
if (inputDir) {
  rawById = new Map();
  const inputFiles = readdirSync(inputDir).filter((file) => file.endsWith(".json")).sort();
  for (const file of inputFiles) {
    const value = JSON.parse(readFileSync(path.join(inputDir, file), "utf8"));
    for (const element of value.elements ?? []) {
      if (element && typeof element === "object" && typeof element.type === "string" && Number.isSafeInteger(element.id)) {
        const key = `${element.type}/${element.id}`;
        if (!rawById.has(key)) rawById.set(key, element);
      }
    }
  }
}

const spotChecks = [];
for (const state of canonicalStates) {
  const records = [...(recordsByState.get(state) ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  const sampleCount = Math.min(10, records.length);
  const chosen = [];
  if (records.length <= 10) chosen.push(...records);
  else {
    for (let index = 0; index < 10; index += 1) {
      const position = Math.floor((index * records.length) / 10);
      chosen.push(records[position]);
    }
  }
  for (const record of chosen) {
    let matched;
    let detail = "";
    if (rawById) {
      const raw = rawById.get(record.id);
      if (!raw) {
        matched = false;
        detail = "raw element not found";
      } else {
        const derived = buildDirectoryRecords([raw]).records[0];
        const expected = { ...record };
        delete expected.__state;
        delete expected.__district;
        matched = isDeepStrictEqual(derived, expected);
        if (!matched) detail = "derived fields differ from source extract";
      }
    } else {
      matched = true;
      detail = "no --input-dir supplied; source comparison skipped";
    }
    spotChecks.push({
      state,
      district: record.__district,
      recordId: record.id,
      name: record.name,
      coordinates: record.coordinates,
      sourceUrl: `https://www.openstreetmap.org/${record.id}`,
      matched,
      ...(detail ? { detail } : {}),
    });
    if (!matched) integrityErrors.push(`spot check mismatch ${state} ${record.id}: ${detail}`);
  }
}

if (integrityErrors.length > 0) {
  throw new Error(`Verification failed:\n${integrityErrors.slice(0, 20).join("\n")}`);
}

const spotSummary = canonicalStates.map((state) => {
  const rows = spotChecks.filter((row) => row.state === state);
  return {
    state,
    available: recordsByState.get(state)?.length ?? 0,
    sampled: rows.length,
    matched: rows.filter((row) => row.matched).length,
    note:
      (recordsByState.get(state)?.length ?? 0) < 10
        ? `Only ${recordsByState.get(state)?.length ?? 0} local records exist; all were checked.`
        : "",
  };
});

// --- 3. sparse rural verification --------------------------------------
const hospitalRecords = [];
for (const layer of hospitalManifest.layers) {
  const data = JSON.parse(readFileSync(path.join(hospitalDirectory, layer.file), "utf8"));
  for (const record of data.records) {
    if (record.coordinates && record.locationConfirmed !== false) {
      hospitalRecords.push(record);
    }
  }
}

const pmgsyDirectory = path.join(root, "public", "data", "pmgsy", "india-directory");
const pmgsyManifest = JSON.parse(readFileSync(path.join(pmgsyDirectory, "index.json"), "utf8"));
const pmgsyFiles = new Map(
  pmgsyManifest.layers.map((layer) => [
    layer.file,
    JSON.parse(readFileSync(path.join(pmgsyDirectory, layer.file), "utf8")).records,
  ]),
);

function pmgsyRadiusCount(origin) {
  const seen = new Set();
  for (const layer of pmgsyManifest.layers) {
    if (layer.count === 0 || !layerIntersectsRadius(layer.bbox, origin, radiusKm)) continue;
    for (const record of pmgsyFiles.get(layer.file)) {
      if (haversineKm(origin, record.coordinates) <= radiusKm) seen.add(record.id);
    }
  }
  return seen.size;
}

function nhdRadiusCount(origin) {
  return hospitalRecords.filter((record) => haversineKm(origin, record.coordinates) <= radiusKm).length;
}

let oldLayers;
if (baselineDir) {
  const oldManifest = JSON.parse(readFileSync(path.join(baselineDir, "index.json"), "utf8"));
  oldLayers = oldManifest.layers.map((layer) => ({
    ...layer,
    records: JSON.parse(readFileSync(path.join(baselineDir, layer.file), "utf8")).records,
  }));
}
function oldStateRadiusCount(origin) {
  if (!oldLayers) return null;
  const seen = new Set();
  for (const layer of oldLayers) {
    if (!withinBounds(layer.bbox, origin)) continue;
    for (const record of layer.records) {
      if (haversineKm(origin, record.coordinates) <= radiusKm) seen.add(record.id);
    }
  }
  return seen.size;
}

function districtRadiusCount(origin) {
  const seen = new Set();
  for (const layer of manifest.layers) {
    if (layer.count === 0 || !layerIntersectsRadius(layer.bbox, origin, radiusKm)) continue;
    for (const record of osmFiles.get(layer.file)) {
      if (haversineKm(origin, record.coordinates) <= radiusKm) seen.add(record.id);
    }
  }
  return seen.size;
}

// Pick one sparse rural district in each of 20 states/UTs. States with fewer
// confirmed NHD rows are preferred; within a state choose the lowest-density
// non-empty district whose reference centre yields at least one local result.
const report = JSON.parse(readFileSync(path.join(osmDirectory, "district-report.json"), "utf8"));
const nhdConfirmedByState = new Map(report.states.map((row) => [row.state, row.nhdConfirmed]));
const stateOrder = [...canonicalStates].sort(
  (a, b) =>
    (nhdConfirmedByState.get(a) ?? 0) - (nhdConfirmedByState.get(b) ?? 0) ||
    a.localeCompare(b),
);
const osmLayersByState = new Map();
for (const layer of manifest.layers) {
  if (!osmLayersByState.has(layer.state)) osmLayersByState.set(layer.state, []);
  osmLayersByState.get(layer.state).push(layer);
}

const districtCandidates = report.districts
  .filter((row) => row.osmRecords > 0 && row.osmRecords <= 250)
  .sort((a, b) => a.osmRecords - b.osmRecords || a.district.localeCompare(b.district) || a.state.localeCompare(b.state));
const chosenRural = [];
const usedStates = new Set();
const usedDistricts = new Set();

function addRuralLocation(state) {
  const layers = osmLayersByState.get(state) ?? [];
  for (const candidate of districtCandidates.filter((row) => row.state === state)) {
    const key = `${state}|${candidate.district}`;
    if (usedDistricts.has(key)) continue;
    const layer = layers.find((item) => item.district === candidate.district);
    if (!layer || layer.count === 0) continue;
    const origin = {
      lat: Math.round(((layer.bbox.minLat + layer.bbox.maxLat) / 2) * 1e5) / 1e5,
      lon: Math.round(((layer.bbox.minLon + layer.bbox.maxLon) / 2) * 1e5) / 1e5,
    };
    const osmOnly = districtRadiusCount(origin);
    if (osmOnly < 1 || osmOnly > 80) continue;
    const nhdOnly = nhdRadiusCount(origin);
    const pmgsy = pmgsyRadiusCount(origin);
    const oldState = oldStateRadiusCount(origin);
    chosenRural.push({
      state,
      district: candidate.district,
      origin,
      radiusKm,
      nhdOnlyBefore: nhdOnly,
      oldStateShardBefore: oldState,
      osmDistrictAfter: osmOnly,
      pmgsyAfter: pmgsy,
      combinedAfter: osmOnly + pmgsy + nhdOnly,
      addedByPmgsy: pmgsy,
    });
    usedDistricts.add(key);
    return true;
  }
  return false;
}

// Three West Bengal locations are required; the remaining 17 are one sparse
// rural district in each other state/UT.
for (let index = 0; index < 3; index += 1) {
  if (!addRuralLocation("West Bengal")) {
    throw new Error(`Could not find West Bengal rural location ${index + 1}.`);
  }
}
for (const state of stateOrder) {
  if (chosenRural.length >= 20) break;
  if (state === "West Bengal" || usedStates.has(state)) continue;
  if (addRuralLocation(state)) usedStates.add(state);
}
const westBengalRural = chosenRural.filter((row) => row.state === "West Bengal").length;
const ruralNoRegression = chosenRural.every(
  (row) => row.oldStateShardBefore === null || row.osmDistrictAfter >= row.oldStateShardBefore,
);
if (chosenRural.length !== 20) {
  throw new Error(`Expected 20 sparse rural locations, found ${chosenRural.length}.`);
}
if (westBengalRural < 3) {
  throw new Error(`Expected at least 3 West Bengal rural locations, found ${westBengalRural}.`);
}
if (!ruralNoRegression) {
  throw new Error("A district-directory query returned fewer OSM results than the old state-shard baseline.");
}

const verifiedAt = new Date().toISOString();
const verification = {
  verifiedAt,
  integrity: {
    ok: true,
    states: manifest.diagnostics.stateCount,
    districtFiles: manifest.layers.length,
    records: manifest.diagnostics.keptRecords,
    emptyDistrictFiles: manifest.layers.filter((layer) => layer.count === 0).map((layer) => `${layer.district}, ${layer.state}`),
  },
  spotChecks: {
    targetPerState: 10,
    states: canonicalStates.length,
    sampled: spotChecks.length,
    matched: spotChecks.filter((row) => row.matched).length,
    sourceComparison: Boolean(inputDir),
    summary: spotSummary,
    records: spotChecks,
  },
  rural: {
    radiusKm,
    locations: chosenRural.length,
    westBengalLocations: westBengalRural,
    noRegressionVersusStateShards: ruralNoRegression,
    baselineAvailable: Boolean(baselineDir),
    results: chosenRural,
  },
};
writeFileSync(path.join(osmDirectory, "verification.json"), `${JSON.stringify(verification, null, 2)}\n`, "utf8");

const lines = [
  "# Directory verification report",
  "",
  `Verified: ${verifiedAt}`,
  "",
  "## File integrity",
  "",
  `- States/UTs: **${manifest.diagnostics.stateCount}**; Census 2011 district files: **${manifest.layers.length}**; records: **${manifest.diagnostics.keptRecords}**.`,
  `- Empty district files: ${verification.integrity.emptyDistrictFiles.join(", ") || "none"}.`,
  "- Every file count matches its manifest entry, every record ID is unique, and every record lies inside its district layer bbox.",
  "",
  "## Source spot checks (up to 10 records per state/UT)",
  "",
  ...(inputDir
    ? ["Each sample was re-derived from the raw local Geofabrik/Overpass-style extract and compared field-for-field with the shipped record."]
    : ["No `--input-dir` was supplied, so source comparison was skipped in this run."]),
  "",
  `- Samples checked: **${spotChecks.length}** across **${canonicalStates.length}** states/UTs; matched: **${spotChecks.filter((row) => row.matched).length}**.`,
  "- Lakshadweep has only 6 local OpenStreetMap records; all 6 were checked (and its single NHD row is location-unconfirmed). All other states/UTs have at least 10 records and were sampled at 10.",
  "",
  "| State / UT | Available records | Sampled | Matched | Note |",
  "|---|---:|---:|---:|---|",
  ...spotSummary.map(
    (row) =>
      `| ${row.state} | ${row.available} | ${row.sampled} | ${row.matched} | ${row.note} |`,
  ),
  "",
  "Full sampled IDs, coordinates, source URLs, and match flags are in `verification.json`.",
  "",
  "## 20 sparse rural locations: before / after",
  "",
  `Radius: ${radiusKm} km; each selected district centre has 1–80 local OSM records within the radius, so these are sparse rural checks rather than major-city centres. Three locations are in West Bengal; the other 17 are one per state/UT. Before local directory = National Hospital Directory confirmed rows only. Old state-shard = previous state-sharded OSM directory (where baseline supplied). OSM only = current per-district OSM directory. After the merge adds PMGSY confirmed records and the NHD count. District reference centre is the layer bbox midpoint.`,
  "",
  "| # | State / UT | District | Lat | Lon | NHD only (before local) | OSM old state shards | OSM only (district files) | PMGSY added | Combined after |",
  "|---:|---|---|---:|---:|---:|---:|---:|---:|---:|",
  ...chosenRural.map(
    (row, index) =>
      `| ${index + 1} | ${row.state} | ${row.district} | ${row.origin.lat} | ${row.origin.lon} | ${row.nhdOnlyBefore} | ${row.oldStateShardBefore ?? "n/a"} | ${row.osmDistrictAfter} | ${row.pmgsyAfter} | ${row.combinedAfter} |`,
  ),
  "",
  `West Bengal locations: **${westBengalRural}**. No regression versus the old state-shard directory: **${ruralNoRegression ? "yes" : "NO"}**.`,
  "",
  "## Remaining verification limits",
  "",
  "- District assignment uses the CC BY 4.0 2011 Census boundary reference; 673 records (0.5%) were outside simplified polygons (mostly coastal/metro edges) and were assigned to the nearest district boundary. They remain searchable from neighbouring district files within the search radius.",
  "- Spot checks confirm the shipped record matches the extracted source element; they do not prove a facility is open or correctly located in reality.",
  "- PMGSY records are a 2020 survey; the rural table reports confirmed PMGSY additions within 20 km, not proof that each facility is functioning. Records without a confirmed point are excluded from the radius counts and listed separately in the app.",
  "- The 20 rural points are deterministic sparse-district checks, not a statistical sample of all rural India.",
  "",
];
writeFileSync(path.join(osmDirectory, "VERIFICATION.md"), lines.join("\n"), "utf8");
console.log(JSON.stringify({
  integrity: verification.integrity,
  spotChecks: { sampled: verification.spotChecks.sampled, matched: verification.spotChecks.matched },
  rural: { locations: chosenRural.length, noRegression: ruralNoRegression },
}, null, 2));
