import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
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
const licenseLabel = "GODL-India";
const permissionNote =
  "Licensed under the Government Open Data License - India (GODL-India) as stated in the data.gov.in Terms of Use (accessed 2026-12-23). The resource's own license metadata field is blank; attribution is retained as required by GODL-India.";
const rightsVerifiedAt = "2026-12-23";
const corsVerifiedAt = process.env.HOSPITAL_DIRECTORY_CORS_VERIFIED_AT || rightsVerifiedAt;
const retrievedAt = new Date().toISOString();
const maxRawBytes = 25 * 1024 * 1024;
const maxLayerBytes = 2 * 1024 * 1024;
const maxTotalBytes = 8 * 1024 * 1024;
const indiaBounds = { minLat: 6, maxLat: 37.2, minLon: 68, maxLon: 97.5 };
const searchRadiusMarginLatDegrees = 0.3;
const searchRadiusMarginLonDegrees = 0.4;
const sensitiveTextPattern = /@|https?:\/\/|(?:\+?\d[\d\s().-]{7,}\d)/i;
const literalNewlinePattern = /\\[nrt]/i;

// The source CSV is a 2011-era directory: Telangana was listed under Andhra
// Pradesh and Ladakh under Jammu & Kashmir in the Census 2011 district
// reference used for validation. Source district rows labelled with the
// district name in the State column are corrected to their actual state.
const stateAliases = new Map([
  ["andamanandnicobarislands", "andamanandnicobar"],
  ["arunachalpradesh", "arunanchalpradesh"],
  ["dadraandnagarhaveli", "dadaranagarhavelli"],
  ["delhi", "nctofdelhi"],
  ["jammuandkashmir", "jammuandkashmir"],
  ["ladakh", "jammuandkashmir"],
  ["orissa", "odisha"],
  ["pondicherry", "puducherry"],
  ["telangana", "andhrapradesh"],
]);
const stateNameFixes = new Map([["North Twenty Four Parganas", "West Bengal"]]);

