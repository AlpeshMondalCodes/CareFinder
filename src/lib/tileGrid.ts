export type TileCoords = { x: number; y: number; z: number };

export type TileBounds = { north: number; south: number; east: number; west: number };

export type PlaceholderGeometry = {
  backgroundSize: string;
  backgroundPosition: string;
};

export function tileKey(coords: TileCoords): string {
  return `${coords.z}/${coords.x}/${coords.y}`;
}

export function parentTileCoords(coords: TileCoords, levels = 1): TileCoords {
  return {
    x: Math.floor(coords.x / 2 ** levels),
    y: Math.floor(coords.y / 2 ** levels),
    z: coords.z - levels,
  };
}

function clampLatitude(lat: number): number {
  return Math.min(Math.max(lat, -85.05112878), 85.05112878);
}

export function lngToTileX(lon: number, zoom: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** zoom);
}

export function latToTileY(lat: number, zoom: number): number {
  const rad = (clampLatitude(lat) * Math.PI) / 180;
  const value = Math.log(Math.tan(rad) + 1 / Math.cos(rad));
  return Math.floor(((1 - value / Math.PI) / 2) * 2 ** zoom);
}

/**
 * A cached parent tile covers 2^levels tiles across and down. To use only the
 * child's quadrant as a placeholder, scale the parent up by that factor and
 * shift it by the child's position inside the parent.
 */
export function placeholderGeometry(coords: TileCoords, levels: number): PlaceholderGeometry {
  const scale = 2 ** Math.max(1, levels);
  const steps = scale - 1;
  const offset = (value: number) => ((value % scale) + scale) % scale;
  return {
    backgroundSize: `${scale * 100}% ${scale * 100}%`,
    backgroundPosition: `${(offset(coords.x) / steps) * 100}% ${(offset(coords.y) / steps) * 100}%`,
  };
}

function tileRangeForBounds(bounds: TileBounds, zoom: number, margin: number) {
  const world = 2 ** zoom;
  const maxIndex = world - 1;
  const westX = lngToTileX(bounds.west, zoom);
  const eastX = lngToTileX(bounds.east, zoom);
  const northY = latToTileY(bounds.north, zoom);
  const southY = latToTileY(bounds.south, zoom);
  return {
    minX: Math.max(0, Math.min(westX, eastX) - margin),
    maxX: Math.min(maxIndex, Math.max(westX, eastX) + margin),
    minY: Math.max(0, Math.min(northY, southY) - margin),
    maxY: Math.min(maxIndex, Math.max(northY, southY) + margin),
    centerX: (westX + eastX) / 2,
    centerY: (northY + southY) / 2,
  };
}

function collectTiles(
  range: ReturnType<typeof tileRangeForBounds>,
  zoom: number,
  skipInner?: ReturnType<typeof tileRangeForBounds>,
): TileCoords[] {
  const tiles: TileCoords[] = [];
  for (let y = range.minY; y <= range.maxY; y += 1) {
    for (let x = range.minX; x <= range.maxX; x += 1) {
      if (
        skipInner &&
        x >= skipInner.minX &&
        x <= skipInner.maxX &&
        y >= skipInner.minY &&
        y <= skipInner.maxY
      ) {
        continue;
      }
      tiles.push({ x, y, z: zoom });
    }
  }
  tiles.sort(
    (a, b) =>
      (a.x - range.centerX) ** 2 +
      (a.y - range.centerY) ** 2 -
      ((b.x - range.centerX) ** 2 + (b.y - range.centerY) ** 2),
  );
  return tiles;
}

/**
 * Picks parent-zoom tiles covering the viewport first, then a one-tile margin
 * as budget allows. Viewport tiles must win over the margin so a zoom-out
 * never uncovers edges without a cached placeholder.
 */
export function selectPrefetchTiles(
  bounds: TileBounds,
  zoom: number,
  limit = 48,
): TileCoords[] {
  if (zoom < 1 || limit <= 0) return [];
  const visibleRange = tileRangeForBounds(bounds, zoom, 0);
  const visible = collectTiles(visibleRange, zoom);
  if (visible.length >= limit) return visible.slice(0, limit);
  const marginRange = tileRangeForBounds(bounds, zoom, 1);
  const margin = collectTiles(marginRange, zoom, visibleRange);
  return [...visible, ...margin].slice(0, limit);
}
