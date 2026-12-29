import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Crosshair,
  Info,
  Keyboard,
  LocateFixed,
  MapPin,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { useCare } from "./CareContext";
import { ShortcutsDialog } from "./Dialogs";
import MapStage from "./MapStage";
import {
  AllSourcesFailed,
  CandidateList,
  cardKeyFor,
  CategoryChips,
  DetailView,
  FilterPanel,
  InlineError,
  NoFilterMatches,
  NoPlacesInRadius,
  OfflineBanner,
  PLACE_BATCH_SIZE,
  PlaceCard,
  resultsHeadline,
  SearchForm,
  ShowMorePlaces,
  SkeletonList,
  SourceWarnings,
  SpecialtyNote,
  useFilterCount,
  useProgressivePlaces,
} from "./ui";
import {
  openDirections,
  openTel,
} from "../lib/display";
import {
  placeMatchesSelection,
  placeSelectionKey,
  type LocationCandidate,
} from "../lib/places";
import { scrollBehaviorForMotion } from "../lib/searchProgress";
import { prefersReducedMotion } from "../lib/spring";

export default function DesktopLayout() {
  const c = useCare();
  const filterCount = useFilterCount();

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const resultsScrollRef = useRef<HTMLDivElement>(null);

  const headline = resultsHeadline(c);
  const { visiblePlaces, remaining, visibleCount, setVisibleCount, showMore } =
    useProgressivePlaces(c.filteredPlaces);
  const scrolledKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setHoveredKey(null);
  }, [c.category, c.specialty, c.radiusKm, c.selectedLocation]);

  // Keep the selected card rendered and in view, even when it was chosen from
  // the map or by keyboard beyond the currently shown batch.
  useEffect(() => {
    if (!c.selectedPlaceKey) {
      scrolledKeyRef.current = null;
      return;
    }
    const list = resultsScrollRef.current;
    if (!list) return;
    const card = Array.from(list.querySelectorAll<HTMLElement>("[data-place-keys]")).find(
      (element) => element.dataset.placeKeys?.split("|").includes(c.selectedPlaceKey ?? ""),
    );
    if (!card) {
      const index = c.filteredPlaces.findIndex((place) =>
        placeMatchesSelection(place, c.selectedPlaceKey),
      );
      if (index >= visibleCount) {
        setVisibleCount(
          Math.min(
            c.filteredPlaces.length,
            Math.ceil((index + 1) / PLACE_BATCH_SIZE) * PLACE_BATCH_SIZE,
          ),
        );
      }
      return;
    }
    if (scrolledKeyRef.current === c.selectedPlaceKey) return;
    scrolledKeyRef.current = c.selectedPlaceKey;
    card.scrollIntoView({
      block: "nearest",
      behavior: scrollBehaviorForMotion(prefersReducedMotion()),
    });
  }, [c.selectedPlaceKey, c.filteredPlaces, visibleCount, setVisibleCount]);

  function focusCardByKey(key: string | null) {
    if (!key) return;
    requestAnimationFrame(() => {
      const list = resultsScrollRef.current;
      if (!list) return;
      const card = Array.from(list.querySelectorAll<HTMLElement>("[data-place-keys]")).find(
        (element) => element.dataset.placeKeys?.split("|").includes(key),
      );
      card?.querySelector<HTMLElement>(".place-card__main")?.focus({ preventScroll: true });
    });
  }

  function closeInspector() {
    const key = c.selectedPlaceKey;
    c.clearSelectedPlace();
    focusCardByKey(key);
  }

  function moveSelection(delta: number) {
    const list = c.filteredPlaces;
    if (list.length === 0) return;
    const currentIndex = list.findIndex((place) =>
      placeMatchesSelection(place, c.selectedPlaceKey),
    );
    let nextIndex: number;
    if (currentIndex === -1) nextIndex = delta > 0 ? 0 : list.length - 1;
    else nextIndex = Math.min(list.length - 1, Math.max(0, currentIndex + delta));
    if (nextIndex === currentIndex) return;
    if (nextIndex >= visibleCount) {
      setVisibleCount(
        Math.min(
          list.length,
          Math.ceil((nextIndex + 1) / PLACE_BATCH_SIZE) * PLACE_BATCH_SIZE,
        ),
      );
    }
    c.selectPlace(list[nextIndex]);
  }

  const locationKey = c.selectedLocation
    ? `${c.selectedLocation.coordinates.lat},${c.selectedLocation.coordinates.lon}`
    : null;
  const previousLocationKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const changed = locationKey !== null && locationKey !== previousLocationKeyRef.current;
    previousLocationKeyRef.current = locationKey;
    if (!changed) return;
    setFiltersOpen(false);
    requestAnimationFrame(() => resultsHeadingRef.current?.focus({ preventScroll: true }));
  }, [locationKey]);

  function handleChooseLocation(candidate: LocationCandidate) {
    c.chooseLocation(candidate);
  }

  // Keyboard-first workflow for pointer users. The listener is refreshed each render
  // so it always sees current results, filters and dialog state.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const isTyping =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (event.key === "Escape") {
        if (shortcutsOpen || c.aboutOpen) return;
        if (isTyping) {
          target?.blur();
          if (c.candidates.length > 0) c.clearSearchFeedback();
          return;
        }
        if (c.selectedPlace) {
          event.preventDefault();
          closeInspector();
          return;
        }
        if (filtersOpen) {
          setFiltersOpen(false);
          return;
        }
        if (c.candidates.length > 0) c.clearSearchFeedback();
        return;
      }

      if (shortcutsOpen || c.aboutOpen) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping) return;

      if (event.key === "/") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
      if (event.key === "?") {
        event.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (event.key === "l" || event.key === "L") {
        event.preventDefault();
        c.useMyLocation();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "j") {
        event.preventDefault();
        moveSelection(1);
        return;
      }
      if (event.key === "ArrowUp" || event.key === "k") {
        event.preventDefault();
        moveSelection(-1);
        return;
      }
      if (event.key === "d" || event.key === "D") {
        if (c.selectedPlace) {
          event.preventDefault();
          openDirections(c.selectedPlace);
        }
        return;
      }
      if (event.key === "c" || event.key === "C") {
        if (c.selectedPlace) {
          event.preventDefault();
          openTel(c.selectedPlace);
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function clearFilters() {
    c.setCategory("all");
    c.setSpecialty("");
  }

  return (
    <main
      className="cf-app cf-app--desktop"
      data-detail={c.selectedPlace ? "true" : "false"}
      data-view="desktop"
    >
      <aside aria-label="Search and nearby healthcare places" className="sidebar">
        <header className="sidebar-head">
          <div className="brand">
            <span aria-hidden="true" className="brand__mark">
              <Crosshair size={18} />
            </span>
            <span className="brand__copy">
              <strong>CareFinder</strong>
              <small>Community-mapped care · India</small>
            </span>
          </div>
          <div className="sidebar-head__actions">
            <button
              aria-label={c.isDark ? "Switch to light mode" : "Switch to dark mode"}
              aria-pressed={c.isDark}
              className="icon-button"
              onClick={c.toggleTheme}
              title={c.isDark ? "Switch to light mode" : "Switch to dark mode"}
              type="button"
            >
              {c.isDark ? (
                <Sun aria-hidden="true" size={18} />
              ) : (
                <Moon aria-hidden="true" size={18} />
              )}
            </button>
            <button
              aria-label="Keyboard shortcuts"
              className="icon-button"
              onClick={() => setShortcutsOpen(true)}
              title="Keyboard shortcuts (?)"
              type="button"
            >
              <Keyboard aria-hidden="true" size={18} />
            </button>
            <button
              aria-label="About this data"
              className="icon-button"
              onClick={c.openAbout}
              title="About this data"
              type="button"
            >
              <Info aria-hidden="true" size={18} />
            </button>
          </div>
        </header>

        <div className="sidebar-search">
          <SearchForm inputRef={inputRef} />
          <div className="search-feedback">
            {c.isGeocoding && (
              <p className="searching-note" role="status">
                <span aria-hidden="true" className="spinner" />
                Looking up that place…
              </p>
            )}
            {c.isLocating && (
              <p className="searching-note" role="status">
                <span aria-hidden="true" className="spinner" />
                Finding your location…
              </p>
            )}
            {c.candidates.length > 0 && (
              <CandidateList candidates={c.candidates} onChoose={handleChooseLocation} />
            )}
            {c.geocodeError && <InlineError message={c.geocodeError} />}
            {c.locationError && (
              <InlineError message={c.locationError}>
                <button className="text-button" onClick={() => c.useMyLocation()} type="button">
                  Try again
                </button>
                <button
                  className="text-button"
                  onClick={() => inputRef.current?.focus()}
                  type="button"
                >
                  Search a place instead
                </button>
              </InlineError>
            )}
          </div>
        </div>

        {!c.selectedLocation ? (
          <div className="sidebar-scroll start-panel">
            {!c.online && <OfflineBanner hasResults={false} />}
            <div className="start-hero">
              <span className="kicker">CareFinder · India</span>
              <h1>Find care around the corner</h1>
              <p>
                Search a town or pincode, use your location, or click the map to pick a point.
                Community-mapped doctors, clinics, and hospitals across India.
              </p>
            </div>
            <div className="start-actions start-actions--desktop">
              <button
                aria-busy={c.isLocating}
                className="big-action big-action--primary"
                disabled={c.isLocating}
                onClick={() => c.useMyLocation()}
                type="button"
              >
                {c.isLocating ? (
                  <>
                    <span aria-hidden="true" className="spinner spinner--on-accent" />
                    Finding your location…
                  </>
                ) : (
                  <>
                    <LocateFixed aria-hidden="true" size={18} />
                    Use my location
                  </>
                )}
              </button>
              <button className="big-action" onClick={c.useDelhiPilot} type="button">
                <MapPin aria-hidden="true" size={18} />
                Explore Delhi
                <span className="big-action__aside">without location</span>
              </button>
            </div>
            <div className="start-trust">
              <ShieldCheck aria-hidden="true" size={20} />
              <p>
                <strong>Community mapped, not medically verified.</strong> Check details with the
                provider before you travel.
              </p>
            </div>
            <ul aria-label="Keyboard shortcuts" className="start-tips">
              <li>
                <kbd>/</kbd> search
              </li>
              <li>
                <kbd>l</kbd> use my location
              </li>
              <li>
                <kbd>?</kbd> all shortcuts
              </li>
            </ul>
          </div>
        ) : (
          <>
            <div className="results-head">
              <div className="results-head__copy">
                <h2 ref={resultsHeadingRef} tabIndex={-1}>
                  {headline.title}
                </h2>
                <p>{headline.subtitle}</p>
              </div>
              <button
                aria-controls="desktop-filters"
                aria-expanded={filtersOpen}
                className={`filter-toggle${filtersOpen ? " is-open" : ""}`}
                onClick={() => setFiltersOpen((open) => !open)}
                type="button"
              >
                <SlidersHorizontal aria-hidden="true" size={16} />
                <span>Filters</span>
                {filterCount > 0 && (
                  <span aria-hidden="true" className="filter-toggle__count">
                    {filterCount}
                  </span>
                )}
                <ChevronDown
                  aria-hidden="true"
                  className={`filter-toggle__chevron${filtersOpen ? " is-open" : ""}`}
                  size={15}
                />
              </button>
            </div>

            <div className="chips-row">
              <CategoryChips />
            </div>

            {filtersOpen && (
              <div className="desktop-filters" id="desktop-filters">
                <FilterPanel />
              </div>
            )}

            <div className="results-scroll" ref={resultsScrollRef}>
              <p aria-live="polite" className="sr-only" role="status">
                {headline.title}. {headline.subtitle}
              </p>
              {!c.online && <OfflineBanner hasResults={c.hasSourceResults} />}
              <div className="results-list">
                <SourceWarnings />
                {c.sourcesLoading && (
                  <SkeletonList count={Math.max(0, 3 - c.filteredPlaces.length)} />
                )}
                {c.allSourcesFailed && (
                  <AllSourcesFailed offline={!c.online} onRetry={c.retryFailedSources} />
                )}
                {c.progress.canShowEmptyState &&
                  c.hasSourceResults &&
                  c.placesInRadius.length === 0 && (
                    <NoPlacesInRadius onWiden={c.widenRadius} radiusKm={c.radiusKm} />
                  )}
                {c.progress.canShowEmptyState &&
                  c.hasSourceResults &&
                  c.placesInRadius.length > 0 &&
                  c.filteredPlaces.length === 0 && <NoFilterMatches onClear={clearFilters} />}
                {c.hasSourceResults &&
                  visiblePlaces.map((place) => {
                    const placeKey = placeSelectionKey(place);
                    return (
                      <PlaceCard
                        active={placeMatchesSelection(place, c.selectedPlaceKey)}
                        key={cardKeyFor(place)}
                        onHoverEnd={() =>
                          setHoveredKey((current) => (current === placeKey ? null : current))
                        }
                        onHoverStart={() => {
                          if (placeKey) setHoveredKey(placeKey);
                        }}
                        onSelect={c.selectPlace}
                        place={place}
                        selectedSpecialty={c.specialty}
                      />
                    );
                  })}
                {c.hasSourceResults && remaining > 0 && (
                  <ShowMorePlaces remaining={remaining} onShowMore={showMore} />
                )}
              </div>
              {c.hasSourceResults && c.specialties.length === 0 && <SpecialtyNote />}
            </div>
          </>
        )}

        <footer className="sidebar-foot">
          <span>Not medical advice or a verified directory.</span>
          <button className="text-button" onClick={c.openAbout} type="button">
            About this data
          </button>
        </footer>
      </aside>

      <section aria-label="Map of nearby places" className="map-pane">
        <MapStage
          highlightPlaceKey={hoveredKey ?? c.selectedPlaceKey}
          onSelectPlace={c.selectPlace}
          recenterInset={
            c.selectedPlace ? { left: 380, right: 16, bottom: 24 } : undefined
          }
        />

        <div className="map-tools">
          <div aria-label="Map pin display" className="segmented" role="group">
            <button
              aria-pressed={c.mapMode === "grouped"}
              disabled={c.mapZoom >= 16}
              onClick={() => c.setMapMode("grouped")}
              type="button"
            >
              Grouped
            </button>
            <button
              aria-pressed={c.mapMode === "pins"}
              onClick={() => c.setMapMode("pins")}
              type="button"
            >
              All pins
            </button>
          </div>
        </div>

        <span aria-live="polite" className="sr-only">
          {c.selectedPlace
            ? `Selected ${c.selectedPlace.name}, ${c.selectedPlace.distanceKm.toFixed(1)} kilometres away.`
            : ""}
        </span>

        {c.selectedPlace && (
          <aside aria-label="Selected place details" className="inspector">
            <div className="inspector__bar">
              <span className="inspector__kicker">Selected place</span>
              <button
                aria-label="Close place details"
                className="icon-button icon-button--small"
                onClick={closeInspector}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>
            <div className="inspector__scroll" key={c.selectedPlaceKey ?? c.selectedPlace.id}>
              <DetailView place={c.selectedPlace} selectedSpecialty={c.specialty} />
            </div>
          </aside>
        )}
      </section>

      {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}
    </main>
  );
}
