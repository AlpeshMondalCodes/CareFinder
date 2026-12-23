import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { districtForCoordinates } from "./build-osm-india-directory.mjs";

// Builds approximate pincode zones from the India Post pincode boundary
// GeoJSON published on data.gov.in (GODL-India) and mirrored at
// github.com/purushottammohanty/indiapost-gis. Only pincodes referenced by
// location-unconfirmed records are kept, each ring is simplified, and files
// are split by Census 2011 district so the app can lazy-load them.
//
// Usage:
//   node scripts/build-pincode-zones.mjs --input=<boundary.geojson> [--out-dir=...]

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name) => {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
};
const inputFile = arg("input");
if (!inputFile) throw new Error("Pass --input=<All India pincode boundary GeoJSON>.");
const outputDirectory = path.resolve(
  root,
  arg("out-dir") ?? path.join("public", "data", "pincode"),
);
const boundarySourceUrl = "https://www.data.gov.in/catalog/all-india-pincode-boundary-geo-json";
const boundaryMirrorUrl = "https://github.com/purushottammohanty/indiapost-gis";
const licenseUrl = "https://www.data.gov.in/terms-of-use";
const downloadedAt = arg("downloaded-at") ?? new Date().toISOString();
const simplifyTolerance = Number(arg("tolerance") ?? 0.003);

function compact(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "");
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

function extractPincode(...values) {
  for (const value of values) {
    const match = String(value ?? "").match(/\b(\d{6})\b/);
    if (match) return match[1];
  }
  return undefined;
}

function polygonArea(ring) {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[(index + 1) % ring.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area / 2);
}

function perpendicularDistance(point, start, end) {
  const [px, py] = point;
  const [ax, ay] = start;
  const [bx, by] = end;
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function simplifyRing(points, tolerance) {
  if (points.length <= 4) return points;
  const closed = points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1];
  const source = closed ? points.slice(0, -1) : points;
  if (source.length <= 4) return points;
  let maximum = 0;
  let splitIndex = 0;
  for (let index = 1; index < source.length - 1; index += 1) {
    const distance = perpendicularDistance(source[index], source[0], source[source.length - 1]);
    if (distance > maximum) {
      maximum = distance;
      splitIndex = index;
    }
  }
  if (maximum > tolerance) {
    const left = simplifyRing(source.slice(0, splitIndex + 1), tolerance);
    const right = simplifyRing(source.slice(splitIndex), tolerance);
    return [...left.slice(0, -1), ...right];
  }
  return [source[0], source[source.length - 1]];
}

function roundPoint(point) {
  return [Math.round(point[0] * 1e4) / 1e4, Math.round(point[1] * 1e4) / 1e4];
}

function simplifyPolygon(polygon) {
  return polygon.map((ring, index) => {
    const simplified = simplifyRing(ring, simplifyTolerance).map(roundPoint);
    if (index === 0 && simplified.length < 4) return ring.map(roundPoint);
    if (simplified[0][0] !== simplified[simplified.length - 1][0] || simplified[0][1] !== simplified[simplified.length - 1][1]) {
      simplified.push(simplified[0]);
    }
    return simplified;
  });
}

function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") return [geometry.coordinates];
  if (geometry.type === "MultiPolygon") return geometry.coordinates;
  return [];
}

function ringCentroid(ring) {
  const points = ring.length > 1 ? ring.slice(0, -1) : ring;
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point[0];
    y += point[1];
  }
  return { lon: x / points.length, lat: y / points.length };
}

// --- read sources --------------------------------------------------------
const boundary = JSON.parse(readFileSync(path.resolve(root, inputFile), "utf8"));
const byPincode = new Map();
for (const feature of boundary.features ?? []) {
  const pincode = String(feature.properties?.Pincode ?? "").trim();
  if (!/^\d{6}$/.test(pincode)) continue;
  const bucket = byPincode.get(pincode) ?? [];
  bucket.push(...polygonsOf(feature.geometry));
  byPincode.set(pincode, bucket);
}

const recordCounts = new Map();
let totalRecords = 0;
let recordsWithPincode = 0;
const hospitalManifest = JSON.parse(
  readFileSync(path.join(root, "public", "data", "hospital-directory", "index.json"), "utf8"),
);
for (const layer of hospitalManifest.layers) {
  const file = JSON.parse(readFileSync(path.join(root, "public", "data", "hospital-directory", layer.file), "utf8"));
  for (const record of file.records) {
    if (record.locationConfirmed !== false) continue;
    totalRecords += 1;
    const pincode = extractPincode(record.address, record.village);
    if (pincode) {
      recordCounts.set(pincode, (recordCounts.get(pincode) ?? 0) + 1);
      recordsWithPincode += 1;
    }
  }
}
const pmgsyUnconfirmed = JSON.parse(
  readFileSync(path.join(root, "public", "data", "pmgsy", "india-directory", "unconfirmed.json"), "utf8"),
);
for (const record of pmgsyUnconfirmed.records) {
  totalRecords += 1;
  const pincode = extractPincode(record.address, record.habitation, record.block);
  if (pincode) {
    recordCounts.set(pincode, (recordCounts.get(pincode) ?? 0) + 1);
    recordsWithPincode += 1;
  }
}

