import { sourcePriority, type SourceId } from "./sourceRegistry.ts";

export type Coordinates = {
  lat: number;
  lon: number;
};

export type PlaceCategory = "practice" | "clinic" | "hospital" | "other";
export type CategoryFilter = "all" | PlaceCategory | "government";

export type HealthcarePlace = {
  id: string;
  name: string;
  category: PlaceCategory;
  categoryLabel: string;
  coordinates: Coordinates;
  approximate: boolean;
  distanceKm: number;
  address?: string;
  phone?: string;
  website?: string;
  openingHours?: string;
  specialties: string[];
  ward?: string;
  adminWard?: string;
  wikidataId?: string;
  osmType?: OverpassElement["type"];
  osmId?: number;
  sources: SourceRecord[];
  fieldProvenance: FieldProvenance;
};

export type LocationCandidate = {
  label: string;
  coordinates: Coordinates;
};

export type SourceRecord = {
  sourceId: SourceId;
  recordId: string;
  url: string;
  layerId?: string;
  layerName?: string;
  retrievedAt?: string;
  governmentListed?: boolean;
};

export function sourceRecordKey(source: SourceRecord): string {
  return `${source.sourceId}:${source.recordId}`;
}

export function placeSelectionKey(place: HealthcarePlace): string | undefined {
  const source = place.sources[0];
  return source ? sourceRecordKey(source) : undefined;
}

export function placeMatchesSelection(
  place: HealthcarePlace,
  selectedKey: string | null,
): boolean {
  return selectedKey !== null && place.sources.some((source) => sourceRecordKey(source) === selectedKey);
}

export type VerifiedPhoneNumber = {
  raw: string;
  primary: string;
  alternate?: string;
  info?: string;
};

/**
 * Normalizes Indian phone strings that contain more than one number.
 * The first 10 national digits are kept; if the remainder starts with 91,
 * those two digits are treated as a country code and the next 10 digits are
 * kept as an alternate number. Non-Indian international numbers pass through.
 */
export function verifyPhoneNumber(value: string): VerifiedPhoneNumber {
  const raw = value.trim();
  const allDigits = raw.replace(/\D/g, "");
  if (raw.startsWith("+") && !raw.startsWith("+91")) {
    return { raw, primary: allDigits };
  }
  if (raw.startsWith("00") && !raw.startsWith("0091")) {
    return { raw, primary: allDigits };
  }

  let digits = allDigits;
  if (digits.startsWith("0091") && digits.length >= 14) digits = digits.slice(4);
  else if (digits.startsWith("91") && digits.length >= 12) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);

  let primary = digits;
  let alternate: string | undefined;
  let info: string | undefined;
  if (digits.length > 10) {
    primary = digits.slice(0, 10);
    let remainder = digits.slice(10);
    if (remainder.startsWith("91")) remainder = remainder.slice(2);
    if (remainder.length >= 10) alternate = remainder.slice(0, 10);
    info = `Numbers are processed. Dataset shows {${raw}}`;
  }

  return {
    raw,
    primary,
    ...(alternate ? { alternate } : {}),
    ...(info ? { info } : {}),
  };
}

export function formatIndianPhoneNumber(value: string): {
  display: string;
  dial: string;
  alternate?: { display: string; dial: string };
  info?: string;
} {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  const verified = verifyPhoneNumber(value);
  const dial =
    verified.primary.length === 10
      ? `+91${verified.primary}`
      : trimmed.startsWith("+")
        ? `+${digits}`
        : digits.startsWith("00")
          ? `+${digits.slice(2)}`
          : digits.length === 11 && digits.startsWith("0")
            ? `+91${digits.slice(1)}`
            : digits.length === 12 && digits.startsWith("91")
              ? `+${digits}`
              : digits;
  const nationalNumber = dial.startsWith("+91") ? dial.slice(3) : "";
  const display =
    nationalNumber.length === 10
      ? `+91 ${nationalNumber.slice(0, 5)} ${nationalNumber.slice(5)}`
      : dial.startsWith("+")
        ? dial
        : trimmed;
  const alternate = verified.alternate
    ? {
        display: `+91 ${verified.alternate.slice(0, 5)} ${verified.alternate.slice(5)}`,
        dial: `+91${verified.alternate}`,
      }
    : undefined;

  return {
    display,
    dial,
    ...(alternate ? { alternate } : {}),
    ...(verified.info ? { info: verified.info } : {}),
  };
}

