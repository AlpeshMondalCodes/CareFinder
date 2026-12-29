import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Activity,
  ArrowUpRight,
  BriefcaseMedical,
  ChevronDown,
  ChevronRight,
  Cross,
  ExternalLink,
  Globe,
  Hospital,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Stethoscope,
  WifiOff,
} from "lucide-react";
import { useCare } from "./CareContext";
import {
  cardKeyFor,
  directionsUrlFor,
  formatSourceNames,
  formatSpecialtyLabel,
  formatSpecialtyTag,
  googleSearchUrlFor,
  groupSpecialties,
  isFacilityTypeSpecialty,
  isGovernmentListed,
  orderedSpecialties,
  phoneFor,
  specialtyCoverageHint,
} from "../lib/display";
import {
  placeMatchesSelection,
  sourceRecordKey,
  type HealthcarePlace,
  type LocationCandidate,
} from "../lib/places";
import { sourceDescriptor } from "../lib/sourceRegistry";
import { isMapPinStyle, MAP_PIN_STYLE_OPTIONS } from "../lib/mapPinStyle";

const categoryIcons = {
  practice: Stethoscope,
  clinic: BriefcaseMedical,
  hospital: Hospital,
  other: Cross,
} as const;

export function CategoryGlyph({
  place,
  size = "md",
}: {
  place: HealthcarePlace;
  size?: "sm" | "md" | "lg";
}) {
  const Icon = categoryIcons[place.category] ?? Cross;
  return (
    <span
      aria-hidden="true"
      className={`category-glyph category-glyph--${size} category-glyph--${place.category}`}
    >
      <Icon size={size === "lg" ? 22 : size === "sm" ? 15 : 18} />
    </span>
  );
}

export function SearchForm({
  inputRef,
  compactHint = false,
}: {
  inputRef?: RefObject<HTMLInputElement | null>;
  compactHint?: boolean;
}) {
  const c = useCare();
  return (
    <form
      aria-label="Search for a place in India"
      className="search-form"
      onSubmit={c.submitPlaceSearch}
      role="search"
    >
      <div className="search-field">
        <Search aria-hidden="true" className="search-field__icon" size={18} />
        <input
          aria-label="Search an area in India"
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="search"
          id="place-search"
          onChange={(event) => c.setPlaceText(event.target.value)}
          placeholder={compactHint ? "Area or pincode" : "City, area, or pincode"}
          ref={inputRef}
          spellCheck={false}
          type="search"
          value={c.placeText}
        />
        <button
          aria-busy={c.isGeocoding}
          className="search-submit"
          disabled={c.isGeocoding || !c.placeText.trim()}
          type="submit"
        >
          {c.isGeocoding ? (
            <>
              <span aria-hidden="true" className="spinner spinner--on-accent" />
              Searching
            </>
          ) : (
            "Search"
          )}
        </button>
      </div>
    </form>
  );
}

export function CandidateList({
  candidates,
  onChoose,
}: {
  candidates: LocationCandidate[];
  onChoose: (candidate: LocationCandidate) => void;
}) {
  return (
    <div aria-label="Choose a matching place" className="candidate-list" role="group">
      <p className="candidate-heading">Choose the matching place to search nearby</p>
      {candidates.map((candidate) => (
        <button
          className="candidate-option"
          key={`${candidate.coordinates.lat},${candidate.coordinates.lon}`}
          onClick={() => onChoose(candidate)}
          type="button"
        >
          <MapPin aria-hidden="true" size={16} />
          <span>{candidate.label}</span>
          <ArrowUpRight aria-hidden="true" size={15} />
        </button>
      ))}
    </div>
  );
}

export function InlineError({
  message,
  children,
}: {
  message: string;
  children?: ReactNode;
}) {
  return (
    <div className="inline-error" role="alert">
      <p>{message}</p>
      {children ? <div className="inline-error__actions">{children}</div> : null}
    </div>
  );
}

export function OfflineBanner({ hasResults }: { hasResults: boolean }) {
  return (
    <div className="banner banner--offline" role="status">
      <WifiOff aria-hidden="true" size={16} />
      <span>
        {hasResults
          ? "You’re offline. Showing results already loaded; map tiles and links may not update."
          : "You’re offline. Reconnect to load nearby places."}
      </span>
    </div>
  );
}

export function SourceWarnings() {
  const c = useCare();
  if (c.sourceWarnings.length === 0 || c.allSourcesFailed) return null;
  return (
    <div className="banner banner--warning" role="status">
      <span>
        Some sources could not be reached right now: {formatSourceNames(c.sourceWarnings)}. Results
        from responding sources are shown.
      </span>
    </div>
  );
}

