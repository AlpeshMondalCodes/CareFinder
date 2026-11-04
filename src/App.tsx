import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Crosshair,
  ExternalLink,
  LocateFixed,
  MapPin,
  Moon,
  Navigation,
  Phone,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Stethoscope,
} from "lucide-react";
import {
  filterPlaces,
  mergeHealthcarePlaces,
  formatIndianPhoneNumber,
  placeMatchesSelection,
  placeSelectionKey,
  sourceRecordKey,
  type Coordinates,
  type CategoryFilter,
  type HealthcarePlace,
  type LocationCandidate,
  type PlaceCategory,
} from "./lib/places";
import { fetchHealthcareSource, geocodePlace } from "./lib/sources";
import {
  expandQueryRadius,
  recommendSearchRadius,
  shouldRetrySourceSearch,
  sourceSearchQueryKey,
  summarizeSourceProgress,
} from "./lib/searchProgress";
import {
  isSourceApprovedForQuery,
  queryableSourceIds,
  sourceDescriptor,
  sourceRegistry,
  type SourceId,
} from "./lib/sourceRegistry";
import type { MapCanvasProps } from "./components/MapCanvas";

const DELHI_CENTER: Coordinates = { lat: 28.6139, lon: 77.209 };
const QUERYABLE_SOURCE_IDS = queryableSourceIds();
const MapCanvas = lazy(() => import("./components/MapCanvas"));
const categoryStyles: Record<PlaceCategory, string> = {
  practice: "practice",
  clinic: "clinic",
  hospital: "hospital",
  other: "other",
};
const categoryFilters: Array<{ value: CategoryFilter; label: string }> = [
  { value: "all", label: "All places" },
  { value: "practice", label: "Doctor practices" },
  { value: "clinic", label: "Clinics" },
  { value: "hospital", label: "Hospitals" },
  { value: "other", label: "Other" },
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

function formatSpecialtyLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/^\s*\w/, (letter) => letter.toUpperCase());
}

function formatSourceNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? "no enabled sources";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function SkeletonResultCard() {
  return (
    <article aria-hidden="true" className="result-card result-skeleton">
      <div className="skeleton-main">
        <span className="skeleton-icon" />
        <span className="skeleton-title-block">
          <span className="skeleton-line skeleton-name" />
          <span className="skeleton-line skeleton-meta" />
        </span>
      </div>
      <span className="skeleton-line skeleton-detail" />
    </article>
  );
}

function DeferredMapCanvas(props: MapCanvasProps) {
  const [shouldLoad, setShouldLoad] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [progressAtNinety, setProgressAtNinety] = useState(false);
  const [fadeIndicator, setFadeIndicator] = useState(false);
  const [indicatorVisible, setIndicatorVisible] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let loadTimer = 0;
    const startMapLoad = () => {
      loadTimer = window.setTimeout(() => setShouldLoad(true), 700);
    };
    if (!("IntersectionObserver" in window)) {
      startMapLoad();
      return () => window.clearTimeout(loadTimer);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          startMapLoad();
          observer.disconnect();
        }
      },
      { rootMargin: "250px" },
    );
    observer.observe(container);
    return () => {
      observer.disconnect();
      window.clearTimeout(loadTimer);
    };
  }, []);

  useEffect(() => {
    if (!mapReady || !progressAtNinety) return;
    const fadeTimer = window.setTimeout(() => setFadeIndicator(true), 400);
    const hideTimer = window.setTimeout(() => setIndicatorVisible(false), 1500);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [mapReady, progressAtNinety]);

  return (
    <div className="map-wrap" ref={containerRef}>
      {shouldLoad && (
        <Suspense fallback={null}>
          <MapCanvas {...props} onReady={() => setMapReady(true)} />
        </Suspense>
      )}
      {indicatorVisible && (
        <MapLoadIndicator
          complete={mapReady && progressAtNinety}
          fading={fadeIndicator}
          onProgressComplete={() => setProgressAtNinety(true)}
        />
      )}
    </div>
  );
}

