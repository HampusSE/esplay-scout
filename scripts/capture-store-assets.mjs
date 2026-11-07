// Screenshots use explicit demonstration data, never user names or private games.
import { chromium } from "playwright";
import { mkdir, readFile } from "node:fs/promises";
const out = "release/store";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  const users = Array.from({ length: 10 }, (_, i) => ({
    id: i + 1,
    username: [
      "Amber",
      "Birch",
      "Cedar",
      "Dawn",
      "Echo",
      "Flint",
      "Grove",
      "Hazel",
      "Iris",
      "Jade",
    ][i],
    team: i < 5 ? 1 : 2,
  }));
  const rows = (team) =>
    users
      .filter((u) => u.team === team)
      .map(
        (u) =>
          `<div class="truncate pl-1 py-1 player"><div><div><a class="truncate" href="/u/${u.username}">${u.username}</a></div></div></div>`,
      )
      .join("");
  await page.route("https://esplay.com/m/scout-store-demo", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<html lang="sv"><meta charset="utf-8"><style>body{margin:0;background:#101319;color:#e6e8ef;font:16px system-ui}header{padding:24px 86px;border-bottom:1px solid #303540;display:flex;justify-content:space-between}main{max-width:1000px;margin:50px auto}h1{font-size:40px;margin-bottom:8px}.note{color:#d9bb85}.teams{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:28px}.team{background:#171c25;padding:24px;border:1px solid #303540;border-radius:14px}.player{padding:17px 12px;border-top:1px solid #2c3340;min-height:43px}a{color:#eee;text-decoration:none;font-weight:600}.map{border:1px solid #52633f;border-radius:8px;padding:10px 16px;color:#b6db88}h2{font-size:18px;margin:0 0 20px}</style><header><strong>Demonstrationslobby</strong><span class="map">Mirage · kartan är vald</span></header><main><h1>Scouting före matchstart.</h1><p class="note">Demonstrationsdata — detta är inte en riktig match.</p><p>Scout är fristående och inte skapat av eller anslutet till Esplay.</p><div class="teams"><section class="team"><h2>Lag Amber</h2>${rows(1)}</section><section class="team"><h2>Lag Flint</h2>${rows(2)}</section></div></main></html>`,
    }),
  );
  await page.route("https://esplay.com/api/match/get*", (r) =>
    r.fulfill({ json: { map_id: 5, users } }),
  );
  await page.route("https://esplay.com/api/user/me*", (r) =>
    r.fulfill({ json: { id: 1 } }),
  );
  await page.goto("https://esplay.com/m/scout-store-demo");
  await page.evaluate(() => {
    window.chrome = {
      storage: {
        local: { get: async () => ({}), set: async () => {} },
        onChanged: { addListener: () => {} },
      },
      runtime: {
        lastError: null,
        onMessage: { addListener: () => {} },
        sendMessage: (m, cb) => {
          if (m.type === "maps")
            return cb({
              ok: true,
              data: { de_mirage: { esplay_id: 5, name: "Mirage" } },
            });
          if (m.type === "pipelinePlan")
            return cb({
              ok: true,
              data: { jobs: [], reason: "Demonstrationsdata" },
            });
          cb({
            ok: true,
            data: {
              status: "ready",
              text: "Window vid 20 s · Första duellen 20 %",
              tags: ["Window vid 20 s", "Första duellen 20 %"],
              matches: 3,
              metrics: [
                {
                  metric: "position_20s",
                  value: "Window",
                  denominator: 30,
                  confidence: "måttligt underlag",
                  sufficient: true,
                },
              ],
            },
          });
        },
      },
    };
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  await page.locator(".esplay-scout-inline").first().waitFor();
  await page.screenshot({ path: out + "/01-lobby.png" });
  await page.getByRole("button", { name: "Esplay Scout", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("dialog").evaluate(async (dialog) => {
    await Promise.all(
      dialog.getAnimations().map((animation) => animation.finished),
    );
  });
  await page.screenshot({ path: out + "/02-settings.png" });
  console.log("Butiksbilder skapade med tydligt märkta demonstrationsdata.");
} finally {
  await browser.close();
}