export function SkeletonList({ count }: { count: number }) {
  return (
    <div aria-hidden="true" className="skeleton-list">
      {Array.from({ length: Math.max(0, count) }, (_, index) => (
        <div className="place-card place-card--skeleton" key={`skeleton-${index}`}>
          <span className="skeleton skeleton--glyph" />
          <div className="place-card--skeleton__body">
            <span className="skeleton skeleton--title" />
            <span className="skeleton skeleton--meta" />
            <span className="skeleton skeleton--line" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AllSourcesFailed({
  offline,
  onRetry,
}: {
  offline: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="state-card state-card--error" role="alert">
      <span className="state-card__icon">
        <Activity aria-hidden="true" size={20} />
      </span>
      <h3>{offline ? "You’re offline" : "Couldn’t load nearby places"}</h3>
      <p>
        {offline
          ? "Reconnect to the internet, then try again to load nearby care."
          : "Please check your connection and try again in a moment."}
      </p>
      <button className="action-button action-button--tonal" onClick={onRetry} type="button">
        <RefreshCw aria-hidden="true" size={15} />
        Try again
      </button>
    </div>
  );
}

export function NoPlacesInRadius({
  radiusKm,
  onWiden,
}: {
  radiusKm: number;
  onWiden: () => void;
}) {
  const nextRadius = Math.min(30, radiusKm + 5);
  return (
    <div className="state-card">
      <span className="state-card__icon">
        <Search aria-hidden="true" size={20} />
      </span>
      <h3>No mapped places found nearby</h3>
      <p>
        Coverage varies by area, and in rural areas the nearest mapped facility can be far away.
        {radiusKm < 30
          ? " Try a wider search radius."
          : " Try searching from a nearby larger town."}
      </p>
      {radiusKm < 30 && (
        <button className="action-button action-button--primary" onClick={onWiden} type="button">
          Widen to {nextRadius} km
        </button>
      )}
    </div>
  );
}

export function NoFilterMatches({ onClear }: { onClear: () => void }) {
  return (
    <div className="state-card">
      <span className="state-card__icon">
        <SlidersHorizontal aria-hidden="true" size={19} />
      </span>
      <h3>No places match these filters</h3>
      <p>Try a different place type or mapped specialty.</p>
      <button className="action-button action-button--tonal" onClick={onClear} type="button">
        Clear filters
      </button>
    </div>
  );
}

export function SpecialtyNote() {
  return (
    <p className="specialty-note">
      No clinical specialties or facility types are mapped for these results. Sources often list
      only a facility name and type, so this does not mean specialists are unavailable.
    </p>
  );
}

export function ListFooter({ onAbout }: { onAbout: () => void }) {
  return (
    <div className="list-footer">
      <span>Not medical advice or a verified directory.</span>
      <button className="text-button" onClick={onAbout} type="button">
        About this data
      </button>
    </div>
  );
}

export const PLACE_BATCH_SIZE = 24;

// Render long result lists in batches. Mounting every card at once (some source
// merges return 180+ places) blocks the main thread for seconds on a slow
// phone; a batch keeps results immediate and the next batch is one tap away.
export function useProgressivePlaces(places: HealthcarePlace[], batchSize = PLACE_BATCH_SIZE) {
  const [visibleCount, setVisibleCount] = useState(batchSize);
  useEffect(() => {
    setVisibleCount(batchSize);
  }, [places, batchSize]);
  const visiblePlaces = places.slice(0, visibleCount);
  const remaining = Math.max(0, places.length - visiblePlaces.length);
  function showMore() {
    setVisibleCount((count) => Math.min(places.length, count + batchSize));
  }
  return { visiblePlaces, remaining, visibleCount, setVisibleCount, showMore };
}

export function ShowMorePlaces({
  remaining,
  onShowMore,
}: {
  remaining: number;
  onShowMore: () => void;
}) {
  const next = Math.min(PLACE_BATCH_SIZE, remaining);
  return (
    <button className="show-more" onClick={onShowMore} type="button">
      <ChevronDown aria-hidden="true" size={17} />
      <span>Show {next} more place{next === 1 ? "" : "s"}</span>
      <span className="show-more__count">{remaining} more</span>
    </button>
  );
}

export function PlaceCard({
  place,
  active,
  selectedSpecialty,
  onSelect,
  onHoverStart,
  onHoverEnd,
}: {
  place: HealthcarePlace;
  active: boolean;
  selectedSpecialty: string;
  onSelect: (place: HealthcarePlace) => void;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
}) {
  const directionsUrl = directionsUrlFor(place);
  const phone = phoneFor(place);
  const govtListed = isGovernmentListed(place);
  const specialties = orderedSpecialties(place, selectedSpecialty);
  const approxLabel = place.approximate
    ? `Approximate location, about ${place.distanceKm.toFixed(1)} kilometres away`
    : `${place.distanceKm.toFixed(1)} kilometres away`;

  return (
    <article
      className={`place-card${active ? " is-active" : ""}${place.approximate ? " is-approx" : ""}`}
      data-place-keys={place.sources.map(sourceRecordKey).join("|")}
      onBlur={onHoverEnd}
      onFocus={onHoverStart}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
    >
      <button
        aria-label={`View details for ${place.name}, ${place.categoryLabel}, ${approxLabel}`}
        className="place-card__main"
        onClick={() => onSelect(place)}
        type="button"
      >
        <CategoryGlyph place={place} />
        <span className="place-card__body">
          <span className="place-card__name">{place.name}</span>
          <span className="place-card__meta">
            <span>{place.categoryLabel}</span>
            <span aria-hidden="true" className="meta-dot">
              ·
            </span>
            <span className="meta-distance">
              {place.approximate ? "≈ " : ""}
              {place.distanceKm.toFixed(1)} km
            </span>
            {place.approximate && (
              <span className="badge badge--approx" title="Approximate location">
                Approx.
              </span>
            )}
            {govtListed && <span className="badge badge--govt">Government-listed</span>}
          </span>
          {place.address && <span className="place-card__address">{place.address}</span>}
          {specialties.length > 0 && (
            <span className="place-card__specialty">
              {formatSpecialtyTag(specialties[0])}
            </span>
          )}
        </span>
        <ChevronRight aria-hidden="true" className="place-card__chevron" size={18} />
      </button>
      <div className="place-card__actions">
        <a
          aria-label={`Directions to ${place.name}`}
          className="action-button action-button--primary"
          href={directionsUrl}
          rel="noreferrer"
          target="_blank"
        >
          <Navigation aria-hidden="true" size={15} />
          Directions
        </a>
        {phone && (
          <a
            aria-label={`Call ${place.name} at ${phone.display}`}
            className="action-button"
            href={`tel:${phone.dial}`}
          >
            <Phone aria-hidden="true" size={15} />
            Call
          </a>
        )}
      </div>
    </article>
  );
}

export function DetailView({
  place,
  selectedSpecialty,
}: {
  place: HealthcarePlace;
  selectedSpecialty: string;
}) {
  const directionsUrl = directionsUrlFor(place);
  const googleSearchUrl = googleSearchUrlFor(place);
  const phone = phoneFor(place);
  const govtListed = isGovernmentListed(place);
  const specialties = orderedSpecialties(place, selectedSpecialty);
  const openCitySources = place.sources.filter((source) => source.sourceId === "opencity");

  return (
    <article className="place-detail">
      <div className="detail-badges">
        <span className={`badge badge--cat badge--cat-${place.category}`}>
          {place.categoryLabel}
        </span>
        {place.approximate ? (
          <span className="badge badge--approx">Approx. location</span>
        ) : (
          <span className="badge badge--exact">Exact pin</span>
        )}
        {govtListed && <span className="badge badge--govt">Government-listed</span>}
      </div>

      <h1 className="detail-name">{place.name}</h1>

      {place.address && (
        <p className="detail-address">
          <MapPin aria-hidden="true" size={15} />
          <span>{place.address}</span>
        </p>
      )}

      <p className="detail-distance">
        <span className="mono">
          {place.approximate ? "≈ " : ""}
          {place.distanceKm.toFixed(1)} km
        </span>
        <span>away</span>
      </p>

      {place.approximate && (
        <p className="approx-callout">
          Approximate map centre — confirm the exact location before you travel.
        </p>
      )}

      {specialties.length > 0 && (
        <div aria-label="Mapped specialties" className="detail-specialties">
          {specialties.slice(0, 5).map((item) => (
            <span
              className={`tag${isFacilityTypeSpecialty(item) ? " tag--facility" : ""}`}
              key={item}
            >
              {formatSpecialtyTag(item)}
            </span>
          ))}
          {specialties.length > 5 && (
            <span className="tag tag--more">+{specialties.length - 5} more</span>
          )}
        </div>
      )}

      <div className="detail-actions">
        <a
          aria-label={`Directions to ${place.name}`}
          className="action-button action-button--primary action-button--lg"
          href={directionsUrl}
          rel="noreferrer"
          target="_blank"
        >
          <Navigation aria-hidden="true" size={18} />
          Directions
        </a>
        {phone && (
          <a
            aria-label={`Call ${place.name} at ${phone.display}`}
            className="action-button action-button--lg action-button--stack"
            href={`tel:${phone.dial}`}
          >
            <Phone aria-hidden="true" size={18} />
            <span>
              <strong>Call</strong>
              <small>{phone.display}</small>
            </span>
          </a>
        )}
      </div>

      {phone?.alternate && (
        <a className="detail-alt-phone" href={`tel:${phone.alternate.dial}`}>
          Alternate number: <span className="mono">{phone.alternate.display}</span>
        </a>
      )}
      {phone?.info && (
        <span className="phone-info-wrap">
          <button aria-label={phone.info} className="phone-info" type="button">
            i
          </button>
          <span className="phone-tooltip" role="tooltip">
            {phone.info}
          </span>
        </span>
      )}

      <div className="detail-secondary">
        {place.website && (
          <a href={place.website} rel="noreferrer" target="_blank">
            <Globe aria-hidden="true" size={15} />
            Website
            <ExternalLink aria-hidden="true" size={12} />
          </a>
        )}
        <a
          aria-label={`Search Google for ${place.name}`}
          href={googleSearchUrl}
          rel="noreferrer"
          target="_blank"
        >
          <Search aria-hidden="true" size={15} />
          Search on Google
          <ArrowUpRight aria-hidden="true" size={13} />
        </a>
      </div>

      <p className="trust-note">
        <ShieldCheck aria-hidden="true" size={16} />
        <span>Community mapped, not medically verified. Confirm details with the provider.</span>
      </p>

      <details className="source-details">
        <summary>
          <span>
            Sources <span className="count-pill">{place.sources.length}</span>
          </span>
          <ChevronDown aria-hidden="true" className="source-details__chevron" size={16} />
        </summary>
        <div className="source-details-body">
          {place.approximate && <span className="approximate-label">Approximate map centre</span>}
          {place.sources.map((source) => {
            const descriptor = sourceDescriptor(source.sourceId);
            return (
              <a
                href={source.url}
                key={`${source.sourceId}:${source.url}`}
                rel="noreferrer"
                target="_blank"
              >
                {source.sourceId === "opencity" ? source.layerName : descriptor.name}
                {source.sourceId !== "opencity" && ` (${descriptor.license})`}{" "}
                <ExternalLink aria-hidden="true" size={11} />
              </a>
            );
          })}
          {openCitySources.map((source) => (
            <span className="opencity-freshness" key={`${source.layerId}:${source.retrievedAt}`}>
              OpenCity data as of {source.retrievedAt?.slice(0, 10)}
            </span>
          ))}
        </div>
      </details>
    </article>
  );
}

export function CategoryChips() {
  const c = useCare();
  return (
    <div aria-label="Filter by place type" className="chips" role="group">
      {c.categoryFilters.map((filter) => {
        const count = c.categoryCounts[filter.value];
        return (
          <button
            aria-label={`${filter.label}${count > 0 ? ` ${count} found` : ""}`}
            aria-pressed={c.category === filter.value}
            className="chip"
            key={filter.value}
            onClick={() => c.setCategory(filter.value)}
            type="button"
          >
            {filter.chipLabel}
            {count > 0 && (
              <span aria-hidden="true" className="chip__count">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const MIN_RADIUS_KM = 1;
const MAX_RADIUS_KM = 30;

function clampRadius(value: number): number {
  return Math.min(MAX_RADIUS_KM, Math.max(MIN_RADIUS_KM, value));
}

/**
 * Native range input for accessibility, with continuous fractional thumb/fill
 * tracking while dragging. The integer kilometre value is committed only when
 * the pointer is released (or immediately for keyboard/screen-reader steps).
 */
function RadiusSlider() {
  const c = useCare();
  const [dragValue, setDragValue] = useState<number | null>(null);
  const draggingRef = useRef(false);
  const dragValueRef = useRef<number | null>(null);
  const committedRef = useRef(c.radiusKm);
  committedRef.current = c.radiusKm;
  const changeRadiusRef = useRef(c.changeRadius);
  changeRadiusRef.current = c.changeRadius;

  const displayValue = dragValue ?? c.radiusKm;
  const roundedDisplay = Math.round(displayValue);
  const fill = `${((displayValue - MIN_RADIUS_KM) / (MAX_RADIUS_KM - MIN_RADIUS_KM)) * 100}%`;

  function commit(value: number) {
    const rounded = clampRadius(Math.round(value));
    draggingRef.current = false;
    dragValueRef.current = null;
    setDragValue(null);
    if (rounded !== committedRef.current) {
      committedRef.current = rounded;
      changeRadiusRef.current(rounded);
    }
  }

  function cancel() {
    draggingRef.current = false;
    dragValueRef.current = null;
    setDragValue(null);
  }

  useEffect(() => {
    function onPointerUp() {
      if (!draggingRef.current) return;
      commit(dragValueRef.current ?? committedRef.current);
    }
    function onPointerCancel() {
      if (draggingRef.current) cancel();
    }
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("blur", onPointerCancel);
    return () => {
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("blur", onPointerCancel);
    };
    // commit/cancel only touch refs and stable state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    const base = committedRef.current;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") next = base + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = base - 1;
    else if (event.key === "PageUp") next = base + 2;
    else if (event.key === "PageDown") next = base - 2;
    else if (event.key === "Home") next = MIN_RADIUS_KM;
    else if (event.key === "End") next = MAX_RADIUS_KM;
    if (next === null) return;
    event.preventDefault();
    commit(clampRadius(next));
  }

  return (
    <div className="filter-group">
      <div className="filter-group__head">
        <label htmlFor="radius-select">Search radius</label>
        <output className="filter-output mono" htmlFor="radius-select">
          {roundedDisplay} km
        </output>
      </div>
      <input
        aria-label="Search radius in kilometres"
        aria-valuetext={`${roundedDisplay} kilometres`}
        className={`range${dragValue !== null ? " is-dragging" : ""}`}
        id="radius-select"
        max={MAX_RADIUS_KM}
        min={MIN_RADIUS_KM}
        onChange={(event) => {
          const raw = clampRadius(Number(event.target.value));
          if (!Number.isFinite(raw)) return;
          if (draggingRef.current) {
            dragValueRef.current = raw;
            setDragValue(raw);
            return;
          }
          commit(raw);
        }}
        onKeyDown={handleKeyDown}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse" && event.button !== 0) return;
          draggingRef.current = true;
          dragValueRef.current = c.radiusKm;
          setDragValue(c.radiusKm);
        }}
        // "any" keeps native pointer movement continuous instead of snapping the
        // thumb to whole kilometres while the finger is still down.
        step="any"
        style={{ "--fill": fill } as CSSProperties}
        type="range"
        value={displayValue}
      />
      <div aria-hidden="true" className="range-scale mono">
        <span>1 km</span>
        <span>30 km</span>
      </div>
    </div>
  );
}

export type SegmentedOption = {
  value: string;
  label: ReactNode;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
};

/**
 * Two-or-more-option segmented control that behaves like a slider on touch:
 * the active highlight tracks the finger continuously, then snaps/commits to
 * the nearest enabled option on release. Taps and keyboard clicks still work.
 */
export function DragSegmented({
  labelId,
  ariaLabel,
  options,
  value,
  onChange,
  className = "",
  buttonClassName = "",
}: {
  labelId?: string;
  ariaLabel?: string;
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
  buttonClassName?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const optionsKey = options.map((option) => `${option.value}:${option.disabled ? "1" : "0"}`).join("|");

  function buttonGeometry() {
    const container = containerRef.current;
    if (!container) return [];
    const containerRect = container.getBoundingClientRect();
    return Array.from(container.querySelectorAll<HTMLButtonElement>("button")).map(
      (button, index) => {
        const rect = button.getBoundingClientRect();
        return {
          index,
          disabled: button.disabled || Boolean(options[index]?.disabled),
          center: rect.left - containerRect.left + rect.width / 2,
          width: rect.width,
          height: rect.height,
          top: rect.top - containerRect.top,
        };
      },
    );
  }

  function positionThumb(center: number, width: number, height: number, top: number) {
    const thumb = thumbRef.current;
    if (!thumb) return;
    thumb.style.width = `${width}px`;
    thumb.style.height = `${height}px`;
    thumb.style.top = `${top}px`;
    thumb.style.transform = `translateX(${center - width / 2}px)`;
    thumb.dataset.ready = "true";
  }

  function syncThumb() {
    const geometry = buttonGeometry();
    if (geometry.length === 0) return;
    const activeIndex = options.findIndex((option) => option.value === value);
    const active =
      (activeIndex >= 0 && !geometry[activeIndex]?.disabled ? geometry[activeIndex] : undefined) ??
      geometry.find((item) => !item.disabled) ??
      geometry[0];
    positionThumb(active.center, active.width, active.height, active.top);
  }

  useLayoutEffect(() => {
    if (!draggingRef.current) syncThumb();
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      if (!draggingRef.current) syncThumb();
    });
    observer.observe(container);
    window.addEventListener("resize", syncThumb);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncThumb);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, optionsKey, dragging]);

  useEffect(
    () => () => {
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    },
    [],
  );

  function nearestEnabledIndex(clientX: number): number | undefined {
    const container = containerRef.current;
    if (!container) return undefined;
    const containerRect = container.getBoundingClientRect();
    const enabled = buttonGeometry().filter((item) => !item.disabled);
    if (enabled.length === 0) return undefined;
    const x = clientX - containerRect.left;
    let best = enabled[0];
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const item of enabled) {
      const distance = Math.abs(item.center - x);
      if (distance < bestDistance) {
        best = item;
        bestDistance = distance;
      }
    }
    return best.index;
  }

  function hideDragThumb(clientX: number) {
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const geometry = buttonGeometry();
    const enabled = geometry.filter((item) => !item.disabled);
    const range = enabled.length > 0 ? enabled : geometry;
    if (range.length === 0) return;
    const minCenter = Math.min(...range.map((item) => item.center));
    const maxCenter = Math.max(...range.map((item) => item.center));
    const activeIndex = options.findIndex((option) => option.value === value);
    const reference =
      (activeIndex >= 0 ? geometry[activeIndex] : undefined) ?? geometry[0];
    if (!reference) return;
    const x = Math.min(maxCenter, Math.max(minCenter, clientX - containerRect.left));
    positionThumb(x, reference.width, reference.height, reference.top);
  }

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (!drag.moved) return;
    draggingRef.current = false;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a progressive enhancement.
    }
    suppressClickRef.current = true;
    if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 420);
    if (!cancelled) {
      const index = nearestEnabledIndex(event.clientX);
      const option = index !== undefined ? options[index] : undefined;
      if (option && !option.disabled && option.value !== value) onChange(option.value);
    }
    requestAnimationFrame(() => {
      if (!draggingRef.current) syncThumb();
    });
  }

  return (
    <div
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : labelId}
      className={`segmented segmented--wide segmented--drag${
        className ? ` ${className}` : ""
      }${dragging ? " is-dragging" : ""}`}
      onClickCapture={(event) => {
        if (!suppressClickRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClickRef.current = false;
      }}
      onPointerCancel={(event) => finishDrag(event, true)}
      onPointerDown={(event) => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        suppressClickRef.current = false;
        if (suppressTimerRef.current !== null) {
          window.clearTimeout(suppressTimerRef.current);
          suppressTimerRef.current = null;
        }
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
        };
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!drag.moved) {
          if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
          if (Math.abs(dy) > Math.abs(dx) * 1.1) {
            dragRef.current = null;
            return;
          }
          drag.moved = true;
          draggingRef.current = true;
          setDragging(true);
          if (suppressTimerRef.current !== null) {
            window.clearTimeout(suppressTimerRef.current);
            suppressTimerRef.current = null;
          }
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // Pointer capture is a progressive enhancement.
          }
        }
        event.preventDefault();
        hideDragThumb(event.clientX);
      }}
      onPointerUp={(event) => finishDrag(event, false)}
      ref={containerRef}
      role="group"
    >
      <span aria-hidden="true" className="segmented__thumb" ref={thumbRef} />
      {options.map((option) => (
        <button
          aria-label={option.ariaLabel}
          aria-pressed={option.value === value}
          className={buttonClassName || undefined}
          disabled={option.disabled}
          key={option.value}
          onClick={() => onChange(option.value)}
          title={option.title}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The approximate-locations switch can be dragged like a slider: the knob,
 * track colour and border follow the finger while held, then settle to the
 * on/off state on release. A normal tap still toggles the checkbox.
 */
function ApproximateToggle() {
  const c = useCare();
  const switchRef = useRef<HTMLSpanElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    row: HTMLLabelElement;
    startX: number;
    startY: number;
    startChecked: boolean;
    moved: boolean;
    progress: number;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);

  function setProgress(progress: number) {
    switchRef.current?.style.setProperty("--switch-p", progress.toFixed(3));
  }

  function finishDrag(event: ReactPointerEvent<HTMLLabelElement>, cancelled: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (!drag.moved) return;
    try {
      drag.row.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a progressive enhancement.
    }
    const finalChecked = cancelled ? drag.startChecked : drag.progress >= 0.5;
    suppressClickRef.current = true;
    if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 420);
    setProgress(finalChecked ? 1 : 0);
    if (!cancelled && finalChecked !== drag.startChecked) {
      c.setIncludeApproximate(finalChecked);
    }
    // Keep the dragged progress for one painted frame while React applies the
    // final checked state, then let the normal switch rules take over.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        switchRef.current?.classList.remove("is-dragging");
        switchRef.current?.style.removeProperty("--switch-p");
      });
    });
  }

  useEffect(
    () => () => {
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    },
    [],
  );

  return (
    <div className="filter-group">
      <label
        className="switch-row"
        onClickCapture={(event: ReactMouseEvent<HTMLLabelElement>) => {
          if (!suppressClickRef.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressClickRef.current = false;
        }}
        onPointerCancel={(event) => finishDrag(event, true)}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse" && event.button !== 0) return;
          suppressClickRef.current = false;
          if (suppressTimerRef.current !== null) {
            window.clearTimeout(suppressTimerRef.current);
            suppressTimerRef.current = null;
          }
          dragRef.current = {
            pointerId: event.pointerId,
            row: event.currentTarget,
            startX: event.clientX,
            startY: event.clientY,
            startChecked: c.includeApproximate,
            moved: false,
            progress: c.includeApproximate ? 1 : 0,
          };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          const dx = event.clientX - drag.startX;
          const dy = event.clientY - drag.startY;
          if (!drag.moved) {
            if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
            if (Math.abs(dy) > Math.abs(dx) * 1.1) {
              dragRef.current = null;
              return;
            }
            drag.moved = true;
            switchRef.current?.classList.add("is-dragging");
            try {
              drag.row.setPointerCapture(event.pointerId);
            } catch {
              // Pointer capture is a progressive enhancement.
            }
          }
          event.preventDefault();
          const travel = 18;
          drag.progress = Math.min(
            1,
            Math.max(0, (drag.startChecked ? 1 : 0) + dx / travel),
          );
          setProgress(drag.progress);
        }}
        onPointerUp={(event) => finishDrag(event, false)}
      >
        <input
          checked={c.includeApproximate}
          className="switch-row__input"
          onChange={(event) => c.setIncludeApproximate(event.target.checked)}
          type="checkbox"
        />
        <span aria-hidden="true" className="switch" ref={switchRef} />
        <span className="switch-row__copy">
          <strong>Include approximate locations</strong>
          <small>
            Adds dashed PIN-code zones and unconfirmed official records. Unconfirmed places are
            listed only — never pinned or given a distance.
          </small>
        </span>
      </label>
    </div>
  );
}

