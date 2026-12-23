import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Builds the self-hosted OpenStreetMap India directory shipped in
// public/data/osm/india-directory/. Bulk OSM data must NOT be pulled from the
// public Overpass instance (it asks automated/heavy users to run their own
// instance or use bulk extracts). Instead, process a Geofabrik India/zonal
// extract locally, e.g.:
//
//   osmium tags-filter <zone>.osm.pbf \
//     nwr/healthcare nwr/amenity=hospital nwr/amenity=clinic nwr/amenity=doctors \
//     -o <zone>.osm.pbf
//   osmium export <zone>.osm.pbf -o <zone>.json --output-format=geojson
//
// or use scripts/extract-osm-healthcare.py (pyosmium) which emits the
// Overpass-style { "elements": [...] } JSON this script consumes directly.
// Then run:
//
//   npm run osm-india:build -- --input-dir=<directory-with-json-files>
//
// Records are assigned to exactly one Census 2011 district file using the
// CC BY 4.0 DataMeet district boundaries bundled in
// scripts/data/india-districts-2011.json. Telangana and Ladakh are split out
// of the 2011 Andhra Pradesh / Jammu & Kashmir polygons, and the merged
// Dadra and Nagar Haveli and Daman and Diu UT uses both 2011 units. Districts
// created after 2011 are not separately delineated; their facilities fall in
// the 2011 parent district file. Files are fetch units: the adapter loads
// every district whose bounding box is within the search radius, so border
// facilities are never lost to a single containing district.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const inputArgument = process.argv.find((argument) => argument.startsWith("--input-dir="));
const retrievedAtArgument = process.argv.find((argument) => argument.startsWith("--retrieved-at="));
const outputDirectory = path.join(root, "public", "data", "osm", "india-directory");
const districtsDirectory = path.join(outputDirectory, "districts");
const oldLayersDirectory = path.join(outputDirectory, "layers");
const attribution = "© OpenStreetMap contributors";
const license = "ODbL-1.0";
const licenseUrl = "https://opendatacommons.org/licenses/odbl/1-0/";
const sourceUrl = "https://download.geofabrik.de/asia/india.html";
const indiaBounds = { minLat: 6, maxLat: 37.2, minLon: 68, maxLon: 97.5 };
const maxDistrictBytes = 1024 * 1024;
// An India-wide directory is ~21 MiB sanitized at current OSM completeness;
// the cap only guards against accidental runaway inputs.
const maxTotalBytes = 24 * 1024 * 1024;
const districtReferenceRetrievedAt = "2026-12-23";

// Keep in sync with supportedHealthcareTypes / getCategory in src/lib/places.ts.
const supportedHealthcareTypes = new Set([
  "alternative", "audiologist", "birthing_centre", "blood_bank", "blood_donation",
  "blood_transfusion", "centre", "clinic", "counsellor", "dentist", "doctor",
  "doctors", "health_post", "healthcare_centre", "hospital", "laboratory", "midwife",
  "nurse", "occupational_therapist", "ophthalmologist", "optometrist", "pharmacy",
  "physician", "physiotherapist", "psychologist", "psychotherapist", "rehabilitation",
  "sample_collection", "social_facility", "specialist", "speech_therapist",
  "vaccination_centre",
]);
const categoryLabels = { practice: "Doctor practice", clinic: "Clinic", hospital: "Hospital", other: "Healthcare place" };

const referenceStateNames = new Map([
  ["Andaman & Nicobar Island", "Andaman and Nicobar Islands"],
  ["Arunanchal Pradesh", "Arunachal Pradesh"],
  ["Dadara & Nagar Havelli", "Dadra and Nagar Haveli and Daman and Diu"],
  ["Daman & Diu", "Dadra and Nagar Haveli and Daman and Diu"],
  ["Jammu & Kashmir", "Jammu and Kashmir"],
  ["NCT of Delhi", "Delhi"],
]);
const telanganaDistricts2011 = new Set([
  "adilabad", "hyderabad", "karimnagar", "khammam", "mahbubnagar",
  "medak", "nalgonda", "nizamabad", "rangareddy", "warangal",
]);
const ladakhDistricts2011 = new Set(["kargil", "leh (ladakh)"]);

export const canonicalStates = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
  "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands",
  "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
  "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidCoordinates(point) {
  return (
    isRecord(point) &&
    typeof point.lat === "number" &&
    typeof point.lon === "number" &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lon) &&
    point.lat >= indiaBounds.minLat &&
    point.lat <= indiaBounds.maxLat &&
    point.lon >= indiaBounds.minLon &&
    point.lon <= indiaBounds.maxLon
  );
}

