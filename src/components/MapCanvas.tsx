import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import L from "leaflet";
import { Crosshair, LocateFixed } from "lucide-react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  Popup,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { CachedTileLayer } from "../lib/cachedTileLayer";
import {
  placeMatchesSelection,
  type Coordinates,
  type HealthcarePlace,
  type PlaceCategory,
} from "../lib/places";
import {
  clusterMapPlaces,
  clusterMarkerAccessibleLabel,
  layoutMapPins,
  nextClusterZoom,
  placeMarkerAccessibleLabel,
  type MapCluster,
} from "../lib/mapClusters";
import {
  loadApproximateZoneIndex,
  loadUnconfirmedDistrictRecords,
  type ApproximateZone,
  type ApproximateZoneIndex,
  type UnconfirmedMapRecord,
} from "../lib/unconfirmedMap";
import { sourceDescriptor, sourceRegistry } from "../lib/sourceRegistry";
import { prefersReducedMotion } from "../lib/spring";
import type { MapInset } from "../lib/careTypes";
import type { MapPinStyle } from "../lib/mapPinStyle";

const categoryStyles: Record<PlaceCategory, string> = {
  practice: "practice",
  clinic: "clinic",
  hospital: "hospital",
  other: "other",
};
const MIN_MAP_ZOOM = 3;
const pinIcons = new Map<string, L.DivIcon>();
const clusterIcons = new Map<number, L.DivIcon>();
const unconfirmedIcons = new Map<number, L.DivIcon>();

function MapSizeWatcher() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);
  return null;
}

function MapZoomWatcher({ onZoomChange }: { onZoomChange: (zoom: number) => void }) {
  const map = useMap();
  function update() {
    onZoomChange(map.getZoom());
  }
  useMapEvents({
    zoomend() {
      update();
    },
  });
  useEffect(() => {
    update();
  }, [map]);
  return null;
}

function MapAttributionPrefix() {
  const map = useMap();
  useEffect(() => {
    // Keep the required OpenStreetMap credit without the Leaflet flag/logo
    // prefix so the credit stays a compact single line on small screens.
    map.attributionControl.setPrefix(false);
  }, [map]);
  return null;
}

function getSafeMapArea(map: L.Map, inset?: MapInset) {
  const size = map.getSize();
  const bounds = inset ?? {};
  const left = bounds.left ?? 0;
  const top = bounds.top ?? 0;
  const safeWidth = Math.max(96, size.x - left - (bounds.right ?? 0));
  const safeHeight = Math.max(96, size.y - top - (bounds.bottom ?? 0));
  return {
    safeCenter: L.point(left + safeWidth / 2, top + safeHeight / 2),
    safeHeight,
    safeWidth,
    size,
  };
}

/**
 * Centers the map on `position` while leaving room for the bottom sheet or the
 * inspector so the target pin is never tucked underneath the panel that
 * selects it.
 */
function centerForPosition(
  map: L.Map,
  position: Coordinates,
  zoom: number,
  inset?: MapInset,
): L.LatLng {
  const { safeCenter, size } = getSafeMapArea(map, inset);
  if (size.x <= 0 || size.y <= 0) return L.latLng(position.lat, position.lon);
  const containerCenter = L.point(size.x / 2, size.y / 2);
  const target = map.project([position.lat, position.lon], zoom);
  return map.unproject(target.add(containerCenter.subtract(safeCenter)), zoom);
}

function MapRecenter({
  position,
  inset,
  minZoom = 12,
}: {
  position: Coordinates;
  inset?: MapInset;
  minZoom?: number;
}) {
  const map = useMap();
  const previousPosition = useRef<Coordinates | null>(null);
  const insetRef = useRef(inset);
  insetRef.current = inset;

  useEffect(() => {
    const previous = previousPosition.current;
    if (previous && previous.lat === position.lat && previous.lon === position.lon) {
      return;
    }
    previousPosition.current = position;

    const zoom = Math.max(map.getZoom(), minZoom);
    const size = map.getSize();
    if (size.x <= 0 || size.y <= 0) {
      map.setView([position.lat, position.lon], zoom, { animate: false });
      return;
    }

    const nextCenter = centerForPosition(map, position, zoom, insetRef.current);
    const reduced = prefersReducedMotion();
    map.setView(nextCenter, zoom, { animate: !reduced });
  }, [map, position.lat, position.lon]);
  return null;
}

function MapTileLayer({ url, onSettled }: { url: string; onSettled?: () => void }) {
  const map = useMap();
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;

  useEffect(() => {
    const layer = new CachedTileLayer(url, {
      attribution: sourceRegistry.osmTiles.mapAttribution,
      keepBuffer: 3,
      updateWhenZooming: false,
    });
    const handleSettled = () => onSettledRef.current?.();
    layer.on("load", handleSettled);
    layer.on("tileerror", handleSettled);
    layer.addTo(map);
    return () => {
      layer.off("load", handleSettled);
      layer.off("tileerror", handleSettled);
      map.removeLayer(layer);
    };
  }, [map, url]);

  return null;
}

