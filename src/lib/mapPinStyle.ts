export type MapPinStyle = "medical" | "circle" | "classic";

export const MAP_PIN_STYLE_KEY = "carefinder-map-pin-style";

export const MAP_PIN_STYLE_OPTIONS: Array<{
  value: MapPinStyle;
  label: string;
  description: string;
}> = [
  {
    value: "medical",
    label: "Medical",
    description: "Teal-style teardrop pin with a medical cross.",
  },
  {
    value: "circle",
    label: "Circle",
    description: "Current Redesigned round pin with a coloured dot.",
  },
  {
    value: "classic",
    label: "Classic",
    description: "Previous tilted teardrop pin from the original design.",
  },
];

export function isMapPinStyle(value: unknown): value is MapPinStyle {
  return value === "medical" || value === "circle" || value === "classic";
}

export function readMapPinStyle(fallback: MapPinStyle = "classic"): MapPinStyle {
  try {
    const saved = window.localStorage.getItem(MAP_PIN_STYLE_KEY);
    if (isMapPinStyle(saved)) return saved;
  } catch {
    // Storage may be unavailable (private mode, blocked cookies); use default.
  }
  return fallback;
}

export function saveMapPinStyle(style: MapPinStyle): void {
  try {
    window.localStorage.setItem(MAP_PIN_STYLE_KEY, style);
  } catch {
    // Preference still applies for the current page via the dataset below.
  }
  document.documentElement.dataset.pinStyle = style;
}
