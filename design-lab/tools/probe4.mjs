import { loadPlaywright, newDesktopContext } from "./pw.mjs";

const BASE = "http://127.0.0.1:5173/";
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const context = await newDesktopContext(browser, { width: 1280, height: 800 });
const page = await context.newPage();
const t0 = Date.now();
const reqs = [];
page.on("request", (r) => {
  if (/healthsites|overpass|opencity|nominatim|pmgsy|district|pincode/i.test(r.url())) {
    reqs.push({ t: Date.now() - t0, start: r.url().slice(0, 100) });
  }
});
page.on("requestfinished", async (r) => {
  if (/healthsites|overpass|opencity|nominatim/i.test(r.url())) {
    const resp = await r.response();
    reqs.push({ t: Date.now() - t0, done: r.url().slice(0, 100), status: resp?.status() });
  }
});
page.on("requestfailed", (r) => {
  if (/healthsites|overpass|opencity|nominatim/i.test(r.url())) {
    reqs.push({ t: Date.now() - t0, failed: r.url().slice(0, 100), err: r.failure()?.errorText });
  }
});
page.on("console", (m) => {
  if (m.type() === "error") console.log("console.error", m.text().slice(0, 200));
});
await page.goto(BASE, { waitUntil: "load" });
await page.waitForTimeout(700);
await page.locator("#place-search").click();
await page.locator("#place-search").fill("Connaught Place");
await page.locator(".sidebar .search-submit").click();
for (let i = 0; i < 14; i++) {
  await page.waitForTimeout(1500);
  const state = await page.evaluate(() => ({
    candidates: document.querySelectorAll(".candidate-option").length,
    heading: document.querySelector(".results-head h2")?.textContent ?? document.querySelector(".start-panel h2")?.textContent,
    sub: document.querySelector(".results-head p")?.textContent,
    cards: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
    status: Array.from(document.querySelectorAll(".source-status")).map((li) => li.textContent?.trim()),
    err: document.querySelector(".inline-error")?.textContent?.trim(),
  }));
  console.log("t+" + (Date.now() - t0), JSON.stringify(state));
  if (state.candidates > 0) break;
  if (state.cards > 0 && !/so far/.test(state.heading ?? "")) break;
}
console.log("requests", JSON.stringify(reqs, null, 1));
await browser.close();
