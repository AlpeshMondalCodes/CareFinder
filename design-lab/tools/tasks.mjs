import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadPlaywright, newDesktopContext, newMobileContext } from "./pw.mjs";

const BASE = process.env.CF_URL ?? "http://127.0.0.1:5173/";
const OUT = process.env.CF_OUT ?? "design-lab/runs/round0";
const VIDEO = join(OUT, "video");
mkdirSync(VIDEO, { recursive: true });

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const axeSource = readFileSync("design-lab/vendor/axe.min.js", "utf8");
const baseline = JSON.parse(readFileSync("design-lab/runs/baseline/metrics.json", "utf8"));

const metrics = {
  variant: "redesign",
  generatedAt: new Date().toISOString(),
  tasks: {},
  axe: {},
  notes: {},
};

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

async function waitForMap(page) {
  await page
    .waitForFunction(
      () =>
        !!document.querySelector(".leaflet-container") &&
        !document.querySelector(".map-skeleton") &&
        document.querySelectorAll(".leaflet-tile-loaded").length >= 4,
      undefined,
      { timeout: 20000 },
    )
    .catch(() => {});
  await page.waitForTimeout(250);
}

async function waitForResults(page, timeout = 45000) {
  const start = Date.now();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".place-card:not(.place-card--skeleton)").length > 0 ||
      !!document.querySelector(".state-card--error"),
    undefined,
    { timeout },
  );
  const firstCardMs = Date.now() - start;
  let settled = true;
  await page
    .waitForFunction(
      () => {
        const heading = document.querySelector(".sheet-head h2, .results-head h2");
        return !!heading && !/so far/i.test(heading.textContent ?? "");
      },
      undefined,
      { timeout: 15000 },
    )
    .catch(() => {
      settled = false;
    });
  const settledMs = Date.now() - start;
  await page.waitForTimeout(300);
  return { firstCardMs, settledMs, settled };
}

async function runAxe(page, key) {
  await page.addScriptTag({ content: axeSource });
  const result = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    return await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    });
  });
  metrics.axe[key] = result.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    nodes: violation.nodes.length,
    help: violation.help,
    targets: violation.nodes.slice(0, 3).map((node) => node.target.join(" ")),
  }));
  return metrics.axe[key];
}

async function firstCardDetails(page) {
  return page.evaluate(() => {
    const card = document.querySelector(".place-card:not(.place-card--skeleton)");
    if (!card) return null;
    const rect = card.getBoundingClientRect();
    const call = card.querySelector("a[href^='tel:']");
    const callRect = call ? call.getBoundingClientRect() : null;
    const callVisibleInViewport = callRect
      ? callRect.top >= 0 && callRect.bottom <= window.innerHeight && callRect.width > 0
      : false;
    return {
      name: card.querySelector(".place-card__name")?.textContent ?? null,
      box: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
      hasCall: !!call,
      callVisibleInViewport,
      callLinksOnCards: document.querySelectorAll(".place-card:not(.place-card--skeleton) a[href^='tel:']").length,
      cardCount: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
    };
  });
}

function phoneContext(options = {}) {
  return newMobileContext(browser, { width: 360, height: 740, videoDir: VIDEO, ...options });
}

async function closeWithVideo(page, label) {
  const video = page.video();
  await page.close();
  if (video) {
    try {
      await video.saveAs(join(VIDEO, `${label}.webm`));
    } catch (error) {
      console.log("video save failed", label, error.message);
    }
  }
}

/* ---------------- PHONE: locate -> call nearest ---------------- */
{
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log("[phone-locate-call] pageerror", error.message.slice(0, 200)));
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  await waitForMap(page);
  await page.screenshot({ path: join(OUT, "phone-360-start.png") });
  let taps = 0;
  await page.getByRole("button", { name: /use my location/i }).tap();
  taps += 1;
  const { firstCardMs, settledMs } = await waitForResults(page);
  await page.screenshot({ path: join(OUT, "phone-360-results.png") });
  const card = await firstCardDetails(page);
  const call = page.locator(".place-card:not(.place-card--skeleton) a[href^='tel:']").first();
  const callCount = await call.count();
  if (callCount > 0) {
    await call.tap();
    taps += 1;
  }
  const href = await page.evaluate(() => window.__lastAction?.href ?? null);
  await page.screenshot({ path: join(OUT, "phone-360-after-call.png") });
  metrics.tasks["phone-locate-call"] = {
    taps,
    calledHref: href,
    ...card,
    firstCardMs,
    settledMs,
    totalMs: Date.now() - t0,
  };
  await closeWithVideo(page, "phone-locate-call");
  await context.close();
}

