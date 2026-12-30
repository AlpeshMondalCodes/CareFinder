import L from "leaflet";
import {
  latToTileY,
  lngToTileX,
  parentTileCoords,
  placeholderGeometry,
  selectPrefetchTiles,
  tileKey,
  type PlaceholderGeometry,
  type TileBounds,
  type TileCoords,
} from "./tileGrid";

export {
  latToTileY,
  lngToTileX,
  parentTileCoords,
  placeholderGeometry,
  selectPrefetchTiles,
  tileKey,
  type PlaceholderGeometry,
  type TileBounds,
  type TileCoords,
};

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

export const TILE_CACHE_BUDGET = resolveTileCacheBudget();
const cachedTileUrls = new Map<string, string>();
const pendingTileFetches = new Map<string, Promise<string>>();
const TILE_FETCH_TIMEOUT_MS = 20_000;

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
  while (cachedTileUrls.size > TILE_CACHE_BUDGET) {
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
 * Fetches a tile once and keeps its bytes in a small in-memory LRU as an object
 * URL. The OSM tile server responds with `Cache-Control: no-cache`, so without
 * this cache every pan/zoom gesture revalidates tiles over the network, which
 * is painfully slow on poor connections.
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

export type CachedAncestorPlaceholder = {
  url: string;
  levels: number;
  geometry: PlaceholderGeometry;
};

/**
 * Returns the closest cached lower-zoom tile plus the crop needed to show only
 * the part of that parent which belongs to `coords`.
 */
export function cachedAncestorPlaceholder(
  coords: TileCoords,
): CachedAncestorPlaceholder | undefined {
  for (let levels = 1; levels <= 4; levels += 1) {
    if (coords.z - levels < 0) break;
    const ancestor = parentTileCoords(coords, levels);
    const url = touchCachedTile(tileKey(ancestor));
    if (url) {
      return { url, levels, geometry: placeholderGeometry(coords, levels) };
    }
  }
  return undefined;
}

function applyPlaceholder(tile: HTMLElement, coords: TileCoords) {
  const placeholder = cachedAncestorPlaceholder(coords);
  if (!placeholder) return;
  tile.style.backgroundImage = `url("${placeholder.url}")`;
  tile.style.backgroundSize = placeholder.geometry.backgroundSize;
  tile.style.backgroundPosition = placeholder.geometry.backgroundPosition;
}

function applyFullTile(tile: HTMLElement, url: string) {
  tile.style.backgroundImage = `url("${url}")`;
  tile.style.backgroundSize = "100% 100%";
  tile.style.backgroundPosition = "0% 0%";
  tile.classList.add("is-loaded");
}

type GridLayerInternals = {
  _levels?: Record<number, { el: HTMLElement }>;
  _tileZoom?: number;
  _update(center?: L.LatLng): void;
  _pruneTiles(): void;
};

type AnimatingMap = L.Map & { _animatingZoom?: boolean };

export class CachedTileLayer extends L.TileLayer {
  private readonly template: string;
  private prefetchTimer: number | null = null;

  constructor(urlTemplate: string, options?: L.TileLayerOptions) {
    super(urlTemplate, options);
    this.template = urlTemplate;
  }

  protected _abortLoading(): void {
    // Tile elements here are <div>s, not <img>s, so Leaflet's default check for
    // `img.complete` would treat every old tile as unfinished and remove the
    // entire previous zoom level the moment a zoom starts. Keep those tiles
    // painted through the CSS zoom transition; pruning removes them afterwards.
  }

  protected _pruneTiles(): void {
    const map = this._map as AnimatingMap | undefined;
    if (map?._animatingZoom) return;
    const gridProto = L.GridLayer.prototype as unknown as {
      _pruneTiles(this: L.GridLayer): void;
    };
    gridProto._pruneTiles.call(this);
  }

  _getTiledPixelBounds(center: L.LatLng): L.Bounds {
    const map = this._map as AnimatingMap | undefined;
    const internals = this as unknown as GridLayerInternals;
    if (map?._animatingZoom && internals._tileZoom !== undefined) {
      // Leaflet shrinks the requested bounds while zooming out (it divides by
      // the zoom scale), so only a central strip of the incoming level is
      // created before the transition ends and the viewport edges stay empty.
      // Request the whole viewport at the target zoom instead.
      const pixelCenter = map.project(center, internals._tileZoom).floor();
      const halfSize = map.getSize().divideBy(2);
      return L.bounds(
        pixelCenter.subtract(halfSize),
        pixelCenter.add(halfSize),
      );
    }
    const gridProto = L.GridLayer.prototype as unknown as {
      _getTiledPixelBounds(this: L.GridLayer, center: L.LatLng): L.Bounds;
    };
    return gridProto._getTiledPixelBounds.call(this, center);
  }

  private handleZoomAnim = () => {
    queueMicrotask(() => {
      const map = this._map as AnimatingMap | undefined;
      if (!map?._animatingZoom) return;
      const internals = this as unknown as GridLayerInternals;
      // Some zoom animations start without an update (touch pinch end); make
      // sure the complete incoming level is requested for the viewport.
      internals._update(map.getCenter());
      const levels = internals._levels;
      const tileZoom = internals._tileZoom;
      if (!levels || tileZoom === undefined) return;
      const targetLevel = levels[tileZoom];
      const targetZIndex = Number(targetLevel?.el.style.zIndex) || 0;
      for (const key of Object.keys(levels)) {
        const levelZoom = Number(key);
        if (levelZoom > tileZoom) {
          // On zoom-out keep the sharper previous level above the incoming
          // level so it visibly shrinks over ready tiles at the edges.
          levels[levelZoom].el.style.zIndex = String(
            targetZIndex + (levelZoom - tileZoom),
          );
        }
      }
    });
  };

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
    // A single background-painted div avoids the extra <img> node, opacity
    // transition, and blend layer that Leaflet creates per tile.
    const tile = document.createElement("div");
    tile.className = "map-tile";

    const key = tileKey(coords);
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      done(error, tile);
    };

    const cached = getCachedTileUrl(key);
    if (cached) {
      applyFullTile(tile, cached);
      // The element is inserted into the layer synchronously after createTile
      // returns; finish on the following microtask so Leaflet has registered it.
      queueMicrotask(() => finish());
      return tile;
    }

    applyPlaceholder(tile, coords);

    const sourceUrl = this.urlForCoords(coords);
    let triedDirectFallback = false;
    const preload = (src: string) => {
      const loader = new Image();
      loader.decoding = "async";
      loader.onload = () => {
        loader.onload = null;
        loader.onerror = null;
        applyFullTile(tile, src);
        finish();
      };
      loader.onerror = () => {
        loader.onload = null;
        loader.onerror = null;
        if (!triedDirectFallback && src !== sourceUrl) {
          // A CORS fetch can be blocked while a plain image request still works.
          triedDirectFallback = true;
          preload(sourceUrl);
          return;
        }
        finish(new Error(`Tile ${key} failed to load`));
      };
      loader.src = src;
    };

    loadTileObjectUrl(key, sourceUrl)
      .then((url) => preload(url))
      .catch(() => preload(sourceUrl));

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
    }, 500);
  };

  private prefetchBoundsAtZoom(zoom: number): TileBounds {
    const map = this._map;
    const centerPoint = map.project(map.getCenter(), zoom);
    const half = map.getSize().divideBy(2);
    const northWest = map.unproject(centerPoint.subtract(half), zoom);
    const southEast = map.unproject(centerPoint.add(half), zoom);
    return {
      east: southEast.lng,
      north: northWest.lat,
      south: southEast.lat,
      west: northWest.lng,
    };
  }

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
    // Cover the whole viewport at the zoom-out level, not just the current
    // centre, so zooming out never exposes uncached edges.
    const candidates = selectPrefetchTiles(
      this.prefetchBoundsAtZoom(prefetchZoom),
      prefetchZoom,
      TILE_CACHE_BUDGET >= 144 ? 48 : 32,
    );
    for (const coords of candidates) {
      const key = tileKey(coords);
      if (getCachedTileUrl(key) || isTilePending(key)) continue;
      void loadTileObjectUrl(key, this.urlForCoords(coords)).catch(() => {});
    }
  }

  onAdd(map: L.Map): this {
    super.onAdd(map);
    map.on("zoomanim", this.handleZoomAnim, this);
    map.on("movestart zoomstart", this.cancelPrefetch, this);
    map.on("moveend zoomend", this.schedulePrefetch, this);
    this.schedulePrefetch();
    return this;
  }

  onRemove(map: L.Map): this {
    map.off("zoomanim", this.handleZoomAnim, this);
    map.off("movestart zoomstart", this.cancelPrefetch, this);
    map.off("moveend zoomend", this.schedulePrefetch, this);
    this.cancelPrefetch();
    super.onRemove(map);
    return this;
  }
}
