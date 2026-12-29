import type { Coordinates, HealthcarePlace } from "./places.ts";

export type MapCluster = {
  id: string;
  places: HealthcarePlace[];
  coordinates: Coordinates;
  count: number;
};

export type ClusterOptions = {
  maxRadiusPx?: number;
  separatedPlace?: HealthcarePlace | null;
};

const DEFAULT_MAX_RADIUS_PX = 58;
/** Centroids can drift closer than the join radius, so enforce a touch-safe gap. */
const MIN_CLUSTER_SEPARATION_PX = 80;

function clampLatitude(lat: number): number {
  return Math.min(Math.max(lat, -85.05112878), 85.05112878);
}

/** Web Mercator world pixel coordinate at an integer zoom level. */
export function projectToWorldPixels(
  coordinates: Coordinates,
  zoom: number,
): { x: number; y: number } {
  const scale = 256 * 2 ** zoom;
  const latRad = (clampLatitude(coordinates.lat) * Math.PI) / 180;
  const sin = Math.sin(latRad);
  return {
    x: ((coordinates.lon + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

/**
 * Groups places whose projected map pixels are close at the current zoom.
 * Every input place appears in exactly one returned cluster, so callers never
 * lose a result while de-cluttering overlapping markers.
 */
export function clusterMapPlaces(
  places: HealthcarePlace[],
  zoom: number,
  options: ClusterOptions = {},
): MapCluster[] {
  const maxRadiusPx = options.maxRadiusPx ?? DEFAULT_MAX_RADIUS_PX;
  const separatedId = options.separatedPlace?.id;
  const separated = separatedId
    ? places.find((place) => place.id === separatedId) ?? null
    : null;
  const grouped: Array<{
    places: HealthcarePlace[];
    x: number;
    y: number;
    lat: number;
    lon: number;
  }> = [];

  for (const place of places) {
    if (separated && place.id === separated.id) continue;
    const pixel = projectToWorldPixels(place.coordinates, zoom);
    let nearest: (typeof grouped)[number] | undefined;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const cluster of grouped) {
      const distance = Math.hypot(pixel.x - cluster.x, pixel.y - cluster.y);
      if (distance <= maxRadiusPx && distance < nearestDistance) {
        nearest = cluster;
        nearestDistance = distance;
      }
    }
    if (nearest) {
      nearest.places.push(place);
      const count = nearest.places.length;
      nearest.x += (pixel.x - nearest.x) / count;
      nearest.y += (pixel.y - nearest.y) / count;
      nearest.lat += (place.coordinates.lat - nearest.lat) / count;
      nearest.lon += (place.coordinates.lon - nearest.lon) / count;
    } else {
      grouped.push({
        places: [place],
        x: pixel.x,
        y: pixel.y,
        lat: place.coordinates.lat,
        lon: place.coordinates.lon,
      });
    }
  }

  // Groups can end up closer than the join radius once their centroids drift.
  // Merge any close pair until every marker has room for a comfortable tap.
  const minSeparationPx = Math.max(maxRadiusPx, MIN_CLUSTER_SEPARATION_PX);
  let mergedClose = true;
  while (mergedClose) {
    mergedClose = false;
    mergeCloseGroups: for (let i = 0; i < grouped.length; i += 1) {
      for (let j = i + 1; j < grouped.length; j += 1) {
        const first = grouped[i];
        const second = grouped[j];
        if (Math.hypot(first.x - second.x, first.y - second.y) >= minSeparationPx) continue;
        const firstCount = first.places.length;
        const secondCount = second.places.length;
        const total = firstCount + secondCount;
        first.x = (first.x * firstCount + second.x * secondCount) / total;
        first.y = (first.y * firstCount + second.y * secondCount) / total;
        first.lat = (first.lat * firstCount + second.lat * secondCount) / total;
        first.lon = (first.lon * firstCount + second.lon * secondCount) / total;
        first.places.push(...second.places);
        grouped.splice(j, 1);
        mergedClose = true;
        break mergeCloseGroups;
      }
    }
  }

  const clusters: MapCluster[] = grouped.map((cluster) => {
    const first = cluster.places[0];
    const count = cluster.places.length;
    return {
      id:
        count === 1
          ? `place:${first.id}`
          : `cluster:${first.id}:${count}:${Math.round(cluster.x)}:${Math.round(cluster.y)}`,
      places: cluster.places,
      coordinates:
        count === 1
          ? first.coordinates
          : { lat: cluster.lat, lon: cluster.lon },
      count,
    };
  });

  if (separated) {
    clusters.push({
      id: `place:${separated.id}`,
      places: [separated],
      coordinates: separated.coordinates,
      count: 1,
    });
  }

  return clusters;
}

export function placeMarkerAccessibleLabel(place: HealthcarePlace): string {
  const distance = `${place.distanceKm.toFixed(1)} km away`;
  const approximate = place.approximate ? ", approximate location" : "";
  return `${place.name}, ${place.categoryLabel}, ${distance}${approximate}`;
}

export function clusterMarkerAccessibleLabel(count: number): string {
  return `${count} healthcare places in this area. Select to zoom in.`;
}

/**
 * Decides what a cluster tap should do. If even the maximum zoom leaves the
 * places in one group, zooming again would be a no-op, so the caller switches
 * to individual pins instead.
 */
export function clusterTapAction(
  places: HealthcarePlace[],
  currentZoom: number,
  maxZoom = 16,
): "zoom" | "all-pins" {
  if (places.length <= 1) return "all-pins";
  if (currentZoom >= maxZoom) return "all-pins";
  return nextClusterZoom(places, currentZoom, maxZoom) === undefined ? "all-pins" : "zoom";
}

/** First zoom level above `currentZoom` that splits this group, if any. */
export function nextClusterZoom(
  places: HealthcarePlace[],
  currentZoom: number,
  maxZoom = 16,
): number | undefined {
  // Fractional zoom is allowed for smooth gestures; test the next whole levels.
  for (let zoom = Math.floor(currentZoom) + 1; zoom <= maxZoom; zoom += 1) {
    if (clusterMapPlaces(places, zoom).length > 1) return zoom;
  }
  return undefined;
}

export type MapPinLayout = {
  place: HealthcarePlace;
  offset: [number, number];
};

/**
 * Lays out every place as an individual pin. Places that share a coordinate
 * get distinct pixel offsets on a small circle so each is selectable instead
 * of being covered by the next marker.
 */
export function layoutMapPins(places: HealthcarePlace[]): MapPinLayout[] {
  const groups = new Map<string, HealthcarePlace[]>();
  for (const place of places) {
    const key = `${place.coordinates.lat.toFixed(5)}:${place.coordinates.lon.toFixed(5)}`;
    const group = groups.get(key) ?? [];
    group.push(place);
    groups.set(key, group);
  }
  return places.map((place) => {
    const key = `${place.coordinates.lat.toFixed(5)}:${place.coordinates.lon.toFixed(5)}`;
    const group = groups.get(key) ?? [place];
    const index = group.findIndex((item) => item.id === place.id);
    if (group.length === 1) return { place, offset: [0, 0] };
    const radius = group.length <= 6 ? 18 : group.length <= 12 ? 26 : 34;
    const angle = (2 * Math.PI * index) / group.length - Math.PI / 2;
    return {
      place,
      offset: [Math.round(Math.cos(angle) * radius), Math.round(Math.sin(angle) * radius)],
    };
  });
}
