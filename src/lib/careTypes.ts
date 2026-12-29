import type { FormEvent } from "react";
import type {
  CategoryFilter,
  Coordinates,
  HealthcarePlace,
  LocationCandidate,
} from "./places";
import type { SourceId } from "./sourceRegistry";
import type { MapMode } from "../components/MapCanvas";
import type { MapPinStyle } from "./mapPinStyle";

export type SheetDetent = "peek" | "half" | "full";

export type CategoryOption = {
  value: CategoryFilter;
  label: string;
  chipLabel: string;
};

export type SourceStatusItem = {
  sourceId: SourceId;
  name: string;
  state: "searching" | "failed" | "done";
  found: number;
  retry: () => void;
};

export type MapInset = {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
};

export type CareController = {
  // Appearance
  isDark: boolean;
  setTheme: (dark: boolean) => void;
  toggleTheme: () => void;
  online: boolean;

  // Search and location
  placeText: string;
  setPlaceText: (value: string) => void;
  submitPlaceSearch: (event: FormEvent<HTMLFormElement>) => void;
  isGeocoding: boolean;
  candidates: LocationCandidate[];
  chooseLocation: (candidate: LocationCandidate) => void;
  clearSearchFeedback: () => void;
  geocodeError: string;
  locationError: string;
  isLocating: boolean;
  useMyLocation: () => void;
  useDelhiPilot: () => void;
  selectedLocation: LocationCandidate | null;

  // Filters
  radiusKm: number;
  changeRadius: (radius: number) => void;
  widenRadius: () => void;
  category: CategoryFilter;
  setCategory: (category: CategoryFilter) => void;
  categoryFilters: CategoryOption[];
  categoryCounts: Record<CategoryFilter, number>;
  specialty: string;
  setSpecialty: (specialty: string) => void;
  specialties: string[];
  includeApproximate: boolean;
  setIncludeApproximate: (value: boolean) => void;

  // Map
  mapPinStyle: MapPinStyle;
  setMapPinStyle: (style: MapPinStyle) => void;
  mapMode: MapMode;
  setMapMode: (mode: MapMode) => void;
  mapZoom: number;
  setMapZoom: (zoom: number) => void;
  mapPosition: Coordinates;
  draftMapLocation: Coordinates | null;
  pickMapLocation: (coordinates: Coordinates) => void;
  confirmMapLocation: () => void;
  cancelMapLocation: () => void;

  // Results
  filteredPlaces: HealthcarePlace[];
  placesInRadius: HealthcarePlace[];
  selectedPlace: HealthcarePlace | undefined;
  selectedPlaceKey: string | null;
  selectPlace: (place: HealthcarePlace) => void;
  clearSelectedPlace: () => void;
  sourcesLoading: boolean;
  hasSourceResults: boolean;
  allSourcesFailed: boolean;
  progress: { pendingCount: number; allFailed: boolean; canShowEmptyState: boolean };
  sourceWarnings: string[];
  sourceStatusItems: SourceStatusItem[];
  retryFailedSources: () => void;
  addressConflictCount: number;

  // Dialogs
  isDesktop: boolean;
  aboutOpen: boolean;
  openAbout: () => void;
  closeAbout: () => void;
};
