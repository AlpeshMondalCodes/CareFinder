import { mkdirSync } from "node:fs";
import { loadPlaywright, newMobileContext } from "./pw.mjs";

mkdirSync("design-lab/runs/probe", { recursive: true });
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const context = await newMobileContext(browser, { width: 390, height: 844 });
const page = await context.newPage();
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
for (const delay of [100, 250, 500, 900, 1500, 2500]) {
  await page.waitForTimeout(delay === 100 ? 100 : 0);
  const state = await page.evaluate(() => {
    const sk = document.querySelector(".map-skeleton");
    const mapWrap = document.querySelector(".map-wrap");
    const key = document.querySelector(".map-key");
    const controls = document.querySelector(".leaflet-control-container");
    const rect = (el) => (el ? el.getBoundingClientRect().toJSON() : null);
    return {
      skeleton: !!sk,
      skeletonRect: rect(sk),
      skeletonDisplay: sk ? getComputedStyle(sk).display : null,
      skeletonBg: sk ? getComputedStyle(sk).backgroundColor : null,
      label: document.querySelector(".map-skeleton__label")?.textContent ?? null,
      mapWrap: rect(mapWrap),
      mapWrapChildren: mapWrap ? mapWrap.children.length : 0,
      key: !!key,
      controls: !!controls,
      leaflet: !!document.querySelector(".leaflet-container"),
      attribution: document.querySelector(".leaflet-control-attribution")?.innerText ?? null,
    };
  });
  console.log("t+" + delay, JSON.stringify(state));
  if (delay === 500) await page.screenshot({ path: "design-lab/runs/probe/early-500.png" });
  await page.waitForTimeout(delay === 100 ? 150 : delay === 250 ? 250 : 400);
}
await page.screenshot({ path: "design-lab/runs/probe/early-end.png" });
await browser.close();
