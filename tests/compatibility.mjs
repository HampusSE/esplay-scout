// Usage: node tests/compatibility.mjs <path to Overtime's unpacked extension>
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { mkdir, readFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";

const overtime = resolve(process.argv[2] || "");
const scout = resolve(process.env.SCOUT_EXTENSION || "extension/dist");
const manifest = JSON.parse(
  await readFile(resolve(overtime, "manifest.json"), "utf8"),
);
assert.match(manifest.name, /Overtime/);
const users = [
  "Olle",
  "Juni",
  "Lo",
  "Ebbe",
  "Nova",
  "Vinter",
  "Vide",
  "Lykke",
  "Mio",
  "Saga",
].map((username, i) => ({ id: 41 + i, username, team: i < 5 ? 1 : 2 }));
const areas = ["Window", "Connector", "A ramp", "Short", "B site"];
const html =
  '<!doctype html><meta charset="utf-8"><style>body{background:#101112;color:white;font:16px system-ui}main{max-width:860px;margin:80px auto} .teams{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:22px}.slot{background:#1b1b1b;margin:5px 0;padding:10px;display:flex;align-items:center;gap:12px}a{color:white;text-decoration:none}.bg-cover{display:block;width:24px;height:24px;background:#888;border-radius:4px}</style><main id="main"><div class="root-outlet"><div class="teams">' +
  [1, 2]
    .map(
      (n) =>
        "<section><h2>Lag " +
        (n === 1 ? "A" : "B") +
        "</h2>" +
        users
          .filter((u) => u.team === n)
          .map(
            ({ username: p }) =>
              '<div class="slot h-[52px]"><a href="/u/' +
              p +
              '"><i class="bg-cover"></i></a><div class="truncate pl-1 py-1"><div><div><a class="truncate" href="/u/' +
              p +
              '">' +
              p +
              "</a></div></div></div></div>",
          )
          .join("") +
        "</section>",
    )
    .join("") +
  "</div></div></main>";
function report(url) {
  const i = Number(
    BigInt(url.searchParams.get("player_id").replace("esplay:", "")) % 5n,
  );
  const area = url.searchParams.get("side") === "t" ? "Palace" : areas[i];
  const status = i === 4 ? "single_match" : "ready";
  const metric = (metric, value, numerator) => ({
    metric,
    value,
    numerator,
    denominator: i === 4 ? 8 : 30,
    sufficient: i !== 4,
    date_range: [new Date().toISOString(), new Date().toISOString()],
    matches: i === 4 ? 1 : 5,
  });
  const metrics = [
    metric("position_10s", "Mid", 4),
    metric("position_20s", area, i === 4 ? 5 : 21 - i),
    metric("position_30s", "Jungle", 6),
    metric("opening_duel", "Deltar", 2 + i),
    metric("damage_0_20s", "Gör skada", 7 - i),
  ];
  return {
    status,
    text: area + " vid 20 s",
    tags: [area + " vid 20 s"],
    matches: i === 4 ? 1 : 5,
    freshness: i === 3 ? "stale" : "recent",
    metrics,
    latest_match:
      i === 4
        ? { metrics, tags: [area + " vid 20 s"] }
        : {
            played_at: "2026-11-25",
            tags: ["Connector vid 20 s"],
            metrics: [
              {
                ...metric("position_20s", "Connector", 4),
                denominator: 6,
                sufficient: false,
              },
            ],
          },
  };
}
const backend = createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:8000");
  res.setHeader("Content-Type", "application/json");
  if (url.pathname === "/api/scouting") res.end(JSON.stringify(report(url)));
  else if (url.pathname === "/api/maps") res.end("{}");
  else {
    res.statusCode = 404;
    res.end("{}");
  }
});
backend.listen(8000, "127.0.0.1");
await once(backend, "listening");
async function run(paths, round) {
  const ctx = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    viewport: { width: 1280, height: 840 },
    args: [
      "--disable-extensions-except=" + paths,
      "--load-extension=" + paths,
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      "--disable-background-networking",
    ],
  });
  try {
    const errors = [];
    ctx.on("weberror", (e) => errors.push(e.error().message));
    await ctx.route(/^https?:\/\//, (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === "127.0.0.1" && url.port === "8000")
        return route.continue();
      if (url.hostname !== "esplay.com") return route.abort();
      if (url.pathname.startsWith("/m/"))
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: html,
        });
      if (url.pathname === "/api/match/get")
        return route.fulfill({ json: { map_id: 5, users } });
      if (url.pathname === "/api/user/me")
        return route.fulfill({ json: { id: 41 } });
      if (url.pathname === "/api/profile/matches/list") {
        const id = Number(url.searchParams.get("id"));
        return route.fulfill({
          json: [0, 1, 2].map((n) => ({
            id: "past-" + (id < 46 ? "A" : "B") + n,
            map_id: 5,
            size: 10,
            team: id < 46 ? 1 : 2,
            score_1: 13,
            score_2: 9,
          })),
        });
      }
      if (url.pathname === "/api/profile/get") {
        const u = users.find(
          (p) =>
            p.username === url.searchParams.get("username") ||
            String(p.id) === url.searchParams.get("id"),
        );
        if (u) return route.fulfill({ json: { ...u, steamid: 1000 + u.id } });
      }
      return route.fulfill({ json: [] });
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    await page.goto("https://esplay.com/m/test-two");
    await page.bringToFront();
    await expect(page.locator(".hs-stat")).toHaveCount(10);
    await expect(page.locator(".esplay-scout-inline")).toHaveCount(0);
    await expect(page.locator("#hs-radar")).toBeVisible();
    await page.locator(".hs-stat").first().click();
    await expect(page.locator(".hs-panel")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Matchöversikt för lag B" }).click();
    const brief = page.locator("#esplay-scout-brief");
    await expect(brief.locator(".person")).toHaveCount(5);
    await expect(brief).toContainText("Window");
    await expect(brief).toContainText("Motståndare");
    await expect(brief).toContainText("Äldre underlag");
    await expect(brief).toContainText("Enbart en match");
    await page.screenshot({
      path: "test-results/brief-" + round + ".png",
      animations: "disabled",
    });
    await expect(brief.locator(".quick-read")).toContainText("Window");
    await brief.getByText("Matchhistorik", { exact: true }).click();
    await brief.getByText("Hämta matchhistorik").click();
    await expect(brief.locator(".record").first()).toContainText("3/3 vunna");
    await expect(brief.locator(".record").last()).toContainText("0/3 vunna");
    await expect(brief.locator(".pairs")).toContainText("3 matcher ihop");
    await brief.getByText("Rundstart", { exact: true }).click();
    await brief.getByText("10 s", { exact: true }).click();
    await expect(brief).toContainText("Mid");
    await brief.getByText("T", { exact: true }).click();
    await brief.getByText("20 s", { exact: true }).click();
    await expect(brief).toContainText("Palace");
    await expect(brief).not.toContainText("Window");
    await brief.locator(".person").filter({ hasText: "Vide" }).click();
    const detail = page.locator("#esplay-scout-detail");
    await expect(detail).toContainText("Palace");
    await page.screenshot({
      path: "test-results/detail-" + round + ".png",
      animations: "disabled",
    });
    await detail.getByText("Senaste matchen").click();
    await expect(detail).toContainText("4/6 rundor");
    await page.keyboard.press("Escape");
    await expect(brief).toBeVisible();
    await page.setViewportSize({ width: 360, height: 720 });
    await expect(brief).toBeVisible();
    assert(await brief.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
    await page.screenshot({
      path: "test-results/narrow-" + round + ".png",
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    const workers = await Promise.all(
      ctx
        .serviceWorkers()
        .map(async (w) => [
          await w.evaluate(() => chrome.runtime.getManifest().name),
          w,
        ]),
    );
    const scoutWorker = workers.find(([n]) => n.includes("Scout"))[1];
    const dash = await ctx.newPage();
    await dash.goto(new URL("/dashboard.html", scoutWorker.url()).href);
    await dash.evaluate(() =>
      localStorage.setItem(
        "scout.player.46",
        JSON.stringify({
          id: 46,
          name: "Vinter",
          text: "Private test only",
          at: Date.now(),
        }),
      ),
    );
    await dash.locator("#notebook summary").click();
    await expect(dash.locator("#notebook")).toContainText("Private test only");
    await dash.close();
    await page.bringToFront();
    assert.equal(
      await page.evaluate(() => localStorage.getItem("scout.player.46")),
      null,
    );
    const summary = await scoutWorker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      return chrome.tabs.sendMessage(tab.id, { type: "matchSummary" });
    });
    assert.equal(summary.roster.length, 10);
    assert(!JSON.stringify(summary).includes("Private test only"));
    const other = workers.find(([n]) => n.includes("Overtime"))[1];
    await other.evaluate(() =>
      chrome.storage.local.set({ enabled: false, form: false, maps: false }),
    );
    await expect(page.locator(".hs-stat")).toHaveCount(0);
    await expect(page.locator(".esplay-scout-inline")).toHaveCount(10);
    await other.evaluate(() =>
      chrome.storage.local.set({ enabled: true, form: true, maps: true }),
    );
    await expect(page.locator(".hs-stat")).toHaveCount(10);
    await expect(page.locator(".esplay-scout-inline")).toHaveCount(0);
    await page.evaluate(() =>
      history.pushState(null, "", "/m/test-two/replay"),
    );
    await expect(page.locator(".esplay-scout-team-actions")).toHaveCount(0);
    await expect(page.locator("#esplay-scout-brief")).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log("Passed", round, "with Overtime", manifest.version);
  } finally {
    await ctx.close();
  }
}
try {
  await mkdir("test-results", { recursive: true });
  await run([scout, overtime], "scout-first");
  await run([overtime, scout], "overtime-first");
} finally {
  backend.close();
}
