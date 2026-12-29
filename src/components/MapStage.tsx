import { lazy, Suspense, useEffect, useState } from "react";
import type { HealthcarePlace } from "../lib/places";
import type { MapInset } from "../lib/careTypes";
import { useCare } from "./CareContext";

const MapCanvas = lazy(() => import("./MapCanvas"));

type MapStageProps = {
  onSelectPlace: (place: HealthcarePlace) => void;
  highlightPlaceKey?: string | null;
  recenterInset?: MapInset;
};

export default function MapStage({
  onSelectPlace,
  highlightPlaceKey,
  recenterInset,
}: MapStageProps) {
  const c = useCare();
  const [shouldLoad, setShouldLoad] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [tilesSettled, setTilesSettled] = useState(false);
  const [skeletonMounted, setSkeletonMounted] = useState(true);
  const [skeletonFading, setSkeletonFading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setShouldLoad(true), 420);
    return () => window.clearTimeout(timer);
  }, []);

  // Never leave the map looking blank or half-painted on a slow tile
  // connection: the designed skeleton stays fully opaque until the first tiles
  // settle (with a hard ceiling so the map is always reachable), then fades
  // straight into the complete map in one handoff.
  useEffect(() => {
    if (!shouldLoad) return;
    const timer = window.setTimeout(() => setTilesSettled(true), 3200);
    return () => window.clearTimeout(timer);
  }, [shouldLoad]);

  useEffect(() => {
    if (!mapReady || !tilesSettled) return;
    setSkeletonFading(true);
    const timer = window.setTimeout(() => setSkeletonMounted(false), 200);
    return () => window.clearTimeout(timer);
  }, [mapReady, tilesSettled]);

  return (
    <div className="map-wrap">
      {skeletonMounted && (
        <div
          aria-live="polite"
          className={`map-skeleton${skeletonFading ? " is-fading" : ""}`}
          role="status"
        >
          <span aria-hidden="true" className="map-skeleton__grid" />
          <span className="map-skeleton__label">Loading map…</span>
        </div>
      )}
      {shouldLoad && (
        <Suspense fallback={null}>
          <MapCanvas
            draftMapLocation={c.draftMapLocation}
            includeApproximate={c.includeApproximate}
            mapMode={c.mapMode}
            mapPinStyle={c.mapPinStyle}
            mapPosition={c.selectedPlace?.coordinates ?? c.mapPosition}
            onCancelLocation={c.cancelMapLocation}
            onConfirmLocation={c.confirmMapLocation}
            onMapModeChange={c.setMapMode}
            onMapZoomChange={c.setMapZoom}
            onPickLocation={c.pickMapLocation}
            onReady={() => setMapReady(true)}
            onSelectPlace={onSelectPlace}
            onTilesSettled={() => setTilesSettled(true)}
            places={c.filteredPlaces}
            radiusKm={c.radiusKm}
            recenterInset={recenterInset}
            selectedLocation={c.selectedLocation?.coordinates ?? null}
            selectedPlaceKey={highlightPlaceKey ?? c.selectedPlaceKey}
          />
        </Suspense>
      )}
    </div>
  );
}
