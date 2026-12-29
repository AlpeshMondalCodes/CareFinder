import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadPlaywright, newDesktopContext, newMobileContext } from "./pw.mjs";

const BASE = process.env.CF_URL ?? "http://127.0.0.1:5173/";
const OUT = process.env.CF_OUT ?? "design-lab/runs/baseline";
const VIDEO = join(OUT, "video");
mkdirSync(VIDEO, { recursive: true });

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const metrics = { variant: "legacy", generatedAt: new Date().toISOString(), tasks: {}, axe: {} };
const axeSource = readFileSync("design-lab/vendor/axe.min.js", "utf8");

async function prepare(context) {
  await context.addInitScript(() => {
    window.addEventListener(
      "click",
      (event) => {
        const anchor = event.target instanceof Element ? event.target.closest("a") : null;
        if (!anchor) return;
        const href = anchor.getAttribute("href") ?? "";
        if (href.startsWith("tel:") || anchor.target === "_blank") {
          event.preventDefault();
          window.__lastAction = { href, text: anchor.textContent?.trim() ?? "" };
        }
      },
      true,
    );
  });
}

async function waitForResults(page, timeout = 45000) {
  const start = Date.now();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".result-card:not(.result-skeleton)").length > 0 ||
      !!document.querySelector(".error-state"),
    undefined,
    { timeout },
  );
  const firstCardMs = Date.now() - start;
  // Let remaining progressive sources settle (best-effort; max 12s).
  await page
    .waitForFunction(
      () => {
        const status = document.querySelector(".cf-results .data-panel summary, .data-panel summary");
        const text = status?.textContent ?? "";
        return text.includes("sources checked") || !!document.querySelector(".error-state");
      },
      undefined,
      { timeout: 12000 },
    )
    .catch(() => {});
  return { firstCardMs, settledMs: Date.now() - start };
}

async function runAxe(page, key) {
  await page.addScriptTag({ content: axeSource });
  const result = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    return await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } });
  });
  metrics.axe[key] = result.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.length,
    help: v.help,
  }));
  return metrics.axe[key];
}

async function newPage(context, label) {
  const page = await context.newPage();
  const videoPath = join(VIDEO, `${label}.webm`);
  page.on("pageerror", (err) => console.log(`[${label}] pageerror`, err.message.slice(0, 200)));
  await prepare(context);
  return { page, videoPath };
}

async function closePage(page, videoPath) {
  const video = page.video();
  await page.close();
  if (video) {
    try {
      await video.saveAs(videoPath);
    } catch (error) {
      console.log("video save failed", videoPath, error.message);
    }
  }
}

const phoneCtx = async (label, options = {}) => {
  const context = await newMobileContext(browser, { width: 360, height: 740, videoDir: VIDEO, ...options });
  await prepare(context);
  return context;
};

// ---------------- PHONE: locate -> call nearest ----------------
{
  const context = await phoneCtx("phone-locate-call");
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(OUT, "phone-360-start.png") });
  let taps = 0;
  await page.locator('.cf-panel .location-button:visible, button.location-button:visible').first().click();
  taps += 1;
  const { firstCardMs, settledMs } = await waitForResults(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, "phone-360-results.png") });
  const callLink = page.locator(".result-card a[href^='tel:']").first();
  const callCount = await page.locator(".result-card a[href^='tel:']").count();
  let calledHref = null;
  if (callCount > 0) {
    await callLink.scrollIntoViewIfNeeded();
    await callLink.click();
    taps += 1;
    calledHref = await page.evaluate(() => window.__lastAction?.href ?? null);
  }
  await page.screenshot({ path: join(OUT, "phone-360-after-call.png") });
  const firstCardBox = await page.locator(".result-card").first().boundingBox().catch(() => null);
  const video = page.video();
  await page.close();
  await video?.saveAs(join(VIDEO, "phone-locate-call.webm"));
  metrics.tasks["phone-locate-call"] = {
    taps,
    callLinksOnVisibleCards: callCount,
    calledHref,
    firstCardMs,
    settledMs,
    totalMs: Date.now() - t0,
    firstCardBox,
  };
  await context.close();
}

// ---------------- PHONE: locate -> directions ----------------
{
  const context = await phoneCtx("phone-locate-directions");
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(600);
  let taps = 0;
  await page.locator('button.location-button:visible').first().click();
  taps += 1;
  const { firstCardMs, settledMs } = await waitForResults(page);
  await page.waitForTimeout(400);
  const dir = page.locator(".result-card a:has-text('Directions')").first();
  await dir.scrollIntoViewIfNeeded();
  await dir.click();
  taps += 1;
  const href = await page.evaluate(() => window.__lastAction?.href ?? null);
  await page.screenshot({ path: join(OUT, "phone-360-after-directions.png") });
  const video = page.video();
  await page.close();
  await video?.saveAs(join(VIDEO, "phone-locate-directions.webm"));
  metrics.tasks["phone-locate-directions"] = { taps, directionsHref: href, firstCardMs, settledMs, totalMs: Date.now() - t0 };
  await context.close();
}

