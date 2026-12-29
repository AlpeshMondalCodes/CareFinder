import { loadPlaywright, newMobileContext } from "./pw.mjs";

const BASE = process.env.CF_URL ?? "http://127.0.0.1:5173/";
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const context = await newMobileContext(browser, { width: 360, height: 740 });
const page = await context.newPage();
const client = await context.newCDPSession(page);
await page.goto(BASE, { waitUntil: "load" });
await page.waitForTimeout(600);
await page.getByRole("button", { name: /explore delhi/i }).tap();
await page.waitForFunction(() => document.querySelectorAll(".place-card:not(.place-card--skeleton)").length > 0, undefined, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(500);
const read = () =>
  page.evaluate(() => {
    const chip = document.querySelector(".chip");
    const card = document.querySelector(".place-card");
    const sheet = document.querySelector(".sheet");
    return {
      contrastMore: window.matchMedia("(prefers-contrast: more)").matches,
      chipBorder: chip ? getComputedStyle(chip).borderTopColor : null,
      cardBorder: card ? getComputedStyle(card).borderTopColor : null,
      sheetBorder: sheet ? getComputedStyle(sheet).borderTopColor : null,
    };
  });
const normal = await read();
await client.send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-contrast", value: "more" }],
});
await page.waitForTimeout(200);
const more = await read();
await client.send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-contrast", value: "more" }, { name: "prefers-reduced-motion", value: "reduce" }],
});
await page.waitForTimeout(200);
const reduced = await page.evaluate(() => ({
  reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  cardTransition: getComputedStyle(document.querySelector(".place-card")).transitionDuration,
  spinnerAnimation: (() => {
    const probe = document.createElement("span");
    probe.className = "spinner";
    document.body.appendChild(probe);
    const name = getComputedStyle(probe).animationName;
    probe.remove();
    return name;
  })(),
}));
console.log(JSON.stringify({ normal, more, reduced }, null, 1));
await browser.close();
