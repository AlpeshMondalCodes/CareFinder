import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadPlaywright, newMobileContext } from "./pw.mjs";

const OUT = "design-lab/runs/probe8";
mkdirSync(OUT, { recursive: true });
const URL = process.env.CF_URL ?? "http://127.0.0.1:4173/";
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const context = await newMobileContext(browser, { width: 360, height: 740 });
const page = await context.newPage();
const client = await context.newCDPSession(page);
await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
const t0 = Date.now();
const events = [];
const longTasks = [];
page.on("request", (req) => events.push({ t: Date.now() - t0, kind: "req", url: req.url().slice(0, 120) }));
page.on("response", async (res) => {
  events.push({
    t: Date.now() - t0,
    kind: "res",
    status: res.status(),
    url: res.url().slice(0, 120),
  });
});
page.on("requestfailed", (req) => events.push({ t: Date.now() - t0, kind: "fail", url: req.url().slice(0, 100) }));
await page.exposeFunction("__reportLongTask", (entry) => {
  longTasks.push({ ...entry, t: Date.now() - t0 });
});
await page.addInitScript(() => {
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__reportLongTask({
          start: Math.round(entry.startTime),
          duration: Math.round(entry.duration),
          name: entry.name,
          attribution: (entry.attribution ?? []).map((a) => ({
            name: a.name,
            entryType: a.entryType,
            containerType: a.containerType,
            containerUrl: String(a.containerUrl ?? "").slice(-70),
          })),
        });
      }
    }).observe({ type: "longtask", buffered: true });
  } catch {}
});
await page.goto(URL, { waitUntil: "load" });
await page.waitForTimeout(900);
await page.evaluate(() => {
  window.__cardsLog = [];
  const el = document.querySelector(".results-list") ?? document.body;
  const mo = new MutationObserver(() => {
    window.__cardsLog.push({ t: Math.round(performance.now()), cards: document.querySelectorAll(".place-card").length });
  });
  mo.observe(document.body, { childList: true, subtree: true });
});
const tTap = Date.now() - t0;
await page.getByRole("button", { name: /use my location/i }).tap();
await page.waitForFunction(() => document.querySelectorAll(".place-card").length > 0, undefined, { timeout: 40000 });
await page.waitForTimeout(9000);
const log = await page.evaluate(() => window.__cardsLog.filter((_, i, arr) => i === 0 || arr[i].cards !== arr[i - 1].cards).slice(0, 80));
writeFileSync(join(OUT, "probe8.json"), JSON.stringify({ tapAt: tTap, events: events.filter((e) => e.t >= tTap - 200), longTasks, cardsLog: log }, null, 2));
console.log("tapAt", tTap);
console.log("events:", JSON.stringify(events.filter((e) => e.t >= tTap - 100).slice(0, 80), null, 0));
console.log("longtasks:", JSON.stringify(longTasks.map((l) => ({ t: l.t, dur: l.duration, attr: l.attribution })), null, 1));
console.log("cardsLog changes:", JSON.stringify(log.slice(0, 30)));
await browser.close();