/* ---------------- PHONE: locate -> directions ---------------- */
{
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(600);
  let taps = 0;
  await page.getByRole("button", { name: /use my location/i }).tap();
  taps += 1;
  const { firstCardMs, settledMs } = await waitForResults(page);
  const directions = page.locator(".place-card:not(.place-card--skeleton) a[href*='google.com/maps/dir']").first();
  await directions.tap();
  taps += 1;
  const href = await page.evaluate(() => window.__lastAction?.href ?? null);
  metrics.tasks["phone-locate-directions"] = {
    taps,
    directionsHref: href,
    firstCardMs,
    settledMs,
    totalMs: Date.now() - t0,
  };
  await closeWithVideo(page, "phone-locate-directions");
  await context.close();
}

/* ---------------- PHONE: search -> candidate -> directions ---------------- */
{
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  await waitForMap(page);
  let taps = 0;
  const input = page.locator("#place-search");
  await input.tap();
  taps += 1;
  await input.fill("Connaught Place");
  await page.locator(".sheet .search-submit").click();
  taps += 1;
  await page
    .waitForFunction(
      () =>
        document.querySelectorAll(".candidate-option").length > 0 ||
        !!document.querySelector(".sheet-head h2"),
      undefined,
      { timeout: 20000 },
    )
    .catch(() => {});
  // An unambiguous query opens results directly; only ambiguous ones ask.
  if ((await page.locator(".candidate-option").count()) > 0) {
    await page.screenshot({ path: join(OUT, "phone-360-candidates.png") });
    await page.locator(".candidate-option").first().tap();
    taps += 1;
  }
  const after = await waitForResults(page);
  await page.screenshot({ path: join(OUT, "phone-360-search-results.png") });
  const card = await firstCardDetails(page);
  const directions = page.locator(".place-card:not(.place-card--skeleton) a[href*='google.com/maps/dir']").first();
  await directions.scrollIntoViewIfNeeded();
  await directions.tap();
  taps += 1;
  const href = await page.evaluate(() => window.__lastAction?.href ?? null);
  metrics.tasks["phone-search-directions"] = {
    taps,
    directionsHref: href,
    ...card,
    firstCardMs: after.firstCardMs,
    settledMs: after.settledMs,
    settled: after.settled,
    totalMs: Date.now() - t0,
  };
  await closeWithVideo(page, "phone-search-directions");
  await context.close();
}

/* ---------------- PHONE: permission denied ---------------- */
{
  const context = await phoneContext({ permissions: [] });
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /use my location/i }).tap();
  await page.waitForSelector(".inline-error", { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(400);
  await waitForMap(page);
  await page.screenshot({ path: join(OUT, "phone-360-denied.png") });
  metrics.tasks["phone-denied"] = {
    errorText: await page.locator(".inline-error p").first().textContent().catch(() => null),
    recoveryButtons: await page
      .locator(".inline-error button")
      .allTextContents()
      .then((texts) => texts.map((text) => text.trim())),
    sheetHeight: await page.locator(".sheet").evaluate((el) => Math.round(el.getBoundingClientRect().height)),
  };
  await closeWithVideo(page, "phone-denied");
  await context.close();
}

/* ---------------- PHONE: alternatives and data honesty copy ---------------- */
{
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: /explore delhi/i }).tap();
  const { firstCardMs, settledMs } = await waitForResults(page);
  const honesty = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll(".place-card:not(.place-card--skeleton)"));
    const approx = cards.find((card) => card.querySelector(".badge--approx"));
    const govt = cards.find((card) => card.querySelector(".badge--govt"));
    return {
      approxCard: approx?.querySelector(".place-card__name")?.textContent ?? null,
      govtCard: govt?.querySelector(".place-card__name")?.textContent ?? null,
      trustNote: document.querySelector(".list-footer")?.textContent?.trim() ?? null,
      disclaimer: document.querySelector(".list-footer span")?.textContent ?? null,
    };
  });
  metrics.notes.phoneExploreDelhi = { firstCardMs, settledMs, ...honesty };
  await page.screenshot({ path: join(OUT, "phone-360-explore-delhi.png") });
  // Approximate toggle inside filters
  await page.getByRole("button", { name: /filters/i }).tap();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, "phone-360-filters.png") });
  const approxSwitch = page.locator(".switch-row__input").first();
  await approxSwitch.click({ force: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, "phone-360-approx-on.png") });
  metrics.notes.phoneApprox = await page.evaluate(() => ({
    approxBadgeOnFirstVisible: !!document.querySelector(".place-card .badge--approx"),
    legend: document.querySelector(".map-key")?.textContent?.replace(/\s+/g, " ").trim() ?? null,
  }));
  await closeWithVideo(page, "phone-explore-delhi");
  await context.close();
}

