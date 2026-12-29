import { mkdirSync } from "node:fs";
import { loadPlaywright, newMobileContext, newDesktopContext } from "./pw.mjs";

const outDir = "design-lab/runs/probe";
mkdirSync(outDir, { recursive: true });
const base = process.env.BASE_URL ?? "http://127.0.0.1:5173/";

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });

async function phone() {
  const context = await newMobileContext(browser, { width: 390, height: 844 });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") console.log("[phone console]", msg.type(), msg.text().slice(0, 200));
  });
  page.on("pageerror", (err) => console.log("[phone pageerror]", String(err).slice(0, 240)));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}/phone-start.png` });
  console.log("phone start: sheet height", await page.locator(".sheet").evaluate((el) => el.getBoundingClientRect().height));
  await page.getByRole("button", { name: /use my location/i }).click();
  await page.waitForSelector(".place-card:not(.place-card--skeleton)", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/phone-results.png` });
  console.log("phone results: cards", await page.locator(".place-card:not(.place-card--skeleton)").count());
  const firstName = await page.locator(".place-card__name").first().textContent().catch(() => "n/a");
  console.log("first card:", firstName);
  await page.locator(".place-card__main").first().click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${outDir}/phone-detail.png` });
  console.log("detail name:", await page.locator(".detail-name").textContent().catch(() => "n/a"));
  await page.getByRole("button", { name: /^results$/i }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/phone-back.png` });
  await context.close();
}

async function desktop() {
  const context = await newDesktopContext(browser, { width: 1440, height: 900 });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") console.log("[desktop console]", msg.type(), msg.text().slice(0, 200));
  });
  page.on("pageerror", (err) => console.log("[desktop pageerror]", String(err).slice(0, 240)));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}/pc-start.png` });
  await page.getByRole("button", { name: /use my location/i }).click();
  await page.waitForSelector(".place-card:not(.place-card--skeleton)", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/pc-results.png` });
  console.log("pc results: cards", await page.locator(".place-card:not(.place-card--skeleton)").count());
  await page.locator(".place-card__main").first().click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${outDir}/pc-detail.png` });
  console.log("pc inspector:", await page.locator(".inspector .detail-name").textContent().catch(() => "n/a"));
  await context.close();
}

await phone();
await desktop();
await browser.close();
console.log("done");
