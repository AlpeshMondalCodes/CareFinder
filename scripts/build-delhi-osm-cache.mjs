import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = path.join(root, "public", "data", "osm");
const outputPath = path.join(outputDirectory, "delhi.json");
const endpoint = "https://overpass-api.de/api/interpreter";
const origin = { lat: 28.6139, lon: 77.209 };
const radiusKm = 6;
const radiusMeters = radiusKm * 1000;
const maxBytes = 50_000_000;
const gatewayRetryDelaysMs = [30_000, 60_000];
const indiaBounds = { minLat: 6, maxLat: 37.2, minLon: 68, maxLon: 97.5 };
const allowedTags = new Set([
  "name",
  "healthcare",
  "amenity",
  "healthcare:speciality",
  "healthcare:specialty",
  "addr:housenumber",
  "addr:street",
  "addr:suburb",
  "addr:city",
  "addr:town",
  "addr:village",
  "addr:postcode",
  "addr:district",
  "wikidata",
  "phone",
  "contact:phone",
  "website",
  "contact:website",
  "opening_hours",
]);
const userAgent =
  "CareFinder Delhi OSM cache refresh (https://github.com/AlpeshMondalCodes/CareFinder)";
const query = `
[out:json][timeout:30];
(
  nwr(around:${radiusMeters},${origin.lat},${origin.lon})["healthcare"];
  nwr(around:${radiusMeters},${origin.lat},${origin.lon})["amenity"~"^(hospital|clinic|doctors|dentist)$"];
  nwr(around:${radiusMeters},${origin.lat},${origin.lon})["healthcare:speciality"];
  nwr(around:${radiusMeters},${origin.lat},${origin.lon})["healthcare:specialty"];
);
out center tags;
`;

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function coordinatesFor(element) {
  if (element.type === "node") {
    return { lat: element.lat, lon: element.lon };
  }
  return element.center;
}

function isValidCoordinates(point) {
  return (
    isRecord(point) &&
    typeof point.lat === "number" &&
    Number.isFinite(point.lat) &&
    typeof point.lon === "number" &&
    Number.isFinite(point.lon) &&
    point.lat >= indiaBounds.minLat &&
    point.lat <= indiaBounds.maxLat &&
    point.lon >= indiaBounds.minLon &&
    point.lon <= indiaBounds.maxLon &&
    point.lat !== 0 &&
    point.lon !== 0
  );
}

function distanceKm(a, b) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(b.lat - a.lat);
  const longitudeDelta = radians(b.lon - a.lon);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(a.lat)) *
      Math.cos(radians(b.lat)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function sanitizeElements(value) {
  if (!isRecord(value) || !Array.isArray(value.elements)) {
    throw new Error("Overpass returned an invalid elements response.");
  }

  const uniqueElements = new Map();
  for (const candidate of value.elements) {
    if (
      !isRecord(candidate) ||
      !["node", "way", "relation"].includes(candidate.type) ||
      !Number.isSafeInteger(candidate.id) ||
      !isRecord(candidate.tags)
    ) {
      continue;
    }

    const coordinates = coordinatesFor(candidate);
    if (
      !isValidCoordinates(coordinates) ||
      distanceKm(origin, coordinates) > radiusKm
    ) {
      continue;
    }

    const tags = {};
    for (const [key, rawValue] of Object.entries(candidate.tags)) {
      if (!allowedTags.has(key) || typeof rawValue !== "string") continue;
      const trimmed = rawValue.trim();
      if (trimmed) tags[key] = trimmed.slice(0, 500);
    }
    if (
      !tags.healthcare &&
      !tags.amenity &&
      !tags["healthcare:speciality"] &&
      !tags["healthcare:specialty"]
    ) {
      continue;
    }

    const element = {
      type: candidate.type,
      id: candidate.id,
      ...(candidate.type === "node"
        ? { lat: coordinates.lat, lon: coordinates.lon }
        : { center: { lat: coordinates.lat, lon: coordinates.lon } }),
      tags,
    };
    uniqueElements.set(`${element.type}/${element.id}`, element);
  }

  return [...uniqueElements.values()].sort(
    (left, right) =>
      left.type.localeCompare(right.type) || left.id - right.id,
  );
}

export function createCacheDocument(elements, retrievedAt = new Date().toISOString()) {
  if (elements.length < 11) {
    throw new Error(`Delhi cache has only ${elements.length} facilities; at least 11 are required.`);
  }
  return {
    version: 1,
    retrievedAt,
    origin,
    radiusKm,
    license: "ODbL-1.0",
    attribution: "© OpenStreetMap contributors",
    elements,
  };
}

async function main() {
  let response;
  for (let attempt = 0; ; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45_000);
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json",
          "User-Agent": userAgent,
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error("Overpass cache refresh timed out after 45 seconds.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
    if (response.ok) break;
    if (
      [502, 503, 504].includes(response.status) &&
      attempt < gatewayRetryDelaysMs.length
    ) {
      const delayMs = gatewayRetryDelaysMs[attempt];
      console.warn(
        `Overpass returned HTTP ${response.status}; retrying after ${delayMs / 1000}s.`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }
    const detail = (await response.text()).replace(/\s+/g, " ").trim().slice(0, 240);
    throw new Error(
      `Overpass cache refresh failed (HTTP ${response.status})${detail ? `: ${detail}` : "."}`,
    );
  }

  const responseText = await response.text();
  let payload;
  try {
    payload = JSON.parse(responseText);
  } catch {
    throw new Error(
      `Overpass returned a non-JSON response: ${responseText.replace(/\s+/g, " ").trim().slice(0, 240)}`,
    );
  }
  const elements = sanitizeElements(payload);
  const document = createCacheDocument(elements);
  const contents = `${JSON.stringify(document, null, 2)}\n`;
  if (Buffer.byteLength(contents, "utf8") >= maxBytes) {
    throw new Error("The generated Delhi cache exceeds the 50 MB size limit.");
  }

  await mkdir(outputDirectory, { recursive: true });
  const temporaryPath = `${outputPath}.${process.pid}.tmp`;
  try {
    await writeFile(temporaryPath, contents, "utf8");
    await rename(temporaryPath, outputPath);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }

  console.log(
    `Wrote ${elements.length} Delhi healthcare elements (${Buffer.byteLength(contents)} bytes), retrieved ${document.retrievedAt}.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
