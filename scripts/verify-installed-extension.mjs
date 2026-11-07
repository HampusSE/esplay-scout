// Isolated test profile; never reuses the user's browser profile or credentials.
import { chromium } from "playwright";
import { resolve } from "node:path";
const extension = resolve("extension/dist");
let context;
try {
  if (
    !process.env.SCOUT_ESPLAY_TEST_URL ||
    !/^https:\/\/esplay\.com\/m\//.test(process.env.SCOUT_ESPLAY_TEST_URL)
  )
    throw Error("Ange SCOUT_ESPLAY_TEST_URL till en behörig Esplay-match.");
  context = await chromium.launchPersistentContext("", {
    executablePath:
      process.env.SCOUT_BROWSER_EXECUTABLE || chromium.executablePath(),
    headless: true,
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
  });
  const worker =
    context.serviceWorkers()[0] ||
    (await context.waitForEvent("serviceworker", { timeout: 10000 }));
  if (!worker.url().startsWith("chrome-extension://"))
    throw Error("Tillägget laddades inte");
  const page = await context.newPage();
  await page.goto(process.env.SCOUT_ESPLAY_TEST_URL || "https://esplay.com/", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page
    .locator('a.truncate[href^="/u/"]')
    .first()
    .waitFor({ timeout: 20000 });
  await page
    .locator(".esplay-scout-inline")
    .first()
    .waitFor({ timeout: 15000 });
  await page.waitForFunction(
    () => {
      const links = Array.from(
        document.querySelectorAll("div.truncate.pl-1.py-1 a.truncate"),
      ).filter((a) => a.textContent?.trim());
      return (
        links.length > 0 &&
        links.every((a) =>
          a.parentElement?.parentElement?.querySelector(".esplay-scout-inline"),
        )
      );
    },
    { timeout: 15000 },
  );
  const count = await page.locator(".esplay-scout-inline").count();
  const states = await page
    .locator(".esplay-scout-inline")
    .evaluateAll((nodes) =>
      nodes.map((n) =>
        n.shadowRoot?.textContent?.includes("offline")
          ? "offline"
          : "connected",
      ),
    );
  if (states.some((state) => state === "offline"))
    throw Error("Tillägget laddades men lokal scoutingdatabas kunde inte nås");
  await page.locator(".esplay-scout-inline").last().scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "test-results/installed-extension.png",
    fullPage: true,
  });
  console.log(
    JSON.stringify({ installed: true, inlineRows: count, status: "verified" }),
  );
} catch (error) {
  console.error(
    "Installationstest kunde inte slutföras: " +
      String(error.message).slice(0, 450),
  );
  process.exitCode = 1;
} finally {
  if (context) await context.close();
}
