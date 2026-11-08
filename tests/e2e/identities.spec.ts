import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

async function lobby(
  page: Page,
  options: { warm?: boolean; limited?: boolean; invalid?: boolean } = {},
) {
  const users = Array.from({ length: options.invalid ? 4 : 10 }, (_, i) => ({
    id: 100 + i,
    username: "LobbyName" + i,
    team: i < 5 ? 1 : 2,
  }));
  const calls: number[] = [];
  let active = 0,
    concurrency = 0,
    demos = 0;
  await page.route("https://esplay.com/m/synthetic-identities", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body:
        '<meta charset="utf-8"><h1>Identitetsfixture</h1>' +
        users
          .map(
            (u) =>
              `<div class="truncate pl-1 py-1"><div><div><a class="truncate" href="/u/${u.username}">${u.username}</a></div></div></div>`,
          )
          .join(""),
    }),
  );
  await page.route("https://esplay.com/api/match/get*", (route) =>
    route.fulfill({ json: { map_id: 5, users } }),
  );
  await page.route("https://esplay.com/api/profile/get*", async (route) => {
    const id = Number(new URL(route.request().url()).searchParams.get("id"));
    calls.push(id);
    active++;
    concurrency = Math.max(concurrency, active);
    await new Promise((resolve) => setTimeout(resolve, 80));
    active--;
    if (options.limited)
      return route.fulfill({
        status: 429,
        headers: { "Retry-After": "300" },
        json: {},
      });
    const profile = { id, username: "ChangedName" + id, steamid: id + 1000 };
    if (options.invalid && id === 100) profile.id = 999;
    if (options.invalid && id === 101)
      profile.steamid = Number("76561198000000001");
    if (options.invalid && id === 102) profile.steamid = 0;
    if (options.invalid && id === 103) profile.steamid = 4294967295;
    return route.fulfill({ json: profile });
  });
  await page.route("https://esplay.com/api/match/demo/download*", (route) => {
    demos++;
    return route.fulfill({ status: 403 });
  });
  await page.goto("https://esplay.com/m/synthetic-identities");
  await page.evaluate((opts) => {
    const w = window as any;
    w.messages = [];
    w.saves = 0;
    w.saved = {
      scoutVerifiedIdentities: opts.warm
        ? Object.fromEntries(
            Array.from({ length: 10 }, (_, i) => [
              String(100 + i),
              {
                steam: (76561197960265728n + BigInt(1100 + i)).toString(),
                at: Date.now() - 1000,
              },
            ]),
          )
        : {},
    };
    w.chrome = {
      storage: {
        local: {
          get: async () => w.saved,
          set: async (data: any) => {
            w.saves++;
            Object.assign(w.saved, data);
          },
        },
        onChanged: { addListener: () => {} },
      },
      runtime: {
        lastError: null,
        onMessage: {
          addListener: (fn: any) => {
            w.listener = fn;
          },
        },
        sendMessage: (m: any, cb: any) => {
          w.messages.push(m);
          const data =
            m.type === "maps"
              ? { de_mirage: { name: "Mirage", esplay_id: 5 } }
              : m.type === "scout"
                ? m.player_id.startsWith("esplay:")
                  ? {
                      status: "missing",
                      reason: "identity_unlinked",
                      text: "Steam-koppling saknas",
                    }
                  : {
                      status: "ready",
                      text: "Window vid 20 s",
                      tags: ["Window vid 20 s"],
                    }
                : {};
          cb({ ok: true, data });
        },
      },
    };
  }, options);
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  return { calls, concurrency: () => concurrency, demos: () => demos };
}

test("alla lobbyspelare kopplas automatiskt via stabilt profil-ID utan hjälptjänst eller demohämtning", async ({
  page,
}) => {
  const state = await lobby(page);
  await expect(page.locator(".esplay-scout-inline")).toHaveCount(10);
  await expect
    .poll(async () =>
      page
        .locator(".esplay-scout-inline")
        .evaluateAll(
          (nodes) =>
            nodes.filter((n) =>
              n.shadowRoot?.textContent?.includes("Window vid 20 s"),
            ).length,
        ),
    )
    .toBe(10);
  expect([...state.calls].sort()).toEqual(
    Array.from({ length: 10 }, (_, i) => 100 + i),
  );
  expect(state.concurrency()).toBeLessThanOrEqual(2);
  expect(state.demos()).toBe(0);
  const lookups = await page.evaluate(() =>
    (window as any).messages
      .filter((m: any) => m.type === "scout")
      .map((m: any) => m.player_id),
  );
  for (let i = 0; i < 10; i++)
    expect(lookups).toContain(
      (76561197960265728n + BigInt(1100 + i)).toString(),
    );
  const saved = await page.evaluate(
    () => (window as any).saved.scoutVerifiedIdentities,
  );
  expect(Object.keys(saved)).toHaveLength(10);
  expect(JSON.stringify(saved)).not.toContain("ChangedName");
  await page.evaluate(() =>
    (window as any).listener({ type: "refresh", side: "t" }, null, () => {}),
  );
  await expect(page.locator(".esplay-scout-inline").first()).toContainText(
    "T · Window",
  );
  expect(state.calls).toHaveLength(10);
});

test("sparade verifierade kopplingar återanvänds direkt utan nya profiluppslag", async ({
  page,
}) => {
  const state = await lobby(page, { warm: true });
  await expect(page.locator(".esplay-scout-inline").first()).toContainText(
    "Window",
  );
  expect(state.calls).toHaveLength(0);
  expect(await page.evaluate(() => (window as any).saves)).toBe(0);
});

test("kvotfel stoppar nya profiluppslag och manuell scoutinguppdatering kringgår inte Retry-After", async ({
  page,
}) => {
  const state = await lobby(page, { limited: true });
  await expect(page.locator(".esplay-scout-inline").first()).toContainText(
    "kunde inte hämtas",
  );
  const calls = state.calls.length;
  expect(calls).toBeGreaterThan(0);
  expect(calls).toBeLessThanOrEqual(2);
  await page.evaluate(() =>
    (window as any).listener({ type: "refresh", side: "t" }, null, () => {}),
  );
  await expect(page.locator(".esplay-scout-inline").first()).toContainText(
    "T ·",
  );
  expect(state.calls).toHaveLength(calls);
  expect(state.demos()).toBe(0);
});

test("fel profil-ID och ogiltiga Steam-ID:n kopplas aldrig genom namnlikhet", async ({
  page,
}) => {
  const state = await lobby(page, { invalid: true });
  await expect.poll(() => state.calls.length).toBe(4);
  await expect(page.locator(".esplay-scout-inline").last()).toContainText(
    "Window",
  );
  await expect(page.locator(".esplay-scout-inline").first()).toContainText(
    "kunde inte hämtas",
  );
  const lookups = await page.evaluate(() =>
    (window as any).messages
      .filter(
        (m: any) => m.type === "scout" && !m.player_id.startsWith("esplay:"),
      )
      .map((m: any) => m.player_id),
  );
  expect([...new Set(lookups)]).toEqual(["76561202255233023"]);
  expect(
    Object.keys(
      await page.evaluate(() => (window as any).saved.scoutVerifiedIdentities),
    ),
  ).toEqual(["103"]);
});
