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
