import type { Coordinates, HealthcarePlace } from "../places";
import type { SourceId } from "../sourceRegistry.ts";

export type SourceRequest = {
  sourceId: SourceId;
  origin: Coordinates;
  radiusKm: number;
  signal: AbortSignal;
};

export type SourceAdapter = (request: SourceRequest) => Promise<HealthcarePlace[]>;