// --- assign pincode zones to districts -----------------------------------
const zonesByDistrict = new Map();
const pincodeDistricts = new Map();
let pincodesWithBoundary = 0;
let pincodesWithoutBoundary = 0;
let recordsInZones = 0;
for (const [pincode, count] of recordCounts) {
  const polygons = byPincode.get(pincode);
  if (!polygons || polygons.length === 0) {
    pincodesWithoutBoundary += 1;
    continue;
  }
  const simplified = polygons.map(simplifyPolygon).filter((polygon) => polygon[0]?.length >= 4);
  if (simplified.length === 0) {
    pincodesWithoutBoundary += 1;
    continue;
  }
  const centroid = ringCentroid(simplified[0][0]);
  const assignment = districtForCoordinates(centroid);
  if (!assignment) {
    pincodesWithoutBoundary += 1;
    continue;
  }
  const key = `${assignment.state}|${assignment.district}`;
  pincodeDistricts.set(pincode, key);
  const bucket = zonesByDistrict.get(key) ?? { state: assignment.state, district: assignment.district, zones: [], noPincodeCount: 0 };
  bucket.zones.push({
    pincode,
    count,
    geometry: { type: "MultiPolygon", coordinates: simplified },
  });
  zonesByDistrict.set(key, bucket);
  pincodesWithBoundary += 1;
  recordsInZones += count;
}

// Records without a usable pincode zone fall back to their reported district
// when that label can be matched to a Census 2011 district.
const districtNames = JSON.parse(
  readFileSync(path.join(root, "public", "data", "osm", "india-directory", "index.json"), "utf8"),
).layers.map((layer) => ({ state: layer.state, district: layer.district, key: compact(layer.district) }));
function matchDistrict(reportedState, reportedDistrict) {
  const districtKey = compact(reportedDistrict);
  if (!districtKey) return undefined;
  const candidates = districtNames.filter(
    (row) =>
      row.key === districtKey ||
      (districtKey.length >= 5 && row.key.length >= 5 && (row.key.includes(districtKey) || districtKey.includes(row.key))),
  );
  if (candidates.length <= 1) return candidates[0];
  const stateKey = compact(reportedState);
  return candidates.find((row) => compact(row.state) === stateKey) ?? candidates[0];
}
let noPincodeMatched = 0;
let noPincodeUnmatched = 0;
function addFallback(state, district) {
  const match = matchDistrict(state, district);
  if (!match) {
    noPincodeUnmatched += 1;
    return;
  }
  const key = `${match.state}|${match.district}`;
  const bucket = zonesByDistrict.get(key) ?? { state: match.state, district: match.district, zones: [], noPincodeCount: 0 };
  bucket.noPincodeCount += 1;
  zonesByDistrict.set(key, bucket);
  noPincodeMatched += 1;
}
for (const layer of hospitalManifest.layers) {
  const file = JSON.parse(readFileSync(path.join(root, "public", "data", "hospital-directory", layer.file), "utf8"));
  for (const record of file.records) {
    if (record.locationConfirmed !== false) continue;
    if (extractPincode(record.address, record.village)) continue;
    addFallback(layer.state, record.district);
  }
}
for (const record of pmgsyUnconfirmed.records) {
  if (extractPincode(record.address, record.habitation, record.block)) continue;
  addFallback(record.reportedState, record.reportedDistrict);
}

// --- write files --------------------------------------------------------
rmSync(outputDirectory, { recursive: true, force: true });
mkdirSync(outputDirectory, { recursive: true });
const layers = [];
for (const bucket of [...zonesByDistrict.values()].sort(
  (a, b) => a.state.localeCompare(b.state) || a.district.localeCompare(b.district),
)) {
  bucket.zones.sort((a, b) => b.count - a.count || a.pincode.localeCompare(b.pincode));
  const coordinates = bucket.zones.flatMap((zone) =>
    zone.geometry.coordinates.flatMap((polygon) => polygon.flat()),
  );
  const bbox = {
    minLat: Math.min(...coordinates.map((point) => point[1])),
    minLon: Math.min(...coordinates.map((point) => point[0])),
    maxLat: Math.max(...coordinates.map((point) => point[1])),
    maxLon: Math.max(...coordinates.map((point) => point[0])),
  };
  const relativeFile = `zones/${slug(bucket.state)}/${slug(bucket.district)}.json`;
  const absoluteFile = path.join(outputDirectory, relativeFile);
  mkdirSync(path.dirname(absoluteFile), { recursive: true });
  writeFileSync(
    absoluteFile,
    `${JSON.stringify(
      {
        state: bucket.state,
        district: bucket.district,
        zones: bucket.zones,
        noPincodeCount: bucket.noPincodeCount,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  layers.push({
    id: `pincode-${slug(bucket.state)}-${slug(bucket.district)}`,
    state: bucket.state,
    district: bucket.district,
    file: relativeFile,
    bbox,
    pincodeCount: bucket.zones.length,
    recordCount: bucket.zones.reduce((sum, zone) => sum + zone.count, 0),
    noPincodeCount: bucket.noPincodeCount,
  });
}

const manifest = {
  version: 1,
  name: "Approximate pincode zones for location-unconfirmed records",
  sourceUrl: boundarySourceUrl,
  mirrorUrl: boundaryMirrorUrl,
  license: "GODL-India",
  licenseUrl,
  attribution: "India Post pincode boundaries via data.gov.in",
  downloadedAt,
  dataNote:
    "Pincode polygons are simplified and grouped by the Census 2011 district containing their centroid. They are approximate zones, not facility locations.",
  pincodeDistricts: Object.fromEntries([...pincodeDistricts.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
  diagnostics: {
    sourcePincodes: byPincode.size,
    referencedPincodes: recordCounts.size,
    pincodesWithBoundary,
    pincodesWithoutBoundary,
    recordsConsidered: totalRecords,
    recordsWithPincode,
    recordsInZones,
    noPincodeMatched,
    noPincodeUnmatched,
  },
  layers,
};
writeFileSync(path.join(outputDirectory, "index.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(JSON.stringify(manifest.diagnostics, null, 2));

