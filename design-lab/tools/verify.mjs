import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadPlaywright, newDesktopContext, newMobileContext } from "./pw.mjs";

const ROUND = process.env.CF_ROUND ?? "round1";
const OUT = process.env.CF_OUT ?? `design-lab/runs/${ROUND}`;
const SHOTS = join(OUT, "screens");
mkdirSync(SHOTS, { recursive: true });
const BASE = process.env.CF_URL ?? "http://127.0.0.1:5173/";

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const axeSource = readFileSync("design-lab/vendor/axe.min.js", "utf8");

const report = {
  round: ROUND,
  generatedAt: new Date().toISOString(),
  checks: {},
  axe: {},
  screenshots: [],
  errors: [],
};

async function section(name, fn) {
  try {
    report.checks[name] = await fn();
    console.log("OK", name);
  } catch (error) {
    report.errors.push({ section: name, message: String(error?.message ?? error).slice(0, 500) });
    console.error("FAIL", name, String(error?.message ?? error).slice(0, 500));
  }
}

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

async function injectAxe(page) {
  const present = await page.evaluate(() => typeof window.axe !== "undefined");
  if (!present) await page.addScriptTag({ content: axeSource });
}

async function runAxe(page, key) {
  await injectAxe(page);
  const result = await page.evaluate(async () => {
    const res = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    });
    return res.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.length,
      targets: violation.nodes.slice(0, 4).map((node) => ({
        target: node.target.join(" "),
        summary: node.failureSummary?.slice(0, 240),
      })),
    }));
  });
  report.axe[key] = result;
  return result;
}

async function shot(page, name) {
  const file = join(SHOTS, `${name}.png`);
  await page.screenshot({ path: file });
  report.screenshots.push(file);
}

async function waitForCards(page, timeout = 40000) {
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".place-card:not(.place-card--skeleton)").length > 0 ||
      !!document.querySelector(".state-card--error"),
    undefined,
    { timeout },
  );
  await page.waitForTimeout(350);
}

async function waitForMap(page, timeout = 20000) {
  await page
    .waitForFunction(
      () =>
        !!document.querySelector(".leaflet-container") &&
        !document.querySelector(".map-skeleton") &&
        document.querySelectorAll(".leaflet-tile-loaded").length >= 4,
      undefined,
      { timeout },
    )
    .catch(() => {});
  await page.waitForTimeout(200);
}

function phoneContext(options = {}) {
  return newMobileContext(browser, { width: 360, height: 740, ...options });
}

function desktopContext(options = {}) {
  return newDesktopContext(browser, { width: 1440, height: 900, ...options });
}

async function layoutSnapshot(page, kind) {
  return page.evaluate((isPhone) => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const outside = (el) =>
      !!el.closest(".leaflet-container, .chips, .sheet, .sidebar-scroll, .results-scroll");
    const overflow = Array.from(
      document.querySelectorAll(
        "h1, h2, h3, p, button, a, input, select, .place-card, .search-field, .start-trust, .trust-note, .detail-actions, .sheet-head, .results-head",
      ),
    )
      .filter(visible)
      .filter((el) => !outside(el))
      .filter((el) => el.closest(".chips-row") === null)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < -1 || r.right > window.innerWidth + 1;
      })
      .slice(0, 6)
      .map((el) => ({
        tag: el.tagName,
        cls: String(el.className).slice(0, 50),
        text: el.textContent?.trim().slice(0, 36),
        box: [Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().right)],
      }));
    const smallTargets = Array.from(
      document.querySelectorAll("button, a[href], input[type='range']"),
    )
      .filter(visible)
      .filter((el) => !outside(el))
      .filter((el) => el.closest(".chips-row") === null)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          cls: String(el.className).slice(0, 40),
          label: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30),
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
      })
      .filter((item) => item.w < 24 || item.h < 24)
      .slice(0, 8);
    const sheet = document.querySelector(".sheet");
    const sheetRect = sheet?.getBoundingClientRect();
    const sidebar = document.querySelector(".sidebar")?.getBoundingClientRect();
    const mapWrap = document.querySelector(".map-wrap")?.getBoundingClientRect();
    const scroll = document.querySelector(".sheet-scroll, .results-scroll");
    return {
      kind: isPhone ? "phone" : "desktop",
      viewport: [window.innerWidth, window.innerHeight],
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      overflow,
      smallTargets,
      sheet: sheetRect
        ? {
            x: Math.round(sheetRect.x),
            y: Math.round(sheetRect.y),
            w: Math.round(sheetRect.width),
            h: Math.round(sheetRect.height),
            detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
          }
        : null,
      sidebar: sidebar
        ? { w: Math.round(sidebar.width), h: Math.round(sidebar.height) }
        : null,
      map: mapWrap
        ? { x: Math.round(mapWrap.x), y: Math.round(mapWrap.y), w: Math.round(mapWrap.width), h: Math.round(mapWrap.height) }
        : null,
      listScrollable: scroll ? scroll.scrollHeight > scroll.clientHeight + 1 : false,
      cards: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
      listFooters: document.querySelectorAll(".list-footer").length,
      sidebarFooters: document.querySelectorAll(".sidebar-foot").length,
      clippedText: Array.from(document.querySelectorAll(".place-card__name, .detail-name, .sheet-head h2, .results-head h2, .start-head h1, .start-hero h1"))
        .filter(visible)
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .slice(0, 5)
        .map((el) => el.textContent?.trim().slice(0, 40)),
    };
  }, kind === "phone");
}

/* ==========================================================================
   1. Responsive sweep: 320–414 phone, 861–1440 desktop
   ========================================================================== */
