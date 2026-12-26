import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";

test("tillägget samlar lobbyuppslag och läser molnet när lokal analys saknas", async ({
  page,
}) => {
  const origin = "https://esplay-scout-shared.seeberghampus.workers.dev";
  let calls = 0;
  await page.goto("/");
  await page.route("http://127.0.0.1:8000/api/**", (r) =>
    r.abort("connectionrefused"),
  );
  await page.route(origin + "/v1/scouting*", async (r) => {
    calls++;
    const ids = new URL(r.request().url()).searchParams.get("ids")!.split(",");
    expect(r.request().headers().authorization).toBe(
      "Bearer synthetic-reader-token-for-test",
    );
    await r.fulfill({
      json: {
        profiles: Object.fromEntries(
          ids.map((id) => [
            id,
            {
              status: "ready",
              text: "Window vid 20 s",
              tags: ["Window vid 20 s"],
            },
          ]),
        ),
      },
    });
  });
  await page.evaluate((origin) => {
    const w = window as any;
    w.chrome = {
      storage: {
        onChanged: { addListener: () => {} },
        local: {
          get: async () => ({
            scoutCloudConnection: {
              service_url: origin,
              token: "synthetic-reader-token-for-test",
              scope: "read",
            },
          }),
        },
      },
      runtime: {
        onMessage: {
          addListener: (fn: any) => {
            w.backgroundListener = fn;
          },
        },
        onInstalled: { addListener: () => {} },
      },
      tabs: { onRemoved: { addListener: () => {} } },
    };
  }, origin);
  await page.addScriptTag({
    content: await readFile("extension/dist/background.js", "utf8"),
  });
  const replies = await page.evaluate(async () => {
    const w = window as any;
    return Promise.all(
      Array.from(
        { length: 10 },
        (_, i) =>
          new Promise((resolve) =>
            w.backgroundListener(
              {
                type: "scout",
                player_id: "esplay:" + i,
                map: "de_mirage",
                side: "ct",
              },
              { tab: { id: 1 } },
              resolve,
            ),
          ),
      ),
    );
  });
  expect(replies.every((r: any) => r.ok && r.data.status === "ready")).toBe(
    true,
  );
  expect(calls).toBe(1);
  const cached = await page.evaluate(
    () =>
      new Promise((resolve) =>
        (window as any).backgroundListener(
          {
            type: "scout",
            player_id: "esplay:0",
            map: "de_mirage",
            side: "ct",
          },
          { tab: { id: 1 } },
          resolve,
        ),
      ),
  );
  expect((cached as any).ok).toBe(true);
  expect(calls).toBe(1);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        (window as any).backgroundListener(
          { type: "clearScoutCache" },
          { tab: { id: 1 } },
          resolve,
        ),
      ),
  );
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        (window as any).backgroundListener(
          {
            type: "scout",
            player_id: "esplay:0",
            map: "de_mirage",
            side: "ct",
          },
          { tab: { id: 1 } },
          resolve,
        ),
      ),
  );
  expect(calls).toBe(2);
});