function MapReturnWatcher({
  target,
  inset,
  onFarChange,
}: {
  target: Coordinates;
  inset?: MapInset;
  onFarChange: (far: boolean) => void;
}) {
  const map = useMap();
  const onFarChangeRef = useRef(onFarChange);
  onFarChangeRef.current = onFarChange;
  const insetRef = useRef(inset);
  insetRef.current = inset;

  useEffect(() => {
    function update() {
      const size = map.getSize();
      if (size.x <= 0 || size.y <= 0) return;
      const zoom = map.getZoom();
      const center = map.getCenter();
      const targetPoint = map.project([target.lat, target.lon], zoom);
      const centerPoint = map.project(center, zoom);
      const targetScreen = L.point(
        size.x / 2 + targetPoint.x - centerPoint.x,
        size.y / 2 + targetPoint.y - centerPoint.y,
      );
      const { safeCenter, safeHeight, safeWidth } = getSafeMapArea(map, insetRef.current);
      const distance = targetScreen.distanceTo(safeCenter);
      const threshold = Math.max(120, Math.min(safeWidth, safeHeight) * 0.38);
      onFarChangeRef.current(distance > threshold);
    }

    update();
    map.on("moveend zoomend resize", update);
    return () => {
      map.off("moveend zoomend resize", update);
    };
  }, [map, target.lat, target.lon, inset?.bottom, inset?.left, inset?.right, inset?.top]);

  return null;
}

function MapReady({ onReady }: { onReady: () => void }) {
  const map = useMap();
  const readyCallback = useRef(onReady);
  useEffect(() => {
    readyCallback.current = onReady;
  }, [onReady]);
  useEffect(() => readyCallback.current(), [map]);
  return null;
}

function MapLocationPicker({
  onPick,
}: {
  onPick: (coordinates: Coordinates, touchLike: boolean) => void;
}) {
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  useMapEvents({
    click(event) {
      const original = event.originalEvent as (MouseEvent & { pointerType?: string }) | undefined;
      const touchLike = original?.pointerType
        ? original.pointerType !== "mouse"
        : !window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      onPickRef.current(
        { lat: event.latlng.lat, lon: event.latlng.lng },
        Boolean(touchLike),
      );
    },
  });
  return null;
}

type ZoomGestureControls = {
  guardUntilRef: { current: number };
  cancelPendingPick: () => void;
};

/**
 * Undocumented touch/pen double-tap zoom. One-finger drags always pan through
 * Leaflet in every direction, and two-finger pinch zoom stays native.
 */
function MapTouchZoomGestures({ controls }: { controls: ZoomGestureControls }) {
  const map = useMap();
  const controlsRef = useRef(controls);
  controlsRef.current = controls;

  useEffect(() => {
    const container = map.getContainer();
    const pointers = new Map<number, { x: number; y: number }>();
    let tapCandidate: { pointerId: number; x: number; y: number; t: number } | null = null;
    let lastTap: { x: number; y: number; t: number } | null = null;
    let lastTouchAt = 0;

    function isInteractiveTarget(target: EventTarget | null) {
      return (
        target instanceof Element &&
        Boolean(
          target.closest(
            ".leaflet-marker-icon, .leaflet-control, .leaflet-popup, .leaflet-tooltip, button, a, input, select, textarea, [role='button']",
          ),
        )
      );
    }

    function zoomInFrom(point: L.Point) {
      const current = map.getZoom();
      const target = Math.min(map.getMaxZoom(), current + 1);
      if (target <= current) return;
      map.setZoomAround(point, target, { animate: !prefersReducedMotion() });
    }

    function onPointerDown(event: PointerEvent) {
      if (event.pointerType === "mouse") return;
      lastTouchAt = performance.now();
      // A new touch supersedes any delayed map-point pick from the last tap.
      controlsRef.current.cancelPendingPick();
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size > 1) {
        // Two fingers belong to Leaflet's native pinch zoom.
        tapCandidate = null;
        lastTap = null;
        return;
      }
      if (isInteractiveTarget(event.target)) return;
      tapCandidate = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        t: performance.now(),
      };
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType === "mouse") return;
      const tracked = pointers.get(event.pointerId);
      if (tracked) {
        tracked.x = event.clientX;
        tracked.y = event.clientY;
      }
      const candidate = tapCandidate;
      if (!candidate || candidate.pointerId !== event.pointerId) return;
      const dx = event.clientX - candidate.x;
      const dy = event.clientY - candidate.y;
      if (Math.hypot(dx, dy) < 12) return;
      // Any drag is a normal pan; leave it entirely to Leaflet.
      tapCandidate = null;
      lastTap = null;
      controlsRef.current.cancelPendingPick();
    }

    function onPointerUp(event: PointerEvent) {
      if (event.pointerType === "mouse") return;
      pointers.delete(event.pointerId);
      const candidate = tapCandidate;
      if (!candidate || candidate.pointerId !== event.pointerId) return;
      tapCandidate = null;
      const now = performance.now();
      if (
        Math.hypot(event.clientX - candidate.x, event.clientY - candidate.y) > 12 ||
        now - candidate.t > 320
      ) {
        lastTap = null;
        return;
      }
      if (
        lastTap &&
        now - lastTap.t < 360 &&
        Math.hypot(candidate.x - lastTap.x, candidate.y - lastTap.y) < 40
      ) {
        lastTap = null;
        event.preventDefault();
        event.stopPropagation();
        controlsRef.current.cancelPendingPick();
        controlsRef.current.guardUntilRef.current = now + 450;
        const rect = container.getBoundingClientRect();
        const point = L.point(candidate.x - rect.left, candidate.y - rect.top);
        zoomInFrom(point);
        return;
      }
      lastTap = { x: candidate.x, y: candidate.y, t: now };
    }

    function onPointerCancel(event: PointerEvent) {
      if (event.pointerType === "mouse") return;
      pointers.delete(event.pointerId);
      if (tapCandidate?.pointerId === event.pointerId) tapCandidate = null;
    }

    function onDoubleClick(event: MouseEvent) {
      // Touch double-tap is handled above; ignore the synthesized dblclick.
      if (performance.now() - lastTouchAt < 900) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      const rect = container.getBoundingClientRect();
      const point = L.point(event.clientX - rect.left, event.clientY - rect.top);
      zoomInFrom(point);
    }

    container.addEventListener("pointerdown", onPointerDown);
    container.addEventListener("pointermove", onPointerMove);
    container.addEventListener("pointerup", onPointerUp);
    container.addEventListener("pointercancel", onPointerCancel);
    container.addEventListener("dblclick", onDoubleClick);
    return () => {
      container.removeEventListener("pointerdown", onPointerDown);
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerup", onPointerUp);
      container.removeEventListener("pointercancel", onPointerCancel);
      container.removeEventListener("dblclick", onDoubleClick);
    };
  }, [map]);
  return null;
}

