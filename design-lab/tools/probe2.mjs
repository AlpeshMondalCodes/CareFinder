import { mkdirSync, readFileSync } from "node:fs";
import { loadPlaywright, newMobileContext, newDesktopContext } from "./pw.mjs";

mkdirSync("design-lab/runs/probe", { recursive: true });
const BASE = "http://127.0.0.1:5173/";
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const axeSource = readFileSync("design-lab/vendor/axe.min.js", "utf8");

// Phone: cluster geometry + axe detail
{
  const context = await newMobileContext(browser, { width: 360, height: 740 });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: /use my location/i }).tap();
  await page.waitForSelector(".place-card:not(.place-card--skeleton)", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const geometry = await page.evaluate(() =>
    Array.from(document.querySelectorAll(".map-cluster-wrap, .map-pin-wrap")).map((el) => {
      const r = el.getBoundingClientRect();
      const inner = el.querySelector(".map-cluster, .map-pin");
      const ir = inner?.getBoundingClientRect();
      return {
        cls: el.className,
        text: el.textContent?.trim(),
        wrap: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        inner: ir ? [Math.round(ir.x), Math.round(ir.y), Math.round(ir.width), Math.round(ir.height)] : null,
      };
    }),
  );
  console.log("clusters", JSON.stringify(geometry));
  await page.addScriptTag({ content: axeSource });
  const violations = await page.evaluate(async () => {
    const res = await axe.run(document, { runOnly: { type: "rule", values: ["target-size"] } });
    return res.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => ({ target: n.target, html: n.html.slice(0, 160), summary: n.failureSummary, any: n.any })),
    }));
  });
  console.log("axe target-size", JSON.stringify(violations, null, 2));
  // detail screenshots
  await page.locator(".place-card__main").first().tap();
  await page.waitForTimeout(700);
  await page.screenshot({ path: "design-lab/runs/probe/phone-detail.png" });
  await context.close();
}

// Desktop search network timing
{
  const context = await newDesktopContext(browser, { width: 1280, height: 800 });
  const page = await context.newPage();
  const t0 = Date.now();
  const reqs = [];
  page.on("request", (r) => {
    if (r.url().includes("healthsites") || r.url().includes("overpass") || r.url().includes("opencity") || r.url().includes("nominatim")) {
      reqs.push({ t: Date.now() - t0, method: r.method(), url: r.url().slice(0, 130) });
    }
  });
  page.on("requestfinished", (r) => {
    if (r.url().includes("healthsites") || r.url().includes("overpass") || r.url().includes("opencity") || r.url().includes("nominatim")) {
      reqs.push({ t: Date.now() - t0, done: r.url().slice(0, 90), status: "finished" });
    }
  });
  page.on("requestfailed", (r) => {
    if (r.url().includes("healthsites") || r.url().includes("overpass") || r.url().includes("opencity") || r.url().includes("nominatim")) {
      reqs.push({ t: Date.now() - t0, failed: r.url().slice(0, 90), err: r.failure()?.errorText });
    }
  });
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  await page.locator("#place-search").click();
  await page.locator("#place-search").fill("Connaught Place");
  await page.locator(".sidebar .search-submit").click();
  await page.waitForSelector(".candidate-option", { timeout: 15000 });
  console.log("candidates:", await page.locator(".candidate-option").allTextContents());
  await page.locator(".candidate-option").first().click();
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(2500);
    const state = await page.evaluate(() => ({
      heading: document.querySelector(".results-head h2")?.textContent,
      sub: document.querySelector(".results-head p")?.textContent,
      cards: document.querySelectorAll(".place-card:not(.place-card--skeleton)").length,
    }));
    console.log("t+" + (Date.now() - t0), JSON.stringify(state));
    if (!/so far/.test(state.heading ?? "")) break;
  }
  console.log("requests", JSON.stringify(reqs, null, 1));
  await context.close();
}
await browser.close();
