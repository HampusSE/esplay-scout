import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

async function overview(page: Page, selected: boolean) {
  const users = Array.from({ length: 6 }, (_, i) => ({
    id: i + 1,
    team: i < 3 ? 1 : 2,
    username: "Spelare" + i,
  }));
  const url = "https://esplay.com/m/brief-focus";
  await page.route(url, (r) =>
    r.fulfill({
      contentType: "text/html",
      body: "<main><div><h2>Lag A</h2></div><div><h2>Lag B</h2></div></main>",
    }),
  );
  await page.route("https://esplay.com/api/match/get*", (r) =>
    r.fulfill({
      json: {
        users,
        map_pool: [5, 4, 6, 9],
        map_bans: [9],
        map_id: selected ? 5 : null,
      },
    }),
  );
  await page.route("https://esplay.com/api/user/me*", (r) =>
    r.fulfill({ json: { id: 4 } }),
  );
  await page.route("https://esplay.com/api/profile/matches/list?*", (r) => {
    const id = Number(new URL(r.request().url()).searchParams.get("id"));
    const game = (map_id: number, n: number, win: boolean) => ({
      id: [map_id, id, n].join("-"),
      team: 1,
      map_id,
      score_1: win ? 13 : 7,
      score_2: win ? 7 : 13,
    });
    const ours = id > 3;
    // Inferno and Nuke tie on win difference. Nuke has twice as many matches.
    const rows = [
      game(4, 1, ours && id !== 4),
      game(6, 1, ours),
      game(6, 2, ours && id === 6),
      game(9, 1, ours),
    ];
    // Mirage has a bigger gap but just one player per team.
    if (id === 1 || id === 4)
      for (let n = 0; n < 3; n++) rows.push(game(5, n, ours));
    return r.fulfill({ json: rows });
  });
  await page.goto(url);
  await page.evaluate(() => {
    const w = window as any;
    w.plans = [];
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          w.copied = value;
        },
      },
    });
    w.chrome = {
      runtime: {
        onMessage: { addListener: () => {} },
        sendMessage: (m: any, cb: any) => {
          if (m.type === "teamLibrary") w.plans.push(m.team);
          const data =
            m.type === "maps"
              ? {
                  de_mirage: { name: "Mirage", esplay_id: 5 },
                  de_inferno: { name: "Inferno", esplay_id: 4 },
                  de_nuke: { name: "Nuke", esplay_id: 6 },
                  de_overpass: { name: "Overpass", esplay_id: 9 },
                }
              : m.type === "scout"
                ? {
                    status: "empty_library",
                    text: "Ingen sparad demo på kartan",
                  }
                : {};
          cb({ ok: true, data });
        },
      },
    };
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/content.js", "utf8"),
  });
  await page.getByRole("button", { name: "Matchöversikt för lag A" }).click();
  return page.getByRole("dialog", { name: "Matchöversikt" });
}

test("kartjämförelsen följer underlaget och visar eget lag först även i lag B", async ({
  page,
}) => {
  const p = await overview(page, false);
  await p.getByText("Hämta matchhistorik").click();
  const focus = p.locator(".veto-focus");
  await expect(focus).toContainText("Nuke");
  await expect(focus.locator("strong")).toHaveText(["Nuke", "4/6", "0/6"]);
  await p.getByText("Kopiera kartor").click();
  expect(await page.evaluate(() => (window as any).copied)).toBe(
    "Vunna matcher per karta · vi mot motståndarna\nInferno · 2/3 mot 0/3\nNuke · 4/6 mot 0/6",
  );
  await page.setViewportSize({ width: 320, height: 640 });
  await focus.click();
  const row = p.locator(".map-form details[open]");
  await expect(row).toHaveAttribute("data-map", "6");
  await expect(row.locator("summary")).toBeFocused();
  await expect(row.locator("a")).toHaveCount(12);
  expect(await p.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThan(
    2,
  );
});

test("demovalet följer aktivt lag och öppnas först vid klick", async ({
  page,
}) => {
  const p = await overview(page, true);
  await p.getByText("Rundstart", { exact: true }).click();
  const action = p.locator(".report-empty .fetch-recordings");
  await expect(action).toContainText("Motståndare");
  await p.getByText("Ditt lag", { exact: true }).click();
  await expect(action).toContainText("Ditt lag");
  await action.evaluate((b: HTMLButtonElement) => b.click());
  expect(await page.evaluate(() => (window as any).plans)).toEqual([]);
  await action.click();
  await expect
    .poll(() => page.evaluate(() => (window as any).plans))
    .toEqual([2]);
});

test("kartfilter och spelarform visar befintliga resultat på smala skärmar", async ({
  page,
}) => {
  const panel = await overview(page, false);
  await panel.getByText("Hämta matchhistorik").click();
  await panel.getByRole("button", { name: "Jämförbara · 2" }).click();
  const shown = panel.locator(".map-form details:visible");
  await expect(shown).toHaveCount(2);
  await expect(shown.first()).toHaveAttribute("data-map", "4");
  await panel.getByRole("button", { name: "Kvar · 3" }).click();
  await expect(shown).toHaveCount(3);
  await panel.getByRole("button", { name: "Alla · 4" }).click();
  await expect(shown).toHaveCount(4);
  await panel.getByText("Spelarnas form", { exact: true }).click();
  const games = panel.locator('.form-players [data-player="4"] a');
  await expect(games.first()).toHaveText("F");
  await expect(games.nth(1)).toHaveText("V");
  await expect(games.first()).toHaveAttribute("href", "/m/4-4-1");
  await page.setViewportSize({ width: 320, height: 660 });
  expect(
    await panel.evaluate((n) => n.scrollWidth - n.clientWidth),
  ).toBeLessThan(2);
});

test("popupen väljer motståndarna först och öppnar bara den aktuella matchen", async ({
  page,
}) => {
  await page.setContent(await readFile("extension/popup.html", "utf8"));
  await page.evaluate(() => {
    const w = window as any;
    w.chrome = {
      tabs: {
        query: async () => [
          { id: 20, url: "https://esplay.com/m/sim-test/a-vs-b" },
        ],
        sendMessage: async (_id: number, msg: any) => {
          if (msg.type === "openBrief") {
            w.opened = msg;
            return { ok: false };
          }
          return {
            match: "sim-test",
            enabled: true,
            players: 2,
            map: "Mirage",
            side: "ct",
            own: 2,
            reports: 2,
            roster: [
              { id: 1, username: "A", team: 1 },
              { id: 2, username: "B", team: 2 },
            ],
          };
        },
      },
    };
  });
  await page.addScriptTag({
    content: await readFile("extension/dist/popup.js", "utf8"),
  });
  await expect(
    page.getByRole("button", { name: "Motståndare" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Ditt lag" }).click();
  await page.locator("#overview").click();
  expect(await page.evaluate(() => (window as any).opened)).toEqual({
    type: "openBrief",
    team: 2,
    match: "sim-test",
  });
});
