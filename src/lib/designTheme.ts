export type DesignTheme = "simple" | "redesigned";

export const DESIGN_THEME_KEY = "carefinder-design-theme";
export const SIMPLE_DESIGN_PAGE = "./classic.html";
export const REDESIGNED_DESIGN_PAGE = "./index.html";

export function readDesignTheme(fallback: DesignTheme = "redesigned"): DesignTheme {
  try {
    const saved = window.localStorage.getItem(DESIGN_THEME_KEY);
    if (saved === "simple" || saved === "redesigned") return saved;
  } catch {
    // Storage may be unavailable (private mode, blocked cookies); use default.
  }
  return fallback;
}

export function saveDesignTheme(theme: DesignTheme): void {
  try {
    window.localStorage.setItem(DESIGN_THEME_KEY, theme);
  } catch {
    // Preference still applies for the current page via the dataset below.
  }
  document.documentElement.dataset.designTheme = theme;
}

export function switchDesignTheme(theme: DesignTheme): void {
  saveDesignTheme(theme);
  const target = theme === "simple" ? SIMPLE_DESIGN_PAGE : REDESIGNED_DESIGN_PAGE;
  window.location.assign(target);
}
