import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";

export async function loadPlaywright() {
  const cacheRoot = join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "npm-cache", "_npx");
  const override = process.env.PLAYWRIGHT_MODULE;
  const candidates = [];
  if (override) candidates.push(override);
  if (existsSync(cacheRoot)) {
    for (const dir of readdirSync(cacheRoot)) {
      const pkg = join(cacheRoot, dir, "node_modules", "playwright", "package.json");
      if (existsSync(pkg)) {
        candidates.push({ pkg, version: JSON.parse(readFileSync(pkg, "utf8")).version });
      }
    }
  }
  candidates.sort((a, b) => String(b.version ?? "").localeCompare(String(a.version ?? "")));
  const chosen = candidates.find((item) => typeof item === "string" || !String(item.version).includes("alpha")) ?? candidates[0];
  if (!chosen) throw new Error("Playwright not found in npx cache. Set PLAYWRIGHT_MODULE.");
  const modulePath = typeof chosen === "string" ? chosen : join(chosen.pkg, "..", "index.js");
  const pw = await import(pathToFileURL(modulePath).href);
  return pw.default ?? pw;
}

export const DELHI = { latitude: 28.6139, longitude: 77.209 };

export async function newMobileContext(browser, options = {}) {
  const width = options.width ?? 390;
  const height = options.height ?? 844;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: options.deviceScaleFactor ?? 2,
    isMobile: options.isMobile ?? true,
    hasTouch: options.hasTouch ?? true,
    geolocation: options.geolocation ?? DELHI,
    permissions: options.permissions ?? ["geolocation"],
    colorScheme: options.colorScheme ?? "light",
    reducedMotion: options.reducedMotion ?? "no-preference",
    locale: "en-IN",
    recordVideo: options.videoDir
      ? { dir: options.videoDir, size: { width, height } }
      : undefined,
  });
  return context;
}

export async function newDesktopContext(browser, options = {}) {
  const width = options.width ?? 1440;
  const height = options.height ?? 900;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: options.deviceScaleFactor ?? 1,
    geolocation: options.geolocation ?? DELHI,
    permissions: options.permissions ?? ["geolocation"],
    colorScheme: options.colorScheme ?? "light",
    reducedMotion: options.reducedMotion ?? "no-preference",
    locale: "en-IN",
    recordVideo: options.videoDir
      ? { dir: options.videoDir, size: { width, height } }
      : undefined,
  });
  return context;
}