function MapInteractionWatcher({ onInteract }: { onInteract: () => void }) {
  const map = useMap();
  const callbackRef = useRef(onInteract);
  useEffect(() => {
    callbackRef.current = onInteract;
  }, [onInteract]);
  useEffect(() => {
    const container = map.getContainer();
    const handleInteraction = () => callbackRef.current();
    container.addEventListener("pointerdown", handleInteraction, true);
    container.addEventListener("touchstart", handleInteraction, { capture: true, passive: true });
    container.addEventListener("wheel", handleInteraction, { capture: true, passive: true });
    container.addEventListener("keydown", handleInteraction, true);
    return () => {
      container.removeEventListener("pointerdown", handleInteraction, true);
      container.removeEventListener("touchstart", handleInteraction, true);
      container.removeEventListener("wheel", handleInteraction, true);
      container.removeEventListener("keydown", handleInteraction, true);
    };
  }, [map]);
  return null;
}

function TrackpadMapGestures() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    let active = false;
    let panFrame = 0;
    let pendingPanX = 0;
    let pendingPanY = 0;
    let pendingZoomSteps = 0;
    let zooming = false;
    let zoomToken = 0;
    let zoomPoint = L.point(0, 0);
    let zoomFallback = 0;
    let pinchAccumulator = 0;
    let pinchReset = 0;

    function flushPan() {
      panFrame = 0;
      if (!pendingPanX && !pendingPanY) return;
      const offset = L.point(pendingPanX, pendingPanY);
      pendingPanX = 0;
      pendingPanY = 0;
      map.panBy(offset, { animate: false });
    }

    function queuePan(x: number, y: number) {
      // Trackpads can emit several wheel events per frame; coalesce them into
      // one map move so tile updates and React listeners run at most 60fps.
      pendingPanX += x;
      pendingPanY += y;
      if (panFrame) return;
      panFrame = window.requestAnimationFrame(flushPan);
    }

    function flushZoom() {
      if (zooming || pendingZoomSteps === 0) return;
      const step = Math.sign(pendingZoomSteps);
      pendingZoomSteps -= step;
      const current = map.getZoom();
      const target = Math.max(
        map.getMinZoom(),
        Math.min(map.getMaxZoom(), current + step),
      );
      if (target === current) {
        pendingZoomSteps = 0;
        return;
      }
      const reduced = prefersReducedMotion();
      zooming = true;
      const token = ++zoomToken;
      map.setZoomAround(zoomPoint, target, { animate: !reduced });
      if (reduced) {
        zooming = false;
        flushZoom();
        return;
      }
      // A non-animated fallback (or an interrupted animation) can fire
      // zoomend synchronously and start the next queued step; let that step
      // own the fallback timer.
      if (token !== zoomToken || !zooming) return;
      window.clearTimeout(zoomFallback);
      zoomFallback = window.setTimeout(() => {
        if (token !== zoomToken) return;
        zooming = false;
        flushZoom();
      }, 320);
    }

    function onZoomEnd() {
      window.clearTimeout(zoomFallback);
      zooming = false;
      flushZoom();
    }

    function queueZoomSteps(steps: number) {
      pendingZoomSteps = Math.max(-4, Math.min(4, pendingZoomSteps + steps));
      flushZoom();
    }

    function activate() {
      active = true;
    }

    function deactivate() {
      active = false;
      if (panFrame) {
        window.cancelAnimationFrame(panFrame);
        panFrame = 0;
        // Drop any pending trackpad pan; the gesture ended.
        pendingPanX = 0;
        pendingPanY = 0;
      }
    }

    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        const rect = container.getBoundingClientRect();
        zoomPoint = L.point(event.clientX - rect.left, event.clientY - rect.top);
        pinchAccumulator += event.deltaY;
        const threshold = 50;
        let steps = 0;
        while (Math.abs(pinchAccumulator) >= threshold) {
          const direction = Math.sign(pinchAccumulator);
          pendingZoomSteps = Math.max(-4, Math.min(4, pendingZoomSteps - direction));
          pinchAccumulator -= direction * threshold;
          steps += 1;
          if (steps >= 4) break;
        }
        if (steps !== 0) flushZoom();
        window.clearTimeout(pinchReset);
        pinchReset = window.setTimeout(() => {
          pinchAccumulator = 0;
        }, 250);
        return;
      }

      if (!active) return;
      event.preventDefault();
      event.stopPropagation();
      const isTrackpad =
        event.deltaX !== 0 ||
        (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL && Math.abs(event.deltaY) < 60);
      if (isTrackpad) {
        queuePan(-event.deltaX, -event.deltaY);
      } else {
        const rect = container.getBoundingClientRect();
        zoomPoint = L.point(event.clientX - rect.left, event.clientY - rect.top);
        queueZoomSteps(event.deltaY < 0 ? 1 : -1);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") deactivate();
    }

    map.on("zoomend", onZoomEnd);
    container.addEventListener("wheel", onWheel, { passive: false, capture: true });
    container.addEventListener("pointerdown", activate);
    container.addEventListener("focusin", activate);
    container.addEventListener("pointerleave", deactivate);
    container.addEventListener("blur", deactivate, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", deactivate);
    return () => {
      map.off("zoomend", onZoomEnd);
      if (panFrame) window.cancelAnimationFrame(panFrame);
      window.clearTimeout(zoomFallback);
      window.clearTimeout(pinchReset);
      pendingPanX = 0;
      pendingPanY = 0;
      container.removeEventListener("wheel", onWheel, true);
      container.removeEventListener("pointerdown", activate);
      container.removeEventListener("focusin", activate);
      container.removeEventListener("pointerleave", deactivate);
      container.removeEventListener("blur", deactivate, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", deactivate);
    };
  }, [map]);
  return null;
}

