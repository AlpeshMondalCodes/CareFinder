import { loadPlaywright, newMobileContext } from "./pw.mjs";

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const context = await newMobileContext(browser, { width: 360, height: 740 });
const page = await context.newPage();
page.on("console", (msg) => console.log("[console]", msg.type(), msg.text().slice(0, 200)));
page.on("requestfailed", (req) => console.log("[reqfail]", req.url().slice(0, 110), req.failure()?.errorText));
const t0 = Date.now();
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.screenshot({ path: "design-lab/runs/probe-start.png" });
console.log("start shot", Date.now() - t0);
const locBtn = page.getByRole("button", { name: /use my location/i }).first();
console.log("locate buttons:", await page.getByRole("button", { name: /use my location/i }).count());
await locBtn.click();
await page.waitForTimeout(1200);
await page.screenshot({ path: "design-lab/runs/probe-locating.png" });
for (let i = 0; i < 20; i++) {
  const cards = await page.locator(".result-card:not(.result-skeleton)").count();
  const heading = await page.locator(".cf-results-heading h2, .results-heading h2").first().textContent().catch(() => "");
  console.log("t+" + (Date.now() - t0), "cards", cards, "heading", heading);
  if (cards > 0 && i > 4) break;
  await page.waitForTimeout(1000);
}
await page.screenshot({ path: "design-lab/runs/probe-results.png" });
const firstCard = page.locator(".result-card:not(.result-skeleton)").first();
console.log("first card:", (await firstCard.innerText().catch(() => "")).replace(/\n/g, " | ").slice(0, 300));
console.log("data summary:", await page.locator(".data-panel summary").first().innerText().catch(() => "n/a"));
await browser.close();
