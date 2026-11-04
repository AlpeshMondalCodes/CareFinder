import {
  distanceBetween,
  type Coordinates,
  type HealthcarePlace,
  type PlaceCategory,
  type SourceRecord,
} from "../places.ts";
import {
  isWithinCoverageBbox,
  sourceDescriptor,
} from "../sourceRegistry.ts";
import type { SourceRequest } from "./types.ts";

type StaticFeature = {
  id?: string | number;
  properties: Record<string, unknown>;
  coordinates: Coordinates;
};

const sessionCache = new Map<SourceRequest["sourceId"], Promise<StaticFeature[]>>();
const nameKeys = ["name", "facility_name", "hospital_name", "tbuname", "tbu_name", "uphc", "facility", "institution"];
const categoryKeys = ["category", "facility_type", "type", "subtype", "health_facility_type"];
const addressKeys = ["address", "address_line", "full_address", "location_address"];
const wardKeys = ["ward", "ward_name", "admin_ward"];
const phoneKeys = ["facility_phone", "facility_telephone"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizedKey(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

function stringProperties(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [normalizedKey(key), item]),
  );
}

function firstString(properties: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = properties[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return undefined;
}

function coordinatesFrom(value: unknown): Coordinates | undefined {
  if (
    Array.isArray(value) &&
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  ) {
    return { lon: value[0], lat: value[1] };
  }
  return undefined;
}

export function parseStaticGeoJson(value: unknown): StaticFeature[] {
  if (!isRecord(value) || value.type !== "FeatureCollection" || !Array.isArray(value.features)) {
    throw new Error("The OpenCity layer returned an unexpected GeoJSON response.");
  }
  return value.features.flatMap((feature): StaticFeature[] => {
    if (!isRecord(feature) || feature.type !== "Feature" || !isRecord(feature.geometry)) return [];
    if (feature.geometry.type !== "Point") return [];
    const coordinates = coordinatesFrom(feature.geometry.coordinates);
    if (!coordinates) return [];
    return [{
      ...(typeof feature.id === "string" || typeof feature.id === "number" ? { id: feature.id } : {}),
      properties: stringProperties(feature.properties),
      coordinates,
    }];
  });
}

export function parseStaticKml(text: string): StaticFeature[] {
  const document = new DOMParser().parseFromString(text, "application/xml");
  if (document.querySelector("parsererror")) {
    throw new Error("The OpenCity layer returned invalid KML.");
  }

  const placemarks = Array.from(
    document.getElementsByTagNameNS("*", "Placemark"),
  );
  return placemarks.flatMap((placemark, index): StaticFeature[] => {
    const nameElement = placemark.getElementsByTagNameNS("*", "name").item(0);
    const properties: Record<string, unknown> = {};
    if (nameElement?.textContent?.trim()) properties.name = nameElement.textContent.trim();

    for (const data of Array.from(placemark.getElementsByTagNameNS("*", "Data"))) {
      const key = data.getAttribute("name");
      const value = data.getElementsByTagNameNS("*", "value").item(0)?.textContent?.trim();
      if (key && value) properties[normalizedKey(key)] = value;
    }
    for (const data of Array.from(placemark.getElementsByTagNameNS("*", "SimpleData"))) {
      const key = data.getAttribute("name");
      const value = data.textContent?.trim();
      if (key && value) properties[normalizedKey(key)] = value;
    }

    const coordinateText = placemark
      .getElementsByTagNameNS("*", "Point")
      .item(0)
      ?.getElementsByTagNameNS("*", "coordinates")
      .item(0)
      ?.textContent?.trim();
    const coordinate = coordinateText?.split(/\s+/)[0]?.split(",").map(Number);
    const coordinates = coordinatesFrom(coordinate);
    if (!coordinates) return [];

    const placemarkId = placemark.getAttribute("id");
    return [{
      ...(placemarkId ? { id: placemarkId } : { id: `feature-${index + 1}` }),
      properties: stringProperties(properties),
      coordinates,
    }];
  });
}

function parseStaticResponse(
  text: string,
  format: "kml" | "geojson",
): StaticFeature[] {
  if (format === "geojson") {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new Error("The OpenCity layer returned invalid JSON.");
    }
    return parseStaticGeoJson(value);
  }
  return parseStaticKml(text);
}

function facilityCategory(
  properties: Record<string, unknown>,
  defaultCategory: PlaceCategory,
): PlaceCategory {
  const type = firstString(properties, categoryKeys)?.toLowerCase();
  if (type) {
    if (/\bhospital\b/.test(type)) return "hospital";
    if (/\b(uphc|phc|chc|clinic|dispensary|health cent(re|er)|primary health)\b/.test(type)) {
      return "clinic";
    }
    return "other";
  }

  const name = firstString(properties, nameKeys)?.toLowerCase() ?? "";
  if (/\bhospital\b/.test(name)) return "hospital";
  if (/\b(uphc|phc|chc|clinic|dispensary|health cent(re|er)|primary health)\b/.test(name)) {
    return "clinic";
  }
  return defaultCategory;
}

