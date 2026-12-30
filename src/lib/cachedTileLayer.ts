import L from "leaflet";

export type TileCoords = { x: number; y: number; z: number };

type TileBounds = { north: number; south: number; east: number; west: number };

type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

function resolveTileCacheBudget(): number {
  if (typeof navigator === "undefined") return 144;
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (connection?.saveData || connection?.effectiveType === "slow-2g") return 96;
  if (typeof deviceMemory === "number" && deviceMemory <= 2) return 96;
  if (typeof deviceMemory === "number" && deviceMemory >= 8) return 192;
  return 144;
}

const MAX_CACHED_TILES = resolveTileCacheBudget();
const cachedTileUrls = new Map<string, string>();
const pendingTileFetches = new Map<string, Promise<string>>();
const TILE_FETCH_TIMEOUT_MS = 20_000;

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

function touchCachedTile(key: string): string | undefined {
  const url = cachedTileUrls.get(key);
  if (!url) return undefined;
  // Refresh recency so the LRU keeps tiles the user is actually viewing.
  cachedTileUrls.delete(key);
  cachedTileUrls.set(key, url);
  return url;
}

export function getCachedTileUrl(key: string): string | undefined {
  return touchCachedTile(key);
}

function storeCachedTileUrl(key: string, url: string) {
  const previous = cachedTileUrls.get(key);
  if (previous === url) {
    touchCachedTile(key);
    return;
  }
  if (previous) URL.revokeObjectURL(previous);
  cachedTileUrls.delete(key);
  cachedTileUrls.set(key, url);
  while (cachedTileUrls.size > MAX_CACHED_TILES) {
    const oldest = cachedTileUrls.keys().next();
    if (oldest.done) break;
    const oldestUrl = cachedTileUrls.get(oldest.value);
    cachedTileUrls.delete(oldest.value);
    if (oldestUrl) {
      // Give any tile currently on screen a beat to finish painting before freeing it.
      globalThis.setTimeout(() => URL.revokeObjectURL(oldestUrl), 1000);
    }
  }
}

function isTilePending(key: string): boolean {
  return pendingTileFetches.has(key);
}

/**
 * Fetches a tile once and keeps its decoded bytes in a small in-memory LRU as
 * an object URL. The OSM tile server responds with `Cache-Control: no-cache`,
 * so without this cache every pan/zoom gesture revalidates tiles over the
 * network, which is painfully slow on poor connections.
 */
export function loadTileObjectUrl(key: string, sourceUrl: string): Promise<string> {
  const cached = touchCachedTile(key);
  if (cached) return Promise.resolve(cached);
  const pending = pendingTileFetches.get(key);
  if (pending) return pending;

  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), TILE_FETCH_TIMEOUT_MS);
  const promise = fetch(sourceUrl, {
    credentials: "omit",
    mode: "cors",
    signal: controller.signal,
  })
    .then((response) => {
      if (!response.ok) throw new Error(`Tile ${key} failed: ${response.status}`);
      return response.blob();
    })
    .then((blob) => {
      const url = URL.createObjectURL(blob);
      storeCachedTileUrl(key, url);
      return url;
    })
    .finally(() => {
      globalThis.clearTimeout(timeout);
      pendingTileFetches.delete(key);
    });
  pendingTileFetches.set(key, promise);
  return promise;
}

/**
 * Returns the closest cached lower-zoom tile so a missing tile can show an
 * instant low-quality placeholder while its full-resolution copy loads.
 */
export function cachedAncestorUrl(coords: TileCoords): string | undefined {
  for (let levels = 1; levels <= 4; levels += 1) {
    if (coords.z - levels < 0) break;
    const ancestor = parentTileCoords(coords, levels);
    const url = touchCachedTile(tileKey(ancestor));
    if (url) return url;
  }
  return undefined;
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
 * Picks a small, centered set of parent-zoom tiles covering the viewport plus
 * one tile of margin. Fetching these as low-resolution placeholders keeps
 * nearby pans/zooms instant without downloading a large off-screen area.
 */
export function selectPrefetchTiles(
  bounds: TileBounds,
  zoom: number,
  limit = 8,
): TileCoords[] {
  if (zoom < 1) return [];
  const world = 2 ** zoom;
  const maxIndex = world - 1;
  const westX = lngToTileX(bounds.west, zoom);
  const eastX = lngToTileX(bounds.east, zoom);
  const northY = latToTileY(bounds.north, zoom);
  const southY = latToTileY(bounds.south, zoom);
  const minX = Math.max(0, Math.min(westX, eastX) - 1);
  const maxX = Math.min(maxIndex, Math.max(westX, eastX) + 1);
  const minY = Math.max(0, Math.min(northY, southY) - 1);
  const maxY = Math.min(maxIndex, Math.max(northY, southY) + 1);
  const centerX = (westX + eastX) / 2;
  const centerY = (northY + southY) / 2;
  const tiles: TileCoords[] = [];
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      tiles.push({ x, y, z: zoom });
    }
  }
  tiles.sort(
    (a, b) =>
      (a.x - centerX) ** 2 +
      (a.y - centerY) ** 2 -
      ((b.x - centerX) ** 2 + (b.y - centerY) ** 2),
  );
  return tiles.slice(0, limit);
}

