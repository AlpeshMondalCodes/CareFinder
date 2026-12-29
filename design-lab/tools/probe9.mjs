import { loadPlaywright, newDesktopContext } from "./pw.mjs";

const BASE = process.env.CF_URL ?? "http://127.0.0.1:5173/";
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ headless: true });
const context = await newDesktopContext(browser, { width: 1440, height: 900 });
const page = await context.newPage();
await page.goto(BASE, { waitUntil: "load" });
await page.waitForTimeout(700);
const describe = () =>
  page.evaluate(() => {
    const a = document.activeElement;
    return { tag: a?.tagName, cls: String(a?.className ?? "").slice(0, 40), text: a?.textContent?.trim().slice(0, 40) };
  });
await page.locator(".sidebar-foot .text-button").focus();
console.log("after focus():", await describe());
await page.locator(".sidebar-foot .text-button").click();
await page.waitForTimeout(300);
console.log("after open click:", await describe());
await page.keyboard.press("Escape");
await page.waitForTimeout(50);
console.log("after escape 50ms:", await describe());
await page.waitForTimeout(400);
console.log("after escape 450ms:", await describe());
// Keyboard open: focus trigger, press Enter.
await page.locator(".sidebar-foot .text-button").focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
console.log("keyboard open:", await describe());
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
console.log("keyboard close:", await describe());
// Shortcuts dialog: opens focused on its close button, Escape returns to trigger.
await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
await page.waitForTimeout(300);
console.log("shortcuts open:", await describe());
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
console.log("shortcuts close:", await describe());
await browser.close();
