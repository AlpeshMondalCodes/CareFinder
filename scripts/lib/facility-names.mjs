const animalOrNonHealthName =
  /veterinar|pashu|animal\s+(?:hospital|husbandry|care|shelter)|livestock|poultry|fisher|krishi|agricultur|land\s+identified/i;
const nonHealthPlaceWord =
  /\b(?:market|shops?|bank|panchayat|school|college|university|hostel|temple|mosque|church|bus\s+stand|railway\s+station|police\s+station|post\s+office|court|jail|stadium|cinema|library|museum|zoo|farm|nursery|godown|factory|tehsil|block\s+office|community\s+hall|wedding\s+hall)\b/i;
const healthNameWord =
  /hospital|medical|health|clinic|dispensar|nursing|maternity|phc|chc|bphc|sub\s*cent|subcenter|dental|ayurved|homeo|siddha|unani|physio|ophthal|surger|trauma|diagnostic|care\s+cent/i;

/**
 * Returns true for rows whose name marks them as a non-human-health place
 * (veterinary/animal, school, bank, panchayat office, market, ...).
 * A health word keeps mixed names such as "Railway Hospital" or
 * "Wandoor Grama panchayat Ayurveda Dispensary".
 */
export function isNonHealthFacilityName(name) {
  const value = String(name ?? "").replace(/\s+/g, " ").trim();
  if (!value) return false;
  if (animalOrNonHealthName.test(value)) return true;
  return nonHealthPlaceWord.test(value) && !healthNameWord.test(value);
}