export class CachedTileLayer extends L.TileLayer {
  private readonly template: string;
  private prefetchTimer: number | null = null;

  constructor(urlTemplate: string, options?: L.TileLayerOptions) {
    super(urlTemplate, options);
    this.template = urlTemplate;
  }

  private urlForCoords(coords: TileCoords): string {
    const subdomains = this.options.subdomains;
    const list = Array.isArray(subdomains)
      ? subdomains
      : typeof subdomains === "string"
        ? subdomains.split("")
        : ["a", "b", "c"];
    const subdomain =
      list[Math.abs(coords.x + coords.y) % Math.max(1, list.length)] ?? "a";
    return L.Util.template(this.template, {
      ...this.options,
      r: L.Browser.retina ? "@2x" : "",
      s: subdomain,
      x: coords.x,
      y: coords.y,
      z: coords.z,
    });
  }

  protected createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const tile = document.createElement("div");
    tile.className = "map-tile";

    const placeholder = cachedAncestorUrl(coords);
    if (placeholder) tile.style.backgroundImage = `url("${placeholder}")`;

    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    img.draggable = false;
    img.className = "map-tile__img";
    tile.appendChild(img);

    const key = tileKey(coords);
    const sourceUrl = this.urlForCoords(coords);
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      done(error, tile);
    };

    const assignSource = (src: string) => {
      img.onload = () => {
        tile.style.backgroundImage = "";
        img.classList.add("is-loaded");
        finish();
      };
      img.onerror = () => {
        finish(new Error(`Tile ${key} failed to load`));
      };
      img.src = src;
    };

    loadTileObjectUrl(key, sourceUrl)
      .then(assignSource)
      .catch(() => {
        // If the CORS fetch is blocked, fall back to a direct image request.
        assignSource(sourceUrl);
      });

    return tile;
  }

  private cancelPrefetch = () => {
    if (this.prefetchTimer !== null) {
      window.clearTimeout(this.prefetchTimer);
      this.prefetchTimer = null;
    }
  };

  private schedulePrefetch = () => {
    this.cancelPrefetch();
    this.prefetchTimer = window.setTimeout(() => {
      this.prefetchTimer = null;
      this.prefetchAroundViewport();
    }, 700);
  };

  private prefetchAroundViewport() {
    const map = this._map;
    if (!map) return;
    if (typeof navigator !== "undefined") {
      if (navigator.onLine === false) return;
      const connection = (navigator as Navigator & { connection?: NetworkInformationLike })
        .connection;
      if (connection?.saveData || connection?.effectiveType === "slow-2g") return;
    }
    if (this.isLoading()) {
      // Never compete with tiles needed for the current view; retry once they settle.
      this.schedulePrefetch();
      return;
    }
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;

    const zoom = Math.round(map.getZoom());
    const prefetchZoom = zoom - 1;
    if (prefetchZoom < 1) return;
    const bounds = map.getBounds();
    const candidates = selectPrefetchTiles(
      {
        east: bounds.getEast(),
        north: bounds.getNorth(),
        south: bounds.getSouth(),
        west: bounds.getWest(),
      },
      prefetchZoom,
      8,
    );
    for (const coords of candidates) {
      const key = tileKey(coords);
      if (getCachedTileUrl(key) || isTilePending(key)) continue;
      void loadTileObjectUrl(key, this.urlForCoords(coords)).catch(() => {});
    }
  }

  onAdd(map: L.Map): this {
    super.onAdd(map);
    map.on("movestart zoomstart", this.cancelPrefetch, this);
    map.on("moveend zoomend", this.schedulePrefetch, this);
    this.schedulePrefetch();
    return this;
  }

  onRemove(map: L.Map): this {
    map.off("movestart zoomstart", this.cancelPrefetch, this);
    map.off("moveend zoomend", this.schedulePrefetch, this);
    this.cancelPrefetch();
    super.onRemove(map);
    return this;
  }
}
