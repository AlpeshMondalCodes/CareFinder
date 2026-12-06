import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const inputArgument = process.argv.find((argument) => argument.startsWith("--input="));
const inputFile = inputArgument
  ? path.resolve(root, inputArgument.slice("--input=".length))
  : path.join(root, "hospital_directory.csv");
const outputDirectory = path.join(root, "public", "data", "hospital-directory");
const layersDirectory = path.join(outputDirectory, "layers");
const sourceUrl =
  "https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month";
const policyUrl = "https://www.data.gov.in/terms-of-use";
const permissionNote = "Self-hosting permission confirmed by the project maintainer.";
const licenseLabel = "Self-hosting permission confirmed";
const rightsVerifiedAt = "2026-12-06";
const corsVerifiedAt = process.env.HOSPITAL_DIRECTORY_CORS_VERIFIED_AT || null;
const retrievedAt = new Date().toISOString();
const maxRawBytes = 25 * 1024 * 1024;
const maxLayerBytes = 1024 * 1024;
const maxTotalBytes = 5 * 1024 * 1024;
const indiaBounds = { minLat: 6, maxLat: 37.2, minLon: 68, maxLon: 97.5 };
const searchRadiusMarginLatDegrees = 0.3;
const searchRadiusMarginLonDegrees = 0.4;
const sensitiveTextPattern = /@|https?:\/\/|(?:\+?\d[\d\s().-]{7,}\d)/i;

function normalizedKey(value) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted && character === "\"" && text[index + 1] === "\"") {
      field += "\"";
      index += 1;
    } else if (character === "\"") {
      quoted = !quoted;
    } else if (!quoted && character === ",") {
      row.push(field);
      field = "";
    } else if (!quoted && (character === "\n" || character === "\r")) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("The hospital directory CSV has an unterminated quoted field.");
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  const [header, ...records] = rows;
  if (!header) throw new Error("The hospital directory CSV is empty.");
  const keys = header.map(normalizedKey);
  return records.map((values) =>
    Object.fromEntries(keys.map((key, index) => [key, values[index] ?? ""])),
  );
}

function pick(row, fieldNames) {
  for (const fieldName of fieldNames) {
    const value = row[normalizedKey(fieldName)];
    if (typeof value === "string" && value.trim() && value.trim() !== "0") {
      return value.trim();
    }
  }
  return "";
}

function cleanText(value) {
  const cleaned = String(value ?? "").replace(/\s+/g, " ").trim();
  return cleaned && !sensitiveTextPattern.test(cleaned) ? cleaned : "";
}

function safeSlug(value) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "unknown";
}

function categoryFrom(careType, facilityName) {
  const normalized = careType.toLowerCase();
  if (/\b(hospital|nursing home|medical college|maternity)\b/.test(normalized)) {
    return "hospital";
  }
  if (/\b(clinic|dispensary|primary health|community health|health cent(re|er)|phc|chc)\b/.test(normalized)) {
    return "clinic";
  }
  const nameHint = facilityName.toLowerCase();
  if (/\b(hospital|nursing home)\b/.test(nameHint)) return "hospital";
  if (/\b(clinic|dispensary|phc|chc|uphc|uchc|health cent(re|er))\b/.test(nameHint)) {
    return "clinic";
  }
  return "other";
}

function stableId(state, name, category, address, lat, lon) {
  return createHash("sha256")
    .update(`${state.toLocaleLowerCase("en-IN")}|${name.toLocaleLowerCase("en-IN")}|${category}|${address}|${lat}|${lon}`)
    .digest("hex")
    .slice(0, 20);
}

function parseCoordinates(value) {
  const parts = value.split(",").map((part) => Number(part.trim()));
  if (
    parts.length !== 2 ||
    !Number.isFinite(parts[0]) ||
    !Number.isFinite(parts[1])
  ) {
    return undefined;
  }
  const [lat, lon] = parts;
  if (
    lat === 0 ||
    lon === 0 ||
    lat < indiaBounds.minLat ||
    lat > indiaBounds.maxLat ||
    lon < indiaBounds.minLon ||
    lon > indiaBounds.maxLon
  ) {
    return undefined;
  }
  return { lat, lon };
}

function toRecord(row, diagnostics) {
  const coordinates = parseCoordinates(pick(row, ["Location_Coordinates"]));
  if (!coordinates) {
    diagnostics.invalidCoordinates += 1;
    return undefined;
  }

  const name = cleanText(pick(row, ["Hospital_Name"]));
  if (!name) {
    diagnostics.missingNames += 1;
    return undefined;
  }

  const state = cleanText(pick(row, ["State"])) || "Unknown";
  const addressFields = [
    "Address_Original_First_Line",
    "Village",
    "Town",
    "Subtown",
    "Subdistrict",
    "District",
    "State",
  ];
  const addressParts = addressFields
    .map((field) => cleanText(pick(row, [field])))
    .filter((part, index, parts) => part && parts.indexOf(part) === index);
  const pincode = pick(row, ["Pincode"]);
  if (/^\d{6}$/.test(pincode) && pincode !== "000000") addressParts.push(pincode);
  const category = categoryFrom(pick(row, ["Hospital_Care_Type"]), name);
  const address = addressParts.join(", ");

  return {
    state,
    duplicateKey: `${name.toLocaleLowerCase("en-IN")}|${category}|${address}|${coordinates.lat}|${coordinates.lon}`,
    record: {
      id: stableId(state, name, category, address, coordinates.lat, coordinates.lon),
      name,
      category,
      coordinates,
      ...(address ? { address } : {}),
    },
  };
}

