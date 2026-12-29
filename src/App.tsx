import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import {
  filterPlaces,
  mergeHealthcarePlaces,
  placeMatchesSelection,
  placeSelectionKey,
  type CategoryFilter,
  type Coordinates,
  type HealthcarePlace,
  type LocationCandidate,
} from "./lib/places";
import { fetchHealthcareSource, geocodePlace } from "./lib/sources";
import {
  queryRadiusForSelection,
  shouldRetrySourceSearch,
  sourceSearchRetryDelay,
  sourceSearchQueryKey,
  summarizeSourceProgress,
} from "./lib/searchProgress";
import {
  isSourceApprovedForQuery,
  queryableSourceIds,
  sourceDescriptor,
  type SourceId,
} from "./lib/sourceRegistry";
import type { MapMode } from "./components/MapCanvas";
import {
  addressConflictsWithCoordinates,
  loadDistrictReference,
  type DistrictReferenceRecord,
} from "./lib/districtReference";
import { loadPincodeManifest } from "./lib/pincodeZones";
import { isDesktopDevice } from "./lib/device";
import {
  readMapPinStyle,
  saveMapPinStyle,
  type MapPinStyle,
} from "./lib/mapPinStyle";
import { CareContext } from "./components/CareContext";
import PhoneLayout from "./components/PhoneLayout";
import DesktopLayout from "./components/DesktopLayout";
import { AboutDialog } from "./components/Dialogs";
import type {
  CareController,
  CategoryOption,
  SourceStatusItem,
} from "./lib/careTypes";

const DELHI_CENTER: Coordinates = { lat: 28.6139, lon: 77.209 };
const QUERYABLE_SOURCE_IDS = queryableSourceIds();
const categoryFilters: CategoryOption[] = [
  { value: "all", label: "All places", chipLabel: "All" },
  { value: "practice", label: "Doctor practices", chipLabel: "Doctor practices" },
  { value: "clinic", label: "Clinics", chipLabel: "Clinics" },
  { value: "hospital", label: "Hospitals", chipLabel: "Hospitals" },
  { value: "government", label: "Government", chipLabel: "Government" },
  { value: "other", label: "Other", chipLabel: "Other" },
];

type CombinedSourceQueries = {
  results: Array<UseQueryResult<HealthcarePlace[], Error>>;
  sourceResults: HealthcarePlace[][];
};

function combineSourceQueries(
  results: Array<UseQueryResult<HealthcarePlace[], Error>>,
): CombinedSourceQueries {
  return {
    results,
    sourceResults: results.map((result) => result.data ?? []),
  };
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);
  return online;
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() => isDesktopDevice());
  useEffect(() => {
    if (typeof window === "undefined") return;
    const update = () => setIsDesktop(isDesktopDevice());
    update();
    // Pointer/hover can change when a detachable keyboard or mouse is attached.
    // These are device capability media queries, not viewport dimensions.
    const queries = [
      window.matchMedia?.("(pointer: coarse)"),
      window.matchMedia?.("(hover: none)"),
    ].filter((query): query is MediaQueryList => Boolean(query));
    for (const query of queries) query.addEventListener("change", update);
    return () => {
      for (const query of queries) query.removeEventListener("change", update);
    };
  }, []);
  return isDesktop;
}

