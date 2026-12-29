import { useEffect, useRef } from "react";
import {
  buildLiquidGlassAssets,
  type CornerRadii,
  type LiquidGlassOptions,
} from "../lib/liquidGlass";

const TARGET_SELECTOR = [
  ".cf-phone-top .cf-brand--pill",
  ".cf-phone-top .cf-icon-button",
  ".cf-mobile-search .cf-search-pill",
  ".cf-chips--mobile .filter-chip:not(.cf-glass-primary)",
  ".cf-panel",
  ".cf-map-fab",
  ".map-wrap .leaflet-control-zoom",
  ".map-attribution-link",
].join(",");

type GlassKind = "sheet" | "pill" | "chip" | "zoom" | "attribution";

type GlassPreset = {
  bezelWidth: number;
  glassThickness: number;
  scaleRatio: number;
  blur: number;
  specularOpacity: number;
  specularSaturation: number;
  specularWidth: number;
  quality: number;
};

type Target = {
  element: HTMLElement;
  filterId: string | null;
};

const PRESETS: Record<GlassKind, GlassPreset> = {
  sheet: {
    bezelWidth: 22,
    glassThickness: 150,
    scaleRatio: 0.075,
    blur: 10,
    specularOpacity: 0.62,
    specularSaturation: 1.32,
    specularWidth: 16,
    quality: 0.8,
  },
  pill: {
    bezelWidth: 9,
    glassThickness: 80,
    scaleRatio: 0.16,
    blur: 4.5,
    specularOpacity: 0.7,
    specularSaturation: 1.38,
    specularWidth: 8,
    quality: 1.35,
  },
  chip: {
    bezelWidth: 7,
    glassThickness: 60,
    scaleRatio: 0.15,
    blur: 3,
    specularOpacity: 0.66,
    specularSaturation: 1.32,
    specularWidth: 6,
    quality: 1.25,
  },
  zoom: {
    bezelWidth: 8,
    glassThickness: 70,
    scaleRatio: 0.15,
    blur: 4,
    specularOpacity: 0.62,
    specularSaturation: 1.3,
    specularWidth: 7,
    quality: 1.2,
  },
  attribution: {
    bezelWidth: 5,
    glassThickness: 44,
    scaleRatio: 0.12,
    blur: 2.5,
    specularOpacity: 0.55,
    specularSaturation: 1.25,
    specularWidth: 5,
    quality: 1.2,
  },
};

const DEFAULT_LIGHT = { xRatio: 0.2, yRatio: 0.02 };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function readRadius(value: string, limit: number) {
  const radius = Number.parseFloat(value);
  if (!Number.isFinite(radius)) return 0;
  return Math.min(limit, Math.max(0, radius));
}

function kindForElement(element: HTMLElement): GlassKind {
  if (element.classList.contains("cf-panel")) return "sheet";
  if (element.classList.contains("leaflet-control-zoom")) return "zoom";
  if (element.classList.contains("map-attribution-link")) return "attribution";
  if (
    element.classList.contains("cf-brand--pill") ||
    element.classList.contains("cf-icon-button") ||
    element.classList.contains("cf-search-pill") ||
    element.classList.contains("cf-map-fab")
  ) {
    return "pill";
  }
  return "chip";
}

function supportsBackdropFilter() {
  return (
    typeof CSS !== "undefined" &&
    (CSS.supports("backdrop-filter", "blur(1px)") ||
      CSS.supports("-webkit-backdrop-filter", "blur(1px)"))
  );
}

/**
 * Chromium can run an SVG filter (feImage + feDisplacementMap) as a
 * backdrop-filter. WebKit/Firefox fall back to tuned CSS blur glass so the
 * interface never loses its translucent depth.
 */
function supportsBackdropRefraction() {
  if (!supportsBackdropFilter() || typeof CSS === "undefined") return false;
  const userAgent = navigator.userAgent;
  const isChromium =
    /(?:Chrome|Chromium|Edg|OPR)\//.test(userAgent) && !/Firefox\//.test(userAgent);
  if (!isChromium) return false;
  return CSS.supports("backdrop-filter", "url(#cf-liquid-probe)");
}