for (const [w, h] of [
  [320, 568],
  [360, 740],
  [390, 844],
  [414, 896],
]) {
  await section(`layout.phone.${w}`, async () => {
    const context = await newMobileContext(browser, { width: w, height: h });
    await prepare(context);
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message.slice(0, 200)));
    await page.goto(BASE, { waitUntil: "load" });
    await page.waitForTimeout(1100);
    const start = await layoutSnapshot(page, "phone");
    const axeStart = await runAxe(page, `phone-${w}-start`);
    await shot(page, `phone-${w}-start`);
    await page.getByRole("button", { name: /use my location/i }).tap();
    await waitForCards(page);
    await page.waitForTimeout(700);
    const results = await layoutSnapshot(page, "phone");
    const axeResults = await runAxe(page, `phone-${w}-results`);
    await shot(page, `phone-${w}-results`);
    await page.locator(".place-card__main").first().tap();
    await page.waitForTimeout(650);
    const detail = await page.evaluate(() => {
      const name = document.querySelector(".detail-name");
      const actions = document.querySelector(".detail-actions");
      return {
        name: name?.textContent ?? null,
        nameFits: name ? name.scrollWidth <= name.clientWidth + 1 : null,
        actionsBox: actions
          ? (() => {
              const r = actions.getBoundingClientRect();
              return [Math.round(r.x), Math.round(r.right), Math.round(r.width)];
            })()
          : null,
        screen: window.innerWidth,
        axeTargets: null,
      };
    });
    if (w === 320 || w === 390) {
      await shot(page, `phone-${w}-detail`);
      await runAxe(page, `phone-${w}-detail`);
    }
    await page.getByRole("button", { name: /^results$/i }).tap();
    await page.waitForTimeout(400);
    return { start, results, detail, pageErrors, axeStart: axeStart.map((v) => v.id), axeResults: axeResults.map((v) => v.id) };
  });
}

for (const [w, h] of [
  [861, 800],
  [1024, 768],
  [1280, 800],
  [1440, 900],
]) {
  await section(`layout.desktop.${w}`, async () => {
    const context = await newDesktopContext(browser, { width: w, height: h });
    await prepare(context);
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message.slice(0, 200)));
    await page.goto(BASE, { waitUntil: "load" });
    await page.waitForTimeout(1100);
    const start = await layoutSnapshot(page, "desktop");
    const axeStart = await runAxe(page, `pc-${w}-start`);
    await shot(page, `pc-${w}-start`);
    await page.getByRole("button", { name: /use my location/i }).click();
    await waitForCards(page);
    await page.waitForTimeout(700);
    const results = await layoutSnapshot(page, "desktop");
    const axeResults = await runAxe(page, `pc-${w}-results`);
    await shot(page, `pc-${w}-results`);
    return { start, results, pageErrors, axeStart: axeStart.map((v) => v.id), axeResults: axeResults.map((v) => v.id) };
  });
}

/* ==========================================================================
   2. Phone behaviour: search, detail, scroll/focus, drag detents, map pick
   ========================================================================== */
await section("phone.searchSubmitAndCandidates", async () => {
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message.slice(0, 200)));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(1000);
  await waitForMap(page);
  let nominatimRequests = 0;
  page.on("request", (request) => {
    if (request.url().includes("nominatim.openstreetmap.org")) nominatimRequests += 1;
  });
  const input = page.locator("#place-search");
  await input.tap();
  await page.waitForTimeout(350);
  const focusedSheet = await page.evaluate(() => {
    const sheet = document.querySelector(".sheet");
    return {
      detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
      height: Math.round(sheet.getBoundingClientRect().height),
      viewport: window.innerHeight,
      activeId: document.activeElement?.id,
    };
  });
  await input.fill("Co");
  await page.waitForTimeout(1200);
  const shortQuery = {
    nominatimRequests,
    candidates: await page.locator(".candidate-option").count(),
  };
  // A multi-result query exercises the candidate list.
  await input.fill("Delhi");
  await page.locator(".sheet .search-submit").click();
  await page.waitForSelector(".candidate-option", { timeout: 20000 }).catch(() => {});
  const candidateInfo = await page.evaluate(() => ({
    count: document.querySelectorAll(".candidate-option").length,
    heading: document.querySelector(".candidate-heading")?.textContent ?? null,
    first: document.querySelector(".candidate-option")?.textContent?.trim().slice(0, 70) ?? null,
    sheetDetent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
  }));
  await shot(page, "phone-360-candidates");
  const axeCandidates = await runAxe(page, "phone-candidates");
  const t0 = Date.now();
  if (candidateInfo.count > 0) {
    await page.locator(".candidate-option").first().tap();
    await waitForCards(page);
    const firstCardMs = Date.now() - t0;
    await shot(page, "phone-360-search-results");
    const after = await page.evaluate(() => ({
      detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
      sheetHeight: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
      heading: document.querySelector(".sheet-head h2")?.textContent ?? null,
      activeTag: document.activeElement?.tagName,
      activeId: document.activeElement?.id ?? null,
      searchFormVisible: !!document.querySelector(".sheet .search-form"),
      firstCard: document.querySelector(".place-card__name")?.textContent ?? null,
    }));
    return { focusedSheet, shortQuery, candidateInfo, firstCardMs, after, pageErrors, axe: axeCandidates.map((v) => v.id) };
  }
  return { focusedSheet, shortQuery, candidateInfo, pageErrors, axe: axeCandidates.map((v) => v.id) };
});

await section("phone.keyboardAwareAndBlur", async () => {
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(900);
  const input = page.locator("#place-search");
  await input.focus();
  await page.waitForTimeout(450);
  const onFocus = await page.evaluate(() => ({
    detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
    sheetHeight: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
    inlineHeight: document.querySelector(".sheet").style.height,
  }));
  // Simulate an on-screen keyboard shrinking the visual viewport.
  await page.setViewportSize({ width: 360, height: 430 });
  await page.waitForTimeout(450);
  const withKeyboard = await page.evaluate(() => {
    const root = document.querySelector(".cf-app");
    const sheet = document.querySelector(".sheet").getBoundingClientRect();
    return {
      viewportHeight: window.innerHeight,
      visualHeight: Math.round(window.visualViewport?.height ?? 0),
      rootHeight: Math.round(root.getBoundingClientRect().height),
      sheetHeight: Math.round(sheet.height),
      sheetTop: Math.round(sheet.top),
      sheetBottom: Math.round(sheet.bottom),
      sheetFits: sheet.top >= -1 && sheet.bottom <= window.innerHeight + 1,
    };
  });
  await shot(page, "phone-360-keyboard-sim");
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.waitForTimeout(600);
  const afterBlur = await page.evaluate(() => ({
    detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
    sheetHeight: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
  }));
  await page.setViewportSize({ width: 360, height: 740 });
  await page.waitForTimeout(400);
  const restored = await page.evaluate(() => ({
    viewportHeight: window.innerHeight,
    sheetHeight: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
    detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
  }));
  return { onFocus, withKeyboard, afterBlur, restored };
});

