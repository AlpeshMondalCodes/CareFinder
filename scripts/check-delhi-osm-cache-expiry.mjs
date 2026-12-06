import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cachePath = path.join(root, "public", "data", "osm", "delhi.json");
export const CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const expectedOrigin = { lat: 28.6139, lon: 77.209 };

export function isDelhiCacheExpired(value, now = Date.now()) {
  if (
    typeof value !== "object" ||
    value === null ||
    value.version !== 1 ||
    !Array.isArray(value.elements) ||
    value.elements.length < 11 ||
    value.origin?.lat !== expectedOrigin.lat ||
    value.origin?.lon !== expectedOrigin.lon ||
    value.radiusKm !== 6 ||
    value.license !== "ODbL-1.0" ||
    value.attribution !== "© OpenStreetMap contributors"
  ) {
    return true;
  }

  const retrievedAt = typeof value.retrievedAt === "string" ? Date.parse(value.retrievedAt) : NaN;
  const age = now - retrievedAt;
  return (
    !Number.isFinite(retrievedAt) ||
    age < -MAX_FUTURE_SKEW_MS ||
    age >= CACHE_MAX_AGE_MS
  );
}

async function checkCacheExpiry() {
  let contents;
  try {
    contents = await readFile(cachePath, "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    console.warn("Delhi OSM snapshot is missing; a refresh is required.");
  }

  let snapshot;
  if (contents !== undefined) {
    try {
      snapshot = JSON.parse(contents);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      console.warn("Delhi OSM snapshot is malformed; a refresh is required.");
    }
  }

  const expired = isDelhiCacheExpired(snapshot);
  console.log(`Delhi OSM snapshot expired: ${expired}`);
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `expired=${expired}\n`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await checkCacheExpiry();
}
