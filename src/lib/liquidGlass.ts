/**
 * Liquid glass optics for the phone dark-mode glass surfaces.
 *
 * The approach is adapted from the MIT-licensed vue-web-liquid-glass experiment
 * (https://github.com/mkj0kjay/vue-web-liquid-glass): generate per-surface
 * refraction and specular maps, then feed them to SVG feDisplacementMap filters
 * applied through CSS backdrop-filter. No runtime dependency is needed.
 */

export type SurfaceFn = (x: number) => number;

export type CornerRadii = {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
};

export type LiquidGlassOptions = {
  width: number;
  height: number;
  radii: CornerRadii;
  bezelWidth: number;
  glassThickness: number;
  refractiveIndex: number;
  blur: number;
  scaleRatio: number;
  specularOpacity: number;
  specularSaturation: number;
  specularWidth: number;
  specularAngle: number;
  quality: number;
};

export type LiquidGlassAssets = {
  displacementUrl: string;
  specularUrl: string;
  displacementScale: number;
  maxDisplacement: number;
};

/** Convex squircle bezel profile used by the reference glass surface. */
export const CONVEX_SQUIRCLE: SurfaceFn = (x) => Math.pow(1 - Math.pow(1 - x, 4), 1 / 4);

const NEUTRAL_DISPLACEMENT = 0xff008080;
const NEUTRAL_SPECULAR = 0x00000000;

/** Pre-calculate how far a vertical ray bends through the glass bezel. */
export function calculateDisplacementProfile(
  glassThickness: number,
  bezelWidth: number,
  surfaceFn: SurfaceFn = CONVEX_SQUIRCLE,
  refractiveIndex = 1.5,
  samples = 128,
): number[] {
  const eta = 1 / refractiveIndex;

  function refract(normalX: number, normalY: number): [number, number] | null {
    const dot = normalY;
    const k = 1 - eta * eta * (1 - dot * dot);
    if (k < 0) return null;
    const kSqrt = Math.sqrt(k);
    return [
      -(eta * dot + kSqrt) * normalX,
      eta - (eta * dot + kSqrt) * normalY,
    ];
  }

  return Array.from({ length: samples }, (_, index) => {
    const x = index / samples;
    const y = surfaceFn(x);
    const dx = x < 1 ? 0.0001 : -0.0001;
    const derivative = (surfaceFn(x + dx) - y) / dx;
    const magnitude = Math.sqrt(derivative * derivative + 1);
    const normalX = -derivative / magnitude;
    const normalY = -1 / magnitude;
    const refracted = refract(normalX, normalY);
    if (!refracted) return 0;

    const remainingHeight = y * bezelWidth + glassThickness;
    return refracted[0] * (remainingHeight / refracted[1]);
  });
}

type EdgeSample = {
  distance: number;
  normalX: number;
  normalY: number;
};

/**
 * Distance to the nearest rounded-rectangle edge and its outward normal.
 * Handles pill ends, rounded sheets and square corners.
 */
function sampleEdge(
  x: number,
  y: number,
  width: number,
  height: number,
  radii: CornerRadii,
  bezelWidth: number,
): EdgeSample | null {
  const { topLeft, topRight, bottomRight, bottomLeft } = radii;

  if (topLeft > 0 && x < topLeft && y < topLeft) {
    const cx = x - topLeft;
    const cy = y - topLeft;
    const distanceFromCenter = Math.hypot(cx, cy);
    const distance = topLeft - distanceFromCenter;
    if (distance < 0 || distance > bezelWidth) return null;
    const magnitude = distanceFromCenter || 1;
    return { distance, normalX: cx / magnitude, normalY: cy / magnitude };
  }

  if (topRight > 0 && x >= width - topRight && y < topRight) {
    const cx = x - (width - topRight);
    const cy = y - topRight;
    const distanceFromCenter = Math.hypot(cx, cy);
    const distance = topRight - distanceFromCenter;
    if (distance < 0 || distance > bezelWidth) return null;
    const magnitude = distanceFromCenter || 1;
    return { distance, normalX: cx / magnitude, normalY: cy / magnitude };
  }

  if (bottomRight > 0 && x >= width - bottomRight && y >= height - bottomRight) {
    const cx = x - (width - bottomRight);
    const cy = y - (height - bottomRight);
    const distanceFromCenter = Math.hypot(cx, cy);
    const distance = bottomRight - distanceFromCenter;
    if (distance < 0 || distance > bezelWidth) return null;
    const magnitude = distanceFromCenter || 1;
    return { distance, normalX: cx / magnitude, normalY: cy / magnitude };
  }

  if (bottomLeft > 0 && x < bottomLeft && y >= height - bottomLeft) {
    const cx = x - bottomLeft;
    const cy = y - (height - bottomLeft);
    const distanceFromCenter = Math.hypot(cx, cy);
    const distance = bottomLeft - distanceFromCenter;
    if (distance < 0 || distance > bezelWidth) return null;
    const magnitude = distanceFromCenter || 1;
    return { distance, normalX: cx / magnitude, normalY: cy / magnitude };
  }

  const distanceLeft = x;
  const distanceRight = width - 1 - x;
  const distanceTop = y;
  const distanceBottom = height - 1 - y;
  const nearest = Math.min(distanceLeft, distanceRight, distanceTop, distanceBottom);
  if (nearest > bezelWidth) return null;

  if (nearest === distanceLeft) return { distance: distanceLeft, normalX: -1, normalY: 0 };
  if (nearest === distanceRight) return { distance: distanceRight, normalX: 1, normalY: 0 };
  if (nearest === distanceTop) return { distance: distanceTop, normalX: 0, normalY: -1 };
  return { distance: distanceBottom, normalX: 0, normalY: 1 };
}