function trimmedTag(tags, ...keys) {
  for (const key of keys) {
    const value = tags[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 500);
  }
  return undefined;
}

function categoryForTags(tags) {
  const healthcare = tags.healthcare?.toLowerCase();
  const amenity = tags.amenity?.toLowerCase();
  if (healthcare === "hospital" || amenity === "hospital") return "hospital";
  if (healthcare === "clinic" || amenity === "clinic") return "clinic";
  if (
    healthcare === "doctor" || healthcare === "doctors" || healthcare === "physician" ||
    healthcare === "specialist" || amenity === "doctors"
  ) {
    return "practice";
  }
  return "other";
}

function isSupported(tags) {
  const healthcare = tags.healthcare?.trim().toLowerCase();
  const amenity = tags.amenity?.trim().toLowerCase();
  return (
    (healthcare !== undefined && supportedHealthcareTypes.has(healthcare)) ||
    amenity === "hospital" || amenity === "clinic" || amenity === "doctors"
  );
}

function buildAddress(tags) {
  const street = [trimmedTag(tags, "addr:housenumber"), trimmedTag(tags, "addr:street")]
    .filter(Boolean)
    .join(" ");
  const locality = [
    trimmedTag(tags, "addr:suburb"),
    trimmedTag(tags, "addr:city", "addr:town", "addr:village"),
    trimmedTag(tags, "addr:district"),
    trimmedTag(tags, "addr:postcode"),
  ].filter((part, index, parts) => part && parts.indexOf(part) === index);
  return [street, ...locality].filter(Boolean).join(", ") || undefined;
}