await section("phone.scrollFocusAndDetailDismiss", async () => {
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message.slice(0, 200)));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /explore delhi/i }).tap();
  await waitForCards(page);
  // Scroll list, open a card that is visibly inside the scroll viewport.
  const origin = await page.evaluate(() => {
    const sc = document.querySelector(".sheet-scroll");
    sc.scrollTop = 620;
    const scRect = sc.getBoundingClientRect();
    const cards = Array.from(document.querySelectorAll(".place-card:not(.place-card--skeleton)"));
    const idx = cards.findIndex((card) => {
      const r = card.getBoundingClientRect();
      return r.top >= scRect.top + 12 && r.bottom <= scRect.bottom - 12;
    });
    window.__probeCardIdx = idx;
    return { scrollTop: sc.scrollTop, idx, name: idx >= 0 ? cards[idx].querySelector(".place-card__name")?.textContent : null };
  });
  await page.evaluate(() => {
    document.querySelectorAll(".place-card:not(.place-card--skeleton)")[window.__probeCardIdx]
      .querySelector(".place-card__main")
      .click();
  });
  await page.waitForTimeout(700);
  const opened = await page.evaluate(() => {
    const sheet = document.querySelector(".sheet").getBoundingClientRect();
    const key = document.querySelector(".cf-app")?.getAttribute("data-detail");
    return {
      detail: key,
      detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
      sheetHeight: Math.round(sheet.height),
      sheetTop: Math.round(sheet.top),
      activeClass: String(document.activeElement?.className ?? ""),
      activeLabel: document.activeElement?.getAttribute("aria-label") ?? null,
      name: document.querySelector(".detail-name")?.textContent ?? null,
      mapKeyHidden:
        getComputedStyle(document.querySelector(".map-key")).visibility === "hidden" ||
        getComputedStyle(document.querySelector(".map-key")).opacity === "0" ||
        Number(getComputedStyle(document.querySelector(".map-key")).opacity) < 0.05,
      zoomHidden: Number(getComputedStyle(document.querySelector(".leaflet-control-container")).opacity) < 0.05,
    };
  });
  await shot(page, "phone-360-detail-360");
  const axeDetail = await runAxe(page, "phone-detail");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(750);
  const afterEscape = await page.evaluate(() => {
    const sc = document.querySelector(".sheet-scroll");
    const active = document.activeElement;
    const card = active?.closest?.(".place-card");
    return {
      detail: document.querySelector(".cf-app")?.getAttribute("data-detail"),
      detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
      scrollTop: Math.round(sc.scrollTop),
      activeClass: String(active?.className ?? ""),
      activeName: active?.querySelector?.(".place-card__name")?.textContent ?? null,
      focusedCardName: card?.querySelector(".place-card__name")?.textContent ?? null,
      mapKeyVisible: Number(getComputedStyle(document.querySelector(".map-key")).opacity) > 0.5,
    };
  });
  // Open again and dismiss by dragging the grip below half height.
  await page.evaluate(() => {
    document.querySelectorAll(".place-card:not(.place-card--skeleton)")[window.__probeCardIdx]
      .querySelector(".place-card__main")
      .click();
  });
  await page.waitForTimeout(700);
  const client = await context.newCDPSession(page);
  const grip = await page.locator(".sheet-grip").boundingBox();
  const gx = grip.x + grip.width / 2;
  const gy = grip.y + grip.height / 2;
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: gx, y: gy, id: 1 }] });
  for (let i = 1; i <= 18; i += 1) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: gx, y: gy + i * 24, id: 1 }],
    });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(140);
  const midDrag = await page.evaluate(() => ({
    height: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
    detail: document.querySelector(".cf-app")?.getAttribute("data-detail"),
  }));
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(800);
  const afterDragDismiss = await page.evaluate(() => {
    const sc = document.querySelector(".sheet-scroll");
    const active = document.activeElement;
    return {
      detail: document.querySelector(".cf-app")?.getAttribute("data-detail"),
      detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
      scrollTop: Math.round(sc.scrollTop),
      activeClass: String(active?.className ?? ""),
      activeName: active?.querySelector?.(".place-card__name")?.textContent ?? null,
    };
  });
  return { origin, opened, afterEscape, midDrag, afterDragDismiss, pageErrors, axe: axeDetail.map((v) => v.id) };
});

await section("phone.sheetDetentsAndRubberBand", async () => {
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message.slice(0, 200)));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /explore delhi/i }).tap();
  await waitForCards(page);
  await page.waitForTimeout(600);
  const client = await context.newCDPSession(page);
  async function dragGrip(dy, steps = 12, stepMs = 16, holdMs = 140) {
    const grip = await page.locator(".sheet-grip").boundingBox();
    const gx = grip.x + grip.width / 2;
    const gy = grip.y + grip.height / 2;
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: gx, y: gy, id: 1 }] });
    for (let i = 1; i <= steps; i += 1) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: gx, y: gy + (dy * i) / steps, id: 1 }],
      });
      await page.waitForTimeout(stepMs);
    }
    if (holdMs > 0) await page.waitForTimeout(holdMs);
    const during = await page.evaluate(() => ({
      height: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
      detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
    }));
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(800);
    const after = await page.evaluate(() => ({
      height: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
      detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
      mapKeyOpacity: getComputedStyle(document.querySelector(".map-key")).opacity,
      zoomOpacity: getComputedStyle(document.querySelector(".leaflet-control-container")).opacity,
      sheetTop: Math.round(document.querySelector(".sheet").getBoundingClientRect().top),
      ariaNow: document.querySelector(".sheet-grip")?.getAttribute("aria-valuenow"),
    }));
    return { during, after };
  }
  const start = await page.evaluate(() => ({
    detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
    height: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
  }));
  // half -> full (drag up 280)
  const toFull = await dragGrip(-280);
  // full -> half (drag down 230)
  const toHalf = await dragGrip(230);
  // half -> peek (drag down 160)
  const toPeek = await dragGrip(160);
  await shot(page, "phone-360-peek");
  // Release short of the next detent (half -> +140px, slow release): nearest
  // detent is still half, so the sheet must spring back, not freeze mid-air.
  const toHalfFromPeek = await dragGrip(-320);
  const rubber = await dragGrip(-140, 10, 18, 200);
  // Tap the grip cycles to next detent (peek -> half).
  const gripBox = await page.locator(".sheet-grip").boundingBox();
  await page.touchscreen.tap(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
  await page.waitForTimeout(700);
  const afterTap = await page.evaluate(() => ({
    detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
    height: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
  }));
  // Grip keyboard control.
  await page.locator(".sheet-grip").focus();
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(650);
  const afterKeyUp = await page.evaluate(() => ({
    detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
    height: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
  }));
  return { start, toFull, toHalf, toPeek, toHalfFromPeek, rubber, afterTap, afterKeyUp, pageErrors };
});