export function PinStylePicker({ compact = false }: { compact?: boolean }) {
  const c = useCare();
  if (!c.isDesktop) {
    return (
      <DragSegmented
        ariaLabel="Map pin style"
        buttonClassName="pin-style-option"
        className={`pin-style-picker pin-style-picker--drag${
          compact ? " pin-style-picker--compact" : ""
        }`}
        onChange={(value) => {
          if (isMapPinStyle(value)) c.setMapPinStyle(value);
        }}
        options={MAP_PIN_STYLE_OPTIONS.map((option) => ({
          value: option.value,
          ariaLabel: `${option.label} pin: ${option.description}`,
          title: option.description,
          label: (
            <>
              <span aria-hidden="true" className={`pin-preview pin-preview--${option.value}`} />
              <span>{option.label}</span>
            </>
          ),
        }))}
        value={c.mapPinStyle}
      />
    );
  }
  return (
    <div
      aria-label="Map pin style"
      className={`segmented pin-style-picker${compact ? " pin-style-picker--compact" : ""}`}
      role="group"
    >
      {MAP_PIN_STYLE_OPTIONS.map((option) => (
        <button
          aria-label={`${option.label} pin: ${option.description}`}
          aria-pressed={c.mapPinStyle === option.value}
          className="pin-style-option"
          key={option.value}
          onClick={() => c.setMapPinStyle(option.value)}
          title={option.description}
          type="button"
        >
          <span aria-hidden="true" className={`pin-preview pin-preview--${option.value}`} />
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

export function FilterPanel({
  showCategories = false,
  showMapMode = false,
}: {
  showCategories?: boolean;
  showMapMode?: boolean;
}) {
  const c = useCare();
  const searching = c.sourceStatusItems.filter((item) => item.state === "searching").length;
  const specialtyGroups = groupSpecialties(c.specialties);
  const specialtyHint =
    c.specialties.length > 0 && specialtyGroups.facilityTypes.length > 0
      ? specialtyCoverageHint(c.specialties)
      : undefined;

  return (
    <section aria-label="Filters and source status" className="filter-panel">
      <RadiusSlider />

      {showCategories && (
        <div className="filter-group">
          <span className="filter-group__label">Place type</span>
          <CategoryChips />
        </div>
      )}

      {c.specialties.length > 0 && (
        <div className="filter-group">
          <label className="filter-group__label" htmlFor="specialty-select">
            Mapped specialty
          </label>
          <select
            className="select"
            id="specialty-select"
            onChange={(event) => c.setSpecialty(event.target.value)}
            value={c.specialty}
          >
            <option value="">All specialties</option>
            {specialtyGroups.clinical.length > 0 && (
              <optgroup label="Clinical specialties">
                {specialtyGroups.clinical.map((item) => (
                  <option key={item} value={item}>
                    {formatSpecialtyLabel(item)}
                  </option>
                ))}
              </optgroup>
            )}
            {specialtyGroups.facilityTypes.length > 0 && (
              <optgroup label="Facility types (not clinical specialties)">
                {specialtyGroups.facilityTypes.map((item) => (
                  <option key={item} value={item}>
                    {formatSpecialtyLabel(item)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          {specialtyHint && <p className="filter-hint specialty-hint">{specialtyHint}</p>}
        </div>
      )}

      {showMapMode && (
        <div className="filter-group">
          <span className="filter-group__label" id="pin-display-label">
            Map pins
          </span>
          <DragSegmented
            labelId="pin-display-label"
            onChange={(value) => c.setMapMode(value === "pins" ? "pins" : "grouped")}
            options={[
              { value: "grouped", label: "Grouped", disabled: c.mapZoom >= 16 },
              { value: "pins", label: "All pins" },
            ]}
            value={c.mapMode}
          />
        </div>
      )}

      {showMapMode && (
        <div className="filter-group">
          <span className="filter-group__label">Pin style</span>
          <PinStylePicker compact />
        </div>
      )}

      <ApproximateToggle />

      {c.selectedLocation && (
        <div className="filter-group filter-group--status">
          <div className="filter-group__head">
            <h3>Source status</h3>
            {searching > 0 && (
              <span className="status-pill" role="status">
                Checking {searching}…
              </span>
            )}
          </div>
          {c.sourceStatusItems.length > 0 ? (
            <ul aria-label="Healthcare source search progress" className="source-status-list">
              {c.sourceStatusItems.map((item) => (
                <li
                  className={`source-status${item.state === "failed" ? " is-failed" : ""}${
                    item.state === "searching" ? " is-searching" : ""
                  }`}
                  key={item.sourceId}
                >
                  <span aria-hidden="true" className="source-status__dot" />
                  <span className="source-status__name">{item.name}</span>
                  <span className="source-status__result">
                    {item.state === "failed"
                      ? "Failed"
                      : item.state === "searching"
                        ? "Searching"
                        : `${item.found} found`}
                  </span>
                  {item.state === "failed" && (
                    <button className="text-button" onClick={item.retry} type="button">
                      Retry
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="filter-hint">No approved sources cover this point yet.</p>
          )}
          {c.addressConflictCount > 0 && (
            <p className="source-warning">
              {c.addressConflictCount} record{c.addressConflictCount === 1 ? "" : "s"} hidden from
              exact results because the address names a different state from the coordinate.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function useFilterCount(): number {
  const c = useCare();
  return (
    (c.category !== "all" ? 1 : 0) +
    (c.specialty ? 1 : 0) +
    (c.includeApproximate ? 1 : 0) +
    (c.radiusKm !== 5 ? 1 : 0)
  );
}

export function resultsHeadline(c: ReturnType<typeof useCare>): {
  title: string;
  subtitle: string;
} {
  const title = c.sourcesLoading
    ? `${c.filteredPlaces.length} places so far`
    : c.hasSourceResults
      ? `${c.filteredPlaces.length} places nearby`
      : "Explore care options";
  const subtitle = c.sourcesLoading
    ? `Checking ${c.progress.pendingCount} source${c.progress.pendingCount === 1 ? "" : "s"} · ${c.radiusKm} km`
    : `Within ${c.radiusKm} km · sorted by distance`;
  return { title, subtitle };
}

export function cardActive(place: HealthcarePlace, selectedPlaceKey: string | null): boolean {
  return placeMatchesSelection(place, selectedPlaceKey);
}

export { cardKeyFor };