function websiteUrl(value) {
  if (!value) return undefined;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function specialtiesFrom(tags) {
  const raw = trimmedTag(tags, "healthcare:speciality", "healthcare:specialty");
  if (!raw) return [];
  return raw.split(/[;,]/).map((v) => v.trim().slice(0, 40)).filter(Boolean).slice(0, 8);
}

/**
 * Sanitizes Overpass/extractor elements into directory records.
 * Returns { records, diagnostics } where records are deduplicated by
 * OpenStreetMap object ID. Records carry only the fields the adapter schema
 * allows, so anything not mapped here is dropped, never passed through.
 */
export function buildDirectoryRecords(elements) {
  const diagnostics = {
    inputElements: Array.isArray(elements) ? elements.length : 0,
    kept: 0,
    droppedNoCoordinates: 0,
    droppedInvalidCoordinates: 0,
    droppedUnsupported: 0,
    droppedMissingName: 0,
    duplicates: 0,
  };
  const byId = new Map();
  for (const candidate of elements ?? []) {
    if (
      !isRecord(candidate) ||
      !["node", "way", "relation"].includes(candidate.type) ||
      !Number.isSafeInteger(candidate.id) ||
      !isRecord(candidate.tags)
    ) {
      diagnostics.droppedUnsupported += 1;
      continue;
    }
    const coordinates =
      candidate.type === "node" && typeof candidate.lat === "number" && typeof candidate.lon === "number"
        ? { lat: candidate.lat, lon: candidate.lon }
        : candidate.center;
    if (!coordinates) {
      diagnostics.droppedNoCoordinates += 1;
      continue;
    }
    if (!isValidCoordinates(coordinates)) {
      diagnostics.droppedInvalidCoordinates += 1;
      continue;
    }
    const tags = candidate.tags;
    if (!isSupported(tags)) {
      diagnostics.droppedUnsupported += 1;
      continue;
    }
    const name = trimmedTag(tags, "name", "name:en");
    if (!name) {
      diagnostics.droppedMissingName += 1;
      continue;
    }
    const recordId = `${candidate.type}/${candidate.id}`;
    if (byId.has(recordId)) {
      diagnostics.duplicates += 1;
      continue;
    }
    const category = categoryForTags(tags);
    const address = buildAddress(tags);
    const phone = trimmedTag(tags, "phone", "contact:phone");
    const website = websiteUrl(trimmedTag(tags, "website", "contact:website"));
    const specialties = specialtiesFrom(tags);
    const wikidata = typeof tags.wikidata === "string" ? tags.wikidata.match(/^Q\d+$/i)?.[0].toUpperCase() : undefined;
    byId.set(recordId, {
      id: recordId,
      name,
      category,
      // 5 decimal places is ~1 m — ample for nodes and object centres, and
      // keeps the shipped JSON compact.
      coordinates: {
        lat: Math.round(coordinates.lat * 1e5) / 1e5,
        lon: Math.round(coordinates.lon * 1e5) / 1e5,
      },
      ...(address ? { address } : {}),
      ...(phone && /\d/.test(phone) ? { phone } : {}),
      ...(website ? { website } : {}),
      ...(specialties.length ? { specialties } : {}),
      ...(wikidata ? { wikidataId: wikidata } : {}),
    });
    diagnostics.kept += 1;
  }
  return { records: [...byId.values()], diagnostics };
}

function pointInRings(lon, lat, rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

function safeSlug(value) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "unknown";
}

function canonicalStateForDistrict(referenceState, district) {
  const key = district.trim().toLowerCase();
  if (referenceState === "Andhra Pradesh" && telanganaDistricts2011.has(key)) {
    return "Telangana";
  }
  if (referenceState === "Jammu & Kashmir" && ladakhDistricts2011.has(key)) {
    return "Ladakh";
  }
  return referenceStateNames.get(referenceState) ?? referenceState;
}

function buildDistrictReference() {
  const raw = JSON.parse(
    readFileSync(new URL("./data/india-districts-2011.json", import.meta.url), "utf8"),
  );
  const districts = [];
  const skippedPlaceholders = [];
  for (const entry of raw) {
    // The DataMeet shapefile has one unnamed placeholder polygon for Jammu &
    // Kashmir. It is not a district and overlaps real districts.
    if (/^data not available$/i.test(String(entry.district ?? "").trim())) {
      skippedPlaceholders.push(`${entry.state}: ${entry.district}`);
      continue;
    }
    const state = canonicalStateForDistrict(entry.state, entry.district);
    const district = String(entry.district).trim();
    const stateSlug = safeSlug(state);
    const districtSlug = safeSlug(district);
    const center = {
      lat: (entry.bbox[1] + entry.bbox[3]) / 2,
      lon: (entry.bbox[0] + entry.bbox[2]) / 2,
    };
    districts.push({
      id: `osm-${stateSlug}-${districtSlug}`,
      file: `districts/${stateSlug}/${districtSlug}.json`,
      state,
      district,
      referenceState: entry.state,
      referenceDistrict: entry.district,
      bbox: entry.bbox,
      rings: entry.rings,
      center,
      area: (entry.bbox[2] - entry.bbox[0]) * (entry.bbox[3] - entry.bbox[1]),
      stateSlug,
      districtSlug,
    });
  }
  return { districts, skippedPlaceholders };
}

const { districts: districtReference, skippedPlaceholders: districtPlaceholders } =
  buildDistrictReference();

function centroidOfRings(rings) {
  let lon = 0;
  let lat = 0;
  let count = 0;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      lon += x;
      lat += y;
      count += 1;
    }
  }
  return count ? { lat: lat / count, lon: lon / count } : { lat: 0, lon: 0 };
}

for (const district of districtReference) {
  district.center = centroidOfRings(district.rings);
}

function pointToSegmentDistanceSquared(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return (px - ax) ** 2 + (py - ay) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

function distanceToRingsSquared(lon, lat, rings) {
  const cosLat = Math.cos((lat * Math.PI) / 180);
  let minimum = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const ax = ring[j][0] * cosLat;
      const ay = ring[j][1];
      const bx = ring[i][0] * cosLat;
      const by = ring[i][1];
      const distance = pointToSegmentDistanceSquared(lon * cosLat, lat, ax, ay, bx, by);
      if (distance < minimum) minimum = distance;
    }
  }
  return minimum;
}