await section("phone.permissionDenied", async () => {
  const context = await phoneContext({ permissions: [] });
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /use my location/i }).tap();
  await page.waitForSelector(".inline-error", { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
  const info = await page.evaluate(() => ({
    error: document.querySelector(".inline-error p")?.textContent ?? null,
    buttons: Array.from(document.querySelectorAll(".inline-error button")).map((b) => b.textContent?.trim()),
    detent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
  }));
  await shot(page, "phone-360-denied");
  const axe = await runAxe(page, "phone-denied");
  // Explore Delhi still available.
  await page.getByRole("button", { name: /explore delhi/i }).tap();
  await waitForCards(page);
  const recovered = await page.evaluate(() => ({
    heading: document.querySelector(".sheet-head h2")?.textContent ?? null,
    cards: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
  }));
  return { info, recovered, axe: axe.map((v) => v.id) };
});

await section("phone.mapPickConfirmCancel", async () => {
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(900);
  await waitForMap(page);
  // Tap the visible map strip; picker should open.
  const mapBox = await page.locator(".map-wrap").boundingBox();
  await page.touchscreen.tap(mapBox.x + mapBox.width / 2, mapBox.y + 90);
  await page.waitForTimeout(500);
  const picker = await page.evaluate(() => ({
    confirmVisible: !!document.querySelector(".map-pick-confirm"),
    text: document.querySelector(".map-pick-confirm")?.textContent?.replace(/\s+/g, " ").trim().slice(0, 90) ?? null,
    draftMarker: !!document.querySelector(".leaflet-interactive"),
  }));
  await shot(page, "phone-360-map-pick");
  await page.getByRole("button", { name: /cancel map point selection/i }).tap();
  await page.waitForTimeout(350);
  const afterCancel = await page.evaluate(() => ({
    confirmVisible: !!document.querySelector(".map-pick-confirm"),
    selectedLocation: !!document.querySelector(".sheet-head"),
  }));
  return { picker, afterCancel, axe: (await runAxe(page, "phone-map-pick")).map((v) => v.id) };
});

/* ==========================================================================
   3. Desktop behaviour: keyboard, scroll/map, dialogs, theme
   ========================================================================== */