function createClusterIcon(count: number) {
  if (count === 1) return undefined;
  const cached = clusterIcons.get(count);
  if (cached) return cached;
  const size = count >= 50 ? 50 : count >= 10 ? 44 : 38;
  const icon = L.divIcon({
    className: "map-cluster-wrap",
    html: `<span class="map-cluster" style="width:${size}px;height:${size}px"><span>${count}</span></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
  clusterIcons.set(count, icon);
  return icon;
}

function pinMarkup(category: PlaceCategory, selected: boolean, style: MapPinStyle) {
  const classes = `map-pin map-pin--${style} ${categoryStyles[category]}${selected ? " selected" : ""}`;
  if (style === "medical") {
    return `<span class="${classes}"><span class="map-pin__head"><span class="map-pin__plus"></span></span></span>`;
  }
  return `<span class="${classes}"><span></span></span>`;
}

function createPinIcon(
  category: PlaceCategory,
  selected: boolean,
  offset: [number, number] = [0, 0],
  style: MapPinStyle = "classic",
) {
  const key = `${style}:${category}:${selected}:${offset[0]}:${offset[1]}`;
  const cachedIcon = pinIcons.get(key);
  if (cachedIcon) return cachedIcon;

  const icon = L.divIcon({
    className: "map-pin-wrap",
    html: pinMarkup(category, selected, style),
    iconSize: [30, 38],
    iconAnchor: [15 + offset[0], 34 + offset[1]],
    popupAnchor: [offset[0], -32 + offset[1]],
  });
  pinIcons.set(key, icon);
  return icon;
}

function createUnconfirmedIcon(count: number) {
  const cached = unconfirmedIcons.get(count);
  if (cached) return cached;
  const icon = L.divIcon({
    className: "map-unconfirmed-wrap",
    html: `<span class="map-unconfirmed-bubble">${count} · location unconfirmed</span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
  unconfirmedIcons.set(count, icon);
  return icon;
}

function NamedMarker({
  position,
  icon,
  label,
  eventHandlers,
  children,
}: {
  position: [number, number];
  icon: L.DivIcon;
  label: string;
  eventHandlers: L.LeafletEventHandlerFnMap;
  children?: ReactNode;
}) {
  const markerRef = useRef<L.Marker | null>(null);
  useEffect(() => {
    const element = markerRef.current?.getElement();
    if (!element) return;
    element.setAttribute("role", "button");
    element.setAttribute("aria-label", label);
    element.setAttribute("title", label);
  }, [icon, label]);
  return (
    <Marker
      eventHandlers={eventHandlers}
      icon={icon}
      position={position}
      ref={markerRef}
    >
      {children}
    </Marker>
  );
}

function PlacePopupContent({ place }: { place: HealthcarePlace }) {
  return (
    <>
      <strong>{place.categoryLabel} · {place.distanceKm.toFixed(1)} km</strong>
      <br />
      {place.name}
      <br />
      <small>
        Listed in {place.sources.length} {place.sources.length === 1 ? "source" : "sources"}
      </small>
      <br />
      {place.sources.map((source) => (
        <span key={`${source.sourceId}:${source.recordId}`}>
          <a href={source.url} rel="noreferrer" target="_blank">
            {sourceDescriptor(source.sourceId).name}
          </a>{" "}
        </span>
      ))}
    </>
  );
}

function ClusterMarkers({
  places,
  selectedPlaceKey,
  hoveredPlaceId,
  onSelectPlace,
  onHoverStart,
  onHoverEnd,
  onShowAllPins,
  mapPinStyle,
}: {
  places: HealthcarePlace[];
  selectedPlaceKey: string | null;
  hoveredPlaceId: string | null;
  onSelectPlace: (place: HealthcarePlace) => void;
  onHoverStart: (place: HealthcarePlace) => void;
  onHoverEnd: (place: HealthcarePlace) => void;
  onShowAllPins: () => void;
  mapPinStyle: MapPinStyle;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({
    zoomend() {
      setZoom(map.getZoom());
    },
  });
  const separatedPlace = useMemo(
    () => places.find((place) => placeMatchesSelection(place, selectedPlaceKey)) ?? null,
    [places, selectedPlaceKey],
  );
  const clusters = useMemo(
    () => clusterMapPlaces(places, zoom, { separatedPlace }),
    [places, separatedPlace, zoom],
  );

  function zoomToCluster(cluster: MapCluster) {
    const previousZoom = map.getZoom();
    const nextZoom = nextClusterZoom(cluster.places, previousZoom);
    if (nextZoom === undefined) {
      onShowAllPins();
      return;
    }
    const bounds = L.latLngBounds(
      cluster.places.map((place) => [place.coordinates.lat, place.coordinates.lon] as [number, number]),
    );
    if (!bounds.isValid()) {
      onShowAllPins();
      return;
    }
    map.closePopup();
    if (prefersReducedMotion()) {
      map.setView(bounds.getCenter(), nextZoom, { animate: false });
      return;
    }
    // Glide out to the cluster's spread instead of snapping, matching how a
    // place selected from the results list moves the map.
    map.flyTo(bounds.getCenter(), nextZoom, {
      animate: true,
      duration: 0.6,
      easeLinearity: 0.3,
    });
  }

  return (
    <>
      {clusters.map((cluster) =>
        cluster.count > 1 ? (
          <NamedMarker
            eventHandlers={{
              click: () => zoomToCluster(cluster),
              keydown: (event: L.LeafletKeyboardEvent) => {
                if (event.originalEvent.key === " " || event.originalEvent.key === "Enter") {
                  event.originalEvent.preventDefault();
                  zoomToCluster(cluster);
                }
              },
            }}
            icon={createClusterIcon(cluster.count) ?? L.divIcon({ className: "map-cluster-wrap" })}
            key={cluster.id}
            label={clusterMarkerAccessibleLabel(cluster.count)}
            position={[cluster.coordinates.lat, cluster.coordinates.lon]}
          />
        ) : (
          <NamedMarker
            eventHandlers={{
              click: () => onSelectPlace(cluster.places[0]),
              mouseover: () => onHoverStart(cluster.places[0]),
              mouseout: () => onHoverEnd(cluster.places[0]),
              keydown: (event: L.LeafletKeyboardEvent) => {
                if (event.originalEvent.key === "Enter" || event.originalEvent.key === " ") {
                  event.originalEvent.preventDefault();
                  onSelectPlace(cluster.places[0]);
                }
              },
            }}
            icon={createPinIcon(
              cluster.places[0].category,
              placeMatchesSelection(cluster.places[0], selectedPlaceKey),
              [0, 0],
              mapPinStyle,
            )}
            key={cluster.id}
            label={placeMarkerAccessibleLabel(cluster.places[0])}
            position={[cluster.places[0].coordinates.lat, cluster.places[0].coordinates.lon]}
          >
            <Popup>
              <PlacePopupContent place={cluster.places[0]} />
            </Popup>
            {hoveredPlaceId === cluster.places[0].id && (
              <Tooltip direction="top" offset={[0, -28]} permanent>
                <strong>{cluster.places[0].categoryLabel} · {cluster.places[0].distanceKm.toFixed(1)} km</strong>
                <br />
                {cluster.places[0].name}
              </Tooltip>
            )}
          </NamedMarker>
        ),
      )}
    </>
  );
}

function AllPins({
  places,
  selectedPlaceKey,
  hoveredPlaceId,
  onSelectPlace,
  onHoverStart,
  onHoverEnd,
  mapPinStyle,
}: {
  places: HealthcarePlace[];
  selectedPlaceKey: string | null;
  hoveredPlaceId: string | null;
  onSelectPlace: (place: HealthcarePlace) => void;
  onHoverStart: (place: HealthcarePlace) => void;
  onHoverEnd: (place: HealthcarePlace) => void;
  mapPinStyle: MapPinStyle;
}) {
  const layout = useMemo(() => layoutMapPins(places), [places]);
  return (
    <>
      {layout.map(({ place, offset }) => (
        <NamedMarker
          eventHandlers={{
            click: () => onSelectPlace(place),
            mouseover: () => onHoverStart(place),
            mouseout: () => onHoverEnd(place),
            keydown: (event: L.LeafletKeyboardEvent) => {
              if (event.originalEvent.key === "Enter" || event.originalEvent.key === " ") {
                event.originalEvent.preventDefault();
                onSelectPlace(place);
              }
            },
          }}
          icon={createPinIcon(
            place.category,
            placeMatchesSelection(place, selectedPlaceKey),
            offset,
            mapPinStyle,
          )}
          key={place.id}
          label={placeMarkerAccessibleLabel(place)}
          position={[place.coordinates.lat, place.coordinates.lon]}
        >
          <Popup>
            <PlacePopupContent place={place} />
          </Popup>
          {hoveredPlaceId === place.id && (
            <Tooltip direction="top" offset={[offset[0], -28 + offset[1]]} permanent>
              <strong>{place.categoryLabel} · {place.distanceKm.toFixed(1)} km</strong>
              <br />
              {place.name}
            </Tooltip>
          )}
        </NamedMarker>
      ))}
    </>
  );
}

export type MapMode = "grouped" | "pins";

export type MapCanvasProps = {
  mapPosition: Coordinates;
  selectedLocation: Coordinates | null;
  draftMapLocation: Coordinates | null;
  radiusKm: number;
  places: HealthcarePlace[];
  selectedPlaceKey: string | null;
  mapMode: MapMode;
  mapPinStyle?: MapPinStyle;
  includeApproximate: boolean;
  onMapModeChange: (mode: MapMode) => void;
  onMapZoomChange?: (zoom: number) => void;
  onReady?: () => void;
  onTilesSettled?: () => void;
  onSelectPlace: (place: HealthcarePlace) => void;
  onPickLocation: (coordinates: Coordinates) => void;
  onConfirmLocation: () => void;
  onCancelLocation: () => void;
  recenterInset?: MapInset;
};

export default function MapCanvas({
  mapPosition,
  selectedLocation,
  draftMapLocation,
  radiusKm,
  places,
  selectedPlaceKey,
  mapMode,
  mapPinStyle = "classic",
  includeApproximate,
  onMapModeChange,
  onMapZoomChange,
  onReady,
  onTilesSettled,
  onSelectPlace,
  onPickLocation,
  onConfirmLocation,
  onCancelLocation,
  recenterInset,
}: MapCanvasProps) {
  const [hoveredPlaceId, setHoveredPlaceId] = useState<string | null>(null);
  const [hasInteractedWithMap, setHasInteractedWithMap] = useState(false);
  const [approximateZones, setApproximateZones] = useState<ApproximateZoneIndex | null>(null);
  const [selectedZone, setSelectedZone] = useState<ApproximateZone | null>(null);
  const [selectedFallback, setSelectedFallback] = useState<{
    state: string;
    district: string;
    count: number;
  } | null>(null);
  const [unconfirmedRecords, setUnconfirmedRecords] = useState<UnconfirmedMapRecord[] | null>(null);
  const [unconfirmedLoading, setUnconfirmedLoading] = useState(false);
  // A narrow, tall map strip (phone) starts one zoom step wider so the whole
  // search-radius circle fits between the legend and the sheet.
  const [initialZoom] = useState(() => {
    if (typeof window === "undefined") return 12;
    const narrow = window.matchMedia("(max-width: 860px)").matches;
    return narrow ? 11 : 12;
  });
  const [mapZoom, setMapZoom] = useState(initialZoom);
  const [autoPinsZoom, setAutoPinsZoom] = useState<number | null>(null);
  const [showReturnToSearch, setShowReturnToSearch] = useState(false);
  const mapRef = useRef<L.Map | null>(null);
  const hasShownHoverInfo = useRef(false);
  const hoverTimer = useRef<number | null>(null);
  const hoverIdleTimer = useRef<number | null>(null);
  const canHover = useRef(false);
  const pickGuardUntilRef = useRef(0);
  const pendingPickTimerRef = useRef<number | null>(null);
  const pendingPickCoordinatesRef = useRef<Coordinates | null>(null);

  function cancelPendingPick() {
    if (pendingPickTimerRef.current !== null) {
      window.clearTimeout(pendingPickTimerRef.current);
      pendingPickTimerRef.current = null;
    }
    pendingPickCoordinatesRef.current = null;
  }

  useEffect(
    () => () => {
      if (pendingPickTimerRef.current !== null) {
        window.clearTimeout(pendingPickTimerRef.current);
        pendingPickTimerRef.current = null;
      }
    },
    [],
  );

  function handleMapPick(coordinates: Coordinates, touchLike: boolean) {
    if (performance.now() < pickGuardUntilRef.current) return;
    if (!touchLike) {
      cancelPendingPick();
      onPickLocation(coordinates);
      return;
    }
    cancelPendingPick();
    pendingPickCoordinatesRef.current = coordinates;
    pendingPickTimerRef.current = window.setTimeout(() => {
      pendingPickTimerRef.current = null;
      const next = pendingPickCoordinatesRef.current;
      pendingPickCoordinatesRef.current = null;
      if (next && performance.now() >= pickGuardUntilRef.current) {
        onPickLocation(next);
      }
    }, 380);
  }

  useEffect(() => {
    const mediaQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    const updateHoverCapability = () => {
      canHover.current = mediaQuery.matches;
    };
    updateHoverCapability();
    mediaQuery.addEventListener("change", updateHoverCapability);
    return () => mediaQuery.removeEventListener("change", updateHoverCapability);
  }, []);

  useEffect(
    () => () => {
      if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
      if (hoverIdleTimer.current !== null) window.clearTimeout(hoverIdleTimer.current);
    },
    [],
  );

  useEffect(() => {
    function resetHoverCycle() {
      if (hoverTimer.current !== null) {
        window.clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
      }
      if (hoverIdleTimer.current !== null) {
        window.clearTimeout(hoverIdleTimer.current);
        hoverIdleTimer.current = null;
      }
      hasShownHoverInfo.current = false;
      setHoveredPlaceId(null);
    }

    document.addEventListener("pointerdown", resetHoverCycle, true);
    document.addEventListener("keydown", resetHoverCycle, true);
    document.addEventListener("wheel", resetHoverCycle, { capture: true, passive: true });
    document.addEventListener("touchstart", resetHoverCycle, { capture: true, passive: true });
    document.addEventListener("scroll", resetHoverCycle, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointerdown", resetHoverCycle, true);
      document.removeEventListener("keydown", resetHoverCycle, true);
      document.removeEventListener("wheel", resetHoverCycle, true);
      document.removeEventListener("touchstart", resetHoverCycle, true);
      document.removeEventListener("scroll", resetHoverCycle, true);
    };
  }, []);

  useEffect(() => {
    if (includeApproximate) {
      let cancelled = false;
      loadApproximateZoneIndex(mapPosition, radiusKm)
        .then((result) => {
          if (!cancelled) setApproximateZones(result.index);
        })
        .catch(() => {
          if (!cancelled) setApproximateZones({ zones: [], fallback: [] });
        });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [includeApproximate, mapPosition.lat, mapPosition.lon, radiusKm]);

  useEffect(() => {
    if (mapZoom >= 16 && mapMode === "grouped") {
      setAutoPinsZoom(16);
      onMapModeChange("pins");
    } else if (autoPinsZoom !== null && mapZoom < autoPinsZoom && mapMode === "pins") {
      setAutoPinsZoom(null);
      onMapModeChange("grouped");
    }
  }, [autoPinsZoom, mapMode, mapZoom, onMapModeChange]);

  useEffect(() => {
    if (!includeApproximate) {
      setSelectedZone(null);
      setSelectedFallback(null);
      setUnconfirmedRecords(null);
    }
  }, [includeApproximate]);

  async function openZone(zone: ApproximateZone) {
    setSelectedZone(zone);
    setSelectedFallback(null);
    setUnconfirmedRecords(null);
    setUnconfirmedLoading(true);
    try {
      const records = await loadUnconfirmedDistrictRecords(zone.state, zone.district);
      setUnconfirmedRecords(records.filter((record) => record.pincode === zone.pincode));
    } catch {
      setUnconfirmedRecords([]);
    } finally {
      setUnconfirmedLoading(false);
    }
  }

  async function openFallback(fallback: { state: string; district: string; count: number }) {
    setSelectedFallback(fallback);
    setSelectedZone(null);
    setUnconfirmedRecords(null);
    setUnconfirmedLoading(true);
    try {
      const records = await loadUnconfirmedDistrictRecords(fallback.state, fallback.district);
      setUnconfirmedRecords(records.filter((record) => !record.pincode));
    } catch {
      setUnconfirmedRecords([]);
    } finally {
      setUnconfirmedLoading(false);
    }
  }

  function beginMarkerHover(place: HealthcarePlace) {
    if (!canHover.current) return;
    if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
    if (hoverIdleTimer.current !== null) {
      window.clearTimeout(hoverIdleTimer.current);
      hoverIdleTimer.current = null;
    }
    if (hasShownHoverInfo.current) {
      setHoveredPlaceId(place.id);
      return;
    }

    hoverTimer.current = window.setTimeout(() => {
      hasShownHoverInfo.current = true;
      setHoveredPlaceId(place.id);
      hoverTimer.current = null;
    }, 3000);
  }

  function endMarkerHover(place: HealthcarePlace) {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    setHoveredPlaceId((current) => current === place.id ? null : current);
    if (hasShownHoverInfo.current) {
      if (hoverIdleTimer.current !== null) window.clearTimeout(hoverIdleTimer.current);
      hoverIdleTimer.current = window.setTimeout(() => {
        hasShownHoverInfo.current = false;
        hoverIdleTimer.current = null;
      }, 5000);
    }
  }

  function selectMarker(place: HealthcarePlace) {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    if (hoverIdleTimer.current !== null) {
      window.clearTimeout(hoverIdleTimer.current);
      hoverIdleTimer.current = null;
    }
    hasShownHoverInfo.current = false;
    setHoveredPlaceId(null);
    onSelectPlace(place);
  }

  function returnToSearchPoint() {
    const map = mapRef.current;
    if (!map) return;
    setShowReturnToSearch(false);
    const zoom = map.getZoom();
    const nextCenter = centerForPosition(map, mapPosition, zoom, recenterInset);
    map.setView(nextCenter, zoom, { animate: !prefersReducedMotion() });
  }

  return (
    <>
      <MapContainer
        center={[mapPosition.lat, mapPosition.lon]}
        doubleClickZoom={false}
        fadeAnimation={false}
        ref={mapRef}
        scrollWheelZoom={false}
        zoom={initialZoom}
        minZoom={MIN_MAP_ZOOM}
        zoomControl={false}
        zoomSnap={0}
      >
        {sourceRegistry.osmTiles.status === "approved" && (
          <MapTileLayer
            onSettled={() => onTilesSettled?.()}
            url={sourceRegistry.osmTiles.endpoint}
          />
        )}
        <ZoomControl position="bottomright" />
        <MapLocationPicker onPick={handleMapPick} />
        <MapInteractionWatcher onInteract={() => setHasInteractedWithMap(true)} />
        <TrackpadMapGestures />
        <MapTouchZoomGestures
          controls={{ guardUntilRef: pickGuardUntilRef, cancelPendingPick }}
        />
        <MapAttributionPrefix />
        <MapReady onReady={() => onReady?.()} />
        <MapRecenter inset={recenterInset} minZoom={initialZoom} position={mapPosition} />
        <MapSizeWatcher />
        <MapReturnWatcher
          inset={recenterInset}
          onFarChange={setShowReturnToSearch}
          target={mapPosition}
        />
        <MapZoomWatcher
          onZoomChange={(zoom) => {
            setMapZoom(zoom);
            onMapZoomChange?.(zoom);
          }}
        />
        {selectedLocation && (
          <>
            <Circle
              center={[selectedLocation.lat, selectedLocation.lon]}
              pathOptions={{ color: "#147d6d", fillColor: "#58b8a1", fillOpacity: 0.08, weight: 1 }}
              radius={radiusKm * 1000}
            />
            <CircleMarker
              center={[selectedLocation.lat, selectedLocation.lon]}
              pathOptions={{ color: "#ffffff", fillColor: "#147d6d", fillOpacity: 1, weight: 3 }}
              radius={8}
            >
              <Popup>Selected search location</Popup>
            </CircleMarker>
          </>
        )}
        {draftMapLocation && (
          <CircleMarker
            center={[draftMapLocation.lat, draftMapLocation.lon]}
            pathOptions={{ color: "#ffffff", fillColor: "#c66c3d", fillOpacity: 1, weight: 3 }}
            radius={9}
          >
            <Popup>Confirm this point as your search location</Popup>
          </CircleMarker>
        )}
        {mapMode === "grouped" ? (
          <ClusterMarkers
            hoveredPlaceId={hoveredPlaceId}
            onHoverEnd={endMarkerHover}
            onHoverStart={beginMarkerHover}
            onSelectPlace={selectMarker}
            onShowAllPins={() => {
              setAutoPinsZoom(mapZoom);
              onMapModeChange("pins");
            }}
            mapPinStyle={mapPinStyle}
            places={places}
            selectedPlaceKey={selectedPlaceKey}
          />
        ) : (
          <AllPins
            hoveredPlaceId={hoveredPlaceId}
            mapPinStyle={mapPinStyle}
            onHoverEnd={endMarkerHover}
            onHoverStart={beginMarkerHover}
            onSelectPlace={selectMarker}
            places={places}
            selectedPlaceKey={selectedPlaceKey}
          />
        )}
        {includeApproximate &&
          approximateZones?.zones.map((zone) =>
            zone.geometry.coordinates.map((polygon, polygonIndex) => (
              <Polygon
                eventHandlers={{ click: () => void openZone(zone) }}
                key={`${zone.pincode}:${polygonIndex}`}
                pathOptions={{
                  className: "map-approximate-zone",
                  color: "#a97435",
                  dashArray: "6 6",
                  fillColor: "#f0c27a",
                  fillOpacity: 0.14,
                  weight: 2,
                }}
                positions={polygon.map((ring) =>
                  ring.map(([lon, lat]) => [lat, lon] as [number, number]),
                )}
              >
                <Tooltip sticky>
                  {zone.count} · PIN {zone.pincode} (approximate)
                </Tooltip>
              </Polygon>
            )),
          )}
        {includeApproximate &&
          approximateZones?.fallback.map((fallback) => (
            <NamedMarker
              eventHandlers={{
                click: () => void openFallback(fallback),
                keydown: (event: L.LeafletKeyboardEvent) => {
                  if (event.originalEvent.key === "Enter" || event.originalEvent.key === " ") {
                    event.originalEvent.preventDefault();
                    void openFallback(fallback);
                  }
                },
              }}
              icon={createUnconfirmedIcon(fallback.count)}
              key={`fallback:${fallback.state}:${fallback.district}`}
              label={`${fallback.count} unconfirmed healthcare places in ${fallback.district}, ${fallback.state}. Select to list them.`}
              position={[fallback.coordinates.lat, fallback.coordinates.lon]}
            />
          ))}
      </MapContainer>
      {selectedLocation && showReturnToSearch && (
        <button
          aria-label="Return to search point"
          className="map-return"
          onClick={returnToSearchPoint}
          title="Return to search point"
          type="button"
        >
          <LocateFixed aria-hidden="true" size={17} />
          <span className="map-return__label">Back to search</span>
        </button>
      )}
      <div className="map-key" aria-label="Map legend">
        <span><i className="key-practice" /> Practice</span>
        <span><i className="key-clinic" /> Clinic</span>
        <span><i className="key-hospital" /> Hospital</span>
        <span><i className="key-approximate" /> Approx.<span className="key-zone"> zone</span></span>
      </div>
     {(selectedZone || selectedFallback) && (
        <div
          aria-label={
            selectedZone
              ? `Unconfirmed places near PIN ${selectedZone.pincode}`
              : `Unconfirmed places in ${selectedFallback?.district}`
          }
          className="map-overlay-list map-unconfirmed-list"
          role="dialog"
        >
          <div className="map-overlay-head">
            <strong>
              {selectedZone ? `PIN ${selectedZone.pincode}` : selectedFallback?.district}
            </strong>
            <span>
              {selectedZone
                ? `${selectedZone.district}, ${selectedZone.state} · approximate zone`
                : `${selectedFallback?.state} · approximate location`}
            </span>
            <button
              aria-label="Close unconfirmed place list"
              onClick={() => {
                setSelectedZone(null);
                setSelectedFallback(null);
              }}
              type="button"
            >
              ×
            </button>
          </div>
          {unconfirmedLoading && <p className="map-overlay-status">Loading places…</p>}
          {!unconfirmedLoading && unconfirmedRecords && unconfirmedRecords.length === 0 && (
            <p className="map-overlay-status">
              No individual records could be matched to this approximate zone.
            </p>
          )}
          {!unconfirmedLoading && unconfirmedRecords && unconfirmedRecords.length > 0 && (
            <ul>
              {unconfirmedRecords.map((record) => (
                <li className="map-unconfirmed-record" key={record.id}>
                  <strong>{record.name}</strong>
                  <small>Approximate location: {record.zone}</small>
                  <small>{record.source}{record.detail ? ` · ${record.detail}` : ""}</small>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!selectedLocation && !hasInteractedWithMap && (
        <div className="map-start-hint">
          <span><Crosshair size={18} /></span>
          <strong>Your search starts here</strong>
          <small>Choose a location to explore nearby care</small>
        </div>
      )}
      {draftMapLocation && (
        <div className="map-pick-confirm">
          <div>
            <strong>Use this map point?</strong>
            <span>{draftMapLocation.lat.toFixed(5)}, {draftMapLocation.lon.toFixed(5)}</span>
          </div>
          <button onClick={onConfirmLocation} type="button">Search here</button>
          <button
            aria-label="Cancel map point selection"
            className="map-pick-cancel"
            onClick={onCancelLocation}
            type="button"
          >
            Cancel
          </button>
        </div>
      )}
      {sourceRegistry.osmTiles.status === "approved" && (
        <a
          className="map-attribution-link"
          href={sourceRegistry.osmTiles.attributionUrl}
          rel="noreferrer"
          target="_blank"
        >
          {sourceRegistry.osmTiles.attribution}
        </a>
      )}
    </>
  );
}