export function districtForCoordinates(coordinates) {
  if (!isValidCoordinates(coordinates)) return undefined;
  const { lat, lon } = coordinates;
  const containing = [];
  for (const district of districtReference) {
    const [minLon, minLat, maxLon, maxLat] = district.bbox;
    if (
      lat >= minLat && lat <= maxLat && lon >= minLon && lon <= maxLon &&
      pointInRings(lon, lat, district.rings)
    ) {
      containing.push(district);
    }
  }
  if (containing.length === 1) return { ...containing[0], assignment: "polygon" };
  if (containing.length > 1) {
    // Simplified 2011 borders can overlap slightly near boundaries. Choose the
    // district whose reference centre is closest to the point.
    containing.sort((a, b) => {
      const da = ((a.center.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2 + (a.center.lat - lat) ** 2;
      const db = ((b.center.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2 + (b.center.lat - lat) ** 2;
      return da - db || a.id.localeCompare(b.id);
    });
    return { ...containing[0], assignment: "overlap-nearest-centre" };
  }
  let nearest;
  let nearestDistance = Infinity;
  for (const district of districtReference) {
    const distance = distanceToRingsSquared(lon, lat, district.rings);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = district;
    }
  }
  return nearest ? { ...nearest, assignment: "nearest-boundary" } : undefined;
}

export function stateForCoordinates(coordinates) {
  return districtForCoordinates(coordinates)?.state;
}

export function stateSummaryFor(manifest) {
  const byState = new Map();
  for (const layer of manifest.layers) {
    const summary = byState.get(layer.state) ?? {
      state: layer.state,
      districts: 0,
      districtsWithRecords: 0,
      records: 0,
    };
    summary.districts += 1;
    if (layer.count > 0) summary.districtsWithRecords += 1;
    summary.records += layer.count;
    byState.set(layer.state, summary);
  }
  return [...byState.values()].sort((a, b) => a.state.localeCompare(b.state));
}

function directoryNotice(manifest) {
  const lines = [
    "# OpenStreetMap India directory notice",
    "",
    `Source: OpenStreetMap contributors, bulk extract via Geofabrik zonal downloads (${manifest.sourceUrl}).`,
    `Licence: ${manifest.license} (${manifest.licenseUrl})`,
    `Credit: ${attribution}`,
    `Data retrieved: ${manifest.retrievedAt}`,
    `Records: ${manifest.diagnostics.keptRecords} across ${manifest.layers.length} Census 2011 district files (${manifest.diagnostics.stateCount} states/UTs).`,
    "",
    "Only facility name, category, coordinates, address, phone/website/specialties when mapped in OpenStreetMap, and the OpenStreetMap object ID are included. Way/relation coordinates are object centres (approximate). Coverage follows OpenStreetMap completeness and is not a verified or complete register of rural facilities.",
    "",
    `District assignment uses Census 2011 district boundaries from DataMeet (CC BY 4.0, ${manifest.districtReference.source}; retrieved ${manifest.districtReference.retrievedAt}) as a reference only; those boundaries are not redistributed here. Districts created after 2011 are not separately delineated and fall under their 2011 parent district. The per-district coverage report is in COVERAGE.md and district-report.json.`,
    "",
    "| State / UT | District files | Districts with records | Records |",
    "|---|---:|---:|---:|",
    ...stateSummaryFor(manifest).map(
      (state) =>
        `| ${state.state} | ${state.districts} | ${state.districtsWithRecords} | ${state.records} |`,
    ),
    "",
    "Policy: https://www.openstreetmap.org/copyright and https://opendatacommons.org/licenses/odbl/1-0/",
    "",
  ];
  return lines.join("\n");
}

async function main() {
  if (!inputArgument) {
    throw new Error(
      "Pass --input-dir=<directory> containing Overpass-style JSON files ({elements:[...]}) extracted locally from Geofabrik/OSM bulk data. See the header of this script.",
    );
  }
  const inputDir = path.resolve(root, inputArgument.slice("--input-dir=".length));
  const files = (await readdir(inputDir)).filter((file) => file.endsWith(".json")).sort();
  if (files.length === 0) throw new Error(`No JSON input files found in ${inputDir}.`);
  if (districtReference.length === 0) throw new Error("District reference has no districts.");

  const elements = [];
  for (const file of files) {
    const value = JSON.parse(await readFile(path.join(inputDir, file), "utf8"));
    if (!isRecord(value) || !Array.isArray(value.elements)) {
      throw new Error(`${file} is not an Overpass-style {elements:[...]} file.`);
    }
    elements.push(...value.elements);
    console.log(`${file}: ${value.elements.length} elements`);
  }

  const { records, diagnostics } = buildDirectoryRecords(elements);
  const byDistrict = new Map(districtReference.map((district) => [district.id, []]));
  const assignmentCounts = { polygon: 0, "overlap-nearest-centre": 0, "nearest-boundary": 0, unassigned: 0 };
  for (const record of records) {
    const district = districtForCoordinates(record.coordinates);
    if (!district) {
      assignmentCounts.unassigned += 1;
      continue;
    }
    assignmentCounts[district.assignment] += 1;
    byDistrict.get(district.id)?.push(record);
  }

  const retrievedAt = retrievedAtArgument
    ? retrievedAtArgument.slice("--retrieved-at=".length)
    : new Date().toISOString();
  const layers = [];
  const generatedFiles = [];
  const stateSlugs = new Set();
  let totalBytes = 0;
  for (const district of districtReference) {
    const districtRecords = (byDistrict.get(district.id) ?? []).sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );
    const bbox = {
      minLat: district.bbox[1],
      minLon: district.bbox[0],
      maxLat: district.bbox[3],
      maxLon: district.bbox[2],
    };
    for (const record of districtRecords) {
      bbox.minLat = Math.min(bbox.minLat, record.coordinates.lat);
      bbox.minLon = Math.min(bbox.minLon, record.coordinates.lon);
      bbox.maxLat = Math.max(bbox.maxLat, record.coordinates.lat);
      bbox.maxLon = Math.max(bbox.maxLon, record.coordinates.lon);
    }
    const content = `${JSON.stringify({
      state: district.state,
      district: district.district,
      records: districtRecords,
    })}\n`;
    const size = Buffer.byteLength(content, "utf8");
    if (size > maxDistrictBytes) {
      throw new Error(
        `${district.district}, ${district.state} is ${size} bytes, over the ${maxDistrictBytes}-byte per-district limit.`,
      );
    }
    totalBytes += size;
    stateSlugs.add(district.stateSlug);
    layers.push({
      id: district.id,
      name: `OSM India - ${district.district}, ${district.state}`,
      state: district.state,
      district: district.district,
      referenceDistrict: district.referenceDistrict,
      bbox,
      file: district.file,
      count: districtRecords.length,
      retrievedAt,
    });
    generatedFiles.push({
      filePath: path.join(outputDirectory, district.file),
      content,
    });
  }
  if (totalBytes > maxTotalBytes) {
    throw new Error(`Sanitized directory is ${totalBytes} bytes; the ${maxTotalBytes}-byte total limit was exceeded.`);
  }
  const stateCount = new Set(layers.map((layer) => layer.state)).size;
  if (stateCount !== canonicalStates.length) {
    const present = new Set(layers.map((layer) => layer.state));
    const missing = canonicalStates.filter((state) => !present.has(state));
    throw new Error(`Expected ${canonicalStates.length} states/UTs, found ${stateCount}; missing: ${missing.join(", ")}`);
  }

  await mkdir(outputDirectory, { recursive: true });
  await rm(districtsDirectory, { recursive: true, force: true });
  await rm(oldLayersDirectory, { recursive: true, force: true });
  for (const generated of generatedFiles) {
    await mkdir(path.dirname(generated.filePath), { recursive: true });
    await writeFile(generated.filePath, generated.content, "utf8");
  }

  const digest = createHash("sha256")
    .update(generatedFiles.map((generated) => generated.content).join(""))
    .digest("hex")
    .slice(0, 16);
  const manifest = {
    version: 2,
    retrievedAt,
    sourceUrl,
    license,
    licenseUrl,
    attribution,
    districtReference: {
      name: "DataMeet Census 2011 district boundaries",
      source: "https://github.com/datameet/maps/tree/master/Districts/Census_2011",
      license: "CC BY 4.0",
      licenseUrl: "https://github.com/datameet/maps/blob/master/LICENSE",
      attribution: "DataMeet India community",
      retrievedAt: districtReferenceRetrievedAt,
      note: "Used only for district assignment; boundaries are not redistributed in public/. 640 districts after excluding one unnamed placeholder polygon; post-2011 districts are not separately delineated.",
    },
    contentHash: digest,
    diagnostics: {
      ...diagnostics,
      assignedByPolygon: assignmentCounts.polygon,
      assignedByOverlap: assignmentCounts["overlap-nearest-centre"],
      assignedToNearestBoundary: assignmentCounts["nearest-boundary"],
      unassignedRecords: assignmentCounts.unassigned,
      skippedReferencePlaceholders: districtPlaceholders.length,
      keptRecords: layers.reduce((sum, layer) => sum + layer.count, 0),
      stateCount,
      districtLayers: layers.length,
      districtsWithRecords: layers.filter((layer) => layer.count > 0).length,
      sanitizedBytes: totalBytes,
    },
    layers,
  };
  await writeFile(path.join(outputDirectory, "index.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  await writeFile(path.join(outputDirectory, "NOTICE.md"), directoryNotice(manifest), "utf8");
  console.log(JSON.stringify(manifest.diagnostics, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
