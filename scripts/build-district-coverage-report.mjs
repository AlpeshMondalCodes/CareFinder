import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Builds the per-district coverage report from the generated OpenStreetMap
// district files/manifest and the sanitized National Hospital Directory
// layers. It does not download anything: both local sources already carry
// URL, licence, and retrieval-date metadata.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const osmDirectory = path.join(root, "public", "data", "osm", "india-directory");
const hospitalDirectory = path.join(root, "public", "data", "hospital-directory");
const pmgsyDirectory = path.join(root, "public", "data", "pmgsy", "india-directory");

function compact(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "");
}

const canonicalStates = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
  "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands",
  "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
  "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];
const canonicalStateByKey = new Map(canonicalStates.map((state) => [compact(state), state]));
const nhdStateAliases = new Map([
  ["andamanandnicobarislands", "Andaman and Nicobar Islands"],
  ["arunachalpradesh", "Arunachal Pradesh"],
  ["dadraandnagarhaveli", "Dadra and Nagar Haveli and Daman and Diu"],
  ["damananddiu", "Dadra and Nagar Haveli and Daman and Diu"],
  ["delhi", "Delhi"],
  ["nctofdelhi", "Delhi"],
  ["jammuandkashmir", "Jammu and Kashmir"],
  ["ladakh", "Ladakh"],
  ["orissa", "Odisha"],
  ["pondicherry", "Puducherry"],
  ["telangana", "Telangana"],
]);

// National Hospital Directory districts renamed or respelled since the 2011
// Census, plus the few rows placed under the wrong state label. Values are the
// Census 2011 reference district names, except post-2011 districts mapped to
// the 2011 parent district whose polygon contains them.
const districtAliases = new Map([
  ["ahmedabad", "Ahmadabad"],
  ["ahmednagar", "Ahmadnagar"],
  ["angul", "Anugul"],
  ["baleswar", "Baleshwar"],
  ["ballari", "Bellary"],
  ["baramulla", "Baramula"],
  ["bardhaman", "Barddhaman"],
  ["beed", "Bid"],
  ["belagavi", "Belgaum"],
  ["bengaluru", "Bangalore"],
  ["bengalururural", "Bangalore Rural"],
  ["bengaluruurban", "Bangalore"],
  ["bhadohi", "Sant Ravi Das Nagar(bhadohi)"],
  ["boudh", "Bauda"],
  ["budgam", "Badgam"],
  ["buldhana", "Buldana"],
  ["burahanpur", "Burhanpur"],
  ["chamarajanagar", "Chamrajnagar"],
  ["chikkaballapur", "Chikkaballapura"],
  ["chikkamagaluru", "Chikmagalur"],
  ["chittorgarh", "Chittaurgarh"],
  ["coochbehar", "Koch Bihar"],
  ["dahod", "Dohad"],
  ["damoh", "Damoh"],
  ["dang", "The Dangs"],
  ["dantewada", "Dakshin Bastar Dantewada"],
  ["darjeeling", "Darjiling"],
  ["davangere", "Davanagere"],
  ["dholpur", "Dhaulpur"],
  ["dinajpurdakshin", "Dakshin Dinajpur"],
  ["dinajpuruttar", "Uttar Dinajpur"],
  ["eastchamparan", "Purba Champaran"],
  ["eastgarohills", "East Garo Hills"],
  ["eastkhsihills", "East Khasi Hills"],
  ["eastkhashills", "East Khasi Hills"],
  ["eastnimar", "East Nimar"],
  ["eastsikkim", "East"],
  ["eastsinghbhum", "Purbi Singhbhum"],
  ["eastgodavari", "East Godavari"],
  ["eastkameng", "East Kameng"],
  ["eastsiang", "East Siang"],
  ["faridabad", "Faridabad"],
  ["gadchiroli", "Garhchiroli"],
  ["gondia", "Gondiya"],
  ["haridwar", "Hardwar"],
  ["hathras", "Mahamaya Nagar"],
  ["hazaribag", "Hazaribagh"],
  ["hooghly", "Hugli"],
  ["howrah", "Haora"],
  ["jhunjhunu", "Jhunjhunun"],
  ["koderma", "Kodarma"],
  ["jalore", "Jalor"],
  ["kabirdham", "Kabeerdham"],
  ["kamrupmetro", "Kamrup Metropolitan"],
  ["kanchipuram", "Kancheepuram"],
  ["kanker", "Uttar Bastar Kanker"],
  ["khandwa", "East Nimar"],
  ["khargone", "West Nimar"],
  ["kodarma", "Kodarma"],
  ["korea", "Koriya"],
  ["lahaulandspiti", "Lahul & Spiti"],
  ["lawngtlai", "Lawangtlai"],
  ["mahabubnagar", "Mahbubnagar"],
  ["malda", "Maldah"],
  ["medinipureast", "Purba Medinipur"],
  ["medinipurwest", "Pashchim Medinipur"],
  ["mungeli", "Bilaspur"],
  ["muzzffarpur", "Muzaffarpur"],
  ["mysuru", "Mysore"],
  ["nabarangpur", "Nabarangapur"],
  ["nagapattinam", "Nagappattinam"],
  ["narsinghpur", "Narsimhapur"],
  ["nawanshahr", "Shahid Bhagat Singh Nagar"],
  ["palghar", "Thane"],
  ["panchmahal", "Panch Mahals"],
  ["paurigarhwal", "Garhwal"],
  ["perintalmanna", "Malappuram"],
  ["purulia", "Puruliya"],
  ["sasnagar", "Sahibzada Ajit Singh Nagar"],
  ["saran", "Saran (chhapra)"],
  ["seraikellakharsawan", "Saraikela-kharsawan"],
  ["shadol", "Shahdol"],
  ["shivamogga", "Shimoga"],
  ["shravasti", "Shrawasti"],
  ["sonepur", "Subarnapur"],
  ["spsrnellore", "Sri Potti Sriramulu Nellore"],
  ["srimuktsarsahib", "Muktsar"],
  ["tiruvallur", "Thiruvallur"],
  ["tiruvarur", "Thiruvarur"],
  ["tumakuru", "Tumkur"],
  ["tuticorin", "Thoothukkudi"],
  ["vijayapura", "Bijapur"],
  ["villupuram", "Viluppuram"],
  ["virudhunagar", "Virudunagar"],
  ["westchamparan", "Pashchim Champaran"],
  ["westsinghbhum", "Pashchimi Singhbhum"],
  ["24pargsn", "North 24 Parganas"],
  ["north24parganas", "North 24 Parganas"],
  ["south24parganas", "South 24 Parganas"],
  ["amroha", "Jyotiba Phule Nagar"],
  ["hyderabad", "Hyderabad"],
]);

