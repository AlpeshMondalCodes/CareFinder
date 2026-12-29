import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ChevronDown,
  ChevronLeft,
  LocateFixed,
  MapPin,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useCare } from "./CareContext";
import MapStage from "./MapStage";
import {
  AllSourcesFailed,
  CandidateList,
  cardKeyFor,
  DetailView,
  FilterPanel,
  InlineError,
  ListFooter,
  NoFilterMatches,
  NoPlacesInRadius,
  OfflineBanner,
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
  placeMatchesSelection,
  placeSelectionKey,
  type HealthcarePlace,
  type LocationCandidate,
} from "../lib/places";
import { animateSpring, prefersReducedMotion, rubberBand } from "../lib/spring";
import type { SheetDetent } from "../lib/careTypes";

function initialViewportHeight(): number {
  if (typeof window === "undefined") return 740;
  return Math.round(window.visualViewport?.height ?? window.innerHeight);
}

function computeDetents(height: number): Record<SheetDetent, number> {
  const full = Math.max(250, height - 52);
  const candidateHalf = Math.min(full - 24, Math.max(280, Math.min(height * 0.5, 440)));
  const half = Math.max(Math.min(full, 300), candidateHalf);
  const peek = Math.min(Math.max(112, half - 36), 156);
  return { peek: Math.min(peek, half - 18), half, full };
}

type PhoneHistoryView = "root" | "detail" | "filters" | "search";
type PhoneHistoryState = { __careFinderPhone?: PhoneHistoryView };

function currentPhoneHistoryView(): PhoneHistoryView {
  if (typeof window === "undefined") return "root";
  const state = window.history.state as PhoneHistoryState | null;
  return state && typeof state === "object" && state.__careFinderPhone
    ? state.__careFinderPhone
    : "root";
}

function writePhoneHistory(view: PhoneHistoryView, replace: boolean) {
  if (typeof window === "undefined") return;
  const current = window.history.state;
  const base =
    current && typeof current === "object" ? (current as Record<string, unknown>) : {};
  try {
    window.history[replace ? "replaceState" : "pushState"](
      { ...base, __careFinderPhone: view },
      "",
    );
  } catch {
    // History integration is a progressive enhancement (blocked in some frames).
  }
}

function unwindPhoneHistory(expected: PhoneHistoryView) {
  if (typeof window === "undefined") return;
  if (currentPhoneHistoryView() !== expected) return;
  try {
    window.history.back();
  } catch {
    // Leaving the app should never be triggered if history is unavailable.
  }
}