function createImageData(width: number, height: number, fill: number): ImageData {
  const imageData = new ImageData(width, height);
  new Uint32Array(imageData.data.buffer).fill(fill);
  return imageData;
}

/** R encodes horizontal displacement, G encodes vertical displacement. */
export function calculateDisplacementMap(
  options: Pick<LiquidGlassOptions, "width" | "height" | "radii" | "bezelWidth" | "quality">,
  profile: number[],
): { imageData: ImageData; maxDisplacement: number } {
  const quality = Math.max(0.5, options.quality);
  const bufferWidth = Math.max(1, Math.floor(options.width * quality));
  const bufferHeight = Math.max(1, Math.floor(options.height * quality));
  const bezel = Math.max(1, options.bezelWidth * quality);
  const radii: CornerRadii = {
    topLeft: options.radii.topLeft * quality,
    topRight: options.radii.topRight * quality,
    bottomRight: options.radii.bottomRight * quality,
    bottomLeft: options.radii.bottomLeft * quality,
  };
  const imageData = createImageData(bufferWidth, bufferHeight, NEUTRAL_DISPLACEMENT);
  const maxDisplacement = Math.max(...profile.map((value) => Math.abs(value))) || 1;

  for (let y = 0; y < bufferHeight; y += 1) {
    for (let x = 0; x < bufferWidth; x += 1) {
      const sample = sampleEdge(x, y, bufferWidth, bufferHeight, radii, bezel);
      if (!sample) continue;

      const bezelIndex = Math.min(
        profile.length - 1,
        Math.max(0, Math.floor((sample.distance / bezel) * profile.length)),
      );
      const distance = profile[bezelIndex] ?? 0;
      const normalizedX = (-sample.normalX * distance) / maxDisplacement;
      const normalizedY = (-sample.normalY * distance) / maxDisplacement;
      const index = (y * bufferWidth + x) * 4;
      imageData.data[index] = 128 + normalizedX * 127;
      imageData.data[index + 1] = 128 + normalizedY * 127;
      imageData.data[index + 2] = 0;
      imageData.data[index + 3] = 255;
    }
  }

  return { imageData, maxDisplacement };
}

/** White specular highlight along the light-facing bezel edges. */
export function calculateSpecularMap(
  options: Pick<
    LiquidGlassOptions,
    "width" | "height" | "radii" | "bezelWidth" | "specularWidth" | "specularAngle" | "quality"
  >,
): ImageData {
  const quality = Math.max(0.5, options.quality);
  const bufferWidth = Math.max(1, Math.floor(options.width * quality));
  const bufferHeight = Math.max(1, Math.floor(options.height * quality));
  const bezel = Math.max(1, options.bezelWidth * quality);
  const specularWidth = Math.max(0.5, options.specularWidth * quality);
  const radii: CornerRadii = {
    topLeft: options.radii.topLeft * quality,
    topRight: options.radii.topRight * quality,
    bottomRight: options.radii.bottomRight * quality,
    bottomLeft: options.radii.bottomLeft * quality,
  };
  const imageData = createImageData(bufferWidth, bufferHeight, NEUTRAL_SPECULAR);
  const lightX = Math.cos(options.specularAngle);
  const lightY = Math.sin(options.specularAngle);

  for (let y = 0; y < bufferHeight; y += 1) {
    for (let x = 0; x < bufferWidth; x += 1) {
      const sample = sampleEdge(x, y, bufferWidth, bufferHeight, radii, bezel);
      if (!sample || sample.distance > specularWidth) continue;

      // Outward normal, with the vertical axis flipped to match the reference.
      const facing = Math.abs(sample.normalX * lightX - sample.normalY * lightY);
      const falloff = Math.max(0, 1 - sample.distance / specularWidth);
      const intensity = facing * facing * falloff * falloff;
      const index = (y * bufferWidth + x) * 4;
      imageData.data[index] = 255;
      imageData.data[index + 1] = 255;
      imageData.data[index + 2] = 255;
      imageData.data[index + 3] = Math.round(255 * intensity);
    }
  }

  return imageData;
}

function imageDataToDataUrl(imageData: ImageData): string {
  const canvas = document.createElement("canvas");
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const context = canvas.getContext("2d");
  if (!context) return "";
  context.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}

export function buildLiquidGlassAssets(options: LiquidGlassOptions): LiquidGlassAssets {
  const profile = calculateDisplacementProfile(
    options.glassThickness,
    options.bezelWidth,
    CONVEX_SQUIRCLE,
    options.refractiveIndex,
  );
  const { imageData: displacementMap, maxDisplacement } = calculateDisplacementMap(options, profile);
  const specularMap = calculateSpecularMap(options);

  return {
    displacementUrl: imageDataToDataUrl(displacementMap),
    specularUrl: imageDataToDataUrl(specularMap),
    displacementScale: maxDisplacement * options.scaleRatio,
    maxDisplacement,
  };
}