function App() {
  const [placeText, setPlaceText] = useState("");
  const [candidates, setCandidates] = useState<LocationCandidate[]>([]);
  const [geocodeError, setGeocodeError] = useState("");
  const [selectedLocation, setSelectedLocation] = useState<LocationCandidate | null>(null);
  const [searchRevision, setSearchRevision] = useState(0);
  const [draftMapLocation, setDraftMapLocation] = useState<Coordinates | null>(null);
  const [locationError, setLocationError] = useState("");
  const [radiusKm, setRadiusKm] = useState(5);
  const [queryRadiusKm, setQueryRadiusKm] = useState(queryRadiusForSelection(5));
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [specialty, setSpecialty] = useState("");
  const [selectedPlaceKey, setSelectedPlaceKey] = useState<string | null>(null);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [isDark, setIsDark] = useState(
    () => document.documentElement.dataset.theme === "dark",
  );
  const [aboutOpen, setAboutOpen] = useState(false);
  const [showFetchingLocation, setShowFetchingLocation] = useState(false);
  const [mapPinStyle, setMapPinStyleState] = useState<MapPinStyle>(() => readMapPinStyle());
  const [mapMode, setMapMode] = useState<MapMode>("grouped");
  const [includeApproximate, setIncludeApproximate] = useState(false);
  const [mapZoom, setMapZoom] = useState(12);
  const [districtReference, setDistrictReference] = useState<DistrictReferenceRecord[] | null>(
    null,
  );
  const [pincodeDistricts, setPincodeDistricts] = useState<Map<string, string> | null>(null);
  const locationLoadingTimerRef = useRef<number | null>(null);
  const radiusDebounceRef = useRef<number | null>(null);
  const isDesktop = useIsDesktop();
  const online = useOnline();

  useEffect(() => {
    let cancelled = false;
    loadDistrictReference()
      .then((records) => {
        if (!cancelled) setDistrictReference(records);
      })
      .catch(() => {
        if (!cancelled) setDistrictReference([]);
      });
    loadPincodeManifest()
      .then((manifest) => {
        if (!cancelled) {
          setPincodeDistricts(new Map(Object.entries(manifest.pincodeDistricts ?? {})));
        }
      })
      .catch(() => {
        if (!cancelled) setPincodeDistricts(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const sourceQueries = useQueries({
    queries: QUERYABLE_SOURCE_IDS.map((sourceId: SourceId) => {
      const descriptor = sourceDescriptor(sourceId);
      const coordinates = selectedLocation?.coordinates;
      return {
        queryKey: sourceSearchQueryKey(sourceId, coordinates, queryRadiusKm, searchRevision),
        queryFn: ({ signal }: { signal: AbortSignal }) => {
          if (!coordinates) throw new Error("Choose a search location first.");
          return fetchHealthcareSource(sourceId, coordinates, queryRadiusKm, signal);
        },
        enabled: coordinates !== undefined && isSourceApprovedForQuery(sourceId, coordinates),
        staleTime: descriptor.staleTimeMs ?? 0,
        retry: (failureCount: number, error: Error) =>
          shouldRetrySourceSearch(failureCount, error),
        retryDelay: (failureCount: number, error: Error) =>
          sourceSearchRetryDelay(failureCount, error),
        retryOnMount: false,
        refetchOnMount: false,
        refetchInterval: false as const,
        placeholderData: (
          previousData: HealthcarePlace[] | undefined,
          previousQuery: { queryKey: readonly unknown[] } | undefined,
        ) => {
          const previousKey = previousQuery?.queryKey;
          const sameLocation =
            coordinates !== undefined &&
            previousKey?.[0] === sourceId &&
            previousKey?.[1] === Number(coordinates.lat.toFixed(5)) &&
            previousKey?.[2] === Number(coordinates.lon.toFixed(5)) &&
            previousKey?.[4] === searchRevision;
          return sameLocation ? previousData : undefined;
        },
      };
    }),
    combine: combineSourceQueries,
  });

  const queriedSourceIds = selectedLocation
    ? QUERYABLE_SOURCE_IDS.filter((sourceId) =>
        isSourceApprovedForQuery(sourceId, selectedLocation.coordinates),
      )
    : [];
  const activeSourceQueries = queriedSourceIds.map(
    (sourceId) => sourceQueries.results[QUERYABLE_SOURCE_IDS.indexOf(sourceId)],
  );
  const progress = summarizeSourceProgress(
    activeSourceQueries.map((query) => ({
      pending: query.isPending || query.isFetching,
      failed: query.isError,
      hasData: query.data !== undefined,
    })),
  );
  const sourcesLoading = progress.pendingCount > 0;
  const allSourcesFailed = progress.allFailed;
  const hasSourceResults = activeSourceQueries.some((query) => query.data !== undefined);
  const searchOrigin = selectedLocation?.coordinates ?? DELHI_CENTER;
  const mergedPlaces = useMemo(
    () => mergeHealthcarePlaces(searchOrigin, ...sourceQueries.sourceResults),
    [searchOrigin.lat, searchOrigin.lon, sourceQueries.sourceResults],
  );
  const addressConflictCount = useMemo(
    () =>
      districtReference
        ? mergedPlaces.filter((place) =>
            addressConflictsWithCoordinates(place, districtReference, pincodeDistricts ?? undefined),
          ).length
        : 0,
    [districtReference, mergedPlaces, pincodeDistricts],
  );
  const places = useMemo(
    () =>
      districtReference
        ? mergedPlaces.filter(
            (place) =>
              !addressConflictsWithCoordinates(
                place,
                districtReference,
                pincodeDistricts ?? undefined,
              ),
          )
        : mergedPlaces,
    [districtReference, mergedPlaces, pincodeDistricts],
  );
  const sourceWarnings = activeSourceQueries.flatMap((query, index) =>
    query.error ? [sourceDescriptor(queriedSourceIds[index]).name] : [],
  );
  const placesInRadius = useMemo(
    () => places.filter((place) => place.distanceKm <= radiusKm),
    [places, radiusKm],
  );
  const categoryCounts = useMemo(
    () => ({
      all: placesInRadius.length,
      practice: placesInRadius.filter((place) => place.category === "practice").length,
      clinic: placesInRadius.filter((place) => place.category === "clinic").length,
      hospital: placesInRadius.filter((place) => place.category === "hospital").length,
      government: placesInRadius.filter((place) =>
        place.sources.some(
          (source) => source.sourceId === "opencity" && source.governmentListed,
        ),
      ).length,
      other: placesInRadius.filter((place) => place.category === "other").length,
    }),
    [placesInRadius],
  );
  const categoryMatchedPlaces = useMemo(
    () => filterPlaces(places, category, specialty),
    [places, category, specialty],
  );
  const filteredPlaces = useMemo(
    () => categoryMatchedPlaces.filter((place) => place.distanceKm <= radiusKm),
    [categoryMatchedPlaces, radiusKm],
  );
  const specialties = useMemo(
    () => Array.from(new Set(placesInRadius.flatMap((place) => place.specialties))).sort(),
    [placesInRadius],
  );
  const mapPosition = selectedLocation?.coordinates ?? DELHI_CENTER;
  const selectedPlace = filteredPlaces.find((place) =>
    placeMatchesSelection(place, selectedPlaceKey),
  );
  const sourceStatusItems: SourceStatusItem[] = activeSourceQueries.map((query, index) => {
    const sourceId = queriedSourceIds[index];
    const descriptor = sourceDescriptor(sourceId);
    const failed = query.isError;
    const searching = query.isPending || query.isFetching;
    const found = (query.data ?? []).filter((place) => place.distanceKm <= radiusKm).length;
    return {
      sourceId,
      name: descriptor.name,
      state: failed ? "failed" : searching ? "searching" : "done",
      found,
      retry: () => {
        void query.refetch();
      },
    };
  });

  useEffect(() => {
    document.documentElement.dataset.pinStyle = mapPinStyle;
  }, [mapPinStyle]);

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", isDark ? "#0d1411" : "#f5f0e6");
    try {
      window.localStorage.setItem("carefinder-theme", isDark ? "dark" : "light");
    } catch {
      // Theme still applies for this session when storage is unavailable.
    }
  }, [isDark]);

  useEffect(
    () => () => {
      if (locationLoadingTimerRef.current !== null) {
        window.clearTimeout(locationLoadingTimerRef.current);
      }
      if (radiusDebounceRef.current !== null) {
        window.clearTimeout(radiusDebounceRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (specialty && !specialties.includes(specialty)) setSpecialty("");
  }, [specialty, specialties]);

  useEffect(() => {
    if (
      selectedPlaceKey &&
      !filteredPlaces.some((place) => placeMatchesSelection(place, selectedPlaceKey))
    ) {
      setSelectedPlaceKey(null);
    }
  }, [filteredPlaces, selectedPlaceKey]);

  // Place search stays an explicit one-shot submit (the geocoder policy forbids
  // search-as-you-type). A single unambiguous result is applied immediately;
  // ambiguous queries stop at the candidate list.
  async function submitPlaceSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = placeText.trim();
    if (!query || isGeocoding) return;

    setIsGeocoding(true);
    setCandidates([]);
    setDraftMapLocation(null);
    setGeocodeError("");
    setLocationError("");
    try {
      const results = await geocodePlace(query);
      if (results.length === 0) {
        setGeocodeError("We couldn't find that place. Try a nearby city, area, or landmark.");
      } else if (results.length === 1) {
        // One unambiguous match: skip a confirmation step that adds nothing.
        chooseLocation(results[0]);
      } else {
        setCandidates(results);
      }
    } catch {
      setGeocodeError("We couldn't look up that place right now. Please try again.");
    } finally {
      setIsGeocoding(false);
    }
  }

  function clearSearchFeedback() {
    setCandidates([]);
    setGeocodeError("");
    setLocationError("");
  }

  function chooseLocation(candidate: LocationCandidate) {
    if (radiusDebounceRef.current !== null) {
      window.clearTimeout(radiusDebounceRef.current);
      radiusDebounceRef.current = null;
    }
    setSearchRevision((revision) => revision + 1);
    setSelectedLocation(candidate);
    setQueryRadiusKm(queryRadiusForSelection(radiusKm));
    setPlaceText(candidate.label);
    setCandidates([]);
    setGeocodeError("");
    setLocationError("");
    setSelectedPlaceKey(null);
    setDraftMapLocation(null);
    // Dismiss the on-screen keyboard (mobile) and move focus off the search box
    // so the results are actually visible after searching.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  function pickMapLocation(coordinates: Coordinates) {
    setDraftMapLocation(coordinates);
    setCandidates([]);
    setSelectedPlaceKey(null);
  }

  function confirmMapLocation() {
    if (!draftMapLocation) return;
    chooseLocation({
      label: `Pinned location · ${draftMapLocation.lat.toFixed(5)}, ${draftMapLocation.lon.toFixed(5)}`,
      coordinates: draftMapLocation,
    });
  }

  function finishLocationFetch() {
    if (locationLoadingTimerRef.current !== null) {
      window.clearTimeout(locationLoadingTimerRef.current);
      locationLoadingTimerRef.current = null;
    }
    setShowFetchingLocation(false);
  }

  function useMyLocation() {
    setLocationError("");
    setGeocodeError("");
    setCandidates([]);
    finishLocationFetch();

    if (!navigator.geolocation) {
      setLocationError("Location is not available in this browser. Search for a place instead.");
      return;
    }

    locationLoadingTimerRef.current = window.setTimeout(() => setShowFetchingLocation(true), 150);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        finishLocationFetch();
        const candidate = {
          label: "Your current location",
          coordinates: { lat: coords.latitude, lon: coords.longitude },
        };
        chooseLocation(candidate);
        setPlaceText("");
      },
      (error) => {
        finishLocationFetch();
        const message =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Search for a place to continue."
            : error.code === error.TIMEOUT
              ? "Getting your location took too long. Please try again or search for a place."
              : "Your location could not be determined. Search for a place to continue.";
        setLocationError(message);
      },
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 60_000 },
    );
  }

  function useDelhiPilot() {
    chooseLocation({ label: "New Delhi, India", coordinates: DELHI_CENTER });
    setPlaceText("New Delhi, India");
  }

  function selectPlace(place: HealthcarePlace) {
    setSelectedPlaceKey(placeSelectionKey(place) ?? null);
  }

  function clearSelectedPlace() {
    setSelectedPlaceKey(null);
  }

  function changeRadius(radius: number) {
    setRadiusKm(radius);
    if (radiusDebounceRef.current !== null) {
      window.clearTimeout(radiusDebounceRef.current);
    }
    radiusDebounceRef.current = window.setTimeout(() => {
      setQueryRadiusKm(queryRadiusForSelection(radius));
      radiusDebounceRef.current = null;
    }, 500);
  }

  function widenRadius() {
    if (radiusDebounceRef.current !== null) {
      window.clearTimeout(radiusDebounceRef.current);
      radiusDebounceRef.current = null;
    }
    const next = Math.min(30, radiusKm + 5);
    setRadiusKm(next);
    setQueryRadiusKm(queryRadiusForSelection(next));
  }

  const controller: CareController = {
    isDark,
    setTheme: (dark) => setIsDark(dark),
    toggleTheme: () => setIsDark((current) => !current),
    online,

    placeText,
    setPlaceText,
    submitPlaceSearch,
    isGeocoding,
    candidates,
    chooseLocation,
    clearSearchFeedback,
    geocodeError,
    locationError,
    isLocating: showFetchingLocation,
    useMyLocation,
    useDelhiPilot,
    selectedLocation,

    radiusKm,
    changeRadius,
    widenRadius,
    category,
    setCategory,
    categoryFilters,
    categoryCounts,
    specialty,
    setSpecialty,
    specialties,
    includeApproximate,
    setIncludeApproximate,

    mapPinStyle,
    setMapPinStyle: (style) => {
      saveMapPinStyle(style);
      setMapPinStyleState(style);
    },
    mapMode,
    setMapMode,
    mapZoom,
    setMapZoom,
    mapPosition,
    draftMapLocation,
    pickMapLocation,
    confirmMapLocation,
    cancelMapLocation: () => setDraftMapLocation(null),

    filteredPlaces,
    placesInRadius,
    selectedPlace,
    selectedPlaceKey,
    selectPlace,
    clearSelectedPlace,
    sourcesLoading,
    hasSourceResults,
    allSourcesFailed,
    progress,
    sourceWarnings,
    sourceStatusItems,
    retryFailedSources: () => {
      void Promise.all(activeSourceQueries.map((query) => query.refetch()));
    },
    addressConflictCount,

    aboutOpen,
    isDesktop,
    openAbout: () => setAboutOpen(true),
    closeAbout: () => setAboutOpen(false),
  };

  return (
    <CareContext.Provider value={controller}>
      {isDesktop ? <DesktopLayout /> : <PhoneLayout />}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
    </CareContext.Provider>
  );
}

export default App;
