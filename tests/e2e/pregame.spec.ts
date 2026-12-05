import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
test("före matchstart visas sparad statistik efter kartval trots kontinuerliga DOM-ändringar", async ({
  page,
}) => {
  let map: number | null = null;
  await page.route("https://esplay.com/m/synthetic-pregame", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<main><h1>Förmatchfixture</h1><span id="timer">Väljer karta</span><div class="truncate pl-1 py-1"><div class="truncate"><div class="flex"><a class="truncate" href="/u/SyntheticPlayer">SyntheticPlayer</a></div></div></div></main>',
    }),
  );
  await page.route("https://esplay.com/api/match/get*", async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await r.fulfill({
      json: {
        completed: null,
        map_id: map,
        users: [{ id: 123, username: "SyntheticPlayer", team: 2 }],
      },
    });
  });
  await page.goto("https://esplay.com/m/synthetic-pregame");
  await page.evaluate(() => {
    const w = window as any;
    w.requests = [];
    w.chrome = {
      runtime: {
        lastError: null,
        onMessage: { addListener: () => {} },
        sendMessage: (m: any, cb: any) => {
          w.requests.push(m);
          if (m.type === "maps")
            cb({
              ok: true,
              data: {
                de_mirage: { esplay_id: 5, name: "Mirage" },
                de_nuke: { esplay_id: 6, name: "Nuke" },
              },
            });
          else
            setTimeout(
              () =>
                cb({
                  ok: true,
                  data: m.map
                    ? {
                        status: "ready",
                        text:
                          m.map === "de_nuke"
                            ? "Outside vid 20 s"
                            : "Window vid 20 s",
                        tags: [
                          m.map === "de_nuke"
                            ? "Outside vid 20 s"
                            : "Window vid 20 s",
                        ],
                        matches: 5,
                      }
                    : { status: "waiting", text: "Inväntar kartval" },
                }),
              500,
            );
        },
      },
    };
    w.churn = setInterval(() => {
      document.querySelector("#timer")!.textContent = String(Date.now());
    }, 50);
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "Inväntar kartval",
    { timeout: 5000 },
  );
  map = 5;
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "Window vid 20 s",
    { timeout: 5000 },
  );
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(1);
  // A selected-map change must also be picked up without a full page navigation.
  map = 6;
  await page.evaluate(() => {
    (window as any).churn && clearInterval((window as any).churn);
  });
  // No manual refresh: normal metadata polling eventually observes the next map.
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "Outside vid 20 s",
    { timeout: 15000 },
  );
  await expect(page.locator(".esplay-scout-inline")).not.toContainText(
    "Window",
  );
});


test("Steam-koppling hittar laget efter namnbyte utan att fördröja scouting", async ({ page }) => {
  const url = "https://esplay.com/m/synthetic-steam-identity";
  await page.route(url, r => r.fulfill({ contentType: "text/html", body:
    '<main><div class="truncate pl-1 py-1"><a class="truncate" href="/u/NewName">NewName</a></div></main>' }));
  await page.route("https://esplay.com/api/match/get*", r => r.fulfill({ json: {
    map_id: 5, users: [{ id: 123, username: "NewName", team: 2 },
      ...[1, 2, 3, 4, 5].map(id => ({ id, username: "Opponent" + id, team: 1 }))] } }));
  await page.route("https://esplay.com/api/profile/get*", async r => {
    const id=Number(new URL(r.request().url()).searchParams.get("id"));
    if(id!==123)return r.fulfill({status:404,json:{}});
    await new Promise(resolve=>setTimeout(resolve,1800));
    return r.fulfill({json:{id:123,username:"NameBeforeRename",steamid:Number(76561198000000001n-76561197960265728n)}});
  });
  await page.goto(url);
  await page.evaluate(() => {
    const w = window as any;
    w.messages = [];
    w.chrome = {
      storage: { local: { get: async () => ({ esplayScoutSettings: {
        selfSteamId: "76561198000000001", selfId: "1", teammates: true } }), set: async () => {} },
        onChanged: { addListener: () => {} } },
      runtime: { lastError: null, onMessage: { addListener: () => {} },
        sendMessage: (m: any, cb: any) => {
          w.messages.push(m);
          if (m.type === "maps") cb({ ok: true, data: { de_mirage: { esplay_id: 5, name: "Mirage" } } });
          else if (m.type === "pipelinePlan") cb({ ok: true, data: { jobs: [], reason: "Test" } });
          else cb({ ok: true, data: { status: "ready", text: "Window vid 20 s", tags: ["Window vid 20 s"] } });
        } }
    };
  });
  await page.addScriptTag({ content: await readFile("extension/dist/content.js", "utf8") });
  await expect(page.locator(".esplay-scout-inline")).toContainText("Window vid 20 s", { timeout: 1500 });
  await expect.poll(() => page.evaluate(() => (window as any).messages.filter((m: any) => m.type === "pipelinePlan").length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).messages.find((m: any) => m.type === "pipelinePlan").data.opponents))
    .toEqual(["esplay:1", "esplay:2", "esplay:3", "esplay:4", "esplay:5"]);
});
