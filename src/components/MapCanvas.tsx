import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import { Crosshair } from "lucide-react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  Popup,
  TileLayer,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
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

const categoryStyles: Record<PlaceCategory, string> = {
  practice: "practice",
  clinic: "clinic",
  hospital: "hospital",
  other: "other",
};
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

function MapChrome({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setTarget(document.getElementById("map-toolbar"));
  }, []);
  return target ? createPortal(children, target) : null;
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

function MapRecenter({ position }: { position: Coordinates }) {
  const map = useMap();
  const previousPosition = useRef(position);
  useEffect(() => {
    if (
      previousPosition.current.lat === position.lat &&
      previousPosition.current.lon === position.lon
    ) {
      return;
    }
    previousPosition.current = position;
    map.setView([position.lat, position.lon], Math.max(map.getZoom(), 12));
  }, [map, position.lat, position.lon]);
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
  onPick: (coordinates: Coordinates) => void;
}) {
  useMapEvents({
    click(event) {
      onPick({ lat: event.latlng.lat, lon: event.latlng.lng });
    },
  });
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
    let pinchActive = false;
    let pinchTimeout = 0;

    function activate() {
      active = true;
    }

    function deactivate() {
      active = false;
    }

    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        if (!pinchActive) {
          const rect = container.getBoundingClientRect();
          const point = L.point(event.clientX - rect.left, event.clientY - rect.top);
          map.setZoomAround(point, map.getZoom() + (event.deltaY < 0 ? 1 : -1));
          pinchActive = true;
        }
        window.clearTimeout(pinchTimeout);
        pinchTimeout = window.setTimeout(() => {
          pinchActive = false;
        }, 280);
        return;
      }

      if (!active) return;
      event.preventDefault();
      event.stopPropagation();
      const isTrackpad =
        event.deltaX !== 0 ||
        (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL && Math.abs(event.deltaY) < 60);
      if (isTrackpad) {
        map.panBy([-event.deltaX, -event.deltaY], { animate: false });
      } else {
        const rect = container.getBoundingClientRect();
        const point = L.point(event.clientX - rect.left, event.clientY - rect.top);
        map.setZoomAround(point, map.getZoom() + (event.deltaY < 0 ? 1 : -1));
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") deactivate();
    }

    container.addEventListener("wheel", onWheel, { passive: false, capture: true });
    container.addEventListener("pointerdown", activate);
    container.addEventListener("focusin", activate);
    container.addEventListener("pointerleave", deactivate);
    container.addEventListener("blur", deactivate, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", deactivate);
    return () => {
      container.removeEventListener("wheel", onWheel, true);
      container.removeEventListener("pointerdown", activate);
      container.removeEventListener("focusin", activate);
      container.removeEventListener("pointerleave", deactivate);
      container.removeEventListener("blur", deactivate, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", deactivate);
      window.clearTimeout(pinchTimeout);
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

function createPinIcon(
  category: PlaceCategory,
  selected: boolean,
  offset: [number, number] = [0, 0],
) {
  const key = `${category}:${selected}:${offset[0]}:${offset[1]}`;
  const cachedIcon = pinIcons.get(key);
  if (cachedIcon) return cachedIcon;

  const icon = L.divIcon({
    className: "map-pin-wrap",
    html: `<span class="map-pin ${categoryStyles[category]}${selected ? " selected" : ""}"><span></span></span>`,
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
}: {
  places: HealthcarePlace[];
  selectedPlaceKey: string | null;
  hoveredPlaceId: string | null;
  onSelectPlace: (place: HealthcarePlace) => void;
  onHoverStart: (place: HealthcarePlace) => void;
  onHoverEnd: (place: HealthcarePlace) => void;
  onShowAllPins: () => void;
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
    map.setView(bounds.getCenter(), nextZoom, { animate: false });
    if (map.getZoom() === previousZoom) {
      onShowAllPins();
      return;
    }
    map.closePopup();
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
}: {
  places: HealthcarePlace[];
  selectedPlaceKey: string | null;
  hoveredPlaceId: string | null;
  onSelectPlace: (place: HealthcarePlace) => void;
  onHoverStart: (place: HealthcarePlace) => void;
  onHoverEnd: (place: HealthcarePlace) => void;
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
          icon={createPinIcon(place.category, placeMatchesSelection(place, selectedPlaceKey), offset)}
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

export type MapCanvasProps = {
  mapPosition: Coordinates;
  selectedLocation: Coordinates | null;
  draftMapLocation: Coordinates | null;
  radiusKm: number;
  places: HealthcarePlace[];
  selectedPlaceKey: string | null;
  onReady?: () => void;
  onSelectPlace: (place: HealthcarePlace) => void;
  onPickLocation: (coordinates: Coordinates) => void;
  onConfirmLocation: () => void;
  onCancelLocation: () => void;
};

export default function MapCanvas({
  mapPosition,
  selectedLocation,
  draftMapLocation,
  radiusKm,
  places,
  selectedPlaceKey,
  onReady,
  onSelectPlace,
  onPickLocation,
  onConfirmLocation,
  onCancelLocation,
}: MapCanvasProps) {
  const [hoveredPlaceId, setHoveredPlaceId] = useState<string | null>(null);
  const [hasInteractedWithMap, setHasInteractedWithMap] = useState(false);
  const [mapMode, setMapMode] = useState<"grouped" | "pins">("grouped");
  const [includeApproximate, setIncludeApproximate] = useState(false);
  const [approximateZones, setApproximateZones] = useState<ApproximateZoneIndex | null>(null);
  const [selectedZone, setSelectedZone] = useState<ApproximateZone | null>(null);
  const [selectedFallback, setSelectedFallback] = useState<{
    state: string;
    district: string;
    count: number;
  } | null>(null);
  const [unconfirmedRecords, setUnconfirmedRecords] = useState<UnconfirmedMapRecord[] | null>(null);
  const [unconfirmedLoading, setUnconfirmedLoading] = useState(false);
  const [mapZoom, setMapZoom] = useState(12);
  const [autoPinsZoom, setAutoPinsZoom] = useState<number | null>(null);
  const hasShownHoverInfo = useRef(false);
  const hoverTimer = useRef<number | null>(null);
  const hoverIdleTimer = useRef<number | null>(null);
  const canHover = useRef(false);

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
      setMapMode("pins");
    } else if (autoPinsZoom !== null && mapZoom < autoPinsZoom && mapMode === "pins") {
      setAutoPinsZoom(null);
      setMapMode("grouped");
    }
  }, [autoPinsZoom, mapMode, mapZoom]);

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

  return (
    <>
      <MapContainer
        center={[mapPosition.lat, mapPosition.lon]}
        scrollWheelZoom={false}
        zoom={12}
        zoomControl={false}
      >
        {sourceRegistry.osmTiles.status === "approved" && (
          <TileLayer
            attribution={sourceRegistry.osmTiles.mapAttribution}
            url={sourceRegistry.osmTiles.endpoint}
          />
        )}
        <ZoomControl position="bottomright" />
        <MapLocationPicker onPick={onPickLocation} />
        <MapInteractionWatcher onInteract={() => setHasInteractedWithMap(true)} />
        <TrackpadMapGestures />
        <MapReady onReady={() => onReady?.()} />
        <MapRecenter position={mapPosition} />
        <MapSizeWatcher />
        <MapZoomWatcher onZoomChange={setMapZoom} />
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
              setMapMode("pins");
            }}
            places={places}
            selectedPlaceKey={selectedPlaceKey}
          />
        ) : (
          <AllPins
            hoveredPlaceId={hoveredPlaceId}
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
      <MapChrome>
        <div className="map-key">
          <span><i className="key-practice" /> Practice</span>
          <span><i className="key-clinic" /> Clinic</span>
          <span><i className="key-hospital" /> Hospital</span>
        </div>
      <div className="map-modes">
        <div aria-label="Map pin display" className="map-mode-switch" role="group">
          <button
            aria-pressed={mapMode === "grouped"}
            className={mapMode === "grouped" ? "selected" : ""}
            disabled={mapZoom >= 16}
            onClick={() => {
              setAutoPinsZoom(null);
              setMapMode("grouped");
            }}
            type="button"
          >
            Grouped
          </button>
          <button
            aria-pressed={mapMode === "pins"}
            className={mapMode === "pins" ? "selected" : ""}
            onClick={() => {
              setAutoPinsZoom(null);
              setMapMode("pins");
            }}
            type="button"
          >
            All pins
          </button>
        </div>
        <label className="map-approximate-toggle">
          <input
            checked={includeApproximate}
            onChange={(event) => {
              setIncludeApproximate(event.target.checked);
              if (!event.target.checked) {
                setSelectedZone(null);
                setSelectedFallback(null);
                setUnconfirmedRecords(null);
              }
            }}
            type="checkbox"
          />
          Include approximate
        </label>
        {includeApproximate && !approximateZones && (
          <span className="map-approximate-note">Checking nearby zones…</span>
        )}
        {includeApproximate &&
          approximateZones &&
          approximateZones.zones.length === 0 &&
          approximateZones.fallback.length === 0 && (
            <span className="map-approximate-note">No unconfirmed records nearby</span>
          )}
      </div>
      </MapChrome>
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