function boundsFor(records) {
  const latitudes = records.map((record) => record.coordinates.lat);
  const longitudes = records.map((record) => record.coordinates.lon);
  return {
    minLat: Math.max(indiaBounds.minLat, Math.min(...latitudes) - searchRadiusMarginLatDegrees),
    minLon: Math.max(indiaBounds.minLon, Math.min(...longitudes) - searchRadiusMarginLonDegrees),
    maxLat: Math.min(indiaBounds.maxLat, Math.max(...latitudes) + searchRadiusMarginLatDegrees),
    maxLon: Math.min(indiaBounds.maxLon, Math.max(...longitudes) + searchRadiusMarginLonDegrees),
  };
}

function layerNotice(layers) {
  const lines = [
    "# National Hospital Directory data notice",
    "",
    `Source: [data.gov.in National Hospital Directory](${sourceUrl})`,
    `Credit: data.gov.in National Hospital Directory`,
    `Retrieved: ${retrievedAt}`,
    "",
    "Only facility name, facility category, coordinates, and a sanitized address are included. Phone numbers, emails, websites, named contacts, staffing, bed counts, registration identifiers, and other source fields are excluded.",
    "",
    "| State layer | Records | Retrieved |",
    "|---|---:|---|",
    ...layers.map((layer) => `| ${layer.name} | ${layer.count} | ${layer.retrievedAt} |`),
    "",
    `Policy: ${policyUrl}`,
    "",
  ];
  return lines.join("\n");
}

const { size: rawBytes } = await stat(inputFile);
if (rawBytes > maxRawBytes) {
  throw new Error(`Input CSV is ${rawBytes} bytes; the ${maxRawBytes}-byte source limit was exceeded.`);
}

const inputText = await readFile(inputFile, "utf8");
const rows = parseCsv(inputText.replace(/^\uFEFF/, ""));
const diagnostics = { sourceRows: rows.length, invalidCoordinates: 0, missingNames: 0, duplicates: 0 };
const seenRecords = new Set();
const recordsByState = new Map();
for (const row of rows) {
  const normalized = toRecord(row, diagnostics);
  if (!normalized) continue;
  if (seenRecords.has(normalized.duplicateKey)) {
    diagnostics.duplicates += 1;
    continue;
  }
  seenRecords.add(normalized.duplicateKey);
  const stateRecords = recordsByState.get(normalized.state) ?? [];
  stateRecords.push(normalized.record);
  recordsByState.set(normalized.state, stateRecords);
}

const layers = Array.from(recordsByState.entries())
  .map(([state, records]) => {
    const id = `directory-${safeSlug(state)}`;
    return {
      id,
      name: state === "Unknown" ? "Hospital directory - unclassified state" : `Hospital directory - ${state}`,
      state,
      bbox: boundsFor(records),
      file: `layers/${id}.json`,
      count: records.length,
      retrievedAt,
      license: licenseLabel,
      resourcePageUrl: sourceUrl,
      rightsEvidenceUrl: sourceUrl,
      permissionNote,
      rightsVerifiedAt,
      corsVerifiedAt,
      creditText: "Source: data.gov.in National Hospital Directory",
      policyUrl,
    };
  })
  .sort((a, b) => a.state.localeCompare(b.state));

if (layers.length === 0) throw new Error("No valid, named facility points remained in the CSV.");
let totalBytes = 0;
const writtenFiles = new Set();
const generatedFiles = [];
for (const layer of layers) {
  const records = recordsByState.get(layer.state);
  const filePath = path.join(outputDirectory, layer.file);
  const content = `${JSON.stringify({ records }, null, 2)}\n`;
  const size = Buffer.byteLength(content);
  if (size > maxLayerBytes) {
    throw new Error(`${layer.name} is ${size} bytes; the ${maxLayerBytes}-byte layer limit was exceeded.`);
  }
  totalBytes += size;
  writtenFiles.add(path.basename(filePath));
  generatedFiles.push({ filePath, content });
}
if (totalBytes > maxTotalBytes) {
  throw new Error(`Sanitized data is ${totalBytes} bytes; the ${maxTotalBytes}-byte total limit was exceeded.`);
}

await mkdir(layersDirectory, { recursive: true });
for (const file of generatedFiles) {
  await writeFile(file.filePath, file.content, "utf8");
}
for (const existingFile of await readdir(layersDirectory)) {
  if (existingFile.endsWith(".json") && !writtenFiles.has(existingFile)) {
    await unlink(path.join(layersDirectory, existingFile));
  }
}

const manifest = {
  version: 1,
  retrievedAt,
  source: "data.gov.in National Hospital Directory",
  sourceUrl,
  license: licenseLabel,
  permissionNote,
  rightsVerifiedAt,
  corsVerifiedAt,
  creditText: "Source: data.gov.in National Hospital Directory",
  policyUrl,
  layers,
};
await writeFile(
  path.join(outputDirectory, "index.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
  "utf8",
);
await writeFile(path.join(outputDirectory, "NOTICE.md"), layerNotice(layers), "utf8");
console.log(
  JSON.stringify(
    {
      ...diagnostics,
      validRecords: layers.reduce((count, layer) => count + layer.count, 0),
      stateLayers: layers.length,
      sanitizedBytes: totalBytes,
      sourceBytes: rawBytes,
    },
    null,
    2,
  ),
);
