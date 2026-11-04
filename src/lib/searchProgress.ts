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

export function expandQueryRadius(currentRadiusKm: number, requestedRadiusKm: number): number {
  return Math.max(currentRadiusKm, requestedRadiusKm);
}

export function shouldRetrySourceSearch(failureCount: number, errorMessage: string): boolean {
  return (
    failureCount < 1 &&
    !errorMessage.startsWith("The public map-data service is busy.")
  );
}

export type RadiusSuggestion = {
  radiusKm: number;
  currentCount: number;
  suggestedCount: number;
};

export function recommendSearchRadius(
  distancesKm: number[],
  currentRadiusKm: number,
  availableRadiusKm: number,
): RadiusSuggestion | null {
  if (availableRadiusKm <= currentRadiusKm) return null;

  const currentCount = distancesKm.filter((distance) => distance <= currentRadiusKm).length;
  const minimumGain = Math.max(5, Math.ceil(currentCount * 0.25));
  let best: RadiusSuggestion | null = null;
  let bestYieldPerKm = 0;

  for (let radiusKm = Math.floor(currentRadiusKm) + 1; radiusKm <= availableRadiusKm; radiusKm += 1) {
    const suggestedCount = distancesKm.filter((distance) => distance <= radiusKm).length;
    const gain = suggestedCount - currentCount;
    if (gain < minimumGain) continue;

    const yieldPerKm = gain / (radiusKm - currentRadiusKm);
    if (
      yieldPerKm > bestYieldPerKm ||
      (yieldPerKm === bestYieldPerKm && (!best || radiusKm < best.radiusKm))
    ) {
      bestYieldPerKm = yieldPerKm;
      best = { radiusKm, currentCount, suggestedCount };
    }
  }

  return best;
}