export default function PhoneLayout() {
  const c = useCare();
  const filterCount = useFilterCount();

  const [appHeight, setAppHeight] = useState(initialViewportHeight);
  const [detent, setDetent] = useState<SheetDetent>("half");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(!c.selectedLocation);

  const detents = useMemo(() => computeDetents(appHeight), [appHeight]);
  const detentsRef = useRef(detents);
  detentsRef.current = detents;

  const rootRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const heightRef = useRef(detents.half);
  const cancelSpringRef = useRef<(() => void) | null>(null);
  const pendingVelocityRef = useRef(0);
  const draggingRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startHeight: number;
    moved: boolean;
    samples: Array<{ t: number; y: number }>;
  } | null>(null);
  const savedScrollRef = useRef(0);
  const savedCardKeyRef = useRef<string | null>(null);
  const restoreScrollRef = useRef<number | null>(null);
  const hadDetailRef = useRef(false);
  const previousLocationRef = useRef(c.selectedLocation);
  const backButtonRef = useRef<HTMLButtonElement>(null);

  const selectedPlace = c.selectedPlace;
  const controllerRef = useRef(c);
  controllerRef.current = c;
  const { visiblePlaces, remaining, showMore } = useProgressivePlaces(c.filteredPlaces);

  // Start with a root entry so the first in-app view can be pushed and the
  // browser/Android back gesture closes it instead of leaving CareFinder.
  useEffect(() => {
    writePhoneHistory("root", true);
  }, []);

  function applyHeight(value: number) {
    heightRef.current = value;
    const sheet = sheetRef.current;
    if (sheet) sheet.style.height = `${value}px`;
    rootRef.current?.style.setProperty("--sheet-visible", `${Math.round(value)}px`);
  }

  function stopSpring() {
    cancelSpringRef.current?.();
    cancelSpringRef.current = null;
  }

  function springTo(target: number, velocity = 0) {
    stopSpring();
    if (
      prefersReducedMotion() ||
      (Math.abs(heightRef.current - target) < 0.5 && Math.abs(velocity) < 1)
    ) {
      pendingVelocityRef.current = 0;
      applyHeight(target);
      return;
    }
    cancelSpringRef.current = animateSpring(heightRef.current, velocity, target, {
      stiffness: 380,
      damping: 38,
      mass: 1,
      restDelta: 0.4,
      restSpeed: 2,
      onUpdate: applyHeight,
      onRest: () => {
        cancelSpringRef.current = null;
        heightRef.current = target;
      },
    });
  }

  // Track the visual viewport so the sheet stays above an on-screen keyboard.
  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => setAppHeight(Math.round(viewport?.height ?? window.innerHeight));
    update();
    viewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  // On the sheet's search box, focusing lifts the sheet to full height so the
  // field and its feedback stay above the keyboard. Leaving the box hands the
  // screen back to the map only if no lookup, candidate list, or error follows:
  // blur fires before a tapped Search button's submit handler, so wait a beat
  // and read fresh controller state instead of collapsing on the way to Search.
  function handleSheetFocus(event: ReactFocusEvent<HTMLElement>) {
    if ((event.target as HTMLElement).id === "place-search" && !selectedPlace) {
      setDetent("full");
    }
  }

  function handleSheetBlur(event: ReactFocusEvent<HTMLElement>) {
    if ((event.target as HTMLElement).id !== "place-search") return;
    window.setTimeout(() => {
      const state = controllerRef.current;
      if (
        document.activeElement?.id === "place-search" ||
        state.selectedPlace ||
        state.isGeocoding ||
        state.candidates.length > 0 ||
        state.geocodeError
      ) {
        return;
      }
      setDetent("half");
    }, 160);
  }

  useLayoutEffect(() => {
    applyHeight(detentsRef.current.half);
    return () => stopSpring();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow detent or viewport changes with a spring, carrying any flick velocity.
  useEffect(() => {
    if (draggingRef.current) return;
    const velocity = pendingVelocityRef.current;
    pendingVelocityRef.current = 0;
    springTo(detents[detent], velocity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detent, detents.peek, detents.half, detents.full]);

  // A new search origin always lands on the results list at the balanced detent.
  useEffect(() => {
    const previous = previousLocationRef.current;
    previousLocationRef.current = c.selectedLocation;
    if (c.selectedLocation && !previous) {
      setSearchExpanded(false);
      setFiltersOpen(false);
      setDetent("half");
      restoreScrollRef.current = 0;
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
      });
    }
  }, [c.selectedLocation]);

  useEffect(() => {
    if (selectedPlace) {
      hadDetailRef.current = true;
    } else if (hadDetailRef.current) {
      hadDetailRef.current = false;
      setDetent((current) => (current === "full" ? "half" : current));
    }
  }, [selectedPlace]);

  useLayoutEffect(() => {
    if (!selectedPlace && restoreScrollRef.current !== null && scrollRef.current) {
      scrollRef.current.scrollTop = restoreScrollRef.current;
      restoreScrollRef.current = null;
    }
  }, [selectedPlace, searchExpanded, filtersOpen]);

  // Focusing the results search field lifts the sheet to full height for the keyboard.
  useEffect(() => {
    if (!searchExpanded || !c.selectedLocation || selectedPlace) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
    }, 70);
    return () => window.clearTimeout(timer);
  }, [searchExpanded, c.selectedLocation, selectedPlace]);

  function allowedDetents(): SheetDetent[] {
    if (selectedPlace || searchExpanded || filtersOpen) return ["half", "full"];
    return ["peek", "half", "full"];
  }

  function goToDetent(name: SheetDetent, velocity = 0) {
    if (name === detent) {
      // Already at this detent, but a cancelled drag or a slow drag released
      // between detents leaves the sheet off its resting height. Spring back
      // instead of leaving it frozen mid-air.
      if (Math.abs(heightRef.current - detents[name]) > 0.5 || Math.abs(velocity) >= 1) {
        springTo(detents[name], velocity);
      }
      return;
    }
    pendingVelocityRef.current = velocity;
    setDetent(name);
  }

  function cycleDetent() {
    const names = allowedDetents();
    let next: SheetDetent;
    if (names.includes("peek")) {
      next = detent === "peek" ? "half" : detent === "half" ? "full" : "peek";
    } else {
      next = detent === "full" ? "half" : "full";
    }
    goToDetent(next);
  }

  function handleGripPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    stopSpring();
    draggingRef.current = true;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a progressive enhancement.
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: heightRef.current,
      moved: false,
      samples: [{ t: performance.now(), y: event.clientY }],
    };
  }

  function handleGripPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const now = performance.now();
    if (!drag.moved) {
      if (Math.abs(event.clientY - drag.startY) < 5) return;
      drag.moved = true;
      drag.startY = event.clientY;
      drag.startHeight = heightRef.current;
      drag.samples = [{ t: now, y: event.clientY }];
      return;
    }
    const { full } = detentsRef.current;
    const lowerLimit = selectedPlace ? 68 : detentsRef.current.peek;
    let next = drag.startHeight - (event.clientY - drag.startY);
    if (next > full) {
      next = full + rubberBand(next - full, 52);
    } else if (next < lowerLimit) {
      next = lowerLimit - rubberBand(lowerLimit - next, 34) * (selectedPlace ? 1 : 0.7);
    }
    applyHeight(next);
    drag.samples.push({ t: now, y: event.clientY });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 90) drag.samples.shift();
  }

  function finishGripDrag(event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    draggingRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
    if (cancelled) {
      goToDetent(detent, 0);
      return;
    }
    if (!drag.moved) {
      cycleDetent();
      return;
    }

    const now = performance.now();
    const samples = drag.samples;
    let velocity = 0;
    if (samples.length >= 2) {
      const first = samples[0];
      const last = samples[samples.length - 1];
      const span = Math.max(1, last.t - first.t);
      if (now - last.t < 140) velocity = -((last.y - first.y) / span) * 1000;
    }
    velocity = Math.max(-4200, Math.min(4200, velocity));
    const projected = heightRef.current + velocity * 0.12;
    const current = detentsRef.current;

    if (selectedPlace) {
      if (projected < current.half - 24 || heightRef.current < current.half - 48) {
        dismissDetail(velocity);
        return;
      }
      const next: SheetDetent =
        projected > (current.half + current.full) / 2 ? "full" : "half";
      goToDetent(next, velocity);
      return;
    }

    const names = allowedDetents();
    let best: SheetDetent = names[0];
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const name of names) {
      const distance = Math.abs(current[name] - projected);
      if (distance < bestDistance) {
        best = name;
        bestDistance = distance;
      }
    }
    goToDetent(best, velocity);
  }

  function handleGripKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const names = allowedDetents();
    if (event.key === "ArrowUp" || event.key === "ArrowRight" || event.key === "End") {
      event.preventDefault();
      if (detent === "peek") goToDetent("half");
      else if (detent === "half") goToDetent("full");
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      if (detent === "full") goToDetent("half");
      else if (detent === "half" && names.includes("peek")) goToDetent("peek");
    } else if (event.key === "Home") {
      event.preventDefault();
      goToDetent(names.includes("peek") ? "peek" : "half");
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      cycleDetent();
    }
  }

  // Hardware-keyboard Escape mirrors Android's back gesture on phones/tablets.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || c.aboutOpen) return;
      if (selectedPlace) {
        event.preventDefault();
        goBack();
        return;
      }
      if (filtersOpen) {
        closeFilters();
        return;
      }
      if (searchExpanded) cancelSearch();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Browser / Android back steps back through the in-app views. The sheet and
  // detail states stay in charge; history only mirrors the open top layer.
  useEffect(() => {
    function onPopState() {
      const view = currentPhoneHistoryView();
      if (selectedPlace && view !== "detail") {
        closeDetailView();
        return;
      }
      if (filtersOpen && view !== "filters") {
        setFiltersOpen(false);
        setDetent("half");
        return;
      }
      if (searchExpanded && view !== "search") {
        // The initial start screen also uses searchExpanded without a pushed
        // history entry; only collapse search when a location/results exist.
        if (c.selectedLocation || selectedPlace || filtersOpen) {
          inputRef.current?.blur();
          c.clearSearchFeedback();
          setSearchExpanded(false);
          setDetent("half");
        }
        return;
      }
      // Forward navigation can land on a stale overlay entry; reset it to root.
      if (
        (view === "detail" && !selectedPlace) ||
        (view === "filters" && !filtersOpen) ||
        (view === "search" && !searchExpanded)
      ) {
        writePhoneHistory("root", true);
      }
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  });

  function handleChooseLocation(candidate: LocationCandidate) {
    const historyView = currentPhoneHistoryView();
    c.chooseLocation(candidate);
    setSearchExpanded(false);
    setFiltersOpen(false);
    setDetent("half");
    restoreScrollRef.current = 0;
    requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    });
    if (historyView === "search" || historyView === "filters") {
      unwindPhoneHistory(historyView);
    }
  }

  function handleDelhiPilot() {
    const historyView = currentPhoneHistoryView();
    c.useDelhiPilot();
    setSearchExpanded(false);
    if (historyView === "search") unwindPhoneHistory("search");
  }

  function openDetail(place: HealthcarePlace) {
    const historyView = currentPhoneHistoryView();
    writePhoneHistory("detail", historyView !== "root");
    if (!selectedPlace) savedScrollRef.current = scrollRef.current?.scrollTop ?? 0;
    savedCardKeyRef.current = placeSelectionKey(place) ?? null;
    c.selectPlace(place);
    setFiltersOpen(false);
    setSearchExpanded(false);
    if (detent === "full") springTo(detents.full);
    else setDetent("full");
    requestAnimationFrame(() => backButtonRef.current?.focus({ preventScroll: true }));
  }

  function focusOriginCard(returnKey: string | null) {
    requestAnimationFrame(() => {
      const list = scrollRef.current;
      if (!list || !returnKey) return;
      const card = Array.from(list.querySelectorAll<HTMLElement>("[data-place-keys]")).find(
        (element) => element.dataset.placeKeys?.split("|").includes(returnKey),
      );
      card?.querySelector<HTMLElement>(".place-card__main")?.focus({ preventScroll: true });
    });
  }

  function closeDetailView(velocity = 0) {
    const returnKey = savedCardKeyRef.current;
    restoreScrollRef.current = savedScrollRef.current;
    hadDetailRef.current = false;
    c.clearSelectedPlace();
    if (velocity !== 0) goToDetent("half", velocity);
    else setDetent("half");
    focusOriginCard(returnKey);
  }

  function dismissDetail(velocity = 0) {
    const historyView = currentPhoneHistoryView();
    closeDetailView(velocity);
    if (historyView === "detail") unwindPhoneHistory("detail");
  }

  function goBack() {
    dismissDetail(0);
  }

  function openSearch() {
    const historyView = currentPhoneHistoryView();
    writePhoneHistory("search", historyView !== "root");
    setFiltersOpen(false);
    setSearchExpanded(true);
    setDetent("full");
  }

  function cancelSearch() {
    const historyView = currentPhoneHistoryView();
    inputRef.current?.blur();
    c.clearSearchFeedback();
    setSearchExpanded(false);
    setDetent("half");
    if (historyView === "search") unwindPhoneHistory("search");
  }

  function closeFilters() {
    const historyView = currentPhoneHistoryView();
    setFiltersOpen(false);
    setDetent("half");
    if (historyView === "filters") unwindPhoneHistory("filters");
  }

  function toggleFilters() {
    const next = !filtersOpen;
    if (next) {
      const historyView = currentPhoneHistoryView();
      writePhoneHistory("filters", historyView !== "root");
      setFiltersOpen(true);
      setSearchExpanded(false);
      setDetent("full");
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
      });
    } else {
      closeFilters();
    }
  }

  function clearFilters() {
    c.setCategory("all");
    c.setSpecialty("");
  }

  const headline = resultsHeadline(c);
  const sheetInset = Math.min(detents[detent], appHeight * 0.5);
  const statusText = `${headline.title}. ${headline.subtitle}`;

  const feedback = (
    <>
      {c.isGeocoding && (
        <p className="searching-note" role="status">
          <span aria-hidden="true" className="spinner" />
          Looking up that place…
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
            onClick={() => {
              setFiltersOpen(false);
              setSearchExpanded(true);
              if (c.selectedLocation) setDetent("full");
            }}
            type="button"
          >
            Search a place instead
          </button>
        </InlineError>
      )}
    </>
  );

  return (
    <main
      className="cf-app cf-app--phone"
      data-detail={selectedPlace ? "true" : "false"}
      data-detent={detent}
      data-view="phone"
      ref={rootRef}
      style={{ height: appHeight }}
    >
      <div className="phone-map-layer">
        <MapStage
          onSelectPlace={openDetail}
          recenterInset={{ bottom: sheetInset + 34, top: 54 }}
        />
      </div>

      <section
        aria-label="Nearby care"
        className="sheet"
        onBlurCapture={handleSheetBlur}
        onFocusCapture={handleSheetFocus}
        ref={sheetRef}
      >
        <div
          aria-label="Panel height"
          aria-orientation="vertical"
          aria-valuemax={detents.full}
          aria-valuemin={allowedDetents().includes("peek") ? detents.peek : detents.half}
          aria-valuenow={Math.round(detents[detent])}
          aria-valuetext={
            selectedPlace
              ? detent === "full"
                ? "Place details, expanded"
                : "Place details, half height"
              : detent === "peek"
                ? "Peek — map visible"
                : detent === "half"
                  ? "Half — list and map"
                  : "Expanded — list"
          }
          className="sheet-grip"
          onKeyDown={handleGripKeyDown}
          onPointerCancel={(event) => finishGripDrag(event, true)}
          onPointerDown={handleGripPointerDown}
          onPointerMove={handleGripPointerMove}
          onPointerUp={(event) => finishGripDrag(event, false)}
          role="slider"
          tabIndex={0}
        >
          <span aria-hidden="true" className="sheet-grip__bar" />
        </div>

        <div className="sheet-inner">
          {/* Kept mounted while details are open: returning to results is then
              instant, keeps scroll position, and preserves any loaded batches. */}
          <div className="sheet-pane" hidden={!!selectedPlace}>
          {!c.selectedLocation ? (
            <div className="sheet-scroll start-scroll" key="start-scroll" ref={scrollRef}>
              <header className="start-head">
                <span className="kicker">CareFinder · India</span>
                <h1>Find care nearby</h1>
                <p>
                  Search an area or use your location. Community-mapped clinics, hospitals, and
                  doctor practices.
                </p>
              </header>
              <SearchForm compactHint={appHeight < 620} inputRef={inputRef} />
              <div className="search-feedback">{feedback}</div>
              <div className="start-actions">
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
                      <LocateFixed aria-hidden="true" size={19} />
                      Use my location
                    </>
                  )}
                </button>
                <button className="big-action" onClick={handleDelhiPilot} type="button">
                  <MapPin aria-hidden="true" size={18} />
                  Explore Delhi
                  <span className="big-action__aside">without location</span>
                </button>
              </div>
              {!c.online && <OfflineBanner hasResults={false} />}
              <p className="start-hint">Or tap the map to pick a search point.</p>
              <ListFooter onAbout={c.openAbout} />
            </div>
          ) : searchExpanded ? (
            <>
              <div className="sheet-search-row">
                <SearchForm compactHint={appHeight < 620} inputRef={inputRef} />
                <button
                  className="text-button sheet-search-cancel"
                  onClick={cancelSearch}
                  type="button"
                >
                  Cancel
                </button>
              </div>
              <div className="sheet-scroll" key="search-scroll">
                <div className="search-feedback">
                  {feedback}
                  {!c.isGeocoding &&
                    c.candidates.length === 0 &&
                    !c.geocodeError &&
                    !c.locationError && (
                      <p className="search-hint">
                        Type a city, area, or pincode, then press Search. A single match opens right
                        away; otherwise choose the right place.
                      </p>
                    )}
                </div>
                <ListFooter onAbout={c.openAbout} />
              </div>
            </>
          ) : (
            <>
              <header className="sheet-head">
                <div className="sheet-head__copy">
                  <h2>{headline.title}</h2>
                  <p>{headline.subtitle}</p>
                </div>
                <div className="sheet-head__actions">
                  <button
                    aria-label="Search for a different area"
                    className="icon-button"
                    onClick={openSearch}
                    type="button"
                  >
                    <Search aria-hidden="true" size={19} />
                  </button>
                  <button
                    aria-controls="phone-filters"
                    aria-expanded={filtersOpen}
                    className={`filter-toggle${filtersOpen ? " is-open" : ""}`}
                    onClick={toggleFilters}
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
              </header>
              <div className="sheet-scroll" key="list-scroll" ref={scrollRef}>
                <p aria-live="polite" className="sr-only" role="status">
                  {statusText}
                </p>
                {!c.online && <OfflineBanner hasResults={c.hasSourceResults} />}
                {filtersOpen && (
                  <div id="phone-filters">
                    <FilterPanel showCategories showMapMode />
                  </div>
                )}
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
                    visiblePlaces.map((place) => (
                      <PlaceCard
                        active={placeMatchesSelection(place, c.selectedPlaceKey)}
                        key={cardKeyFor(place)}
                        onSelect={openDetail}
                        place={place}
                        selectedSpecialty={c.specialty}
                      />
                    ))}
                  {c.hasSourceResults && remaining > 0 && (
                    <ShowMorePlaces remaining={remaining} onShowMore={showMore} />
                  )}
                </div>
                {c.hasSourceResults && c.specialties.length === 0 && <SpecialtyNote />}
                <ListFooter onAbout={c.openAbout} />
              </div>
            </>
          )}
          </div>
          {selectedPlace && (
            <div className="sheet-pane">
              <div className="sheet-topbar">
                <button className="back-button" onClick={goBack} ref={backButtonRef} type="button">
                  <ChevronLeft aria-hidden="true" size={20} />
                  Results
                </button>
                <span className="sheet-topbar__label">Place details</span>
                <span aria-hidden="true" className="sheet-topbar__spacer" />
              </div>
              <div className="sheet-scroll" key="detail-scroll">
                <DetailView place={selectedPlace} selectedSpecialty={c.specialty} />
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