test("ny butikinstallation har inget kodkrav och kan läsa en tidigare anslutning utan omladdning", async ({
  page,
}) => {
  const url = "https://esplay.com/m/scout-no-local",
    origin = "https://esplay-scout-shared.seeberghampus.workers.dev";
  await page.route(url, (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<main><div class="truncate pl-1 py-1"><div><div><a class="truncate" href="/u/Player">Player</a></div></div></div></main>',
    }),
  );
  await page.route("https://esplay.com/api/match/get*", (r) =>
    r.fulfill({
      json: { map_id: 5, users: [{ id: 123, username: "Player", team: 1 }] },
    }),
  );
  await page.route("http://127.0.0.1:8000/api/**", (r) =>
    r.abort("connectionrefused"),
  );
  await page.route(origin + "/v1/scouting*", (r) =>
    r.fulfill({
      json: {
        profiles: {
          "esplay:123": {
            status: "ready",
            text: "Window vid 20 s",
            tags: ["Window vid 20 s"],
            matches: 4,
          },
        },
      },
    }),
  );
  await page.goto(url);
  await page.evaluate(() => {
    const w = window as any;
    w.saved = {};
    w.listeners = [];
    w.chrome = {
      storage: {
        local: { get: async () => w.saved },
        onChanged: { addListener: (f: any) => w.listeners.push(f) },
      },
      runtime: {
        onInstalled: { addListener: () => {} },
        onMessage: {
          addListener: (fn: any) => {
            if (!w.bg) w.bg = fn;
          },
        },
        sendMessage: (m: any, cb: any) => w.bg(m, { tab: { id: 1 } }, cb),
      },
      tabs: { onRemoved: { addListener: () => {} } },
    };
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/background.js", "utf8"),
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  await expect(page.locator("#esplay-scout-root")).toHaveCount(1);
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(0);
  await page.evaluate((origin) => {
    const w = window as any,
      c = {
        service_url: origin,
        scope: "read",
        token: "synthetic-reader-token-for-test",
      };
    w.saved.scoutCloudConnection = c;
    for (const f of w.listeners)
      f({ scoutCloudConnection: { newValue: c } }, "local");
  }, origin);
  await expect(page.locator(".esplay-scout-inline")).toContainText(
    "Window vid 20 s",
  );
  expect(page.url()).toBe(url);
});

test("bakgrundsprocessen skickar central analys till molnet och aldrig till localhost", async ({
  page,
}) => {
  const origin = "https://esplay-scout-shared.seeberghampus.workers.dev";
  // Run the background script without the dashboard's own API polling.
  await page.route("**/background-test", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Background test</title>",
    }),
  );
  await page.goto("/background-test");
  let local = 0,
    prepared = 0;
  await page.route("http://127.0.0.1:8000/api/**", (r) => {
    local++;
    return r.abort("connectionrefused");
  });
  await page.route(origin + "/v1/analysis/prepare", (r) => {
    prepared++;
    const body = r.request().postDataJSON();
    expect(body.consent_version).toBe("scout-central-v1");
    expect(body.links).toEqual([{ player_id: "76561198000000001" }]);
    expect(JSON.stringify(body)).not.toContain("PrivateName");
    expect(r.request().headers().authorization).toBe(
      "Bearer synthetic-reader-token-for-test",
    );
    return r.fulfill({
      json: {
        match_id: body.match_id,
        status: "awaiting_link",
        lease: "synthetic-lease",
      },
    });
  });
  await page.evaluate((origin) => {
    const w = window as any;
    w.consent = null;
    w.chrome = {
      storage: {
        onChanged: { addListener: () => {} },
        local: {
          get: async () => ({
            scoutCentralConsent: w.consent,
            scoutCloudConnection: {
              service_url: origin,
              token: "synthetic-reader-token-for-test",
              scope: "read",
            },
          }),
        },
      },
      runtime: {
        onMessage: { addListener: (fn: any) => (w.bg = fn) },
        onInstalled: { addListener: () => {} },
      },
      tabs: { onRemoved: { addListener: () => {} } },
    };
  }, origin);
  await page.addScriptTag({
    content: await readFile("extension/dist/background.js", "utf8"),
  });
  const call = () =>
    page.evaluate(
      () =>
        new Promise<any>((resolve) =>
          (window as any).bg(
            {
              type: "pipelinePrepareLatest",
              analysisMode: "central",
              data: {
                match_id: "HqNMKdNpvGHh",
                map: "de_mirage",
                links: [
                  {
                    player_id: "76561198000000001",
                    source_url: "https://esplay.com/u/PrivateName",
                    esplay_id: "123",
                  },
                ],
              },
            },
            { tab: { id: 1 } },
            resolve,
          ),
        ),
    );
  expect((await call()).ok).toBe(false);
  expect(prepared).toBe(0);
  await page.evaluate(() => ((window as any).consent = "scout-central-v1"));
  const reply = await call();
  expect(reply.ok).toBe(true);
  expect(reply.data.status).toBe("awaiting_link");
  expect(local).toBe(0);
  expect(prepared).toBe(1);
});
