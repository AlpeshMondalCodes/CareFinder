import { formatIndianPhoneNumber, type HealthcarePlace } from "./places.ts";

const FACILITY_TYPE_SPECIALTIES = new Set([
  "primary health centre",
  "primary health center",
  "community health centre",
  "community health center",
  "bedded hospital",
]);

/**
 * Common OpenStreetMap healthcare:speciality values, expanded with the lay
 * term people actually search for. Unknown values fall back to a readable
 * title-cased label rather than being hidden.
 */
const SPECIALTY_LABELS: Record<string, string> = {
  ophthalmology: "Ophthalmology (eye specialist)",
  ophthalmologist: "Ophthalmology (eye specialist)",
  cardiology: "Cardiology (heart specialist)",
  cardiologist: "Cardiology (heart specialist)",
  dermatology: "Dermatology (skin specialist)",
  gynaecology: "Gynaecology (women's health)",
  gynecology: "Gynaecology (women's health)",
  obstetrics: "Obstetrics (pregnancy & childbirth)",
  obstetrics_gynaecology: "Obstetrics & gynaecology",
  obstetrics_and_gynaecology: "Obstetrics & gynaecology",
  orthodontics: "Orthodontics (dental alignment)",
  dentistry: "Dentistry",
  dentist: "Dentistry",
  dental: "Dentistry",
  general: "General medicine",
  general_practitioner: "General medicine",
  general_physician: "General medicine",
  family_medicine: "Family medicine",
  homeopathy: "Homeopathy",
  homoeopathy: "Homeopathy",
  psychiatry: "Psychiatry (mental health)",
  psychology: "Psychology (counselling)",
  psychologist: "Psychology (counselling)",
  fertility: "Fertility treatment",
  reproductive_medicine: "Fertility treatment",
  urology: "Urology",
  radiology: "Radiology (imaging)",
  diagnostic_radiology: "Diagnostic radiology (imaging)",
  pathology: "Pathology (lab tests)",
  clinical_pathology: "Clinical pathology (lab tests)",
  blood_check: "Blood tests",
  paediatrics: "Paediatrics (child health)",
  pediatrics: "Paediatrics (child health)",
  orthopaedics: "Orthopaedics (bones & joints)",
  orthopedics: "Orthopaedics (bones & joints)",
  ent: "ENT (ear, nose, throat)",
  otolaryngology: "ENT (ear, nose, throat)",
  otorhinolaryngology: "ENT (ear, nose, throat)",
  neurology: "Neurology (brain & nerves)",
  neurosurgery: "Neurosurgery",
  oncology: "Oncology (cancer care)",
  pulmonology: "Pulmonology (lungs)",
  respiratory_medicine: "Pulmonology (lungs)",
  gastroenterology: "Gastroenterology (digestive health)",
  nephrology: "Nephrology (kidney care)",
  endocrinology: "Endocrinology (hormones & diabetes)",
  physiotherapy: "Physiotherapy",
  physiotherapist: "Physiotherapy",
  general_surgery: "General surgery",
  plastic_surgery: "Plastic surgery",
  audiology: "Audiology (hearing)",
  audiologist: "Audiology (hearing)",
  speech_therapy: "Speech therapy",
  alternative: "Alternative medicine",
  ayurveda: "Ayurveda",
  midwifery: "Midwifery",
  vaccination: "Vaccination",
};

function specialtyKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function formatSpecialtyLabel(value: string): string {
  const label = SPECIALTY_LABELS[specialtyKey(value)];
  if (label) return label;
  return value.replace(/_/g, " ").replace(/^\s*\w/, (letter) => letter.toUpperCase());
}

/** PMGSY records store facility type (PHC/CHC/Bedded Hospital), not a clinical specialty. */
export function isFacilityTypeSpecialty(value: string): boolean {
  return FACILITY_TYPE_SPECIALTIES.has(value.trim().toLowerCase().replace(/_/g, " "));
}

export function groupSpecialties(values: string[]): {
  clinical: string[];
  facilityTypes: string[];
} {
  const clinical: string[] = [];
  const facilityTypes: string[] = [];
  for (const value of values) {
    (isFacilityTypeSpecialty(value) ? facilityTypes : clinical).push(value);
  }
  return { clinical, facilityTypes };
}

export function formatSpecialtyTag(value: string): string {
  const label = formatSpecialtyLabel(value);
  return isFacilityTypeSpecialty(value) ? `Facility type · ${label}` : label;
}

export function specialtyCoverageHint(values: string[]): string | undefined {
  if (values.length === 0) return undefined;
  const { clinical } = groupSpecialties(values);
  if (clinical.length === 0) {
    return "These sources record facility types only (such as PHC, CHC or Bedded Hospital). No clinical specialties are mapped here, so cardiologists, eye specialists and similar filters are unavailable.";
  }
  return "Only specialties recorded in the source data are listed. Missing specialty details do not mean a specialist is unavailable.";
}

export function formatSourceNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? "no enabled sources";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

export function directionsUrlFor(place: HealthcarePlace): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${place.coordinates.lat},${place.coordinates.lon}`;
}

export function googleSearchUrlFor(place: HealthcarePlace): string {
  return `https://www.google.com/search?q=${encodeURIComponent(
    [place.name, place.address].filter(Boolean).join(" "),
  )}`;
}

export function phoneFor(place: HealthcarePlace) {
  return place.phone ? formatIndianPhoneNumber(place.phone) : undefined;
}

export function isGovernmentListed(place: HealthcarePlace): boolean {
  return place.sources.some(
    (source) => source.sourceId === "opencity" && source.governmentListed,
  );
}

/**
 * The chosen specialty floats first; remaining mapped specialties stay honest
 * and visible, with clinical specialties ahead of facility-type labels.
 */
export function orderedSpecialties(
  place: HealthcarePlace,
  selectedSpecialty: string,
): string[] {
  if (!selectedSpecialty) {
    const { clinical, facilityTypes } = groupSpecialties(place.specialties);
    return [...clinical, ...facilityTypes];
  }
  const matching = place.specialties.find(
    (item) => item.toLowerCase() === selectedSpecialty.toLowerCase(),
  );
  return [...(matching ? [matching] : []), ...place.specialties.filter((item) => item !== matching)];
}

export function cardKeyFor(place: HealthcarePlace): string {
  return `${place.id}:${place.sources
    .map((source) => `${source.sourceId}/${source.recordId}`)
    .join("|")}`;
}

function clickAnchor(url: string, newTab: boolean) {
  const anchor = document.createElement("a");
  anchor.href = url;
  if (newTab) {
    anchor.target = "_blank";
    anchor.rel = "noreferrer";
  }
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function openDirections(place: HealthcarePlace) {
  clickAnchor(directionsUrlFor(place), true);
}

export function openTel(place: HealthcarePlace) {
  const phone = phoneFor(place);
  if (phone) clickAnchor(`tel:${phone.dial}`, false);
}
