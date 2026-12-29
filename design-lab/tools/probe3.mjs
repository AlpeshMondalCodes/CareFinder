import { readFileSync } from "node:fs";
import { loadPlaywright, newMobileContext } from "./pw.mjs";

const BASE = "http://127.0.0.1:5173/";
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const axeSource = readFileSync("design-lab/vendor/axe.min.js", "utf8");
const context = await newMobileContext(browser, { width: 360, height: 740 });
const page = await context.newPage();
await page.goto(BASE, { waitUntil: "load" });
await page.waitForTimeout(700);
await page.getByRole("button", { name: /use my location/i }).tap();
await page.waitForFunction(() => {
  const h = document.querySelector(".sheet-head h2");
  return h && !/so far/i.test(h.textContent ?? "");
}, undefined, { timeout: 45000 }).catch(() => {});
await page.waitForTimeout(300);
await page.addScriptTag({ content: axeSource });
const result = await page.evaluate(async () => {
  const res = await axe.run(document, { runOnly: { type: "rule", values: ["target-size"] } });
  const els = Array.from(document.querySelectorAll(".map-cluster-wrap, .map-pin-wrap")).map((el) => {
    const r = el.getBoundingClientRect();
    return [el.textContent?.trim(), Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  });
  return {
    violations: res.violations.map((v) => v.nodes.map((n) => ({ target: n.target, html: n.html.slice(0, 220), summary: n.failureSummary }))),
    els,
  };
});
console.log(JSON.stringify(result, null, 2));
await page.screenshot({ path: "design-lab/runs/probe/axe-timing.png" });
await browser.close();