function buildFilterMarkup(
  id: string,
  width: number,
  height: number,
  preset: GlassPreset,
  assets: ReturnType<typeof buildLiquidGlassAssets>,
) {
  return [
    `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" color-interpolation-filters="sRGB">`,
    `<feGaussianBlur in="SourceGraphic" stdDeviation="${preset.blur}" result="blurred_source"/>`,
    `<feImage href="${assets.displacementUrl}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="displacement_map"/>`,
    `<feDisplacementMap in="blurred_source" in2="displacement_map" scale="${assets.displacementScale.toFixed(2)}" xChannelSelector="R" yChannelSelector="G" result="displaced"/>`,
    `<feColorMatrix in="displaced" type="saturate" values="${preset.specularSaturation}" result="displaced_saturated"/>`,
    `<feImage href="${assets.specularUrl}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="specular_layer"/>`,
    `<feComponentTransfer in="specular_layer" result="specular_faded"><feFuncA type="linear" slope="${preset.specularOpacity}"/></feComponentTransfer>`,
    `<feBlend in="specular_faded" in2="displaced_saturated" mode="screen"/>`,
    "</filter>",
  ].join("");
}

type EngineProps = {
  active: boolean;
};

/**
 * Adds physical refraction, edge specular highlights and a pointer/tilt-driven
 * light source to the phone dark-mode floating glass surfaces. Result cards
 * stay opaque and map tiles keep their own GPU transform path.
 */