/* ---------------- PC: locate -> directions ---------------- */
{
  const context = await newDesktopContext(browser, { width: 1440, height: 900, videoDir: VIDEO });
  await prepare(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log("[pc-locate-directions] pageerror", error.message.slice(0, 200)));
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await waitForMap(page);
  await page.screenshot({ path: join(OUT, "pc-1440-start.png") });
  let clicks = 0;
  await page.getByRole("button", { name: /use my location/i }).click();
  clicks += 1;
  const { firstCardMs, settledMs } = await waitForResults(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, "pc-1440-results.png") });
  await runAxe(page, "pc-results");
  const directions = page.locator(".place-card:not(.place-card--skeleton) a[href*='google.com/maps/dir']").first();
  await directions.click();
  clicks += 1;
  const href = await page.evaluate(() => window.__lastAction?.href ?? null);
  metrics.tasks["pc-locate-directions"] = {
    clicks,
    directionsHref: href,
    firstCardMs,
    settledMs,
    totalMs: Date.now() - t0,
  };
  await closeWithVideo(page, "pc-locate-directions");
  await context.close();
}

/* ---------------- PC: search -> candidate -> call ---------------- */
{
  const context = await newDesktopContext(browser, { width: 1440, height: 900, videoDir: VIDEO });
  await prepare(context);
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  let clicks = 0;
  const input = page.locator("#place-search");
  await input.click();
  clicks += 1;
  await input.fill("Connaught Place");
  await page.locator(".sidebar .search-submit").click();
  clicks += 1;
  await page
    .waitForFunction(
      () =>
        document.querySelectorAll(".candidate-option").length > 0 ||
        !!document.querySelector(".results-head h2"),
      undefined,
      { timeout: 25000 },
    )
    .catch(() => {});
  if ((await page.locator(".candidate-option").count()) > 0) {
    await page.screenshot({ path: join(OUT, "pc-1440-candidates.png") });
    await page.locator(".candidate-option").first().click();
    clicks += 1;
  }
  const { firstCardMs, settledMs, settled } = await waitForResults(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, "pc-1440-search-results.png") });
  const call = page.locator(".place-card:not(.place-card--skeleton) a[href^='tel:']").first();
  const hasCall = (await call.count()) > 0;
  if (hasCall) {
    await call.click();
    clicks += 1;
  }
  const href = await page.evaluate(() => window.__lastAction?.href ?? null);
  metrics.tasks["pc-search-call"] = {
    clicks,
    hasCall,
    calledHref: href,
    firstCardMs,
    settledMs,
    settled,
    totalMs: Date.now() - t0,
  };
  await closeWithVideo(page, "pc-search-call");
  await context.close();
}

