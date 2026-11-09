import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

const source = "HqNMKdNpvGHh";
async function setup(
  page: Page,
  options: {
    local?: boolean;
    reused?: boolean;
    denial?: number;
    map?: number | null;
    central?: boolean;
    centralConsent?: boolean;
  } = {},
) {
  const state = {
    map: options.map === undefined ? 5 : options.map,
    posts: 0,
    histories: [] as string[],
    profiles: 0,
  };
  const users = Array.from({ length: 10 }, (_, i) => ({
    id: 100 + i,
    username: "Synthetic" + i,
    team: i < 5 ? 1 : 2,
  }));
  await page.route("https://esplay.com/m/synthetic-team-demo", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<main style="background:#151518;color:#eee;padding:30px;font:16px Segoe UI"><h1>Lobbyfixture · Mirage</h1>${[
        1, 2,
      ]
        .map(
          (team) =>
            `<section style="margin:20px"><div class="flex"><div class="font-teko">Lag ${team === 1 ? "A" : "B"}</div></div>${users
              .filter((u) => u.team === team)
              .map(
                (u) =>
                  `<div class="truncate pl-1 py-1"><div class="truncate"><div><a class="truncate" href="/u/${u.username}">${u.username}</a></div></div></div>`,
              )
              .join("")}</section>`,
        )
        .join("")}</main>`,
    }),
  );
  await page.route("https://esplay.com/api/match/get*", (route) =>
    route.fulfill({ json: { map_id: state.map, users } }),
  );
  await page.route("https://esplay.com/api/user/me", (route) =>
    route.fulfill({ json: { id: 100 } }),
  );
  await page.route("https://esplay.com/api/profile/get*", (route) => {
    state.profiles++;
    const id = Number(new URL(route.request().url()).searchParams.get("id"));
    return route.fulfill({
      json: { id, username: "Renamed" + id, steamid: id + 1000 },
    });
  });
  await page.route("https://esplay.com/api/profile/matches/list*", (route) => {
    state.histories.push(route.request().url());
    return route.fulfill({
      json: [
        { id: "HqNMKdNpvGHh", map_id: 6, flags: 128 },
        { id: source, map_id: 5, flags: 128 },
        { id: "HpRFnHfVjCBQ", map_id: 5, flags: 128 },
      ],
    });
  });
  await page.route("https://esplay.com/api/match/demo/download", (route) => {
    state.posts++;
    expect(route.request().method()).toBe("POST");
    expect(route.request().postData()).toBe("id=" + source);
    return options.denial
      ? route.fulfill({
          status: options.denial,
          json: { error: "synthetic_denial" },
        })
      : route.fulfill({
          json: "https://demo.example/synthetic-authorized-link",
        });
  });
  await page.goto("https://esplay.com/m/synthetic-team-demo");
  await page.evaluate((opts) => {
    const w = window as any;
    w.messages = [];
    w.imported = false;
    w.jobs = [];
    w.chrome = {
      storage: {
        local: {
          get: async () => ({
            esplayScoutSettings: {
              enabled: true,
              insufficient: false,
              automatic: false,
            },
          }),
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
          let data: any = {};
          if (m.type === "maps")
            data = {
              de_mirage: { name: "Mirage", esplay_id: 5 },
              de_nuke: { name: "Nuke", esplay_id: 6 },
            };
          if (m.type === "connectionStatus")
            data = {
              cloud: true,
              local: opts.local !== false,
              central: opts.central,
              centralConsent: opts.centralConsent,
            };
          if (m.type === "pipelinePrepareLatest") {
            data = {
              match_id: m.data.match_id,
              status: opts.reused ? "complete" : "awaiting_link",
              lease: "a".repeat(32),
            };
            if (opts.reused) w.imported = true;
            w.jobs = [{ ...data, status: "complete" }];
          }
          if (m.type === "pipelineDownload") {
            data = { status: "queued" };
            w.imported = true;
          }
          if (m.type === "pipelineStatus")
            data = { options: { paused: false }, jobs: w.jobs };
          if (m.type === "scout")
            data = w.imported
              ? {
                  status: "single_match",
                  text: "Senaste Mirage-matchen: Window vid 20 s: 4/7 rundor",
                  tags: ["Senaste Mirage-matchen: Window vid 20 s: 4/7 rundor"],
                  matches: 1,
                  notice: "1 match · inget fastställt spelmönster",
                }
              : {
                  status: "ready",
                  text: "Sparad scouting",
                  tags: ["Sparad scouting"],
                };
          cb({ ok: true, data });
        },
      },
    };
  }, options);
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  return state;
}

test("lagknappar hämtar en kartmatch per spelare, deduplicerar och uppdaterar scouting utan omladdning", async ({
  page,
}) => {
  const state = await setup(page);
  const a = page.getByRole("button", {
    name: "Hämta demos från Lag A",
    exact: true,
  });
  await expect(a).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Hämta demos från Lag B", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".esplay-scout-inline").first()).toContainText(
    "Sparad scouting",
  );
  await a.click();
  await expect(
    page.locator(".esplay-scout-team-actions").first(),
  ).toContainText("1/1 matcher klara");
  expect(state.profiles).toBeGreaterThanOrEqual(5);
  expect(state.histories).toHaveLength(5);
  expect(state.posts).toBe(1);
  expect(
    state.histories.every(
      (url) => new URL(url).searchParams.get("map_id") === "5",
    ),
  ).toBeTruthy();
  const requests = await page.evaluate(() => (window as any).messages);
  const prepared = requests.filter(
    (m: any) => m.type === "pipelinePrepareLatest",
  );
  expect(prepared).toHaveLength(1);
  expect(prepared[0].data.links).toHaveLength(5);
  expect(prepared[0].data.links[0].player_id).toBe("76561197960266828");
  expect(prepared[0].data.links[0].source_url).toBe(
    "https://esplay.com/u/Renamed100",
  );
  expect(
    requests.filter((m: any) => m.type === "pipelineDownload"),
  ).toHaveLength(1);
  await expect(page.locator(".esplay-scout-inline").first()).toContainText(
    "Senaste Mirage-matchen",
  );
  await page.screenshot({
    path: "test-results/team-demo-lobby.png",
    fullPage: true,
  });
  await page.evaluate(() => {
    document.querySelector(".font-teko")!.parentElement!.innerHTML =
      '<div class="font-teko">Lag A</div>';
  });
  await expect(a).toHaveCount(1);
});

test("redan analyserad match återanvänds utan att begära en demolänk", async ({
  page,
}) => {
  const state = await setup(page, { reused: true });
  await page
    .getByRole("button", { name: "Hämta demos från Lag B", exact: true })
    .click();
  await expect(page.locator(".esplay-scout-team-actions").last()).toContainText(
    "1 återanvända",
  );
  expect(state.posts).toBe(0);
  expect(state.profiles).toBeGreaterThanOrEqual(5);
});

test("analystjänsten kontrolleras före demoinsamling utan att hindra profiluppslag", async ({
  page,
}) => {
  const state = await setup(page, { local: false });
  await page
    .getByRole("button", { name: "Hämta demos från Lag A", exact: true })
    .click();
  await expect(
    page.locator(".esplay-scout-team-actions").first(),
  ).toContainText("Ingen analystjänst är tillgänglig");
  expect(state.posts).toBe(0);
  expect(state.histories).toHaveLength(0);
  await expect(page.locator(".esplay-scout-inline").first()).toContainText(
    "Sparad scouting",
  );
});

test("nekad kvot ger ett besked utan automatiska nya nedladdningsförsök", async ({
  page,
}) => {
  const state = await setup(page, { denial: 429 });
  await page
    .getByRole("button", { name: "Hämta demos från Lag A", exact: true })
    .click();
  await expect(
    page.locator(".esplay-scout-team-actions").first(),
  ).toContainText("kvot eller anropsgräns");
  expect(state.posts).toBe(1);
  expect(
    (await page.evaluate(() => (window as any).messages)).some(
      (m: any) => m.type === "pipelineDownload",
    ),
  ).toBeFalsy();
});

test("ett kontos demokvot blockerar inte en annan användares centrala analys", async ({ page, browser }) => {
  const limited = await setup(page, { denial: 429, local: false, central: true, centralConsent: true });
  await page.getByRole("button", { name: "Hämta demos från Lag A", exact: true }).click();
  await expect(page.locator(".esplay-scout-team-actions").first()).toContainText("Ditt Esplay-kontos kvot");
  await expect(page.locator(".esplay-scout-inline").first()).toContainText("Sparad scouting");
  expect(limited.posts).toBe(1);
  const friend = await browser.newContext();
  try {
    const other = await friend.newPage();
    const allowed = await setup(other, { local: false, central: true, centralConsent: true });
    await other.getByRole("button", { name: "Hämta demos från Lag B", exact: true }).click();
    await expect(other.locator(".esplay-scout-team-actions").last()).toContainText("1/1 matcher klara");
    expect(allowed.posts).toBe(1);
    expect(limited.posts).toBe(1);
    const calls = await page.evaluate(() => (window as any).messages);
    expect(calls.some((m: any) => m.type === "pipelineReleaseLatest")).toBe(true);
    expect(calls.some((m: any) => m.type === "pipelineDownload")).toBe(false);
  } finally { await friend.close(); }
});

test("kartval aktiverar knapparna utan omladdning och navigation städar dem", async ({
  page,
}) => {
  const state = await setup(page, { map: null });
  const button = page.getByRole("button", {
    name: "Hämta demos från Lag A",
    exact: true,
  });
  await expect(button).toBeDisabled();
  state.map = 5;
  await page.evaluate(() =>
    (window as any).listener({ type: "refresh", side: "ct" }, null, () => {}),
  );
  await expect(button).toBeEnabled();
  await page.evaluate(() => history.pushState({}, "", "/"));
  await expect(page.locator(".esplay-scout-team-actions")).toHaveCount(0);
});

test("kartbyte under historikhämtning stoppar återstående demoanrop", async ({
  page,
}) => {
  const state = await setup(page);
  let requests = 0;
  await page.route(
    "https://esplay.com/api/profile/matches/list*",
    async (route) => {
      requests++;
      await new Promise((resolve) => setTimeout(resolve, 700));
      await route
        .fulfill({ json: [{ id: source, map_id: 5, flags: 128 }] })
        .catch(() => {});
    },
  );
  await page
    .getByRole("button", { name: "Hämta demos från Lag A", exact: true })
    .click();
  await expect.poll(() => requests).toBe(1);
  state.map = 6;
  await page.evaluate(() =>
    (window as any).listener({ type: "refresh", side: "ct" }, null, () => {}),
  );
  await expect(
    page.locator(".esplay-scout-team-actions").first(),
  ).toContainText("1 demo/spelare · Nuke");
  expect(state.posts).toBe(0);
  expect(state.histories).toHaveLength(0);
});

test("central analys fungerar med lokal tjänst avstängd och behåller samma transport under jobbet", async ({
  page,
}) => {
  const state = await setup(page, {
    local: false,
    central: true,
    centralConsent: true,
  });
  await page
    .getByRole("button", { name: "Hämta demos från Lag A", exact: true })
    .click();
  await expect(
    page.locator(".esplay-scout-team-actions").first(),
  ).toContainText("1/1 matcher klara");
  expect(state.posts).toBe(1);
  const calls = await page.evaluate(() => (window as any).messages);
  const pipeline = calls.filter((m: any) => m.type.startsWith("pipeline"));
  expect(pipeline.length).toBeGreaterThan(2);
  expect(pipeline.every((m: any) => m.analysisMode === "central")).toBe(true);
});

test("central analys utan samtycke gör inga matchhistorik- eller demoanrop", async ({
  page,
}) => {
  const state = await setup(page, {
    local: false,
    central: true,
    centralConsent: false,
  });
  await page
    .getByRole("button", { name: "Hämta demos från Lag B", exact: true })
    .click();
  await expect(page.locator(".esplay-scout-team-actions").last()).toContainText(
    "Godkänn central demoanalys",
  );
  expect(state.posts).toBe(0);
  expect(state.histories).toHaveLength(0);
  await expect(page.locator(".esplay-scout-inline").first()).toContainText(
    "Sparad scouting",
  );
});
