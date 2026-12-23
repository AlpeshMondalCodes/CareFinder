import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  cleanText,
  parseCsv,
  validateCoordinateAgainstStateDistrict,
} from "./build-hospital-directory.mjs";
import { canonicalStates, districtForCoordinates } from "./build-osm-india-directory.mjs";
import { isNonHealthFacilityName } from "./lib/facility-names.mjs";

// Builds a per-district PMGSY rural health directory from the cleaned state
// CSV files published at github.com/pratapvardhan/rural-facilities-pmgsy.
// Only Medical rows for PHC/CHC/Bedded Hospital are imported; Veterinary
// Hospital rows are deliberately excluded. Coordinates are validated against
// the same Census 2011 reference used by the other local sources. Records that
// cannot be confirmed are written to a separate unconfirmed.json list instead
// of being given invented coordinates.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name) => {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
};

const inputDir = path.resolve(root, arg("input-dir") ?? path.join(root, "data", "pmgsy"));
const osmDirectory = path.resolve(root, arg("osm-dir") ?? path.join(root, "public", "data", "osm", "india-directory"));
const hospitalDirectory = path.resolve(
  root,
  arg("hospital-dir") ?? path.join(root, "public", "data", "hospital-directory"),
);
const outputDirectory = path.resolve(
  root,
  arg("out-dir") ?? path.join(root, "public", "data", "pmgsy", "india-directory"),
);
const downloadedAt = arg("downloaded-at") ?? new Date().toISOString();

const sourceRepository = "https://github.com/pratapvardhan/rural-facilities-pmgsy";
const rawBase =
  "https://raw.githubusercontent.com/pratapvardhan/rural-facilities-pmgsy/master/";
const dataDate = "2020-12-21";
const license = "GODL-India";
const licenseUrl = "https://www.data.gov.in/terms-of-use";
const attribution = "PMGSY Rural Facilities Dataset, Ministry of Rural Development 2020";

const includedSubcategories = new Map([
  ["Primary Health Centre", "clinic"],
  ["Community Health Centre", "hospital"],
  ["Bedded Hospital", "hospital"],
]);
const excludedSubcategories = ["Veterinary Hospital"];


const indiaBounds = { minLat: 6, maxLat: 37.2, minLon: 68, maxLon: 97.5 };
const mergeDistanceKm = 0.2;
const mergeNameSimilarity = 0.86;

function compact(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "");
}

const stateKeyAliases = new Map([
  ["pondicherry", "puducherry"],
  ["orissa", "odisha"],
  ["andamanandnicobarislands", "andamanandnicobar"],
  ["nctofdelhi", "delhi"],
]);

function stateKey(value) {
  const key = compact(value);
  return stateKeyAliases.get(key) ?? key;
}