function MapLoadIndicator({
  complete = false,
  fading = false,
  onProgressComplete,
}: {
  complete?: boolean;
  fading?: boolean;
  onProgressComplete: () => void;
}) {
  return (
    <div
      aria-label={complete ? "Map loaded" : "Loading map"}
      className={`map-loading-placeholder${complete ? " complete" : ""}${fading ? " fading" : ""}`}
      role="status"
    >
      <svg aria-hidden="true" className="map-progress-ring" viewBox="0 0 48 48">
        <circle className="map-progress-track" cx="24" cy="24" r="20" />
        <circle
          className="map-progress-value"
          cx="24"
          cy="24"
          onAnimationEnd={onProgressComplete}
          r="20"
        />
      </svg>
      {complete && (
        <svg aria-hidden="true" className="map-progress-check" viewBox="0 0 48 48">
          <path d="M14 25.5 21 32l14-16" />
        </svg>
      )}
    </div>
  );
}

function ResultCard({
  place,
  active,
  selectedSpecialty,
  onSelect,
}: {
  place: HealthcarePlace;
  active: boolean;
  selectedSpecialty: string;
  onSelect: (place: HealthcarePlace) => void;
}) {
  const [moreTagsOpen, setMoreTagsOpen] = useState(false);
  const moreTagsId = useId();
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${place.coordinates.lat},${place.coordinates.lon}`;
  const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(
    [place.name, place.address].filter(Boolean).join(" "),
  )}`;
  const phone = place.phone ? formatIndianPhoneNumber(place.phone) : undefined;
  const matchingSpecialty = place.specialties.find(
    (item) => item.toLowerCase() === selectedSpecialty.toLowerCase(),
  );
  const visibleSpecialties = selectedSpecialty
    ? [
        ...(matchingSpecialty ? [matchingSpecialty] : []),
        ...place.specialties.filter((item) => item !== matchingSpecialty),
      ]
    : place.specialties;
  const extraSpecialties = selectedSpecialty ? visibleSpecialties.slice(1) : [];

  useEffect(() => {
    setMoreTagsOpen(false);
  }, [selectedSpecialty]);

  return (
    <article
      className={`result-card${active ? " active" : ""}`}
      data-place-keys={place.sources.map(sourceRecordKey).join("|")}
    >
      <div className="result-header">
        <button className="result-main" onClick={() => onSelect(place)} type="button">
          <span className={`place-icon ${categoryStyles[place.category]}`}>
            {place.category === "hospital" ? <Activity size={18} /> : <Stethoscope size={18} />}
          </span>
          <span className="result-title-block">
            <span className="result-meta result-priority">
              <strong>{place.categoryLabel}</strong>
              <span className="meta-dot" />
              <strong>{place.distanceKm.toFixed(1)} km</strong>
            </span>
            <span className="result-name">{place.name}{place.address ? ` · ${place.address}` : ""}</span>
          </span>
        </button>
        {visibleSpecialties.length > 0 && (
          <div className={`specialty-tags${moreTagsOpen ? " expanded" : ""}`}>
            {selectedSpecialty ? (
              <>
                <span className="specialty-tag">
                  {formatSpecialtyLabel(visibleSpecialties[0])}
                </span>
                {extraSpecialties.length > 0 && (
                  <>
                    <button
                      aria-controls={moreTagsId}
                      aria-expanded={moreTagsOpen}
                      className="more-specialty-tags"
                      onClick={() => setMoreTagsOpen((open) => !open)}
                      type="button"
                    >
                      {extraSpecialties.length} more {extraSpecialties.length === 1 ? "tag" : "tags"}
                    </button>
                    <div
                      aria-label="Additional specialties"
                      className="specialty-tags-popover"
                      id={moreTagsId}
                      role="region"
                    >
                      {extraSpecialties.map((item) => (
                        <span className="specialty-tag" key={item}>
                          {formatSpecialtyLabel(item)}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </>
            ) : (
              visibleSpecialties.map((item) => (
                  <span className="specialty-tag" key={item}>
                    {formatSpecialtyLabel(item)}
                  </span>
              ))
            )}
          </div>
        )}
        <a
          aria-label={`Search Google for ${place.name}`}
          className="result-open-link"
          href={googleSearchUrl}
          rel="noreferrer"
          target="_blank"
          title="Search this place on Google"
        >
          <ArrowUpRight className="result-open-icon" size={17} />
        </a>
      </div>
      <div className="result-details">
        {place.address && <p className="address-line">{place.address}</p>}
        <div className="result-actions">
          {phone && (
            <a href={`tel:${phone.dial}`} onClick={(event) => event.stopPropagation()}>
              <Phone size={14} />
              {phone.display}
            </a>
          )}
          {place.website && (
            <a
              href={place.website}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => event.stopPropagation()}
            >
              <ExternalLink size={14} />
              Website
            </a>
          )}
          <a href={directionsUrl} target="_blank" rel="noreferrer">
            <Navigation size={14} />
            Directions
          </a>
        </div>
        <div className="source-note">
          <strong>Listed in {place.sources.length} {place.sources.length === 1 ? "source" : "sources"}:</strong>
          {place.sources.map((source) => {
            const descriptor = sourceDescriptor(source.sourceId);
            return (
              <a href={source.url} key={`${source.sourceId}:${source.url}`} rel="noreferrer" target="_blank">
                {descriptor.name} ({descriptor.license}) <ExternalLink size={10} />
              </a>
            );
          })}
          {place.approximate && <span> · approximate map centre</span>}
        </div>
      </div>
    </article>
  );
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
  const [queryRadiusKm, setQueryRadiusKm] = useState(5);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [specialty, setSpecialty] = useState("");
  const [selectedPlaceKey, setSelectedPlaceKey] = useState<string | null>(null);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [isSearchAnimating, setIsSearchAnimating] = useState(false);
  const [isDark, setIsDark] = useState(
    () => document.documentElement.dataset.theme === "dark",
  );
  const [showFetchingLocation, setShowFetchingLocation] = useState(false);
  const [radiusSuggestionDismissedUntil, setRadiusSuggestionDismissedUntil] = useState(0);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const locationLoadingTimerRef = useRef<number | null>(null);
  const radiusDebounceRef = useRef<number | null>(null);
  const searchAnimationTimerRef = useRef<number | null>(null);
  const resultsListRef = useRef<HTMLDivElement>(null);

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
        enabled:
          coordinates !== undefined &&
          isSourceApprovedForQuery(sourceId, coordinates),
        staleTime: descriptor.staleTimeMs ?? 0,
        retry: (failureCount: number, error: Error) =>
          shouldRetrySourceSearch(failureCount, error.message),
        retryDelay: 1200,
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
  const places = useMemo(
    () => mergeHealthcarePlaces(searchOrigin, ...sourceQueries.sourceResults),
    [searchOrigin.lat, searchOrigin.lon, sourceQueries.sourceResults],
  );
  const sourceWarnings = activeSourceQueries.flatMap((query, index) =>
    query.error
      ? [`${sourceDescriptor(queriedSourceIds[index]).name}: ${query.error.message}`]
      : [],
  );
  const failedSourceNames = activeSourceQueries.flatMap((query, index) =>
    query.isError ? [sourceDescriptor(queriedSourceIds[index]).name] : [],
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
  const radiusSuggestion = useMemo(
    () =>
      !sourcesLoading && hasSourceResults
        ? recommendSearchRadius(
            categoryMatchedPlaces.map((place) => place.distanceKm),
            radiusKm,
            queryRadiusKm,
          )
        : null,
    [categoryMatchedPlaces, hasSourceResults, queryRadiusKm, radiusKm, sourcesLoading],
  );
  const specialties = useMemo(
    () => Array.from(new Set(placesInRadius.flatMap((place) => place.specialties))).sort(),
    [placesInRadius],
  );
  const mapPosition = selectedLocation?.coordinates ?? DELHI_CENTER;
  const selectedPlace = filteredPlaces.find((place) =>
    placeMatchesSelection(place, selectedPlaceKey),
  );
  const activeSourceNames = QUERYABLE_SOURCE_IDS.map((sourceId) => sourceDescriptor(sourceId).name);

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  }, [isDark]);

  useEffect(
    () => () => {
      if (locationLoadingTimerRef.current !== null) {
        window.clearTimeout(locationLoadingTimerRef.current);
      }
      if (radiusDebounceRef.current !== null) {
        window.clearTimeout(radiusDebounceRef.current);
      }
      if (searchAnimationTimerRef.current !== null) {
        window.clearTimeout(searchAnimationTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (radiusSuggestionDismissedUntil <= Date.now()) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setCurrentTime(now);
      if (now >= radiusSuggestionDismissedUntil) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [radiusSuggestionDismissedUntil]);

  useEffect(() => {
    if (specialty && !specialties.includes(specialty)) setSpecialty("");
  }, [specialty, specialties]);

  useEffect(() => {
    resultsListRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [category, specialty]);

  async function submitPlaceSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = placeText.trim();
    if (!query || isGeocoding) return;

    if (searchAnimationTimerRef.current !== null) {
      window.clearTimeout(searchAnimationTimerRef.current);
    }
    setIsSearchAnimating(true);
    searchAnimationTimerRef.current = window.setTimeout(() => {
      setIsSearchAnimating(false);
      searchAnimationTimerRef.current = null;
    }, 900);
    setIsGeocoding(true);
    setCandidates([]);
    setGeocodeError("");
    setLocationError("");
    try {
      const results = await geocodePlace(query);
      if (results.length === 0) {
        setGeocodeError("We couldn't find that place. Try a nearby city, area, or landmark.");
      } else {
        setCandidates(results);
      }
    } catch (error) {
      setGeocodeError(error instanceof Error ? error.message : "Place search failed.");
    } finally {
      setIsGeocoding(false);
    }
  }

  function chooseLocation(candidate: LocationCandidate) {
    if (radiusDebounceRef.current !== null) {
      window.clearTimeout(radiusDebounceRef.current);
      radiusDebounceRef.current = null;
    }
    setSearchRevision((revision) => revision + 1);
    setRadiusSuggestionDismissedUntil(0);
    setSelectedLocation(candidate);
    setQueryRadiusKm(radiusKm);
    setPlaceText(candidate.label);
    setCandidates([]);
    setGeocodeError("");
    setLocationError("");
    setSelectedPlaceKey(null);
    setDraftMapLocation(null);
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

    locationLoadingTimerRef.current = window.setTimeout(
      () => setShowFetchingLocation(true),
      150,
    );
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
    const selectionKey = placeSelectionKey(place) ?? null;
    setSelectedPlaceKey(selectionKey);
    const selectedCard = Array.from(
      resultsListRef.current?.querySelectorAll<HTMLElement>("[data-place-keys]") ?? [],
    ).find((card) => card.dataset.placeKeys?.split("|").includes(selectionKey ?? ""));
    selectedCard?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function changeRadius(radius: number) {
    setRadiusKm(radius);
    setRadiusSuggestionDismissedUntil(0);
    if (radiusDebounceRef.current !== null) {
      window.clearTimeout(radiusDebounceRef.current);
    }
    radiusDebounceRef.current = window.setTimeout(() => {
      setQueryRadiusKm((current) => expandQueryRadius(current, radius));
      radiusDebounceRef.current = null;
    }, 500);
  }

  function applyRadiusSuggestion() {
    if (!radiusSuggestion) return;
    setRadiusKm(radiusSuggestion.radiusKm);
    setQueryRadiusKm((current) => expandQueryRadius(current, radiusSuggestion.radiusKm));
    setRadiusSuggestionDismissedUntil(0);
  }

  function dismissRadiusSuggestion() {
    setRadiusSuggestionDismissedUntil(Date.now() + 30_000);
  }

  return (
    <main className="app-shell">
      {showFetchingLocation && (
        <div className="location-fetch-overlay" role="status" aria-live="polite">
          <div className="location-fetch-message">
            <span className="location-fetch-spinner" />
            <span>Fetching location…</span>
          </div>
        </div>
      )}
      <header className="topbar">
        <a className="brand" href="#">
          <span className="brand-mark">
            <Crosshair size={21} strokeWidth={2.3} />
          </span>
          <span className="brand-copy">
            <strong>care<span>finder</span></strong>
            <small>INDIA · COMMUNITY MAPPED</small>
          </span>
        </a>
        <div className="topbar-right">
          <span className="open-data-pill"><span /> Open data, clearly sourced</span>
          <a className="about-link" href="#about">About this data</a>
          <button
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            aria-pressed={isDark}
            className="theme-toggle"
            onClick={() => setIsDark((current) => !current)}
            type="button"
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
            <span>{isDark ? "Light" : "Dark"}</span>
          </button>
        </div>
      </header>

      <section className="intro">
        <div className="intro-copy">
          <span className="eyebrow"><span className="eyebrow-line" /> CARE, CLOSER TO YOU</span>
          <h1>Find care around <em>the corner.</em></h1>
          <p>Explore community-mapped doctors, clinics and hospitals across India.</p>
        </div>
        <div className="notice-pill">
          <ShieldCheck size={16} />
          <span>Helpful to explore. Always confirm details.</span>
        </div>
      </section>

      <section className="search-panel" aria-label="Find nearby healthcare places">
        <form className="location-search" onSubmit={submitPlaceSearch}>
          <label htmlFor="place-search"><MapPin size={17} /> Search an area in India</label>
          <div className="search-input-row">
            <div className="search-input-wrap">
              <Search size={18} />
              <input
                autoComplete="off"
                id="place-search"
                onChange={(event) => setPlaceText(event.target.value)}
                placeholder="City, neighbourhood, or landmark"
                value={placeText}
              />
            </div>
            <button
              aria-busy={isGeocoding}
              className="search-button"
              disabled={isGeocoding || !placeText.trim()}
              type="submit"
            >
              <span className={`search-button-label${isSearchAnimating || isGeocoding ? " is-fading" : ""}`}>
                Search
              </span>
              <Search
                aria-hidden="true"
                className={`search-button-doodle${isSearchAnimating ? " is-active" : ""}`}
                size={16}
              />
              {isGeocoding && !isSearchAnimating && <span className="button-spinner" />}
            </button>
          </div>
          <p className="input-hint">Submitted once to Nominatim. No autocomplete; public search is limited to 1 request/second per app.</p>
        </form>
        <div className="search-divider"><span>OR</span></div>
        <div className="location-actions">
          <button className="location-button" onClick={useMyLocation} type="button">
            <LocateFixed size={17} />
            Use my location
          </button>
          <button className="pilot-button" onClick={useDelhiPilot} type="button">
            No location? Explore Delhi
            <ArrowUpRight size={15} />
          </button>
        </div>

        {candidates.length > 0 && (
          <div className="candidate-list" aria-label="Choose a matching place">
            <p className="candidate-heading">Choose the matching place to search nearby</p>
            {candidates.map((candidate) => (
              <button
                className="candidate-option"
                key={`${candidate.coordinates.lat},${candidate.coordinates.lon}`}
                onClick={() => chooseLocation(candidate)}
                type="button"
              >
                <MapPin size={16} />
                <span>{candidate.label}</span>
                <ArrowUpRight size={15} />
              </button>
            ))}
          </div>
        )}
        {(geocodeError || locationError) && (
          <p className="inline-error" role="alert">{geocodeError || locationError}</p>
        )}
      </section>

      <section className="workspace" aria-label="Healthcare places and map">
        <div className="results-panel">
          <div className="results-heading">
            <div>
              <span className="section-kicker">NEARBY OPTIONS</span>
              <h2>
                {selectedLocation && sourcesLoading
                  ? `${filteredPlaces.length} places so far · still checking ${progress.pendingCount} source${progress.pendingCount === 1 ? "" : "s"}`
                  : hasSourceResults
                    ? `${filteredPlaces.length} places nearby`
                    : "Explore care options"}
              </h2>
              {selectedLocation && (
                <p className="results-subtitle">Within {radiusKm} km · sorted by distance</p>
              )}
            </div>
            <span className="count-badge">{selectedLocation ? filteredPlaces.length : "—"}</span>
          </div>

          <div className="filter-area">
            <div className="filter-label"><SlidersHorizontal size={15} /> Filter places</div>
            <div className="filter-chips" role="group" aria-label="Filter by place type">
              {categoryFilters.map((filter) => (
                <button
                  aria-label={`${filter.label}${categoryCounts[filter.value] > 0 ? `, ${categoryCounts[filter.value]} found` : ""}`}
                  aria-pressed={category === filter.value}
                  className={`filter-chip${category === filter.value ? " selected" : ""}`}
                  key={filter.value}
                  onClick={() => setCategory(filter.value)}
                  type="button"
                >
                  {filter.label}
                  {categoryCounts[filter.value] > 0 && (
                    <span aria-hidden="true" className="filter-chip-count">
                      {categoryCounts[filter.value]}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="filter-bottom">
              <label htmlFor="radius-select">Search radius</label>
              <div className="radius-slider-control">
                <input
                  aria-label="Search radius"
                  id="radius-select"
                  max={30}
                  min={1}
                  onChange={(event) => changeRadius(Number(event.target.value))}
                  step={1}
                  type="range"
                  value={radiusKm}
                />
                <output htmlFor="radius-select">{radiusKm} km</output>
              </div>
              {specialties.length > 0 && (
                <select
                  aria-label="Filter by mapped specialty"
                  className="specialty-filter"
                  onChange={(event) => setSpecialty(event.target.value)}
                  value={specialty}
                >
                  <option value="">All mapped specialties</option>
                  {specialties.map((item) => <option key={item} value={item}>{formatSpecialtyLabel(item)}</option>)}
                </select>
              )}
            </div>
          </div>

          <div className="results-list" aria-live="polite" ref={resultsListRef}>
            {!selectedLocation && (
              <div className="empty-state">
                <span className="empty-icon"><MapPin size={22} /></span>
                <h3>Start with a location</h3>
                <p>Search for a place or use your current location to see nearby options.</p>
                <button className="text-button" onClick={useDelhiPilot} type="button">
                  No location? Explore Delhi <ArrowUpRight size={15} />
                </button>
              </div>
            )}
            {selectedLocation && queriedSourceIds.length > 0 && (
              <div className="source-status-row" role="status" aria-label="Healthcare source search progress">
                {activeSourceQueries.map((query, index) => {
                  const sourceId = queriedSourceIds[index];
                  const descriptor = sourceDescriptor(sourceId);
                  const failed = query.isError;
                  const searching = query.isPending || query.isFetching;
                  const found = (query.data ?? []).filter((place) => place.distanceKm <= radiusKm).length;
                  return (
                    <div className={`source-status-chip${failed ? " failed" : searching ? " searching" : ""}`} key={sourceId}>
                      <span className="source-status-dot" />
                      <span className="source-status-name">{descriptor.name}</span>
                      <span>{failed ? "Failed" : searching ? "Searching" : `${found} found`}</span>
                      {failed && (
                        <button
                          className="source-retry-button"
                          onClick={() => void query.refetch()}
                          type="button"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {sourceWarnings.length > 0 && !allSourcesFailed && (
              <div className="source-warning" role="status">
                Could not reach {formatSourceNames(failedSourceNames)}. Results from responding sources are shown.
                {sourceWarnings.map((warning) => <span key={warning}>{warning}</span>)}
              </div>
            )}
            {sourcesLoading &&
              Array.from({ length: Math.max(0, 3 - filteredPlaces.length) }, (_, index) => (
                <SkeletonResultCard key={`skeleton-${index}`} />
              ))}
            {allSourcesFailed && (
              <div className="error-state" role="alert">
                <span className="error-icon"><Activity size={20} /></span>
                <h3>Couldn’t load nearby places</h3>
                <p>{sourceWarnings.join(" ")}</p>
                <button
                  className="retry-button"
                  onClick={() => void Promise.all(activeSourceQueries.map((query) => query.refetch()))}
                  type="button"
                >
                  Try again
                </button>
              </div>
            )}
            {progress.canShowEmptyState && hasSourceResults && placesInRadius.length === 0 && (
              <div className="empty-state compact">
                <span className="empty-icon"><Search size={21} /></span>
                <h3>No mapped places found nearby</h3>
                <p>Coverage varies by area. Try a larger radius or another nearby location.</p>
              </div>
            )}
            {progress.canShowEmptyState && hasSourceResults && placesInRadius.length > 0 && filteredPlaces.length === 0 && (
              <div className="empty-state compact">
                <span className="empty-icon"><SlidersHorizontal size={20} /></span>
                <h3>No places match these filters</h3>
                <p>Try a different place type or specialty.</p>
              </div>
            )}
            {hasSourceResults && filteredPlaces.map((place) => (
              <ResultCard
                active={placeMatchesSelection(place, selectedPlaceKey)}
                key={`${place.id}:${place.sources.map((source) => `${source.sourceId}/${source.recordId}`).join("|")}`}
                onSelect={selectPlace}
                place={place}
                selectedSpecialty={specialty}
              />
            ))}
          </div>

          {radiusSuggestion && (
            <div className="radius-suggestion" role="status">
              {currentTime < radiusSuggestionDismissedUntil ? (
                <span className="radius-cooldown">
                  We’ll suggest a wider range again in{" "}
                  {Math.ceil((radiusSuggestionDismissedUntil - currentTime) / 1000)}s.
                </span>
              ) : (
                <>
                  <p>
                    <strong>
                      {radiusSuggestion.currentCount} {category === "hospital" ? "hospitals" : category === "clinic" ? "clinics" : category === "practice" ? "doctor practices" : "places"} within {radiusKm} km
                      {" · "}
                      {radiusSuggestion.suggestedCount} within {radiusSuggestion.radiusKm} km
                    </strong>
                    <span>
                      {" "}({radiusSuggestion.suggestedCount - radiusSuggestion.currentCount} more)
                    </span>
                  </p>
                  <button className="radius-suggestion-apply" onClick={applyRadiusSuggestion} type="button">
                    Use {radiusSuggestion.radiusKm} km
                  </button>
                  <button
                    aria-label="Dismiss range suggestion for 30 seconds"
                    className="radius-suggestion-dismiss"
                    onClick={dismissRadiusSuggestion}
                    type="button"
                  >
                    Later
                  </button>
                </>
              )}
            </div>
          )}

          {hasSourceResults && specialties.length === 0 && (
            <p className="specialty-note">No specialty information was mapped for these results. This does not mean specialists are unavailable.</p>
          )}
        </div>

        <div className="map-panel">
          <div className="map-heading">
            <div>
              <span className="section-kicker">MAP VIEW</span>
              <h2>{selectedLocation ? selectedLocation.label : "New Delhi, India"}</h2>
            </div>
            <span className="map-live"><span /> Interactive map</span>
          </div>
          <DeferredMapCanvas
            draftMapLocation={draftMapLocation}
            mapPosition={selectedPlace?.coordinates ?? mapPosition}
            onCancelLocation={() => setDraftMapLocation(null)}
            onConfirmLocation={confirmMapLocation}
            onPickLocation={setDraftMapLocation}
            onSelectPlace={selectPlace}
            places={filteredPlaces}
            radiusKm={radiusKm}
            selectedLocation={selectedLocation?.coordinates ?? null}
            selectedPlaceKey={selectedPlaceKey}
          />
          <div className="map-footer">
            <span><MapPin size={15} /> Places shown are community mapped, not medically verified. Click the map to choose a location.</span>
            {selectedLocation && (
              <span className="last-search">Data sources: {formatSourceNames(queriedSourceIds.map((sourceId) => sourceDescriptor(sourceId).name))}</span>
            )}
          </div>
        </div>
      </section>

      <section className="trust-strip" id="about">
        <div className="trust-icon"><ShieldCheck size={20} /></div>
        <div>
          <strong>Know what you’re looking at</strong>
          <p>Nearby listings use {formatSourceNames(activeSourceNames)} data. Information may be incomplete or out of date; confirm directly with the provider.</p>
        </div>
        <a href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">
          About the data <ExternalLink size={14} />
        </a>
      </section>
      <section className="data-sources" aria-labelledby="data-sources-title">
        <div className="data-sources-heading">
          <span className="section-kicker">DATA PROVENANCE</span>
          <h2 id="data-sources-title">Free sources, credited individually</h2>
          <p>Results retain source links. Records merge only by matching stable identifiers or strict proximity, name, category, ward, and identifier checks.</p>
        </div>
        <div className="data-source-cards">
          {Object.values(sourceRegistry)
            .filter((source) => source.status === "approved")
            .map((source) => (
            <article
              className="data-source-card"
              key={source.id}
            >
              <strong>{source.name}</strong>
              <span>{source.role} · {source.license}</span>
              <a href={source.attributionUrl} rel="noreferrer" target="_blank">
                <small>{source.creditText} <ExternalLink size={12} /></small>
              </a>
              <span>{source.accessNote}</span>
              <span>{source.restrictions}</span>
              <a href={source.policyUrl} rel="noreferrer" target="_blank">
                Official use policy <ExternalLink size={11} />
              </a>
            </article>
            ))}
        </div>
      </section>
      <footer className="site-footer">
        <span>Doctor Finder <span className="footer-dot">·</span> An independent community data explorer</span>
        <span>Not medical advice or a verified doctor directory.</span>
      </footer>
    </main>
  );
}

export default App;
