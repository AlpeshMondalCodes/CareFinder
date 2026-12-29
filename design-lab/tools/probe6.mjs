import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadPlaywright, newDesktopContext } from "./pw.mjs";

const OUT = "design-lab/runs/probe6";
mkdirSync(OUT, { recursive: true });
const BASE = "http://127.0.0.1:5173/";
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const context = await newDesktopContext(browser, { width: 1440, height: 900 });
const page = await context.newPage();
const t0 = Date.now();
const log = [];
page.on("framenavigated", () => log.push({ t: Date.now() - t0, event: "framenavigated" }));
await page.goto(BASE, { waitUntil: "domcontentloaded" });

let shotIdx = 0;
const sample = async (label) => {
  const info = await page.evaluate(() => {
    const sk = document.querySelector(".map-skeleton");
    const wrap = document.querySelector(".map-wrap");
    const lc = document.querySelector(".leaflet-container");
    const r = wrap?.getBoundingClientRect();
    const skR = sk?.getBoundingClientRect();
    const s = sk ? getComputedStyle(sk) : null;
    const grid = sk?.querySelector(".map-skeleton__grid");
    const gs = grid ? getComputedStyle(grid) : null;
    return {
      t: Math.round(performance.now()),
      ready: !!lc,
      skeleton: sk
        ? {
            cls: sk.className,
            bg: s.backgroundColor,
            opacity: s.opacity,
            z: s.zIndex,
            box: skR ? [Math.round(skR.x), Math.round(skR.y), Math.round(skR.width), Math.round(skR.height)] : null,
            gridDisplay: gs?.display ?? null,
          }
        : null,
      leaflet: lc
        ? {
            bg: getComputedStyle(lc).backgroundColor,
            tiles: document.querySelectorAll(".leaflet-tile-loaded").length,
            tileTotal: document.querySelectorAll(".leaflet-tile").length,
            box: (() => {
              const b = lc.getBoundingClientRect();
              return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
            })(),
          }
        : null,
      wrapBox: r ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] : null,
    };
  });
  log.push({ label, real: Date.now() - t0, ...info });
  const name = `load-${String(shotIdx).padStart(2, "0")}-${label}.png`;
  shotIdx += 1;
  await page.screenshot({ path: join(OUT, name) });
};

for (const [ms, label] of [
  [0, "dom"],
  [200, "200ms"],
  [380, "380ms"],
  [460, "460ms"],
  [560, "560ms"],
  [760, "760ms"],
  [1100, "1100ms"],
  [1800, "1800ms"],
  [3000, "3000ms"],
]) {
  const wait = ms - (Date.now() - t0);
  if (wait > 0) await page.waitForTimeout(wait);
  await sample(label);
}
writeFileSync(join(OUT, "probe6.json"), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
await browser.close();