function slug(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function haversineKm(a, b) {
  const toRad = (value) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371.0088 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function cellKey(coordinates) {
  return `${Math.floor(coordinates.lat / 0.02)}:${Math.floor(coordinates.lon / 0.02)}`;
}

function nearbyCellKeys(coordinates) {
  const [latCell, lonCell] = cellKey(coordinates).split(":").map(Number);
  const keys = [];
  for (let latOffset = -1; latOffset <= 1; latOffset += 1) {
    for (let lonOffset = -1; lonOffset <= 1; lonOffset += 1) {
      keys.push(`${latCell + latOffset}:${lonCell + lonOffset}`);
    }
  }
  return keys;
}

function normalizeFacilityName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(
      /\b(primary health centre|community health centre|bedded hospital|phc|chc|hospital|govt|government|rural|the)\b/g,
      " ",
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function levenshteinSimilarity(left, right) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  const rows = left.length + 1;
  const columns = right.length + 1;
  let previous = Array.from({ length: columns }, (_, index) => index);
  for (let row = 1; row < rows; row += 1) {
    const current = [row];
    for (let column = 1; column < columns; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return 1 - previous[right.length] / Math.max(left.length, right.length);
}

function nameSimilarity(left, right) {
  const a = normalizeFacilityName(left);
  const b = normalizeFacilityName(right);
  if (!a || !b) return 0;
  return levenshteinSimilarity(a, b);
}

function villageMatches(pmgsyHabitation, otherText) {
  const habitation = compact(pmgsyHabitation);
  const text = compact(otherText);
  if (!habitation || habitation.length < 3 || !text) return false;
  return text.includes(habitation) || habitation.includes(text.slice(0, Math.max(3, text.length)));
}

function addToIndex(index, coordinates, value) {
  const key = cellKey(coordinates);
  const bucket = index.get(key) ?? [];
  bucket.push(value);
  index.set(key, bucket);
}

function candidatesNear(index, coordinates) {
  return nearbyCellKeys(coordinates).flatMap((key) => index.get(key) ?? []);
}

// --- reference data ------------------------------------------------------
const osmManifest = JSON.parse(readFileSync(path.join(osmDirectory, "index.json"), "utf8"));
const osmSpatialIndex = new Map();
let osmIndexed = 0;
for (const layer of osmManifest.layers) {
  const file = JSON.parse(readFileSync(path.join(osmDirectory, layer.file), "utf8"));
  for (const record of file.records) {
    addToIndex(osmSpatialIndex, record.coordinates, {
      name: record.name,
      coordinates: record.coordinates,
      category: record.category,
      state: layer.state,
      district: layer.district,
      address: record.address ?? "",
    });
    osmIndexed += 1;
  }
}

const hospitalManifest = JSON.parse(readFileSync(path.join(hospitalDirectory, "index.json"), "utf8"));
const hospitalSpatialIndex = new Map();
const hospitalUnconfirmedByDistrict = new Map();
let hospitalConfirmedIndexed = 0;
let hospitalUnconfirmedIndexed = 0;
for (const layer of hospitalManifest.layers) {
  const file = JSON.parse(readFileSync(path.join(hospitalDirectory, layer.file), "utf8"));
  for (const record of file.records) {
    const key = `${stateKey(layer.state)}|${compact(record.district)}`;
    if (record.locationConfirmed === false || !record.coordinates) {
      const bucket = hospitalUnconfirmedByDistrict.get(key) ?? [];
      bucket.push({ name: record.name, address: record.address ?? "" });
      hospitalUnconfirmedByDistrict.set(key, bucket);
      hospitalUnconfirmedIndexed += 1;
    } else {
      addToIndex(hospitalSpatialIndex, record.coordinates, {
        name: record.name,
        coordinates: record.coordinates,
        category: record.category,
        state: layer.state,
        district: record.district,
        address: record.address ?? "",
      });
      hospitalConfirmedIndexed += 1;
    }
  }
}

// --- PMGSY CSV import ----------------------------------------------------
const csvFiles = readdirSync(inputDir)
  .filter((file) => /^pmgsy_facilities_.*\.csv$/i.test(file))
  .sort();
if (csvFiles.length === 0) {
  throw new Error(`No PMGSY CSV files found in ${inputDir}`);
}

const diagnostics = {
  csvFiles: csvFiles.length,
  csvRows: 0,
  medicalRows: 0,
  keptMedicalRows: 0,
  removedNonHealthByName: 0,
  skippedMissingName: 0,
  invalidCoordinates: 0,
  outsideDistrictBoundaries: 0,
  stateMismatch: 0,
  districtMismatch: 0,
  confirmedRecords: 0,
  unconfirmedRecords: 0,
  duplicatesWithinSource: 0,
  duplicatesAgainstOsm: 0,
  duplicatesAgainstHospitalDirectory: 0,
  duplicatesAgainstHospitalDirectoryUnconfirmed: 0,
  osmRecordsCompared: osmIndexed,
  hospitalConfirmedCompared: hospitalConfirmedIndexed,
  hospitalUnconfirmedCompared: hospitalUnconfirmedIndexed,
};
const subcategoryCounts = new Map();
const removedNonHealthNames = new Map();
const statesWithCsv = new Set();
const confirmedByDistrict = new Map();
const unconfirmedRecords = [];
const pmgsySpatialIndex = new Map();
const pmgsyUnconfirmedKeys = new Set();

function districtBucket(state, district) {
  const key = `${state}|${district}`;
  const existing = confirmedByDistrict.get(key);
  if (existing) return existing;
  const created = { state, district, records: [] };
  confirmedByDistrict.set(key, created);
  return created;
}

for (const fileName of csvFiles) {
  const rows = parseCsv(readFileSync(path.join(inputDir, fileName), "utf8"));
  diagnostics.csvRows += rows.length;
  const sourceUrl = `${rawBase}${fileName}`;
  const fileState = fileName
    .replace(/^pmgsy_facilities_/i, "")
    .replace(/\.csv$/i, "")
    .replace(/_/g, " ");

  for (const row of rows) {
    if (String(row.facility_category ?? "").trim() !== "Medical") continue;
    diagnostics.medicalRows += 1;
    const subcategory = String(row.facility_subcategory ?? "").trim();
    subcategoryCounts.set(subcategory, (subcategoryCounts.get(subcategory) ?? 0) + 1);
    if (!includedSubcategories.has(subcategory)) continue;
    diagnostics.keptMedicalRows += 1;

    const name = cleanText(row.facility_name);
    if (!name) {
      diagnostics.skippedMissingName += 1;
      continue;
    }
    if (isNonHealthFacilityName(name)) {
      diagnostics.removedNonHealthByName += 1;
      removedNonHealthNames.set(name, (removedNonHealthNames.get(name) ?? 0) + 1);
      continue;
    }
    const reportedState = cleanText(row.state) || fileState;
    statesWithCsv.add(reportedState);
    const reportedDistrict = cleanText(row.district) || "(unknown)";
    const block = cleanText(row.block);
    const habitation = cleanText(row.habitation_name);
    const address = cleanText(row.address);
    const category = includedSubcategories.get(subcategory);
    const sourceRecordId = createHash("sha1")
      .update(
        [
          reportedState,
          reportedDistrict,
          row.habitation_id ?? "",
          name,
          subcategory,
          row.lattitude ?? "",
          row.longitude ?? "",
        ].join("|"),
      )
      .digest("hex")
      .slice(0, 16);

    const lat = Number(row.lattitude);
    const lon = Number(row.longitude);
    const hasUsableCoordinates =
      String(row.lattitude ?? "").trim() !== "" &&
      String(row.longitude ?? "").trim() !== "" &&
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat !== 0 &&
      lon !== 0 &&
      lat >= indiaBounds.minLat &&
      lat <= indiaBounds.maxLat &&
      lon >= indiaBounds.minLon &&
      lon <= indiaBounds.maxLon;
    let reason = "";
    let coordinates;
    if (!hasUsableCoordinates) {
      reason = "invalidCoordinates";
      diagnostics.invalidCoordinates += 1;
    } else {
      const validation = validateCoordinateAgainstStateDistrict(
        { lat, lon },
        reportedState,
        reportedDistrict,
      );
      if (!validation.confirmed) {
        reason = validation.reason;
        if (reason === "outsideDistrictBoundaries") diagnostics.outsideDistrictBoundaries += 1;
        else if (reason === "stateMismatch") diagnostics.stateMismatch += 1;
        else if (reason === "districtMismatch") diagnostics.districtMismatch += 1;
      } else {
        coordinates = { lat, lon };
      }
    }

    if (coordinates) {
      const assignment = districtForCoordinates(coordinates);
      if (!assignment) {
        reason = "unassignedDistrict";
        coordinates = undefined;
      } else {
        const duplicateWithinSource = candidatesNear(pmgsySpatialIndex, coordinates).find(
          (candidate) =>
            haversineKm(candidate.coordinates, coordinates) <= mergeDistanceKm &&
            nameSimilarity(candidate.name, name) >= mergeNameSimilarity,
        );
        if (duplicateWithinSource) {
          diagnostics.duplicatesWithinSource += 1;
          continue;
        }
        const duplicateOsm = candidatesNear(osmSpatialIndex, coordinates).find(
          (candidate) =>
            candidate.category !== "practice" &&
            haversineKm(candidate.coordinates, coordinates) <= mergeDistanceKm &&
            nameSimilarity(candidate.name, name) >= mergeNameSimilarity,
        );
        if (duplicateOsm) {
          diagnostics.duplicatesAgainstOsm += 1;
          continue;
        }
        const duplicateHospital = candidatesNear(hospitalSpatialIndex, coordinates).find(
          (candidate) =>
            haversineKm(candidate.coordinates, coordinates) <= mergeDistanceKm &&
            nameSimilarity(candidate.name, name) >= mergeNameSimilarity,
        );
        if (duplicateHospital) {
          diagnostics.duplicatesAgainstHospitalDirectory += 1;
          continue;
        }

        const record = {
          id: `pmgsy/${sourceRecordId}`,
          name,
          category,
          coordinates,
          specialties: [subcategory],
          facilityType: subcategory,
          reportedState,
          reportedDistrict,
          ...(block ? { block } : {}),
          ...(habitation ? { habitation } : {}),
          ...(address ? { address } : {}),
          sourceUrl,
          dataDate,
        };
        districtBucket(assignment.state, assignment.district).records.push(record);
        addToIndex(pmgsySpatialIndex, coordinates, { name, coordinates });
        diagnostics.confirmedRecords += 1;
        continue;
      }
    }

    const unconfirmedKey = `${stateKey(reportedState)}|${compact(reportedDistrict)}|${compact(name)}`;
    if (pmgsyUnconfirmedKeys.has(unconfirmedKey)) {
      diagnostics.duplicatesWithinSource += 1;
      continue;
    }
    const hospitalKey = `${stateKey(reportedState)}|${compact(reportedDistrict)}`;
    const duplicateHospitalUnconfirmed = (hospitalUnconfirmedByDistrict.get(hospitalKey) ?? []).some(
      (candidate) =>
        compact(candidate.name) === compact(name) ||
        nameSimilarity(candidate.name, name) >= 0.95,
    );
    if (duplicateHospitalUnconfirmed) {
      diagnostics.duplicatesAgainstHospitalDirectoryUnconfirmed += 1;
      continue;
    }
    pmgsyUnconfirmedKeys.add(unconfirmedKey);
    unconfirmedRecords.push({
      id: `pmgsy/${sourceRecordId}`,
      name,
      category,
      facilityType: subcategory,
      reportedState,
      reportedDistrict,
      ...(block ? { block } : {}),
      ...(habitation ? { habitation } : {}),
      ...(address ? { address } : {}),
      reason,
      sourceUrl,
      dataDate,
    });
    diagnostics.unconfirmedRecords += 1;
  }
}

// --- write per-district files --------------------------------------------
rmSync(outputDirectory, { recursive: true, force: true });
mkdirSync(outputDirectory, { recursive: true });

const layers = [];
for (const bucket of [...confirmedByDistrict.values()].sort(
  (a, b) => a.state.localeCompare(b.state) || a.district.localeCompare(b.district),
)) {
  const records = bucket.records.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const bbox = {
    minLat: Math.min(...records.map((record) => record.coordinates.lat)),
    minLon: Math.min(...records.map((record) => record.coordinates.lon)),
    maxLat: Math.max(...records.map((record) => record.coordinates.lat)),
    maxLon: Math.max(...records.map((record) => record.coordinates.lon)),
  };
  const relativeFile = `districts/${slug(bucket.state)}/${slug(bucket.district)}.json`;
  const absoluteFile = path.join(outputDirectory, relativeFile);
  mkdirSync(path.dirname(absoluteFile), { recursive: true });
  writeFileSync(
    absoluteFile,
    `${JSON.stringify({ state: bucket.state, district: bucket.district, records }, null, 2)}\n`,
    "utf8",
  );
  layers.push({
    id: `pmgsy-${slug(bucket.state)}-${slug(bucket.district)}`,
    state: bucket.state,
    district: bucket.district,
    bbox,
    file: relativeFile,
    count: records.length,
    retrievedAt: dataDate,
  });
}

const sortedUnconfirmed = unconfirmedRecords.sort(
  (a, b) =>
    a.reportedState.localeCompare(b.reportedState) ||
    a.reportedDistrict.localeCompare(b.reportedDistrict) ||
    a.name.localeCompare(b.name) ||
    a.id.localeCompare(b.id),
);
writeFileSync(
  path.join(outputDirectory, "unconfirmed.json"),
  `${JSON.stringify(
    {
      sourceUrl: sourceRepository,
      dataDate,
      license,
      recordCount: sortedUnconfirmed.length,
      records: sortedUnconfirmed,
    },
    null,
    2,
  )}\n`,
  "utf8",
);

const csvStateKeys = new Set([...statesWithCsv].map(stateKey));
const missingStates = canonicalStates.filter((state) => !csvStateKeys.has(stateKey(state)));

const manifest = {
  version: 1,
  name: "PMGSY rural health facilities",
  sourceUrl: sourceRepository,
  sourceCsvBase: rawBase,
  license,
  licenseUrl,
  attribution,
  dataDate,
  downloadedAt,
  districtReference: osmManifest.districtReference,
  medicalFilter: {
    category: "Medical",
    includedSubcategories: [...includedSubcategories.keys()],
    excludedSubcategories,
  },
  unconfirmedFile: "unconfirmed.json",
  diagnostics: {
    ...diagnostics,
    statesWithCsv: statesWithCsv.size,
    missingStates,
    subcategoryCounts: Object.fromEntries([...subcategoryCounts.entries()].sort((a, b) => b[1] - a[1])),
    removedNonHealthNameCounts: Object.fromEntries(
      [...removedNonHealthNames.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60),
    ),
  },
  layers,
};
writeFileSync(path.join(outputDirectory, "index.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

console.log(
  JSON.stringify(
    {
      keptMedicalRows: diagnostics.keptMedicalRows,
      confirmed: diagnostics.confirmedRecords,
      unconfirmed: diagnostics.unconfirmedRecords,
      duplicates: {
        withinSource: diagnostics.duplicatesWithinSource,
        osm: diagnostics.duplicatesAgainstOsm,
        hospital: diagnostics.duplicatesAgainstHospitalDirectory,
        hospitalUnconfirmed: diagnostics.duplicatesAgainstHospitalDirectoryUnconfirmed,
      },
      districtLayers: layers.length,
      missingStates,
    },
    null,
    2,
  ),
);