function canonicalNhdState(value) {
  const key = compact(value);
  return nhdStateAliases.get(key) ?? canonicalStateByKey.get(key) ?? String(value ?? "").trim();
}

function rowForDistrict(districts, state, district) {
  const targetKey = compact(district);
  if (!targetKey) return undefined;
  const aliasKey = compact(districtAliases.get(targetKey) ?? district);
  const inState = districts.filter((row) => row.state === state);
  const direct = inState.find(
    (row) => compact(row.district) === targetKey || compact(row.district) === aliasKey,
  );
  if (direct) return direct;
  const globalMatches = districts.filter(
    (row) => compact(row.district) === targetKey || compact(row.district) === aliasKey,
  );
  return globalMatches.length === 1 ? globalMatches[0] : undefined;
}

function formatCount(value) {
  return Number(value).toLocaleString("en-IN");
}

function markdownEscape(value) {
  return String(value).replace(/\|/g, "\\|");
}

async function main() {
  const osmManifest = JSON.parse(await readFile(path.join(osmDirectory, "index.json"), "utf8"));
  const hospitalManifest = JSON.parse(await readFile(path.join(hospitalDirectory, "index.json"), "utf8"));
  const pmgsyManifest = JSON.parse(await readFile(path.join(pmgsyDirectory, "index.json"), "utf8"));
  const pmgsyUnconfirmed = JSON.parse(
    await readFile(path.join(pmgsyDirectory, pmgsyManifest.unconfirmedFile), "utf8"),
  );
  const districts = osmManifest.layers.map((layer) => ({
    state: layer.state,
    district: layer.district,
    osmRecords: layer.count,
    nhdRecords: 0,
    nhdConfirmed: 0,
    nhdUnconfirmed: 0,
    pmgsyRecords: 0,
    pmgsyUnconfirmed: 0,
  }));
  const districtByKey = new Map(districts.map((row) => [`${row.state}|${row.district}`, row]));
  const unmatchedNhd = new Map();
  let nhdTotal = 0;
  let nhdMatched = 0;
  for (const layer of hospitalManifest.layers) {
    const file = JSON.parse(await readFile(path.join(hospitalDirectory, layer.file), "utf8"));
    for (const record of file.records) {
      nhdTotal += 1;
      const state = canonicalNhdState(layer.state);
      const row = rowForDistrict(districts, state, record.district);
      if (row) {
        row.nhdRecords += 1;
        if (record.locationConfirmed === false) row.nhdUnconfirmed += 1;
        else row.nhdConfirmed += 1;
        nhdMatched += 1;
      } else {
        const key = `${state}|${record.district || "(blank)"}`;
        const current = unmatchedNhd.get(key) ?? { state, district: record.district || "(blank)", records: 0 };
        current.records += 1;
        unmatchedNhd.set(key, current);
      }
    }
  }

  const unmatchedPmgsy = new Map();
  let pmgsyConfirmedMatched = 0;
  for (const layer of pmgsyManifest.layers) {
    const row = districtByKey.get(`${layer.state}|${layer.district}`);
    if (row) {
      row.pmgsyRecords += layer.count;
      pmgsyConfirmedMatched += layer.count;
    }
  }
  let pmgsyUnconfirmedMatched = 0;
  for (const record of pmgsyUnconfirmed.records) {
    const state = canonicalNhdState(record.reportedState);
    const row = rowForDistrict(districts, state, record.reportedDistrict);
    if (row) {
      row.pmgsyUnconfirmed += 1;
      pmgsyUnconfirmedMatched += 1;
    } else {
      const key = `${state}|${record.reportedDistrict || "(blank)"}`;
      const current = unmatchedPmgsy.get(key) ?? {
        state,
        district: record.reportedDistrict || "(blank)",
        records: 0,
      };
      current.records += 1;
      unmatchedPmgsy.set(key, current);
    }
  }

  for (const row of districts) {
    if (
      row.osmRecords === 0 &&
      row.nhdRecords === 0 &&
      row.pmgsyRecords === 0 &&
      row.pmgsyUnconfirmed === 0
    ) {
      row.gap = "No local record — gap";
    } else {
      const represented = [];
      if (row.osmRecords > 0) represented.push("OSM");
      if (row.nhdRecords > 0) represented.push("NHD");
      if (row.pmgsyRecords > 0) represented.push("PMGSY");
      if (row.pmgsyUnconfirmed > 0) {
        represented.push(row.pmgsyRecords > 0 ? "PMGSY unconfirmed" : "PMGSY unconfirmed only");
      }
      row.gap = represented.join(" + ");
    }
  }

  const states = canonicalStates.map((state) => {
    const rows = districts.filter((row) => row.state === state);
    const unmatched = [...unmatchedNhd.values()]
      .filter((row) => row.state === state)
      .reduce((sum, row) => sum + row.records, 0);
    const unmatchedPmgsyRecords = [...unmatchedPmgsy.values()]
      .filter((row) => row.state === state)
      .reduce((sum, row) => sum + row.records, 0);
    return {
      state,
      districts: rows.length,
      districtsWithOsm: rows.filter((row) => row.osmRecords > 0).length,
      districtsWithPmgsy: rows.filter((row) => row.pmgsyRecords > 0).length,
      osmRecords: rows.reduce((sum, row) => sum + row.osmRecords, 0),
      nhdRecords: rows.reduce((sum, row) => sum + row.nhdRecords, 0) + unmatched,
      nhdConfirmed: rows.reduce((sum, row) => sum + row.nhdConfirmed, 0),
      nhdUnconfirmed: rows.reduce((sum, row) => sum + row.nhdUnconfirmed, 0),
      nhdUnmatched: unmatched,
      pmgsyRecords: rows.reduce((sum, row) => sum + row.pmgsyRecords, 0),
      pmgsyUnconfirmed: rows.reduce((sum, row) => sum + row.pmgsyUnconfirmed, 0) + unmatchedPmgsyRecords,
      pmgsyUnmatched: unmatchedPmgsyRecords,
    };
  });

  const totals = {
    states: states.length,
    census2011Districts: districts.length,
    osmRecords: districts.reduce((sum, row) => sum + row.osmRecords, 0),
    districtsWithOsm: districts.filter((row) => row.osmRecords > 0).length,
    districtsWithoutOsm: districts.filter((row) => row.osmRecords === 0).length,
    nhdRecords: nhdTotal,
    nhdMatched,
    nhdUnmatched: [...unmatchedNhd.values()].reduce((sum, row) => sum + row.records, 0),
    pmgsyKeptMedicalRows: pmgsyManifest.diagnostics.keptMedicalRows,
    pmgsyRecords: pmgsyManifest.layers.reduce((sum, layer) => sum + layer.count, 0),
    pmgsyDistricts: pmgsyManifest.layers.length,
    pmgsyUnconfirmed: pmgsyUnconfirmed.recordCount,
    pmgsyDuplicatesAgainstOsm: pmgsyManifest.diagnostics.duplicatesAgainstOsm,
    pmgsyDuplicatesAgainstHospital: pmgsyManifest.diagnostics.duplicatesAgainstHospitalDirectory,
    districtsWithoutAnyLocalRecord: districts.filter(
      (row) =>
        row.osmRecords === 0 &&
        row.nhdRecords === 0 &&
        row.pmgsyRecords === 0 &&
        row.pmgsyUnconfirmed === 0,
    ).length,
  };

  const unmatchedRows = [...unmatchedNhd.values()].sort(
    (a, b) =>
      a.state.localeCompare(b.state) ||
      b.records - a.records ||
      a.district.localeCompare(b.district),
  );
  const generatedAt = new Date().toISOString();
  const report = {
    generatedAt,
    scope:
      "36 states/UTs and 640 Census 2011 districts (DataMeet CC BY 4.0 reference; one unnamed placeholder polygon excluded). Post-2011 districts are not separately delineated and fall under their 2011 parent district.",
    sources: {
      osm: {
        url: osmManifest.sourceUrl,
        license: osmManifest.license,
        licenseUrl: osmManifest.licenseUrl,
        attribution: osmManifest.attribution,
        retrievedAt: osmManifest.retrievedAt,
      },
      nationalHospitalDirectory: {
        url: hospitalManifest.sourceUrl,
        resourcePageUrl: hospitalManifest.sourceUrl,
        license: hospitalManifest.license,
        rightsEvidenceUrl: hospitalManifest.rightsEvidenceUrl,
        retrievedAt: hospitalManifest.retrievedAt,
      },
      pmgsy: {
        url: pmgsyManifest.sourceUrl,
        csvBase: pmgsyManifest.sourceCsvBase,
        license: pmgsyManifest.license,
        licenseUrl: pmgsyManifest.licenseUrl,
        attribution: pmgsyManifest.attribution,
        dataDate: pmgsyManifest.dataDate,
        downloadedAt: pmgsyManifest.downloadedAt,
      },
      districtReference: osmManifest.districtReference,
    },
    totals,
    states,
    districts,
    unmatchedNhd: unmatchedRows,
    unmatchedPmgsyUnconfirmed: [...unmatchedPmgsy.values()].sort(
      (a, b) =>
        a.state.localeCompare(b.state) ||
        b.records - a.records ||
        a.district.localeCompare(b.district),
    ),
  };

  const lines = [
    "# District coverage report",
    "",
    `Generated: ${generatedAt}`,
    "",
    "This report covers all 36 states/UTs and 640 Census 2011 districts: every district has a generated per-district file in `districts/`, including districts with zero mapped records. District shapes are a 2011 Census reference (DataMeet, CC BY 4.0); districts created after 2011 are not separately delineated and their facilities are assigned to the 2011 parent district. This gap is not hidden: post-2011 districts are listed as a remaining limitation, not claimed as separately covered.",
    "",
    "## Sources",
    "",
    "| Source | URL | Licence | Data date | Use |",
    "|---|---|---|---|---|",
    `| OpenStreetMap via Geofabrik zonal extracts | ${osmManifest.sourceUrl} | ${osmManifest.license} (${osmManifest.licenseUrl}); ${osmManifest.attribution} | ${osmManifest.retrievedAt} | Imported into per-district local files. |`,
    `| National Hospital Directory (data.gov.in) | ${hospitalManifest.sourceUrl} | ${hospitalManifest.license} (${hospitalManifest.rightsEvidenceUrl}) | ${hospitalManifest.retrievedAt} | Imported state layers; counts used for comparison. |`,
    `| PMGSY Rural Facilities (GitHub mirror of the 2020 PMGSY survey) | ${pmgsyManifest.sourceUrl} | ${pmgsyManifest.license} (${pmgsyManifest.licenseUrl}); ${pmgsyManifest.attribution} | ${pmgsyManifest.dataDate} | Imported per district: Medical PHC, CHC and Bedded Hospital only; Veterinary Hospital excluded. |`,
    `| DataMeet Census 2011 district boundaries | ${osmManifest.districtReference.source} | ${osmManifest.districtReference.license} (${osmManifest.districtReference.licenseUrl}) | ${osmManifest.districtReference.retrievedAt} | Reference only for district assignment; not redistributed. |`,
    "",
    "Not imported (licence/access unresolved or incomplete — listed for traceability only): ABDM Health Facility Registry (`https://abdm.gov.in/health-facility-registry`, redirects to `https://nhpr.abdm.gov.in/nhpr/v4`; no public spatial API/terms verified), NHM (`https://nhm.gov.in/`, reachable but no facility-level open download verified), GeoSadak/PMGSY official map server (`https://geosadak-pmgsy.nic.in/`, host did not resolve; the 2020 PMGSY facility CSVs are imported from the GitHub mirror above), Census India open data (`https://opendata.censusindia.gov.in/`, host did not resolve), `udit-001/india-maps-data` (current district GeoJSON, but GitHub reports no licence), data.gov.in API (`https://api.data.gov.in/`, 403/404), OpenCity bulk download (`https://data.opencity.in/`, 403). See `scripts/data/README.md` for probe details.",
    "",
    "## Summary",
    "",
    `- States/UTs: **${totals.states}**; Census 2011 district files: **${totals.census2011Districts}**.`,
    `- OpenStreetMap local records: **${formatCount(totals.osmRecords)}**; districts with mapped records: **${totals.districtsWithOsm}**; without mapped records: **${totals.districtsWithoutOsm}**. All OSM records have a confirmed point (object centre for ways/relations).`,
    `- National Hospital Directory rows: **${formatCount(totals.nhdRecords)}** (35 state/UT labels; no Delhi or Ladakh rows). ${formatCount(totals.nhdMatched)} matched to a Census 2011 district; ${formatCount(totals.nhdUnmatched)} remain unmatched. Of the NHD rows, only rows with a confirmed point can appear in radius results; the rest are location unconfirmed.`,
    `- PMGSY Medical rows kept (PHC, CHC, Bedded Hospital; Veterinary Hospital excluded): **${formatCount(totals.pmgsyKeptMedicalRows)}**. After coordinate validation and de-duplication: **${formatCount(totals.pmgsyRecords)} confirmed** records in **${totals.pmgsyDistricts}** district files, plus **${formatCount(totals.pmgsyUnconfirmed)} location-unconfirmed** records in a separate by-district list. Duplicates removed against OSM: **${formatCount(totals.pmgsyDuplicatesAgainstOsm)}**; against the hospital directory: **${formatCount(totals.pmgsyDuplicatesAgainstHospital)}**.`,
    `- Districts with no local record from any source: **${totals.districtsWithoutAnyLocalRecord}**.`,
    "",
    "## Official facility count comparison",
    "",
    "The National Hospital Directory is the official data.gov.in directory used here for comparison. Its rows are not a live census of open facilities, and several states have no coordinate rows; a district with zero NHD rows is therefore a gap in this comparison, not evidence that no facility exists. The PMGSY 2020 survey is the other official source imported here: it is a facility survey, not a live functional register, and its PHC/CHC/Bedded Hospital categories are not the same definitions used by Rural Health Statistics. District-level RHS figures could not be obtained on 2026-12-23: `ruralhealthstats.gov.in` and `rural.nic.in` did not resolve; the RHS link on `nhm.gov.in` points to the HMIS portal (`https://hmis.mohfw.gov.in/#!/`), whose page loads but whose API returns HTTP 401 Unauthorized; `api.data.gov.in` returned HTTP 404 without an API key. No numeric RHS comparison is therefore claimed. Use the per-district table to see where OSM, NHD and PMGSY agree or where a source is absent.",
    "",
    "## State / UT summary",
    "",
    "| State / UT | District files | Districts with OSM records | OSM records | NHD rows | NHD confirmed | NHD location unconfirmed | NHD unmatched | PMGSY confirmed | PMGSY location unconfirmed | PMGSY unmatched |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...states.map(
      (row) =>
        `| ${markdownEscape(row.state)} | ${row.districts} | ${row.districtsWithOsm} | ${formatCount(row.osmRecords)} | ${formatCount(row.nhdRecords)} | ${formatCount(row.nhdConfirmed)} | ${formatCount(row.nhdUnconfirmed)} | ${formatCount(row.nhdUnmatched)} | ${formatCount(row.pmgsyRecords)} | ${formatCount(row.pmgsyUnconfirmed)} | ${formatCount(row.pmgsyUnmatched)} |`,
    ),
    "",
    "Columns: **OSM records** are local directory facilities with coordinates; **NHD rows** are official directory rows matched to that 2011 district (including location-unconfirmed rows); **NHD confirmed** have a validated coordinate; **NHD location unconfirmed** omit coordinates and never appear in radius results; **NHD unmatched** could not be assigned to a 2011 district. **PMGSY confirmed** records have a validated point and are stored in that district file; **PMGSY location unconfirmed** are in the separate list and have no distance or map pin; **PMGSY unmatched** are unconfirmed records whose reported district label has no 2011 match.",
    "",
    "## Per-district report",
    "",
    "| State / UT | District (Census 2011) | OSM records | NHD rows | NHD confirmed | NHD location unconfirmed | PMGSY confirmed | PMGSY location unconfirmed | Comparison / remaining gap |",
    "|---|---|---:|---:|---:|---:|---:|---:|---|",
    ...districts.map(
      (row) =>
        `| ${markdownEscape(row.state)} | ${markdownEscape(row.district)} | ${formatCount(row.osmRecords)} | ${formatCount(row.nhdRecords)} | ${formatCount(row.nhdConfirmed)} | ${formatCount(row.nhdUnconfirmed)} | ${formatCount(row.pmgsyRecords)} | ${formatCount(row.pmgsyUnconfirmed)} | ${row.gap} |`,
    ),
    "",
    "## Unmatched National Hospital Directory rows",
    "",
    ...(unmatchedRows.length === 0
      ? ["All NHD rows matched a Census 2011 district."]
      : [
          "| State / UT | NHD district label | Rows |",
          "|---|---|---:|",
          ...unmatchedRows.map(
            (row) => `| ${markdownEscape(row.state)} | ${markdownEscape(row.district)} | ${formatCount(row.records)} |`,
          ),
        ]),
    "",
    "## Unmatched PMGSY location-unconfirmed rows",
    "",
    "These records have no confirmed point and their reported district label could not be matched to a Census 2011 district. They are still in `unconfirmed.json` under the reported label.",
    "",
    ...([...unmatchedPmgsy.values()].length === 0
      ? ["All PMGSY location-unconfirmed rows matched a Census 2011 district label."]
      : [
          "| State / UT | PMGSY reported district label | Rows |",
          "|---|---|---:|",
          ...[...unmatchedPmgsy.values()]
            .sort((a, b) => a.state.localeCompare(b.state) || b.records - a.records || a.district.localeCompare(b.district))
            .map(
              (row) => `| ${markdownEscape(row.state)} | ${markdownEscape(row.district)} | ${formatCount(row.records)} |`,
            ),
        ]),
    "",
    "## Remaining gaps",
    "",
    "- **Post-2011 districts**: not separately delineated with the CC BY 4.0 2011 reference; the current-district GeoJSON repository examined (`udit-001/india-maps-data`, 760 features) has no licence, so it was not imported. Facilities in newer districts are still searchable under the 2011 parent district file.",
    "- **OSM completeness**: mapped facilities depend on volunteer coverage and are not a verified register of open facilities; the Nicobar district has no mapped OSM record.",
    "- **NHD completeness**: the official National Hospital Directory has no rows for Delhi or Ladakh, and 24,784 of its rows are location unconfirmed; those rows cannot be shown as nearby results without inventing coordinates.",
    "- **Unmatched NHD labels**: listed above; they remain in the sanitized NHD layers for location-unconfirmed records but are not counted in a specific district comparison.",
    "- **PMGSY completeness and age**: the 2020 PMGSY survey has no CSV for Goa, Delhi, Chandigarh, Dadra and Nagar Haveli and Daman and Diu, Lakshadweep or Andaman and Nicobar Islands. 1,147 records have an unconfirmed location and are listed separately with no distance or map pin. It is a facility survey, not a live register of functioning facilities, and its categories are not RHS definitions.",
    "- **Rural Health Statistics**: no public district-level RHS table could be retrieved on 2026-12-23 (see the access attempts above), so official RHS counts are not compared numerically.",
    "",
  ];

  await writeFile(path.join(osmDirectory, "COVERAGE.md"), lines.join("\n"), "utf8");
  await writeFile(path.join(osmDirectory, "district-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ totals, unmatched: unmatchedRows.length }, null, 2));
}

await main();
