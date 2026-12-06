import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import layers from "./opencity-layers.config.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = path.join(root, "public", "data", "opencity");
const inputDirectoryArgument = process.argv.find((argument) => argument.startsWith("--input-dir="));
const inputDirectory = inputDirectoryArgument
  ? path.resolve(root, inputDirectoryArgument.slice("--input-dir=".length))
  : null;
const userAgent = "CareFinder OpenCity data refresh (https://github.com/AlpeshMondalCodes/CareFinder)";
const policyUrl = "https://opencity.in/faqs/";
const maxRawLayerBytes = 512 * 1024;
const maxRawTotalBytes = 5 * 1024 * 1024;
const maxLayerBytes = 256 * 1024;
const maxTotalBytes = 2 * 1024 * 1024;
const requestDelayMs = 1100;
const sensitiveTextPattern = /@|https?:\/\/|(?:\+?\d[\d\s().-]{7,}\d)/i;
const retrievedAt = new Date().toISOString();
const corsVerifiedAt = process.env.OPENCITY_CORS_VERIFIED_AT || null;
const indiaBounds = { minLat: 6, maxLat: 37.2, minLon: 68, maxLon: 97.5 };

function normalizedKey(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function decodeXml(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/\s+/g, " ")
    .trim();
}

function xmlText(fragment, localName) {
  const escaped = localName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = fragment.match(new RegExp(`<(?:(?:[\\w.-]+):)?${escaped}\\b[^>]*>([\\s\\S]*?)<\\/(?:(?:[\\w.-]+):)?${escaped}\\s*>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function parseKml(text) {
  const placemarks = text.match(/<(?:(?:[\w.-]+):)?Placemark\b[^>]*>[\s\S]*?<\/(?:(?:[\w.-]+):)?Placemark\s*>/gi) ?? [];
  return placemarks.map((placemark) => {
    const coordinateText = xmlText(placemark.match(/<(?:(?:[\w.-]+):)?Point\b[^>]*>[\s\S]*?<\/(?:(?:[\w.-]+):)?Point\s*>/i)?.[0] ?? "", "coordinates");
    const [lon, lat] = (coordinateText.split(/\s+/)[0] ?? "").split(",").map(Number);
    const properties = {};
    for (const match of placemark.matchAll(/<(?:(?:[\w.-]+):)?Data\b[^>]*\bname=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:(?:[\w.-]+):)?Data\s*>/gi)) {
      const value = xmlText(match[2], "value");
      if (value) properties[normalizedKey(match[1])] = value;
    }
    for (const match of placemark.matchAll(/<(?:(?:[\w.-]+):)?SimpleData\b[^>]*\bname=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:(?:[\w.-]+):)?SimpleData\s*>/gi)) {
      const value = decodeXml(match[2]);
      if (value) properties[normalizedKey(match[1])] = value;
    }
    const featureId = placemark.match(/\bid=["']([^"']+)["']/i)?.[1];
    const name = xmlText(placemark, "name");
    if (name) properties.name = name;
    return { featureId, properties, coordinates: { lat, lon } };
  });
}

function parseGeoJson(text) {
  const value = JSON.parse(text);
  if (value?.type !== "FeatureCollection" || !Array.isArray(value.features)) {
    throw new Error("Expected a GeoJSON FeatureCollection.");
  }
  return value.features.flatMap((feature) => {
    if (feature?.type !== "Feature") return [];
    const [lon, lat] = feature.geometry?.type === "Point" ? feature.geometry.coordinates ?? [] : [];
    const properties = Object.fromEntries(
      Object.entries(feature.properties ?? {}).map(([key, item]) => [normalizedKey(key), item]),
    );
    return [{ featureId: feature.id, properties, coordinates: { lat, lon } }];
  });
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted && char === "\"" && text[index + 1] === "\"") {
      field += "\"";
      index += 1;
    } else if (char === "\"") {
      quoted = !quoted;
    } else if (!quoted && char === ",") {
      row.push(field);
      field = "";
    } else if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  const [header, ...records] = rows;
  if (!header) return [];
  const keys = header.map(normalizedKey);
  return records.map((values) => ({
    properties: Object.fromEntries(keys.map((key, index) => [key, values[index] ?? ""])),
  }));
}

function pick(properties, fieldNames) {
  for (const name of fieldNames) {
    const value = properties[normalizedKey(name)];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function cleanText(value, diagnostics) {
  const cleaned = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (sensitiveTextPattern.test(cleaned)) {
    diagnostics.privacyFilteredValues += 1;
    return "";
  }
  return cleaned;
}

function stableHash(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 20);
}

function normalizeLayer(layer, features) {
  const records = [];
  const seenIds = new Set();
  const diagnostics = {
    sourceRows: features.length,
    invalidCoordinates: 0,
    missingNames: 0,
    duplicateIds: 0,
    privacyFilteredValues: 0,
  };
  for (const feature of features) {
    const { lat, lon } = feature.coordinates ?? {};
    if (
      !Number.isFinite(lat) || !Number.isFinite(lon) || lat === 0 || lon === 0 ||
      lat < indiaBounds.minLat || lat > indiaBounds.maxLat ||
      lon < indiaBounds.minLon || lon > indiaBounds.maxLon
    ) {
      diagnostics.invalidCoordinates += 1;
      continue;
    }

    let name = cleanText(pick(feature.properties, layer.nameFields), diagnostics);
    let address = cleanText(pick(feature.properties, layer.addressFields), diagnostics);
    if (!name && layer.nameFromAddressPrefix) {
      const sourceAddress = pick(feature.properties, [layer.nameFromAddressPrefix]);
      const [addressName, ...addressParts] = sourceAddress.split(/\s*,\s*/);
      name = cleanText(addressName, diagnostics);
      if (!address && addressParts.length > 0) address = cleanText(addressParts.join(", "), diagnostics);
    }
    if (!name) {
      diagnostics.missingNames += 1;
      continue;
    }
    const adminWard = cleanText(pick(feature.properties, layer.wardFields), diagnostics);
    const idValue = pick(feature.properties, layer.idFields) || feature.featureId;
    const id = idValue
      ? String(idValue).trim()
      : stableHash(`${name.toLocaleLowerCase("en-IN")}|${lat}|${lon}`);
    if (seenIds.has(id)) {
      diagnostics.duplicateIds += 1;
      continue;
    }
    seenIds.add(id);
    records.push({
      id,
      name,
      category: layer.categoryMapping.default,
      coordinates: { lat, lon },
      ...(address ? { address } : {}),
      ...(adminWard ? { adminWard } : {}),
    });
  }
  if (records.length === 0) throw new Error(`${layer.name}: no valid, named facility points remained after sanitization.`);
  const margin = 0.02;
  const lats = records.map((record) => record.coordinates.lat);
  const lons = records.map((record) => record.coordinates.lon);
  const bbox = {
    minLat: Math.max(indiaBounds.minLat, Math.min(...lats) - margin),
    minLon: Math.max(indiaBounds.minLon, Math.min(...lons) - margin),
    maxLat: Math.min(indiaBounds.maxLat, Math.max(...lats) + margin),
    maxLon: Math.min(indiaBounds.maxLon, Math.max(...lons) + margin),
  };
  return { records, bbox, diagnostics };
}

async function downloadLayer(layer) {
  let bytes;
  if (inputDirectory) {
    const inputFile = path.join(inputDirectory, `${layer.id}.${layer.format}`);
    bytes = await readFile(inputFile);
  } else {
    const response = await fetch(layer.resourceUrl, {
      headers: {
        "User-Agent": userAgent,
        Accept: layer.format === "kml"
          ? "application/vnd.google-earth.kml+xml, application/xml, text/xml"
          : layer.format === "geojson"
            ? "application/geo+json, application/json"
            : "text/csv, text/plain",
      },
    });
    if (!response.ok) throw new Error(`${layer.name} download failed (HTTP ${response.status}).`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (bytes.length > maxRawLayerBytes) {
    throw new Error(`${layer.name} source is ${bytes.length} bytes; per-layer raw limit is ${maxRawLayerBytes}.`);
  }
  return bytes.toString("utf8");
}

function sourceRows(layer, text) {
  if (layer.format === "kml") return parseKml(text);
  if (layer.format === "geojson") return parseGeoJson(text);
  if (layer.format === "csv") {
    return parseCsv(text).map(({ properties }) => {
      const lat = Number(pick(properties, layer.latitudeFields));
      const lon = Number(pick(properties, layer.longitudeFields));
      return { properties, coordinates: { lat, lon } };
    });
  }
  throw new Error(`${layer.name}: unsupported format ${layer.format}.`);
}

function escapeMarkdown(value) {
  return String(value ?? "").replace(/\|/g, "\\|");
}

await mkdir(path.join(outputDirectory, "layers"), { recursive: true });
const manifestLayers = [];
const noticeRows = [];
let rawBytesTotal = 0;
let outputBytesTotal = 0;
let previousRequestAt = 0;

for (const layer of layers) {
  const elapsed = Date.now() - previousRequestAt;
  if (!inputDirectory && previousRequestAt && elapsed < requestDelayMs) {
    await new Promise((resolve) => setTimeout(resolve, requestDelayMs - elapsed));
  }
  const raw = await downloadLayer(layer);
  previousRequestAt = Date.now();
  rawBytesTotal += Buffer.byteLength(raw);
  if (rawBytesTotal > maxRawTotalBytes) {
    throw new Error(`Raw source total exceeds ${maxRawTotalBytes} bytes.`);
  }
  const { records, bbox, diagnostics } = normalizeLayer(layer, sourceRows(layer, raw));
  const serialized = `${JSON.stringify({ records })}\n`;
  const bytes = Buffer.byteLength(serialized);
  if (bytes > maxLayerBytes) throw new Error(`${layer.name} output is ${bytes} bytes; per-layer limit is ${maxLayerBytes}.`);
  outputBytesTotal += bytes;
  if (outputBytesTotal > maxTotalBytes) throw new Error(`Sanitized total exceeds ${maxTotalBytes} bytes.`);
  const file = `layers/${layer.id}.json`;
  await writeFile(path.join(outputDirectory, file), serialized, "utf8");
  const creditText = [
    layer.source ? `Source: ${layer.source}` : "",
    layer.credit ? `Credit: ${layer.credit}` : "",
    "sourced from OpenCity.in where relevant",
  ].filter(Boolean).join("; ");
  const license = layer.license;
  manifestLayers.push({
    id: layer.id,
    name: layer.name,
    city: layer.city,
    state: layer.state,
    bbox,
    file,
    count: records.length,
    diagnostics: { ...diagnostics, included: records.length },
    retrievedAt,
    license,
    resourcePageUrl: layer.resourcePageUrl,
    source: layer.source || null,
    credit: layer.credit || null,
    creditText,
    governmentListed: layer.governmentListed,
    categoryMapping: layer.categoryMapping,
    rightsEvidenceUrl: layer.resourcePageUrl,
    permissionNote: "Written permission email dated 2026-11-16; email not included in this repository. Re-confirm before commercial use.",
    rightsVerifiedAt: "2026-11-16",
    corsVerifiedAt,
    policyUrl: layer.policyUrl,
  });
  noticeRows.push(
    `| ${escapeMarkdown(layer.name)} | ${escapeMarkdown(license)} | ${escapeMarkdown(layer.source || "Not specified on resource page")} | ${escapeMarkdown(layer.credit || "Not specified on resource page")} | ${retrievedAt.slice(0, 10)} |`,
  );
  console.log(`${layer.id}: ${records.length} features, ${bytes} sanitized bytes`);
}

const manifest = { version: 1, retrievedAt, layers: manifestLayers };
const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
await writeFile(path.join(outputDirectory, "index.json"), manifestText, "utf8");
const odbLLayers = manifestLayers.filter((entry) => /odbl/i.test(entry.license));
const notice = [
  "# OpenCity data notice",
  "",
  "OpenCity datasets are included under the per-layer terms below and with written permission dated 2026-11-16. The permission email is not part of this repository. Use is non-commercial; re-confirm with OpenCity before any commercial use.",
  "",
  ...(odbLLayers.length > 0
    ? [`ODbL/share-alike applies to: ${odbLLayers.map((entry) => escapeMarkdown(entry.name)).join(", ")}. A blank resource-level license uses OpenCity's FAQ default. Preserve attribution and share-alike notices when redistributing adapted databases.`, ""]
    : []),
  "| Layer | Licence label | Source on resource page | Credit on resource page | Retrieved |",
  "|---|---|---|---|---|",
  ...noticeRows,
  "",
  "Required project attribution: sourced from OpenCity.in where relevant. Source and credit fields are reported as shown on each resource page; blank fields are not inferred.",
  "",
  `Policy: ${policyUrl}`,
  "",
].join("\n");
await writeFile(path.join(outputDirectory, "NOTICE.md"), notice, "utf8");
console.log(`Total raw downloads: ${rawBytesTotal} bytes (limit ${maxRawTotalBytes})`);
console.log(`Total sanitized layers: ${outputBytesTotal} bytes (limit ${maxTotalBytes})`);