/* ---------------- PC: keyboard shortcuts + focus management ---------------- */
{
  const context = await newDesktopContext(browser, { width: 1440, height: 900 });
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await page.keyboard.press("/");
  const slashFocus = await page.evaluate(() => document.activeElement?.id ?? null);
  await page.keyboard.press("Escape");
  const escapedFocus = await page.evaluate(() => document.activeElement?.tagName ?? null);
  await page.keyboard.press("l");
  const { firstCardMs } = await waitForResults(page);
  await page.waitForTimeout(300);
  await page.locator(".results-scroll").focus().catch(() => {});
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
  await page.keyboard.press("j");
  await page.waitForSelector(".inspector", { timeout: 5000 });
  const selectedJ = await page.locator(".inspector .detail-name").textContent();
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(150);
  const selectedDown = await page.locator(".inspector .detail-name").textContent();
  await page.keyboard.press("k");
  await page.waitForTimeout(150);
  const selectedK = await page.locator(".inspector .detail-name").textContent();
  await page.keyboard.press("d");
  await page.waitForTimeout(120);
  const directionsHref = await page.evaluate(() => window.__lastAction?.href ?? null);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  const inspectorClosed = (await page.locator(".inspector").count()) === 0;
  const focusAfterClose = await page.evaluate(() => {
    const active = document.activeElement;
    return {
      tag: active?.tagName ?? null,
      className: active?.className ?? null,
      label: active?.getAttribute("aria-label") ?? null,
    };
  });
  await page.evaluate(() => {
    window.__lastAction = null;
  });
  await page.keyboard.press("c");
  const callWithoutSelection = await page.evaluate(() => window.__lastAction?.href ?? null);
  await page.keyboard.press("?");
  await page.waitForSelector(".shortcuts-dialog", { timeout: 3000 }).catch(() => {});
  const shortcutsOpen = await page.locator(".shortcuts-dialog").count();
  await page.screenshot({ path: join(OUT, "pc-1440-shortcuts.png") });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const shortcutsClosed = (await page.locator(".shortcuts-dialog").count()) === 0;

  // keyboard call on selected place: j then c
  await page.keyboard.press("j");
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    window.__lastAction = null;
  });
  await page.keyboard.press("c");
  await page.waitForTimeout(120);
  const callHref = await page.evaluate(() => window.__lastAction?.href ?? null);

  metrics.notes.pcKeyboard = {
    slashFocus,
    escapedFocus,
    firstCardMs,
    selectedJ,
    selectedDown,
    selectedK,
    directionsHref,
    inspectorClosed,
    focusAfterClose,
    callWithoutSelection,
    shortcutsOpen,
    shortcutsClosed,
    callHref,
  };
  await context.close();
}

/* ---------------- Axe runs: phone + desktop key surfaces ---------------- */
{
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(900);
  await waitForMap(page);
  await runAxe(page, "phone-start");
  await page.getByRole("button", { name: /use my location/i }).tap();
  await waitForResults(page);
  await page.waitForTimeout(300);
  await runAxe(page, "phone-results");
  await page.getByRole("button", { name: /filters/i }).tap();
  await page.waitForTimeout(500);
  await runAxe(page, "phone-filters");
  await page.getByRole("button", { name: /filters/i }).tap();
  await page.waitForTimeout(500);
  await page.locator(".place-card__main").first().tap();
  await page.waitForTimeout(700);
  await runAxe(page, "phone-detail");
  await page.getByRole("button", { name: /^results$/i }).tap();
  await page.waitForTimeout(600);
  await page.locator(".list-footer .text-button").tap();
  await page.waitForTimeout(400);
  await runAxe(page, "phone-about");
  await page.getByRole("button", { name: /close about this data/i }).tap();
  await page.waitForTimeout(250);
  // dark results
  await page.locator(".list-footer .text-button").tap();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /^dark$/i }).tap();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /close about this data/i }).tap();
  await page.waitForTimeout(300);
  await runAxe(page, "phone-results-dark");
  await page.screenshot({ path: join(OUT, "phone-360-results-dark.png") });
  await context.close();
}
{
  const context = await newDesktopContext(browser, { width: 1440, height: 900 });
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(900);
  await waitForMap(page);
  await runAxe(page, "pc-start");
  await page.getByRole("button", { name: /use my location/i }).click();
  await waitForResults(page);
  await page.waitForTimeout(300);
  await page.locator(".place-card__main").first().click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(OUT, "pc-1440-detail.png") });
  await runAxe(page, "pc-detail");
  await page.locator(".sidebar-foot .text-button").click();
  await page.waitForTimeout(400);
  await runAxe(page, "pc-about");
  await page.screenshot({ path: join(OUT, "pc-1440-about.png") });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /keyboard shortcuts/i }).click();
  await page.waitForTimeout(300);
  await runAxe(page, "pc-shortcuts");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  // dark theme results
  await page.getByRole("button", { name: /switch to dark mode/i }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, "pc-1440-results-dark.png") });
  await runAxe(page, "pc-results-dark");
  await page.getByRole("button", { name: /switch to light mode/i }).click();
  await context.close();
}

metrics.baseline = Object.fromEntries(
  Object.entries(baseline.tasks).map(([key, value]) => [
    key,
    {
      taps: value.taps ?? null,
      clicks: value.clicks ?? null,
      hasCall: value.hasCall ?? null,
      firstCardMs: value.firstCardMs ?? null,
    },
  ]),
);

writeFileSync(join(OUT, "metrics.json"), JSON.stringify(metrics, null, 2));
console.log(JSON.stringify(metrics, null, 2));
await browser.close();