function safeWebsite(value: string | undefined): string | undefined {
  if (!value || !/^https?:\/\//i.test(value)) return undefined;
  try {
    const host = new URL(value).hostname.toLowerCase();
    if (/(^|\.)((facebook|instagram|twitter|x|linkedin|youtube|whatsapp)\.com|t\.me)$/.test(host)) {
      return undefined;
    }
    return value;
  } catch {
    return undefined;
  }
}

function normalizeFeatures(
  sourceId: SourceRequest["sourceId"],
  features: StaticFeature[],
  origin: Coordinates,
  radiusKm: number,
  defaultCategory: PlaceCategory,
  specialtyLabel?: string,
): HealthcarePlace[] {
  const source = sourceDescriptor(sourceId);
  const result: HealthcarePlace[] = [];
  features.forEach((feature, index) => {
    const distanceKm = distanceBetween(origin, feature.coordinates);
    if (distanceKm > radiusKm) return;
    const name = firstString(feature.properties, nameKeys);
    if (!name) return;

    const recordId = String(
      firstString(feature.properties, ["kgistbuid", "objectid", "kgiscode", "id", "fid"]) ??
        feature.id ??
        `feature-${index + 1}`,
    );
    const sourceRecord: SourceRecord = {
      sourceId,
      recordId,
      url: source.endpoint ?? source.evidenceUrl,
    };
    const category = facilityCategory(feature.properties, defaultCategory);
    const specialties = specialtyLabel
      ? [specialtyLabel]
      : [];
    const address = firstString(feature.properties, addressKeys);
    const adminWard = firstString(feature.properties, wardKeys);
    const phone = firstString(feature.properties, phoneKeys);
    const website = safeWebsite(firstString(feature.properties, ["website", "facility_website"]));
    const id = `${sourceId}/${recordId}`;

    result.push({
      id,
      name,
      category,
      categoryLabel: category === "other" ? "Healthcare place" : category === "clinic" ? "Clinic" : "Hospital",
      coordinates: feature.coordinates,
      approximate: false,
      distanceKm,
      specialties,
      ...(address ? { address } : {}),
      ...(phone ? { phone } : {}),
      ...(website ? { website } : {}),
      ...(adminWard ? { adminWard } : {}),
      sources: [sourceRecord],
      fieldProvenance: {
        name: sourceRecord,
        category: sourceRecord,
        coordinates: sourceRecord,
        ...(specialties.length > 0 ? { specialties: sourceRecord } : {}),
        ...(address ? { address: sourceRecord } : {}),
        ...(phone ? { phone: sourceRecord } : {}),
        ...(website ? { website: sourceRecord } : {}),
        ...(adminWard ? { adminWard: sourceRecord } : {}),
      },
    });
  });
  return result.sort((a, b) => a.distanceKm - b.distanceKm);
}

function loadLayer(
  sourceId: SourceRequest["sourceId"],
  signal: AbortSignal,
): Promise<StaticFeature[]> {
  const cached = sessionCache.get(sourceId);
  if (cached) return cached;

  const descriptor = sourceDescriptor(sourceId);
  const endpoint = descriptor.endpoint;
  const staticLayer = descriptor.staticLayer;
  if (!endpoint || !staticLayer) {
    throw new Error(`${descriptor.name} has no configured static layer.`);
  }
  const pending = fetch(endpoint, {
    headers: { Accept: "application/vnd.google-earth.kml+xml, application/geo+json, application/json" },
    signal,
  })
    .then(async (response) => {
      if (!response.ok) throw new Error(`${descriptor.name} layer failed (HTTP ${response.status}).`);
      return parseStaticResponse(await response.text(), staticLayer.format);
    })
    .catch((error: unknown) => {
      if (sessionCache.get(sourceId) === pending) sessionCache.delete(sourceId);
      if (error instanceof TypeError) {
        throw new Error(`${descriptor.name} layer is not browser-readable (network/CORS failure).`);
      }
      throw error;
    });
  sessionCache.set(sourceId, pending);
  return pending;
}

export async function fetchOpenCityLayer(
  request: SourceRequest,
): Promise<HealthcarePlace[]> {
  const sourceId = request.sourceId;
  const descriptor = sourceDescriptor(sourceId);
  if (!descriptor.staticLayer) throw new Error("This is not a configured static healthcare layer.");
  if (!isWithinCoverageBbox(descriptor.coverageBbox, request.origin)) return [];
  const features = await loadLayer(sourceId, request.signal);
  return normalizeFeatures(
    sourceId,
    features,
    request.origin,
    request.radiusKm,
    descriptor.staticLayer.defaultCategory,
    descriptor.staticLayer.specialtyLabel,
  );
}
