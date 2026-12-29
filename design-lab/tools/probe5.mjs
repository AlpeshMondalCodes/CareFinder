import { readFileSync } from "node:fs";
import { loadPlaywright, newMobileContext, newDesktopContext } from "./pw.mjs";

const BASE = "http://127.0.0.1:5173/";
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const axeSource = readFileSync("design-lab/vendor/axe.min.js", "utf8");

async function axe(page) {
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async () => {
    const res = await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    });
    return res.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.slice(0, 5).map((n) => ({ target: n.target, summary: n.failureSummary?.slice(0, 200) })),
    }));
  });
}

// phone live suggestions
{
  const context = await newMobileContext(browser, { width: 360, height: 740 });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("phone pageerror", e.message.slice(0, 200)));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  const start = await page.locator(".sheet").evaluate((el) => Math.round(el.getBoundingClientRect().height));
  await page.locator("#place-search").tap();
  await page.waitForTimeout(500);
  const focused = await page.locator(".sheet").evaluate((el) => Math.round(el.getBoundingClientRect().height));
  await page.locator("#place-search").fill("Connaught Place");
  await page.waitForSelector(".candidate-option", { timeout: 20000 });
  const candidateText = await page.locator(".candidate-option").first().textContent();
  await page.screenshot({ path: "design-lab/runs/probe/phone-live-suggestions.png" });
  const t0 = Date.now();
  await page.locator(".candidate-option").first().tap();
  await page.waitForSelector(".place-card:not(.place-card--skeleton)", { timeout: 30000 });
  const firstMs = Date.now() - t0;
  await page.waitForTimeout(1200);
  const head = await page.locator(".sheet-head h2").textContent();
  const sub = await page.locator(".sheet-head p").textContent();
  // open detail via card
  await page.locator(".place-card__main").first().tap();
  await page.waitForTimeout(600);
  await page.screenshot({ path: "design-lab/runs/probe/phone-live-detail.png" });
  await page.getByRole("button", { name: /^results$/i }).tap();
  await page.waitForTimeout(400);
  const violations = await axe(page);
  console.log("PHONE", JSON.stringify({ start, focused, candidateText, firstMs, head, sub, violations }));
  await context.close();
}

// desktop live suggestions + axe results
{
  const context = await newDesktopContext(browser, { width: 1440, height: 900 });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("pc pageerror", e.message.slice(0, 200)));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(700);
  const heroDup = await page.locator(".list-footer").count();
  await page.locator("#place-search").click();
  await page.locator("#place-search").fill("Connaught Place");
  await page.waitForSelector(".candidate-option", { timeout: 20000 });
  const cands = await page.locator(".candidate-option").count();
  await page.screenshot({ path: "design-lab/runs/probe/pc-live-suggestions.png" });
  await page.locator(".candidate-option").first().click();
  await page.waitForSelector(".place-card:not(.place-card--skeleton)", { timeout: 30000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "design-lab/runs/probe/pc-live-results.png" });
  const violations = await axe(page);
  const resultsFocus = await page.evaluate(() => document.activeElement?.tagName + "." + (document.activeElement?.className ?? ""));
  console.log("PC", JSON.stringify({ heroDup, cands, resultsFocus, violations }));
  await context.close();
}
await browser.close();