await section("desktop.keyboardAndFocus", async () => {
  const context = await desktopContext();
  await prepare(context);
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message.slice(0, 200)));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(900);
  const startCounts = await page.evaluate(() => ({
    listFooters: document.querySelectorAll(".list-footer").length,
    sidebarFooters: document.querySelectorAll(".sidebar-foot").length,
    aboutButtons: Array.from(document.querySelectorAll("button")).filter((b) => /about this data/i.test(b.textContent ?? b.getAttribute("aria-label") ?? "")).length,
  }));
  await page.keyboard.press("/");
  const slashFocus = await page.evaluate(() => ({
    id: document.activeElement?.id,
    selection: [document.activeElement?.selectionStart, document.activeElement?.selectionEnd].map((n) => (typeof n === "number" ? n : null)),
  }));
  await page.keyboard.type("j");
  await page.waitForTimeout(350);
  const typingGuard = await page.evaluate(() => ({
    inspector: !!document.querySelector(".inspector"),
    inputValue: document.querySelector("#place-search")?.value,
  }));
  await page.keyboard.press("Escape");
  const afterEscapeInput = await page.evaluate(() => ({
    activeTag: document.activeElement?.tagName,
    activeId: document.activeElement?.id ?? null,
  }));
  await page.keyboard.press("l");
  await waitForCards(page);
  await page.waitForTimeout(400);
  const afterLocate = await page.evaluate(() => ({
    heading: document.querySelector(".results-head h2")?.textContent ?? null,
    focusTag: document.activeElement?.tagName,
    focusClass: document.activeElement?.className ?? null,
    focusText: document.activeElement?.textContent?.slice(0, 40) ?? null,
  }));
  // Scroll preservation + map center/zoom when inspecting a card.
  const before = await page.evaluate(() => {
    const sc = document.querySelector(".results-scroll");
    sc.scrollTop = 480;
    const scRect = sc.getBoundingClientRect();
    const cards = Array.from(document.querySelectorAll(".place-card:not(.place-card--skeleton)"));
    const idx = cards.findIndex((card) => {
      const r = card.getBoundingClientRect();
      return r.top >= scRect.top + 10 && r.bottom <= scRect.bottom - 10;
    });
    window.__probeCardIdx = idx;
    const pane = document.querySelector(".leaflet-map-pane");
    return {
      scrollTop: sc.scrollTop,
      idx,
      name: idx >= 0 ? cards[idx].querySelector(".place-card__name")?.textContent ?? null : null,
      mapTransform: pane?.style.transform ?? null,
      zoomDisabled: document.querySelector(".leaflet-control-zoom-in")?.classList.contains("leaflet-disabled") ?? null,
    };
  });
  await page.keyboard.press("j");
  await page.waitForSelector(".inspector", { timeout: 5000 });
  await page.waitForTimeout(850);
  const selectedJ = await page.evaluate(() => {
    const sc = document.querySelector(".results-scroll");
    const pane = document.querySelector(".leaflet-map-pane");
    return {
      name: document.querySelector(".inspector .detail-name")?.textContent ?? null,
      scrollTop: Math.round(sc.scrollTop),
      mapTransform: pane?.style.transform ?? null,
      activeCard: document.querySelector(".place-card.is-active .place-card__name")?.textContent ?? null,
    };
  });
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(250);
  const selectedDown = await page.locator(".inspector .detail-name").textContent();
  await page.keyboard.press("k");
  await page.waitForTimeout(250);
  const selectedK = await page.locator(".inspector .detail-name").textContent();
  await page.evaluate(() => {
    window.__lastAction = null;
  });
  await page.keyboard.press("d");
  await page.waitForTimeout(180);
  const directionsHref = await page.evaluate(() => window.__lastAction?.href ?? null);
  await page.evaluate(() => {
    window.__lastAction = null;
  });
  await page.keyboard.press("c");
  await page.waitForTimeout(180);
  const callHref = await page.evaluate(() => window.__lastAction?.href ?? null);
  await page.screenshot({ path: join(SHOTS, "pc-1440-detail.png") });
  report.screenshots.push(join(SHOTS, "pc-1440-detail.png"));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(900);
  const afterClose = await page.evaluate(() => {
    const sc = document.querySelector(".results-scroll");
    const pane = document.querySelector(".leaflet-map-pane");
    const active = document.activeElement;
    return {
      inspector: !!document.querySelector(".inspector"),
      scrollTop: Math.round(sc.scrollTop),
      mapTransform: pane?.style.transform ?? null,
      activeClass: String(active?.className ?? ""),
      activeName: active?.querySelector?.(".place-card__name")?.textContent ?? null,
      focusedCardName: active?.closest?.(".place-card")?.querySelector?.(".place-card__name")?.textContent ?? null,
    };
  });
  // With no selection, d/c must do nothing.
  await page.evaluate(() => {
    window.__lastAction = null;
  });
  await page.keyboard.press("c");
  await page.waitForTimeout(150);
  const callWithoutSelection = await page.evaluate(() => window.__lastAction?.href ?? null);
  // Shortcuts dialog open/close + focus return.
  const shortcutsButton = page.getByRole("button", { name: /keyboard shortcuts/i });
  await shortcutsButton.click();
  await page.waitForSelector(".shortcuts-dialog", { timeout: 3000 });
  await page.waitForTimeout(250);
  const dialogState = await page.evaluate(() => ({
    open: !!document.querySelector(".shortcuts-dialog"),
    role: document.querySelector(".shortcuts-dialog")?.getAttribute("role"),
    modal: document.querySelector(".shortcuts-dialog")?.getAttribute("aria-modal"),
    activeLabel: document.activeElement?.getAttribute("aria-label"),
    bodyOverflow: document.body.style.overflow,
  }));
  await shot(page, "pc-1440-shortcuts");
  const axeShortcuts = await runAxe(page, "pc-shortcuts");
  // Tab trap: cycle should remain inside dialog.
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("Tab");
  const focusTrapped = await page.evaluate(() => !!document.activeElement?.closest(".shortcuts-dialog"));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(350);
  const afterShortcuts = await page.evaluate(() => ({
    open: !!document.querySelector(".shortcuts-dialog"),
    focusIsTrigger: document.activeElement?.getAttribute("aria-label") === "Keyboard shortcuts",
    bodyOverflow: document.body.style.overflow,
  }));
  return {
    startCounts,
    slashFocus,
    typingGuard,
    afterEscapeInput,
    afterLocate,
    before,
    selectedJ,
    selectedDown,
    selectedK,
    directionsHref,
    callHref,
    afterClose,
    callWithoutSelection,
    dialogState,
    focusTrapped,
    afterShortcuts,
    pageErrors,
    axe: axeShortcuts.map((v) => v.id),
  };
});

await section("desktop.themePersistenceAndDarkAxe", async () => {
  const context = await desktopContext();
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /switch to dark mode/i }).click();
  await page.waitForTimeout(300);
  const dark = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    colorScheme: document.documentElement.style.colorScheme,
    meta: document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
    stored: window.localStorage.getItem("carefinder-theme"),
  }));
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(900);
  const afterReload = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    toggleLabel: document.querySelector('button[aria-label*="light mode"], button[aria-label*="dark mode"]')?.getAttribute("aria-label"),
    stored: window.localStorage.getItem("carefinder-theme"),
  }));
  await shot(page, "pc-1440-dark-start");
  await page.getByRole("button", { name: /explore delhi/i }).click();
  await waitForCards(page);
  await page.waitForTimeout(600);
  await shot(page, "pc-1440-dark-results");
  const axeDark = await runAxe(page, "pc-dark-results");
  await page.locator(".sidebar-foot .text-button").click();
  await page.waitForTimeout(400);
  const about = await page.evaluate(() => ({
    dialog: !!document.querySelector(".about-dialog"),
    backdrop: getComputedStyle(document.querySelector(".dialog-backdrop")).backgroundColor,
    title: document.querySelector("#about-title")?.textContent ?? null,
    hasNominatim: Array.from(document.querySelectorAll(".source-card strong")).some((el) => /nominatim/i.test(el.textContent ?? "")),
  }));
  await shot(page, "pc-1440-dark-about");
  const axeAboutDark = await runAxe(page, "pc-dark-about");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const focusReturned = await page.evaluate(() => document.activeElement?.textContent?.trim() === "About this data");
  // Light theme toggle persisted through About appearance control.
  await page.locator(".sidebar-foot .text-button").click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /^light$/i }).click();
  await page.waitForTimeout(250);
  const light = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: window.localStorage.getItem("carefinder-theme"),
  }));
  await page.keyboard.press("Escape");
  return { dark, afterReload, about, focusReturned, light, axeDark: axeDark.map((v) => v.id), axeAboutDark: axeAboutDark.map((v) => v.id) };
});

