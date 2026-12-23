export type SourceQueryProgress = {
  pending: boolean;
  failed: boolean;
  hasData: boolean;
};

export function sourceSearchQueryKey(
  sourceId: string,
  coordinates: { lat: number; lon: number } | undefined,
  radiusKm: number,
  searchRevision = 0,
): [string, number | null, number | null, number, number] {
  return [
    sourceId,
    coordinates ? Number(coordinates.lat.toFixed(5)) : null,
    coordinates ? Number(coordinates.lon.toFixed(5)) : null,
    radiusKm,
    searchRevision,
  ];
}

export function summarizeSourceProgress(states: SourceQueryProgress[]) {
  const pendingCount = states.filter((state) => state.pending).length;
  const allFailed = states.length > 0 &&
    states.every((state) => state.failed && !state.hasData);

  return {
    pendingCount,
    allFailed,
    canShowEmptyState: states.length > 0 && pendingCount === 0 && !allFailed,
  };
}

export function queryRadiusForSelection(radiusKm: number): number {
  return radiusKm + 1;
}

/** Smooth-scroll unless the user asked the OS/browser for reduced motion. */
export function scrollBehaviorForMotion(prefersReducedMotion: boolean): ScrollBehavior {
  return prefersReducedMotion ? "auto" : "smooth";
}

export function shouldRetrySourceSearch(failureCount: number, error: Error): boolean {
  if (error.name === "AbortError") return false;
  const retryAfterMs =
    "retryAfterMs" in error && typeof error.retryAfterMs === "number"
      ? error.retryAfterMs
      : undefined;
  return failureCount < (retryAfterMs === undefined ? 2 : 1);
}

export function sourceSearchRetryDelay(failureCount: number, error: Error): number {
  if ("retryAfterMs" in error && typeof error.retryAfterMs === "number") {
    return Math.max(1000, error.retryAfterMs);
  }
  return Math.min(1200 * 2 ** failureCount, 4800);
}