export default function LiquidGlassEngine({ active }: EngineProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active) return undefined;

    const hostCandidate = hostRef.current;
    const appCandidate = hostCandidate?.closest<HTMLElement>(".cf-app");
    if (!hostCandidate || !appCandidate) return undefined;
    const host: HTMLElement = hostCandidate;
    const app: HTMLElement = appCandidate;

    const phoneQuery = window.matchMedia("(max-width: 760px)");
    const transparencyQuery = window.matchMedia("(prefers-reduced-transparency: reduce)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    let running = false;
    let mode: "refract" | "css" | "off" = "off";
    let targets: Target[] = [];
    let cache = new Map<string, string>();
    let defs: string[] = [];
    let defsDirty = false;
    let filterSequence = 0;
    let refreshTimer = 0;
    let lightFrame = 0;
    let pendingLight: { x: number; y: number } | null = null;
    let lastLight = {
      x: window.innerWidth * DEFAULT_LIGHT.xRatio,
      y: window.innerHeight * DEFAULT_LIGHT.yRatio,
    };
    let mapDragging = false;
    let resizeObserver: ResizeObserver | null = null;
    let observedTargets = new Set<HTMLElement>();
    let mutationObserver: MutationObserver | null = null;

    function paintHost() {
      if (!defsDirty) return;
      host.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" color-interpolation-filters="sRGB" aria-hidden="true" focusable="false"><defs>${defs.join("")}</defs></svg>`;
      defsDirty = false;
    }

    function applyLight(point: { x: number; y: number }) {
      for (const target of targets) {
        const rect = target.element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const localX = clamp(((point.x - rect.left) / rect.width) * 100, -22, 122);
        const localY = clamp(((point.y - rect.top) / rect.height) * 100, -26, 126);
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const angle = (Math.atan2(point.y - centerY, point.x - centerX) * 180) / Math.PI;
        target.element.style.setProperty("--cf-light-x", `${localX.toFixed(1)}%`);
        target.element.style.setProperty("--cf-light-y", `${localY.toFixed(1)}%`);
        target.element.style.setProperty("--cf-light-angle", `${angle.toFixed(1)}deg`);
      }
    }

    function queueLight(point: { x: number; y: number }) {
      pendingLight = point;
      if (lightFrame) return;
      lightFrame = window.requestAnimationFrame(() => {
        lightFrame = 0;
        if (!pendingLight) return;
        lastLight = pendingLight;
        pendingLight = null;
        applyLight(lastLight);
      });
    }

    function handlePointerMove(event: PointerEvent) {
      if (mapDragging) return;
      queueLight({ x: event.clientX, y: event.clientY });
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest(".leaflet-container")) {
        mapDragging = true;
      }
      queueLight({ x: event.clientX, y: event.clientY });
    }

    function handlePointerUp() {
      mapDragging = false;
    }

    function handleDeviceOrientation(event: DeviceOrientationEvent) {
      if (event.gamma === null && event.beta === null) return;
      const gamma = clamp(event.gamma ?? 0, -45, 45);
      const beta = clamp((event.beta ?? 40) - 40, -45, 45);
      queueLight({
        x: window.innerWidth * (0.5 + gamma / 90),
        y: window.innerHeight * (0.5 - beta / 90),
      });
    }

    function attachLightListeners() {
      if (motionQuery.matches) return;
      window.addEventListener("pointermove", handlePointerMove, { passive: true });
      window.addEventListener("pointerdown", handlePointerDown, { passive: true });
      window.addEventListener("pointerup", handlePointerUp, { passive: true });
      window.addEventListener("pointercancel", handlePointerUp, { passive: true });
      window.addEventListener("deviceorientation", handleDeviceOrientation, {
        passive: true,
      });
    }

    function detachLightListeners() {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      window.removeEventListener("deviceorientation", handleDeviceOrientation);
      if (lightFrame) {
        window.cancelAnimationFrame(lightFrame);
        lightFrame = 0;
      }
      pendingLight = null;
    }

    function clearTargetStyles() {
      for (const target of targets) {
        target.element.removeAttribute("data-cf-liquid-target");
        target.element.style.removeProperty("--cf-liquid-filter");
        target.element.style.removeProperty("--cf-light-x");
        target.element.style.removeProperty("--cf-light-y");
        target.element.style.removeProperty("--cf-light-angle");
      }
    }

    function removeTargetStyles(element: HTMLElement) {
      element.removeAttribute("data-cf-liquid-target");
      element.style.removeProperty("--cf-liquid-filter");
      element.style.removeProperty("--cf-light-x");
      element.style.removeProperty("--cf-light-y");
      element.style.removeProperty("--cf-light-angle");
    }

    function ensureFilter(
      kind: GlassKind,
      width: number,
      height: number,
      radii: CornerRadii,
      quality: number,
    ) {
      const preset = PRESETS[kind];
      const cacheKey = [
        kind,
        width,
        height,
        radii.topLeft,
        radii.topRight,
        radii.bottomRight,
        radii.bottomLeft,
        quality,
      ].join("|");
      const cached = cache.get(cacheKey);
      if (cached) return cached;

      const options: LiquidGlassOptions = {
        width,
        height,
        radii,
        bezelWidth: Math.min(preset.bezelWidth, width / 3, height / 2.4),
        glassThickness: preset.glassThickness,
        refractiveIndex: 1.48,
        blur: preset.blur,
        scaleRatio: preset.scaleRatio,
        specularOpacity: preset.specularOpacity,
        specularSaturation: preset.specularSaturation,
        specularWidth: preset.specularWidth,
        specularAngle: Math.PI / 3,
        quality,
      };
      const assets = buildLiquidGlassAssets(options);
      if (!assets.displacementUrl || !assets.specularUrl) return null;
      filterSequence += 1;
      const id = `cf-liquid-${filterSequence}`;
      defs.push(buildFilterMarkup(id, width, height, preset, assets));
      defsDirty = true;
      cache.set(cacheKey, id);
      return id;
    }

    function refreshTargets() {
      if (!running) return;
      if (!phoneQuery.matches || transparencyQuery.matches) {
        clearTargetStyles();
        targets = [];
        return;
      }

      const elements = Array.from(app.querySelectorAll<HTMLElement>(TARGET_SELECTOR));
      const nextTargets: Target[] = [];
      const activeElements = new Set<HTMLElement>();
      const deviceRatio = Math.min(window.devicePixelRatio || 1, 1.5);

      for (const element of elements) {
        if (!element.isConnected) continue;
        const style = window.getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const rect = element.getBoundingClientRect();
        if (rect.width < 8 || rect.height < 8) continue;

        activeElements.add(element);
        let filterId: string | null = null;

        if (mode === "refract") {
          const width = Math.round(rect.width);
          const height = Math.round(rect.height);
          const limit = Math.min(width, height) / 2;
          const kind = kindForElement(element);
          const radii: CornerRadii = {
            topLeft: readRadius(style.borderTopLeftRadius, limit),
            topRight: readRadius(style.borderTopRightRadius, limit),
            bottomRight: readRadius(style.borderBottomRightRadius, limit),
            bottomLeft: readRadius(style.borderBottomLeftRadius, limit),
          };
          const quality =
            kind === "sheet"
              ? PRESETS.sheet.quality
              : Math.min(PRESETS[kind].quality, Math.max(1, deviceRatio));
          filterId = ensureFilter(kind, width, height, radii, quality);
          if (filterId) {
            element.style.setProperty("--cf-liquid-filter", `url(#${filterId})`);
          }
        }

        element.dataset.cfLiquidTarget = mode === "refract" && filterId ? "refract" : "css";
        nextTargets.push({ element, filterId });
      }

      for (const previous of targets) {
        if (!activeElements.has(previous.element)) {
          removeTargetStyles(previous.element);
        }
      }

      targets = nextTargets;
      paintHost();
      if (resizeObserver) {
        for (const observed of observedTargets) {
          if (!activeElements.has(observed)) {
            resizeObserver.unobserve(observed);
            observedTargets.delete(observed);
          }
        }
        for (const element of activeElements) {
          if (!observedTargets.has(element)) {
            resizeObserver.observe(element);
            observedTargets.add(element);
          }
        }
      }
      if (lastLight.x > window.innerWidth || lastLight.y > window.innerHeight) {
        lastLight = {
          x: window.innerWidth * DEFAULT_LIGHT.xRatio,
          y: window.innerHeight * DEFAULT_LIGHT.yRatio,
        };
      }
      applyLight(lastLight);
    }

    function scheduleRefresh() {
      if (refreshTimer) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = 0;
        refreshTargets();
      }, 60);
    }

    function start() {
      if (running) return;
      if (!phoneQuery.matches || transparencyQuery.matches || !supportsBackdropFilter()) {
        mode = "off";
        app.dataset.cfLiquid = mode;
        return;
      }

      running = true;
      mode = supportsBackdropRefraction() ? "refract" : "css";
      app.dataset.cfLiquid = mode;
      cache = new Map();
      defs = [];
      defsDirty = false;
      filterSequence = 0;
      host.innerHTML = "";
      lastLight = {
        x: window.innerWidth * DEFAULT_LIGHT.xRatio,
        y: window.innerHeight * DEFAULT_LIGHT.yRatio,
      };

      resizeObserver = new ResizeObserver(scheduleRefresh);
      mutationObserver = new MutationObserver(scheduleRefresh);
      mutationObserver.observe(app, {
        attributes: true,
        attributeFilter: [
          "class",
          "data-mobile-view",
          "data-has-location",
          "data-has-candidates",
          "data-has-draft",
          "data-glass",
          "hidden",
          "open",
        ],
        childList: true,
        subtree: true,
      });
      window.addEventListener("resize", scheduleRefresh);
      window.addEventListener("orientationchange", scheduleRefresh);
      attachLightListeners();
      refreshTargets();
    }

    function stop() {
      if (refreshTimer) {
        window.clearTimeout(refreshTimer);
        refreshTimer = 0;
      }
      detachLightListeners();
      clearTargetStyles();
      targets = [];
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      observedTargets = new Set();
      if (mutationObserver) {
        mutationObserver.disconnect();
        mutationObserver = null;
      }
      window.removeEventListener("resize", scheduleRefresh);
      window.removeEventListener("orientationchange", scheduleRefresh);
      host.innerHTML = "";
      defs = [];
      cache = new Map();
      defsDirty = false;
      running = false;
      mode = "off";
      if (app) app.dataset.cfLiquid = mode;
    }

    function evaluate() {
      if (phoneQuery.matches && !transparencyQuery.matches) {
        if (!running) start();
      } else if (running) {
        stop();
      } else {
        app.dataset.cfLiquid = "off";
      }
    }

    const handleQueryChange = () => {
      if (running && transparencyQuery.matches) {
        stop();
      } else if (!phoneQuery.matches || transparencyQuery.matches) {
        evaluate();
      } else if (!running) {
        evaluate();
      }
    };

    const handleMotionChange = () => {
      if (!running) return;
      detachLightListeners();
      attachLightListeners();
    };

    evaluate();
    phoneQuery.addEventListener("change", handleQueryChange);
    transparencyQuery.addEventListener("change", handleQueryChange);
    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      phoneQuery.removeEventListener("change", handleQueryChange);
      transparencyQuery.removeEventListener("change", handleQueryChange);
      motionQuery.removeEventListener("change", handleMotionChange);
      stop();
    };
  }, [active]);

  return <div aria-hidden="true" className="cf-liquid-engine" ref={hostRef} />;
}