export type PlaceField =
  | "name"
  | "category"
  | "coordinates"
  | "address"
  | "phone"
  | "website"
  | "openingHours"
  | "specialties"
  | "ward"
  | "adminWard";

export type FieldProvenance = Partial<Record<PlaceField, SourceRecord>>;

export type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: Coordinates;
  tags?: Record<string, string>;
};

const categoryLabels: Record<PlaceCategory, string> = {
  practice: "Doctor practice",
  clinic: "Clinic",
  hospital: "Hospital",
  other: "Healthcare place",
};

const supportedHealthcareTypes = new Set([
  "alternative",
  "audiologist",
  "birthing_centre",
  "blood_bank",
  "blood_donation",
  "blood_transfusion",
  "centre",
  "clinic",
  "counsellor",
  "dentist",
  "doctor",
  "doctors",
  "health_post",
  "healthcare_centre",
  "hospital",
  "laboratory",
  "midwife",
  "nurse",
  "occupational_therapist",
  "ophthalmologist",
  "optometrist",
  "pharmacy",
  "physician",
  "physiotherapist",
  "psychologist",
  "psychotherapist",
  "rehabilitation",
  "sample_collection",
  "social_facility",
  "specialist",
  "speech_therapist",
  "vaccination_centre",
]);

function hasSpecialtyTag(tags: Record<string, string>): boolean {
  return Boolean(
    tags["healthcare:speciality"]?.trim() || tags["healthcare:specialty"]?.trim(),
  );
}

function isSupportedHealthcareListing(tags: Record<string, string>): boolean {
  const healthcare = tags.healthcare?.trim().toLowerCase();
  const amenity = tags.amenity?.trim().toLowerCase();
  return (
    (healthcare !== undefined && supportedHealthcareTypes.has(healthcare)) ||
    amenity === "hospital" ||
    amenity === "clinic" ||
    amenity === "doctors" ||
    amenity === "dentist" ||
    (healthcare === undefined && hasSpecialtyTag(tags))
  );
}

export function distanceBetween(a: Coordinates, b: Coordinates): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const latitudeDelta = radians(b.lat - a.lat);
  const longitudeDelta = radians(b.lon - a.lon);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(a.lat)) *
      Math.cos(radians(b.lat)) *
      Math.sin(longitudeDelta / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function getCategory(tags: Record<string, string>): PlaceCategory {
  const healthcare = tags.healthcare?.toLowerCase();
  const amenity = tags.amenity?.toLowerCase();

  if (healthcare === "hospital" || amenity === "hospital") return "hospital";
  if (healthcare === "clinic" || amenity === "clinic") return "clinic";
  if (
    healthcare === "doctor" ||
    healthcare === "doctors" ||
    healthcare === "physician" ||
    healthcare === "specialist" ||
    amenity === "doctors" ||
    amenity === "dentist"
  ) {
    return "practice";
  }
  if (healthcare === undefined && amenity === undefined && hasSpecialtyTag(tags)) {
    return "practice";
  }
  return "other";
}

function splitSpecialties(value?: string): string[] {
  return value
    ?.split(/[;,]/)
    .map((specialty) => specialty.trim())
    .filter(Boolean) ?? [];
}

function buildAddress(tags: Record<string, string>): string | undefined {
  const street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ");
  const locality = [
    tags["addr:suburb"],
    tags["addr:city"] ?? tags["addr:town"] ?? tags["addr:village"],
    tags["addr:postcode"],
  ]
    .filter(Boolean)
    .join(", ");

  return [street, locality].filter(Boolean).join(", ") || undefined;
}

function firstDefined(...values: Array<string | undefined>): string | undefined {
  return values.find((value) => value?.trim())?.trim();
}

function websiteUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}