await section("desktop.noFilterMatchesAndMapPick", async () => {
  const context = await desktopContext();
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await waitForMap(page);
  await page.getByRole("button", { name: /explore delhi/i }).click();
  await waitForCards(page);
  await page.waitForTimeout(600);
  // Click a category chip that has no matches, if one exists.
  const chipInfo = await page.evaluate(() => {
    const chips = Array.from(document.querySelectorAll(".chips-row .chip"));
    return chips.map((chip) => ({
      text: chip.textContent?.replace(/\s+/g, " ").trim() ?? "",
      label: chip.getAttribute("aria-label") ?? "",
      count: chip.querySelector(".chip__count")?.textContent ?? null,
    }));
  });
  const zeroChip = chipInfo.find((chip) => chip.count === null);
  let noMatch = null;
  if (zeroChip) {
    await page.locator(".chips-row .chip").filter({ hasText: zeroChip.text.split(" ")[0] }).first().click().catch(() => {});
    await page.waitForTimeout(400);
    noMatch = await page.evaluate(() => ({
      stateHeading: document.querySelector(".results-list .state-card h3")?.textContent ?? null,
      clearButton: Array.from(document.querySelectorAll(".results-list .state-card button")).map((b) => b.textContent?.trim()),
    }));
    const clear = page.locator(".results-list .state-card button").first();
    if (await clear.count()) {
      await clear.click();
      await page.waitForTimeout(350);
    }
  }
  const cleared = await page.evaluate(() => ({
    heading: document.querySelector(".results-head h2")?.textContent ?? null,
    stateCard: document.querySelector(".results-list .state-card")?.textContent?.slice(0, 80) ?? null,
  }));
  // Map pick: click a far corner, then cancel; then confirm at 1 km radius.
  await page.locator(".filter-toggle").click();
  await page.waitForTimeout(400);
  const radius = page.locator("#radius-select");
  await radius.focus();
  await page.keyboard.press("Home");
  await page.waitForTimeout(700);
  const radiusSet = await radius.inputValue();
  const map = await page.locator(".map-wrap").boundingBox();
  const px = map.x + 70;
  const py = map.y + map.height - 150;
  await page.mouse.click(px, py);
  await page.waitForTimeout(500);
  const picker = await page.evaluate(() => ({
    visible: !!document.querySelector(".map-pick-confirm"),
    text: document.querySelector(".map-pick-confirm")?.textContent?.replace(/\s+/g, " ").trim().slice(0, 100) ?? null,
  }));
  await page.getByRole("button", { name: /cancel map point selection/i }).click();
  await page.waitForTimeout(350);
  const afterCancel = await page.evaluate(() => ({
    visible: !!document.querySelector(".map-pick-confirm"),
    heading: document.querySelector(".results-head h2")?.textContent ?? null,
  }));
  // Remote map point: force the public Overpass + bundled OSM cache to fail fast
  // so the other sources settle deterministically and the no-places state shows.
  await page.route("https://overpass-api.de/**", (route) => route.abort());
  await page.route("**/data/osm/delhi.json", (route) => route.abort());
  await page.mouse.click(px, py);
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /search here/i }).click();
  await page
    .waitForFunction(
      () =>
        !!document.querySelector(".results-list .state-card") ||
        (() => {
          const heading = document.querySelector(".results-head h2");
          return !!heading && !/so far/i.test(heading.textContent ?? "");
        })(),
      undefined,
      { timeout: 25000 },
    )
    .catch(() => {});
  await page.waitForTimeout(500);
  const afterConfirm = await page.evaluate(() => ({
    heading: document.querySelector(".results-head h2")?.textContent ?? null,
    sub: document.querySelector(".results-head p")?.textContent ?? null,
    inputValue: document.querySelector("#place-search")?.value,
    stateHeading: document.querySelector(".results-list .state-card h3")?.textContent ?? null,
    stateText: document.querySelector(".results-list .state-card p")?.textContent?.slice(0, 160) ?? null,
    widenButton: document.querySelector(".results-list .state-card button")?.textContent?.trim() ?? null,
    cards: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
    warning: document.querySelector(".banner--warning")?.textContent?.replace(/\s+/g, " ").trim().slice(0, 80) ?? null,
  }));
  await shot(page, "pc-1440-map-pick-empty");
  const axeEmpty = await runAxe(page, "pc-map-pick-empty");
  // Widen from the empty state and confirm radius + query both advance.
  const widen = page.locator(".results-list .state-card button");
  if (await widen.count()) {
    await widen.click();
    await page.waitForTimeout(1500);
    await page
      .waitForFunction(
        () => {
          const heading = document.querySelector(".results-head h2");
          return !!heading && !/so far/i.test(heading.textContent ?? "");
        },
        undefined,
        { timeout: 20000 },
      )
      .catch(() => {});
  }
  const afterWiden = await page.evaluate(() => ({
    heading: document.querySelector(".results-head h2")?.textContent ?? null,
    sub: document.querySelector(".results-head p")?.textContent ?? null,
    stateHeading: document.querySelector(".results-list .state-card h3")?.textContent ?? null,
    widenButton: document.querySelector(".results-list .state-card button")?.textContent?.trim() ?? null,
    radiusLabel: document.querySelector(".filter-output")?.textContent ?? null,
    cards: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
  }));
  return { chipInfo, zeroChip: zeroChip ?? null, noMatch, cleared, radiusSet, picker, afterCancel, afterConfirm, afterWiden, axe: axeEmpty.map((v) => v.id) };
});

/* ==========================================================================
   4. Failure, offline, reduced-motion / transparency / contrast, CPU 4x
   ========================================================================== */
