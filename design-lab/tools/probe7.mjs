import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadPlaywright, newMobileContext } from "./pw.mjs";

const OUT = "design-lab/runs/probe7";
mkdirSync(OUT, { recursive: true });
const URL = process.env.CF_URL ?? "http://127.0.0.1:4173/";
const LABEL = process.env.CF_LABEL ?? "prod";
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const report = { label: LABEL, url: URL };

// Reduced transparency emulation check (normal context).
{
  const context = await newMobileContext(browser, { width: 360, height: 740 });
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await page.goto(URL, { waitUntil: "load" });
  await page.waitForTimeout(600);
  await page.locator(".start-scroll .list-footer .text-button").tap();
  await page.waitForTimeout(300);
  const read = () =>
    page.evaluate(() => ({
      backdrop: getComputedStyle(document.querySelector(".dialog-backdrop")).backgroundColor,
      matches: window.matchMedia("(prefers-reduced-transparency: reduce)").matches,
    }));
  const initial = await read();
  await client.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "no-preference" }],
  });
  await page.waitForTimeout(150);
  const noPreference = await read();
  await client.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  await page.waitForTimeout(150);
  const reduce = await read();
  await client.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-contrast", value: "more" }],
  });
  await page.waitForTimeout(150);
  const contrast = await page.evaluate(() => ({
    matches: window.matchMedia("(prefers-contrast: more)").matches,
    btnBg: getComputedStyle(document.querySelector(".big-action--primary")).backgroundColor,
  }));
  report.transparency = { initial, noPreference, reduce, contrast };
  await context.close();
}

// CPU 4x run.
{
  const context = await newMobileContext(browser, { width: 360, height: 740 });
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
    } catch {}
    let last = performance.now();
    function frame(now) {
      window.__frames.push({ t: Math.round(now), gap: Math.round(now - last) });
      last = now;
      if (window.__frames.length < 6000) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  const t0 = Date.now();
  await page.goto(URL, { waitUntil: "load" });
  const loadMs = Date.now() - t0;
  await page.waitForTimeout(900);
  // Mark where interaction begins.
  await page.evaluate(() => {
    window.__markStart = Math.round(performance.now());
    window.__longTasks.length = 0;
    window.__frames.length = 0;
  });
  const t1 = Date.now();
  await page.getByRole("button", { name: /use my location/i }).tap();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".place-card:not(.place-card--skeleton)").length > 0 ||
      !!document.querySelector(".state-card--error"),
    undefined,
    { timeout: 40000 },
  );
  const firstCardMs = Date.now() - t1;
  const afterLocate = await page.evaluate(() => ({
    markStart: window.__markStart,
    now: Math.round(performance.now()),
    longTasks: window.__longTasks.slice(),
    cards: document.querySelectorAll(".place-card").length,
  }));
  await page.waitForTimeout(4000);
  await page.evaluate(() => {
    window.__longTasks.length = 0;
    window.__frames.length = 0;
    window.__interactStart = Math.round(performance.now());
  });
  const interaction = await page.evaluate(async () => {
    const sheet = document.querySelector(".sheet");
    const frames = [];
    const t = performance.now();
    document.querySelector(".place-card__main").click();
    for (let i = 0; i < 24; i += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      frames.push(Math.round(sheet.getBoundingClientRect().height));
    }
    return {
      start: Math.round(window.__interactStart),
      msTo24Frames: Math.round(performance.now() - t),
      heights: Array.from(new Set(frames)),
      longTasks: window.__longTasks.slice(),
      frames: window.__frames.slice().map((f) => f.gap),
      detailVisibleAtEnd: !!document.querySelector(".place-detail"),
    };
  });
  await page.waitForTimeout(1200);
  const afterInteract = await page.evaluate(() => {
    const gaps = window.__frames.map((f) => f.gap).sort((a, b) => a - b);
    return {
      frameCount: gaps.length,
      maxGap: gaps[gaps.length - 1] ?? null,
      p95Gap: gaps[Math.floor(gaps.length * 0.95)] ?? null,
      medianGap: gaps[Math.floor(gaps.length * 0.5)] ?? null,
      cardsInDom: document.querySelectorAll(".place-card").length,
    };
  });
  // Close the detail and measure the cost of landing back on the results list.
  await page.evaluate(() => {
    window.__longTasks.length = 0;
    window.__frames.length = 0;
    window.__closeStart = Math.round(performance.now());
  });
  const close = await page.evaluate(async () => {
    const sheet = document.querySelector(".sheet");
    const t = performance.now();
    const frames = [];
    document.querySelector(".back-button").click();
    for (let i = 0; i < 24; i += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      frames.push(Math.round(sheet.getBoundingClientRect().height));
    }
    return {
      start: Math.round(window.__closeStart),
      msTo24Frames: Math.round(performance.now() - t),
      heights: Array.from(new Set(frames)),
      longTasks: window.__longTasks.slice(),
      frames: window.__frames.slice().map((f) => f.gap),
      listVisibleAtEnd: !!document.querySelector(".place-card"),
    };
  });
  await page.waitForTimeout(1200);
  const afterClose = await page.evaluate(() => {
    const gaps = window.__frames.map((f) => f.gap).sort((a, b) => a - b);
    return {
      longTasks: window.__longTasks.slice(),
      frameCount: gaps.length,
      maxGap: gaps[gaps.length - 1] ?? null,
      p95Gap: gaps[Math.floor(gaps.length * 0.95)] ?? null,
      medianGap: gaps[Math.floor(gaps.length * 0.5)] ?? null,
      cardsInDom: document.querySelectorAll(".place-card").length,
      activeName: document.activeElement?.querySelector?.(".place-card__name")?.textContent ?? null,
    };
  });
  await page.screenshot({ path: join(OUT, `${LABEL}-cpu4x-detail.png`) });
  report.cpu = { loadMs, firstCardMs, afterLocate, interaction, afterInteract, close, afterClose };
  await context.close();
}

writeFileSync(join(OUT, `${LABEL}.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
