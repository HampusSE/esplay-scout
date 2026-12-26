// Load the signed-out extension in a disposable profile. No real Esplay quota is used.
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";

const input = process.env.SCOUT_TEST_DEMO;
assert(input, "Set SCOUT_TEST_DEMO to a CS2 recording");
const extension = resolve(process.env.SCOUT_EXTENSION || "extension/dist");
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  viewport: { width: 1280, height: 840 },
  args: [
    "--disable-extensions-except=" + extension,
    "--load-extension=" + extension,
    "--host-resolver-rules=MAP * ~NOTFOUND",
    "--disable-background-networking",
  ],
});
try {
  await mkdir("test-results", { recursive: true });
  const errors = [];
  let requested = 0;
  const users = [
    { id: 12, team: 2, username: "Vinter" },
    { id: 13, team: 2, username: "Nova" },
  ];
  let steam = [1, 2];
  ctx.on("weberror", (e) => errors.push(e.error().message));
  await ctx.route(/^https?:/, (r) => {
    const url = new URL(r.request().url());
    if (url.hostname === "s3.eu-central-1.wasabisys.com")
      return r.fulfill({
        path: process.env.SCOUT_TEST_COMPRESSED || input,
        headers: { "access-control-allow-origin": "*" },
      });
    if (url.hostname !== "esplay.com") return r.abort();
    if (url.pathname === "/m/test-match")
      return r.fulfill({
        contentType: "text/html; charset=utf-8",
        body: "<main><div><h2>Lag B</h2></div></main>",
      });
    if (url.pathname === "/api/match/get")
      return r.fulfill({ json: { map_id: 5, users } });
    if (url.pathname === "/api/user/me")
      return r.fulfill({ status: 401, json: {} });
    if (url.pathname === "/api/profile/get") {
      const i = Number(url.searchParams.get("id")) - 12;
      return r.fulfill({ json: { ...users[i], steamid: steam[i] } });
    }
    if (url.pathname === "/api/profile/matches/list")
      return r.fulfill({
        json: [{ id: "HqNMKdNpvGHh", flags: 128, map_id: 5 }],
      });
    if (url.pathname === "/api/match/demo/download") {
      requested++;
      return r.fulfill({
        json: "https://s3.eu-central-1.wasabisys.com/synthetic/recording.dem",
      });
    }
    return r.fulfill({ status: 404, json: {} });
  });
  const w =
    ctx.serviceWorkers()[0] ||
    (await ctx.waitForEvent("serviceworker", { timeout: 8000 }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(7500);
  await page.goto(new URL("/dashboard.html", w.url()).href);
  await expect(page.locator("#browser-files")).toHaveCount(1);
  await expect(page.locator("body")).not.toContainText("inbjudningskod");
  await page.screenshot({
    path: "test-results/library.png",
    animations: "disabled",
  });
  const file = page.locator("#browser-files");
  const status = page.locator("#import-status");
  await file.setInputFiles({
    name: "broken.dem",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("nonsense"),
  });
  await expect(status).toContainText("misslyckades");
  await file.setInputFiles(input);
  await expect(status).toContainText("1 ny match", { timeout: 60000 });
  const game = await page.evaluate(async () => {
    const [g] = (await chrome.storage.local.get("scoutRecordings"))
      .scoutRecordings;
    return {
      map: g.map,
      rounds: g.rounds,
      ids: Object.keys(g.players).sort(
        (a, b) => g.players[b].ct.rounds - g.players[a].ct.rounds,
      ),
      openings: Object.values(g.players).reduce(
        (s, p) => s + p.ct.openings + p.t.openings,
        0,
      ),
      positions: Object.values(g.players).reduce(
        (s, p) =>
          s +
          Object.keys(p.ct.places[20]).length +
          Object.keys(p.t.places[20]).length,
        0,
      ),
    };
  });
  assert.equal(game.map, "de_mirage");
  assert(
    game.rounds > 0 &&
      game.positions > 0 &&
      game.openings > 0 &&
      game.openings <= game.rounds * 2,
  );
  await expect(page.locator("#players button")).toHaveCount(game.ids.length);
  await page.locator("#players button").first().click();
  await expect(page.locator("#profile")).toContainText("duell");
  await file.setInputFiles(process.env.SCOUT_TEST_COMPRESSED || input);
  await expect(status).toContainText("1 redan sparad", { timeout: 60000 });
  steam = game.ids
    .slice(0, 2)
    .map((id) => Number(BigInt(id) - 76561197960265728n));
  const match = await ctx.newPage();
  await match.goto("https://esplay.com/m/test-match");
  await match.getByRole("button", { name: "Matchöversikt för lag B" }).click();
  const brief = match.locator("#esplay-scout-brief");
  await expect(brief).toContainText("Enbart en match", { timeout: 9000 });
  await match.keyboard.press("Escape");
  const planning = ctx.waitForEvent("page", { timeout: 10000 });
  await match.getByRole("button", { name: "Hämta demos från Lag B" }).click();
  const choice = await planning;
  await expect(choice.locator("#team-list label")).toHaveCount(1);
  await expect(choice.locator("#team-list")).toContainText("Vinter, Nova");
  await expect(choice.locator("#fetch-team")).toHaveText("Hämta 1 demo");
  await choice.screenshot({
    path: "test-results/confirm-demo.png",
    animations: "disabled",
  });
  assert.equal(requested, 0);
  // Intercept the optional browser prompt only inside this disposable test page.
  await choice.evaluate(() => {
    chrome.permissions.request = async () => false;
  });
  await choice.locator("#fetch-team").click();
  await expect(choice.locator("#team-status")).toContainText("filserver");
  assert.equal(requested, 0);
  await choice.evaluate(() => {
    chrome.permissions.request = async () => true;
  });
  await choice.locator("#fetch-team").click();
  await expect(choice.locator("#import-status")).toContainText(
    "1 redan sparad",
    { timeout: 20000 },
  );
  assert.equal(requested, 1);
  await expect(choice.locator("#team-list")).toContainText("Sparad");
  await choice.reload();
  await expect(choice.locator("#team-list input")).toBeDisabled();
  await expect(choice.locator("#fetch-team")).toBeDisabled();
  await page.bringToFront();
  await page.locator("#saved-count").click();
  await page.getByText("Ta bort", { exact: true }).click();
  await page.getByText("Bekräfta", { exact: true }).click();
  await expect(page.locator("#saved-count")).toContainText("Inga sparade");
  await expect(page.locator("#roster")).toBeHidden();
  await expect(choice.locator("#team-list input")).toBeEnabled();
  await expect(choice.locator("#team-list input")).not.toBeChecked();
  assert.equal(requested, 1);
  assert.deepEqual(errors, []);
  console.log(
    "Browser library OK:",
    game.rounds,
    "rounds,",
    game.ids.length,
    "players,",
    game.openings / 2,
    "opening duels. Import, duplicate, lobby, team preview, delete.",
  );
} finally {
  await ctx.close();
}