await section("resilience.partialAndAllSourcesFailed", async () => {
  // Partial: OSM unavailable, local sources still answer.
  let context = await desktopContext();
  await prepare(context);
  let page = await context.newPage();
  await page.route("**/data/osm/delhi.json", (route) => route.abort());
  await page.route("https://overpass-api.de/**", (route) => route.abort());
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /explore delhi/i }).click();
  await waitForCards(page);
  await page.waitForFunction(
    () => !!document.querySelector(".banner--warning"),
    undefined,
    { timeout: 25000 },
  ).catch(() => {});
  await page.waitForTimeout(500);
  const partial = await page.evaluate(() => ({
    warning: document.querySelector(".banner--warning")?.textContent?.replace(/\s+/g, " ").trim() ?? null,
    cards: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
    heading: document.querySelector(".results-head h2")?.textContent ?? null,
    failedSources: Array.from(document.querySelectorAll(".source-status.is-failed")).map((el) => el.textContent?.replace(/\s+/g, " ").trim() ?? ""),
  }));
  await page.locator(".filter-toggle").click();
  await page.waitForTimeout(400);
  const statusPanel = await page.evaluate(() => ({
    statusItems: Array.from(document.querySelectorAll(".source-status")).map((el) => el.textContent?.replace(/\s+/g, " ").trim() ?? ""),
    retryButtons: Array.from(document.querySelectorAll(".source-status .text-button")).map((b) => b.textContent?.trim()),
  }));
  await shot(page, "pc-1440-partial-failure");
  const axePartial = await runAxe(page, "pc-partial-failure");
  await context.close();

  // All sources fail.
  context = await desktopContext();
  await prepare(context);
  page = await context.newPage();
  const blockers = [
    "**/data/osm/delhi.json",
    "https://overpass-api.de/**",
    "**/data/opencity/**",
    "**/data/pmgsy/**",
    "**/data/hospital-directory/**",
    "https://query.wikidata.org/**",
    "https://query.wikidata.org/sparql*",
  ];
  for (const pattern of blockers) await page.route(pattern, (route) => route.abort());
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /explore delhi/i }).click();
  await page.waitForFunction(
    () => !!document.querySelector(".state-card--error"),
    undefined,
    { timeout: 30000 },
  ).catch(() => {});
  await page.waitForTimeout(600);
  const allFailed = await page.evaluate(() => ({
    errorCard: document.querySelector(".state-card--error")?.textContent?.replace(/\s+/g, " ").trim().slice(0, 180) ?? null,
    retryButton: document.querySelector(".state-card--error button")?.textContent?.trim() ?? null,
    heading: document.querySelector(".results-head h2")?.textContent ?? null,
    sub: document.querySelector(".results-head p")?.textContent ?? null,
  }));
  await shot(page, "pc-1440-all-failed");
  const axeAllFailed = await runAxe(page, "pc-all-failed");
  // Unblock and retry recovers.
  for (const pattern of blockers) await page.unroute(pattern);
  if (allFailed.retryButton) {
    await page.locator(".state-card--error button").click();
    await waitForCards(page, 45000).catch(() => {});
    await page.waitForTimeout(600);
  }
  const recovered = await page.evaluate(() => ({
    errorCard: !!document.querySelector(".state-card--error"),
    cards: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
    heading: document.querySelector(".results-head h2")?.textContent ?? null,
  }));
  await context.close();
  return { partial, statusPanel, allFailed, recovered, axePartial: axePartial.map((v) => v.id), axeAllFailed: axeAllFailed.map((v) => v.id) };
});

await section("resilience.offline", async () => {
  const context = await desktopContext();
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await context.setOffline(true);
  await page.waitForTimeout(500);
  const offlineStart = await page.evaluate(() => ({
    banner: document.querySelector(".banner--offline")?.textContent?.replace(/\s+/g, " ").trim() ?? null,
    online: navigator.onLine,
  }));
  await context.setOffline(false);
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /explore delhi/i }).click();
  await waitForCards(page);
  await page.waitForTimeout(500);
  await context.setOffline(true);
  await page.waitForTimeout(500);
  const offlineResults = await page.evaluate(() => ({
    banner: document.querySelector(".banner--offline")?.textContent?.replace(/\s+/g, " ").trim() ?? null,
    cards: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
  }));
  await shot(page, "pc-1440-offline-results");
  const axeOffline = await runAxe(page, "pc-offline-results");
  await context.close();
  return { offlineStart, offlineResults, axe: axeOffline.map((v) => v.id) };
});

await section("preferences.reducedMotionAndTransparency", async () => {
  // Reduced motion: detail opens without a spring tail.
  const context = await phoneContext({ reducedMotion: "reduce" });
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /explore delhi/i }).tap();
  await waitForCards(page);
  await page.waitForTimeout(500);
  const samples = await page.evaluate(async () => {
    const sheet = document.querySelector(".sheet");
    const card = document.querySelector(".place-card");
    const transitionDuration = card ? getComputedStyle(card).transitionDuration : null;
    const skeleton = document.querySelector(".skeleton");
    const spinnerAnimation = skeleton ? getComputedStyle(skeleton).animationName : null;
    const out = [{ t: 0, h: Math.round(sheet.getBoundingClientRect().height) }];
    const t0 = performance.now();
    document.querySelector(".place-card__main").click();
    for (const delay of [16, 40, 100, 250, 600]) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      out.push({ t: Math.round(performance.now() - t0), h: Math.round(sheet.getBoundingClientRect().height) });
    }
    return {
      samples: out,
      transitionDuration,
      spinnerAnimation,
    };
  });
  await page.waitForTimeout(200);
  await shot(page, "phone-360-reduced-motion-detail");
  const reduced = await page.evaluate(() => ({
    match: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    detailHeight: Math.round(document.querySelector(".sheet").getBoundingClientRect().height),
    fullDetent: document.querySelector(".cf-app")?.getAttribute("data-detent"),
  }));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  // Reduced transparency and increased contrast: emulate the media features
  // explicitly, because a headless host may already report reduce by default.
  const client = await context.newCDPSession(page);
  await client.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "no-preference" }],
  });
  await page.waitForTimeout(150);
  await page.locator(".list-footer .text-button").tap();
  await page.waitForTimeout(400);
  const dialogNormal = await page.evaluate(() => ({
    backdrop: getComputedStyle(document.querySelector(".dialog-backdrop")).backgroundColor,
    matches: window.matchMedia("(prefers-reduced-transparency: reduce)").matches,
  }));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  await client.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  await page.waitForTimeout(150);
  await page.locator(".list-footer .text-button").tap();
  await page.waitForTimeout(400);
  const dialogReduced = await page.evaluate(() => ({
    backdrop: getComputedStyle(document.querySelector(".dialog-backdrop")).backgroundColor,
    matches: window.matchMedia("(prefers-reduced-transparency: reduce)").matches,
  }));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  await client.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-contrast", value: "more" }],
  });
  await page.waitForTimeout(150);
  const contrastMore = await page.evaluate(() => {
    const chip = document.querySelector(".chip");
    const button = document.querySelector(".big-action--primary");
    return {
      matches: window.matchMedia("(prefers-contrast: more)").matches,
      chipBorder: chip ? getComputedStyle(chip).borderTopColor : null,
      buttonBorder: button ? getComputedStyle(button).borderTopColor : null,
    };
  });
  await context.close();
  return { samples, reduced, dialogReduced, dialogNormal, contrastMore };
});