const districtAliases = new Map([
  ["ahmedabad", ["ahmadabad"]],
  ["ahmadabad", ["ahmedabad"]],
  ["bangalore", ["bangaloreurban", "bangalorerural", "bengaluru", "bengaluruurban", "bengalururural"]],
  ["bengaluru", ["bangaloreurban", "bangalorerural", "bangalore"]],
  ["bengaluruurban", ["bangaloreurban"]],
  ["bengalururural", ["bangalorerural"]],
  ["mumbai", ["mumbaisuburban", "mumbaiccity"]],
  ["mumbaisuburban", ["mumbai"]],
  ["mumbaiccity", ["mumbai"]],
  ["north24parganas", ["northtwentyfourparganas"]],
  ["northtwentyfourparganas", ["north24parganas"]],
  ["south24parganas", ["southtwentyfourparganas"]],
  ["southtwentyfourparganas", ["south24parganas"]],
  ["haora", ["howrah"]],
  ["howrah", ["haora"]],
  ["hugli", ["hooghly"]],
  ["hooghly", ["hugli"]],
  ["purbamedinipur", ["medinipureast"]],
  ["pashchimmedinipur", ["medinipurwest"]],
  ["medinipureast", ["purbamedinipur"]],
  ["medinipurwest", ["pashchimmedinipur"]],
  ["spsnellore", ["sripottisriramulunellore", "nellore"]],
  ["nellore", ["sripottisriramulunellore", "spsnellore"]],
  ["ysr", ["kadapa", "cuddapah"]],
  ["kadapa", ["ysr", "cuddapah"]],
  ["kurnool", ["kurnool"]],
  ["prakasam", ["prakasam"]],
  ["chittoor", ["chittoor"]],
  ["anantapur", ["anantapur", "anantpuramu"]],
  ["srikakulam", ["srikakulam"]],
  ["vizianagaram", ["vizianagaram"]],
  ["visakhapatnam", ["visakhapatnam", "vishakhapatnam"]],
  ["eastgodavari", ["eastgodavari"]],
  ["westgodavari", ["westgodavari"]],
  ["krishna", ["krishna"]],
  ["guntur", ["guntur"]],
  ["prakasham", ["prakasam"]],
  ["tiruvallur", ["thiruvallur"]],
  ["thiruvallur", ["tiruvallur"]],
  ["kanchipuram", ["kancheepuram", "kanchipuram"]],
  ["kancheepuram", ["kanchipuram"]],
  ["tuticorin", ["thoothukkudi", "thoothukudi"]],
  ["thoothukkudi", ["tuticorin"]],
  ["tirunelveli", ["tirunelveli", "tirunelvelikattabomman"]],
  ["kanyakumari", ["kanniyakumari"]],
  ["kanniyakumari", ["kanyakumari"]],
  ["viluppuram", ["villupuram"]],
  ["villupuram", ["viluppuram"]],
  ["nagapattinam", ["nagapattinam"]],
  ["tiruvarur", ["tiruvarur"]],
  ["thanjavur", ["thanjavur"]],
  ["pudukkottai", ["pudukkottai"]],
  ["madurai", ["madurai"]],
  ["virudhunagar", ["virudhunagar"]],
  ["ramanathapuram", ["ramanathapuram"]],
  ["sivaganga", ["sivaganga"]],
  ["dindigul", ["dindigul"]],
  ["karur", ["karur"]],
  ["tiruchirappalli", ["tiruchirappalli", "tiruchchirappalli"]],
  ["perambalur", ["perambalur"]],
  ["ariyalur", ["ariyalur"]],
  ["cuddalore", ["cuddalore"]],
  ["dharmapuri", ["dharmapuri"]],
  ["krishnagiri", ["krishnagiri"]],
  ["salem", ["salem"]],
  ["namakkal", ["namakkal"]],
  ["erode", ["erode"]],
  ["tiruppur", ["tiruppur"]],
  ["coimbatore", ["coimbatore"]],
  ["nilgiris", ["thenilgiris", "nilgiris"]],
  ["thenilgiris", ["nilgiris"]],
  ["gurgaon", ["gurugram"]],
  ["gurugram", ["gurgaon"]],
  ["mewat", ["nuh"]],
  ["nuh", ["mewat"]],
  ["faridabad", ["faridabad"]],
  ["palwal", ["palwal"]],
  ["rewari", ["rewari"]],
  ["mahendragarh", ["mahendragarh"]],
  ["jhajjar", ["jhajjar"]],
  ["rohtak", ["rohtak"]],
  ["sonipat", ["sonipat", "sonepat"]],
  ["sonepat", ["sonipat"]],
  ["panipat", ["panipat"]],
  ["karnal", ["karnal"]],
  ["kurukshetra", ["kurukshetra"]],
  ["kaithal", ["kaithal"]],
  ["jind", ["jind"]],
  ["hisar", ["hisar"]],
  ["fatehabad", ["fatehabad"]],
  ["sirsa", ["sirsa"]],
  ["bhiwani", ["bhiwani"]],
  ["ambala", ["ambala"]],
  ["yamunanagar", ["yamunanagar", "yamunanagar"]],
  ["panchkula", ["panchkula"]],
  ["charkhidadri", ["charkhidadri"]],
  ["charkhidadri", ["charkhidardri", "charkhidadri"]],
]);

const districtData = JSON.parse(
  readFileSync(new URL("./data/india-districts-2011.json", import.meta.url), "utf8"),
);

function compactName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "");
}

function stateKey(value) {
  const key = compactName(value);
  return stateAliases.get(key) ?? key;
}

function districtKeyVariants(value) {
  const key = compactName(value).replace(/^district/, "").replace(/district$/, "");
  const variants = new Set([key]);
  for (const alias of districtAliases.get(key) ?? []) variants.add(alias);
  return variants;
}

function keysMatch(a, b) {
  for (const left of a) {
    for (const right of b) {
      if (!left || !right) continue;
      if (left === right) return true;
      if (left.length >= 5 && right.length >= 5 && (left.includes(right) || right.includes(left))) {
        return true;
      }
    }
  }
  return false;
}

