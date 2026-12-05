import { chromium } from "playwright";

import { resolve } from "node:path";

import { mkdir, mkdtemp, cp, readFile, writeFile, rm } from "node:fs/promises";

import { tmpdir } from "node:os";

const scout = resolve("extension/dist"),
  enhancer = resolve(
    process.env.SCOUT_ENHANCER_PATH || "../../work/enhancer-official/package",
  );

const url = process.env.SCOUT_ESPLAY_TEST_URL;
if (!url || !/^https:\/\/esplay\.com\/m\//.test(url))
  throw Error("Ange SCOUT_ESPLAY_TEST_URL till en behörig Esplay-match.");
const executablePath =
  process.env.SCOUT_BROWSER_EXECUTABLE ||
  "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe";

await mkdir("test-results", { recursive: true });

for (const label of [
  "scout-only",
  "both-default",
  "enhancer-first",
  "scout-first",
]) {
  const temporary = await mkdtemp(resolve(tmpdir(), "scout-compat-"));

  let order = label === "scout-only" ? [scout] : [enhancer, scout];

  // Only test copies receive a startup delay; production packages are never changed.

  if (label.endsWith("-first")) {
    const delayed = label === "scout-first" ? enhancer : scout;
    const copy = resolve(temporary, "delayed");
    await cp(delayed, copy, { recursive: true });
    const manifest = JSON.parse(
      await readFile(resolve(copy, "manifest.json"), "utf8"),
    );
    for (const file of manifest.content_scripts.flatMap((s) => s.js)) {
      const target = resolve(copy, file);
      await writeFile(
        target,
        "setTimeout(()=>{\n" + (await readFile(target, "utf8")) + "\n},3000);",
      );
    }
    order = order.map((e) => (e === delayed ? copy : e));
  }

  const context = await chromium.launchPersistentContext("", {
    executablePath,
    headless: true,
    viewport: { width: 1440, height: 1000 },
    args: [
      `--disable-extensions-except=${order.join(",")}`,
      `--load-extension=${order.join(",")}`,
    ],
  });

  try {
    await context.addInitScript(() => {
      const w = window;
      w.scoutTestOrder = [];
      new MutationObserver(() => {
        for (const [id, name] of [
          ["esplay-scout-root", "scout"],
          ["esplay-enhancer-runtime-root", "enhancer"],
        ])
          if (document.getElementById(id) && !w.scoutTestOrder.includes(name))
            w.scoutTestOrder.push(name);
      }).observe(document, { subtree: true, childList: true });
    });

    const page = await context.newPage();
    await page.goto("https://esplay.com/", { waitUntil: "domcontentloaded" });
    await page
      .getByRole("button", { name: "Esplay Scout", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Esplay Scout inställningar" })
      .waitFor();
    await page.getByRole("button", { name: "Stäng inställningar" }).click();
    if (order.length > 1) {
      await page.locator(".ee-rail-in").first().waitFor();
      await page.waitForFunction(() => {
        const rail = document
            .querySelector(".ee-rail-in")
            ?.getBoundingClientRect(),
          scout = document
            .querySelector("#esplay-scout-root")
            ?.getBoundingClientRect();
        return (
          rail &&
          scout &&
          Math.abs(rail.left - scout.left) < 1 &&
          Math.abs(rail.width - scout.width) < 1 &&
          Math.abs(rail.bottom + 8 - scout.top) < 1
        );
      });
    }
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/homepage-${label}.png` });
    await page.goto(url, { waitUntil: "domcontentloaded" });

    await page
      .locator(".esplay-scout-inline")
      .first()
      .waitFor({ timeout: 20000 });

    if (order.length > 1)
      await page
        .locator('[data-component-id^="match-player-stats_"]')
        .first()
        .waitFor({ timeout: 20000 });

    await page.waitForTimeout(2000);
    const startupOrder = await page.evaluate(() => window.scoutTestOrder);
    if (label.endsWith("-first") && startupOrder[0] !== label.split("-")[0])
      throw Error(
        "Expected controlled startup order: " + label + " got " + startupOrder,
      );

    await page.waitForFunction(() => {
      const anchors=[...document.querySelectorAll('div.truncate.pl-1.py-1 a.truncate[href^="/u/"]')].filter(a=>a.textContent?.trim() && a.getClientRects().length);
      return anchors.length>=10 && anchors.every(a=>a.closest('div.truncate.pl-1.py-1')?.querySelector('.esplay-scout-inline'));
    },{},{timeout:20000});
    const visiblePlayers=await page.locator('div.truncate.pl-1.py-1 a.truncate[href^="/u/"]').filter({visible:true}).count();
    const inlineRows=await page.locator('.esplay-scout-inline').count();
    if(inlineRows!==visiblePlayers)throw Error(label+": roster rows="+visiblePlayers+", scouting rows="+inlineRows);

    if (
      await page
        .locator(".esplay-scout-inline")
        .filter({ hasText: "offline" })
        .count()
    )
      throw Error("Backend offline");

    await page
      .getByRole("button", { name: "Esplay Scout", exact: true })
      .click();

    const panel = page.getByRole("dialog", {
      name: "Esplay Scout inställningar",
    });
    await panel.waitFor();

    await panel.locator('select[name="size"]').selectOption("12");

    await panel.getByRole("button", { name: "Stäng inställningar" }).click();

    await page
      .getByRole("button", { name: "Esplay Scout", exact: true })
      .click();

    if ((await panel.locator('select[name="size"]').inputValue()) !== "12")
      throw Error("Settings not retained");

    await page.waitForTimeout(250);
    await page.screenshot({
      path: `test-results/compatibility-${label}-panel.png`,
    });

    await panel.getByRole("button", { name: "Stäng inställningar" }).click();

    await page.reload({ waitUntil: "domcontentloaded" });
    if (order.length > 1)
      await page
        .locator('[data-component-id^="match-player-stats_"]')
        .first()
        .waitFor({ timeout: 20000 });
    await page.locator(".esplay-scout-inline").first().waitFor();

    await page
      .getByRole("button", { name: "Esplay Scout", exact: true })
      .click();

    if ((await page.locator('select[name="size"]').inputValue()) !== "12")
      throw Error("Storage not persisted");

    await page.getByRole("button", { name: "Stäng inställningar" }).click();

    await page.waitForFunction(
      () => document.querySelectorAll(".esplay-scout-inline").length === 10,
    );
    const geometry = await page.evaluate(() => {
      const hosts = [...document.querySelectorAll(".esplay-scout-inline")];
      const collisions = hosts.filter((h) => {
        const r = h.getBoundingClientRect();
        return [
          ...document.querySelectorAll(
            '[data-component-id^="match-player-stats_"]',
          ),
        ].some((e) => {
          const s = e.getBoundingClientRect();
          return (
            r.width &&
            r.height &&
            s.width &&
            s.height &&
            r.left < s.right &&
            r.right > s.left &&
            r.top < s.bottom &&
            r.bottom > s.top
          );
        });
      });
      return {
        rows: hosts.length,
        collisions: collisions.length,
        enhancerStats: document.querySelectorAll(
          '[data-component-id^="match-player-stats_"]',
        ).length,
      };
    });

    if (geometry.collisions) throw Error("Inline overlaps Enhancer");

    await page.screenshot({
      path: `test-results/compatibility-${label}.png`,
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await page
      .getByRole("button", { name: "Esplay Scout", exact: true })
      .click();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `test-results/compatibility-${label}-mobile.png`,
    });
    await page.getByRole("button", { name: "Stäng inställningar" }).click();

    await page.evaluate(() => {
      history.pushState({}, "", "/u/scout-cleanup-check");
    });

    await page.waitForTimeout(1000);
    if ((await page.locator("#esplay-scout-root").count()) !== 1)
      throw Error("Site settings launcher disappeared");
    if (await page.locator(".esplay-scout-inline").count())
      throw Error("Cleanup failed");

    console.log(
      JSON.stringify({
        scenario: label,
        ...geometry,
        startupOrder,
        settingsPersistence: true,
        mobile: true,
        cleanup: true,
      }),
    );
  } finally {
    await context.close();
    await rm(temporary, { recursive: true, force: true });
  }
}