await section("performance.cpu4x", async () => {
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.addInitScript(() => {
    window.__longTasks = [];
    window.__frames = [];
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__longTasks.push({ start: Math.round(entry.startTime), duration: Math.round(entry.duration) });
        }
      }).observe({ type: "longtask", buffered: true });
    } catch {
      // Long task observer unavailable.
    }
    let last = performance.now();
    function frame(now) {
      window.__frames.push({ t: Math.round(now), gap: Math.round(now - last) });
      last = now;
      if (window.__frames.length < 6000) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load" });
  const loadMs = Date.now() - t0;
  await page.waitForTimeout(900);
  const start = await page.evaluate(() => {
    window.__frames.length = 0;
    window.__longTasks.length = 0;
    return { t: Math.round(performance.now()) };
  });
  const t1 = Date.now();
  await page.getByRole("button", { name: /use my location/i }).tap();
  await waitForCards(page, 30000);
  const firstCardMs = Date.now() - t1;
  await page.waitForTimeout(500);
  const interaction = await page.evaluate(async () => {
    window.__frames.length = 0;
    window.__longTasks.length = 0;
    const sheet = document.querySelector(".sheet");
    const frames = [];
    const t = performance.now();
    document.querySelector(".place-card__main").click();
    for (let i = 0; i < 24; i += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      frames.push(Math.round(sheet.getBoundingClientRect().height));
    }
    return {
      msTo24Frames: Math.round(performance.now() - t),
      heights: Array.from(new Set(frames)),
      longTasks: window.__longTasks.slice(),
      frames: window.__frames.slice().map((f) => f.gap),
      detailVisibleAtEnd: !!document.querySelector(".place-detail"),
    };
  });
  await page.waitForTimeout(600);
  const end = await page.evaluate(() => {
    const gaps = window.__frames.map((f) => f.gap);
    const sorted = gaps.slice().sort((a, b) => a - b);
    return {
      longTasks: window.__longTasks.slice(),
      frameCount: gaps.length,
      maxGap: sorted[sorted.length - 1] ?? null,
      p95Gap: sorted[Math.floor(sorted.length * 0.95)] ?? null,
      medianGap: sorted[Math.floor(sorted.length * 0.5)] ?? null,
      longTaskCountDuringDetail: window.__longTasks.length,
    };
  });
  await shot(page, "phone-360-cpu4x-detail");
  await context.close();
  return {
    loadMs,
    firstCardMs,
    start,
    interaction: {
      msTo24Frames: interaction.msTo24Frames,
      distinctSheetHeights: interaction.heights.length,
      heights: interaction.heights.slice(0, 12),
      longTasks: interaction.longTasks,
      frames: interaction.frames.length,
      detailVisibleAtEnd: interaction.detailVisibleAtEnd,
    },
    end,
  };
});

/* ==========================================================================
   5. Phone deep-link views & dark axe for remaining surfaces
   ========================================================================== */
await section("axe.remainingSurfaces", async () => {
  const context = await phoneContext();
  await prepare(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(800);
  // Start footer -> About, theme dark, close.
  await page.locator(".start-scroll .list-footer .text-button").tap();
  await page.waitForTimeout(350);
  await shot(page, "phone-360-about");
  const axeAbout = await runAxe(page, "phone-about");
  await page.getByRole("button", { name: /^dark$/i }).tap();
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /close about this data/i }).tap();
  await page.waitForTimeout(350);
  await shot(page, "phone-360-start-dark");
  const axeStartDark = await runAxe(page, "phone-start-dark");
  // Dark results + filters + approx.
  await page.getByRole("button", { name: /explore delhi/i }).tap();
  await waitForCards(page);
  await page.waitForTimeout(800);
  await runAxe(page, "phone-dark-results");
  await page.getByRole("button", { name: /filters/i }).tap();
  await page.waitForTimeout(500);
  await page.locator(".switch-row__input").first().click({ force: true });
  await page.waitForTimeout(500);
  await shot(page, "phone-360-dark-filters-approx");
  const axeFilters = await runAxe(page, "phone-dark-filters-approx");
  const approx = await page.evaluate(() => ({
    approxBadges: document.querySelectorAll(".place-card .badge--approx").length,
    legend: document.querySelector(".map-key")?.textContent?.replace(/\s+/g, " ").trim() ?? null,
    zonePaths: document.querySelectorAll(".map-approximate-zone").length,
    unconfirmedBubbles: document.querySelectorAll(".map-unconfirmed-wrap").length,
  }));
  await page.getByRole("button", { name: /filters/i }).tap();
  await page.waitForTimeout(400);
  await page.locator(".place-card__main").first().tap();
  await page.waitForTimeout(650);
  await shot(page, "phone-360-dark-detail");
  await runAxe(page, "phone-dark-detail");
  return { approx, axeAbout: axeAbout.map((v) => v.id), axeStartDark: axeStartDark.map((v) => v.id), axeFilters: axeFilters.map((v) => v.id) };
});

/* summary */
report.axeSummary = Object.fromEntries(
  Object.entries(report.axe).map(([key, value]) => [key, value.map((v) => `${v.id}:${v.impact}(${v.nodes})`)]),
);
report.axeViolationCount = Object.values(report.axe).reduce((total, list) => total + list.length, 0);
writeFileSync(join(OUT, "verify.json"), JSON.stringify(report, null, 2));
console.log("DONE", ROUND, "errors:", report.errors.length, "axeViolations:", report.axeViolationCount, "screens:", report.screenshots.length);
await browser.close();