const districtReference = districtData.map((district) => ({
  district: district.district,
  state: district.state,
  stateKey: stateKey(district.state),
  bbox: district.bbox,
  rings: district.rings,
  keys: districtKeyVariants(district.district),
}));
const districtsByState = new Map();
for (const district of districtReference) {
  if (!districtsByState.has(district.stateKey)) districtsByState.set(district.stateKey, []);
  districtsByState.get(district.stateKey).push(district);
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

export function districtsContaining(lat, lon) {
  return districtReference.filter(
    (district) =>
      lat >= district.bbox[1] &&
      lat <= district.bbox[3] &&
      lon >= district.bbox[0] &&
      lon <= district.bbox[2] &&
      pointInRings(lon, lat, district.rings),
  );
}

export function normalizedKey(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

export function parseCsv(text) {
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

/** Cleans source text, including literal backslash-n sequences present in the CSV. */
export function cleanText(value) {
  const cleaned = String(value ?? "")
    .replace(/\\[nrt]/gi, ", ")
    .replace(/\r\n|\r|\n/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/(?:,\s*)+/g, ", ")
    .replace(/^[,\s]+|[,\s]+$/g, "")
    .trim();
  return cleaned && !sensitiveTextPattern.test(cleaned) ? cleaned : "";
}

function hasLiteralNewline(value) {
  return literalNewlinePattern.test(String(value ?? ""));
}

/** Returns the first plausible public facility phone number from a row. */
export function pickPublicPhone(row) {
  const columns = [
    "Telephone",
    "Emergency_Num",
    "Ambulance_Phone_No",
    "Bloodbank_Phone_No",
    "Helpline",
    "Tollfree",
    "Mobile_Number",
  ];
  for (const column of columns) {
    const raw = String(row[normalizedKey(column)] ?? "").trim();
    if (!raw || raw === "0" || /^(na|n\/a|nil|none)$/i.test(raw)) continue;
    const candidates = raw.split(/[,;/|]+/).map((part) => part.trim()).filter(Boolean);
    for (const candidate of candidates) {
      if (!/^[+\d][\d\s().-]{5,22}$/.test(candidate)) continue;
      const digits = candidate.replace(/\D/g, "");
      if (digits.length < 7 || digits.length > 15 || /^0+$/.test(digits)) continue;
      return candidate.replace(/\s+/g, " ");
    }
  }
  return "";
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

function stableId(state, name, category, address, coordinates) {
  return createHash("sha256")
    .update(
      `${state.toLocaleLowerCase("en-IN")}|${name.toLocaleLowerCase("en-IN")}|${category}|${address}|${coordinates ? `${coordinates.lat}|${coordinates.lon}` : "unconfirmed"}`,
    )
    .digest("hex")
    .slice(0, 20);
}

export function parseCoordinates(value) {
  const parts = String(value ?? "").split(",").map((part) => Number(part.trim()));
  if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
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

export function validateCoordinateAgainstStateDistrict(coordinates, state, district) {
  const containing = districtsContaining(coordinates.lat, coordinates.lon);
  if (containing.length === 0) {
    return { confirmed: false, reason: "outsideDistrictBoundaries" };
  }
  const reportedStateKey = stateKey(state);
  const stateMatches = containing.filter((entry) => entry.stateKey === reportedStateKey);
  if (stateMatches.length === 0) {
    return { confirmed: false, reason: "stateMismatch" };
  }
  const reportedKeys = districtKeyVariants(district);
  const knownDistricts = districtsByState.get(reportedStateKey) ?? [];
  const reportKnown = knownDistricts.some((entry) => keysMatch(entry.keys, reportedKeys));
  if (!reportKnown) {
    // Post-2011 districts (for example Telangana's newer districts) are not in
    // the Census 2011 reference; accept state-level containment only.
    return { confirmed: true, validation: "state" };
  }
  const districtMatches = containing.filter(
    (entry) =>
      entry.stateKey === reportedStateKey && keysMatch(entry.keys, reportedKeys),
  );
  if (districtMatches.length === 0) {
    return { confirmed: false, reason: "districtMismatch" };
  }
  return { confirmed: true, validation: "district" };
}

export function buildHospitalDirectory(rows) {
  const diagnostics = {
    sourceRows: rows.length,
    missingNames: 0,
    duplicates: 0,
    missingCoordinates: 0,
    sharedPlaceholderCoordinates: 0,
    outsideDistrictBoundaries: 0,
    stateMismatch: 0,
    districtMismatch: 0,
    literalNewlinesCleaned: 0,
    phonesKept: 0,
    confirmedRecords: 0,
    unconfirmedRecords: 0,
    stateLayers: 0,
  };
  const prepared = [];
  const coordinateGroups = new Map();

  for (const row of rows) {
    const name = cleanText(pick(row, ["Hospital_Name"]));
    if (!name) {
      diagnostics.missingNames += 1;
      continue;
    }
    const stateRaw = cleanText(pick(row, ["State"])) || "Unknown";
    const state = stateNameFixes.get(stateRaw) ?? stateRaw;
    const district = cleanText(pick(row, ["District"]));
    const village = cleanText(pick(row, ["Village"]));
    const coordinates = parseCoordinates(pick(row, ["Location_Coordinates"]));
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
    const phone = pickPublicPhone(row);
    const hadLiteralNewline =
      [name, ...addressFields.map((field) => pick(row, [field]))].some(hasLiteralNewline);
    const key = coordinates
      ? `${coordinates.lat.toFixed(5)},${coordinates.lon.toFixed(5)}`
      : null;
    if (key) {
      const group = coordinateGroups.get(key) ?? { count: 0, places: new Set() };
      group.count += 1;
      group.places.add(`${stateKey(state)}|${compactName(district)}`);
      coordinateGroups.set(key, group);
    }
    prepared.push({
      name,
      category,
      state,
      district,
      village,
      coordinates,
      coordinateKey: key,
      address,
      phone,
      hadLiteralNewline,
    });
  }

  const seenRecords = new Set();
  const recordsByState = new Map();
  const stateSummary = new Map();
  const stateCounts = {};
  for (const item of prepared) {
    stateCounts[item.state] = (stateCounts[item.state] ?? 0) + 1;
    let coordinates = item.coordinates;
    let confirmed = false;
    if (!coordinates) {
      diagnostics.missingCoordinates += 1;
    } else {
      const group = coordinateGroups.get(item.coordinateKey);
      const sharedAcrossPlaces = group && group.places.size > 1;
      if (group && (group.count >= 3 || (group.count >= 2 && sharedAcrossPlaces))) {
        diagnostics.sharedPlaceholderCoordinates += 1;
        coordinates = undefined;
      } else {
        const validation = validateCoordinateAgainstStateDistrict(
          coordinates,
          item.state,
          item.district,
        );
        if (validation.confirmed) {
          confirmed = true;
        } else {
          diagnostics[validation.reason] = (diagnostics[validation.reason] ?? 0) + 1;
          coordinates = undefined;
        }
      }
    }
    if (item.hadLiteralNewline) diagnostics.literalNewlinesCleaned += 1;
    if (item.phone) diagnostics.phonesKept += 1;

    const duplicateKey = [
      item.name.toLocaleLowerCase("en-IN"),
      item.category,
      item.address,
      coordinates ? `${coordinates.lat}|${coordinates.lon}` : `unconfirmed|${item.district}|${item.village}`,
    ].join("|");
    if (seenRecords.has(duplicateKey)) {
      diagnostics.duplicates += 1;
      continue;
    }
    seenRecords.add(duplicateKey);

    const record = {
      id: stableId(item.state, item.name, item.category, item.address, coordinates),
      name: item.name,
      category: item.category,
      ...(confirmed
        ? { coordinates }
        : { locationConfirmed: false }),
      ...(item.address ? { address: item.address } : {}),
      ...(item.district ? { district: item.district } : {}),
      ...(!confirmed && item.village ? { village: item.village } : {}),
      ...(item.phone ? { phone: item.phone } : {}),
    };
    if (confirmed) diagnostics.confirmedRecords += 1;
    else diagnostics.unconfirmedRecords += 1;

    const stateRecords = recordsByState.get(item.state) ?? [];
    stateRecords.push(record);
    recordsByState.set(item.state, stateRecords);
    const summary = stateSummary.get(item.state) ?? {
      count: 0,
      confirmedCount: 0,
      unconfirmedCount: 0,
    };
    summary.count += 1;
    if (confirmed) summary.confirmedCount += 1;
    else summary.unconfirmedCount += 1;
    stateSummary.set(item.state, summary);
  }
  diagnostics.stateLayers = recordsByState.size;
  return { recordsByState, stateSummary, diagnostics, stateCounts };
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

function layerNotice(layers, diagnostics) {
  const lines = [
    "# National Hospital Directory data notice",
    "",
    `Source: [data.gov.in National Hospital Directory](${sourceUrl})`,
    "Credit: data.gov.in National Hospital Directory",
    `Licence: ${licenseLabel} (https://www.data.gov.in/terms-of-use)`,
    `Retrieved: ${retrievedAt}`,
    "",
    permissionNote,
    "",
    "Published fields: facility name, broad category, sanitized address, district (and village where present), public facility phone number where the source lists one, and coordinates only when the point is confirmed against the reported state/district and is not a shared placeholder. Records without a confirmed point omit coordinates and are marked `\"locationConfirmed\": false`; the app labels them \"location unconfirmed\", shows no distance and excludes them from radius results. Emails, websites, named contacts, nodal-person numbers, staffing, bed counts and registration identifiers are excluded.",
    "",
    "## Processing diagnostics",
    "",
    `- Source rows: ${diagnostics.sourceRows}; retained: ${diagnostics.confirmedRecords + diagnostics.unconfirmedRecords}; duplicates removed: ${diagnostics.duplicates}`,
    `- Location confirmed: ${diagnostics.confirmedRecords}; location unconfirmed: ${diagnostics.unconfirmedRecords}`,
    `- Missing coordinates in source: ${diagnostics.missingCoordinates}; shared/placeholder coordinates rejected: ${diagnostics.sharedPlaceholderCoordinates}`,
    `- Rejected by 2011 district-boundary validation: outside boundaries ${diagnostics.outsideDistrictBoundaries}, state mismatch ${diagnostics.stateMismatch}, district mismatch ${diagnostics.districtMismatch}`,
    `- Literal backslash-n/t/r sequences cleaned in text fields: ${diagnostics.literalNewlinesCleaned}; public facility phones retained: ${diagnostics.phonesKept}`,
    "",
    "Coverage limits: the source has no rows for Delhi or Ladakh, and rows for several states carry no coordinates at all. State layers with no confirmed points have a null bounding box and are never loaded for radius searches. The source is an older facility directory; a listed facility is not proof that it is currently open.",
    "",
    "| State layer | Records | Confirmed location | Location unconfirmed | Retrieved |",
    "|---|---:|---:|---:|---|",
    ...layers.map(
      (layer) =>
        `| ${layer.name} | ${layer.count} | ${layer.confirmedCount} | ${layer.unconfirmedCount} | ${layer.retrievedAt} |`,
    ),
    "",
    `Policy: ${policyUrl}`,
    "",
  ];
  return lines.join("\n");
}

async function main() {
  const { size: rawBytes } = await stat(inputFile);
  if (rawBytes > maxRawBytes) {
    throw new Error(`Input CSV is ${rawBytes} bytes; the ${maxRawBytes}-byte source limit was exceeded.`);
  }

  const inputText = await readFile(inputFile, "utf8");
  const rows = parseCsv(inputText.replace(/^\uFEFF/, ""));
  const { recordsByState, stateSummary, diagnostics } = buildHospitalDirectory(rows);

  const layers = Array.from(recordsByState.entries())
    .map(([state, records]) => {
      const id = `directory-${safeSlug(state)}`;
      const confirmed = records.filter((record) => record.locationConfirmed !== false);
      const summary = stateSummary.get(state);
      return {
        id,
        name: state === "Unknown" ? "Hospital directory - unclassified state" : `Hospital directory - ${state}`,
        state,
        bbox: confirmed.length > 0 ? boundsFor(confirmed) : null,
        file: `layers/${id}.json`,
        count: records.length,
        confirmedCount: summary.confirmedCount,
        unconfirmedCount: summary.unconfirmedCount,
        retrievedAt,
        license: licenseLabel,
        resourcePageUrl: sourceUrl,
        rightsEvidenceUrl: policyUrl,
        permissionNote,
        rightsVerifiedAt,
        corsVerifiedAt,
        creditText: "Source: data.gov.in National Hospital Directory",
        policyUrl,
      };
    })
    .sort((a, b) => a.state.localeCompare(b.state));

  if (layers.length === 0) throw new Error("No named facility rows remained in the CSV.");
  let totalBytes = 0;
  const writtenFiles = new Set();
  const generatedFiles = [];
  for (const layer of layers) {
    const records = recordsByState.get(layer.state);
    const filePath = path.join(outputDirectory, layer.file);
    const content = `${JSON.stringify({ records })}\n`;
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
    version: 2,
    retrievedAt,
    source: "data.gov.in National Hospital Directory",
    sourceUrl,
    license: licenseLabel,
    permissionNote,
    rightsVerifiedAt,
    corsVerifiedAt,
    rightsEvidenceUrl: policyUrl,
    creditText: "Source: data.gov.in National Hospital Directory",
    policyUrl,
    diagnostics: { ...diagnostics, sanitizedBytes: totalBytes, sourceBytes: rawBytes },
    layers,
  };
  await writeFile(
    path.join(outputDirectory, "index.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
  await writeFile(path.join(outputDirectory, "NOTICE.md"), layerNotice(layers, diagnostics), "utf8");
  console.log(
    JSON.stringify(
      {
        ...diagnostics,
        totalRecords: layers.reduce((count, layer) => count + layer.count, 0),
        stateLayers: layers.length,
        sanitizedBytes: totalBytes,
        sourceBytes: rawBytes,
      },
      null,
      2,
    ),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