export function normalizeOverpassResults(
  elements: OverpassElement[],
  origin: Coordinates,
): HealthcarePlace[] {
  return elements
    .flatMap((element) => {
      const tags = element.tags ?? {};
      if (!isSupportedHealthcareListing(tags)) return [];
      const coordinates =
        element.type === "node" && element.lat !== undefined && element.lon !== undefined
          ? { lat: element.lat, lon: element.lon }
          : element.center;
      if (!coordinates) return [];

      const category = getCategory(tags);
      const name = firstDefined(tags.name);
      const website = websiteUrl(firstDefined(tags.website, tags["contact:website"]));
      const phone = firstDefined(tags.phone, tags["contact:phone"]);
      const specialtyTags = firstDefined(
        tags["healthcare:speciality"],
        tags["healthcare:specialty"],
      );
      const wikidataId = tags.wikidata?.match(/^Q\d+$/i)?.[0].toUpperCase();
      const source: SourceRecord = {
        sourceId: "osm",
        recordId: `${element.type}/${element.id}`,
        url: `https://www.openstreetmap.org/${element.type}/${element.id}`,
      };
      const address = buildAddress(tags);
      const specialties = splitSpecialties(specialtyTags);
      const ward = firstDefined(tags["addr:suburb"], tags["addr:city"], tags["addr:district"]);

      return [
        {
          id: `${element.type}/${element.id}`,
          name: name ?? categoryLabels[category],
          category,
          categoryLabel: categoryLabels[category],
          coordinates,
          approximate: element.type !== "node",
          distanceKm: distanceBetween(origin, coordinates),
          ...(address ? { address } : {}),
          phone,
          website,
          openingHours: tags.opening_hours,
          specialties,
          ...(ward ? { ward } : {}),
          ...(wikidataId ? { wikidataId } : {}),
          osmType: element.type,
          osmId: element.id,
          sources: [source],
          fieldProvenance: {
            ...(name ? { name: source } : {}),
            category: source,
            coordinates: source,
            ...(address ? { address: source } : {}),
            ...(phone ? { phone: source } : {}),
            ...(website ? { website: source } : {}),
            ...(tags.opening_hours ? { openingHours: source } : {}),
            ...(specialties.length > 0 ? { specialties: source } : {}),
            ...(ward ? { ward: source } : {}),
          },
        },
      ];
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

const MERGE_DISTANCE_KM = 0.035;
const MERGE_NAME_SIMILARITY = 0.92;
const GRID_CELL_METERS = 35;
const GENERIC_NAME_TOKENS = new Set([
  "care",
  "centre",
  "center",
  "clinic",
  "doctor",
  "doctors",
  "health",
  "healthcare",
  "hospital",
  "medical",
  "practice",
]);

function stableIdentifiers(place: HealthcarePlace): string[] {
  return [
    ...(place.osmType && place.osmId !== undefined
      ? [`osm:${place.osmType}/${place.osmId}`]
      : []),
    ...(place.wikidataId ? [`wikidata:${place.wikidataId}`] : []),
  ];
}

function normalizedName(value: string): string {
  const expansions: Record<string, string[]> = {
    bphc: ["block", "primary", "health", "centre"],
    bphcs: ["block", "primary", "health", "centre"],
    chc: ["community", "health", "centre"],
    chcs: ["community", "health", "centre"],
    center: ["centre"],
    centers: ["centre"],
    centres: ["centre"],
    phc: ["primary", "health", "centre"],
    phcs: ["primary", "health", "centre"],
    sc: ["sub", "centre"],
    scs: ["sub", "centre"],
    subcenter: ["sub", "centre"],
    subcentre: ["sub", "centre"],
    uphc: ["urban", "public", "health", "centre"],
    uphcs: ["urban", "public", "health", "centre"],
    uchc: ["urban", "community", "health", "centre"],
    uchcs: ["urban", "community", "health", "centre"],
    hsc: ["health", "sub", "centre"],
    clinics: ["clinic"],
  };
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .flatMap((token) => expansions[token] ?? [token])
    .sort()
    .join(" ");
}

function hasMeaningfulName(value: string): boolean {
  const tokens = normalizedName(value).split(" ").filter(Boolean);
  return tokens.length >= 2 && tokens.some((token) => !GENERIC_NAME_TOKENS.has(token));
}

export type HealthFacilityLevel =
  | "sub-centre"
  | "phc"
  | "bphc"
  | "chc"
  | "hospital"
  | "medical-college"
  | "mixed"
  | "other";

/**
 * Classifies the level named in a facility name. Abbreviations are expanded
 * first (BPHC = Block Primary Health Centre, SC = Sub Centre, ...). A name that
 * mixes levels (for example "PHC Sub Centre") returns "mixed" so callers never
 * merge two different levels by accident.
 */
export function healthFacilityLevel(name: string): HealthFacilityLevel {
  const value = String(name ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim();
  const levels = new Set<Exclude<HealthFacilityLevel, "mixed" | "other">>();
  const bphc = /\bbphcs?\b|\bblock\s+(?:primary\s+)?health\s+cent(?:re|er)\b/.test(value);
  if (bphc) levels.add("bphc");
  else if (/\bphcs?\b|\bprimary\s+health\s+cent(?:re|er)\b/.test(value)) levels.add("phc");
  if (/\bchcs?\b|\bcommunity\s+health\s+cent(?:re|er)\b/.test(value)) levels.add("chc");
  if (/\bscs?\b|\bhsc\b|\bsub\s*cent(?:re|er)\b|\bhealth\s+sub\s+cent(?:re|er)\b/.test(value)) {
    levels.add("sub-centre");
  }
  if (/\bmedical\s+college\b/.test(value)) levels.add("medical-college");
  if (/\bhospital\b|\bnursing\s+home\b/.test(value)) levels.add("hospital");

  const nonHospital = [...levels].filter((level) => level !== "hospital");
  if (nonHospital.length > 1) return "mixed";
  if (levels.has("medical-college")) return "medical-college";
  if (levels.has("bphc")) return "bphc";
  if (levels.has("chc")) return "chc";
  if (levels.has("phc")) return "phc";
  if (levels.has("sub-centre")) return "sub-centre";
  if (levels.has("hospital")) return "hospital";
  return "other";
}

function normalizedNameSimilarity(a: string, b: string): number {
  const left = normalizedName(a);
  const right = normalizedName(b);
  if (!left || !right) return 0;
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    let diagonal = previous[0];
    previous[0] = row;
    for (let column = 1; column <= right.length; column += 1) {
      const above = previous[column];
      previous[column] = Math.min(
        previous[column] + 1,
        previous[column - 1] + 1,
        diagonal + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return 1 - previous[right.length] / Math.max(left.length, right.length);
}

function hasConflictingIdentifiers(a: HealthcarePlace, b: HealthcarePlace): boolean {
  return (
    (a.osmType !== undefined &&
      a.osmId !== undefined &&
      b.osmType !== undefined &&
      b.osmId !== undefined &&
      (a.osmType !== b.osmType || a.osmId !== b.osmId)) ||
    (a.wikidataId !== undefined &&
      b.wikidataId !== undefined &&
      a.wikidataId !== b.wikidataId)
  );
}

function normalizedWard(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

function hasConflictingWard(a: HealthcarePlace, b: HealthcarePlace): boolean {
  return Boolean(a.ward && b.ward && normalizedWard(a.ward) !== normalizedWard(b.ward));
}

function shareOpenCityLayer(a: HealthcarePlace, b: HealthcarePlace): boolean {
  const aLayers = a.sources
    .filter((source) => source.sourceId === "opencity")
    .map((source) => source.layerId);
  const bLayers = b.sources
    .filter((source) => source.sourceId === "opencity")
    .map((source) => source.layerId);
  return aLayers.some((layerId) => bLayers.some((otherLayerId) =>
    layerId === undefined || otherLayerId === undefined || layerId === otherLayerId,
  ));
}

function canMergeByIdentity(a: HealthcarePlace, b: HealthcarePlace): boolean {
  const aIds = new Set(stableIdentifiers(a));
  const sharesStableId = stableIdentifiers(b).some((identifier) => aIds.has(identifier));
  return (
    sharesStableId &&
    a.category === b.category &&
    !shareOpenCityLayer(a, b) &&
    !hasConflictingIdentifiers(a, b) &&
    !hasConflictingWard(a, b)
  );
}

function canMergeHeuristically(a: HealthcarePlace, b: HealthcarePlace): boolean {
  const levelA = healthFacilityLevel(a.name);
  const levelB = healthFacilityLevel(b.name);
  if (
    levelA !== "other" &&
    levelB !== "other" &&
    levelA !== "mixed" &&
    levelB !== "mixed" &&
    levelA !== levelB
  ) {
    return false;
  }
  const sameLevel =
    levelA === levelB && levelA !== "other" && levelA !== "mixed";
  const categoriesCompatible =
    a.category === b.category ||
    (sameLevel && (a.category === "other" || b.category === "other"));
  const distanceLimit = sameLevel ? 0.075 : MERGE_DISTANCE_KM;
  return (
    categoriesCompatible &&
    !shareOpenCityLayer(a, b) &&
    !hasConflictingIdentifiers(a, b) &&
    !hasConflictingWard(a, b) &&
    distanceBetween(a.coordinates, b.coordinates) <= distanceLimit &&
    hasMeaningfulName(a.name) &&
    hasMeaningfulName(b.name) &&
    normalizedNameSimilarity(a.name, b.name) >= MERGE_NAME_SIMILARITY
  );
}

function gridCell(coordinates: Coordinates): string {
  const latitudeMeters = coordinates.lat * 110_574;
  const longitudeMeters =
    coordinates.lon * 111_320 * Math.cos((coordinates.lat * Math.PI) / 180);
  return `${Math.floor(latitudeMeters / GRID_CELL_METERS)}:${Math.floor(longitudeMeters / GRID_CELL_METERS)}`;
}

function neighboringCells(coordinates: Coordinates): string[] {
  const [latIndex, lonIndex] = gridCell(coordinates).split(":").map(Number);
  const cells: string[] = [];
  for (let latOffset = -1; latOffset <= 1; latOffset += 1) {
    for (let lonOffset = -1; lonOffset <= 1; lonOffset += 1) {
      cells.push(`${latIndex + latOffset}:${lonIndex + lonOffset}`);
    }
  }
  return cells;
}

function isMissingFieldValue(value: unknown): boolean {
  return value === undefined || value === null || (Array.isArray(value) && value.length === 0);
}

function shouldPreferIncomingField(
  existingValue: unknown,
  existingSource: SourceRecord | undefined,
  incomingValue: unknown,
  incomingSource: SourceRecord | undefined,
): boolean {
  if (isMissingFieldValue(incomingValue)) return false;
  if (isMissingFieldValue(existingValue)) return true;
  if (!incomingSource) return false;
  if (!existingSource) return true;
  return sourcePriority(incomingSource.sourceId) < sourcePriority(existingSource.sourceId);
}

function mergePlaces(
  existing: HealthcarePlace,
  incoming: HealthcarePlace,
  origin: Coordinates,
): HealthcarePlace {
  const merged: HealthcarePlace = {
    ...existing,
    sources: [...existing.sources],
    fieldProvenance: { ...existing.fieldProvenance },
    specialties: existing.specialties,
  };
  const fields: PlaceField[] = [
    "name",
    "category",
    "coordinates",
    "address",
    "phone",
    "website",
    "openingHours",
    "specialties",
    "ward",
    "adminWard",
  ];

  for (const field of fields) {
    const existingValue = existing[field];
    const incomingValue = incoming[field];
    const existingSource = existing.fieldProvenance[field];
    const incomingSource = incoming.fieldProvenance[field];
    if (
      shouldPreferIncomingField(
        existingValue,
        existingSource,
        incomingValue,
        incomingSource,
      )
    ) {
      Object.assign(merged, { [field]: incomingValue });
      if (incomingSource) merged.fieldProvenance[field] = incomingSource;
      else delete merged.fieldProvenance[field];
    }
  }

  const sourceKeys = new Set(merged.sources.map((source) => `${source.sourceId}:${source.recordId}`));
  for (const source of incoming.sources) {
    const key = `${source.sourceId}:${source.recordId}`;
    if (!sourceKeys.has(key)) {
      merged.sources.push(source);
      sourceKeys.add(key);
    }
  }
  merged.id =
    sourcePriority(incoming.sources[0].sourceId) <
    sourcePriority(existing.sources[0].sourceId)
      ? incoming.id
      : existing.id;
  merged.categoryLabel = categoryLabels[merged.category];
  merged.wikidataId = existing.wikidataId ?? incoming.wikidataId;
  merged.osmType = existing.osmType ?? incoming.osmType;
  merged.osmId = existing.osmId ?? incoming.osmId;
  const selectedCoordinateSource = merged.fieldProvenance.coordinates;
  const incomingCoordinatesWon =
    selectedCoordinateSource?.sourceId === incoming.fieldProvenance.coordinates?.sourceId &&
    selectedCoordinateSource?.recordId === incoming.fieldProvenance.coordinates?.recordId;
  merged.approximate = incomingCoordinatesWon ? incoming.approximate : existing.approximate;
  merged.distanceKm = distanceBetween(origin, merged.coordinates);
  return merged;
}

export function mergeHealthcarePlaces(
  origin: Coordinates,
  ...sourceResults: HealthcarePlace[][]
): HealthcarePlace[] {
  const merged: HealthcarePlace[] = [];
  const stableIndex = new Map<string, Set<number>>();
  const gridIndex = new Map<string, Set<number>>();

  const addIndex = (index: Map<string, Set<number>>, key: string, value: number) => {
    const bucket = index.get(key) ?? new Set<number>();
    bucket.add(value);
    index.set(key, bucket);
  };

  const indexPlace = (place: HealthcarePlace, index: number) => {
    for (const identifier of stableIdentifiers(place)) {
      addIndex(stableIndex, identifier, index);
    }
    addIndex(gridIndex, gridCell(place.coordinates), index);
  };

  for (const place of sourceResults.flat()) {
    const identityCandidates = new Set<number>();
    for (const identifier of stableIdentifiers(place)) {
      for (const index of stableIndex.get(identifier) ?? []) identityCandidates.add(index);
    }
    let matchIndex = Array.from(identityCandidates).find((index) =>
      canMergeByIdentity(merged[index], place),
    );

    if (matchIndex === undefined) {
      const nearbyCandidates = new Set<number>();
      for (const cell of neighboringCells(place.coordinates)) {
        for (const index of gridIndex.get(cell) ?? []) nearbyCandidates.add(index);
      }
      matchIndex = Array.from(nearbyCandidates).find((index) =>
        canMergeHeuristically(merged[index], place),
      );
    }

    if (matchIndex === undefined) {
      matchIndex = merged.push(place) - 1;
    } else {
      merged[matchIndex] = mergePlaces(merged[matchIndex], place, origin);
    }
    indexPlace(merged[matchIndex], matchIndex);
  }

  return merged.sort((a, b) => a.distanceKm - b.distanceKm);
}

export function filterPlaces(
  places: HealthcarePlace[],
  category: CategoryFilter,
  specialty: string,
): HealthcarePlace[] {
  return places.filter((place) => {
    const matchesCategory =
      category === "all" ||
      (category === "government"
        ? place.sources.some((source) => source.sourceId === "opencity" && source.governmentListed)
        : place.category === category);
    const matchesSpecialty =
      !specialty || place.specialties.some((item) => item.toLowerCase() === specialty.toLowerCase());
    return matchesCategory && matchesSpecialty;
  });
}