// ---------------- PHONE: search -> candidate -> directions ----------------
{
  const context = await phoneCtx("phone-search-directions");
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(600);
  let taps = 0;
  const input = page.locator("#mobile-place-search");
  await input.tap();
  taps += 1;
  await input.fill("Connaught Place");
  await page.waitForTimeout(200);
  await page.locator('form[aria-label="Search for a place in India"] button[type="submit"]').click();
  taps += 1;
  await page.waitForFunction(() => document.querySelectorAll(".candidate-option").length > 0, undefined, { timeout: 20000 });
  await page.screenshot({ path: join(OUT, "phone-360-candidates.png") });
  await page.locator(".candidate-option").first().click();
  taps += 1;
  const { firstCardMs, settledMs } = await waitForResults(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, "phone-360-search-results.png") });
  const dir = page.locator(".result-card a:has-text('Directions')").first();
  await dir.scrollIntoViewIfNeeded();
  await dir.click();
  taps += 1;
  const href = await page.evaluate(() => window.__lastAction?.href ?? null);
  const video = page.video();
  await page.close();
  await video?.saveAs(join(VIDEO, "phone-search-directions.webm"));
  metrics.tasks["phone-search-directions"] = { taps, directionsHref: href, firstCardMs, settledMs, totalMs: Date.now() - t0 };
  await context.close();
}

// ---------------- PHONE: permission denied ----------------
{
  const context = await phoneCtx("phone-denied", { permissions: [] });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(600);
  await page.locator('button.location-button:visible').first().click();
  await page.waitForSelector(".inline-error", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, "phone-360-denied.png") });
  metrics.tasks["phone-denied"] = {
    errorText: await page.locator(".inline-error").first().textContent().catch(() => null),
    recoveryButtons: await page.locator("button:visible, a:visible").allTextContents().then((t) => t.map((x) => x.trim()).filter(Boolean).slice(0, 20)),
  };
  await page.close();
  await context.close();
}

// ---------------- PHONE: axe ----------------
{
  const context = await phoneCtx("phone-axe");
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(900);
  await runAxe(page, "phone-start");
  await page.locator('button.location-button:visible').first().click();
  await waitForResults(page);
  await page.waitForTimeout(500);
  await runAxe(page, "phone-results");
  await page.close();
  await context.close();
}

// ---------------- PC: locate -> directions ----------------
{
  const context = await newDesktopContext(browser, { width: 1440, height: 900, videoDir: VIDEO });
  await prepare(context);
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(OUT, "pc-1440-start.png") });
  let clicks = 0;
  await page.locator(".cf-panel .cf-locate-inline").first().click();
  clicks += 1;
  const { firstCardMs, settledMs } = await waitForResults(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, "pc-1440-results.png") });
  await runAxe(page, "pc-results");
  const dir = page.locator(".result-card a:has-text('Directions')").first();
  await dir.click();
  clicks += 1;
  const href = await page.evaluate(() => window.__lastAction?.href ?? null);
  await page.screenshot({ path: join(OUT, "pc-1440-after-directions.png") });
  const video = page.video();
  await page.close();
  await video?.saveAs(join(VIDEO, "pc-locate-directions.webm"));
  metrics.tasks["pc-locate-directions"] = { clicks, directionsHref: href, firstCardMs, settledMs, totalMs: Date.now() - t0 };
  await context.close();
}

// ---------------- PC: search -> call ----------------
{
  const context = await newDesktopContext(browser, { width: 1440, height: 900, videoDir: VIDEO });
  await prepare(context);
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  let clicks = 0;
  const input = page.locator("#desktop-place-search");
  await input.click();
  clicks += 1;
  await input.fill("Connaught Place");
  await page.locator('form[aria-label="Find nearby healthcare places"] button[type="submit"]').click();
  clicks += 1;
  await page.waitForFunction(() => {
    const items = Array.from(document.querySelectorAll(".candidate-option"));
    return items.some((el) => el.getBoundingClientRect().width > 0);
  }, undefined, { timeout: 25000 });
  await page.screenshot({ path: join(OUT, "pc-1440-candidates.png") });
  await page.locator(".cf-panel .candidate-option").first().click();
  clicks += 1;
  const { firstCardMs, settledMs } = await waitForResults(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, "pc-1440-search-results.png") });
  const call = page.locator(".result-card a[href^='tel:']").first();
  const hasCall = (await call.count()) > 0;
  if (hasCall) {
    await call.click();
    clicks += 1;
  }
  const href = await page.evaluate(() => window.__lastAction?.href ?? null);
  const video = page.video();
  await page.close();
  await video?.saveAs(join(VIDEO, "pc-search-call.webm"));
  metrics.tasks["pc-search-call"] = { clicks, hasCall, calledHref: href, firstCardMs, settledMs, totalMs: Date.now() - t0 };
  await context.close();
}

// ---------------- PC: axe start ----------------
{
  const context = await newDesktopContext(browser, { width: 1440, height: 900 });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(900);
  await runAxe(page, "pc-start");
  await page.close();
  await context.close();
}

writeFileSync(join(OUT, "metrics.json"), JSON.stringify(metrics, null, 2));
console.log(JSON.stringify(metrics, null, 2));
await browser.close();
